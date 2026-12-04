/**
 * SiteFooter — 全站统一页脚（单一组件，3 variant × tone）
 *
 * 单一数据源：品牌名/全称/slogan/描述走 app.config.ts（RHINE_BRAND_CONFIG / BRAND_CONFIG）；
 * ICP 备案号走 ICP_CONFIG.icp（修掉此前散落的硬编码/占位错值）；
 * 导航列走 constants/footerNav.ts（FOOTER_NAV）。
 * 全 i18n：所有可见 UI 文案 t()（config 提供的品牌名/全称/邮箱/地址除外）。
 *
 * variant:
 *   - marketing：完整多列。tone="dark" 深底含社交+认证带+免责（对齐 /landing）；
 *                tone="light"（默认）浅底简洁，无社交/认证带（对齐首页 HomeFooter）。
 *   - info：完整多列浅底，无社交/认证带（对齐公开信息页 PublicLayout，全 i18n）。
 *   - bare：窄条 contentinfo，单行左品牌+版本徽章 / 右版权+ICP（对齐 MainLayout，移动端精简）。
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Beaker,
  Mail,
  MapPin,
  Globe,
  Github,
  MessageCircle,
  ShieldCheck,
  Award,
  FileCheck,
  UserCheck,
  type LucideIcon,
} from 'lucide-react';
import { BRAND_CONFIG, RHINE_BRAND_CONFIG, ICP_CONFIG } from '@/config';
import { envConfig } from '@/config/env';
import { FOOTER_NAV, FOOTER_NAV_COLUMNS } from '@/constants/footerNav';
import './site-footer.css';

export interface SiteFooterProps {
  /** marketing=完整多列；info=完整多列浅底（无社交/认证）；bare=窄条 */
  variant: 'marketing' | 'info' | 'bare';
  /** 仅 variant='marketing' 有效，默认 'light' */
  tone?: 'light' | 'dark';
}

/* ── 认证标识带（设计口径，非"已认证"承诺；内容全 i18n）── */
const CERT_SIGNALS: { icon: LucideIcon; nameKey: string; descKey: string }[] = [
  { icon: ShieldCheck, nameKey: 'common.footer.certifications.iso27001.name', descKey: 'common.footer.certifications.iso27001.desc' },
  { icon: Award, nameKey: 'common.footer.certifications.soc2.name', descKey: 'common.footer.certifications.soc2.desc' },
  { icon: FileCheck, nameKey: 'common.footer.certifications.class3.name', descKey: 'common.footer.certifications.class3.desc' },
  { icon: UserCheck, nameKey: 'common.footer.certifications.pipl.name', descKey: 'common.footer.certifications.pipl.desc' },
];

/* ── 社交图标 ── */
const SOCIAL_LINKS: { icon: LucideIcon; labelKey: string; href: string; external: boolean }[] = [
  { icon: Github, labelKey: 'common.footer.social.github', href: 'https://github.com/rmfood', external: true },
  { icon: MessageCircle, labelKey: 'common.footer.social.wechat', href: '#', external: false },
];

/* ── 联系列（邮箱/官网走锚点外链；地址为 i18n 文案）── */
const CONTACT_ITEMS: { icon: LucideIcon; text: string; href?: string }[] = [
  { icon: Mail, text: 'contact@rmfood.cn', href: 'mailto:contact@rmfood.cn' },
  { icon: Globe, text: 'rmfood.cn', href: 'https://rmfood.cn' },
];

/* ── 底部合规区（受众声明 + 免责声明，共享于 marketing/info）── */
function ComplianceNotice() {
  const { t } = useTranslation();
  return (
    <div className="max-w-6xl mx-auto px-[var(--space-apple-md)] sm:px-6 lg:px-8 pt-6">
      <p className="sf-disclaimer text-center text-[var(--text-caption)] leading-relaxed max-w-3xl mx-auto">
        {t('common.footer.audienceNotice')}
      </p>
      <p className="sf-disclaimer mt-3 text-center text-[var(--text-caption)] leading-relaxed max-w-3xl mx-auto">
        {t('common.footer.disclaimer')}
      </p>
    </div>
  );
}

/* ── 版权行（共享：受众声明 + 免责 + © year 全称 + ICP + 经营备案）── */
function CopyrightRow() {
  const { t } = useTranslation();
  const year = new Date().getFullYear();
  return (
    <div className="sf-bottom">
      <ComplianceNotice />
      <div className="max-w-6xl mx-auto px-[var(--space-apple-md)] sm:px-6 lg:px-8 py-4">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-2">
          <p className="text-[var(--text-caption)]">
            © {year} {RHINE_BRAND_CONFIG.fullName}
            <span className="sf-mono ml-2 whitespace-nowrap text-[var(--text-caption)]">
              {t('common.footer.copyright.icpLabel')} {ICP_CONFIG.icp}
            </span>
          </p>
          <span className="text-[var(--text-caption)]">{t('common.footer.copyright.businessLicense')}</span>
        </div>
      </div>
    </div>
  );
}

