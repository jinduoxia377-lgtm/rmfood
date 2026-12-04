/**
 * GraphDepthSection — /about-platform「图谱关系深度」区块（接 sync/stats 的 knowledge_graph）
 *
 * 独有内容：用从未公开展示过的 GET /api/v1/databases/sync/stats 的 knowledge_graph 子对象，
 * 展示图谱「关系类型」计数——协同 / 拮抗 / 化合物-靶点通路 / 配伍关系 / 疾病 / 食材。
 * 与 M2 统计条（节点总数）区分：本区块是「关系/通路」深度，scopeNote 明确口径。
 *
 * 数据纪律（抄 DataAssetsSection 降级语义，绝不 hang）：
 *   - 复用 aboutData.useSyncStats()（与 DataProvenanceSection 共用一次调用，不重复请求）。
 *   - 数据 null / 字段缺失 / 0 → 隐藏该徽标（不显示 0 当卖点）；全缺 → 仅留导语 + 静态 scopeNote。
 *   - label/unit/desc 一律 t()（项目铁律：后端只回数字）。
 *
 * i18n：消费 pages.about.graphDepth.*（另一路 about-new-i18n 建键，本组件不建键）。
 * CSS：hp-section/hp-eyebrow/hp-h2/hp-lead/hp-card/hp-kpi-*（HomePage.css，经 about.css 兜底）。
 */
import { useTranslation } from 'react-i18next';
import { Handshake, Scale, Route, Link2, Stethoscope, Apple } from 'lucide-react';
import { useReveal } from '../useReveal';
import { useSyncStats, formatKpiNumber } from '../aboutData';
import '../about.css';

/** 数字字段缺 0/缺失时不显示 0 当卖点。 */
function fmt(n: number | undefined): string | null {
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? formatKpiNumber(n) : null;
}

export function GraphDepthSection() {
  const { t } = useTranslation();
  const ref = useReveal<HTMLElement>();
  const stats = useSyncStats();
  const kg = stats?.knowledge_graph;

  // 关系类型计数（0/缺失 → 隐藏该徽标）
  const relations = [
    { icon: Handshake, value: fmt(kg?.synergy_count), label: t('pages.about.graphDepth.relations.synergy') },
    { icon: Scale, value: fmt(kg?.antagonism_count), label: t('pages.about.graphDepth.relations.antagonism') },
    { icon: Route, value: fmt(kg?.compound_target_paths), label: t('pages.about.graphDepth.relations.compoundTargetPaths') },
    { icon: Link2, value: fmt(kg?.herb_interactions), label: t('pages.about.graphDepth.relations.herbInteractions') },
    { icon: Stethoscope, value: fmt(kg?.total_diseases), label: t('pages.about.graphDepth.relations.diseases') },
    { icon: Apple, value: fmt(kg?.total_foods), label: t('pages.about.graphDepth.relations.foods') },
  ].filter((r) => r.value !== null); // 缺 0/缺失 → 隐藏徽标

  return (
    <section ref={ref} id="about-graph-depth" className="hp-section hp-about-grid-bg hp-about-section--compact" aria-labelledby="hp-about-graph-depth-title">
      <div className="hp-about-shell max-w-6xl mx-auto px-6 lg:px-8">
        <span className="hp-about-bignum" aria-hidden="true">08</span>
        <div className="max-w-2xl mb-10">
          <span className="hp-eyebrow">{t('pages.about.graphDepth.eyebrow')}</span>
          <h2 id="hp-about-graph-depth-title" className="hp-h2">{t('pages.about.graphDepth.title')}</h2>
          <p className="hp-lead">{t('pages.about.graphDepth.lead')}</p>
        </div>

        {/* 关系网络图元：低对比「六节点 + 连线」，呼应图谱主题（复用 StoryMotif network 手法） */}
        <svg className="hp-about-netmotif mb-8" viewBox="0 0 600 72" aria-hidden="true" focusable="false">
          <g>
            <line x1="60" y1="36" x2="170" y2="18" />
            <line x1="170" y1="18" x2="280" y2="44" />
            <line x1="280" y1="44" x2="390" y2="22" />
            <line x1="390" y1="22" x2="470" y2="50" />
            <line x1="470" y1="50" x2="545" y2="26" />
            <line x1="60" y1="36" x2="280" y2="44" />
            <line x1="280" y1="44" x2="470" y2="50" />
            <line x1="170" y1="18" x2="390" y2="22" />
          </g>
          <g>
            <circle cx="60" cy="36" r="7" />
            <circle cx="170" cy="18" r="6" />
            <circle cx="280" cy="44" r="8" />
            <circle cx="390" cy="22" r="6" />
            <circle cx="470" cy="50" r="7" />
            <circle cx="545" cy="26" r="6" />
          </g>
        </svg>

        {relations.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {relations.map((r, i) => {
              const Icon = r.icon;
              return (
                <div key={r.label} className={`hp-card p-4 hp-reveal hp-reveal-delay-${(i % 6) + 1}`}>
                  <div className="hp-icon-box mb-3" style={{ width: '40px', height: '40px' }}>
                    <Icon size={20} />
                  </div>
                  <div className="hp-kpi-value" style={{ fontSize: 'var(--text-h3, 1.5rem)' }}>{r.value}</div>
                  <div className="text-caption mt-1" style={{ color: 'var(--text-secondary)' }}>{r.label}</div>
                </div>
              );
            })}
          </div>
        ) : (
          // 全缺：仅留静态导语，不带任何伪造数字
          <div className="hp-card p-6 hp-reveal">
            <p className="text-body" style={{ color: 'var(--text-secondary)' }}>
              {t('pages.about.graphDepth.noData')}
            </p>
          </div>
        )}

        <p className="text-caption mt-6" style={{ color: 'var(--text-secondary)' }}>
          {t('pages.about.graphDepth.scopeNote')}
        </p>
      </div>
    </section>
  );
}
