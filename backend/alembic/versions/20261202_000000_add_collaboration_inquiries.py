"""新增 collaboration_inquiries 表 — 研究合作/数据协作询价 intake

背景:
- 企业首页"研究合作 / 数据合作"表单原先仅前端收集、后端无持久化通道 →
  商务/科研团队无法在后台集中查看与分诊真实合作意向。
- 本次迁移建立独立询价队列表，仅做**中性联系登记**（研究合作，非消费者医疗
  诉求通道，不存储任何健康声明），支持:
  1. 公开、限流、幂等的 POST /api/v1/collaboration/inquiries 提交
  2. 商务/科研团队后续分诊 status=new/contacted/closed
  3. 幂等: 同一邮箱仅一条待处理(new)询价（部分唯一索引 on lower(email)）
  4. 防滥用: cooldown_until 提交级冷却 + attempt_count

本次迁移:
- 新建 collaboration_inquiries 表（12 列 + 复合/部分唯一索引）
- down_revision 指向当前 head (20261130_000001 formula_deep_integration)

Revision ID: 20261202_000000
Revises: 20261130_000001
Create Date: 2026-12-02
"""
import sqlalchemy as sa
from sqlalchemy import text

from alembic import op

revision = "20261202_000000"
down_revision = "20261130_000001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "collaboration_inquiries",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False, primary_key=True),
        # ── 联系人信息 ──
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("email", sa.String(length=200), nullable=False),
        sa.Column("organization", sa.String(length=200), nullable=True),
        sa.Column("phone", sa.String(length=40), nullable=True),
        # ── 询价内容 ──
        sa.Column("inquiry_type", sa.String(length=32), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("consent", sa.Boolean(), nullable=False, server_default=sa.false()),
        # ── 分诊状态机 ──
        sa.Column("status", sa.String(length=20), nullable=False, server_default="new"),
        # ── 冷却与防滥用 ──
        sa.Column("cooldown_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column("attempt_count", sa.SmallInteger(), nullable=False, server_default="0"),
        # ── 审计 ──
        sa.Column("ip_address", sa.String(length=64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_collaboration_inquiries_email", "collaboration_inquiries", ["email"], unique=False)
    op.create_index("ix_collaboration_inquiries_status", "collaboration_inquiries", ["status"], unique=False)
    op.create_index(
        "idx_collaboration_status_created",
        "collaboration_inquiries",
        ["status", "created_at"],
    )
    op.create_index(
        "idx_collaboration_email_status",
        "collaboration_inquiries",
        ["email", "status"],
    )
    # 部分唯一索引：同一邮箱（小写）仅一条待处理(new)询价，幂等防重复提交
    op.create_index(
        "uq_collaboration_active_email",
        "collaboration_inquiries",
        [text("lower(email)")],
        unique=True,
        postgresql_where=text("status = 'new'"),
    )


def downgrade() -> None:
    op.drop_index("uq_collaboration_active_email", table_name="collaboration_inquiries")
    op.drop_index("idx_collaboration_email_status", table_name="collaboration_inquiries")
    op.drop_index("idx_collaboration_status_created", table_name="collaboration_inquiries")
    op.drop_index("ix_collaboration_inquiries_status", table_name="collaboration_inquiries")
    op.drop_index("ix_collaboration_inquiries_email", table_name="collaboration_inquiries")
    op.drop_table("collaboration_inquiries")
