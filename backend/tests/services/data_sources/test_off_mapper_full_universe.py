"""OFF 全量营养提取 + 溯源 6 字段的边界审计测试（独立审计产物）。

本文件只读生产代码，用测试固化「当前真实行为」，并把审计发现标注为
``AUDIT-FINDING``。被测对象有两份：

* **权威/实时链路**：``app.services.data_sources.openfoodfacts.mapper.OFFMapper``
  （off_service → ``data_sources/openfoodfacts_client.py:23`` 引用，生产搜索与
  详情按条码补全走它）。
* **批量导入链路**：``app.services.openfoodfacts.mapper.OFFMapper``
  （``scripts/import_off_direct.py`` / ``import_openfoodfacts.py`` /
  ``off_backfill_retail_products.py`` 引用，DB 存量行由它写入）。

两条链路的产物最终都会被前端 ``RetailProductDetailDrawer`` 消费，因此**必须
保证 key_ingredients 契约一致**（见末尾 ``TestMapperParity``）。

覆盖：
1. 全量 ``_100g`` universe 提取 + 非营养素元数据剔除 + energy 归一 + 精度。
2. ``inf/nan`` 等非有限值的诚实性（AUDIT-FINDING）。
3. ``_tags_or_string`` 溯源通用解析。
4. 6 项溯源字段（origins/manufacturing_places/purchase_places/brand_owner/
   generic_name/environment_impact_level）有值才写、无值不写。
5. 数组/标量契约字段诚实性。
6. EAN-8 条码长度契约缺口（后端路由 ^\\d{10,17}$）。
7. 两份 mapper 的契约一致性（parity）。
"""

from __future__ import annotations

import re

import pytest

from app.services.data_sources.openfoodfacts.mapper import OFFMapper
from app.services.data_sources.openfoodfacts.mapper import _tags_or_string
from app.services.openfoodfacts.mapper import OFFMapper as SvcOFFMapper


@pytest.fixture
def mapper() -> OFFMapper:
    return OFFMapper()


def _nutrition(result: dict) -> dict:
    """取 key_ingredients.nutrition（恒存在的子对象）。"""
    return result["key_ingredients"]["nutrition"]


# 一份"全字段"的 OFF 单品（贴近真实 /api/v2/product 返回；用于 parity 与全量断言）
FULL_RAW: dict = {
    "code": "3017620422003",
    "product_name": "Nutella",
    "brands": "Ferrero",
    "generic_name": "Hazelnut spread",
    "brand_owner": "Ferrero",
    "quantity": "400 g",
    "serving_size": "15 g",
    "packaging": "Glass jar",
    "emb_codes": "EMB 1234",
    "nova_group": 4,
    "nutriscore_grade": "e",
    "additives_n": 2,
    "labels_tags": ["en:organic", "en:fair-trade"],
    "countries_tags": ["en:germany", "en:france"],
    "stores_tags": ["Carrefour", "Tesco"],
    "categories_tags": ["en:spreads", "en:hazelnut-spreads"],
    "origins_tags": ["en:italy"],
    "manufacturing_places": "Alba, Italy",
    "purchase_places": "Tesco",
    "environment_impact_level": "high",
    "ingredients": [
        {"text": "Sugar", "id": "sugar", "percent": 56.3},
        {"text": "Palm oil", "id": "palm-oil"},
    ],
    "nutriments": {
        # 核心
        "energy-kcal_100g": 539,
        "energy_100g": 2252,          # = kJ，应归一到 energy-kj
        "proteins_100g": 6.3,
        "fat_100g": 30.9,
        "saturated-fat_100g": 10.6,
        "carbohydrates_100g": 57.5,
        "sugars_100g": 56.3,
        "salt_100g": 0.107,
        "sodium_100g": 0.0428,
        # 微量（精度需保留）
        "vitamin-d_100g": 1e-7,
        # 保留项：water(g/100g) / alcohol(%vol，业务要求保留)
        "water_100g": 1.2,
        "alcohol_100g": 0.5,
        # 非营养素元数据（必须剔除）
        "nova-group_100g": 4,
        "nutrition-score-fr_100g": 25,
        "nutriscore-score_100g": 25,
        "carbon-footprint_100g": 350,
        "environmental-score_100g": 12,
        "ecoscore-score_100g": 12,
        "fruits-vegetables-legumes_100g": 0,
        "fruit-vegetables-nuts-estimate-from-ingredients_100g": 4,
        "collagen-meat-protein-ratio_100g": 30,
        "water-hardness_100g": 12,
        "energy-from-fat_100g": 1113,
        "ph_100g": 7.3,
    },
}


