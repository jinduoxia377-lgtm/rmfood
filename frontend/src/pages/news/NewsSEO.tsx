/**
 * NewsSEO — 新闻页 <head> 注入（02-frontend §8）
 *
 * 复用 `components/seo/head.ts` 的 5 个纯 DOM 助手（setMeta / setMetaProperty /
 * setCanonical / setHreflang / setJsonLd），不另起一套 meta 写法。
 *
 * 三种页面形态：
 *  - list：列表 / 分类 / 标签，canonical 自指，hreflang 三语互指
 *  - article：详情，JSON-LD = NewsArticle + BreadcrumbList；
 *             **hreflang 只输出真实存在的语言版本**（`translations` 的 key + 当前语言）
 *  - error：404 / 410 / 加载失败，`noindex,follow`
 *
 * 协议纪律（与 HomeSEO 一致）：对外 URL 一律 `http://rmfood.cn`（生产 https 不可达），
 * 不混入 https / www。
 */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  setCanonical,
  setHreflang,
  setJsonLd,
  setMeta,
  setMetaProperty,
} from '@/components/seo/head';
import { LOCALE_CODES, localePrefix, normalizeLocale } from '@/i18n/localePrefixes';
import type { NewsDetail } from '@/api/news';

const BASE = 'http://rmfood.cn';
const DEFAULT_OG_IMAGE = `${BASE}/og-cover.png`;

const OG_LOCALE: Record<string, string> = {
  'zh-CN': 'zh_CN',
  'en-US': 'en_US',
  'de-DE': 'de_DE',
};

/** 语言代码（zh-CN / en-US / de-DE）→ hreflang 值（zh-CN / en / de） */
const HREFLANG: Record<string, string> = {
  'zh-CN': 'zh-CN',
  'en-US': 'en',
  'de-DE': 'de',
};

/** 当前语言路径 → 完整 URL */
function urlFor(path: string, lang: string): string {
  return `${BASE}${localePrefix(lang)}${path}`;
}

