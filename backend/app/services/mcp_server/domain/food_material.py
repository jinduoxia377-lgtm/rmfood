"""药食同源食材领域查询内核（FoodMaterial）

消除 search_herbs / get_ingredient 在 HTTP(handlers.py) 与 stdio(tools.py) 的
**查询逻辑双实现**：这里只负责「查 FoodMaterial 原始行」，返回 ORM 对象；
字段映射 / 拼音补充 / 错误文案 / _source 标注由各形态 adapter 自己做
（两版返回结构已分歧，等价重构不得改变各自返回，故映射留在 adapter）。
"""
from __future__ import annotations

from typing import Optional

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.food_material import FoodMaterial


async def find_herbs_by_keyword(
    db: AsyncSession,
    *,
    query: str,
    limit: int = 20,
) -> list[FoodMaterial]:
    """按中文名/英文名模糊搜索 FoodMaterial 原始行（name_cn/name_en ILIKE）。

    只查不改；返回 ORM 对象列表，字段映射交 adapter。
    """
    q = (query or "").strip()
    if not q:
        return []
    stmt = (
        select(FoodMaterial)
        .where(
            or_(
                FoodMaterial.name_cn.ilike(f"%{q}%"),
                FoodMaterial.name_en.ilike(f"%{q}%"),
            )
        )
        .limit(limit)
    )
    result = await db.execute(stmt)
    return list(result.scalars().all())


async def find_ingredient(
    db: AsyncSession,
    *,
    ingredient_id: Optional[int] = None,
    name: Optional[str] = None,
) -> Optional[FoodMaterial]:
    """按 id 或中文名取单个 FoodMaterial 原始行；查不到返回 None。"""
    if ingredient_id is not None:
        stmt = select(FoodMaterial).where(FoodMaterial.id == ingredient_id)
    elif name:
        stmt = select(FoodMaterial).where(FoodMaterial.name_cn == name)
    else:
        return None
    result = await db.execute(stmt)
    return result.scalars().one_or_none()
