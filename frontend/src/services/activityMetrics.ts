/**
 * 活性度量前端单点读适配器（P0 活性度量重构 · 前端镜像）
 * =========================================================
 *
 * 只读镜像后端 `backend/app/services/peptide_analyzer/activity_resolver.py`，
 * 两端以对账保证一致（本文件不跑后端，仅实现前端镜像逻辑）。
 *
 * 职责（全前端唯一实现点，避免各组件重演硬编码阈值/方向判断）：
 *   1. resolveActivity(row) —— 把一行活性肽解析成规范化度量视图
 *      {measureType, valueNumeric, valueUnit, potencyDirection, display, ...}，
 *      读优先级：新字段(measure_type/value_numeric/value_unit/potency_direction/
 *      activity_display) 优先，回退旧字段(activity_value/activity_unit)。
 *   2. strengthRank(row) —— 方向归一化排序键（强→弱统一），UNSPECIFIED 沉底。
 *   3. activityLevel(row) / ACTIVITY_LEVEL_TEXT_CLASS —— 按 potency_direction 选
 *      阈值表染色；UNSPECIFIED 返回中性灰（诚实不染色）。
 *
 * 铁律（与后端一致）：
 *   - 只读真实列，绝不编造度量/方向数据。
 *   - measure_type = UNSPECIFIED/null 时绝不显示度量前缀（不猜成 IC50）。
 *   - potency_direction = UNSPECIFIED 时方向不明，不参与方向排序、不染色（诚实灰）。
 *
 * 图标约定：本文件为纯逻辑，无 UI；调用方图标只用 lucide-react（禁 emoji）。
 */

// ── potency_direction 三值（镜像后端）────────────────────────────────
export const LOWER_IS_STRONGER = 'LOWER_IS_STRONGER'; // 浓度越低越强：IC50/Ki/MIC/EC50...
export const HIGHER_IS_STRONGER = 'HIGHER_IS_STRONGER'; // 百分比越高越强：%inhibition/%activity
export const UNSPECIFIED = 'UNSPECIFIED'; // 方向不明

export type PotencyDirection =
  | 'LOWER_IS_STRONGER'
  | 'HIGHER_IS_STRONGER'
  | 'UNSPECIFIED';

const KNOWN_DIRECTIONS: string[] = [LOWER_IS_STRONGER, HIGHER_IS_STRONGER, UNSPECIFIED];

// ── 度量类型关键词（顺序敏感：先长后短、先特异后泛化；镜像后端）────────
//   code → [匹配正则, 是否 LOWER_IS_STRONGER]
const MEASURE_PATTERNS: Array<{ code: string; re: RegExp; lower: boolean }> = [
  { code: 'IC50', re: /ic\s*-?\s*50|ic\s*₅₀/i, lower: true },
  { code: 'IC90', re: /ic\s*-?\s*90/i, lower: true },
  { code: 'EC50', re: /ec\s*-?\s*50|ed\s*-?\s*50/i, lower: true },
  { code: 'EC90', re: /ec\s*-?\s*90/i, lower: true },
  { code: 'KI', re: /\bki\b|\bk\s*i\s*值/i, lower: true },
  { code: 'MIC', re: /\bmic\b/i, lower: true },
  { code: 'MBC', re: /\bmbc\b/i, lower: true },
  { code: 'PERCENT', re: /%|percent|抑制率|抑制活性|活性百分|inhibition/i, lower: false },
];

/** measure_type code → 人类可读标签（展示用）；UNSPECIFIED/PERCENT → 无前缀 */
export const MEASURE_LABELS: Record<string, string> = {
  IC50: 'IC50',
  IC90: 'IC90',
  EC50: 'EC50',
  EC90: 'EC90',
  KI: 'Ki',
  MIC: 'MIC',
  MBC: 'MBC',
  PERCENT: '', // 百分比不加度量前缀
  UNSPECIFIED: '', // 方向/度量不明 → 不显示前缀（诚实铁律）
};

const LOWER_MEASURES = new Set(MEASURE_PATTERNS.filter((m) => m.lower).map((m) => m.code));
const HIGHER_MEASURES = new Set(MEASURE_PATTERNS.filter((m) => !m.lower).map((m) => m.code));

// 数值提取：去掉度量关键词后取第一个数字（避免把 "IC50" 里的 50 当值）
const NUM_RE = /[-+]?\d*\.?\d+(?:[eE][-+]?\d+)?/;

// ── 输入行：新字段 + 旧字段全部可选（解耦各组件的行类型）────────────────
export interface ActivityMetricRow {
  // 新字段（后端 activity_resolver 已解析落库/透出）
  measure_type?: string | null;
  value_numeric?: number | string | null;
  value_unit?: string | null;
  potency_direction?: string | null;
  activity_display?: string | null;
  needs_review?: boolean | null;
  // 旧字段（兼容回退）
  activity_value?: number | string | null;
  activity_unit?: string | null;
}

