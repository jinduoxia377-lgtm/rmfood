/**
 * 国际监管资料面板 — 嵌入 /regulations 的「国际监管资料」Tab
 *
 * 定位（必须保持诚实）：
 * - 本面板只呈现 FDA GRAS / EFSA / JFSA 的**只读参考资料索引**；
 * - 资料仅作研发参考，不构成境外认证或注册，不参与配方合规判定；
 * - 页面不得出现「已认证 / 已注册 / 合规通过」一类表述。
 *
 * 数据来源（后端 /api/v1/international-regulations）：
 * - GET  /stats    → 记录总数 / 按来源分布 / 最近同步时间
 * - GET  /sources  → 各来源实时可用性 + 库内记录数
 * - GET  /         → 分页列表（source / q / limit / offset）
 * - POST /sync     → 触发同步（需要登录）
 *
 * 不再单独占一条路由：/international-regulations 仅重定向到 /regulations?tab=intl。
 * 框架对齐 RegulationsPage：区块头 + KPI 卡片行 + 内容区（筛选 / 表格 / 详情弹层）。
 */
import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import {
  Activity, AlertTriangle, ChevronLeft, ChevronRight, Clock, Database,
  ExternalLink, FileText, Globe2, Inbox, RefreshCw, Search, ShieldAlert,
} from 'lucide-react'
import {
  Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Modal,
  Skeleton, StatCard,
} from '@/components/ui'
import { useAuthStore } from '@/stores/auth'
import { PeptideSubstanceView } from './PeptideSubstanceView'
import {
  getSources,
  getStats,
  listRecords,
  sync,
  type InternationalRecord,
  type InternationalSource,
  type InternationalTopic,
  type SyncReport,
} from '@/api/internationalRegulation'

const PAGE_SIZE = 20
const SOURCE_IDS: InternationalSource[] = [
  'fda_gras',
  'us_fda',
  'efsa',
  'jfsa',
  'eu',
  'codex',
  'jp_mhlw',
]
const TOPIC_IDS: InternationalTopic[] = ['peptide', 'homology', 'general']

type SourceFilter = 'all' | InternationalSource
type TopicFilter = 'all' | InternationalTopic
type StatusKey = 'ok' | 'degraded' | 'down' | 'unknown'

// ─── 工具 ───

/** 防抖值：避免每次击键都触发列表请求 */
function useDebouncedValue<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState<T>(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return debounced
}

