/**
 * 食源活性多肽目录加载器
 *
 * 数据源：`src/knowledge/peptide-catalog.json`
 *   —— 由附件《莱茵_食源活性多肽专用数据_24种_V1.0.docx》/《…_V1.0.xlsx》
 *   （文件编号 LY-PEP-2026-03，2026-12）逐表转录，24 条 × 35～39 个详情字段。
 *   转录铁律：只搬原文，不补写不推断，【待核】【建议值】原样保留。
 *
 * 与 `pages/landing/data/peptideMaterials.ts` 的区别：
 *   后者是落地页「食源性多肽原料供应目录」（15 类 L1 原料、含供应商/COA 口径），
 *   本文件是莱茵 24 种活性多肽的专用数据（含工艺卡、放行规格、证据与法规边界），
 *   两套数据口径不同，不可互相替换或合并统计。
 *
 * 本模块只做纯数据读取与检索，不含 React / i18n / DOM，可被页面、测试与脚本共用。
 */
import type {
  CatalogCategory,
  CatalogDataset,
  CatalogItem,
} from '@/types/catalog';

/**
 * 全局「数据说明」：JSON `_meta` 的显式类型。
 *
 * 源文件本身带四张全局表（xlsx S4 证据图例 / S7 数据缺口 / S9 标注图例 + 范围声明），
 * 它们是理解条目字段的前提（例如【建议值】= 本汇编提出的参数，非既成事实；
 * S7 缺口清单说明哪些值还没实测）。因此不再像首版那样把 `_meta` 整块丢弃，
 * 而是原样导出，由页面单独渲染「数据说明」区。
 *
 * 字段名与 JSON 的 `_meta` 键一一对应，不做任何重命名，避免两套命名。
 */
export interface CatalogAnnotationLegendEntry {
  /** 标注名，含【】原样，如 `【建议值】` */
  catalogLegendKey: string;
  /** 该标注的定义（源表 S9「定义」列） */
  catalogLegendMeaning: string;
  /** 使用场景（源表 S9「使用场景」列） */
  catalogLegendUsage: string;
}

export interface CatalogEvidenceLegendEntry {
  /** 证据档位，如 `临床已证实` */
  catalogEvidenceGrade: string;
  /** 该档位的原始含义（源表 S4「原始含义」列） */
  catalogEvidenceMeaning: string;
  /** 该档位在中国可否标示，如 `否（食品语境）` */
  catalogEvidenceChinaClaimable: string;
  /** 该档位在对外材料中的处理方式，如 `只能作研究背景` */
  catalogEvidenceHandling: string;
}

export interface CatalogDataGapEntry {
  /** 缺口编号，如 `G-01` */
  catalogGapId: string;
  /** 缺什么数据，如 `GK-22 含量实测` */
  catalogGapItem: string;
  /** 现状（源表 S7「现状」列） */
  catalogGapStatus: string;
  /** 影响（源表 S7「影响」列） */
  catalogGapImpact: string;
  /** 补齐方式（源表 S7「补齐方式」列） */
  catalogGapAction: string;
  /** 优先级，源表 S7 原样字面量 `P0` / `P1` / `P2` */
  catalogGapPriority: 'P0' | 'P1' | 'P2' | string;
}

/**
 * 食源肽原料轴：food_materials id 161–175 与辞条编号的人工编排映射。
 * 辞条编号不是数据库外键，计数为数据库实查值。
 */
export interface CatalogIngredientAxisEntry {
  catalogIngredientName: string;
  catalogIngredientDbId: number;
  catalogIngredientFamily: string;
  catalogIngredientCodes: string[];
  catalogIngredientLiteratureCount: number;
  catalogIngredientSyntheticCount: number;
}

export interface CatalogMeta {
  /** 转录口径说明（纳入了哪些表、哪些没纳入、何处两源并存） */
  catalogDatasetNote: string;
  /** 入库快照日期（附件落库日，非源文件声明日期） */
  catalogSnapshotDate: string;
  /** 条目总数（与分类计数之和一致） */
  catalogItemCount: number;
  /** 文献级条目数（LP-25 起、标签为「仅临床前研究」） */
  catalogLiteratureEntryCount?: number;
  /** 计算生成层条目数（标签为「计算生成（未验证）」） */
  catalogSyntheticEntryCount?: number;
  /** 待补数据层条目数（标签为「待补数据」，数据库尚无活性肽记录） */
  catalogPendingEntryCount?: number;
  /** 仅计算预测（分子对接，无体外实测）条目数 */
  catalogInSilicoEntryCount?: number;
  /** 纳入范围声明（哪些 sheet/表进了目录页） */
  catalogDatasetScope: string;
  /** 7 类标注图例（xlsx S9「类别=标注」） */
  catalogAnnotationLegend: CatalogAnnotationLegendEntry[];
  /** 4 档证据图例（xlsx S4 全表） */
  catalogEvidenceLegend: CatalogEvidenceLegendEntry[];
  /** 24 条数据缺口（xlsx S7 全表 + 本轮扩容与数据盘点新增） */
  catalogDataGaps: CatalogDataGapEntry[];
  /** 食源肽原料轴：15 类原料 ↔ 辞条编号 */
  catalogIngredientAxis?: CatalogIngredientAxisEntry[];
  /** 原料轴口径说明 */
  catalogIngredientAxisNote?: string;
  /** 脱敏规则版本（SAN-V1.1）：公开版数据由生成器按该版规则脱敏后写入 */
  catalogSanitizationVersion: string;
  /** 脱敏生成时刻（ISO 8601，带时区） */
  catalogSanitizedAt: string;
  /** 脱敏规则文档路径（仓库内相对路径，供内部对账） */
  catalogSanitizationRulesRef: string;
  /** 面向访客的一句话披露声明：哪些工艺信息属企业机密未披露 */
  catalogDisclosureNotice: string;
  /** 条目级原文哈希（sha256 前 12 位，不含原文），用于内部对账 */
  catalogSourceHashes: Record<string, string>;
}

