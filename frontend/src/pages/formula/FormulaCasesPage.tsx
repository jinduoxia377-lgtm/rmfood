/**
 * 配方案例库页面 — 对齐 FormulaListPage 设计语言
 *
 * 与 /formulas 页面保持一致的视觉体系：
 * 1. 渐变 Hero Banner（primary-600 → primary-800）+ shadow-card-hover
 * 2. StatCard 组件展示统计（与配方页 4 卡片一致）
 * 3. 工具栏整合进 Hero 区域
 * 4. 统一使用 RMFOOD 设计令牌（text-display-lg / text-body-sm / surface-default）
 * 5. 零装饰渐变背景 — 卡片 hover 仅边框变色
 */
import { useState, useEffect, useCallback, useRef } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  Search,
  Grid,
  List as ListIcon,
  Star,
  Eye,
  Heart,
  Bookmark,
  TrendingUp,
  ChevronRight,
  Plus,
  FileText,
  Award,
  X,
  AlertTriangle,
} from 'lucide-react'
import {
  getFormulaCases,
  getCaseStats,
  getCaseCategories,
  getTrendingCases,
  createFormulaCase,
  updateFormulaCase,
  listFormulas,
  type FormulaCase,
  type CaseListParams,
} from '@/api/formula'
import type { Formula } from '@/types/formula'
import {
  Card,
  CardContent,
  Button,
  Input,
  Select,
  Textarea,
  StatCard,
} from '@/components/ui'
import { Skeleton } from '@/components/ui/Skeleton'
import { EmptyState } from '@/components/ui/Common'
import { useToastStore } from '@/stores/toastStore'
import { useAuthStore } from '@/stores/auth'
import { cn } from '@/lib/utils'

// ── 分类色块映射 — 每类别独占色系，饱和度统一，柔和不抢视觉重心 ──
const CATEGORY_GRADIENTS = {
  '补气养血':   { from: 'from-danger-100', to: 'to-danger-50',   text: 'text-danger-700', darkText: 'text-danger-300' },
  '滋阴润燥':   { from: 'from-accent-100', to: 'to-accent-50', text: 'text-[var(--color-accent-text)]', darkText: 'text-[var(--color-accent-text)]' },
  '清热解毒':   { from: 'from-success-100', to: 'to-success-50',  text: 'text-[var(--color-success-text)]', darkText: 'text-[var(--color-success-text)]' },
  '活血化瘀':   { from: 'from-error-100', to: 'to-danger-50',    text: 'text-[var(--color-error-text)]', darkText: 'text-[var(--color-error-text)]' },
  '祛湿化浊':   { from: 'from-warning-100', to: 'to-warning-50', text: 'text-[var(--color-warning-text)]', darkText: 'text-[var(--color-warning-text)]' },
  '扶正固本':   { from: 'from-info-100', to: 'to-secondary-50',    text: 'text-info-700', darkText: 'text-info-300' },
  '疏肝理气':   { from: 'from-success-100', to: 'to-success-50',   text: 'text-[var(--color-success-text)]', darkText: 'text-[var(--color-success-text)]' },
  '化痰散结':   { from: 'from-accent-100', to: 'to-accent-50', text: 'text-[var(--color-accent-text)]', darkText: 'text-[var(--color-accent-text)]' },
  '安神定志':   { from: 'from-accent-100', to: 'to-secondary-50',  text: 'text-[var(--color-accent-text)]', darkText: 'text-[var(--color-accent-text)]' },
  '健脾和胃':   { from: 'from-warning-100', to: 'to-warning-50', text: 'text-[var(--color-warning-text)]', darkText: 'text-[var(--color-warning-text)]' },
  '补肾填精':   { from: 'from-success-100', to: 'to-success-50', text: 'text-[var(--color-success-text)]', darkText: 'text-[var(--color-success-text)]' },
  '清热利湿':   { from: 'from-info-100', to: 'to-info-50',     text: 'text-info-700', darkText: 'text-info-300' },
  '调和营卫':   { from: 'from-danger-100', to: 'to-danger-50',    text: 'text-danger-700', darkText: 'text-danger-300' },
  '通络止痛':   { from: 'from-neutral-100', to: 'to-neutral-50',   text: 'text-[var(--text-primary)]', darkText: 'text-[var(--text-muted)]' },
} as const

const DEFAULT_GRADIENT = { from: 'from-neutral-100', to: 'to-neutral-50', text: 'text-[var(--text-primary)]', darkText: 'text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]' }

function getCatGradient(cat?: string) {
  if (!cat) return DEFAULT_GRADIENT
  return (CATEGORY_GRADIENTS as Record<string, typeof DEFAULT_GRADIENT>)[cat] ?? DEFAULT_GRADIENT
}

// ── 分类徽章 ──────────────────────────────────────────────────
function CategoryChip({
  name, count, active, onClick,
}: {
  name: string; count: number; active: boolean; onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[var(--radius-pill)] text-sm font-medium transition-all duration-150 active:scale-95',
        active
          ? 'bg-primary-container text-[var(--color-primary)] shadow-sm'
          : 'bg-[var(--bg-canvas)] dark:bg-[var(--bg-tertiary)] text-[var(--text-secondary)] hover:bg-[var(--border-color)] dark:hover:bg-[var(--bg-secondary)]',
      )}
    >
      {name}
      <span className={cn('text-xs', active ? 'text-white/70' : 'text-[var(--text-muted)]')}>{count}</span>
    </button>
  )
}

