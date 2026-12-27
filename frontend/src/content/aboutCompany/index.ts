/**
 * 公司简介页（/about）文案入口。
 *
 * 用法：const c = getAboutCompany(i18n.language);
 * 语言归位规则：de* → 德文，en* → 英文，其余（含 zh*、未知）→ 中文。
 * 本轮 en-US / de-DE 为 TODO 占位（内容仍是中文），待翻译组覆盖。
 */
import type { AboutCompanyCopy } from './types';
import { aboutCompanyZhCN } from './zh-CN';
import { aboutCompanyEnUS } from './en-US';
import { aboutCompanyDeDE } from './de-DE';

export type { AboutCompanyCopy };

export const ABOUT_COMPANY: Record<'zh-CN' | 'en-US' | 'de-DE', AboutCompanyCopy> = {
  'zh-CN': aboutCompanyZhCN,
  'en-US': aboutCompanyEnUS,
  'de-DE': aboutCompanyDeDE,
};

export function getAboutCompany(lang: string): AboutCompanyCopy {
  if (lang.startsWith('de')) return ABOUT_COMPANY['de-DE'];
  if (lang.startsWith('en')) return ABOUT_COMPANY['en-US'];
  return ABOUT_COMPANY['zh-CN'];
}
