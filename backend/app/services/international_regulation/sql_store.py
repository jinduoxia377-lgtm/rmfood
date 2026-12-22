"""PostgreSQL-backed implementation of the read-only ``RecordStore`` port.

This store only persists international regulatory reference records.  It is
never consulted by formula compliance determination, and it never writes to
formula or compliance tables.
"""

from __future__ import annotations

import logging
from datetime import date, datetime, timezone
from typing import Any, Sequence

from sqlalchemy import Text, cast, func, or_, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.international_regulation import InternationalRegulatoryRecord
from app.models.utils import now_utc_mapped

from .domain import (
    Provenance,
    RecordType,
    RegulatoryRecord,
    RetrievalMethod,
    SourceId,
    Topic,
)

logger = logging.getLogger(__name__)

#: Columns refreshed when a ``(source, external_id)`` pair already exists.
#: Identity columns and ``created_at`` are deliberately preserved.
_MUTABLE_COLUMNS = (
    "record_type",
    "topic",
    "title",
    "substance",
    "substance_synonyms",
    "cas_number",
    "status",
    "decision_date",
    "summary",
    "details",
    "source_url",
    "retrieval_method",
    "retrieved_at",
    "source_version",
    "license_note",
    "content_hash",
    "updated_at",
)

#: Fallback record type when the stored value is not part of ``RecordType``.
_DEFAULT_RECORD_TYPE_BY_SOURCE: dict[SourceId, RecordType] = {
    SourceId.FDA_GRAS: RecordType.GRAS_NOTICE,
    SourceId.US_FDA: RecordType.REGULATION_INSTRUMENT,
    SourceId.EFSA: RecordType.EFSA_OPINION,
    SourceId.JFSA: RecordType.JFSA_RISK_ASSESSMENT,
    SourceId.EU: RecordType.REGULATION_INSTRUMENT,
    SourceId.CODEX: RecordType.REGULATION_INSTRUMENT,
    SourceId.JP_MHLW: RecordType.REGULATION_INSTRUMENT,
}


def _escape_like(term: str) -> str:
    """Escape LIKE wildcards so user input is matched literally."""

    return (
        term.replace("\\", "\\\\")
        .replace("%", "\\%")
        .replace("_", "\\_")
    )


def _as_aware_utc(value: datetime) -> datetime:
    """Return ``value`` as timezone-aware UTC (assume UTC when naive)."""

    if value.tzinfo is None or value.utcoffset() is None:
        return value.replace(tzinfo=timezone.utc)
    return value


