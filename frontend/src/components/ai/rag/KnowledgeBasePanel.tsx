/**
 * KnowledgeBasePanel - RAG 知识库管理面板
 *
 * 展示知识库中{t('ai.knowledge.docList')}、统计信息，支持上传、删除、{t('ai.knowledge.retrievalTest')}和质量指标。
 */

import React, { useState, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Database,
  FileText,
  Loader2,
  RefreshCw,
  Search,
  Eye,
  ChevronDown,
  ChevronUp,
  Network,
  BookOpen,
  CheckCircle,
  AlertCircle,
  X,
} from 'lucide-react';
import {
  listDocumentsWithSummary,
  deleteDocument,
  removeDocumentFromListResponse,
  getRAGStats,
  searchChunks,
  type RAGStats,
  type RAGDocumentsResponse,
  type RAGDocumentsSummary,
  type SearchChunkResult,
} from '@/api/rag';
import { useRAGContext } from '@/hooks/useRAGContext';
import { logger } from '@/utils/safeLogger';
import { DocumentUploader } from './DocumentUploader';
import { TerminologyLookup } from './TerminologyLookup';
import { DocumentListView } from './DocumentListView';
import { KnowledgeGraphPanel } from './KnowledgeGraphPanel';
import { getRelevanceLabel, getRankBadge } from './relevance';
import { getSourceDisplayName } from './sourceDisplay';
import { Card, Button } from '@/components/ui';
import { AncientBooksPanel } from './AncientBooksPanel';
import { clsx } from 'clsx';

// ═══════════════════════════════════════════
// 命名常量（替换魔法数字）
// ═══════════════════════════════════════════

/** 索引覆盖率目标知识块数 */
const TARGET_CHUNK_COUNT = 10000;
/** 质量指标面板刷新间隔（毫秒） */
const STATS_REFETCH_INTERVAL_MS = 30000;

interface KnowledgeBasePanelProps {
  isEmbedded?: boolean;
}

type TFunc = ReturnType<typeof useTranslation>['t'];

/**
 * P2-5: 把种子注入失败原因码映射为 i18n 文案（seedError 为 null 时回退未知错误）。
 * 原因码由 useRAGContext.toSeedErrorCode 产生（embedding_unavailable / network / server / unknown）。
 */
function seedErrorReasonText(code: string | null, t: TFunc): string {
  switch (code) {
    case 'embedding_unavailable': return t('ai.knowledge.seedErrorEmbedding');
    case 'network': return t('ai.knowledge.seedErrorNetwork');
    case 'server': return t('ai.knowledge.seedErrorServer');
    case 'unknown':
    default:
      return t('ai.knowledge.seedErrorUnknown');
  }
}

