"""Adapter implementations for the international regulation reference module."""

from __future__ import annotations

from ..domain import SourceId
from ..ports import RegulatorySourcePort
from .base import BundledSnapshotAdapter
from .efsa import EfsaAdapter
from .fda_gras import FdaGrasAdapter
from .jfsa import JfsaAdapter

__all__ = [
    "EfsaAdapter",
    "FdaGrasAdapter",
    "JfsaAdapter",
    "build_default_adapters",
]


def build_default_adapters() -> list[RegulatorySourcePort]:
    """Build the default read-only source adapters.

    FDA / EFSA / JFSA are live-first with snapshot fallback.  EU / Codex /
    Japan MHLW are curated-snapshot sources: their authoritative texts are
    cited by URL, not scraped at request time.
    """

    return [
        FdaGrasAdapter(),
        EfsaAdapter(),
        JfsaAdapter(),
        BundledSnapshotAdapter(
            SourceId.US_FDA,
            license_note="U.S. Code of Federal Regulations (public domain); cited for reference only.",
        ),
        BundledSnapshotAdapter(
            SourceId.EU,
            license_note="Official EU legal text on EUR-Lex; cited for reference only.",
        ),
        BundledSnapshotAdapter(
            SourceId.CODEX,
            license_note="Codex Alimentarius text; cited for reference only.",
        ),
        BundledSnapshotAdapter(
            SourceId.JP_MHLW,
            license_note="Official Japanese MHLW/CAA publication; cited for reference only.",
        ),
    ]
