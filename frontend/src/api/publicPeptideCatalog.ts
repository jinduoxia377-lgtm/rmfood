/**
 * 公开序列库（P3）请求层
 *
 * 数据源：后端公开只读投影 `/api/v1/public/peptide-catalog/*`（P2 已上线）。
 * 三个端点分别对应：家族目录、分页序列、单条序列详情。
 *
 * 约定：
 * - 只用 `fetch`，不经过登录态 axios 客户端：这三个端点是匿名公开数据，
 *   不需要 Cookie / CSRF / token 刷新；失败时由 React Query 的 error 态接管。
 * - 接口自带 `Cache-Control: public, max-age=300`，前端 staleTime 取同一量级
 *   （5 分钟），避免同一会话内重复打后端。
 * - 字段名与后端契约一致（camelCase），不在前端做二次映射：公开投影本身
 *   就是白名单，前端再映射一次只会增加与后端漂移的机会。
 */
import { useQuery } from '@tanstack/react-query';
import { envConfig } from '@/config/env';

/** 列表分页固定 20 条/页（与页面文案「第 x / y 页」共用同一常量） */
export const PUBLIC_PEPTIDE_PAGE_SIZE = 20;

/** 接口自带 300s 缓存，前端 staleTime 与它对齐 */
export const PUBLIC_PEPTIDE_STALE_TIME = 5 * 60_000;

/** 分区：乳源 / 植物源 / 动物源 / 水产源；other 为后端非食源码，前端不渲染 */
export type PublicPeptidePartition = 'milk' | 'plant' | 'animal' | 'aquatic' | 'other';

export interface PublicPeptideCounts {
  /** 后端口径的「食源相关家族数」，不是 L1 策展条目数 */
  l1: number;
  /** L2 文献确证序列总数（291） */
  l2: number;
  /** 已公开的 L2 条数，当前与 l2 相同 */
  l2Published: number;
  /** 合成未验证、不公开的条数（7,560） */
  unverifiedHidden: number;
}

export interface PublicPeptideCategory {
  code: string;
  nameCn: string;
  nameEn: string;
  parentCode: string;
  definition: string;
  examples: string;
  /** 该家族命中 L2 公开集的条数 */
  countConfirmed: number;
  /** 该家族 synthetic_unverified 条数（只显示计数，不展示数据） */
  countUnverified: number;
  partition: PublicPeptidePartition | string;
}

export interface PublicPeptideCategoriesResponse {
  catalogVersion: string;
  asOf: string;
  counts: PublicPeptideCounts;
  categories: PublicPeptideCategory[];
}

export interface PublicPeptideItem {
  code: string;
  sequence: string;
  length: number;
  chainClass: string;
  molecularWeight: number | null;
  netCharge: number | null;
  isoelectricPoint: number | null;
  hydrophobicity: number | null;
  sourceProtein: string | null;
  sourceOrganism: string | null;
  peptideTypeCode: string;
  peptideTypeNameCn: string | null;
  activity: string[];
  activityNameCn: string[];
  measure: string | null;
  doi: string | null;
  provenance: string;
  traceability: string;
  mechanismEvidenceLevel: string | null;
}

export interface PublicPeptidePage {
  total: number;
  page: number;
  page_size: number;
  items: PublicPeptideItem[];
}

/** 详情比列表多一个家族定义字段 */
export interface PublicPeptideDetail extends PublicPeptideItem {
  familyDefinition: string | null;
}

/** 列表查询参数（pageSize 在发请求时映射为后端 snake_case 的 page_size） */
export interface PublicPeptideItemParams {
  page?: number;
  pageSize?: number;
  family?: string | null;
  activity?: string | null;
  chain?: string | null;
  q?: string | null;
}

/** 后端错误：页面据此区分 404（未找到）与其他失败 */
export class PublicPeptideApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'PublicPeptideApiError';
    this.status = status;
  }
}

const BASE = `${envConfig.api.baseUrl.replace(/\/$/, '')}/public/peptide-catalog`;

function buildUrl(path: string, search?: URLSearchParams): string {
  const query = search?.toString();
  return query ? `${BASE}${path}?${query}` : `${BASE}${path}`;
}

