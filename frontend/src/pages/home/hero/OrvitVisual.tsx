/**
 * OrvitVisual — 首页 hero 右栏的 Orbit 14 × 黄芪案例图版。
 *
 * 母版：scripts/generate-mcp-home-art.mjs（Orbit 14 的 1040×860 首页 crop）。
 * 当前已核验范围：黄芪 → 4 小分子化合物（组成关系，来自 /databases/cross-search?herb_name=黄芪）。
 * 另加一条文献核验关系：黄芪多糖 (APS) × 牛骨胶原肽 (BBCP) 联用协同
 * （combination_synergy；Food & Function 2026;17(4):2003–2017；DOI 10.1039/d5fo05131b）。
 * 其余 4 个小分子化合物的化合物—食源肽直接关系仍未找到核验记录，不画候选边。
 *
 * 纪律：
 * - SVG 内无文字；黄芪 / 4 化合物 / 黄芪多糖 / 牛骨胶原肽 / 图例全部是 HTML，走 i18n（pages.home.hero.case.*）。
 * - 所有线色走品牌令牌；轨迹为真实 CSS 动画（hero-orbit.css），reduced-motion 下退场。
 * - 线宽用 vector-effect: non-scaling-stroke（hero-orbit.css），适配 620px 图版。
 */
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import './hero-orbit.css';
import { HUANGQI_CASE_RELATIONS } from './huangqiCaseRelations';

const F = (n: number): string => (+n).toFixed(1);
const O = { x: 1538, y: 540 };
const R = 352;
const N = 14;
const TAU = Math.PI * 2;
const A0 = -83.70 * Math.PI / 180;
const STEP = TAU / N;

interface Pt { i: number; x: number; y: number; a: number }

const OUTER: Pt[] = Array.from({ length: N }, (_, i) => {
  const a = A0 + i * STEP;
  return { i, x: O.x + R * Math.cos(a), y: O.y + R * Math.sin(a), a };
});

function arc(a: Pt, b: Pt, h: number): string {
  if (h === 7) return `M${F(a.x)} ${F(a.y)} L${F(b.x)} ${F(b.y)}`;
  const alpha = h * Math.PI / N;
  const rho = R * Math.tan(alpha);
  return `M${F(a.x)} ${F(a.y)} A${F(rho)} ${F(rho)} 0 0 0 ${F(b.x)} ${F(b.y)}`;
}

const D_WARM = arc(OUTER[10], OUTER[2], 6);
const D_TRIAD = arc(OUTER[4], OUTER[9], 5);
const D_TEAL = arc(OUTER[11], OUTER[0], 3);
const D_DIA = arc(OUTER[8], OUTER[1], 7);

const RING_IDXS = [0, 6, 8, 12];
const AMBER_IDXS = [4, 9];

const ORBITS = [
  { r: 121.5, dash: '3.5 5.5', op: 0.25 },
  { r: 221.5, dash: '3.5 5.5', op: 0.3 },
  { r: 292.4, dash: '3.5 5.5', op: 0.34 },
  { r: 370, dash: '2.5 8', op: 0.42 },
];

const SOFT_EDGES: { key: string; d: string; sw: string; op: number }[] = [];
for (const [h, sw, op] of [[1, '.75', 0.4], [3, '.83', 0.48], [5, '.92', 0.56]] as const) {
  for (let i = 0; i < N; i++) {
    SOFT_EDGES.push({ key: `${h}-${i}`, d: arc(OUTER[i], OUTER[(i + h) % N], h), sw, op });
  }
}

const R2 = 1.11 * R;
const LEADS = [
  { a: 8, m: 9, b: 10, dy: 41.7 },
  { a: 9, m: 10, b: 11, dy: 8.9 },
  { a: 7, m: 8, b: 9, dy: 66.2 },
  { a: 10, m: 11, b: 12, dy: -25.7 },
].map((l) => {
  const ma = A0 + l.m * STEP;
  return {
    ...l,
    qx: F(O.x + R2 * Math.cos(ma)),
    qy: F(O.y + R2 * Math.sin(ma)),
  };
});

