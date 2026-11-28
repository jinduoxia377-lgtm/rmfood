/**
 * TCMSP 靶点检索面板
 * 展示 3,300+ 靶点数据，支持关键词搜索
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { databaseApi } from '@/api/database';
import { Input, Button, Badge } from '@/components/ui';
import { Search, Download, ArrowUp, ArrowDown, Minus } from 'lucide-react';

type SortField = 'name' | 'gene_symbol';
type SortDir = 'asc' | 'desc';

export default function TargetsTab() {
  const { t } = useTranslation();
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  const pageSize = 20;

  const targetsQuery = useQuery({
    queryKey: ['db-targets', keyword, page, sortField, sortDir],
    queryFn: async () => databaseApi.searchTargets({
      keyword: keyword.trim() || undefined,
      page, page_size: pageSize,
    }),
  });

  const statsQuery = useQuery({
    queryKey: ['db-targets-stats'],
    queryFn: () => databaseApi.getTargetStats(),
  });

  const total = targetsQuery.data?.total ?? 0;
  const items = targetsQuery.data?.items ?? [];
  const totalPages = Math.ceil(total / pageSize);

  const doSearch = () => setPage(1);

  const toggleSort = (field: SortField) => {
    if (sortField === field) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortField(field); setSortDir('asc'); }
  };

  const SortIcon = ({ field }: { field: SortField }) => {
    if (sortField !== field) return <Minus className="w-3 h-3 ml-0.5 opacity-20" />;
    return sortDir === 'asc' ? <ArrowUp className="w-3 h-3 ml-0.5 text-[var(--color-primary-text)]" />
      : <ArrowDown className="w-3 h-3 ml-0.5 text-[var(--color-primary-text)]" />;
  };

  const exportCSV = () => {
    const headers = [t('pages.database.targets.col.name'), t('pages.database.targets.col.geneSymbol'), t('pages.database.targets.col.organism'), t('pages.database.targets.col.source')];
    const rows = items.map((tg: any) => [tg.name, tg.gene_symbol || '', tg.organism || '', tg.source || '']);
    const csv = [headers, ...rows].map((r: any[]) => r.map((c: any) => `"${c}"`).join(',')).join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `targets_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* 统计概览 */}
      {statsQuery.data && (
        <div className="flex flex-wrap gap-3">
          {[
            { label: 'total', value: statsQuery.data.total_targets?.toLocaleString() ?? '-', color: 'text-[var(--color-primary-text)]' },
            { label: 'withGene', value: statsQuery.data.with_gene_symbol?.toLocaleString() ?? '0', color: 'text-[var(--color-accent-text)]' },
          ].map((s, i) => (
            <div key={i} className="card px-4 py-3 flex-1 min-w-[140px]">
              <div className={`text-lg font-bold ${s.color} tabular-nums`}>{s.value}</div>
              <div className="text-xs text-[var(--text-muted)] font-medium">{t(`pages.database.targets.stat.${s.label}`)}</div>
            </div>
          ))}
        </div>
      )}

      {/* 搜索栏 */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]" />
          <Input value={keyword} onChange={(e) => setKeyword(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && doSearch()} placeholder={t('pages.database.targets.searchPlaceholder')} className="pl-9" />
        </div>
        <Button variant="primary" size="sm" onClick={doSearch} icon={<Search className="w-3.5 h-3.5" />}>{t('pages.database.targets.search')}</Button>
        <Button variant="ghost" size="sm" onClick={exportCSV} icon={<Download className="w-3.5 h-3.5" />} disabled={items.length === 0}>{t('pages.database.targets.export')}</Button>
      </div>

      <div className="text-xs text-[var(--text-muted)]">{t('pages.database.targets.countSummary', { total: total.toLocaleString(), page, totalPages: totalPages || 1 })}</div>

      {/* 表格 */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--border-color)] bg-[var(--bg-tertiary)]/50">
                <th scope="col" className="px-4 py-2.5 text-left text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider">
                  <button onClick={() => toggleSort('name')} className="flex items-center gap-1 hover:text-[var(--color-primary-text)] transition-colors">
                    {/* eslint-disable-next-line react-hooks/static-components -- 局部排序图标 */}
                    {t('pages.database.targets.col.name')} <SortIcon field="name" />
                  </button>
                </th>
                <th scope="col" className="px-4 py-2.5 text-left text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider">
                  <button onClick={() => toggleSort('gene_symbol')} className="flex items-center gap-1 hover:text-[var(--color-primary-text)] transition-colors">
                    {/* eslint-disable-next-line react-hooks/static-components -- 局部排序图标 */}
                    {t('pages.database.targets.col.geneSymbol')} <SortIcon field="gene_symbol" />
                  </button>
                </th>
                <th scope="col" className="px-4 py-2.5 text-left text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider">{t('pages.database.targets.col.organism')}</th>
                <th scope="col" className="px-4 py-2.5 text-left text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider">{t('pages.database.targets.col.source')}</th>
              </tr>
            </thead>
            <tbody>
              {targetsQuery.isLoading ? (
                <tr><td colSpan={4} className="px-4 py-8 text-center text-[var(--text-muted)] text-sm">{t('pages.database.targets.loading')}</td></tr>
              ) : items.length === 0 ? (
                <tr><td colSpan={4} className="px-4 py-8 text-center text-[var(--text-muted)] text-sm">{t('pages.database.targets.empty')}</td></tr>
              ) : items.map((t: any) => (
                <tr key={t.id} className="border-b border-[var(--border-color)]/50 hover:bg-[var(--bg-tertiary)] dark:hover:bg-[var(--bg-tertiary)]/30 transition-colors">
                  <td className="px-4 py-2.5 font-medium text-[var(--text-primary)]">
                    <span className="inline-block max-w-[300px] truncate align-bottom" title={t.name}>{t.name}</span>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs text-[var(--color-primary-text)] dark:text-[var(--color-primary-text)]">{t.gene_symbol || <span className="text-[var(--text-muted)]">-</span>}</td>
                  <td className="px-4 py-2.5 text-[var(--text-muted)]">{t.organism || '-'}</td>
                  <td className="px-4 py-2.5"><Badge variant="secondary" size="sm">{t.source || 'tcmsp'}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <div className="text-xs text-[var(--text-muted)]">{t('pages.database.targets.pageSummary', { from: ((page - 1) * pageSize) + 1, to: Math.min(page * pageSize, total), total })}</div>
          <div className="flex items-center gap-1">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>{t('pages.database.targets.prevPage')}</Button>
            <span className="px-3 py-1 text-xs font-medium text-[var(--text-muted)]">{page} / {totalPages}</span>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>{t('pages.database.targets.nextPage')}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
