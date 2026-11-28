/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * 数据管理 Tab — Phase 3 深度完善版
 * - 分类进度条兼容字典格式（与categoryData同样修复）
 * - 快照历史记录（带时间线）
 * - 知识图谱概览统计
 * - 同步进度动画
 */
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { databaseApi } from '@/api/database'
import {
  Button, Badge, Card,
} from '@/components/ui'
import {
  RefreshCw, Database, Activity, Layers, Clock, TrendingUp,
  BarChart2,
} from 'lucide-react'

// 知识图谱概览节点类型 label 的 i18n key 后缀（运行时由 t() 解析）
const SYNC_NODES_PREFIX = 'pages.database.sync.nodes.'

// ─── 兼容字典/数组格式的进度条渲染 ───
function CategoryProgressBar({
  raw,
  total,
  color = 'bg-[var(--color-primary-container)]',
}: {
  raw: any
  total: number
  color?: string
}) {
  if (!raw) return null
  let entries: [string, number][] = []
  if (Array.isArray(raw)) {
    entries = raw.map((c: any) => [c.category || c.name, typeof c.count === 'number' ? c.count : 0])
  } else if (typeof raw === 'object') {
    entries = Object.entries(raw as Record<string, number>)
  }
  return (
    <div className="mt-[var(--space-apple-sm)] space-y-1.5">
      {entries.slice(0, 6).map(([name, count]: [string, any]) => (
        <div key={name} className="flex items-center gap-2 text-xs">
          <span className="w-20 text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] truncate">{name}</span>
          <div className="flex-1 h-1.5 bg-[rgba(148,163,184,0.12)] rounded-[var(--radius-pill)] overflow-hidden">
            <div className={`h-full ${color} rounded-[var(--radius-pill)] transition-all duration-700`}
              style={{ width: `${total > 0 ? (Number(count) / total) * 100 : 0}%` }} />
          </div>
          <span className="w-6 text-right font-mono text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)]">{count}</span>
        </div>
      ))}
    </div>
  )
}

