/**
 * 中药材 → 目录条目适配测试
 *
 * 守住几条实测数据缺口的处理口径（写错就会把错误数据展示给公开访客）：
 * 1. function_cn 与 nature_cn 相同时，功效必须当缺失处理（实测白花蛇舌草两者都是「苦,甘,寒」）；
 * 2. 空字段留空串由 UI 隐藏，不补写、不推断；
 * 3. 未分类固定排末位，其余按条目数降序；
 * 4. rmchm_herbs.compounds_count / targets_count / diseases_count 三列已知失真，
 *    不得映射成详情字段（实算计数只走 relations 接口的 counts）；
 * 5. 明细/公告数组为空时不产出字段，由页面显示「暂未收录」；
 * 6. 公告按 name_cn 精确匹配，模糊命中（如「姜」命中多味）不能张冠李戴。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { databaseApi } from '@/api/database';
import type { RMCHMHerb, RMCHMHerbRelations } from '@/api/database';
import {
  fetchHerbCatalogCategories,
  fetchHerbCatalogItems,
  fetchHerbCatalogOverview,
  fetchHerbImageUrl,
  fetchHerbOfficialInfo,
  fetchHerbRelations,
  isHerbObOver100,
  mapHerbOfficialFields,
  mapHerbRelationsFields,
  mapHerbToCatalogItem,
} from '@/api/catalog';

vi.mock('@/api/database', () => ({
  databaseApi: {
    getRmchmStats: vi.fn(),
    searchRmchmHerbs: vi.fn(),
    getRmchmHerb: vi.fn(),
    getRmchmHerbRelations: vi.fn(),
    searchCfamHerbs: vi.fn(),
    getHerbImageUrl: vi.fn(),
  },
}));

function herb(overrides: Partial<RMCHMHerb> = {}): RMCHMHerb {
  return {
    id: 1351,
    rmchm_id: 'RMCHM-1351',
    rmchm_code: 'RMCHM-5E137BF0',
    name_cn: '白花蛇舌草',
    name_pinyin: 'baihuasheshecao',
    name_latin: 'Hedyotis diffusa',
    nature_cn: '苦,甘,寒',
    meridians_cn: '胃,小肠',
    category_cn: '清热药',
    use_part: 'whole herb with root',
    alias: '',
    function_cn: '苦,甘,寒',
    ob_percent: undefined,
    dl_value: undefined,
    is_food_homology: false,
    is_toxic: false,
    compounds_count: 37,
    targets_count: 50,
    diseases_count: 50,
    image_url: '/api/v1/rmchm/images/白花蛇舌草.jpg',
    ...overrides,
  } as RMCHMHerb;
}

const fieldValue = (item: ReturnType<typeof mapHerbToCatalogItem>, key: string) =>
  item.catalogItemDetailFields.find((field) => field.catalogFieldKey === key)?.catalogFieldValue;

describe('mapHerbToCatalogItem', () => {
  it('功效与性味重复时，功效按缺失处理，摘要回落到性味', () => {
    const item = mapHerbToCatalogItem(herb());
    expect(fieldValue(item, 'function')).toBe('');
    expect(fieldValue(item, 'nature')).toBe('苦,甘,寒');
    expect(item.catalogItemSummary).toBe('苦,甘,寒');
  });

  it('功效与性味不同时正常保留功效，并作为摘要', () => {
    const item = mapHerbToCatalogItem(
      herb({ function_cn: '清热解毒,利湿通淋', nature_cn: '苦,甘,寒' }),
    );
    expect(fieldValue(item, 'function')).toBe('清热解毒,利湿通淋');
    expect(item.catalogItemSummary).toBe('清热解毒,利湿通淋');
  });

  it('契约映射：id/编号/拉丁名/图片/标签', () => {
    const item = mapHerbToCatalogItem(
      herb({ is_food_homology: true, is_toxic: true, alias: '蛇舌草' }),
    );
    expect(item.catalogItemId).toBe('1351');
    expect(item.catalogItemCode).toBe('RMCHM-5E137BF0');
    expect(item.catalogItemName).toBe('白花蛇舌草');
    expect(item.catalogItemSource).toBe('Hedyotis diffusa');
    expect(item.catalogItemAlias).toBe('蛇舌草');
    expect(item.catalogItemImageUrl).toBe('/api/v1/rmchm/images/白花蛇舌草.jpg');
    expect(item.catalogItemTags.map((tag) => tag.catalogTagLabel)).toEqual([
      '清热药',
      '药食同源',
      '有毒',
    ]);
  });

  it('OB/DL 缺失时该字段留空（由 UI 隐藏整行）', () => {
    expect(fieldValue(mapHerbToCatalogItem(herb()), 'obDl')).toBe('');
    expect(
      fieldValue(mapHerbToCatalogItem(herb({ ob_percent: 12.5, dl_value: 0.42 })), 'obDl'),
    ).toBe('OB 12.5% / DL 0.42');
  });

  it('摘要按 60 字截断，避免卡片被超长功效撑破', () => {
    const long = '功'.repeat(120);
    const item = mapHerbToCatalogItem(herb({ function_cn: long, nature_cn: '苦' }));
    expect(item.catalogItemSummary.length).toBe(60);
    expect(item.catalogItemSummary.endsWith('…')).toBe(true);
  });

  it('字段分组决定详情页版面：fact 进侧栏，quality/evidence 进主栏', () => {
    const item = mapHerbToCatalogItem(herb({ function_cn: '清热解毒' }));
    const groups = Object.fromEntries(
      item.catalogItemDetailFields.map((field) => [field.catalogFieldKey, field.catalogFieldGroup]),
    );
    expect(groups.latinName).toBe('fact');
    expect(groups.category).toBe('fact');
    expect(groups.nature).toBe('quality');
    expect(groups.function).toBe('quality');
    expect(groups.usePart).toBe('quality');
    expect(groups.obDl).toBe('evidence');
  });

  it('不映射失真的计数三列（阿胶写 20 实为 0，targets/diseases 封顶 50）', () => {
    const item = mapHerbToCatalogItem(herb({ compounds_count: 37, targets_count: 50 }));
    const keys = item.catalogItemDetailFields.map((field) => field.catalogFieldKey);
    expect(keys).not.toContain('compoundsCount');
    expect(keys).not.toContain('targetsCount');
    expect(keys).not.toContain('diseasesCount');
  });

  it('别名与英文名进 fact 组：别名缺失回落拼音，英文名缺失留空', () => {
    const item = mapHerbToCatalogItem(herb({ alias: '', name_eng: undefined }));
    expect(fieldValue(item, 'alias')).toBe('baihuasheshecao');
    expect(fieldValue(item, 'nameEn')).toBe('');

    const withEnglish = mapHerbToCatalogItem(
      herb({ alias: '蛇舌草', name_eng: 'Hedyotis diffusa' }),
    );
    expect(fieldValue(withEnglish, 'alias')).toBe('蛇舌草');
    expect(fieldValue(withEnglish, 'nameEn')).toBe('Hedyotis diffusa');
    const groups = Object.fromEntries(
      withEnglish.catalogItemDetailFields.map((field) => [field.catalogFieldKey, field.catalogFieldGroup]),
    );
    expect(groups.alias).toBe('fact');
    expect(groups.nameEn).toBe('fact');
  });

  it('分类为空时落到「未分类」兜底值（由界面层翻译）', () => {
    const item = mapHerbToCatalogItem(herb({ category_cn: '' }));
    expect(fieldValue(item, 'category')).toBe('未分类');
    expect(item.catalogItemTags[0].catalogTagLabel).toBe('未分类');
  });
});

describe('fetchHerbCatalogCategories', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('未分类固定排末位，其余按条目数降序', async () => {
    vi.mocked(databaseApi.getRmchmStats).mockResolvedValue({
      total_herbs: 726,
      food_homology_count: 107,
      toxic_count: 0,
      category_distribution: [
        { category: null as unknown as string, count: 15 },
        { category: '解表药', count: 40 },
        { category: '补虚药', count: 120 },
      ],
      source: 'rmchm_v324',
    });

    const categories = await fetchHerbCatalogCategories();
    expect(categories.map((category) => category.catalogCategoryId)).toEqual([
      '补虚药',
      '解表药',
      '未分类',
    ]);
    expect(categories.at(-1)?.catalogCategoryName).toBe('未分类');
  });

  it('概览统计取 stats 的 total_herbs / food_homology_count / source', async () => {
    vi.mocked(databaseApi.getRmchmStats).mockResolvedValue({
      total_herbs: 726,
      food_homology_count: 107,
      toxic_count: 0,
      category_distribution: [{ category: '补虚药', count: 120 }],
      source: 'rmchm_v324',
    });

    const overview = await fetchHerbCatalogOverview();
    expect(overview.catalogTotalHerbs).toBe(726);
    expect(overview.catalogFoodHomologyCount).toBe(107);
    expect(overview.catalogSource).toBe('rmchm_v324');
  });
});

describe('isHerbObOver100', () => {
  it('只认 OB 数值 > 100，缺失或 ≤100 返回 false', () => {
    expect(isHerbObOver100('OB 109.99% / DL 0.92')).toBe(true);
    expect(isHerbObOver100('OB 100% / DL 0.9')).toBe(false);
    expect(isHerbObOver100('OB 72.6% / DL 0.5')).toBe(false);
    expect(isHerbObOver100('DL 0.5')).toBe(false);
    expect(isHerbObOver100('')).toBe(false);
  });
});

describe('fetchHerbImageUrl', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('按中文名取详情页兜底图，接口失败按无图处理', async () => {
    vi.mocked(databaseApi.getHerbImageUrl).mockResolvedValue({
      name: '黄芪',
      source: 'rmchm',
      image_url: '/api/v1/rmchm/images/黄芪.jpg',
      found: true,
    });
    await expect(fetchHerbImageUrl('黄芪')).resolves.toBe('/api/v1/rmchm/images/黄芪.jpg');
    expect(databaseApi.getHerbImageUrl).toHaveBeenCalledWith('黄芪');

    vi.mocked(databaseApi.getHerbImageUrl).mockRejectedValueOnce(new Error('404'));
    await expect(fetchHerbImageUrl('无名药材')).resolves.toBeNull();
    await expect(fetchHerbImageUrl('  ')).resolves.toBeNull();
  });
});

describe('fetchHerbCatalogItems', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('兼容 {items,total} 外壳，关键词命中时分类 id 固定为 search', async () => {
    vi.mocked(databaseApi.searchRmchmHerbs).mockResolvedValue({
      items: [herb()],
      total: 48,
    } as never);

    const result = await fetchHerbCatalogItems({ keyword: '蛇舌草', page: 2, pageSize: 24 });
    expect(result.catalogTotal).toBe(48);
    expect(result.catalogPage).toBe(2);
    expect(result.catalogCategories[0].catalogCategoryId).toBe('search');
    expect(result.catalogCategories[0].catalogCategoryItems).toHaveLength(1);
  });

  it('兼容 {data,pagination} 外壳', async () => {
    vi.mocked(databaseApi.searchRmchmHerbs).mockResolvedValue({
      data: [herb()],
      pagination: { total: 9 },
    } as never);

    const result = await fetchHerbCatalogItems({ category: '清热药' });
    expect(result.catalogTotal).toBe(9);
    expect(result.catalogCategories[0].catalogCategoryId).toBe('清热药');
  });
});

/** 明细接口原始响应夹具（形状同 GET /rmchm/herbs/{id}/relations） */
function relations(overrides: Partial<RMCHMHerbRelations> = {}): RMCHMHerbRelations {
  return {
    rmchm_id: 'B2684A0E',
    compounds: [
      { name: 'quercetin', mol_id: 'MOL000098', ob: 46.43, dl: 0.28, mw: 302.25 },
      // 数值缺失用 null 表示「数据源没给」，不是 0
      { name: 'kaempferol', mol_id: '', ob: null, dl: null, mw: null },
    ],
    targets: [{ name: 'Apoptosis regulator Bcl-2', tar_id: '', kegg: '' }],
    diseases: [{ name: 'Arthritis', icd10: '' }],
    counts: { compounds: 37, targets: 50, diseases: 50 },
    ...overrides,
  };
}

