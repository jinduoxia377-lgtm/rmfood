/**
 * markdownTools.ts — 新闻正文 Markdown 编辑器的纯函数工具
 *
 * 全部是纯函数：给定 (文本, 选区) 返回新文本与新选区，组件只负责把结果写回 textarea。
 * 这样插入/包裹逻辑可以脱离 DOM 单测，避免 jsdom 选区 API 的坑。
 */

/** 选区（start === end 表示光标位置） */
export interface Selection {
  start: number;
  end: number;
}

export interface EditResult {
  value: string;
  selection: Selection;
}

/** 用选区包裹：有选中文本时包住它，空选区插入占位符并选中占位符 */
export function wrapSelection(
  value: string,
  selection: Selection,
  before: string,
  after: string,
  placeholder = '',
): EditResult {
  const start = Math.min(Math.max(selection.start, 0), value.length);
  const end = Math.min(Math.max(selection.end, start), value.length);
  const selected = value.slice(start, end);
  const inner = selected || placeholder;
  const next = `${value.slice(0, start)}${before}${inner}${after}${value.slice(end)}`;
  const innerStart = start + before.length;
  return {
    value: next,
    selection: { start: innerStart, end: innerStart + inner.length },
  };
}

/** 行首插入前缀（如 `> `、`- `、`## `）：对选区内每一行生效 */
export function prefixLines(
  value: string,
  selection: Selection,
  prefix: string,
  placeholder = '',
): EditResult {
  const start = Math.min(Math.max(selection.start, 0), value.length);
  const end = Math.min(Math.max(selection.end, start), value.length);
  const lineStart = value.lastIndexOf('\n', start - 1) + 1;
  let lineEnd = value.indexOf('\n', end);
  if (lineEnd === -1) lineEnd = value.length;

  const block = value.slice(lineStart, lineEnd);
  const lines = block.split('\n');
  const filled = lines.map((line) => (line.trim() ? `${prefix}${line}` : line));
  if (!block.trim() && placeholder) {
    // 空行：直接插入一条占位内容
    const inserted = `${prefix}${placeholder}`;
    const next = `${value.slice(0, lineStart)}${inserted}${value.slice(lineEnd)}`;
    return {
      value: next,
      selection: { start: lineStart + prefix.length, end: lineStart + inserted.length },
    };
  }
  const replaced = filled.join('\n');
  const next = `${value.slice(0, lineStart)}${replaced}${value.slice(lineEnd)}`;
  return {
    value: next,
    selection: { start: lineStart, end: lineStart + replaced.length },
  };
}

/** 在光标处插入文本块（自动补前后空行，避免与上下文粘在一起） */
export function insertBlock(
  value: string,
  selection: Selection,
  block: string,
): EditResult {
  const start = Math.min(Math.max(selection.start, 0), value.length);
  const end = Math.min(Math.max(selection.end, start), value.length);
  const needsLeading = start > 0 && !value.slice(0, start).endsWith('\n\n');
  const needsTrailing = end < value.length && !value.slice(end).startsWith('\n');
  const payload = `${needsLeading ? '\n' : ''}${block}${needsTrailing ? '\n' : ''}`;
  const next = `${value.slice(0, start)}${payload}${value.slice(end)}`;
  const caret = start + payload.length;
  return { value: next, selection: { start: caret, end: caret } };
}

/** 行首前缀：Tab 缩进 / Shift+Tab 反缩进（两个空格一档） */
export function indentLines(value: string, selection: Selection, outdent = false): EditResult {
  const start = Math.min(Math.max(selection.start, 0), value.length);
  const end = Math.min(Math.max(selection.end, start), value.length);
  const lineStart = value.lastIndexOf('\n', start - 1) + 1;
  let lineEnd = value.indexOf('\n', end);
  if (lineEnd === -1) lineEnd = value.length;
  const block = value.slice(lineStart, lineEnd);
  const replaced = block
    .split('\n')
    .map((line) => (outdent ? line.replace(/^ {1,2}/, '') : `  ${line}`))
    .join('\n');
  const next = `${value.slice(0, lineStart)}${replaced}${value.slice(lineEnd)}`;
  return {
    value: next,
    selection: { start: lineStart, end: lineStart + replaced.length },
  };
}

export interface MarkdownStats {
  /** 字符数（含空格，不含换行） */
  chars: number;
  /** 词数：CJK 逐字计，拉丁按空白切词 */
  words: number;
  /** 预计阅读分钟（中文 300 字/分钟、西文 200 词/分钟） */
  minutes: number;
}

const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g;

/** 统计字符/词数/阅读时长；空文本返回全 0（阅读时间不四舍五入到 0，最小 1 分钟） */
export function getMarkdownStats(value: string): MarkdownStats {
  if (!value) return { chars: 0, words: 0, minutes: 0 };
  const cjkMatches = value.match(CJK) ?? [];
  const cjkCount = cjkMatches.length;
  const latin = value.replace(CJK, ' ');
  const latinWords = latin.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
  const words = cjkCount + latinWords;
  const chars = value.replace(/\s/g, '').length;
  const minutes = Math.max(1, Math.round(cjkCount / 300 + latinWords / 200));
  return { chars, words, minutes };
}

export interface OutlineItem {
  level: 2 | 3;
  text: string;
  /** 在原文中的行号（0 基），点击目录时用于定位光标 */
  line: number;
}

/** 提取 h2/h3 大纲；跳过围栏代码块内的 `#` 与空标题 */
export function extractOutline(value: string): OutlineItem[] {
  if (!value) return [];
  const items: OutlineItem[] = [];
  let inFence = false;
  let fenceMarker = '';
  const lines = value.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const fence = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fence) {
      if (!inFence) {
        inFence = true;
        fenceMarker = fence[1][0];
      } else if (fence[1][0] === fenceMarker) {
        inFence = false;
        fenceMarker = '';
      }
      continue;
    }
    if (inFence) continue;
    const heading = line.match(/^\s{0,3}(#{2,3})\s+(.+?)\s*#*\s*$/);
    if (!heading) continue;
    const text = heading[2].replace(/[*_`]/g, '').trim();
    if (!text) continue;
    items.push({ level: heading[1].length as 2 | 3, text, line: index });
  }
  return items;
}

/** 把 `line` 行号换算成字符偏移（用于点击目录后定位光标） */
export function offsetOfLine(value: string, line: number): number {
  if (line <= 0) return 0;
  const lines = value.split('\n');
  if (line >= lines.length) return value.length;
  let offset = 0;
  for (let index = 0; index < line; index += 1) offset += lines[index].length + 1;
  return offset;
}
