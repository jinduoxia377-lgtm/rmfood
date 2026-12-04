/**
 * icons.tsx — RMFOODFP 定制品牌图标库（本草×分子）
 *
 * 设计语言（与 AboutSection 的 HeroMoleculeMotif 同一套线重与收口规则）：
 *   - 24×24 viewBox，描边式（fill="none"），stroke=currentColor（继承父级文字色）。
 *   - 主线重 2、细部 1.2～1.5（对应 Hero 的 2.2 主线 / 1.4 双键 / 1 叶脉）。
 *   - strokeLinecap / strokeLinejoin = "round"（与 Hero 的圆头圆角收口一致）。
 *   - 双色语义：绿（var(--color-primary)）= 本草/自然/传统；紫（var(--color-accent)）= 分子/现代/计算。
 *     默认单色 currentColor；设 `duo` 时辅助元素切换为紫色语义（class bi-aux / bi-aux-f）。
 *
 * 六边形是本草与东方古典共享的几何交集（黄酮/生物碱母核 ⇄ 龟背纹/冰裂纹/窗棂格），
 * 因此多数图标以「六边形 + 有机叶尖 / 分子键」为核心母题，确保图标层与 Hero 图腾同语言。
 *
 * 令牌纪律：零新色、零依赖，只用 var(--color-primary)/var(--color-accent) 与 currentColor。
 * 样式：配套 brand-icons.css（尺寸 16/20/24、opacity 1/0.7/0.45 语义类）。
 */
import type { SVGProps, ReactNode } from 'react';

export type BrandIconProps = SVGProps<SVGSVGElement> & {
  /** 双色语义：true 时辅助元素用紫色(--color-accent)表示「分子/现代」位点。 */
  duo?: boolean;
  /** 图标标题（无障碍）。默认空 aria-hidden，装饰用法。 */
  title?: string;
};

/* 公共描边属性：与 Hero 图腾一致的圆头圆角、fill=none。 */
const strokeProps = {
  fill: 'none',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

/** 通用外壳：24 viewBox + currentColor + 装饰性 aria-hidden。 */
function IconShell({
  children,
  title,
  ...rest
}: Omit<BrandIconProps, 'duo'> & { children: ReactNode }) {
  const labelled = typeof title === 'string' && title.length > 0;
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      role={labelled ? 'img' : 'presentation'}
      aria-hidden={labelled ? undefined : true}
      focusable="false"
      {...rest}
    >
      {labelled ? <title>{title}</title> : null}
      {children}
    </svg>
  );
}

/* ────────────────────────────────────────────────────────────────────────────
   1. HexLeafIcon — 六边形 + 叶尖（本草×分子 核心符号）
   下半为几何六边形（分子母核），顶边收成叶尖双贝塞尔 + 中脉（本草生长）。
   与 Hero 左右外环「顶角叶尖有机化 + 中脉」完全同构。
   ──────────────────────────────────────────────────────────────────────────── */
export function HexLeafIcon({ duo = false, ...rest }: BrandIconProps) {
  return (
    <IconShell {...rest}>
      <g {...strokeProps} stroke="currentColor" strokeWidth="2">
        {/* 六边形本体 + 顶部叶尖（Q 双贝塞尔收口） */}
        <path d="M12 21 L5.2 17.1 L5.2 9.6 Q8.2 5.6 12 3.4 Q15.8 5.6 18.8 9.6 L18.8 17.1 Z" />
      </g>
      {/* 叶脉中脉（细线，读作叶片而非装饰尖角） */}
      <path
        d="M12 19 L12 7.2"
        {...strokeProps}
        stroke="currentColor"
        strokeWidth="1.2"
        opacity="0.55"
      />
      {duo && (
        /* 紫色活性位点：分子核心一个小点 */
        <circle cx="12" cy="14.4" r="1.7" fill="var(--color-accent)" stroke="none" className="bi-aux-f" />
      )}
    </IconShell>
  );
}

