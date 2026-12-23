"""莱茵新闻 v1.3：自动机器翻译（A33）+ 人工校订（A34）+ 发布闸门

覆盖：
1. 机翻生成 → 状态 ``pending_review`` → 发布 409 ``TRANSLATION_NEEDS_REVIEW``；
2. 编辑器无 ``news:review`` → 校订 403；审核人校订 → ``reviewed`` → 发布成功；
3. 已发布译文禁止机翻覆盖（409 ``TRANSLATION_PUBLISHED``）；
4. 已校订译文默认拒绝覆盖（409 ``MT_OVERWRITE_FORBIDDEN``），``overwrite=true`` 时回到待审；
5. 人工撰写译文不需要校订（409 ``NOT_MACHINE_TRANSLATED``）；
6. 上游异常：未配置模型 503、非 JSON 422、丢链接 422；
7. 保真：源文没有的字段（关键词/要点/FAQ/引用/实体）即使模型编造也不落库；
8. 公开详情返回 ``machineTranslated``，中文 canonical 不返回。

LLM 全程打桩（``monkeypatch`` 替换 ``news_mt_service.llm_service``），不触网、不花钱。
"""

from __future__ import annotations

import json
from types import SimpleNamespace
from uuid import uuid4

import pytest
from sqlalchemy import delete

from app.models.enums import UserRole
from app.models.news import NewsArticle, NewsArticleTranslation
from app.services import news_mt_service
from app.utils.news_safety import is_valid_slug
from tests.test_news_admin_api import BASE, PUBLIC, _actor, _as, _create, _csrf

SLUG_PREFIX = "test-news-mt-"


async def _cleanup_mt(session) -> None:
    """只清本文件产生的数据（slug / 分类 code / 标签 slug 都带自己的前缀）。"""
    from app.models.news import NewsCategory, NewsTag

    await session.execute(delete(NewsArticle).where(NewsArticle.slug.like(f"{SLUG_PREFIX}%")))
    await session.execute(
        delete(NewsArticleTranslation).where(
            NewsArticleTranslation.slug.like(f"{SLUG_PREFIX}%")
        )
    )
    await session.execute(delete(NewsCategory).where(NewsCategory.code.like(f"{SLUG_PREFIX}%")))
    await session.execute(delete(NewsTag).where(NewsTag.slug.like(f"{SLUG_PREFIX}%")))
    await session.commit()


@pytest.fixture(autouse=True)
async def _clean_articles(db_session):
    await _cleanup_mt(db_session)
    yield
    await _cleanup_mt(db_session)


@pytest.fixture
async def actors(db_session, create_user):
    """本文件自带一份 actors（不依赖兄弟测试模块的 fixture 注册）。

    账号名带 ``_it`` 后缀，避免覆盖开发库里的演示账号（pytest 与开发库同库）。
    """
    from app.models.news import NewsCategory, NewsTag

    category = NewsCategory(code=f"{SLUG_PREFIX}cat", name="测试分类", sort_order=90)
    tag = NewsTag(name="测试标签", slug=f"{SLUG_PREFIX}tag")
    db_session.add_all([category, tag])
    await db_session.flush()
    editor = await create_user("news_editor_it", role=UserRole.EDITOR)
    reviewer = await create_user("news_reviewer_it", role=UserRole.REVIEWER)
    admin = await create_user("news_admin_it", role=UserRole.ADMIN)
    await db_session.commit()
    yield {
        "editor": _actor(int(editor.id), "news_editor_it", UserRole.EDITOR),
        "reviewer": _actor(int(reviewer.id), "news_reviewer_it", UserRole.REVIEWER),
        "admin": _actor(int(admin.id), "news_admin_it", UserRole.ADMIN),
        "category_id": int(category.id),
        "tag_id": int(tag.id),
    }
    await _cleanup_mt(db_session)


