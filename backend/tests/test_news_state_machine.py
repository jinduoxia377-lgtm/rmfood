"""莱茵新闻状态机测试（03-backend.md §2）

覆盖：14 条合法转换的代表路径、非法转换 409、并发「双 approve 只成一」、
条件 UPDATE 单赢家、定时谓词与 60s 扫尾、slug 生成/唯一性、预览 token、
译文 slug 唯一性。全部使用真实 PostgreSQL（``db_session`` 夹具），测试行以
``test-sm-`` 前缀隔离并在 teardown 硬删除。
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException
from sqlalchemy import delete, func, or_, select

from app.models.enums import NewsStatus
from app.models.news import (
    NewsArticle,
    NewsArticleRevision,
    NewsArticleTranslation,
    NewsCategory,
)
from app.services import news_service
from app.utils.news_safety import slugify_title

SLUG_PREFIX = "test-sm-"
CATEGORY_CODE = "test-sm-cat"
TITLE = "状态机测试稿件"
# 标题生成的拼音 slug（测试中会把某篇文章改成该 slug，清理时必须一并删掉）
PINYIN_SLUG = slugify_title(TITLE)


async def _cleanup(session) -> None:
    await session.execute(
        delete(NewsArticle).where(
            or_(
                NewsArticle.slug.like(f"{SLUG_PREFIX}%"),
                NewsArticle.slug == PINYIN_SLUG,
            )
        )
    )
    await session.execute(
        delete(NewsCategory).where(NewsCategory.code.like("test-sm-%"))
    )
    await session.commit()


async def _ensure_category(session) -> int:
    """同一测试内可能创建多篇文章，分类按 code 复用（code 唯一）。"""
    existing = (
        await session.execute(select(NewsCategory.id).where(NewsCategory.code == CATEGORY_CODE))
    ).scalar_one_or_none()
    if existing is not None:
        return int(existing)
    category = NewsCategory(code=CATEGORY_CODE, name="测试分类", sort_order=999)
    session.add(category)
    await session.flush()
    return int(category.id)


async def _new_article(
    session,
    *,
    slug_suffix: str = "draft",
    status: str = NewsStatus.DRAFT.value,
    scheduled_at: datetime | None = None,
) -> int:
    category_id = await _ensure_category(session)
    article = NewsArticle(
        slug=f"{SLUG_PREFIX}{slug_suffix}",
        title=TITLE,
        summary="状态机测试摘要",
        content_markdown="## 正文\n\n测试内容。",
        plain_text="正文 测试内容",
        word_count=8,
        category_id=category_id,
        status=status,
        scheduled_at=scheduled_at,
    )
    session.add(article)
    await session.flush()
    article_id = int(article.id)
    await session.commit()
    return article_id


@pytest.fixture
async def article_id(db_session) -> int:
    await _cleanup(db_session)
    news_service.clear_public_cache()
    value = await _new_article(db_session)
    yield value
    await _cleanup(db_session)
    news_service.clear_public_cache()


def _status_code(exc_info) -> int:
    return exc_info.value.status_code


async def test_full_happy_path_14_transitions(db_session, article_id):
    """提交 → 驳回 → 再提交 → 审核直发 → 下线 → 重发 → 归档 → 恢复。"""
    article = await news_service.submit_for_review(db_session, article_id)
    assert article.status == NewsStatus.PENDING_REVIEW.value

    article = await news_service.review_article(db_session, article_id, decision="reject", notes="补充数据")
    assert article.status == NewsStatus.DRAFT.value
    assert article.review_notes == "补充数据"

    article = await news_service.submit_for_review(db_session, article_id)
    assert article.review_notes is None

    article = await news_service.review_article(
        db_session, article_id, decision="approve", publish_now=True, reviewer_id=None
    )
    assert article.status == NewsStatus.PUBLISHED.value
    assert article.published_at is not None
    assert article.published_revision_id is not None
    # 发布留修订快照（§2.2）
    revision_count = (
        await db_session.execute(
            select(func.count()).select_from(NewsArticleRevision).where(
                NewsArticleRevision.article_id == article_id
            )
        )
    ).scalar()
    assert revision_count == 1
    snapshot = (
        await db_session.execute(
            select(NewsArticleRevision).where(NewsArticleRevision.article_id == article_id)
        )
    ).scalar_one()
    assert snapshot.snapshot["title"] == TITLE
    assert snapshot.snapshot["content_markdown"].startswith("## 正文")

    article = await news_service.unpublish_article(db_session, article_id, reason="内容修订")
    assert article.status == NewsStatus.OFFLINE.value
    assert article.offline_at is not None

    article = await news_service.publish_article(db_session, article_id)
    assert article.status == NewsStatus.PUBLISHED.value

    article = await news_service.archive_article(db_session, article_id)
    assert article.status == NewsStatus.ARCHIVED.value
    assert article.archived_at is not None

    article = await news_service.restore_article(db_session, article_id)
    assert article.status == NewsStatus.PUBLISHED.value


async def test_approve_with_schedule_sets_scheduled_status(db_session, article_id):
    await news_service.submit_for_review(db_session, article_id)
    publish_at = datetime.now(timezone.utc) + timedelta(hours=2)
    article = await news_service.review_article(
        db_session, article_id, decision="approve", scheduled_at=publish_at
    )
    assert article.status == NewsStatus.SCHEDULED.value
    assert article.scheduled_at is not None


async def test_schedule_in_past_rejected(db_session, article_id):
    await news_service.submit_for_review(db_session, article_id)
    with pytest.raises(HTTPException) as exc_info:
        await news_service.schedule_article(
            db_session, article_id, publish_at=datetime.now(timezone.utc) - timedelta(minutes=1)
        )
    assert _status_code(exc_info) == 400
    assert exc_info.value.detail["error_code"] == "SCHEDULED_AT_IN_PAST"


async def test_illegal_transition_returns_409(db_session, article_id):
    """draft 直接 publish_scheduled（只允许 scheduled 源）→ 409 STATE_CONFLICT。"""
    with pytest.raises(HTTPException) as exc_info:
        await news_service.transition(db_session, article_id, "publish_scheduled")
    assert _status_code(exc_info) == 409
    assert exc_info.value.detail["error_code"] == "STATE_CONFLICT"


async def test_double_approve_second_gets_409(db_session, article_id):
    """并发/重复审核：第一次成功，第二次因条件 UPDATE 未命中 → 409。"""
    await news_service.submit_for_review(db_session, article_id)
    first = await news_service.transition(db_session, article_id, "approve_publish")
    assert first.status == NewsStatus.PUBLISHED.value
    with pytest.raises(HTTPException) as exc_info:
        await news_service.transition(db_session, article_id, "approve_publish")
    assert _status_code(exc_info) == 409


async def test_conditional_update_has_single_winner(db_session, article_id):
    """直接验证条件 UPDATE 语义：同一期望状态只有第一次生效。"""
    first = await news_service._conditional_update(
        db_session, article_id, {NewsStatus.DRAFT.value}, {"status": NewsStatus.PENDING_REVIEW.value}
    )
    await db_session.commit()
    second = await news_service._conditional_update(
        db_session, article_id, {NewsStatus.DRAFT.value}, {"status": NewsStatus.PENDING_REVIEW.value}
    )
    assert first is True
    assert second is False


async def test_publish_due_articles_is_idempotent(db_session):
    """定时到点 → 扫尾转 published；重复执行只成一次（条件 UPDATE）。"""
    await _cleanup(db_session)
    past = datetime.now(timezone.utc) - timedelta(minutes=5)
    scheduled_id = await _new_article(
        db_session, slug_suffix="scheduled-due", status=NewsStatus.SCHEDULED.value, scheduled_at=past
    )
    try:
        published = await news_service.publish_due_articles(db_session)
        assert published >= 1
        article = await news_service.get_article(db_session, scheduled_id)
        assert article is not None and article.status == NewsStatus.PUBLISHED.value
        assert article.published_at is not None and article.published_at >= past

        # 再跑一次：已发布，不再命中
        again = await news_service.publish_due_articles(db_session)
        assert again == 0
    finally:
        await _cleanup(db_session)


async def test_public_visible_predicate_and_detail_status(db_session):
    """scheduled 到点可见；未到点不可见；offline→410 语义；archived→200 语义。"""
    await _cleanup(db_session)
    now = datetime.now(timezone.utc)
    future_id = await _new_article(
        db_session, slug_suffix="future", status=NewsStatus.SCHEDULED.value,
        scheduled_at=now + timedelta(hours=1),
    )
    due_id = await _new_article(
        db_session, slug_suffix="due", status=NewsStatus.SCHEDULED.value,
        scheduled_at=now - timedelta(minutes=1),
    )
    offline_id = await _new_article(db_session, slug_suffix="offline", status=NewsStatus.OFFLINE.value)
    archived_id = await _new_article(db_session, slug_suffix="archived", status=NewsStatus.ARCHIVED.value)
    try:
        future = await news_service.get_article(db_session, future_id)
        due = await news_service.get_article(db_session, due_id)
        offline = await news_service.get_article(db_session, offline_id)
        archived = await news_service.get_article(db_session, archived_id)
        assert news_service._detail_status(future) == "hidden"
        assert news_service._detail_status(due) == "ok"
        assert news_service._detail_status(offline) == "offline"
        assert news_service._detail_status(archived) == "archived"

        visible_ids = set(
            (
                await db_session.execute(
                    select(NewsArticle.id).where(news_service.public_list_condition())
                )
            ).scalars()
        )
        assert due_id in visible_ids
        assert future_id not in visible_ids
        assert offline_id not in visible_ids
        assert archived_id not in visible_ids
    finally:
        await _cleanup(db_session)


async def test_slug_generation_dedupes_and_validates(db_session):
    await _cleanup(db_session)
    try:
        # 标题 "状态机测试稿件" → 拼音 slug；库里没有该 slug → 原样返回
        generated = await news_service.generate_unique_slug(db_session, TITLE)
        assert news_service.is_valid_slug(generated)
        assert generated == PINYIN_SLUG

        # 占用该 slug 后再生成 → 自动 -2
        occupied = await _new_article(db_session, slug_suffix="slug-base")
        article = await news_service.get_article(db_session, occupied)
        assert article is not None
        article.slug = generated
        await db_session.commit()
        again = await news_service.generate_unique_slug(db_session, TITLE)
        assert again == f"{generated}-2"

        with pytest.raises(HTTPException) as conflict:
            await news_service.ensure_slug_available(db_session, generated)
        assert conflict.value.status_code == 409
        assert conflict.value.detail["error_code"] == "SLUG_CONFLICT"

        with pytest.raises(HTTPException) as invalid:
            await news_service.ensure_slug_available(db_session, "非法 Slug!")
        assert invalid.value.status_code == 400
        assert invalid.value.detail["error_code"] == "INVALID_SLUG"

        # 排除自身后应判定可用
        assert await news_service.ensure_slug_available(
            db_session, generated, exclude_id=occupied
        ) == generated
    finally:
        await _cleanup(db_session)


async def test_translation_slug_uniqueness(db_session, article_id):
    translation = NewsArticleTranslation(
        article_id=article_id,
        locale="en",
        slug=f"{SLUG_PREFIX}en",
        title="EN title",
        content_markdown="## body",
        plain_text="body",
        is_published=True,
    )
    db_session.add(translation)
    await db_session.commit()
    with pytest.raises(HTTPException) as exc_info:
        await news_service.ensure_translation_slug_available(db_session, "en", f"{SLUG_PREFIX}en")
    assert exc_info.value.status_code == 409
    assert exc_info.value.detail["error_code"] == "TRANSLATION_SLUG_CONFLICT"


async def test_preview_token_roundtrip_and_tamper(db_session, article_id):
    token, expires_at = news_service.create_preview_token(article_id, locale="en-US")
    assert expires_at > datetime.now(timezone.utc)
    payload = news_service.decode_preview_token(token)
    assert payload["sub"] == str(article_id)
    assert payload["scope"] == news_service.PREVIEW_TOKEN_SCOPE
    assert payload["type"] == news_service.PREVIEW_TOKEN_TYPE

    with pytest.raises(HTTPException) as exc_info:
        news_service.decode_preview_token(token + "tampered")
    assert exc_info.value.status_code == 403
    assert exc_info.value.detail["error_code"] == "PREVIEW_TOKEN_INVALID"

    # 复用普通 access token（type=access）必须被拒，防止越权（§3.6）
    import jwt

    from app.core.config import settings

    wrong_type = jwt.encode(
        {
            "sub": str(article_id),
            "type": "access",
            "scope": news_service.PREVIEW_TOKEN_SCOPE,
            "iss": settings.security.jwt_issuer,
            "aud": settings.security.jwt_audience,
            "exp": datetime.now(timezone.utc) + timedelta(hours=1),
        },
        settings.secret_key,
        algorithm=settings.security.jwt_algorithm,
    )
    with pytest.raises(HTTPException) as wrong_type_exc:
        news_service.decode_preview_token(wrong_type)
    assert wrong_type_exc.value.status_code == 403


async def test_news_status_enum_is_six_states():
    assert {status.value for status in NewsStatus} == {
        "draft", "pending_review", "scheduled", "published", "offline", "archived",
    }
