/**
 * peptideExplorerApi — /about-platform「活性肽分面下钻浏览器（PeptideExplorer）」数据 service
 *
 * 为分面下钻浏览器拉取「完全公开、未被任何页面用过」的强端点（均无鉴权，经 vite proxy `/api` 转发，
 * 不重复受保护 /databases 肽页的重分析：导出/批量/结构分析器一律不做）：
 *   - GET /api/v1/databases/peptides/type-stats      27 类型 + parent_code 层级 + 循证双色计数
 *   - GET /api/v1/databases/peptides?...&page&...     11660 条活性肽 20+ 维分面列表
 *   - GET /api/v1/databases/peptides/{id}             单条全字段（机理/DOI/证据）
 *   - GET /api/v1/databases/peptides/activity-types   28 活性类型（可搜索下拉数据源）
 *
 * 设计纪律（抄 aboutPlatformApi / aboutData，绝不 hang、绝不 throw）：
 *   - AbortController + 3000ms 超时；超时/网络错误/非 200（含 404）/JSON 解析失败一律静默回落 null。
 *   - 原生 fetch + 相对路径 /api/...，无鉴权副作用（About 页是未登录访客公开入口）。
 *   - 模块级缓存：type-stats / activity-types 首次成功后缓存（静态统计，二次进页面零请求）；
 *     列表组合无限不缓存（筛选/排序/分页每次真实下钻）。
 *
 * 诚实红线（后端已保证，前端只配合不越界）：
 *   - 默认 provenance='literature_confirmed'（3595 条），绝不默认展示合成未验证行；
 *   - 合成行 activity_display 被后端抑制，前端不做「合成但有值」的编造展示；
 *   - 溯源 traceability(doi/database/none) + literature_doi 原样透出，DOI 链接由组件组装。
 *
 * i18n：后端只回数字/枚举/名称/DOI；label/note/CTA 一律由组件用 t() 组装（项目铁律）。
 * 消费 i18n 键：about.peptideExplorer.*（lead 统一补进 i18n，本文件不建键）。
 */
import { useEffect, useState } from 'react';
import { formatNumber, formatFixed } from '@/i18n/number';

const TIMEOUT_MS = 3000;

const BASE = '/api/v1/databases/peptides';

/* ═══════════ 类型定义（对外导出，供 PeptideExplorerSection 消费） ═══════════ */

/** type-stats 单个肽类型（27 条，均有 parent_code，无裸父行）。字段缺失即 undefined，组件据此隐藏。 */
export interface PeptideTypeStat {
  code?: string;
  name_cn?: string;
  name_en?: string;
  /** 顶层分组码（ANIMAL/PLANT/MILK/ALGAE/SYNTHETIC/UNRESOLVED/FOOD-UNRESOLVED/NON-FOOD）。 */
  parent_code?: string;
  definition?: string;
  is_food_derived?: boolean;
  count_all?: number;
  count_lit_confirmed?: number;
  count_pubmed_audited?: number;
  count_synthetic_unverified?: number;
}

/** GET /databases/peptides/type-stats 的可用载荷。 */
export interface PeptideTypeStats {
  peptide_types?: PeptideTypeStat[];
  unclassified?: { count_all?: number };
  food_partition?: { food_derived?: number; non_food?: number; unresolved?: number };
  totals?: {
    all?: number;
    lit_confirmed?: number;
    pubmed_audited?: number;
    synthetic_unverified?: number;
  };
}

/** GET /databases/peptides/activity-types 单条。 */
export interface PeptideActivityType {
  type_en?: string;
  type_cn?: string;
  count?: number;
}

