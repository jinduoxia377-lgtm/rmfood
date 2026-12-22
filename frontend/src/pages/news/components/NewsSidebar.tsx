/**
 * NewsSidebar — 桌面端（≥1024）分类 + 热门标签侧栏（02-frontend §7.2 / v1.1）
 *
 * 为什么需要它：列表页在窄屏用横向 tabs（`.news-tabs`，可横滚）承载分类，
 * 但 ≥1024 时一屏能放下 3 列卡片，横向 tabs 只用了顶部一行、右侧大片空白，
 * 且 5 个分类 + 标签入口在横向上根本挤不进一屏——读者找不到「按标签浏览」。
 *
 * 与 tabs 的关系是**互斥而非叠加**：≥1024 显示侧栏并隐藏 tabs（见 news.css），
 * 否则同一组分类会在同一屏出现两次，读屏用户要听两遍。
 *
 * 无障碍：
 *   - 外层 `<aside>` 带 aria-label（与 `.news-tabs` 的 nav 标签区分，避免同名 landmark）；
 *   - 分类用 `<ul>` + `aria-current="page"` 标记当前分类；
 *   - 标签是纯链接列表，不做假按钮。
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { NewsCategory, NewsTag } from '@/api/news';
import { localePath } from '@/i18n/localePath';
import { newsCategoryLabel, type NewsTranslateFn } from '../newsI18n';

export function NewsSidebar({
  categories,
  tags,
  activeCode,
}: {
  categories: NewsCategory[];
  tags: NewsTag[];
  /** 当前分类 code；undefined = 「全部」 */
  activeCode: string | undefined;
}) {
  const { t, i18n } = useTranslation();
  const translate = t as unknown as NewsTranslateFn;
  const lang = i18n.language;

  const categoryItems: { code: string | undefined; label: string; to: string; count: number }[] = [
    {
      code: undefined,
      label: t('pages.news.categories.all'),
      to: '/news',
      count: categories.reduce((sum, category) => sum + category.count, 0),
    },
    ...categories.map((category) => ({
      code: category.code,
      label: newsCategoryLabel(translate, category),
      to: `/news/category/${category.code}`,
      count: category.count,
    })),
  ];

  // 只展示有文章的标签，按文章数降序取前 12 —— 空标签点进去就是空列表
  const tagItems = [...tags]
    .filter((tag) => tag.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);

  return (
    <aside className="news-side" aria-label={t('pages.news.sidebar.ariaLabel')}>
      <section className="news-side__block">
        <h2 className="news-side__title">{t('pages.news.sidebar.categories')}</h2>
        <ul className="news-side__list">
          {categoryItems.map((item) => {
            const active = item.code === activeCode;
            return (
              <li key={item.code ?? 'all'}>
                <Link
                  to={localePath(item.to, lang)}
                  className={`news-side__link${active ? ' news-side__link--active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                >
                  <span className="news-side__label">{item.label}</span>
                  <span className="news-side__count" aria-hidden="true">
                    {item.count}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      {tagItems.length > 0 && (
        <section className="news-side__block">
          <h2 className="news-side__title">{t('pages.news.sidebar.tags')}</h2>
          <ul className="news-side__tags">
            {tagItems.map((tag) => (
              <li key={tag.slug}>
                <Link
                  to={localePath(`/news/t/${tag.slug}`, lang)}
                  className="news-side__tag"
                  title={t('pages.news.sidebar.count', { count: tag.count })}
                >
                  {tag.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </aside>
  );
}
