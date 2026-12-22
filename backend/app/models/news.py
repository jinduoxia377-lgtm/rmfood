"""莱茵新闻（Rhein News）领域模型 —— 6 张表

权威依据
--------
- ``docs/news/03-backend.md`` §1.2（表结构 DDL 级权威）+ §2.1（6 态状态机）
- ``docs/news/01-product.md`` §4（字段与枚举的语义来源）
- ``docs/news/00-方案总览.md`` §4（跨文档裁决：6 态、offline→410、三语回退）

表清单
------
1. ``news_categories``            5 个固定分类（三语名，软删除）
2. ``news_tags``                  受控标签词表（硬删除，关联 CASCADE）
3. ``news_article_tags``          文章-标签多对多（复合主键）
4. ``news_articles``              中文 canonical 工作副本（6 态状态机，软删除）
5. ``news_article_translations``  en/de 语言版本（独立 slug + 独立发布）
6. ``news_article_revisions``     不可变快照（发布/下线/归档/回滚留痕）

实现约定（与文档的差异已在交付简报中列明）
------------------------------------------
- 全部模型继承 ``BaseModel``（自动 ``id`` / ``created_at`` / ``updated_at``）；
  文章与分类额外挂 ``SoftDeleteMixin``（``deleted_at`` 可空 + 索引）。
- ``news_article_tags`` 是唯一例外：按文档使用 ``(article_id, tag_id)`` 复合主键，
  因此直接继承 ``Base`` 而非 ``BaseModel``（否则会多出一个 ``id`` 主键）。
- 状态列沿用 ``formulas.status`` 的现状：``String(20)`` 存枚举 value，
  **不建 PG 原生枚举、不建 CHECK 约束**（应用层用 ``NewsStatus`` 校验）。
- 正文只存 Markdown（``content_markdown``），服务端不渲染 HTML（裁决 D8）。
- ``news_articles.published_revision_id`` 与 ``news_article_revisions.article_id``
  构成循环外键，故该外键使用 ``use_alter=True``（迁移里在两张表建完后补约束）。
"""
from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .base import Base, BaseModel, SoftDeleteMixin
from .enums import NewsStatus
from .utils import now_utc_mapped


class NewsCategory(SoftDeleteMixin, BaseModel):
    """新闻分类（5 个固定分类：company/product/regulation/research/events）"""

    __tablename__ = "news_categories"

    code: Mapped[str] = mapped_column(
        String(50), nullable=False, comment="分类 code（公开筛选用）: company/product/regulation/research/events"
    )
    name: Mapped[str] = mapped_column(String(100), nullable=False, comment="中文名")
    name_en: Mapped[Optional[str]] = mapped_column(String(100), comment="英文名")
    name_de: Mapped[Optional[str]] = mapped_column(String(100), comment="德文名")
    description: Mapped[Optional[str]] = mapped_column(Text, comment="分类说明（SEO）")
    parent_id: Mapped[Optional[int]] = mapped_column(
        BigInteger,
        ForeignKey("news_categories.id", ondelete="SET NULL"),
        comment="父分类（两级结构预留）",
    )
    sort_order: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0", comment="导航排序"
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true"), comment="停用不删"
    )

    __table_args__ = (
        UniqueConstraint("code", name="uq_news_categories_code"),
        Index("ix_news_categories_parent", "parent_id"),
        Index("ix_news_categories_active_sort", "is_active", "sort_order"),
    )

    def __repr__(self) -> str:
        return f"<NewsCategory(id={self.id}, code={self.code!r})>"


class NewsTag(BaseModel):
    """新闻标签（受控词表，≤5 个/篇；硬删除，关联 CASCADE）"""

    __tablename__ = "news_tags"

    name: Mapped[str] = mapped_column(String(50), nullable=False, comment="中文名（公开 tags: string[] 用它）")
    slug: Mapped[str] = mapped_column(String(60), nullable=False, comment="拼音 slug（筛选参数用）")
    name_en: Mapped[Optional[str]] = mapped_column(String(50))
    name_de: Mapped[Optional[str]] = mapped_column(String(50))
    color: Mapped[Optional[str]] = mapped_column(String(20), default="#6366f1", comment="展示色")
    usage_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0", comment="已发布文章数（发布/下线增量维护）"
    )

    __table_args__ = (
        UniqueConstraint("name", name="uq_news_tags_name"),
        UniqueConstraint("slug", name="uq_news_tags_slug"),
    )

    def __repr__(self) -> str:
        return f"<NewsTag(id={self.id}, slug={self.slug!r})>"


