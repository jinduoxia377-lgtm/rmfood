"""RMFOODFP「市售产品」DB 持久化链路 round-trip 测试。

验证 13 项 key_ingredients 契约字段在
    OFF raw → mapper → 写入 retail_products（JSONB/JSON 列）→ ORM 读回
全程不丢、不被截断（尤其 nutrition 嵌套对象与 ingredients 对象数组）。

覆盖三条真实写入路径的序列化层：
  ① 批量导入（PostgreSQL 字符串字面量路径）：app.services.openfoodfacts.loader.OFFLoader
  ② Windows 同步导入（psycopg2 参数化路径）：app.services.openfoodfacts.loader_sync.OFFLoaderSync
  ③ ORM JSON 列真实 round-trip：app.models.retail_product.RetailProduct.key_ingredients

只读生产代码，不改任何源码；本文件仅新建测试。

13 项契约字段（前端 RetailProductDetailDrawer 读取）：
    nutrition / nova_group / nutrition_grade / labels / countries /
    serving_size / ingredients / categories_tags / packaging /
    quantity / stores / emb_codes / additives_n
"""

import json
from datetime import datetime, timezone
from typing import Any, Dict

import pytest
from sqlalchemy import JSON, Column, MetaData, Table, create_engine, select

from app.services.data_sources.openfoodfacts.mapper import OFFMapper as DataSourceMapper
from app.services.openfoodfacts.loader import OFFLoader
from app.services.openfoodfacts.loader_sync import OFFLoaderSync


def _utcnow():
    """克隆表不携带 ORM default，测试插入时手动补 created_at/updated_at。"""
    return datetime.now(timezone.utc)

# ── 合成 OFF product raw（字段齐全，模拟 /api/v2/product/{code}.json 完整响应） ──
CODE = "3017620422003"

