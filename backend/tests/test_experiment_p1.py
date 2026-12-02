"""
Experiment P1 回归测试（task-32）
- 跨租户 404（doe import/export 已在 test_doe_router.py 覆盖端点级）
- complete 数据落库（results/conclusions/recommendations）
- 分页 total 基于租户 SQL 过滤（organization_id 前置到 WHERE）
- NULL researcher 属主校验（不能因 NULL 跳过 → 403/404）
- create_experiment 写入 organization_id
"""
import asyncio
import types

import pytest
from fastapi import HTTPException

from app.api.experiments import ensure_experiment_tenant_access
from app.schemas.experiment import CompleteExperimentRequest, ExperimentCreate
from app.services.experiment_service import ExperimentService


# ── 基础构造 ──────────────────────────────────────────────

def _mk_user(uid=1, role="researcher", org=1):
    return types.SimpleNamespace(id=uid, role=role, organization_id=org)


def _mk_exp(org=1, researcher=1, **kw):
    base = {"id": 1, "organization_id": org, "researcher_id": researcher}
    base.update(kw)
    return types.SimpleNamespace(**base)


class _FakeDb:
    """假会话：仅实现 get（返回预设 org 或 None）。"""

    def __init__(self, org_obj=None):
        self._org = org_obj

    async def get(self, model, key):
        return self._org


def _mk_org(owner_id):
    return types.SimpleNamespace(owner_id=owner_id)


# ── 属主/租户校验（ensure_experiment_tenant_access）──────

def test_null_researcher_same_org_non_owner_403():
    """researcher_id=NULL（同租户）+ 非 admin/非 owner → 403（不能因 NULL 跳过）。"""
    db = _FakeDb()  # 无 org → 非 owner
    exp = _mk_exp(org=1, researcher=None)
    user = _mk_user(uid=1, role="researcher", org=1)
    with pytest.raises(HTTPException) as ei:
        asyncio.run(ensure_experiment_tenant_access(db, exp, user))
    assert ei.value.status_code == 403, f"应 403，实际 {ei.value.status_code}"


def test_null_researcher_cross_org_404():
    """researcher_id=NULL + organization_id 不匹配当前租户 → 404（跨租户隐藏存在性）。"""
    db = _FakeDb()
    exp = _mk_exp(org=2, researcher=None)
    user = _mk_user(uid=1, role="researcher", org=1)
    with pytest.raises(HTTPException) as ei:
        asyncio.run(ensure_experiment_tenant_access(db, exp, user))
    assert ei.value.status_code == 404, f"应 404，实际 {ei.value.status_code}"


def test_matching_researcher_pass():
    """researcher_id == user.id（同租户）→ 通过。"""
    db = _FakeDb()
    exp = _mk_exp(org=1, researcher=7)
    user = _mk_user(uid=7, role="researcher", org=1)
    asyncio.run(ensure_experiment_tenant_access(db, exp, user))  # 不抛异常


def test_admin_pass_cross_researcher():
    """ADMIN 可访问同租户任意研究者实验。"""
    db = _FakeDb()
    exp = _mk_exp(org=1, researcher=99)
    user = _mk_user(uid=1, role="admin", org=1)
    asyncio.run(ensure_experiment_tenant_access(db, exp, user))


def test_org_owner_pass_cross_researcher():
    """org owner 可访问同租户任意研究者实验。"""
    db = _FakeDb(_mk_org(owner_id=5))
    exp = _mk_exp(org=1, researcher=99)
    user = _mk_user(uid=5, role="researcher", org=1)
    asyncio.run(ensure_experiment_tenant_access(db, exp, user))


def test_other_researcher_same_org_403():
    """同租户但 researcher 为他人且非 admin/owner → 403。"""
    db = _FakeDb()
    exp = _mk_exp(org=1, researcher=99)
    user = _mk_user(uid=1, role="researcher", org=1)
    with pytest.raises(HTTPException) as ei:
        asyncio.run(ensure_experiment_tenant_access(db, exp, user))
    assert ei.value.status_code == 403


# ── 服务层：create 写入 organization_id ──────────────────

class _CreateFakeDb:
    """create_experiment 假会话：_generate_experiment_code 被 monkeypatch，无需 execute。"""

    def __init__(self):
        self.added = []
        self.flush_count = 0

    def add(self, obj):
        self.added.append(obj)

    async def flush(self):
        self.flush_count += 1


