/**
 * NewsSEO — 新闻页 <head> 注入（02-frontend §8）
 *
 * 复用 `components/seo/head.ts` 的 5 个纯 DOM 助手（setMeta / setMetaProperty /
 * setCanonical / setHreflang / setJsonLd），不另起一套 meta 写法。
 *
 * 三种页面形态：
 *  - list：列表 / 分类 / 标签，canonical 自指，hreflang 三语互指；
 *          JSON-LD = CollectionPage + ItemList（传入列表项时）+ BreadcrumbList（传入面包屑时）
 *  - article：详情，JSON-LD = NewsArticle + BreadcrumbList + FAQPage（有有效 FAQ 时）；
 *             **hreflang 只输出真实存在的语言版本**（`availableLocales`，缺失时回退到
 *             `['zh-CN', ...translations 的 key]`），中文条目优先用 `canonicalSlug`
 *  - error：404 / 410 / 加载失败，`noindex,follow`
 *
 * GEO：详情页的 AI 摘要 / 关键要点 / FAQ / 来源，除页面可见块外，同步进入结构化数据
 * （NewsArticle.abstract / about / citation / speakable + FAQPage）。
 *
 * 协议纪律（与 HomeSEO 一致）：对外 URL 一律 `https://rmfood.cn`（apex，无 www），
 * 源集中在 config/site.ts。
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
import {
  LOCALE_CODES,
  localePrefix,
  localePrefixOfPath,
  normalizeLocale,
  type LocaleCode,
} from '@/i18n/localePrefixes';
import { SITE_ORIGIN } from '@/config/site';
import type { NewsDetail } from '@/api/news';

const BASE = SITE_ORIGIN;
const DEFAULT_OG_IMAGE = `${BASE}/og-cover.png`;

/** 可索引页面的 robots 指令：放开摘要/图片预览长度，方便生成式引擎摘录全文 */
const INDEXABLE_ROBOTS =
  'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';
const NOINDEX_ROBOTS = 'noindex, follow';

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

/** 只接受 http/https 的绝对 URL（来源引用 / JSON-LD citation） */
function isHttpUrl(value: string | null | undefined): value is string {
  if (typeof value !== 'string') return false;
  return /^https?:\/\/\S+$/i.test(value.trim());
}

function nonEmptyStrings(values: string[] | null | undefined): string[] {
  return (values ?? []).map((value) => value.trim()).filter(Boolean);
}

/**
 * 后端公开语言码 → 站内 LocaleCode。
 * 兼容 'en' / 'en-US' 两种写法；无法识别的值返回 null（不伪造语言版本）。
 */
function asLocaleCode(value: string): LocaleCode | null {
  const lower = value.trim().toLowerCase();
  if (lower === 'zh' || lower.startsWith('zh-')) return 'zh-CN';
  if (lower === 'en' || lower.startsWith('en-')) return 'en-US';
  if (lower === 'de' || lower.startsWith('de-')) return 'de-DE';
  return null;
}

/**
 * 真实可用的语言版本 = 后端声明的 availableLocales；
 * 老接口缺失该字段时退化为「中文 + translations 的 key」。
 */
function availableLocalesOf(article: NewsDetail): LocaleCode[] {
  const declared = article.availableLocales?.length
    ? article.availableLocales
    : ['zh-CN', ...Object.keys(article.translations ?? {})];
  const codes: LocaleCode[] = [];
  for (const value of declared) {
    const code = asLocaleCode(value);
    if (code && !codes.includes(code)) codes.push(code);
  }
  return codes;
}

/** article:tag 是多值 meta：共享的 setMetaProperty 只能写单值，这里本地读写多标签 */
function setArticleTags(tags: string[] | null | undefined): void {
  document
    .querySelectorAll('meta[property="article:tag"][data-news-tag]')
    .forEach((el) => el.remove());

  for (const value of nonEmptyStrings(tags)) {
    const meta = document.createElement('meta');
    meta.setAttribute('property', 'article:tag');
    meta.setAttribute('content', value);
    meta.setAttribute('data-news-tag', 'true');
    document.head.appendChild(meta);
  }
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
  /** 列表项（仅 list），用于输出 ItemList；path 为语言前缀之后的路径 */
  items?: { name: string; path: string }[];
  /** 搜索结果等不可索引页面（AC-13：q 非空 → noindex） */
  noindex?: boolean;
}

