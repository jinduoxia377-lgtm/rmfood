/**
 * 语言前缀唯一权威（系统规范）
 *
 * 全站约定 —— 三种语言一套规则，与 hreflang 声明一致：
 *   zh-CN → 无前缀      en-US → /en      de-DE → /de
 * URL 的语义是「此 URL 即此语言」，因此路径前缀是语言判定的第一依据
 * （见 i18n.ts：初始语言先看路径前缀，再看 localStorage）。
 *
 * 为什么单独抽一个文件：这套映射此前散落在 5 处（i18n.ts 的 langFromPath、
 * HomeSEO 的 LANG_PREFIX、HomeChrome 的 LANG_PREFIX、landing/SEO 的 LANG_PREFIX、
 * localePath 的 PREFIX），2026-12 加第三种语言（de-DE）时漏掉了几处，
 * 表现为「切到德文后文案变了、URL 仍停在 /en」。这里收成唯一实现，
 * 其余模块只允许消费本文件，禁止再写第二份映射表。
 *
 * 新增语言时只需改 LOCALE_CODES + LOCALE_PREFIX 两处，
 * 路径解析/剥离/语言切换全部自动跟上。
 */

/** 系统支持的语言代码（与 i18n.ts 的 resources / supportedLngs 一致）。 */
export type LocaleCode = 'zh-CN' | 'en-US' | 'de-DE';

/** 支持的语言，顺序即语言切换器的展示顺序：中文 / English / Deutsch。 */
export const LOCALE_CODES: readonly LocaleCode[] = ['zh-CN', 'en-US', 'de-DE'];

/** 语言 → URL 前缀。空串表示无前缀（中文，站点根）。 */
export const LOCALE_PREFIX: Record<LocaleCode, '' | '/en' | '/de'> = {
  'zh-CN': '',
  'en-US': '/en',
  'de-DE': '/de',
};

/**
 * 路径首段 → 语言代码。由 LOCALE_PREFIX 反推，避免再维护一份 'en'/'de' 字面量。
 * 例：{'en': 'en-US', 'de': 'de-DE'}
 */
const CODE_BY_SEGMENT: Record<string, LocaleCode> = Object.fromEntries(
  LOCALE_CODES.filter((code) => LOCALE_PREFIX[code] !== '').map((code) => [
    LOCALE_PREFIX[code].slice(1),
    code,
  ]),
) as Record<string, LocaleCode>;

/**
 * 语言代码归一化：兼容 i18next 的 'en' / 'en-US' 两种写法，
 * 未知语言一律按中文处理（与 fallbackLng 的兜底口径一致）。
 */
export function normalizeLocale(lang: string | undefined): LocaleCode {
  if (!lang) return 'zh-CN';
  if ((LOCALE_CODES as readonly string[]).includes(lang)) return lang as LocaleCode;
  const segment = lang.split('-')[0];
  if (segment === 'zh') return 'zh-CN';
  return CODE_BY_SEGMENT[segment] ?? 'zh-CN';
}

/** 当前语言对应的 URL 前缀（'' | '/en' | '/de'）。 */
export function localePrefix(lang: string | undefined): string {
  return LOCALE_PREFIX[normalizeLocale(lang)];
}

/** 路径前缀对应的语言代码；路径不带语言前缀（中文）时返回 null。 */
export function localeFromPath(pathname: string): LocaleCode | null {
  const segment = pathname.split('/')[1];
  if (!segment) return null;
  return CODE_BY_SEGMENT[segment] ?? null;
}

/** 路径前缀（'' | '/en' | '/de'）；不带前缀返回 ''。 */
export function localePrefixOfPath(pathname: string): string {
  const segment = pathname.split('/')[1];
  return segment && CODE_BY_SEGMENT[segment] ? `/${segment}` : '';
}

/**
 * 剥掉路径上已存在的语言前缀。
 *
 * 只按「完整首段」匹配，避免把 /energy、/demo 这类同字母开头的路径误伤。
 *   '/en/herb-dictionary' → '/herb-dictionary'
 *   '/en'                 → '/'
 *   '/herb-dictionary'    → '/herb-dictionary'（原样）
 */
export function stripLocalePrefix(path: string): string {
  const [, segment, ...rest] = path.split('/');
  if (!segment || !CODE_BY_SEGMENT[segment]) return path;
  return rest.length > 0 ? `/${rest.join('/')}` : '/';
}
