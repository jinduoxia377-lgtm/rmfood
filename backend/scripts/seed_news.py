# -*- coding: utf-8 -*-
"""莱茵新闻（Rhein News）种子数据 —— 幂等 upsert，供前端联调

依据 ``docs/news/03-backend.md`` §7.2：
- 5 个固定分类（company/product/regulation/research/events，三语名）
- 受控标签词表（01-product.md §2.5 的 15 个标签）
- 3 篇示例文章：``published``（带 en 译文，用于验证三语回退/``translations``）、
  ``draft``、``scheduled``（``scheduled_at=now+1h``，验证定时可见性与 60s 扫尾）

幂等性：按 ``news_categories.code`` / ``news_tags.slug`` / ``news_articles.slug``
upsert；文章-标签关联每次重建；``news_tags.usage_count`` 末尾按已发布文章重算。
重复执行不会产生重复行，也不会把编辑过的正文覆盖成模板（仅在字段为空时补默认值）。

运行（本地开发库，先 ``alembic upgrade head``）::

    cd backend
    .\\venv\\Scripts\\python.exe scripts\\seed_news.py

可选参数：``--dry-run`` 只打印计划不写库；``--force-content`` 用模板正文覆盖已有正文。
"""
from __future__ import annotations

import argparse
import asyncio
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

# 允许 ``python scripts/seed_news.py`` 直接运行
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import delete, func, select  # noqa: E402

from app.core.database.session import AsyncSessionLocal  # noqa: E402
from app.models.enums import NewsStatus, UserRole  # noqa: E402
from app.models.news import (  # noqa: E402
    NewsArticle,
    NewsArticleTag,
    NewsArticleTranslation,
    NewsCategory,
    NewsTag,
)
from app.models.user_model import User  # noqa: E402
from app.utils.news_safety import build_plain_text, count_words  # noqa: E402

# ── 分类（01-product.md §2.4：5 类单选，三语名）─────────────────────────
CATEGORIES = [
    {
        "code": "company",
        "name": "公司动态",
        "name_en": "Company",
        "name_de": "Unternehmen",
        "description": "莱茵分子的公司进展、团队与里程碑。",
        "sort_order": 1,
    },
    {
        "code": "product",
        "name": "产品与技术",
        "name_en": "Product & Tech",
        "name_de": "Produkt & Technik",
        "description": "平台版本、功能发布与技术能力更新。",
        "sort_order": 2,
    },
    {
        "code": "regulation",
        "name": "行业与法规",
        "name_en": "Industry & Regulation",
        "name_de": "Branche & Regulierung",
        "description": "食品法规、标准解读与合规提示。",
        "sort_order": 3,
    },
    {
        "code": "research",
        "name": "科研与合作",
        "name_en": "Research & Collaboration",
        "name_de": "Forschung & Kooperation",
        "description": "科研合作、论文与数据共建进展。",
        "sort_order": 4,
    },
    {
        "code": "events",
        "name": "活动与公告",
        "name_en": "Events & Notices",
        "name_de": "Veranstaltungen & Hinweise",
        "description": "峰会、培训、招聘与公告。",
        "sort_order": 5,
    },
]

# ── 受控标签（01-product.md §2.5，≤5 个/篇）──────────────────────────────
TAGS = [
    ("药食同源", "yaoshi-tongyuan", "Food-Herb Homology", "Nahrung-Heilkraut"),
    ("活性肽", "huoxing-tai", "Bioactive Peptides", "Bioaktive Peptide"),
    ("配方设计", "peifang-sheji", "Formulation", "Rezeptur"),
    ("合规", "hegui", "Compliance", "Compliance"),
    ("标签", "biaoqian", "Labeling", "Kennzeichnung"),
    ("新原料", "xinyuanliao", "Novel Ingredients", "Neue Zutaten"),
    ("白名单", "baimingdan", "Whitelist", "Positivliste"),
    ("版本发布", "banben-fabu", "Release", "Release"),
    ("数据更新", "shuju-gengxin", "Data Update", "Datenupdate"),
    ("算法", "suanfa", "Algorithm", "Algorithmus"),
    ("知识图谱", "zhishi-tupu", "Knowledge Graph", "Wissensgraph"),
    ("合作", "hezuo", "Partnership", "Partnerschaft"),
    ("会议", "huiyi", "Conference", "Konferenz"),
    ("招聘", "zhaopin", "Careers", "Karriere"),
    ("ESG", "esg", "ESG", "ESG"),
]

