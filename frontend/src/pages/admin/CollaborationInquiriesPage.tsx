/**
 * 合作意向分诊页（管理员）
 *
 * 背景：首页「携手推进药食同源配方研发」表单的 POST 端点一直在写
 * collaboration_inquiries，但没有任何读侧 —— 线索进了库，只有连库跑 SQL 才看得见。
 * 本页补上「谁能看、怎么跟进」：列表 + 状态流转（new → contacted → closed）。
 *
 * 权限：后端 GET/PATCH 都要求 ADMIN 角色（user:read / user:update），
 * 路由侧由 App.tsx 的 AdminGuard 再兜一层，非管理员根本进不来。
 *
 * 结构（2026-12 重构，解决骨架级问题）：
 * - 列表不再用「sm 起生效的 12 栅格伪表格」——它在 640–1199px 必然折行/截断；
 *   改为单列卡片行，字段按内容自适应，任何宽度都不需要表头。
 * - 新增详情层：≥1200px 常驻右栏（sticky），<1200px 右侧 Sheet。
 *   4000 字的意向说明终于有稳定的阅读面，不再只靠 line-clamp + title。
 * - 筛选/排序/分页/选中项写入 URL，刷新、分享、后退、站内通知深链都能还原。
 * - 状态流转带二次确认（关闭/改回待处理）与撤销条；批量操作走 allSettled。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertCircle,
  ArrowDownWideNarrow,
  ChevronRight,
  Download,
  FilterX,
  Inbox,
  Loader2,
  Mail,
  Search,
  X,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { useBreakpoint } from '@/hooks/useMobile'
import { useToastStore } from '@/stores/toastStore'
import {
  Dialog,
  DialogContent,
  DialogTitle,
  EmptyState,
  Input,
  Pagination,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from '@/components/ui'
import {
  collaborationAdminApi,
  type CollaborationInquiry,
  type InquirySort,
  type InquiryStatus,
  type InquiryType,
} from '@/api/collaborationAdmin'
import { StatusPill, TypeBadge } from './collaboration/InquiryBadges'
import { InquiryDetail } from './collaboration/InquiryDetail'
import {
  STATUS_META,
  STATUS_ORDER,
  TYPE_ORDER,
  formatAbsoluteTime,
  formatRelativeTime,
  typeLabelKey,
} from './collaboration/meta'

const PAGE_SIZE = 20
const ALL = 'all'

const VALID_STATUS = new Set<string>(STATUS_ORDER)
const VALID_TYPE = new Set<string>(TYPE_ORDER)

/** 从 URL 读取筛选参数，非法值一律当作「未筛选」。 */
function parseStatus(raw: string | null): InquiryStatus | '' {
  return raw && VALID_STATUS.has(raw) ? (raw as InquiryStatus) : ''
}
function parseType(raw: string | null): InquiryType | '' {
  return raw && VALID_TYPE.has(raw) ? (raw as InquiryType) : ''
}
function parseSort(raw: string | null): InquirySort {
  return raw === 'oldest' ? 'oldest' : 'newest'
}
function parsePage(raw: string | null): number {
  const value = Number(raw)
  return Number.isFinite(value) && value >= 1 ? Math.floor(value) : 1
}

/** 导出失败时把 blob 响应还原成后端 detail，否则前端只能显示「导出失败」。 */
async function extractExportErrorDetail(error: unknown): Promise<string | null> {
  const data = (error as { response?: { data?: unknown } })?.response?.data
  if (data instanceof Blob) {
    try {
      const text = await data.text()
      const parsed = JSON.parse(text) as { detail?: unknown }
      return typeof parsed.detail === 'string' ? parsed.detail : null
    } catch {
      return null
    }
  }
  const detail = (data as { detail?: unknown } | undefined)?.detail
  return typeof detail === 'string' ? detail : null
}

