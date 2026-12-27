/**
 * pages.quality 三语键集一致性（/quality）
 *
 * 与 productsI18nParity 同理：i18next 缺 key 时静默回落中文，
 * 英文/德文页会露出中文且构建不报错，只能靠断言兜底。
 */
import { describe, expect, it } from 'vitest';
import zh from '../zh-CN/pages/quality';
import en from '../en-US/pages/quality';
import de from '../de-DE/pages/quality';
import { STANDARDS } from '@/knowledge/quality';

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
const enFlat = flatten(en);
const deFlat = flatten(de);

describe('pages.quality i18n parity', () => {
  it('英德键集与中文完全一致', () => {
    expect(collectKeys(en).sort()).toEqual(zhKeys);
    expect(collectKeys(de).sort()).toEqual(zhKeys);
  });

  it('每个值都是非空字符串', () => {
    for (const [lang, tree] of [
      ['zh', zh],
      ['en', en],
      ['de', de],
    ] as const) {
      for (const [key, value] of Object.entries(flatten(tree))) {
        expect(value.trim(), `${lang}:${key} 为空`).not.toBe('');
      }
    }
  });

  it('每条资质标准都有三语说明（noteKey 由 id 推导，改名即断）', () => {
    const zhFlat = flatten(zh);
    for (const row of STANDARDS) {
      const key = `quality.note${row.id.charAt(0).toUpperCase()}${row.id.slice(1)}`;
      expect(zhFlat[key], `zh 缺 ${key}`).toBeTruthy();
      expect(enFlat[key], `en 缺 ${key}`).toBeTruthy();
      expect(deFlat[key], `de 缺 ${key}`).toBeTruthy();
    }
  });

  it('英德文案不得出现肯定式认证表述', () => {
    const forbidden = [
      /we are certified/i,
      /wir sind zertifiziert/i,
      /certified to (iso|brc|fssc)/i,
      /zertifiziert nach (iso|brc|fssc)/i,
    ];
    for (const [lang, tree] of [
      ['en', en],
      ['de', de],
    ] as const) {
      for (const [key, value] of Object.entries(flatten(tree))) {
        for (const re of forbidden) {
          expect(re.test(value), `${lang}:${key} 含违禁表述 ${re}`).toBe(false);
        }
      }
    }
  });
});
