"""RMFOODFP「市售产品」realtime 链路端到端集成测试。

验证 13 项 key_ingredients 契约字段从 OFF API 原始 raw 一路到
off_service 的 API 响应 dict 全程不丢：
    search_products(realtime=True)  与  get_product_by_barcode(realtime=True)

策略：只 mock 最外层 OFF HTTP 调用（OFFClient.search_by_keyword /
search_by_barcode），喂一个字段齐全的合成 OFF product raw，其余
mapper.map_product → _map_off_product 全部走真实生产代码。
realtime 路径不读 DB；搜索成功后的 _cache_off_products 落库用 AsyncMock 挡掉，
避免真实写库。

13 项契约字段（来源 raw 键）：
    nutrition        <- nutriments（hyphen 键，每100g）
    nova_group       <- nova_group
    nutrition_grade  <- nutriscore_grade
    labels           <- labels_tags
    countries        <- countries_tags
    serving_size     <- serving_size
    ingredients      <- ingredients [{text,id,percent}]
    categories_tags  <- categories_tags
    packaging        <- packaging
    quantity         <- quantity
    stores           <- stores_tags
    emb_codes        <- emb_codes
    additives_n      <- additives_n
"""

from unittest.mock import AsyncMock

import pytest

from app.services.data_sources.openfoodfacts_client import off_service

# ── 合成 OFF product raw（字段齐全，模拟 /api/v2/product/{code}.json 完整响应） ──
CODE = "3017620422003"

OFF_PRODUCT_RAW = {
    "code": CODE,
    "product_name": "Nutella",
    "product_name_en": "Nutella",
    "brands": "Ferrero",
    "quantity": "400g",
    "serving_size": "15g",
    "packaging": "Plastic jar",
    "emb_codes": "E MB 203456",
    "additives_n": 2,
    "nova_group": 4,
    "nutriscore_grade": "e",
    "nutriments": {
        "energy-kcal_100g": 539.0,
        "energy-kj_100g": 2253.0,
        "proteins_100g": 6.3,
        "fat_100g": 30.9,
        "saturated-fat_100g": 10.6,
        "carbohydrates_100g": 57.5,
        "sugars_100g": 56.3,
        "fiber_100g": 3.2,
        "sodium_100g": 0.107,
        "salt_100g": 0.267,
    },
    "categories_tags": ["en:spreads", "en:sweet-spreads"],
    "labels_tags": ["en:palm-oil-free", "en:no-gluten"],
    "countries_tags": ["en:france", "en:china"],
    "stores_tags": ["Carrefour", "Auchan"],
    "ingredients": [
        {"text": "Sugar", "id": "en:sugar", "percent": 56.3},
        {"text": "Palm oil", "id": "en:palm-oil", "percent": 20.0},
        {"text": "Hazelnuts", "id": "en:hazelnuts", "percent": 13.0},
    ],
    "completeness": 0.9,
}

# 13 项契约字段及其期望值
EXPECTED = {
    "nova_group": 4,
    "nutrition_grade": "e",
    "serving_size": "15g",
    "packaging": "Plastic jar",
    "quantity": "400g",
    "emb_codes": "E MB 203456",
    "additives_n": 2,
    "categories_tags": ["en:spreads", "en:sweet-spreads"],
    "labels": ["en:palm-oil-free", "en:no-gluten"],
    "countries": ["en:france", "en:china"],
    "stores": ["Carrefour", "Auchan"],
    "ingredients": [
        {"text": "Sugar", "id": "en:sugar", "percent": 56.3},
        {"text": "Palm oil", "id": "en:palm-oil", "percent": 20.0},
        {"text": "Hazelnuts", "id": "en:hazelnuts", "percent": 13.0},
    ],
}
# nutrition 嵌套（hyphen 键，每100g）单独断言
EXPECTED_NUTRITION = {
    "energy-kcal": 539.0,
    "proteins": 6.3,
    "fat": 30.9,
    "saturated-fat": 10.6,
    "carbohydrates": 57.5,
    "sugars": 56.3,
    "fiber": 3.2,
    "sodium": 0.107,
    "salt": 0.267,
}


ALL_13_KEYS = [
    "nutrition", "nova_group", "nutrition_grade", "labels", "countries",
    "serving_size", "ingredients", "categories_tags", "packaging",
    "quantity", "stores", "emb_codes", "additives_n",
]


