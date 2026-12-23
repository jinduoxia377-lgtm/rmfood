"""食源活性多肽国际法规参考域 —— Pydantic 响应模型。"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Optional

from pydantic import BaseModel, Field


class EntryOut(BaseModel):
    """一条物质 × 辖区 × 路径 的法规状态。"""

    substance_code: str
    jurisdiction: str
    route: str
    status: str
    legal_basis: str
    official_url: str
    evidence_quote: str
    evidence_summary: str
    details: dict[str, Any] = Field(default_factory=dict)
    retrieval_method: str
    retrieved_at: datetime
    source_version: str
    license_note: str
    content_hash: str


class SubstanceOut(BaseModel):
    """物质及其全部法规状态。"""

    code: str
    name_zh: str
    name_en: str
    category: str
    synonyms: list[str] = Field(default_factory=list)
    source_protein: Optional[str] = None
    typical_mw: Optional[str] = None
    notes: Optional[str] = None
    entries: list[EntryOut] = Field(default_factory=list)


class ListResponse(BaseModel):
    items: list[SubstanceOut]
    total: int
    limit: int
    offset: int


class StatsResponse(BaseModel):
    total: int
    by_category: dict[str, int]
    by_jurisdiction: dict[str, int]
    by_route: dict[str, int]
    last_sync: Optional[datetime] = None


class SyncReportOut(BaseModel):
    substances: int
    entries: int
    source_version: str
    finished_at: datetime
