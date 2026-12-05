/**
 * AboutSection — /about-platform 页级 Hero（M1 平台定位）
 *
 * 「满视口签名瞬间」重做（top-hero 轨道）—— One Idea：**一行典籍，译成一张图谱**。
 * 把两千年的本草智慧，实时翻译成可计算的分子关系；整屏为这一句话服务。
 *
 *   H1 满视口：min-height:100svh（svh 处理移动地址栏，vh 兜底），flex 垂直居中，
 *      第一屏完全属于品牌宣言，下一模块不再探进首屏。
 *   H2 签名瞬间「翻译之线」：一条连续笔触从左侧衬线本草名「茯苓」起笔，横向行进中
 *      断裂成节点 → 收拢成紫色六元环分子网络 → 止于右端一枚发光活性位点。加载播一次
 *      （≈2.6s，stroke-dashoffset 生长 + 节点 stagger pop），prefers-reduced-motion
 *      降级为静态「字与图已融合」合成图。全页唯一 bold moment。
 *   H3 衬线宣言：大尺度 Noto Serif SC 品牌宣言（文案为本文件常量，不改 i18n json），
 *      与 12px eyebrow 形成 ~8× 戏剧跳跃。
 *   H4 物质感与光：径向渐变光斑 + drop-shadow 投影，签名瞬间有物质存在感。
 *
 * 文件所有权：本文件 + hero-signature.css（本轨独占）。不碰 about.css / hero-graphics.css /
 * about-motion.css / 其它 section / AboutPlatformPage.tsx / i18n json。
 * 令牌纪律：只用现有 var(--*)（--color-primary/-800/--color-accent/--font-serif/--ease-*），
 * 零新色、零依赖。
 */
import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { Microscope, Calculator, ShieldCheck, ArrowDown, ArrowRight } from 'lucide-react';
import { useReveal } from '../useReveal';
import '../about.css';
import '../hero-graphics.css';
import '../hero-signature.css';

/** 3 徽章与其图标绑定（label 用现有 i18n 键） */
const BADGES = [
  { icon: Microscope, key: 'evidence' },
  { icon: Calculator, key: 'quantified' },
  { icon: ShieldCheck, key: 'compliant' },
] as const;

/* ── 品牌宣言（本文件常量，不改 i18n json）。立「传承×验证」的魂，非产品类目名。
   英文为 en/de 语种回退，与中文一字一字对应，走 i18n 现有机制之外的纯常量。 ── */
const MANIFESTO_L1 = '把典籍里的配伍智慧，';
const MANIFESTO_L2 = '交给可验证的现代科学';
const HERB_NAME = '茯苓';          // 药食同源原料，与平台真实数据呼应
const HERB_CODEX = '中华本草 · 食疗';

/* ── 「翻译之线」几何：单条连续 path，从字形右端起到六元环左缘中点，再触达活性位点。
   节点 n1–n5 落在笔触路径上（笔画断裂成节点处）。六元环为三个共享竖边的正六边形
   （pointy-top，R=60，相邻环心距 R·√3≈103.9），坐标精确计算使相邻环真正共边（菲式骨架）。 ── */
const STROKE_PATH =
  'M330 158 C420 150, 470 164, 530 158 S660 152, 740 158 L828 158';
const STROKE_TAIL = 'M1140 158 L1162 158';
const HEX_PATHS = [
  'M880 98 L932 128 L932 188 L880 218 L828 188 L828 128 Z',   // 左环
  'M984 98 L1036 128 L1036 188 L984 218 L932 188 L932 128 Z',  // 中环（与左环共享 x≈932 竖边）
  'M1088 98 L1140 128 L1140 188 L1088 218 L1036 188 L1036 128 Z',// 右环（与中环共享 x≈1036 竖边）
];
const STROKE_NODES = [
  { cx: 392, cy: 155 }, { cx: 458, cy: 160 }, { cx: 530, cy: 158 },
  { cx: 600, cy: 155 }, { cx: 668, cy: 158 },
];
const SITE = { cx: 1180, cy: 158, r: 8 }; // 末端发光活性位点
/* 六元环顶点小节点（显影后成为「图谱」端点；去重相邻环共享的竖边顶点） */
const HEX_DOTS = [
  { cx: 880, cy: 98 }, { cx: 932, cy: 128 }, { cx: 932, cy: 188 },
  { cx: 880, cy: 218 }, { cx: 828, cy: 188 }, { cx: 828, cy: 128 },
  { cx: 984, cy: 98 }, { cx: 1036, cy: 128 }, { cx: 1036, cy: 188 },
  { cx: 984, cy: 218 },
  { cx: 1088, cy: 98 }, { cx: 1140, cy: 128 }, { cx: 1140, cy: 188 },
  { cx: 1088, cy: 218 },
];

/**
 * 签名瞬间「翻译之线」—— 一行典籍 → 一张图谱。
 * 用一个 state 标记 .is-drawn 触发 CSS 描线/stagger 动画；prefers-reduced-motion
 * 由 hero-signature.css 在媒体查询内直接呈现最终态，无需 JS 分支。
 */
