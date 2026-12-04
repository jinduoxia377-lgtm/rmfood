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
 * Hero 大型分子结构图腾。
 * 三个融合六元环（ phenanthrene 菲式骨架，隐喻药食同源分子）+ 悬挂键 + accent 节点
 * + 轨道环，多层透明度营造深度。stroke/fill 全用 currentColor / var(--color-accent)。
 */
function HeroMoleculeMotif() {
  const P = 'var(--color-primary)';
  const A = 'var(--color-accent)';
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
  const hexPath = (hex: { x: number; y: number }[]) =>
    hex.map((p, k) => `${k === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join(' ') + ' Z';

  return (
    <svg viewBox="0 0 500 420" role="img" aria-label="" focusable="false">
      {/* 外层轨道环（低对比，营造"系统/轨道"深度） */}
      <circle cx="246" cy="210" r="188" fill="none" stroke={P} strokeWidth="1" opacity="0.12" />
      <circle cx="246" cy="210" r="150" fill="none" stroke={P} strokeWidth="1" strokeDasharray="3 9" opacity="0.18" />

      {/* 融合六元环骨架 */}
      <g fill="none" stroke={P} strokeWidth="2.2" strokeLinejoin="round" opacity="0.55">
        <path d={hexPath(hexes[0])} />
        <path d={hexPath(hexes[1])} />
        <path d={hexPath(hexes[2])} />
      </g>
      {/* 内层双键（芳香性暗示） */}
      <g fill="none" stroke={P} strokeWidth="1.4" opacity="0.3">
        <path d={`M${hexes[1][0].x} ${hexes[1][0].y} L${hexes[1][1].x} ${hexes[1][1].y}`} />
        <path d={`M${hexes[1][2].x} ${hexes[1][2].y} L${hexes[1][3].x} ${hexes[1][3].y}`} />
        <path d={`M${hexes[0][4].x} ${hexes[0][4].y} L${hexes[0][5].x} ${hexes[0][5].y}`} />
      </g>
      {/* 悬挂键（官能团 / 糖苷键暗示） */}
      <g fill="none" stroke={P} strokeWidth="2" opacity="0.45" strokeLinecap="round">
        <path d={`M${hexes[0][0].x} ${hexes[0][0].y} L${hexes[0][0].x - 46} ${hexes[0][0].y - 40}`} />
        <path d={`M${hexes[2][1].x} ${hexes[2][1].y} L${hexes[2][1].x + 48} ${hexes[2][1].y - 36}`} />
        <path d={`M${hexes[2][3].x} ${hexes[2][3].y} L${hexes[2][3].x + 44} ${hexes[2][3].y + 40}`} />
        <path d={`M${hexes[0][3].x} ${hexes[0][3].y} L${hexes[0][3].x - 42} ${hexes[0][3].y + 42}`} />
      </g>

      {/* accent 节点（活性位点），多层透明度 */}
      <g>
        <circle cx={hexes[1][1].x} cy={hexes[1][1].y} r="8" fill={A} opacity="0.85" />
        <circle cx={hexes[0][0].x} cy={hexes[0][0].y} r="6.5" fill={P} opacity="0.8" />
        <circle cx={hexes[2][1].x} cy={hexes[2][1].y} r="6" fill={A} opacity="0.65" />
        <circle cx={hexes[2][3].x} cy={hexes[2][3].y} r="5.5" fill={P} opacity="0.6" />
        <circle cx={hexes[0][3].x} cy={hexes[0][3].y} r="5.5" fill={A} opacity="0.5" />
        {/* 悬挂键末端小节点 */}
        <circle cx={hexes[0][0].x - 46} cy={hexes[0][0].y - 40} r="4" fill={P} opacity="0.45" />
        <circle cx={hexes[2][1].x + 48} cy={hexes[2][1].y - 36} r="4" fill={P} opacity="0.45" />
        <circle cx={hexes[2][3].x + 44} cy={hexes[2][3].y + 40} r="4" fill={A} opacity="0.4" />
        {/* 中心强调环 */}
        <circle cx={centers[1].cx} cy={centers[1].cy} r="20" fill="none" stroke={A} strokeWidth="1.5" opacity="0.4" />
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
