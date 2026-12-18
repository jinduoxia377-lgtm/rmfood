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
 * 视觉：与 pages/admin/AuditLogPage.tsx 同一套管理端语言（12 栅格表、统计卡、
 * 状态标签），刻意不新造一套表格组件。
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertCircle,
  Building2,
  Check,
  Copy,
  Download,
  Inbox,
  Mail,
  Phone,
  RotateCcw,
  Search,
  UserCheck,
  XCircle,
} from 'lucide-react'

import { EmptyState, Input, Pagination, Skeleton } from '@/components/ui'
import {
  collaborationAdminApi,
  type CollaborationInquiry,
  type InquiryStatus,
  type InquiryType,
} from '@/api/collaborationAdmin'

const PAGE_SIZE = 20

const STATUS_META: Record<InquiryStatus, { labelKey: string; cls: string; dot: string }> = {
  new: {
    labelKey: 'pages.collaborationInquiries.statusNew',
    cls: 'bg-[var(--color-primary-container)] text-[var(--color-primary-text)]',
    dot: 'bg-[var(--color-primary-surface)]',
  },
  contacted: {
    labelKey: 'pages.collaborationInquiries.statusContacted',
    cls: 'bg-info-100 text-info-700 dark:bg-info-300/25 dark:text-info-700',
    dot: 'bg-info-500',
  },
  closed: {
    labelKey: 'pages.collaborationInquiries.statusClosed',
    cls: 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800/60 dark:text-neutral-400',
    dot: 'bg-neutral-400',
  },
}

const TYPE_KEYS: Record<InquiryType, string> = {
  research: 'pages.collaborationInquiries.typeResearch',
  partnership: 'pages.collaborationInquiries.typePartnership',
  data: 'pages.collaborationInquiries.typeData',
  other: 'pages.collaborationInquiries.typeOther',
}

const STATUS_ORDER: InquiryStatus[] = ['new', 'contacted', 'closed']

