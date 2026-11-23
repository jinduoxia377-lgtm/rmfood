"""add peptide_type_categories + bioactive_peptides.peptide_type_code (食源性多肽类型规范 v1)

Revision ID: 20261123_000001
Revises: 20261111_000002
Create Date: 2026-11-23

背景:
    bioactive_peptides(约 7887 行)只有 sequence/source_protein(自由文本)/activity_type 等
    字段，没有任何正式的「多肽类型」受控维度。前端 PeptidesTab 用写死的 CATEGORY_OPTIONS
    从 source_protein 字符串硬凑「品类」下拉，且把**成分级名**(Collagen)与**分子级名**
    (β-Casein)混在同一筛选维度——这是现状混筛的根因(缺 L1/L2 两层分级 + 缺类型受控维度)。

    本迁移落地《食源性多肽类型规范 v1》§5.1 推荐的**方案A**，**只建结构、不写任何分类内容数据**：
    - 新建受控词表 peptide_type_categories：承载 L2 序列级肽的正交分类维度(本期 D1 来源蛋白分类)。
      BigInt PK + String64 code(unique+index，作 FK 目标) + name_cn/name_en/parent_code(层级,
      本期全 NULL)/dimension(默认 'peptide_type')/definition/examples/sort_order/is_active(软停用)/
      source 元数据。词表内容由 data-curation 的 seed 脚本填充，本迁移**不插入任何行**。
    - 主表 bioactive_peptides 加可空列 peptide_type_code VARCHAR(64)：NULL=未分类。
      用 **code 作 FK(非 id)**：可读、与既有 String 过滤维度(activity_type/source_protein)对称，
      前端 select 直接用 code；ON DELETE SET NULL 保证删词不级联删肽。

    回填(7887 行，绝不猜)由 Batch 脚本 backend/scripts/backfill_peptide_type_code.py
    (dry-run 默认 + --apply 守卫)执行，仅回填 261 行 literature_confirmed，本迁移只负责加结构。

幂等性（ADR-007）:
    - 表：information_schema.tables 判定(_has_table)，已存在则跳过 CREATE TABLE。
    - 列：information_schema.columns 判定(_has_column)，已存在则跳过 ADD COLUMN。
    - FK：information_schema.table_constraints 判定(_has_fk)，已存在则跳过 ADD CONSTRAINT。
    - 索引：CREATE INDEX IF NOT EXISTS。
    全流程可重入：重复 upgrade 不报错、不重复建对象。

可回滚:
    downgrade 全部删**本迁移新增对象**：先删 FK → 删主表索引 → 删 peptide_type_code 列 →
    删 peptide_type_categories 表(含其 3 索引随表级联删除)。不触既有 sequence/activity_type/
    activity_value/literature_doi 等任何数据列，与 20261109_000002 同级安全。

锁表风险:
    ADD COLUMN 为 PG 事务性元数据 DDL，7887 行小表毫秒级；CREATE TABLE / CREATE INDEX 均为
    新对象，不重写既有行。普通 CREATE INDEX 即可(既有索引迁移已论证 ~7.6k 行无需 CONCURRENTLY)，
    不影响常驻后端的现有查询。建议低峰执行。
"""
import sqlalchemy as sa

from alembic import op

revision = "20261123_000001"
down_revision = "20261111_000002"
branch_labels = None
depends_on = None


def _has_table(bind, table) -> bool:
    insp = sa.inspect(bind)
    return insp.has_table(table)


def _has_column(bind, table, column) -> bool:
    insp = sa.inspect(bind)
    return column in [c["name"] for c in insp.get_columns(table)]


def _has_fk(bind, table, fk_name) -> bool:
    insp = sa.inspect(bind)
    return fk_name in [fk["name"] for fk in insp.get_foreign_keys(table)]


def upgrade() -> None:
    bind = op.get_bind()

    # 1) 建受控词表（幂等）
    if not _has_table(bind, "peptide_type_categories"):
        op.create_table(
            "peptide_type_categories",
            sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
            sa.Column("code", sa.String(64), nullable=False, comment="稳定业务码，作 FK 目标"),
            sa.Column("name_cn", sa.String(120), nullable=False, comment="中文名：胶原蛋白肽"),
            sa.Column("name_en", sa.String(120), nullable=True, comment="英文名：Collagen-derived peptide"),
            sa.Column("parent_code", sa.String(64), nullable=True, comment="层级父码（本期全 NULL，留扩展）"),
            sa.Column(
                "dimension",
                sa.String(40),
                nullable=False,
                server_default="peptide_type",
                comment="正交维度标识：peptide_type/chain_length/origin_kingdom/structural_feature",
            ),
            sa.Column("definition", sa.Text(), nullable=True, comment="分类学描述（不含化学断言）"),
            sa.Column("examples", sa.Text(), nullable=True, comment="描述性示例（非序列数据）"),
            sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0", comment="排序权重"),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true"), comment="软停用，保护 FK 引用"),
            sa.Column("source", sa.String(50), nullable=False, server_default="curated", comment="数据来源"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("code", name="uq_peptide_type_categories_code"),
        )

    # 2) 词表索引（幂等；code 已有 unique 约束，仍按规范补显式索引）
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_peptide_type_categories_code "
        "ON peptide_type_categories (code)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_peptide_type_categories_dimension "
        "ON peptide_type_categories (dimension)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_peptide_type_categories_parent "
        "ON peptide_type_categories (parent_code)"
    )

    # 3) 主表加 peptide_type_code 列（幂等，可空，NULL=未分类）
    if not _has_column(bind, "bioactive_peptides", "peptide_type_code"):
        op.add_column(
            "bioactive_peptides",
            sa.Column(
                "peptide_type_code",
                sa.String(64),
                nullable=True,
                comment="多肽类型业务码(可空,NULL=未分类)；ON DELETE SET NULL",
            ),
        )

    # 4) 加 FK（幂等，ON DELETE SET NULL：删词不级联删肽）
    if not _has_fk(bind, "bioactive_peptides", "fk_bioactive_peptides_peptide_type"):
        op.create_foreign_key(
            "fk_bioactive_peptides_peptide_type",
            "bioactive_peptides",
            "peptide_type_categories",
            ["peptide_type_code"],
            ["code"],
            ondelete="SET NULL",
        )

    # 5) 主表列索引（幂等）
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_bioactive_peptides_peptide_type_code "
        "ON bioactive_peptides (peptide_type_code)"
    )


def downgrade() -> None:
    bind = op.get_bind()

    # 1) 先删 FK（幂等守卫）
    if _has_fk(bind, "bioactive_peptides", "fk_bioactive_peptides_peptide_type"):
        op.drop_constraint(
            "fk_bioactive_peptides_peptide_type", "bioactive_peptides", type_="foreignkey"
        )

    # 2) 删主表索引（幂等）
    op.execute("DROP INDEX IF EXISTS idx_bioactive_peptides_peptide_type_code")

    # 3) 删主表列（新列，删除不损原肽数据；幂等守卫）
    if _has_column(bind, "bioactive_peptides", "peptide_type_code"):
        op.drop_column("bioactive_peptides", "peptide_type_code")

    # 4) 删词表（其 3 索引随表级联删除；幂等守卫）
    if _has_table(bind, "peptide_type_categories"):
        op.drop_table("peptide_type_categories")
