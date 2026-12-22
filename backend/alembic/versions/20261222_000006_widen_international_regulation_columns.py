"""加宽国际监管资料表的有界文本列

背景
----
JFSA 实时页面的物质名可能很长，``jfsa_external_id`` 由物质名 slug 生成；
此前 ``external_id`` 为 ``VARCHAR(128)``，个别长名会让整批 INSERT 失败
（``asyncpg.StringDataRightTruncationError: value too long for type character
varying(128)``）。

本迁移把相关列加宽到与 ``RegulatoryRecord.validate()`` 的长度上限一致：
``external_id`` 128→512、``substance`` 255→512、``status`` 64→128、
``source_version`` 64→128、``cas_number`` 32→64。加宽在 PostgreSQL 上是
元数据操作，不重写数据。

Revision ID: 20261222_000006
Revises: 20261222_000005
Create Date: 2026-12-22
"""

import sqlalchemy as sa

from alembic import op

revision = "20261222_000006"
down_revision = "20261222_000005"
branch_labels = None
depends_on = None

_TABLE = "international_regulatory_records"

#: (column, old_type, new_type, nullable)
_WIDEN = (
    ("external_id", sa.String(length=128), sa.String(length=512), False),
    ("substance", sa.String(length=255), sa.String(length=512), True),
    ("status", sa.String(length=64), sa.String(length=128), False),
    ("source_version", sa.String(length=64), sa.String(length=128), True),
    ("cas_number", sa.String(length=32), sa.String(length=64), True),
)


def upgrade() -> None:
    for column, old_type, new_type, nullable in _WIDEN:
        op.alter_column(
            _TABLE,
            column,
            existing_type=old_type,
            type_=new_type,
            existing_nullable=nullable,
        )


def downgrade() -> None:
    # 加宽不可逆：若库内已存在超过旧宽度的值，PostgreSQL 会拒绝缩窄而不是截断。
    for column, old_type, new_type, nullable in reversed(_WIDEN):
        op.alter_column(
            _TABLE,
            column,
            existing_type=new_type,
            type_=old_type,
            existing_nullable=nullable,
        )
