/**
 * AboutPipelineSection — /about-platform「研发方法论」5 步路径（M3）
 *
 * 讲“类药物研发路径”的方法论叙事骨架（配方设计→安全合规→实验验证→COA→学术报告），
 * 与 /innovation 页区分：此处只讲理念，不放 7 算法清单（那归 InnovationSection）。
 *
 * i18n 全部复用现有 pages.home.innovation.*（pipeline 5 步 + title 作导语标题，
 * 不新建键）。CSS 复用 hp-step-node/hp-step-dot/hp-step-arrow（HomePage.css，
 * 经 about.css 兜底），渲染参照 InnovationSection + useReveal。
 */
import { useTranslation } from 'react-i18next';
import { FlaskConical, Shield, TestTubes, FileCheck, FileText, ArrowRight } from 'lucide-react';
import { useReveal } from '../useReveal';
import '../about.css';

export function AboutPipelineSection() {
  const { t } = useTranslation();
  const ref = useReveal<HTMLElement>();
  const pipeline = [
    { icon: FlaskConical, label: t('pages.home.innovation.pipeline.design') },
    { icon: Shield, label: t('pages.home.innovation.pipeline.safety') },
    { icon: TestTubes, label: t('pages.home.innovation.pipeline.validation') },
    { icon: FileCheck, label: t('pages.home.innovation.pipeline.coa') },
    { icon: FileText, label: t('pages.home.innovation.pipeline.report') },
  ];

  return (
    <section
      ref={ref}
      id="about-methodology"
      className="hp-section"
      style={{ background: 'var(--color-primary-50, #ecfdf5)' }}
      aria-labelledby="hp-about-methodology-title"
    >
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div className="max-w-2xl mb-10">
          <span className="hp-eyebrow">{t('pages.home.innovation.eyebrow')}</span>
          <h2 id="hp-about-methodology-title" className="hp-h2">{t('pages.home.innovation.title')}</h2>
          <p className="hp-lead">{t('pages.home.innovation.lead')}</p>
        </div>

        {/* 5 步方法论路径（仅理念骨架，不含算法清单） */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-4 hp-reveal">
          {pipeline.map((step, i) => {
            const Icon = step.icon;
            return (
              <div key={step.label} className="flex items-center gap-3">
                <div className="hp-step-node">
                  <span className="hp-step-dot">{i + 1}</span>
                  <span className="inline-flex items-center gap-1.5">
                    <Icon size={16} className="text-[var(--color-primary)]" /> {step.label}
                  </span>
                </div>
                {i < pipeline.length - 1 && <ArrowRight size={16} className="hp-step-arrow hidden sm:block" />}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