const INNER = Array.from({ length: 7 }, (_, k) => {
  const a = A0 + 0.5 * STEP + k * 2 * STEP;
  return { k, x: O.x + 221.5 * Math.cos(a), y: O.y + 221.5 * Math.sin(a) };
});

const TRAILS = [
  { name: 'warm', d: D_WARM },
  { name: 'triad', d: D_TRIAD },
  { name: 'teal', d: D_TEAL },
  { name: 'dia', d: D_DIA },
];

/* 已核验的 4 化合物（接口原名 / OB / DL 不翻译；展示名走 i18n） */
const CASE_COMPOUNDS = [
  { api: 'Astragaloside IV', ob: '2.03', dl: '0.68', left: '48.08%', top: '36.0%' },
  { api: 'Calycosin', ob: '4.92', dl: '0.24', left: '51.73%', top: '44.4%' },
  { api: 'Formononetin', ob: '4.31', dl: '0.22', left: '51.73%', top: '54.1%' },
  { api: 'Astragaloside I', ob: '1.76', dl: '0.65', left: '48.08%', top: '62.8%' },
];

/* 本地坐标（0 0 1040 860）里的 case 几何；与 generate-mcp-home-art 的 crop 对应 */
const CASE_NODES = [[500, 300], [538, 372], [538, 455], [500, 527]] as const;
const CASE_FANS = [
  'M323.3 456.9 L493.3 306.0',
  'M326.7 462.3 L529.7 375.5',
  'M328.3 468.9 L529.1 455.6',
  'M327.5 475.9 L491.4 523.4',
];
const CASE_APS = { x: 600, y: 250 };
const CASE_FAN_APS = 'M339 447 Q455 305 588 254';
const CASE_SYNERGY = 'M613 250 Q770 185 934 242';
const CASE_RELATION = HUANGQI_CASE_RELATIONS[0];