def test_create_experiment_sets_organization_id(monkeypatch):
    """P0-2：create_experiment 写入 organization_id，否则列表按租户过滤后不可见。"""
    from app.models.experiment import Experiment

    db = _CreateFakeDb()
    svc = ExperimentService(db)

    async def _fake_code():
        return "EXP-TEST-0001"

    monkeypatch.setattr(svc, "_generate_experiment_code", _fake_code)

    data = ExperimentCreate(title="P1 创建可见性测试")
    exp = asyncio.run(svc.create_experiment(data, researcher_id=3, organization_id=5))
    assert exp.organization_id == 5, f"organization_id 应 5，实际 {exp.organization_id}"
    assert exp.researcher_id == 3


# ── 服务层：complete 数据落库 ────────────────────────────

class _FakeResult:
    def __init__(self, value):
        self._v = value

    def scalar_one_or_none(self):
        return self._v

    def scalar(self):
        return self._v

    def all(self):
        return []


class _CompleteFakeDb:
    """complete_experiment 假会话：get_experiment 返回预设实验，add/flush/commit 计数。"""

    def __init__(self, experiment):
        self._experiment = experiment
        self.added = []
        self.flush_count = 0
        self.commit_count = 0

    async def execute(self, stmt, *args, **kwargs):
        return _FakeResult(self._experiment)

    def add(self, obj):
        self.added.append(obj)

    async def flush(self):
        self.flush_count += 1

    async def commit(self):
        self.commit_count += 1


def test_complete_experiment_persists_fields():
    """P1：complete 从 JSON body 读 results/conclusions/recommendations 并落库。"""
    from app.models.enums import ExperimentStatus

    exp = types.SimpleNamespace(
        status=ExperimentStatus.IN_PROGRESS,
        results=None, conclusions=None, recommendations=None,
    )
    db = _CompleteFakeDb(exp)
    svc = ExperimentService(db)

    payload = CompleteExperimentRequest(
        results={"yield": 0.85}, conclusions="配方 A 优", recommendations="优化配方 B"
    )
    out = asyncio.run(svc.complete_experiment(
        1, payload.results, payload.conclusions, payload.recommendations, user_id=7,
    ))
    assert out.status == ExperimentStatus.COMPLETED
    assert out.results == {"yield": 0.85}, f"results 应落库，实际 {out.results}"
    assert out.conclusions == "配方 A 优"
    assert out.recommendations == "优化配方 B"
    assert db.commit_count == 1, "complete 应显式 commit 一次"


# ── 服务层：列表租户过滤前置到 SQL WHERE ─────────────────

class _ListFakeDb:
    """list_experiments 假会话：捕获所有 execute 的 statement。"""

    def __init__(self, experiments, total):
        self._experiments = experiments
        self._total = total
        self.statements = []

    async def execute(self, stmt, *args, **kwargs):
        self.statements.append(stmt)
        # 第二个 execute 是 count；第一个是 select。区分：count 无 .all() 用法，select 用 .scalars()。
        # 简化：按调用顺序 —— 先 count，后 select。
        if len(self.statements) == 1:
            return _FakeResult(self._total)
        return _FakeListResult(self._experiments)


class _FakeListResult:
    def __init__(self, items):
        self._items = items

    def scalars(self):
        return _FakeScalars(self._items)


class _FakeScalars:
    def __init__(self, items):
        self._items = items

    def all(self):
        return self._items


def test_list_experiments_applies_org_filter():
    """P1：list_experiments(organization_id=X) 将租户条件前置到 SQL WHERE（分页前）。"""
    from app.models.experiment import Experiment

    exp = _mk_exp(org=5, researcher=3)
    db = _ListFakeDb([exp], total=1)
    svc = ExperimentService(db)

    items, total = asyncio.run(svc.list_experiments(organization_id=5))
    assert total == 1
    assert len(items) == 1

    # 至少一个 statement 的 WHERE 含 organization_id（租户过滤在 SQL 层）
    sql_hits = [str(s) for s in db.statements if "organization_id" in str(s)]
    assert sql_hits, "list 查询应包含 organization_id WHERE 条件"


# ── 契约：ExperimentListResponse 含 PaginatedResponse 字段 ──

def test_list_response_shape():
    """P1：ExperimentListResponse 含 success/data/items/pagination/timestamp。"""
    from app.schemas.experiment import ExperimentListResponse

    resp = ExperimentListResponse(
        data=[], items=[], total=0, page=1, page_size=20,
        pagination={"page": 1, "pageSize": 20, "total": 0, "totalPages": 0,
                    "hasNext": False, "hasPrev": False},
        timestamp="2026-11-05T00:00:00+00:00",
    )
    d = resp.model_dump()
    assert d["success"] is True
    assert "data" in d and "items" in d and "pagination" in d and "timestamp" in d
