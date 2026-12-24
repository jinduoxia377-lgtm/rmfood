/**
 * HomeSEO — 企业官网首页 / 各 section 独立路由页 元信息
 *
 * 首页（不传 seoPath）持有站点级身份：canonical = https://rmfood.cn/。
 * section 页（传 seoPath，如 '/platform'）持有该页 canonical，与首页/落地页互不争抢。
 *
 * i18n：title / description / keywords / JSON-LD 文案均经 t() 路由。
 *   - 首页用 pages.home.seo.*。
 *   - section 页复用现有 section 标题/导语 key（不新增 i18n key），见 SECTION_SEO。
 *   og:locale 由 i18n.language 动态映射（zh-CN→zh_CN / en-US→en_US / de-DE→de_DE）。
 *
 * canonical / og:url 按「页×语言」推导（BASE = SITE_ORIGIN，全程 https:// + apex）：
 *   zh → BASE + seoPath        en → BASE + /en + seoPath        de → BASE + /de + seoPath
 *   首页 seoPath=''：zh → /    en → /en    de → /de（回到既有自指）。
 * hreflang：每页一组互指（zh→{path}、en→/en{path}、de→/de{path}、x-default→zh）。
 *
 * 协议纪律：所有 URL 一律 https://（apex，无 www），源集中在 config/site.ts，严禁就地写死字面量。
 */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { setMeta, setMetaProperty, setCanonical, setJsonLd, setHreflang } from '@/components/seo/head';
// 语言前缀与语言清单统一来自 i18n/localePrefixes（三种语言的唯一权威）
import { LOCALE_CODES, localePrefix, localePrefixOfPath } from '@/i18n/localePrefixes';
// 站点对外源唯一来源（apex + https），见 config/site.ts
import { SITE_ORIGIN } from '@/config/site';
// 页面名唯一数据源（与 TitleManager 共用同一张表）
import { matchRouteTitle } from '@/config/routeTitles';
import { composePageTitle } from '@/utils/documentTitle';

const BASE = SITE_ORIGIN;

// og:locale 需下划线格式（zh_CN），与 i18n.language（zh-CN）不同
const OG_LOCALE: Record<string, string> = {
  'zh-CN': 'zh_CN',
  'en-US': 'en_US',
  'de-DE': 'de_DE',
};

// 语言前缀：zh 无前缀，en/de 各自独立语言 URL（hreflang 语义）。
// 取值来自 i18n/localePrefixes，此处不再维护本地映射表。

// section 页的 title/description 兜底 key：全部复用现有 i18n key，不新增。
// 首页（seoPath 为空/未传）不走此表，用 pages.home.seo.*。
// descKeys 为候选链：取第一个非空翻译（pillars/stories 无 lead，回落到 eyebrow/title）。
// 页面名不再写在这里：统一由 config/routeTitles.ts 按 seoPath 解析，
// 避免「表格一套、SEO 组件另一套」——改造前 /about-platform 的标题就是这么写坏的。
const SECTION_SEO: Record<string, { descKeys: string[] }> = {
  '/about-platform': {
    descKeys: ['pages.about.seo.description'],
  },
  '/platform': {
    descKeys: ['pages.home.pillars.eyebrow', 'pages.home.pillars.title'],
  },
  '/innovation': {
    descKeys: ['pages.home.innovation.lead'],
  },
  '/data': {
    descKeys: ['pages.home.dataAssets.lead'],
  },
  '/stories': {
    descKeys: ['pages.home.stories.eyebrow', 'pages.home.stories.title'],
  },
};