describe('fetchHerbRelations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('按 herb_id 取明细，数值缺失留空串、计数取 counts', async () => {
    vi.mocked(databaseApi.getRmchmHerbRelations).mockResolvedValue({
      success: true,
      data: relations(),
    });

    const result = await fetchHerbRelations('1929');
    expect(databaseApi.getRmchmHerbRelations).toHaveBeenCalledWith(1929, 20);
    expect(result.catalogRelationCompounds).toEqual([
      {
        catalogCompoundName: 'quercetin',
        catalogCompoundOb: '46.43',
        catalogCompoundDl: '0.28',
        catalogCompoundMw: '302.25',
        catalogCompoundMolId: 'MOL000098',
      },
      {
        catalogCompoundName: 'kaempferol',
        catalogCompoundOb: '',
        catalogCompoundDl: '',
        catalogCompoundMw: '',
        catalogCompoundMolId: '',
      },
    ]);
    expect(result.catalogRelationTargets).toEqual(['Apoptosis regulator Bcl-2']);
    expect(result.catalogRelationDiseases).toEqual(['Arthritis']);
    expect(result.catalogRelationCounts).toEqual({
      catalogRelationCompoundCount: 37,
      catalogRelationTargetCount: 50,
      catalogRelationDiseaseCount: 50,
    });
  });

  it('无明细时返回空数组与全 0 计数，不改写成「无成分」', async () => {
    vi.mocked(databaseApi.getRmchmHerbRelations).mockResolvedValue({
      success: true,
      data: relations({ compounds: [], targets: [], diseases: [], counts: { compounds: 0, targets: 0, diseases: 0 } }),
    });

    const result = await fetchHerbRelations('1351');
    expect(result.catalogRelationCompounds).toEqual([]);
    expect(result.catalogRelationTargets).toEqual([]);
    expect(result.catalogRelationDiseases).toEqual([]);
    expect(result.catalogRelationCounts.catalogRelationCompoundCount).toBe(0);
  });

  it('非法 id 直接返回空结构，不发请求', async () => {
    const result = await fetchHerbRelations('not-a-number');
    expect(databaseApi.getRmchmHerbRelations).not.toHaveBeenCalled();
    expect(result.catalogRelationCompounds).toEqual([]);
  });

  it('明细行形状不对（字符串数组 / 空对象）时不产出该项', async () => {
    // 真实契约是对象数组；若后端改成字符串数组，这里必须直接不产出，
    // 让页面走「暂未收录」提示，而不是把 [object Object] 之类的脏值渲染上线
    vi.mocked(databaseApi.getRmchmHerbRelations).mockResolvedValue({
      success: true,
      data: relations({
        targets: ['Apoptosis regulator Bcl-2'] as unknown as RMCHMHerbRelations['targets'],
        diseases: [{ name: '' }, {} as RMCHMHerbRelations['diseases'][number]],
      }),
    });

    const result = await fetchHerbRelations('1929');
    expect(result.catalogRelationTargets).toEqual([]);
    expect(result.catalogRelationDiseases).toEqual([]);
  });
});

