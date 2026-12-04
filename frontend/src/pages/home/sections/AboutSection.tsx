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

/** 3 徽章与其图标绑定（label 用现有 i18n 键） */
const BADGES = [
  { icon: Microscope, key: 'evidence' },
  { icon: Calculator, key: 'quantified' },
  { icon: ShieldCheck, key: 'compliant' },
] as const;

/**
 * Hero 大型「本草×分子」融合图腾。
 *
 * 设计内核：六边形既是中药活性成分（黄酮/生物碱/多酚）的母核，又是中式
 * 冰裂纹/龟背纹/窗棂格的传统几何母题——六边形是"分子"与"东方古典"共享的几何交集。
 *
 * 落地四层：
 *   B1 六元环有机化——左右外环的顶角换成"叶尖"柔和贝塞尔收尾 + 叶脉，
 *      中环保持几何锐角（= 纯分子核心），整体读作"会生长的分子"。
 *   B2 君臣佐使节点语义——中心环=君（最大/绿实心），主 accent=臣（次大/紫），
 *      佐、使依次递减，半径按层级分明而非随意。
 *   B3 工艺精修——悬挂键末端节点 r4/.45→r5/.6（官能团画完整），全描边 linecap:round。
 *   B5 双色语义——绿=本草（左/根系侧，键末长叶），紫=分子（右/活性位点侧）。
 * stroke/fill 全用 currentColor / var(--color-primary) / var(--color-accent)，零新色。
 */
