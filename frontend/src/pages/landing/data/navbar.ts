/**
 * Landing Page — Navbar 配置
 *
 * 品牌标识：由 `BrandLogo` 组件统一渲染，本文件只提供页头高度。
 * 资产与变体选择见 `@/components/brand/BrandLogo` 与 `public/brand/README.md`。
 */
import { BRAND_CONFIG } from '@/config';

export interface NavLink {
  /** i18n 键（pages.landing.navbar.links.*），组件用 t(labelKey) 取值 */
  labelKey: string;
  href: string;
}

const N = 'pages.landing.navbar';

export const navLinks: NavLink[] = [
  { labelKey: `${N}.links.features`, href: '#features' },
  { labelKey: `${N}.links.algorithms`, href: '#algorithms' },
  { labelKey: `${N}.links.useCases`, href: '#use-cases' },
  { labelKey: `${N}.links.dataSources`, href: '#data-sources' },
  { labelKey: `${N}.links.pricing`, href: '#pricing' },
  { labelKey: `${N}.links.faq`, href: '#faq' },
];

export interface NavbarCTA {
  loginLabel?: string;
  /** i18n 键（pages.landing.navbar.*） */
  trialLabelKey: string;
  dashboardLabelKey: string;
}

export const navbarCTA: NavbarCTA = {
  trialLabelKey: `${N}.trial`,
  dashboardLabelKey: `${N}.dashboard`,
};

/** 无障碍名称键（导航栏自身与 logo、移动端菜单按钮） */
export const navbarAriaKeys = {
  nav: `${N}.ariaNav`,
  brand: `${N}.ariaBrand`,
  logoAlt: `${N}.logoAlt`,
  openMenu: `${N}.openMenu`,
  closeMenu: `${N}.closeMenu`,
  login: `${N}.login`,
} as const;

// ── Logo 配置 ───────────────────────────────────────────────────
/* 2026-12：标识改为真实品牌锁合（BrandLogo），不再用占位 SVG + 文字。
   变体与高度在组件里选：页头用 full，移动端可降级 mark。 */
export const logoHeight = BRAND_CONFIG.logo.heights.header;
