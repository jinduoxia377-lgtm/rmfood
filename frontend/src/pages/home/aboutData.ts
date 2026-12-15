/**
 * aboutData — /about-platform「独有新内容」数据 fetching service
 *
 * 为 About 页三个独有 section（Evidence / DataProvenance / GraphDepth）拉取
 * 两条从未公开展示过的真实公开端点（均无鉴权，经 vite proxy `/api` 转发）：
 *   1. GET /api/v1/databases/peptides/type-stats  → 证据分级（EvidenceGradingSection）
 *   2. GET /api/v1/databases/sync/stats           → 数据新鲜度 + 图谱关系深度
 *                                                    （DataProvenanceSection 取 tcmsp/dfbp，
 *                                                      GraphDepthSection 取 knowledge_graph 子对象）
 *
 * 设计纪律（抄 useHomeKpis.ts，绝不 hang、绝不 throw）：
 *   - AbortController + 3000ms 超时；超时/网络错误/非 200/JSON 解析失败一律静默回落 null。
 *   - 用原生 fetch + 相对路径 /api/...，而非常规 api/client.ts（axios）——避免 CSRF/鉴权头、
 *     token 刷新与 401/5xx 重定向拦截器；About 页是未登录访客的公开入口，必须无鉴权副作用。
 *   - 失败/字段缺失 → 返回 null，组件回落 i18n 静态文案（不带伪造数字）。
 *
 * 信封兼容：/sync/stats 契约描述为 `{ success, data:{...}, timestamp }`，但实测后端可能直接返回
 *   `{ tcmsp, dfbp, knowledge_graph }` 裸载荷；/peptides/type-stats 实测直接返回
 *   `{ peptide_types, food_partition, totals }` 裸载荷。故两个 fetcher 都做「信封容忍」：
 *   若响应带 `data` 字段则解包，否则按裸载荷解析——两种真实形态都能吃下，向后兼容。
 *
 * i18n：后端只返回数字/时间戳/快照 ID；label/unit/desc 一律由组件用 t() 组装（项目铁律）。
 */
import { useEffect, useState } from 'react';
import { formatNumber } from '@/i18n/number';

/* ═══════════ 类型定义（对外导出，供三个 section 组件消费） ═══════════ */

/** type-stats 的 totals（三级证据 + lit_confirmed 再分的逐条 DOI / APD 子档）。
 *  字段缺失即 undefined，组件据此隐藏对应徽标，绝不显示 0 当卖点。 */
export interface TypeStatsTotals {
  all?: number;
  lit_confirmed?: number;
  pubmed_audited?: number;
  synthetic_unverified?: number;
  lit_doi?: number;
  lit_apd?: number;
}

/** 食源分区：真食源 / 非食源 / 待归类（诚实展示 unresolved 循证克制）。 */
export interface TypeStatsFoodPartition {
  food_derived?: number;
  non_food?: number;
  unresolved?: number;
}

/** GET /peptides/type-stats 的可用载荷（peptide_types[] 明细本页不展示，故不取）。 */
export interface TypeStats {
  totals?: TypeStatsTotals;
  food_partition?: TypeStatsFoodPartition;
}

/** TCMSP 同步状态子对象。last_sync 为 null 表示「持续更新中」。 */
export interface TcmspSync {
  total_herbs?: number;
  food_homology_count?: number;
  last_sync?: string;
  snapshot_id?: string;
}

/** DFBP 同步状态子对象。 */
export interface DfbpSync {
  total_peptides?: number;
  last_sync?: string;
  snapshot_id?: string;
}

/** 知识图谱关系深度子对象（区别于节点总数：这里全是「关系/通路」计数）。 */
export interface KnowledgeGraphStats {
  synergy_count?: number;
  antagonism_count?: number;
  compound_target_paths?: number;
  herb_interactions?: number;
  total_diseases?: number;
  total_foods?: number;
}

/** GET /sync/stats 的可用载荷（tcmsp/dfbp/knowledge_graph 三者至少一者可用）。 */
export interface SyncStatsData {
  tcmsp?: TcmspSync;
  dfbp?: DfbpSync;
  knowledge_graph?: KnowledgeGraphStats;
}

const TIMEOUT_MS = 3000;

