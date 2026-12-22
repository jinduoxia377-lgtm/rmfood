"""为国际监管资料表增加适用品类 ``topic`` 列

背景
----
用户需求聚焦「食源活性多肽」与「药食同源」两类国际法规。原表只按来源
（FDA GRAS / EFSA / JFSA）组织，无法按品类筛选。本迁移新增 ``topic``
列（peptide / homology / general）并建索引；既有记录默认 ``general``。

Revision ID: 20261222_000007
Revises: 20261222_000006
Create Date: 2026-12-22
"""

import sqlalchemy as sa

from alembic import op

revision = "20261222_000007"
down_revision = "20261222_000006"
branch_labels = None
depends_on = None

_TABLE = "international_regulatory_records"
_INDEX = "ix_international_regulatory_records_topic"


def upgrade() -> None:
    op.add_column(
        _TABLE,
        sa.Column(
            "topic",
            sa.String(length=16),
            nullable=False,
            server_default="general",
            comment="适用品类 peptide / homology / general",
        ),
    )
    op.create_index(_INDEX, _TABLE, ["topic"])


def downgrade() -> None:
    op.drop_index(_INDEX, table_name=_TABLE)
    op.drop_column(_TABLE, "topic")
