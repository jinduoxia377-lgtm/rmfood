"""配方内容多语言富化（方案 B 翻译表 · 读取端 adapter）

职责：按目标 locale 把 translations 表的本地化译文应用到配方序列化 dict 上。
缺失行诚实降级中文（不臆造空译文），与 frontend i18n 降级约定一致。

寻址模型见 Translation model docstring 与 docs spec：
- 标量字段: field_path='description' / 'processing_method'
- JSON 标量键: field_path='ai_recommendations.mechanism.explanation'
- JSON 数组元素: field_path='ai_recommendations.mechanism.mechanisms[0].note'（按下标）
- 逐味 role: field_path='composition.ingredients[2].role'

role 归一化规则：DB 源 role 为裸字（君/臣/佐/使），terminology 存的是带 `药`
后缀（君药/臣药/佐药/使药）。查表前补 `药` 后缀（`君` → `君药` → sovereign drug），
可扩展且复用术语表现有命名。
"""
from __future__ import annotations

import re
from typing import Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.translation import Translation

# 数组下标寻址：形如 key[0] / key[12]
_ARRAY_IDX = re.compile(r"^(.*?)\[(\d+)\]$")


async def load_translations(
    db: AsyncSession, entity: str, entity_id: int, locale: str
) -> dict[str, str]:
    """批量加载某实体在某 locale 下的全部 field_path → value 映射。

    中文为源语言不存翻译行，故 locale 为 zh-CN 时直接返回空（诚实降级中文）。
    """
    if locale.lower().startswith("zh"):
        return {}
    rows = (
        await db.execute(
            select(Translation.field_path, Translation.value).where(
                Translation.entity == entity,
                Translation.entity_id == entity_id,
                Translation.locale == locale,
            )
        )
    ).all()
    return {r.field_path: r.value for r in rows}


def _set_by_path(root: dict, path: str, value: str) -> None:
    """按点路径/数组下标把 value 写入 root 的对应位置；路径不存在则忽略（诚实降级）。"""
    # 切分路径成段，段可带数组下标（key[0] → (key, 0)）
    tokens: list[tuple[str, Optional[int]]] = []
    for seg in path.split("."):
        m = _ARRAY_IDX.match(seg)
        if m:
            tokens.append((m.group(1), int(m.group(2))))
        else:
            tokens.append((seg, None))

    node = root
    for i, (key, idx) in enumerate(tokens):
        last = i == len(tokens) - 1
        if idx is None:
            if not isinstance(node, dict) or key not in node:
                return  # 路径不存在，诚实降级
            if last:
                node[key] = value
            else:
                node = node[key]
        else:
            if not isinstance(node, dict) or key not in node:
                return
            arr = node[key]
            if not isinstance(arr, list) or idx >= len(arr):
                return  # 数组越界，诚实降级
            if last:
                arr[idx] = value
            else:
                node = arr[idx]


def apply_translations(serialized: dict, field_map: dict[str, str]) -> dict:
    """把 field_path → value 映射应用到序列化 dict（原地修改并返回）。

    field_map 为空（zh 源或无译文）时不修改，诚实降级中文。
    """
    for path, value in field_map.items():
        _set_by_path(serialized, path, value)
    return serialized
