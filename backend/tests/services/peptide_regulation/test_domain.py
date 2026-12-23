"""领域模型测试：长度上限、kebab-case、https、时区与内容哈希。"""

from __future__ import annotations

from datetime import datetime, timezone

import pytest

from app.services.peptide_regulation.domain import (
    MAX_NAME,
    Category,
    Jurisdiction,
    PeptideSubstance,
    Provenance,
    RegulatoryEntry,
    Route,
    Status,
    parse_retrieved_at,
)

CHECKED_AT = datetime(2026, 12, 23, 3, 0, tzinfo=timezone.utc)


def _provenance(**overrides) -> Provenance:
    payload = {
        "method": "curated_citation",
        "retrieved_at": CHECKED_AT,
        "source_version": "2026-12-23",
        "license_note": "官方公开文本，仅作研发参考",
        "official_url": "https://example.test/doc",
    }
    payload.update(overrides)
    return Provenance(**payload)


def _entry(**overrides) -> RegulatoryEntry:
    payload = {
        "substance_code": "collagen-peptide",
        "jurisdiction": Jurisdiction.US,
        "route": Route.GRAS,
        "status": Status.NOTIFIED,
        "legal_basis": "FDA GRAS Notice GRN 1171",
        "official_url": "https://example.test/gras/1171",
        "evidence_quote": "Collagen polypeptide produced by Escherichia coli K-12 S9188",
        "evidence_summary": "FDA 回复「FDA has no questions」。",
        "provenance": _provenance(official_url="https://example.test/gras/1171"),
        "details": {"grn": 1171},
    }
    payload.update(overrides)
    return RegulatoryEntry(**payload)


def _substance(**overrides) -> PeptideSubstance:
    payload = {
        "code": "collagen-peptide",
        "name_zh": "胶原蛋白肽",
        "name_en": "Collagen peptide",
        "category": Category.COLLAGEN,
        "synonyms": ("胶原蛋白水解物",),
        "source_protein": "牛/猪皮骨胶原",
        "typical_mw": "约 1–10 kDa",
        "notes": "酶解寡肽混合物。",
    }
    payload.update(overrides)
    return PeptideSubstance(**payload)


class TestSubstance:
    def test_validate_accepts_valid_substance(self) -> None:
        _substance().validate()

    def test_code_must_be_kebab_case(self) -> None:
        with pytest.raises(ValueError, match="kebab-case"):
            _substance(code="Collagen Peptide").validate()

    def test_code_rejects_uppercase(self) -> None:
        with pytest.raises(ValueError, match="kebab-case"):
            _substance(code="Collagen").validate()

    def test_rejects_overlong_name(self) -> None:
        with pytest.raises(ValueError, match="name_zh"):
            _substance(name_zh="胶" * (MAX_NAME + 1)).validate()

    def test_rejects_empty_names(self) -> None:
        with pytest.raises(ValueError, match="name_zh"):
            _substance(name_zh="   ").validate()

    def test_hash_is_stable_and_sensitive(self) -> None:
        first = _substance().content_hash()
        assert first == _substance().content_hash()
        assert first != _substance(name_en="Collagen hydrolysate").content_hash()

    def test_to_dict_exposes_content_hash(self) -> None:
        payload = _substance().to_dict()
        assert payload["category"] == "collagen"
        assert payload["synonyms"] == ["胶原蛋白水解物"]
        assert payload["content_hash"] == _substance().content_hash()


class TestEntry:
    def test_validate_accepts_valid_entry(self) -> None:
        _entry().validate()

    def test_rejects_non_https_url(self) -> None:
        with pytest.raises(ValueError, match="https"):
            _entry(official_url="http://example.test/gras/1171").validate()

    def test_rejects_empty_evidence_quote(self) -> None:
        with pytest.raises(ValueError, match="evidence_quote"):
            _entry(evidence_quote="  ").validate()

    def test_rejects_empty_legal_basis(self) -> None:
        with pytest.raises(ValueError, match="legal_basis"):
            _entry(legal_basis="").validate()

    def test_requires_enum_types(self) -> None:
        with pytest.raises(ValueError, match="jurisdiction"):
            _entry(jurisdiction="us").validate()

    def test_to_dict_exposes_provenance(self) -> None:
        payload = _entry().to_dict()
        assert payload["retrieval_method"] == "curated_citation"
        assert payload["retrieved_at"] == CHECKED_AT.isoformat()
        assert payload["content_hash"] == _entry().content_hash()

    def test_hash_changes_with_evidence(self) -> None:
        base = _entry().content_hash()
        assert base != _entry(evidence_summary="另一份摘要").content_hash()


class TestProvenance:
    def test_rejects_naive_datetime(self) -> None:
        with pytest.raises(ValueError, match="时区"):
            _provenance(retrieved_at=datetime(2026, 12, 23)).validate()

    def test_rejects_non_curated_method(self) -> None:
        with pytest.raises(ValueError, match="curated_citation"):
            _provenance(method="live").validate()

    def test_parse_retrieved_at_accepts_offset(self) -> None:
        parsed = parse_retrieved_at("2026-12-23T11:00:00+08:00")
        assert parsed.utcoffset() is not None

    def test_parse_retrieved_at_rejects_naive(self) -> None:
        with pytest.raises(ValueError, match="时区"):
            parse_retrieved_at("2026-12-23T11:00:00")
