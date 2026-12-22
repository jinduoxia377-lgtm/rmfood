"""莱茵新闻公开只读 API（P1–P8）

路径（共享 router 已带 ``/public`` 前缀，``main.py`` 再叠加 ``/api/v1``）::

    GET  /api/v1/public/news                     P1 列表（locale/page/page_size/category/tag/q/sort）
    GET  /api/v1/public/news/categories          P3 分类
    GET  /api/v1/public/news/tags                P4 标签
    GET  /api/v1/public/news/sitemap.xml         P5 sitemap（nginx alias /sitemap-news.xml）
    GET  /api/v1/public/news/rss.xml             P8 RSS 2.0（nginx alias /news/rss.xml）
    GET  /api/v1/public/news/preview/{token}     P7 预览（token 即凭证）
    POST /api/v1/public/news/{slug}/view         P6 阅读上报（204，CSRF 豁免）
    GET  /api/v1/public/news/{slug}              P2 详情（offline → 410）

设计要点
--------
1. **匿名可访问**：不依赖 ``get_current_user``；不写业务表（唯一例外是 P6 的
   ``view_count + 1`` 条件 UPDATE，且有 1h/IP/slug 去重）。
2. **camelCase**：响应字段与 ``02-frontend.md`` §5.2 的 TS 类型逐字段一致；
   分页字段是 ``pageSize``（公开侧 camelCase，管理端才 snake_case）。
3. **缓存**：进程内 TTL + ``Cache-Control`` + ``ETag``（弱 ETag，版本号进 key）；
   ``If-None-Match`` 命中返回 304。不依赖 Redis L2（4 worker 下 L2 默认关闭）。
4. **永不 500**：P5 sitemap / P8 RSS 异常时返回空结构并标 ``X-News-Sitemap: degraded``
   （沿用 ``api/homepage.py`` 的公开端点约定），绝不让栏目页因后端异常白屏。
5. **限流**：端点级 ``rate_limit_dependency``（§6.3）——列表 60/min（带 ``q`` 时 30/min）、
   详情 120/min、其余 60/min；全局限流对 GET ``/api/v1/public/`` 已放行
   （见 ``core/security/security_middleware.py``，上线阻塞项 P0）。
"""
from __future__ import annotations

import hashlib
import logging
import os
from datetime import datetime, timezone
from email.utils import format_datetime
from typing import Any, Literal
from xml.sax.saxutils import escape as xml_escape

from fastapi import Depends, HTTPException, Query, Request, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession

from ...core.config import settings
from ...services import news_service
from ...services.public_read_rate_limit import rate_limit_dependency
from ...utils.client_ip import get_client_ip
from ..deps import get_db_session
from . import router

logger = logging.getLogger(__name__)

#: 站点公开基址（sitemap/RSS 的绝对 URL）。默认 https://rmfood.cn；
#: 可用环境变量 ``NEWS_PUBLIC_BASE_URL`` 覆盖（config.py 本轮未改，见交付简报）。
_PUBLIC_BASE_URL_DEFAULT = "https://rmfood.cn"

# ── 端点级限流（03-backend.md §6.3）──────────────────────────────────────
_LIST_PLAIN = rate_limit_dependency("news:list", 60, 60)
_LIST_SEARCH = rate_limit_dependency("news:list", 30, 60)
_DETAIL_LIMIT = rate_limit_dependency("news:detail", 120, 60)
_TAXONOMY_LIMIT = rate_limit_dependency("news:taxonomy", 60, 60)
_XML_LIMIT = rate_limit_dependency("news:xml", 60, 60)
_VIEW_LIMIT = rate_limit_dependency("news:view", 60, 60)


async def _list_rate_limit(request: Request) -> None:
    """列表限流：带 ``q`` 时 30 次/分/IP，否则 60 次/分/IP（§6.3）。"""
    limiter = _LIST_SEARCH if request.query_params.get("q") else _LIST_PLAIN
    await limiter(request)


