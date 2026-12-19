/**
 * NewsBreadcrumb — 新闻页面包屑
 *
 * 语义：`<nav aria-label>` + `<ol>`；最后一项 `aria-current="page"`。
 * 链接统一走 `localePath`，保证 /en /de 下不丢语言前缀（localePath 白名单已含 /news）。
 *
 * ⚠️ 地标名不要与新闻分类 nav（`pages.news.nav.ariaNav`）相同：
 * 两个同名 landmark 会让读屏无法区分（首页曾因同一问题被实测记录）。
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { localePath } from '@/i18n/localePath';

export interface NewsBreadcrumbItem {
  label: string;
  /** 省略 = 当前页（最后一项） */
  to?: string;
}

export function NewsBreadcrumb({ items }: { items: NewsBreadcrumbItem[] }) {
  const { t, i18n } = useTranslation();
  if (items.length === 0) return null;

  return (
    <nav className="news-crumbs" aria-label={t('pages.news.breadcrumb')}>
      <ol className="news-crumbs__list">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <li key={`${item.label}-${index}`}>
              {item.to && !isLast ? (
                <>
                  <Link className="news-crumbs__link" to={localePath(item.to, i18n.language)}>
                    {item.label}
                  </Link>
                  <span className="news-crumbs__sep" aria-hidden="true">
                    /
                  </span>
                </>
              ) : (
                <span className="news-crumbs__current" aria-current={isLast ? 'page' : undefined}>
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
