/**
 * 市售产品卡片 — 纯展示辅助函数（无 React 依赖，便于单测）
 *
 * 设计原则（对齐 FoodMaterialSearchPanel MaterialCard 金标准）：
 * - OFF 数据诚实：无值/空/Unknown 一律返回 null/空，由调用方决定不渲染，绝不臆造。
 * - 徽章克制：添加剂收敛为「共 N 种」单一徽章；过敏原/污染物截断 +「+N」。
 * - 比价上下文：净含量（规格）+ 每 100g 归一价，让「价格」脱离单位也有意义。
 */

// ── 数据来源徽标（与面板口径一致，抽到此以便卡片独立复用）──
export type OriginBadgeVariant = 'warning' | 'info' | 'neutral' | 'default';

export function getOriginBadge(
  origin?: string,
  source?: string,
): { labelKey: string; tooltipKey: string; variant: OriginBadgeVariant } | null {
  const o = (origin ?? '').toLowerCase();
  const s = (source ?? '').toLowerCase();
  if (o === 'internet_realtime') {
    return { labelKey: 'originRealtimeBadge', tooltipKey: 'originRealtimeTooltip', variant: 'warning' };
  }
  if (o === 'internet_cache') {
    return { labelKey: 'originCacheBadge', tooltipKey: 'originCacheTooltip', variant: 'info' };
  }
  if (o === 'local_reference' || s === 'manual') {
    return { labelKey: 'originLocalBadge', tooltipKey: 'originLocalTooltip', variant: 'neutral' };
  }
  return null;
}

// ── 生态评分配色（按等级映射到 Badge variant）──
export function getEcoscoreColor(grade?: string): string {
  switch (grade) {
    case 'a': return 'success';
    case 'b': return 'info';
    case 'c': return 'primary';
    case 'd': return 'warning';
    default: return 'neutral';
  }
}

// ── 人类可读化：剥掉 OFF 语言前缀（en:e100 → e100 / en:milk → milk）──
export function humanizeTag(tag: string): string {
  return tag.replace(/^[a-z]{2}:/i, '');
}

/** 货币符号：优先用后端 currency 字段（OFF 数据诚实），未知 3 字母码回退 ¥。 */
export function formatCurrencySymbol(currency?: string): string {
  if (!currency) return '¥';
  const code = currency.trim();
  if (!code) return '¥';
  if (code.length <= 1) return code; // 已是符号（如 "¥"、"$"）
  const map: Record<string, string> = {
    CNY: '¥', RMB: '¥', JPY: '¥',
    USD: '$', EUR: '€', GBP: '£', KRW: '₩', HKD: 'HK$', TWD: 'NT$',
  };
  return map[code.toUpperCase()] ?? '¥';
}

// ── 净含量 / 规格：package_size 优先，其次 weight_g / volume_ml 推导 ──
/**
 * 净含量 / 规格：package_size 优先，其次 weight_g / volume_ml 推导。
 * 三者皆无值时返回 null（不渲染，OFF 诚实原则）。
 * 单位不在此拼进 text：weight/volume 分支返回 i18n key（unitKey），由卡片 React 侧 rp() 翻译；
 * package_size 分支的单位已内嵌在数据原始串（如 "400 g e"），照实渲染、不带 unitKey。
 */
export function getSpec(
  packageSize?: string,
  weightG?: number | null,
  volumeMl?: number | null,
): { text: string; unitKey?: 'unitGram' | 'unitMilliliter' } | null {
  const ps = (packageSize ?? '').trim();
  // package_size 若是占位串（如 "Unknown"/"-"）不算数据
  if (ps && !/^(unknown|n\/a|null|-)$/i.test(ps)) {
    return { text: ps };
  }
  if (weightG != null && weightG > 0) {
    return { text: trimNum(weightG), unitKey: 'unitGram' };
  }
  if (volumeMl != null && volumeMl > 0) {
    return { text: trimNum(volumeMl), unitKey: 'unitMilliliter' };
  }
  return null;
}

/** 每 100g 归一价（仅固体 weight_g 有值时计算；液态缺「每100ml」i18n key，故不做，避免口径错误）。 */
export function getPer100gPrice(
  price?: number | null,
  weightG?: number | null,
): number | null {
  if (price == null || price <= 0) return null;
  if (weightG == null || weightG <= 0) return null;
  const per100 = (price / weightG) * 100;
  return Number.isFinite(per100) ? per100 : null;
}

