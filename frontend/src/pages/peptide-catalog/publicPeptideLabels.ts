/**
 * 公开序列库的展示标签与数值格式（列表区 / 详情页共用）
 *
 * 数据层给的是受控码与中文类名（chainClass、activity、provenance、traceability），
 * 这里只做「受控码 → 三语标签」的映射；未知值原样回退，不猜测、不丢弃。
 */
import type { TFunction } from 'i18next';
import type { PublicPeptideCategory, PublicPeptidePartition } from '@/api/publicPeptideCatalog';

export const NS = 'pages.peptideCatalog';

/** 4 个食源分区的固定展示顺序（other 是后端非食源码，不进入家族区） */
export const FAMILY_PARTITION_ORDER: readonly PublicPeptidePartition[] = [
  'milk',
  'plant',
  'animal',
  'aquatic',
];

const PARTITION_LABEL_KEYS: Record<string, string> = {
  milk: 'familyPartitionMilk',
  plant: 'familyPartitionPlant',
  animal: 'familyPartitionAnimal',
  aquatic: 'familyPartitionAquatic',
  other: 'familyPartitionOther',
};

export function partitionLabel(partition: string, t: TFunction): string {
  const key = PARTITION_LABEL_KEYS[partition];
  return key ? t(`${NS}.${key}`) : partition;
}

/** 22 个食源家族 = 分区不是 other 的类别（other 的 5 个码文献确证数为 0） */
export function isFoodFamily(category: PublicPeptideCategory): boolean {
  return category.partition !== 'other';
}

/** 链长四档：数据层给中文类名，界面按当前语言翻译；未知值原样显示 */
const CHAIN_LABEL_KEYS: Record<string, string> = {
  '二/三肽': 'sequenceFilterChain2to3',
  短肽: 'sequenceFilterChain4to10',
  中肽: 'sequenceFilterChain11to30',
  长肽: 'sequenceFilterChain31plus',
};

export function chainClassLabel(chainClass: string, t: TFunction): string {
  const key = CHAIN_LABEL_KEYS[chainClass];
  return key ? t(`${NS}.${key}`) : chainClass;
}

/** 活性受控码：9 个当前公开集出现的码；未来新增码回退为原码 */
export const PUBLIC_ACTIVITY_CODES = [
  'ACE-INH',
  'ANTIOX',
  'OTHER-BIOACTIVE',
  'SKIN',
  'DPP4-INH',
  'ANTIMICROB',
  'ANTIDIABETIC',
  'ANTI-INFLAM',
  'ANTITUMOR',
] as const;

export function activityLabel(code: string, t: TFunction): string {
  return t(`${NS}.activityLabels.${code}`, { defaultValue: code });
}

/** 链长筛选下拉：值与后端 chain 参数一致 */
export const PUBLIC_CHAIN_OPTIONS = [
  { value: '2-3', labelKey: 'sequenceFilterChain2to3' },
  { value: '4-10', labelKey: 'sequenceFilterChain4to10' },
  { value: '11-30', labelKey: 'sequenceFilterChain11to30' },
  { value: '31+', labelKey: 'sequenceFilterChain31plus' },
] as const;

/** 整数计数统一用英文分组（7,560），与方案口径文案保持一致 */
export function formatCount(value: number): string {
  return Number.isFinite(value) ? new Intl.NumberFormat('en-US').format(value) : '—';
}

/** 理化数值：保留至多 2 位小数；null/NaN 显示「—」，不填 0 冒充 */
export function formatMetric(value: number | null | undefined, lang: string): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(value);
}

export function provenanceLabel(value: string | null | undefined, t: TFunction): string {
  if (!value) return '—';
  if (value === 'literature_confirmed') return t(`${NS}.sequenceDetailProvenanceLiterature`);
  return value;
}

export function traceabilityLabel(value: string | null | undefined, t: TFunction): string {
  if (!value) return '—';
  if (value === 'doi') return t(`${NS}.sequenceDetailTraceabilityDoi`);
  if (value === 'database') return t(`${NS}.sequenceDetailTraceabilityDatabase`);
  if (value === 'none') return t(`${NS}.sequenceDetailTraceabilityNone`);
  return value;
}

export function mechanismLabel(value: string | null | undefined, t: TFunction): string {
  if (!value) return '—';
  if (value === 'LIT_MECHANISM') return t(`${NS}.sequenceDetailMechanismLit`);
  return value;
}

/** DOI 统一走 doi.org 解析；空值不造链接 */
export function doiHref(doi: string | null | undefined): string | null {
  const value = doi?.trim();
  return value ? `https://doi.org/${value}` : null;
}