_NOW = lambda: datetime.now(timezone.utc)  # noqa: E731

ARTICLES = [
    {
        "slug": "rhein-peptide-platform-v2-1",
        "title": "莱茵活性肽平台 v2.1 发布：肽链预测与配方协同全面升级",
        "subtitle": "一次围绕「可解释」与「可复现」的版本迭代",
        "summary": "v2.1 将肽链结构预测、活性证据分级与配方协同分析整合进同一工作流，并新增三语内容体系与数据溯源视图。",
        "category": "product",
        "tags": ["活性肽", "版本发布", "算法"],
        "status": NewsStatus.PUBLISHED,
        "published_at": _NOW() - timedelta(days=1),
        "is_pinned": True,
        "pin_weight": 10,
        "view_count": 128,
        "content_markdown": """## 版本概览

莱茵活性肽平台 v2.1 已完成发布。本次迭代聚焦三件事：**肽链结构预测的可解释性**、**活性证据的分级呈现**、以及**配方协同分析的复现能力**。

### 结构预测：从结果到理由

新版本为每条预测结果附上结构来源、算法版本与置信区间。评审可以在同一条目下比对不同算法输出，而不必在多个页面之间切换。

### 活性证据：分级而非罗列

- 文献确证（literature_confirmed）：附 DOI / PMID，可回溯原文
- 实验测定（measured）：附检测方法与单位
- 计算推断（predicted）：标注模型与训练数据版本

### 配方协同：可复现的输入快照

每次协同分析都会保存输入快照（原料、比例、约束与目标函数权重），任何人用同一快照都能复现同一结果。

> 说明：平台输出仅用于研发决策支持，不构成医疗建议。

## 后续计划

v2.2 将把法规标签校验接入发布链路，并提供面向企业的批量导出接口。
""",
    },
    {
        "slug": "rhein-food-homology-whitepaper-2026",
        "title": "2026 药食同源原料白皮书（工作稿）",
        "subtitle": "覆盖 106 种食药物质的合规与成分概览",
        "summary": "白皮书梳理药食同源目录、原料分类、标签合规要点与常见风险提示，目前处于编辑审校阶段。",
        "category": "research",
        "tags": ["药食同源", "数据更新", "合规"],
        "status": NewsStatus.DRAFT,
        "published_at": None,
        "is_pinned": False,
        "pin_weight": 0,
        "view_count": 0,
        "content_markdown": """## 编写说明

本白皮书面向研发与合规团队，汇总药食同源目录原料的基础信息、常见配伍与标签注意事项。

### 已覆盖内容

1. 目录来源与版本（国家卫健委历次公告）
2. 原料成分概览（活性成分、常见检测指标）
3. 标签与宣称合规提示

### 待补充

- 各地备案差异
- 出口市场的标签要求

> 当前为工作稿，尚未提交审核。
""",
    },
    {
        "slug": "rhein-annual-summit-2027",
        "title": "2027 莱茵功能性食品研发峰会报名启动",
        "subtitle": "2027 年 3 月 · 上海",
        "summary": "峰会聚焦药食同源原料、活性肽与配方数字化，设主论坛、三个分论坛与闭门圆桌。",
        "category": "events",
        "tags": ["会议", "合作"],
        "status": NewsStatus.SCHEDULED,
        "published_at": None,
        "scheduled_at": _NOW() + timedelta(hours=1),
        "is_pinned": False,
        "pin_weight": 0,
        "view_count": 0,
        "content_markdown": """## 会议信息

- 时间：2027 年 3 月 18–19 日
- 地点：上海
- 形式：主论坛 + 分论坛 + 闭门圆桌

### 分论坛

1. 药食同源原料与合规
2. 活性肽结构与功效
3. 配方数字化与知识图谱

报名通道将于正式发布后开放，敬请关注。
""",
    },
]