export interface ResolvedActivity {
  /** 规范 code（IC50/Ki/MIC/PERCENT/...）或 UNSPECIFIED */
  measureType: string;
  /** 展示用标签（IC50/Ki/...）；UNSPECIFIED/PERCENT → ''（不显示前缀） */
  measureLabel: string;
  /** 结构化数值（新列优先，回退解析 activity_value 前导数；抽不到为 null） */
  valueNumeric: number | null;
  /** 归一展示单位（uM/nM/%/ug/mL/...）或 null */
  valueUnit: string | null;
  potencyDirection: PotencyDirection;
  /** 人类可读展示串（UNSPECIFIED 不加度量前缀；未回填时回退原文） */
  display: string;
  needsReview: boolean;
}

function asStr(v: unknown): string {
  if (typeof v === 'string') return v.trim();
  if (v === null || v === undefined) return '';
  return String(v).trim();
}

function toFloat(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'boolean') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = asStr(v);
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** 从自由文本 activity_value 抽前导数值（如 "10.54±1.38"→10.54、"IC50 = 12.3"→12.3）。
 *  仅用于排序/展示回退，不作为落库度量值；抽不到返回 null（诚实，不编造）。 */
function parseNumberFromValue(activityValue: unknown): number | null {
  const s = asStr(activityValue);
  if (!s) return null;
  let stripped = s;
  for (const { re } of MEASURE_PATTERNS) {
    stripped = stripped.replace(re, ' ');
  }
  const m = NUM_RE.exec(stripped);
  return m ? toFloat(m[0]) : null;
}

function detectMeasureType(...texts: unknown[]): string | null {
  const blob = texts.map((t) => asStr(t)).filter(Boolean).join(' ');
  if (!blob) return null;
  for (const { code, re } of MEASURE_PATTERNS) {
    if (re.test(blob)) return code;
  }
  return null;
}

function directionFromMeasure(measureType: string | null): PotencyDirection {
  if (measureType && LOWER_MEASURES.has(measureType)) return LOWER_IS_STRONGER;
  if (measureType && HIGHER_MEASURES.has(measureType)) return HIGHER_IS_STRONGER;
  return UNSPECIFIED;
}

function fmtNum(v: number): string {
  if (v === Math.trunc(v)) return String(Math.trunc(v));
  return parseFloat(v.toFixed(4)).toString();
}

/** 判断原始 activity_value 文本是否已含度量前缀（避免展示重复 "IC50 IC50 12.3"）。 */
function rawHasMeasure(raw: string, measureType: string): boolean {
  if (!measureType || measureType === UNSPECIFIED) return true;
  const label = MEASURE_LABELS[measureType];
  if (!label) return true;
  return new RegExp(label.replace(/\s+/g, '\\s*'), 'i').test(raw);
}

/**
 * 单点解析一行活性肽 → 规范化度量视图（前端唯一实现点）。
 *
 * 读优先级：
 *   1) measure_type/value_numeric/value_unit/potency_direction/activity_display 新字段非空 → 用新字段。
 *   2) 否则回退 activity_value / activity_unit（镜像后端：新列未回填时降级解析）。
 *
 * 诚实规则：
 *   - 后端显式返回 measure_type='UNSPECIFIED' → 视为权威「度量不明」，不再从文本猜 IC50；
 *   - measure_type 字段缺失(null/undefined，如 cross-search 行) → 才从 unit/value 文本镜像推导。
 *   - 最终 measureType=UNSPECIFIED 一律不加度量前缀。
 */
export function resolveActivity(row: ActivityMetricRow): ResolvedActivity {
  const activityValueRaw = asStr(row.activity_value);
  const activityUnitRaw = asStr(row.activity_unit);
  const valueNumericCol = toFloat(row.value_numeric);
  const valueUnitCol = asStr(row.value_unit);
  const measureTypeCol = asStr(row.measure_type);
  const potencyCol = asStr(row.potency_direction);

  const hasNewNumeric = valueNumericCol !== null;

  // 单位：优先 value_unit 列，回退 activity_unit（后端已归一 value_unit；回退仅展示原文）
  const valueUnit = valueUnitCol || activityUnitRaw || null;

  // measure_type：新列为已知 code → 直接用；显式 UNSPECIFIED → 权威不明；
  //               缺失(null/'') → 从 unit/value 文本镜像推导（后端同款）。
  let measureType: string;
  if (measureTypeCol && measureTypeCol !== UNSPECIFIED) {
    measureType = measureTypeCol;
  } else if (measureTypeCol === UNSPECIFIED) {
    measureType = UNSPECIFIED;
  } else {
    measureType = detectMeasureType(activityUnitRaw, activityValueRaw) || UNSPECIFIED;
  }

  // potency_direction：新列(非 UNSPECIFIED) 优先 → 从 measure 推导 → UNSPECIFIED
  let potencyDirection: PotencyDirection;
  if (KNOWN_DIRECTIONS.includes(potencyCol) && potencyCol !== UNSPECIFIED) {
    potencyDirection = potencyCol as PotencyDirection;
  } else {
    potencyDirection = directionFromMeasure(measureType);
  }

  // value_numeric：新列优先，回退解析 activity_value（仅排序/展示，不落库）
  const valueNumeric = valueNumericCol !== null ? valueNumericCol : parseNumberFromValue(row.activity_value);

  const needsReview = row.needs_review === true;

  // activity_display：诚实展示；新字段 activity_display 优先（后端已加工），否则本地构建
  const measureLabel = MEASURE_LABELS[measureType] || '';
  let display: string;
  const backendDisplay = asStr(row.activity_display);
  if (backendDisplay) {
    display = backendDisplay;
  } else if (hasNewNumeric && valueNumeric !== null) {
    const core = valueUnit ? `${fmtNum(valueNumeric)} ${valueUnit}`.trim() : fmtNum(valueNumeric);
    display = measureLabel ? `${measureLabel} ${core}`.trim() : core;
  } else if (activityValueRaw) {
    display =
      measureLabel && !rawHasMeasure(activityValueRaw, measureType)
        ? `${measureLabel} ${activityValueRaw}`.trim()
        : activityValueRaw;
  } else if (valueUnit) {
    display = measureLabel ? `${measureLabel} ${valueUnit}`.trim() : valueUnit;
  } else {
    display = measureLabel || '';
  }

  return {
    measureType,
    measureLabel,
    valueNumeric,
    valueUnit,
    potencyDirection,
    display,
    needsReview,
  };
}

