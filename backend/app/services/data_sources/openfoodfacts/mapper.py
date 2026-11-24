"""OpenFoodFacts 数据映射器

将 OFF API 原始响应转换为 RMFOORM 统一产品格式。

对标 OFF 官方 Product Schema:
https://world.openfoodfacts.org/api/v2
"""

import logging
import math
import re
from typing import Any, Optional

logger = logging.getLogger(__name__)

# ── 顶层 source 契约值（单一事实源）──
# 本 mapper 产出**实时搜索结果**，标记 OFF_SOURCE_REALTIME。实时结果已是 OFF
# 超集字段，前端门控（RetailProductSearchPanel.openProductDetail）据此**跳过**按条码
# 补全（避免重复拉取）。导入/缓存行用不同标记 "openfoodfacts"（见
# app/services/openfoodfacts/mapper.py 的 OFF_SOURCE_CACHE），那是前端触发补全的
# 精确串，且被后端 ~14 处缓存判定 SQL 依赖。两者语义不同、均为有意，勿统一。
OFF_SOURCE_REALTIME = "openfoodfacts_api"

# 历史参考：早期只提取这些核心营养素（per 100g）。
# 现已改为「全 universe」提取——扫描 nutriments 里所有 *_100g 键（见
# _extract_nutriments），前端折叠区「全部营养」自动渲染任意键，后端多挖即多显。
# 保留此列表仅作参考/回退文档，不再用于提取。
CORE_NUTRIENTS = [
    # 核心宏量营养素
    "energy-kcal", "energy-kj", "proteins", "fat", "carbohydrates",
    "sugars", "fiber", "sodium", "salt", "saturated-fat",
    "added-sugars",
    # 可选微量营养素（前端契约支持，有值才写入）
    "cholesterol", "calcium", "iron", "potassium", "zinc",
    "magnesium", "vitamin-c", "vitamin-a", "vitamin-d", "vitamin-b12",
]

# ── OFF nutriments 中「不是营养素」的 *_100g 键（S1 数据污染修复）──
# 背景：_extract_nutriments 扫描全部 *_100g 键，但 OFF 的 nutrition facts 表里
# 混有评分/比例/环境足迹等元数据。OFF 官方 nutrients taxonomy 明文写着：
#   "# NOVA group is not a nutrient, but we also store it in the nutrition facts
#    table (as we do for the Nutri-Score)"
# 若原样进 nutrition，前端会渲染成「Carbon Footprint 350.0 g」
# 「Nova Group 4.0 g」「Nutrition Score Fr 12.0 g」——荒谬且对食品营养平台有害。
#
# 用前缀/子串模式判定，而不是硬编码完整键名，这样 OFF 新增同类变体
# （-uk / -generic / -from-ingredients / -2023 等）也不会漏网。实测键例：
#   nutrition-score-fr_100g / nutrition-score-uk_100g / nova-group_100g /
#   nutriscore-score_100g / carbon-footprint_100g /
#   carbon-footprint-from-meat-and-milk_100g / environmental-score_100g /
#   ecoscore-score_100g / fruits-vegetables-legumes_100g(单位 %) /
#   fruits-vegetables-nuts_100g(单位 %) /
#   fruits-vegetables-nuts-estimate-from-ingredients_100g /
#   collagen-meat-protein-ratio_100g(单位 %) / ph_100g(无量纲) /
#   water-hardness_100g(单位 mmol/l) / energy-from-fat_100g(派生 kJ)
#
# 明确【保留】的两个有争议键（判断见审计报告）：
#   water   —— OFF 官方单位 g/100g，是可选营养成分；饮用水/饮料里是有效信息；
#   alcohol —— OFF 官方声明单位 % vol（不是 g）；按业务要求保留，单位映射建议
#              由前端补 `alcohol: "% vol"`，后端不臆造单位。
NON_NUTRIENT_KEY_PREFIXES: tuple[str, ...] = (
    "nutrition-score",    # Nutri-Score 分数（评分，不是营养素）
    "nutriscore",         # nutriscore-score / nutriscore-grade 等变体
    "nova-group",         # NOVA 加工分级（分级 1-4，不是营养素）
    "carbon-footprint",   # 环境足迹（g CO2，不是营养物质量）
    "environmental",      # environmental-score / environmental-impact
    "ecoscore",           # ecoscore-score / ecoscore-grade 等
    "fruits-vegetables",  # 果蔬/豆类比例（%，不是克）
    "collagen-meat-protein-ratio",  # 胶原蛋白/肉蛋白比例（%）
    "water-hardness",     # 水质硬度（mmol/l）
    "energy-from-fat",    # 派生能量指标（kJ），非营养物质量且与 energy 重复
)
# 精确匹配的无量纲/非营养键（ph 官方单位为空，7.3 不是 7.3 g）
NON_NUTRIENT_KEYS: frozenset[str] = frozenset({"ph"})

