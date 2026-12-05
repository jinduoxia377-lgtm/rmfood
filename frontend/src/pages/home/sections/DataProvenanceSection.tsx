/**
 * DataProvenanceSection — /about-platform「数据来源与新鲜度」区块（接 sync/stats 的 tcmsp/dfbp）
 *
 * 独有内容：用从未公开展示过的 GET /api/v1/databases/sync/stats，展示 TCMSP / DFBP 两源
 * 的最近同步时点（last_sync → 日期）、记录数、快照 ID，佐证数据底座的可追溯与新鲜度。
 *
 * 数据纪律（抄 DataAssetsSection 降级语义，绝不 hang）：
 *   - 复用 aboutData.useSyncStats()（一次调用，tcmsp/dfbp/knowledge_graph 三 section 共用）。
 *   - 字段缺失 → 隐藏对应行（记录数 0/缺失不显示 0 当卖点）；last_sync 为 null/无效 →
 *     回落 i18n「持续更新中」占位（不带伪造日期）；快照 ID 缺失 → 隐藏该行。
 *   - label/unit/desc 一律 t()（项目铁律：后端只回数字/时间戳/快照 ID）。
 *
 * 品牌化（美术总监 P1/P2）：
 *   - 图标全部换成 components/brand/icons.tsx 定制品牌图标（本草×分子同语言），弃用 lucide。
 *   - 新鲜度时间轴从 1px「带刻度分割线」重做为 3px 圆角轨道 + 长中短三级刻度 + 渐隐历史点
 *     + 双层 halo 当前点 + 引线挂 mono 真实同步日期（见 data-graphics.css D3）。
 *
 * i18n：消费 pages.about.dataProvenance.*（另一路 about-new-i18n 建键，本组件不建键）。
 * CSS：hp-* 骨架（HomePage.css / about.css 兜底）+ brand-icons.css + data-graphics.css。
 */
import { useTranslation } from 'react-i18next';
import { useReveal } from '../useReveal';
import { useSyncStats, formatKpiNumber, formatSyncDate } from '../aboutData';
import {
  HexLeafIcon,
  PeptideChainIcon,
  TimelineFreshIcon,
  CrackleIcon,
} from '../../../components/brand/icons';
import '../../../components/brand/brand-icons.css';
import '../data-graphics.css';
import '../about.css';

/** 序号脊竖排 section 名（接 about.css .hp-about-bignum::after{content:attr(data-label)} 钩子）。
 *  纯展示/aria-hidden 装饰，走本文件常量而非新增 i18n 键。 */
const SPINE_LABEL = '数据来源';

/** 数字字段缺 0/缺失时不显示 0 当卖点。 */
function fmt(n: number | undefined): string | null {
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? formatKpiNumber(n) : null;
}

/**
 * D3 真时间轴（纯装饰，aria-hidden）：
 * 3px 圆角轨道 + 长中短三级刻度 + 渐隐历史点 + 双层 halo 当前点 + 引线挂 mono 真实日期。
 * lastSync 为 null/无效 → is-ongoing：只留轨道+刻度，不画进度/当前点（诚实降级，不伪造时点）。
 */
function FreshnessTimeline({ lastSync }: { lastSync: string | null }) {
  return (
    <div
      className={`hp-dpv-timeline${lastSync ? '' : ' is-ongoing'}`}
      aria-hidden="true"
    >
      <div className="hp-dpv-track">
        <div className="hp-dpv-progress" />
      </div>
      {/* 长中短三级刻度（年/月/日粒度） */}
      <div className="hp-dpv-ticks" />
      {/* 渐隐历史同步点（由大到小、由深到浅） */}
      <span className="hp-dpv-node n1" />
      <span className="hp-dpv-node n2" />
      <span className="hp-dpv-node n3" />
      {/* 当前点（双层 halo）+ 极短引线 + mono 真实同步日期 */}
      <span className="hp-dpv-now" />
      <span className="hp-dpv-leader" />
      {lastSync && <span className="hp-dpv-date">{lastSync}</span>}
    </div>
  );
}

