"""药食-疾病领域查询内核（rmchm 族）

数据源：rmchm_herbs(726) + rmchm_herb_diseases(24251, 经 rmchm_id 直连药材↔疾病)
        + rmchm_herb_compounds(19020) + rmchm_herb_targets(21613)。
裸 SQL（rmchm_* 表无 ORM）。

宁缺毋滥：查不到返回 []，绝不编造。异常上抛由 adapter 降级。
注意：rmchm 主键是 varchar rmchm_id（非 TCMSP 的 int id）。is_food_homology=true 共 107。
冗余字段 compounds_count/targets_count/diseases_count 不准（有 0/封顶 50）→ 一律实际 JOIN COUNT。
"""
from __future__ import annotations

from typing import Optional

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from ._common import clamp_int, with_source

_HERB_SELECT = (
    "SELECT rmchm_id, name_cn, name_latin, nature_cn, meridians_cn, "
    "function_cn, use_part, ob_percent, dl_value, is_food_homology, is_toxic "
    "FROM rmchm_herbs "
)


async def _resolve_herb(db: AsyncSession, *, name_cn: Optional[str], rmchm_id: Optional[str]):
    """按 rmchm_id（精确）或 name_cn（精确）解析药材行；都没有/查不到返回 None。

    动态构建 WHERE（避免 asyncpg 对可空绑定参数的 AmbiguousParameterError）。
    """
    name_cn = (name_cn or "").strip() or None
    rmchm_id = (rmchm_id or "").strip() or None
    if rmchm_id is None and name_cn is None:
        return None
    if rmchm_id is not None:
        stmt = text(_HERB_SELECT + "WHERE rmchm_id = :rid LIMIT 1")
        return (await db.execute(stmt, {"rid": rmchm_id})).fetchone()
    stmt = text(_HERB_SELECT + "WHERE name_cn = :nm LIMIT 1")
    return (await db.execute(stmt, {"nm": name_cn})).fetchone()


def _herb_public(row) -> dict:
    """rmchm 药材行 → 公开 dict。"""
    return {
        "rmchm_id": row.rmchm_id,
        "name_cn": row.name_cn,
        "name_latin": getattr(row, "name_latin", None),
        "nature_cn": row.nature_cn,
        "meridians_cn": row.meridians_cn,
        "function_cn": row.function_cn,
        "use_part": getattr(row, "use_part", None),
        "ob_percent": float(row.ob_percent) if row.ob_percent is not None else None,
        "dl_value": float(row.dl_value) if row.dl_value is not None else None,
        "is_food_homology": bool(row.is_food_homology) if row.is_food_homology is not None else None,
        "is_toxic": bool(row.is_toxic) if row.is_toxic is not None else None,
    }


async def search_herbs_by_disease(
    db: AsyncSession,
    *,
    disease: str,
    food_homology_only: bool = True,
    limit: int = 20,
) -> list[dict]:
    """⭐配方选材核心：疾病 → 药材（默认只返食药同源）。

    disease 支持 ILIKE 模糊（中英皆可，如"心律失常"/"arrhythmia"）。
    food_homology_only=True（默认）只返回 is_food_homology=true 的食药同源药材。
    查不到返回 []。不编造。
    """
    d = (disease or "").strip()
    if not d:
        return []

    sql = text(
        "SELECT h.id, h.rmchm_id, h.name_cn, h.name_latin, h.nature_cn, h.meridians_cn, "
        "       h.function_cn, h.use_part, h.ob_percent, h.dl_value, "
        "       h.is_food_homology, h.is_toxic, hd.disease_name "
        "FROM rmchm_herb_diseases hd "
        "JOIN rmchm_herbs h ON h.rmchm_id = hd.rmchm_id "
        "WHERE hd.disease_name ILIKE :pat "
        "  AND (:fh_only = false OR h.is_food_homology = true) "
        "ORDER BY h.is_food_homology DESC, h.name_cn "
        "LIMIT :lim"
    )
    rows = (await db.execute(sql, {"pat": f"%{d}%", "fh_only": bool(food_homology_only),
                                   "lim": clamp_int(limit) or 20})).fetchall()
    out = []
    for r in rows:
        rec = {
            "rmchm_id": r.rmchm_id,
            "name_cn": r.name_cn,
            "name_latin": r.name_latin,
            "nature_cn": r.nature_cn,
            "meridians_cn": r.meridians_cn,
            "function_cn": r.function_cn,
            "use_part": r.use_part,
            "ob_percent": float(r.ob_percent) if r.ob_percent is not None else None,
            "dl_value": float(r.dl_value) if r.dl_value is not None else None,
            "is_food_homology": bool(r.is_food_homology) if r.is_food_homology is not None else None,
            "is_toxic": bool(r.is_toxic) if r.is_toxic is not None else None,
            "matched_disease": r.disease_name,
        }
        out.append(with_source(rec))
    return out


