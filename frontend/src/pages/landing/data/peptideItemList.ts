/**
 * 食源性多肽原料供应目录 — JSON-LD ItemList 单一来源（纯函数）
 *
 * 背景：ItemList 的生成逻辑此前在两处逐字复刻——
 *   - SEO.tsx（运行时 SPA 注入的 JSON-LD）
 *   - scripts/build-static-peptide-section.ts 的 renderItemListJsonLd()（静态页构建）
 * 任何改动（加字段、改 description 拼接、换分隔符）若只改一处，静态页与 SPA 口径会立刻脱节。
 * 本模块抽成纯函数，两处共用，彻底消除双源。
 *
 * 约束：无 React 依赖、无 i18n、无 DOM —— 纯数据 → 纯对象的映射，可被 SPA 与 Node 构建脚本共用。
 * URL 口径：与 SEO.tsx 一致，统一用 apex 域 `https://rmfood.cn`（无 www）。
 */

import { peptideMaterials } from './peptideMaterials';

/**
 * 本模块同时被 SPA 与 Node 构建脚本（scripts/build-static-peptide-section.ts）导入，
 * 不能用 import.meta.env（Node 侧没有），故此处保留字面量，与 config/site.ts 的默认值保持一致。
 */
const SITE_ORIGIN = 'https://rmfood.cn';

export function buildPeptideItemList(): object {
  return {
    '@type': 'ItemList',
    '@id': `${SITE_ORIGIN}/#peptide-materials`,
    name: '食源性多肽原料供应目录',
    numberOfItems: peptideMaterials.length,
    itemListOrder: 'ItemListUnordered',
    itemListElement: peptideMaterials.map((material, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      item: {
        '@type': 'Thing',
        name: material.name.zh,
        description:
          `来源蛋白：${material.sourceProtein.zh}；` +
          `代表序列：${material.peptides.join('、')}；` +
          `过敏原：${material.allergen.zh}；` +
          `证据：${material.evidenceNote.zh}`,
        url: `${SITE_ORIGIN}/#material-${material.id}`,
      },
    })),
  };
}
