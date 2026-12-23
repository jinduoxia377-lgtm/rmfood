/**
 * 食源活性多肽国际法规参考视图（嵌入 /regulations?tab=intl）
 *
 * 定位：只读参考矩阵——每个物质 × 辖区（EU / US / JP / Codex）列出
 * 适用法规路径与状态，并附官方链接与原文摘录。
 * 资料仅作研发参考，不构成境外认证或注册，不参与配方合规判定。
 */
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FlaskConical,
  RefreshCw,
  Search,
} from 'lucide-react'
import { Badge, Button, Card, CardContent, Input, Modal, Skeleton } from '@/components/ui'
import { useAuthStore } from '@/stores/auth'
import {
  getPeptideStats,
  listPeptideSubstances,
  syncPeptideSubstances,
  type PeptideCategory,
  type PeptideEntry,
  type PeptideJurisdiction,
  type PeptideStatus,
  type PeptideSubstance,
} from '@/api/peptideRegulation'

const PAGE_SIZE = 50
const CATEGORIES: PeptideCategory[] = [
  'collagen',
  'plant',
  'dairy',
  'aquatic',
  'egg',
  'medicinal_homology',
]
const JURISDICTIONS: PeptideJurisdiction[] = ['eu', 'us', 'jp', 'codex']

type CategoryFilter = 'all' | PeptideCategory

const STATUS_VARIANT: Record<PeptideStatus, 'success' | 'danger' | 'warning' | 'neutral'> = {
  authorised: 'success',
  listed: 'success',
  notified: 'success',
  not_authorised: 'danger',
  required: 'warning',
  framework_only: 'neutral',
}

function useDebouncedValue<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState<T>(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return debounced
}

function enumLabel(
  t: (key: string, options?: Record<string, unknown>) => string,
  group: string,
  value: string,
): string {
  return t(`pages.internationalRegulation.substances.${group}.${value}`, {
    defaultValue: value,
  })
}

function formatDateTime(value: string | null | undefined, locale: string, fallback: string): string {
  if (!value) return fallback
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return fallback
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
  } catch {
    return fallback
  }
}

function StatusBadge({ entry }: { entry: PeptideEntry }) {
  const { t } = useTranslation()
  return (
    <Badge variant={STATUS_VARIANT[entry.status]} className="text-[11px]">
      {enumLabel(t, 'statuses', entry.status)}
    </Badge>
  )
}

function JurisdictionCell({ entries }: { entries: PeptideEntry[] }) {
  if (entries.length === 0) {
    return <span className="text-xs text-[var(--text-muted)]">—</span>
  }
  return (
    <div className="flex flex-wrap gap-1">
      {entries.map((entry) => (
        <StatusBadge key={`${entry.route}:${entry.status}`} entry={entry} />
      ))}
    </div>
  )
}

function EntryBlock({ entry }: { entry: PeptideEntry }) {
  const { t } = useTranslation()
  const locale = typeof navigator !== 'undefined' ? navigator.language : 'zh-CN'
  const missing = t('pages.internationalRegulation.notProvided')

  return (
    <div className="rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)] p-[var(--space-apple-sm)]">
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant="outline" className="text-xs">
          {enumLabel(t, 'routes', entry.route)}
        </Badge>
        <StatusBadge entry={entry} />
      </div>
      <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
        {entry.legal_basis}
      </p>
      <p className="mt-1 text-sm leading-relaxed text-[var(--text-secondary)]">
        {entry.evidence_summary}
      </p>
      <blockquote className="mt-2 border-l-2 border-[var(--border-color)] pl-3 text-xs italic leading-relaxed text-[var(--text-muted)]">
        {entry.evidence_quote}
      </blockquote>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--text-muted)]">
        <a
          href={entry.official_url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-[var(--color-primary-text)] hover:underline"
        >
          <ExternalLink aria-hidden="true" size={12} />
          {t('pages.internationalRegulation.substances.detail.officialLink')}
        </a>
        <span>
          {t('pages.internationalRegulation.substances.detail.retrievedAt')}:{' '}
          {formatDateTime(entry.retrieved_at, locale, missing)}
        </span>
        <span>
          {t('pages.internationalRegulation.substances.detail.sourceVersion')}:{' '}
          {entry.source_version || missing}
        </span>
      </div>
    </div>
  )
}

