/**
 * NewsToc — 详情页目录（04-design §5.3）
 *
 * 数据来自 `useNewsToc`（读已渲染 DOM 的 h2/h3 id），因此锚点永远有效。
 * 当前小节用 `aria-current="location"`：这是 `<a href="#id">` 在导航结构里的标准表达。
 * 目录项点击是原生锚点跳转，不做 JS 滚动劫持 —— 保证「复制链接 / 新标签打开」仍然可用。
 */
import { useTranslation } from 'react-i18next';
import type { NewsTocItem } from '../hooks/useNewsToc';

export function NewsToc({ items, activeId }: { items: NewsTocItem[]; activeId: string | null }) {
  const { t } = useTranslation();
  if (items.length < 2) return null;

  return (
    <nav className="news-toc" aria-label={t('pages.news.detail.tocLabel')}>
      <p className="news-toc__title">{t('pages.news.detail.tocTitle')}</p>
      <ol className="news-toc__list">
        {items.map((item) => (
          <li className="news-toc__item" key={item.id}>
            <a
              className={`news-toc__link${item.level === 3 ? ' news-toc__link--h3' : ''}`}
              href={item.href}
              aria-current={activeId === item.id ? 'location' : undefined}
            >
              {item.text}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
