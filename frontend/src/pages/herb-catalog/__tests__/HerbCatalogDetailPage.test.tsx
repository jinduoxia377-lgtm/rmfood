/**
 * 中药材详情页测试
 *
 * 锁住补齐分组后的六条行为（都是实测踩过的坑）：
 * 1. 五个分组标题齐全：基本信息 / 性状与功效 / 研究数据 / 成分与靶点 / 药食同源公告；
 * 2. 成分表渲染出接口原样的行（quercetin），靶点、疾病各自成表；
 * 3. 研究数据顶部显示后端 SELECT COUNT(*) 实算计数，且只拼非零维度
 *    （有成分无靶点时不写「靶点 0 条」，那会被读成「没有靶点」）；
 * 4. 明细为空时提示「暂未收录」，查询失败时提示「加载失败」，两者不能混；
 * 5. 公告未命中时整组不渲染（不留空标题）；
 * 6. 英文 / 德文下表头不得混入中文（界面文案铁律）。
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HerbCatalogDetailPage from '../HerbCatalogDetailPage';
import {
  fetchHerbCatalogItem,
  fetchHerbCatalogItems,
  fetchHerbImageUrl,
  fetchHerbOfficialInfo,
  fetchHerbRelations,
} from '@/api/catalog';
import i18n from '@/i18n';
import type { CatalogItem } from '@/types/catalog';
import type { HerbOfficialInfo, HerbRelations } from '@/api/catalog';

/**
 * 只桩掉取数函数，mapHerbRelationsFields / mapHerbOfficialFields 走真实实现：
 * 若把它们也 mock 掉，页面与映射之间的契约就没人守了。
 */
vi.mock('@/api/catalog', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/catalog')>();
  return {
    ...actual,
    fetchHerbCatalogItem: vi.fn(),
    fetchHerbCatalogItems: vi.fn(),
    fetchHerbImageUrl: vi.fn(),
    fetchHerbRelations: vi.fn(),
    fetchHerbOfficialInfo: vi.fn(),
  };
});

/** 夹具对齐真实库：1351 = 白花蛇舌草，RMCHM-5E137BF0 与 api 测试同一份数据 */
const HERB_ID = '1351';
const HERB_NAME = '白花蛇舌草';

const herbItem: CatalogItem = {
  catalogItemId: HERB_ID,
  catalogItemCode: 'RMCHM-5E137BF0',
  catalogItemName: HERB_NAME,
  catalogItemSummary: '苦,甘,寒',
  catalogItemSource: 'Hedyotis diffusa',
  catalogItemTags: [{ catalogTagLabel: '清热药', catalogTagTone: 'neutral' }],
  catalogItemDetailFields: [
    {
      catalogFieldKey: 'latinName',
      catalogFieldLabel: '拉丁学名',
      catalogFieldValue: 'Hedyotis diffusa',
      catalogFieldGroup: 'fact',
    },
    {
      catalogFieldKey: 'nature',
      catalogFieldLabel: '性味',
      catalogFieldValue: '苦,甘,寒',
      catalogFieldGroup: 'quality',
    },
    {
      catalogFieldKey: 'obDl',
      catalogFieldLabel: 'OB / DL',
      catalogFieldValue: 'OB 3.22% / DL 0.78',
      catalogFieldGroup: 'evidence',
    },
  ],
};

const relations: HerbRelations = {
  catalogRelationCompounds: [
    {
      catalogCompoundName: 'quercetin',
      catalogCompoundOb: '46.43',
      catalogCompoundDl: '0.28',
      catalogCompoundMw: '302.25',
      catalogCompoundMolId: 'MOL000098',
    },
  ],
  catalogRelationTargets: ['Apoptosis regulator Bcl-2'],
  catalogRelationDiseases: ['Arthritis'],
  catalogRelationCounts: {
    catalogRelationCompoundCount: 37,
    catalogRelationTargetCount: 50,
    catalogRelationDiseaseCount: 50,
  },
};

const emptyRelations: HerbRelations = {
  catalogRelationCompounds: [],
  catalogRelationTargets: [],
  catalogRelationDiseases: [],
  catalogRelationCounts: {
    catalogRelationCompoundCount: 0,
    catalogRelationTargetCount: 0,
    catalogRelationDiseaseCount: 0,
  },
};

