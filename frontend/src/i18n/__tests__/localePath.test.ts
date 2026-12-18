/**
 * 语言前缀 / localePath 回归测试
 *
 * 锁两件事：
 * 1) 三种语言（zh-CN / en-US / de-DE）的前缀规则来自同一张表，路径解析与 URL 生成自洽；
 * 2) 目录页详情子路径也要带前缀，且从 /en/... 切到德文/中文时必须替换前缀而不是原样返回
 *    —— 实测该场景曾出现「文案已变德文、URL 仍停在 /en」的不一致。
 */
import { describe, expect, it } from 'vitest';
import {
  LOCALE_CODES,
  LOCALE_PREFIX,
  localeFromPath,
  localePrefix,
  localePrefixOfPath,
  normalizeLocale,
  stripLocalePrefix,
} from '@/i18n/localePrefixes';
import { localePath } from '@/i18n/localePath';

describe('localePrefixes（三种语言的唯一权威）', () => {
  it('三语前缀：中文无前缀，英文 /en，德文 /de', () => {
    expect(LOCALE_CODES).toEqual(['zh-CN', 'en-US', 'de-DE']);
    expect(LOCALE_PREFIX).toEqual({ 'zh-CN': '', 'en-US': '/en', 'de-DE': '/de' });
    expect(localePrefix('zh-CN')).toBe('');
    expect(localePrefix('en-US')).toBe('/en');
    expect(localePrefix('de-DE')).toBe('/de');
  });

  it('兼容 i18next 的短写法，未知语言按中文兜底', () => {
    expect(localePrefix('en')).toBe('/en');
    expect(localePrefix('de')).toBe('/de');
    expect(localePrefix(undefined)).toBe('');
    expect(localePrefix('fr-FR')).toBe('');
    expect(normalizeLocale('en')).toBe('en-US');
    expect(normalizeLocale('zh')).toBe('zh-CN');
    expect(normalizeLocale('fr-FR')).toBe('zh-CN');
  });

  it('解析路径前缀：只认完整首段，不误伤同字母开头的路径', () => {
    expect(localeFromPath('/en/herb-dictionary')).toBe('en-US');
    expect(localeFromPath('/de')).toBe('de-DE');
    expect(localeFromPath('/herb-dictionary')).toBeNull();
    expect(localeFromPath('/energy')).toBeNull();
    expect(localePrefixOfPath('/en/peptide-dictionary')).toBe('/en');
    expect(localePrefixOfPath('/de')).toBe('/de');
    expect(localePrefixOfPath('/energy')).toBe('');
  });

  it('剥离前缀：/en → /，/en/x → /x，裸路径原样', () => {
    expect(stripLocalePrefix('/en')).toBe('/');
    expect(stripLocalePrefix('/en/')).toBe('/');
    expect(stripLocalePrefix('/en/herb-dictionary')).toBe('/herb-dictionary');
    expect(stripLocalePrefix('/de/peptide-dictionary/LP-13')).toBe('/peptide-dictionary/LP-13');
    expect(stripLocalePrefix('/herb-dictionary')).toBe('/herb-dictionary');
    expect(stripLocalePrefix('/energy')).toBe('/energy');
  });

  it('三语 × 前缀 自洽：解析、剥离、再拼接回到原值', () => {
    for (const code of LOCALE_CODES) {
      const prefix = localePrefix(code);
      const path = `${prefix}/herb-dictionary`;
      expect(localePrefixOfPath(path)).toBe(prefix);
      expect(localeFromPath(path)).toBe(prefix === '' ? null : code);
      expect(stripLocalePrefix(path)).toBe('/herb-dictionary');
    }
  });
});

describe('localePath', () => {
  it('中文不添加前缀', () => {
    expect(localePath('/peptide-dictionary', 'zh-CN')).toBe('/peptide-dictionary');
  });

  it('英文/德文为目录页与详情子路径加前缀', () => {
    expect(localePath('/peptide-dictionary', 'en-US')).toBe('/en/peptide-dictionary');
    expect(localePath('/peptide-dictionary/LP-13', 'en-US')).toBe('/en/peptide-dictionary/LP-13');
    expect(localePath('/herb-dictionary/1351', 'de-DE')).toBe('/de/herb-dictionary/1351');
  });

  it('已带前缀时替换而不是叠加（切换语言的场景）', () => {
    expect(localePath('/en/herb-dictionary', 'de-DE')).toBe('/de/herb-dictionary');
    expect(localePath('/de/peptide-dictionary/LP-13', 'en-US')).toBe('/en/peptide-dictionary/LP-13');
    expect(localePath('/en/peptide-dictionary', 'zh-CN')).toBe('/peptide-dictionary');
    expect(localePath('/de/peptide-dictionary', 'de-DE')).toBe('/de/peptide-dictionary');
  });

  it('任意语言前缀 → 任意目标语言（语言切换器全覆盖）', () => {
    const sources = ['/peptide-dictionary', '/en/peptide-dictionary', '/de/peptide-dictionary'];
    for (const source of sources) {
      for (const code of LOCALE_CODES) {
        expect(localePath(source, code)).toBe(`${localePrefix(code)}/peptide-dictionary`);
      }
    }
  });

  it('首页映射为语言根路径', () => {
    expect(localePath('/', 'en-US')).toBe('/en');
    expect(localePath('/en', 'de-DE')).toBe('/de');
    expect(localePath('/', 'zh-CN')).toBe('/');
    expect(localePath('/en', 'zh-CN')).toBe('/');
    expect(localePath('/de', 'en-US')).toBe('/en');
  });

  it('查询串与哈希原样保留', () => {
    expect(localePath('/herb-dictionary?category=补虚药', 'en-US')).toBe(
      '/en/herb-dictionary?category=补虚药',
    );
    expect(localePath('/peptide-dictionary/LP-01#spec', 'de-DE')).toBe(
      '/de/peptide-dictionary/LP-01#spec',
    );
  });

  it('不在白名单内的路径原样返回（不制造 404）', () => {
    expect(localePath('/login', 'en-US')).toBe('/login');
    expect(localePath('/faqs', 'de-DE')).toBe('/faqs');
    expect(localePath('/terminology', 'en-US')).toBe('/terminology');
    // 白名单是「目录根路径」，同名前缀的其他路径不能被误判
    expect(localePath('/peptide-dictionary-extra', 'en-US')).toBe('/peptide-dictionary-extra');
  });
});
