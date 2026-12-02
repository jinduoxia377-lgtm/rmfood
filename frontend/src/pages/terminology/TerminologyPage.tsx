/**
 * 术语管理页面
 * 覆盖后端 18 个 API 端点：
 * - 术语分类 CRUD (5 个端点)
 * - 术语 CRUD (5 个端点)
 * - 术语验证 (2 个端点)
 * - 术语搜索 (2 个端点)
 * - 术语建议 (1 个端点)
 * - 术语变体 CRUD (3 个端点)
 * - 标准化规则 CRUD (4 个端点)
 * - 统计 (1 个端点)
 *
 * 阶段 1「专业底座」：
 * - 全量 i18n（5 Tab 正文 + toast + a11y 文案）
 * - 全部 mutation 接入 toast 反馈（成功/失败）+ isPending 禁用
 * - 各查询补错误态 + 重试（替换静默 return null）
 * - 规则 Tab 行内启停 Switch + 编辑
 * - 按角色隐藏写控件（仅 ADMIN/FORMULATOR）
 * - 删除确认改设计系统 Modal
 * - 空态 CTA、图标按钮 aria-label、折叠按钮 aria-expanded
 */
import { useState, useMemo, useEffect, useRef, useCallback, Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Input, Button, Badge, Modal, Pagination, Card, CardHeader, CardTitle, CardContent, Tabs, TabsList, TabsTrigger, TabsContent,
  StatCard, Switch, Checkbox, Progress,
} from '@/components/ui'
import * as terminologyApi from '@/api/terminology'
import type { Term, TermCategory, TermCategoryCreate, TermValidationResponse, TermVariantCreate } from '@/api/terminology'
import { activityApi } from '@/api/activity'
import {
  BookOpen, Search, Settings, Plus, Trash2, Edit2, Check,
  List, Database, RefreshCw, Clock, Download, ChevronDown, ChevronRight,
  Type, AlertTriangle, X, Info,
} from 'lucide-react'
import i18n from '@/i18n'
import { TableSkeleton, EmptyState } from '@/components/ui'
import { useToast } from '@/components/ui/Toast'
import { useAuthStore } from '@/stores/auth'

// ═══════════════════════════════════════════════
// 工具函数
// ═══════════════════════════════════════════════

/** 将 axios 错误响应统一格式化为可读消息（detail 可能是对象或字符串） */
function formatApiError(e: unknown, fallback: string): string {
  const detail = (e as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail
  if (typeof detail === 'string') return detail
  if (detail && typeof detail === 'object') {
    const msg = (detail as { message?: string }).message
    if (msg) return msg
  }
  return fallback
}

/** 当前用户是否具备写权限（ADMIN/FORMULATOR）；只读角色仅可查看 */
function useCanWrite(): boolean {
  const user = useAuthStore((s) => s.user)
  const role = String((user?.role as unknown) ?? '').toLowerCase()
  return role === 'admin' || role === 'formulator'
}

function buildCategoryTree(flat: TermCategory[]): TermCategory[] {
  const map = new Map<number, TermCategory>()
  const roots: TermCategory[] = []
  flat?.forEach((c) => map.set(c.id, { ...c, children: [] }))
  flat?.forEach((c) => {
    if (c.parent_id && map.has(c.parent_id)) {
      (map.get(c.parent_id)?.children || []).push(c)
    } else {
      roots.push(c)
    }
  })
  return roots
}

function formatRelativeTime(dateStr?: string): string {
  if (!dateStr) return ''
  const date = new Date(dateStr)
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffMin = Math.floor(diffMs / 60000)
  if (diffMin < 1) return i18n.t('pages.terminology.justNow')
  if (diffMin < 60) return i18n.t('pages.terminology.minutesAgo', { n: diffMin })
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return i18n.t('pages.terminology.hoursAgo', { n: diffHr })
  const diffDay = Math.floor(diffHr / 24)
  return i18n.t('pages.terminology.daysAgo', { n: diffDay })
}

/** 防抖值：延迟同步源值，避免列表查询随每次击键发请求（阶段 1 目标 6） */
function useDebouncedValue<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return debounced
}

// ═══════════════════════════════════════════════
// 共享子组件
// ═══════════════════════════════════════════════

/** 查询错误态（替换静默 return null）：带「重试」按钮 */
function QueryErrorState({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation()
  return (
    <Card>
      <CardContent className="p-[var(--space-apple-lg)]">
        <EmptyState
          variant="error"
          icon={<AlertTriangle size={48} aria-hidden="true" />}
          title={t('pages.terminology.loadFailed')}
          description={t('pages.terminology.loadFailedDesc')}
          action={
            <Button variant="secondary" size="sm" onClick={onRetry}>
              <RefreshCw className="w-4 h-4 mr-1" aria-hidden="true" />
              {t('pages.terminology.retry')}
            </Button>
          }
        />
      </CardContent>
    </Card>
  )
}

/** 删除确认对话框（受控，替换 window.confirm） */
function DeleteConfirmDialog({
  open,
  onCancel,
  onConfirm,
  isPending,
  description,
}: {
  open: boolean
  onCancel: () => void
  onConfirm: () => void
  isPending: boolean
  description: string
}) {
  const { t } = useTranslation()
  return (
    <Modal open={open} onClose={onCancel} title={t('pages.terminology.deleteTitle')} size="sm">
      <div className="space-y-[var(--space-apple-md)]">
        <p className="text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{description}</p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={isPending}>
            {t('pages.terminology.cancel')}
          </Button>
          <Button variant="danger" onClick={onConfirm} loading={isPending}>
            {t('pages.terminology.delete')}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

/** 术语详情抽屉（阶段 1 目标 7）：右侧滑入面板，替换内联展开行 */
function TermDetailDrawer({
  term,
  categoryName,
  onClose,
  onEdit,
  canWrite,
}: {
  term: Term | null
  categoryName: string
  onClose: () => void
  onEdit: (term: Term) => void
  canWrite: boolean
}) {
  const { t } = useTranslation()

  // Escape 关闭 + 打开时锁定背景滚动
  useEffect(() => {
    if (!term) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [term, onClose])

  if (!term) return null

  const rows: { label: string; value?: string | number | null }[] = [
    { label: t('pages.terminology.colNameEn'), value: term.term_en },
    { label: t('pages.terminology.termPinyin'), value: term.pinyin },
    { label: t('pages.terminology.colCategory'), value: categoryName },
    { label: t('pages.terminology.termDetailSubcategory'), value: term.subcategory },
    { label: t('pages.terminology.termDetailUnit'), value: term.unit },
    { label: t('pages.terminology.termDetailSource'), value: term.source },
    { label: t('pages.terminology.termConfidence'), value: (term.confidence ?? 1).toFixed(2) },
    { label: t('pages.terminology.termDetailCreated'), value: term.created_at ? formatRelativeTime(term.created_at) : '' },
    { label: t('pages.terminology.termDetailUpdated'), value: term.updated_at ? formatRelativeTime(term.updated_at) : '' },
  ]

  const chipGroups = [
    { label: t('pages.terminology.termDetailSynonyms'), items: term.synonyms },
    { label: t('pages.terminology.termDetailExamples'), items: term.examples },
    { label: t('pages.terminology.termDetailRelated'), items: term.related_terms },
  ]

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={term.term}>
      {/* 遮罩 */}
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden="true" />
      {/* 右侧面板 */}
      <aside className="absolute right-0 top-0 h-full w-full max-w-md bg-[var(--bg-secondary)] dark:bg-[var(--bg-primary)] shadow-xl flex flex-col animate-in slide-in-from-right duration-200">
        <header className="flex items-start justify-between gap-3 px-6 py-5 border-b border-[var(--border-color)]">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold truncate">{term.term}</h2>
            <div className="mt-1">
              <Badge variant={term.is_standard ? 'success' : 'info'} size="sm">
                {term.is_standard ? t('pages.terminology.termStandardYes') : t('pages.terminology.termStandardNo')}
              </Badge>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label={t('pages.terminology.drawerClose')}
            title={t('pages.terminology.drawerClose')}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-[var(--radius-Apple-sm)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)]"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5 text-sm">
          {term.definition && (
            <section>
              <h3 className="font-medium mb-1">{t('pages.terminology.termDetailDefinition')}</h3>
              <p className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] leading-relaxed whitespace-pre-wrap">{term.definition}</p>
            </section>
          )}

          <section>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
              {rows
                .filter((r) => r.value !== undefined && r.value !== null && r.value !== '')
                .map((r) => (
                  <div key={r.label} className="contents">
                    <dt className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{r.label}</dt>
                    <dd className="break-words">{r.value}</dd>
                  </div>
                ))}
            </dl>
          </section>

          {chipGroups.map(
            (g) =>
              g.items && g.items.length > 0 && (
                <section key={g.label}>
                  <h3 className="font-medium mb-1">{g.label}</h3>
                  <div className="flex flex-wrap gap-2">
                    {g.items.map((item, i) => (
                      <Badge key={`${item}-${i}`} variant="neutral" size="sm">
                        {item}
                      </Badge>
                    ))}
                  </div>
                </section>
              ),
          )}
        </div>

        {canWrite && (
          <footer className="px-6 py-4 border-t border-[var(--border-color)] flex justify-end gap-2">
            <Button variant="primary" size="sm" onClick={() => onEdit(term)}>
              <Edit2 className="w-4 h-4 mr-1" aria-hidden="true" />
              {t('pages.terminology.edit')}
            </Button>
          </footer>
        )}
      </aside>
    </div>
  )
}

// ═══════════════════════════════════════════════
// 主页面
// ═══════════════════════════════════════════════

export default function TerminologyPage() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [activeTab, setActiveTab] = useState('categories')
  // 由「分类术语分布」迷你图点击跳转到 terms Tab 并按该分类过滤（阶段 2 目标 2）
  const [termCategoryFilter, setTermCategoryFilter] = useState<number | undefined>()
  const canWrite = useCanWrite()

  /** 分布图条目点击：切到 terms Tab 并应用该分类过滤 */
  const handleCategorySelect = useCallback((categoryId: number) => {
    setTermCategoryFilter(categoryId)
    setActiveTab('terms')
  }, [])

  /**
   * 刷新全部 terminology-* 查询（阶段 2 目标 7）。
   * 注意：react-query 前缀匹配是数组逐元素前缀，'terminology' 不能匹配 'terminology-terms'
   * （字符串首段不等于数组首元素），因此必须显式列出全部 key 前缀。
   */
  const refreshAll = useCallback(() => {
    const keys = [
      'terminology-statistics',
      'terminology-categories',
      'terminology-terms',
      'terminology-terms-all',
      'terminology-variants',
      'terminology-rules',
      'terminology-activity',
    ]
    keys.forEach((k) => queryClient.invalidateQueries({ queryKey: [k] }))
  }, [queryClient])

  return (
    <div className="space-y-6 max-w-[1600px] mx-auto px-[var(--space-apple-md)] sm:px-6 lg:px-8 py-[var(--space-apple-lg)]">
      {/* 欢迎横幅（surface-primary 实底，对齐 DashboardPage） */}
      <div className="surface-primary rounded-[var(--radius-Apple-md)] p-[var(--space-apple-lg)] shadow-sm">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-[var(--space-apple-md)]">
          <div>
            <h1 className="text-xl font-semibold leading-snug tracking-tight">{t('pages.terminology.title')}</h1>
            <p className="mt-1 text-sm text-white/80">{t('pages.terminology.subtitle')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="secondary"
              size="sm"
              icon={<RefreshCw size={14} aria-hidden="true" />}
              onClick={refreshAll}
            >
              {t('pages.terminology.refreshData')}
            </Button>
          </div>
        </div>
      </div>

      {/* 统计卡片行 */}
      <StatCardsRow onCategorySelect={handleCategorySelect} />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <TabsList className="grid grid-cols-1 sm:grid-cols-2 sm:grid-cols-5 w-full max-w-3xl">
          <TabsTrigger value="categories" className="gap-2">
            <Database className="w-4 h-4" aria-hidden="true" />
            {t('pages.terminology.tabCategories')}
          </TabsTrigger>
          <TabsTrigger value="terms" className="gap-2">
            <BookOpen className="w-4 h-4" aria-hidden="true" />
            {t('pages.terminology.tabTerms')}
          </TabsTrigger>
          <TabsTrigger value="variants" className="gap-2">
            <Type className="w-4 h-4" aria-hidden="true" />
            {t('pages.terminology.tabVariants')}
          </TabsTrigger>
          <TabsTrigger value="validation" className="gap-2">
            <Check className="w-4 h-4" aria-hidden="true" />
            {t('pages.terminology.tabValidation')}
          </TabsTrigger>
          <TabsTrigger value="rules" className="gap-2">
            <Settings className="w-4 h-4" aria-hidden="true" />
            {t('pages.terminology.tabRules')}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="categories">
          <CategoryManagementTab canWrite={canWrite} />
        </TabsContent>
        <TabsContent value="terms">
          <TermManagementTab
            canWrite={canWrite}
            categoryId={termCategoryFilter}
            onCategoryIdChange={setTermCategoryFilter}
          />
        </TabsContent>
        <TabsContent value="variants">
          <VariantManagementTab canWrite={canWrite} />
        </TabsContent>
        <TabsContent value="validation">
          <ValidationTab />
        </TabsContent>
        <TabsContent value="rules">
          <RulesTab canWrite={canWrite} />
        </TabsContent>
      </Tabs>

      {/* 最近活动 */}
      <RecentActivitySection />
    </div>
  )
}

// ═══════════════════════════════════════════════
// 统计卡片行
// ═══════════════════════════════════════════════

function StatCardsRow({ onCategorySelect }: { onCategorySelect: (categoryId: number) => void }) {
  const { t } = useTranslation()
  const { data: stats, isLoading, error, refetch } = useQuery({
    queryKey: ['terminology-statistics'],
    queryFn: terminologyApi.getStatistics,
  })

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 md:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-20 rounded-[var(--radius-Apple-md)] bg-[var(--bg-tertiary)] animate-pulse" />
          ))}
        </div>
        <div className="h-40 rounded-[var(--radius-Apple-md)] bg-[var(--bg-tertiary)] animate-pulse" />
      </div>
    )
  }

  if (error || !stats) {
    return (
      <Card>
        <CardContent className="p-[var(--space-apple-md)]">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
              <AlertTriangle size={16} className="text-[var(--color-error-text)]" aria-hidden="true" />
              {t('pages.terminology.loadFailedDesc')}
            </div>
            <Button variant="secondary" size="sm" onClick={() => refetch()}>
              <RefreshCw className="w-4 h-4 mr-1" aria-hidden="true" />
              {t('pages.terminology.retry')}
            </Button>
          </div>
        </CardContent>
      </Card>
    )
  }

  const cards = [
    {
      label: t('pages.terminology.statTotalTerms'),
      value: stats.total_terms,
      icon: BookOpen,
      variant: 'primary' as const,
    },
    {
      label: t('pages.terminology.statTotalCategories'),
      value: stats.total_categories,
      icon: Database,
      variant: 'secondary' as const,
    },
    {
      // 阶段 2 目标 1：第 3 张卡由冗余的「已标准化」改为「变体总数」，用 stats.total_variants
      label: t('pages.terminology.statTotalVariants'),
      value: stats.total_variants,
      icon: Type,
      variant: 'success' as const,
    },
    {
      label: t('pages.terminology.statTotalValidations'),
      value: stats.total_validations,
      icon: Check,
      variant: 'info' as const,
    },
  ]

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 md:grid-cols-4 gap-4">
        {cards.map((card) => (
          <StatCard
            key={card.label}
            label={card.label}
            value={card.value}
            icon={card.icon}
            variant={card.variant}
          />
        ))}
      </div>

      {/* 阶段 2 目标 2：分类术语分布迷你条形图（Top 10，点击跳转 terms Tab 并过滤） */}
      <CategoryDistribution
        categoryStats={stats.category_stats || []}
        onSelect={onCategorySelect}
      />
    </div>
  )
}

