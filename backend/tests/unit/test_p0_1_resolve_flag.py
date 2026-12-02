"""P0-1 Phase 4：resolve_effective_tenant_id 功能开关单元测试（纯函数，无 app）。

背景（reports/agent-page-p0-1-phase4-code-summary.md）：
- 开关 P0_1_ISOLATION 默认 off；off 时 resolve 行为完全保持现状（零回归）。
- on 时：organization_id 非空 → 返回该 org；为空（Phase 1-3 迁移未跑、无同步
  会话可查专属 org）→ 保持现有回退 1（与 off 一致，属"保持回退"分支）。
- 真正隔离来自注册端点 on 时自动分配每用户专属 org（写入 users.organization_id），
  resolve 上方分支据此命中专属 org（见 test_p0_1_phase5_isolation.py）。
"""
import pytest

from app.core.multi_tenant.tenant_security import (
    p0_1_isolation_enabled,
    resolve_effective_tenant_id,
)


class _FakeUser:
    def __init__(self, organization_id=None):
        self.organization_id = organization_id


# ── 开关解析 ──────────────────────────────────────────────

def test_flag_default_on_when_unset(monkeypatch):
    """迁移完成后默认 ON（reports/agent-page-p0-1-migration-executed.md）。"""
    monkeypatch.delenv("P0_1_ISOLATION", raising=False)
    assert p0_1_isolation_enabled() is True


@pytest.mark.parametrize("val", ["on", "ON", "1", "true", "True", "yes"])
def test_flag_on_values(monkeypatch, val):
    monkeypatch.setenv("P0_1_ISOLATION", val)
    assert p0_1_isolation_enabled() is True


@pytest.mark.parametrize("val", ["off", "OFF", "0", "false", "no", ""])
def test_flag_off_values(monkeypatch, val):
    monkeypatch.setenv("P0_1_ISOLATION", val)
    assert p0_1_isolation_enabled() is False


# ── off：显式关（回退/零回归）──────────────────────────────

def test_off_with_org_returns_org(monkeypatch):
    monkeypatch.setenv("P0_1_ISOLATION", "off")
    assert resolve_effective_tenant_id(_FakeUser(organization_id=42)) == 42


def test_off_without_org_returns_1(monkeypatch):
    monkeypatch.setenv("P0_1_ISOLATION", "off")
    assert resolve_effective_tenant_id(_FakeUser(organization_id=None)) == 1


# ── on：组织化行为 ────────────────────────────────────────

def test_on_with_org_returns_org(monkeypatch):
    monkeypatch.setenv("P0_1_ISOLATION", "on")
    assert resolve_effective_tenant_id(_FakeUser(organization_id=7)) == 7


def test_on_without_org_keeps_fallback_1(monkeypatch):
    """on + 无 org 关联（迁移未跑、无专属 org 可查）→ 保持现有回退 1。"""
    monkeypatch.setenv("P0_1_ISOLATION", "on")
    assert resolve_effective_tenant_id(_FakeUser(organization_id=None)) == 1
