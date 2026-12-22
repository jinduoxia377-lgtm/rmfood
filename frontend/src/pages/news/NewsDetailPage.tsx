/**
 * NewsDetailPage — `/news/:slug`（含 `/en/news/:slug`、`/de/news/:slug`）
 *
 * 分支（03-backend §3.2 P2）：
 *  - 404 → 「文章不存在」（未发布 / 已删除）
 *  - 410 → 「该内容已下线」（offline，D2 裁决；**与 404 同页不同文案**）
 *  - 5xx / 网络 → 「加载失败」+ 重试
 *  - 成功 → 头图 / 正文（目录 + 相关阅读）/ 标签 / 分享
 *
 * 译文回退：后端无译文时回退中文并置 `contentLocale='zh-CN'`，
 * 此时如果当前请求语言不是 zh 且没有对应译文，显示「暂无本语言版本」提示（不重定向，
 * 避免用户从 /en 链接被弹走）。
 */
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertCircle, ArrowLeft, SearchX, Unplug } from 'lucide-react';
import { NewsApiError, isValidNewsSlug, useNewsDetail } from '@/api/news';
import { localePath } from '@/i18n/localePath';
import { normalizeLocale } from '@/i18n/localePrefixes';
import {
  useNewsLocale,
  newsCategoryLabel,
  formatNewsDate,
  newsReadingTime,
  type NewsTranslateFn,
} from './newsI18n';
import { useNewsView } from './hooks/useNewsView';
import { NewsBreadcrumb } from './components/NewsBreadcrumb';
import { NewsCover } from './components/NewsCover';
import { NewsArticleBody } from './components/NewsArticleBody';
import { NewsFaq, NewsGeoSummary, NewsSources } from './components/NewsGeoBlocks';
import { NewsRelated } from './components/NewsRelated';
import { NewsShareBar } from './components/NewsShareBar';
import { NewsState } from './components/NewsState';
import NewsSEO from './NewsSEO';