/** 列表/详情共用的肽条目字段（全部可选，组件据此隐藏列/徽章）。 */
export interface PeptideListItem {
  id?: number;
  sequence?: string;
  source_protein?: string;
  source_organism?: string;
  peptide_type_code?: string;
  activity_type?: string;
  function_type?: string;
  origin_kingdom?: string;
  activity_value?: number | null;
  activity_unit?: string | null;
  potency_direction?: string;
  /** 后端对合成行抑制为「合成未验证数据·无实测活性值」；文献行可为 null（定性活性）。 */
  activity_display?: string | null;
  molecular_weight?: number | null;
  net_charge?: number | null;
  isoelectric_point?: number | null;
  hydrophobicity?: number | null;
  hydrolysis_enzyme?: string | null;
  chain_length_class?: string;
  length?: number | null;
  provenance?: string;
  food_material_id?: number | null;
  evidence_note?: string | null;
  literature_doi?: string | null;
  traceability?: string; // doi | database | none
  mechanism_evidence_level?: string;
}

/** 列表分页信封。 */
export interface PeptideListResult {
  items: PeptideListItem[];
  total: number;
  page: number;
  page_size: number;
}

/** 详情 = 列表字段 + 机理/多活性/剂量/溯源扩展。 */
export interface PeptideDetail extends PeptideListItem {
  mechanism_of_action?: string | null;
  /** 详情端点回 JSON 字符串（如 '["ACE inhibitory"]'），api 层解析为 string[]。 */
  activity_types?: string[];
  assay_dose?: string | number | null;
  dfbp_id?: string | null;
}

/** 列表筛选/排序/分页参数。provenance 默认 literature_confirmed（诚实红线，调用方不传即确证）。 */
export interface PeptideListParams {
  peptide_type?: string; // COL/SOY/PEA/... 或 '__unclassified__'；缺省=全部
  chain_length_class?: string; // DI_TRI_PEPTIDE/SHORT_PEPTIDE/MEDIUM_PEPTIDE/LONG_PEPTIDE
  provenance?: 'literature_confirmed' | 'synthetic_unverified' | 'all';
  origin_kingdom?: string; // ANIMALIA/PLANTAE
  activity_type?: string;
  sort?: string; // sequence/activity_type/molecular_weight/activity_value/net_charge/hydrophobicity
  order?: 'asc' | 'desc';
  page?: number;
  page_size?: number;
}

/* ═══════════ 运行时校验助手（后端字段可能缺失/类型不符，逐字段把关） ═══════════ */
function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function num(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}
function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

/* ═══════════ 统一「带超时 GET + JSON 解析」，永不 throw：任何失败返回 null ═══════════ */
async function fetchJsonSafe<T>(url: string, signal?: AbortSignal): Promise<T | null> {
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) return null;
    signal.addEventListener('abort', onExternalAbort);
  }
  const timeoutId = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
  // settled：收到响应（无论 ok 与否）即置 true，finally 仅在「未 settle（超时/竞态）」时才 abort，
  // 避免成功请求也在网络层记一条 net::ERR_ABORTED 噪音。
  let settled = false;
  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    settled = true; // 已拿到响应 → 请求已完整结束，无需 abort
    if (!res.ok) return null; // 非 200（含 404）→ 回落 null
    return ((await res.json()) as T) ?? null; // JSON 解析失败走 catch → null
  } catch {
    // AbortError(超时/外部取消)/网络错误/JSON 解析错误 → 静默回落，不抛出
    return null;
  } finally {
    window.clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onExternalAbort);
    if (!settled) controller.abort(); // 仅超时/竞态未 settle 时才 abort，成功不产生 ERR_ABORTED
  }
}

/* ── 共享解析：从信封里取出对象数组 ── */
function extractArray(raw: unknown): unknown[] | null {
  if (Array.isArray(raw)) return raw;
  if (isRecord(raw) && Array.isArray(raw.items)) return raw.items;
  return null;
}

