"""add activity measure columns (活性肽活性度量数据模型重构 P0 · S0 加列不删列)

Revision ID: 20261124_000003
Revises: 20261124_000002
Create Date: 2026-11-24

背景:
    bioactive_peptides 现状只有 activity_type/activity_value(String)/activity_unit 等
    「自由文本活性」字段，无法表达可比较的度量语义(度量类型 IC50/Ki/EC50…、归一数值、
    归一单位、实验剂量、不确定度、功效方向)。本迁移落地《活性肽活性度量数据模型重构
    P0 方案》§3.3–§3.5 的 **S0 加列不删列**：只建结构、不写任何度量/回填数据。

    - 新建两张受控词表(结构同 peptide_type_categories，BigInt PK + String code unique 作 FK 目标)：
        peptide_measure_types：度量类型词表(IC50/Ki/EC50/MIC/MBC/PERCENT_INHIBITION/…),
            附 default_potency_direction(功效方向派生源)。
        peptide_value_units：归一单位词表(uM/mM/nM/ug.mL-1/…/PERCENT/IU.mg-1/FOLD),
            附 unit_family(CONCENTRATION/PERCENT/ENZYME/FOLD/OTHER) + to_si_factor(同族换算)。
      词表内容由 data-curation 的 seed 脚本填充，本迁移**只建表不插行**。
    - 主表 bioactive_peptides 加 measure_* 度量轴列(全部可空，NULL=未拆解/不适用，零风险)。
      唯二带 DEFAULT：potency_direction(NOT NULL DEFAULT 'UNSPECIFIED'，排序开关必须每行有值)
      与 needs_review(NOT NULL DEFAULT false)。

幂等性（ADR-007，照抄 20261123_000001 范式）:
    - 表：information_schema.tables 判定(_has_table)，已存在则跳过 CREATE TABLE。
    - 列：information_schema.columns 判定(_has_column)，已存在则跳过 ADD COLUMN。
    - FK：information_schema.table_constraints 判定(_has_fk)，已存在则跳过 ADD CONSTRAINT。
    - 索引：CREATE INDEX IF NOT EXISTS。
    全流程可重入：重复 upgrade 不报错、不重复建对象。

可回滚:
    downgrade 全部删**本迁移新增对象**：先删 3 个 FK → 删 5 个索引 → 删 measure_* 列 →
    删两张词表(其索引随表级联删除)。不触既有 sequence/activity_type/activity_value/
    activity_unit/literature_doi/provenance/evidence_note/peptide_type_code 等任何列与数据。

锁表风险:
    ADD COLUMN 为 PG 事务性元数据 DDL，8451 行小表毫秒级；CREATE TABLE / CREATE INDEX 均为
    新对象，不重写既有行。普通 CREATE INDEX 即可(~8.4k 行无需 CONCURRENTLY)，不影响常驻
    后端的现有查询。建议低峰执行。
"""
import sqlalchemy as sa

from alembic import op

