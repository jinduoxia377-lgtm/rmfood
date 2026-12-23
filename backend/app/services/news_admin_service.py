"""莱茵新闻管理端服务层（A1–A32 的业务实现，03-backend.md §3.3/§3.4）

设计约束
--------
1. **路由文件只做「解析请求 + 调服务 + 返回」**：所有 DB 查询、校验、事务、
   审计都收敛在本模块，便于单测（服务层可直接用 ``db_session`` 测）。
2. **状态转换一律走 ``news_service.transition``**（条件 UPDATE，防并发）；
   本模块**绝不**先 SELECT 再 UPDATE 状态列。
3. **审计**：每次状态变更/置顶/排序/删除/译文发布/修订恢复都显式调
   ``AuditService.log(resource_type=AuditResourceType.NEWS_ARTICLE)``；
   ``AuditService.log`` 内部自带 commit，故业务事务先提交、审计后写
   （审计失败不回滚业务——审计是旁路，不能阻断编辑流程）。
4. **乐观锁（A4）**：``base_updated_at`` 与 DB ``updated_at`` 比对，
   不一致 → 409 ``EDIT_CONFLICT``（响应体附当前对象快照，供前端弹「他人已修改」）。
5. **内容锁（§2.3）**：``published``/``scheduled`` 只允许改
   ``is_pinned/pin_weight/seo_*/canonical_url/og_image_url/cover_image_url/
   cover_image_alt/category_id/tag_ids/translations``；改正文类字段 →
   409 ``CONTENT_LOCKED_WHILE_PUBLISHED``。
6. **投影**：管理端 snake_case 白名单投影，绝不 ``model_dump()`` ORM 对象
   （避免泄漏 ``review_notes`` 之外的内部列或触发异步懒加载）。
"""
from __future__ import annotations

import asyncio
import logging
import re
from datetime import datetime, timezone
from typing import Any, Iterable, Sequence

from fastapi import HTTPException, status
from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.database.session import AsyncSessionLocal
from ..core.middleware.audit_system import (
    AuditAction,
    AuditResourceType,
    AuditService,
    AuditSeverity,
)
from ..models.enums import NewsStatus
from ..models.news import (
    NewsArticle,
    NewsArticleRevision,
    NewsArticleTag,
    NewsArticleTranslation,
    NewsCategory,
    NewsTag,
)
from ..models.user_model import User
from ..models.utils import now_utc_mapped
from ..utils.news_safety import (
    build_plain_text,
    count_words,
    find_unsafe_markdown,
    is_valid_slug,
    slugify_title,
)
from . import news_mt_service, news_service

logger = logging.getLogger(__name__)

S = NewsStatus

#: 已发布/定时状态下**允许**修改的字段（§2.3）
MUTABLE_WHILE_PUBLISHED = frozenset(
    {
        "is_pinned",
        "pin_weight",
        "seo_title",
        "seo_description",
        "seo_keywords",
        "canonical_url",
        "og_image_url",
        "cover_image_url",
        "cover_image_alt",
        "category_id",
        "tag_ids",
        "translations",
    }
)

#: 正文类字段（发布态改它们 → CONTENT_LOCKED_WHILE_PUBLISHED）
CONTENT_FIELDS = frozenset({"title", "subtitle", "summary", "content_markdown"})

#: 译文允许的语言（zh-CN 是 canonical，不走译文端点）
TRANSLATION_LOCALES = ("en", "de")

#: 每篇保留的修订版本上限（§1.2：保留最近 30 版）
MAX_REVISIONS_PER_ARTICLE = 30


# ══════════════════════════════════════════════════════════════════════════
# 1. 通用辅助
# ══════════════════════════════════════════════════════════════════════════


def api_error(code: str, message: str, status_code: int = status.HTTP_400_BAD_REQUEST) -> HTTPException:
    """机器可读错误体：``{"detail": {"error_code", "message"}}``（§3.7）。"""
    return HTTPException(status_code=status_code, detail={"error_code": code, "message": message})


def _escape_like(term: str) -> str:
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def as_naive_utc(value: datetime | None) -> datetime | None:
    """统一成「naive UTC」以便与 DB 读回的 ``TIMESTAMPTZ``（asyncpg 给 aware）比较。

    前端 ISO 串可能带任意偏移/微秒精度，直接比较会因 tz/精度差异误判冲突。
    """
    if value is None:
        return None
    if value.tzinfo is None:
        return value
    return value.astimezone(timezone.utc).replace(tzinfo=None)


def _same_instant(left: datetime | None, right: datetime | None) -> bool:
    """两个时间是否代表同一时刻（None 视为相等，用于「未提供」场景）。

    按**秒**比较：对外线格式 ``iso_utc`` 只序列化到秒，而 DB 的 ``TIMESTAMPTZ``
    带微秒。若按微秒比较，前端把刚拿到的 ``updated_at`` 原样回传也会被判成冲突，
    导致每次 PUT 都 409 EDIT_CONFLICT（乐观锁变成「永远锁死」，实测复现）。
    """
    if left is None and right is None:
        return True
    if left is None or right is None:
        return False
    left_naive = as_naive_utc(left)
    right_naive = as_naive_utc(right)
    if left_naive is None or right_naive is None:
        return False
    return left_naive.replace(microsecond=0) == right_naive.replace(microsecond=0)


def _json_list_or_none(value: Any) -> list[Any] | None:
    """JSON 列表字段归一：缺省/空列表统一存 NULL，读出投影再兜底为 []。"""
    return list(value or []) or None


def validate_markdown(content_markdown: str | None) -> str:
    """正文安全校验（§6.1：锁 Markdown、拒危险片段）→ 400 ``UNSAFE_CONTENT``。"""
    text = content_markdown or ""
    violations = find_unsafe_markdown(text)
    if violations:
        raise api_error(
            "UNSAFE_CONTENT",
            f"正文包含不允许的片段: {', '.join(violations)}",
            status.HTTP_400_BAD_REQUEST,
        )
    return text


def validate_source(source_type: str | None, authorization_note: str | None) -> str:
    """转载合规（§6.6）：``reprint`` 必须有 ``authorization_note``。"""
    normalized = (source_type or "original").strip() or "original"
    if normalized not in ("original", "reprint", "translation"):
        raise api_error("INVALID_SOURCE_TYPE", "source_type 只允许 original/reprint/translation")
    if normalized == "reprint" and not (authorization_note or "").strip():
        raise api_error(
            "AUTHORIZATION_REQUIRED",
            "转载（reprint）必须填写授权备注 authorization_note",
        )
    return normalized


async def get_category(db: AsyncSession, category_id: int) -> NewsCategory:
    row = (
        await db.execute(
            select(NewsCategory).where(
                NewsCategory.id == category_id, NewsCategory.deleted_at.is_(None)
            )
        )
    ).scalar_one_or_none()
    if row is None:
        raise api_error("INVALID_CATEGORY", f"分类不存在: {category_id}")
    return row


async def get_tags(db: AsyncSession, tag_ids: Sequence[int]) -> list[NewsTag]:
    ids = list(dict.fromkeys(int(tag_id) for tag_id in tag_ids))
    if not ids:
        raise api_error("INVALID_TAG", "至少需要 1 个标签")
    rows = (await db.execute(select(NewsTag).where(NewsTag.id.in_(ids)))).scalars().all()
    if len(rows) != len(ids):
        found = {int(row.id) for row in rows}
        raise api_error("INVALID_TAG", f"标签不存在: {sorted(set(ids) - found)}")
    return list(rows)


async def get_article_or_404(
    db: AsyncSession, article_id: int, *, include_deleted: bool = False
) -> NewsArticle:
    article = await news_service.get_article(db, article_id, include_deleted=include_deleted)
    if article is None:
        raise api_error(
            "ARTICLE_NOT_FOUND", "文章不存在", status.HTTP_404_NOT_FOUND
        )
    return article


async def set_article_tags(db: AsyncSession, article_id: int, tag_ids: Sequence[int]) -> None:
    """全量重设文章标签（先校验存在性与数量，再重建关联）。"""
    if not tag_ids:
        raise api_error("INVALID_TAG", "至少需要 1 个标签")
    if len(set(tag_ids)) > 5:
        raise api_error("INVALID_TAG", "单篇文章最多 5 个标签")
    tags = await get_tags(db, tag_ids)
    wanted = {int(tag.id) for tag in tags}
    current = set(
        (
            await db.execute(
                select(NewsArticleTag.tag_id).where(NewsArticleTag.article_id == article_id)
            )
        ).scalars()
    )
    if current - wanted:
        await db.execute(
            delete(NewsArticleTag).where(
                NewsArticleTag.article_id == article_id,
                NewsArticleTag.tag_id.in_(tuple(current - wanted)),
            )
        )
    for tag_id in wanted - current:
        db.add(NewsArticleTag(article_id=article_id, tag_id=tag_id))


async def _tag_ids_of(db: AsyncSession, article_id: int) -> list[int]:
    return list(
        (
            await db.execute(
                select(NewsArticleTag.tag_id).where(NewsArticleTag.article_id == article_id)
            )
        ).scalars()
    )


async def _refresh_usage_count(db: AsyncSession, tag_ids: Iterable[int]) -> None:
    """按已发布文章重算 ``news_tags.usage_count``（允许短暂偏差，§5.5）。"""
    ids = list(dict.fromkeys(int(tag_id) for tag_id in tag_ids))
    for tag_id in ids:
        count = (
            await db.execute(
                select(func.count())
                .select_from(NewsArticleTag)
                .join(NewsArticle, NewsArticle.id == NewsArticleTag.article_id)
                .where(
                    NewsArticleTag.tag_id == tag_id,
                    NewsArticle.status == S.PUBLISHED.value,
                    NewsArticle.deleted_at.is_(None),
                )
            )
        ).scalar() or 0
        await db.execute(
            update(NewsTag).where(NewsTag.id == tag_id).values(usage_count=int(count))
        )


async def audit_news(
    db: AsyncSession,
    *,
    action: AuditAction,
    actor: User | None,
    article_id: int | None,
    details: dict[str, Any] | None = None,
    severity: AuditSeverity = AuditSeverity.INFO,
    ip_address: str | None = None,
    user_agent: str | None = None,
) -> None:
    """显式业务审计（§6.4）；失败只记 warning，绝不阻断业务。"""
    if actor is None:
        return
    try:
        await AuditService(db).log(
            action=action,
            resource_type=AuditResourceType.NEWS_ARTICLE,
            user_id=int(actor.id),
            username=actor.username,
            resource_id=str(article_id) if article_id is not None else None,
            details=details or {},
            severity=severity,
            ip_address=ip_address,
            user_agent=user_agent,
        )
    except Exception as exc:  # noqa: BLE001 - 审计旁路，失败不阻断
        logger.warning("[NewsAudit] 审计写入失败（非致命）: %s", exc)