/**
 * 方向归一化排序键（镜像后端 strength_sort_key）。
 * 返回 [group, key] 元组，升序比较 = 强→弱：
 *   - LOWER_IS_STRONGER：group 0，key = value_numeric（值小=强，排前）。
 *   - HIGHER_IS_STRONGER：group 0，key = -value_numeric（值大=强，排前）。
 *   - UNSPECIFIED（有数值）：group 1，沉到有方向数据之后。
 *   - 无数值：group 2，沉到最后。
 */
export function strengthRank(row: ActivityMetricRow): [number, number] {
  const a = resolveActivity(row);
  const pd = a.potencyDirection;
  const v = a.valueNumeric;
  if (v === null) return [2, 0];
  if (pd === LOWER_IS_STRONGER) return [0, v];
  if (pd === HIGHER_IS_STRONGER) return [0, -v];
  return [1, 0];
}

/** 元组比较：a 强于 b → 负数（升序 = 强→弱）。 */
export function compareStrength(a: ActivityMetricRow, b: ActivityMetricRow): number {
  const [ga, ka] = strengthRank(a);
  const [gb, kb] = strengthRank(b);
  if (ga !== gb) return ga - gb;
  return ka - kb;
}

// ── 染色阈值表（集中管理，按 potency_direction 选语义）──────────────────
/** LOWER_IS_STRONGER（浓度型，如 uM）：数值越小越强。
 *  <10 强(绿) / <100 中(琥珀) / ≥100 弱(灰)。 */
export const CONCENTRATION_THRESHOLDS = { strong: 10, moderate: 100 };
/** HIGHER_IS_STRONGER（百分比型，如 %抑制率）：数值越大越强。
 *  ≥80 强(绿) / ≥50 中(琥珀) / <50 弱(灰)。 */
export const PERCENT_THRESHOLDS = { strong: 80, moderate: 50 };

export type ActivityLevel = 'strong' | 'moderate' | 'weak' | 'unspecified';

/**
 * 按 potency_direction 选阈值表，返回语义强度等级。
 *   - LOWER：浓度阈值（<strong 绿 / <moderate 琥珀 / 否则灰）。
 *   - HIGHER：百分比阈值（≥strong 绿 / ≥moderate 琥珀 / 否则灰）。
 *   - UNSPECIFIED 或无数值：'unspecified'（诚实中性灰，不染色）。
 */
export function activityLevel(row: ActivityMetricRow): ActivityLevel {
  const a = resolveActivity(row);
  const v = a.valueNumeric;
  if (v === null) return 'unspecified';
  if (a.potencyDirection === LOWER_IS_STRONGER) {
    if (v < CONCENTRATION_THRESHOLDS.strong) return 'strong';
    if (v < CONCENTRATION_THRESHOLDS.moderate) return 'moderate';
    return 'weak';
  }
  if (a.potencyDirection === HIGHER_IS_STRONGER) {
    if (v >= PERCENT_THRESHOLDS.strong) return 'strong';
    if (v >= PERCENT_THRESHOLDS.moderate) return 'moderate';
    return 'weak';
  }
  return 'unspecified';
}

/** ActivityLevel → 文本色 className（供表格/面板直接套用；与项目色彩令牌一致）。 */
export const ACTIVITY_LEVEL_TEXT_CLASS: Record<ActivityLevel, string> = {
  strong: 'text-[var(--color-success-text)] font-semibold',
  moderate: 'text-[var(--color-warning-text)]',
  weak: 'text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]',
  unspecified: 'text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]',
};