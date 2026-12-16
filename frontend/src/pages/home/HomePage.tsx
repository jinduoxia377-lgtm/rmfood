/**
 * HomePage — 莱茵分子 企业门户首页（精简为 Hero + 合作 CTA）
 *
 * 定位：可信科研机构官网的「前门」，独立于促销落地页（/landing）。
 * 结构纪律（本次拆分后）：
 *   - 共用外壳（HomeNav / HomeLanguageSwitcher）→ HomeChrome.tsx；统一页脚 → SiteFooter
 *   - 共用布局壳（skip-link + nav + main reveal + footer）→ SectionLayout.tsx
 *   - reveal-on-scroll hook → useReveal.ts
 *   - 各内容 section（About/Pillars/Innovation/DataAssets/Stories）→ sections/*.tsx
 *     （它们将由另一路编排为独立路由页；本精简首页仅保留 Hero + Collaborate）
 *
 * 设计纪律：
 *   - 前缀 hp-，不复用 lp-，避免与落地页冲突
 *   - 纯净白底、克制留白、排版驱动；实底强调色一律 --color-primary-surface
 *   - 不出现定价表/倒计时/强推销 CTA（那些属于促销落地页）
 *   - 全部数字来自已核验事实（dataSources.ts / algorithms.ts / pipeline.ts）
 *
 * i18n：全部可见文案经 react-i18next t('pages.home.*') 组装。
 * 路由：公开访问（未登录访客的根入口）；已登录用户由 App.tsx 重定向到 /dashboard。
 */
import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ArrowRight, Mail, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import HomeSEO from './HomeSEO';
import { useReveal } from './useReveal';
import { HomeNav } from './HomeChrome';
import SiteFooter from '@/components/layout/SiteFooter';
import './HomePage.css';
/* 九档字号阶梯提到首屏根入口的加载路径上：HomePage 在 App.tsx 里同步 import，
   必然加载，于是 / 与 /about-platform 拿到同一套 --fs-* / --lh-*（此前直链 /
   时这些令牌全是 UNDEFINED，首页才另起了一套 56/32/16/15/14/12）。 */
import '@/styles/tokens/type-scale.css';

/* ── 首页内容区块（每个区块自带独立 CSS，全部限定 #hp-main.hp-home）──────────
   此前首页只有 Hero + 5 张导航卡 + 合作表单，全页正文约 1,000 字；平台的
   真实内容资产（6 类数据源、4 大能力、5 环节链路、7 种算法）全被抽到子页，
   首页什么都不留。以下四个区块把可验证的内容拉回首页，子页仍保留细节与深链。
   数据口径：全部复用已有三语文案与后端实测值，不新增任何编造数字。 */
import { DataFoundationSection } from './sections/DataFoundationSection';
import { CapabilityPillarsSection } from './sections/CapabilityPillarsSection';
import { ResearchPipelineSection } from './sections/ResearchPipelineSection';
import { AlgorithmEnginesSection } from './sections/AlgorithmEnginesSection';
import { InterfaceSection } from './sections/InterfaceSection';
import './sections/data-foundation.css';
import './sections/capability-pillars.css';
import './sections/research-pipeline.css';
import './sections/algorithm-engines.css';
import './sections/interface.css';
/* 构图与垂直节奏必须**最后**加载：它要覆盖 sections/*.css 的栅格声明。 */
import './sections/layout-composition.css';
/* 产品图版：晚于构图层（它只作用于自己的 .hp-plate，特异性已足够，顺序作保险）。 */
import './sections/plate.css';
/* 图形语言（能力微图形 + 调度拓扑）：同样晚于构图层，它要覆盖 .hp-cp-index 的对齐声明。 */
import './graphics/home-graphics.css';

// ── Hero ───────────────────────────────────────────────────────
/* ── Hero 旗舰图形：实体—关联结构图 ──────────────────────────────
   三条编码互不重叠，且都不依赖文字（页面是三语的，SVG 里不能写死中文；
   含义由 <figcaption> 承担，那串文案本身已走 i18n）：
     栏位     = 实体类别：药材 / 成分 / 靶点（从左到右，图注已写明顺序）
     圆径     = 关联数（度）：r = 6 + 2·min(deg, 4)
     线型线色 = 关系类型：实线·绿 = 组成；虚线·紫 = 关联
   取色全走令牌（--color-primary / --color-accent / --bg-canvas），
   亮/暗由令牌翻转，SVG 内零写死色值；无渐变、无光晕、无粒子。
   这是「非实际数据」的诚实示意图，不是装饰动画。
   aria-hidden：文本替代由 figcaption 承担，避免同一句话被播报两遍。 */

