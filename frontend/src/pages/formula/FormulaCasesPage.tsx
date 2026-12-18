/**
 * 配方案例库页面 — 视觉与交互对齐 /dashboard（仪表盘）
 *
 * 设计基线：docs/design/FORMULA-CASES-REDESIGN-SPEC.md
 * 1. 页面外壳：max-w-[1600px] + space-y-4，与仪表盘同一节奏
 * 2. 顶部横幅：.surface-primary 实底（非渐变），标题自带 text-white
 * 3. 统计卡：复用 StatCard（与仪表盘 4 卡同款）
 * 4. 控制面：单一 Card 承载搜索 / 分类 / 排序 / 仅推荐 / 视图切换
 * 5. 结果卡：单一 Card，卡头计数 + 筛选摘要 + 清除，卡内网格或列表
 * 6. 状态矩阵：骨架、错误、库空、筛选无结果、分类空、长文截断全部覆盖
 */
import { useState, useEffect, useCallback, useRef } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  Search,
  Grid3X3,
  List as ListIcon,
  Eye,
  Heart,
  Bookmark,
  TrendingUp,
  ChevronRight,
  ChevronLeft,
  Plus,
  FileText,
  Award,
  X,
  AlertTriangle,
  SlidersHorizontal,
  Sparkles,
  ArrowUpDown,
  RefreshCw,
  LayoutGrid,
} from 'lucide-react'
import {
  getFormulaCases,
  getCaseStats,
  getCaseCategories,
  createFormulaCase,
  updateFormulaCase,
  listFormulas,
  type FormulaCase,
  type CaseListParams,
} from '@/api/formula'
import type { Formula } from '@/types/formula'
import {
  Card,
  Button,
  Input,
  Textarea,
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
  Checkbox,
  StatCard,
  Skeleton,
  EmptyState,
} from '@/components/ui'
import { useToastStore } from '@/stores/toastStore'
import { useAuthStore } from '@/stores/auth'
import { cn } from '@/lib/utils'

/* ═══════════════════════════════════════════
   分类色板 — 由类别名稳定哈希到语义令牌，亮/暗自动适配
   ═══════════════════════════════════════════ */
const CATEGORY_TONES = [
  { bg: 'var(--color-primary-container)', fg: 'var(--color-primary-text)' },
  { bg: 'var(--color-secondary-container)', fg: 'var(--color-secondary-text)' },
  { bg: 'var(--color-accent-container)', fg: 'var(--color-accent-text)' },
  { bg: 'var(--color-success-container)', fg: 'var(--color-success-text)' },
  { bg: 'var(--color-warning-container)', fg: 'var(--color-warning-text)' },
  { bg: 'var(--color-info-container)', fg: 'var(--color-info-text)' },
] as const

function categoryTone(cat?: string | null) {
  if (!cat) return CATEGORY_TONES[0]
  let hash = 0
  for (let i = 0; i < cat.length; i += 1) hash = (hash * 31 + cat.charCodeAt(i)) >>> 0
  return CATEGORY_TONES[hash % CATEGORY_TONES.length]
}

function categoryInitials(cat?: string | null) {
  if (!cat) return '案例'
  return cat.length <= 2 ? cat : cat.slice(0, 2)
}

/* ═══════════════════════════════════════════
   排序 / 参数规范化
   ═══════════════════════════════════════════ */
const SORT_OPTIONS = [
  { value: 'created_at', label: '最新创建' },
  { value: 'views', label: '最多浏览' },
  { value: 'likes', label: '最多点赞' },
  { value: 'bookmarks', label: '最多收藏' },
  { value: 'title', label: '按名称' },
] as const

type SortBy = (typeof SORT_OPTIONS)[number]['value']

function normalizeSortBy(v: string | null): SortBy {
  return (SORT_OPTIONS.find(o => o.value === v)?.value ?? 'created_at') as SortBy
}

function normalizeSortDir(v: string | null): 'asc' | 'desc' {
  return v === 'asc' ? 'asc' : 'desc'
}

function sortLabel(v?: string) {
  return SORT_OPTIONS.find(o => o.value === v)?.label ?? '最新创建'
}

function formatDate(value?: string | null) {
  if (!value) return ''
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' })
}

function formatCount(n?: number) {
  if (n == null) return '0'
  if (n >= 10000) return `${(n / 10000).toFixed(1)}w`
  return new Intl.NumberFormat('zh-CN').format(n)
}

/* ═══════════════════════════════════════════
   案例封面 — 无图时用分类色块 + 首两字（本库绝大多数无图）
   ═══════════════════════════════════════════ */
function CaseCover({ item, variant = 'card' }: { item: FormulaCase; variant?: 'card' | 'thumb' }) {
  const tone = categoryTone(item.category)

  if (variant === 'thumb') {
    return (
      <div
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-Apple-sm)] text-xs font-semibold"
        style={{ backgroundColor: tone.bg, color: tone.fg }}
        aria-hidden="true"
      >
        {categoryInitials(item.category)}
      </div>
    )
  }

  return (
    <div
      className="relative h-28 w-full overflow-hidden"
      style={{ backgroundColor: tone.bg }}
      aria-hidden="true"
    >
      {item.cover_image ? (
        <img
          src={item.cover_image}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      ) : (
        <div className="flex h-full flex-col justify-between p-[var(--space-apple-md)]">
          <span className="text-2xl font-semibold leading-none tracking-tight" style={{ color: tone.fg }}>
            {categoryInitials(item.category)}
          </span>
          {item.category && (
            <span className="truncate text-xs font-medium opacity-80" style={{ color: tone.fg }}>
              {item.category}
            </span>
          )}
        </div>
      )}
    </div>
  )
}

/* ═══════════════════════════════════════════
   徽章 — 统一在一个槽位，避免与编辑按钮抢角
   ═══════════════════════════════════════════ */
