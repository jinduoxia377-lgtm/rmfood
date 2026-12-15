/**
 * SEO 组件 — 莱茵分子落地页元信息
 *
 * 采用 React 内联方式（useEffect + DOM）管理 document head，
 * 不依赖 react-helmet 等外部库。
 *
 * 包含：
 *   - <title> + meta[name=description/keywords/author/robots]
 *   - Open Graph 标签（og:title, og:description, og:type, og:url, og:locale, og:image）
 *   - Twitter Card 标签（twitter:card, twitter:title, twitter:description, twitter:creator）
 *   - JSON-LD 结构化数据（Organization + SoftwareApplication + WebSite + FAQPage）
 */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '@/i18n';
import { faqs } from './data/faqs';
import { dataSources } from './data/dataSources';
import { pipelineSteps } from './data/pipeline';
import { buildPeptideItemList } from './data/peptideItemList';
// 共享 head 助手（与 HomeSEO 共用，见 components/seo/head.ts）
import { setMeta, setMetaProperty, setCanonical, setJsonLd, setHreflang } from '@/components/seo/head';

// ── 基础元信息 ──────────────────────────────────────────────────
// ⚠️ 协议必须是 http：实测 https 443 完全不可达(status=000)，只有 http 可访问。
//    首页（/）持有站点级 canonical http://rmfood.cn/；本促销落地页已移至 /landing，
//    故 canonical / og:url 统一改为 http://rmfood.cn/landing，避免与首页争抢根 canonical。
const LANDING_URL = 'http://rmfood.cn/landing';
const SITE_NAME = '莱茵分子';
const SITE_DESCRIPTION =
  '莱茵分子是药食同源AI配方研发平台，整合TCMSP、DFBP、Neo4j知识图谱等权威数据源，' +
  '提供从原料筛选、配伍禁忌检测、合规审查到配方校验的完整工作流。内置7种优化算法、' +
  '5种协同机制与统一调度器，帮助研发机构实现个性化配方设计与机理阐释。';
const SITE_KEYWORDS =
  '药食同源,AI配方研发,中医食疗,TCMSP,活性肽,知识图谱,配方优化,合规检测,莱茵分子,药食同源平台,' +
  '食源性多肽,食源肽原料,大豆肽,胶原蛋白肽,牛骨胶原蛋白肽,豌豆肽,乳清肽';
const SITE_AUTHOR = '莱茵分子研发团队';

// ── JSON-LD 结构化数据 ─────────────────────────────────────────

const JSON_LD = {
  '@context': 'https://schema.org',
  '@graph': [
    // Organization
    {
      '@type': 'Organization',
      '@id': 'http://rmfood.cn/#organization',
      name: '莱茵分子',
      url: 'http://rmfood.cn/',
      logo: {
        '@type': 'ImageObject',
        url: 'http://rmfood.cn/logo.png',
        width: 512,
        height: 512,
      },
      description:
        '莱茵分子是一家专注于药食同源AI配方研发平台的技术公司，整合传统中医智慧与现代分子生物学数据库。',
      foundingDate: '2025',
      sameAs: ['https://github.com/rmfood'],
      contactPoint: {
        '@type': 'ContactPoint',
        contactType: 'customer service',
        email: 'contact@rmfood.cn',
        areaServed: 'CN',
        // 站点实际提供三语（/、/en、/de 各有独立 URL 与文案），
        // 此前只声明 zh-CN，与事实不符。
        availableLanguage: ['zh-CN', 'en-US', 'de-DE'],
      },
    },
    // SoftwareApplication（站点级身份 Organization / WebSite 现由首页 HomeSEO 持有，
    // 此处仅保留落地页内容相关的 SoftwareApplication + FAQ + HowTo + Dataset + ItemList）
    {
      '@type': 'SoftwareApplication',
      '@id': 'http://rmfood.cn/landing#software',
      name: '莱茵分子 AI 配方研发平台',
      url: LANDING_URL,
      applicationCategory: 'MedicalApplication',
      operatingSystem: 'Web',
      description:
        '药食同源AI配方研发平台，整合TCMSP、DFBP、知识图谱等权威数据源，内置7种优化算法和5种协同机制，统一调度器。',
      offers: {
        '@type': 'AggregateOffer',
        lowPrice: '0',
        highPrice: '9999',
        priceCurrency: 'CNY',
        offerCount: '3',
      },
      featureList: [
        'AI智能配方对话',
        '7种优化算法引擎',
        '5种协同作用机制',
        '统一调度器',
        '合规检测与配伍禁忌',
        '权威数据源同步',
        '企业团队协作',
        '实验数据管理',
      ],
    },
    // FAQPage — 由 faqs.ts 单一来源生成，保证与页面 FAQ 100% 一致
    {
      '@type': 'FAQPage',
      '@id': 'http://rmfood.cn/landing#faq',
      mainEntity: faqs.map((q) => ({
        '@type': 'Question',
        name: i18n.t(q.qKey),
        acceptedAnswer: {
          '@type': 'Answer',
          text: i18n.t(q.aKey),
        },
      })),
    },
    // HowTo — 5 步研发全链路（来自 pipeline.ts 真实工作流）
    {
      '@type': 'HowTo',
      '@id': 'http://rmfood.cn/landing#pipeline',
      name: '药食同源配方研发全链路',
      description: '从想法到配方的端到端五步研发流程：配方设计 → 安全合规 → 实验验证 → COA 出具 → 学术报告。',
      step: pipelineSteps.map((s, i) => ({
        '@type': 'HowToStep',
        position: s.order,
        name: i18n.t(s.titleKey),
        text: i18n.t(s.descKey),
        url: `${LANDING_URL}#step-${i + 1}`,
      })),
    },
    // Dataset — 把 6 大真实数据源结构化为可被 AI 引用的证据来源
    ...dataSources.map((ds) => ({
      '@type': 'Dataset',
      '@id': `http://rmfood.cn/#dataset-${ds.id}`,
      name: ds.name,
      alternateName: ds.subtitle,
      description: ds.desc,
      isAccessibleForFree: true,
      creator: { '@id': 'http://rmfood.cn/#organization' },
      keywords: ds.features.join(','),
      ...(ds.links && ds.links.length > 0
        ? {
            distribution: ds.links.map((l) => ({
              '@type': 'DataDownload',
              name: l.label,
              url: l.url,
            })),
          }
        : {}),
    })),
    // ItemList — 原料供应目录（可见内容的结构化索引；不是 Dataset，避免伪造"已发布数据集"）
    // 单一来源：由 data/peptideItemList.ts 的纯函数生成，与静态构建脚本共用，杜绝双源脱节。
    // 注意：ItemList 是 @graph 里的单个对象元素，直接放置即可（非 dataSources 那种数组展开）。
    buildPeptideItemList(),
  ],
};

