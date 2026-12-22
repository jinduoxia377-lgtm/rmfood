/**
 * 莱茵新闻 · 公开读数据层（P1–P4）
 *
 * 数据源：`/api/v1/public/news/*`（契约见 docs/news/03-backend.md §3.2）。
 *
 * 约定（与 api/publicPeptideCatalog.ts 同源）：
 * - 只用 `fetch`，不经过 api/client.ts 的 axios 实例：公开新闻是匿名只读数据，
 *   不需要 Cookie / CSRF / 401 刷新；用 axios 反而会带来鉴权副作用。
 * - 字段名与后端契约一致（camelCase），前端不二次映射。
 * - 后端未就绪时不抛未捕获异常：错误统一收敛为 `NewsApiError`（带 status），
 *   由页面渲染错误态，绝不 console 刷屏。
 *
 * 与后端的 locale 口径差异（03-backend.md §3.2）：
 *   后端公开读接受 `zh-CN` / `en` / `de`；i18n 内部是 `zh-CN` / `en-US` / `de-DE`。
 *   `toNewsLocale()` 是唯一的换算点，页面不得自行拼 locale 字符串。
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { envConfig } from '@/config/env';

/* ── 契约类型（03-backend.md §3.2 公开投影）──────────────────────── */

/** 6 态状态机（00-方案总览 §4 D1）：前端类型补全，但公开投影只回 published / archived */
export type NewsStatus =
  | 'draft'
  | 'pending_review'
  | 'scheduled'
  | 'published'
  | 'offline'
  | 'archived';

/** 列表排序；`latest` 为默认，不写 query */
export type NewsSort = 'latest' | 'views';

export interface NewsCategoryRef {
  code: string;
  name: string;
}

export interface NewsAuthorRef {
  id: number;
  name: string;
  avatar: string | null;
}

export interface NewsListItem {
  id: number;
  slug: string;
  title: string;
  summary: string;
  coverImage: string | null;
  /** 封面替代文字（编辑器可填；空时前端回退到标题） */
  coverImageAlt: string | null;
  category: NewsCategoryRef | null;
  tags: string[];
  author: NewsAuthorRef | null;
  publishedAt: string | null;
  updatedAt: string;
  readingMinutes: number;
  views: number;
  pinned: boolean;
  /** 实际内容语言（后端回退后可能 ≠ 请求 locale） */
  contentLocale: string;
  availableLocales: string[];
}

export interface NewsSeo {
  title: string | null;
  description: string | null;
  keywords: string[];
}

/* ── GEO（生成式引擎优化）公开投影 ───────────────────────────── */

export interface NewsGeoFaq {
  question: string;
  answer: string;
}

export interface NewsGeoCitation {
  title: string;
  url: string;
  publisher?: string | null;
}

/** 公开详情的 GEO 摘要块；老文章可能为空对象或全空列表，渲染时需降级 */
export interface NewsGeo {
  answer?: string | null;
  takeaways?: string[];
  faq?: NewsGeoFaq[];
  citations?: NewsGeoCitation[];
  entities?: string[];
}

/** 详情：列表项 + 正文/SEO/译文/相关阅读 */
export interface NewsDetail extends NewsListItem {
  /** Markdown 原文（D8：前端渲染，后端不做 HTML 输出） */
  body: string;
  /** 后台单独指定的社交分享图；未填时回退 coverImage */
  ogImage: string | null;
  seo: NewsSeo;
  /** 真实存在的语言版本：{ 'en': { slug, title } } */
  translations: Record<string, { slug: string; title: string }>;
  related: NewsListItem[];
  /** 已归档（内容仍可读，但不再更新；页面显示提示条） */
  archived?: boolean;
  /** GEO 内容（AI 摘要 / 要点 / FAQ / 来源 / 实体）；老文章可缺省 */
  geo?: NewsGeo | null;
  /** 中文（canonical）slug；任何语言页都返回，用于生成 hreflang 的中文条目 */
  canonicalSlug?: string | null;
  /** 机器翻译披露：当前语言版本由 MT 生成时非空（发布前必须人工校订） */
  machineTranslated?: MachineTranslated | null;
}