/* ── 品牌区（Beaker + 品牌名 + slogan/description）── */
function BrandBlock({ withSocial }: { withSocial: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="col-span-2 md:col-span-1">
      <div className="flex items-center gap-2 mb-[var(--space-apple-sm)]">
        <div className="sf-icon w-7 h-7 rounded-[var(--radius-Apple-sm)] flex items-center justify-center shrink-0">
          <Beaker size={13} strokeWidth={2.2} />
        </div>
        <span className="sf-name font-bold text-sm tracking-tight">{BRAND_CONFIG.name}</span>
      </div>
      <p className="sf-desc mb-[var(--space-apple-md)] leading-relaxed text-[var(--text-body-sm)]">
        {RHINE_BRAND_CONFIG.description}
      </p>
      {withSocial && (
        <div className="flex items-center gap-[var(--space-apple-sm)] mt-[var(--space-apple-md)]">
          {SOCIAL_LINKS.map(({ icon: Icon, labelKey, href, external }) => (
            <a
              key={labelKey}
              href={href}
              {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              aria-label={t(labelKey)}
              className="sf-social-link flex items-center justify-center"
            >
              <Icon size={14} />
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── 三列导航（FOOTER_NAV 单一数据源，站内 Link）── */
function NavColumns() {
  const { t } = useTranslation();
  return (
    <>
      {FOOTER_NAV_COLUMNS.map(col => (
        <nav key={col.key} aria-label={t(col.titleKey)}>
          <h2 className="sf-heading mb-3.5 text-[var(--text-overline)] font-semibold uppercase tracking-wider">
            {t(col.titleKey)}
          </h2>
          <ul className="space-y-0.5">
            {FOOTER_NAV[col.key].map(link => (
              <li key={link.to}>
                <Link to={link.to} className="sf-link text-[15px]">
                  {t(link.labelKey)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ))}
    </>
  );
}

/* ── 联系列 ── */
function ContactColumn() {
  const { t } = useTranslation();
  return (
    <div>
      <h2 className="sf-heading mb-3.5 text-[var(--text-overline)] font-semibold uppercase tracking-wider">
        {t('common.footer.contact.title')}
      </h2>
      <ul className="space-y-0.5">
        {CONTACT_ITEMS.map(({ icon: Icon, text, href }, i) => {
          const body = (
            <>
              <Icon size={14} className="sf-contact-icon shrink-0" />
              <span>{text}</span>
            </>
          );
          return (
            <li key={i} className="sf-contact-item flex items-center gap-2 text-[15px]">
              {href ? (
                <a href={href} className="flex items-center gap-2 w-full min-h-[44px]">
                  {body}
                </a>
              ) : (
                <span className="flex items-center gap-2">{body}</span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="sf-desc mt-3 flex items-center gap-2 text-[var(--text-body-sm)]">
        <MapPin size={14} className="sf-contact-icon shrink-0" />
        <span>{t('common.footer.contact.address')}</span>
      </p>
    </div>
  );
}

/* ── 认证标识带 + 免责声明（仅 dark）── */
function CertificationBand() {
  const { t } = useTranslation();
  return (
    <div className="border-t" style={{ borderTopColor: 'var(--sf-border)' }}>
      <div className="max-w-6xl mx-auto px-[var(--space-apple-md)] sm:px-6 lg:px-8 py-5">
        <div className="flex items-center justify-center gap-8 flex-wrap">
          {CERT_SIGNALS.map(({ icon: Icon, nameKey, descKey }) => (
            <div key={nameKey} className="sf-cert-item flex items-center gap-2 px-3 py-2 rounded-[var(--radius-Apple-sm)]">
              <div className="sf-cert-icon w-8 h-8 rounded-[var(--radius-Apple-sm)] flex items-center justify-center shrink-0">
                <Icon size={14} />
              </div>
              <div>
                <div className="text-[13px] font-medium sf-name">{t(nameKey)}</div>
                <div className="text-[var(--text-caption)] sf-disclaimer">{t(descKey)}</div>
              </div>
            </div>
          ))}
        </div>
        <p className="sf-disclaimer mt-4 text-center text-[var(--text-caption)] leading-relaxed max-w-3xl mx-auto">
          {t('common.footer.certifications.disclaimer')}
        </p>
      </div>
    </div>
  );
}

export default function SiteFooter({ variant, tone = 'light' }: SiteFooterProps) {
  const { t } = useTranslation();

  /* ── bare：窄条 contentinfo（对齐 MainLayout，移动端精简）── */
  if (variant === 'bare') {
    return (
      <footer
        role="contentinfo"
        aria-label={t('common.footer.ariaLabel')}
        className="sf-root shrink-0 hidden md:flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-2"
        style={{
          // 平板档(<1024)有底部导航，页脚为其让出 64px；≥1024 无底部导航余量为 0
          paddingBottom: 'calc(64px + var(--safe-area-inset-bottom, 0px))',
          fontSize: 'var(--text-caption, 12px)',
        }}
      >
        <span className="inline-flex flex-wrap items-center gap-x-2 sf-secondary">
          <span>{BRAND_CONFIG.name} · {t('nav.platformName')}</span>
          <span className="sf-version rounded px-1.5 py-px font-medium leading-none tracking-wide" title={t('common.info')}>
            v{envConfig.app.version}
          </span>
          <span className="sf-mono">{ICP_CONFIG.icp}</span>
        </span>
        <span>© {new Date().getFullYear()} {RHINE_BRAND_CONFIG.fullName}</span>
      </footer>
    );
  }

  /* ── marketing / info：完整多列 ── */
  const isDark = variant === 'marketing' && tone === 'dark';
  const withSocial = variant === 'marketing' && tone === 'dark';

  return (
    <footer
      role="contentinfo"
      aria-label={t('common.footer.ariaLabel')}
      className={`sf-root${isDark ? ' sf-root--dark' : ''}`}
    >
      {/* 主内容区：品牌 + 3 导航列 + 联系列 */}
      <div className="max-w-6xl mx-auto px-[var(--space-apple-md)] sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-8 mb-10">
          <BrandBlock withSocial={withSocial} />
          <NavColumns />
          <ContactColumn />
        </div>
      </div>

      {/* 认证标识带（仅 marketing dark） */}
      {isDark && <CertificationBand />}

      {/* 受众声明 + 免责声明 + 版权行（ComplianceNotice 统一渲染，全 variant 一致） */}
      <CopyrightRow />
    </footer>
  );
}
