/**
 * newsGeo.ts — GEO（生成式引擎优化）表单模型与纯函数
 *
 * 职责边界：只做「管理端 snake_case ⇄ 表单」的转换、就绪度评分与从正文提取草稿；
 * 不发请求、不碰 React。UI 在 `NewsGeoPanel.tsx`。
 *
 * 评分与提取规则都是**确定性**的（无网络、无 AI 调用），因此可以单测覆盖，
 * 也保证同一份内容在编辑器和译文抽屉里得到同样的分数。
 */
import type { NewsGeoCitation, NewsGeoFaq } from '@/api/newsAdmin';

export type { NewsGeoCitation, NewsGeoFaq };

/** 表单态：所有字段都有确定的空值（字符串用 ''，数组用 []），UI 不必到处判 null */
export interface NewsGeoForm {
  seo_keywords: string[];
  geo_answer: string;
  geo_takeaways: string[];
  geo_faq: NewsGeoFaq[];
  geo_citations: NewsGeoCitation[];
  geo_entities: string[];
  geo_target_queries: string[];
}

/** 后端可能返回 null / 缺字段（老文章、部分更新），统一在这里归一化 */
export type NewsGeoSource = Partial<{
  seo_keywords: string[] | null;
  geo_answer: string | null;
  geo_takeaways: string[] | null;
  geo_faq: NewsGeoFaq[] | null;
  geo_citations: NewsGeoCitation[] | null;
  geo_entities: string[] | null;
  geo_target_queries: string[] | null;
}> | null | undefined;

/** 各数组字段的硬上限（与后端 Pydantic 约束一致） */
export const GEO_LIMITS = {
  takeaways: 8,
  faq: 10,
  citations: 20,
  entities: 20,
  targetQueries: 10,
} as const;

export function emptyGeoForm(): NewsGeoForm {
  return {
    seo_keywords: [],
    geo_answer: '',
    geo_takeaways: [],
    geo_faq: [],
    geo_citations: [],
    geo_entities: [],
    geo_target_queries: [],
  };
}

function strings(value: string[] | null | undefined): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

function trimAll(value: string[] | null | undefined): string[] {
  return strings(value)
    .map((item) => item.trim())
    .filter(Boolean);
}

function faqs(value: NewsGeoFaq[] | null | undefined): NewsGeoFaq[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is NewsGeoFaq => Boolean(item) && typeof item === 'object')
    .map((item) => ({
      question: String(item.question ?? ''),
      answer: String(item.answer ?? ''),
    }));
}

function citations(value: NewsGeoCitation[] | null | undefined): NewsGeoCitation[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is NewsGeoCitation => Boolean(item) && typeof item === 'object')
    .map((item) => ({
      title: String(item.title ?? ''),
      url: String(item.url ?? ''),
      publisher: item.publisher ? String(item.publisher) : null,
    }));
}

/** 管理端详情 / 译文 → 表单（缺省归零） */
export function geoFromPartial(source: NewsGeoSource): NewsGeoForm {
  if (!source) return emptyGeoForm();
  return {
    seo_keywords: strings(source.seo_keywords),
    geo_answer: source.geo_answer ?? '',
    geo_takeaways: strings(source.geo_takeaways),
    geo_faq: faqs(source.geo_faq),
    geo_citations: citations(source.geo_citations),
    geo_entities: strings(source.geo_entities),
    geo_target_queries: strings(source.geo_target_queries),
  };
}

