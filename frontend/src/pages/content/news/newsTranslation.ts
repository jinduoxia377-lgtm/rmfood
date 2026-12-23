/**
 * newsTranslation.ts — 译文表单模型与纯函数
 *
 * 与 `newsGeo.ts` 同构：snake_case ⇄ 表单、完成度、非破坏性同步。
 * 面板（`NewsTranslationPanel.tsx`）负责自动保存与冲突处理，这里只管数据形状。
 */
import type { ArticleTranslation, TranslationPayload } from '@/api/newsAdmin';
import { emptyGeoForm, geoFromPartial, geoToPayload, type NewsGeoForm } from './newsGeo';

export type TranslationLocale = 'en' | 'de';

export const TRANSLATION_LOCALES: TranslationLocale[] = ['en', 'de'];

/** 中文原稿（同步与只读展示的来源） */
export interface TranslationSource {
  slug: string;
  title: string;
  subtitle: string | null;
  summary: string | null;
  content_markdown: string;
}

export interface TranslationFormState {
  locale: TranslationLocale;
  slug: string;
  title: string;
  subtitle: string;
  summary: string;
  content_markdown: string;
  seo_title: string;
  seo_description: string;
  geo: NewsGeoForm;
  /** 乐观锁基准：服务端返回的 updated_at 原样回传 */
  base_updated_at: string | null;
}

export type TranslationRequiredField = 'slug' | 'title' | 'content_markdown';

export function isTranslationLocale(value: string): value is TranslationLocale {
  return value === 'en' || value === 'de';
}

/** 后端对 slug 的硬限制：只允许小写字母/数字/连字符，且不超过 80 字符 */
export const TRANSLATION_SLUG_MAX_LENGTH = 80;

/**
 * 默认本地化 slug：`<文章slug>-<locale>`，并保证总长不超过 80 字符。
 *
 * 文章 slug 本身就可能已经顶到 80 字符（例如长拼音标题），再拼 `-en` 就是 83，
 * 后端会以 INVALID_SLUG 拒绝——表现为「译文一个字都存不进去，每次自动保存都 400」。
 */
export function defaultTranslationSlug(baseSlug: string, locale: TranslationLocale): string {
  const suffix = `-${locale}`;
  const room = Math.max(0, TRANSLATION_SLUG_MAX_LENGTH - suffix.length);
  const head = baseSlug.trim().slice(0, room).replace(/-+$/, '');
  return head ? `${head}${suffix}` : '';
}

export function emptyTranslationForm(
  locale: TranslationLocale,
  baseSlug: string,
): TranslationFormState {
  return {
    locale,
    slug: defaultTranslationSlug(baseSlug, locale),
    title: '',
    subtitle: '',
    summary: '',
    content_markdown: '',
    seo_title: '',
    seo_description: '',
    geo: emptyGeoForm(),
    base_updated_at: null,
  };
}

export function translationToForm(item: ArticleTranslation): TranslationFormState {
  const locale: TranslationLocale = item.locale === 'de' ? 'de' : 'en';
  return {
    locale,
    slug: item.slug ?? '',
    title: item.title ?? '',
    subtitle: item.subtitle ?? '',
    summary: item.summary ?? '',
    content_markdown: item.content_markdown ?? '',
    seo_title: item.seo_title ?? '',
    seo_description: item.seo_description ?? '',
    geo: geoFromPartial(item),
    base_updated_at: item.updated_at ?? null,
  };
}

export function toTranslationPayload(form: TranslationFormState): TranslationPayload {
  const geo = geoToPayload(form.geo);
  return {
    slug: form.slug.trim(),
    title: form.title,
    subtitle: form.subtitle || null,
    summary: form.summary || null,
    content_markdown: form.content_markdown,
    seo_title: form.seo_title || null,
    seo_description: form.seo_description || null,
    seo_keywords: geo.seo_keywords,
    geo_answer: geo.geo_answer,
    geo_takeaways: geo.geo_takeaways,
    geo_faq: geo.geo_faq,
    geo_citations: geo.geo_citations,
    geo_entities: geo.geo_entities,
    geo_target_queries: geo.geo_target_queries,
    base_updated_at: form.base_updated_at,
  };
}

/** 保存/发布前必填项；顺序固定，便于在 UI 里稳定展示 */
export function translationMissingFields(form: TranslationFormState): TranslationRequiredField[] {
  const missing: TranslationRequiredField[] = [];
  if (!form.slug.trim()) missing.push('slug');
  if (!form.title.trim()) missing.push('title');
  if (!form.content_markdown.trim()) missing.push('content_markdown');
  return missing;
}

/** 完成度：slug 25 + 标题 25 + 正文 50 */
export function translationCompleteness(form: TranslationFormState): number {
  let percent = 0;
  if (form.slug.trim()) percent += 25;
  if (form.title.trim()) percent += 25;
  if (form.content_markdown.trim()) percent += 50;
  return percent;
}

/**
 * 从中文稿同步：只填**空**字段，绝不覆盖已写内容。
 * slug 仅在为空时给 `${source.slug}-${locale}`。
 */
