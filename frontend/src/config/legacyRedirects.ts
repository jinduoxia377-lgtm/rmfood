/**
 * legacyRedirects.ts — 莱茵分子旧官网（Google Sites）URL → 新站目标页
 *
 * 旧站共 8 个页面，逐条对应关系见 docs/legacy-site/rhein-molekul/redirects.md。
 *
 * 重要：Google Sites 不提供自定义 301 能力，旧域名 `office.rmfood.cn` 指向的
 * 是 Google 托管页面，我们无法在其上配置重定向。因此这里实现的是**客户端重定向**
 * （SPA 内部 <Navigate replace>）：只能兜住已经落到新域名上的旧链接，不会给搜索引擎
 * 返回真正的 301 状态码。真正的 301 需要旧域名解析权 + nginx 规则，见文档。
 *
 * 目标页必须真实存在，否则等于把旧流量送到 404 —— 由 check-redirects.mjs 实测兜底。
 */

export interface LegacyRedirect {
  /** 旧站路径（含前导斜杠，保持旧站原始拼写，例如 `/bolg` 不是 `/blog`） */
  from: string;
  /** 新站目标路径 */
  to: string;
  /** 旧站页面标题（来自内容考古，便于核对） */
  legacyTitle: string;
  /** 映射理由，写给人看 */
  note: string;
}

export const LEGACY_REDIRECTS: LegacyRedirect[] = [
  {
    from: '/home',
    to: '/',
    legacyTitle: 'Home',
    note: '旧站 /home 与根路径正文逐字相同，只是 HTML 字节有差异，合并回首页。',
  },
  {
    from: '/service',
    to: '/contact',
    legacyTitle: 'Service',
    note:
      '旧页正文为 SERVICE / RHEIN MOLEKÜL SERVICE / CUSTOMER SERVICE / CONSULTATION / IDEAS / DIRECTORY LISTING，' +
      '四段属咨询与服务、只有 DIRECTORY LISTING 是 SKU 目录（已并入 /products）。故导向联系页。',
  },
  {
    from: '/pricing-strategy',
    to: '/products',
    legacyTitle: 'Pricing Strategy',
    note:
      '旧页是 6 段定价策略说明。新站按 D4 决策不公开价格，产品与规格是唯一同义落点。',
  },
  {
    from: '/marketplace',
    to: '/products',
    legacyTitle: 'Marketplace',
    note: '旧页含 4 个胶原产品、白标与剂型说明，内容已并入产品矩阵。',
  },
  {
    from: '/bolg',
    to: '/news',
    legacyTitle: 'Bolg',
    note: '旧页路径拼写确为 `bolg`（站方笔误），单篇长文；新站对应新闻/文章列表。',
  },
  {
    from: '/privacy-policy',
    to: '/privacy',
    legacyTitle: 'Privacy Policy',
    note: '旧页为法务参考文本，新站隐私政策页承接。',
  },
];

/** 旧站路径集合，供测试与文档核对 */
export const LEGACY_PATHS = LEGACY_REDIRECTS.map((r) => r.from);
