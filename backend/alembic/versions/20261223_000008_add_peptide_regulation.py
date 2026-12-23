"""新增食源活性多肽国际法规参考表（物质级）

背景
----
用户在「国际监管资料」Tab 中要求把食源活性多肽做全（胶原蛋白肽、大豆肽等），
而原有 ``international_regulatory_records`` 只到法规条文级，无法回答
「某个多肽物质在欧盟/美国/日本分别是什么状态」。本迁移新增两张表：

- ``peptide_substances``：物质级目录；
- ``peptide_regulatory_entries``：物质 × 辖区 × 监管路径 的状态行，
  每条都带 ``official_url`` 与 ``evidence_quote``。

两表均为只读参考数据，不参与配方合规判定。

Revision ID: 20261223_000008
Revises: 20261222_000007
Create Date: 2026-12-23
"""

import sqlalchemy as sa

from alembic import op

revision = "20261223_000008"
down_revision = "20261222_000007"
branch_labels = None
depends_on = None

_SUBSTANCES = "peptide_substances"
_ENTRIES = "peptide_regulatory_entries"


def upgrade() -> None:
    op.create_table(
        _SUBSTANCES,
        sa.Column("code", sa.String(length=64), primary_key=True),
        sa.Column("name_zh", sa.String(length=128), nullable=False),
        sa.Column("name_en", sa.String(length=128), nullable=False),
        sa.Column(
            "category",
            sa.String(length=32),
            nullable=False,
            comment="collagen / plant / dairy / aquatic / egg / medicinal_homology / other",
        ),
        sa.Column("synonyms", sa.JSON(), nullable=True),
        sa.Column("source_protein", sa.String(length=256), nullable=True),
        sa.Column("typical_mw", sa.String(length=64), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("content_hash", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_peptide_substances_category", _SUBSTANCES, ["category"])

    op.create_table(
        _ENTRIES,
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column(
            "substance_code",
            sa.String(length=64),
            sa.ForeignKey(f"{_SUBSTANCES}.code", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("jurisdiction", sa.String(length=16), nullable=False),
        sa.Column("route", sa.String(length=32), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("legal_basis", sa.String(length=256), nullable=False),
        sa.Column("official_url", sa.Text(), nullable=False),
        sa.Column("evidence_quote", sa.Text(), nullable=False),
        sa.Column("evidence_summary", sa.Text(), nullable=False),
        sa.Column("details", sa.JSON(), nullable=True),
        sa.Column("retrieval_method", sa.String(length=32), nullable=False),
        sa.Column("retrieved_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("source_version", sa.String(length=64), nullable=False),
        sa.Column("license_note", sa.String(length=512), nullable=False),
        sa.Column("content_hash", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint(
            "substance_code",
            "jurisdiction",
            "route",
            "status",
            name="uq_peptide_entry_scope",
        ),
    )
    op.create_index(
        "ix_peptide_entries_substance", _ENTRIES, ["substance_code"]
    )
    op.create_index(
        "ix_peptide_entries_jurisdiction", _ENTRIES, ["jurisdiction"]
    )
    op.create_index("ix_peptide_entries_route", _ENTRIES, ["route"])


def downgrade() -> None:
    op.drop_table(_ENTRIES)
    op.drop_table(_SUBSTANCES)
