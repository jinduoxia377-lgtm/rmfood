/**
 * routeTitles.ts — 路由 → 页面标题规则（唯一数据源）
 *
 * 为什么需要这张表：
 *   改造前全站只有 4 个 SEO 组件会写 document.title，应用壳（MainLayout）下
 *   52 条受保护路由与 5 条认证页从不设置标题，标签页恒为 index.html 的静态标题；
 *   且各 SEO 组件的标题格式（分隔符 / 站点名后缀 / 语言）互不一致。
 *
 * 设计约束：
 *   1. 规则按顺序匹配，静态段必须排在动态段之前（如 /formulas/new 先于 /formulas/:id）。
 *   2. key 一律指向 i18n 的「页面名」或「详情类型」，站点名由 composeTitle 统一追加，
 *      不允许在 key 的值里再写一遍站点名（否则会拼成「… · 莱茵分子 · 莱茵分子」）。
 *   3. raw = 该 key 的值本身就是完整标题（首页品牌 lockup、落地页、新闻列表），不再追加站点名。
 *   4. seo = 该路由有公开页 SEO 组件负责 canonical / JSON-LD；TitleManager 只写 <title>，
 *      不改 robots、不清 canonical。非 seo 路由（应用页 / 认证页）一律 noindex 并清空 SEO head。
 *   5. lng = 固定语言。仅用于「只有中文路由」的信息页（/docs、/faqs…），
 *      避免英文界面下标签页标题变英文、页面正文却仍是中文。
 *   6. detail = 详情页。有实体名时用「名称 · 类型 · 站点」，无名称时回落「类型 · 站点」。
 *
 * 覆盖率由 src/config/__tests__/routeTitles.test.ts 断言（遍历 router.routes，缺规则即失败）。
 */

export interface RouteTitleRule {
  /** 路由模式，支持 `:param` 与 `*`（`*` 必须放最后） */
  pattern: string;
  /** i18n key：静态页为页面名，详情页为「类型」 */
  key: string;
  /** key 的值是完整标题，不再追加站点名 */
  raw?: boolean;
  /** 公开页 SEO 组件负责 head，TitleManager 只写标题 */
  seo?: boolean;
  /** 强制 noindex（应用页默认就是 noindex，此字段用于开发页显式声明） */
  noindex?: boolean;
  /** 详情页：允许 usePageTitle 用实体名覆盖 */
  detail?: boolean;
  /** 固定语言（仅中文路由的信息页使用） */
  lng?: string;
}

/** 站点名 key（zh 莱茵分子 / en RMFOOD / de RMFOOD） */
export const SITE_NAME_KEY = 'pages.home.seo.siteName';

/** 三种语言前缀：zh 无前缀，en/de 各自独立 URL */
const LOCALE_PREFIXES = ['', '/en', '/de'] as const;

/** 为一组语言前缀复制同一条规则（zh + /en + /de） */
function localized(
  pattern: string,
  rule: Omit<RouteTitleRule, 'pattern'>,
): RouteTitleRule[] {
  return LOCALE_PREFIXES.map((prefix) => ({ ...rule, pattern: `${prefix}${pattern}` }));
}

/** 静态页规则：{page} · {site} */
const page = (pattern: string, key: string, extra: Partial<RouteTitleRule> = {}): RouteTitleRule => ({
  pattern,
  key,
  ...extra,
});

/** 详情页规则：{name} · {type} · {site}，无 name 时 {type} · {site} */
const detail = (pattern: string, key: string, extra: Partial<RouteTitleRule> = {}): RouteTitleRule => ({
  pattern,
  key,
  detail: true,
  ...extra,
});

