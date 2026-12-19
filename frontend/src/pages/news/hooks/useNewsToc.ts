/**
 * useNewsToc — 从**已渲染的正文 DOM** 提取目录并跟踪当前小节
 *
 * 为什么读 DOM 而不是再解析一遍 Markdown：
 * MarkdownRenderer 已经生成 `id={slugify(text)}` 的 h2/h3（MarkdownRenderer.tsx:79-84 / 340-370）。
 * 在新闻页再实现一份 slug 算法，只要两处漂移，目录锚点就会全部失效；
 * 直接读 DOM 则保证「目录指向的 id」与「正文里的 id」永远是同一个。
 *
 * 当前小节：IntersectionObserver（rootMargin 让导航条高度 + 视口上部 30% 不参与判定），
 * 不支持 IO 的环境降级为「无高亮」，不影响锚点跳转。
 */
import { useEffect, useState } from 'react';
import type { RefObject } from 'react';

export interface NewsTocItem {
  id: string;
  text: string;
  level: 2 | 3;
  href: string;
}

export function useNewsToc(
  containerRef: RefObject<HTMLElement | null>,
  enabled = true,
): { items: NewsTocItem[]; activeId: string | null } {
  const [items, setItems] = useState<NewsTocItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) {
      setItems([]);
      setActiveId(null);
      return;
    }
    const container = containerRef.current;
    if (!container) return;

    // 正文由 MarkdownRenderer 在 commit 后渲染，effect 里已可读到最终 DOM
    const headings = Array.from(
      container.querySelectorAll<HTMLElement>('.chat-md-h2[id], .chat-md-h3[id], h2[id], h3[id]'),
    );

    const next: NewsTocItem[] = headings.map((heading) => ({
      id: heading.id,
      text: (heading.textContent ?? '').trim(),
      level: heading.tagName === 'H2' ? 2 : 3,
      href: `#${heading.id}`,
    }));

    setItems(next);
    setActiveId(next[0]?.id ?? null);

    if (typeof IntersectionObserver === 'undefined' || headings.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        // 取「最靠上且已进入视口」的一节：避免快速滚动时高亮来回跳
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) setActiveId(visible[0].target.id);
      },
      { rootMargin: '-80px 0px -70% 0px', threshold: 0 },
    );

    headings.forEach((heading) => observer.observe(heading));
    return () => observer.disconnect();
  }, [containerRef, enabled]);

  return { items, activeId };
}