/** 封面相对路径（/uploads/...）→ 绝对 URL */
function absoluteImage(src: string | null | undefined): string {
  if (!src) return DEFAULT_OG_IMAGE;
  if (/^https?:\/\//i.test(src)) return src;
  return `${BASE}${src.startsWith('/') ? '' : '/'}${src}`;
}

export type NewsSeoKind = 'list' | 'article' | 'error';

export interface NewsSeoProps {
  kind: NewsSeoKind;
  /** 语言前缀之后的路径，如 `/news`、`/news/category/company`、`/news/foo` */
  path: string;
  /** 列表类页面的标题与描述；article 优先取文章 seo */
  title?: string;
  description?: string;
  keywords?: string[];
  /** kind='article' 时必传 */
  article?: NewsDetail;
  /** 面包屑（仅 article），path 为语言前缀之后的路径 */
  breadcrumbs?: { name: string; path: string }[];
}

export default function NewsSEO({
  kind,
  path,
  title,
  description,
  keywords,
  article,
  breadcrumbs,
}: NewsSeoProps) {
  const { t, i18n } = useTranslation();

  useEffect(() => {
    const lang = normalizeLocale(i18n.language);
    const canonical = urlFor(path, lang);
    const siteName = t('pages.news.meta.siteName');

    const resolvedTitle =
      (kind === 'article' ? article?.seo.title?.trim() : undefined) ||
      title?.trim() ||
      (kind === 'error' ? t('pages.news.detail.notFoundSeoTitle') : siteName);

    const resolvedDescription =
      (kind === 'article' ? article?.seo.description?.trim() : undefined) ||
      description?.trim() ||
      t('pages.news.meta.defaultDescription');

    const articleKeywords =
      kind === 'article' && article?.seo.keywords?.length ? article.seo.keywords : undefined;
    const resolvedKeywords =
      articleKeywords ??
      keywords ??
      t('pages.news.meta.defaultKeywords')
        .split(',')
        .map((word) => word.trim())
        .filter(Boolean);

    // ── 基础 meta ─────────────────────────────────────────────
    document.title = resolvedTitle === siteName ? siteName : `${resolvedTitle} · ${siteName}`;
    setMeta('description', resolvedDescription);
    setMeta('keywords', resolvedKeywords.join(', '));
    setMeta('robots', kind === 'error' ? 'noindex, follow' : 'index, follow');

    // ── canonical + hreflang（只声明真实存在的语言版本）────────
    setCanonical(canonical);
    setHreflang(buildHreflangEntries({ kind, path, lang, article }));

    // ── Open Graph / Twitter ─────────────────────────────────
    const image = absoluteImage(article?.coverImage);
    setMetaProperty('og:type', kind === 'article' ? 'article' : 'website');
    setMetaProperty('og:site_name', siteName);
    setMetaProperty('og:title', resolvedTitle);
    setMetaProperty('og:description', resolvedDescription);
    setMetaProperty('og:url', canonical);
    setMetaProperty('og:locale', OG_LOCALE[lang] ?? 'zh_CN');
    setMetaProperty('og:image', image);
    setMetaProperty('og:image:alt', article?.title ?? resolvedTitle);

    setMeta('twitter:card', 'summary_large_image');
    setMeta('twitter:title', resolvedTitle);
    setMeta('twitter:description', resolvedDescription);
    setMeta('twitter:image', image);

    // ── JSON-LD ─────────────────────────────────────────────
    if (kind === 'article' && article) {
      setMetaProperty('article:published_time', article.publishedAt ?? '');
      setMetaProperty('article:modified_time', article.updatedAt);
      setMetaProperty('article:section', article.category?.name ?? '');
      setJsonLd(buildArticleGraph({ article, canonical, siteName, lang, breadcrumbs }));
    } else if (kind === 'error') {
      setJsonLd({
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: resolvedTitle,
        url: canonical,
      });
    } else {
      setJsonLd(
        buildListGraph({
          canonical,
          siteName,
          lang,
          title: resolvedTitle,
          description: resolvedDescription,
        }),
      );
    }
    // t 是稳定引用；i18n.language 变化必须重跑
  }, [kind, path, title, description, keywords, article, breadcrumbs, t, i18n.language]);

  return null;
}

/**
 * hreflang：
 *  - 列表类页面三语都有（路由已建全），输出互指 + x-default → 中文
 *  - 文章只有真实存在的译文（`translations` key + 当前语言），x-default → 第一个可用语言
 */
function buildHreflangEntries({
  kind,
  path,
  lang,
  article,
}: {
  kind: NewsSeoKind;
  path: string;
  lang: string;
  article?: NewsDetail;
}): { lang: string; href: string }[] {
  if (kind === 'error') return [];

  if (kind === 'list' || !article) {
    return [
      ...LOCALE_CODES.map((code) => ({
        lang: HREFLANG[code] ?? code,
        href: `${BASE}${localePrefix(code)}${path}`,
      })),
      { lang: 'x-default', href: `${BASE}${path}` },
    ];
  }

  const available = new Set<string>([lang, ...Object.keys(article.translations ?? {})]);
  const entries: { lang: string; href: string }[] = [];

  for (const code of LOCALE_CODES) {
    if (!available.has(code)) continue;
    // 每个语言版本有独立 slug（03-backend §3.2 translations）
    const slug = code === lang ? article.slug : article.translations[code]?.slug;
    if (!slug) continue;
    entries.push({ lang: HREFLANG[code] ?? code, href: urlFor(`/news/${slug}`, code) });
  }

  // x-default：优先中文；中文不存在时取第一个可用语言
  const zh = entries.find((entry) => entry.lang === HREFLANG['zh-CN']);
  entries.push({ lang: 'x-default', href: zh?.href ?? entries[0]?.href ?? urlFor(path, lang) });
  return entries;
}

function buildArticleGraph({
  article,
  canonical,
  siteName,
  lang,
  breadcrumbs,
}: {
  article: NewsDetail;
  canonical: string;
  siteName: string;
  lang: string;
  breadcrumbs?: { name: string; path: string }[];
}) {
  const breadcrumbList = {
    '@type': 'BreadcrumbList',
    '@id': `${canonical}#breadcrumb`,
    itemListElement: (breadcrumbs ?? []).map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: crumb.name,
      item: urlFor(crumb.path, lang),
    })),
  };

  const newsArticle = {
    '@type': 'NewsArticle',
    '@id': `${canonical}#article`,
    headline: article.title,
    description: article.seo.description ?? article.summary,
    image: [absoluteImage(article.coverImage)],
    datePublished: article.publishedAt ?? undefined,
    dateModified: article.updatedAt,
    inLanguage: article.contentLocale,
    mainEntityOfPage: canonical,
    articleSection: article.category?.name ?? undefined,
    keywords: article.seo.keywords?.join(', ') ?? undefined,
    author: article.author ? { '@type': 'Person', name: article.author.name } : undefined,
    publisher: {
      '@type': 'Organization',
      name: siteName,
      url: BASE,
    },
    breadcrumb: { '@id': `${canonical}#breadcrumb` },
    isAccessibleForFree: true,
  };

  return {
    '@context': 'https://schema.org',
    '@graph': [breadcrumbList, newsArticle],
  };
}

function buildListGraph({
  canonical,
  siteName,
  lang,
  title,
  description,
}: {
  canonical: string;
  siteName: string;
  lang: string;
  title: string;
  description: string;
}) {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${canonical}#page`,
        url: canonical,
        name: title,
        description,
        inLanguage: lang,
        isPartOf: { '@type': 'WebSite', name: siteName, url: BASE },
      },
    ],
  };
}
