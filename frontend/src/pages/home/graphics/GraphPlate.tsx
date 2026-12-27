/**
 * GraphPlate — 首页图形语言（能力支柱微图形 + 调度拓扑）
 *
 * 归属：CapabilityPillarsSection（4 枚微图形）与 AlgorithmEnginesSection（1 张拓扑）。
 *
 * 与 Hero 图的关系：不是新体系，是 Hero 三条编码律在 36px 与 720px 两个尺度上的延伸：
 *   · 线重三档：边 1.25 / 环 1.5（与 HomePage.css 的 .hp-graph-edge / .hp-graph-node 逐字同值）
 *   · 虚线节奏：3 3.5（与 Hero 的 .hp-graph-edge--association 同值，只有一种虚线）
 *   · 取色：绿 = 结构（组成/推导/编排），紫 = 关联（证据/比较）
 * 唯一新增的一律：空心环 = 复数/待选，实心 = 单数/已定。
 *
 * 纪律：
 *   · SVG 内零文字（页面是三语的，SVG 里的字不会翻译）
 *   · 零 defs / filter / 渐变（取色全走令牌，亮暗自动翻转）
 *   · 图形对背景对比度全部 ≥3:1（见 home-graphics.css 的账）
 *   · 全部 aria-hidden —— 语义由同级 <h3> 或 <figcaption> 承担，避免重复播报
 */
import type { ReactNode } from 'react';

/* 原语类名：视觉数值只在 home-graphics.css 里，此处不重复任何数字 */
const EDGE = 'hp-g-edge';
const LINK = 'hp-g-edge hp-g-edge--link';
const RING = 'hp-g-node';
const CORE = 'hp-g-node hp-g-node--core';

export type CapabilityKind = 'fuse' | 'measure' | 'tradeoff' | 'evidence';

/* ── 四枚微图形（viewBox 0 0 36 36）──────────────────────────────────────────
   律：空心环 = 复数/待选，实心 = 单数/已定；绿 = 结构，紫 = 关联。 */

/** 01 多源知识融合 —— 4 源横向直汇成 1 个资产（来源列中心 16.5 = 画框中心） */
function FuseGlyph() {
  return (
    <g className="hp-fig">
      {[6, 13, 20, 27].map((y) => (
        <line key={`e${y}`} className={EDGE} x1="7" y1={y} x2="28" y2="16.5" />
      ))}
      {[6, 13, 20, 27].map((y) => (
        <circle key={`n${y}`} className={RING} cx="7" cy={y} r="2.5" />
      ))}
      <circle className={CORE} cx="28" cy="16.5" r="3" />
    </g>
  );
}

/** 02 精准成分核算 —— 3 项沿汇流线结转，出口落在右端而非中线
    （出口若在中线，会读成「中间那一项就是总值」）。 */
function MeasureGlyph() {
  return (
    <g className="hp-fig">
      {[7, 14, 21].map((x) => (
        <line key={`r${x}`} className={EDGE} x1={x} y1="8" x2={x} y2="18" />
      ))}
      <line className={EDGE} x1="4" y1="18" x2="28" y2="18" />
      <line className={EDGE} x1="28" y1="18" x2="28" y2="27" />
      {[7, 14, 21].map((x) => (
        <circle key={`n${x}`} className={RING} cx={x} cy="8" r="2.5" />
      ))}
      <circle className={CORE} cx="28" cy="27" r="3" />
    </g>
  );
}

/** 03 多目标优化算法 —— 前沿保留多解，是四项里唯一「不汇合」的一枚。
    用绿实线（结构/推导）画前沿折线，不再用紫虚线——紫=「关联/比较」的
    语义留给 04 的引用边，避免一个颜色同时承担两种含义。
    折点 (22,10) 低于弦（弦在 x=22 处 y=12.07）→ 折线鼓向右上，是真前沿形状；
    实心落在折点上 = 被选点落在膝盖处。 */
function TradeoffGlyph() {
  return (
    <g className="hp-fig">
      <line className={EDGE} x1="6" y1="29" x2="14" y2="19" />
      <line className={EDGE} x1="14" y1="19" x2="22" y2="10" />
      <line className={EDGE} x1="22" y1="10" x2="29" y2="6" />
      <circle className={RING} cx="6" cy="29" r="2.5" />
      <circle className={RING} cx="14" cy="19" r="2.5" />
      <circle className={RING} cx="29" cy="6" r="2.5" />
      <circle className={CORE} cx="22" cy="10" r="3" />
    </g>
  );
}

