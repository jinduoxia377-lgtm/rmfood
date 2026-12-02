"""OFF mapper 数据质量审计回归测试（S1/S2 修复）。

覆盖审计任务要求的五项：
  ① 非营养素元数据不被提取（S1）
  ② 合法营养素仍正常提取、hyphen 命名与值不变
  ③ 两个 mapper（生产 realtime / 导入落库）对同一 raw 的 nutrition 完全一致
  ④ additives_n=0 不被丢（有效 0 值）
  ⑤ 常见 OFF 真实 nutriments 组合（含 fruits-vegetables-legumes / nova-group /
     nutrition-score / carbon-footprint / ph 等）输出干净

另含本轮 S2/S3 修复的回归：
  - 微量营养素 1e-7 级数值不再被 round(...,4) 塌成 0.0
  - energy_100g 归一到 energy-kj，不再与 energy-kj 重复两行
  - 数量单位分流：500 g → weight_g，不再错标成 volume_ml
  - completeness 非数值不再抛异常中断整批映射
  - nutriscore_grade="unknown" 不再写进 nutrition_grade
  - nova_group 字符串 "4.0" 容错解析

真实数据依据（2026-11 实抓 OFF API，见审计报告）：
  - 3017620422003：nutriments 同时含 energy_100g=2252(kJ) 与 energy-kj_100g=2252；
    nova-group_100g=4；fruits-vegetables-*-estimate-from-ingredients_100g=0
  - 3274080005003：calcium_100g=0.113 且 calcium_unit="g"；ph_100g=7.3（无量纲）
  - 8076809513722：fruits-vegetables-nuts_100g=88 且 unit="%"
  - OFF 官方 nutrients taxonomy：nova-group / Nutri-Score "are not a nutrient,
    but we also store [them] in the nutrition facts table"；fruits-vegetables-* 与
    collagen-meat-protein-ratio 单位 %；ph 无单位；water-hardness 单位 mmol/l。
"""

import pytest

from app.services.data_sources.openfoodfacts.mapper import OFFMapper as DataSourceMapper
from app.services.openfoodfacts.mapper import OFFMapper as ImportMapper

# 前端 RetailProductDetailDrawer 读取的 6 项溯源/属性契约字段
PROVENANCE_KEYS = [
    "origins",
    "manufacturing_places",
    "purchase_places",
    "brand_owner",
    "generic_name",
    "environment_impact_level",
]

# 必须被排除的非营养素键（去掉 _100g 后的键名）
NON_NUTRIENT_KEYS = [
    "nutrition-score-fr",
    "nutrition-score-uk",
    "nutrition-score-generic",
    "nutriscore-score",
    "nova-group",
    "carbon-footprint",
    "carbon-footprint-from-meat-and-milk",
    "environmental-score",
    "ecoscore-score",
    "fruits-vegetables-legumes",
    "fruits-vegetables-nuts",
    "fruits-vegetables-nuts-dried",
    "fruits-vegetables-nuts-estimate-from-ingredients",
    "fruits-vegetables-legumes-estimate-from-ingredients",
    "collagen-meat-protein-ratio",
    "water-hardness",
    "energy-from-fat",
    "ph",
]


@pytest.fixture(params=[DataSourceMapper, ImportMapper], ids=["data_sources", "import"])
def mapper(request):
    """两个 mapper 都必须满足同一组数据质量断言（同步契约）。"""
    return request.param()


def _raw(**overrides):
    """构造最小可映射 raw（import mapper 要求 code + product_name）。"""
    raw = {
        "code": "3017620422003",
        "product_name": "Nutella",
        "brands": "Ferrero",
    }
    raw.update(overrides)
    return raw


def _nutrition(mapper, raw):
    mapped = mapper.map_product(raw)
    assert mapped is not None, "产品应可映射"
    return mapped["key_ingredients"]["nutrition"]


