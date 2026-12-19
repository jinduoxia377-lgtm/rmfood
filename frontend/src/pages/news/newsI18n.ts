/**
 * 新闻页共用小工具（日期 / 阅读时长 / 分类名 / 语言）
 *
 * 集中一处，避免每个页面各写一份 `Intl.DateTimeFormat` 与分类兜底逻辑。
 * 日期只用 `Intl`，不引 date-fns（避免三语 locale 包体）。
 */
import { useTranslation } from 'react-i18next';
import { normalizeLocale, type LocaleCode } from '@/i18n/localePrefixes';

/**
 * 这些 helper 只接受本模块自己拼出的**动态 key**（如 `pages.news.categories.${code}`）。
 * i18next 的 `t` 签名对 key 做字面量收窄，动态 key 会被判为不兼容；
 * 这里把动态 key 的调用点统一收敛到本模块，页面层照常 `t('pages.news.…')` 保持类型安全。
 */
export type NewsTranslateFn = (key: string, options?: Record<string, unknown>) => string;

/** i18n 语言 → 归一化 locale（zh-CN / en-US / de-DE） */
export function useNewsLocale(): LocaleCode {
  const { i18n } = useTranslation();
  return normalizeLocale(i18n.language);
}

/**
 * 后端分类名兜底：后端已按 locale 返回本地化 `name`，缺失时用 i18n 文案。
 * 未知 code 原样返回（不吞掉后端新增分类）。
 */
export function newsCategoryLabel(
  t: NewsTranslateFn,
  category: { code: string; name?: string | null } | null | undefined,
): string {
  if (!category) return '';
  if (category.name && category.name.trim()) return category.name;
  const translated = t(`pages.news.categories.${category.code}`);
  return translated === `pages.news.categories.${category.code}` ? category.code : translated;
}

/** 日期格式化：`2026-12-18` / `Dec 18, 2026` / `18. Dez. 2026`（按当前语言） */
export function formatNewsDate(value: string | null | undefined, locale: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/** `<time datetime>` 用的机器可读值（ISO 8601） */
export function newsDateAttribute(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  return date.toISOString();
}

/**
 * 阅读时长文案。
 *
 * ⚠️ 插值变量用 `minutes` 而不是 `count`：i18next 见到 `count` 会走复数键查找
 * （`readingTime_one` / `readingTime_other`），三语都没有这些键，行为依赖版本差异。
 * 换成非保留名后是普通插值，结果稳定。
 */
export function newsReadingTime(t: NewsTranslateFn, minutes: number | null | undefined): string {
  const value = Math.max(1, Math.round(minutes ?? 1));
  return t('pages.news.list.readingTime', { minutes: value });
}

/** 阅读量文案（同上：`views` 而非 `count`） */
export function newsViewsText(t: NewsTranslateFn, views: number | null | undefined): string {
  return t('pages.news.list.views', { views: Math.max(0, Math.round(views ?? 0)) });
}