# ══════════════════════════════════════════════════════════════════════════
# 2. 管理端投影（snake_case 白名单，§3.4）
# ══════════════════════════════════════════════════════════════════════════


def _translation_map(
    translations: Sequence[NewsArticleTranslation],
) -> dict[str, dict[str, Any]]:
    return {
        item.locale: {
            "slug": item.slug,
            "is_published": bool(item.is_published),
            "published_at": news_service.iso_utc(item.published_at),
            "updated_at": news_service.iso_utc(item.updated_at),
        }
        for item in translations
    }


def _content_locales(article: NewsArticle, translations: Sequence[NewsArticleTranslation]) -> list[str]:
    locales = ["zh-CN"]
    for item in translations:
        if item.is_published:
            code = news_service.public_locale_for_translation(item.locale)
            if code not in locales:
                locales.append(code)
    return locales


async def project_admin_item(
    db: AsyncSession,
    article: NewsArticle,
    *,
    category: NewsCategory | None = None,
    tags: Sequence[NewsTag] | None = None,
    author: User | None = None,
    translations: Sequence[NewsArticleTranslation] | None = None,
) -> dict[str, Any]:
    """``AdminNewsItem``（A1/A3 共用；不返回正文）。"""
    if category is None and article.category_id:
        category = (
            await db.execute(select(NewsCategory).where(NewsCategory.id == article.category_id))
        ).scalar_one_or_none()
    if tags is None:
        tag_rows = (
            await db.execute(
                select(NewsTag)
                .join(NewsArticleTag, NewsArticleTag.tag_id == NewsTag.id)
                .where(NewsArticleTag.article_id == article.id)
                .order_by(NewsTag.id)
            )
        ).scalars().all()
        tags = list(tag_rows)
    if translations is None:
        translations = (
            await db.execute(
                select(NewsArticleTranslation)
                .where(NewsArticleTranslation.article_id == article.id)
                .order_by(NewsArticleTranslation.locale)
            )
        ).scalars().all()
    if author is None and article.author_id:
        author = (
            await db.execute(select(User).where(User.id == article.author_id))
        ).scalar_one_or_none()

    return {
        "id": int(article.id),
        "slug": article.slug,
        "title": article.title,
        "subtitle": article.subtitle,
        "summary": article.summary,
        "category_id": article.category_id,
        "category": (
            {"code": category.code, "name": category.name} if category is not None else None
        ),
        "tag_ids": [int(tag.id) for tag in tags],
        "tag_names": [tag.name for tag in tags],
        "author_id": article.author_id,
        "author_name": (author.full_name or author.username) if author is not None else None,
        "reviewer_id": article.reviewer_id,
        "status": article.status,
        "is_pinned": bool(article.is_pinned),
        "pin_weight": int(article.pin_weight or 0),
        "view_count": int(article.view_count or 0),
        "word_count": int(article.word_count or 0),
        "scheduled_at": news_service.iso_utc(article.scheduled_at),
        "published_at": news_service.iso_utc(article.published_at),
        "offline_at": news_service.iso_utc(article.offline_at),
        "archived_at": news_service.iso_utc(article.archived_at),
        "reviewed_at": news_service.iso_utc(article.reviewed_at),
        "updated_at": news_service.iso_utc(article.updated_at),
        "created_at": news_service.iso_utc(article.created_at),
        "content_locales": _content_locales(article, translations),
        "translations": _translation_map(translations),
    }


async def project_admin_detail(db: AsyncSession, article: NewsArticle) -> dict[str, Any]:
    """``AdminNewsDetail`` = item + 正文/SEO/来源/审核备注/修订计数。"""
    payload = await project_admin_item(db, article)
    revision_count = (
        await db.execute(
            select(func.count())
            .select_from(NewsArticleRevision)
            .where(NewsArticleRevision.article_id == article.id)
        )
    ).scalar() or 0
    payload.update(
        {
            "content_markdown": article.content_markdown,
            "cover_image_url": article.cover_image_url,
            "cover_image_alt": article.cover_image_alt,
            "seo_title": article.seo_title,
            "seo_description": article.seo_description,
            "seo_keywords": list(article.seo_keywords or []),
            # GEO（管理端详情返回全部 6 个字段，含内部字段 geo_target_queries）
            "geo_answer": article.geo_answer,
            "geo_takeaways": list(article.geo_takeaways or []),
            "geo_faq": list(article.geo_faq or []),
            "geo_citations": list(article.geo_citations or []),
            "geo_entities": list(article.geo_entities or []),
            "geo_target_queries": list(article.geo_target_queries or []),
            "canonical_url": article.canonical_url,
            "og_image_url": article.og_image_url,
            "source_type": article.source_type,
            "source_name": article.source_name,
            "source_url": article.source_url,
            "authorization_note": article.authorization_note,
            "disclaimer": article.disclaimer,
            "review_notes": article.review_notes,
            "locale": article.locale,
            "published_revision_id": article.published_revision_id,
            "revisions_count": int(revision_count),
            # 乐观锁基准：前端 PUT 时原样回传（§3.3 A4）
            "updated_at": news_service.iso_utc(article.updated_at),
        }
    )
    return payload


# ══════════════════════════════════════════════════════════════════════════
# 3. A1 列表
# ══════════════════════════════════════════════════════════════════════════


def _parse_statuses(raw: str | None) -> list[str]:
    if not raw:
        return []
    values: list[str] = []
    valid = {item.value for item in S}
    for part in raw.split(","):
        code = part.strip()
        if not code:
            continue
        if code not in valid:
            raise api_error(
                "INVALID_STATUS", f"未知状态: {code}（可选 {sorted(valid)}）"
            )
        values.append(code)
    return values