class TestNonNutrientMetadataExcluded:
    """① S1：非营养素元数据不得进入 nutrition。"""

    def test_lead_repro_input_produces_clean_nutrition(self, mapper):
        """lead 复现输入：实际输出必须只剩真实营养素。"""
        nutrition = _nutrition(mapper, _raw(nutriments={
            "energy-kcal_100g": 250,
            "proteins_100g": 10,
            "nutrition-score-fr_100g": 12,
            "nova-group_100g": 4,
            "carbon-footprint_100g": 350,
            "fruits-vegetables-legumes_100g": 20,
            "water_100g": 60,
            "alcohol_100g": 0,
            "salt_100g": 1.2,
        }))
        assert nutrition == {
            "energy-kcal": 250.0,
            "proteins": 10.0,
            "salt": 1.2,
            "water": 60.0,  # 可选营养成分（g/100g），按审计结论保留
        }, f"nutrition 被非营养素污染: {sorted(nutrition)}"

    @pytest.mark.parametrize("bad_key", NON_NUTRIENT_KEYS)
    def test_each_non_nutrient_family_excluded(self, mapper, bad_key):
        """逐族验证排除清单（评分/分级/环境/比例/无量纲/派生能量）。"""
        nutrition = _nutrition(mapper, _raw(nutriments={
            f"{bad_key}_100g": 12,
            "proteins_100g": 3.2,
        }))
        assert bad_key not in nutrition, f"{bad_key} 不应进入 nutrition"
        assert nutrition == {"proteins": 3.2}

    def test_estimate_variants_excluded_by_substring(self, mapper):
        """含 estimate 的新变体也不能漏网（前缀/子串模式而非硬编码）。"""
        nutrition = _nutrition(mapper, _raw(nutriments={
            "sugars-estimate_100g": 9,
            "fruits-vegetables-legumes-estimate_100g": 40,
            "proteins-estimated-by-some-new-method_100g": 5,
            "proteins_100g": 6,
        }))
        assert nutrition == {"proteins": 6.0}
        assert all("estimate" not in k for k in nutrition)

    def test_ph_is_not_a_mass(self, mapper):
        """真实 OFF：ph_100g=7.3（无量纲），不得当 7.3 g 展示。"""
        nutrition = _nutrition(mapper, _raw(nutriments={"ph_100g": 7.3}))
        assert nutrition == {}


class TestLegitNutrientsPreserved:
    """② 合法营养素照常提取，键名/值不变。"""

    def test_real_off_nutella_coordinates(self, mapper):
        """真实 OFF Nutella nutriments（去掉非营养元数据后）应完整保留。"""
        nutrition = _nutrition(mapper, _raw(nutriments={
            "energy-kcal_100g": 539,
            "energy-kj_100g": 2252,
            "proteins_100g": 6.3,
            "fat_100g": 30.9,
            "saturated-fat_100g": 10.6,
            "carbohydrates_100g": 57.5,
            "sugars_100g": 56.3,
            "salt_100g": 0.107,
            "sodium_100g": 0.0428,
            "added-sugars_100g": 52.13,
        }))
        assert nutrition["energy-kcal"] == 539.0
        assert nutrition["energy-kj"] == 2252.0
        assert nutrition["saturated-fat"] == 10.6
        assert nutrition["added-sugars"] == 52.13
        assert nutrition["salt"] == 0.107
        assert "serving-size" not in nutrition

    def test_micro_nutrients_keep_precision_below_1e4(self, mapper):
        """1e-7 g（0.1 µg）级维生素不得被 round(...,4) 塌成 0.0。"""
        nutrition = _nutrition(mapper, _raw(nutriments={
            "vitamin-d_100g": 1e-7,
            "vitamin-b12_100g": 3e-7,
            "vitamin-a_100g": 0.00012,
        }))
        assert nutrition["vitamin-d"] == pytest.approx(1e-7, rel=1e-6)
        assert nutrition["vitamin-b12"] == pytest.approx(3e-7, rel=1e-6)
        assert nutrition["vitamin-a"] == pytest.approx(0.00012, rel=1e-6)

    def test_hyphen_naming_and_suffix_stripped(self, mapper):
        nutrition = _nutrition(mapper, _raw(nutriments={
            "saturated-fat_100g": 1.1,
            "trans-fat_100g": 0.2,
            "vitamin-c_100g": 0.5,
            "omega-3-fats_100g": 0.3,
        }))
        assert set(nutrition) == {"saturated-fat", "trans-fat", "vitamin-c", "omega-3-fats"}
        assert all(not k.endswith("_100g") for k in nutrition)

    def test_water_and_alcohol_kept(self, mapper):
        """water（g/100g）与 alcohol（% vol，业务保留）都不在排除清单。"""
        nutrition = _nutrition(mapper, _raw(nutriments={
            "water_100g": 60,
            "alcohol_100g": 5,
        }))
        assert nutrition == {"water": 60.0, "alcohol": 5.0}

    def test_non_numeric_values_skipped_without_fabrication(self, mapper):
        nutrition = _nutrition(mapper, _raw(nutriments={
            "proteins_100g": "traces",
            "salt_100g": "0.5",
            "serving-size": "15g",
        }))
        # "0.5" 可解析 → 保留；"traces" 非数值 → 跳过
        assert nutrition == {"salt": 0.5}

    def test_malformed_nutriments_type_does_not_crash(self, mapper):
        nutrition = _nutrition(mapper, _raw(nutriments=["not", "a", "dict"]))
        assert nutrition == {}