// ── 案例卡片（网格视图）───────────────────────────────────────
function CaseCard({ item, onEdit }: { item: FormulaCase; onEdit?: (item: FormulaCase) => void }) {
  const [imgError, setImgError] = useState(false)
  const grad = getCatGradient(item.category ?? undefined)

  return (
    <div className="group relative">
      <Link to={`/formulas/cases/${item.id}`} className="block">
      <div className={cn(
        'card-hover relative rounded-[var(--radius-Apple-md)] overflow-hidden border border-neutral-default/50 dark:border-neutral-default/80 bg-[var(--bg-secondary)] transition-all duration-200',
      )}>
        {/* Cover */}
        {!imgError && item.cover_image ? (
          <div className="relative h-44 overflow-hidden">
            <img
              src={item.cover_image}
              alt={item.title}
              className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-500"
              onError={() => setImgError(true)}
            />
            {/* 类别色调叠加：grad.from 本身就是完整类名（from-*），
                这里不能二次拼成 bg-${...}/20 —— Tailwind JIT 只扫描源码里的静态字面量，
                运行期拼出来的类名在产物 CSS 中不存在，等于永远不渲染。 */}
            <div className={cn('absolute inset-0 pointer-events-none bg-black/10 opacity-60', grad.from)} />
            {item.is_featured && (
              <div className="absolute top-[var(--space-apple-sm)] right-3">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[var(--radius-pill)] text-xs font-semibold bg-[var(--color-warning-container)]/90 text-white backdrop-blur-sm">
                  <Star size={10} className="fill-white" />推荐
                </span>
              </div>
            )}
          </div>
        ) : (
          /* 无图占位：类别柔和渐变背景 */
          <div className={cn('h-36 bg-gradient-to-br flex items-center justify-center relative', grad.from, grad.to)}>
            {item.generated_by_ai && (
              <span className="absolute top-[var(--space-apple-sm)] right-3 px-2 py-0.5 rounded-[var(--radius-pill)] text-xs font-semibold bg-[var(--bg-secondary)]/70 dark:bg-black/30 text-[var(--text-secondary)] backdrop-blur-sm border border-white/40">
                AI
              </span>
            )}
            <span className={`text-5xl font-semibold select-none tracking-tight opacity-25 ${grad.text} ${grad.darkText}`}>
              {item.category?.slice(0, 2) ?? '方'}
            </span>
          </div>
        )}

        <div className="p-[var(--space-apple-md)]">
          {/* Title */}
          <h3 className="font-semibold text-[15px] text-[var(--text-primary)] leading-snug mb-1.5 line-clamp-1 group-hover:text-[var(--color-primary-text)] dark:group-hover:text-[var(--color-primary-text)] transition-colors">
            {item.title}
          </h3>

          {/* Summary */}
          <p className="text-sm text-[var(--text-muted)] line-clamp-2 mb-[var(--space-apple-sm)] leading-relaxed min-h-[2em]">
            {item.summary}
          </p>

          {/* Category + Tags */}
          <div className="flex flex-wrap items-center gap-1.5 mb-[var(--space-apple-sm)]">
            {item.category && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-[var(--radius-pill)] text-xs font-medium bg-[var(--bg-canvas)] dark:bg-[var(--bg-tertiary)] text-[var(--text-muted)]">
                {item.category}
              </span>
            )}
            {item.tags.slice(0, 2).map((tag) => (
              <span key={tag} className="inline-flex items-center px-1.5 py-0.5 rounded-[var(--radius-Apple-sm)] text-xs bg-[var(--bg-canvas)] dark:bg-[var(--bg-tertiary)] text-[var(--text-muted)]">
                {tag}
              </span>
            ))}
          </div>

          {/* Meta Row */}
          <div className="flex items-center justify-between pt-3 border-t border-neutral-default/50 dark:border-neutral-default/80">
            <div className="flex items-center gap-[var(--space-apple-sm)]">
              <span className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)]">
                <Eye size={12} className="shrink-0" />
                <span className="font-medium tabular-nums text-[var(--text-muted)]">{item.views}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)]">
                <Heart size={12} className="shrink-0" />
                <span className="font-medium tabular-nums text-[var(--text-muted)]">{item.likes}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)]">
                <Bookmark size={12} className="shrink-0" />
                <span className="font-medium tabular-nums text-[var(--text-muted)]">{item.bookmarks ?? 0}</span>
              </span>
            </div>
            {item.formula_name && (
              <span className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] truncate max-w-[80px]" title={item.formula_name}>
                <FileText size={11} className="shrink-0" />
                <span className="truncate">{item.formula_name}</span>
              </span>
            )}
          </div>
        </div>
      </div>
      </Link>

      {onEdit && (
        <button
          type="button"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); onEdit(item) }}
          className="absolute right-3 top-3 z-10 px-2 py-0.5 rounded-[var(--radius-Apple-sm)] text-xs font-medium bg-[var(--bg-secondary)]/90 text-[var(--text-secondary)] backdrop-blur-sm border border-white/40 hover:text-[var(--color-primary-text)] transition-all opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 sm:focus-visible:opacity-100"
          aria-label="编辑案例"
          title="编辑案例"
        >
          编辑
        </button>
      )}
    </div>
  )
}

