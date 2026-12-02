/**
 * 成分库浏览面板（IngredientsTab）
 * 走 TCMSP 药学数据（TCMHerb，612 条），支持搜索 / 分类 / 药食同源筛选 / 分页 / 药学明细展开 / 导出。
 * 全量 i18n（react-i18next），数据经 ingredientApi → /ingredients list+stats+detail 三端点。
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ingredientApi } from '@/api/ingredient';
import { Input, Button } from '@/components/ui';
import { Search, Filter, ArrowUp, ArrowDown, Minus, Download, ChevronDown, ChevronRight } from 'lucide-react';

type SortField = 'name' | 'ob_percent' | 'dl_value';
type SortDir = 'asc' | 'desc';

/** 分类展示：空→未分类；含逗号→经络器官组合；否则中医分类（回退原文，避免未知值出现裸 key） */
export function categoryLabel(t: any, category: string | undefined | null): string {
  const raw = String(category ?? '').trim();
  if (!raw) return t('database.ingredients.cats.未分类');
  if (raw.includes(',')) {
    return raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((token) => t('database.ingredients.meridianOrgans.' + token, token))
      .join(', ');
  }
  return t('database.ingredients.cats.' + raw, raw);
}

/** 药学属性名翻译（回退原文） */
export function propertyLabel(t: any, name: string): string {
  return t('database.ingredients.props.' + name, name);
}

/** 药学属性单位渲染：% 原样；kind/item 走 i18n（空串不渲染）；其余回退原文 */
export function propertyUnit(t: any, unit: string | undefined): string {
  const u = String(unit ?? '');
  if (!u) return '';
  if (u === '%') return '%';
  if (u === 'kind' || u === 'item') return t('database.ingredients.units.' + u) || '';
  return u;
}

