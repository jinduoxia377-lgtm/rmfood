"""
食品原料「活性成分 → 结构化证据引用」解析器（纯函数，无 DB / IO）。

背景
----
``food_materials.active_ingredients`` 是一个**人类可读字符串数组**，引用以内嵌
``[PMID xxx]`` 形式写进字符串本身，例如::

    "Gly-Pro-Hyp（三肽）[PMID 29949889]"
    "Pro-Hyp（脯氨酸-羟脯氨酸二肽）[PMID 36916504; 26840887]"
    "ACE 抑制醇溶蛋白衍生肽（体外 LC-MS/MS 定量；引用待补）"   ← 可能没有 PMID

详情抽屉前端（IngredientItem）已经会把 ``[PMID x]`` 解析成可点击的 PubMed 链接用于
**展示**；但这些引用**不可机器查询**（无法问「哪些原料引用了 PMID X」）。

本模块把每条数组项解析成结构化 dict，使证据可被查询 / 聚合 / 关联::

    {"name": <引用括号前的文本>, "pmids": [<int>, ...], "raw": <原始字符串>}

设计约束
--------
* **纯函数**：不碰 DB、不做 IO、不依赖任何 app 模块 → 可独立单测。
* **绝不伪造 PMID**：只从字符串里**字面提取**确实存在的 PMID；字符串里没有 PMID
  → ``pmids: []``。不补全、不推测、不联网校验。
* **容忍中英文标点 / 全角**：引用括号 ``[...]`` / ``【...】``、PMID 后可选冒号
  ``:`` / ``：``、多个 PMID 用 ``;`` ``；`` ``,`` ``，`` ``、`` 空白分隔，均能处理。
* ``None`` / 空输入 → 返回 ``[]``（调用方 ``detail_dict`` 据此对 null 行给出 ``[]``）。
"""

from __future__ import annotations

import re
from typing import Any, Dict, List

# 引用括号：半角 [ ] 或全角 【 】，内部形如 "PMID 29949889" / "PMID : 36916504; 26840887"。
# 捕获组 1 = 括号内 "PMID" 之后的整段（含分隔符与数字），供后续逐个抽 int。
# 允许 "PMID" 后紧跟可选冒号（中/英）与空白；大小写不敏感。
_CITATION_RE = re.compile(
    r"""[\[【]\s*          # 引用括号开头（半角/全角）+ 可选空白
        PMID\s*[:：]?\s*   # 字面 "PMID" + 可选冒号（中/英）+ 可选空白
        ([0-9]+(?:[\s;；,，、]+[0-9]+)*)   # ← 捕获：一个或多个 int，分隔符可混用
        \s*[\]】]          # 可选空白 + 引用括号结尾（半角/全角）
    """,
    re.IGNORECASE | re.VERBOSE,
)

# 从捕获段里逐个抽出整数 PMID（只抽字面存在的数字，绝不伪造）。
_INT_RE = re.compile(r"[0-9]+")


def _parse_one(item: str) -> Dict[str, Any]:
    """解析单条 active_ingredient 字符串 → 结构化 dict。"""
    match = _CITATION_RE.search(item)
    if not match:
        # 没有 PMID 引用括号 → name = 整条字符串（去尾空白），pmids 为空。
        return {"name": item.strip(), "pmids": [], "raw": item}

    # name = 引用括号**之前**的文本（保留其中的中文/全角括号，如 "Gly-Pro-Hyp（三肽）"）。
    name = item[: match.start()].strip()
    # 只从捕获段字面抽 int；PMID 字符串里有什么就抽什么，绝不 fabricated。
    pmids = [int(tok) for tok in _INT_RE.findall(match.group(1))]
    return {"name": name, "pmids": pmids, "raw": item}


def parse_active_ingredient_citations(items: List[str] | None) -> List[Dict[str, Any]]:
    """把 active_ingredients 字符串数组解析成结构化引用列表。

    参数
    ----
    items : list[str] | None
        ``food_materials.active_ingredients`` 的原始数组（可含内嵌 ``[PMID x]``），
        可为 ``None``。

    返回
    ----
    list[dict]
        每条输入字符串对应一个 ``{"name", "pmids", "raw"}``，顺序与输入一致；
        ``None`` / 空输入返回 ``[]``。含 PMID 的项 ``pmids`` 为提取到的 int 列表，
        无 PMID 的项 ``pmids`` 为 ``[]``。

    说明：本函数是 ``detail_dict`` 新增 ADDITIVE 字段
    ``active_ingredient_citations`` 的数据源；它**只读**输入字符串，不改变存储数据，
    也不影响遗留 ``active_ingredients`` 数组本身。
    """
    if not items:
        return []
    return [_parse_one(item) for item in items if isinstance(item, str)]
