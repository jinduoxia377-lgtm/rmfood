"""莱茵新闻（Rhein News）服务层

职责（``docs/news/03-backend.md`` §2 / §5 / §6）:
- **状态机**：6 态转换一律走「条件 UPDATE」防并发（§2.2），非法转换 409 ``STATE_CONFLICT``；
  发布类转换生成修订快照并回填 ``published_revision_id``。
- **slug**：中文 → 拼音，自动去重 ``-2/-3``，显式冲突 409 ``SLUG_CONFLICT``（§1.4）。
- **三语解析与回退**：en/de 读 ``news_article_translations``（``is_published=True``）；
  无译文回退中文并把 ``contentLocale`` 置为 ``zh-CN``（裁决 G5）。
- **公开投影**：camelCase，字段与 ``02-frontend.md`` §5.2 的 ``NewsListItem``/``NewsDetail``
  逐字段一致；只做白名单投影，绝不 ``model_dump`` 整个 ORM 对象。
- **缓存**：进程内 TTL（L1）+ ``Cache-Control``；key 里带版本号
  ``max(news_articles.updated_at)``，发布/下线/归档/置顶/排序都会 touch 该列 →
  版本变化即天然失效（**不依赖 Redis L2**，§5.2）。
- **阅读量**：``view_count + 1`` 的条件 UPDATE，**不 touch updated_at**（避免阅读量
  把公开缓存打穿），另有 1 小时/IP/slug 内存去重。
- **预览 token**：24h、``type=news_preview``、``scope=news:preview``，**不复用**
  ``utils/auth.create_access_token``（其 ``type="access"`` 会被 ``get_current_user``
  当作用户令牌解析 → 越权风险，§3.6）。
"""
from __future__ import annotations

import hashlib
import logging
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Iterable, Sequence

import jwt
from fastapi import HTTPException
from fastapi import status as http_status
from sqlalchemy import and_, case, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.config import settings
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
    is_valid_slug,
    reading_minutes,
    slugify_title,
    with_suffix,
)

logger = logging.getLogger(__name__)

# ══════════════════════════════════════════════════════════════════════════
# 1. 状态机（6 态；03-backend.md §2.2）
# ══════════════════════════════════════════════════════════════════════════

S = NewsStatus


class _Rule:
    """一条状态机事件：允许的源状态集合 + 目标状态。"""

    __slots__ = ("sources", "target")

    def __init__(self, sources: Iterable[str], target: str) -> None:
        self.sources = frozenset(s.value if isinstance(s, NewsStatus) else s for s in sources)
        self.target = target.value if isinstance(target, NewsStatus) else target


#: 事件 → 规则。与 03-backend.md §2.2 转换表一一对应（14 条合法转换）。
EVENTS: dict[str, _Rule] = {
    # draft → pending_review（提交审核；EDITOR 本人 / ADMIN）
    "submit": _Rule({S.DRAFT}, S.PENDING_REVIEW),
    # pending_review → published（审核通过 + 立即发布；REVIEWER / ADMIN）
    "approve_publish": _Rule({S.PENDING_REVIEW}, S.PUBLISHED),
    # pending_review → scheduled（审核通过 + 定时；REVIEWER / ADMIN）
    "approve_schedule": _Rule({S.PENDING_REVIEW}, S.SCHEDULED),
    # pending_review → draft（驳回 / 撤回）
    "reject": _Rule({S.PENDING_REVIEW}, S.DRAFT),
    "withdraw": _Rule({S.PENDING_REVIEW}, S.DRAFT),
    # draft/pending_review/offline → published（ADMIN 直发通道）
    "publish_direct": _Rule({S.DRAFT, S.PENDING_REVIEW, S.OFFLINE}, S.PUBLISHED),
    # scheduled → published（60s 扫尾任务，多 worker 下条件 UPDATE 保证只成一次）
    "publish_scheduled": _Rule({S.SCHEDULED}, S.PUBLISHED),
    # published/scheduled → offline（下线 / 取消定时）
    "unpublish": _Rule({S.PUBLISHED, S.SCHEDULED}, S.OFFLINE),
    # published/offline/scheduled → archived（归档，终态）
    "archive": _Rule({S.PUBLISHED, S.OFFLINE, S.SCHEDULED}, S.ARCHIVED),
    # archived → published（恢复上线）
    "restore": _Rule({S.ARCHIVED}, S.PUBLISHED),
}


def state_conflict(current: str | None, event: str, rule: _Rule) -> HTTPException:
    """非法状态转换 → 409（错误体走 ``{"detail": {...}}`` 机器可读形式）。"""
    allowed = "、".join(sorted(rule.sources))
    return HTTPException(
        status_code=http_status.HTTP_409_CONFLICT,
        detail={
            "error_code": "STATE_CONFLICT",
            "message": f"状态 {current} 不允许执行 {event}（要求当前状态为 {allowed}）",
            "current_status": current,
        },
    )


def detail_error(code: str, message: str, status_code: int = http_status.HTTP_404_NOT_FOUND) -> HTTPException:
    return HTTPException(status_code=status_code, detail={"error_code": code, "message": message})


# ══════════════════════════════════════════════════════════════════════════
# 2. 公开可见谓词（单点函数；列表/详情/计数/标签/sitemap/RSS 共用）
# ══════════════════════════════════════════════════════════════════════════


def public_list_condition(now: datetime | None = None):
    """公开列表可见谓词：``published`` + 到点未扫尾的 ``scheduled``（§2.4 零延迟兜底）。

    ``archived`` 不进列表/分类/标签/sitemap/RSS；``offline`` 详情走 410。
    """
    now = now or now_utc_mapped()
    return and_(
        NewsArticle.deleted_at.is_(None),
        or_(
            NewsArticle.status == S.PUBLISHED.value,
            and_(
                NewsArticle.status == S.SCHEDULED.value,
                NewsArticle.scheduled_at.isnot(None),
                NewsArticle.scheduled_at <= now,
            ),
        ),
    )


def localized_condition(locale: str):
    """en/de 公开列表的附加谓词：**只包含有已发布译文的文章**。

    裁决依据 00-方案总览 §7 / 01-product §7.2：``/en/news`` 只显示英文已发布文章，
    不把中文标题硬塞进英文列表；无译文的文章只保留中文详情（直接访问英文 URL
    时由详情接口回退并 302，不在列表里占位）。``zh-CN`` 不限制。
    """
    translation_locale = translation_locale_for(canonical_public_locale(locale))
    if translation_locale is None:
        return None
    return NewsArticle.id.in_(
        select(NewsArticleTranslation.article_id).where(
            NewsArticleTranslation.locale == translation_locale,
            NewsArticleTranslation.is_published.is_(True),
        )
    )


