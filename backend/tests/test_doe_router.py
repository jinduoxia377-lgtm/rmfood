"""
DOE 路由层测试（TestClient + 依赖覆盖）。

覆盖：
- 鉴权强制：未认证 GET /api/v1/doe/health、/api/v1/doe/formulas → 401
- 认证后（依赖覆盖 CurrentUser）：
    /api/v1/doe/health → 200，返回 status/supported_designs/features
    /api/v1/doe/formulas → 200，返回 status/formulas(id,name,ingredients)
    POST /api/v1/doe/bbd → 200，返回 status/design_type/total_runs(3因子=18)

说明：TestClient 不使用上下文管理器（不触发 lifespan），避免启动期 DB 连接依赖；
     数据库相关端点（/doe/formulas）通过覆盖 get_db 提供受控数据，保持测试确定性。
"""
import types

import pytest
from fastapi.testclient import TestClient

from app.api.deps import get_current_active_user
from app.core.database.session import get_db


@pytest.fixture(scope="module")
def doe_app():
    """复用 app.main 已构建的完整应用（doe 路由经 router_registry 注册到 /api/v1/doe）。

    直接复用模块级 app（app.main 在 import 时执行 create_app()），避免重复构建
    全套中间件/懒加载路由带来的巨大开销。
    """
    from app.main import app as built_app
    return built_app


@pytest.fixture()
def clean_app(doe_app):
    """每个测试前清空依赖覆盖，保证隔离。"""
    doe_app.dependency_overrides.clear()
    yield doe_app
    doe_app.dependency_overrides.clear()


def _mock_user():
    return types.SimpleNamespace(
        id=1,
        username="test_researcher",
        email="test@example.com",
        role="researcher",
        is_active=True,
    )


def _install_auth(app):
    """用依赖覆盖绕过 JWT，模拟已认证用户。"""
    async def mock_current_user():
        return _mock_user()
    app.dependency_overrides[get_current_active_user] = mock_current_user


# ═══════════════════════════════════════════
# 鉴权强制（未认证 → 401）
# ═══════════════════════════════════════════

def test_doe_health_unauthenticated_401(clean_app):
    client = TestClient(clean_app)
    r = client.get("/api/v1/doe/health")
    assert r.status_code == 401, f"未认证访问 health 应 401，实际 {r.status_code}"


def test_doe_formulas_unauthenticated_401(clean_app):
    client = TestClient(clean_app)
    r = client.get("/api/v1/doe/formulas")
    assert r.status_code == 401, f"未认证访问 formulas 应 401，实际 {r.status_code}"


# ═══════════════════════════════════════════
# 认证后响应形状
# ═══════════════════════════════════════════

def test_doe_health_authenticated_200(clean_app):
    _install_auth(clean_app)
    client = TestClient(clean_app)
    r = client.get("/api/v1/doe/health")
    assert r.status_code == 200, f"认证后 health 应 200，实际 {r.status_code}"
    data = r.json()
    assert data["status"] == "healthy"
    assert isinstance(data["supported_designs"], list)
    assert {"ccd", "bbd", "mixture"} <= set(data["supported_designs"])
    assert isinstance(data["features"], list)
    assert "response_surface_fit" in data["features"]
    assert "timestamp" in data


class _FakeResult:
    def __init__(self, rows):
        self._rows = rows

    def fetchall(self):
        return self._rows


class _FakeSession:
    """受控假会话：execute 返回预置行（元组），不触达真实 DB。"""
    def __init__(self, rows):
        self._rows = rows

    async def execute(self, *args, **kwargs):
        return _FakeResult(self._rows)

    async def commit(self):
        pass

    async def flush(self):
        pass

    async def rollback(self):
        pass


def test_doe_formulas_authenticated_shape(clean_app):
    _install_auth(clean_app)

    # 模拟 formula_ingredients JOIN 返回的真实行： (formula_id, name, ingredient_name, percentage)
    rows = [
        (1, "滋养配方", "人参", 30.0),
        (1, "滋养配方", "枸杞", 20.0),
        (2, "养气配方", "黄芪", 50.0),
    ]

    async def fake_get_db():
        yield _FakeSession(rows)

    clean_app.dependency_overrides[get_db] = fake_get_db

    client = TestClient(clean_app)
    r = client.get("/api/v1/doe/formulas")
    assert r.status_code == 200, f"认证后 formulas 应 200，实际 {r.status_code}"
    data = r.json()
    assert data["status"] == "ok"
    assert data["total"] == 2
    assert len(data["formulas"]) == 2

    f0 = data["formulas"][0]
    assert f0["id"] == 1
    assert f0["name"] == "滋养配方"
    assert "ingredients" in f0
    for ing in f0["ingredients"]:
        assert "name" in ing
        assert "percentage" in ing

    # 每个配方都含 id/name
    for f in data["formulas"]:
        assert "id" in f and "name" in f