function trimNum(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

// ── 安全信号聚合：是否触发左侧警示描边（过敏原 / 污染物 / 痕迹任一存在）──
export function hasSafetySignal(
  allergens?: string[],
  contaminants?: string[],
  traces?: string[],
): boolean {
  return (allergens?.length ?? 0) > 0 || (contaminants?.length ?? 0) > 0 || (traces?.length ?? 0) > 0;
}

// ── 数据完整度：0-1 → 百分比文本；非法值返回 null（不渲染）──
export function formatDataQuality(dq?: number): string | null {
  if (dq == null || !Number.isFinite(dq) || dq < 0) return null;
  const pct = dq <= 1 ? dq * 100 : dq;
  return `${Math.round(pct)}%`;
}

// ── 营养/健康数据（源自 key_ingredients，OFF 数据诚实：无值不渲染、不臆造占位）──
// 访问模式对齐 RetailProductDetailDrawer：嵌套 nutrition（每100g，克/kcal 存储）优先，
// 缺失时回退读 OFF 完整 nutriments 的 *_100g 家族。抽屉负责完整营养表，这里只做紧凑摘要。

/** 卡面营养摘要取的宏量营养键（克制：只取最高价值的 6 项，完整表交抽屉） */
const CARD_NUTRITION_KEYS = ['energy-kcal', 'fat', 'proteins', 'carbohydrates', 'sugars', 'salt'] as const;

/** 非营养素元字段（绝不当营养素渲染），对齐抽屉 NON_NUTRIENT_PREFIXES */
const NON_NUTRIENT_PREFIXES = [
  'nutrition-score', 'nutriscore', 'nova-group', 'carbon-footprint',
  'environmental', 'ecoscore', 'fruits-vegetables',
];

/**营养素显示单位 key：energy-kcal→unitKcal，其余克族→unitGram（抽屉已换算毫克/微克，卡面只取克族，无需换算）。
 * 纯函数只返回 i18n key，翻译由卡片 React 侧 rp() 完成。 */
function cardNutritionUnit(key: string): 'unitKcal' | 'unitGram' {
  return key === 'energy-kcal' ? 'unitKcal' : 'unitGram';
}

function toFiniteNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
  return null;
}

export interface CardNutrientStat {
  key: string;
  value: number;
  unit: string;
}

/**
 * 提取卡面营养摘要：返回 0-6 项（键顺序固定 CARD_NUTRITION_KEYS）。
 * 双 schema 兼容：嵌套 ki.nutrition（每100g）优先，缺失回退 ki.nutriments 的 *_100g。
 * 仅返回有值(>=0，非 null)的键，无值不进摘要（诚实渲染）。
 */
export function getCardNutritionStats(keyIngredients?: Record<string, unknown> | null): CardNutrientStat[] {
  if (!keyIngredients || typeof keyIngredients !== 'object') return [];
  const ki = keyIngredients;
  const source = new Map<string, unknown>();

  const nutrition = ki.nutrition;
  if (nutrition && typeof nutrition === 'object' && Object.keys(nutrition).length > 0) {
    for (const [k, v] of Object.entries(nutrition as Record<string, unknown>)) source.set(k.toLowerCase(), v);
  } else {
    const nutriments = ki.nutriments;
    if (nutriments && typeof nutriments === 'object') {
      for (const [k, v] of Object.entries(nutriments as Record<string, unknown>)) {
        if (typeof k === 'string' && k.endsWith('_100g')) {
          const base = k.replace(/_100g$/, '').toLowerCase();
          // 元字段排除：不把 carbon-footprint / nutrition-score 等当营养素
          if (NON_NUTRIENT_PREFIXES.some((p) => base.startsWith(p)) || base === 'ph' || base.includes('estimate')) continue;
          source.set(base, v);
        }
      }
    }
  }

  const stats: CardNutrientStat[] = [];
  for (const key of CARD_NUTRITION_KEYS) {
    const raw = source.get(key);
    if (raw == null) continue;
    const value = toFiniteNumber(raw);
    if (value == null) continue;
    stats.push({ key, value, unit: cardNutritionUnit(key) });
  }
  return stats;
}