/** 机器翻译披露信息（公开页据此显示「机器翻译 + 人工校订」说明） */
export interface MachineTranslated {
  /** 机器翻译生成时间（ISO UTC） */
  generatedAt: string | null;
  /** 人工校订时间（ISO UTC）；发布前置条件，故已上线内容必有值 */
  reviewedAt: string | null;
}

export interface NewsPage<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  /** 仅第 1 页且无筛选时返回（≤3 条），不计入 total，items 不含置顶 */
  pinned?: T[];
}

export interface NewsCategory {
  code: string;
  name: string;
  count: number;
}

export interface NewsTag {
  slug: string;
  name: string;
  count: number;
}

export interface NewsListParams {
  /** i18n 语言（zh-CN / en-US / de-DE），发请求时由 toNewsLocale 换算 */
  locale: string;
  page?: number;
  pageSize?: number;
  category?: string;
  tag?: string;
  q?: string;
  sort?: NewsSort;
}

/* ── 常量 ─────────────────────────────────────────────────────── */

/** 列表每页 12 条（04-design §4.6：桌面 2 列 × 6 行） */
export const NEWS_PAGE_SIZE = 12;

/** 列表：对齐后端 `Cache-Control: max-age=300` */
export const NEWS_LIST_STALE_TIME = 5 * 60_000;
/** 详情：对齐后端 `max-age=600` */
export const NEWS_DETAIL_STALE_TIME = 10 * 60_000;
/** 分类 / 标签：对齐后端 `max-age=1800`，低频 */
export const NEWS_TAXONOMY_STALE_TIME = 30 * 60_000;

/* ── 错误 ─────────────────────────────────────────────────────── */

/**
 * 公开新闻请求错误。
 *
 * `status` 是页面区分「内容不存在（404）」「已下线（410）」「服务端故障（5xx）」
 * 的唯一依据（D2 裁决：offline 返回 410 Gone，前端 410 与 404 同页不同文案）。
 * `errorCode` 来自后端错误体（如 `ARTICLE_OFFLINE`），可能为空。
 */
export class NewsApiError extends Error {
  readonly status: number;
  readonly errorCode: string | null;

  constructor(status: number, message: string, errorCode: string | null = null) {
    super(message);
    this.name = 'NewsApiError';
    this.status = status;
    this.errorCode = errorCode;
  }
}

/* ── locale / URL ─────────────────────────────────────────────── */

/**
 * i18n 语言 → 后端公开读 locale。
 * 后端只认 zh-CN / en / de（03-backend.md §3.2），其余一律按中文。
 */
export function toNewsLocale(lang: string | undefined): string {
  if (!lang) return 'zh-CN';
  const lower = lang.toLowerCase();
  if (lower.startsWith('en')) return 'en';
  if (lower.startsWith('de')) return 'de';
  return 'zh-CN';
}

/** 公开新闻接口基址（不含末尾斜杠） */
export const NEWS_API_BASE = `${envConfig.api.baseUrl.replace(/\/$/, '')}/public/news`;

/** 列表 URL（导出以便单测直接断言拼接结果） */
export function buildNewsListUrl(params: NewsListParams): string {
  const search = new URLSearchParams();
  search.set('locale', toNewsLocale(params.locale));
  search.set('page', String(params.page && params.page > 0 ? params.page : 1));
  search.set('page_size', String(params.pageSize ?? NEWS_PAGE_SIZE));
  if (params.category) search.set('category', params.category);
  if (params.tag) search.set('tag', params.tag);
  if (params.q?.trim()) search.set('q', params.q.trim());
  // latest 是默认值，不写进 URL：避免 `?sort=latest` 与无 query 变成两个缓存键
  if (params.sort === 'views') search.set('sort', 'views');
  return `${NEWS_API_BASE}?${search.toString()}`;
}

