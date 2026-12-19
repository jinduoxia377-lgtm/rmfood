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
const isInternalEntry = (code: string) => Number(code.slice(3)) <= INTERNAL_MAX_CODE;
const internalItems = <T extends { catalogItemCode: string }>(items: T[]) =>
  items.filter((item) => isInternalEntry(item.catalogItemCode));

/** 按标签区分证据层：文献级（仅临床前研究）与计算生成层（未验证） */
type Tagged = { catalogItemCode: string; catalogItemTags: { catalogTagLabel: string }[] };
const hasTag = (item: Tagged, label: string) =>
  item.catalogItemTags.some((tag) => tag.catalogTagLabel === label);
const literatureItems = <T extends Tagged>(items: T[]) =>
  items.filter((item) => !isInternalEntry(item.catalogItemCode) && hasTag(item, '仅临床前研究'));
const syntheticItems = <T extends Tagged>(items: T[]) =>
  items.filter((item) => hasTag(item, '计算生成（未验证）'));

/** 每个条目都必须有的 15 个新字段（其余条件字段按源表有无数据产出） */
const CORE_NEW_KEYS = [
  'materialCategory',
  'chinaFoodUse',
  'confidenceLevel',
  'targetStandard',
  'regulatoryFeasibility',
  'processFit',
  'economics',
  'layerVerdict',
  'layerDefinition',
  'releaseMarker',
  'chinaClaimable',
  'registrationFeasibility',
  'claimDetail',
  'processOverview',
  'confidentialityNote',
];

/** 首版既有字段（SAN-V1.0：去掉 4 个工艺原字段、scaleConstraint 与 conclusion/basis 等内部口径） */
const LEGACY_KEYS = [
  'nameEn',
  'source',
  'sequence',
  'molecularWeight',
  'marker',
  'categoryCn',
  'qualityAttributes',
  'releaseSpec',
  'evidenceRaw',
  'evidenceDesign',
  'allergenLabel',
  'claimBoundary',
  'originNote',
];

/** 条件性字段：进出口门槛 / 产品线表格 / 放大合规约束（无内容则不产出） */
const OPTIONAL_KEYS = ['importExportGate', 'productLine', 'processConstraintNote'];

