/**
 * aboutPlatformApi — /about-platform「三个真实交互功能」数据 service
 *
 * 为三个交互 section 拉取公开轻量端点（均无鉴权，经 vite proxy `/api` 转发，不重复受保护 /databases）：
 *   A 检索器：GET /api/v1/databases/food-materials?name={q}&limit=8
 *             GET /api/v1/databases/food-materials/{id}  （详情，含确证活性肽）
 *   B 链路  ：GET /api/v1/databases/cross-search?herb_name={name}   （仅此端点公开；KG 全谱需鉴权）
 *   C 排行  ：GET /api/v1/databases/ranking/active-peptides?limit=25
 *             GET /api/v1/databases/ranking/food-homology?limit=25
 *
 * 设计纪律（抄 aboutData.ts / useHomeKpis.ts，绝不 hang、绝不 throw）：
 *   - AbortController + 3000ms 超时；超时/网络错误/非 200（含 404）/JSON 解析失败一律静默回落 null。
 *   - 原生 fetch + 相对路径 /api/...，无鉴权副作用（About 页是未登录访客公开入口）。
 *   - 详情 404（pending/review 原料）→ 返回 null，组件渲染「暂不可用」而非报错。
 *
 * 限流防护（检索器专用）：端点限流 60/min，故
 *   - 检索输入做 300ms 防抖（useFoodMaterialSearch 内部），减少请求频次；
 *   - 模块级 Map 做结果缓存（含 null 成功态），同词二次检索零请求、即时返回。
 *
 * i18n：后端只回数字/枚举/名称；label/note/CTA 一律由组件用 t() 组装（项目铁律）。
 * 消费 i18n 键：pages.about.platform.{search,explore,ranking}.*（另一路 about-func-i18n 建，本文件不建键）。
 */
import { useEffect, useState } from 'react';
import { formatNumber, formatFixed } from '@/i18n/number';

const TIMEOUT_MS = 3000;
const SEARCH_DEBOUNCE_MS = 300;

/* ═══════════ 类型定义（对外导出，供三个 section 组件消费） ═══════════ */

/** 药食同源原料（列表项 / 检索结果项）。字段缺失即 undefined，组件据此隐藏对应徽标。 */
export interface FoodMaterial {
  id?: number;
  name_cn?: string;
  name_latin?: string;
  name_en?: string;
  aliases?: string[];
  category?: string;
  sub_category?: string;
  food_homology?: boolean;
  toxicity_class?: string;
  active_ingredients?: string[];
  effects?: string;
  indications?: string;
  gb_code?: string;
}

/** 确证活性肽（详情端点返回，仅 literature_confirmed；前端只展示带 DOI 的条目）。 */
export interface BioactivePeptide {
  sequence?: string;
  activity_type?: string;
  activity_detail?: string;
  literature_doi?: string;
}

/** 原料详情 = 列表项 + 确证活性肽。 */
export interface FoodMaterialDetail extends FoodMaterial {
  bioactive_peptides?: BioactivePeptide[];
}

/** cross-search 的药材节点。 */
export interface CrossSearchHerb {
  name_cn?: string;
  name_latin?: string;
  effects?: string;
  category?: string;
  ob_percent?: number;
  compound_count?: number;
}

/** cross-search 的化合物节点（ob/dl/mw 用于「潜在活性化合物」阈值高亮；caco2/alogp/bbb/hacc/hdon 供卡片展开详情）。 */
export interface CrossSearchCompound {
  name?: string;
  mol_id?: string;
  ob?: number;
  dl?: number;
  mw?: number;
  /** 以下 ADME/类药性字段实测响应含，缺失即 undefined，展开详情时按需隐藏。 */
  caco2?: number;
  alogp?: number;
  bbb?: number;
  hacc?: number;
  hdon?: number;
}

/** cross-search 的相关肽节点（related_peptides，实测响应含；与化合物并列呈现）。 */
export interface CrossSearchPeptide {
  sequence?: string;
  source_protein?: string;
  source_organism?: string;
  activity_type?: string;
  /** 实测可为 number 或 string（含 null），归一为 number|string，缺失 undefined。 */
  activity_value?: number | string;
  molecular_weight?: number;
  hydrolysis_enzyme?: string;
  relevance_score?: number;
}

/** cross-search 的匹配摘要（match_summary，实测响应含）。 */
export interface CrossSearchMatchSummary {
  total_compounds?: number;
  matched_peptides?: number;
  high_relevance_peptides?: number;
}

/** GET /databases/cross-search 的可用载荷。 */
export interface CrossSearchResult {
  herb?: CrossSearchHerb;
  compounds?: CrossSearchCompound[];
  related_peptides?: CrossSearchPeptide[];
  match_summary?: CrossSearchMatchSummary;
}

