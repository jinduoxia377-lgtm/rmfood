/**
 * resolveCatalogFieldLabel — 详情字段标签的唯一解析入口
 *
 * 规则：优先用页面语言包里的 `pages.<namespace>.fields.<catalogFieldKey>`，
 * 缺翻译时回落到数据自带的中文标签（`catalogFieldLabel`），最后回落 key 本身。
 * 两个详情页共用，避免同一套回落规则写两遍后走偏。
 */
import type { TFunction } from 'i18next';
import type { CatalogField } from '@/types/catalog';

export function resolveCatalogFieldLabel(
  t: TFunction,
  namespace: string,
  field: CatalogField,
): string {
  return t(`${namespace}.fields.${field.catalogFieldKey}`, {
    defaultValue: field.catalogFieldLabel ?? field.catalogFieldKey,
  });
}
