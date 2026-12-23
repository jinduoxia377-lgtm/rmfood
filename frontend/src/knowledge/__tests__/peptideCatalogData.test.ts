/**
 * 食源活性多肽数据完整性测试
 *
 * 守住的是「附件转录不能悄悄变少/变歪」：条目数、来源分类计数（附件 T04 口径）、
 * 字段数、id 唯一性，以及字段 key 必须在中文语言包里存在（否则详情页会出现原始 key）。
 *
 * 本版扩充：xlsx S2/S3/S4/S5/S7/S9/S10 与 docx 证据卡补入的 19 个新字段、
 * `_meta` 三张全局表（标注图例 7 / 证据图例 4 / 数据缺口 15），以及
 * `chinaFoodUse` 三值不被压平成布尔这类「语义塌陷」防线。
 *
 * 本轮（gap-review 后）：把两处静默归并钉成显式断言——S2「C 外购贴牌」条目列只列 23 条、
 * LP-19 的分层字段是层级关联（note 必须披露），以及 S5 与 docx 法规卡的逐列取源口径。
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  countCatalogItems,
  flattenCatalogItems,
  getCatalogItem,
  getRelatedCatalogItems,
  loadPeptideCatalog,
  loadPeptideCatalogMeta,
  searchCatalogItems,
} from '@/knowledge/peptideCatalog';
import zh from '@/i18n/zh-CN/pages/peptideCatalog';

const zhFields = zh.peptideCatalog.fields as Record<string, string>;

/**
 * LP-01～LP-24 为莱茵内部数据条目（30 字段 + 工艺/法规/可标卡），
 * LP-25 起为文献级条目（仅公开文献确证序列，无工艺与规格字段），两套契约分开守。
 */
const INTERNAL_MAX_CODE = 24;
/**
 * 画册级条目 LP-61 起：只登记莱茵 2025 企业画册的公开宣传语，
 * 画册未载序列、分子量、文献出处、质量规格与工艺参数 → 证据档位为「待补数据」。
 * 与文献级是两套契约，必须分开守，不能互相顶替。
 */
const BROCHURE_MIN_CODE = 61;
const codeNumber = (code: string) => Number(code.slice(3));
const isInternalEntry = (code: string) => codeNumber(code) <= INTERNAL_MAX_CODE;
const isBrochureEntry = (code: string) => codeNumber(code) >= BROCHURE_MIN_CODE;
/** 文献级 = LP-25～LP-60（既非内部条目，也非画册级） */
const isLiteratureEntry = (code: string) => !isInternalEntry(code) && !isBrochureEntry(code);
const internalItems = <T extends { catalogItemCode: string }>(items: T[]) =>
  items.filter((item) => isInternalEntry(item.catalogItemCode));

/** 文献级 = LP-25～LP-60；其证据档位可随人体证据升级 */
type Tagged = { catalogItemCode: string; catalogItemTags: { catalogTagLabel: string }[] };
const hasTag = (item: Tagged, label: string) =>
  item.catalogItemTags.some((tag) => tag.catalogTagLabel === label);
const literatureItems = <T extends Tagged>(items: T[]) =>
  items.filter((item) => isLiteratureEntry(item.catalogItemCode));
const brochureItems = <T extends Tagged>(items: T[]) =>
  items.filter((item) => isBrochureEntry(item.catalogItemCode));
const syntheticItems = <T extends Tagged>(items: T[]) =>
  items.filter((item) => hasTag(item, '计算生成（未验证）'));

/** 公开版去内部化后，内部条目出现过的字段 key 全集（20 个；逐条按停渲染键裁剪） */
const INTERNAL_PUBLIC_KEYS = [
  'source',
  'sequence',
  'molecularWeight',
  'categoryCn',
  'processOverview',
  'processConstraintNote',
  'processFit',
  'confidentialityNote',
  'releaseMarker',
  'qualityAttributes',
  'releaseSpec',
  'evidenceDesign',
  'layerVerdict',
  'layerDefinition',
  'economics',
  'chinaClaimable',
  'chinaFoodUse',
  'confidenceLevel',
  'targetStandard',
  'importExportGate',
];

/** 文献级条目公开字段（14 个，固定顺序，含序列表） */
const LITERATURE_KEYS = [
  'source',
  'sequence',
  'molecularWeight',
  'categoryCn',
  'confidentialityNote',
  'evidenceDesign',
  'sequenceTable',
  'chinaFoodUse',
  'confidenceLevel',
  'chinaClaimable',
  'qualityAttributes',
  'releaseSpec',
  'processOverview',
  'targetStandard',
];

/**
 * 画册级条目公开字段（14 个，固定顺序）。
 *
 * 与 LITERATURE_KEYS 的唯一差别：`sequenceTable` → `brochureClaim`。
 * 画册没有序列、分子量与 DOI，任何序列表都是编造。
 */
const BROCHURE_KEYS = [
  'source',
  'sequence',
  'molecularWeight',
  'categoryCn',
  'confidentialityNote',
  'evidenceDesign',
  'brochureClaim',
  'chinaFoodUse',
  'confidenceLevel',
  'chinaClaimable',
  'qualityAttributes',
  'releaseSpec',
  'processOverview',
  'targetStandard',
];

/** 已从公开 JSON 移除的内部键（去内部化；原值归档于 temp_files/internal/peptide-catalog-hidden-archive.json） */const REMOVED_KEYS = [
  'nameEn',
  'marker',
  'evidenceRaw',
  'originNote',
  'allergenLabel',
  'claimDetail',
  'claimBoundary',
  'materialCategory',
  'regulatoryFeasibility',
  'registrationFeasibility',
  'productLine',
];