/** 排行榜·高活性肽条目。 */
export interface RankingPeptide {
  sequence?: string;
  activity_value?: number;
  activity_unit?: string;
  potency_direction?: string;
  activity_display?: string;
  source_protein?: string;
  molecular_weight?: number;
  /** 后端实测字段为 hydrolysis_enzyme，契约写 hydrolysis，二者兼容取值。 */
  hydrolysis?: string;
  hydrolysis_enzyme?: string;
  activity_type?: string;
  /** 实测响应含：序列长度与测量类型，供下钻详情展示。 */
  seq_length?: number;
  measure_type?: string;
  rank?: number;
}

/** 排行榜·药食同源热度条目。 */
export interface RankingHerb {
  name_cn?: string;
  name_latin?: string;
  ob_percent?: number;
  dl_value?: number;
  compound_count?: number;
  target_count?: number;
  category?: string;
  effects?: string;
  heat_score?: number;
  rank?: number;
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
function strArray(v: unknown): string[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = v.filter((x): x is string => typeof x === 'string' && x.length > 0);
  return out.length > 0 ? out : undefined;
}
function bool(v: unknown): boolean | undefined {
  return typeof v === 'boolean' ? v : undefined;
}
/** effects 后端实测可能回 string 或 string[]（详情端点为对象数组），统一归一为 string（数组用「、」连接）。 */
function strOrJoined(v: unknown): string | undefined {
  if (typeof v === 'string' && v.length > 0) return v;
  if (Array.isArray(v)) {
    const joined = v
      .filter((x): x is string => typeof x === 'string' && x.length > 0)
      .join('、');
    return joined.length > 0 ? joined : undefined;
  }
  return undefined;
}

/* ═══════════ 统一「带超时 GET + JSON 解析」，永不 throw：任何失败返回 null ═══════════ */
/** signal 为可选的外部取消信号（检索防抖用）；外部 abort → 内部 controller 跟随 abort。 */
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
    if (!res.ok) return null; // 非 200（含 404 未上线/原料待审）→ 回落 null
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

/* ── 共享解析：从裸数组/信封里取出对象数组（端点可能回数组或 {items:[]}） ── */
function extractArray(raw: unknown): unknown[] | null {
  if (Array.isArray(raw)) return raw;
  if (isRecord(raw) && Array.isArray(raw.items)) return raw.items;
  return null;
}

function parseFoodMaterial(v: unknown): FoodMaterial | undefined {
  if (!isRecord(v)) return undefined;
  const out: FoodMaterial = {};
  const id = num(v.id);
  if (id !== undefined) out.id = id;
  const name_cn = str(v.name_cn);
  if (name_cn) out.name_cn = name_cn;
  const name_latin = str(v.name_latin);
  if (name_latin) out.name_latin = name_latin;
  const name_en = str(v.name_en);
  if (name_en) out.name_en = name_en;
  const aliases = strArray(v.aliases);
  if (aliases) out.aliases = aliases;
  const category = str(v.category);
  if (category) out.category = category;
  const sub_category = str(v.sub_category);
  if (sub_category) out.sub_category = sub_category;
  const food_homology = bool(v.food_homology);
  if (food_homology !== undefined) out.food_homology = food_homology;
  const toxicity_class = str(v.toxicity_class);
  if (toxicity_class) out.toxicity_class = toxicity_class;
  const active_ingredients = strArray(v.active_ingredients);
  if (active_ingredients) out.active_ingredients = active_ingredients;
  const effects = strOrJoined(v.effects);
  if (effects) out.effects = effects;
  const indications = str(v.indications);
  if (indications) out.indications = indications;
  const gb_code = str(v.gb_code);
  if (gb_code) out.gb_code = gb_code;
  // 至少要有 id 或 名称，才认为是一条可用记录
  return out.id !== undefined || out.name_cn !== undefined ? out : undefined;
}

/* ═══════════ A) 原料检索：GET /databases/food-materials?name={q}&limit=8 ═══════════ */
export async function fetchFoodMaterials(
  query: string,
  signal?: AbortSignal,
): Promise<FoodMaterial[] | null> {
  const q = query.trim();
  if (!q) return null;
  const url = `/api/v1/databases/food-materials?name=${encodeURIComponent(q)}&limit=8`;
  const raw = await fetchJsonSafe<unknown>(url, signal);
  const arr = extractArray(raw);
  if (!arr) return null;
  const items = arr.map(parseFoodMaterial).filter((x): x is FoodMaterial => x !== undefined);
  return items.length > 0 ? items : [];
}

/* ── A) 原料详情：GET /databases/food-materials/{id}（含确证活性肽；404 → null） ── */
export async function fetchFoodMaterialDetail(
  id: number,
  signal?: AbortSignal,
): Promise<FoodMaterialDetail | null> {
  if (!Number.isFinite(id)) return null;
  const raw = await fetchJsonSafe<unknown>(
    `/api/v1/databases/food-materials/${encodeURIComponent(String(id))}`,
    signal,
  );
  if (!isRecord(raw)) return null; // 含 404（pending/review 原料）→ null，组件渲染「暂不可用」
  const base = parseFoodMaterial(raw);
  if (!base) return null;
  const detail: FoodMaterialDetail = { ...base };
  // 确证活性肽：仅保留带 DOI 的条目（循证克制，无溯源不展示）
  if (Array.isArray(raw.bioactive_peptides)) {
    const peptides = raw.bioactive_peptides
      .filter(isRecord)
      .map((p): BioactivePeptide => ({
        sequence: str(p.sequence),
        activity_type: str(p.activity_type),
        activity_detail: str(p.activity_detail),
        literature_doi: str(p.literature_doi),
      }))
      .filter((p) => p.literature_doi !== undefined); // 无 DOI 不展示
    if (peptides.length > 0) detail.bioactive_peptides = peptides;
  }
  return detail;
}

/* ═══════════ B) 链路探索：GET /databases/cross-search?herb_name={name} ═══════════ */
export async function fetchCrossSearch(
  herbName: string,
  signal?: AbortSignal,
): Promise<CrossSearchResult | null> {
  const name = herbName.trim();
  if (!name) return null;
  const url = `/api/v1/databases/cross-search?herb_name=${encodeURIComponent(name)}`;
  const raw = await fetchJsonSafe<unknown>(url, signal);
  if (!isRecord(raw)) return null;

  const herbRaw = isRecord(raw.herb) ? raw.herb : undefined;
  let herb: CrossSearchHerb | undefined;
  if (herbRaw) {
    const h: CrossSearchHerb = {};
    const name_cn = str(herbRaw.name_cn);
    if (name_cn) h.name_cn = name_cn;
    const name_latin = str(herbRaw.name_latin);
    if (name_latin) h.name_latin = name_latin;
    const effects = str(herbRaw.effects);
    if (effects) h.effects = effects;
    const category = str(herbRaw.category);
    if (category) h.category = category;
    const ob = num(herbRaw.ob_percent);
    if (ob !== undefined) h.ob_percent = ob;
    const cc = num(herbRaw.compound_count);
    if (cc !== undefined) h.compound_count = cc;
    herb = Object.keys(h).length > 0 ? h : undefined;
  }

  let compounds: CrossSearchCompound[] | undefined;
  if (Array.isArray(raw.compounds)) {
    const list = raw.compounds
      .filter(isRecord)
      .map((c): CrossSearchCompound => ({
        name: str(c.name),
        mol_id: str(c.mol_id),
        ob: num(c.ob),
        dl: num(c.dl),
        mw: num(c.mw),
        caco2: num(c.caco2),
        alogp: num(c.alogp),
        bbb: num(c.bbb),
        hacc: num(c.hacc),
        hdon: num(c.hdon),
      }))
      .filter((c) => c.name !== undefined || c.mol_id !== undefined);
    if (list.length > 0) compounds = list;
  }

  // related_peptides：与化合物并列的「相关肽」节点（序列/来源/活性/相关性）
  let relatedPeptides: CrossSearchPeptide[] | undefined;
  if (Array.isArray(raw.related_peptides)) {
    const list = raw.related_peptides
      .filter(isRecord)
      .map((p): CrossSearchPeptide => ({
        sequence: str(p.sequence),
        source_protein: str(p.source_protein),
        source_organism: str(p.source_organism),
        activity_type: str(p.activity_type),
        activity_value:
          typeof p.activity_value === 'number' && Number.isFinite(p.activity_value)
            ? p.activity_value
            : str(p.activity_value),
        molecular_weight: num(p.molecular_weight),
        hydrolysis_enzyme: str(p.hydrolysis_enzyme),
        relevance_score: num(p.relevance_score),
      }))
      .filter((p) => p.sequence !== undefined);
    if (list.length > 0) relatedPeptides = list;
  }

  // match_summary：匹配摘要（化合物总数/匹配肽数/高相关肽数）
  let matchSummary: CrossSearchMatchSummary | undefined;
  if (isRecord(raw.match_summary)) {
    const m: CrossSearchMatchSummary = {};
    const tc = num(raw.match_summary.total_compounds);
    if (tc !== undefined) m.total_compounds = tc;
    const mp = num(raw.match_summary.matched_peptides);
    if (mp !== undefined) m.matched_peptides = mp;
    const hr = num(raw.match_summary.high_relevance_peptides);
    if (hr !== undefined) m.high_relevance_peptides = hr;
    if (Object.keys(m).length > 0) matchSummary = m;
  }

  if (!herb && !compounds && !relatedPeptides && !matchSummary) return null;
  return { herb, compounds, related_peptides: relatedPeptides, match_summary: matchSummary };
}

/* ═══════════ C) 排行榜（两个端点，Tab 切换各取一次） ═══════════ */
export async function fetchRankingPeptides(
  limit = 25,
  signal?: AbortSignal,
): Promise<RankingPeptide[] | null> {
  const raw = await fetchJsonSafe<unknown>(
    `/api/v1/databases/ranking/active-peptides?limit=${encodeURIComponent(String(limit))}`,
    signal,
  );
  const arr = extractArray(raw);
  if (!arr) return null;
  const items = arr
    .filter(isRecord)
    .map((v): RankingPeptide => ({
      sequence: str(v.sequence),
      activity_value: num(v.activity_value),
      activity_unit: str(v.activity_unit),
      potency_direction: str(v.potency_direction),
      activity_display: str(v.activity_display),
      source_protein: str(v.source_protein),
      molecular_weight: num(v.molecular_weight),
      hydrolysis: str(v.hydrolysis),
      hydrolysis_enzyme: str(v.hydrolysis_enzyme),
      activity_type: str(v.activity_type),
      seq_length: num(v.seq_length),
      measure_type: str(v.measure_type),
      rank: num(v.rank),
    }))
    .filter((p) => p.sequence !== undefined);
  return items.length > 0 ? items : [];
}

export async function fetchRankingFoodHomology(
  limit = 25,
  signal?: AbortSignal,
): Promise<RankingHerb[] | null> {
  const raw = await fetchJsonSafe<unknown>(
    `/api/v1/databases/ranking/food-homology?limit=${encodeURIComponent(String(limit))}`,
    signal,
  );
  const arr = extractArray(raw);
  if (!arr) return null;
  const items = arr
    .filter(isRecord)
    .map((v): RankingHerb => ({
      name_cn: str(v.name_cn),
      name_latin: str(v.name_latin),
      ob_percent: num(v.ob_percent),
      dl_value: num(v.dl_value),
      compound_count: num(v.compound_count),
      target_count: num(v.target_count),
      category: str(v.category),
      effects: str(v.effects),
      heat_score: num(v.heat_score),
      rank: num(v.rank),
    }))
    .filter((h) => h.name_cn !== undefined);
  return items.length > 0 ? items : [];
}

/* ═══════════ 检索缓存（防限流 60/min）：同词二次检索零请求即时返回 ═══════════ */
/** 键为 trim 后的查询词；值含 null（成功但无结果/失败），缓存「已尝试」避免重复打端点。 */
const searchCache = new Map<string, FoodMaterial[] | null>();
const SEARCH_CACHE_MAX = 64;

/* ═══════════ 检索器 Hook：300ms 防抖 + 缓存 + 取消竞态（组件只消费） ═══════════ */
export interface FoodMaterialSearchState {
  data: FoodMaterial[] | null;
  loading: boolean;
}

export function useFoodMaterialSearch(query: string): FoodMaterialSearchState {
  const [state, setState] = useState<FoodMaterialSearchState>({ data: null, loading: false });

  useEffect(() => {
    const q = query.trim();
    // 空词 → 清空结果、不在 loading，组件渲染空态提示
    if (!q) {
      setState({ data: null, loading: false });
      return;
    }
    // 命中缓存 → 即时返回，不发请求、不进 loading（防限流）
    if (searchCache.has(q)) {
      setState({ data: searchCache.get(q) ?? null, loading: false });
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setState((s) => ({ data: s.data, loading: true }));

    const timer = window.setTimeout(async () => {
      const res = await fetchFoodMaterials(q, controller.signal);
      if (cancelled) return;
      // 简单 LRU 上限：超限清最旧（Map 迭代序即插入序）
      if (searchCache.size >= SEARCH_CACHE_MAX) {
        const oldest = searchCache.keys().next();
        if (!oldest.done) searchCache.delete(oldest.value);
      }
      searchCache.set(q, res);
      setState({ data: res, loading: false });
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query]);

  return state;
}

/* ═══════════ 共享格式化：数字千分位（与 aboutData.formatKpiNumber 口径一致） ═══════════
   保留本文件的同名导出（多处调用点依赖），实现统一委托给 @/i18n/number，
   避免「本文件 与 aboutData 各自实现一份、口径漂移」的老问题。 */
export { formatNumber };

/** 保留 1 位小数（OB/DL/MW 展示用），非有限数返回 null 由调用方隐藏。
 *  用 formatFixed 而非 toFixed：德语小数点是逗号（12,4），toFixed 恒为点（12.4）。 */
export function formatDecimal1(n: number | undefined): string | null {
  if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  return formatFixed(n, 1);
}

/** 保留 2 位小数（DL 展示用），非有限数返回 null。 */
export function formatDecimal2(n: number | undefined): string | null {
  if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  return formatFixed(n, 2);
}
