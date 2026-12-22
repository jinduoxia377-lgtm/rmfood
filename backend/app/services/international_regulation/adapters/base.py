"""Shared adapter infrastructure for international regulatory sources.

Adapters try their live source first and fall back to a bundled, cited snapshot
when the live source is unreachable or yields no parseable records.  They never
synthesize regulatory records.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import re
import time
import unicodedata
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any, Mapping, Sequence

import httpx

from ..domain import (
    Provenance,
    RecordType,
    RegulatoryRecord,
    RetrievalMethod,
    SourceId,
    Topic,
)
from ..ports import SourceHealth

logger = logging.getLogger(__name__)

_DEFAULT_RECORD_TYPES: dict[SourceId, RecordType] = {
    SourceId.FDA_GRAS: RecordType.GRAS_NOTICE,
    SourceId.US_FDA: RecordType.REGULATION_INSTRUMENT,
    SourceId.EFSA: RecordType.EFSA_OPINION,
    SourceId.JFSA: RecordType.JFSA_RISK_ASSESSMENT,
    SourceId.EU: RecordType.REGULATION_INSTRUMENT,
    SourceId.CODEX: RecordType.REGULATION_INSTRUMENT,
    SourceId.JP_MHLW: RecordType.REGULATION_INSTRUMENT,
}


def slugify(value: str) -> str:
    """Return a stable ASCII slug suitable for an external identifier."""

    normalized = unicodedata.normalize("NFKD", value or "")
    ascii_text = normalized.encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-z0-9]+", "-", ascii_text.lower()).strip("-")
    return slug or "record"


#: Upper bound for the slug part of a generated JFSA id.  ``FSCJ-`` (5) plus
#: the slug plus a ``-YYYY-MM-DD`` suffix (11) stays far below the column limit.
_MAX_JFSA_SLUG_LENGTH = 200


def jfsa_external_id(substance: str, publication_date: date | None = None) -> str:
    """Build a JFSA external id from a substance name.

    The slug is capped so a very long substance name (common in the live JFSA
    table) can never overflow the bounded ``external_id`` column.  Collisions
    introduced by the cap are resolved by the caller's suffix loop.
    """

    slug = slugify(substance)
    if len(slug) > _MAX_JFSA_SLUG_LENGTH:
        slug = slug[:_MAX_JFSA_SLUG_LENGTH].rstrip("-")
    base = f"FSCJ-{slug}"
    if publication_date is not None:
        # The same substance can have more than one assessment over time.
        return f"{base}-{publication_date.isoformat()}"
    return base


def _parse_datetime(value: Any) -> datetime | None:
    if isinstance(value, datetime):
        parsed = value
    elif isinstance(value, str) and value.strip():
        try:
            parsed = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
        except ValueError:
            return None
    else:
        return None
    if parsed.tzinfo is None or parsed.utcoffset() is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed


def _parse_date(value: Any) -> date | None:
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        return date.fromisoformat(value.strip())
    except ValueError:
        return None


def _as_text(value: Any) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def _as_synonyms(value: Any) -> tuple[str, ...]:
    if value is None:
        return ()
    if isinstance(value, str):
        return (value,)
    if isinstance(value, Sequence):
        return tuple(str(item).strip() for item in value if str(item).strip())
    return ()


def _first_text(mapping: Mapping[str, Any], keys: Sequence[str]) -> str | None:
    for key in keys:
        value = _as_text(mapping.get(key))
        if value:
            return value
    return None


class SeedLoader:
    """Load bundled snapshot records from ``international_regulation/seed``.

    The JSON file format is::

        {
          "retrieved_at": "2026-12-22T00:00:00+08:00",
          "source_url": "https://...",
          "license_note": "...",
          "records": [...]
        }

    Missing or malformed files return an empty list.  An empty snapshot is a
    valid and honest state; it must not be filled with invented records.
    """

    def __init__(self, seed_dir: str | Path | None = None) -> None:
        self.seed_dir = (
            Path(seed_dir)
            if seed_dir is not None
            else Path(__file__).resolve().parent.parent / "seed"
        )

    def load(self, source: SourceId) -> list[RegulatoryRecord]:
        try:
            source_id = source if isinstance(source, SourceId) else SourceId(str(source))
        except ValueError:
            return []

        path = self.seed_dir / f"{source_id.value}.json"
        if not path.is_file():
            return []

        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            logger.warning("Could not read seed snapshot %s: %s", path, exc)
            return []

        if not isinstance(payload, dict):
            logger.warning("Seed snapshot %s is not a JSON object", path)
            return []

        retrieved_at = _parse_datetime(payload.get("retrieved_at"))
        if retrieved_at is None:
            logger.warning("Seed snapshot %s has no valid retrieved_at", path)
            return []

        file_source_url = _as_text(payload.get("source_url")) or ""
        file_license = _as_text(payload.get("license_note")) or ""
        raw_records = payload.get("records")
        if not isinstance(raw_records, list):
            return []

        records: list[RegulatoryRecord] = []
        for raw in raw_records:
            if not isinstance(raw, dict):
                logger.warning("Skipping non-object seed record in %s", path)
                continue
            try:
                record = self._build_record(
                    source_id,
                    raw,
                    retrieved_at=retrieved_at,
                    file_source_url=file_source_url,
                    file_license=file_license,
                )
                record.validate()
            except (TypeError, ValueError) as exc:
                logger.warning("Skipping invalid seed record in %s: %s", path, exc)
                continue
            records.append(record)
        return records

    @staticmethod
    def _build_record(
        source: SourceId,
        raw: Mapping[str, Any],
        *,
        retrieved_at: datetime,
        file_source_url: str,
        file_license: str,
    ) -> RegulatoryRecord:
        external_id = _as_text(raw.get("external_id"))
        title = _as_text(raw.get("title")) or _as_text(raw.get("substance"))
        if not external_id:
            raise ValueError("external_id is required")
        if not title:
            raise ValueError("title is required")

        raw_record_type = raw.get("record_type")
        if raw_record_type is None:
            record_type = _DEFAULT_RECORD_TYPES[source]
        else:
            record_type = RecordType(str(raw_record_type))

        raw_topic = raw.get("topic")
        topic = Topic.GENERAL if raw_topic is None else Topic(str(raw_topic))

        raw_method = raw.get("retrieval_method")
        method = (
            RetrievalMethod.BUNDLED_SNAPSHOT
            if raw_method is None
            else RetrievalMethod(str(raw_method))
        )

        source_url = _as_text(raw.get("source_url")) or file_source_url
        if not source_url:
            raise ValueError("source_url is required")

        license_note = _as_text(raw.get("license_note")) or file_license
        provenance = Provenance(
            method=method,
            retrieved_at=retrieved_at,
            source_url=source_url,
            source_version=_as_text(raw.get("source_version")),
            license_note=license_note,
        )

        details = raw.get("details")
        return RegulatoryRecord(
            source=source,
            external_id=external_id,
            record_type=record_type,
            title=title,
            substance=_as_text(raw.get("substance")),
            substance_synonyms=_as_synonyms(raw.get("substance_synonyms")),
            cas_number=_as_text(raw.get("cas_number")),
            status=_as_text(raw.get("status")) or "",
            decision_date=_parse_date(raw.get("decision_date")),
            summary=_as_text(raw.get("summary")) or "",
            details=dict(details) if isinstance(details, dict) else {},
            source_url=source_url,
            provenance=provenance,
            topic=topic,
        )


class BaseHttpAdapter:
    """Base class for live-HTTP adapters with snapshot fallback."""

    source: SourceId
    env_var: str
    default_url: str
    license_note: str = ""
    _max_attempts = 3  # initial request + 2 retries
    _backoff_seconds = 0.5
    _health_timeout_seconds = 5.0

    def __init__(
        self,
        *,
        live_url: str | None = None,
        seed_loader: SeedLoader | None = None,
    ) -> None:
        self._live_url = live_url or os.environ.get(self.env_var) or self.default_url
        self._seed_loader = seed_loader or SeedLoader()

    @property
    def live_url(self) -> str:
        return self._live_url

    async def _get_text(self, url: str) -> str:
        """GET ``url`` and return decoded text, retrying transient failures."""

        last_error: Exception | None = None
        for attempt in range(self._max_attempts):
            try:
                return await self._get_text_once(url, timeout=15.0)
            except Exception as exc:  # noqa: BLE001 - retried, then surfaced
                last_error = exc
                if attempt < self._max_attempts - 1:
                    await asyncio.sleep(self._backoff_seconds)
        raise RuntimeError(f"GET {url} failed after {self._max_attempts} attempts") from last_error

    async def _get_text_once(self, url: str, *, timeout: float) -> str:
        """GET ``url`` once with the given timeout (no retry)."""

        async with httpx.AsyncClient(
            timeout=timeout,
            follow_redirects=True,
        ) as client:
            response = await client.get(url)
            response.raise_for_status()
            return response.text

    async def fetch(
        self,
        *,
        query: str | None = None,
        limit: int | None = None,
    ) -> list[RegulatoryRecord]:
        raise NotImplementedError

    async def health_check(self) -> SourceHealth:
        """Check the live source.  This method must never raise."""

        started = time.perf_counter()
        try:
            # One attempt with a short timeout: a blocked or slow source must not
            # stall /sources for the length of the full fetch retry budget.
            await self._get_text_once(
                self.live_url,
                timeout=self._health_timeout_seconds,
            )
            latency_ms = (time.perf_counter() - started) * 1000.0
            return SourceHealth(
                source=self.source,
                ok=True,
                latency_ms=round(latency_ms, 3),
                checked_at=datetime.now(timezone.utc),
                error=None,
            )
        except Exception as exc:  # noqa: BLE001 - health checks must not raise
            latency_ms = (time.perf_counter() - started) * 1000.0
            return SourceHealth(
                source=self.source,
                ok=False,
                latency_ms=round(latency_ms, 3),
                checked_at=datetime.now(timezone.utc),
                error=f"{type(exc).__name__}: {exc}",
            )

    def _load_snapshot(self) -> list[RegulatoryRecord]:
        try:
            return self._seed_loader.load(self.source)
        except Exception as exc:  # noqa: BLE001 - a snapshot failure means empty
            logger.warning("Snapshot load failed for %s: %s", self.source.value, exc)
            return []

    @staticmethod
    def _limit(
        records: list[RegulatoryRecord],
        limit: int | None,
    ) -> list[RegulatoryRecord]:
        if limit is None:
            return records
        return records[: max(0, int(limit))]

    def _live_provenance(self, source_url: str | None = None) -> Provenance:
        return Provenance(
            method=RetrievalMethod.LIVE,
            retrieved_at=datetime.now(timezone.utc),
            source_url=source_url or self.live_url,
            source_version=None,
            license_note=self.license_note,
        )


class BundledSnapshotAdapter(BaseHttpAdapter):
    """A source that only ships a curated, cited snapshot (no live probe).

    Used for regulation-instrument sources (EU / Codex / Japan MHLW) whose
    authoritative texts are cited by URL but are not scraped at request time.
    """

    def __init__(
        self,
        source: SourceId,
        *,
        seed_loader: SeedLoader | None = None,
        license_note: str = "",
    ) -> None:
        self.source = source
        self.env_var = f"{source.value.upper()}_URL"
        self.default_url = ""
        self.license_note = license_note
        super().__init__(seed_loader=seed_loader)

    async def fetch(
        self,
        *,
        query: str | None = None,
        limit: int | None = None,
    ) -> list[RegulatoryRecord]:
        records = self._load_snapshot()
        needle = (query or "").strip().casefold()
        if needle:
            records = [
                record
                for record in records
                if needle
                in " ".join(
                    filter(
                        None,
                        (
                            record.title,
                            record.summary,
                            record.substance or "",
                            record.external_id,
                        ),
                    )
                ).casefold()
            ]
        return self._limit(records, limit)

    async def health_check(self) -> SourceHealth:
        return SourceHealth(
            source=self.source,
            ok=True,
            latency_ms=0.0,
            checked_at=datetime.now(timezone.utc),
            error=None,
            note="bundled_snapshot_only",
        )


__all__ = [
    "BaseHttpAdapter",
    "BundledSnapshotAdapter",
    "SeedLoader",
    "jfsa_external_id",
    "slugify",
]