/**
 * 统一 fetch 包装。
 *
 * 不吞 4xx：家族/列表接口的 4xx 是真实错误（例如 chain 非法会 422），
 * 页面必须显示可重试的错误态，而不是把空数组当成「没有数据」。
 */
async function requestJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, {
    signal,
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new PublicPeptideApiError(response.status, `公开序列库请求失败（HTTP ${response.status}）`);
  }

  return (await response.json()) as T;
}

/** 家族目录 + 分层计数 + catalogVersion */
export async function fetchPublicPeptideCategories(
  signal?: AbortSignal,
): Promise<PublicPeptideCategoriesResponse> {
  return requestJson<PublicPeptideCategoriesResponse>(buildUrl('/categories'), signal);
}

/** 分页序列列表（家族 / 活性 / 链长 / 关键词） */
export async function fetchPublicPeptideItems(
  params: PublicPeptideItemParams = {},
  signal?: AbortSignal,
): Promise<PublicPeptidePage> {
  const search = new URLSearchParams();
  search.set('page', String(params.page && params.page > 0 ? params.page : 1));
  search.set('page_size', String(params.pageSize ?? PUBLIC_PEPTIDE_PAGE_SIZE));
  if (params.family) search.set('family', params.family);
  if (params.activity) search.set('activity', params.activity);
  if (params.chain) search.set('chain', params.chain);
  if (params.q?.trim()) search.set('q', params.q.trim());

  return requestJson<PublicPeptidePage>(buildUrl('/items', search), signal);
}

/**
 * 单条序列详情。
 *
 * 404 返回 null 而不是抛错：详情页要把「编号不存在/未公开」与「网络/5xx 故障」
 * 区分成两种界面（未找到 vs 可重试的错误），用 null 表达前者最直接。
 */
export async function fetchPublicPeptideItem(
  code: string,
  signal?: AbortSignal,
): Promise<PublicPeptideDetail | null> {
  const normalized = code.trim().toUpperCase();
  if (!normalized) return null;

  const response = await fetch(buildUrl(`/items/${encodeURIComponent(normalized)}`), {
    signal,
    headers: { Accept: 'application/json' },
  });

  if (response.status === 404) return null;
  if (!response.ok) {
    throw new PublicPeptideApiError(response.status, `公开序列库请求失败（HTTP ${response.status}）`);
  }

  return (await response.json()) as PublicPeptideDetail;
}

/**
 * React Query key 的唯一构造点。
 *
 * 第三段固定为 `peptide-public`，与 L1 静态目录的 `['catalog','peptide']` 区分开，
 * 避免两个数据源互相覆盖缓存。
 */
export const publicPeptideQueryKeys = {
  categories: ['catalog', 'peptide-public', 'categories'] as const,
  items: (params: PublicPeptideItemParams) =>
    [
      'catalog',
      'peptide-public',
      'items',
      {
        page: params.page ?? 1,
        pageSize: params.pageSize ?? PUBLIC_PEPTIDE_PAGE_SIZE,
        family: params.family ?? null,
        activity: params.activity ?? null,
        chain: params.chain ?? null,
        q: params.q?.trim() ?? null,
      },
    ] as const,
  detail: (code: string) => ['catalog', 'peptide-public', 'detail', code.trim().toUpperCase()] as const,
};

export function usePublicPeptideCategories() {
  return useQuery({
    queryKey: publicPeptideQueryKeys.categories,
    queryFn: ({ signal }) => fetchPublicPeptideCategories(signal),
    staleTime: PUBLIC_PEPTIDE_STALE_TIME,
  });
}

export function usePublicPeptideItems(params: PublicPeptideItemParams) {
  return useQuery({
    queryKey: publicPeptideQueryKeys.items(params),
    queryFn: ({ signal }) => fetchPublicPeptideItems(params, signal),
    staleTime: PUBLIC_PEPTIDE_STALE_TIME,
  });
}

export function usePublicPeptideItem(code: string | undefined) {
  return useQuery({
    queryKey: publicPeptideQueryKeys.detail(code ?? ''),
    queryFn: ({ signal }) => fetchPublicPeptideItem(code ?? '', signal),
    staleTime: PUBLIC_PEPTIDE_STALE_TIME,
    enabled: Boolean(code?.trim()),
  });
}