# ═══════════════════════════════════════════════════════════════
# 1. 全量营养 universe 提取
# ═══════════════════════════════════════════════════════════════


class TestFullUniverseNutrition:
    """全量 `*_100g` 提取（替代旧固定白名单）。"""

    def test_extracts_keys_outside_legacy_whitelist(self, mapper):
        """白名单外的键也必须被挖出来（否则前端折叠区永远只有老 30 项）。"""
        raw = {
            "code": "1000000001",
            "nutriments": {
                "proteins_100g": 8.2,
                "zinc_100g": 4.1,
                "taurine_100g": 1000.0,
                "caffeine_100g": 32.0,
                "beta-carotene_100g": 210.0,
                "omega-3-fats_100g": 1.2,
            },
        }
        nutrition = _nutrition(mapper.map_product(raw))
        assert nutrition["proteins"] == 8.2
        assert nutrition["zinc"] == 4.1
        assert nutrition["taurine"] == 1000.0
        assert nutrition["caffeine"] == 32.0
        assert nutrition["beta-carotene"] == 210.0
        assert nutrition["omega-3-fats"] == 1.2

    def test_strips_suffix_and_keeps_hyphen_names(self, mapper):
        """键名 = OFF 原生 hyphen 命名、剥 ``_100g``（前端 NUTRITION_UNIT_MAP 依赖）。"""
        raw = {
            "code": "1000000002",
            "nutriments": {
                "energy-kcal_100g": 375,
                "saturated-fat_100g": 6.5,
                "vitamin-b12_100g": 1.4,
                "monounsaturated-fat_100g": 3.2,
            },
        }
        nutrition = _nutrition(mapper.map_product(raw))
        assert set(nutrition) == {
            "energy-kcal", "saturated-fat", "vitamin-b12", "monounsaturated-fat",
        }
        assert nutrition["energy-kcal"] == 375

    def test_hundreds_of_keys_all_extracted(self, mapper):
        """极端情况：OFF 单品可含上百个 `_100g` 键，必须全量提取（前端折叠区承载）。"""
        raw = {
            "code": "1000000003",
            "nutriments": {f"nutrient-{i}_100g": float(i + 1) for i in range(150)},
        }
        nutrition = _nutrition(mapper.map_product(raw))
        assert len(nutrition) == 150
        assert nutrition["nutrient-0"] == 1.0
        assert nutrition["nutrient-149"] == 150.0

    def test_zero_and_negative_dropped(self, mapper):
        """0 值/负值营养无意义 → 诚实丢弃，不写 0 占位。"""
        raw = {
            "code": "1000000004",
            "nutriments": {
                "proteins_100g": 0,
                "fat_100g": -1.5,
                "sugars_100g": 0.0001,
                "fiber_100g": 1,
            },
        }
        nutrition = _nutrition(mapper.map_product(raw))
        assert "proteins" not in nutrition
        assert "fat" not in nutrition
        assert nutrition["sugars"] == 0.0001
        assert nutrition["fiber"] == 1.0

    def test_trace_amounts_keep_precision(self, mapper):
        """微量营养素（1e-7 g = 0.1 µg）不得被 round 成 0.0（有害数据丢失）。"""
        nutrition = _nutrition(
            mapper.map_product(
                {"code": "1000000005", "nutriments": {"vitamin-d_100g": 1e-7}}
            )
        )
        assert nutrition["vitamin-d"] == pytest.approx(1e-7)
        assert nutrition["vitamin-d"] > 0

    def test_non_numeric_and_none_dropped(self, mapper):
        """非数值/None/容器类型的 OFF 键诚实跳过，不臆造 0。"""
        raw = {
            "code": "1000000006",
            "nutriments": {
                "proteins_100g": "8.5",      # 数字字符串 → 可解析，保留
                "fat_100g": "n/a",           # 不可解析 → 丢弃
                "sugars_100g": None,         # None → 丢弃
                "fiber_100g": "",            # 空串 → 丢弃
                "salt_100g": [1, 2],         # 容器 → 丢弃
                "sodium_100g": {"value": 1}, # 对象 → 丢弃
            },
        }
        assert _nutrition(mapper.map_product(raw)) == {"proteins": 8.5}

    def test_serving_size_not_polluted_into_nutrition(self, mapper):
        """``serving-size``（字符串、无 ``_100g``）不得进数值 nutrition。"""
        nutrition = _nutrition(
            mapper.map_product(
                {"code": "1000000007", "nutriments": {"serving-size": "40 g", "proteins_100g": 8.2}}
            )
        )
        assert nutrition == {"proteins": 8.2}

    def test_non_100g_keys_ignored(self, mapper):
        """``*_serving`` / ``*_value`` / 无后缀键不属 per-100g 口径 → 不进 nutrition。"""
        raw = {
            "code": "1000000008",
            "nutriments": {
                "proteins": 99,
                "proteins_serving": 5,
                "proteins_value": 5,
                "proteins_100g": 8.2,
                "proteins_unit": "g",
            },
        }
        assert _nutrition(mapper.map_product(raw)) == {"proteins": 8.2}

    def test_missing_or_broken_nutriments_yields_empty_nutrition(self, mapper):
        """无/None/空/非 dict 的 nutriments：恒返回空 nutrition，不抛异常。"""
        for bad in (None, {}, [], [["proteins_100g", 1]], "proteins_100g:8", 42):
            result = mapper.map_product({"code": "1000000009", "nutriments": bad})
            assert result is not None
            assert _nutrition(result) == {}

    # ── 非营养素剔除（S1 数据污染修复）──

    @pytest.mark.parametrize(
        "key",
        [
            "nova-group_100g",
            "nutrition-score-fr_100g",
            "nutriscore-score_100g",
            "carbon-footprint_100g",
            "environmental-score_100g",
            "ecoscore-score_100g",
            "fruits-vegetables-legumes_100g",
            "fruit-vegetables-nuts-estimate-from-ingredients_100g",
            "collagen-meat-protein-ratio_100g",
            "water-hardness_100g",
            "energy-from-fat_100g",
            "ph_100g",
        ],
    )
    def test_non_nutrient_metadata_excluded(self, mapper, key):
        """评分/比例/足迹/无量纲键不得进 nutrition（否则前端渲染「Nova Group 4.0 g」）。"""
        nutrition = _nutrition(
            mapper.map_product({"code": "1000000010", "nutriments": {key: 4}})
        )
        assert nutrition == {}, f"{key} 应被判定为非营养素"

    def test_water_and_alcohol_kept(self, mapper):
        """water(g/100g) 与 alcohol(%vol) 是业务明确保留项。"""
        nutrition = _nutrition(
            mapper.map_product(
                {"code": "1000000011", "nutriments": {"water_100g": 88, "alcohol_100g": 4.5}}
            )
        )
        assert nutrition == {"water": 88.0, "alcohol": 4.5}

    # ── energy 归一 ──

    def test_energy_100g_normalized_to_energy_kj(self, mapper):
        """``energy_100g``(kJ) 与 ``energy-kj_100g`` 归一，避免「全部营养」里两行重复。"""
        nutrition = _nutrition(
            mapper.map_product(
                {"code": "1000000012", "nutriments": {"energy_100g": 2252}}
            )
        )
        assert nutrition == {"energy-kj": 2252.0}

    def test_energy_alias_deduped_when_both_present(self, mapper):
        """两者同时存在时只保留一份 energy-kj（energy-kj 优先，不重复计数）。"""
        nutrition = _nutrition(
            mapper.map_product(
                {
                    "code": "1000000013",
                    "nutriments": {"energy_100g": 2252, "energy-kj_100g": 2252},
                }
            )
        )
        assert nutrition == {"energy-kj": 2252.0}

    def test_full_product_pipeline_result(self, mapper):
        """全字段单品：营养 universe 与排除表同时生效。"""
        nutrition = _nutrition(mapper.map_product(FULL_RAW))
        keep = {
            "energy-kcal", "energy-kj", "proteins", "fat", "saturated-fat",
            "carbohydrates", "sugars", "salt", "sodium", "vitamin-d", "water", "alcohol",
        }
        assert set(nutrition) == keep, f"实际={sorted(nutrition)}"
        assert nutrition["energy-kj"] == 2252.0

    # ── 非有限值（AUDIT-FINDING）──

    def test_infinity_is_now_filtered_out(self, mapper):
        """非有限值（inf/nan）必须被丢弃，不得进入 nutrition（已修复）。

        历史缺陷：``float("inf") > 0`` 为 True，inf 能穿过 ``num > 0`` 过滤 →
        响应产出非标准 ``Infinity`` 字面量 → 浏览器 ``JSON.parse`` 整包失败。
        修复：``if math.isfinite(num) and num > 0``。
        """
        nutrition = _nutrition(
            mapper.map_product({"code": "1000000014", "nutriments": {"proteins_100g": float("inf")}})
        )
        assert "proteins" not in nutrition, f"inf 应被过滤，实际={nutrition}"

        # 字符串形态 "inf" / "-inf" / "nan" 同样必须被过滤
        for i, raw_val in enumerate(("inf", "-inf", "nan")):
            nutrition_str = _nutrition(
                mapper.map_product({"code": f"100000001{i}", "nutriments": {"fat_100g": raw_val}})
            )
            assert "fat" not in nutrition_str, f"{raw_val!r} 应被过滤，实际={nutrition_str}"

        # nan 直接传入
        nutrition_nan = _nutrition(
            mapper.map_product({"code": "1000000019", "nutriments": {"sugars_100g": float("nan")}})
        )
        assert "sugars" not in nutrition_nan

        # 正常有限值仍保留
        nutrition_ok = _nutrition(
            mapper.map_product({"code": "1000000020", "nutriments": {"salt_100g": 1.2}})
        )
        assert nutrition_ok["salt"] == 1.2

        # nan 已被动挡掉（对照）
        assert _nutrition(
            mapper.map_product({"code": "1000000016", "nutriments": {"sugars_100g": float("nan")}})
        ) == {}


