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

import logging
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..api.deps import get_db_session
from ..models.collaboration_inquiry import CollaborationInquiry, CollaborationInquiryStatus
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
    await db.commit()
    await db.refresh(inquiry)

    logger.info(
        "[AUDIT] collaboration new email=%s name=%s org=%s type=%s inquiry_id=%s ip=%s",
        email_norm,
        data.name.strip(),
        (data.organization or "-"),
        data.inquiry_type,
        inquiry.id,
        ip,
    )

    return CollaborationInquiryResponse(
        id=inquiry.id,
        status="received",
        message="received",
    )