def _detail_status(article: NewsArticle, now: datetime | None = None) -> str:
    """详情可见性判定：``ok`` / ``archived`` / ``offline`` / ``hidden``。"""
    now = now or now_utc_mapped()
    if article.deleted_at is not None:
        return "hidden"
    if article.status == S.OFFLINE.value:
        return "offline"
    if article.status == S.ARCHIVED.value:
        return "archived"
    if article.status == S.PUBLISHED.value:
        return "ok"
    if article.status == S.SCHEDULED.value and article.scheduled_at is not None and article.scheduled_at <= now:
        return "ok"
    return "hidden"


# ══════════════════════════════════════════════════════════════════════════
# 3. 进程内缓存（L1 only；版本号进 key）
# ══════════════════════════════════════════════════════════════════════════

CACHE_TTL_LIST = 60.0
CACHE_TTL_DETAIL = 120.0
CACHE_TTL_TAXONOMY = 300.0
CACHE_TTL_XML = 300.0

#: key → (expires_at_monotonic, value)
_CACHE: dict[str, tuple[float, Any]] = {}
_CACHE_MAX_ENTRIES = 1024


def cache_get(key: str) -> Any | None:
    item = _CACHE.get(key)
    if item is None:
        return None
    expires_at, value = item
    if expires_at <= time.monotonic():
        _CACHE.pop(key, None)
        return None
    return value


def cache_set(key: str, value: Any, ttl: float) -> None:
    if len(_CACHE) >= _CACHE_MAX_ENTRIES:
        # 简单兜底：过半过期即整体清空（新闻公开读条目少，成本可忽略）
        now = time.monotonic()
        for k in [k for k, (exp, _v) in _CACHE.items() if exp <= now]:
            _CACHE.pop(k, None)
        if len(_CACHE) >= _CACHE_MAX_ENTRIES:
            _CACHE.clear()
    _CACHE[key] = (time.monotonic() + ttl, value)


def clear_public_cache() -> None:
    """清空本 worker 的公开读缓存（发布/下线/归档后调用；跨 worker 靠版本号）。"""
    _CACHE.clear()


async def cache_version(db: AsyncSession) -> int:
    """缓存版本号 = ``max(news_articles.updated_at)`` 的 Unix 秒（§5.2）。

    任何会改变公开结果的写操作都必须 touch 该列（发布/下线/归档/置顶/排序/
    改标题/分类改名/译文发布），版本变化后旧 key 自然不再被读。
    """
    ts = (
        await db.execute(
            select(func.max(NewsArticle.updated_at)).where(NewsArticle.deleted_at.is_(None))
        )
    ).scalar()
    if ts is None:
        return 0
    if ts.tzinfo is None:
        ts = ts.replace(tzinfo=timezone.utc)
    return int(ts.timestamp())


async def touch_articles(db: AsyncSession, *, category_id: int | None = None) -> int:
    """批量 touch ``updated_at``（分类/标签/译文改名后使公开缓存失效，§5.3）。"""
    stmt = update(NewsArticle).where(NewsArticle.deleted_at.is_(None))
    if category_id is not None:
        stmt = stmt.where(NewsArticle.category_id == category_id)
    stmt = stmt.values(updated_at=now_utc_mapped())
    result = await db.execute(stmt)
    return int(result.rowcount or 0)


def cache_key_version(version: int) -> str:
    return f"n{version}"


# ══════════════════════════════════════════════════════════════════════════
# 4. 三语解析（locale 归一化 + 回退）
# ══════════════════════════════════════════════════════════════════════════

#: 公开响应里使用的规范语言码（与 ``frontend/src/i18n/localePrefixes.ts`` 的 LocaleCode 一致）
SUPPORTED_PUBLIC_LOCALES = ("zh-CN", "en-US", "de-DE")

#: 语言码 → ``news_article_translations.locale``（en/de）；zh-CN 无译文行
_TRANSLATION_LOCALE = {"en-US": "en", "de-DE": "de"}


def canonical_public_locale(raw: str | None) -> str:
    """把 ``locale`` 入参归一化为 ``zh-CN`` / ``en-US`` / ``de-DE``。

    兼容前端 i18next 的 ``en`` / ``en-US``、``de`` / ``de-DE`` 两种写法。
    """
    if not raw:
        return "zh-CN"
    key = raw.strip().replace("_", "-").lower()
    if key in ("zh", "zh-cn", "zh-hans", "cn", "zh-hant"):
        return "zh-CN"
    if key.startswith("en"):
        return "en-US"
    if key.startswith("de"):
        return "de-DE"
    return "zh-CN"


def translation_locale_for(canonical_locale: str) -> str | None:
    """``en-US`` → ``en``；``de-DE`` → ``de``；中文返回 None（canonical 无译文行）。"""
    return _TRANSLATION_LOCALE.get(canonical_locale)


def public_locale_for_translation(locale: str | None) -> str:
    """``en`` → ``en-US``；``de`` → ``de-DE``。"""
    return {"en": "en-US", "de": "de-DE"}.get((locale or "").lower(), "zh-CN")


# ══════════════════════════════════════════════════════════════════════════
# 5. slug 生成与唯一性
# ══════════════════════════════════════════════════════════════════════════


async def slug_exists(db: AsyncSession, slug: str, *, exclude_id: int | None = None) -> bool:
    stmt = select(NewsArticle.id).where(NewsArticle.slug == slug)
    if exclude_id is not None:
        stmt = stmt.where(NewsArticle.id != exclude_id)
    return (await db.execute(stmt.limit(1))).scalar_one_or_none() is not None


async def generate_unique_slug(db: AsyncSession, title: str, *, exclude_id: int | None = None) -> str:
    """标题 → 拼音 slug，冲突自动 ``-2/-3``（≤20 次），仍冲突 409。"""
    base = slugify_title(title)
    for index in range(1, 21):
        candidate = base if index == 1 else with_suffix(base, index)
        if not await slug_exists(db, candidate, exclude_id=exclude_id):
            return candidate
    raise detail_error(
        "SLUG_CONFLICT",
        "slug 冲突次数过多，请手动指定 slug",
        http_status.HTTP_409_CONFLICT,
    )


async def ensure_slug_available(db: AsyncSession, slug: str, *, exclude_id: int | None = None) -> str:
    """显式传入的 slug：格式非法 400，已存在 409（**不静默改名**，§1.4）。"""
    if not is_valid_slug(slug):
        raise detail_error(
            "INVALID_SLUG",
            "slug 只允许小写字母/数字/连字符，且不超过 80 字符",
            http_status.HTTP_400_BAD_REQUEST,
        )
    if await slug_exists(db, slug, exclude_id=exclude_id):
        raise detail_error("SLUG_CONFLICT", f"slug 已被占用: {slug}", http_status.HTTP_409_CONFLICT)
    return slug