export default function HomeSEO({ seoPath = '' }: { seoPath?: string }) {
  const { t, i18n } = useTranslation();
  const ogLocale = OG_LOCALE[i18n.language] ?? 'zh_CN';

  useEffect(() => {
    const siteName = t('pages.home.seo.siteName');

    // canonical 按「页×语言」自指；og:url 同步。首页 seoPath='' 回到 /、/en、/de。
    // canonical 的语言前缀取自 URL（而不是界面语言）：/en/platform 在中文界面下
    // 仍须自指 /en/platform，否则中英文页面互相声明对方为规范地址。
    const prefix = localePrefixOfPath(window.location.pathname);
    const canonical = `${BASE}${prefix}${seoPath}`;

    // hreflang：每页一组互指（x-default 指向中文页）。
    // 三种语言的 URL 由 LOCALE_CODES + localePrefix 生成，新增语言时不必再改这里。
    const hreflang = [
      ...LOCALE_CODES.map((code) => ({ lang: code, href: `${BASE}${localePrefix(code)}${seoPath}` })),
      { lang: 'x-default', href: `${BASE}${seoPath}` },
    ];

    // 标题/描述：section 页复用现有 key 兜底，首页用 seo.*。
    // description 走 descKeys 候选链，取第一个非空翻译。
    const sectionSeo = SECTION_SEO[seoPath];
    // 页面名：路由标题表是唯一数据源（首页 key 自带 raw，原样输出）。
    const rule = matchRouteTitle(seoPath || '/');
    const title = rule ? t(rule.key) : t('pages.home.seo.title');
    let description = t('pages.home.seo.description');
    if (sectionSeo) {
      for (const k of sectionSeo.descKeys) {
        const v = t(k);
        if (v && v !== k) { description = v; break; }
      }
    }
    const keywords = t('pages.home.seo.keywords');

    // ── JSON-LD：站点级身份（Organization + WebSite + SoftwareApplication）────────
    // Organization / WebSite 为站点级共用节点（@id 固定、url 持根域）；
    // SoftwareApplication 的 url 用当前页 canonical，使每页身份可区分。
    const graph: Array<Record<string, unknown>> = [
      {
        '@type': 'Organization',
        '@id': 'https://rmfood.cn/#organization',
        name: siteName,
        url: 'https://rmfood.cn/',
        logo: {
          '@type': 'ImageObject',
          url: 'https://rmfood.cn/logo.png',
          width: 512,
          height: 512,
        },
        description: t('pages.home.seo.orgDescription'),
        foundingDate: '2018',
        contactPoint: {
          '@type': 'ContactPoint',
          contactType: 'customer service',
          email: 'contact@rmfood.cn',
          areaServed: 'CN',
          availableLanguage: ['zh-CN', 'en-US', 'de-DE'],
        },
      },
      {
        '@type': 'WebSite',
        '@id': 'https://rmfood.cn/#website',
        url: 'https://rmfood.cn/',
        name: siteName,
        description: t('pages.home.seo.websiteDescription'),
        publisher: { '@id': 'https://rmfood.cn/#organization' },
        inLanguage: i18n.language,
      },
      {
        '@type': 'SoftwareApplication',
        '@id': 'https://rmfood.cn/#software',
        name: t('pages.home.seo.appName'),
        url: canonical,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web',
        description: t('pages.home.seo.appDescription'),
        publisher: { '@id': 'https://rmfood.cn/#organization' },
        featureList: [0, 1, 2, 3, 4].map((i) => t(`pages.home.seo.featureList.${i}`)),
      },
    ];

    // about 页专属 AboutPage 节点：name/description/url 走 pages.about.seo.*，
    // 与首页 SoftwareApplication 身份区分，指向 /about-platform canonical。
    if (seoPath === '/about-platform') {
      graph.push({
        '@type': 'AboutPage',
        '@id': `${canonical}#aboutpage`,
        name: t('titles.routes.aboutPlatform'),
        description: t('pages.about.seo.description'),
        url: canonical,
        inLanguage: i18n.language,
        publisher: { '@id': 'https://rmfood.cn/#organization' },
        mainEntity: { '@id': 'https://rmfood.cn/#software' },
      });
    }

    const jsonLd = {
      '@context': 'https://schema.org',
      '@graph': graph,
    };

    document.title = composePageTitle(title, siteName, rule?.raw);

    setMeta('description', description);
    setMeta('keywords', keywords);
    setMeta('author', t('pages.home.seo.author'));
    setMeta('robots', 'index, follow, max-image-preview:large');

    // hreflang 互指：setMeta 复用同一 <link rel=alternate>？—— head.ts 的 setMeta 针对
    // <meta> 标签，hreflang 需 <link rel=alternate hreflang>，故单独写。
    setHreflang(hreflang);

    setMetaProperty('og:title', title);
    setMetaProperty('og:description', description);
    setMetaProperty('og:type', 'website');
    setMetaProperty('og:url', canonical);
    setMetaProperty('og:locale', ogLocale);
    setMetaProperty('og:site_name', siteName);
    setMetaProperty('og:image', 'https://rmfood.cn/og-cover.png');
    setMetaProperty('og:image:alt', t('pages.home.seo.ogImageAlt'));
    setMetaProperty('og:image:width', '1200');
    setMetaProperty('og:image:height', '630');
    setMetaProperty('og:image:type', 'image/png');

    setCanonical(canonical);

    setMeta('twitter:card', 'summary_large_image');
    setMeta('twitter:title', title);
    setMeta('twitter:description', description);
    setMeta('twitter:creator', '@rmfood');
    setMeta('twitter:image', 'https://rmfood.cn/og-cover.png');
    setMeta('twitter:image:alt', t('pages.home.seo.ogImageAlt'));

    setJsonLd(jsonLd);
  }, [t, i18n.language, ogLocale, seoPath]);

  // SEO 组件不渲染任何可见内容
  return null;
}

/**
 * 写入一组 <link rel="alternate" hreflang>。
 * 实现已提到 components/seo/head.ts（landing 复用同一份），此处仅保留导入。
 */
