/**
 * 中药材库目录页测试
 *
 * 锁首屏行为：默认只渲染分类目录（不发条目请求），选分类后才请求条目网格并分页；
 * 分类接口失败时给错误态与重试入口。
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import HerbCatalogPage from '../HerbCatalogPage';
import { fetchHerbCatalogItems, fetchHerbCatalogOverview } from '@/api/catalog';
import type { CatalogItem } from '@/types/catalog';

vi.mock('@/api/catalog', () => ({
  fetchHerbCatalogCategories: vi.fn(),
  fetchHerbCatalogOverview: vi.fn(),
  fetchHerbCatalogItems: vi.fn(),
  fetchHerbCatalogItem: vi.fn(),
  fetchPeptideCatalog: vi.fn(),
  UNCLASSIFIED: '未分类',
  HERB_TAG_FOOD_HOMOLOGY: '药食同源',
  HERB_TAG_TOXIC: '有毒',
}));

const categories = [
  {
    catalogCategoryId: '补虚药',
    catalogCategoryName: '补虚药',
    catalogCategoryCount: 120,
    catalogCategoryItems: [],
  },
  {
    catalogCategoryId: '清热药',
    catalogCategoryName: '清热药',
    catalogCategoryCount: 88,
    catalogCategoryItems: [],
  },
];

const herbItem: CatalogItem = {
  catalogItemId: '1929',
  catalogItemCode: 'RMCHM-5E137BF0',
  catalogItemName: '阿胶',
  catalogItemSummary: '甘,平',
  catalogItemSource: 'Equus asinus',
  catalogItemTags: [{ catalogTagLabel: '补虚药', catalogTagTone: 'neutral' }],
  catalogItemDetailFields: [],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/herb-dictionary']}>
        <HerbCatalogPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('HerbCatalogPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchHerbCatalogOverview).mockResolvedValue({
      catalogCategories: categories,
      catalogTotalHerbs: 726,
      catalogFoodHomologyCount: 107,
      catalogSource: 'rmchm_v324',
    });
    vi.mocked(fetchHerbCatalogItems).mockResolvedValue({
      catalogCategories: [
        { ...categories[0], catalogCategoryItems: [herbItem] },
      ],
      catalogTotal: 48,
      catalogPage: 1,
      catalogPageSize: 24,
    });
  });

  it('首屏只展示分类目录，不请求条目', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText('按功效分类浏览')).toBeInTheDocument());

    // 目录卡片用带前缀的 aria-label，与筛选条里的同名分类按钮区分开
    expect(screen.getByRole('button', { name: '浏览分类: 补虚药' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '浏览分类: 清热药' })).toBeInTheDocument();
    expect(fetchHerbCatalogItems).not.toHaveBeenCalled();
  });

  it('选中分类后切到条目网格并显示分页', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText('按功效分类浏览')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: '浏览分类: 补虚药' }));

    await waitFor(() => expect(screen.getByText('阿胶')).toBeInTheDocument());
    expect(fetchHerbCatalogItems).toHaveBeenCalledTimes(1);
    // total 48 / pageSize 24 → 2 页，分页控件应渲染出页码按钮
    const pager = document.querySelector('.catalog-pager');
    expect(pager).not.toBeNull();
    expect(pager!.querySelectorAll('button').length).toBeGreaterThanOrEqual(2);
  });

  it('分类接口失败时显示错误态与重试按钮', async () => {
    vi.mocked(fetchHerbCatalogOverview).mockRejectedValueOnce(new Error('boom'));
    renderPage();

    await waitFor(() => expect(screen.getByText('数据加载失败')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: '重试' })).toBeInTheDocument();
  });

  it('统计与版本号来自 /rmchm/stats，不写死 rmchm_v324', async () => {
    vi.mocked(fetchHerbCatalogOverview).mockResolvedValueOnce({
      catalogCategories: categories,
      catalogTotalHerbs: 999,
      catalogFoodHomologyCount: 88,
      catalogSource: 'rmchm_test_v1',
    });
    renderPage();

    await waitFor(() => expect(screen.getByText('rmchm_test_v1')).toBeInTheDocument());
    expect(screen.getByText('999')).toBeInTheDocument();
    // 88 同时出现在统计栏与分类筛选 chip 上
    expect(screen.getAllByText('88').length).toBeGreaterThan(0);
    expect(screen.queryByText('rmchm_v324')).not.toBeInTheDocument();
  });
});