/* ────────────────────────────────────────────────────────────────────────────
   2. MoleculeRingIcon — 分子键 / 六元环（现代分子）
   纯几何锐角六元环（分子核心，不有机化）+ 一条内层双键（芳香性暗示）+
   一条紫色悬挂键末端官能团（现代活性位点）。
   ──────────────────────────────────────────────────────────────────────────── */
export function MoleculeRingIcon({ duo = false, ...rest }: BrandIconProps) {
  return (
    <IconShell {...rest}>
      <g {...strokeProps} stroke="currentColor" strokeWidth="2">
        {/* 六元环（pointy-top） */}
        <path d="M12 4.6 L18.2 8.3 L18.2 15.7 L12 19.4 L5.8 15.7 L5.8 8.3 Z" />
      </g>
      {/* 内层双键（芳香性） */}
      <path
        d="M5.8 8.3 L12 4.6"
        {...strokeProps}
        stroke="currentColor"
        strokeWidth="1.3"
        opacity="0.5"
      />
      {duo ? (
        <g {...strokeProps} stroke="var(--color-accent)" strokeWidth="2" className="bi-aux">
          {/* 紫色悬挂键 → 官能团末端节点 */}
          <path d="M18.2 12 L21.2 10.4" />
          <circle cx="21.7" cy="10.1" r="1.4" fill="var(--color-accent)" stroke="none" className="bi-aux-f" />
        </g>
      ) : (
        <g {...strokeProps} stroke="currentColor" strokeWidth="2">
          <path d="M18.2 12 L21.2 10.4" />
          <circle cx="21.7" cy="10.1" r="1.4" fill="currentColor" stroke="none" />
        </g>
      )}
    </IconShell>
  );
}

/* ────────────────────────────────────────────────────────────────────────────
   3. PeptideChainIcon — 肽链（氨基酸序列）
   锯齿主链骨架（N→C 方向）+ 骨架节点（氨基酸残基）+ 一条紫色侧链。
   呼应 PeptideExplorer 的序列主题，但用品牌线重重绘。
   ──────────────────────────────────────────────────────────────────────────── */
export function PeptideChainIcon({ duo = false, ...rest }: BrandIconProps) {
  // 骨架节点：N 端(左) → C 端(右) 锯齿
  const nodes = [
    { x: 3.4, y: 15.4 },
    { x: 8.2, y: 9.4 },
    { x: 13, y: 15.4 },
    { x: 17.8, y: 9.4 },
  ];
  return (
    <IconShell {...rest}>
      {/* 主链骨架 */}
      <path
        d="M3.4 15.4 L8.2 9.4 L13 15.4 L17.8 9.4 L21 13"
        {...strokeProps}
        stroke="currentColor"
        strokeWidth="2"
      />
      {/* 残基节点 */}
      <g fill="currentColor" stroke="none">
        {nodes.map((n, i) => (
          <circle key={i} cx={n.x} cy={n.y} r={i === 0 ? 2 : 1.7} opacity={i === 0 ? 1 : 0.85} />
        ))}
      </g>
      {duo && (
        /* 紫色侧链（自第二个残基向上的官能团） */
        <g {...strokeProps} stroke="var(--color-accent)" strokeWidth="1.6" className="bi-aux">
          <path d="M8.2 9.4 L8.2 5.6" />
          <circle cx="8.2" cy="4.6" r="1.4" fill="var(--color-accent)" stroke="none" className="bi-aux-f" />
        </g>
      )}
    </IconShell>
  );
}

/* ────────────────────────────────────────────────────────────────────────────
   4. EvidenceStepsIcon — 证据阶梯（分级）
   三级上升阶梯，自左下到右上，对应「证据强度由低到高」。顶部一级为紫色（现代可核验）。
   ──────────────────────────────────────────────────────────────────────────── */
