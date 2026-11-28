/**
 * 知识图谱 Tab — v5.0 完整版
 *
 * 功能清单：
 * - 首屏全量图谱展示（所有药材 + 化合物 + 配伍关系 + 肽节点）
 * - 7种节点类型全覆盖统计卡片
 * - 搜索定位（7种类型过滤）
 * - 布局切换（力导向/放射/树形）+ 深度控制
 * - 图谱/表格双视图
 * - 节点对比模式（最多4个节点并排对比）
 * - 路径发现工具（两节点间最短路径）
 * - 化合物-靶点-疾病路径面板
 * - 配伍关系查询工具
 * - 关系表格视图（可排序）
 *
 * v5.0 改进：
 * - 全量图谱后端支持（__full__ 标记 → get_full_graph 返回完整图谱数据）
 * - 统计卡片从4种扩展到7种节点类型
 * - 搜索过滤下拉覆盖全部7种类型
 * - 对比模式完整实现（选中节点的属性对比面板）
 * - 路径发现功能接入前端UI
 * - 空状态和加载状态全面优化
 */
import { useState, useEffect, useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { databaseApi } from '@/api/database';
import { useKgAsyncAnalysis } from '@/components/database/graph/hooks/useKgAsyncAnalysis';
import KnowledgeGraph from '@/components/database/KnowledgeGraph';
import { Input, Button, Badge, Card } from '@/components/ui';
import {
  Search,
  Layers,
  ChevronRight,
  TrendingUp,
  ChevronUp,
  ChevronDown,
  GitBranch,
  X,
  ArrowLeftRight,
  BarChart3,
  Network,
  Loader2,
  Leaf,
  FlaskConical,
  Crosshair,
  HeartPulse,
  Dna,
  Microscope,
  Apple,
} from 'lucide-react';
import type { BadgeVariant } from '@/components/ui/Badge';
// Graph analytics API response types
interface GraphCommunity { id: string; members: string[]; size?: number; community_id?: number }
interface GraphKCoreNode { node_label: string; node_type: string }
interface GraphBridgeNode { node_label: string; node_type: string; bridge_score?: number; score?: number }
interface GraphRecommendNode { herb_name: string; combined_score?: number; similarity_score?: number; score?: number; shared_compounds?: number; shared_targets?: number }


// ═══════════════════════════════════════════
// 节点类型体系（7种全覆盖）
// ═══════════════════════════════════════════

const NODE_TYPE_BADGE: Record<string, BadgeVariant> = {
  herb: 'primary', // 药材   — 森林绿
  compound: 'info', // 化合物 — 海洋蓝
  target: 'warning', // 靶点   — 琥珀色
  disease: 'danger', // 疾病   — 红色
  peptide: 'primary', // 肽     — 生物紫
  protein: 'neutral', // 蛋白质 — 粉色
  food: 'warning', // 食物   — 橙色
};

/**
 * 节点类型 → i18n key。模块级无法调用 t()，这里只存 key，
 * 运行时由组件内 nodeTypeLabel(t, type) 解析（参考 PeptideStructureAnalyzer 的做法）。
 */
const GRAPH_I18N_PREFIX = 'pages.database.graph.';
const NODE_TYPE_LABEL: Record<string, string> = {
  herb: 'nodes.herb',
  compound: 'nodes.compound',
  target: 'nodes.target',
  disease: 'nodes.disease',
  peptide: 'nodes.peptide',
  protein: 'nodes.protein',
  food: 'nodes.food',
};

/** 统计卡片的视觉配置 */
const STAT_CARD_CONFIG: Record<string, { label: string; bg: string; icon: ReactNode; color: string }> = {
  herbs: {
    label: 'stat.herbs',
    bg: 'bg-[var(--color-primary-container)] dark:bg-[var(--color-primary-container)]/40',
    icon: <Leaf className="w-5 h-5" />,
    color: 'var(--color-primary-600, var(--color-primary-500))',
  },
  compounds: {
    label: 'stat.compounds',
    bg: 'bg-[var(--color-secondary-container)] dark:bg-[var(--color-secondary-container)]/40',
    icon: <FlaskConical className="w-5 h-5" />,
    color: 'var(--color-info-600, var(--color-secondary-500))',
  },
  targets: {
    label: 'stat.targets',
    bg: 'bg-[var(--color-warning-container)] dark:bg-[var(--color-warning-container)]/40',
    icon: <Crosshair className="w-5 h-5" />,
    color: 'var(--color-warning-600, #B45309)',
  },
  diseases: {
    label: 'stat.diseases',
    bg: 'bg-danger-50 dark:bg-danger-950/40',
    icon: <HeartPulse className="w-5 h-5" />,
    color: 'var(--color-danger-600, #B91C1C)',
  },
  peptides: {
    label: 'stat.peptides',
    bg: 'bg-[var(--color-accent-container)] dark:bg-[var(--color-accent-container)]/40',
    icon: <Dna className="w-5 h-5" />,
    color: 'var(--color-accent-600, var(--color-accent-500))',
  },
  proteins: {
    label: 'stat.proteins',
    bg: 'bg-danger-50 dark:bg-danger-950/40',
    icon: <Microscope className="w-5 h-5" />,
    color: 'var(--color-danger-500, #D946EF)',
  },
  foods: {
    label: 'stat.foods',
    bg: 'bg-[var(--color-warning-container)] dark:bg-[var(--color-warning-container)]/40',
    icon: <Apple className="w-5 h-5" />,
    color: 'var(--color-warning-600, #C2410C)',
  },
};

// ═══════════════════════════════════════════
// 骨架屏
// ═══════════════════════════════════════════

function StatsSkeleton() {
  return (
    <div className="grid grid-cols-1 min-[480px]:grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-[var(--space-apple-sm)]">
      {[...Array(7)].map((_, i) => (
        <div key={i} className="card p-[var(--space-apple-md)] text-center animate-pulse">
          <div className="h-8 w-12 bg-[var(--border-color)] dark:bg-[var(--bg-secondary)] rounded mx-auto mb-1" />
          <div className="h-3 w-16 bg-[var(--border-color)] dark:bg-[var(--bg-secondary)] rounded mx-auto" />
          <div className="h-2 w-10 bg-[var(--border-color)] dark:bg-[var(--bg-secondary)] rounded mx-auto mt-1" />
        </div>
      ))}
    </div>
  );
}

type Layout = 'force' | 'radial' | 'tree';
type SortField = 'strength' | 'type';
type SortDir = 'asc' | 'desc';

export default function GraphTab() {
  const { t } = useTranslation();
  /** 节点类型显示名（未知类型原样回退到后端字符串） */
  const nodeTypeLabel = (type: string): string => {
    const k = NODE_TYPE_LABEL[type];
    return k ? t(`${GRAPH_I18N_PREFIX}${k}`) : type;
  };

  // ── 核心状态 ──
  const [keyword, setKeyword] = useState('');
  const [nodeType, setNodeType] = useState<string>('');
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const [interactionHerbs, setInteractionHerbs] = useState('');

  // 视图与布局
  const [activeView, setActiveView] = useState<'graph' | 'table'>('graph');
  const [graphLayout, setGraphLayout] = useState<Layout>('force');
  const [nodeDepth, setNodeDepth] = useState(1);

  // 对比模式
  const [compareNodes, setCompareNodes] = useState<string[]>([]);
  const [compareMode, setCompareMode] = useState(false);

  // 路径发现
  const [pathSource, setPathSource] = useState('');
  const [pathTarget, setPathTarget] = useState('');
  const [showPathTool, setShowPathTool] = useState(false);

  // 排序
  const [relSortField, setRelSortField] = useState<SortField>('strength');
  const [relSortDir, setRelSortDir] = useState<SortDir>('desc');

  // 类型过滤
  const [filteredTypes, setFilteredTypes] = useState<Set<string>>(new Set());

  // v9.0: 智能分析面板状态
  const [showAnalytics, setShowAnalytics] = useState(false);
  const [analyticsTab, setAnalyticsTab] = useState<'centrality' | 'communities' | 'kcore' | 'bridges' | 'recommend'>(
    'centrality',
  );
  const [centralityMode, setCentralityMode] = useState<'pageRank' | 'betweenness' | 'closeness'>('pageRank');
  const [recommendHerbName, setRecommendHerbName] = useState('');
  const [kCoreValue, setKCoreValue] = useState(2);

  // ══════════════════════════════════════
  // 数据查询
  // ══════════════════════════════════════

  const statsQuery = useQuery({
    queryKey: ['db-graph-stats'],
    queryFn: () => databaseApi.getGraphStats(),
    staleTime: 5 * 60_000,
  });

  // 全量图谱查询（首屏默认加载，使用 __full__ 标记触发后端全量返回）
  const fullGraphQuery = useQuery({
    queryKey: ['db-graph-full', nodeDepth],
    queryFn: () => databaseApi.getNodeRelations({ node_label: '__full__', depth: nodeDepth }),
    enabled: !keyword && !selectedNode,
    staleTime: 120_000,
  });

  // 搜索查询
  const searchQuery = useQuery({
    queryKey: ['db-graph-search', keyword, nodeType],
    queryFn: () => databaseApi.searchKnowledge({ keyword, node_type: nodeType || undefined }),
    enabled: keyword.length >= 1,
  });

  // 节点关系查询（选中某节点后的局部网络）
  const relationsQuery = useQuery({
    queryKey: ['db-graph-relations', selectedNode, nodeDepth],
    queryFn: () => databaseApi.getNodeRelations({ node_label: selectedNode!, depth: nodeDepth }),
    enabled: !!selectedNode && selectedNode !== '__full__',
  });

  // 药材化合物靶点路径
  const herbPathQuery = useQuery({
    queryKey: ['db-graph-herb-path', selectedNode],
    queryFn: () => databaseApi.getHerbCompoundTargets(selectedNode!),
    enabled: !!selectedNode && selectedNode !== '__full__',
  });

  // 配伍关系
  const interactionsQuery = useQuery({
    queryKey: ['db-graph-interactions', interactionHerbs],
    queryFn: () => databaseApi.getHerbInteractions(interactionHerbs.split(',').filter(Boolean)),
    enabled: interactionHerbs.includes(',') && interactionHerbs.split(',').filter(Boolean).length >= 2,
  });

  // 路径发现
  const pathQuery = useQuery({
    queryKey: ['db-graph-path', pathSource, pathTarget],
    queryFn: () => databaseApi.findPath(pathSource, pathTarget),
    enabled: !!pathSource && !!pathTarget && pathSource !== pathTarget,
  });

  // ═══ v9.0: 智能分析查询 ═══
  const centralityQuery = useQuery({
    queryKey: ['kg-analytics-centrality', centralityMode],
    queryFn: () => databaseApi.getCentrality(centralityMode, 20),
    enabled: showAnalytics && analyticsTab === 'centrality' && centralityMode !== 'betweenness',
    staleTime: 300_000,
  });

  // ── 异步分析（②b：betweenness/communities/kcore 在 B表全谱同步会超时，走 AsyncTaskQueue）──
  const betweennessAsync = useKgAsyncAnalysis('betweenness', showAnalytics && analyticsTab === 'centrality' && centralityMode === 'betweenness');
  const communitiesAsync = useKgAsyncAnalysis('communities', showAnalytics && analyticsTab === 'communities', (r) => ({
    ...r,
    // 后端返回 nodes；渲染层期望 members（兼容原 GraphCommunity 形状）
    communities: (r?.communities ?? []).map((c: any) => ({ ...c, members: c.nodes ?? c.members ?? [] })),
  }));
  const kcoreAsync = useKgAsyncAnalysis('kcore', showAnalytics && analyticsTab === 'kcore');
  // K-Core 按 K 值过滤（渲染期过滤，K 变化即时生效，无需重跑任务）
  const kcoreFiltered = useMemo(
    () => ({ ...kcoreAsync.data, results: (kcoreAsync.data?.results ?? []).filter((n: any) => (n.coreness ?? 0) >= kCoreValue) }),
    [kcoreAsync.data, kCoreValue],
  );

  const bridgesQuery = useQuery({
    queryKey: ['kg-analytics-bridges'],
    queryFn: () => databaseApi.getBridges(),
    enabled: showAnalytics && analyticsTab === 'bridges',
    staleTime: 300_000,
  });
  const recommendQuery = useQuery({
    queryKey: ['kg-recommend-herb', recommendHerbName],
    queryFn: () => databaseApi.recommendHerbs(recommendHerbName, 10),
    enabled: showAnalytics && analyticsTab === 'recommend' && recommendHerbName.length >= 1,
    staleTime: 120_000,
  });

  // ══════════════════════════════════════
  // 数据处理
  // ══════════════════════════════════════

  // 用于图谱展示的数据
  const graphData = useMemo(() => {
    let data = null;
    if (selectedNode && selectedNode !== '__full__' && relationsQuery.data) {
      data = relationsQuery.data;
    } else if (
      fullGraphQuery.data &&
      (!keyword || keyword.length === 0) &&
      (!selectedNode || selectedNode === '__full__')
    ) {
      data = fullGraphQuery.data;
    }

    if (!data) return null;

    // 应用类型过滤器
    let filteredNodes = (data.nodes ?? []).map((n: any) => ({
      id: n.label || n.id,
      label: n.label || n.id,
      type: (n.type || 'compound').toLowerCase(),
      properties: n.properties || {},
    }));

    if (filteredTypes.size > 0) {
      // 预索引节点类型以便快速查找
      const nodeTypeIndex = new Map<string, string>();
      for (const n of data.nodes ?? []) {
        nodeTypeIndex.set(n.label || n.id, (n.type || 'compound').toLowerCase());
      }
      const allowedLabels = new Set<string>();
      for (const e of data.edges ?? []) {
        const srcType = nodeTypeIndex.get(e.source) || 'compound';
        const tgtType = nodeTypeIndex.get(e.target) || 'compound';
        const srcMatch = filteredTypes.has(srcType);
        const tgtMatch = filteredTypes.has(tgtType);
        // 至少一端匹配筛选类型即保留 (单类型筛选显示该类型节点及其邻居)
        if (srcMatch || tgtMatch) {
          allowedLabels.add(e.source);
          allowedLabels.add(e.target);
        }
      }
      // 筛选类型匹配的节点总是保留
      filteredNodes = filteredNodes.filter((n: any) => filteredTypes.has(n.type) || allowedLabels.has(n.label));
    }

    const edges = (data.edges ?? [])
      .map((e: any) => ({
        source: e.source,
        target: e.target,
        type: e.type || 'relates_to',
        strength: e.strength || 0.5,
        label: e.label || e.basis,
        basis: e.basis,
      }))
      .filter((e: any) => {
        // 过滤掉两端都不在可见节点的边
        const srcVisible = filteredNodes.some((n: any) => n.label === e.source);
        const tgtVisible = filteredNodes.some((n: any) => n.label === e.target);
        return srcVisible && tgtVisible;
      });

    return { nodes: filteredNodes, edges, stats: data.stats };
  }, [selectedNode, relationsQuery.data, fullGraphQuery.data, keyword, filteredTypes]);

  // 计算高亮路径
  const highlightPath = useMemo(() => {
    if (!selectedNode || !graphData || selectedNode === '__full__') return undefined;
    const path = new Set([selectedNode]);
    (graphData.edges ?? []).forEach((e: any) => {
      if (e.source === selectedNode) path.add(e.target);
      if (e.target === selectedNode) path.add(e.source);
    });
    return Array.from(path);
  }, [selectedNode, graphData]);

  // ══════════════════════════════════════
  // 操作方法
  // ══════════════════════════════════════

  const handleAddCompare = (nodeLabel: string) => {
    setCompareMode(true);
    if (!compareNodes.includes(nodeLabel) && compareNodes.length < 4) {
      setCompareNodes((prev) => [...prev, nodeLabel]);
    }
  };

  const handleRemoveCompare = (idx: number) => {
    setCompareNodes((prev) => prev.filter((_, i) => i !== idx));
  };

  const toggleRelSort = (field: SortField) => {
    if (relSortField === field) {
      setRelSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setRelSortField(field);
      setRelSortDir('desc');
    }
  };

  const toggleTypeFilter = (type: string) => {
    setFilteredTypes((prev) => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });
  };

  const clearFilters = () => setFilteredTypes(new Set());

  // ESC 关闭详情
  useEffect(() => {
    if (!selectedNode) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedNode(null);
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [selectedNode]);

  // ══════════════════════════════════════
  // 渲染
  // ══════════════════════════════════════

  const isLoadingGlobal = fullGraphQuery.isLoading || relationsQuery.isLoading;

  return (
    <div className="space-y-[var(--space-apple-md)]">
      {/* ═════ 统计概览（7种类型）═════ */}
      {statsQuery.isLoading ? (
        <StatsSkeleton />
      ) : statsQuery.data ? (
        <>
          {/* 主统计行：药材/化合物/靶点/疾病 */}
          <div className="grid grid-cols-1 min-[480px]:grid-cols-2 md:grid-cols-4 gap-4">
            {(
              [
                { key: 'herbs', value: statsQuery.data.total_herbs },
                { key: 'compounds', value: statsQuery.data.total_compounds },
                { key: 'targets', value: statsQuery.data.total_targets },
                { key: 'diseases', value: statsQuery.data.total_diseases },
              ] as const
            ).map(({ key, value }) => {
              const cfg = STAT_CARD_CONFIG[key];
              return (
                <div
                  key={key}
                  className={`card p-[var(--space-apple-md)] text-center ${cfg.bg} cursor-pointer hover:shadow-md transition-shadow`}
                >
                  <div className="flex justify-center" style={{ color: cfg.color }}>
                    {cfg.icon}
                  </div>
                  <div className="text-2xl font-bold mt-1" style={{ color: cfg.color }}>
                    {(value ?? 0).toLocaleString()}
                  </div>
                  <div className="text-xs text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] mt-1">{t(`${GRAPH_I18N_PREFIX}${cfg.label}`)}</div>
                </div>
              );
            })}
          </div>

          {/* 第二行：肽/蛋白质/药食同源 + 总计 */}
          <div className="grid grid-cols-1 min-[480px]:grid-cols-2 md:grid-cols-4 gap-4">
            {(
              [
                { key: 'peptides', value: statsQuery.data.total_peptides },
                { key: 'proteins', value: statsQuery.data.total_proteins },
                { key: 'foods', value: statsQuery.data.total_foods },
                {
                  key: 'total',
                  // 使用图谱实际渲染节点数（与 /relations 同源），避免与旁边渲染的图口径不符
                  value: statsQuery.data.graph_node_count ?? statsQuery.data.total_nodes,
                  label: 'stat.total',
                  bg: 'bg-[var(--bg-tertiary)]/60',
                  icon: <BarChart3 className="w-5 h-5" />,
                  color: 'var(--text-secondary, #6E6E73)',
                },
              ] as const
            ).map(({ key, value, ...override }) => {
              const cfg = key === 'total' ? (override as (typeof STAT_CARD_CONFIG)[string]) : STAT_CARD_CONFIG[key];
              return (
                <div
                  key={key}
                  className={`card p-[var(--space-apple-md)] text-center ${cfg?.bg ?? ''} hover:shadow-md transition-shadow`}
                >
                  <div className="flex justify-center" style={{ color: cfg?.color ?? 'var(--text-secondary, #6E6E73)' }}>
                    {cfg?.icon ?? '📌'}
                  </div>
                  <div className="text-2xl font-bold mt-1" style={{ color: cfg?.color ?? 'var(--text-secondary, #6E6E73)' }}>
                    {(value ?? 0).toLocaleString()}
                  </div>
                  <div className="text-xs text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] mt-1">
                    {cfg?.label
                      ? t(`${GRAPH_I18N_PREFIX}${cfg.label}`)
                      : t(
                          `${GRAPH_I18N_PREFIX}stat.${
                            key === 'peptides' ? 'peptides' : key === 'proteins' ? 'proteins' : 'foodsNode'
                          }`,
                        )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* 边统计 + 分类标签 */}
          <div className="flex flex-wrap items-center gap-[var(--space-apple-sm)] text-xs text-[var(--text-muted,#9A9A9F)]">
            <span>
              {t('pages.database.graph.stats.interactions')} <strong className="text-[var(--text-primary,#1D1D1F)]">{statsQuery.data.herb_interactions}</strong>
            </span>
            <span>
              {t('pages.database.graph.stats.synergy')} <strong className="text-[var(--color-success-text)]">{statsQuery.data.synergy_count}</strong>
            </span>
            <span>
              {t('pages.database.graph.stats.antagonism')} <strong className="text-[var(--color-error-text)]">{statsQuery.data.antagonism_count}</strong>
            </span>
            <span>
              {t('pages.database.graph.stats.compoundTargetPaths')}{' '}
              <strong className="text-[var(--text-primary,#1D1D1F)]">{statsQuery.data.compound_target_paths}</strong>
            </span>
            {(statsQuery.data.herb_categories ?? []).length > 0 && (
              <div className="flex gap-1 ml-auto">
                {statsQuery.data.herb_categories.slice(0, 5).map((cat: string) => (
                  <Badge key={cat} variant="neutral" size="sm" className="text-xs">
                    {cat}
                  </Badge>
                ))}
                {statsQuery.data.herb_categories.length > 5 && (
                  <Badge variant="neutral" size="sm" className="text-xs">
                    +{statsQuery.data.herb_categories.length - 5}
                  </Badge>
                )}
              </div>
            )}
          </div>
        </>
      ) : null}

      {/* ═════ 工具栏 ═════ */}
      <div className="flex flex-wrap gap-[var(--space-apple-sm)] items-center">
        {/* 搜索框 */}
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted,#9A9A9F)]" />
          <Input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder={t('pages.database.graph.searchPlaceholder')}
            className="pl-9"
          />
        </div>

        {/* 类型过滤下拉（7种全覆盖）*/}
        <select value={nodeType} onChange={(e) => setNodeType(e.target.value)} className="input w-auto min-w-[130px]">
          <option value="">{t('pages.database.graph.filter.allTypes')}</option>
          <option value="herb">{t('pages.database.graph.nodes.herb')}</option>
          <option value="compound">{t('pages.database.graph.nodes.compound')}</option>
          <option value="target">{t('pages.database.graph.nodes.target')}</option>
          <option value="disease">{t('pages.database.graph.nodes.disease')}</option>
          <option value="peptide">{t('pages.database.graph.nodes.peptide')}</option>
          <option value="protein">{t('pages.database.graph.nodes.protein')}</option>
          <option value="food">{t('pages.database.graph.filter.food')}</option>
        </select>

        {/* 视图切换 */}
        <div className="flex items-center gap-1 bg-[var(--bg-tertiary)] rounded-[var(--radius-Apple-sm)] p-1">
          {(
            [
              ['graph', t('pages.database.graph.view.graph'), 'Network'],
              ['table', t('pages.database.graph.view.table'), 'BarChart3'],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              onClick={() => setActiveView(v)}
              className={`flex items-center gap-1 px-[var(--space-apple-sm)] py-1.5 rounded-[var(--radius-Apple-sm)] text-xs font-medium transition-all ${activeView === v ? 'bg-[var(--bg-secondary)] shadow-sm text-[var(--text-primary,#1D1D1F)]' : 'text-[var(--text-muted,#9A9A9F)] hover:text-[var(--text-secondary,#6E6E73)]'}`}
            >
              {v === 'graph' ? <Network className="w-3.5 h-3.5" /> : <BarChart3 className="w-3.5 h-3.5" />}
              {label}
            </button>
          ))}
        </div>

        {/* 布局切换 */}
        <div className="flex items-center gap-1 bg-[var(--bg-tertiary)] rounded-[var(--radius-Apple-sm)] p-1">
          {(
            [
              ['force', t('pages.database.graph.layout.force')],
              ['radial', t('pages.database.graph.layout.radial')],
              ['tree', t('pages.database.graph.layout.tree')],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              onClick={() => setGraphLayout(v)}
              className={`px-[var(--space-apple-sm)] py-1.5 rounded-[var(--radius-Apple-sm)] text-xs font-medium transition-all ${graphLayout === v ? 'bg-[var(--bg-secondary)] shadow-sm text-[var(--text-primary,#1D1D1F)]' : 'text-[var(--text-muted,#9A9A9F)] hover:text-[var(--text-secondary,#6E6E73)]'}`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* 深度选择 */}
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-[var(--text-muted,#9A9A9F)] hidden sm:inline">{t('pages.database.graph.depth')}</span>
          {[1, 2, 3].map((d) => (
            <button
              key={d}
              onClick={() => setNodeDepth(d)}
              className={`w-7 h-7 rounded-[var(--radius-Apple-sm)] text-xs font-bold transition-all ${nodeDepth === d ? 'bg-primary-container text-[var(--color-primary)] shadow-sm' : 'bg-[var(--bg-tertiary)] text-[var(--text-muted,#9A9A9F)] hover:bg-[var(--border-color)] dark:hover:bg-[var(--bg-secondary)]'}`}
            >
              {d}
            </button>
          ))}
        </div>

        {/* 对比模式 */}
        <Button
          variant='secondary'
          size="sm"
          onClick={() => {
            setCompareMode(!compareMode);
            if (!compareMode) setCompareNodes([]);
          }}
        >
          {compareMode ? t('pages.database.graph.compare.exit', { count: compareNodes.length }) : t('pages.database.graph.compare.mode')}
        </Button>

        {/* 路径发现 */}
        <Button variant='secondary' size="sm" onClick={() => setShowPathTool(!showPathTool)}>
          <GitBranch className="w-3.5 h-3.5 mr-1" />
          {showPathTool ? t('pages.database.graph.path.collapse') : t('pages.database.graph.path.discover')}
        </Button>

        {/* v9.0: 智能分析 */}
        <Button
          variant={showAnalytics ? 'primary' : 'secondary'}
          size="sm"
          onClick={() => setShowAnalytics(!showAnalytics)}
        >
          <TrendingUp className="w-3.5 h-3.5 mr-1" />
          {showAnalytics ? t('pages.database.graph.analytics.close') : t('pages.database.graph.analytics.open')}
        </Button>

        {/* 重置按钮 */}
        {selectedNode && (
          <Button variant="ghost" size="sm" onClick={() => setSelectedNode(null)}>
            {t('pages.database.graph.resetView')}
          </Button>
        )}
      </div>

      {/* ═══ v9.0: 智能分析面板 ═══ */}
      {showAnalytics && (
        <div className="card p-[var(--space-apple-md)] border-2 border-[var(--color-primary)]/30 dark:border-[var(--color-primary)]/40 bg-gradient-to-r from-primary-50/50 via-white to-secondary-50/50 dark:from-primary-950/20 dark:via-neutral-900 dark:to-secondary-950/20">
          {/* 数据状态概览 */}
          {statsQuery.data && (
            <div className="flex items-center gap-4 mb-[var(--space-apple-sm)] pb-3 border-b border-[var(--border-color)]/60 text-xs text-[var(--text-secondary,#6E6E73)]">
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-[var(--radius-pill)] bg-[var(--color-success-container)] animate-pulse"></span>
                {t('pages.database.graph.analytics.built')}
              </span>
              <span>
                {t('pages.database.graph.common.nodes')}:{' '}
                <strong className="text-[var(--text-primary)]">
                  {statsQuery.data?.stats?.nodes ?? statsQuery.data?.graph_node_count ?? statsQuery.data?.total_nodes ?? '-'}
                </strong>
              </span>
              <span>
                {t('pages.database.graph.common.edges')}:{' '}
                <strong className="text-[var(--text-primary)]">
                  {statsQuery.data?.stats?.edges ?? statsQuery.data?.graph_edge_count ?? statsQuery.data?.total_edges ?? '-'}
                </strong>
              </span>
            </div>
          )}

          {/* 分析标签页切换 */}
          <div className="flex items-center gap-1 mb-[var(--space-apple-md)] flex-wrap">
            {(
              [
                ['centrality', t('pages.database.graph.analytics.tab.centrality'), 'BarChart3'],
                ['communities', t('pages.database.graph.analytics.tab.communities'), 'Network'],
                ['kcore', t('pages.database.graph.analytics.tab.kcore'), 'Layers'],
                ['bridges', t('pages.database.graph.analytics.tab.bridges'), 'GitBranch'],
                ['recommend', t('pages.database.graph.analytics.tab.recommend'), 'TrendingUp'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setAnalyticsTab(key)}
                className={`flex items-center gap-1 px-[var(--space-apple-sm)] py-1.5 rounded-[var(--radius-Apple-sm)] text-xs font-medium transition-all ${
                  analyticsTab === key
                    ? 'bg-primary-container text-[var(--color-primary)] shadow-sm'
                    : 'bg-[var(--bg-secondary)] text-[var(--text-secondary,#6E6E73)] hover:text-[var(--text-primary,#1D1D1F)] dark:hover:text-white border border-[var(--border-color)]'
                }`}
              >
                {key === 'centrality' ? (
                  <BarChart3 className="w-3.5 h-3.5" />
                ) : key === 'communities' ? (
                  <Network className="w-3.5 h-3.5" />
                ) : key === 'kcore' ? (
                  <Layers className="w-3.5 h-3.5" />
                ) : key === 'bridges' ? (
                  <GitBranch className="w-3.5 h-3.5" />
                ) : (
                  <TrendingUp className="w-3.5 h-3.5" />
                )}
                {label}
              </button>
            ))}
          </div>

          {/* 中心性分析面板 */}
          {analyticsTab === 'centrality' && (
            <div>
              <div className="flex gap-2 mb-[var(--space-apple-sm)]">
                {(['pageRank', 'betweenness', 'closeness'] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => setCentralityMode(m)}
                    className={`px-[var(--space-apple-sm)] py-1 rounded-[var(--radius-Apple-sm)] text-xs font-medium transition-all ${
                      centralityMode === m ? 'bg-secondary-container text-secondary-main' : 'bg-[var(--bg-tertiary)] text-[var(--text-secondary,#6E6E73)]'
                    }`}
                  >
                    {m === 'pageRank' ? 'PageRank' : m === 'betweenness' ? t('pages.database.graph.analytics.betweenness') : t('pages.database.graph.analytics.closeness')}
                  </button>
                ))}
              </div>
              {centralityMode === 'betweenness' ? (
                betweennessAsync.isLoading ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="w-5 h-5 animate-spin text-[var(--color-primary-text)]" />
                    <span className="ml-2 text-xs">
                      {betweennessAsync.running ? t('pages.database.graph.analytics.betweennessRunning') : t('pages.database.graph.analytics.taskSubmitted')}
                    </span>
                  </div>
                ) : betweennessAsync.isError ? (
                  <p className="text-center text-xs text-[var(--color-error-text)] py-[var(--space-apple-lg)]">{betweennessAsync.error}</p>
                ) : betweennessAsync.data?.results?.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-[var(--border-color)]">
                          <th scope="col" className="text-left py-2 px-[var(--space-apple-sm)] font-medium text-[var(--text-secondary,#6E6E73)]">#</th>
                          <th scope="col" className="text-left py-2 px-[var(--space-apple-sm)] font-medium text-[var(--text-secondary,#6E6E73)]">{t('pages.database.graph.table.node')}</th>
                          <th scope="col" className="text-left py-2 px-[var(--space-apple-sm)] font-medium text-[var(--text-secondary,#6E6E73)]">{t('pages.database.graph.common.type')}</th>
                          <th scope="col" className="text-right py-2 px-[var(--space-apple-sm)] font-medium text-[var(--text-secondary,#6E6E73)]">{t('pages.database.graph.table.betweenness')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {betweennessAsync.data?.results?.slice(0, 15).map((r: any, i: number) => (
                          <tr
                            key={r.node_id || i}
                            className="hover:bg-[var(--bg-tertiary)] dark:hover:bg-[var(--bg-tertiary)]/50 border-b border-[var(--border-color)]/50"
                          >
                            <td className="py-1.5 px-[var(--space-apple-sm)] text-[var(--text-muted,#9A9A9F)]">{i + 1}</td>
                            <td
                              className="py-1.5 px-[var(--space-apple-sm)] font-medium cursor-pointer hover:text-[var(--color-primary-text)]"
                              onClick={() => setSelectedNode(r.node_label)}
                            >
                              {r.node_label}
                            </td>
                            <td className="py-1.5 px-[var(--space-apple-sm)]">
                              <Badge variant={NODE_TYPE_BADGE[r.node_type as keyof typeof NODE_TYPE_BADGE] || 'neutral'} size="sm">
                                {nodeTypeLabel(r.node_type)}
                              </Badge>
                            </td>
                            <td className="text-right py-1.5 px-[var(--space-apple-sm)] font-mono">
                              {(r.betweenness_score ?? 0).toFixed(6)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-center text-xs text-[var(--text-muted,#9A9A9F)] py-[var(--space-apple-lg)]">{t('pages.database.graph.empty.noData')}</p>
                )
              ) : centralityQuery.isLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="w-5 h-5 animate-spin text-[var(--color-primary-text)]" />
                  <span className="ml-2 text-xs">{t('pages.database.graph.analytics.calculating')}</span>
                </div>
              ) : centralityQuery.isError ? (
                <p className="text-center text-xs text-[var(--color-error-text)] py-[var(--space-apple-lg)]">{t('pages.database.graph.analytics.requestFailed')}</p>
              ) : centralityQuery.data?.results?.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-color)]">
                        <th scope="col" className="text-left py-2 px-[var(--space-apple-sm)] font-medium text-[var(--text-secondary,#6E6E73)]">#</th>
                        <th scope="col" className="text-left py-2 px-[var(--space-apple-sm)] font-medium text-[var(--text-secondary,#6E6E73)]">{t('pages.database.graph.table.node')}</th>
                        <th scope="col" className="text-left py-2 px-[var(--space-apple-sm)] font-medium text-[var(--text-secondary,#6E6E73)]">{t('pages.database.graph.common.type')}</th>
                        <th scope="col" className="text-right py-2 px-[var(--space-apple-sm)] font-medium text-[var(--text-secondary,#6E6E73)]">
                          {centralityMode === 'pageRank' ? t('pages.database.graph.analytics.prValue') : t('pages.database.graph.analytics.closenessScore')}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {centralityQuery.data.results.slice(0, 15).map((r: any, i: number) => (
                        <tr
                          key={r.node_id || i}
                          className="hover:bg-[var(--bg-tertiary)] dark:hover:bg-[var(--bg-tertiary)]/50 border-b border-[var(--border-color)]/50"
                        >
                          <td className="py-1.5 px-[var(--space-apple-sm)] text-[var(--text-muted,#9A9A9F)]">{i + 1}</td>
                          <td
                            className="py-1.5 px-[var(--space-apple-sm)] font-medium cursor-pointer hover:text-[var(--color-primary-text)]"
                            onClick={() => setSelectedNode(r.node_label)}
                          >
                            {r.node_label}
                          </td>
                          <td className="py-1.5 px-[var(--space-apple-sm)]">
                            <Badge variant={NODE_TYPE_BADGE[r.node_type as keyof typeof NODE_TYPE_BADGE] || 'neutral'} size="sm">
                              {nodeTypeLabel(r.node_type)}
                            </Badge>
                          </td>
                          <td className="text-right py-1.5 px-[var(--space-apple-sm)] font-mono">
                            {(r.pagerank_score ?? r.closeness_score ?? r.score ?? 0).toFixed(6)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-center text-xs text-[var(--text-muted,#9A9A9F)] py-[var(--space-apple-lg)]">{t('pages.database.graph.empty.noData')}</p>
              )}
            </div>
          )}

          {/* 社区检测面板 */}
          {analyticsTab === 'communities' && (
            <div>
              {communitiesAsync.isLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="w-5 h-5 animate-spin text-[var(--color-primary-text)]" />
                  <span className="ml-2 text-xs">{communitiesAsync.running ? t('pages.database.graph.analytics.communitiesRunning') : t('pages.database.graph.analytics.taskSubmitted')}</span>
                </div>
              ) : communitiesAsync.isError ? (
                <p className="text-center text-xs text-[var(--color-error-text)] py-[var(--space-apple-lg)]">{t('pages.database.graph.analytics.communitiesFailed', { error: communitiesAsync.error })}</p>
              ) : communitiesAsync.data?.total_communities > 0 ? (
                <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-3 gap-[var(--space-apple-sm)]">
                  {((communitiesAsync.data?.communities ?? []) as GraphCommunity[]).slice(0, 12).map((c, i) => (
                    <div
                      key={i}
                      className="rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)] p-[var(--space-apple-sm)] bg-[var(--bg-secondary)]/50"
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold" style={{ color: `hsl(${(i * 47) % 360}, 65%, 45%)` }}>
                          {t('pages.database.graph.analytics.community', { id: c.community_id ?? i + 1 })}
                        </span>
                        <Badge variant="neutral" size="sm">
                          {t('pages.database.graph.analytics.nodesCount', { count: c.size || c.members?.length || 0 })}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {(c.members || []).slice(0, 6).map((n: any, j: number) => (
                          <span
                            key={j}
                            className="text-xs px-1.5 py-0.5 bg-[var(--bg-tertiary)] dark:bg-[var(--bg-secondary)] rounded cursor-pointer hover:bg-[var(--color-primary-container)]"
                             role="button" tabIndex={0} onClick={() => setSelectedNode(n.node_label)}
                          >
                            {n.node_label}
                          </span>
                        ))}
                        {(c.members || []).length > 6 && (
                          <span className="text-xs text-[var(--text-muted,#9A9A9F)]">+{(c.members || []).length - 6}...</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-center text-xs text-[var(--text-muted,#9A9A9F)] py-[var(--space-apple-lg)]">{t('pages.database.graph.analytics.noCommunities')}</p>
              )}
            </div>
          )}

          {/* K-Core 面板 */}
          {analyticsTab === 'kcore' && (
            <div>
              <div className="flex items-center gap-[var(--space-apple-sm)] mb-[var(--space-apple-sm)]">
                <span className="text-xs text-[var(--text-secondary,#6E6E73)]">{t('pages.database.graph.analytics.kValue')}</span>
                {[1, 2, 3, 4, 5].map((k) => (
                  <button
                    key={k}
                    onClick={() => setKCoreValue(k)}
                    className={`w-8 h-8 rounded-[var(--radius-Apple-sm)] text-xs font-bold transition-all ${kCoreValue === k ? 'bg-accent-container text-accent-main shadow-sm' : 'bg-[var(--bg-tertiary)] text-[var(--text-secondary,#6E6E73)]'}`}
                  >
                    {k}
                  </button>
                ))}
              </div>
              {kcoreAsync.isLoading ? (
                <div className="flex items-center justify-center my-4">
                  <Loader2 className="w-5 h-5 animate-spin text-[var(--color-primary-text)]" />
                  <span className="ml-2 text-xs">{kcoreAsync.running ? t('pages.database.graph.analytics.kcoreRunning') : t('pages.database.graph.analytics.taskSubmitted')}</span>
                </div>
              ) : kcoreAsync.isError ? (
                <p className="text-center text-xs text-[var(--color-error-text)] py-[var(--space-apple-lg)]">{t('pages.database.graph.analytics.kcoreFailed', { error: kcoreAsync.error })}</p>
              ) : ((kcoreFiltered?.results ?? []) as unknown[])?.length > 0 ? (
                <div className="max-h-60 overflow-y-auto space-y-1">
                  <p className="text-xs text-[var(--text-secondary,#6E6E73)] mb-2">
                    {t('pages.database.graph.analytics.kcoreSummary', { count: kcoreFiltered.results.length, k: kCoreValue })}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {kcoreFiltered.results.map((n: GraphKCoreNode, i: number) => (
                      <span
                        key={i}
                        className="text-xs px-2 py-1 bg-[var(--color-accent-container)] dark:bg-[var(--color-accent-container)]/30 text-[var(--color-accent-text)] dark:text-[var(--color-accent-text)] rounded-[var(--radius-pill)] cursor-pointer hover:ring-2 ring-[var(--color-accent-container)]"
                         role="button" tabIndex={0} onClick={() => setSelectedNode(n.node_label)}
                      >
                        {n.node_label}
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-center text-xs text-[var(--text-muted,#9A9A9F)] py-[var(--space-apple-lg)]">{t('pages.database.graph.analytics.noKcore')}</p>
              )}
            </div>
          )}

          {/* 桥梁节点面板 */}
          {analyticsTab === 'bridges' && (
            <div>
              {bridgesQuery.isLoading ? (
                <Loader2 className="w-5 h-5 animate-spin mx-auto my-4" />
              ) : bridgesQuery.isError ? (
                <p className="text-center text-xs text-[var(--color-error-text)] py-[var(--space-apple-lg)]">{t('pages.database.graph.analytics.bridgesFailed')}</p>
              ) : ((bridgesQuery.data?.bridges ?? []) as unknown[])?.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-color)]">
                        <th scope="col" className="text-left py-2 px-[var(--space-apple-sm)] font-medium text-[var(--text-secondary,#6E6E73)]">{t('pages.database.graph.table.node')}</th>
                        <th scope="col" className="text-left py-2 px-[var(--space-apple-sm)] font-medium text-[var(--text-secondary,#6E6E73)]">{t('pages.database.graph.common.type')}</th>
                        <th scope="col" className="text-right py-2 px-[var(--space-apple-sm)] font-medium text-[var(--text-secondary,#6E6E73)]">{t('pages.database.graph.table.bridgeScore')}</th>
                        <th scope="col" className="text-left py-2 px-[var(--space-apple-sm)] font-medium text-[var(--text-secondary,#6E6E73)]">{t('pages.database.graph.table.role')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {((bridgesQuery.data?.bridges ?? []) as GraphBridgeNode[]).slice(0, 15).map((b: GraphBridgeNode, i: number) => (
                        <tr
                          key={i}
                          className="hover:bg-[var(--color-warning-container)]/50 dark:hover:bg-[var(--color-warning-container)]/20 border-b border-[var(--border-color)]/50"
                        >
                          <td
                            className="py-1.5 px-[var(--space-apple-sm)] font-medium cursor-pointer hover:text-[var(--color-warning-text)]"
                            onClick={() => setSelectedNode(b.node_label)}
                          >
                            {b.node_label}
                          </td>
                          <td className="py-1.5 px-[var(--space-apple-sm)]">
                            <Badge variant={NODE_TYPE_BADGE[b.node_type as keyof typeof NODE_TYPE_BADGE] || 'warning'} size="sm">
                              {nodeTypeLabel(b.node_type)}
                            </Badge>
                          </td>
                          <td className="text-right py-1.5 px-[var(--space-apple-sm)] font-mono text-[var(--color-warning-text)] font-semibold">
                            {(b.bridge_score ?? b.score ?? 0).toFixed(4)}
                          </td>
                          <td className="py-1.5 px-[var(--space-apple-sm)] text-xs text-[var(--text-muted,#9A9A9F)]">
                            <span className="inline-block max-w-[140px] truncate align-bottom">{t('pages.database.graph.analytics.bridgeRole')}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-center text-xs text-[var(--text-muted,#9A9A9F)] py-[var(--space-apple-lg)]">{t('pages.database.graph.analytics.noBridges')}</p>
              )}
            </div>
          )}

          {/* 智能推荐面板 */}
          {analyticsTab === 'recommend' && (
            <div>
              <div className="flex gap-2 mb-[var(--space-apple-sm)]">
                <Input
                  value={recommendHerbName}
                  onChange={(e) => setRecommendHerbName(e.target.value)}
                  placeholder={t('pages.database.graph.analytics.recommendPlaceholder')}
                  className="flex-1 text-sm"
                />
              </div>
              {recommendQuery.isLoading ? (
                <Loader2 className="w-5 h-5 animate-spin mx-auto my-4" />
              ) : recommendQuery.isError ? (
                <p className="text-center text-xs text-[var(--color-error-text)] py-[var(--space-apple-lg)]">{t('pages.database.graph.analytics.recommendFailed')}</p>
              ) : recommendHerbName.length >= 1 && ((recommendQuery.data?.recommendations ?? []) as unknown[])?.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-xs text-[var(--text-secondary,#6E6E73)]">
                    {t('pages.database.graph.analytics.similarLead')} "<strong>{recommendQuery.data.target_herb || recommendHerbName}</strong>"
                    {t('pages.database.graph.analytics.similarTail')}
                  </p>
                  {((recommendQuery.data?.recommendations ?? []) as GraphRecommendNode[]).map((rec, i) => (
                    <div
                      key={i}
                      className="flex items-center gap-[var(--space-apple-sm)] p-2 rounded-[var(--radius-Apple-sm)] bg-gradient-to-r from-success-50 to-success-50 dark:from-success-950/20 dark:to-success-950/20 border border-[var(--color-success)]/30 dark:border-success-900/30"
                    >
                      <span className="w-6 h-6 rounded-[var(--radius-pill)] bg-[var(--color-success-container)] dark:bg-[var(--color-success-container)] flex items-center justify-center text-xs font-bold text-[var(--color-success-text)]">
                        {i + 1}
                      </span>
                      <div className="flex-1 min-w-0">
                        <span
                          className="font-medium text-sm cursor-pointer hover:text-[var(--color-primary-text)]"
                           role="button" tabIndex={0} onClick={() => setSelectedNode(rec.herb_name)}
                        >
                          {rec.herb_name}
                        </span>
                        <div className="flex gap-2 mt-0.5">
                          <span className="text-xs text-[var(--text-muted,#9A9A9F)]">
                            {t('pages.database.graph.analytics.combinedScore')}{' '}
                            <strong className="text-[var(--color-success-text)]">
                              {(rec.combined_score ?? rec.similarity_score ?? rec.score ?? 0).toFixed(3)}
                            </strong>
                          </span>
                          {rec.shared_compounds != null && (
                            <span className="text-xs text-[var(--text-muted,#9A9A9F)]">{t('pages.database.graph.analytics.sharedCompounds', { count: rec.shared_compounds })}</span>
                          )}
                          {rec.shared_targets != null && (
                            <span className="text-xs text-[var(--color-info-text)]">{t('pages.database.graph.analytics.sharedTargets', { count: rec.shared_targets })}</span>
                          )}
                        </div>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="shrink-0"
                        onClick={() => setSelectedNode(rec.herb_name)}
                      >
                        {t('pages.database.graph.actions.view')}
                      </Button>
                    </div>
                  ))}
                </div>
              ) : recommendHerbName.length >= 1 ? (
                <p className="text-center text-xs text-[var(--text-muted,#9A9A9F)] py-[var(--space-apple-lg)]">{t('pages.database.graph.analytics.noSimilar')}</p>
              ) : (
                <p className="text-center text-xs text-[var(--text-muted,#9A9A9F)] py-[var(--space-apple-lg)]">{t('pages.database.graph.analytics.recommendStart')}</p>
              )}
            </div>
          )}
        </div>
      )}

      {/* ═════ 图谱内类型过滤栏 ═════ */}
      {graphData && activeView === 'graph' && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-[var(--text-muted,#9A9A9F)] mr-1">{t('pages.database.graph.filter.label')}</span>
          {Object.keys(NODE_TYPE_BADGE).map((type) => {
            const isActive = filteredTypes.has(type);
            return (
              <button
                key={type}
                onClick={() => toggleTypeFilter(type)}
                className={`flex items-center gap-1 px-2 py-1 min-h-[44px] rounded-[var(--radius-pill)] text-xs font-medium transition-all border ${
                  isActive
                    ? 'border-[var(--color-primary)]/40 bg-[var(--color-primary-container)] text-[var(--color-primary-text)] dark:border-[var(--color-primary)] dark:bg-[var(--color-primary-container)] dark:text-[var(--color-primary-text)]'
                    : 'border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-muted,#9A9A9F)] hover:border-[var(--border-color)] dark:bg-[var(--bg-tertiary)]'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-[var(--radius-pill)] ${isActive ? 'bg-current opacity-100' : 'opacity-50'}`}
                  style={{ background: isActive ? undefined : undefined }}
                />
                {nodeTypeLabel(type)}
              </button>
            );
          })}
          {filteredTypes.size > 0 && (
            <button onClick={clearFilters} className="text-xs text-[var(--color-primary-text)] hover:text-[var(--color-primary-text)] ml-1">
              {t('pages.database.graph.filter.clearAll')}
            </button>
          )}
        </div>
      )}

      {/* ═════ 搜索结果标签 ═════ */}
      {searchQuery.data && searchQuery.data.items.length > 0 && (
        <Card className="p-[var(--space-apple-md)] animate-fade-in">
          <div className="flex items-center justify-between mb-[var(--space-apple-sm)]">
            <h3 className="text-sm font-medium text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)]">
              {t('pages.database.graph.searchResults', { count: searchQuery.data.total })}
            </h3>
            {compareMode && <span className="text-xs text-[var(--text-muted,#9A9A9F)]">{t('pages.database.graph.compare.selected', { count: compareNodes.length })}</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            {searchQuery.data.items.slice(0, 50).map((node: any, idx: number) => (
              <button
                key={idx}
                onClick={() => (compareMode ? handleAddCompare(node.node_label) : setSelectedNode(node.node_label))}
                className="hover:scale-105 transition-transform duration-150"
              >
                <Badge
                  variant={NODE_TYPE_BADGE[node.node_type as string] || 'neutral'}
                  size="md"
                  className={compareMode && compareNodes.includes(node.node_label) ? 'ring-2 ring-[var(--color-primary)]' : ''}
                >
                  {node.node_label}
                  <span className="ml-1.5 opacity-60 text-xs">
                    {nodeTypeLabel(node.node_type as string)}
                  </span>
                </Badge>
              </button>
            ))}
          </div>
        </Card>
      )}

      {/* ═════ 主图谱区域 ═════ */}
      {(selectedNode || ((!keyword || keyword.length === 0) && (!selectedNode || selectedNode === '__full__'))) && (
        <Card className="p-5 animate-fade-in">
          {/* 标题栏 */}
          {selectedNode && selectedNode !== '__full__' ? (
            <div className="flex items-center justify-between mb-[var(--space-apple-sm)]">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-lg text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))]">{selectedNode}</h3>
                <span className="text-[var(--text-muted,#9A9A9F)] text-sm">— {t('pages.database.graph.relationNetwork')}</span>
                <Badge variant="neutral" size="sm">
                  {t('pages.database.graph.depthBadge', { depth: nodeDepth })}
                </Badge>
                {graphData?.stats?.nodes && (
                  <span className="text-xs text-[var(--text-muted,#9A9A9F)]">
                    {t('pages.database.graph.nodesEdges', { nodes: graphData.stats.nodes, edges: graphData.stats.edges })}
                  </span>
                )}
              </div>
              <div className="flex gap-2">
                <Button
                  variant='secondary'
                  size="sm"
                  onClick={() => handleAddCompare(selectedNode)}
                  disabled={compareNodes.length >= 4}
                >
                  {t('pages.database.graph.compare.add')}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setSelectedNode(null)}>
                  {t('pages.database.graph.actions.close')}
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between mb-[var(--space-apple-sm)]">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-lg text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))]">{t('pages.database.graph.globalGraph')}</h3>
                {fullGraphQuery.data?.mode === 'full' && (
                  <Badge variant="success" size="sm">
                    {t('pages.database.graph.fullMode')}
                  </Badge>
                )}
              </div>
              <div className="flex items-center gap-[var(--space-apple-sm)] text-xs text-[var(--text-muted,#9A9A9F)]">
                {graphData?.stats?.nodes && (
                  <>
                    <span>
                      {t('pages.database.graph.common.nodes')}: <strong className="text-[var(--text-primary,#1D1D1F)]">{graphData.stats.nodes}</strong>
                    </span>
                    <span>
                      {t('pages.database.graph.common.edges')}: <strong className="text-[var(--text-primary,#1D1D1F)]">{graphData.stats.edges}</strong>
                    </span>
                    {/* 类型分布 */}
                    {graphData.stats.type_breakdown &&
                      Object.entries(graphData.stats.type_breakdown).map(([type, count]) => (
                        <span key={type}>
                          {nodeTypeLabel(type)}: <strong>{count}</strong>
                        </span>
                      ))}
                  </>
                )}
              </div>
            </div>
          )}

          {/* 加载态 */}
          {isLoadingGlobal && !graphData ? (
            <div className="flex flex-col items-center justify-center h-80 text-[var(--text-muted,#9A9A9F)]">
              <Loader2 className="w-8 h-8 animate-spin text-[var(--color-primary-text)] mb-[var(--space-apple-sm)]" />
              <p className="text-sm">{t('pages.database.graph.loading.building')}</p>
              <p className="text-xs mt-1 opacity-60">{t('pages.database.graph.loading.firstLoad')}</p>
            </div>
          ) : graphData?.nodes && graphData.nodes.length > 0 ? (
            /* 图谱或表格视图 */
            activeView === 'graph' ? (
              <KnowledgeGraph
                nodes={graphData.nodes}
                edges={graphData.edges}
                height={selectedNode && selectedNode !== '__full__' ? 420 : 520}
                onNodeClick={(node) => {
                  if (compareMode) {
                    handleAddCompare(node.label);
                  } else {
                    setSelectedNode(node.label);
                  }
                }}
                layout={graphLayout}
                highlightPath={highlightPath}
                isLoading={isLoadingGlobal}
              />
            ) : (
              <div className="overflow-x-auto max-h-[480px]">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-[var(--bg-secondary)]/90 dark:bg-[var(--bg-secondary)]/90 backdrop-blur-sm z-10">
                    <tr className="border-b border-[var(--border-subtle,rgba(0,0,0,0.06))]">
                      <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-left text-xs font-semibold text-[var(--text-muted,#9A9A9F)] uppercase tracking-wider">
                        {t('pages.database.graph.table.source')}
                      </th>
                      <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-left text-xs font-semibold text-[var(--text-muted,#9A9A9F)] uppercase tracking-wider">
                        {t('pages.database.graph.table.relation')}
                      </th>
                      <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-left text-xs font-semibold text-[var(--text-muted,#9A9A9F)] uppercase tracking-wider">
                        {t('pages.database.graph.table.target')}
                      </th>
                      <th scope="col"
                        className="px-[var(--space-apple-sm)] py-2 text-left text-xs font-semibold text-[var(--text-muted,#9A9A9F)] uppercase tracking-wider cursor-pointer hover:text-[var(--text-primary,#1D1D1F)] select-none"
                        onClick={() => toggleRelSort('strength')}
                      >
                        {t('pages.database.graph.table.strength')}
                        {relSortField === 'strength' &&
                          (relSortDir === 'asc' ? (
                            <ChevronUp className="w-3 h-3 inline ml-1" />
                          ) : (
                            <ChevronDown className="w-3 h-3 inline ml-1" />
                          ))}
                      </th>
                      <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-left text-xs font-semibold text-[var(--text-muted,#9A9A9F)] uppercase tracking-wider">
                        {t('pages.database.graph.table.basis')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[rgba(148,163,184,0.06)]">
                    {graphData.edges
                      .slice()
                      .sort((a: any, b: any) =>
                        relSortDir === 'asc'
                          ? (a[relSortField] ?? 0) - (b[relSortField] ?? 0)
                          : (b[relSortField] ?? 0) - (a[relSortField] ?? 0),
                      )
                      .map((edge: any, i: number) => (
                        <tr
                          key={i}
                          className="hover:bg-[var(--bg-tertiary)]/60 dark:hover:bg-[var(--bg-tertiary)]/30 transition-colors cursor-pointer"
                          onClick={() => setSelectedNode(edge.target)}
                        >
                          <td className="px-[var(--space-apple-sm)] py-2.5">
                            <Badge
                              variant={
                                NODE_TYPE_BADGE[graphData.nodes.find((n: any) => n.id === edge.source)?.type || ''] ||
                                'neutral'
                              }
                              size="sm"
                            >
                              {edge.source}
                            </Badge>
                          </td>
                          <td className="px-[var(--space-apple-sm)] py-2.5">
                            <Badge
                              variant={
                                edge.type === 'synergy'
                                  ? 'success'
                                  : edge.type === 'antagonism'
                                    ? 'danger'
                                    : edge.type === 'contains'
                                      ? 'info'
                                      : edge.type === 'treats'
                                        ? 'danger'
                                        : edge.type === 'targets'
                                          ? 'warning'
                                          : 'neutral'
                              }
                              size="sm"
                            >
                              {edge.type}
                            </Badge>
                          </td>
                          <td className="px-[var(--space-apple-sm)] py-2.5">
                            <Badge
                              variant={
                                NODE_TYPE_BADGE[graphData.nodes.find((n: any) => n.id === edge.target)?.type || ''] ||
                                'neutral'
                              }
                              size="sm"
                            >
                              {edge.target}
                            </Badge>
                          </td>
                          <td className="px-[var(--space-apple-sm)] py-2.5 font-mono text-xs">
                            {edge.strength != null ? `${(edge.strength * 100).toFixed(1)}%` : '-'}
                          </td>
                          <td className="px-[var(--space-apple-sm)] py-2.5 text-xs text-[var(--text-muted,#9A9A9F)] whitespace-nowrap">
                            <span className="inline-block max-w-[200px] truncate align-bottom" title={edge.label || edge.basis || '-'}>{edge.label || edge.basis || '-'}</span>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )
          ) : (
            /* 空状态 */
            <div className="flex flex-col items-center justify-center h-64 text-[var(--text-muted,#9A9A9F)]">
              <Network className="w-12 h-12 mb-[var(--space-apple-sm)] opacity-20" />
              <p className="text-sm font-medium">{t('pages.database.graph.empty.noGraph')}</p>
              <p className="text-xs mt-1 opacity-60">{t('pages.database.graph.empty.noGraphHint')}</p>
              {(keyword || filteredTypes.size > 0) && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-[var(--space-apple-sm)]"
                  onClick={() => {
                    setKeyword('');
                    clearFilters();
                  }}
                >
                  {t('pages.database.graph.empty.showFull')}
                </Button>
              )}
            </div>
          )}
        </Card>
      )}

      {/* ═════ 对比面板 ═════ */}
      {compareMode && compareNodes.length > 0 && (
        <Card className="p-5 animate-fade-in">
          <div className="flex items-center justify-between mb-[var(--space-apple-md)]">
            <h3 className="font-bold text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))] flex items-center gap-2">
              <ArrowLeftRight className="w-4 h-4 text-[var(--color-primary-text)]" />
              {t('pages.database.graph.compare.panelTitle', { count: compareNodes.length })}
            </h3>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setCompareMode(false);
                setCompareNodes([]);
              }}
            >
              <X className="w-3.5 h-3.5 mr-1" />
              {t('pages.database.graph.compare.close')}
            </Button>
          </div>
          <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-4 gap-4">
            {compareNodes.map((label, idx) => {
              // 从当前图谱数据中找到该节点的信息
              const node = graphData?.nodes.find((n: any) => n.label === label);
              const relatedEdges = graphData?.edges.filter((e: any) => e.source === label || e.target === label) ?? [];

              return (
                <div
                  key={idx}
                  className="relative bg-[var(--bg-tertiary)]/60 rounded-[var(--radius-Apple-md)] p-[var(--space-apple-md)] border border-[var(--border-color)]"
                >
                  <button
                    onClick={() => handleRemoveCompare(idx)}
                    className="absolute top-2 right-2 text-[var(--text-muted,#9A9A9F)] hover:text-[var(--color-error-text)] transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>

                  <div className="flex items-start gap-2 mb-[var(--space-apple-sm)] pr-5">
                    <Badge variant={NODE_TYPE_BADGE[node?.type || ''] || 'neutral'} size="md" className="shrink-0">
                      {label}
                    </Badge>
                  </div>

                  {node ? (
                    <div className="space-y-2 text-xs">
                      <div className="flex justify-between">
                        <span className="text-[var(--text-muted,#9A9A9F)]">{t('pages.database.graph.common.type')}</span>
                        <span className="font-medium">{nodeTypeLabel(node.type)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[var(--text-muted,#9A9A9F)]">{t('pages.database.graph.compare.relatedCount')}</span>
                        <span className="font-mono font-bold text-[var(--color-primary-text)]">{relatedEdges.length}</span>
                      </div>

                      {/* 属性展示 */}
                      {node.properties &&
                        Object.entries(node.properties)
                          .slice(0, 6)
                          .map(([k, v]) => (
                            <div key={k} className="flex justify-between">
                              <span className="text-[var(--text-muted,#9A9A9F)] truncate max-w-[80px]" title={k}>
                                {k}
                              </span>
                              <span className="font-mono text-right truncate max-w-[120px]" title={String(v)}>
                                {typeof v === 'number' ? (Number.isInteger(v) ? v : v.toFixed(2)) : String(v)}
                              </span>
                            </div>
                          ))}

                      {/* 关联关系摘要 */}
                      {relatedEdges.length > 0 && (
                        <div className="pt-2 border-t border-[var(--border-color)]">
                          <div className="text-xs text-[var(--text-muted,#9A9A9F)] mb-1 font-semibold">{t('pages.database.graph.compare.relatedNodes')}</div>
                          <div className="flex flex-wrap gap-1">
                            {relatedEdges.slice(0, 8).map((e: any, ei: number) => (
                              <Badge key={ei} variant="neutral" size="sm" className="text-xs">
                                {e.source === label ? e.target : e.source}
                                <span className="ml-1 opacity-50 text-xs">{e.type}</span>
                              </Badge>
                            ))}
                            {relatedEdges.length > 8 && (
                              <span className="text-xs text-[var(--text-muted,#9A9A9F)] self-center">+{relatedEdges.length - 8}</span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--text-muted,#9A9A9F)]">{t('pages.database.graph.compare.notInView')}</p>
                  )}

                  {/* 快捷操作 */}
                  <div className="mt-[var(--space-apple-sm)] pt-3 border-t border-[var(--border-color)]">
                    <Button variant="ghost" size="sm" className="w-full text-xs" onClick={() => setSelectedNode(label)}>
                      {t('pages.database.graph.compare.viewDetail')}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 添加更多节点提示 */}
          {compareNodes.length < 4 && (
            <div className="mt-[var(--space-apple-sm)] text-center">
              <p className="text-xs text-[var(--text-muted,#9A9A9F)]">
                {t('pages.database.graph.compare.addMore', { count: 4 - compareNodes.length })}
              </p>
            </div>
          )}
        </Card>
      )}

      {/* ═════ 路径发现工具 ═════ */}
      {showPathTool && (
        <Card className="p-5 animate-fade-in">
          <h3 className="font-bold text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))] mb-[var(--space-apple-sm)] flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-[var(--color-primary-text)]" />
            {t('pages.database.graph.path.heading')}
          </h3>
          <p className="text-xs text-[var(--text-muted,#9A9A9F)] mb-[var(--space-apple-sm)]">{t('pages.database.graph.path.description')}</p>

          <div className="flex flex-wrap items-end gap-[var(--space-apple-sm)]">
            <div className="flex-1 min-w-[160px]">
              <label className="block text-xs text-[var(--text-muted,#9A9A9F)] mb-1 font-medium">{t('pages.database.graph.path.source')}</label>
              <Input value={pathSource} onChange={(e) => setPathSource(e.target.value)} placeholder={t('pages.database.graph.path.sourcePlaceholder')} />
            </div>

            <ArrowLeftRight className="w-5 h-5 text-[var(--text-muted,#9A9A9F)] mb-2 shrink-0" />

            <div className="flex-1 min-w-[160px]">
              <label className="block text-xs text-[var(--text-muted,#9A9A9F)] mb-1 font-medium">{t('pages.database.graph.path.target')}</label>
              <Input value={pathTarget} onChange={(e) => setPathTarget(e.target.value)} placeholder={t('pages.database.graph.path.targetPlaceholder')} />
            </div>

            <Button
              size="sm"
              disabled={!pathSource || !pathTarget || pathSource === pathTarget || pathQuery.isFetching}
              onClick={() => {
                if (pathSource && pathTarget) pathQuery.refetch();
              }}
            >
              {pathQuery.isFetching ? t('pages.database.graph.path.searching') : t('pages.database.graph.path.search')}
            </Button>
          </div>

          {/* 路径结果 */}
          {pathQuery.isLoading && (
            <div className="flex items-center gap-2 mt-[var(--space-apple-md)] text-sm text-[var(--text-muted,#9A9A9F)]">
              <Loader2 className="w-4 h-4 animate-spin" /> {t('pages.database.graph.path.searchingPath')}
            </div>
          )}

          {pathQuery.data && (
            <div className="mt-[var(--space-apple-md)]">
              {pathQuery.data.found ? (
                <div>
                  <p className="text-sm text-[var(--color-success-text)] dark:text-[var(--color-success-text)] mb-[var(--space-apple-sm)] font-medium">
                    {t('pages.database.graph.path.found', { count: pathQuery.data.length })}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="primary" size="md">
                      {pathQuery.data.source}
                    </Badge>
                    {pathQuery.data.path.map((step: any, idx: number) => (
                      <span key={idx} className="flex items-center gap-1.5">
                        <ChevronRight className="w-4 h-4 text-[var(--text-muted,#9A9A9F)]" />
                        <div className="text-center">
                          <Badge
                            variant={
                              step.relation?.includes('contains')
                                ? 'info'
                                : step.relation?.includes('treats')
                                  ? 'danger'
                                  : step.relation?.includes('targets')
                                    ? 'warning'
                                    : step.relation?.includes('synergy')
                                      ? 'success'
                                      : step.relation?.includes('antagonism')
                                        ? 'danger'
                                        : 'neutral'
                            }
                            size="md"
                          >
                            {step.node}
                          </Badge>
                          <div className="text-xs text-[var(--text-muted,#9A9A9F)] mt-0.5">{step.relation}</div>
                        </div>
                      </span>
                    ))}
                    <ChevronRight className="w-4 h-4 text-[var(--text-muted,#9A9A9F)]" />
                    <Badge variant="primary" size="md">
                      {pathQuery.data.target}
                    </Badge>
                  </div>
                </div>
              ) : (
                <div className="text-center py-4 text-sm text-[var(--text-muted,#9A9A9F)]">
                  <p>{pathQuery.data.message || t('pages.database.graph.path.notFound')}</p>
                  <p className="text-xs mt-1">{t('pages.database.graph.path.notFoundHint')}</p>
                </div>
              )}
            </div>
          )}
        </Card>
      )}

      {/* ═════ 化合物-靶点-疾病 路径详情 ═════ */}
      {selectedNode &&
        selectedNode !== '__full__' &&
        herbPathQuery.data?.compounds &&
        herbPathQuery.data.compounds.length > 0 && (
          <Card className="p-5 animate-fade-in">
            <h3 className="font-bold text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))] mb-[var(--space-apple-md)] flex items-center gap-2">
              <ChevronRight className="w-4 h-4 text-[var(--color-primary-text)]" />
              {selectedNode} — {t('pages.database.graph.herbPath.heading')}
            </h3>
            <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-[var(--space-apple-sm)]">
              {herbPathQuery.data.compounds.map((comp: any, i: number) => (
                <div
                  key={i}
                  className="bg-[var(--color-secondary-container)]/60 dark:bg-[var(--color-secondary-container)]/20 rounded-[var(--radius-Apple-md)] p-[var(--space-apple-md)] text-sm border border-[var(--color-secondary)]/30 dark:border-secondary-900/30 hover:shadow-md transition-shadow"
                >
                  <div className="flex items-start justify-between">
                    <div className="font-medium text-[var(--color-info-text)] dark:text-[var(--color-info-text)] flex-1">{comp.name}</div>
                    <div className="text-xs font-mono text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] whitespace-nowrap ml-2">
                      OB {comp.ob != null ? Number(comp.ob).toFixed(1) : '-'} | DL{' '}
                      {comp.dl != null ? Number(comp.dl).toFixed(2) : '-'}
                    </div>
                  </div>
                  {comp.related_targets?.length > 0 && (
                    <div className="mt-2">
                      <div className="text-xs text-[var(--text-muted,#9A9A9F)] mb-1 font-semibold uppercase tracking-wider">
                        {t('pages.database.graph.herbPath.targets')}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {comp.related_targets.map((t: string) => (
                          <Badge key={t} variant="warning" size="sm">
                            {t}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}
                  {comp.related_diseases?.length > 0 && (
                    <div className="mt-2">
                      <div className="text-xs text-[var(--text-muted,#9A9A9F)] mb-1 font-semibold uppercase tracking-wider">
                        {t('pages.database.graph.herbPath.diseases')}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {comp.related_diseases.map((d: string) => (
                          <Badge key={d} variant="danger" size="sm">
                            {d}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}
                  {comp.target_count != null && (
                    <div className="mt-1 text-xs text-[var(--text-muted,#9A9A9F)]">{t('pages.database.graph.herbPath.targetCount', { count: comp.target_count })}</div>
                  )}
                </div>
              ))}
            </div>

            {/* 所有靶点 & 疾病汇总 */}
            <div className="mt-[var(--space-apple-md)] grid grid-cols-1 min-[480px]:grid-cols-2 gap-4">
              {herbPathQuery.data.all_targets?.length > 0 && (
                <div>
                  <div className="text-xs text-[var(--text-muted,#9A9A9F)] mb-1 font-semibold uppercase tracking-wider">
                    {t('pages.database.graph.herbPath.allTargets', { count: herbPathQuery.data.all_targets.length })}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {herbPathQuery.data.all_targets.map((t: string) => (
                      <Badge key={t} variant="warning" size="sm">
                        {t}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
              {herbPathQuery.data.all_diseases?.length > 0 && (
                <div>
                  <div className="text-xs text-[var(--text-muted,#9A9A9F)] mb-1 font-semibold uppercase tracking-wider">
                    {t('pages.database.graph.herbPath.allDiseases', { count: herbPathQuery.data.all_diseases.length })}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {herbPathQuery.data.all_diseases.map((d: string) => (
                      <Badge key={d} variant="danger" size="sm">
                        {d}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {herbPathQuery.data.interaction_summary?.length > 0 && (
              <div className="mt-[var(--space-apple-md)] pt-[var(--space-apple-md)] border-t border-[var(--border-color)]">
                <h4 className="text-sm font-medium text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] mb-2 flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5" />
                  {t('pages.database.graph.herbPath.interactionTitle')}
                </h4>
                <div className="flex flex-wrap gap-2">
                  {herbPathQuery.data.interaction_summary.map((inter: any, i: number) => (
                    <Badge key={i} variant={inter.type === 'synergy' ? 'success' : 'danger'} size="md">
                      {inter.partner}
                      <span className="ml-1 text-xs opacity-80">
                        ({inter.type === 'synergy' ? t('pages.database.graph.common.synergy') : t('pages.database.graph.common.antagonism')} {(inter.strength * 100).toFixed(0)}%)
                      </span>
                    </Badge>
                  ))}
                </div>
                {herbPathQuery.data.category && (
                  <p className="text-xs text-[var(--text-muted,#9A9A9F)] mt-2">
                    {t('pages.database.graph.herbPath.categoryEffects', { category: herbPathQuery.data.category, effects: herbPathQuery.data.effects })}
                  </p>
                )}
              </div>
            )}
          </Card>
        )}

      {/* ═════ 配伍关系工具 ═════ */}
      <Card className="p-5">
        <h3 className="font-bold text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))] mb-2 flex items-center gap-2">
          <Layers className="w-4 h-4 text-[var(--color-primary-text)]" />
          {t('pages.database.graph.interaction.heading')}
        </h3>
        <p className="text-xs text-[var(--text-muted,#9A9A9F)] mb-[var(--space-apple-sm)]">{t('pages.database.graph.interaction.description')}</p>
        <Input
          value={interactionHerbs}
          onChange={(e) => setInteractionHerbs(e.target.value)}
          placeholder={t('pages.database.graph.interaction.placeholder')}
        />
        {interactionsQuery.isLoading && (
          <div className="flex items-center gap-2 mt-[var(--space-apple-sm)] text-sm text-[var(--text-muted,#9A9A9F)]">
            <Loader2 className="w-4 h-4 animate-spin" /> {t('pages.database.graph.interaction.querying')}
          </div>
        )}
        {interactionsQuery.data?.edges?.length > 0 && (
          <div className="mt-[var(--space-apple-sm)] space-y-2">
            {interactionsQuery.data.edges.map((edge: any, i: number) => (
              <div
                key={i}
                className={`flex items-center gap-[var(--space-apple-sm)] px-[var(--space-apple-md)] py-[var(--space-apple-md)] rounded-[var(--radius-Apple-md)] text-sm transition-all ${
                  edge.type === 'synergy'
                    ? 'bg-[var(--color-primary-container)]/60 dark:bg-[var(--color-primary-container)]/20 border border-[var(--color-primary)]/30 dark:border-primary-900/30'
                    : 'bg-danger-50/60 dark:bg-danger-950/20 border border-danger-100 dark:border-danger-900/30'
                }`}
              >
                <span className="font-medium text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))]">{edge.source}</span>
                <Badge variant={edge.type === 'synergy' ? 'success' : 'danger'} size="sm">
                  {edge.type === 'synergy' ? t('pages.database.graph.common.synergy') : t('pages.database.graph.common.antagonism')} ({(edge.strength * 100).toFixed(0)}%)
                </Badge>
                <span className="font-medium text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))]">{edge.target}</span>
                {edge.basis && <span className="text-xs text-[var(--text-muted,#9A9A9F)] ml-auto hidden lg:inline">{edge.basis}</span>}

                {/* 点击跳转到该节点 */}
                <button
                  onClick={() => setSelectedNode(edge.source)}
                  className="ml-auto text-xs text-[var(--color-primary-text)] hover:text-[var(--color-primary-text)] shrink-0"
                >
                  {t('pages.database.graph.actions.view')}
                </button>
              </div>
            ))}
          </div>
        )}
        {interactionsQuery.data?.edges?.length === 0 &&
          !interactionsQuery.isLoading &&
          interactionHerbs.includes(',') && (
            <div className="text-center text-[var(--text-muted,#9A9A9F)] py-[var(--space-apple-lg)] text-sm mt-[var(--space-apple-sm)]">
              <Network className="w-8 h-8 mx-auto mb-2 opacity-20" />
              {t('pages.database.graph.interaction.none')}
              <p className="text-xs mt-1">{t('pages.database.graph.interaction.noneHint')}</p>
            </div>
          )}

        {/* 配伍统计 */}
        {statsQuery.data && (
          <div className="mt-[var(--space-apple-sm)] pt-3 border-t border-[var(--border-color)] flex flex-wrap gap-[var(--space-apple-sm)] text-xs text-[var(--text-muted,#9A9A9F)]">
            <span>{t('pages.database.graph.interaction.dbTotal', { count: statsQuery.data.herb_interactions })}</span>
            <span className="text-[var(--color-success-text)]">{t('pages.database.graph.interaction.synergyCount', { count: statsQuery.data.synergy_count })}</span>
            <span className="text-[var(--color-error-text)]">{t('pages.database.graph.interaction.antagonismCount', { count: statsQuery.data.antagonism_count })}</span>
          </div>
        )}
      </Card>
    </div>
  );
}