# ── 缓存 / ETag 辅助 ──────────────────────────────────────────────────────


def _digest(*parts: Any) -> str:
    raw = "|".join("" if part is None else str(part) for part in parts)
    return hashlib.sha1(raw.encode("utf-8")).hexdigest()[:12]


def _json_with_cache(
    request: Request,
    response: Response,
    payload: Any,
    *,
    etag: str,
    cache_control: str,
) -> Any:
    """写入 ``Cache-Control``/``ETag``，``If-None-Match`` 命中返回 304。"""
    if request.headers.get("if-none-match") == etag:
        return Response(
            status_code=status.HTTP_304_NOT_MODIFIED,
            headers={"ETag": etag, "Cache-Control": cache_control},
        )
    response.headers["Cache-Control"] = cache_control
    response.headers["ETag"] = etag
    return payload


def _xml_response(
    request: Request,
    xml: str,
    *,
    etag: str,
    cache_control: str,
    extra_headers: dict[str, str] | None = None,
    media_type: str = "application/xml; charset=utf-8",
) -> Response:
    headers: dict[str, str] = {"ETag": etag, "Cache-Control": cache_control}
    if extra_headers:
        headers.update(extra_headers)
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=status.HTTP_304_NOT_MODIFIED, headers=headers)
    return Response(
        content=xml,
        media_type=media_type,
        headers=headers,
    )


def _public_base_url() -> str:
    value = (
        os.getenv("NEWS_PUBLIC_BASE_URL")
        or getattr(settings, "news_public_base_url", None)
        or _PUBLIC_BASE_URL_DEFAULT
    )
    return str(value).rstrip("/")


def _locale_segment(locale: str) -> str:
    return {"en-US": "en", "de-DE": "de"}.get(locale, "")


def _localized_path(locale: str, path: str) -> str:
    segment = _locale_segment(locale)
    return f"/{segment}{path}" if segment else path


def _news_url(locale: str, slug: str) -> str:
    return f"{_public_base_url()}{_localized_path(locale, f'/news/{slug}')}"


# ── XML 组装（sitemap / RSS）─────────────────────────────────────────────


def _alternates_block(variants: list[tuple[str, str]], *, path_builder) -> str:
    """``xhtml:link rel=alternate hreflang``：只声明真实存在的语言版本 + x-default→zh。"""
    lines: list[str] = []
    for locale, slug in variants:
        href = xml_escape(f"{_public_base_url()}{_localized_path(locale, path_builder(slug))}", {'"': "&quot;"})
        lines.append(f'    <xhtml:link rel="alternate" hreflang="{locale}" href="{href}"/>')
    if variants and variants[0][0] == "zh-CN":
        default_href = xml_escape(
            f"{_public_base_url()}{path_builder(variants[0][1])}", {'"': "&quot;"}
        )
        lines.append(f'    <xhtml:link rel="alternate" hreflang="x-default" href="{default_href}"/>')
    return "\n".join(lines)


def _url_entry(loc: str, lastmod: str | None, alternates: str, *, changefreq: str, priority: str) -> str:
    parts = ["  <url>", f"    <loc>{xml_escape(loc)}</loc>"]
    if lastmod:
        parts.append(f"    <lastmod>{xml_escape(lastmod)}</lastmod>")
    parts.append(f"    <changefreq>{changefreq}</changefreq>")
    parts.append(f"    <priority>{priority}</priority>")
    if alternates:
        parts.append(alternates)
    parts.append("  </url>")
    return "\n".join(parts)


def _empty_sitemap() -> str:
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
        'xmlns:xhtml="http://www.w3.org/1999/xhtml">\n</urlset>'
    )