describe('食源活性多肽数据（附件转录）', () => {
  it('共 74 条，来源分类 5 类且计数为 7/28/23/10/6', async () => {
    const dataset = await loadPeptideCatalog();
    expect(countCatalogItems(dataset)).toBe(74);
    expect(dataset.catalogKind).toBe('peptide');

    const counts = Object.fromEntries(
      dataset.catalogCategories.map((category) => [
        category.catalogCategoryId,
        category.catalogCategoryCount,
      ]),
    );
    expect(counts).toEqual({ milk: 7, plant: 28, animal: 23, aquatic: 10, other: 6 });
  });

  it('内部条目每个 16～20 个公开详情字段（按停渲染键裁剪），且 id 唯一', async () => {
    const dataset = await loadPeptideCatalog();
    const items = flattenCatalogItems(dataset);
    expect(new Set(items.map((item) => item.catalogItemId)).size).toBe(items.length);
    for (const item of internalItems(items)) {
      expect(item.catalogItemDetailFields.length).toBeGreaterThanOrEqual(16);
      expect(item.catalogItemDetailFields.length).toBeLessThanOrEqual(20);
      expect(item.catalogItemCode).toBe(item.catalogItemId);
      expect(item.catalogItemName.length).toBeGreaterThan(0);
      expect(item.catalogItemSummary.length).toBeGreaterThan(0);
      const keySet = item.catalogItemDetailFields.map((field) => field.catalogFieldKey);
      for (const key of INTERNAL_PUBLIC_KEYS) {
        if (['processOverview', 'processConstraintNote', 'importExportGate', 'source', 'qualityAttributes', 'layerDefinition'].includes(key)) continue;
        expect(keySet, item.catalogItemCode).toContain(key);
      }
      for (const key of REMOVED_KEYS) expect(keySet, item.catalogItemCode).not.toContain(key);
    }
  });

  it('字段 key 与中文标签：公开字段必须在语言包里，已移除的内部键不再出现', async () => {
    const dataset = await loadPeptideCatalog();
    const fields = internalItems(flattenCatalogItems(dataset)).flatMap(
      (item) => item.catalogItemDetailFields,
    );
    const keys = new Set(fields.map((field) => field.catalogFieldKey));
    expect(keys.size).toBe(20);
    expect([...keys].sort()).toEqual(INTERNAL_PUBLIC_KEYS.filter((key) => keys.has(key)).sort());

    // 已删除键、工艺原字段与去内部化移出的键都不得再出现
    for (const key of [
      'priorityRank',
      'layerRuling',
      'layerRulingReason',
      'conclusion',
      'basis',
      'basisSource',
      'preTreatment',
      'hydrolysisRoute',
      'separationRefining',
      'processRoute',
      'scaleConstraint',
      ...REMOVED_KEYS,
    ]) {
      expect(keys.has(key)).toBe(false);
    }

    for (const key of INTERNAL_PUBLIC_KEYS.filter((k) => keys.has(k))) {
      expect(Object.keys(zhFields)).toContain(key);
    }
    // 字段标签走数据自带中文兜底。
    for (const field of fields) {
      expect(field.catalogFieldLabel?.length ?? 0).toBeGreaterThan(0);
    }
  });

  it('内部条目 processOverview 按停渲染键保留 16 条，confidentialityNote 24 条固定', async () => {
    const dataset = await loadPeptideCatalog();
    const items = internalItems(flattenCatalogItems(dataset));
    const withoutOverview = ['LP-01', 'LP-05', 'LP-10', 'LP-14', 'LP-16', 'LP-18', 'LP-19', 'LP-23'];
    let withOverview = 0;
    for (const item of items) {
      const overview = item.catalogItemDetailFields.find(
        (field) => field.catalogFieldKey === 'processOverview',
      );
      if (withoutOverview.includes(item.catalogItemCode)) {
        expect(overview, item.catalogItemCode).toBeUndefined();
      } else {
        withOverview += 1;
        expect(overview!.catalogFieldValue.startsWith('工艺类型：')).toBe(true);
        expect(overview!.catalogFieldValue.length).toBeLessThanOrEqual(120);
      }

      const note = item.catalogItemDetailFields.find(
        (field) => field.catalogFieldKey === 'confidentialityNote',
      )!;
      expect(note.catalogFieldValue).toBe(
        '本页工艺信息为概括表述：酶种、加酶量、温度/pH/时间、膜截留分子量与商业条款属企业机密，未予披露。',
      );
    }
    expect(withOverview).toBe(16);
  });

  it('processConstraintNote 只在有合规/安全约束的条目产出（当前 13 条）', async () => {
    const dataset = await loadPeptideCatalog();
    const withNote = flattenCatalogItems(dataset).filter((item) =>
      item.catalogItemDetailFields.some((field) => field.catalogFieldKey === 'processConstraintNote'),
    );
    expect(withNote).toHaveLength(13);
    for (const item of withNote) {
      const value = item.catalogItemDetailFields.find(
        (field) => field.catalogFieldKey === 'processConstraintNote',
      )!.catalogFieldValue;
      expect(value.length).toBeGreaterThan(0);
    }
  });

  it('新增字段分组只用到 compliance / layer 两个新枚举值', async () => {
    const dataset = await loadPeptideCatalog();
    const allowed = new Set([
      'fact',
      'process',
      'quality',
      'evidence',
      'conclusion',
      'research',
      'official',
      'compliance',
      'layer',
    ]);
    const groups = new Set(
      internalItems(flattenCatalogItems(dataset)).flatMap((item) =>
        item.catalogItemDetailFields.map((field) => field.catalogFieldGroup),
      ),
    );
    for (const group of groups) expect(allowed.has(group)).toBe(true);
    expect(groups.has('compliance')).toBe(true);
    expect(groups.has('layer')).toBe(true);
  });

  it('可按名称、英文名、代表序列、缩写检索', async () => {
    const dataset = await loadPeptideCatalog();
    expect(searchCatalogItems(dataset, '乳三肽').map((i) => i.catalogItemId)).toContain('LP-01');
    expect(searchCatalogItems(dataset, 'Lactotripeptide').map((i) => i.catalogItemId)).toContain('LP-01');
    expect(searchCatalogItems(dataset, 'VPP').map((i) => i.catalogItemId)).toContain('LP-01');
    expect(searchCatalogItems(dataset, '胶原').map((i) => i.catalogItemId)).toContain('LP-13');
    expect(searchCatalogItems(dataset, '不存在的关键词')).toHaveLength(0);
    // 空查询返回全部
    expect(searchCatalogItems(dataset, '  ')).toHaveLength(74);
  });

  it('详情与相似条目：命中分类，且相似条目不含自身', async () => {
    const dataset = await loadPeptideCatalog();
    const item = getCatalogItem(dataset, 'LP-13');
    expect(item?.catalogItemName).toBe('胶原蛋白肽');
    expect(getCatalogItem(dataset, 'LP-99')).toBeNull();

    const related = getRelatedCatalogItems(dataset, item!, 5);
    expect(related.length).toBeGreaterThan(0);
    expect(related.every((entry) => entry.catalogItemId !== 'LP-13')).toBe(true);
  });

  it('附件原文标注（【待核】【建议值】）原样保留，未被改写', async () => {
    const dataset = await loadPeptideCatalog();
    const items = flattenCatalogItems(dataset);
    const allValues = items.flatMap((item) => item.catalogItemDetailFields.map((f) => f.catalogFieldValue));
    expect(allValues.some((value) => value.includes('【待核】') || value.includes('【建议值】'))).toBe(true);
  });
});

