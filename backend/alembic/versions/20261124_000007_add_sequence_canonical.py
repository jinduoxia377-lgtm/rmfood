"""P2 序列规范化层（规范 v2.0 §2，解决 G1/G6）

新增 bioactive_peptides.sequence_canonical 列：规范化单字母大写序列。
- 三字母连字符(Pro-Cys-Pro)→单字母(PCP)；Hyp→O(羟脯氨酸统一映射)
- 纯单字母→大写保留
- 商品名/修饰肽(GHK-Cu/Matrixyl/Ser(P)等非标准token)→保持 NULL(不可规范化，保留原 sequence)
原 sequence 列完全不动（可回滚）。

数据由回填脚本写入，本迁移只加列 + 索引。

revision: 20261124_000007
down_revision: 20261124_000006
"""
import sqlalchemy as sa

from alembic import op

revision = "20261124_000007"
down_revision = "20261124_000006"
branch_labels = None
depends_on = None


def _has_column(table: str, col: str) -> bool:
    insp = sa.inspect(op.get_bind())
    return col in [c["name"] for c in insp.get_columns(table)]


def upgrade() -> None:
    if not _has_column("bioactive_peptides", "sequence_canonical"):
        op.add_column(
            "bioactive_peptides",
            sa.Column("sequence_canonical", sa.String(500), nullable=True,
                      comment="规范化单字母大写序列(可空,NULL=商品名/修饰肽不可规范化)；"
                              "三字母→单字母(Hyp→O)，原 sequence 保留。规范 v2.0 §2"),
        )
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_bioactive_peptides_sequence_canonical "
        "ON bioactive_peptides (sequence_canonical)"
    )


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS idx_bioactive_peptides_sequence_canonical")
    if _has_column("bioactive_peptides", "sequence_canonical"):
        op.drop_column("bioactive_peptides", "sequence_canonical")
