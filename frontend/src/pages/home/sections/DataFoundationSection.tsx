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
import { useReveal } from '../useReveal';

const ITEM_INDEXES = [0, 1, 2, 3, 4, 5] as const;

export function DataFoundationSection() {
  const { t } = useTranslation();
  const ref = useReveal<HTMLElement>();

  return (
    <section ref={ref} className="hp-section hp-data-foundation" aria-labelledby="hp-df-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div className="hp-df-head hp-reveal">
          <span className="hp-eyebrow">{t('pages.home.dataAssets.eyebrow')}</span>
          <h2 id="hp-df-title" className="hp-df-title">
            {t('pages.home.dataAssets.title')}
          </h2>
          <p className="hp-df-lead">{t('pages.home.dataAssets.lead')}</p>
        </div>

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
      </div>
    </section>
  );
}