# ═══════════════════════════════════════════════════════════════
# 2. 溯源通用解析 _tags_or_string
# ═══════════════════════════════════════════════════════════════


class TestTagsOrString:
    """溯源字段双形态解析：优先 tags 数组，回退逗号分隔字符串。"""

    def test_prefers_tags_over_fallback(self):
        assert _tags_or_string(["en:china"], "germany") == ["en:china"]

    def test_comma_string_split(self):
        assert _tags_or_string(None, "a, b ,c") == ["a", "b", "c"]

    def test_list_strips_and_drops_empty(self):
        assert _tags_or_string([" a ", "", "b"], None) == ["a", "b"]

    def test_none_and_unexpected_types_yield_empty(self):
        assert _tags_or_string(None, None) == []
        assert _tags_or_string(0, None) == []
        assert _tags_or_string({"a": 1}, None) == []
        assert _tags_or_string(42, None) == []

    def test_tuple_supported(self):
        assert _tags_or_string(("a", "b"), None) == ["a", "b"]


# ═══════════════════════════════════════════════════════════════
# 3. 溯源 6 字段：有值才写、无值不写
# ═══════════════════════════════════════════════════════════════

PROVENANCE_KEYS = (
    "origins",
    "manufacturing_places",
    "purchase_places",
    "brand_owner",
    "generic_name",
    "environment_impact_level",
)


