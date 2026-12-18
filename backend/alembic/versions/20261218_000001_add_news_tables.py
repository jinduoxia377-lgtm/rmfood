"""新增莱茵新闻（Rhein News）6 张表

背景（docs/news/03-backend.md §1.2 / §7.1）:
- 官网新增第 6 个导航栏目「莱茵新闻」→ ``/news``（三语镜像 ``/en/news``、``/de/news``），
  后端独立建域，**不复用** ``/api/v1/articles``（那是内存里的 3 条健康知识假数据）。
- 6 表：``news_categories`` / ``news_tags`` / ``news_article_tags`` /
  ``news_articles`` / ``news_article_translations`` / ``news_article_revisions``。
- 文章组（中文 canonical 工作副本，6 态状态机）+ 语言版本（en/de 独立 slug 与独立发布）
  + 发布快照（修订/回滚）。正文只存 Markdown（裁决 D8：后端不渲染 HTML）。

本次迁移:
- 建 6 表 + 文档要求的索引（slug 唯一、状态+发布时间、分类+状态、置顶+排序、
  定时发布部分索引等）。
- ``news_articles.published_revision_id`` 与 ``news_article_revisions.article_id``
  构成循环外键：先建两表，再用 ALTER TABLE 补 ``fk_news_articles_published_revision``。
- 状态列 ``String(20)`` 存枚举 value，**不建 PG 枚举、不建 CHECK 约束**
  （沿用 ``formulas.status`` 现状，``UserRole.EDITOR`` 同理零迁移）。

Revision ID: 20261218_000001
Revises: 20261203_000001 (add_formula_analysis_columns, 当前文件链 head)
Create Date: 2026-12-18
"""
import sqlalchemy as sa

from alembic import op

