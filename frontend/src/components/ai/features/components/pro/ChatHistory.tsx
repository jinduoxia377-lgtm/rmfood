/**
 * ChatHistory — 对话历史侧栏（升级版）
 *
 * ADR-029 纯展示组件：会话数据经 props 来自 ChatTab(useChatContext) → ChatStateProvider
 * → sessionCapability/chatStorageService（IndexedDB + 后端云同步，统一 client_session_id）。
 * 本组件只持「纯视图态」（搜索关键词、行内重命名、删除/Fork 模态、roving 焦点下标），
 * 不做任何持久化；搜索过滤复用 sessionCapability.searchSessions（纯函数）。
 *
 * 能力：新建 / 切换 / 重命名 / 删除(二次确认) / Fork(命名模态) / 置顶 / 搜索(命中高亮) / 日期分组
 * 三态：loading 骨架屏 / empty / error(重试)
 */
import React, { useState, useCallback, useRef, useEffect, useLayoutEffect, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import {
  MessageSquare, Plus, Trash2, Edit2, Check, X, GitBranch,
  Search, Pin, PinOff, MoreHorizontal, AlertTriangle, Tag, Download, LocateFixed,
} from 'lucide-react'
import i18n from '@/i18n'
import { logger } from '@/utils/safeLogger'
import { useToastStore } from '@/stores/toastStore'
import { MAX_TAGS_PER_SESSION } from '../../types/chatHistory.types'
import { Button } from '@/components/ui'
import {
  Dialog, DialogContent, DialogHeader, DialogFooter, DialogTitle, DialogDescription,
} from '@/components/ui'
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent,
  DropdownMenuItem, DropdownMenuSeparator,
} from '@/components/ui/shadcn/dropdown-menu'
import { sessionCapability } from '../../capabilities/session/SessionCapability'
import type { SessionSummaryDTO } from '../../capabilities/session/SessionCapability'

export interface HistorySession {
  id: string
  title: string
  messageCount: number
  lastMessage: string
  timestamp: number
  /** 用户标签（本期仅透出/存储，编辑 UI 砍掉防膨胀） */
  tags: string[]
  /** 置顶标记（旧数据可能缺失，消费侧需 ?? false 兜底） */
  pinned: boolean
}

interface ChatHistoryProps {
  sessions: HistorySession[]
  activeSessionId: string | null
  onNewChat: () => void
  onSelectSession: (id: string) => void
  onDeleteSession: (id: string) => void
  onRenameSession: (id: string, title: string) => void
  onForkSession?: (sessionId: string, title: string) => Promise<string>
  /** 置顶/取消置顶（可选，向后兼容；未传则菜单内不显示置顶项） */
  onPinSession?: (id: string) => void
  /** 编辑会话标签（整体设置；未传则菜单内不显示编辑标签项） */
  onSetTags?: (id: string, tags: string[]) => Promise<void>
  /** 导出会话（Markdown/JSON）；未传则菜单内不显示导出项 */
  onExportSession?: (id: string, format?: 'markdown' | 'json') => Promise<void>
  isVisible: boolean
  onToggle: () => void
  /** 加载中 → 骨架屏 */
  isLoading?: boolean
  /** 加载失败 → 错误态 */
  error?: unknown
  /** 错误重试 */
  onRetry?: () => void
}

// ===== 时间 / 分组工具（模块私有）=====

/** 相对时间 + 本地化绝对日期（跟随 i18n.language，修复硬编码 zh-CN） */
function formatTime(ts: number): string {
  const diff = Date.now() - ts
  if (diff < 60000) return i18n.t('ai.chat.history.justNow')
  if (diff < 3600000) return i18n.t('ai.chat.history.minutesAgo', { count: Math.floor(diff / 60000) })
  if (diff < 86400000) return i18n.t('ai.chat.history.hoursAgo', { count: Math.floor(diff / 3600000) })
  if (diff < 604800000) return i18n.t('ai.chat.history.daysAgo', { count: Math.floor(diff / 86400000) })
  const loc = i18n.language || 'zh-CN'
  const d = new Date(ts)
  const opts: Intl.DateTimeFormatOptions =
    d.getFullYear() === new Date().getFullYear()
      ? { month: 'short', day: 'numeric' }
      : { year: 'numeric', month: 'short', day: 'numeric' }
  return new Intl.DateTimeFormat(loc, opts).format(d)
}

