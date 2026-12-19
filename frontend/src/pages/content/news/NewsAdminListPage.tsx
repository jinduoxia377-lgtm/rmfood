/**
 * 新闻管理列表（/content/news）
 *
 * 依据 02-frontend.md §6 / 04-design.md §6：状态筛选 + 搜索 + 行内动作（按角色）。
 * 数据契约见 `api/newsAdmin.ts`（管理端 snake_case）。
 */
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  FilePlus2,
  Pin,
  RotateCcw,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import {
  STATUS_LABELS,
  archiveNews,
  deleteNews,
  listCategories,
  listNews,
  publishNews,
  restoreNews,
  submitNews,
  unpublishNews,
  type AdminNewsItem,
  type NewsStatus,
} from '@/api/newsAdmin';
import { useAuthStore } from '@/stores/auth';

const STATUS_FILTERS: { value: '' | NewsStatus; labelKey: string }[] = [
  { value: '', labelKey: 'pages.newsAdmin.filters.all' },
  { value: 'draft', labelKey: 'pages.newsAdmin.status.draft' },
  { value: 'pending_review', labelKey: 'pages.newsAdmin.status.pending_review' },
  { value: 'scheduled', labelKey: 'pages.newsAdmin.status.scheduled' },
  { value: 'published', labelKey: 'pages.newsAdmin.status.published' },
  { value: 'offline', labelKey: 'pages.newsAdmin.status.offline' },
  { value: 'archived', labelKey: 'pages.newsAdmin.status.archived' },
];

function formatDate(value: string | null, locale: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date);
}

