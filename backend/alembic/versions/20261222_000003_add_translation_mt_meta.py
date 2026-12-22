"""新闻译文：机器翻译（MT）元数据

背景
----
译文可以由 LLM 自动生成（en / de），但机器翻译稿**必须人工校订后才能发布**。
为了把这件事做成可审计的状态，而不是一句提示文案，给
``news_article_translations`` 增加 5 个**可空**列（不改动既有列与索引）：

- ``mt_provider``      VARCHAR(40)    机器翻译提供方
- ``mt_model``         VARCHAR(120)   机器翻译模型名
- ``mt_generated_at``  TIMESTAMPTZ    机器翻译生成时间（NULL = 纯人工撰写）
- ``mt_reviewed_at``   TIMESTAMPTZ    人工校订时间
- ``mt_reviewed_by``   BIGINT         人工校订人 users.id（不建外键，与审计日志解耦）

派生状态见 ``NewsArticleTranslation.mt_status``：

- ``None``           人工撰写，不涉及 MT
- ``pending_review`` 机器生成、尚未校订 → 发布接口返回 409
- ``reviewed``       机器生成且已校订 → 可发布

本迁移只加列，历史行全部为 NULL（视为人工撰写）；downgrade 逐列删除，完全可逆。

Revision ID: 20261222_000003
Revises: 20261221_000002 (add_news_geo_fields)
Create Date: 2026-12-22
"""

import sqlalchemy as sa

from alembic import op

revision = "20261222_000003"
down_revision = "20261221_000002"
branch_labels = None
depends_on = None

#: (列名, 类型, 注释)
_MT_COLUMNS = (
    ("mt_provider", sa.String(length=40), "机器翻译提供方（openai/deepseek/...）"),
    ("mt_model", sa.String(length=120), "机器翻译模型名"),
    ("mt_generated_at", sa.DateTime(timezone=True), "机器翻译生成时间；NULL=纯人工撰写"),
    ("mt_reviewed_at", sa.DateTime(timezone=True), "人工校订时间；NULL 且已生成=待审"),
    ("mt_reviewed_by", sa.BigInteger(), "人工校订人 users.id（不建外键）"),
)


def upgrade() -> None:
    for name, type_, comment in _MT_COLUMNS:
        op.add_column(
            "news_article_translations",
            sa.Column(name, type_, nullable=True, comment=comment),
        )


def downgrade() -> None:
    for name, _type, _comment in reversed(_MT_COLUMNS):
        op.drop_column("news_article_translations", name)