// ── 列表项（列表视图）─────────────────────────────────────────
function CaseListItem({ item, onEdit }: { item: FormulaCase; onEdit?: (item: FormulaCase) => void }) {
  return (
    <div className="relative group">
      <Link to={`/formulas/cases/${item.id}`} className="group block">
        <div className={cn(
          'card-hover flex items-center gap-4 px-5 py-3.5 rounded-[var(--radius-Apple-md)] border border-neutral-default/50 dark:border-neutral-default/80 bg-[var(--bg-secondary)] transition-all duration-200 cursor-pointer',
        )}>
        {/* Category label */}
        <div className="w-10 h-10 rounded-[var(--radius-Apple-sm)] bg-[var(--bg-canvas)] dark:bg-[var(--bg-tertiary)] flex items-center justify-center shrink-0 text-[var(--text-muted)] text-xs font-semibold">
          {item.category?.slice(0, 2) ?? '方'}
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-0.5 flex-wrap">
            <h3 className="font-semibold text-[15px] text-[var(--text-primary)] truncate group-hover:text-[var(--color-primary-text)] dark:group-hover:text-[var(--color-primary-text)] transition-colors">
              {item.title}
            </h3>
            {item.is_featured && <Star size={13} className="text-[var(--color-warning-text)] shrink-0 fill-warning-500" />}
            {item.generated_by_ai && (
              <span className="inline-flex items-center px-1.5 py-0.5 rounded-[var(--radius-Apple-sm)] text-xs font-medium bg-[var(--bg-canvas)] dark:bg-[var(--bg-tertiary)] text-[var(--text-muted)]">AI</span>
            )}
          </div>
          <p className="text-sm text-[var(--text-muted)] line-clamp-1 mb-1.5">{item.summary}</p>
          <div className="flex items-center gap-[var(--space-apple-sm)] text-xs text-[var(--text-muted)] flex-wrap">
            <span className="inline-flex items-center gap-1"><Eye size={11} />{item.views}</span>
            <span className="inline-flex items-center gap-1"><Heart size={11} />{item.likes}</span>
            <span className="inline-flex items-center gap-1"><Bookmark size={11} />{item.bookmarks ?? 0}</span>
            {item.category && (
              <span className="inline-flex items-center px-1.5 py-0.5 rounded-[var(--radius-pill)] text-xs bg-[var(--bg-canvas)] dark:bg-[var(--bg-tertiary)] text-[var(--text-muted)]">{item.category}</span>
            )}
            {item.formula_name && <span className="flex items-center gap-1"><FileText size={11} />{item.formula_name}</span>}
          </div>
        </div>

        {/* Arrow */}
        <ChevronRight size={16} className="text-neutral-default/50 dark:text-neutral-default/60 shrink-0 opacity-0 group-hover:opacity-100 group-hover:text-[var(--color-primary-text)] transition-all duration-150 group-hover:translate-x-0.5" />
      </div>
    </Link>

    {/* 编辑入口：放在 Link 之外，避免点击被导航吞掉 */}
    {onEdit && (
      <button
        type="button"
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); onEdit(item) }}
        className="absolute right-11 top-1/2 -translate-y-1/2 px-2 py-1 rounded-[var(--radius-Apple-sm)] text-xs font-medium text-[var(--text-muted)] hover:text-[var(--color-primary-text)] hover:bg-[var(--bg-canvas)] dark:hover:bg-[var(--bg-tertiary)] transition-all opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 sm:focus-visible:opacity-100"
        aria-label="编辑案例"
        title="编辑案例"
      >
        编辑
      </button>
    )}
    </div>
  )
}

// ── 分页组件 ──────────────────────────────────────────────────
function Pagination({
  page, total, pageSize, onPageChange,
}: {
  page: number; total: number; pageSize: number; onPageChange: (p: number) => void
}) {
  const totalPages = Math.ceil(total / pageSize)
  if (totalPages <= 1) {
    // 只有一页时不渲染页码控件，但仍要给出总条数：
    // 旧实现直接 return null，分页区整个消失，用户既看不到总数，
    // 也无法确认筛选是否生效（尤其筛选后只剩 1 条时）。
    if (total <= 0) return null
    return (
      <div className="flex items-center justify-center py-[var(--space-apple-lg)] text-sm text-[var(--text-muted)]">
        共 {total} 条
      </div>
    )
  }

  const pages: (number | string)[] = []
  const maxVisible = 5
  let start = Math.max(1, page - Math.floor(maxVisible / 2))
  const end = Math.min(totalPages, start + maxVisible - 1)
  if (end - start < maxVisible - 1) start = Math.max(1, end - maxVisible + 1)

  for (let p = start; p <= end; p++) pages.push(p)
  if (start > 1) { pages.unshift('...'); pages.unshift(1) }
  if (end < totalPages) { pages.push('...'); pages.push(totalPages) }

  return (
    <div className="flex items-center justify-center gap-1.5 py-[var(--space-apple-lg)]">
      <Button
        variant="outline"
        size="sm"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
        className="rounded-[var(--radius-Apple-sm)] transition-all active:scale-95"
      >
        上一页
      </Button>
      {pages.map((p, i) =>
        typeof p === 'string' ? (
          <span key={`ellipsis-${i}`} className="px-2 text-[var(--text-muted)] text-[14px]">…</span>
        ) : (
          <button
            key={p}
            onClick={() => onPageChange(p)}
            className={cn(
              'w-8 h-8 rounded-[var(--radius-Apple-sm)] text-[14px] font-medium transition-all duration-150 active:scale-95',
              p === page
                ? 'bg-primary-container text-[var(--color-primary)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:bg-surface-tertiary dark:hover:bg-[var(--bg-tertiary)]',
            )}
          >
            {p}
          </button>
        )
      )}
      <Button
        variant="outline"
        size="sm"
        disabled={page >= totalPages}
        onClick={() => onPageChange(page + 1)}
        className="rounded-[var(--radius-Apple-sm)] transition-all active:scale-95"
      >
        下一页
      </Button>
    </div>
  )
}

