"""存储契约：模型列宽与唯一约束必须覆盖领域层的上限与作用域。"""

from __future__ import annotations

from app.models.peptide_regulation import (
    PeptideRegulatoryEntry,
    PeptideSubstanceRecord,
)
from app.services.peptide_regulation.domain import (
    MAX_CODE,
    MAX_JURISDICTION,
    MAX_LEGAL_BASIS,
    MAX_LICENSE_NOTE,
    MAX_NAME,
    MAX_ROUTE,
    MAX_SOURCE_PROTEIN,
    MAX_STATUS,
    MAX_TYPICAL_MW,
)

_SUBSTANCE_WIDTHS = {
    "code": MAX_CODE,
    "name_zh": MAX_NAME,
    "name_en": MAX_NAME,
    "source_protein": MAX_SOURCE_PROTEIN,
    "typical_mw": MAX_TYPICAL_MW,
}

_ENTRY_WIDTHS = {
    "substance_code": MAX_CODE,
    "jurisdiction": MAX_JURISDICTION,
    "route": MAX_ROUTE,
    "status": MAX_STATUS,
    "legal_basis": MAX_LEGAL_BASIS,
    "license_note": MAX_LICENSE_NOTE,
}


def test_substance_columns_are_at_least_as_wide_as_domain_limits() -> None:
    columns = PeptideSubstanceRecord.__table__.columns
    for name, limit in _SUBSTANCE_WIDTHS.items():
        length = getattr(columns[name].type, "length", None)
        assert length is not None, f"{name} 应是有界字符串列"
        assert length >= limit, (
            f"{name} 列为 VARCHAR({length})，但领域层允许到 {limit}，请同步加宽列或收紧上限"
        )


def test_entry_columns_are_at_least_as_wide_as_domain_limits() -> None:
    columns = PeptideRegulatoryEntry.__table__.columns
    for name, limit in _ENTRY_WIDTHS.items():
        length = getattr(columns[name].type, "length", None)
        assert length is not None, f"{name} 应是有界字符串列"
        assert length >= limit, (
            f"{name} 列为 VARCHAR({length})，但领域层允许到 {limit}，请同步加宽列或收紧上限"
        )


def test_entry_scope_is_unique() -> None:
    names = {
        tuple(sorted(column.name for column in constraint.columns))
        for constraint in PeptideRegulatoryEntry.__table__.constraints
        if constraint.__class__.__name__ == "UniqueConstraint"
    }
    assert ("jurisdiction", "route", "status", "substance_code") in names


def test_entry_cascades_with_substance() -> None:
    foreign_keys = list(PeptideRegulatoryEntry.__table__.columns["substance_code"].foreign_keys)
    assert foreign_keys, "substance_code 应有外键约束"
    assert foreign_keys[0].ondelete == "CASCADE"


def test_entries_keep_official_url_and_quote_not_nullable() -> None:
    columns = PeptideRegulatoryEntry.__table__.columns
    for name in ("official_url", "evidence_quote", "evidence_summary", "retrieved_at"):
        assert not columns[name].nullable, f"{name} 不应允许为空（诚实性要求）"