def _build_sitemap_xml(
    entries: list[dict[str, Any]],
    categories: list[dict[str, Any]],
    tags: list[dict[str, Any]],
) -> str:
    """动态 sitemap：文章（三语 hreflang）+ 分类 + 可索引标签（≥3 篇，01 §3.1）。"""
    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
        'xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ]
    taxonomy_lastmod = entries[0].get("lastmod") if entries else None
    supported = news_service.SUPPORTED_PUBLIC_LOCALES

    for category in categories:
        category_code = category["code"]
        category_path = f"/news/category/{category_code}"
        variants = [(code, category_code) for code in supported]
        alternates = _alternates_block(variants, path_builder=lambda _slug, p=category_path: p)
        for locale in supported:
            loc = f"{_public_base_url()}{_localized_path(locale, category_path)}"
            lines.append(_url_entry(loc, taxonomy_lastmod, alternates, changefreq="weekly", priority="0.6"))

    for tag in tags:
        tag_slug = tag["slug"]
        tag_path = f"/news/t/{tag_slug}"
        variants = [(code, tag_slug) for code in supported]
        alternates = _alternates_block(variants, path_builder=lambda _slug, p=tag_path: p)
        for locale in supported:
            loc = f"{_public_base_url()}{_localized_path(locale, tag_path)}"
            lines.append(_url_entry(loc, taxonomy_lastmod, alternates, changefreq="weekly", priority="0.5"))

    for entry in entries:
        variants = entry["variants"]
        alternates = _alternates_block(variants, path_builder=lambda slug: f"/news/{slug}")
        for locale, slug in variants:
            loc = _news_url(locale, slug)
            lines.append(
                _url_entry(loc, entry.get("lastmod"), alternates, changefreq="weekly", priority="0.7")
            )

    lines.append("</urlset>")
    return "\n".join(lines)


_RSS_LANGUAGE = {"zh-CN": "zh-cn", "en-US": "en-us", "de-DE": "de-de"}
_RSS_TITLE = {"zh-CN": "莱茵新闻", "en-US": "Rhein News", "de-DE": "Rhein News"}
_RSS_DESCRIPTION = {
    "zh-CN": "莱茵分子官方新闻：公司动态、产品与技术、行业与法规、科研与合作、活动与公告。",
    "en-US": "Official news from Rhein Molekül: company, product & tech, regulation, research, events.",
    "de-DE": "Offizielle Nachrichten von Rhein Molekül: Unternehmen, Produkt & Technik, Regulierung, Forschung, Veranstaltungen.",
}


def _iso_to_datetime(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.strptime(value, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def _rfc822(value: datetime | None) -> str:
    return format_datetime(value or datetime.now(timezone.utc))


def _feed_url(locale: str) -> str:
    return f"{_public_base_url()}{_localized_path(locale, '/news/rss.xml')}"


def _list_url(locale: str) -> str:
    return f"{_public_base_url()}{_localized_path(locale, '/news')}"


def _empty_rss(locale: str) -> str:
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n'
        "  <channel>\n"
        f"    <title>{xml_escape(_RSS_TITLE.get(locale, '莱茵新闻'))}</title>\n"
        f"    <link>{xml_escape(_list_url(locale))}</link>\n"
        f"    <description>{xml_escape(_RSS_DESCRIPTION.get(locale, ''))}</description>\n"
        f"    <language>{_RSS_LANGUAGE.get(locale, 'zh-cn')}</language>\n"
        f'    <atom:link href="{xml_escape(_feed_url(locale))}" rel="self" type="application/rss+xml"/>\n'
        f"    <lastBuildDate>{_rfc822(None)}</lastBuildDate>\n"
        "  </channel>\n"
        "</rss>"
    )


def _build_rss_xml(items: list[dict[str, Any]], *, locale: str) -> str:
    """RSS 2.0：该语言最近 20 条；``description`` 只放摘要（不全文，01 §7.5）。"""
    last_build = _rfc822(None)
    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
        "  <channel>",
        f"    <title>{xml_escape(_RSS_TITLE.get(locale, '莱茵新闻'))}</title>",
        f"    <link>{xml_escape(_list_url(locale))}</link>",
        f"    <description>{xml_escape(_RSS_DESCRIPTION.get(locale, ''))}</description>",
        f"    <language>{_RSS_LANGUAGE.get(locale, 'zh-cn')}</language>",
        f'    <atom:link href="{xml_escape(_feed_url(locale))}" rel="self" type="application/rss+xml"/>',
        f"    <lastBuildDate>{last_build}</lastBuildDate>",
    ]
    for item in items:
        link = _news_url(locale, item["slug"])
        lines.append("    <item>")
        lines.append(f"      <title>{xml_escape(item.get('title') or '')}</title>")
        lines.append(f"      <link>{xml_escape(link)}</link>")
        lines.append(f'      <guid isPermaLink="true">{xml_escape(link)}</guid>')
        lines.append(f"      <pubDate>{_rfc822(_iso_to_datetime(item.get('publishedAt')))}</pubDate>")
        lines.append(f"      <description>{xml_escape(item.get('summary') or '')}</description>")
        category = item.get("category") or {}
        if category.get("name"):
            lines.append(f"      <category>{xml_escape(category['name'])}</category>")
        author = item.get("author") or {}
        if author.get("name"):
            lines.append(f"      <author>{xml_escape(author['name'])}</author>")
        lines.append("    </item>")
    lines.extend(["  </channel>", "</rss>"])
    return "\n".join(lines)


