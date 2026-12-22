"""Pydantic v2 schemas for the read-only international regulation reference API.

The HTTP response envelope (``{"success": true, "data": ...}``) lives in the
router, not here: these models describe the ``data`` payload only.

Reference material only — nothing here may feed formula compliance logic.
"""

from __future__ import annotations

from datetime import date, datetime
from typing import Any, Optional

from pydantic import BaseModel, ConfigDict, Field

from app.services.international_regulation.domain import (
    RecordType,
    RegulatoryRecord,
    RetrievalMethod,
    SourceId,
    Topic,
)
from app.services.international_regulation.service import SyncReport


class SourceStatusItem(BaseModel):
    """Live availability of one upstream regulatory source."""

    source: SourceId = Field(..., description="来源标识")
    ok: bool = Field(..., description="来源是否可用")
    latency_ms: Optional[float] = Field(None, ge=0, description="探测耗时（毫秒）")
    checked_at: datetime = Field(..., description="探测时间（UTC）")
    error: Optional[str] = Field(None, description="不可用原因")
    note: Optional[str] = Field(None, description="来源说明（如 bundled_snapshot_only）")
    record_count: int = Field(0, ge=0, description="库内该来源记录数")


class InternationalRecordOut(BaseModel):
    """One international regulatory reference record."""

    model_config = ConfigDict(extra="ignore")

    source: SourceId = Field(..., description="来源标识")
    external_id: str = Field(..., description="来源侧编号")
    record_type: RecordType = Field(..., description="文档类型")
    topic: Topic = Field(Topic.GENERAL, description="适用品类")
    title: str = Field(..., description="标题")
    substance: Optional[str] = Field(None, description="主要物质名")
    substance_synonyms: list[str] = Field(
        default_factory=list,
        description="物质同义词",
    )
    cas_number: Optional[str] = Field(None, description="CAS 登记号")
    status: str = Field("", description="监管状态")
    decision_date: Optional[date] = Field(None, description="决定/发布日期")
    summary: str = Field("", description="结论摘要")
    details: dict[str, Any] = Field(
        default_factory=dict,
        description="来源侧原始结构化细节",
    )
    source_url: str = Field(..., description="原文链接")
    retrieval_method: RetrievalMethod = Field(..., description="采集方式")
    retrieved_at: datetime = Field(..., description="采集时间（UTC）")
    source_version: Optional[str] = Field(None, description="来源版本号")
    license_note: Optional[str] = Field(None, description="许可/引用备注")
    content_hash: str = Field(..., description="实质内容 SHA-256")

    @classmethod
    def from_record(cls, record: RegulatoryRecord) -> "InternationalRecordOut":
        """Build the API shape from the domain record (flattening provenance)."""

        payload = record.to_dict()
        provenance = payload.pop("provenance")
        return cls(
            **payload,
            retrieval_method=provenance["method"],
            retrieved_at=provenance["retrieved_at"],
            source_version=provenance["source_version"],
            license_note=provenance["license_note"],
        )


class ListResponse(BaseModel):
    """Paginated record list payload."""

    items: list[InternationalRecordOut] = Field(default_factory=list, description="当前页记录")
    total: int = Field(0, ge=0, description="匹配总数")
    limit: int = Field(20, ge=1, le=100, description="每页条数")
    offset: int = Field(0, ge=0, description="偏移量")


class StatsResponse(BaseModel):
    """Aggregate statistics payload."""

    total: int = Field(0, ge=0, description="记录总数")
    by_source: dict[str, int] = Field(default_factory=dict, description="按来源统计")
    by_topic: dict[str, int] = Field(default_factory=dict, description="按适用品类统计")
    last_sync: Optional[datetime] = Field(None, description="最近一次同步时间")


class SyncReportOut(BaseModel):
    """Outcome of one sync run."""

    started_at: datetime = Field(..., description="开始时间（UTC）")
    finished_at: datetime = Field(..., description="结束时间（UTC）")
    duration_seconds: float = Field(0.0, ge=0, description="耗时（秒）")
    per_source: dict[str, int] = Field(default_factory=dict, description="各来源写入条数")
    errors: dict[str, str] = Field(default_factory=dict, description="各来源错误")
    total_written: int = Field(0, ge=0, description="本次写入总条数")

    @classmethod
    def from_report(cls, report: SyncReport) -> "SyncReportOut":
        return cls(
            started_at=report.started_at,
            finished_at=report.finished_at,
            duration_seconds=report.duration_seconds,
            per_source=dict(report.per_source),
            errors=dict(report.errors),
            total_written=sum(int(value) for value in report.per_source.values()),
        )


__all__ = [
    "InternationalRecordOut",
    "ListResponse",
    "SourceStatusItem",
    "StatsResponse",
    "SyncReportOut",
]
