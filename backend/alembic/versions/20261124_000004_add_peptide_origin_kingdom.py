"""add peptide origin_kingdom (食源性多肽类型规范 v1.0 · D2 来源界)

Revision ID: 20261124_000004
Revises: 20261124_000003
Create Date: 2026-11-24

背景:
    《食源性多肽类型规范 v1.0》D2「来源界」维度此前**无任何落点**。而
    bioactive_peptides.source_organism 已存 52 个拉丁学名（Bos taurus / Glycine max /
    Spirulina platensis …，7786/8451 行非空），界级归属可由学名**确定性判定**（零编造）。

    本迁移只建结构（加列 + FK + 索引），**不写任何数据**；词表行由 data-curation seed
    脚本按 dimension='origin_kingdom' 填入 peptide_type_categories，回填由派生脚本执行
    （与 D1 peptide_type_code 的落地范式一致：迁移只建列，回填另跑、绝不猜）。

    受控码（seed 计划，界/域级，taxonomically honest）：
        ANIMALIA  动物界
        PLANTAE   植物界（含绿藻 Chlorophyta，如 Chlorella）
        FUNGI     真菌界
        BACTERIA  细菌域（含蓝细菌 Cyanobacteria，如 Spirulina/Arthrospira）
        VIRUS     病毒（非细胞生物，非严格「界」，实操需归类）
    注意：蓝细菌(Spirulina/Arthrospira) 归 BACTERIA 而非 PLANTAE —— 分类学正确优先
    于「藻类」通俗归并；Chlorella 是绿藻，属 PLANTAE。

幂等性（照抄 20261124_000003 范式）:
    - 列：information_schema.columns 判定(_has_column)，已存在则跳过 ADD COLUMN。
    - FK：information_schema.table_constraints 判定(_has_fk)，已存在则跳过。
    - 索引：CREATE INDEX IF NOT EXISTS。
    可重入：重复 upgrade 不报错、不重复建对象。

可回滚:
    downgrade 依次删 FK → 索引 → 列。不触任何既有列与数据。

锁表风险:
    ADD COLUMN 为 PG 事务性元数据 DDL，8451 行小表毫秒级；普通 CREATE INDEX 即可
    (~8.4k 行无需 CONCURRENTLY)。建议低峰执行。
"""
import sqlalchemy as sa

from alembic import op

revision = "20261124_000004"
down_revision = "20261124_000003"
branch_labels = None
depends_on = None

TABLE = "bioactive_peptides"
COLUMN = "origin_kingdom"
FK_NAME = "fk_bioactive_peptides_origin_kingdom"
IDX_NAME = "idx_bioactive_peptides_origin_kingdom"


def _has_column(bind, table, column) -> bool:
    insp = sa.inspect(bind)
    return column in [c["name"] for c in insp.get_columns(table)]


def _has_fk(bind, table, fk_name) -> bool:
    insp = sa.inspect(bind)
    return fk_name in [fk["name"] for fk in insp.get_foreign_keys(table)]


def upgrade() -> None:
    bind = op.get_bind()

    if not _has_column(bind, TABLE, COLUMN):
        op.add_column(
            TABLE,
            sa.Column(
                COLUMN,
                sa.String(64),
                nullable=True,
                comment="来源界受控码(可空,NULL=未知/非生物)："
                        "ANIMALIA/PLANTAE/FUNGI/BACTERIA/VIRUS；"
                        "由 source_organism 学名确定性派生；"
                        "FK→peptide_type_categories.code ON DELETE SET NULL",
            ),
        )

    if not _has_fk(bind, TABLE, FK_NAME):
        op.create_foreign_key(
            FK_NAME,
            TABLE,
            "peptide_type_categories",
            [COLUMN],
            ["code"],
            ondelete="SET NULL",
        )

    op.execute(f"CREATE INDEX IF NOT EXISTS {IDX_NAME} ON {TABLE} ({COLUMN})")


def downgrade() -> None:
    op.execute(f"DROP INDEX IF EXISTS {IDX_NAME}")

    bind = op.get_bind()
    if _has_fk(bind, TABLE, FK_NAME):
        op.drop_constraint(FK_NAME, TABLE, type_="foreignkey")

    if _has_column(bind, TABLE, COLUMN):
        op.drop_column(TABLE, COLUMN)
