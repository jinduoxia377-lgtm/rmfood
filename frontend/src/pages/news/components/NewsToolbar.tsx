/**
 * NewsToolbar — 搜索 + 排序（04-design §4.2 / §11.1）
 *
 * 搜索不用单独路由：`/news?q=`（02-frontend §8，禁止新增 /news/search）。
 * 输入做 300ms 防抖，只把最终值写进 URL —— 每敲一个字就 `setSearchParams`
 * 会产生一次导航 + 一次请求，后退键会变成「一个字一个历史记录」。
 *
 * 表单带 `role="search"`，输入框有可见 `<label>`（视觉隐藏），满足 ui:guard。
 */
import { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useDebounce } from '@/hooks/useDebounce';
import type { NewsSort } from '@/api/news';
import { MAX_Q_LENGTH } from '../hooks/useNewsListParams';

export function NewsToolbar({
  q,
  sort,
  onQueryChange,
  onSortChange,
}: {
  q: string;
  sort: NewsSort;
  onQueryChange: (value: string) => void;
  onSortChange: (value: NewsSort) => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(q);
  /**
   * URL 被外部改（后退/前进、清空筛选）时同步回输入框。
   *
   * 用「渲染期调整 state」而不是 `useEffect(() => setDraft(q), [q])`：
   * 后者会触发 eslint `react-hooks/set-state-in-effect`（同步 setState 在 effect 里
   * 会造成级联渲染），而且效果完全等价 —— 都是「q 变了就把 draft 拉齐一次」。
   * 条件 `q !== syncedQuery` 保证一次 prop 变化只调整一次，不会死循环。
   */
  const [syncedQuery, setSyncedQuery] = useState(q);
  if (q !== syncedQuery) {
    setSyncedQuery(q);
    setDraft(q);
  }
  const debounced = useDebounce(draft, 300);
  /**
   * 上一次「由输入框驱动」提交的值。
   * 没有它的话，`useDebounce` 的初值（mount 后 300ms 才落定）会触发一次
   * 「把当前 q 再写回 URL」的空导航，后退键会多出一条无意义历史。
   */
  const lastCommitted = useRef<string | null>(null);

  useEffect(() => {
    const normalized = debounced.trim().slice(0, MAX_Q_LENGTH);
    if (lastCommitted.current === normalized) return;
    lastCommitted.current = normalized;
    if (normalized !== q) onQueryChange(normalized);
    // onQueryChange 每次渲染都是新函数，故意不列入依赖：只由输入值驱动
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  return (
    <div className="news-toolbar">
      <form
        className="news-search"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          onQueryChange(draft.trim().slice(0, MAX_Q_LENGTH));
        }}
      >
        <label className="news-search__label" htmlFor="news-search-input">
          {t('pages.news.list.searchLabel')}
        </label>
        <Search className="news-search__icon" size={16} aria-hidden="true" />
        <input
          id="news-search-input"
          type="search"
          className="news-search__input"
          value={draft}
          maxLength={MAX_Q_LENGTH}
          placeholder={t('pages.news.list.searchPlaceholder')}
          onChange={(event) => setDraft(event.target.value)}
          autoComplete="off"
        />
        {draft && (
          <button
            type="button"
            className="news-search__clear"
            aria-label={t('pages.news.list.clearSearch')}
            onClick={() => {
              setDraft('');
              onQueryChange('');
            }}
          >
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </form>

      <div className="news-sort">
        <label className="news-sort__label" htmlFor="news-sort-select">
          {t('pages.news.list.sortLabel')}
        </label>
        <select
          id="news-sort-select"
          className="news-sort__select"
          value={sort}
          onChange={(event) => onSortChange(event.target.value === 'views' ? 'views' : 'latest')}
        >
          <option value="latest">{t('pages.news.list.sortLatest')}</option>
          <option value="views">{t('pages.news.list.sortViews')}</option>
        </select>
      </div>
    </div>
  );
}