# OFF 的 energy_100g 单位是 kJ（与 energy-kj_100g 同义，官方 taxonomy
# unit:en: kj）。统一归一到 energy-kj，避免同一份数据在「全部营养」里
# 出现「Energy 2252.0 kJ」+「Energy Kj 2252.0 kJ」两行重复。
ENERGY_KEY_ALIAS = "energy"
ENERGY_KEY_CANONICAL = "energy-kj"


def _is_non_nutrient_key(nutrient: str) -> bool:
    """判断去掉 ``_100g`` 后的 OFF nutriments 键是否为非营养素元数据。"""
    key = nutrient.lower()
    if key in NON_NUTRIENT_KEYS:
        return True
    if "estimate" in key:  # *_estimate：由配料表估算的比例，不是实测营养量
        return True
    return key.startswith(NON_NUTRIENT_KEY_PREFIXES)


def _to_int(value: Any) -> Optional[int]:
    """OFF 整数字段容错解析：4 / 4.0 / "4" / "4.0" 都接受，失败返回 None。

    旧实现 ``int("4.0")`` 抛 ValueError 后被静默跳过，导致合法的 NOVA 分组 /
    添加剂数量丢失（OFF 偶有字符串型数值）。
    """
    if value is None or isinstance(value, bool):
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        try:
            return int(float(str(value).strip()))
        except (TypeError, ValueError):
            return None


# OFF 分类标签 -> 中文名称映射
CATEGORY_NAME_MAP: dict[str, str] = {
    "en:beverages": "饮料", "en:soft-drinks": "软饮料", "en:juices": "果汁",
    "en:fruit-juices": "果汁", "en:tea": "茶饮料", "en:coffee": "咖啡饮料",
    "en:energy-drinks": "能量饮料", "en:water": "饮用水",
    "en:mineral-water": "矿泉水", "en:sparkling-water": "气泡水",
    "en:dairies": "乳制品", "en:fermented-foods": "发酵食品",
    "en:fermented-milk-products": "发酵乳制品", "en:cheeses": "奶酪",
    "en:yogurt": "酸奶", "en:plant-based-milk": "植物奶",
    "en:almond-milk": "杏仁奶", "en:soy-milk": "豆奶", "en:oat-milk": "燕麦奶",
    "en:breakfast-cereals": "早餐谷物", "en:bread": "面包",
    "en:pasta": "意面", "en:rice": "米饭",
    "en:snacks": "零食", "en:nuts": "坚果", "en:seeds": "种子",
    "en:chocolate": "巧克力", "en:candy": "糖果", "en:ice-cream": "冰淇淋",
    "en:fruits": "水果", "en:vegetables": "蔬菜",
    "en:dried-fruits": "果干", "en:canned-fruits": "罐头水果",
    "en:canned-vegetables": "罐头蔬菜",
    "en:meat": "肉类", "en:poultry": "禽类", "en:beef": "牛肉",
    "en:pork": "猪肉", "en:sausages": "香肠",
    "en:fish": "鱼类", "en:seafood": "海鲜", "en:shrimp": "虾",
    "en:condiments": "调味品", "en:sauces": "酱料",
    "en:honey": "蜂蜜", "en:jam": "果酱",
    "en:dietetic-foods": "保健食品", "en:supplements": "营养补充剂",
    "en:vitamins": "维生素", "en:probiotics": "益生菌",
    "en:vegan": "纯素食品", "en:organic": "有机食品",
    "en:baby-food": "婴幼儿食品", "en:frozen-meals": "冷冻餐",
}


def _strip_en_prefix(tag: str) -> str:
    """去掉 'en:' 前缀"""
    return tag[3:] if tag.startswith("en:") else tag


