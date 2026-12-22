"""莱茵新闻增加 GEO（生成式引擎优化）字段

背景（docs/news 后续迭代）
------------------------
「莱茵新闻」需要为 AI 搜索 / 生成式引擎提供结构化内容：直接答案、要点、
FAQ、引用、实体与内部目标查询。中文 canonical 文章与 en/de 译文都需要
独立维护这些字段，故在 ``news_articles`` 与 ``news_article_translations``
上各增加 6 个**可空**列（不改动既有列与索引）：

- ``geo_answer``          Text    NULL  直接答案
- ``geo_takeaways``       JSON    NULL  要点 string[]
- ``geo_faq``             JSON    NULL  FAQ [{question, answer}]
- ``geo_citations``       JSON    NULL  引用 [{title, url, publisher?}]
- ``geo_entities``        JSON    NULL  实体 string[]
- ``geo_target_queries``  JSON    NULL  目标查询 string[]（仅内部，不公开）

本迁移只加列，历史行全部为 NULL；downgrade 逐列删除，完全可逆。

Revision ID: 20261221_000002
Revises: 20261221_000001 (relax_data_snapshots_legacy_not_null)
Create Date: 2026-12-21
"""
import sqlalchemy as sa

from alembic import op

revision = "20261221_000002"
down_revision = "20261221_000001"
branch_labels = None
depends_on = None

#: (列名, 类型, 注释) —— 两张表结构完全一致
_GEO_COLUMNS = (
    ("geo_answer", sa.Text(), "GEO 直接答案（≤2000）"),
    ("geo_takeaways", sa.JSON(), "GEO 要点: string[]"),
    ("geo_faq", sa.JSON(), "GEO FAQ: [{question, answer}]"),
    ("geo_citations", sa.JSON(), "GEO 引用: [{title, url, publisher?}]"),
    ("geo_entities", sa.JSON(), "GEO 实体: string[]"),
    ("geo_target_queries", sa.JSON(), "GEO 目标查询: string[]（仅内部，不公开）"),
)

_TABLES = ("news_articles", "news_article_translations")


def upgrade() -> None:
    for table in _TABLES:
        for name, type_, comment in _GEO_COLUMNS:
            op.add_column(
                table,
                sa.Column(name, type_, nullable=True, comment=comment),
            )


def downgrade() -> None:
    for table in _TABLES:
        for name, _type, _comment in _GEO_COLUMNS:
            op.drop_column(table, name)