/** 表单 → 提交 payload：空串转 null、数组去空白与空项、FAQ 只保留问答齐全的条目 */
export function geoToPayload(form: NewsGeoForm): {
  seo_keywords: string[];
  geo_answer: string | null;
  geo_takeaways: string[];
  geo_faq: NewsGeoFaq[];
  geo_citations: NewsGeoCitation[];
  geo_entities: string[];
  geo_target_queries: string[];
} {
  return {
    seo_keywords: trimAll(form.seo_keywords),
    geo_answer: form.geo_answer.trim() ? form.geo_answer.trim() : null,
    geo_takeaways: trimAll(form.geo_takeaways),
    geo_faq: faqs(form.geo_faq)
      .map((item) => ({ question: item.question.trim(), answer: item.answer.trim() }))
      .filter((item) => item.question && item.answer),
    geo_citations: citations(form.geo_citations)
      .map((item) => ({
        title: item.title.trim(),
        url: item.url.trim(),
        publisher: item.publisher && item.publisher.trim() ? item.publisher.trim() : null,
      }))
      .filter((item) => item.title && /^https?:\/\//i.test(item.url)),
    geo_entities: trimAll(form.geo_entities),
    geo_target_queries: trimAll(form.geo_target_queries),
  };
}

export type GeoCheckKey =
  | 'answer'
  | 'takeaways'
  | 'faq'
  | 'citations'
  | 'entities'
  | 'keywords';

export interface GeoScoreCheck {
  key: GeoCheckKey;
  ok: boolean;
  weight: number;
  /** 本次实际得分（用于展示“部分得分”，如 1 条要点得 10 分） */
  earned: number;
}

export interface GeoScoreResult {
  score: number;
  level: 'weak' | 'good' | 'excellent';
  checks: GeoScoreCheck[];
}

/** 权重合计 100；`ok` 表示达到满分阈值（清单里打勾的含义） */
const GEO_WEIGHTS: Array<{ key: GeoCheckKey; weight: number; fullAt: number }> = [
  { key: 'answer', weight: 30, fullAt: 1 },
  { key: 'takeaways', weight: 25, fullAt: 3 },
  { key: 'faq', weight: 15, fullAt: 2 },
  { key: 'citations', weight: 15, fullAt: 1 },
  { key: 'entities', weight: 10, fullAt: 3 },
  { key: 'keywords', weight: 5, fullAt: 3 },
];

function countOf(form: NewsGeoForm, key: GeoCheckKey): number {
  switch (key) {
    case 'answer':
      return form.geo_answer.trim() ? 1 : 0;
    case 'takeaways':
      return trimAll(form.geo_takeaways).length;
    case 'faq':
      return faqs(form.geo_faq).filter(
        (item) => item.question.trim() && item.answer.trim(),
      ).length;
    case 'citations':
      return citations(form.geo_citations).filter((item) => /^https?:\/\//i.test(item.url.trim()))
        .length;
    case 'entities':
      return trimAll(form.geo_entities).length;
    case 'keywords':
      return trimAll(form.seo_keywords).length;
    default:
      return 0;
  }
}

/**
 * GEO 就绪度评分（0–100）。
 * 分档：≥80 优秀、≥50 良好、否则待补充。部分完成按比例给分，
 * 但「清单打勾」只看是否达到满分阈值——避免 1 条要点也被标成完成。
 */
export function geoScore(form: NewsGeoForm): GeoScoreResult {
  let score = 0;
  const checks: GeoScoreCheck[] = GEO_WEIGHTS.map(({ key, weight, fullAt }) => {
    const count = countOf(form, key);
    const ok = count >= fullAt;
    // 单条即满分：满分给 weight；多条才满分：1..fullAt-1 条给一半
    const earned = ok ? weight : count > 0 && fullAt > 1 ? Math.round(weight / 2) : 0;
    score += earned;
    return { key, ok, weight, earned };
  });
  const level = score >= 80 ? 'excellent' : score >= 50 ? 'good' : 'weak';
  return { score, level, checks };
}

/* ── 从正文提取草稿 ────────────────────────────────────────── */

/** 去掉围栏代码块（``` 或 ~~~），避免把示例代码当成正文 */
function stripFencedCode(markdown: string): string {
  return markdown.replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[^\n]*$/gm, '');
}

/** 去 Markdown 行内标记，得到纯文本（用于摘要/要点） */
export function stripInlineMarkdown(text: string): string {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`{1,3}([^`]*)`{1,3}/g, '$1')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}[-*+]\s+/gm, '')
    .replace(/^\s{0,3}\d+[.)]\s+/gm, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncate(text: string, max: number): string {
  const value = text.trim();
  if (value.length <= max) return value;
  return `${value.slice(0, max).trimEnd()}…`;
}

/**
 * 从标题/摘要/正文提取 GEO 草稿。
 * 只返回确实提取出内容的字段，由 `mergeGeoDraft` 非破坏性并入现有表单。
 */
export function extractGeoDraft(source: {
  title?: string;
  summary?: string;
  content_markdown?: string;
}): Partial<NewsGeoForm> {
  const body = stripFencedCode(source.content_markdown ?? '');
  const draft: Partial<NewsGeoForm> = {};

  // 1) AI 摘要：优先编辑已写的摘要，否则取正文第一段
  const summary = stripInlineMarkdown(source.summary ?? '');
  let answer = '';
  if (summary) {
    answer = truncate(summary, 160);
  } else {
    const paragraph = body
      .split(/\n{2,}/)
      .map((block) => block.trim())
      .find((block) => block && !/^#{1,6}\s/.test(block) && !/^([-*+]|\d+[.)])\s/.test(block));
    if (paragraph) answer = truncate(stripInlineMarkdown(paragraph), 160);
  }
  if (answer) draft.geo_answer = answer;

  // 2) 关键要点：优先正文列表，其次各级标题
  const listItems = Array.from(body.matchAll(/^\s{0,3}(?:[-*+]|\d+[.)])\s+(.+)$/gm))
    .map((match) => truncate(stripInlineMarkdown(match[1]), 120))
    .filter(Boolean);
  const headings = Array.from(body.matchAll(/^ {0,3}#{2,6}\s+(.+)$/gm))
    .map((match) => truncate(stripInlineMarkdown(match[1]), 120))
    .filter(Boolean);
  const takeaways = (listItems.length > 0 ? listItems : headings).slice(0, 5);
  if (takeaways.length > 0) draft.geo_takeaways = takeaways;

  // 3) 实体：加粗词、反引号词、标题中的词；去重后取前 8 个
  const candidates: string[] = [];
  for (const match of body.matchAll(/\*\*([^*\n]{1,40})\*\*/g)) candidates.push(match[1]);
  for (const match of body.matchAll(/`([^`\n]{1,40})`/g)) candidates.push(match[1]);
  for (const heading of headings) {
    for (const part of heading.split(/[，,、：:；;（）()\s/]+/)) {
      if (part.length >= 2 && part.length <= 20) candidates.push(part);
    }
  }
  const entities: string[] = [];
  const seen = new Set<string>();
  for (const raw of candidates) {
    const value = stripInlineMarkdown(raw);
    if (!value || value.length > 40) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    entities.push(value);
    if (entities.length >= 8) break;
  }
  if (entities.length > 0) {
    draft.geo_entities = entities;
    draft.seo_keywords = entities.slice(0, 5);
  }

  return draft;
}

