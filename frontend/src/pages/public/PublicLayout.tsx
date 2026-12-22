/**
 * PublicLayout — 公开页面统一布局
 * 轻量导航栏 + 内容区 + 页脚，适用于 landing 以外的公开页面。
 *
 * 导航文案与页脚均已 i18n（页脚由 SiteFooter 提供，本身已全量三语）。
 * showLanguageSwitch：三语切换器默认关闭，仅对内容已完整三语的公开页启用
 * （目前是原料目录两页），避免仅有中文内容的公开页出现「切换后仍是中文」的错觉。
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BRAND_CONFIG } from '@/config';
import { BrandLogo } from '@/components/brand/BrandLogo';
import SiteFooter from '@/components/layout/SiteFooter';
import LanguageSwitch from '@/components/layout/LanguageSwitch';
import { localePath } from '@/i18n/localePath';

interface PublicLayoutProps {
  children: React.ReactNode;
  showLanguageSwitch?: boolean;
}

export default function PublicLayout({ children, showLanguageSwitch = false }: PublicLayoutProps) {
  const { t, i18n } = useTranslation();

  return (
    <div className="min-h-screen flex flex-col bg-grid" style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}>
      {/* 导航栏 */}
      <nav style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-color)', height: 56, display: 'flex', alignItems: 'center' }}>
        <div className="max-w-6xl mx-auto px-[var(--space-apple-md)] sm:px-6 lg:px-8 w-full flex items-center justify-between">
          <Link
            to={localePath('/', i18n.language)}
            aria-label={BRAND_CONFIG.name}
            className="flex shrink-0 items-center gap-2"
          >
            {/* 真实品牌标识：仅图形。导航底 var(--bg-secondary) 浅色 #ffffff / 深色 #0f172a，
                tone="auto" 跟随 .dark；相邻 BRAND_CONFIG.name 已承载品牌名，故 alt="" 装饰性。 */}
            <BrandLogo variant="mark" height={26} alt="" />
            {/* ≤360px 时只留图形标：英文 CTA 更长，品牌字会把「免费试用」挤出屏幕 */}
            <span
              className="hidden text-[15px] font-bold tracking-tight min-[361px]:inline"
              style={{ color: 'var(--text-primary)' }}
            >
              {BRAND_CONFIG.name}
            </span>
          </Link>
          <div className="flex items-center gap-2 sm:gap-4">
            {showLanguageSwitch ? <LanguageSwitch label={t('nav.public.language')} /> : null}
            {/* 390px 下「首页」与 logo 重复且挤压语言/CTA；小屏隐藏，logo 即首页入口 */}
            <Link to={localePath('/', i18n.language)} className="hidden text-sm font-medium sm:inline" style={{ color: 'var(--text-muted)' }}
              onMouseEnter={e => { (e.currentTarget as HTMLAnchorElement).style.color = 'var(--text-primary)'; }}
              onMouseLeave={e => { (e.currentTarget as HTMLAnchorElement).style.color = 'var(--text-muted)'; }}
            >{t('nav.public.home')}</Link>
            <Link
              to="/login"
              className="shrink-0 whitespace-nowrap rounded-[var(--radius-Apple-sm)] px-3 py-2 text-sm font-semibold sm:px-[var(--space-apple-md)]"
              style={{
                // 不能用 --text-primary 做实底：暗色下它反转为白色，白字会消失。
                // 青瓷实底在亮/暗两套令牌里都保持深绿，白字对比 ≥7:1。
                background: 'var(--color-primary-surface)',
                color: 'var(--color-on-primary-surface)',
              }}
            >
              {t('nav.public.freeTrial')}
            </Link>
          </div>
        </div>
      </nav>

      {/* 内容区 */}
      <main className="flex-1">
        {children}
      </main>

      {/* 页脚 */}
      <SiteFooter variant="info" />
    </div>
  );
}