class TestEnergyCanonicalization:
    """S3：energy_100g 与 energy-kj_100g 是同一份 kJ 能量，不能重复展示两行。"""

    def test_energy_and_energy_kj_collapse_to_single_key(self, mapper):
        nutrition = _nutrition(mapper, _raw(nutriments={
            "energy_100g": 2252,
            "energy-kj_100g": 2252,
            "energy-kcal_100g": 539,
        }))
        assert "energy" not in nutrition, "energy 应归一到 energy-kj"
        assert nutrition["energy-kj"] == 2252.0
        assert nutrition["energy-kcal"] == 539.0
        # 只应有一个 kJ 能量键
        assert sum(1 for k in nutrition if k.startswith("energy")) == 2

    def test_energy_only_aliased_to_energy_kj(self, mapper):
        nutrition = _nutrition(mapper, _raw(nutriments={"energy_100g": 1000}))
        assert nutrition == {"energy-kj": 1000.0}

    def test_energy_kj_wins_when_values_differ(self, mapper):
        nutrition = _nutrition(mapper, _raw(nutriments={
            "energy_100g": 1000,
            "energy-kj_100g": 1010,
        }))
        assert nutrition == {"energy-kj": 1010.0}


class TestDualMapperConsistency:
    """③ 两个 mapper 对同一 raw 的 nutrition 与 6 项溯源字段完全一致。"""

    RAW = _raw(
        quantity="400g",
        serving_size="15g",
        packaging="Plastic jar",
        emb_codes="E MB 203456",
        additives_n=2,
        nova_group=4,
        nutriscore_grade="e",
        origins_tags=["en:france", "en:italy"],
        manufacturing_places="Hamburg, Germany",
        purchase_places_tags=["en:china", "en:united-states"],
        brand_owner="Ferrero International S.A.",
        generic_name="Chocolate hazelnut spread",
        environment_impact_level="high",
        labels_tags=["en:palm-oil-free", "en:no-gluten"],
        countries_tags=["en:france", "en:china"],
        stores_tags=["Carrefour", "Auchan"],
        categories_tags=["en:spreads", "en:sweet-spreads"],
        ingredients=[{"text": "Sugar", "id": "en:sugar", "percent": 56.3}],
        nutriments={
            "energy-kcal_100g": 539.0,
            "energy_100g": 2252.0,
            "energy-kj_100g": 2252.0,
            "proteins_100g": 6.3,
            "fat_100g": 30.9,
            "saturated-fat_100g": 10.6,
            "carbohydrates_100g": 57.5,
            "sugars_100g": 56.3,
            "fiber_100g": 3.2,
            "sodium_100g": 0.107,
            "salt_100g": 0.267,
            "vitamin-c_100g": 0.012,
            "vitamin-d_100g": 1e-7,
            "calcium_100g": 0.113,
            "ph_100g": 7.3,
            "fruits-vegetables-nuts_100g": 88,
            "nova-group_100g": 4,
            "nutrition-score-fr_100g": 12,
            "carbon-footprint_100g": 350,
            "alcohol_100g": 0,
            "water_100g": 60,
        },
    )

    def test_nutrition_identical(self):
        a = DataSourceMapper().map_product(dict(self.RAW))
        b = ImportMapper().map_product(dict(self.RAW))
        na, nb = a["key_ingredients"]["nutrition"], b["key_ingredients"]["nutrition"]
        assert na == nb, f"nutrition 不一致: only_A={sorted(set(na) - set(nb))} only_B={sorted(set(nb) - set(na))}"
        assert sorted(na) == sorted(nb)

    def test_provenance_fields_identical(self):
        a = DataSourceMapper().map_product(dict(self.RAW))["key_ingredients"]
        b = ImportMapper().map_product(dict(self.RAW))["key_ingredients"]
        for key in PROVENANCE_KEYS:
            assert a.get(key) == b.get(key), f"{key} 不一致: {a.get(key)!r} != {b.get(key)!r}"
        assert a["origins"] == ["en:france", "en:italy"]
        assert a["manufacturing_places"] == ["Hamburg", "Germany"]
        assert a["purchase_places"] == ["en:china", "en:united-states"]
        assert a["brand_owner"] == "Ferrero International S.A."
        assert a["generic_name"] == "Chocolate hazelnut spread"
        assert a["environment_impact_level"] == "high"

    def test_scalar_contract_fields_identical(self):
        a = DataSourceMapper().map_product(dict(self.RAW))["key_ingredients"]
        b = ImportMapper().map_product(dict(self.RAW))["key_ingredients"]
        for key in ("nova_group", "nutrition_grade", "additives_n", "serving_size"):
            assert a.get(key) == b.get(key), f"{key} 不一致: {a.get(key)!r} != {b.get(key)!r}"