export default function NewsSEO({
  kind,
  path,
  title,
  description,
  keywords,
  article,
  breadcrumbs,
  items,
  noindex = false,
}: NewsSeoProps) {
  const { t, i18n } = useTranslation();

  useEffect(() => {
    const lang = normalizeLocale(i18n.language);
    // canonical 的语言前缀取自 URL，而不是界面语言：英文会话下访问 /news（中文 URL）
    // 时自指到 /en/news 会让中文 URL 声明成英文页的规范地址（改造前实测如此）。
    const canonical = `${BASE}${localePrefixOfPath(window.location.pathname)}${path}`;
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
    setMeta('robots', kind === 'error' || noindex ? NOINDEX_ROBOTS : INDEXABLE_ROBOTS);

    // ── canonical + hreflang（只声明真实存在的语言版本）────────
    setCanonical(canonical);
    setHreflang(buildHreflangEntries({ kind, path, lang, article }));

    // ── Open Graph / Twitter ─────────────────────────────────
    // 社交分享图：后台单独指定的 og_image_url 优先，否则回退到封面图
    const image = absoluteImage(article?.ogImage || article?.coverImage);
    setMetaProperty('og:type', kind === 'article' ? 'article' : 'website');
    setMetaProperty('og:site_name', siteName);
    setMetaProperty('og:title', resolvedTitle);
    setMetaProperty('og:description', resolvedDescription);
    setMetaProperty('og:url', canonical);
    setMetaProperty('og:locale', OG_LOCALE[lang] ?? 'zh_CN');
    setMetaProperty('og:image', image);
    setMetaProperty(
      'og:image:alt',
      article?.coverImageAlt || article?.title || resolvedTitle,
    );

    setMeta('twitter:card', 'summary_large_image');
    setMeta('twitter:title', resolvedTitle);
    setMeta('twitter:description', resolvedDescription);
    setMeta('twitter:image', image);

    // article:tag 多值；非文章页/无标签时也要清理上一次导航留下的标签
    setArticleTags(kind === 'article' && article ? article.tags : []);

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
          items,
          breadcrumbs,
        }),
      );
    }
    // t 是稳定引用；i18n.language 变化必须重跑
  }, [
    kind,
    path,
    title,
    description,
    keywords,
    article,
    breadcrumbs,
    items,
    noindex,
    t,
    i18n.language,
  ]);

  return null;
}

/**
 * hreflang：
 *  - 列表类页面三语都有（路由已建全），输出互指 + x-default → 中文
 *  - 文章只输出 `availableLocales` 里真实存在的版本：
 *      · 当前语言用 `article.slug`
 *      · 其他语言用 `article.translations[code].slug`
 *      · 中文条目：当前页就是中文用 `article.slug`，否则用 `article.canonicalSlug`（缺失跳过）
 *  - x-default 优先中文，中文不存在时取第一个可用语言
 */
