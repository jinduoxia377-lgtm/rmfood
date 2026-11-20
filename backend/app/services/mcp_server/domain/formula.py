"""配方领域查询内核（Formula）

消除 search_formulas / get_formula 在 HTTP(handlers.py) 与 stdio(tools_p1.py) 的
查询逻辑双实现。HTTP 版原本用同步 db.execute（对 AsyncSession 会抛
AttributeError）——本内核以 stdio 正确版为蓝本（await + 租户隔离），
两形态 adapter 共用，各自保留字段映射/错误文案/_source。
"""
from __future__ import annotations

from typing import Optional

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.formula import Formula, Ingredient, formula_ingredients


async def find_formulas_by_keyword(
    db: AsyncSession,
    *,
    query: str,
    limit: int = 10,
    tenant_id: Optional[int] = None,
) -> list[Formula]:
    """按名称/简介关键词搜配方（name/description ILIKE），按 updated_at 倒序。

    租户隔离：tenant_id 非空时只返回 (organization_id == tenant_id) 或全局共享
    (organization_id IS NULL) 的配方。
    返回 Formula 原始 ORM 行，字段映射交 adapter。
    """
    q = (query or "").strip()
    stmt = select(Formula)
    conds = []
    if q:
        conds.append(or_(Formula.name.ilike(f"%{q}%"), Formula.description.ilike(f"%{q}%")))
    if tenant_id is not None:
        conds.append(or_(Formula.organization_id == tenant_id, Formula.organization_id.is_(None)))
    if conds:
        stmt = stmt.where(*conds)
    stmt = stmt.order_by(Formula.updated_at.desc()).limit(limit)
    result = await db.execute(stmt)
    return list(result.scalars().all())


async def find_formula(
    db: AsyncSession,
    *,
    formula_id: int,
    tenant_id: Optional[int] = None,
) -> tuple[Optional[Formula], list]:
    """按 id 取单个配方 + 其组成药材（经 formula_ingredients 关联表）。

    返回 (Formula 行或 None, 组成药材行列表)。租户隔离同上。
    """
    stmt = select(Formula).where(Formula.id == formula_id)
    if tenant_id is not None:
        stmt = stmt.where(or_(Formula.organization_id == tenant_id, Formula.organization_id.is_(None)))
    row = (await db.execute(stmt)).scalars().first()
    if not row:
        return None, []

    ing_rows = (await db.execute(
        select(
            Ingredient.id,
            Ingredient.name,
            formula_ingredients.c.amount,
            formula_ingredients.c.unit,
            formula_ingredients.c.percentage,
        )
        .join(formula_ingredients, formula_ingredients.c.ingredient_id == Ingredient.id)
        .where(formula_ingredients.c.formula_id == row.id)
        .order_by(formula_ingredients.c.sort_order)
    )).all()
    return row, ing_rows
