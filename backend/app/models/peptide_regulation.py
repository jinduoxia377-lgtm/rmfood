"""食源活性多肽国际法规参考表（物质级 + 辖区状态）。

定位
----
只回答「某个多肽物质在某个辖区适用哪条法规、处于什么状态」，
不回答「这个配方合不合规」。它**不参与配方合规判定**，也不得被
compliance / formula 代码导入。

字段口径
--------
- ``peptide_substances``：物质级目录（不是序列级）。``code`` 为稳定主键。
- ``peptide_regulatory_entries``：物质 × 辖区 × 监管路径 的一条状态。
  唯一键 ``(substance_code, jurisdiction, route, status)``，同步幂等写入。
- ``official_url`` / ``evidence_quote``：官方链接与原文摘录，二者缺一不可。
- ``retrieval_method``：固定 ``curated_citation``（人工核对官方文本后录入）。
"""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import (
    JSON,
    BigInteger,
    DateTime,
    ForeignKey,
    Index,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base
from app.models.utils import now_utc_mapped


class PeptideSubstanceRecord(Base):
    """一个多肽物质（物质级）。"""

    __tablename__ = "peptide_substances"

    code: Mapped[str] = mapped_column(
        String(64), primary_key=True, comment="稳定 slug，如 collagen-peptide"
    )
    name_zh: Mapped[str] = mapped_column(String(128), nullable=False)
    name_en: Mapped[str] = mapped_column(String(128), nullable=False)
    category: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        index=True,
        comment="collagen / plant / dairy / aquatic / egg / medicinal_homology / other",
    )
    synonyms: Mapped[list] = mapped_column(JSON, default=list, comment="同义词 JSON 数组")
    source_protein: Mapped[str | None] = mapped_column(String(256))
    typical_mw: Mapped[str | None] = mapped_column(String(64))
    notes: Mapped[str | None] = mapped_column(Text)
    content_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc_mapped)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_utc_mapped, onupdate=now_utc_mapped
    )


class PeptideRegulatoryEntry(Base):
    """物质 × 辖区 × 监管路径 的一条法规状态。"""

    __tablename__ = "peptide_regulatory_entries"
    __table_args__ = (
        UniqueConstraint(
            "substance_code",
            "jurisdiction",
            "route",
            "status",
            name="uq_peptide_entry_scope",
        ),
        Index("ix_peptide_entries_substance", "substance_code"),
        Index("ix_peptide_entries_jurisdiction", "jurisdiction"),
        Index("ix_peptide_entries_route", "route"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    substance_code: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("peptide_substances.code", ondelete="CASCADE"),
        nullable=False,
    )
    jurisdiction: Mapped[str] = mapped_column(
        String(16), nullable=False, comment="eu / us / jp / codex"
    )
    route: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        comment="novel_food / health_claim / gras / ndi / functional_claims / food_medicinal",
    )
    status: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        comment="authorised / not_authorised / listed / notified / required / framework_only",
    )
    legal_basis: Mapped[str] = mapped_column(String(256), nullable=False)
    official_url: Mapped[str] = mapped_column(Text, nullable=False)
    evidence_quote: Mapped[str] = mapped_column(Text, nullable=False)
    evidence_summary: Mapped[str] = mapped_column(Text, nullable=False)
    details: Mapped[dict] = mapped_column(JSON, default=dict)
    retrieval_method: Mapped[str] = mapped_column(String(32), nullable=False)
    retrieved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    source_version: Mapped[str] = mapped_column(String(64), nullable=False)
    license_note: Mapped[str] = mapped_column(String(512), nullable=False)
    content_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc_mapped)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_utc_mapped, onupdate=now_utc_mapped
    )
