/**
 * pages.partners 三语键集一致性（/partners）
 *
 * 除常规键集比对外，额外断言两件事：
 *   1. 每个伙伴分组都有标题 key（PARTNER_GROUPS 改名即断）；
 *   2. 英德文案里不出现关系强化表述——这是合规红线，不是文案偏好。
 */
import { describe, expect, it } from 'vitest';
import zh from '../zh-CN/pages/partners';
import en from '../en-US/pages/partners';
import de from '../de-DE/pages/partners';
import { PARTNER_GROUPS } from '@/knowledge/partners';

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
const zhFlat = flatten(zh);
const enFlat = flatten(en);
const deFlat = flatten(de);

describe('pages.partners i18n parity', () => {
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

  it('每个伙伴分组都有三语标题', () => {
    const map: Record<string, string> = {
      academic: 'groupAcademic',
      park: 'groupPark',
      industry: 'groupIndustry',
    };
    for (const group of PARTNER_GROUPS) {
      const key = `partners.${map[group]}`;
      expect(zhFlat[key], `zh 缺 ${key}`).toBeTruthy();
      expect(enFlat[key], `en 缺 ${key}`).toBeTruthy();
      expect(deFlat[key], `de 缺 ${key}`).toBeTruthy();
    }
  });

  it('countLabel 保留 {{count}} 插值', () => {
    expect(zhFlat['partners.countLabel']).toContain('{{count}}');
    expect(enFlat['partners.countLabel']).toContain('{{count}}');
    expect(deFlat['partners.countLabel']).toContain('{{count}}');
  });

  it('英德文案不得出现关系强化表述', () => {
    const forbidden = [
      /strategic partner/i,
      /key partner/i,
      /preferred partner/i,
      /trusted partner/i,
      /unsere partner\b/i,
      /strategische partner/i,
    ];
    for (const [lang, flat] of [
      ['en', enFlat],
      ['de', deFlat],
    ] as const) {
      for (const [key, value] of Object.entries(flat)) {
        for (const re of forbidden) {
          expect(re.test(value), `${lang}:${key} 含违禁表述 ${re}`).toBe(false);
        }
      }
    }
  });
});
