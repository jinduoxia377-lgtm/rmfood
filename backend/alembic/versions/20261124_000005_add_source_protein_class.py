"""来源蛋白受控化（规范 v2.0 §4 / §6 P1，解决 G3）

新增:
1. peptide_type_categories 新增受控维度 source_protein_class 的词表行（由 seed 脚本填充数据，本迁移只加列）
2. peptide_type_categories.uniprot_accession 列（规范要求，可空）
3. bioactive_peptides.source_protein_code 列（String 业务码，FK→peptide_type_categories.code
   WHERE dimension='source_protein_class'，ON DELETE SET NULL）
   —— 保留原 source_protein 自由文本列不动（规范 §4 保守策略：回滚安全 + 兼容既有 LIKE/EQ/前端展示）

遵循既有模式：迁移建 FK、ORM 只 comment（见 peptide_type_code / origin_kingdom）。

revision: 20261124_000005
down_revision: 20261124_000004
"""
import sqlalchemy as sa

from alembic import op

revision = "20261124_000005"
down_revision = "20261124_000004"
branch_labels = None
depends_on = None


def _has_column(table: str, col: str) -> bool:
    insp = sa.inspect(op.get_bind())
    return col in [c["name"] for c in insp.get_columns(table)]


def _has_fk(table: str, fk_name: str) -> bool:
    insp = sa.inspect(op.get_bind())
    return any(f.get("name") == fk_name for f in insp.get_foreign_keys(table))


def upgrade() -> None:
    # 1) 维表加 uniprot_accession（规范 §4 要求，可空）
    if not _has_column("peptide_type_categories", "uniprot_accession"):
        op.add_column(
            "peptide_type_categories",
            sa.Column("uniprot_accession", sa.String(32), nullable=True,
                      comment="代表性 UniProt accession（如 β-Casein 牛=P02666）；不确定为 NULL 待核"),
        )

    # 2) 主表加 source_protein_code（受控码，可空 NULL=未分类）
    if not _has_column("bioactive_peptides", "source_protein_code"):
        op.add_column(
            "bioactive_peptides",
            sa.Column("source_protein_code", sa.String(64), nullable=True,
                      comment="来源蛋白分类业务码(可空,NULL=未分类)；"
                              "FK→peptide_type_categories.code(dimension=source_protein_class) "
                              "ON DELETE SET NULL；规范 v2.0 §4 受控化，原 source_protein 自由文本保留"),
        )

    # 3) FK + 索引（幂等）
    if not _has_fk("bioactive_peptides", "fk_bioactive_peptides_source_protein_class"):
        op.create_foreign_key(
            "fk_bioactive_peptides_source_protein_class",
            "bioactive_peptides", "peptide_type_categories",
            ["source_protein_code"], ["code"], ondelete="SET NULL",
        )
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_bioactive_peptides_source_protein_code "
        "ON bioactive_peptides (source_protein_code)"
    )


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS idx_bioactive_peptides_source_protein_code")
    if _has_fk("bioactive_peptides", "fk_bioactive_peptides_source_protein_class"):
        op.drop_constraint("fk_bioactive_peptides_source_protein_class",
                           "bioactive_peptides", type_="foreignkey")
    if _has_column("bioactive_peptides", "source_protein_code"):
        op.drop_column("bioactive_peptides", "source_protein_code")
    if _has_column("peptide_type_categories", "uniprot_accession"):
        op.drop_column("peptide_type_categories", "uniprot_accession")