def _tags_or_string(tags: Any, fallback: Any) -> list[str]:
    """溯源类数组字段通用解析：优先 tags 数组，回退逗号分隔字符串。

    返回去空白、去空元素的字符串数组；两类来源都缺失/为空时返回 []。
    诚实渲染，绝不臆造内容。
    """
    source = tags or fallback or []
    if isinstance(source, str):
        return [s.strip() for s in source.split(",") if s.strip()]
    if isinstance(source, (list, tuple)):
        return [str(s).strip() for s in source if str(s).strip()]
    return []


# OFF 的 ingredients_text 有多语种变体：ingredients_text / ingredients_text_<lang>。
# 其中 debug 是质检调试文本、*_ocr_<ts> / *_result 是 OCR 识别残留、
# with_allergens* 是过敏原高亮标记版本 —— 都不是可直接展示的正式配料原文，
# 一律排除，只收「裸语言码」的正式文本。
_ING_WITH_ALLERGENS_PREFIX = "ingredients_text_with_allergens"
_ING_LANG_RE = re.compile(r"^ingredients_text_([a-z]{2})$")


def _collect_ingredients_by_lang(raw: dict[str, Any]) -> dict[str, str]:
    """收集 OFF 各语种的正式配料原文，返回 {语言码: 文本}。

    语言码 "default" 表示无后缀的 ingredients_text（OFF 原始语言）。
    只收裸两位语言码，排除 with_allergens / debug / *_ocr_<ts> / *_result
    / *_imported 等变体键；诚实取值，缺失语种不入字典。
    """
    out: dict[str, str] = {}
    for key, val in raw.items():
        if not isinstance(key, str):
            continue
        if not isinstance(val, str) or not val.strip():
            continue
        if key == "ingredients_text":
            out["default"] = val.strip()
            continue
        if key.startswith(_ING_WITH_ALLERGENS_PREFIX) or key == "ingredients_text_debug":
            continue
        m = _ING_LANG_RE.match(key)
        if not m:
            continue
        out[m.group(1)] = val.strip()
    return out


def _parse_quantity(qty_str: str) -> tuple[Optional[float], Optional[str]]:
    """解析 quantity 字符串，返回 (数值, 单位)"""
    if not qty_str:
        return None, None
    m = re.match(r"(\d+(?:\.\d+)?)\s*(ml|g|kg|mg|l|oz|lb|pack|box|can|bottle|piece)?", qty_str.strip(), re.IGNORECASE)
    if m:
        value = float(m.group(1))
        unit = (m.group(2) or "").lower()
        if unit == "kg":
            return value * 1000, "g"
        if unit == "mg":
            return value / 1000, "g"
        if unit == "l":
            return value * 1000, "ml"
        return value, unit or None
    return None, None