def test_doe_bbd_authenticated_total_runs(clean_app):
    _install_auth(clean_app)
    client = TestClient(clean_app)
    body = {
        "factors": [
            {"name": "A", "low": 0.0, "high": 1.0},
            {"name": "B", "low": 0.0, "high": 1.0},
            {"name": "C", "low": 0.0, "high": 1.0},
        ],
        "n_center_points": 6,
    }
    r = client.post("/api/v1/doe/bbd", json=body)
    assert r.status_code == 200, f"认证后 bbd 应 200，实际 {r.status_code}"
    data = r.json()
    assert data["status"] == "ok"
    assert data["design_type"] == "bbd"
    assert data["total_runs"] == 18, "3 因子 BBD + 6 中心点应为 18 运行"
    assert len(data["runs"]) == 18


# ═══════════════════════════════════════════
# 设计请求因子/组分数量校验（修复 3）
# ═══════════════════════════════════════════

def test_doe_mixture_empty_components_422(clean_app):
    """回归（修复 3）：MixtureDesignRequest.components 应要求 2~8 个组分。"""
    _install_auth(clean_app)
    client = TestClient(clean_app)
    r = client.post("/api/v1/doe/mixture", json={"components": []})
    assert r.status_code == 422, f"空 components 应 422，实际 {r.status_code}"


def test_doe_ccd_single_factor_422(clean_app):
    """回归（修复 3）：CCDDesignRequest.factors 应要求 2~8 个因子。"""
    _install_auth(clean_app)
    client = TestClient(clean_app)
    body = {"factors": [{"name": "A", "low": 0.0, "high": 1.0}]}
    r = client.post("/api/v1/doe/ccd", json=body)
    assert r.status_code == 422, f"1 因子 CCD 应 422，实际 {r.status_code}"


def test_doe_bbd_two_factors_422(clean_app):
    """回归（修复 3）：BBDDesignRequest.factors 应要求 3~8 个因子。"""
    _install_auth(clean_app)
    client = TestClient(clean_app)
    body = {
        "factors": [
            {"name": "A", "low": 0.0, "high": 1.0},
            {"name": "B", "low": 0.0, "high": 1.0},
        ]
    }
    r = client.post("/api/v1/doe/bbd", json=body)
    assert r.status_code == 422, f"2 因子 BBD 应 422，实际 {r.status_code}"


# ═══════════════════════════════════════════
# 导入实验运行：响应参数校验（修复 4）
# ═══════════════════════════════════════════

class _Scalars:
    def __init__(self, items):
        self._items = items

    def all(self):
        return self._items


class _ExperimentResult:
    def __init__(self, experiment):
        self._experiment = experiment

    def scalar_one_or_none(self):
        return self._experiment


class _DataResult:
    """ExperimentData 查询结果：路由调用 `.scalars().all()` 取数据点。"""

    def __init__(self, data_points):
        self._data_points = data_points

    def scalars(self):
        return _Scalars(self._data_points)


class _ImportSession:
    """受控假会话：按查询实体分发预置行，不触达真实 DB。

    execute 接收 SQLAlchemy select 语句，通过 column_descriptions 的实体区分
    Experiment 与 ExperimentData 查询。
    """

    def __init__(self, experiment, data_points):
        self._experiment = experiment
        self._data_points = data_points

    async def execute(self, stmt, *args, **kwargs):
        from app.models.experiment import Experiment, ExperimentData
        entities = [cd.get("entity") for cd in getattr(stmt, "column_descriptions", [])]
        if Experiment in entities:
            return _ExperimentResult(self._experiment)
        if ExperimentData in entities:
            return _DataResult(self._data_points)
        raise AssertionError(f"未预期的查询实体：{entities}")


def _make_import_experiment():
    return types.SimpleNamespace(
        id=1,
        title="导入测试实验",
        name="导入测试实验",
        code="EXP-IMPORT-001",
        status="draft",
        # P0-2: 与 _mock_user()（id=1，有效租户 1）匹配，满足属主/租户校验
        organization_id=1,
        researcher_id=1,
    )


