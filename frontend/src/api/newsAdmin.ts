/**
 * 莱茵新闻管理端 API（A1–A32，03-backend.md §3.3/§3.4）
 *
 * 与公开侧 `api/news.ts` 的区别：
 * - 管理端走 axios `api` 实例（自动带 cookie + CSRF 头），公开侧用裸 fetch（匿名缓存友好）；
 * - 管理端字段 snake_case（后端契约），公开侧 camelCase。
 */
import api from './client';

export type NewsStatus =
  | 'draft'
  | 'pending_review'
  | 'scheduled'
  | 'published'
  | 'offline'
  | 'archived';

export type UserRole = 'editor' | 'reviewer' | 'admin';

export interface NewsTranslationBrief {
  slug: string;
  title: string;
  is_published: boolean;
}

export interface AdminNewsItem {
  id: number;
  slug: string;
  title: string;
  subtitle: string | null;
  summary: string | null;
  category_id: number | null;
  category: { code: string; name: string } | null;
  tag_ids: number[];
  tag_names: string[];
  author_id: number | null;
  author_name: string | null;
  reviewer_id: number | null;
  status: NewsStatus;
  is_pinned: boolean;
  pin_weight: number;
  view_count: number;
  word_count: number;
  scheduled_at: string | null;
  published_at: string | null;
  offline_at: string | null;
  archived_at: string | null;
  reviewed_at: string | null;
  updated_at: string | null;
  created_at: string | null;
  content_locales: string[];
  translations: Record<string, NewsTranslationBrief>;
}

export interface AdminNewsDetail extends AdminNewsItem {
  content_markdown: string;
  cover_image_url: string | null;
  cover_image_alt: string | null;
  seo_title: string | null;
  seo_description: string | null;
  seo_keywords: string[];
  canonical_url: string | null;
  og_image_url: string | null;
  source_type: 'original' | 'reprint' | 'translation';
  source_name: string | null;
  source_url: string | null;
  authorization_note: string | null;
  disclaimer: string | null;
  review_notes: string | null;
  locale: string;
  published_revision_id: number | null;
  revisions_count: number;
}

