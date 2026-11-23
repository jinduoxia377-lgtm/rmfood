"""回滚 P1 冗余：来源蛋白受控化已由 peptide_type_code 承载（既往会话 v1.0 D1）.

清理本次误建的冗余：
1. 删除 source_protein_class 维度的 20 个词表行（与既有 peptide_type 码语义重复：
   HEME≈ALB / SYN=SYNTHETIC / ROE=FISH-ROE / MOLLUSK 已存在 / 其余亚基冗余）；
   这些行 0 引用（source_protein_code 回填从未执行），删除安全。
2. 删除 bioactive_peptides.source_protein_code 列 + FK + 索引（重复 peptide_type_code）。
保留：peptide_type_categories.uniprot_accession 列（供 P2 UniProt 锚定，无害）。

revision: 20261124_000006
down_revision: 20261124_000005
"""
import sqlalchemy as sa

from alembic import op

revision = "20261124_000006"
down_revision = "20261124_000005"
branch_labels = None
depends_on = None

DIM = "source_protein_class"


def _has_column(table: str, col: str) -> bool:
    insp = sa.inspect(op.get_bind())
    return col in [c["name"] for c in insp.get_columns(table)]


def _has_fk(table: str, fk_name: str) -> bool:
    insp = sa.inspect(op.get_bind())
    return any(f.get("name") == fk_name for f in insp.get_foreign_keys(table))


def upgrade() -> None:
    # 前置校验：source_protein_class 行 0 引用才删（防误删被引用码）
    bind = op.get_bind()
    referenced = bind.execute(sa.text(
        "SELECT count(*) FROM bioactive_peptides WHERE source_protein_code IS NOT NULL"
    )).scalar()
    if referenced:
        raise RuntimeError(f"source_protein_code 有 {referenced} 行引用，不可回滚")

    # 1) 删冗余词表行（先删子码再删父码，防自引用；本表 parent_code 无 FK，顺序不强制）
    bind.execute(sa.text(
        "DELETE FROM peptide_type_categories WHERE dimension = :d"), {"d": DIM})

    # 2) 删 FK + 索引 + 列
    if _has_fk("bioactive_peptides", "fk_bioactive_peptides_source_protein_class"):
        op.drop_constraint("fk_bioactive_peptides_source_protein_class",
                           "bioactive_peptides", type_="foreignkey")
    op.execute("DROP INDEX IF EXISTS idx_bioactive_peptides_source_protein_code")
    if _has_column("bioactive_peptides", "source_protein_code"):
        op.drop_column("bioactive_peptides", "source_protein_code")


def downgrade() -> None:
    # downgrade 重建列+FK（词表行需重新 seed，此处只建结构）
    if not _has_column("bioactive_peptides", "source_protein_code"):
        op.add_column(
            "bioactive_peptides",
            sa.Column("source_protein_code", sa.String(64), nullable=True))
    if not _has_fk("bioactive_peptides", "fk_bioactive_peptides_source_protein_class"):
        op.create_foreign_key(
            "fk_bioactive_peptides_source_protein_class",
            "bioactive_peptides", "peptide_type_categories",
            ["source_protein_code"], ["code"], ondelete="SET NULL")
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_bioactive_peptides_source_protein_code "
        "ON bioactive_peptides (source_protein_code)")