class FakeLLM:
    """最小 LLM 打桩：只实现 ``is_available`` / ``config`` / ``chat``。"""

    def __init__(self, content: str, *, available: bool = True) -> None:
        self._content = content
        self.is_available = available
        # 与真实配置同形：错误文案里的服务商主机名就是从 base_url 取的
        self.config = SimpleNamespace(
            provider="openai",
            model="agnes-3.0-flash",
            base_url="https://apihub.agnes-ai.com/v1",
        )
        self.calls: list[list[object]] = []

    async def chat(self, messages, **_kwargs):
        self.calls.append(messages)
        return SimpleNamespace(
            content=self._content,
            provider=self.config.provider,
            model=self.config.model,
            finish_reason="stop",
            usage={},
        )


def _payload(**overrides) -> str:
    """模型「应当」返回的 JSON（可覆盖单字段）。"""
    data = {
        "title": "Rhein Whitepaper (machine)",
        "subtitle": "Machine subtitle",
        "summary": "Machine summary",
        "content_markdown": "## Machine body\n\nTranslated by the fake model.",
        "seo_title": "Machine SEO title",
        "seo_description": "Machine SEO description",
        "seo_keywords": ["peptide"],
        "geo_answer": "Machine answer",
        "geo_takeaways": ["takeaway one"],
        "geo_faq": [{"question": "Q?", "answer": "A."}],
        "geo_citations": [{"title": "Source", "url": "https://example.com/src"}],
        "geo_entities": ["entity"],
        "geo_target_queries": ["query"],
    }
    data.update(overrides)
    return json.dumps(data, ensure_ascii=False)


def _use_llm(monkeypatch, fake: FakeLLM) -> FakeLLM:
    monkeypatch.setattr(news_mt_service, "llm_service", fake)
    return fake


async def _published_article(async_client, actors, *, content_markdown="## 中文正文\n\n机翻测试。"):
    suffix = uuid4().hex[:8]
    article = await _create(
        async_client,
        actors,
        title=f"test-news-mt {suffix}",
        content_markdown=content_markdown,
    )
    published = await async_client.post(
        f"{BASE}/{article['id']}/publish", headers=_csrf(async_client)
    )
    assert published.status_code == 200, published.text
    return article


# ── 主链路：机翻 → 待审 → 校订 → 发布 ────────────────────────────────────


async def test_machine_translate_then_review_then_publish(
    async_client, actors, monkeypatch
):
    _as(async_client, actors["admin"])
    article = await _published_article(async_client, actors)
    fake = _use_llm(monkeypatch, FakeLLM(_payload()))

    # 1) 机翻生成草稿：状态待审、留痕 provider/model、正文来自模型
    created = await async_client.post(
        f"{BASE}/{article['id']}/translations/en/machine-translate",
        json={"overwrite": False},
        headers=_csrf(async_client),
    )
    assert created.status_code == 200, created.text
    body = created.json()
    translation = body["translation"]
    assert translation["mt_status"] == "pending_review"
    assert translation["mt_provider"] == "openai"
    assert translation["mt_model"] == "agnes-3.0-flash"
    assert translation["mt_generated_at"] is not None
    assert translation["mt_reviewed_at"] is None
    assert translation["is_published"] is False
    assert translation["title"] == "Rhein Whitepaper (machine)"
    assert translation["content_markdown"].startswith("## Machine body")
    assert translation["slug"].startswith(SLUG_PREFIX)
    assert body["meta"]["elapsed_ms"] >= 0
    assert fake.calls, "LLM 应被调用"

    # 2) 未校订 → 发布被拒
    blocked = await async_client.post(
        f"{BASE}/{article['id']}/translations/en/publish", headers=_csrf(async_client)
    )
    assert blocked.status_code == 409, blocked.text
    assert blocked.json()["detail"]["error_code"] == "TRANSLATION_NEEDS_REVIEW"

    # 3) 编辑器没有审核权限
    _as(async_client, actors["editor"])
    denied = await async_client.post(
        f"{BASE}/{article['id']}/translations/en/review",
        json={"notes": "编辑器不该能校订"},
        headers=_csrf(async_client),
    )
    assert denied.status_code == 403, denied.text

    # 4) 审核人校订 → 已校订
    _as(async_client, actors["reviewer"])
    reviewed = await async_client.post(
        f"{BASE}/{article['id']}/translations/en/review",
        json={"notes": "已通读校订"},
        headers=_csrf(async_client),
    )
    assert reviewed.status_code == 200, reviewed.text
    reviewed_body = reviewed.json()
    assert reviewed_body["mt_status"] == "reviewed"
    assert reviewed_body["mt_reviewed_at"] is not None
    assert reviewed_body["mt_reviewed_by"] == actors["reviewer"].id

    # 5) 校订后可发布
    published_tr = await async_client.post(
        f"{BASE}/{article['id']}/translations/en/publish", headers=_csrf(async_client)
    )
    assert published_tr.status_code == 200, published_tr.text
    assert published_tr.json()["is_published"] is True

    # 6) 公开详情披露机器翻译
    detail = await async_client.get(
        f"{PUBLIC}/{published_tr.json()['slug']}", params={"locale": "en-US"}
    )
    assert detail.status_code == 200, detail.text
    disclosure = detail.json()["machineTranslated"]
    assert disclosure is not None
    assert disclosure["generatedAt"] is not None
    assert disclosure["reviewedAt"] is not None

    # 中文 canonical 不披露
    canonical = await async_client.get(f"{PUBLIC}/{article['slug']}", params={"locale": "zh-CN"})
    assert canonical.status_code == 200, canonical.text
    assert canonical.json()["machineTranslated"] is None