export interface AdminNewsList {
  items: AdminNewsItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface AdminNewsListParams {
  page?: number;
  page_size?: number;
  status?: string;
  category_id?: number;
  tag_id?: number;
  author_id?: number;
  q?: string;
  locale?: string;
  sort?: 'updated_at_desc' | 'created_at_desc';
}

export interface NewsDraftPayload {
  title?: string;
  subtitle?: string | null;
  summary?: string | null;
  content_markdown?: string;
  cover_image_url?: string | null;
  cover_image_alt?: string | null;
  category_id?: number | null;
  tag_ids?: number[];
  seo_title?: string | null;
  seo_description?: string | null;
  seo_keywords?: string[];
  canonical_url?: string | null;
  og_image_url?: string | null;
  source_type?: 'original' | 'reprint' | 'translation';
  source_name?: string | null;
  source_url?: string | null;
  authorization_note?: string | null;
  disclaimer?: string | null;
  scheduled_at?: string | null;
  /** 乐观锁基准：详情返回的 updated_at 原样回传 */
  base_updated_at?: string | null;
}

export interface NewsCategoryItem {
  id: number;
  code: string;
  name: string;
  name_en: string | null;
  name_de: string | null;
  description: string | null;
  is_active: boolean;
  sort_order: number;
  article_count?: number;
}

export interface NewsTagItem {
  id: number;
  name: string;
  slug: string;
  name_en: string | null;
  name_de: string | null;
  color: string | null;
  usage_count: number;
}

export interface NewsRevisionItem {
  id: number;
  version_no: number;
  status_snapshot: string;
  editor_id: number | null;
  change_note: string | null;
  created_at: string | null;
}

export interface NewsStats {
  counts: Record<NewsStatus, number>;
  total_views: number;
  top_articles: { id: number; title: string; views: number }[];
}

const BASE = '/admin/news';

export async function listNews(params: AdminNewsListParams = {}): Promise<AdminNewsList> {
  const { data } = await api.get<AdminNewsList>(BASE, { params });
  return data;
}

export async function getNews(id: number): Promise<AdminNewsDetail> {
  const { data } = await api.get<AdminNewsDetail>(`${BASE}/${id}`);
  return data;
}

export async function createNews(payload: NewsDraftPayload): Promise<AdminNewsDetail> {
  const { data } = await api.post<AdminNewsDetail>(BASE, payload);
  return data;
}

export async function updateNews(
  id: number,
  payload: NewsDraftPayload,
  autosave = false,
): Promise<AdminNewsDetail> {
  const { data } = await api.put<AdminNewsDetail>(`${BASE}/${id}`, payload, {
    params: autosave ? { autosave: 1 } : undefined,
  });
  return data;
}

export async function deleteNews(id: number): Promise<void> {
  await api.delete(`${BASE}/${id}`);
}

export async function submitNews(id: number): Promise<AdminNewsDetail> {
  const { data } = await api.post<AdminNewsDetail>(`${BASE}/${id}/submit`);
  return data;
}

export async function withdrawNews(id: number): Promise<AdminNewsDetail> {
  const { data } = await api.post<AdminNewsDetail>(`${BASE}/${id}/withdraw`);
  return data;
}

export async function reviewNews(
  id: number,
  payload: { decision: 'approve' | 'reject'; notes?: string; publish_now?: boolean; scheduled_at?: string },
): Promise<AdminNewsDetail> {
  const { data } = await api.post<AdminNewsDetail>(`${BASE}/${id}/review`, payload);
  return data;
}

export async function publishNews(id: number): Promise<AdminNewsDetail> {
  const { data } = await api.post<AdminNewsDetail>(`${BASE}/${id}/publish`);
  return data;
}

export async function unpublishNews(id: number, reason?: string): Promise<AdminNewsDetail> {
  const { data } = await api.post<AdminNewsDetail>(`${BASE}/${id}/unpublish`, { reason });
  return data;
}

export async function scheduleNews(id: number, publishAt: string): Promise<AdminNewsDetail> {
  const { data } = await api.post<AdminNewsDetail>(`${BASE}/${id}/schedule`, {
    publish_at: publishAt,
  });
  return data;
}

export async function archiveNews(id: number, reason?: string): Promise<AdminNewsDetail> {
  const { data } = await api.post<AdminNewsDetail>(`${BASE}/${id}/archive`, { reason });
  return data;
}

export async function restoreNews(id: number): Promise<AdminNewsDetail> {
  const { data } = await api.post<AdminNewsDetail>(`${BASE}/${id}/restore`);
  return data;
}

export async function pinNews(
  id: number,
  pinned: boolean,
  pinWeight?: number,
): Promise<AdminNewsDetail> {
  const { data } = await api.post<AdminNewsDetail>(`${BASE}/${id}/pin`, {
    pinned,
    pin_weight: pinWeight,
  });
  return data;
}

export async function uploadNewsImage(file: File): Promise<{
  url: string;
  width: number;
  height: number;
  mime: string;
  size: number;
}> {
  const form = new FormData();
  form.append('file', file);
  const { data } = await api.post(`${BASE}/uploads`, form);
  return data;
}

export async function listCategories(): Promise<NewsCategoryItem[]> {
  const { data } = await api.get<{ items: NewsCategoryItem[] }>(`${BASE}/categories`);
  return data.items;
}

export async function listTags(q?: string): Promise<NewsTagItem[]> {
  const { data } = await api.get<{ items: NewsTagItem[] }>(`${BASE}/tags`, {
    params: q ? { q } : undefined,
  });
  return data.items;
}

export async function listRevisions(
  id: number,
): Promise<{ items: NewsRevisionItem[]; total: number }> {
  const { data } = await api.get(`${BASE}/${id}/revisions`);
  return data;
}

export async function getRevision(id: number, revisionId: number) {
  const { data } = await api.get(`${BASE}/${id}/revisions/${revisionId}`);
  return data;
}

export async function restoreRevision(id: number, revisionId: number, note?: string) {
  const { data } = await api.post(`${BASE}/${id}/revisions/${revisionId}/restore`, { note });
  return data;
}

export async function createPreviewToken(id: number): Promise<{ token: string; url: string; expires_at: string }> {
  const { data } = await api.post(`${BASE}/${id}/preview-token`);
  return data;
}

export async function getStats(): Promise<NewsStats> {
  const { data } = await api.get<NewsStats>(`${BASE}/stats`);
  return data;
}

export const STATUS_LABELS: Record<NewsStatus, string> = {
  draft: '草稿',
  pending_review: '待审核',
  scheduled: '定时',
  published: '已发布',
  offline: '已下线',
  archived: '已归档',
};
