"""莱茵新闻管理端 API 测试（A1–A32 / §4 权限矩阵 / §2 状态机 / §6 安全）

覆盖：
- 权限矩阵：EDITOR 写稿、REVIEWER 审核+发布、ADMIN 兜底；越权 403
- 状态流转：draft → pending_review → published / scheduled → published
- 乐观锁 409 EDIT_CONFLICT、发布内容锁 409 CONTENT_LOCKED_WHILE_PUBLISHED
- 下线后公开详情 410、修订列表/恢复、预览 token
- 图片上传：非图片 415、PNG 二次编码为 WebP
- 译文 CRUD + 独立发布对公开 en 列表的可见性（A29–A31）
- 分类 / 标签 CRUD（A17–A24）、批量排序（A15）与统计（A32）
- 修订恢复正文（A27，恢复为新版本）
"""
from __future__ import annotations

import io
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from uuid import uuid4

import pytest
from PIL import Image
from sqlalchemy import delete, select

from app.models.enums import NewsStatus, UserRole
from app.models.news import NewsArticle, NewsArticleTranslation

BASE = "/api/v1/admin/news"
PUBLIC = "/api/v1/public/news"
SLUG_PREFIX = "test-news-admin-"


async def _cleanup(session) -> None:
    """删除本文件产生的全部测试数据（slug 前缀 + 标题前缀双保险）。

    标题前缀很重要：``slug`` 由后端从标题自动生成，只有 ASCII 标题才能保证
    slug 落在 ``SLUG_PREFIX`` 下，因此标题统一以 ``test-news-admin`` 开头。
    """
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

    category = NewsCategory(code=f"{SLUG_PREFIX}cat", name="测试分类", sort_order=90)
    tag = NewsTag(name="测试标签", slug=f"{SLUG_PREFIX}tag")
    db_session.add_all([category, tag])
    await db_session.flush()
    # 账号名带 `_it` 后缀：避免覆盖开发库里的演示账号（news_editor / news_reviewer）
    # 的密码与邮箱——pytest 与开发库共用同一个数据库。
    editor = await create_user("news_editor_it", role=UserRole.EDITOR)
    reviewer = await create_user("news_reviewer_it", role=UserRole.REVIEWER)
    admin = await create_user("news_admin_it", role=UserRole.ADMIN)
    await db_session.commit()
    payload = {
        "editor": _actor(int(editor.id), "news_editor_it", UserRole.EDITOR),
        "reviewer": _actor(int(reviewer.id), "news_reviewer_it", UserRole.REVIEWER),
        "admin": _actor(int(admin.id), "news_admin_it", UserRole.ADMIN),
        "category_id": int(category.id),
        "tag_id": int(tag.id),
    }
    # teardown：开发库与测试库是同一个，测试结束后必须清干净，否则后台列表被污染
    yield payload
    await _cleanup(db_session)


async def _create(async_client, actors, title="test-news-admin 稿件", **extra):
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
    article = await _create(async_client, actors, title="test-news-admin ADMIN 直发")
    response = await async_client.post(
        f"{BASE}/{article['id']}/publish", headers=_csrf(async_client)
    )
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "published"


# ── 状态流转 ─────────────────────────────────────────────────────────────


async def test_submit_review_publish_flow_and_public_visibility(async_client, actors):
    _as(async_client, actors["editor"])
    article = await _create(async_client, actors, title="test-news-admin 全流程稿件")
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
    assert public.json()["title"] == "test-news-admin 全流程稿件"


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
    article = await _create(async_client, actors, title="test-news-admin 下线测试")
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