function CaseBadges({ item }: { item: FormulaCase }) {
  if (!item.is_featured && !item.generated_by_ai) return null
  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      {item.is_featured && (
        <span
          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium"
          style={{ backgroundColor: 'var(--color-warning-container)', color: 'var(--color-warning-text)' }}
        >
          <Award size={11} aria-hidden="true" />
          推荐
        </span>
      )}
      {item.generated_by_ai && (
        <span
          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium"
          style={{ backgroundColor: 'var(--color-accent-container)', color: 'var(--color-accent-text)' }}
        >
          <Sparkles size={11} aria-hidden="true" />
          AI
        </span>
      )}
    </span>
  )
}

/* ═══════════════════════════════════════════
   指标行
   ═══════════════════════════════════════════ */
function CaseMetrics({ item, className }: { item: FormulaCase; className?: string }) {
  return (
    <div className={cn('flex items-center gap-3 text-xs text-[color:var(--text-muted)]', className)}>
      <span className="inline-flex items-center gap-1 tabular-nums">
        <Eye size={12} aria-hidden="true" />
        <span className="sr-only">浏览</span>
        {formatCount(item.views)}
      </span>
      <span className="inline-flex items-center gap-1 tabular-nums">
        <Heart size={12} aria-hidden="true" />
        <span className="sr-only">点赞</span>
        {formatCount(item.likes)}
      </span>
      <span className="inline-flex items-center gap-1 tabular-nums">
        <Bookmark size={12} aria-hidden="true" />
        <span className="sr-only">收藏</span>
        {formatCount(item.bookmarks)}
      </span>
    </div>
  )
}

/* ═══════════════════════════════════════════
   网格卡片
   ═══════════════════════════════════════════ */
function CaseCard({ item, onEdit }: { item: FormulaCase; onEdit?: (item: FormulaCase) => void }) {
  return (
    <div className="group relative flex flex-col overflow-hidden rounded-[var(--radius-Apple-md)] border border-[var(--border-color)] bg-[var(--bg-secondary)] transition-all duration-200 hover:border-[var(--color-primary-border)] hover:shadow-card-hover">
      <Link
        to={`/formulas/cases/${item.id}`}
        className="flex flex-1 flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-primary)]"
        aria-label={`查看案例：${item.title}`}
      >
        <CaseCover item={item} />

        <div className="flex flex-1 flex-col p-[var(--space-apple-md)]">
          <div className="flex items-start gap-2">
            <h3
              className="line-clamp-2 min-w-0 flex-1 text-[15px] font-semibold leading-snug text-[var(--text-primary)]"
              title={item.title}
            >
              {item.title}
            </h3>
          </div>

          <div className="mt-1.5 flex items-center gap-2">
            <CaseBadges item={item} />
            {item.category && (
              <span className="truncate text-xs text-[color:var(--text-muted)]">{item.category}</span>
            )}
          </div>

          {item.summary && (
            <p className="mt-2 line-clamp-2 min-h-[2.75em] text-sm leading-relaxed text-[color:var(--text-muted)]">
              {item.summary}
            </p>
          )}

          {item.tags?.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {item.tags.slice(0, 3).map(tag => (
                <span
                  key={tag}
                  className="max-w-[9rem] truncate rounded-full bg-[var(--bg-tertiary)] px-2 py-0.5 text-xs text-[var(--text-secondary)]"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}

          <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--border-color)] pt-3">
            <CaseMetrics item={item} />
            <span className="truncate text-xs text-[color:var(--text-muted)]">
              {item.formula_name || formatDate(item.created_at)}
            </span>
          </div>
        </div>
      </Link>

      {/* 编辑入口：桌面 hover/focus 显示，触屏常显；44×44 命中区 */}
      {onEdit && (
        <button
          type="button"
          onClick={() => onEdit(item)}
          className="absolute bottom-2 right-2 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-[var(--bg-secondary)] px-2.5 text-xs font-medium text-[var(--text-secondary)] opacity-0 shadow-sm ring-1 ring-[var(--border-color)] transition-all duration-200 hover:text-[var(--color-primary-text)] focus-visible:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100 [@media(pointer:coarse)]:opacity-100"
          aria-label={`编辑案例：${item.title}`}
          title="编辑案例"
        >
          编辑
        </button>
      )}
    </div>
  )
}

/* ═══════════════════════════════════════════
   列表行
   ═══════════════════════════════════════════ */
function CaseListItem({ item, onEdit }: { item: FormulaCase; onEdit?: (item: FormulaCase) => void }) {
  return (
    <div className="group relative">
      <Link
        to={`/formulas/cases/${item.id}`}
        className="flex items-center gap-3 py-3 transition-colors duration-200 hover:bg-[var(--bg-tertiary)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-primary)]"
      >
        <CaseCover item={item} variant="thumb" />

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-sm font-semibold text-[var(--text-primary)]" title={item.title}>
              {item.title}
            </p>
            <CaseBadges item={item} />
          </div>
          <p className="mt-0.5 line-clamp-1 text-xs text-[color:var(--text-muted)]">{item.summary}</p>
        </div>

        <div className="hidden shrink-0 items-center gap-4 md:flex">
          <CaseMetrics item={item} />
          {item.formula_name && (
            <span className="hidden max-w-[12rem] truncate text-xs text-[color:var(--text-muted)] lg:inline">
              {item.formula_name}
            </span>
          )}
          <span className="text-xs text-[color:var(--text-muted)] tabular-nums">
            {formatDate(item.created_at)}
          </span>
          <ChevronRight
            size={16}
            className="shrink-0 text-[color:var(--text-muted)] transition-transform duration-150 group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </div>
      </Link>

      {onEdit && (
        <button
          type="button"
          onClick={() => onEdit(item)}
          className="absolute right-2 top-1/2 inline-flex min-h-[44px] min-w-[44px] -translate-y-1/2 items-center justify-center rounded-full bg-[var(--bg-secondary)] px-2 text-xs font-medium text-[var(--text-secondary)] opacity-0 shadow-sm ring-1 ring-[var(--border-color)] transition-opacity duration-200 hover:text-[var(--color-primary-text)] focus-visible:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100 [@media(pointer:coarse)]:opacity-100 md:right-16"
          aria-label={`编辑案例：${item.title}`}
          title="编辑案例"
        >
          编辑
        </button>
      )}
    </div>
  )
}

/* ═══════════════════════════════════════════
   骨架屏 — 与真实卡片同形、随视图切换
   ═══════════════════════════════════════════ */
function CaseGridSkeleton() {
  return (
    <div
      className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-4"
      aria-busy="true"
      aria-label="案例加载中"
    >
      {Array.from({ length: 4 }).map((_, i) => (
        <div
          key={i}
          className="overflow-hidden rounded-[var(--radius-Apple-md)] border border-[var(--border-color)] bg-[var(--bg-secondary)]"
        >
          <div className="h-28 animate-pulse bg-[var(--bg-tertiary)]" />
          <div className="space-y-2 p-[var(--space-apple-md)]">
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-3 w-2/5" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-3/5" />
            <div className="flex items-center gap-2 pt-2">
              <Skeleton className="h-3 w-10" />
              <Skeleton className="h-3 w-10" />
              <Skeleton className="h-3 w-10" />
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

function CaseListSkeleton() {
  return (
    <div className="divide-y divide-[var(--border-color)]" aria-busy="true" aria-label="案例加载中">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 py-3">
          <div className="h-11 w-11 shrink-0 animate-pulse rounded-[var(--radius-Apple-sm)] bg-[var(--bg-tertiary)]" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-3 w-3/5" />
          </div>
          <Skeleton className="hidden h-3 w-20 md:block" />
        </div>
      ))}
    </div>
  )
}

/* ═══════════════════════════════════════════
   分页
   ═══════════════════════════════════════════ */
function Pagination({
  page,
  total,
  pageSize,
  onPageChange,
}: {
  page: number
  total: number
  pageSize: number
  onPageChange: (p: number) => void
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const pages: (number | '...')[] = []
  const maxVisible = 5
  let start = Math.max(1, page - Math.floor(maxVisible / 2))
  const end = Math.min(totalPages, start + maxVisible - 1)
  if (end - start < maxVisible - 1) start = Math.max(1, end - maxVisible + 1)

  for (let p = start; p <= end; p += 1) pages.push(p)
  if (start > 1) {
    pages.unshift('...')
    pages.unshift(1)
  }
  if (end < totalPages) {
    pages.push('...')
    pages.push(totalPages)
  }

  return (
    <nav
      aria-label="分页"
      className="mt-4 flex flex-col items-center justify-between gap-3 border-t border-[var(--border-color)] pt-4 sm:flex-row"
    >
      <p className="text-xs tabular-nums text-[color:var(--text-muted)]">
        共 {total} 条 · 第 {page}/{totalPages} 页
      </p>

      {totalPages > 1 && (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1}
            className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-tertiary)] disabled:cursor-not-allowed disabled:opacity-40"
            aria-label="上一页"
          >
            <ChevronLeft size={16} />
          </button>

          {pages.map((p, i) =>
            p === '...' ? (
              <span
                key={`dots-${i}`}
                className="inline-flex h-11 w-11 items-center justify-center text-sm text-[color:var(--text-muted)]"
              >
                …
              </span>
            ) : (
              <button
                key={p}
                type="button"
                onClick={() => onPageChange(p)}
                aria-current={p === page ? 'page' : undefined}
                aria-label={`第 ${p} 页`}
                className={cn(
                  'h-11 min-w-11 rounded-[var(--radius-Apple-sm)] px-2 text-sm font-medium tabular-nums transition-colors',
                  p === page
                    ? 'bg-[var(--color-primary-container)] text-[var(--color-primary-text)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]',
                )}
              >
                {p}
              </button>
            ),
          )}

          <button
            type="button"
            onClick={() => onPageChange(page + 1)}
            disabled={page >= totalPages}
            className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-tertiary)] disabled:cursor-not-allowed disabled:opacity-40"
            aria-label="下一页"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      )}
    </nav>
  )
}

