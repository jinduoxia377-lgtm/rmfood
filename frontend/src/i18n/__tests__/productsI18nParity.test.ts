/**
 * pages.products 三语键集一致性（/products 与 /products/:slug）
 *
 * 为什么必须测：i18n.ts 的 fallbackLng = ['zh-CN','en-US']，
 * 缺 key 时 i18next 静默回落中文，英文/德文页会直接露出中文，
 * 而类型检查与构建都不会报错。只能靠断言兜底。
 */
import { describe, expect, it } from 'vitest';
import zh from '../zh-CN/pages/products';
import en from '../en-US/pages/products';
import de from '../de-DE/pages/products';

type Tree = Record<string, unknown>;

function collectKeys(node: unknown, prefix = ''): string[] {
  if (node === null || typeof node !== 'object') return [prefix];
  return Object.entries(node as Tree).flatMap(([k, v]) =>
    collectKeys(v, prefix ? `${prefix}.${k}` : k),
  );
}

function flatten(node: unknown, prefix = ''): Record<string, string> {
  if (typeof node === 'string') return { [prefix]: node };
  if (node === null || typeof node !== 'object') return {};
  return Object.entries(node as Tree).reduce<Record<string, string>>(
    (acc, [k, v]) => ({ ...acc, ...flatten(v, prefix ? `${prefix}.${k}` : k) }),
    {},
  );
}

const zhKeys = collectKeys(zh).sort();
const enKeys = collectKeys(en).sort();
const deKeys = collectKeys(de).sort();

describe('pages.products i18n parity', () => {
  it('英德键集与中文完全一致', () => {
    expect(enKeys).toEqual(zhKeys);
    expect(deKeys).toEqual(zhKeys);
  });

  it('每个值都是非空字符串', () => {
    for (const [lang, tree] of [
      ['zh', zh],
      ['en', en],
      ['de', de],
    ] as const) {
      const flat = flatten(tree);
      for (const [key, value] of Object.entries(flat)) {
        expect(value.trim(), `${lang}:${key} 为空`).not.toBe('');
      }
    }
  });

  it('插值占位符一致', () => {
    const holders = (s: string) => (s.match(/\{\{\s*\w+\s*\}\}/g) ?? []).sort();
    const zhFlat = flatten(zh);
    const enFlat = flatten(en);
    const deFlat = flatten(de);
    for (const key of Object.keys(zhFlat)) {
      expect(holders(enFlat[key] ?? ''), `en:${key}`).toEqual(holders(zhFlat[key]));
      expect(holders(deFlat[key] ?? ''), `de:${key}`).toEqual(holders(zhFlat[key]));
    }
  });
});
