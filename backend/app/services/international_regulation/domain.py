"""Domain objects for the read-only international regulation reference module.

This module is deliberately self-contained: it must never import formula or
compliance code.  Records here are reference material only and must not be
used to determine formula compliance.
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from datetime import date, datetime
from enum import Enum
from typing import Any


class SourceId(str, Enum):
    """Identifiers of the supported international regulatory sources."""

    FDA_GRAS = "fda_gras"
    US_FDA = "us_fda"
    EFSA = "efsa"
    JFSA = "jfsa"
    EU = "eu"
    CODEX = "codex"
    JP_MHLW = "jp_mhlw"


class RetrievalMethod(str, Enum):
    """How a record was obtained."""

    LIVE = "live"
    BUNDLED_SNAPSHOT = "bundled_snapshot"
    #: 人工核对官方文本后录入的引文，未经机器抓取；用于法规条文级参考。
    CURATED_CITATION = "curated_citation"


class RecordType(str, Enum):
    """The kind of regulatory document represented by a record."""

    GRAS_NOTICE = "gras_notice"
    EFSA_OPINION = "efsa_opinion"
    JFSA_RISK_ASSESSMENT = "jfsa_risk_assessment"
    REGULATION_INSTRUMENT = "regulation_instrument"


class Topic(str, Enum):
    """Product category a reference record is primarily relevant to.

    ``general`` covers framework instruments (food additive standards, general
    food law) that apply regardless of the product category.  A record carries
    one primary topic; ``details.applies_to`` describes cross-cutting scope.
    """

    PEPTIDE = "peptide"
    HOMOLOGY = "homology"
    GENERAL = "general"


#: Bounded column widths (mirrored in ``app.models.international_regulation``
#: and the Alembic migrations).  Validation rejects values that would overflow
#: the database, so one oversized live record is skipped with a clear reason
#: instead of aborting the whole source sync.
MAX_EXTERNAL_ID_LENGTH = 512
MAX_SUBSTANCE_LENGTH = 512
MAX_STATUS_LENGTH = 128
MAX_SOURCE_VERSION_LENGTH = 128
MAX_CAS_NUMBER_LENGTH = 64


def _json_safe(value: Any) -> Any:
    """Recursively convert enums and date/time values into JSON-safe values."""

    if isinstance(value, Enum):
        return value.value
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, tuple):
        return [_json_safe(item) for item in value]
    if isinstance(value, list):
        return [_json_safe(item) for item in value]
    if isinstance(value, dict):
        return {str(key): _json_safe(item) for key, item in value.items()}
    return value


@dataclass(frozen=True)
class Provenance:
    """Where and when a record was retrieved, and under what terms."""

    method: RetrievalMethod
    retrieved_at: datetime
    source_url: str
    source_version: str | None = None
    license_note: str = ""

    def to_dict(self) -> dict[str, Any]:
        return {
            "method": self.method.value,
            "retrieved_at": self.retrieved_at.isoformat(),
            "source_url": self.source_url,
            "source_version": self.source_version,
            "license_note": self.license_note,
        }


@dataclass(frozen=True)
class RegulatoryRecord:
    """One immutable regulatory reference record."""

    source: SourceId
    external_id: str
    record_type: RecordType
    title: str
    substance: str | None
    substance_synonyms: tuple[str, ...]
    cas_number: str | None
    status: str
    decision_date: date | None
    summary: str
    details: dict[str, Any]
    source_url: str
    provenance: Provenance
    topic: Topic = Topic.GENERAL

    @property
    def content_hash(self) -> str:
        """Return a stable SHA-256 hash of the record's substantive fields.

        The hash intentionally excludes volatile provenance fields, so the
        same regulatory content has the same hash across refresh runs.
        """

        payload = {
            "source": self.source.value,
            "external_id": self.external_id,
            "record_type": self.record_type.value,
            "topic": self.topic.value,
            "title": self.title,
            "substance": self.substance,
            "cas_number": self.cas_number,
            "status": self.status,
            "decision_date": (
                self.decision_date.isoformat() if self.decision_date is not None else None
            ),
            "summary": self.summary,
        }
        canonical = json.dumps(
            payload,
            sort_keys=True,
            ensure_ascii=False,
            separators=(",", ":"),
        )
        return hashlib.sha256(canonical.encode("utf-8")).hexdigest()

    def validate(self) -> None:
        """Validate the fields required for a trustworthy reference record.

        Raises:
            ValueError: if a required identity field is missing or if the
                provenance timestamp is not timezone-aware.
        """

        if not isinstance(self.source, SourceId):
            raise ValueError("source is required and must be a SourceId")
        if not isinstance(self.topic, Topic):
            raise ValueError("topic must be a Topic")
        if not isinstance(self.external_id, str) or not self.external_id.strip():
            raise ValueError("external_id is required")
        if not isinstance(self.title, str) or not self.title.strip():
            raise ValueError("title is required")
        if not isinstance(self.source_url, str) or not self.source_url.strip():
            raise ValueError("source_url is required")
        if not isinstance(self.provenance, Provenance):
            raise ValueError("provenance is required")
        retrieved_at = self.provenance.retrieved_at
        if not isinstance(retrieved_at, datetime):
            raise ValueError("provenance.retrieved_at is required")
        if retrieved_at.tzinfo is None or retrieved_at.utcoffset() is None:
            raise ValueError("provenance.retrieved_at must be timezone-aware")

        # Length guards: keep a single oversized live record from overflowing a
        # bounded column and aborting the insert for the whole source.
        if len(self.external_id) > MAX_EXTERNAL_ID_LENGTH:
            raise ValueError(
                f"external_id is longer than {MAX_EXTERNAL_ID_LENGTH} characters"
            )
        if isinstance(self.substance, str) and len(self.substance) > MAX_SUBSTANCE_LENGTH:
            raise ValueError(
                f"substance is longer than {MAX_SUBSTANCE_LENGTH} characters"
            )
        if isinstance(self.status, str) and len(self.status) > MAX_STATUS_LENGTH:
            raise ValueError(f"status is longer than {MAX_STATUS_LENGTH} characters")
        if isinstance(self.cas_number, str) and len(self.cas_number) > MAX_CAS_NUMBER_LENGTH:
            raise ValueError(
                f"cas_number is longer than {MAX_CAS_NUMBER_LENGTH} characters"
            )
        source_version = self.provenance.source_version
        if (
            isinstance(source_version, str)
            and len(source_version) > MAX_SOURCE_VERSION_LENGTH
        ):
            raise ValueError(
                "provenance.source_version is longer than "
                f"{MAX_SOURCE_VERSION_LENGTH} characters"
            )

    def to_dict(self) -> dict[str, Any]:
        """Return a JSON-safe representation of the record."""

        return {
            "source": self.source.value,
            "external_id": self.external_id,
            "record_type": self.record_type.value,
            "topic": self.topic.value,
            "title": self.title,
            "substance": self.substance,
            "substance_synonyms": list(self.substance_synonyms),
            "cas_number": self.cas_number,
            "status": self.status,
            "decision_date": (
                self.decision_date.isoformat() if self.decision_date is not None else None
            ),
            "summary": self.summary,
            "details": _json_safe(self.details),
            "source_url": self.source_url,
            "provenance": self.provenance.to_dict(),
            "content_hash": self.content_hash,
        }


__all__ = [
    "Provenance",
    "RecordType",
    "RegulatoryRecord",
    "RetrievalMethod",
    "SourceId",
    "Topic",
]
