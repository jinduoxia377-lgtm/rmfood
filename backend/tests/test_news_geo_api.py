"""莱茵新闻 GEO 字段 + 译文实时保存 API 测试

覆盖：
1. 创建带 GEO 字段的稿件，管理端详情返回一致；
2. 更新 GEO 字段成功；非法 FAQ（缺 answer / 空字符串）→ 422；
3. 公开详情返回 ``geo`` 与 ``canonicalSlug``；未发布译文不影响公开 geo，
   发布 en 译文后 ``locale=en-US`` 公开详情返回译文 geo（空字段回退中文）；
4. 译文 upsert 返回完整字段（含 content_markdown / geo_* / seo_keywords）且带
   ``updated_at``；用旧 ``base_updated_at`` 再 upsert → 409 ``EDIT_CONFLICT``；
   新建行忽略 ``base_updated_at``；
5. 不带 ``seo_keywords`` / ``geo_*`` 更新译文时保留原值，显式带 key 才覆盖；
6. 保存已发布译文后文章的 ``updated_at`` 变化（公开缓存版本随之变化）。
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from uuid import uuid4

import pytest
from sqlalchemy import delete, select, update

from app.models.enums import UserRole
from app.models.news import NewsArticle, NewsArticleTranslation

BASE = "/api/v1/admin/news"
PUBLIC = "/api/v1/public/news"
SLUG_PREFIX = "test-news-geo-"

#: 管理端译文完整投影必须包含的字段（与 GET /{id}/translations 列表项同结构）
TRANSLATION_FULL_KEYS = (
    "id",
    "article_id",
    "locale",
    "slug",
    "title",
    "subtitle",
    "summary",
    "content_markdown",
    "seo_title",
    "seo_description",
    "seo_keywords",
    "geo_answer",
    "geo_takeaways",
    "geo_faq",
    "geo_citations",
    "geo_entities",
    "geo_target_queries",
    "is_published",
    "published_at",
    "updated_at",
    "created_at",
)


async def _cleanup(session) -> None:
    """删除本文件产生的全部测试数据（slug 前缀 + 标题前缀双保险）。"""
    from app.models.news import NewsCategory, NewsTag

    title_prefix = SLUG_PREFIX.strip("-")
    await session.execute(
        delete(NewsArticle).where(
            NewsArticle.slug.like(f"{SLUG_PREFIX}%")
            | NewsArticle.title.like(f"{title_prefix}%")
        )
    )
    await session.execute(
        delete(NewsArticleTranslation).where(
            NewsArticleTranslation.slug.like(f"{SLUG_PREFIX}%")
        )
    )
    await session.execute(delete(NewsCategory).where(NewsCategory.code.like(f"{SLUG_PREFIX}%")))
    await session.execute(delete(NewsTag).where(NewsTag.slug.like(f"{SLUG_PREFIX}%")))
    await session.commit()


def _actor(user_id: int, username: str, role: UserRole) -> SimpleNamespace:
    """依赖覆盖用的最小用户对象（避免 commit 后 ORM 属性过期触发懒加载）。"""
    return SimpleNamespace(
        id=user_id, username=username, role=role, is_active=True, preferences={}
    )


def _as(async_client, user) -> None:
    from app.api.deps import get_current_active_user, get_current_user

    app = async_client._transport.app

    async def _get_user():
        return user

    app.dependency_overrides[get_current_user] = _get_user
    app.dependency_overrides[get_current_active_user] = _get_user


def _csrf(async_client) -> dict[str, str]:
    """双提交 CSRF：cookie + 头必须一致（管理端写请求不豁免）。"""
    async_client.cookies.set("csrf_token", "test-csrf-token")
    return {"X-CSRF-Token": "test-csrf-token"}


@pytest.fixture
async def actors(db_session, create_user):
    await _cleanup(db_session)
    from app.models.news import NewsCategory, NewsTag

    category = NewsCategory(code=f"{SLUG_PREFIX}cat", name="GEO测试分类", sort_order=90)
    tag = NewsTag(name="GEO测试标签", slug=f"{SLUG_PREFIX}tag")
    db_session.add_all([category, tag])
    await db_session.flush()
    editor = await create_user("news_geo_editor_it", role=UserRole.EDITOR)
    reviewer = await create_user("news_geo_reviewer_it", role=UserRole.REVIEWER)
    admin = await create_user("news_geo_admin_it", role=UserRole.ADMIN)
    await db_session.commit()
    payload = {
        "editor": _actor(int(editor.id), "news_geo_editor_it", UserRole.EDITOR),
        "reviewer": _actor(int(reviewer.id), "news_geo_reviewer_it", UserRole.REVIEWER),
        "admin": _actor(int(admin.id), "news_geo_admin_it", UserRole.ADMIN),
        "category_id": int(category.id),
        "tag_id": int(tag.id),
    }
    yield payload
    await _cleanup(db_session)


async def _create(async_client, actors, *, title: str | None = None, **extra) -> dict:
    body = {
        "title": title or f"test-news-geo 稿件 {uuid4().hex[:8]}",
        "summary": "GEO 测试摘要",
        "content_markdown": "## 正文\n\nGEO 测试正文。",
        "category_id": actors["category_id"],
        "tag_ids": [actors["tag_id"]],
        **extra,
    }
    response = await async_client.post(BASE, json=body, headers=_csrf(async_client))
    assert response.status_code == 201, response.text
    return response.json()


def _geo_fields() -> dict:
    """一组可断言往返一致性的 GEO 字段。"""
    return {
        "geo_answer": "莱茵新闻 GEO 测试答案",
        "geo_takeaways": ["要点一", "要点二"],
        "geo_faq": [
            {"question": "什么是 GEO？", "answer": "面向生成式引擎的内容优化。"},
            {"question": "为什么需要？", "answer": "提升 AI 搜索中的引用率。"},
        ],
        "geo_citations": [
            {
                "title": "GEO 指南",
                "url": "https://example.com/geo-guide",
                "publisher": "Example Press",
            }
        ],
        "geo_entities": ["莱茵新闻", "GEO"],
        "geo_target_queries": ["莱茵新闻 GEO 怎么用", "新闻结构化数据"],
    }


def _translation_body(slug: str, **extra) -> dict:
    return {
        "slug": slug,
        "title": "EN GEO Title",
        "content_markdown": "## EN\n\nEnglish body.",
        **extra,
    }


def _en_geo_fields() -> dict:
    return {
        "geo_answer": "EN GEO answer",
        "geo_takeaways": ["EN point"],
        "geo_faq": [{"question": "EN question?", "answer": "EN answer."}],
        "geo_citations": [
            {
                "title": "EN Source",
                "url": "https://example.com/en-source",
                "publisher": "EN Publisher",
            }
        ],
        "geo_entities": ["EN entity"],
        "geo_target_queries": ["en target query"],
    }


# ── 1. 创建 / 管理端读取 ──────────────────────────────────────────────────


async def test_create_with_geo_and_admin_detail(async_client, actors):
    _as(async_client, actors["admin"])
    geo = _geo_fields()
    article = await _create(async_client, actors, **geo)
    # 创建响应即管理端详情
    for key, value in geo.items():
        assert article[key] == value, key

    response = await async_client.get(f"{BASE}/{article['id']}")
    assert response.status_code == 200, response.text
    detail = response.json()
    for key, value in geo.items():
        assert detail[key] == value, key


# ── 2. 更新 / 非法 FAQ ────────────────────────────────────────────────────


async def test_update_geo_and_invalid_faq_returns_422(async_client, actors):
    _as(async_client, actors["admin"])
    article = await _create(async_client, actors)

    updated = {
        "geo_answer": "更新后的答案",
        "geo_takeaways": ["新要点一", "新要点二", "新要点三"],
        "geo_faq": [{"question": "更新问题？", "answer": "更新答案。"}],
        "geo_citations": [
            {"title": "更新引用", "url": "https://example.com/new", "publisher": "New Pub"}
        ],
        "geo_entities": ["实体A", "实体B"],
        "geo_target_queries": ["查询A"],
    }
    response = await async_client.put(
        f"{BASE}/{article['id']}", json=updated, headers=_csrf(async_client)
    )
    assert response.status_code == 200, response.text
    detail = response.json()
    for key, value in updated.items():
        assert detail[key] == value, key

    # 缺 answer → 422
    missing_answer = await async_client.put(
        f"{BASE}/{article['id']}",
        json={"geo_faq": [{"question": "只有问题"}]},
        headers=_csrf(async_client),
    )
    assert missing_answer.status_code == 422, missing_answer.text

    # 空字符串 answer → 422
    empty_answer = await async_client.put(
        f"{BASE}/{article['id']}",
        json={"geo_faq": [{"question": "问题", "answer": ""}]},
        headers=_csrf(async_client),
    )
    assert empty_answer.status_code == 422, empty_answer.text

    # 引用 url 非 http(s) → 422
    bad_url = await async_client.put(
        f"{BASE}/{article['id']}",
        json={"geo_citations": [{"title": "坏链接", "url": "ftp://example.com/x"}]},
        headers=_csrf(async_client),
    )
    assert bad_url.status_code == 422, bad_url.text


# ── 3. 公开详情 geo / canonicalSlug / 译文优先级 ──────────────────────────


async def test_public_detail_geo_locale_priority(async_client, actors):
    _as(async_client, actors["admin"])
    suffix = uuid4().hex[:8]
    geo = _geo_fields()
    article = await _create(
        async_client, actors, title=f"test-news-geo public {suffix}", **geo
    )
    published = await async_client.post(
        f"{BASE}/{article['id']}/publish", headers=_csrf(async_client)
    )
    assert published.status_code == 200, published.text
    slug = article["slug"]

    # 中文公开详情：geo + canonicalSlug；不公开 geo_target_queries
    response = await async_client.get(f"{PUBLIC}/{slug}")
    assert response.status_code == 200, response.text
    detail = response.json()
    assert detail["canonicalSlug"] == slug
    public_geo = detail["geo"]
    assert public_geo["answer"] == geo["geo_answer"]
    assert public_geo["takeaways"] == geo["geo_takeaways"]
    assert public_geo["faq"] == geo["geo_faq"]
    assert public_geo["citations"] == geo["geo_citations"]
    assert public_geo["entities"] == geo["geo_entities"]
    assert "geo_target_queries" not in public_geo

    # 未发布 en 译文：不影响公开 geo（仍取文章字段）
    en_slug = f"{SLUG_PREFIX}en-{suffix}"
    en_geo = _en_geo_fields()
    upserted = await async_client.put(
        f"{BASE}/{article['id']}/translations/en",
        json=_translation_body(en_slug, **en_geo),
        headers=_csrf(async_client),
    )
    assert upserted.status_code == 200, upserted.text

    before_publish = await async_client.get(f"{PUBLIC}/{slug}?locale=en-US")
    assert before_publish.status_code == 200, before_publish.text
    before_body = before_publish.json()
    assert before_body["canonicalSlug"] == slug
    assert before_body["geo"]["answer"] == geo["geo_answer"]
    assert before_body["geo"]["takeaways"] == geo["geo_takeaways"]

    # 发布 en 译文后：locale=en-US 取译文 geo（逐字段优先译文，译文有值就不回退）
    tr_publish = await async_client.post(
        f"{BASE}/{article['id']}/translations/en/publish",
        headers=_csrf(async_client),
    )
    assert tr_publish.status_code == 200, tr_publish.text
    assert tr_publish.json()["is_published"] is True

    after_publish = await async_client.get(f"{PUBLIC}/{en_slug}?locale=en-US")
    assert after_publish.status_code == 200, after_publish.text
    after_body = after_publish.json()
    assert after_body["canonicalSlug"] == slug
    after_geo = after_body["geo"]
    assert after_geo["answer"] == en_geo["geo_answer"]
    assert after_geo["takeaways"] == en_geo["geo_takeaways"]
    assert after_geo["faq"] == en_geo["geo_faq"]
    assert after_geo["citations"] == en_geo["geo_citations"]
    assert after_geo["entities"] == en_geo["geo_entities"]
    assert "geo_target_queries" not in after_geo

    # 译文清空某字段（显式传空）→ 该字段回退中文 canonical
    cleared = await async_client.put(
        f"{BASE}/{article['id']}/translations/en",
        json=_translation_body(en_slug, **{**en_geo, "geo_entities": []}),
        headers=_csrf(async_client),
    )
    assert cleared.status_code == 200, cleared.text
    fallback = await async_client.get(f"{PUBLIC}/{en_slug}?locale=en-US")
    assert fallback.status_code == 200, fallback.text
    assert fallback.json()["geo"]["entities"] == geo["geo_entities"]


# ── 4. 译文 upsert 完整投影 / 乐观锁 ─────────────────────────────────────


async def test_translation_upsert_full_projection_and_conflict(async_client, actors):
    _as(async_client, actors["admin"])
    article = await _create(async_client, actors)
    suffix = uuid4().hex[:8]
    en_slug = f"{SLUG_PREFIX}en-{suffix}"
    geo = _geo_fields()

    first = await async_client.put(
        f"{BASE}/{article['id']}/translations/en",
        json=_translation_body(
            en_slug,
            subtitle="EN subtitle",
            summary="EN summary",
            seo_title="EN SEO title",
            seo_description="EN SEO description",
            seo_keywords=["alpha", "beta"],
            **geo,
        ),
        headers=_csrf(async_client),
    )
    assert first.status_code == 200, first.text
    body = first.json()
    for key in TRANSLATION_FULL_KEYS:
        assert key in body, f"译文完整投影缺少字段: {key}"
    assert body["article_id"] == article["id"]
    assert body["locale"] == "en"
    assert body["content_markdown"] == "## EN\n\nEnglish body."
    assert body["seo_keywords"] == ["alpha", "beta"]
    assert body["geo_answer"] == geo["geo_answer"]
    assert body["geo_takeaways"] == geo["geo_takeaways"]
    assert body["geo_faq"] == geo["geo_faq"]
    assert body["geo_citations"] == geo["geo_citations"]
    assert body["geo_entities"] == geo["geo_entities"]
    assert body["geo_target_queries"] == geo["geo_target_queries"]
    assert body["is_published"] is False
    assert body["updated_at"] is not None
    assert body["created_at"] is not None

    # 正常基线：带上最新 updated_at 再 upsert 成功
    second = await async_client.put(
        f"{BASE}/{article['id']}/translations/en",
        json=_translation_body(
            en_slug, content_markdown="## EN\n\nupdated body.", base_updated_at=body["updated_at"]
        ),
        headers=_csrf(async_client),
    )
    assert second.status_code == 200, second.text

    # 旧 base_updated_at → 409 EDIT_CONFLICT
    conflict = await async_client.put(
        f"{BASE}/{article['id']}/translations/en",
        json=_translation_body(en_slug, base_updated_at="2000-01-01T00:00:00Z"),
        headers=_csrf(async_client),
    )
    assert conflict.status_code == 409, conflict.text
    assert conflict.json()["detail"]["error_code"] == "EDIT_CONFLICT"

    # 新建行忽略 base_updated_at（de 尚无译文行）
    de_slug = f"{SLUG_PREFIX}de-{suffix}"
    created = await async_client.put(
        f"{BASE}/{article['id']}/translations/de",
        json={
            "slug": de_slug,
            "title": "DE GEO Title",
            "content_markdown": "## DE\n\nDeutscher Text.",
            "base_updated_at": "2000-01-01T00:00:00Z",
        },
        headers=_csrf(async_client),
    )
    assert created.status_code == 200, created.text
    assert created.json()["locale"] == "de"


# ── 5. 部分更新语义 ──────────────────────────────────────────────────────


async def test_translation_partial_update_preserves_seo_keywords_and_geo(
    async_client, actors
):
    _as(async_client, actors["admin"])
    article = await _create(async_client, actors)
    suffix = uuid4().hex[:8]
    en_slug = f"{SLUG_PREFIX}en-{suffix}"

    first = await async_client.put(
        f"{BASE}/{article['id']}/translations/en",
        json=_translation_body(
            en_slug,
            seo_keywords=["keep", "me"],
            geo_answer="keep answer",
            geo_takeaways=["keep point"],
            geo_faq=[{"question": "Keep Q?", "answer": "Keep A."}],
        ),
        headers=_csrf(async_client),
    )
    assert first.status_code == 200, first.text

    # 不带 seo_keywords 与 geo_* → 原值保留
    second = await async_client.put(
        f"{BASE}/{article['id']}/translations/en",
        json=_translation_body(en_slug, content_markdown="## EN\n\nbody changed."),
        headers=_csrf(async_client),
    )
    assert second.status_code == 200, second.text
    body = second.json()
    assert body["content_markdown"] == "## EN\n\nbody changed."
    assert body["seo_keywords"] == ["keep", "me"]
    assert body["geo_answer"] == "keep answer"
    assert body["geo_takeaways"] == ["keep point"]
    assert body["geo_faq"] == [{"question": "Keep Q?", "answer": "Keep A."}]

    # 显式带 key 才覆盖该字段，未带的 geo 字段仍保留
    third = await async_client.put(
        f"{BASE}/{article['id']}/translations/en",
        json=_translation_body(
            en_slug, seo_keywords=["new"], geo_answer="new answer"
        ),
        headers=_csrf(async_client),
    )
    assert third.status_code == 200, third.text
    after = third.json()
    assert after["seo_keywords"] == ["new"]
    assert after["geo_answer"] == "new answer"
    assert after["geo_takeaways"] == ["keep point"]

    listed = await async_client.get(f"{BASE}/{article['id']}/translations")
    assert listed.status_code == 200, listed.text
    items = listed.json()["items"]
    assert len(items) == 1
    assert items[0]["geo_takeaways"] == ["keep point"]
    assert items[0]["seo_keywords"] == ["new"]


# ── 6. 已发布译文实时保存 → touch 文章 updated_at ────────────────────────


async def test_saving_published_translation_touches_article_updated_at(
    async_client, actors, db_session
):
    _as(async_client, actors["admin"])
    suffix = uuid4().hex[:8]
    article = await _create(
        async_client, actors, title=f"test-news-geo touch {suffix}"
    )
    published = await async_client.post(
        f"{BASE}/{article['id']}/publish", headers=_csrf(async_client)
    )
    assert published.status_code == 200, published.text

    en_slug = f"{SLUG_PREFIX}en-{suffix}"
    upserted = await async_client.put(
        f"{BASE}/{article['id']}/translations/en",
        json=_translation_body(en_slug),
        headers=_csrf(async_client),
    )
    assert upserted.status_code == 200, upserted.text
    tr_publish = await async_client.post(
        f"{BASE}/{article['id']}/translations/en/publish",
        headers=_csrf(async_client),
    )
    assert tr_publish.status_code == 200, tr_publish.text
    assert tr_publish.json()["is_published"] is True

    # 先把文章 updated_at 改到一个明确的旧时刻，使断言不受同秒写入影响
    old = datetime.now(timezone.utc) - timedelta(days=1)
    await db_session.execute(
        update(NewsArticle).where(NewsArticle.id == article["id"]).values(updated_at=old)
    )
    await db_session.commit()
    before = (
        await db_session.execute(
            select(NewsArticle.updated_at).where(NewsArticle.id == article["id"])
        )
    ).scalar_one()
    await db_session.rollback()

    # 实时保存已发布译文（内容变更），文章 updated_at 必须被 touch
    saved = await async_client.put(
        f"{BASE}/{article['id']}/translations/en",
        json=_translation_body(en_slug, content_markdown="## EN\n\nreal-time save."),
        headers=_csrf(async_client),
    )
    assert saved.status_code == 200, saved.text
    saved_body = saved.json()
    assert saved_body["is_published"] is True
    assert saved_body["content_markdown"] == "## EN\n\nreal-time save."

    await db_session.rollback()
    after = (
        await db_session.execute(
            select(NewsArticle.updated_at).where(NewsArticle.id == article["id"])
        )
    ).scalar_one()
    assert after > before
