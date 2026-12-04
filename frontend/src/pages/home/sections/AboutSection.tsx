/**
 * AboutSection — /about-platform 页级 Hero（M1 平台定位）
 *
 * 美学重设计：从"左对齐纯文字单列"升级为**非对称双栏编辑式 Hero**——
 *   左栏：eyebrow → 主色粗强调下划线 → 56px 渐变大标题 → lead → 3 药丸徽章
 *   右栏：大型分子结构图腾（融合六元环 + 化学键 + accent 节点 + 轨道环），
 *         作为第一屏的**视觉锚点**（StoryMotif 手法的 Hero 级放大版）。
 * 移动端（≤1024px）收起右栏图腾，保留文字焦点。
 *
 * 令牌纪律：只用现有 var(--*)（--color-primary/-accent/-container、--gradient-text-primary、
 * --text-h1、--space-apple-*），不新增颜色、不引依赖。i18n 复用现有 pages.home.about.* 键。
 */
import { useTranslation } from 'react-i18next';
import { Microscope, Calculator, ShieldCheck } from 'lucide-react';
import { useReveal } from '../useReveal';
import '../about.css';
import '../hero-graphics.css';

/** 3 徽章与其图标绑定（label 用现有 i18n 键） */
const BADGES = [
  { icon: Microscope, key: 'evidence' },
  { icon: Calculator, key: 'quantified' },
  { icon: ShieldCheck, key: 'compliant' },
] as const;

/**
 * Hero 大型「本草×分子」融合图腾 —— 美术总监验收版。
 *
 * 换词汇（非调参）：受控线重三档制 + 节点徽章化 + 真实深度工艺 + 非对称构图。
 *
 *   L1 线重三档制（只此三档，告别十档 opacity）：
 *      主环 4px 实色墨绿 primary-800 @ opacity 1（骨架立起来）
 *      次级键 2px @ 0.6（悬挂键 / 芳香双键）
 *      轨道 / 叶脉 / hairline 0.75px @ 0.25
 *   L2 节点徽章化，半径比 6:3:2:1.3（18/9/6/3.9），君臣佐使收口各异一眼可读：
 *      君=双色环(外紫内绿)+中心高光+halo+微投影；臣=实心紫+外环；佐=实心；使=空心。
 *   L3 叶尖真正有机化：本地坐标画整片叶（50~56px），弓形主脉 + 4 条侧脉，
 *      边缘非对称贝塞尔，绿侧键末长真叶 → "本草"这条腿立住。
 *   L4 非对称构图：整骨架倾斜 15°，左环大叶 / 右侧短叶，一枚贯穿大轨道弧
 *      出血到 viewBox 外（overflow:visible）→ "系统在运动"。
 *   L5 真实深度：底层径向渐变光斑(heroGlow 绿 6%→0) + 主环 drop-shadow + 节点微投影。
 *   L6 双色语义：绿=本草/根基(左)，紫=分子/活性位点(右)。
 * 全用现有令牌色（--color-primary-800 / --color-primary / --color-accent），零新色零依赖。
 */

/** 在本地坐标（基点在原点、叶尖沿 −y）画一片有机叶，再整体 rotate+translate 落位。
 *  非对称：上缘 Q 控制点偏 c 倍宽度、下缘偏 −c，主脉弓向 +x，侧脉交错。 */
function leafGeometry(len: number, c: number) {
  const w = len * 0.34;                 // 半宽
  // 边缘：下缘两段贝塞尔（不对称），上缘单段大弧回基点
  const outline =
    `M0 0 Q${-w * 0.62} ${-len * 0.16} ${-w * 0.96} ${-len * 0.5} ` +
    `Q${-w * 0.72 * c} ${-len * 0.8} 0 ${-len} ` +
    `Q${w * 1.1 * c} ${-len * 0.72} ${w * 0.9} ${-len * 0.46} ` +
    `Q${w * 0.5} ${-len * 0.14} 0 0 Z`;
  const midrib = `M0 0 Q${len * 0.1} ${-len * 0.5} 0 ${-len}`; // 弓形主脉
  // 4 条侧脉：沿主脉取点，弓向外缘
  const veins = [
    { t: 0.26, side: 1, k: 0.6 }, { t: 0.42, side: -1, k: 0.58 },
    { t: 0.58, side: 1, k: 0.5 }, { t: 0.72, side: -1, k: 0.4 },
  ].map(({ t, side, k }) => {
    const bx = len * 0.2 * (1 - t) * t; // 主脉 x(t)：弓形二次贝塞尔
    const y = -len * t;
    const reach = w * (1 - t) * k * side;
    return `M${bx.toFixed(1)} ${y.toFixed(1)} Q${(bx + reach * 0.5).toFixed(1)} ${(y - len * 0.03).toFixed(1)} ${(bx + reach).toFixed(1)} ${(y - len * 0.06).toFixed(1)}`;
  }).join(' ');
  return { outline, midrib, veins };
}

