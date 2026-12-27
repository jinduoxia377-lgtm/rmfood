/**
 * AlgorithmEnginesSection — 首页「六种优化引擎 + 统一调度器」区块
 *
 * 口径（Sprint 0 统一）：6 个优化引擎 + 1 个调度层（列表第 07 项，不参与竞争）。
 * 原节标题写「七种优化引擎」，与末项「统一调度器」自相矛盾，已改。
 *
 * 文案口径：只复用既有 i18n key（pages.home.innovation.enginesTitle / lead /
 *   algorithms.0-6 与 pages.home.overview.more），本区块不新增任何 key。
 *   引擎的英文副标题、技术栈、适用场景等细节留在子页，首页只做编号清单式呈现。
 *
 * CSS 作用域：sections/algorithm-engines.css，全部限定 #hp-main.hp-home
 *   （HomePage.css 同时被 /about-platform 加载，不加 .hp-home 会污染关于页）。
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { GraphPlate, SchedulerPlate } from '../graphics/GraphPlate';
// 阶段 3-5：节骨架收敛到 SectionShell
import { SectionShell } from './SectionShell';

/** 引擎下标 0..6 与 pages.home.innovation.algorithms 数组一一对应。 */
const ENGINE_INDEXES = [0, 1, 2, 3, 4, 5, 6] as const;
/** 前 6 项是可展开解释的引擎；第 7 项是调度层，不参与竞争。 */
const ENGINE_ONLY = [0, 1, 2, 3, 4, 5] as const;

export function AlgorithmEnginesSection() {
  const { t } = useTranslation();
  /* Sprint 2：6+1 解释器。
     openEngine —— 展开「取舍」说明（点击/Enter/空格，与账本行同一套 aria-expanded 契约）；
     activeEngine —— 悬停或聚焦时高亮调度拓扑里对应的下探点（纯视觉，图是 aria-hidden 的装饰）。
     两者分开：hover 不该把内容展开（移动端会误触），展开也不该被鼠标移开就收起。 */
  const [openEngine, setOpenEngine] = useState<number | null>(null);
  const [activeEngine, setActiveEngine] = useState<number | null>(null);

  return (
    /* 设计方向 v1.0 §5.4 / P1-1：移除此节的 .hp-section-alt。
       全页底色交替原为 cp(B) → rp(A) → ae(B) → if(A) 的 A-B-A-B，
       读起来像表格行而不是「幕」。裁定只留 cp（能力支柱）与 cta（收束面板）两处，
       本节回到 --surface-page，与相邻的 rp / if 连成一段连续的「术」章。 */
    <SectionShell
      prefix="hp-ae"
      baseClass="hp-algorithm-engines"
      sectionId="hp-algorithm-engines"
      eyebrow={t('pages.home.innovation.enginesEyebrow')}
      title={t('pages.home.innovation.enginesTitle')}
      lead={t('pages.home.innovation.enginesLead')}
    >
      {/* list-style:none 在 Safari/VoiceOver 会丢掉列表语义，显式补 role="list" */}
      <ol className="hp-ae-list" role="list">
        {ENGINE_ONLY.map((i) => {
          const isOpen = openEngine === i;
          const name = t(`pages.home.innovation.algorithms.${i}`);
          return (
            <li
              key={i}
              className={`hp-ae-item hp-reveal hp-reveal-delay-${(i % 3) + 1}`}
            >
              {/* 整行是一个按钮：序号 + 引擎名 + 加减号。
                  hover 只高亮拓扑下探点（视觉），点击才展开「取舍」——
                  移动端没有 hover，若把内容绑在 hover 上，触屏读者永远看不到。 */}
              <button
                type="button"
                className="hp-ae-toggle"
                aria-expanded={isOpen}
                aria-controls={`hp-ae-note-${i}`}
                onClick={() => setOpenEngine((cur) => (cur === i ? null : i))}
                onMouseEnter={() => setActiveEngine(i)}
                onMouseLeave={() => setActiveEngine(null)}
                onFocus={() => setActiveEngine(i)}
                onBlur={() => setActiveEngine(null)}
              >
                <span className="hp-ae-index" aria-hidden="true">
                  {String(i + 1).padStart(2, '0')}
                </span>
                {/* 原为 <h3>：7 个引擎名都是纯列表项，不是分节标题。
                    做成 h3 会让读屏的「按 3 跳转」被 7 个名字填满（AX 树 26 个 heading
                    里 7 个是列表项），真正的小节标题反而被稀释。改 span 保留视觉。 */}
                <span className="hp-ae-name">{name}</span>
                <span className="hp-ae-sign" aria-hidden="true">
                  {isOpen ? '−' : '+'}
                </span>
              </button>
              {isOpen && (
                <p id={`hp-ae-note-${i}`} className="hp-ae-note">
                  <span className="hp-ae-note-label">
                    {t('pages.home.innovation.tradeoffLabel')}
                  </span>
                  {t(`pages.home.innovation.tradeoffs.${i}`)}
                </p>
              )}
            </li>
          );
        })}
        {/* 第 07 项本身就是调度层（「统一调度器 + Bandit」）：这一行的第三格
            放它编排的下游结构（1→6，不是 1→7 —— 调度器不向自己派活）。
            该行已被 layout-composition 的 :last-child 跨满两列，本来就有大片空槽，
            图版因此不新增版面，只把空槽变成收口图版。
            它不是按钮：调度层没有「取舍」可选，展开只会变成第七个引擎。 */}
        <li className="hp-ae-item hp-ae-item--meta">
          <div className="hp-ae-meta-row">
            <span className="hp-ae-index" aria-hidden="true">
              {String(ENGINE_INDEXES.length).padStart(2, '0')}
            </span>
            <span className="hp-ae-name">{t('pages.home.innovation.algorithms.6')}</span>
            <GraphPlate caption={t('pages.home.innovation.enginesFigcaption')}>
              <SchedulerPlate activeTap={activeEngine} />
            </GraphPlate>
          </div>
        </li>
      </ol>

      <Link to="/innovation" className="hp-ae-more">
        {t('pages.home.overview.more')}
        <ArrowRight size={16} aria-hidden="true" />
      </Link>
    </SectionShell>
  );
}