async def get_herb_diseases(
    db: AsyncSession,
    *,
    name_cn: Optional[str] = None,
    rmchm_id: Optional[str] = None,
    limit: int = 50,
) -> list[dict]:
    """药材 → 其关联疾病列表（按药材名或 rmchm_id）。

    返回 [{name_cn, rmchm_id, diseases: [{disease_name, icd10}], ...}]（单药材一个对象）。
    查不到药材返回 []。不编造。
    """
    herb_row = await _resolve_herb(db, name_cn=name_cn, rmchm_id=rmchm_id)
    if herb_row is None:
        return []

    diseases = (await db.execute(text(
        "SELECT disease_name, icd10 FROM rmchm_herb_diseases "
        "WHERE rmchm_id = :rid ORDER BY disease_name LIMIT :lim"
    ), {"rid": herb_row.rmchm_id, "lim": clamp_int(limit) or 50})).fetchall()

    rec = {
        "rmchm_id": herb_row.rmchm_id,
        "name_cn": herb_row.name_cn,
        "name_latin": herb_row.name_latin,
        "nature_cn": herb_row.nature_cn,
        "meridians_cn": herb_row.meridians_cn,
        "function_cn": herb_row.function_cn,
        "use_part": herb_row.use_part,
        "ob_percent": float(herb_row.ob_percent) if herb_row.ob_percent is not None else None,
        "dl_value": float(herb_row.dl_value) if herb_row.dl_value is not None else None,
        "is_food_homology": bool(herb_row.is_food_homology) if herb_row.is_food_homology is not None else None,
        "is_toxic": bool(herb_row.is_toxic) if herb_row.is_toxic is not None else None,
        "diseases": [
            {"disease_name": d.disease_name, "icd10": (d.icd10 or None)}
            for d in diseases
        ],
        "disease_count": len(diseases),
    }
    return [with_source(rec)]


async def get_herb_network(
    db: AsyncSession,
    *,
    name_cn: Optional[str] = None,
    rmchm_id: Optional[str] = None,
    limit: int = 20,
) -> list[dict]:
    """⭐机理支撑：药材的 化合物-靶点-疾病 三元组（写方解机理用）。

    返回单药材对象：{name_cn, rmchm_id, compounds[], targets[], diseases[], ...}。
    compound/target 各取前 limit 条；disease 取关联疾病。
    查不到药材返回 []。不编造。
    """
    herb_row = await _resolve_herb(db, name_cn=name_cn, rmchm_id=rmchm_id)
    if herb_row is None:
        return []

    lim = clamp_int(limit) or 20

    compounds = (await db.execute(text(
        "SELECT compound_name, mol_id, ob, dl, mw, alogp, tpsa "
        "FROM rmchm_herb_compounds WHERE rmchm_id = :rid "
        "ORDER BY ob DESC NULLS LAST LIMIT :lim"
    ), {"rid": herb_row.rmchm_id, "lim": lim})).fetchall()

    targets = (await db.execute(text(
        "SELECT target_name, tar_id, kegg "
        "FROM rmchm_herb_targets WHERE rmchm_id = :rid "
        "ORDER BY target_name LIMIT :lim"
    ), {"rid": herb_row.rmchm_id, "lim": lim})).fetchall()

    diseases = (await db.execute(text(
        "SELECT disease_name FROM rmchm_herb_diseases WHERE rmchm_id = :rid "
        "ORDER BY disease_name LIMIT :lim"
    ), {"rid": herb_row.rmchm_id, "lim": lim})).fetchall()

    rec = {
        "rmchm_id": herb_row.rmchm_id,
        "name_cn": herb_row.name_cn,
        "name_latin": herb_row.name_latin,
        "nature_cn": herb_row.nature_cn,
        "meridians_cn": herb_row.meridians_cn,
        "function_cn": herb_row.function_cn,
        "is_food_homology": bool(herb_row.is_food_homology) if herb_row.is_food_homology is not None else None,
        "compounds": [
            {
                "compound_name": c.compound_name,
                "mol_id": c.mol_id,
                "ob": float(c.ob) if c.ob is not None else None,
                "dl": float(c.dl) if c.dl is not None else None,
                "mw": float(c.mw) if c.mw is not None else None,
                "alogp": float(c.alogp) if c.alogp is not None else None,
                "tpsa": float(c.tpsa) if c.tpsa is not None else None,
            }
            for c in compounds
        ],
        "targets": [
            {"target_name": t.target_name, "tar_id": t.tar_id, "kegg": t.kegg}
            for t in targets
        ],
        "diseases": [d.disease_name for d in diseases],
        "counts": {"compounds": len(compounds), "targets": len(targets), "diseases": len(diseases)},
    }
    return [with_source(rec)]
