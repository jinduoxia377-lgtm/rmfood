/**
 * herbTagLabel — 中药材标签的界面翻译
 *
 * 适配层（api/catalog.ts）是语言无关的，只能给出中文兜底标签；
 * 其中「药食同源」「有毒」「未分类」是适配层按布尔字段/空分类生成的固定文案，
 * 必须在界面层翻译，否则 en/de 页面会露出中文。
 *
 * 分类名等数据源原文不在这里翻译（属于数据值），函数返回 null 表示保持原样。
 */
import type { TFunction } from 'i18next';
import {
  HERB_TAG_FOOD_HOMOLOGY,
  HERB_TAG_TOXIC,
  UNCLASSIFIED,
} from '@/api/catalog';

/** 固定标签 → i18n 键后缀；不在表里的标签是数据值，不翻译 */
const TAG_I18N_KEYS: Record<string, string> = {
  [HERB_TAG_FOOD_HOMOLOGY]: 'tagFoodHomology',
  [HERB_TAG_TOXIC]: 'tagToxic',
  [UNCLASSIFIED]: 'tagUnclassified',
};

/**
 * 翻译固定标签；返回 null 表示该标签是数据值，调用方应原样展示。
 */
export function translateHerbTagLabel(
  t: TFunction,
  namespace: string,
  label: string,
): string | null {
  const key = TAG_I18N_KEYS[label];
  return key ? t(`${namespace}.${key}`) : null;
}