async def test_review_is_idempotent_and_rejects_human_translation(
    async_client, actors, monkeypatch
):
    _as(async_client, actors["admin"])
    article = await _published_article(async_client, actors)
    _use_llm(monkeypatch, FakeLLM(_payload()))

    await async_client.post(
        f"{BASE}/{article['id']}/translations/en/machine-translate",
        json={"overwrite": False},
        headers=_csrf(async_client),
    )
    first = await async_client.post(
        f"{BASE}/{article['id']}/translations/en/review", headers=_csrf(async_client)
    )
    assert first.status_code == 200, first.text
    again = await async_client.post(
        f"{BASE}/{article['id']}/translations/en/review", headers=_csrf(async_client)
    )
    assert again.status_code == 200, again.text
    # 重复确认不覆盖首次校订时间（保留首次责任人）
    assert again.json()["mt_reviewed_at"] == first.json()["mt_reviewed_at"]

    # 人工撰写的译文（无 mt_generated_at）不需要校订
    human = await async_client.put(
        f"{BASE}/{article['id']}/translations/de",
        json={"slug": f"{SLUG_PREFIX}de-{uuid4().hex[:8]}", "title": "DE", "content_markdown": "## DE"},
        headers=_csrf(async_client),
    )
    assert human.status_code == 200, human.text
    assert human.json()["mt_status"] is None
    rejected = await async_client.post(
        f"{BASE}/{article['id']}/translations/de/review", headers=_csrf(async_client)
    )
    assert rejected.status_code == 409, rejected.text
    assert rejected.json()["detail"]["error_code"] == "NOT_MACHINE_TRANSLATED"


# ── 覆盖闸门 ─────────────────────────────────────────────────────────────