// ── 创建案例弹窗 ─────────────────────────────────────────────
// 后端 POST /formulas/cases 要求案例必须挂在一个已存在的配方上（formula_id 必填），
// 故表单需先选定一个配方，再填 title/summary/content。
function CreateCaseModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const addToast = useToastStore(s => s.addToast)
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const [formulaId, setFormulaId] = useState<string>('')
  const [title, setTitle] = useState('')
  const [summary, setSummary] = useState('')
  const [content, setContent] = useState('')

  // 拉取可选配方（仅取前 100 条供选择）
  const { data: formulasData, isError: formulasError, isLoading: formulasLoading } = useQuery({
    queryKey: ['formulas-for-case-create'],
    queryFn: () => listFormulas({ page: 1, page_size: 100 }),
    enabled: open,
  })
  const formulaOptions = formulasData?.items ?? []

  const createMutation = useMutation({
    mutationFn: () => createFormulaCase({
      title: title.trim(),
      formula_id: Number(formulaId),
      summary: summary.trim(),
      content: content.trim(),
    }),
    onSuccess: (created) => {
      addToast({ type: 'success', message: '案例已创建' })
      queryClient.invalidateQueries({ queryKey: ['formula-cases'] })
      onClose()
      navigate(`/formulas/cases/${created.id}`)
    },
    onError: (err) => addToast({ type: 'error', message: toErrorMessage(err, '创建失败，请重试') }),
  })

  // Esc 关闭 + 背景滚动锁定。必须放在 early return 之前，保证每次渲染 hook 数量一致。
  useModalA11y(open, onClose)

  if (!open) return null

  const canSubmit =
    formulaId !== '' &&
    title.trim().length >= 1 &&
    summary.trim().length >= 10 &&
    content.trim().length >= 1 &&
    !createMutation.isPending

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-[var(--space-apple-md)]">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" aria-hidden="true" onClick={onClose} />
      <Card
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-case-title"
        className="relative w-full max-w-lg rounded-2xl shadow-2xl border-[var(--border-color)] max-h-[90vh] overflow-y-auto"
      >
        <CardContent className="p-5">
          <div className="flex items-center justify-between mb-1">
            <h3 id="create-case-title" className="font-semibold text-[var(--text-primary)]">创建案例</h3>
            <button type="button" onClick={onClose} aria-label="关闭" className="w-7 h-7 rounded-[var(--radius-Apple-sm)] flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-secondary)] transition-colors">
              <X size={14} />
            </button>
          </div>
          <p className="text-xs text-[var(--text-muted)] mb-[var(--space-apple-md)]">为已有配方撰写一篇文章式案例</p>

          <div className="space-y-[var(--space-apple-sm)]">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">关联配方 <span className="text-[var(--color-error-text)]">*</span></label>
              <Select value={formulaId} onChange={(v) => setFormulaId(v)} className="w-full">
                <option value="">请选择配方</option>
                {formulaOptions.map((f: Formula) => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
              </Select>
              {/* 配方列表拉取失败时必须说清楚，否则下拉只有一个「请选择配方」，
                  提交按钮恒被禁用，用户不知道是自己的问题还是页面的问题。 */}
              {formulasError ? (
                <p className="text-xs mt-1 text-[var(--color-error-text)]">
                  配方列表加载失败，暂时无法创建案例。请关闭后重试。
                </p>
              ) : formulasLoading ? (
                <p className="text-xs mt-1 text-[var(--text-muted)]">正在加载配方…</p>
              ) : formulaOptions.length === 0 ? (
                <p className="text-xs mt-1 text-[var(--text-muted)]">
                  暂无可关联的配方，请先<Link to="/formulas/new" className="underline">新建配方</Link>。
                </p>
              ) : null}
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">案例标题 <span className="text-[var(--color-error-text)]">*</span></label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="案例标题（最多 200 字）" maxLength={200} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">简介 <span className="text-[var(--color-error-text)]">*</span></label>
              <Textarea value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="一句话简介（至少 10 字）" rows={2} maxLength={500} />
              <p className="text-xs text-[var(--text-muted)] mt-1">{summary.length}/500</p>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">案例正文 <span className="text-[var(--color-error-text)]">*</span></label>
              <Textarea value={content} onChange={(e) => setContent(e.target.value)} placeholder="分享你的配方设计思路与经验..." rows={6} />
            </div>
          </div>

          <div className="flex gap-2 mt-[var(--space-apple-md)]">
            <Button variant="secondary" size="sm" onClick={onClose} className="flex-1 rounded-[var(--radius-Apple-md)]">取消</Button>
            <Button
              size="sm"
              onClick={() => createMutation.mutate()}
              disabled={!canSubmit}
              className="flex-1 rounded-[var(--radius-Apple-md)]"
            >
              {createMutation.isPending ? '创建中...' : '创建案例'}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

// ── 主页面 ────────────────────────────────────────────────────
const SORTABLE_COLUMNS = ['created_at', 'updated_at', 'views', 'likes', 'bookmarks', 'title'] as const
type SortableColumn = (typeof SORTABLE_COLUMNS)[number]

/** 只接受白名单内的排序字段：URL 参数可被任意改写，不能让脏值直接进查询。 */
function normalizeSortBy(raw: string | null): SortableColumn {
  return raw && (SORTABLE_COLUMNS as readonly string[]).includes(raw) ? (raw as SortableColumn) : 'created_at'
}

function normalizeSortDir(raw: string | null): 'asc' | 'desc' {
  return raw === 'asc' ? 'asc' : 'desc'
}

/** 模态框通用可访问性：Esc 关闭 + 锁定背景滚动。
 *  不接管焦点管理，避免与原生焦点行为冲突；仅补上「键盘能关」和
 *  「滚动不穿透」这两条当前缺失的能力。
 *  onClose 用 ref 传递，避免父组件内联箭头函数导致每次渲染重挂监听。 */
function useModalA11y(open: boolean, onClose: () => void) {
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        closeRef.current()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = prevOverflow
    }
  }, [open])
}

/** 把后端错误体翻译成一句人话。
 *  FastAPI 的 422 让 detail 是 [{loc,msg,type}] 数组，403/404/409 则是字符串。
 *  直接渲染数组会炸，所以统一归一化成 string；取不到就回落到调用方给的兜底文案。 */