/* ─── 种子初始化卡片（P1-4 合并：吸收原 RAGKnowledgePanel 的种子注入能力，成为唯一知识库入口） ─── */
function SeedInitCard({ docCount }: { docCount: number }) {
  const { t } = useTranslation();
  const rag = useRAGContext();
  // 只记「是否失败」这个布尔量；具体原因在渲染期从 Context 读取。
  // 原实现直接在 async 回调里读 rag.seedError —— 那是调用前的闭包快照（恒为 null），
  // 导致 503 embedding_unavailable / network 全被降级成「未知错误」。
  const [failed, setFailed] = useState(false);

  const handleSeed = useCallback(async () => {
    setFailed(false);
    try {
      // 通过共享 useRAGContext.triggerSeed() 同步全局状态（唯一的 RAGContextProvider）
      const success = await rag.triggerSeed();
      if (!success) setFailed(true);
    } catch (e) {
      logger.error('[KnowledgeBasePanel] 种子注入失败:', e);
      setFailed(true);
    }
  }, [rag.triggerSeed]);

  // 渲染期求值：此时 Context 的 seedError 已经 commit，能拿到真实原因码
  const errorText = failed
    ? t('ai.knowledge.seedFailed', { reason: seedErrorReasonText(rag.seedError, t) })
    : null;

  const chunksText = t('ai.knowledge.statsSummary', {
    chunks: rag.totalChunks.toLocaleString(),
    docs: docCount,
  });

  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-3">
        {rag.isSeeded ? (
          <CheckCircle className="h-5 w-5 flex-shrink-0 text-[var(--color-success)]" aria-hidden="true" />
        ) : (
          <AlertCircle className="h-5 w-5 flex-shrink-0 text-[var(--color-warning)]" aria-hidden="true" />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            {rag.isSeeded ? t('ai.knowledge.ready') : t('ai.knowledge.notInitialized')}
          </p>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            {rag.isSeeded ? chunksText : t('ai.knowledge.seedHint')}
          </p>
        </div>
        <Button
          onClick={() => void handleSeed()}
          disabled={rag.isSeeding || rag.isSeeded}
          size="sm"
          className="flex items-center gap-1.5"
        >
          {rag.isSeeding ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              {t('ai.knowledge.initializing')}
            </>
          ) : rag.isSeeded ? (
            <>
              <CheckCircle className="h-3.5 w-3.5" aria-hidden="true" />
              {t('ai.knowledge.readyShort')}
            </>
          ) : (
            <>
              <Database className="h-3.5 w-3.5" aria-hidden="true" />
              {t('ai.knowledge.initialize')}
            </>
          )}
        </Button>
      </div>
      {/* 种子注入为单次请求，无法获得真实进度 —— 只用不确定态进度条，不再伪造百分比 */}
      {rag.isSeeding && (
        <div
          role="progressbar"
          aria-label={t('ai.knowledge.initializing')}
          className="h-1.5 overflow-hidden rounded-full bg-[var(--border-color)]"
        >
          <div className="h-full w-1/3 animate-pulse rounded-full bg-[var(--color-primary)]" />
        </div>
      )}
      {errorText && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg bg-[var(--color-error-bg)] p-3 text-xs text-[var(--text-primary)]"
        >
          <AlertCircle className="h-3.5 w-3.5 flex-shrink-0 text-[var(--color-error)]" aria-hidden="true" />
          <span className="flex-1">{errorText}</span>
          <button
            type="button"
            onClick={() => setFailed(false)}
            className="inline-flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:hover:bg-white/10"
            aria-label={t('ai.knowledge.close')}
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </Card>
  );
}

/* ─── 质量指标 ─── */
function QualityMetrics({ stats, docCount, lastUpdated }: { stats: RAGStats; docCount: number; lastUpdated?: string | null }) {
  const { t, i18n } = useTranslation();
  // P1-3/P1-4: 知识块总数/是否就绪从共享 Context 读取（唯一 RAGContextProvider），
  // 不再各显示各的；react-query 的 stats.total_chunks 仅作兜底（Context 未同步时）。
  const { totalChunks } = useRAGContext();
  const effectiveChunks = totalChunks > 0 ? totalChunks : (stats.total_chunks ?? 0);
  const coveragePercent = Math.min((effectiveChunks / TARGET_CHUNK_COUNT) * 100, 100);
  // 日期按当前语言格式化（此前写死 'zh-CN'，en/de 界面显示中文格式）
  // 后端 /rag/stats 未返回 last_updated 时回退到文档列表推导出的最近更新时间，
  // 避免已就绪知识库仍显示「从未索引」。
  const lastIndexedSource = stats.last_updated || lastUpdated;
  const lastIndexed = lastIndexedSource
    ? new Date(lastIndexedSource).toLocaleDateString(i18n.language || undefined)
    : t('ai.knowledge.neverIndexed');
  // 后端未返回维度时显示占位符 —— 不再用 768 编造一个看起来像真实值的数字
  const dimensionText = typeof stats.embedding_dim === 'number' ? String(stats.embedding_dim) : '—';

  return (
    <Card className="space-y-3 p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
        <Eye className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
        {t('ai.knowledge.qualityMetrics')}
      </h3>
      <div className="grid grid-cols-1 gap-3 text-center sm:grid-cols-3">
        <div>
          <div className="text-base font-semibold tabular-nums text-[var(--text-primary)]">
            {stats.total_docs ?? docCount}
          </div>
          <div className="text-xs text-[var(--text-muted)]">{t('ai.knowledge.docCount')}</div>
        </div>
        <div>
          <div className="text-base font-semibold tabular-nums text-[var(--text-primary)]">{effectiveChunks}</div>
          <div className="text-xs text-[var(--text-muted)]">{t('ai.knowledge.chunkCount')}</div>
        </div>
        <div>
          <div className="text-base font-semibold tabular-nums text-[var(--text-primary)]">{dimensionText}</div>
          <div className="text-xs text-[var(--text-muted)]">{t('ai.knowledge.dimensions')}</div>
        </div>
      </div>
      <div className="space-y-1">
        <div className="flex justify-between text-xs text-[var(--text-muted)]">
          <span>{t('ai.knowledge.indexCoverage')}</span>
          <span className="tabular-nums">{coveragePercent.toFixed(1)}%</span>
        </div>
        <div
          role="progressbar"
          aria-valuenow={Math.round(coveragePercent)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={t('ai.knowledge.indexCoverage')}
          className="h-1.5 overflow-hidden rounded-full bg-[var(--border-color)]"
        >
          <div className="h-full rounded-full bg-[var(--color-primary)] transition-[width]" style={{ width: `${coveragePercent}%` }} />
        </div>
        <div className="text-xs text-[var(--text-muted)]">{t('ai.knowledge.lastIndexed', { time: lastIndexed })}</div>
      </div>
    </Card>
  );
}

/* ─── {t('ai.knowledge.retrievalTest')} ─── */
function SearchTester() {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [isTesting, setIsTesting] = useState(false);
  const [results, setResults] = useState<SearchChunkResult[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  // 请求序号：并发/连按时只接受「最后一次」结果，避免旧响应覆盖新结果
  const requestSeq = useRef(0);

  const handleTest = useCallback(async () => {
    const trimmed = query.trim();
    // 入口短路：按钮虽已 disabled，但 Enter 键不经过 disabled，需在此再挡一次
    if (!trimmed || isTesting) return;
    const seq = ++requestSeq.current;
    setIsTesting(true);
    setSearchError(null);
    try {
      const data = await searchChunks(trimmed, 5);
      if (seq !== requestSeq.current) return;
      setResults(data);
      setExpanded(true);
    } catch (error) {
      if (seq !== requestSeq.current) return;
      // 此前网络/429/503 与「真的没有匹配」共用 results=[]，用户会误判知识库为空
      logger.error('[KnowledgeBasePanel] 检索失败:', error);
      setResults(null);
      setSearchError(t('ai.knowledge.searchFailed'));
    } finally {
      if (seq === requestSeq.current) setIsTesting(false);
    }
  }, [query, isTesting, t]);

  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
          <Search className="h-4 w-4 text-[var(--color-secondary)]" aria-hidden="true" />
          {t('ai.knowledge.retrievalTest')}
        </h3>
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
          className="inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-xs text-[var(--text-muted)] hover:text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
        >
          {expanded ? t('ai.knowledge.collapseDetails') : t('ai.knowledge.expand')}
          {expanded ? <ChevronUp className="h-3 w-3" aria-hidden="true" /> : <ChevronDown className="h-3 w-3" aria-hidden="true" />}
        </button>
      </div>

      <div className="flex gap-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void handleTest();
            }
          }}
          aria-label={t('ai.knowledge.testPlaceholder')}
          placeholder={t('ai.knowledge.testPlaceholder')}
          className="min-w-0 flex-1 rounded-lg border border-[var(--border-color)] bg-card px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
        />
        <Button onClick={() => void handleTest()} disabled={isTesting || !query.trim()} className="px-4">
          {isTesting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : t('ai.knowledge.test')}
        </Button>
      </div>

      {searchError && (
        <div role="alert" className="flex items-center gap-2 rounded-lg bg-[var(--color-error-bg)] p-3 text-sm text-[var(--text-primary)]">
          <AlertCircle className="h-4 w-4 flex-shrink-0 text-[var(--color-error)]" aria-hidden="true" />
          <p className="flex-1">{searchError}</p>
          <button
            type="button"
            onClick={() => void handleTest()}
            disabled={isTesting}
            className="min-h-8 flex-shrink-0 rounded-md px-2 text-xs font-semibold text-[var(--text-primary)] underline underline-offset-2 disabled:opacity-50"
          >
            {t('ai.knowledge.retry')}
          </button>
        </div>
      )}

      {expanded && results !== null && (
        <div className="space-y-2" aria-live="polite">
          {results.length === 0 ? (
            <div className="py-4 text-center text-sm text-[var(--text-muted)]">{t('ai.knowledge.noMatch')}</div>
          ) : (
            results.map((r, i) => (
              <div key={`${r.doc_filename}-${i}`} className="space-y-1 rounded-lg bg-neutral-50 p-3 dark:bg-neutral-800/50">
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs">
                  {/* P1-9：similarity 实为 RRF 融合分，不再渲染为百分比；改为排序徽标 + 相对强弱 */}
                  <span className="flex items-center gap-1.5 font-semibold text-primary-700 dark:text-primary-600">
                    <span className="rounded bg-[var(--color-primary-container)] px-1 py-0.5 text-xs font-semibold leading-none text-[var(--text-primary)]">
                      {getRankBadge(i)}
                    </span>
                    {getRelevanceLabel(i, t)}
                  </span>
                  <span className="text-[var(--text-muted)]">{getSourceDisplayName(r.doc_filename, r.display_name)}</span>
                </div>
                <p className="line-clamp-2 text-sm text-[var(--text-secondary)]">{r.content}</p>
              </div>
            ))
          )}
        </div>
      )}
    </Card>
  );
}