/* ═══════════════════════════════════════════
   弹窗可访问性：Esc 关闭 + 滚动锁定 + 焦点回落 + 焦点陷阱
   ═══════════════════════════════════════════ */
const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

function useModalA11y(
  open: boolean,
  onClose: () => void,
  panelRef: React.RefObject<HTMLDivElement | null>,
) {
  const triggerRef = useRef<HTMLElement | null>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!open) return
    triggerRef.current = document.activeElement as HTMLElement | null

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onCloseRef.current()
        return
      }
      if (e.key !== 'Tab') return
      const panel = panelRef.current
      if (!panel) return
      const nodes = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        el => el.offsetParent !== null || el === document.activeElement,
      )
      if (nodes.length === 0) return
      const first = nodes[0]
      const last = nodes[nodes.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const timer = window.setTimeout(() => {
      const panel = panelRef.current
      if (!panel) return
      // 优先聚焦首个可见输入控件（而不是右上角关闭按钮），让键盘用户直接开始填写。
      // 必须过滤零尺寸元素：Radix Select 会在 <form> 内渲染一个隐藏的原生 <select>，
      // 直接取第一个 input/select 会把焦点丢到不可见控件上。
      const pickVisible = (selector: string) =>
        Array.from(panel.querySelectorAll<HTMLElement>(selector)).find(el => {
          const rect = el.getBoundingClientRect()
          return rect.width > 0 && rect.height > 0
        })
      const target =
        pickVisible('[data-autofocus]') ??
        pickVisible('input, textarea') ??
        pickVisible(FOCUSABLE)
      ;(target ?? panel).focus()
    }, 0)

    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = prevOverflow
      window.clearTimeout(timer)
      triggerRef.current?.focus?.()
    }
  }, [open, panelRef])
}

function ModalShell({
  open,
  onClose,
  title,
  description,
  children,
  footer,
}: {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children: React.ReactNode
  footer: React.ReactNode
}) {
  const panelRef = useRef<HTMLDivElement>(null)
  useModalA11y(open, onClose, panelRef)
  if (!open) return null

  const titleId = `${title.replace(/\s+/g, '-')}-title`

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 cursor-default bg-black/50"
        aria-label="关闭弹窗"
        tabIndex={-1}
        onClick={onClose}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-[var(--radius-Apple-lg)] border border-[var(--border-color)] bg-[var(--bg-secondary)] shadow-lg focus:outline-none"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-color)] px-6 py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-semibold text-[var(--text-primary)]">
              {title}
            </h2>
            {description && (
              <p className="mt-0.5 text-xs text-[color:var(--text-muted)]">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-tertiary)]"
            aria-label="关闭"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>

        <div className="flex items-center justify-end gap-2 border-t border-[var(--border-color)] px-6 py-4">
          {footer}
        </div>
      </div>
    </div>
  )
}