revision = "20261124_000003"
down_revision = "20261124_000002"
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

    # 1) 建受控词表：度量类型（幂等；只建结构不插行，内容由 seed 脚本填充）
    if not _has_table(bind, "peptide_measure_types"):
        op.create_table(
            "peptide_measure_types",
            sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
            sa.Column("code", sa.String(40), nullable=False, comment="稳定业务码：IC50/Ki/EC50/MIC/MBC/PERCENT_INHIBITION/…，作 FK 目标"),
            sa.Column("name_cn", sa.String(120), nullable=False, comment="中文名：半数抑制浓度"),
            sa.Column("name_en", sa.String(120), nullable=True, comment="英文名：Half-maximal inhibitory concentration"),
            sa.Column("definition", sa.Text(), nullable=True, comment="度量学定义（不含活性断言）"),
            sa.Column("examples", sa.Text(), nullable=True, comment="描述性示例（非实验数据）"),
            sa.Column(
                "default_potency_direction",
                sa.String(20),
                nullable=False,
                server_default="UNSPECIFIED",
                comment="功效方向派生源：LOWER_IS_STRONGER/HIGHER_IS_STRONGER/UNSPECIFIED",
            ),
            sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0", comment="排序权重"),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true"), comment="软停用，保护 FK 引用"),
            sa.Column("source", sa.String(50), nullable=False, server_default="curated", comment="数据来源"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("code", name="uq_peptide_measure_types_code"),
        )

    # 2) 建受控词表：归一单位（幂等；只建结构不插行）
    if not _has_table(bind, "peptide_value_units"):
        op.create_table(
            "peptide_value_units",
            sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
            sa.Column("code", sa.String(24), nullable=False, comment="稳定业务码：uM/mM/nM/ug.mL-1/mg.mL-1/PERCENT/IU.mg-1/FOLD，作 FK 目标"),
            sa.Column("name_cn", sa.String(120), nullable=False, comment="中文名：微摩尔每升"),
            sa.Column(
                "unit_family",
                sa.String(20),
                nullable=False,
                server_default="OTHER",
                comment="单位族：CONCENTRATION/PERCENT/ENZYME/FOLD/OTHER",
            ),
            sa.Column("to_si_factor", sa.Numeric(20, 10), nullable=True, comment="到 SI 的换算因子（同族可比，可空）"),
            sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0", comment="排序权重"),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true"), comment="软停用，保护 FK 引用"),
            sa.Column("source", sa.String(50), nullable=False, server_default="curated", comment="数据来源"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("code", name="uq_peptide_value_units_code"),
        )

    # 3) 主表加度量轴列（幂等，全部可空；唯一二带 DEFAULT 见 potency_direction/needs_review）
    _bp_cols = [
        # (列名, Column 对象)
        (
            "measure_type",
            sa.Column("measure_type", sa.String(40), nullable=True,
                      comment="度量类型业务码(可空,NULL=未判定)：IC50/Ki/EC50/MIC/MBC/…；FK→peptide_measure_types.code ON DELETE SET NULL"),
        ),
        (
            "value_numeric",
            sa.Column("value_numeric", sa.Numeric(14, 6), nullable=True,
                      comment="归一数值(可空)；取代 activity_value(String) 的数值语义；CHECK >=0"),
        ),
        (
            "value_unit",
            sa.Column("value_unit", sa.String(24), nullable=True,
                      comment="归一单位业务码(可空,NULL=未判定)：uM/mM/nM/…/PERCENT；FK→peptide_value_units.code ON DELETE SET NULL"),
        ),
        (
            "assay_dose",
            sa.Column("assay_dose", sa.Numeric(14, 6), nullable=True,
                      comment="实验剂量数值(可空，从 '@0.5mg/mL' 解析出 0.5)"),
        ),
        (
            "assay_dose_unit",
            sa.Column("assay_dose_unit", sa.String(24), nullable=True,
                      comment="剂量单位业务码(可空，多为质量浓度)；FK→peptide_value_units.code ON DELETE SET NULL"),
        ),
        (
            "assay_substrate",
            sa.Column("assay_substrate", sa.String(80), nullable=True,
                      comment="底物/体系名(可空)：DPPH/ABTS/…（从 '%DPPH@…' 抽出）"),
        ),
        (
            "uncertainty",
            sa.Column("uncertainty", sa.Numeric(14, 6), nullable=True,
                      comment="不确定度数值(可空)：SD/SE/CI95 半宽"),
        ),
        (
            "uncertainty_type",
            sa.Column("uncertainty_type", sa.String(8), nullable=True,
                      comment="不确定度类型(可空)：SD/SE/CI95；CHECK IN"),
        ),
        (
            "function_type",
            sa.Column("function_type", sa.String(40), nullable=True,
                      comment="功能轴(可空，本期 NULL 仅预留列位；功能归并另线，未来 FK→peptide_function_types.code)"),
        ),
        (
            "measure_source",
            sa.Column("measure_source", sa.String(24), nullable=True,
                      comment="度量来源(可空)：literature/parsed_regex/derived/none；CHECK IN"),
        ),
        (
            "needs_review",
            sa.Column("needs_review", sa.Boolean(), nullable=False, server_default=sa.text("false"),
                      comment="待审标记(true=需专家/文献核对)；NOT NULL DEFAULT false"),
        ),
        (
            "measure_evidence",
            sa.Column("measure_evidence", sa.Text(), nullable=True,
                      comment="拆解依据留痕(可空)：原文片段/PMID/正则规则 id"),
        ),
        (
            "potency_direction",
            sa.Column("potency_direction", sa.String(20), nullable=False, server_default="UNSPECIFIED",
                      comment="功效方向(排序开关,必填)：LOWER_IS_STRONGER/HIGHER_IS_STRONGER/UNSPECIFIED；DEFAULT UNSPECIFIED"),
        ),
    ]
    for col_name, col in _bp_cols:
        if not _has_column(bind, "bioactive_peptides", col_name):
            op.add_column("bioactive_peptides", col)

    # 4) 加 FK（幂等，全 ON DELETE SET NULL：删词不级联删肽）
    _bp_fks = [
        (
            "fk_bp_measure_type",
            ["measure_type"],
            "peptide_measure_types",
            ["code"],
        ),
        (
            "fk_bp_value_unit",
            ["value_unit"],
            "peptide_value_units",
            ["code"],
        ),
        (
            "fk_bp_assay_dose_unit",
            ["assay_dose_unit"],
            "peptide_value_units",
            ["code"],
        ),
    ]
    for fk_name, src_cols, ref_table, ref_cols in _bp_fks:
        if not _has_fk(bind, "bioactive_peptides", fk_name):
            op.create_foreign_key(
                fk_name,
                "bioactive_peptides",
                ref_table,
                src_cols,
                ref_cols,
                ondelete="SET NULL",
            )

    # 5) 加 CHECK 约束（幂等，用 _has_column 同款判定换 _has_check；不存在才建）
    if not _has_check(bind, "bioactive_peptides", "ck_bp_value_numeric_nonneg"):
        op.create_check_constraint(
            "ck_bp_value_numeric_nonneg",
            "bioactive_peptides",
            sa.text("value_numeric IS NULL OR value_numeric >= 0"),
        )
    if not _has_check(bind, "bioactive_peptides", "ck_bp_uncertainty_type"):
        op.create_check_constraint(
            "ck_bp_uncertainty_type",
            "bioactive_peptides",
            sa.text("uncertainty_type IS NULL OR uncertainty_type IN ('SD','SE','CI95')"),
        )
    if not _has_check(bind, "bioactive_peptides", "ck_bp_measure_source"):
        op.create_check_constraint(
            "ck_bp_measure_source",
            "bioactive_peptides",
            sa.text("measure_source IS NULL OR measure_source IN ('literature','parsed_regex','derived','none')"),
        )
    if not _has_check(bind, "bioactive_peptides", "ck_bp_potency_direction"):
        op.create_check_constraint(
            "ck_bp_potency_direction",
            "bioactive_peptides",
            sa.text("potency_direction IN ('LOWER_IS_STRONGER','HIGHER_IS_STRONGER','UNSPECIFIED')"),
        )

    # 6) 词表索引（幂等；code 已有 unique 约束，仍按规范补显式索引）
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_peptide_measure_types_code "
        "ON peptide_measure_types (code)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_peptide_value_units_code "
        "ON peptide_value_units (code)"
    )

    # 7) 主表列索引（方案 §3.5 五个，幂等；needs_review 为部分索引只索引待审行）
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_bp_potency_direction "
        "ON bioactive_peptides (potency_direction)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_bp_measure_type "
        "ON bioactive_peptides (measure_type)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_bp_value_unit "
        "ON bioactive_peptides (value_unit)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_bp_measure_unit_value "
        "ON bioactive_peptides (measure_type, value_unit, value_numeric)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_bp_needs_review "
        "ON bioactive_peptides (needs_review) WHERE needs_review = true"
    )