class OFFMapper:
    """OpenFoodFacts -> RMFOORM 产品数据映射器"""

    def map_product(self, raw: dict[str, Any]) -> Optional[dict[str, Any]]:
        """将单个 OFF 产品原始数据映射为 RMFOORM 统一格式。"""
        if not raw or not isinstance(raw, dict):
            return None

        product_code = raw.get("code")
        if not product_code:
            return None

        # 产品名称（优先中文 > 原始名称 > 英文）
        product_name = (
            raw.get("product_name_zh")
            or raw.get("product_name")
            or raw.get("product_name_en")
            or ""
        )

        brand = raw.get("brands") or "Unknown"

        # 分类
        categories_tags = raw.get("categories_tags") or []
        category_cn = self._resolve_category(categories_tags, level=0)
        sub_category_cn = self._resolve_category(categories_tags, level=1)

        package_size = raw.get("quantity")
        volume_ml = None
        weight_g = None
        if package_size:
            # 单位必须分流：旧实现把 "500 g" 也塞进 volume_ml（显示成 500 ml），
            # 且 weight_g 永远为 None —— 克重被错标为体积（S2）。
            qty_value, qty_unit = _parse_quantity(package_size)
            if qty_value is not None:
                if qty_unit == "ml":
                    volume_ml = qty_value
                elif qty_unit == "g":
                    weight_g = qty_value

        # 完整成分表（多语种全量收集）
        # 旧实现只取 zh → en → 通用，OFF 明明同时返回 de/fr/es/it/nl 等十余语种
        # 却全部丢弃；且固定优先级会在「中文缺失」时回退到最短的通用文本
        # （实测 Nutella: ingredients_text_en 仅 15 字符，而 de=110/fr=163）。
        # 现在收全部正式语种到 key_ingredients["ingredients_by_lang"]，
        # full_ingredients 取其中**最长**的一份作为默认展示（数据驱动，
        # 不猜语言偏好），语言码由 ingredients_langs 明示，前端可切换。
        ingredients_by_lang = _collect_ingredients_by_lang(raw)
        if ingredients_by_lang:
            # 默认展示语种：**信息完整度优先 + 中文偏好兜底**。
            # 纯长度择优会把 Nutella 显示成西班牙语、可乐显示成阿拉伯语（错误）；
            # 纯中文优先会让麦片显示 148 字符而丢掉 395 字符的完整原文（也误导）。
            # 规则：中文存在且长度 ≥ 最长文本 50% → 用中文；否则用最长文本，
            # 并由 ingredients_default_lang 明示当前语种，前端提供切换。
            _pref = ("zh", "default", "en")
            _ordered = sorted(
                ingredients_by_lang.items(),
                key=lambda kv: (
                    _pref.index(kv[0]) if kv[0] in _pref else len(_pref),
                    -len(kv[1]),
                    kv[0],
                ),
            )
            # 最长的那份（同长时按 _pref 顺序，再按语言码）
            _by_len = sorted(
                ingredients_by_lang.items(),
                key=lambda kv: (-len(kv[1]), kv[0]),
            )
            _longest_code, _longest_text = _by_len[0]
            _zh_text = ingredients_by_lang.get("zh")
            if _zh_text and len(_zh_text) * 2 >= len(_longest_text):
                full_ingredients = _zh_text
                _default_lang = "zh"
            else:
                full_ingredients = _longest_text
                _default_lang = _longest_code
            _ing_langs = [k for k, _ in _ordered]
            _ing_by_lang = dict(ingredients_by_lang)
            _ing_default_lang = _default_lang
        else:
            full_ingredients = None
            _ing_langs = []
            _ing_by_lang = {}
            _ing_default_lang = None

        # 营养成分（_extract_nutriments 内部已剔除非营养素元数据）
        raw_nutriments = raw.get("nutriments")
        if not isinstance(raw_nutriments, dict):
            raw_nutriments = {}
        key_ingredients = self._extract_nutriments(raw_nutriments)

        # 多语种配料原文（须在 key_ingredients 初始化后写入）
        if _ing_langs:
            key_ingredients["ingredients_langs"] = _ing_langs
            key_ingredients["ingredients_by_lang"] = _ing_by_lang
            if _ing_default_lang:
                key_ingredients["ingredients_default_lang"] = _ing_default_lang

        # 食品安全
        allergens = [_strip_en_prefix(t) for t in (raw.get("allergens_tags") or [])]
        additives = [_strip_en_prefix(t) for t in (raw.get("additives_tags") or [])]
        traces = [_strip_en_prefix(t) for t in (raw.get("traces_tags") or [])]

        ecoscore_grade = raw.get("ecoscore_grade")

        # 图片
        image_urls = self._collect_images(raw)

        # 销售渠道（顶层字段，优先 stores_tags 数组，回退 stores 逗号字符串）
        _stores_raw = raw.get("stores_tags") or raw.get("stores") or []
        if isinstance(_stores_raw, str):
            sales_channels = [s.strip() for s in _stores_raw.split(",") if s.strip()]
        else:
            sales_channels = [str(s).strip() for s in _stores_raw if str(s).strip()]

        # NOVA 分组：int（顶层优先，回退 nutriments["nova-group"]；与导入 mapper
        # 保持同优先级）；"4.0" 这类字符串也要能解析（旧实现 int("4.0") 静默丢弃）。
        nova_int = _to_int(raw.get("nova_group"))
        if nova_int is None:
            # 顶层脏值/缺失时回退 nutriments 的 nova-group：
            # 旧实现遇 "not-a-number" 直接 int() 抛异常，或把可用的 nutriments 值静默丢掉。
            nova_int = _to_int(
                raw_nutriments.get("nova-group") or raw_nutriments.get("nova_group")
            )
        if nova_int is not None and nova_int > 0:
            key_ingredients["nova_group"] = nova_int

        # 营养等级：只接受 OFF 合法的 a-e（旧实现把 "unknown"/"not-applicable"
        # 原样写进 nutrition_grade，前端会渲染成「营养等级: UNKNOWN」徽章）。
        nutriscore = raw.get("nutriscore_grade") or raw.get("nutrition_grades")
        if nutriscore:
            grade = str(nutriscore).strip().lower()
            if grade in ("a", "b", "c", "d", "e"):
                key_ingredients["nutrition_grade"] = grade

        # ── 以下为 OFF 已返回但旧 mapper 未消费的高价值字段 ──
        # 与「向 OFF 请求更多字段」的区别：搜索端点不传 fields 已返回 368 个顶层
        # 字段（传 fields 白名单会塌缩到 9 个），瓶颈在**消费端**而非请求端。
        # 全部只在 OFF 真给了值时才写，缺失不臆造、不写空值。

        # Nutri-Score 数值分（grade 是字母，score 是可排序的 -15~40 数值）
        nutriscore_score = _to_int(raw.get("nutriscore_score"))
        if nutriscore_score is not None:
            key_ingredients["nutriscore_score"] = nutriscore_score

        # Eco-Score 数值分（AGRIBALYSE/Eco-Score v2 起 OFF 返回 0-100+）
        ecoscore_score = _to_int(raw.get("ecoscore_score"))
        if ecoscore_score is not None:
            key_ingredients["ecoscore_score"] = ecoscore_score

        # 营养等级（fat / saturated-fat / sugars / salt → low|moderate|high）
        # 比营养表更直观，前端可用于红黄绿信号。值域固定，非法值直接丢。
        nutrient_levels = raw.get("nutrient_levels")
        if isinstance(nutrient_levels, dict):
            lv = {
                str(k): str(v).strip().lower()
                for k, v in nutrient_levels.items()
                if str(v).strip().lower() in ("low", "moderate", "high")
            }
            if lv:
                key_ingredients["nutrient_levels"] = lv

        # 配料分析（OFF ingredients_analysis_tags 形如
        # vegan / vegetarian / palm-oil / non-vegetarian / maybe-vegetarian）
        ing_analysis = [
            _strip_en_prefix(t)
            for t in (raw.get("ingredients_analysis_tags") or [])
            if isinstance(t, str)
        ]
        if ing_analysis:
            key_ingredients["ingredients_analysis"] = ing_analysis

        # 配料完整度指标：已知/未知配料条数（OFF 数据质量信号，非臆造）
        known_n = _to_int(raw.get("known_ingredients_n"))
        unknown_n = _to_int(raw.get("unknown_ingredients_n"))
        if known_n is not None:
            key_ingredients["known_ingredients_n"] = known_n
        if unknown_n is not None:
            key_ingredients["unknown_ingredients_n"] = unknown_n

        # OFF 权威食品组（搜索响应 30/30 覆盖，官方分类体系，非臆造）
        food_groups = [
            _strip_en_prefix(t)
            for t in (raw.get("food_groups_tags") or [])
            if isinstance(t, str)
        ]
        if food_groups:
            key_ingredients["food_groups"] = food_groups

        # 分类层级（比 categories_tags 更有结构：父类 → 子类，100% 覆盖）
        cat_hierarchy = [
            _strip_en_prefix(t)
            for t in (raw.get("categories_hierarchy") or [])
            if isinstance(t, str)
        ]
        if cat_hierarchy:
            key_ingredients["categories_hierarchy"] = cat_hierarchy

        # NOVA 分组「判定依据」：OFF 标记了促成该分组的配料/类别（~80% 覆盖）。
        # 形态 {组号(str): [[字段名, en:标签], ...]}；只保留结构可用的标记对，
        # 供前端展示「为何判为超加工」，比单个 NOVA 数字更有说服力。
        nova_raw = raw.get("nova_groups_markers")
        if isinstance(nova_raw, dict):
            nova_markers: dict[str, list[str]] = {}
            for grp, pairs in nova_raw.items():
                if not isinstance(pairs, list):
                    continue
                labels = [
                    _strip_en_prefix(str(pair[1]))
                    for pair in pairs
                    if isinstance(pair, (list, tuple)) and len(pair) >= 2
                ]
                if labels:
                    nova_markers[str(grp)] = labels
            if nova_markers:
                key_ingredients["nova_groups_markers"] = nova_markers

        # OFF 依配料库估算的营养值（仅 ~33% 产品有；作为 nutrition 缺失时的兜底信号）
        est = raw.get("nutriments_estimated")
        if isinstance(est, dict) and est:
            key_ingredients["nutriments_estimated"] = {
                str(k): v for k, v in est.items() if isinstance(v, (int, float))
            }

        # 标签（优先 labels_tags 数组，回退 labels 逗号字符串）
        # 数组字段恒写 []（与导入 mapper 一致：前端 asArray 安全，且两 mapper 同契约）
        labels_raw = raw.get("labels_tags") or raw.get("labels") or []
        if isinstance(labels_raw, str):
            labels = [lab.strip() for lab in labels_raw.split(",") if lab.strip()]
        else:
            labels = [str(lab).strip() for lab in labels_raw if str(lab).strip()]
        key_ingredients["labels"] = labels

        # 销售地区（优先 countries_tags 数组，回退 countries 逗号字符串）
        countries_raw = raw.get("countries_tags") or raw.get("countries") or []
        if isinstance(countries_raw, str):
            countries = [c.strip() for c in countries_raw.split(",") if c.strip()]
        else:
            countries = [str(c).strip() for c in countries_raw if str(c).strip()]
        key_ingredients["countries"] = countries

        serving_size = raw.get("serving_size")
        if serving_size:
            key_ingredients["serving_size"] = serving_size

        # ── 以下为前端 RetailProductDetailDrawer 契约补全字段 ──
        # 结构化配料（诚实渲染：OFF 无则写空数组，绝不臆造）
        raw_ingredients = raw.get("ingredients") or []
        structured_ingredients: list[dict[str, Any]] = []
        if isinstance(raw_ingredients, list):
            for ing in raw_ingredients:
                if not isinstance(ing, dict):
                    continue
                item: dict[str, Any] = {}
                text = ing.get("text")
                if text:
                    item["text"] = str(text)
                ing_id = ing.get("id")
                if ing_id:
                    item["id"] = str(ing_id)
                percent = ing.get("percent")
                if percent is not None:
                    try:
                        item["percent"] = round(float(percent), 4)
                    except (ValueError, TypeError):
                        pass
                if item:
                    structured_ingredients.append(item)
        key_ingredients["ingredients"] = structured_ingredients

        # 分类标签数组
        key_ingredients["categories_tags"] = [
            str(c).strip() for c in (categories_tags or []) if str(c).strip()
        ]

        # 包装
        packaging = raw.get("packaging")
        if isinstance(packaging, str) and packaging.strip():
            key_ingredients["packaging"] = packaging.strip()

        # 结构化包装标签（OFF packaging_tags 已归一为 en:xxx；包装材料/可回收性）
        packaging_tags = [
            _strip_en_prefix(t)
            for t in (raw.get("packaging_tags") or [])
            if isinstance(t, str)
        ]
        if packaging_tags:
            key_ingredients["packaging_tags"] = packaging_tags

        pkg_materials = [
            _strip_en_prefix(t)
            for t in (raw.get("packaging_materials_tags") or [])
            if isinstance(t, str)
        ]
        if pkg_materials:
            key_ingredients["packaging_materials"] = pkg_materials

        pkg_recycling = [
            _strip_en_prefix(t)
            for t in (raw.get("packaging_recycling_tags") or [])
            if isinstance(t, str)
        ]
        if pkg_recycling:
            key_ingredients["packaging_recycling"] = pkg_recycling

        # 净含量（原始字符串，顶层 package_size 也用它）
        quantity_raw = raw.get("quantity")
        if isinstance(quantity_raw, str) and quantity_raw.strip():
            key_ingredients["quantity"] = quantity_raw.strip()

        # 销售渠道（优先 stores_tags 数组，回退 stores 逗号字符串）；恒写 [] 与导入 mapper 一致
        stores_raw = raw.get("stores_tags") or raw.get("stores") or []
        if isinstance(stores_raw, str):
            stores = [s.strip() for s in stores_raw.split(",") if s.strip()]
        else:
            stores = [str(s).strip() for s in stores_raw if str(s).strip()]
        key_ingredients["stores"] = stores

        # 生产批码/工厂码（食品安全溯源）
        emb_codes = raw.get("emb_codes")
        if isinstance(emb_codes, str) and emb_codes.strip():
            key_ingredients["emb_codes"] = emb_codes.strip()

        # 添加剂数量（注意键名是 additives_n，前端读此键）。
        # 0 是有效信息（明确「无添加剂」），必须保留；只有真正缺失/无法解析才不写键。
        additives_int = _to_int(raw.get("additives_n"))
        if additives_int is None:
            # 顶层缺失/脏值时回退 nutriments 里的 additives_n（可用数据不静默丢）
            additives_int = _to_int(raw_nutriments.get("additives_n"))
        if additives_int is not None and additives_int >= 0:
            key_ingredients["additives_n"] = additives_int

        # ── 溯源/属性字段（前端将要读取的契约键名，精确使用） ──
        # origins / manufacturing_places / purchase_places：字符串数组
        # （优先 *_tags 数组，回退逗号字符串）；诚实渲染，缺失不写该键。
        origins = _tags_or_string(raw.get("origins_tags"), raw.get("origins"))
        if origins:
            key_ingredients["origins"] = origins

        manufacturing_places = _tags_or_string(
            raw.get("manufacturing_places_tags"), raw.get("manufacturing_places")
        )
        if manufacturing_places:
            key_ingredients["manufacturing_places"] = manufacturing_places

        purchase_places = _tags_or_string(
            raw.get("purchase_places_tags"), raw.get("purchase_places")
        )
        if purchase_places:
            key_ingredients["purchase_places"] = purchase_places

        # brand_owner / generic_name / environment_impact_level：字符串（raw）
        brand_owner = raw.get("brand_owner")
        if isinstance(brand_owner, str) and brand_owner.strip():
            key_ingredients["brand_owner"] = brand_owner.strip()

        generic_name = raw.get("generic_name")
        if isinstance(generic_name, str) and generic_name.strip():
            key_ingredients["generic_name"] = generic_name.strip()

        environment_impact_level = raw.get("environment_impact_level")
        if isinstance(environment_impact_level, str) and environment_impact_level.strip():
            key_ingredients["environment_impact_level"] = environment_impact_level.strip()

        # 数据质量：OFF completeness（0-1）。旧实现 ``float(completeness)`` 无保护，
        # 遇到非数值字符串会抛异常，整批 map_products 被中断（S2 稳健性）。
        # 语义保持：缺失/0/解析失败 → 0.5（search 侧有 data_quality >= 0.3 门槛，
        # 不能因为 completeness=0 把产品整条隐藏）；合法值 clamp 到 [0, 1]。
        completeness = raw.get("completeness")
        try:
            data_quality = float(completeness) if completeness else 0.5
        except (TypeError, ValueError):
            logger.debug("[Mapper] completeness 非数值，回退 0.5: %r", completeness)
            data_quality = 0.5
        data_quality = max(0.0, min(1.0, data_quality))

        return {
            "external_id": str(product_code),
            "sku": str(product_code),
            "brand": brand,
            "product_name": product_name,
            "product_line": None,
            "category": category_cn or None,
            "sub_category": sub_category_cn or None,
            "formulation_type": None,
            "effects": [],
            "target_population": [],
            "full_ingredients": full_ingredients,
            "key_ingredients": key_ingredients,
            "price": None,
            "currency": "CNY",
            "package_size": package_size,
            "volume_ml": volume_ml,
            "weight_g": weight_g,
            "sales_channels": sales_channels,
            "avg_rating": None,
            "review_count": None,
            "monthly_sales": None,
            "image_urls": image_urls,
            "reg_number": None,
            "reg_type": None,
            "approved_region": None,
            "allergens_tags": allergens,
            "additives_tags": additives,
            "ecoscore_grade": ecoscore_grade,
            "traces_tags": traces,
            "contaminants": [],
            "source": OFF_SOURCE_REALTIME,
            "data_quality": data_quality,
            "crawl_timestamp": None,
            "created_at": None,
            "updated_at": None,
        }

    def map_products(self, raw_list: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """批量映射产品列表"""
        results = []
        for raw in raw_list:
            mapped = self.map_product(raw)
            if mapped:
                results.append(mapped)
        return results

    # ── 私有方法 ──

    def _resolve_category(self, tags: list[str], level: int = 0) -> Optional[str]:
        """将 OFF 分类标签解析为中文名称"""
        if level >= len(tags):
            return None
        tag = tags[level]
        name = CATEGORY_NAME_MAP.get(tag)
        if name:
            return name
        clean_tag = _strip_en_prefix(tag)
        return clean_tag.replace("-", " ").title() or None

    def _extract_nutriments(self, nutriments: dict[str, Any]) -> dict[str, Any]:
        """全 universe 提取 OFF 营养素（per 100g），并剔除非营养素元数据。

        扫描 ``nutriments`` 里所有以 ``_100g`` 结尾的键，去掉后缀后保留 OFF 原生
        hyphen 命名作为 nutrition 子键（``energy-kcal_100g`` → ``energy-kcal``）。
        过滤规则（按顺序）：

        1. **非营养素元数据排除**（S1 修复）：``nutrition-score-*`` / ``nova-group``
           / ``carbon-footprint*`` / ``environmental*`` / ``ecoscore*`` /
           ``fruits-vegetables*``（比例 %）/ ``collagen-meat-protein-ratio`` /
           ``water-hardness`` / ``energy-from-fat`` / ``ph`` / 任何含 ``estimate``
           的键，判定见 :func:`_is_non_nutrient_key`。它们不是「每 100g 的克数」，
           进 nutrition 会被前端当营养素渲染（「Nova Group 4.0 g」）。
        2. **energy 归一**：``energy``（= energy_100g，kJ）与 ``energy-kj`` 去重，
           只保留 ``energy-kj``，避免重复两行。
        3. 值转 float，非数值（残缺字符串）诚实跳过、不臆造。
        4. 仅保留 ``> 0``（0 值营养无意义，见审计报告）；数值保留到 1e-10，
           避免 ``round(..., 4)`` 把 ``vitamin-d_100g=1e-7``（0.1 µg）塌成 0.0。

        ``water``（g/100g）与 ``alcohol``（OFF 单位 % vol）按业务要求保留。
        ``serving-size``（字符串、无 ``_100g`` 后缀）不会被本方法拾取。

        Returns:
            恒为 ``{"nutrition": {...}}``（即使无营养也返回空 nutrition 子对象）。
            与 app.services.openfoodfacts.mapper 的同名方法行为保持一致。
        """
        nutrition: dict[str, Any] = {}
        if not isinstance(nutriments, dict):
            logger.debug("[Mapper] nutriments 非字典，跳过营养提取: %r", type(nutriments))
            return {"nutrition": nutrition}
        suffix = "_100g"
        for key, val in nutriments.items():
            if not isinstance(key, str) or not key.endswith(suffix):
                continue
            nutrient = key[: -len(suffix)]
            if not nutrient:
                continue
            if _is_non_nutrient_key(nutrient):
                logger.debug("[Mapper] 跳过非营养素键（不进 nutrition）: %s", key)
                continue
            try:
                num = float(val)
            except (ValueError, TypeError):
                logger.debug("[Mapper] 跳过非数值营养键: %s=%r", key, val)
                continue  # 非数值/残缺字符串诚实跳过
            # math.isfinite 拦截 inf/nan：JSON 不允许 Infinity 字面量，
            # 一旦写进响应浏览器 JSON.parse 整包失败。
            if math.isfinite(num) and num > 0:
                # 1e-10：OFF 微量营养素以 g/100g 存储（1e-7 = 0.1 µg），
                # round(..., 4) 会把它变成 0.0，属于有害的数据丢失。
                nutrition[nutrient] = round(num, 10)
        self._canonicalize_energy(nutrition)
        return {"nutrition": nutrition}

    @staticmethod
    def _canonicalize_energy(nutrition: dict[str, Any]) -> None:
        """把 ``energy``（energy_100g，单位 kJ）归一到 ``energy-kj``，原地去重。"""
        if ENERGY_KEY_ALIAS not in nutrition:
            return
        energy = nutrition.pop(ENERGY_KEY_ALIAS)
        nutrition.setdefault(ENERGY_KEY_CANONICAL, energy)

    def _collect_images(self, raw: dict[str, Any]) -> list[str]:
        """收集所有产品图片 URL（与导入 mapper 一致：兼容裸字段与 // 协议相对 URL）"""
        images: list[str] = []
        prefixes = ("front", "ingredients", "nutrition", "packaging", "other")
        for prefix in prefixes:
            url = raw.get(f"image_{prefix}_url") or raw.get(f"image_{prefix}")
            if not isinstance(url, str) or not url.strip():
                continue
            url = url.strip()
            if url.startswith("//"):  # OFF 图片 URL 偶为协议相对形式
                url = "https:" + url
            images.append(url)
        return images[:5]