export default function SyncTab({
  stats,
  isSyncing,
  onSyncHerbs,
  onSyncPeptides,
  lastHerbSync,
  lastPeptideSync,
}: {
  stats: any
  isSyncing: boolean
  onSyncHerbs: () => void
  onSyncPeptides: () => void
  lastHerbSync: any
  lastPeptideSync: any
}) {
  const { t } = useTranslation();
  const snapshotsQuery = useQuery({
    queryKey: ['db-snapshots'],
    queryFn: () => databaseApi.listSnapshots(),
  })

  const isSyncingHerbs = isSyncing
  const isSyncingPeptides = isSyncing

  const tcmspTotal = stats?.tcmsp?.total_herbs ?? 0
  const dfbpTotal = stats?.dfbp?.total_peptides ?? 0

  return (
    <div className="space-y-6">
      {/* 同步进度条 */}
      {isSyncing && (
        <div className="card p-[var(--space-apple-md)] border-[var(--color-primary-border)] dark:border-[var(--color-primary)] bg-[var(--color-primary-container)]/40 dark:bg-[var(--color-primary-container)]/20 animate-pulse">
          <div className="flex items-center gap-[var(--space-apple-sm)]">
            <RefreshCw className="w-5 h-5 text-[var(--color-primary-text)] animate-spin" />
            <span className="text-sm text-[var(--color-primary-text)] font-medium">
              {isSyncingHerbs ? t('pages.database.sync.syncingHerbs') : t('pages.database.sync.syncingPeptides')}
            </span>
          </div>
          <div className="mt-2 h-1.5 bg-[var(--color-primary-container)] dark:bg-[var(--color-primary-container)]/30 rounded-[var(--radius-pill)] overflow-hidden">
            <div className="h-full bg-[var(--color-primary-container)] rounded-[var(--radius-pill)] animate-pulse" style={{ width: '60%' }} />
          </div>
        </div>
      )}

      {/* 数据源状态 */}
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-6">
        {/* TCMSP */}
        <Card className="p-5">
          <div className="flex items-center justify-between mb-[var(--space-apple-sm)]">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-[var(--radius-Apple-sm)] bg-[var(--color-primary-container)] dark:bg-[var(--color-primary-container)]/30 flex items-center justify-center">
                <Database className="w-4 h-4 text-[var(--color-primary-text)]" />
              </div>
              <h3 className="font-bold text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))]">{t('pages.database.sync.tcmspTitle')}</h3>
            </div>
            <Badge variant="primary" size="sm">{stats?.tcmsp?.kb_total ?? 0} {t('pages.database.sync.kbUnit')}</Badge>
          </div>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between py-1.5 border-b border-[var(--border-subtle,rgba(0,0,0,0.06))]">
              <span className="text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)]">{t('pages.database.sync.localDb')}</span>
              <strong className="text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))] font-mono">{tcmspTotal} {t('pages.database.sync.unitRecords')}</strong>
            </div>
            <div className="flex justify-between py-1.5 border-b border-[var(--border-subtle,rgba(0,0,0,0.06))]">
              <span className="text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)]">{t('pages.database.sync.foodHomology')}</span>
              <strong className="text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))] font-mono">{stats?.tcmsp?.food_homology_count ?? 0} {t('pages.database.sync.unitKind')}</strong>
            </div>
            <div className="flex justify-between py-1.5">
              <span className="text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)]">{t('pages.database.sync.lastSync')}</span>
              <span className="text-xs font-mono text-[var(--text-muted,#9A9A9F)]">
                {stats?.tcmsp?.last_sync
                  ? new Date(stats.tcmsp.last_sync).toLocaleString('zh-CN')
                  : t('pages.database.sync.notSynced')}
              </span>
            </div>
          </div>
          <CategoryProgressBar raw={stats?.tcmsp?.categories} total={tcmspTotal} color="bg-[var(--color-primary-container)]" />
          <Button variant="primary" className="mt-[var(--space-apple-md)] w-full gap-1.5" onClick={onSyncHerbs} disabled={isSyncingHerbs}>
            <RefreshCw className={`w-4 h-4 ${isSyncingHerbs ? 'animate-spin' : ''}`} />
            {isSyncingHerbs ? t('pages.database.sync.syncing') : t('pages.database.sync.syncHerbs')}
          </Button>
          {lastHerbSync && (
            <div className="mt-2 p-[var(--space-apple-sm)] bg-[var(--color-primary-container)]/60 dark:bg-[var(--color-primary-container)]/20 rounded-[var(--radius-Apple-sm)] text-xs text-[var(--color-primary-text)] border border-[var(--color-primary-border)] dark:border-primary-900/30">
              <div className="font-semibold mb-1">{t('pages.database.sync.syncComplete')}</div>
              <div className="flex gap-4">
                <span>{t('pages.database.sync.added')} <strong>{lastHerbSync.inserted}</strong></span>
                <span>{t('pages.database.sync.updated')} <strong>{lastHerbSync.updated}</strong></span>
                <span>{t('pages.database.sync.kbUnit')} <strong>{lastHerbSync.total_kb}</strong></span>
              </div>
            </div>
          )}
        </Card>

        {/* DFBP */}
        <Card className="p-5">
          <div className="flex items-center justify-between mb-[var(--space-apple-sm)]">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-[var(--radius-Apple-sm)] bg-[var(--color-secondary-container)] dark:bg-[var(--color-secondary-container)]/30 flex items-center justify-center">
                <Activity className="w-4 h-4 text-[var(--color-secondary-text)]" />
              </div>
              <h3 className="font-bold text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))]">{t('pages.database.sync.dfbpTitle')}</h3>
            </div>
            <Badge variant="info" size="sm">{stats?.dfbp?.kb_total ?? 0} {t('pages.database.sync.kbUnit')}</Badge>
          </div>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between py-1.5 border-b border-[var(--border-subtle,rgba(0,0,0,0.06))]">
              <span className="text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)]">{t('pages.database.sync.localDb')}</span>
              <strong className="text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))] font-mono">{dfbpTotal} {t('pages.database.sync.unitRecords')}</strong>
            </div>
            <div className="flex justify-between py-1.5 border-b border-[var(--border-subtle,rgba(0,0,0,0.06))]">
              <span className="text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)]">{t('pages.database.sync.activityTypes')}</span>
              <strong className="text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))] font-mono">
                {Object.keys(stats?.dfbp?.activity_types ?? {}).length} {t('pages.database.sync.unitKind')}
              </strong>
            </div>
            <div className="flex justify-between py-1.5">
              <span className="text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)]">{t('pages.database.sync.lastSync')}</span>
              <span className="text-xs font-mono text-[var(--text-muted,#9A9A9F)]">
                {stats?.dfbp?.last_sync
                  ? new Date(stats.dfbp.last_sync).toLocaleString('zh-CN')
                  : t('pages.database.sync.notSynced')}
              </span>
            </div>
          </div>
          <CategoryProgressBar raw={stats?.dfbp?.activity_types} total={dfbpTotal} color="bg-[var(--color-secondary-container)]" />
          <Button variant="secondary" className="mt-[var(--space-apple-md)] w-full gap-1.5" onClick={onSyncPeptides} disabled={isSyncingPeptides}>
            <RefreshCw className={`w-4 h-4 ${isSyncingPeptides ? 'animate-spin' : ''}`} />
            {isSyncingPeptides ? t('pages.database.sync.syncing') : t('pages.database.sync.syncPeptides')}
          </Button>
          {lastPeptideSync && (
            <div className="mt-2 p-[var(--space-apple-sm)] bg-[var(--color-secondary-container)]/60 dark:bg-[var(--color-secondary-container)]/20 rounded-[var(--radius-Apple-sm)] text-xs text-[var(--color-secondary-text)] dark:text-[var(--color-secondary-text)] border border-[var(--color-secondary-border)] dark:border-secondary-900/30">
              <div className="font-semibold mb-1">{t('pages.database.sync.syncComplete')}</div>
              <div className="flex gap-4">
                <span>{t('pages.database.sync.added')} <strong>{lastPeptideSync.inserted}</strong></span>
                <span>{t('pages.database.sync.updated')} <strong>{lastPeptideSync.updated}</strong></span>
                <span>{t('pages.database.sync.kbUnit')} <strong>{lastPeptideSync.total_kb}</strong></span>
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* 知识图谱统计 */}
      {stats?.knowledge_graph && (
        <Card className="p-5">
          <h3 className="font-bold text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))] mb-[var(--space-apple-md)] flex items-center gap-2">
            <Layers className="w-4 h-4 text-[var(--color-primary-text)]" />{t('pages.database.sync.kgOverview')}
          </h3>
          <div className="grid grid-cols-1 min-[480px]:grid-cols-2 md:grid-cols-4 gap-[var(--space-apple-sm)]">
            {[
              { label: 'herb', value: stats.knowledge_graph.total_herbs, icon: Database, bg: 'bg-[var(--color-primary-container)] dark:bg-[var(--color-primary-container)]/40' },
              { label: 'compound', value: stats.knowledge_graph.total_compounds, icon: BarChart2, bg: 'bg-[var(--color-secondary-container)] dark:bg-[var(--color-secondary-container)]/40' },
              { label: 'target', value: stats.knowledge_graph.total_targets, icon: TrendingUp, bg: 'bg-[var(--color-warning-container)] dark:bg-[var(--color-warning-container)]/40' },
              { label: 'disease', value: stats.knowledge_graph.total_diseases, icon: Layers, bg: 'bg-danger-50 dark:bg-danger-950/40' },
              { label: 'peptide', value: stats.knowledge_graph.total_peptides, icon: Activity, bg: 'bg-[var(--color-accent-container)] dark:bg-[var(--color-accent-container)]/40' },
              { label: 'interaction', value: stats.knowledge_graph.herb_interactions, icon: TrendingUp, bg: 'bg-info-50 dark:bg-info-950/40' },
              { label: 'compoundTargetPath', value: stats.knowledge_graph.compound_target_paths, icon: Layers, bg: 'bg-[var(--color-primary-container)] dark:bg-[var(--color-success-container)]/40' },
              { label: 'foodHomologyHerb', value: stats.knowledge_graph.food_homology_herbs, icon: Database, bg: 'bg-[var(--color-warning-container)] dark:bg-[var(--color-warning-container)]/40' },
            ].map(({ label, value, icon: Icon, bg }) => (
              <div key={label} className={`p-[var(--space-apple-sm)] rounded-[var(--radius-Apple-md)] text-center ${bg}`}>
                <Icon className="w-4 h-4 mx-auto mb-1 text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)]" />
                <div className="text-xl font-bold text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))]">{value}</div>
                <div className="text-xs text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] mt-1">{t(`${SYNC_NODES_PREFIX}${label}`)}</div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* 数据快照时间线 */}
      {snapshotsQuery.data?.snapshots && Array.isArray(snapshotsQuery.data.snapshots) && snapshotsQuery.data.snapshots.length > 0 && (
        <Card className="p-5">
          <h3 className="font-bold text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))] mb-[var(--space-apple-md)] flex items-center gap-2">
            <Clock className="w-4 h-4 text-[var(--color-secondary-text)]" />{t('pages.database.sync.snapshotTitle')}
          </h3>
          <div className="relative">
            {/* 时间线 */}
            <div className="absolute left-4 top-0 bottom-0 w-px bg-[rgba(148,163,184,0.18)]" />
            <div className="space-y-[var(--space-apple-sm)]">
              {snapshotsQuery.data?.snapshots?.slice(0, 8).map((s: any) => (
                <div key={s.snapshot_id} className="flex items-start gap-4 pl-8 relative">
                  {/* 时间线节点 */}
                  <div className={`absolute left-2.5 w-3 h-3 rounded-[var(--radius-pill)] border-2 bg-[var(--bg-secondary)] z-10 ${
                    s.is_active ? 'border-[var(--color-primary)]' : 'border-[var(--border-subtle,rgba(0,0,0,0.06))]'
                  }`} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className="text-sm font-medium text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))]">{s.source_db}</span>
                      {s.is_active && <Badge variant="success" size="sm">{t('pages.database.sync.current')}</Badge>}
                    </div>
                    <div className="flex items-center gap-[var(--space-apple-sm)] text-xs text-[var(--text-muted,#9A9A9F)]">
                      <span className="font-mono">{s.total_records} {t('pages.database.sync.unitRecordsFull')}</span>
                      <span>·</span>
                      <span className="font-mono">{new Date(s.created_at).toLocaleString('zh-CN')}</span>
                    </div>
                    {s.metadata && (
                      <div className="flex gap-[var(--space-apple-sm)] mt-1 text-xs">
                        <span className="text-[var(--color-primary-text)]">
                          +{s.metadata?.inserted ?? 0} {t('pages.database.sync.added')}
                        </span>
                        <span className="text-[var(--color-secondary-text)] dark:text-[var(--color-secondary-text)]">
                          ~{s.metadata?.updated ?? 0} {t('pages.database.sync.updated')}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}
    </div>
  )
}