type EntityKind = 'herb' | 'compound' | 'target';
type RelationKind = 'composition' | 'association';

interface GraphNode {
  id: string;
  kind: EntityKind;
  y: number;
}

interface GraphEdge {
  from: string;
  to: string;
  rel: RelationKind;
}

/* ── Hero 图版：以黄芪（Astragalus）为案例的三层结构 ──
   药材（1）→ 成分（4）→ 靶点（4）。
   成分与靶点均为《中国药典》及已发表网络药理学研究中的常见条目：
   黄芪甲苷（astragaloside IV）、毛蕊异黄酮（calycosin）、
   黄芪多糖（APS）、芒柄花素（formononetin）；
   靶点 NF-κB、PI3K/AKT、AMPK/mTOR、TGF-β/Smad。
   ⚠️ 本图是「示意」：只表示「药材含这些成分、成分与这些通路相关」的
   关系语法，不表示数量、强度或临床结论（图注已写明「非实际数据」）。 */
const COLUMN_X: Record<EntityKind, number> = { herb: 62, compound: 180, target: 298 };

const GRAPH_NODES: readonly GraphNode[] = [
  /* 药材层：黄芪（单节点，居中） */
  { id: 'H1', kind: 'herb', y: 140 },
  /* 成分层：4 个真实成分 */
  { id: 'C1', kind: 'compound', y: 72 },
  { id: 'C2', kind: 'compound', y: 116 },
  { id: 'C3', kind: 'compound', y: 160 },
  { id: 'C4', kind: 'compound', y: 204 },
  /* 靶点层：4 个真实通路 */
  { id: 'T1', kind: 'target', y: 72 },
  { id: 'T2', kind: 'target', y: 116 },
  { id: 'T3', kind: 'target', y: 160 },
  { id: 'T4', kind: 'target', y: 204 },
];

const GRAPH_EDGES: readonly GraphEdge[] = [
  /* 黄芪 → 4 个成分（组成关系） */
  { from: 'H1', to: 'C1', rel: 'composition' },
  { from: 'H1', to: 'C2', rel: 'composition' },
  { from: 'H1', to: 'C3', rel: 'composition' },
  { from: 'H1', to: 'C4', rel: 'composition' },
  /* 成分 → 靶点（关联关系） */
  { from: 'C1', to: 'T1', rel: 'association' }, // 黄芪甲苷 → NF-κB
  { from: 'C1', to: 'T2', rel: 'association' }, // 黄芪甲苷 → PI3K/AKT
  { from: 'C2', to: 'T2', rel: 'association' }, // 毛蕊异黄酮 → PI3K/AKT
  { from: 'C2', to: 'T4', rel: 'association' }, // 毛蕊异黄酮 → TGF-β/Smad
  { from: 'C3', to: 'T1', rel: 'association' }, // 黄芪多糖 → NF-κB
  { from: 'C3', to: 'T3', rel: 'association' }, // 黄芪多糖 → AMPK/mTOR
  { from: 'C4', to: 'T1', rel: 'association' }, // 芒柄花素 → NF-κB
  { from: 'C4', to: 'T3', rel: 'association' }, // 芒柄花素 → AMPK/mTOR
];

const NODE_BY_ID: Record<string, GraphNode> = Object.fromEntries(
  GRAPH_NODES.map((n): [string, GraphNode] => [n.id, n]),
);

const DEGREE: Record<string, number> = GRAPH_EDGES.reduce<Record<string, number>>(
  (acc, { from, to }) => {
    acc[from] = (acc[from] ?? 0) + 1;
    acc[to] = (acc[to] ?? 0) + 1;
    return acc;
  },
  {},
);

const radiusOf = (id: string): number => 6 + 2 * Math.min(DEGREE[id] ?? 1, 4);

/* 边线端点退到节点外缘的 1.5 单位处（留一点白边，不让线贴着环）。
   原先边从节点中心画到中心：节点 fill 盖在线上，虚线在节点内部被整段盖住，
   于是「实线=组成 / 虚线=关联」的编码在像素上读不出。 */