class NewsArticleTag(Base):
    """文章-标签关联（复合主键，双向 CASCADE）

    唯一不继承 ``BaseModel`` 的新闻表：文档要求 ``(article_id, tag_id)`` 复合主键。
    """

    __tablename__ = "news_article_tags"

    article_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("news_articles.id", ondelete="CASCADE"), primary_key=True
    )
    tag_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("news_tags.id", ondelete="CASCADE"), primary_key=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=now_utc_mapped
    )

    __table_args__ = (
        # 复合主键已覆盖 (article_id, tag_id)；按 tag 反查需要单独索引
        Index("ix_news_article_tags_tag", "tag_id"),
    )


class NewsArticle(SoftDeleteMixin, BaseModel):
    """新闻文章组（中文 canonical 工作副本 + 6 态状态机）

    中文正文是本表唯一内容真源；en/de 译文在 ``news_article_translations``。
    """

    __tablename__ = "news_articles"

    slug: Mapped[str] = mapped_column(
        String(200), nullable=False, comment="中文 canonical slug；公开 /news/{slug}（已发布后不可改）"
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    subtitle: Mapped[Optional[str]] = mapped_column(String(300))
    summary: Mapped[Optional[str]] = mapped_column(String(500), comment="列表摘要 + meta description 兜底")
    content_markdown: Mapped[str] = mapped_column(Text, nullable=False, comment="唯一内容真源（Markdown）")
    plain_text: Mapped[str] = mapped_column(
        Text, nullable=False, default="", server_default="", comment="Markdown 去标签后的纯文本（q 的 ILIKE 用）"
    )
    cover_image_url: Mapped[Optional[str]] = mapped_column(String(500))
    cover_image_alt: Mapped[Optional[str]] = mapped_column(String(200))
    category_id: Mapped[Optional[int]] = mapped_column(
        BigInteger, ForeignKey("news_categories.id", ondelete="SET NULL")
    )
    author_id: Mapped[Optional[int]] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="SET NULL"), comment="作者/编辑"
    )
    reviewer_id: Mapped[Optional[int]] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="SET NULL"), comment="审核人"
    )
    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=NewsStatus.DRAFT.value,
        server_default=NewsStatus.DRAFT.value,
        comment="NewsStatus: draft/pending_review/scheduled/published/offline/archived",
    )
    is_pinned: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    pin_weight: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0", comment="置顶组内权重（越大越靠前）"
    )
    view_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0", comment="API 字段 views"
    )
    word_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0", comment="阅读时长 readingMinutes 的输入"
    )
    scheduled_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), comment="status='scheduled' 时必填"
    )
    published_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), comment="公开排序键"
    )
    offline_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    archived_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    reviewed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    review_notes: Mapped[Optional[str]] = mapped_column(Text, comment="驳回/下线原因（管理端可见，不公开）")
    published_revision_id: Mapped[Optional[int]] = mapped_column(
        BigInteger,
        ForeignKey(
            "news_article_revisions.id",
            ondelete="SET NULL",
            use_alter=True,
            name="fk_news_articles_published_revision",
        ),
        comment="当前线上版本（循环外键，迁移里后置 ALTER 添加）",
    )
    seo_title: Mapped[Optional[str]] = mapped_column(String(200))
    seo_description: Mapped[Optional[str]] = mapped_column(String(500))
    seo_keywords: Mapped[Optional[list]] = mapped_column(JSON, comment="seo.keywords: string[]")
    # ── GEO（生成式引擎优化）字段；geo_target_queries 仅内部使用，不公开 ──
    geo_answer: Mapped[Optional[str]] = mapped_column(Text, comment="GEO 直接答案（≤2000）")
    geo_takeaways: Mapped[Optional[list]] = mapped_column(JSON, comment="GEO 要点: string[]")
    geo_faq: Mapped[Optional[list]] = mapped_column(JSON, comment="GEO FAQ: [{question, answer}]")
    geo_citations: Mapped[Optional[list]] = mapped_column(
        JSON, comment="GEO 引用: [{title, url, publisher?}]"
    )
    geo_entities: Mapped[Optional[list]] = mapped_column(JSON, comment="GEO 实体: string[]")
    geo_target_queries: Mapped[Optional[list]] = mapped_column(
        JSON, comment="GEO 目标查询: string[]（仅内部，不公开）"
    )
    canonical_url: Mapped[Optional[str]] = mapped_column(String(500))
    og_image_url: Mapped[Optional[str]] = mapped_column(String(500))
    source_type: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="original",
        server_default="original",
        comment="original/reprint/translation（转载需 authorization_note）",
    )
    source_name: Mapped[Optional[str]] = mapped_column(String(200))
    source_url: Mapped[Optional[str]] = mapped_column(String(500))
    authorization_note: Mapped[Optional[str]] = mapped_column(
        String(500), comment="转载授权备注（source_type=reprint 时必填）"
    )
    disclaimer: Mapped[Optional[str]] = mapped_column(Text, comment="免责声明（健康内容合规）")
    locale: Mapped[str] = mapped_column(
        String(10), nullable=False, default="zh-CN", server_default="zh-CN", comment="canonical 语言，固定 zh-CN"
    )

    # ── 关系（服务层一律用显式 SELECT，不做异步懒加载）──
    category: Mapped[Optional["NewsCategory"]] = relationship("NewsCategory")
    tags: Mapped[list["NewsTag"]] = relationship("NewsTag", secondary="news_article_tags")
    translations: Mapped[list["NewsArticleTranslation"]] = relationship(
        "NewsArticleTranslation",
        back_populates="article",
        cascade="all, delete-orphan",
    )
    revisions: Mapped[list["NewsArticleRevision"]] = relationship(
        "NewsArticleRevision",
        back_populates="article",
        cascade="all, delete-orphan",
        foreign_keys="NewsArticleRevision.article_id",
    )

    __table_args__ = (
        Index("uq_news_articles_slug", "slug", unique=True),
        Index("ix_news_articles_status", "status"),
        Index("ix_news_articles_status_published", "status", text("published_at DESC NULLS LAST")),
        Index("ix_news_articles_category_status", "category_id", "status"),
        Index(
            "ix_news_articles_pin",
            text("is_pinned DESC"),
            text("pin_weight DESC"),
            text("published_at DESC NULLS LAST"),
        ),
        Index("ix_news_articles_author", "author_id"),
        Index(
            "ix_news_articles_scheduled",
            "scheduled_at",
            postgresql_where=text("status = 'scheduled'"),
        ),
    )

    def __repr__(self) -> str:
        return f"<NewsArticle(id={self.id}, slug={self.slug!r}, status={self.status!r})>"


