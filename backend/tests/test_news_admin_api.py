"""莱茵新闻管理端 API 测试（A1–A32 / §4 权限矩阵 / §2 状态机 / §6 安全）

覆盖：
- 权限矩阵：EDITOR 写稿、REVIEWER 审核+发布、ADMIN 兜底；越权 403
- 状态流转：draft → pending_review → published / scheduled → published
- 乐观锁 409 EDIT_CONFLICT、发布内容锁 409 CONTENT_LOCKED_WHILE_PUBLISHED
- 下线后公开详情 410、修订列表/恢复、预览 token
- 图片上传：非图片 415、PNG 二次编码为 WebP
"""
from __future__ import annotations

import io
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from PIL import Image
from sqlalchemy import delete, select

from app.models.enums import NewsStatus, UserRole
from app.models.news import NewsArticle, NewsArticleTranslation

BASE = "/api/v1/admin/news"
PUBLIC = "/api/v1/public/news"
SLUG_PREFIX = "test-news-admin-"


async def _cleanup(session) -> None:
    await session.execute(delete(NewsArticle).where(NewsArticle.slug.like(f"{SLUG_PREFIX}%")))
    await session.execute(
        delete(NewsArticleTranslation).where(
            NewsArticleTranslation.slug.like(f"{SLUG_PREFIX}%")
        )
    )
    from app.models.news import NewsCategory, NewsTag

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

    category = NewsCategory(code=f"{SLUG_PREFIX}cat", name="测试分类", sort_order=90)
    tag = NewsTag(name="测试标签", slug=f"{SLUG_PREFIX}tag")
    db_session.add_all([category, tag])
    await db_session.flush()
    editor = await create_user("news_editor", role=UserRole.EDITOR)
    reviewer = await create_user("news_reviewer", role=UserRole.REVIEWER)
    admin = await create_user("news_admin_user", role=UserRole.ADMIN)
    await db_session.commit()
    return {
        "editor": _actor(int(editor.id), "news_editor", UserRole.EDITOR),
        "reviewer": _actor(int(reviewer.id), "news_reviewer", UserRole.REVIEWER),
        "admin": _actor(int(admin.id), "news_admin_user", UserRole.ADMIN),
        "category_id": int(category.id),
        "tag_id": int(tag.id),
    }


async def _create(async_client, actors, title="测试管理端稿件", **extra):
    body = {
        "title": title,
        "summary": "摘要",
        "content_markdown": "## 正文\n\n管理端测试正文。",
        "category_id": actors["category_id"],
        "tag_ids": [actors["tag_id"]],
        **extra,
    }
    response = await async_client.post(BASE, json=body, headers=_csrf(async_client))
    assert response.status_code == 201, response.text
    return response.json()


# ── 权限矩阵 ─────────────────────────────────────────────────────────────


async def test_editor_can_create_but_cannot_publish(async_client, actors):
    _as(async_client, actors["editor"])
    article = await _create(async_client, actors)
    assert article["status"] == "draft"
    assert article["author_id"] == actors["editor"].id

    response = await async_client.post(
        f"{BASE}/{article['id']}/publish", headers=_csrf(async_client)
    )
    assert response.status_code == 403, response.text


async def test_reviewer_cannot_create(async_client, actors):
    _as(async_client, actors["reviewer"])
    response = await async_client.post(
        BASE, json={"title": "审核员不该能建稿"}, headers=_csrf(async_client)
    )
    assert response.status_code == 403, response.text


async def test_admin_can_direct_publish(async_client, actors):
    _as(async_client, actors["admin"])
    article = await _create(async_client, actors, title="ADMIN 直发")
    response = await async_client.post(
        f"{BASE}/{article['id']}/publish", headers=_csrf(async_client)
    )
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "published"


# ── 状态流转 ─────────────────────────────────────────────────────────────


async def test_submit_review_publish_flow_and_public_visibility(async_client, actors):
    _as(async_client, actors["editor"])
    article = await _create(async_client, actors, title="全流程稿件")
    submitted = await async_client.post(
        f"{BASE}/{article['id']}/submit", headers=_csrf(async_client)
    )
    assert submitted.status_code == 200, submitted.text
    assert submitted.json()["status"] == "pending_review"

    _as(async_client, actors["reviewer"])
    reviewed = await async_client.post(
        f"{BASE}/{article['id']}/review",
        json={"decision": "approve", "publish_now": True, "notes": "ok"},
        headers=_csrf(async_client),
    )
    assert reviewed.status_code == 200, reviewed.text
    detail = reviewed.json()
    assert detail["status"] == "published"
    assert detail["published_at"] is not None

    public = await async_client.get(f"{PUBLIC}/{detail['slug']}")
    assert public.status_code == 200, public.text
    assert public.json()["title"] == "全流程稿件"


async def test_reject_returns_to_draft(async_client, actors):
    _as(async_client, actors["editor"])
    article = await _create(async_client, actors)
    await async_client.post(f"{BASE}/{article['id']}/submit", headers=_csrf(async_client))

    _as(async_client, actors["reviewer"])
    rejected = await async_client.post(
        f"{BASE}/{article['id']}/review",
        json={"decision": "reject", "notes": "需要补充来源"},
        headers=_csrf(async_client),
    )
    assert rejected.status_code == 200, rejected.text
    assert rejected.json()["status"] == "draft"
    assert rejected.json()["review_notes"] == "需要补充来源"


