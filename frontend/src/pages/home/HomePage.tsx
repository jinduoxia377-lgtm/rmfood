/**
 * HomePage — 莱茵分子 企业门户首页
 *
 * 定位：可信科研机构官网的「前门」，独立于促销落地页（/landing）。
 * 参照 Roche China 企业门户结构：使命 Hero → 关于 → 平台能力支柱 →
 *   研发创新 → 数据资产 → 精选故事 → 合作 CTA → 页脚。
 *
 * 设计纪律：
 *   - 前缀 hp-，不复用 lp-，避免与落地页冲突
 *   - 纯净白底、克制留白、排版驱动；实底强调色一律 --color-primary-surface
 *   - 不出现定价表/倒计时/强推销 CTA（那些属于促销落地页）
 *   - 全部数字来自已核验事实（dataSources.ts / algorithms.ts / pipeline.ts）
 *
 * i18n：全部可见文案经 react-i18next t('pages.home.*') 组装，
 *   三语 key 树见 src/i18n/{zh-CN,en-US,de-DE}/pages/home.ts。
 *
 * 路由：公开访问（未登录访客的根入口）；已登录用户由 App.tsx 重定向到 /dashboard。
 */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from 'i18next';
import { Link } from 'react-router-dom';
import { SUPPORTED_LANGUAGES } from '@/components/ai/features/i18n';
import {
  Beaker, Database, Calculator, GitBranch, FileText, FlaskConical, Shield,
  TestTubes, FileCheck, ArrowRight, Menu, X, Dna, Network, Globe, Scale,
  ShieldCheck, Mail, Microscope, BookOpen, CheckCircle2, AlertCircle, Loader2,
} from 'lucide-react';
import HomeSEO from './HomeSEO';
import { BRAND_CONFIG } from '@/config';
import { useHomeKpis, formatKpiValue } from './useHomeKpis';
import { useFeaturedStories } from './useFeaturedStories';
import './HomePage.css';

// ── reveal-on-scroll hook ──────────────────────────────────────
function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    // 显现引擎：把元素加入 IntersectionObserver，进入视口即加 hp-visible（只触发一次）。
    const reveal = (node: Element, io: IntersectionObserver) => {
      if (!node.classList.contains('hp-visible')) io.observe(node);
    };

    // 异步内容（如「精选故事」API 返回后挂载的卡片）在首次 effect 跑完后才带 .hp-reveal
    // 进入 DOM，若只在挂载时 querySelectorAll 一次，这些卡片永不被 observe → 停在 opacity:0
    // 不显现。故用 MutationObserver 监听后续新增的 .hp-reveal 并补观察（只关注子树增删，
    // attributes 不监听，避免 hp-visible 类变更触发死循环）。
    if (!('IntersectionObserver' in window)) {
      el.querySelectorAll<HTMLElement>('.hp-reveal').forEach((e) => e.classList.add('hp-visible'));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('hp-visible');
            io.unobserve(entry.target);
          }
        });
      },
      { rootMargin: '0px 0px -80px 0px' },
    );
    el.querySelectorAll<HTMLElement>('.hp-reveal').forEach((e) => reveal(e, io));

    const mo = new MutationObserver((mutations) => {
      mutations.forEach((m) => {
        m.addedNodes.forEach((n) => {
          if (!(n instanceof HTMLElement)) return;
          if (n.classList.contains('hp-reveal')) reveal(n, io);
          n.querySelectorAll<HTMLElement>('.hp-reveal').forEach((e) => reveal(e, io));
        });
      });
    });
    mo.observe(el, { childList: true, subtree: true });

    return () => {
      io.disconnect();
      mo.disconnect();
    };
  }, []);
  return ref;
}