class SqlRecordStore:
    """``RecordStore`` implementation backed by ``international_regulatory_records``.

    The store is deliberately stateless apart from the session it is handed, so
    a fresh instance per request is cheap.
    """

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    # ── writes ────────────────────────────────────────────────────────────

    async def upsert_many(self, records: Sequence[RegulatoryRecord]) -> int:
        """Insert or update records keyed by ``(source, external_id)``.

        Repeated calls with the same records are idempotent: PostgreSQL
        ``ON CONFLICT ... DO UPDATE`` refreshes the mutable columns and leaves
        ``id`` / ``created_at`` untouched.
        """

        if not records:
            return 0

        # A single INSERT ... ON CONFLICT cannot touch the same row twice, so
        # collapse duplicate keys within the batch (last write wins).
        deduped: dict[tuple[str, str], RegulatoryRecord] = {}
        for record in records:
            deduped[(record.source.value, record.external_id)] = record

        now = now_utc_mapped()
        values = [self._to_model_values(record, now) for record in deduped.values()]

        statement = pg_insert(InternationalRegulatoryRecord).values(values)
        statement = statement.on_conflict_do_update(
            index_elements=[
                InternationalRegulatoryRecord.source,
                InternationalRegulatoryRecord.external_id,
            ],
            set_={
                column: getattr(statement.excluded, column)
                for column in _MUTABLE_COLUMNS
            },
        )
        await self._session.execute(statement)
        # ``get_db`` only commits when the ORM identity map has pending objects;
        # a Core INSERT is invisible to that check, so commit explicitly.
        await self._session.commit()
        return len(values)

    # ── reads ─────────────────────────────────────────────────────────────

    async def list_records(
        self,
        *,
        source: SourceId | None = None,
        topic: Topic | None = None,
        query: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[RegulatoryRecord], int]:
        """Return one page of records plus the total matching the filter."""

        conditions: list[Any] = []

        source_id = self._coerce_source(source)
        if source is not None and source_id is None:
            return [], 0
        if source_id is not None:
            conditions.append(InternationalRegulatoryRecord.source == source_id.value)

        topic_id = self._coerce_topic(topic)
        if topic is not None and topic_id is None:
            return [], 0
        if topic_id is not None:
            conditions.append(InternationalRegulatoryRecord.topic == topic_id.value)

        needle = (query or "").strip()
        if needle:
            pattern = f"%{_escape_like(needle)}%"
            # Keep this field set in sync with InMemoryRecordStore._matches so
            # tests and production search the same columns.
            conditions.append(
                or_(
                    InternationalRegulatoryRecord.title.ilike(pattern, escape="\\"),
                    InternationalRegulatoryRecord.substance.ilike(pattern, escape="\\"),
                    InternationalRegulatoryRecord.external_id.ilike(pattern, escape="\\"),
                    InternationalRegulatoryRecord.summary.ilike(pattern, escape="\\"),
                    InternationalRegulatoryRecord.cas_number.ilike(pattern, escape="\\"),
                    InternationalRegulatoryRecord.status.ilike(pattern, escape="\\"),
                    cast(InternationalRegulatoryRecord.substance_synonyms, Text).ilike(
                        pattern, escape="\\"
                    ),
                )
            )

        count_statement = (
            select(func.count())
            .select_from(InternationalRegulatoryRecord)
            .where(*conditions)
        )
        total = int((await self._session.execute(count_statement)).scalar() or 0)

        page_statement = (
            select(InternationalRegulatoryRecord)
            .where(*conditions)
            .order_by(
                InternationalRegulatoryRecord.decision_date.desc().nulls_last(),
                InternationalRegulatoryRecord.id.desc(),
            )
            .limit(max(0, int(limit)))
            .offset(max(0, int(offset)))
        )
        rows = (await self._session.execute(page_statement)).scalars().all()
        return [self._to_domain(row) for row in rows], total

    async def get_record(
        self,
        source: SourceId,
        external_id: str,
    ) -> RegulatoryRecord | None:
        """Return one record by source and external identifier."""

        source_id = self._coerce_source(source)
        if source_id is None:
            return None
        statement = select(InternationalRegulatoryRecord).where(
            InternationalRegulatoryRecord.source == source_id.value,
            InternationalRegulatoryRecord.external_id == external_id,
        )
        row = (await self._session.execute(statement)).scalar_one_or_none()
        return self._to_domain(row) if row is not None else None

    async def stats(self) -> dict[str, Any]:
        """Return aggregate store statistics."""

        total = int(
            (
                await self._session.execute(
                    select(func.count()).select_from(InternationalRegulatoryRecord)
                )
            ).scalar()
            or 0
        )
        by_source_rows = (
            await self._session.execute(
                select(
                    InternationalRegulatoryRecord.source,
                    func.count(),
                ).group_by(InternationalRegulatoryRecord.source)
            )
        ).all()
        by_source = {str(source): int(count) for source, count in by_source_rows}
        by_topic_rows = (
            await self._session.execute(
                select(
                    InternationalRegulatoryRecord.topic,
                    func.count(),
                ).group_by(InternationalRegulatoryRecord.topic)
            )
        ).all()
        by_topic = {str(topic): int(count) for topic, count in by_topic_rows}
        last_sync = (
            await self._session.execute(
                select(func.max(InternationalRegulatoryRecord.updated_at))
            )
        ).scalar()
        return {
            "total": total,
            "by_source": by_source,
            "by_topic": by_topic,
            "last_sync": last_sync,
        }

    # ── mapping helpers ───────────────────────────────────────────────────

    @staticmethod
    def _coerce_source(source: SourceId | str | None) -> SourceId | None:
        if source is None:
            return None
        if isinstance(source, SourceId):
            return source
        try:
            return SourceId(str(source))
        except ValueError:
            return None

    @staticmethod
    def _coerce_topic(topic: Topic | str | None) -> Topic | None:
        if topic is None:
            return None
        if isinstance(topic, Topic):
            return topic
        try:
            return Topic(str(topic))
        except ValueError:
            return None

    @staticmethod
    def _to_model_values(record: RegulatoryRecord, now: datetime) -> dict[str, Any]:
        # ``to_dict`` sanitizes enums/dates nested inside JSON payloads, so the
        # values handed to asyncpg are always JSON-serializable.
        payload = record.to_dict()
        return {
            "source": record.source.value,
            "external_id": record.external_id,
            "record_type": record.record_type.value,
            "topic": record.topic.value,
            "title": record.title,
            "substance": record.substance,
            "substance_synonyms": payload["substance_synonyms"],
            "cas_number": record.cas_number,
            "status": record.status,
            "decision_date": record.decision_date,
            "summary": record.summary,
            "details": payload["details"],
            "source_url": record.source_url,
            "retrieval_method": record.provenance.method.value,
            "retrieved_at": record.provenance.retrieved_at,
            "source_version": record.provenance.source_version,
            "license_note": record.provenance.license_note or None,
            "content_hash": payload["content_hash"],
            "created_at": now,
            "updated_at": now,
        }

    @classmethod
    def _to_domain(cls, row: Any) -> RegulatoryRecord:
        source = cls._coerce_source(row.source) or SourceId(str(row.source))

        try:
            record_type = RecordType(str(row.record_type))
        except ValueError:
            record_type = _DEFAULT_RECORD_TYPE_BY_SOURCE[source]
            logger.warning(
                "Unknown record_type %r for %s/%s; falling back to %s",
                row.record_type,
                source.value,
                row.external_id,
                record_type.value,
            )

        try:
            method = RetrievalMethod(str(row.retrieval_method))
        except ValueError:
            method = RetrievalMethod.BUNDLED_SNAPSHOT
            logger.warning(
                "Unknown retrieval_method %r for %s/%s; assuming bundled_snapshot",
                row.retrieval_method,
                source.value,
                row.external_id,
            )

        raw_topic = getattr(row, "topic", None)
        try:
            topic = Topic(str(raw_topic)) if raw_topic is not None else Topic.GENERAL
        except ValueError:
            topic = Topic.GENERAL
            logger.warning(
                "Unknown topic %r for %s/%s; assuming general",
                raw_topic,
                source.value,
                row.external_id,
            )

        raw_decision_date = row.decision_date
        if isinstance(raw_decision_date, datetime):
            decision_date: date | None = raw_decision_date.date()
        else:
            decision_date = raw_decision_date

        raw_details = row.details
        details = dict(raw_details) if isinstance(raw_details, dict) else {}

        synonyms = row.substance_synonyms or ()
        if isinstance(synonyms, str):
            synonyms = (synonyms,)

        return RegulatoryRecord(
            source=source,
            external_id=row.external_id,
            record_type=record_type,
            title=row.title,
            substance=row.substance,
            substance_synonyms=tuple(str(item) for item in synonyms if str(item).strip()),
            cas_number=row.cas_number,
            status=row.status,
            decision_date=decision_date,
            summary=row.summary,
            details=details,
            source_url=row.source_url,
            provenance=Provenance(
                method=method,
                retrieved_at=_as_aware_utc(row.retrieved_at),
                source_url=row.source_url,
                source_version=row.source_version,
                license_note=row.license_note or "",
            ),
            topic=topic,
        )


__all__ = ["SqlRecordStore"]
