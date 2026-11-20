"""compound→target→disease 关联边领域内核

数据来源（两源，合并返回，每条标 evidence_source）：
- TCMSP：tcm_compound_targets / tcm_target_diseases（档A，evidence_source='TCMSP'）
- SymMap：symmap_compound_diseases（方案B materialize 三元组，evidence_source='SymMap'，靶点走 SymMap 原生标识）

⚠️ 严格预测标注：两源化合物-靶点-疾病关联多为**计算预测**，非临床验证疗效。
   返回带 prediction + 顶层 disclaimer，对齐 NETWORK_PHARMACO_DISCLAIMER 纪律。

宁缺毋滥：compound 查不到 / 无关联边 → 返回 []（不编造）。
"""
from __future__ import annotations

from typing import Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.symmap_edges import SymMapCompoundDisease
from app.models.tcm_schema import (
    TCMCompound,
    TCMDisease,
    TCMTarget,
    tcm_compound_targets,
    tcm_target_diseases,
)

from ._common import DB_SOURCE, NETWORK_PHARMACO_DISCLAIMER, clamp_int

# 对外固定预测标注（工具 description / 返回都带）
PREDICTION_DISCLAIMER = (
    "TCMSP/SymMap 计算预测关联，非临床验证疗效。" + NETWORK_PHARMACO_DISCLAIMER
)


async def get_compound_diseases(
    db: AsyncSession,
    *,
    compound_id: Optional[int] = None,
    name: Optional[str] = None,
    limit: int = 30,
) -> list[dict]:
    """compound→target→disease 链路查询（合并 TCMSP + SymMap 两源）。

    每条带 {disease, target, confidence, evidence_source(TCMSP/SymMap), evidence_tier, prediction}。
    compound_id 为 tcm_compounds.id；name 为化合物名称/TCMSP MOL_ID（如 MOL006268）。
    查不到返回 []。绝不编造。严格预测标注。
    """
    limit = clamp_int(limit) or 30

    # 1) 定位化合物
    cstmt = select(TCMCompound)
    if compound_id is not None:
        cstmt = cstmt.where(TCMCompound.id == compound_id)
    elif name:
        cstmt = cstmt.where(
            (TCMCompound.tcmsp_compound_id == name) | (TCMCompound.name.ilike(name))
        )
    else:
        return []
    comp = (await db.execute(cstmt.limit(1))).scalars().first()
    if comp is None:
        return []

    out: list[dict] = []
    tcm_out: list[dict] = []
    sm_out: list[dict] = []

    # 2) TCMSP 源：compound→target→disease 两跳 JOIN
    tstmt = (
        select(
            TCMDisease.id,
            TCMDisease.name,
            TCMDisease.mesh_id,
            TCMTarget.name,
            TCMTarget.gene_symbol,
            tcm_compound_targets.c.confidence,
        )
        .select_from(tcm_compound_targets)
        .join(TCMTarget, TCMTarget.id == tcm_compound_targets.c.target_id)
        .join(tcm_target_diseases, tcm_target_diseases.c.target_id == TCMTarget.id)
        .join(TCMDisease, TCMDisease.id == tcm_target_diseases.c.disease_id)
        .where(tcm_compound_targets.c.compound_id == comp.id)
        .distinct()
        .limit(limit)
    )
    for did, dname, mesh_id, tname, gene, conf in (await db.execute(tstmt)).all():
        tcm_out.append({
            "disease_id": did,
            "disease": dname,
            "mesh_id": mesh_id,
            "target": tname,
            "target_gene": gene,
            "confidence": conf,
            "evidence_source": "TCMSP",
            "evidence_tier": None,
            "prediction": True,
            "_source": DB_SOURCE,
        })

    # 3) SymMap 源：materialize 三元组
    smstmt = (
        select(SymMapCompoundDisease)
        .where(SymMapCompoundDisease.compound_id == comp.id)
        .limit(limit)
    )
    for row in (await db.execute(smstmt)).scalars().all():
        d = await db.get(TCMDisease, row.disease_id)
        sm_out.append({
            "disease_id": row.disease_id,
            "disease": d.name if d else None,
            "mesh_id": d.mesh_id if d else None,
            "target": row.gene_symbol or row.smtt_id,
            "target_gene": row.gene_symbol,
            "confidence": row.confidence,
            "evidence_source": "SymMap",
            "evidence_tier": row.evidence_tier,
            "prediction": True,
            "_source": DB_SOURCE,
        })

    # 4) 交错合并（round-robin），确保两源都被 limit 可见，不被单源挤掉
    ti = si = 0
    while len(out) < limit and (ti < len(tcm_out) or si < len(sm_out)):
        if ti < len(tcm_out):
            out.append(tcm_out[ti]); ti += 1
        if len(out) < limit and si < len(sm_out):
            out.append(sm_out[si]); si += 1
    return out