function trimEdge(
  ax: number, ay: number, bx: number, by: number, ra: number, rb: number,
): { x1: number; y1: number; x2: number; y2: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const pad = 1.5;
  return {
    x1: ax + ux * (ra + pad),
    y1: ay + uy * (ra + pad),
    x2: bx - ux * (rb + pad),
    y2: by - uy * (rb + pad),
  };
}

function MoleculeVisual() {
  const { t } = useTranslation();
  return (
    <div className="hp-hero-plate">
      {/* 栏名（HTML，随语言切换）：药材 / 成分 / 靶点。
          三栏中心 x = 62 / 180 / 298（viewBox 360），用百分比定位。
          SVG 内不放文字——SVG 里的字不会随语言切换，项目纪律要求全部走 HTML 层。 */}
      <div className="hp-hero-cols" aria-hidden="true">
        {(t('pages.home.hero.motifColumns', { returnObjects: true }) as unknown as string[]).map((c, i) => (
          <span key={i} className="hp-hero-colname">{c}</span>
        ))}
      </div>
      <div className="hp-hero-plate__body">
        <svg className="hp-hero-graph" viewBox="0 0 360 290" aria-hidden="true">
          {/* 结构细线：两条栏界（把「药材 / 成分 / 靶点」三栏分开）+ 一条基线。
              它们不承载数据，只把散点图变成一张「图版」——有栏、有基线、有图注。
              栏界刻意比基线更淡（见 CSS 的 opacity 分档），避免与数据线抢层级。 */}
          <line className="hp-graph-rule-vert" x1="121" y1="30" x2="121" y2="262" />
          <line className="hp-graph-rule-vert" x1="239" y1="30" x2="239" y2="262" />
          <line className="hp-graph-rule" x1="24" y1="262" x2="336" y2="262" />
          {/* 关系边：端点退到节点外缘（trimEdge），不再从中心画到中心 */}
          {GRAPH_EDGES.map(({ from, to, rel }) => {
            const a = NODE_BY_ID[from];
            const b = NODE_BY_ID[to];
            const g = trimEdge(
              COLUMN_X[a.kind], a.y,
              COLUMN_X[b.kind], b.y,
              radiusOf(from), radiusOf(to),
            );
            return (
              <line
                key={`${from}-${to}`}
                className={`hp-graph-edge hp-graph-edge--${rel}`}
                x1={g.x1}
                y1={g.y1}
                x2={g.x2}
                y2={g.y2}
              />
            );
          })}
          {/* 实体节点：环=药材、实心=成分、紫环=靶点；半径即关联数 */}
          {GRAPH_NODES.map((n) => (
            <circle
              key={n.id}
              className={`hp-graph-node hp-graph-node--${n.kind}`}
              cx={COLUMN_X[n.kind]}
              cy={n.y}
              r={radiusOf(n.id)}
            />
          ))}
        </svg>
        {/* 节点名称：黄芪 / 黄芪甲苷 / 毛蕊异黄酮 / 黄芪多糖 / 芒柄花素 /
            NF-κB / PI3K/AKT / AMPK/mTOR / TGF-β/Smad（HTML 文字，随语言切换）。
            三列列距仅 118px，左右放标签必然互相重叠（成分最宽 64、靶点最宽 70）。
            改为「节点下方居中」：节点间距 44，标签 13px 放 y+22 ~ y+35，不撞下一节点。 */}
        <div className="hp-hero-nodelabels" aria-hidden="true">
          {(t('pages.home.hero.motifNodes', { returnObjects: true }) as unknown as string[]).map(
            (name, i) => {
              const n = GRAPH_NODES[i];
              if (!n) return null;
              return (
                <span
                  key={n.id}
                  className={`hp-hero-nodelabel hp-hero-nodelabel--${n.kind}`}
                  style={{
                    left: `${(COLUMN_X[n.kind] / 360) * 100}%`,
                    top: `${((n.y + radiusOf(n.id) + 6) / 290) * 100}%`,
                  }}
                >
                  {name}
                </span>
              );
            },
          )}
        </div>
      </div>
      {/* 图例（HTML 文字 + 线样）：实线=组成，虚线=关联 */}
      <div className="hp-hero-legend" aria-hidden="true">
        <span className="hp-hero-legend__item">
          <svg width="28" height="10" viewBox="0 0 28 10" aria-hidden="true">
            <line className="hp-graph-edge hp-graph-edge--composition" x1="0" y1="5" x2="28" y2="5" />
          </svg>
          {t('pages.home.hero.motifLegend.0')}
        </span>
        <span className="hp-hero-legend__item">
          <svg width="28" height="10" viewBox="0 0 28 10" aria-hidden="true">
            <line className="hp-graph-edge hp-graph-edge--association" x1="0" y1="5" x2="28" y2="5" />
          </svg>
          {t('pages.home.hero.motifLegend.1')}
        </span>
      </div>
    </div>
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
    <section className="hp-section hp-hero" aria-labelledby="hp-hero-title">
      {/* 栅格 7/5 而非 50/50：H1 是 figure 档（--fs-figure，1440 下 96px），
          中文六字 = 576px。50/50 时左栏只有 520px，H1 必然断成 4 行 3+3，
          且断点落在「以分子 / 之精准」——把「分子之精准」这个短语从中间劈开，
          语义破碎。7/5 后左栏 606px（1024 下 532px，而该断点字号 83.2px×6=499px），
          两句宣言各占一行，母题 SVG 仍得 433px（其 max-w-md 为 448px，正常缩放）。 */}
      <div className="max-w-6xl mx-auto px-6 lg:px-8 grid lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] gap-12 lg:items-start">
        <div>
          <span className="hp-eyebrow">{t('pages.home.hero.eyebrow')}</span>
          <h1 id="hp-hero-title" className="hp-hero-title">
            {t('pages.home.hero.titleLine1')}<br />
            <span className="hp-accent">{t('pages.home.hero.titleLine2')}</span>
          </h1>
          <p className="hp-hero-sub mt-6">
            {t('pages.home.hero.subtitle')}
          </p>
          <div className="flex flex-wrap items-center gap-4 mt-8">
            <Link to="/login" className="hp-cta-primary">{t('pages.home.hero.ctaPrimary')} <ArrowRight size={16} /></Link>
            <Link to="/innovation" className="hp-cta-outline">{t('pages.home.hero.ctaSecondary')}</Link>
          </div>
          <HeroMotifBand />
        </div>
        {/* 图版化：原先是一张没有 caption 的裸 SVG——在编辑设计里，无 caption
            的图就是装饰。包成 <figure> + <figcaption> 后它才成为「图版」。
            图注放在视觉**上方**并与左栏 eyebrow 齐线：这样右栏是以一行标签
            起头的边注（marginalia），而不是一张飘在中间的插图。
            图注必须写明「非实际数据」：本图是抽象示意，节点/连线均为固定坐标，
            与图谱真实规模无关。 */}
        <figure className="hp-hero-figure hidden lg:block">
          {/* 右栏门楣：01 大号等宽数字（96px，与 h1 同档）+ 图版名。
              它填补了右栏顶部的空白：原先图注贴顶后，右栏下方是 240px 的空场，
              首屏重心整个偏到了左边。现在右栏有了「页眉」→ 图注 → 图，
              左文右数构成版面里唯一的对角动线。 */}
          <div className="hp-hero-folio" aria-hidden="true">
            <span className="hp-hero-folio__num">01</span>
            <span className="hp-hero-folio__label">
              {t('pages.home.hero.motifCaption')}
            </span>
          </div>
          <MoleculeVisual />
        </figure>
      </div>
    </section>
  );
}

