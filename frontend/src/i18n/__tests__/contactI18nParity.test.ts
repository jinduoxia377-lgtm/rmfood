/**
 * pages.contact 三语键集一致性（/contact）
 *
 * 额外断言：英德文案不得出现响应时限承诺（这是对客承诺，写错就是违约风险），
 * 且 submitNote 必须保留「不收集表单数据」的语义。
 */
import { describe, expect, it } from 'vitest';
import zh from '../zh-CN/pages/contact';
import en from '../en-US/pages/contact';
import de from '../de-DE/pages/contact';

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

const zhFlat = flatten(zh);
const enFlat = flatten(en);
const deFlat = flatten(de);

describe('pages.contact i18n parity', () => {
  it('英德键集与中文完全一致', () => {
    const zhKeys = collectKeys(zh).sort();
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

  it('不得出现响应时限承诺', () => {
    const forbidden = [
      /within \d+ ?(hour|day)s?/i,
      /\d+ ?(hour|day)s? (response|reply)/i,
      /innerhalb von \d+/i,
      /binnen \d+/i,
      /24\/7/,
    ];
    for (const [lang, flat] of [
      ['en', enFlat],
      ['de', deFlat],
    ] as const) {
      for (const [key, value] of Object.entries(flat)) {
        for (const re of forbidden) {
          expect(re.test(value), `${lang}:${key} 含时限承诺 ${re}`).toBe(false);
        }
      }
    }
  });

  it('submitNote 保留「不收集数据」语义', () => {
    expect(enFlat['contact.submitNote']).toMatch(/not (collect|stored|sent)|no form data|locally/i);
    expect(deFlat['contact.submitNote']).toMatch(/nicht (gespeichert|erhoben|gesendet)|lokal/i);
    expect(zhFlat['contact.submitNote']).toContain('不收集');
  });
});
