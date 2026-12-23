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
import { LOCALE_CODES, localePrefix } from '@/i18n/localePrefixes';
import { SITE_ORIGIN } from '@/config/site';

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
  title: string;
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
    const prefix = localized ? localePrefix(lang) : '';
    const canonical = `${BASE}${prefix}${path}`;

    document.title = title;

    setMeta('description', description);
    if (keywords) setMeta('keywords', keywords);
    setMeta('robots', noindex ? NOINDEX_ROBOTS : INDEXABLE_ROBOTS);

    setMetaProperty('og:title', title);
    setMetaProperty('og:description', description);
    setMetaProperty('og:type', 'website');
    setMetaProperty('og:url', canonical);
    setMetaProperty('og:locale', OG_LOCALE[lang] ?? 'zh_CN');
    setMetaProperty('og:site_name', t('pages.home.seo.siteName'));
    setMetaProperty('og:image', ogImage);
    setMetaProperty('og:image:alt', title);

    setMeta('twitter:card', 'summary_large_image');
    setMeta('twitter:title', title);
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
            { name: title, path },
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
      name: title,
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
