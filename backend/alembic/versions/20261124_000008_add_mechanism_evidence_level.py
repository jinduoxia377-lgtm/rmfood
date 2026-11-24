"""机理证据等级置信列（方案A·第C部分：诚实标注，非填充）

新增 bioactive_peptides.mechanism_evidence_level 列：机理证据等级三档受控码。
目的：把"6.6% 有机理文本、其余空"造成的误读，转成全库统一、诚实的置信标注，
让用户分清"机理已有文献记载"vs"仅确认功能类别、机理待验证"。

三档（纯派生自已有列，零幻觉、不引入外部来源）：
- LIT_MECHANISM  : mechanism_of_action 非空（现有 765 行）——机理已有文献记载
                   （多为功能性机理标签串如 "ACE inhibitory, antihypertensive"，
                     非序列特异分子机理句；764/765 带 literature_doi）
- FUNCTION_ONLY  : 机理空但 function_type 有值（10895 行）——仅确认功能类别，
                   具体分子机理待序列特异文献验证
- UNKNOWN        : 机理与功能皆无（当前 0 行）——功能与机理均未记录

诚实边界：本列只对已有事实分级，不补任何新机理/疾病值。B 类泛化名/短序列
不做任何反推（mechanism_of_action 仍 NULL 的保持 NULL）。

数据由回填脚本 scripts/enrich_mechanism_evidence_level.py 确定性写入，本迁移只加列。

revision: 20261124_000008
down_revision: 20261124_000007
"""
import sqlalchemy as sa

from alembic import op

revision = "20261124_000008"
down_revision = "20261124_000007"
branch_labels = None
depends_on = None


def _has_column(table: str, col: str) -> bool:
    insp = sa.inspect(op.get_bind())
    return col in [c["name"] for c in insp.get_columns(table)]


def upgrade() -> None:
    if not _has_column("bioactive_peptides", "mechanism_evidence_level"):
        op.add_column(
            "bioactive_peptides",
            sa.Column("mechanism_evidence_level", sa.String(24), nullable=True,
                      comment="机理证据等级(可空)：LIT_MECHANISM(文献记载机理)/"
                              "FUNCTION_ONLY(仅确认功能类别,机理待验证)/UNKNOWN(功能与机理均未记录)；"
                              "纯派生自有列,零幻觉诚实标注"),
        )
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_bioactive_peptides_mech_evidence_level "
        "ON bioactive_peptides (mechanism_evidence_level)"
    )


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS idx_bioactive_peptides_mech_evidence_level")
    if _has_column("bioactive_peptides", "mechanism_evidence_level"):
        op.drop_column("bioactive_peptides", "mechanism_evidence_level")