# ══════════════════════════════════════════════════════════════════════════
# P1 列表
# ══════════════════════════════════════════════════════════════════════════


@router.get(
    "/news",
    summary="新闻列表（公开·匿名）",
    tags=["莱茵新闻"],
    dependencies=[Depends(_list_rate_limit)],
)
async def list_news(
    request: Request,
    response: Response,
    locale: str = Query("zh-CN", max_length=20, description="zh-CN / en-US / de-DE（兼容 en/de）"),
    page: int = Query(1, ge=1, le=1000),
    page_size: int | None = Query(None, ge=1, le=50, description="每页条数（兼容 pageSize）"),
    pageSize: int | None = Query(None, ge=1, le=50, include_in_schema=False),
    category: str | None = Query(None, max_length=50, description="分类 code"),
    tag: str | None = Query(None, max_length=60, description="标签 slug"),
    q: str | None = Query(None, max_length=100, description="标题/摘要/正文 ILIKE"),
    sort: Literal["latest", "views"] = Query("latest"),
    db: AsyncSession = Depends(get_db_session),
) -> Any:
    """``{items,total,page,pageSize,pinned?}``；``pinned`` 仅第 1 页且无筛选，≤3 条且不计入 total。"""
    size = pageSize if pageSize is not None else (page_size if page_size is not None else 10)
    version = await news_service.cache_version(db)
    cache_key = f"news:list:{version}:{_digest(locale, page, size, category, tag, q, sort)}"
    payload = news_service.cache_get(cache_key)
    if payload is None:
        payload = await news_service.public_list(
            db,
            locale=locale,
            page=page,
            page_size=size,
            category=category,
            tag=tag,
            q=q,
            sort=sort,
        )
        news_service.cache_set(cache_key, payload, news_service.CACHE_TTL_LIST)
    etag = news_service.make_etag(version, "list", locale, page, size, category, tag, q, sort)
    return _json_with_cache(
        request, response, payload, etag=etag, cache_control="public, max-age=300, s-maxage=300"
    )


# ══════════════════════════════════════════════════════════════════════════
# P3 分类 / P4 标签 / P5 sitemap / P8 RSS / P7 预览（静态段必须在 /{slug} 之前）
# ══════════════════════════════════════════════════════════════════════════