async def list_articles(
    db: AsyncSession,
    *,
    page: int = 1,
    page_size: int = 20,
    status: str | None = None,
    category_id: int | None = None,
    tag_id: int | None = None,
    author_id: int | None = None,
    q: str | None = None,
    locale: str | None = None,
    sort: str = "updated_at_desc",
) -> dict[str, Any]:
    """A1 稿件列表：多状态筛选 + 分类/标签/作者/搜索 + 排序 + 分页。"""
    conditions: list[Any] = [NewsArticle.deleted_at.is_(None)]
    statuses = _parse_statuses(status)
    if statuses:
        conditions.append(NewsArticle.status.in_(tuple(statuses)))
    if category_id:
        conditions.append(NewsArticle.category_id == category_id)
    if author_id:
        conditions.append(NewsArticle.author_id == author_id)
    if tag_id:
        conditions.append(
            NewsArticle.id.in_(
                select(NewsArticleTag.article_id).where(NewsArticleTag.tag_id == tag_id)
            )
        )
    if q:
        term = f"%{_escape_like(q.strip())}%"
        conditions.append(
            or_(
                NewsArticle.title.ilike(term, escape="\\"),
                NewsArticle.summary.ilike(term, escape="\\"),
                NewsArticle.plain_text.ilike(term, escape="\\"),
            )
        )
    if locale:
        normalized = locale.strip().lower()
        if normalized in ("en", "de"):
            conditions.append(
                NewsArticle.id.in_(
                    select(NewsArticleTranslation.article_id).where(
                        NewsArticleTranslation.locale == normalized,
                        NewsArticleTranslation.is_published.is_(True),
                    )
                )
            )
        elif normalized not in ("zh", "zh-cn"):
            raise api_error("INVALID_LOCALE", "locale 只允许 zh-CN/en/de")

    order_by: list[Any]
    if sort == "created_at_desc":
        order_by = [NewsArticle.created_at.desc(), NewsArticle.id.desc()]
    elif sort == "updated_at_desc":
        order_by = [NewsArticle.updated_at.desc(), NewsArticle.id.desc()]
    else:
        raise api_error("INVALID_SORT", "sort 只允许 updated_at_desc / created_at_desc")

    total = int(
        (
            await db.execute(select(func.count()).select_from(NewsArticle).where(*conditions))
        ).scalar()
        or 0
    )
    rows = (
        await db.execute(
            select(NewsArticle)
            .where(*conditions)
            .order_by(*order_by)
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).scalars().all()

    # 批量取分类/标签/作者/译文，避免 N+1
    ids = [int(row.id) for row in rows]
    categories: dict[int, NewsCategory] = {}
    if rows:
        category_ids = [row.category_id for row in rows if row.category_id]
        if category_ids:
            for category in (
                await db.execute(select(NewsCategory).where(NewsCategory.id.in_(tuple(category_ids))))
            ).scalars():
                categories[int(category.id)] = category
    tags_map: dict[int, list[NewsTag]] = {}
    if ids:
        for article_id, tag in (
            await db.execute(
                select(NewsArticleTag.article_id, NewsTag)
                .join(NewsTag, NewsTag.id == NewsArticleTag.tag_id)
                .where(NewsArticleTag.article_id.in_(tuple(ids)))
                .order_by(NewsTag.id)
            )
        ).all():
            tags_map.setdefault(int(article_id), []).append(tag)
    translations_map: dict[int, list[NewsArticleTranslation]] = {}
    if ids:
        for translation in (
            await db.execute(
                select(NewsArticleTranslation).where(
                    NewsArticleTranslation.article_id.in_(tuple(ids))
                )
            )
        ).scalars():
            translations_map.setdefault(int(translation.article_id), []).append(translation)
    authors: dict[int, User] = {}
    author_ids = [row.author_id for row in rows if row.author_id]
    if author_ids:
        for user in (
            await db.execute(select(User).where(User.id.in_(tuple(author_ids))))
        ).scalars():
            authors[int(user.id)] = user

    items = [
        await project_admin_item(
            db,
            row,
            category=categories.get(int(row.category_id)) if row.category_id else None,
            tags=tags_map.get(int(row.id), []),
            author=authors.get(int(row.author_id)) if row.author_id else None,
            translations=translations_map.get(int(row.id), []),
        )
        for row in rows
    ]
    total_pages = (total + page_size - 1) // page_size if page_size else 0
    return {
        "items": items,
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
    }


# ══════════════════════════════════════════════════════════════════════════
# 4. A2/A3/A4/A5 创建 / 详情 / 更新 / 删除
# ══════════════════════════════════════════════════════════════════════════


async def create_article(
    db: AsyncSession,
    *,
    data: dict[str, Any],
    actor: User,
    ip_address: str | None = None,
    user_agent: str | None = None,
) -> NewsArticle:
    """A2 新建草稿（``status='draft'``；slug 缺省自动生成）。

    草稿允许「不完整」（只要求标题）：分类/标签/正文的完整性校验放在
    提交审核（``ensure_article_complete``）——编辑常先落一个空稿再慢慢补，
    建稿就卡 category/tags 会让「新建」按钮形同虚设。
    """
    title = (data.get("title") or "").strip()
    content_markdown = data.get("content_markdown") or ""
    category_id = data.get("category_id")
    tag_ids = list(data.get("tag_ids") or [])

    if not title:
        raise api_error("ARTICLE_INCOMPLETE", "缺少必填字段: title")

    if content_markdown.strip():
        validate_markdown(content_markdown)
    source_type = validate_source(data.get("source_type"), data.get("authorization_note"))
    if category_id:
        await get_category(db, int(category_id))
    if tag_ids:
        await get_tags(db, tag_ids)

    explicit_slug = (data.get("slug") or "").strip()
    if explicit_slug:
        slug = await news_service.ensure_slug_available(db, explicit_slug)
    else:
        slug = await news_service.generate_unique_slug(db, title)

    plain_text = build_plain_text(content_markdown)
    article = NewsArticle(
        slug=slug,
        title=title,
        subtitle=data.get("subtitle"),
        summary=data.get("summary"),
        content_markdown=content_markdown,
        plain_text=plain_text,
        word_count=count_words(plain_text),
        cover_image_url=data.get("cover_image_url"),
        cover_image_alt=data.get("cover_image_alt"),
        category_id=int(category_id) if category_id else None,
        author_id=int(actor.id),
        status=S.DRAFT.value,
        is_pinned=bool(data.get("is_pinned", False)),
        pin_weight=int(data.get("pin_weight") or 0),
        seo_title=data.get("seo_title"),
        seo_description=data.get("seo_description"),
        seo_keywords=list(data.get("seo_keywords") or []) or None,
        geo_answer=data.get("geo_answer") or None,
        geo_takeaways=_json_list_or_none(data.get("geo_takeaways")),
        geo_faq=_json_list_or_none(data.get("geo_faq")),
        geo_citations=_json_list_or_none(data.get("geo_citations")),
        geo_entities=_json_list_or_none(data.get("geo_entities")),
        geo_target_queries=_json_list_or_none(data.get("geo_target_queries")),
        canonical_url=data.get("canonical_url"),
        og_image_url=data.get("og_image_url"),
        source_type=source_type,
        source_name=data.get("source_name"),
        source_url=data.get("source_url"),
        authorization_note=data.get("authorization_note"),
        disclaimer=data.get("disclaimer"),
        locale="zh-CN",
    )
    db.add(article)
    try:
        await db.flush()
        await set_article_tags(db, int(article.id), tag_ids)
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        logger.warning("[NewsAdmin] 创建失败（唯一约束）: %s", exc)
        raise api_error("SLUG_CONFLICT", f"slug 已被占用: {slug}", status.HTTP_409_CONFLICT)
    fresh = await get_article_or_404(db, int(article.id))

    await audit_news(
        db,
        action=AuditAction.CREATE,
        actor=actor,
        article_id=int(fresh.id),
        details={"slug": fresh.slug, "status": fresh.status, "title": fresh.title},
        ip_address=ip_address,
        user_agent=user_agent,
    )
    return fresh


def _check_optimistic_lock(article: NewsArticle, base_updated_at: datetime | None) -> None:
    if base_updated_at is None:
        return
    if not _same_instant(as_naive_utc(base_updated_at), as_naive_utc(article.updated_at)):
        raise api_error(
            "EDIT_CONFLICT",
            "文章已被他人修改，请刷新后重试",
            status.HTTP_409_CONFLICT,
        )


def _check_content_lock(article: NewsArticle, payload: dict[str, Any]) -> None:
    if article.status not in (S.PUBLISHED.value, S.SCHEDULED.value):
        return
    changed = sorted(
        key for key in CONTENT_FIELDS if key in payload and payload[key] != getattr(article, key)
    )
    if changed:
        raise api_error(
            "CONTENT_LOCKED_WHILE_PUBLISHED",
            f"已发布/已定时的文章不可修改 {', '.join(changed)}，请先下线或新建版本",
            status.HTTP_409_CONFLICT,
        )


async def update_article(
    db: AsyncSession,
    *,
    article_id: int,
    data: dict[str, Any],
    autosave: bool = False,
    actor: User,
    ip_address: str | None = None,
    user_agent: str | None = None,
) -> NewsArticle:
    """A4 更新（autosave=1 允许只传变更字段；非 autosave 做全量校验）。"""
    article = await get_article_or_404(db, article_id)
    base_updated_at = data.pop("base_updated_at", None)
    _check_content_lock(article, data)

    if not autosave:
        # 非 autosave：字段给了就必须合法（全量校验）
        if "title" in data and not (data.get("title") or "").strip():
            raise api_error("ARTICLE_INCOMPLETE", "title 不能为空")
        if "content_markdown" in data and not (data.get("content_markdown") or "").strip():
            raise api_error("ARTICLE_INCOMPLETE", "content_markdown 不能为空")
        if "category_id" in data and not data.get("category_id"):
            raise api_error("INVALID_CATEGORY", "category_id 不能为空")
        if "tag_ids" in data and not data.get("tag_ids"):
            raise api_error("INVALID_TAG", "tag_ids 至少 1 个")

    _check_optimistic_lock(article, base_updated_at)

    content_changed = False
    tag_ids = data.pop("tag_ids", None)
    translations = data.pop("translations", None)

    if "content_markdown" in data:
        validate_markdown(data["content_markdown"])
        content_changed = True
    if "title" in data:
        data["title"] = (data["title"] or "").strip()
        content_changed = content_changed or data["title"] != article.title
    if "summary" in data:
        content_changed = content_changed or data["summary"] != article.summary
    if "subtitle" in data:
        content_changed = content_changed or data["subtitle"] != article.subtitle

    if "slug" in data:
        slug = (data["slug"] or "").strip()
        if not slug:
            raise api_error("INVALID_SLUG", "slug 不能为空")
        if article.status == S.PUBLISHED.value and slug != article.slug:
            raise api_error(
                "SLUG_LOCKED_WHILE_PUBLISHED",
                "已发布文章的 slug 不可修改（URL/SEO 稳定）",
                status.HTTP_409_CONFLICT,
            )
        data["slug"] = await news_service.ensure_slug_available(
            db, slug, exclude_id=article_id
        )

    if "category_id" in data and data["category_id"]:
        await get_category(db, int(data["category_id"]))
    if "source_type" in data or "authorization_note" in data:
        data["source_type"] = validate_source(
            data.get("source_type", article.source_type),
            data.get("authorization_note", article.authorization_note),
        )
    if "seo_keywords" in data:
        data["seo_keywords"] = list(data.get("seo_keywords") or []) or None

    for key, value in data.items():
        if not hasattr(article, key):
            raise api_error("INVALID_FIELD", f"不支持修改的字段: {key}")
        setattr(article, key, value)

    if "content_markdown" in data:
        article.plain_text = build_plain_text(article.content_markdown)
        article.word_count = count_words(article.plain_text)

    # 发布态/离线态改内容 → 生成修订快照（保留历史，§1.2）；autosave 不生成
    revision_note = None
    if not autosave and content_changed and article.status in (
        S.PUBLISHED.value,
        S.OFFLINE.value,
        S.SCHEDULED.value,
        S.ARCHIVED.value,
    ):
        revision_note = "编辑保存"
        await news_service.create_revision(
            db, article, editor_id=int(actor.id), change_note=revision_note
        )

    article.updated_at = now_utc_mapped()
    if tag_ids is not None:
        await set_article_tags(db, article_id, tag_ids)
    if translations:
        await _upsert_translations(db, article_id, translations)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        logger.warning("[NewsAdmin] 更新失败（唯一约束）: %s", exc)
        raise api_error("SLUG_CONFLICT", "slug 已被占用", status.HTTP_409_CONFLICT)
    fresh = await get_article_or_404(db, article_id)
    news_service.clear_public_cache()

    await audit_news(
        db,
        action=AuditAction.UPDATE,
        actor=actor,
        article_id=article_id,
        details={
            "fields": sorted(data.keys()) + (["tag_ids"] if tag_ids is not None else []),
            "autosave": bool(autosave),
            "status": fresh.status,
            "revision_note": revision_note,
        },
        ip_address=ip_address,
        user_agent=user_agent,
    )
    return fresh


async def _upsert_translations(
    db: AsyncSession, article_id: int, payload: dict[str, dict[str, Any]]
) -> None:
    """内嵌译文 upsert（A4 的 ``translations`` 字段，可选）。"""
    for locale, body in payload.items():
        await upsert_translation(db, article_id=article_id, locale=locale, data=body, commit=False)


async def delete_article(
    db: AsyncSession,
    *,
    article_id: int,
    actor: User,
    is_admin: bool,
    ip_address: str | None = None,
    user_agent: str | None = None,
) -> None:
    """A5 软删除；已发布/归档禁止直接删（409）。EDITOR 只能删本人草稿。"""
    article = await get_article_or_404(db, article_id)
    if article.status in (S.PUBLISHED.value, S.ARCHIVED.value):
        raise api_error(
            "PUBLISHED_ARTICLE_DELETE_FORBIDDEN",
            "已发布/已归档文章不可直接删除，请先下线",
            status.HTTP_409_CONFLICT,
        )
    if not is_admin:
        if article.status not in (S.DRAFT.value, S.PENDING_REVIEW.value):
            raise api_error(
                "DELETE_FORBIDDEN",
                "仅可删除本人草稿",
                status.HTTP_403_FORBIDDEN,
            )
        if article.author_id is not None and int(article.author_id) != int(actor.id):
            raise api_error(
                "DELETE_FORBIDDEN", "只能删除本人的草稿", status.HTTP_403_FORBIDDEN
            )
    await db.execute(
        update(NewsArticle)
        .where(NewsArticle.id == article_id, NewsArticle.deleted_at.is_(None))
        .values(deleted_at=now_utc_mapped(), updated_at=now_utc_mapped())
    )
    await db.commit()
    news_service.clear_public_cache()
    await audit_news(
        db,
        action=AuditAction.DELETE,
        actor=actor,
        article_id=article_id,
        details={"slug": article.slug, "status": article.status},
        severity=AuditSeverity.MEDIUM,
        ip_address=ip_address,
        user_agent=user_agent,
    )


# ══════════════════════════════════════════════════════════════════════════
# 5. A6–A13 状态机端点
# ══════════════════════════════════════════════════════════════════════════


def ensure_article_complete(article: NewsArticle, tag_ids: Sequence[int]) -> None:
    """提交审核前的完整性校验（A6 → 400 ``ARTICLE_INCOMPLETE``）。"""
    missing: list[str] = []
    if not (article.title or "").strip():
        missing.append("title")
    if not (article.summary or "").strip():
        missing.append("summary")
    if not (article.content_markdown or "").strip():
        missing.append("content_markdown")
    if not article.category_id:
        missing.append("category_id")
    if not tag_ids:
        missing.append("tag_ids")
    if missing:
        raise api_error("ARTICLE_INCOMPLETE", f"提交审核前需补齐: {', '.join(missing)}")


def ensure_owner_or_admin(article: NewsArticle, actor: User, *, is_admin: bool) -> None:
    if is_admin:
        return
    if article.author_id is not None and int(article.author_id) != int(actor.id):
        raise api_error(
            "INSUFFICIENT_ROLE", "只能操作本人的稿件", status.HTTP_403_FORBIDDEN
        )


async def submit_article(
    db: AsyncSession,
    *,
    article_id: int,
    actor: User,
    is_admin: bool,
    ip_address: str | None = None,
    user_agent: str | None = None,
) -> NewsArticle:
    """A6 draft → pending_review（校验完整性；写 revision；清 review_notes）。"""
    article = await get_article_or_404(db, article_id)
    ensure_owner_or_admin(article, actor, is_admin=is_admin)
    tag_ids = await _tag_ids_of(db, article_id)
    ensure_article_complete(article, tag_ids)
    fresh = await news_service.submit_for_review(db, article_id, actor_id=int(actor.id))
    news_service.clear_public_cache()
    await audit_news(
        db,
        action=AuditAction.UPDATE,
        actor=actor,
        article_id=article_id,
        details={"event": "submit", "from_status": article.status, "to_status": fresh.status},
        ip_address=ip_address,
        user_agent=user_agent,
    )
    return fresh


async def withdraw_article(
    db: AsyncSession,
    *,
    article_id: int,
    actor: User,
    is_admin: bool,
    ip_address: str | None = None,
    user_agent: str | None = None,
) -> NewsArticle:
    """A7 pending_review → draft（撤回改稿）。"""
    article = await get_article_or_404(db, article_id)
    ensure_owner_or_admin(article, actor, is_admin=is_admin)
    fresh = await news_service.transition(
        db, article_id, "withdraw", values={"review_notes": None}, editor_id=int(actor.id)
    )
    news_service.clear_public_cache()
    await audit_news(
        db,
        action=AuditAction.UPDATE,
        actor=actor,
        article_id=article_id,
        details={"event": "withdraw", "from_status": article.status, "to_status": fresh.status},
        ip_address=ip_address,
        user_agent=user_agent,
    )
    return fresh


async def review_article(
    db: AsyncSession,
    *,
    article_id: int,
    decision: str,
    notes: str | None,
    publish_now: bool,
    scheduled_at: datetime | None,
    actor: User,
    ip_address: str | None = None,
    user_agent: str | None = None,
) -> NewsArticle:
    """A8 审核：approve+publish_now / approve+scheduled_at / reject。"""
    article = await get_article_or_404(db, article_id)
    fresh = await news_service.review_article(
        db,
        article_id,
        decision=decision,
        publish_now=publish_now,
        scheduled_at=scheduled_at,
        notes=notes,
        reviewer_id=int(actor.id),
    )
    news_service.clear_public_cache()
    action = {
        "approve": AuditAction.APPROVE,
        "reject": AuditAction.REJECT,
    }.get(decision, AuditAction.UPDATE)
    await audit_news(
        db,
        action=action,
        actor=actor,
        article_id=article_id,
        details={
            "event": f"review:{decision}",
            "from_status": article.status,
            "to_status": fresh.status,
            "publish_now": bool(publish_now),
            "scheduled_at": news_service.iso_utc(fresh.scheduled_at),
            "notes": notes,
        },
        ip_address=ip_address,
        user_agent=user_agent,
    )
    return fresh


async def publish_article(
    db: AsyncSession,
    *,
    article_id: int,
    actor: User,
    ip_address: str | None = None,
    user_agent: str | None = None,
) -> NewsArticle:
    """A9 ADMIN 直发（draft/pending_review/offline → published）。"""
    article = await get_article_or_404(db, article_id)
    fresh = await news_service.publish_article(
        db, article_id, actor_id=int(actor.id), change_note="ADMIN 直发"
    )
    news_service.clear_public_cache()
    await audit_news(
        db,
        action=AuditAction.PUBLISH,
        actor=actor,
        article_id=article_id,
        details={
            "event": "publish",
            "from_status": article.status,
            "to_status": fresh.status,
            "published_revision_id": fresh.published_revision_id,
        },
        ip_address=ip_address,
        user_agent=user_agent,
    )
    return fresh


async def unpublish_article(
    db: AsyncSession,
    *,
    article_id: int,
    reason: str | None,
    actor: User,
    ip_address: str | None = None,
    user_agent: str | None = None,
) -> NewsArticle:
    """A10 published/scheduled → offline（公开详情随即 410）。"""
    article = await get_article_or_404(db, article_id)
    tag_ids = await _tag_ids_of(db, article_id)
    fresh = await news_service.unpublish_article(
        db, article_id, reason=reason, actor_id=int(actor.id)
    )
    await _refresh_usage_count(db, tag_ids)
    await db.commit()
    news_service.clear_public_cache()
    await audit_news(
        db,
        action=AuditAction.OFFLINE,
        actor=actor,
        article_id=article_id,
        details={
            "event": "unpublish",
            "from_status": article.status,
            "to_status": fresh.status,
            "reason": reason,
        },
        ip_address=ip_address,
        user_agent=user_agent,
    )
    return fresh


async def schedule_article(
    db: AsyncSession,
    *,
    article_id: int,
    publish_at: datetime,
    actor: User,
    ip_address: str | None = None,
    user_agent: str | None = None,
) -> NewsArticle:
    """A11 pending_review → scheduled（``publish_at`` 必须在未来）。"""
    article = await get_article_or_404(db, article_id)
    fresh = await news_service.schedule_article(
        db, article_id, publish_at=publish_at, actor_id=int(actor.id)
    )
    news_service.clear_public_cache()
    await audit_news(
        db,
        action=AuditAction.UPDATE,
        actor=actor,
        article_id=article_id,
        details={
            "event": "schedule",
            "from_status": article.status,
            "to_status": fresh.status,
            "scheduled_at": news_service.iso_utc(fresh.scheduled_at),
        },
        ip_address=ip_address,
        user_agent=user_agent,
    )
    return fresh


async def archive_article(
    db: AsyncSession,
    *,
    article_id: int,
    reason: str | None,
    actor: User,
    ip_address: str | None = None,
    user_agent: str | None = None,
) -> NewsArticle:
    """A12 published/offline/scheduled → archived（终态）。"""
    article = await get_article_or_404(db, article_id)
    tag_ids = await _tag_ids_of(db, article_id)
    fresh = await news_service.archive_article(
        db, article_id, reason=reason, actor_id=int(actor.id)
    )
    await _refresh_usage_count(db, tag_ids)
    await db.commit()
    news_service.clear_public_cache()
    await audit_news(
        db,
        action=AuditAction.ARCHIVE,
        actor=actor,
        article_id=article_id,
        details={
            "event": "archive",
            "from_status": article.status,
            "to_status": fresh.status,
            "reason": reason,
        },
        ip_address=ip_address,
        user_agent=user_agent,
    )
    return fresh


async def restore_article(
    db: AsyncSession,
    *,
    article_id: int,
    actor: User,
    ip_address: str | None = None,
    user_agent: str | None = None,
) -> NewsArticle:
    """A13 archived → published（恢复上线）。"""
    article = await get_article_or_404(db, article_id)
    tag_ids = await _tag_ids_of(db, article_id)
    fresh = await news_service.restore_article(db, article_id, actor_id=int(actor.id))
    await _refresh_usage_count(db, tag_ids)
    await db.commit()
    news_service.clear_public_cache()
    await audit_news(
        db,
        action=AuditAction.RESTORE,
        actor=actor,
        article_id=article_id,
        details={
            "event": "restore",
            "from_status": article.status,
            "to_status": fresh.status,
            "published_revision_id": fresh.published_revision_id,
        },
        ip_address=ip_address,
        user_agent=user_agent,
    )
    return fresh


# ══════════════════════════════════════════════════════════════════════════
# 6. A14/A15 置顶与排序
# ══════════════════════════════════════════════════════════════════════════


async def pin_article(
    db: AsyncSession,
    *,
    article_id: int,
    pinned: bool,
    pin_weight: int | None,
    actor: User,
    ip_address: str | None = None,
    user_agent: str | None = None,
) -> NewsArticle:
    """A14 置顶（置顶/排序必须 touch ``updated_at`` 使公开缓存失效，§5.3）。"""
    await get_article_or_404(db, article_id)
    values: dict[str, Any] = {
        "is_pinned": bool(pinned),
        "updated_at": now_utc_mapped(),
    }
    if pin_weight is not None:
        values["pin_weight"] = int(pin_weight)
    await db.execute(update(NewsArticle).where(NewsArticle.id == article_id).values(**values))
    await db.commit()
    news_service.clear_public_cache()
    fresh = await get_article_or_404(db, article_id)
    await audit_news(
        db,
        action=AuditAction.UPDATE,
        actor=actor,
        article_id=article_id,
        details={"event": "pin", "is_pinned": fresh.is_pinned, "pin_weight": fresh.pin_weight},
        ip_address=ip_address,
        user_agent=user_agent,
    )
    return fresh


async def reorder_articles(
    db: AsyncSession,
    *,
    items: Sequence[tuple[int, int]],
    actor: User,
    ip_address: str | None = None,
    user_agent: str | None = None,
) -> int:
    """A15 单事务批量调整 ``pin_weight``（1..200 条）。"""
    if not items:
        raise api_error("INVALID_ORDER", "items 不能为空")
    if len(items) > 200:
        raise api_error("INVALID_ORDER", "单次最多 200 条")
    ids = [int(article_id) for article_id, _ in items]
    if len(set(ids)) != len(ids):
        raise api_error("INVALID_ORDER", "items 中存在重复 id")
    found = set(
        (
            await db.execute(
                select(NewsArticle.id).where(
                    NewsArticle.id.in_(tuple(ids)), NewsArticle.deleted_at.is_(None)
                )
            )
        ).scalars()
    )
    missing = sorted(set(ids) - found)
    if missing:
        raise api_error("INVALID_ORDER", f"文章不存在: {missing}", status.HTTP_404_NOT_FOUND)

    now = now_utc_mapped()
    try:
        for article_id, pin_weight in items:
            await db.execute(
                update(NewsArticle)
                .where(NewsArticle.id == int(article_id))
                .values(pin_weight=int(pin_weight), updated_at=now)
            )
        await db.commit()
    except Exception:
        await db.rollback()
        raise
    news_service.clear_public_cache()
    await audit_news(
        db,
        action=AuditAction.UPDATE,
        actor=actor,
        article_id=None,
        details={"event": "reorder", "count": len(items), "items": [[int(a), int(b)] for a, b in items]},
        ip_address=ip_address,
        user_agent=user_agent,
    )
    return len(items)


# ══════════════════════════════════════════════════════════════════════════
# 7. A25–A27 修订
# ══════════════════════════════════════════════════════════════════════════


async def list_revisions(
    db: AsyncSession, *, article_id: int, page: int = 1, page_size: int = 20
) -> dict[str, Any]:
    """A25 修订列表（含作者展示名，不含快照正文）。"""
    await get_article_or_404(db, article_id)
    total = int(
        (
            await db.execute(
                select(func.count())
                .select_from(NewsArticleRevision)
                .where(NewsArticleRevision.article_id == article_id)
            )
        ).scalar()
        or 0
    )
    rows = (
        await db.execute(
            select(NewsArticleRevision)
            .where(NewsArticleRevision.article_id == article_id)
            .order_by(NewsArticleRevision.version_no.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).scalars().all()
    author_ids = [row.editor_id for row in rows if row.editor_id]
    authors: dict[int, User] = {}
    if author_ids:
        for user in (
            await db.execute(select(User).where(User.id.in_(tuple(author_ids))))
        ).scalars():
            authors[int(user.id)] = user
    items = []
    for row in rows:
        snapshot = row.snapshot or {}
        editor = authors.get(int(row.editor_id)) if row.editor_id else None
        items.append(
            {
                "id": int(row.id),
                "version_no": int(row.version_no),
                "created_at": news_service.iso_utc(row.created_at),
                "author": (editor.full_name or editor.username) if editor is not None else None,
                "author_id": row.editor_id,
                "title": snapshot.get("title"),
                "word_count": snapshot.get("word_count"),
                "status_snapshot": row.status_snapshot,
                "change_note": row.change_note,
            }
        )
    return {
        "items": items,
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": (total + page_size - 1) // page_size if page_size else 0,
    }


async def get_revision(
    db: AsyncSession, *, article_id: int, revision_id: int
) -> dict[str, Any]:
    """A26 修订详情（含完整快照）。"""
    row = (
        await db.execute(
            select(NewsArticleRevision).where(
                NewsArticleRevision.id == revision_id,
                NewsArticleRevision.article_id == article_id,
            )
        )
    ).scalar_one_or_none()
    if row is None:
        raise api_error("REVISION_NOT_FOUND", "修订版本不存在", status.HTTP_404_NOT_FOUND)
    return {
        "id": int(row.id),
        "article_id": int(row.article_id),
        "version_no": int(row.version_no),
        "status_snapshot": row.status_snapshot,
        "snapshot": row.snapshot,
        "editor_id": row.editor_id,
        "change_note": row.change_note,
        "created_at": news_service.iso_utc(row.created_at),
    }


_RESTORABLE_FIELDS = (
    "title",
    "subtitle",
    "summary",
    "content_markdown",
    "cover_image_url",
    "cover_image_alt",
    "category_id",
    "seo_title",
    "seo_description",
    "seo_keywords",
    "source_type",
    "source_name",
    "source_url",
    "authorization_note",
)


async def restore_revision(
    db: AsyncSession,
    *,
    article_id: int,
    revision_id: int,
    note: str | None,
    actor: User,
    ip_address: str | None = None,
    user_agent: str | None = None,
) -> dict[str, Any]:
    """A27 恢复为**新版本**（不覆盖历史）：写回快照 → status=draft → 生成新 revision。"""
    article = await get_article_or_404(db, article_id)
    row = (
        await db.execute(
            select(NewsArticleRevision).where(
                NewsArticleRevision.id == revision_id,
                NewsArticleRevision.article_id == article_id,
            )
        )
    ).scalar_one_or_none()
    if row is None:
        raise api_error("REVISION_NOT_FOUND", "修订版本不存在", status.HTTP_404_NOT_FOUND)
    if article.status == S.PUBLISHED.value:
        raise api_error(
            "CONTENT_LOCKED_WHILE_PUBLISHED",
            "已发布文章不可直接恢复历史版本，请先下线",
            status.HTTP_409_CONFLICT,
        )

    snapshot = row.snapshot or {}
    for field in _RESTORABLE_FIELDS:
        if field in snapshot:
            setattr(article, field, snapshot[field])
    if "content_markdown" in snapshot:
        article.plain_text = build_plain_text(article.content_markdown)
        article.word_count = count_words(article.plain_text)
    if snapshot.get("category_id"):
        await get_category(db, int(snapshot["category_id"]))
    article.status = S.DRAFT.value
    article.updated_at = now_utc_mapped()
    await db.flush()
    if snapshot.get("tag_ids"):
        try:
            await set_article_tags(db, article_id, snapshot["tag_ids"])
        except HTTPException as exc:  # 标签可能已被删除：降级为保留现有关联
            logger.warning("[NewsAdmin] 恢复标签失败（保留现有关联）: %s", exc.detail)
    new_revision_id = await news_service.create_revision(
        db,
        article,
        status_snapshot=S.DRAFT.value,
        editor_id=int(actor.id),
        change_note=note or f"恢复自 v{row.version_no}",
    )
    await db.commit()
    news_service.clear_public_cache()
    await audit_news(
        db,
        action=AuditAction.RESTORE,
        actor=actor,
        article_id=article_id,
        details={
            "event": "revision_restore",
            "from_version": int(row.version_no),
            "new_revision_id": new_revision_id,
            "note": note,
        },
        ip_address=ip_address,
        user_agent=user_agent,
    )
    return {"status": S.DRAFT.value, "new_revision_id": new_revision_id}


# ══════════════════════════════════════════════════════════════════════════
# 8. A28 预览 token
# ══════════════════════════════════════════════════════════════════════════


async def issue_preview_token(db: AsyncSession, *, article_id: int) -> dict[str, Any]:
    """A28 签发 24h 预览 token（``/news/preview/{token}`` 由公开 P7 消费）。"""
    await get_article_or_404(db, article_id)
    token, expires_at = news_service.create_preview_token(article_id)
    return {
        "token": token,
        "expires_at": news_service.iso_utc(expires_at),
        "url": f"/news/preview/{token}",
    }


# ══════════════════════════════════════════════════════════════════════════
# 9. A29–A31 译文
# ══════════════════════════════════════════════════════════════════════════


def _validate_translation_locale(locale: str) -> str:
    normalized = (locale or "").strip().lower()
    if normalized not in TRANSLATION_LOCALES:
        raise api_error(
            "INVALID_LOCALE",
            "译文端点仅支持 en / de（zh-CN 是 canonical，请直接改文章）",
        )
    return normalized


async def upsert_translation(
    db: AsyncSession,
    *,
    article_id: int,
    locale: str,
    data: dict[str, Any],
    base_updated_at: datetime | None = None,
    mt_meta: dict[str, Any] | None = None,
    commit: bool = True,
) -> NewsArticleTranslation:
    """A29 译文 upsert（``UNIQUE(locale, slug)``；发布后 slug 锁定）。

    乐观锁：该 locale 已有译文行时，用 ``_same_instant`` 比对
    ``row.updated_at`` 与 ``base_updated_at``，不一致 → 409 ``EDIT_CONFLICT``；
    新建行时忽略。``seo_keywords`` 与 ``geo_*`` 仅在请求显式带 key 时覆盖。
    """
    normalized = _validate_translation_locale(locale)
    await get_article_or_404(db, article_id)
    slug = (data.get("slug") or "").strip()
    title = (data.get("title") or "").strip()
    content_markdown = data.get("content_markdown") or ""
    if not slug or not title or not content_markdown.strip():
        raise api_error("ARTICLE_INCOMPLETE", "译文必须提供 slug / title / content_markdown")
    validate_markdown(content_markdown)
    if not is_valid_slug(slug):
        raise api_error("INVALID_SLUG", "slug 只允许小写字母/数字/连字符，且不超过 80 字符")

    row = (
        await db.execute(
            select(NewsArticleTranslation).where(
                NewsArticleTranslation.article_id == article_id,
                NewsArticleTranslation.locale == normalized,
            )
        )
    ).scalar_one_or_none()
    if row is not None and base_updated_at is not None:
        if not _same_instant(row.updated_at, base_updated_at):
            raise api_error(
                "EDIT_CONFLICT",
                "译文已被他人修改，请刷新后重试",
                status.HTTP_409_CONFLICT,
            )
    if row is not None and row.is_published and row.slug != slug:
        raise api_error(
            "SLUG_LOCKED_WHILE_PUBLISHED",
            "已发布译文的 slug 不可修改",
            status.HTTP_409_CONFLICT,
        )
    await news_service.ensure_translation_slug_available(
        db, normalized, slug, exclude_article_id=article_id
    )
    plain_text = build_plain_text(content_markdown)
    if row is None:
        row = NewsArticleTranslation(
            article_id=article_id,
            locale=normalized,
            slug=slug,
            title=title,
            subtitle=data.get("subtitle"),
            summary=data.get("summary"),
            content_markdown=content_markdown,
            plain_text=plain_text,
            seo_title=data.get("seo_title"),
            seo_description=data.get("seo_description"),
            seo_keywords=_json_list_or_none(data.get("seo_keywords")),
            geo_answer=data.get("geo_answer") or None,
            geo_takeaways=_json_list_or_none(data.get("geo_takeaways")),
            geo_faq=_json_list_or_none(data.get("geo_faq")),
            geo_citations=_json_list_or_none(data.get("geo_citations")),
            geo_entities=_json_list_or_none(data.get("geo_entities")),
            geo_target_queries=_json_list_or_none(data.get("geo_target_queries")),
            is_published=False,
        )
        db.add(row)
    else:
        row.slug = slug
        row.title = title
        row.subtitle = data.get("subtitle")
        row.summary = data.get("summary")
        row.content_markdown = content_markdown
        row.plain_text = plain_text
        row.seo_title = data.get("seo_title")
        row.seo_description = data.get("seo_description")
        # 部分更新：只有显式带 key 才覆盖，否则保留原值
        if "seo_keywords" in data:
            row.seo_keywords = _json_list_or_none(data.get("seo_keywords"))
        if "geo_answer" in data:
            row.geo_answer = data.get("geo_answer") or None
        if "geo_takeaways" in data:
            row.geo_takeaways = _json_list_or_none(data.get("geo_takeaways"))
        if "geo_faq" in data:
            row.geo_faq = _json_list_or_none(data.get("geo_faq"))
        if "geo_citations" in data:
            row.geo_citations = _json_list_or_none(data.get("geo_citations"))
        if "geo_entities" in data:
            row.geo_entities = _json_list_or_none(data.get("geo_entities"))
        if "geo_target_queries" in data:
            row.geo_target_queries = _json_list_or_none(data.get("geo_target_queries"))
    if mt_meta:
        # 纵深防御：机翻写入绝不能落到已发布译文上（A33 已复检一次，这里再兜一层）
        if row.is_published:
            raise api_error(
                "TRANSLATION_PUBLISHED",
                "该语言版本已发布，不能写入机器翻译稿；如需重译请先下线",
                status.HTTP_409_CONFLICT,
            )
        # 机器翻译写入：记留痕，并把「已校订」结论清空 —— 旧结论对新机器稿不成立
        row.mt_provider = mt_meta.get("mt_provider") or None
        row.mt_model = mt_meta.get("mt_model") or None
        row.mt_generated_at = now_utc_mapped()
        row.mt_reviewed_at = None
        row.mt_reviewed_by = None
    was_published = bool(row.is_published)
    try:
        await db.flush()
        if was_published:
            # 已发布译文被实时保存 → touch 所属文章，公开缓存版本（max(updated_at)）随之变化
            await db.execute(
                update(NewsArticle)
                .where(NewsArticle.id == article_id)
                .values(updated_at=now_utc_mapped())
            )
        if commit:
            await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        logger.warning("[NewsAdmin] 译文唯一约束冲突: %s", exc)
        raise api_error(
            "TRANSLATION_SLUG_CONFLICT",
            f"译文 slug 已被占用: {normalized}/{slug}",
            status.HTTP_409_CONFLICT,
        )
    if commit:
        if was_published:
            news_service.clear_public_cache()
        fresh = (
            await db.execute(
                select(NewsArticleTranslation).where(
                    NewsArticleTranslation.article_id == article_id,
                    NewsArticleTranslation.locale == normalized,
                )
            )
        ).scalar_one()
        return fresh
    return row


def project_translation_full(row: NewsArticleTranslation) -> dict[str, Any]:
    """译文完整投影（管理端编辑用；公开侧仍走 ``news_service`` 白名单投影）。"""
    return {
        "id": int(row.id),
        "article_id": int(row.article_id),
        "locale": row.locale,
        "slug": row.slug,
        "title": row.title,
        "subtitle": row.subtitle,
        "summary": row.summary,
        "content_markdown": row.content_markdown,
        "seo_title": row.seo_title,
        "seo_description": row.seo_description,
        "seo_keywords": list(row.seo_keywords or []),
        # GEO（管理端完整投影，含内部字段 geo_target_queries）
        "geo_answer": row.geo_answer,
        "geo_takeaways": list(row.geo_takeaways or []),
        "geo_faq": list(row.geo_faq or []),
        "geo_citations": list(row.geo_citations or []),
        "geo_entities": list(row.geo_entities or []),
        "geo_target_queries": list(row.geo_target_queries or []),
        "is_published": bool(row.is_published),
        "published_at": news_service.iso_utc(row.published_at),
        # 机器翻译状态：None=人工撰写 / pending_review=待人工校订（禁止发布）/ reviewed=已校订
        "mt_status": row.mt_status,
        "mt_provider": row.mt_provider,
        "mt_model": row.mt_model,
        "mt_generated_at": news_service.iso_utc(row.mt_generated_at),
        "mt_reviewed_at": news_service.iso_utc(row.mt_reviewed_at),
        "mt_reviewed_by": int(row.mt_reviewed_by) if row.mt_reviewed_by else None,
        "updated_at": news_service.iso_utc(row.updated_at),
        "created_at": news_service.iso_utc(row.created_at),
    }


async def list_translations(db: AsyncSession, *, article_id: int) -> list[dict[str, Any]]:
    """A29 译文列表（含正文，供编辑器加载现有译文）。"""
    await get_article_or_404(db, article_id)
    rows = (
        await db.execute(
            select(NewsArticleTranslation)
            .where(NewsArticleTranslation.article_id == article_id)
            .order_by(NewsArticleTranslation.locale)
        )
    ).scalars().all()
    return [project_translation_full(row) for row in rows]


async def delete_translation(db: AsyncSession, *, article_id: int, locale: str) -> None:
    """A30 删除译文（ADMIN）。"""
    normalized = _validate_translation_locale(locale)
    row = (
        await db.execute(
            select(NewsArticleTranslation).where(
                NewsArticleTranslation.article_id == article_id,
                NewsArticleTranslation.locale == normalized,
            )
        )
    ).scalar_one_or_none()
    if row is None:
        raise api_error("TRANSLATION_NOT_FOUND", "译文不存在", status.HTTP_404_NOT_FOUND)
    await db.execute(
        delete(NewsArticleTranslation).where(NewsArticleTranslation.id == row.id)
    )
    await news_service.touch_articles(db)
    await db.commit()
    news_service.clear_public_cache()


async def publish_translation(
    db: AsyncSession,
    *,
    article_id: int,
    locale: str,
    actor: User,
    ip_address: str | None = None,
    user_agent: str | None = None,
) -> dict[str, Any]:
    """A31 译文发布（要求文章本身已发布/归档；发布后 touch 文章使缓存失效）。"""
    normalized = _validate_translation_locale(locale)
    article = await get_article_or_404(db, article_id)
    if article.status not in (S.PUBLISHED.value, S.ARCHIVED.value):
        raise api_error(
            "STATE_CONFLICT",
            "文章未发布，不能单独发布译文",
            status.HTTP_409_CONFLICT,
        )
    row = (
        await db.execute(
            select(NewsArticleTranslation).where(
                NewsArticleTranslation.article_id == article_id,
                NewsArticleTranslation.locale == normalized,
            )
        )
    ).scalar_one_or_none()
    if row is None:
        raise api_error("TRANSLATION_NOT_FOUND", "译文不存在", status.HTTP_404_NOT_FOUND)
    if row.mt_status == "pending_review":
        raise api_error(
            "TRANSLATION_NEEDS_REVIEW",
            "该译文由机器翻译生成，尚未人工校订，不能发布",
            status.HTTP_409_CONFLICT,
        )
    if not row.is_published:
        row.is_published = True
        row.published_at = now_utc_mapped()
    article.updated_at = now_utc_mapped()
    await db.commit()
    news_service.clear_public_cache()
    fresh = (
        await db.execute(
            select(NewsArticleTranslation).where(
                NewsArticleTranslation.article_id == article_id,
                NewsArticleTranslation.locale == normalized,
            )
        )
    ).scalar_one()
    await audit_news(
        db,
        action=AuditAction.PUBLISH,
        actor=actor,
        article_id=article_id,
        details={
            "event": "translation_publish",
            "locale": normalized,
            "slug": fresh.slug,
            "published_at": news_service.iso_utc(fresh.published_at),
        },
        ip_address=ip_address,
        user_agent=user_agent,
    )
    # 返回完整译文投影（与 A29 upsert / GET 列表项同结构）
    return project_translation_full(fresh)



#: 译文 slug 冲突时尝试的后缀上限
_MT_SLUG_ATTEMPTS = 20


def _truncate_slug(stem: str, limit: int) -> str:
    """把 slug 截到 limit 以内，并保证截断后仍然合法。

    ``stem[:70]`` 可能正好落在连字符上（``…-zhong-``），而 ``is_valid_slug``
    不允许以连字符结尾——不处理就会在写入阶段抛 INVALID_SLUG。
    """
    truncated = re.sub(r"-{2,}", "-", (stem or "")[:limit]).strip("-")
    return truncated if is_valid_slug(truncated) else ""


async def _unique_translation_slug(
    db: AsyncSession, *, locale: str, base: str, article_id: int
) -> str:
    """给机器翻译选一个未被占用的 slug（同一篇文章的同一语言不算占用）。"""
    raw = (base or "").strip() or "article"
    stem = _truncate_slug(raw, 70) or _truncate_slug(slugify_title(raw), 70) or "article"
    for index in range(0, _MT_SLUG_ATTEMPTS):
        candidate = stem if index == 0 else f"{stem}-{index + 1}"
        taken = (
            await db.execute(
                select(NewsArticleTranslation.id).where(
                    NewsArticleTranslation.locale == locale,
                    NewsArticleTranslation.slug == candidate,
                    NewsArticleTranslation.article_id != article_id,
                )
            )
        ).scalar_one_or_none()
        if taken is None:
            return candidate
    raise api_error(
        "TRANSLATION_SLUG_CONFLICT",
        "自动生成的译文 slug 已被占用，请手动填写本地化 slug",
        status.HTTP_409_CONFLICT,
    )


async def machine_translate_translation(
    db: AsyncSession,
    *,
    article_id: int,
    locale: str,
    actor: User,
    overwrite: bool = False,
    ip_address: str | None = None,
    user_agent: str | None = None,
) -> dict[str, Any]:
    """A33 机器翻译：把中文稿翻成 en/de 草稿并落库，状态标记为「机器翻译待审」。

    闸门（按优先级）：

    1. 该语言版本已发布 → 409 ``TRANSLATION_PUBLISHED``（不覆盖已上线内容）
    2. 已人工校订 → 默认 409 ``MT_OVERWRITE_FORBIDDEN``，需 ``overwrite=True``
       （重新机翻会丢掉校订结果，不能静默发生）
    3. 生成失败 → 503 / 502 / 422（见 ``news_mt_service``）

    生成成功后 ``mt_status = "pending_review"``，``publish_translation`` 会拒绝发布。
    """
    normalized = _validate_translation_locale(locale)
    article = await get_article_or_404(db, article_id)
    row = (
        await db.execute(
            select(NewsArticleTranslation).where(
                NewsArticleTranslation.article_id == article_id,
                NewsArticleTranslation.locale == normalized,
            )
        )
    ).scalar_one_or_none()

    if row is not None:
        if row.is_published:
            raise api_error(
                "TRANSLATION_PUBLISHED",
                "该语言版本已发布，不能机器翻译覆盖；如需重译请先下线",
                status.HTTP_409_CONFLICT,
            )
        if row.mt_status == "reviewed" and not overwrite:
            raise api_error(
                "MT_OVERWRITE_FORBIDDEN",
                "该译文已人工校订，重新机器翻译会丢弃校订结果；确认覆盖请传 overwrite=true",
                status.HTTP_409_CONFLICT,
            )

    previous_status = row.mt_status if row is not None else None
    expected_updated_at = row.updated_at if row is not None else None
    payload, meta = await news_mt_service.generate_translation(article, normalized)

    # 一次机翻要几十秒。这期间别人可能保存了人工修改、点了校订、甚至发布了这份译文。
    # 不复检就直接写库 = 静默覆盖他人成果，最坏情况下把「未校订的机翻稿」顶上线。
    # 注意用「只取列」的查询：ORM 身份映射会直接返回旧对象，读不到别人的提交。
    current = (
        await db.execute(
            select(
                NewsArticleTranslation.id,
                NewsArticleTranslation.updated_at,
                NewsArticleTranslation.is_published,
            ).where(
                NewsArticleTranslation.article_id == article_id,
                NewsArticleTranslation.locale == normalized,
            )
        )
    ).first()
    if current is not None and current.is_published:
        raise api_error(
            "TRANSLATION_PUBLISHED",
            "该语言版本在生成期间已被发布，本次机器翻译已放弃写入；如需重译请先下线",
            status.HTTP_409_CONFLICT,
        )
    if row is None and current is not None:
        raise api_error(
            "MT_STALE_SOURCE",
            "该语言版本在生成期间已被创建，请重新确认后再机器翻译",
            status.HTTP_409_CONFLICT,
        )
    if row is not None and current is None:
        raise api_error(
            "MT_STALE_SOURCE",
            "该语言版本在生成期间已被删除，本次机器翻译已放弃写入",
            status.HTTP_409_CONFLICT,
        )
    if row is not None and current is not None and current.updated_at != expected_updated_at:
        raise api_error(
            "MT_STALE_SOURCE",
            "该语言版本在生成期间被修改（人工编辑或校订），本次机器翻译已放弃覆盖；请重新点击自动翻译",
            status.HTTP_409_CONFLICT,
        )

    # 已有译文沿用原 slug：重译不应改变草稿地址，更不能悄悄换掉别人记住的链接
    if row is not None:
        payload["slug"] = row.slug
    else:
        payload["slug"] = await _unique_translation_slug(
            db,
            locale=normalized,
            base=article.slug or article.title or "article",
            article_id=article_id,
        )

    fresh = await upsert_translation(
        db, article_id=article_id, locale=normalized, data=payload, mt_meta=meta
    )
    await audit_news(
        db,
        action=AuditAction.UPDATE,
        actor=actor,
        article_id=article_id,
        details={
            "event": "translation_machine_translate",
            "locale": normalized,
            "provider": meta.get("mt_provider"),
            "model": meta.get("mt_model"),
            "elapsed_ms": meta.get("elapsed_ms"),
            "attempts": meta.get("attempts"),
            "slug": payload["slug"],
            # 覆盖了谁的校订结论，审计里要能回答
            "overwrite": overwrite,
            "previous_mt_status": previous_status,
        },
        ip_address=ip_address,
        user_agent=user_agent,
    )
    return {"translation": project_translation_full(fresh), "meta": meta}


async def review_translation(
    db: AsyncSession,
    *,
    article_id: int,
    locale: str,
    actor: User,
    notes: str | None = None,
    ip_address: str | None = None,
    user_agent: str | None = None,
) -> dict[str, Any]:
    """A34 人工校订确认：把机器翻译草稿标记为「已校订」，之后才允许发布。

    幂等：已校订过的再次确认不报错、不覆盖首次校订时间（保留首次责任人与时间）。
    人工撰写的译文（无 ``mt_generated_at``）返回 409 ``NOT_MACHINE_TRANSLATED``。
    """
    normalized = _validate_translation_locale(locale)
    await get_article_or_404(db, article_id)
    row = (
        await db.execute(
            select(NewsArticleTranslation).where(
                NewsArticleTranslation.article_id == article_id,
                NewsArticleTranslation.locale == normalized,
            )
        )
    ).scalar_one_or_none()
    if row is None:
        raise api_error("TRANSLATION_NOT_FOUND", "译文不存在", status.HTTP_404_NOT_FOUND)
    if row.mt_generated_at is None:
        raise api_error(
            "NOT_MACHINE_TRANSLATED",
            "该译文是人工撰写的，无需校订确认",
            status.HTTP_409_CONFLICT,
        )

    if row.mt_reviewed_at is None:
        row.mt_reviewed_at = now_utc_mapped()
        row.mt_reviewed_by = int(actor.id)
        await db.commit()
        await audit_news(
            db,
            action=AuditAction.APPROVE,
            actor=actor,
            article_id=article_id,
            details={
                "event": "translation_review",
                "locale": normalized,
                "slug": row.slug,
                "notes": notes,
            },
            ip_address=ip_address,
            user_agent=user_agent,
        )

    fresh = (
        await db.execute(
            select(NewsArticleTranslation).where(
                NewsArticleTranslation.article_id == article_id,
                NewsArticleTranslation.locale == normalized,
            )
        )
    ).scalar_one()
    return project_translation_full(fresh)


# ══════════════════════════════════════════════════════════════════════════
# 10. A17–A24 分类 / 标签
# ══════════════════════════════════════════════════════════════════════════


async def _category_counts(db: AsyncSession) -> dict[int, int]:
    rows = (
        await db.execute(
            select(NewsArticle.category_id, func.count())
            .where(NewsArticle.deleted_at.is_(None))
            .group_by(NewsArticle.category_id)
        )
    ).all()
    return {int(category_id): int(count) for category_id, count in rows if category_id}


async def list_categories(db: AsyncSession, *, include_inactive: bool = False) -> dict[str, Any]:
    """A17 分类列表（管理端视角：含未启用与文章计数）。"""
    stmt = select(NewsCategory).where(NewsCategory.deleted_at.is_(None))
    if not include_inactive:
        stmt = stmt.where(NewsCategory.is_active.is_(True))
    rows = (await db.execute(stmt.order_by(NewsCategory.sort_order, NewsCategory.id))).scalars().all()
    counts = await _category_counts(db)
    return {
        "items": [
            {
                "id": int(row.id),
                "code": row.code,
                "name": row.name,
                "name_en": row.name_en,
                "name_de": row.name_de,
                "description": row.description,
                "parent_id": row.parent_id,
                "sort_order": int(row.sort_order or 0),
                "is_active": bool(row.is_active),
                "article_count": counts.get(int(row.id), 0),
            }
            for row in rows
        ]
    }


async def create_category(db: AsyncSession, *, data: dict[str, Any]) -> NewsCategory:
    """A18 新建分类（``code`` 唯一 → 409 ``CATEGORY_CODE_CONFLICT``）。"""
    code = (data.get("code") or "").strip()
    name = (data.get("name") or "").strip()
    if not code or not name:
        raise api_error("ARTICLE_INCOMPLETE", "code / name 必填")
    existing = (
        await db.execute(
            select(NewsCategory.id).where(NewsCategory.code == code)
        )
    ).scalar_one_or_none()
    if existing is not None:
        raise api_error(
            "CATEGORY_CODE_CONFLICT", f"分类 code 已存在: {code}", status.HTTP_409_CONFLICT
        )
    parent_id = data.get("parent_id")
    if parent_id:
        await get_category(db, int(parent_id))
    row = NewsCategory(
        code=code,
        name=name,
        name_en=data.get("name_en"),
        name_de=data.get("name_de"),
        description=data.get("description"),
        parent_id=int(parent_id) if parent_id else None,
        sort_order=int(data.get("sort_order") or 0),
        is_active=bool(data.get("is_active", True)),
    )
    db.add(row)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        logger.warning("[NewsAdmin] 分类唯一约束冲突: %s", exc)
        raise api_error(
            "CATEGORY_CODE_CONFLICT", f"分类 code 已存在: {code}", status.HTTP_409_CONFLICT
        )
    await db.refresh(row)
    return row


async def update_category(db: AsyncSession, *, category_id: int, data: dict[str, Any]) -> NewsCategory:
    """A19 更新分类（改 ``code`` 时校验唯一；parent 不能指向自己）。"""
    row = (
        await db.execute(
            select(NewsCategory).where(
                NewsCategory.id == category_id, NewsCategory.deleted_at.is_(None)
            )
        )
    ).scalar_one_or_none()
    if row is None:
        raise api_error("CATEGORY_NOT_FOUND", "分类不存在", status.HTTP_404_NOT_FOUND)
    if "code" in data and data["code"]:
        code = data["code"].strip()
        occupied = (
            await db.execute(
                select(NewsCategory.id).where(
                    NewsCategory.code == code, NewsCategory.id != category_id
                )
            )
        ).scalar_one_or_none()
        if occupied is not None:
            raise api_error(
                "CATEGORY_CODE_CONFLICT", f"分类 code 已存在: {code}", status.HTTP_409_CONFLICT
            )
        row.code = code
    if "parent_id" in data:
        parent_id = data["parent_id"]
        if parent_id is not None:
            if int(parent_id) == int(category_id):
                raise api_error("INVALID_PARENT", "父分类不能是自己")
            await get_category(db, int(parent_id))
            row.parent_id = int(parent_id)
        else:
            row.parent_id = None
    for field in ("name", "name_en", "name_de", "description", "sort_order", "is_active"):
        if field in data and data[field] is not None:
            setattr(row, field, data[field])
    await db.commit()
    await db.refresh(row)
    if row.code:
        await news_service.touch_articles(db, category_id=int(row.id))
        await db.commit()
    news_service.clear_public_cache()
    return row


async def delete_category(db: AsyncSession, *, category_id: int) -> None:
    """A20 软删分类；有文章引用 → 409 ``CATEGORY_IN_USE``。"""
    row = (
        await db.execute(
            select(NewsCategory).where(
                NewsCategory.id == category_id, NewsCategory.deleted_at.is_(None)
            )
        )
    ).scalar_one_or_none()
    if row is None:
        raise api_error("CATEGORY_NOT_FOUND", "分类不存在", status.HTTP_404_NOT_FOUND)
    used = (
        await db.execute(
            select(func.count())
            .select_from(NewsArticle)
            .where(
                NewsArticle.category_id == category_id, NewsArticle.deleted_at.is_(None)
            )
        )
    ).scalar() or 0
    if int(used) > 0:
        raise api_error(
            "CATEGORY_IN_USE",
            f"该分类下仍有 {int(used)} 篇文章，无法删除",
            status.HTTP_409_CONFLICT,
        )
    row.deleted_at = now_utc_mapped()
    await db.commit()
    news_service.clear_public_cache()


async def list_tags(db: AsyncSession, *, q: str | None = None, limit: int = 100) -> dict[str, Any]:
    """A21 标签列表（``q`` 模糊匹配 name/slug；按 usage_count 降序）。"""
    stmt = select(NewsTag)
    if q:
        term = f"%{_escape_like(q.strip())}%"
        stmt = stmt.where(
            or_(NewsTag.name.ilike(term, escape="\\"), NewsTag.slug.ilike(term, escape="\\"))
        )
    rows = (
        await db.execute(
            stmt.order_by(NewsTag.usage_count.desc(), NewsTag.id).limit(max(1, min(limit, 500)))
        )
    ).scalars().all()
    return {
        "items": [
            {
                "id": int(row.id),
                "name": row.name,
                "slug": row.slug,
                "name_en": row.name_en,
                "name_de": row.name_de,
                "color": row.color,
                "usage_count": int(row.usage_count or 0),
            }
            for row in rows
        ]
    }


async def create_tag(db: AsyncSession, *, data: dict[str, Any]) -> NewsTag:
    """A22 新建标签（``name`` / ``slug`` 唯一；slug 缺省由名称生成）。"""
    name = (data.get("name") or "").strip()
    if not name:
        raise api_error("ARTICLE_INCOMPLETE", "name 必填")
    slug = (data.get("slug") or "").strip() or slugify_title(name)
    if not is_valid_slug(slug):
        raise api_error("INVALID_SLUG", "slug 只允许小写字母/数字/连字符，且不超过 80 字符")
    existing = (
        await db.execute(
            select(NewsTag.id).where(or_(NewsTag.name == name, NewsTag.slug == slug))
        )
    ).scalar_one_or_none()
    if existing is not None:
        raise api_error("TAG_NAME_CONFLICT", f"标签已存在: {name} / {slug}", status.HTTP_409_CONFLICT)
    row = NewsTag(
        name=name,
        slug=slug,
        name_en=data.get("name_en"),
        name_de=data.get("name_de"),
        color=data.get("color") or "#6366f1",
        usage_count=0,
    )
    db.add(row)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        logger.warning("[NewsAdmin] 标签唯一约束冲突: %s", exc)
        raise api_error("TAG_NAME_CONFLICT", "标签名或 slug 已存在", status.HTTP_409_CONFLICT)
    await db.refresh(row)
    return row


async def update_tag(db: AsyncSession, *, tag_id: int, data: dict[str, Any]) -> NewsTag:
    """A23 更新标签（改名需保持唯一）。"""
    row = (await db.execute(select(NewsTag).where(NewsTag.id == tag_id))).scalar_one_or_none()
    if row is None:
        raise api_error("TAG_NOT_FOUND", "标签不存在", status.HTTP_404_NOT_FOUND)
    if "name" in data and data["name"]:
        name = data["name"].strip()
        occupied = (
            await db.execute(select(NewsTag.id).where(NewsTag.name == name, NewsTag.id != tag_id))
        ).scalar_one_or_none()
        if occupied is not None:
            raise api_error(
                "TAG_NAME_CONFLICT", f"标签名已存在: {name}", status.HTTP_409_CONFLICT
            )
        row.name = name
    if "slug" in data and data["slug"]:
        slug = data["slug"].strip()
        if not is_valid_slug(slug):
            raise api_error("INVALID_SLUG", "slug 只允许小写字母/数字/连字符")
        occupied = (
            await db.execute(select(NewsTag.id).where(NewsTag.slug == slug, NewsTag.id != tag_id))
        ).scalar_one_or_none()
        if occupied is not None:
            raise api_error(
                "TAG_NAME_CONFLICT", f"标签 slug 已存在: {slug}", status.HTTP_409_CONFLICT
            )
        row.slug = slug
    for field in ("name_en", "name_de", "color"):
        if field in data:
            setattr(row, field, data[field])
    await db.commit()
    await db.refresh(row)
    await news_service.touch_articles(db)
    await db.commit()
    news_service.clear_public_cache()
    return row


async def delete_tag(db: AsyncSession, *, tag_id: int) -> None:
    """A24 硬删标签（关联 CASCADE），删除前重算受影响文章的计数。"""
    row = (await db.execute(select(NewsTag).where(NewsTag.id == tag_id))).scalar_one_or_none()
    if row is None:
        raise api_error("TAG_NOT_FOUND", "标签不存在", status.HTTP_404_NOT_FOUND)
    affected = list(
        (
            await db.execute(
                select(NewsArticleTag.article_id).where(NewsArticleTag.tag_id == tag_id)
            )
        ).scalars()
    )
    await db.execute(delete(NewsTag).where(NewsTag.id == tag_id))
    await db.commit()
    if affected:
        for article_id in affected:
            await db.execute(
                update(NewsArticle)
                .where(NewsArticle.id == int(article_id))
                .values(updated_at=now_utc_mapped())
            )
        await db.commit()
    news_service.clear_public_cache()


# ══════════════════════════════════════════════════════════════════════════
# 11. A32 统计
# ══════════════════════════════════════════════════════════════════════════


async def stats(db: AsyncSession) -> dict[str, Any]:
    """A32 ``{counts:{6 态}, total_views, top_articles:[{id,title,views}]}``。"""
    rows = (
        await db.execute(
            select(NewsArticle.status, func.count())
            .where(NewsArticle.deleted_at.is_(None))
            .group_by(NewsArticle.status)
        )
    ).all()
    counts = {item.value: 0 for item in S}
    for code, count in rows:
        if code in counts:
            counts[code] = int(count)
    total_views = int(
        (
            await db.execute(
                select(func.coalesce(func.sum(NewsArticle.view_count), 0)).where(
                    NewsArticle.deleted_at.is_(None)
                )
            )
        ).scalar()
        or 0
    )
    top_rows = (
        await db.execute(
            select(NewsArticle.id, NewsArticle.title, NewsArticle.view_count)
            .where(NewsArticle.deleted_at.is_(None), NewsArticle.status == S.PUBLISHED.value)
            .order_by(NewsArticle.view_count.desc(), NewsArticle.id.desc())
            .limit(5)
        )
    ).all()
    return {
        "counts": counts,
        "total_views": total_views,
        "top_articles": [
            {"id": int(row[0]), "title": row[1], "views": int(row[2] or 0)} for row in top_rows
        ],
    }


# ══════════════════════════════════════════════════════════════════════════
# 12. 定时发布（main.py lifespan 60s 扫尾；测试友好）
# ══════════════════════════════════════════════════════════════════════════

NEWS_PUBLISH_INTERVAL_SECONDS = 60
_NEWS_PUBLISH_TASK: Any = None
_NEWS_PUBLISH_STOPPED = False


async def publish_due_once(limit: int = 50) -> int:
    """执行一次扫尾（可被测试直接调用）：只扫 ``scheduled`` 且 ``scheduled_at<=now``。

    幂等：``news_service.publish_due_articles`` 用条件 UPDATE，重复执行只有一个成功。
    异常只记 warning，不抛出（扫尾任务不能因为一次失败就停）。
    """
    try:
        async with AsyncSessionLocal() as session:
            published = await news_service.publish_due_articles(session, limit=limit)
            if published:
                logger.info("[NewsPublish] 到点发布 %d 篇", published)
            return int(published or 0)
    except Exception as exc:  # noqa: BLE001 - 扫尾失败非致命
        logger.warning("[NewsPublish] 扫尾失败（非致命）: %s", exc)
        return 0


async def _news_publish_loop(interval: float = NEWS_PUBLISH_INTERVAL_SECONDS) -> None:
    """60s 幂等扫尾循环（对齐 01-product.md:19；抄 main.py 的 whitelist_expiry_loop）。"""
    while True:
        await asyncio.sleep(interval)
        await publish_due_once()


def start_news_publish_loop() -> Any:
    """启动扫尾任务（**可重入**：已启动则返回既有 task，不重复创建）。"""
    global _NEWS_PUBLISH_TASK, _NEWS_PUBLISH_STOPPED
    if _NEWS_PUBLISH_TASK is not None and not _NEWS_PUBLISH_TASK.done():
        return _NEWS_PUBLISH_TASK
    _NEWS_PUBLISH_STOPPED = False
    _NEWS_PUBLISH_TASK = asyncio.create_task(_news_publish_loop())
    logger.info("[NewsPublish] 定时发布扫尾已启动（每 %ss）", NEWS_PUBLISH_INTERVAL_SECONDS)
    return _NEWS_PUBLISH_TASK


async def stop_news_publish_loop() -> None:
    """停止扫尾任务（可重入：未启动/已停止时是 no-op）。"""
    global _NEWS_PUBLISH_TASK, _NEWS_PUBLISH_STOPPED
    task = _NEWS_PUBLISH_TASK
    if task is None or _NEWS_PUBLISH_STOPPED:
        _NEWS_PUBLISH_TASK = None
        _NEWS_PUBLISH_STOPPED = True
        return
    _NEWS_PUBLISH_STOPPED = True
    if not task.done():
        task.cancel()
        try:
            await task
        except (asyncio.CancelledError, Exception):  # noqa: BLE001
            pass
    _NEWS_PUBLISH_TASK = None
    logger.info("[NewsPublish] 定时发布扫尾已停止")