async def ensure_translation_slug_available(
    db: AsyncSession, locale: str, slug: str, *, exclude_article_id: int | None = None
) -> str:
    """译文 slug：``UNIQUE(locale, slug)``；发布后锁定（锁定由管理端校验）。"""
    if not is_valid_slug(slug):
        raise detail_error(
            "INVALID_SLUG",
            "slug 只允许小写字母/数字/连字符，且不超过 80 字符",
            http_status.HTTP_400_BAD_REQUEST,
        )
    stmt = select(NewsArticleTranslation.id).where(
        NewsArticleTranslation.locale == locale, NewsArticleTranslation.slug == slug
    )
    if exclude_article_id is not None:
        stmt = stmt.where(NewsArticleTranslation.article_id != exclude_article_id)
    if (await db.execute(stmt.limit(1))).scalar_one_or_none() is not None:
        raise detail_error(
            "TRANSLATION_SLUG_CONFLICT",
            f"译文 slug 已被占用: {locale}/{slug}",
            http_status.HTTP_409_CONFLICT,
        )
    return slug


# ══════════════════════════════════════════════════════════════════════════
# 6. 状态机（条件 UPDATE 防并发）
# ══════════════════════════════════════════════════════════════════════════


async def get_article(db: AsyncSession, article_id: int, *, include_deleted: bool = False) -> NewsArticle | None:
    stmt = select(NewsArticle).where(NewsArticle.id == article_id)
    if not include_deleted:
        stmt = stmt.where(NewsArticle.deleted_at.is_(None))
    return (await db.execute(stmt)).scalar_one_or_none()


async def _conditional_update(
    db: AsyncSession, article_id: int, expected: Iterable[str], values: dict[str, Any]
) -> bool:
    """条件 UPDATE：仅当当前状态仍属于 ``expected`` 才生效（防并发，§2.2）。"""
    expected_values = tuple(expected)
    result = await db.execute(
        update(NewsArticle)
        .where(
            NewsArticle.id == article_id,
            NewsArticle.status.in_(expected_values),
            NewsArticle.deleted_at.is_(None),
        )
        .values(**values)
        .returning(NewsArticle.id)
    )
    return result.scalar_one_or_none() is not None


async def _tag_ids_for(db: AsyncSession, article_id: int) -> list[int]:
    return list(
        (
            await db.execute(
                select(NewsArticleTag.tag_id).where(NewsArticleTag.article_id == article_id)
            )
        ).scalars()
    )


async def _snapshot_payload(db: AsyncSession, article: NewsArticle) -> dict[str, Any]:
    """修订快照（元数据摘要 + Markdown 正文；不存二进制/内部字段）。"""
    return {
        "title": article.title,
        "subtitle": article.subtitle,
        "summary": article.summary,
        "content_markdown": article.content_markdown,
        "cover_image_url": article.cover_image_url,
        "cover_image_alt": article.cover_image_alt,
        "category_id": article.category_id,
        "tag_ids": await _tag_ids_for(db, article.id),
        "seo_title": article.seo_title,
        "seo_description": article.seo_description,
        "seo_keywords": article.seo_keywords,
        "source_type": article.source_type,
        "source_name": article.source_name,
        "source_url": article.source_url,
        "authorization_note": article.authorization_note,
        "word_count": article.word_count,
        "locale": article.locale,
    }


async def create_revision(
    db: AsyncSession,
    article: NewsArticle,
    *,
    status_snapshot: str | None = None,
    editor_id: int | None = None,
    change_note: str | None = None,
) -> int:
    """新建一个不可变修订快照，返回 ``revision_id``（不 commit，由调用方提交）。"""
    max_no = (
        await db.execute(
            select(func.coalesce(func.max(NewsArticleRevision.version_no), 0)).where(
                NewsArticleRevision.article_id == article.id
            )
        )
    ).scalar() or 0
    revision = NewsArticleRevision(
        article_id=article.id,
        version_no=int(max_no) + 1,
        status_snapshot=status_snapshot or article.status,
        snapshot=await _snapshot_payload(db, article),
        editor_id=editor_id,
        change_note=change_note,
    )
    db.add(revision)
    await db.flush()
    return int(revision.id)


async def transition(
    db: AsyncSession,
    article_id: int,
    event: str,
    *,
    values: dict[str, Any] | None = None,
    editor_id: int | None = None,
    change_note: str | None = None,
    commit: bool = True,
) -> NewsArticle:
    """执行一次状态转换（统一入口）。

    - 非法转换 → 409 ``STATE_CONFLICT``；
    - 发布类转换自动生成修订快照并回填 ``published_revision_id``；
    - 并发下只有一个请求能让条件 UPDATE 命中，其余 409（不会「先 SELECT 再改」）。
    """
    rule = EVENTS.get(event)
    if rule is None:
        raise ValueError(f"未知状态机事件: {event}")

    article = await get_article(db, article_id)
    if article is None:
        raise detail_error("ARTICLE_NOT_FOUND", "文章不存在")
    if article.status not in rule.sources:
        raise state_conflict(article.status, event, rule)

    now = now_utc_mapped()
    patch: dict[str, Any] = dict(values or {})
    if rule.target == S.PUBLISHED.value:
        if "published_at" not in patch:
            if event == "publish_scheduled" and article.scheduled_at is not None:
                patch["published_at"] = max(article.scheduled_at, now)
            else:
                patch["published_at"] = now
        patch["published_revision_id"] = await create_revision(
            db,
            article,
            status_snapshot=article.status,
            editor_id=editor_id,
            change_note=change_note,
        )
    patch["status"] = rule.target
    patch["updated_at"] = now

    if not await _conditional_update(db, article_id, rule.sources, patch):
        await db.rollback()
        raise detail_error(
            "STATE_CONFLICT",
            "状态已变化，请刷新后重试",
            http_status.HTTP_409_CONFLICT,
        )
    if commit:
        await db.commit()
    fresh = await get_article(db, article_id)
    if fresh is None:  # pragma: no cover - 条件 UPDATE 成功却查不到属异常
        raise detail_error("ARTICLE_NOT_FOUND", "文章不存在")
    return fresh


async def submit_for_review(db: AsyncSession, article_id: int, *, actor_id: int | None = None) -> NewsArticle:
    """draft → pending_review（提交审核；清空上次驳回原因）。"""
    return await transition(
        db, article_id, "submit", values={"review_notes": None}, editor_id=actor_id
    )