async def test_machine_translate_refuses_published_and_reviewed(
    async_client, actors, monkeypatch
):
    _as(async_client, actors["admin"])
    article = await _published_article(async_client, actors)
    _use_llm(monkeypatch, FakeLLM(_payload()))

    await async_client.post(
        f"{BASE}/{article['id']}/translations/en/machine-translate",
        json={"overwrite": False},
        headers=_csrf(async_client),
    )
    await async_client.post(
        f"{BASE}/{article['id']}/translations/en/review", headers=_csrf(async_client)
    )

    # 已校订：默认拒绝覆盖
    refused = await async_client.post(
        f"{BASE}/{article['id']}/translations/en/machine-translate",
        json={"overwrite": False},
        headers=_csrf(async_client),
    )
    assert refused.status_code == 409, refused.text
    assert refused.json()["detail"]["error_code"] == "MT_OVERWRITE_FORBIDDEN"

    # 显式 overwrite：重新机翻并回到待审
    overwritten = await async_client.post(
        f"{BASE}/{article['id']}/translations/en/machine-translate",
        json={"overwrite": True},
        headers=_csrf(async_client),
    )
    assert overwritten.status_code == 200, overwritten.text
    assert overwritten.json()["translation"]["mt_status"] == "pending_review"
    assert overwritten.json()["translation"]["mt_reviewed_at"] is None

    # 发布后不再允许机翻覆盖
    await async_client.post(
        f"{BASE}/{article['id']}/translations/en/review", headers=_csrf(async_client)
    )
    await async_client.post(
        f"{BASE}/{article['id']}/translations/en/publish", headers=_csrf(async_client)
    )
    locked = await async_client.post(
        f"{BASE}/{article['id']}/translations/en/machine-translate",
        json={"overwrite": True},
        headers=_csrf(async_client),
    )
    assert locked.status_code == 409, locked.text
    assert locked.json()["detail"]["error_code"] == "TRANSLATION_PUBLISHED"


async def test_machine_translate_keeps_existing_slug(async_client, actors, monkeypatch):
    """重译沿用原 slug：草稿地址不能悄悄变。"""
    _as(async_client, actors["admin"])
    article = await _published_article(async_client, actors)
    fixed = f"{SLUG_PREFIX}keep-{uuid4().hex[:6]}"
    first = await async_client.put(
        f"{BASE}/{article['id']}/translations/en",
        json={"slug": fixed, "title": "EN", "content_markdown": "## EN"},
        headers=_csrf(async_client),
    )
    assert first.status_code == 200, first.text

    _use_llm(monkeypatch, FakeLLM(_payload()))
    mt = await async_client.post(
        f"{BASE}/{article['id']}/translations/en/machine-translate",
        json={"overwrite": False},
        headers=_csrf(async_client),
    )
    assert mt.status_code == 200, mt.text
    assert mt.json()["translation"]["slug"] == fixed


async def test_long_article_slug_yields_valid_translation_slug(async_client, actors, monkeypatch):
    """文章 slug 顶到 80 字符、且第 70 位正好是连字符时，译文 slug 仍须合法。

    旧实现直接 ``stem[:70]``，截成 ``…-`` 结尾（尾连字符），``is_valid_slug`` 不认，
    写入阶段抛 INVALID_SLUG——用户看到的就是「点自动翻译就 400：slug 只允许小写字母/数字/连字符」。
    """
    _as(async_client, actors["admin"])
    long_slug = f"{SLUG_PREFIX}" + "a" * 56 + "-" + "b" * 10
    assert len(long_slug) == 80
    assert is_valid_slug(long_slug)
    article = await _create(
        async_client, actors, title="test-news-mt long slug", slug=long_slug
    )
    _use_llm(monkeypatch, FakeLLM(_payload()))

    mt = await async_client.post(
        f"{BASE}/{article['id']}/translations/en/machine-translate",
        json={"overwrite": False},
        headers=_csrf(async_client),
    )
    assert mt.status_code == 200, mt.text
    slug = mt.json()["translation"]["slug"]
    assert is_valid_slug(slug), slug
    assert len(slug) <= 80


# ── 上游异常 ─────────────────────────────────────────────────────────────


async def test_llm_unavailable_returns_503(async_client, actors, monkeypatch):
    _as(async_client, actors["admin"])
    article = await _published_article(async_client, actors)
    _use_llm(monkeypatch, FakeLLM(_payload(), available=False))

    response = await async_client.post(
        f"{BASE}/{article['id']}/translations/en/machine-translate",
        json={"overwrite": False},
        headers=_csrf(async_client),
    )
    assert response.status_code == 503, response.text
    assert response.json()["detail"]["error_code"] == "MT_UNAVAILABLE"