function toErrorMessage(err: unknown, fallback: string): string {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail
  if (typeof detail === 'string' && detail.trim()) return detail
  if (Array.isArray(detail)) {
    const first = detail.find(
      (d) => d && typeof d === 'object' && typeof (d as { msg?: unknown }).msg === 'string',
    )
    const msg = (first as { msg?: string } | undefined)?.msg
    if (msg) return msg
  }
  return fallback
}

// ── 编辑案例弹窗 ───────────────────────────────────────────────
// 对应后端 PUT /formulas/cases/{case_id}（CaseUpdate 只含可改字段，formula_id 不可改）。
// 仅案例作者可进入：后端 created_by 不匹配会 403，这里由调用方先做作者判定。
function EditCaseModal({
  item, open, onClose,
}: {
  item: FormulaCase | null; open: boolean; onClose: () => void
}) {
  const addToast = useToastStore(s => s.addToast)
  const queryClient = useQueryClient()

  const [title, setTitle] = useState('')
  const [summary, setSummary] = useState('')
  const [content, setContent] = useState('')

  // 打开时用当前案例值回填；item 变化（切换案例）也要重置。
  useEffect(() => {
    if (open && item) {
      setTitle(item.title ?? '')
      setSummary(item.summary ?? '')
      setContent(item.content ?? '')
    }
  }, [open, item])

  const updateMutation = useMutation({
    mutationFn: () => {
      // 兜底：item 为空时 Number(undefined) === NaN，会向 /formulas/cases/NaN 发请求。
      // 渲染层的 !item 早返回挡住正常路径，但 mutationFn 自身不能依赖调用方的假设。
      if (!item) throw new Error('缺少待编辑案例')
      const id = Number(item.id)
      if (!Number.isFinite(id)) throw new Error('案例 id 非法')
      return updateFormulaCase(id, {
        title: title.trim(),
        summary: summary.trim(),
        content: content.trim(),
      })
    },
    onSuccess: () => {
      addToast({ type: 'success', message: '案例已更新' })
      queryClient.invalidateQueries({ queryKey: ['formula-cases'] })
      queryClient.invalidateQueries({ queryKey: ['formula-case', item?.id] })
      onClose()
    },
    onError: (err) => addToast({ type: 'error', message: toErrorMessage(err, '更新失败，请重试') }),
  })

  // Esc 关闭 + 背景滚动锁定。放在 early return 之前，保证 hook 调用顺序稳定。
  useModalA11y(open && item !== null, onClose)

  if (!open || !item) return null

  const canSubmit =
    title.trim().length >= 1 &&
    summary.trim().length >= 10 &&
    summary.trim().length <= 500 &&
    content.trim().length >= 1 &&
    !updateMutation.isPending

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-[var(--space-apple-md)]">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" aria-hidden="true" onClick={onClose} />
      <Card
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-case-title"
        className="relative w-full max-w-lg rounded-2xl shadow-2xl border-[var(--border-color)] max-h-[90vh] overflow-y-auto"
      >
        <CardContent className="p-5">
          <div className="flex items-center justify-between mb-1">
            <h3 id="edit-case-title" className="font-semibold text-[var(--text-primary)]">编辑案例</h3>
            <button type="button" onClick={onClose} aria-label="关闭" className="w-7 h-7 rounded-[var(--radius-Apple-sm)] flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-secondary)] transition-colors">
              <X size={14} />
            </button>
          </div>
          <p className="text-xs text-[var(--text-muted)] mb-[var(--space-apple-md)]">
            关联配方不可更改；仅可修改标题、简介与正文
          </p>

          <div className="space-y-[var(--space-apple-sm)]">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">案例标题 <span className="text-[var(--color-error-text)]">*</span></label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="案例标题（最多 200 字）" maxLength={200} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">简介 <span className="text-[var(--color-error-text)]">*</span></label>
              <Textarea value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="一句话简介（10-500 字）" rows={2} maxLength={500} />
              <p className="text-xs text-[var(--text-muted)] mt-1">{summary.length}/500</p>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">案例正文 <span className="text-[var(--color-error-text)]">*</span></label>
              <Textarea value={content} onChange={(e) => setContent(e.target.value)} placeholder="分享你的配方设计思路与经验..." rows={6} />
            </div>
          </div>

          <div className="flex gap-2 mt-[var(--space-apple-md)]">
            <Button variant="secondary" size="sm" onClick={onClose} className="flex-1 rounded-[var(--radius-Apple-md)]">取消</Button>
            <Button
              size="sm"
              onClick={() => updateMutation.mutate()}
              disabled={!canSubmit}
              className="flex-1 rounded-[var(--radius-Apple-md)]"
            >
              {updateMutation.isPending ? '保存中...' : '保存修改'}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

export function FormulaCasesPage() {
  const [searchParams] = useSearchParams()

  // 从 URL 读初始筛选条件：案例列表的「查看全部热门」等入口用查询串传排序，
  // 详情页「查看同配方案例」也用 ?category= / ?formula_id= 回跳，此处需消费，
  // 否则这些链接形同虚设（点了只是回到默认列表）。
  const [params, setParams] = useState<CaseListParams>(() => {
    const category = searchParams.get('category') || undefined
    const featuredOnlyRaw = searchParams.get('featured_only')
    return {
      page: 1,
      page_size: 20,
      sort_by: normalizeSortBy(searchParams.get('sort_by')),
      sort_dir: normalizeSortDir(searchParams.get('sort_dir')),
      category,
      featured_only: featuredOnlyRaw === 'true' ? true : undefined,
    }
  })
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid')
  const [searchKeyword, setSearchKeyword] = useState('')
  const [showAllCategories, setShowAllCategories] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [editingCase, setEditingCase] = useState<FormulaCase | null>(null)
  const { user } = useAuthStore()

  // Debounce search
  const [debouncedKeyword, setDebouncedKeyword] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedKeyword(searchKeyword), 300)
    return () => clearTimeout(timer)
  }, [searchKeyword])

  const { data: casesData, isLoading, isError, refetch } = useQuery({
    queryKey: ['formula-cases', { ...params, keyword: debouncedKeyword }],
    queryFn: () => getFormulaCases({ ...params, keyword: debouncedKeyword || undefined }),
  })

  const { data: stats, isLoading: statsLoading, isError: statsError } = useQuery({
    queryKey: ['formula-case-stats'],
    queryFn: getCaseStats,
  })

  // 统计接口的三种状态要能区分：加载中显示 …，失败显示 —，成功才显示数字。
  // 旧实现用 `?? 0` 兜底，接口挂了会显示「0 个推荐 / 0 次浏览」，
  // 等于向用户播报一个假的「本库没有数据」。
  const statsFallback = statsLoading ? '…' : statsError ? '—' : '-'
  // 字段级兜底：stats 存在但某个字段缺失（后端改字段/部分响应）时也不能崩，
  // 更不能调用 undefined.toLocaleString()。
  const fmtStat = (v: number | undefined, localize = false): string | number =>
    v == null ? statsFallback : localize ? v.toLocaleString() : v

  const { data: categories } = useQuery({
    queryKey: ['formula-case-categories'],
    queryFn: getCaseCategories,
  })

  const { data: trending } = useQuery({
    queryKey: ['formula-cases-trending'],
    queryFn: () => getTrendingCases(5),
  })

  const handleCategoryClick = useCallback((cat: string) => {
    // 空串 = 「全部」：无条件清空分类筛选，不参与 toggle。
    // 否则 prev.category!=='' 时会被写成 category:''，令后端按空分类过滤导致列表归零。
    if (cat === '') {
      setParams(prev => ({ ...prev, category: undefined, page: 1 }))
      return
    }
    setParams(prev => ({ ...prev, category: prev.category === cat ? undefined : cat, page: 1 }))
  }, [])

  const total = casesData?.total ?? 0
  const cases = casesData?.cases ?? []
  // 是否存在任何筛选条件：决定空态该说「库是空的」还是「这个筛选没结果」。
  // 否则用户筛出一个不存在的分类，会被告知「暂无案例，来创建第一个」，
  // 把「筛选无结果」误报成「案例库为空」。
  const hasActiveFilter = Boolean(params.category || debouncedKeyword || params.featured_only)
  const resetFilters = useCallback(() => {
    setSearchKeyword('')
    setParams(prev => ({ ...prev, category: undefined, keyword: undefined, featured_only: undefined, page: 1 }))
  }, [])
  const visibleCategories = showAllCategories ? (categories || []) : (categories || []).slice(0, 8)
  const hasMoreCategories = (categories?.length || 0) > 8

  return (
    <div className="max-w-[1600px] mx-auto space-y-6 px-[var(--space-apple-md)] lg:px-6 py-[var(--space-apple-lg)]">

      {/* ── 渐变 Hero Banner（对齐 FormulaListPage）────────── */}
      <div className="rounded-[var(--radius-Apple-md)] bg-gradient-to-r from-[var(--color-primary-surface)] to-[var(--color-primary-surface-hover)] p-5 text-white shadow-card-hover">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-1">
              <Award size={18} className="text-white/80" />
              <h1 className="text-h1 font-semibold leading-snug">配方案例库</h1>
            </div>
            <p className="text-white/90 text-body-sm">
              浏览成功的配方设计方案，获取灵感与参考 · 共{' '}
              <strong className="text-white">{stats?.total ?? statsFallback}</strong> 个案例，
              {stats?.featured ?? statsFallback} 个推荐
            </p>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto flex-wrap">
            {/* View toggle */}
            <div className="flex items-center border border-white/30 rounded-[var(--radius-Apple-sm)] overflow-hidden bg-[var(--bg-secondary)]/10">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-pressed={viewMode === 'grid'}
                className={cn(
                  'px-[var(--space-apple-sm)] py-2 min-h-[44px] text-sm font-medium transition-colors',
                  // 底是 primary-surface(#047857) 深绿，前景必须用白：
                  // primary-text(#059669) 是绿字，绿底绿字对比度不足 AA。
                  viewMode === 'grid' ? 'bg-[var(--bg-secondary)]/20 text-white' : 'text-white/80 hover:text-white',
                )}
              >
                <Grid size={14} className="inline mr-1" />网格
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-pressed={viewMode === 'list'}
                className={cn(
                  'px-[var(--space-apple-sm)] py-2 min-h-[44px] text-sm font-medium transition-colors border-l border-white/20',
                  viewMode === 'list' ? 'bg-[var(--bg-secondary)]/20 text-white' : 'text-white/80 hover:text-white',
                )}
              >
                <ListIcon size={14} className="inline mr-1" />列表
              </button>
            </div>

            {/* CTA */}
            <Link to="/formulas/new">
              <button className="px-[var(--space-apple-sm)] py-2 min-h-[44px] rounded-[var(--radius-Apple-sm)] text-sm font-medium bg-[var(--bg-secondary)]/10 text-white hover:bg-[var(--bg-secondary)]/20 border border-white/30 transition-all active:scale-95">
                <Plus size={14} className="inline mr-1" />新建配方
              </button>
            </Link>
            {/* 创建案例 — 打开模态框直接创建，不再跳转已被重定向的假入口 /formulas/cases/new */}
            <Button
              variant="primary"
              icon={<Plus size={16} />}
              onClick={() => setShowCreate(true)}
              className="bg-[var(--bg-secondary)] text-[var(--color-primary-text)] hover:bg-[var(--bg-secondary)]/90 shadow-sm font-semibold"
            >
              创建案例
            </Button>
          </div>
        </div>
      </div>

      {/* ── 统计卡片（对齐 FormulaListPage 4 卡片布局）──────── */}
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 md:grid-cols-4 gap-[var(--space-apple-sm)]">
        <StatCard label="案例总数" value={fmtStat(stats?.total)} icon={FileText} variant="primary" />
        <StatCard label="推荐案例" value={fmtStat(stats?.featured)} icon={Award} variant="warning" />
        <StatCard label="总浏览数" value={fmtStat(stats?.total_views, true)} icon={TrendingUp} variant="info" />
        <StatCard label="总点赞数" value={fmtStat(stats?.total_likes, true)} icon={Heart} variant="success" />
      </div>

      {/* ── 分类标签云 ── */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-caption font-medium text-[var(--text-muted)] shrink-0">分类</span>
        <CategoryChip name="全部" count={total} active={!params.category} onClick={() => handleCategoryClick('')} />
        {(visibleCategories ?? []).map((c) => (
          <CategoryChip
            key={c.category}
            name={c.category} count={c.count}
            active={params.category === c.category}
            onClick={() => handleCategoryClick(c.category)}
          />
        ))}
        {hasMoreCategories && (
          <button
            onClick={() => setShowAllCategories(!showAllCategories)}
            className="px-3.5 py-1.5 rounded-[var(--radius-pill)] text-sm text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-dashed border-neutral-default/50 dark:border-neutral-default/60 hover:border-[var(--color-primary)] transition-colors"
          >
            {showAllCategories ? '收起' : `更多 (${(categories?.length || 0) - 8})`}
          </button>
        )}
      </div>

      {/* ── 热门案例速览 ── */}
      {trending && trending.length > 0 && (
        <section aria-label="热门案例">
          <div className="flex items-center justify-between mb-[var(--space-apple-sm)]">
            <h2 className="text-body font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <TrendingUp size={16} className="text-[var(--color-primary-text)]" />
              热门案例
            </h2>
            <Link to="/formulas/cases?sort_by=views&sort_dir=desc" className="text-sm text-[var(--color-primary-text)] hover:text-[var(--color-primary-text)] flex items-center gap-1 transition-colors">
              查看全部 <ChevronRight size={13} />
            </Link>
          </div>
          <div className="flex gap-[var(--space-apple-sm)] overflow-x-auto pb-1 scrollbar-hide">
            {trending.slice(0, 5).map((c) => {
              const cg = getCatGradient(c.category ?? undefined)
              return (
                <Link key={c.id} to={`/formulas/cases/${c.id}`} className="shrink-0 w-44 group">
                  <div className="card-hover rounded-[var(--radius-Apple-md)] overflow-hidden border border-neutral-default/50 dark:border-neutral-default/80 bg-[var(--bg-secondary)] active:scale-[0.98] transition-transform duration-150">
                    {c.cover_image ? (
                      <div className="relative h-24 overflow-hidden">
                        <img src={c.cover_image} alt={c.title} className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-400" />
                        <div className={cn('absolute inset-0 pointer-events-none bg-black/10 opacity-60', cg.from)} />
                      </div>
                    ) : (
                      <div className={cn('w-full h-24 bg-gradient-to-br flex items-center justify-center', cg.from, cg.to)}>
                        <span className={`text-lg font-semibold select-none opacity-30 ${cg.text} ${cg.darkText}`}>{c.category?.slice(0, 2) ?? '方'}</span>
                      </div>
                    )}
                    <div className="p-2.5">
                      <p className="text-sm font-medium text-[var(--text-primary)] truncate group-hover:text-[var(--color-primary-text)] dark:group-hover:text-[var(--color-primary-text)] transition-colors">{c.title}</p>
                      <div className="flex items-center gap-2 mt-1.5 text-xs text-[var(--text-muted)]">
                        <span className="inline-flex items-center gap-0.5"><Eye size={10} />{c.views}</span>
                        <span className="inline-flex items-center gap-0.5"><Heart size={10} />{c.likes}</span>
                        <span className="inline-flex items-center gap-0.5"><Bookmark size={10} />{c.bookmarks ?? 0}</span>
                      </div>
                    </div>
                  </div>
                </Link>
              )
            })}
          </div>
        </section>
      )}

      {/* ── 搜索与筛选栏 ── */}
      <Card className="rounded-[var(--radius-Apple-md)] border-neutral-default/50 dark:border-neutral-default/80 bg-[var(--bg-secondary)]">
        <CardContent className="p-[var(--space-apple-md)]">
          <div className="flex gap-[var(--space-apple-sm)] mb-[var(--space-apple-sm)]">
            <Input
              placeholder="搜索案例标题、简介..."
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              className="max-w-md"
              prefix={<Search size={15} className="text-[var(--text-muted)]" />}
              suffix={
                searchKeyword ? (
                  <button type="button" onClick={() => setSearchKeyword('')} className="text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors">
                    <X size={14} />
                  </button>
                ) : null
              }
            />
          </div>

          <div className="flex items-center gap-[var(--space-apple-sm)] flex-wrap">
            <Select
              value={params.category || ''}
              onChange={(v) =>
                setParams(prev => ({ ...prev, category: v || undefined, page: 1 }))
              }
              className="min-w-[140px]"
            >
              <option value="">全部分类</option>
              {(categories ?? []).map((c) => (
                <option key={c.category} value={c.category}>{c.category}</option>
              ))}
            </Select>

            <Select
              value={params.sort_by || 'created_at'}
              onChange={(v) =>
                setParams(prev => ({ ...prev, sort_by: v, page: 1 }))
              }
              className="min-w-[120px]"
            >
              <option value="created_at">最新创建</option>
              <option value="views">最多浏览</option>
              <option value="likes">最多点赞</option>
              <option value="bookmarks">最多收藏</option>
              <option value="title">按名称</option>
            </Select>

            <Select
              value={params.sort_dir || 'desc'}
              onChange={(v) =>
                setParams(prev => ({ ...prev, sort_dir: (v || 'desc') as 'asc' | 'desc', page: 1 }))
              }
              className="min-w-[100px]"
            >
              <option value="desc">降序</option>
              <option value="asc">升序</option>
            </Select>

            <label className="flex items-center gap-2 text-sm text-[var(--text-secondary)] cursor-pointer ml-auto">
              <input
                type="checkbox"
                checked={params.featured_only || false}
                onChange={(e) => setParams(prev => ({ ...prev, featured_only: e.target.checked, page: 1 }))}
                className="rounded border-neutral-default/50 dark:border-neutral-default/60 accent-[var(--color-primary)] w-4 h-4"
              />
              <Star size={13} className="text-[var(--color-warning-text)] shrink-0" />仅推荐
            </label>
          </div>
        </CardContent>
      </Card>

      {/* ── 案例列表 ── */}
      {isLoading ? (
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="rounded-[var(--radius-Apple-md)] overflow-hidden border border-neutral-default/50 dark:border-neutral-default/80 bg-[var(--bg-secondary)]">
              <div className="h-44 bg-[var(--bg-canvas)] dark:bg-[var(--bg-tertiary)] animate-pulse" />
              <div className="p-[var(--space-apple-md)] space-y-2">
                <Skeleton className="h-4 w-3/4 rounded-[var(--radius-pill)]" />
                <Skeleton className="h-3 w-full rounded-[var(--radius-pill)]" />
                <Skeleton className="h-3 w-1/2 rounded-[var(--radius-pill)]" />
                <div className="flex items-center gap-[var(--space-apple-sm)] pt-2">
                  <Skeleton className="h-3 w-8 rounded-[var(--radius-pill)]" />
                  <Skeleton className="h-3 w-8 rounded-[var(--radius-pill)]" />
                  <Skeleton className="h-3 w-8 rounded-[var(--radius-pill)]" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : isError ? (
        <Card className="rounded-[var(--radius-Apple-md)] border-[var(--color-danger-border)] bg-[var(--bg-secondary)]">
          <CardContent className="py-16 text-center">
            <AlertTriangle size={48} className="mx-auto mb-3 text-[var(--color-danger-text)]" />
            <h3 className="text-base font-semibold text-[var(--text-primary)] mb-1.5">案例列表加载失败</h3>
            <p className="text-sm text-[var(--text-muted)] mb-4">
              请检查网络连接后重试。这与案例库为空无关。
            </p>
            <Button variant="primary" onClick={() => refetch()}>
              重新加载
            </Button>
          </CardContent>
        </Card>
      ) : cases.length === 0 ? (
        hasActiveFilter ? (
          <Card className="rounded-[var(--radius-Apple-md)] border-neutral-default/50 dark:border-neutral-default/80 bg-[var(--bg-secondary)]">
            <CardContent className="py-16 text-center">
              <EmptyState
                icon={<Search size={48} className="text-neutral-default/40 dark:text-neutral-default/60" />}
                title="当前筛选下没有案例"
                description="换个分类、清空关键词，或取消「仅推荐」再试"
                action={
                  <Button variant="secondary" onClick={resetFilters}>
                    清除筛选
                  </Button>
                }
              />
            </CardContent>
          </Card>
        ) : (
          <Card className="rounded-[var(--radius-Apple-md)] border-neutral-default/50 dark:border-neutral-default/80 bg-[var(--bg-secondary)]">
            <CardContent className="py-16 text-center">
              <EmptyState
                icon={<FileText size={48} className="text-neutral-default/40 dark:text-neutral-default/60" />}
                title="暂无案例"
                description="分享你的配方设计经验，帮助用户获取灵感"
                action={
                  <Button variant="primary" icon={<Plus size={15} />} onClick={() => setShowCreate(true)}>
                    创建第一个案例
                  </Button>
                }
              />
            </CardContent>
          </Card>
        )
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-3 gap-4">
          {cases.map((c) => (
            <CaseCard
              key={c.id}
              item={c}
              onEdit={
                user?.id != null && c.created_by != null && String(c.created_by) === String(user.id)
                  ? setEditingCase
                  : undefined
              }
            />
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {cases.map((c) => {
            // 与详情页同一套作者判定：两边都 String() 归一后比较。
            // 虽然 User.id 声明为 number、created_by 后端也是 int，但 normalizeUser
            // 对 id 是原样透传不转型，运行期可能拿到字符串，故不依赖静态类型直接 ===。
            const isAuthor =
              user?.id != null && c.created_by != null && String(c.created_by) === String(user.id)
            return (
              <CaseListItem
                key={c.id}
                item={c}
                onEdit={isAuthor ? setEditingCase : undefined}
              />
            )
          })}
        </div>
      )}

      {/* ── 分页 ── */}
      <Pagination
        page={params.page ?? 1}
        total={total}
        pageSize={params.page_size ?? 20}
        onPageChange={(p) => setParams(prev => ({ ...prev, page: p }))}
      />

      {/* ── 创建案例弹窗 ── */}
      <CreateCaseModal open={showCreate} onClose={() => setShowCreate(false)} />

      {/* ── 编辑案例弹窗 ── */}
      <EditCaseModal
        item={editingCase}
        open={editingCase !== null}
        onClose={() => setEditingCase(null)}
      />
    </div>
  )
}

export default FormulaCasesPage
