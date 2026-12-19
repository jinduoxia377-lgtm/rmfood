/**
 * useNewsListParams — URLSearchParams ↔ 列表查询参数的**唯一转换点**
 *
 * 状态全部进 URL（可分享 / 可刷新 / 可被 SEO 抓）：
 *   `?page=2`（≥2 才写）、`?q=关键词`、`?sort=views`（latest 默认不写）。
 * 分类与标签走 path（`/news/category/:slug`、`/news/t/:tag`），不进 query。
 *
 * 02-frontend §4.3 + 04-design §4.1。
 */
import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { NewsSort } from '@/api/news';

export interface NewsListQuery {
  page: number;
  q: string;
  sort: NewsSort;
}

const MAX_Q_LENGTH = 80;

function parsePage(raw: string | null): number {
  const value = Number(raw);
  return Number.isFinite(value) && value >= 1 ? Math.floor(value) : 1;
}

function parseSort(raw: string | null): NewsSort {
  return raw === 'views' ? 'views' : 'latest';
}

export interface UseNewsListParamsResult {
  /** 规范化后的查询状态 */
  params: NewsListQuery;
  /** 是否有任一筛选条件（用于空态文案与置顶区判定） */
  hasFilter: boolean;
  /** 合并写入 query；`page` 重置语义由调用方通过 resetPage 控制 */
  setParams: (next: Partial<NewsListQuery>, options?: { replace?: boolean }) => void;
  /** 清空 q 与 sort，保留 page=1 */
  clearFilters: () => void;
}

export function useNewsListParams(): UseNewsListParamsResult {
  const [searchParams, setSearchParams] = useSearchParams();

  const params = useMemo<NewsListQuery>(
    () => ({
      page: parsePage(searchParams.get('page')),
      q: (searchParams.get('q') ?? '').slice(0, MAX_Q_LENGTH).trim(),
      sort: parseSort(searchParams.get('sort')),
    }),
    [searchParams],
  );

  const setParams = useCallback<UseNewsListParamsResult['setParams']>(
    (next, options) => {
      const merged: NewsListQuery = { ...params, ...next };
      const search = new URLSearchParams();
      // page<=1 不写 query：避免 `/news?page=1` 与 `/news` 变成两个 URL
      if (merged.page > 1) search.set('page', String(merged.page));
      if (merged.q) search.set('q', merged.q);
      if (merged.sort === 'views') search.set('sort', 'views');
      setSearchParams(search, { replace: options?.replace ?? false });
    },
    [params, setSearchParams],
  );

  const clearFilters = useCallback(() => {
    setSearchParams(new URLSearchParams(), { replace: false });
  }, [setSearchParams]);

  return {
    params,
    hasFilter: Boolean(params.q) || params.sort !== 'latest',
    setParams,
    clearFilters,
  };
}

export { MAX_Q_LENGTH };
