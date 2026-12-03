/**
 * AboutSection — 首页「关于」区块（自包含，无 reveal 卡片）
 * 从 HomePage.tsx 原样搬移；i18n key / CSS 类名 / 结构不变。
 */
import { useTranslation } from 'react-i18next';
import { Microscope, Calculator, ShieldCheck } from 'lucide-react';

export function AboutSection() {
  const { t } = useTranslation();
  return (
    <section id="about" className="hp-section hp-section-alt" aria-labelledby="hp-about-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div className="max-w-3xl">
          <span className="hp-eyebrow">{t('pages.home.about.eyebrow')}</span>
          <h2 id="hp-about-title" className="hp-h2">{t('pages.home.about.title')}</h2>
          <p className="hp-lead">
            {t('pages.home.about.lead')}
          </p>
          <div className="mt-6 flex flex-wrap gap-x-8 gap-y-2 text-body-sm" style={{ color: 'var(--text-secondary)' }}>
            <span className="inline-flex items-center gap-2"><Microscope size={16} className="text-[var(--color-primary)]" /> {t('pages.home.about.badges.evidence')}</span>
            <span className="inline-flex items-center gap-2"><Calculator size={16} className="text-[var(--color-primary)]" /> {t('pages.home.about.badges.quantified')}</span>
            <span className="inline-flex items-center gap-2"><ShieldCheck size={16} className="text-[var(--color-primary)]" /> {t('pages.home.about.badges.compliant')}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