const officialInfo: HerbOfficialInfo = {
  catalogOfficialAnnouncement: '卫法监发[2002]51号',
  catalogOfficialAnnouncementId: 'ann_2002_51',
  catalogOfficialPdfPage: '8',
  catalogOfficialUsageRestriction: '不宜与甘遂同用',
  catalogOfficialSpecialNotice: '孕妇慎用',
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const result = render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/herb-dictionary/${HERB_ID}`]}>
        <Routes>
          <Route path="/herb-dictionary/:id" element={<HerbCatalogDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...result, client };
}

/**
 * 等页面三个查询（item / relations / official）全部落地并完成渲染。
 *
 * 只 waitFor 某个文案不够：命中的往往只是其中一个查询。两步收尾：
 * 1. isFetching() 归零 —— 所有查询都已结束；
 * 2. 再在 act 内让出一个宏任务 —— react-query 的 observer 通知走 setTimeout 批处理，
 *    不在 act 里让出就会触发 act(...) 警告。
 */
async function settle(client: QueryClient) {
  await waitFor(() => expect(client.isFetching()).toBe(0));
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** 取某个分组标题下的提示文案节点（页面同时可能存在「功效待补」等其他 note） */
function groupNote(title: string): Element | null {
  const heading = screen.getByRole('heading', { name: title, level: 2 });
  return heading.closest('.catalog-group')?.querySelector('.catalog-group__note') ?? null;
}

describe('HerbCatalogDetailPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchHerbCatalogItem).mockResolvedValue(herbItem);
    vi.mocked(fetchHerbCatalogItems).mockResolvedValue({
      catalogCategories: [],
      catalogTotal: 0,
      catalogPage: 1,
      catalogPageSize: 6,
    });
    vi.mocked(fetchHerbRelations).mockResolvedValue(relations);
    vi.mocked(fetchHerbOfficialInfo).mockResolvedValue(officialInfo);
    vi.mocked(fetchHerbImageUrl).mockResolvedValue(null);
  });

  afterEach(async () => {
    // 语言是全局单例，切换后必须复位，否则后续用例会跑在英文下
    if (i18n.language !== 'zh-CN') await i18n.changeLanguage('zh-CN');
  });

  it('渲染五个分组标题，且明细按 herb_id 取', async () => {
    const { client } = renderPage();
    await settle(client);

    expect(screen.getByText('成分与靶点')).toBeInTheDocument();
    expect(screen.getByText('基本信息')).toBeInTheDocument();
    expect(screen.getByText('性状与功效')).toBeInTheDocument();
    expect(screen.getByText('研究数据')).toBeInTheDocument();
    expect(screen.getByText('药食同源公告')).toBeInTheDocument();
    expect(fetchHerbRelations).toHaveBeenCalledWith(HERB_ID, 20);
  });

  it('成分表渲染出 quercetin 行，靶点与疾病各自成表', async () => {
    const { client } = renderPage();
    await settle(client);

    expect(screen.getByText('quercetin')).toBeInTheDocument();
    // 表头走 i18n，不是数据层兜底文案
    expect(screen.getByText('分子量')).toBeInTheDocument();
    expect(screen.getByText('MOL000098')).toBeInTheDocument();
    expect(screen.getByText('Apoptosis regulator Bcl-2')).toBeInTheDocument();
    expect(screen.getByText('Arthritis')).toBeInTheDocument();
    expect(document.querySelectorAll('table.catalog-value--table')).toHaveLength(3);
    // 表格用字段标签做可访问名称，屏幕阅读器不会只读到一串单元格
    expect(screen.getByRole('table', { name: '成分' })).toBeInTheDocument();
  });

  it('研究数据顶部显示实算计数（含表格展示上限）', async () => {
    const { client } = renderPage();
    await settle(client);

    const note = groupNote('成分与靶点');
    expect(note?.textContent).toContain('成分 37 条');
    expect(note?.textContent).toContain('靶点 50 条');
    expect(note?.textContent).toContain('疾病 50 条');
    expect(note?.textContent).toContain('最多显示前 20 条');
    // 有数据时的提示是口径说明，不是告警
    expect(note?.className).toContain('catalog-group__note--info');
  });

  it('计数只拼非零维度：有成分无靶点时文案不出现「靶点」', async () => {
    vi.mocked(fetchHerbRelations).mockResolvedValue({
      ...relations,
      catalogRelationTargets: [],
      catalogRelationDiseases: [],
      catalogRelationCounts: {
        catalogRelationCompoundCount: 5,
        catalogRelationTargetCount: 0,
        catalogRelationDiseaseCount: 0,
      },
    });
    const { client } = renderPage();
    await settle(client);

    const note = groupNote('成分与靶点');
    expect(note?.textContent).toContain('成分 5 条');
    expect(note?.textContent).not.toContain('靶点');
    expect(note?.textContent).not.toContain('疾病');
  });

  it('明细为空时显示「暂未收录」提示，且不渲染空表格', async () => {
    vi.mocked(fetchHerbRelations).mockResolvedValue(emptyRelations);
    const { client } = renderPage();
    await settle(client);

    expect(
      screen.getByText('RMCHM 暂未收录该药材的成分/靶点/疾病明细。'),
    ).toBeInTheDocument();
    // 分组标题仍在（有提示文案），但没有表格；缺口提示用告警语气
    expect(screen.getByText('成分与靶点')).toBeInTheDocument();
    expect(groupNote('成分与靶点')?.className).not.toContain('catalog-group__note--info');
    expect(document.querySelector('table.catalog-value--table')).toBeNull();
  });

  it('明细查询失败时显示加载失败提示，不能伪装成「暂未收录」', async () => {
    vi.mocked(fetchHerbRelations).mockRejectedValue(new Error('500'));
    const { client } = renderPage();
    await settle(client);

    expect(
      screen.getByText('成分/靶点明细加载失败，可稍后重试或刷新页面。'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('RMCHM 暂未收录该药材的成分/靶点/疾病明细。'),
    ).not.toBeInTheDocument();
  });

  it('公告未命中时不渲染药食同源公告组', async () => {
    vi.mocked(fetchHerbOfficialInfo).mockResolvedValue(null);
    const { client } = renderPage();
    await settle(client);

    expect(screen.queryByText('药食同源公告')).not.toBeInTheDocument();
    expect(screen.queryByText('公告依据')).not.toBeInTheDocument();
  });

  it('英文 / 德文下表头不含中文', async () => {
    for (const lang of ['en-US', 'de-DE']) {
      await i18n.changeLanguage(lang);
      const { client, unmount } = renderPage();
      await settle(client);

      const heads = Array.from(
        document.querySelectorAll('table.catalog-value--table thead th'),
      ).map((cell) => cell.textContent ?? '');
      expect(heads.length).toBeGreaterThan(0);
      for (const head of heads) {
        expect(head).not.toMatch(/[\u4e00-\u9fff]/);
      }

      unmount();
    }
  });

  it('fact 组渲染别名与英文名', async () => {
    vi.mocked(fetchHerbCatalogItem).mockResolvedValue({
      ...herbItem,
      catalogItemNameEn: 'Snake-tongue grass',
      catalogItemAlias: '蛇舌草',
      catalogItemDetailFields: [
        ...herbItem.catalogItemDetailFields,
        { catalogFieldKey: 'alias', catalogFieldLabel: '别名', catalogFieldValue: '蛇舌草', catalogFieldGroup: 'fact' },
        { catalogFieldKey: 'nameEn', catalogFieldLabel: '英文名', catalogFieldValue: 'Snake-tongue grass', catalogFieldGroup: 'fact' },
      ],
    });
    const { client } = renderPage();
    await settle(client);

    expect(screen.getByText('别名')).toBeInTheDocument();
    expect(screen.getByText('蛇舌草')).toBeInTheDocument();
    expect(screen.getByText('英文名')).toBeInTheDocument();
    expect(screen.getByText('Snake-tongue grass')).toBeInTheDocument();
  });

  it('en 界面标题优先 name_eng', async () => {
    await i18n.changeLanguage('en-US');
    vi.mocked(fetchHerbCatalogItem).mockResolvedValue({
      ...herbItem,
      catalogItemNameEn: 'Snake-tongue grass',
    });
    const { client } = renderPage();
    await settle(client);

    const title = screen.getByRole('heading', { level: 1 });
    expect(title.textContent).toBe('Snake-tongue grass');
    expect(title.getAttribute('lang')).toBeNull();
  });

  it('en 界面 name_eng 为空时回落中文名并标注 zh-CN', async () => {
    await i18n.changeLanguage('en-US');
    vi.mocked(fetchHerbCatalogItem).mockResolvedValue(herbItem);
    const { client } = renderPage();
    await settle(client);

    const title = screen.getByRole('heading', { level: 1 });
    expect(title.textContent).toBe(HERB_NAME);
    expect(title.getAttribute('lang')).toBe('zh-CN');
  });

  it('公告组渲染公告文号与原文页码，并标明批次通用', async () => {
    const { client } = renderPage();
    await settle(client);

    expect(screen.getByText('公告文号（批次通用）')).toBeInTheDocument();
    expect(screen.getByText('ann_2002_51')).toBeInTheDocument();
    expect(screen.getByText('原文页码（批次通用）')).toBeInTheDocument();
  });

  it('OB > 100% 时在研究数据组下方加口径脚注', async () => {
    vi.mocked(fetchHerbCatalogItem).mockResolvedValue({
      ...herbItem,
      catalogItemDetailFields: herbItem.catalogItemDetailFields.map((field) =>
        field.catalogFieldKey === 'obDl'
          ? { ...field, catalogFieldValue: 'OB 109.99% / DL 0.92' }
          : field,
      ),
    });
    const { client } = renderPage();
    await settle(client);

    expect(screen.getByText('OB 为计算值，可大于 100%。')).toBeInTheDocument();
  });

  it('性味含「毒」时在值旁加告警标签，不改 is_toxic', async () => {
    vi.mocked(fetchHerbCatalogItem).mockResolvedValue({
      ...herbItem,
      catalogItemDetailFields: herbItem.catalogItemDetailFields.map((field) =>
        field.catalogFieldKey === 'nature'
          ? { ...field, catalogFieldValue: '辛,苦,温,有小毒' }
          : field,
      ),
    });
    const { client } = renderPage();
    await settle(client);

    expect(screen.getByText('性味含毒性描述')).toBeInTheDocument();
    // 数据值本身不被改写
    expect(screen.getByText('辛,苦,温,有小毒')).toBeInTheDocument();
  });

  it('详情缺图时按名兜底取图，img 的 alt 用中文名', async () => {
    vi.mocked(fetchHerbImageUrl).mockResolvedValue('/api/v1/rmchm/images/白花蛇舌草.jpg');
    const { client } = renderPage();
    await settle(client);

    expect(fetchHerbImageUrl).toHaveBeenCalledWith(HERB_NAME);
    const img = document.querySelector('.catalog-hero__image');
    expect(img?.getAttribute('alt')).toBe(HERB_NAME);
    expect(img?.getAttribute('src')).toBe(
      // resolveMediaUrl 会把中文按 RFC 3986 百分号编码——浏览器两种都认，
      // 但 fetch / CSS url() / preload / SSR 不会自动编码，统一出口必须编码。
      '/api/v1/rmchm/images/%E7%99%BD%E8%8A%B1%E8%9B%87%E8%88%8C%E8%8D%89.jpg',
    );
  });

  it('图片来源代号翻成人话，不直接渲染代号', async () => {
    vi.mocked(fetchHerbCatalogItem).mockResolvedValue({
      ...herbItem,
      catalogItemDetailFields: [
        ...herbItem.catalogItemDetailFields,
        { catalogFieldKey: 'imageSource', catalogFieldLabel: '图片来源', catalogFieldValue: '106FAM', catalogFieldGroup: 'fact' },
      ],
    });
    const { client } = renderPage();
    await settle(client);

    expect(screen.getByText('106FAM 药食同源目录')).toBeInTheDocument();
    expect(screen.queryByText('106FAM')).not.toBeInTheDocument();
  });

  it('分类为兜底值时显示 i18n「未分类」', async () => {
    vi.mocked(fetchHerbCatalogItem).mockResolvedValue({
      ...herbItem,
      catalogItemTags: [{ catalogTagLabel: '未分类', catalogTagTone: 'neutral' }],
      catalogItemDetailFields: [
        ...herbItem.catalogItemDetailFields,
        { catalogFieldKey: 'category', catalogFieldLabel: '分类', catalogFieldValue: '未分类', catalogFieldGroup: 'fact' },
      ],
    });
    const { client } = renderPage();
    await settle(client);

    expect(screen.getAllByText('未分类').length).toBeGreaterThan(0);
    // 兜底分类不去查同类药材，避免拉回无关条目
    expect(fetchHerbCatalogItems).not.toHaveBeenCalled();
  });
});
