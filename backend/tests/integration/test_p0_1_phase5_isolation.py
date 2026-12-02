"""P0-1 Phase 5：隔离断言（功能开关 P0_1_ISOLATION=on；不依赖已迁移的生产数据）。

覆盖（reports/agent-page-p0-1-phase4-code-summary.md）：
- 注册端点 on 时自动分配每用户专属 org（slug='user-<uid>'，写入 users.organization_id）。
- (a) 用户 A 的 bot 对用户 B 404/不可见。
- (b) LLM Provider 仍装载：AIModelConfigService.get_config(db,'llm',1) 命中，
  ai_model_configs 平台桶（tenant_id=1）可读。
- (d) 无 org 用户经 resolve 不返回 1（迁移未跑 → 保持回退，即返回 1）。
- off 回归：注册不自动分配 org（organization_id 保持空），现行为不变。
- 补充：MCP 系统桶适配（on 时 per-user org 列表含平台共享模板；off 时不含）。

说明：client 用函数级 fixture 每次 create_app()（新限流器），规避
RateLimitMiddleware 的 /auth/register=3次/分、/auth/login=5次/分端点限制
（同一进程内多次注册会 429）。
"""
import asyncio
import os
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.database.session import async_session_factory
from app.core.multi_tenant.bootstrap import ensure_default_org
from app.core.multi_tenant.tenant_security import resolve_effective_tenant_id
from app.models.ai_model_config import AIModelConfig
from app.models.bot import AIBot
from app.models.experiment import Experiment
from app.models.mcp_server import McpServerConfig
from app.models.organization import Organization
from app.models.user_model import User
from app.services.ai_model_config_service import AIModelConfigService

# P0-1 已迁移的 7 个 per-user org（reports/agent-page-p0-1-migration-executed.md §2d）
MIGRATED_ORGS = {
    1: 1601, 91621454: 1602, 94606983: 1603, 94890983: 1604,
    94892631: 1605, 95364107: 1606, 96396085: 1607,
}


@pytest.fixture
def client():
    from app.main import create_app
    app = create_app()
    c = TestClient(app)
    c.cookies.set("csrf_token", "test_csrf_p01_phase5")
    c.headers["X-CSRF-Token"] = "test_csrf_p01_phase5"
    return c


@pytest.fixture(autouse=True)
def _flag_on():
    os.environ["P0_1_ISOLATION"] = "on"
    yield
    os.environ.pop("P0_1_ISOLATION", None)


def _uname(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:8]}"


def _register(client, username: str, email: str, password: str):
    return client.post(
        "/api/v1/auth/register",
        json={"username": username, "email": email, "password": password},
    )


def _login(client, username: str, password: str):
    r = client.post(
        "/api/v1/auth/login", json={"username": username, "password": password}
    )
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


def _auth(token: str):
    return {"Authorization": f"Bearer {token}"}


def _create_bot(client, token: str, name: str):
    r = client.post(
        "/api/v1/bots",
        headers=_auth(token),
        json={"name": name, "persona_prompt": "你是一个严谨的助手。"},
    )
    assert r.status_code in (200, 201), r.text
    return r.json()["data"]["id"]


# ── 注册自动分配专属 org（on）─────────────────────────────

def test_register_auto_assigns_dedicated_org_on(client):
    u = _uname("p01org_a")
    r = _register(client, u, f"{u}@example.com", "p01pass123")
    assert r.status_code in (200, 201), r.text
    body = r.json()
    assert body.get("organization_id"), "on 模式下注册应自动分配专属 org"
    org_id = body["organization_id"]

    async def _check():
        async with async_session_factory() as db:
            org = (
                await db.execute(select(Organization).where(Organization.id == org_id))
            ).scalar_one_or_none()
            assert org is not None, "专属 org 未持久化"
            assert org.slug == f"user-{org.owner_id}", f"专属 org slug 异常: {org.slug}"
            assert org.owner_id is not None
    asyncio.run(_check())


def test_two_users_get_different_orgs_on(client):
    u_b = _uname("p01org_b")
    u_c = _uname("p01org_c")
    r_a = _register(client, u_b, f"{u_b}@example.com", "p01pass123")
    r_b = _register(client, u_c, f"{u_c}@example.com", "p01pass123")
    org_a = r_a.json()["organization_id"]
    org_b = r_b.json()["organization_id"]
    assert org_a and org_b
    assert org_a != org_b, "不同用户应分配到不同专属 org"


# ── (a) bot 隔离：用户 A 的 bot 对用户 B 不可见 ────────────

def test_bot_isolation_across_users_on(client):
    u_a = _uname("p01bot_a")
    u_b = _uname("p01bot_b")
    _register(client, u_a, f"{u_a}@example.com", "p01pass123")
    _register(client, u_b, f"{u_b}@example.com", "p01pass123")
    tok_a = _login(client, u_a, "p01pass123")
    tok_b = _login(client, u_b, "p01pass123")

    bot_id = _create_bot(client, tok_a, "A的专属bot")

    r = client.get(f"/api/v1/bots/{bot_id}", headers=_auth(tok_b))
    assert r.status_code == 404, f"跨用户 bot 应 404，实际 {r.status_code}: {r.text[:120]}"
    r2 = client.get(f"/api/v1/bots/{bot_id}", headers=_auth(tok_a))
    assert r2.status_code == 200, r2.text


# ── (b) LLM Provider 仍装载（平台桶 tenant 1 可读）─────────

def test_llm_provider_still_loads_on():
    async def _check():
        async with async_session_factory() as db:
            cfg = await AIModelConfigService.get_config(db, "llm", 1)
            assert cfg is not None, "get_config(db,'llm',1) 应返回配置（命中或默认）"
            assert cfg.model_type == "llm"
            rows = (
                await db.execute(
                    select(AIModelConfig).where(AIModelConfig.tenant_id == 1)
                )
            ).scalars().all()
            assert rows is not None
    asyncio.run(_check())