@router.get(
    "/news/categories",
    summary="新闻分类（公开·匿名）",
    tags=["莱茵新闻"],
    dependencies=[Depends(_TAXONOMY_LIMIT)],
)
async def list_categories(
    request: Request,
    response: Response,
    locale: str = Query("zh-CN", max_length=20),
    db: AsyncSession = Depends(get_db_session),
) -> Any:
    """``[{code,name,count}]``（数组，不是分页信封；三语名按 locale）。"""
    version = await news_service.cache_version(db)
    cache_key = f"news:categories:{version}:{news_service.canonical_public_locale(locale)}"
    payload = news_service.cache_get(cache_key)
    if payload is None:
        payload = await news_service.public_categories(db, locale=locale)
        news_service.cache_set(cache_key, payload, news_service.CACHE_TTL_TAXONOMY)
    etag = news_service.make_etag(version, "categories", locale)
    return _json_with_cache(
        request, response, payload, etag=etag, cache_control="public, max-age=1800, s-maxage=1800"
    )


@router.get(
    "/news/tags",
    summary="新闻标签（公开·匿名）",
    tags=["莱茵新闻"],
    dependencies=[Depends(_TAXONOMY_LIMIT)],
)
async def list_tags(
    request: Request,
    response: Response,
    locale: str = Query("zh-CN", max_length=20),
    limit: int = Query(30, ge=1, le=100),
    db: AsyncSession = Depends(get_db_session),
) -> Any:
    """``[{slug,name,count}]``，按已发布文章数降序。"""
    version = await news_service.cache_version(db)
    cache_key = f"news:tags:{version}:{news_service.canonical_public_locale(locale)}:{limit}"
    payload = news_service.cache_get(cache_key)
    if payload is None:
        payload = await news_service.public_tags(db, locale=locale, limit=limit)
        news_service.cache_set(cache_key, payload, news_service.CACHE_TTL_TAXONOMY)
    etag = news_service.make_etag(version, "tags", locale, limit)
    return _json_with_cache(
        request, response, payload, etag=etag, cache_control="public, max-age=1800, s-maxage=1800"
    )


@router.get(
    "/news/sitemap.xml",
    summary="新闻 sitemap（公开·动态）",
    tags=["莱茵新闻"],
    dependencies=[Depends(_XML_LIMIT)],
    response_class=Response,
)
async def news_sitemap(
    request: Request,
    db: AsyncSession = Depends(get_db_session),
) -> Response:
    """动态 sitemap：只含公开可见文章 + 真实语言版本的 hreflang；异常时降级不 500。"""
    version = await news_service.cache_version(db)
    cache_key = f"news:sitemap:{version}"
    xml = news_service.cache_get(cache_key)
    if xml is None:
        try:
            entries = await news_service.sitemap_entries(db)
            categories = await news_service.public_categories(db)
            tags = [tag for tag in await news_service.public_tags(db, limit=100) if tag["count"] >= 3]
            xml = _build_sitemap_xml(entries, categories, tags)
            news_service.cache_set(cache_key, xml, news_service.CACHE_TTL_XML)
        except Exception as exc:  # noqa: BLE001 - 公开端点永不 500
            logger.error("[NewsSitemap] 生成失败，返回空 urlset: %s", exc)
            return Response(
                content=_empty_sitemap(),
                media_type="application/xml; charset=utf-8",
                headers={"Cache-Control": "no-store", "X-News-Sitemap": "degraded"},
            )
    etag = news_service.make_etag(version, "sitemap", "xml")
    return _xml_response(
        request,
        xml,
        etag=etag,
        cache_control="public, max-age=300, s-maxage=300",
    )


@router.get(
    "/news/rss.xml",
    summary="新闻 RSS（公开·动态）",
    tags=["莱茵新闻"],
    dependencies=[Depends(_XML_LIMIT)],
    response_class=Response,
)
async def news_rss(
    request: Request,
    locale: str = Query("zh-CN", max_length=20),
    db: AsyncSession = Depends(get_db_session),
) -> Response:
    """RSS 2.0：该语言最近 20 条；``description`` 只放摘要；异常时降级为空 feed。"""
    locale_code = news_service.canonical_public_locale(locale)
    version = await news_service.cache_version(db)
    cache_key = f"news:rss:{version}:{locale_code}"
    xml = news_service.cache_get(cache_key)
    if xml is None:
        try:
            items = await news_service.recent_for_feed(db, locale=locale_code, limit=20)
            xml = _build_rss_xml(items, locale=locale_code)
            news_service.cache_set(cache_key, xml, news_service.CACHE_TTL_XML)
        except Exception as exc:  # noqa: BLE001 - 公开端点永不 500
            logger.error("[NewsRss] 生成失败，返回空 feed: %s", exc)
            xml = _empty_rss(locale_code)
    etag = news_service.make_etag(version, "rss", locale_code)
    return _xml_response(
        request,
        xml,
        etag=etag,
        cache_control="public, max-age=300, s-maxage=300",
        media_type="application/rss+xml; charset=utf-8",
    )


