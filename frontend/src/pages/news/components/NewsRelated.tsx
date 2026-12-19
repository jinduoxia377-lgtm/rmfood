/**
 * NewsRelated — 相关阅读（04-design §5.8）
 *
 * 后端 P2 返回 `related[]`（3–4 条，同分类/标签优先）。空数组时整块不渲染，
 * 不显示「暂无相关阅读」——没有内容时保留空白比声明空白更像出版物。
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { NewsListItem } from '@/api/news';
import { localePath } from '@/i18n/localePath';
import { formatNewsDate } from '../newsI18n';

export function NewsRelated({ items, locale }: { items: NewsListItem[]; locale: string }) {
  const { t, i18n } = useTranslation();
  if (items.length === 0) return null;

  return (
    <aside className="news-related-wrap" aria-labelledby="news-related-title">
      <h2 id="news-related-title" className="news-section-title">
        {t('pages.news.detail.relatedTitle')}
      </h2>
      <ul className="news-related">
        {items.map((item) => (
          <li className="news-related__item" key={item.id}>
            <Link className="news-related__link" to={localePath(`/news/${item.slug}`, i18n.language)}>
              <span className="news-related__meta">{formatNewsDate(item.publishedAt, locale)}</span>
              <p className="news-related__title">{item.title}</p>
            </Link>
          </li>
        ))}
      </ul>
    </aside>
  );
}