async def test_llm_non_json_returns_422(async_client, actors, monkeypatch):
    _as(async_client, actors["admin"])
    article = await _published_article(async_client, actors)
    _use_llm(monkeypatch, FakeLLM("sorry, I cannot do that"))

    response = await async_client.post(
        f"{BASE}/{article['id']}/translations/en/machine-translate",
        json={"overwrite": False},
        headers=_csrf(async_client),
    )
    assert response.status_code == 422, response.text
    assert response.json()["detail"]["error_code"] == "MT_INVALID_OUTPUT"


async def test_lost_links_returns_422(async_client, actors, monkeypatch):
    """源文链接必须在译文里出现，否则宁可报错也不要发布坏链。"""
    _as(async_client, actors["admin"])
    article = await _published_article(
        async_client,
        actors,
        content_markdown="## 正文\n\n![封面](https://cdn.example.com/cover.png)\n\n正文段落。",
    )
    # 模型两次都丢掉图片链接
    _use_llm(monkeypatch, FakeLLM(_payload(content_markdown="## Machine body\n\nNo links here.")))

    response = await async_client.post(
        f"{BASE}/{article['id']}/translations/en/machine-translate",
        json={"overwrite": False},
        headers=_csrf(async_client),
    )
    assert response.status_code == 422, response.text
    assert response.json()["detail"]["error_code"] == "MT_LINK_LOST"


async def test_lost_link_retry_succeeds_when_second_attempt_keeps_it(
    async_client, actors, monkeypatch
):
    _as(async_client, actors["admin"])
    article = await _published_article(
        async_client,
        actors,
        content_markdown="## 正文\n\n![封面](https://cdn.example.com/cover.png)\n\n正文。",
    )

    class RetryLLM(FakeLLM):
        async def chat(self, messages, **kwargs):
            self.calls.append(messages)
            keep = len(self.calls) > 1
            content = _payload(
                content_markdown=(
                    "## Body\n\n![cover](https://cdn.example.com/cover.png)"
                    if keep
                    else "## Body\n\nlost"
                )
            )
            return SimpleNamespace(
                content=content,
                provider=self.config.provider,
                model=self.config.model,
                finish_reason="stop",
                usage={},
            )

    _use_llm(monkeypatch, RetryLLM(""))
    response = await async_client.post(
        f"{BASE}/{article['id']}/translations/en/machine-translate",
        json={"overwrite": False},
        headers=_csrf(async_client),
    )
    assert response.status_code == 200, response.text
    assert response.json()["meta"]["attempts"] == 2
    assert "https://cdn.example.com/cover.png" in response.json()["translation"]["content_markdown"]


# ── 保真：不编造源文没有的字段 ────────────────────────────────────────────


async def test_source_fields_absent_are_not_fabricated(async_client, actors, monkeypatch):
    _as(async_client, actors["admin"])
    # 源文没有 seo_keywords / geo_*（_create 默认不填）
    article = await _published_article(async_client, actors)
    _use_llm(monkeypatch, FakeLLM(_payload()))

    created = await async_client.post(
        f"{BASE}/{article['id']}/translations/en/machine-translate",
        json={"overwrite": False},
        headers=_csrf(async_client),
    )
    assert created.status_code == 200, created.text
    tr = created.json()["translation"]
    assert tr["seo_keywords"] == []
    assert tr["geo_takeaways"] == []
    assert tr["geo_faq"] == []
    assert tr["geo_citations"] == []
    assert tr["geo_entities"] == []
    assert tr["geo_answer"] is None
    # 源文有的字段照常翻译
    assert tr["title"] == "Rhein Whitepaper (machine)"
    assert tr["summary"] == "Machine summary"


