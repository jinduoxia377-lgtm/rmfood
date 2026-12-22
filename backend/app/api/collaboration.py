"""
研究合作/数据协作询价 intake 路由（公开、限流、幂等）

为企业首页"研究合作 / 数据合作"表单提供公开提交端点，将真实合作意向持久化到
collaboration_inquiries，供商务/科研团队后续分诊。

合规定位（重要）:
- 这是**研究合作联系登记**，不是消费者医疗诉求/不良反应通道。
- 仅收集联系方式 + 合作类型 + 一段中性自由文本；**不存储任何健康声明、疾病
  主诉或疗效诉求**，后端不做医学解读，不触发任何健康相关流程。
- `consent`（是否同意被联系）为隐私/GDPR 风格必填同意位，必须显式为 true。

安全与稳定性:
- 公开无鉴权，但经 `rate_limit_dependency` 按 IP 滑动窗口限流（429 + Retry-After）。
- 幂等：同一邮箱仅一条待处理(new)询价（部分唯一索引兜底），重复提交 409。
- 冷却：邮箱维度提交级冷却 cooldown_until，冷却期内重复提交 409。
- i18n：返回的 `message` 为**中性确认码**（"received"），前端经 t() 渲染本地化文案。
"""
from __future__ import annotations

import csv
import io
import logging
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..api.deps import get_db_session, require_role
from ..core.rbac.permission import Permission, PermissionChecker
from ..core.realtime.notification_center import NotificationCategory, NotificationService
from ..models.collaboration_inquiry import CollaborationInquiry, CollaborationInquiryStatus
from ..models.enums import NotificationType
from ..models.models import User, UserRole
from ..services.public_read_rate_limit import rate_limit_dependency
from ..utils.client_ip import get_client_ip

router = APIRouter(prefix="/collaboration", tags=["研究合作询价"])
logger = logging.getLogger("audit.collaboration")

# ── 常量 ──
ALLOWED_INQUIRY_TYPES = {"research", "partnership", "data", "other"}
# 邮箱维度提交级冷却（秒）：同一邮箱两次提交最小间隔
_SUBMIT_COOLDOWN_SECONDS = 120
# 限流：按 IP 滑动窗口，5 次 / 600 秒
_RATE_LIMIT_BUCKET = "collab-inquiry"
_RATE_LIMIT_MAX_REQUESTS = 5
_RATE_LIMIT_WINDOW_SECONDS = 600
# CSV 导出的单次行数硬上限：导出在内存里拼字符串，不能无上限拉全表。
_EXPORT_MAX_ROWS = 50_000
# 以这些字符开头的单元格会被 Excel/Sheets 当公式执行（CSV 注入）。
_CSV_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")

# CSV 导出与站内通知用的中文标签：导出表是给商务/科研内部跟进用的，
# 刻意不走 i18n（表头固定中文，Excel 打开即是可读的中文列）。
_INQUIRY_TYPE_LABELS = {
    "research": "科研合作",
    "partnership": "产业合作",
    "data": "数据合作",
    "other": "其他",
}
_INQUIRY_STATUS_LABELS = {
    CollaborationInquiryStatus.NEW: "待处理",
    CollaborationInquiryStatus.CONTACTED: "已联系",
    CollaborationInquiryStatus.CLOSED: "已关闭",
}


class CollaborationInquiryCreate(BaseModel):
    """POST /collaboration/inquiries 请求体（camelCase 入参）。"""

    model_config = ConfigDict(populate_by_name=True)

    name: str = Field(..., min_length=1, max_length=120, description="联系人姓名")
    email: EmailStr = Field(..., description="工作邮箱")
    organization: str | None = Field(None, max_length=200, description="所属机构/公司（选填）")
    phone: str | None = Field(None, max_length=40, description="联系电话（选填）")
    inquiry_type: str = Field(
        ..., alias="inquiryType", min_length=1, max_length=32,
        description="合作类型: research | partnership | data | other",
    )
    message: str = Field(..., min_length=1, max_length=4000, description="合作意向说明")
    consent: bool = Field(..., description="是否同意被联系（隐私/GDPR 必填，必须为 true）")

    @field_validator("name", "message")
    @classmethod
    def _reject_blank(cls, v: str) -> str:
        """必填文本去除首尾空白后不得为空。"""
        if not v or not v.strip():
            raise ValueError("must not be empty")
        return v

    @field_validator("inquiry_type")
    @classmethod
    def _validate_inquiry_type(cls, v: str) -> str:
        """合作类型必须在白名单内。"""
        if v not in ALLOWED_INQUIRY_TYPES:
            raise ValueError(f"inquiryType must be one of {sorted(ALLOWED_INQUIRY_TYPES)}")
        return v

    @field_validator("consent")
    @classmethod
    def _consent_must_be_true(cls, v: bool) -> bool:
        """隐私合规：必须显式同意被联系，否则 422。"""
        if v is not True:
            raise ValueError("consent must be true")
        return v