export function buildHreflangEntries({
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

  const current = normalizeLocale(lang);
  const available = new Set<LocaleCode>(availableLocalesOf(article));
  const entries: { lang: string; href: string }[] = [];

  for (const code of LOCALE_CODES) {
    if (!available.has(code)) continue;

    let slug: string | undefined;
    if (code === 'zh-CN') {
      slug = current === 'zh-CN' ? article.slug : article.canonicalSlug ?? undefined;
    } else if (code === current) {
      slug = article.slug;
    } else {
      slug = article.translations?.[code]?.slug;
    }
    if (!slug) continue;

    entries.push({ lang: HREFLANG[code] ?? code, href: urlFor(`/news/${slug}`, code) });
  }

  // x-default：优先中文；中文不存在时取第一个可用语言
  const zh = entries.find((entry) => entry.lang === HREFLANG['zh-CN']);
  entries.push({ lang: 'x-default', href: zh?.href ?? entries[0]?.href ?? urlFor(path, current) });
  return entries;
}

/**
 * 文章 JSON-LD 图：BreadcrumbList + NewsArticle +（有效 FAQ 时）FAQPage。
 *
 * 面包屑最后一项固定指向 canonical 文章 URL —— 详情页传入的最后一项 path 为空串，
 * 旧实现会拼成首页；这里强制收口，避免结构化数据把文章面包屑指到站点根。
 */
export function buildArticleGraph({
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
  const geo = article.geo ?? null;

  const answer = geo?.answer?.trim() || undefined;
  const thingList = nonEmptyStrings(geo?.entities).map((name) => ({
    '@type': 'Thing',
    name,
  }));
  const citationUrls = (geo?.citations ?? [])
    .filter((citation) => citation && isHttpUrl(citation.url))
    .map((citation) => citation.url.trim());
  const faq = (geo?.faq ?? []).filter(
    (item) => item && item.question?.trim() && item.answer?.trim(),
  );

  const keywords = Array.from(
    new Set([...(article.seo.keywords ?? []), ...(article.tags ?? [])].map((k) => k.trim()).filter(Boolean)),
  ).join(', ');

  const breadcrumbItems = (breadcrumbs ?? []).map((crumb, index) => ({
    '@type': 'ListItem',
    position: index + 1,
    name: crumb.name,
    item: urlFor(crumb.path, lang),
  }));
  if (breadcrumbItems.length > 0) {
    // 末项必须是文章自身（canonical），不能是首页
    breadcrumbItems[breadcrumbItems.length - 1].item = canonical;
  } else {
    breadcrumbItems.push({
      '@type': 'ListItem',
      position: 1,
      name: article.title,
      item: canonical,
    });
  }

  const breadcrumbList = {
    '@type': 'BreadcrumbList',
    '@id': `${canonical}#breadcrumb`,
    itemListElement: breadcrumbItems,
  };

  const newsArticle = {
    '@type': 'NewsArticle',
    '@id': `${canonical}#article`,
    headline: article.title,
    description: article.seo.description ?? article.summary,
    abstract: answer,
    image: [absoluteImage(article.ogImage || article.coverImage)],
    datePublished: article.publishedAt ?? undefined,
    dateModified: article.updatedAt,
    inLanguage: article.contentLocale,
    mainEntityOfPage: canonical,
    articleSection: article.category?.name ?? undefined,
    keywords: keywords || undefined,
    about: thingList.length > 0 ? thingList : undefined,
    mentions: thingList.length > 0 ? thingList : undefined,
    citation: citationUrls.length > 0 ? citationUrls : undefined,
    speakable: {
      '@type': 'SpeakableSpecification',
      cssSelector: ['.news-geo__answer', '.news-faq'],
    },
    author: article.author ? { '@type': 'Person', name: article.author.name } : undefined,
    publisher: {
      '@type': 'Organization',
      name: siteName,
      url: BASE,
    },
    breadcrumb: { '@id': `${canonical}#breadcrumb` },
    isAccessibleForFree: true,
  };

  const graph: Record<string, unknown>[] = [breadcrumbList, newsArticle];

  if (faq.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${canonical}#faq`,
      mainEntity: faq.map((item) => ({
        '@type': 'Question',
        name: item.question.trim(),
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.answer.trim(),
        },
      })),
    });
  }

  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
}

/** 列表 JSON-LD 图：CollectionPage + ItemList（有 items 时）+ BreadcrumbList（有 breadcrumbs 时） */
export function buildListGraph({
  canonical,
  siteName,
  lang,
  title,
  description,
  items,
  breadcrumbs,
}: {
  canonical: string;
  siteName: string;
  lang: string;
  title: string;
  description: string;
  items?: { name: string; path: string }[];
  breadcrumbs?: { name: string; path: string }[];
}) {
  const graph: Record<string, unknown>[] = [
    {
      '@type': 'CollectionPage',
      '@id': `${canonical}#page`,
      url: canonical,
      name: title,
      description,
      inLanguage: lang,
      isPartOf: { '@type': 'WebSite', name: siteName, url: BASE },
    },
  ];

  if (items && items.length > 0) {
    graph.push({
      '@type': 'ItemList',
      '@id': `${canonical}#itemlist`,
      name: title,
      numberOfItems: items.length,
      itemListElement: items.map((item, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: item.name,
        url: urlFor(item.path, lang),
      })),
    });
  }

  if (breadcrumbs && breadcrumbs.length > 0) {
    graph.push({
      '@type': 'BreadcrumbList',
      '@id': `${canonical}#breadcrumb`,
      itemListElement: breadcrumbs.map((crumb, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: crumb.name,
        item: urlFor(crumb.path, lang),
      })),
    });
  }

  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
}
