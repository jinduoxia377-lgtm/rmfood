"""内置引文测试：物质齐全、作用域唯一、全部带官方链接与原文摘录。"""

from __future__ import annotations

from app.services.peptide_regulation.domain import Jurisdiction, Route, Status
from app.services.peptide_regulation.seed import load_seed

#: 用户明确点名的食源活性多肽（胶原蛋白肽、大豆肽……）。
REQUIRED_CODES = {
    "collagen-peptide",
    "fish-collagen-peptide",
    "gelatin",
    "soy-peptide",
    "whey-peptide",
    "lactotripeptide",
    "casein-phosphopeptide",
    "egg-white-peptide",
    "rice-peptide",
    "wheat-peptide",
    "corn-peptide",
    "pea-peptide",
    "ejiao",
    "deer-antler-gelatin",
    "tortoise-shell-gelatin",
    "sea-cucumber-peptide",
    "oyster-peptide",
}

#: 首轮之后按 FDA GRAS / 欧盟新型食品目录扩充的植物与水产肽。
EXPANDED_CODES = {
    "sardine-peptide",
    "fava-bean-peptide",
    "oat-peptide",
    "potato-peptide",
    "canola-peptide",
    "hemp-peptide",
    "mung-bean-peptide",
    "chickpea-peptide",
    "poultry-peptide",
    "pork-cartilage-peptide",
}

EXPECTED_CODES = REQUIRED_CODES | EXPANDED_CODES


def test_seed_covers_every_requested_substance() -> None:
    bundle = load_seed()
    codes = {item.code for item in bundle.substances}
    assert REQUIRED_CODES <= codes
    assert codes == EXPECTED_CODES


def test_every_entry_references_a_known_substance() -> None:
    bundle = load_seed()
    codes = {item.code for item in bundle.substances}
    assert all(entry.substance_code in codes for entry in bundle.entries)


def test_entries_are_unique_per_scope() -> None:
    bundle = load_seed()
    scopes = {
        (
            entry.substance_code,
            entry.jurisdiction.value,
            entry.route.value,
            entry.status.value,
        )
        for entry in bundle.entries
    }
    assert len(scopes) == len(bundle.entries)


def test_all_entries_are_curated_citations() -> None:
    bundle = load_seed()
    assert bundle.entries
    for entry in bundle.entries:
        assert entry.provenance.method == "curated_citation"
        assert entry.provenance.retrieved_at.tzinfo is not None
        assert entry.official_url.startswith("https://")
        assert entry.evidence_quote.strip()


def test_every_substance_has_a_japan_framework_entry() -> None:
    bundle = load_seed()
    covered = {
        entry.substance_code
        for entry in bundle.entries
        if entry.jurisdiction is Jurisdiction.JP
        and entry.route is Route.FUNCTIONAL_CLAIMS
        and entry.status is Status.FRAMEWORK_ONLY
    }
    assert covered == {item.code for item in bundle.substances}


def test_seed_covers_us_and_japan() -> None:
    bundle = load_seed()
    jurisdictions = {entry.jurisdiction for entry in bundle.entries}
    assert Jurisdiction.US in jurisdictions
    assert Jurisdiction.JP in jurisdictions


def test_us_entries_are_gras_or_health_claim() -> None:
    bundle = load_seed()
    us_entries = [e for e in bundle.entries if e.jurisdiction is Jurisdiction.US]
    assert us_entries
    assert all(
        entry.route in {Route.GRAS, Route.HEALTH_CLAIM} for entry in us_entries
    )


def test_ceased_gras_notices_are_not_cited_as_basis() -> None:
    """被 FDA 停止评估的通知不能出现在 legal_basis 里，只能作为已终止记录备注。"""
    bundle = load_seed()
    for entry in bundle.entries:
        if entry.jurisdiction is not Jurisdiction.US:
            continue
        ceased = (entry.details or {}).get("ceased_notices") or {}
        for grn in ceased:
            assert f"GRN {grn}" not in entry.legal_basis, entry.substance_code


def test_us_gras_entries_record_letter_status() -> None:
    bundle = load_seed()
    gras = [
        e
        for e in bundle.entries
        if e.jurisdiction is Jurisdiction.US and e.route is Route.GRAS
    ]
    assert gras
    for entry in gras:
        details = entry.details or {}
        assert details.get("letter_status") == "FDA has no questions", entry.substance_code
        assert details.get("grn_numbers"), entry.substance_code


def test_eu_novel_food_entries_carry_catalogue_code() -> None:
    bundle = load_seed()
    eu = [
        e
        for e in bundle.entries
        if e.jurisdiction is Jurisdiction.EU and e.route is Route.NOVEL_FOOD
    ]
    assert eu
    for entry in eu:
        details = entry.details or {}
        code = details.get("nfc_policy_item") or ""
        assert code.startswith("POL-NF-"), entry.substance_code
        assert entry.official_url.endswith(code), entry.substance_code