async def test_update_with_returned_updated_at_succeeds(async_client, actors):
    """回归：把 GET 详情里拿到的 ``updated_at`` 原样回传必须成功（200）。

    线格式 ``iso_utc`` 只到秒，DB 的 TIMESTAMPTZ 带微秒；曾按微秒比较，
    导致编辑器每次自动保存都 409 EDIT_CONFLICT（乐观锁永久锁死）。
    """
    _as(async_client, actors["editor"])
    article = await _create(async_client, actors)
    detail = await async_client.get(f"{BASE}/{article['id']}")
    assert detail.status_code == 200, detail.text
    base = detail.json()["updated_at"]

    saved = await async_client.put(
        f"{BASE}/{article['id']}",
        json={"summary": "改后的摘要", "base_updated_at": base},
        headers=_csrf(async_client),
    )
    assert saved.status_code == 200, saved.text
    assert saved.json()["summary"] == "改后的摘要"

    # 第二次保存：用上一次保存返回的 updated_at，同样必须成功
    again = await async_client.put(
        f"{BASE}/{article['id']}",
        json={"summary": "再改一次", "base_updated_at": saved.json()["updated_at"]},
        headers=_csrf(async_client),
    )
    assert again.status_code == 200, again.text
    assert again.json()["summary"] == "再改一次"


async def test_unpublish_accepts_empty_body(async_client, actors):
    """回归：下线/归档接口曾把 body 声明为必填，POST 空体返回 422 body: Field required。

    前端 axios 总会带 `{}`，但任何直接调用方（脚本 / 其它服务）都会踩到。
    """
    _as(async_client, actors["admin"])
    article = await _create(async_client, actors)
    await async_client.post(f"{BASE}/{article['id']}/publish", headers=_csrf(async_client))

    response = await async_client.post(
        f"{BASE}/{article['id']}/unpublish", headers=_csrf(async_client)
    )
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "offline"

    archived = await async_client.post(
        f"{BASE}/{article['id']}/archive", headers=_csrf(async_client)
    )
    assert archived.status_code == 200, archived.text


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


# ── 译文 / 分类标签 / 排序统计 / 修订恢复（A15/A17–A24/A27/A29–A32）─────


async def test_translations_crud_and_public_visibility(async_client, actors, db_session):
    """A29–A31：译文列表 / upsert / 独立发布 / 删除，并验证公开 en 列表可见性。

    公开 en 列表只包含「文章已发布 + 译文 is_published」的稿件
    （``news_service.localized_condition``），因此未发布译文不应出现。
    """
    suffix = uuid4().hex[:8]
    _as(async_client, actors["admin"])
    article = await _create(
        async_client,
        actors,
        title=f"test-news-admin translations {suffix}",
        content_markdown="## 中文正文\n\n译文可见性测试。",
    )
    published = await async_client.post(
        f"{BASE}/{article['id']}/publish", headers=_csrf(async_client)
    )
    assert published.status_code == 200, published.text

    initial = await async_client.get(f"{BASE}/{article['id']}/translations")
    assert initial.status_code == 200, initial.text
    assert initial.json()["items"] == []

    en_slug = f"{SLUG_PREFIX}en-{suffix}"
    upserted = await async_client.put(
        f"{BASE}/{article['id']}/translations/en",
        json={
            "slug": en_slug,
            "title": "EN title",
            "content_markdown": "## EN\n\nbody",
        },
        headers=_csrf(async_client),
    )
    assert upserted.status_code == 200, upserted.text
    body = upserted.json()
    assert body["locale"] == "en"
    assert body["slug"] == en_slug
    assert body["is_published"] is False

    listed = await async_client.get(f"{BASE}/{article['id']}/translations")
    assert listed.status_code == 200, listed.text
    items = listed.json()["items"]
    assert [item["locale"] for item in items] == ["en"]
    assert items[0]["content_markdown"] == "## EN\n\nbody"
    assert items[0]["is_published"] is False

    # 未发布译文：公开 en 列表不包含该稿
    before = await async_client.get(f"{PUBLIC}?locale=en-US&page_size=50")
    assert before.status_code == 200, before.text
    assert article["id"] not in {item["id"] for item in before.json()["items"]}

    # 译文独立发布后：公开 en 列表出现，且标题/slug 取译文
    tr_publish = await async_client.post(
        f"{BASE}/{article['id']}/translations/en/publish", headers=_csrf(async_client)
    )
    assert tr_publish.status_code == 200, tr_publish.text
    assert tr_publish.json()["is_published"] is True

    after = await async_client.get(f"{PUBLIC}?locale=en-US&page_size=50")
    assert after.status_code == 200, after.text
    matches = [item for item in after.json()["items"] if item["id"] == article["id"]]
    assert len(matches) == 1, after.text
    assert matches[0]["slug"] == en_slug
    assert matches[0]["title"] == "EN title"

    # 删除译文后：公开 en 列表不再包含
    deleted = await async_client.delete(
        f"{BASE}/{article['id']}/translations/en", headers=_csrf(async_client)
    )
    assert deleted.status_code == 204, deleted.text

    gone = await async_client.get(f"{PUBLIC}?locale=en-US&page_size=50")
    assert gone.status_code == 200, gone.text
    assert article["id"] not in {item["id"] for item in gone.json()["items"]}
    final = await async_client.get(f"{BASE}/{article['id']}/translations")
    assert final.status_code == 200, final.text
    assert final.json()["items"] == []

    await _cleanup(db_session)