export default function NewsAdminListPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user) as { role?: string } | null;
  const role = String(user?.role ?? '').toLowerCase();
  const canReview = role === 'reviewer' || role === 'admin';
  const canPublish = role === 'reviewer' || role === 'admin';
  const isAdmin = role === 'admin';

  const [status, setStatus] = useState<'' | NewsStatus>('');
  const [keyword, setKeyword] = useState('');
  const [submittedKeyword, setSubmittedKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<'updated_at_desc' | 'created_at_desc'>('updated_at_desc');

  const listQuery = useQuery({
    queryKey: ['admin-news', { status, q: submittedKeyword, page, sort }],
    queryFn: () =>
      listNews({
        page,
        page_size: 20,
        status: status || undefined,
        q: submittedKeyword || undefined,
        sort,
      }),
    staleTime: 10_000,
  });

  const categoriesQuery = useQuery({
    queryKey: ['admin-news-categories'],
    queryFn: listCategories,
    staleTime: 60_000,
  });
  const categoryName = useMemo(() => {
    const map = new Map<number, string>();
    categoriesQuery.data?.forEach((item) => map.set(item.id, item.name));
    return map;
  }, [categoriesQuery.data]);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin-news'] });
    void queryClient.invalidateQueries({ queryKey: ['news'] });
  };

  const actionMutation = useMutation({
    mutationFn: async ({ kind, item }: { kind: string; item: AdminNewsItem }) => {
      switch (kind) {
        case 'submit':
          return submitNews(item.id);
        case 'publish':
          return publishNews(item.id);
        case 'unpublish':
          return unpublishNews(item.id, t('pages.newsAdmin.actions.unpublishReason'));
        case 'archive':
          return archiveNews(item.id);
        case 'restore':
          return restoreNews(item.id);
        case 'delete':
          return deleteNews(item.id);
        default:
          throw new Error(`unknown action: ${kind}`);
      }
    },
    onSuccess: refresh,
  });

  const items = listQuery.data?.items ?? [];
  const totalPages = listQuery.data?.total_pages ?? 1;

  const renderActions = (item: AdminNewsItem) => {
    const busy = actionMutation.isPending;
    return (
      <div className="news-admin-row-actions">
        <Link to={`/content/news/${item.id}/edit`} className="news-admin-btn news-admin-btn--ghost">
          {t('pages.newsAdmin.actions.edit')}
        </Link>
        {item.status === 'draft' && (
          <button
            type="button"
            className="news-admin-btn news-admin-btn--ghost"
            disabled={busy}
            onClick={() => actionMutation.mutate({ kind: 'submit', item })}
          >
            <Send size={14} aria-hidden="true" />
            {t('pages.newsAdmin.actions.submit')}
          </button>
        )}
        {canReview && item.status === 'pending_review' && (
          <Link
            to={`/content/news/${item.id}/edit?review=1`}
            className="news-admin-btn news-admin-btn--primary"
          >
            {t('pages.newsAdmin.actions.review')}
          </Link>
        )}
        {canPublish && (item.status === 'pending_review' || item.status === 'draft') && (
          <button
            type="button"
            className="news-admin-btn news-admin-btn--ghost"
            disabled={busy}
            onClick={() => actionMutation.mutate({ kind: 'publish', item })}
          >
            {t('pages.newsAdmin.actions.publish')}
          </button>
        )}
        {canPublish && item.status === 'published' && (
          <button
            type="button"
            className="news-admin-btn news-admin-btn--ghost"
            disabled={busy}
            onClick={() => actionMutation.mutate({ kind: 'unpublish', item })}
          >
            {t('pages.newsAdmin.actions.unpublish')}
          </button>
        )}
        {canPublish && item.status !== 'archived' && (
          <button
            type="button"
            className="news-admin-btn news-admin-btn--ghost"
            disabled={busy}
            onClick={() => actionMutation.mutate({ kind: 'archive', item })}
          >
            <Archive size={14} aria-hidden="true" />
            {t('pages.newsAdmin.actions.archive')}
          </button>
        )}
        {canPublish && item.status === 'archived' && (
          <button
            type="button"
            className="news-admin-btn news-admin-btn--ghost"
            disabled={busy}
            onClick={() => actionMutation.mutate({ kind: 'restore', item })}
          >
            <RotateCcw size={14} aria-hidden="true" />
            {t('pages.newsAdmin.actions.restore')}
          </button>
        )}
        {isAdmin && item.status !== 'published' && (
          <button
            type="button"
            className="news-admin-btn news-admin-btn--danger"
            disabled={busy}
            onClick={() => {
              if (window.confirm(t('pages.newsAdmin.actions.deleteConfirm'))) {
                actionMutation.mutate({ kind: 'delete', item });
              }
            }}
          >
            <Trash2 size={14} aria-hidden="true" />
            {t('pages.newsAdmin.actions.delete')}
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="news-admin">
      <header className="news-admin-header">
        <div>
          <p className="news-admin-eyebrow">{t('pages.newsAdmin.eyebrow')}</p>
          <h1>{t('pages.newsAdmin.title')}</h1>
          <p className="news-admin-lede">{t('pages.newsAdmin.lede')}</p>
        </div>
        <Link to="/content/news/new" className="news-admin-btn news-admin-btn--primary">
          <FilePlus2 size={16} aria-hidden="true" />
          {t('pages.newsAdmin.newArticle')}
        </Link>
      </header>

      <div className="news-admin-filters">
        <div className="news-admin-status-tabs" role="tablist" aria-label={t('pages.newsAdmin.filters.status')}>
          {STATUS_FILTERS.map((filter) => (
            <button
              key={filter.value || 'all'}
              type="button"
              role="tab"
              aria-selected={status === filter.value}
              className={`news-admin-status-tab${status === filter.value ? ' is-active' : ''}`}
              onClick={() => {
                setStatus(filter.value);
                setPage(1);
              }}
            >
              {t(filter.labelKey)}
            </button>
          ))}
        </div>
        <form
          className="news-admin-search"
          onSubmit={(event) => {
            event.preventDefault();
            setSubmittedKeyword(keyword.trim());
            setPage(1);
          }}
          role="search"
        >
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder={t('pages.newsAdmin.filters.searchPlaceholder')}
            aria-label={t('pages.newsAdmin.filters.search')}
          />
        </form>
        <button
          type="button"
          className="news-admin-btn news-admin-btn--ghost"
          onClick={() => setSort((prev) => (prev === 'updated_at_desc' ? 'created_at_desc' : 'updated_at_desc'))}
        >
          <ArrowUpDown size={14} aria-hidden="true" />
          {sort === 'updated_at_desc'
            ? t('pages.newsAdmin.filters.sortUpdated')
            : t('pages.newsAdmin.filters.sortCreated')}
        </button>
      </div>

      <p className="news-admin-count" aria-live="polite">
        {listQuery.isLoading
          ? t('pages.newsAdmin.loading')
          : t('pages.newsAdmin.count', { total: listQuery.data?.total ?? 0 })}
      </p>

      {listQuery.isError && (
        <p className="news-admin-error" role="alert">
          {t('pages.newsAdmin.loadError')}
        </p>
      )}

      {!listQuery.isLoading && !listQuery.isError && items.length === 0 && (
        <div className="news-admin-empty">
          <p>{t('pages.newsAdmin.empty')}</p>
          <Link to="/content/news/new" className="news-admin-btn news-admin-btn--primary">
            {t('pages.newsAdmin.newArticle')}
          </Link>
        </div>
      )}

      {items.length > 0 && (
        <div className="news-admin-table-wrap">
          <table className="news-admin-table">
            <thead>
              <tr>
                <th scope="col">{t('pages.newsAdmin.columns.title')}</th>
                <th scope="col">{t('pages.newsAdmin.columns.category')}</th>
                <th scope="col">{t('pages.newsAdmin.columns.status')}</th>
                <th scope="col">{t('pages.newsAdmin.columns.updated')}</th>
                <th scope="col">{t('pages.newsAdmin.columns.views')}</th>
                <th scope="col" className="news-admin-col-actions">
                  {t('pages.newsAdmin.columns.actions')}
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <Link to={`/content/news/${item.id}/edit`} className="news-admin-title">
                      {item.is_pinned && <Pin size={13} aria-label={t('pages.newsAdmin.pinned')} />}
                      {item.title}
                    </Link>
                    <span className="news-admin-slug">/news/{item.slug}</span>
                  </td>
                  <td>{item.category?.name ?? categoryName.get(item.category_id ?? -1) ?? '—'}</td>
                  <td>
                    <span className={`news-admin-badge is-${item.status}`}>
                      {t(`pages.newsAdmin.status.${item.status}`, {
                        defaultValue: STATUS_LABELS[item.status],
                      })}
                    </span>
                  </td>
                  <td>{formatDate(item.updated_at, i18n.language)}</td>
                  <td>
                    <span className="news-admin-views">
                      <Eye size={13} aria-hidden="true" />
                      {item.view_count}
                    </span>
                  </td>
                  <td>{renderActions(item)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <nav className="news-admin-pagination" aria-label={t('pages.newsAdmin.pagination')}>
          <button
            type="button"
            className="news-admin-btn news-admin-btn--ghost"
            disabled={page <= 1}
            onClick={() => setPage((prev) => Math.max(1, prev - 1))}
          >
            <ChevronLeft size={14} aria-hidden="true" />
            {t('pages.newsAdmin.prev')}
          </button>
          <span>
            {t('pages.newsAdmin.pageOf', { page, totalPages })}
          </span>
          <button
            type="button"
            className="news-admin-btn news-admin-btn--ghost"
            disabled={page >= totalPages}
            onClick={() => setPage((prev) => prev + 1)}
          >
            {t('pages.newsAdmin.next')}
            <ChevronRight size={14} aria-hidden="true" />
          </button>
        </nav>
      )}
    </div>
  );
}
