"""Adapter tests.  No live network calls are made."""

from __future__ import annotations

import json
from datetime import date

import pytest

from app.services.international_regulation.adapters.base import (
    SeedLoader,
    jfsa_external_id,
)
from app.services.international_regulation.adapters.efsa import EfsaAdapter
from app.services.international_regulation.adapters.fda_gras import FdaGrasAdapter
from app.services.international_regulation.adapters.jfsa import JfsaAdapter
from app.services.international_regulation.domain import (
    RecordType,
    RetrievalMethod,
    SourceId,
    Topic,
)


def _fail_get_text(self, url: str) -> str:
    raise RuntimeError(f"offline: {url}")


def _fail_get_text_once(self, url: str, *, timeout: float) -> str:
    raise RuntimeError(f"offline: {url}")


@pytest.mark.parametrize(
    ("adapter_factory", "source"),
    [
        (FdaGrasAdapter, SourceId.FDA_GRAS),
        (EfsaAdapter, SourceId.EFSA),
        (JfsaAdapter, SourceId.JFSA),
    ],
)
async def test_fetch_falls_back_to_bundled_snapshot(
    monkeypatch,
    adapter_factory,
    source,
):
    monkeypatch.setattr(adapter_factory, "_get_text", _fail_get_text)
    adapter = adapter_factory()

    records = await adapter.fetch()

    assert all(record.source is source for record in records)
    assert all(
        record.provenance.method is RetrievalMethod.BUNDLED_SNAPSHOT
        for record in records
    )
    assert all(record.validate() is None for record in records)


async def test_empty_snapshot_produces_no_fabricated_records(monkeypatch, tmp_path):
    (tmp_path / "fda_gras.json").write_text(
        json.dumps(
            {
                "retrieved_at": "2026-12-22T00:00:00+08:00",
                "source_url": "https://example.test/fda",
                "license_note": "test",
                "records": [],
            }
        ),
        encoding="utf-8",
    )
    monkeypatch.setattr(FdaGrasAdapter, "_get_text", _fail_get_text)
    adapter = FdaGrasAdapter(seed_loader=SeedLoader(tmp_path))

    assert await adapter.fetch() == []


async def test_jfsa_snapshot_contains_real_cited_records(monkeypatch):
    monkeypatch.setattr(JfsaAdapter, "_get_text", _fail_get_text)

    records = await JfsaAdapter().fetch()

    assert len(records) == 10
    assert {record.external_id for record in records} == {
        "FSCJ-aluminium-ammonium-sulfate-aluminium-potassium-sulfate",
        "FSCJ-3-amino-3-carboxypropyl-dimethylsulfonium-chloride",
        "FSCJ-1-methylnaphthalene",
        "FSCJ-acesulfame-potassium",
        "FSCJ-advantame",
        "FSCJ-natamycin-pimaricin",
        "FSCJ-neotame",
        "FSCJ-nisin",
        "FSCJ-polyvinyl-alcohol",
        "FSCJ-kojic-acid",
    }
    acesulfame = next(
        record for record in records if record.external_id == "FSCJ-acesulfame-potassium"
    )
    assert acesulfame.decision_date == date(2003, 8, 28)
    assert acesulfame.summary == "15 mg/kg bw per day (ADI)"
    assert acesulfame.source_url.endswith("additives_e3.html")
    assert acesulfame.provenance.license_note.startswith("Japanese FSCJ")


async def test_health_check_never_raises(monkeypatch):
    # health_check uses the single-attempt path (no retry budget), so a blocked
    # source cannot stall /sources for the full fetch timeout.
    monkeypatch.setattr(FdaGrasAdapter, "_get_text_once", _fail_get_text_once)

    health = await FdaGrasAdapter().health_check()

    assert health.source is SourceId.FDA_GRAS
    assert health.ok is False
    assert health.error is not None
    assert "offline" in health.error


async def test_fda_parses_a_live_json_list(monkeypatch):
    async def fake_get_text(self, url: str) -> str:
        return json.dumps(
            [
                {
                    "id": "GRN-000123",
                    "title": "Live GRAS notice",
                    "substance": "Live substance",
                    "status": "closed",
                    "date": "2024-03-04",
                    "summary": "Live summary",
                }
            ]
        )

    monkeypatch.setattr(FdaGrasAdapter, "_get_text", fake_get_text)
    records = await FdaGrasAdapter().fetch()

    assert len(records) == 1
    record = records[0]
    assert record.external_id == "GRN-000123"
    assert record.decision_date == date(2024, 3, 4)
    assert record.provenance.method is RetrievalMethod.LIVE