/**
 * 把草稿非破坏性并入现有表单：已有非空值一律保留，只填补空位。
 * 数组字段按“空才填”，不合并、不追加，避免用户编辑到一半被追加内容打乱。
 */
export function mergeGeoDraft(current: NewsGeoForm, draft: Partial<NewsGeoForm>): NewsGeoForm {
  const next: NewsGeoForm = {
    ...current,
    seo_keywords: [...current.seo_keywords],
    geo_takeaways: [...current.geo_takeaways],
    geo_faq: current.geo_faq.map((item) => ({ ...item })),
    geo_citations: current.geo_citations.map((item) => ({ ...item })),
    geo_entities: [...current.geo_entities],
    geo_target_queries: [...current.geo_target_queries],
  };
  if (!next.geo_answer.trim() && draft.geo_answer) next.geo_answer = draft.geo_answer;
  const listKeys = [
    'geo_takeaways',
    'geo_faq',
    'geo_citations',
    'geo_entities',
    'geo_target_queries',
    'seo_keywords',
  ] as const;
  for (const key of listKeys) {
    if (next[key].length === 0 && draft[key] && draft[key].length > 0) {
      // 各字段元素类型不同，逐个拷贝避免共享引用
      next[key] = draft[key].map((item) => (typeof item === 'object' ? { ...item } : item)) as never;
    }
  }
  return next;
}

/** 逗号（半角/全角/顿号）分隔的输入 → 去重数组 */
export function splitKeywordInput(value: string): string[] {
  const parts = value
    .split(/[,，、;；\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of parts) {
    const key = part.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(part);
  }
  return result;
}
