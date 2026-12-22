"""莱茵新闻公开读 API 测试（03-backend.md §3.2 P1–P8 / §5 缓存 / §6 安全）

覆盖：列表（分页/筛选/排序/置顶语义/参数校验）、详情（三语与回退、404/410/归档）、
分类与标签、sitemap/RSS XML、阅读上报（CSRF 豁免 + 去重 + 404/410）、预览 token、
Cache-Control/ETag/304、全局限流对公开只读放行但对其他路径仍生效。
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import delete, select, update

from app.models.enums import NewsStatus
from app.models.news import (
    NewsArticle,
    NewsArticleTag,
    NewsArticleTranslation,
    NewsCategory,
    NewsTag,
)
from app.services import news_service

SLUG_PREFIX = "test-news-"
CATEGORY_CODE = "test-news-cat"
TAG_SLUG = "test-news-tag"

BASE = "/api/v1/public/news"


# ── 数据夹具 ──────────────────────────────────────────────────────────────


async def _cleanup(session) -> None:
    await session.execute(delete(NewsArticle).where(NewsArticle.slug.like(f"{SLUG_PREFIX}%")))
    await session.execute(delete(NewsArticleTranslation).where(NewsArticleTranslation.slug.like(f"{SLUG_PREFIX}%")))
    await session.execute(delete(NewsCategory).where(NewsCategory.code.like("test-news-%")))
    await session.execute(delete(NewsTag).where(NewsTag.slug.like("test-news-%")))
    await session.commit()


def _article(**kwargs) -> NewsArticle:
    defaults = {
        "title": "测试新闻",
        "summary": "测试摘要",
        "content_markdown": "## 正文\n\n测试正文内容。",
        "plain_text": "正文 测试正文内容",
        "word_count": 8,
    }
    defaults.update(kwargs)
    return NewsArticle(**defaults)


@pytest.fixture
async def seeded(db_session) -> dict[str, int]:
    """6 种状态的测试文章 + 分类 + 标签 + 1 篇英文译文（teardown 硬删除）。"""
    await _cleanup(db_session)
    news_service.clear_public_cache()
    news_service.reset_view_dedupe()

    now = datetime.now(timezone.utc)
    category = NewsCategory(code=CATEGORY_CODE, name="测试分类", name_en="Test", sort_order=99)
    tag = NewsTag(name="测试标签", slug=TAG_SLUG, name_en="Test Tag")
    db_session.add_all([category, tag])
    await db_session.flush()

    published_pinned = _article(
        slug=f"{SLUG_PREFIX}pinned", title="测试新闻：置顶已发布", category_id=category.id,
        status=NewsStatus.PUBLISHED.value, is_pinned=True, pin_weight=10, view_count=7,
        published_at=now - timedelta(days=3),
    )
    published_plain = _article(
        slug=f"{SLUG_PREFIX}plain", title="测试新闻：普通已发布", category_id=category.id,
        status=NewsStatus.PUBLISHED.value, view_count=3, published_at=now - timedelta(days=2),
    )
    draft = _article(
        slug=f"{SLUG_PREFIX}draft", title="测试新闻：草稿", category_id=category.id,
        status=NewsStatus.DRAFT.value,
    )
    scheduled_future = _article(
        slug=f"{SLUG_PREFIX}future", title="测试新闻：定时未到", category_id=category.id,
        status=NewsStatus.SCHEDULED.value, scheduled_at=now + timedelta(hours=1),
    )
    scheduled_due = _article(
        slug=f"{SLUG_PREFIX}due", title="测试新闻：定时到点", category_id=category.id,
        status=NewsStatus.SCHEDULED.value, scheduled_at=now - timedelta(minutes=5),
    )
    offline = _article(
        slug=f"{SLUG_PREFIX}offline", title="测试新闻：已下线", category_id=category.id,
        status=NewsStatus.OFFLINE.value, published_at=now - timedelta(days=5), offline_at=now,
    )
    archived = _article(
        slug=f"{SLUG_PREFIX}archived", title="测试新闻：已归档", category_id=category.id,
        status=NewsStatus.ARCHIVED.value, published_at=now - timedelta(days=9), archived_at=now,
    )
    db_session.add_all([published_pinned, published_plain, draft, scheduled_future, scheduled_due, offline, archived])
    await db_session.flush()

    db_session.add_all([
        NewsArticleTag(article_id=published_pinned.id, tag_id=tag.id),
        NewsArticleTag(article_id=published_plain.id, tag_id=tag.id),
        NewsArticleTranslation(
            article_id=published_plain.id, locale="en", slug=f"{SLUG_PREFIX}plain-en",
            title="Test News: Published", summary="Test summary",
            content_markdown="## Body\n\nTest body.", plain_text="Body Test body",
            is_published=True, published_at=now - timedelta(days=2),
        ),
    ])
    ids = {
        "category": int(category.id),
        "tag": int(tag.id),
        "pinned": int(published_pinned.id),
        "plain": int(published_plain.id),
        "draft": int(draft.id),
        "future": int(scheduled_future.id),
        "due": int(scheduled_due.id),
        "offline": int(offline.id),
        "archived": int(archived.id),
    }
    await db_session.commit()

    yield ids

    await _cleanup(db_session)
    news_service.clear_public_cache()
    news_service.reset_view_dedupe()


# ── P1 列表 ──────────────────────────────────────────────────────────────


async def test_list_basic_shape_and_pagination(async_client, seeded):
    page1 = (await async_client.get(f"{BASE}?page=1&page_size=50")).json()
    page2 = (await async_client.get(f"{BASE}?page=2&page_size=50")).json()
    assert set(page1) >= {"items", "total", "page", "pageSize"}
    assert page1["page"] == 1
    assert page1["pageSize"] == 50

    pinned_slugs = [item["slug"] for item in page1.get("pinned", [])]
    assert f"{SLUG_PREFIX}pinned" in pinned_slugs
    assert 1 <= len(pinned_slugs) <= 3
    # 置顶不计入 total：第 2 页（无置顶单列）的 total 减去第 1 页 total 恰好等于置顶条数
    assert page1["total"] == page2["total"] - len(pinned_slugs)

    item_slugs = [item["slug"] for item in page1["items"]]
    assert all(slug not in item_slugs for slug in pinned_slugs)

    # 分类筛选把测试数据与库内既有文章隔离：3 篇测试文章全部可见且置顶回到 items
    scoped = (await async_client.get(f"{BASE}?category={CATEGORY_CODE}&page_size=50")).json()
    assert scoped["total"] == 3, scoped
    assert "pinned" not in scoped
    assert {f"{SLUG_PREFIX}pinned", f"{SLUG_PREFIX}plain", f"{SLUG_PREFIX}due"} == {
        item["slug"] for item in scoped["items"]
    }

    item = next(entry for entry in scoped["items"] if entry["slug"] == f"{SLUG_PREFIX}plain")
    expected_keys = {
        "id", "slug", "title", "summary", "coverImage", "category", "tags", "author",
        "publishedAt", "updatedAt", "readingMinutes", "views", "pinned", "contentLocale",
        "availableLocales",
    }
    assert expected_keys <= set(item)
    assert item["contentLocale"] == "zh-CN"
    assert item["availableLocales"] == ["zh-CN", "en-US"]
    assert item["tags"] == ["测试标签"]
    assert item["category"]["code"] == CATEGORY_CODE
    assert item["views"] == 3
    assert item["readingMinutes"] >= 1
    assert item["publishedAt"].endswith("Z")


async def test_list_pinned_only_on_first_page_without_filters(async_client, seeded):
    page2 = (await async_client.get(f"{BASE}?page=2&page_size=2")).json()
    assert "pinned" not in page2

    filtered = (await async_client.get(f"{BASE}?category={CATEGORY_CODE}&page_size=50")).json()
    assert "pinned" not in filtered
    assert filtered["total"] == 3  # 分类筛选时置顶不再单列


async def test_list_filters_and_sort(async_client, seeded):
    by_tag = (await async_client.get(f"{BASE}?tag={TAG_SLUG}&page_size=50")).json()
    assert {f"{SLUG_PREFIX}pinned", f"{SLUG_PREFIX}plain"} <= {
        item["slug"] for item in by_tag["items"]
    }

    by_q = (await async_client.get(f"{BASE}?q=定时到点")).json()
    assert by_q["total"] == 1
    assert by_q["items"][0]["slug"] == f"{SLUG_PREFIX}due"

    by_views = (await async_client.get(f"{BASE}?sort=views&category={CATEGORY_CODE}&page_size=50")).json()
    views = [item["views"] for item in by_views["items"]]
    assert views == sorted(views, reverse=True)
    assert any(item["slug"] == f"{SLUG_PREFIX}pinned" and item["views"] == 7 for item in by_views["items"])

    unknown_category = await async_client.get(f"{BASE}?category=no-such-category")
    assert unknown_category.status_code == 404
    assert unknown_category.json()["detail"]["error_code"] == "CATEGORY_NOT_FOUND"

    unknown_tag = await async_client.get(f"{BASE}?tag=no-such-tag")
    assert unknown_tag.status_code == 404
    assert unknown_tag.json()["detail"]["error_code"] == "TAG_NOT_FOUND"


@pytest.mark.parametrize("query", ["page_size=0", "page_size=51", "page=0"])
async def test_list_invalid_params_422(async_client, seeded, query):
    response = await async_client.get(f"{BASE}?{query}")
    assert response.status_code == 422


async def test_list_locale_only_shows_translated_articles(async_client, seeded):
    """英文列表只含已有英文译文的文章；无译文文章不在英文列表占位（详情仍回退中文）。"""
    en = (await async_client.get(f"{BASE}?locale=en-US&page_size=50")).json()
    assert en["items"], "英文列表至少应包含带译文的文章"
    assert all(item["contentLocale"] == "en-US" for item in en["items"])
    translated = next(item for item in en["items"] if item["slug"] == f"{SLUG_PREFIX}plain-en")
    assert translated["title"] == "Test News: Published"
    assert translated["availableLocales"] == ["zh-CN", "en-US"]

    # 无译文的文章（due）不得出现在英文列表
    assert all(item["slug"] != f"{SLUG_PREFIX}due" for item in en["items"])

    # 中文列表仍然包含它
    zh = (await async_client.get(f"{BASE}?locale=zh-CN&page_size=50")).json()
    assert any(item["slug"] == f"{SLUG_PREFIX}due" for item in zh["items"])


# ── P2 详情 ──────────────────────────────────────────────────────────────


async def test_detail_full_shape(async_client, seeded):
    response = await async_client.get(f"{BASE}/{SLUG_PREFIX}plain")
    assert response.status_code == 200
    body = response.json()
    assert set(body) >= {
        "id", "slug", "title", "summary", "body", "seo", "translations", "related",
        "category", "tags", "author", "publishedAt", "updatedAt", "readingMinutes",
        "views", "pinned", "contentLocale", "availableLocales",
    }
    assert body["body"].startswith("## 正文")
    assert set(body["seo"]) == {"title", "description", "keywords"}
    assert body["translations"] == {"en-US": {"slug": f"{SLUG_PREFIX}plain-en", "title": "Test News: Published"}}
    assert isinstance(body["related"], list)
    assert all(item["slug"] != f"{SLUG_PREFIX}plain" for item in body["related"])


async def test_detail_cover_and_og_image_fields(async_client, db_session, seeded):
    """封面与分享图字段：coverImageAlt 供读屏，ogImage 优先于封面用于社交卡片。"""
    news_service.clear_public_cache()
    body = (await async_client.get(f"{BASE}/{SLUG_PREFIX}plain")).json()
    assert "coverImage" in body
    assert "coverImageAlt" in body
    assert "ogImage" in body
    # 种子稿件未设置分享图 → 为空，前端回退到封面图
    assert body["ogImage"] is None

    # 写入分享图后，详情必须原样返回（前端据此覆盖 og:image）
    await db_session.execute(
        update(NewsArticle)
        .where(NewsArticle.slug == f"{SLUG_PREFIX}plain")
        .values(
            cover_image_url="/uploads/news/2026/12/cover.webp",
            cover_image_alt="封面说明",
            og_image_url="/uploads/news/2026/12/og.webp",
        )
    )
    await db_session.commit()
    news_service.clear_public_cache()

    updated = (await async_client.get(f"{BASE}/{SLUG_PREFIX}plain")).json()
    assert updated["coverImage"] == "/uploads/news/2026/12/cover.webp"
    assert updated["coverImageAlt"] == "封面说明"
    assert updated["ogImage"] == "/uploads/news/2026/12/og.webp"


async def test_detail_english_locale(async_client, seeded):
    body = (await async_client.get(f"{BASE}/{SLUG_PREFIX}plain-en?locale=en-US")).json()
    assert body["slug"] == f"{SLUG_PREFIX}plain-en"
    assert body["title"] == "Test News: Published"
    assert body["contentLocale"] == "en-US"
    assert body["body"].startswith("## Body")


async def test_detail_visibility_rules(async_client, seeded):
    assert (await async_client.get(f"{BASE}/{SLUG_PREFIX}draft")).status_code == 404
    future = await async_client.get(f"{BASE}/{SLUG_PREFIX}future")
    assert future.status_code == 404
    assert future.json()["detail"]["error_code"] == "ARTICLE_NOT_FOUND"

    due = await async_client.get(f"{BASE}/{SLUG_PREFIX}due")
    assert due.status_code == 200

    offline = await async_client.get(f"{BASE}/{SLUG_PREFIX}offline")
    assert offline.status_code == 410
    assert offline.json()["detail"]["error_code"] == "ARTICLE_OFFLINE"

    archived = await async_client.get(f"{BASE}/{SLUG_PREFIX}archived")
    assert archived.status_code == 200
    assert archived.json()["archived"] is True


# ── P3 分类 / P4 标签 ─────────────────────────────────────────────────────


async def test_categories_and_tags(async_client, db_session, seeded):
    news_service.clear_public_cache()  # 排除跨用例缓存干扰
    scoped = (await async_client.get(f"{BASE}?category={CATEGORY_CODE}&page_size=50")).json()
    categories = (await async_client.get(f"{BASE}/categories")).json()
    assert isinstance(categories, list)
    target = next(item for item in categories if item["code"] == CATEGORY_CODE)
    assert target["name"] == "测试分类"
    rows = (
        await db_session.execute(
            select(NewsArticle.slug, NewsArticle.status, NewsArticle.scheduled_at).where(
                NewsArticle.slug.like(f"{SLUG_PREFIX}%")
            )
        )
    ).all()
    assert target["count"] == 3, (categories, scoped, rows)
    assert target["count"] == scoped["total"]

    tags = (await async_client.get(f"{BASE}/tags")).json()
    assert isinstance(tags, list)
    target_tag = next(item for item in tags if item["slug"] == TAG_SLUG)
    assert target_tag["count"] == 2


# ── P5 sitemap / P8 RSS ───────────────────────────────────────────────────


@pytest.mark.parametrize("locale", ["en-US", "de-DE"])
async def test_categories_and_tags_localized_locale(async_client, seeded, locale):
    """回归：en/de 的分类/标签曾因「SQLAlchemy 子句布尔求值」直接 500。

    `localized_condition()` 对 en/de 返回表达式子句、对 zh-CN 返回 None；
    旧代码写 `([clause] if clause else [])`，SQLAlchemy 的 `__bool__` 会抛
    TypeError，于是 /en/news、/de/news 的分类/标签接口全部 500。
    """
    news_service.clear_public_cache()
    categories = await async_client.get(f"{BASE}/categories?locale={locale}")
    assert categories.status_code == 200, categories.text
    assert isinstance(categories.json(), list)

    tags = await async_client.get(f"{BASE}/tags?locale={locale}")
    assert tags.status_code == 200, tags.text
    assert isinstance(tags.json(), list)


async def test_sitemap_xml(async_client, seeded):
    response = await async_client.get(f"{BASE}/sitemap.xml")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("application/xml")
    xml = response.text
    assert xml.startswith("<?xml")
    assert "<urlset" in xml
    assert f"{SLUG_PREFIX}plain" in xml
    assert 'hreflang="en-US"' in xml
    assert 'hreflang="x-default"' in xml
    assert f"{SLUG_PREFIX}plain-en" in xml
    # 不可见状态绝不进 sitemap
    for hidden in ("draft", "future", "offline", "archived"):
        assert f"{SLUG_PREFIX}{hidden}" not in xml
    assert "/news/category/" in xml
    assert "<changefreq>weekly</changefreq>" in xml
    assert "<priority>0.7</priority>" in xml


async def test_rss_xml(async_client, seeded):
    response = await async_client.get(f"{BASE}/rss.xml")
    assert response.status_code == 200
    xml = response.text
    assert xml.startswith("<?xml")
    assert '<rss version="2.0"' in xml
    assert "<language>zh-cn</language>" in xml
    assert f"{SLUG_PREFIX}plain" in xml
    assert "<lastBuildDate>" in xml
    assert 'rel="self"' in xml
    assert f"{SLUG_PREFIX}draft" not in xml

    en = await async_client.get(f"{BASE}/rss.xml?locale=en-US")
    assert en.status_code == 200
    assert "<language>en-us</language>" in en.text


# ── P6 阅读上报 ───────────────────────────────────────────────────────────


async def test_view_report_no_csrf_204_and_dedupe(async_client, seeded):
    first = await async_client.post(f"{BASE}/{SLUG_PREFIX}plain/view")
    assert first.status_code == 204
    second = await async_client.post(f"{BASE}/{SLUG_PREFIX}plain/view")
    assert second.status_code == 204  # 1h/IP/slug 去重，仍幂等 204

    detail = (await async_client.get(f"{BASE}/{SLUG_PREFIX}plain")).json()
    assert detail["views"] == 4  # 种子 3 + 1（去重未重复计数）


async def test_view_report_visibility(async_client, seeded):
    draft = await async_client.post(f"{BASE}/{SLUG_PREFIX}draft/view")
    assert draft.status_code == 404
    offline = await async_client.post(f"{BASE}/{SLUG_PREFIX}offline/view")
    assert offline.status_code == 410


# ── P7 预览 ──────────────────────────────────────────────────────────────


async def test_preview_token_endpoint(async_client, seeded):
    token, _ = news_service.create_preview_token(seeded["draft"])
    response = await async_client.get(f"{BASE}/preview/{token}")
    assert response.status_code == 200
    body = response.json()
    assert body["preview"] is True
    assert body["noindex"] is True
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-robots-tag"] == "noindex, nofollow"

    invalid = await async_client.get(f"{BASE}/preview/not-a-token")
    assert invalid.status_code == 403
    assert invalid.json()["detail"]["error_code"] == "PREVIEW_TOKEN_INVALID"


# ── §5 缓存 ──────────────────────────────────────────────────────────────


async def test_cache_headers_and_etag_304(async_client, seeded):
    first = await async_client.get(f"{BASE}?page=1&page_size=5")
    assert first.headers["cache-control"] == "public, max-age=300, s-maxage=300"
    etag = first.headers["etag"]
    assert etag.startswith('W/"n')

    not_modified = await async_client.get(f"{BASE}?page=1&page_size=5", headers={"If-None-Match": etag})
    assert not_modified.status_code == 304

    detail = await async_client.get(f"{BASE}/{SLUG_PREFIX}plain")
    # 详情必须能被「下线」立刻影响：浏览器每次重验证（命中 ETag 仍 304），CDN 只缓存 60s
    assert detail.headers["cache-control"] == "public, max-age=0, s-maxage=60, must-revalidate"

    categories = await async_client.get(f"{BASE}/categories")
    assert categories.headers["cache-control"] == "public, max-age=1800, s-maxage=1800"

    xml = await async_client.get(f"{BASE}/sitemap.xml")
    assert xml.headers["cache-control"] == "public, max-age=300, s-maxage=300"

    preview_token, _ = news_service.create_preview_token(seeded["draft"])
    preview = await async_client.get(f"{BASE}/preview/{preview_token}")
    assert preview.headers["cache-control"] == "no-store"


# ── §6.3 全局限流放行（新增行为，需 lead 复核）──────────────────────────────


def test_public_read_exemption_predicate():
    from app.core.security.security_middleware import RateLimitMiddleware

    assert RateLimitMiddleware.is_public_read("GET", "/api/v1/public/news") is True
    assert RateLimitMiddleware.is_public_read("HEAD", "/api/v1/public/news/x") is True
    assert RateLimitMiddleware.is_public_read("GET", "/api/v1/public/peptide-catalog") is False
    assert RateLimitMiddleware.is_public_read("POST", "/api/v1/public/news/x/view") is False
    assert RateLimitMiddleware.is_public_read("GET", "/api/v1/formulas") is False


async def test_rate_limit_middleware_allows_public_read_but_still_limits_others():
    """最小 FastAPI app 验证：公开 GET 放行、其他路径第 3 次 429。"""
    from fastapi import FastAPI
    from httpx import ASGITransport, AsyncClient

    from app.core.security.security_middleware import RateLimitConfig, RateLimitMiddleware

    app = FastAPI()

    @app.get("/api/v1/public/news")
    async def _public_news():
        return {"ok": True}

    @app.get("/api/v1/formulas")
    async def _private_formulas():
        return {"ok": True}

    app.add_middleware(
        RateLimitMiddleware,
        config=RateLimitConfig(
            requests_per_minute=2, requests_per_hour=1000, requests_per_day=10000, endpoint_limits={}
        ),
    )

    transport = ASGITransport(app=app, client=("203.0.113.9", 4321))
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        public_statuses = [(await client.get("/api/v1/public/news")).status_code for _ in range(5)]
        assert public_statuses == [200] * 5

        private_statuses = [(await client.get("/api/v1/formulas")).status_code for _ in range(3)]
        assert private_statuses[:2] == [200, 200]
        assert private_statuses[2] == 429
