/**
 * 目录页三语文案一致性测试
 *
 * 「UI 文案全量 zh/en/de」是本次需求的硬约束，靠这个测试守住：
 * 三个语言包的键集必须完全一致（缺键会在页面上露出原始 key 或回落到中文），
 * 且每个键都有非空字符串（空串等于没翻译）。
 */
import { describe, expect, it } from 'vitest';
import zhPeptide from '@/i18n/zh-CN/pages/peptideCatalog';
import enPeptide from '@/i18n/en-US/pages/peptideCatalog';
import dePeptide from '@/i18n/de-DE/pages/peptideCatalog';
import zhHerb from '@/i18n/zh-CN/pages/herbCatalog';
import enHerb from '@/i18n/en-US/pages/herbCatalog';
import deHerb from '@/i18n/de-DE/pages/herbCatalog';
import zhNav from '@/i18n/zh-CN/nav';
import enNav from '@/i18n/en-US/nav';
import deNav from '@/i18n/de-DE/nav';
import peptideCatalogJson from '@/knowledge/peptide-catalog.json';

/** 展平成排序后的叶子键路径，用于跨语言比对 */
function leafPaths(node: unknown, prefix = ''): string[] {
  if (node === null || typeof node !== 'object') return [prefix];
  return Object.entries(node as Record<string, unknown>)
    .flatMap(([key, value]) => leafPaths(value, prefix ? `${prefix}.${key}` : key))
    .sort();
}

/** 收集所有叶子值，用于「非空」检查 */
function leafValues(node: unknown): string[] {
  if (node === null || typeof node !== 'object') return [String(node)];
  return Object.values(node as Record<string, unknown>).flatMap(leafValues);
}

/** 叶子键路径 → 文案，用于占位符比对（数组按下标展开） */
function leafEntries(node: unknown, prefix = ''): [string, string][] {
  if (node === null || typeof node !== 'object') return [[prefix, String(node)]];
  return Object.entries(node as Record<string, unknown>).flatMap(([key, value]) =>
    leafEntries(value, prefix ? `${prefix}.${key}` : key),
  );
}

/**
 * 抽取 {{name}} 占位符。
 * 三语插值变量必须一致：某一语漏写 {{count}} 时页面会原样渲染出数字丢失的句子，
 * 而键集比对是查不出来的。
 */
