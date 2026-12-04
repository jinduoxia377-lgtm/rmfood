/**
 * HomeSEO — 企业官网首页 / 各 section 独立路由页 元信息
 *
 * 首页（不传 seoPath）持有站点级身份：canonical = http://rmfood.cn/。
 * section 页（传 seoPath，如 '/platform'）持有该页 canonical，与首页/落地页互不争抢。
 *
 * i18n：title / description / keywords / JSON-LD 文案均经 t() 路由。
 *   - 首页用 pages.home.seo.*。
 *   - section 页复用现有 section 标题/导语 key（不新增 i18n key），见 SECTION_SEO。
 *   og:locale 由 i18n.language 动态映射（zh-CN→zh_CN / en-US→en_US / de-DE→de_DE）。
 *
 * canonical / og:url 按「页×语言」推导（BASE = http://rmfood.cn，全程 http:// + apex）：
 *   zh → BASE + seoPath        en → BASE + /en + seoPath        de → BASE + /de + seoPath
 *   首页 seoPath=''：zh → /    en → /en    de → /de（回到既有自指）。
 * hreflang：每页一组互指（zh→{path}、en→/en{path}、de→/de{path}、x-default→zh）。
 *
 * 协议纪律：所有 URL 一律 http://（生产 https 不可达），严禁混入 https / www。
 */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { setMeta, setMetaProperty, setCanonical, setJsonLd } from '@/components/seo/head';

const BASE = 'http://rmfood.cn';

// og:locale 需下划线格式（zh_CN），与 i18n.language（zh-CN）不同
const OG_LOCALE: Record<string, string> = {
  'zh-CN': 'zh_CN',
  'en-US': 'en_US',
  'de-DE': 'de_DE',
};

// 语言前缀：zh 无前缀，en/de 各自独立语言 URL（hreflang 语义）
const LANG_PREFIX: Record<string, string> = {
  'zh-CN': '',
  'en-US': '/en',
  'de-DE': '/de',
};

// section 页的 title/description 兜底 key：全部复用现有 i18n key，不新增。
// 首页（seoPath 为空/未传）不走此表，用 pages.home.seo.*。
// descKeys 为候选链：取第一个非空翻译（pillars/stories 无 lead，回落到 eyebrow/title）。
const SECTION_SEO: Record<string, { titleKey: string; descKeys: string[] }> = {
  '/about-platform': {
    titleKey: 'pages.about.seo.title',
    descKeys: ['pages.about.seo.description'],
  },
  '/platform': {
    titleKey: 'pages.home.pillars.title',
    descKeys: ['pages.home.pillars.eyebrow', 'pages.home.pillars.title'],
  },
  '/innovation': {
    titleKey: 'pages.home.innovation.title',
    descKeys: ['pages.home.innovation.lead'],
  },
  '/data': {
    titleKey: 'pages.home.dataAssets.title',
    descKeys: ['pages.home.dataAssets.lead'],
  },
  '/stories': {
    titleKey: 'pages.home.stories.title',
    descKeys: ['pages.home.stories.eyebrow', 'pages.home.stories.title'],
  },
};

export default function HomeSEO({ seoPath = '' }: { seoPath?: string }) {
  const { t, i18n } = useTranslation();
  const ogLocale = OG_LOCALE[i18n.language] ?? 'zh_CN';

  useEffect(() => {
    const siteName = t('pages.home.seo.siteName');

    // canonical 按「页×语言」自指；og:url 同步。首页 seoPath='' 回到 /、/en、/de。
    const prefix = LANG_PREFIX[i18n.language] ?? '';
    const canonical = `${BASE}${prefix}${seoPath}`;

    // hreflang：每页一组互指（x-default 指向中文页）
    const hreflang = [
      { lang: 'zh-CN', href: `${BASE}${seoPath}` },
      { lang: 'en-US', href: `${BASE}/en${seoPath}` },
      { lang: 'de-DE', href: `${BASE}/de${seoPath}` },
      { lang: 'x-default', href: `${BASE}${seoPath}` },
    ];

    // 标题/描述：section 页复用现有 key 兜底，首页用 seo.*。
    // description 走 descKeys 候选链，取第一个非空翻译。
    const sectionSeo = SECTION_SEO[seoPath];
    const title = sectionSeo ? t(sectionSeo.titleKey) : t('pages.home.seo.title');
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
        '@id': 'http://rmfood.cn/#organization',
        name: siteName,
        url: 'http://rmfood.cn/',
        logo: {
          '@type': 'ImageObject',
          url: 'http://rmfood.cn/logo.png',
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
        '@id': 'http://rmfood.cn/#website',
        url: 'http://rmfood.cn/',
        name: siteName,
        description: t('pages.home.seo.websiteDescription'),
        publisher: { '@id': 'http://rmfood.cn/#organization' },
        inLanguage: i18n.language,
      },
      {
        '@type': 'SoftwareApplication',
        '@id': 'http://rmfood.cn/#software',
        name: t('pages.home.seo.appName'),
        url: canonical,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web',
        description: t('pages.home.seo.appDescription'),
        publisher: { '@id': 'http://rmfood.cn/#organization' },
        featureList: [0, 1, 2, 3, 4].map((i) => t(`pages.home.seo.featureList.${i}`)),
      },
    ];

    // about 页专属 AboutPage 节点：name/description/url 走 pages.about.seo.*，
    // 与首页 SoftwareApplication 身份区分，指向 /about-platform canonical。
    if (seoPath === '/about-platform') {
      graph.push({
        '@type': 'AboutPage',
        '@id': `${canonical}#aboutpage`,
        name: t('pages.about.seo.title'),
        description: t('pages.about.seo.description'),
        url: canonical,
        inLanguage: i18n.language,
        publisher: { '@id': 'http://rmfood.cn/#organization' },
        mainEntity: { '@id': 'http://rmfood.cn/#software' },
      });
    }

    const jsonLd = {
      '@context': 'https://schema.org',
      '@graph': graph,
    };

    document.title = title;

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
    setMetaProperty('og:image', 'http://rmfood.cn/og-cover.png');
    setMetaProperty('og:image:alt', t('pages.home.seo.ogImageAlt'));
    setMetaProperty('og:image:width', '1200');
    setMetaProperty('og:image:height', '630');
    setMetaProperty('og:image:type', 'image/png');

    setCanonical(canonical);

    setMeta('twitter:card', 'summary_large_image');
    setMeta('twitter:title', title);
    setMeta('twitter:description', description);
    setMeta('twitter:creator', '@rmfood');
    setMeta('twitter:image', 'http://rmfood.cn/og-cover.png');
    setMeta('twitter:image:alt', t('pages.home.seo.ogImageAlt'));

    setJsonLd(jsonLd);
  }, [t, i18n.language, ogLocale, seoPath]);

  // SEO 组件不渲染任何可见内容
  return null;
}

/**
 * 写入一组 <link rel="alternate" hreflang>。
 * 先清理本组件此前写入的（data-hreflang 标记），避免语言切换/页间导航叠加重复标签。
 */
function setHreflang(entries: Array<{ lang: string; href: string }>) {
  document.querySelectorAll('link[rel="alternate"][data-hreflang]').forEach((el) => el.remove());
  for (const { lang, href } of entries) {
    const link = document.createElement('link');
    link.setAttribute('rel', 'alternate');
    link.setAttribute('hreflang', lang);
    link.setAttribute('href', href);
    link.setAttribute('data-hreflang', 'true');
    document.head.appendChild(link);
  }
}