/* ── 共享解析：把一条裸记录规整为 PeptideListItem（逐字段把关） ── */
function parsePeptideBase(v: unknown): PeptideListItem | undefined {
  if (!isRecord(v)) return undefined;
  const out: PeptideListItem = {};
  const id = num(v.id);
  if (id !== undefined) out.id = id;
  const sequence = str(v.sequence);
  if (sequence) out.sequence = sequence;
  const source_protein = str(v.source_protein);
  if (source_protein) out.source_protein = source_protein;
  const source_organism = str(v.source_organism);
  if (source_organism) out.source_organism = source_organism;
  const peptide_type_code = str(v.peptide_type_code);
  if (peptide_type_code) out.peptide_type_code = peptide_type_code;
  const activity_type = str(v.activity_type);
  if (activity_type) out.activity_type = activity_type;
  const function_type = str(v.function_type);
  if (function_type) out.function_type = function_type;
  const origin_kingdom = str(v.origin_kingdom);
  if (origin_kingdom) out.origin_kingdom = origin_kingdom;
  if (typeof v.activity_value === 'number' || v.activity_value === null) out.activity_value = v.activity_value;
  const activity_unit = str(v.activity_unit);
  if (activity_unit) out.activity_unit = activity_unit;
  const potency_direction = str(v.potency_direction);
  if (potency_direction) out.potency_direction = potency_direction;
  // activity_display：合成行被后端抑制为占位串，原样透出由组件诚实呈现；文献行可为 null
  if (typeof v.activity_display === 'string' || v.activity_display === null) {
    out.activity_display = v.activity_display;
  }
  if (typeof v.molecular_weight === 'number' || v.molecular_weight === null) out.molecular_weight = v.molecular_weight;
  if (typeof v.net_charge === 'number' || v.net_charge === null) out.net_charge = v.net_charge;
  if (typeof v.isoelectric_point === 'number' || v.isoelectric_point === null) out.isoelectric_point = v.isoelectric_point;
  if (typeof v.hydrophobicity === 'number' || v.hydrophobicity === null) out.hydrophobicity = v.hydrophobicity;
  const hydrolysis_enzyme = str(v.hydrolysis_enzyme);
  if (hydrolysis_enzyme) out.hydrolysis_enzyme = hydrolysis_enzyme;
  const chain_length_class = str(v.chain_length_class);
  if (chain_length_class) out.chain_length_class = chain_length_class;
  if (typeof v.length === 'number' || v.length === null) out.length = v.length;
  const provenance = str(v.provenance);
  if (provenance) out.provenance = provenance;
  const evidence_note = str(v.evidence_note);
  if (evidence_note) out.evidence_note = evidence_note;
  const literature_doi = str(v.literature_doi);
  if (literature_doi) out.literature_doi = literature_doi;
  const traceability = str(v.traceability);
  if (traceability) out.traceability = traceability;
  const mechanism_evidence_level = str(v.mechanism_evidence_level);
  if (mechanism_evidence_level) out.mechanism_evidence_level = mechanism_evidence_level;
  // 至少要有 id 或 序列，才认为是一条可用记录
  return out.id !== undefined || out.sequence !== undefined ? out : undefined;
}

/* ═══════════ type-stats：GET /databases/peptides/type-stats（模块级缓存） ═══════════ */
function parseTypeStat(v: unknown): PeptideTypeStat | undefined {
  if (!isRecord(v)) return undefined;
  const out: PeptideTypeStat = {};
  const code = str(v.code);
  if (code) out.code = code;
  const name_cn = str(v.name_cn);
  if (name_cn) out.name_cn = name_cn;
  const name_en = str(v.name_en);
  if (name_en) out.name_en = name_en;
  const parent_code = str(v.parent_code);
  if (parent_code) out.parent_code = parent_code;
  const definition = str(v.definition);
  if (definition) out.definition = definition;
  if (typeof v.is_food_derived === 'boolean') out.is_food_derived = v.is_food_derived;
  const count_all = num(v.count_all);
  if (count_all !== undefined) out.count_all = count_all;
  const count_lit_confirmed = num(v.count_lit_confirmed);
  if (count_lit_confirmed !== undefined) out.count_lit_confirmed = count_lit_confirmed;
  const count_pubmed_audited = num(v.count_pubmed_audited);
  if (count_pubmed_audited !== undefined) out.count_pubmed_audited = count_pubmed_audited;
  const count_synthetic_unverified = num(v.count_synthetic_unverified);
  if (count_synthetic_unverified !== undefined) out.count_synthetic_unverified = count_synthetic_unverified;
  return out.code !== undefined ? out : undefined;
}

