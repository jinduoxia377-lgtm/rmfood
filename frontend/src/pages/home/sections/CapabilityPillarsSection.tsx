/**
 * CapabilityPillarsSection — 首页「四大能力支柱」区块
 *
 * 与子页 /platform 的 PillarsSection.tsx 共用同一组 i18n key
 * （pages.home.pillars.*），但版式独立：首页这套走九档刻度令牌与
 * #hp-main.hp-home 作用域，子页那套仍由 HomePage.css 的全局规则渲染。
 * 不 import 子页组件，避免两处版式耦合。
 *
 * CSS 作用域：sections/capability-pillars.css，全部限定 #hp-main.hp-home。
 */
import { useTranslation } from 'react-i18next';
import { Database, Calculator, GitBranch, FileText } from 'lucide-react';
import { useReveal } from '../useReveal';

/** 图标顺序与 pages.home.pillars.items 下标一一对应。 */
const PILLARS = [
  { index: 0, icon: Database },
  { index: 1, icon: Calculator },
  { index: 2, icon: GitBranch },
  { index: 3, icon: FileText },
] as const;

export function CapabilityPillarsSection() {
  const { t } = useTranslation();
  const ref = useReveal<HTMLElement>();

  return (
    <section
      ref={ref}
      className="hp-section hp-section-alt hp-capability-pillars"
      aria-labelledby="hp-cp-title"
    >
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div className="hp-cp-head hp-reveal">
          <span className="hp-eyebrow">{t('pages.home.pillars.eyebrow')}</span>
          <h2 id="hp-cp-title" className="hp-cp-title">
            {t('pages.home.pillars.title')}
          </h2>
        </div>

        <div className="hp-cp-grid">
          {PILLARS.map(({ index, icon: Icon }) => (
            <article
              key={index}
              className={`hp-cp-card hp-reveal hp-reveal-delay-${(index % 3) + 1}`}
            >
              <div className="hp-cp-icon" aria-hidden="true">
                <Icon size={24} strokeWidth={1.5} />
              </div>
              <h3 className="hp-cp-card-title">
                {t(`pages.home.pillars.items.${index}.title`)}
              </h3>
              <p className="hp-cp-card-desc">{t(`pages.home.pillars.items.${index}.desc`)}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