/** 04 循证研发报告 —— 三条依据自下而上汇成 1 个结论：
    汇合线是「组成/推导」→ 绿实线；另加一条紫虚线（引用/关联）只连最下一条依据，
    示「复核」语义。绿=结构，紫=关联，四枚图形语义闭合。 */
function EvidenceGlyph() {
  return (
    <g className="hp-fig">
      <line className={EDGE} x1="7" y1="29" x2="18" y2="9" />
      <line className={EDGE} x1="18" y1="29" x2="18" y2="9" />
      <line className={EDGE} x1="29" y1="29" x2="18" y2="9" />
      <line className={LINK} x1="7" y1="29" x2="18" y2="29" />
      <circle className={RING} cx="7" cy="29" r="2.5" />
      <circle className={RING} cx="18" cy="29" r="2.5" />
      <circle className={RING} cx="29" cy="29" r="2.5" />
      <circle className={CORE} cx="18" cy="9" r="3" />
    </g>
  );
}

const GLYPHS: Record<CapabilityKind, () => ReactNode> = {
  fuse: FuseGlyph,
  measure: MeasureGlyph,
  tradeoff: TradeoffGlyph,
  evidence: EvidenceGlyph,
};

/** 微图形：36×36 固定，任何断点不缩放（44px 序号轨在两种版式里都存在）。 */
export function CapabilityGlyph({ kind }: { kind: CapabilityKind }) {
  const Body = GLYPHS[kind];
  return (
    <svg
      className="hp-glyph"
      viewBox="0 0 36 36"
      width={36}
      height={36}
      aria-hidden="true"
      focusable="false"
    >
      <Body />
    </svg>
  );
}

/* 分发总线的 6 个下探点：等距 120，两端正好收在第 1 / 第 6 点，不留悬空端 */
const SCHED_TAPS = [60, 180, 300, 420, 540, 660] as const;

/**
 * 调度拓扑：1 个调度层 → 6 个下游引擎。
 * ⚠️ 是 1→6 而不是 1→7：第 07 项「统一调度器 + Bandit」本身就是那个调度层，
 * 它不可能向自己派活。画 1→7 是事实错误。
 * 不移植 Hero 的度数律（r = 6 + 2·min(deg,4)）：这里 hub 度数=1、环度数=1，
 * 套公式两档同为 8px，层级会消失。改为编码「一 vs 多」：core 12 / ring 10 = 1.2，
 * 与微图形的 3 / 2.5 同比例 —— 这才是一个可校验的统一规格。
 * 无基线：图版基线由这一行自己的 border-bottom 承担（再画 SVG 基线会成 16px 内的双线）。
 */
export function SchedulerPlate({ activeTap }: { activeTap?: number | null }) {
  return (
    <svg
      className="hp-plate-svg"
      viewBox="0 0 720 122"
      aria-hidden="true"
      focusable="false"
      preserveAspectRatio="xMidYMid meet"
    >
      <g className="hp-fig">
        <line className={EDGE} x1="360" y1="20" x2="360" y2="56" />
        <line className={EDGE} x1="60" y1="56" x2="660" y2="56" />
        {SCHED_TAPS.map((x) => (
          <line key={`d${x}`} className={EDGE} x1={x} y1="56" x2={x} y2="101" />
        ))}
        {SCHED_TAPS.map((x, idx) => (
          /* 悬停/聚焦第 n 个引擎时，第 n 个下探点加粗描边（不改填充色 ——
             这张图的编码律是「空心=下游引擎」，改填充会把语义改掉）。 */
          <circle
            key={`r${x}`}
            className={`${RING}${activeTap === idx ? ' hp-g-node--focus' : ''}`}
            cx={x}
            cy="101"
            r="10"
          />
        ))}
        <circle className={CORE} cx="360" cy="20" r="12" />
      </g>
    </svg>
  );
}

/**
 * 图版画框：只做 caption + 尺寸约束，不猜内容。
 * caption 建议始终传入（项目自订纪律：「无 caption 的图就是装饰」）。
 */
export function GraphPlate({ caption, children }: { caption?: ReactNode; children: ReactNode }) {
  return (
    <figure className="hp-plate-fig">
      {caption ? <figcaption className="hp-plate-cap">{caption}</figcaption> : null}
      {children}
    </figure>
  );
}
