/**
 * ResearchPipelineSection — 首页「研发链路五环节」区块（交互步进器）
 *
 * 2026-12 P1 深挖：从静态五步 + 一张工作台实拍，升级为可键盘操作的五步导览：
 *   - 5 个步骤是 tablist 里的 button[role=tab]，方向键 / Home / End / 点击切换；
 *   - 右侧 tabpanel 随选中步骤切换“本步产物”：输入 → 产出 → 产物形态；
 *   - 工作台实拍继续作为同一链路的系统视图，保留“数值为示例”的图注与 alt；
 *   - 不自动轮播、不编造真实业务数据；reduced-motion 下仅做即时状态切换。
 *
 * CSS 作用域：sections/research-pipeline.css + sections/layout-composition.css，
 * 全部限定 #hp-main.hp-home。
 */
import { useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { SectionShell } from './SectionShell';
import workbenchShot from '@/assets/product-workbench.webp';

const STEPS = [
  { order: 1, nameKey: 'pages.home.innovation.pipeline.design', descIndex: 0 },
  { order: 2, nameKey: 'pages.home.innovation.pipeline.safety', descIndex: 1 },
  { order: 3, nameKey: 'pages.home.innovation.pipeline.validation', descIndex: 2 },
  { order: 4, nameKey: 'pages.home.innovation.pipeline.coa', descIndex: 3 },
  { order: 5, nameKey: 'pages.home.innovation.pipeline.report', descIndex: 4 },
] as const;

export function ResearchPipelineSection() {
  const { t } = useTranslation();
  const [activeStep, setActiveStep] = useState(0);
  const trackRef = useRef<HTMLDivElement>(null);
  const active = STEPS[activeStep] ?? STEPS[0];

  function focusTab(index: number) {
    setActiveStep(index);
    const el = trackRef.current?.querySelector<HTMLButtonElement>(`#hp-rp-tab-${index + 1}`);
    el?.focus();
  }

  // 用 React 的合成事件类型而非全局 DOM KeyboardEvent：本函数挂在 button 的
  // onKeyDown 上，React 传的是 SyntheticEvent，而全局 KeyboardEvent 的
  // initKeyboardEvent/DOM_KEY_LOCATION_* 等成员并不存在，直接标注会 TS2345。
  // 函数体只用到 key 与 preventDefault()，两者在合成事件上都有。
  function onTabKeyDown(e: ReactKeyboardEvent<HTMLButtonElement>, index: number) {
    const key = String(e.key);
    if (key === 'ArrayDown' || key === 'ArrowDown') {
      e.preventDefault();
      focusTab((index + 1) % STEPS.length);
    } else if (key === 'ArrayUp' || key === 'ArrowUp') {
      e.preventDefault();
      focusTab((index - 1 + STEPS.length) % STEPS.length);
    } else if (key === 'Home') {
      e.preventDefault();
      focusTab(0);
    } else if (key === 'End') {
      e.preventDefault();
      focusTab(STEPS.length - 1);
    }
  }

  return (
    <SectionShell
      prefix="hp-rp"
      baseClass="hp-research-pipeline"
      sectionId="hp-research-pipeline"
      eyebrow={t('pages.home.innovation.eyebrow')}
      title={t('pages.home.innovation.title')}
      lead={t('pages.home.innovation.lead')}
      leadClass="hp-lead"
    >
      <div className="hp-rp-body">
        <div
          className="hp-rp-track"
          role="tablist"
          aria-label={t('pages.home.innovation.pipelineStepperAria')}
          aria-orientation="vertical"
          ref={trackRef}
        >
          {STEPS.map(({ order, nameKey, descIndex }, i) => {
            const isActive = i === activeStep;
            return (
              <button
                key={order}
                id={`hp-rp-tab-${order}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls="hp-rp-panel"
                tabIndex={isActive ? 0 : -1}
                className={`hp-rp-step${isActive ? ' hp-rp-step--active' : ''}`}
                onClick={() => setActiveStep(i)}
                onKeyDown={(e) => onTabKeyDown(e, i)}
              >
                <span className="hp-rp-marker" aria-hidden="true">
                  <span className="hp-rp-index">{String(order).padStart(2, '0')}</span>
                </span>
                <span className="hp-rp-name">{t(nameKey)}</span>
                <span className="hp-rp-desc">{t(`pages.home.innovation.pipelineDesc.${descIndex}`)}</span>
              </button>
            );
          })}
        </div>

        <div
          className="hp-rp-panel"
          id="hp-rp-panel"
          role="tabpanel"
          aria-labelledby={`hp-rp-tab-${active.order}`}
        >
          <div className="hp-rp-artifact">
            <span className="hp-rp-artifact-eyebrow">
              {t('pages.home.innovation.artifactsEyebrow')}
            </span>
            <div className="hp-rp-artifact-head">
              <span className="hp-rp-artifact-index" aria-hidden="true">
                {String(active.order).padStart(2, '0')}
              </span>
              <h3 className="hp-rp-artifact-title">{t(active.nameKey)}</h3>
            </div>
            <dl className="hp-rp-artifact-grid">
              <div>
                <dt>{t('pages.home.innovation.artifactsInput')}</dt>
                <dd>{t(`pages.home.innovation.artifacts.${activeStep}.input`)}</dd>
              </div>
              <div>
                <dt>{t('pages.home.innovation.artifactsOutput')}</dt>
                <dd>{t(`pages.home.innovation.artifacts.${activeStep}.output`)}</dd>
              </div>
              <div>
                <dt>{t('pages.home.innovation.artifactsForm')}</dt>
                <dd>{t(`pages.home.innovation.artifacts.${activeStep}.form`)}</dd>
              </div>
            </dl>
          </div>

          <figure className="hp-plate hp-reveal">
            <figcaption className="hp-plate-caption">
              {t('pages.home.innovation.plateCaption')}
            </figcaption>
            <img
              src={workbenchShot}
              alt={t('pages.home.innovation.plateAlt')}
              width={1920}
              height={1156}
              loading="lazy"
              decoding="async"
              fetchPriority="low"
            />
          </figure>
        </div>
      </div>
    </SectionShell>
  );
}