export function EvidenceStepsIcon({ duo = false, ...rest }: BrandIconProps) {
  return (
    <IconShell {...rest}>
      {/* 阶梯主线 */}
      <path
        d="M3.4 19.4 L8.4 19.4 L8.4 14 L13.4 14 L13.4 8.6 L18.4 8.6 L18.4 4.4 L21 4.4"
        {...strokeProps}
        stroke="currentColor"
        strokeWidth="2"
      />
      {/* 三级节点：逐级升高的实心点（最低级最低透明度） */}
      <g fill="currentColor" stroke="none">
        <circle cx="8.4" cy="19.4" r="1.6" opacity="0.45" />
        <circle cx="13.4" cy="14" r="1.6" opacity="0.7" />
        <circle
          cx="18.4"
          cy="8.6"
          r="1.8"
          fill={duo ? 'var(--color-accent)' : 'currentColor'}
          className={duo ? 'bi-aux-f' : undefined}
        />
      </g>
    </IconShell>
  );
}

/* ────────────────────────────────────────────────────────────────────────────
   5. TimelineFreshIcon — 时间轴点 / 新鲜度（溯源）
   水平时间轴 + 渐隐旧刻度 + 当前「最近同步」双层 halo 点。与 D3 时间轴图形同语言。
   ──────────────────────────────────────────────────────────────────────────── */
export function TimelineFreshIcon({ duo = false, ...rest }: BrandIconProps) {
  return (
    <IconShell {...rest}>
      {/* 轨道 */}
      <path
        d="M3 12 L21 12"
        {...strokeProps}
        stroke="currentColor"
        strokeWidth="2"
        opacity="0.4"
      />
      {/* 渐隐历史刻度（由大到小/由深到浅） */}
      <g stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M6 12 L6 12" opacity="0.3" />
        <path d="M9.5 12 L9.5 12" opacity="0.45" />
        <path d="M13 12 L13 12" opacity="0.65" />
      </g>
      {/* 当前点：外 halo + 实心核（duo 时核为紫色） */}
      <circle
        cx="18.4"
        cy="12"
        r="4.4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        opacity="0.35"
      />
      <circle
        cx="18.4"
        cy="12"
        r="2.5"
        fill={duo ? 'var(--color-accent)' : 'currentColor'}
        stroke="none"
        className={duo ? 'bi-aux-f' : undefined}
      />
    </IconShell>
  );
}

/* ────────────────────────────────────────────────────────────────────────────
   6. FormulaNodesIcon — 君臣佐使节点（配方哲学）
   中心「君」核心（最大，绿）+ 环绕「臣佐使」分级节点（由大到小）+ 连线，
   与 Hero 君臣佐使节点层级（r 23/10/7/5）同一套分级逻辑。
   ──────────────────────────────────────────────────────────────────────────── */
export function FormulaNodesIcon({ duo = false, ...rest }: BrandIconProps) {
  return (
    <IconShell {...rest}>
      {/* 君臣连线 */}
      <g {...strokeProps} stroke="currentColor" strokeWidth="1.3" opacity="0.4">
        <path d="M12 12.4 L12 4.6" />
        <path d="M12 12.4 L19.4 16.6" />
        <path d="M12 12.4 L4.6 16.6" />
      </g>
      {/* 君：中心核心（最大）+ 外强调环 */}
      <circle cx="12" cy="12.4" r="5.2" fill="none" stroke="currentColor" strokeWidth="1.3" opacity="0.45" />
      <circle
        cx="12"
        cy="12.4"
        r="3.2"
        fill="currentColor"
        stroke="none"
      />
      {/* 臣（右上，duo=紫）/ 佐（左下）/ 使（上）分级节点 */}
      <circle
        cx="19.4"
        cy="16.6"
        r="2.3"
        fill={duo ? 'var(--color-accent)' : 'currentColor'}
        opacity="0.85"
        stroke="none"
        className={duo ? 'bi-aux-f' : undefined}
      />
      <circle cx="4.6" cy="16.6" r="2" fill="currentColor" opacity="0.7" stroke="none" />
      <circle cx="12" cy="4.6" r="1.6" fill="currentColor" opacity="0.55" stroke="none" />
    </IconShell>
  );
}