async def review_article(
    db: AsyncSession,
    article_id: int,
    *,
    decision: str,
    publish_now: bool = False,
    scheduled_at: datetime | None = None,
    notes: str | None = None,
    reviewer_id: int | None = None,
) -> NewsArticle:
    """pending_review → published / scheduled / draft（审核决策）。"""
    base: dict[str, Any] = {"reviewer_id": reviewer_id, "reviewed_at": now_utc_mapped()}
    if notes is not None:
        base["review_notes"] = notes

    if decision == "approve":
        if publish_now:
            return await transition(
                db, article_id, "approve_publish", values=base, editor_id=reviewer_id
            )
        if scheduled_at is None:
            raise detail_error(
                "SCHEDULED_AT_IN_PAST",
                "定时发布需要提供 scheduled_at",
                http_status.HTTP_400_BAD_REQUEST,
            )
        if scheduled_at.tzinfo is None:
            scheduled_at = scheduled_at.replace(tzinfo=timezone.utc)
        if scheduled_at <= now_utc_mapped():
            raise detail_error(
                "SCHEDULED_AT_IN_PAST",
                "定时发布时间必须晚于当前时间",
                http_status.HTTP_400_BAD_REQUEST,
            )
        return await transition(
            db,
            article_id,
            "approve_schedule",
            values={**base, "scheduled_at": scheduled_at},
            editor_id=reviewer_id,
        )
    if decision == "reject":
        return await transition(db, article_id, "reject", values=base, editor_id=reviewer_id)
    raise detail_error(
        "INVALID_DECISION",
        "decision 只允许 approve / reject",
        http_status.HTTP_400_BAD_REQUEST,
    )


async def publish_article(
    db: AsyncSession, article_id: int, *, actor_id: int | None = None, change_note: str | None = None
) -> NewsArticle:
    """draft/pending_review/offline → published（ADMIN 直发通道）。"""
    return await transition(
        db, article_id, "publish_direct", editor_id=actor_id, change_note=change_note
    )


async def unpublish_article(
    db: AsyncSession, article_id: int, *, reason: str | None = None, actor_id: int | None = None
) -> NewsArticle:
    """published/scheduled → offline（公开详情随即 410）。"""
    values: dict[str, Any] = {"offline_at": now_utc_mapped()}
    if reason:
        values["review_notes"] = reason
    return await transition(db, article_id, "unpublish", values=values, editor_id=actor_id)


async def schedule_article(
    db: AsyncSession, article_id: int, *, publish_at: datetime, actor_id: int | None = None
) -> NewsArticle:
    """pending_review → scheduled（校验时间必须在未来）。"""
    if publish_at.tzinfo is None:
        publish_at = publish_at.replace(tzinfo=timezone.utc)
    if publish_at <= now_utc_mapped():
        raise detail_error(
            "SCHEDULED_AT_IN_PAST",
            "定时发布时间必须晚于当前时间",
            http_status.HTTP_400_BAD_REQUEST,
        )
    return await transition(
        db, article_id, "approve_schedule", values={"scheduled_at": publish_at}, editor_id=actor_id
    )


async def archive_article(
    db: AsyncSession, article_id: int, *, reason: str | None = None, actor_id: int | None = None
) -> NewsArticle:
    """published/offline/scheduled → archived（终态；详情 200 + archived:true）。"""
    values: dict[str, Any] = {"archived_at": now_utc_mapped()}
    if reason:
        values["review_notes"] = reason
    return await transition(db, article_id, "archive", values=values, editor_id=actor_id)


async def restore_article(db: AsyncSession, article_id: int, *, actor_id: int | None = None) -> NewsArticle:
    """archived → published（恢复上线）。"""
    return await transition(db, article_id, "restore", editor_id=actor_id)


async def publish_due_articles(db: AsyncSession, *, limit: int = 50) -> int:
    """把到点的 ``scheduled`` 文章转 ``published``（多 worker 下条件 UPDATE 保证只成一次）。

    由 lifespan 的 60s 扫尾任务调用（§2.4）；重复执行只会有一个成功。
    """
    now = now_utc_mapped()
    ids = list(
        (
            await db.execute(
                select(NewsArticle.id)
                .where(
                    NewsArticle.status == S.SCHEDULED.value,
                    NewsArticle.scheduled_at.isnot(None),
                    NewsArticle.scheduled_at <= now,
                    NewsArticle.deleted_at.is_(None),
                )
                .order_by(NewsArticle.scheduled_at)
                .limit(limit)
            )
        ).scalars()
    )
    published = 0
    for article_id in ids:
        try:
            await transition(db, int(article_id), "publish_scheduled", commit=False)
            published += 1
        except HTTPException as exc:  # 已被其它 worker 抢走 / 状态已变：跳过即可
            logger.debug("[NewsPublish] 跳过 article_id=%s: %s", article_id, exc.detail)
            continue
    if published:
        await db.commit()
        clear_public_cache()
    return published


# ══════════════════════════════════════════════════════════════════════════
# 7. 公开投影（camelCase；白名单字段）
# ══════════════════════════════════════════════════════════════════════════


def iso_utc(value: datetime | None) -> str | None:
    """ISO 8601 UTC（``2026-12-18T06:00:00Z``）。"""
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _localized(row: Any, locale: str, *, base: str = "name") -> str | None:
    """三语名回退：目标语言 → 中文（分类/标签共用）。"""
    suffix = {"en-US": "en", "de-DE": "de"}.get(locale)
    if suffix:
        localized = getattr(row, f"{base}_{suffix}", None)
        if localized:
            return localized
    return getattr(row, base, None)


def project_author(user: User | None) -> dict[str, Any] | None:
    if user is None:
        return None
    return {
        "id": int(user.id),
        "name": user.full_name or user.username,
        "avatar": user.avatar_url,
    }


def project_category(category: NewsCategory | None, locale: str) -> dict[str, str] | None:
    if category is None:
        return None
    return {"code": category.code, "name": _localized(category, locale) or category.name}


def project_tag_names(tags: Sequence[NewsTag], locale: str) -> list[str]:
    return [name for name in (_localized(tag, locale) for tag in tags) if name]


def available_locales(translations: Sequence[NewsArticleTranslation]) -> list[str]:
    """真实存在的语言版本（含中文）；无译文的语言**不声明**（01 §7.3 hreflang 规则）。"""
    locales = ["zh-CN"]
    for translation in translations:
        if not translation.is_published:
            continue
        code = public_locale_for_translation(translation.locale)
        if code not in locales:
            locales.append(code)
    return [code for code in SUPPORTED_PUBLIC_LOCALES if code in locales]