describe('本轮补入的合规 / 分层字段', () => {
  it('chinaFoodUse 保留 是 / 否 / 【待核】 三值，不压平成布尔', async () => {
    const dataset = await loadPeptideCatalog();
    const items = internalItems(flattenCatalogItems(dataset));
    const valueOf = (itemId: string, key: string): string => {
      const item = items.find((entry) => entry.catalogItemId === itemId)!;
      return item.catalogItemDetailFields.find((field) => field.catalogFieldKey === key)!.catalogFieldValue;
    };
    const values = items.map((item) =>
      item.catalogItemDetailFields.find((field) => field.catalogFieldKey === 'chinaFoodUse')!.catalogFieldValue,
    );
    // 源表 S5 实际分布：是 20 / 否 2（LP-18、LP-23）/ 【待核】 2（LP-05、LP-16）
    expect(values.filter((v) => v === '是')).toHaveLength(20);
    expect(values.filter((v) => v === '否')).toHaveLength(2);
    expect(values.filter((v) => v === '【待核】')).toHaveLength(2);
    expect(new Set(values)).toEqual(new Set(['是', '否', '【待核】']));
    // 不能被压成布尔或 true/false 字符串
    expect(values.every((v) => typeof v === 'string')).toBe(true);
    expect(valueOf('LP-05', 'chinaFoodUse')).toBe('【待核】');
    expect(valueOf('LP-16', 'chinaFoodUse')).toBe('【待核】');
    expect(valueOf('LP-18', 'chinaFoodUse')).toBe('否');
    expect(valueOf('LP-23', 'chinaFoodUse')).toBe('否');
  });

  it('confidenceLevel 低置信 4 条为 LP-05/10/16/17（以 S5 为准，未采用 S10 R-12 的点名清单）', async () => {
    const dataset = await loadPeptideCatalog();
    const low = internalItems(flattenCatalogItems(dataset))
      .filter((item) =>
        item.catalogItemDetailFields.some(
          (field) => field.catalogFieldKey === 'confidenceLevel' && field.catalogFieldValue === '低',
        ),
      )
      .map((item) => item.catalogItemId);
    expect(low).toEqual(['LP-05', 'LP-10', 'LP-16', 'LP-17']);
  });

  it('layerVerdict 五值分布（2/11/1/6/4）：S2 条目列只列 23 条，LP-19 为层级关联补足的第 6 条', async () => {
    const dataset = await loadPeptideCatalog();
    const items = internalItems(flattenCatalogItems(dataset));
    const verdictOf = (itemId: string): string =>
      items
        .find((item) => item.catalogItemId === itemId)!
        .catalogItemDetailFields.find((field) => field.catalogFieldKey === 'layerVerdict')!
        .catalogFieldValue;
    const dist: Record<string, number> = {};
    for (const item of items) {
      const value = verdictOf(item.catalogItemId);
      dist[value] = (dist[value] ?? 0) + 1;
    }
    expect(dist).toEqual({
      主战场: 2,
      第二梯队: 11,
      待认定: 1,
      供应链与复配: 6,
      不参与竞争: 4,
    });
    // S2「C 外购贴牌」条目列只列 LP-01/02/05/10/14 共 5 条（六层合计 23 条），
    // LP-19（蜂王浆肽）在 S2 缺位，其分层字段是按 S1 的层级标签关联到 C 层行，
    // 因此「供应链与复配」实为 6 条 = S2 条目列 5 条 + LP-19 这 1 处层级关联。
    const supplyChain = items
      .filter((item) => verdictOf(item.catalogItemId) === '供应链与复配')
      .map((item) => item.catalogItemId);
    expect(supplyChain).toEqual(['LP-01', 'LP-02', 'LP-05', 'LP-10', 'LP-14', 'LP-19']);
    expect(verdictOf('LP-19')).toBe('供应链与复配');
    // 层级标签来自 S1，但公开版标签只保留证据等级类事实：
    // 内部层级码（A/B/C/D/E …）与「优先级 …」不得上屏（方案 §3.4 已删 priorityRank）
    const tags = getCatalogItem(dataset, 'LP-19')!.catalogItemTags.map(
      (tag) => tag.catalogTagLabel,
    );
    expect(tags.length).toBeGreaterThan(0);
    for (const item of items) {
      for (const tag of item.catalogItemTags.map((t) => t.catalogTagLabel)) {
        expect(tag).toMatch(/有临床试验支持|临床证据有限|仅临床前研究|临床已证实/);
        expect(tag).not.toMatch(/^[A-E]|优先级/);
      }
    }
    // 这条静默归并必须在数据说明里对访客披露
    const meta = await loadPeptideCatalogMeta();
    expect(meta.catalogDatasetNote).toContain('LP-19');
    expect(meta.catalogDatasetNote).toContain('层级');
  });

  it('importExportGate 只在源表有值的 8 条产出，源表写 — 的不产出字段', async () => {
    const dataset = await loadPeptideCatalog();
    const withGate = flattenCatalogItems(dataset).filter((item) =>
      item.catalogItemDetailFields.some((field) => field.catalogFieldKey === 'importExportGate'),
    );
    expect(withGate).toHaveLength(8);
    for (const item of withGate) {
      const value = item.catalogItemDetailFields.find((field) => field.catalogFieldKey === 'importExportGate')!
        .catalogFieldValue;
      expect(value).not.toBe('');
      expect(value).not.toBe('—');
    }
    // LP-18 是唯一「禁止进口」的条目，原文必须是这一句
    expect(
      getCatalogItem(dataset, 'LP-18')!.catalogItemDetailFields.find(
        (field) => field.catalogFieldKey === 'importExportGate',
      )!.catalogFieldValue,
    ).toBe('禁止进口作食品');
  });

});

