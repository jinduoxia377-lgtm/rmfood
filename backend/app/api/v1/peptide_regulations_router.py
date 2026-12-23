"""食源活性多肽国际法规参考 API（只读）。

定位
----
只回答「某个多肽物质在某个辖区适用哪条法规、处于什么状态」，
**不参与配方合规判定**。所有写入均为按
``(substance_code, jurisdiction, route, status)`` 的幂等 upsert。

导入安全
--------
路由注册中心会在启动时 import 本模块，因此不得有模块级副作用：
不建连接、不发请求、不加载种子文件。
"""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from app.api.deps import CurrentUser, DbSession
from app.schemas.peptide_regulation import (
    EntryOut,
    ListResponse,
    StatsResponse,
    SubstanceOut,
    SyncReportOut,
)
from app.services.peptide_regulation.domain import Category, Jurisdiction
from app.services.peptide_regulation.service import PeptideRegulationService
from app.services.peptide_regulation.sql_store import SqlSubstanceStore

router = APIRouter(prefix="/peptide-regulations", tags=["食源多肽国际法规"])
__tags__ = ["食源多肽国际法规"]


def get_peptide_regulation_service(db: DbSession) -> PeptideRegulationService:
    """按请求构建只读参考服务（测试可覆盖此依赖）。"""

    return PeptideRegulationService(store=SqlSubstanceStore(db))


def _envelope(data) -> dict:
    return {"success": True, "data": data}


def _substance_out(view) -> SubstanceOut:
    substance = view.substance
    return SubstanceOut(
        code=substance.code,
        name_zh=substance.name_zh,
        name_en=substance.name_en,
        category=substance.category.value,
        synonyms=list(substance.synonyms),
        source_protein=substance.source_protein,
        typical_mw=substance.typical_mw,
        notes=substance.notes,
        entries=[
            EntryOut(
                substance_code=entry.substance_code,
                jurisdiction=entry.jurisdiction.value,
                route=entry.route.value,
                status=entry.status.value,
                legal_basis=entry.legal_basis,
                official_url=entry.official_url,
                evidence_quote=entry.evidence_quote,
                evidence_summary=entry.evidence_summary,
                details=entry.details,
                retrieval_method=entry.provenance.method,
                retrieved_at=entry.provenance.retrieved_at,
                source_version=entry.provenance.source_version,
                license_note=entry.provenance.license_note,
                content_hash=entry.content_hash(),
            )
            for entry in view.entries
        ],
    )


@router.get("/stats", summary="物质与条目统计")
async def get_stats(
    service: PeptideRegulationService = Depends(get_peptide_regulation_service),
) -> dict:
    stats = await service.stats()
    return _envelope(StatsResponse.model_validate(stats).model_dump(mode="json"))


@router.post("/sync", summary="从内置引文同步物质与法规状态（需登录）")
async def sync_peptide_regulation(
    _user: CurrentUser,
    service: PeptideRegulationService = Depends(get_peptide_regulation_service),
) -> dict:
    report = await service.sync()
    return _envelope(
        SyncReportOut(
            substances=report.substances,
            entries=report.entries,
            source_version=report.source_version,
            finished_at=report.finished_at,
        ).model_dump(mode="json")
    )


@router.get("/", summary="多肽物质列表（可按类别 / 辖区 / 关键词过滤）")
async def list_peptide_substances(
    service: PeptideRegulationService = Depends(get_peptide_regulation_service),
    category: Optional[Category] = Query(default=None, description="物质类别"),
    jurisdiction: Optional[Jurisdiction] = Query(
        default=None, description="只返回在该辖区有状态记录的物质"
    ),
    q: Optional[str] = Query(default=None, max_length=100, description="关键词"),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> dict:
    keyword = q.strip() if q else None
    views, total = await service.list_substances(
        category=category,
        jurisdiction=jurisdiction,
        query=keyword or None,
        limit=limit,
        offset=offset,
    )
    return _envelope(
        ListResponse(
            items=[_substance_out(view) for view in views],
            total=total,
            limit=limit,
            offset=offset,
        ).model_dump(mode="json")
    )


@router.get("/{code}", summary="单个多肽物质详情")
async def get_peptide_substance(
    code: str,
    service: PeptideRegulationService = Depends(get_peptide_regulation_service),
) -> dict:
    view = await service.get_substance(code)
    if view is None:
        raise HTTPException(status_code=404, detail=f"未找到多肽物质：{code}")
    return _envelope(_substance_out(view).model_dump(mode="json"))