// ── 主组件 ──────────────────────────────────────────────────────
// setMeta / setMetaProperty / setCanonical / setSetJsonLd / setHreflang
// 均来自 components/seo/head.ts 共享实现。

/** 语言 → URL 前缀（zh 无前缀，en/de 各自独立语言 URL，与 HomeSEO 的约定一致）。 */
const LANG_PREFIX: Record<string, string> = {
  'zh-CN': '',
  'en-US': '/en',
  'de-DE': '/de',
};

/** 语言 → OG locale（Open Graph 用下划线写法）。 */
const OG_LOCALE: Record<string, string> = {
  'zh-CN': 'zh_CN',
  'en-US': 'en_US',
  'de-DE': 'de_DE',
};

export default function SEO() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;

  useEffect(() => {
    const prefix = LANG_PREFIX[lang] ?? '';
    const landingUrl = `http://rmfood.cn${prefix}/landing`;
    const ogLocale = OG_LOCALE[lang] ?? 'zh_CN';

    // 文案全部按语言取（此前是硬编码中文常量）。
    const title = t('pages.landing.seo.title');
    const description = t('pages.landing.seo.description');
    const keywords = t('pages.landing.seo.keywords');
    const siteName = t('pages.landing.seo.siteName');

    document.title = title;

    // 基础 meta
    setMeta('description', description);
    setMeta('keywords', keywords);
    setMeta('author', SITE_AUTHOR);
    setMeta('robots', 'index, follow, max-image-preview:large');

    // Open Graph
    setMetaProperty('og:title', title);
    setMetaProperty('og:description', description);
    setMetaProperty('og:type', 'website');
    setMetaProperty('og:url', landingUrl);
    setMetaProperty('og:locale', ogLocale);
    setMetaProperty('og:site_name', siteName);
    setMetaProperty('og:image', 'http://rmfood.cn/og-cover.png');
    setMetaProperty('og:image:alt', title);
    setMetaProperty('og:image:width', '1200');
    setMetaProperty('og:image:height', '630');
    setMetaProperty('og:image:type', 'image/png');

    // Canonical：按「页 × 语言」自指（与 HomeSEO 同规则）。
    // 此前恒为 http://rmfood.cn/landing —— /en/landing 会指回中文版，形成错误 canonical。
    setCanonical(landingUrl);

    // hreflang 互指（x-default 指向中文页），与 HomeSEO 同一组语义。
    setHreflang([
      { lang: 'zh-CN', href: 'http://rmfood.cn/landing' },
      { lang: 'en-US', href: 'http://rmfood.cn/en/landing' },
      { lang: 'de-DE', href: 'http://rmfood.cn/de/landing' },
      { lang: 'x-default', href: 'http://rmfood.cn/landing' },
    ]);

    // Twitter Card
    setMeta('twitter:card', 'summary_large_image');
    setMeta('twitter:title', title);
    setMeta('twitter:description', description);
    setMeta('twitter:creator', '@rmfood');
    setMeta('twitter:image', 'http://rmfood.cn/og-cover.png');
    setMeta('twitter:image:alt', title);

    // JSON-LD 结构化数据：站点级身份（Organization / WebSite / SoftwareApplication），
    // 品牌名与 @id 是语言无关的实体标识，故不随语言改写。
    setJsonLd(JSON_LD);
    // 语言变化必须重跑：否则在 /landing 内切换语言后 title/canonical 仍是旧语言。
  }, [lang, t]);

  // SEO 组件不渲染任何可见内容
  return null;
}
