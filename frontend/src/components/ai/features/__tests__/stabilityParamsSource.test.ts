/**
 * 稳定性「参数来源 / 置信度」纯函数测试（第六轮）
 *
 * 覆盖：
 * - 后端 params_source 的收敛与 i18n key / Badge variant 映射
 * - 置信度格式化（0-1，两位小数；非法值不显示伪置信度）
 * - coverage 汇总与 ingredient_contribution → 展示条目
 * - unsupported 分支（非药材输入）识别
 * - catalog_only 分支（RMCHM 目录收录但本系统无 Arrhenius 参数）识别
 */
import { describe, expect, it } from 'vitest';
import {
  buildIngredientParamsView,
  formatConfidence,
  hasCatalogOnly,
  hasUnsupported,
  paramsSourceI18nKey,
  paramsSourceVariant,
  summarizeCoverage,
  toParamsSource,
} from '../stabilityParamsSource';

describe('toParamsSource', () => {
  it('保留五个合法来源', () => {
    expect(toParamsSource('curated')).toBe('curated');
    expect(toParamsSource('db-derived')).toBe('db-derived');
    expect(toParamsSource('unknown')).toBe('unknown');
    expect(toParamsSource('unsupported')).toBe('unsupported');
    expect(toParamsSource('catalog_only')).toBe('catalog_only');
  });

  it('非法 / 缺失值收敛为 unknown', () => {
    expect(toParamsSource('db_derived')).toBe('unknown');
    expect(toParamsSource('catalog-only')).toBe('unknown');
    expect(toParamsSource('')).toBe('unknown');
    expect(toParamsSource(null)).toBe('unknown');
    expect(toParamsSource(undefined)).toBe('unknown');
  });
});

describe('paramsSourceI18nKey / paramsSourceVariant', () => {
  it('来源 → i18n key', () => {
    expect(paramsSourceI18nKey('curated')).toBe('ai.stability.params.sourceCurated');
    expect(paramsSourceI18nKey('db-derived')).toBe('ai.stability.params.sourceDbDerived');
    expect(paramsSourceI18nKey('unsupported')).toBe('ai.stability.params.sourceUnsupported');
    expect(paramsSourceI18nKey('catalog_only')).toBe('ai.stability.params.sourceCatalogOnly');
    expect(paramsSourceI18nKey('unknown')).toBe('ai.stability.params.sourceUnknown');
    expect(paramsSourceI18nKey('bogus')).toBe('ai.stability.params.sourceUnknown');
  });

  it('来源 → Badge variant', () => {
    expect(paramsSourceVariant('curated')).toBe('success');
    expect(paramsSourceVariant('db-derived')).toBe('info');
    expect(paramsSourceVariant('unknown')).toBe('warning');
    expect(paramsSourceVariant('unsupported')).toBe('danger');
    // catalog_only 与 unknown 同走保守默认参数 → warning；不是非药材 → 不能 danger
    expect(paramsSourceVariant('catalog_only')).toBe('warning');
  });
});

describe('formatConfidence', () => {
  it('0-1 内保留两位小数', () => {
    expect(formatConfidence(0.75)).toBe('0.75');
    expect(formatConfidence(0.2)).toBe('0.20');
    expect(formatConfidence(1)).toBe('1.00');
    expect(formatConfidence(0)).toBe('0.00');
  });

  it('非法值返回空串（不显示伪置信度）', () => {
    expect(formatConfidence(null)).toBe('');
    expect(formatConfidence(undefined)).toBe('');
    expect(formatConfidence(Number.NaN)).toBe('');
    expect(formatConfidence(1.5)).toBe('');
    expect(formatConfidence(-0.1)).toBe('');
  });
});

describe('summarizeCoverage', () => {
  it('映射后端 coverage 字段', () => {
    expect(
      summarizeCoverage(
        {
          requested: 4,
          curated: 1,
          db_derived: 2,
          unknown: 0,
          unsupported: 1,
          catalog_only: 0,
        },
        4,
      ),
    ).toEqual({
      requested: 4,
      curated: 1,
      dbDerived: 2,
      unknown: 0,
      unsupported: 1,
      catalogOnly: 0,
    });
  });

  it('catalog_only 计数被解析', () => {
    expect(
      summarizeCoverage(
        { requested: 5, curated: 1, db_derived: 0, unknown: 1, unsupported: 1, catalog_only: 2 },
        5,
      ).catalogOnly,
    ).toBe(2);
  });

  it('缺失 / 非法字段按 0，requested 用兜底值', () => {
    expect(summarizeCoverage(undefined, 3)).toEqual({
      requested: 3,
      curated: 0,
      dbDerived: 0,
      unknown: 0,
      unsupported: 0,
      catalogOnly: 0,
    });
    expect(summarizeCoverage({ requested: 'x', db_derived: -2 }, 5).dbDerived).toBe(0);
    expect(summarizeCoverage({ catalog_only: -1 }).catalogOnly).toBe(0);
  });
});

describe('buildIngredientParamsView / hasUnsupported', () => {
  const contributions = [
    {
      name: '阿胶',
      params_source: 'db-derived',
      confidence: 0.25,
      derived_from: 'class-prior:category=补虚药',
    },
    { name: '枸杞', params_source: 'curated', confidence: 0.75 },
    { name: '铜离子', params_source: 'unsupported', unsupported_reason: '非中药材' },
    { name: '  ', params_source: 'curated' },
    null,
    'not-an-object',
  ];

  it('过滤空名称与非对象，保留顺序', () => {
    const view = buildIngredientParamsView(contributions);
    expect(view.map((item) => item.name)).toEqual(['阿胶', '枸杞', '铜离子']);
  });

  it('缺失 confidence / derived_from 时为 null', () => {
    const view = buildIngredientParamsView(contributions);
    expect(view[1].confidence).toBe(0.75);
    expect(view[1].derivedFrom).toBeNull();
    expect(view[2].confidence).toBeNull();
    expect(view[2].unsupportedReason).toBe('非中药材');
  });

  it('识别 unsupported 成分', () => {
    expect(hasUnsupported(buildIngredientParamsView(contributions))).toBe(true);
    expect(hasUnsupported(buildIngredientParamsView([{ name: '甘草' }]))).toBe(false);
    expect(buildIngredientParamsView(null)).toEqual([]);
  });

  it('catalog_only 单独识别，不并入 unsupported', () => {
    const catalogOnly = buildIngredientParamsView([
      { name: '滑石', params_source: 'catalog_only', unsupported_reason: '目录收录但无参数' },
      { name: '枸杞子', params_source: 'curated' },
    ]);
    expect(catalogOnly[0].paramsSource).toBe('catalog_only');
    expect(catalogOnly[0].unsupportedReason).toBe('目录收录但无参数');
    expect(hasCatalogOnly(catalogOnly)).toBe(true);
    expect(hasUnsupported(catalogOnly)).toBe(false);
    expect(hasCatalogOnly(buildIngredientParamsView([{ name: '甘草' }]))).toBe(false);
    // 只有 unsupported 时不算 catalog_only
    expect(hasCatalogOnly(buildIngredientParamsView(contributions))).toBe(false);
  });
});