export function copySourceIntoDraft(
  form: TranslationFormState,
  source: TranslationSource,
): TranslationFormState {
  return {
    ...form,
    slug: form.slug.trim() ? form.slug : `${source.slug}-${form.locale}`,
    title: form.title.trim() ? form.title : source.title,
    subtitle: form.subtitle.trim() ? form.subtitle : (source.subtitle ?? ''),
    summary: form.summary.trim() ? form.summary : (source.summary ?? ''),
    content_markdown: form.content_markdown.trim() ? form.content_markdown : source.content_markdown,
  };
}

/** 结构化判等：用于判断服务端刷新是否应覆盖草稿 */
export function isTranslationFormEqual(
  a: TranslationFormState,
  b: TranslationFormState,
): boolean {
  return (
    a.locale === b.locale &&
    a.slug === b.slug &&
    a.title === b.title &&
    a.subtitle === b.subtitle &&
    a.summary === b.summary &&
    a.content_markdown === b.content_markdown &&
    a.seo_title === b.seo_title &&
    a.seo_description === b.seo_description &&
    a.base_updated_at === b.base_updated_at &&
    isGeoEqual(a.geo, b.geo)
  );
}

function isGeoEqual(a: NewsGeoForm, b: NewsGeoForm): boolean {
  return (
    a.geo_answer === b.geo_answer &&
    a.seo_keywords.join('\u0001') === b.seo_keywords.join('\u0001') &&
    a.geo_takeaways.join('\u0001') === b.geo_takeaways.join('\u0001') &&
    a.geo_entities.join('\u0001') === b.geo_entities.join('\u0001') &&
    a.geo_target_queries.join('\u0001') === b.geo_target_queries.join('\u0001') &&
    a.geo_faq.length === b.geo_faq.length &&
    a.geo_faq.every(
      (item, index) =>
        item.question === b.geo_faq[index].question && item.answer === b.geo_faq[index].answer,
    ) &&
    a.geo_citations.length === b.geo_citations.length &&
    a.geo_citations.every(
      (item, index) =>
        item.title === b.geo_citations[index].title &&
        item.url === b.geo_citations[index].url &&
        (item.publisher ?? '') === (b.geo_citations[index].publisher ?? ''),
    )
  );
}

// ──────────────────────────────────────────────────────────────────────────
// 机器翻译（MT）状态
//
// 后端是唯一真相：``mt_status`` 由 ``mt_generated_at`` / ``mt_reviewed_at`` 派生。
// 这里只做「投影 + 三个判定」，让面板与单测共享同一套规则。
// ──────────────────────────────────────────────────────────────────────────

/** 译文机器翻译状态（后端 ``ArticleTranslation.mt_status``） */
export type MachineTranslationStatus = 'pending_review' | 'reviewed' | null;

/** 面板需要的 MT 元信息（逐语言一份） */
export interface MtInfo {
  status: MachineTranslationStatus;
  provider: string | null;
  model: string | null;
  generatedAt: string | null;
  reviewedAt: string | null;
}

export const EMPTY_MT_INFO: MtInfo = {
  status: null,
  provider: null,
  model: null,
  generatedAt: null,
  reviewedAt: null,
};

/** 从服务端译文行投影出 MT 信息；未生成过机器翻译的一律视为空 */
export function mtInfoFrom(translation: ArticleTranslation | null | undefined): MtInfo {
  if (!translation || !translation.mt_generated_at) return EMPTY_MT_INFO;
  return {
    status: translation.mt_status,
    provider: translation.mt_provider,
    model: translation.mt_model,
    generatedAt: translation.mt_generated_at,
    reviewedAt: translation.mt_reviewed_at,
  };
}

/** 机器翻译能力本身不可用（凭证失效 / 未配置模型）：重试不会变好，要挡住按钮 */
export function isMtUnavailableCode(code: string | null): boolean {
  return code === 'MT_CREDENTIAL_INVALID' || code === 'MT_UNAVAILABLE';
}

/** 目标语言已有人工撰写的译文内容：机翻会直接覆盖它，必须显式确认 */
export function mtReplacesHumanDraft(info: MtInfo, hasSavedContent: boolean): boolean {
  return hasSavedContent && info.status === null;
}

/** 两份 MT 元数据是否等价（同步时用来避免无意义 setState） */
export function isMtInfoEqual(left: MtInfo, right: MtInfo): boolean {
  return (
    left.status === right.status &&
    left.provider === right.provider &&
    left.model === right.model &&
    left.generatedAt === right.generatedAt &&
    left.reviewedAt === right.reviewedAt
  );
}

/** 机器稿尚未人工校订 */
export function isMtPending(info: MtInfo): boolean {
  return info.status === 'pending_review';
}

/** 机器稿已人工校订（重新机翻会覆盖校订结果，需要二次确认） */
export function isMtReviewed(info: MtInfo): boolean {
  return info.status === 'reviewed';
}

/** 发布闸门：待审的机器稿不能发布（与后端 409 TRANSLATION_NEEDS_REVIEW 对齐） */
export function mtBlocksPublish(info: MtInfo): boolean {
  return isMtPending(info);
}

/** 重新机翻是否需要二次确认（已校订 → 会丢人工校订） */
export function mtNeedsOverwriteConfirm(info: MtInfo): boolean {
  return isMtReviewed(info);
}

/** 机器翻译生成时间的短展示（yyyy-MM-dd HH:mm，本地时区）；无法解析时返回原串 */
export function formatMtTime(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}
