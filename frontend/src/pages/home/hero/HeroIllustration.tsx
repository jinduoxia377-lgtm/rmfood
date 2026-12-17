/**
 * HeroIllustration — 首屏旗舰图形（阶段 3-6 从 HomePage.tsx 拆出）
 *
 * 为什么拆：这段约 220 行里没有一行是"页面编排"，全是图形语言本身
 * （节点/边数据、端点裁剪、SVG 结构、移动端替代带）。改一句首屏文案
 * 不该滚过 200 行 SVG；反过来改图形也不该在一份 850 行的页面文件里找。
 *
 * ── 旗舰图形：实体—关联结构图 ──────────────────────────────
 * 三条编码互不重叠，且都不依赖文字（页面是三语的，SVG 里不能写死中文；
 * 含义由 <figcaption> 承担，那串文案本身已走 i18n）：
 *   栏位     = 实体类别：药材 / 成分 / 靶点（从左到右，图注已写明顺序）
 *   圆径     = 关联数（度）：r = 6 + 2·min(deg, 4)
 *   线型线色 = 关系类型：实线·绿 = 组成；虚线·紫 = 关联
 * 取色全走令牌（--color-primary / --color-accent / --bg-canvas），
 * 亮/暗由令牌翻转，SVG 内零写死色值；无渐变、无光晕、无粒子。
 * 这是「非实际数据」的诚实示意图，不是装饰动画。
 * aria-hidden：文本替代由 figcaption 承担，避免同一句话被播报两遍。
 */
import { useTranslation } from 'react-i18next';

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

export function MoleculeVisual() {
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

/* ── 移动端 Hero 视觉锚点 ────────────────────────────────────────
   桌面端 Hero 右列已有 MoleculeVisual；移动端该列 hidden，首屏纯文字。
   此带复用同一分子图元语言（节点/边/配色令牌），改为扁宽、低对比、边缘羽化，
   作为 CTA 下方的视觉锚点填补空白，低调不抢标题焦点。仅 <lg 显示。 */
export function HeroMotifBand() {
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
