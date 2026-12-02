"""P2-25 群聊消息结构化类型 + P1-4 WorkflowEngine 执行记录持久化 — 回归测试。

覆盖：
- classify_group_message_type：各哨兵 -> 结构化类型（user/bot_reply/summary/pending/error/task_assign）
- GroupMessage/BotGroupMessage.to_dict：新增 msg_type，且保留原 content（向后兼容）
- SQLAlchemyGroupChatRepository.add_message：未指定时自动推断 msg_type
- WorkflowEngine._persist_execution / get_execution_async / _execution_from_dict
"""
from __future__ import annotations

import pytest

from app.domain.bots import GroupMessage, classify_group_message_type
from app.infrastructure.bots_impl import SQLAlchemyGroupChatRepository
from app.models.bot import BotGroupMessage
from app.services.ai.agent.workflow_engine import (
    WorkflowEngine,
    WorkflowExecution,
    WorkflowStage,
    WorkflowStatus,
)


# ════════════════════════════════════════════════════════════
# P2-25：结构化消息类型
# ════════════════════════════════════════════════════════════

@pytest.mark.parametrize("sender,content,expected", [
    ("user", "你好", "user"),
    ("user", "⏳ 什么内容", "user"),  # 用户发言不因哨兵误判
    ("bot", "正常回复", "bot_reply"),
    ("bot", "⏳ Chief 正在组织团队…", "pending"),
    ("bot", "⏳ 触发自主派单频率限制，请 1 分钟后再试。", "pending"),
    ("bot", "⏳ 上一位自主派单任务进行中，请稍候。", "pending"),
    ("bot", "【汇总】以下是专家结论", "summary"),
    ("bot", "❌ Chief 不可用，无法组织团队", "error"),
    ("bot", "❌ 未找到可用专家执行该子任务。", "error"),
    ("bot", "（营养专家 执行失败：Provider timeout）", "error"),
    ("bot", "【任务分配（第2次）】\n1. 综合专家", "task_assign"),
    ("bot", "【GitHub供给】团队暂无可用专家，尝试招募", "bot_reply"),
])
def test_classify_group_message_type(sender: str, content: str, expected: str):
    assert classify_group_message_type(sender, content) == expected


def test_group_message_to_dict_derives_msg_type_and_keeps_content():
    m = GroupMessage(group_id=1, sender_type="bot", content="【汇总】结论")
    d = m.to_dict()
    assert d["msg_type"] == "summary"
    # 向后兼容：content 保留原始哨兵，不因 msg_type 改写
    assert d["content"] == "【汇总】结论"


def test_group_message_to_dict_explicit_msg_type_wins():
    m = GroupMessage(group_id=1, sender_type="bot", content="【汇总】", msg_type="bot_reply")
    assert m.to_dict()["msg_type"] == "bot_reply"


def test_bot_group_message_to_dict_msg_type_inferred():
    m = BotGroupMessage(group_id=1, sender_type="bot", content="⏳ 派单中")
    d = m.to_dict()
    assert d["msg_type"] == "pending"
    assert d["content"] == "⏳ 派单中"


async def test_add_message_derives_msg_type():
    db = _FakeDb()
    repo = SQLAlchemyGroupChatRepository(db)
    m = await repo.add_message(group_id=1, sender_type="bot", content="【汇总】结论")
    assert m.msg_type == "summary"
    assert m.to_dict()["msg_type"] == "summary"

    # 显式指定 msg_type 优先于哨兵推断
    m2 = await repo.add_message(group_id=1, sender_type="bot", content="【汇总】", msg_type="bot_reply")
    assert m2.msg_type == "bot_reply"

    # 用户消息恒为 user
    m3 = await repo.add_message(group_id=1, sender_type="user", content="【汇总】?")
    assert m3.msg_type == "user"


# ════════════════════════════════════════════════════════════
# P1-4：WorkflowEngine 执行记录持久化
# ════════════════════════════════════════════════════════════