class TestProvenanceFields:
    """6 项溯源字段（前端抽屉契约）写入与诚实性。"""

    def test_all_six_written_from_full_product(self, mapper):
        ki = mapper.map_product(FULL_RAW)["key_ingredients"]
        for key in PROVENANCE_KEYS:
            assert key in ki, f"缺溯源字段 {key}"
        assert ki["origins"] == ["en:italy"]
        assert ki["manufacturing_places"] == ["Alba", "Italy"]
        assert ki["purchase_places"] == ["Tesco"]
        assert ki["brand_owner"] == "Ferrero"
        assert ki["generic_name"] == "Hazelnut spread"
        assert ki["environment_impact_level"] == "high"

    def test_absent_provenance_keys_not_written(self, mapper):
        """诚实渲染：OFF 缺失的溯源字段**不写**该键（不写 null/空串/[] 占位）。"""
        ki = mapper.map_product({"code": "1000000020"})["key_ingredients"]
        for key in PROVENANCE_KEYS:
            assert key not in ki, f"{key} 不应以空值占位写入"

    def test_blank_strings_not_written(self, mapper):
        """纯空白字符串等同缺失 → 不写。"""
        raw = {
            "code": "1000000021",
            "brand_owner": "   ",
            "generic_name": "",
            "environment_impact_level": "\t\n",
            "origins": "",
            "purchase_places": " , ",
        }
        ki = mapper.map_product(raw)["key_ingredients"]
        for key in PROVENANCE_KEYS:
            assert key not in ki

    def test_non_string_scalars_ignored(self, mapper):
        """脏数据：brand_owner/generic_name 为数字/对象 → 不写（不 str() 强转）。"""
        raw = {
            "code": "1000000022",
            "brand_owner": 12345,
            "generic_name": {"name": "x"},
            "environment_impact_level": ["a"],
        }
        ki = mapper.map_product(raw)["key_ingredients"]
        for key in ("brand_owner", "generic_name", "environment_impact_level"):
            assert key not in ki