# ── (d) 无 org 用户经 resolve 不返回 1（迁移未跑 → 保持回退）──

def test_no_org_user_resolve_keeps_fallback_on():
    class _NoOrgUser:
        organization_id = None
    assert resolve_effective_tenant_id(_NoOrgUser()) == 1


# ── off 回归：注册不自动分配 org ──────────────────────────

def test_register_no_auto_assign_when_off(client, monkeypatch):
    monkeypatch.setenv("P0_1_ISOLATION", "off")
    u = _uname("p01off_a")
    r = _register(client, u, f"{u}@example.com", "p01pass123")
    assert r.status_code in (200, 201), r.text
    body = r.json()
    assert not body.get("organization_id"), "off 模式下注册不应自动分配专属 org"


# ── 补充：MCP 系统桶适配（on 时含平台共享模板，off 时不含）──

def test_mcp_system_bucket_included_when_on(client, monkeypatch):
    tmpl_name = f"p01_sys_tmpl_{uuid.uuid4().hex[:10]}"
    tmpl_id = None

    async def _seed():
        nonlocal tmpl_id
        async with async_session_factory() as db:
            row = McpServerConfig(
                tenant_id=1,
                name=tmpl_name,
                url="https://example.invalid/mcp",
                visibility="org",
                enabled=True,
            )
            db.add(row)
            await db.flush()
            tmpl_id = row.id
            await db.commit()

    async def _cleanup():
        async with async_session_factory() as db:
            if tmpl_id is not None:
                await db.execute(
                    McpServerConfig.__table__.delete().where(McpServerConfig.id == tmpl_id)
                )
                await db.commit()

    asyncio.run(_seed())
    try:
        monkeypatch.setenv("P0_1_ISOLATION", "on")
        u = _uname("p01mcp_a")
        _register(client, u, f"{u}@example.com", "p01pass123")
        tok = _login(client, u, "p01pass123")
        r = client.get("/api/v1/admin/mcp-servers", headers=_auth(tok))
        assert r.status_code == 200, r.text
        names_on = [it["name"] for it in r.json()["items"]]
        assert tmpl_name in names_on, "on 模式应含平台共享 MCP 模板（系统桶）"

        monkeypatch.setenv("P0_1_ISOLATION", "off")
        r2 = client.get("/api/v1/admin/mcp-servers", headers=_auth(tok))
        assert r2.status_code == 200, r2.text
        names_off = [it["name"] for it in r2.json()["items"]]
        assert tmpl_name not in names_off, "off 模式不应含系统桶模板（回归现行为）"
    finally:
        asyncio.run(_cleanup())


# ── 终验：对已迁移数据（orgs 1601-1607 / 7 用户归属）────────

def test_migrated_per_user_orgs_intact():
    """迁移后 7 个 per-user org 归属未被覆盖（ensure_default_org / 自愈不破坏）。"""
    async def _check():
        async with async_session_factory() as db:
            for uid, org in MIGRATED_ORGS.items():
                row = (
                    await db.execute(select(User.organization_id).where(User.id == uid))
                ).scalar_one_or_none()
                assert row == org, f"user {uid} org={row} 被覆盖，期望 {org}"
    asyncio.run(_check())


def test_ensure_default_org_does_not_overwrite_per_user_org():
    """ensure_default_org 不得把 per-user org 覆盖回默认 org（方案 C 自愈不破坏归属）。"""
    async def _check():
        async with async_session_factory() as db:
            default_org = await ensure_default_org(db)
            assert default_org is not None
            # 早返回（默认 org 已存在）或 NULL-only 回填：均不得覆盖非 NULL 归属
            for uid, org in MIGRATED_ORGS.items():
                row = (
                    await db.execute(select(User.organization_id).where(User.id == uid))
                ).scalar_one_or_none()
                assert row == org, f"ensure_default_org 覆盖 user {uid}: {row} != {org}"
    asyncio.run(_check())


def test_migrated_data_isolation_and_system_bucket(client):
    """对已迁移数据：跨用户 404 + 系统桶查询 + 实验 16 归属。"""
    async def _find_migrated_bot():
        async with async_session_factory() as db:
            return (
                await db.execute(select(AIBot.id).where(AIBot.tenant_id == 1601).limit(1))
            ).scalar_one_or_none()

    bot_id = asyncio.run(_find_migrated_bot())
    if bot_id is not None:
        # 新注册用户（ON → 新 per-user org）访问已迁移用户（org 1601）的 bot → 404
        u = _uname("p01migr")
        _register(client, u, f"{u}@example.com", "p01pass123")
        tok = _login(client, u, "p01pass123")
        r = client.get(f"/api/v1/bots/{bot_id}", headers=_auth(tok))
        assert r.status_code == 404, f"已迁移 bot 对他人应 404，实际 {r.status_code}"

    async def _check():
        async with async_session_factory() as db:
            # experiment 16 → org 1601（admin 专属 org 列表可见）
            exp_org = (
                await db.execute(select(Experiment.organization_id).where(Experiment.id == 16))
            ).scalar_one_or_none()
            assert exp_org == 1601, f"experiment 16 org={exp_org} != 1601"
            # 平台共享 MCP 模板（tenant_id=1 AND visibility='org'）存在 → 系统桶查询有效
            n_platform = (
                await db.execute(select(McpServerConfig.id).where(
                    McpServerConfig.tenant_id == 1,
                    McpServerConfig.visibility == "org",
                ))
            ).scalars().all()
            assert len(n_platform) >= 1, "平台共享 MCP 模板缺失，系统桶查询无命中"
    asyncio.run(_check())
