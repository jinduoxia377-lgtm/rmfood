/**
 * 稳定性结果「参数来源 / 置信度」展示辅助（纯函数）
 *
 * 后端 stability_router.py 的返回体在 ingredient_contribution 中新增：
 *   params_source: 'curated' | 'db-derived' | 'unknown' | 'unsupported' | 'catalog_only'
 *   confidence: 0-1
 *   derived_from: 推导依据字符串
 *   unsupported_reason: 仅 unsupported / catalog_only 时存在
 * 顶层新增 coverage: { requested, curated, db_derived, unknown, unsupported, catalog_only }
 *
 * `catalog_only`：RMCHM 药材目录（765 味）收录、但本系统无 Arrhenius 参数的药材
 * （仍用保守默认参数计算，不是「非药材」）。
 *
 * 本模块只做纯映射，便于单测，不引入任何 React 依赖。
 */

export type StabilityParamsSource =
  | 'curated'
  | 'db-derived'
  | 'unknown'
  | 'unsupported'
  | 'catalog_only';

export interface StabilityIngredientParamsView {
  name: string;
  paramsSource: StabilityParamsSource;
  confidence: number | null;
  derivedFrom: string | null;
  unsupportedReason: string | null;
}

export interface StabilityCoverageView {
  requested: number;
  curated: number;
  dbDerived: number;
  unknown: number;
  unsupported: number;
  catalogOnly: number;
}

const VALID_SOURCES: StabilityParamsSource[] = [
  'curated',
  'db-derived',
  'unknown',
  'unsupported',
  'catalog_only',
];

/** 把后端/旧缓存里的任意值收敛到合法 params_source（默认 unknown）。 */
export function toParamsSource(value: unknown): StabilityParamsSource {
  return (VALID_SOURCES as string[]).includes(String(value))
    ? (String(value) as StabilityParamsSource)
    : 'unknown';
}

/** params_source → i18n key（ai.stability.params.*）。 */
export function paramsSourceI18nKey(source: unknown): string {
  switch (toParamsSource(source)) {
    case 'curated':
      return 'ai.stability.params.sourceCurated';
    case 'db-derived':
      return 'ai.stability.params.sourceDbDerived';
    case 'unsupported':
      return 'ai.stability.params.sourceUnsupported';
    case 'catalog_only':
      return 'ai.stability.params.sourceCatalogOnly';
    case 'unknown':
    default:
      return 'ai.stability.params.sourceUnknown';
  }
}

/** params_source → Badge variant（与 ui/Badge 的 variant 枚举对齐）。
 *
 * `catalog_only` 用 warning 而不是 info：它与 unknown 一样走保守默认参数计算
 * （不是真实 Arrhenius 参数），badge 不能像 db-derived（info）那样看起来「有真参数」；
 * 同时它不是非药材，所以也不能用 danger。
 */
export function paramsSourceVariant(
  source: unknown,
): 'success' | 'info' | 'warning' | 'danger' | 'neutral' {
  switch (toParamsSource(source)) {
    case 'curated':
      return 'success';
    case 'db-derived':
      return 'info';
    case 'unsupported':
      return 'danger';
    case 'catalog_only':
    case 'unknown':
    default:
      return 'warning';
  }
}

/** 置信度展示：保留两位小数；空值返回空串（不显示伪置信度）。
 *
 * ⚠️ `Number(null) === 0`、`Number('') === 0`，若直接 `Number()` 收敛，
 * 缺失置信度会被显示成「0.00」，等于向用户展示一个并不存在的「置信度为零」。
 * 因此先显式排除 null / undefined / 空串 / 布尔，再走数值校验；
 * 真实的数值 0 仍然显示为 '0.00'（低置信度是有效信息，不能吞掉）。
 */
export function formatConfidence(confidence: unknown): string {
  if (confidence === null || confidence === undefined || confidence === '') return '';
  if (typeof confidence === 'boolean') return '';
  const value = Number(confidence);
  if (!Number.isFinite(value) || value < 0 || value > 1) return '';
  return value.toFixed(2);
}

function toNonNegativeInt(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
}

/** 汇总 coverage；缺失字段按 0 处理，requested 缺失时用 items 长度兜底。 */
export function summarizeCoverage(
  raw: unknown,
  fallbackRequested = 0,
): StabilityCoverageView {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const requested = toNonNegativeInt(obj.requested) || toNonNegativeInt(fallbackRequested);
  return {
    requested,
    curated: toNonNegativeInt(obj.curated),
    dbDerived: toNonNegativeInt(obj.db_derived),
    unknown: toNonNegativeInt(obj.unknown),
    unsupported: toNonNegativeInt(obj.unsupported),
    catalogOnly: toNonNegativeInt(obj.catalog_only),
  };
}

/** ingredient_contribution → 展示用条目（过滤空名称，保持后端顺序）。 */
export function buildIngredientParamsView(
  contributions: unknown,
): StabilityIngredientParamsView[] {
  if (!Array.isArray(contributions)) return [];
  return contributions
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((item) => ({
      name: String(item.name ?? '').trim(),
      paramsSource: toParamsSource(item.params_source),
      confidence:
        typeof item.confidence === 'number' && Number.isFinite(item.confidence)
          ? item.confidence
          : null,
      derivedFrom:
        typeof item.derived_from === 'string' && item.derived_from
          ? item.derived_from
          : null,
      unsupportedReason:
        typeof item.unsupported_reason === 'string' && item.unsupported_reason
          ? item.unsupported_reason
          : null,
    }))
    .filter((item) => item.name.length > 0);
}

/** 是否存在 unsupported 成分（用于显示醒目提示）。 */
export function hasUnsupported(view: StabilityIngredientParamsView[]): boolean {
  return view.some((item) => item.paramsSource === 'unsupported');
}

/** 是否存在 catalog_only 成分（RMCHM 目录收录但本系统无参数；单独提示，不并入 unsupported）。 */
export function hasCatalogOnly(view: StabilityIngredientParamsView[]): boolean {
  return view.some((item) => item.paramsSource === 'catalog_only');
}