/** 详情 URL */
export function buildNewsDetailUrl(slug: string, locale: string): string {
  const search = new URLSearchParams();
  search.set('locale', toNewsLocale(locale));
  return `${NEWS_API_BASE}/${encodeURIComponent(slug)}?${search.toString()}`;
}

/** 分类 URL */
export function buildNewsCategoriesUrl(locale: string): string {
  return `${NEWS_API_BASE}/categories?${new URLSearchParams({ locale: toNewsLocale(locale) }).toString()}`;
}

/** 标签 URL */
export function buildNewsTagsUrl(locale: string, limit = 30): string {
  const search = new URLSearchParams();
  search.set('locale', toNewsLocale(locale));
  search.set('limit', String(limit));
  return `${NEWS_API_BASE}/tags?${search.toString()}`;
}

/** 阅读量上报 URL */
export function buildNewsViewUrl(slug: string): string {
  return `${NEWS_API_BASE}/${encodeURIComponent(slug)}/view`;
}

/* ── fetch 封装 ───────────────────────────────────────────────── */

/** 从错误响应体里尽量取 error_code（后端 404/410 用 `{detail:{error_code,message}}`） */
function readErrorCode(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const detail = (payload as { detail?: unknown }).detail;
  if (typeof detail === 'string') return null;
  if (detail && typeof detail === 'object') {
    const code = (detail as { error_code?: unknown }).error_code;
    if (typeof code === 'string') return code;
  }
  return null;
}

async function requestJson<T>(url: string, locale: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, {
    signal,
    headers: {
      Accept: 'application/json',
      // i18n 语言（en-US / de-DE）作为标准 Accept-Language；内容语言由 ?locale= 决定
      'Accept-Language': locale,
    },
  });

  if (!response.ok) {
    let code: string | null = null;
    try {
      code = readErrorCode(await response.json());
    } catch {
      // 错误体不是 JSON（网关 502 HTML 等）时忽略，保留 HTTP status
    }
    throw new NewsApiError(response.status, `新闻请求失败（HTTP ${response.status}）`, code);
  }

  return (await response.json()) as T;
}

/* ── 公开请求函数 ─────────────────────────────────────────────── */

export function fetchNewsList(params: NewsListParams, signal?: AbortSignal): Promise<NewsPage<NewsListItem>> {
  return requestJson<NewsPage<NewsListItem>>(buildNewsListUrl(params), params.locale, signal);
}

/**
 * 详情。
 *
 * 404 / 410 也抛 `NewsApiError`（带 status），由页面区分：
 *  - 404：文章不存在 / 未发布 / 已删除
 *  - 410：已下线（D2）
 * 这里不返回 null，因为 404 与 410 的界面文案不同，必须让调用方拿到 status。
 */
export function fetchNewsDetail(slug: string, locale: string, signal?: AbortSignal): Promise<NewsDetail> {
  return requestJson<NewsDetail>(buildNewsDetailUrl(slug, locale), locale, signal);
}

export function fetchNewsCategories(locale: string, signal?: AbortSignal): Promise<NewsCategory[]> {
  return requestJson<NewsCategory[]>(buildNewsCategoriesUrl(locale), locale, signal);
}

export function fetchNewsTags(locale: string, limit = 30, signal?: AbortSignal): Promise<NewsTag[]> {
  return requestJson<NewsTag[]>(buildNewsTagsUrl(locale, limit), locale, signal);
}

/**
 * 阅读量上报（P6）。`204` 无响应体；失败一律静默（不阻塞阅读）。
 * 调用方负责 sessionStorage 去重（04-design §5.9）。
 */
export async function reportNewsView(slug: string): Promise<void> {
  try {
    await fetch(buildNewsViewUrl(slug), {
      method: 'POST',
      // 公开读匿名上报：不带 Cookie，避免 CSRF 中间件拦截
      credentials: 'omit',
      headers: { Accept: 'application/json' },
    });
  } catch {
    // 静默：阅读量是辅助指标，失败不影响正文
  }
}

