"""莱茵新闻管理端 API（A1–A32，03-backend.md §3.3 / §3.4）

路由层只做「解析请求 → 调 ``news_admin_service`` → 投影返回」；
状态机、权限归属、乐观锁、内容锁、审计全部在服务层（见该模块 docstring）。

路径（``main.py`` 叠加 ``/api/v1``）::

    GET    /api/v1/admin/news                        A1  稿件列表
    POST   /api/v1/admin/news                        A2  新建草稿
    GET    /api/v1/admin/news/{id}                   A3  稿件详情
    PUT    /api/v1/admin/news/{id}                   A4  保存（autosave=1 部分字段）
    DELETE /api/v1/admin/news/{id}                   A5  软删除
    POST   /api/v1/admin/news/{id}/submit            A6  提交审核
    POST   /api/v1/admin/news/{id}/withdraw          A7  撤回审核
    POST   /api/v1/admin/news/{id}/review            A8  审核（approve/reject）
    POST   /api/v1/admin/news/{id}/publish           A9  ADMIN 直发
    POST   /api/v1/admin/news/{id}/unpublish         A10 下线
    POST   /api/v1/admin/news/{id}/schedule          A11 定时发布
    POST   /api/v1/admin/news/{id}/archive           A12 归档
    POST   /api/v1/admin/news/{id}/restore           A13 恢复
    POST   /api/v1/admin/news/{id}/pin               A14 置顶
    POST   /api/v1/admin/news/reorder                A15 批量排序
    POST   /api/v1/admin/news/uploads                A16 图片上传
    GET    /api/v1/admin/news/categories             A17 分类列表
    POST   /api/v1/admin/news/categories             A18 新建分类
    PUT    /api/v1/admin/news/categories/{cid}       A19 更新分类
    DELETE /api/v1/admin/news/categories/{cid}       A20 删除分类
    GET    /api/v1/admin/news/tags                   A21 标签列表
    POST   /api/v1/admin/news/tags                   A22 新建标签
    PUT    /api/v1/admin/news/tags/{tid}             A23 更新标签
    DELETE /api/v1/admin/news/tags/{tid}             A24 删除标签
    GET    /api/v1/admin/news/{id}/revisions         A25 修订列表
    GET    /api/v1/admin/news/{id}/revisions/{rid}   A26 修订详情
    POST   /api/v1/admin/news/{id}/revisions/{rid}/restore  A27 恢复修订
    POST   /api/v1/admin/news/{id}/preview-token     A28 预览 token
    PUT    /api/v1/admin/news/{id}/translations/{locale}    A29 译文 upsert
    DELETE /api/v1/admin/news/{id}/translations/{locale}    A30 删除译文
    POST   /api/v1/admin/news/{id}/translations/{locale}/publish  A31 发布译文
    GET    /api/v1/admin/news/stats                  A32 概览统计
    POST   /api/v1/admin/news/{id}/translations/{locale}/machine-translate  A33 机器翻译（待审）
    POST   /api/v1/admin/news/{id}/translations/{locale}/review  A34 人工校订确认

权限（00-方案总览 Q3）：EDITOR 写稿/提交/撤回；REVIEWER 审核+发布+下线；
ADMIN 兜底全权（``require_permissions`` 视 ADMIN 为通配）。
"""
from __future__ import annotations

import logging
from datetime import datetime
from typing import Annotated, Any, Literal, Optional

from fastapi import APIRouter, Depends, File, Query, Request, Response, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from ..models import User
from ..models.enums import UserRole
from ..services import news_admin_service as svc
from ..utils.client_ip import get_client_ip
from ..utils.news_image import process_news_image
from .deps import get_db_session, require_permissions

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/admin/news", tags=["news-admin"])


def _is_admin(user: User) -> bool:
    role = user.role
    if isinstance(role, UserRole):
        return role == UserRole.ADMIN
    try:
        return UserRole(str(role)) == UserRole.ADMIN
    except ValueError:
        return False


def _ip(request: Request) -> str | None:
    return get_client_ip(request)


def _ua(request: Request) -> str | None:
    return request.headers.get("user-agent")


def _parse_dt(value: Any) -> datetime | None:
    if value is None or value == "":
        return None
    if isinstance(value, datetime):
        return value
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        raise svc.api_error("INVALID_DATETIME", f"时间格式非法: {value}")