async def test_jfsa_parses_official_table_rows(monkeypatch):
    html = """
    <html><body><table>
      <tr>
        <th>Subject</th><th>Date of the request</th>
        <th>Date of publication</th><th>Conclusion</th>
        <th>Report</th>
      </tr>
      <tr>
        <td>Acesulfame Potassium</td>
        <td>3 July 2003</td>
        <td>28 August 2003</td>
        <td>15 mg/kg bw per day (ADI)</td>
        <td><a href="/english/reports/acesulfame.pdf">Report</a></td>
      </tr>
      <tr>
        <td>Incomplete row</td>
        <td>3 July 2003</td>
        <td>Database in Japanese</td>
        <td></td>
      </tr>
    </table></body></html>
    """

    async def fake_get_text(self, url: str) -> str:
        return html

    monkeypatch.setattr(JfsaAdapter, "_get_text", fake_get_text)
    records = await JfsaAdapter().fetch()

    assert len(records) == 1
    record = records[0]
    assert record.external_id == "FSCJ-acesulfame-potassium"
    assert record.decision_date == date(2003, 8, 28)
    assert record.details["request_date"] == "2003-07-03"
    assert record.details["conclusion"] == "15 mg/kg bw per day (ADI)"
    assert record.details["report_url"] == (
        "https://www.fsc.go.jp/english/reports/acesulfame.pdf"
    )


def test_jfsa_external_id_is_capped_for_long_substances():
    """A long live substance name must not overflow the external_id column."""

    long_name = "Sodium " * 80  # 560 chars before slugification
    external_id = jfsa_external_id(long_name, date(2024, 5, 1))

    assert len(external_id) <= 512
    assert external_id.startswith("FSCJ-")
    assert external_id.endswith("2024-05-01")
    # 同一输入必须稳定，保证重复同步仍按 (source, external_id) 幂等
    assert jfsa_external_id(long_name, date(2024, 5, 1)) == external_id


async def test_bundled_snapshot_adapters_expose_curated_instruments():
    """EU / Codex / Japan / US 法规条文以人工核对引文形式内置，不实时抓取。"""

    from app.services.international_regulation.adapters import build_default_adapters

    adapters = {adapter.source: adapter for adapter in build_default_adapters()}
    assert set(adapters) == {
        SourceId.FDA_GRAS,
        SourceId.US_FDA,
        SourceId.EFSA,
        SourceId.JFSA,
        SourceId.EU,
        SourceId.CODEX,
        SourceId.JP_MHLW,
    }

    for source in (SourceId.US_FDA, SourceId.EU, SourceId.CODEX, SourceId.JP_MHLW):
        records = await adapters[source].fetch()
        assert records, source.value
        assert all(
            record.record_type is RecordType.REGULATION_INSTRUMENT
            for record in records
        )
        assert all(
            record.provenance.method is RetrievalMethod.CURATED_CITATION
            for record in records
        )
        assert all(isinstance(record.topic, Topic) for record in records)

        health = await adapters[source].health_check()
        assert health.ok is True
        assert health.note == "bundled_snapshot_only"


async def test_collagen_peptide_law_records_are_cited(monkeypatch):
    """胶原蛋白肽专项：FDA GRAS GRN 21 / 1171 与 EU 379/2012、2018/456。"""

    from app.services.international_regulation.adapters import build_default_adapters

    monkeypatch.setattr(FdaGrasAdapter, "_get_text", _fail_get_text)
    adapters = {adapter.source: adapter for adapter in build_default_adapters()}

    gras_records = await adapters[SourceId.FDA_GRAS].fetch()
    grns = {record.external_id: record for record in gras_records}
    assert set(grns) == {"GRN-21", "GRN-1171"}
    assert grns["GRN-21"].decision_date == date(1999, 7, 29)
    assert grns["GRN-21"].status == "FDA has no questions"
    assert grns["GRN-21"].details["grn_number"] == 21
    assert grns["GRN-1171"].decision_date == date(2024, 10, 22)
    assert grns["GRN-1171"].status == "FDA has no questions"
    assert grns["GRN-1171"].details["grn_number"] == 1171
    assert all(record.record_type is RecordType.GRAS_NOTICE for record in gras_records)
    assert all(record.topic is Topic.PEPTIDE for record in gras_records)
    assert all(
        record.provenance.method is RetrievalMethod.BUNDLED_SNAPSHOT
        for record in gras_records
    )
    assert all(
        "collagen" in record.substance.casefold()
        or "collagen" in " ".join(record.substance_synonyms).casefold()
        for record in gras_records
    )

    eu_records = await adapters[SourceId.EU].fetch()
    eus = {record.external_id: record for record in eu_records}
    assert "EU-2012-379" in eus
    assert "EU-2018-456" in eus
    claim_reg = eus["EU-2012-379"]
    assert claim_reg.substance.startswith("Collagen hydrolysate")
    assert claim_reg.details["claim_register_code"] == "POL-HC-6212"
    assert claim_reg.details["claim_status"] == "HCCS_NON_AUTHORISED"
    assert claim_reg.details["efsa_question"] == "Q-2011-00201"
    assert claim_reg.provenance.method is RetrievalMethod.CURATED_CITATION
    novel_proc = eus["EU-2018-456"]
    assert novel_proc.details["instrument_number"] == "2018/456"
    assert "POL-NF-00266" in novel_proc.details["related_novel_food_entries"]
    assert "collagen" in " ".join(novel_proc.substance_synonyms).casefold()

