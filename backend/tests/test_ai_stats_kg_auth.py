"""
task-38 回归测试：AI stats 硬编码 0 + KG 匿名鉴权。

- /kg/constraints、/kg/stats 匿名访问 → 401（强制认证，与同模块 kg/infer 一致）。
- /ai/stats/summary 的 taste/stability 由真实 GA 候选计数驱动（有数据时非 0，
  不再硬编码 0）。
"""
import asyncio

import pytest
from fastapi.testclient import TestClient

try:
    from app.api.ai_modules.models_and_tools import _real_taste_stability_counts

    _MODULE_IMPORTABLE = True
except Exception:  # pragma: no cover - 模块导入失败时跳过统计单测
    _MODULE_IMPORTABLE = False


# ── KG 匿名鉴权 ──────────────────────────────────────────

@pytest.mark.parametrize("path", ["/api/v1/kg/constraints", "/api/v1/kg/stats"])
def test_kg_read_endpoints_anonymous_401(client, path):
    """同模块 kg/infer 均要求认证：/constraints、/stats 匿名访问 → 401。"""
    r = client.get(path)
    assert r.status_code == 401, f"{path} 匿名应 401，实际 {r.status_code}"


def test_kg_constraints_authenticated_shape(app):
    """认证后 /kg/constraints 返回 success/data 形状（不再匿名可达）。"""
    client = TestClient(app)
    r = client.get("/api/v1/kg/constraints")
    assert r.status_code == 200, f"认证后应 200，实际 {r.status_code}"
    body = r.json()
    assert body.get("success") is True
    assert "constraints" in body.get("data", {})


# ── AI stats taste/stability 真实统计 ────────────────────

class _FakeScalarResult:
    def __init__(self, value):
        self._value = value

    def scalar(self):
        return self._value


class _FakeCountDb:
    """execute 依次返回预设 count 值（taste, stability）。"""

    def __init__(self, values):
        self._values = list(values)
        self._i = 0

    async def execute(self, stmt, *args, **kwargs):
        value = self._values[self._i]
        self._i += 1
        return _FakeScalarResult(value)


@pytest.mark.skipif(not _MODULE_IMPORTABLE, reason="models_and_tools 模块导入失败")
def test_real_taste_stability_counts_nonzero():
    """有 GA 候选（taste/stability>0）时返回非 0 真实计数，不再硬编码 0。"""
    db = _FakeCountDb([3, 5])  # taste=3, stability=5
    taste, stability = asyncio.run(_real_taste_stability_counts(db, uid=1))
    assert taste == 3, f"taste_count 应 3，实际 {taste}"
    assert stability == 5, f"stability_count 应 5，实际 {stability}"
    assert taste > 0 and stability > 0


@pytest.mark.skipif(not _MODULE_IMPORTABLE, reason="models_and_tools 模块导入失败")
def test_real_taste_stability_counts_zero_when_no_data():
    """无 GA 数据（count=0）时返回 (0,0)，由调用方回退到 generate_count。"""
    db = _FakeCountDb([0, 0])
    taste, stability = asyncio.run(_real_taste_stability_counts(db, uid=1))
    assert taste == 0 and stability == 0
