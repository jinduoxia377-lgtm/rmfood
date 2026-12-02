import { describe, it, expect } from 'vitest';
import { categoryLabel, propertyLabel, propertyUnit } from '../IngredientsTab';

/**
 * 简易 i18next 风格 mock：
 * t(key, defaultValueOrOpts) — 命中字典返回译文，否则当第二参为字符串时回退该默认值，
 * 否则回退 key 本身。覆盖 categoryLabel / propertyLabel / propertyUnit 三个纯函数。
 */
type Lang = 'zh' | 'en';

const DICT: Record<Lang, Record<string, string>> = {
  zh: {
    'database.ingredients.cats.未分类': '未分类',
    'database.ingredients.cats.活血化瘀药': '活血化瘀药',
    'database.ingredients.cats.补气药': '补气药',
    'database.ingredients.meridianOrgans.Liver': '肝',
    'database.ingredients.meridianOrgans.Kidney': '肾',
    'database.ingredients.props.compound_count': '化合物数',
    'database.ingredients.props.ob_value': 'OB 值',
    'database.ingredients.units.kind': '种',
    'database.ingredients.units.item': '个',
  },
  en: {
    'database.ingredients.cats.未分类': 'Uncategorized',
    'database.ingredients.cats.活血化瘀药': 'Blood-activating & stasis-resolving',
    'database.ingredients.cats.补气药': 'Qi-tonifying',
    'database.ingredients.meridianOrgans.Liver': 'Liver',
    'database.ingredients.meridianOrgans.Kidney': 'Kidney',
    'database.ingredients.props.compound_count': 'Compound count',
    'database.ingredients.props.ob_value': 'OB value',
    // en 不渲染种/个量词
    'database.ingredients.units.kind': '',
    'database.ingredients.units.item': '',
  },
};

function makeT(lang: Lang) {
  const table = DICT[lang];
  const t = (key: string, defaultValueOrOpts?: string | Record<string, unknown>) => {
    const val = table[key];
    if (val !== undefined) return val;
    if (typeof defaultValueOrOpts === 'string') return defaultValueOrOpts;
    return key;
  };
  return t;
}

describe('categoryLabel', () => {
  it('returns the uncategorized label for empty string (zh)', () => {
    expect(categoryLabel(makeT('zh'), '')).toBe('未分类');
  });

  it('returns the uncategorized label for undefined / null (zh)', () => {
    expect(categoryLabel(makeT('zh'), undefined)).toBe('未分类');
    expect(categoryLabel(makeT('zh'), null)).toBe('未分类');
  });

  it('returns the uncategorized label in en', () => {
    expect(categoryLabel(makeT('en'), '')).toBe('Uncategorized');
  });

  it('translates a known Chinese taxonomy key (zh returns key itself)', () => {
    expect(categoryLabel(makeT('zh'), '活血化瘀药')).toBe('活血化瘀药');
  });

  it('translates a known Chinese taxonomy key in en', () => {
    expect(categoryLabel(makeT('en'), '活血化瘀药')).toBe('Blood-activating & stasis-resolving');
  });

  it('falls back to the raw category string for an unknown key (no broken i18n key leaked)', () => {
    const out = categoryLabel(makeT('en'), 'mystery_category');
    expect(out).toBe('mystery_category');
    expect(out).not.toContain('cats.');
    expect(out).not.toContain('database.ingredients');
  });

  it('splits a meridian combo on commas, translates each token, joins with ", "', () => {
    expect(categoryLabel(makeT('zh'), 'Liver,Kidney')).toBe('肝, 肾');
    expect(categoryLabel(makeT('en'), 'Liver,Kidney')).toBe('Liver, Kidney');
  });

  it('falls back to the raw token when one combo token is unknown', () => {
    expect(categoryLabel(makeT('zh'), 'Liver,Foo')).toBe('肝, Foo');
  });

  it('trims whitespace around combo tokens', () => {
    expect(categoryLabel(makeT('zh'), ' Liver , Kidney ')).toBe('肝, 肾');
  });

  it('trims whitespace around a plain category value', () => {
    expect(categoryLabel(makeT('zh'), '  补气药  ')).toBe('补气药');
  });
});

describe('propertyLabel', () => {
  it('translates a known property key (zh)', () => {
    expect(propertyLabel(makeT('zh'), 'compound_count')).toBe('化合物数');
  });

  it('translates a known property key (en)', () => {
    expect(propertyLabel(makeT('en'), 'ob_value')).toBe('OB value');
  });

  it('falls back to the raw name for an unknown property key', () => {
    const out = propertyLabel(makeT('en'), 'mystery_prop');
    expect(out).toBe('mystery_prop');
    expect(out).not.toContain('props.');
  });
});

describe('propertyUnit', () => {
  it('returns empty string for empty / undefined unit', () => {
    expect(propertyUnit(makeT('zh'), '')).toBe('');
    expect(propertyUnit(makeT('zh'), undefined)).toBe('');
  });

  it('renders % as-is', () => {
    expect(propertyUnit(makeT('zh'), '%')).toBe('%');
    expect(propertyUnit(makeT('en'), '%')).toBe('%');
  });

  it('translates kind to 种 (zh)', () => {
    expect(propertyUnit(makeT('zh'), 'kind')).toBe('种');
  });

  it('returns empty string for kind in en (no unit rendered)', () => {
    expect(propertyUnit(makeT('en'), 'kind')).toBe('');
  });

  it('translates item to 个 (zh)', () => {
    expect(propertyUnit(makeT('zh'), 'item')).toBe('个');
  });

  it('returns empty string for item in en', () => {
    expect(propertyUnit(makeT('en'), 'item')).toBe('');
  });

  it('falls back to the raw unit string for an unknown unit', () => {
    expect(propertyUnit(makeT('zh'), 'mg')).toBe('mg');
  });
});
