"""莱茵新闻模型结构测试（03-backend.md §1.2 / §1.3）

只校验「表结构契约」：表名、字段集合、索引/唯一约束、外键 ondelete、枚举成员。
不依赖业务数据，可在空库上运行（DB 存在性用 information_schema 断言）。
"""
from __future__ import annotations

import pytest
from sqlalchemy import String

from app.models.base import Base, BaseModel, SoftDeleteMixin
from app.models.enums import NewsStatus, UserRole
from app.models.news import (
    NewsArticle,
    NewsArticleTag,
    NewsCategory,
)

NEWS_TABLES = {
    "news_categories",
    "news_tags",
    "news_article_tags",
    "news_articles",
    "news_article_translations",
    "news_article_revisions",
}

BASE_FIELDS = {"id", "created_at", "updated_at"}

EXPECTED_COLUMNS = {
    "news_categories": {
        "id", "code", "name", "name_en", "name_de", "description", "parent_id",
        "sort_order", "is_active", "deleted_at", "created_at", "updated_at",
    },
    "news_tags": {
        "id", "name", "slug", "name_en", "name_de", "color", "usage_count",
        "created_at", "updated_at",
    },
    "news_article_tags": {"article_id", "tag_id", "created_at"},
    "news_articles": {
        "id", "slug", "title", "subtitle", "summary", "content_markdown", "plain_text",
        "cover_image_url", "cover_image_alt", "category_id", "author_id", "reviewer_id",
        "status", "is_pinned", "pin_weight", "view_count", "word_count", "scheduled_at",
        "published_at", "offline_at", "archived_at", "reviewed_at", "review_notes",
        "published_revision_id", "seo_title", "seo_description", "seo_keywords",
        "canonical_url", "og_image_url", "source_type", "source_name", "source_url",
        "authorization_note", "disclaimer", "locale", "deleted_at", "created_at", "updated_at",
        # GEO（v1.2，迁移 20261221_000002）
        "geo_answer", "geo_takeaways", "geo_faq", "geo_citations", "geo_entities",
        "geo_target_queries",
    },
    "news_article_translations": {
        "id", "article_id", "locale", "slug", "title", "subtitle", "summary",
        "content_markdown", "plain_text", "seo_title", "seo_description", "seo_keywords",
        "is_published", "published_at", "created_at", "updated_at",
        # GEO（v1.2，迁移 20261221_000002）
        "geo_answer", "geo_takeaways", "geo_faq", "geo_citations", "geo_entities",
        "geo_target_queries",
        # 机器翻译元数据（v1.3，迁移 20261222_000003）
        "mt_provider", "mt_model", "mt_generated_at", "mt_reviewed_at", "mt_reviewed_by",
    },
    "news_article_revisions": {
        "id", "article_id", "version_no", "status_snapshot", "snapshot", "editor_id",
        "change_note", "created_at", "updated_at",
    },
}


def test_news_tables_registered_in_metadata():
    """6 张表必须进 Base.metadata（alembic env.py 与运行时 mapper 都依赖导出）。"""
    assert NEWS_TABLES <= set(Base.metadata.tables)


@pytest.mark.parametrize("table_name", sorted(EXPECTED_COLUMNS))
def test_columns_match_documented_spec(table_name: str):
    """字段集合严格等于文档；多一个字段（自创）或少一个字段都会失败。"""
    table = Base.metadata.tables[table_name]
    assert set(table.columns.keys()) == EXPECTED_COLUMNS[table_name]


def test_articles_and_categories_use_base_model_and_soft_delete():
    """文章与分类：BaseModel（id/created_at/updated_at）+ SoftDeleteMixin（deleted_at）。"""
    for model in (NewsArticle, NewsCategory):
        assert issubclass(model, BaseModel)
        assert issubclass(model, SoftDeleteMixin)
        assert "deleted_at" in Base.metadata.tables[model.__tablename__].columns


def test_join_table_uses_composite_primary_key_without_id():
    """news_article_tags 按文档使用 (article_id, tag_id) 复合主键（唯一例外，不挂 BaseModel）。"""
    assert not issubclass(NewsArticleTag, BaseModel)
    table = Base.metadata.tables["news_article_tags"]
    assert [column.name for column in table.primary_key.columns] == ["article_id", "tag_id"]
    assert "id" not in table.columns