function SubstanceDetailBody({ substance }: { substance: PeptideSubstance }) {
  const { t } = useTranslation()
  const missing = t('pages.internationalRegulation.notProvided')

  return (
    <div className="space-y-[var(--space-apple-sm)]">
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs text-[var(--text-muted)]">
            {t('pages.internationalRegulation.substances.detail.sourceProtein')}
          </dt>
          <dd className="text-[var(--text-primary)]">{substance.source_protein || missing}</dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--text-muted)]">
            {t('pages.internationalRegulation.substances.detail.typicalMw')}
          </dt>
          <dd className="text-[var(--text-primary)]">{substance.typical_mw || missing}</dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="text-xs text-[var(--text-muted)]">
            {t('pages.internationalRegulation.substances.detail.synonyms')}
          </dt>
          <dd className="text-[var(--text-primary)]">
            {substance.synonyms.length > 0 ? substance.synonyms.join(' · ') : missing}
          </dd>
        </div>
        {substance.notes && (
          <div className="sm:col-span-2">
            <dt className="text-xs text-[var(--text-muted)]">
              {t('pages.internationalRegulation.substances.detail.notes')}
            </dt>
            <dd className="text-[var(--text-primary)]">{substance.notes}</dd>
          </div>
        )}
      </dl>

      {substance.entries.length === 0 ? (
        <p className="text-sm text-[var(--text-muted)]">
          {t('pages.internationalRegulation.substances.noEntries')}
        </p>
      ) : (
        JURISDICTIONS.map((jurisdiction) => {
          const entries = substance.entries.filter((item) => item.jurisdiction === jurisdiction)
          if (entries.length === 0) return null
          return (
            <section key={jurisdiction} className="space-y-2">
              <h4 className="text-sm font-semibold text-[var(--text-primary)]">
                {enumLabel(t, 'jurisdictions', jurisdiction)}
              </h4>
              {entries.map((entry) => (
                <EntryBlock key={`${entry.route}:${entry.status}`} entry={entry} />
              ))}
            </section>
          )
        })
      )}
    </div>
  )
}