// ═══════════════════════════════════════════════
// 分类术语分布迷你条形图（阶段 2 目标 2）
// ═══════════════════════════════════════════════

function CategoryDistribution({
  categoryStats,
  onSelect,
}: {
  categoryStats: { category_id: number; category_name: string; term_count: number }[]
  onSelect: (categoryId: number) => void
}) {
  const { t } = useTranslation()
  const top = useMemo(
    () => [...(categoryStats || [])].sort((a, b) => b.term_count - a.term_count).slice(0, 10),
    [categoryStats],
  )
  const max = top.reduce((m, c) => Math.max(m, c.term_count), 0)

  return (
    <Card>
      <CardHeader className="px-6 pt-6 pb-[var(--space-apple-md)]">
        <CardTitle as="h3" className="text-sm font-bold flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
          <List size={14} aria-hidden="true" />
          {t('pages.terminology.distTitle')}
          {top.length > 0 && (
            <Badge variant="neutral" size="sm">{t('pages.terminology.distTop')}</Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="px-6 pb-6 pt-0">
        {top.length === 0 ? (
          <p className="text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
            {t('pages.terminology.distEmpty')}
          </p>
        ) : (
          <ul className="space-y-2">
            {top.map((c) => {
              const pct = max > 0 ? Math.round((c.term_count / max) * 100) : 0
              return (
                <li key={c.category_id}>
                  <button
                    type="button"
                    onClick={() => onSelect(c.category_id)}
                    aria-label={`${t('pages.terminology.distFilterAria')}: ${c.category_name}`}
                    title={`${c.category_name} · ${t('pages.terminology.distTermCount')}: ${c.term_count}`}
                    className="w-full group text-left min-h-[44px] flex items-center gap-3 rounded-[var(--radius-Apple-sm)] hover:bg-[var(--bg-tertiary)] dark:hover:bg-[var(--bg-secondary)]/50 px-2 -mx-2 transition-colors"
                  >
                    <span className="w-40 sm:w-56 shrink-0 truncate text-sm">{c.category_name}</span>
                    <span className="flex-1 h-3 bg-[var(--bg-tertiary)] dark:bg-[var(--bg-secondary)] rounded-[var(--radius-pill)] overflow-hidden">
                      <span
                        className="block h-full bg-[var(--color-primary)] rounded-[var(--radius-pill)] transition-all duration-300 group-hover:opacity-80"
                        style={{ width: `${pct}%` }}
                      />
                    </span>
                    <span className="w-12 shrink-0 text-right text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] tabular-nums">
                      {c.term_count}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

// ═══════════════════════════════════════════════
// 最近活动
// ═══════════════════════════════════════════════

function RecentActivitySection() {
  const { t } = useTranslation()
  const { data: timelineData, isLoading, error, refetch } = useQuery({
    queryKey: ['terminology-activity'],
    queryFn: ({ signal }) => activityApi.timeline(7, signal),
    staleTime: 5 * 60_000,
  })

  const terminologyEvents = useMemo(() => {
    if (!timelineData?.items) return []
    const termRelatedTypes = ['term', 'category']
    return timelineData.items.filter((e) => termRelatedTypes.includes(e.type)).slice(0, 5)
  }, [timelineData])

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle as="h3" className="text-sm font-bold">{t('pages.terminology.recentTermActivity')}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-[var(--space-apple-sm)]">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-4 bg-[var(--bg-tertiary)] rounded-[var(--radius-Apple-sm)] animate-pulse" />
            ))}
          </div>
        </CardContent>
      </Card>
    )
  }

  if (error) {
    return (
      <Card>
        <CardContent className="p-[var(--space-apple-md)]">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
              <AlertTriangle size={16} className="text-[var(--color-error-text)]" aria-hidden="true" />
              {t('pages.terminology.loadFailedDesc')}
            </div>
            <Button variant="secondary" size="sm" onClick={() => refetch()}>
              <RefreshCw className="w-4 h-4 mr-1" aria-hidden="true" />
              {t('pages.terminology.retry')}
            </Button>
          </div>
        </CardContent>
      </Card>
    )
  }

  if (terminologyEvents.length === 0) return null

  return (
    <Card>
      <CardHeader className="px-6 pt-6 pb-[var(--space-apple-md)]">
        <CardTitle as="h3" className="text-sm font-bold flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
          <Clock size={14} aria-hidden="true" />
          {t('pages.terminology.recentTermActivity')}
        </CardTitle>
      </CardHeader>
      <CardContent className="px-6 pb-6 pt-0">
        <div className="space-y-[var(--space-apple-sm)]">
          {terminologyEvents.map((event) => (
            <div key={event.id} className="flex items-start gap-[var(--space-apple-sm)] text-sm">
              <div className="w-2 h-2 rounded-[var(--radius-pill)] bg-[var(--color-primary-container)]0 mt-1.5 shrink-0" />
              <div className="flex-1">
                <span className="font-medium">{event.title}</span>
                <span className="text-[var(--text-muted)] ml-2 text-xs">{formatRelativeTime(event.created_at)}</span>
              </div>
              {event.status && (
                <Badge variant={event.status === 'success' ? 'success' : 'info'} size="sm">
                  {event.status}
                </Badge>
              )}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

// ═══════════════════════════════════════════════
// 分类树节点（递归）
// ═══════════════════════════════════════════════

function CategoryTreeNode({
  category,
  allCategories,
  onEdit,
  onDelete,
  depth,
  canWrite,
}: {
  category: TermCategory
  allCategories: TermCategory[]
  onEdit: (c: TermCategory) => void
  onDelete: (id: number) => void
  depth: number
  canWrite: boolean
}) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(depth < 1)
  const children = allCategories.filter((c) => c.parent_id === category.id)
  const hasChildren = children.length > 0

  return (
    <>
      <tr className="border-b border-[var(--border-color)] hover:bg-[var(--bg-tertiary)] dark:hover:bg-[var(--bg-secondary)]/50">
        <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)]" style={{ paddingLeft: `${depth * 20 + 16}px` }}>
          <div className="flex items-center gap-1">
            {hasChildren && (
              <button
                onClick={() => setExpanded(!expanded)}
                aria-expanded={expanded}
                aria-label={t('pages.terminology.expandToggle')}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-secondary)] dark:hover:text-[var(--text-muted)]"
              >
                {expanded ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
              </button>
            )}
            {!hasChildren && <span className="w-5" />}
            <span className="font-medium">{category.name}</span>
            {category.level > 1 && (
              <Badge variant="info" size="sm" className="ml-1 text-xs">L{category.level}</Badge>
            )}
          </div>
        </td>
        <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{category.name_en || '-'}</td>
        <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] text-xs max-w-[200px] truncate" title={category.description || ''}>
          {category.description || '-'}
        </td>
        <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-right">
          {canWrite && (
            <>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => onEdit(category)}
                aria-label={t('pages.terminology.edit')}
                title={t('pages.terminology.edit')}
                className="mr-1 text-[var(--color-secondary-text)] hover:text-[var(--color-secondary-text)]"
              >
                <Edit2 className="w-4 h-4" aria-hidden="true" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => onDelete(category.id)}
                aria-label={t('pages.terminology.delete')}
                title={t('pages.terminology.delete')}
                className="text-[var(--color-error-text)] hover:text-[var(--color-error-text)]"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </Button>
            </>
          )}
        </td>
      </tr>
      {expanded &&
        children.map((child) => (
          <CategoryTreeNode
            key={child.id}
            category={child}
            allCategories={allCategories}
            onEdit={onEdit}
            onDelete={onDelete}
            depth={depth + 1}
            canWrite={canWrite}
          />
        ))}
    </>
  )
}

// ═══════════════════════════════════════════════
// 分类管理 Tab
// ═══════════════════════════════════════════════

function CategoryManagementTab({ canWrite }: { canWrite: boolean }) {
  const { t } = useTranslation()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [editingCategory, setEditingCategory] = useState<TermCategory | null>(null)
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null)
  const [formData, setFormData] = useState({ name: '', name_en: '', description: '', sort_order: 0, parent_id: null as number | null })

  const { data: categories = [], isLoading, error, refetch } = useQuery({
    queryKey: ['terminology-categories'],
    queryFn: terminologyApi.getCategories,
  })

  const createMutation = useMutation({
    mutationFn: terminologyApi.createCategory,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['terminology-categories'] })
      queryClient.invalidateQueries({ queryKey: ['terminology-statistics'] })
      setShowCreateModal(false)
      toast.success(t('pages.terminology.toastCatCreated'))
    },
    onError: (e) => toast.error(formatApiError(e, t('pages.terminology.toastErrorFallback'))),
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: any }) =>
      terminologyApi.updateCategory(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['terminology-categories'] })
      setEditingCategory(null)
      toast.success(t('pages.terminology.toastCatUpdated'))
    },
    onError: (e) => toast.error(formatApiError(e, t('pages.terminology.toastErrorFallback'))),
  })

  const deleteMutation = useMutation({
    mutationFn: terminologyApi.deleteCategory,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['terminology-categories'] })
      queryClient.invalidateQueries({ queryKey: ['terminology-statistics'] })
      setPendingDeleteId(null)
      toast.success(t('pages.terminology.toastCatDeleted'))
    },
    onError: (e) => {
      setPendingDeleteId(null)
      toast.error(formatApiError(e, t('pages.terminology.toastErrorFallback')))
    },
  })

  const tree = useMemo(() => buildCategoryTree(categories), [categories])

  const handleEdit = (cat: TermCategory) => {
    setEditingCategory(cat)
    setFormData({
      name: cat.name,
      name_en: cat.name_en || '',
      description: cat.description || '',
      sort_order: cat.sort_order,
      parent_id: cat.parent_id ?? null,
    })
  }

  const openCreate = () => {
    setEditingCategory(null)
    setFormData({ name: '', name_en: '', description: '', sort_order: 0, parent_id: null })
    setShowCreateModal(true)
  }

  const closeModal = () => {
    setShowCreateModal(false)
    setEditingCategory(null)
  }

  return (
    <div className="space-y-[var(--space-apple-md)]">
      <div className="flex justify-between items-center">
        <h2 className="text-lg font-semibold">{t('pages.terminology.catManage')}</h2>
        {canWrite && (
          <Button variant="primary" size="sm" onClick={openCreate}>
            <Plus className="w-4 h-4 mr-1" aria-hidden="true" />
            {t('pages.terminology.catCreate')}
          </Button>
        )}
      </div>

      {isLoading ? (
        <Card>
          <CardContent className="p-0">
            <TableSkeleton rows={5} columns={4} />
          </CardContent>
        </Card>
      ) : error ? (
        <QueryErrorState onRetry={() => refetch()} />
      ) : tree.length === 0 && categories.length === 0 ? (
        <Card>
          <CardContent className="p-[var(--space-apple-lg)]">
            <EmptyState
              icon={<Database size={48} aria-hidden="true" />}
              title={t('pages.terminology.catEmptyTitle')}
              description={t('pages.terminology.catEmptyDesc')}
              action={canWrite ? (
                <Button variant="primary" size="sm" onClick={openCreate}>
                  <Plus className="w-4 h-4 mr-1" aria-hidden="true" />
                  {t('pages.terminology.catCreate')}
                </Button>
              ) : undefined}
            />
          </CardContent>
        </Card>
      ) : (
        <Card>
          <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--border-color)]">
                <th className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-left font-semibold">{t('pages.terminology.colName')}</th>
                <th className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-left font-semibold">{t('pages.terminology.colNameEn')}</th>
                <th className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-left font-semibold">{t('pages.terminology.catDescription')}</th>
                <th className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-right font-semibold">{t('pages.terminology.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {tree.map((cat) => (
                <CategoryTreeNode
                  key={cat.id}
                  category={cat}
                  allCategories={categories}
                  onEdit={handleEdit}
                  onDelete={setPendingDeleteId}
                  depth={0}
                  canWrite={canWrite}
                />
              ))}
            </tbody>
          </table>
          </div>
        </Card>
      )}

      {/* 新建/编辑弹窗 */}
      {(showCreateModal || editingCategory) && (
        <Modal
          open={showCreateModal || !!editingCategory}
          onClose={closeModal}
          title={editingCategory ? t('pages.terminology.catEdit') : t('pages.terminology.catCreate')}
        >
          <div className="space-y-[var(--space-apple-md)]">
            <div>
              <label className="block text-sm font-medium mb-1">{t('pages.terminology.catName')} *</label>
              <Input
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder={t('pages.terminology.catNamePlaceholder')}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">{t('pages.terminology.catNameEn')}</label>
              <Input
                value={formData.name_en}
                onChange={(e) => setFormData({ ...formData, name_en: e.target.value })}
                placeholder={t('pages.terminology.catNameEnPlaceholder')}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">{t('pages.terminology.catParent')}</label>
              <select
                value={formData.parent_id ?? ''}
                onChange={(e) => setFormData({ ...formData, parent_id: e.target.value ? Number(e.target.value) : null })}
                className="input w-full"
              >
                <option value="">{t('pages.terminology.catParentNone')}</option>
                {categories
                  .filter((c) => c.id !== editingCategory?.id)
                  .map((cat) => (
                    <option key={cat.id} value={cat.id}>{cat.name}</option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">{t('pages.terminology.catDescription')}</label>
              <Input
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder={t('pages.terminology.catDescPlaceholder')}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={closeModal} disabled={createMutation.isPending || updateMutation.isPending}>
                {t('pages.terminology.cancel')}
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  if (editingCategory) {
                    updateMutation.mutate({ id: editingCategory.id, data: formData })
                  } else {
                    createMutation.mutate(formData as unknown as TermCategoryCreate)
                  }
                }}
                disabled={!formData.name}
                loading={createMutation.isPending || updateMutation.isPending}
              >
                {t('pages.terminology.save')}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* 删除确认 */}
      <DeleteConfirmDialog
        open={pendingDeleteId !== null}
        onCancel={() => setPendingDeleteId(null)}
        onConfirm={() => { if (pendingDeleteId !== null) deleteMutation.mutate(pendingDeleteId) }}
        isPending={deleteMutation.isPending}
        description={t('pages.terminology.confirmDelete')}
      />
    </div>
  )
}