export default function CollaborationInquiriesPage() {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()

  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<InquiryStatus | ''>('')
  const [type, setType] = useState<InquiryType | ''>('')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [copiedId, setCopiedId] = useState<number | null>(null)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState(false)

  /* 输入停顿 350ms 再发请求：分诊队列通常只有几十条，
     但没必要让每个按键都打一次后端（也避免 IME 组字中间态触发查询）。 */
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim())
      setPage(1)
    }, 350)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const { data, isLoading, isError } = useQuery({
    queryKey: ['collab-inquiries', page, status, type, search],
    queryFn: () =>
      collaborationAdminApi.list({
        page,
        page_size: PAGE_SIZE,
        status: status || undefined,
        inquiry_type: type || undefined,
        search: search || undefined,
      }),
  })

  const statusMutation = useMutation({
    mutationFn: (vars: { id: number; status: InquiryStatus }) =>
      collaborationAdminApi.updateStatus(vars.id, vars.status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['collab-inquiries'] })
    },
  })

  const items = data?.items ?? []
  const total = data?.total ?? 0
  const counts = data?.status_counts ?? { new: 0, contacted: 0, closed: 0 }
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const hasFilters = Boolean(status || type || search)

  const mutationError = statusMutation.error as
    | { response?: { status?: number } }
    | null
  const mutationErrorText =
    mutationError?.response?.status === 409
      ? t('pages.collaborationInquiries.updateFailedDup')
      : mutationError
        ? t('pages.collaborationInquiries.updateFailed')
        : null

  async function copyEmail(inquiry: CollaborationInquiry) {
    try {
      await navigator.clipboard.writeText(inquiry.email)
      setCopiedId(inquiry.id)
      window.setTimeout(
        () => setCopiedId((current) => (current === inquiry.id ? null : current)),
        1600,
      )
    } catch {
      /* 剪贴板在非安全上下文会被拒绝：静默失败，邮箱本身就在页面上可选。 */
    }
  }

  /** 导出当前筛选结果：后端回 blob，前端触发下载，文件名带日期。 */
  async function handleExport() {
    setExporting(true)
    setExportError(false)
    try {
      const blob = await collaborationAdminApi.exportCsv({
        status: status || undefined,
        inquiry_type: type || undefined,
        search: search || undefined,
      })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `collaboration_inquiries_${new Date()
        .toISOString()
        .slice(0, 10)
        .replace(/-/g, '')}.csv`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(url)
    } catch {
      setExportError(true)
    } finally {
      setExporting(false)
    }
  }

  const stats = [
    { key: 'new', labelKey: 'statNew', value: counts.new, icon: Inbox, color: 'from-primary-500 to-primary-600' },
    { key: 'contacted', labelKey: 'statContacted', value: counts.contacted, icon: UserCheck, color: 'from-info-500 to-info-600' },
    { key: 'closed', labelKey: 'statClosed', value: counts.closed, icon: XCircle, color: 'from-neutral-400 to-neutral-500' },
    { key: 'total', labelKey: 'statTotal', value: total, icon: Mail, color: 'from-accent-500 to-accent-600' },
  ] as const

  return (
    <div className="p-6 space-y-6">
      {/* 标题 */}
      <div>
        <h1 className="text-2xl font-bold text-[var(--text-primary)] flex items-center gap-2">
          <Inbox className="w-6 h-6 text-[var(--color-primary-surface)]" />
          {t('pages.collaborationInquiries.title')}
        </h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          {t('pages.collaborationInquiries.subtitle')}
        </p>
      </div>

      {/* 统计卡 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-[var(--space-apple-sm)]">
        {stats.map((stat) => {
          const Icon = stat.icon
          return (
            <div
              key={stat.key}
              className="bg-[var(--bg-secondary)] rounded-2xl border border-[var(--border-color)]/60 p-[var(--space-apple-md)] flex items-center gap-[var(--space-apple-sm)]"
            >
              <div
                className={`w-9 h-9 rounded-[var(--radius-Apple-sm)] bg-gradient-to-br ${stat.color} flex items-center justify-center shrink-0`}
              >
                <Icon size={16} className="text-white" />
              </div>
              <div>
                <p className="text-lg font-bold text-[var(--text-primary)]">{stat.value}</p>
                <p className="text-xs text-[var(--text-muted)]">
                  {t(`pages.collaborationInquiries.${stat.labelKey}`)}
                </p>
              </div>
            </div>
          )
        })}
      </div>

      {/* 筛选栏 */}
      <div className="flex flex-wrap items-center gap-[var(--space-apple-sm)]">
        <div className="flex-1 min-w-[200px] max-w-sm">
          <Input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder={t('pages.collaborationInquiries.searchPlaceholder')}
            prefix={<Search className="w-4 h-4" />}
            aria-label={t('pages.collaborationInquiries.searchPlaceholder')}
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-[var(--radius-Apple-md)] bg-[var(--bg-tertiary)]">
          <button
            type="button"
            onClick={() => {
              setStatus('')
              setPage(1)
            }}
            className={cn(
              'px-[var(--space-apple-sm)] py-1.5 rounded-[var(--radius-Apple-sm)] text-xs font-medium transition-all min-h-[44px] inline-flex items-center gap-1.5',
              !status
                ? 'bg-[var(--bg-secondary)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-muted)]',
            )}
          >
            {t('pages.collaborationInquiries.all')}
          </button>
          {STATUS_ORDER.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => {
                setStatus(status === value ? '' : value)
                setPage(1)
              }}
              className={cn(
                'px-[var(--space-apple-sm)] py-1.5 rounded-[var(--radius-Apple-sm)] text-xs font-medium transition-all min-h-[44px] inline-flex items-center gap-1.5',
                status === value
                  ? 'bg-[var(--bg-secondary)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-muted)]',
              )}
            >
              <span className={cn('w-1.5 h-1.5 rounded-full', STATUS_META[value].dot)} />
              {t(STATUS_META[value].labelKey)}
              <span className="tabular-nums text-[var(--text-muted)]">{counts[value]}</span>
            </button>
          ))}
        </div>

        <select
          value={type}
          onChange={(event) => {
            setType(event.target.value as InquiryType | '')
            setPage(1)
          }}
          aria-label={t('pages.collaborationInquiries.thType')}
          className="min-h-[44px] px-3 rounded-[var(--radius-Apple-sm)] text-xs bg-[var(--bg-secondary)] border border-[var(--border-color)]/60 text-[var(--text-secondary)]"
        >
          <option value="">{t('pages.collaborationInquiries.typeAll')}</option>
          {(Object.keys(TYPE_KEYS) as InquiryType[]).map((value) => (
            <option key={value} value={value}>
              {t(TYPE_KEYS[value])}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={handleExport}
          disabled={exporting || total === 0}
          className="min-h-[44px] px-3 inline-flex items-center gap-1.5 rounded-[var(--radius-Apple-sm)] text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-color)]/60 text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Download size={14} />
          {exporting
            ? t('pages.collaborationInquiries.exporting')
            : t('pages.collaborationInquiries.exportCsv')}
        </button>

        <span className="text-xs text-[var(--text-muted)] tabular-nums">
          {t('pages.collaborationInquiries.totalCount', { count: total })}
        </span>
      </div>

      {mutationErrorText || exportError ? (
        <p
          role="alert"
          className="text-xs text-danger-700 dark:text-danger-600 flex items-center gap-1.5"
        >
          <AlertCircle size={14} className="shrink-0" />
          {mutationErrorText ?? t('pages.collaborationInquiries.exportFailed')}
        </p>
      ) : null}

      {/* 列表 */}
      <div className="bg-[var(--bg-secondary)] rounded-2xl border border-[var(--border-color)]/60 dark:border-neutral-800/60 overflow-hidden">
        <div className="hidden sm:grid grid-cols-12 gap-4 px-5 py-[var(--space-apple-md)] text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider bg-[var(--bg-tertiary)]/50 border-b border-[var(--border-color)]/60 dark:border-neutral-800/60">
          <div className="col-span-2">{t('pages.collaborationInquiries.thTime')}</div>
          <div className="col-span-3">{t('pages.collaborationInquiries.thContact')}</div>
          <div className="col-span-1">{t('pages.collaborationInquiries.thType')}</div>
          <div className="col-span-2">{t('pages.collaborationInquiries.thStatus')}</div>
          <div className="col-span-4">{t('pages.collaborationInquiries.thMessage')}</div>
        </div>

        {isLoading ? (
          Array.from({ length: 5 }).map((_, index) => (
            <div
              key={index}
              className="px-5 py-[var(--space-apple-md)] border-b border-[var(--border-color)]/40"
            >
              <Skeleton className="h-4 w-full" />
            </div>
          ))
        ) : isError ? (
          <EmptyState
            icon={<AlertCircle className="w-10 h-10 text-[var(--text-muted)]" />}
            title={t('pages.collaborationInquiries.loadFailed')}
            description={t('pages.collaborationInquiries.loadFailedDesc')}
          />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Inbox className="w-10 h-10 text-[var(--text-muted)]" />}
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
          />
        ) : (
          items.map((inquiry) => {
            const meta = STATUS_META[inquiry.status]
            const busy =
              statusMutation.isPending && statusMutation.variables?.id === inquiry.id
            return (
              <div
                key={inquiry.id}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 px-5 py-[var(--space-apple-md)] border-b border-[var(--border-color)]/40 hover:bg-[var(--bg-tertiary)] dark:hover:bg-[var(--bg-tertiary)]/30 transition-colors"
              >
                {/* 时间 */}
                <div className="col-span-2 text-xs text-[var(--text-muted)]">
                  <span className="sm:hidden">{t('pages.collaborationInquiries.thTime')}：</span>
                  {new Date(inquiry.created_at).toLocaleString(i18n.language, {
                    year: 'numeric',
                    month: '2-digit',
                    day: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </div>

                {/* 联系人 */}
                <div className="col-span-3 min-w-0">
                  <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                    {inquiry.name}
                  </p>
                  <div className="flex items-center gap-1 mt-0.5 min-w-0">
                    <a
                      href={`mailto:${inquiry.email}`}
                      className="text-xs text-[var(--color-primary-surface)] hover:underline truncate"
                    >
                      {inquiry.email}
                    </a>
                    <button
                      type="button"
                      onClick={() => copyEmail(inquiry)}
                      aria-label={`${t('pages.collaborationInquiries.copyEmail')} ${inquiry.email}`}
                      title={t('pages.collaborationInquiries.copyEmail')}
                      className="shrink-0 inline-flex items-center justify-center w-6 h-6 rounded-[var(--radius-Apple-sm)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)] transition-colors"
                    >
                      {copiedId === inquiry.id ? (
                        <Check size={12} className="text-success-600" />
                      ) : (
                        <Copy size={12} />
                      )}
                    </button>
                    {copiedId === inquiry.id ? (
                      <span className="text-xs text-success-600">
                        {t('pages.collaborationInquiries.copied')}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-muted)] flex items-center gap-1 truncate">
                    {inquiry.organization ? (
                      <>
                        <Building2 size={11} className="shrink-0" />
                        <span className="truncate">{inquiry.organization}</span>
                      </>
                    ) : null}
                    {inquiry.phone ? (
                      <>
                        <Phone size={11} className="shrink-0 ml-1" />
                        <span className="truncate">{inquiry.phone}</span>
                      </>
                    ) : null}
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-muted)] flex items-center gap-1">
                    <Check size={11} className="text-success-600 shrink-0" />
                    {t('pages.collaborationInquiries.consentGiven')}
                  </p>
                </div>

                {/* 类型 */}
                <div className="col-span-1 text-xs text-[var(--text-secondary)]">
                  {t(TYPE_KEYS[inquiry.inquiry_type] ?? inquiry.inquiry_type)}
                </div>

                {/* 状态 + 操作 */}
                <div className="col-span-2 space-y-1.5">
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[var(--radius-Apple-sm)] text-xs font-medium',
                      meta.cls,
                    )}
                  >
                    <span className={cn('w-1.5 h-1.5 rounded-full', meta.dot)} />
                    {t(meta.labelKey)}
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {inquiry.status !== 'contacted' ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          statusMutation.mutate({ id: inquiry.id, status: 'contacted' })
                        }
                        className="min-h-[44px] px-2 inline-flex items-center gap-1 rounded-[var(--radius-Apple-sm)] text-xs text-info-700 dark:text-info-700 hover:bg-info-100 dark:hover:bg-info-300/25 disabled:opacity-50"
                      >
                        <UserCheck size={12} />
                        {t('pages.collaborationInquiries.actionContacted')}
                      </button>
                    ) : null}
                    {inquiry.status !== 'closed' ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          statusMutation.mutate({ id: inquiry.id, status: 'closed' })
                        }
                        className="min-h-[44px] px-2 inline-flex items-center gap-1 rounded-[var(--radius-Apple-sm)] text-xs text-[var(--text-muted)] hover:bg-[var(--bg-tertiary)] disabled:opacity-50"
                      >
                        <XCircle size={12} />
                        {t('pages.collaborationInquiries.actionClosed')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          statusMutation.mutate({ id: inquiry.id, status: 'new' })
                        }
                        className="min-h-[44px] px-2 inline-flex items-center gap-1 rounded-[var(--radius-Apple-sm)] text-xs text-[var(--text-muted)] hover:bg-[var(--bg-tertiary)] disabled:opacity-50"
                      >
                        <RotateCcw size={12} />
                        {t('pages.collaborationInquiries.actionReopen')}
                      </button>
                    )}
                  </div>
                </div>

                {/* 说明 */}
                <div className="col-span-4">
                  <p
                    className="text-xs text-[var(--text-secondary)] whitespace-pre-wrap break-words line-clamp-4"
                    title={inquiry.message}
                  >
                    {inquiry.message}
                  </p>
                  {inquiry.ip_address ? (
                    <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
                      {t('pages.collaborationInquiries.ip')}: {inquiry.ip_address}
                    </p>
                  ) : null}
                </div>
              </div>
            )
          })
        )}
      </div>

      {totalPages > 1 ? (
        <Pagination
          currentPage={page}
          totalPages={totalPages}
          onPageChange={setPage}
        />
      ) : null}
    </div>
  )
}

/** 与 pages/admin/AuditLogPage.tsx 相同的本地拼类名工具（避免为一个函数拉 clsx）。 */
function cn(...classes: (string | undefined | false)[]) {
  return classes.filter(Boolean).join(' ')
}
