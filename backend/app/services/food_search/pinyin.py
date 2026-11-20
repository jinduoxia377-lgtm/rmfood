"""药食同源原料拼音检索工具（纯应用层，无 schema 迁移）。

背景：``food_materials`` 表只有中文名 name_cn / 英文名 name_en，无拼音列，
用户按拼音（如 "huoxiang"→藿香、"fuling"→茯苓、"huo"→藿香）搜不到。

方案：用已安装的 ``pypinyin``（0.55.0）把每条 name_cn 实时转成
「全拼」和「拼音首字母缩写」，与用户的拼音输入做前缀/包含匹配。
数据量小（food_materials ≈ 142 行），实时转换 + 进程内缓存完全够用，
**不需要**新增拼音列 / alembic 迁移，规避 schema 风险。

只读约束：本模块只做内存字符串转换与比对，不触碰 DB。
"""
from __future__ import annotations

import functools
import logging
import re
from typing import Any

logger = logging.getLogger("rmfood.food_search.pinyin")

# 拼音串合法性：纯 ASCII 字母（允许内部无空格，如 huoxiang / huo / fuling）
_PINYIN_RE = re.compile(r"^[a-z]+$")


def is_pinyin_query(query: str) -> bool:
    """判断用户输入是否为拼音检索意图（纯小写/大写字母串，长度≥2）。

    纯字母才走拼音路，避免把正常中文/英文关键词误判（英文药名走 name_en ILIKE）。
    """
    q = (query or "").strip().lower()
    return len(q) >= 2 and _PINYIN_RE.match(q) is not None


@functools.lru_cache(maxsize=4096)
def _name_to_pinyin_set(name_cn: str) -> tuple[str, str] | None:
    """把单个中文名转成 (全拼, 首字母缩写)，均去声母分隔、小写无空格。

    例：藿香 → ("huoxiang", "hx")；茯苓 → ("fuling", "fl")。
    多音字由 pypinyin 取最常见读音（如 长→chang）；含非中文字符时只对中文部分转换。
    无任何中文时返回 None（纯英文/数字名不适用拼音检索）。
    """
    if not name_cn:
        return None
    try:
        from pypinyin import Style, lazy_pinyin

        # 全拼：每字一个拼音，拼接成连续串（huoxiang）
        full = "".join(lazy_pinyin(name_cn, style=Style.NORMAL))
        # 首字母：每字拼音首字母（hx）
        abbr = "".join(lazy_pinyin(name_cn, style=Style.FIRST_LETTER))
        full = re.sub(r"[^a-z]", "", full.lower())
        abbr = re.sub(r"[^a-z]", "", abbr.lower())
        if not full:
            return None
        return (full, abbr)
    except Exception as exc:  # noqa: BLE001 - pypinyin 异常不阻断搜索
        logger.debug("pinyin 转换失败 name_cn=%r: %s", name_cn, exc)
        return None


def matches_pinyin(name_cn: str, query: str) -> str | None:
    """判断中文名是否匹配拼音查询，命中返回匹配类型，否则 None。

    匹配规则（宽松前缀优先，兼顾 "huo"→藿香 与 "huoxiang"→藿香）：
    - 全拼以 query 开头（huoxiang.startswith("huo")）→ "full_prefix"
    - 全拼完全等于 query → "full_exact"
    - 首字母缩写以 query 开头（hx.startswith("h")）→ "abbr_prefix"
    """
    q = (query or "").strip().lower()
    if not q:
        return None
    converted = _name_to_pinyin_set(name_cn or "")
    if converted is None:
        return None
    full, abbr = converted
    if full == q:
        return "full_exact"
    if full.startswith(q):
        return "full_prefix"
    if len(q) <= 4 and abbr.startswith(q):
        return "abbr_prefix"
    return None


def pinyin_match_materials(
    materials: list[Any],
    query: str,
    limit: int = 20,
) -> list[dict[str, Any]]:
    """对一组 FoodMaterial ORM 对象做拼音匹配，返回命中的 dict 列表。

    每个命中项含 ``_row_to_dict`` 风格的关键字段 + ``pinyin_matched`` 标记
    （full_exact / full_prefix / abbr_prefix）+ ``_source: "pinyin"``。
    结果按匹配强度排序：full_exact > full_prefix > abbr_prefix。

    materials 为调用方传入的已审核（approved）FoodMaterial 列表，本函数不做 DB 查询。
    """
    q = (query or "").strip().lower()
    if not q:
        return []

    scored: list[tuple[int, int, dict[str, Any]]] = []
    rank = {"full_exact": 0, "full_prefix": 1, "abbr_prefix": 2}
    for m in materials:
        hit = matches_pinyin(getattr(m, "name_cn", None), q)
        if hit is None:
            continue
        scored.append((rank[hit], getattr(m, "id", 0), _material_to_light_dict(m, hit)))

    scored.sort(key=lambda t: (t[0], t[1]))
    return [item for _, _, item in scored[:limit]]


def _material_to_light_dict(m: Any, hit: str) -> dict[str, Any]:
    """裁剪 FoodMaterial 为搜索结果所需的关键字段（与 BM25 结果字段对齐子集）。"""
    return {
        "id": getattr(m, "id", None),
        "name_cn": getattr(m, "name_cn", None),
        "name_latin": getattr(m, "name_latin", None),
        "name_en": getattr(m, "name_en", None),
        "aliases": getattr(m, "aliases", None) or [],
        "category": getattr(m, "category", None),
        "sub_category": getattr(m, "sub_category", None),
        "food_homology": getattr(m, "food_homology", None),
        "toxicity_class": getattr(m, "toxicity_class", None),
        "effects": getattr(m, "effects", None) or [],
        "review_status": getattr(m, "review_status", None),
        "pinyin_matched": hit,
        "_source": "pinyin",
    }
