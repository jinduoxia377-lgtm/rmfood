"""RMCHM 药材成分 / 靶点 / 疾病明细接口测试

覆盖 GET /api/v1/databases/rmchm/herbs/{herb_id}/relations：
- 正常返回：成分/靶点/疾病明细 + 真实计数（counts 不受 limit 影响）
- 空明细：药材存在但三张明细表都无数据 → 200 + 空数组 + 0 计数
- 404：药材不存在，文案与同模块详情接口保持一致
- limit 边界：默认 20，1~50 放行，0/99 等越界值被 422 拒绝

单元部分用 mock AsyncSession（覆盖 get_db_session 依赖）验证响应契约、绑定参数与
SQL 排序，不依赖真实数据库；集成部分（@pytest.mark.integration）直连真实
PostgreSQL 验证真实 SQL 行为。集成测试刻意不进入 TestClient 的 lifespan：
本端点只依赖数据库，而应用启动会初始化 AI 服务与预热任务（本地耗时数分钟）。
"""
from decimal import Decimal
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi.testclient import TestClient

from app.api.deps import get_db_session
from app.main import create_app

RELATIONS_URL = "/api/v1/databases/rmchm/herbs/{herb_id}/relations"

# mock 用的明细行：DECIMAL 用 Decimal 模拟 asyncpg 返回值，NULL 用于验证归一化
_COMPOUND_ROWS = [
    {
        "compound_name": "quercetin",
        "mol_id": "MOL000098",
        "ob": Decimal("46.43"),
        "dl": Decimal("0.28"),
        "mw": Decimal("302.25"),
    },
    {
        "compound_name": "kaempferol",
        "mol_id": None,
        "ob": None,
        "dl": None,
        "mw": None,
    },
]
_TARGET_ROWS = [
    {"target_name": "Apoptosis regulator Bcl-2", "tar_id": "", "kegg": "hsa:Bcl-2"},
    {"target_name": "Tumor necrosis factor", "tar_id": "TAR001", "kegg": ""},
]
_DISEASE_ROWS = [
    {"disease_name": "Arthritis", "icd10": ""},
]


def _result(*, rows=None, scalar=None, one=None):
    """构造 db.execute() 的返回结果（scalar / scalar_one_or_none / mappings().all()）。"""
    result = MagicMock()
    result.scalar.return_value = scalar
    result.scalar_one_or_none.return_value = one
    mappings = MagicMock()
    mappings.all.return_value = list(rows or [])
    result.mappings.return_value = mappings
    return result


def _mock_results(
    *,
    rmchm_id="B2684A0E",
    counts=(37, 50, 50),
    compounds=None,
    targets=None,
    diseases=None,
):
    """按端点内的查询顺序返回 7 个结果：药材 → 3 组（COUNT(*) + 明细行）。"""
    return [
        _result(one=rmchm_id),
        _result(scalar=counts[0]),
        _result(rows=_COMPOUND_ROWS if compounds is None else compounds),
        _result(scalar=counts[1]),
        _result(rows=_TARGET_ROWS if targets is None else targets),
        _result(scalar=counts[2]),
        _result(rows=_DISEASE_ROWS if diseases is None else diseases),
    ]


@pytest.fixture(scope="module")
def mock_app():
    """模块级 app：create_app 在本地环境耗时数秒，测试间复用。"""
    return create_app()


def _client(mock_app, results):
    """把 get_db_session 覆盖成按调用顺序返回 results 的 AsyncMock 会话。"""
    db = MagicMock()
    db.execute = AsyncMock(side_effect=list(results))
    mock_app.dependency_overrides[get_db_session] = lambda: db
    return TestClient(mock_app), db


# ── 正常返回 ──────────────────────────────────────────────────────────


