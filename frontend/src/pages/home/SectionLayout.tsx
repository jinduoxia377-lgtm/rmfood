/**
 * SectionLayout — 企业门户各 section 页 / 精简首页 共用布局壳
 *
 * 复用 HomeChrome 的 HomeNav，并把 reveal-on-scroll 挂在 <main> 上：
 * 任何放进 <main> 的 .hp-reveal 子元素（含异步挂载的卡片）都会被 observe 并显现。
 * 各 section 页只需把内容作为 children 传入，无需自带 useReveal。
 * 纯结构性搬移：i18n key、CSS 类名、渲染结构不变。
 */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useReveal } from './useReveal';
import { HomeNav } from './HomeChrome';
import SiteFooter from '@/components/layout/SiteFooter';
import './subpage-typography.css';
/* 阶段 3-10：中文衬线标题的唯一一处定义（A 组首页 + B 组 hero/CTA + C 组子页）。
   子页的 h1–h4 规则在这一处，故这里也必须引入。 */
import './sections/cjk-title.css';

/**
 * className 用于给 <main> 打页型标记。子页传 "hp-subpage"，
 * subpage-typography.css 只在 #hp-main.hp-subpage 下生效——
 * /about-platform 同样走本布局，但它有自己的 about.css，不能被通配覆盖。
 */
export function SectionLayout({
  children,
  className,
  showLanguageSwitcher = true,
}: {
  children: ReactNode;
  className?: string;
  /** 仅有中文版本的薄页（如 /about）关掉顶栏语言切换器，避免跳去不存在的语言变体。 */
  showLanguageSwitcher?: boolean;
}) {
  const { t } = useTranslation();
  const mainRef = useReveal<HTMLElement>();
  return (
    <div className="min-h-screen" style={{ background: 'var(--bg-canvas)', color: 'var(--text-primary)' }}>
      <a href="#hp-main" className="hp-skip-link">{t('pages.home.skipLink')}</a>
      <HomeNav showLanguageSwitcher={showLanguageSwitcher} />
      <main id="hp-main" ref={mainRef} tabIndex={-1} className={className}>{children}</main>
      <SiteFooter variant="marketing" tone="light" />
    </div>
  );
}