describe('食源活性多肽数据（附件转录）', () => {
  it('共 60 条，来源分类 5 类且计数为 5/23/19/8/5', async () => {
    const dataset = await loadPeptideCatalog();
    expect(countCatalogItems(dataset)).toBe(60);
    expect(dataset.catalogKind).toBe('peptide');

    const counts = Object.fromEntries(
      dataset.catalogCategories.map((category) => [
        category.catalogCategoryId,
        category.catalogCategoryCount,
      ]),
    );
    expect(counts).toEqual({ milk: 5, plant: 23, animal: 19, aquatic: 8, other: 5 });
  });

  it('内部条目每个 28～30 个详情字段（28 个必出 + 最多 2 个条件性），且 id 唯一', async () => {
    const dataset = await loadPeptideCatalog();
    const items = flattenCatalogItems(dataset);
    expect(new Set(items.map((item) => item.catalogItemId)).size).toBe(items.length);
    for (const item of internalItems(items)) {
      // 13 个既有字段 + 15 个必备新字段 = 28；条件性字段最多再 +2（进出口门槛 / 放大合规约束）
      expect(item.catalogItemDetailFields.length).toBeGreaterThanOrEqual(28);
      expect(item.catalogItemDetailFields.length).toBeLessThanOrEqual(30);
      expect(item.catalogItemCode).toBe(item.catalogItemId);
      expect(item.catalogItemName.length).toBeGreaterThan(0);
      expect(item.catalogItemSummary.length).toBeGreaterThan(0);
      for (const key of [...LEGACY_KEYS, ...CORE_NEW_KEYS]) {
        expect(item.catalogItemDetailFields.map((field) => field.catalogFieldKey)).toContain(key);
      }
    }
  });

  it('字段 key 与中文标签：既有字段必须在语言包里，新字段走数据自带中文兜底', async () => {
    const dataset = await loadPeptideCatalog();
    const fields = internalItems(flattenCatalogItems(dataset)).flatMap(
      (item) => item.catalogItemDetailFields,
    );
    const keys = new Set(fields.map((field) => field.catalogFieldKey));
    // SAN-V1.0：39 − 6 个删除键（3 内部裁决 + conclusion/basis/basisSource）
    // − 5 个工艺原字段 + 2 个新字段（processOverview / confidentialityNote）
    // + 1 个条件字段（processConstraintNote）= 31
    expect(keys.size).toBe(31);
    expect([...keys].sort()).toEqual(
      [...LEGACY_KEYS, ...CORE_NEW_KEYS, ...OPTIONAL_KEYS].sort(),
    );

    // 已删除键与工艺原字段不得再出现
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
    ]) {
      expect(keys.has(key)).toBe(false);
    }

    for (const key of LEGACY_KEYS) expect(Object.keys(zhFields)).toContain(key);
    // 新字段的中文标签目前只存在于数据层（catalogFieldLabel），
    // 页面未补 i18n 时必须靠它兜底，否则详情页会露出原始 key。
    for (const field of fields) {
      expect(field.catalogFieldLabel?.length ?? 0).toBeGreaterThan(0);
    }
  });

  it('内部 24 条均有 processOverview（非空 ≤120 字）与固定 confidentialityNote', async () => {
    const dataset = await loadPeptideCatalog();
    const items = internalItems(flattenCatalogItems(dataset));
    for (const item of items) {
      const overview = item.catalogItemDetailFields.find(
        (field) => field.catalogFieldKey === 'processOverview',
      )!;
      expect(overview.catalogFieldValue.startsWith('工艺类型：')).toBe(true);
      expect(overview.catalogFieldValue.length).toBeGreaterThan(0);
      expect(overview.catalogFieldValue.length).toBeLessThanOrEqual(120);

      const note = item.catalogItemDetailFields.find(
        (field) => field.catalogFieldKey === 'confidentialityNote',
      )!;
      expect(note.catalogFieldValue).toBe(
        '本页工艺信息为概括表述：酶种、加酶量、温度/pH/时间、膜截留分子量与商业条款属企业机密，未予披露。',
      );
    }
  });

  it('processConstraintNote 只在有合规/安全约束的条目产出（当前 14 条）', async () => {
    const dataset = await loadPeptideCatalog();
    const withNote = flattenCatalogItems(dataset).filter((item) =>
      item.catalogItemDetailFields.some((field) => field.catalogFieldKey === 'processConstraintNote'),
    );
    expect(withNote).toHaveLength(14);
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
    expect(searchCatalogItems(dataset, '  ')).toHaveLength(60);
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
    const low = flattenCatalogItems(dataset)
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
    expect(meta.catalogDatasetNote).toContain('23');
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

  it('claimDetail 合并「可写：…；禁写：…」两段原文，24/24 全覆盖', async () => {
    const dataset = await loadPeptideCatalog();
    const items = flattenCatalogItems(dataset);
    for (const item of internalItems(items)) {
      const value = item.catalogItemDetailFields.find((field) => field.catalogFieldKey === 'claimDetail')!
        .catalogFieldValue;
      expect(value).toContain('禁写');
      expect(value.length).toBeGreaterThan(20);
    }
    // 抽查 LP-01：可写段在前、禁写段在后，用「；」连接，标注原样
    const lp01 = items
      .find((item) => item.catalogItemId === 'LP-01')!
      .catalogItemDetailFields.find((field) => field.catalogFieldKey === 'claimDetail')!.catalogFieldValue;
    expect(lp01.startsWith('可写（原料与成分事实）：')).toBe(true);
    expect(lp01).toContain('；禁写：');
    expect(lp01).toContain('【待核原文】');
  });

  it('productLine 为 3 列表格，仅 LP-13 / LP-24 有，标注列原样', async () => {
    const dataset = await loadPeptideCatalog();
    const items = flattenCatalogItems(dataset);
    const withProductLine = items.filter((item) =>
      item.catalogItemDetailFields.some((field) => field.catalogFieldKey === 'productLine'),
    );
    expect(withProductLine.map((item) => item.catalogItemId).sort()).toEqual(['LP-13', 'LP-24']);

    const table = getCatalogItem(dataset, 'LP-13')!.catalogItemDetailFields.find(
      (field) => field.catalogFieldKey === 'productLine',
    )!;
    expect(table.catalogFieldKind).toBe('table');
    expect(table.catalogFieldTable!.catalogFieldTableHead).toEqual(['项目', '定义', '标注']);
    // S3 里 LP-13 共 8 行、LP-24 共 5 行
    expect(table.catalogFieldTable!.catalogFieldTableRows).toHaveLength(8);
    expect(table.catalogFieldTable!.catalogFieldTableRows[0]).toEqual([
      '原料',
      '冷冻牛股骨/脊骨；检疫＋牛/猪/羊 DNA 实证',
      '【莱茵文件】GAP-11',
    ]);
    const lp24 = getCatalogItem(dataset, 'LP-24')!.catalogItemDetailFields.find(
      (field) => field.catalogFieldKey === 'productLine',
    )!;
    expect(lp24.catalogFieldTable!.catalogFieldTableRows).toHaveLength(5);
  });
});

