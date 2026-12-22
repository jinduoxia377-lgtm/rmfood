import { describe, expect, it } from 'vitest';
import {
  extractOutline,
  getMarkdownStats,
  indentLines,
  insertBlock,
  offsetOfLine,
  prefixLines,
  wrapSelection,
} from '../markdownTools';

describe('getMarkdownStats', () => {
  it('空串返回全 0', () => {
    expect(getMarkdownStats('')).toEqual({ chars: 0, words: 0, minutes: 0 });
  });

  it('中文按字计词，阅读时长至少 1 分钟', () => {
    const stats = getMarkdownStats('莱茵新闻发布了新功能');
    expect(stats.words).toBe(10);
    expect(stats.minutes).toBe(1);
  });

  it('拉丁文按空白切词', () => {
    const stats = getMarkdownStats('hello world from rhein');
    expect(stats.words).toBe(4);
    expect(stats.chars).toBe('helloworldfromrhein'.length);
  });

  it('中英混排分别计数', () => {
    const stats = getMarkdownStats('莱茵 news 平台');
    // 中文 4 字 + 拉丁 1 词（news）
    expect(stats.words).toBe(5);
  });

  it('长中文文本按 300 字/分钟估算', () => {
    const stats = getMarkdownStats('字'.repeat(600));
    expect(stats.minutes).toBe(2);
  });
});

describe('extractOutline', () => {
  it('提取 h2/h3，忽略 h1 与 h4', () => {
    const outline = extractOutline('# 一级\n## 二级\n### 三级\n#### 四级');
    expect(outline.map((item) => item.text)).toEqual(['二级', '三级']);
    expect(outline.map((item) => item.level)).toEqual([2, 3]);
  });

  it('跳过围栏代码块里的 #', () => {
    const outline = extractOutline('## 真标题\n\n```\n## 代码里的标题\n```\n\n### 另一个');
    expect(outline.map((item) => item.text)).toEqual(['真标题', '另一个']);
  });

  it('记录行号用于光标定位', () => {
    const outline = extractOutline('前言\n\n## 标题\n');
    expect(outline[0].line).toBe(2);
  });

  it('空内容返回空数组', () => {
    expect(extractOutline('')).toEqual([]);
    expect(extractOutline('只有正文，没有标题')).toEqual([]);
  });

  it('去掉标题里的强调标记', () => {
    expect(extractOutline('## **加粗**标题').map((item) => item.text)).toEqual(['加粗标题']);
  });
});

describe('wrapSelection', () => {
  it('包裹选中文本', () => {
    const result = wrapSelection('hello world', { start: 6, end: 11 }, '**', '**');
    expect(result.value).toBe('hello **world**');
    expect(result.selection).toEqual({ start: 8, end: 13 });
  });

  it('空选区插入占位符并选中它', () => {
    const result = wrapSelection('ab', { start: 1, end: 1 }, '*', '*', '斜体');
    expect(result.value).toBe('a*斜体*b');
    expect(result.selection).toEqual({ start: 2, end: 4 });
  });

  it('越界选区被夹到文本范围内', () => {
    const result = wrapSelection('ab', { start: -5, end: 99 }, '[', '](x)');
    expect(result.value).toBe('[ab](x)');
  });
});

describe('prefixLines', () => {
  it('对选区内每一行加前缀', () => {
    const result = prefixLines('a\nb\nc', { start: 0, end: 3 }, '- ');
    expect(result.value).toBe('- a\n- b\nc');
  });

  it('空行插入占位内容', () => {
    const result = prefixLines('', { start: 0, end: 0 }, '## ', '小标题');
    expect(result.value).toBe('## 小标题');
    expect(result.selection).toEqual({ start: 3, end: 6 });
  });

  it('不修改选区之外的行', () => {
    const result = prefixLines('keep\nchange', { start: 5, end: 11 }, '> ');
    expect(result.value).toBe('keep\n> change');
  });
});

describe('insertBlock', () => {
  it('在光标处插入并补空行', () => {
    const result = insertBlock('abc', { start: 3, end: 3 }, '---');
    expect(result.value).toBe('abc\n---');
    expect(result.selection.start).toBe(7);
  });

  it('已有空行时不重复补', () => {
    const result = insertBlock('a\n\n', { start: 3, end: 3 }, '---');
    expect(result.value).toBe('a\n\n---');
  });
});

describe('indentLines', () => {
  it('缩进增加两个空格', () => {
    expect(indentLines('a\nb', { start: 0, end: 3 }).value).toBe('  a\n  b');
  });

  it('反缩进最多移除两个空格', () => {
    expect(indentLines('    a', { start: 0, end: 5 }, true).value).toBe('  a');
    expect(indentLines(' a', { start: 0, end: 2 }, true).value).toBe('a');
  });
});

describe('offsetOfLine', () => {
  it('把行号换算为字符偏移', () => {
    expect(offsetOfLine('ab\ncd\nef', 0)).toBe(0);
    expect(offsetOfLine('ab\ncd\nef', 1)).toBe(3);
    expect(offsetOfLine('ab\ncd\nef', 2)).toBe(6);
  });

  it('越界行号夹到文本边界', () => {
    expect(offsetOfLine('ab', 99)).toBe(2);
    expect(offsetOfLine('ab', -1)).toBe(0);
  });
});