def _make_import_data_points():
    from datetime import datetime
    ts = datetime(2026, 1, 1, 10, 0, 0)
    return [
        types.SimpleNamespace(
            id=1, experiment_id=1, data_type="温度", data_value=25.0,
            measurement_time=ts, created_at=ts,
        ),
        types.SimpleNamespace(
            id=2, experiment_id=1, data_type="pH", data_value=7.2,
            measurement_time=ts, created_at=ts,
        ),
    ]


def _install_import_db(app, experiment, data_points):
    async def fake_get_db():
        yield _ImportSession(experiment, data_points)
    app.dependency_overrides[get_db] = fake_get_db


def test_doe_import_invalid_response_parameter_400(clean_app):
    """回归（修复 4）：显式 response_parameter 不在实验参数名内 → 400（此前静默回退）。"""
    _install_auth(clean_app)
    _install_import_db(clean_app, _make_import_experiment(), _make_import_data_points())
    client = TestClient(clean_app)

    r = client.get(
        "/api/v1/doe/experiments/1/runs",
        params={"response_parameter": "NOT_A_REAL_PARAM"},
    )
    assert r.status_code == 400, f"未知响应参数应 400，实际 {r.status_code}"
    detail = r.json()["detail"]
    assert "NOT_A_REAL_PARAM" in detail, f"detail 应提及未知参数，实际 {detail!r}"
    assert "未知响应参数" in detail


def test_doe_import_default_all_params_200(clean_app):
    """回归（修复 4）：省略 response_parameter → 200，默认返回全部参数作为响应候选。"""
    _install_auth(clean_app)
    _install_import_db(clean_app, _make_import_experiment(), _make_import_data_points())
    client = TestClient(clean_app)

    r = client.get("/api/v1/doe/experiments/1/runs")
    assert r.status_code == 200, f"省略 response_parameter 应 200，实际 {r.status_code}"
    data = r.json()
    assert data["status"] == "ok"
    assert data["experiment"]["id"] == 1
    assert {"温度", "pH"} <= set(data["response_candidates"]), data["response_candidates"]


def _make_cross_tenant_experiment():
    """跨租户实验：organization_id=2（mock 用户有效租户=1），researcher_id 非当前用户。"""
    return types.SimpleNamespace(
        id=1,
        title="跨租户实验",
        name="跨租户实验",
        code="EXP-CROSS-001",
        status="draft",
        organization_id=2,
        researcher_id=1,
    )


def test_doe_import_cross_tenant_404(clean_app):
    """P0-2：跨租户访问他人实验（organization_id 不匹配当前有效租户）→ 404（隐藏存在性）。"""
    _install_auth(clean_app)
    _install_import_db(clean_app, _make_cross_tenant_experiment(), _make_import_data_points())
    client = TestClient(clean_app)

    r = client.get("/api/v1/doe/experiments/1/runs")
    assert r.status_code == 404, f"跨租户导入应 404，实际 {r.status_code}"
    assert "不存在" in r.json()["detail"], r.json()


# ═══════════════════════════════════════════
# 逆向搜索输入校验（修复 A）：脏输入 → 400 而非 500
# ═══════════════════════════════════════════

def _inverse_search_body(**overrides):
    body = {
        "model": {
            "factors": ["A", "B"],
            "responses": ["y"],
            "coefficients": {"y": {"constant": 5.0, "A": 1.0, "B": 2.0}},
        },
        "target_values": {"y": 10.0},
    }
    body.update(overrides)
    return body


def test_doe_inverse_search_bad_bounds_400(clean_app):
    """回归（修复 A）：factor_bounds 上界<=下界 / 未知因子 / 空 target_values → 400（此前 500）。"""
    _install_auth(clean_app)
    client = TestClient(clean_app)

    # 已知因子但 lo>=hi → 400（直接命中 lo<hi 校验分支）
    r = client.post(
        "/api/v1/doe/inverse-search",
        json=_inverse_search_body(factor_bounds={"A": [10, 5]}),
    )
    assert r.status_code == 400, f"lo>=hi 边界应 400，实际 {r.status_code}"
    assert "小于等于上界" in r.json()["detail"], r.json()["detail"]

    # 任务指定场景：未知因子名 x（lo>=hi）→ 400
    r = client.post(
        "/api/v1/doe/inverse-search",
        json=_inverse_search_body(factor_bounds={"x": [10, 5]}),
    )
    assert r.status_code == 400, f"未知因子/lo>=hi 应 400，实际 {r.status_code}"

    # 空 target_values → 400
    r = client.post(
        "/api/v1/doe/inverse-search",
        json=_inverse_search_body(target_values={}),
    )
    assert r.status_code == 400, f"空 target_values 应 400，实际 {r.status_code}"


