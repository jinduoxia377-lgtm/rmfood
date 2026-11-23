"""
食品原料字段的「扁平名 ↔ 详情嵌套路径」规范映射（单一事实来源）。

背景
----
food_material 的同一批字段在平台里存在两种序列化形态，二者并存、互不替代：

* 详情形态 (FoodMaterial.to_dict()，用于 GET /databases/food-materials/{id})
  将 7 个字段按语义分组嵌套：
      safety    = { safe_dose_min, safe_dose_max, contraindications, interactions }
      regulatory = { status (← regulatory_status), approved_regions, max_daily_intake }
  顶层名称为 name_cn。

* 搜索形态 (hybrid_search 的 extra 白名单，用于 POST /databases/food-materials)
  保持扁平键，且这些字段原样输出（不做 `or []` 兜底）：
      safe_dose_min, safe_dose_max, contraindications, interactions,
      regulatory_status, approved_regions, max_daily_intake
  顶层名称为 results[].name (= name_cn) + extra.name_cn。

本模块把「扁平字段名 ↔ 详情嵌套路径」的对应关系声明一次，供两处消费，
避免两套序列化各自硬编码后逐渐漂移：

1. FoodMaterial.to_dict() —— 据此构建 safety / regulatory 嵌套分组；
2. compliance_engine 的 _get() —— 据此推导「嵌套路径优先、扁平键兜底」的双路径对。

重要约束
--------
* 本映射只 *声明* 对应关系，绝不改变任何对外 JSON 形态：详情仍嵌套、搜索仍扁平，
  两形态保持并存（收敛为单一形态属破坏性变更，需另行评审）。
* 搜索 extra 白名单 (food_material_extra_whitelist.py) 与 hybrid_search.fuse() 不受本映射影响；
  映射只是 *引用* 相同的扁平键名，不增删 extra 的任何键。
"""

from typing import Dict, Tuple

# concept -> (嵌套分组 group, 嵌套叶键 nested_key, 模型扁平属性 flat_attr)
#
# - group + nested_key 组成详情侧嵌套路径，即 f"{group}.{nested_key}"；
# - flat_attr 是模型列名 / 搜索 extra 里的扁平键名（二者同名）；
# - concept 是跨形态的稳定概念名，作为本表的检索键。
#
# 仅 regulatory_status 一项的嵌套叶键 (status) 与扁平名不同，其余均同名。
# 迭代顺序即详情 JSON 里 safety / regulatory 各自的键顺序，须保持稳定。
FOOD_MATERIAL_NESTED_FIELDS: Dict[str, Tuple[str, str, str]] = {
    "safe_dose_min": ("safety", "safe_dose_min", "safe_dose_min"),
    "safe_dose_max": ("safety", "safe_dose_max", "safe_dose_max"),
    "contraindications": ("safety", "contraindications", "contraindications"),
    "interactions": ("safety", "interactions", "interactions"),
    "regulatory_status": ("regulatory", "status", "regulatory_status"),
    "approved_regions": ("regulatory", "approved_regions", "approved_regions"),
    "max_daily_intake": ("regulatory", "max_daily_intake", "max_daily_intake"),
}

# 嵌套分组 -> 分组名（用于 to_dict 构建顶层 safety / regulatory 两个子字典）。
# 顺序即详情 JSON 里 safety 在前、regulatory 在后。
NESTED_GROUPS: Tuple[str, ...] = ("safety", "regulatory")

# 需要 `or []` 兜底的列表型 concept（详情形态下 None → []，与现状一致）。
# 标量 concept（safe_dose_min/max、regulatory.status、max_daily_intake）保持原值（可为 None）。
LIST_COERCED_CONCEPTS = frozenset({"contraindications", "interactions", "approved_regions"})

# 需要 never-null 兜底的**列表型展示字段**（扁平名，非嵌套 concept）。
#
# 与 LIST_COERCED_CONCEPTS 的区别：
#   * LIST_COERCED_CONCEPTS 是**嵌套 safety/regulatory concept** 集合，键是规范映射的
#     concept 名，被 build_nested_groups（详情嵌套）消费；
#   * 本集合是**纯扁平展示数组**字段名（不在规范映射里），detail_dict 顶层平铺、
#     搜索 extra 也扁平输出，两端都要 None → []，使前端无需 per-field `?? []` 守卫。
#
# 取舍说明：origin_countries 在详情侧 `or []` 但不在搜索 allowlist，故不入本集合
# （保持 detail-only 兜底，无搜索形态）；indications 是标量字符串（非数组），
# 详情基线明确为 None，绝不可兜底成 []。
# 消费方：detail_dict / flat_extra_keys（序列化器）+ filter_extra_fields（搜索 live），
# 三处共用，保证「列表型展示字段永远是数组」在详情与搜索两侧一致。
ARRAY_DISPLAY_FIELDS = frozenset({
    "effects",
    "aliases",
    "active_ingredients",
    "image_urls",       # 零售列（搜索 allowlist）；食品原料行无此属性，hasattr 天然排除
    "sales_channels",   # 零售列（搜索 allowlist）；同上
})


def detail_nested_path(concept: str) -> str:
    """返回某 concept 在详情形态下的嵌套路径，如 'safety.safe_dose_max'。"""
    group, nested_key, _ = FOOD_MATERIAL_NESTED_FIELDS[concept]
    return f"{group}.{nested_key}"


def flat_key(concept: str) -> str:
    """返回某 concept 的扁平字段名（模型属性 / 搜索 extra 键）。"""
    return FOOD_MATERIAL_NESTED_FIELDS[concept][2]


def compliance_dual_path(concept: str) -> Tuple[str, str]:
    """
    返回 compliance_engine._get() 需要的「嵌套路径优先、扁平键兜底」双路径对。

    示例:
        compliance_dual_path("safe_dose_max")     -> ("safety.safe_dose_max", "safe_dose_max")
        compliance_dual_path("regulatory_status") -> ("regulatory.status", "regulatory_status")
    """
    return (detail_nested_path(concept), flat_key(concept))
