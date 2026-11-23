"""add review_note to food_materials (行级审校判定可存驳回理由)

Revision ID: 20261124_000002
Revises: 20261124_000001
Create Date: 2026-11-24

背景:
    PATCH /api/v1/databases/food-materials/{id}/review-status 端点接收
    { review_status, review_note } 并持久化 review_status / reviewed_by / reviewed_at，
    但 food_materials 表此前**无 review_note 列**，导致专家审校「驳回」时的驳回理由
    无处落库（端点靠 hasattr(FoodMaterial, "review_note") 守卫跳过，回显 None）。
    行级审校备注与已有的**字段级** material_field_review.review_note（逐字段校对备注，
    对行级裁决是 poor fit）语义不同，故在主表 food_materials 上新增行级 review_note 列。

    本迁移只加一列，不改任何既有列、不动 material_field_review。

幂等性（照抄 20261109_000003 的 _has_column 守卫范式，ADR-007）:
    - 列：information_schema.columns 判定，已存在则跳过 ADD COLUMN。

可回滚:
    downgrade DROP COLUMN review_note（新增列，删除不损原数据）。

锁表风险:
    ADD COLUMN TEXT NULL 为事务性 DDL，PostgreSQL 11+ 仅元数据变更、不重写表、
    不取 ACCESS EXCLUSIVE 长锁，不影响运行中后端现有查询。建议低峰执行。
"""
import sqlalchemy as sa

from alembic import op

revision = "20261124_000002"
down_revision = "20261124_000001"
branch_labels = None
depends_on = None


def _has_column(bind, table, column) -> bool:
    insp = sa.inspect(bind)
    return column in [c["name"] for c in insp.get_columns(table)]


def upgrade() -> None:
    bind = op.get_bind()
    if not _has_column(bind, "food_materials", "review_note"):
        op.add_column(
            "food_materials",
            sa.Column(
                "review_note",
                sa.Text(),
                nullable=True,
                comment="行级审校备注（驳回理由等）",
            ),
        )


def downgrade() -> None:
    bind = op.get_bind()
    if _has_column(bind, "food_materials", "review_note"):
        op.drop_column("food_materials", "review_note")
