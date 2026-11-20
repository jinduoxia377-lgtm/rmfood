"""
搜索结果 extra 字段白名单（allowlist）

背景：RRFFusion.fuse() 会把 BM25/向量两路召回的原始行字段写入结果项的 extra 字典，
再由端点原样透出到公开 API。向量路会额外带出 512 维 ``embedding`` 列（以及
``similarity``），若不加过滤就会把内部向量泄漏到前端响应。此前用一个黑名单
（``if k not in ("rank", "similarity", "embedding")``）来挡，但黑名单是"默认放行"——
将来任何新增的内部列（新的向量、内部打分、调试字段）都会再次泄漏。

本模块改为"默认拒绝"的 allowlist：只有显式列入白名单的键才会写进 extra。
唯一的硬保证是 ``embedding`` 绝不出现在 extra；其余保留的都是展示/身份类、
非敏感字段。

为什么不按 search_type 拆成两份（food / retail）：
    fuse() 同时服务于食品原料搜索（HybridSearchService.search_food_materials）
    和零售产品搜索（search_retail_products）。同一个 fuse() 内部用同一套
    dict-comprehension 写 extra，若只放食品原料白名单，会把零售结果的
    product_name / brand 一并剥掉（零售靠 extra.product_name 兜底平铺回顶层，
    剥掉即空名回归）。

    由于 fuse() 里的每个 item 只可能属于其中一种类型（食品原料行带 name_cn 一套列，
    零售行带 product_name 一套列，二者不会同时出现在同一 item 上），把两套列取
    并集作为单一 allowlist 即可：
      - 食品原料 item：并集中只有食品那套列命中 → 全部保留，product_name 等本就不存在；
      - 零售 item：并集中只有零售那套列命中 → product_name / brand / id 保留；
      - 两条路径的 ``embedding`` 都不在并集里 → 一并被剥除。
    这样无需改 fuse() 签名 / 各调用点，改动面最小且零回归。

来源（实证，非臆测）：
    食品原料列 = bm25_searcher.search_food_materials 与 vector_searcher.search_food_materials
    两路 SELECT 的列集（含 FoodMaterialSearchPanel.tsx 读取的 name_cn/name_latin/
    category/food_homology/toxicity_class/effects/description 等）。
    零售列 = bm25_searcher.search_retail_products / vector_searcher.search_retail_products
    两路 SELECT 的列集 + RetailProductDetailModal.tsx 从 extra 读取的
    product_line/monthly_sales/reg_number/reg_type/approved_region/external_id/barcode/sku 等。

排除项（内部列，绝不放行）：
    - embedding        512 维向量（唯一确认必须剥除的内部列）
    - similarity       余弦相似度，已在 fuse() 顶层单独存 item.similarity，不需要进 extra
    - rank             BM25 ts_rank，fuse() 用 enumerate(rank) 消费，不进 extra
    - created_at       行创建时间（零售 ILIKE 回退路 SELECT 出，纯内部元数据，非展示字段）
"""

from __future__ import annotations

# ── 食品原料（food_materials）展示/身份列 ──
# 覆盖前端 FoodMaterialSearchPanel.searchResultToDisplay() 实际读取的键，
# 以及搜索 SELECT 当前透出、明显安全有用的身份/展示字段。
_FOOD_MATERIAL_KEYS: tuple[str, ...] = (
    "id",
    "name",
    "name_cn",
    "name_latin",
    "name_en",
    "aliases",
    "category",
    "sub_category",
    "food_homology",
    "toxicity_class",
    "active_ingredients",
    "effects",
    "indications",
    "ob_percent",
    "dl_value",
    "bioavailability_score",
    "safe_dose_min",
    "safe_dose_max",
    "contraindications",
    "interactions",
    "regulatory_status",
    "approved_regions",
    "max_daily_intake",
    "suppliers",
    "origin_countries",
    "description",
    "image_url",
    "msds_url",
    "coa_url",
    "source_db",
    "data_quality",
    "review_status",
)

# ── 零售产品（retail_products）展示/身份列 ──
# fuse() 也服务零售搜索；这些键必须放行，否则 search_retail_products 平铺回顶层时
# product_name / brand 为空（空名回归）。含 RetailProductDetailModal.tsx 从 extra
# 读取的字段（external_id/barcode/sku/product_line/monthly_sales/reg_number/
# reg_type/approved_region）。
_RETAIL_PRODUCT_KEYS: tuple[str, ...] = (
    "id",
    "brand",
    "product_name",
    "external_id",
    "barcode",
    "sku",
    "product_line",
    "category",
    "sub_category",
    "formulation_type",
    "effects",
    "target_population",
    "full_ingredients",
    "key_ingredients",
    "price",
    "currency",
    "package_size",
    "volume_ml",
    "weight_g",
    "sales_channels",
    "avg_rating",
    "review_count",
    "monthly_sales",
    "image_urls",
    "reg_number",
    "reg_type",
    "approved_region",
    "source",
    "data_quality",
)

#: 食品原料 + 零售产品展示列的并集（frozenset）。
#: 这是 fuse() 写 extra 时唯一放行的键集合。embedding / similarity / rank /
#: created_at 以及任何未来新增的内部列均不在其中 → 默认拒绝。
FOOD_MATERIAL_EXTRA_ALLOWLIST: frozenset[str] = frozenset(
    _FOOD_MATERIAL_KEYS
) | frozenset(_RETAIL_PRODUCT_KEYS)


# 自检：确认内部列绝不在白名单里（模块导入即校验，防手误改动）。
_FORBIDDEN = ("embedding", "similarity", "rank", "created_at")
assert not (FOOD_MATERIAL_EXTRA_ALLOWLIST & set(_FORBIDDEN)), (
    "FOOD_MATERIAL_EXTRA_ALLOWLIST 不得包含内部列: "
    f"{sorted(FOOD_MATERIAL_EXTRA_ALLOWLIST & set(_FORBIDDEN))}"
)
