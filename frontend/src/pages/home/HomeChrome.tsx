/**
 * HomeChrome — 企业门户首页共用外壳（导航 + 语言切换器；统一页脚改由 SiteFooter 承担）
 *
 * 从 HomePage.tsx 原样搬移，供精简首页与各 section 独立路由页（经 SectionLayout）复用。
 * 纯结构性搬移：i18n key、CSS 类名、渲染结构一律不变。
 */
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from 'i18next';
import { Link, useLocation } from 'react-router-dom';
import { SUPPORTED_LANGUAGES } from '@/components/ai/features/i18n';
import { localePath } from '@/i18n/localePath';
import { ArrowRight, Menu, X, Globe } from 'lucide-react';
import { useAuthStore } from '@/stores/auth';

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

  // 当前语种代码（zh / EN / DE）：纯图标触发器读不出"现在是什么语言"
  const langCode = i18n.language?.startsWith('zh') ? '中文'
    : i18n.language?.startsWith('de') ? 'DE' : 'EN';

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
        <Globe size={16} aria-hidden="true" />
        <span className="hp-lang-code">{langCode}</span>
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
  const location = useLocation();
  /* 2026-12：首页 CTA 按登录态分流。
     登录用户仍可停留在公开官网首页（/ 不再把他弹去仪表盘），
     此时导航的「进入平台」不该再指向 /login —— 那会被 GuestGuard
     再弹一次到 /dashboard，等于一次无意义的重定向闪屏。
     已登录 → 直达工作台；未登录 → 走登录页（原行为不变）。 */
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const enterPlatformTo = isAuthenticated ? '/dashboard' : '/login';
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 60);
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

  // 拆分多路由页后导航为路由跳转：高亮按当前 pathname 匹配（剥掉可选 /en /de 语言前缀）。
  // / → '/'；/platform → '/platform'；/en/data → '/data'；/de → '/'（首页）。
  const segs = location.pathname.split('/').filter(Boolean);
  const rest = segs[0] === 'en' || segs[0] === 'de' ? segs.slice(1) : segs;
  const currentPath = '/' + rest.join('/');
  const isActive = (to: string) => currentPath === to;

  const navLinks = [
    { label: t('pages.home.nav.links.about'), to: '/about-platform' },
    { label: t('pages.home.nav.links.platform'), to: '/platform' },
    { label: t('pages.home.nav.links.innovation'), to: '/innovation' },
    { label: t('pages.home.nav.links.data'), to: '/data' },
    { label: t('pages.home.nav.links.stories'), to: '/stories' },
  ];
  // ⚠️ 站内链接必须带语言前缀（localePath）。实测在 /en/ 下渲染时，
  // 导航 href 曾是裸的 `/platform`、`/landing` —— 英文访客点导航就掉回中文页。
  // localePath 内部按白名单判断，只给有语言变体的营销页加前缀，
  // /login、/docs 这类无变体路由原样返回。
  const lp = (to: string) => localePath(to, i18n.language);

  return (
    <nav
      className={`hp-nav ${scrolled ? 'hp-nav-scrolled' : ''}`}
      style={{ color: 'var(--text-primary)' }}
      aria-label={t('pages.home.nav.ariaNav')}
    >
      <div className="max-w-6xl mx-auto px-6 lg:px-8 h-full flex items-center justify-between">
        <Link to={lp('/')} className="flex items-center gap-2.5 min-h-[44px]" aria-label={t('pages.home.nav.ariaBrand')}>
          <div
            className="shrink-0 flex items-center justify-center"
            style={{
              width: 36,
              height: 36,
              border: '1px solid var(--color-primary)',
              borderRadius: 0,
              color: 'var(--color-primary)',
              fontFamily: 'var(--font-mono)',
              fontSize: '12.8px',
              letterSpacing: 0,
              fontVariantNumeric: 'tabular-nums',
            }}
            aria-hidden="true"
          >
            RF
          </div>
          {/* hp-brand-name：中文品牌名需按 lang 归零字距/字重（见 HomePage.css）。
              tracking-tight(-0.025em) + font-bold(700) 对拉丁商标正确，
              但系统中文无 700 字面 → 合成假粗，且负字距让方字相贴。 */}
          <span className="hp-brand-name font-bold text-body-lg tracking-tight leading-none">{t('pages.home.brand.name')}</span>
        </Link>

        {/* 断点从 md(768) 提到 lg(1024)：768 下「关于平台/平台能力/研发创新/
            数据资源/精选 + 宣传页 + 进入平台 + 语言 + 品牌」一共要 884px，
            实测 768 时每个导航项被压成两行（高 67px，1024 以上是 44px）。
            768–1023 是平板竖屏，改用汉堡菜单比挤成两行更正常。 */}
        <div className="hidden lg:flex items-center gap-1">
          {navLinks.map((l) => (
            <Link
              key={l.to}
              to={lp(l.to)}
              className={`hp-nav-link${isActive(l.to) ? ' hp-nav-link-active' : ''}`}
              aria-current={isActive(l.to) ? 'page' : undefined}
            >
              {l.label}
            </Link>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <HomeLanguageSwitcher variant="desktop" />
          {/* 「落地页」入口仅中文站展示：landing 内容是中国市场专属，
              十余个组件仍硬编码中文，/en/landing 与 /de/landing 目前重定向回 /en、/de。
              在非中文站显示该入口，点下去等于原地刷新。 */}
          {i18n.language.startsWith('zh') && (
            /* 外面套一层 span 承载 `hidden`：`.hp-nav-link` 自己带 display，
               会把 Tailwind 的 `.hidden` 覆盖掉（Tailwind v4 的 utilities 在
               @layer 里，输给无层的页面 CSS），所以直接在 Link 上写 hidden
               是无效的 —— 实测 768 下该链接仍然是 display:flex。 */
            <span className="hidden lg:block">
              <Link to="/landing" className="hp-nav-link">{t('pages.home.nav.promotion')}</Link>
            </span>
          )}
          <Link to={enterPlatformTo} className="hp-cta-primary">
            {t('pages.home.nav.enterPlatform')} <ArrowRight size={16} />
          </Link>
          <button
            type="button"
            className="lg:hidden w-11 h-11 flex-shrink-0 flex items-center justify-center rounded-[var(--radius-Apple-sm)]"
            aria-expanded={open}
            aria-label={open ? t('pages.home.nav.menuClose') : t('pages.home.nav.menuOpen')}
            onClick={() => setOpen(!open)}
          >
            {open ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="hp-nav-mobile lg:hidden">
          <div className="px-6 py-4 space-y-1">
            {navLinks.map((l) => (
              <Link
                key={l.to}
                to={lp(l.to)}
                onClick={() => setOpen(false)}
                className={`block text-body-lg font-medium py-3 min-h-[44px] flex items-center${isActive(l.to) ? ' hp-nav-mobile-link-active' : ''}`}
                style={{ color: 'var(--text-primary)' }}
                aria-current={isActive(l.to) ? 'page' : undefined}
              >
                {l.label}
              </Link>
            ))}
            <div className="hp-nav-mobile-divider pt-2 mt-2">
              <Link to={enterPlatformTo} className="hp-cta-primary w-full justify-center">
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