def test_status_columns_are_varchar_without_pg_enum_or_check():
    """状态列是 String(20)、存枚举 value；不建 PG 原生枚举、不建 CHECK 约束。"""
    status_column = Base.metadata.tables["news_articles"].columns["status"]
    assert isinstance(status_column.type, String)
    assert status_column.type.length == 20
    check_constraints = [
        constraint
        for constraint in Base.metadata.tables["news_articles"].constraints
        if constraint.__class__.__name__ == "CheckConstraint"
    ]
    assert check_constraints == []


def test_key_indexes_exist_with_documented_names():
    """文档要求的索引（slug 唯一、状态+发布时间、分类、置顶+排序、定时部分索引等）。"""
    expected = {
        "news_articles": {
            "uq_news_articles_slug",
            "ix_news_articles_status",
            "ix_news_articles_status_published",
            "ix_news_articles_category_status",
            "ix_news_articles_pin",
            "ix_news_articles_author",
            "ix_news_articles_scheduled",
            "ix_news_articles_deleted_at",
        },
        "news_categories": {
            "uq_news_categories_code",
            "ix_news_categories_parent",
            "ix_news_categories_active_sort",
            "ix_news_categories_deleted_at",
        },
        "news_tags": {"uq_news_tags_name", "uq_news_tags_slug"},
        "news_article_translations": {
            "uq_news_tr_article_locale",
            "uq_news_tr_locale_slug",
            "ix_news_tr_article",
        },
        "news_article_tags": {"ix_news_article_tags_tag"},
        "news_article_revisions": {"uq_news_rev_article_version", "ix_news_rev_article"},
    }
    for table_name, names in expected.items():
        table = Base.metadata.tables[table_name]
        actual = {index.name for index in table.indexes}
        unique_constraints = {c.name for c in table.constraints if c.__class__.__name__ == "UniqueConstraint"}
        assert names <= (actual | unique_constraints), f"{table_name} 缺少索引: {names - (actual | unique_constraints)}"

    slug_index = next(
        index
        for index in Base.metadata.tables["news_articles"].indexes
        if index.name == "uq_news_articles_slug"
    )
    assert slug_index.unique is True

    scheduled_index = next(
        index
        for index in Base.metadata.tables["news_articles"].indexes
        if index.name == "ix_news_articles_scheduled"
    )
    assert scheduled_index.dialect_options["postgresql"]["where"] is not None


def test_foreign_keys_ondelete_semantics():
    """外键 ondelete：分类 SET NULL、译文/标签关联/修订 CASCADE。"""
    article_table = Base.metadata.tables["news_articles"]
    fks = {fk.parent.name: fk for fk in article_table.foreign_keys}
    assert fks["category_id"].ondelete == "SET NULL"
    assert fks["author_id"].ondelete == "SET NULL"
    assert fks["reviewer_id"].ondelete == "SET NULL"
    assert fks["published_revision_id"].ondelete == "SET NULL"

    translation_fk = next(iter(Base.metadata.tables["news_article_translations"].foreign_keys))
    assert translation_fk.ondelete == "CASCADE"
    revision_fks = {
        fk.parent.name: fk for fk in Base.metadata.tables["news_article_revisions"].foreign_keys
    }
    assert revision_fks["article_id"].ondelete == "CASCADE"


def test_enums():
    """6 态状态机 + UserRole.EDITOR（零迁移新增，users.role 是 VARCHAR）。"""
    assert [status.value for status in NewsStatus] == [
        "draft", "pending_review", "scheduled", "published", "offline", "archived",
    ]
    assert UserRole.EDITOR.value == "editor"
    assert UserRole("editor") is UserRole.EDITOR


@pytest.mark.asyncio
async def test_tables_exist_in_database():
    """本地开发库确实存在 6 张表（迁移已执行）。"""
    from sqlalchemy import inspect

    from app.core.database.session import get_engine

    async with get_engine().connect() as connection:
        tables = await connection.run_sync(lambda sync_conn: set(inspect(sync_conn).get_table_names()))
    assert NEWS_TABLES <= tables