export function PeptideSubstanceView() {
  const { t } = useTranslation()
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const queryClient = useQueryClient()

  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all')
  const [search, setSearch] = useState('')
  const [offset, setOffset] = useState(0)
  const [selected, setSelected] = useState<PeptideSubstance | null>(null)

  const debouncedSearch = useDebouncedValue(search)
  const locale = typeof navigator !== 'undefined' ? navigator.language : 'zh-CN'
  const missing = t('pages.internationalRegulation.notProvided')

  const statsQuery = useQuery({
    queryKey: ['peptide-regulations', 'stats'],
    queryFn: getPeptideStats,
    retry: 1,
  })

  const listQuery = useQuery({
    queryKey: ['peptide-regulations', 'list', categoryFilter, debouncedSearch, offset],
    queryFn: () =>
      listPeptideSubstances({
        category: categoryFilter === 'all' ? undefined : categoryFilter,
        q: debouncedSearch,
        limit: PAGE_SIZE,
        offset,
      }),
    retry: 1,
    placeholderData: keepPreviousData,
  })

  const syncMutation = useMutation({
    mutationFn: syncPeptideSubstances,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['peptide-regulations'] })
    },
  })

  const stats = statsQuery.data
  const items = listQuery.data?.items ?? []
  const total = listQuery.data?.total ?? 0
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const currentPage = Math.floor(offset / PAGE_SIZE) + 1

  const categoryOptions = useMemo(
    () => [
      { key: 'all' as const, count: stats?.total ?? total },
      ...CATEGORIES.map((category) => ({
        key: category,
        count: stats?.by_category?.[category] ?? 0,
      })),
    ],
    [stats, total],
  )

  return (
    <div className="space-y-[var(--space-apple-sm)]">
      <div className="flex flex-col gap-[var(--space-apple-sm)] lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col gap-2">
          <div
            role="group"
            aria-label={t('pages.internationalRegulation.substances.categoryFilterLabel')}
            className="flex flex-wrap gap-1.5 rounded-[var(--radius-Apple-md)] bg-[var(--bg-tertiary)] p-1"
          >
            {categoryOptions.map(({ key, count }) => {
              const active = categoryFilter === key
              const label =
                key === 'all'
                  ? t('pages.internationalRegulation.substances.allCategories')
                  : enumLabel(t, 'categories', key)
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setCategoryFilter(key)
                    setOffset(0)
                  }}
                  className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--radius-Apple-sm)] px-3.5 text-sm font-semibold transition-all ${
                    active
                      ? 'bg-[var(--bg-secondary)] text-[var(--color-primary-text)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span>{label}</span>
                  <span className="rounded-[var(--radius-pill)] bg-[var(--border-color)] px-1.5 py-0.5 text-xs tabular-nums text-[var(--text-muted)]">
                    {count}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search
              aria-hidden="true"
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
            />
            <Input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setOffset(0)
              }}
              placeholder={t('pages.internationalRegulation.substances.searchPlaceholder')}
              aria-label={t('pages.internationalRegulation.substances.searchPlaceholder')}
              className="min-h-[44px] w-full pl-9 sm:w-64"
            />
          </div>
          <Button
            variant="outline"
            size="sm"
            icon={<RefreshCw aria-hidden="true" size={14} />}
            disabled={!isAuthenticated}
            loading={syncMutation.isPending}
            onClick={() => syncMutation.mutate()}
          >
            {isAuthenticated
              ? t('pages.internationalRegulation.substances.syncButton')
              : t('pages.internationalRegulation.substances.syncNeedLogin')}
          </Button>
        </div>
      </div>

      {syncMutation.isError && (
        <p className="text-sm text-[var(--color-danger-text)]">
          {t('pages.internationalRegulation.substances.syncError')}
        </p>
      )}
      {syncMutation.isSuccess && (
        <p className="text-sm text-[var(--color-success-text)]">
          {t('pages.internationalRegulation.substances.syncSuccess', {
            substances: syncMutation.data.substances,
            entries: syncMutation.data.entries,
          })}
        </p>
      )}

      <Card>
        <CardContent className="p-0">
          {listQuery.isLoading ? (
            <div className="space-y-2 p-[var(--space-apple-md)]">
              {Array.from({ length: 6 }).map((_, index) => (
                <Skeleton key={index} className="h-12 w-full" />
              ))}
            </div>
          ) : listQuery.isError ? (
            <div className="flex flex-col items-center gap-2 p-[var(--space-apple-lg)] text-center">
              <p className="text-sm text-[var(--color-danger-text)]">
                {t('pages.internationalRegulation.substances.loadError')}
              </p>
              <Button variant="outline" size="sm" onClick={() => void listQuery.refetch()}>
                {t('pages.internationalRegulation.retry')}
              </Button>
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center gap-2 p-[var(--space-apple-lg)] text-center">
              <FlaskConical aria-hidden="true" className="h-8 w-8 text-[var(--text-muted)]" />
              <p className="text-sm text-[var(--text-secondary)]">
                {t('pages.internationalRegulation.substances.noMatch')}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-color)] bg-[var(--bg-tertiary)]">
                    <th scope="col" className="px-[var(--space-apple-md)] py-2.5 text-left text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      {t('pages.internationalRegulation.substances.thSubstance')}
                    </th>
                    <th scope="col" className="px-[var(--space-apple-md)] py-2.5 text-left text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      {t('pages.internationalRegulation.substances.thCategory')}
                    </th>
                    {JURISDICTIONS.map((jurisdiction) => (
                      <th
                        key={jurisdiction}
                        scope="col"
                        className="px-[var(--space-apple-md)] py-2.5 text-left text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
                      >
                        {enumLabel(t, 'jurisdictions', jurisdiction)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {items.map((substance) => (
                    <tr
                      key={substance.code}
                      className="cursor-pointer border-b border-[var(--border-color)] transition-colors last:border-b-0 hover:bg-[var(--color-primary-container)]/40"
                      onClick={() => setSelected(substance)}
                    >
                      <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)]">
                        <p className="text-sm font-medium text-[var(--text-primary)]">
                          {substance.name_zh}
                        </p>
                        <p className="text-xs text-[var(--text-muted)]">{substance.name_en}</p>
                      </td>
                      <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)]">
                        <Badge variant="outline" className="text-xs">
                          {enumLabel(t, 'categories', substance.category)}
                        </Badge>
                      </td>
                      {JURISDICTIONS.map((jurisdiction) => (
                        <td
                          key={jurisdiction}
                          className="px-[var(--space-apple-md)] py-[var(--space-apple-md)]"
                        >
                          <JurisdictionCell
                            entries={substance.entries.filter(
                              (entry) => entry.jurisdiction === jurisdiction,
                            )}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-[var(--space-apple-sm)]">
          <p className="text-xs tabular-nums text-[var(--text-muted)]">
            {t('pages.internationalRegulation.substances.paginationInfo', {
              page: currentPage,
              pages: totalPages,
            })}
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              icon={<ChevronLeft aria-hidden="true" size={14} />}
              onClick={() => setOffset((prev) => Math.max(0, prev - PAGE_SIZE))}
              disabled={offset === 0 || listQuery.isFetching}
            >
              {t('pages.internationalRegulation.substances.paginationPrev')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              iconRight={<ChevronRight aria-hidden="true" size={14} />}
              onClick={() => setOffset((prev) => prev + PAGE_SIZE)}
              disabled={currentPage >= totalPages || listQuery.isFetching}
            >
              {t('pages.internationalRegulation.substances.paginationNext')}
            </Button>
          </div>
        </div>
      )}

      <p className="text-xs leading-relaxed text-[var(--text-muted)]">
        {t('pages.internationalRegulation.substances.footerNote', {
          date: formatDateTime(stats?.last_sync, locale, missing),
        })}
      </p>

      <Modal
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected?.name_zh}
        description={selected ? `${selected.name_en} · ${selected.code}` : undefined}
        size="xl"
        maxHeight="85dvh"
      >
        {selected && <SubstanceDetailBody substance={selected} />}
      </Modal>
    </div>
  )
}