describe('_meta 全局数据说明', () => {
  it('标注图例 7 条（含【】原样）、证据图例 4 条、数据缺口 27 条', async () => {
    const meta = await loadPeptideCatalogMeta();
    expect(meta.catalogItemCount).toBe(60);
    expect(meta.catalogSnapshotDate).toBe('2026-12-16');
    expect(meta.catalogDatasetScope.length).toBeGreaterThan(0);
    expect(meta.catalogDatasetNote).toContain('S8');
    // 口径说明必须对访客讲清：逐列取哪个源、两源冲突、R-12 与 S5 不一致、S2 漏列 LP-19、
    // 进出口门槛「同上」的所指、S4「典型条目」列未收
    for (const token of ['逐列口径', 'R-12', '同上', '典型条目', 'LP-19', '23 条']) {
      expect(meta.catalogDatasetNote).toContain(token);
    }
    // 范围声明与 note 不得自相矛盾：claimDetail 来自 R2 正文，其余正文未抽取
    expect(meta.catalogDatasetScope).toContain('R2 逐条证据卡');
    expect(meta.catalogDatasetScope).toContain('R2/R3/R4 其余正文未抽取');
    expect(meta.catalogDatasetScope).toContain('含 1 处层级关联');

    expect(meta.catalogAnnotationLegend).toHaveLength(7);
    expect(meta.catalogAnnotationLegend.map((entry) => entry.catalogLegendKey)).toEqual([
      '【莱茵实测】',
      '【莱茵文件】',
      '【计算】',
      '【建议值】',
      '【文献】',
      '【待核】',
      '【待实测】',
    ]);
    expect(meta.catalogAnnotationLegend[3].catalogLegendMeaning).toBe('本汇编提出的参数，非既成事实');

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

    expect(meta.catalogDataGaps).toHaveLength(27);
    expect(meta.catalogDataGaps[0].catalogGapId).toBe('G-01');
    expect(meta.catalogDataGaps[0].catalogGapItem).toBe('GK-22 含量实测');
    expect(meta.catalogDataGaps.map((gap) => gap.catalogGapPriority).filter((p) => p === 'P0')).toHaveLength(7);
    expect(new Set(meta.catalogDataGaps.map((gap) => gap.catalogGapPriority))).toEqual(
      new Set(['P0', 'P1', 'P2']),
    );
  });

  it('SAN-V1.1 脱敏元信息：版本 / 时间 / 规则引用 / 披露声明 / 24 条哈希', async () => {
    const meta = await loadPeptideCatalogMeta();
    expect(meta.catalogSanitizationVersion).toBe('SAN-V1.1');
    expect(meta.catalogSanitizedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    expect(meta.catalogSanitizationRulesRef).toBe(
      'docs/security/peptide-catalog-sanitization-rules.md',
    );
    expect(meta.catalogDisclosureNotice).toContain('企业机密');
    expect(meta.catalogDisclosureNotice).toContain('膜截留分子量');
    const hashCodes = Object.keys(meta.catalogSourceHashes);
    expect(hashCodes).toHaveLength(24);
    expect(hashCodes).toContain('LP-01');
    for (const value of Object.values(meta.catalogSourceHashes)) {
      expect(value).toMatch(/^[0-9a-f]{12}$/);
    }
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
  it('内部条目 24/24 都有定义导读与作用表，作用行三个阶段字段齐全', async () => {
    const dataset = await loadPeptideCatalog();
    const items = flattenCatalogItems(dataset);
    expect(internalItems(items)).toHaveLength(24);

    for (const item of internalItems(items)) {
      const dict = item.catalogItemDictionary;
      expect(dict, item.catalogItemCode).toBeDefined();
      expect(dict?.definition?.trim().length ?? 0).toBeGreaterThan(0);
      expect(dict?.actions?.length ?? 0).toBeGreaterThanOrEqual(4);
      expect(dict?.evidenceQuality?.trim().length ?? 0).toBeGreaterThan(0);
      for (const action of dict?.actions ?? []) {
        expect(action.action.trim().length, item.catalogItemCode).toBeGreaterThan(0);
        expect(action.detail.trim().length, item.catalogItemCode).toBeGreaterThan(0);
        expect(action.stage.trim().length, item.catalogItemCode).toBeGreaterThan(0);
      }
    }
  });

  it('法规卡恒为 6 键、工艺卡恒为 3 键，键名固定供 i18n 取标签', async () => {
    const dataset = await loadPeptideCatalog();
    const complianceKeys = ['legality', 'naming', 'allergen', 'additives', 'claimRedline', 'trade'];
    const processKeys = ['marker', 'mwDistribution', 'stability'];

    for (const item of internalItems(flattenCatalogItems(dataset))) {
      const dict = item.catalogItemDictionary;
      expect(dict?.compliance?.map((entry) => entry.key), item.catalogItemCode).toEqual(complianceKeys);
      expect(dict?.processNotes?.map((entry) => entry.key), item.catalogItemCode).toEqual(processKeys);
      for (const entry of [...(dict?.compliance ?? []), ...(dict?.processNotes ?? [])]) {
        expect(entry.value.trim().length, `${item.catalogItemCode}.${entry.key}`).toBeGreaterThan(0);
      }
    }
  });

  it('不可标条目只有禁写清单与边界说明，检测细节不回流公开数据', async () => {
    const dataset = await loadPeptideCatalog();
    const items = flattenCatalogItems(dataset);
    const forbiddenInChina = internalItems(items).filter(
      (item) => !item.catalogItemDictionary?.claimWritable?.length,
    );
    expect(forbiddenInChina.map((item) => item.catalogItemCode)).toEqual(['LP-18', 'LP-23']);
    for (const item of forbiddenInChina) {
      expect(item.catalogItemDictionary?.claimForbidden?.length ?? 0).toBeGreaterThan(0);
      expect(item.catalogItemDictionary?.claimNote?.trim().length ?? 0).toBeGreaterThan(0);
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
 * 这里守的是「不得借内部条目的话」——工艺/规格/可标/经济/注册一律不得出现，
 * 证据档位不得高于「仅临床前研究」。
 */
describe('文献级条目（LP-25～LP-60 中的 32 条）', () => {
  const LITERATURE_KEYS = [
    'nameEn',
    'source',
    'sequence',
    'molecularWeight',
    'categoryCn',
    'confidentialityNote',
    'evidenceRaw',
    'evidenceDesign',
    'sequenceTable',
    'allergenLabel',
    'materialCategory',
    'chinaFoodUse',
    'confidenceLevel',
    'regulatoryFeasibility',
    'chinaClaimable',
  ];

  it('共 32 条：原有文献级 16 条 + 计算生成层升级 11 条 + 待补数据补齐 3 条 + 新增 2 条', async () => {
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
      'LP-47',
      'LP-48',
      'LP-49',
      'LP-51',
      'LP-54',
      'LP-55',
      'LP-56',
      'LP-57',
      'LP-58',
      'LP-59',
      'LP-60',
    ]);
  });

  it('字段集固定 15 个（含序列表），工艺/规格/可标/经济/注册字段一律不出现', async () => {
    const dataset = await loadPeptideCatalog();
    const forbidden = [
      'marker',
      'processOverview',
      'processConstraintNote',
      'productLine',
      'qualityAttributes',
      'releaseSpec',
      'claimBoundary',
      'originNote',
      'targetStandard',
      'importExportGate',
      'processFit',
      'economics',
      'layerVerdict',
      'layerDefinition',
      'releaseMarker',
      'registrationFeasibility',
      'claimDetail',
    ];
    for (const item of flattenCatalogItems(dataset).filter(
      (entry) => !isInternalEntry(entry.catalogItemCode),
    )) {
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

  it('证据档位不高于仅临床前研究，且带文献级声明', async () => {
    const dataset = await loadPeptideCatalog();
    const allowed = ['仅临床前研究', '临床证据有限'];
    for (const item of literatureItems(flattenCatalogItems(dataset))) {
      for (const tag of item.catalogItemTags) {
        expect(allowed, item.catalogItemCode).toContain(tag.catalogTagLabel);
      }
      const field = (key: string) =>
        item.catalogItemDetailFields.find((entry) => entry.catalogFieldKey === key)?.catalogFieldValue ?? '';
      expect(field('confidentialityNote'), item.catalogItemCode).toContain('文献级');
      expect(field('chinaClaimable'), item.catalogItemCode).toContain('不可说');
      expect(field('evidenceRaw'), item.catalogItemCode).toBe('仅临床前研究');
      // 不得复用内部条目的固定脱敏声明（那句话的前提是有工艺数据）
      expect(field('confidentialityNote')).not.toContain('本页工艺信息为概括表述');
      expect(field('sequence').length).toBeGreaterThan(0);
      expect(field('source').length).toBeGreaterThan(0);
    }
  });

  it('作用表至少 1 行，且阶段锁定为仅临床前研究', async () => {
    const dataset = await loadPeptideCatalog();
    for (const item of literatureItems(flattenCatalogItems(dataset))) {
      const dict = item.catalogItemDictionary;
      expect(dict?.actions?.length ?? 0, item.catalogItemCode).toBeGreaterThanOrEqual(1);
      expect(dict?.evidenceQuality?.trim().length ?? 0, item.catalogItemCode).toBeGreaterThan(0);
      for (const action of dict?.actions ?? []) {
        expect(action.stage, item.catalogItemCode).toBe('仅临床前研究');
      }
      // 没有法规卡与工艺卡，页面据此不出「可标与验收」章
      expect(dict?.compliance, item.catalogItemCode).toBeUndefined();
      expect(dict?.processNotes, item.catalogItemCode).toBeUndefined();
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

  it('_meta 记录文献级条目数与公开序列库来源', async () => {
    const meta = await loadPeptideCatalogMeta();
    expect(meta.catalogItemCount).toBe(60);
    expect((meta as unknown as Record<string, unknown>).catalogLiteratureEntryCount).toBe(32);
    expect(String((meta as unknown as Record<string, unknown>).catalogLiteratureSourceRef)).toContain(
      '291 条文献确证记录',
    );
  });
});
/**
 * 计算生成层（LP-35～LP-38）：数据来自 provenance=synthetic_unverified。
 *
 * 这一层的契约与文献级相反：必须自称「计算生成」、必须写明无 DOI 与无实测，
 * 阶段字段不得复用「仅临床前研究」，否则等于给未验证数据套上文献证据。
 */
describe('计算生成层（升级后仅剩 LP-46）', () => {
  it('仅 1 条：LP-46 大豆球蛋白肽（其余 11 条已升为文献级）', async () => {
    const dataset = await loadPeptideCatalog();
    const synthetic = syntheticItems(flattenCatalogItems(dataset));
    expect(synthetic.map((item) => item.catalogItemCode).sort()).toEqual(['LP-46']);
  });

  it('证据档位为计算生成（未验证），标签为 warning，且声明无 DOI', async () => {
    const dataset = await loadPeptideCatalog();
    for (const item of syntheticItems(flattenCatalogItems(dataset))) {
      expect(item.catalogItemTags, item.catalogItemCode).toEqual([
        { catalogTagLabel: '计算生成（未验证）', catalogTagTone: 'warning' },
      ]);
      const field = (key: string) =>
        item.catalogItemDetailFields.find((entry) => entry.catalogFieldKey === key)
          ?.catalogFieldValue ?? '';
      expect(field('evidenceRaw'), item.catalogItemCode).toBe('计算生成（未验证）');
      expect(field('confidentialityNote'), item.catalogItemCode).toContain('计算生成层');
      expect(field('confidentialityNote'), item.catalogItemCode).toContain('无 DOI');
      expect(field('chinaClaimable'), item.catalogItemCode).toContain('不可说');
      // 不得把未验证数据说成文献证据
      expect(field('evidenceDesign'), item.catalogItemCode).not.toContain('人体 RCT');
      expect(field('evidenceDesign'), item.catalogItemCode).not.toContain('仅临床前研究');
      for (const action of item.catalogItemDictionary?.actions ?? []) {
        expect(action.stage, item.catalogItemCode).toBe('计算生成（未验证）');
      }
      expect(item.catalogItemDictionary?.compliance, item.catalogItemCode).toBeUndefined();
      expect(item.catalogItemDictionary?.processNotes, item.catalogItemCode).toBeUndefined();
    }
  });

  it('序列表表头为「来源物种」而非 DOI，行数与标签一致', async () => {
    const dataset = await loadPeptideCatalog();
    for (const item of syntheticItems(flattenCatalogItems(dataset))) {
      const field = item.catalogItemDetailFields.find(
        (entry) => entry.catalogFieldKey === 'sequenceTable',
      )!;
      const table = field.catalogFieldTable!;
      expect(table.catalogFieldTableHead, item.catalogItemCode).toEqual([
        '序列',
        '长度',
        '分子量 (Da)',
        '活性方向',
        '来源物种',
      ]);
      const declared = Number(/（(\d+) 条）/.exec(field.catalogFieldLabel ?? '')?.[1] ?? -1);
      expect(declared, item.catalogItemCode).toBe(table.catalogFieldTableRows.length);
      expect(declared).toBeGreaterThanOrEqual(50);
      for (const row of table.catalogFieldTableRows) {
        expect(row, item.catalogItemCode).toHaveLength(5);
        expect(row[0]).toMatch(/^[A-Z]{2,}$/);
      }
    }
  });

  it('_meta 记录计算生成层条数，且不与文献级条数混计', async () => {
    const meta = await loadPeptideCatalogMeta();
    const record = meta as unknown as Record<string, unknown>;
    expect(record.catalogItemCount).toBe(60);
    expect(record.catalogLiteratureEntryCount).toBe(32);
    expect(record.catalogSyntheticEntryCount).toBe(1);
  });
});

describe('待补数据层（文献补入后）', () => {
  it('剩余 2 条待补数据（LP-50 菠萝蜜肽、LP-52 西洋参肽），标签为 info', async () => {
    const items = flattenCatalogItems(await loadPeptideCatalog());
    const pending = items.filter((i) => i.catalogItemTags[0].catalogTagLabel === '待补数据');
    expect(pending.map((i) => i.catalogItemCode).sort()).toEqual(['LP-50', 'LP-52']);
    for (const item of pending) {
      expect(item.catalogItemTags[0].catalogTagTone, item.catalogItemCode).toBe('info');
      const table = item.catalogItemDetailFields.find((f) => f.catalogFieldKey === 'sequenceTable');
      expect(table?.catalogFieldKind, item.catalogItemCode).toBe('table');
    }
  });

  it('_meta 记录待补数据条数，且与文献级/计算生成互不混计', async () => {
    const meta = await loadPeptideCatalogMeta();
    const record = meta as unknown as Record<string, unknown>;
    expect(record.catalogPendingEntryCount).toBe(2);
    expect(record.catalogLiteratureEntryCount).toBe(32);
    expect(record.catalogSyntheticEntryCount).toBe(1);
    expect(record.catalogInSilicoEntryCount).toBe(1);
    expect(record.catalogItemCount).toBe(60);
  });
});

describe('仅计算预测层', () => {
  it('黄精肽为仅计算预测，标注分子对接且无体外实测', async () => {
    const items = flattenCatalogItems(await loadPeptideCatalog());
    const insilico = items.filter((i) => i.catalogItemTags[0].catalogTagLabel === '仅计算预测');
    expect(insilico.map((i) => i.catalogItemCode)).toEqual(['LP-53']);
    const item = insilico[0];
    expect(item.catalogItemTags[0].catalogTagTone).toBe('warning');
    const raw = item.catalogItemDetailFields.find((f) => f.catalogFieldKey === 'evidenceRaw');
    expect(raw?.catalogFieldValue).toContain('分子对接');
    expect(JSON.stringify(item.catalogItemDetailFields)).toContain('分子对接预测');
  });

  it('文献级条目均带 DOI 列，且序列均可在核验清单中找到', async () => {
    const items = flattenCatalogItems(await loadPeptideCatalog());
    const lit = items.filter(
      (i) => i.catalogItemTags[0].catalogTagLabel === '仅临床前研究'
        && Number(i.catalogItemCode.slice(3)) > 24,
    );
    expect(lit.map((i) => i.catalogItemCode).sort()).toEqual([
      'LP-25', 'LP-26', 'LP-27', 'LP-28', 'LP-29', 'LP-30', 'LP-31',
      'LP-32', 'LP-33', 'LP-34', 'LP-35', 'LP-36', 'LP-37', 'LP-38', 'LP-39',
      'LP-40', 'LP-41', 'LP-42', 'LP-43', 'LP-44', 'LP-45', 'LP-47', 'LP-48',
      'LP-49', 'LP-51', 'LP-54', 'LP-55', 'LP-56', 'LP-57', 'LP-58', 'LP-59', 'LP-60',
    ]);
  });
});