export default function NewsDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { t, i18n } = useTranslation();
  const translate = t as unknown as NewsTranslateFn;
  const locale = useNewsLocale();
  const requestedLang = normalizeLocale(i18n.language);
  const validSlug = isValidNewsSlug(slug);

  const detailQuery = useNewsDetail(validSlug ? slug : undefined, i18n.language);
  const article = detailQuery.data;
  useNewsView(article?.slug, Boolean(article));

  const error = detailQuery.error;
  const isGone = error instanceof NewsApiError && error.status === 410;
  const isNotFound =
    (!validSlug && !detailQuery.isLoading) ||
    (error instanceof NewsApiError && error.status === 404);

  const backToList = localePath('/news', i18n.language);

  // ── 410：已下线（与 404 分开，是 D2 明确要求的语义）──────────
  if (isGone) {
    return (
      <>
        <NewsSEO kind="error" path={`/news/${slug ?? ''}`} title={t('pages.news.detail.goneTitle')} />
        <NewsState
          kind="gone"
          icon={<Unplug size={28} />}
          title={t('pages.news.detail.goneTitle')}
          description={t('pages.news.detail.goneDesc')}
          action={
            <Link className="news-empty__link" to={backToList}>
              {t('pages.news.detail.backToList')}
            </Link>
          }
        />
      </>
    );
  }

  // ── 404：不存在 ─────────────────────────────────────────────
  if (isNotFound) {
    return (
      <>
        <NewsSEO kind="error" path={`/news/${slug ?? ''}`} title={t('pages.news.detail.notFoundTitle')} />
        <NewsState
          kind="notFound"
          icon={<SearchX size={28} />}
          title={t('pages.news.detail.notFoundTitle')}
          description={t('pages.news.detail.notFoundDesc')}
          action={
            <Link className="news-empty__link" to={backToList}>
              {t('pages.news.detail.backToList')}
            </Link>
          }
        />
      </>
    );
  }

  // ── 其他错误 ────────────────────────────────────────────────
  if (error) {
    return (
      <>
        <NewsSEO kind="error" path={`/news/${slug ?? ''}`} title={t('pages.news.detail.errorTitle')} />
        <NewsState
          kind="error"
          icon={<AlertCircle size={28} />}
          title={t('pages.news.detail.errorTitle')}
          description={t('pages.news.detail.errorDesc')}
          action={
            <button type="button" className="news-action-btn" onClick={() => void detailQuery.refetch()}>
              {t('pages.news.detail.retry')}
            </button>
          }
        />
      </>
    );
  }

  // ── 加载中 ──────────────────────────────────────────────────
  if (detailQuery.isLoading || !article) {
    return (
      <div aria-busy="true">
        <div className="news-skeleton news-skeleton--article" aria-hidden="true">
          <div className="news-skeleton__line news-skeleton__line--title news-skeleton__line--w70 skeleton" />
          <div className="news-skeleton__line news-skeleton__line--w100 skeleton" />
          <div className="news-skeleton__line news-skeleton__line--w100 skeleton" />
          <div className="news-skeleton__line news-skeleton__line--w70 skeleton" />
        </div>
        <p className="news-result-count" role="status">
          {t('pages.news.detail.loading')}
        </p>
      </div>
    );
  }

  const categoryLabel = newsCategoryLabel(translate, article.category);
  const published = formatNewsDate(article.publishedAt, locale);
  const updated = formatNewsDate(article.updatedAt, locale);
  const contentLocale = normalizeLocale(article.contentLocale);
  const contentLanguage = article.contentLocale?.trim() || undefined;
  const hasCurrentTranslation = article.availableLocales.includes(requestedLang);
  const showNoTranslation = contentLocale !== requestedLang && !hasCurrentTranslation;

  const breadcrumbItems = [
    { label: t('pages.news.detail.breadcrumbHome'), to: '/' },
    { label: t('pages.news.detail.breadcrumbNews'), to: '/news' },
    ...(article.category
      ? [{ label: categoryLabel, to: `/news/category/${article.category.code}` }]
      : []),
    { label: article.title },
  ];

  // 分享 URL：用当前 pathname（含语言前缀），不带 query
  const shareUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '';

  return (
    <>
      <NewsSEO
        kind="article"
        path={`/news/${article.slug}`}
        title={article.title}
        description={article.summary}
        article={article}
        breadcrumbs={breadcrumbItems.map((item) => ({ name: item.label, path: item.to ?? '' }))}
      />

      <NewsBreadcrumb items={breadcrumbItems} />

      <article
        className="news-detail"
        aria-labelledby="news-title"
        lang={contentLanguage}
      >
        <header className="news-detail__head">
          {categoryLabel && <p className="news-eyebrow">{categoryLabel}</p>}
          <h1 id="news-title" className="news-title">
            {article.title}
          </h1>
          {article.summary && <p className="news-detail__lead">{article.summary}</p>}

          <div className="news-byline">
            {article.author && (
              <>
                <span className="news-byline__avatar" aria-hidden="true">
                  {article.author.avatar ? (
                    <img src={article.author.avatar} alt="" loading="lazy" />
                  ) : (
                    article.author.name.slice(0, 1)
                  )}
                </span>
                <span className="news-byline__name">{article.author.name}</span>
                <span className="news-meta__dot" aria-hidden="true" />
              </>
            )}
            {published && (
              <>
                <span>{t('pages.news.detail.publishedAt', { date: published })}</span>
                <span className="news-meta__dot" aria-hidden="true" />
              </>
            )}
            <span>{newsReadingTime(translate, article.readingMinutes)}</span>
            {updated && published !== updated && (
              <>
                <span className="news-meta__dot" aria-hidden="true" />
                <span>{t('pages.news.detail.updatedAt', { date: updated })}</span>
              </>
            )}
          </div>

          {article.archived && <p className="news-notice">{t('pages.news.detail.archivedNotice')}</p>}

          {/* 机器翻译披露：读者有权知道译文是机器生成、由人校订 */}
          {article.machineTranslated && (
            <p className="news-notice news-notice--mt">
              {t('pages.news.detail.machineTranslated')}
            </p>
          )}
          {showNoTranslation && <p className="news-notice">{t('pages.news.detail.noTranslation')}</p>}
        </header>

        {article.coverImage && (
          <figure className="news-cover-figure">
            {/* alt 用文章标题而不是「文章封面」：封面与标题同指一篇内容，
                通用文案对读屏用户等于零信息（04-design §5.4）。 */}
            <NewsCover
              src={article.coverImage}
              alt={article.coverImageAlt || article.title || t('pages.news.detail.coverAlt')}
              className="news-cover"
              loading="eager"
            />
          </figure>
        )}

        <NewsGeoSummary geo={article.geo} />

        {/* key 必须绑 slug：目标文章命中 React Query 缓存时详情不走 loading 分支，
            组件不会重挂，useNewsToc 的 effect（依赖 [containerRef, enabled]）就不会重跑，
            目录会残留上一篇的标题、锚点全点不动。
            复现：A→B→A（详情页内点「相关文章」跳转），第二次 A 命中缓存。 */}
        <NewsArticleBody
          key={article.slug}
          body={article.body}
          related={
            article.related.length > 0 ? (
              <NewsRelated items={article.related} locale={locale} />
            ) : undefined
          }
        />

        <NewsFaq faq={article.geo?.faq} />
        <NewsSources citations={article.geo?.citations} />

        <footer className="news-detail__footer">
          {article.tags.length > 0 && (
            <section aria-labelledby="news-tags-title">
              <h2 id="news-tags-title" className="news-section-title">
                {t('pages.news.detail.tagsTitle')}
              </h2>
              <ul className="news-tags">
                {article.tags.map((tag) => (
                  <li key={tag}>
                    <Link className="news-tag" to={localePath(`/news/t/${tag}`, i18n.language)}>
                      {tag}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <NewsShareBar title={article.title} url={shareUrl} />
        </footer>

        <p className="news-detail__back-bottom">
          <Link className="news-detail__back" to={backToList}>
            <ArrowLeft size={16} aria-hidden="true" />
            {t('pages.news.detail.backToList')}
          </Link>
        </p>
      </article>
    </>
  );
}
