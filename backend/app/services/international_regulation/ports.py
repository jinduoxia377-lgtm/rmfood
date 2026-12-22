"""Ports for the read-only international regulation reference module."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Any, Protocol, Sequence

from .domain import RegulatoryRecord, SourceId, Topic


@dataclass(frozen=True)
class SourceHealth:
    """The result of checking one source's live availability."""

    source: SourceId
    ok: bool
    latency_ms: float | None
    checked_at: datetime
    error: str | None
    #: ``bundled_snapshot_only`` 表示该来源只提供内置快照、不做实时探测。
    note: str | None = None


class RecordStore(Protocol):
    """Read/write port for the reference record store.

    The module only ever stores and reads reference records.  No method here
    may be used to alter formula compliance data.
    """

    async def upsert_many(self, records: Sequence[RegulatoryRecord]) -> int:
        """Insert or replace records, returning the number written."""

        ...

    async def list_records(
        self,
        *,
        source: SourceId | None = None,
        topic: Topic | None = None,
        query: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[RegulatoryRecord], int]:
        """Return a page of records plus the total number matching the filter."""

        ...

    async def get_record(
        self,
        source: SourceId,
        external_id: str,
    ) -> RegulatoryRecord | None:
        """Return one record by source and external identifier."""

        ...

    async def stats(self) -> dict[str, Any]:
        """Return aggregate store statistics."""

        ...


class RegulatorySourcePort(Protocol):
    """An upstream regulatory source adapter."""

    source: SourceId

    async def fetch(
        self,
        *,
        query: str | None = None,
        limit: int | None = None,
    ) -> list[RegulatoryRecord]:
        """Fetch records, falling back to a bundled snapshot when necessary."""

        ...

    async def health_check(self) -> SourceHealth:
        """Check live availability without raising."""

        ...


__all__ = ["RecordStore", "RegulatorySourcePort", "SourceHealth"]