# ══════════════════════════════════════════════════════════════════════════
# Schemas（请求体；字段集合与 03-backend.md §3.4 对齐）
# ══════════════════════════════════════════════════════════════════════════


#: GEO 列表项约束（与 ArticleIn / TranslationIn 共用）
GeoTakeaway = Annotated[str, Field(max_length=300)]
GeoEntity = Annotated[str, Field(max_length=100)]
GeoTargetQuery = Annotated[str, Field(max_length=200)]


class FaqItem(BaseModel):
    """GEO FAQ 条目（question/answer 均非空）。"""

    question: str = Field(..., min_length=1, max_length=300)
    answer: str = Field(..., min_length=1, max_length=2000)


class CitationItem(BaseModel):
    """GEO 引用条目（url 必须以 http:// 或 https:// 开头）。"""

    title: str = Field(..., min_length=1, max_length=300)
    url: str = Field(..., min_length=1, max_length=500, pattern=r"^https?://")
    publisher: str | None = Field(None, max_length=200)


class ArticleIn(BaseModel):
    """A2/A4 共用：全部可选，由服务层决定必填与内容锁。"""

    title: Optional[str] = None
    subtitle: Optional[str] = None
    summary: Optional[str] = None
    content_markdown: Optional[str] = None
    cover_image_url: Optional[str] = None
    cover_image_alt: Optional[str] = None
    category_id: Optional[int] = None
    tag_ids: Optional[list[int]] = None
    seo_title: Optional[str] = None
    seo_description: Optional[str] = None
    seo_keywords: Optional[list[str]] = None
    # ── GEO（生成式引擎优化）字段；geo_target_queries 仅内部使用 ──
    geo_answer: Optional[str] = Field(None, max_length=2000)
    geo_takeaways: Optional[list[GeoTakeaway]] = Field(None, max_length=8)
    geo_faq: Optional[list[FaqItem]] = Field(None, max_length=10)
    geo_citations: Optional[list[CitationItem]] = Field(None, max_length=20)
    geo_entities: Optional[list[GeoEntity]] = Field(None, max_length=20)
    geo_target_queries: Optional[list[GeoTargetQuery]] = Field(None, max_length=10)
    canonical_url: Optional[str] = None
    og_image_url: Optional[str] = None
    source_type: Optional[Literal["original", "reprint", "translation"]] = None
    source_name: Optional[str] = None
    source_url: Optional[str] = None
    authorization_note: Optional[str] = None
    disclaimer: Optional[str] = None
    scheduled_at: Optional[str] = None
    base_updated_at: Optional[str] = None


class ReviewIn(BaseModel):
    decision: Literal["approve", "reject"]
    notes: Optional[str] = None
    publish_now: bool = False
    scheduled_at: Optional[str] = None


class ScheduleIn(BaseModel):
    publish_at: str


class ReasonIn(BaseModel):
    reason: Optional[str] = None
    note: Optional[str] = None


class PinIn(BaseModel):
    pinned: bool
    pin_weight: Optional[int] = None


class ReorderIn(BaseModel):
    items: list[dict[str, int]] = Field(default_factory=list)


class CategoryIn(BaseModel):
    code: Optional[str] = None
    name: Optional[str] = None
    name_en: Optional[str] = None
    name_de: Optional[str] = None
    description: Optional[str] = None
    parent_id: Optional[int] = None
    sort_order: Optional[int] = None
    is_active: Optional[bool] = None


class TagIn(BaseModel):
    name: Optional[str] = None
    slug: Optional[str] = None
    name_en: Optional[str] = None
    name_de: Optional[str] = None
    color: Optional[str] = None


class TranslationIn(BaseModel):
    """A29 译文 upsert 请求体（``TranslationPayload``）。"""

    slug: Optional[str] = None
    title: Optional[str] = None
    subtitle: Optional[str] = None
    summary: Optional[str] = None
    content_markdown: Optional[str] = None
    seo_title: Optional[str] = None
    seo_description: Optional[str] = None
    seo_keywords: Optional[list[str]] = None
    # ── GEO（生成式引擎优化）字段；geo_target_queries 仅内部使用 ──
    geo_answer: Optional[str] = Field(None, max_length=2000)
    geo_takeaways: Optional[list[GeoTakeaway]] = Field(None, max_length=8)
    geo_faq: Optional[list[FaqItem]] = Field(None, max_length=10)
    geo_citations: Optional[list[CitationItem]] = Field(None, max_length=20)
    geo_entities: Optional[list[GeoEntity]] = Field(None, max_length=20)
    geo_target_queries: Optional[list[GeoTargetQuery]] = Field(None, max_length=10)
    cover_image_url: Optional[str] = None
    cover_image_alt: Optional[str] = None
    # 译文乐观锁基准（该 locale 已有译文行时与 updated_at 比对）
    base_updated_at: Optional[datetime] = None


