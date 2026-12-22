/**
 * 食源活性多肽公开数据「脱敏门禁」测试（SAN-V1.0）
 *
 * 与数据完整性测试（peptideCatalogData.test.ts）分工：
 * - 数据测试管「有没有少、有没有歪」；
 * - 本测试管「有没有漏」——扫描公开 JSON 的**全部字符串值**（含 `_meta` 全局表与表格单元格），
 *   命中 `confidentialTerms.ts` 任一禁词且不落在白名单区间内即失败，并打印字段路径。
 *
 * 词表与生成器同源：生成器解析同一份 `confidentialTerms.ts` 做脱敏，本测试用同一份词表做门禁，
 * 避免「生成器脱敏一套、门禁另一套」的漂移。
 */
import { describe, expect, it } from 'vitest';
import catalog from '../peptide-catalog.json';
import { ALLOWED_TERMS, CONFIDENTIAL_TERMS } from './confidentialTerms';

interface CompiledTerm {
  term: string;
  re: RegExp;
}

/**
 * 编译词条：纯 ASCII 词条不区分大小写（酶种商品名大小写不固定）；
 * 含中文 / µ 的参数模式区分大小写——否则 µM（微摩尔浓度）会被当成 µm（微米孔径）。
 */
function compile(term: string): RegExp {
  // 这里的 \x00-\x7F 是「判断是否含非 ASCII 字符」的区间比较，不是要匹配控制字符，
  // 故关闭 no-control-regex；改成 \u0020 起会漏判制表符等控制字符。
  // eslint-disable-next-line no-control-regex
  return new RegExp(term, /[^\x00-\x7F]/.test(term) ? 'gu' : 'giu');
}

const CONFIDENTIAL: CompiledTerm[] = CONFIDENTIAL_TERMS.map((term) => ({ term, re: compile(term) }));
const ALLOWED: CompiledTerm[] = ALLOWED_TERMS.map((term) => ({ term, re: compile(term) }));

/** 白名单命中区间：禁词命中片段必须**完整落在**区间内才放行（碱性蛋白酶不会被蛋白酶放行） */
function allowedSpans(text: string): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  for (const { re } of ALLOWED) {
    for (const match of text.matchAll(re)) {
      const start = match.index ?? 0;
      spans.push([start, start + match[0].length]);
    }
  }
  return spans;
}

export interface ConfidentialHit {
  term: string;
  matched: string;
}

/** 返回一段文本里的禁词命中（已按白名单区间过滤） */
export function findConfidentialHits(text: string): ConfidentialHit[] {
  const spans = allowedSpans(text);
  const hits: ConfidentialHit[] = [];
  for (const { term, re } of CONFIDENTIAL) {
    for (const match of text.matchAll(re)) {
      const start = match.index ?? 0;
      const end = start + match[0].length;
      const masked = spans.some(([spanStart, spanEnd]) => spanStart <= start && end <= spanEnd);
      if (!masked) hits.push({ term, matched: match[0] });
    }
  }
  return hits;
}

interface StringEntry {
  path: string;
  text: string;
}

/** 深度遍历 JSON，收集所有字符串值及其路径 */
function walkStrings(value: unknown, path: string, out: StringEntry[]): void {
  if (typeof value === 'string') {
    out.push({ path, text: value });
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((entry, index) => walkStrings(entry, `${path}[${index}]`, out));
    return;
  }
  if (value && typeof value === 'object') {
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      walkStrings(entry, path ? `${path}.${key}` : key, out);
    }
  }
}

const catalogStrings: StringEntry[] = [];
walkStrings(catalog, '', catalogStrings);