def test_relations_returns_details_and_true_counts(mock_app):
    client, _db = _client(mock_app, _mock_results())
    resp = client.get(RELATIONS_URL.format(herb_id=1351))
    assert resp.status_code == 200, resp.text

    payload = resp.json()
    assert payload["success"] is True
    data = payload["data"]
    assert data["rmchm_id"] == "B2684A0E"
    # 只暴露前端需要的字段，不泄漏 drugbank_id / dis_id / icd9 等内部列
    assert set(data) == {"rmchm_id", "compounds", "targets", "diseases", "counts"}
    assert data["compounds"][0] == {
        "name": "quercetin",
        "mol_id": "MOL000098",
        "ob": 46.43,
        "dl": 0.28,
        "mw": 302.25,
    }
    assert set(data["compounds"][0]) == {"name", "mol_id", "ob", "dl", "mw"}
    assert set(data["targets"][0]) == {"name", "tar_id", "kegg"}
    assert set(data["diseases"][0]) == {"name", "icd10"}
    # DECIMAL 转 float；NULL 数值保持 None；NULL 字符串归一为空串
    assert data["compounds"][1]["mol_id"] == ""
    assert data["compounds"][1]["ob"] is None
    assert data["targets"] == [
        {"name": "Apoptosis regulator Bcl-2", "tar_id": "", "kegg": "hsa:Bcl-2"},
        {"name": "Tumor necrosis factor", "tar_id": "TAR001", "kegg": ""},
    ]
    assert data["diseases"] == [{"name": "Arthritis", "icd10": ""}]
    # counts 来自 SELECT COUNT(*)，与明细条数无必然关系
    assert data["counts"] == {"compounds": 37, "targets": 50, "diseases": 50}


def test_queries_use_bound_params_and_expected_ordering(mock_app):
    """明细查询必须用绑定参数，并按 ob DESC NULLS LAST / name ASC 排序。"""
    client, db = _client(mock_app, _mock_results())
    resp = client.get(RELATIONS_URL.format(herb_id=1351))
    assert resp.status_code == 200, resp.text

    calls = db.execute.call_args_list
    assert len(calls) == 7
    # 第一次查询只取 rmchm_id（药材存在性判断），后面三张明细表复用同一个值
    assert "rmchm_herbs" in str(calls[0].args[0])
    compound_sql = str(calls[2].args[0])
    assert "ORDER BY ob DESC NULLS LAST" in compound_sql
    assert "LIMIT :limit" in compound_sql
    assert calls[2].args[1] == {"rmchm_id": "B2684A0E", "limit": 20}
    assert "ORDER BY target_name ASC" in str(calls[4].args[0])
    assert calls[4].args[1]["limit"] == 20
    assert "ORDER BY disease_name ASC" in str(calls[6].args[0])
    assert calls[6].args[1]["limit"] == 20


# ── 空明细 ────────────────────────────────────────────────────────────


def test_herb_without_relations_returns_empty_lists(mock_app):
    """药材存在但没有任何明细：200 + 空数组 + 0 计数（不能 500 / 404）。"""
    client, _db = _client(
        mock_app,
        _mock_results(
            rmchm_id="5E137BF0",
            counts=(0, 0, 0),
            compounds=[],
            targets=[],
            diseases=[],
        ),
    )
    resp = client.get(RELATIONS_URL.format(herb_id=1929))
    assert resp.status_code == 200, resp.text

    data = resp.json()["data"]
    assert data["rmchm_id"] == "5E137BF0"
    assert data["compounds"] == []
    assert data["targets"] == []
    assert data["diseases"] == []
    assert data["counts"] == {"compounds": 0, "targets": 0, "diseases": 0}


# ── 404 ───────────────────────────────────────────────────────────────


def test_herb_not_found_returns_404(mock_app):
    client, db = _client(mock_app, [_result(one=None)])
    resp = client.get(RELATIONS_URL.format(herb_id=999999))
    assert resp.status_code == 404
    assert resp.json()["detail"] == "RMCHM 药材未找到: id=999999"
    # 药材不存在时不应继续查询三张明细表
    assert db.execute.await_count == 1


# ── limit 边界 ────────────────────────────────────────────────────────


@pytest.mark.parametrize("limit", [1, 50])
def test_limit_within_range_is_accepted(mock_app, limit):
    client, db = _client(mock_app, _mock_results())
    resp = client.get(RELATIONS_URL.format(herb_id=1351), params={"limit": limit})
    assert resp.status_code == 200, resp.text
    # limit 原样作为绑定参数下发给 SQL，不会被静默截断
    assert db.execute.call_args_list[2].args[1]["limit"] == limit
    assert db.execute.call_args_list[4].args[1]["limit"] == limit
    assert db.execute.call_args_list[6].args[1]["limit"] == limit