function placeholders(text: string): string[] {
  return [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((match) => match[1]).sort();
}

/** 整包文案的「路径 → 占位符集合」映射 */
function placeholderMap(node: unknown): Record<string, string[]> {
  return Object.fromEntries(leafEntries(node).map(([key, text]) => [key, placeholders(text)]));
}

describe('目录页三语文案', () => {
  it('peptideCatalog：en / de 键集与 zh 完全一致', () => {
    const zhKeys = leafPaths(zhPeptide);
    expect(leafPaths(enPeptide)).toEqual(zhKeys);
    expect(leafPaths(dePeptide)).toEqual(zhKeys);
  });

  it('herbCatalog：en / de 键集与 zh 完全一致', () => {
    const zhKeys = leafPaths(zhHerb);
    expect(leafPaths(enHerb)).toEqual(zhKeys);
    expect(leafPaths(deHerb)).toEqual(zhKeys);
  });

  it('nav.public（公开页导航）三语键集一致', () => {
    const zhPublic = leafPaths(zhNav.nav.public);
    expect(zhPublic).toEqual(['home', 'freeTrial', 'language'].sort());
    expect(leafPaths(enNav.nav.public)).toEqual(zhPublic);
    expect(leafPaths(deNav.nav.public)).toEqual(zhPublic);
  });

  it('两个 namespace 的字段标签键集一致（同一套三级契约）', () => {
    const zhFieldKeys = leafPaths(zhPeptide.peptideCatalog.fields);
    // 33 = 数据层 SAN-V1.0 的公开键集：原 39 项去掉 6 个内部判定/内部依据键
    //   （priorityRank / layerRuling / layerRulingReason / conclusion / basis / basisSource）
    //   与 5 个工艺原字段，新增 processOverview / processConstraintNote / confidentialityNote 三键，
    //   再新增 sequenceTable（「文献确证序列」表格字段，kind=table，group=evidence）。
    //   2026-12 补：allergenLabel（过敏原与标签强制项，随 93b2c294 的 news 命名空间提交一起加进来，
    //   当时漏改这个计数）。
    // 计数写死是为了在「有人删掉某个标签键」时立刻失败；新增字段时同步更新此处。
    expect(zhFieldKeys).toHaveLength(33);
    expect(leafPaths(enPeptide.peptideCatalog.fields)).toEqual(zhFieldKeys);
    expect(leafPaths(dePeptide.peptideCatalog.fields)).toEqual(zhFieldKeys);

    const zhHerbFieldKeys = leafPaths(zhHerb.herbCatalog.fields);
    // 19 = 条目自带 11 项（拉丁名/别名/英文名/拼音/分类/性味/归经/功效/药用部位/
    //     OB-DL/图片来源）+ 明细 3 项（compounds/targets/diseases）
    //     + 药食同源公告 5 项（announcement/announcementId/pdfPage/
    //     usageRestriction/specialNotice）；原先的 compoundsCount/targetsCount/
    //     diseasesCount 因后端计数失真已删除。
    expect(zhHerbFieldKeys).toHaveLength(19);
    expect(leafPaths(enHerb.herbCatalog.fields)).toEqual(zhHerbFieldKeys);
    expect(leafPaths(deHerb.herbCatalog.fields)).toEqual(zhHerbFieldKeys);
  });

  it('所有叶子文案非空', () => {
    for (const pack of [zhPeptide, enPeptide, dePeptide, zhHerb, enHerb, deHerb]) {
      for (const value of leafValues(pack)) {
        expect(value.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('插值占位符三语一致（漏写 {{count}} 会渲染出丢数字的句子）', () => {
    for (const [name, zh, en, de] of [
      ['peptideCatalog', zhPeptide, enPeptide, dePeptide],
      ['herbCatalog', zhHerb, enHerb, deHerb],
    ] as const) {
      const zhMap = placeholderMap(zh);
      const enMap = placeholderMap(en);
      const deMap = placeholderMap(de);
      for (const [key, expected] of Object.entries(zhMap)) {
        expect({ name, key, placeholders: enMap[key] }).toEqual({ name, key, placeholders: expected });
        expect({ name, key, placeholders: deMap[key] }).toEqual({ name, key, placeholders: expected });
      }
    }
  });

  it('tableHeads 各列的三语数组长度一致', () => {
    const zhHeads = zhHerb.herbCatalog.tableHeads;
    const enHeads = enHerb.herbCatalog.tableHeads;
    const deHeads = deHerb.herbCatalog.tableHeads;

    // 数组长度就是表格列数：成分表 5 列，靶点/疾病各 1 列；三语必须同构
    expect(zhHeads.compounds).toHaveLength(5);
    expect(zhHeads.targets).toHaveLength(1);
    expect(zhHeads.diseases).toHaveLength(1);
    for (const key of ['compounds', 'targets', 'diseases'] as const) {
      expect(enHeads[key]).toHaveLength(zhHeads[key].length);
      expect(deHeads[key]).toHaveLength(zhHeads[key].length);
    }

    // 多肽侧唯一的表格是「产品线事实」（项目/定义/标注 三列）
    expect(zhPeptide.peptideCatalog.tableHeads.productLine).toHaveLength(3);
    expect(enPeptide.peptideCatalog.tableHeads.productLine).toHaveLength(3);
    expect(dePeptide.peptideCatalog.tableHeads.productLine).toHaveLength(3);
  });

  /**
   * 数据里有字段、语言包里没有标签，页面就会退化成数据层的中文兜底标签
   * （en/de 页出现中文界面文案）。这条断言把「数据字段 ⊆ 界面标签」钉死。
   */
  it('多肽数据里出现的每个字段 key 都有三语标签', () => {
    const dataKeys = new Set<string>();
    for (const category of peptideCatalogJson.catalogCategories) {
      for (const item of category.catalogCategoryItems) {
        for (const field of item.catalogItemDetailFields) {
          dataKeys.add(field.catalogFieldKey);
        }
      }
    }
    // 下限是防「数据被误删/截断」的兜底：2026-12 目录数据重整后公开明细字段收敛到
    // 22 个 key（此前 >30）。真正的护栏是下面的 missing === []（数据字段 ⊆ 界面标签），
    // 这里只保证断言不会对着一个空集合空转。
    expect(dataKeys.size).toBeGreaterThanOrEqual(20);

    const labels = zhPeptide.peptideCatalog.fields as Record<string, string>;
    const missing = [...dataKeys].filter((key) => !(key in labels)).sort();
    expect(missing).toEqual([]);
  });
});
