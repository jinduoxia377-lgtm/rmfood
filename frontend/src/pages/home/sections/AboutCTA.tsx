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

/** 超大装饰母题：六元环 + 连线网络（纯装饰，白色低对比，absolute 定位右侧出血） */
function CtaMotif() {
  const P = 'var(--color-primary-200)';
  // 三个融合六元环（与 Hero 分子图腾同语言，收尾呼应）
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
  return (
    <svg viewBox="0 0 520 320" role="img" aria-label="" focusable="false">
      <g fill="none" stroke={P} strokeWidth="2.4" strokeLinejoin="round" opacity="0.6">
        <path d={hexPath(hexes[0])} />
        <path d={hexPath(hexes[1])} />
        <path d={hexPath(hexes[2])} />
      </g>
      <g fill="none" stroke={P} strokeWidth="2" strokeLinecap="round" opacity="0.4">
        <path d={`M${hexes[0][0].x} ${hexes[0][0].y} L${hexes[0][0].x - 44} ${hexes[0][0].y - 40}`} />
        <path d={`M${hexes[2][1].x} ${hexes[2][1].y} L${hexes[2][1].x + 46} ${hexes[2][1].y - 36}`} />
        <path d={`M${hexes[2][3].x} ${hexes[2][3].y} L${hexes[2][3].x + 42} ${hexes[2][3].y + 40}`} />
      </g>
      <g>
        <circle cx={hexes[1][1].x} cy={hexes[1][1].y} r="8" fill={P} opacity="0.8" />
        <circle cx={hexes[0][0].x} cy={hexes[0][0].y} r="6" fill={P} opacity="0.7" />
        <circle cx={hexes[2][1].x} cy={hexes[2][1].y} r="5.5" fill={P} opacity="0.55" />
        <circle cx={hexes[2][3].x} cy={hexes[2][3].y} r="5" fill={P} opacity="0.5" />
        <circle cx={centers[1].cx} cy={centers[1].cy} r="18" fill="none" stroke={P} strokeWidth="1.5" opacity="0.35" />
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