def test_doe_inverse_search_constant_factor_200(clean_app):
    """回归（本会话修复）：factor_bounds 含常量因子（lo == hi，如种子中固定百分比的成分）应 200，
    而非被 lo<hi 严格校验 400。仅拒绝 lo > hi（严格倒置）。"""
    _install_auth(clean_app)
    client = TestClient(clean_app)

    # 常量因子 A: [5,5]（lo == hi）→ 200（引擎按固定水平解码）
    r = client.post(
        "/api/v1/doe/inverse-search",
        json=_inverse_search_body(factor_bounds={"A": [5, 5]}),
    )
    assert r.status_code == 200, f"常量因子（lo==hi）应 200，实际 {r.status_code}"
    data = r.json()
    assert data["status"] == "ok"
    assert "predicted_factors" in data

    # 严格倒置（lo > hi）仍 400
    r = client.post(
        "/api/v1/doe/inverse-search",
        json=_inverse_search_body(factor_bounds={"A": [10, 5]}),
    )
    assert r.status_code == 400, f"严格倒置（lo>hi）应 400，实际 {r.status_code}"


# ═══════════════════════════════════════════
# _candidate_enum N+1 → O(1)（修复 B）：values 分组与旧 DISTINCT 行为一致
# ═══════════════════════════════════════════

class _SeedResult:
    def __init__(self, rows):
        self._rows = rows

    def fetchall(self):
        return self._rows

    def scalar(self):
        return self._rows[0][0] if self._rows else None

    def scalar_one_or_none(self):
        return self._rows[0][0] if self._rows else None


class _SeedSession:
    """seed_from_formula 假会话：按 SQL 子串分发预置行（含 _candidate_enum 的单条 DISTINCT 查询）。"""

    def __init__(self, sql_rows):
        self._sql_rows = sql_rows  # [(子串, 行列表)]

    async def execute(self, stmt, *args, **kwargs):
        sql = getattr(stmt, "text", None) or str(stmt)
        for needle, rows in self._sql_rows:
            if needle in sql:
                return _SeedResult(rows)
        raise AssertionError(f"未预期的 SQL: {sql}")


def _make_seed_session(formula_exp_rows):
    """构造假会话；注意子串匹配顺序：experiment_id IN 必须先于 FROM experiments WHERE formula_id。"""
    agg_rows = [("感官评分", 5, 3), ("pH", 4, 2)]
    distinct_rows = [
        ("感官评分", 72.0), ("感官评分", 75.0), ("感官评分", 80.0),
        ("pH", 6.5), ("pH", 7.0),
    ]
    collect_vals = [(72.0,), (75.0,), (80.0,)]
    return _SeedSession([
        ("SELECT DISTINCT data_type, data_value", distinct_rows),
        ("COUNT(DISTINCT data_value)", agg_rows),
        ("FROM formula_ingredients", [("人参", 30.0, "g"), ("枸杞", 20.0, "g"), ("黄芪", 10.0, "g")]),
        ("SELECT name FROM formulas", [("养护配方",)]),
        ("SELECT COUNT(*) FROM experiments", [(3,)]),
        ("experiment_id IN", collect_vals),          # 配方关联实验的 _collect
        ("FROM experiments WHERE formula_id", formula_exp_rows),  # formula_exp_rows
        ("SELECT data_value FROM experiment_data", collect_vals),  # 全库 _collect
    ])


def _install_seed_db(app, session):
    async def fake_get_db():
        yield session
    app.dependency_overrides[get_db] = fake_get_db


@pytest.mark.parametrize("formula_exp_rows", [
    [(1, "code1", "title1", "name1")],  # ids 路径（配方关联实验）
    [],                                 # no-ids 路径（无配方关联实验 → 全库聚合）
], ids=["with_formula_experiments", "no_formula_experiments"])
def test_doe_seed_candidate_values_match_distinct(clean_app, formula_exp_rows):
    """回归（修复 B）：response_candidates 的 values 与旧逐行 DISTINCT 结果一致（单查询分组）。"""
    _install_auth(clean_app)
    _install_seed_db(clean_app, _make_seed_session(formula_exp_rows))
    client = TestClient(clean_app)

    r = client.get("/api/v1/doe/seed-from-formula/1", params={"response_parameter": "感官评分", "n_center": 2})
    assert r.status_code == 200, f"seed-from-formula 应 200，实际 {r.status_code}"
    data = r.json()

    cands = data["response_candidates"]
    by_name = {c["name"]: c for c in cands}
    assert [c["name"] for c in cands] == ["感官评分", "pH"], cands

    sensory = by_name["感官评分"]
    assert sensory["values"] == [72.0, 75.0, 80.0], "values 应与旧 DISTINCT 列表一致"
    assert sensory["distinct_values"] == 3
    assert sensory["total_rows"] == 5
    assert sensory["non_degenerate"] is True

    ph = by_name["pH"]
    assert ph["values"] == [6.5, 7.0]
    assert ph["distinct_values"] == 2
    assert ph["total_rows"] == 4
    assert ph["non_degenerate"] is True


