/**
 * NewsSidebar 单测（v1.1 桌面侧栏）
 *
 * 覆盖三件会静默坏掉的事：
 *  1. 分类条目与计数如实渲染（全部 = 各分类之和）；
 *  2. 当前分类必须有 aria-current="page"（否则读屏用户不知道自己在哪）；
 *  3. 0 文章的标签不出现（点进去是空列表），且有文章的按数量降序。
 *
 * 与 newsPages.test.tsx 同因：setup.ts 全局把 react-router-dom 的 Link 换成了桩，
 * 这里重新声明为真实模块，才能用 MemoryRouter 断言 href。
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { NewsCategory, NewsTag } from '@/api/news';

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return { ...actual };
});

const { NewsSidebar } = await import('@/pages/news/components/NewsSidebar');

const CATEGORIES: NewsCategory[] = [
  { code: 'company', name: '公司动态', count: 2 },
  { code: 'product', name: '产品与技术', count: 0 },
  { code: 'events', name: '活动与公告', count: 1 },
];

const TAGS: NewsTag[] = [
  { slug: 'peptide', name: '活性肽', count: 4 },
  { slug: 'empty-tag', name: '空标签', count: 0 },
  { slug: 'algorithm', name: '算法', count: 9 },
];

function renderSidebar(props: Partial<{ activeCode: string }> = {}) {
  return render(
    <MemoryRouter>
      <NewsSidebar categories={CATEGORIES} tags={TAGS} activeCode={props.activeCode} />
    </MemoryRouter>,
  );
}

describe('NewsSidebar', () => {
  it('渲染「全部 + 各分类」，全部计数是各分类之和', () => {
    renderSidebar();
    const labels = screen
      .getAllByRole('link')
      .map((link) => link.textContent?.trim())
      .filter(Boolean);
    expect(labels.some((text) => text?.startsWith('全部'))).toBe(true);
    expect(labels.some((text) => text?.startsWith('公司动态'))).toBe(true);

    const all = screen.getByRole('link', { name: /全部/ });
    expect(all.getAttribute('href')).toBe('/news');
    // 2 + 0 + 1 = 3
    expect(all.textContent).toContain('3');
  });

  it('当前分类带 aria-current，其余不带', () => {
    renderSidebar({ activeCode: 'company' });
    const active = screen.getByRole('link', { name: /公司动态/ });
    expect(active.getAttribute('aria-current')).toBe('page');
    expect(active.getAttribute('href')).toBe('/news/category/company');

    const other = screen.getByRole('link', { name: /活动与公告/ });
    expect(other.getAttribute('aria-current')).toBeNull();
  });

  it('标签按文章数降序，且过滤掉 0 篇的标签', () => {
    renderSidebar();
    const tagLinks = screen
      .getAllByRole('link')
      .filter((link) => link.className.includes('news-side__tag'));
    expect(tagLinks.map((link) => link.textContent)).toEqual(['算法', '活性肽']);
    expect(tagLinks[0].getAttribute('href')).toBe('/news/t/algorithm');
  });

  it('没有任何标签时不渲染「热门标签」区块', () => {
    render(
      <MemoryRouter>
        <NewsSidebar categories={CATEGORIES} tags={[]} activeCode={undefined} />
      </MemoryRouter>,
    );
    expect(screen.queryByText('热门标签')).toBeNull();
  });
});