class NewsArticleTranslation(BaseModel):
    """新闻语言版本（en / de；中文 canonical 在 ``news_articles``）"""

    __tablename__ = "news_article_translations"

    article_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("news_articles.id", ondelete="CASCADE"), nullable=False
    )
    locale: Mapped[str] = mapped_column(String(10), nullable=False, comment="en / de")
    slug: Mapped[str] = mapped_column(String(200), nullable=False, comment="本地化 slug（UNIQUE(locale, slug)）")
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    subtitle: Mapped[Optional[str]] = mapped_column(String(300))
    summary: Mapped[Optional[str]] = mapped_column(String(500))
    content_markdown: Mapped[str] = mapped_column(Text, nullable=False)
    plain_text: Mapped[str] = mapped_column(Text, nullable=False, default="", server_default="")
    seo_title: Mapped[Optional[str]] = mapped_column(String(200))
    seo_description: Mapped[Optional[str]] = mapped_column(String(500))
    seo_keywords: Mapped[Optional[list]] = mapped_column(JSON)
    # ── GEO（生成式引擎优化）字段；geo_target_queries 仅内部使用，不公开 ──
    geo_answer: Mapped[Optional[str]] = mapped_column(Text, comment="GEO 直接答案（≤2000）")
    geo_takeaways: Mapped[Optional[list]] = mapped_column(JSON, comment="GEO 要点: string[]")
    geo_faq: Mapped[Optional[list]] = mapped_column(JSON, comment="GEO FAQ: [{question, answer}]")
    geo_citations: Mapped[Optional[list]] = mapped_column(
        JSON, comment="GEO 引用: [{title, url, publisher?}]"
    )
    geo_entities: Mapped[Optional[list]] = mapped_column(JSON, comment="GEO 实体: string[]")
    geo_target_queries: Mapped[Optional[list]] = mapped_column(
        JSON, comment="GEO 目标查询: string[]（仅内部，不公开）"
    )
    is_published: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
        comment="译文单独发布（英/德只发布人工审核版本）",
    )
    published_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))

    # ── 机器翻译（MT）元数据：机器稿必须人工校订后才能发布 ──
    mt_provider: Mapped[Optional[str]] = mapped_column(
        String(40), comment="机器翻译提供方"
    )
    mt_model: Mapped[Optional[str]] = mapped_column(String(120), comment="机器翻译模型名")
    mt_generated_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), comment="机器翻译生成时间；NULL=纯人工撰写"
    )
    mt_reviewed_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), comment="人工校订时间；NULL 且已生成=待审"
    )
    mt_reviewed_by: Mapped[Optional[int]] = mapped_column(
        BigInteger, comment="人工校订人 users.id（不建外键）"
    )

    article: Mapped["NewsArticle"] = relationship(
        "NewsArticle", back_populates="translations", foreign_keys=[article_id]
    )

    @property
    def mt_status(self) -> Optional[str]:
        """机器翻译状态：``None`` 人工撰写 / ``pending_review`` 待审 / ``reviewed`` 已校订。"""
        if self.mt_generated_at is None:
            return None
        return "reviewed" if self.mt_reviewed_at is not None else "pending_review"

    @property
    def is_machine_translated(self) -> bool:
        return self.mt_generated_at is not None

    __table_args__ = (
        UniqueConstraint("article_id", "locale", name="uq_news_tr_article_locale"),
        UniqueConstraint("locale", "slug", name="uq_news_tr_locale_slug"),
        Index("ix_news_tr_article", "article_id"),
    )

    def __repr__(self) -> str:
        return f"<NewsArticleTranslation(article_id={self.article_id}, locale={self.locale!r})>"