/** 统一的「带超时 GET + JSON 解析」，永不 throw：任何失败返回 null。 */
async function fetchJsonSafe<T>(url: string): Promise<T | null> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
  // settled：收到响应（无论 ok 与否）即置 true，finally 仅在「未 settle（超时）」时才 abort，
  // 避免成功请求也在网络层记一条 net::ERR_ABORTED 噪音。
  let settled = false;
  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    settled = true; // 已拿到响应 → 请求已完整结束，无需 abort
    if (!res.ok) return null; // 非 200（含 404 未上线）→ 回落 null
    return ((await res.json()) as T) ?? null; // JSON 解析失败走 catch → null
  } catch {
    // AbortError(超时)/网络错误/JSON 解析错误 → 静默回落，不抛出
    return null;
  } finally {
    window.clearTimeout(timeoutId);
    if (!settled) controller.abort(); // 仅超时未 settle 时才 abort，成功不产生 ERR_ABORTED
  }
}

/* ── 运行时校验助手（后端字段可能缺失/类型不符，逐字段把关） ── */
function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function num(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}
function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

/* ── 1) 证据分级：GET /api/v1/databases/peptides/type-stats ── */
export async function fetchTypeStats(): Promise<TypeStats | null> {
  const raw = await fetchJsonSafe<unknown>('/api/v1/databases/peptides/type-stats');
  if (!isRecord(raw)) return null;

  const totalsRaw = isRecord(raw.totals) ? raw.totals : undefined;
  const foodRaw = isRecord(raw.food_partition) ? raw.food_partition : undefined;

  const totals = totalsRaw
    ? {
        all: num(totalsRaw.all),
        lit_confirmed: num(totalsRaw.lit_confirmed),
        pubmed_audited: num(totalsRaw.pubmed_audited),
        synthetic_unverified: num(totalsRaw.synthetic_unverified),
        lit_doi: num(totalsRaw.lit_doi),
        lit_apd: num(totalsRaw.lit_apd),
      }
    : undefined;

  const food_partition = foodRaw
    ? {
        food_derived: num(foodRaw.food_derived),
        non_food: num(foodRaw.non_food),
        unresolved: num(foodRaw.unresolved),
      }
    : undefined;

  // 至少要有一个三级证据计数可用，才认为响应可用于渲染（否则回落 i18n 静态）。
  const hasLevel =
    totals &&
    (totals.lit_confirmed !== undefined ||
      totals.pubmed_audited !== undefined ||
      totals.synthetic_unverified !== undefined);
  if (!hasLevel) return null;

  return { totals, food_partition };
}

/* ── 2) 新鲜度 + 图谱深度：GET /api/v1/databases/sync/stats（一次调用两 section 共用） ── */
export async function fetchSyncStats(): Promise<SyncStatsData | null> {
  const raw = await fetchJsonSafe<unknown>('/api/v1/databases/sync/stats');
  if (!isRecord(raw)) return null;

  // 信封容忍：有 data 字段则解包，否则用裸载荷。
  const payload = isRecord(raw.data) ? raw.data : raw;

  const tcmsp = parseTcmsp(payload.tcmsp);
  const dfbp = parseDfbp(payload.dfbp);
  const knowledge_graph = parseKnowledgeGraph(payload.knowledge_graph);

  // 至少一个子对象可用才认为响应可用；缺的子对象由各 section 自行回落。
  if (!tcmsp && !dfbp && !knowledge_graph) return null;

  return { tcmsp, dfbp, knowledge_graph };
}

function parseTcmsp(v: unknown): TcmspSync | undefined {
  if (!isRecord(v)) return undefined;
  const out: TcmspSync = {};
  const total = num(v.total_herbs);
  if (total !== undefined) out.total_herbs = total;
  const fh = num(v.food_homology_count);
  if (fh !== undefined) out.food_homology_count = fh;
  const ls = str(v.last_sync);
  if (ls) out.last_sync = ls;
  const sid = str(v.snapshot_id);
  if (sid) out.snapshot_id = sid;
  return Object.keys(out).length > 0 ? out : undefined;
}

function parseDfbp(v: unknown): DfbpSync | undefined {
  if (!isRecord(v)) return undefined;
  const out: DfbpSync = {};
  const total = num(v.total_peptides);
  if (total !== undefined) out.total_peptides = total;
  const ls = str(v.last_sync);
  if (ls) out.last_sync = ls;
  const sid = str(v.snapshot_id);
  if (sid) out.snapshot_id = sid;
  return Object.keys(out).length > 0 ? out : undefined;
}

