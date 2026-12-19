/**
 * NewsArticleBody — 正文 + 目录 + 相关阅读（04-design §5.4）
 *
 * 复用 `MarkdownRenderer`（零依赖，模块加载时已把 chat-md-* 样式注入 head），
 * 只通过两个可选 props 调整：
 *  - `showToc={false}`：关闭它内置的 h2 目录，改用新闻页的 sticky 目录
 *  - `className="news-article__body"`：把正文挂进 `news-*` 作用域做最小排版覆盖
 * 不重写渲染器（02-frontend §6.6）。
 *
 * 布局（04-design §5.1）：
 *   ≥1280 三栏（目录 / 正文 / 相关）· 1024–1279 两栏（目录 / 正文）· <1024 单栏
 * 目录项少于 2 条时**整栏不渲染**，正文退回全宽 —— 一篇文章只有一个小节时，
 * 左侧留一条空栏比没有目录更糟（04-design §5.3）。
 * 相关阅读走 DOM 顺序放在正文之后，保证读屏与 Tab 顺序是「正文 → 相关」。
 */
import { useRef } from 'react';
import type { ReactNode } from 'react';
import MarkdownRenderer from '@/components/ai/features/components/pro/MarkdownRenderer';
import { useNewsToc } from '../hooks/useNewsToc';
import { NewsToc } from './NewsToc';

export function NewsArticleBody({
  body,
  related,
}: {
  body: string;
  /** 侧栏内容（当前是 NewsRelated）；不传时退化为无侧栏 */
  related?: ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { items, activeId } = useNewsToc(containerRef);
  // 与 NewsToc 内部同一个阈值（<2 条不渲染），否则栅格会留一条空栏
  const hasToc = items.length >= 2;

  const gridClass = [
    'news-article-grid',
    hasToc ? '' : 'news-article-grid--no-toc',
    related ? 'news-article-grid--with-rail' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={gridClass}>
      {hasToc && <NewsToc items={items} activeId={activeId} />}
      <div className="news-article" ref={containerRef}>
        <MarkdownRenderer content={body} showToc={false} className="news-article__body" />
      </div>
      {related}
    </div>
  );
}
