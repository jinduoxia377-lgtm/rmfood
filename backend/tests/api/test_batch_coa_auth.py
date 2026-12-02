"""
P0-5/P0-9/P1-8 鉴权回归测试：
- /batches + /samples 全端点（此前无鉴权）→ 未登录 401/403
- /coa 写端点（此前匿名可写）→ 未登录 401/403
- /databases/sync/herbs|peptides（此前匿名 None.role → 500）→ 未登录 401/403
说明：不启动 lifespan（沙箱下 uvicorn 启动被终止）；手动注册 v1 路由。
      无 token 请求在 get_current_active_user 处即返回 401，无需 DB。
"""
import os

import pytest
from fastapi.testclient import TestClient

os.environ.setdefault("P0_1_ISOLATION", "on")

from app.api.router_registry import registry  # noqa: E402
from app.main import app  # noqa: E402

# 手动注册 v1 路由（batches/samples/coa/databases-sync），跳过 heavy lifespan
registry.register_all(app, prefix="/api/v1")


@pytest.fixture(scope="module")
def client():
    c = TestClient(app)
    c.cookies.set("csrf_token", "test_csrf_token_p0")
    c.headers["X-CSRF-Token"] = "test_csrf_token_p0"
    yield c


def test_batches_list_requires_auth(client):
    r = client.get("/api/v1/batches")
    assert r.status_code in (401, 403), f"batches GET expected 401/403, got {r.status_code}"


def test_batches_detail_requires_auth(client):
    r = client.get("/api/v1/batches/1")
    assert r.status_code in (401, 403), f"batches/{id} GET expected 401/403, got {r.status_code}"


def test_batches_create_requires_auth(client):
    r = client.post("/api/v1/batches", json={"formula_id": 1, "target_weight_kg": 10})
    assert r.status_code in (401, 403), f"batches POST expected 401/403, got {r.status_code}"


def test_batches_status_requires_auth(client):
    r = client.patch("/api/v1/batches/1/status", json={"status": "in_progress"})
    assert r.status_code in (401, 403), f"batches status PATCH expected 401/403, got {r.status_code}"


def test_batches_backward_trace_requires_auth(client):
    r = client.get("/api/v1/batches/1/trace/backward")
    assert r.status_code in (401, 403), f"backward trace expected 401/403, got {r.status_code}"


def test_samples_list_requires_auth(client):
    r = client.get("/api/v1/samples")
    assert r.status_code in (401, 403), f"samples GET expected 401/403, got {r.status_code}"


def test_samples_create_requires_auth(client):
    r = client.post("/api/v1/samples", json={"batch_id": 1, "sample_type": "qc"})
    assert r.status_code in (401, 403), f"samples POST expected 401/403, got {r.status_code}"


def test_coa_create_requires_auth(client):
    r = client.post(
        "/api/v1/coa",
        json={"product_name_cn": "X", "batch_no": "B-1", "product_type": "测试"},
    )
    assert r.status_code in (401, 403), f"coa POST expected 401/403, got {r.status_code}"


def test_coa_list_requires_auth(client):
    r = client.get("/api/v1/coa")
    assert r.status_code in (401, 403), f"coa GET expected 401/403, got {r.status_code}"


def test_sync_herbs_requires_auth(client):
    r = client.post("/api/v1/databases/sync/herbs")
    assert r.status_code in (401, 403), f"sync/herbs expected 401/403, got {r.status_code}"


def test_sync_peptides_requires_auth(client):
    r = client.post("/api/v1/databases/sync/peptides")
    assert r.status_code in (401, 403), f"sync/peptides expected 401/403, got {r.status_code}"