class NewsArticleRevision(BaseModel):
    """新闻修订快照（不可变；发布/下线/归档/回滚各生成 1 个）"""

    __tablename__ = "news_article_revisions"

    article_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("news_articles.id", ondelete="CASCADE"), nullable=False
    )
    version_no: Mapped[int] = mapped_column(Integer, nullable=False, comment="从 1 递增（UNIQUE(article_id, version_no)）")
    status_snapshot: Mapped[str] = mapped_column(String(20), nullable=False)
    snapshot: Mapped[dict] = mapped_column(
        JSON, nullable=False, comment="title/summary/content_markdown/cover/category/tags/seo/source/word_count"
    )
    editor_id: Mapped[Optional[int]] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="SET NULL")
    )
    change_note: Mapped[Optional[str]] = mapped_column(String(500))

    article: Mapped["NewsArticle"] = relationship(
        "NewsArticle", back_populates="revisions", foreign_keys=[article_id]
    )

    __table_args__ = (
        UniqueConstraint("article_id", "version_no", name="uq_news_rev_article_version"),
        Index("ix_news_rev_article", "article_id"),
    )

    def __repr__(self) -> str:
        return f"<NewsArticleRevision(article_id={self.article_id}, version_no={self.version_no})>"


__all__ = [
    "NewsCategory",
    "NewsTag",
    "NewsArticleTag",
    "NewsArticle",
    "NewsArticleTranslation",
    "NewsArticleRevision",
]
