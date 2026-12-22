"""国际监管资料只读查询 API（FDA GRAS / EFSA / JFSA）。

定位
----
本模块只提供**参考资料**的浏览、检索与同步触发，**不参与配方合规判定**，
也不得被 compliance / formula 逻辑引用。所有写入均为按
``(source, external_id)`` 的幂等 upsert，不删除历史记录。

导入安全
--------
路由注册中心会在启动时 import 每个 v1 模块，因此本模块**不得有模块级副作用**：
不建连接、不发请求、不初始化适配器。服务实例按请求在依赖中构建。
"""

from __future__ import annotations

import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from app.api.deps import CurrentUser, DbSession
from app.schemas.international_regulation import (
    InternationalRecordOut,
    ListResponse,
    SourceStatusItem,
    StatsResponse,
    SyncReportOut,
)
from app.services.international_regulation.adapters import build_default_adapters
from app.services.international_regulation.domain import SourceId, Topic
from app.services.international_regulation.service import InternationalRegulationService
from app.services.international_regulation.sql_store import SqlRecordStore

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/international-regulations", tags=["国际监管资料"])

#: 路由注册中心读取该变量作为 OpenAPI 标签（与 router.tags 保持一致）。
__tags__ = ["国际监管资料"]


class SyncRequest(BaseModel):
    """同步请求体；不传 ``sources`` 表示同步全部来源。"""

    sources: Optional[list[SourceId]] = Field(
        default=None,
        description=(
            "要同步的来源；缺省为全部"
            "（fda_gras / efsa / jfsa / eu / codex / jp_mhlw）"
        ),
    )


def get_intl_regulation_service(db: DbSession) -> InternationalRegulationService:
    """按请求构建只读参考服务（测试可覆盖此依赖）。"""

    return InternationalRegulationService(
        store=SqlRecordStore(db),
        adapters=build_default_adapters(),
    )


def _envelope(data) -> dict:
    """统一的成功响应信封。"""

    return {"success": True, "data": data}


@router.get("/sources", summary="各国际监管来源可用性")
async def list_sources(
    service: InternationalRegulationService = Depends(get_intl_regulation_service),
) -> dict:
    """返回每个来源的探测结果与库内记录数；单个来源失败不影响整体返回。"""

    statuses = await service.source_status()
    items = [SourceStatusItem.model_validate(item) for item in statuses]
    return _envelope([item.model_dump(mode="json") for item in items])


@router.get("/stats", summary="国际监管资料统计")
async def get_stats(
    service: InternationalRegulationService = Depends(get_intl_regulation_service),
) -> dict:
    """返回记录总数、按来源分布与最近一次同步时间。"""

    stats = await service.stats()
    return _envelope(StatsResponse(**stats).model_dump(mode="json"))


@router.get("/", summary="国际监管资料列表")
async def list_records(
    source: Optional[SourceId] = Query(
        None,
        description="按来源过滤：fda_gras / efsa / jfsa / eu / codex / jp_mhlw",
    ),
    topic: Optional[Topic] = Query(
        None,
        description="按适用品类过滤：peptide 食源活性多肽 / homology 药食同源 / general 通用",
    ),
    q: Optional[str] = Query(
        None,
        max_length=100,
        description="关键词（标题 / 物质 / 来源编号 / 摘要，不区分大小写）",
    ),
    limit: int = Query(20, ge=1, le=100, description="每页条数"),
    offset: int = Query(0, ge=0, description="偏移量"),
    service: InternationalRegulationService = Depends(get_intl_regulation_service),
) -> dict:
    """按决定日期倒序（空值在后）返回一页参考资料。"""

    records, total = await service.list_records(
        source=source,
        topic=topic,
        query=q,
        limit=limit,
        offset=offset,
    )
    payload = ListResponse(
        items=[InternationalRecordOut.from_record(record) for record in records],
        total=total,
        limit=limit,
        offset=offset,
    )
    return _envelope(payload.model_dump(mode="json"))


@router.get("/{source}/{external_id}", summary="国际监管资料详情")
async def get_record(
    source: SourceId,
    external_id: str,
    service: InternationalRegulationService = Depends(get_intl_regulation_service),
) -> dict:
    """按来源与来源编号返回单条记录；不存在时 404。"""

    record = await service.get_record(source, external_id)
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="未找到该国际监管记录",
        )
    return _envelope(InternationalRecordOut.from_record(record).model_dump(mode="json"))


@router.post("/sync", summary="同步国际监管资料（幂等）")
async def sync_records(
    current_user: CurrentUser,
    service: InternationalRegulationService = Depends(get_intl_regulation_service),
    payload: Optional[SyncRequest] = None,
) -> dict:
    """抓取并写入参考资料。

    需要登录。写入按 ``(source, external_id)`` upsert，重复调用不会产生重复
    记录；单个来源失败只记录在 ``errors`` 中，不影响其它来源。
    """

    requested = payload.sources if payload is not None else None
    logger.info(
        "国际监管资料同步触发: user=%s sources=%s",
        getattr(current_user, "id", None),
        [source.value for source in requested] if requested else "all",
    )
    report = await service.sync(requested)
    return _envelope(SyncReportOut.from_report(report).model_dump(mode="json"))


__all__ = ["get_intl_regulation_service", "router"]