// ═══════════════════════════════════════════════
// 术语管理 Tab
// ═══════════════════════════════════════════════

function TermManagementTab({
  canWrite,
  categoryId: controlledCategoryId,
  onCategoryIdChange,
}: {
  canWrite: boolean
  /** 受控分类过滤（由父级「分类分布图」点击设置，可选） */
  categoryId?: number
  onCategoryIdChange?: (id: number | undefined) => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [searchQuery, setSearchQuery] = useState('')
  // 分类过滤：受控（父级传入）优先，否则用本地 state
  const [localCategoryId, setLocalCategoryId] = useState<number | undefined>()
  const categoryId = controlledCategoryId !== undefined ? controlledCategoryId : localCategoryId
  const setCategoryId = (id: number | undefined) => {
    setLocalCategoryId(id)
    onCategoryIdChange?.(id)
  }
  const [page, setPage] = useState(1)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [editingTerm, setEditingTerm] = useState<Term | null>(null)
  const [detailTerm, setDetailTerm] = useState<Term | null>(null)
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null)
  // 阶段 2 目标 3：批量选择（仅 canWrite 行可选）
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [pendingBatchDelete, setPendingBatchDelete] = useState(false)
  const [batchCategoryOpen, setBatchCategoryOpen] = useState(false)
  const [batchTargetCategoryId, setBatchTargetCategoryId] = useState<number | ''>('')
  // 阶段 2 目标 4：导出
  const [exporting, setExporting] = useState(false)
  // 列表查询消费防抖值，避免每次击键发请求（阶段 1 目标 6）
  const debouncedSearch = useDebouncedValue(searchQuery, 300)
  const [formData, setFormData] = useState({
    term: '', term_en: '', pinyin: '', definition: '', category_id: 1,
  })

  const { data: categories = [] as TermCategory[] } = useQuery({
    queryKey: ['terminology-categories'],
    queryFn: terminologyApi.getCategories,
  })

  const { data: termsData, isLoading, error, refetch } = useQuery({
    queryKey: ['terminology-terms', debouncedSearch, categoryId, page],
    queryFn: () =>
      terminologyApi.getTerms({
        category_id: categoryId,
        query: debouncedSearch.trim() || undefined,
        page,
        page_size: 20,
        sort_by: 'created_at',
        sort_order: 'desc',
      }),
  })

  // 搜索建议（debounce）
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [showSuggestions, setShowSuggestions] = useState(false)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const handleSearchChange = useCallback((q: string) => {
    setSearchQuery(q)
    setShowSuggestions(false)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    if (!q.trim()) {
      setSuggestions([])
      return
    }
    debounceRef.current = setTimeout(async () => {
      try {
        const result = await terminologyApi.getSuggestions({ input: q, limit: 8 })
        setSuggestions(result.suggestions.map((s) => s.term))
        setShowSuggestions(true)
      } catch {
        // ignore
      }
    }, 300)
  }, [])

  const selectSuggestion = (term: string) => {
    setSearchQuery(term)
    setShowSuggestions(false)
    setSuggestions([])
  }

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [])

  const createMutation = useMutation({
    mutationFn: terminologyApi.createTerm,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['terminology-terms'] })
      queryClient.invalidateQueries({ queryKey: ['terminology-statistics'] })
      queryClient.invalidateQueries({ queryKey: ['terminology-terms-all'] })
      setShowCreateModal(false)
      toast.success(t('pages.terminology.toastTermCreated'))
    },
    onError: (e) => toast.error(formatApiError(e, t('pages.terminology.toastErrorFallback'))),
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: any }) =>
      terminologyApi.updateTerm(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['terminology-terms'] })
      queryClient.invalidateQueries({ queryKey: ['terminology-terms-all'] })
      setEditingTerm(null)
      toast.success(t('pages.terminology.toastTermUpdated'))
    },
    onError: (e) => toast.error(formatApiError(e, t('pages.terminology.toastErrorFallback'))),
  })

  const deleteMutation = useMutation({
    mutationFn: terminologyApi.deleteTerm,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['terminology-terms'] })
      queryClient.invalidateQueries({ queryKey: ['terminology-statistics'] })
      queryClient.invalidateQueries({ queryKey: ['terminology-terms-all'] })
      setPendingDeleteId(null)
      toast.success(t('pages.terminology.toastTermDeleted'))
    },
    onError: (e) => {
      setPendingDeleteId(null)
      toast.error(formatApiError(e, t('pages.terminology.toastErrorFallback')))
    },
  })

  // ── 阶段 2 目标 3：批量操作 ──

  /** 批量操作成功后的统一收尾：清空选择 + invalidate 相关查询 */
  const afterBatchSuccess = useCallback(() => {
    setSelectedIds([])
    setPendingBatchDelete(false)
    setBatchCategoryOpen(false)
    setBatchTargetCategoryId('')
    queryClient.invalidateQueries({ queryKey: ['terminology-terms'] })
    queryClient.invalidateQueries({ queryKey: ['terminology-terms-all'] })
    queryClient.invalidateQueries({ queryKey: ['terminology-statistics'] })
    queryClient.invalidateQueries({ queryKey: ['terminology-categories'] })
  }, [queryClient])

  const batchDeleteMutation = useMutation({
    mutationFn: terminologyApi.batchDeleteTerms,
    onSuccess: (deleted) => {
      afterBatchSuccess()
      toast.success(t('pages.terminology.toastBatchDeleted', { n: deleted }))
    },
    onError: (e) => {
      setPendingBatchDelete(false)
      toast.error(formatApiError(e, t('pages.terminology.toastErrorFallback')))
    },
  })

  const batchUpdateMutation = useMutation({
    mutationFn: terminologyApi.batchUpdateTerms,
    onSuccess: (updated) => {
      afterBatchSuccess()
      toast.success(t('pages.terminology.toastBatchUpdated', { n: updated }))
    },
    onError: (e) => {
      setBatchCategoryOpen(false)
      toast.error(formatApiError(e, t('pages.terminology.toastErrorFallback')))
    },
  })

  const terms = useMemo(() => termsData?.items ?? [], [termsData])
  const total = termsData?.total || 0

  // 当页可选行（仅 canWrite 时展示复选框）
  const selectableIds = useMemo(() => (canWrite ? terms.map((tm) => tm.id) : []), [canWrite, terms])
  const allSelected = selectableIds.length > 0 && selectableIds.every((id) => selectedIds.includes(id))
  const someSelected = selectableIds.some((id) => selectedIds.includes(id))

  const toggleSelectAll = (checked: boolean) => {
    setSelectedIds(checked ? Array.from(new Set([...selectedIds, ...selectableIds])) : selectedIds.filter((id) => !selectableIds.includes(id)))
  }

  const toggleSelectOne = (id: number, checked: boolean) => {
    setSelectedIds(checked ? [...selectedIds, id] : selectedIds.filter((x) => x !== id))
  }

  const clearSelection = () => setSelectedIds([])

  // ── 阶段 2 目标 4：导出（CSV/JSON，客户端过滤 + 下载） ──

  const triggerDownload = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  /** CSV 单元格转义：含逗号/引号/换行时用双引号包裹并转义内部引号 */
  const csvEscape = (v: unknown): string => {
    const s = v === null || v === undefined ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }

  const handleExport = async (format: 'csv' | 'json') => {
    setExporting(true)
    try {
      const result = await terminologyApi.exportTerms({ category_id: categoryId })
      let rows = result.terms || []
      // 若当前有搜索词，在客户端按 term/term_en/pinyin 再过滤（导出端点不支持 query 参数）
      const kw = debouncedSearch.trim().toLowerCase()
      if (kw) {
        rows = rows.filter((r) =>
          (r.term || '').toLowerCase().includes(kw) ||
          (r.term_en || '').toLowerCase().includes(kw) ||
          (r.pinyin || '').toLowerCase().includes(kw),
        )
      }
      if (rows.length === 0) {
        toast.info(t('pages.terminology.exportEmpty'))
        return
      }
      const stamp = new Date().toISOString().slice(0, 10)
      if (format === 'json') {
        const json = JSON.stringify({ version: result.version, generated_at: result.generated_at, total: rows.length, terms: rows }, null, 2)
        triggerDownload(json, `terminology_export_${stamp}.json`, 'application/json;charset=utf-8')
      } else {
        const header = ['id', 'term', 'term_en', 'pinyin', 'category', 'is_standard', 'confidence', 'synonyms', 'related_terms', 'source', 'definition', 'updated_at']
        const lines = [header.join(',')]
        rows.forEach((r) => {
          lines.push([
            r.id, r.term, r.term_en, r.pinyin, r.category, r.is_standard, r.confidence ?? '',
            (r.synonyms || []).join('; '), (r.related_terms || []).join('; '),
            r.source, r.definition, r.updated_at,
          ].map(csvEscape).join(','))
        })
        // UTF-8 BOM 便于 Excel 正确识别中文
        triggerDownload('\ufeff' + lines.join('\r\n'), `terminology_export_${stamp}.csv`, 'text/csv;charset=utf-8')
      }
      toast.success(t('pages.terminology.toastExportSuccess', { n: rows.length }))
    } catch (e) {
      toast.error(formatApiError(e, t('pages.terminology.toastExportFailed')))
    } finally {
      setExporting(false)
    }
  }

  const openEdit = (term: Term) => {
    setEditingTerm(term)
    setFormData({
      term: term.term,
      term_en: term.term_en || '',
      pinyin: term.pinyin || '',
      definition: term.definition || '',
      category_id: term.category_id,
    })
  }

  const openCreate = () => {
    setEditingTerm(null)
    setFormData({ term: '', term_en: '', pinyin: '', definition: '', category_id: 1 })
    setShowCreateModal(true)
  }

  const closeModal = () => {
    setShowCreateModal(false)
    setEditingTerm(null)
  }

  return (
    <div className="space-y-[var(--space-apple-md)]">
      <div className="flex justify-between items-center">
        <h2 className="text-lg font-semibold">{t('pages.terminology.termList')}</h2>
        <div className="flex items-center gap-2">
          {/* 阶段 2 目标 4：导出（读操作，登录即可显示，无需 canWrite） */}
          <Button
            variant="secondary"
            size="sm"
            disabled={exporting}
            onClick={() => handleExport('csv')}
            icon={<Download size={14} aria-hidden="true" />}
          >
            {exporting ? t('pages.terminology.exporting') : t('pages.terminology.exportCsv')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={exporting}
            onClick={() => handleExport('json')}
            icon={<Download size={14} aria-hidden="true" />}
          >
            {t('pages.terminology.exportJson')}
          </Button>
          {canWrite && (
            <Button variant="primary" size="sm" onClick={openCreate}>
              <Plus className="w-4 h-4 mr-1" aria-hidden="true" />
              {t('pages.terminology.termCreate')}
            </Button>
          )}
        </div>
      </div>

      {/* 搜索和筛选 */}
      <div className="flex gap-[var(--space-apple-sm)]">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]" aria-hidden="true" />
          <Input
            value={searchQuery}
            onChange={(e) => handleSearchChange(e.target.value)}
            onFocus={() => showSuggestions && setShowSuggestions(true)}
            onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
            placeholder={t('pages.terminology.termSearchPlaceholder')}
            className="pl-9"
          />
          {showSuggestions && suggestions.length > 0 && (
            <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-[var(--radius-Apple-sm)] shadow-lg max-h-48 overflow-y-auto">
              {suggestions.map((s) => (
                <button
                  key={s}
                  className="w-full text-left px-[var(--space-apple-sm)] py-2 text-sm hover:bg-[var(--bg-secondary)] first:rounded-t-lg last:rounded-b-lg"
                  onClick={() => selectSuggestion(s)}
                >
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>
        <select
          value={categoryId || ''}
          onChange={(e) => setCategoryId(e.target.value ? Number(e.target.value) : undefined)}
          className="input w-40"
        >
          <option value="">{t('pages.terminology.termAllCategories')}</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.id}>{cat.name}</option>
          ))}
        </select>
        <Button
          variant="secondary"
          size="icon"
          onClick={() => {
            setSearchQuery('')
            setCategoryId(undefined)
            setPage(1)
            queryClient.invalidateQueries({ queryKey: ['terminology-terms'] })
          }}
          aria-label={t('pages.terminology.refreshBtn')}
          title={t('pages.terminology.refreshBtn')}
        >
          <RefreshCw className="w-4 h-4" aria-hidden="true" />
        </Button>
      </div>

      {/* 阶段 2 目标 3：批量操作栏（仅 canWrite 且有选中时显示） */}
      {canWrite && selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 p-[var(--space-apple-sm)] rounded-[var(--radius-Apple-sm)] bg-[var(--bg-tertiary)] dark:bg-[var(--bg-secondary)] border border-[var(--border-color)]">
          <Badge variant="info" size="sm">
            {t('pages.terminology.batchSelectedCount', { n: selectedIds.length })}
          </Badge>
          <Button
            variant="danger"
            size="sm"
            onClick={() => setPendingBatchDelete(true)}
            disabled={batchDeleteMutation.isPending || batchUpdateMutation.isPending}
            icon={<Trash2 size={14} aria-hidden="true" />}
          >
            {t('pages.terminology.batchDelete')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => batchUpdateMutation.mutate({ term_ids: selectedIds, is_standard: true })}
            disabled={batchDeleteMutation.isPending || batchUpdateMutation.isPending}
          >
            {t('pages.terminology.batchSetStandard')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => batchUpdateMutation.mutate({ term_ids: selectedIds, is_standard: false })}
            disabled={batchDeleteMutation.isPending || batchUpdateMutation.isPending}
          >
            {t('pages.terminology.batchSetNonStandard')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => { setBatchCategoryOpen((o) => !o); setBatchTargetCategoryId('') }}
            disabled={batchDeleteMutation.isPending || batchUpdateMutation.isPending}
            aria-expanded={batchCategoryOpen}
          >
            {t('pages.terminology.batchChangeCategory')}
          </Button>
          {batchCategoryOpen && (
            <div className="flex items-center gap-2">
              <select
                value={batchTargetCategoryId}
                onChange={(e) => setBatchTargetCategoryId(e.target.value ? Number(e.target.value) : '')}
                className="input w-44"
                aria-label={t('pages.terminology.batchTargetCategory')}
              >
                <option value="">{t('pages.terminology.batchTargetCategory')}</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>{cat.name}</option>
                ))}
              </select>
              <Button
                variant="primary"
                size="sm"
                disabled={!batchTargetCategoryId || batchUpdateMutation.isPending}
                loading={batchUpdateMutation.isPending}
                onClick={() => batchUpdateMutation.mutate({ term_ids: selectedIds, category_id: Number(batchTargetCategoryId) })}
              >
                {t('pages.terminology.batchApply')}
              </Button>
            </div>
          )}
          <Button variant="ghost" size="sm" onClick={clearSelection}>
            {t('pages.terminology.clearSelection')}
          </Button>
        </div>
      )}

      {/* 术语表格 */}
      {isLoading ? (
        <Card>
          <CardContent className="p-0">
            <TableSkeleton rows={5} columns={6} />
          </CardContent>
        </Card>
      ) : error ? (
        <QueryErrorState onRetry={() => refetch()} />
      ) : terms.length === 0 ? (
        <Card>
          <CardContent className="p-[var(--space-apple-lg)]">
            <EmptyState
              icon={<BookOpen size={48} aria-hidden="true" />}
              title={t('pages.terminology.termEmptyTitle')}
              description={t('pages.terminology.termEmptyDesc')}
              action={canWrite ? (
                <Button variant="primary" size="sm" onClick={openCreate}>
                  <Plus className="w-4 h-4 mr-1" aria-hidden="true" />
                  {t('pages.terminology.termCreate')}
                </Button>
              ) : undefined}
            />
          </CardContent>
        </Card>
      ) : (
        <Card>
          <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--border-color)]">
                <th className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] w-10">
                  {canWrite && (
                    <Checkbox
                      checked={allSelected ? true : someSelected ? 'indeterminate' : false}
                      onCheckedChange={toggleSelectAll}
                      aria-label={t('pages.terminology.selectAll')}
                      title={t('pages.terminology.selectAll')}
                    />
                  )}
                </th>
                <th className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-left font-semibold">{t('pages.terminology.colTerm')}</th>
                <th className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-left font-semibold">{t('pages.terminology.colNameEn')}</th>
                <th className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-left font-semibold">{t('pages.terminology.colPinyin')}</th>
                <th className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-left font-semibold">{t('pages.terminology.colCategory')}</th>
                <th className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-left font-semibold">{t('pages.terminology.colStandard')}</th>
                <th className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-right font-semibold">{t('pages.terminology.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {terms.map((term) => {
                return (
                  <Fragment key={term.id}>
                    <tr className="border-b border-[var(--border-color)] hover:bg-[var(--bg-tertiary)] dark:hover:bg-[var(--bg-secondary)]/50">
                      <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)]">
                        {canWrite && (
                          <Checkbox
                            checked={selectedIds.includes(term.id)}
                            onCheckedChange={(checked) => toggleSelectOne(term.id, checked === true)}
                            aria-label={`${t('pages.terminology.selectAll')}: ${term.term}`}
                          />
                        )}
                      </td>
                      <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)]">
                        <button
                          onClick={() => setDetailTerm(term)}
                          aria-label={t('pages.terminology.viewDetail')}
                          aria-haspopup="dialog"
                          title={t('pages.terminology.viewDetail')}
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-secondary)] dark:hover:text-[var(--text-muted)]"
                        >
                          <Info size={16} aria-hidden="true" />
                        </button>
                      </td>
                      <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] font-medium">{term.term}</td>
                      <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{term.term_en || '-'}</td>
                      <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{term.pinyin || '-'}</td>
                      <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)]">
                        <Badge variant="neutral">
                          {categories.find((c) => c.id === term.category_id)?.name || '-'}
                        </Badge>
                      </td>
                      <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)]">
                        {term.is_standard ? (
                          <Badge variant="success">{t('pages.terminology.termStandardYes')}</Badge>
                        ) : (
                          <Badge variant="info">{t('pages.terminology.termStandardNo')}</Badge>
                        )}
                      </td>
                      <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-right">
                        {canWrite && (
                          <>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => openEdit(term)}
                              aria-label={t('pages.terminology.edit')}
                              title={t('pages.terminology.edit')}
                              className="mr-1 text-[var(--color-secondary-text)] hover:text-[var(--color-secondary-text)]"
                            >
                              <Edit2 className="w-4 h-4" aria-hidden="true" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => setPendingDeleteId(term.id)}
                              aria-label={t('pages.terminology.delete')}
                              title={t('pages.terminology.delete')}
                              className="text-[var(--color-error-text)] hover:text-[var(--color-error-text)]"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </Button>
                          </>
                        )}
                      </td>
                    </tr>
                  </Fragment>
                )
              })}
            </tbody>
          </table>
          </div>
          {total > 20 && (
            <div className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] flex justify-center">
              <Pagination
                currentPage={page}
                totalPages={termsData?.total_pages || 1}
                onPageChange={setPage}
              />
            </div>
          )}
        </Card>
      )}

      {/* 新建/编辑术语弹窗 */}
      {(showCreateModal || editingTerm) && (
        <Modal
          open={showCreateModal || !!editingTerm}
          onClose={closeModal}
          title={editingTerm ? t('pages.terminology.termEdit') : t('pages.terminology.termCreate')}
        >
          <div className="space-y-[var(--space-apple-md)]">
            <div>
              <label className="block text-sm font-medium mb-1">{t('pages.terminology.termField')} *</label>
              <Input
                value={formData.term}
                onChange={(e) => setFormData({ ...formData, term: e.target.value })}
                placeholder={t('pages.terminology.termNamePlaceholder')}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">{t('pages.terminology.colNameEn')}</label>
              <Input
                value={formData.term_en}
                onChange={(e) => setFormData({ ...formData, term_en: e.target.value })}
                placeholder={t('pages.terminology.termEnPlaceholder')}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">{t('pages.terminology.termPinyin')}</label>
              <Input
                value={formData.pinyin}
                onChange={(e) => setFormData({ ...formData, pinyin: e.target.value })}
                placeholder={t('pages.terminology.termPinyinPlaceholder')}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">{t('pages.terminology.termDefinition')}</label>
              <Input
                value={formData.definition}
                onChange={(e) => setFormData({ ...formData, definition: e.target.value })}
                placeholder={t('pages.terminology.termDefinitionPlaceholder')}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">{t('pages.terminology.termCategory')} *</label>
              <select
                value={formData.category_id}
                onChange={(e) => setFormData({ ...formData, category_id: Number(e.target.value) })}
                className="input w-full"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>{cat.name}</option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={closeModal} disabled={createMutation.isPending || updateMutation.isPending}>
                {t('pages.terminology.cancel')}
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  if (editingTerm) {
                    updateMutation.mutate({ id: editingTerm.id, data: formData })
                  } else {
                    createMutation.mutate(formData)
                  }
                }}
                disabled={!formData.term}
                loading={createMutation.isPending || updateMutation.isPending}
              >
                {t('pages.terminology.save')}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* 删除确认（单条） */}
      <DeleteConfirmDialog
        open={pendingDeleteId !== null}
        onCancel={() => setPendingDeleteId(null)}
        onConfirm={() => { if (pendingDeleteId !== null) deleteMutation.mutate(pendingDeleteId) }}
        isPending={deleteMutation.isPending}
        description={t('pages.terminology.confirmDelete')}
      />

      {/* 阶段 2 目标 3：批量删除确认 */}
      <DeleteConfirmDialog
        open={pendingBatchDelete}
        onCancel={() => setPendingBatchDelete(false)}
        onConfirm={() => batchDeleteMutation.mutate({ term_ids: selectedIds })}
        isPending={batchDeleteMutation.isPending}
        description={t('pages.terminology.batchDeleteConfirm', { n: selectedIds.length })}
      />
      <TermDetailDrawer
        term={detailTerm}
        categoryName={detailTerm ? (categories.find((c) => c.id === detailTerm.category_id)?.name || '-') : ''}
        onClose={() => setDetailTerm(null)}
        onEdit={(term) => { setDetailTerm(null); openEdit(term) }}
        canWrite={canWrite}
      />
    </div>
  )
}