# 英文译文（仅 published 文章带译文，用于验证三语回退/translations/availableLocales）
TRANSLATIONS = [
    {
        "article_slug": "rhein-peptide-platform-v2-1",
        "locale": "en",
        "slug": "rhein-peptide-platform-v2-1-en",
        "title": "Rhein Bioactive Peptide Platform v2.1: Peptide Prediction and Formulation Synergy Upgraded",
        "subtitle": "An iteration focused on explainability and reproducibility",
        "summary": "v2.1 brings peptide structure prediction, graded activity evidence and formulation synergy analysis into one workflow, with a trilingual content system and data provenance views.",
        "content_markdown": """## Release overview

Rhein Bioactive Peptide Platform v2.1 is now available. This iteration focuses on three things: **explainability of peptide structure prediction**, **graded activity evidence**, and **reproducible formulation synergy analysis**.

### Structure prediction: from result to rationale

Every prediction now ships with its structure source, algorithm version and confidence interval.

### Activity evidence: graded, not just listed

- literature_confirmed: DOI / PMID attached
- measured: assay method and unit attached
- predicted: model and training-data version labelled

> The platform supports R&D decisions only and does not constitute medical advice.

## Next

v2.2 will connect regulatory label validation into the publishing pipeline and add batch export APIs for enterprise customers.
""",
        "is_published": True,
    },
]


async def _pick_author(session) -> int | None:
    """给示例文章找一个作者：优先 ADMIN，其次任意活跃用户。"""
    row = (
        await session.execute(
            select(User.id).where(User.role == UserRole.ADMIN, User.is_active.is_(True)).limit(1)
        )
    ).scalar_one_or_none()
    if row is not None:
        return int(row)
    row = (await session.execute(select(User.id).where(User.is_active.is_(True)).limit(1))).scalar_one_or_none()
    return int(row) if row is not None else None


