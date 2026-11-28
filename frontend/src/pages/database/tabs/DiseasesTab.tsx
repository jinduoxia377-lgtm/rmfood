/**
 * TCMSP 疾病检索面板
 * 展示 867+ 疾病数据，支持关键词搜索
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { databaseApi } from '@/api/database';
import { Input, Button } from '@/components/ui';
import { Search, Download } from 'lucide-react';

export default function DiseasesTab() {
  const { t } = useTranslation();
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);

  const pageSize = 20;

  const diseasesQuery = useQuery({
    queryKey: ['db-diseases', keyword, page],
    queryFn: async () => databaseApi.searchDiseases({
      keyword: keyword.trim() || undefined,
      page, page_size: pageSize,
    }),
  });

  const statsQuery = useQuery({
    queryKey: ['db-diseases-stats'],
    queryFn: () => databaseApi.getDiseaseStats(),
  });

  const total = diseasesQuery.data?.total ?? 0;
  const items = diseasesQuery.data?.items ?? [];
  const totalPages = Math.ceil(total / pageSize);

  const doSearch = () => setPage(1);

  const exportCSV = () => {
    const headers = [t('pages.database.diseases.col.name'), 'MeSH ID', t('pages.database.diseases.col.source')];
    const rows = items.map((d: any) => [d.name, d.mesh_id || '', d.source || '']);
    const csv = [headers, ...rows].map((r: any[]) => r.map((c: any) => `"${c}"`).join(',')).join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `diseases_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* 统计概览 */}
      {statsQuery.data && (
        <div className="flex flex-wrap gap-3">
          <div className="card px-4 py-3 flex-1 min-w-[140px]">
            <div className="text-lg font-bold text-[var(--color-primary-text)] tabular-nums">{statsQuery.data.total_diseases?.toLocaleString() ?? '-'}</div>
            <div className="text-xs text-[var(--text-muted)] font-medium">{t('pages.database.diseases.stat.total')}</div>
          </div>
        </div>
      )}

      {/* 搜索栏 */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]" />
          <Input value={keyword} onChange={(e) => setKeyword(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && doSearch()} placeholder={t('pages.database.diseases.searchPlaceholder')} className="pl-9" />
        </div>
        <Button variant="primary" size="sm" onClick={doSearch} icon={<Search className="w-3.5 h-3.5" />}>{t('pages.database.diseases.search')}</Button>
        <Button variant="ghost" size="sm" onClick={exportCSV} icon={<Download className="w-3.5 h-3.5" />} disabled={items.length === 0}>{t('pages.database.diseases.export')}</Button>
      </div>

      <div className="text-xs text-[var(--text-muted)]">{t('pages.database.diseases.countSummary', { total: total.toLocaleString(), page, totalPages: totalPages || 1 })}</div>

      {/* 表格 */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--border-color)] bg-[var(--bg-tertiary)]/50">
                <th scope="col" className="px-4 py-2.5 text-left text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider">{t('pages.database.diseases.col.name')}</th>
                <th scope="col" className="px-4 py-2.5 text-left text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider">MeSH ID</th>
                <th scope="col" className="px-4 py-2.5 text-left text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider">{t('pages.database.diseases.col.source')}</th>
              </tr>
            </thead>
            <tbody>
              {diseasesQuery.isLoading ? (
                <tr><td colSpan={3} className="px-4 py-8 text-center text-[var(--text-muted)] text-sm">{t('pages.database.diseases.loading')}</td></tr>
              ) : items.length === 0 ? (
                <tr><td colSpan={3} className="px-4 py-8 text-center text-[var(--text-muted)] text-sm">{t('pages.database.diseases.empty')}</td></tr>
              ) : items.map((d: any) => (
                <tr key={d.id} className="border-b border-[var(--border-color)]/50 hover:bg-[var(--bg-tertiary)] dark:hover:bg-[var(--bg-tertiary)]/30 transition-colors">
                  <td className="px-4 py-2.5 font-medium text-[var(--text-primary)]"><span className="inline-block max-w-[280px] truncate align-bottom" title={d.name}>{d.name}</span></td>
                  <td className="px-4 py-2.5 font-mono text-xs text-[var(--text-muted)]">{d.mesh_id || <span className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">-</span>}</td>
                  <td className="px-4 py-2.5 text-[var(--text-muted)] text-xs">{d.source || 'tcmsp'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <div className="text-xs text-[var(--text-muted)]">{t('pages.database.diseases.pageSummary', { from: ((page - 1) * pageSize) + 1, to: Math.min(page * pageSize, total), total })}</div>
          <div className="flex items-center gap-1">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>{t('pages.database.diseases.prevPage')}</Button>
            <span className="px-3 py-1 text-xs font-medium text-[var(--text-muted)]">{page} / {totalPages}</span>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>{t('pages.database.diseases.nextPage')}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