function parseKnowledgeGraph(v: unknown): KnowledgeGraphStats | undefined {
  if (!isRecord(v)) return undefined;
  const out: KnowledgeGraphStats = {};
  const synergy = num(v.synergy_count);
  if (synergy !== undefined) out.synergy_count = synergy;
  const antag = num(v.antagonism_count);
  if (antag !== undefined) out.antagonism_count = antag;
  const paths = num(v.compound_target_paths);
  if (paths !== undefined) out.compound_target_paths = paths;
  const inter = num(v.herb_interactions);
  if (inter !== undefined) out.herb_interactions = inter;
  const diseases = num(v.total_diseases);
  if (diseases !== undefined) out.total_diseases = diseases;
  const foods = num(v.total_foods);
  if (foods !== undefined) out.total_foods = foods;
  return Object.keys(out).length > 0 ? out : undefined;
}

/* ═══════════ 挂载即拉取的 Hooks（组件只消费，不重复写 effect） ═══════════ */
/* 抄 useHomeKpis / peptideExplorerApi.usePeptideExplorerStatic：mount 拉取一次、cancelled 旗标防竞态、
 *    失败保持 null，组件始终有静态可渲染。
 * 模块级缓存（M4 去重）：sync/stats 被 DataProvenance + GraphDepth 两个 section 各挂一次，
 *   type-stats 亦可能多处消费；用「模块级结果缓存 + in-flight Promise 去重」保证同端点一次进页只拉一次：
 *   - 命中结果缓存 → 直接复用，零请求；
 *   - 首次未 settle → 缓存 in-flight Promise，并发挂载共享同一次请求（不会各发一条）；
 *   - 失败（null）→ 结果缓存保持 undefined、in-flight 清空，后续挂载可重试。 */

/** 证据分级结果缓存：undefined=未拉过，null=已拉过但失败，对象=成功。 */
let typeStatsCache: TypeStats | null | undefined;
let typeStatsInflight: Promise<TypeStats | null> | null = null;

function loadTypeStats(): Promise<TypeStats | null> {
  if (typeStatsCache !== undefined) return Promise.resolve(typeStatsCache);
  if (!typeStatsInflight) {
    typeStatsInflight = fetchTypeStats()
      .then((data) => {
        typeStatsCache = data;
        return data;
      })
      .finally(() => {
        typeStatsInflight = null; // 让失败后可重试；成功已写入 typeStatsCache
      });
  }
  return typeStatsInflight;
}

/** 证据分级（EvidenceGradingSection 用）。返回 TypeStats | null。 */
export function useTypeStats(): TypeStats | null {
  const [stats, setStats] = useState<TypeStats | null>(typeStatsCache ?? null);
  useEffect(() => {
    let cancelled = false;
    loadTypeStats().then((data) => {
      if (!cancelled) setStats(data);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return stats;
}

/** 新鲜度 + 图谱深度结果缓存：undefined=未拉过，null=已拉过但失败，对象=成功。 */
let syncStatsCache: SyncStatsData | null | undefined;
let syncStatsInflight: Promise<SyncStatsData | null> | null = null;

function loadSyncStats(): Promise<SyncStatsData | null> {
  if (syncStatsCache !== undefined) return Promise.resolve(syncStatsCache);
  if (!syncStatsInflight) {
    syncStatsInflight = fetchSyncStats()
      .then((data) => {
        syncStatsCache = data;
        return data;
      })
      .finally(() => {
        syncStatsInflight = null; // 让失败后可重试；成功已写入 syncStatsCache
      });
  }
  return syncStatsInflight;
}

/** 新鲜度 + 图谱深度（DataProvenance / GraphDepth 两 section 共用一次调用）。返回 SyncStatsData | null。 */
export function useSyncStats(): SyncStatsData | null {
  const [stats, setStats] = useState<SyncStatsData | null>(syncStatsCache ?? null);
  useEffect(() => {
    let cancelled = false;
    loadSyncStats().then((data) => {
      if (!cancelled) setStats(data);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return stats;
}

/* ── 共享格式化：数字千分位（en-US），与首页既有静态风格一致 ── */
export function formatKpiNumber(n: number): string {
  return formatNumber(n);
}

/* ── 共享格式化：ISO 时间戳 → YYYY-MM-DD（last_sync 为 null/无效时由组件回落占位） ── */
export function formatSyncDate(iso: string | undefined): string | null {
  if (!iso) return null;
  // ISO 字符串前 10 位即 YYYY-MM-DD，避免依赖本地时区造成日期漂移。
  if (/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso.slice(0, 10);
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}