/** Nutri-Score 营养等级（a-e）：双 schema 兼容 nutrition_grade / 旧实时 nutri_score，归一小写。 */
export function getNutritionGrade(keyIngredients?: Record<string, unknown> | null): string | null {
  if (!keyIngredients || typeof keyIngredients !== 'object') return null;
  const ki = keyIngredients;
  const raw = (ki.nutrition_grade as string | undefined) ?? (ki.nutri_score as string | undefined);
  if (raw == null || raw === '') return null;
  const grade = String(raw).toLowerCase();
  return ['a', 'b', 'c', 'd', 'e'].includes(grade) ? grade : null;
}

/** NOVA 超加工分级（1-4）：无合法值返回 null（不渲染）。 */
export function getNovaGroup(keyIngredients?: Record<string, unknown> | null): number | null {
  if (!keyIngredients || typeof keyIngredients !== 'object') return null;
  const n = keyIngredients.nova_group;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 1 || n > 4) return null;
  return n;
}

/** Nutri-Score 等级 → Badge variant 配色（对齐抽屉 getEcoscoreVariant 口径）。 */
export function getNutritionGradeVariant(grade?: string | null): string {
  switch (grade) {
    case 'a':
    case 'b': return 'success';
    case 'c': return 'warning';
    case 'd': return 'warning';
    case 'e': return 'destructive';
    default: return 'neutral';
  }
}

// ── 徽章封顶（去拥挤，框架 C）：总可见上限 + 低优先级折叠 + 诚实「+N」 ──
/** 卡面徽章总可见上限（含折叠指示「+N」那一枚）。克制不洪水：最坏不再堆 ~10 枚。 */
export const MAX_VISIBLE_BADGES = 7;

/** 一个待渲染徽章的轻量描述（无 React 依赖，便于纯函数单测）。
 *  - id：稳定标识，调用方用它把 id 映射回真实徽章节点渲染。
 *  - label：已本地化的可见文案，折叠时进入「+N」tooltip，诚实列出被隐藏了什么。
 *  - safety：过敏原/污染物等真实危害信号 → 永不折叠（铁律）。
 */
export interface BadgeSlot {
  id: string;
  label: string;
  safety?: boolean;
}

export interface BadgeFoldResult {
  /** 按优先级顺序、应渲染的徽章 id（顺序与传入 slots 一致） */
  visibleIds: string[];
  /** 被折叠的低优先级徽章数（>0 时调用方渲染「+N」） */
  hiddenCount: number;
  /** 被折叠徽章的本地化文案，供「+N」tooltip 诚实披露 */
  hiddenLabels: string[];
}

/**
 * 徽章封顶：最多展示 MAX_VISIBLE_BADGES 枚。安全徽章（safety）无条件全保留，
 * 非安全徽章按给定优先级顺序保留，超出预算者折叠。保留原始顺序（不重排），
 * 因此调用方只需把 slots 按优先级 P1→P4 排好即可。
 * 折叠必诚实：返回 hiddenCount/hiddenLabels，由调用方渲染「+N」+ tooltip，绝不静默丢信息。
 */
export function foldBadgesByCap(slots: BadgeSlot[]): BadgeFoldResult {
  const safetyCount = slots.filter((s) => s.safety).length;
  // 为折叠指示「+N」预留 1 枚额度：即便安全徽章吃满，也保证「+N」可见（诚实提示不丢）。
  const foldableBudget = Math.max(0, MAX_VISIBLE_BADGES - safetyCount - 1);
  const visibleIds: string[] = [];
  const hiddenLabels: string[] = [];
  let foldableKept = 0;
  for (const s of slots) {
    if (s.safety) {
      visibleIds.push(s.id);
    } else if (foldableKept < foldableBudget) {
      visibleIds.push(s.id);
      foldableKept += 1;
    } else {
      hiddenLabels.push(s.label);
    }
  }
  return { visibleIds, hiddenCount: hiddenLabels.length, hiddenLabels };
}

/** generic_name（通用品类名）：非占位串才返回（Unknown/-/空 不算数据）。 */
export function getGenericName(keyIngredients?: Record<string, unknown> | null): string | null {
  if (!keyIngredients || typeof keyIngredients !== 'object') return null;
  const g = keyIngredients.generic_name;
  if (typeof g !== 'string') return null;
  const trimmed = g.trim();
  if (!trimmed || /^(unknown|n\/a|null|-)$/i.test(trimmed)) return null;
  return trimmed;
}