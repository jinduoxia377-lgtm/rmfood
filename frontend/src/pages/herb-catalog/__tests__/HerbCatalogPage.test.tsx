/**
 * 中药材库目录页测试
 *
 * 锁编辑式改版后的行为：
 *  - 首屏只渲染分类目录（不发条目请求），分类卡用「浏览分类: X」的 aria-label；
 *  - 选中分类后切到条目网格并分页；
 *  - 54 个分类的轨收成单行，分类数 > 12 时出现「全部分类」开关；
 *  - 「药食同源」视图走同一个条目接口，只是 foodHomology=true；
 *  - 底部数据说明默认收起，标签表三行；
 *  - 分类接口失败时给错误态与重试入口。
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
      catalogCategories: [{ ...categories[0], catalogCategoryItems: [herbItem] }],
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

    // 版本号同时出现在刊头统计与底部数据说明，这里只要求「来自 stats」而不是唯一
    await waitFor(() => expect(screen.getAllByText('rmchm_test_v1').length).toBeGreaterThan(0));
    expect(screen.getByText('999')).toBeInTheDocument();
    // 88 同时出现在刊头统计与「清热药」分类 chip 的计数上
    expect(screen.getAllByText('88').length).toBeGreaterThan(0);
    expect(screen.queryByText('rmchm_v324')).not.toBeInTheDocument();
  });

  it('根节点是编辑式容器，刊头带眉题与三标签图例', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText('按功效分类浏览')).toBeInTheDocument());

    expect(document.querySelector('.catalog-page.catalog-page--herb')).not.toBeNull();
    expect(document.querySelector('.catalog-header--editorial')).not.toBeNull();
    expect(screen.getByText('RMFOOD · 中药材索引')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: '中药材库' })).toBeInTheDocument();

    const legendItems = document.querySelectorAll('.catalog-legend__item--herb');
    expect(legendItems).toHaveLength(3);
    expect(legendItems[0].textContent).toContain('药食同源');
    expect(legendItems[1].textContent).toContain('有毒');
    expect(legendItems[2].textContent).toContain('未分类');
    // 每个标签带色块，颜色不单独承担信息
    expect(document.querySelectorAll('.catalog-legend__swatch')).toHaveLength(3);
  });

  it('分类轨收起为单行，分类数超过 12 时出现「全部分类」开关', async () => {
    const manyCategories = Array.from({ length: 14 }, (_, index) => ({
      catalogCategoryId: `分类${index + 1}`,
      catalogCategoryName: `分类${index + 1}`,
      catalogCategoryCount: 10,
      catalogCategoryItems: [],
    }));
    vi.mocked(fetchHerbCatalogOverview).mockResolvedValueOnce({
      catalogCategories: manyCategories,
      catalogTotalHerbs: 140,
      catalogFoodHomologyCount: 7,
      catalogSource: 'rmchm_test_v1',
    });

    renderPage();

    const toggle = await screen.findByRole('button', { name: '全部分类 14' });
    const rail = document.querySelector('.catalog-rail--scroll');
    expect(rail).not.toBeNull();
    // 收起态：只渲染前 12 个分类 + 「全部」
    expect(rail!.querySelectorAll('.catalog-rail__chip')).toHaveLength(13);

    fireEvent.click(toggle);
    // 展开态：14 个分类 + 「全部」，并换成「收起分类」
    expect(rail!.querySelectorAll('.catalog-rail__chip')).toHaveLength(15);
    expect(screen.getByRole('button', { name: '收起分类' })).toBeInTheDocument();
  });

  it('分类数不超过 12 时不渲染「全部分类」开关', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText('按功效分类浏览')).toBeInTheDocument());

    expect(document.querySelector('.catalog-rail--scroll')).not.toBeNull();
    expect(document.querySelector('.catalog-rail__toggle')).toBeNull();
  });

  it('「药食同源」视图走同一个条目接口，只改 foodHomology 参数', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText('按功效分类浏览')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: '药食同源' }));

    await waitFor(() => expect(fetchHerbCatalogItems).toHaveBeenCalledTimes(1));
    expect(vi.mocked(fetchHerbCatalogItems).mock.calls[0][0]).toMatchObject({
      category: null,
      foodHomology: true,
      pageSize: 24,
    });
    // 该视图不渲染分类轨，标题切到「药食同源药材」
    expect(document.querySelector('.catalog-rail')).toBeNull();
    await waitFor(() => expect(screen.getByText('药食同源药材')).toBeInTheDocument());
  });

  it('底部数据说明默认收起，标签表三行', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText('按功效分类浏览')).toBeInTheDocument());

    const notes = document.querySelector('#herb-catalog-notes');
    expect(notes).not.toBeNull();
    const fold = notes!.querySelector('details.catalog-notes__fold');
    expect(fold).not.toBeNull();
    expect(fold!.hasAttribute('open')).toBe(false);

    const rows = notes!.querySelectorAll('#herb-tag-legend tbody tr');
    expect(rows).toHaveLength(3);
    expect(notes!.textContent).toContain('数据集范围');
    expect(notes!.textContent).toContain('字段口径');
  });

  it('结果行有「数据说明」锚点指向底部说明区', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText('按功效分类浏览')).toBeInTheDocument());

    const anchor = screen.getByRole('link', { name: '数据说明 ↓' });
    expect(anchor.getAttribute('href')).toBe('#herb-catalog-notes');
    expect(screen.getByText('共 726 条药材 · 2 个功效分类')).toBeInTheDocument();
  });
});