function HeroMoleculeMotif() {
  const P = 'var(--color-primary)';        // 绿 = 本草 / 自然
  const P8 = 'var(--color-primary-800)';   // 墨绿 = 主骨架
  const A = 'var(--color-accent)';         // 紫 = 分子 / 活性位点

  // 三个融合六元环（菲式骨架），整组随后倾斜 15°
  const centers = [
    { cx: 128, cy: 220 },
    { cx: 246, cy: 220 },
    { cx: 364, cy: 220 },
  ];
  const R = 62;
  const hexes = centers.map(({ cx, cy }) =>
    Array.from({ length: 6 }, (_, k) => {
      const a = (Math.PI / 180) * (60 * k - 30);
      return { x: +(cx + R * Math.cos(a)).toFixed(2), y: +(cy + R * Math.sin(a)).toFixed(2) };
    }),
  );
  const hexPath = (hex: { x: number; y: number }[]) =>
    hex.map((p, k) => `${k === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join(' ') + ' Z';

  // 悬挂键末端（官能团）
  const endA = { x: hexes[0][0].x - 34, y: hexes[0][0].y - 42 }; // 左上（绿·本草，长叶）
  const endD = { x: hexes[0][3].x - 30, y: hexes[0][3].y + 40 }; // 左下（绿·本草）
  const endB = { x: hexes[2][1].x + 28, y: hexes[2][1].y - 23 }; // 右上（紫·分子，短叶）
  const endC = { x: hexes[2][3].x + 26, y: hexes[2][3].y + 38 }; // 右下（紫·分子）

  // 两片真叶：左大叶（len 56）+ 右短叶（len 44），各带弓形主脉 + 4 侧脉
  const leafL = leafGeometry(56, 1.0);
  const leafR = leafGeometry(44, 1.18);

  return (
    <svg viewBox="0 0 500 420" role="img" aria-label="" focusable="false">
      <defs>
        {/* L5 底层极淡径向渐变光斑（绿 6%→0）：给全图一个光源 */}
        <radialGradient id="heroGlow" cx="50%" cy="48%" r="62%">
          <stop offset="0%" stopColor={P} stopOpacity="0.06" />
          <stop offset="60%" stopColor={P} stopOpacity="0.02" />
          <stop offset="100%" stopColor={P} stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* 光斑 + 出血轨道（不随骨架倾斜，稳住构图重心） */}
      <circle className="hp-motif-glow" cx="250" cy="205" r="235" />
      <ellipse cx="250" cy="205" rx="248" ry="150" fill="none" stroke={P}
        strokeWidth="0.75" strokeDasharray="2 10" opacity="0.25"
        transform="rotate(-22 250 205)" />
      {/* 贯穿大轨道弧：出血到 viewBox 外 → 系统在运动 */}
      <path d="M-40 360 Q250 60 560 330" fill="none" stroke={P}
        strokeWidth="0.75" opacity="0.25" />

      {/* 整骨架倾斜 15°（L4 非对称构图 / 张力） */}
      <g transform="rotate(15 246 220)">
        {/* L1 主环 4px 实色墨绿 @1 + 投影（线条终于有重量） */}
        <g fill="none" stroke={P8} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round"
          className="hp-ring-main">
          <path d={hexPath(hexes[0])} />
          <path d={hexPath(hexes[1])} />
          <path d={hexPath(hexes[2])} />
        </g>

        {/* L1 次级键 2px @0.6：芳香双键(绿) + 悬挂键(左绿右紫) */}
        <g fill="none" strokeWidth="2" strokeLinecap="round" opacity="0.6">
          <path d={`M${hexes[1][0].x} ${hexes[1][0].y} L${hexes[1][1].x} ${hexes[1][1].y}`} stroke={P} />
          <path d={`M${hexes[1][3].x} ${hexes[1][3].y} L${hexes[1][4].x} ${hexes[1][4].y}`} stroke={P} />
          <path d={`M${hexes[0][0].x} ${hexes[0][0].y} L${endA.x} ${endA.y}`} stroke={P} />
          <path d={`M${hexes[0][3].x} ${hexes[0][3].y} L${endD.x} ${endD.y}`} stroke={P} />
          <path d={`M${hexes[2][1].x} ${hexes[2][1].y} L${endB.x} ${endB.y}`} stroke={A} />
          <path d={`M${hexes[2][3].x} ${hexes[2][3].y} L${endC.x} ${endC.y}`} stroke={A} />
        </g>

        {/* L3 真叶：绿键末长出有机叶（轮廓 1.4@0.6 + 主脉/侧脉 hairline@0.25） */}
        <g transform={`translate(${endA.x} ${endA.y}) rotate(-8)`}>
          <path d={leafL.outline} fill={P} fillOpacity="0.07" stroke={P}
            strokeWidth="1.4" strokeLinejoin="round" opacity="0.6" />
          <path d={leafL.midrib} fill="none" stroke={P} strokeWidth="0.75" opacity="0.4" />
          <path d={leafL.veins} fill="none" stroke={P} strokeWidth="0.75" opacity="0.25" />
        </g>
        <g transform={`translate(${endB.x} ${endB.y}) rotate(46)`}>
          <path d={leafR.outline} fill={A} fillOpacity="0.06" stroke={A}
            strokeWidth="1.4" strokeLinejoin="round" opacity="0.55" />
          <path d={leafR.midrib} fill="none" stroke={A} strokeWidth="0.75" opacity="0.4" />
          <path d={leafR.veins} fill="none" stroke={A} strokeWidth="0.75" opacity="0.25" />
        </g>

        {/* L2 君臣佐使节点徽章化（半径比 18:9:6:3.9 ≈ 6:3:2:1.3） */}
        {/* 君：双色环(外紫内绿) + 中心高光 + halo + 微投影 */}
        <g>
          <circle cx={centers[1].cx} cy={centers[1].cy} r="30" fill={A} opacity="0.1" />
          <circle cx={centers[1].cx} cy={centers[1].cy} r="24" fill="none" stroke={A}
            strokeWidth="2" opacity="0.75" />
          <circle cx={centers[1].cx} cy={centers[1].cy} r="18" fill={P}
            className="hp-node-king" />
          <circle cx={centers[1].cx - 5} cy={centers[1].cy - 6} r="4" className="hp-node-hilite" />
        </g>
        {/* 臣：实心紫 + hairline 外环（活性位点，右环顶） */}
        <g>
          <circle cx={hexes[1][1].x} cy={hexes[1][1].y} r="13" fill="none" stroke={A}
            strokeWidth="0.75" opacity="0.35" />
          <circle cx={hexes[1][1].x} cy={hexes[1][1].y} r="9" fill={A} opacity="0.95" />
        </g>
        {/* 佐：实心收口，绿紫各一 */}
        <circle cx={hexes[0][0].x} cy={hexes[0][0].y} r="6" fill={P} opacity="0.85" />
        <circle cx={hexes[2][1].x} cy={hexes[2][1].y} r="6" fill={A} opacity="0.85" />
        {/* 使：空心环收口（最弱层级，让出焦点） */}
        <circle cx={hexes[0][3].x} cy={hexes[0][3].y} r="3.9" fill="none" stroke={A}
          strokeWidth="1.4" opacity="0.6" />
        <circle cx={hexes[2][3].x} cy={hexes[2][3].y} r="3.9" fill="none" stroke={P}
          strokeWidth="1.4" opacity="0.6" />
        {/* 官能团末端（hairline 键 + 小实心点，画完整） */}
        <g fill="none" strokeWidth="0.75" opacity="0.25">
          <path d={`M${hexes[0][0].x} ${hexes[0][0].y} L${endD.x} ${endD.y}`} stroke={P} />
        </g>
        <circle cx={endD.x} cy={endD.y} r="2.5" fill={P} opacity="0.45" />
        <circle cx={endC.x} cy={endC.y} r="2.5" fill={A} opacity="0.45" />
      </g>
    </svg>
  );
}

export function AboutSection() {
  const { t } = useTranslation();
  const ref = useReveal<HTMLElement>();
  return (
    <section
      ref={ref}
      id="about"
      className="hp-section hp-section-alt hp-about-section--roomy hp-reveal"
      aria-labelledby="hp-about-title"
    >
      <div className="hp-about-shell max-w-6xl mx-auto px-6 lg:px-8">
        <span className="hp-about-bignum" aria-hidden="true">01</span>
        <div className="hp-about-hero">
          <div>
            <span className="hp-eyebrow">{t('pages.home.about.eyebrow')}</span>
            <hr className="hp-about-hero-rule" aria-hidden="true" />
            <h2 id="hp-about-title" className="hp-h2 hp-about-hero-title">
              <span className="hp-about-gradient-text">{t('pages.home.about.title')}</span>
            </h2>
            <p className="hp-lead">{t('pages.home.about.lead')}</p>
            <div className="mt-6 flex flex-wrap gap-x-3 gap-y-3">
              {BADGES.map(({ icon: Icon, key }) => (
                <span key={key} className="hp-about-highlight text-body-sm px-3 py-1.5 gap-2">
                  <Icon size={16} />
                  {t(`pages.home.about.badges.${key}`)}
                </span>
              ))}
            </div>
          </div>
          <div className="hp-about-hero-motif" aria-hidden="true">
            <HeroMoleculeMotif />
          </div>
        </div>
      </div>
    </section>
  );
}