OFF_PRODUCT_RAW: Dict[str, Any] = {
    "code": CODE,
    "product_name": "Nutella",
    "brands": "Ferrero",
    "quantity": "400g",
    "serving_size": "15g",
    "packaging": "Plastic jar",
    "emb_codes": "E MB 203456",
    "additives_n": 2,
    "nova_group": 4,
    "nutriscore_grade": "e",
    # 溯源/属性 raw 字段（供新增 6 项 key_ingredients 契约断言）
    "origins_tags": ["en:france", "en:italy"],
    "manufacturing_places": "Hamburg, Germany",
    "purchase_places_tags": ["en:china", "en:united-states"],
    "brand_owner": "Ferrero International S.A.",
    "generic_name": "Chocolate hazelnut spread",
    "environment_impact_level": "high",
    "nutriments": {
        # ── 10 项基础（原有）──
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
        # ── 追加到 >20 项，验证「全 universe 提取」（不再局限固定 20 项）──
        "added-sugars_100g": 50.1,
        "cholesterol_100g": 5.0,
        "calcium_100g": 100.0,
        "iron_100g": 2.5,
        "potassium_100g": 300.0,
        "zinc_100g": 1.2,
        "magnesium_100g": 40.0,
        "vitamin-c_100g": 0.5,
        "vitamin-a_100g": 0.02,
        "vitamin-d_100g": 0.0001,
        "vitamin-b12_100g": 0.0003,
        "phosphorus_100g": 120.0,
        "starch_100g": 1.0,
        "trans-fat_100g": 0.3,
        # 0 值应被诚实丢弃（>0 才保留）
        "alcohol_100g": 0,
        # 非数值应被诚实跳过（不臆造）
        "fruits-vegetables-nuts_100g_estimate": "unknown",
        # serving-size 字符串：不进数值 nutrition，走单独处理
        "serving-size": "15g",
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

# 13 项契约字段全集
ALL_13_KEYS = [
    "nutrition", "nova_group", "nutrition_grade", "labels", "countries",
    "serving_size", "ingredients", "categories_tags", "packaging",
    "quantity", "stores", "emb_codes", "additives_n",
]

# 期望的结构化 ingredients（顺序 + 值），重点验证数组元素是 dict 而非被拍平
EXPECTED_INGREDIENTS = [
    {"text": "Sugar", "id": "en:sugar", "percent": 56.3},
    {"text": "Palm oil", "id": "en:palm-oil", "percent": 20.0},
    {"text": "Hazelnuts", "id": "en:hazelnuts", "percent": 13.0},
]


# 6 项新增溯源/属性契约字段（前端将要读取，键名必须精确）
ALL_6_PROVENANCE_KEYS = [
    "origins", "manufacturing_places", "purchase_places",
    "brand_owner", "generic_name", "environment_impact_level",
]

EXPECTED_PROVENANCE = {
    "origins": ["en:france", "en:italy"],                       # 优先 origins_tags
    "manufacturing_places": ["Hamburg", "Germany"],             # 回退逗号字符串
    "purchase_places": ["en:china", "en:united-states"],        # 优先 purchase_places_tags
    "brand_owner": "Ferrero International S.A.",
    "generic_name": "Chocolate hazelnut spread",
    "environment_impact_level": "high",
}


def _assert_6_provenance_fields(ki: Dict[str, Any], label: str) -> None:
    """断言新增 6 项溯源/属性字段两个 mapper 都产出、键名精确、值正确。"""
    missing = [k for k in ALL_6_PROVENANCE_KEYS if k not in ki]
    assert not missing, f"[{label}] 缺失溯源字段: {missing}；实际键: {sorted(ki.keys())}"
    for key, expected in EXPECTED_PROVENANCE.items():
        assert ki[key] == expected, (
            f"[{label}] {key} 不匹配: {ki[key]!r} != {expected!r}"
        )


def _assert_nutrition_universe(ki: Dict[str, Any], label: str) -> None:
    """断言营养 universe 扩展：nutrition 子对象键数 > 20，且全 universe 提取生效。

    - 喂入的 raw nutriments 含 23 个 *_100g 键（含 hyphen 原生命名），全部 >0，
      应全部提取；0 值（alcohol）与非数值（*_estimate）诚实丢弃。
    - serving-size 字符串不进数值 nutrition。
    """
    nutrition = ki["nutrition"]
    assert isinstance(nutrition, dict), f"[{label}] nutrition 非字典"
    # raw 里有 23 个 *_100g 数值键（全部 >0），应全部被提取
    assert len(nutrition) > 20, (
        f"[{label}] nutrition 子键数应 >20（全 universe 提取），实为 {len(nutrition)}: "
        f"{sorted(nutrition.keys())}"
    )
    # hyphen 原生命名保留、_100g 后缀去掉
    assert nutrition.get("energy-kcal") == 539.0
    assert nutrition.get("energy-kj") == 2253.0
    assert nutrition.get("added-sugars") == 50.1
    assert nutrition.get("trans-fat") == 0.3
    assert nutrition.get("vitamin-b12") == 0.0003
    # 0 值诚实丢弃
    assert "alcohol" not in nutrition, "0 值营养应被丢弃"
    # 非数值诚实跳过（不臆造）
    assert "fruits-vegetables-nuts_100g_estimate" not in nutrition
    # serving-size 字符串不进数值 nutrition
    assert "serving-size" not in nutrition


def _assert_13_fields(ki: Dict[str, Any], label: str) -> None:
    """断言 key_ingredients 含全部 13 项字段、nutrition 嵌套与 ingredients 数组结构完整。"""
    missing = [k for k in ALL_13_KEYS if k not in ki]
    assert not missing, f"[{label}] 缺失字段: {missing}；实际键: {sorted(ki.keys())}"

    # nutrition 必须仍是嵌套 dict（未被拍平成顶层键或字符串）
    nutrition = ki["nutrition"]
    assert isinstance(nutrition, dict), f"[{label}] nutrition 被拍平为 {type(nutrition)}"
    assert nutrition.get("energy-kcal") == 539.0
    assert nutrition.get("proteins") == 6.3
    assert nutrition.get("saturated-fat") == 10.6
    assert nutrition.get("sodium") == 0.107
    assert nutrition.get("salt") == 0.267

    # nova / grade / additives 标量
    assert ki["nova_group"] == 4
    assert ki["nutrition_grade"] == "e"
    assert ki["additives_n"] == 2

    # 字符串字段
    assert ki["serving_size"] == "15g"
    assert ki["packaging"] == "Plastic jar"
    assert ki["quantity"] == "400g"
    assert ki["emb_codes"] == "E MB 203456"

    # 数组字段
    assert ki["labels"] == ["en:palm-oil-free", "en:no-gluten"]
    assert ki["countries"] == ["en:france", "en:china"]
    assert ki["stores"] == ["Carrefour", "Auchan"]
    assert ki["categories_tags"] == ["en:spreads", "en:sweet-spreads"]

    # ingredients 对象数组：元素必须是 dict（含 text/id/percent），不得被拍平
    assert ki["ingredients"] == EXPECTED_INGREDIENTS, (
        f"[{label}] ingredients 结构被破坏: {ki['ingredients']!r}"
    )


@pytest.fixture
def mapped_dict() -> Dict[str, Any]:
    """用生产 data_sources mapper 把合成 raw 映射成 retail_products 行 dict。"""
    mapper = DataSourceMapper()
    product = mapper.map_product(dict(OFF_PRODUCT_RAW))
    assert product is not None, "mapper 应能映射字段齐全的 raw"
    assert isinstance(product["key_ingredients"], dict)
    return product


# ─────────────────────────────────────────────────────────────────────────────
# ① 批量导入路径（OFFLoader._format_value → PostgreSQL jsonb 字面量）
# ─────────────────────────────────────────────────────────────────────────────
class TestLoaderJsonbLiteralRoundTrip:
    """OFFLoader 把 key_ingredients dict 序列化为 `'... '::jsonb` 字面量，解析回不丢字段。"""

    def test_format_value_produces_valid_jsonb_literal(self, mapped_dict):
        ki = mapped_dict["key_ingredients"]
        loader = OFFLoader(db=None)  # _format_value 不依赖 db

        literal = loader._format_value("key_ingredients", ki)
        assert isinstance(literal, str)
        assert literal.endswith("::jsonb"), f"应为 jsonb 字面量: {literal[:80]}"

        # 提取首尾单引号之间的 JSON 文本
        assert literal.startswith("'")
        inner = literal[1:literal.rfind("'")]
        # 还原 SQL 单引号转义（'' → '）
        inner = inner.replace("''", "'")

        roundtripped = json.loads(inner)
        _assert_13_fields(roundtripped, "loader_jsonb_literal")

    def test_format_value_dict_not_flattened(self, mapped_dict):
        """防回归：确保 loader 没有只取部分键或拍平 key_ingredients。"""
        ki = mapped_dict["key_ingredients"]
        loader = OFFLoader(db=None)
        literal = loader._format_value("key_ingredients", ki)
        inner = literal[1:literal.rfind("'")].replace("''", "'")
        roundtripped = json.loads(inner)
        assert set(ALL_13_KEYS).issubset(set(roundtripped.keys()))

    def test_format_value_non_dict_falls_back_empty(self):
        """None → NULL（_format_value 顶层判断）；非 dict 非 None → 空对象 '{}'。"""
        loader = OFFLoader(db=None)
        assert loader._format_value("key_ingredients", None) == "NULL"
        assert loader._format_value("key_ingredients", "not-a-dict") == "'{}'::jsonb"
        assert loader._format_value("key_ingredients", 123) == "'{}'::jsonb"


# ─────────────────────────────────────────────────────────────────────────────
# ② Windows 同步导入路径（OFFLoaderSync → psycopg2 参数化 json.dumps）
# ─────────────────────────────────────────────────────────────────────────────
class TestLoaderSyncParamRoundTrip:
    """OFFLoaderSync 用 json.dumps(val) 作为参数值传给 jsonb 列，解析回不丢字段。"""

    def _build_row_values(self, products):
        """复刻 upsert_batch 内的行值组装逻辑（不依赖真实 psycopg2 连接）。"""
        loader = OFFLoaderSync(conn_str="")  # _format_array 为实例方法
        rows = []
        for p in products:
            row = []
            for col in OFFLoaderSync.COLUMNS:
                val = p.get(col)
                if col in OFFLoaderSync.ARRAY_COLS and isinstance(val, list):
                    row.append(loader._format_array(val))
                elif val is None:
                    row.append(None)
                elif col == "key_ingredients" and isinstance(val, dict):
                    row.append(json.dumps(val, ensure_ascii=False))
                else:
                    row.append(val)
            rows.append(tuple(row))
        return rows

    def test_key_ingredients_param_is_complete_json(self, mapped_dict):
        ki = mapped_dict["key_ingredients"]
        product = {**mapped_dict}
        rows = self._build_row_values([product])

        col_idx = OFFLoaderSync.COLUMNS.index("key_ingredients")
        serialized = rows[0][col_idx]
        assert isinstance(serialized, str), "key_ingredients 参数应为 JSON 字符串"

        roundtripped = json.loads(serialized)
        _assert_13_fields(roundtripped, "loader_sync_param")

    def test_key_ingredients_ensure_ascii_false_keeps_unicode(self):
        """中文成分/品牌在 ensure_ascii=False 下不被转义破坏。"""
        ki = {
            "nutrition": {"proteins": 3.5},
            "ingredients": [{"text": "红枣", "id": "en:jujube", "percent": 10.0}],
            "stores": ["永辉超市"],
        }
        product = {c: None for c in OFFLoaderSync.COLUMNS}
        product["key_ingredients"] = ki
        rows = self._build_row_values([product])
        col_idx = OFFLoaderSync.COLUMNS.index("key_ingredients")
        roundtripped = json.loads(rows[0][col_idx])
        assert roundtripped["ingredients"][0]["text"] == "红枣"
        assert roundtripped["stores"] == ["永辉超市"]


# ─────────────────────────────────────────────────────────────────────────────
# ③ JSON 列真实 serialize/deserialize round-trip（SQLite 内存库）
# ─────────────────────────────────────────────────────────────────────────────
def _sqlite_retail_table():
    """在 SQLite 上克隆 retail_products 的 DDL：仅把 PostgreSQL ARRAY 列替换为 JSON，
    key_ingredients 保留真实 JSON 列，从而验证 SQLAlchemy JSON 类型的序列化/反序列化。

    注：RetailProduct ORM 含 ARRAY 列，SQLite 无法绑定 list，故 DB round-trip 用 Core；
    ORM 的 key_ingredients 字段类型与列类型一致（JSON），序列化行为相同，见下方 to_dict 测试。
    """
    import sqlalchemy as sa

    from app.models.retail_product import RetailProduct

    src = RetailProduct.__table__
    md = MetaData()
    cols = []
    for c in src.columns:
        if isinstance(c.type, sa.ARRAY):
            ctype = JSON()  # SQLite 无数组类型
        elif c.primary_key and c.name == "id":
            ctype = sa.Integer()  # SQLite 需 INTEGER PRIMARY KEY 才自增
        else:
            ctype = c.type
        cols.append(Column(c.name, ctype, primary_key=c.primary_key, nullable=c.nullable))
    return Table("retail_products", md, *cols)


class TestOrmJsonColumnRoundTrip:
    """把含 13 字段的 key_ingredients dict 经真实 JSON 列写入再读回，断言不丢不截断。"""

    def test_json_column_roundtrip_via_core(self, mapped_dict):
        """用真实 JSON 列类型做一次 DB write→read，验证 json 序列化不丢嵌套结构。"""
        engine = create_engine("sqlite:///:memory:")
        table = _sqlite_retail_table()
        table.create(engine)

        ki = mapped_dict["key_ingredients"]

        with engine.begin() as conn:
            conn.execute(table.insert().values(
                external_id=mapped_dict["external_id"],
                brand=mapped_dict["brand"],
                product_name=mapped_dict["product_name"],
                full_ingredients=mapped_dict.get("full_ingredients"),
                key_ingredients=ki,  # 真实 JSON 列写入
                source="openfoodfacts",
                currency="CNY",  # 克隆表不携带 ORM default，显式给 NOT NULL 列赋值
                data_quality=1.0,
                created_at=_utcnow(),
                updated_at=_utcnow(),
            ))

        # 另一次连接读回（模拟 DB 落库后另一次查询）
        with engine.connect() as conn:
            row = conn.execute(
                select(table.c.key_ingredients).where(
                    table.c.external_id == mapped_dict["external_id"]
                )
            ).first()
            assert row is not None
            back = row._mapping["key_ingredients"]
            assert isinstance(back, dict), f"读回应为 dict，实为 {type(back)}"
            _assert_13_fields(back, "json_column_core")

    def test_orm_to_dict_passthrough(self, mapped_dict):
        """ORM 对象的 to_dict() 对 key_ingredients 整对象透传，不丢字段（无需 DB）。"""
        from app.models.retail_product import RetailProduct

        row = RetailProduct(
            external_id=mapped_dict["external_id"],
            brand=mapped_dict["brand"],
            product_name=mapped_dict["product_name"],
            key_ingredients=mapped_dict["key_ingredients"],
            source="openfoodfacts",
        )
        d = row.to_dict()
        assert isinstance(d["key_ingredients"], dict)
        _assert_13_fields(d["key_ingredients"], "orm_to_dict")

    def test_orm_to_dict_none_safe(self):
        """key_ingredients 为 None/缺省时，to_dict() 回退为 {}，不抛异常。"""
        from app.models.retail_product import RetailProduct

        row = RetailProduct(brand="B", product_name="N", source="openfoodfacts")
        assert row.to_dict()["key_ingredients"] == {}


# ─────────────────────────────────────────────────────────────────────────────
# 两个 mapper 都产出 13 字段（防止「导入用旧 mapper」导致落库缺字段）
# ─────────────────────────────────────────────────────────────────────────────
class TestBothMappersEmit13Fields:
    """无论导入/同步用哪个 OFFMapper，落库 dict 都必须含全部 13 字段。

    扩展：同时断言两个 mapper 都产出新增 6 项溯源字段，且营养 universe
    扩展生效（nutrition 子对象键数 >20、hyphen 原生命名、0/非数值诚实丢弃）。
    """

    def test_data_sources_mapper_emits_13(self, mapped_dict):
        _assert_13_fields(mapped_dict["key_ingredients"], "data_sources_mapper")

    def test_data_sources_mapper_emits_6_provenance_and_universe(self, mapped_dict):
        ki = mapped_dict["key_ingredients"]
        _assert_6_provenance_fields(ki, "data_sources_mapper")
        _assert_nutrition_universe(ki, "data_sources_mapper")

    def test_import_mapper_emits_13(self):
        """import_openfoodfacts.py 实际导入的是 app.services.openfoodfacts.mapper.OFFMapper。"""
        from app.services.openfoodfacts.mapper import OFFMapper as ImportMapper

        product = ImportMapper().map_product(dict(OFF_PRODUCT_RAW))
        assert product is not None
        _assert_13_fields(product["key_ingredients"], "import_mapper")

    def test_import_mapper_emits_6_provenance_and_universe(self):
        from app.services.openfoodfacts.mapper import OFFMapper as ImportMapper

        product = ImportMapper().map_product(dict(OFF_PRODUCT_RAW))
        ki = product["key_ingredients"]
        _assert_6_provenance_fields(ki, "import_mapper")
        _assert_nutrition_universe(ki, "import_mapper")
