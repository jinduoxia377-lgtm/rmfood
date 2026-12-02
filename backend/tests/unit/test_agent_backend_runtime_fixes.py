"""``/agent`` 页面后端运行时/可靠性/契约修复 回归测试。

覆盖本次修复：
- P1-5  execution_id 全局唯一（orchestrator._new_execution_id 毫秒+uuid）
- P1-8  工作流阶段失败不再静默 success=True（degraded/error 显式写入 output）
- P2-4  usage/stats 与 /usage/recent 按当前 user_id 过滤
- P2-6  usage/recent 分页兜底 + 时间范围过滤 + 返回 page/page_size/has_more
- P3-1  models/bot.py 的 BotGroupSession/BotGroupMessage.to_dict 与 domain 对齐
"""
from __future__ import annotations

import re
from datetime import datetime, timezone
from types import SimpleNamespace

from app.services.ai.agent.orchestrator import _new_execution_id


# ── P1-5：execution_id 同秒冲突 ──────────────────────────────────────
def test_execution_id_unique_format():
    """execution_id 应为 `{prefix}-{ms}-{hex6}` 且批量唯一（不再同秒覆盖）。"""
    ids = {_new_execution_id("exec") for _ in range(300)}
    assert len(ids) == 300  # 全部唯一
    for i in ids:
        assert re.fullmatch(r"exec-\d{12,14}-[0-9a-f]{6}", i), i

    smart_ids = {_new_execution_id("exec-smart") for _ in range(50)}
    assert len(smart_ids) == 50
    for i in smart_ids:
        assert re.fullmatch(r"exec-smart-\d{12,14}-[0-9a-f]{6}", i), i


# ── P1-8：工作流阶段失败不再静默 success=True ────────────────────────
async def test_rag_stage_degraded_flag(monkeypatch):
    """RAG 检索失败：保留 success=True（不中断主链路），但显式写入 degraded/error。"""
    from app.services.ai.agent import workflow_engine as we

    async def _boom(*a, **k):
        raise RuntimeError("rag down")

    monkeypatch.setattr(we.rag_service, "augment_query", _boom)
    # 绕过 __init__（避免拉取 tool registry / orchestrator 等重型依赖）
    engine = we.WorkflowEngine.__new__(we.WorkflowEngine)
    res = await engine._stage_rag_retrieve("测试查询", {})
    assert res["success"] is True
    assert res["output"].get("degraded") is True
    assert "rag down" in (res["output"].get("error") or "")


async def test_compliance_stage_degraded_flag(monkeypatch):
    """合规检查失败：保留 success=True，显式写入 degraded/error。"""
    from app.services.ai.agent import workflow_engine as we
    import app.services.compliance.formula_compliance as fc

    class _BoomCompliance:
        def check_compliance(self, *a, **k):
            raise RuntimeError("compliance down")

    # _stage_compliance_check 内部 `from ...formula_compliance import get_compliance_service`
    monkeypatch.setattr(fc, "get_compliance_service", lambda: _BoomCompliance())
    engine = we.WorkflowEngine.__new__(we.WorkflowEngine)
    ctx = {"formula_data": {"data": [{"name": "山药", "dosage": "15g"}]}}
    res = await engine._stage_compliance_check(ctx)
    assert res["success"] is True
    assert res["output"].get("degraded") is True
    assert "compliance down" in (res["output"].get("error") or "")


async def test_experiment_stage_degraded_flag(monkeypatch):
    """实验方案失败：保留 success=True，显式写入 degraded/error。"""
    from app.services.ai.agent import workflow_engine as we
    import app.services.ai.agent.tools.experiment_tool as et

    class _BoomTool:
        def __init__(self):
            pass

        async def execute(self, *a, **k):
            raise RuntimeError("exp down")

    monkeypatch.setattr(et, "ExperimentPlanTool", _BoomTool)
    engine = we.WorkflowEngine.__new__(we.WorkflowEngine)
    res = await engine._stage_experiment_plan({})
    assert res["success"] is True
    assert res["output"].get("degraded") is True
    assert "exp down" in (res["output"].get("error") or "")


# ── P2-4 / P2-6：usage 用户过滤 + 分页兜底 ───────────────────────────
class _FakeScalars:
    def __init__(self, items):
        self._items = items

    def all(self):
        return self._items


