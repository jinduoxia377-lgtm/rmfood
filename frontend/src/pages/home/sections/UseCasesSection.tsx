/**
 * UseCasesSection — /about-platform「适用对象」三卡（M4）
 *
 * 三类对象：配方研发机构 / 功能性食品企业 / 科研团队，各配一句典型场景。
 * 风格对齐 PillarsSection（hp-card 网格 + hp-icon-box + text-h5 标题 + useReveal）。
 *
 * i18n 消费契约键（由并行 about-i18n-seo 路新建三语，本文件不建键、不改 i18n）：
 *   pages.about.useCases.eyebrow / .title / .items.{0,1,2}.{title,desc}
 * CSS：hp-card/hp-icon-box 复用 HomePage.css（经 about.css 兜底）。
 */
import { useTranslation } from 'react-i18next';
import { FlaskConical, Factory, Microscope } from 'lucide-react';
import { useReveal } from '../useReveal';
import '../about.css';

const USE_CASE_ICONS = [FlaskConical, Factory, Microscope];

/** 序号脊竖排 section 名（接 about.css .hp-about-bignum::after{content:attr(data-label)} 钩子）。
 *  纯展示/aria-hidden 装饰，走本文件常量而非新增 i18n 键。 */
const SPINE_LABEL = '适用对象';

export function UseCasesSection() {
  const { t } = useTranslation();
  const ref = useReveal<HTMLElement>();
  const items = [0, 1, 2].map((i) => ({
    icon: USE_CASE_ICONS[i],
    title: t(`pages.about.useCases.items.${i}.title`),
    desc: t(`pages.about.useCases.items.${i}.desc`),
  }));

  return (
    <section ref={ref} id="about-use-cases" className="hp-section" aria-labelledby="hp-use-cases-title">
      <div className="hp-about-shell max-w-6xl mx-auto px-6 lg:px-8">
        <span className="hp-about-bignum" aria-hidden="true" data-label={SPINE_LABEL}>09</span>
        <div className="max-w-2xl mb-10">
          <span className="hp-eyebrow">{t('pages.about.useCases.eyebrow')}</span>
          <h2 id="hp-use-cases-title" className="hp-h2">{t('pages.about.useCases.title')}</h2>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {items.map((item, i) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className={`hp-card p-6 hp-reveal hp-reveal-delay-${i + 1}`}>
                <div className="hp-icon-box mb-4"><Icon size={24} /></div>
                <h3 className="text-h5 font-semibold mb-2" style={{ color: 'var(--text-primary)' }}>{item.title}</h3>
                <p className="text-body leading-[1.7]" style={{ color: 'var(--text-secondary)' }}>{item.desc}</p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
