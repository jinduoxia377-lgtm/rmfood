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
import '../graph-graphics.css'; // 本轨专属：网络母题图形层（覆盖 about.css 的扁条/整体 opacity）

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
        <span className="hp-about-bignum" data-label={t('pages.about.graphDepth.eyebrow')} aria-hidden="true"></span>
        <div className="max-w-2xl mb-6">
          <span className="hp-eyebrow">{t('pages.about.graphDepth.eyebrow')}</span>
          <h2 id="hp-about-graph-depth-title" className="hp-h2">{t('pages.about.graphDepth.title')}</h2>
          <p className="hp-lead">{t('pages.about.graphDepth.lead')}</p>
        </div>

        {/* 关系网络母题 —— 已从「全宽 303k px² 巨图」降级为 hairline 级装饰带。
            原渲染 ~880×342 ≈ 303,000 px²，比 Hero 签名线还大，steal 了全页 bold moment。
            现 inline 收成 maxWidth 220 / height 64 的细带（~14,000 px²，约降 21×），
            opacity .5 弱化，退为配角纹理；真实关系类型数据仍在下方卡片展示，不删模块。
            inline style 压过 graph-graphics.css 的 height:auto / opacity:1（本轨专属图形层）。 */}
        <svg
          className="hp-about-netmotif mb-5"
          viewBox="0 0 720 280"
          aria-hidden="true"
          focusable="false"
          style={{ maxWidth: 220, width: '100%', height: 64, opacity: 0.5, marginInline: 'auto' }}
        >
          <defs>
            {/* 力导向「引力井」：核心节点径向晕，制造 2D 势场纵深 */}
            <radialGradient id="netFieldGradient">
              <stop offset="0%" stopColor="var(--color-primary)" stopOpacity="0.1" />
              <stop offset="100%" stopColor="var(--color-primary)" stopOpacity="0" />
            </radialGradient>
            {/* 君节点立体渐变：顶部高光 → 主色球体 */}
            <radialGradient id="netCoreGradient" cx="38%" cy="32%" r="72%">
              <stop offset="0%" stopColor="var(--bg-canvas)" stopOpacity="0.55" />
              <stop offset="45%" stopColor="var(--color-primary)" stopOpacity="1" />
              <stop offset="100%" stopColor="var(--color-primary)" stopOpacity="1" />
            </radialGradient>
            {/* 主通路流向箭头 */}
            <marker id="netArrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
              <path d="M0,0 L8,4 L0,8 Z" fill="var(--color-primary)" />
            </marker>
          </defs>

          {/* 力导向势场 + 轨道参考环：节点被中心引力约束，非随手散布 */}
          <circle className="net-field" cx="360" cy="146" r="170" />
          <circle className="net-orbit" cx="360" cy="146" r="106" />
          <circle className="net-orbit" cx="360" cy="146" r="160" />

          {/* 六边形结构容器：君臣佐的骨架（顶点即节点锚位） */}
          <polygon
            className="net-hex"
            points="360,40 451.8,93 451.8,199 360,252 268.2,199 268.2,93"
          />

          {/* 次要关系（1px 虚线）：药材-疾病 / 药材-化合物 / 协同 / 拮抗 */}
          <g className="net-edges">
            <path className="net-edge net-edge--minor" d="M360,146 Q300,108 268.2,93" />
            <path className="net-edge net-edge--minor" d="M360,146 Q300,184 268.2,199" />
            <path className="net-edge net-edge--minor" d="M451.8,93 Q512,56 543.6,40" />
            <path className="net-edge net-edge--minor" d="M268.2,93 Q208,132 176.4,146" />
          </g>

          {/* 主通路（2.5px 实线 + 箭头）：药材→化合物→靶点，端点收进节点边以露箭头 */}
          <path className="net-main-glow" d="M387.7,130 Q411,112 434.5,103" />
          <path className="net-main-glow" d="M451.8,113 Q456,150 451.8,186.2" />
          <g className="net-edges">
            <path className="net-edge net-edge--main" d="M387.7,130 Q411,112 434.5,103" markerEnd="url(#netArrow)" />
            <path className="net-edge net-edge--main" d="M451.8,113 Q456,150 451.8,186.2" markerEnd="url(#netArrow)" />
          </g>

          {/* 关系类型微标签（等宽=可计算，克制点缀，不抢图形；复用现有 i18n 键） */}
          <text className="net-label" x="462" y="152">{t('pages.about.graphDepth.relations.compoundTargetPaths')}</text>
          <text className="net-label" x="543.6" y="28" textAnchor="middle">{t('pages.about.graphDepth.relations.synergy')}</text>
          <text className="net-label" x="176.4" y="170" textAnchor="middle">{t('pages.about.graphDepth.relations.antagonism')}</text>

          {/* 节点：君臣佐使半径 4:2.5:1.6:1，白描边收口，明度做层级 */}
          <g className="net-nodes">
            {/* 使（35% 明度）：协同/拮抗末梢，向外出枝 */}
            <circle className="net-node--shi" cx="543.6" cy="40" r="8" />
            <circle className="net-node--shi" cx="176.4" cy="146" r="8" />
            {/* 佐（60% 明度）：靶点 / 疾病，落六边形顶点 */}
            <circle className="net-node--zuo" cx="451.8" cy="199" r="12.8" />
            <circle className="net-node--zuo" cx="268.2" cy="93" r="12.8" />
            {/* 臣（紫 85% 明度）：化合物/分子，落六边形顶点 */}
            <circle className="net-node--chen" cx="451.8" cy="93" r="20" />
            {/* 君（实色 + 立体渐变）：核心药材，居六边形中心 */}
            <circle className="net-node--jun" cx="360" cy="146" r="32" />
          </g>
        </svg>

        {relations.length > 0 ? (
          <div className={restRel.length > 0 ? 'grid grid-cols-1 lg:grid-cols-6 gap-3 lg:gap-4 items-stretch' : 'grid'}>
            {/* A5 主数卡：化合物-靶点通路，44px+ 紫色 + 紫色 hairline 左边线，占半栏 */}
            <div
              className={`hp-card p-4 hp-reveal flex flex-col justify-center hp-about-graph-hero ${restRel.length > 0 ? 'lg:col-span-3' : ''}`}
            >
              <div className="hp-icon-box mb-2" style={{ width: '40px', height: '40px', color: 'var(--color-accent)' }}>
                <heroRel.icon size={20} />
              </div>
              <div className="hp-about-kpi-hero-xl">{heroRel.value}</div>
              <div className="text-body-sm mt-1.5" style={{ color: 'var(--text-secondary)' }}>{heroRel.label}</div>
            </div>
            {/* A5 从数卡：其余关系类型，24px 墨绿紧凑排布（非对称构图的小卡侧） */}
            {restRel.length > 0 && (
              <div className="lg:col-span-3 grid grid-cols-2 sm:grid-cols-3 gap-3">
                {restRel.map((r, i) => {
                  const Icon = r.icon;
                  return (
                    <div key={r.label} className={`hp-card p-3 hp-reveal hp-reveal-delay-${(i % 5) + 1}`}>
                      <div className="hp-icon-box mb-2" style={{ width: '32px', height: '32px' }}>
                        <Icon size={16} />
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
          <div className="hp-card p-4 hp-reveal">
            <p className="text-body" style={{ color: 'var(--text-secondary)' }}>
              {t('pages.about.graphDepth.noData')}
            </p>
          </div>
        )}

        <p className="text-caption mt-4" style={{ color: 'var(--text-secondary)' }}>
          {t('pages.about.graphDepth.scopeNote')}
        </p>
      </div>
    </section>
  );
}
