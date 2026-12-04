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
 * i18n：消费 pages.about.dataProvenance.*（另一路 about-new-i18n 建键，本组件不建键）。
 * CSS：hp-section/hp-eyebrow/hp-h2/hp-lead/hp-card/hp-kpi-*（HomePage.css，经 about.css 兜底）。
 */
import { useTranslation } from 'react-i18next';
import { Database, Dna, Clock, Fingerprint } from 'lucide-react';
import { useReveal } from '../useReveal';
import { useSyncStats, formatKpiNumber, formatSyncDate } from '../aboutData';
import '../about.css';

/** 数字字段缺 0/缺失时不显示 0 当卖点。 */
function fmt(n: number | undefined): string | null {
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? formatKpiNumber(n) : null;
}

export function DataProvenanceSection() {
  const { t } = useTranslation();
  const ref = useReveal<HTMLElement>();
  const stats = useSyncStats();

  const tcmsp = stats?.tcmsp;
  const dfbp = stats?.dfbp;

  const sources = [
    {
      icon: Database,
      name: t('pages.about.dataProvenance.sources.tcmsp.name'),
      desc: t('pages.about.dataProvenance.sources.tcmsp.desc'),
      count: fmt(tcmsp?.total_herbs),
      countLabel: t('pages.about.dataProvenance.sources.tcmsp.countLabel'),
      lastSync: formatSyncDate(tcmsp?.last_sync),
      snapshotId: tcmsp?.snapshot_id ?? null,
    },
    {
      icon: Dna,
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
      className="hp-section hp-about-grid-bg"
      style={{ background: 'var(--bg-surface-container, #f8fafc)' }}
      aria-labelledby="hp-about-provenance-title"
    >
      <div className="hp-about-shell max-w-6xl mx-auto px-6 lg:px-8">
        <span className="hp-about-bignum" aria-hidden="true">07</span>
        <div className="max-w-2xl mb-10">
          <span className="hp-eyebrow">{t('pages.about.dataProvenance.eyebrow')}</span>
          <h2 id="hp-about-provenance-title" className="hp-h2">{t('pages.about.dataProvenance.title')}</h2>
          <p className="hp-lead">{t('pages.about.dataProvenance.lead')}</p>
        </div>

        <div className="grid sm:grid-cols-2 gap-6">
          {sources.map((src, i) => {
            const Icon = src.icon;
            return (
              <div key={src.name} className={`hp-card p-6 hp-reveal hp-reveal-delay-${(i % 2) + 1}`}>
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <h3 className="text-h5 font-semibold" style={{ color: 'var(--text-primary)' }}>{src.name}</h3>
                    <p className="text-body-sm mt-1" style={{ color: 'var(--text-secondary)' }}>{src.desc}</p>
                  </div>
                  <Icon size={22} className="text-[var(--color-primary)] opacity-60 shrink-0" />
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

                {/* 新鲜度刻度时间轴：hairline 主线 + 均分刻度 + 主色「最近同步」当前点 */}
                <div className="hp-about-timeline" aria-hidden="true">
                  <span className="hp-about-timeline-dot" />
                </div>

                <div className="mt-4 space-y-2">
                  {/* 最近同步时点：null/无效 →「持续更新中」占位 */}
                  <div className="flex items-center gap-2 text-body-sm">
                    <Clock size={15} className="text-[var(--color-primary)] opacity-70 shrink-0" />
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
                      <Fingerprint size={15} className="text-[var(--color-accent)] opacity-70 shrink-0" />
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

        <p className="text-caption mt-6" style={{ color: 'var(--text-secondary)' }}>
          {t('pages.about.dataProvenance.scopeNote')}
        </p>
      </div>
    </section>
  );
}
