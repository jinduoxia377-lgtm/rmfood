/**
 * 中药材 Tab — 多数据源融合版
 * - 支持 TCMSP / SymMap 两种数据源切换
 * - OB%/DL/化合物数 列排序
 * - 药食同源快速过滤开关
 * - 收藏功能（本地 Set，支持仅看收藏）
 * - 卡片/表格 双视图切换
 * - 搜索高亮
 * - 骨架屏加载
 * - 导出 CSV（含收藏标记）
 */
import { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { databaseApi } from '@/api/database';
import type { TCMHerb, SymMapHerb } from '@/types';
import { Input, Button, Badge, Modal, Pagination, Card } from '@/components/ui';
import CrossSearchPanel from '../CrossSearchPanel';
import { Search, Download, ChevronUp, ChevronDown, Zap, Star, StarOff, Grid3X3, List, Database } from 'lucide-react';
import { RadarChart, Radar, PolarGrid, PolarAngleAxis, ResponsiveContainer } from 'recharts';
import { useBreakpoint } from '@/hooks/useMobile';

// ─── 搜索高亮 ───
export function Highlight({ text, keyword }: { text: string; keyword: string }) {
  if (!keyword || !text) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(keyword.toLowerCase());
  if (idx < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-[var(--color-warning-container)]/80 dark:bg-[var(--color-warning)]/50 text-inherit rounded px-0.5">
        {text.slice(idx, idx + keyword.length)}
      </mark>
      {text.slice(idx + keyword.length)}
    </>
  );
}

type SortField = 'name_cn' | 'ob_percent' | 'dl_value' | 'compound_count' | 'nameCn';
type SortDir = 'asc' | 'desc';
type ViewMode = 'table' | 'card';
type DataSource = 'tcmsp' | 'symmap';

const CHART_PRIMARY = 'var(--color-primary, var(--color-primary-400))';

// HerbsTab i18n 前缀（module 级只存前缀，运行时由组件内 t() 解析）
const HERBS_I18N_PREFIX = 'pages.database.herbs.';

// 排序图标组件
function SortIcon({ field, sortField, sortDir }: { field: SortField; sortField: SortField; sortDir: SortDir }) {
  return sortField === field ? (
    sortDir === 'asc' ? (
      <ChevronUp className="w-3.5 h-3.5 ml-0.5 inline text-[var(--color-primary-text)]" />
    ) : (
      <ChevronDown className="w-3.5 h-3.5 ml-0.5 inline text-[var(--color-primary-text)]" />
    )
  ) : (
    <ChevronUp className="w-3.5 h-3.5 ml-0.5 inline opacity-20" />
  );
}

export default function HerbsTab({
  initKeyword = '',
  onInitKwConsumed,
  initialSelectedHerbName,
  onHerbSelectionConsumed,
}: {
  initKeyword?: string;
  onInitKwConsumed?: () => void;
  initialSelectedHerbName?: string | null;
  onHerbSelectionConsumed?: () => void;
}) {
  const { t } = useTranslation();
  const [keyword, setKeyword] = useState(initKeyword || '');
  const [page, setPage] = useState(1);
  const [category, setCategory] = useState<string | null>(null);
  const [sortField, setSortField] = useState<SortField>('name_cn');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const { isMobile } = useBreakpoint();
  const [viewMode, setViewMode] = useState<ViewMode>(() => (isMobile ? 'card' : 'table'));
  const [dataSource, setDataSource] = useState<DataSource>('tcmsp');
  const [selectedHerb, setSelectedHerb] = useState<Record<string, any> | null>(null);
  const [favorites, setFavorites] = useState<Set<number>>(new Set());
  const [showFavOnly, setShowFavOnly] = useState(false);
  const [foodOnly, setFoodOnly] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);

  // 处理初始关键词消耗
  useEffect(() => {
    if (initKeyword) {
      onInitKwConsumed?.();
    }
  }, [initKeyword, onInitKwConsumed]);

  // 当父组件通过 initKeyword 传入新搜索词时（全局搜索点击结果），同步更新内部状态
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setKeyword(initKeyword || '');
  }, [initKeyword]);

  const categoriesQuery = useQuery({
    queryKey: ['db-herb-categories'],
    queryFn: () => databaseApi.getCategories(),
  });

  const pageSize = viewMode === 'card' ? 12 : 15;

  // TCMSP 数据查询
  const herbQuery = useQuery({
    queryKey: ['db-herbs', keyword, category, foodOnly, page, pageSize],
    queryFn: () =>
      databaseApi.searchHerbs({
        keyword,
        category: category || undefined,
        food_homology_only: foodOnly,
        page,
        page_size: pageSize,
      }),
    enabled: dataSource === 'tcmsp',
  });

  // SymMap 数据查询
  const symmapQuery = useQuery({
    queryKey: ['db-symmap-herbs', keyword, page, pageSize],
    queryFn: () =>
      databaseApi.searchSymmapHerbs({
        keyword,
        page,
        page_size: pageSize,
      }),
    enabled: dataSource === 'symmap',
  });

  // 统一获取 items 和 total
  const herbData = dataSource === 'tcmsp' ? herbQuery : symmapQuery;
  const total = (herbData.data?.total as number) ?? 0;

  const items = useMemo(() => {
    const rawItems = (herbData.data?.items as unknown[]) ?? [];
    let arr = [...rawItems];
    if (showFavOnly) arr = arr.filter((h: any) => favorites.has(h.id));
    arr.sort((a: any, b: any) => {
      const va = a[sortField] ?? (typeof a[sortField] === 'string' ? '' : 0);
      const vb = b[sortField] ?? (typeof b[sortField] === 'string' ? '' : 0);
      if (typeof va === 'string') return sortDir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
      return sortDir === 'asc' ? Number(va) - Number(vb) : Number(vb) - Number(va);
    });
    return arr;
  }, [herbData.data, sortField, sortDir, showFavOnly, favorites]);

  // 当从排行组件点击药材名称时，自动选中并打开详情 Modal
  useEffect(() => {
    if (initialSelectedHerbName && (herbData.data?.items?.length ?? 0)) {
      const match = ((herbData.data?.items ?? []) as (TCMHerb | SymMapHerb)[]).find((h: TCMHerb | SymMapHerb) => { const name = (h as TCMHerb).name_cn || (h as SymMapHerb).nameCn; return name === initialSelectedHerbName; });
      if (match) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSelectedHerb(match);
        onHerbSelectionConsumed?.();
      }
    }
  }, [initialSelectedHerbName, ((herbData.data?.items ?? []) as (TCMHerb | SymMapHerb)[]), onHerbSelectionConsumed]);

  const doSearch = () => {
    setPage(1);
    setSelectedHerb(null);
  };

  const toggleSort = (field: SortField) => {
    if (sortField === field) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const toggleFav = (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const exportCSV = () => {
    setExportLoading(true);
    const headers = [
      t(`${HERBS_I18N_PREFIX}csv.name`),
      t(`${HERBS_I18N_PREFIX}csv.latin`),
      t(`${HERBS_I18N_PREFIX}csv.pinyin`),
      t(`${HERBS_I18N_PREFIX}csv.category`),
      t(`${HERBS_I18N_PREFIX}csv.effects`),
      t(`${HERBS_I18N_PREFIX}csv.ob`),
      t(`${HERBS_I18N_PREFIX}csv.dl`),
      t(`${HERBS_I18N_PREFIX}csv.foodHomology`),
      t(`${HERBS_I18N_PREFIX}csv.compoundCount`),
      t(`${HERBS_I18N_PREFIX}csv.targetCount`),
      t(`${HERBS_I18N_PREFIX}csv.favorite`),
    ];
    const rows = items.map((h: any) => [
      h.name_cn || h.nameCn || '',
      h.name_latin || h.nameLatin || '',
      h.name_pinyin || h.namePinyin || '',
      h.category || h.categoryCn || '',
      h.effects || '',
      h.ob_percent ?? '',
      h.dl_value ?? '',
      h.is_food_homology ? t(`${HERBS_I18N_PREFIX}yes`) : t(`${HERBS_I18N_PREFIX}no`),
      h.compound_count ?? 0,
      h.target_count ?? 0,
      favorites.has(h.id) ? '★' : '',
    ]);
    const csv = [headers, ...rows].map((r: any[]) => r.map((c: any) => `"${c}"`).join(',')).join('\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `herbs_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setExportLoading(false);
  };

  // 判断是否为 SymMap 数据 — 只有 SymMap 数据有 symmap_id 字段
  const isSymmap = (h: any) => h && h.symmap_id != null;

  return (
    <div className="space-y-[var(--space-apple-md)]">
      {/* 数据源切换 */}
      <div className="flex items-center gap-2">
        <span className="text-xs text-[var(--text-muted,#9A9A9F)] dark:text-[var(--text-secondary,#6E6E73)]">{t(`${HERBS_I18N_PREFIX}dataSourceLabel`)}</span>
        <div className="flex items-center gap-1 bg-[var(--bg-tertiary)] rounded-[var(--radius-Apple-sm)] p-1">
          <button
            onClick={() => { setDataSource('tcmsp'); setPage(1); }}
            className={`px-[var(--space-apple-sm)] py-1.5 rounded-[var(--radius-Apple-sm)] text-xs font-medium transition-all flex items-center gap-1 ${dataSource === 'tcmsp' ? 'bg-[var(--bg-secondary)] shadow-sm text-[var(--color-primary-text)]' : 'text-[var(--text-muted,#9A9A9F)] hover:text-[var(--text-secondary,#6E6E73)]'}`}
          >
            <Database className="w-3.5 h-3.5" />
            TCMSP ({herbQuery.data?.total || 0})
          </button>
          <button
            onClick={() => { setDataSource('symmap'); setPage(1); }}
            className={`px-[var(--space-apple-sm)] py-1.5 rounded-[var(--radius-Apple-sm)] text-xs font-medium transition-all flex items-center gap-1 ${dataSource === 'symmap' ? 'bg-[var(--bg-secondary)] shadow-sm text-[var(--color-primary-text)]' : 'text-[var(--text-muted,#9A9A9F)] hover:text-[var(--text-secondary,#6E6E73)]'}`}
          >
            <Database className="w-3.5 h-3.5" />
            SymMap ({symmapQuery.data?.total || 0})
          </button>
        </div>
      </div>

      {/* 搜索栏 */}
      <div className="flex flex-wrap gap-[var(--space-apple-sm)]">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted,#9A9A9F)]" />
          <Input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && doSearch()}
            placeholder={dataSource === 'symmap' ? t(`${HERBS_I18N_PREFIX}placeholder.symmap`) : t(`${HERBS_I18N_PREFIX}placeholder.tcmsp`)}
            className="pl-9"
          />
        </div>
        {dataSource === 'tcmsp' && (
          <select
            value={category || ''}
            onChange={(e) => {
              setCategory(e.target.value || null);
              setPage(1);
            }}
            className="input w-auto min-w-[140px]"
          >
            <option value="">{t(`${HERBS_I18N_PREFIX}filter.allCategories`)}</option>
            {categoriesQuery.data?.categories.map((c) => (
              <option key={c.category} value={c.category}>
                {c.category} ({c.count})
              </option>
            ))}
          </select>
        )}
        <Button variant="primary" onClick={doSearch}>
          {t(`${HERBS_I18N_PREFIX}search`)}
        </Button>
        {/* 视图切换 */}
        <div className="flex items-center gap-1 bg-[var(--bg-tertiary)] rounded-[var(--radius-Apple-sm)] p-1">
          {(['table', 'card'] as const).map((mode) => {
            const Icon = mode === 'table' ? List : Grid3X3;
            return (
              <button
                key={mode}
                onClick={() => setViewMode(mode)}
                className={`p-1.5 rounded-[var(--radius-Apple-sm)] transition-all ${viewMode === mode ? 'bg-[var(--bg-secondary)] shadow-sm text-[var(--color-primary-text)]' : 'text-[var(--text-muted,#9A9A9F)] hover:text-[var(--text-secondary,#6E6E73)]'}`}
              >
                <Icon className="w-4 h-4" />
              </button>
            );
          })}
        </div>
      </div>

      {/* 过滤标签 */}
      <div className="flex flex-wrap gap-[var(--space-apple-sm)] items-center">
        {!isSymmap(items[0]) && (
          <button
            onClick={() => {
              setFoodOnly(!foodOnly);
              setPage(1);
            }}
            className={`flex items-center gap-1.5 px-[var(--space-apple-sm)] py-1.5 min-h-[44px] rounded-[var(--radius-pill)] text-xs font-medium transition-all border ${foodOnly ? 'bg-primary-container text-[var(--color-primary)] border-[var(--color-success)]' : 'border-[var(--border-subtle,rgba(0,0,0,0.06))] text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] hover:border-[var(--color-success)] hover:text-[var(--color-primary-text)]'}`}
          >
            <Zap className="w-3.5 h-3.5" />
            {t(`${HERBS_I18N_PREFIX}filter.foodOnly`)}
          </button>
        )}
        <button
          onClick={() => setShowFavOnly(!showFavOnly)}
          className={`flex items-center gap-1.5 px-[var(--space-apple-sm)] py-1.5 min-h-[44px] rounded-[var(--radius-pill)] text-xs font-medium transition-all border ${showFavOnly ? 'bg-[var(--color-warning-container)] text-white border-[var(--color-warning)]' : 'border-[var(--border-subtle,rgba(0,0,0,0.06))] text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] hover:border-[var(--color-warning)] hover:text-[var(--color-warning-text)]'}`}
        >
          <Star className="w-3.5 h-3.5" />
          {t(`${HERBS_I18N_PREFIX}favorite`)}{favorites.size > 0 ? ` (${favorites.size})` : ''}
        </button>
        <div className="flex-1" />
        <span className="text-xs text-[var(--text-muted,#9A9A9F)]">{t(`${HERBS_I18N_PREFIX}totalCount`, { count: total })}</span>
        <Button
          variant="secondary"
          size="sm"
          onClick={exportCSV}
          disabled={exportLoading || items.length === 0}
          className="gap-1"
        >
          <Download className="w-3.5 h-3.5" />
          {t(`${HERBS_I18N_PREFIX}exportCsv`)}
        </Button>
      </div>

      {/* 表格视图 */}
      {viewMode === 'table' && (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle,rgba(0,0,0,0.06))] bg-[var(--bg-tertiary)]">
                  <th scope="col" className="px-[var(--space-apple-sm)] py-[var(--space-apple-md)] w-8" />
                  {[{ key: 'name_cn' as SortField, label: t(`${HERBS_I18N_PREFIX}col.name`) }].map(({ key, label }) => (
                    <th scope="col"
                      key={key}
                      onClick={() => toggleSort(key)}
                      className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-left text-xs font-semibold text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] uppercase tracking-wider cursor-pointer hover:text-[var(--color-primary-text)] transition-colors"
                    >
                      {label}
                      <SortIcon field={key} sortField={sortField} sortDir={sortDir} />
                    </th>
                  ))}
                  <th scope="col" className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-left text-xs font-semibold text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] uppercase tracking-wider">
                    {t(`${HERBS_I18N_PREFIX}col.latin`)}
                  </th>
                  <th scope="col" className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-left text-xs font-semibold text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] uppercase tracking-wider">
                    {t(`${HERBS_I18N_PREFIX}col.category`)}
                  </th>
                  {isSymmap(items[0]) ? (
                    <>
                      <th scope="col" className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-left text-xs font-semibold text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] uppercase tracking-wider hidden md:table-cell">
                        {t(`${HERBS_I18N_PREFIX}col.nature`)}
                      </th>
                      <th scope="col" className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-left text-xs font-semibold text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] uppercase tracking-wider hidden md:table-cell">
                        {t(`${HERBS_I18N_PREFIX}col.meridian`)}
                      </th>
                      <th scope="col" className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-left text-xs font-semibold text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] uppercase tracking-wider hidden lg:table-cell">
                        {t(`${HERBS_I18N_PREFIX}col.usePart`)}
                      </th>
                    </>
                  ) : (
                    <th scope="col" className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-left text-xs font-semibold text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] uppercase tracking-wider hidden md:table-cell">
                      {t(`${HERBS_I18N_PREFIX}col.effects`)}
                    </th>
                  )}
                  {!isSymmap(items[0]) && (
                    <>
                      {[
                        { key: 'ob_percent' as SortField, label: t(`${HERBS_I18N_PREFIX}col.bioavailability`), title: t(`${HERBS_I18N_PREFIX}col.obTitle`) },
                        { key: 'dl_value' as SortField, label: t(`${HERBS_I18N_PREFIX}col.druglikeness`), title: t(`${HERBS_I18N_PREFIX}col.dlTitle`) },
                      ].map(({ key, label, title }) => (
                        <th scope="col"
                          key={key}
                          onClick={() => toggleSort(key)}
                          className="hidden md:table-cell px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-center text-xs font-semibold text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] uppercase tracking-wider cursor-pointer hover:text-[var(--color-primary-text)] transition-colors"
                          title={title}
                        >
                          {label}
                          <SortIcon field={key} sortField={sortField} sortDir={sortDir} />
                        </th>
                      ))}
                      <th scope="col" className="hidden sm:table-cell px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-center text-xs font-semibold text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] uppercase tracking-wider">
                        {t(`${HERBS_I18N_PREFIX}col.foodHomology`)}
                      </th>
                      <th scope="col"
                        onClick={() => toggleSort('compound_count')}
                        className="hidden md:table-cell px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-center text-xs font-semibold text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] uppercase tracking-wider cursor-pointer hover:text-[var(--color-primary-text)] transition-colors"
                      >
                        {t(`${HERBS_I18N_PREFIX}col.compounds`)}
                        <SortIcon field="compound_count" sortField={sortField} sortDir={sortDir} />
                      </th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[rgba(148,163,184,0.08)]">
                {herbData.isLoading ? (
                  Array.from({ length: 8 }).map((_, i) => (
                    <tr key={i}>
                      {Array.from({ length: 7 }).map((_, j) => (
                        <td key={j} className="px-[var(--space-apple-md)] py-[var(--space-apple-md)]">
                          <div
                            className="h-4 bg-[var(--border-color)] dark:bg-[var(--bg-secondary)] rounded animate-pulse"
                            style={{ width: `${60 + Math.random() * 30}%` }}
                          />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : herbData.isError ? (
                  <tr>
                    <td colSpan={7} className="px-[var(--space-apple-md)] py-12 text-center">
                      <div className="text-[var(--color-error-text)] text-sm">{t(`${HERBS_I18N_PREFIX}error.loadFailed`)}</div>
                    </td>
                  </tr>
                ) : (
                  items.map((item: any) => (
                    <tr
                      key={item.id}
                      onClick={() => setSelectedHerb(item)}
                      className="cursor-pointer hover:bg-[var(--color-primary-container)]/60 dark:hover:bg-[var(--color-primary-container)]/20 transition-colors duration-150 group"
                    >
                      <td className="px-[var(--space-apple-sm)] py-[var(--space-apple-md)]" onClick={(e) => toggleFav(item.id, e)}>
                        {favorites.has(item.id) ? (
                          <Star className="w-4 h-4 text-[var(--color-warning-text)] fill-warning-400" />
                        ) : (
                          <StarOff className="w-4 h-4 text-[var(--text-muted,#9A9A9F)] transition-opacity" />
                        )}
                      </td>
                      <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] font-medium text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))]">
                        <span className="group-hover:text-[var(--color-primary-text)] transition-colors">
                          <Highlight text={item.name_cn || item.nameCn} keyword={keyword} />
                        </span>
                        {item.name_pinyin || item.namePinyin ? (
                          <div className="text-xs text-[var(--text-muted,#9A9A9F)] font-mono">{item.name_pinyin || item.namePinyin}</div>
                        ) : null}
                      </td>
                      <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-secondary,#A1A1A6)] text-xs italic font-mono">
                        <span className="inline-block max-w-[120px] truncate align-bottom" title={item.name_latin || item.nameLatin || ''}>{item.name_latin || item.nameLatin || '-'}</span>
                      </td>
                      <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)]">
                        <Badge variant="info" size="sm">
                          {item.category || item.category_cn || item.categoryCn || '-'}
                        </Badge>
                      </td>
                      {isSymmap(item) ? (
                        <>
                          <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-xs text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-secondary,#A1A1A6)] hidden md:table-cell">
                            <span className="inline-block max-w-[180px] truncate align-bottom" title={item.natureCn || item.nature_cn || '-'}>{item.natureCn || item.nature_cn || '-'}</span>
                          </td>
                          <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-xs text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-secondary,#A1A1A6)] hidden md:table-cell">
                            <span className="inline-block max-w-[180px] truncate align-bottom" title={item.meridiansCn || item.meridians_cn || '-'}>{item.meridiansCn || item.meridians_cn || '-'}</span>
                          </td>
                          <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-xs text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-secondary,#A1A1A6)] hidden lg:table-cell">
                            <span className="inline-block max-w-[140px] truncate align-bottom" title={item.use_part || '-'}>{item.use_part || '-'}</span>
                          </td>
                        </>
                      ) : (
                        <td className="px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-xs text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-secondary,#A1A1A6)] hidden md:table-cell">
                          <span className="inline-block max-w-[180px] truncate align-bottom" title={item.effects || '-'}>
                            <Highlight text={item.effects || '-'} keyword={keyword} />
                          </span>
                        </td>
                      )}
                      {!isSymmap(item) && (
                        <>
                          <td className="hidden md:table-cell px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-center">
                            {item.ob_percent != null ? (
                              <span className={`font-mono text-sm font-semibold ${Number(item.ob_percent) >= 30 ? 'text-[var(--color-primary-text)]' : 'text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-secondary,#A1A1A6)]'}`}>
                                {Number(item.ob_percent).toFixed(1)}
                              </span>
                            ) : (
                              <span className="text-[var(--text-muted,#9A9A9F)]">-</span>
                            )}
                          </td>
                          <td className="hidden md:table-cell px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-center font-mono text-xs text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-secondary,#A1A1A6)]">
                            {item.dl_value != null ? Number(item.dl_value).toFixed(2) : '-'}
                          </td>
                          <td className="hidden sm:table-cell px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-center">
                            {item.is_food_homology ? (
                              <Badge variant="success" size="sm">{t(`${HERBS_I18N_PREFIX}yes`)}</Badge>
                            ) : (
                              <span className="text-[var(--text-muted,#9A9A9F)] text-xs">-</span>
                            )}
                          </td>
                          <td className="hidden md:table-cell px-[var(--space-apple-md)] py-[var(--space-apple-md)] text-center">
                            <span className={`font-mono text-sm font-semibold ${(item.compound_count || 0) > 20 ? 'text-[var(--color-secondary-text)]' : 'text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-secondary,#A1A1A6)]'}`}>
                              {item.compound_count}
                            </span>
                          </td>
                        </>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {!herbData.isLoading && items.length === 0 && (
            <div className="p-16 text-center">
              <div className="text-5xl mb-[var(--space-apple-sm)] opacity-20">🌿</div>
              <div className="text-[var(--text-muted,#9A9A9F)] text-sm mb-2">
                {keyword ? t(`${HERBS_I18N_PREFIX}noResults`, { keyword }) : t(`${HERBS_I18N_PREFIX}enterKeyword`)}
              </div>
              {keyword && (
                <button
                  onClick={() => {
                    setKeyword('');
                    doSearch();
                  }}
                  className="text-xs text-[var(--color-primary-text)] hover:underline"
                >
                  {t(`${HERBS_I18N_PREFIX}clearSearch`)}
                </button>
              )}
            </div>
          )}
        </Card>
      )}

      {/* 卡片视图 */}
      {viewMode === 'card' && (
        <>
          {herbData.isLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="card p-[var(--space-apple-md)] space-y-[var(--space-apple-sm)] animate-pulse">
                  <div className="h-5 bg-[var(--border-color)] dark:bg-[var(--bg-secondary)] rounded w-2/3" />
                  <div className="h-3 bg-[var(--border-color)] dark:bg-[var(--bg-secondary)] rounded w-1/2" />
                  <div className="h-8 bg-[var(--border-color)] dark:bg-[var(--bg-secondary)] rounded" />
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {items.map((item: any) => (
                <div
                  key={item.id}
                   role="button" tabIndex={0} onClick={() => setSelectedHerb(item)}
                  className="card p-[var(--space-apple-md)] cursor-pointer hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200 group border border-transparent hover:border-[var(--color-primary-border)] dark:hover:border-[var(--color-primary)]"
                >
                  <div className="flex items-start justify-between mb-2">
                    <div className="flex-1 min-w-0">
                      <h3 className="font-bold text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))] group-hover:text-[var(--color-primary-text)] transition-colors truncate">
                        <Highlight text={item.name_cn || item.nameCn} keyword={keyword} />
                      </h3>
                      <p className="text-xs text-[var(--text-muted,#9A9A9F)] font-mono italic truncate">{item.name_latin || item.nameLatin || '-'}</p>
                    </div>
                    <button
                      onClick={(e) => toggleFav(item.id, e)}
                      className="p-1 rounded-[var(--radius-Apple-sm)] hover:bg-[var(--color-warning-container)] dark:hover:bg-[var(--color-warning-container)]/20 transition-colors flex-shrink-0"
                    >
                      {favorites.has(item.id) ? (
                        <Star className="w-4 h-4 text-[var(--color-warning-text)] fill-warning-400" />
                      ) : (
                        <StarOff className="w-4 h-4 text-[var(--text-muted,#9A9A9F)]" />
                      )}
                    </button>
                  </div>
                  <p className="text-xs text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] line-clamp-2 mb-[var(--space-apple-sm)]">
                    {isSymmap(item)
                      ? (item.natureCn || item.nature_cn || t(`${HERBS_I18N_PREFIX}noNature`))
                      : (item.effects || t(`${HERBS_I18N_PREFIX}noEffects`))}
                  </p>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant="info" size="sm">
                      {item.category || item.category_cn || item.categoryCn || '-'}
                    </Badge>
                    {isSymmap(item) && (item.use_part || item.usePart) && (
                      <span className="text-xs font-mono text-[var(--text-muted,#9A9A9F)]">
                        {t(`${HERBS_I18N_PREFIX}card.partLabel`, { value: item.use_part || item.usePart })}
                      </span>
                    )}
                    {!isSymmap(item) && item.is_food_homology && (
                      <Badge variant="success" size="sm">{t(`${HERBS_I18N_PREFIX}badge.foodHomology`)}</Badge>
                    )}
                    {!isSymmap(item) && item.ob_percent != null && (
                      <span className="text-xs font-mono text-[var(--text-muted,#9A9A9F)]">
                        OB {Number(item.ob_percent).toFixed(1)}%
                      </span>
                    )}
                    {isSymmap(item) && (item.meridiansCn || item.meridians_cn) ? (
                      <span className="text-xs font-mono text-[var(--text-muted,#9A9A9F)]">
                        {item.meridiansCn || item.meridians_cn}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-[var(--space-apple-sm)] pt-3 border-t border-[var(--border-subtle,rgba(0,0,0,0.06))] flex justify-between text-xs text-[var(--text-muted,#9A9A9F)]">
                    {!isSymmap(item) && (
                      <>
                        <span>
                          {t(`${HERBS_I18N_PREFIX}card.compounds`)} <strong className="text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-secondary,#A1A1A6)]">{item.compound_count}</strong>
                        </span>
                        <span>
                          {t(`${HERBS_I18N_PREFIX}card.targets`)} <strong className="text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-secondary,#A1A1A6)]">{item.target_count}</strong>
                        </span>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
          {!herbData.isLoading && items.length === 0 && (
            <div className="card p-16 text-center">
              <div className="text-5xl mb-[var(--space-apple-sm)] opacity-20">🌿</div>
              <div className="text-[var(--text-muted,#9A9A9F)] text-sm">
                {keyword ? t(`${HERBS_I18N_PREFIX}noResults`, { keyword }) : t(`${HERBS_I18N_PREFIX}enterKeyword`)}
              </div>
            </div>
          )}
        </>
      )}

      {Math.ceil(total / pageSize) > 1 && (
        <Pagination currentPage={page} totalPages={Math.ceil(total / pageSize)} onPageChange={setPage} />
      )}

      {/* 详情弹窗 */}
      <Modal
        open={!!selectedHerb}
        onClose={() => setSelectedHerb(null)}
        title={selectedHerb?.name_cn || selectedHerb?.nameCn || ''}
        maxWidth="max-w-3xl lg:max-w-5xl xl:max-w-6xl"
        className="max-h-[90dvh] lg:max-h-[85dvh] overflow-hidden"
      >
        {selectedHerb && (
          <div className="overflow-y-auto max-h-[calc(90vh-11rem)] lg:max-h-[calc(85vh-10rem)]">
            {isSymmap(selectedHerb) ? (
              <SymMapHerbDetail herb={selectedHerb} />
            ) : (
              <TcmspHerbDetail herb={selectedHerb} chartColor={CHART_PRIMARY} />
            )}
            <div className="mt-5 pt-[var(--space-apple-md)] border-t border-[var(--border-subtle,rgba(0,0,0,0.06))] flex-shrink-0">
              <CrossSearchPanel initialHerbName={selectedHerb?.name_cn || selectedHerb?.nameCn} />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

// ─── TCMSP 药材详情 ───
function TcmspHerbDetail({ herb, chartColor }: { herb: any; chartColor: string }) {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<'overview' | 'compounds' | 'targets' | 'diseases'>('overview');
  const { isMobile } = useBreakpoint();
  const hasExternalData = (herb.compound_count ?? 0) > 0 || (herb.target_count ?? 0) > 0;

  // 从 herb_food_* 表加载化合物和靶点数据
  const compoundsQuery = useQuery({
    queryKey: ['herb-compounds', herb.id],
    queryFn: () => databaseApi.get(`/databases/herbs/${herb.id}/compounds?page=1&page_size=50`).then((r: any) => r.items ?? []),
    enabled: hasExternalData && activeTab !== 'targets' && activeTab !== 'diseases',
  });
  const targetsQuery = useQuery({
    queryKey: ['herb-targets', herb.id],
    queryFn: () => databaseApi.get(`/databases/herbs/${herb.id}/targets?page=1&page_size=50`).then((r: any) => r.items ?? []),
    enabled: hasExternalData && activeTab !== 'compounds' && activeTab !== 'diseases',
  });

  const radarData = [
    { subject: t(`${HERBS_I18N_PREFIX}radar.ob`), A: Math.min(((herb.ob_percent ?? 0) / 80) * 100, 100), fullMark: 100 },
    { subject: t(`${HERBS_I18N_PREFIX}radar.dl`), A: Math.min(((herb.dl_value ?? 0) / 0.5) * 100, 100), fullMark: 100 },
    { subject: t(`${HERBS_I18N_PREFIX}radar.compoundRichness`), A: Math.min(((herb.compounds?.length ?? 0) / 30) * 100, 100), fullMark: 100 },
    { subject: t(`${HERBS_I18N_PREFIX}radar.targetCoverage`), A: Math.min(((herb.targets?.length ?? 0) / 20) * 100, 100), fullMark: 100 },
  ];
  // 优先使用外部数据，否则用 TCMSP 内嵌数据
  const compounds = (hasExternalData && compoundsQuery.data) ? compoundsQuery.data : (herb.compounds || []);
  const targets = (hasExternalData && targetsQuery.data) ? targetsQuery.data : (herb.targets || []);
  const diseases = (hasExternalData && targetsQuery.data && targets.length > 0) ? [] : (herb.diseases || []);

  const tgtName = (t: any) => (typeof t === 'string' ? t : t?.name || '');
  const disName = (d: any) => (typeof d === 'string' ? d : d?.name || '');

  function renderTabContent(): React.ReactNode {
    if (activeTab === 'overview') {
      return (
        <div className="space-y-[var(--space-apple-md)]">
          <div className="rounded-[var(--radius-Apple-sm)] bg-gradient-to-br from-neutral-50 to-secondary-100 dark:from-neutral-800 dark:to-secondary-950 p-[var(--space-apple-sm)] border border-[var(--border-subtle,rgba(0,0,0,0.06))]">
            <p className="text-xs text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] leading-relaxed">{herb.effects}</p>
            <p className="text-xs text-[var(--text-muted,#9A9A9F)] mt-1">{t(`${HERBS_I18N_PREFIX}overview.category`, { value: herb.category })}</p>
          </div>

          {compounds.length > 0 && (
            <div>
              <h4 className="text-xs font-bold text-[var(--color-primary-text)] mb-2 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-[var(--radius-pill)] bg-[var(--color-primary-container)]"></span>
                {t(`${HERBS_I18N_PREFIX}overview.keyConstituents`)}
                <span className="font-normal text-xs text-[var(--text-muted,#9A9A9F)] font-mono">{t(`${HERBS_I18N_PREFIX}overview.constituentCount`, { count: compounds.length })}</span>
              </h4>
              <div className="flex flex-wrap gap-2">
                {compounds.slice(0, 8).map((c: any, i: number) => (
                  <div key={i} className="bg-[var(--bg-secondary)] px-[var(--space-apple-sm)] py-1.5 rounded-[var(--radius-Apple-sm)] text-xs border border-[var(--color-secondary-border)] dark:border-secondary-900/20 shadow-sm hover:shadow-md transition-shadow">
                    <div className="font-medium text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))] truncate max-w-[140px]" title={c.name}>{c.name}</div>
                    <div className="text-xs text-[var(--text-muted,#9A9A9F)] font-mono mt-0.5">
                      <span className="text-[var(--color-primary-text)]">OB {Number(c.ob).toFixed(1)}</span>
                      <span className="text-[var(--color-secondary-text)] dark:text-[var(--color-secondary-text)] ml-2">DL {Number(c.dl).toFixed(2)}</span>
                    </div>
                  </div>
                ))}
                {compounds.length > 8 && (
                  <button onClick={() => setActiveTab('compounds')} className="self-center px-[var(--space-apple-sm)] py-1.5 rounded-[var(--radius-Apple-sm)] text-xs font-medium text-[var(--color-primary-text)] bg-[var(--color-primary-container)] hover:bg-[var(--color-primary-container)] dark:bg-[var(--color-primary-container)]/30 dark:hover:bg-[var(--color-primary-container)]/40 transition-colors">
                    {t(`${HERBS_I18N_PREFIX}overview.viewAllConstituents`, { count: compounds.length })}
                  </button>
                )}
              </div>
            </div>
          )}

          {targets.length > 0 && (
            <div>
              <h4 className="text-xs font-bold text-[var(--color-warning-text)] mb-2 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-[var(--radius-pill)] bg-[var(--color-warning-container)]"></span>
                {t(`${HERBS_I18N_PREFIX}overview.targetPrediction`)}
                <span className="font-normal text-xs text-[var(--text-muted,#9A9A9F)] font-mono">{t(`${HERBS_I18N_PREFIX}overview.uniqueTargets`, { count: targets.length })}</span>
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {targets.slice(0, 15).map((tg: any, i: number) => (
                  <Badge key={i} variant="warning" size="sm" className="cursor-default" title={t(`${HERBS_I18N_PREFIX}overview.targetId`, { id: tg?.id || '-' })}>
                    {tgtName(tg)}
                  </Badge>
                ))}
                {targets.length > 15 && (
                  <button onClick={() => setActiveTab('targets')} className="px-2 py-0.5 rounded text-xs text-[var(--color-warning-text)] bg-[var(--color-warning-container)] hover:bg-[var(--color-warning-container)] dark:bg-[var(--color-warning-container)]/20 transition-colors font-medium">
                    {t(`${HERBS_I18N_PREFIX}overview.moreCount`, { count: targets.length - 15 })}
                  </button>
                )}
              </div>
            </div>
          )}

          {diseases.length > 0 && (
            <div>
              <h4 className="text-xs font-bold text-[var(--color-error-text)] dark:text-[var(--color-error-text)] mb-2 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-[var(--radius-pill)] bg-[var(--color-error-container)]"></span>
                {t(`${HERBS_I18N_PREFIX}overview.diseaseSpectrum`)}
                <span className="font-normal text-xs text-[var(--text-muted,#9A9A9F)] font-mono">{t(`${HERBS_I18N_PREFIX}overview.diseaseCount`, { count: diseases.length })}</span>
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {diseases.slice(0, 12).map((d: any, i: number) => (
                  <Badge key={i} variant="danger" size="sm" className="cursor-default" title={t(`${HERBS_I18N_PREFIX}overview.diseaseId`, { id: d?.id || '-' })}>
                    {disName(d)}
                  </Badge>
                ))}
                {diseases.length > 12 && (
                  <button onClick={() => setActiveTab('diseases')} className="px-2 py-0.5 rounded text-xs text-[var(--color-error-text)] bg-[var(--color-error-container)] hover:bg-[var(--color-error-container)] dark:bg-[var(--color-error-container)]/20 transition-colors font-medium">
                    {t(`${HERBS_I18N_PREFIX}overview.moreCount`, { count: diseases.length - 12 })}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      );
    }

    if (activeTab === 'compounds' && compounds.length > 0) {
      return (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[var(--bg-tertiary)] border-b border-[var(--border-subtle,rgba(0,0,0,0.06))]">
                <th scope="col" className="px-[var(--space-apple-sm)] py-2.5 text-left text-xs font-semibold text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-secondary,#A1A1A6)] rounded-tl-lg">{t(`${HERBS_I18N_PREFIX}table.compoundName`)}</th>
                <th scope="col" className="px-[var(--space-apple-sm)] py-2.5 text-right text-xs font-semibold text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-secondary,#A1A1A6)]">{t(`${HERBS_I18N_PREFIX}table.bioavailability`)}</th>
                <th scope="col" className="px-[var(--space-apple-sm)] py-2.5 text-right text-xs font-semibold text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-secondary,#A1A1A6)]">{t(`${HERBS_I18N_PREFIX}table.druglikeness`)}</th>
                <th scope="col" className="px-[var(--space-apple-sm)] py-2.5 text-center text-xs font-semibold text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-secondary,#A1A1A6)] rounded-tr-lg">{t(`${HERBS_I18N_PREFIX}table.relatedTargets`)}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgba(148,163,184,0.08)]">
              {compounds.map((c: any, i: number) => (
                <tr key={i} className="hover:bg-[var(--color-secondary-container)]/40 dark:hover:bg-[var(--color-secondary-container)]/10 transition-colors">
                  <td className="px-[var(--space-apple-sm)] py-2.5 font-medium text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))]">{c.name}</td>
                  <td className="px-[var(--space-apple-sm)] py-2.5 text-center font-mono text-[var(--text-secondary,#6E6E73)]">{c.ob != null ? Number(c.ob).toFixed(1) : '-'}</td>
                  <td className="px-[var(--space-apple-sm)] py-2.5 text-center font-mono text-[var(--text-secondary,#6E6E73)]">{c.dl != null ? Number(c.dl).toFixed(3) : '-'}</td>
                  <td className="px-[var(--space-apple-sm)] py-2.5 text-center text-[var(--text-secondary,#6E6E73)]">{c.target_count ?? '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    if (activeTab === 'targets') {
      return (
        <div className="flex flex-wrap gap-2">
          {targets.map((t: any, i: number) => (
            <Badge key={i} variant="warning" size="sm">{tgtName(t)}</Badge>
          ))}
          {targets.length === 0 && <div className="text-sm text-[var(--text-muted,#9A9A9F)]">{t(`${HERBS_I18N_PREFIX}empty.noTargets`)}</div>}
        </div>
      );
    }

    if (activeTab === 'diseases') {
      return (
        <div className="flex flex-wrap gap-2">
          {diseases.map((d: any, i: number) => (
            <Badge key={i} variant="danger" size="sm">{disName(d)}</Badge>
          ))}
          {diseases.length === 0 && <div className="text-sm text-[var(--text-muted,#9A9A9F)]">{t(`${HERBS_I18N_PREFIX}empty.noDiseases`)}</div>}
        </div>
      );
    }
    return null;
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-6">
      <div className="space-y-[var(--space-apple-sm)] lg:space-y-[var(--space-apple-md)]">
        <div className="flex items-start gap-[var(--space-apple-sm)]">
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <p className="text-sm text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] italic font-mono">{herb.name_latin}</p>
              {herb.is_food_homology && <Badge variant="success" size="sm">{t(`${HERBS_I18N_PREFIX}badge.foodHomology`)}</Badge>}
              {herb.tcmsp_id && <Badge variant="neutral" size="sm" className="font-mono text-xs">TCMSP:{herb.tcmsp_id}</Badge>}
            </div>
            <p className="text-sm text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-secondary,#A1A1A6)] leading-relaxed">{herb.effects}</p>
            <p className="text-xs text-[var(--text-muted,#9A9A9F)] mt-1">{herb.category}</p>
          </div>
        </div>

        <div className="bg-[var(--bg-tertiary)] rounded-[var(--radius-Apple-md)] p-[var(--space-apple-md)] border border-[var(--border-subtle,rgba(0,0,0,0.06))]">
          <h4 className="text-xs font-semibold text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-secondary,#A1A1A6)] mb-[var(--space-apple-sm)] flex items-center gap-1.5">
            <span className="w-1 h-3 rounded-[var(--radius-pill)] bg-gradient-to-b from-primary-400 to-primary-600"></span>
            {t(`${HERBS_I18N_PREFIX}radar.title`)}
          </h4>
          <div role="img" aria-label={t(`${HERBS_I18N_PREFIX}radar.title`)}>
            <ResponsiveContainer width="100%" height={isMobile ? 130 : 160} minWidth={280}>
              <RadarChart data={radarData} margin={{ top: 5, right: 20, bottom: 5, left: 20 }}>
                <PolarGrid stroke="rgba(148,163,184,0.15)" />
                <PolarAngleAxis dataKey="subject" tick={{ fontSize: 9, fill: 'var(--text-muted, #9A9A9F)' }} />
                <Radar dataKey="A" stroke={chartColor} fill={chartColor} fillOpacity={0.2} strokeWidth={2} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {[
            { value: herb.ob_percent != null ? `${Number(herb.ob_percent).toFixed(1)}%` : '-', label: t(`${HERBS_I18N_PREFIX}statCard.ob`), sub: 'OB', color: 'text-[var(--color-primary-text)]', bg: 'bg-[var(--color-primary-container)] dark:bg-[var(--color-success-container)]/20', border: 'border-[var(--color-success-border)]/50 dark:border-[var(--color-success)]/20' },
            { value: herb.dl_value != null ? Number(herb.dl_value).toFixed(3) : '-', label: t(`${HERBS_I18N_PREFIX}statCard.dl`), sub: 'DL', color: 'text-[var(--color-secondary-text)] dark:text-[var(--color-secondary-text)]', bg: 'bg-[var(--color-secondary-container)] dark:bg-[var(--color-secondary-container)]/20', border: 'border-[var(--color-secondary-border)]/50 dark:border-[var(--color-secondary)]/20' },
            { value: compounds.length, label: t(`${HERBS_I18N_PREFIX}statCard.activeCompounds`), sub: 'Compounds', color: 'text-[var(--color-primary-text)]', bg: 'bg-[var(--color-primary-container)] dark:bg-[var(--color-primary-container)]/20', border: 'border-[var(--color-primary-border)]/50 dark:border-[var(--color-primary)]/20' },
            { value: targets.length, label: t(`${HERBS_I18N_PREFIX}statCard.targets`), sub: 'Targets', color: 'text-[var(--color-warning-text)] dark:text-[var(--color-warning-text)]', bg: 'bg-[var(--color-warning-container)] dark:bg-[var(--color-warning-container)]/20', border: 'border-[var(--color-warning-border)]/50 dark:border-[var(--color-warning)]/20' },
          ].map(({ value, label, sub, color, bg, border }) => (
            <div key={label} className={`p-[var(--space-apple-sm)] rounded-[var(--radius-Apple-md)] text-center ${bg} border ${border} transition-all hover:shadow-sm`}>
              <div className={`text-lg font-bold ${color}`}>{value}</div>
              <div className="text-xs text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] mt-0.5 font-medium">{label}</div>
              <div className="text-xs text-[var(--text-muted,#9A9A9F)]/60 font-mono">{sub}</div>
            </div>
          ))}
        </div>

        {/* 竖屏模式 */}
        <div className="lg:hidden">
          <div className="flex gap-1 border-b border-[var(--border-subtle,rgba(0,0,0,0.06))] overflow-x-auto">
            {[
              { key: 'overview', label: t(`${HERBS_I18N_PREFIX}tab.overview`) },
              { key: 'compounds', label: t(`${HERBS_I18N_PREFIX}tab.compounds`, { count: compounds.length }) },
              { key: 'targets', label: t(`${HERBS_I18N_PREFIX}tab.targets`, { count: targets.length }) },
              { key: 'diseases', label: t(`${HERBS_I18N_PREFIX}tab.diseases`, { count: diseases.length }) },
            ].map(({ key, label }) => (
              <button
                key={key}
                onClick={() => setActiveTab(key as 'overview' | 'compounds' | 'targets' | 'diseases')}
                className={`px-[var(--space-apple-md)] py-2.5 text-sm font-medium transition-all relative whitespace-nowrap ${activeTab === key ? 'text-[var(--color-primary-text)]' : 'text-[var(--text-muted,#9A9A9F)] hover:text-[var(--text-secondary,#6E6E73)]'}`}
              >
                {label}
                {activeTab === key && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-[var(--color-primary-container)] rounded-[var(--radius-pill)]" />}
              </button>
            ))}
          </div>
          {renderTabContent()}
        </div>
      </div>

      {/* 右侧栏 - 仅横屏 */}
      <div className="hidden lg:flex flex-col space-y-[var(--space-apple-md)]">
        <div className="flex gap-1 border-b border-[var(--border-subtle,rgba(0,0,0,0.06))]">
          {[
            { key: 'overview', label: t(`${HERBS_I18N_PREFIX}tab.overviewFull`) },
            { key: 'compounds', label: t(`${HERBS_I18N_PREFIX}tab.compounds`, { count: compounds.length }) },
            { key: 'targets', label: t(`${HERBS_I18N_PREFIX}tab.targets`, { count: targets.length }) },
            { key: 'diseases', label: t(`${HERBS_I18N_PREFIX}tab.diseases`, { count: diseases.length }) },
          ].map(({ key, label }) => (
            <button
              key={key}
              onClick={() => setActiveTab(key as 'overview' | 'compounds' | 'targets' | 'diseases')}
              className={`px-[var(--space-apple-md)] py-2.5 text-sm font-medium transition-all relative ${activeTab === key ? 'text-[var(--color-primary-text)]' : 'text-[var(--text-muted,#9A9A9F)] hover:text-[var(--text-secondary,#6E6E73)]'}`}
            >
              {label}
              {activeTab === key && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-[var(--color-primary-container)] rounded-[var(--radius-pill)]" />}
            </button>
          ))}
        </div>
        <div className="flex-1 overflow-y-auto min-h-0">{renderTabContent()}</div>
      </div>
    </div>
  );
}

// ─── SymMap 药材详情 ───
function SymMapHerbDetail({ herb }: { herb: any }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-[var(--space-apple-md)]">
      {/* 基本信息 */}
      <div className="rounded-[var(--radius-Apple-sm)] bg-gradient-to-br from-accent-50 to-accent-100 dark:from-accent-950 dark:to-accent-950 p-[var(--space-apple-md)] border border-[var(--color-accent-border)]/50 dark:border-[var(--color-accent)]/20">
        <div className="flex items-start gap-[var(--space-apple-sm)] mb-[var(--space-apple-sm)]">
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-1">
              <h3 className="text-lg font-bold text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))]">{herb.name_cn || herb.nameCn}</h3>
              {herb.symmap_id && (
                <Badge variant="neutral" size="sm" className="font-mono text-xs">
                  SymMap #{herb.symmap_id}
                </Badge>
              )}
            </div>
            <p className="text-sm text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] italic font-mono">{herb.name_latin || herb.nameLatin}</p>
            {herb.name_pinyin || herb.namePinyin ? (
              <p className="text-xs text-[var(--text-muted,#9A9A9F)] font-mono mt-0.5">{herb.name_pinyin || herb.namePinyin}</p>
            ) : null}
            {herb.name_eng || herb.nameEng ? (
              <p className="text-xs text-[var(--text-muted,#9A9A9F)] mt-0.5">{herb.name_eng || herb.nameEng}</p>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 sm:grid-cols-3 gap-[var(--space-apple-sm)] mt-[var(--space-apple-sm)]">
          {herb.nature_cn || herb.natureCn ? (
            <div className="bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-sm)] p-2 border border-[var(--color-accent-border)]/50 dark:border-accent-900/20">
              <div className="text-xs text-[var(--text-muted,#9A9A9F)] uppercase tracking-wider">{t(`${HERBS_I18N_PREFIX}detail.nature`)}</div>
              <div className="text-sm font-medium text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))] mt-0.5">{herb.nature_cn || herb.natureCn}</div>
            </div>
          ) : null}
          {herb.meridians_cn || herb.meridiansCn ? (
            <div className="bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-sm)] p-2 border border-[var(--color-accent-border)]/50 dark:border-accent-900/20">
              <div className="text-xs text-[var(--text-muted,#9A9A9F)] uppercase tracking-wider">{t(`${HERBS_I18N_PREFIX}detail.meridian`)}</div>
              <div className="text-sm font-medium text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))] mt-0.5">{herb.meridians_cn || herb.meridiansCn}</div>
            </div>
          ) : null}
          {herb.category_cn || herb.categoryCn ? (
            <div className="bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-sm)] p-2 border border-[var(--color-accent-border)]/50 dark:border-accent-900/20">
              <div className="text-xs text-[var(--text-muted,#9A9A9F)] uppercase tracking-wider">{t(`${HERBS_I18N_PREFIX}detail.category`)}</div>
              <div className="text-sm font-medium text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))] mt-0.5">{herb.category_cn || herb.categoryCn}</div>
            </div>
          ) : null}
          {herb.use_part ? (
            <div className="bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-sm)] p-2 border border-[var(--color-accent-border)]/50 dark:border-accent-900/20">
              <div className="text-xs text-[var(--text-muted,#9A9A9F)] uppercase tracking-wider">{t(`${HERBS_I18N_PREFIX}detail.usePart`)}</div>
              <div className="text-sm font-medium text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))] mt-0.5">{herb.use_part}</div>
            </div>
          ) : null}
          {herb.category_eng ? (
            <div className="bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-sm)] p-2 border border-[var(--color-accent-border)]/50 dark:border-accent-900/20">
              <div className="text-xs text-[var(--text-muted,#9A9A9F)] uppercase tracking-wider">{t(`${HERBS_I18N_PREFIX}detail.categoryEn`)}</div>
              <div className="text-sm font-medium text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))] mt-0.5">{herb.category_eng}</div>
            </div>
          ) : null}
          {herb.alias ? (
            <div className="bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-sm)] p-2 border border-[var(--color-accent-border)]/50 dark:border-accent-900/20 sm:col-span-2">
              <div className="text-xs text-[var(--text-muted,#9A9A9F)] uppercase tracking-wider">{t(`${HERBS_I18N_PREFIX}detail.alias`)}</div>
              <div className="text-sm font-medium text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))] mt-0.5">{herb.alias}</div>
            </div>
          ) : null}
        </div>
      </div>

      {(herb.tcmsp_id || herb.tcmid_id || herb.tcmid2_id || herb.herbdb_id) && (
        <div className="rounded-[var(--radius-Apple-sm)] bg-[var(--bg-tertiary)] p-[var(--space-apple-sm)] border border-[var(--border-subtle,rgba(0,0,0,0.06))]">
          <h4 className="text-xs font-semibold text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-secondary,#A1A1A6)] mb-2">{t(`${HERBS_I18N_PREFIX}detail.crossRef`)}</h4>
          <div className="flex flex-wrap gap-2">
            {herb.tcmsp_id && (
              <Badge variant="info" size="sm">TCMSP: {herb.tcmsp_id}</Badge>
            )}
            {herb.tcmid_id && (
              <Badge variant="warning" size="sm">TCMID: {herb.tcmid_id}</Badge>
            )}
            {herb.tcmid2_id && (
              <Badge variant="warning" size="sm">TCM-ID: {herb.tcmid2_id}</Badge>
            )}
            {herb.herbdb_id && (
              <Badge variant="neutral" size="sm">HERB: {herb.herbdb_id}</Badge>
            )}
          </div>
        </div>
      )}

      {/* 数据信息 */}
      <div className="rounded-[var(--radius-Apple-sm)] bg-[var(--bg-tertiary)] p-[var(--space-apple-sm)] border border-[var(--border-subtle,rgba(0,0,0,0.06))]">
        <h4 className="text-xs font-semibold text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-secondary,#A1A1A6)] mb-2">{t(`${HERBS_I18N_PREFIX}detail.dataInfo`)}</h4>
        <div className="flex flex-wrap gap-2 text-xs text-[var(--text-muted,#9A9A9F)]">
          {herb.source_version && (
            <span>{t(`${HERBS_I18N_PREFIX}detail.version`, { value: herb.source_version })}</span>
          )}
          {herb.synced_at && (
            <span>{t(`${HERBS_I18N_PREFIX}detail.synced`, { value: new Date(herb.synced_at).toLocaleDateString('zh-CN') })}</span>
          )}
          {herb.created_at && (
            <span>{t(`${HERBS_I18N_PREFIX}detail.createdAt`, { value: new Date(herb.created_at).toLocaleDateString('zh-CN') })}</span>
          )}
        </div>
      </div>

      {/* 功效可视化 */}
      {herb.function_cn || herb.functionCn ? (
        <div className="rounded-[var(--radius-Apple-sm)] bg-gradient-to-br from-success-50 to-success-100 dark:from-success-950 dark:to-success-950 p-[var(--space-apple-md)] border border-[var(--color-success-border)]/50 dark:border-[var(--color-success)]/20">
          <h4 className="text-xs font-semibold text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-secondary,#A1A1A6)] mb-2 flex items-center gap-1.5">
            <span className="w-1 h-3 rounded-[var(--radius-pill)] bg-gradient-to-b from-success-400 to-success-600"></span>
            {t(`${HERBS_I18N_PREFIX}detail.effects`)}
          </h4>
          <p className="text-sm text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))] leading-relaxed">{herb.function_cn || herb.functionCn}</p>
          {herb.function_en || herb.functionEn ? (
            <p className="text-xs text-[var(--text-muted,#9A9A9F)] mt-1 italic">{herb.function_en || herb.functionEn}</p>
          ) : null}
        </div>
      ) : null}

      {/* 性味可视化 */}
      {herb.nature_cn || herb.natureCn ? (
        <div className="rounded-[var(--radius-Apple-sm)] bg-gradient-to-br from-warning-50 to-warning-100 dark:from-warning-950 dark:to-warning-950 p-[var(--space-apple-md)] border border-[var(--color-warning-border)]/50 dark:border-[var(--color-warning)]/20">
          <h4 className="text-xs font-semibold text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-secondary,#A1A1A6)] mb-2 flex items-center gap-1.5">
            <span className="w-1 h-3 rounded-[var(--radius-pill)] bg-gradient-to-b from-warning-400 to-warning-600"></span>
            {t(`${HERBS_I18N_PREFIX}detail.natureFlavor`)}
          </h4>
          <p className="text-sm text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))] leading-relaxed">{herb.nature_cn || herb.natureCn}</p>
          {herb.nature_eng || herb.natureEng ? (
            <p className="text-xs text-[var(--text-muted,#9A9A9F)] mt-1 italic">{herb.nature_eng || herb.natureEng}</p>
          ) : null}
        </div>
      ) : null}

      {/* 归经可视化 */}
      {herb.meridians_cn || herb.meridiansCn ? (
        <div className="rounded-[var(--radius-Apple-sm)] bg-gradient-to-br from-secondary-50 to-accent-100 dark:from-secondary-950 dark:to-accent-950 p-[var(--space-apple-md)] border border-[var(--color-secondary-border)]/50 dark:border-[var(--color-secondary)]/20">
          <h4 className="text-xs font-semibold text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-secondary,#A1A1A6)] mb-2 flex items-center gap-1.5">
            <span className="w-1 h-3 rounded-[var(--radius-pill)] bg-gradient-to-b from-secondary-400 to-secondary-600"></span>
            {t(`${HERBS_I18N_PREFIX}detail.meridian`)}
          </h4>
          <p className="text-sm text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))] leading-relaxed">{herb.meridians_cn || herb.meridiansCn}</p>
          {herb.meridians_eng || herb.meridiansEng ? (
            <p className="text-xs text-[var(--text-muted,#9A9A9F)] mt-1 italic">{herb.meridians_eng || herb.meridiansEng}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}


