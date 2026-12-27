/**
 * 数据库检索页面 — Phase 4 专家级增强版
 * 导入独立的 Tab 组件，提供全局搜索和统计概览
 * 增强：统计卡片趋势、工具栏、搜索历史、快捷键、性能优化、数据导出
 *
 * eslint-disable @typescript-eslint/no-explicit-any,@typescript-eslint/no-unsafe-assignment,@typescript-eslint/no-unsafe-call,@typescript-eslint/no-unsafe-member-access,@typescript-eslint/no-unsafe-return,@typescript-eslint/strict-boolean-expressions,@typescript-eslint/prefer-nullish-coalescing,react-hooks/set-state-in-effect
 */
/* eslint-disable @typescript-eslint/no-explicit-any,react-hooks/set-state-in-effect */
import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { databaseApi } from '@/api/database';
import { complianceApi } from '@/api/compliance';
import { Badge, Tabs, TabsList, TabsTrigger, TabsContent, useToast, Button } from '@/components/ui';
import {
  Search,
  BarChart3,
  Activity,
  Database,
  Zap,
  Layers,
  RefreshCw,
  Download,
  Keyboard,
  X,
  ShoppingBag,
  LayoutDashboard,
  ChevronDown,
  Filter,
  History,
  Printer,
  Share2,
  ShieldCheck,
  Leaf,
  Dna,
  GitBranch,
  FlaskConical,
} from 'lucide-react';

// ─── 模块化 Tab 组件 ───
import HerbsTab from './tabs/HerbsTab';
import PeptidesTab from './tabs/PeptidesTab';
import GraphTab from './tabs/GraphTab';
import HomologyTab from './tabs/HomologyTab';
import IngredientsTab from './tabs/IngredientsTab';
import DataManagementTab from './tabs/DataManagementTab';
import FoodMaterialSearchPanel from './tabs/FoodMaterialSearchPanel';
import RetailProductSearchPanel from './tabs/RetailProductSearchPanel';
import SearchAnalyticsDashboard from './tabs/SearchAnalyticsDashboard';
import ExtDatabaseTab from './tabs/ExtDatabaseTab';

// ─── Phase 4 实时仪表盘 ───
import DashboardOverview from './DashboardOverview';


// ─── 常量配置 ───
const PIE_COLORS = [
  'var(--color-primary-600, var(--color-primary-500))',
  'var(--color-info-600, var(--color-secondary-500))',
  'var(--color-warning-600, #B45309)',
  'var(--color-danger-600, #B91C1C)',
  'var(--color-accent-600, var(--color-accent-500))',
  'var(--color-info-600, var(--color-info-600))',
  'var(--color-success-500, var(--color-primary-400))',
  'var(--color-warning-500, #D97706)',
];

const NODE_TYPE_BADGE: Record<string, 'primary' | 'info' | 'warning' | 'danger' | 'neutral'> = {
  herb: 'primary',
  compound: 'info',
  target: 'warning',
  disease: 'danger',
};
// 知识图谱节点类型 → i18n key（在组件内用 t() 解析，模块级无法直接调用 t）
const NODE_TYPE_LABEL_KEY: Record<string, string> = {
  herb: 'graphNodeHerb',
  compound: 'graphNodeCompound',
  target: 'graphNodeTarget',
  disease: 'graphNodeDisease',
};

// ─── 类型定义 ───
type DbTab = 'dashboard' | 'herbs' | 'peptides' | 'graph' | 'homology' | 'ingredients' | 'food_materials' | 'retail_products' | 'analytics' | 'sync' | 'ext';
interface SearchHistoryItem { query: string; timestamp: number; }
interface CategoryData { name: string; value: number; fill: string; foodHomology?: number; }
const STORAGE_KEY_SEARCH_HISTORY = 'rmfood_search_history';
const STORAGE_KEY_TODAY_QUERIES = 'rmfood_today_queries';
const MAX_SEARCH_HISTORY = 10;
const SEARCH_DEBOUNCE_MS = 300;

