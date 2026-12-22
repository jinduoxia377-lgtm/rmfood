/**
 * NewsListContent — 列表主体（列表页 / 分类页 / 标签页共用）
 *
 * 三个入口只有「数据来源」不同，版式与交互完全一致，所以收成一个组件：
 *   mode='all'      → `/news`，显示分类 tabs + 置顶区
 *   mode='category' → `/news/category/:slug`，tabs 高亮对应分类，无置顶区
 *   mode='tag'      → `/news/t/:tag`，显示标签面包屑，无分类 tabs、无置顶区
 *
 * 分类 / 标签先校验存在性再取列表：
 *   - 分类：P3 的 categories 里查不到 → 直接 404 态，不发列表请求
 *   - 标签：P4 的 tags 里查不到 → 同上
 * 这样非法 URL 不会先闪一次空列表再变 404（02-frontend §5.5）。
 */
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { AlertCircle, Inbox, SearchX } from 'lucide-react';
import { useNewsCategories, useNewsList, useNewsTags } from '@/api/news';
import type { NewsCategory, NewsListItem, NewsTag } from '@/api/news';
import { localePath } from '@/i18n/localePath';
import { useNewsListParams } from './hooks/useNewsListParams';
import { useNewsLocale, newsCategoryLabel, type NewsTranslateFn } from './newsI18n';
import { NewsBreadcrumb } from './components/NewsBreadcrumb';
import { NewsCard } from './components/NewsCard';
import { NewsPageHeader } from './components/NewsPageHeader';
import { NewsPagination } from './components/NewsPagination';
import { NewsPinned } from './components/NewsPinned';
import { NewsSidebar } from './components/NewsSidebar';
import { NewsSkeleton } from './components/NewsSkeleton';
import { NewsState } from './components/NewsState';
import { NewsTabs } from './components/NewsTabs';
import { NewsToolbar } from './components/NewsToolbar';
import NewsSEO from './NewsSEO';

export type NewsListMode = 'all' | 'category' | 'tag';