def resolve_translation(
    translations: Sequence[NewsArticleTranslation], locale: str
) -> NewsArticleTranslation | None:
    """取该 locale 的**已发布**译文；无则 None（回退中文）。"""
    target = translation_locale_for(locale)
    if target is None:
        return None
    for translation in translations:
        if translation.locale == target and translation.is_published:
            return translation
    return None


def _content_view(
    article: NewsArticle, translation: NewsArticleTranslation | None, locale: str
) -> dict[str, Any]:
    """按 locale 解析内容字段（译文优先，缺译文回退中文）。"""
    if translation is not None:
        return {
            "slug": translation.slug,
            "title": translation.title,
            "subtitle": translation.subtitle,
            "summary": translation.summary or article.summary,
            "body": translation.content_markdown,
            "seo_title": translation.seo_title,
            "seo_description": translation.seo_description,
            "seo_keywords": translation.seo_keywords,
            "content_locale": public_locale_for_translation(translation.locale),
        }
    return {
        "slug": article.slug,
        "title": article.title,
        "subtitle": article.subtitle,
        "summary": article.summary,
        "body": article.content_markdown,
        "seo_title": article.seo_title,
        "seo_description": article.seo_description,
        "seo_keywords": article.seo_keywords,
        "content_locale": "zh-CN",
    }


def _geo_view(
    article: NewsArticle, translation: NewsArticleTranslation | None
) -> dict[str, Any]:
    """GEO 公开投影（``geo_target_queries`` 不公开）。

    当前 locale 有已发布译文时逐字段优先取译文；译文对应字段为空
    （None / 空串 / 空列表）则回退到文章（中文 canonical）字段。
    """

    def pick_text(name: str) -> str | None:
        if translation is not None:
            value = getattr(translation, name, None)
            if value:
                return value
        return getattr(article, name, None) or None

    def pick_list(name: str) -> list[Any]:
        if translation is not None:
            value = getattr(translation, name, None)
            if value:
                return list(value)
        return list(getattr(article, name, None) or [])

    return {
        "answer": pick_text("geo_answer"),
        "takeaways": pick_list("geo_takeaways"),
        "faq": [
            {"question": item.get("question"), "answer": item.get("answer")}
            for item in pick_list("geo_faq")
            if isinstance(item, dict)
        ],
        "citations": [
            {
                "title": item.get("title"),
                "url": item.get("url"),
                "publisher": item.get("publisher"),
            }
            for item in pick_list("geo_citations")
            if isinstance(item, dict)
        ],
        "entities": pick_list("geo_entities"),
    }


def project_public_item(
    article: NewsArticle,
    *,
    locale: str,
    translation: NewsArticleTranslation | None,
    translations: Sequence[NewsArticleTranslation],
    category: NewsCategory | None,
    tag_names: Sequence[str],
    author: dict[str, Any] | None,
) -> dict[str, Any]:
    """``NewsListItem``（02-frontend.md §5.2 逐字段一致）。"""
    content = _content_view(article, translation, locale)
    return {
        "id": int(article.id),
        "slug": content["slug"],
        "title": content["title"],
        "summary": content["summary"] or "",
        "coverImage": article.cover_image_url,
        "coverImageAlt": article.cover_image_alt,
        "category": project_category(category, locale),
        "tags": list(tag_names),
        "author": author,
        "publishedAt": iso_utc(article.published_at),
        "updatedAt": iso_utc(article.updated_at),
        "readingMinutes": reading_minutes(article.word_count),
        "views": int(article.view_count or 0),
        "pinned": bool(article.is_pinned),
        "contentLocale": content["content_locale"],
        "availableLocales": available_locales(translations),
    }


async def _translations_by_article(
    db: AsyncSession, article_ids: Sequence[int]
) -> dict[int, list[NewsArticleTranslation]]:
    if not article_ids:
        return {}
    rows = (
        await db.execute(
            select(NewsArticleTranslation).where(
                NewsArticleTranslation.article_id.in_(tuple(article_ids))
            )
        )
    ).scalars().all()
    grouped: dict[int, list[NewsArticleTranslation]] = {}
    for row in rows:
        grouped.setdefault(int(row.article_id), []).append(row)
    return grouped


async def _categories_by_id(
    db: AsyncSession, category_ids: Sequence[int]
) -> dict[int, NewsCategory]:
    ids = [cid for cid in dict.fromkeys(category_ids) if cid]
    if not ids:
        return {}
    rows = (
        await db.execute(select(NewsCategory).where(NewsCategory.id.in_(tuple(ids))))
    ).scalars().all()
    return {int(row.id): row for row in rows}


async def _authors_by_id(db: AsyncSession, author_ids: Sequence[int]) -> dict[int, User]:
    ids = [aid for aid in dict.fromkeys(author_ids) if aid]
    if not ids:
        return {}
    rows = (await db.execute(select(User).where(User.id.in_(tuple(ids))))).scalars().all()
    return {int(row.id): row for row in rows}


async def _tags_by_article(db: AsyncSession, article_ids: Sequence[int]) -> dict[int, list[NewsTag]]:
    if not article_ids:
        return {}
    rows = (
        await db.execute(
            select(NewsArticleTag.article_id, NewsTag)
            .join(NewsTag, NewsTag.id == NewsArticleTag.tag_id)
            .where(NewsArticleTag.article_id.in_(tuple(article_ids)))
            .order_by(NewsTag.id)
        )
    ).all()
    grouped: dict[int, list[NewsTag]] = {}
    for article_id, tag in rows:
        grouped.setdefault(int(article_id), []).append(tag)
    return grouped


async def build_public_items(
    db: AsyncSession, articles: Sequence[NewsArticle], *, locale: str
) -> list[dict[str, Any]]:
    """批量组装公开列表项（避免 N+1：译文/标签/分类/作者各一次查询）。"""
    if not articles:
        return []
    ids = [int(article.id) for article in articles]
    translations_map = await _translations_by_article(db, ids)
    tags_map = await _tags_by_article(db, ids)
    categories_map = await _categories_by_id(db, [article.category_id for article in articles if article.category_id])
    authors_map = await _authors_by_id(db, [article.author_id for article in articles if article.author_id])

    items: list[dict[str, Any]] = []
    for article in articles:
        translations = translations_map.get(int(article.id), [])
        translation = resolve_translation(translations, locale)
        tags = tags_map.get(int(article.id), [])
        author = authors_map.get(int(article.author_id)) if article.author_id else None
        items.append(
            project_public_item(
                article,
                locale=locale,
                translation=translation,
                translations=translations,
                category=categories_map.get(int(article.category_id)) if article.category_id else None,
                tag_names=project_tag_names(tags, locale),
                author=project_author(author),
            )
        )
    return items


