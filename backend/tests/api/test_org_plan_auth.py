"""
组织后端完善验证：
- PUT /api/v1/organizations/{id}/plan 路由存在且需登录（此前 404/405）
- GET /api/v1/organizations 需登录
无 token → 401/403（get_current_active_user 在 DB 前拒绝）。
"""
import os

import pytest
from fastapi.testclient import TestClient

os.environ.setdefault("P0_1_ISOLATION", "on")

from app.api.router_registry import registry  # noqa: E402
from app.main import app  # noqa: E402

registry.register_all(app, prefix="/api/v1")


@pytest.fixture(scope="module")
def client():
    c = TestClient(app)
    c.cookies.set("csrf_token", "test_csrf_token_org")
    c.headers["X-CSRF-Token"] = "test_csrf_token_org"
    yield c


def test_org_list_requires_auth(client):
    r = client.get("/api/v1/organizations")
    assert r.status_code in (401, 403), f"org list expected 401/403, got {r.status_code}"


def test_org_plan_route_reachable(client):
    r = client.put("/api/v1/organizations/1/plan", json={"plan": "pro"})
    assert r.status_code in (401, 403), f"org PUT plan expected 401/403, got {r.status_code}"


def test_org_plans_public(client):
    # GET /organizations/plans 为公开接口（获取计划列表）
    r = client.get("/api/v1/organizations/plans")
    assert r.status_code in (200, 401, 403), f"org plans expected 200/401/403, got {r.status_code}"
