/**
 * NewsCard — 列表卡片（04-design §4.4）
 *
 * 零投影，1px `--hairline` 界格代替浮起；悬停只改颜色与边框，不位移。
 * 只让标题是链接：整卡再包一层 <a> 会产生「同卡两条链接」，键盘要按两次。
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { NewsListItem } from '@/api/news';
import { localePath } from '@/i18n/localePath';
import { NewsCover } from './NewsCover';
import {
  formatNewsDate,
  newsCategoryLabel,
  newsDateAttribute,
  newsReadingTime,
  type NewsTranslateFn,
} from '../newsI18n';

export function NewsCard({ item, locale }: { item: NewsListItem; locale: string }) {
  const { t, i18n } = useTranslation();
  const translate = t as unknown as NewsTranslateFn;
  const categoryLabel = newsCategoryLabel(translate, item.category);
  const href = localePath(`/news/${item.slug}`, i18n.language);
  const published = formatNewsDate(item.publishedAt, locale);

  return (
    <article className="news-card">
      {/* 卡片图与标题相邻：有编辑填的替代文字就用，没有则按装饰图处理（alt=""） */}
      <NewsCover
        src={item.coverImage}
        alt={item.coverImageAlt ?? ''}
        className="news-card__cover"
      />
      <div className="news-card__body">
        {categoryLabel && <span className="news-card__category">{categoryLabel}</span>}
        <h2 className="news-card__title">
          <Link className="news-card__title-link" to={href}>
            {item.title}
          </Link>
        </h2>
        {item.summary && <p className="news-card__excerpt">{item.summary}</p>}
        <div className="news-card__meta">
          {published && (
            <time dateTime={newsDateAttribute(item.publishedAt)}>{published}</time>
          )}
          {published && <span className="news-meta__dot" aria-hidden="true" />}
          <span>{newsReadingTime(translate, item.readingMinutes)}</span>
        </div>
      </div>
    </article>
  );
}
