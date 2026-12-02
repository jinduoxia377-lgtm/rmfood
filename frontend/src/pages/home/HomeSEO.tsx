/**
 * HomeSEO — 企业官网首页元信息
 *
 * 首页持有站点级身份（canonical = http://rmfood.cn/），
 * 与落地页（canonical = http://rmfood.cn/landing）互不争抢。
 *
 * i18n：title / description / keywords / JSON-LD 文案均经 t('pages.home.seo.*') 路由；
 *   og:locale 由 i18n.language 动态映射（zh-CN→zh_CN / en-US→en_US / de-DE→de_DE）。
 *
 * 协议纪律：所有 URL 一律 http://（生产 https 不可达），严禁混入 https。
 */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { setMeta, setMetaProperty, setCanonical, setJsonLd } from '@/components/seo/head';

// 首页 canonical：根域（首页即站点主入口）
const SITE_URL = 'http://rmfood.cn/';

// og:locale 需下划线格式（zh_CN），与 i18n.language（zh-CN）不同
const OG_LOCALE: Record<string, string> = {
  'zh-CN': 'zh_CN',
  'en-US': 'en_US',
  'de-DE': 'de_DE',
};

export default function HomeSEO() {
  const { t, i18n } = useTranslation();
  const ogLocale = OG_LOCALE[i18n.language] ?? 'zh_CN';

  useEffect(() => {
    const homeTitle = t('pages.home.seo.title');
    const homeDescription = t('pages.home.seo.description');
    const homeKeywords = t('pages.home.seo.keywords');
    const siteName = t('pages.home.seo.siteName');

    // ── JSON-LD：站点级身份（Organization + WebSite + SoftwareApplication）────────
    // 由渲染期 t() 组装，随语言切换更新。
    const jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Organization',
          '@id': 'http://rmfood.cn/#organization',
          name: siteName,
          url: SITE_URL,
          logo: {
            '@type': 'ImageObject',
            url: 'http://rmfood.cn/logo.png',
            width: 512,
            height: 512,
          },
          description: t('pages.home.seo.orgDescription'),
          foundingDate: '2018',
          sameAs: ['https://github.com/rmfood'],
          contactPoint: {
            '@type': 'ContactPoint',
            contactType: 'customer service',
            email: 'contact@rmfood.cn',
            areaServed: 'CN',
            availableLanguage: ['zh-CN'],
          },
        },
        {
          '@type': 'WebSite',
          '@id': 'http://rmfood.cn/#website',
          url: SITE_URL,
          name: siteName,
          description: t('pages.home.seo.websiteDescription'),
          publisher: { '@id': 'http://rmfood.cn/#organization' },
          inLanguage: i18n.language,
        },
        {
          '@type': 'SoftwareApplication',
          '@id': 'http://rmfood.cn/#software',
          name: t('pages.home.seo.appName'),
          url: SITE_URL,
          applicationCategory: 'MedicalApplication',
          operatingSystem: 'Web',
          description: t('pages.home.seo.appDescription'),
          publisher: { '@id': 'http://rmfood.cn/#organization' },
          featureList: [0, 1, 2, 3, 4].map((i) => t(`pages.home.seo.featureList.${i}`)),
        },
      ],
    };

    document.title = homeTitle;

    setMeta('description', homeDescription);
    setMeta('keywords', homeKeywords);
    setMeta('author', t('pages.home.seo.author'));
    setMeta('robots', 'index, follow, max-image-preview:large');

    setMetaProperty('og:title', homeTitle);
    setMetaProperty('og:description', homeDescription);
    setMetaProperty('og:type', 'website');
    setMetaProperty('og:url', SITE_URL);
    setMetaProperty('og:locale', ogLocale);
    setMetaProperty('og:site_name', siteName);
    setMetaProperty('og:image', 'http://rmfood.cn/og-cover.png');
    setMetaProperty('og:image:alt', t('pages.home.seo.ogImageAlt'));
    setMetaProperty('og:image:width', '1200');
    setMetaProperty('og:image:height', '630');
    setMetaProperty('og:image:type', 'image/png');

    setCanonical(SITE_URL);

    setMeta('twitter:card', 'summary_large_image');
    setMeta('twitter:title', homeTitle);
    setMeta('twitter:description', homeDescription);
    setMeta('twitter:creator', '@rmfood');
    setMeta('twitter:image', 'http://rmfood.cn/og-cover.png');
    setMeta('twitter:image:alt', t('pages.home.seo.ogImageAlt'));

    setJsonLd(jsonLd);
  }, [t, i18n.language, ogLocale]);

  // SEO 组件不渲染任何可见内容
  return null;
}