# ═══════════════════════════════════════════
# 统一错误映射：引擎/DB 异常 → 结构化 500（回归）
# ═══════════════════════════════════════════

class _ExplodingEngine:
    """fit 引擎桩：fit_response_surface 抛出运行时错误。"""

    def fit_response_surface(self, *args, **kwargs):
        raise RuntimeError("boom")


def test_doe_fit_internal_error_500(clean_app, monkeypatch):
    """回归：/doe/fit 引擎异常 → 500，detail 含「内部错误」，且不泄露原始异常/堆栈。"""
    import app.api.v1.doe_router as doe_router

    _install_auth(clean_app)
    monkeypatch.setattr(doe_router, "get_doe_engine", lambda: _ExplodingEngine())

    client = TestClient(clean_app)
    body = {
        "runs": [
            {"run_id": 1, "coded_levels": {"A": -1.0, "B": -1.0}, "response_values": {"y": 1.0}},
            {"run_id": 2, "coded_levels": {"A": 1.0, "B": -1.0}, "response_values": {"y": 2.0}},
            {"run_id": 3, "coded_levels": {"A": -1.0, "B": 1.0}, "response_values": {"y": 3.0}},
            {"run_id": 4, "coded_levels": {"A": 1.0, "B": 1.0}, "response_values": {"y": 4.0}},
        ],
        "response_names": ["y"],
        "include_interaction": True,
        "include_quadratic": True,
    }
    r = client.post("/api/v1/doe/fit", json=body)
    assert r.status_code == 500, f"引擎异常应 500，实际 {r.status_code}"
    detail = r.json()["detail"]
    assert "内部错误" in detail, f"detail 应含「内部错误」，实际 {detail!r}"
    assert "boom" not in detail, "detail 不得泄露原始异常消息"
    assert "Traceback" not in detail, "detail 不得泄露堆栈"


class _ExportFakeSession:
    """导出假会话：execute 返回目标实验；flush 首次调用抛错，模拟 DB 写失败。"""

    def __init__(self, experiment):
        self._experiment = experiment
        self._flush_called = False

    async def execute(self, stmt, *args, **kwargs):
        return _ExperimentResult(self._experiment)

    def add(self, obj):
        self._added = obj

    async def flush(self):
        if not self._flush_called:
            self._flush_called = True
            raise RuntimeError("flush boom")

    async def commit(self):
        pass

    async def rollback(self):
        pass


def test_doe_export_internal_error_500(clean_app):
    """回归：/doe/experiments/export DB 写失败 → 500，detail 含「写回推荐点」。"""
    _install_auth(clean_app)

    async def fake_get_db():
        yield _ExportFakeSession(_make_import_experiment())

    clean_app.dependency_overrides[get_db] = fake_get_db

    client = TestClient(clean_app)
    body = {
        "experiment_id": 1,
        "recommendations": [
            {"run_id": 1, "coded_levels": {"A": -1.0, "B": -1.0}, "factor_levels": {"A": 1.0, "B": 2.0}},
        ],
        "note": "回归测试",
    }
    r = client.post("/api/v1/doe/experiments/export", json=body)
    assert r.status_code == 500, f"DB 写失败应 500，实际 {r.status_code}"
    detail = r.json()["detail"]
    assert "写回推荐点" in detail, f"detail 应含「写回推荐点」，实际 {detail!r}"
    assert "boom" not in detail, "detail 不得泄露原始异常消息"