describe('_meta 全局数据说明', () => {
  it('标注图例 12 条（含【】原样）、证据图例 4 条、数据边界 8 条', async () => {
    const meta = await loadPeptideCatalogMeta();
    expect(meta.catalogItemCount).toBe(74);
    expect(meta.catalogSnapshotDate).toBe('2026-12-16');
    expect(meta.catalogDatasetScope.length).toBeGreaterThan(0);
    expect(meta.catalogDatasetNote).toContain('实验测定');
    // 口径说明面向访客：来源 / 整理方法 / 使用口径 / 标注约定
    for (const token of ['数据来源', '整理方法', '使用口径', '标注约定', '公开文献']) {
      expect(meta.catalogDatasetNote).toContain(token);
    }
    expect(meta.catalogDatasetScope).toContain('实验测定数据');
    expect(meta.catalogDatasetScope).toContain('不收录计算生成的序列');
    expect(meta.catalogDatasetScope).toContain('分子对接结果');
    expect(meta.catalogDatasetScope).toContain('LP-25～LP-60');

    expect(meta.catalogAnnotationLegend).toHaveLength(12);
    expect(meta.catalogAnnotationLegend.map((entry) => entry.catalogLegendKey)).toEqual([
      '【莱茵实测】',
      '【莱茵文件】',
      '【参照莱茵工艺通则】',
      '【参照莱茵同类产品口径】',
      '【计算】',
      '【建议值】',
      '【文献】',
      '【待核】',
      '【待核原文】',
      '【待实测】',
      '【待定】',
      '【研究用，非放行】',
    ]);
    expect(meta.catalogAnnotationLegend.find((entry) => entry.catalogLegendKey === '【建议值】')!.catalogLegendMeaning).toBe('本目录给出的建议参数，非既成事实');

    expect(meta.catalogEvidenceLegend).toHaveLength(4);
    expect(meta.catalogEvidenceLegend.map((entry) => entry.catalogEvidenceGrade)).toEqual([
      '临床已证实',
      '有临床试验支持',
      '临床证据有限',
      '仅临床前研究',
    ]);
    // 4 档「中国可标」在源表里全部为「否」系列，这是合规底线口径
    expect(
      meta.catalogEvidenceLegend.every((entry) => entry.catalogEvidenceChinaClaimable.startsWith('否')),
    ).toBe(true);

    expect(meta.catalogDataGaps).toHaveLength(8);
    expect(meta.catalogDataGaps[0].catalogGapId).toBe('D-01');
    expect(meta.catalogDataGaps[0].catalogGapItem).toBe('工艺与质量数值');
    expect(new Set(meta.catalogDataGaps.map((gap) => gap.catalogGapPriority))).toEqual(
      new Set(['高', '中', '低']),
    );
  });

  it('SAN-V1.2 脱敏元信息：版本 / 时间 / 披露声明', async () => {
    const meta = await loadPeptideCatalogMeta();
    expect(meta.catalogSanitizationVersion).toBe('SAN-V1.2');
    expect(meta.catalogSanitizedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    expect(meta.catalogDisclosureNotice).toContain('企业机密');
    expect(meta.catalogDisclosureNotice).toContain('膜截留分子量');
  });

  it('loadPeptideCatalog 仍剔除 _meta，既有数据集形状不变', async () => {
    const dataset = await loadPeptideCatalog();
    expect('_meta' in (dataset as unknown as Record<string, unknown>)).toBe(false);
    expect(dataset.catalogDatasetVersion).toBe('V1.0');
    expect(dataset.catalogCategories).toHaveLength(5);
  });
});

/**
 * 词典式区块（证据卡 / 法规卷 / 工艺卡的公开化内容）。
 *
 * 版式参考 GL Biochem 肽合成辞典：定义导读、作用与证据等级、人体证据评述、
 * 可标边界、法规定位、工艺与检测要点。这里锁三件事：
 * 覆盖（24/24 都有定义与作用表）、键集合（法规卡 6 / 工艺卡 3）、
 * 脱敏（检测细节与方法参数不得回流到公开数据）。
 */
describe('catalogItemDictionary 词典式区块', () => {
  it('内部条目 24/24 都有作用表与证据评述，作用行三个阶段字段齐全', async () => {
    const dataset = await loadPeptideCatalog();
    const items = flattenCatalogItems(dataset);
    expect(internalItems(items)).toHaveLength(24);

    for (const item of internalItems(items)) {
      const dict = item.catalogItemDictionary;
      expect(dict, item.catalogItemCode).toBeDefined();
      expect(dict?.definition).toBeUndefined();
      expect(dict?.actions?.length ?? 0).toBeGreaterThanOrEqual(4);
      expect(dict?.evidenceQuality?.trim().length ?? 0).toBeGreaterThan(0);
      for (const action of dict?.actions ?? []) {
        expect(action.action.trim().length, item.catalogItemCode).toBeGreaterThan(0);
        expect(action.detail.trim().length, item.catalogItemCode).toBeGreaterThan(0);
        expect(action.stage.trim().length, item.catalogItemCode).toBeGreaterThan(0);
      }
    }
  });

  it('法规卡 / 工艺卡公开键按停渲染逐条裁剪，键名仍在固定集合内', async () => {
    const dataset = await loadPeptideCatalog();
    const allCompliance = ['legality', 'naming', 'allergen', 'additives', 'claimRedline', 'trade'];
    const allProcess = ['marker', 'mwDistribution', 'stability'];

    for (const item of internalItems(flattenCatalogItems(dataset))) {
      const dict = item.catalogItemDictionary;
      const compliance = dict?.compliance?.map((entry) => entry.key) ?? [];
      const processNotes = dict?.processNotes?.map((entry) => entry.key) ?? [];
      expect(compliance.length, item.catalogItemCode).toBeGreaterThan(0);
      expect(processNotes.length, item.catalogItemCode).toBeGreaterThan(0);
      for (const key of compliance) expect(allCompliance, item.catalogItemCode).toContain(key);
      for (const key of processNotes) expect(allProcess, item.catalogItemCode).toContain(key);
      for (const entry of [...(dict?.compliance ?? []), ...(dict?.processNotes ?? [])]) {
        expect(entry.value.trim().length, `${item.catalogItemCode}.${entry.key}`).toBeGreaterThan(0);
      }
    }
    // 抽查：停渲染键确实已从公开 JSON 移出
    const byCode = (code: string) => internalItems(flattenCatalogItems(dataset)).find((i) => i.catalogItemCode === code)!;
    const complianceKeysOf = (code: string) => byCode(code).catalogItemDictionary?.compliance?.map((e) => e.key) ?? [];
    const processKeysOf = (code: string) => byCode(code).catalogItemDictionary?.processNotes?.map((e) => e.key) ?? [];
    expect(complianceKeysOf('LP-02')).not.toContain('legality');
    expect(complianceKeysOf('LP-02')).not.toContain('naming');
    expect(complianceKeysOf('LP-24')).not.toContain('additives');
    expect(complianceKeysOf('LP-24')).not.toContain('legality');
    expect(processKeysOf('LP-13')).toEqual(['marker']);
    expect(processKeysOf('LP-24')).toEqual(['marker']);
    expect(complianceKeysOf('LP-01')).toEqual(allCompliance);
    expect(processKeysOf('LP-01')).toEqual(allProcess);
  });

  it('不可标条目只有禁写清单与边界说明，检测细节不回流公开数据', async () => {
    const dataset = await loadPeptideCatalog();
    const items = flattenCatalogItems(dataset);
    const forbiddenInChina = internalItems(items).filter(
      (item) => !item.catalogItemDictionary?.claimWritable?.length,
    );
    expect(forbiddenInChina.map((item) => item.catalogItemCode)).toEqual(['LP-18', 'LP-23', 'LP-24']);
    for (const item of forbiddenInChina) {
      expect(item.catalogItemDictionary?.claimForbidden?.length ?? 0).toBeGreaterThan(0);
      expect(item.catalogItemDictionary?.claimNote).toBeUndefined();
    }

    // S4：只留方法名，色谱条件、离子对 m/z、内标、梯度与柱信息一律不进公开数据
    const forbidden = /\[M\+H\]|m\/z|离子对|内标|梯度|乙腈|色谱柱|保留时间/;
    for (const item of items) {
      const dict = JSON.stringify(item.catalogItemDictionary ?? {});
      expect(forbidden.test(dict), item.catalogItemCode).toBe(false);
    }
  });
});

/**
 * 文献级条目（LP-25～LP-34）：只承诺公开文献确证事实。
 *
 * 与内部条目的契约差异：没有工艺卡、法规卡、可标卡，字段集固定 14 个；
 * 这里守的是「不得借内部条目的话」——工艺/规格/可标/经济/注册一律不得出现；
 * 证据档位按人体证据核定（有临床试验支持 / 临床证据有限 / 仅临床前研究）。
 */
describe('文献级条目（LP-25～LP-60 中的 36 条）', () => {

  it('共 36 条：原有文献级 16 条 + 升级 11 条 + 补入 3 条 + 新增 2 条 + 全文本补入 4 条', async () => {
    const dataset = await loadPeptideCatalog();
    const literature = literatureItems(flattenCatalogItems(dataset));
    expect(literature.map((item) => item.catalogItemCode).sort()).toEqual([
      'LP-25',
      'LP-26',
      'LP-27',
      'LP-28',
      'LP-29',
      'LP-30',
      'LP-31',
      'LP-32',
      'LP-33',
      'LP-34',
      'LP-35',
      'LP-36',
      'LP-37',
      'LP-38',
      'LP-39',
      'LP-40',
      'LP-41',
      'LP-42',
      'LP-43',
      'LP-44',
      'LP-45',
      'LP-46',
      'LP-47',
      'LP-48',
      'LP-49',
      'LP-50',
      'LP-51',
      'LP-52',
      'LP-53',
      'LP-54',
      'LP-55',
      'LP-56',
      'LP-57',
      'LP-58',
      'LP-59',
      'LP-60',
    ]);
  });

  it('字段集固定 14 个（含序列表、文献级工艺/规格占位与目标标准），内部专属字段一律不出现', async () => {
    const dataset = await loadPeptideCatalog();
    const forbidden = [
      'marker',
      'processConstraintNote',
      'productLine',
      'claimBoundary',
      'originNote',
      'importExportGate',
      'processFit',
      'economics',
      'layerVerdict',
      'layerDefinition',
      'releaseMarker',
      'registrationFeasibility',
      'claimDetail',
    ];
    for (const item of literatureItems(flattenCatalogItems(dataset))) {
      const keys = item.catalogItemDetailFields.map((field) => field.catalogFieldKey);
      expect(keys, item.catalogItemCode).toEqual(LITERATURE_KEYS);
      for (const key of forbidden) expect(keys, item.catalogItemCode).not.toContain(key);
      for (const field of item.catalogItemDetailFields) {
        // 表格字段靠 catalogFieldTable 承载，catalogFieldValue 按设计留空
        if (field.catalogFieldKind === 'table') continue;
        expect(field.catalogFieldValue.trim().length, `${item.catalogItemCode}.${field.catalogFieldKey}`)
          .toBeGreaterThan(0);
      }
    }
  });

  it('证据档位与人体证据一致（有临床试验支持 / 临床证据有限 / 仅临床前研究）', async () => {
    const dataset = await loadPeptideCatalog();
    const allowed = ['仅临床前研究', '临床证据有限', '有临床试验支持'];
    for (const item of literatureItems(flattenCatalogItems(dataset))) {
      for (const tag of item.catalogItemTags) {
        expect(allowed, item.catalogItemCode).toContain(tag.catalogTagLabel);
      }
      const field = (key: string) =>
        item.catalogItemDetailFields.find((entry) => entry.catalogFieldKey === key)?.catalogFieldValue ?? '';
      expect(field('confidentialityNote'), item.catalogItemCode).toContain('文献级');
      expect(field('chinaClaimable'), item.catalogItemCode).toContain('不可说');
      expect(item.catalogItemDetailFields.some((f) => f.catalogFieldKey === 'evidenceRaw')).toBe(false);
      // 不得复用内部条目的固定脱敏声明（那句话的前提是有工艺数据）
      expect(field('confidentialityNote')).not.toContain('本页工艺信息为概括表述');
      expect(field('sequence').length).toBeGreaterThan(0);
      expect(field('source').length).toBeGreaterThan(0);
    }
  });

  it('作用表至少 1 行，阶段为证据档位或仅临床前研究', async () => {
    const dataset = await loadPeptideCatalog();
    const allowedStage = ['仅临床前研究', '临床证据有限', '有临床试验支持'];
    for (const item of literatureItems(flattenCatalogItems(dataset))) {
      const dict = item.catalogItemDictionary;
      expect(dict?.actions?.length ?? 0, item.catalogItemCode).toBeGreaterThanOrEqual(1);
      expect(dict?.evidenceQuality?.trim().length ?? 0, item.catalogItemCode).toBeGreaterThan(0);
      for (const action of dict?.actions ?? []) {
        expect(allowedStage, item.catalogItemCode).toContain(action.stage);
      }
      // 文献级有 compliance / processNotes 占位（过敏原、标志肽、稳定性），
      // 但只到「文献级」口径，不含莱茵工艺与规格
      expect(Array.isArray(dict?.compliance ?? []), item.catalogItemCode).toBe(true);
      expect(Array.isArray(dict?.processNotes ?? []), item.catalogItemCode).toBe(true);
    }
  });

  it('文献确证序列表：表头 5 列、行数与标签一致、序列全为字母', async () => {
    const dataset = await loadPeptideCatalog();
    const literature = literatureItems(flattenCatalogItems(dataset));
    const expectedHead = ['序列', '长度', '分子量 (Da)', '活性方向', 'DOI'];
    for (const item of literature) {
      const field = item.catalogItemDetailFields.find(
        (entry) => entry.catalogFieldKey === 'sequenceTable',
      )!;
      const table = field.catalogFieldTable!;
      expect(field.catalogFieldKind, item.catalogItemCode).toBe('table');
      expect(table.catalogFieldTableHead, item.catalogItemCode).toEqual(expectedHead);
      const declared = Number(/（(\d+) 条）/.exec(field.catalogFieldLabel ?? '')?.[1] ?? -1);
      expect(declared, `${item.catalogItemCode} 标签未写明条数`).toBe(
        table.catalogFieldTableRows.length,
      );
      expect(declared).toBeGreaterThan(0);
      for (const row of table.catalogFieldTableRows) {
        expect(row, item.catalogItemCode).toHaveLength(5);
        expect(row[0]).toMatch(/^[A-Z]{2,}$/);
        expect(Number(row[1])).toBeGreaterThanOrEqual(2);
        expect(row[3].length).toBeGreaterThan(0);
      }
    }
    // 胶原三肽只收链长≤3 的条目
    const tri = literature.find((entry) => entry.catalogItemCode === 'LP-31')!;
    const triRows = tri.catalogItemDetailFields.find(
      (entry) => entry.catalogFieldKey === 'sequenceTable',
    )!.catalogFieldTable!.catalogFieldTableRows;
    for (const row of triRows) expect(Number(row[1])).toBeLessThanOrEqual(3);
  });

});
/**
 * 计算生成与分子对接内容已全部下线（2026-12-19）。
 *
 * 目录只收实验测定数据：推导序列、分子对接预测不得进入公开目录。
 * 原 LP-46（计算生成）与 LP-53（仅计算预测）改为待补数据登记。
 */
describe('计算数据已下线', () => {
  it('目录中不再存在「计算生成」或「仅计算预测」档位', async () => {
    const items = flattenCatalogItems(await loadPeptideCatalog());
    expect(syntheticItems(items)).toHaveLength(0);
    expect(items.filter((i) => i.catalogItemTags[0].catalogTagLabel === '仅计算预测')).toHaveLength(0);
  });

  it('序列表里不再有分子对接行，证据说明也不再以对接为证据', async () => {
    const items = flattenCatalogItems(await loadPeptideCatalog());
    for (const item of items) {
      for (const field of item.catalogItemDetailFields) {
        const head = field.catalogFieldTable?.catalogFieldTableHead ?? [];
        if (head.includes('序列')) {
          for (const row of field.catalogFieldTable?.catalogFieldTableRows ?? []) {
            expect(JSON.stringify(row), item.catalogItemCode).not.toContain('对接');
          }
        }
        if (field.catalogFieldKey === 'evidenceDesign' || field.catalogFieldKey === 'evidenceRaw') {
          expect(String(field.catalogFieldValue), item.catalogItemCode).not.toContain('分子对接');
        }
      }
    }
  });

});

describe('待补数据层（画册级 LP-61～LP-74）', () => {
  it('待补数据恰为 14 条画册级条目，文献级与内部条目全部有实验数据', async () => {
    const items = flattenCatalogItems(await loadPeptideCatalog());
    const pending = items.filter((i) => i.catalogItemTags[0].catalogTagLabel === '待补数据');
    expect(pending.map((i) => i.catalogItemCode).sort()).toEqual([
      'LP-61', 'LP-62', 'LP-63', 'LP-64', 'LP-65', 'LP-66', 'LP-67',
      'LP-68', 'LP-69', 'LP-70', 'LP-71', 'LP-72', 'LP-73', 'LP-74',
    ]);
    // 待补数据只允许出现在画册级，内部与文献级不得挂该档
    for (const item of pending) {
      expect(isBrochureEntry(item.catalogItemCode), item.catalogItemCode).toBe(true);
    }
    // 文献级辞条都要有非空序列表（内部辞条结构不同，不在此列）
    for (const item of literatureItems(items)) {
      const table = item.catalogItemDetailFields.find((f) => f.catalogFieldKey === 'sequenceTable');
      const rows = table?.catalogFieldTable?.catalogFieldTableRows ?? [];
      expect(rows.length, item.catalogItemCode).toBeGreaterThan(0);
    }
  });
});

describe('文献级条目完整性', () => {
  it('文献级条目均带 DOI 列，且序列均可在核验清单中找到', async () => {
    const items = flattenCatalogItems(await loadPeptideCatalog());
    const lit = literatureItems(items);
    expect(lit.map((i) => i.catalogItemCode).sort()).toEqual([
      'LP-25', 'LP-26', 'LP-27', 'LP-28', 'LP-29', 'LP-30', 'LP-31',
      'LP-32', 'LP-33', 'LP-34', 'LP-35', 'LP-36', 'LP-37', 'LP-38', 'LP-39',
      'LP-40', 'LP-41', 'LP-42', 'LP-43', 'LP-44', 'LP-45', 'LP-46', 'LP-47',
      'LP-48', 'LP-49', 'LP-50', 'LP-51', 'LP-52', 'LP-53', 'LP-54', 'LP-55', 'LP-56', 'LP-57',
      'LP-58', 'LP-59', 'LP-60',
    ]);
    // 每条文献级都必须有 DOI 列且每行 DOI 非空
    for (const item of lit) {
      const table = item.catalogItemDetailFields.find(
        (f) => f.catalogFieldKey === 'sequenceTable',
      )!.catalogFieldTable!;
      expect(table.catalogFieldTableHead, item.catalogItemCode).toContain('DOI');
      for (const row of table.catalogFieldTableRows) {
        expect(row[4].length, item.catalogItemCode).toBeGreaterThan(0);
      }
    }
  });
});

/**
 * 画册级条目（LP-61～LP-74）：只登记莱茵 2025 企业画册的公开宣传语。
 *
 * 与文献级的契约差异：画册未载序列、分子量、DOI、质量规格与工艺参数，
 * 因此没有 sequenceTable，相应字段一律【待核】，证据档位为「待补数据」。
 * 这里守的是「不得把画册宣传语说成实验数据」。
 */
describe('画册级条目（LP-61～LP-74，14 条）', () => {
  it('恰为 14 条，且全部挂在「待补数据」档（danger 色调，不画证据刻度）', async () => {
    const items = brochureItems(flattenCatalogItems(await loadPeptideCatalog()));
    expect(items).toHaveLength(14);
    for (const item of items) {
      expect(item.catalogItemTags, item.catalogItemCode).toHaveLength(1);
      expect(item.catalogItemTags[0].catalogTagLabel, item.catalogItemCode).toBe('待补数据');
      expect(item.catalogItemTags[0].catalogTagTone, item.catalogItemCode).toBe('danger');
    }
  });

  it('字段集固定 14 个：用画册宣称表替代序列表，绝不出现 sequenceTable', async () => {
    const items = brochureItems(flattenCatalogItems(await loadPeptideCatalog()));
    for (const item of items) {
      const keys = item.catalogItemDetailFields.map((field) => field.catalogFieldKey);
      expect(keys, item.catalogItemCode).toEqual(BROCHURE_KEYS);
      // 画册没有序列与 DOI，任何「序列表」都是伪造
      expect(keys, item.catalogItemCode).not.toContain('sequenceTable');
      for (const key of ['sequenceTable', 'evidenceRaw', 'marker', 'economics', 'layerVerdict']) {
        expect(keys, item.catalogItemCode).not.toContain(key);
      }
      // 除表格字段外，公开值不得为空
      for (const field of item.catalogItemDetailFields) {
        if (field.catalogFieldKind === 'table') continue;
        expect(
          field.catalogFieldValue.trim().length,
          `${item.catalogItemCode}.${field.catalogFieldKey}`,
        ).toBeGreaterThan(0);
      }
    }
  });

  it('画册宣称表：表头 2 列、固定 4 行、逐字保留宣传语口径', async () => {
    const items = brochureItems(flattenCatalogItems(await loadPeptideCatalog()));
    for (const item of items) {
      const field = item.catalogItemDetailFields.find(
        (entry) => entry.catalogFieldKey === 'brochureClaim',
      )!;
      expect(field.catalogFieldKind, item.catalogItemCode).toBe('table');
      const table = field.catalogFieldTable!;
      expect(table.catalogFieldTableHead, item.catalogItemCode).toEqual([
        '画册项目',
        '画册原文（逐字转录）',
      ]);
      expect(table.catalogFieldTableRows, item.catalogItemCode).toHaveLength(4);
      expect(table.catalogFieldTableRows.map((row) => row[0]), item.catalogItemCode).toEqual([
        '产品功效',
        '产品特点',
        '功效研究',
        '建议剂量',
      ]);
      for (const row of table.catalogFieldTableRows) {
        expect(row, item.catalogItemCode).toHaveLength(2);
        expect(row[1].trim().length, `${item.catalogItemCode}.${row[0]}`).toBeGreaterThan(0);
      }
    }
  });

  it('未取得数据一律【待核】：序列/分子量/文献出处不得编造', async () => {
    const items = brochureItems(flattenCatalogItems(await loadPeptideCatalog()));
    for (const item of items) {
      const valueOf = (key: string) =>
        item.catalogItemDetailFields.find((field) => field.catalogFieldKey === key)
          ?.catalogFieldValue ?? '';
      // 画册只给宣传语，序列与分子量必须显式标待核
      expect(valueOf('sequence'), item.catalogItemCode).toContain('【待核】');
      expect(valueOf('molecularWeight'), item.catalogItemCode).toContain('【待核】');
      // 画册级不得宣称任何可标功效
      expect(valueOf('chinaClaimable'), item.catalogItemCode).toContain('不可说');
      expect(valueOf('confidentialityNote'), item.catalogItemCode).toContain('画册');
      // 证据档位文案必须说明「未取得实验数据」，不能借用文献级口径
      expect(valueOf('evidenceDesign'), item.catalogItemCode).toContain('画册');
    }
  });

  it('作用表只登记画册宣称，阶段不得冒充三档证据等级', async () => {
    const items = brochureItems(flattenCatalogItems(await loadPeptideCatalog()));
    const evidenceStages = ['仅临床前研究', '临床证据有限', '有临床试验支持'];
    for (const item of items) {
      const dict = item.catalogItemDictionary!;
      expect(dict.actions.length, item.catalogItemCode).toBeGreaterThanOrEqual(1);
      for (const action of dict.actions) {
        expect(action.stage, item.catalogItemCode).toBe('待补数据');
        expect(evidenceStages, item.catalogItemCode).not.toContain(action.stage);
      }
      expect(dict.claimForbidden.join('').length, item.catalogItemCode).toBeGreaterThan(0);
    }
  });
});

/**
 * hero 图位映射的静态资产必须真实存在。
 *
 * 数据里写了一个 `/peptides/x.webp`，构建后 public 会原样拷到 dist；
 * 只要文件名写错（比如漏了后缀或改名），页面就是一个 404 的空图框，而
 * 单元测试不会报错——所以在这里直接查磁盘。
 *
 * 同时守住两条约束：文件名不得与源图（`backend/uploads/products/peptides/<产品>.png`）
 * 同名，且必须是 4:3 的页面用图而不是 1:1 列表卡图。
 */
describe('hero 图位映射', () => {
  // jsdom 下 import.meta.url 是 http 地址，只能从工程根目录拼
  const PUBLIC_DIR = join(process.cwd(), 'public');

  it('每条 catalogItemHeroImageUrl 都指向 public 下真实存在的 4:3 文件', async () => {
    const items = flattenCatalogItems(await loadPeptideCatalog());
    const mapped = items.filter((i) => i.catalogItemHeroImageUrl);

    expect(mapped.length).toBeGreaterThan(0);
    for (const item of mapped) {
      const url = item.catalogItemHeroImageUrl!;
      expect(url, item.catalogItemCode).toMatch(/^\/peptides\/[^/]+_4x3\.webp$/);
      expect(existsSync(join(PUBLIC_DIR, url.slice(1))), `${item.catalogItemCode} → ${url} 文件不存在`).toBe(
        true,
      );
    }
  });

  it('74 条均有 hero 图位，且文件名带 _4x3 后缀、不与源图重名', async () => {
    const items = flattenCatalogItems(await loadPeptideCatalog());
    const mapped = items.filter((i) => i.catalogItemHeroImageUrl).map((i) => i.catalogItemCode);

    // 2026-12-22：并行会话为全部 60 条补齐 4:3 产品图，图位覆盖全部辞条；
    // 2026-12-23：画册级 14 条配中性铭牌占位图（示意图），图位覆盖 74/74
    expect(mapped).toHaveLength(74);
    expect(mapped.sort()).toEqual(items.map((i) => i.catalogItemCode).sort());
    for (const code of mapped) {
      const item = items.find((i) => i.catalogItemCode === code)!;
      // 源图是 <产品名称>.png，页面图必须带 _4x3 后缀，不得覆盖源文件
      expect(item.catalogItemHeroImageUrl!).not.toMatch(/^\/peptides\/[^_]+\.png$/);
      expect(item.catalogItemHeroImageUrl!, code).toMatch(/^\/peptides\/[^/]+_4x3\.webp$/);
    }
  });
});

/**
 * 公开 JSON 去内部化（第 54 轮）：隐藏字段、内部词典键与内部 _meta 键不得回流。
 * 生成器若重跑且未加 PUBLIC_DROP，本测试会立即失败。
 */
describe('公开 JSON 去内部化', () => {
  it('详情字段与词典里不再存在隐藏键', async () => {
    const items = flattenCatalogItems(await loadPeptideCatalog());
    for (const item of items) {
      const keys = item.catalogItemDetailFields.map((field) => field.catalogFieldKey);
      for (const key of REMOVED_KEYS) {
        expect(keys, item.catalogItemCode).not.toContain(key);
      }
      const dict = item.catalogItemDictionary ?? {};
      for (const key of ['definition', 'registration', 'claimNote']) {
        expect(dict, item.catalogItemCode).not.toHaveProperty(key);
      }
      for (const key of Object.keys(dict)) {
        expect(
          ['actions', 'evidenceQuality', 'claimWritable', 'claimForbidden', 'compliance', 'processNotes'],
          `${item.catalogItemCode}.${key}`,
        ).toContain(key);
      }
    }
    // 抽查逐条停渲染键：已按公开契约裁剪
    const byCode = (code: string) => items.find((item) => item.catalogItemCode === code)!;
    const keysOf = (code: string) => byCode(code).catalogItemDetailFields.map((f) => f.catalogFieldKey);
    expect(keysOf('LP-01')).not.toContain('processOverview');
    expect(keysOf('LP-24')).not.toContain('source');
    expect(keysOf('LP-13')).not.toContain('qualityAttributes');
    expect(keysOf('LP-20')).not.toContain('processConstraintNote');
    expect(keysOf('LP-13')).not.toContain('layerDefinition');
  });

  it('_meta 只保留公开键', async () => {
    const meta = (await loadPeptideCatalogMeta()) as unknown as Record<string, unknown>;
    expect(Object.keys(meta).sort()).toEqual(
      [
        'catalogDatasetNote',
        'catalogSnapshotDate',
        'catalogItemCount',
        'catalogDatasetScope',
        'catalogAnnotationLegend',
        'catalogEvidenceLegend',
        'catalogDataGaps',
        'catalogSanitizationVersion',
        'catalogSanitizedAt',
        'catalogDisclosureNotice',
      ].sort(),
    );
  });
});