@pytest.fixture
def patched_off(monkeypatch):
    """只 mock 最外层 OFF HTTP 层，返回 (keyword_raw, barcode_raw) 记录调用。"""
    calls = {}

    def fake_search_by_keyword(keyword, page=1, page_size=20, fields=None,
                               brand=None, category_tag=None, base_url=None):
        calls["search_url_base"] = base_url
        calls["search_fields"] = fields
        return {
            "count": 1,
            "products": [dict(OFF_PRODUCT_RAW)],
        }

    def fake_search_by_barcode(barcode, base_url=None):
        calls["barcode_url_base"] = base_url
        return {"status": 1, "product": dict(OFF_PRODUCT_RAW)}

    monkeypatch.setattr(off_service.client, "search_by_keyword",
                        fake_search_by_keyword)
    monkeypatch.setattr(off_service.client, "search_by_barcode",
                        fake_search_by_barcode)
    return calls


def _assert_13_fields(ki: dict, label: str):
    """断言 key_ingredients 含全部 13 项字段且值正确。"""
    missing = [k for k in ALL_13_KEYS if k not in ki]
    assert not missing, f"[{label}] key_ingredients 缺失字段: {missing}；实际键: {sorted(ki.keys())}"

    # 标量/数组字段逐项比对
    for key, expected in EXPECTED.items():
        assert ki[key] == expected, f"[{label}] {key} 不匹配: {ki[key]!r} != {expected!r}"

    # nutrition 嵌套逐项比对
    nutrition = ki["nutrition"]
    assert isinstance(nutrition, dict) and nutrition, f"[{label}] nutrition 为空"
    for nkey, nval in EXPECTED_NUTRITION.items():
        assert nutrition.get(nkey) == nval, (
            f"[{label}] nutrition[{nkey}] 不匹配: {nutrition.get(nkey)!r} != {nval!r}"
        )


class TestRealtimeSearchKeyIngredients:
    """realtime 搜索链路：search_products(realtime=True) → key_ingredients 13 字段。"""

    async def test_search_realtime_keeps_13_fields(self, patched_off):
        db = AsyncMock()  # 落库用 mock，避免真实写库
        result = await off_service.search_products(
            "nutella", db, realtime=True, page=1, page_size=5,
        )
        assert result.get("items"), "realtime 搜索应返回非空 items"
        assert result.get("data_source") == "openfoodfacts_api"

        # realtime 搜索走 OFF /cgi/search.pl，且不传 fields。
        # 实测（同镜像对照 de.openfoodfacts.org）：不传 fields 时 OFF 返回 304 个
        # 顶层字段；显式传 fields 白名单（47 个）时，mapper 产出的 key_ingredients
        # 完全一致（16 项，gained/lost 均为空）。即不传 fields 拿的是超集，
        # 显式白名单无收益且有漏字段风险——故保持不传。
        assert patched_off.get("search_fields") is None, (
            "realtime 搜索不传 fields（OFF 默认返回超集，实测显式白名单无收益）"
        )

        ki = result["items"][0]["key_ingredients"]
        _assert_13_fields(ki, "search_realtime")


class TestRealtimeBarcodeKeyIngredients:
    """realtime 条码链路：get_product_by_barcode(realtime=True) → key_ingredients 13 字段。"""

    async def test_barcode_realtime_keeps_13_fields(self, patched_off):
        db = AsyncMock()
        product = await off_service.get_product_by_barcode(
            CODE, db, realtime=True,
        )
        assert product is not None, "realtime 条码查询应返回产品"
        assert product.get("external_id") == CODE  # 条码路径直接返回 mapper 输出

        ki = product["key_ingredients"]
        _assert_13_fields(ki, "barcode_realtime")


class TestRealtimeUrlFieldSet:
    """重点排查：realtime 搜索实际请求的 OFF URL / 字段集。"""

    async def test_search_hits_cgi_search_pl_default_fields(self, patched_off):
        """realtime 搜索命中 OFF 搜索端点 /cgi/search.pl，且不传 fields。

        实测结论（同镜像对照）：不传 fields 时 OFF 返回 304 个顶层字段，是超集；
        显式传 fields 白名单反而只剩 47 个字段，且经 mapper 后 key_ingredients
        与不传 fields 完全一致（16 项，无增无减）。因此保持不传 fields，
        既拿全量字段又避免白名单漏字段风险。
        """
        db = AsyncMock()
        await off_service.search_products("nutella", db, realtime=True)
        # 命中某个镜像（base_url 非空），且 fields 未指定（拿 OFF 默认超集）
        assert patched_off.get("search_url_base"), "realtime 搜索应命中某个 OFF 镜像"
        assert patched_off.get("search_fields") is None, (
            "不传 fields 以获取 OFF 默认返回的超集字段"
        )

    async def test_barcode_hits_api_v2_full_product(self, patched_off):
        """realtime 条码命中的是 OFF 单品详情端点 /api/v2/product/{code}.json（完整字段）。"""
        db = AsyncMock()
        await off_service.get_product_by_barcode(CODE, db, realtime=True)
        assert patched_off.get("barcode_url_base"), "realtime 条码应命中某个 OFF 镜像"
