/**
 * DataFoundationSection — 首页「数据底座」区块（6 类权威数据源）
 *
 * 内容口径：全部复用 pages.home.dataAssets.*（三语已有文案，本区块不新增 key）。
 *   数值 612 / 11,660 / 1,215 / 106 / 1,724 / 3 均取自既有已合规审计文案。
 *   其中 Neo4j 的 1,215 对应后端 GET /api/v1/databases/sync/stats 的
 *   knowledge_graph.graph_node_count（实测 1,215 节点 / 2,477 边），
 *   而不是 total_nodes（9,248，含肽/蛋白/食物全量计数）——两个口径不可混用。
 *
 * CSS 作用域：sections/data-foundation.css，全部限定 #hp-main.hp-home。
 *   HomePage.css 同时被 AboutPlatformPage 加载，不加 .hp-home 会污染关于页。
 */
import { useTranslation } from 'react-i18next';
import { useReveal } from '../useReveal';

const ITEM_INDEXES = [0, 1, 2, 3, 4, 5] as const;

/* ── 图版几何（内联 SVG 的唯一真值来源）─────────────────────────────────
   viewBox 1152×84，版心左缘 32 / 右缘 1120 / 四栏各 272。
   于是三条栏界落在 26.39% / 50% / 73.61%，与下方 HTML 图注的四等分栅格
   （padding-inline 2.7778% + 4 等分）逐像素重合 —— 两者都是同一个 100% 宽容器
   的子元素，百分比基准相同，不需要任何 JS 测量。 */
const PLATE_W = 1152;
const PLATE_H = 84;
const PLATE_PAD = 32;
const PLATE_LANE = (PLATE_W - PLATE_PAD * 2) / 4;   // 272
const PLATE_BASE = 72;                              // 基线 y
const PLATE_PIER_TOP = 24;                          // 栏界起点 y
const MARK_R = 7;                                   // 六个记号等半径 = 零尺寸编码
const MARK_CY = PLATE_BASE - MARK_R - 1;            // 环底压在基线上
const MARK_DX = 40;                                 // 同栏双记号的左右偏移

/* 四栏 = 表格 6 格按「数据形态」原地重排，顺序即表格原顺序，不新增先后关系。
   依据全部来自既有 i18n 的 label/desc，本组件不产生任何新事实。 */
const LANES = [[0, 1], [2], [3, 4], [5]] as const;

/** 唯一「对接中」的一项（i18n 里只有 index 5 的 label 带「（对接中）」）。 */
const PENDING_INDEX = 5;

const laneCenterX = (lane: number): number => PLATE_PAD + PLATE_LANE * (lane + 0.5);
const pierX = (k: number): number => PLATE_PAD + PLATE_LANE * k;

/* 拍平成一维：键唯一，React 不会对嵌套数组报 key 警告 */
const PLATE_MARKS = LANES.flatMap((items, lane) =>
  items.map((idx, i) => ({
    idx,
    pending: idx === PENDING_INDEX,
    cx: laneCenterX(lane) + (items.length === 2 ? (i === 0 ? -MARK_DX : MARK_DX) : 0),
  })),
);

export function DataFoundationSection() {
  const { t } = useTranslation();
  const ref = useReveal<HTMLElement>();

  return (
    <section ref={ref} className="hp-section hp-data-foundation" aria-labelledby="hp-df-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div className="hp-df-head hp-reveal">
          <span className="hp-eyebrow">{t('pages.home.dataAssets.eyebrow')}</span>
          <h2 id="hp-df-title" className="hp-df-title">
            {t('pages.home.dataAssets.title')}
          </h2>
          <p className="hp-df-lead">{t('pages.home.dataAssets.lead')}</p>
        </div>

        {/* ── 图版：四栏 · 六记号（≥1024 显示；更窄整块隐藏）──────────────
            6 个数的单位互不相同（味/条/节点/种/项/源），没有共同分母：
            求和得 15,320，不描述任何现实对象。所以本图【不编码任何数量】：
              · 唯一量纲是「项」—— 1 记号 = 1 项数据，这个比较永远同量纲；
              · 长度 / 面积 / 半径 / 透明度一律不编码数值；
              · 不画任何边：「3 源」是国际法规源（FDA GRAS·EFSA·JFSA），
                不是其余 5 项的上游，画汇流边就是伪造数据血缘。
            语义由 <figcaption>、aria-label 与紧邻下方的 6 格数字表共同承担。 */}
        <figure className="hp-df-fig hp-reveal">
          <figcaption className="hp-df-figcap">
            {t('pages.home.dataAssets.figure.caption')}
          </figcaption>
          <svg
            className="hp-df-plate"
            viewBox={`0 0 ${PLATE_W} ${PLATE_H}`}
            role="img"
            aria-label={t('pages.home.dataAssets.figure.aria')}
          >
            {/* 三条栏界：把版心四等分，与下方图注四栏一一对齐 */}
            {[1, 2, 3].map((k) => (
              <line
                key={`pier-${k}`}
                className="hp-df-pier"
                x1={pierX(k)}
                y1={PLATE_PIER_TOP}
                x2={pierX(k)}
                y2={PLATE_BASE}
              />
            ))}
            {/* 基线：记号压在它上面（呼应 Hero 图版的「栏界 + 基线」语言） */}
            <line className="hp-df-base" x1={PLATE_PAD} y1={PLATE_BASE} x2={PLATE_W - PLATE_PAD} y2={PLATE_BASE} />
            {/* 六个记号：等半径、等线重；只有「对接中」那一个是虚线 */}
            {PLATE_MARKS.map((m) => (
              <circle
                key={m.idx}
                className={`hp-df-mark${m.pending ? ' hp-df-mark--pending' : ''}`}
                cx={m.cx}
                cy={MARK_CY}
                r={MARK_R}
              />
            ))}
          </svg>
          {/* 图注栏：与图版四栏同宽的四等分栅格，给出「记号 ↔ 条目」映射。
              不重复数字（数字在下方 6 格表里），避免双真相源。 */}
          <ol className="hp-df-lanes" role="list">
            {LANES.map((items, lane) => (
              <li key={lane} className="hp-df-lane">
                <span className="hp-df-lane-name">
                  {t(`pages.home.dataAssets.figure.lanes.${lane}`)}
                </span>
                <span className="hp-df-lane-items">
                  {items.map((i) => t(`pages.home.dataAssets.items.${i}.label`)).join(' · ')}
                </span>
              </li>
            ))}
          </ol>
        </figure>

        <ul className="hp-df-grid">
          {ITEM_INDEXES.map((i) => (
            <li key={i} className={`hp-df-card hp-reveal hp-reveal-delay-${(i % 3) + 1}`}>
              <p className="hp-df-value">
                <span className="hp-df-num">{t(`pages.home.dataAssets.items.${i}.value`)}</span>
                <span className="hp-df-unit">{t(`pages.home.dataAssets.items.${i}.unit`)}</span>
              </p>
              <p className="hp-df-label">{t(`pages.home.dataAssets.items.${i}.label`)}</p>
              <p className="hp-df-desc">{t(`pages.home.dataAssets.items.${i}.desc`)}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