class _ExportSuccessSession:
    """导出成功路径假会话：execute 返回目标实验；add 收集 ExperimentData；
    flush 为每个尚未分配 id 的新数据点分配递增 id（从 100 起）；commit 仅计数。"""

    def __init__(self, experiment):
        self._experiment = experiment
        self.added = []
        self.flush_count = 0
        self.commit_count = 0
        self._next_id = 100

    async def execute(self, stmt, *args, **kwargs):
        return _ExperimentResult(self._experiment)

    def add(self, obj):
        self.added.append(obj)

    async def flush(self):
        self.flush_count += 1
        for dp in self.added:
            if getattr(dp, "id", None) is None:
                dp.id = self._next_id
                self._next_id += 1

    async def commit(self):
        self.commit_count += 1

    async def rollback(self):
        pass


def _install_export_success_db(app, session):
    async def fake_get_db():
        yield session
    app.dependency_overrides[get_db] = fake_get_db


def test_doe_export_success_writes_points(clean_app):
    """成功路径：/doe/experiments/export 把推荐点写回 experiment_data。

    覆盖：
    - 每个推荐点 × 每个因子 = 一条 ExperimentData（rec1: A,B；rec2: A,C → 共 4 条）
    - flush 为每条分配递增 id（从 100 起），commit 恰一次
    - 返回 created_data_points / data_point_ids；notes 含「DOE 主动学习推荐 #{run_id}」与 note
    - 非数值因子值（如 "abc"）→ data_value=None（float() 的 ValueError/TypeError 被捕获）
    """
    from app.models.experiment import ExperimentData

    _install_auth(clean_app)

    # 1) 主成功路径：2 条推荐 → 4 条数据点（rec1: A,B；rec2: A,C）
    session = _ExportSuccessSession(_make_import_experiment())
    _install_export_success_db(clean_app, session)
    client = TestClient(clean_app)

    body = {
        "experiment_id": 1,
        "recommendations": [
            {"run_id": 1, "factor_levels": {"A": 10.0, "B": 20.0}},
            {"run_id": 2, "factor_levels": {"A": 15.0, "C": 5.0}},
        ],
        "note": "test",
    }
    r = client.post("/api/v1/doe/experiments/export", json=body)
    assert r.status_code == 200, f"导出成功应 200，实际 {r.status_code}"
    data = r.json()
    assert data["status"] == "ok"
    assert data["experiment_id"] == 1
    # rec1(A,B) + rec2(A,C) = 4 条因子条目 → 4 条数据点
    assert data["created_data_points"] == 4, f"应为 4 条数据点，实际 {data}"
    assert len(data["data_point_ids"]) == 4, data
    assert data["data_point_ids"] == [100, 101, 102, 103], data

    # 假会话侧：add 收集 4 条；flush 每 add 一条调用一次；commit 恰一次
    assert session.flush_count == 4, f"flush 应为 4 次，实际 {session.flush_count}"
    assert session.commit_count == 1, f"commit 应为 1 次，实际 {session.commit_count}"
    added = session.added
    assert len(added) == 4, f"应 add 4 条 ExperimentData，实际 {len(added)}"

    # 按插入顺序校验内容（data_type/data_value/experiment_id/unit/notes）
    expect = [
        ("A", 10.0, 1, "DOE 主动学习推荐 #1。test"),
        ("B", 20.0, 1, "DOE 主动学习推荐 #1。test"),
        ("A", 15.0, 2, "DOE 主动学习推荐 #2。test"),
        ("C", 5.0, 2, "DOE 主动学习推荐 #2。test"),
    ]
    for dp, (dtype, dval, run_id, notes) in zip(added, expect):
        assert isinstance(dp, ExperimentData), type(dp)
        assert dp.experiment_id == 1
        assert dp.data_type == dtype
        assert dp.data_value == dval
        assert dp.unit == "actual"
        assert dp.notes == notes, f"notes 应 {notes!r}，实际 {dp.notes!r}"
        assert f"DOE 主动学习推荐 #{run_id}" in dp.notes, dp.notes
        assert "test" in dp.notes, dp.notes

    # 2) 非数值因子值 → data_value=None（float() 抛 ValueError 被捕获）
    session2 = _ExportSuccessSession(_make_import_experiment())
    _install_export_success_db(clean_app, session2)
    r2 = client.post("/api/v1/doe/experiments/export", json={
        "experiment_id": 1,
        "recommendations": [
            {"run_id": 3, "factor_levels": {"A": "abc", "B": 7.5}},
        ],
        "note": "nonnum",
    })
    assert r2.status_code == 200, f"非数值因子应 200，实际 {r2.status_code}"
    data2 = r2.json()
    assert data2["created_data_points"] == 2, data2
    assert len(session2.added) == 2
    by_type = {dp.data_type: dp for dp in session2.added}
    assert by_type["A"].data_value is None, "非数值 'abc' 应映射为 None"
    assert by_type["B"].data_value == 7.5