// ═══════════════════════════════════════════════
// 术语远程搜索选择器（阶段 2 目标 5）
// 替换原 page_size:200 截断下拉：输入防抖 getTerms({query, page_size:20}) 按需检索
// ═══════════════════════════════════════════════

function TermSearchSelect({
  value,
  onChange,
  placeholder,
  allowClear = false,
  className = 'input w-full',
}: {
  value: number | undefined
  onChange: (id: number | undefined, term: Term | undefined) => void
  placeholder: string
  /** 允许清空（用于「全部」筛选场景） */
  allowClear?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [selectedTerm, setSelectedTerm] = useState<Term | undefined>()
  const debounced = useDebouncedValue(query, 300)
  const boxRef = useRef<HTMLDivElement>(null)

  const { data, isFetching } = useQuery({
    queryKey: ['terminology-terms', 'picker', debounced],
    queryFn: () => terminologyApi.getTerms({ query: debounced.trim() || undefined, page: 1, page_size: 20 }),
    enabled: open,
  })
  const options = data?.items || []

  // 已选术语回填 label：value 有值但暂无对应 label 时按 id 拉取（setState 在异步回调内，
  // 不在 effect 体内同步调用；value 清空时展示层由 `value !== undefined` 守卫，无需同步重置）
  useEffect(() => {
    let cancelled = false
    if (value !== undefined && !(selectedTerm && selectedTerm.id === value)) {
      terminologyApi.getTerm(value).then((tm) => { if (!cancelled) setSelectedTerm(tm) }).catch(() => {})
    }
    return () => { cancelled = true }
  }, [value, selectedTerm])

  // 点击外部关闭
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const pick = (tm: Term) => {
    setSelectedTerm(tm)
    onChange(tm.id, tm)
    setQuery('')
    setOpen(false)
  }

  const clear = () => {
    setSelectedTerm(undefined)
    onChange(undefined, undefined)
    setQuery('')
  }

  return (
    <div ref={boxRef} className={`relative ${className}`}>
      {value !== undefined && selectedTerm && !open ? (
        <div className="flex items-center justify-between gap-2 min-h-[44px] px-3 border border-[var(--border-color)] rounded-[var(--radius-Apple-sm)] bg-[var(--bg-primary)]">
          <span className="text-sm truncate">{selectedTerm.term}</span>
          {allowClear && (
            <button
              type="button"
              onClick={clear}
              aria-label={t('pages.terminology.clearSelection')}
              className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      ) : (
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]" aria-hidden="true" />
          <Input
            value={query}
            onChange={(e) => { setQuery(e.target.value); setOpen(true) }}
            onFocus={() => setOpen(true)}
            placeholder={value !== undefined && selectedTerm ? selectedTerm.term : placeholder}
            className="pl-9"
            aria-autocomplete="list"
            aria-expanded={open}
            role="combobox"
          />
        </div>
      )}
      {open && (
        <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-[var(--radius-Apple-sm)] shadow-lg max-h-56 overflow-y-auto">
          {allowClear && (
            <button
              type="button"
              className="w-full text-left px-[var(--space-apple-sm)] py-2 text-sm hover:bg-[var(--bg-tertiary)]"
              onClick={clear}
            >
              {t('pages.terminology.variantFilterAll')}
            </button>
          )}
          {isFetching && options.length === 0 && (
            <div className="px-[var(--space-apple-sm)] py-2 text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">…</div>
          )}
          {!isFetching && options.length === 0 && (
            <div className="px-[var(--space-apple-sm)] py-2 text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
              {t('pages.terminology.variantSearchNoResults')}
            </div>
          )}
          {options.map((tm) => (
            <button
              key={tm.id}
              type="button"
              className={`w-full text-left px-[var(--space-apple-sm)] py-2 text-sm hover:bg-[var(--bg-tertiary)] ${tm.id === value ? 'bg-[var(--bg-tertiary)]' : ''}`}
              onClick={() => pick(tm)}
            >
              {tm.term}
              {tm.term_en && <span className="ml-2 text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{tm.term_en}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// ═══════════════════════════════════════════════
// 术语变体管理 Tab
// ═══════════════════════════════════════════════

function VariantManagementTab({ canWrite }: { canWrite: boolean }) {
  const { t } = useTranslation()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [selectedTermId, setSelectedTermId] = useState<number | undefined>()
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null)
  const [formData, setFormData] = useState({ variant: '', term_id: 1 as number | undefined, similarity: 0.8, variant_type: 'synonym' })
  // 阶段 2 目标 5：空态导入引导 —— 目标术语 + 多行别名批量导入
  const [importTermId, setImportTermId] = useState<number | undefined>()
  const [importText, setImportText] = useState('')

  const { data: variants = [], isLoading, error, refetch } = useQuery({
    queryKey: ['terminology-variants', selectedTermId],
    queryFn: () => terminologyApi.getVariants(selectedTermId),
    enabled: true,
  })

  const createMutation = useMutation({
    mutationFn: terminologyApi.createVariant,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['terminology-variants'] })
      queryClient.invalidateQueries({ queryKey: ['terminology-statistics'] })
      setShowCreateModal(false)
      toast.success(t('pages.terminology.toastVariantCreated'))
    },
    onError: (e) => toast.error(formatApiError(e, t('pages.terminology.toastErrorFallback'))),
  })

  // 阶段 2 目标 5：多行别名批量导入（逐条 createVariant）
  const bulkImportMutation = useMutation({
    mutationFn: async ({ termId, aliases }: { termId: number; aliases: string[] }) => {
      let ok = 0
      for (const alias of aliases) {
        try {
          await terminologyApi.createVariant({ variant: alias, term_id: termId, variant_type: 'synonym' })
          ok += 1
        } catch {
          // 单条失败不中断整批
        }
      }
      return ok
    },
    onSuccess: (ok) => {
      queryClient.invalidateQueries({ queryKey: ['terminology-variants'] })
      queryClient.invalidateQueries({ queryKey: ['terminology-statistics'] })
      setImportText('')
      toast.success(t('pages.terminology.toastVariantImported', { n: ok }))
    },
    onError: (e) => toast.error(formatApiError(e, t('pages.terminology.toastErrorFallback'))),
  })

  /** 下载 CSV 导入模板（含表头 + 示例行） */
  const downloadTemplate = () => {
    const header = 'variant,term_id,variant_type,similarity'
    const sample = `黄其,1,synonym,0.9\n黄芪片,1,abbreviation,0.8`
    const blob = new Blob(['\ufeff' + header + '\r\n' + sample], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'term_variants_template.csv'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const importAliases = importText.split('\n').map((s) => s.trim()).filter(Boolean)

  const deleteMutation = useMutation({
    mutationFn: terminologyApi.deleteVariant,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['terminology-variants'] })
      queryClient.invalidateQueries({ queryKey: ['terminology-statistics'] })
      setPendingDeleteId(null)
      toast.success(t('pages.terminology.toastVariantDeleted'))
    },
    onError: (e) => {
      setPendingDeleteId(null)
      toast.error(formatApiError(e, t('pages.terminology.toastErrorFallback')))
    },
  })

  const openCreate = () => {
    setFormData({ variant: '', term_id: selectedTermId, similarity: 0.8, variant_type: 'synonym' })
    setShowCreateModal(true)
  }

  return (
    <div className="space-y-[var(--space-apple-md)]">
      <div className="flex justify-between items-center">
        <h2 className="text-lg font-semibold">{t('pages.terminology.variantManage')}</h2>
        {canWrite && (
          <Button variant="primary" size="sm" onClick={openCreate}>
            <Plus className="w-4 h-4 mr-1" aria-hidden="true" />
            {t('pages.terminology.variantCreate')}
          </Button>
        )}
      </div>

      {/* 按术语筛选（阶段 2 目标 5：远程搜索选择器替换 page_size:200 截断下拉） */}
      <div className="flex gap-[var(--space-apple-sm)] items-center">
        <span className="text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('pages.terminology.variantFilterLabel')}</span>
        <TermSearchSelect
          value={selectedTermId}
          onChange={(id) => setSelectedTermId(id)}
          placeholder={t('pages.terminology.variantSearchPlaceholder')}
          allowClear
          className="w-64"
        />
        <Button
          variant="secondary"
          size="icon"
          onClick={() => { setSelectedTermId(undefined); queryClient.invalidateQueries({ queryKey: ['terminology-variants'] }) }}
          aria-label={t('pages.terminology.refreshBtn')}
          title={t('pages.terminology.refreshBtn')}
        >
          <RefreshCw className="w-4 h-4" aria-hidden="true" />
        </Button>
      </div>

      {isLoading ? (
        <Card>
          <CardContent className="p-0">
            <TableSkeleton rows={5} columns={5} />
          </CardContent>
        </Card>
      ) : error ? (
        <QueryErrorState onRetry={() => refetch()} />
      ) : variants.length === 0 ? (
        <Card>
          <CardContent className="p-[var(--space-apple-lg)]">
            <EmptyState
              icon={<Type size={48} aria-hidden="true" />}
              title={t('pages.terminology.variantEmptyTitle')}
              description={t('pages.terminology.variantEmptyDesc')}
              action={canWrite ? (
                <Button variant="primary" size="sm" onClick={openCreate}>
                  <Plus className="w-4 h-4 mr-1" aria-hidden="true" />
                  {t('pages.terminology.variantCreate')}
                </Button>
              ) : undefined}
            />

            {/* 阶段 2 目标 5：空态导入引导（仅 canWrite） */}
            {canWrite && (
              <div className="mt-[var(--space-apple-lg)] p-[var(--space-apple-md)] rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)] bg-[var(--bg-tertiary)] dark:bg-[var(--bg-secondary)]">
                <h4 className="text-sm font-semibold mb-1">{t('pages.terminology.variantImportGuideTitle')}</h4>
                <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mb-3">{t('pages.terminology.variantImportGuideDesc')}</p>
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium mb-1">{t('pages.terminology.variantImportTargetLabel')}</label>
                    <TermSearchSelect
                      value={importTermId}
                      onChange={(id) => setImportTermId(id)}
                      placeholder={t('pages.terminology.variantSearchPlaceholder')}
                      className="w-full sm:w-80"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">{t('pages.terminology.variantImportPastePlaceholder')}</label>
                    <textarea
                      value={importText}
                      onChange={(e) => setImportText(e.target.value)}
                      placeholder={t('pages.terminology.variantImportPastePlaceholder')}
                      className="input w-full h-28 resize-none"
                    />
                    {importAliases.length > 0 && importTermId && (
                      <p className="mt-1 text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                        {t('pages.terminology.variantImportCount', { n: importAliases.length })}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={!importTermId || importAliases.length === 0 || bulkImportMutation.isPending}
                      loading={bulkImportMutation.isPending}
                      onClick={() => importTermId && bulkImportMutation.mutate({ termId: importTermId, aliases: importAliases })}
                    >
                      {t('pages.terminology.variantImportBtn')}
                    </Button>
                    <Button variant="secondary" size="sm" onClick={downloadTemplate} icon={<Download size={14} aria-hidden="true" />}>
                      {t('pages.terminology.variantDownloadTemplate')}
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--border-color)]">
                <th className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-left font-semibold">{t('pages.terminology.variantField')}</th>
                <th className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-left font-semibold">{t('pages.terminology.variantTerm')}</th>
                <th className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-left font-semibold">{t('pages.terminology.variantType')}</th>
                <th className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-left font-semibold">{t('pages.terminology.variantSimilarity')}</th>
                <th className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-right font-semibold">{t('pages.terminology.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {variants.map((v) => (
                <tr key={v.id} className="border-b border-[var(--border-color)] hover:bg-[var(--bg-tertiary)] dark:hover:bg-[var(--bg-secondary)]/50">
                  <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] font-medium">{v.variant}</td>
                  <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{v.term || `ID:${v.term_id}`}</td>
                  <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)]">
                    <Badge variant="neutral">{v.variant_type}</Badge>
                  </td>
                  <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)]">
                    <div className="flex items-center gap-2">
                      <div className="w-16 h-1.5 bg-[var(--border-color)] rounded-[var(--radius-pill)] overflow-hidden">
                        <div
                          className="h-full bg-[var(--color-primary-container)]0 rounded-[var(--radius-pill)]"
                          style={{ width: `${(v.similarity ?? 0.8) * 100}%` }}
                        />
                      </div>
                      <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{(v.similarity ?? 0.8).toFixed(2)}</span>
                    </div>
                  </td>
                  <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-right">
                    {canWrite && (
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setPendingDeleteId(v.id)}
                        aria-label={t('pages.terminology.delete')}
                        title={t('pages.terminology.delete')}
                        className="text-[var(--color-error-text)] hover:text-[var(--color-error-text)]"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </Card>
      )}

      {/* 新建变体弹窗 */}
      {showCreateModal && (
        <Modal
          open={showCreateModal}
          onClose={() => setShowCreateModal(false)}
          title={t('pages.terminology.variantCreate')}
        >
          <div className="space-y-[var(--space-apple-md)]">
            <div>
              <label className="block text-sm font-medium mb-1">{t('pages.terminology.variantNameLabel')} *</label>
              <Input
                value={formData.variant}
                onChange={(e) => setFormData({ ...formData, variant: e.target.value })}
                placeholder={t('pages.terminology.variantNamePlaceholder')}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">{t('pages.terminology.variantTermLabel')} *</label>
              <TermSearchSelect
                value={formData.term_id}
                onChange={(id) => setFormData({ ...formData, term_id: id })}
                placeholder={t('pages.terminology.variantTermPlaceholder')}
              />
            </div>
            <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-1">{t('pages.terminology.variantType')}</label>
                <select
                  value={formData.variant_type}
                  onChange={(e) => setFormData({ ...formData, variant_type: e.target.value })}
                  className="input w-full"
                >
                  <option value="synonym">{t('pages.terminology.variantTypeSynonym')}</option>
                  <option value="typo">{t('pages.terminology.variantTypeTypo')}</option>
                  <option value="abbreviation">{t('pages.terminology.variantTypeAbbrev')}</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">{t('pages.terminology.variantSimilarity')}</label>
                <Input
                  type="number"
                  step="0.1"
                  min="0"
                  max="1"
                  value={formData.similarity}
                  onChange={(e) => setFormData({ ...formData, similarity: parseFloat(e.target.value) || 0 })}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setShowCreateModal(false)} disabled={createMutation.isPending}>
                {t('pages.terminology.cancel')}
              </Button>
              <Button
                variant="primary"
                onClick={() => createMutation.mutate(formData as unknown as TermVariantCreate)}
                disabled={!formData.variant || !formData.term_id}
                loading={createMutation.isPending}
              >
                {t('pages.terminology.save')}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* 删除确认 */}
      <DeleteConfirmDialog
        open={pendingDeleteId !== null}
        onCancel={() => setPendingDeleteId(null)}
        onConfirm={() => { if (pendingDeleteId !== null) deleteMutation.mutate(pendingDeleteId) }}
        isPending={deleteMutation.isPending}
        description={t('pages.terminology.confirmDelete')}
      />
    </div>
  )
}

// ═══════════════════════════════════════════════
// 术语验证 Tab
// ═══════════════════════════════════════════════

function ValidationTab() {
  const { t } = useTranslation()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [validationInput, setValidationInput] = useState('')
  const [validationResult, setValidationResult] = useState<TermValidationResponse | null>(null)
  const [batchInput, setBatchInput] = useState('')
  const [batchResult, setBatchResult] = useState<TermValidationResponse[]>([])

  // 阶段 2 目标 6：把建议修正「应用为变体」写回（matched_term 存在且与 suggested_term 不同）
  const applyVariantMutation = useMutation({
    mutationFn: terminologyApi.createVariant,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['terminology-variants'] })
      queryClient.invalidateQueries({ queryKey: ['terminology-statistics'] })
      toast.success(t('pages.terminology.valApplySuccess'))
    },
    onError: (e) => toast.error(formatApiError(e, t('pages.terminology.toastErrorFallback'))),
  })

  const validateMutation = useMutation({
    mutationFn: terminologyApi.validateTerm,
    onSuccess: (data) => {
      setValidationResult(data)
      toast.success(data.is_valid ? t('pages.terminology.valValid') : t('pages.terminology.valInvalid'))
    },
    onError: (e) => toast.error(formatApiError(e, t('pages.terminology.toastErrorFallback'))),
  })

  const batchValidateMutation = useMutation({
    mutationFn: terminologyApi.batchValidateTerms,
    onSuccess: (data) => {
      setBatchResult(data)
      toast.success(t('pages.terminology.valBatch'))
    },
    onError: (e) => toast.error(formatApiError(e, t('pages.terminology.toastErrorFallback'))),
  })

  /** 判定能否「应用为变体」：有匹配术语，且建议修正与之不同 */
  const canApplyAsVariant = (r: TermValidationResponse): boolean =>
    Boolean(r.matched_term?.id && r.suggested_term && r.suggested_term !== r.matched_term.term)

  const applyAsVariant = (r: TermValidationResponse) => {
    if (!r.matched_term?.id || !r.suggested_term) return
    applyVariantMutation.mutate({
      variant: r.suggested_term,
      term_id: r.matched_term.id,
      variant_type: 'synonym',
      similarity: r.confidence ?? 0.8,
    })
  }

  /** 批量结果导出（CSV，带 BOM） */
  const exportBatchResult = () => {
    const header = 'input_term,is_valid,confidence,matched_term,suggested_term'
    const rows = batchResult.map((r) => [
      r.input_term, r.is_valid, (r.confidence ?? 0).toFixed(2),
      r.matched_term?.term ?? '', r.suggested_term ?? '',
    ].map((v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v)).join(','))
    const blob = new Blob(['\ufeff' + header + '\r\n' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `term_validation_result_${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  /** 批量结果复制到剪贴板 */
  const copyBatchResult = async () => {
    const text = batchResult.map((r) =>
      `${r.input_term}\t${r.is_valid ? t('pages.terminology.valValid') : t('pages.terminology.valInvalid')}\t${(r.confidence ?? 0).toFixed(2)}${r.suggested_term ? `\t→ ${r.suggested_term}` : ''}`,
    ).join('\n')
    try {
      await navigator.clipboard.writeText(text)
      toast.success(t('pages.terminology.toastValCopied'))
    } catch {
      toast.error(t('pages.terminology.toastErrorFallback'))
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-6">
        {/* 单个验证 */}
        <Card>
          <CardHeader className="px-6 pt-6 pb-[var(--space-apple-md)]">
            <CardTitle as="h3" className="text-sm font-bold flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
              <Check className="w-4 h-4" aria-hidden="true" />
              {t('pages.terminology.valSingle')}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-6 pb-6 pt-0">
            <div className="space-y-[var(--space-apple-sm)]">
              <Input
                value={validationInput}
                onChange={(e) => setValidationInput(e.target.value)}
                placeholder={t('pages.terminology.valSinglePlaceholder')}
              />
              <Button
                variant="primary"
                onClick={() => validateMutation.mutate({ term: validationInput })}
                disabled={!validationInput}
                loading={validateMutation.isPending}
              >
                {t('pages.terminology.valSingleBtn')}
              </Button>
            </div>
            {validationResult && (
              <div className="mt-[var(--space-apple-md)] p-[var(--space-apple-sm)] bg-[var(--bg-tertiary)] dark:bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-sm)] space-y-3">
                <div className="flex items-center gap-2 mb-2">
                  {validationResult.is_valid ? (
                    <Badge variant="success">{t('pages.terminology.valValid')}</Badge>
                  ) : (
                    <Badge variant="danger">{t('pages.terminology.valInvalid')}</Badge>
                  )}
                </div>

                {/* 阶段 2 目标 6：置信度条可视化（进度条 + 数值） */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('pages.terminology.valConfidenceBar')}</span>
                    <span className="text-xs tabular-nums text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{((validationResult.confidence ?? 0) * 100).toFixed(0)}%</span>
                  </div>
                  <Progress value={(validationResult.confidence ?? 0) * 100} size="sm" variant={(validationResult.confidence ?? 0) >= 0.8 ? 'success' : (validationResult.confidence ?? 0) >= 0.5 ? 'warning' : 'danger'} />
                </div>

                {validationResult.matched_term && (
                  <p className="text-sm">{t('pages.terminology.valMatched')}: <span className="font-medium">{validationResult.matched_term.term}</span></p>
                )}
                {validationResult.suggested_term && (
                  <p className="text-sm">{t('pages.terminology.valSuggested')}: <span className="font-medium">{validationResult.suggested_term}</span></p>
                )}

                {/* 阶段 2 目标 6：matched_term 存在且与 suggested_term 不同 → 应用为变体 */}
                {canApplyAsVariant(validationResult) && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => applyAsVariant(validationResult)}
                    loading={applyVariantMutation.isPending}
                    icon={<Plus size={14} aria-hidden="true" />}
                  >
                    {t('pages.terminology.applyAsVariant')}
                  </Button>
                )}

                {validationResult.alternatives && validationResult.alternatives.length > 0 && (
                  <div className="mt-2">
                    <p className="text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mb-1">{t('pages.terminology.valAlternatives')}:</p>
                    {validationResult.alternatives.map((alt, i) => (
                      <p key={i} className="text-sm">• {alt.term ?? t('pages.terminology.valCandidateN', { n: i + 1 })}</p>
                    ))}
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* 批量验证 */}
        <Card>
          <CardHeader className="px-6 pt-6 pb-[var(--space-apple-md)]">
            <CardTitle as="h3" className="text-sm font-bold flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
              <List className="w-4 h-4" aria-hidden="true" />
              {t('pages.terminology.valBatch')}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-6 pb-6 pt-0">
            <div className="space-y-[var(--space-apple-sm)]">
              <textarea
                value={batchInput}
                onChange={(e) => setBatchInput(e.target.value)}
                placeholder={t('pages.terminology.valBatchPlaceholder')}
                className="input w-full h-32 resize-none"
              />
              <Button
                variant="primary"
                onClick={() => {
                  const terms = batchInput.split('\n').filter(Boolean)
                  batchValidateMutation.mutate({ terms })
                }}
                disabled={!batchInput.trim()}
                loading={batchValidateMutation.isPending}
              >
                {t('pages.terminology.valBatchBtn')}
              </Button>
            </div>
            {batchResult.length > 0 && (
              <div className="mt-[var(--space-apple-md)] space-y-2">
                {/* 阶段 2 目标 6：批量结果计数 + 复制/导出 */}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                    {t('pages.terminology.valBatchResultCount', { n: batchResult.length })}
                  </span>
                  <div className="flex gap-2">
                    <Button variant="ghost" size="sm" onClick={copyBatchResult} icon={<List size={14} aria-hidden="true" />}>
                      {t('pages.terminology.valCopy')}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={exportBatchResult} icon={<Download size={14} aria-hidden="true" />}>
                      {t('pages.terminology.valExport')}
                    </Button>
                  </div>
                </div>
                {batchResult.map((r: TermValidationResponse, i: number) => (
                  <div key={i} className="flex items-center gap-2 text-sm flex-wrap">
                    {r.is_valid ? (
                      <Badge variant="success">{t('pages.terminology.valValid')}</Badge>
                    ) : (
                      <Badge variant="danger">{t('pages.terminology.valInvalid')}</Badge>
                    )}
                    <span>{r.input_term || t('pages.terminology.valEntryN', { n: i + 1 })}</span>
                    {r.suggested_term && (
                      <span className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] text-xs">→ {r.suggested_term}</span>
                    )}
                    {canApplyAsVariant(r) && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => applyAsVariant(r)}
                        disabled={applyVariantMutation.isPending}
                        className="ml-auto text-xs"
                      >
                        {t('pages.terminology.applyAsVariant')}
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

// ═══════════════════════════════════════════════
// 标准化规则 Tab
// ═══════════════════════════════════════════════

function RulesTab({ canWrite }: { canWrite: boolean }) {
  const { t } = useTranslation()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [editingRule, setEditingRule] = useState<terminologyApi.TermNormalizationRule | null>(null)
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null)
  const [formData, setFormData] = useState({
    pattern: '', replacement: '', rule_type: 'regex', priority: 0, enabled: true,
  })

  const { data: rules = [], isLoading, error, refetch } = useQuery({
    queryKey: ['terminology-rules'],
    queryFn: terminologyApi.getNormalizationRules,
  })

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['terminology-rules'] })

  const createMutation = useMutation({
    mutationFn: terminologyApi.createNormalizationRule,
    onSuccess: () => {
      invalidate()
      setShowCreateModal(false)
      toast.success(t('pages.terminology.toastRuleCreated'))
    },
    onError: (e) => toast.error(formatApiError(e, t('pages.terminology.toastErrorFallback'))),
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: terminologyApi.TermNormalizationRuleCreate }) =>
      terminologyApi.updateNormalizationRule(id, payload),
    onSuccess: () => {
      invalidate()
      setEditingRule(null)
      setShowCreateModal(false)
      toast.success(t('pages.terminology.toastRuleUpdated'))
    },
    onError: (e) => toast.error(formatApiError(e, t('pages.terminology.toastErrorFallback'))),
  })

  // 行内启停（乐观更新）
  const toggleMutation = useMutation({
    mutationFn: ({ id, rule }: { id: number; rule: terminologyApi.TermNormalizationRule }) =>
      terminologyApi.updateNormalizationRule(id, {
        pattern: rule.pattern,
        replacement: rule.replacement,
        rule_type: rule.rule_type,
        priority: rule.priority,
        enabled: !rule.enabled,
      }),
    onMutate: async ({ id }) => {
      await queryClient.cancelQueries({ queryKey: ['terminology-rules'] })
      const previous = queryClient.getQueryData<terminologyApi.TermNormalizationRule[]>(['terminology-rules'])
      queryClient.setQueryData<terminologyApi.TermNormalizationRule[]>(['terminology-rules'], (old) =>
        old?.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)) ?? old
      )
      return { previous }
    },
    onError: (e, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(['terminology-rules'], context.previous)
      toast.error(formatApiError(e, t('pages.terminology.toastErrorFallback')))
    },
    onSuccess: () => toast.success(t('pages.terminology.toastRuleUpdated')),
  })

  const deleteMutation = useMutation({
    mutationFn: terminologyApi.deleteNormalizationRule,
    onSuccess: () => {
      invalidate()
      setPendingDeleteId(null)
      toast.success(t('pages.terminology.toastRuleDeleted'))
    },
    onError: (e) => {
      setPendingDeleteId(null)
      toast.error(formatApiError(e, t('pages.terminology.toastErrorFallback')))
    },
  })

  const openCreate = () => {
    setEditingRule(null)
    setFormData({ pattern: '', replacement: '', rule_type: 'regex', priority: 0, enabled: true })
    setShowCreateModal(true)
  }

  const openEdit = (rule: terminologyApi.TermNormalizationRule) => {
    setEditingRule(rule)
    setFormData({
      pattern: rule.pattern,
      replacement: rule.replacement,
      rule_type: rule.rule_type,
      priority: rule.priority,
      enabled: rule.enabled,
    })
    setShowCreateModal(true)
  }

  const closeModal = () => {
    setShowCreateModal(false)
    setEditingRule(null)
  }

  const saveMutationPending = createMutation.isPending || updateMutation.isPending

  return (
    <div className="space-y-[var(--space-apple-md)]">
      <div className="flex justify-between items-center">
        <h2 className="text-lg font-semibold">{t('pages.terminology.ruleManage')}</h2>
        {canWrite && (
          <Button variant="primary" size="sm" onClick={openCreate}>
            <Plus className="w-4 h-4 mr-1" aria-hidden="true" />
            {t('pages.terminology.ruleCreate')}
          </Button>
        )}
      </div>

      {isLoading ? (
        <Card>
          <CardContent className="p-0">
            <TableSkeleton rows={5} columns={6} />
          </CardContent>
        </Card>
      ) : error ? (
        <QueryErrorState onRetry={() => refetch()} />
      ) : rules.length === 0 ? (
        <Card>
          <CardContent className="p-[var(--space-apple-lg)]">
            <EmptyState
              icon={<Settings size={48} aria-hidden="true" />}
              title={t('pages.terminology.ruleEmptyTitle')}
              description={t('pages.terminology.ruleEmptyDesc')}
              action={canWrite ? (
                <Button variant="primary" size="sm" onClick={openCreate}>
                  <Plus className="w-4 h-4 mr-1" aria-hidden="true" />
                  {t('pages.terminology.ruleCreate')}
                </Button>
              ) : undefined}
            />
          </CardContent>
        </Card>
      ) : (
        <Card>
          <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--border-color)]">
                <th className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-left font-semibold">{t('pages.terminology.colPattern')}</th>
                <th className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-left font-semibold">{t('pages.terminology.colReplacement')}</th>
                <th className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-left font-semibold">{t('pages.terminology.colType')}</th>
                <th className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-left font-semibold">{t('pages.terminology.colPriority')}</th>
                <th className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-left font-semibold">{t('pages.terminology.colEnabled')}</th>
                <th className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-right font-semibold">{t('pages.terminology.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {rules.map((rule) => (
                <tr key={rule.id} className="border-b border-[var(--border-color)] hover:bg-[var(--bg-tertiary)] dark:hover:bg-[var(--bg-secondary)]/50">
                  <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] font-mono text-xs">{rule.pattern}</td>
                  <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] font-mono text-xs">{rule.replacement}</td>
                  <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)]"><Badge variant="info">{rule.rule_type}</Badge></td>
                  <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)]">{rule.priority}</td>
                  <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)]">
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={rule.enabled}
                        disabled={!canWrite || toggleMutation.isPending}
                        onCheckedChange={() => toggleMutation.mutate({ id: rule.id, rule })}
                        aria-label={t('pages.terminology.ruleEnableToggle')}
                      />
                      <Badge variant={rule.enabled ? 'success' : 'info'} size="sm">
                        {rule.enabled ? t('pages.terminology.ruleEnabledOn') : t('pages.terminology.ruleEnabledOff')}
                      </Badge>
                    </div>
                  </td>
                  <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-right">
                    {canWrite && (
                      <>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => openEdit(rule)}
                          aria-label={t('pages.terminology.edit')}
                          title={t('pages.terminology.edit')}
                          className="mr-1 text-[var(--color-secondary-text)] hover:text-[var(--color-secondary-text)]"
                        >
                          <Edit2 className="w-4 h-4" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setPendingDeleteId(rule.id)}
                          aria-label={t('pages.terminology.delete')}
                          title={t('pages.terminology.delete')}
                          className="text-[var(--color-error-text)] hover:text-[var(--color-error-text)]"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </Button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </Card>
      )}

      {/* 新建/编辑规则弹窗 */}
      {showCreateModal && (
        <Modal open={showCreateModal} onClose={closeModal} title={editingRule ? t('pages.terminology.ruleEdit') : t('pages.terminology.ruleCreate')}>
          <div className="space-y-[var(--space-apple-md)]">
            <div>
              <label className="block text-sm font-medium mb-1">{t('pages.terminology.rulePattern')} *</label>
              <Input
                value={formData.pattern}
                onChange={(e) => setFormData({ ...formData, pattern: e.target.value })}
                placeholder={t('pages.terminology.rulePatternPlaceholder')}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">{t('pages.terminology.ruleReplacement')} *</label>
              <Input
                value={formData.replacement}
                onChange={(e) => setFormData({ ...formData, replacement: e.target.value })}
                placeholder={t('pages.terminology.ruleReplacementPlaceholder')}
              />
            </div>
            <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-1">{t('pages.terminology.ruleType')}</label>
                <select
                  value={formData.rule_type}
                  onChange={(e) => setFormData({ ...formData, rule_type: e.target.value })}
                  className="input w-full"
                >
                  <option value="regex">{t('pages.terminology.ruleTypeRegex')}</option>
                  <option value="exact">{t('pages.terminology.ruleTypeExact')}</option>
                  <option value="fuzzy">{t('pages.terminology.ruleTypeFuzzy')}</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">{t('pages.terminology.rulePriority')}</label>
                <Input
                  type="number"
                  value={formData.priority}
                  onChange={(e) => setFormData({ ...formData, priority: Number(e.target.value) })}
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Switch
                id="ruleEnabled"
                checked={formData.enabled}
                onCheckedChange={(checked) => setFormData({ ...formData, enabled: checked })}
                label={t('pages.terminology.ruleEnableToggle')}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={closeModal} disabled={saveMutationPending}>
                {t('pages.terminology.cancel')}
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  if (editingRule) {
                    updateMutation.mutate({ id: editingRule.id, payload: formData })
                  } else {
                    createMutation.mutate(formData)
                  }
                }}
                disabled={!formData.pattern || !formData.replacement}
                loading={saveMutationPending}
              >
                {t('pages.terminology.save')}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* 删除确认 */}
      <DeleteConfirmDialog
        open={pendingDeleteId !== null}
        onCancel={() => setPendingDeleteId(null)}
        onConfirm={() => { if (pendingDeleteId !== null) deleteMutation.mutate(pendingDeleteId) }}
        isPending={deleteMutation.isPending}
        description={t('pages.terminology.confirmDelete')}
      />
    </div>
  )
}
