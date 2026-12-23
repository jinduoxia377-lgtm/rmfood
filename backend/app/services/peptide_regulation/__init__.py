"""食源活性多肽国际法规参考域（只读）。

与 ``international_regulation`` 平级：只回答「某物质在某辖区适用哪条法规」，
不参与配方合规判定。
"""

from app.services.peptide_regulation.domain import (
    Category,
    Jurisdiction,
    PeptideSubstance,
    Provenance,
    RegulatoryEntry,
    Route,
    Status,
)
from app.services.peptide_regulation.seed import SeedBundle, load_seed
from app.services.peptide_regulation.service import (
    PeptideRegulationService,
    SubstanceView,
    SyncReport,
)
from app.services.peptide_regulation.sql_store import SqlSubstanceStore, build_store

__all__ = [
    "Category",
    "Jurisdiction",
    "PeptideRegulationService",
    "PeptideSubstance",
    "Provenance",
    "RegulatoryEntry",
    "Route",
    "SeedBundle",
    "SqlSubstanceStore",
    "Status",
    "SubstanceView",
    "SyncReport",
    "build_store",
    "load_seed",
]
