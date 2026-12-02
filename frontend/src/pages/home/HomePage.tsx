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
 * 路由：公开访问（未登录访客的根入口）；已登录用户由 App.tsx 重定向到 /dashboard。
 */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Beaker, Database, Calculator, GitBranch, FileText, FlaskConical, Shield,
  TestTubes, FileCheck, ArrowRight, Menu, X, Dna, Network, Globe, Scale,
  ShieldCheck, Mail, Microscope, BookOpen,
} from 'lucide-react';
import HomeSEO from './HomeSEO';
import { BRAND_CONFIG } from '@/config';
import './HomePage.css';

// ── reveal-on-scroll hook ──────────────────────────────────────
function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const els = Array.from(el.querySelectorAll<HTMLElement>('.hp-reveal'));
    if (!('IntersectionObserver' in window)) {
      els.forEach((e) => e.classList.add('hp-visible'));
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
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);
  return ref;
}

// ── 导航 ───────────────────────────────────────────────────────
const NAV_LINKS = [
  { label: '关于平台', href: '#about' },
  { label: '平台能力', href: '#platform' },
  { label: '研发创新', href: '#innovation' },
  { label: '数据资源', href: '#data' },
  { label: '精选', href: '#stories' },
];

function HomeNav() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 60);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <nav
      className={`hp-nav ${scrolled ? 'hp-nav-scrolled' : ''}`}
      style={{ color: 'var(--text-primary)' }}
      aria-label="主导航"
    >
      <div className="max-w-6xl mx-auto px-6 lg:px-8 h-full flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2.5 min-h-[44px]" aria-label="莱茵分子 — 返回首页">
          <div
            className="shrink-0 rounded-[var(--radius-Apple-sm)] flex items-center justify-center"
            style={{ width: 36, height: 36, background: 'var(--color-primary-surface)' }}
          >
            <Beaker size={20} color="white" strokeWidth={2.2} />
          </div>
          <span className="font-bold text-[16px] tracking-tight leading-none">莱茵分子</span>
        </Link>

        <div className="hidden md:flex items-center gap-1">
          {NAV_LINKS.map((l) => (
            <a key={l.href} href={l.href} className="hp-nav-link">{l.label}</a>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <Link to="/landing" className="hidden sm:inline-flex hp-nav-link">宣传页</Link>
          <Link to="/login" className="hp-cta-primary">
            进入平台 <ArrowRight size={16} />
          </Link>
          <button
            type="button"
            className="md:hidden w-11 h-11 flex items-center justify-center rounded-[var(--radius-Apple-sm)]"
            aria-expanded={open}
            aria-label={open ? '关闭菜单' : '打开菜单'}
            onClick={() => setOpen(!open)}
          >
            {open ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
          </button>
        </div>
      </div>

      {open && (
        <div
          className="md:hidden"
          style={{ background: 'var(--bg-canvas)', borderTop: '1px solid var(--border-color, #e2e8f0)' }}
        >
          <div className="px-6 py-4 space-y-1">
            {NAV_LINKS.map((l) => (
              <a
                key={l.href}
                href={l.href}
                onClick={() => setOpen(false)}
                className="block text-[16px] font-medium py-3 min-h-[44px] flex items-center"
                style={{ color: 'var(--text-primary)' }}
              >
                {l.label}
              </a>
            ))}
            <div className="pt-2 mt-2 border-t" style={{ borderColor: 'var(--border-color, #e2e8f0)' }}>
              <Link to="/login" className="hp-cta-primary w-full justify-center">
                进入平台 <ArrowRight size={16} />
              </Link>
            </div>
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

function Hero() {
  return (
    <section className="hp-section pt-[calc(96px+64px)]" aria-labelledby="hp-hero-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8 grid lg:grid-cols-2 gap-12 items-center">
        <div>
          <span className="hp-eyebrow">莱茵分子 · RMFOOD 配方设计平台</span>
          <h1 id="hp-hero-title" className="hp-hero-title">
            以分子之精准<br />
            <span className="hp-accent">承本草之智慧</span>
          </h1>
          <p className="hp-hero-sub mt-6">
            融合传统本草智慧与现代分子科学，以 AI 驱动可量化、可循证的药食同源配方研发——
            服务配方研发机构、功能性食品企业与科研团队。
          </p>
          <div className="flex flex-wrap items-center gap-3 mt-8">
            <Link to="/login" className="hp-cta-primary">进入平台 <ArrowRight size={16} /></Link>
            <a href="#innovation" className="hp-cta-outline">了解研发体系</a>
          </div>
        </div>
        <div className="hidden lg:block"><MoleculeVisual /></div>
      </div>
    </section>
  );
}

// ── 关于 ───────────────────────────────────────────────────────
function About() {
  return (
    <section id="about" className="hp-section hp-section-alt" aria-labelledby="hp-about-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div className="max-w-3xl">
          <span className="hp-eyebrow">关于莱茵分子</span>
          <h2 id="hp-about-title" className="hp-h2">药食同源功能性食品配方研发平台</h2>
          <p className="hp-lead">
            RMFOOD 面向配方研发机构、功能性食品企业与科研团队，将传统食疗配伍经验转化为可计算、
            可验证的数字化研发流程。平台整合中药材、活性肽、知识图谱与食品安全国家标准等多源数据资产，
            结合多目标优化算法，为从配方设计到合规出具的全链路研发提供数据与算法支撑，
            助力研发决策更科学、更高效。
          </p>
          <div className="mt-6 flex flex-wrap gap-x-8 gap-y-2 text-[14px]" style={{ color: 'var(--text-secondary)' }}>
            <span className="inline-flex items-center gap-2"><Microscope size={16} className="text-[var(--color-primary)]" /> 循证研发</span>
            <span className="inline-flex items-center gap-2"><Calculator size={16} className="text-[var(--color-primary)]" /> 可量化配比</span>
            <span className="inline-flex items-center gap-2"><ShieldCheck size={16} className="text-[var(--color-primary)]" /> 合规可溯</span>
          </div>
        </div>
      </div>
    </section>
  );
}

// ── 平台能力支柱 ────────────────────────────────────────────────
const PILLARS = [
  { icon: Database, title: '多源知识融合', desc: '整合中药材、活性肽、知识图谱与国标法规等多源数据资产，夯实研发基础。' },
  { icon: Calculator, title: '精准成分核算', desc: '营养成分与活性成分理论计算，氮折算系数精确计量，输出可量化配比。' },
  { icon: GitBranch, title: '多目标优化算法', desc: '7 种算法引擎 + 5 种协同机制，平衡功效、安全、成本与适口性。' },
  { icon: FileText, title: '循证研发报告', desc: '君臣佐使方解 + 现代机理阐释 + 适配禁忌，产出可解释的研发报告。' },
];

function Pillars() {
  return (
    <section id="platform" className="hp-section" aria-labelledby="hp-platform-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div className="max-w-2xl mb-10">
          <span className="hp-eyebrow">平台能力</span>
          <h2 id="hp-platform-title" className="hp-h2">四大能力支柱，支撑全链路研发</h2>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {PILLARS.map((p, i) => {
            const Icon = p.icon;
            return (
              <div key={p.title} className={`hp-card p-6 hp-reveal hp-reveal-delay-${(i % 4) + 1}`}>
                <div className="hp-icon-box mb-4"><Icon size={24} /></div>
                <h3 className="text-[18px] font-semibold mb-2" style={{ color: 'var(--text-primary)' }}>{p.title}</h3>
                <p className="text-[15px] leading-[1.7]" style={{ color: 'var(--text-secondary)' }}>{p.desc}</p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

// ── 研发创新 ────────────────────────────────────────────────────
const PIPELINE = [
  { icon: FlaskConical, label: '配方设计' },
  { icon: Shield, label: '安全合规' },
  { icon: TestTubes, label: '实验验证' },
  { icon: FileCheck, label: 'COA 出具' },
  { icon: FileText, label: '学术报告' },
];

function Innovation() {
  return (
    <section id="innovation" className="hp-section" style={{ background: 'var(--color-primary-50, #ecfdf5)' }} aria-labelledby="hp-inno-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div className="max-w-2xl mb-10">
          <span className="hp-eyebrow">研发创新</span>
          <h2 id="hp-inno-title" className="hp-h2">类药物研发路径，驱动配方创新</h2>
          <p className="hp-lead">
            RMFOOD 集成 7 种优化算法引擎与 5 种协同作用机制，通过统一调度器智能匹配最优求解策略，
            将传统「君臣佐使」配伍思想与现代网络药理学预测相结合，输出可解释、可迭代的配方方案。
          </p>
        </div>

        {/* 5 步流程 */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-4 mb-10 hp-reveal">
          {PIPELINE.map((s, i) => {
            const Icon = s.icon;
            return (
              <div key={s.label} className="flex items-center gap-3">
                <div className="hp-step-node">
                  <span className="hp-step-dot">{i + 1}</span>
                  <span className="inline-flex items-center gap-1.5">
                    <Icon size={16} className="text-[var(--color-primary)]" /> {s.label}
                  </span>
                </div>
                {i < PIPELINE.length - 1 && <ArrowRight size={16} className="hp-step-arrow hidden sm:block" />}
              </div>
            );
          })}
        </div>

        {/* 算法引擎 */}
        <div className="hp-card p-6">
          <div className="flex items-center gap-2 mb-3">
            <GitBranch size={18} className="text-[var(--color-primary)]" />
            <h3 className="text-[16px] font-semibold" style={{ color: 'var(--text-primary)' }}>7 种优化算法引擎</h3>
          </div>
          <div className="flex flex-wrap gap-2">
            {['遗传算法 GA', 'NSGA-III 高维多目标', '贝叶斯优化', 'MOEAD+CMA-ES', '神经网络架构搜索', '混合 MILP', '统一调度器 + Bandit'].map((a) => (
              <span
                key={a}
                className="text-[13px] px-3 py-1.5 rounded-full"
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
const DATA_ASSETS = [
  { icon: BookOpen, value: '612', unit: '味', label: 'TCMSP 中药材', desc: '13,728 化学成分 · 3,339 靶点' },
  { icon: Dna, value: '11,660', unit: '条', label: 'DFBP 活性肽记录', desc: '食源性活性肽，集成 PepINVENT' },
  { icon: Network, value: '14.7K', unit: '节点', label: 'Neo4j 知识图谱', desc: '约 24 万关联边' },
  { icon: ShieldCheck, value: '106', unit: '种', label: '药食同源法定条目', desc: '卫健委药食同源目录' },
  { icon: Scale, value: '1,724', unit: '项', label: '食品安全国家标准', desc: 'GB 2760 / 14880 / 28050 等' },
  { icon: Globe, value: '3', unit: '源', label: '国际法规（对接中）', desc: 'FDA GRAS · EFSA · JFSA' },
];

function DataAssets() {
  return (
    <section id="data" className="hp-section" aria-labelledby="hp-data-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div className="max-w-2xl mb-10">
          <span className="hp-eyebrow">数据资产</span>
          <h2 id="hp-data-title" className="hp-h2">可量化的权威数据底座</h2>
          <p className="hp-lead">多源异构数据统一治理，为配方设计、机理阐释与合规审查提供可追溯的数据支撑。</p>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {DATA_ASSETS.map((d, i) => {
            const Icon = d.icon;
            return (
              <div key={d.label} className={`hp-card p-6 hp-reveal hp-reveal-delay-${(i % 3) + 1}`}>
                <div className="flex items-start justify-between">
                  <div>
                    <div className="hp-kpi-value">
                      {d.value}<span className="text-[15px] font-medium ml-1" style={{ color: 'var(--text-secondary)' }}>{d.unit}</span>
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

// ── 精选故事 ────────────────────────────────────────────────────
const STORIES = [
  { icon: Dna, tag: '原料研究', title: '食源性活性肽原料目录', desc: '基于 11,660 条 DFBP 记录，系统梳理活性肽序列与生物活性，为功能原料筛选提供数据支撑。' },
  { icon: ShieldCheck, tag: '合规检测', title: '配伍禁忌合规检测', desc: '依据 106 条法定配伍禁忌自动检测，结合过敏原标注与合规预判，前置规避配方风险。' },
  { icon: Network, tag: '知识图谱', title: '药材–成分–靶点知识图谱', desc: '以 Neo4j 图谱可视化呈现约 14.7K 实体与 24 万关联边，让配伍机理可探索、可追溯。' },
];

function Stories() {
  return (
    <section id="stories" className="hp-section hp-section-alt" aria-labelledby="hp-stories-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div className="max-w-2xl mb-10">
          <span className="hp-eyebrow">精选</span>
          <h2 id="hp-stories-title" className="hp-h2">探索平台核心能力</h2>
        </div>
        <div className="grid md:grid-cols-3 gap-6">
          {STORIES.map((s, i) => {
            const Icon = s.icon;
            return (
              <div key={s.title} className={`hp-card overflow-hidden hp-reveal hp-reveal-delay-${i + 1}`}>
                <div className="hp-story-figure">
                  <Icon size={48} className="text-[var(--color-primary)] opacity-40" strokeWidth={1.4} />
                </div>
                <div className="p-6">
                  <span className="text-[12px] font-mono uppercase tracking-widest" style={{ color: 'var(--color-primary)' }}>{s.tag}</span>
                  <h3 className="text-[17px] font-semibold mt-2 mb-2" style={{ color: 'var(--text-primary)' }}>{s.title}</h3>
                  <p className="text-[14px] leading-[1.7]" style={{ color: 'var(--text-secondary)' }}>{s.desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

// ── 合作 CTA ────────────────────────────────────────────────────
function Collaborate() {
  return (
    <section className="hp-section" aria-labelledby="hp-cta-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div
          className="rounded-[12px] p-10 md:p-14 text-center"
          style={{ background: 'var(--color-primary-surface)' }}
        >
          <h2 id="hp-cta-title" className="text-[clamp(1.5rem,3vw,2rem)] font-semibold text-white mb-4">
            携手推进药食同源配方研发
          </h2>
          <p className="text-[16px] leading-[1.75] text-white/90 max-w-2xl mx-auto">
            我们诚邀配方研发机构、功能性食品企业与科研团队，基于 RMFOOD 平台的数据资产与算法能力
            开展联合研发与科研合作，共同推动功能性食品的科学化与标准化。
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 mt-8">
            <a
              href="mailto:contact@rmfood.cn"
              className="inline-flex items-center gap-2 bg-white min-h-[44px] px-6 rounded-[var(--radius-Apple-sm)] font-semibold text-[15px]"
              style={{ color: 'var(--color-primary-surface)' }}
            >
              <Mail size={16} /> contact@rmfood.cn
            </a>
            <Link
              to="/login"
              className="inline-flex items-center gap-2 border border-white/60 text-white min-h-[44px] px-6 rounded-[var(--radius-Apple-sm)] font-semibold text-[15px] hover:bg-white/10 transition-colors"
            >
              进入平台 <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

// ── 页脚（首页专用，链接指向本页锚点 + 站内页） ───────────────────
function HomeFooter() {
  const year = new Date().getFullYear();
  const cols = [
    {
      title: '平台',
      links: [
        { label: '平台能力', href: '#platform' },
        { label: '研发创新', href: '#innovation' },
        { label: '数据资源', href: '#data' },
        { label: '宣传页', href: '/landing' },
      ],
    },
    {
      title: '资源',
      links: [
        { label: '使用文档', href: '/docs' },
        { label: 'API 参考', href: '/api-docs' },
        { label: '常见问题', href: '/faqs' },
      ],
    },
    {
      title: '公司',
      links: [
        { label: '关于莱茵分子', href: '/about' },
        { label: '加入我们', href: '/careers' },
        { label: '隐私政策', href: '/privacy' },
        { label: '服务条款', href: '/terms' },
      ],
    },
  ];
  return (
    <footer aria-label="页脚" style={{ background: 'var(--bg-surface-container, #f8fafc)', borderTop: '1px solid var(--border-color, #e2e8f0)' }}>
      <div className="max-w-6xl mx-auto px-6 lg:px-8 py-12">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
          <div className="col-span-2 md:col-span-1">
            <div className="flex items-center gap-2 mb-3">
              <div className="w-7 h-7 rounded-[var(--radius-Apple-sm)] flex items-center justify-center" style={{ background: 'var(--color-primary-surface)' }}>
                <Beaker size={13} color="white" strokeWidth={2.2} />
              </div>
              <span className="font-bold text-sm" style={{ color: 'var(--text-primary)' }}>莱茵分子</span>
            </div>
            <p className="text-[14px] leading-[1.7]" style={{ color: 'var(--text-secondary)' }}>
              {BRAND_CONFIG.slogan}
            </p>
          </div>
          {cols.map((col) => (
            <div key={col.title}>
              <h2 className="text-[13px] font-semibold uppercase tracking-wider mb-3" style={{ color: 'var(--text-primary)' }}>{col.title}</h2>
              <ul className="space-y-2">
                {col.links.map((l) => (
                  <li key={l.label}>
                    {l.href.startsWith('#') ? (
                      <a href={l.href} className="text-[14px] hover:text-[var(--color-primary)] transition-colors" style={{ color: 'var(--text-secondary)' }}>{l.label}</a>
                    ) : (
                      <Link to={l.href} className="text-[14px] hover:text-[var(--color-primary)] transition-colors" style={{ color: 'var(--text-secondary)' }}>{l.label}</Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div>
            <h2 className="text-[13px] font-semibold uppercase tracking-wider mb-3" style={{ color: 'var(--text-primary)' }}>联系</h2>
            <ul className="space-y-2 text-[14px]" style={{ color: 'var(--text-secondary)' }}>
              <li className="flex items-center gap-2"><Mail size={14} className="opacity-60" /> contact@rmfood.cn</li>
              <li>厦门市思明区</li>
            </ul>
          </div>
        </div>
      </div>
      <div className="border-t py-5" style={{ borderColor: 'var(--border-color, #e2e8f0)' }}>
        <div className="max-w-6xl mx-auto px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
          <p>&copy; {year} {BRAND_CONFIG.copyright.replace(/^©\s*\d+\s*/, '')}</p>
          <p>本平台为配方辅助研发工具，相关内容仅供科研与研发参考，不替代专业医疗建议。</p>
        </div>
      </div>
    </footer>
  );
}

// ── 页面编排 ────────────────────────────────────────────────────
export default function HomePage() {
  const mainRef = useReveal<HTMLElement>();
  return (
    <div className="min-h-screen" style={{ background: 'var(--bg-canvas)', color: 'var(--text-primary)' }}>
      <HomeSEO />
      <a
        href="#hp-main"
        className="hp-skip-link"
        style={{ position: 'absolute', left: '-9999px', top: 0, zIndex: 100 }}
      >
        跳到主要内容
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