async def test_schedule_and_due_sweep(async_client, actors, db_session):
    _as(async_client, actors["editor"])
    article = await _create(async_client, actors)
    await async_client.post(f"{BASE}/{article['id']}/submit", headers=_csrf(async_client))

    _as(async_client, actors["reviewer"])
    future = (datetime.now(timezone.utc) + timedelta(minutes=5)).isoformat()
    scheduled = await async_client.post(
        f"{BASE}/{article['id']}/schedule",
        json={"publish_at": future},
        headers=_csrf(async_client),
    )
    assert scheduled.status_code == 200, scheduled.text
    assert scheduled.json()["status"] == "scheduled"

    # 把定时时间改到过去，验证扫尾任务幂等发布
    row = (
        await db_session.execute(select(NewsArticle).where(NewsArticle.id == article["id"]))
    ).scalar_one()
    row.scheduled_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    await db_session.commit()

    from app.services import news_service

    published = await news_service.publish_due_articles(db_session)
    assert published >= 1
    await db_session.refresh(row)
    assert row.status == NewsStatus.PUBLISHED.value


async def test_unpublish_makes_public_detail_410(async_client, actors):
    _as(async_client, actors["admin"])
    article = await _create(async_client, actors, title="下线测试")
    await async_client.post(f"{BASE}/{article['id']}/publish", headers=_csrf(async_client))

    down = await async_client.post(
        f"{BASE}/{article['id']}/unpublish",
        json={"reason": "撤回"},
        headers=_csrf(async_client),
    )
    assert down.status_code == 200, down.text
    assert down.json()["status"] == "offline"

    public = await async_client.get(f"{PUBLIC}/{article['slug']}")
    assert public.status_code == 410, public.text


# ── 乐观锁 / 内容锁 ──────────────────────────────────────────────────────


async def test_optimistic_lock_conflict(async_client, actors):
    _as(async_client, actors["editor"])
    article = await _create(async_client, actors)
    stale = "2020-01-01T00:00:00+00:00"
    response = await async_client.put(
        f"{BASE}/{article['id']}",
        json={"title": "被覆盖的标题", "base_updated_at": stale},
        headers=_csrf(async_client),
    )
    assert response.status_code == 409, response.text
    assert response.json()["detail"]["error_code"] == "EDIT_CONFLICT"


async def test_published_content_locked_but_pin_allowed(async_client, actors):
    _as(async_client, actors["admin"])
    article = await _create(async_client, actors)
    await async_client.post(f"{BASE}/{article['id']}/publish", headers=_csrf(async_client))

    locked = await async_client.put(
        f"{BASE}/{article['id']}",
        json={"content_markdown": "改正文"},
        headers=_csrf(async_client),
    )
    assert locked.status_code == 409, locked.text
    assert locked.json()["detail"]["error_code"] == "CONTENT_LOCKED_WHILE_PUBLISHED"

    pinned = await async_client.post(
        f"{BASE}/{article['id']}/pin",
        json={"pinned": True, "pin_weight": 5},
        headers=_csrf(async_client),
    )
    assert pinned.status_code == 200, pinned.text
    assert pinned.json()["is_pinned"] is True


# ── 修订 / 预览 / 统计 ───────────────────────────────────────────────────


async def test_revisions_and_preview_token(async_client, actors):
    _as(async_client, actors["admin"])
    article = await _create(async_client, actors)
    await async_client.post(f"{BASE}/{article['id']}/publish", headers=_csrf(async_client))

    revisions = await async_client.get(f"{BASE}/{article['id']}/revisions")
    assert revisions.status_code == 200, revisions.text
    assert revisions.json()["total"] >= 1

    token = await async_client.post(
        f"{BASE}/{article['id']}/preview-token", headers=_csrf(async_client)
    )
    assert token.status_code == 200, token.text
    preview = await async_client.get(f"{PUBLIC}/preview/{token.json()['token']}")
    assert preview.status_code == 200, preview.text
    assert preview.json()["title"] == article["title"]

    stats = await async_client.get(f"{BASE}/stats")
    assert stats.status_code == 200
    assert "counts" in stats.json()


async def test_autosave_partial_update(async_client, actors):
    _as(async_client, actors["editor"])
    article = await _create(async_client, actors)
    response = await async_client.put(
        f"{BASE}/{article['id']}?autosave=1",
        json={"content_markdown": "自动保存的正文"},
        headers=_csrf(async_client),
    )
    assert response.status_code == 200, response.text
    assert response.json()["content_markdown"] == "自动保存的正文"
    assert response.json()["title"] == article["title"]


# ── 上传安全 ─────────────────────────────────────────────────────────────


def _png_bytes() -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (32, 24), (10, 120, 200)).save(buffer, format="PNG")
    return buffer.getvalue()


async def test_upload_rejects_non_image(async_client, actors):
    _as(async_client, actors["editor"])
    response = await async_client.post(
        f"{BASE}/uploads",
        files={"file": ("evil.png", b"not-an-image", "image/png")},
        headers=_csrf(async_client),
    )
    assert response.status_code == 415, response.text
    assert response.json()["detail"]["error_code"] == "UNSUPPORTED_IMAGE_TYPE"


async def test_upload_png_is_reencoded_to_webp(async_client, actors):
    _as(async_client, actors["editor"])
    response = await async_client.post(
        f"{BASE}/uploads",
        files={"file": ("cover.png", _png_bytes(), "image/png")},
        headers=_csrf(async_client),
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["url"].startswith("/uploads/news/")
    assert body["url"].endswith(".webp")
    assert body["mime"] == "image/webp"
    assert body["width"] == 32 and body["height"] == 24
