"""
食品原料的「单一序列化器」（detail + search-extra 两个出口的唯一实现）。

背景：同一批 safety / regulatory 字段在平台里存在两种对外形态，二者并存、互不替代：

* **详情形态** ``detail_dict(row)`` —— 用于 GET /databases/food-materials/{id}，
  把 7 个 safety/regulatory 字段按语义分组**嵌套**：
      safety    = { safe_dose_min, safe_dose_max, contraindications, interactions }
      regulatory = { status (← regulatory_status), approved_regions, max_daily_intake }
  其余展示列平铺在顶层。

* **搜索形态** ``flat_extra_keys(row)`` —— 用于 POST /databases/food-materials 的
  hybrid_search extra，保持**全扁平**：同样的 safety/regulatory 概念以扁平键
  （safe_dose_min / ... / regulatory_status / approved_regions / max_daily_intake）
  原样输出（不做 `or []` 兜底），由 ``FOOD_MATERIAL_EXTRA_ALLOWLIST`` 白名单放行。

两类形态此前在两个模块里各自声明（详情在 FoodMaterial.to_dict + _build_nested_groups，
搜索在 food_material_extra_whitelist 的扁平键名），存在漂移风险：往一侧新增一个
safety/regulatory 字段而忘了另一侧，没有任何东西强制二者一致。

本模块把它们收敛到**同一个序列化器**，两者都消费规范映射
``food_material_fields.FOOD_MATERIAL_NESTED_FIELDS`` 与搜索白名单
``FOOD_MATERIAL_EXTRA_ALLOWLIST``，使对应关系可被
``test_food_material_contract_sync.py`` 证明性地守护：

* ``detail_dict`` 据规范映射构建嵌套 {safety, regulatory}；
* ``flat_extra_keys`` 输出白名单允许的扁平展示列（含同样的 7 个 safety/regulatory 概念，
  但保持扁平），集合被白名单上界约束，不会多吐一个键。

重要约束（非破坏）
------------------
* ``detail_dict`` 的对外 JSON 形态与重构前的 ``FoodMaterial.to_dict()`` **逐字节一致**
  （同样的键、嵌套、键序、null / [] 兜底）；``FoodMaterial.to_dict()`` 已委托到本函数，
  全平台只有一个 detail 序列化出口。
* ``flat_extra_keys`` 只 *引用* 白名单里已存在的扁平键名，不增删 extra 的任何键；
  白名单模块本身（food_material_extra_whitelist.py）与 hybrid_search.fuse() 不受影响，
  搜索对外形态不变。
"""

from __future__ import annotations

from typing import Any, Dict

from app.models.food_material_fields import (
    ARRAY_DISPLAY_FIELDS,
    FOOD_MATERIAL_NESTED_FIELDS,
    LIST_COERCED_CONCEPTS,
    NESTED_GROUPS,
    flat_key,
)

# 绝不允许进入 search extra 的内部列。白名单模块本身已在加载时 assert 排除了它们；
# 这里再兜一层底（belt & suspenders），即便白名单将来手误改动，序列化器也不会泄漏。
_INTERNAL_COLUMNS = frozenset({"embedding", "similarity", "rank", "created_at"})

# 规范映射覆盖的 safety/regulatory 扁平键（= 7 个概念在搜索侧的扁平名）。
# 规范映射保证这些扁平名即模型列名 / 白名单键名；对齐测试会断言它们 ⊆ 白名单。
CONCEPT_FLAT_KEYS: frozenset[str] = frozenset(
    flat_key(concept) for concept in FOOD_MATERIAL_NESTED_FIELDS
)


def _coerce_display_array(key: str, value: Any) -> Any:
    """列表型展示字段的 None → [] 兜底（canonical，驱动自 ARRAY_DISPLAY_FIELDS）。

    仅当 key ∈ ARRAY_DISPLAY_FIELDS 且 value is None 时返回 []，否则原样返回。
    非空值逐字节透传（非破坏）。与搜索侧 filter_extra_fields 共用同一集合，
    保证「列表型展示字段永远是数组」在详情与搜索两侧一致、不漂移。
    """
    if key in ARRAY_DISPLAY_FIELDS and value is None:
        return []
    return value


def build_nested_groups(row: Any) -> Dict[str, Dict[str, Any]]:
    """
    依据 food_material_fields.FOOD_MATERIAL_NESTED_FIELDS（单一事实来源）
    构建 detail 形态的嵌套分组 safety / regulatory。

    对外 JSON 形态与硬编码版本逐字节一致：
    - 各分组的键顺序 = 映射的声明顺序；
    - 列表型字段 (contraindications/interactions/approved_regions) 沿用 `or []`；
    - 标量字段 (safe_dose_min/max、regulatory.status、max_daily_intake) 保持原值（可为 None）。
    """
    groups: Dict[str, Dict[str, Any]] = {group: {} for group in NESTED_GROUPS}
    for concept, (group, nested_key, flat_attr) in FOOD_MATERIAL_NESTED_FIELDS.items():
        value = getattr(row, flat_attr)
        if concept in LIST_COERCED_CONCEPTS:
            value = value or []
        groups[group][nested_key] = value
    return groups