export function DataProvenanceSection() {
  const { t } = useTranslation();
  const ref = useReveal<HTMLElement>();
  const stats = useSyncStats();

  const tcmsp = stats?.tcmsp;
  const dfbp = stats?.dfbp;

  // 品牌图标映射（本草×分子同语言）：TCMSP(本草系统药理学)=HexLeaf；DFBP(肽库)=PeptideChain；
  // 最近同步=TimelineFresh；快照指纹=Crackle(东方几何指纹)。
  const sources = [
    {
      Icon: HexLeafIcon,
      name: t('pages.about.dataProvenance.sources.tcmsp.name'),
      desc: t('pages.about.dataProvenance.sources.tcmsp.desc'),
      count: fmt(tcmsp?.total_herbs),
      countLabel: t('pages.about.dataProvenance.sources.tcmsp.countLabel'),
      lastSync: formatSyncDate(tcmsp?.last_sync),
      snapshotId: tcmsp?.snapshot_id ?? null,
    },
    {
      Icon: PeptideChainIcon,
      name: t('pages.about.dataProvenance.sources.dfbp.name'),
      desc: t('pages.about.dataProvenance.sources.dfbp.desc'),
      count: fmt(dfbp?.total_peptides),
      countLabel: t('pages.about.dataProvenance.sources.dfbp.countLabel'),
      lastSync: formatSyncDate(dfbp?.last_sync),
      snapshotId: dfbp?.snapshot_id ?? null,
    },
  ];

  return (
    <section
      ref={ref}
      id="about-provenance"
      className="hp-section hp-about-section--compact hp-about-grid-bg"
      style={{ background: 'var(--bg-surface-container, #f8fafc)' }}
      aria-labelledby="hp-about-provenance-title"
    >
      <div className="hp-about-shell max-w-6xl mx-auto px-6 lg:px-8">
        <span className="hp-about-bignum" aria-hidden="true" data-label={SPINE_LABEL}></span>
        <div className="max-w-2xl mb-6">
          <span className="hp-eyebrow">{t('pages.about.dataProvenance.eyebrow')}</span>
          <h2 id="hp-about-provenance-title" className="hp-h2">{t('pages.about.dataProvenance.title')}</h2>
          <p className="hp-lead">{t('pages.about.dataProvenance.lead')}</p>
        </div>

        {/* 承幕从 band：两源（TCMSP/DFBP）收成一条窄带。相对 Evidence 主角降权——
            更紧的内距(p-5)、更小的时间轴纵向占位，让承幕整体从「三段满宽对账单」收成
            「1 主角 + 2 窄从 band」的 feature-spread。真实数据/交互全保留。 */}
        <div className="grid sm:grid-cols-2 gap-4">
          {sources.map((src, i) => {
            const { Icon } = src;
            return (
              <div key={src.name} className={`hp-card p-5 hp-reveal hp-reveal-delay-${(i % 2) + 1}`}>
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <h3 className="text-h5 font-semibold" style={{ color: 'var(--text-primary)' }}>{src.name}</h3>
                    <p className="text-body-sm mt-1" style={{ color: 'var(--text-secondary)' }}>{src.desc}</p>
                  </div>
                  {/* 定制品牌图标：尺寸 20 档、opacity 0.7 档 */}
                  <Icon className="bi bi-20 bi-op-70 shrink-0" style={{ color: 'var(--color-primary)' }} />
                </div>

                {/* 记录数（0/缺失 → 隐藏，不显示 0 当卖点） */}
                {src.count !== null && (
                  <div className="flex items-baseline gap-2">
                    {/* A5：首源(TCMSP)记录数为主数 44px 紫；次源(DFBP)为从数 32px 墨绿 */}
                    <span className={i === 0 ? 'hp-about-kpi-hero' : 'hp-about-kpi-sub'}>{src.count}</span>
                    <span className="text-body-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                      {src.countLabel}
                    </span>
                  </div>
                )}

                {/* D3 真时间轴（收进窄从 band：外层负边距吃掉 CSS 默认纵向留白，压缩占位） */}
                <div style={{ marginBlock: '-0.5rem' }}>
                  <FreshnessTimeline lastSync={src.lastSync} />
                </div>

                <div className="mt-3 space-y-1.5">
                  {/* 最近同步时点：null/无效 →「持续更新中」占位 */}
                  <div className="flex items-center gap-2 text-body-sm">
                    <TimelineFreshIcon className="bi bi-16 bi-op-70 shrink-0" style={{ color: 'var(--color-primary)' }} />
                    <span style={{ color: 'var(--text-secondary)' }}>
                      {t('pages.about.dataProvenance.labels.lastSync')}
                    </span>
                    <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                      {src.lastSync ?? t('pages.about.dataProvenance.labels.ongoing')}
                    </span>
                  </div>
                  {/* 快照 ID（缺失 → 隐藏整行） */}
                  {src.snapshotId && (
                    <div className="flex items-center gap-2 text-body-sm">
                      <CrackleIcon className="bi bi-16 bi-op-70 shrink-0" style={{ color: 'var(--color-accent)' }} />
                      <span style={{ color: 'var(--text-secondary)' }}>
                        {t('pages.about.dataProvenance.labels.snapshot')}
                      </span>
                      {/* A4：快照 ID=数据指纹=可计算语义，紫色 + 等宽（mono=现代科学） */}
                      <span className="font-mono" style={{ color: 'var(--color-accent)', wordBreak: 'break-all' }}>
                        {src.snapshotId}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <p className="text-caption mt-4" style={{ color: 'var(--text-secondary)' }}>
          {t('pages.about.dataProvenance.scopeNote')}
        </p>
      </div>
    </section>
  );
}
