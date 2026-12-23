"""内置引文加载器。

数据文件 ``seed/peptides.json`` 为人工核对官方文本后录入的引文，
``retrieval_method`` 固定为 ``curated_citation``，不冒充实时抓取。

任何一条引文缺失 ``official_url`` / ``evidence_quote`` / 带时区的
``retrieved_at`` 都会在加载阶段被拒绝，避免脏数据入库。
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any

from app.services.peptide_regulation.domain import (
    RETRIEVAL_METHOD,
    Category,
    Jurisdiction,
    PeptideSubstance,
    Provenance,
    RegulatoryEntry,
    Route,
    Status,
    parse_retrieved_at,
)

SEED_PATH = Path(__file__).parent / "seed" / "peptides.json"

DEFAULT_LICENSE_NOTE = (
    "官方公开文本，仅作研发参考；引用时以官方原文为准，不构成境外认证或注册。"
)


@dataclass(frozen=True)
class SeedBundle:
    substances: list[PeptideSubstance]
    entries: list[RegulatoryEntry]
    source_version: str
    retrieved_at: datetime


def _build_substance(raw: dict[str, Any]) -> PeptideSubstance:
    return PeptideSubstance(
        code=raw["code"],
        name_zh=raw["name_zh"],
        name_en=raw["name_en"],
        category=Category(raw["category"]),
        synonyms=tuple(raw.get("synonyms") or ()),
        source_protein=raw.get("source_protein"),
        typical_mw=raw.get("typical_mw"),
        notes=raw.get("notes"),
    )


def _build_entry(
    raw: dict[str, Any],
    *,
    source_version: str,
    default_retrieved_at: datetime,
) -> RegulatoryEntry:
    retrieved_at = (
        parse_retrieved_at(raw["retrieved_at"])
        if raw.get("retrieved_at")
        else default_retrieved_at
    )
    official_url = raw["official_url"]
    provenance = Provenance(
        method=RETRIEVAL_METHOD,
        retrieved_at=retrieved_at,
        source_version=source_version,
        license_note=raw.get("license_note") or DEFAULT_LICENSE_NOTE,
        official_url=official_url,
    )
    return RegulatoryEntry(
        substance_code=raw["substance_code"],
        jurisdiction=Jurisdiction(raw["jurisdiction"]),
        route=Route(raw["route"]),
        status=Status(raw["status"]),
        legal_basis=raw["legal_basis"],
        official_url=official_url,
        evidence_quote=raw["evidence_quote"],
        evidence_summary=raw["evidence_summary"],
        provenance=provenance,
        details=raw.get("details") or {},
    )


def load_seed(path: Path | None = None) -> SeedBundle:
    """加载并校验内置引文；任何不一致都抛 ``ValueError``。"""

    seed_path = path or SEED_PATH
    payload = json.loads(seed_path.read_text(encoding="utf-8"))

    source_version = payload["source_version"]
    retrieved_at = parse_retrieved_at(payload["retrieved_at"])

    substances = [_build_substance(item) for item in payload.get("substances", [])]
    entries = [
        _build_entry(
            item, source_version=source_version, default_retrieved_at=retrieved_at
        )
        for item in payload.get("entries", [])
    ]

    seen_codes: set[str] = set()
    for substance in substances:
        substance.validate()
        if substance.code in seen_codes:
            raise ValueError(f"重复的物质 code：{substance.code}")
        seen_codes.add(substance.code)

    seen_scopes: set[tuple[str, str, str, str]] = set()
    for entry in entries:
        entry.validate()
        if entry.substance_code not in seen_codes:
            raise ValueError(f"条目引用了不存在的物质：{entry.substance_code}")
        scope = (
            entry.substance_code,
            entry.jurisdiction.value,
            entry.route.value,
            entry.status.value,
        )
        if scope in seen_scopes:
            raise ValueError(f"重复的条目作用域：{scope}")
        seen_scopes.add(scope)

    return SeedBundle(
        substances=substances,
        entries=entries,
        source_version=source_version,
        retrieved_at=retrieved_at,
    )