def detail_dict(row: Any) -> dict:
    """
    详情形态：返回完整的嵌套 detail dict（GET /databases/food-materials/{id} 的响应体）。

    这是 detail 序列化的**唯一实现**；``FoodMaterial.to_dict()`` 已委托到本函数，
    故全平台只有一个 detail 出口，嵌套 {safety, regulatory} 的键序 / null / [] 兜底
    与重构前逐字节一致。

    ADDITIVE 字段 ``active_ingredient_citations``：由纯解析器
    ``food_material_citations.parse_active_ingredient_citations`` 从遗留
    ``active_ingredients`` 数组**派生**的结构化引用视图（{name, pmids, raw}）。
    遗留 ``active_ingredients`` 数组本身**逐字节不变**（仅新增一个兄弟键，非破坏；
    前端既有的 ``[PMID]`` 渲染仍走原数组）。无 DB 写、无迁移。

    注：解析器在**调用时**惰性导入（而非模块顶层），原因同 flat_extra_keys——
    避免本模块在 app.models 加载期拉起 app.services.__init__（auth/ai → app.models
    半初始化）的循环导入。解析器本身是纯函数、无 app 依赖，惰性导入零副作用。
    """
    from app.services.food_material_citations import (
        parse_active_ingredient_citations,
    )

    _nested = build_nested_groups(row)
    return {
        "id": getattr(row, "id"),
        "external_id": getattr(row, "external_id"),
        "gb_code": getattr(row, "gb_code"),
        "name_cn": getattr(row, "name_cn"),
        "name_latin": getattr(row, "name_latin"),
        "name_en": getattr(row, "name_en"),
        "aliases": _coerce_display_array("aliases", getattr(row, "aliases")),
        "category": getattr(row, "category"),
        "sub_category": getattr(row, "sub_category"),
        "food_homology": getattr(row, "food_homology"),
        "toxicity_class": getattr(row, "toxicity_class"),
        "active_ingredients": _coerce_display_array(
            "active_ingredients", getattr(row, "active_ingredients")
        ),
        # ADDITIVE 结构化引用视图：从上一行的 active_ingredients 数组派生，数组本身不变。
        "active_ingredient_citations": parse_active_ingredient_citations(
            getattr(row, "active_ingredients")
        ),
        "effects": _coerce_display_array("effects", getattr(row, "effects")),
        "indications": getattr(row, "indications"),
        "ob_percent": getattr(row, "ob_percent"),
        "dl_value": getattr(row, "dl_value"),
        "bioavailability_score": getattr(row, "bioavailability_score"),
        "safety": _nested["safety"],
        "regulatory": _nested["regulatory"],
        "suppliers": getattr(row, "suppliers") or {},
        "origin_countries": getattr(row, "origin_countries") or [],
        "description": getattr(row, "description"),
        "image_url": getattr(row, "image_url"),
        "msds_url": getattr(row, "msds_url"),
        "coa_url": getattr(row, "coa_url"),
        "source_db": getattr(row, "source_db"),
        "data_quality": getattr(row, "data_quality"),
        "review_status": getattr(row, "review_status"),
        "created_at": (
            getattr(row, "created_at").isoformat() if getattr(row, "created_at") else None
        ),
        "updated_at": (
            getattr(row, "updated_at").isoformat() if getattr(row, "updated_at") else None
        ),
    }


def concept_flat_dict(row: Any) -> Dict[str, Any]:
    """
    仅规范映射覆盖的 7 个 safety/regulatory 概念的**扁平**视图（搜索侧对应物）。

    detail 侧这些概念嵌套在 {safety, regulatory}；搜索侧它们以扁平键原样存在。
    本函数直接消费规范映射，是「同一批概念、两种形态」的对应点。
    注意：这里原样输出，不做 `or []` 兜底（与搜索 extra 现状一致）。
    """
    return {flat_key(concept): getattr(row, flat_key(concept))
            for concept in FOOD_MATERIAL_NESTED_FIELDS}


def flat_extra_keys(row: Any) -> Dict[str, Any]:
    """
    搜索形态：返回 hybrid_search extra 的扁平展示列 dict（全扁平；列表型展示字段
    做 None→[] 兜底，见 _coerce_display_array / ARRAY_DISPLAY_FIELDS）。

    键集 = ``FOOD_MATERIAL_EXTRA_ALLOWLIST`` 中、该行**实际具备**的属性。因为直接以
    白名单为上界遍历，序列化器在构造上就不可能多吐一个白名单外的键（不会泄漏
    embedding / similarity / rank / created_at 等内部列）。规范映射的 7 个
    safety/regulatory 扁平概念已由对齐测试保证 ⊆ 白名单，故 detail 嵌套的这些概念
    在搜索侧总是能以扁平形式表示——两侧无法漂移。

    说明：白名单是「食品原料 ∪ 零售」展示列并集；对一条食品原料行，零售专有键
    （product_name / brand / price ...）不是其属性，``hasattr`` 天然排除，无需特判。

    注：白名单在**调用时**惰性导入（而非模块顶层），以避免
    ``app.models.__init__ → food_material → 本模块 → app.services.__init__ → auth
    → app.models（半初始化）`` 的循环导入。detail 侧（detail_dict / build_nested_groups /
    CONCEPT_FLAT_KEYS）不依赖白名单，仍可安全在 app.models 加载期导入。
    """
    from app.services.search.food_material_extra_whitelist import (
        FOOD_MATERIAL_EXTRA_ALLOWLIST,
    )

    result: Dict[str, Any] = {}
    for key in sorted(FOOD_MATERIAL_EXTRA_ALLOWLIST):
        if key in _INTERNAL_COLUMNS:
            continue
        if not hasattr(row, key):
            continue
        # 列表型展示字段 None → [] 兜底（与 detail_dict / filter_extra_fields 共用
        # ARRAY_DISPLAY_FIELDS），使搜索 extra 的列表展示字段也绝不为 null。
        result[key] = _coerce_display_array(key, getattr(row, key))
    return result
