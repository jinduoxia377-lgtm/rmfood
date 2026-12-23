"""端口定义（六边形架构）。"""

from __future__ import annotations

from typing import Protocol

from app.services.peptide_regulation.domain import (
    Category,
    Jurisdiction,
    PeptideSubstance,
    RegulatoryEntry,
)


class SubstanceStore(Protocol):
    """物质与法规条目的只读存储。"""

    async def upsert_many(
        self,
        substances: list[PeptideSubstance],
        entries: list[RegulatoryEntry],
    ) -> int:
        """幂等写入，返回写入条目数。"""

    async def list_substances(
        self,
        *,
        category: Category | None = None,
        jurisdiction: Jurisdiction | None = None,
        query: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[PeptideSubstance], int]:
        """返回物质列表与总数。"""

    async def get_substance(self, code: str) -> PeptideSubstance | None:
        ...

    async def entries_for(
        self, substance_codes: list[str]
    ) -> dict[str, list[RegulatoryEntry]]:
        """按物质批量取法规条目。"""

    async def stats(self) -> dict:
        ...