async def test_credential_failure_is_reported_as_unavailable(
    async_client, actors, monkeypatch
):
    """上游 401 不是「暂时失败」：必须给出可行动的 MT_CREDENTIAL_INVALID，
    且提示指向真实配置的服务商（原实现写死 DeepSeek 控制台）。"""
    _as(async_client, actors["admin"])
    article = await _published_article(async_client, actors)

    class RevokedKeyLLM(FakeLLM):
        async def chat(self, messages, **kwargs):
            raise RuntimeError(
                "API 认证失败 (401 Unauthorized): This token status is unavailable "
                "(request id: 20261222052016735979298zHm2871S)"
            )

    _use_llm(monkeypatch, RevokedKeyLLM(""))
    response = await async_client.post(
        f"{BASE}/{article['id']}/translations/en/machine-translate",
        json={"overwrite": False},
        headers=_csrf(async_client),
    )
    assert response.status_code == 503, response.text
    detail = response.json()["detail"]
    assert detail["error_code"] == "MT_CREDENTIAL_INVALID"
    # 提示里带真实服务商主机名，而不是写死的 DeepSeek 控制台
    assert "apihub.agnes-ai.com" in detail["message"]
    assert "deepseek.com" not in detail["message"].lower()


# ── 生成期间的并发改写（A33 复检） ───────────────────────────────────────


async def test_machine_translate_rejects_stale_edit(
    async_client, actors, db_session, monkeypatch
):
    """生成要几十秒：期间别人保存了人工修改，本次机翻必须放弃而不是覆盖。"""
    from sqlalchemy import func, update

    _as(async_client, actors["admin"])
    article = await _published_article(async_client, actors)
    slug = f"{SLUG_PREFIX}stale-{uuid4().hex[:6]}"
    saved = await async_client.put(
        f"{BASE}/{article['id']}/translations/en",
        json={"slug": slug, "title": "EN human", "content_markdown": "## EN"},
        headers=_csrf(async_client),
    )
    assert saved.status_code == 200, saved.text

    _use_llm(monkeypatch, FakeLLM(_payload()))
    original = news_mt_service.generate_translation

    async def generate_with_concurrent_edit(article_obj, locale):
        payload, meta = await original(article_obj, locale)
        # 模拟另一个用户在生成期间保存了人工修改（独立会话，已提交）
        await db_session.execute(
            update(NewsArticleTranslation)
            .where(
                NewsArticleTranslation.article_id == article_obj.id,
                NewsArticleTranslation.locale == locale,
            )
            .values(title="并发人工修改", updated_at=func.now())
        )
        await db_session.commit()
        return payload, meta

    monkeypatch.setattr(
        news_mt_service, "generate_translation", generate_with_concurrent_edit
    )
    response = await async_client.post(
        f"{BASE}/{article['id']}/translations/en/machine-translate",
        json={"overwrite": False},
        headers=_csrf(async_client),
    )
    assert response.status_code == 409, response.text
    assert response.json()["detail"]["error_code"] == "MT_STALE_SOURCE"

    # 人工修改没有被机翻覆盖
    listed = await async_client.get(f"{BASE}/{article['id']}/translations")
    row = next(item for item in listed.json()["items"] if item["locale"] == "en")
    assert row["title"] == "并发人工修改"
    assert row["mt_status"] is None


async def test_machine_translate_rejects_publish_during_generation(
    async_client, actors, db_session, monkeypatch
):
    """生成期间被发布 → 放弃写入，避免把未校订机翻稿顶上线。"""
    from sqlalchemy import update

    _as(async_client, actors["admin"])
    article = await _published_article(async_client, actors)
    slug = f"{SLUG_PREFIX}pub-{uuid4().hex[:6]}"
    await async_client.put(
        f"{BASE}/{article['id']}/translations/en",
        json={"slug": slug, "title": "EN human", "content_markdown": "## EN"},
        headers=_csrf(async_client),
    )

    _use_llm(monkeypatch, FakeLLM(_payload()))
    original = news_mt_service.generate_translation

    async def generate_after_publish(article_obj, locale):
        payload, meta = await original(article_obj, locale)
        # 生成期间另一个请求把这份译文发布上线（独立事务并提交）
        await db_session.execute(
            update(NewsArticleTranslation)
            .where(
                NewsArticleTranslation.article_id == article_obj.id,
                NewsArticleTranslation.locale == locale,
            )
            .values(is_published=True)
        )
        await db_session.commit()
        return payload, meta

    monkeypatch.setattr(news_mt_service, "generate_translation", generate_after_publish)
    response = await async_client.post(
        f"{BASE}/{article['id']}/translations/en/machine-translate",
        json={"overwrite": True},
        headers=_csrf(async_client),
    )
    assert response.status_code == 409, response.text
    assert response.json()["detail"]["error_code"] == "TRANSLATION_PUBLISHED"


