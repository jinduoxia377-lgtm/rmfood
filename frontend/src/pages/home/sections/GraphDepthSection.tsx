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

  // 关系类型计数（0/缺失 → 隐藏该徽标）。hero 标记「化合物-靶点通路」这一最「分子/可计算」语义，
  // 作为 A5 非对称构图的主数（44px+ 紫）；其余为紧凑从数。
  const relations = [
    { icon: Handshake, value: fmt(kg?.synergy_count), label: t('pages.about.graphDepth.relations.synergy'), hero: false },
    { icon: Scale, value: fmt(kg?.antagonism_count), label: t('pages.about.graphDepth.relations.antagonism'), hero: false },
    { icon: Route, value: fmt(kg?.compound_target_paths), label: t('pages.about.graphDepth.relations.compoundTargetPaths'), hero: true },
    { icon: Link2, value: fmt(kg?.herb_interactions), label: t('pages.about.graphDepth.relations.herbInteractions'), hero: false },
    { icon: Stethoscope, value: fmt(kg?.total_diseases), label: t('pages.about.graphDepth.relations.diseases'), hero: false },
    { icon: Apple, value: fmt(kg?.total_foods), label: t('pages.about.graphDepth.relations.foods'), hero: false },
  ].filter((r) => r.value !== null); // 缺 0/缺失 → 隐藏徽标

  // A5 非对称构图：1 个最大关系数(44px+ 紫色)占半栏 + 其余 5 个 24px 紧凑从数
  const heroRel = relations.find((r) => r.hero) ?? relations[0];
  const restRel = relations.filter((r) => r !== heroRel);

  return (
    <section ref={ref} id="about-graph-depth" className="hp-section hp-about-grid-bg hp-about-section--compact" aria-labelledby="hp-about-graph-depth-title">
      <div className="hp-about-shell max-w-6xl mx-auto px-6 lg:px-8">
        <span className="hp-about-bignum" aria-hidden="true">08</span>
        <div className="max-w-2xl mb-10">
          <span className="hp-eyebrow">{t('pages.about.graphDepth.eyebrow')}</span>
          <h2 id="hp-about-graph-depth-title" className="hp-h2">{t('pages.about.graphDepth.title')}</h2>
          <p className="hp-lead">{t('pages.about.graphDepth.lead')}</p>
        </div>

        {/* 关系网络图元：低对比「六节点 + 连线」，呼应图谱主题。
            轨道B 升级——把网络锚定在一枚六边形（本草×分子共享几何母题）上，
            中心节点=君（最大绿实心），主靶点=臣（紫），其余=佐使（递减）；
            绿=本草节点 / 紫=分子靶点，双色语义与全页一致。stroke 继承 .hp-about-netmotif。 */}
        <svg className="hp-about-netmotif mb-8" viewBox="0 0 600 72" aria-hidden="true" focusable="false">
          {/* 六边形锚（围绕中心君节点，本草×分子共享母题） */}
          <polygon
            points={[0, 60, 120, 180, 240, 300].map((d) => {
              const a = (Math.PI / 180) * (d - 30);
              return `${(280 + 26 * Math.cos(a)).toFixed(1)},${(44 + 26 * Math.sin(a)).toFixed(1)}`;
            }).join(' ')}
            fill="none"
            stroke="var(--color-primary)"
            strokeWidth="1.2"
            opacity="0.9"
          />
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
            {/* 君：中心核心，最大，绿实心（本草根基） */}
            <circle cx="280" cy="44" r="9" fill="var(--color-primary)" />
            {/* 臣：主靶点/活性位点，次大，紫实心（分子） */}
            <circle cx="390" cy="22" r="7.5" fill="var(--color-accent)" />
            {/* 佐：次级，绿紫各一 */}
            <circle cx="170" cy="18" r="6.5" fill="var(--color-primary)" />
            <circle cx="470" cy="50" r="6" fill="var(--color-accent)" />
            {/* 使：更小，低对比 */}
            <circle cx="60" cy="36" r="5" fill="var(--color-primary)" />
            <circle cx="545" cy="26" r="5" fill="var(--color-accent)" />
          </g>
        </svg>

        {relations.length > 0 ? (
          <div className={restRel.length > 0 ? 'grid grid-cols-1 lg:grid-cols-6 gap-4 lg:gap-6 items-stretch' : 'grid'}>
            {/* A5 主数卡：化合物-靶点通路，44px+ 紫色 + 紫色 hairline 左边线，占半栏 */}
            <div
              className={`hp-card p-6 hp-reveal flex flex-col justify-center hp-about-graph-hero ${restRel.length > 0 ? 'lg:col-span-3' : ''}`}
            >
              <div className="hp-icon-box mb-3" style={{ width: '44px', height: '44px', color: 'var(--color-accent)' }}>
                <heroRel.icon size={22} />
              </div>
              <div className="hp-about-kpi-hero-xl">{heroRel.value}</div>
              <div className="text-body-sm mt-2" style={{ color: 'var(--text-secondary)' }}>{heroRel.label}</div>
            </div>
            {/* A5 从数卡：其余关系类型，24px 墨绿紧凑排布（非对称构图的小卡侧） */}
            {restRel.length > 0 && (
              <div className="lg:col-span-3 grid grid-cols-2 sm:grid-cols-3 gap-4">
                {restRel.map((r, i) => {
                  const Icon = r.icon;
                  return (
                    <div key={r.label} className={`hp-card p-4 hp-reveal hp-reveal-delay-${(i % 5) + 1}`}>
                      <div className="hp-icon-box mb-3" style={{ width: '40px', height: '40px' }}>
                        <Icon size={20} />
                      </div>
                      <div className="hp-about-kpi-tiny">{r.value}</div>
                      <div className="text-caption mt-1" style={{ color: 'var(--text-secondary)' }}>{r.label}</div>
                    </div>
                  );
                })}
              </div>
            )}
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