/** 本地时区「自然日」起点（非 24h 差值） */
function startOfDay(ts: number): number {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** 距今天的天数（自然日，0=今天） */
function dayDiff(ts: number): number {
  return Math.round((startOfDay(Date.now()) - startOfDay(ts)) / 86400000)
}

type GroupKey = 'pinned' | 'today' | 'yesterday' | 'thisWeek' | 'older' | 'search'

const GROUP_LABEL_KEY: Record<Exclude<GroupKey, 'search'>, string> = {
  pinned: 'ai.chat.history.group.pinned',
  today: 'ai.chat.history.group.today',
  yesterday: 'ai.chat.history.group.yesterday',
  thisWeek: 'ai.chat.history.group.thisWeek',
  older: 'ai.chat.history.group.older',
}

/** 按自然日把「非置顶」会话分到 今天/昨天/本周/更早，各组内 updatedAt 降序 */
function bucketByDate(sessions: HistorySession[]): Array<{ key: GroupKey; items: HistorySession[] }> {
  const buckets: Record<'today' | 'yesterday' | 'thisWeek' | 'older', HistorySession[]> = {
    today: [], yesterday: [], thisWeek: [], older: [],
  }
  for (const s of sessions) {
    const d = dayDiff(s.timestamp)
    if (d <= 0) buckets.today.push(s)
    else if (d === 1) buckets.yesterday.push(s)
    else if (d <= 6) buckets.thisWeek.push(s)
    else buckets.older.push(s)
  }
  return (['today', 'yesterday', 'thisWeek', 'older'] as const)
    .map(key => ({ key: key as GroupKey, items: buckets[key].sort((a, b) => b.timestamp - a.timestamp) }))
    .filter(g => g.items.length > 0)
}

/** 复用 sessionCapability.searchSessions（纯函数）过滤；HistorySession ↔ DTO 适配 */
function filterSessions(sessions: HistorySession[], query: string): HistorySession[] {
  const dtos: SessionSummaryDTO[] = sessions.map(s => ({
    id: s.id,
    title: s.title || '',
    messageCount: s.messageCount,
    updatedAt: s.timestamp,
    tags: s.tags ?? [],
    pinned: s.pinned ?? false,
    lastMessage: s.lastMessage ?? '',
  }))
  const result = sessionCapability.searchSessions(dtos, query)
  const byId = new Map(sessions.map(s => [s.id, s]))
  return result.map(d => byId.get(d.id)).filter((s): s is HistorySession => !!s)
}

/** 搜索命中高亮：<mark> 包裹文本中的关键词（标题 + lastMessage 预览复用；标签命中不高亮） */
function HighlightText({ text, query }: { text: string; query: string }) {
  const q = query.trim()
  if (!q) return <>{text}</>
  const lowerText = text.toLowerCase()
  const lowerQ = q.toLowerCase()
  const parts: React.ReactNode[] = []
  let idx = 0
  let found = lowerText.indexOf(lowerQ)
  let k = 0
  while (found !== -1) {
    if (found > idx) parts.push(text.slice(idx, found))
    parts.push(
      <mark key={k++} className="bg-primary-container text-primary-main rounded-sm">
        {text.slice(found, found + q.length)}
      </mark>,
    )
    idx = found + q.length
    found = lowerText.indexOf(lowerQ, idx)
  }
  if (idx < text.length) parts.push(text.slice(idx))
  return <>{parts}</>
}

/** 单个标签最大字符数（标签宜短） */
const TAG_MAX_LEN = 12
/** 行内最多直接可见的标签数，超出折叠为 +N */
const TAG_ROW_VISIBLE = 2
/** 对话场景常用标签（快选，取前 8 展示） */
const COMMON_TAGS = ['助眠', '降尿酸', '健脾', '祛湿', '补气', '清热', '体质调理', '配方对比', '方解', '食疗方']

export default function ChatHistory({
  sessions, activeSessionId, onNewChat, onSelectSession,
  onDeleteSession, onRenameSession, onForkSession, onPinSession, onSetTags, onExportSession,
  isVisible, onToggle: _onToggle, isLoading, error, onRetry,
}: ChatHistoryProps) {
  const { t } = useTranslation()

  // —— 纯视图态 ——
  const [query, setQuery] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<HistorySession | null>(null)
  const [forkTarget, setForkTarget] = useState<HistorySession | null>(null)
  const [forkTitle, setForkTitle] = useState('')
  const [forking, setForking] = useState(false)
  // 标签编辑器（真模态，仿 fork/delete 模式）
  const [tagsTarget, setTagsTarget] = useState<HistorySession | null>(null)
  const [tagsDraft, setTagsDraft] = useState<string[]>([])
  const [tagInput, setTagInput] = useState('')
  const [savingTags, setSavingTags] = useState(false)
  const [focusedIndex, setFocusedIndex] = useState(0)
  const returnFocusIdRef = useRef<string | null>(null)
  // P1 修复：相对时间「刚刚/X 分钟前」此前冻结（formatTime 依赖 Date.now() 但无重渲染触发）。
  // 加 60s tick，令相对时间标签随时间推进刷新（仅在侧栏挂载时有极低频定时器）。
  const [nowTick, setNowTick] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 60_000)
    return () => clearInterval(id)
  }, [])

  const searchRef = useRef<HTMLInputElement>(null)
  const deleteCancelRef = useRef<HTMLButtonElement>(null)
  const forkInputRef = useRef<HTMLInputElement>(null)
  const tagInputRef = useRef<HTMLInputElement>(null)
  const rowRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  // P2 修复：搜索态点「跳到当前会话」时若当前会话被滤掉，先清搜索、重渲染后再定位（标记位）。
  const jumpAfterClearRef = useRef(false)

  const searching = query.trim().length > 0

  // —— 派生：过滤 + 分组 + 扁平顺序（供 roving tabindex）——
  const { groups, orderedSessions, indexMap } = useMemo(() => {
    const filtered = filterSessions(sessions, query)
    let gs: Array<{ key: GroupKey; items: HistorySession[] }>
    if (searching) {
      gs = filtered.length > 0 ? [{ key: 'search', items: filtered }] : []
    } else {
      const pinnedItems = filtered.filter(s => s.pinned ?? false).sort((a, b) => b.timestamp - a.timestamp)
      const rest = filtered.filter(s => !(s.pinned ?? false))
      gs = [
        ...(pinnedItems.length > 0 ? [{ key: 'pinned' as GroupKey, items: pinnedItems }] : []),
        ...bucketByDate(rest),
      ]
    }
    const ordered = gs.flatMap(g => g.items)
    const map = new Map(ordered.map((s, i) => [s.id, i]))
    return { groups: gs, orderedSessions: ordered, indexMap: map }
    // nowTick 仅作重渲染触发器：formatTime/相对时间依赖 Date.now()，需随时间刷新
  }, [sessions, query, searching, nowTick])

  // 搜索词变化 / 列表长度变化时收敛焦点下标
  useEffect(() => { setFocusedIndex(0) }, [query])
  useEffect(() => {
    setFocusedIndex(i => Math.min(i, Math.max(0, orderedSessions.length - 1)))
  }, [orderedSessions.length])

  const refocusRow = useCallback((id: string | null | undefined) => {
    if (id) rowRefs.current.get(id)?.focus()
  }, [])

  // P1 修复（WCAG 2.4.3）：删除后 refocusRow(id) 会聚焦已卸载行 → 焦点掉 <body>。
  // 改为记住被删行的扁平下标，列表重渲染后聚焦「存活的邻居」（优先下一个，否则上一个）。
  const focusIndexAfterRenderRef = useRef<number | null>(null)
  useLayoutEffect(() => {
    const idx = focusIndexAfterRenderRef.current
    if (idx === null) return
    focusIndexAfterRenderRef.current = null
    if (orderedSessions.length === 0) return
    const target = orderedSessions[Math.min(idx, orderedSessions.length - 1)]
    if (target) rowRefs.current.get(target.id)?.focus()
  }, [orderedSessions])

  // —— 重命名（行内）——
  const startRename = useCallback((id: string, currentTitle: string) => {
    setEditingId(id)
    setEditTitle(currentTitle)
  }, [])

  const confirmRename = useCallback((id: string) => {
    if (editTitle.trim()) onRenameSession(id, editTitle.trim())
    setEditingId(null)
  }, [editTitle, onRenameSession])

  const cancelRename = useCallback(() => {
    const id = editingId
    setEditingId(null)
    refocusRow(id)
  }, [editingId, refocusRow])

  // —— 删除（模态确认）——
  const openDelete = useCallback((s: HistorySession) => {
    returnFocusIdRef.current = s.id
    setDeleteTarget(s)
  }, [])

  const closeDelete = useCallback(() => {
    setDeleteTarget(null)
    refocusRow(returnFocusIdRef.current)
  }, [refocusRow])

  const confirmDelete = useCallback(() => {
    const id = deleteTarget?.id
    // 记住被删行当前的扁平下标，重渲染后聚焦存活邻居（替代聚焦已卸载节点）
    if (id) focusIndexAfterRenderRef.current = indexMap.get(id) ?? 0
    setDeleteTarget(null)
    if (id) onDeleteSession(id)
  }, [deleteTarget, onDeleteSession, indexMap])

  // —— Fork（模态命名）——
  const openFork = useCallback((s: HistorySession) => {
    returnFocusIdRef.current = s.id
    setForkTarget(s)
    setForkTitle(t('ai.chat.history.forkTitle', { title: s.title || t('ai.chat.history.newConversation') }))
  }, [t])

  const closeFork = useCallback(() => {
    setForkTarget(null)
    setForkTitle('')
    setForking(false)
    refocusRow(returnFocusIdRef.current)
  }, [refocusRow])

  const handleForkConfirm = useCallback(async () => {
    if (!forkTarget || !forkTitle.trim() || !onForkSession) return
    setForking(true)
    try {
      const newId = await onForkSession(forkTarget.id, forkTitle.trim())
      if (newId) onSelectSession(newId)
      setForkTarget(null)
      setForkTitle('')
    } catch (e) {
      logger.warn('[ChatHistory] Fork failed:', e)
    } finally {
      setForking(false)
    }
  }, [forkTarget, forkTitle, onForkSession, onSelectSession])

  // —— 标签编辑（读写分离：编辑走 ⋯ 菜单 → Dialog，行 chip 只读）——
  const openTags = useCallback((s: HistorySession) => {
    returnFocusIdRef.current = s.id
    setTagsTarget(s)
    setTagsDraft(Array.isArray(s.tags) ? [...s.tags] : [])
    setTagInput('')
  }, [])

  const closeTags = useCallback(() => {
    setTagsTarget(null)
    setTagsDraft([])
    setTagInput('')
    refocusRow(returnFocusIdRef.current)
  }, [refocusRow])

  const addTagDraft = useCallback((raw: string) => {
    const trimmed = raw.trim()
    if (!trimmed) return
    // P2 修复：超长不再静默截断——截断后用轻量 toast 提示（输入框 maxLength=12 已挡常规输入，
    // 此处兜住粘贴/快选等旁路，避免超长标签悄悄变成截断值）。
    let name = trimmed
    if (trimmed.length > TAG_MAX_LEN) {
      name = trimmed.slice(0, TAG_MAX_LEN)
      useToastStore.getState().addToast({
        type: 'warning',
        message: i18n.t('ai.chat.history.tags.tooLong', { max: TAG_MAX_LEN }),
      })
    }
    setTagsDraft(prev => {
      if (prev.length >= MAX_TAGS_PER_SESSION) return prev
      // P2 修复：归一化去重（trim + 大小写不敏感），避免「助眠」/「助眠 」/「ABC」/「abc」变体共存
      const norm = (s: string) => s.trim().toLowerCase()
      if (prev.some(x => norm(x) === norm(name))) return prev
      return [...prev, name]
    })
    setTagInput('')
  }, [])

  const removeTagDraft = useCallback((idx: number) => {
    setTagsDraft(prev => prev.filter((_, i) => i !== idx))
  }, [])

  const handleTagsConfirm = useCallback(async () => {
    if (!tagsTarget || !onSetTags) return
    setSavingTags(true)
    try {
      await onSetTags(tagsTarget.id, tagsDraft)
      setTagsTarget(null)
      setTagsDraft([])
      setTagInput('')
    } catch (e) {
      // 存储层超限等兜底（UI 已前置拦截达上限禁用）
      logger.warn('[ChatHistory] 设置标签失败:', e)
    } finally {
      setSavingTags(false)
    }
  }, [tagsTarget, tagsDraft, onSetTags])

  // —— 键盘导航（列表容器）——
  const moveFocus = useCallback((targetIndex: number) => {
    const clamped = Math.max(0, Math.min(targetIndex, orderedSessions.length - 1))
    setFocusedIndex(clamped)
    const id = orderedSessions[clamped]?.id
    if (id) rowRefs.current.get(id)?.focus()
  }, [orderedSessions])

  // 「跳到当前会话」：滚动定位 + 键盘聚焦活跃会话行（长列表下缓解找不到当前会话的摩擦）
  const jumpToCurrent = useCallback(() => {
    if (!activeSessionId) return
    const row = rowRefs.current.get(activeSessionId)
    if (!row) {
      // P2 修复：搜索过滤把当前会话滤掉时，此前静默 return → 按钮点了没反应。
      // 改为清空搜索（当前会话回到列表），等重渲染后再定位/聚焦，保证按钮总有效。
      if (searching) {
        jumpAfterClearRef.current = true
        setQuery('')
      }
      return
    }
    row.scrollIntoView({ block: 'center', behavior: 'smooth' })
    const idx = indexMap.get(activeSessionId)
    if (typeof idx === 'number') setFocusedIndex(idx)
    // 等滚动定位后再聚焦，避免 focus 把行拽到别处
    window.setTimeout(() => rowRefs.current.get(activeSessionId)?.focus(), 120)
  }, [activeSessionId, indexMap, searching])

  // P2 修复：搜索态点「跳到当前会话」→ 清空搜索后，等当前会话行渲染回来再定位/聚焦。
  useLayoutEffect(() => {
    if (!jumpAfterClearRef.current) return
    jumpAfterClearRef.current = false
    if (!activeSessionId) return
    const row = rowRefs.current.get(activeSessionId)
    if (!row) return
    row.scrollIntoView({ block: 'center', behavior: 'smooth' })
    const idx = indexMap.get(activeSessionId)
    if (typeof idx === 'number') setFocusedIndex(idx)
    window.setTimeout(() => rowRefs.current.get(activeSessionId)?.focus(), 120)
  }, [orderedSessions, activeSessionId, indexMap])

  const handleListKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); moveFocus(focusedIndex + 1) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); moveFocus(focusedIndex - 1) }
    else if (e.key === 'Home') { e.preventDefault(); moveFocus(0) }
    else if (e.key === 'End') { e.preventDefault(); moveFocus(orderedSessions.length - 1) }
    else if (e.key === '/' && document.activeElement !== searchRef.current) {
      e.preventDefault()
      searchRef.current?.focus()
    }
  }, [focusedIndex, moveFocus, orderedSessions.length])

  if (!isVisible) return null

  const displayTitle = (s: HistorySession) => s.title || t('ai.chat.history.newConversation')

  // —— 共用 className（统一 dark:-neutral-* 对，禁 bg-white/bg-gray/hex）——
  const headerIconBtn =
    'inline-flex h-11 w-11 items-center justify-center rounded-md text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700 hover:text-neutral-600 dark:hover:text-neutral-300 focus-visible:ring-2 focus-visible:ring-ring transition-colors'
  const moreBtnBase =
    'inline-flex h-11 w-11 items-center justify-center rounded text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700 hover:text-neutral-600 dark:hover:text-neutral-300 focus-visible:ring-2 focus-visible:ring-ring transition-opacity'
  const menuItem =
    'h-11 gap-2 text-sm text-neutral-700 dark:text-neutral-300'
  const placeholderState = 'flex flex-col items-center justify-center px-6 py-12 text-center'

  return (
    <>
      {/* P1 修复（响应式）：移动端为全屏抽屉 + 遮罩（点遮罩关闭），sm+ 恢复内嵌列。
          治「w-60 无断点、移动端历史挤压主区/不可达」。遮罩仅 <sm 显示。
          a11y：遮罩用 <button>（可键盘可达/有 aria-label），而非 aria-hidden 的可点 div（自身即违规）。 */}
      <button
        type="button"
        className="fixed inset-0 z-[500] cursor-default bg-black/40 sm:hidden"
        onClick={_onToggle}
        aria-label={t('ai.chat.topbar.cancel')}
        tabIndex={-1}
      />
      <div className="fixed inset-y-0 left-0 z-[501] w-full max-w-[320px] border-r border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 flex flex-col flex-shrink-0 overflow-y-auto sm:static sm:z-auto sm:w-60 sm:max-w-none sm:bg-neutral-50/80 sm:dark:bg-neutral-900/80 sm:overflow-y-visible">
      {/* 头部：标题 + 新建 + 常驻搜索 */}
      <div className="p-3 pb-2 border-b border-neutral-200 dark:border-neutral-700">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
            {t('ai.chat.history.title')}
          </h3>
          <div className="flex items-center gap-1">
            {activeSessionId && (
              <button
                type="button"
                onClick={jumpToCurrent}
                aria-label={t('ai.chat.history.jumpToCurrent')}
                title={t('ai.chat.history.jumpToCurrent')}
                className={headerIconBtn}
              >
                <LocateFixed className="w-4 h-4" />
              </button>
            )}
            <button onClick={onNewChat} aria-label={t('ai.chat.history.newChat')} className={headerIconBtn}>
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400 dark:text-neutral-400 pointer-events-none" />
          <input
            ref={searchRef}
            type="text"
            role="searchbox"
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => { if (e.key === 'Escape') setQuery('') }}
            placeholder={t('ai.chat.history.searchPlaceholder')}
            aria-label={t('ai.chat.history.searchPlaceholder')}
            className="w-full h-11 rounded-md bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 pl-8 pr-8 text-sm text-neutral-700 dark:text-neutral-300 placeholder:text-neutral-400 outline-none focus:ring-2 focus:ring-primary-400"
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              aria-label={t('ai.chat.topbar.cancel')}
              className="absolute right-0 top-1/2 -translate-y-1/2 inline-flex h-11 w-11 items-center justify-center rounded text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* 列表滚动区（三态 + 列表） */}
      <div
        role="list"
        aria-label={t('ai.chat.history.listLabel')}
        aria-busy={isLoading || undefined}
        onKeyDown={handleListKeyDown}
        className="flex-1 overflow-y-auto p-2 space-y-0.5"
      >
        {error ? (
          /* Error 态 */
          <div className={placeholderState} role="alert">
            <AlertTriangle className="w-10 h-10 text-error-500 mx-auto mb-3" aria-hidden="true" />
            <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ai.chat.history.error.title')}</p>
            {onRetry && (
              <Button variant="outline" size="sm" onClick={onRetry} className="mt-3">
                {t('ai.chat.history.error.retry')}
              </Button>
            )}
          </div>
        ) : isLoading ? (
          /* Loading 骨架屏 */
          <div>
            <span className="sr-only">{t('ai.chat.history.loading')}</span>
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="w-full rounded-lg p-2 animate-pulse mb-1">
                <div className="h-3 w-3/4 rounded bg-neutral-200 dark:bg-neutral-700" />
                <div className="h-2.5 w-1/2 rounded bg-neutral-200 dark:bg-neutral-700 mt-2" />
              </div>
            ))}
          </div>
        ) : orderedSessions.length === 0 ? (
          /* Empty 态（无会话 / 搜索无结果） */
          <div className={placeholderState}>
            <MessageSquare className="w-10 h-10 text-neutral-300 dark:text-neutral-400 mx-auto mb-3" aria-hidden="true" />
            {searching ? (
              <p className="text-xs text-neutral-400 dark:text-neutral-400">{t('ai.chat.history.searchNoResults')}</p>
            ) : (
              <>
                <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ai.chat.history.empty.title')}</p>
                <p className="text-xs text-neutral-400 dark:text-neutral-400 mt-1">{t('ai.chat.history.empty.desc')}</p>
                <Button variant="primary" size="sm" onClick={onNewChat} className="mt-4">
                  {t('ai.chat.history.newChat')}
                </Button>
              </>
            )}
          </div>
        ) : (
          /* 分组列表 */
          groups.map(group => (
            <div key={group.key} className="mb-1">
              <div className="px-2 pt-3 pb-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400 uppercase tracking-wide">
                {group.key === 'search'
                  ? t('ai.chat.history.searchResults', { count: group.items.length })
                  : t(GROUP_LABEL_KEY[group.key])}
              </div>
              {group.items.map(session => {
                const isActive = session.id === activeSessionId
                const isEditing = editingId === session.id
                const globalIndex = indexMap.get(session.id) ?? 0

                return (
                  <div
                    key={session.id}
                    role="listitem"
                    aria-current={isActive ? 'true' : undefined}
                    className={`group relative rounded-lg transition-colors duration-200 ${
                      isActive
                        ? 'bg-primary-50 dark:bg-primary-300/20 ring-1 ring-inset ring-primary-200 dark:ring-primary-800'
                        : 'hover:bg-neutral-100 dark:hover:bg-neutral-800/50'
                    }`}
                  >
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-0.5 rounded-full bg-primary-500"
                      />
                    )}

                    {isEditing ? (
                      /* 行内重命名 */
                      <div className="p-2 flex items-center gap-1">
                        <input
                          value={editTitle}
                          onChange={e => setEditTitle(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') confirmRename(session.id)
                            if (e.key === 'Escape') cancelRename()
                          }}
                          // P2-D6：上限对齐后端（255），不再用 50 静默截断用户输入
                          maxLength={255}
                          className="flex-1 text-xs bg-background border border-neutral-200 dark:border-neutral-700 rounded px-1.5 py-1 outline-none focus:ring-2 focus:ring-primary-400"
                          autoFocus
                          aria-label={t('ai.chat.history.renameLabel')}
                        />
                        <button
                          onClick={() => confirmRename(session.id)}
                          aria-label={t('ai.chat.history.confirmRename')}
                          className="inline-flex h-11 w-11 items-center justify-center rounded text-success-500 hover:text-success-600 focus-visible:ring-2 focus-visible:ring-ring"
                        ><Check className="w-3.5 h-3.5" /></button>
                        <button
                          onClick={cancelRename}
                          aria-label={t('ai.chat.history.cancelRename')}
                          className="inline-flex h-11 w-11 items-center justify-center rounded text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700 focus-visible:ring-2 focus-visible:ring-ring"
                        ><X className="w-3.5 h-3.5" /></button>
                      </div>
                    ) : (
                      /* 会话行（选择） */
                      <button
                        ref={el => { if (el) rowRefs.current.set(session.id, el); else rowRefs.current.delete(session.id) }}
                        data-session-id={session.id}
                        tabIndex={globalIndex === focusedIndex ? 0 : -1}
                        onClick={() => onSelectSession(session.id)}
                        onFocus={() => setFocusedIndex(globalIndex)}
                        onKeyDown={e => {
                          if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); openDelete(session) }
                        }}
                        // 摘要行溢出截断修复：button 作为 flex 子项默认 min-width:auto，其 min-content
                        // 宽度被末条摘要 whitespace-nowrap 文本撑开（拒绝收缩到内容宽度以下），导致
                        // min-w-0 flex-1 容器拿不到可用宽度、truncate 算不出省略号、整行横向撑出边界。
                        // 补 min-w-0 允许 button 收缩到父级宽度，配合内容容器 min-w-0 让 truncate 生效；
                        // overflow-hidden 兜底防止 button 的默认 UA padding-box 溢出可见。
                        className="w-full min-w-0 overflow-hidden text-left p-2 pr-12"
                      >
                        <div className="flex items-start gap-2">
                          {session.pinned && (
                            <Pin className="w-3 h-3 mt-[3px] flex-shrink-0 text-primary-500" aria-hidden="true" />
                          )}
                          <div className="min-w-0 flex-1">
                            {/* 信息层级（视觉修复「标题位置显示的是提示内容」）：
                                主档 title 独占第一行——更大字号(15px)+更重字重(semibold)+最强对比
                                text-foreground(--text-primary 亮slate-900/暗slate-100)，让 3-5 字短标题
                                一眼即被识别为「标题」；末条摘要降级为辅助预览档(text-xs + --text-muted，
                                明显比标题小一档、淡一档)，元数据再退一档(text-[11px])，形成
                                标题 > 摘要 > 元数据 的清晰三级层次，杜绝长摘要压过短标题。 */}
                            <p
                              className="text-[15px] font-semibold leading-tight text-foreground truncate"
                              // P2-D7：搜索态 CSS truncate 可能截掉关键词高亮，title 提示全文（低风险兜底）
                              title={displayTitle(session)}
                            >
                              {searching
                                ? <HighlightText text={displayTitle(session)} query={query} />
                                : displayTitle(session)}
                            </p>
                            {/* 末条消息摘要预览（有内容才显示，单行截断）；搜索态同样高亮关键词，
                                否则关键词只命中预览时行内无高亮，用户不知为何匹配（P2 修复）。
                                UX 修复：此处不再加 title={lastMessage}——原生 tooltip 会弹出「用户
                                提问原文全文」（可达 50+ 字），像另一段提示词盖住/混淆会话名称。末条
                                摘要仅是辅助预览，单行 truncate 悬停不弹全文也完全可用，且 title 非
                                可靠 a11y 机制（非交互元素），移除后 a11y 无损。 */}
                            {session.lastMessage && (
                              <p
                                className="text-xs leading-snug text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] truncate mt-1"
                              >
                                {searching
                                  ? <HighlightText text={session.lastMessage} query={query} />
                                  : session.lastMessage}
                              </p>
                            )}
                            <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                              <span className="text-[11px] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{formatTime(session.timestamp)}</span>
                              <span className="text-[11px] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">·</span>
                              <span className="text-[11px] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                                {t('ai.chat.history.messagesCount', { count: session.messageCount })}
                              </span>
                              {/* 只读标签 chip：在整块选中 button 内作纯文本 span，绝不嵌套可点交互元素 */}
                              {(session.tags?.length ?? 0) > 0 && (
                                <span className="flex items-center gap-1 ml-0.5">
                                  {session.tags.slice(0, TAG_ROW_VISIBLE).map((tag, idx) => (
                                    <span
                                      key={`${tag}-${idx}`}
                                      className="inline-flex items-center rounded-full px-1.5 py-0.5 text-[11px] font-medium bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 truncate max-w-[72px]"
                                      title={tag}
                                    >
                                      {tag}
                                    </span>
                                  ))}
                                  {session.tags.length > TAG_ROW_VISIBLE && (
                                    <span className="text-[11px] text-neutral-400 dark:text-neutral-400">
                                      +{session.tags.length - TAG_ROW_VISIBLE}
                                    </span>
                                  )}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </button>
                    )}

                    {/* 单一「⋯」溢出菜单（Rename/Fork/Pin/Delete） */}
                    {!isEditing && (
                      <div
                        className="absolute right-0.5 top-1/2 -translate-y-1/2 opacity-100"
                      >
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              aria-label={t('ai.chat.history.more')}
                              className={moreBtnBase}
                            >
                              <MoreHorizontal className="w-4 h-4" />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent
                            align="end"
                            sideOffset={4}
                            className="z-[1001] min-w-[160px] rounded-lg border border-neutral-200 dark:border-neutral-700 bg-card p-1 shadow-lg"
                          >
                            <DropdownMenuItem
                              className={menuItem}
                              onSelect={() => startRename(session.id, session.title)}
                            >
                              <Edit2 className="w-4 h-4" aria-hidden="true" />
                              {t('ai.chat.history.rename')}
                            </DropdownMenuItem>
                            {onForkSession && (
                              <DropdownMenuItem className={menuItem} onSelect={() => openFork(session)}>
                                <GitBranch className="w-4 h-4" aria-hidden="true" />
                                {t('ai.chat.history.fork')}
                              </DropdownMenuItem>
                            )}
                            {onPinSession && (
                              <DropdownMenuItem
                                className={menuItem}
                                onSelect={() => onPinSession(session.id)}
                              >
                                {session.pinned
                                  ? <PinOff className="w-4 h-4" aria-hidden="true" />
                                  : <Pin className="w-4 h-4" aria-hidden="true" />}
                                {session.pinned
                                  ? t('ai.chat.history.unpin')
                                  : t('ai.chat.history.pin')}
                              </DropdownMenuItem>
                            )}
                            {onSetTags && (
                              <DropdownMenuItem className={menuItem} onSelect={() => openTags(session)}>
                                <Tag className="w-4 h-4" aria-hidden="true" />
                                {t('ai.chat.history.tags.edit')}
                              </DropdownMenuItem>
                            )}
                            {onExportSession && (
                              <DropdownMenuItem className={menuItem} onSelect={() => onExportSession(session.id, 'markdown')}>
                                <Download className="w-4 h-4" aria-hidden="true" />
                                {t('ai.chat.history.export.markdown')}
                              </DropdownMenuItem>
                            )}
                            {onExportSession && (
                              <DropdownMenuItem className={menuItem} onSelect={() => onExportSession(session.id, 'json')}>
                                <Download className="w-4 h-4" aria-hidden="true" />
                                {t('ai.chat.history.export.json')}
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuSeparator className="-mx-1 my-1 h-px bg-neutral-200 dark:bg-neutral-700" />
                            <DropdownMenuItem
                              className={`${menuItem} text-error-500 data-[highlighted]:text-error-500`}
                              onSelect={() => openDelete(session)}
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                              {t('ai.chat.history.delete')}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          ))
        )}
      </div>

      {/* 删除确认（真模态：Radix Dialog，portal 居中、焦点陷阱、Escape、return-focus） */}
      <Dialog open={!!deleteTarget} onOpenChange={o => { if (!o) closeDelete() }}>
        <DialogContent
          size="sm"
          onOpenAutoFocus={e => { e.preventDefault(); deleteCancelRef.current?.focus() }}
        >
          <DialogHeader>
            <DialogTitle>{t('ai.chat.history.deleteConfirm.title')}</DialogTitle>
            <DialogDescription>
              {t('ai.chat.history.deleteConfirm.desc', {
                title: deleteTarget ? displayTitle(deleteTarget) : '',
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button ref={deleteCancelRef} variant="ghost" onClick={closeDelete}>
              {t('ai.chat.topbar.cancel')}
            </Button>
            <Button variant="destructive" onClick={confirmDelete}>
              {t('ai.chat.history.deleteConfirm.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Fork 分支命名（真模态） */}
      <Dialog open={!!forkTarget} onOpenChange={o => { if (!o) closeFork() }}>
        <DialogContent size="sm" onOpenAutoFocus={e => { e.preventDefault(); forkInputRef.current?.focus() }}>
          <DialogHeader>
            <DialogTitle>{t('ai.chat.history.createForkTitle')}</DialogTitle>
            <DialogDescription>{t('ai.chat.history.forkDesc')}</DialogDescription>
          </DialogHeader>
          <div className="px-6 pb-4">
            <input
              ref={forkInputRef}
              type="text"
              value={forkTitle}
              onChange={e => setForkTitle(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleForkConfirm() }}
              // P2-D6：分支标题同为会话标题，上限对齐后端（255）
              maxLength={255}
              className="w-full h-11 px-3 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-background outline-none focus:ring-2 focus:ring-primary-500"
              placeholder={t('ai.chat.history.forkPlaceholder')}
              aria-label={t('ai.chat.history.forkPlaceholder')}
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={closeFork}>{t('ai.chat.topbar.cancel')}</Button>
            <Button
              variant="primary"
              onClick={handleForkConfirm}
              disabled={forking || !forkTitle.trim()}
              loading={forking}
            >
              {forking ? t('ai.chat.history.creating') : t('ai.chat.history.confirmCreate')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* 标签编辑器（真模态：Radix Dialog；读写分离——行 chip 只读，编辑在此） */}
      <Dialog open={!!tagsTarget} onOpenChange={o => { if (!o) closeTags() }}>
        <DialogContent
          size="sm"
          onOpenAutoFocus={e => { e.preventDefault(); tagInputRef.current?.focus() }}
        >
          <DialogHeader>
            <DialogTitle>{t('ai.chat.history.tags.edit')}</DialogTitle>
            <DialogDescription>
              {t('ai.chat.history.tags.desc', { title: tagsTarget ? displayTitle(tagsTarget) : '' })}
            </DialogDescription>
          </DialogHeader>
          <div className="px-6 pb-4 space-y-3">
            {/* 已应用标签 chips（可删） */}
            {tagsDraft.length > 0 && (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('ai.chat.history.tags.edit')}>
                {tagsDraft.map((tag, idx) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 rounded-full pl-2.5 pr-1 py-0.5 text-xs font-medium bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700"
                  >
                    {tag}
                    <button
                      type="button"
                      onClick={() => removeTagDraft(idx)}
                      aria-label={t('ai.chat.history.tags.remove', { tag })}
                      className="inline-flex items-center justify-center w-5 h-5 rounded-full text-neutral-400 hover:text-error-500 focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <X className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {/* 输入行：Enter 添加；达上限前置禁用 */}
            <div className="flex items-center gap-2">
              <input
                ref={tagInputRef}
                type="text"
                value={tagInput}
                onChange={e => setTagInput(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') { e.preventDefault(); addTagDraft(tagInput) }
                  else if (e.key === 'Backspace' && !tagInput && tagsDraft.length > 0) {
                    removeTagDraft(tagsDraft.length - 1)
                  }
                }}
                maxLength={TAG_MAX_LEN}
                disabled={tagsDraft.length >= MAX_TAGS_PER_SESSION}
                className="flex-1 h-11 px-3 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-background outline-none focus:ring-2 focus:ring-primary-500 disabled:opacity-50 disabled:cursor-not-allowed"
                placeholder={t('ai.chat.history.tags.addPlaceholder')}
                aria-label={t('ai.chat.history.tags.addPlaceholder')}
              />
              <Button
                size="sm"
                variant="ghost"
                onClick={() => addTagDraft(tagInput)}
                disabled={tagsDraft.length >= MAX_TAGS_PER_SESSION || !tagInput.trim()}
                className="h-11 px-3"
              >
                {t('ai.chat.history.tags.add')}
              </Button>
            </div>

            {/* 计数 + 超限提示（aria-live 播报） */}
            <p
              className={`text-xs ${tagsDraft.length >= MAX_TAGS_PER_SESSION ? 'text-error-500' : 'text-neutral-400 dark:text-neutral-400'}`}
              aria-live="polite"
            >
              {tagsDraft.length >= MAX_TAGS_PER_SESSION
                ? t('ai.chat.history.tags.limitReached', { max: MAX_TAGS_PER_SESSION })
                : t('ai.chat.history.tags.counter', { count: tagsDraft.length, max: MAX_TAGS_PER_SESSION })}
            </p>

            {/* 常用标签快选（达上限置灰） */}
            <div>
              <p className="text-xs text-neutral-400 dark:text-neutral-400 mb-1.5">{t('ai.chat.history.tags.common')}</p>
              <div className="flex flex-wrap gap-1.5">
                {COMMON_TAGS.slice(0, 8).map(name => {
                  const applied = tagsDraft.includes(name)
                  const full = tagsDraft.length >= MAX_TAGS_PER_SESSION
                  return (
                    <button
                      key={name}
                      type="button"
                      onClick={() => addTagDraft(name)}
                      disabled={applied || full}
                      aria-pressed={applied}
                      className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 disabled:cursor-not-allowed ${
                        applied
                          ? 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700'
                          : 'bg-primary-100 dark:bg-primary-300/30 text-primary-700 dark:text-primary-300 hover:bg-primary-200 dark:hover:bg-primary-900/60'
                      }`}
                    >
                      {name}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={closeTags}>{t('ai.chat.topbar.cancel')}</Button>
            <Button
              variant="primary"
              onClick={handleTagsConfirm}
              disabled={savingTags}
              loading={savingTags}
            >
              {t('ai.chat.history.tags.save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      </div>
    </>
  )
}