async def test_categories_and_tags_crud(async_client, actors, db_session):
    """A17–A24：分类 / 标签的创建、改名、列表可见与删除（唯一字段带随机后缀）。"""
    suffix = uuid4().hex[:8]
    _as(async_client, actors["admin"])

    category_code = f"{SLUG_PREFIX}cat-{suffix}"
    created = await async_client.post(
        f"{BASE}/categories",
        json={"code": category_code, "name": "测试分类X"},
        headers=_csrf(async_client),
    )
    assert created.status_code == 201, created.text
    category_id = created.json()["id"]
    assert created.json()["code"] == category_code

    renamed = await async_client.put(
        f"{BASE}/categories/{category_id}",
        json={"name": "测试分类X改名"},
        headers=_csrf(async_client),
    )
    assert renamed.status_code == 200, renamed.text
    assert renamed.json()["name"] == "测试分类X改名"

    categories = await async_client.get(f"{BASE}/categories")
    assert categories.status_code == 200, categories.text
    row = next(
        (item for item in categories.json()["items"] if item["id"] == category_id), None
    )
    assert row is not None and row["name"] == "测试分类X改名"

    removed = await async_client.delete(
        f"{BASE}/categories/{category_id}", headers=_csrf(async_client)
    )
    assert removed.status_code == 204, removed.text
    categories_after = await async_client.get(f"{BASE}/categories")
    assert categories_after.status_code == 200, categories_after.text
    assert category_id not in {item["id"] for item in categories_after.json()["items"]}

    tag_slug = f"{SLUG_PREFIX}tag-{suffix}"
    tag_created = await async_client.post(
        f"{BASE}/tags",
        json={"name": f"测试标签X-{suffix}", "slug": tag_slug},
        headers=_csrf(async_client),
    )
    assert tag_created.status_code == 201, tag_created.text
    tag_id = tag_created.json()["id"]
    assert tag_created.json()["slug"] == tag_slug

    new_tag_name = f"测试标签X改名-{suffix}"
    tag_renamed = await async_client.put(
        f"{BASE}/tags/{tag_id}",
        json={"name": new_tag_name},
        headers=_csrf(async_client),
    )
    assert tag_renamed.status_code == 200, tag_renamed.text
    assert tag_renamed.json()["name"] == new_tag_name

    tag_removed = await async_client.delete(
        f"{BASE}/tags/{tag_id}", headers=_csrf(async_client)
    )
    assert tag_removed.status_code == 204, tag_removed.text

    await _cleanup(db_session)