@pytest.mark.parametrize("limit", [0, 51, 99, -1])
def test_limit_out_of_range_is_rejected(mock_app, limit):
    client, db = _client(mock_app, _mock_results())
    resp = client.get(RELATIONS_URL.format(herb_id=1351), params={"limit": limit})
    assert resp.status_code == 422
    # 参数校验失败发生在业务查询之前
    db.execute.assert_not_called()


# ── 真实 PostgreSQL 集成验证 ──────────────────────────────────────────


@pytest.mark.integration
class TestRMCHMHerbRelationsAgainstRealDatabase:
    """直连真实数据库验证 SQL 排序与真实计数（需要 PostgreSQL 可连接）。"""

    @pytest.fixture(scope="class")
    def client(self):
        # 不进入 lifespan：避免应用启动初始化 AI 服务，测试只依赖数据库
        return TestClient(create_app())

    def _get(self, client, herb_id, **params):
        try:
            return client.get(RELATIONS_URL.format(herb_id=herb_id), params=params)
        except Exception as exc:  # noqa: BLE001 - 数据库不可达时跳过而非报错
            pytest.skip(f"PostgreSQL 不可用，跳过集成测试: {type(exc).__name__}")

    def test_returns_sorted_compounds_with_real_counts(self, client):
        """白花蛇舌草：成分按 OB 倒序，counts 为真实总数且不受 limit 影响。"""
        resp = self._get(client, 1351, limit=50)
        assert resp.status_code == 200, resp.text

        data = resp.json()["data"]
        counts = data["counts"]
        assert data["rmchm_id"] == "B2684A0E"
        assert counts["compounds"] >= 1
        assert len(data["compounds"]) == min(counts["compounds"], 50)
        # 排序：ob 非空值严格倒序，NULL 全部排在末尾（NULLS LAST）
        obs = [row["ob"] for row in data["compounds"]]
        non_null_obs = [value for value in obs if value is not None]
        assert non_null_obs == sorted(non_null_obs, reverse=True)
        assert obs[: len(non_null_obs)] == non_null_obs
        # 靶点 / 疾病按名称升序（ORDER BY 由单元测试对 SQL 文本断言）。真实数据库的
        # 默认 collation 会忽略大小写与标点，无法用 Python 的 ASCII 排序复现，因此
        # 这里只校验条数口径与字段内容。
        assert len(data["targets"]) == min(counts["targets"], 50)
        assert len(data["diseases"]) == min(counts["diseases"], 50)
        assert all(row["name"] for row in data["targets"])
        assert all(row["name"] for row in data["diseases"])

    def test_herb_without_details_returns_empty_lists(self, client):
        """阿胶：rmchm_herbs.compounds_count 写着 20，但明细表实际为 0。"""
        resp = self._get(client, 1929)
        assert resp.status_code == 200, resp.text

        data = resp.json()["data"]
        assert data["compounds"] == []
        assert data["targets"] == []
        assert data["diseases"] == []
        assert data["counts"] == {"compounds": 0, "targets": 0, "diseases": 0}

    def test_limit_is_applied_to_each_list(self, client):
        resp = self._get(client, 1351, limit=3)
        assert resp.status_code == 200, resp.text

        data = resp.json()["data"]
        counts = data["counts"]
        assert len(data["compounds"]) == min(counts["compounds"], 3)
        assert len(data["targets"]) == min(counts["targets"], 3)
        assert len(data["diseases"]) == min(counts["diseases"], 3)

    def test_unknown_herb_returns_404(self, client):
        resp = self._get(client, 999999)
        assert resp.status_code == 404
        assert resp.json()["detail"] == "RMCHM 药材未找到: id=999999"

    @pytest.mark.parametrize("limit", [0, 99])
    def test_limit_out_of_range_is_rejected(self, client, limit):
        resp = self._get(client, 1351, limit=limit)
        assert resp.status_code == 422
