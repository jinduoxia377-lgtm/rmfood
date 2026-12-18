"""公开只读肽目录端点测试（``fastapi.testclient.TestClient``，不起 uvicorn）。

覆盖验收 ①–⑧：
① categories 家族数与 ``l2=291``；② items 默认 ``total=291``；
③ 响应 JSON 全文不含内部列名；④ 任一 item 的 ``sourceProtein`` 不含 ``APD``；
⑤ ``page_size=1000`` → 422；⑥ ``family=COL`` 的 total 与 categories 中该族一致；
⑦ 两页无重复 ``code``；⑧ 详情 404 行为。

说明：这些端点是**真实 DB 只读查询**（与 ``tests/api`` 其它集成测试同款做法，
直接 ``create_app()`` + ``TestClient``，依赖 ``backend/.env`` 的 DATABASE_URL）。
"""
from __future__ import annotations

import re

import pytest
from fastapi.testclient import TestClient

from app.main import create_app

BASE = "/api/v1/public/peptide-catalog"

# 硬性白名单：这些键名绝不允许出现在响应 JSON 里
FORBIDDEN_KEYS = (
    "hydrolysis_enzyme",
    "food_material_id",
    "dfbp_id",
    "dfbp_version",
    "source_version",
    "synced_at",
    "created_at",
    "updated_at",
    "needs_review",
    "measure_source",
    "measure_evidence",
    "quality_score",
    "is_food_safety",
    "activity_type",
    "name",
)

CODE_RE = re.compile(r"^PT-[A-Z0-9-]+-[0-9A-F]{6}$")


@pytest.fixture(scope="module")
def client() -> TestClient:
    """模块级 TestClient（公开端点无需登录态 / CSRF）。

    ``X-Forwarded-For: 127.0.0.1`` 让全局 ``RateLimitMiddleware`` 把测试客户端
    视作白名单本机（该中间件匿名口径 30 次/分钟，本模块请求数会超），
    与生产真实调用路径无关，仅避免测试自身被限流 429 干扰。
    """
    c = TestClient(create_app())
    c.headers["X-Forwarded-For"] = "127.0.0.1"
    return c


def _assert_cache_header(resp) -> None:
    assert resp.headers.get("cache-control") == "public, max-age=300"


def _categories(client: TestClient) -> dict:
    resp = client.get(f"{BASE}/categories")
    assert resp.status_code == 200, resp.text
    return resp.json()


def _items(client: TestClient, **params) -> dict:
    resp = client.get(f"{BASE}/items", params=params)
    assert resp.status_code == 200, resp.text
    return resp.json()


class TestCategories:
    """验收 ①：家族数与 L2 计数。"""

    def test_l2_total_is_291(self, client: TestClient) -> None:
        data = _categories(client)
        counts = data["counts"]
        # 实测 L2 公开集 = 291（canonical 序列口径）；裸 sequence 列为 282
        assert counts["l2"] == 291
        assert counts["l2Published"] == 291
        # l1 = 食源相关家族数 = 27 词表码 − 3 个非食源码
        assert counts["l1"] == 24
        assert counts["unverifiedHidden"] > 0

    def test_family_count_and_partition(self, client: TestClient) -> None:
        data = _categories(client)
        categories = data["categories"]
        assert len(categories) == 27
        partitions = {"milk", "plant", "animal", "aquatic", "other"}
        assert {c["partition"] for c in categories} <= partitions
        # 每族 countConfirmed 之和必须等于 L2 总数
        assert sum(c["countConfirmed"] for c in categories) == data["counts"]["l2"]
        by_code = {c["code"]: c for c in categories}
        assert by_code["COL"]["partition"] == "animal"
        assert by_code["SOY"]["partition"] == "plant"
        assert by_code["MILK-CAS"]["partition"] == "milk"
        assert by_code["MOLLUSK"]["partition"] == "aquatic"
        assert by_code["SYNTHETIC"]["partition"] == "other"

    def test_catalog_version_and_cache(self, client: TestClient) -> None:
        resp = client.get(f"{BASE}/categories")
        _assert_cache_header(resp)
        data = resp.json()
        assert re.match(r"^\d{4}-\d{2}-\d{2}\.291\.[0-9a-f]{8}$", data["catalogVersion"])
        assert data["asOf"]