class _FakeResult:
    def __init__(self, one=None, all_=None, scalar_one=None, scalars_all=None):
        self._one = one
        self._all = all_
        self._scalar_one = scalar_one
        self._scalars_all = scalars_all

    def one(self):
        return self._one

    def all(self):
        return self._all

    def scalar_one(self):
        return self._scalar_one

    def scalars(self):
        return _FakeScalars(self._scalars_all)


class _FakeDB:
    """捕获执行过的语句，按期望返回结果（count 用 scalar_one，rows 用 scalars）。"""

    def __init__(self, count=0, rows=None):
        self.count = count
        self.rows = rows or []
        self.statements: list = []

    async def execute(self, stmt, *a, **k):
        self.statements.append(stmt)
        # 查询含 func.count -> count 路径；否则 rows 路径
        if "count" in str(stmt).lower():
            return _FakeResult(scalar_one=self.count)
        return _FakeResult(scalars_all=self.rows)


def _sql(stmt) -> str:
    from sqlalchemy.dialects import sqlite
    return str(stmt.compile(dialect=sqlite.dialect(), compile_kwargs={"literal_binds": True}))


async def test_usage_recent_user_filter_and_pagination():
    from app.models.usage import AiBotUsage
    from app.api.v1 import usage_router

    now = datetime.now(timezone.utc)
    rec = AiBotUsage(tenant_id=1, user_id=5, bot_id=None, model="agent",
                     prompt_tokens=10, completion_tokens=5, endpoint="agent",
                     created_at=now)
    db = _FakeDB(count=2, rows=[rec, rec])
    tenant = SimpleNamespace(org_id=1)
    user = SimpleNamespace(id=5)

    res = await usage_router.usage_recent(
        limit=10, page=1, start_time=None, end_time=None,
        tenant=tenant, user=user, db=db,
    )
    assert res["success"] is True
    assert res["total"] == 2
    assert res["page"] == 1
    assert res["page_size"] == 10
    assert res["has_more"] is False
    assert len(res["items"]) == 2
    # 用户过滤必须进入 SQL（P2-4）
    assert "ai_bot_usage.user_id = 5" in _sql(db.statements[0])


async def test_usage_recent_page2_has_more():
    from app.models.usage import AiBotUsage
    from app.api.v1 import usage_router

    now = datetime.now(timezone.utc)
    rec = AiBotUsage(tenant_id=1, user_id=7, bot_id=None, model="agent",
                     prompt_tokens=1, completion_tokens=1, endpoint="agent",
                     created_at=now)
    db = _FakeDB(count=25, rows=[rec])
    tenant = SimpleNamespace(org_id=1)
    user = SimpleNamespace(id=7)

    res = await usage_router.usage_recent(
        limit=10, page=3, start_time=None, end_time=None,
        tenant=tenant, user=user, db=db,
    )
    # offset=20, 返回1条, total=25 -> has_more=True
    assert res["page"] == 3
    assert res["page_size"] == 10
    assert res["has_more"] is True
    assert res["total"] == 25


async def test_usage_stats_user_filter():
    from app.api.v1 import usage_router

    tenant = SimpleNamespace(org_id=1)
    user = SimpleNamespace(id=9)

    # stats 路径：_sum_from 用 one()（today/week），by_bot 用 all()。
    class _StatsDB:
        def __init__(self):
            self.statements = []

        async def execute(self, stmt, *a, **k):
            self.statements.append(stmt)
            return _FakeResult(one=(100, 50, 3), all_=[(1, 10, 5, 2)])

    sdb = _StatsDB()
    res = await usage_router.usage_stats(tenant=tenant, user=user, db=sdb)
    assert res["success"] is True
    assert res["today"]["calls"] == 3
    assert res["week"]["total_tokens"] == 150
    assert res["by_bot"][0]["bot_id"] == 1
    for stmt in sdb.statements:
        assert "ai_bot_usage.user_id = 9" in _sql(stmt)


# ── P3-1：模型 to_dict 与 domain 对齐 ───────────────────────────────
def test_bot_group_session_todict_has_members():
    from app.models.bot import BotGroupSession

    s = BotGroupSession(id=1, tenant_id=1, name="测试群", chief_bot_id=1, created_by=1)
    d = s.to_dict()
    assert "members" in d


def test_bot_group_message_todict_has_sender_bot_name():
    from app.models.bot import BotGroupMessage

    m = BotGroupMessage(id=1, group_id=1, sender_type="bot", content="回复",
                        sender_bot_name="配方专家")
    d = m.to_dict()
    assert d.get("sender_bot_name") == "配方专家"