function FieldLabel({
  htmlFor,
  required,
  hint,
  children,
}: {
  htmlFor: string
  required?: boolean
  hint?: string
  children: React.ReactNode
}) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
      {children}
      {required && <span className="ml-0.5 text-[var(--color-error-text)]" aria-hidden="true">*</span>}
      {required && <span className="sr-only">（必填）</span>}
      {hint && <span className="ml-1 font-normal text-[color:var(--text-muted)]">{hint}</span>}
    </label>
  )
}

/* ═══════════════════════════════════════════
   创建案例弹窗 — 必须先挂到一个已存在的配方
   ═══════════════════════════════════════════ */
function CreateCaseModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const addToast = useToastStore(s => s.addToast)
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const [formulaId, setFormulaId] = useState('')
  const [title, setTitle] = useState('')
  const [summary, setSummary] = useState('')
  const [content, setContent] = useState('')
  const [category, setCategory] = useState('')
  const [error, setError] = useState<string | null>(null)

  const { data: formulasData, isLoading: formulasLoading, isError: formulasError, refetch: refetchFormulas } = useQuery({
    queryKey: ['formulas-for-case-create'],
    queryFn: () => listFormulas({ page: 1, page_size: 50 }),
    enabled: open,
    retry: false,
  })
  const formulas: Formula[] = (formulasData?.items ?? []) as Formula[]

  const mutation = useMutation({
    mutationFn: () =>
      createFormulaCase({
        formula_id: Number(formulaId),
        title: title.trim(),
        summary: summary.trim(),
        content: content.trim(),
        category: category.trim() || undefined,
      }),
    onSuccess: created => {
      queryClient.invalidateQueries({ queryKey: ['formula-cases'] })
      queryClient.invalidateQueries({ queryKey: ['formula-case-stats'] })
      queryClient.invalidateQueries({ queryKey: ['formula-case-categories'] })
      addToast({ type: 'success', title: '案例已创建' })
      reset()
      onClose()
      navigate(`/formulas/cases/${created.id}`)
    },
    onError: (err: unknown) => {
      setError(err instanceof Error ? err.message : '创建失败，请稍后重试')
    },
  })

  function reset() {
    setFormulaId('')
    setTitle('')
    setSummary('')
    setContent('')
    setCategory('')
    setError(null)
  }

  const summaryTooShort = summary.trim().length > 0 && summary.trim().length < 10
  const canSubmit =
    Boolean(formulaId) &&
    title.trim().length > 0 &&
    summary.trim().length >= 10 &&
    content.trim().length > 0 &&
    !mutation.isPending

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="创建配方案例"
      description="案例需关联一个已有配方，便于读者追溯配方来源"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose}>取消</Button>
          <Button size="sm" loading={mutation.isPending} disabled={!canSubmit} onClick={() => mutation.mutate()}>
            创建案例
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={e => {
          e.preventDefault()
          if (canSubmit) mutation.mutate()
        }}
      >
        <div>
          <FieldLabel htmlFor="case-formula" required>关联配方</FieldLabel>
          <Select value={formulaId} onValueChange={setFormulaId}>
            <SelectTrigger id="case-formula" aria-label="关联配方">
              <SelectValue
                placeholder={
                  formulasLoading
                    ? '配方加载中…'
                    : formulasError
                      ? '配方列表加载失败'
                      : formulas.length
                        ? '选择配方'
                        : '暂无可关联配方'
                }
              />
            </SelectTrigger>
            <SelectContent>
              {formulas.map(f => (
                <SelectItem key={f.id} value={String(f.id)}>{f.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* 加载失败 / 无可选配方时给出可执行的下一步，而不是一个点不开的空下拉 */}
          {formulasError ? (
            <p className="mt-1.5 flex items-center gap-2 text-xs text-[var(--color-error-text)]" role="alert">
              无法读取配方列表。
              <button
                type="button"
                onClick={() => refetchFormulas()}
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium underline underline-offset-2 hover:bg-[var(--color-error-container)]"
              >
                <RefreshCw size={12} aria-hidden="true" />
                重试
              </button>
            </p>
          ) : !formulasLoading && formulas.length === 0 ? (
            <p className="mt-1.5 text-xs text-[color:var(--text-muted)]">
              当前组织下还没有可关联的配方，
              <button
                type="button"
                onClick={() => navigate('/formulas/new')}
                className="font-medium text-[var(--color-primary-text)] underline underline-offset-2"
              >
                先新建一个配方
              </button>
              。
            </p>
          ) : null}
        </div>

        <div>
          <FieldLabel htmlFor="case-title" required>案例标题</FieldLabel>
          <Input
            id="case-title"
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder="例如：补气养血配方的循证设计思路"
            maxLength={200}
          />
        </div>

        <div>
          <FieldLabel htmlFor="case-category">分类</FieldLabel>
          <Input
            id="case-category"
            value={category}
            onChange={e => setCategory(e.target.value)}
            placeholder="例如：健脾益肾"
            maxLength={100}
          />
        </div>

        <div>
          <FieldLabel htmlFor="case-summary" required hint="（10-500 字）">摘要</FieldLabel>
          <Textarea
            id="case-summary"
            value={summary}
            onChange={e => setSummary(e.target.value)}
            placeholder="用一两句话概括案例的适用人群与核心思路"
            maxLength={500}
            rows={3}
            aria-describedby="case-summary-count"
          />
          <p
            id="case-summary-count"
            aria-live="polite"
            className={cn(
              'mt-1 text-xs tabular-nums',
              summaryTooShort ? 'text-[var(--color-warning-text)]' : 'text-[color:var(--text-muted)]',
            )}
          >
            {summary.trim().length}/500
            {summaryTooShort && ' · 还需至少 10 字'}
          </p>
        </div>

        <div>
          <FieldLabel htmlFor="case-content" required>正文</FieldLabel>
          <Textarea
            id="case-content"
            value={content}
            onChange={e => setContent(e.target.value)}
            placeholder="记录设计依据、君臣佐使、剂量与工艺要点"
            rows={6}
          />
        </div>

        {error && (
          <div
            className="flex items-start gap-2 rounded-[var(--radius-Apple-sm)] px-3 py-2 text-sm"
            style={{ backgroundColor: 'var(--color-error-container)', color: 'var(--color-error-text)' }}
            role="alert"
          >
            <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            {error}
          </div>
        )}

        {/* 让 Enter 能提交：隐藏提交按钮 */}
        <button type="submit" className="sr-only" tabIndex={-1}>提交</button>
      </form>
    </ModalShell>
  )
}

/* ═══════════════════════════════════════════
   编辑案例弹窗
   ═══════════════════════════════════════════ */
/**
 * 外层只负责「用 key 重挂载」：编辑对象变化时整棵表单重置，
 * 避免在 effect 里 setState（会触发级联渲染，且脏状态难清）。
 */
function EditCaseModal(props: {
  item: FormulaCase | null
  open: boolean
  onClose: () => void
}) {
  const { item, open, onClose } = props
  if (!open || !item) return null
  return <EditCaseForm key={String(item.id)} item={item} onClose={onClose} />
}

function EditCaseForm({
  item,
  onClose,
}: {
  item: FormulaCase
  onClose: () => void
}) {
  const addToast = useToastStore(s => s.addToast)
  const queryClient = useQueryClient()

  const [title, setTitle] = useState(item.title ?? '')
  const [summary, setSummary] = useState(item.summary ?? '')
  const [category, setCategory] = useState(item.category ?? '')
  const [error, setError] = useState<string | null>(null)

  const mutation = useMutation({
    mutationFn: () =>
      updateFormulaCase(item.id, {
        title: title.trim(),
        summary: summary.trim(),
        category: category.trim() || undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['formula-cases'] })
      queryClient.invalidateQueries({ queryKey: ['formula-case-stats'] })
      queryClient.invalidateQueries({ queryKey: ['formula-case-categories'] })
      addToast({ type: 'success', title: '案例已更新' })
      onClose()
    },
    onError: (err: unknown) => {
      setError(err instanceof Error ? err.message : '更新失败，请稍后重试')
    },
  })

  const canSubmit = title.trim().length > 0 && summary.trim().length >= 10 && !mutation.isPending

  return (
    <ModalShell
      open
      onClose={onClose}
      title="编辑案例"
      description={item.formula_name ? `关联配方：${item.formula_name}` : undefined}
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose}>取消</Button>
          <Button size="sm" loading={mutation.isPending} disabled={!canSubmit} onClick={() => mutation.mutate()}>
            保存修改
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={e => {
          e.preventDefault()
          if (canSubmit) mutation.mutate()
        }}
      >
        <div>
          <FieldLabel htmlFor="edit-case-title" required>案例标题</FieldLabel>
          <Input
            id="edit-case-title"
            value={title}
            onChange={e => setTitle(e.target.value)}
            maxLength={200}
          />
        </div>

        <div>
          <FieldLabel htmlFor="edit-case-category">分类</FieldLabel>
          <Input
            id="edit-case-category"
            value={category}
            onChange={e => setCategory(e.target.value)}
            maxLength={100}
          />
        </div>

        <div>
          <FieldLabel htmlFor="edit-case-summary" required hint="（10-500 字）">摘要</FieldLabel>
          <Textarea
            id="edit-case-summary"
            value={summary}
            onChange={e => setSummary(e.target.value)}
            maxLength={500}
            rows={4}
            aria-describedby="edit-case-summary-count"
          />
          <p id="edit-case-summary-count" aria-live="polite" className="mt-1 text-xs tabular-nums text-[color:var(--text-muted)]">
            {summary.trim().length}/500
          </p>
        </div>

        {error && (
          <div
            className="flex items-start gap-2 rounded-[var(--radius-Apple-sm)] px-3 py-2 text-sm"
            style={{ backgroundColor: 'var(--color-error-container)', color: 'var(--color-error-text)' }}
            role="alert"
          >
            <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            {error}
          </div>
        )}

        <button type="submit" className="sr-only" tabIndex={-1}>保存</button>
      </form>
    </ModalShell>
  )
}