export function KnowledgeBasePanel({ isEmbedded = false }: KnowledgeBasePanelProps) {
  const { t } = useTranslation()
  // P1-3/P1-4: 接入共享 useRAGContext —— 知识库「是否已就绪/总块数」这一顶层状态
  // 与 chat tab 的 TopBar 统一从同一 Provider 读取，不再各显示各的。
  const rag = useRAGContext()
  const queryClient = useQueryClient();
  const [deletingFile, setDeletingFile] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'graph' | 'books'>('list');

  const { data: stats } = useQuery({
    queryKey: ['rag-stats'],
    queryFn: getRAGStats,
    refetchInterval: STATS_REFETCH_INTERVAL_MS,
  });

  // 文档列表：返回全量字段（display_name/category/dynasty/author/is_protected）+ 顶层 summary
  // 不传 page_size → 后端 page_size=0 返回全部，供 DocumentListView 客户端过滤/排序/分页
  const {
    data: documentsResponse,
    isLoading: docsLoading,
    error: docsErrorObj,
    refetch: refetchDocuments,
  } = useQuery({
    queryKey: ['rag-documents'],
    queryFn: () => listDocumentsWithSummary(),
  });
  const documentsError = docsErrorObj
    ? ((docsErrorObj as Error)?.message ?? t('ai.knowledge.docLoadError'))
    : null;

  const deleteMutation = useMutation({
    mutationFn: deleteDocument,
    /**
     * R-6 修复：先做乐观移除，行立即从列表消失。
     *
     * 原实现只在 `onSuccess` 里 invalidate，而 `DELETE /rag/documents/{filename}`
     * 在真实知识库上耗时 20–50s（后端删完向量会踢一个后台 BM25 全量重建线程，
     * 期间事件循环被占满），且此前 30s 的全局超时会让客户端先失败、再由
     * `mutations.retry: 1` 重发一次 —— 于是「重取」要等 60s 后才发生，
     * 用户看到的就是「接口已删、UI 那行还在」。
     *
     * 现在：不等网络往返，直接把该行从 `['rag-documents']` 缓存里摘掉；
     * mutation 失败时用快照回滚，成功/失败都在 `onSettled` 里与服务端对齐。
     */
    onMutate: async (filename: string) => {
      // 每次新删除先清掉上一条失败提示，避免「旧错误 + 新成功」同时出现
      setDeleteError(null);
      // 取消进行中的列表重取：否则迟到的旧响应会把乐观移除覆盖回去
      await queryClient.cancelQueries({ queryKey: ['rag-documents'] });
      const previous = queryClient.getQueryData<RAGDocumentsResponse>(['rag-documents']);
      queryClient.setQueryData<RAGDocumentsResponse | undefined>(['rag-documents'], (old) =>
        removeDocumentFromListResponse(old, filename),
      );
      return { previous };
    },
    onError: (err, _filename, context) => {
      // 此前 mutation 无 onError，DocumentListView 的 catch 又是空的 ——
      // 删除失败完全静默，用户以为已删除。这里显式暴露。
      logger.error('[KnowledgeBasePanel] 删除文档失败:', err);
      setDeleteError(t('ai.knowledge.docDeleteFailed'));
      // 回滚乐观移除（文档仍在服务端，行必须重新出现）
      if (context?.previous) {
        queryClient.setQueryData(['rag-documents'], context.previous);
      }
    },
    onSuccess: () => {
      setDeleteError(null);
      // P1-3/P1-4: 删除后刷新共享 Context（isSeeded/totalChunks），
      // 使 TopBar 与本面板保持同步。
      void rag.refreshSeedStatus();
      // P2-1: 删除文档后清空聊天区残留的 rag.chunks，
      // 避免「知识库参考」横幅仍引用已删除文档的来源。
      rag.clearChunks();
    },
    onSettled: () => {
      // 成功/失败都重取一次：失败也可能是「服务端已删但客户端超时」，
      // 只有重取才能与服务端对齐（乐观移除此时会被真实结果取代）。
      void queryClient.invalidateQueries({ queryKey: ['rag-documents'] });
      void queryClient.invalidateQueries({ queryKey: ['rag-stats'] });
    },
  });

  const handleDelete = useCallback(
    async (filename: string) => {
      setDeletingFile(filename);
      try {
        await deleteMutation.mutateAsync(filename);
      } catch {
        // 用户可见提示由 onError 写入 deleteError；此处不再上抛，
        // 避免 DocumentListView 内部出现未处理的 rejection。
      } finally {
        setDeletingFile(null);
      }
    },
    [deleteMutation],
  );

  const handleUploadSuccess = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['rag-documents'] });
    queryClient.invalidateQueries({ queryKey: ['rag-stats'] });
    // P1-3/P1-4: 上传后刷新共享 Context，使 TopBar 与本面板同步。
    void rag.refreshSeedStatus();
  }, [queryClient, rag.refreshSeedStatus]);

  const docs = documentsResponse?.documents ?? [];
  const summary = documentsResponse?.summary;
  // 最近索引时间：后端 /rag/stats 不含 last_updated，从文档元数据推导（取最大时间戳）
  let lastUpdatedAt: string | null = null;
  for (const doc of docs) {
    const updated = doc.updated_at ?? doc.created_at;
    if (updated && (!lastUpdatedAt || updated > lastUpdatedAt)) {
      lastUpdatedAt = updated;
    }
  }

  /** 三视图切换元数据（单源驱动，避免三段重复 JSX） */
  const VIEW_OPTIONS = [
    { id: 'list' as const, label: t('ai.knowledge.docList'), Icon: FileText },
    { id: 'graph' as const, label: t('ai.knowledge.knowledgeGraph'), Icon: Network },
    { id: 'books' as const, label: t('ai.knowledge.ancientBooks'), Icon: BookOpen },
  ];

  /** 手动刷新：统计 + 文档列表一起刷（此前只刷 stats，文档列表看起来「没反应」） */
  const handleRefresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['rag-stats'] });
    void queryClient.invalidateQueries({ queryKey: ['rag-documents'] });
    void rag.refreshSeedStatus();
  }, [queryClient, rag.refreshSeedStatus]);

  return (
    <div className={clsx('space-y-4', isEmbedded ? '' : 'p-4')}>
      {/* Header —— 移动端两行（标题行 / 工具行），避免三区挤在一行导致横向溢出 */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Database className="h-5 w-5 flex-shrink-0 text-primary-700 dark:text-primary-600" aria-hidden="true" />
          <h2 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">{t('ai.knowledge.title')}</h2>
          {rag.isSeeded && (
            <span className="rounded-full bg-[var(--color-success-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--text-primary)]">
              {t('ai.knowledge.readyShort')}
            </span>
          )}
          {rag.totalChunks > 0 && (
            <span className="rounded-full bg-[var(--color-primary-container)] px-2 py-0.5 text-xs font-semibold text-[var(--text-primary)]">
              {t('ai.knowledge.chunksCount', { count: rag.totalChunks })}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {/* 三视图切换：分段控件语义（tablist + 方向键） */}
          <div
            role="tablist"
            aria-label={t('ai.knowledge.title')}
            onKeyDown={(event) => {
              if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
              event.preventDefault()
              const index = VIEW_OPTIONS.findIndex((option) => option.id === viewMode)
              const delta = event.key === 'ArrowRight' ? 1 : -1
              const next = VIEW_OPTIONS[(index + delta + VIEW_OPTIONS.length) % VIEW_OPTIONS.length]
              if (next) setViewMode(next.id)
            }}
            className="flex min-w-0 items-center gap-1 overflow-x-auto rounded-lg bg-neutral-100 p-1 dark:bg-neutral-800"
          >
            {VIEW_OPTIONS.map(({ id, label, Icon }) => {
              const active = viewMode === id
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  tabIndex={active ? 0 : -1}
                  onClick={() => setViewMode(id)}
                  className={clsx(
                    'inline-flex min-h-9 flex-shrink-0 items-center gap-1.5 rounded-md px-3 text-xs transition-colors',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
                    active
                      ? 'bg-card font-semibold text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]',
                  )}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {label}
                </button>
              )
            })}
          </div>

          <button
            type="button"
            onClick={handleRefresh}
            aria-label={t('ai.knowledge.refresh')}
            title={t('ai.knowledge.refresh')}
            className="inline-flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:hover:bg-neutral-800"
          >
            <RefreshCw className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
          </button>
        </div>
      </div>

      {viewMode === 'graph' ? (
        <KnowledgeGraphPanel />
      ) : viewMode === 'books' ? (
        <AncientBooksPanel />
      ) : (
        <>
          {/* 种子初始化（P1-4 合并：统一知识库入口，吸收原 RAGKnowledgePanel 的种子注入能力） */}
          <SeedInitCard docCount={docs.length} />

          {/* Upload */}
          <DocumentUploader onUploadSuccess={handleUploadSuccess} />

          {/* Quality Metrics */}
          {stats && <QualityMetrics stats={stats} docCount={docs.length} lastUpdated={lastUpdatedAt} />}

          {/* Search Tester */}
          <SearchTester />

          {/* Terminology Lookup（本地术语词典 terminology-dict.json） */}
          <TerminologyLookup />

          {/* 删除失败提示（此前完全静默） */}
          {deleteError && (
            <div
              role="alert"
              aria-live="assertive"
              className="flex items-start gap-2 rounded-lg bg-[var(--color-error-bg)] p-3 text-sm text-[var(--text-primary)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--color-error)]" aria-hidden="true" />
              <p className="flex-1">{deleteError}</p>
              <button
                type="button"
                onClick={() => setDeleteError(null)}
                aria-label={t('ai.knowledge.close')}
                className="inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Document list（专业文档管理视图：分类/搜索/排序/版本历史/分页） */}
          <DocumentListView
            documents={docs}
            summary={summary as RAGDocumentsSummary | undefined}
            isLoading={docsLoading}
            error={documentsError}
            onRetry={() => void refetchDocuments()}
            onDelete={handleDelete}
            deletingFile={deletingFile}
          />
        </>
      )}
    </div>
  );
}