class TestZeroValueRetention:
    """④ 有效 0 值：additives_n=0 表示「无添加剂」，必须保留。"""

    def test_additives_n_zero_is_kept(self, mapper):
        mapped = mapper.map_product(_raw(additives_n=0))
        assert mapped["key_ingredients"].get("additives_n") == 0, "additives_n=0 被丢了"

    @pytest.mark.parametrize("value", [0, "0", "0.0", 0.0])
    def test_additives_n_zero_variants_kept(self, mapper, value):
        mapped = mapper.map_product(_raw(additives_n=value))
        assert mapped["key_ingredients"].get("additives_n") == 0

    def test_additives_n_missing_key_absent(self, mapper):
        mapped = mapper.map_product(_raw())
        assert "additives_n" not in mapped["key_ingredients"]

    def test_zero_nutrient_values_are_omitted_by_policy(self, mapper):
        """0 g 营养按现行审计结论丢弃（与既有 round-trip 契约一致）。"""
        nutrition = _nutrition(mapper, _raw(nutriments={
            "alcohol_100g": 0,
            "fiber_100g": 0,
            "sugars_100g": 0,
            "proteins_100g": 1,
        }))
        assert nutrition == {"proteins": 1.0}


class TestRealWorldCombos:
    """⑤ 常见 OFF 真实 nutriments 组合输出干净。"""

    def test_basilico_like_percentage_and_ph_family(self, mapper):
        """真实 OFF 8076809513722 / 3274080005003 组合：比例、pH、估价比例全排除。"""
        nutrition = _nutrition(mapper, _raw(nutriments={
            "energy-kcal_100g": 24,
            "proteins_100g": 1.6,
            "salt_100g": 0.02,
            "water_100g": 94,
            "fruits-vegetables-nuts_100g": 88,
            "fruits-vegetables-legumes-estimate-from-ingredients_100g": 91.95,
            "ph_100g": 7.3,
            "nova-group_100g": 1,
            "nutrition-score-fr_100g": -2,
            "ecoscore-score_100g": 55,
            "carbon-footprint_100g": 120,
            "energy-from-fat_100g": 9,
        }))
        assert nutrition == {
            "energy-kcal": 24.0,
            "proteins": 1.6,
            "salt": 0.02,
            "water": 94.0,
        }

    def test_mixed_real_world_payload_has_no_metadata_keys(self, mapper):
        nutrition = _nutrition(mapper, _raw(nutriments={
            "energy-kcal_100g": 250,
            "energy-kj_100g": 1046,
            "proteins_100g": 10,
            "fat_100g": 8,
            "saturated-fat_100g": 2,
            "carbohydrates_100g": 30,
            "sugars_100g": 12,
            "fiber_100g": 3,
            "salt_100g": 1.2,
            "sodium_100g": 0.48,
            "calcium_100g": 0.113,
            "iron_100g": 0.0025,
            "vitamin-c_100g": 0.05,
            "vitamin-d_100g": 1e-7,
            "nova-group_100g": 4,
            "nutrition-score-fr_100g": 12,
            "nutrition-score-uk_100g": 11,
            "carbon-footprint_100g": 350,
            "environmental-score_100g": 40,
            "fruits-vegetables-legumes_100g": 20,
            "fruits-vegetables-nuts-estimate-from-ingredients_100g": 5,
            "collagen-meat-protein-ratio_100g": 30,
            "water-hardness_100g": 12,
            "ph_100g": 6.8,
            "energy-from-fat_100g": 288,
            "water_100g": 60,
            "alcohol_100g": 0,
            "serving-size": "30 g",
            "proteins": 10,
        }))
        for bad in NON_NUTRIENT_KEYS:
            assert bad not in nutrition, f"非营养素 {bad} 泄漏进 nutrition"
        assert nutrition == {
            "energy-kcal": 250.0,
            "energy-kj": 1046.0,
            "proteins": 10.0,
            "fat": 8.0,
            "saturated-fat": 2.0,
            "carbohydrates": 30.0,
            "sugars": 12.0,
            "fiber": 3.0,
            "salt": 1.2,
            "sodium": 0.48,
            "calcium": 0.113,
            "iron": 0.0025,
            "vitamin-c": 0.05,
            "vitamin-d": pytest.approx(1e-7, rel=1e-6),
            "water": 60.0,
        }


