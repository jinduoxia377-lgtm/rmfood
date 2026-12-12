/**
 * InnovationSection — 首页「研发创新」区块（5 步流程 + 算法引擎）
 * 从 HomePage.tsx 原样搬移；自带 useReveal。i18n key / CSS 类名 / 结构不变。
 */
import { useTranslation } from 'react-i18next';
import { FlaskConical, Shield, TestTubes, FileCheck, FileText, GitBranch, ArrowRight } from 'lucide-react';
import { useReveal } from '../useReveal';

export function InnovationSection() {
  const { t } = useTranslation();
  const ref = useReveal<HTMLElement>();
  const pipeline = [
    { icon: FlaskConical, label: t('pages.home.innovation.pipeline.design') },
    { icon: Shield, label: t('pages.home.innovation.pipeline.safety') },
    { icon: TestTubes, label: t('pages.home.innovation.pipeline.validation') },
    { icon: FileCheck, label: t('pages.home.innovation.pipeline.coa') },
    { icon: FileText, label: t('pages.home.innovation.pipeline.report') },
  ];
  const algorithms = [0, 1, 2, 3, 4, 5, 6].map((i) => t(`pages.home.innovation.algorithms.${i}`));
  return (
    <section ref={ref} id="innovation" className="hp-section" style={{ background: 'var(--color-primary-50, #ecfdf5)' }} aria-labelledby="hp-inno-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div className="max-w-2xl mb-10">
          <span className="hp-eyebrow">{t('pages.home.innovation.eyebrow')}</span>
          <h2 id="hp-inno-title" className="hp-h2">{t('pages.home.innovation.title')}</h2>
          <p className="hp-lead">
            {t('pages.home.innovation.lead')}
          </p>
        </div>

        {/* 5 步流程 */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-4 mb-10 hp-reveal">
          {pipeline.map((s, i) => {
            const Icon = s.icon;
            return (
              <div key={s.label} className="flex items-center gap-3">
                <div className="hp-step-node">
                  <span className="hp-step-dot">{i + 1}</span>
                  <span className="inline-flex items-center gap-1.5">
                    <Icon size={16} className="text-[var(--color-primary)]" /> {s.label}
                  </span>
                </div>
                {i < pipeline.length - 1 && <ArrowRight size={16} className="hp-step-arrow hidden sm:block" />}
              </div>
            );
          })}
        </div>

        {/* 算法引擎 */}
        <div className="hp-card p-6">
          <div className="flex items-center gap-2 mb-3">
            <GitBranch size={18} className="text-[var(--color-primary)]" />
            <h3 className="text-body-lg font-semibold" style={{ color: 'var(--text-primary)' }}>{t('pages.home.innovation.algorithmsHeading')}</h3>
          </div>
          <div className="flex flex-wrap gap-2">
            {algorithms.map((a) => (
              <span
                key={a}
                className="text-caption px-3 py-1.5 rounded-full"
                /* 文字色用 --color-primary 而非 --color-primary-text：
                   后者定义为「在白底上 5.24:1」，但这里底色是 --color-primary-50
                   （#ecfdf5），实测只有 3.58:1，未达 AA 4.5。换 --color-primary
                   （浅色 #047857）在 #ecfdf5 上是 5.21:1，且暗色主题自动翻转。 */
                style={{ background: 'var(--color-primary-50, #ecfdf5)', color: 'var(--color-primary, #047857)', border: '1px solid var(--color-primary-100, #d1fae5)' }}
              >
                {a}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
