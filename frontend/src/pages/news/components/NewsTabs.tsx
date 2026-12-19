/**
 * NewsTabs — 分类导航（04-design §4.3 / D6）
 *
 * 分类是**链接**而不是按钮：每个分类都有独立可索引 URL（`/news/category/:slug`）。
 * 当前项 `aria-current="page"`，视觉上是 2px 下划线（不用色块）。
 * 后端分类表未就绪时只显示「全部」，不阻塞列表。
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { NewsCategory } from '@/api/news';
import { localePath } from '@/i18n/localePath';
import { newsCategoryLabel, type NewsTranslateFn } from '../newsI18n';

export function NewsTabs({
  categories,
  activeCode,
}: {
  categories: NewsCategory[];
  /** undefined = 全部分类 */
  activeCode: string | undefined;
}) {
  const { t, i18n } = useTranslation();
  const translate = t as unknown as NewsTranslateFn;

  const items: { code: string | undefined; label: string; to: string }[] = [
    { code: undefined, label: t('pages.news.categories.all'), to: '/news' },
    ...categories.map((category) => ({
      code: category.code,
      label: newsCategoryLabel(translate, category),
      to: `/news/category/${category.code}`,
    })),
  ];

  return (
    <nav className="news-tabs" aria-label={t('pages.news.nav.ariaNav')}>
      {items.map((item) => {
        const active = item.code === activeCode;
        return (
          <Link
            key={item.code ?? 'all'}
            to={localePath(item.to, i18n.language)}
            className={`news-tab${active ? ' news-tab--active' : ''}`}
            aria-current={active ? 'page' : undefined}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
