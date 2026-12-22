"""Domain-level tests for the international regulation reference module."""

from __future__ import annotations

import json
from dataclasses import replace
from datetime import date, datetime, timezone

import pytest

from app.services.international_regulation.domain import (
    Provenance,
    RecordType,
    RegulatoryRecord,
    RetrievalMethod,
    SourceId,
    Topic,
)


def make_record(**overrides) -> RegulatoryRecord:
    values = {
        "source": SourceId.FDA_GRAS,
        "external_id": "GRN-000001",
        "record_type": RecordType.GRAS_NOTICE,
        "title": "Example GRAS notice",
        "substance": "Example substance",
        "substance_synonyms": ("Example synonym",),
        "cas_number": "123-45-6",
        "status": "closed",
        "decision_date": date(2024, 1, 15),
        "summary": "No safety concern under the intended use.",
        "details": {"request_date": "2023-01-01", "pages": 12},
        "source_url": "https://example.test/notice/1",
        "provenance": Provenance(
            method=RetrievalMethod.BUNDLED_SNAPSHOT,
            retrieved_at=datetime(2026, 12, 22, tzinfo=timezone.utc),
            source_url="https://example.test/notice/1",
            source_version="2026-12-22",
            license_note="Test citation",
        ),
    }
    values.update(overrides)
    return RegulatoryRecord(**values)


def test_content_hash_is_stable_and_content_sensitive():
    first = make_record()
    second = make_record()

    assert first.content_hash == second.content_hash
    assert len(first.content_hash) == 64

    changed = make_record(summary="A different conclusion.")
    assert changed.content_hash != first.content_hash


def test_content_hash_ignores_volatile_provenance_and_synonyms():
    first = make_record()
    changed = make_record(
        substance_synonyms=("Another synonym",),
        provenance=replace(
            first.provenance,
            retrieved_at=datetime(2026, 12, 23, tzinfo=timezone.utc),
            source_version="2026-12-23",
        ),
    )

    assert changed.content_hash == first.content_hash


def test_validate_accepts_a_complete_record():
    make_record().validate()


@pytest.mark.parametrize(
    "overrides",
    [
        {"source": None},
        {"external_id": ""},
        {"title": "   "},
        {"source_url": ""},
        {"provenance": None},
    ],
)
def test_validate_rejects_missing_required_fields(overrides):
    record = make_record(**overrides)

    with pytest.raises(ValueError):
        record.validate()


def test_validate_rejects_naive_retrieved_at():
    record = make_record(
        provenance=Provenance(
            method=RetrievalMethod.LIVE,
            retrieved_at=datetime(2026, 12, 22, 12, 0, 0),
            source_url="https://example.test/source",
        )
    )

    with pytest.raises(ValueError, match="timezone-aware"):
        record.validate()


def test_validate_accepts_long_but_bounded_external_id():
    """回归：JFSA 长物质名生成的 external_id 曾超过 VARCHAR(128) 导致同步失败。"""

    record = make_record(external_id="FSCJ-" + "a" * 300)

    record.validate()


def test_validate_rejects_overlong_external_id():
    record = make_record(external_id="x" * 513)

    with pytest.raises(ValueError, match="external_id is longer than 512"):
        record.validate()


def test_validate_rejects_overlong_substance():
    record = make_record(substance="s" * 600)

    with pytest.raises(ValueError, match="substance is longer than 512"):
        record.validate()


def test_topic_defaults_to_general_and_is_part_of_the_hash():
    record = make_record()

    assert record.topic is Topic.GENERAL
    assert record.to_dict()["topic"] == "general"

    peptide = make_record(topic=Topic.PEPTIDE)
    assert peptide.content_hash != record.content_hash


def test_validate_rejects_invalid_topic():
    record = make_record(topic="not-a-topic")  # type: ignore[arg-type]

    with pytest.raises(ValueError, match="topic must be a Topic"):
        record.validate()


def test_to_dict_is_json_safe_and_round_trips():
    record = make_record()

    data = record.to_dict()
    encoded = json.dumps(data, ensure_ascii=False)
    decoded = json.loads(encoded)

    assert decoded == data
    assert decoded["source"] == "fda_gras"
    assert decoded["record_type"] == "gras_notice"
    assert decoded["decision_date"] == "2024-01-15"
    assert decoded["substance_synonyms"] == ["Example synonym"]
    assert decoded["details"]["request_date"] == "2023-01-01"
    assert decoded["provenance"]["method"] == "bundled_snapshot"
    assert decoded["provenance"]["retrieved_at"] == "2026-12-22T00:00:00+00:00"
    assert decoded["content_hash"] == record.content_hash
