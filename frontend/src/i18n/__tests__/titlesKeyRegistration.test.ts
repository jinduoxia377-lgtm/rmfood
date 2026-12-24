/**
 * titles 命名空间三语一致性 + 路由表引用完整性
 *
 * 两层保护：
 *   1. `titles.*` 的 key 集合在三语必须完全一致（i18n-key-guard.mjs 已把 titles
 *      纳入护栏，这里再做一层单测级校验，CI 只跑 vitest 时也能拦住）。
 *   2. config/routeTitles.ts 里引用的每个 key（含 pages.* / nav.items.*）在三种语言
 *      都必须存在 —— 护栏脚本只比对命名空间内部，管不到「路由表引用了不存在的 key」。
 *      改造前的坑正是这类哑失败：i18next 查不到 key 会把 key 字符串原样显示成标题。
 */
import { describe, expect, it } from 'vitest';
import zh from '@/i18n/zh-CN';
import en from '@/i18n/en-US';
import de from '@/i18n/de-DE';
import { ROUTE_TITLE_RULES, SITE_NAME_KEY } from '@/config/routeTitles';

type Dict = Record<string, unknown>;

const BUNDLES: Record<string, Dict> = {
  'zh-CN': (zh as { translation: Dict }).translation,
  'en-US': (en as { translation: Dict }).translation,
  'de-DE': (de as { translation: Dict }).translation,
};

function flatten(input: unknown, prefix = '', out = new Set<string>()): Set<string> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  for (const [key, value] of Object.entries(input as Dict)) {
    const full = prefix ? `${prefix}.${key}` : key;
    out.add(full);
    if (value && typeof value === 'object' && !Array.isArray(value)) flatten(value, full, out);
  }
  return out;
}

function leafKeys(): Set<string> {
  const out = new Set<string>();
  for (const [locale, dict] of Object.entries(BUNDLES)) {
    [...flatten(dict)].forEach((key) => out.add(`${locale}:${key}`));
  }
  return out;
}

function keysOf(namespace: string, locale: string): string[] {
  return [...flatten(BUNDLES[locale][namespace])].sort();
}

/** 只收集叶子 key（值为字符串），用于「不得为空」检查 */
function leafPaths(input: unknown, prefix = '', out = new Set<string>()): Set<string> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  for (const [key, value] of Object.entries(input as Dict)) {
    const full = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) leafPaths(value, full, out);
    else out.add(full);
  }
  return out;
}

/** 路由表引用的全部 i18n key（站点名 + 每条规则的 key） */
const REFERENCED_KEYS = [...new Set([SITE_NAME_KEY, ...ROUTE_TITLE_RULES.map((r) => r.key)])];

describe('titles 命名空间', () => {
  it('三种语言都注册了 titles', () => {
    for (const [locale, dict] of Object.entries(BUNDLES)) {
      expect(dict.titles, `${locale} 缺少 titles 命名空间`).toBeDefined();
    }
  });

  it('titles.routes 与 titles.detail 的 key 在三语完全一致', () => {
    expect(keysOf('titles', 'en-US')).toEqual(keysOf('titles', 'zh-CN'));
    expect(keysOf('titles', 'de-DE')).toEqual(keysOf('titles', 'zh-CN'));
    expect(keysOf('titles', 'zh-CN').length).toBeGreaterThan(30);
  });

  it('titles.* 不存在空值', () => {
    for (const [locale, dict] of Object.entries(BUNDLES)) {
      const titles = dict.titles as Dict;
      for (const key of leafPaths(titles)) {
        const value = key
          .split('.')
          .reduce<unknown>((acc, part) => (acc as Dict)?.[part], titles);
        expect(typeof value, `${locale} ${key} 不是字符串`).toBe('string');
        expect((value as string).trim(), `${locale} ${key} 为空`).not.toBe('');
      }
    }
  });

  it('路由表引用的 key 在三语都存在', () => {
    for (const locale of Object.keys(BUNDLES)) {
      const all = leafKeys();
      for (const key of REFERENCED_KEYS) {
        expect(all.has(`${locale}:${key}`), `${locale} 缺少路由表引用的 key：${key}`).toBe(true);
      }
    }
  });
});
