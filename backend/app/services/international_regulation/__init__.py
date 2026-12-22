"""Read-only international regulatory reference module.

This module is intentionally isolated from formula compliance determination.
It provides cited reference records from FDA GRAS, EFSA and JFSA sources and
must never be imported by compliance code or used as a compliance input.
"""

from __future__ import annotations

from .domain import (
    Provenance,
    RecordType,
    RegulatoryRecord,
    RetrievalMethod,
    SourceId,
)
from .ports import RecordStore, RegulatorySourcePort, SourceHealth
from .service import (
    InMemoryRecordStore,
    InternationalRegulationService,
    SyncReport,
)

__all__ = [
    "InMemoryRecordStore",
    "InternationalRegulationService",
    "Provenance",
    "RecordStore",
    "RecordType",
    "RegulatoryRecord",
    "RegulatorySourcePort",
    "RetrievalMethod",
    "SourceHealth",
    "SourceId",
    "SyncReport",
]
