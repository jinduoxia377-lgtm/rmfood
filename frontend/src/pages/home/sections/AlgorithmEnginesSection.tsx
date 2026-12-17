/**
 * AlgorithmEnginesSection — 首页「七种优化引擎」区块
 *
 * 文案口径：只复用既有 i18n key（pages.home.innovation.enginesTitle / lead /
 *   algorithms.0-6 与 pages.home.overview.more），本区块不新增任何 key。
 *   引擎的英文副标题、技术栈、适用场景等细节留在子页，首页只做编号清单式呈现。
 *
 * CSS 作用域：sections/algorithm-engines.css，全部限定 #hp-main.hp-home
 *   （HomePage.css 同时被 /about-platform 加载，不加 .hp-home 会污染关于页）。
 */
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { GraphPlate, SchedulerPlate } from '../graphics/GraphPlate';
// 阶段 3-5：节骨架收敛到 SectionShell
import { SectionShell } from './SectionShell';

/** 引擎下标 0..6 与 pages.home.innovation.algorithms 数组一一对应。 */
const ENGINE_INDEXES = [0, 1, 2, 3, 4, 5, 6] as const;

export function AlgorithmEnginesSection() {
  const { t } = useTranslation();

  return (
    /* 设计方向 v1.0 §5.4 / P1-1：移除此节的 .hp-section-alt。
       全页底色交替原为 cp(B) → rp(A) → ae(B) → if(A) 的 A-B-A-B，
       读起来像表格行而不是「幕」。裁定只留 cp（能力支柱）与 cta（收束面板）两处，
       本节回到 --surface-page，与相邻的 rp / if 连成一段连续的「术」章。 */
    <SectionShell
      prefix="hp-ae"
      baseClass="hp-algorithm-engines"
      eyebrow={t('pages.home.innovation.enginesEyebrow')}
      title={t('pages.home.innovation.enginesTitle')}
      lead={t('pages.home.innovation.enginesLead')}
    >
      {/* list-style:none 在 Safari/VoiceOver 会丢掉列表语义，显式补 role="list" */}
      <ol className="hp-ae-list" role="list">
          {ENGINE_INDEXES.map((i) => (
            <li
              key={i}
              className={`hp-ae-item hp-reveal hp-reveal-delay-${(i % 3) + 1}${
                i === 6 ? ' hp-ae-item--meta' : ''
              }`}
            >
              <span className="hp-ae-index" aria-hidden="true">
                {String(i + 1).padStart(2, '0')}
              </span>
              {/* 原为 <h3>：7 个引擎名都是纯列表项，不是分节标题。
                  做成 h3 会让读屏的「按 3 跳转」被 7 个名字填满（AX 树 26 个 heading
                  里 7 个是列表项），真正的小节标题反而被稀释。改 span 保留视觉。 */}
              <span className="hp-ae-name">{t(`pages.home.innovation.algorithms.${i}`)}</span>
              {/* 第 07 项本身就是调度层（「统一调度器 + Bandit」）：这一行的第三格
                  放它编排的下游结构（1→6，不是 1→7 —— 调度器不向自己派活）。
                  该行已被 layout-composition 的 :last-child 跨满两列，本来就有大片空槽，
                  图版因此不新增版面，只把空槽变成收口图版。 */}
              {i === 6 && (
                <GraphPlate caption={t('pages.home.innovation.enginesFigcaption')}>
                  <SchedulerPlate />
                </GraphPlate>
              )}
            </li>
          ))}
      </ol>

      <Link to="/innovation" className="hp-ae-more">
        {t('pages.home.overview.more')}
        <ArrowRight size={16} aria-hidden="true" />
      </Link>
    </SectionShell>
  );
}