def _escape_like(term: str) -> str:
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


async def public_list(
    db: AsyncSession,
    *,
    locale: str = "zh-CN",
    page: int = 1,
    page_size: int = 10,
    category: str | None = None,
    tag: str | None = None,
    q: str | None = None,
    sort: str = "latest",
) -> dict[str, Any]:
    """P1 列表：分页 + 分类/标签/搜索 + ``pinned``（仅第 1 页且无筛选，≤3，不计入 total）。"""
    locale_code = canonical_public_locale(locale)
    conditions: list[Any] = [public_list_condition()]
    localized = localized_condition(locale_code)
    if localized is not None:
        conditions.append(localized)

    category_obj: NewsCategory | None = None
    if category:
        category_obj = (
            await db.execute(
                select(NewsCategory).where(
                    NewsCategory.code == category,
                    NewsCategory.is_active.is_(True),
                    NewsCategory.deleted_at.is_(None),
                )
            )
        ).scalar_one_or_none()
        if category_obj is None:
            raise detail_error("CATEGORY_NOT_FOUND", f"分类不存在: {category}")
        conditions.append(NewsArticle.category_id == category_obj.id)

    tag_obj: NewsTag | None = None
    if tag:
        tag_obj = (
            await db.execute(select(NewsTag).where(NewsTag.slug == tag))
        ).scalar_one_or_none()
        if tag_obj is None:
            raise detail_error("TAG_NOT_FOUND", f"标签不存在: {tag}")
        conditions.append(
            NewsArticle.id.in_(
                select(NewsArticleTag.article_id).where(NewsArticleTag.tag_id == tag_obj.id)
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

    pinned_items: list[dict[str, Any]] = []
    if page == 1 and not category and not tag and not q:
        pinned_conditions: list[Any] = [
            public_list_condition(),
            NewsArticle.is_pinned.is_(True),
        ]
        if localized is not None:
            pinned_conditions.append(localized)
        pinned_rows = (
            await db.execute(
                select(NewsArticle)
                .where(*pinned_conditions)
                .order_by(
                    NewsArticle.pin_weight.desc(),
                    NewsArticle.published_at.desc().nullslast(),
                )
                .limit(3)
            )
        ).scalars().all()
        if pinned_rows:
            pinned_items = await build_public_items(db, pinned_rows, locale=locale_code)
            conditions.append(
                NewsArticle.id.notin_([int(row.id) for row in pinned_rows])
            )

    total = int(
        (await db.execute(select(func.count()).select_from(NewsArticle).where(*conditions))).scalar()
        or 0
    )

    order_by: list[Any]
    if sort == "views":
        order_by = [
            NewsArticle.view_count.desc(),
            NewsArticle.published_at.desc().nullslast(),
            NewsArticle.id.desc(),
        ]
    else:
        order_by = [
            NewsArticle.published_at.desc().nullslast(),
            NewsArticle.id.desc(),
        ]

    rows = (
        await db.execute(
            select(NewsArticle)
            .where(*conditions)
            .order_by(*order_by)
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).scalars().all()

    payload: dict[str, Any] = {
        "items": await build_public_items(db, rows, locale=locale_code),
        "total": total,
        "page": page,
        "pageSize": page_size,
    }
    if pinned_items:
        payload["pinned"] = pinned_items
    return payload


async def _resolve_article_by_slug(
    db: AsyncSession, slug: str, locale: str
) -> tuple[NewsArticle | None, NewsArticleTranslation | None]:
    """按 slug 找文章：en/de 先查本地化 slug（已发布译文），再回退中文 canonical slug。"""
    target = translation_locale_for(locale)
    if target is not None:
        row = (
            await db.execute(
                select(NewsArticle, NewsArticleTranslation)
                .join(
                    NewsArticleTranslation,
                    NewsArticleTranslation.article_id == NewsArticle.id,
                )
                .where(
                    NewsArticleTranslation.locale == target,
                    NewsArticleTranslation.slug == slug,
                    NewsArticleTranslation.is_published.is_(True),
                    NewsArticle.deleted_at.is_(None),
                )
            )
        ).first()
        if row is not None:
            return row[0], row[1]
    article = (
        await db.execute(
            select(NewsArticle).where(
                NewsArticle.slug == slug, NewsArticle.deleted_at.is_(None)
            )
        )
    ).scalar_one_or_none()
    return article, None


async def _related_items(
    db: AsyncSession, article: NewsArticle, *, locale: str, limit: int = 4
) -> list[dict[str, Any]]:
    """相关阅读（同分类优先，再按发布时间；排除自身）。"""
    conditions = [public_list_condition(), NewsArticle.id != article.id]
    order_by: list[Any] = [
        case((NewsArticle.category_id == article.category_id, 0), else_=1)
        if article.category_id
        else NewsArticle.id.desc(),
        NewsArticle.published_at.desc().nullslast(),
        NewsArticle.id.desc(),
    ]
    rows = (
        await db.execute(select(NewsArticle).where(*conditions).order_by(*order_by).limit(limit))
    ).scalars().all()
    return await build_public_items(db, rows, locale=locale)


async def _build_detail(
    db: AsyncSession,
    article: NewsArticle,
    *,
    locale: str,
    preview: bool = False,
) -> dict[str, Any]:
    items = await build_public_items(db, [article], locale=locale)
    detail = dict(items[0])
    translations = await _translations_by_article(db, [int(article.id)])
    article_translations = translations.get(int(article.id), [])
    translation = resolve_translation(article_translations, locale)
    content = _content_view(article, translation, locale)

    detail.update(
        {
            "body": content["body"],
            "subtitle": content["subtitle"],
            # 中文 canonical slug（en/de 详情页也用它做跨语言/规范链接）
            "canonicalSlug": article.slug,
            # GEO 结构化内容（当前 locale 已发布译文优先，译文空字段回退中文）
            "geo": _geo_view(article, translation),
            # 机器翻译披露：当前 locale 由 MT 生成时非空（发布前必须人工校订，故 reviewedAt 必有值）
            "machineTranslated": (
                {
                    "generatedAt": iso_utc(translation.mt_generated_at),
                    "reviewedAt": iso_utc(translation.mt_reviewed_at),
                }
                if translation is not None and translation.mt_generated_at is not None
                else None
            ),
            # 后台可单独指定社交分享图；前端优先用它，未填时回退到封面图
            "ogImage": article.og_image_url,
            "seo": {
                "title": content["seo_title"] or content["title"],
                "description": content["seo_description"] or content["summary"] or "",
                "keywords": list(content["seo_keywords"] or []),
            },
            "translations": {
                public_locale_for_translation(translation.locale): {
                    "slug": translation.slug,
                    "title": translation.title,
                }
                for translation in article_translations
                if translation.is_published
            },
            "related": await _related_items(db, article, locale=locale),
            "archived": article.status == S.ARCHIVED.value,
        }
    )
    if preview:
        detail["preview"] = True
        detail["noindex"] = True
    return detail


async def public_detail(db: AsyncSession, *, slug: str, locale: str = "zh-CN") -> dict[str, Any]:
    """P2 详情：draft/pending_review/scheduled 未到点/已删 → 404；offline → 410；archived → 200。"""
    locale_code = canonical_public_locale(locale)
    article, _translation = await _resolve_article_by_slug(db, slug, locale_code)
    if article is None:
        raise detail_error("ARTICLE_NOT_FOUND", "文章不存在")
    state = _detail_status(article)
    if state == "offline":
        raise detail_error(
            "ARTICLE_OFFLINE",
            "该文章已下线",
            http_status.HTTP_410_GONE,
        )
    if state == "hidden":
        raise detail_error("ARTICLE_NOT_FOUND", "文章不存在")
    return await _build_detail(db, article, locale=locale_code)


async def preview_detail(
    db: AsyncSession, *, token: str, locale: str | None = None
) -> dict[str, Any]:
    """P7 预览：token 即凭证（不区分过期/伪造，统一 403 ``PREVIEW_TOKEN_INVALID``）。"""
    payload = decode_preview_token(token)
    try:
        article_id = int(payload["sub"])
    except (KeyError, TypeError, ValueError):
        raise detail_error(
            "PREVIEW_TOKEN_INVALID", "预览令牌无效", http_status.HTTP_403_FORBIDDEN
        )
    article = await get_article(db, article_id)
    if article is None:
        raise detail_error("ARTICLE_NOT_FOUND", "文章不存在")
    locale_code = canonical_public_locale(locale or payload.get("loc"))
    return await _build_detail(db, article, locale=locale_code, preview=True)


# ══════════════════════════════════════════════════════════════════════════
# 8. 分类 / 标签 / sitemap / RSS 数据源
# ══════════════════════════════════════════════════════════════════════════


async def public_categories(db: AsyncSession, *, locale: str = "zh-CN") -> list[dict[str, Any]]:
    """P3 分类：``[{code, name, count}]``（数组，非 items；count=公开可见文章数）。"""
    locale_code = canonical_public_locale(locale)
    localized = localized_condition(locale_code)
    # 不能写 `[localized] if localized else []`：SQLAlchemy 子句不支持布尔求值（en/de 会 500）
    conditions = [public_list_condition()]
    if localized is not None:
        conditions.append(localized)
    rows = (
        await db.execute(
            select(NewsCategory)
            .where(NewsCategory.is_active.is_(True), NewsCategory.deleted_at.is_(None))
            .order_by(NewsCategory.sort_order, NewsCategory.id)
        )
    ).scalars().all()
    count_rows = (
        await db.execute(
            select(NewsArticle.category_id, func.count())
            .where(*conditions)
            .group_by(NewsArticle.category_id)
        )
    ).all()
    counts = {int(category_id): int(count) for category_id, count in count_rows if category_id}
    return [
        {
            "code": category.code,
            "name": _localized(category, locale_code) or category.name,
            "count": counts.get(int(category.id), 0),
        }
        for category in rows
    ]


async def public_tags(
    db: AsyncSession, *, locale: str = "zh-CN", limit: int = 30
) -> list[dict[str, Any]]:
    """P4 标签：``[{slug, name, count}]``，按 count 降序（仅公开可见文章）。"""
    locale_code = canonical_public_locale(locale)
    localized = localized_condition(locale_code)
    count = func.count(NewsArticleTag.article_id).label("count")
    # 注意：不能写 `[localized] if localized else []`——SQLAlchemy 的表达式
    # 子句不支持布尔求值，会抛 TypeError（en/de 直接 500）
    conditions = [public_list_condition()]
    if localized is not None:
        conditions.append(localized)
    rows = (
        await db.execute(
            select(NewsTag, count)
            .join(NewsArticleTag, NewsArticleTag.tag_id == NewsTag.id)
            .join(NewsArticle, NewsArticle.id == NewsArticleTag.article_id)
            .where(*conditions)
            .group_by(NewsTag.id)
            .order_by(count.desc(), NewsTag.id)
            .limit(limit)
        )
    ).all()
    return [
        {"slug": tag.slug, "name": _localized(tag, locale_code) or tag.name, "count": int(cnt)}
        for tag, cnt in rows
    ]


async def sitemap_entries(
    db: AsyncSession, *, limit: int = 5000
) -> list[dict[str, Any]]:
    """sitemap 数据源：每篇文章 + 真实存在的语言版本（hreflang 只声明真实版本）。"""
    rows = (
        await db.execute(
            select(NewsArticle)
            .where(public_list_condition())
            .order_by(NewsArticle.published_at.desc().nullslast())
            .limit(limit)
        )
    ).scalars().all()
    translations_map = await _translations_by_article(db, [int(row.id) for row in rows])
    entries: list[dict[str, Any]] = []
    for article in rows:
        variants = [("zh-CN", article.slug)]
        for translation in translations_map.get(int(article.id), []):
            if translation.is_published:
                variants.append(
                    (public_locale_for_translation(translation.locale), translation.slug)
                )
        entries.append(
            {
                "lastmod": iso_utc(article.updated_at) or iso_utc(article.published_at),
                "variants": variants,
            }
        )
    return entries


async def recent_for_feed(
    db: AsyncSession, *, locale: str = "zh-CN", limit: int = 20
) -> list[dict[str, Any]]:
    """RSS 数据源：该语言最近 N 条（en/de 只含已有译文的文章，与列表口径一致）。"""
    locale_code = canonical_public_locale(locale)
    localized = localized_condition(locale_code)
    # 不能复用 public_list：列表第 1 页会把置顶文章移出 items，RSS 会漏掉最重要的置顶稿。
    rows = (
        await db.execute(
            select(NewsArticle)
            .where(*([public_list_condition()] + ([localized] if localized else [])))
            .order_by(NewsArticle.published_at.desc().nullslast(), NewsArticle.id.desc())
            .limit(max(1, min(limit, 50)))
        )
    ).scalars().all()
    return await build_public_items(db, rows, locale=locale_code)


# ══════════════════════════════════════════════════════════════════════════
# 9. 阅读量上报（P6）
# ══════════════════════════════════════════════════════════════════════════

_VIEW_DEDUPE_TTL = 3600.0
_VIEW_DEDUPE_MAX = 20000
_VIEW_DEDUPE: dict[tuple[str, str], float] = {}


def _view_key(client_ip: str | None, slug: str) -> tuple[str, str]:
    return (client_ip or "unknown", slug)


async def record_view(db: AsyncSession, *, slug: str, client_ip: str | None = None) -> str:
    """阅读量 +1（1 小时/IP/slug 去重）。

    返回 ``counted`` / ``deduped`` / ``not_found`` / ``offline``：
    端点据此映射 204 / 204 / 404 / 410（去重命中仍返回 204，保持幂等）。
    """
    article = (
        await db.execute(
            select(NewsArticle).where(
                NewsArticle.slug == slug, NewsArticle.deleted_at.is_(None)
            )
        )
    ).scalar_one_or_none()
    if article is None:
        return "not_found"
    state = _detail_status(article)
    if state == "offline":
        return "offline"
    if state == "hidden":
        return "not_found"

    key = _view_key(client_ip, slug)
    now_mono = time.monotonic()
    last = _VIEW_DEDUPE.get(key)
    if last is not None and (now_mono - last) < _VIEW_DEDUPE_TTL:
        return "deduped"
    if len(_VIEW_DEDUPE) >= _VIEW_DEDUPE_MAX:
        cutoff = now_mono - _VIEW_DEDUPE_TTL
        for stale_key in [k for k, ts in _VIEW_DEDUPE.items() if ts <= cutoff]:
            _VIEW_DEDUPE.pop(stale_key, None)
    _VIEW_DEDUPE[key] = now_mono

    # 注意：显式把 updated_at 赋回自身，抵消 Column(onupdate=...) —— 阅读量变化
    # 绝不能改变缓存版本号，否则每次阅读都会把公开缓存打穿（§5.3 未列入失效动作）。
    result = await db.execute(
        update(NewsArticle)
        .where(
            NewsArticle.slug == slug,
            NewsArticle.deleted_at.is_(None),
            NewsArticle.status.in_((S.PUBLISHED.value, S.ARCHIVED.value)),
        )
        .values(view_count=NewsArticle.view_count + 1, updated_at=NewsArticle.updated_at)
        .returning(NewsArticle.id)
    )
    if result.scalar_one_or_none() is None:
        await db.rollback()
        return "not_found"
    await db.commit()
    return "counted"


def reset_view_dedupe() -> None:
    """测试辅助：清空阅读去重窗口。"""
    _VIEW_DEDUPE.clear()


# ══════════════════════════════════════════════════════════════════════════
# 10. 预览 token（P7 / A28）
# ══════════════════════════════════════════════════════════════════════════

PREVIEW_TOKEN_TYPE = "news_preview"
PREVIEW_TOKEN_SCOPE = "news:preview"
PREVIEW_TOKEN_TTL_HOURS = 24


def create_preview_token(
    article_id: int, *, locale: str | None = None, ttl_hours: int = PREVIEW_TOKEN_TTL_HOURS
) -> tuple[str, datetime]:
    """签发 24h 预览 token（**不复用** ``utils/auth.create_access_token``，§3.6）。"""
    issued_at = datetime.now(timezone.utc)
    expires_at = issued_at + timedelta(hours=ttl_hours)
    payload = {
        "sub": str(article_id),
        "loc": canonical_public_locale(locale),
        "scope": PREVIEW_TOKEN_SCOPE,
        "type": PREVIEW_TOKEN_TYPE,
        "exp": expires_at,
        "iat": issued_at,
        "iss": settings.security.jwt_issuer,
        "aud": settings.security.jwt_audience,
    }
    token = jwt.encode(payload, settings.secret_key, algorithm=settings.security.jwt_algorithm)
    return token, expires_at


def decode_preview_token(token: str) -> dict[str, Any]:
    """校验预览 token：失败（过期/伪造/类型不符）统一 403 ``PREVIEW_TOKEN_INVALID``。"""
    invalid = detail_error(
        "PREVIEW_TOKEN_INVALID", "预览令牌无效或已过期", http_status.HTTP_403_FORBIDDEN
    )
    try:
        payload = jwt.decode(
            token,
            settings.secret_key,
            algorithms=[settings.security.jwt_algorithm],
            issuer=settings.security.jwt_issuer,
            audience=settings.security.jwt_audience,
        )
    except Exception:  # noqa: BLE001 - 过期/签名错误/格式错误一律视为无效
        raise invalid
    if payload.get("type") != PREVIEW_TOKEN_TYPE or payload.get("scope") != PREVIEW_TOKEN_SCOPE:
        raise invalid
    return payload


# ══════════════════════════════════════════════════════════════════════════
# 11. HTTP 缓存辅助（ETag / Cache-Control）
# ══════════════════════════════════════════════════════════════════════════


def make_etag(version: int, *parts: Any) -> str:
    """弱 ETag：``W/"n{ver}-{sha1(parts)}"``（§5.4）。"""
    raw = "|".join(str(part) for part in parts)
    digest = hashlib.sha1(raw.encode("utf-8")).hexdigest()[:16]
    return f'W/"n{version}-{digest}"'


__all__ = [
    "CACHE_TTL_DETAIL",
    "CACHE_TTL_LIST",
    "CACHE_TTL_TAXONOMY",
    "CACHE_TTL_XML",
    "EVENTS",
    "PREVIEW_TOKEN_SCOPE",
    "PREVIEW_TOKEN_TTL_HOURS",
    "PREVIEW_TOKEN_TYPE",
    "SUPPORTED_PUBLIC_LOCALES",
    "archive_article",
    "available_locales",
    "build_public_items",
    "cache_get",
    "cache_key_version",
    "cache_set",
    "cache_version",
    "canonical_public_locale",
    "clear_public_cache",
    "create_preview_token",
    "create_revision",
    "decode_preview_token",
    "detail_error",
    "ensure_slug_available",
    "ensure_translation_slug_available",
    "generate_unique_slug",
    "get_article",
    "iso_utc",
    "make_etag",
    "preview_detail",
    "project_author",
    "project_category",
    "project_public_item",
    "project_tag_names",
    "public_categories",
    "public_detail",
    "public_list",
    "public_list_condition",
    "public_locale_for_translation",
    "public_tags",
    "publish_article",
    "publish_due_articles",
    "recent_for_feed",
    "record_view",
    "reset_view_dedupe",
    "resolve_translation",
    "restore_article",
    "review_article",
    "schedule_article",
    "sitemap_entries",
    "slug_exists",
    "state_conflict",
    "submit_for_review",
    "touch_articles",
    "transition",
    "translation_locale_for",
    "unpublish_article",
]