function HeroMoleculeMotif() {
  const P = 'var(--color-primary)';   // 绿 = 本草 / 自然
  const A = 'var(--color-accent)';    // 紫 = 分子 / 现代活性位点
  // 三个融合六元环的中心（水平排列，共享边 → 菲式骨架）
  const centers = [
    { cx: 130, cy: 210 },
    { cx: 246, cy: 210 },
    { cx: 362, cy: 210 },
  ];
  const R = 66;
  // 每个环的 6 个顶点（flat-top：-30° 起）
  const hexes = centers.map(({ cx, cy }) =>
    Array.from({ length: 6 }, (_, k) => {
      const a = (Math.PI / 180) * (60 * k - 30);
      return { x: +(cx + R * Math.cos(a)).toFixed(2), y: +(cy + R * Math.sin(a)).toFixed(2) };
    }),
  );
  // 中环（君）保持几何锐角 = 纯分子核心
  const hexPath = (hex: { x: number; y: number }[]) =>
    hex.map((p, k) => `${k === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join(' ') + ' Z';

  // 左右外环"有机化"：顶角(k=5)由锐角换成叶尖双贝塞尔收尾，其余边仍是直边
  // 左环：k4→叶尖→k0，叶尖上探至 ~132；右环绕 x=246 镜像
  const ringLeft = `M${hexes[0][0].x} ${hexes[0][0].y} L${hexes[0][1].x} ${hexes[0][1].y} L${hexes[0][2].x} ${hexes[0][2].y} L${hexes[0][3].x} ${hexes[0][3].y} L${hexes[0][4].x} ${hexes[0][4].y} Q96 118 ${centers[0].cx} 132 Q164 118 ${hexes[0][0].x} ${hexes[0][0].y} Z`;
  const ringRight = `M${hexes[2][4].x} ${hexes[2][4].y} Q328 118 ${centers[2].cx} 132 Q396 118 ${hexes[2][0].x} ${hexes[2][0].y} L${hexes[2][1].x} ${hexes[2][1].y} L${hexes[2][2].x} ${hexes[2][2].y} L${hexes[2][3].x} ${hexes[2][3].y} Z`;

  // 叶脉（中脉）：从叶尖向下的一根细绿线，暗示叶片而非花瓣
  const veinLeft = `M${centers[0].cx} 137 L${centers[0].cx} 175`;
  const veinRight = `M${centers[2].cx} 137 L${centers[2].cx} 175`;

  // 悬挂键末端（官能团），B3：r 由 4→5、opacity .45→.6，让官能团画完整
  const endA = { x: hexes[0][0].x - 46, y: hexes[0][0].y - 40 }; // 左上（绿·本草）
  const endB = { x: hexes[2][1].x + 48, y: hexes[2][1].y - 36 }; // 右上（紫·分子）
  const endC = { x: hexes[2][3].x + 44, y: hexes[2][3].y + 40 }; // 右下（紫·分子）
  const endD = { x: hexes[0][3].x - 42, y: hexes[0][3].y + 42 }; // 左下（绿·本草）

  return (
    <svg viewBox="0 0 500 420" role="img" aria-label="" focusable="false">
      {/* 外层轨道环（低对比，营造"系统/轨道"深度） */}
      <circle cx="246" cy="210" r="188" fill="none" stroke={P} strokeWidth="1" opacity="0.12" />
      <circle cx="246" cy="210" r="150" fill="none" stroke={P} strokeWidth="1" strokeDasharray="3 9" opacity="0.18" />

      {/* 融合六元环骨架：中环几何锐角（分子核心），左右外环叶尖有机化（本草生长） */}
      <g fill="none" stroke={P} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" opacity="0.55">
        <path d={ringLeft} />
        <path d={hexPath(hexes[1])} />
        <path d={ringRight} />
      </g>
      {/* 叶脉（细绿线，强化"叶尖"读作叶片而非装饰尖角） */}
      <g fill="none" stroke={P} strokeWidth="1" strokeLinecap="round" opacity="0.3">
        <path d={veinLeft} />
        <path d={veinRight} />
      </g>
      {/* 内层双键（芳香性暗示） */}
      <g fill="none" stroke={P} strokeWidth="1.4" opacity="0.3">
        <path d={`M${hexes[1][0].x} ${hexes[1][0].y} L${hexes[1][1].x} ${hexes[1][1].y}`} />
        <path d={`M${hexes[1][2].x} ${hexes[1][2].y} L${hexes[1][3].x} ${hexes[1][3].y}`} />
        <path d={`M${hexes[0][4].x} ${hexes[0][4].y} L${hexes[0][5].x} ${hexes[0][5].y}`} />
      </g>
      {/* 悬挂键：左=绿(本草/糖苷) 右=紫(分子/官能团)，端点 linecap:round */}
      <g fill="none" strokeWidth="2" strokeLinecap="round" opacity="0.5">
        <path d={`M${hexes[0][0].x} ${hexes[0][0].y} L${endA.x} ${endA.y}`} stroke={P} />
        <path d={`M${hexes[0][3].x} ${hexes[0][3].y} L${endD.x} ${endD.y}`} stroke={P} />
        <path d={`M${hexes[2][1].x} ${hexes[2][1].y} L${endB.x} ${endB.y}`} stroke={A} />
        <path d={`M${hexes[2][3].x} ${hexes[2][3].y} L${endC.x} ${endC.y}`} stroke={A} />
      </g>

      {/* 本草叶片：绿悬挂键末端长出一片极简叶片轮廓 + 中脉（低透明度细描边） */}
      <g fill="none" stroke={P} strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round" opacity="0.5">
        {/* 左上叶片：自键末 endA 向上探出的小叶 */}
        <path d={`M${endA.x} ${endA.y} Q${endA.x - 22} ${endA.y - 4} ${endA.x - 20} ${endA.y - 26} Q${endA.x + 2} ${endA.y - 18} ${endA.x} ${endA.y} Z`} />
        <path d={`M${endA.x} ${endA.y} L${endA.x - 18} ${endA.y - 22}`} strokeWidth="1" opacity="0.7" />
        {/* 左下叶片 */}
        <path d={`M${endD.x} ${endD.y} Q${endD.x - 22} ${endD.y + 4} ${endD.x - 20} ${endD.y + 26} Q${endD.x + 2} ${endD.y + 18} ${endD.x} ${endD.y} Z`} />
        <path d={`M${endD.x} ${endD.y} L${endD.x - 18} ${endD.y + 22}`} strokeWidth="1" opacity="0.7" />
      </g>

      {/* 君臣佐使节点层级（半径按层级分明，非随意） */}
      <g>
        {/* 君：中心核心，最大，绿实心（本草根基）+ 紫描边强调环（分子现代） */}
        <circle cx={centers[1].cx} cy={centers[1].cy} r="23" fill="none" stroke={A} strokeWidth="1.5" opacity="0.4" />
        <circle cx={centers[1].cx} cy={centers[1].cy} r="14" fill={P} opacity="0.92" />
        {/* 臣：主 accent 活性位点，次大，紫实心 */}
        <circle cx={hexes[1][1].x} cy={hexes[1][1].y} r="10" fill={A} opacity="0.85" />
        {/* 佐：次级，r=7，绿紫各一 */}
        <circle cx={hexes[0][0].x} cy={hexes[0][0].y} r="7" fill={P} opacity="0.72" />
        <circle cx={hexes[2][1].x} cy={hexes[2][1].y} r="7" fill={A} opacity="0.68" />
        {/* 使：更小，r=5，低透明度 */}
        <circle cx={hexes[0][3].x} cy={hexes[0][3].y} r="5" fill={A} opacity="0.55" />
        <circle cx={hexes[2][3].x} cy={hexes[2][3].y} r="5" fill={P} opacity="0.55" />
        {/* 官能团末端节点（B3 精修：r5 / .6，画完整） */}
        <circle cx={endA.x} cy={endA.y} r="5" fill={P} opacity="0.6" />
        <circle cx={endD.x} cy={endD.y} r="5" fill={P} opacity="0.6" />
        <circle cx={endB.x} cy={endB.y} r="5" fill={A} opacity="0.6" />
        <circle cx={endC.x} cy={endC.y} r="5" fill={A} opacity="0.6" />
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