# ── 引用 URL 保真 ────────────────────────────────────────────────────────


async def test_citation_url_rewritten_by_model_is_dropped(
    async_client, actors, monkeypatch
):
    """模型「顺手修正」引用 URL → 丢弃该条，绝不让读者点到不存在的来源。"""
    _as(async_client, actors["admin"])
    source_url = "https://example.com/original-source"
    article = await _published_article(async_client, actors)
    updated = await async_client.put(
        f"{BASE}/{article['id']}",
        json={
            "geo_citations": [{"title": "原始来源", "url": source_url}],
        },
        headers=_csrf(async_client),
    )
    assert updated.status_code == 200, updated.text

    payload = json.loads(_payload())
    payload["geo_citations"] = [
        {"title": "Fake source", "url": "https://example.com/rewritten-source"}
    ]
    _use_llm(monkeypatch, FakeLLM(json.dumps(payload, ensure_ascii=False)))

    response = await async_client.post(
        f"{BASE}/{article['id']}/translations/en/machine-translate",
        json={"overwrite": False},
        headers=_csrf(async_client),
    )
    assert response.status_code == 200, response.text
    assert response.json()["translation"]["geo_citations"] == []


async def test_invalid_json_after_lost_link_is_reported_as_invalid(
    async_client, actors, monkeypatch
):
    """第一次丢链接、第二次不是 JSON → 报 MT_INVALID_OUTPUT，别误报丢链接。"""
    _as(async_client, actors["admin"])
    article = await _published_article(
        async_client,
        actors,
        content_markdown="## 正文\n\n![封面](https://cdn.example.com/c.png)\n\n正文。",
    )

    class TwoStepLLM(FakeLLM):
        async def chat(self, messages, **kwargs):
            self.calls.append(messages)
            content = (
                _payload(content_markdown="## Body\n\nlost the link")
                if len(self.calls) == 1
                else "not json at all"
            )
            return SimpleNamespace(
                content=content,
                provider=self.config.provider,
                model=self.config.model,
                finish_reason="stop",
                usage={},
            )

    _use_llm(monkeypatch, TwoStepLLM(""))
    response = await async_client.post(
        f"{BASE}/{article['id']}/translations/en/machine-translate",
        json={"overwrite": False},
        headers=_csrf(async_client),
    )
    assert response.status_code == 422, response.text
    assert response.json()["detail"]["error_code"] == "MT_INVALID_OUTPUT"


async def test_permissions_matrix(async_client, actors, monkeypatch):
    """EDITOR / REVIEWER / ADMIN 都能机翻（news:update）；校订只给 news:review。"""
    _use_llm(monkeypatch, FakeLLM(_payload()))
    for actor_name in ("editor", "reviewer", "admin"):
        # 发布用 admin（EDITOR 没有 news:publish），机翻才切换到被测角色
        _as(async_client, actors["admin"])
        article = await _published_article(async_client, actors)
        _as(async_client, actors[actor_name])
        response = await async_client.post(
            f"{BASE}/{article['id']}/translations/en/machine-translate",
            json={"overwrite": False},
            headers=_csrf(async_client),
        )
        assert response.status_code == 200, f"{actor_name}: {response.text}"