describe('mapHerbRelationsFields', () => {
  it('正常映射出 3 个 table 字段，行内容与顺序跟随接口', () => {
    const fields = mapHerbRelationsFields({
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
    });

    expect(fields.map((field) => field.catalogFieldKey)).toEqual([
      'compounds',
      'targets',
      'diseases',
    ]);
    expect(fields.every((field) => field.catalogFieldGroup === 'research')).toBe(true);
    expect(fields.every((field) => field.catalogFieldKind === 'table')).toBe(true);
    expect(fields[0].catalogFieldTable?.catalogFieldTableHead).toEqual([
      '成分',
      'OB(%)',
      'DL',
      '分子量',
      'Mol ID',
    ]);
    expect(fields[0].catalogFieldTable?.catalogFieldTableRows[0]).toEqual([
      'quercetin',
      '46.43',
      '0.28',
      '302.25',
      'MOL000098',
    ]);
    expect(fields[1].catalogFieldTable?.catalogFieldTableRows).toEqual([
      ['Apoptosis regulator Bcl-2'],
    ]);
    expect(fields[2].catalogFieldTable?.catalogFieldTableRows).toEqual([['Arthritis']]);
  });

  it('数组为空时不产出字段（由页面提示「暂未收录」）', () => {
    const fields = mapHerbRelationsFields({
      catalogRelationCompounds: [],
      catalogRelationTargets: [],
      catalogRelationDiseases: [],
      catalogRelationCounts: {
        catalogRelationCompoundCount: 0,
        catalogRelationTargetCount: 0,
        catalogRelationDiseaseCount: 0,
      },
    });
    expect(fields).toEqual([]);
  });
});