export function OrvitVisual() {
  const { t } = useTranslation();
  const rootRef = useRef<HTMLDivElement>(null);
  const [evidenceOpen, setEvidenceOpen] = useState(false);

  /* 离屏暂停：图版有 20+ 条无限循环动画，离开视口后仍在跑。
     这里只在根节点上切 .hp-orbit-paused（不改子元素 className，
     因此不会与 React 重渲染冲突），暂停由 hero-orbit.css 的
     animation-play-state 承担；不支持 IO 时不挂类，退化为原行为。 */
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (entry) el.classList.toggle('hp-orbit-paused', !entry.isIntersecting);
      },
      { rootMargin: '160px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div className="hp-orbit" ref={rootRef}>
      <div className="hp-orbit-stage">
        <svg
          className="home-orbit"
          viewBox="880 110 1040 860"
          width="1040"
          height="860"
          fill="none"
          aria-hidden="true"
          focusable="false"
        >
          <defs>
            <linearGradient id="ho-g-teal" x1="920" y1="130" x2="1885" y2="950" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="var(--color-primary-600, #32765E)" stopOpacity={0.38} />
              <stop offset="46%" stopColor="var(--color-primary, #26604C)" stopOpacity={0.88} />
              <stop offset="100%" stopColor="var(--color-primary-400, #79AB96)" stopOpacity={0.96} />
            </linearGradient>
            <linearGradient id="ho-g-triad" x1="1040" y1="150" x2="1875" y2="930" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="var(--color-primary-600, #32765E)" stopOpacity={0.56} />
              <stop offset="50%" stopColor="var(--color-primary, #26604C)" stopOpacity={0.9} />
              <stop offset="78%" stopColor="var(--color-accent-500, #8B5CF6)" stopOpacity={0.94} />
              <stop offset="100%" stopColor="var(--color-accent-700, #6D28D9)" stopOpacity={0.96} />
            </linearGradient>
            <linearGradient id="ho-g-warm" x1="1188.3" y1="580.2" x2="1835.6" y2="352.1" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="var(--color-primary-600, #32765E)" stopOpacity={0.92} />
              <stop offset="34%" stopColor="var(--color-primary-500, #518F77)" stopOpacity={0.92} />
              <stop offset="64%" stopColor="var(--color-accent-500, #8B5CF6)" stopOpacity={0.92} />
              <stop offset="100%" stopColor="var(--color-accent-700, #6D28D9)" stopOpacity={0.96} />
            </linearGradient>
            <linearGradient id="ho-g-lead" x1="870" y1="540" x2="1540" y2="540" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="var(--color-primary-300, #A0C9B7)" stopOpacity={0} />
              <stop offset="32%" stopColor="var(--color-primary-500, #518F77)" stopOpacity={0.28} />
              <stop offset="100%" stopColor="var(--color-primary-400, #79AB96)" stopOpacity={0.78} />
            </linearGradient>
            <linearGradient id="ho-g-syn" x1="600" y1="250" x2="956" y2="242" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="var(--color-primary-500, #518F77)" stopOpacity={0.92} />
              <stop offset="55%" stopColor="var(--color-accent-500, #8B5CF6)" stopOpacity={0.94} />
              <stop offset="100%" stopColor="var(--color-accent-700, #6D28D9)" stopOpacity={0.96} />
            </linearGradient>
          </defs>

          <g strokeLinecap="round" strokeLinejoin="round">
            {/* 4 concentric dashed orbits + main ring */}
            {ORBITS.map((o) => (
              <circle
                key={`orbit-${o.r}`}
                cx={F(O.x)}
                cy={F(O.y)}
                r={o.r}
                className="ho-s-slate"
                strokeWidth=".65"
                strokeDasharray={o.dash}
                opacity={o.op}
              />
            ))}
            <circle cx={F(O.x)} cy={F(O.y)} r={R} stroke="url(#ho-g-teal)" strokeWidth="1.25" opacity=".88" />

            {/* reticles + lead paths / lead lines */}
            {LEADS.map((l, k) => (
              <g key={`lead-${k}`} className="ho-lead">
                <path
                  d={`M${F(OUTER[l.a].x)} ${F(OUTER[l.a].y)} L${l.qx} ${l.qy} L${F(OUTER[l.b].x)} ${F(OUTER[l.b].y)}`}
                  stroke="url(#ho-g-lead)"
                  strokeWidth=".8"
                  strokeDasharray="4 5"
                  opacity=".64"
                />
                <g transform={`translate(${l.qx} ${l.qy})`}>
                  <path d="M-6.5 0 H6.5 M0 -6.5 V6.5" className="ho-s-amber" strokeWidth=".8" opacity=".78" />
                  <circle r="3.9" className="ho-s-amber" strokeWidth=".75" opacity=".62" />
                </g>
                <line
                  x1={F(+l.qx - 200)}
                  y1={F(+l.qy + l.dy)}
                  x2={l.qx}
                  y2={l.qy}
                  stroke="url(#ho-g-lead)"
                  strokeWidth=".68"
                  strokeDasharray="2.5 6"
                  opacity=".48"
                />
              </g>
            ))}

            {/* three offset accent circles */}
            <circle cx="1762.9" cy="398" r="86" stroke="var(--color-accent-700, #6D28D9)" strokeWidth=".75" strokeDasharray="3 4" opacity=".48" />
            <circle cx="1802.5" cy="631.9" r="72" stroke="var(--color-accent-500, #8B5CF6)" strokeWidth="1.05" strokeDasharray="3 4" opacity=".48" />
            <circle cx="1283.7" cy="569.2" r="96" stroke="var(--color-primary, #26604C)" strokeWidth="1.25" strokeDasharray="3 4" opacity=".48" />

            {/* 42 soft arcs: breathe gently in three hop groups */}
            {[1, 3, 5].map((h) => (
              <g key={`soft-${h}`} className={`ho-soft-g ho-soft-g--${h}`}>
                {SOFT_EDGES.filter((e) => e.key.startsWith(`${h}-`)).map((e) => (
                  <path key={e.key} d={e.d} className="ho-s-teal" strokeWidth={e.sw} opacity={e.op} />
                ))}
              </g>
            ))}

            {/* highlights */}
            <path d={D_TEAL} stroke="url(#ho-g-teal)" strokeWidth="1.25" opacity=".88" />
            <path d={D_TRIAD} stroke="url(#ho-g-triad)" strokeWidth="1.4" opacity=".92" />
            <path d={D_WARM} stroke="url(#ho-g-warm)" strokeWidth="1.55" opacity=".96" />
            <path d={D_DIA} stroke="url(#ho-g-teal)" strokeWidth="1.15" opacity=".8" />

            {/* 7 inner radial lines + inner nodes */}
            {INNER.map((n) => (
              <g key={`inner-${n.k}`}>
                <line x1={F(O.x)} y1={F(O.y)} x2={F(n.x)} y2={F(n.y)} className="ho-s-slate" strokeWidth=".7" opacity=".46" />
                <circle cx={F(n.x)} cy={F(n.y)} r="3.2" className="ho-f-teal" />
              </g>
            ))}

            {/* 14 outer nodes (direct circles; no use/href) */}
            {OUTER.map((n) => {
              const cx = F(n.x);
              const cy = F(n.y);
              const key = `outer-${n.i}`;
              if (n.i === 10) {
                return (
                  <g key={key}>
                    <circle cx={cx} cy={cy} r="5.4" className="ho-f-teal" />
                    <circle cx={cx} cy={cy} r="12.5" className="ho-s-teal" strokeWidth=".9" opacity=".62" />
                    <circle cx={cx} cy={cy} r="19.5" className="ho-s-teal" strokeWidth=".7" strokeDasharray="2.2 4.2" opacity=".35" />
                    <circle cx={cx} cy={cy} r="26" className="ho-s-teal ho-halo-pulse ho-halo-pulse--herb" strokeWidth=".55" />
                  </g>
                );
              }
              if (n.i === 2) {
                return (
                  <g key={key}>
                    <circle cx={cx} cy={cy} r="5.2" className="ho-f-coral" />
                    <circle cx={cx} cy={cy} r="12" className="ho-s-coral" strokeWidth=".9" opacity=".64" />
                    <circle cx={cx} cy={cy} r="18.5" className="ho-s-amber" strokeWidth="1.05" strokeDasharray="2.2 4.2" opacity=".35" />
                    <circle cx={cx} cy={cy} r="24" className="ho-s-coral ho-halo-pulse ho-halo-pulse--peptide" strokeWidth=".6" />
                  </g>
                );
              }
              if (RING_IDXS.includes(n.i)) {
                return (
                  <g key={key}>
                    <circle cx={cx} cy={cy} r="3.6" className="ho-f-teal-bright" />
                    <circle cx={cx} cy={cy} r="8.4" className="ho-s-teal" strokeWidth=".75" opacity=".58" />
                  </g>
                );
              }
              if (AMBER_IDXS.includes(n.i)) {
                return (
                  <g key={key}>
                    <circle cx={cx} cy={cy} r="4.1" className="ho-f-amber" />
                    <circle cx={cx} cy={cy} r="9.4" className="ho-s-amber" strokeWidth=".8" opacity=".6" />
                  </g>
                );
              }
              return <circle key={key} cx={cx} cy={cy} r="3.2" className="ho-f-teal" />;
            })}

            {/* centre nexal */}
            <circle cx={F(O.x)} cy={F(O.y)} r="5.2" className="ho-f-coral" />
            <circle cx={F(O.x)} cy={F(O.y)} r="12.5" className="ho-s-coral" strokeWidth=".9" opacity=".66" />
            <circle cx={F(O.x)} cy={F(O.y)} r="20.5" className="ho-s-amber" strokeWidth=".75" strokeDasharray="2.8 3.8" opacity=".54" />
            <circle cx={F(O.x)} cy={F(O.y)} r="27" className="ho-s-amber ho-halo-pulse ho-halo-pulse--center" strokeWidth=".55" />

            {/* continuous orbital glints: three rings, staggerd speeds */}
            <circle cx={F(O.x)} cy={F(O.y)} r={R} className="ho-ring-run ho-ring-run--main" strokeWidth="1.45" />
            <circle cx={F(O.x)} cy={F(O.y)} r="370" className="ho-ring-run ho-ring-run--outer" strokeWidth=".85" />
            <circle cx={F(O.x)} cy={F(O.y)} r="221.5" className="ho-ring-run ho-ring-run--inner" strokeWidth=".85" />

            {/* true CSS trajectory: 4 arc glints + 3 running rings, overlapping cadence */}
            {TRAILS.map((tr) => (
              <g key={`trail-${tr.name}`} className={`ho-traj-g ho-g-${tr.name}`} fill="none">
                {[0, 1, 2].map((k) => (
                  <path key={k} className={`ho-traj ho-t-${tr.name}-${k}`} d={tr.d} />
                ))}
              </g>
            ))}
          </g>
        </svg>

        {/* case overlay: 4 compounds + APS composition; APS × BBCP literature combination-synergy */}
        <svg
          className="hp-orbit-case"
          viewBox="0 0 1040 860"
          width="1040"
          height="860"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          focusable="false"
        >
          <g stroke="var(--bg-canvas, #ffffff)" opacity=".82">
            {CASE_FANS.map((d) => <path key={`casing-${d}`} d={d} strokeWidth="3.2" />)}
            <path d={CASE_FAN_APS} strokeWidth="3.2" />
            <path d={CASE_SYNERGY} strokeWidth="3.6" />
          </g>
          <g className="ho-fan-g" stroke="var(--color-primary-700, #26604C)" strokeWidth="1.25" opacity=".92">
            {CASE_FANS.map((d) => <path key={`fan-${d}`} d={d} />)}
            <path d={CASE_FAN_APS} />
          </g>
          <path d={CASE_SYNERGY} className="ho-syn-edge" stroke="url(#ho-g-syn)" strokeWidth="2" opacity=".96" />
          <path d={CASE_SYNERGY} className="ho-syn-flow" />
          {CASE_NODES.map(([x, y]) => (
            <g key={`comp-${x}-${y}`} transform={`translate(${x} ${y})`}>
              <circle r="9.5" fill="var(--bg-canvas, #ffffff)" opacity=".95" />
              <circle r="4.6" fill="var(--color-primary-800, #1D4B3A)" />
              <circle r="4.6" fill="none" stroke="var(--color-primary-400, #79AB96)" strokeWidth=".8" />
            </g>
          ))}
          <g key="aps" transform={`translate(${CASE_APS.x} ${CASE_APS.y})`}>
            <circle r="11.5" fill="var(--bg-canvas, #ffffff)" opacity=".96" />
            <circle r="5.4" fill="var(--color-primary-700, #26604C)" />
            <circle r="5.4" fill="none" stroke="var(--color-primary-300, #A0C9B7)" strokeWidth=".85" />
            <circle r="17" fill="none" className="ho-s-teal ho-halo-pulse ho-halo-pulse--aps" strokeWidth=".6" />
          </g>
        </svg>

        {/* HTML labels — all i18n, none inside SVG */}
        <div className="hp-case-lab">
          <span className="hp-case-name">{t('pages.home.hero.case.herbName')}</span>
          <span className="hp-case-sub">{t('pages.home.hero.case.herbSub')}</span>
        </div>
        {CASE_COMPOUNDS.map((c, i) => (
          <div
            key={c.api}
            className="hp-comp-lab"
            style={{ left: c.left, top: c.top }}
            title={`${c.api} · OB ${c.ob} · DL ${c.dl}`}
          >
            {t(`pages.home.hero.case.compound${i + 1}`)}
          </div>
        ))}
        <div
          className="hp-comp-lab hp-comp-lab--aps"
          style={{ left: '57.69%', top: '30.8%' }}
          title="Astragalus polysaccharide · APS · KG targets Tlr4 / NF-κB"
        >
          {t('pages.home.hero.case.apsLabel')}
        </div>
        <div
          className="hp-synergy-lab"
          title={`${CASE_RELATION.relationType} · ${CASE_RELATION.evidenceLevel} · ${CASE_RELATION.source.citation} · DOI ${CASE_RELATION.reference.doi}`}
        >
          {t('pages.home.hero.case.synergyTag')}
        </div>
        <div
          className="hp-peptide-lab"
          title={`${CASE_RELATION.peptideApi} (${CASE_RELATION.peptideAbbr})`}
        >
          <span className="hp-case-name">{t('pages.home.hero.case.peptideName')}</span>
          <span className="hp-case-sub">{t('pages.home.hero.case.peptideSub')}</span>
        </div>
      </div>

      <div className="hp-orbit-legend">
        <span><i></i>{t('pages.home.hero.case.legendComposition')}</span>
        <span><i className="synergy"></i>{t('pages.home.hero.case.legendSynergy')}</span>
      </div>
      <div className="hp-orbit-evidance">
        <a href={CASE_RELATION.reference.url} target="_blank" rel="noopener">
          {t('pages.home.hero.case.evidanceLabel')}{CASE_RELATION.source.citation} · DOI {CASE_RELATION.reference.doi}
        </a>
        {/* 证据字段原本只写在 title 属性里（只有鼠标悬停可见，键盘/读屏都拿不到）。
            这里给一个可聚焦的展开按钮，把关系类型、证据等级、来源与案例化合物
            放进一个 role="region" 的抽屉里。默认收起，不改变首屏高度。 */}
        <button
          type="button"
          className="hp-evidence-toggle"
          aria-expanded={evidenceOpen}
          aria-controls="hp-case-evidence"
          onClick={() => setEvidenceOpen((v) => !v)}
        >
          {evidenceOpen
            ? t('pages.home.hero.case.evidenceToggleClose')
            : t('pages.home.hero.case.evidenceToggleOpen')}
          <span aria-hidden="true" className="hp-evidence-toggle__sign">{evidenceOpen ? '−' : '+'}</span>
        </button>
      </div>
      {evidenceOpen && (
        <div
          id="hp-case-evidence"
          className="hp-case-evidence"
          role="region"
          aria-label={t('pages.home.hero.case.evidenceTitle')}
        >
          <dl className="hp-case-evidence__list">
            <div>
              <dt>{t('pages.home.hero.case.evidenceRelationLabel')}</dt>
              <dd>{t('pages.home.hero.case.evidenceRelationValue')}</dd>
            </div>
            <div>
              <dt>{t('pages.home.hero.case.evidenceLevelLabel')}</dt>
              <dd>{t('pages.home.hero.case.evidenceLevelValue')}</dd>
            </div>
            <div>
              <dt>{t('pages.home.hero.case.evidenceSourceLabel')}</dt>
              <dd>
                <a href={CASE_RELATION.reference.url} target="_blank" rel="noopener">
                  {CASE_RELATION.source.citation}
                </a>
                {` · DOI ${CASE_RELATION.reference.doi}`}
              </dd>
            </div>
            <div className="hp-case-evidence__row hp-case-evidence__row--wide">
              <dt>{t('pages.home.hero.case.evidenceCompoundsLabel')}</dt>
              <dd>
                <ul className="hp-case-evidence__compounds">
                  {CASE_COMPOUNDS.map((c) => (
                    <li key={c.api}>
                      {c.api} · OB {c.ob} · DL {c.dl}
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
          </dl>
          <p className="hp-case-evidence__note">{t('pages.home.hero.case.evidenceNote')}</p>
        </div>
      )}
    </div>
  );
}