// ── 平台导览：5 个独立页入口 ───────────────────────────────────
// 原先是 5 张大卡（596px），且 h2 是 sr-only —— 视觉上是一块「没有标题的卡片堆」，
// 而卡片主题里前 4 个刚刚已在 数据底座/能力支柱/研发链路/算法引擎 展示过。
// 改为一条紧凑链接行 + 可见标题：它本来只是「去更深一层」的出口，不该再占一屏。
const OVERVIEW_CARDS = [
  { to: '/about-platform', label: 'pages.home.nav.links.about' },
  { to: '/platform', label: 'pages.home.nav.links.platform' },
  { to: '/innovation', label: 'pages.home.nav.links.innovation' },
  { to: '/data', label: 'pages.home.nav.links.data' },
  { to: '/stories', label: 'pages.home.nav.links.stories' },
] as const;

function PlatformOverview() {
  const { t } = useTranslation();
  return (
    /* 地标命名：此处原本是 aria-label={t('pages.home.nav.ariaNav')}，与顶部 <nav>
       解析出同一个可访问名「主导航」，屏幕阅读器按地标跳转时看到两个同名 landmark
       无法区分（axe「landmark-unique」）。现用 pages.home.overview.title
       （平台入口 / Platform sections / Plattformbereiche），与顶部导航区分开。 */
    <section className="hp-section hp-overview" aria-labelledby="hp-overview-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div className="hp-overview-head">
          <h2 id="hp-overview-title" className="hp-overview-title">
            {t('pages.home.overview.title')}
          </h2>
        </div>
        <ul className="hp-overview-links">
          {OVERVIEW_CARDS.map(({ to, label }) => (
            <li key={to}>
              <Link to={to} className="hp-overview-link hp-reveal">
                {t(label)}
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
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
  const formRef = useRef<HTMLFormElement>(null);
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
    if (Object.keys(errs).length > 0) {
      /* 校验失败时若焦点原地不动，读屏用户听不到任何变化（错误文案只在控件获得焦点时才经
         aria-describedby 播报）。故聚焦首个无效控件，把「无效 + 具体原因」一次性送进朗读队列；
         纯焦点移动，不新增任何文案/i18n key。 */
      const firstInvalid = (['name', 'email', 'message', 'consent'] as const).find((f) => errs[f]);
      if (firstInvalid) {
        formRef.current?.querySelector<HTMLElement>(`#hp-inq-${firstInvalid}`)?.focus();
      }
      return;
    }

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
      // 与表单同一类缺陷：成功态原本也写死 bg-white，暗色下近白文字压白底不可见。
      <div
        className="mt-8 max-w-2xl mx-auto rounded-[var(--radius-Apple-md)] bg-[var(--bg-surface)] p-[var(--space-apple-lg)] text-center"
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
  const errText = (key: string | undefined, fieldId: string) =>
    key ? (
      /* 错误文案带稳定 id，供控件的 aria-describedby 引用：
         读屏用户聚焦控件时才能听到「为什么无效」（WCAG 3.3.1 错误可感知 / 4.1.3 状态消息）。
         注意：id 只在出错时渲染，aria-describedby 也只在出错时输出，避免悬空引用。 */
      <p id={`${fieldId}-error`} className="text-xs mt-1" style={{ color: 'var(--color-error-text)' }}>{t(key)}</p>
    ) : null;

  return (
    // ⚠️ 不能用 bg-white：它是写死的白色、没有暗色变体。暗色模式下表单底仍是
    // rgb(255,255,255)，而标签文字走 --text-primary 变成 rgb(241,245,249)（近白），
    // 实测对比度仅 1.10:1，标签肉眼完全不可见（WCAG 1.4.3 严重不达标）。
    // --bg-surface 亮色=#ffffff、暗色=#0f172a，随主题翻转。
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      noValidate
      className="mt-8 max-w-2xl mx-auto text-left rounded-[var(--radius-Apple-md)] bg-[var(--bg-surface)] p-[var(--space-apple-lg)]"
    >
      {/* 合规中性说明：研究/产业合作对接，非医疗咨询渠道 */}
      <p className="text-body-sm leading-[1.6] mb-5" style={{ color: 'var(--text-secondary)' }}>
        {t('pages.home.collaborate.form.note')}
      </p>

      {/* 输入框/下拉/文本域同理：原来也是写死 bg-white，而它们的文字色是 --text-primary，
          暗色下「近白文字 + 白底」，用户敲进去的内容完全看不见。统一换 --bg-surface
          （亮色=#ffffff，与改前零差异；暗色=#0f172a，文字对比度约 16:1）。 */}
      <div className="grid md:grid-cols-2 gap-4">
        <div>
          <label htmlFor="hp-inq-name" className="block text-body-sm font-medium mb-2" style={{ color: 'var(--text-primary)' }}>
            {t('pages.home.collaborate.form.nameLabel')} *
          </label>
          <input
            id="hp-inq-name" name="name" type="text" autoComplete="name"
            value={values.name} onChange={(e) => setField('name', e.target.value)}
            placeholder={t('pages.home.collaborate.form.namePlaceholder')}
            className="w-full min-h-[44px] px-3 rounded-[var(--radius-Apple-sm)] border bg-[var(--bg-surface)] text-body focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/30"
            style={inputStyle(!!fieldErrors.name)}
            aria-invalid={!!fieldErrors.name}
            aria-describedby={fieldErrors.name ? 'hp-inq-name-error' : undefined}
          />
          {errText(fieldErrors.name, 'hp-inq-name')}
        </div>
        <div>
          <label htmlFor="hp-inq-email" className="block text-body-sm font-medium mb-2" style={{ color: 'var(--text-primary)' }}>
            {t('pages.home.collaborate.form.emailLabel')} *
          </label>
          <input
            id="hp-inq-email" name="email" type="email" autoComplete="email"
            value={values.email} onChange={(e) => setField('email', e.target.value)}
            placeholder={t('pages.home.collaborate.form.emailPlaceholder')}
            className="w-full min-h-[44px] px-3 rounded-[var(--radius-Apple-sm)] border bg-[var(--bg-surface)] text-body focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/30"
            style={inputStyle(!!fieldErrors.email)}
            aria-invalid={!!fieldErrors.email}
            aria-describedby={fieldErrors.email ? 'hp-inq-email-error' : undefined}
          />
          {errText(fieldErrors.email, 'hp-inq-email')}
        </div>
        <div>
          <label htmlFor="hp-inq-org" className="block text-body-sm font-medium mb-2" style={{ color: 'var(--text-primary)' }}>
            {t('pages.home.collaborate.form.orgLabel')}
          </label>
          <input
            id="hp-inq-org" name="organization" type="text" autoComplete="organization"
            value={values.organization} onChange={(e) => setField('organization', e.target.value)}
            placeholder={t('pages.home.collaborate.form.orgPlaceholder')}
            className="w-full min-h-[44px] px-3 rounded-[var(--radius-Apple-sm)] border bg-[var(--bg-surface)] text-body focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/30"
            style={inputStyle(false)}
          />
        </div>
        <div>
          <label htmlFor="hp-inq-phone" className="block text-body-sm font-medium mb-2" style={{ color: 'var(--text-primary)' }}>
            {t('pages.home.collaborate.form.phoneLabel')}
          </label>
          <input
            id="hp-inq-phone" name="phone" type="tel" autoComplete="tel"
            value={values.phone} onChange={(e) => setField('phone', e.target.value)}
            placeholder={t('pages.home.collaborate.form.phonePlaceholder')}
            className="w-full min-h-[44px] px-3 rounded-[var(--radius-Apple-sm)] border bg-[var(--bg-surface)] text-body focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/30"
            style={inputStyle(false)}
          />
        </div>
      </div>

      <div className="mt-4">
        <label htmlFor="hp-inq-type" className="block text-body-sm font-medium mb-2" style={{ color: 'var(--text-primary)' }}>
          {t('pages.home.collaborate.form.inquiryTypeLabel')}
        </label>
        <select
          id="hp-inq-type" name="inquiryType"
          value={values.inquiryType} onChange={(e) => setField('inquiryType', e.target.value as InquiryType)}
          className="w-full min-h-[44px] px-3 rounded-[var(--radius-Apple-sm)] border bg-[var(--bg-surface)] text-body focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/30"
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
        <label htmlFor="hp-inq-message" className="block text-body-sm font-medium mb-2" style={{ color: 'var(--text-primary)' }}>
          {t('pages.home.collaborate.form.messageLabel')} *
        </label>
        <textarea
          id="hp-inq-message" name="message" rows={5} maxLength={4000}
          value={values.message} onChange={(e) => setField('message', e.target.value)}
          placeholder={t('pages.home.collaborate.form.messagePlaceholder')}
          className="w-full px-3 py-2 rounded-[var(--radius-Apple-sm)] border bg-[var(--bg-surface)] text-body leading-[1.6] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/30"
          style={inputStyle(!!fieldErrors.message)}
          aria-invalid={!!fieldErrors.message}
          aria-describedby={fieldErrors.message ? 'hp-inq-message-error' : undefined}
        />
        {errText(fieldErrors.message, 'hp-inq-message')}
      </div>

      <div className="mt-4">
        {/* WCAG 2.5.8（AA）：原 checkbox 仅 h-4 w-4 = 16×16px 的可点区，低于 24×24 下限，
            手机上很难点中。视觉尺寸保持不变（16px 方框是设计语言的一部分），
            只把 <label> 撑成 ≥44px 高的触控目标并把内容垂直居中：
            文字行高 1.6 × 14px ≈ 22px + 上下 py-3(12px×2) = 46px ≥ 44px。
            label 与 input 通过 htmlFor/id 关联，点击 label 任意位置都会切换勾选。 */}
        <label
          htmlFor="hp-inq-consent"
          className="flex items-center gap-2.5 py-3 cursor-pointer min-h-[44px]"
        >
          <input
            id="hp-inq-consent" name="consent" type="checkbox"
            checked={values.consent} onChange={(e) => setField('consent', e.target.checked)}
            className="h-4 w-4 shrink-0 rounded border"
            style={{ accentColor: 'var(--color-primary)' }}
            aria-invalid={!!fieldErrors.consent}
            aria-describedby={fieldErrors.consent ? 'hp-inq-consent-error' : undefined}
          />
          <span className="text-body-sm leading-[1.6]" style={{ color: 'var(--text-primary)' }}>
            {t('pages.home.collaborate.form.consent')} *
          </span>
        </label>
        {errText(fieldErrors.consent, 'hp-inq-consent')}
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
    <section className="hp-section hp-cta" aria-labelledby="hp-cta-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div
          className="rounded-[var(--radius-Apple-sm)] p-[var(--space-apple-lg)] md:p-[var(--space-apple-xl)]"
          style={{ background: 'var(--color-primary-surface)' }}
        >
          {/* 左右分栏：此前「标题 + 段落 + 表单 + 两个按钮」竖向堆叠，整节高 1244px，
              是全页最高的一节（占文档高 21%），一个表单把版面压成了柱子。
              分栏后文案与表单并置，高度约减半，且文案获得 460px 的可读行宽。 */}
          <div className="hp-cta-panel">
            <div className="hp-cta-copy">
              <h2 id="hp-cta-title" className="text-h2 text-white mb-4">
                {t('pages.home.collaborate.title')}
              </h2>
              <p className="text-body-lg leading-[1.75] text-white/90">
                {t('pages.home.collaborate.paragraph')}
              </p>
              <div className="hp-cta-actions">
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

            <CollaborateForm />
          </div>
        </div>
      </div>
    </section>
  );
}

// ── 幕标：单字章回水印（据 / 术 / 合）──────────────────────────────
type ActKey = 'evidence' | 'craft' | 'together';

/**
 * ActMark — 纯视觉的章回水印，不进无障碍树。
 *
 * 为什么是 <span> 而不是 <h2>：styles/utilities/mobile.css 有
 * `main h2 { font-size: 18px !important }`，若用 h2，≤767 会被压到 18px，
 * 然后不得不加一条 !important 救援 —— about.css 里那批救援规则正是这么来的。
 * 用 span 天然免疫。幕的分组是编辑层的，各 section 已有 h2 + aria-labelledby
 * 承载语义，幕标只是水印，故 aria-hidden。
 */
function ActMark({ act }: { act: ActKey }) {
  const { t } = useTranslation();
  return (
    <span className="hp-act__mark" aria-hidden="true">
      <span className="hp-act__glyph">{t(`pages.home.acts.${act}.mark`)}</span>
    </span>
  );
}

// ── 页面编排（Hero + 三层章回 + 合作 CTA）────────────────────────────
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
      <main id="hp-main" className="hp-home" ref={mainRef} tabIndex={-1}>
        <Hero />
        {/* 三层章回：据（凭据）→ 术（方法）→ 合（同行）。
            幕标必须是 section 的**同级前驱**，才能坐在「上一节 padB」之后的缝里、
            且只用自己的底距；若塞进 section 内部，会被该节 padT 推下去变成偏挂。
            Hero（扉页）与 PlatformOverview（索引）刻意不设幕标。 */}
        <div className="hp-act">
          <ActMark act="evidence" />
          <DataFoundationSection />
        </div>
        <div className="hp-act">
          <ActMark act="craft" />
          <CapabilityPillarsSection />
          <ResearchPipelineSection />
          <AlgorithmEnginesSection />
          <InterfaceSection />
        </div>
        <PlatformOverview />
        <div className="hp-act">
          <ActMark act="together" />
          <Collaborate />
        </div>
      </main>
      <SiteFooter variant="marketing" tone="light" />
    </div>
  );
}