#: 契约别名：路由层/调用方按 ``TranslationPayload`` 引用译文请求体
TranslationPayload = TranslationIn


# ══════════════════════════════════════════════════════════════════════════
# A16 / A17–A24 / A32 / A15 —— 静态路径（必须声明在 /{article_id} 之前）
# ══════════════════════════════════════════════════════════════════════════


@router.post("/uploads")
async def upload_image(
    file: UploadFile = File(...),
    _user: User = Depends(require_permissions(["news:update"])),
) -> dict[str, Any]:
    """A16 图片上传：8MB 上限 + 魔数 + Pillow 二次编码 WebP + UUID 文件名。"""
    return await process_news_image(file)


@router.get("/categories")
async def list_categories(
    include_inactive: bool = Query(False),
    _user: User = Depends(require_permissions(["news:read"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    return await svc.list_categories(db, include_inactive=include_inactive)


@router.post("/categories", status_code=status.HTTP_201_CREATED)
async def create_category(
    payload: CategoryIn,
    user: User = Depends(require_permissions(["news:publish"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    row = await svc.create_category(db, data=payload.model_dump(exclude_unset=True))
    return {
        "id": int(row.id),
        "code": row.code,
        "name": row.name,
        "name_en": row.name_en,
        "name_de": row.name_de,
        "description": row.description,
        "parent_id": row.parent_id,
        "sort_order": int(row.sort_order or 0),
        "is_active": bool(row.is_active),
    }


@router.put("/categories/{category_id}")
async def update_category(
    category_id: int,
    payload: CategoryIn,
    user: User = Depends(require_permissions(["news:publish"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    row = await svc.update_category(
        db, category_id=category_id, data=payload.model_dump(exclude_unset=True)
    )
    return {
        "id": int(row.id),
        "code": row.code,
        "name": row.name,
        "name_en": row.name_en,
        "name_de": row.name_de,
        "description": row.description,
        "parent_id": row.parent_id,
        "sort_order": int(row.sort_order or 0),
        "is_active": bool(row.is_active),
    }


@router.delete("/categories/{category_id}", status_code=status.HTTP_204_NO_CONTENT, response_class=Response)
async def delete_category(
    category_id: int,
    user: User = Depends(require_permissions(["news:publish"])),
    db: AsyncSession = Depends(get_db_session),
):
    await svc.delete_category(db, category_id=category_id)


@router.get("/tags")
async def list_tags(
    q: Optional[str] = Query(None, max_length=50),
    limit: int = Query(100, ge=1, le=500),
    _user: User = Depends(require_permissions(["news:read"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    return await svc.list_tags(db, q=q, limit=limit)


@router.post("/tags", status_code=status.HTTP_201_CREATED)
async def create_tag(
    payload: TagIn,
    user: User = Depends(require_permissions(["news:update"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    row = await svc.create_tag(db, data=payload.model_dump(exclude_unset=True))
    return {
        "id": int(row.id),
        "name": row.name,
        "slug": row.slug,
        "name_en": row.name_en,
        "name_de": row.name_de,
        "color": row.color,
        "usage_count": int(row.usage_count or 0),
    }


@router.put("/tags/{tag_id}")
async def update_tag(
    tag_id: int,
    payload: TagIn,
    user: User = Depends(require_permissions(["news:update"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    row = await svc.update_tag(db, tag_id=tag_id, data=payload.model_dump(exclude_unset=True))
    return {
        "id": int(row.id),
        "name": row.name,
        "slug": row.slug,
        "name_en": row.name_en,
        "name_de": row.name_de,
        "color": row.color,
        "usage_count": int(row.usage_count or 0),
    }


@router.delete("/tags/{tag_id}", status_code=status.HTTP_204_NO_CONTENT, response_class=Response)
async def delete_tag(
    tag_id: int,
    user: User = Depends(require_permissions(["news:update"])),
    db: AsyncSession = Depends(get_db_session),
):
    await svc.delete_tag(db, tag_id=tag_id)


@router.get("/stats")
async def stats(
    _user: User = Depends(require_permissions(["news:read"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    """A32 概览统计。"""
    return await svc.stats(db)


@router.post("/reorder")
async def reorder_articles(
    payload: ReorderIn,
    request: Request,
    user: User = Depends(require_permissions(["news:update"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    """A15 批量调整置顶权重（1..200 条，单事务）。"""
    items = [(int(item["id"]), int(item.get("pin_weight", 0))) for item in payload.items]
    updated = await svc.reorder_articles(
        db, items=items, actor=user, ip_address=_ip(request), user_agent=_ua(request)
    )
    return {"updated": int(updated)}


# ══════════════════════════════════════════════════════════════════════════
# A1 / A2 —— 列表与新建
# ══════════════════════════════════════════════════════════════════════════


@router.get("")
async def list_articles(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=50),
    status_filter: Optional[str] = Query(None, alias="status"),
    category_id: Optional[int] = None,
    tag_id: Optional[int] = None,
    author_id: Optional[int] = None,
    q: Optional[str] = Query(None, max_length=100),
    locale: Optional[str] = Query(None),
    sort: str = Query("updated_at_desc"),
    _user: User = Depends(require_permissions(["news:read"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    """A1 稿件列表（管理端，含全部 6 态）。"""
    return await svc.list_articles(
        db,
        page=page,
        page_size=page_size,
        status=status_filter,
        category_id=category_id,
        tag_id=tag_id,
        author_id=author_id,
        q=q,
        locale=locale,
        sort=sort,
    )


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_article(
    payload: ArticleIn,
    request: Request,
    user: User = Depends(require_permissions(["news:create"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    """A2 新建草稿（slug 缺省自动生成）。"""
    data = payload.model_dump(exclude_unset=True, exclude_none=True)
    if data.get("scheduled_at"):
        data["scheduled_at"] = _parse_dt(data["scheduled_at"])
    article = await svc.create_article(
        db, data=data, actor=user, ip_address=_ip(request), user_agent=_ua(request)
    )
    return await svc.project_admin_detail(db, article)


# ══════════════════════════════════════════════════════════════════════════
# A3 / A4 / A5 —— 详情、保存、删除
# ══════════════════════════════════════════════════════════════════════════


@router.get("/{article_id}")
async def get_article(
    article_id: int,
    _user: User = Depends(require_permissions(["news:read"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    article = await svc.get_article_or_404(db, article_id)
    return await svc.project_admin_detail(db, article)


@router.put("/{article_id}")
async def update_article(
    article_id: int,
    payload: ArticleIn,
    request: Request,
    autosave: bool = Query(False),
    user: User = Depends(require_permissions(["news:update"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    """A4 保存：``autosave=1`` 允许只传变更字段；``base_updated_at`` 触发乐观锁。"""
    data = payload.model_dump(exclude_unset=True)
    if "scheduled_at" in data:
        data["scheduled_at"] = _parse_dt(data["scheduled_at"])
    # 乐观锁基准：服务层要求 datetime，请求体是 ISO 字符串
    if "base_updated_at" in data:
        data["base_updated_at"] = _parse_dt(data["base_updated_at"])
    article = await svc.update_article(
        db,
        article_id=article_id,
        data=data,
        autosave=autosave,
        actor=user,
        ip_address=_ip(request),
        user_agent=_ua(request),
    )
    return await svc.project_admin_detail(db, article)


@router.delete("/{article_id}", status_code=status.HTTP_204_NO_CONTENT, response_class=Response)
async def delete_article(
    article_id: int,
    request: Request,
    user: User = Depends(require_permissions(["news:delete"])),
    db: AsyncSession = Depends(get_db_session),
):
    await svc.delete_article(
        db,
        article_id=article_id,
        actor=user,
        is_admin=_is_admin(user),
        ip_address=_ip(request),
        user_agent=_ua(request),
    )


# ══════════════════════════════════════════════════════════════════════════
# A6–A14 —— 状态机与置顶
# ══════════════════════════════════════════════════════════════════════════


@router.post("/{article_id}/submit")
async def submit_article(
    article_id: int,
    request: Request,
    user: User = Depends(require_permissions(["news:update"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    article = await svc.submit_article(
        db,
        article_id=article_id,
        actor=user,
        is_admin=_is_admin(user),
        ip_address=_ip(request),
        user_agent=_ua(request),
    )
    return await svc.project_admin_detail(db, article)


@router.post("/{article_id}/withdraw")
async def withdraw_article(
    article_id: int,
    request: Request,
    user: User = Depends(require_permissions(["news:update"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    article = await svc.withdraw_article(
        db,
        article_id=article_id,
        actor=user,
        is_admin=_is_admin(user),
        ip_address=_ip(request),
        user_agent=_ua(request),
    )
    return await svc.project_admin_detail(db, article)


@router.post("/{article_id}/review")
async def review_article(
    article_id: int,
    payload: ReviewIn,
    request: Request,
    user: User = Depends(require_permissions(["news:review"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    article = await svc.review_article(
        db,
        article_id=article_id,
        decision=payload.decision,
        notes=payload.notes,
        publish_now=payload.publish_now,
        scheduled_at=_parse_dt(payload.scheduled_at),
        actor=user,
        ip_address=_ip(request),
        user_agent=_ua(request),
    )
    return await svc.project_admin_detail(db, article)


@router.post("/{article_id}/publish")
async def publish_article(
    article_id: int,
    request: Request,
    user: User = Depends(require_permissions(["news:publish"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    article = await svc.publish_article(
        db, article_id=article_id, actor=user, ip_address=_ip(request), user_agent=_ua(request)
    )
    return await svc.project_admin_detail(db, article)


@router.post("/{article_id}/unpublish")
async def unpublish_article(
    article_id: int,
    request: Request,
    # 理由是可选的：允许客户端直接 POST 空体（以前空体会 422 body: Field required）
    payload: ReasonIn | None = None,
    user: User = Depends(require_permissions(["news:publish"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    article = await svc.unpublish_article(
        db,
        article_id=article_id,
        reason=payload.reason if payload else None,
        actor=user,
        ip_address=_ip(request),
        user_agent=_ua(request),
    )
    return await svc.project_admin_detail(db, article)


@router.post("/{article_id}/schedule")
async def schedule_article(
    article_id: int,
    payload: ScheduleIn,
    request: Request,
    user: User = Depends(require_permissions(["news:publish"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    publish_at = _parse_dt(payload.publish_at)
    if publish_at is None:
        raise svc.api_error("SCHEDULED_AT_REQUIRED", "请提供 publish_at")
    article = await svc.schedule_article(
        db,
        article_id=article_id,
        publish_at=publish_at,
        actor=user,
        ip_address=_ip(request),
        user_agent=_ua(request),
    )
    return await svc.project_admin_detail(db, article)


@router.post("/{article_id}/archive")
async def archive_article(
    article_id: int,
    request: Request,
    # 理由是可选的：允许客户端直接 POST 空体（以前空体会 422 body: Field required）
    payload: ReasonIn | None = None,
    user: User = Depends(require_permissions(["news:publish"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    article = await svc.archive_article(
        db,
        article_id=article_id,
        reason=payload.reason if payload else None,
        actor=user,
        ip_address=_ip(request),
        user_agent=_ua(request),
    )
    return await svc.project_admin_detail(db, article)


@router.post("/{article_id}/restore")
async def restore_article(
    article_id: int,
    request: Request,
    user: User = Depends(require_permissions(["news:publish"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    article = await svc.restore_article(
        db, article_id=article_id, actor=user, ip_address=_ip(request), user_agent=_ua(request)
    )
    return await svc.project_admin_detail(db, article)


@router.post("/{article_id}/pin")
async def pin_article(
    article_id: int,
    payload: PinIn,
    request: Request,
    user: User = Depends(require_permissions(["news:update"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    article = await svc.pin_article(
        db,
        article_id=article_id,
        pinned=payload.pinned,
        pin_weight=payload.pin_weight,
        actor=user,
        ip_address=_ip(request),
        user_agent=_ua(request),
    )
    return await svc.project_admin_detail(db, article)


# ══════════════════════════════════════════════════════════════════════════
# A25–A28 —— 修订与预览
# ══════════════════════════════════════════════════════════════════════════


@router.get("/{article_id}/revisions")
async def list_revisions(
    article_id: int,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    _user: User = Depends(require_permissions(["news:read"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    return await svc.list_revisions(db, article_id=article_id, page=page, page_size=page_size)


@router.get("/{article_id}/revisions/{revision_id}")
async def get_revision(
    article_id: int,
    revision_id: int,
    _user: User = Depends(require_permissions(["news:read"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    return await svc.get_revision(db, article_id=article_id, revision_id=revision_id)


@router.post("/{article_id}/revisions/{revision_id}/restore")
async def restore_revision(
    article_id: int,
    revision_id: int,
    request: Request,
    # 理由是可选的：允许客户端直接 POST 空体（以前空体会 422 body: Field required）
    payload: ReasonIn | None = None,
    user: User = Depends(require_permissions(["news:update"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    return await svc.restore_revision(
        db,
        article_id=article_id,
        revision_id=revision_id,
        note=payload.note if payload else None,
        actor=user,
        ip_address=_ip(request),
        user_agent=_ua(request),
    )


@router.post("/{article_id}/preview-token")
async def preview_token(
    article_id: int,
    _user: User = Depends(require_permissions(["news:read"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    return await svc.issue_preview_token(db, article_id=article_id)


# ══════════════════════════════════════════════════════════════════════════
# A29–A31 —— 译文
# ══════════════════════════════════════════════════════════════════════════


@router.get("/{article_id}/translations")
async def list_translations(
    article_id: int,
    _user: User = Depends(require_permissions(["news:read"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    """A29 译文列表（含正文）：编辑器加载 en/de 现有译文。"""
    items = await svc.list_translations(db, article_id=article_id)
    return {"items": items, "total": len(items)}


@router.put("/{article_id}/translations/{locale}")
async def upsert_translation(
    article_id: int,
    locale: str,
    payload: TranslationIn,
    user: User = Depends(require_permissions(["news:update"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    data = payload.model_dump(exclude_unset=True)
    base_updated_at = data.pop("base_updated_at", None)
    row = await svc.upsert_translation(
        db,
        article_id=article_id,
        locale=locale,
        data=data,
        base_updated_at=base_updated_at,
    )
    # 返回完整译文投影（与 GET /{id}/translations 列表项同结构）
    return svc.project_translation_full(row)


@router.delete("/{article_id}/translations/{locale}", status_code=status.HTTP_204_NO_CONTENT, response_class=Response)
async def delete_translation(
    article_id: int,
    locale: str,
    user: User = Depends(require_permissions(["news:publish"])),
    db: AsyncSession = Depends(get_db_session),
):
    await svc.delete_translation(db, article_id=article_id, locale=locale)


@router.post("/{article_id}/translations/{locale}/publish")
async def publish_translation(
    article_id: int,
    locale: str,
    request: Request,
    user: User = Depends(require_permissions(["news:publish"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    return await svc.publish_translation(
        db,
        article_id=article_id,
        locale=locale,
        actor=user,
        ip_address=_ip(request),
        user_agent=_ua(request),
    )


# ══════════════════════════════════════════════════════════════════════════
# A33–A34 —— 机器翻译与人工校订
# ══════════════════════════════════════════════════════════════════════════


class MachineTranslateIn(BaseModel):
    """A33 机器翻译请求体。"""

    #: 已人工校订的译文默认拒绝覆盖，避免静默丢弃校订结果
    overwrite: bool = False


class TranslationReviewIn(BaseModel):
    """A34 人工校订确认请求体。"""

    notes: Optional[str] = Field(default=None, max_length=1000)


@router.post("/{article_id}/translations/{locale}/machine-translate")
async def machine_translate_translation(
    article_id: int,
    locale: str,
    request: Request,
    payload: MachineTranslateIn | None = None,
    user: User = Depends(require_permissions(["news:update"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    """A33 机器翻译：生成 en/de 草稿并标记「机器翻译待审」（未校订不可发布）。"""
    return await svc.machine_translate_translation(
        db,
        article_id=article_id,
        locale=locale,
        actor=user,
        overwrite=bool(payload.overwrite) if payload else False,
        ip_address=_ip(request),
        user_agent=_ua(request),
    )


@router.post("/{article_id}/translations/{locale}/review")
async def review_translation(
    article_id: int,
    locale: str,
    request: Request,
    payload: TranslationReviewIn | None = None,
    user: User = Depends(require_permissions(["news:review"])),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    """A34 人工校订确认：通过后才允许发布机器翻译稿。"""
    return await svc.review_translation(
        db,
        article_id=article_id,
        locale=locale,
        actor=user,
        notes=payload.notes if payload else None,
        ip_address=_ip(request),
        user_agent=_ua(request),
    )