revision = "20261218_000001"
down_revision = "20261203_000001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # ── 1. 分类（5 个固定分类，三语名）──────────────────────────────
    op.create_table(
        "news_categories",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("code", sa.String(length=50), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("name_en", sa.String(length=100), nullable=True),
        sa.Column("name_de", sa.String(length=100), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("parent_id", sa.BigInteger(), nullable=True),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_news_categories"),
        sa.UniqueConstraint("code", name="uq_news_categories_code"),
        sa.ForeignKeyConstraint(
            ["parent_id"], ["news_categories.id"],
            name="fk_news_categories_parent_id_news_categories",
            ondelete="SET NULL",
        ),
    )
    op.create_index("ix_news_categories_parent", "news_categories", ["parent_id"])
    op.create_index(
        "ix_news_categories_active_sort", "news_categories", ["is_active", "sort_order"]
    )
    op.create_index("ix_news_categories_deleted_at", "news_categories", ["deleted_at"])

    # ── 2. 标签（受控词表；硬删除，关联 CASCADE）─────────────────────
    op.create_table(
        "news_tags",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("name", sa.String(length=50), nullable=False),
        sa.Column("slug", sa.String(length=60), nullable=False),
        sa.Column("name_en", sa.String(length=50), nullable=True),
        sa.Column("name_de", sa.String(length=50), nullable=True),
        sa.Column("color", sa.String(length=20), nullable=True),
        sa.Column("usage_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_news_tags"),
        sa.UniqueConstraint("name", name="uq_news_tags_name"),
        sa.UniqueConstraint("slug", name="uq_news_tags_slug"),
    )

    # ── 3. 文章组（中文 canonical 工作副本，6 态）────────────────────
    # 注意：published_revision_id 的外键在 news_article_revisions 建完后补（循环外键）
    op.create_table(
        "news_articles",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("slug", sa.String(length=200), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("subtitle", sa.String(length=300), nullable=True),
        sa.Column("summary", sa.String(length=500), nullable=True),
        sa.Column("content_markdown", sa.Text(), nullable=False),
        sa.Column("plain_text", sa.Text(), nullable=False, server_default=""),
        sa.Column("cover_image_url", sa.String(length=500), nullable=True),
        sa.Column("cover_image_alt", sa.String(length=200), nullable=True),
        sa.Column("category_id", sa.BigInteger(), nullable=True),
        sa.Column("author_id", sa.BigInteger(), nullable=True),
        sa.Column("reviewer_id", sa.BigInteger(), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="draft"),
        sa.Column("is_pinned", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("pin_weight", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("view_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("word_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("scheduled_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("offline_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("review_notes", sa.Text(), nullable=True),
        sa.Column("published_revision_id", sa.BigInteger(), nullable=True),
        sa.Column("seo_title", sa.String(length=200), nullable=True),
        sa.Column("seo_description", sa.String(length=500), nullable=True),
        sa.Column("seo_keywords", sa.JSON(), nullable=True),
        sa.Column("canonical_url", sa.String(length=500), nullable=True),
        sa.Column("og_image_url", sa.String(length=500), nullable=True),
        sa.Column("source_type", sa.String(length=20), nullable=False, server_default="original"),
        sa.Column("source_name", sa.String(length=200), nullable=True),
        sa.Column("source_url", sa.String(length=500), nullable=True),
        sa.Column("authorization_note", sa.String(length=500), nullable=True),
        sa.Column("disclaimer", sa.Text(), nullable=True),
        sa.Column("locale", sa.String(length=10), nullable=False, server_default="zh-CN"),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_news_articles"),
        sa.ForeignKeyConstraint(
            ["category_id"], ["news_categories.id"],
            name="fk_news_articles_category_id_news_categories", ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["author_id"], ["users.id"],
            name="fk_news_articles_author_id_users", ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["reviewer_id"], ["users.id"],
            name="fk_news_articles_reviewer_id_users", ondelete="SET NULL",
        ),
    )
    op.create_index("uq_news_articles_slug", "news_articles", ["slug"], unique=True)
    op.create_index("ix_news_articles_status", "news_articles", ["status"])
    op.execute(
        "CREATE INDEX ix_news_articles_status_published "
        "ON news_articles (status, published_at DESC NULLS LAST)"
    )
    op.create_index(
        "ix_news_articles_category_status", "news_articles", ["category_id", "status"]
    )
    op.execute(
        "CREATE INDEX ix_news_articles_pin "
        "ON news_articles (is_pinned DESC, pin_weight DESC, published_at DESC NULLS LAST)"
    )
    op.create_index("ix_news_articles_author", "news_articles", ["author_id"])
    op.create_index(
        "ix_news_articles_scheduled",
        "news_articles",
        ["scheduled_at"],
        postgresql_where=sa.text("status = 'scheduled'"),
    )
    op.create_index("ix_news_articles_deleted_at", "news_articles", ["deleted_at"])

    # ── 4. 语言版本（en / de，独立 slug + 独立发布）──────────────────
    op.create_table(
        "news_article_translations",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("article_id", sa.BigInteger(), nullable=False),
        sa.Column("locale", sa.String(length=10), nullable=False),
        sa.Column("slug", sa.String(length=200), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("subtitle", sa.String(length=300), nullable=True),
        sa.Column("summary", sa.String(length=500), nullable=True),
        sa.Column("content_markdown", sa.Text(), nullable=False),
        sa.Column("plain_text", sa.Text(), nullable=False, server_default=""),
        sa.Column("seo_title", sa.String(length=200), nullable=True),
        sa.Column("seo_description", sa.String(length=500), nullable=True),
        sa.Column("seo_keywords", sa.JSON(), nullable=True),
        sa.Column("is_published", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_news_article_translations"),
        sa.UniqueConstraint("article_id", "locale", name="uq_news_tr_article_locale"),
        sa.UniqueConstraint("locale", "slug", name="uq_news_tr_locale_slug"),
        sa.ForeignKeyConstraint(
            ["article_id"], ["news_articles.id"],
            name="fk_news_article_translations_article_id_news_articles",
            ondelete="CASCADE",
        ),
    )
    op.create_index("ix_news_tr_article", "news_article_translations", ["article_id"])

    # ── 5. 文章-标签关联（复合主键，双向 CASCADE）───────────────────
    op.create_table(
        "news_article_tags",
        sa.Column("article_id", sa.BigInteger(), nullable=False),
        sa.Column("tag_id", sa.BigInteger(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("article_id", "tag_id", name="pk_news_article_tags"),
        sa.ForeignKeyConstraint(
            ["article_id"], ["news_articles.id"],
            name="fk_news_article_tags_article_id_news_articles", ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["tag_id"], ["news_tags.id"],
            name="fk_news_article_tags_tag_id_news_tags", ondelete="CASCADE",
        ),
    )
    op.create_index("ix_news_article_tags_tag", "news_article_tags", ["tag_id"])

    # ── 6. 修订快照（不可变）────────────────────────────────────────
    op.create_table(
        "news_article_revisions",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("article_id", sa.BigInteger(), nullable=False),
        sa.Column("version_no", sa.Integer(), nullable=False),
        sa.Column("status_snapshot", sa.String(length=20), nullable=False),
        sa.Column("snapshot", sa.JSON(), nullable=False),
        sa.Column("editor_id", sa.BigInteger(), nullable=True),
        sa.Column("change_note", sa.String(length=500), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_news_article_revisions"),
        sa.UniqueConstraint("article_id", "version_no", name="uq_news_rev_article_version"),
        sa.ForeignKeyConstraint(
            ["article_id"], ["news_articles.id"],
            name="fk_news_article_revisions_article_id_news_articles", ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["editor_id"], ["users.id"],
            name="fk_news_article_revisions_editor_id_users", ondelete="SET NULL",
        ),
    )
    op.create_index("ix_news_rev_article", "news_article_revisions", ["article_id"])

    # ── 7. 循环外键：文章 → 当前线上版本（后置 ALTER）────────────────
    op.create_foreign_key(
        "fk_news_articles_published_revision",
        "news_articles",
        "news_article_revisions",
        ["published_revision_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint(
        "fk_news_articles_published_revision", "news_articles", type_="foreignkey"
    )
    # 逆序 drop（先删引用方）
    op.drop_index("ix_news_rev_article", table_name="news_article_revisions")
    op.drop_table("news_article_revisions")

    op.drop_index("ix_news_article_tags_tag", table_name="news_article_tags")
    op.drop_table("news_article_tags")

    op.drop_index("ix_news_tr_article", table_name="news_article_translations")
    op.drop_table("news_article_translations")

    op.drop_index("ix_news_articles_deleted_at", table_name="news_articles")
    op.drop_index("ix_news_articles_scheduled", table_name="news_articles")
    op.drop_index("ix_news_articles_author", table_name="news_articles")
    op.drop_index("ix_news_articles_pin", table_name="news_articles")
    op.drop_index("ix_news_articles_category_status", table_name="news_articles")
    op.drop_index("ix_news_articles_status_published", table_name="news_articles")
    op.drop_index("ix_news_articles_status", table_name="news_articles")
    op.drop_index("uq_news_articles_slug", table_name="news_articles")
    op.drop_table("news_articles")

    op.drop_table("news_tags")

    op.drop_index("ix_news_categories_deleted_at", table_name="news_categories")
    op.drop_index("ix_news_categories_active_sort", table_name="news_categories")
    op.drop_index("ix_news_categories_parent", table_name="news_categories")
    op.drop_table("news_categories")
