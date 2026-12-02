/**
 * HomeSEO — 企业官网首页元信息
 *
 * 首页持有站点级身份（canonical = http://rmfood.cn/），
 * 与落地页（canonical = http://rmfood.cn/landing）互不争抢。
 *
 * 协议纪律：所有 URL 一律 http://（生产 https 不可达），严禁混入 https。
 */
import { useEffect } from 'react';
import { setMeta, setMetaProperty, setCanonical, setJsonLd } from '@/components/seo/head';

// 首页 canonical：根域（首页即站点主入口）
const SITE_URL = 'http://rmfood.cn/';
const SITE_NAME = '莱茵分子';
const HOME_TITLE = '莱茵分子 — 药食同源 AI 配方研发平台';
const HOME_DESCRIPTION =
  '莱茵分子 RMFOOD 配方设计平台，融合传统中医药食同源智慧与现代分子生物学数据库及优化算法，' +
  '辅助科研机构与企业实现科学、精准、可量化、个性化的功能性食品配方研发。';
const HOME_KEYWORDS =
  '莱茵分子,RMFOOD,药食同源,AI配方研发,功能性食品,TCMSP,活性肽,知识图谱,配方优化,合规检测,科研合作';

// ── JSON-LD：站点级身份（Organization + WebSite + SoftwareApplication）────────
const JSON_LD = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': 'http://rmfood.cn/#organization',
      name: '莱茵分子',
      url: SITE_URL,
      logo: {
        '@type': 'ImageObject',
        url: 'http://rmfood.cn/logo.png',
        width: 512,
        height: 512,
      },
      description:
        '莱茵分子是一家专注于药食同源AI配方研发平台的技术公司，整合传统中医智慧与现代分子生物学数据库。',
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
      name: SITE_NAME,
      description: '药食同源 AI 配方研发平台',
      publisher: { '@id': 'http://rmfood.cn/#organization' },
      inLanguage: 'zh-CN',
    },
    {
      '@type': 'SoftwareApplication',
      '@id': 'http://rmfood.cn/#software',
      name: '莱茵分子 AI 配方研发平台',
      url: SITE_URL,
      applicationCategory: 'MedicalApplication',
      operatingSystem: 'Web',
      description:
        '药食同源AI配方研发平台，整合TCMSP、DFBP、知识图谱等权威数据源，内置7种优化算法和5种协同机制，统一调度器。',
      publisher: { '@id': 'http://rmfood.cn/#organization' },
      featureList: [
        '多源知识融合',
        'AI智能配方设计',
        '安全合规检测',
        '全链路研发支撑',
        '权威数据资产',
      ],
    },
  ],
};

export default function HomeSEO() {
  useEffect(() => {
    document.title = HOME_TITLE;

    setMeta('description', HOME_DESCRIPTION);
    setMeta('keywords', HOME_KEYWORDS);
    setMeta('author', '莱茵分子研发团队');
    setMeta('robots', 'index, follow, max-image-preview:large');

    setMetaProperty('og:title', HOME_TITLE);
    setMetaProperty('og:description', HOME_DESCRIPTION);
    setMetaProperty('og:type', 'website');
    setMetaProperty('og:url', SITE_URL);
    setMetaProperty('og:locale', 'zh_CN');
    setMetaProperty('og:site_name', SITE_NAME);
    setMetaProperty('og:image', 'http://rmfood.cn/og-cover.png');
    setMetaProperty('og:image:alt', '莱茵分子 药食同源 AI 配方研发平台');
    setMetaProperty('og:image:width', '1200');
    setMetaProperty('og:image:height', '630');
    setMetaProperty('og:image:type', 'image/png');

    setCanonical(SITE_URL);

    setMeta('twitter:card', 'summary_large_image');
    setMeta('twitter:title', HOME_TITLE);
    setMeta('twitter:description', HOME_DESCRIPTION);
    setMeta('twitter:creator', '@rmfood');
    setMeta('twitter:image', 'http://rmfood.cn/og-cover.png');
    setMeta('twitter:image:alt', '莱茵分子 药食同源 AI 配方研发平台');

    setJsonLd(JSON_LD);
  }, []);

  // SEO 组件不渲染任何可见内容
  return null;
}
