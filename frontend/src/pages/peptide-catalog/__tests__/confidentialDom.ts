/**
 * 详情/列表页 DOM 文本的「禁词」扫描（P1 脱敏门禁的前端兜底）
 *
 * 数据层已有 `knowledge/__tests__/peptideCatalogSanitization.test.ts` 扫描 JSON；
 * 这里复用同一份 `CONFIDENTIAL_TERMS` / `ALLOWED_TERMS`，但扫描对象是**渲染后的
 * DOM 文本**——防止页面文案（i18n、拼接、表头覆盖）把禁词重新带上屏。
 *
 * 匹配规则与数据层测试保持一致：纯 ASCII 词条忽略大小写；命中片段必须完整落在
 * 白名单区间内才放行（「碱性蛋白酶」不会被「蛋白酶」放行）。
 */
import { ALLOWED_TERMS, CONFIDENTIAL_TERMS } from '@/knowledge/__tests__/confidentialTerms';

interface CompiledTerm {
  term: string;
  re: RegExp;
}

function compile(term: string): RegExp {
  // 与数据层测试同规则：含中文 / µ 的参数模式区分大小写，纯 ASCII 词条忽略大小写。
  // 用 charCodeAt 判断而非 /[^\x00-\x7F]/，避免 no-control-regex 规则误报。
  const hasNonAscii = [...term].some((char) => char.charCodeAt(0) > 0x7f);
  return new RegExp(term, hasNonAscii ? 'gu' : 'giu');
}

const CONFIDENTIAL: CompiledTerm[] = CONFIDENTIAL_TERMS.map((term) => ({ term, re: compile(term) }));
const ALLOWED: CompiledTerm[] = ALLOWED_TERMS.map((term) => ({ term, re: compile(term) }));

function allowedSpans(text: string): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  for (const { re } of ALLOWED) {
    for (const match of text.matchAll(re)) {
      const start = match.index ?? 0;
      spans.push([start, start + match[0].length]);
    }
  }
  return spans;
}

export interface ConfidentialDomHit {
  term: string;
  matched: string;
}

/** 返回渲染文本里的禁词命中（已按白名单区间过滤） */
export function findConfidentialHits(text: string): ConfidentialDomHit[] {
  const spans = allowedSpans(text);
  const hits: ConfidentialDomHit[] = [];
  for (const { term, re } of CONFIDENTIAL) {
    for (const match of text.matchAll(re)) {
      const start = match.index ?? 0;
      const end = start + match[0].length;
      const masked = spans.some(([spanStart, spanEnd]) => spanStart <= start && end <= spanEnd);
      if (!masked) hits.push({ term, matched: match[0] });
    }
  }
  return hits;
}

/**
 * 取容器内全部可见文本（`textContent` 已包含隐藏 details 的正文，宁严勿宽）。
 *
 * 排除静态法律免责声明 `.catalog-disclaimer`：zh 免责声明里的「不构成……投资意见」
 * 命中商业词条「投资」，但它是全站统一的法务文案，不是工艺/数据泄露，且与条目无关。
 * 工艺与条目数据所在的分组、侧栏、列表卡都在扫描范围内。
 */
export function renderedText(container: HTMLElement): string {
  const clone = container.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('.catalog-disclaimer').forEach((node) => node.remove());
  return clone.textContent ?? '';
}
