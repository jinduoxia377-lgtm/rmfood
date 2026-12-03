/**
 * PillarsSection — 首页「平台能力支柱」区块
 * 从 HomePage.tsx 原样搬移；自带 useReveal（挂在根 section，独立成页时亦可显现）。
 * i18n key / CSS 类名 / 结构不变。
 */
import { useTranslation } from 'react-i18next';
import { Database, Calculator, GitBranch, FileText } from 'lucide-react';
import { useReveal } from '../useReveal';

export function PillarsSection() {
  const { t } = useTranslation();
  const ref = useReveal<HTMLElement>();
  const pillars = [
    { icon: Database, title: t('pages.home.pillars.items.0.title'), desc: t('pages.home.pillars.items.0.desc') },
    { icon: Calculator, title: t('pages.home.pillars.items.1.title'), desc: t('pages.home.pillars.items.1.desc') },
    { icon: GitBranch, title: t('pages.home.pillars.items.2.title'), desc: t('pages.home.pillars.items.2.desc') },
    { icon: FileText, title: t('pages.home.pillars.items.3.title'), desc: t('pages.home.pillars.items.3.desc') },
  ];
  return (
    <section ref={ref} id="platform" className="hp-section" aria-labelledby="hp-platform-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div className="max-w-2xl mb-10">
          <span className="hp-eyebrow">{t('pages.home.pillars.eyebrow')}</span>
          <h2 id="hp-platform-title" className="hp-h2">{t('pages.home.pillars.title')}</h2>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {pillars.map((p, i) => {
            const Icon = p.icon;
            return (
              <div key={p.title} className={`hp-card p-6 hp-reveal hp-reveal-delay-${(i % 4) + 1}`}>
                <div className="hp-icon-box mb-4"><Icon size={24} /></div>
                <h3 className="text-h5 font-semibold mb-2" style={{ color: 'var(--text-primary)' }}>{p.title}</h3>
                <p className="text-body leading-[1.7]" style={{ color: 'var(--text-secondary)' }}>{p.desc}</p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