/** JSON 结构：CatalogDataset + 转录说明元数据 */
interface PeptideCatalogJson extends CatalogDataset {
  _meta?: CatalogMeta;
}

let cache: CatalogDataset | null = null;
let metaCache: CatalogMeta | null = null;

/**
 * 加载多肽目录。
 *
 * 用动态 import 而不是顶层静态 import：数据只应进入本页面的异步 chunk，
 * 不能被打进与中药材页共用的 api 模块，否则公开首页的无关访客也要下载。
 */
export async function loadPeptideCatalog(): Promise<CatalogDataset> {
  if (cache) return cache;
  const mod = (await import('@/knowledge/peptide-catalog.json')) as unknown as {
    default: PeptideCatalogJson;
  };
  const { _meta: _ignored, ...dataset } = mod.default;
  cache = dataset as CatalogDataset;
  return cache;
}

/**
 * 加载全局「数据说明」（`_meta`）。
 *
 * 与 `loadPeptideCatalog()` 分开导出：条目列表页多数场景不需要图例与缺口表，
 * 只有「数据说明」区与详情页脚注需要，避免调用方为了一个说明区块去解构整个数据集。
 * 两者共用同一次动态 import，不会重复下载 JSON。
 */
export async function loadPeptideCatalogMeta(): Promise<CatalogMeta> {
  if (metaCache) return metaCache;
  const mod = (await import('@/knowledge/peptide-catalog.json')) as unknown as {
    default: PeptideCatalogJson;
  };
  const meta = mod.default._meta;
  // 缺 `_meta` 说明 JSON 不是由生成器产出的，宁可显式失败也不要静默渲染空说明区
  if (!meta) throw new Error('peptide-catalog.json 缺少 _meta（数据说明区无法渲染）');
  metaCache = meta;
  return metaCache;
}

/** 全部条目（按分类顺序展平） */
export function flattenCatalogItems(dataset: CatalogDataset): CatalogItem[] {
  return dataset.catalogCategories.flatMap((category) => category.catalogCategoryItems);
}

/** 条目总数 */
export function countCatalogItems(dataset: CatalogDataset): number {
  return dataset.catalogCategories.reduce((sum, c) => sum + c.catalogCategoryItems.length, 0);
}

/**
 * 检索条目。
 *
 * 覆盖 GLBiochem 辞典的三种检索口径：名称 / 序列 / 缩写。
 * 匹配范围：中文名、英文名、别名、编号、以及所有 sequence 类字段值。
 */
export function searchCatalogItems(dataset: CatalogDataset, query: string): CatalogItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return flattenCatalogItems(dataset);
  return flattenCatalogItems(dataset).filter((item) => {
    const haystack = [
      item.catalogItemId,
      item.catalogItemCode,
      item.catalogItemName,
      item.catalogItemNameEn ?? '',
      item.catalogItemAlias ?? '',
      item.catalogItemSource,
      item.catalogItemSummary,
      ...item.catalogItemDetailFields
        .filter((field) => field.catalogFieldKind === 'sequence')
        .map((field) => field.catalogFieldValue),
    ];
    return haystack.some((text) => text.toLowerCase().includes(q));
  });
}

/**
 * 按分类过滤；`categoryId` 为空表示全部分类。
 * 返回仍保持「分类 → 条目」结构，空分类自动剔除，供分组视图直接渲染。
 */
export function filterCatalogCategories(
  dataset: CatalogDataset,
  categoryId: string | null,
  items?: CatalogItem[],
): CatalogCategory[] {
  const allow = items ? new Set(items.map((item) => item.catalogItemId)) : null;
  return dataset.catalogCategories
    .filter((category) => !categoryId || category.catalogCategoryId === categoryId)
    .map((category) => {
      const kept = allow
        ? category.catalogCategoryItems.filter((item) => allow.has(item.catalogItemId))
        : category.catalogCategoryItems;
      return { ...category, catalogCategoryCount: kept.length, catalogCategoryItems: kept };
    })
    .filter((category) => category.catalogCategoryItems.length > 0);
}

/** 按 id（莱茵编号）取条目；不存在返回 null */
export function getCatalogItem(dataset: CatalogDataset, itemId: string): CatalogItem | null {
  for (const category of dataset.catalogCategories) {
    const hit = category.catalogCategoryItems.find((item) => item.catalogItemId === itemId);
    if (hit) return hit;
  }
  return null;
}

/** 条目所属分类名（详情页面包屑用） */
export function getCatalogCategoryOfItem(
  dataset: CatalogDataset,
  itemId: string,
): CatalogCategory | null {
  return (
    dataset.catalogCategories.find((category) =>
      category.catalogCategoryItems.some((item) => item.catalogItemId === itemId),
    ) ?? null
  );
}

/**
 * 同类条目（详情页「相似条目」区）。
 *
 * 不额外声明条目间关系：只取同分类、排除自身、按编号升序，
 * 避免凭空生成「相似」结论。
 */
export function getRelatedCatalogItems(
  dataset: CatalogDataset,
  item: CatalogItem,
  limit = 5,
): CatalogItem[] {
  const category = getCatalogCategoryOfItem(dataset, item.catalogItemId);
  if (!category) return [];
  return category.catalogCategoryItems
    .filter((candidate) => candidate.catalogItemId !== item.catalogItemId)
    .sort((a, b) => a.catalogItemCode.localeCompare(b.catalogItemCode))
    .slice(0, limit);
}

export default loadPeptideCatalog;
