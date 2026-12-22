"""Service and in-memory store tests.  No database or network is used."""

from __future__ import annotations

from datetime import date, datetime, timezone

from app.services.international_regulation.domain import (
    Provenance,
    RecordType,
    RegulatoryRecord,
    RetrievalMethod,
    SourceId,
)
from app.services.international_regulation.ports import SourceHealth
from app.services.international_regulation.service import (
    InMemoryRecordStore,
    InternationalRegulationService,
)

_RECORD_TYPES = {
    SourceId.FDA_GRAS: RecordType.GRAS_NOTICE,
    SourceId.EFSA: RecordType.EFSA_OPINION,
    SourceId.JFSA: RecordType.JFSA_RISK_ASSESSMENT,
}


def make_record(
    source: SourceId,
    external_id: str,
    title: str,
    *,
    substance: str | None = None,
    synonyms: tuple[str, ...] = (),
    summary: str = "Reference summary",
    decision_date: date | None = date(2024, 1, 1),
) -> RegulatoryRecord:
    return RegulatoryRecord(
        source=source,
        external_id=external_id,
        record_type=_RECORD_TYPES[source],
        title=title,
        substance=substance or title,
        substance_synonyms=synonyms,
        cas_number=None,
        status="published",
        decision_date=decision_date,
        summary=summary,
        details={"test": True},
        source_url=f"https://example.test/{external_id}",
        provenance=Provenance(
            method=RetrievalMethod.BUNDLED_SNAPSHOT,
            retrieved_at=datetime(2026, 12, 22, tzinfo=timezone.utc),
            source_url=f"https://example.test/{external_id}",
            license_note="test",
        ),
    )


class FakeAdapter:
    def __init__(
        self,
        source: SourceId,
        records: list[RegulatoryRecord] | None = None,
        *,
        fail: bool = False,
        ok: bool = True,
    ) -> None:
        self.source = source
        self.records = records or []
        self.fail = fail
        self.ok = ok

    async def fetch(self, *, query=None, limit=None):
        if self.fail:
            raise RuntimeError("upstream unavailable")
        return list(self.records)

    async def health_check(self) -> SourceHealth:
        return SourceHealth(
            source=self.source,
            ok=self.ok,
            latency_ms=12.5 if self.ok else None,
            checked_at=datetime(2026, 12, 22, 12, 0, tzinfo=timezone.utc),
            error=None if self.ok else "unreachable",
        )


async def test_sync_counts_records_and_stats():
    store = InMemoryRecordStore()
    fda = FakeAdapter(
        SourceId.FDA_GRAS,
        [
            make_record(SourceId.FDA_GRAS, "GRN-1", "FDA one"),
            make_record(SourceId.FDA_GRAS, "GRN-2", "FDA two"),
        ],
    )
    efsa = FakeAdapter(
        SourceId.EFSA,
        [make_record(SourceId.EFSA, "EFSA-1", "EFSA one")],
    )
    service = InternationalRegulationService(store, [fda, efsa])

    report = await service.sync()

    assert report.per_source == {"fda_gras": 2, "efsa": 1}
    assert report.errors == {}
    assert report.duration_seconds >= 0.0
    assert report.finished_at >= report.started_at

    stats = await service.stats()
    assert stats["total"] == 3
    assert stats["by_source"] == {"fda_gras": 2, "efsa": 1}
    assert stats["last_sync"] is not None

    found = await service.get_record(SourceId.FDA_GRAS, "GRN-1")
    assert found is not None
    assert found.title == "FDA one"


