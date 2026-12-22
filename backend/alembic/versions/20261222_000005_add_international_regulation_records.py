"""国际监管资料只读参考表

背景
----
FDA GRAS / EFSA / JFSA 的监管资料只作**参考展示**，不参与配方合规判定。
此前这些资料只存在于适配器与内置快照 JSON 中，采集来源、原文链接、采集方式
与内容哈希无处可查。本迁移新增 ``international_regulatory_records``，把
「来源 → 编号 → 物质 → 结论 → 原文 → 采集证据」落到数据库，供后台与审计使用。

幂等：``(source, external_id)`` 唯一（``uq_intl_reg_records_source_extid``），
同步按 ON CONFLICT 更新，可重复调用。

Revision ID: 20261222_000005
Revises: 20261222_000004
Create Date: 2026-12-22
"""

import sqlalchemy as sa

from alembic import op

revision = "20261222_000005"
down_revision = "20261222_000004"
branch_labels = None
depends_on = None

_TABLE = "international_regulatory_records"

_INDEXES = (
    ("ix_international_regulatory_records_source", ["source"]),
    ("ix_international_regulatory_records_external_id", ["external_id"]),
    ("ix_international_regulatory_records_substance", ["substance"]),
)


def upgrade() -> None:
    op.create_table(
        _TABLE,
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column(
            "source",
            sa.String(length=32),
            nullable=False,
            comment="来源标识 fda_gras / efsa / jfsa",
        ),
        sa.Column(
            "external_id",
            sa.String(length=128),
            nullable=False,
            comment="来源侧编号",
        ),
        sa.Column(
            "record_type",
            sa.String(length=48),
            nullable=False,
            comment="文档类型 gras_notice / efsa_opinion / jfsa_risk_assessment",
        ),
        sa.Column("title", sa.Text(), nullable=False, comment="标题"),
        sa.Column(
            "substance",
            sa.String(length=255),
            nullable=True,
            comment="主要物质名",
        ),
        sa.Column(
            "substance_synonyms",
            sa.JSON(),
            nullable=False,
            comment="物质同义词列表",
        ),
        sa.Column(
            "cas_number",
            sa.String(length=32),
            nullable=True,
            comment="CAS 登记号",
        ),
        sa.Column(
            "status",
            sa.String(length=64),
            nullable=False,
            comment="监管状态",
        ),
        sa.Column(
            "decision_date",
            sa.Date(),
            nullable=True,
            comment="决定/发布日期",
        ),
        sa.Column("summary", sa.Text(), nullable=False, comment="结论摘要"),
        sa.Column(
            "details",
            sa.JSON(),
            nullable=False,
            comment="来源侧原始结构化细节",
        ),
        sa.Column("source_url", sa.Text(), nullable=False, comment="原文链接"),
        sa.Column(
            "retrieval_method",
            sa.String(length=32),
            nullable=False,
            comment="采集方式 live / bundled_snapshot",
        ),
        sa.Column(
            "retrieved_at",
            sa.DateTime(timezone=True),
            nullable=False,
            comment="采集时间",
        ),
        sa.Column(
            "source_version",
            sa.String(length=64),
            nullable=True,
            comment="来源版本号",
        ),
        sa.Column(
            "license_note",
            sa.Text(),
            nullable=True,
            comment="许可/引用备注",
        ),
        sa.Column(
            "content_hash",
            sa.String(length=64),
            nullable=False,
            comment="实质内容 SHA-256",
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name=f"pk_{_TABLE}"),
        sa.UniqueConstraint(
            "source",
            "external_id",
            name="uq_intl_reg_records_source_extid",
        ),
    )
    for index_name, columns in _INDEXES:
        op.create_index(index_name, _TABLE, columns)


def downgrade() -> None:
    for index_name, _columns in reversed(_INDEXES):
        op.drop_index(index_name, table_name=_TABLE)
    op.drop_table(_TABLE)