def test_execution_from_dict_roundtrip():
    d = {
        "execution_id": "wf-x",
        "workflow_type": "formula_design",
        "user_query": "q",
        "status": "completed",
        "total_latency_ms": 12.3,
        "final_response": "答案",
        "stages": [
            {"stage": "rag_retrieve", "success": True, "latency_ms": 1.0, "error": None},
        ],
    }
    e = WorkflowEngine._execution_from_dict(d)
    assert e is not None
    assert e.execution_id == "wf-x"
    assert e.status == WorkflowStatus.COMPLETED
    assert e.final_response == "答案"
    assert len(e.stages) == 1
    assert e.stages[0].stage == WorkflowStage.RAG_RETRIEVE
    assert e.stages[0].success is True


async def test_persist_execution_writes_row():
    db = _FakeDb()
    eng = WorkflowEngine.__new__(WorkflowEngine)
    eng._executions = {}
    exec_ = WorkflowExecution(
        execution_id="wf-1", workflow_type="formula_design", user_query="q",
        status=WorkflowStatus.COMPLETED, final_response="ans", total_latency_ms=5.0,
    )
    await eng._persist_execution(exec_, {"db": db, "user_id": 7, "tenant_id": 3})
    assert len(db.added) == 1
    row = db.added[0]
    assert row.execution_id == "wf-1"
    assert row.workflow_type == "formula_design"
    assert row.user_id == 7
    assert row.tenant_id == 3
    assert row.status == "completed"
    assert row.output_json["execution_id"] == "wf-1"


async def test_persist_execution_no_db_noop():
    eng = WorkflowEngine.__new__(WorkflowEngine)
    eng._executions = {}
    exec_ = WorkflowExecution(execution_id="wf-2", workflow_type="x", user_query="q")
    # 无 db：静默跳过，不抛
    await eng._persist_execution(exec_, {})
    assert eng._executions == {}


async def test_get_execution_async_memory_hit():
    eng = WorkflowEngine.__new__(WorkflowEngine)
    eng._executions = {}
    exec_ = WorkflowExecution(execution_id="wf-3", workflow_type="x", user_query="q")
    eng._executions["wf-3"] = exec_
    assert await eng.get_execution_async("wf-3") is exec_


async def test_get_execution_async_db_fallback(monkeypatch):
    from app.core.database import session as session_mod
    eng = WorkflowEngine.__new__(WorkflowEngine)
    eng._executions = {}

    row = type("R", (), {
        "output_json": {
            "execution_id": "wf-4",
            "workflow_type": "formula_design",
            "user_query": "q",
            "status": "failed",
            "total_latency_ms": 2.0,
            "final_response": "",
            "stages": [],
        }
    })()

    class _Res:
        def scalar_one_or_none(self):
            return row

    class _FakeSession:
        async def execute(self, *a, **k):
            return _Res()

    class _FakeCM:
        async def __aenter__(self):
            return _FakeSession()

        async def __aexit__(self, *a):
            return False

    monkeypatch.setattr(session_mod, "async_session_factory", lambda: _FakeCM())
    e = await eng.get_execution_async("wf-4")
    assert e is not None
    assert e.execution_id == "wf-4"
    assert e.status == WorkflowStatus.FAILED
    assert eng._executions["wf-4"] is e  # 已缓存回内存


async def test_get_execution_async_db_miss_returns_none(monkeypatch):
    from app.core.database import session as session_mod
    eng = WorkflowEngine.__new__(WorkflowEngine)
    eng._executions = {}

    class _Res:
        def scalar_one_or_none(self):
            return None

    class _FakeSession:
        async def execute(self, *a, **k):
            return _Res()

    class _FakeCM:
        async def __aenter__(self):
            return _FakeSession()

        async def __aexit__(self, *a):
            return False

    monkeypatch.setattr(session_mod, "async_session_factory", lambda: _FakeCM())
    assert await eng.get_execution_async("wf-missing") is None


# ── 测试辅助 ────────────────────────────────────────────────────────────

class _FakeDb:
    """伪 AsyncSession：捕获 add/commit/flush/refresh/execute。"""

    def __init__(self):
        self.added: list = []
        self.committed = False

    def add(self, obj):
        self.added.append(obj)

    async def commit(self):
        self.committed = True

    async def flush(self):
        pass

    async def refresh(self, obj):
        pass

    async def execute(self, *a, **k):
        class _R:
            def scalar_one_or_none(self):
                return None
        return _R()
