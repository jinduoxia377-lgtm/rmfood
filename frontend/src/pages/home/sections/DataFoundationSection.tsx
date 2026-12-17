/**
 * DataFoundationSection — 首页「数据底座」区块（6 类权威数据源）
 *
 * 内容口径：全部复用 pages.home.dataAssets.*（三语已有文案，本区块不新增 key）。
 *   数值 612 / 11,660 / 1,215 / 106 / 1,724 / 3 均取自既有已合规审计文案。
 *   其中 Neo4j 的 1,215 对应后端 GET /api/v1/databases/sync/stats 的
 *   knowledge_graph.graph_node_count（实测 1,215 节点 / 2,477 边），
 *   而不是 total_nodes（9,248，含肽/蛋白/食物全量计数）——两个口径不可混用。
 *
 * CSS 作用域：sections/data-foundation.css，全部限定 #hp-main.hp-home。
 *   HomePage.css 同时被 AboutPlatformPage 加载，不加 .hp-home 会污染关于页。
 */
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
// 阶段 3-5：节骨架收敛到 SectionShell
import { SectionShell } from './SectionShell';

const ITEM_INDEXES = [0, 1, 2, 3, 4, 5] as const;

export function DataFoundationSection() {
  const { t } = useTranslation();

  return (
    <SectionShell
      prefix="hp-df"
      baseClass="hp-data-foundation"
      sectionId="hp-data-foundation"
      eyebrow={t('pages.home.dataAssets.eyebrow')}
      title={t('pages.home.dataAssets.title')}
      lead={t('pages.home.dataAssets.lead')}
    >
      {/* P2-4 · 删除「四栏 · 六记号」图版（设计方向 v1.0 §5.5）。
          原状：本图把下方 6 格数字表的**同 6 项**按「数据形态」重排成 4 栏，
          再画 6 个等半径记号。问题不是「图不好」，而是同一批事实被编码了两次
          （图版 + 数字表），读者要在两套空间组织之间做映射才能确认
          「这 6 个是一回事」—— 而映射本身不产生任何新信息。
          §5.5 原文「删四栏图版（与账本同 6 项双编码）」即指此处。
          实测：该区块 1129px → 删后约 640px，是全页最大的一次单点减重。
          ⚠️ 图版原本承载的三条语义（记号=1 项 / 无共同分母 / 不画汇流边）
             随 DOM 一并消失；它们本就写在图注文字里，不靠图形兜底。 */}
      <ul className="hp-df-grid">
          {ITEM_INDEXES.map((i) => (
            <li key={i} className={`hp-df-card hp-reveal hp-reveal-delay-${(i % 3) + 1}`}>
              <p className="hp-df-value">
                <span className="hp-df-num">{t(`pages.home.dataAssets.items.${i}.value`)}</span>
                <span className="hp-df-unit">{t(`pages.home.dataAssets.items.${i}.unit`)}</span>
              </p>
              <p className="hp-df-label">{t(`pages.home.dataAssets.items.${i}.label`)}</p>
              <p className="hp-df-desc">{t(`pages.home.dataAssets.items.${i}.desc`)}</p>
            </li>
          ))}
        </ul>
        {/* 阶段 2-5 / 2-6：从「数字」升级为「可核证据」。
            改前这一节只有 6 个数，读者无法判断它们凭什么可信、会不会过期，
            也没有任何链接通往完整的口径说明。这里补上分级原则 + 通往关于页的入口，
            但不抄具体的 3,595 / 505 / 7,560 —— 那是接口实时值，抄来即过期。 */}
        <p className="hp-df-grading hp-reveal">
          {t('pages.home.dataAssets.gradingNote')}{' '}
          <Link to="/about-platform" className="hp-df-grading__link">
            {t('pages.home.dataAssets.gradingLink')}
          </Link>
        </p>
    </SectionShell>
  );
}