interface UnifiedSearchResults {
  herbs: { id: number; name_cn: string; name_latin: string | null; category: string | null }[];
  peptides: { id: number; sequence: string; source_protein: string | null; activity_type: string | null }[];
  graph: { node_label: string; node_type: string }[];
  total: number;
}
export default function DatabasePage() {
  const { t } = useTranslation()
  const [tab, setTab] = useState<DbTab>('dashboard');
  const [searchInput, setSearchInput] = useState('');
  const [pendingHerbName, setPendingHerbName] = useState<string | null>(null);
  const [pendingPeptideSequence, setPendingPeptideSequence] = useState<string | null>(null);
  const [globalResults, setGlobalResults] = useState<UnifiedSearchResults | null>(null);
  const [showGlobalResults, setShowGlobalResults] = useState(false);
  const [dataSource, setDataSource] = useState<'database' | 'fallback' | 'error' | 'loading'>('loading');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [isAuthError, setIsAuthError] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showQuickActions, setShowQuickActions] = useState(false);
  const [searchHistory, setSearchHistory] = useState<SearchHistoryItem[]>([]);
  const [showSearchHistory, setShowSearchHistory] = useState(false);
  const [todayQueries, setTodayQueries] = useState<number>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY_TODAY_QUERIES);
      const parsed = stored ? JSON.parse(stored) : { date: new Date().toDateString(), count: 0 };
      if (parsed.date === new Date().toDateString()) return parsed.count;
      return 0;
    } catch {
      return 0;
    }
  });
  const searchRef = useRef<HTMLDivElement>(null);
  const quickActionsRef = useRef<HTMLDivElement>(null);
  const shortcutsRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();
  const toast = useToast();

  // 加载搜索历史
  useEffect(() => {
    try {
      const history = localStorage.getItem(STORAGE_KEY_SEARCH_HISTORY);
      if (history) setSearchHistory(JSON.parse(history));
    } catch { /* 忽略本地存储读取错误 */ }
  }, []);

  // 保存搜索历史
  const saveToSearchHistory = useCallback((query: string) => {
    if (!query.trim()) return;

    setSearchHistory((prev) => {
      const filtered = prev.filter((item) => item.query !== query);
      const newItem = { query: query.trim(), timestamp: Date.now() };
      const updated = [newItem, ...filtered].slice(0, MAX_SEARCH_HISTORY);

      try {
        localStorage.setItem(STORAGE_KEY_SEARCH_HISTORY, JSON.stringify(updated));
      } catch { /* 忽略本地存储写入错误 */ }

      return updated;
    });

    // 更新今日查询次数
    setTodayQueries((prev) => {
      const newCount = prev + 1;
      try {
        localStorage.setItem(
          STORAGE_KEY_TODAY_QUERIES,
          JSON.stringify({
            date: new Date().toDateString(),
            count: newCount,
          }),
        );
      } catch { /* 忽略本地存储写入错误 */ }
      return newCount;
    });
  }, []);

  const syncStatsQuery = useQuery({
    queryKey: ['db-sync-stats'],
    queryFn: () => databaseApi.getSyncStats(),
  });

  

  useEffect(() => {
    if (syncStatsQuery.isSuccess) {
      setDataSource('database');
    }
    if (syncStatsQuery.isError) {
      const err: any = syncStatsQuery.error;
      const status = err?.response?.status;
      if (status === 401 || status === 403) {
        setDataSource('error');
        setIsAuthError(true);
        setErrorMessage(t('pages.database.authFailed', { status }));
      } else if (!err?.response || (status >= 500 && status < 600)) {
        setDataSource('fallback');
        setIsAuthError(false);
        setErrorMessage('');
      } else {
        setDataSource('error');
        setIsAuthError(false);
        setErrorMessage(err?.message || t('pages.database.dataLoadFailed'));
      }
    }
  }, [syncStatsQuery.isSuccess, syncStatsQuery.isError, syncStatsQuery.error, t]);

  

  // ─── 数据派生变量\uff08必须在回调函数之前声明，避免 TDZ 错误\uff09────
  const stats = syncStatsQuery.data as Record<string, any> | undefined;
  // 药材分类数据\uff08独立API获取，更准确\uff09
  const categoryQuery = useQuery({
    queryKey: ['db-herb-categories'],
    queryFn: () => databaseApi.getCategories(),
    staleTime: 5 * 60 * 1000,
  });

  // 活性肽类型数据\uff08独立API获取，更准确\uff09
  const activityQuery = useQuery({
    queryKey: ['db-peptide-activity-types'],
    queryFn: () => databaseApi.getActivityTypes(),
    staleTime: 5 * 60 * 1000,
  });

  const herbCount = stats?.tcmsp?.total_herbs ?? 0;
  const peptideCount = stats?.dfbp?.total_peptides ?? 0;
  const graphNodes = stats?.knowledge_graph ?? { total_herbs: 0, total_compounds: 0, total_targets: 0 };
  // 药食同源合规API\uff08获取官方106\u79cd目录\uff09
  const homologyComplianceQuery = useQuery({
    queryKey: ['db-homology-compliance'],
    queryFn: () => complianceApi.getFoodHomology(),
    staleTime: 5 * 60 * 1000,
  });

  const homologyCount = homologyComplianceQuery.data?.data?.count ?? stats?.tcmsp?.food_homology_count ?? 0;

  // 药材分类数据\uff08饼图\uff09
  const categoryData = useMemo((): CategoryData[] => {
    const raw = categoryQuery.data?.categories;
    if (!raw || raw.length === 0) return [];
    return raw.slice(0, 8).map((c, i) => ({
      name: c.category,
      value: typeof c.count === 'number' ? c.count : 0,
      fill: PIE_COLORS[i % PIE_COLORS.length],
    }));
  }, [categoryQuery.data]);

  // 药食同源总数
  const _totalFoodHomology = categoryQuery.data?.total_food_homology ?? 0;

  // 活性类型数据\uff08柱状图\uff09
  const activityData = useMemo(() => {
    const raw = activityQuery.data?.activity_types;
    if (!raw || raw.length === 0) return [];
    const sorted = [...raw].sort((a, b) => (b.count ?? 0) - (a.count ?? 0));
    const threshold = 10;
    const displayed = sorted.filter((item) => (item.count ?? 0) >= threshold);
    const others = sorted.filter((item) => (item.count ?? 0) < threshold);
    const totalOthers = others.reduce((s, item) => s + (typeof item.count === 'number' ? item.count : 0), 0);
    const result: { name: string; count: number; fill: string }[] = displayed.map((item, i) => ({
      name: item.type_cn || item.type_en || '',
      count: typeof item.count === 'number' ? item.count : 0,
      fill: PIE_COLORS[i % PIE_COLORS.length],
    }));
    if (others.length > 0) {
      result.push({
        name: `\u5176\u4ed6\u6d3b\u6027\u7c7b\u578b\uff08${others.length}\u79cd\uff09`,
        count: totalOthers,
        fill: PIE_COLORS[displayed.length % PIE_COLORS.length],
      });
    }
    return result;
  }, [activityQuery.data]);

  

  // 全局搜索防抖 + 自动补全\uff08可配置化\uff09
  const [searchTimer, setSearchTimer] = useState<ReturnType<typeof setTimeout> | null>(null);
  const [suggestions, setSuggestions] = useState<{ label: string; sublabel?: string }[] | null>(null);
  const [, setSuggestionsLoading] = useState(false);

  const handleGlobalSearch = useCallback(
    (keyword: string) => {
      if (searchTimer) clearTimeout(searchTimer);
      if (!keyword.trim()) {
        setGlobalResults(null);
        setShowGlobalResults(false);
        setSuggestions(null);
        return;
      }

      // 触发自动补全 (直接调用 API, 不使用 disabled query)
      if (keyword.length >= 1) {
        setSuggestionsLoading(true);
        databaseApi
          .getSearchSuggestions(keyword, 5)
          .then((data: any) => {
            /* 归一化：真实后端返回 { herbs:[{label,sublabel,...}], peptides:[...] }，
               Mock/降级可能返回扁平数组。统一映射为 { label, sublabel }，
               并合并 herbs+peptides（原先只取 herbs，肽类建议在有药材命中时被丢弃）。 */
            const raw: any[] = Array.isArray(data)
              ? data
              : [...(data?.herbs ?? []), ...(data?.peptides ?? [])];
            const items = raw
              .slice(0, 5)
              .map((it: any) => ({
                label: it?.label ?? it?.name_cn ?? it?.sequence ?? '',
                sublabel: it?.sublabel ?? it?.name_latin ?? it?.source_protein,
              }))
              .filter((it: { label: string }) => it.label);
            setSuggestions(items);
          })
          .catch(() => setSuggestions(null))
          .finally(() => setSuggestionsLoading(false));
      }

      const timer = setTimeout(async () => {
        try {
          const raw = await databaseApi.unifiedSearch({ keyword, sources: 'herbs,peptides,graph', limit: 10 });
          // 将后端平铺结果转换为前端期望的分组结构
          const herbs: { id: number; name_cn: string; name_latin: string | null; category: string | null }[] = [];
          const peptides: { id: number; sequence: string; source_protein: string | null; activity_type: string | null }[] = [];
          const graph: { node_label: string; node_type: string }[] = [];
          const items = raw?.results ?? [];
          for (const item of items) {
            if (item.source === 'herb') {
              herbs.push({
                id: item.id,
                name_cn: item.name,
                name_latin: item.name_latin || null,
                category: item.category || null,
              });
            } else if (item.source === 'peptide') {
              peptides.push({
                id: item.id,
                sequence: item.name,
                source_protein: item.extra?.source_protein || null,
                activity_type: item.extra?.activity_type || null,
              });
            } else if (item.source === 'graph') {
              graph.push({
                node_label: item.name,
                node_type: item.category || '',
              });
            }
          }
          setGlobalResults({ herbs, peptides, graph, total: raw?.total ?? items.length });
          setShowGlobalResults(true);
          saveToSearchHistory(keyword);
        } catch (err) {
          const msg = err instanceof Error ? err.message : t('pages.database.searchFailed');
          toast.error(msg);
          setGlobalResults(null);
          setShowGlobalResults(false);
        }
      }, SEARCH_DEBOUNCE_MS);
      setSearchTimer(timer);
    },
    [searchTimer, toast, saveToSearchHistory, t],
  );

  // Enter 键直接跳转到第一个结果
  const handleSearchKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        // 防抖窗口内 globalResults 仍为 null：若有关键词则立即触发一次搜索给出反馈，
        // 避免用户回车后静默无响应（原先直接 return，无 loading、无提示）。
        if (!globalResults) {
          if (searchInput.trim()) {
            handleGlobalSearch(searchInput);
          }
          return;
        }
        const firstHerb = globalResults.herbs?.[0];
        const firstPeptide = globalResults.peptides?.[0];
        const firstGraph = globalResults.graph?.[0];

        // 跳转时把精确关键词/选中项同步给目标 Tab（与点击结果项路径一致），不再清空输入。
        if (firstHerb) {
          setSearchInput(firstHerb.name_cn);
          setPendingHerbName(firstHerb.name_cn);
          setTab('herbs');
          setShowGlobalResults(false);
        } else if (firstPeptide) {
          setSearchInput(firstPeptide.sequence);
          setPendingPeptideSequence(firstPeptide.sequence);
          setTab('peptides');
          setShowGlobalResults(false);
        } else if (firstGraph) {
          setSearchInput(firstGraph.node_label);
          setTab('graph');
          setShowGlobalResults(false);
        }
      }

      // Escape 关闭搜索结果
      if (e.key === 'Escape') {
        setShowGlobalResults(false);
        setShowSearchHistory(false);
      }
    },
    [globalResults, searchInput, handleGlobalSearch],
  );

  // 全局快捷键\uff08Ctrl+K / ? / 1-6 / R / E / /\uff09
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // Ctrl+K 或 Cmd+K 聚焦搜索
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        searchRef.current?.querySelector<HTMLInputElement>('input')?.focus();
        setShowSearchHistory(true);
      }

      // ? 键显示快捷键帮助
      if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const target = e.target as HTMLElement;
        if (target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA') {
          e.preventDefault();
          setShowShortcuts((prev) => !prev);
        }
      }

      // 数字键 1-9 切换 Tab（与快捷键帮助面板 1-9 一致；ext 官方目录不占数字键）
      if (!e.ctrlKey && !e.metaKey && !e.altKey && /^[1-9]$/.test(e.key)) {
        const target = e.target as HTMLElement;
        if (target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA') {
          const tabs: DbTab[] = ['dashboard', 'herbs', 'peptides', 'graph', 'homology', 'ingredients', 'food_materials', 'retail_products', 'analytics', 'sync'];
          const index = parseInt(e.key) - 1;
          if (tabs[index]) {
            setTab(tabs[index]);
          }
        }
      }

      // R 刷新数据
      if (e.key === 'r' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const target = e.target as HTMLElement;
        if (target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA') {
          queryClient.invalidateQueries({ queryKey: ['db-sync-stats'] });
          toast.success(t('pages.database.dataRefreshed'));
        }
      }

      // E 导出数据
      if (e.key === 'e' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const target = e.target as HTMLElement;
        if (target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA') {
          handleExportStats();
        }
      }

      // / 聚焦搜索
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const target = e.target as HTMLElement;
        if (target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA') {
          e.preventDefault();
          searchRef.current?.querySelector<HTMLInputElement>('input')?.focus();
          setShowSearchHistory(true);
        }
      }

      // ESC 关闭所有弹层
      if (e.key === 'Escape') {
        setShowShortcuts(false);
        setShowQuickActions(false);
        setShowSearchHistory(false);
        setShowGlobalResults(false);
      }
    };

    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [queryClient, toast]);

  // 点击外部关闭搜索结果、快捷键面板、快速操作菜单
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setShowGlobalResults(false);
        setShowSearchHistory(false);
      }
      if (shortcutsRef.current && !shortcutsRef.current.contains(e.target as Node)) {
        setShowShortcuts(false);
      }
      if (quickActionsRef.current && !quickActionsRef.current.contains(e.target as Node)) {
        setShowQuickActions(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // 数据导出功能
  function handleExportStats() {
    try {
      const exportData = {
        exportTime: new Date().toISOString(),
        dataSource,
        statistics: {
          herbCount,
          peptideCount,
          graphNodes: {
            total: graphNodes.total_herbs + graphNodes.total_compounds + graphNodes.total_targets,
            herbs: graphNodes.total_herbs,
            compounds: graphNodes.total_compounds,
            targets: graphNodes.total_targets,
          },
          homologyCount,
          interactions: stats?.knowledge_graph?.herb_interactions ?? 0,
          todayQueries,
        },
        categoryData,
        activityData,
        metadata: {
          currentTab: tab,
          generatedBy: 'RMFOOD Database Platform',
          version: '4.0.0',
        },
      };

      const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `database-stats-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      toast.success(t('pages.database.exportSuccess'));
    } catch {
      toast.error(t('pages.database.exportFailed'));
    }
  }

  // 刷新缓存
  const handleRefreshCache = useCallback(async () => {
    try {
      await queryClient.invalidateQueries({ queryKey: ['db-sync-stats'] });
      await queryClient.invalidateQueries({ queryKey: ['db-herbs'] });
      await queryClient.invalidateQueries({ queryKey: ['db-peptides'] });
      toast.success(t('pages.database.cacheRefreshed'));
    } catch {
      toast.error(t('pages.database.cacheRefreshFailed'));
    }
  }, [queryClient, toast]);

  // 数据库健康检查\uff08模拟\uff09
  const handleHealthCheck = useCallback(() => {
    const healthStatus = dataSource === 'database' ? 'healthy' : dataSource === 'fallback' ? 'degraded' : 'unhealthy';

    toast.info(`${t('pages.database.databaseHealthCheck')}: ${healthStatus.toUpperCase()}`);
  }, [dataSource, toast]);

  // 打印/分享报告
  const handlePrintReport = useCallback(() => {
    window.print();
  }, []);

  return (
    <div className="min-h-screen">
      <div className="space-y-[var(--space-apple-md)] max-w-[1600px] mx-auto px-[var(--space-apple-md)] sm:px-6 lg:px-8 py-[var(--space-apple-lg)] animate-page-enter">
      {/* 页面横幅 */}
      <div className="surface-primary rounded-[var(--radius-Apple-md)] p-[var(--space-apple-lg)] shadow-sm">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold leading-snug tracking-tight" style={{ letterSpacing: "-0.015em" }}>{t('pages.database.title')}</h1>
            {/* A-24：补一个屏幕阅读器可见的 h2 作为内容区标题。 */}
            <h2 className="sr-only">{t('pages.database.srSubtitle')}</h2>
            <p className="text-white text-sm mt-1">{t('pages.database.subtitle')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" className="bg-black/15 dark:bg-[var(--bg-secondary)]/10 text-white border-white/30 hover:bg-black/25 dark:hover:bg-[var(--bg-secondary)]/20 hover:text-white" onClick={() => window.print()}>
              <Printer className="w-4 h-4 mr-1.5" />
              {t('pages.database.printReport')}
            </Button>
            <Button variant="outline" size="sm" className="bg-black/15 dark:bg-[var(--bg-secondary)]/10 text-white border-white/30 hover:bg-black/25 dark:hover:bg-[var(--bg-secondary)]/20 hover:text-white" onClick={handleExportStats}>
              <Download className="w-4 h-4 mr-1.5" />
              {t('pages.database.exportData')}
            </Button>
          </div>
        </div>
      </div>

      {/* 顶部工具栏 */}
      <div className="flex flex-wrap items-center justify-end gap-4">
        {/* 右侧：快速操作 + 快捷键帮助 */}
        <div className="flex flex-wrap items-center gap-2">
          {/* 快捷键帮助按钮 */}
          <button
            onClick={() => setShowShortcuts(true)}
            className="flex items-center gap-2 px-[var(--space-apple-md)] py-2.5 min-h-[44px] text-xs font-semibold text-[var(--text-secondary,#334155)] dark:text-[var(--text-disabled,#94a3b8)] bg-[var(--color-neutral-subtle,#f1f5f9)] dark:bg-[var(--bg-tertiary)] rounded-[var(--radius-Apple-sm)] hover:bg-[var(--color-neutral-muted,#e2e8f0)] dark:hover:bg-[var(--bg-secondary)] transition-colors leading-normal tracking-tight"
            title={t('pages.database.shortcutTitle')}
          >
            <Keyboard className="w-4 h-4" />
            <span className="hidden sm:inline">{t('pages.database.shortcuts')}</span>
          </button>

          {/* 快速操作下拉菜单 */}
          <div ref={quickActionsRef} className="relative">
            <button
              onClick={() => setShowQuickActions(!showQuickActions)}
              aria-haspopup="menu"
              aria-expanded={showQuickActions}
              className="flex items-center gap-2 px-[var(--space-apple-md)] py-2.5 min-h-[44px] text-xs font-semibold text-[var(--color-primary)] bg-primary-container hover:bg-primary-container rounded-[var(--radius-Apple-sm)] transition-colors leading-normal tracking-tight"
            >
              {t('pages.database.quickActions')}
              <ChevronDown className={`w-4 h-4 transition-transform ${showQuickActions ? 'rotate-180' : ''}`} />
            </button>

            {showQuickActions && (
              <div role="menu" className="absolute right-0 top-full mt-2 w-56 max-w-[calc(100vw-2rem)] bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-md)] shadow-xl border border-[var(--border-color)] z-[var(--z-dropdown)] animate-micro-in overflow-hidden">
                <div className="p-1.5 space-y-0.5">
                  <button
                    role="menuitem"
                    onClick={() => {
                      handleExportStats();
                      setShowQuickActions(false);
                    }}
                    className="w-full flex items-center gap-[var(--space-apple-sm)] px-[var(--space-apple-md)] py-2.5 text-left text-sm font-normal text-[var(--text-primary,#0f172a)] dark:text-[var(--text-primary,#0f172a)] hover:bg-[var(--color-primary-container)]/60 dark:hover:bg-[var(--color-primary-container)]/20 transition-colors rounded-[var(--radius-Apple-sm)] leading-normal"
                  >
                    <Download className="w-4 h-4 text-[var(--color-secondary-text)]" />
                    {t('pages.database.exportStatistics')}
                    <span className="ml-auto text-xs text-[var(--text-muted,#64748b)] font-normal tabular-nums">E</span>
                  </button>

                  <button
                    role="menuitem"
                    onClick={() => {
                      handleRefreshCache();
                      setShowQuickActions(false);
                    }}
                    className="w-full flex items-center gap-[var(--space-apple-sm)] px-[var(--space-apple-md)] py-2.5 text-left text-sm font-normal text-[var(--text-primary,#0f172a)] dark:text-[var(--text-primary,#0f172a)] hover:bg-[var(--color-primary-container)]/60 dark:hover:bg-[var(--color-success-container)]/20 transition-colors rounded-[var(--radius-Apple-sm)] leading-normal"
                  >
                    <RefreshCw className="w-4 h-4 text-[var(--color-primary-text)]" />
                    {t('pages.database.refreshAllCaches')}
                    <span className="ml-auto text-xs text-[var(--text-muted,#64748b)] font-normal tabular-nums">R</span>
                  </button>

                  <button
                    role="menuitem"
                    onClick={() => {
                      handleHealthCheck();
                      setShowQuickActions(false);
                    }}
                    className="w-full flex items-center gap-[var(--space-apple-sm)] px-[var(--space-apple-md)] py-2.5 text-left text-sm font-normal text-[var(--text-primary,#0f172a)] dark:text-[var(--text-primary,#0f172a)] hover:bg-[var(--color-warning-container)]/60 dark:hover:bg-[var(--color-warning-container)]/20 transition-colors rounded-[var(--radius-Apple-sm)] leading-normal"
                  >
                    <ShieldCheck className="w-4 h-4 text-[var(--color-warning-text)]" />
                    {t('pages.database.databaseHealthCheck')}
                  </button>

                  <div className="border-t border-[var(--border-color)] my-1.5" />

                  <button
                    role="menuitem"
                    onClick={() => {
                      handlePrintReport();
                      setShowQuickActions(false);
                    }}
                    className="w-full flex items-center gap-[var(--space-apple-sm)] px-[var(--space-apple-md)] py-2.5 text-left text-sm font-normal text-[var(--text-primary,#0f172a)] dark:text-[var(--text-primary,#0f172a)] hover:bg-[var(--color-accent-container)]/60 dark:hover:bg-[var(--color-accent-container)]/20 transition-colors rounded-[var(--radius-Apple-sm)] leading-normal"
                  >
                    <Printer className="w-4 h-4 text-[var(--color-accent-text)]" />
                    {t('pages.database.printReport')}
                  </button>

                  <button
                    role="menuitem"
                    onClick={() => {
                      navigator.clipboard?.writeText(window.location.href);
                      toast.success(t('pages.database.linkCopied'));
                      setShowQuickActions(false);
                    }}
                    className="w-full flex items-center gap-[var(--space-apple-sm)] px-[var(--space-apple-md)] py-2.5 text-left text-sm font-normal text-[var(--text-primary,#0f172a)] dark:text-[var(--text-primary,#0f172a)] hover:bg-info-50/60 dark:hover:bg-info-950/20 transition-colors rounded-[var(--radius-Apple-sm)] leading-normal"
                  >
                    <Share2 className="w-4 h-4 text-info-600" />
                    {t('pages.database.shareThisPage')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 数据源状态指示器 */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 text-xs font-normal leading-normal">
          {syncStatsQuery.isLoading && (
            <div className="flex items-center gap-2 px-[var(--space-apple-md)] py-2.5 bg-[var(--color-secondary-container)] dark:bg-[var(--color-secondary-container)]/30 text-[var(--color-secondary-text)] dark:text-[var(--color-secondary-text)] rounded-[var(--radius-Apple-sm)] border border-[var(--color-secondary-border)] dark:border-[var(--color-secondary)]">
              <div className="w-2 h-2 bg-[var(--color-secondary-container)] rounded-[var(--radius-pill)] animate-pulse" />
              <span className="text-xs font-normal leading-normal">{t('pages.database.connectingDb')}</span>
            </div>
          )}
          {dataSource === 'database' && !syncStatsQuery.isLoading && (
            <div className="flex items-center gap-2 px-[var(--space-apple-md)] py-2.5 bg-[var(--color-primary-container)] dark:bg-[var(--color-success-container)]/30 text-[var(--color-primary-text)] rounded-[var(--radius-Apple-sm)] border border-[var(--color-success-border)] dark:border-[var(--color-success)]">
              <Database className="w-4 h-4" />
              <span className="text-xs font-normal leading-normal">{t('pages.database.connectedRealDb')}</span>
            </div>
          )}
          {dataSource === 'fallback' && (
            <div className="flex items-center gap-2 px-[var(--space-apple-md)] py-2.5 bg-[var(--color-warning-container)] dark:bg-[var(--color-warning-container)]/30 text-[var(--color-warning-text)] rounded-[var(--radius-Apple-sm)] border border-[var(--color-warning-border)] dark:border-[var(--color-warning)]">
              <Zap className="w-4 h-4" />
              <span className="text-xs font-normal leading-normal">{t('pages.database.usingMemoryDb')}</span>
            </div>
          )}
          {dataSource === 'error' && (
            <div className="flex items-center gap-2 px-[var(--space-apple-md)] py-2.5 bg-[var(--color-error-container)] dark:bg-[var(--color-error-container)]/30 text-[var(--color-error-text)] dark:text-[var(--color-error-text)] rounded-[var(--radius-Apple-sm)] border border-[var(--color-error-border)] dark:border-[var(--color-error)]">
              <span className="text-xs font-semibold leading-normal">⚠️ {errorMessage || t('pages.database.dataLoadFailed')}</span>
            </div>
          )}
        </div>

        {dataSource === 'error' && isAuthError && (
          <button
            onClick={() => (window.location.href = '/login')}
            className="text-xs text-[var(--color-primary-text)] hover:text-[var(--color-primary-text)] font-semibold leading-normal tracking-tight"
          >
            {t('pages.database.goLogin')} →
          </button>
        )}
      </div>

      {/* 全局快捷搜索栏\uff08增强版\uff09 */}
      <div ref={searchRef} className="relative">
        <div className="relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-6 h-6 text-[var(--text-disabled,#94a3b8)] dark:text-[var(--text-muted,#64748b)] pointer-events-none" />
          <input
            type="text"
            /* A-20：WCAG 2.5.5 —— 搜索框实测 1216×40，补到 44px 高；
               同时补 aria-label（此前仅靠 placeholder，屏幕阅读器无可读名称）。 */
            aria-label={t('pages.database.globalSearchAria')}
            value={searchInput}
            onChange={(e) => {
              setSearchInput(e.target.value);
              handleGlobalSearch(e.target.value);
            }}
            onFocus={() => {
              if (globalResults) setShowGlobalResults(true);
              if (searchHistory.length > 0) setShowSearchHistory(true);
            }}
            onKeyDown={handleSearchKeyDown}
            placeholder={t('pages.database.searchPlaceholder')}
            className="w-full pl-12 pr-20 py-[var(--space-apple-md)] min-h-[44px] input text-base font-normal leading-normal"
          />
          <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-2">
            {searchHistory.length > 0 && (
              <button
                onClick={() => setShowSearchHistory(!showSearchHistory)}
                className="p-1 text-[var(--text-disabled,#94a3b8)] hover:text-[var(--text-secondary,#334155)] dark:hover:text-[var(--text-primary)] transition-colors"
                title={t('pages.database.searchHistory')}
              >
                <History className="w-4 h-4" />
              </button>
            )}
            <kbd className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 text-xs font-mono text-[var(--text-disabled,#94a3b8)] dark:text-[var(--text-muted,#64748b)] bg-[var(--color-neutral-subtle,#f1f5f9)] dark:bg-[var(--bg-tertiary)] rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)]">
              Ctrl+K
            </kbd>
          </div>
        </div>

        {/* 搜索历史下拉 */}
        {showSearchHistory && !showGlobalResults && searchHistory.length > 0 && (
          <div className="absolute top-full left-0 right-0 mt-2 z-[var(--z-dropdown)]">
            <div className="bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-md)] shadow-2xl border border-[var(--border-color)] max-h-60 overflow-y-auto animate-micro-in">
              <div className="px-[var(--space-apple-md)] py-2 text-xs font-semibold text-[var(--text-muted,#64748b)] dark:text-[var(--text-disabled,#94a3b8)] uppercase tracking-wider bg-[var(--bg-canvas,#f8fafc)] dark:bg-[var(--bg-tertiary)] flex items-center justify-between leading-normal sticky top-0 z-10">
                {t('pages.database.searchHistory')}
                <button
                  onClick={() => {
                    setSearchHistory([]);
                    localStorage.removeItem(STORAGE_KEY_SEARCH_HISTORY);
                    setShowSearchHistory(false);
                  }}
                  className="text-[var(--color-error-text)] hover:text-[var(--color-error-text)] text-xs font-normal leading-normal"
                >
                  {t('pages.database.clearHistory')}
                </button>
              </div>
              {searchHistory.map((item, i) => (
                <button
                  key={i}
                  className="w-full px-[var(--space-apple-md)] py-2 text-left hover:bg-[var(--color-primary-container)] dark:hover:bg-[var(--color-primary-container)]/30 transition-colors flex items-center gap-[var(--space-apple-sm)] border-b border-[var(--border-color)] last:border-0"
                  onClick={() => {
                    setSearchInput(item.query);
                    handleGlobalSearch(item.query);
                    setShowSearchHistory(false);
                  }}
                >
                  <History className="w-4 h-4 text-[var(--text-disabled,#94a3b8)]" />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-normal text-[var(--text-primary,#0f172a)] dark:text-[var(--text-primary,#0f172a)] truncate leading-normal">
                      {item.query}
                    </div>
                    <div className="text-xs text-[var(--text-muted,#64748b)] font-normal leading-normal tabular-nums">
                      {new Date(item.timestamp).toLocaleString('zh-CN')}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 搜索结果下拉 */}
        {showGlobalResults && globalResults && (
          <div className="absolute top-full left-0 right-0 mt-2 z-[var(--z-dropdown)]">
            <div className="bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-md)] shadow-2xl border border-[var(--border-color)] max-h-80 overflow-y-auto animate-micro-in">
              {/* 自动补全建议 */}
              {suggestions && suggestions.length > 0 && (
                <div>
                  <div className="px-[var(--space-apple-md)] py-2 text-xs font-semibold text-[var(--text-muted,#64748b)] dark:text-[var(--text-disabled,#94a3b8)] uppercase tracking-wider bg-[var(--color-primary-container)] dark:bg-[var(--color-primary-container)] leading-normal">
                    {t('pages.database.searchSuggestions')}
                  </div>
                  {suggestions.map((s: { label: string; sublabel?: string }, i: number) => (
                    <button
                      key={`sug-${i}`}
                      className="w-full px-[var(--space-apple-md)] py-2 text-left hover:bg-[var(--color-primary-container)] dark:hover:bg-[var(--color-primary-container)]/30 transition-colors flex items-center gap-[var(--space-apple-sm)] border-b border-[var(--border-color)]"
                      onClick={() => {
                        setSearchInput(s.label);
                        handleGlobalSearch(s.label);
                        setShowGlobalResults(false);
                        setSuggestions(null);
                      }}
                    >
                      <Leaf className="w-4 h-4 text-[var(--color-primary-text)]" />
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-normal text-[var(--text-primary,#0f172a)] dark:text-[var(--text-primary)] leading-normal">
                          {s.label}
                        </div>
                        {s.sublabel && (
                          <div className="text-xs text-[var(--text-muted,#64748b)] dark:text-[var(--text-disabled,#94a3b8)] italic font-normal leading-normal">
                            {s.sublabel}
                          </div>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
              {(globalResults.herbs ?? [])?.length > 0 && (
                <div>
                  <div className="px-[var(--space-apple-md)] py-2 text-xs font-semibold text-[var(--text-muted,#64748b)] uppercase tracking-wider bg-[var(--bg-canvas,#f8fafc)] dark:bg-[var(--bg-tertiary)] flex items-center justify-between leading-normal sticky top-0 z-10">
                    <span>
                      {t('pages.database.tabHerbs')} <span className="tabular-nums">({(globalResults.herbs ?? []).length})</span>
                    </span>
                    <button
                      onClick={() => {
                        setTab('herbs');
                        setShowGlobalResults(false);
                        setSearchInput(searchInput);
                      }}
                      className="text-xs text-[var(--color-primary-text)] hover:text-[var(--color-primary-text)] font-medium leading-normal flex items-center gap-1"
                    >
                      <Filter className="w-3 h-3" />
                      {t('pages.database.filterInThisTab')}
                    </button>
                  </div>
                  {(globalResults.herbs ?? [])
                    .slice(0, 5)
                    .map((h: { id: number; name_cn: string; name_latin: string | null; category: string | null }) => (
                      <button
                        key={h.id}
                        className="w-full px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-left hover:bg-[var(--color-primary-container)] dark:hover:bg-[var(--color-primary-container)]/30 transition-colors flex items-center gap-[var(--space-apple-sm)] border-b border-[rgba(148,163,184,0.1)] last:border-0"
                        onClick={() => {
                          setPendingHerbName(h.name_cn);
                          setTab('herbs');
                          setShowGlobalResults(false);
                          setSearchInput(h.name_cn);
                        }}
                      >
                        <Leaf className="w-6 h-6 text-[var(--color-primary-text)]" />
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-normal text-[var(--text-primary,#0f172a)] dark:text-[var(--text-primary,#0f172a)] leading-normal">
                            {h.name_cn}
                          </div>
                          {h.name_latin && (
                            <div className="text-xs text-[var(--text-muted,#64748b)] italic font-mono leading-normal">{h.name_latin}</div>
                          )}
                        </div>
                        <Badge variant="info" size="sm" className="font-medium leading-normal">
                          {h.category || t('pages.database.uncategorized')}
                        </Badge>
                      </button>
                    ))}
                </div>
              )}
              {(globalResults.peptides ?? [])?.length > 0 && (
                <div>
                  <div className="px-[var(--space-apple-md)] py-2 text-xs font-semibold text-[var(--text-muted,#64748b)] uppercase tracking-wider bg-[var(--bg-canvas,#f8fafc)] dark:bg-[var(--bg-tertiary)] flex items-center justify-between leading-normal sticky top-0 z-10">
                    <span>
                      {t('pages.database.tabPeptides')} <span className="tabular-nums">({(globalResults.peptides ?? []).length})</span>
                    </span>
                    <button
                      onClick={() => {
                        setTab('peptides');
                        setShowGlobalResults(false);
                        setSearchInput(searchInput);
                      }}
                      className="text-xs text-[var(--color-primary-text)] hover:text-[var(--color-primary-text)] font-medium leading-normal flex items-center gap-1"
                    >
                      <Filter className="w-3 h-3" />
                      {t('pages.database.filterInThisTab')}
                    </button>
                  </div>
                  {(globalResults.peptides ?? [])
                    .slice(0, 5)
                    .map(
                      (p: {
                        id: number;
                        sequence: string;
                        source_protein: string | null;
                        activity_type: string | null;
                      }) => (
                        <button
                          key={p.id}
                          className="w-full px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-left hover:bg-[var(--color-secondary-container)] dark:hover:bg-[var(--color-secondary-container)]/30 transition-colors flex items-center gap-[var(--space-apple-sm)] border-b border-[rgba(148,163,184,0.1)] last:border-0"
                          onClick={() => {
                            setPendingPeptideSequence(p.sequence);
                            setTab('peptides');
                            setShowGlobalResults(false);
                            setSearchInput(p.sequence);
                          }}
                        >
                          <Dna className="w-6 h-6 text-[var(--color-secondary-text)]" />
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-mono font-medium text-[var(--color-secondary-text)] dark:text-[var(--color-secondary-text)] leading-normal tabular-nums">
                              {p.sequence}
                            </div>
                            <div className="text-xs text-[var(--text-muted,#64748b)] font-normal leading-normal">{p.source_protein}</div>
                          </div>
                          <Badge variant="primary" size="sm" className="font-medium leading-normal">
                            {p.activity_type || '-'}
                          </Badge>
                        </button>
                      ),
                    )}
                </div>
              )}
              {(globalResults.graph ?? [])?.length > 0 && (
                <div>
                  <div className="px-[var(--space-apple-md)] py-2 text-xs font-semibold text-[var(--text-muted,#64748b)] uppercase tracking-wider bg-[var(--bg-canvas,#f8fafc)] dark:bg-[var(--bg-tertiary)] flex items-center justify-between leading-normal sticky top-0 z-10">
                    <span>
                      {t('pages.database.tabGraph')} <span className="tabular-nums">({(globalResults.graph ?? []).length})</span>
                    </span>
                    <button
                      onClick={() => {
                        setTab('graph');
                        setShowGlobalResults(false);
                        setSearchInput(searchInput);
                      }}
                      className="text-xs text-[var(--color-primary-text)] hover:text-[var(--color-primary-text)] font-medium leading-normal flex items-center gap-1"
                    >
                      <Filter className="w-3 h-3" />
                      {t('pages.database.filterInThisTab')}
                    </button>
                  </div>
                  {(globalResults.graph ?? [])
                    .slice(0, 5)
                    .map((g: { node_label: string; node_type: string }, i: number) => (
                      <button
                        key={i}
                        className="w-full px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-left hover:bg-[var(--color-accent-container)] dark:hover:bg-[var(--color-accent-container)]/30 transition-colors flex items-center gap-[var(--space-apple-sm)] border-b border-[rgba(148,163,184,0.1)] last:border-0"
                        onClick={() => {
                          setTab('graph');
                          setShowGlobalResults(false);
                          setSearchInput(g.node_label);
                        }}
                      >
                        <GitBranch className="w-6 h-6 text-[var(--color-accent-text)]" />
                        <div className="flex-1 text-sm font-normal text-[var(--text-primary,#0f172a)] dark:text-[var(--text-primary,#0f172a)] leading-normal">
                          {g.node_label}
                        </div>
                        <Badge
                          variant={NODE_TYPE_BADGE[g.node_type] || 'neutral'}
                          size="sm"
                          className="font-medium leading-normal"
                        >
                          {NODE_TYPE_LABEL_KEY[g.node_type] ? t(`pages.database.${NODE_TYPE_LABEL_KEY[g.node_type]}`) : g.node_type}
                        </Badge>
                      </button>
                    ))}
                </div>
              )}
              {(globalResults.herbs ?? []).length === 0 &&
                (globalResults.peptides ?? []).length === 0 &&
                (globalResults.graph ?? []).length === 0 && (
                  <div className="p-8 text-center text-[var(--text-muted,#64748b)] text-sm font-normal leading-normal">
                    {t('pages.database.noResults')}
                  </div>
                )}
            </div>
          </div>
        )}
      </div>

      {/* 统计概览已下放至「实时概览」Tab，避免与 DashboardOverview 的 KPI 卡重复（信息架构收敛） */}

      {/* 统计图表已下放至「实时概览」Tab（信息架构收敛） */}

      {/* 主 Tab 区域\uff08增强版\uff09 */}
      <Tabs value={tab} onValueChange={(v) => setTab(v as DbTab)}>
        <TabsList className="relative w-full max-w-full overflow-x-auto p-1 bg-[var(--color-neutral-subtle,#f1f5f9)]/90 dark:bg-[var(--bg-tertiary)]/90 rounded-2xl shadow-inner [&>*]:shrink-0">
          {[
            { value: 'dashboard' as DbTab, label: t('pages.database.tabDashboard'), icon: LayoutDashboard },
            { value: 'herbs' as DbTab, label: t('pages.database.tabHerbs'), icon: Database },
            { value: 'peptides' as DbTab, label: t('pages.database.tabPeptides'), icon: Activity },
            { value: 'graph' as DbTab, label: t('pages.database.tabGraph'), icon: Layers },
            { value: 'homology' as DbTab, label: t('pages.database.tabHomology'), icon: Zap },
            { value: 'ingredients' as DbTab, label: t('pages.database.tabIngredients'), icon: FlaskConical },
            { value: 'food_materials' as DbTab, label: t('pages.database.tabFoodMaterials'), icon: Database },
            { value: 'retail_products' as DbTab, label: t('pages.database.tabRetailProducts'), icon: ShoppingBag },
            { value: 'ext' as DbTab, label: t('pages.database.tabOfficialCatalog'), icon: Leaf },
            { value: 'analytics' as DbTab, label: t('pages.database.tabSearchAnalytics'), icon: BarChart3 },
            { value: 'sync' as DbTab, label: t('pages.database.tabDataManagement'), icon: RefreshCw },
          ].map(({ value, label, icon: Icon }) => (
            <TabsTrigger
              key={value}
              value={value}
              className="relative group data-[state=active]:shadow-sm data-[state=active]:bg-[var(--bg-secondary)] dark:data-[state=active]:bg-neutral-700 transition-all duration-200 px-[var(--space-apple-md)] py-2.5 min-h-[44px] rounded-[var(--radius-Apple-md)] gap-2"
            >
              <Icon className="w-[18px] h-[18px] shrink-0" />
              <span className="text-sm font-semibold leading-none tracking-tight">{label}</span>
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="dashboard" className="animate-fade-in">
          <DashboardOverview
            onHerbClick={(name) => {
              setTab('herbs');
              setSearchInput(name);
              setPendingHerbName(name);
            }}
            onPeptideClick={(sequence) => {
              setTab('peptides');
              setSearchInput(sequence);
              setPendingPeptideSequence(sequence);
            }}
          />
        </TabsContent>
        <TabsContent value="herbs" className="animate-fade-in">
          <HerbsTab
            initKeyword={searchInput}
            initialSelectedHerbName={pendingHerbName}
            onInitKwConsumed={() => {}}
            onHerbSelectionConsumed={() => setPendingHerbName(null)}
          />
        </TabsContent>
        <TabsContent value="peptides" className="animate-fade-in">
          <PeptidesTab
            initKeyword={tab === 'peptides' ? searchInput : ''}
            initialSelectedSequence={pendingPeptideSequence}
            onSequenceConsumed={() => setPendingPeptideSequence(null)}
          />
        </TabsContent>
        <TabsContent value="graph" className="animate-fade-in">
          <GraphTab />
        </TabsContent>
        <TabsContent value="homology" className="animate-fade-in">
          <HomologyTab />
        </TabsContent>
        <TabsContent value="ingredients" className="animate-fade-in">
          <IngredientsTab />
        </TabsContent>
        <TabsContent value="food_materials" className="animate-fade-in">
          <FoodMaterialSearchPanel />
        </TabsContent>
        <TabsContent value="retail_products" className="animate-fade-in">
          <RetailProductSearchPanel />
        </TabsContent>
        <TabsContent value="ext" className="animate-fade-in">
          <ExtDatabaseTab />
        </TabsContent>
        <TabsContent value="analytics" className="animate-fade-in">
          <SearchAnalyticsDashboard />
        </TabsContent>
        <TabsContent value="sync" className="animate-fade-in">
          <DataManagementTab />
        </TabsContent>
      </Tabs>

      {/* 键盘快捷键帮助浮层 */}
      {showShortcuts && (
        <div
          ref={shortcutsRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="shortcuts-modal-title"
          className="fixed inset-0 z-[var(--z-modal-backdrop)] flex items-center justify-center bg-black/50 backdrop-blur-sm animate-fade-in"
        >
          <div className="bg-[var(--bg-secondary)] rounded-2xl shadow-2xl border border-[var(--border-color)] w-full max-w-lg mx-4 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-5 bg-gradient-to-r from-[var(--color-primary-surface)] to-[var(--color-secondary-surface-deep)] text-white">
              <div className="flex items-center gap-[var(--space-apple-sm)]">
                <Keyboard className="w-6 h-6" />
                <h1 id="shortcuts-modal-title" className="text-xl font-semibold tracking-tight leading-tight">{t('pages.database.keyboardShortcuts')}</h1>
              </div>
              <button
                onClick={() => setShowShortcuts(false)}
                aria-label={t('common.close')}
                className="p-2 hover:bg-[var(--bg-secondary)]/20 rounded-[var(--radius-Apple-sm)] transition-colors"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="p-[var(--space-apple-lg)] space-y-[var(--space-apple-md)] max-h-[60dvh] overflow-y-auto">
              <div className="grid grid-cols-1 gap-2">
                {[
                  { keys: ['Ctrl', 'K'], description: t('pages.database.shortcutFocusSearch'), icon: Search },
                  { keys: ['/'], description: t('pages.database.shortcutFocusSearchAlt'), icon: Search },
                  { keys: ['1'], description: t('pages.database.shortcutSwitchToTab', { tab: t('pages.database.tabDashboard') }), icon: LayoutDashboard },
                  { keys: ['2'], description: t('pages.database.shortcutSwitchToTab', { tab: t('pages.database.tabHerbs') }), icon: Database },
                  { keys: ['3'], description: t('pages.database.shortcutSwitchToTab', { tab: t('pages.database.tabPeptides') }), icon: Activity },
                  { keys: ['4'], description: t('pages.database.shortcutSwitchToTab', { tab: t('pages.database.tabGraph') }), icon: Layers },
                  { keys: ['5'], description: t('pages.database.shortcutSwitchToTab', { tab: t('pages.database.tabHomology') }), icon: Zap },
                  { keys: ['6'], description: t('pages.database.shortcutSwitchToTab', { tab: t('pages.database.tabFoodMaterials') }), icon: Database },
                  { keys: ['7'], description: t('pages.database.shortcutSwitchToTab', { tab: t('pages.database.tabRetailProducts') }), icon: ShoppingBag },
                  { keys: ['8'], description: t('pages.database.shortcutSwitchToTab', { tab: t('pages.database.tabSearchAnalytics') }), icon: BarChart3 },
                  { keys: ['9'], description: t('pages.database.shortcutSwitchToTab', { tab: t('pages.database.tabDataManagement') }), icon: RefreshCw },
                  { keys: ['R'], description: t('pages.database.shortcutRefreshAllDataCaches'), icon: RefreshCw },
                  { keys: ['E'], description: t('pages.database.shortcutExportStatsJson'), icon: Download },
                  { keys: ['?'], description: t('pages.database.shortcutTogglePanel'), icon: Keyboard },
                  { keys: ['ESC'], description: t('pages.database.shortcutCloseAllPanels'), icon: X },
                ].map(({ keys, description, icon: Icon }, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between p-[var(--space-apple-sm)] rounded-[var(--radius-Apple-sm)] hover:bg-[var(--bg-canvas,#f8fafc)] dark:hover:bg-[var(--bg-tertiary)]/50 transition-colors group"
                  >
                    <div className="flex items-center gap-[var(--space-apple-sm)]">
                      <Icon className="w-6 h-6 text-[var(--text-disabled,#94a3b8)] group-hover:text-[var(--color-primary-text)] transition-colors" />
                      <span className="text-sm font-normal leading-normal text-[var(--text-primary,#0f172a)] dark:text-[var(--text-primary,#0f172a)] leading-normal">
                        {description}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      {keys.map((key, j) => (
                        <kbd
                          key={j}
                          className="px-2.5 py-1 text-xs font-mono font-semibold bg-[var(--color-neutral-subtle,#f1f5f9)] dark:bg-[var(--bg-tertiary)] text-[var(--text-primary)] rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)] shadow-sm tabular-nums leading-normal"
                        >
                          {key}
                        </kbd>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-[var(--space-apple-md)] border-t border-[var(--border-color)]">
                <p className="text-xs text-[var(--text-muted,#64748b)] text-center font-normal leading-normal">
                  {t('pages.database.shortcutHint')}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
    </div>
  );
}

// ═════════════════════════════════════════
// 导出详情组件供 Tab 组件使用
// ═════════════════════════════════════════
export { PeptideDetailContent } from './PeptideDetailContent';
