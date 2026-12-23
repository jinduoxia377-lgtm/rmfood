"""服务层测试：用内存假存储验证过滤、分组与同步报告（不连数据库）。"""

from __future__ import annotations

from datetime import datetime, timezone

import pytest

from app.services.peptide_regulation.domain import (
    Category,
    Jurisdiction,
    PeptideSubstance,
    Provenance,
    RegulatoryEntry,
    Route,
    Status,
)
from app.services.peptide_regulation.seed import SeedBundle
from app.services.peptide_regulation.service import PeptideRegulationService

CHECKED_AT = datetime(2026, 12, 23, 3, 0, tzinfo=timezone.utc)


def _substance(code: str, category: Category) -> PeptideSubstance:
    return PeptideSubstance(
        code=code,
        name_zh=f"物质-{code}",
        name_en=code.replace("-", " ").title(),
        category=category,
    )


def _entry(code: str, jurisdiction: Jurisdiction, route: Route, status: Status) -> RegulatoryEntry:
    url = f"https://example.test/{code}/{jurisdiction.value}/{route.value}"
    return RegulatoryEntry(
        substance_code=code,
        jurisdiction=jurisdiction,
        route=route,
        status=status,
        legal_basis="示例法规依据",
        official_url=url,
        evidence_quote="原文摘录",
        evidence_summary="摘要",
        provenance=Provenance(
            method="curated_citation",
            retrieved_at=CHECKED_AT,
            source_version="test",
            license_note="test",
            official_url=url,
        ),
    )


class FakeStore:
    """只实现端口方法的内存存储。"""

    def __init__(self, substances, entries) -> None:
        self.substances = list(substances)
        self.entries = list(entries)
        self.upserted: list[tuple[int, int]] = []

    async def upsert_many(self, substances, entries) -> int:
        self.upserted.append((len(substances), len(entries)))
        self.substances = list(substances)
        self.entries = list(entries)
        return len(entries)

    async def list_substances(
        self, *, category=None, jurisdiction=None, query=None, limit=50, offset=0
    ):
        items = list(self.substances)
        if category is not None:
            items = [item for item in items if item.category is category]
        if jurisdiction is not None:
            codes = {
                entry.substance_code
                for entry in self.entries
                if entry.jurisdiction is jurisdiction
            }
            items = [item for item in items if item.code in codes]
        if query:
            needle = query.lower()
            items = [
                item
                for item in items
                if needle in item.code.lower() or needle in item.name_zh.lower()
            ]
        total = len(items)
        return items[offset : offset + limit], total

    async def get_substance(self, code: str):
        return next((item for item in self.substances if item.code == code), None)

    async def entries_for(self, substance_codes):
        return {
            code: [entry for entry in self.entries if entry.substance_code == code]
            for code in substance_codes
        }

    async def stats(self):
        return {
            "total": len(self.substances),
            "by_category": {},
            "by_jurisdiction": {},
            "by_route": {},
            "last_sync": CHECKED_AT,
        }


def _service() -> PeptideRegulationService:
    store = FakeStore(
        [
            _substance("collagen-peptide", Category.COLLAGEN),
            _substance("soy-peptide", Category.PLANT),
        ],
        [
            _entry("collagen-peptide", Jurisdiction.US, Route.GRAS, Status.NOTIFIED),
            _entry("collagen-peptide", Jurisdiction.JP, Route.FUNCTIONAL_CLAIMS, Status.FRAMEWORK_ONLY),
            _entry("soy-peptide", Jurisdiction.US, Route.HEALTH_CLAIM, Status.AUTHORISED),
        ],
    )
    return PeptideRegulationService(store=store)


@pytest.mark.asyncio
async def test_list_groups_entries_by_substance() -> None:
    views, total = await _service().list_substances()
    assert total == 2
    collagen = next(view for view in views if view.substance.code == "collagen-peptide")
    assert len(collagen.entries) == 2
    soy = next(view for view in views if view.substance.code == "soy-peptide")
    assert len(soy.entries) == 1


@pytest.mark.asyncio
async def test_list_applies_category_filter() -> None:
    views, total = await _service().list_substances(category=Category.PLANT)
    assert total == 1
    assert views[0].substance.code == "soy-peptide"


@pytest.mark.asyncio
async def test_list_applies_jurisdiction_filter() -> None:
    views, _ = await _service().list_substances(jurisdiction=Jurisdiction.JP)
    assert [view.substance.code for view in views] == ["collagen-peptide"]


@pytest.mark.asyncio
async def test_list_applies_query_filter() -> None:
    views, total = await _service().list_substances(query="SOY")
    assert total == 1
    assert views[0].substance.code == "soy-peptide"


@pytest.mark.asyncio
async def test_get_unknown_substance_returns_none() -> None:
    assert await _service().get_substance("missing") is None


@pytest.mark.asyncio
async def test_get_substance_includes_entries() -> None:
    view = await _service().get_substance("soy-peptide")
    assert view is not None
    assert len(view.entries) == 1


@pytest.mark.asyncio
async def test_sync_writes_seed_and_reports() -> None:
    service = _service()
    bundle = SeedBundle(
        substances=[_substance("rice-peptide", Category.PLANT)],
        entries=[_entry("rice-peptide", Jurisdiction.JP, Route.FUNCTIONAL_CLAIMS, Status.FRAMEWORK_ONLY)],
        source_version="2026-12-23",
        retrieved_at=CHECKED_AT,
    )
    report = await service.sync(bundle)
    assert report.substances == 1
    assert report.entries == 1
    assert report.source_version == "2026-12-23"
    assert report.finished_at.tzinfo is not None