# ═══════════════════════════════════════════
# 200 成功路径（happy path）：CCD / 混料 / 主动学习 / 导入 / 种子
# ═══════════════════════════════════════════

def test_doe_ccd_authenticated_total_runs(clean_app):
    """CCD 生成成功路径：2 因子 + 6 中心点 → 2^2 + 2*2 + 6 = 14 次运行。"""
    _install_auth(clean_app)
    client = TestClient(clean_app)
    body = {
        "factors": [
            {"name": "A", "low": 0.0, "high": 1.0},
            {"name": "B", "low": 0.0, "high": 1.0},
        ],
        "n_center_points": 6,
    }
    r = client.post("/api/v1/doe/ccd", json=body)
    assert r.status_code == 200, f"认证后 ccd 应 200，实际 {r.status_code}"
    data = r.json()
    assert data["status"] == "ok"
    assert data["design_type"] == "ccd"
    assert data["total_runs"] == 14, "2 因子 CCD（4 角点 + 4 轴点 + 6 中心点）应为 14 运行"
    assert len(data["runs"]) == 14
    for run in data["runs"]:
        assert "run_id" in run
        assert "coded_levels" in run
        assert "factor_levels" in run


def test_doe_mixture_authenticated_total_runs(clean_app):
    """混料 lattice 生成成功路径：3 组分二阶 Simplex Lattice → {3,2}=6 个点。"""
    _install_auth(clean_app)
    client = TestClient(clean_app)
    body = {
        "components": [
            {"name": "X", "lower": 0.0, "upper": 1.0},
            {"name": "Y", "lower": 0.0, "upper": 1.0},
            {"name": "Z", "lower": 0.0, "upper": 1.0},
        ],
        "design_type": "lattice",
        "degree": 2,
    }
    r = client.post("/api/v1/doe/mixture", json=body)
    assert r.status_code == 200, f"认证后 mixture 应 200，实际 {r.status_code}"
    data = r.json()
    assert data["status"] == "ok"
    # 路由原样回显请求 design_type（"lattice"），非引擎枚举 "mixture_lattice"
    assert data["design_type"] == "lattice"
    assert data["total_runs"] == 6, "3 组分二阶 Simplex Lattice 应为 6 个点"
    assert len(data["runs"]) == 6
    for run in data["runs"]:
        assert "run_id" in run
        assert "coded_levels" in run
        assert "factor_levels" in run
    # 组分比例之和约为 1
    for run in data["runs"]:
        assert abs(sum(run["coded_levels"].values()) - 1.0) < 1e-6, run["coded_levels"]


def test_doe_active_learning_authenticated_200(clean_app):
    """主动学习成功路径：4 个 2 因子已运行 + 3 推荐 → 200，返回 3 个推荐点。"""
    _install_auth(clean_app)
    client = TestClient(clean_app)
    body = {
        "existing_runs": [
            {"coded_levels": {"A": -1.0, "B": -1.0}, "response_values": {"y": 1.0}},
            {"coded_levels": {"A": 1.0, "B": -1.0}, "response_values": {"y": 2.0}},
            {"coded_levels": {"A": -1.0, "B": 1.0}, "response_values": {"y": 3.0}},
            {"coded_levels": {"A": 1.0, "B": 1.0}, "response_values": {"y": 4.0}},
        ],
        "n_recommend": 3,
    }
    r = client.post("/api/v1/doe/active-learning", json=body)
    assert r.status_code == 200, f"认证后 active-learning 应 200，实际 {r.status_code}"
    data = r.json()
    assert data["status"] == "ok"
    assert data["strategy"] == "gap_based"
    assert data["n_recommend"] == 3
    recs = data["recommendations"]
    assert isinstance(recs, list)
    assert len(recs) == 3, f"应推荐 3 个点，实际 {len(recs)}"
    for rec in recs:
        assert "run_id" in rec
        assert "coded_levels" in rec
        assert "factor_levels" in rec