export default function CollaborationInquiriesPage() {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const addToast = useToastStore((state) => state.addToast)
  const { isDesktop } = useBreakpoint()
  const [searchParams, setSearchParams] = useSearchParams()

  const status = parseStatus(searchParams.get('status'))
  const type = parseType(searchParams.get('type'))
  const rawQuery = searchParams.get('q') ?? ''
  const search = rawQuery.trim()
  const sort = parseSort(searchParams.get('sort'))
  const page = parsePage(searchParams.get('page'))
  const rawId = Number(searchParams.get('id'))
  const selectedId = Number.isFinite(rawId) && rawId > 0 ? rawId : null

  /* 搜索框走「非受控 + 命令式回填」：避免在 effect 里 setState 触发级联渲染，
     同时让浏览器前进/后退或「清除筛选」能把输入框拉回 URL 的真实值。 */
  const searchRef = useRef<HTMLInputElement | null>(null)
  const searchTimer = useRef<number | null>(null)
  const composingRef = useRef(false)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const [pendingIds, setPendingIds] = useState<Set<number>>(new Set())
  const [statusError, setStatusError] = useState<{ id: number; text: string } | null>(null)
  const [undo, setUndo] = useState<{
    id: number
    name: string
    from: InquiryStatus
    to: InquiryStatus
  } | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [bulkBusy, setBulkBusy] = useState(false)
  const [bulkConfirm, setBulkConfirm] = useState(false)

  const updateParams = useCallback(
    (
      patch: Record<string, string | number | null | undefined>,
      options: { resetPage?: boolean; replace?: boolean } = {},
    ) => {
      const next = new URLSearchParams(searchParams)
      for (const [key, value] of Object.entries(patch)) {
        if (value === null || value === undefined || value === '') next.delete(key)
        else next.set(key, String(value))
      }
      if (options.resetPage) {
        next.delete('page')
        next.delete('id')
      }
      setSearchParams(next, { replace: options.replace ?? false })
    },
    [searchParams, setSearchParams],
  )

  /* 输入停顿 350ms 再写 URL；IME 组字期间不提交中间态。 */
  useEffect(() => {
    if (searchRef.current && searchRef.current.value !== rawQuery) {
      searchRef.current.value = rawQuery
    }
  }, [rawQuery])

  useEffect(
    () => () => {
      if (searchTimer.current) window.clearTimeout(searchTimer.current)
    },
    [],
  )

  const scheduleSearch = useCallback(
    (value: string) => {
      if (searchTimer.current) window.clearTimeout(searchTimer.current)
      searchTimer.current = window.setTimeout(() => {
        updateParams({ q: value.trim() || null }, { resetPage: true, replace: true })
      }, 350)
    },
    [updateParams],
  )

  const listQuery = useQuery({
    queryKey: ['collab-inquiries', page, status, type, search, sort],
    queryFn: () =>
      collaborationAdminApi.list({
        page,
        page_size: PAGE_SIZE,
        status: status || undefined,
        inquiry_type: type || undefined,
        search: search || undefined,
        sort,
      }),
    placeholderData: keepPreviousData,
  })

  const items = useMemo(() => listQuery.data?.items ?? [], [listQuery.data])
  const total = listQuery.data?.total ?? 0
  const pageSize = listQuery.data?.page_size ?? PAGE_SIZE
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const counts = listQuery.data?.status_counts ?? { new: 0, contacted: 0, closed: 0 }
  const hasFilters = Boolean(status || type || search)

  /* 页码越界（例如在第 2 页把最后一条处理掉）时回到最后一页，避免空列表死胡同。 */
  useEffect(() => {
    if (page > totalPages) {
      updateParams({ page: totalPages > 1 ? totalPages : null }, { replace: true })
    }
  }, [page, totalPages, updateParams])

  /* 选中项是「派生」的：URL 里没有 id 时，桌面端默认展开当前列表第一条。
     之前用一次性 effect 回写 id，导致换筛选/翻页后右栏退回空占位（看起来像坏了）；
     派生值不写 URL，深链（?id=）仍然优先，且不会在 effect 里 setState。 */
  const effectiveSelectedId =
    selectedId ?? (isDesktop && items.length > 0 ? items[0].id : null)

  const selectedInList = items.find((item) => item.id === effectiveSelectedId) ?? null
  const detailQuery = useQuery({
    queryKey: ['collab-inquiry', effectiveSelectedId],
    queryFn: () => collaborationAdminApi.get(effectiveSelectedId as number),
    enabled: Boolean(effectiveSelectedId) && !selectedInList,
  })
  const detail: CollaborationInquiry | null = selectedInList ?? detailQuery.data ?? null

  const mapStatusError = useCallback(
    (error: unknown): string => {
      const response = (error as { response?: { status?: number; data?: { detail?: unknown } } })
        ?.response
      const detailValue = response?.data?.detail
      if (response?.status === 404) return t('pages.collaborationInquiries.updateNotFound')
      if (response?.status === 403) return t('pages.collaborationInquiries.updateForbidden')
      if (response?.status === 409) {
        return detailValue === 'duplicate_active' || detailValue === 'duplicate'
          ? t('pages.collaborationInquiries.updateFailedDup')
          : t('pages.collaborationInquiries.updateFailed')
      }
      return t('pages.collaborationInquiries.updateFailed')
    },
    [t],
  )

  const statusMutation = useMutation({
    mutationFn: (vars: {
      id: number
      status: InquiryStatus
      from: InquiryStatus
      silent?: boolean
    }) => collaborationAdminApi.updateStatus(vars.id, vars.status),
    onMutate: (vars) => {
      setPendingIds((prev) => new Set(prev).add(vars.id))
      setStatusError(null)
    },
    onSuccess: (updated, vars) => {
      queryClient.setQueryData(['collab-inquiry', updated.id], updated)
      // 撤销本身不再生成新的撤销条，否则会无限套娃。
      if (!vars.silent) {
        setUndo({ id: updated.id, name: updated.name, from: vars.from, to: updated.status })
      }
    },
    onError: (error, vars) => {
      setStatusError({ id: vars.id, text: mapStatusError(error) })
    },
    onSettled: (_data, _error, vars) => {
      setPendingIds((prev) => {
        const next = new Set(prev)
        next.delete(vars.id)
        return next
      })
      queryClient.invalidateQueries({ queryKey: ['collab-inquiries'] })
    },
  })

  useEffect(() => {
    if (!undo) return
    const timer = window.setTimeout(() => setUndo(null), 8000)
    return () => window.clearTimeout(timer)
  }, [undo])

  const changeStatus = useCallback(
    (inquiry: CollaborationInquiry, nextStatus: InquiryStatus) => {
      statusMutation.mutate({ id: inquiry.id, status: nextStatus, from: inquiry.status })
    },
    [statusMutation],
  )

  async function handleExport() {
    setExporting(true)
    setExportError(null)
    try {
      const blob = await collaborationAdminApi.exportCsv({
        status: status || undefined,
        inquiry_type: type || undefined,
        search: search || undefined,
      })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `collaboration-inquiries-${new Date().toISOString().slice(0, 10)}.csv`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(url)
      addToast({ type: 'success', title: t('pages.collaborationInquiries.exportDone') })
    } catch (error) {
      const detailValue = await extractExportErrorDetail(error)
      setExportError(
        detailValue === 'too_many_rows'
          ? t('pages.collaborationInquiries.exportTooLarge')
          : t('pages.collaborationInquiries.exportFailed'),
      )
    } finally {
      setExporting(false)
    }
  }

  async function handleBulkStatus(nextStatus: InquiryStatus) {
    const ids = Array.from(selectedIds)
    if (ids.length === 0) return
    setBulkBusy(true)
    setBulkConfirm(false)
    const results = await Promise.allSettled(
      ids.map((id) => collaborationAdminApi.updateStatus(id, nextStatus)),
    )
    const succeeded = results.filter((result) => result.status === 'fulfilled').length
    const failed = results.length - succeeded
    setBulkBusy(false)
    setSelectedIds(new Set())
    await queryClient.invalidateQueries({ queryKey: ['collab-inquiries'] })
    addToast({
      type: failed === 0 ? 'success' : 'warning',
      title:
        failed === 0
          ? t('pages.collaborationInquiries.bulkDone', { count: succeeded })
          : t('pages.collaborationInquiries.bulkPartial', { done: succeeded, failed }),
    })
  }

  function clearFilters() {
    if (searchRef.current) searchRef.current.value = ''
    setSearchParams({}, { replace: false })
  }

  const allSelected = items.length > 0 && items.every((item) => selectedIds.has(item.id))
  const selectedIndex = effectiveSelectedId
    ? items.findIndex((item) => item.id === effectiveSelectedId)
    : -1
  const activeFilters: string[] = []
  if (status) activeFilters.push(t(STATUS_META[status].labelKey))
  if (type) activeFilters.push(t(typeLabelKey(type)))
  if (search) activeFilters.push(`“${search}”`)

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-4 py-1 sm:space-y-5">
      {/* ── 页头 ── */}
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-Apple-sm)] bg-[var(--color-primary-container)] text-[var(--color-primary-text)]">
              <Inbox size={18} aria-hidden="true" />
            </span>
            <h1 className="truncate text-xl font-bold leading-tight text-[var(--text-primary)] sm:text-2xl">
              {t('pages.collaborationInquiries.title')}
            </h1>
          </div>
          {/* 小屏上这段说明占两行、把列表推到首屏之外，只在大屏显示。 */}
          <p className="mt-1.5 hidden text-sm leading-relaxed text-[var(--text-muted)] sm:block">
            {t('pages.collaborationInquiries.subtitle')}
          </p>
        </div>

        <button
          type="button"
          onClick={handleExport}
          disabled={exporting || total === 0}
          aria-busy={exporting || undefined}
          aria-label={
            exporting
              ? t('pages.collaborationInquiries.exporting')
              : t('pages.collaborationInquiries.exportCsv')
          }
          className="inline-flex min-h-[44px] w-11 shrink-0 items-center justify-center gap-2 rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)] bg-[var(--bg-secondary)] px-0 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:px-4"
        >
          {exporting ? (
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
          ) : (
            <Download size={16} aria-hidden="true" />
          )}
          <span className="hidden sm:inline">
            {exporting
              ? t('pages.collaborationInquiries.exporting')
              : t('pages.collaborationInquiries.exportCsv')}
          </span>
        </button>
      </header>

      {exportError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[var(--radius-Apple-sm)] border border-[var(--color-error-border)] bg-[var(--color-error-bg)] px-3 py-2 text-sm text-[var(--color-error-text)]"
        >
          <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span className="flex-1">{exportError}</span>
          <button
            type="button"
            onClick={() => setExportError(null)}
            aria-label={t('pages.collaborationInquiries.dismiss')}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded hover:bg-[var(--color-error-bg)]"
          >
            <X size={14} />
          </button>
        </div>
      ) : null}

      {/* ── 状态概览（可点击 = 筛选；数字只出现一次） ── */}
      <section aria-label={t('pages.collaborationInquiries.summaryLabel')}>
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          {STATUS_ORDER.map((value) => {
            const meta = STATUS_META[value]
            const Icon = meta.icon
            const active = status === value
            return (
              <button
                key={value}
                type="button"
                onClick={() =>
                  updateParams({ status: active ? null : value }, { resetPage: true })
                }
                aria-pressed={active}
                className={cn(
                  'group flex flex-col items-center gap-1 rounded-[var(--radius-Apple-md)] border px-3 py-2.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] sm:flex-row sm:items-center sm:gap-3 sm:px-4 sm:py-3 sm:text-left',
                  active
                    ? meta.activeCard
                    : 'border-[var(--border-color)] bg-[var(--bg-secondary)] hover:bg-[var(--bg-tertiary)]',
                )}
              >
                <span
                  className={cn(
                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-full sm:h-8 sm:w-8',
                    meta.pill,
                  )}
                  aria-hidden="true"
                >
                  <Icon size={15} />
                </span>
                <span className="flex min-w-0 flex-col-reverse items-center gap-0.5 sm:flex-1 sm:flex-row sm:items-baseline sm:justify-between">
                  <span className="truncate text-xs font-medium text-[var(--text-secondary)]">
                    {t(meta.labelKey)}
                  </span>
                  <span className="text-lg font-semibold leading-none tabular-nums text-[var(--text-primary)] sm:text-2xl">
                    {listQuery.isLoading || listQuery.isError ? '—' : counts[value]}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      </section>

      {/* ── 筛选工具栏 ── */}
      <section
        aria-label={t('pages.collaborationInquiries.filterLabel')}
        className="flex flex-col gap-2.5 rounded-[var(--radius-Apple-md)] border border-[var(--border-color)] bg-[var(--bg-secondary)] p-3 sm:p-4 lg:flex-row lg:items-center"
      >
        <div className="min-w-0 flex-1 lg:max-w-md">
          <Input
            ref={searchRef}
            type="search"
            size="sm"
            defaultValue={rawQuery}
            onChange={(event) => {
              if (!composingRef.current) scheduleSearch(event.target.value)
            }}
            onCompositionStart={() => {
              composingRef.current = true
            }}
            onCompositionEnd={(event) => {
              composingRef.current = false
              scheduleSearch((event.target as HTMLInputElement).value)
            }}
            placeholder={t('pages.collaborationInquiries.searchPlaceholder')}
            aria-label={t('pages.collaborationInquiries.searchPlaceholder')}
            prefix={<Search size={15} aria-hidden="true" />}
            className="bg-[var(--bg-tertiary)]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-[136px]">
            <Select
              value={type || ALL}
              onValueChange={(value) =>
                updateParams({ type: value === ALL ? null : value }, { resetPage: true })
              }
            >
              <SelectTrigger
                aria-label={t('pages.collaborationInquiries.typeAll')}
                className="bg-[var(--bg-tertiary)]"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>
                  {t('pages.collaborationInquiries.typeAll')}
                </SelectItem>
                {TYPE_ORDER.map((value) => (
                  <SelectItem key={value} value={value}>
                    {t(typeLabelKey(value))}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="min-w-[148px]">
            <Select
              value={sort}
              onValueChange={(value) =>
                updateParams({ sort: value === 'newest' ? null : value }, { replace: true })
              }
            >
              <SelectTrigger
                aria-label={t('pages.collaborationInquiries.sortLabel')}
                className="bg-[var(--bg-tertiary)]"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="newest">
                  {t('pages.collaborationInquiries.sortNewest')}
                </SelectItem>
                <SelectItem value="oldest">
                  {t('pages.collaborationInquiries.sortOldest')}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
            <ArrowDownWideNarrow size={13} aria-hidden="true" />
            <span aria-live="polite">
              {listQuery.isError
                ? '—'
                : t('pages.collaborationInquiries.totalCount', { count: total })}
            </span>
            {listQuery.isFetching ? (
              <Loader2 size={13} className="animate-spin" aria-hidden="true" />
            ) : null}
          </span>

          {hasFilters ? (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-[var(--radius-Apple-sm)] px-2 text-xs font-medium text-[var(--color-primary-text)] transition-colors hover:bg-[var(--color-primary-container)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
            >
              <FilterX size={13} aria-hidden="true" />
              {t('pages.collaborationInquiries.clearFilters')}
            </button>
          ) : null}
        </div>
      </section>

      {activeFilters.length > 0 ? (
        <p className="text-xs text-[var(--text-muted)]">
          {t('pages.collaborationInquiries.filtersActive')}
          {' · '}
          {activeFilters.join(' / ')}
        </p>
      ) : null}

      {/* ── 列表 + 详情 ── */}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
        <section
          aria-label={t('pages.collaborationInquiries.listLabel')}
          aria-busy={listQuery.isFetching || undefined}
          className="min-w-0 overflow-hidden rounded-[var(--radius-Apple-lg)] border border-[var(--border-color)] bg-[var(--bg-secondary)]"
        >
          {/* 列表头：全选 / 批量条 */}
          <div className="flex min-h-[52px] flex-wrap items-center gap-2 border-b border-[var(--border-color)] px-3 py-2">
            {selectedIds.size > 0 ? (
              <>
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  {t('pages.collaborationInquiries.selectedCount', { count: selectedIds.size })}
                </span>
                <div className="ml-auto flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => handleBulkStatus('contacted')}
                    className="inline-flex min-h-[44px] items-center gap-1 rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)] px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] disabled:opacity-50"
                  >
                    {t('pages.collaborationInquiries.bulkContacted')}
                  </button>
                  {bulkConfirm ? (
                    <>
                      <button
                        type="button"
                        disabled={bulkBusy}
                        onClick={() => handleBulkStatus('closed')}
                        className="inline-flex min-h-[44px] items-center rounded-[var(--radius-Apple-sm)] bg-[var(--color-danger-surface)] px-2.5 text-xs font-medium text-white transition-colors hover:bg-[var(--color-danger-surface-deep)] disabled:opacity-50"
                      >
                        {t('pages.collaborationInquiries.confirm')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setBulkConfirm(false)}
                        className="inline-flex min-h-[44px] items-center rounded-[var(--radius-Apple-sm)] px-2 text-xs text-[var(--text-muted)] hover:bg-[var(--bg-tertiary)]"
                      >
                        {t('pages.collaborationInquiries.cancel')}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => setBulkConfirm(true)}
                      className="inline-flex min-h-[44px] items-center rounded-[var(--radius-Apple-sm)] border border-[var(--color-error-border)] px-2.5 text-xs font-medium text-[var(--color-error-text)] hover:bg-[var(--color-error-bg)] disabled:opacity-50"
                    >
                      {t('pages.collaborationInquiries.bulkClosed')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedIds(new Set())
                      setBulkConfirm(false)
                    }}
                    className="inline-flex min-h-[44px] items-center rounded-[var(--radius-Apple-sm)] px-2 text-xs text-[var(--text-muted)] hover:bg-[var(--bg-tertiary)]"
                  >
                    {t('pages.collaborationInquiries.clearSelection')}
                  </button>
                  {bulkBusy ? (
                    <Loader2 size={14} className="animate-spin text-[var(--text-muted)]" aria-hidden="true" />
                  ) : null}
                </div>
              </>
            ) : (
              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={allSelected}
                  disabled={items.length === 0}
                  onChange={(event) => {
                    if (event.target.checked) {
                      setSelectedIds(new Set(items.map((item) => item.id)))
                    } else {
                      setSelectedIds(new Set())
                    }
                  }}
                  className="h-4 w-4 rounded border-[var(--border-color)] accent-[var(--color-primary)]"
                />
                {t('pages.collaborationInquiries.selectAll')}
              </label>
            )}
          </div>

          {listQuery.isLoading ? (
            <ListSkeleton />
          ) : listQuery.isError && items.length === 0 ? (
            <div className="p-4">
              <EmptyState
                variant="error"
                icon={<AlertCircle size={28} />}
                title={t('pages.collaborationInquiries.loadFailed')}
                description={t('pages.collaborationInquiries.loadFailedDesc')}
                action={
                  <button
                    type="button"
                    onClick={() => listQuery.refetch()}
                    className="inline-flex min-h-[44px] items-center rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)] px-4 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]"
                  >
                    {t('pages.collaborationInquiries.retry')}
                  </button>
                }
              />
            </div>
          ) : items.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={<Inbox size={28} />}
                title={
                  hasFilters
                    ? t('pages.collaborationInquiries.emptyFiltered')
                    : t('pages.collaborationInquiries.empty')
                }
                description={
                  hasFilters
                    ? t('pages.collaborationInquiries.emptyFilteredDesc')
                    : t('pages.collaborationInquiries.emptyDesc')
                }
                action={
                  hasFilters ? (
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="inline-flex min-h-[44px] items-center rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)] px-4 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]"
                    >
                      {t('pages.collaborationInquiries.clearFilters')}
                    </button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <>
              {listQuery.isError ? (
                <p
                  role="alert"
                  className="border-b border-[var(--border-color)] bg-[var(--color-error-bg)] px-3 py-2 text-xs text-[var(--color-error-text)]"
                >
                  {t('pages.collaborationInquiries.staleWarning')}
                </p>
              ) : null}
              <ul className="divide-y divide-[var(--border-color)]">
                {items.map((inquiry) => {
                  const isSelected = inquiry.id === effectiveSelectedId
                  const isChecked = selectedIds.has(inquiry.id)
                  return (
                    <li
                      key={inquiry.id}
                      className={cn(
                        'flex items-stretch transition-colors',
                        isSelected
                          ? 'bg-[var(--color-primary-container)]/45'
                          : 'hover:bg-[var(--bg-tertiary)]/60',
                      )}
                    >
                      <label className="flex w-10 shrink-0 cursor-pointer items-start justify-center pt-4 sm:w-11">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(event) => {
                            setSelectedIds((prev) => {
                              const next = new Set(prev)
                              if (event.target.checked) next.add(inquiry.id)
                              else next.delete(inquiry.id)
                              return next
                            })
                          }}
                          aria-label={t('pages.collaborationInquiries.selectRow', {
                            name: inquiry.name,
                          })}
                          className="h-4 w-4 rounded border-[var(--border-color)] accent-[var(--color-primary)]"
                        />
                      </label>

                      <button
                        type="button"
                        onClick={() => updateParams({ id: inquiry.id })}
                        aria-current={isSelected ? 'true' : undefined}
                        aria-label={t('pages.collaborationInquiries.openRow', {
                          name: inquiry.name,
                        })}
                        className="min-w-0 flex-1 py-3 pr-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-primary)]"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              'h-1.5 w-1.5 shrink-0 rounded-full',
                              STATUS_META[inquiry.status]?.dot ?? STATUS_META.new.dot,
                            )}
                            aria-hidden="true"
                          />
                          <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                            {inquiry.name}
                          </span>
                          <StatusPill status={inquiry.status} size="sm" className="shrink-0" />
                          <span
                            className="ml-auto shrink-0 text-xs tabular-nums text-[var(--text-muted)]"
                            title={formatAbsoluteTime(inquiry.created_at, i18n.language)}
                          >
                            {formatRelativeTime(inquiry.created_at, i18n.language)}
                          </span>
                        </div>

                        <div className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-[var(--text-muted)]">
                          <Mail size={11} className="shrink-0" aria-hidden="true" />
                          <span className="truncate">{inquiry.email}</span>
                          {inquiry.organization ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{inquiry.organization}</span>
                            </>
                          ) : null}
                        </div>

                        <p className="mt-1 line-clamp-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-[var(--text-secondary)]">
                          {inquiry.message}
                        </p>

                        <div className="mt-1.5 flex items-center gap-2">
                          <TypeBadge inquiryType={inquiry.inquiry_type} />
                          {inquiry.phone ? (
                            <span className="truncate text-xs text-[var(--text-muted)]">
                              {inquiry.phone}
                            </span>
                          ) : null}
                        </div>
                      </button>

                      <ChevronRight
                        size={16}
                        className="my-auto mr-2 shrink-0 text-[var(--text-muted)]"
                        aria-hidden="true"
                      />
                    </li>
                  )
                })}
              </ul>
            </>
          )}

          {totalPages > 1 ? (
            <div className="border-t border-[var(--border-color)] px-3 py-2">
              <Pagination
                currentPage={page}
                totalPages={totalPages}
                total={total}
                pageSize={pageSize}
                onPageChange={(nextPage) =>
                  updateParams({ page: nextPage > 1 ? nextPage : null })
                }
              />
            </div>
          ) : null}
        </section>

        {/* 桌面右栏详情 */}
        <aside className="hidden xl:block">
          <div className="sticky top-2 flex max-h-[calc(100dvh-140px)] flex-col overflow-hidden rounded-[var(--radius-Apple-lg)] border border-[var(--border-color)] bg-[var(--bg-secondary)]">
            {detail ? (
              <InquiryDetail
                key={detail.id}
                inquiry={detail}
                locale={i18n.language}
                busy={pendingIds.has(detail.id)}
                errorText={statusError?.id === detail.id ? statusError.text : null}
                onStatus={(nextStatus) => changeStatus(detail, nextStatus)}
                hasPrev={selectedIndex > 0}
                hasNext={selectedIndex >= 0 && selectedIndex < items.length - 1}
                onPrev={() => {
                  if (selectedIndex > 0) updateParams({ id: items[selectedIndex - 1].id })
                }}
                onNext={() => {
                  if (selectedIndex >= 0 && selectedIndex < items.length - 1) {
                    updateParams({ id: items[selectedIndex + 1].id })
                  }
                }}
              />
            ) : detailQuery.isLoading ? (
              <div className="space-y-3 p-4">
                <Skeleton className="h-6 w-2/3" />
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-24 w-full" />
              </div>
            ) : (
              <div className="flex h-full min-h-[360px] flex-col items-center justify-center gap-2 p-6 text-center">
                <Inbox size={26} className="text-[var(--text-muted)]" aria-hidden="true" />
                <p className="text-sm font-medium text-[var(--text-secondary)]">
                  {t('pages.collaborationInquiries.detailEmptyTitle')}
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  {t('pages.collaborationInquiries.detailEmptyDesc')}
                </p>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* 撤销条。断点必须是 1024px，不是 sm(640)：底部导航在 <1024px 一直存在，
          原来 640–1023 用 sm:bottom-6 会把撤销条直接压在导航和页脚上。
          导航之上再留 12px 呼吸 + iOS 安全区。 */}
      {undo ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[calc(var(--bottom-nav-height,64px)+var(--safe-area-inset-bottom,0px)+12px)] left-1/2 z-[900] flex w-[min(92vw,420px)] -translate-x-1/2 items-center gap-2 rounded-[var(--radius-Apple-md)] border border-[var(--border-color)] bg-[var(--bg-secondary)] px-3 py-2 shadow-lg min-[1024px]:bottom-6"
        >
          <span className="min-w-0 flex-1 text-xs text-[var(--text-secondary)]">
            {t('pages.collaborationInquiries.statusUpdated', {
              status: t(STATUS_META[undo.to].labelKey),
              name: undo.name,
            })}
          </span>
          <button
            type="button"
            onClick={() => {
              statusMutation.mutate({
                id: undo.id,
                status: undo.from,
                from: undo.to,
                silent: true,
              })
              setUndo(null)
            }}
            className="inline-flex min-h-[44px] shrink-0 items-center rounded-[var(--radius-Apple-sm)] px-2.5 text-xs font-semibold text-[var(--color-primary-text)] hover:bg-[var(--color-primary-container)]"
          >
            {t('pages.collaborationInquiries.undo')}
          </button>
          <button
            type="button"
            onClick={() => setUndo(null)}
            aria-label={t('pages.collaborationInquiries.dismiss')}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded hover:bg-[var(--bg-tertiary)]"
          >
            <X size={14} />
          </button>
        </div>
      ) : null}

      {/* <1200px：详情 Sheet */}
      <Dialog
        open={!isDesktop && Boolean(effectiveSelectedId)}
        onOpenChange={(open) => {
          if (!open) updateParams({ id: null })
        }}
      >
        <DialogContent
          maxWidth="480px"
          className="sm:left-auto sm:right-0 sm:top-0 sm:bottom-0 sm:h-auto sm:max-h-none sm:translate-x-0 sm:translate-y-0 sm:rounded-none sm:rounded-l-[var(--radius-Apple-lg)] sm:border-0 sm:border-l sm:border-[var(--border-color)]"
          aria-describedby={undefined}
        >
          <DialogTitle className="sr-only">
            {detail?.name ?? t('pages.collaborationInquiries.detailEmptyTitle')}
          </DialogTitle>
          {detail ? (
            <InquiryDetail
              key={detail.id}
              inquiry={detail}
              locale={i18n.language}
              busy={pendingIds.has(detail.id)}
              errorText={statusError?.id === detail.id ? statusError.text : null}
              onStatus={(nextStatus) => changeStatus(detail, nextStatus)}
              hasPrev={selectedIndex > 0}
              hasNext={selectedIndex >= 0 && selectedIndex < items.length - 1}
              onPrev={() => {
                if (selectedIndex > 0) updateParams({ id: items[selectedIndex - 1].id })
              }}
              onNext={() => {
                if (selectedIndex >= 0 && selectedIndex < items.length - 1) {
                  updateParams({ id: items[selectedIndex + 1].id })
                }
              }}
              sheet
            />
          ) : (
            <div className="flex h-full flex-col gap-3 p-5">
              <Skeleton className="h-6 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-32 w-full" />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

function ListSkeleton() {
  return (
    <ul className="divide-y divide-[var(--border-color)]" aria-hidden="true">
      {Array.from({ length: 5 }).map((_, index) => (
        <li key={index} className="flex gap-3 px-4 py-3.5">
          <Skeleton className="h-4 w-4 rounded" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3 w-56" />
            <Skeleton className="h-3 w-full max-w-md" />
          </div>
        </li>
      ))}
    </ul>
  )
}