# ═══════════════════════════════════════════════════════════════
# 4. 数组/标量契约字段诚实性
# ═══════════════════════════════════════════════════════════════

ARRAY_CONTRACT_KEYS = ("labels", "countries", "ingredients", "categories_tags", "stores")


class TestArrayContractFields:
    """数组字段恒写 []（前端 asArray 安全），标量字段缺失不写。"""

    def test_empty_product_writes_empty_arrays(self, mapper):
        ki = mapper.map_product({"code": "1000000030"})["key_ingredients"]
        for key in ARRAY_CONTRACT_KEYS:
            assert ki.get(key) == [], f"{key} 应恒为 []"
        assert ki.get("nutrition") == {}

    def test_scalar_fields_not_written_when_absent(self, mapper):
        ki = mapper.map_product({"code": "1000000031"})["key_ingredients"]
        for key in ("packaging", "quantity", "serving_size", "emb_codes",
                    "nova_group", "nutrition_grade", "additives_n"):
            assert key not in ki, f"{key} 不应写入空值占位"

    def test_tags_and_comma_strings_normalized(self, mapper):
        raw = {
            "code": "1000000032",
            "labels_tags": ["en:organic", "", " en:vegan "],
            "stores": "Carrefour, Walmart",
            "categories_tags": ["en:breakfast-cereals"],
        }
        ki = mapper.map_product(raw)["key_ingredients"]
        assert ki["labels"] == ["en:organic", "en:vegan"]
        assert ki["stores"] == ["Carrefour", "Walmart"]
        assert ki["categories_tags"] == ["en:breakfast-cereals"]

    def test_structured_ingredients_dirty_items_skipped(self, mapper):
        """配料数组里的非 dict / 空 dict 项跳过，percent 非法值跳过而非抛异常。"""
        raw = {
            "code": "1000000033",
            "ingredients": [
                {"text": "全麦粉", "id": "whole-wheat-flour", "percent": 62},
                "not-a-dict",
                42,
                {},
                {"percent": "bad"},
                {"text": "水", "percent": 12.3456789},
            ],
        }
        ki = mapper.map_product(raw)["key_ingredients"]
        assert ki["ingredients"] == [
            {"text": "全麦粉", "id": "whole-wheat-flour", "percent": 62.0},
            {"text": "水", "percent": 12.3457},
        ]

    def test_dirty_nova_and_grade_ignored(self, mapper):
        """脏 nova_group / 非法 nutriscore 不得抛异常，也不得写入非法值。"""
        ki = mapper.map_product(
            {"code": "1000000034", "nova_group": "not-a-number", "nutriscore_grade": "z"}
        )["key_ingredients"]
        assert "nova_group" not in ki
        assert "nutrition_grade" not in ki

        ok = mapper.map_product({"code": "1000000035", "nova_group": "4"})["key_ingredients"]
        assert ok["nova_group"] == 4


# ═══════════════════════════════════════════════════════════════
# 5. 条码长度契约缺口
# ═══════════════════════════════════════════════════════════════


