/**
 * NewsPagination — 分页（04-design §4.7 / D5）
 *
 * 不复用 `components/ui/Common.tsx` 的 Pagination：
 * 那个组件按钮 32px、文案硬编码中文（「共 N 条」「分页」），既低于 44px 触控下限，
 * 也无法接三语。这里自绘，尺寸与文案全部走令牌 + t()。
 *
 * 移动端只保留上一页/下一页 + 「第 x / y 页」，数字页码在 ≤639 隐藏。
 */
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const ELLIPSIS = -1;

/** 页码序列：始终含首尾与当前页 ±1，其余折叠为省略号 */
export function buildPageItems(page: number, totalPages: number): number[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }
  const pages = new Set<number>([1, totalPages, page - 1, page, page + 1]);
  if (page <= 3) [2, 3, 4].forEach((n) => pages.add(n));
  if (page >= totalPages - 2) {
    [totalPages - 3, totalPages - 2, totalPages - 1].forEach((n) => pages.add(n));
  }

  const sorted = [...pages].filter((n) => n >= 1 && n <= totalPages).sort((a, b) => a - b);
  const result: number[] = [];
  sorted.forEach((n, index) => {
    if (index > 0 && n - sorted[index - 1] > 1) result.push(ELLIPSIS);
    result.push(n);
  });
  return result;
}

export function NewsPagination({
  page,
  totalPages,
  onChange,
}: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}) {
  const { t } = useTranslation();
  if (totalPages <= 1) return null;

  const items = buildPageItems(page, totalPages);

  return (
    <nav className="news-pagination" aria-label={t('pages.news.list.paginationLabel')}>
      <div className="news-pagination__pages">
        <button
          type="button"
          className="news-pagination__btn"
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
        >
          <ChevronLeft size={16} aria-hidden="true" />
          {t('pages.news.list.prev')}
        </button>

        {items.map((item, index) =>
          item === ELLIPSIS ? (
            <span className="news-pagination__ellipsis" key={`ellipsis-${index}`} aria-hidden="true">
              …
            </span>
          ) : (
            <button
              type="button"
              key={item}
              className="news-pagination__btn news-pagination__btn--num"
              aria-current={item === page ? 'page' : undefined}
              aria-label={t('pages.news.list.pageOf', { page: item, totalPages })}
              onClick={() => onChange(item)}
            >
              {item}
            </button>
          ),
        )}

        <button
          type="button"
          className="news-pagination__btn"
          disabled={page >= totalPages}
          onClick={() => onChange(page + 1)}
        >
          {t('pages.news.list.next')}
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
      <p className="news-pagination__count">
        {t('pages.news.list.pageOf', { page, totalPages })}
      </p>
    </nav>
  );
}
