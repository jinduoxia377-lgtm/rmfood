/**
 * HomeChrome — 企业门户首页共用外壳（导航 + 语言切换器 + 页脚）
 *
 * 从 HomePage.tsx 原样搬移，供精简首页与各 section 独立路由页（经 SectionLayout）复用。
 * 纯结构性搬移：i18n key、CSS 类名、渲染结构一律不变。
 */
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from 'i18next';
import { Link } from 'react-router-dom';
import { SUPPORTED_LANGUAGES } from '@/components/ai/features/i18n';
import { Beaker, ArrowRight, Menu, X, Globe, Mail } from 'lucide-react';

// ── 语言切换器（游客可见；桌面 globe 下拉，移动端为菜单内选择行） ──
export function HomeLanguageSwitcher({ variant }: { variant: 'desktop' | 'mobile' }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // 切换语言：更新 i18n 状态 + 同步 URL 到对应语言路径（hreflang 语义：此 URL 即此语言）。
  // 跨语言用整页加载（window.location.assign）而非 SPA navigate：/en /de（含子页 /en/platform 等）
  // 有 nginx 直出的预渲染静态页，整页加载可让首屏/AI 立即拿到对应语言 HTML。
  // 感知当前子页路径：保留语言前缀之后的子路径，仅替换语言前缀（/en/platform 切德→/de/platform）。
  const LANG_PREFIX: Record<string, string> = { 'zh-CN': '/', 'en-US': '/en', 'de-DE': '/de' };
  const change = async (code: string) => {
    await i18n.changeLanguage(code); // i18n.languageChanged 持久化到 rmfood-language
    setOpen(false);
    const segs = window.location.pathname.split('/');
    const currentPrefix = segs[1] === 'en' || segs[1] === 'de' ? `/${segs[1]}` : '/';
    const subPath = currentPrefix === '/' ? segs.slice(1).join('/') : segs.slice(2).join('/'); // '' 或 '/platform' 等
    const prefix = LANG_PREFIX[code];
    if (!prefix || prefix === currentPrefix) return;
    // 首页（无子路径）各语言 canonical 为 / /en /de；子页为 /{prefix}{subPath}
    const target = subPath ? `${prefix}${subPath}` : prefix;
    window.location.assign(target);
  };

  if (variant === 'mobile') {
    return (
      <div className="hp-lang-mobile" role="group" aria-label={t('pages.home.nav.language')}>
        {SUPPORTED_LANGUAGES.map((l) => (
          <button
            key={l.code}
            type="button"
            className="hp-lang-mobile-item"
            aria-pressed={i18n.language === l.code}
            onClick={() => change(l.code)}
          >
            <span aria-hidden="true">{l.flag}</span> {l.nativeName}
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className="hp-lang" ref={ref}>
      <button
        type="button"
        className="hp-lang-toggle"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={t('pages.home.nav.language')}
        onClick={() => setOpen(!open)}
      >
        <Globe size={20} aria-hidden="true" />
      </button>
      {open && (
        <div className="hp-lang-menu" role="listbox" aria-label={t('pages.home.nav.language')}>
          {SUPPORTED_LANGUAGES.map((l) => (
            <button
              key={l.code}
              type="button"
              role="option"
              className="hp-lang-item"
              aria-checked={i18n.language === l.code}
              onClick={() => change(l.code)}
            >
              <span aria-hidden="true">{l.flag}</span> {l.nativeName}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── 导航 ───────────────────────────────────────────────────────
export function HomeNav() {
  const { t } = useTranslation();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  // ScrollSpy：跟踪当前视口所在区块，高亮对应锚点导航
  const [activeId, setActiveId] = useState<string>('');

  useEffect(() => {
    const sectionIds = ['about', 'platform', 'innovation', 'data', 'stories'];
    const onScroll = () => {
      setScrolled(window.scrollY > 60);
      // 取顶部最靠近 nav 阈值（96px）且已进入视口的区块
      const threshold = 96;
      let current = '';
      for (const id of sectionIds) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= threshold) current = id;
      }
      setActiveId(current);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const navLinks = [
    { label: t('pages.home.nav.links.about'), href: '#about' },
    { label: t('pages.home.nav.links.platform'), href: '#platform' },
    { label: t('pages.home.nav.links.innovation'), href: '#innovation' },
    { label: t('pages.home.nav.links.data'), href: '#data' },
    { label: t('pages.home.nav.links.stories'), href: '#stories' },
  ];

  return (
    <nav
      className={`hp-nav ${scrolled ? 'hp-nav-scrolled' : ''}`}
      style={{ color: 'var(--text-primary)' }}
      aria-label={t('pages.home.nav.ariaNav')}
    >
      <div className="max-w-6xl mx-auto px-6 lg:px-8 h-full flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2.5 min-h-[44px]" aria-label={t('pages.home.nav.ariaBrand')}>
          <div
            className="shrink-0 rounded-[var(--radius-Apple-sm)] flex items-center justify-center"
            style={{ width: 36, height: 36, background: 'var(--color-primary-surface)' }}
          >
            <Beaker size={20} color="white" strokeWidth={2.2} />
          </div>
          <span className="font-bold text-body-lg tracking-tight leading-none">{t('pages.home.brand.name')}</span>
        </Link>

        <div className="hidden md:flex items-center gap-1">
          {navLinks.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className={`hp-nav-link${activeId === l.href.slice(1) ? ' hp-nav-link-active' : ''}`}
              aria-current={activeId === l.href.slice(1) ? 'true' : undefined}
            >
              {l.label}
            </a>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <HomeLanguageSwitcher variant="desktop" />
          <Link to="/landing" className="hidden sm:inline-flex hp-nav-link">{t('pages.home.nav.promotion')}</Link>
          <Link to="/login" className="hp-cta-primary">
            {t('pages.home.nav.enterPlatform')} <ArrowRight size={16} />
          </Link>
          <button
            type="button"
            className="md:hidden w-11 h-11 flex-shrink-0 flex items-center justify-center rounded-[var(--radius-Apple-sm)]"
            aria-expanded={open}
            aria-label={open ? t('pages.home.nav.menuClose') : t('pages.home.nav.menuOpen')}
            onClick={() => setOpen(!open)}
          >
            {open ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="hp-nav-mobile md:hidden">
          <div className="px-6 py-4 space-y-1">
            {navLinks.map((l) => (
              <a
                key={l.href}
                href={l.href}
                onClick={() => setOpen(false)}
                className={`block text-body-lg font-medium py-3 min-h-[44px] flex items-center${activeId === l.href.slice(1) ? ' hp-nav-mobile-link-active' : ''}`}
                style={{ color: 'var(--text-primary)' }}
                aria-current={activeId === l.href.slice(1) ? 'true' : undefined}
              >
                {l.label}
              </a>
            ))}
            <div className="hp-nav-mobile-divider pt-2 mt-2">
              <Link to="/login" className="hp-cta-primary w-full justify-center">
                {t('pages.home.nav.enterPlatform')} <ArrowRight size={16} />
              </Link>
            </div>
            <HomeLanguageSwitcher variant="mobile" />
          </div>
        </div>
      )}
    </nav>
  );
}

// ── 页脚（首页专用，链接指向本页锚点 + 站内页） ───────────────────
export function HomeFooter() {
  const { t } = useTranslation();
  const year = new Date().getFullYear();
  const cols = [
    {
      title: t('pages.home.footer.columns.platform.title'),
      links: [
        { label: t('pages.home.footer.columns.platform.links.platform'), href: '#platform' },
        { label: t('pages.home.footer.columns.platform.links.innovation'), href: '#innovation' },
        { label: t('pages.home.footer.columns.platform.links.data'), href: '#data' },
        { label: t('pages.home.footer.columns.platform.links.landing'), href: '/landing' },
      ],
    },
    {
      title: t('pages.home.footer.columns.resources.title'),
      links: [
        { label: t('pages.home.footer.columns.resources.links.docs'), href: '/docs' },
        { label: t('pages.home.footer.columns.resources.links.api'), href: '/api-docs' },
        { label: t('pages.home.footer.columns.resources.links.faqs'), href: '/faqs' },
      ],
    },
    {
      title: t('pages.home.footer.columns.company.title'),
      links: [
        { label: t('pages.home.footer.columns.company.links.about'), href: '/about' },
        { label: t('pages.home.footer.columns.company.links.careers'), href: '/careers' },
        { label: t('pages.home.footer.columns.company.links.privacy'), href: '/privacy' },
        { label: t('pages.home.footer.columns.company.links.terms'), href: '/terms' },
      ],
    },
  ];
  return (
    <footer aria-label={t('pages.home.footer.ariaFooter')} className="hp-footer">
      <div className="max-w-6xl mx-auto px-6 lg:px-8 py-12">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
          <div className="col-span-2 md:col-span-1">
            <div className="flex items-center gap-2 mb-3">
              <div className="w-7 h-7 rounded-[var(--radius-Apple-sm)] flex items-center justify-center" style={{ background: 'var(--color-primary-surface)' }}>
                <Beaker size={13} color="white" strokeWidth={2.2} />
              </div>
              <span className="font-bold text-sm" style={{ color: 'var(--text-primary)' }}>{t('pages.home.brand.name')}</span>
            </div>
            <p className="text-body-sm leading-[1.7]" style={{ color: 'var(--text-secondary)' }}>
              {t('pages.home.brand.slogan')}
            </p>
          </div>
          {cols.map((col) => (
            <div key={col.title}>
              <h3 className="text-overline font-semibold uppercase tracking-wider mb-3" style={{ color: 'var(--text-primary)' }}>{col.title}</h3>
              <ul className="space-y-2">
                {col.links.map((l) => (
                  <li key={l.label}>
                    {l.href.startsWith('#') ? (
                      <a href={l.href} className="text-body-sm hover:text-[var(--color-primary)] transition-colors" style={{ color: 'var(--text-secondary)' }}>{l.label}</a>
                    ) : (
                      <Link to={l.href} className="text-body-sm hover:text-[var(--color-primary)] transition-colors" style={{ color: 'var(--text-secondary)' }}>{l.label}</Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div>
            <h3 className="text-overline font-semibold uppercase tracking-wider mb-3" style={{ color: 'var(--text-primary)' }}>{t('pages.home.footer.contactTitle')}</h3>
            <ul className="space-y-2 text-body-sm" style={{ color: 'var(--text-secondary)' }}>
              <li className="flex items-center gap-2"><Mail size={14} className="opacity-60" /> contact@rmfood.cn</li>
              <li>{t('pages.home.footer.address')}</li>
            </ul>
          </div>
        </div>
      </div>
      <div className="hp-footer-bottom py-5">
        <div className="max-w-6xl mx-auto px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2 text-caption" style={{ color: 'var(--text-secondary)' }}>
          <p>&copy; {year} {t('pages.home.brand.copyrightYear', { year })}</p>
          <p>{t('pages.home.footer.disclaimer')}</p>
        </div>
      </div>
    </footer>
  );
}