class TestSilentDataLossFixes:
    """S2/S3：静默丢数据 / 错标单位的回归。"""

    def test_quantity_grams_go_to_weight_not_volume(self, mapper):
        mapped = mapper.map_product(_raw(quantity="500 g"))
        assert mapped["weight_g"] == 500.0
        assert mapped["volume_ml"] is None, "克重被错标成体积（500 g → 500 ml）"

    def test_quantity_ml_goes_to_volume(self, mapper):
        mapped = mapper.map_product(_raw(quantity="250 ml"))
        assert mapped["volume_ml"] == 250.0
        assert mapped["weight_g"] is None

    def test_quantity_kg_normalized_to_grams(self, mapper):
        mapped = mapper.map_product(_raw(quantity="1.5 kg"))
        assert mapped["weight_g"] == 1500.0
        assert mapped["volume_ml"] is None

    def test_nutriscore_unknown_not_written(self, mapper):
        mapped = mapper.map_product(_raw(nutriscore_grade="unknown"))
        assert "nutrition_grade" not in mapped["key_ingredients"]

    @pytest.mark.parametrize("raw_nova", [4, 4.0, "4", "4.0"])
    def test_nova_string_numeric_parsed(self, mapper, raw_nova):
        mapped = mapper.map_product(_raw(nova_group=raw_nova))
        assert mapped["key_ingredients"].get("nova_group") == 4


class TestDualMapperFallbacks:
    """S3：顶层脏值不应吞掉 nutriments 里的可用整数，数组契约字段两 mapper 一致。"""

    def test_nova_and_additives_fallback_to_nutriments_when_top_level_dirty(self, mapper):
        mapped = mapper.map_product(_raw(
            nova_group="not-a-number",
            additives_n="x",
            nutriments={"nova-group": "4", "additives_n": 3},
        ))
        ki = mapped["key_ingredients"]
        assert ki["nova_group"] == 4
        assert ki["additives_n"] == 3

    def test_arrays_always_written_as_empty_lists(self, mapper):
        ki = mapper.map_product(_raw())["key_ingredients"]
        for key in ("labels", "countries", "stores", "ingredients", "categories_tags"):
            assert ki.get(key) == [], f"{key} 应为 []（前端 asArray 契约，两 mapper 一致）"


class TestDataSourceMapperRobustness:
    """生产 realtime mapper 特有的批次健壮性（导入 mapper 不读 completeness）。"""

    def test_completeness_non_numeric_does_not_crash(self):
        mapped = DataSourceMapper().map_product(_raw(completeness="not-a-number"))
        assert mapped is not None
        assert mapped["data_quality"] == 0.5

    def test_completeness_clamped(self):
        assert DataSourceMapper().map_product(_raw(completeness=1.7))["data_quality"] == 1.0
        assert DataSourceMapper().map_product(_raw(completeness=-0.2))["data_quality"] == 0.0

    def test_map_products_batch_survives_bad_completeness(self):
        """旧实现 float("bad") 抛异常会中断整批；现在只影响该条的 quality。"""
        mapper = DataSourceMapper()
        results = mapper.map_products([
            _raw(code="1", completeness="bad"),
            _raw(code="2", completeness=0.8),
        ])
        assert [r["external_id"] for r in results] == ["1", "2"]