async def test_reorder_and_stats(async_client, actors, db_session):
    """A15 批量排序持久化 + A32 概览统计结构。

    注：A1 管理端列表按规格只支持 ``sort=updated_at_desc|created_at_desc``
    （``docs/news/03-backend.md`` A1 行），并不按 pin_weight 排序；因此这里
    通过列表回读 ``pin_weight`` 验证 reorder 已落库（公开置顶排序另见 A14）。
    """
    suffix = uuid4().hex[:8]
    _as(async_client, actors["editor"])
    first = await _create(async_client, actors, title=f"test-news-admin reorder a {suffix}")
    second = await _create(async_client, actors, title=f"test-news-admin reorder b {suffix}")

    reordered = await async_client.post(
        f"{BASE}/reorder",
        json={
            "items": [
                {"id": first["id"], "pin_weight": 100},
                {"id": second["id"], "pin_weight": 50},
            ]
        },
        headers=_csrf(async_client),
    )
    assert reordered.status_code == 200, reordered.text
    assert reordered.json()["updated"] == 2

    listing = await async_client.get(f"{BASE}?sort=created_at_desc&page_size=50")
    assert listing.status_code == 200, listing.text
    weights = {item["id"]: item["pin_weight"] for item in listing.json()["items"]}
    assert weights.get(first["id"]) == 100
    assert weights.get(second["id"]) == 50

    stats = await async_client.get(f"{BASE}/stats")
    assert stats.status_code == 200, stats.text
    payload = stats.json()
    assert isinstance(payload["counts"], dict)
    assert set(payload["counts"]) >= {
        "draft",
        "pending_review",
        "scheduled",
        "published",
        "offline",
        "archived",
    }
    assert all(isinstance(value, int) for value in payload["counts"].values())
    assert isinstance(payload["total_views"], int)

    await _cleanup(db_session)


async def test_restore_revision_restores_content(async_client, actors, db_session):
    """A27 恢复修订：以「新版本」写回快照正文，文章回到 draft。

    修订快照只在 published/offline/scheduled/archived 编辑时生成
    （见 ``news_admin_service.update_article`` 的 revision 分支），所以流程是：
    发布（快照=正文A）→ 下线 → 改正文B（快照=正文B）→ 恢复正文A 的快照。
    """
    suffix = uuid4().hex[:8]
    content_a = "## 正文 A\n\n恢复目标正文。"
    content_b = "## 正文 B\n\n更新后的正文。"
    _as(async_client, actors["admin"])
    article = await _create(
        async_client,
        actors,
        title=f"test-news-admin revision {suffix}",
        content_markdown=content_a,
    )

    published = await async_client.post(
        f"{BASE}/{article['id']}/publish", headers=_csrf(async_client)
    )
    assert published.status_code == 200, published.text
    offline = await async_client.post(
        f"{BASE}/{article['id']}/unpublish",
        json={"reason": "修订恢复测试"},
        headers=_csrf(async_client),
    )
    assert offline.status_code == 200, offline.text

    updated = await async_client.put(
        f"{BASE}/{article['id']}",
        json={"content_markdown": content_b},
        headers=_csrf(async_client),
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["content_markdown"] == content_b

    revisions = await async_client.get(f"{BASE}/{article['id']}/revisions")
    assert revisions.status_code == 200, revisions.text
    assert revisions.json()["total"] >= 2

    target_id = None
    for item in revisions.json()["items"]:
        detail = await async_client.get(
            f"{BASE}/{article['id']}/revisions/{item['id']}"
        )
        assert detail.status_code == 200, detail.text
        if detail.json()["snapshot"].get("content_markdown") == content_a:
            target_id = item["id"]
            break
    assert target_id is not None, revisions.text

    restored = await async_client.post(
        f"{BASE}/{article['id']}/revisions/{target_id}/restore",
        json={"note": "恢复正文 A"},
        headers=_csrf(async_client),
    )
    assert restored.status_code == 200, restored.text
    assert restored.json()["status"] == "draft"

    detail = await async_client.get(f"{BASE}/{article['id']}")
    assert detail.status_code == 200, detail.text
    # 宽松断言：恢复后正文为快照 A，而非编辑后的 B
    assert detail.json()["content_markdown"] == content_a
    assert detail.json()["content_markdown"] != content_b
    assert detail.json()["status"] == "draft"

    await _cleanup(db_session)