class CollaborationInquiryResponse(BaseModel):
    """POST /collaboration/inquiries 响应体（无统一信封，plain model）。

    - id: 新建询价主键，供前端引用。
    - status: 固定 "received"（确认码，非 DB 分诊状态）。
    - message: 中性确认码 "received"，前端经 t() 渲染本地化文案。
    """

    id: int
    status: str = "received"
    message: str = "received"


async def _notify_admins_of_inquiry(db: AsyncSession, inquiry: CollaborationInquiry) -> None:
    """给所有管理员发一条站内通知（新合作意向）。

    为什么是站内通知而不是邮件：本项目的邮件渠道默认关闭
    （NotificationService.senders 里 EMAIL.enabled=False），真发邮件要依赖 SMTP 配置；
    站内通知零外部依赖，管理员登录后立刻能在「消息通知」看到。

    调用方负责吞掉异常 —— 通知失败绝不能让公开提交失败。
    """
    admin_ids = (
        await db.execute(select(User.id).where(User.role == UserRole.ADMIN))
    ).scalars().all()
    if not admin_ids:
        return

    type_label = _INQUIRY_TYPE_LABELS.get(inquiry.inquiry_type, inquiry.inquiry_type)
    org = inquiry.organization or "未填机构"
    service = NotificationService(db)
    for admin_id in admin_ids:
        await service.create_notification(
            user_id=admin_id,
            type_=NotificationType.SYSTEM,
            title="新的合作意向",
            content=f"{inquiry.name}（{org}）提交了「{type_label}」意向，请前往分诊队列跟进。",
            link="/collaboration-inquiries",
            category=NotificationCategory.COLLABORATION,
            metadata={"inquiry_id": inquiry.id, "inquiry_type": inquiry.inquiry_type},
        )
    await db.commit()


