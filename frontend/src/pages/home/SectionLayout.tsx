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

export function SectionLayout({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const mainRef = useReveal<HTMLElement>();
  return (
    <div className="min-h-screen" style={{ background: 'var(--bg-canvas)', color: 'var(--text-primary)' }}>
      <a href="#hp-main" className="hp-skip-link" style={{ position: 'absolute', left: '-9999px', top: 0, zIndex: 100 }}>{t('pages.home.skipLink')}</a>
      <HomeNav />
      <main id="hp-main" ref={mainRef} tabIndex={-1}>{children}</main>
      <SiteFooter variant="marketing" tone="light" />
    </div>
  );
}