// ── 语言切换器（游客可见；桌面 globe 下拉，移动端为菜单内选择行） ──
function HomeLanguageSwitcher({ variant }: { variant: 'desktop' | 'mobile' }) {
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
  // 跨语言用整页加载（window.location.assign）而非 SPA navigate：/en /de 有 nginx 直出的
  // 预渲染静态页，整页加载可让首屏/AI 立即拿到对应语言 HTML；SPA 内切回中文则回根路径 /。
  const LANG_PATH: Record<string, string> = { 'zh-CN': '/', 'en-US': '/en', 'de-DE': '/de' };
  const change = async (code: string) => {
    await i18n.changeLanguage(code); // i18n.languageChanged 持久化到 rmfood-language
    setOpen(false);
    const target = LANG_PATH[code];
    const seg = window.location.pathname.split('/')[1];
    const currentPrefix = seg === 'en' || seg === 'de' ? `/${seg}` : '/';
    if (target && target !== currentPrefix) {
      window.location.assign(target);
    }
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
function HomeNav() {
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

// ── Hero ───────────────────────────────────────────────────────
function MoleculeVisual() {
  // 抽象分子网络（隐喻 配方图谱 / 药材–成分–靶点 关联）
  const nodes = [
    { x: 120, y: 90, r: 14, c: 'var(--color-primary)' },
    { x: 220, y: 60, r: 9, c: 'var(--color-secondary-500)' },
    { x: 200, y: 160, r: 11, c: 'var(--color-accent-500)' },
    { x: 90, y: 190, r: 8, c: 'var(--color-secondary-500)' },
    { x: 280, y: 120, r: 7, c: 'var(--color-primary-400)' },
    { x: 60, y: 120, r: 10, c: 'var(--color-primary-600)' },
    { x: 160, y: 230, r: 9, c: 'var(--color-primary)' },
    { x: 260, y: 210, r: 8, c: 'var(--color-accent-400)' },
  ];
  const edges = [
    [0, 1], [0, 2], [0, 5], [1, 4], [2, 4], [2, 7], [3, 5], [3, 6], [5, 6], [2, 6], [4, 7],
  ];
  return (
    <svg viewBox="0 0 340 280" className="w-full max-w-md mx-auto" aria-hidden="true" role="presentation">
      <defs>
        <radialGradient id="hp-hero-glow" cx="50%" cy="45%" r="55%">
          <stop offset="0%" stopColor="var(--color-primary-100)" stopOpacity="0.9" />
          <stop offset="100%" stopColor="var(--color-primary-50)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="170" cy="140" r="135" fill="url(#hp-hero-glow)" />
      <g stroke="var(--color-primary-300)" strokeWidth="1.4" opacity="0.7">
        {edges.map(([a, b], i) => (
          <line key={i} x1={nodes[a].x} y1={nodes[a].y} x2={nodes[b].x} y2={nodes[b].y} />
        ))}
      </g>
      {nodes.map((n, i) => (
        <g key={i}>
          <circle cx={n.x} cy={n.y} r={n.r + 5} fill={n.c} opacity="0.15" />
          <circle cx={n.x} cy={n.y} r={n.r} fill={n.c} opacity="0.9" />
        </g>
      ))}
    </svg>
  );
}

// ── 移动端 Hero 视觉锚点 ────────────────────────────────────────
// 桌面端 Hero 右列已有 MoleculeVisual；移动端该列 hidden，首屏纯文字。
// 此带复用同一分子图元语言（节点/边/配色令牌），改为扁宽、低对比、边缘羽化，
// 作为 CTA 下方的视觉锚点填补空白，低调不抢标题焦点。仅 <lg 显示。
function HeroMotifBand() {
  const nodes = [
    { x: 40, y: 34, r: 7, c: 'var(--color-primary)' },
    { x: 110, y: 20, r: 5, c: 'var(--color-secondary-500)' },
    { x: 96, y: 52, r: 6, c: 'var(--color-accent-500)' },
    { x: 178, y: 38, r: 8, c: 'var(--color-primary)' },
    { x: 250, y: 22, r: 5, c: 'var(--color-primary-400)' },
    { x: 236, y: 56, r: 6, c: 'var(--color-secondary-500)' },
    { x: 318, y: 40, r: 7, c: 'var(--color-accent-400)' },
  ];
  const edges: Array<[number, number]> = [[0, 1], [0, 2], [1, 3], [2, 3], [3, 4], [3, 5], [4, 6], [5, 6]];
  return (
    <div className="hp-hero-motif-band lg:hidden" aria-hidden="true">
      <svg viewBox="0 0 360 72" className="hp-hero-motif-svg" role="presentation">
        <g stroke="var(--color-primary-300)" strokeWidth="1.2" opacity="0.5">
          {edges.map(([a, b], i) => (
            <line key={i} x1={nodes[a].x} y1={nodes[a].y} x2={nodes[b].x} y2={nodes[b].y} />
          ))}
        </g>
        {nodes.map((n, i) => (
          <g key={i}>
            <circle cx={n.x} cy={n.y} r={n.r + 4} fill={n.c} opacity="0.12" />
            <circle cx={n.x} cy={n.y} r={n.r} fill={n.c} opacity="0.75" />
          </g>
        ))}
      </svg>
    </div>
  );
}

function Hero() {
  const { t } = useTranslation();
  return (
    <section className="hp-section pt-[calc(96px+64px)]" aria-labelledby="hp-hero-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8 grid lg:grid-cols-2 gap-12 items-center">
        <div>
          <span className="hp-eyebrow">{t('pages.home.hero.eyebrow')}</span>
          <h1 id="hp-hero-title" className="hp-hero-title">
            {t('pages.home.hero.titleLine1')}<br />
            <span className="hp-accent">{t('pages.home.hero.titleLine2')}</span>
          </h1>
          <p className="hp-hero-sub mt-6">
            {t('pages.home.hero.subtitle')}
          </p>
          <div className="flex flex-wrap items-center gap-3 mt-8">
            <Link to="/login" className="hp-cta-primary">{t('pages.home.hero.ctaPrimary')} <ArrowRight size={16} /></Link>
            <a href="#innovation" className="hp-cta-outline">{t('pages.home.hero.ctaSecondary')}</a>
          </div>
          <HeroMotifBand />
        </div>
        <div className="hidden lg:block"><MoleculeVisual /></div>
      </div>
    </section>
  );
}

// ── 关于 ───────────────────────────────────────────────────────
function About() {
  const { t } = useTranslation();
  return (
    <section id="about" className="hp-section hp-section-alt" aria-labelledby="hp-about-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div className="max-w-3xl">
          <span className="hp-eyebrow">{t('pages.home.about.eyebrow')}</span>
          <h2 id="hp-about-title" className="hp-h2">{t('pages.home.about.title')}</h2>
          <p className="hp-lead">
            {t('pages.home.about.lead')}
          </p>
          <div className="mt-6 flex flex-wrap gap-x-8 gap-y-2 text-body-sm" style={{ color: 'var(--text-secondary)' }}>
            <span className="inline-flex items-center gap-2"><Microscope size={16} className="text-[var(--color-primary)]" /> {t('pages.home.about.badges.evidence')}</span>
            <span className="inline-flex items-center gap-2"><Calculator size={16} className="text-[var(--color-primary)]" /> {t('pages.home.about.badges.quantified')}</span>
            <span className="inline-flex items-center gap-2"><ShieldCheck size={16} className="text-[var(--color-primary)]" /> {t('pages.home.about.badges.compliant')}</span>
          </div>
        </div>
      </div>
    </section>
  );
}

// ── 平台能力支柱 ────────────────────────────────────────────────
function Pillars() {
  const { t } = useTranslation();
  const pillars = [
    { icon: Database, title: t('pages.home.pillars.items.0.title'), desc: t('pages.home.pillars.items.0.desc') },
    { icon: Calculator, title: t('pages.home.pillars.items.1.title'), desc: t('pages.home.pillars.items.1.desc') },
    { icon: GitBranch, title: t('pages.home.pillars.items.2.title'), desc: t('pages.home.pillars.items.2.desc') },
    { icon: FileText, title: t('pages.home.pillars.items.3.title'), desc: t('pages.home.pillars.items.3.desc') },
  ];
  return (
    <section id="platform" className="hp-section" aria-labelledby="hp-platform-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div className="max-w-2xl mb-10">
          <span className="hp-eyebrow">{t('pages.home.pillars.eyebrow')}</span>
          <h2 id="hp-platform-title" className="hp-h2">{t('pages.home.pillars.title')}</h2>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {pillars.map((p, i) => {
            const Icon = p.icon;
            return (
              <div key={p.title} className={`hp-card p-6 hp-reveal hp-reveal-delay-${(i % 4) + 1}`}>
                <div className="hp-icon-box mb-4"><Icon size={24} /></div>
                <h3 className="text-h5 font-semibold mb-2" style={{ color: 'var(--text-primary)' }}>{p.title}</h3>
                <p className="text-body leading-[1.7]" style={{ color: 'var(--text-secondary)' }}>{p.desc}</p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

// ── 研发创新 ────────────────────────────────────────────────────
function Innovation() {
  const { t } = useTranslation();
  const pipeline = [
    { icon: FlaskConical, label: t('pages.home.innovation.pipeline.design') },
    { icon: Shield, label: t('pages.home.innovation.pipeline.safety') },
    { icon: TestTubes, label: t('pages.home.innovation.pipeline.validation') },
    { icon: FileCheck, label: t('pages.home.innovation.pipeline.coa') },
    { icon: FileText, label: t('pages.home.innovation.pipeline.report') },
  ];
  const algorithms = [0, 1, 2, 3, 4, 5, 6].map((i) => t(`pages.home.innovation.algorithms.${i}`));
  return (
    <section id="innovation" className="hp-section" style={{ background: 'var(--color-primary-50, #ecfdf5)' }} aria-labelledby="hp-inno-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div className="max-w-2xl mb-10">
          <span className="hp-eyebrow">{t('pages.home.innovation.eyebrow')}</span>
          <h2 id="hp-inno-title" className="hp-h2">{t('pages.home.innovation.title')}</h2>
          <p className="hp-lead">
            {t('pages.home.innovation.lead')}
          </p>
        </div>

        {/* 5 步流程 */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-4 mb-10 hp-reveal">
          {pipeline.map((s, i) => {
            const Icon = s.icon;
            return (
              <div key={s.label} className="flex items-center gap-3">
                <div className="hp-step-node">
                  <span className="hp-step-dot">{i + 1}</span>
                  <span className="inline-flex items-center gap-1.5">
                    <Icon size={16} className="text-[var(--color-primary)]" /> {s.label}
                  </span>
                </div>
                {i < pipeline.length - 1 && <ArrowRight size={16} className="hp-step-arrow hidden sm:block" />}
              </div>
            );
          })}
        </div>

        {/* 算法引擎 */}
        <div className="hp-card p-6">
          <div className="flex items-center gap-2 mb-3">
            <GitBranch size={18} className="text-[var(--color-primary)]" />
            <h3 className="text-body-lg font-semibold" style={{ color: 'var(--text-primary)' }}>{t('pages.home.innovation.algorithmsHeading')}</h3>
          </div>
          <div className="flex flex-wrap gap-2">
            {algorithms.map((a) => (
              <span
                key={a}
                className="text-caption px-3 py-1.5 rounded-full"
                style={{ background: 'var(--color-primary-50, #ecfdf5)', color: 'var(--color-primary-text, #059669)', border: '1px solid var(--color-primary-100, #d1fae5)' }}
              >
                {a}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

// ── 数据资产 ────────────────────────────────────────────────────
function DataAssets() {
  const { t } = useTranslation();
  // 实时计数：仅卡片 0–3 有公开实时源；卡片 4/5（国标 / 国际法规）保持 i18n 静态值。
  // isLive=false（未上线/超时/失败）时，liveValues 全为 null → 全部回落到 i18n 静态 value。
  const { kpis, isLive } = useHomeKpis();
  const liveValues: (string | null)[] =
    isLive && kpis
      ? [
          formatKpiValue(kpis.tcmHerbs),
          formatKpiValue(kpis.peptides),
          formatKpiValue(kpis.graphNodes),
          formatKpiValue(kpis.foodHomology),
          null,
          null,
        ]
      : [null, null, null, null, null, null];

  const dataAssets = [
    { icon: BookOpen, value: liveValues[0] ?? t('pages.home.dataAssets.items.0.value'), unit: t('pages.home.dataAssets.items.0.unit'), label: t('pages.home.dataAssets.items.0.label'), desc: t('pages.home.dataAssets.items.0.desc') },
    { icon: Dna, value: liveValues[1] ?? t('pages.home.dataAssets.items.1.value'), unit: t('pages.home.dataAssets.items.1.unit'), label: t('pages.home.dataAssets.items.1.label'), desc: t('pages.home.dataAssets.items.1.desc') },
    { icon: Network, value: liveValues[2] ?? t('pages.home.dataAssets.items.2.value'), unit: t('pages.home.dataAssets.items.2.unit'), label: t('pages.home.dataAssets.items.2.label'), desc: t('pages.home.dataAssets.items.2.desc') },
    { icon: ShieldCheck, value: liveValues[3] ?? t('pages.home.dataAssets.items.3.value'), unit: t('pages.home.dataAssets.items.3.unit'), label: t('pages.home.dataAssets.items.3.label'), desc: t('pages.home.dataAssets.items.3.desc') },
    { icon: Scale, value: t('pages.home.dataAssets.items.4.value'), unit: t('pages.home.dataAssets.items.4.unit'), label: t('pages.home.dataAssets.items.4.label'), desc: t('pages.home.dataAssets.items.4.desc') },
    { icon: Globe, value: t('pages.home.dataAssets.items.5.value'), unit: t('pages.home.dataAssets.items.5.unit'), label: t('pages.home.dataAssets.items.5.label'), desc: t('pages.home.dataAssets.items.5.desc') },
  ];
  return (
    <section id="data" className="hp-section" aria-labelledby="hp-data-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div className="max-w-2xl mb-10">
          <span className="hp-eyebrow">{t('pages.home.dataAssets.eyebrow')}</span>
          <h2 id="hp-data-title" className="hp-h2">{t('pages.home.dataAssets.title')}</h2>
          <p className="hp-lead">{t('pages.home.dataAssets.lead')}</p>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {dataAssets.map((d, i) => {
            const Icon = d.icon;
            return (
              <div key={d.label} className={`hp-card p-6 hp-reveal hp-reveal-delay-${(i % 3) + 1}`}>
                <div className="flex items-start justify-between">
                  <div>
                    <div className="hp-kpi-value">
                      {d.value}<span className="text-body font-medium ml-1" style={{ color: 'var(--text-secondary)' }}>{d.unit}</span>
                    </div>
                    <div className="hp-kpi-label">{d.label}</div>
                    <div className="hp-kpi-desc">{d.desc}</div>
                  </div>
                  <Icon size={22} className="text-[var(--color-primary)] opacity-60 shrink-0" />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

// ── 精选故事：品牌化「科研母题」插画系统 ─────────────────────────
// 三张卡片共用同一套抽象几何语言（分子/结构/网络），仅按 variant 变换骨架
// 与强调节点，保持克制、低对比，让卡片文字（tag/title/desc）仍是焦点。
type MotifVariant = 'molecule' | 'lattice' | 'network';

function StoryMotif({ variant }: { variant: MotifVariant }) {
  const accent = `var(--hp-motif-accent, var(--color-primary))`;
  let skeleton: ReactNode = null;
  let accents: React.ReactNode = null;

  if (variant === 'molecule') {
    // 六边形骨架 + 悬挂键（隐喻 分子式 / 结构式）
    const cx = 250, cy = 78, R = 52;
    const hex = Array.from({ length: 6 }, (_, k) => {
      const a = (Math.PI / 180) * (60 * k - 30);
      return { x: +(cx + R * Math.cos(a)).toFixed(2), y: +(cy + R * Math.sin(a)).toFixed(2) };
    });
    const d = hex.map((p, k) => `${k === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join(' ') + ' Z';
    skeleton = (
      <>
        <path d={d} fill="none" />
        <g fill="none">
          <path d={`M${hex[0].x} ${hex[0].y} L${hex[0].x + 40} ${hex[0].y - 34}`} />
          <path d={`M${hex[1].x} ${hex[1].y} L${hex[1].x + 38} ${hex[1].y + 30}`} />
          <path d={`M${hex[3].x} ${hex[3].y} L${hex[3].x - 40} ${hex[3].y + 34}`} />
          <path d={`M${hex[4].x} ${hex[4].y} L${hex[4].x - 38} ${hex[4].y - 30}`} />
        </g>
      </>
    );
    accents = (
      <g>
        <circle cx={hex[0].x} cy={hex[0].y} r={6.5} fill={accent} opacity="0.85" />
        <circle cx={hex[1].x} cy={hex[1].y} r={5.5} fill={accent} opacity="0.7" />
        <circle cx={hex[3].x} cy={hex[3].y} r={5.5} fill={accent} opacity="0.7" />
        <circle cx={hex[0].x + 40} cy={hex[0].y - 34} r={5} fill={accent} opacity="0.55" />
        <circle cx={hex[4].x - 38} cy={hex[4].y - 30} r={5} fill={accent} opacity="0.5" />
        <circle cx={cx} cy={cy} r={13} fill="none" opacity="0.35" />
      </g>
    );
  } else if (variant === 'lattice') {
    // 结构化网格 + 交叉节点（隐喻 数据矩阵 / 结晶格）
    const xs = [50, 110, 170, 230, 290, 350];
    const ys = [22, 62, 102];
    skeleton = (
      <g fill="none">
        {ys.map((y) => <path key={`h${y}`} d={`M40 ${y} L360 ${y}`} />)}
        {xs.map((x) => <path key={`v${x}`} d={`M${x} 12 L${x} 112`} />)}
      </g>
    );
    accents = (
      <g>
        {[[110, 62], [230, 62], [170, 22], [290, 102]].map(([x, y], k) => (
          <rect key={k} x={x - 5} y={y - 5} width="10" height="10" rx="1.5" fill={accent} opacity={0.75 - k * 0.1} />
        ))}
        <rect x={165} y={57} width="10" height="10" rx="1.5" fill={accent} opacity="0.4" />
      </g>
    );
  } else {
    // 节点—连接网络（隐喻 药材–成分–靶点 关联，呼应 Hero 的 MoleculeVisual）
    const nodes = [
      { x: 78, y: 44, r: 11 }, { x: 170, y: 26, r: 8 }, { x: 250, y: 62, r: 12 },
      { x: 132, y: 92, r: 7 }, { x: 216, y: 104, r: 8 }, { x: 320, y: 34, r: 8 },
      { x: 330, y: 96, r: 6 },
    ];
    const edges: Array<[number, number]> = [[0, 1], [0, 3], [1, 2], [2, 4], [3, 4], [2, 5], [5, 6], [4, 6], [1, 4]];
    skeleton = (
      <g fill="none">
        {edges.map(([a, b], k) => (
          <path key={k} d={`M${nodes[a].x} ${nodes[a].y} L${nodes[b].x} ${nodes[b].y}`} />
        ))}
      </g>
    );
    accents = (
      <g>
        {nodes.map((n, k) => (
          <circle key={k} cx={n.x} cy={n.y} r={n.r} fill={accent} opacity={[0.85, 0.6, 0.8, 0.55, 0.65, 0.55, 0.45][k]} />
        ))}
      </g>
    );
  }

  return (
    <svg className="hp-motif" viewBox="0 0 400 125" aria-hidden="true" role="presentation" focusable="false">
      <g className="hp-motif-skeleton">{skeleton}</g>
      {accents}
    </svg>
  );
}

// ── 精选故事（实时精选案例；无真实数据时渲染中性空状态，绝不编造卡片） ──
const STORY_VARIANTS: MotifVariant[] = ['molecule', 'lattice', 'network'];
const STORY_ACCENTS = [
  'var(--color-primary, #047857)',
  'var(--color-secondary-500, #0d9488)',
  'var(--color-accent-500, #0891b2)',
];

function Stories() {
  const { t } = useTranslation();
  const { stories, isLive } = useFeaturedStories();
  const hasRows = isLive && Array.isArray(stories) && stories.length > 0;

  return (
    <section id="stories" className="hp-section hp-section-alt" aria-labelledby="hp-stories-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div className="max-w-2xl mb-10">
          <span className="hp-eyebrow">{t('pages.home.stories.eyebrow')}</span>
          <h2 id="hp-stories-title" className="hp-h2">{t('pages.home.stories.title')}</h2>
        </div>
        {hasRows ? (
          <div className="grid md:grid-cols-3 gap-6">
            {stories!.map((s, i) => {
              const variant = STORY_VARIANTS[i % STORY_VARIANTS.length];
              const accent = STORY_ACCENTS[i % STORY_ACCENTS.length];
              return (
                <Link
                  key={s.id}
                  to={`/formulas/cases/${s.id}`}
                  className={`hp-card overflow-hidden hp-reveal hp-reveal-delay-${(i % 3) + 1} block group`}
                >
                  <div className="hp-story-figure" style={{ ['--hp-motif-accent' as string]: accent }}>
                    {s.cover_image ? (
                      <img
                        src={s.cover_image}
                        alt=""
                        className="hp-story-cover"
                        loading="lazy"
                        decoding="async"
                      />
                    ) : (
                      <StoryMotif variant={variant} />
                    )}
                  </div>
                  <div className="p-6">
                    {s.category ? (
                      <span className="text-overline font-mono tracking-widest" style={{ color: 'var(--color-primary)' }}>{s.category}</span>
                    ) : null}
                    <h3 className="text-h5 font-semibold mt-2 mb-2 group-hover:text-[var(--color-primary-text)] transition-colors" style={{ color: 'var(--text-primary)' }}>{s.title}</h3>
                    <p className="text-body-sm leading-[1.7]" style={{ color: 'var(--text-secondary)' }}>{s.summary}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        ) : (
          // 未取到真实精选案例（接口未上线 / 失败 / 0 条）→ 中性空状态，绝不渲染编造卡片
          <div className="hp-empty-state" role="status">
            <BookOpen size={28} aria-hidden="true" style={{ color: 'var(--text-muted, var(--text-secondary))' }} />
            <p className="text-body-sm mt-3" style={{ color: 'var(--text-secondary)' }}>
              {t('pages.home.stories.empty')}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

// ── 合作 CTA + 合作意向表单（真实 POST，绝不编造提交结果） ────────
type InquiryType = 'research' | 'partnership' | 'data' | 'other';
type ErrorKind = 'rateLimited' | 'duplicate' | 'generic' | null;

interface InquiryFormValues {
  name: string;
  email: string;
  organization: string;
  phone: string;
  inquiryType: InquiryType;
  message: string;
  consent: boolean;
}

const INQUIRY_TYPES: InquiryType[] = ['research', 'partnership', 'data', 'other'];
const INQUIRY_ENDPOINT = '/api/v1/collaboration/inquiries';
const INQUIRY_TIMEOUT_MS = 8000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** 客户端校验：返回 { 字段: i18n 错误 key }；空对象表示通过。 */
function validateInquiry(v: InquiryFormValues): Record<string, string> {
  const errs: Record<string, string> = {};
  if (!v.name.trim()) errs.name = 'pages.home.collaborate.form.validation.nameRequired';
  if (!v.email.trim()) errs.email = 'pages.home.collaborate.form.validation.emailRequired';
  else if (!EMAIL_RE.test(v.email.trim())) errs.email = 'pages.home.collaborate.form.validation.emailInvalid';
  if (!v.message.trim()) errs.message = 'pages.home.collaborate.form.validation.messageRequired';
  if (!v.consent) errs.consent = 'pages.home.collaborate.form.validation.consentRequired';
  return errs;
}

function CollaborateForm() {
  const { t } = useTranslation();
  const [values, setValues] = useState<InquiryFormValues>({
    name: '', email: '', organization: '', phone: '',
    inquiryType: 'research', message: '', consent: false,
  });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [success, setSuccess] = useState(false);
  const [errorKind, setErrorKind] = useState<ErrorKind>(null);
  const [retryAfter, setRetryAfter] = useState<number | null>(null);

  function setField<K extends keyof InquiryFormValues>(key: K, val: InquiryFormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: val }));
    // 用户开始修改该字段即清除其错误提示
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key as string];
      return next;
    });
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const errs = validateInquiry(values);
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setPending(true);
    setErrorKind(null);
    setRetryAfter(null);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), INQUIRY_TIMEOUT_MS);
    try {
      const res = await fetch(INQUIRY_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          name: values.name.trim(),
          email: values.email.trim(),
          organization: values.organization.trim() || undefined,
          phone: values.phone.trim() || undefined,
          inquiryType: values.inquiryType,
          message: values.message.trim(),
          consent: values.consent,
        }),
        signal: controller.signal,
      });
      if (res.status === 201) {
        setSuccess(true);
        return;
      }
      if (res.status === 429) {
        setErrorKind('rateLimited');
        const ra = res.headers.get('Retry-After');
        const secs = ra != null ? Number(ra) : NaN;
        if (Number.isFinite(secs)) setRetryAfter(secs);
        return;
      }
      if (res.status === 409) {
        setErrorKind('duplicate');
        return;
      }
      // 422 校验失败 / 400 / 5xx / 其它 → 通用失败（不臆测具体字段）
      setErrorKind('generic');
    } catch {
      // 网络错误 / 超时 / 端点未上线(404 会被上面的 !ok 分支? 实际 fetch 对 404 不抛，
      // 404 走上方 generic)。此处只兜真正的网络/超时异常。
      setErrorKind('generic');
    } finally {
      window.clearTimeout(timeoutId);
      setPending(false);
    }
  }

  if (success) {
    return (
      <div
        className="mt-8 max-w-2xl mx-auto rounded-[var(--radius-Apple-md)] bg-white p-[var(--space-apple-lg)] text-center"
        role="status"
      >
        <CheckCircle2 size={32} aria-hidden="true" style={{ color: 'var(--color-success)' }} />
        <p className="text-body-lg font-medium mt-3" style={{ color: 'var(--text-primary)' }}>
          {t('pages.home.collaborate.form.success')}
        </p>
      </div>
    );
  }

  const inputStyle = (hasError: boolean) => ({
    borderColor: hasError ? 'var(--color-error)' : 'var(--border-color)',
    color: 'var(--text-primary)',
  });
  const errText = (key?: string) =>
    key ? (
      <p className="text-xs mt-1" style={{ color: 'var(--color-error-text)' }}>{t(key)}</p>
    ) : null;

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="mt-8 max-w-2xl mx-auto text-left rounded-[var(--radius-Apple-md)] bg-white p-[var(--space-apple-lg)]"
    >
      {/* 合规中性说明：研究/产业合作对接，非医疗咨询渠道 */}
      <p className="text-body-sm leading-[1.6] mb-5" style={{ color: 'var(--text-secondary)' }}>
        {t('pages.home.collaborate.form.note')}
      </p>

      <div className="grid md:grid-cols-2 gap-4">
        <div>
          <label htmlFor="hp-inq-name" className="block text-body-sm font-medium mb-1.5" style={{ color: 'var(--text-primary)' }}>
            {t('pages.home.collaborate.form.nameLabel')} *
          </label>
          <input
            id="hp-inq-name" name="name" type="text" autoComplete="name"
            value={values.name} onChange={(e) => setField('name', e.target.value)}
            placeholder={t('pages.home.collaborate.form.namePlaceholder')}
            className="w-full min-h-[44px] px-3 rounded-[var(--radius-Apple-sm)] border bg-white text-body focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/30"
            style={inputStyle(!!fieldErrors.name)}
            aria-invalid={!!fieldErrors.name}
          />
          {errText(fieldErrors.name)}
        </div>
        <div>
          <label htmlFor="hp-inq-email" className="block text-body-sm font-medium mb-1.5" style={{ color: 'var(--text-primary)' }}>
            {t('pages.home.collaborate.form.emailLabel')} *
          </label>
          <input
            id="hp-inq-email" name="email" type="email" autoComplete="email"
            value={values.email} onChange={(e) => setField('email', e.target.value)}
            placeholder={t('pages.home.collaborate.form.emailPlaceholder')}
            className="w-full min-h-[44px] px-3 rounded-[var(--radius-Apple-sm)] border bg-white text-body focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/30"
            style={inputStyle(!!fieldErrors.email)}
            aria-invalid={!!fieldErrors.email}
          />
          {errText(fieldErrors.email)}
        </div>
        <div>
          <label htmlFor="hp-inq-org" className="block text-body-sm font-medium mb-1.5" style={{ color: 'var(--text-primary)' }}>
            {t('pages.home.collaborate.form.orgLabel')}
          </label>
          <input
            id="hp-inq-org" name="organization" type="text" autoComplete="organization"
            value={values.organization} onChange={(e) => setField('organization', e.target.value)}
            placeholder={t('pages.home.collaborate.form.orgPlaceholder')}
            className="w-full min-h-[44px] px-3 rounded-[var(--radius-Apple-sm)] border bg-white text-body focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/30"
            style={inputStyle(false)}
          />
        </div>
        <div>
          <label htmlFor="hp-inq-phone" className="block text-body-sm font-medium mb-1.5" style={{ color: 'var(--text-primary)' }}>
            {t('pages.home.collaborate.form.phoneLabel')}
          </label>
          <input
            id="hp-inq-phone" name="phone" type="tel" autoComplete="tel"
            value={values.phone} onChange={(e) => setField('phone', e.target.value)}
            placeholder={t('pages.home.collaborate.form.phonePlaceholder')}
            className="w-full min-h-[44px] px-3 rounded-[var(--radius-Apple-sm)] border bg-white text-body focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/30"
            style={inputStyle(false)}
          />
        </div>
      </div>

      <div className="mt-4">
        <label htmlFor="hp-inq-type" className="block text-body-sm font-medium mb-1.5" style={{ color: 'var(--text-primary)' }}>
          {t('pages.home.collaborate.form.inquiryTypeLabel')}
        </label>
        <select
          id="hp-inq-type" name="inquiryType"
          value={values.inquiryType} onChange={(e) => setField('inquiryType', e.target.value as InquiryType)}
          className="w-full min-h-[44px] px-3 rounded-[var(--radius-Apple-sm)] border bg-white text-body focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/30"
          style={inputStyle(false)}
        >
          {INQUIRY_TYPES.map((opt) => (
            <option key={opt} value={opt}>
              {t(`pages.home.collaborate.form.inquiryTypeOptions.${opt}`)}
            </option>
          ))}
        </select>
      </div>

      <div className="mt-4">
        <label htmlFor="hp-inq-message" className="block text-body-sm font-medium mb-1.5" style={{ color: 'var(--text-primary)' }}>
          {t('pages.home.collaborate.form.messageLabel')} *
        </label>
        <textarea
          id="hp-inq-message" name="message" rows={5} maxLength={4000}
          value={values.message} onChange={(e) => setField('message', e.target.value)}
          placeholder={t('pages.home.collaborate.form.messagePlaceholder')}
          className="w-full px-3 py-2 rounded-[var(--radius-Apple-sm)] border bg-white text-body leading-[1.6] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/30"
          style={inputStyle(!!fieldErrors.message)}
          aria-invalid={!!fieldErrors.message}
        />
        {errText(fieldErrors.message)}
      </div>

      <div className="mt-4">
        <label htmlFor="hp-inq-consent" className="flex items-start gap-2.5 cursor-pointer">
          <input
            id="hp-inq-consent" name="consent" type="checkbox"
            checked={values.consent} onChange={(e) => setField('consent', e.target.checked)}
            className="mt-1 h-4 w-4 rounded border"
            style={{ accentColor: 'var(--color-primary)' }}
            aria-invalid={!!fieldErrors.consent}
          />
          <span className="text-body-sm leading-[1.6]" style={{ color: 'var(--text-primary)' }}>
            {t('pages.home.collaborate.form.consent')} *
          </span>
        </label>
        {errText(fieldErrors.consent)}
      </div>

      {errorKind && (
        <div
          className="mt-4 rounded-[var(--radius-Apple-sm)] px-4 py-3 text-body-sm flex items-start gap-2"
          style={{ background: 'var(--color-error-bg)', color: 'var(--color-error-text)' }}
          role="alert"
        >
          <AlertCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          <div>
            <p>{t(`pages.home.collaborate.form.error${errorKind.charAt(0).toUpperCase()}${errorKind.slice(1)}`)}</p>
            {errorKind === 'rateLimited' && retryAfter != null && (
              <p className="text-xs mt-1">
                {t('pages.home.collaborate.form.errorRateLimitedRetry', { seconds: retryAfter })}
              </p>
            )}
          </div>
        </div>
      )}

      <button
        type="submit"
        disabled={pending}
        className="mt-6 inline-flex items-center justify-center gap-2 w-full md:w-auto min-h-[44px] px-8 rounded-[var(--radius-Apple-sm)] font-semibold text-body text-white transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
        style={{ background: 'var(--color-primary-surface)' }}
      >
        {pending ? (
          <>
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
            {t('pages.home.collaborate.form.submitting')}
          </>
        ) : (
          t('pages.home.collaborate.form.submit')
        )}
      </button>
    </form>
  );
}

function Collaborate() {
  const { t } = useTranslation();
  return (
    <section className="hp-section" aria-labelledby="hp-cta-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div
          className="rounded-[var(--radius-Apple-sm)] p-[var(--space-apple-lg)] md:p-[var(--space-apple-xl)]"
          style={{ background: 'var(--color-primary-surface)' }}
        >
          <div className="text-center max-w-2xl mx-auto">
            <h2 id="hp-cta-title" className="text-h2 font-semibold text-white mb-4">
              {t('pages.home.collaborate.title')}
            </h2>
            <p className="text-body-lg leading-[1.75] text-white/90">
              {t('pages.home.collaborate.paragraph')}
            </p>
          </div>

          <CollaborateForm />

          <div className="flex flex-wrap items-center justify-center gap-3 mt-8">
            <a
              href="mailto:contact@rmfood.cn"
              className="inline-flex items-center gap-2 border border-white/60 text-white min-h-[44px] px-6 rounded-[var(--radius-Apple-sm)] font-semibold text-body hover:bg-white/10 transition-colors"
            >
              <Mail size={16} /> {t('pages.home.collaborate.form.secondaryEmail')} contact@rmfood.cn
            </a>
            <Link
              to="/login"
              className="inline-flex items-center gap-2 bg-white min-h-[44px] px-6 rounded-[var(--radius-Apple-sm)] font-semibold text-body"
              style={{ color: 'var(--color-primary-surface)' }}
            >
              {t('pages.home.collaborate.enterPlatform')} <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

// ── 页脚（首页专用，链接指向本页锚点 + 站内页） ───────────────────
function HomeFooter() {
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

// ── 页面编排 ────────────────────────────────────────────────────
export default function HomePage() {
  const { t } = useTranslation();
  const mainRef = useReveal<HTMLElement>();
  return (
    <div className="min-h-screen" style={{ background: 'var(--bg-canvas)', color: 'var(--text-primary)' }}>
      <HomeSEO />
      <a
        href="#hp-main"
        className="hp-skip-link"
        style={{ position: 'absolute', left: '-9999px', top: 0, zIndex: 100 }}
      >
        {t('pages.home.skipLink')}
      </a>
      <HomeNav />
      <main id="hp-main" ref={mainRef} tabIndex={-1}>
        <Hero />
        <About />
        <Pillars />
        <Innovation />
        <DataAssets />
        <Stories />
        <Collaborate />
      </main>
      <HomeFooter />
    </div>
  );
}