def test_doe_import_authenticated_200(clean_app):
    """导入实验运行成功路径：默认响应候选全参数；指定响应时 factors 非空。"""
    _install_auth(clean_app)
    _install_import_db(clean_app, _make_import_experiment(), _make_import_data_points())
    client = TestClient(clean_app)

    # 1) 默认（省略 response_parameter）：所有参数都是响应候选 → factors 为空（按设计）
    r = client.get("/api/v1/doe/experiments/1/runs")
    assert r.status_code == 200, f"省略 response_parameter 应 200，实际 {r.status_code}"
    data = r.json()
    assert data["status"] == "ok"
    assert data["experiment"]["id"] == 1
    assert data["runs"], "runs 应为非空"
    assert data["response_candidates"], "response_candidates 应为非空"
    assert set(data["response_candidates"]) == {"温度", "pH"}, data["response_candidates"]
    for run in data["runs"]:
        assert "run_id" in run
        assert "coded_levels" in run
        assert "response_values" in run
    assert isinstance(data["factors"], list)
    assert data["all_parameters"] and set(data["all_parameters"]) == {"温度", "pH"}

    # 2) 指定 response_parameter：把非响应参数当作因子 → factors 非空（自变量）
    r2 = client.get(
        "/api/v1/doe/experiments/1/runs",
        params={"response_parameter": "温度"},
    )
    assert r2.status_code == 200, f"指定 response_parameter 应 200，实际 {r2.status_code}"
    data2 = r2.json()
    assert data2["status"] == "ok"
    assert data2["factors"], "指定响应后 factors（非响应参数）应为非空"
    assert set(data2["response_candidates"]) == {"温度"}, data2["response_candidates"]
    for run in data2["runs"]:
        assert "coded_levels" in run
        assert "response_values" in run


def test_doe_seed_from_formula_authenticated_200(clean_app):
    """种子生成成功路径：真实配方成分占比 → 种子运行；degenerate 为 bool。"""
    _install_auth(clean_app)
    _install_seed_db(clean_app, _make_seed_session([(1, "code1", "title1", "name1")]))
    client = TestClient(clean_app)

    r = client.get(
        "/api/v1/doe/seed-from-formula/1",
        params={"response_parameter": "感官评分", "n_center": 2},
    )
    assert r.status_code == 200, f"seed-from-formula 应 200，实际 {r.status_code}"
    data = r.json()
    assert data["status"] == "ok"
    assert data["runs"], "种子 runs 应为非空"
    assert data["response_candidates"], "response_candidates 应为非空"
    assert isinstance(data["degenerate"], bool), "degenerate 应为布尔"
    assert "warning" in data
    if data["degenerate"]:
        assert data["warning"], "degenerate 为真时 warning 应非空"
    assert data["total_runs"] == len(data["runs"])
    for run in data["runs"]:
        assert "coded_levels" in run
        assert "factor_levels" in run
        assert "response_values" in run


# ═══════════════════════════════════════════
# 多响应拟合（/doe/fit）：每个响应独立成模型
# ═══════════════════════════════════════════

def _multi_response_fit_body():
    """/doe/fit 多响应请求体：4 角点 + 1 中心点，y1/y2 为不同线性函数。"""
    combos = [(-1.0, -1.0), (1.0, -1.0), (-1.0, 1.0), (1.0, 1.0), (0.0, 0.0)]
    runs = []
    for i, (x1, x2) in enumerate(combos):
        runs.append({
            "run_id": i + 1,
            "coded_levels": {"A": x1, "B": x2},
            "factor_levels": {"A": x1, "B": x2},
            "response_values": {
                "y1": 3.0 + 2.0 * x1 + x2,
                "y2": 5.0 - x1 + 2.0 * x2,
            },
        })
    return {
        "runs": runs,
        "response_names": ["y1", "y2"],
        "include_interaction": True,
        "include_quadratic": False,
    }


def test_doe_fit_multi_response_isolated(clean_app):
    """多响应 /doe/fit：返回独立模型，各模型 responses 只含单一响应名。"""
    _install_auth(clean_app)
    client = TestClient(clean_app)
    r = client.post("/api/v1/doe/fit", json=_multi_response_fit_body())
    assert r.status_code == 200, f"多响应拟合应 200，实际 {r.status_code}"
    data = r.json()
    assert data["status"] == "ok"

    models = data["models"]
    assert len(models) == 2, f"应返回 2 个模型，实际 {len(models)}"

    # 每个模型只含单一响应名；两个模型分别对应 y1 / y2（互不相同）
    resp_of = [m["responses"] for m in models]
    assert all(len(resps) == 1 for resps in resp_of), f"模型应各含单一响应：{resp_of}"
    assert {resps[0] for resps in resp_of} == {"y1", "y2"}, f"两个模型应覆盖 y1/y2：{resp_of}"
    assert len({resps[0] for resps in resp_of}) == 2, f"两个模型的响应应互不相同：{resp_of}"