export const ROUTE_TITLE_RULES: RouteTitleRule[] = [
  // ── 首页：品牌 lockup 原样输出，不追加站点名 ─────────────────────────
  { pattern: '/', key: 'pages.home.seo.title', raw: true, seo: true },
  { pattern: '/en', key: 'pages.home.seo.title', raw: true, seo: true },
  { pattern: '/de', key: 'pages.home.seo.title', raw: true, seo: true },

  // ── 落地页：完整标题（带「抢先体验」限定），避免与首页重复 ───────────
  { pattern: '/landing', key: 'pages.landing.seo.title', raw: true, seo: true },
  { pattern: '/en/landing', key: 'pages.landing.seo.title', raw: true, seo: true },
  { pattern: '/de/landing', key: 'pages.landing.seo.title', raw: true, seo: true },

  // ── 认证 / 邀请：无 SEO 组件，全部 noindex ───────────────────────────
  page('/login', 'titles.routes.login'),
  page('/forgot-password', 'pages.auth.forgot.title'),
  page('/auth/reset-password', 'pages.auth.reset.title'),
  page('/whitelist-apply', 'pages.whitelist.pageTitle'),
  page('/invitations/accept', 'titles.routes.invitationAccept'),

  // ── 信息页：仅中文路由，标题固定中文 ─────────────────────────────────
  page('/docs', 'titles.routes.docs', { seo: true, lng: 'zh-CN' }),
  page('/api-docs', 'titles.routes.apiDocs', { seo: true, lng: 'zh-CN' }),
  page('/faqs', 'titles.routes.faqs', { seo: true, lng: 'zh-CN' }),
  page('/careers', 'titles.routes.careers', { seo: true, lng: 'zh-CN' }),
  page('/privacy', 'titles.routes.privacy', { seo: true, lng: 'zh-CN' }),
  page('/terms', 'titles.routes.terms', { seo: true, lng: 'zh-CN' }),

  // ── 营销 section：三语路由，标题随界面语言 ──────────────────────────
  ...localized('/platform', { key: 'titles.routes.platform', seo: true }),
  ...localized('/innovation', { key: 'titles.routes.innovation', seo: true }),
  ...localized('/data', { key: 'titles.routes.data', seo: true }),
  ...localized('/stories', { key: 'titles.routes.stories', seo: true }),
  ...localized('/about-platform', { key: 'titles.routes.aboutPlatform', seo: true }),

  // ── 原料目录：列表 + 详情（静态段 sequence 在动态段之前）──────────────
  ...localized('/peptide-dictionary', { key: 'pages.peptideCatalog.title', seo: true }),
  ...localized('/peptide-dictionary/sequence/:code', {
    key: 'titles.detail.peptideSequence',
    detail: true,
    seo: true,
  }),
  ...localized('/peptide-dictionary/:code', {
    key: 'titles.detail.peptide',
    detail: true,
    seo: true,
  }),
  ...localized('/herb-dictionary', { key: 'pages.herbCatalog.title', seo: true }),
  ...localized('/herb-dictionary/:id', {
    key: 'titles.detail.herb',
    detail: true,
    seo: true,
  }),

  // ── 产品矩阵（旧官网内容迁入）：列表 + 商品口径详情 ────────────────────
  // 静态段 /products 必须排在 /products/:slug 之前，否则详情页会抢走列表页。
  ...localized('/products', { key: 'pages.products.title', seo: true }),
  ...localized('/products/:slug', {
    key: 'pages.products.detailType',
    detail: true,
    seo: true,
  }),

  // ── 工厂与质量（旧官网资质内容迁入）────────────────────────────────────
  ...localized('/quality', { key: 'pages.quality.title', seo: true }),

  // ── 合作伙伴与科研网络（旧官网伙伴标志转录）──────────────────────────
  ...localized('/partners', { key: 'pages.partners.title', seo: true }),

  // ── 联系我们（旧官网联系方式迁入）──────────────────────────────────
  ...localized('/contact', { key: 'pages.contact.title', seo: true }),

  // ── 公司简介（旧官网 about 页扩写；2026-12 起补 en/de 镜像）──────────
  ...localized('/about', { key: 'titles.routes.about', seo: true }),

  // ── 新闻：列表标题由 NewsSEO 负责（raw），分类/标签/文章由 NewsSEO 细化 ─
  ...localized('/news', { key: 'pages.news.list.title', raw: true, seo: true }),
  ...localized('/news/category/:slug', { key: 'pages.news.list.title', raw: true, seo: true }),
  ...localized('/news/t/:tag', { key: 'pages.news.list.title', raw: true, seo: true }),
  ...localized('/news/:slug', { key: 'pages.news.list.title', raw: true, seo: true }),

  // ── 应用壳：静态段优先，动态详情在最后 ───────────────────────────────
  page('/formula', 'nav.items.formulas'),
  page('/dashboard', 'nav.items.dashboard'),
  page('/billing', 'titles.routes.billing'),
  page('/radix-demo', 'titles.routes.radixDemo', { noindex: true }),
  page('/content/news', 'nav.items.newsManage'),
  page('/content/news/new', 'pages.newsAdmin.newArticle'),
  page('/content/news/taxonomy', 'pages.newsAdmin.taxonomy.title'),
  page('/content/news/:id/edit', 'pages.newsAdmin.editor.title'),
  page('/formulas', 'nav.items.formulas'),
  page('/formulas/new', 'titles.routes.formulaNew'),
  page('/formulas/cases/new', 'nav.items.caseLibrary'),
  page('/formulas/cases', 'nav.items.caseLibrary'),
  page('/formulas/templates', 'titles.routes.formulaTemplates'),
  page('/formulas/compare', 'titles.routes.formulaCompare'),
  page('/formulas/test', 'titles.routes.formulaTest', { noindex: true }),
  detail('/formulas/cases/:id', 'titles.detail.case'),
  detail('/formulas/:id/edit', 'titles.detail.formulaEdit'),
  detail('/formulas/:id', 'titles.detail.formula'),
  page('/batches', 'nav.items.batches'),
  page('/batches/new', 'titles.routes.batchNew'),
  detail('/batches/:id', 'titles.detail.batch'),
  page('/trace/:mode', 'titles.routes.trace'),
  page('/experiments', 'nav.items.experiments'),
  page('/experiments/new', 'pages.experimentForm.titleNew'),
  page('/experiments/calendar', 'pages.experimentCalendar.title'),
  detail('/experiments/share/:shareId', 'titles.detail.experimentShare'),
  detail('/experiments/:id/edit', 'titles.detail.experimentEdit'),
  detail('/experiments/:id', 'titles.detail.experiment'),
  page('/doe', 'nav.items.doe'),
  page('/stability', 'nav.items.stability'),
  page('/documents', 'nav.items.documents'),
  page('/compliance', 'nav.items.compliance'),
  page('/label-check', 'nav.items.labelCheck'),
  page('/ingredient-analysis', 'nav.items.ingredientAnalysis'),
  page('/labels', 'nav.items.labels'),
  page('/ai', 'nav.items.ai'),
  page('/academic-report', 'nav.items.academicReport'),
  page('/databases', 'nav.items.databases'),
  page('/peptide-structure', 'nav.items.peptideStructure'),
  page('/regulations', 'nav.items.regulations'),
  page('/international-regulations', 'nav.items.regulations'),
  page('/terminology', 'nav.items.terminology'),
  page('/workflows', 'nav.items.workflows'),
  page('/agent', 'nav.items.agent'),
  page('/analytics', 'nav.items.analytics'),
  page('/organizations', 'nav.items.organizations'),
  detail('/organizations/:id', 'titles.detail.organization'),
  page('/integrations', 'nav.items.integrations'),
  page('/tokens', 'titles.routes.tokens', { noindex: true }),
  page('/notifications', 'nav.items.notifications'),
  page('/settings', 'nav.items.settings'),
  page('/users', 'nav.items.users'),
  page('/audit-logs', 'nav.items.auditLogs'),
  page('/collaboration-inquiries', 'nav.items.collaborationInquiries'),
  page('/404', 'titles.routes.notFound'),

  // ── 兜底 ─────────────────────────────────────────────────────────────
  page('*', 'titles.routes.notFound'),
];

function splitPath(value: string): string[] {
  return value.replace(/\/+$/, '').split('/').filter(Boolean);
}

function matchesPattern(pattern: string, segments: string[]): boolean {
  if (pattern === '*') return true;
  const parts = splitPath(pattern);
  if (parts.length !== segments.length) return false;
  return parts.every(
    (part, i) => part.startsWith(':') || part === '*' || part === segments[i],
  );
}

/** 按路径匹配标题规则；未命中返回 undefined（调用方回落站点名） */
export function matchRouteTitle(pathname: string): RouteTitleRule | undefined {
  const segments = splitPath(pathname);
  return ROUTE_TITLE_RULES.find((rule) => matchesPattern(rule.pattern, segments));
}