/* ────────────────────────────────────────────────────────────────────────────
   7. CrackleIcon — 龟甲纹 / 冰裂（东方几何）
   外层六边形窗棂格 + 内部冰裂放射线（裂纹交于中心），六边形=龟背甲片母题。
   ──────────────────────────────────────────────────────────────────────────── */
export function CrackleIcon({ duo = false, ...rest }: BrandIconProps) {
  return (
    <IconShell {...rest}>
      {/* 外层六边形窗棂格 */}
      <path
        d="M12 3.6 L19.2 7.8 L19.2 16.2 L12 20.4 L4.8 16.2 L4.8 7.8 Z"
        {...strokeProps}
        stroke="currentColor"
        strokeWidth="2"
      />
      {/* 内部冰裂纹（自中心向外的放射 + 一道折裂） */}
      <g {...strokeProps} stroke="currentColor" strokeWidth="1.2" opacity="0.55">
        <path d="M12 12 L12 3.6" />
        <path d="M12 12 L19.2 16.2" />
        <path d="M12 12 L4.8 16.2" />
        <path d="M12 12 L16.6 9.4" opacity="0.7" />
        <path d="M12 12 L7.4 14.6" opacity="0.7" />
      </g>
      {duo && (
        /* 紫色裂纹交点（几何 = 可计算的现代语义） */
        <circle cx="12" cy="12" r="1.7" fill="var(--color-accent)" stroke="none" className="bi-aux-f" />
      )}
    </IconShell>
  );
}

/* ────────────────────────────────────────────────────────────────────────────
   8. RankBadgeIcon — 排名徽记（六边形底 + 数字）
   六边形徽记底座 + 居中等宽数字（rank），替代排行区 trophy+chevron+flask 三连。
   数字用 currentColor 继承，等宽字体呼应「可计算」语义。
   ──────────────────────────────────────────────────────────────────────────── */
export function RankBadgeIcon({
  rank = 1,
  duo = false,
  ...rest
}: BrandIconProps & { rank?: number }) {
  return (
    <IconShell {...rest}>
      {/* 六边形徽记底座 */}
      <path
        d="M12 3.4 L19.4 7.7 L19.4 16.3 L12 20.6 L4.8 16.3 L4.8 7.7 Z"
        {...strokeProps}
        stroke="currentColor"
        strokeWidth="2"
      />
      {duo && (
        /* 顶部一级：紫色强调（分子/现代排名语义） */
        <path
          d="M12 3.4 L19.4 7.7 L19.4 9.4 L12 5.1 L4.8 9.4 L4.8 7.7 Z"
          fill="var(--color-accent)"
          stroke="none"
          opacity="0.9"
          className="bi-aux-f"
        />
      )}
      {/* 居中数字 */}
      <text
        x="12"
        y="15.4"
        textAnchor="middle"
        fontSize="10"
        fontWeight="700"
        fill="currentColor"
        stroke="none"
        style={{ fontFamily: 'var(--font-mono, ui-monospace, monospace)' }}
      >
        {rank}
      </text>
    </IconShell>
  );
}

/** 品牌图标统一导出（便于按需引入）。 */
export const BrandIcons = {
  HexLeaf: HexLeafIcon,
  MoleculeRing: MoleculeRingIcon,
  PeptideChain: PeptideChainIcon,
  EvidenceSteps: EvidenceStepsIcon,
  TimelineFresh: TimelineFreshIcon,
  FormulaNodes: FormulaNodesIcon,
  Crackle: CrackleIcon,
  RankBadge: RankBadgeIcon,
} as const;

export default BrandIcons;
