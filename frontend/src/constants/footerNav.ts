/**
 * 页脚导航 — 单一数据源（全站统一页脚 SiteFooter 内部消费）
 *
 * - labelKey：指向 i18n 键（common.footer.nav.*），三语在 src/i18n/{zh-CN,en-US,de-DE}/common.ts 补齐。
 * - to：站内路由，统一用 react-router <Link> 渲染。
 * 列顺序：平台 / 资源 / 公司（与全站导航信息架构一致）。
 */
export interface FooterNavLink {
  /** i18n 键（common.footer.nav.*） */
  labelKey: string;
  /** 站内路由路径 */
  to: string;
}

export const FOOTER_NAV: Record<'platform' | 'resources' | 'company', FooterNavLink[]> = {
  platform: [
    { labelKey: 'common.footer.nav.platform', to: '/platform' },
    { labelKey: 'common.footer.nav.innovation', to: '/innovation' },
    { labelKey: 'common.footer.nav.data', to: '/data' },
  ],
  resources: [
    { labelKey: 'common.footer.nav.docs', to: '/docs' },
    { labelKey: 'common.footer.nav.api', to: '/api-docs' },
    { labelKey: 'common.footer.nav.faqs', to: '/faqs' },
  ],
  company: [
    { labelKey: 'common.footer.nav.about', to: '/about' },
    { labelKey: 'common.footer.nav.careers', to: '/careers' },
    { labelKey: 'common.footer.nav.privacy', to: '/privacy' },
    { labelKey: 'common.footer.nav.terms', to: '/terms' },
  ],
};

/** 导航列标题 i18n 键（与 FOOTER_NAV 列一一对应） */
export const FOOTER_NAV_COLUMNS: { key: 'platform' | 'resources' | 'company'; titleKey: string }[] = [
  { key: 'platform', titleKey: 'common.footer.nav.platformTitle' },
  { key: 'resources', titleKey: 'common.footer.nav.resourcesTitle' },
  { key: 'company', titleKey: 'common.footer.nav.companyTitle' },
];

export default FOOTER_NAV;
