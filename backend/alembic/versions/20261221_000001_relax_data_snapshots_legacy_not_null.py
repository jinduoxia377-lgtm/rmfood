"""放宽 data_snapshots 历史行的 NOT NULL 约束（修复数据集快照写入必崩）

背景
----
``data_snapshots`` 在 ``20260502_000000_initial_schema`` 里是按**行级审计快照**
建的：``table_name`` / ``record_id`` / ``snapshot_data`` 三列均 ``NOT NULL``，
索引 ``ix_data_snapshots_table_name (table_name, record_id)``。

后来 ``app/models/system.py`` 的 ``DataSnapshot`` 把它改成了**数据集级同步快照**
（``snapshot_id`` / ``source_db`` / ``total_records`` / ``checksum`` / ``metadata``
/ ``is_active``），新列靠 ``create_all`` 漂移补进了库，但**历史的三列 NOT NULL
从未放宽**。模型里没有这三列，所以 ORM 生成的 INSERT 永远不带它们：

    INSERT INTO data_snapshots
        (snapshot_id, source_db, total_records, checksum, metadata, is_active, created_at)
    ...

PostgreSQL 直接拒绝：

    null value in column "table_name" of relation "data_snapshots" violates
    not-null constraint

影响：``TCMSPClient.sync_herbs``（tcmsp_client.py:780）与
``DFBPClient.sync_peptides``（dfbp_client.py:325）的快照写入 **100% 失败**，
``auto_sync`` 定时任务因此每轮都抛 ``IntegrityError``（曾导致后端进程退出）。
表内 0 行，说明该功能从未成功写过一个快照。

本次迁移
--------
只放宽这三列的 ``NOT NULL``（**不删列**，避免动到可能有外部工具依赖的历史列）：

- ``table_name``   ``NOT NULL`` → 可空
- ``record_id``    ``NOT NULL`` → 可空
- ``snapshot_data````NOT NULL`` → 可空

列类型/默认值/索引一律不动，``ix_data_snapshots_table_name`` 保留（可空列上
仍然可用，只是不再约束新行）。模型侧无需改动：放宽后 ORM 的 INSERT 即可通过，
且历史行级快照若要恢复写入，也只需继续显式给这三列赋值。

注：表内 0 行，故本迁移无数据回填、无数据丢失风险。

Revision ID: 20261221_000001
Revises: 20261218_000001 (add_news_tables, 当前文件链 head)
Create Date: 2026-12-21
"""
import sqlalchemy as sa

from alembic import op

revision = "20261221_000001"
down_revision = "20261218_000001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 逐列放宽：只动 nullable，类型与索引保持不变。
    op.alter_column(
        "data_snapshots",
        "table_name",
        existing_type=sa.String(length=100),
        nullable=True,
    )
    op.alter_column(
        "data_snapshots",
        "record_id",
        existing_type=sa.Integer(),
        nullable=True,
    )
    op.alter_column(
        "data_snapshots",
        "snapshot_data",
        existing_type=sa.JSON(),
        nullable=True,
    )


def downgrade() -> None:
    # 恢复原状前必须保证没有 NULL 行，否则 PostgreSQL 会拒绝（这正是本迁移要解决的
    # 场景，所以 downgrade 只在「已经清掉数据集级快照」时可用）。
    op.alter_column(
        "data_snapshots",
        "snapshot_data",
        existing_type=sa.JSON(),
        nullable=False,
    )
    op.alter_column(
        "data_snapshots",
        "record_id",
        existing_type=sa.Integer(),
        nullable=False,
    )
    op.alter_column(
        "data_snapshots",
        "table_name",
        existing_type=sa.String(length=100),
        nullable=False,
    )