describe('公开版脱敏门禁', () => {
  it('公开 JSON 全部字符串值无禁词命中（0 处）', () => {
    const hits = catalogStrings.flatMap(({ path, text }) =>
      findConfidentialHits(text).map((hit) => ({ path, ...hit })),
    );
    // 失败时打印「字段路径 → 命中词条 → 命中片段」，便于定位漏脱敏字段
    if (hits.length > 0) {
      console.error(`禁词命中 ${hits.length} 处：\n${hits.map((hit) => `  ${hit.path} :: ${hit.term} => ${hit.matched}`).join('\n')}`);
    }
    expect(hits).toEqual([]);
  });

  it('门禁本身有效：白名单放行通名，但不放过酶种（自检）', () => {
    expect(findConfidentialHits('食品级蛋白酶（按供应商推荐用量）')).toEqual([]);
    expect(findConfidentialHits('特定菌株')).toEqual([]);
    expect(findConfidentialHits('酶解两段，DH 8–15%')).toEqual([]);
    // 「碱性蛋白酶」整体不落在「蛋白酶」白名单区间内 → 必须报
    expect(findConfidentialHits('碱性蛋白酶').length).toBeGreaterThan(0);
    // 精确参数必须报
    expect(findConfidentialHits('m/z 312').length).toBeGreaterThan(0);
    expect(findConfidentialHits('55 kDa').length).toBeGreaterThan(0);
    expect(findConfidentialHits('pH 8.0').length).toBeGreaterThan(0);
    expect(findConfidentialHits('120 ℃').length).toBeGreaterThan(0);
  });

  it('脱敏元信息齐全：版本 / 时间 / 披露声明（内部对账字段已移出公开 JSON）', () => {
    const meta = catalog._meta as Record<string, unknown>;
    expect(meta.catalogSanitizationVersion).toBe('SAN-V1.2');
    expect(typeof meta.catalogSanitizedAt).toBe('string');
    expect(String(meta.catalogSanitizedAt)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    expect(String(meta.catalogDisclosureNotice)).toContain('企业机密');
    expect(meta.catalogSanitizationRulesRef).toBeUndefined();
    expect(meta.catalogSourceHashes).toBeUndefined();
  });

  it('已删除键与原工艺字段不再出现', () => {
    const deleted = ['priorityRank', 'layerRuling', 'layerRulingReason'];
    const merged = ['preTreatment', 'hydrolysisRoute', 'separationRefining', 'processRoute', 'scaleConstraint'];
    const keys = new Set(
      catalog.catalogCategories.flatMap((category) =>
        category.catalogCategoryItems.flatMap((item) =>
          item.catalogItemDetailFields.map((field) => field.catalogFieldKey),
        ),
      ),
    );
    for (const key of [...deleted, ...merged]) expect(keys.has(key)).toBe(false);
    expect(keys.has('processOverview')).toBe(true);
    expect(keys.has('confidentialityNote')).toBe(true);
  });

  it('内部 24 条均有固定 confidentialityNote；processOverview 按停渲染键公开 16 条', () => {
    const items = catalog.catalogCategories
      .flatMap((category) => category.catalogCategoryItems)
      .filter((item) => Number(item.catalogItemCode.slice(3)) <= 24);
    expect(items).toHaveLength(24);
    const withoutOverview = ['LP-01', 'LP-05', 'LP-10', 'LP-14', 'LP-16', 'LP-18', 'LP-19', 'LP-23'];
    for (const item of items) {
      const overview = item.catalogItemDetailFields.find((field) => field.catalogFieldKey === 'processOverview');
      if (withoutOverview.includes(item.catalogItemCode)) {
        expect(overview, item.catalogItemCode).toBeUndefined();
      } else {
        expect(overview, item.catalogItemCode).toBeTruthy();
        expect(overview!.catalogFieldValue.startsWith('工艺类型：')).toBe(true);
        expect(overview!.catalogFieldValue.length).toBeLessThanOrEqual(120);
        expect(overview!.catalogFieldValue).not.toContain('Alcalase');
      }

      const note = item.catalogItemDetailFields.find((field) => field.catalogFieldKey === 'confidentialityNote')!;
      expect(note.catalogFieldValue).toBe(
        '本页工艺信息为概括表述：酶种、加酶量、温度/pH/时间、膜截留分子量与商业条款属企业机密，未予披露。',
      );
    }
  });

  it('质量组字段保留结构，但检测精确值已掩码', () => {
    const items = catalog.catalogCategories
      .flatMap((category) => category.catalogCategoryItems)
      .filter((item) => Number(item.catalogItemCode.slice(3)) <= 24);
    let withQuality = 0;
    for (const item of items) {
      const quality = item.catalogItemDetailFields.find((field) => field.catalogFieldKey === 'qualityAttributes');
      if (quality) {
        withQuality += 1;
        expect(quality.catalogFieldValue.length).toBeGreaterThan(0);
        expect(quality.catalogFieldValue).not.toMatch(/m\/z\s*\d/);
      }
      const release = item.catalogItemDetailFields.find((field) => field.catalogFieldKey === 'releaseSpec')!;
      expect(release.catalogFieldValue.length).toBeGreaterThan(0);
    }
    expect(withQuality).toBe(23);
  });
});