@router.get(
    "/news/preview/{token}",
    summary="新闻预览（token 即凭证）",
    tags=["莱茵新闻"],
)
async def preview_news(
    token: str,
    locale: str | None = Query(None, max_length=20),
    db: AsyncSession = Depends(get_db_session),
) -> JSONResponse:
    """24h 签名 token；``Cache-Control: no-store`` + ``X-Robots-Tag: noindex, nofollow``。"""
    payload = await news_service.preview_detail(db, token=token, locale=locale)
    return JSONResponse(
        content=payload,
        headers={
            "Cache-Control": "no-store",
            "X-Robots-Tag": "noindex, nofollow",
        },
    )


# ══════════════════════════════════════════════════════════════════════════
# P6 阅读上报（POST；CSRF 豁免；204）
# ══════════════════════════════════════════════════════════════════════════


@router.post(
    "/news/{slug}/view",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="新闻阅读上报（公开·匿名）",
    tags=["莱茵新闻"],
    dependencies=[Depends(_VIEW_LIMIT)],
)
async def report_view(
    slug: str,
    request: Request,
    db: AsyncSession = Depends(get_db_session),
) -> Response:
    """阅读量 +1（1h/IP/slug 去重）；不可见文章 404 / 已下线 410；成功 204。"""
    result = await news_service.record_view(
        db, slug=slug, client_ip=get_client_ip(request)
    )
    if result == "offline":
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail={"error_code": "ARTICLE_OFFLINE", "message": "该文章已下线"},
        )
    if result == "not_found":
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error_code": "ARTICLE_NOT_FOUND", "message": "文章不存在"},
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT, headers={"Cache-Control": "no-store"})


# ══════════════════════════════════════════════════════════════════════════
# P2 详情（必须最后声明，避免吞掉静态段）
# ══════════════════════════════════════════════════════════════════════════


@router.get(
    "/news/{slug}",
    summary="新闻详情（公开·匿名）",
    tags=["莱茵新闻"],
    dependencies=[Depends(_DETAIL_LIMIT)],
)
async def get_news_detail(
    slug: str,
    request: Request,
    response: Response,
    locale: str = Query("zh-CN", max_length=20),
    db: AsyncSession = Depends(get_db_session),
) -> Any:
    """``NewsDetail``；draft/pending_review/scheduled 未到点/已删 → 404，offline → 410。"""
    locale_code = news_service.canonical_public_locale(locale)
    version = await news_service.cache_version(db)
    cache_key = f"news:detail:{version}:{locale_code}:{slug}"
    payload = news_service.cache_get(cache_key)
    if payload is None:
        payload = await news_service.public_detail(db, slug=slug, locale=locale_code)
        news_service.cache_set(cache_key, payload, news_service.CACHE_TTL_DETAIL)
    etag = news_service.make_etag(version, "detail", locale_code, slug)
    # 详情必须能被「下线」立刻影响：浏览器每次重验证（命中 ETag 仍是 304，几乎零成本），
    # CDN 只缓存 60s。原先 max-age=600 会让已下线稿件在读者浏览器里继续显示 10 分钟。
    return _json_with_cache(
        request,
        response,
        payload,
        etag=etag,
        cache_control="public, max-age=0, s-maxage=60, must-revalidate",
    )


__all__ = ["router"]
