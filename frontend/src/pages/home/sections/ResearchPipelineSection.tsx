/**
 * ResearchPipelineSection — 首页「研发链路五环节」区块
 *
 * 五环节顺序固定，且 nameKey 与 pipelineDesc 下标必须一一对应：
 *   0 配方设计 / 1 安全合规 / 2 实验验证 / 3 COA 出具 / 4 学术报告
 * pipelineDesc 是本次新增的三语文案（原先 pipeline 只存环节名、没有描述）。
 * 合规口径：描述只讲流程与产出物，不含任何功效/疗效宣称。
 *
 * CSS 作用域：sections/research-pipeline.css，全部限定 #hp-main.hp-home。
 */
import { useTranslation } from 'react-i18next';
import { FlaskConical, Shield, TestTubes, FileCheck, FileText } from 'lucide-react';
import { useReveal } from '../useReveal';

const STEPS = [
  { order: 1, nameKey: 'pages.home.innovation.pipeline.design', descIndex: 0, icon: FlaskConical },
  { order: 2, nameKey: 'pages.home.innovation.pipeline.safety', descIndex: 1, icon: Shield },
  { order: 3, nameKey: 'pages.home.innovation.pipeline.validation', descIndex: 2, icon: TestTubes },
  { order: 4, nameKey: 'pages.home.innovation.pipeline.coa', descIndex: 3, icon: FileCheck },
  { order: 5, nameKey: 'pages.home.innovation.pipeline.report', descIndex: 4, icon: FileText },
] as const;

export function ResearchPipelineSection() {
  const { t } = useTranslation();
  const ref = useReveal<HTMLElement>();

  return (
    <section ref={ref} className="hp-section hp-research-pipeline" aria-labelledby="hp-rp-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div className="hp-rp-head hp-reveal">
          <span className="hp-eyebrow">{t('pages.home.innovation.eyebrow')}</span>
          <h2 id="hp-rp-title" className="hp-rp-title">
            {t('pages.home.innovation.title')}
          </h2>
        </div>

        <ol className="hp-rp-track">
          {STEPS.map(({ order, nameKey, descIndex, icon: Icon }) => (
            <li
              key={order}
              className={`hp-rp-step hp-reveal hp-reveal-delay-${((order - 1) % 3) + 1}`}
            >
              <div className="hp-rp-marker" aria-hidden="true">
                <Icon size={20} strokeWidth={1.5} />
              </div>
              {/* 序号用 data-order + ::before 渲染，不再单独占一行——
                  纵向时间轴下每多一行就是 5×30px 的额外高度。 */}
              <h3 className="hp-rp-name" data-order={String(order).padStart(2, '0')}>
                {t(nameKey)}
              </h3>
              <p className="hp-rp-desc">{t(`pages.home.innovation.pipelineDesc.${descIndex}`)}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
