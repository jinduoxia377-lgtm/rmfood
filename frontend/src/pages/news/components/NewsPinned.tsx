/**
 * NewsPinned — 置顶区（04-design §4.5：1 大卡 + ≤2 小卡）
 *
 * 后端契约：`pinned` 只在第 1 页且无 category/tag/q 时返回（≤3），不计入 total。
 * 因此本组件只在列表页首页无筛选时渲染（由 NewsListPage 判断）。
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { NewsListItem } from '@/api/news';
import { localePath } from '@/i18n/localePath';
import { NewsCover } from './NewsCover';
import { formatNewsDate, newsCategoryLabel, newsDateAttribute, type NewsTranslateFn } from '../newsI18n';

export function NewsPinned({ items, locale }: { items: NewsListItem[]; locale: string }) {
  const { t, i18n } = useTranslation();
  const translate = t as unknown as NewsTranslateFn;
  if (items.length === 0) return null;

  const [lead, ...rest] = items;

  return (
    <section className="news-page__section" aria-labelledby="news-pinned-title">
      <h2 id="news-pinned-title" className="news-section-title">
        {t('pages.news.list.pinnedTitle')}
      </h2>
      {/* 只有 1 条置顶时没有小卡列：加 --single 让大卡整幅横排，
          否则 7fr/5fr 会在右侧留出半屏空白（实测 1440 下 450px 空栏）。 */}
      <div className={`news-pinned${rest.length === 0 ? ' news-pinned--single' : ''}`}>
        <Link className="news-pinned__lead" to={localePath(`/news/${lead.slug}`, i18n.language)}>
          <NewsCover
            src={lead.coverImage}
            alt={lead.coverImageAlt ?? ''}
            className="news-pinned__cover"
            loading="eager"
          />
          <div className="news-pinned__lead-body">
            {/* 不再在卡内重复「置顶」字样：正上方区块标题已经是「置顶」，
                卡内再标一次等于同一信息连读两遍。 */}
            <h3 className="news-pinned__title">{lead.title}</h3>
            <div className="news-card__meta">
              {newsCategoryLabel(translate, lead.category)}
              <span className="news-meta__dot" aria-hidden="true" />
              <time dateTime={newsDateAttribute(lead.publishedAt)}>
                {formatNewsDate(lead.publishedAt, locale)}
              </time>
            </div>
          </div>
        </Link>

        {rest.length > 0 && (
          <ul className="news-pinned__list">
            {rest.map((item) => (
              <li key={item.id}>
                <Link
                  className="news-pinned__item"
                  to={localePath(`/news/${item.slug}`, i18n.language)}
                >
                  <div className="news-card__meta">
                    {newsCategoryLabel(translate, item.category)}
                    <span className="news-meta__dot" aria-hidden="true" />
                    <time dateTime={newsDateAttribute(item.publishedAt)}>
                      {formatNewsDate(item.publishedAt, locale)}
                    </time>
                  </div>
                  <h3 className="news-pinned__item-title">{item.title}</h3>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