describe('fetchHerbOfficialInfo / mapHerbOfficialFields', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const cfamHerb = (overrides: Record<string, unknown> = {}) => ({
    id: 12,
    name_cn: '甘草',
    is_food_homology: true,
    announcement_id: 'ann_2002_51',
    announcement_source: '卫法监发[2002]51号',
    usage_restriction: '不宜与甘遂同用',
    special_notice: '孕妇慎用',
    pdf_page: 8,
    ...overrides,
  });

  it('按 name_cn 精确匹配，模糊命中的同名药材不能张冠李戴', async () => {
    vi.mocked(databaseApi.searchCfamHerbs).mockResolvedValue({
      items: [cfamHerb({ id: 1, name_cn: '生姜' }), cfamHerb()],
      total: 2,
    } as never);

    const info = await fetchHerbOfficialInfo('甘草');
    expect(info).toEqual({
      catalogOfficialAnnouncement: '卫法监发[2002]51号',
      catalogOfficialAnnouncementId: 'ann_2002_51',
      catalogOfficialPdfPage: '8',
      catalogOfficialUsageRestriction: '不宜与甘遂同用',
      catalogOfficialSpecialNotice: '孕妇慎用',
    });
  });

  it('未命中返回 null，且不产出任何公告字段', async () => {
    vi.mocked(databaseApi.searchCfamHerbs).mockResolvedValue({
      items: [cfamHerb({ name_cn: '生姜' })],
      total: 1,
    } as never);

    const info = await fetchHerbOfficialInfo('甘草');
    expect(info).toBeNull();
    expect(mapHerbOfficialFields(info)).toEqual([]);
  });

  it('三个文本字段按 official 组产出，空值字段不产出', async () => {
    const fields = mapHerbOfficialFields({
      catalogOfficialAnnouncement: '卫法监发[2002]51号',
      catalogOfficialAnnouncementId: '',
      catalogOfficialPdfPage: '',
      catalogOfficialUsageRestriction: '',
      catalogOfficialSpecialNotice: '孕妇慎用',
    });

    expect(fields.map((field) => field.catalogFieldKey)).toEqual([
      'announcement',
      'specialNotice',
    ]);
    expect(fields.every((field) => field.catalogFieldGroup === 'official')).toBe(true);
    expect(fields.every((field) => field.catalogFieldKind === 'text')).toBe(true);
  });

  it('公告文号与原文页码按溯源字段产出，标签标明批次通用', async () => {
    const fields = mapHerbOfficialFields({
      catalogOfficialAnnouncement: '卫法监发[2002]51号',
      catalogOfficialAnnouncementId: 'ann_2002_51',
      catalogOfficialPdfPage: '8',
      catalogOfficialUsageRestriction: '',
      catalogOfficialSpecialNotice: '',
    });

    expect(fields.map((field) => field.catalogFieldKey)).toEqual([
      'announcement',
      'announcementId',
      'pdfPage',
    ]);
    // 数据层标签是中文兜底；页面会用 i18n 覆盖，但必须带「批次通用」
    expect(fields[1].catalogFieldLabel).toContain('批次通用');
    expect(fields[2].catalogFieldLabel).toContain('批次通用');
    expect(fields[1].catalogFieldValue).toBe('ann_2002_51');
    expect(fields[2].catalogFieldValue).toBe('8');
  });
});
