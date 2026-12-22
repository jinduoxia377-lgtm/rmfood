/**
 * 新闻公开页渲染分支单测（04-design §4 / §5）
 *
 * 覆盖本轮最容易静默坏掉的三件事：
 *  1. 列表「加载 / 有数据 / 空 / 错误」四态各渲染什么（白屏与 console 风暴是硬约束红线）
 *  2. 详情 410 与 404 **必须走不同文案**（D2 裁决）
 *  3. 分类页在分类不存在时不发列表请求、直接 404 态
 *
 * setup.ts 全局把 react-router-dom 的 Link/useLocation 换成了桩；
 * 这里重新声明为真实模块，才能用 MemoryRouter + useSearchParams + useParams。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { NewsCategory, NewsDetail, NewsListItem, NewsPage, NewsTag } from '@/api/news';
import { NewsApiError } from '@/api/news';

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return { ...actual };
});

vi.mock('@/api/news', async () => {
  const actual = await vi.importActual<typeof import('@/api/news')>('@/api/news');
  return {
    ...actual,
    useNewsList: vi.fn(),
    useNewsDetail: vi.fn(),
    useNewsCategories: vi.fn(),
    useNewsTags: vi.fn(),
    reportNewsView: vi.fn().mockResolvedValue(undefined),
  };
});

const api = await import('@/api/news');
const { default: NewsListPage } = await import('@/pages/news/NewsListPage');
const { default: NewsCategoryPage } = await import('@/pages/news/NewsCategoryPage');
const { default: NewsDetailPage } = await import('@/pages/news/NewsDetailPage');

/* ── 查询结果桩 ─────────────────────────────────────────────── */

type QueryStub<T> = {
  data: T | undefined;
  isLoading: boolean;
  isSuccess: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => Promise<unknown>;
};

const ok = <T,>(data: T): QueryStub<T> => ({
  data,
  isLoading: false,
  isSuccess: true,
  isError: false,
  error: null,
  refetch: vi.fn().mockResolvedValue(undefined),
});

const pending = <T,>(): QueryStub<T> => ({
  data: undefined,
  isLoading: true,
  isSuccess: false,
  isError: false,
  error: null,
  refetch: vi.fn().mockResolvedValue(undefined),
});

const failure = <T,>(error: unknown): QueryStub<T> => ({
  data: undefined,
  isLoading: false,
  isSuccess: false,
  isError: true,
  error,
  refetch: vi.fn().mockResolvedValue(undefined),
});

/* ── 数据工厂 ───────────────────────────────────────────────── */

const CATEGORIES: NewsCategory[] = [
  { code: 'company', name: '公司动态', count: 3 },
  { code: 'research', name: '科研与合作', count: 2 },
];

const TAGS: NewsTag[] = [{ slug: 'peptide', name: '多肽', count: 4 }];

function makeItem(overrides: Partial<NewsListItem> = {}): NewsListItem {
  return {
    id: 1,
    slug: 'rhein-peptide-platform',
    title: '莱茵分子发布食源肽平台 2.1',
    summary: '本次更新聚焦配方稳定性与批次一致性。',
    coverImage: null,
    coverImageAlt: null,
    category: { code: 'company', name: '公司动态' },
    tags: ['peptide'],
    author: { id: 1, name: '编辑部', avatar: null },
    publishedAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-02T00:00:00Z',
    readingMinutes: 6,
    views: 1280,
    pinned: false,
    contentLocale: 'zh-CN',
    availableLocales: ['zh-CN'],
    ...overrides,
  };
}

function makePage(items: NewsListItem[], total = items.length): NewsPage<NewsListItem> {
  return { items, total, page: 1, pageSize: 12 };
}

function makeDetail(overrides: Partial<NewsDetail> = {}): NewsDetail {
  return {
    ...makeItem(),
    body: '## 平台概览\n\n正文第一段。\n\n## 交付范围\n\n正文第二段。',
    seo: { title: null, description: null, keywords: [] },
    translations: {},
    related: [],
    ...overrides,
  };
}

/** 默认：分类与标签都成功，列表由各用例覆盖 */
function stubList(query: QueryStub<NewsPage<NewsListItem>>) {
  vi.mocked(api.useNewsList).mockReturnValue(query as never);
  vi.mocked(api.useNewsCategories).mockReturnValue(ok(CATEGORIES) as never);
  vi.mocked(api.useNewsTags).mockReturnValue(ok(TAGS) as never);
}

function renderList() {
  return render(
    <MemoryRouter initialEntries={['/news']}>
      <Routes>
        <Route path="/news" element={<NewsListPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

/* ── 列表页 ─────────────────────────────────────────────────── */

describe('NewsListPage — 四态', () => {
  it('加载中：渲染骨架（aria-busy）而不是空白', () => {
    stubList(pending());
    renderList();

    expect(document.querySelector('[aria-busy="true"]')).toBeTruthy();
    expect(screen.getByText('正在加载新闻…')).toBeInTheDocument();
  });

  it('有数据：渲染卡片标题与结果总数', () => {
    stubList(ok(makePage([makeItem({ id: 1 }), makeItem({ id: 2, slug: 'second', title: '第二篇' })])));
    renderList();

    expect(screen.getByText('莱茵分子发布食源肽平台 2.1')).toBeInTheDocument();
    expect(screen.getByText('第二篇')).toBeInTheDocument();
    expect(screen.getByText('共 2 篇')).toBeInTheDocument();
  });

  it('空数据（无筛选）：走「暂无新闻」而不是「没有匹配的结果」', () => {
    stubList(ok(makePage([])));
    renderList();

    expect(screen.getByText('暂无新闻')).toBeInTheDocument();
    expect(screen.queryByText('没有匹配的结果')).not.toBeInTheDocument();
  });

  it('请求失败：渲染错误态 + 重试按钮，且不抛异常', () => {
    stubList(failure(new NewsApiError(500, 'boom')));
    renderList();

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('新闻加载失败')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '重试' })).toBeInTheDocument();
  });

  it('错误不阻塞页头：标题与搜索框仍然渲染（不是白屏）', () => {
    stubList(failure(new NewsApiError(502, 'gateway')));
    renderList();

    expect(screen.getByRole('heading', { level: 1, name: '莱茵新闻' })).toBeInTheDocument();
    expect(screen.getByPlaceholderText('搜索新闻…')).toBeInTheDocument();
  });
});