def _has_check(bind, table, constraint_name) -> bool:
    insp = sa.inspect(bind)
    return constraint_name in [ck["name"] for ck in insp.get_check_constraints(table)]


def downgrade() -> None:
    bind = op.get_bind()

    # 1) 先删 FK（幂等守卫）
    for fk_name in ("fk_bp_measure_type", "fk_bp_value_unit", "fk_bp_assay_dose_unit"):
        if _has_fk(bind, "bioactive_peptides", fk_name):
            op.drop_constraint(fk_name, "bioactive_peptides", type_="foreignkey")

    # 2) 删 CHECK 约束（幂等守卫）
    for ck_name in (
        "ck_bp_potency_direction",
        "ck_bp_measure_source",
        "ck_bp_uncertainty_type",
        "ck_bp_value_numeric_nonneg",
    ):
        if _has_check(bind, "bioactive_peptides", ck_name):
            op.drop_constraint(ck_name, "bioactive_peptides", type_="check")

    # 3) 删主表索引（幂等；新索引，删除不损原肽数据）
    for idx_name in (
        "idx_bp_needs_review",
        "idx_bp_measure_unit_value",
        "idx_bp_value_unit",
        "idx_bp_measure_type",
        "idx_bp_potency_direction",
    ):
        op.execute(f"DROP INDEX IF EXISTS {idx_name}")

    # 4) 删主表列（新列，删除不损原肽数据；幂等守卫）
    for col_name in (
        "potency_direction",
        "measure_evidence",
        "needs_review",
        "measure_source",
        "function_type",
        "uncertainty_type",
        "uncertainty",
        "assay_substrate",
        "assay_dose_unit",
        "assay_dose",
        "value_unit",
        "value_numeric",
        "measure_type",
    ):
        if _has_column(bind, "bioactive_peptides", col_name):
            op.drop_column("bioactive_peptides", col_name)

    # 5) 删词表（其索引随表级联删除；幂等守卫）
    if _has_table(bind, "peptide_value_units"):
        op.drop_table("peptide_value_units")
    if _has_table(bind, "peptide_measure_types"):
        op.drop_table("peptide_measure_types")