async def test_list_search_filter_and_pagination():
    store = InMemoryRecordStore()
    await store.upsert_many(
        [
            make_record(
                SourceId.FDA_GRAS,
                "GRN-1",
                "Acesulfame potassium GRAS notice",
                substance="Acesulfame potassium",
                synonyms=("Ace-K",),
            ),
            make_record(SourceId.FDA_GRAS, "GRN-2", "Other FDA notice"),
            make_record(SourceId.EFSA, "EFSA-1", "EFSA opinion on a sweetener"),
            make_record(SourceId.JFSA, "FSCJ-1", "JFSA assessment"),
        ]
    )
    service = InternationalRegulationService(store, [])

    matches, total = await service.list_records(query="acesulfame")
    assert total == 1
    assert matches[0].external_id == "GRN-1"

    synonym_matches, synonym_total = await service.list_records(query="ace-k")
    assert synonym_total == 1
    assert synonym_matches[0].external_id == "GRN-1"

    efsa_records, efsa_total = await service.list_records(source=SourceId.EFSA)
    assert efsa_total == 1
    assert efsa_records[0].external_id == "EFSA-1"

    page, page_total = await service.list_records(limit=2, offset=1)
    assert page_total == 4
    assert len(page) == 2


async def test_list_orders_by_decision_date_desc_with_nulls_last():
    """内存实现必须与 SqlRecordStore 的 ORDER BY 口径一致。"""

    store = InMemoryRecordStore()
    await store.upsert_many(
        [
            make_record(SourceId.FDA_GRAS, "MID", "Mid", decision_date=date(2022, 1, 1)),
            make_record(SourceId.FDA_GRAS, "NEW", "New", decision_date=date(2024, 1, 1)),
            make_record(SourceId.EFSA, "NONE", "None", decision_date=None),
            make_record(SourceId.FDA_GRAS, "OLD", "Old", decision_date=date(2020, 1, 1)),
        ]
    )
    service = InternationalRegulationService(store, [])

    records, total = await service.list_records()

    assert total == 4
    assert [record.external_id for record in records] == ["NEW", "MID", "OLD", "NONE"]


async def test_stats_and_source_status():
    store = InMemoryRecordStore()
    fda = FakeAdapter(
        SourceId.FDA_GRAS,
        [make_record(SourceId.FDA_GRAS, "GRN-1", "FDA one")],
    )
    efsa = FakeAdapter(SourceId.EFSA, [], ok=False)
    service = InternationalRegulationService(store, [fda, efsa])

    await service.sync()

    statuses = await service.source_status()
    by_source = {status["source"]: status for status in statuses}

    assert set(by_source) == {"fda_gras", "efsa"}
    assert by_source["fda_gras"]["ok"] is True
    assert by_source["fda_gras"]["record_count"] == 1
    assert by_source["fda_gras"]["latency_ms"] == 12.5
    assert by_source["efsa"]["ok"] is False
    assert by_source["efsa"]["error"] == "unreachable"
    assert by_source["efsa"]["record_count"] == 0


async def test_one_failing_source_does_not_abort_others():
    store = InMemoryRecordStore()
    failing = FakeAdapter(SourceId.FDA_GRAS, fail=True)
    working = FakeAdapter(
        SourceId.EFSA,
        [make_record(SourceId.EFSA, "EFSA-1", "EFSA one")],
    )
    service = InternationalRegulationService(store, [failing, working])

    report = await service.sync()

    assert report.per_source["fda_gras"] == 0
    assert report.per_source["efsa"] == 1
    assert "upstream unavailable" in report.errors["fda_gras"]
    stats = await service.stats()
    assert stats["total"] == 1
    assert stats["by_source"] == {"efsa": 1}


async def test_invalid_records_are_not_stored():
    store = InMemoryRecordStore()
    invalid = make_record(SourceId.FDA_GRAS, "GRN-BAD", "   ")
    valid = make_record(SourceId.FDA_GRAS, "GRN-GOOD", "Good record")
    adapter = FakeAdapter(SourceId.FDA_GRAS, [invalid, valid])
    service = InternationalRegulationService(store, [adapter])

    report = await service.sync()

    assert report.per_source == {"fda_gras": 1}
    assert "title is required" in report.errors["fda_gras"]
    stats = await service.stats()
    assert stats["total"] == 1
    found = await service.get_record(SourceId.FDA_GRAS, "GRN-BAD")
    assert found is None