class TestItems:
    """验收 ②④⑤⑦：列表分页、白名单、非法参数、去重。"""

    def test_default_total_is_291(self, client: TestClient) -> None:
        data = _items(client)
        assert data["total"] == 291
        assert data["page"] == 1
        assert data["page_size"] == 20
        assert len(data["items"]) == 20

    def test_cache_and_item_shape(self, client: TestClient) -> None:
        resp = client.get(f"{BASE}/items")
        _assert_cache_header(resp)
        item = resp.json()["items"][0]
        for key in (
            "code", "sequence", "length", "chainClass", "molecularWeight",
            "netCharge", "isoelectricPoint", "hydrophobicity", "sourceProtein",
            "sourceOrganism", "peptideTypeCode", "peptideTypeNameCn", "activity",
            "activityNameCn", "measure", "doi", "provenance", "traceability",
            "mechanismEvidenceLevel",
        ):
            assert key in item
        assert CODE_RE.match(item["code"])
        assert item["provenance"] == "literature_confirmed"
        assert item["length"] == len(item["sequence"])
        assert item["chainClass"] in {"二/三肽", "短肽", "中肽", "长肽"}

    def test_source_protein_never_apd(self, client: TestClient) -> None:
        # 验收 ④：翻完前 3 页（60 条）逐条断言
        for page in (1, 2, 3):
            for item in _items(client, page=page)["items"]:
                sp = item["sourceProtein"]
                assert sp, "L2 公开集 source_protein 必须非空"
                assert "APD" not in sp.upper()

    def test_page_size_limits(self, client: TestClient) -> None:
        # 验收 ⑤：超上限与非正整数都必须 422
        for bad in (1000, 101, 0, -1):
            resp = client.get(f"{BASE}/items", params={"page_size": bad})
            assert resp.status_code == 422, f"page_size={bad} 应 422"
        resp = client.get(f"{BASE}/items", params={"page": 0})
        assert resp.status_code == 422

    def test_two_pages_have_no_duplicate_codes(self, client: TestClient) -> None:
        # 验收 ⑦：两页之间 code 不重复（分页稳定、无重复行）
        page1 = _items(client, page=1, page_size=100)["items"]
        page2 = _items(client, page=2, page_size=100)["items"]
        codes1 = [i["code"] for i in page1]
        codes2 = [i["code"] for i in page2]
        assert len(codes1) == 100
        assert len(codes2) == 100
        assert set(codes1).isdisjoint(codes2)
        # 末页：291 = 100 + 100 + 91
        page3 = _items(client, page=3, page_size=100)["items"]
        assert len(page3) == 91

    def test_duplicate_rows_documented(self, client: TestClient) -> None:
        """诚实标注已知数据事实：291 行中有 4 组「同家族同序列」重复行。

        这 4 组重复是 DB 行级事实（其中 PEA 的 3 组来自同一 DOI 的重复入库，
        COL/RCP 来自两篇不同文献），只读端点**不擅自去重**（否则 L2 会变成
        287 条、与方案 291 不符），此处把 287 这个唯一 code 数显式固化，
        避免日后数据变化被静默忽略。
        """
        codes = [i["code"] for i in _items(client, page_size=100)["items"]]
        for page in (2, 3):
            codes += [i["code"] for i in _items(client, page=page, page_size=100)["items"]]
        assert len(codes) == 291
        assert len(set(codes)) == 287  # 4 组重复：(COL,RCP)/(PEA,EEHLCFR)/(PEA,TFY)/(PEA,YLVN)

    def test_measure_trusted_only(self, client: TestClient) -> None:
        # 定量活性仅 parsed_regex / derived 且非合成口径才输出
        pattern = re.compile(r"^[A-Z0-9-]+ [\d.]+(?:e[+-]?\d+)? \S+$", re.IGNORECASE)
        for item in _items(client, page_size=100)["items"]:
            if item["measure"] is not None:
                assert pattern.match(item["measure"]), item["measure"]


class TestFilters:
    """验收 ⑥ 与可选过滤。"""

    def test_family_total_matches_categories(self, client: TestClient) -> None:
        # 验收 ⑥：family=COL 的 total 与 categories 中 COL 的 countConfirmed 一致
        data = _items(client, family="COL")
        cat = {c["code"]: c for c in _categories(client)["categories"]}["COL"]
        assert data["total"] == cat["countConfirmed"]
        assert data["total"] == 63
        for item in data["items"]:
            assert item["peptideTypeCode"] == "COL"

    def test_chain_filter(self, client: TestClient) -> None:
        for chain, lo, hi in (("4-10", 4, 10), ("11-30", 11, 30), ("31+", 31, None)):
            data = _items(client, chain=chain, page_size=100)
            assert data["total"] > 0
            for item in data["items"]:
                assert item["length"] >= lo
                if hi is not None:
                    assert item["length"] <= hi
        # 中文类名同样可作过滤值
        assert _items(client, chain="短肽")["total"] == _items(client, chain="4-10")["total"]
        assert client.get(f"{BASE}/items", params={"chain": "bad"}).status_code == 422

    def test_activity_and_q_filter(self, client: TestClient) -> None:
        data = _items(client, activity="ACE-INH", page_size=100)
        assert data["total"] > 0
        for item in data["items"]:
            assert item["activity"] == ["ACE-INH"]
            assert item["activityNameCn"]
        q = _items(client, q="GP", page_size=100)
        assert q["total"] > 0
        for item in q["items"]:
            haystack = " ".join(
                filter(None, [item["sequence"], item["sourceProtein"], item["sourceOrganism"]])
            )
            assert "GP" in haystack.upper()


class TestDetail:
    """验收 ③⑧：详情字段、404 行为、全链路无内部列。"""

    def test_detail_ok_and_family_definition(self, client: TestClient) -> None:
        code = _items(client)["items"][0]["code"]
        resp = client.get(f"{BASE}/items/{code}")
        assert resp.status_code == 200, resp.text
        _assert_cache_header(resp)
        data = resp.json()
        assert data["code"] == code
        assert "familyDefinition" in data
        assert data["familyDefinition"]
        assert CODE_RE.match(data["code"])

    def test_detail_404(self, client: TestClient) -> None:
        # 不存在的哈希段
        assert client.get(f"{BASE}/items/PT-COL-000000").status_code == 404
        # 格式非法
        assert client.get(f"{BASE}/items/NOT-A-CODE").status_code == 404
        # 非 L2 家族码（合成/未判定）不应可查
        assert client.get(f"{BASE}/items/PT-SYNTHETIC-AAAAAA").status_code == 404

    def test_no_forbidden_keys_anywhere(self, client: TestClient) -> None:
        # 验收 ③：三个端点的响应全文都不含内部列名
        code = _items(client)["items"][0]["code"]
        payloads = [
            client.get(f"{BASE}/categories").text,
            client.get(f"{BASE}/items", params={"page_size": 100}).text,
            client.get(f"{BASE}/items/{code}").text,
        ]
        for text in payloads:
            for key in FORBIDDEN_KEYS:
                assert f'"{key}"' not in text, f"响应泄漏内部字段：{key}"
            assert '"id"' not in text