async def seed(*, dry_run: bool = False, force_content: bool = False) -> dict[str, int]:
    stats = {"categories": 0, "tags": 0, "articles": 0, "translations": 0, "links": 0}
    async with AsyncSessionLocal() as session:
        # ── 1. 分类 ──
        category_by_code: dict[str, NewsCategory] = {}
        for item in CATEGORIES:
            existing = (
                await session.execute(select(NewsCategory).where(NewsCategory.code == item["code"]))
            ).scalar_one_or_none()
            if existing is None:
                existing = NewsCategory(**item)
                session.add(existing)
                await session.flush()
                stats["categories"] += 1
            else:
                for key, value in item.items():
                    if key != "code":
                        setattr(existing, key, value)
            category_by_code[item["code"]] = existing

        # ── 2. 标签 ──
        tag_by_name: dict[str, NewsTag] = {}
        for name, slug, name_en, name_de in TAGS:
            existing = (
                await session.execute(select(NewsTag).where(NewsTag.slug == slug))
            ).scalar_one_or_none()
            if existing is None:
                existing = NewsTag(name=name, slug=slug, name_en=name_en, name_de=name_de, usage_count=0)
                session.add(existing)
                await session.flush()
                stats["tags"] += 1
            else:
                existing.name = name
                existing.name_en = name_en
                existing.name_de = name_de
            tag_by_name[name] = existing

        author_id = await _pick_author(session)

        # ── 3. 文章 ──
        article_by_slug: dict[str, NewsArticle] = {}
        for spec in ARTICLES:
            plain_text = build_plain_text(spec["content_markdown"])
            words = count_words(plain_text)
            existing = (
                await session.execute(select(NewsArticle).where(NewsArticle.slug == spec["slug"]))
            ).scalar_one_or_none()
            if existing is None:
                article = NewsArticle(
                    slug=spec["slug"],
                    title=spec["title"],
                    subtitle=spec["subtitle"],
                    summary=spec["summary"],
                    content_markdown=spec["content_markdown"],
                    plain_text=plain_text,
                    word_count=words,
                    category_id=category_by_code[spec["category"]].id,
                    author_id=author_id,
                    status=spec["status"].value,
                    is_pinned=spec["is_pinned"],
                    pin_weight=spec["pin_weight"],
                    view_count=spec["view_count"],
                    published_at=spec.get("published_at"),
                    scheduled_at=spec.get("scheduled_at"),
                    locale="zh-CN",
                )
                session.add(article)
                await session.flush()
                stats["articles"] += 1
            else:
                article = existing
                # 只补齐/刷新结构性字段；正文默认不覆盖（避免冲掉人工编辑）
                article.category_id = category_by_code[spec["category"]].id
                article.author_id = author_id
                article.status = spec["status"].value
                article.is_pinned = spec["is_pinned"]
                article.pin_weight = spec["pin_weight"]
                article.published_at = spec.get("published_at")
                article.scheduled_at = spec.get("scheduled_at")
                article.word_count = words
                if force_content or not (article.content_markdown or "").strip():
                    article.title = spec["title"]
                    article.subtitle = spec["subtitle"]
                    article.summary = spec["summary"]
                    article.content_markdown = spec["content_markdown"]
                article.plain_text = build_plain_text(article.content_markdown)

            # 标签关联：每次重建（幂等）
            await session.execute(delete(NewsArticleTag).where(NewsArticleTag.article_id == article.id))
            for tag_name in spec["tags"]:
                tag = tag_by_name[tag_name]
                session.add(NewsArticleTag(article_id=article.id, tag_id=tag.id))
                stats["links"] += 1
            article_by_slug[spec["slug"]] = article

        await session.flush()

        # ── 4. 译文（en）──
        for spec in TRANSLATIONS:
            article = article_by_slug[spec["article_slug"]]
            existing = (
                await session.execute(
                    select(NewsArticleTranslation).where(
                        NewsArticleTranslation.article_id == article.id,
                        NewsArticleTranslation.locale == spec["locale"],
                    )
                )
            ).scalar_one_or_none()
            if existing is None:
                session.add(
                    NewsArticleTranslation(
                        article_id=article.id,
                        locale=spec["locale"],
                        slug=spec["slug"],
                        title=spec["title"],
                        subtitle=spec["subtitle"],
                        summary=spec["summary"],
                        content_markdown=spec["content_markdown"],
                        plain_text=build_plain_text(spec["content_markdown"]),
                        is_published=spec["is_published"],
                        published_at=_NOW() if spec["is_published"] else None,
                    )
                )
                stats["translations"] += 1
            else:
                existing.slug = spec["slug"]
                existing.title = spec["title"]
                existing.subtitle = spec["subtitle"]
                existing.summary = spec["summary"]
                existing.is_published = spec["is_published"]
                existing.published_at = existing.published_at or (_NOW() if spec["is_published"] else None)
                if force_content or not (existing.content_markdown or "").strip():
                    existing.content_markdown = spec["content_markdown"]
                existing.plain_text = build_plain_text(existing.content_markdown)

        # ── 5. usage_count 重算（只统计公开可见的已发布文章）──
        for name, tag in tag_by_name.items():
            count = (
                await session.execute(
                    select(func.count())
                    .select_from(NewsArticleTag)
                    .join(NewsArticle, NewsArticle.id == NewsArticleTag.article_id)
                    .where(
                        NewsArticleTag.tag_id == tag.id,
                        NewsArticle.status == NewsStatus.PUBLISHED.value,
                        NewsArticle.deleted_at.is_(None),
                    )
                )
            ).scalar() or 0
            tag.usage_count = int(count)

        if dry_run:
            await session.rollback()
        else:
            await session.commit()

    return stats


async def main() -> int:
    parser = argparse.ArgumentParser(description="莱茵新闻种子数据（幂等 upsert）")
    parser.add_argument("--dry-run", action="store_true", help="只打印统计，不写库")
    parser.add_argument(
        "--force-content", action="store_true", help="用模板正文覆盖已有正文（默认不覆盖）"
    )
    args = parser.parse_args()

    stats = await seed(dry_run=args.dry_run, force_content=args.force_content)
    prefix = "[dry-run] 将写入" if args.dry_run else "已写入"
    print(
        f"{prefix}：分类 {stats['categories']} 新增 / 标签 {stats['tags']} 新增 / "
        f"文章 {stats['articles']} 新增 / 译文 {stats['translations']} 新增 / "
        f"文章-标签关联 {stats['links']} 条（幂等：已存在的行只更新不重复插入）"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