export async function fetchPeptideTypeStats(signal?: AbortSignal): Promise<PeptideTypeStats | null> {
  const raw = await fetchJsonSafe<unknown>(`${BASE}/type-stats`, signal);
  if (!isRecord(raw)) return null;
  const out: PeptideTypeStats = {};
  if (Array.isArray(raw.peptide_types)) {
    const types = raw.peptide_types.map(parseTypeStat).filter((x): x is PeptideTypeStat => x !== undefined);
    if (types.length > 0) out.peptide_types = types;
  }
  if (isRecord(raw.totals)) {
    out.totals = {
      all: num(raw.totals.all),
      lit_confirmed: num(raw.totals.lit_confirmed),
      pubmed_audited: num(raw.totals.pubmed_audited),
      synthetic_unverified: num(raw.totals.synthetic_unverified),
    };
  }
  if (isRecord(raw.food_partition)) {
    out.food_partition = {
      food_derived: num(raw.food_partition.food_derived),
      non_food: num(raw.food_partition.non_food),
      unresolved: num(raw.food_partition.unresolved),
    };
  }
  if (isRecord(raw.unclassified)) out.unclassified = { count_all: num(raw.unclassified.count_all) };
  // 没有任何可用类型 → 视为失败，组件退化
  return out.peptide_types ? out : null;
}

/* ═══════════ activity-types：GET /databases/peptides/activity-types（模块级缓存） ═══════════ */
function parseActivityType(v: unknown): PeptideActivityType | undefined {
  if (!isRecord(v)) return undefined;
  const out: PeptideActivityType = {};
  const type_en = str(v.type_en);
  if (type_en) out.type_en = type_en;
  const type_cn = str(v.type_cn);
  if (type_cn) out.type_cn = type_cn;
  const count = num(v.count);
  if (count !== undefined) out.count = count;
  return out.type_en !== undefined || out.type_cn !== undefined ? out : undefined;
}

export async function fetchPeptideActivityTypes(signal?: AbortSignal): Promise<PeptideActivityType[] | null> {
  const raw = await fetchJsonSafe<unknown>(`${BASE}/activity-types`, signal);
  const arr = extractArray(raw) ?? (isRecord(raw) && Array.isArray(raw.activity_types) ? raw.activity_types : null);
  if (!arr) return null;
  const items = arr.map(parseActivityType).filter((x): x is PeptideActivityType => x !== undefined);
  return items.length > 0 ? items : [];
}

/* ═══════════ 列表：GET /databases/peptides?...（分面下钻，组合无限不缓存） ═══════════ */
export async function fetchPeptides(
  params: PeptideListParams,
  signal?: AbortSignal,
): Promise<PeptideListResult | null> {
  const qs = new URLSearchParams();
  // 诚实红线兜底：调用方不传 provenance 时强制 literature_confirmed，绝不静默退化到 all
  qs.set('provenance', params.provenance ?? 'literature_confirmed');
  if (params.peptide_type) qs.set('peptide_type', params.peptide_type);
  if (params.chain_length_class) qs.set('chain_length_class', params.chain_length_class);
  if (params.origin_kingdom) qs.set('origin_kingdom', params.origin_kingdom);
  if (params.activity_type) qs.set('activity_type', params.activity_type);
  if (params.sort) qs.set('sort', params.sort);
  if (params.order) qs.set('order', params.order);
  if (params.page !== undefined) qs.set('page', String(params.page));
  if (params.page_size !== undefined) qs.set('page_size', String(params.page_size));
  const raw = await fetchJsonSafe<unknown>(`${BASE}?${qs.toString()}`, signal);
  if (!isRecord(raw)) return null;
  const arr = extractArray(raw);
  if (!arr) return null;
  const items = arr.map(parsePeptideBase).filter((x): x is PeptideListItem => x !== undefined);
  return {
    items,
    total: num(raw.total) ?? items.length,
    page: num(raw.page) ?? 1,
    page_size: num(raw.page_size) ?? items.length,
  };
}