@router.post(
    "/inquiries",
    response_model=CollaborationInquiryResponse,
    status_code=status.HTTP_201_CREATED,
    summary="提交研究合作/数据协作询价（公开·限流·幂等）",
)
async def create_collaboration_inquiry(
    data: CollaborationInquiryCreate,
    request: Request,
    db: AsyncSession = Depends(get_db_session),
    _rate_limit: None = Depends(
        rate_limit_dependency(
            _RATE_LIMIT_BUCKET,
            max_requests=_RATE_LIMIT_MAX_REQUESTS,
            window_seconds=_RATE_LIMIT_WINDOW_SECONDS,
        )
    ),
):
    """
    提交研究合作询价（公开、限流、幂等）。

    业务流程:
    1. Pydantic 校验（必填/长度/合作类型白名单/consent 必须为 true），失败 → 422
    2. IP 限流（滑动窗口），超限 → 429 + Retry-After
    3. 幂等检查：同邮箱已有待处理(new)询价 → 409
    4. 冷却检查：邮箱维度冷却期内重复提交 → 409
    5. 插入新询价（status=new），写入审计日志
    6. 返回 201 + { id, status:"received", message:"received" }

    安全说明:
    - 不做任何医学/健康解读，不存储健康声明（研究合作联系登记）。
    - 仅入库联系意向，不创建用户、不发送邮件、不触发副作用。
    """
    email_norm = data.email.strip().lower()
    ip = get_client_ip(request)
    now_utc = datetime.now(timezone.utc)

    # 1. 幂等：同邮箱已有待处理(new)询价 → 409
    existing = (
        await db.execute(
            select(CollaborationInquiry).where(
                CollaborationInquiry.email == email_norm,
                CollaborationInquiry.status == CollaborationInquiryStatus.NEW,
            ).limit(1)
        )
    ).scalar_one_or_none()
    if existing is not None:
        logger.info(
            "[AUDIT] collaboration duplicate(pending) email=%s inquiry_id=%s ip=%s",
            email_norm, existing.id, ip,
        )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="duplicate",
        )

    # 2. 冷却：邮箱维度提交级冷却期内 → 409
    last_cooldown = (
        await db.execute(
            select(CollaborationInquiry.cooldown_until)
            .where(
                CollaborationInquiry.email == email_norm,
                CollaborationInquiry.cooldown_until.isnot(None),
            )
            .order_by(CollaborationInquiry.created_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    if last_cooldown is not None and last_cooldown > now_utc:
        logger.info("[AUDIT] collaboration cooldown email=%s ip=%s", email_norm, ip)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="cooldown",
        )

    # 3. 插入新询价
    inquiry = CollaborationInquiry(
        name=data.name.strip(),
        email=email_norm,
        organization=(data.organization or "").strip() or None,
        phone=(data.phone or "").strip() or None,
        inquiry_type=data.inquiry_type,
        message=data.message.strip(),
        consent=True,
        status=CollaborationInquiryStatus.NEW,
        attempt_count=0,
        cooldown_until=now_utc + timedelta(seconds=_SUBMIT_COOLDOWN_SECONDS),
        ip_address=ip,
    )
    db.add(inquiry)
    try:
        await db.commit()
    except IntegrityError:
        # 并发提交时应用层判重会同时通过，正确性由部分唯一索引兜底：
        # 撞索引 → 409（与串行路径一致），而不是未捕获异常 500。
        await db.rollback()
        logger.info(
            "[AUDIT] collaboration duplicate(race) email=%s ip=%s", email_norm, ip
        )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="duplicate",
        )
    await db.refresh(inquiry)
    # 先取值：下面的通知失败会 rollback，届时 ORM 对象属性已失效
    inquiry_id = inquiry.id

    logger.info(
        "[AUDIT] collaboration new email=%s name=%s org=%s type=%s inquiry_id=%s ip=%s",
        email_norm,
        data.name.strip(),
        (data.organization or "-"),
        data.inquiry_type,
        inquiry_id,
        ip,
    )

    try:
        await _notify_admins_of_inquiry(db, inquiry)
    except Exception as exc:  # noqa: BLE001 - 通知是旁路，失败只记日志
        await db.rollback()
        logger.warning("新询价站内通知失败（不影响提交）inquiry_id=%s: %s", inquiry_id, exc)

    return CollaborationInquiryResponse(
        id=inquiry_id,
        status="received",
        message="received",
    )


# ══════════════════════════════════════════════════════════════════════
# 管理端：分诊队列（列表 + 状态流转）
# ══════════════════════════════════════════════════════════════════════
# 为什么需要这两个端点：POST 只写不读，导致线索进了库却没有任何入口可看
# （只有连库跑 SQL）。这里补上「谁能看、怎么跟进」的读侧与状态机。
#
# 合规边界不变：本表只存联系方式 + 中性意向文本，不含任何健康声明；
# 管理端只做状态流转，不做医学解读，也不把这些数据用于健康相关流程。
#
# 权限：ADMIN 角色 + USER_READ（读）/ USER_UPDATE（改）。
# 沿用 pre_register_requests 的取舍 —— 两者都是「入站联系人的待办队列」，
# 读的是联系信息，故用 user:* 权限而不是新增一组权限点。


class CollaborationInquiryOut(BaseModel):
    """分诊队列单条记录（管理端）。"""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email: str
    organization: str | None = None
    phone: str | None = None
    inquiry_type: str
    message: str
    consent: bool
    status: str
    ip_address: str | None = None
    created_at: datetime
    updated_at: datetime


class CollaborationInquiryListResponse(BaseModel):
    """分页列表 + 各状态计数（供前端 Tab 角标）。"""

    items: list[CollaborationInquiryOut]
    total: int
    page: int
    page_size: int
    status_counts: dict[str, int]


class CollaborationInquiryStatusUpdate(BaseModel):
    """PATCH 请求体：只允许状态机内的三个值。"""

    status: Literal["new", "contacted", "closed"]


@router.get(
    "/inquiries",
    response_model=CollaborationInquiryListResponse,
    summary="合作意向分诊队列（管理员）",
)
async def list_collaboration_inquiries(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    # 用别名：参数名 status 会遮蔽 fastapi.status 模块（POST 端点还在用它）
    status_filter: Literal["new", "contacted", "closed"] | None = Query(
        None, alias="status", description="状态: new/contacted/closed"
    ),
    inquiry_type: Literal["research", "partnership", "data", "other"] | None = Query(
        None, description="合作类型: research/partnership/data/other"
    ),
    search: str | None = Query(None, description="搜索姓名/邮箱/机构/意向说明"),
    sort: Literal["newest", "oldest"] = Query(
        "newest", description="排序: newest（最新提交优先）/ oldest（等待最久优先）"
    ),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(require_role(UserRole.ADMIN)),
):
    """分页查看合作意向队列，返回 status_counts 供前端状态卡/角标。

    status_counts 的口径（重要，2026-12 修复）：
    - 计数应用 search / inquiry_type，但**忽略 status** —— 否则一旦选中某个状态，
      另外两个状态的角标会变成 0，前端无法再用它做筛选导航。
    - 未选 status 时 total 恒等于 sum(status_counts)，四个数字同源；
      选中 status 时 total 等于该状态的计数，也自洽。
    """
    perm_checker = PermissionChecker(current_user)
    perm_checker.require_permission(Permission.USER_READ)

    stmt = _filtered_inquiries_stmt(
        status_filter=status_filter, inquiry_type=inquiry_type, search=search
    )

    total = (
        await db.execute(select(func.count()).select_from(stmt.subquery()))
    ).scalar_one()

    if sort == "oldest":
        order_by = (CollaborationInquiry.created_at.asc(), CollaborationInquiry.id.asc())
    else:
        order_by = (CollaborationInquiry.created_at.desc(), CollaborationInquiry.id.desc())

    rows = (
        await db.execute(
            stmt.order_by(*order_by)
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).scalars().all()

    counts: dict[str, int] = {
        CollaborationInquiryStatus.NEW: 0,
        CollaborationInquiryStatus.CONTACTED: 0,
        CollaborationInquiryStatus.CLOSED: 0,
    }
    # 计数与列表共用筛选函数（只去掉 status 条件），避免两套口径漂移。
    counts_stmt = _filtered_inquiries_stmt(
        status_filter=None, inquiry_type=inquiry_type, search=search
    )
    for row_status, row_count in (
        await db.execute(
            select(CollaborationInquiry.status, func.count())
            .where(CollaborationInquiry.id.in_(select(counts_stmt.subquery().c.id)))
            .group_by(CollaborationInquiry.status)
        )
    ).all():
        counts[row_status] = row_count

    return CollaborationInquiryListResponse(
        items=[CollaborationInquiryOut.model_validate(r) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
        status_counts=counts,
    )


def _filtered_inquiries_stmt(
    *,
    status_filter: str | None,
    inquiry_type: str | None,
    search: str | None,
):
    """列表与导出共用的筛选条件 —— 两处各写一遍必然会漂移。"""
    stmt = select(CollaborationInquiry)
    if status_filter:
        stmt = stmt.where(CollaborationInquiry.status == status_filter)
    if inquiry_type:
        stmt = stmt.where(CollaborationInquiry.inquiry_type == inquiry_type)
    if search and search.strip():
        # 转义 LIKE 通配符：用户搜 "%" 或 "_" 时应按字面量匹配，而不是命中全表。
        escaped = (
            search.strip()
            .replace("\\", "\\\\")
            .replace("%", "\\%")
            .replace("_", "\\_")
        )
        like = f"%{escaped}%"
        stmt = stmt.where(
            or_(
                CollaborationInquiry.name.ilike(like, escape="\\"),
                CollaborationInquiry.email.ilike(like, escape="\\"),
                CollaborationInquiry.organization.ilike(like, escape="\\"),
                CollaborationInquiry.message.ilike(like, escape="\\"),
            )
        )
    return stmt


def _csv_safe(value: object) -> str:
    """防止 CSV 公式注入：以 = + - @ / Tab / CR 开头的单元格加前导单引号。

    公开表单不做内容过滤，商务用 Excel 打开导出文件时，未转义的
    ``=HYPERLINK(...)`` 会被当作公式执行（可外连、可钓鱼）。
    """
    text = "" if value is None else str(value)
    if text.startswith(_CSV_FORMULA_PREFIXES):
        return "'" + text
    return text


@router.get(
    "/inquiries/export",
    summary="导出合作意向（CSV，管理员）",
    response_class=Response,
)
async def export_collaboration_inquiries(
    status_filter: Literal["new", "contacted", "closed"] | None = Query(
        None, alias="status", description="状态: new/contacted/closed"
    ),
    inquiry_type: Literal["research", "partnership", "data", "other"] | None = Query(
        None, description="合作类型: research/partnership/data/other"
    ),
    search: str | None = Query(None, description="搜索姓名/邮箱/机构/意向说明"),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(require_role(UserRole.ADMIN)),
):
    """导出 CSV（UTF-8 BOM，Excel 双击打开不乱码）。

    与列表端点共用筛选条件：页面上筛完再导出，导出的就是眼前这批。
    不分页 —— 导出本来就是要整批拿去跟进，分页反而制造「只导出了 20 条」的坑。
    """
    perm_checker = PermissionChecker(current_user)
    perm_checker.require_permission(Permission.USER_READ)

    stmt = _filtered_inquiries_stmt(
        status_filter=status_filter, inquiry_type=inquiry_type, search=search
    )
    # 多取一条用于判断是否超限：CSV 在内存里拼装，不能无上限地把整表拉进来。
    rows = (
        await db.execute(
            stmt.order_by(
                CollaborationInquiry.created_at.desc(),
                CollaborationInquiry.id.desc(),
            ).limit(_EXPORT_MAX_ROWS + 1)
        )
    ).scalars().all()
    if len(rows) > _EXPORT_MAX_ROWS:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="too_many_rows",
        )

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        ["ID", "提交时间(UTC)", "更新时间(UTC)", "姓名", "邮箱", "机构", "电话", "合作类型", "状态", "同意联系", "意向说明", "IP"]
    )
    for row in rows:
        writer.writerow(
            [
                row.id,
                row.created_at.astimezone(timezone.utc).isoformat() if row.created_at else "",
                row.updated_at.astimezone(timezone.utc).isoformat() if row.updated_at else "",
                _csv_safe(row.name),
                _csv_safe(row.email),
                _csv_safe(row.organization),
                _csv_safe(row.phone),
                _INQUIRY_TYPE_LABELS.get(row.inquiry_type, row.inquiry_type),
                _INQUIRY_STATUS_LABELS.get(row.status, row.status),
                "是" if row.consent else "否",
                _csv_safe(row.message),
                _csv_safe(row.ip_address),
            ]
        )

    payload = ("\ufeff" + buf.getvalue()).encode("utf-8")
    filename = (
        "collaboration_inquiries_"
        + datetime.now(timezone.utc).strftime("%Y%m%d")
        + ".csv"
    )
    return Response(
        content=payload,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get(
    "/inquiries/{inquiry_id}",
    response_model=CollaborationInquiryOut,
    summary="合作意向详情（管理员）",
)
async def get_collaboration_inquiry(
    inquiry_id: int,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(require_role(UserRole.ADMIN)),
):
    """单条详情：供站内通知深链 ``?id=`` 定位不在当前页/当前筛选里的记录。

    列表行本身已含全部字段，这里只是深链兜底，不额外暴露任何新字段。
    """
    perm_checker = PermissionChecker(current_user)
    perm_checker.require_permission(Permission.USER_READ)

    inquiry = await db.get(CollaborationInquiry, inquiry_id)
    if inquiry is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="not_found")
    return CollaborationInquiryOut.model_validate(inquiry)


@router.patch(
    "/inquiries/{inquiry_id}",
    response_model=CollaborationInquiryOut,
    summary="更新合作意向分诊状态（管理员）",
)
async def update_collaboration_inquiry_status(
    inquiry_id: int,
    data: CollaborationInquiryStatusUpdate,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(require_role(UserRole.ADMIN)),
):
    """流转分诊状态：new → contacted → closed（也允许改回 new）。

    注意：唯一索引只约束「同一邮箱仅一条 new」，所以把记录改成 contacted/closed
    之后，该邮箱可以重新提交 —— 这是刻意的，否则一次误标就永久锁死。
    反过来改回 new 时若同邮箱已有另一条 new，会撞唯一索引 → 409。
    """
    perm_checker = PermissionChecker(current_user)
    perm_checker.require_permission(Permission.USER_UPDATE)

    # 行锁：两个管理员同时改同一行时，后到者等待前者提交后再读状态，
    # 避免「读到旧状态 → 覆盖对方结果」的 lost update。
    inquiry = (
        await db.execute(
            select(CollaborationInquiry)
            .where(CollaborationInquiry.id == inquiry_id)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if inquiry is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="not_found")

    previous = inquiry.status
    if previous == data.status:
        # 幂等：状态没变就直接返回，不写库、不刷 updated_at
        return CollaborationInquiryOut.model_validate(inquiry)

    inquiry.status = data.status
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        logger.info(
            "[AUDIT] collaboration triage conflict id=%s target=%s by=%s",
            inquiry_id, data.status, current_user.id,
        )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="duplicate_active",
        )
    await db.refresh(inquiry)

    logger.info(
        "[AUDIT] collaboration triage id=%s %s->%s by=%s",
        inquiry_id, previous, data.status, current_user.id,
    )
    return CollaborationInquiryOut.model_validate(inquiry)
