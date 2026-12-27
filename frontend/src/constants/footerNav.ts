/**
 * 页脚导航 — 单一数据源（全站统一页脚 SiteFooter 内部消费）
 *
 * - labelKey：指向 i18n 键，三语在 src/i18n/{zh-CN,en-US,de-DE}/ 补齐。
 * - to：站内路由，统一用 react-router <Link> 渲染。
 * - zhOnly：该路由没有 /en /de 变体，正文硬编码中文（localePath 不加前缀）。
 *   渲染时输出 hrefLang="zh-CN"，让辅助技术知道目标语言；视觉上不做标注。
 *
 * ── 2026-12 信息架构裁决（依据 .design-review/SITEMAP-AUDIT.md）───────────────
 *
 * 1) 列名「平台」→「产品」。原列标题「平台」与首项「平台能力」语义重复
 *    （列名与条目互相复述）。改名后 产品 > 平台能力/研发创新/数据资源/精选 成立。
 *
 * 2) 产品列的 4 项**全部复用顶栏键** pages.home.nav.links.*，与 HomeChrome.tsx
 *    第 137-141 行完全同源。此前 /platform /innovation /data 用
 *    common.footer.nav.*（产品平台/创新能力/数据资产），同一路由在顶栏叫
 *    「平台能力」、在页脚叫「产品平台」——三语都分叉。复用同键后由构造保证一致，
 *    且 common.footer.nav.{platform,innovation,data} 三个键随之删除（无其他引用）。
 *
 * 3) /about 改名为「公司简介 / Company Profile / Unternehmensprofil」。
 *    原德语下 /about-platform 与 /about 都叫「Über uns」，同一列相邻两条同名
 *    不同目标，属 WCAG 2.4.4 失败；英文 About / About Us 同样难分辨。
 *    两页是不同页面（/about-platform 平台介绍 1878 字、/about 公司简介含 6 个
 *    发展里程碑），都保留，只改名。
 *
 * 4) 隐私政策 / 服务条款移出 company 列，改由 FOOTER_LEGAL 在题跋带
 *    （.sf-colophon，页脚底部冻结区**之上**）右对齐渲染。
 *    收益：company 列 5→3，三列内容底差从 88px 降到 44px（一行）；
 *    法务链接回到常规位置。**未触碰底部冻结区**。
 *
 * 列数：产品 4 / 资源 3 / 公司 3。刻意不凑成 4/4/4 —— 页脚导航是策展，
 * 不是网站地图；为凑平而增删链接会引入没有价值的入口。
 */
export interface FooterNavLink {
  /** i18n 键 */
  labelKey: string;
  /** 站内路由路径 */
  to: string;
  /** 无 /en /de 变体，目标页仅中文 → 渲染 hrefLang="zh-CN" */
  zhOnly?: boolean;
  /**
   * 仅中文站**渲染**（不是「仅标注语言」）。
   * 用于 /landing 这类「在 /en /de 下点进去等于原地刷新」的入口：
   * zhOnly 只影响 hrefLang，条目仍会在三语页脚出现，语义不够。
   */
  zhOnlyRender?: boolean;
}

export type FooterNavColumnKey = 'product' | 'resources' | 'company';

export const FOOTER_NAV: Record<FooterNavColumnKey, FooterNavLink[]> = {
  product: [
    /* 以下 4 项与顶栏 HomeChrome.tsx 同键同序，勿单边改动 */
    { labelKey: 'pages.home.nav.links.platform', to: '/platform' },
    { labelKey: 'pages.home.nav.links.innovation', to: '/innovation' },
    { labelKey: 'pages.home.nav.links.data', to: '/data' },
    { labelKey: 'pages.home.nav.links.stories', to: '/stories' },
    /* 「宣传页」从顶栏移到这里（00-方案总览 §7 拍板：顶栏移除、改页脚）。
       复用顶栏同一个 i18n key（pages.home.nav.promotion），三语自动同源。
       zhOnlyRender：/landing 内容是中国市场专属、十余个组件仍硬编码中文，
       /en/landing、/de/landing 目前重定向回 /en、/de —— 在非中文站显示该入口，
       点下去等于原地刷新，故非中文站不渲染（SiteFooter NavColumns 过滤）。 */
    { labelKey: 'pages.home.nav.promotion', to: '/landing', zhOnlyRender: true },
  ],
  resources: [
    { labelKey: 'common.footer.nav.docs', to: '/docs', zhOnly: true },
    { labelKey: 'common.footer.nav.api', to: '/api-docs', zhOnly: true },
    { labelKey: 'common.footer.nav.faqs', to: '/faqs', zhOnly: true },
  ],
  company: [
    /* /about-platform ≠ /about：前者平台介绍（有三语），后者公司简介（仅中文） */
    { labelKey: 'pages.home.nav.links.about', to: '/about-platform' },
    // /about 自 2026-12 起补 en/de 镜像（文案见 content/aboutCompany），
    // 不再是中文专属页，故去掉 zhOnly —— 否则页脚会给它声明 hreflang=zh-CN。
    { labelKey: 'common.footer.nav.about', to: '/about' },
    { labelKey: 'common.footer.nav.careers', to: '/careers', zhOnly: true },
  ],
};

/** 法务链接 — 在题跋带（.sf-colophon）右对齐渲染，不占导航列 */
export const FOOTER_LEGAL: FooterNavLink[] = [
  { labelKey: 'common.footer.nav.privacy', to: '/privacy', zhOnly: true },
  { labelKey: 'common.footer.nav.terms', to: '/terms', zhOnly: true },
];

/** 导航列标题 i18n 键（与 FOOTER_NAV 列一一对应） */
export const FOOTER_NAV_COLUMNS: { key: FooterNavColumnKey; titleKey: string }[] = [
  { key: 'product', titleKey: 'common.footer.nav.productTitle' },
  { key: 'resources', titleKey: 'common.footer.nav.resourcesTitle' },
  { key: 'company', titleKey: 'common.footer.nav.companyTitle' },
];

export default FOOTER_NAV;
