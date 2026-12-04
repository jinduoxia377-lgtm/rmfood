/**
 * AboutCTA — /about-platform 页尾双 CTA（M5）
 *
 * 主 CTA「进入平台 → /login」，次 CTA「了解研发体系 → /innovation」。
 * i18n 复用现有键（不新建）：pages.home.collaborate.enterPlatform（主）、
 * pages.home.hero.ctaSecondary（次）。CSS 复用 hp-cta-primary/hp-cta-outline
 * （HomePage.css:60/134，经 about.css 兜底）。
 *
 * 语气纪律：辅助研发定位，不向消费者做医疗承诺，故不加任何疗效话术。
 */
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import '../about.css';

export function AboutCTA() {
  const { t } = useTranslation();
  return (
    <section className="hp-section hp-section-alt hp-about-section--roomy" aria-labelledby="hp-about-cta-title">
      <div className="hp-about-shell max-w-6xl mx-auto px-6 lg:px-8">
        <span className="hp-about-bignum" aria-hidden="true">10</span>
        <div className="max-w-2xl">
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
