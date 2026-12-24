/**
 * PageSEO — 通用公开页 <head> 注入（GEO / Schema.org）
 *
 * 适用：没有独立 SEO 组件的公开信息页（/docs、/faqs、/about、/careers、
 * /privacy、/terms、/api-docs）与原料目录列表页（/peptide-dictionary、/herb-dictionary）。
 *
 * 与 HomeSEO / NewsSEO 共用 components/seo/head.ts 的纯 DOM 助手，不另起一套写法。
 *
 * 输出：
 *   - title / description / keywords / robots（max-snippet:-1 放开 AI 摘录）
 *   - Open Graph + Twitter Card
 *   - canonical（localized 时按「页×语言」自指）+ hreflang（localized 时三语互指）
 *   - JSON-LD：WebPage（或 AboutPage / CollectionPage / TechArticle / FAQPage）
 *     + BreadcrumbList + 调用方追加的节点（如 FAQPage）
 *
 * 协议纪律：对外 URL 一律 https://rmfood.cn（apex，无 www），源集中在 config/site.ts。
 */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { setCanonical, setHreflang, setJsonLd, setMeta, setMetaProperty } from '@/components/seo/head';
import { LOCALE_CODES, localePrefix, localePrefixOfPath } from '@/i18n/localePrefixes';
import { SITE_ORIGIN } from '@/config/site';
import { matchRouteTitle } from '@/config/routeTitles';
import { composePageTitle } from '@/utils/documentTitle';

const BASE = SITE_ORIGIN;
const DEFAULT_OG_IMAGE = `${BASE}/og-cover.png`;

const OG_LOCALE: Record<string, string> = {
  'zh-CN': 'zh_CN',
  'en-US': 'en_US',
  'de-DE': 'de_DE',
};

const INDEXABLE_ROBOTS =
  'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';
const NOINDEX_ROBOTS = 'noindex, follow';

export interface PageSEOProps {
  /** 路由路径（无语言前缀），如 '/docs' */
  path: string;
  /**
   * 页面名（不含站点名）。
   * 缺省时按 path 从 config/routeTitles.ts 解析 —— 推荐省略，
   * 这样 <title>、og:title、面包屑与 JSON-LD 的页面名只有一处数据源。
   */
  title?: string;
  description: string;
  keywords?: string;
  /** WebPage 子类型；默认 WebPage */
  type?: 'WebPage' | 'AboutPage' | 'CollectionPage' | 'TechArticle' | 'FAQPage';
  /** 该页是否拥有 /en /de 独立版本（原料目录两页为 true，信息页为 false） */
  localized?: boolean;
  /** 追加到 @graph 的节点（如 FAQPage、ItemList） */
  extraJsonLd?: Array<Record<string, unknown>>;
  /** 面包屑；缺省为「首页 → 当前页」 */
  breadcrumb?: Array<{ name: string; path: string }>;
  noindex?: boolean;
  ogImage?: string;
}

export default function PageSEO({
  path,
  title,
  description,
  keywords,
  type = 'WebPage',
  localized = false,
  extraJsonLd,
  breadcrumb,
  noindex = false,
  ogImage = DEFAULT_OG_IMAGE,
}: PageSEOProps) {
  const { t, i18n } = useTranslation();

  useEffect(() => {
    const lang = i18n.language;
    // canonical 的语言前缀必须取自 URL，而不是界面语言：
    // 英文会话下访问 /peptide-dictionary（无前缀 = 中文 URL），自指到
    // /en/peptide-dictionary 会把中文 URL 声明成英文页的规范地址（改造前实测如此）。
    const prefix = localized ? localePrefixOfPath(window.location.pathname) : '';
    const canonical = `${BASE}${prefix}${path}`;

    // 标题：页面名优先用入参，缺省回落到路由标题表（与 TitleManager 同源同格式）。
    // 站点名后缀与分隔符由 composePageTitle 统一，避免「… — 莱茵分子 RMFOOD」
    // 与「… · 莱茵分子」两套写法并存（改造前 /docs 与 /platform 就不一致）。
    const rule = matchRouteTitle(path);
    const titleLang = rule?.lng ?? lang;
    const pageTitle = title ?? (rule ? t(rule.key, { lng: titleLang }) : '');
    const siteName = t('pages.home.seo.siteName', { lng: titleLang });

    // 详情页的 <title> 由 TitleManager 统一成「名称 · 类型 · 站点名」，
    // 名称是数据到达后才登记的动态值。这里再写一次会把它覆盖成「名称 · 站点名」，
    // 两套写法还会互相闪，所以详情页只出 head（canonical / og / JSON-LD），不碰 title。
    if (!rule?.detail) {
      document.title = composePageTitle(pageTitle, siteName, rule?.raw);
    }

    setMeta('description', description);
    if (keywords) setMeta('keywords', keywords);
    setMeta('robots', noindex ? NOINDEX_ROBOTS : INDEXABLE_ROBOTS);

    setMetaProperty('og:title', pageTitle);
    setMetaProperty('og:description', description);
    setMetaProperty('og:type', 'website');
    setMetaProperty('og:url', canonical);
    setMetaProperty('og:locale', OG_LOCALE[lang] ?? 'zh_CN');
    setMetaProperty('og:site_name', siteName);
    setMetaProperty('og:image', ogImage);
    setMetaProperty('og:image:alt', pageTitle);

    setMeta('twitter:card', 'summary_large_image');
    setMeta('twitter:title', pageTitle);
    setMeta('twitter:description', description);
    setMeta('twitter:image', ogImage);

    setCanonical(canonical);

    // hreflang 只对真实存在三语版本的页面输出；信息页仅中文，不得伪造 /en /de 变体。
    // 非本地化页还要显式清空：SPA 从 /en/* 经客户端路由切到 /about 时，
    // 上一页的 alternates 仍留在 <head>，不清理就会声明不存在的语言版本。
    if (localized) {
      setHreflang([
        ...LOCALE_CODES.map((code) => ({ lang: code, href: `${BASE}${localePrefix(code)}${path}` })),
        { lang: 'x-default', href: `${BASE}${path}` },
      ]);
    } else {
      setHreflang([]);
    }

    const crumbs =
      breadcrumb && breadcrumb.length > 0
        ? breadcrumb
        : [
            { name: t('nav.public.home'), path: '/' },
            { name: pageTitle, path },
          ];
    const breadcrumbNode = {
      '@type': 'BreadcrumbList',
      '@id': `${canonical}#breadcrumb`,
      itemListElement: crumbs.map((c, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: c.name,
        item: `${BASE}${c.path}`,
      })),
    };

    const webPageNode = {
      '@type': type,
      '@id': `${canonical}#webpage`,
      url: canonical,
      name: pageTitle,
      description,
      inLanguage: lang,
      isPartOf: { '@id': `${BASE}/#website` },
      publisher: { '@id': `${BASE}/#organization` },
      breadcrumb: { '@id': `${canonical}#breadcrumb` },
    };

    setJsonLd({
      '@context': 'https://schema.org',
      '@graph': [webPageNode, breadcrumbNode, ...(extraJsonLd ?? [])],
    });
  }, [t, i18n.language, path, title, description, keywords, type, localized, breadcrumb, noindex, ogImage, extraJsonLd]);

  return null;
}
