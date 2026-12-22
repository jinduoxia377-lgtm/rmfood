"""食源活性多肽目录图片映射表

背景
----
`/peptide-dictionary` 的图片字段只存在前端知识库 JSON 里（路径字符串），
采集来源、渲染模式、文件哈希无处可查。本迁移新增
``peptide_catalog_images``，把「辞条编号 → 品名 → 1:1/4:3 路径 → 来源 URL →
哈希」落到数据库，供后台与审计使用。

幂等：``catalog_item_code`` 唯一，同步脚本按 ON CONFLICT 更新。

Revision ID: 20261222_000004
Revises: 20261222_000003
Create Date: 2026-12-22
"""

import sqlalchemy as sa

from alembic import op

revision = "20261222_000004"
down_revision = "20261222_000003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "peptide_catalog_images",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("catalog_item_code", sa.String(length=16), nullable=False, comment="辞条编号 LP-01…LP-60"),
        sa.Column("catalog_item_name", sa.String(length=120), nullable=False, comment="辞条中文名"),
        sa.Column("category_id", sa.String(length=32), nullable=False, comment="来源分类 milk/plant/animal/aquatic/other"),
        sa.Column("stem", sa.String(length=160), nullable=False, comment="图片文件基名（品名）"),
        sa.Column(
            "image_1x1_path",
            sa.String(length=255),
            nullable=False,
            comment="1:1 页面图站内路径 /peptides/<品名>_1x1.webp",
        ),
        sa.Column(
            "image_4x3_path",
            sa.String(length=255),
            nullable=False,
            comment="4:3 hero 图站内路径 /peptides/<品名>_4x3.webp",
        ),
        sa.Column("source_url", sa.Text(), nullable=True, comment="采集页地址"),
        sa.Column("source_title", sa.Text(), nullable=True, comment="采集页标题（厂商自述）"),
        sa.Column(
            "source_kind",
            sa.String(length=24),
            nullable=False,
            server_default="web_product",
            comment="来源类型：vendor_product / web_product / representative",
        ),
        sa.Column("render_mode", sa.String(length=16), nullable=True, comment="渲染模式 white / key"),
        sa.Column("sha256_1x1", sa.String(length=64), nullable=True, comment="1:1 文件 SHA256"),
        sa.Column(
            "collected_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
            comment="采集时间",
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_peptide_catalog_images"),
    )
    op.create_index(
        "uq_peptide_catalog_images_code",
        "peptide_catalog_images",
        ["catalog_item_code"],
        unique=True,
    )


def downgrade() -> None:
    op.drop_index("uq_peptide_catalog_images_code", table_name="peptide_catalog_images")
    op.drop_table("peptide_catalog_images")