/** 本地化时间：无效值回退为占位符，不抛错 */
function formatDateTime(
  value: string | null | undefined,
  locale: string,
  fallback: string,
  withTime = true,
): string {
  if (!value) return fallback
  // 纯日期（YYYY-MM-DD）按本地日历解析：new Date('2024-05-01') 会按 UTC 解析，
  // 在负时区会把决定日期显示成前一天。
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00`)
    : new Date(value)
  if (Number.isNaN(date.getTime())) return fallback
  try {
    return new Intl.DateTimeFormat(locale, withTime
      ? { dateStyle: 'medium', timeStyle: 'short' }
      : { dateStyle: 'medium' },
    ).format(date)
  } catch {
    return fallback
  }
}

/** 枚举 → 翻译标签；未知值原样显示（不做臆测） */
function enumLabel(t: (key: string, options?: Record<string, unknown>) => string, group: string, value: string): string {
  return t(`pages.internationalRegulation.${group}.${value}`, { defaultValue: value })
}

// ─── 详情弹层正文（来源与采集信息）──

function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-[var(--border-color)] py-2 last:border-b-0 sm:flex-row sm:items-baseline sm:gap-4">
      <dt className="shrink-0 text-xs font-medium text-[var(--text-muted)] sm:w-44">{label}</dt>
      <dd className="min-w-0 break-words text-sm text-[var(--text-primary)]">{children}</dd>
    </div>
  )
}

function RecordDetailBody({ record }: { record: InternationalRecord }) {
  const { t } = useTranslation()
  const missing = t('pages.internationalRegulation.notProvided')
  const locale = typeof navigator !== 'undefined' ? navigator.language : 'zh-CN'

  return (
    <div className="space-y-[var(--space-apple-md)]">
      {/* 诚实声明：置于最前，避免读者把「详情」读成「认证结论」 */}
      <div className="flex items-start gap-2 rounded-[var(--radius-Apple-sm)] border border-[var(--color-warning-border)] bg-[var(--color-warning-container)] p-[var(--space-apple-sm)]">
        <ShieldAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-warning-text)]" />
        <p className="text-xs leading-relaxed text-[var(--color-warning-text)]">
          {t('pages.internationalRegulation.detail.referenceOnly')}
        </p>
      </div>

      <div>
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-widest text-[var(--text-muted)]">
          {t('pages.internationalRegulation.detail.provenanceTitle')}
        </p>
        <dl className="rounded-[var(--radius-Apple-sm)] bg-[var(--bg-tertiary)] px-[var(--space-apple-sm)]">
          <InfoRow label={t('pages.internationalRegulation.detail.externalId')}>
            <code className="font-mono text-xs">{record.external_id}</code>
          </InfoRow>
          <InfoRow label={t('pages.internationalRegulation.detail.recordType')}>
            {enumLabel(t, 'recordTypes', record.record_type)}
          </InfoRow>
          <InfoRow label={t('pages.internationalRegulation.detail.topic')}>
            {enumLabel(t, 'topics', record.topic)}
          </InfoRow>
          <InfoRow label={t('pages.internationalRegulation.detail.substance')}>
            {record.substance || missing}
            {record.substance_synonyms.length > 0 && (
              <span className="ml-2 text-xs text-[var(--text-muted)]">
                ({t('pages.internationalRegulation.detail.synonyms')}: {record.substance_synonyms.join(' / ')})
              </span>
            )}
          </InfoRow>
          <InfoRow label={t('pages.internationalRegulation.detail.casNumber')}>
            <span className="font-mono text-xs">{record.cas_number || missing}</span>
          </InfoRow>
          <InfoRow label={t('pages.internationalRegulation.thStatus')}>
            {record.status || missing}
          </InfoRow>
          <InfoRow label={t('pages.internationalRegulation.detail.decisionDate')}>
            {formatDateTime(record.decision_date, locale, missing, false)}
          </InfoRow>
          <InfoRow label={t('pages.internationalRegulation.detail.retrievalMethod')}>
            {enumLabel(t, 'retrievalMethods', record.retrieval_method)}
          </InfoRow>
          <InfoRow label={t('pages.internationalRegulation.detail.retrievedAt')}>
            {formatDateTime(record.retrieved_at, locale, missing)}
          </InfoRow>
          <InfoRow label={t('pages.internationalRegulation.detail.sourceVersion')}>
            {record.source_version || missing}
          </InfoRow>
          <InfoRow label={t('pages.internationalRegulation.detail.licenseNote')}>
            {record.license_note || missing}
          </InfoRow>
          <InfoRow label={t('pages.internationalRegulation.detail.contentHash')}>
            <code className="block break-all font-mono text-xs" title={record.content_hash}>
              {record.content_hash}
            </code>
          </InfoRow>
          <InfoRow label={t('pages.internationalRegulation.detail.sourceUrl')}>
            <a
              href={record.source_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-[var(--color-primary-text)] hover:underline"
            >
              <ExternalLink aria-hidden="true" size={12} />
              {t('pages.internationalRegulation.detail.openSource')}
            </a>
          </InfoRow>
        </dl>
      </div>

      <div>
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-widest text-[var(--text-muted)]">
          {t('pages.internationalRegulation.detail.summaryTitle')}
        </p>
        <p className="whitespace-pre-wrap rounded-[var(--radius-Apple-sm)] bg-[var(--bg-tertiary)] p-[var(--space-apple-sm)] text-sm leading-relaxed text-[var(--text-primary)]">
          {record.summary || missing}
        </p>
      </div>
    </div>
  )
}

// ─── 主组件 ───

export function InternationalRegulationPanel() {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)

  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all')
  const [topicFilter, setTopicFilter] = useState<TopicFilter>('all')
  const [view, setView] = useState<'instruments' | 'substances'>('instruments')
  const [searchInput, setSearchInput] = useState('')
  const [offset, setOffset] = useState(0)
  const [detail, setDetail] = useState<InternationalRecord | null>(null)
  const [syncReport, setSyncReport] = useState<SyncReport | null>(null)
  const [syncFailed, setSyncFailed] = useState(false)

  const debouncedSearch = useDebouncedValue(searchInput, 300)

  const statsQuery = useQuery({
    queryKey: ['intl-regulations', 'stats'],
    queryFn: getStats,
    retry: 1,
  })

  const sourcesQuery = useQuery({
    queryKey: ['intl-regulations', 'sources'],
    queryFn: getSources,
    retry: 1,
  })

  const listQuery = useQuery({
    queryKey: ['intl-regulations', 'list', sourceFilter, topicFilter, debouncedSearch, offset],
    queryFn: () =>
      listRecords({
        source: sourceFilter === 'all' ? undefined : sourceFilter,
        topic: topicFilter === 'all' ? undefined : topicFilter,
        q: debouncedSearch,
        limit: PAGE_SIZE,
        offset,
      }),
    retry: 1,
    placeholderData: keepPreviousData,
  })

  const syncMutation = useMutation({
    mutationFn: () => sync(),
    onSuccess: (report) => {
      setSyncFailed(false)
      setSyncReport(report)
      void queryClient.invalidateQueries({ queryKey: ['intl-regulations'] })
    },
    onError: () => {
      setSyncReport(null)
      setSyncFailed(true)
    },
  })

  const stats = statsQuery.data
  const sources = sourcesQuery.data ?? []
  const items = listQuery.data?.items ?? []
  const total = listQuery.data?.total ?? 0
  const sourceCount = sources.length > 0 ? sources.length : SOURCE_IDS.length
  const okCount = sources.filter((item) => item.ok).length

  const statusKey: StatusKey = useMemo(() => {
    if (sourcesQuery.isLoading || sources.length === 0) return 'unknown'
    if (okCount === 0) return 'down'
    if (okCount < sources.length) return 'degraded'
    return 'ok'
  }, [sourcesQuery.isLoading, sources.length, okCount])

  // 仅当统计接口确实返回 0 时才判定「未同步」——统计接口失败时不能假定库内为空
  const nothingSynced =
    !statsQuery.isLoading && !statsQuery.isError && (stats?.total ?? 0) === 0
  // 统计接口失败时，列表接口返回的 total=0 同样可作为「空库」的直接证据（仅在无筛选条件时）
  const hasFilters =
    sourceFilter !== 'all' ||
    topicFilter !== 'all' ||
    debouncedSearch.trim().length > 0
  const showEmptyState = nothingSynced || (total === 0 && !hasFilters)

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const currentPage = Math.floor(offset / PAGE_SIZE) + 1

  const locale = i18n.language || 'zh-CN'
  const missing = t('pages.internationalRegulation.notProvided')

  const handleSync = () => {
    if (!isAuthenticated || syncMutation.isPending) return
    setSyncReport(null)
    setSyncFailed(false)
    syncMutation.mutate()
  }

  const syncButtonHint = !isAuthenticated
    ? t('pages.internationalRegulation.syncRequiresLogin')
    : undefined

  // 同步结果提示文案（在渲染期按当前语言计算，切换语言会跟着变）
  const syncNotice = useMemo(() => {
    if (syncFailed) {
      return { tone: 'error' as const, text: t('pages.internationalRegulation.syncError') }
    }
    if (!syncReport) return null
    const errorEntries = Object.entries(syncReport.errors ?? {})
    if (errorEntries.length > 0) {
      const detail = errorEntries
        .map(([source, message]) => `${enumLabel(t, 'sources', source)}: ${message}`)
        .join('; ')
      return {
        tone: 'warning' as const,
        text: t('pages.internationalRegulation.syncPartial', { detail }),
      }
    }
    return {
      tone: 'success' as const,
      text: t('pages.internationalRegulation.syncSuccess', { count: syncReport.total_written }),
    }
  }, [syncFailed, syncReport, t])

  // KPI：最近同步时间（有值显示日期，副标题补完整时间；无值显示「尚未同步」）
  const lastSyncLabel = stats?.last_sync
    ? formatDateTime(stats.last_sync, locale, missing, false)
    : t('pages.internationalRegulation.neverSynced')
  const lastSyncSubtitle = stats?.last_sync
    ? formatDateTime(stats.last_sync, locale, missing)
    : t('pages.internationalRegulation.kpiLastSyncHint')

  return (
    <div className="space-y-6">
      {/* ════════════════════════════════════════════ */}
      {/*  区块头 + 显眼的免责声明                       */}
      {/* ════════════════════════════════════════════ */}
      <Card>
        <CardContent className="space-y-[var(--space-apple-sm)] p-[var(--space-apple-md)]">
          <div className="flex flex-col items-start justify-between gap-[var(--space-apple-sm)] sm:flex-row sm:items-start">
            <div>
              <h2
                id="intl-reg-title"
                className="flex items-center gap-2 text-base font-semibold leading-snug tracking-tight text-[var(--text-primary)]"
              >
                <Globe2 aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--color-primary-text)]" />
                {t('pages.internationalRegulation.title')}
              </h2>
              <p className="mt-1 max-w-3xl text-sm text-[var(--text-secondary)]">
                {t('pages.internationalRegulation.subtitle')}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              icon={<RefreshCw aria-hidden="true" size={14} />}
              onClick={() => {
                void statsQuery.refetch()
                void sourcesQuery.refetch()
                void listQuery.refetch()
              }}
              loading={listQuery.isFetching && !listQuery.isLoading}
            >
              {t('pages.internationalRegulation.refresh')}
            </Button>
          </div>

          {/* 免责声明：本区块最重要的一句话，不做视觉弱化 */}
          <div
            role="note"
            className="flex items-start gap-2.5 rounded-[var(--radius-Apple-sm)] border border-[var(--color-warning-border)] bg-[var(--color-warning-container)] p-[var(--space-apple-sm)]"
          >
            <ShieldAlert aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-warning-text)]" />
            <p className="text-sm font-semibold leading-relaxed text-[var(--color-warning-text)]">
              {t('pages.internationalRegulation.disclaimer')}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* ════════════════════════════════════════════ */}
      {/*  视图切换：法规条文 / 多肽物质                  */}
      {/* ════════════════════════════════════════════ */}
      <div
        role="group"
        aria-label={t('pages.internationalRegulation.viewLabel')}
        className="flex w-fit flex-wrap gap-1 rounded-[var(--radius-Apple-md)] bg-[var(--bg-tertiary)] p-1"
      >
        {(['instruments', 'substances'] as const).map((key) => {
          const active = view === key
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              onClick={() => setView(key)}
              className={`inline-flex min-h-[44px] items-center rounded-[var(--radius-Apple-sm)] px-4 text-sm font-semibold transition-all ${
                active
                  ? 'bg-[var(--bg-secondary)] text-[var(--color-primary-text)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {key === 'instruments'
                ? t('pages.internationalRegulation.viewInstruments')
                : t('pages.internationalRegulation.viewSubstances')}
            </button>
          )
        })}
      </div>

      {view === 'substances' ? (
        <PeptideSubstanceView />
      ) : (
        <>
      {/* ════════════════════════════════════════════ */}
      {/*  KPI 统计卡片行                               */}
      {/* ════════════════════════════════════════════ */}
      <div className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={t('pages.internationalRegulation.kpiRecords')}
          value={statsQuery.isLoading ? '…' : (stats?.total ?? total)}
          icon={Database}
          variant="primary"
          subtitle={t('pages.internationalRegulation.kpiRecordsHint')}
        />
        <StatCard
          label={t('pages.internationalRegulation.kpiSources')}
          value={sourcesQuery.isLoading ? '…' : sourceCount}
          icon={Globe2}
          variant="info"
          subtitle={t('pages.internationalRegulation.kpiSourcesHint')}
        />
        <StatCard
          label={t('pages.internationalRegulation.kpiLastSync')}
          value={statsQuery.isLoading ? '…' : lastSyncLabel}
          icon={Clock}
          variant="secondary"
          subtitle={lastSyncSubtitle}
        />
        <StatCard
          label={t('pages.internationalRegulation.kpiStatus')}
          value={t(`pages.internationalRegulation.statusSummary.${statusKey}`)}
          icon={Activity}
          variant="warning"
          subtitle={sources.length > 0
            ? t('pages.internationalRegulation.statusHint', { ok: okCount, total: sources.length })
            : t('pages.internationalRegulation.kpiSourcesHint')}
        />
      </div>

      {/* ════════════════════════════════════════════ */}
      {/*  筛选工具栏                                   */}
      {/* ════════════════════════════════════════════ */}
      <div className="flex flex-col gap-[var(--space-apple-sm)] lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col gap-2">
          {/* 适用品类：食源活性多肽 / 药食同源 / 通用框架 */}
          <div
            role="group"
            aria-label={t('pages.internationalRegulation.topicFilterLabel')}
            className="flex flex-wrap gap-1.5 rounded-[var(--radius-Apple-md)] bg-[var(--bg-tertiary)] p-1"
          >
            {([{ key: 'all' as const, count: stats?.total ?? total }, ...TOPIC_IDS.map((topic) => ({
              key: topic,
              count: stats?.by_topic?.[topic] ?? 0,
            }))]).map(({ key, count }) => {
              const active = topicFilter === key
              const label = key === 'all'
                ? t('pages.internationalRegulation.allTopics')
                : enumLabel(t, 'topics', key)
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setTopicFilter(key)
                    // 品类切换后回到第一页，避免停在越界页码上
                    setOffset(0)
                  }}
                  className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--radius-Apple-sm)] px-3.5 text-sm font-semibold transition-all ${
                    active
                      ? 'bg-[var(--bg-secondary)] text-[var(--color-primary-text)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span>{label}</span>
                  <span
                    className={`rounded-[var(--radius-pill)] px-1.5 py-0.5 text-xs tabular-nums ${
                      active
                        ? 'bg-[var(--color-primary-container)] text-[var(--color-primary-text)]'
                        : 'bg-[var(--border-color)] text-[var(--text-muted)]'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              )
            })}
          </div>

          <div
            role="group"
            aria-label={t('pages.internationalRegulation.sourceFilterLabel')}
            className="flex flex-wrap gap-1.5 rounded-[var(--radius-Apple-md)] bg-[var(--bg-tertiary)] p-1"
          >
          {([{ key: 'all' as const, count: stats?.total ?? total }, ...SOURCE_IDS.map((source) => ({
            key: source,
            count: stats?.by_source?.[source] ?? sources.find((item) => item.source === source)?.record_count ?? 0,
          }))]).map(({ key, count }) => {
            const active = sourceFilter === key
            const label = key === 'all'
              ? t('pages.internationalRegulation.allSources')
              : enumLabel(t, 'sources', key)
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setSourceFilter(key)
                  // 来源切换后回到第一页，避免停在越界页码上
                  setOffset(0)
                }}
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--radius-Apple-sm)] px-3.5 text-sm font-semibold transition-all ${
                  active
                    ? 'bg-[var(--bg-secondary)] text-[var(--color-primary-text)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>{label}</span>
                <span
                  className={`rounded-[var(--radius-pill)] px-1.5 py-0.5 text-xs tabular-nums ${
                    active
                      ? 'bg-[var(--color-primary-container)] text-[var(--color-primary-text)]'
                      : 'bg-[var(--border-color)] text-[var(--text-muted)]'
                  }`}
                >
                  {count}
                </span>
              </button>
            )
          })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-[var(--space-apple-sm)]">
          <div className="relative min-w-[220px] flex-1 lg:w-80 lg:flex-none">
            <Search
              aria-hidden="true"
              className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[color:var(--text-muted)]"
            />
            <Input
              value={searchInput}
              onChange={(event) => {
                setSearchInput(event.target.value)
                // 关键词变化后回到第一页，避免停在越界页码上
                setOffset(0)
              }}
              placeholder={t('pages.internationalRegulation.searchPlaceholder')}
              aria-label={t('pages.internationalRegulation.searchLabel')}
              className="pl-9"
            />
          </div>
          <Button
            variant="outline"
            size="sm"
            icon={<RefreshCw aria-hidden="true" size={14} />}
            onClick={handleSync}
            disabled={!isAuthenticated}
            loading={syncMutation.isPending}
            title={syncButtonHint}
          >
            {syncMutation.isPending
              ? t('pages.internationalRegulation.syncing')
              : t('pages.internationalRegulation.syncAction')}
          </Button>
        </div>
      </div>

      {/* 未登录时的同步提示（按钮禁用 + 文案说明原因） */}
      {!isAuthenticated && (
        <p className="text-xs text-[var(--text-muted)]">
          {t('pages.internationalRegulation.syncRequiresLogin')}
        </p>
      )}

      {/* 同步结果 / 失败提示 */}
      {syncNotice && (
        <div
          role="status"
          aria-live="polite"
          className={`flex items-start gap-2 rounded-[var(--radius-Apple-sm)] border p-[var(--space-apple-sm)] text-sm ${
            syncNotice.tone === 'success'
              ? 'border-[var(--color-success-border)] bg-[var(--color-success-container)] text-[var(--color-success-text)]'
              : syncNotice.tone === 'warning'
                ? 'border-[var(--color-warning-border)] bg-[var(--color-warning-container)] text-[var(--color-warning-text)]'
                : 'border-[var(--color-error-border)] bg-[var(--color-error-container)] text-[var(--color-error-text)]'
          }`}
        >
          <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{syncNotice.text}</span>
        </div>
      )}

      {/* ════════════════════════════════════════════ */}
      {/*  列表 / 空态 / 错误态                          */}
      {/* ════════════════════════════════════════════ */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold tracking-tight text-[var(--text-primary)]">
              <FileText aria-hidden="true" className="h-4 w-4 text-[var(--color-primary-text)]" />
              {t('pages.internationalRegulation.resultsCount', { count: total })}
            </CardTitle>
            <span className="text-xs text-[var(--text-muted)]">
              {t('pages.internationalRegulation.kpiRecordsHint')}
            </span>
          </div>
        </CardHeader>

        <CardContent>
          {listQuery.isLoading ? (
            <div aria-busy="true" aria-label={t('pages.internationalRegulation.loading')}>
              <span className="sr-only">{t('pages.internationalRegulation.loading')}</span>
              <table className="w-full text-sm" aria-label={t('pages.internationalRegulation.tableAria')}>
                <thead>
                  <tr className="border-b border-[var(--border-color)] bg-[var(--bg-tertiary)]">
                    {[
                      t('pages.internationalRegulation.thType'),
                      t('pages.internationalRegulation.thSubstance'),
                      t('pages.internationalRegulation.thStatus'),
                      t('pages.internationalRegulation.thDecisionDate'),
                      t('pages.internationalRegulation.thSource'),
                    ].map((header) => (
                      <th
                        key={header}
                        scope="col"
                        className="px-[var(--space-apple-md)] py-2.5 text-left text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
                      >
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: 6 }).map((_, index) => (
                    <tr key={index} className="border-b border-[var(--border-color)]">
                      <td className="px-[var(--space-apple-md)] py-3"><Skeleton className="h-4 w-24" /></td>
                      <td className="px-[var(--space-apple-md)] py-3"><Skeleton className="h-4 w-48" /></td>
                      <td className="px-[var(--space-apple-md)] py-3"><Skeleton className="h-4 w-28" /></td>
                      <td className="px-[var(--space-apple-md)] py-3"><Skeleton className="h-4 w-24" /></td>
                      <td className="px-[var(--space-apple-md)] py-3"><Skeleton className="h-4 w-16" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : listQuery.isError ? (
            <div className="flex flex-col items-center justify-center gap-[var(--space-apple-sm)] px-4 py-12 text-center">
              <AlertTriangle aria-hidden="true" className="h-10 w-10 text-[var(--color-error-text)]" />
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                {t('pages.internationalRegulation.loadErrorTitle')}
              </p>
              <p className="max-w-md text-xs text-[var(--text-muted)]">
                {t('pages.internationalRegulation.loadErrorDesc')}
              </p>
              <Button
                variant="secondary"
                size="sm"
                icon={<RefreshCw aria-hidden="true" size={14} />}
                onClick={() => { void listQuery.refetch() }}
              >
                {t('pages.internationalRegulation.retry')}
              </Button>
            </div>
          ) : showEmptyState ? (
            <div className="flex flex-col items-center justify-center gap-[var(--space-apple-sm)] px-4 py-12 text-center">
              <Inbox aria-hidden="true" className="h-10 w-10 text-[var(--text-muted)]" />
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                {t('pages.internationalRegulation.emptyTitle')}
              </p>
              <p className="max-w-lg text-xs leading-relaxed text-[var(--text-muted)]">
                {t('pages.internationalRegulation.emptyDesc')}
              </p>
              <Button
                variant="secondary"
                size="sm"
                icon={<RefreshCw aria-hidden="true" size={14} />}
                onClick={handleSync}
                disabled={!isAuthenticated}
                loading={syncMutation.isPending}
                title={syncButtonHint}
              >
                {syncMutation.isPending
                  ? t('pages.internationalRegulation.syncing')
                  : t('pages.internationalRegulation.emptySyncCta')}
              </Button>
              {!isAuthenticated && (
                <p className="text-xs text-[var(--text-muted)]">
                  {t('pages.internationalRegulation.emptySyncHint')}
                </p>
              )}
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center">
              <Search aria-hidden="true" className="h-8 w-8 text-[var(--text-muted)]" />
              <p className="text-sm text-[var(--text-muted)]">
                {t('pages.internationalRegulation.noMatch')}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm" aria-label={t('pages.internationalRegulation.tableAria')}>
                <thead>
                  <tr className="border-b border-[var(--border-color)] bg-[var(--bg-tertiary)]">
                    <th scope="col" className="px-[var(--space-apple-md)] py-2.5 text-left text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      {t('pages.internationalRegulation.thType')}
                    </th>
                    <th scope="col" className="px-[var(--space-apple-md)] py-2.5 text-left text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      {t('pages.internationalRegulation.thSubstance')}
                    </th>
                    <th scope="col" className="px-[var(--space-apple-md)] py-2.5 text-left text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      {t('pages.internationalRegulation.thStatus')}
                    </th>
                    <th scope="col" className="px-[var(--space-apple-md)] py-2.5 text-left text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      {t('pages.internationalRegulation.thDecisionDate')}
                    </th>
                    <th scope="col" className="px-[var(--space-apple-md)] py-2.5 text-left text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      {t('pages.internationalRegulation.thSource')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((record) => (
                    <tr
                      key={`${record.source}:${record.external_id}`}
                      className="cursor-pointer border-b border-[var(--border-color)] transition-colors last:border-b-0 hover:bg-[var(--color-primary-container)]/40"
                      onClick={() => setDetail(record)}
                    >
                      <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="outline" className="text-xs">
                            {enumLabel(t, 'recordTypes', record.record_type)}
                          </Badge>
                          <Badge variant="outline" className="text-xs">
                            {enumLabel(t, 'topics', record.topic)}
                          </Badge>
                        </div>
                      </td>
                      <td className="max-w-[360px] px-[var(--space-apple-md)] py-[var(--space-apple-md)]">
                        <p className="text-sm font-medium leading-snug text-[var(--text-primary)]">
                          {record.substance || record.title || missing}
                        </p>
                        {record.substance && record.title && (
                          <p className="mt-0.5 line-clamp-1 text-xs text-[var(--text-muted)]">
                            {record.title}
                          </p>
                        )}
                      </td>
                      <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-xs text-[var(--text-secondary)]">
                        {record.status || missing}
                      </td>
                      <td className="whitespace-nowrap px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-xs tabular-nums text-[var(--text-muted)]">
                        {formatDateTime(record.decision_date, locale, missing, false)}
                      </td>
                      <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)]">
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="text-xs">
                            {enumLabel(t, 'sources', record.source)}
                          </Badge>
                          <button
                            type="button"
                            aria-label={t('pages.internationalRegulation.openDetail', { title: record.title })}
                            onClick={(event) => {
                              event.stopPropagation()
                              setDetail(record)
                            }}
                            className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-Apple-sm)] text-[var(--color-primary-text)] transition-colors hover:bg-[var(--bg-tertiary)]"
                          >
                            <ExternalLink aria-hidden="true" size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 分页 */}
      {!listQuery.isLoading && !listQuery.isError && !nothingSynced && items.length > 0 && totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-[var(--space-apple-sm)]">
          <p className="text-xs tabular-nums text-[var(--text-muted)]">
            {t('pages.internationalRegulation.paginationInfo', { page: currentPage, pages: totalPages })}
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              icon={<ChevronLeft aria-hidden="true" size={14} />}
              onClick={() => setOffset((prev) => Math.max(0, prev - PAGE_SIZE))}
              disabled={offset === 0 || listQuery.isFetching}
            >
              {t('pages.internationalRegulation.paginationPrev')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              iconRight={<ChevronRight aria-hidden="true" size={14} />}
              onClick={() => setOffset((prev) => prev + PAGE_SIZE)}
              disabled={currentPage >= totalPages || listQuery.isFetching}
            >
              {t('pages.internationalRegulation.paginationNext')}
            </Button>
          </div>
        </div>
      )}

      <p className="text-xs leading-relaxed text-[var(--text-muted)]">
        {t('pages.internationalRegulation.footerNote')}
      </p>
        </>
      )}

      {/* ════════════════════════════════════════════ */}
      {/*  详情弹层（来源与采集信息）                     */}
      {/* ════════════════════════════════════════════ */}
      <Modal
        open={detail !== null}
        onClose={() => setDetail(null)}
        title={detail?.title}
        description={detail
          ? `${enumLabel(t, 'sources', detail.source)} · ${detail.external_id}`
          : undefined}
        size="xl"
        maxHeight="85dvh"
      >
        {detail && <RecordDetailBody record={detail} />}
      </Modal>
    </div>
  )
}
