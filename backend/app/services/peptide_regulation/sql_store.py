"""PostgreSQL 存储实现（只读参考域）。"""

from __future__ import annotations

import logging
from datetime import datetime, timezone

from sqlalchemy import String, cast, func, or_, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.peptide_regulation import (
    PeptideRegulatoryEntry,
    PeptideSubstanceRecord,
)
from app.services.peptide_regulation.domain import (
    Category,
    Jurisdiction,
    PeptideSubstance,
    Provenance,
    RegulatoryEntry,
    Route,
    Status,
)

logger = logging.getLogger(__name__)

_SUBSTANCE_UPDATABLE = (
    "name_zh",
    "name_en",
    "category",
    "synonyms",
    "source_protein",
    "typical_mw",
    "notes",
    "content_hash",
    "updated_at",
)

_ENTRY_UPDATABLE = (
    "legal_basis",
    "official_url",
    "evidence_quote",
    "evidence_summary",
    "details",
    "retrieval_method",
    "retrieved_at",
    "source_version",
    "license_note",
    "content_hash",
    "updated_at",
)


def _now() -> datetime:
    return datetime.now(timezone.utc)


class SqlSubstanceStore:
    """基于 SQLAlchemy 异步会话的存储。"""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    # ── 写入 ──────────────────────────────────────────────
    async def upsert_many(
        self,
        substances: list[PeptideSubstance],
        entries: list[RegulatoryEntry],
    ) -> int:
        if not substances and not entries:
            return 0

        now = _now()
        if substances:
            substance_rows = [
                {
                    "code": item.code,
                    "name_zh": item.name_zh,
                    "name_en": item.name_en,
                    "category": item.category.value,
                    "synonyms": list(item.synonyms),
                    "source_protein": item.source_protein,
                    "typical_mw": item.typical_mw,
                    "notes": item.notes,
                    "content_hash": item.content_hash(),
                    "created_at": now,
                    "updated_at": now,
                }
                for item in substances
            ]
            statement = pg_insert(PeptideSubstanceRecord).values(substance_rows)
            statement = statement.on_conflict_do_update(
                index_elements=["code"],
                set_={column: statement.excluded[column] for column in _SUBSTANCE_UPDATABLE},
            )
            await self._session.execute(statement)

        if entries:
            entry_rows = [
                {
                    "substance_code": item.substance_code,
                    "jurisdiction": item.jurisdiction.value,
                    "route": item.route.value,
                    "status": item.status.value,
                    "legal_basis": item.legal_basis,
                    "official_url": item.official_url,
                    "evidence_quote": item.evidence_quote,
                    "evidence_summary": item.evidence_summary,
                    "details": item.details,
                    "retrieval_method": item.provenance.method,
                    "retrieved_at": item.provenance.retrieved_at,
                    "source_version": item.provenance.source_version,
                    "license_note": item.provenance.license_note,
                    "content_hash": item.content_hash(),
                    "created_at": now,
                    "updated_at": now,
                }
                for item in entries
            ]
            statement = pg_insert(PeptideRegulatoryEntry).values(entry_rows)
            statement = statement.on_conflict_do_update(
                constraint="uq_peptide_entry_scope",
                set_={column: statement.excluded[column] for column in _ENTRY_UPDATABLE},
            )
            await self._session.execute(statement)

        await self._session.commit()
        return len(entries)

    # ── 读取 ──────────────────────────────────────────────
    def _filtered(self, category, jurisdiction, query):
        statement = select(PeptideSubstanceRecord)
        if category is not None:
            statement = statement.where(
                PeptideSubstanceRecord.category == category.value
            )
        if jurisdiction is not None:
            statement = statement.where(
                select(PeptideRegulatoryEntry.id)
                .where(
                    PeptideRegulatoryEntry.substance_code == PeptideSubstanceRecord.code,
                    PeptideRegulatoryEntry.jurisdiction == jurisdiction.value,
                )
                .exists()
            )
        if query:
            pattern = f"%{query}%"
            statement = statement.where(
                or_(
                    PeptideSubstanceRecord.code.ilike(pattern),
                    PeptideSubstanceRecord.name_zh.ilike(pattern),
                    PeptideSubstanceRecord.name_en.ilike(pattern),
                    cast(PeptideSubstanceRecord.synonyms, String).ilike(pattern),
                    PeptideSubstanceRecord.source_protein.ilike(pattern),
                )
            )
        return statement

    async def list_substances(
        self,
        *,
        category: Category | None = None,
        jurisdiction: Jurisdiction | None = None,
        query: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[PeptideSubstance], int]:
        base = self._filtered(category, jurisdiction, query)
        total = (
            await self._session.execute(
                select(func.count()).select_from(base.subquery())
            )
        ).scalar_one()
        rows = (
            await self._session.execute(
                base.order_by(
                    PeptideSubstanceRecord.category, PeptideSubstanceRecord.code
                )
                .limit(limit)
                .offset(offset)
            )
        ).scalars().all()
        return [self._to_substance(row) for row in rows], int(total)

    async def get_substance(self, code: str) -> PeptideSubstance | None:
        row = (
            await self._session.execute(
                select(PeptideSubstanceRecord).where(
                    PeptideSubstanceRecord.code == code
                )
            )
        ).scalar_one_or_none()
        return self._to_substance(row) if row is not None else None

    async def entries_for(
        self, substance_codes: list[str]
    ) -> dict[str, list[RegulatoryEntry]]:
        if not substance_codes:
            return {}
        rows = (
            await self._session.execute(
                select(PeptideRegulatoryEntry)
                .where(PeptideRegulatoryEntry.substance_code.in_(substance_codes))
                .order_by(
                    PeptideRegulatoryEntry.substance_code,
                    PeptideRegulatoryEntry.jurisdiction,
                    PeptideRegulatoryEntry.route,
                )
            )
        ).scalars().all()
        grouped: dict[str, list[RegulatoryEntry]] = {
            code: [] for code in substance_codes
        }
        for row in rows:
            grouped.setdefault(row.substance_code, []).append(self._to_entry(row))
        return grouped

    async def stats(self) -> dict:
        total = (
            await self._session.execute(
                select(func.count()).select_from(PeptideSubstanceRecord)
            )
        ).scalar_one()
        by_category = {
            str(key): int(count)
            for key, count in (
                await self._session.execute(
                    select(
                        PeptideSubstanceRecord.category,
                        func.count(PeptideSubstanceRecord.code),
                    ).group_by(PeptideSubstanceRecord.category)
                )
            ).all()
        }
        by_jurisdiction = {
            str(key): int(count)
            for key, count in (
                await self._session.execute(
                    select(
                        PeptideRegulatoryEntry.jurisdiction,
                        func.count(PeptideRegulatoryEntry.id),
                    ).group_by(PeptideRegulatoryEntry.jurisdiction)
                )
            ).all()
        }
        by_route = {
            str(key): int(count)
            for key, count in (
                await self._session.execute(
                    select(
                        PeptideRegulatoryEntry.route,
                        func.count(PeptideRegulatoryEntry.id),
                    ).group_by(PeptideRegulatoryEntry.route)
                )
            ).all()
        }
        last_sync = (
            await self._session.execute(
                select(func.max(PeptideRegulatoryEntry.retrieved_at))
            )
        ).scalar_one()
        return {
            "total": int(total),
            "by_category": by_category,
            "by_jurisdiction": by_jurisdiction,
            "by_route": by_route,
            "last_sync": last_sync,
        }

    # ── 映射 ──────────────────────────────────────────────
    @staticmethod
    def _to_substance(row: PeptideSubstanceRecord) -> PeptideSubstance:
        return PeptideSubstance(
            code=row.code,
            name_zh=row.name_zh,
            name_en=row.name_en,
            category=Category(row.category),
            synonyms=tuple(row.synonyms or ()),
            source_protein=row.source_protein,
            typical_mw=row.typical_mw,
            notes=row.notes,
        )

    @staticmethod
    def _to_entry(row: PeptideRegulatoryEntry) -> RegulatoryEntry:
        return RegulatoryEntry(
            substance_code=row.substance_code,
            jurisdiction=Jurisdiction(row.jurisdiction),
            route=Route(row.route),
            status=Status(row.status),
            legal_basis=row.legal_basis,
            official_url=row.official_url,
            evidence_quote=row.evidence_quote,
            evidence_summary=row.evidence_summary,
            provenance=Provenance(
                method=row.retrieval_method,
                retrieved_at=row.retrieved_at,
                source_version=row.source_version,
                license_note=row.license_note,
                official_url=row.official_url,
            ),
            details=dict(row.details or {}),
        )


def build_store(session: AsyncSession) -> SqlSubstanceStore:
    return SqlSubstanceStore(session)