/* ═══════════ 详情：GET /databases/peptides/{id}（机理/DOI/证据；404 → null） ═══════════ */
/** 详情端点 activity_types 回 JSON 字符串（'["A","B"]'），安全解析为 string[]；解析失败→undefined。 */
function parseActivityTypesJson(v: unknown): string[] | undefined {
  if (Array.isArray(v)) {
    const arr = v.filter((x): x is string => typeof x === 'string' && x.length > 0);
    return arr.length > 0 ? arr : undefined;
  }
  if (typeof v === 'string' && v.length > 0) {
    try {
      const parsed: unknown = JSON.parse(v);
      if (Array.isArray(parsed)) {
        const arr = parsed.filter((x): x is string => typeof x === 'string' && x.length > 0);
        return arr.length > 0 ? arr : undefined;
      }
    } catch {
      // 非 JSON → 忽略
    }
  }
  return undefined;
}

export async function fetchPeptideDetail(id: number, signal?: AbortSignal): Promise<PeptideDetail | null> {
  if (!Number.isFinite(id)) return null;
  const raw = await fetchJsonSafe<unknown>(`${BASE}/${encodeURIComponent(String(id))}`, signal);
  if (!isRecord(raw)) return null; // 含 404 → null，组件渲染「暂不可用」
  const base = parsePeptideBase(raw);
  if (!base) return null;
  const detail: PeptideDetail = { ...base };
  if (typeof raw.mechanism_of_action === 'string' || raw.mechanism_of_action === null) {
    detail.mechanism_of_action = raw.mechanism_of_action;
  }
  const at = parseActivityTypesJson(raw.activity_types);
  if (at) detail.activity_types = at;
  if (typeof raw.assay_dose === 'string' || typeof raw.assay_dose === 'number') detail.assay_dose = raw.assay_dose;
  const dfbp = str(raw.dfbp_id);
  if (dfbp) detail.dfbp_id = dfbp;
  return detail;
}

/* ═══════════ 静态统计缓存 + Hook：type-stats / activity-types 首次成功后缓存 ═══════════ */
let typeStatsCache: PeptideTypeStats | null | undefined; // undefined=未拉过, null=已拉过但失败
let activityTypesCache: PeptideActivityType[] | null | undefined;

export interface PeptideExplorerStaticState {
  typeStats: PeptideTypeStats | null;
  activityTypes: PeptideActivityType[] | null;
  loading: boolean;
}

/** 组件挂载时取一次静态数据（类型树 + 活性类型下拉）。失败回落 null，组件据此退化。 */
export function usePeptideExplorerStatic(): PeptideExplorerStaticState {
  const [typeStats, setTypeStats] = useState<PeptideTypeStats | null>(typeStatsCache ?? null);
  const [activityTypes, setActivityTypes] = useState<PeptideActivityType[] | null>(activityTypesCache ?? null);
  const [loading, setLoading] = useState(typeStatsCache === undefined || activityTypesCache === undefined);

  useEffect(() => {
    let cancelled = false;
    // 命中缓存（含已知的失败 null）→ 不再请求
    if (typeStatsCache !== undefined && activityTypesCache !== undefined) {
      setLoading(false);
      return;
    }
    (async () => {
      const [ts, at] = await Promise.all([
        typeStatsCache !== undefined ? Promise.resolve(typeStatsCache) : fetchPeptideTypeStats(),
        activityTypesCache !== undefined ? Promise.resolve(activityTypesCache) : fetchPeptideActivityTypes(),
      ]);
      if (cancelled) return;
      typeStatsCache = ts;
      activityTypesCache = at;
      setTypeStats(ts);
      setActivityTypes(at);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return { typeStats, activityTypes, loading };
}

/* ═══════════ 共享格式化 ═══════════ */
/** 千分位（与 aboutData.formatKpiNumber 口径一致）。 */
export function formatPeptideNumber(n: number): string {
  return formatNumber(n);
}

/** 保留 1 位小数（MW/净电荷/疏水性展示用），非有限数返回 null 由调用方隐藏。 */
export function formatDecimal1(n: number | undefined | null): string | null {
  if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  return formatFixed(n, 1);
}