export default function IngredientsTab() {
  // keyPrefix 'pages'：database 翻译块挂在 pages.database.* 之下（与 Targets/Graph/Herbs 等
  // Tab 的 t('pages.database.*') 约定一致）。本组件内所有 t('database.ingredients.*') 因此
  // 解析为 pages.database.ingredients.*。缺此前缀会导致全部取词回退为裸 key（成分库翻译失效）。
  const { t } = useTranslation(undefined, { keyPrefix: 'pages' });
  const [keyword, setKeyword] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [category, setCategory] = useState('');
  const [foodHomologyOnly, setFoodHomologyOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [sortField, setSortField] = useState<SortField>('ob_percent');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [showFilters, setShowFilters] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const pageSize = 20;

  // 成分库列表（走 TCMHerb list 端点）
  const listQuery = useQuery({
    queryKey: ['db-ingredients', searchTerm, category, foodHomologyOnly, page, sortField, sortDir],
    queryFn: async () => {
      const res = await ingredientApi.getIngredients({
        search: searchTerm.trim() || undefined,
        category: category || undefined,
        is_food_homology: foodHomologyOnly || undefined,
        page,
        page_size: pageSize,
      });
      let items = res.data.data?.items ?? [];
      // 前端排序（OB%/DL/名称）
      items = [...items].sort((a: any, b: any) => {
        const av = sortField === 'name' ? (a.nameCn || a.name || '') : (a[sortField] ?? 0);
        const bv = sortField === 'name' ? (b.nameCn || b.name || '') : (b[sortField] ?? 0);
        if (sortField === 'name') return sortDir === 'asc' ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
        return sortDir === 'asc' ? av - bv : bv - av;
      });
      return { items, total: res.data.data?.total ?? 0 };
    },
  });

  // 成分库统计（走 stats 端点，供分类下拉 + 概览卡）
  const statsQuery = useQuery({
    queryKey: ['db-ingredients-stats'],
    queryFn: async () => {
      const res = await ingredientApi.getIngredientStats();
      return res.data.data;
    },
  });

  const total = listQuery.data?.total ?? 0;
  const items = listQuery.data?.items ?? [];
  const totalPages = Math.ceil(total / pageSize);
  const stats = statsQuery.data;

  const doSearch = () => { setSearchTerm(keyword); setPage(1); };

  const toggleSort = (field: SortField) => {
    if (sortField === field) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortField(field); setSortDir('desc'); }
  };

  const resetFilters = () => { setKeyword(''); setSearchTerm(''); setCategory(''); setFoodHomologyOnly(false); setPage(1); };

  const exportCSV = () => {
    const headers = [
      t('database.ingredients.colName'), t('database.ingredients.colNameCn'),
      t('database.ingredients.colPinyin'), t('database.ingredients.colCategory'),
      t('database.ingredients.colOb'), t('database.ingredients.colDl'),
      t('database.ingredients.colFoodHomology'), t('database.ingredients.colCompounds'),
      t('database.ingredients.colTargets'), t('database.ingredients.colDiseases'),
    ];
    const rows = items.map((c: any) => [
      c.name, c.nameCn, c.pinyin, categoryLabel(t, c.category),
      c.ob_percent ?? '', c.dl_value ?? '',
      c.is_food_homology ? t('database.ingredients.yes') : t('database.ingredients.no'),
      c.compounds?.length ?? 0, c.targets?.length ?? 0, c.diseases?.length ?? 0,
    ]);
    const csv = [headers, ...rows].map((r: any[]) => r.map((c: any) => `"${c}"`).join(',')).join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ingredients_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const SortIcon = ({ field }: { field: SortField }) => {
    if (sortField !== field) return <Minus className="w-3 h-3 ml-0.5 opacity-20" />;
    return sortDir === 'asc'
      ? <ArrowUp className="w-3 h-3 ml-0.5 text-[var(--color-primary-text)]" />
      : <ArrowDown className="w-3 h-3 ml-0.5 text-[var(--color-primary-text)]" />;
  };

  const obColor = (ob: number | null) => {
    if (ob === null) return 'text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]';
    if (ob >= 50) return 'text-[var(--color-primary-text)] font-semibold';
    if (ob >= 30) return 'text-[var(--color-warning-text)] dark:text-[var(--color-warning-text)]';
    return 'text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]';
  };

  const dlColor = (dl: number | null) => {
    if (dl === null) return 'text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]';
    if (dl >= 0.50) return 'text-[var(--color-primary-text)] font-semibold';
    if (dl >= 0.18) return 'text-[var(--color-warning-text)] dark:text-[var(--color-warning-text)]';
    return 'text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]';
  };

  const obLabel = (ob: number | null) => {
    if (ob === null) return '-';
    if (ob >= 50) return t('database.ingredients.obHigh');
    if (ob >= 30) return t('database.ingredients.obMid');
    return t('database.ingredients.obLow');
  };

  return (
    <div className="space-y-[var(--space-apple-md)]">
      {/* 标题 */}
      <div>
        <div className="text-base font-semibold text-[var(--text-primary)]">{t('database.ingredients.title')}</div>
        <div className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('database.ingredients.subtitle')}</div>
      </div>

      {/* 统计概览 */}
      {stats && (
        <div className="flex flex-wrap gap-[var(--space-apple-sm)]">
          {[
            { label: t('database.ingredients.statsTotal'), value: stats.total?.toLocaleString() ?? '-', color: 'text-[var(--color-primary-text)]' },
            { label: t('database.ingredients.statsHomology'), value: stats.food_homology_count?.toLocaleString() ?? '0', color: 'text-[var(--color-accent-text)]' },
            { label: t('database.ingredients.statsCategories'), value: stats.categories?.length ?? 0, color: 'text-[var(--color-success-text)]' },
          ].map((s, i) => (
            <div key={i} className="card px-[var(--space-apple-md)] py-[var(--space-apple-md)] flex-1 min-w-[140px]">
              <div className={`text-lg font-bold ${s.color} tabular-nums`}>{s.value}</div>
              <div className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium">{s.label}</div>
            </div>
          ))}
        </div>
      )}

      {/* 搜索栏 */}
      <div className="flex flex-wrap gap-[var(--space-apple-sm)] items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]" />
          <Input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && doSearch()}
            placeholder={t('database.ingredients.searchPlaceholder')}
            className="pl-9"
          />
        </div>
        <Button variant="outline" size="sm" onClick={() => setShowFilters(!showFilters)} icon={<Filter className="w-3.5 h-3.5" />}>
          {t('database.ingredients.filter')}
        </Button>
        <Button variant="primary" size="sm" onClick={doSearch} icon={<Search className="w-3.5 h-3.5" />}>
          {t('database.ingredients.search')}
        </Button>
        <Button variant="ghost" size="sm" onClick={exportCSV} icon={<Download className="w-3.5 h-3.5" />} disabled={items.length === 0}>
          {t('database.ingredients.export')}
        </Button>
      </div>

      {/* 筛选面板 */}
      {showFilters && (
        <div className="card p-[var(--space-apple-md)] space-y-[var(--space-apple-sm)]">
          <div className="flex flex-wrap gap-[var(--space-apple-sm)] items-center">
            <div className="flex items-center gap-2">
              <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('database.ingredients.categoryLabel')}:</span>
              <select
                value={category}
                onChange={(e) => { setCategory(e.target.value); setPage(1); }}
                className="text-xs border rounded px-2 py-1 bg-[var(--bg-primary)] text-[var(--text-primary)]"
              >
                <option value="">{t('database.ingredients.categoryAll')}</option>
                {stats?.categories?.map((c: any) => (
                  <option key={c.category} value={c.category}>{categoryLabel(t, c.category)} ({c.count})</option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-2 text-xs text-[var(--text-primary)] cursor-pointer">
              <input type="checkbox" checked={foodHomologyOnly} onChange={(e) => { setFoodHomologyOnly(e.target.checked); setPage(1); }} />
              {t('database.ingredients.foodHomologyOnly')}
            </label>
            <Button variant="ghost" size="sm" onClick={resetFilters}>
              {t('database.ingredients.resetFilter')}
            </Button>
          </div>
        </div>
      )}

      {/* 结果计数 */}
      <div className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
        {t('database.ingredients.resultCount', { total: total.toLocaleString(), page, totalPages: totalPages || 1 })}
      </div>

      {/* 表格 */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--border-color)] bg-[var(--bg-tertiary)]/50">
                <th className="px-2 py-2.5"></th>
                <th className="px-[var(--space-apple-md)] py-2.5 text-left text-xs font-semibold text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] uppercase tracking-wider">
                  <button onClick={() => toggleSort('name')} className="flex items-center gap-1 hover:text-[var(--color-primary-text)] transition-colors">
                    {t('database.ingredients.colNameCn')}
                    {/* eslint-disable-next-line react-hooks/static-components */}
                    <SortIcon field="name" />
                  </button>
                </th>
                <th className="px-[var(--space-apple-md)] py-2.5 text-left text-xs font-semibold text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] uppercase tracking-wider">{t('database.ingredients.colPinyin')}</th>
                <th className="px-[var(--space-apple-md)] py-2.5 text-left text-xs font-semibold text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] uppercase tracking-wider">{t('database.ingredients.colCategory')}</th>
                <th className="px-[var(--space-apple-md)] py-2.5 text-left text-xs font-semibold text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] uppercase tracking-wider">
                  <button onClick={() => toggleSort('ob_percent')} className="flex items-center gap-1 hover:text-[var(--color-primary-text)] transition-colors">
                    {t('database.ingredients.colOb')}
                    {/* eslint-disable-next-line react-hooks/static-components */}
                    <SortIcon field="ob_percent" />
                  </button>
                </th>
                <th className="px-[var(--space-apple-md)] py-2.5 text-left text-xs font-semibold text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] uppercase tracking-wider">
                  <button onClick={() => toggleSort('dl_value')} className="flex items-center gap-1 hover:text-[var(--color-primary-text)] transition-colors">
                    {t('database.ingredients.colDl')}
                    {/* eslint-disable-next-line react-hooks/static-components */}
                    <SortIcon field="dl_value" />
                  </button>
                </th>
                <th className="px-[var(--space-apple-md)] py-2.5 text-left text-xs font-semibold text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] uppercase tracking-wider">{t('database.ingredients.colFoodHomology')}</th>
                <th className="px-[var(--space-apple-md)] py-2.5 text-left text-xs font-semibold text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] uppercase tracking-wider">{t('database.ingredients.colCompounds')}</th>
                <th className="px-[var(--space-apple-md)] py-2.5 text-left text-xs font-semibold text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] uppercase tracking-wider">{t('database.ingredients.colTargets')}</th>
              </tr>
            </thead>
            <tbody>
              {listQuery.isLoading ? (
                <tr><td colSpan={9} className="px-[var(--space-apple-md)] py-8 text-center text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] text-sm">{t('database.ingredients.loading')}</td></tr>
              ) : items.length === 0 ? (
                <tr><td colSpan={9} className="px-[var(--space-apple-md)] py-8 text-center text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] text-sm">{t('database.ingredients.empty')}</td></tr>
              ) : items.map((c: any) => (
                <IngredientRow
                  key={c.id}
                  item={c}
                  expanded={expandedId === c.id}
                  onToggle={() => setExpandedId(expandedId === c.id ? null : c.id)}
                  obColor={obColor}
                  dlColor={dlColor}
                  obLabel={obLabel}
                  t={t}
                />
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 分页 */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <div className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
            {t('database.ingredients.range', { from: ((page - 1) * pageSize) + 1, to: Math.min(page * pageSize, total), total })}
          </div>
          <div className="flex items-center gap-1">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>
              {t('database.ingredients.prevPage')}
            </Button>
            <span className="px-[var(--space-apple-sm)] py-1 text-xs font-medium text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
              {page} / {totalPages}
            </span>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>
              {t('database.ingredients.nextPage')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** 单行成分 + 展开明细 */
function IngredientRow({ item, expanded, onToggle, obColor, dlColor, obLabel, t }: {
  item: any;
  expanded: boolean;
  onToggle: () => void;
  obColor: (v: number | null) => string;
  dlColor: (v: number | null) => string;
  obLabel: (v: number | null) => string;
  t: any;
}) {
  return (
    <>
      <tr className="border-b border-[var(--border-color)]/50 hover:bg-[var(--bg-tertiary)] dark:hover:bg-[var(--bg-tertiary)]/30 transition-colors">
        <td className="px-2 py-2.5">
          <button onClick={onToggle} className="p-1 rounded hover:bg-[var(--bg-tertiary)] transition-colors" aria-label={expanded ? t('database.ingredients.collapse') : t('database.ingredients.expand')}>
            {expanded ? <ChevronDown className="w-4 h-4 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]" /> : <ChevronRight className="w-4 h-4 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]" />}
          </button>
        </td>
        <td className="px-[var(--space-apple-md)] py-2.5 font-medium text-[var(--text-primary)]">
          <span className="inline-block max-w-[160px] truncate align-bottom" title={item.nameCn}>{item.nameCn || item.name}</span>
        </td>
        <td className="px-[var(--space-apple-md)] py-2.5 text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{item.pinyin || '-'}</td>
        <td className="px-[var(--space-apple-md)] py-2.5 text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{categoryLabel(t, item.category)}</td>
        <td className={`px-[var(--space-apple-md)] py-2.5 tabular-nums ${obColor(item.ob_percent)}`}>
          {item.ob_percent ?? '-'}
          {item.ob_percent !== null && <span className="ml-1 text-[10px] opacity-70">{obLabel(item.ob_percent)}</span>}
        </td>
        <td className={`px-[var(--space-apple-md)] py-2.5 tabular-nums ${dlColor(item.dl_value)}`}>{item.dl_value ?? '-'}</td>
        <td className="px-[var(--space-apple-md)] py-2.5">
          {item.is_food_homology
            ? <span className="text-xs px-2 py-0.5 rounded bg-[var(--color-success-bg)] text-[var(--color-success-text)]">{t('database.ingredients.yes')}</span>
            : <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('database.ingredients.no')}</span>}
        </td>
        <td className="px-[var(--space-apple-md)] py-2.5 tabular-nums text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{item.compounds?.length ?? 0}</td>
        <td className="px-[var(--space-apple-md)] py-2.5 tabular-nums text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{item.targets?.length ?? 0}</td>
      </tr>
      {expanded && (
        <tr className="bg-[var(--bg-tertiary)]/30">
          <td colSpan={9} className="px-[var(--space-apple-md)] py-4">
            <IngredientDetail item={item} t={t} />
          </td>
        </tr>
      )}
    </>
  );
}

/** 药学明细展开 */
function IngredientDetail({ item, t }: { item: any; t: any }) {
  const hasData = typeof item.has_pharmacology === 'boolean'
    ? item.has_pharmacology
    : (item.compounds?.length ?? 0) > 0 || (item.targets?.length ?? 0) > 0 || (item.diseases?.length ?? 0) > 0;
  return (
    <div className="space-y-3">
      {item.description && (
        <div className="text-sm text-[var(--text-primary)]"><span className="font-medium">{t('database.ingredients.detail')}:</span> {item.description}</div>
      )}
      {item.properties?.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {item.properties.map((p: any, i: number) => (
            <span key={i} className="text-xs px-2 py-1 rounded bg-[var(--bg-secondary)] text-[var(--text-secondary)]">{propertyLabel(t, p.name)}: {p.value}{propertyUnit(t, p.unit)}</span>
          ))}
        </div>
      )}
      {!hasData && item.description ? null : !hasData ? (
        <div className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('database.ingredients.sourceNotCovered')}</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <ListBlock title={t('database.ingredients.compounds', { count: item.compounds?.length ?? 0 })} items={item.compounds} />
          <ListBlock title={t('database.ingredients.targets', { count: item.targets?.length ?? 0 })} items={item.targets} />
          <ListBlock title={t('database.ingredients.diseases', { count: item.diseases?.length ?? 0 })} items={item.diseases} />
        </div>
      )}
    </div>
  );
}

/** 列表块（化合物/靶点/疾病） */
function ListBlock({ title, items }: { title: string; items: any[] }) {
  const list = items ?? [];
  if (list.length === 0) return null;
  const shown = list.slice(0, 8);
  return (
    <div className="card p-2">
      <div className="text-xs font-semibold text-[var(--text-primary)] mb-1">{title}</div>
      <div className="flex flex-wrap gap-1">
        {shown.map((x: any, i: number) => (
          <span key={i} className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] text-[var(--text-secondary)]">
            {typeof x === 'string' ? x : (x.name || x.id || JSON.stringify(x).slice(0, 20))}
          </span>
        ))}
        {list.length > 8 && <span className="text-[10px] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">+{list.length - 8}</span>}
      </div>
    </div>
  );
}