class TestBarcodeLengthContract:
    """【AUDIT-FINDING S2】EAN-8（8 位）产品永远无法按条码补全。

    OFF 的 ``code`` 字段可以是 8 位 EAN-8。后端路由
    ``Path(..., pattern=r"^\\d{10,17}$")``（openfoodfacts.py:173）与前端
    ``openProductDetail`` 的前置校验 ``/^\\d{10,17}$/`` 用同一正则，都把 8 位
    挡掉 → 这类产品只能展示稀疏缓存行，且**静默无提示**。
    """

    def test_ean8_code_passes_through_mapper(self, mapper):
        """数据层可达：mapper 如实输出 8 位 external_id。"""
        result = mapper.map_product({"code": "12345678", "product_name": "EAN-8 小包装"})
        assert result["external_id"] == "12345678"
        assert len(result["external_id"]) == 8

    def test_route_pattern_rejects_ean8(self):
        """固化路由契约：现有 pattern 拒 8 位，放行 12/13/14 位。"""
        pattern = re.compile(r"^\d{10,17}$")
        assert pattern.match("12345678") is None, "8 位 EAN-8 被拒 —— 即审计发现"
        assert pattern.match("123456789012") is not None       # UPC-A
        assert pattern.match("3017620422003") is not None      # EAN-13
        assert pattern.match("12345678901234") is not None     # ITF-14
        # 现有区间还会放行并不存在的 15-17 位（无害，但说明区间未按条码标准取值）
        assert pattern.match("123456789012345") is not None


# ═══════════════════════════════════════════════════════════════
# 6. 两份 mapper 的契约一致性（parity）
# ═══════════════════════════════════════════════════════════════


class TestMapperParity:
    """实时链路 mapper 与导入链路 mapper 必须产出同一 key_ingredients。

    两条链路的产物都会被同一前端抽屉消费：实时搜索/按条码补全用
    ``data_sources`` mapper，DB 存量行由 ``services.openfoodfacts`` mapper 写入。
    key_ingredients 结构一旦漂移，同一个产品「实时看」与「缓存看」字段就会不同。
    """

    def test_key_ingredients_parity_on_full_product(self, mapper):
        a = mapper.map_product(FULL_RAW)["key_ingredients"]
        b = SvcOFFMapper().map_product(FULL_RAW)
        assert b is not None, "导入链路 mapper 不应丢弃完整产品"
        b = b["key_ingredients"]
        assert sorted(a) == sorted(b), (
            f"仅实时有={sorted(set(a) - set(b))}, 仅导入有={sorted(set(b) - set(a))}"
        )
        for key in sorted(a):
            assert a[key] == b[key], f"字段 {key} 不一致：实时={a[key]!r} 导入={b[key]!r}"

    def test_parity_on_nutrition_universe(self, mapper):
        """营养 universe（含排除项/归一/精度）两份实现逐键一致。"""
        raw = {
            "code": "1000000040",
            "product_name": "parity",
            "nutriments": {
                "energy-kcal_100g": 200,
                "energy_100g": 840,
                "proteins_100g": 5,
                "vitamin-d_100g": 1e-7,
                "nova-group_100g": 3,
                "carbon-footprint_100g": 120,
                "water_100g": 70,
            },
        }
        a = _nutrition(mapper.map_product(raw))
        b = _nutrition(SvcOFFMapper().map_product(raw))
        assert a == b

    def test_audit_finding_source_string_differs(self, mapper):
        """【AUDIT-FINDING S3】两份 mapper 给的顶层 ``source`` 不同。

        实时 mapper → ``"openfoodfacts_api"``；导入 mapper → ``"openfoodfacts"``。
        而前端补全门控是 ``source === 'openfoodfacts'``（精确串比较），
        即：**只有导入 mapper 写出的行才可能被补全**。若某个回填/导入脚本改用
        实时 mapper（或 DB 层把 source 覆写成 ``_api`` 后缀），这些缓存行会
        永久失去补全能力且无任何日志。耦合脆弱，建议改为白名单/前缀判定。
        """
        a = mapper.map_product(FULL_RAW)["source"]
        b = SvcOFFMapper().map_product(FULL_RAW)["source"]
        assert a == "openfoodfacts_api"
        assert b == "openfoodfacts"
        assert a != b

    def test_audit_finding_import_mapper_drops_nameless_products(self, mapper):
        """【AUDIT-FINDING S3】导入 mapper 丢弃无名产品，实时 mapper 保留（行为分叉）。

        ``SvcOFFMapper.map_product({"code": ...})`` 返回 None，``OFFMapper`` 返回
        product_name="" 的行。属可接受差异（导入侧过滤垃圾行），但说明两者
        **不是**同一实现，parity 需持续守护。
        """
        raw = {"code": "1000000041"}
        assert mapper.map_product(raw) is not None
        assert SvcOFFMapper().map_product(raw) is None
