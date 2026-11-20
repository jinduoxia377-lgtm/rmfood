"""化合物领域查询内核（tcm 族）

数据源：tcm_compounds（化合物）+ tcm_herb_compounds（药材-化合物多对多，33460 行）。
ORM：app/models/tcm_schema.py 的 TCMCompound；关联表 tcm_herb_compounds。

宁缺毋滥：查不到返回 [] 或 {"error":...}，绝不编造。异常上抛由 adapter 降级。
"""
from __future__ import annotations

from typing import Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.external_data import TCMHerb
from app.models.tcm_schema import TCMCompound, tcm_herb_compounds

from ._common import DB_SOURCE, clamp_float, clamp_int, list_with_source, with_source


def _compound_public(c: TCMCompound, content_percent: Optional[float] = None) -> dict:
    """化合物 ORM → 公开 dict（只暴露安全字段，带 source）。"""
    return {
        "compound_id": c.id,
        "name": c.name,
        "molecular_formula": c.molecular_formula,
        "molecular_weight": c.molecular_weight,
        "smiles": c.smiles,
        "ob_percent": c.ob_percent,
        "dl_value": c.dl_value,
        "logp": c.logp,
        "tpsa": c.tpsa,
        "hba": c.hba,
        "hbd": c.hbd,
        "tcmsp_compound_id": c.tcmsp_compound_id,
        "content_percent": content_percent,
        "source": c.source,  # tcm_compounds.source 列（TCMSP 实测来源）
    }


async def get_compound(
    db: AsyncSession,
    *,
    compound_id: Optional[int] = None,
    name: Optional[str] = None,
) -> dict:
    """按 id 或 name 取单个化合物详情。

    查不到返回 {"error": ..., "_source": "db"}（不编造）。
    """
    if compound_id is None and not name:
        return {"error": "必须提供 compound_id 或 name", "_source": DB_SOURCE}

    stmt = select(TCMCompound)
    if compound_id is not None:
        stmt = stmt.where(TCMCompound.id == compound_id)
    else:
        stmt = stmt.where(TCMCompound.name.ilike(name))  # type: ignore[arg-type]
    row = (await db.execute(stmt.limit(1))).scalars().first()

    if row is None:
        return {"error": f"未找到化合物: {compound_id or name}", "_source": DB_SOURCE}
    return with_source(_compound_public(row))


async def search_compounds(
    db: AsyncSession,
    *,
    query: str,
    min_ob: Optional[float] = None,
    limit: int = 20,
) -> list[dict]:
    """按名称关键词搜化合物，可选 OB% 下限过滤（网络药理常用 OB%≥30 筛选）。按 OB% DESC。

    查不到返回 []。query 为空返回 []。
    """
    q = (query or "").strip()
    if not q:
        return []

    stmt = select(TCMCompound).where(TCMCompound.name.ilike(f"%{q}%"))
    min_ob = clamp_float(min_ob)
    if min_ob is not None:
        stmt = stmt.where(TCMCompound.ob_percent >= min_ob)
    stmt = stmt.order_by(TCMCompound.ob_percent.desc().nullslast()).limit(clamp_int(limit) or 20)

    rows = (await db.execute(stmt)).scalars().all()
    return list_with_source([_compound_public(c) for c in rows])


async def search_compounds_by_herb(
    db: AsyncSession,
    *,
    herb_name_cn: Optional[str] = None,
    herb_id: Optional[int] = None,
    min_ob: Optional[float] = None,
    limit: int = 20,
) -> list[dict]:
    """⭐明星工具：按药材查活性成分。

    经 tcm_herb_compounds(tcm_herbs↔tcm_compounds，33460 行) JOIN，
    返回该药材的活性化合物含 content_percent 含量%，按 OB% DESC。

    herb_name_cn 精确匹配 tcm_herbs.name_cn（如"甘草"）。
    查不到（无此药材或无化合物）返回 []。不编造。
    """
    herb_id = clamp_int(herb_id)
    if herb_id is None and not herb_name_cn:
        return []

    # 药材 -> 化合物 JOIN
    stmt = (
        select(TCMCompound, tcm_herb_compounds.c.content_percent)
        .join(tcm_herb_compounds, tcm_herb_compounds.c.compound_id == TCMCompound.id)
        .join(TCMHerb, TCMHerb.id == tcm_herb_compounds.c.herb_id)
    )
    if herb_id is not None:
        stmt = stmt.where(TCMHerb.id == herb_id)
    else:
        stmt = stmt.where(TCMHerb.name_cn == herb_name_cn)

    min_ob = clamp_float(min_ob)
    if min_ob is not None:
        stmt = stmt.where(TCMCompound.ob_percent >= min_ob)

    stmt = stmt.order_by(TCMCompound.ob_percent.desc().nullslast()).limit(clamp_int(limit) or 20)

    result = (await db.execute(stmt)).all()
    out = []
    for row in result:
        c = row[0]
        content = row[1]
        d = _compound_public(c, content_percent=content)
        out.append(with_source(d))
    return out