export function NewsListContent({
  mode,
  slug,
}: {
  mode: NewsListMode;
  /** category mode 的分类 code / tag mode 的标签 slug */
  slug?: string;
}) {
  const { t, i18n } = useTranslation();
  const translate = t as unknown as NewsTranslateFn;
  const locale = useNewsLocale();
  const { params, hasFilter, setParams, clearFilters } = useNewsListParams();

  // 分类 tabs 在三个模式都需要（tag 页用来回跳分类）
  const categoriesQuery = useNewsCategories(locale);
  const categories: NewsCategory[] = categoriesQuery.data ?? [];

  const tagsQuery = useNewsTags(locale, 30);
  const tags: NewsTag[] = tagsQuery.data ?? [];

  // ── 存在性校验 ────────────────────────────────────────────
  const categoryMissing =
    mode === 'category' &&
    categoriesQuery.isSuccess &&
    !categories.some((category) => category.code === slug);

  const tagMissing =
    mode === 'tag' && tagsQuery.isSuccess && !tags.some((tag) => tag.slug === slug);

  const listQuery = useNewsList(
    {
      locale: i18n.language,
      page: params.page,
      q: params.q || undefined,
      sort: params.sort,
      category: mode === 'category' ? slug : undefined,
      tag: mode === 'tag' ? slug : undefined,
    },
    // 分类 / 标签确认不存在时关掉列表请求：不发一次注定 404 的请求
    { enabled: !categoryMissing && !tagMissing },
  );

  const activeCategory = mode === 'category' ? categories.find((c) => c.code === slug) : undefined;
  const activeTag = mode === 'tag' ? tags.find((tag) => tag.slug === slug) : undefined;

  const pageTitle =
    mode === 'category'
      ? newsCategoryLabel(translate, activeCategory ?? (slug ? { code: slug, name: null } : null)) ||
        t('pages.news.list.title')
      : mode === 'tag'
        ? (activeTag?.name ?? slug ?? '')
        : t('pages.news.list.title');

  const pageLead =
    mode === 'category'
      ? t('pages.news.list.categoryLead', { category: pageTitle })
      : mode === 'tag'
        ? t('pages.news.list.tagLead', { tag: activeTag?.name ?? slug ?? '' })
        : t('pages.news.list.lead');

  const eyebrow =
    mode === 'all' ? t('pages.news.list.eyebrow') : t('pages.news.list.eyebrow');

  const listPath =
    mode === 'category' && slug
      ? `/news/category/${slug}`
      : mode === 'tag' && slug
        ? `/news/t/${slug}`
        : '/news';

  const breadcrumbs =
    mode === 'tag'
      ? [
          { label: t('pages.news.detail.breadcrumbHome'), to: '/' },
          { label: t('pages.news.detail.breadcrumbNews'), to: '/news' },
          { label: pageTitle },
        ]
      : mode === 'category'
        ? [
            { label: t('pages.news.detail.breadcrumbHome'), to: '/' },
            { label: t('pages.news.detail.breadcrumbNews'), to: '/news' },
            { label: pageTitle },
          ]
        : [];

  const isMissing = categoryMissing || tagMissing;
  const error = listQuery.error;

  const total = listQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / (listQuery.data?.pageSize ?? 12)));
  const items: NewsListItem[] = listQuery.data?.items ?? [];
  const pinned = listQuery.data?.pinned ?? [];
  const showPinned =
    mode === 'all' && params.page === 1 && !hasFilter && pinned.length > 0;

  const retryLabel = t('pages.news.list.retry');

  /** tag 页不显示分类侧栏（标签本身就是它的导航），其余两种模式在 ≥1024 用侧栏 */
  const showSidebar = mode !== 'tag';

  return (
    <>
      <NewsSEO
        kind="list"
        path={listPath}
        title={mode === 'all' ? t('pages.news.list.title') : pageTitle}
        description={pageLead}
        items={items.map((item) => ({ name: item.title, path: `/news/${item.slug}` }))}
        noindex={Boolean(params.q)}
      />

      {breadcrumbs.length > 0 && <NewsBreadcrumb items={breadcrumbs} />}

      <NewsPageHeader eyebrow={eyebrow} title={pageTitle} lead={pageLead} />

      {/* ≥1024：分类侧栏 + 主列；<1024：仍是「横向 tabs + 单列」（见 news.css 的
          @media 段，两边互斥显示，不会让同一组分类在一屏出现两次）。 */}
      <div className={showSidebar ? 'news-layout' : undefined}>
        {showSidebar && (
          <NewsSidebar
            categories={categories}
            tags={tags}
            activeCode={mode === 'category' ? slug : undefined}
          />
        )}

        <div className="news-layout__main">
          <NewsTabs categories={categories} activeCode={mode === 'category' ? slug : undefined} />

      <NewsToolbar
        q={params.q}
        sort={params.sort}
        onQueryChange={(value) => setParams({ q: value, page: 1 })}
        onSortChange={(value) => setParams({ sort: value, page: 1 })}
      />

      <p className="news-result-count" aria-live="polite">
        {listQuery.isLoading
          ? t('pages.news.list.loading')
          : !isMissing && !error
            ? t('pages.news.list.resultCount', { total: total + (showPinned ? pinned.length : 0) })
            : ''}
      </p>

      {/* 404：分类 / 标签不存在 */}
      {isMissing && (
        <NewsState
          kind="notFound"
          icon={<SearchX size={28} />}
          title={mode === 'tag' ? t('pages.news.tag.notFoundTitle') : t('pages.news.category.notFoundTitle')}
          description={
            mode === 'tag' ? t('pages.news.tag.notFoundDesc') : t('pages.news.category.notFoundDesc')
          }
          action={
            <Link className="news-empty__link" to={localePath('/news', i18n.language)}>
              {t('pages.news.detail.backToList')}
            </Link>
          }
        />
      )}

      {/* 分类 / 标签接口本身失败 */}
      {!isMissing && categoriesQuery.isError && mode === 'category' && (
        <NewsState
          kind="error"
          icon={<AlertCircle size={28} />}
          title={t('pages.news.category.errorTitle')}
          description={t('pages.news.category.errorDesc')}
          action={
            <button type="button" className="news-action-btn" onClick={() => void categoriesQuery.refetch()}>
              {t('pages.news.category.retry')}
            </button>
          }
        />
      )}

      {!isMissing && tagsQuery.isError && mode === 'tag' && (
        <NewsState
          kind="error"
          icon={<AlertCircle size={28} />}
          title={t('pages.news.tag.errorTitle')}
          description={t('pages.news.tag.errorDesc')}
          action={
            <button type="button" className="news-action-btn" onClick={() => void tagsQuery.refetch()}>
              {t('pages.news.tag.retry')}
            </button>
          }
        />
      )}

      {/* 列表本体 */}
      {!isMissing && !(categoriesQuery.isError && mode === 'category') && !(tagsQuery.isError && mode === 'tag') && (
        <>
          {listQuery.isLoading && (
            <div aria-busy="true">
              <NewsSkeleton count={6} />
            </div>
          )}

          {!listQuery.isLoading && error && (
            <NewsState
              kind="error"
              icon={<AlertCircle size={28} />}
              title={t('pages.news.list.errorTitle')}
              description={t('pages.news.list.errorDesc')}
              action={
                <button type="button" className="news-action-btn" onClick={() => void listQuery.refetch()}>
                  {retryLabel}
                </button>
              }
            />
          )}

          {!listQuery.isLoading && !error && !isMissing && (
            <>
              {showPinned && <NewsPinned items={pinned} locale={locale} />}

              {items.length === 0 ? (
                <NewsState
                  kind={hasFilter ? 'filtered' : 'empty'}
                  icon={hasFilter ? <SearchX size={28} /> : <Inbox size={28} />}
                  title={
                    hasFilter
                      ? t('pages.news.list.emptyFilteredTitle')
                      : t('pages.news.list.emptyTitle')
                  }
                  description={
                    hasFilter
                      ? t('pages.news.list.emptyFilteredDesc')
                      : t('pages.news.list.emptyDesc')
                  }
                  action={
                    hasFilter ? (
                      <button type="button" className="news-action-btn" onClick={clearFilters}>
                        {t('pages.news.list.clearFilter')}
                      </button>
                    ) : undefined
                  }
                />
              ) : (
                <ul className="news-grid">
                  {items.map((item) => (
                    <li key={item.id}>
                      <NewsCard item={item} locale={locale} />
                    </li>
                  ))}
                </ul>
              )}

              <NewsPagination
                page={params.page}
                totalPages={totalPages}
                onChange={(page) => setParams({ page })}
              />
            </>
          )}
        </>
      )}
        </div>
      </div>
    </>
  );
}
