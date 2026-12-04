/**
 * AboutCTA — /about-platform 页尾双 CTA（M5）
 *
 * 美学重设计：从"又一段灰底文字"升级为**全出血深色渐变带**——
 *   主色深绿 135° 渐变底 + 右侧超大半透明分子母题（白色低对比）+ 白字 + 白底主 CTA，
 *   形成强收尾视觉锚点（与 Hero 分子图腾首尾呼应）。
 * 主 CTA「进入平台 → /login」，次 CTA「了解研发体系 → /innovation」。
 * i18n 复用现有键（不新建）。语气纪律：辅助研发定位，不加任何疗效话术。
 */
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import '../about.css';

/**
 * 超大装饰母题：Hero 图腾的"变奏"（非复读）。
 * Hero = 单个菲式分子 + 君臣佐使节点 + 悬挂键（讲"一味配方"）；
 * CTA  = 同一六边形语言铺成**龟背纹/窗棂格**连续 lattice + 冰裂纹双层错位，
 *        整体旋转 -18° 并放大出血（讲"体系/网络"），首尾呼应而非等价复制。
 * 纯装饰，primary-200 低对比白，absolute 定位右侧出血。
 */
function CtaMotif() {
  const P = 'var(--color-primary-200)';
  // 三融合六元环（与 Hero 同几何基因），但仅取骨架、去节点去悬挂键
  const centers = [
    { cx: 150, cy: 160 },
    { cx: 262, cy: 160 },
    { cx: 374, cy: 160 },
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

  // 龟背纹：在中环上下各补一枚共享顶点的六边形，把"分子"延展成连续窗棂格
  const above = { cx: centers[1].cx, cy: centers[1].cy - R * Math.sqrt(3) };
  const below = { cx: centers[1].cx, cy: centers[1].cy + R * Math.sqrt(3) };
  const latticeHex = (c: { cx: number; cy: number }) =>
    Array.from({ length: 6 }, (_, k) => {
      const a = (Math.PI / 180) * (60 * k - 30);
      return { x: +(c.cx + R * Math.cos(a)).toFixed(2), y: +(c.cy + R * Math.sin(a)).toFixed(2) };
    });
  const abovePath = hexPath(latticeHex(above));
  const belowPath = hexPath(latticeHex(below));

  return (
    <svg viewBox="0 0 520 320" role="img" aria-label="" focusable="false">
      {/* 冰裂纹：底层错位 + 反向轻旋的淡化副本，营造层叠深度 */}
      <g transform="rotate(-18 300 160) translate(26 18)" fill="none" stroke={P} strokeWidth="1.6" strokeLinejoin="round" opacity="0.18">
        <path d={hexPath(hexes[0])} />
        <path d={hexPath(hexes[1])} />
        <path d={hexPath(hexes[2])} />
        <path d={abovePath} />
        <path d={belowPath} />
      </g>
      {/* 主 lattice：整体旋转 -18°（Hero 未旋转 → 构图角度变奏），只留骨架环 */}
      <g transform="rotate(-18 300 160)" fill="none" stroke={P} strokeLinejoin="round" strokeLinecap="round">
        <g strokeWidth="2" opacity="0.5">
          <path d={hexPath(hexes[0])} />
          <path d={hexPath(hexes[2])} />
        </g>
        {/* 中环 + 上下延展格稍亮，作视觉锚 */}
        <g strokeWidth="2.4" opacity="0.62">
          <path d={hexPath(hexes[1])} />
          <path d={abovePath} />
          <path d={belowPath} />
        </g>
      </g>
      {/* 单点叶尖变奏：顶格上长出一片极简叶片（与 Hero 叶尖同语言，克制一点绿意） */}
      <g transform="rotate(-18 300 160)" fill="none" stroke={P} strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round" opacity="0.45">
        <path d={`M${above.cx} ${above.cy - R} Q${above.cx - 14} ${above.cy - R - 16} ${above.cx - 4} ${above.cy - R - 30} Q${above.cx + 14} ${above.cy - R - 16} ${above.cx} ${above.cy - R} Z`} />
      </g>
    </svg>
  );
}

export function AboutCTA() {
  const { t } = useTranslation();
  return (
    <section className="hp-about-cta-band" aria-labelledby="hp-about-cta-title">
      <div className="hp-about-cta-motif" aria-hidden="true">
        <CtaMotif />
      </div>
      <div className="hp-about-inner max-w-6xl mx-auto px-6 lg:px-8">
        <div className="max-w-2xl">
          <span className="hp-eyebrow">{t('pages.home.about.eyebrow')}</span>
          <h2 id="hp-about-cta-title" className="hp-h2">{t('pages.home.collaborate.title')}</h2>
          <p className="hp-lead">{t('pages.home.collaborate.paragraph')}</p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link to="/login" className="hp-cta-primary">
              {t('pages.home.collaborate.enterPlatform')} <ArrowRight size={16} />
            </Link>
            <Link to="/innovation" className="hp-cta-outline">{t('pages.home.hero.ctaSecondary')}</Link>
          </div>
        </div>
      </div>
    </section>
  );
}