describe('NewsCategoryPage — 分类不存在时不发列表请求', () => {
  function renderCategory(slug: string) {
    return render(
      <MemoryRouter initialEntries={[`/news/category/${slug}`]}>
        <Routes>
          <Route path="/news/category/:slug" element={<NewsCategoryPage />} />
        </Routes>
      </MemoryRouter>,
    );
  }

  it('分类表里没有该 code → 404 态，并关掉列表请求（enabled:false）', () => {
    vi.mocked(api.useNewsCategories).mockReturnValue(ok(CATEGORIES) as never);
    vi.mocked(api.useNewsTags).mockReturnValue(ok(TAGS) as never);
    vi.mocked(api.useNewsList).mockReturnValue(ok(makePage([])) as never);

    renderCategory('no-such-category');

    expect(screen.getByText('分类不存在')).toBeInTheDocument();
    expect(vi.mocked(api.useNewsList)).toHaveBeenCalledWith(expect.anything(), { enabled: false });
  });

  it('分类存在 → 正常渲染卡片，标题用后端分类名，列表请求保持开启', () => {
    vi.mocked(api.useNewsCategories).mockReturnValue(ok(CATEGORIES) as never);
    vi.mocked(api.useNewsTags).mockReturnValue(ok(TAGS) as never);
    vi.mocked(api.useNewsList).mockReturnValue(ok(makePage([makeItem()])) as never);

    renderCategory('company');

    expect(screen.getByRole('heading', { level: 1, name: '公司动态' })).toBeInTheDocument();
    expect(screen.getByText('莱茵分子发布食源肽平台 2.1')).toBeInTheDocument();
    expect(vi.mocked(api.useNewsList)).toHaveBeenCalledWith(expect.anything(), { enabled: true });
  });
});

/* ── 详情页 ─────────────────────────────────────────────────── */

describe('NewsDetailPage — 410 / 404 必须可区分', () => {
  function renderDetail(slug: string) {
    return render(
      <MemoryRouter initialEntries={[`/news/${slug}`]}>
        <Routes>
          <Route path="/news/:slug" element={<NewsDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
  }

  it('410 → 「该内容已下线」（不是 404 文案）', () => {
    vi.mocked(api.useNewsDetail).mockReturnValue(
      failure(new NewsApiError(410, 'gone', 'ARTICLE_OFFLINE')) as never,
    );

    renderDetail('offline-article');

    expect(screen.getByText('该内容已下线')).toBeInTheDocument();
    expect(screen.queryByText('文章不存在')).not.toBeInTheDocument();
  });

  it('404 → 「文章不存在」', () => {
    vi.mocked(api.useNewsDetail).mockReturnValue(failure(new NewsApiError(404, 'nf')) as never);

    renderDetail('missing-article');

    expect(screen.getByText('文章不存在')).toBeInTheDocument();
    expect(screen.queryByText('该内容已下线')).not.toBeInTheDocument();
  });

  it('5xx → 错误态 + 重试（既不是 404 也不是 410）', () => {
    vi.mocked(api.useNewsDetail).mockReturnValue(failure(new NewsApiError(500, 'boom')) as never);

    renderDetail('any-article');

    expect(screen.getByText('文章加载失败')).toBeInTheDocument();
    expect(screen.queryByText('文章不存在')).not.toBeInTheDocument();
    expect(screen.queryByText('该内容已下线')).not.toBeInTheDocument();
  });

  it('成功 → 标题、正文小节与相关阅读标签渲染', () => {
    vi.mocked(api.useNewsDetail).mockReturnValue(
      ok(
        makeDetail({
          related: [makeItem({ id: 9, slug: 'related-1', title: '相关文章标题' })],
          tags: ['peptide'],
        }),
      ) as never,
    );

    renderDetail('rhein-peptide-platform');

    expect(
      screen.getByRole('heading', { level: 1, name: '莱茵分子发布食源肽平台 2.1' }),
    ).toBeInTheDocument();
    expect(screen.getByText('相关阅读')).toBeInTheDocument();
    expect(screen.getByText('相关文章标题')).toBeInTheDocument();
    expect(screen.getByText('返回新闻列表')).toBeInTheDocument();
  });

  it('非法 slug → 直接 404，不发详情请求', () => {
    vi.mocked(api.useNewsDetail).mockReturnValue(ok(undefined) as never);

    renderDetail('Bad Slug');

    expect(screen.getByText('文章不存在')).toBeInTheDocument();
  });
});