/* ═══════════════════════════════════════════
   页面主体
   ═══════════════════════════════════════════ */
export function FormulaCasesPage() {
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const [searchParams, setSearchParams] = useSearchParams()

  // URL → 初始状态（支持分享 / 回退 / 深链）
  const initialCategory = searchParams.get('category') || undefined
  const initialKeyword = searchParams.get('keyword') || ''
  const initialFeatured = searchParams.get('featured_only') === 'true'
  const initialSortBy = normalizeSortBy(searchParams.get('sort_by'))
  const initialSortDir = normalizeSortDir(searchParams.get('sort_dir'))
  const initialView = searchParams.get('view') === 'list' ? 'list' : 'grid'

  const [params, setParams] = useState<CaseListParams>(() => ({
    page: 1,
    page_size: 20,
    sort_by: initialSortBy,
    sort_dir: initialSortDir,
    category: initialCategory,
    featured_only: initialFeatured || undefined,
  }))
  const [viewMode, setViewMode] = useState<'grid' | 'list'>(initialView)
  const [searchKeyword, setSearchKeyword] = useState(initialKeyword)
  const [showAllCategories, setShowAllCategories] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [editingCase, setEditingCase] = useState<FormulaCase | null>(null)

  // 搜索防抖
  const [debouncedKeyword, setDebouncedKeyword] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedKeyword(searchKeyword.trim()), 300)
    return () => clearTimeout(timer)
  }, [searchKeyword])

  // 状态 → URL（可分享、可回退）
  useEffect(() => {
    const next = new URLSearchParams()
    if (params.category) next.set('category', params.category)
    if (params.featured_only) next.set('featured_only', 'true')
    if (params.sort_by && params.sort_by !== 'created_at') next.set('sort_by', String(params.sort_by))
    if (params.sort_dir && params.sort_dir !== 'desc') next.set('sort_dir', params.sort_dir)
    if (debouncedKeyword) next.set('keyword', debouncedKeyword)
    if (viewMode === 'list') next.set('view', 'list')
    const nextStr = next.toString()
    if (nextStr !== searchParams.toString()) setSearchParams(next, { replace: true })
    // 只负责写 URL，不回读，避免自触发循环
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    params.category,
    params.featured_only,
    params.sort_by,
    params.sort_dir,
    debouncedKeyword,
    viewMode,
    setSearchParams,
  ])

  const { data: casesData, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ['formula-cases', { ...params, keyword: debouncedKeyword }],
    queryFn: () => getFormulaCases({ ...params, keyword: debouncedKeyword || undefined }),
  })

  const { data: stats, isLoading: statsLoading, isError: statsError } = useQuery({
    queryKey: ['formula-case-stats'],
    queryFn: getCaseStats,
  })

  const { data: categories } = useQuery({
    queryKey: ['formula-case-categories'],
    queryFn: getCaseCategories,
  })

  // 统计三态：加载中 …，失败 —，成功数字
  const statsFallback = statsLoading ? '…' : statsError ? '—' : '-'
  const fmtStat = (v: number | undefined): string | number => (v == null ? statsFallback : v)

  const total = casesData?.total ?? 0
  const cases = casesData?.cases ?? []

  const hasActiveFilter = Boolean(params.category || debouncedKeyword || params.featured_only)

  const handleCategoryClick = useCallback((cat: string) => {
    if (cat === '') {
      setParams(prev => ({ ...prev, category: undefined, page: 1 }))
      return
    }
    setParams(prev => ({ ...prev, category: prev.category === cat ? undefined : cat, page: 1 }))
  }, [])

  const resetFilters = useCallback(() => {
    setSearchKeyword('')
    setParams(prev => ({
      ...prev,
      category: undefined,
      keyword: undefined,
      featured_only: undefined,
      page: 1,
    }))
  }, [])

  const visibleCategories = showAllCategories ? (categories ?? []) : (categories ?? []).slice(0, 8)
  const hasMoreCategories = (categories?.length ?? 0) > 8

  const handleSortChange = (value: string) => {
    setParams(prev => ({ ...prev, sort_by: normalizeSortBy(value), page: 1 }))
  }

  const toggleSortDir = () => {
    setParams(prev => ({ ...prev, sort_dir: prev.sort_dir === 'asc' ? 'desc' : 'asc', page: 1 }))
  }

  const handlePageChange = (page: number) => {
    setParams(prev => ({ ...prev, page }))
    document.getElementById('cases-results')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  // 关键词变化时回到第 1 页（否则在第 3 页搜索会得到假空态）
  const prevKeyword = useRef(debouncedKeyword)
  useEffect(() => {
    if (prevKeyword.current !== debouncedKeyword) {
      prevKeyword.current = debouncedKeyword
      setParams(prev => (prev.page === 1 ? prev : { ...prev, page: 1 }))
    }
  }, [debouncedKeyword])

  const isAuthor = (item: FormulaCase) =>
    Boolean(user && String(item.created_by) === String(user.id))

  return (
    <div className="min-h-screen">
      <div className="mx-auto max-w-[1600px] space-y-4 px-2 py-4 sm:px-5 sm:py-[var(--space-apple-lg)] lg:px-[var(--space-apple-lg)]">

        {/* ═══ 顶部横幅 ═══ */}
        <div className="surface-primary rounded-[var(--radius-Apple-md)] p-4 shadow-sm sm:p-[var(--space-apple-lg)]">
          <div className="flex items-start justify-between gap-3 sm:items-center">
            <div className="min-w-0">
              <h1 className="flex items-center gap-2 text-lg font-semibold leading-snug tracking-tight text-white sm:text-xl">
                <Award size={18} className="shrink-0 text-white/80" aria-hidden="true" />
                <span className="truncate">配方案例库</span>
                <span className="hidden shrink-0 rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-medium tabular-nums text-white sm:inline-flex">
                  {stats?.total ?? statsFallback} 个案例
                </span>
              </h1>
              <p className="mt-0.5 line-clamp-2 text-xs text-white/80 sm:text-sm">
                浏览成功的配方设计方案，获取灵感与参考
              </p>
            </div>

            {/* 视图切换 — 分段控件，44px 触控区 */}
            <div
              className="flex shrink-0 items-center overflow-hidden rounded-[var(--radius-pill)] bg-black/15 dark:bg-[var(--bg-secondary)]/15"
              role="group"
              aria-label="视图切换"
            >
              {([
                { key: 'grid' as const, icon: Grid3X3, label: '网格' },
                { key: 'list' as const, icon: ListIcon, label: '列表' },
              ]).map(opt => {
                const Icon = opt.icon
                const active = viewMode === opt.key
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setViewMode(opt.key)}
                    aria-pressed={active}
                    className={cn(
                      'inline-flex min-h-[44px] items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors sm:px-[var(--space-apple-md)] sm:py-2',
                      active
                        ? 'bg-[var(--bg-secondary)] text-[var(--color-primary-text)] dark:bg-[var(--bg-tertiary)] dark:text-neutral-50'
                        : 'text-white/90 hover:text-white',
                    )}
                  >
                    <Icon size={14} aria-hidden="true" />
                    {opt.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* 工具行：搜索 + 主操作 */}
          <div className="mt-3 flex flex-col gap-2 border-t border-white/10 pt-3 sm:mt-[var(--space-apple-sm)] sm:flex-row sm:flex-wrap sm:items-center sm:pt-[var(--space-apple-sm)]">
            <label className="relative flex min-h-[44px] w-full min-w-0 items-center gap-2 rounded-[var(--radius-pill)] bg-[var(--bg-secondary)] px-3 py-1.5 dark:bg-[var(--bg-secondary)]/15 focus-within:ring-2 focus-within:ring-white/70 sm:w-auto sm:flex-1 sm:px-[var(--space-apple-md)]">
              <Search size={14} className="shrink-0 text-[color:var(--text-muted)] dark:text-white/60" aria-hidden="true" />
              <span className="sr-only">搜索案例</span>
              <input
                type="search"
                value={searchKeyword}
                onChange={e => setSearchKeyword(e.target.value)}
                placeholder="搜索案例标题、简介..."
                aria-label="搜索案例标题、简介"
                className="min-w-0 flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder-neutral-400 outline-none focus:outline-none focus-visible:outline-none dark:placeholder-white/60"
              />
              {searchKeyword && (
                <button
                  type="button"
                  onClick={() => setSearchKeyword('')}
                  className="relative inline-flex shrink-0 items-center justify-center rounded-full text-[color:var(--text-muted)] transition-colors before:absolute before:-inset-2 before:content-[''] hover:text-[var(--text-primary)] dark:text-white/70"
                  aria-label="清除搜索"
                >
                  <X size={15} />
                </button>
              )}
            </label>

            <div className="grid w-full grid-cols-2 gap-2 sm:contents">
              <Button
                variant="ghost"
                size="sm"
                className="min-w-[44px] justify-center text-white/90 hover:bg-white/10 hover:text-white"
                onClick={() => navigate('/formulas/new')}
              >
                <Plus size={16} aria-hidden="true" />
                新建配方
              </Button>

              <Button
                size="sm"
                className="min-w-[44px] justify-center bg-white font-semibold text-[var(--color-primary-text)] shadow-sm hover:bg-white/90"
                onClick={() => setShowCreate(true)}
              >
                <Plus size={16} aria-hidden="true" />
                创建案例
              </Button>
            </div>
          </div>
        </div>

        {/* ═══ 统计卡 ═══ */}
        <div className="grid grid-cols-2 gap-3 min-[480px]:gap-4 xl:grid-cols-4">
          <StatCard
            label="案例总数"
            value={fmtStat(stats?.total)}
            icon={FileText}
            variant="primary"
            subtitle={hasActiveFilter ? `筛选结果 ${total} 条` : '案例库全部案例'}
          />
          <StatCard
            label="推荐案例"
            value={fmtStat(stats?.featured)}
            icon={Award}
            variant="warning"
            subtitle="平台精选优质案例"
          />
          <StatCard
            label="总浏览数"
            value={fmtStat(stats?.total_views)}
            icon={TrendingUp}
            variant="info"
            subtitle="累计被浏览次数"
          />
          <StatCard
            label="总点赞数"
            value={fmtStat(stats?.total_likes)}
            icon={Heart}
            variant="success"
            subtitle="读者认可次数"
          />
        </div>

        {/* ═══ 筛选与排序 ═══ */}
        <Card aria-labelledby="cases-filter-title">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <SlidersHorizontal size={16} className="shrink-0 text-[color:var(--text-muted)]" aria-hidden="true" />
              <h2 id="cases-filter-title" className="text-sm font-semibold text-[var(--text-primary)]">
                筛选与排序
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={params.category || 'all'}
                onValueChange={v =>
                  setParams(prev => ({ ...prev, category: v === 'all' ? undefined : v, page: 1 }))
                }
              >
                <SelectTrigger className="!w-auto min-h-[44px] min-w-[8rem] text-sm" aria-label="按分类筛选">
                  <SelectValue placeholder="全部分类" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部分类</SelectItem>
                  {(categories ?? []).map(c => (
                    <SelectItem key={c.category} value={c.category}>
                      {c.category}（{c.count}）
                    </SelectItem>
                  ))}
                  {/* URL 里带了已不存在的分类时，补一个占位项，
                      否则 Radix 找不到对应 item，触发器会渲染成一个空白框 */}
                  {params.category && !(categories ?? []).some(c => c.category === params.category) && (
                    <SelectItem value={params.category}>{params.category}（无匹配）</SelectItem>
                  )}
                </SelectContent>
              </Select>

              <Select value={params.sort_by || 'created_at'} onValueChange={handleSortChange}>
                <SelectTrigger className="!w-auto min-h-[44px] min-w-[7.5rem] text-sm" aria-label="排序方式">
                  <SelectValue placeholder="最新创建" />
                </SelectTrigger>
                <SelectContent>
                  {SORT_OPTIONS.map(opt => (
                    <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Button
                variant="outline"
                size="icon"
                onClick={toggleSortDir}
                aria-label={params.sort_dir === 'asc' ? '当前升序，切换为降序' : '当前降序，切换为升序'}
                title={params.sort_dir === 'asc' ? '升序' : '降序'}
              >
                <ArrowUpDown size={16} aria-hidden="true" />
              </Button>

              <Checkbox
                id="featured-only"
                label="仅推荐"
                checked={Boolean(params.featured_only)}
                onCheckedChange={checked =>
                  setParams(prev => ({ ...prev, featured_only: checked ? true : undefined, page: 1 }))
                }
              />

              {hasActiveFilter && (
                <Button variant="ghost" size="sm" onClick={resetFilters}>
                  <RefreshCw size={14} aria-hidden="true" />
                  重置
                </Button>
              )}
            </div>
          </div>

          {/* 分类 chips — 横向滚动 */}
          <div
            className="scrollbar-hide mt-2 flex items-center gap-2 overflow-x-auto border-t border-[var(--border-color)] pt-3"
            role="group"
            aria-label="分类筛选"
          >
            <span className="shrink-0 text-xs text-[color:var(--text-muted)]" aria-hidden="true">分类</span>

            <button
              type="button"
              onClick={() => handleCategoryClick('')}
              aria-pressed={!params.category}
              className={cn(
                'inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition-colors',
                !params.category
                  ? 'bg-[var(--color-primary-container)] text-[var(--color-primary-text)] ring-1 ring-[var(--color-primary-border)]'
                  : 'bg-[var(--bg-tertiary)] text-[var(--text-secondary)] hover:bg-[var(--border-color)]',
              )}
            >
              全部
              <span className="tabular-nums opacity-70">{stats?.total ?? statsFallback}</span>
            </button>

            {visibleCategories.map(c => {
              const active = params.category === c.category
              return (
                <button
                  key={c.category}
                  type="button"
                  onClick={() => handleCategoryClick(c.category)}
                  aria-pressed={active}
                  className={cn(
                    'inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition-colors',
                    active
                      ? 'bg-[var(--color-primary-container)] text-[var(--color-primary-text)] ring-1 ring-[var(--color-primary-border)]'
                      : 'bg-[var(--bg-tertiary)] text-[var(--text-secondary)] hover:bg-[var(--border-color)]',
                  )}
                >
                  {c.category}
                  <span className="tabular-nums opacity-70">{c.count}</span>
                </button>
              )
            })}

            {hasMoreCategories && (
              <button
                type="button"
                onClick={() => setShowAllCategories(v => !v)}
                aria-expanded={showAllCategories}
                className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-full border border-dashed border-[var(--border-color)] px-3 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--color-primary-border)] hover:text-[var(--color-primary-text)]"
              >
                {showAllCategories ? '收起' : `更多（${(categories?.length ?? 0) - 8}）`}
              </button>
            )}
          </div>
        </Card>

        {/* ═══ 结果区 ═══ */}
        <Card id="cases-results" className="scroll-mt-4 overflow-hidden" aria-labelledby="cases-list-title">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <LayoutGrid size={16} className="shrink-0 text-[color:var(--text-muted)]" aria-hidden="true" />
              <h2 id="cases-list-title" className="text-sm font-semibold text-[var(--text-primary)]">
                案例
              </h2>
              <span
                className="rounded-full bg-[var(--bg-tertiary)] px-2.5 py-0.5 text-xs font-medium tabular-nums text-[var(--text-secondary)]"
                role="status"
                aria-live="polite"
              >
                {isLoading ? '…' : total}
              </span>
              {isFetching && !isLoading && (
                <span className="text-xs text-[color:var(--text-muted)]">更新中…</span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {params.category && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-tertiary)] py-1 pl-2.5 pr-1 text-xs text-[var(--text-secondary)]">
                  分类：{params.category}
                  <button
                    type="button"
                    onClick={() => setParams(prev => ({ ...prev, category: undefined, page: 1 }))}
                    aria-label="移除分类筛选"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-full hover:bg-[var(--border-color)]"
                  >
                    <X size={11} />
                  </button>
                </span>
              )}
              {debouncedKeyword && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-tertiary)] py-1 pl-2.5 pr-1 text-xs text-[var(--text-secondary)]">
                  搜索：{debouncedKeyword}
                  <button
                    type="button"
                    onClick={() => setSearchKeyword('')}
                    aria-label="移除搜索关键词"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-full hover:bg-[var(--border-color)]"
                  >
                    <X size={11} />
                  </button>
                </span>
              )}
              {params.featured_only && (
                <span
                  className="inline-flex items-center gap-1 rounded-full py-1 pl-2.5 pr-1 text-xs"
                  style={{ backgroundColor: 'var(--color-warning-container)', color: 'var(--color-warning-text)' }}
                >
                  仅推荐
                  <button
                    type="button"
                    onClick={() => setParams(prev => ({ ...prev, featured_only: undefined, page: 1 }))}
                    aria-label="移除仅推荐筛选"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10"
                  >
                    <X size={11} />
                  </button>
                </span>
              )}

              <span className="text-xs text-[color:var(--text-muted)]">
                {sortLabel(params.sort_by)} · {params.sort_dir === 'asc' ? '升序' : '降序'}
              </span>

              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex min-h-[36px] items-center gap-1 text-xs font-medium text-[var(--color-primary-text)] hover:underline"
                >
                  <RefreshCw size={12} aria-hidden="true" />
                  清除全部
                </button>
              )}
            </div>
          </div>

          {isLoading ? (
            viewMode === 'grid' ? <div className="mt-4"><CaseGridSkeleton /></div> : <div className="mt-4"><CaseListSkeleton /></div>
          ) : isError ? (
            <div className="mt-4" role="alert">
              <EmptyState
                variant="error"
                icon={<AlertTriangle size={40} strokeWidth={1.5} />}
                title="案例列表加载失败"
                description="网络或服务暂时不可用，请稍后重试。"
                action={(
                  <Button variant="outline" size="sm" onClick={() => refetch()}>
                    <RefreshCw size={14} aria-hidden="true" />
                    重新加载
                  </Button>
                )}
              />
            </div>
          ) : cases.length === 0 ? (
            <div className="mt-4">
              {hasActiveFilter ? (
                <EmptyState
                  icon={<Search size={40} strokeWidth={1.5} />}
                  title="当前筛选下没有案例"
                  description="试试调整分类、关键词，或关闭「仅推荐」。"
                  action={(
                    <Button variant="outline" size="sm" onClick={resetFilters}>
                      清除筛选
                    </Button>
                  )}
                />
              ) : (
                <EmptyState
                  icon={<FileText size={40} strokeWidth={1.5} />}
                  title="暂无案例"
                  description="分享你的配方设计经验，帮助用户获取灵感"
                  action={(
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <Button size="sm" onClick={() => setShowCreate(true)}>
                        <Plus size={14} aria-hidden="true" />
                        创建第一个案例
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => navigate('/formulas/new')}>
                        新建配方
                      </Button>
                    </div>
                  )}
                />
              )}
            </div>
          ) : viewMode === 'grid' ? (
            <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-4">
              {cases.map(c => (
                <CaseCard key={c.id} item={c} onEdit={isAuthor(c) ? setEditingCase : undefined} />
              ))}
            </div>
          ) : (
            <div className="mt-4 divide-y divide-[var(--border-color)]">
              {cases.map(c => (
                <CaseListItem key={c.id} item={c} onEdit={isAuthor(c) ? setEditingCase : undefined} />
              ))}
            </div>
          )}

          {!isLoading && !isError && total > 0 && (
            <Pagination
              page={params.page ?? 1}
              total={total}
              pageSize={params.page_size ?? 20}
              onPageChange={handlePageChange}
            />
          )}
        </Card>
      </div>

      <CreateCaseModal open={showCreate} onClose={() => setShowCreate(false)} />
      <EditCaseModal
        item={editingCase}
        open={editingCase !== null}
        onClose={() => setEditingCase(null)}
      />
    </div>
  )
}

export default FormulaCasesPage
