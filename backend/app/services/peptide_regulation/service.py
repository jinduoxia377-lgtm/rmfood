"""应用服务：物质目录 + 法规状态。"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import datetime

from app.services.peptide_regulation.domain import (
    Category,
    Jurisdiction,
    PeptideSubstance,
    RegulatoryEntry,
)
from app.services.peptide_regulation.ports import SubstanceStore
from app.services.peptide_regulation.seed import SeedBundle, load_seed

logger = logging.getLogger(__name__)


@dataclass
class SubstanceView:
    """物质 + 其全部法规状态。"""

    substance: PeptideSubstance
    entries: list[RegulatoryEntry]


@dataclass
class SyncReport:
    substances: int
    entries: int
    source_version: str
    finished_at: datetime

    def to_dict(self) -> dict:
        return {
            "substances": self.substances,
            "entries": self.entries,
            "source_version": self.source_version,
            "finished_at": self.finished_at.isoformat(),
        }


class PeptideRegulationService:
    """只读参考服务；写入仅来自内置引文同步。"""

    def __init__(
        self,
        store: SubstanceStore,
        seed_loader=load_seed,
    ) -> None:
        self._store = store
        self._seed_loader = seed_loader

    async def list_substances(
        self,
        *,
        category: Category | None = None,
        jurisdiction: Jurisdiction | None = None,
        query: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[SubstanceView], int]:
        substances, total = await self._store.list_substances(
            category=category,
            jurisdiction=jurisdiction,
            query=query,
            limit=limit,
            offset=offset,
        )
        entries = await self._store.entries_for([item.code for item in substances])
        return (
            [SubstanceView(item, entries.get(item.code, [])) for item in substances],
            total,
        )

    async def get_substance(self, code: str) -> SubstanceView | None:
        substance = await self._store.get_substance(code)
        if substance is None:
            return None
        entries = await self._store.entries_for([substance.code])
        return SubstanceView(substance, entries.get(substance.code, []))

    async def stats(self) -> dict:
        return await self._store.stats()

    async def sync(self, bundle: SeedBundle | None = None) -> SyncReport:
        data = bundle or self._seed_loader()
        written = await self._store.upsert_many(data.substances, data.entries)
        logger.info(
            "peptide_regulation sync: %s substances, %s entries",
            len(data.substances),
            written,
        )
        return SyncReport(
            substances=len(data.substances),
            entries=written,
            source_version=data.source_version,
            finished_at=datetime.now().astimezone(),
        )