/* ── query key（pub 域）───────────────────────────────────────── */

/** 去掉 undefined，并给 page/pageSize 补默认值：保证 `?page=1` 与无 page 命中同一缓存 */
function normalizeListParams(params: NewsListParams) {
  // `q` 用 `||` 而非 `??`：空白搜索等于没搜索，必须与「无 q」共享同一个缓存键
  const trimmedQuery = params.q?.trim() || null;
  return {
    locale: toNewsLocale(params.locale),
    page: params.page && params.page > 0 ? params.page : 1,
    pageSize: params.pageSize ?? NEWS_PAGE_SIZE,
    category: params.category ?? null,
    tag: params.tag ?? null,
    q: trimmedQuery,
    sort: params.sort ?? 'latest',
  };
}

export const newsKeys = {
  all: ['news'] as const,
  pub: {
    lists: () => ['news', 'pub', 'list'] as const,
    list: (params: NewsListParams) => ['news', 'pub', 'list', normalizeListParams(params)] as const,
    details: () => ['news', 'pub', 'detail'] as const,
    detail: (slug: string, locale: string) =>
      ['news', 'pub', 'detail', slug, toNewsLocale(locale)] as const,
    categories: (locale: string) => ['news', 'pub', 'categories', toNewsLocale(locale)] as const,
    tags: (locale: string, limit = 30) => ['news', 'pub', 'tags', toNewsLocale(locale), limit] as const,
  },
} as const;

/* ── React Query hooks ───────────────────────────────────────── */

/**
 * 列表。
 *
 * - `placeholderData: keepPreviousData`：翻页/改筛选时不闪整页骨架（02-frontend §5.5）。
 * - 404/410 不重试（这类错误重试也不会变好）；5xx/网络交给 queryClient 默认策略。
 * - `options.enabled`：分类/标签不存在时页面据此关掉列表请求，
 *   避免先闪一次空列表再变 404（hooks 不能条件调用，所以用 enabled 而不是 if）。
 */
export function useNewsList(params: NewsListParams, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: newsKeys.pub.list(params),
    queryFn: ({ signal }) => fetchNewsList(params, signal),
    staleTime: NEWS_LIST_STALE_TIME,
    gcTime: 10 * 60_000,
    placeholderData: keepPreviousData,
    enabled: options?.enabled ?? true,
  });
}

export function useNewsDetail(slug: string | undefined, locale: string) {
  return useQuery({
    queryKey: newsKeys.pub.detail(slug ?? '', locale),
    queryFn: ({ signal }) => fetchNewsDetail(slug ?? '', locale, signal),
    staleTime: NEWS_DETAIL_STALE_TIME,
    gcTime: 30 * 60_000,
    enabled: Boolean(slug?.trim()),
    // 404 / 410 是确定性结果，重试无意义
    retry: (failureCount, error) =>
      error instanceof NewsApiError && (error.status === 404 || error.status === 410)
        ? false
        : failureCount < 1,
  });
}

export function useNewsCategories(locale: string) {
  return useQuery({
    queryKey: newsKeys.pub.categories(locale),
    queryFn: ({ signal }) => fetchNewsCategories(locale, signal),
    staleTime: NEWS_TAXONOMY_STALE_TIME,
    gcTime: 60 * 60_000,
  });
}

export function useNewsTags(locale: string, limit = 30) {
  return useQuery({
    queryKey: newsKeys.pub.tags(locale, limit),
    queryFn: ({ signal }) => fetchNewsTags(locale, limit, signal),
    staleTime: NEWS_TAXONOMY_STALE_TIME,
    gcTime: 60 * 60_000,
  });
}

/* ── 小工具 ───────────────────────────────────────────────────── */

/** slug 合法性（后端保证 `^[a-z0-9-]+$`）：非法直接渲染 404 态，不发请求 */
export function isValidNewsSlug(slug: string | undefined): slug is string {
  return typeof slug === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
}

/** 后端时间 → Date（非法值返回 null，页面降级不渲染时间） */
export function parseNewsDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
