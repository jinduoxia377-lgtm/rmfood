"""Application service for the read-only international regulation reference.

Nothing in this module writes to, or is consulted by, formula compliance
determination.  It is a standalone reference catalogue.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Iterable, Sequence

from .domain import RegulatoryRecord, SourceId, Topic
from .ports import RecordStore, RegulatorySourcePort, SourceHealth

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class SyncReport:
    """Outcome of one sync attempt."""

    started_at: datetime
    finished_at: datetime
    per_source: dict[str, int]
    errors: dict[str, str]

    @property
    def duration_seconds(self) -> float:
        return max(0.0, (self.finished_at - self.started_at).total_seconds())


class InMemoryRecordStore(RecordStore):
    """A process-local record store suitable for tests and small deployments."""

    def __init__(self) -> None:
        self._records: dict[tuple[SourceId, str], RegulatoryRecord] = {}
        self._last_sync: datetime | None = None

    async def upsert_many(self, records: Sequence[RegulatoryRecord]) -> int:
        count = 0
        for record in records:
            self._records[(record.source, record.external_id)] = record
            count += 1
        return count

    async def list_records(
        self,
        *,
        source: SourceId | None = None,
        topic: Topic | None = None,
        query: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[RegulatoryRecord], int]:
        source_id: SourceId | None
        if source is None:
            source_id = None
        else:
            try:
                source_id = source if isinstance(source, SourceId) else SourceId(source)
            except ValueError:
                return [], 0

        topic_id: Topic | None
        if topic is None:
            topic_id = None
        else:
            try:
                topic_id = topic if isinstance(topic, Topic) else Topic(topic)
            except ValueError:
                return [], 0

        needle = (query or "").strip().casefold()
        matched: list[RegulatoryRecord] = []
        for record in self._records.values():
            if source_id is not None and record.source != source_id:
                continue
            if topic_id is not None and record.topic != topic_id:
                continue
            if needle and not self._matches(record, needle):
                continue
            matched.append(record)

        # 与 SqlRecordStore 的 ORDER BY 保持一致：决定日期倒序、空值在后，
        # 再按 (source, external_id) 稳定排序，保证分页顺序可复现。
        matched.sort(
            key=lambda record: (
                record.decision_date is None,
                -record.decision_date.toordinal() if record.decision_date else 0,
                record.source.value,
                record.external_id,
            )
        )
        total = len(matched)
        start = max(0, int(offset))
        if limit is None:
            page = matched[start:]
        else:
            page = matched[start : start + max(0, int(limit))]
        return page, total

    async def get_record(
        self,
        source: SourceId,
        external_id: str,
    ) -> RegulatoryRecord | None:
        try:
            source_id = source if isinstance(source, SourceId) else SourceId(source)
        except ValueError:
            return None
        return self._records.get((source_id, external_id))

    async def stats(self) -> dict[str, Any]:
        by_source: dict[str, int] = {}
        by_topic: dict[str, int] = {}
        for record in self._records.values():
            source_key = record.source.value
            by_source[source_key] = by_source.get(source_key, 0) + 1
            topic_key = record.topic.value
            by_topic[topic_key] = by_topic.get(topic_key, 0) + 1
        return {
            "total": len(self._records),
            "by_source": by_source,
            "by_topic": by_topic,
            "last_sync": (
                self._last_sync.isoformat() if self._last_sync is not None else None
            ),
        }

    def mark_synced(self, when: datetime | None = None) -> None:
        """Record the timestamp of the latest sync attempt."""

        self._last_sync = when or datetime.now(timezone.utc)

    @staticmethod
    def _matches(record: RegulatoryRecord, needle: str) -> bool:
        fields: Iterable[str | None] = (
            record.external_id,
            record.title,
            record.substance,
            record.cas_number,
            record.status,
            record.summary,
            *record.substance_synonyms,
        )
        return any(needle in value.casefold() for value in fields if value)


class InternationalRegulationService:
    """Read-only catalogue service with per-source failure isolation."""

    def __init__(
        self,
        store: RecordStore,
        adapters: Sequence[RegulatorySourcePort],
    ) -> None:
        self._store = store
        self._adapters: dict[SourceId, RegulatorySourcePort] = {
            adapter.source: adapter for adapter in adapters
        }
        self._last_sync: datetime | None = None

    async def sync(self, sources: list[SourceId] | None = None) -> SyncReport:
        """Fetch and store records, isolating failures to individual sources."""

        started_at = datetime.now(timezone.utc)
        selected: list[SourceId] = []
        per_source: dict[str, int] = {}
        errors: dict[str, str] = {}

        if sources is None:
            selected = list(self._adapters)
        else:
            for raw_source in sources:
                try:
                    selected.append(
                        raw_source
                        if isinstance(raw_source, SourceId)
                        else SourceId(str(raw_source))
                    )
                except (TypeError, ValueError):
                    key = str(raw_source)
                    per_source[key] = 0
                    errors[key] = "Unknown source identifier"

        for source in selected:
            adapter = self._adapters.get(source)
            if adapter is None:
                per_source[source.value] = 0
                errors[source.value] = "No adapter registered for this source"
                continue

            try:
                fetched = await adapter.fetch()
                records = list(fetched or [])
                valid: list[RegulatoryRecord] = []
                validation_errors: list[str] = []
                for record in records:
                    try:
                        record.validate()
                    except ValueError as exc:
                        validation_errors.append(str(exc))
                    else:
                        valid.append(record)

                if validation_errors:
                    errors[source.value] = "; ".join(validation_errors[:5])

                count = await self._store.upsert_many(valid)
                per_source[source.value] = int(count)
            except Exception as exc:  # noqa: BLE001 - one source must not abort all
                logger.warning("Sync failed for %s: %s", source.value, exc)
                per_source[source.value] = 0
                errors[source.value] = f"{type(exc).__name__}: {exc}"

        finished_at = datetime.now(timezone.utc)
        self._last_sync = finished_at
        mark_synced = getattr(self._store, "mark_synced", None)
        if callable(mark_synced):
            mark_synced(finished_at)

        return SyncReport(
            started_at=started_at,
            finished_at=finished_at,
            per_source=per_source,
            errors=errors,
        )

    async def list_records(
        self,
        *,
        source: SourceId | None = None,
        topic: Topic | None = None,
        query: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[RegulatoryRecord], int]:
        return await self._store.list_records(
            source=source,
            topic=topic,
            query=query,
            limit=limit,
            offset=offset,
        )

    async def get_record(
        self,
        source: SourceId,
        external_id: str,
    ) -> RegulatoryRecord | None:
        return await self._store.get_record(source, external_id)

    async def stats(self) -> dict[str, Any]:
        base = await self._store.stats()
        by_source_raw = base.get("by_source") or {}
        by_source = {
            (key.value if isinstance(key, SourceId) else str(key)): int(value)
            for key, value in by_source_raw.items()
        }
        by_topic_raw = base.get("by_topic") or {}
        by_topic = {
            (key.value if isinstance(key, Topic) else str(key)): int(value)
            for key, value in by_topic_raw.items()
        }
        last_sync = self._last_sync
        if last_sync is None and base.get("last_sync"):
            last_sync_value = base["last_sync"]
            if isinstance(last_sync_value, datetime):
                last_sync = last_sync_value
            elif isinstance(last_sync_value, str):
                try:
                    last_sync = datetime.fromisoformat(
                        last_sync_value.replace("Z", "+00:00")
                    )
                except ValueError:
                    last_sync = None
        return {
            "total": int(base.get("total", 0)),
            "by_source": by_source,
            "by_topic": by_topic,
            "last_sync": last_sync.isoformat() if last_sync is not None else None,
        }

    async def source_status(self) -> list[dict[str, Any]]:
        stats = await self._store.stats()
        by_source = stats.get("by_source") or {}

        statuses: list[dict[str, Any]] = []
        for adapter in self._adapters.values():
            try:
                health = await adapter.health_check()
            except Exception as exc:  # noqa: BLE001 - status must always be returned
                health = SourceHealth(
                    source=adapter.source,
                    ok=False,
                    latency_ms=None,
                    checked_at=datetime.now(timezone.utc),
                    error=f"{type(exc).__name__}: {exc}",
                )

            record_count = by_source.get(
                adapter.source.value,
                by_source.get(adapter.source, 0),
            )
            statuses.append(
                {
                    "source": adapter.source.value,
                    "ok": bool(health.ok),
                    "latency_ms": health.latency_ms,
                    "error": health.error,
                    "note": health.note,
                    "record_count": int(record_count),
                    "checked_at": health.checked_at.isoformat(),
                }
            )
        return statuses


__all__ = [
    "InMemoryRecordStore",
    "InternationalRegulationService",
    "SyncReport",
]
