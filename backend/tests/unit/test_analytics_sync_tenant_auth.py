"""
P0-4 / P0-6 修复回归测试：
- P0-4（Analytics 跨租户聚合泄露）：/analytics/dashboard、/dashboard/statistics、/dashboard/trends
  不再以 org_id=None（全局）聚合；无有效组织上下文时拒绝（403）。
- P0-6（Database 未认证读写）：/sync/device/register、/sync/push、/sync/pull 与
  /search/analytics/precompute/hot-searches、/search/analytics/optimize/indexes
  现在强制认证（匿名 → 401）；只读 /sync/status、/search/analytics/* 保留可选鉴权。

背景（task-28）：原 /analytics/dashboard 无 require_tenant/resolve_effective_org_id，
engine org_id 默认 None=全局；/dashboard/statistics 与 /dashboard/trends 裸 SQL count
无 org 过滤 → 跨租户聚合泄露。search_analytics.py（7 路由）+ sync.py（4 路由）仅 get_db
无 CurrentUser → 未认证读/写。
"""
import asyncio

from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db_session
from app.main import app
from app.utils.auth import create_access_token
from tests._clean_test_users import create_test_user as _shared_create_test_user

client = TestClient(app)

from app.api import register_lazy_routers  # noqa: E402

register_lazy_routers()

client.cookies.set("csrf_token", "test_csrf_token_for_analytics_sync")
client.headers["X-CSRF-Token"] = "test_csrf_token_for_analytics_sync"


async def create_test_user(db: AsyncSession, org_id: int | None = None):
    user = await _shared_create_test_user(
        db,
        email_prefix="anlsync",
        username_prefix="anlsyncuser",
    )
    if org_id is not None:
        user.organization_id = org_id
        await db.commit()
        await db.refresh(user)
    return user


def get_auth_headers(user_id: int) -> dict:
    token = create_access_token(data={"sub": str(user_id)})
    return {"Authorization": f"Bearer {token}"}


class TestAnalyticsTenantIsolation:
    """P0-4：analytics/dashboard 端点不再以全局聚合，且无 org 上下文时拒绝。"""

    def test_analytics_dashboard_requires_auth(self):
        """/analytics/dashboard 需认证（get_current_active_user）：匿名 → 401。"""
        resp = client.get("/api/v1/analytics/dashboard")
        assert resp.status_code == 401, f"匿名应 401，实际 {resp.status_code}: {resp.text}"

    def test_dashboard_statistics_anonymous_403(self):
        """/dashboard/statistics 无有效 org 上下文（匿名）→ 403（不再返回全局统计）。"""
        resp = client.get("/api/v1/dashboard/statistics")
        assert resp.status_code == 403, f"匿名应 403，实际 {resp.status_code}: {resp.text}"

    def test_dashboard_trends_anonymous_403(self):
        """/dashboard/trends 无有效 org 上下文（匿名）→ 403。"""
        resp = client.get("/api/v1/dashboard/trends")
        assert resp.status_code == 403, f"匿名应 403，实际 {resp.status_code}: {resp.text}"

    def test_dashboard_statistics_scoped_to_org(self):
        """跨租户隔离：/dashboard/statistics 的 users.total 等于该 org 的用户数（非全局）。"""
        async def _run():
            async for db in get_db_session():
                user_a = await create_test_user(db, org_id=31)
                hdr_a = get_auth_headers(user_a.id)

                # 直接查询 org 31 的用户数作为期望值（权威来源）
                expected = (await db.execute(
                    text("SELECT count(*) FROM users WHERE organization_id = :oid"),
                    {"oid": 31},
                )).scalar() or 0

                resp = client.get("/api/v1/dashboard/statistics", headers=hdr_a)
                assert resp.status_code == 200, f"应 200，实际 {resp.status_code}: {resp.text}"
                body = resp.json()
                # 响应必须按 org 过滤：users.total == org 31 用户数（而非全平台）
                assert body["users"]["total"] == expected, (
                    f"users.total 应为 org31 用户数 {expected}，实际 {body['users']['total']}"
                )
                # 状态/活动键存在（响应形状未破坏）
                assert "formulas" in body and "experiments" in body and "recent_activity" in body
        asyncio.run(_run())


class TestSyncSearchAuth:
    """P0-6：sync/search_analytics 写端点强制认证；只读保留可选鉴权。"""

    def test_sync_register_anonymous_401(self):
        """/sync/device/register（写）匿名 → 401 或 403（无 Bearer 时 CSRF 中间件先拦为 403）。"""
        resp = client.post("/api/v1/sync/device/register", json={"device_id": "dev-x"})
        assert resp.status_code in (401, 403), f"匿名应 401/403，实际 {resp.status_code}: {resp.text}"

    def test_sync_push_anonymous_401(self):
        """/sync/push（写）匿名 → 401 或 403。"""
        resp = client.post("/api/v1/sync/push", json={"device_id": "dev-x", "changes": []})
        assert resp.status_code in (401, 403), f"匿名应 401/403，实际 {resp.status_code}: {resp.text}"

    def test_sync_pull_anonymous_401(self):
        """/sync/pull（写）匿名 → 401 或 403。"""
        resp = client.post("/api/v1/sync/pull", json={"device_id": "dev-x"})
        assert resp.status_code in (401, 403), f"匿名应 401/403，实际 {resp.status_code}: {resp.text}"

    def test_search_precompute_anonymous_401(self):
        """/search/analytics/precompute/hot-searches（写）匿名 → 401 或 403。"""
        resp = client.post("/api/v1/search/analytics/precompute/hot-searches")
        assert resp.status_code in (401, 403), f"匿名应 401/403，实际 {resp.status_code}: {resp.text}"

    def test_search_optimize_anonymous_401(self):
        """/search/analytics/optimize/indexes（写）匿名 → 401 或 403。"""
        resp = client.post("/api/v1/search/analytics/optimize/indexes")
        assert resp.status_code in (401, 403), f"匿名应 401/403，实际 {resp.status_code}: {resp.text}"

    def test_sync_status_public_read(self):
        """/sync/status（只读）保留可选鉴权：匿名不因缺失认证而 401（设备未注册 → 404 语义）。"""
        resp = client.get("/api/v1/sync/status", params={"device_id": "no-such-device"})
        # 未注册设备 → 404；不应 401（可选鉴权允许匿名只读）
        assert resp.status_code != 401, f"只读端点不应 401，实际 {resp.status_code}"

    def test_hot_searches_public_read(self):
        """/search/analytics/hot-searches（只读）保留可选鉴权：匿名可访问（200）。"""
        resp = client.get("/api/v1/search/analytics/hot-searches")
        assert resp.status_code == 200, f"只读端点应 200，实际 {resp.status_code}: {resp.text}"