function SignatureLine() {
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    // 首帧先挂载隐藏态，下一帧再加 .is-drawn → 触发 transition（避免挂载即跳到终态）。
    const id = window.setTimeout(() => setDrawn(true), 60);
    return () => window.clearTimeout(id);
  }, []);
  return (
    <svg
      className={`hp-sig-svg${drawn ? ' is-drawn' : ''}`}
      viewBox="0 0 1280 316"
      role="img"
      aria-label={`${HERB_NAME}：从典籍字形到分子图谱`}
    >
      <defs>
        {/* 笔触描边横向渐变：绿（本草/字形）→ 紫（分子/图谱），语义化颜色行进 */}
        <linearGradient id="sigStrokeGrad" gradientUnits="userSpaceOnUse" x1="330" y1="0" x2="1140" y2="0">
          <stop offset="0%" stopColor="var(--color-primary-800, #065f46)" />
          <stop offset="55%" stopColor="var(--color-primary, #10b981)" />
          <stop offset="100%" stopColor="var(--color-accent, #7c3aed)" />
        </linearGradient>
      </defs>

      {/* 左端：衬线本草名（典籍之声）+ 出处 hairline */}
      <text className="hp-sig-glyph hp-sig-fade" x="36" y="200">{HERB_NAME}</text>
      <text className="hp-sig-codex hp-sig-fade" x="40" y="252">{HERB_CODEX}</text>

      {/* 连续笔触：字形起笔 → 行进中断裂 → 触达六元环；尾段从环右顶点触达活性位点 */}
      <path className="hp-sig-stroke hp-sig-draw hp-sig-draw-d1" pathLength={1000} d={STROKE_PATH} />
      <path className="hp-sig-stroke hp-sig-draw hp-sig-draw-d2" pathLength={1000} d={STROKE_TAIL} />

      {/* 笔画断裂成的节点（沿线 stagger pop） */}
      {STROKE_NODES.map((n, i) => (
        <circle key={i} className={`hp-sig-node hp-sig-node-n${i + 1}`} cx={n.cx} cy={n.cy} r="4.6" />
      ))}

      {/* 六元环分子网络（紫）：三环依次描线收拢 */}
      {HEX_PATHS.map((d, i) => (
        <path key={i} className={`hp-sig-hex hp-sig-hex-h${i + 1}`} pathLength={1000} d={d} />
      ))}
      {/* 分子网络端点小节点 */}
      {HEX_DOTS.map((n, i) => (
        <circle key={i} className="hp-sig-dot" cx={n.cx} cy={n.cy} r="3.4" />
      ))}

      {/* 末端发光活性位点（收口焦点） */}
      <g className="hp-sig-site">
        <circle className="hp-sig-site-halo" cx={SITE.cx} cy={SITE.cy} r={SITE.r * 2.4} />
        <circle className="hp-sig-site-core" cx={SITE.cx} cy={SITE.cy} r={SITE.r} />
      </g>
      <circle className="hp-sig-site-ring" cx={SITE.cx} cy={SITE.cy} r={SITE.r * 1.6} />
    </svg>
  );
}

/** 平滑滚到页内锚点（主 CTA → 检索区；次链接 → 转幕）。
 *  渐进增强：JS 不可用即原生跳转 href="#…"，行为一致。 */
function scrollToAnchor(e: React.MouseEvent<HTMLAnchorElement>, id: string) {
  e.preventDefault();
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
        <span className="hp-about-bignum" aria-hidden="true"></span>
        <div className="hp-sig">
          <span className="hp-sig-eyebrow">{t('pages.home.about.eyebrow')}</span>
          <h1 id="hp-about-title" className="hp-about-hero-title">
            {MANIFESTO_L1}
            <br />
            <span className="hp-sig-line2">{MANIFESTO_L2}</span>
          </h1>

          {/* 签名瞬间「翻译之线」：一行典籍 → 一张图谱 */}
          <div className="hp-sig-visual" aria-hidden="true">
            <SignatureLine />
          </div>

          {/* 语义显性化图注：把「翻译之线」的隐喻讲明（一行典籍 → 可计算分子图谱） */}
          <p className="text-caption mt-3" style={{ color: 'var(--text-tertiary)' }}>
            {t('pages.about.hero.figureCaption')}
          </p>

          <div className="mt-2 flex flex-wrap justify-center gap-x-3 gap-y-3">
            {BADGES.map(({ icon: Icon, key }) => (
              <span key={key} className="hp-about-highlight text-body-sm px-3 py-1.5 gap-2">
                <Icon size={16} />
                {t(`pages.home.about.badges.${key}`)}
              </span>
            ))}
          </div>

          {/* P0-C 首屏行动引导：价值副标 + 主 CTA（滚到检索区）+ 次链接（滚到转幕）。
              循证克制语气，仍在 100svh 首屏内；主 CTA 用描边/浅底避免与收尾深底 CTA 抢戏。 */}
          <p
            className="text-body mt-6 max-w-2xl mx-auto"
            style={{ color: 'var(--text-secondary)' }}
          >
            {t('pages.about.hero.valueSubtitle')}
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-3">
            <a
              href="#about-platform-explore"
              onClick={(e) => scrollToAnchor(e, 'about-platform-explore')}
              className="hp-cta-primary inline-flex items-center gap-2 px-6 py-3"
            >
              {t('pages.about.hero.ctaPrimary')}
              <ArrowDown size={16} aria-hidden="true" />
            </a>
            <a
              href="#about-platform-explore"
              onClick={(e) => scrollToAnchor(e, 'about-platform-explore')}
              className="hp-about-link-node text-body-sm px-3 py-1.5"
            >
              {t('pages.about.hero.ctaSecondary')}
              <ArrowRight size={15} aria-hidden="true" />
            </a>
          </div>

          {/* 极轻滚动提示 */}
          <p
            className="text-caption mt-8 inline-flex items-center gap-1"
            style={{ color: 'var(--text-tertiary)', fontSize: '0.75rem' }}
          >
            {t('pages.about.hero.scrollHint')}
            <ArrowDown size={12} aria-hidden="true" />
          </p>
        </div>
      </div>
    </section>
  );
}