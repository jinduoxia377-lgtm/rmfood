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
import { localePrefix, localePrefixOfPath, stripLocalePrefix } from '@/i18n/localePrefixes';
import { ArrowRight, Menu, X, Globe } from 'lucide-react';
import { useAuthStore } from '@/stores/auth';
import { BrandLogo } from '@/components/brand/BrandLogo';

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
  const change = async (code: string) => {
    await i18n.changeLanguage(code); // i18n.languageChanged 持久化到 rmfood-language
    setOpen(false);
    // 语言前缀一律走 i18n/localePrefixes（zh 无前缀 / en / de），此处不再维护本地映射表
    const currentPrefix = localePrefixOfPath(window.location.pathname);
    const prefix = localePrefix(code);
    if (prefix === currentPrefix) return;
    const barePath = stripLocalePrefix(window.location.pathname) || '/'; // '/' 或 '/platform' 等
    // 首页（无子路径）各语言 canonical 为 / /en /de；子页为 /{prefix}{subPath}
    const target = prefix === '' ? barePath : barePath === '/' ? prefix : `${prefix}${barePath}`;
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
      {/* 语言菜单的 role 从 listbox 改为 group：容器是「一组切换按钮」，不是可选项列表。
          原写法给 <button> 挂 role="option" + aria-checked，既缺 listbox 必需的
          方向键/aria-activedescendant 契约，aria-checked 也不是 option 的合法状态。
          改用 group + aria-pressed，与移动端语言区（同文件 hp-lang-mobile）一致。 */}
      {open && (
        <div className="hp-lang-menu" role="group" aria-label={t('pages.home.nav.language')}>
          {SUPPORTED_LANGUAGES.map((l) => (
            <button
              key={l.code}
              type="button"
              className="hp-lang-item"
              aria-pressed={i18n.language === l.code}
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
export function HomeNav({ showLanguageSwitcher = true }: { showLanguageSwitcher?: boolean }) {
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
  /* 菜单触发器的 ref：Escape 关闭后焦点必须回到这里。
     不回归的话，键盘用户会落到页面正文的第一个 hero CTA 上，
     完全不知道自己被「送」到了哪里（WCAG 2.4.3 Focus Order）。 */
  const menuBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 60);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        menuBtnRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  // 拆分多路由页后导航为路由跳转：高亮按当前 pathname 匹配（剥掉可选 /en /de 语言前缀）。
  // / → '/'；/platform → '/platform'；/en/data → '/data'；/de → '/'（首页）。
  const segs = location.pathname.split('/').filter(Boolean);
  const rest = segs[0] === 'en' || segs[0] === 'de' ? segs.slice(1) : segs;
  const currentPath = '/' + rest.join('/');
  /**
   * 高亮判定：**精确相等 + 前缀** 双判定（02-frontend §2.2）。
   * 旧实现是 `currentPath === to`，于是 /news/rhein-peptide-platform-v2-1
   * 这类子路径不会高亮「莱茵新闻」，用户看不出自己在哪个栏目。
   * 前缀判定带 `/`：`/platform` 不会命中 `/platform-extra` 这类同前缀异路由。
   * `matchPrefix` 默认 false —— 只有栏目类入口需要前缀语义，
   * 其余 5 项保持精确相等，避免 /data 与 /database 之类互相点亮。
   */
  const isActive = (to: string, matchPrefix = false) =>
    currentPath === to || (matchPrefix && currentPath.startsWith(`${to}/`));

  const navLinks: { label: string; to: string; matchPrefix?: boolean }[] = [
    { label: t('pages.home.nav.links.about'), to: '/about-platform' },
    /* 2026-12 导航改版：原「平台能力」(/platform)、「研发创新」(/innovation)
       换成两个**数据资产**入口：
         活性多肽 → /peptide-dictionary（落地页标题就是「食源活性多肽」）
         药食同源 → /herb-dictionary（「中药材库」，页内有「药食同源」属性标签与筛选项）
       matchPrefix：这两个是栏目，详情页 /peptide-dictionary/LP-13、
       /herb-dictionary/1929 也要点亮对应项（同「莱茵新闻」的判定语义）。
       两个路径都已在 localePath 的 LOCALE_CAPABLE 白名单内，三语前缀正常。 */
    { label: t('pages.home.nav.links.peptides'), to: '/peptide-dictionary', matchPrefix: true },
    { label: t('pages.home.nav.links.herbs'), to: '/herb-dictionary', matchPrefix: true },
    { label: t('pages.home.nav.links.data'), to: '/data' },
    { label: t('pages.home.nav.links.stories'), to: '/stories' },
    /* 第 6 项「莱茵新闻」（/news）。三语镜像 /en/news、/de/news 由 localePath 白名单覆盖。
       桌面与移动端共用同一 navLinks，active 判定两处都传 matchPrefix，无需分别改。 */
    { label: t('pages.home.nav.links.news'), to: '/news', matchPrefix: true },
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
          {/* 真实品牌标识（2026-12）：原为 36×36 描边方框 + 等宽字体 "RF"，
              只是占位字标。品牌图形本身是方底蓝块，与本站「界格」几何一致；
              32px 落在 44px 触控热区内，与右侧中文品牌名组成完整标识。
              alt 留空 —— 右侧品牌名已是该链接的可访问名称。 */}
          <BrandLogo variant="mark" height={36} priority alt="" />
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
              className={`hp-nav-link${isActive(l.to, l.matchPrefix) ? ' hp-nav-link-active' : ''}`}
              aria-current={isActive(l.to, l.matchPrefix) ? 'page' : undefined}
            >
              {l.label}
            </Link>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {showLanguageSwitcher ? <HomeLanguageSwitcher variant="desktop" /> : null}
          {/* 「宣传页」已按拍板裁决移出顶栏（00-方案总览 §7），改在页脚渲染：
              见 components/layout/SiteFooter.tsx 的 NavColumns（复用同一 i18n key
              pages.home.nav.promotion，仍仅中文站展示）。
              顶栏因此腾出 88px，第 6 项「莱茵新闻」可以在 lg(1024) 放下。
              不要在这里加回来 —— 那会让 /news 入口在 1024 宽度重新触发溢出。 */}
          {/* 阶段 2-2：导航的 CTA 改为文字链。
              首屏原本有两个同款主色按钮（导航「进入平台」+ hero「进入平台」），
              最高意图的点击因此分不清该点哪个。现在主色只留 hero 的「申请准入」，
              导航退成文字链 —— 老用户找登录，新用户只有一个显眼动作。 */}
          <Link to={enterPlatformTo} className="hp-nav-link">
            {t('pages.home.nav.enterPlatform')}
          </Link>
          <button
            ref={menuBtnRef}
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
                className={`block text-body-lg font-medium py-3 min-h-[44px] flex items-center${isActive(l.to, l.matchPrefix) ? ' hp-nav-mobile-link-active' : ''}`}
                style={{ color: 'var(--text-primary)' }}
                aria-current={isActive(l.to, l.matchPrefix) ? 'page' : undefined}
              >
                {l.label}
              </Link>
            ))}
            <div className="hp-nav-mobile-divider pt-2 mt-2">
              <Link to={enterPlatformTo} className="hp-cta-primary w-full justify-center">
                {t('pages.home.nav.enterPlatform')} <ArrowRight size={16} />
              </Link>
            </div>
            {showLanguageSwitcher ? <HomeLanguageSwitcher variant="mobile" /> : null}
          </div>
        </div>
      )}
    </nav>
  );
}

