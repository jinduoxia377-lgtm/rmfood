/**
 * diffLines 单测（修订历史「与当前稿对比」的算法层）
 *
 * 这是纯函数，是整条 diff UI 里唯一有真实逻辑的地方，必须锁住：
 *  1. 相同文本 → 全部 same，没有增删；
 *  2. 纯新增 / 纯删除的行号正确（行号错位会让编辑对错行）；
 *  3. 中间插入一行时，后续行号整体后移；
 *  4. 超大中段退化为整段替换，但**不丢内容**（增删行数守恒）。
 */
import { describe, it, expect } from 'vitest';
import { diffLines, diffStats } from '@/pages/content/news/diffLines';

describe('diffLines', () => {
  it('完全相同的文本：全部 same，无增删', () => {
    const rows = diffLines('a\nb\nc', 'a\nb\nc');
    expect(rows.map((r) => r.kind)).toEqual(['same', 'same', 'same']);
    expect(diffStats(rows)).toEqual({ added: 0, removed: 0, changed: 0 });
  });

  it('中间插入一行：add 行号为 2，后续 same 行号整体后移', () => {
    const rows = diffLines('a\nc', 'a\nb\nc');
    expect(rows.map((r) => `${r.kind}:${r.text}`)).toEqual(['same:a', 'add:b', 'same:c']);
    expect(rows[1].oldNo).toBeNull();
    expect(rows[1].newNo).toBe(2);
    expect(rows[2].oldNo).toBe(2);
    expect(rows[2].newNo).toBe(3);
  });

  it('删除一行：del 行号指向旧稿，新稿侧为 null', () => {
    const rows = diffLines('a\nb\nc', 'a\nc');
    expect(rows.map((r) => `${r.kind}:${r.text}`)).toEqual(['same:a', 'del:b', 'same:c']);
    expect(rows[1].oldNo).toBe(2);
    expect(rows[1].newNo).toBeNull();
  });

  it('空文档 ↔ 有内容', () => {
    expect(diffLines('', 'x')).toEqual([
      { kind: 'del', text: '', oldNo: 1, newNo: null },
      { kind: 'add', text: 'x', oldNo: null, newNo: 1 },
    ]);
    expect(diffLines('x', '')).toEqual([
      { kind: 'del', text: 'x', oldNo: 1, newNo: null },
      { kind: 'add', text: '', oldNo: null, newNo: 1 },
    ]);
  });

  it('CRLF 与 LF 视为同一份内容（Windows 编辑器常见）', () => {
    const rows = diffLines('a\r\nb\r\nc', 'a\nb\nc');
    expect(rows.every((r) => r.kind === 'same')).toBe(true);
  });

  it('超大中段退化为整段替换，但不丢内容', () => {
    const before = Array.from({ length: 700 }, (_, i) => `old-${i}`).join('\n');
    const after = Array.from({ length: 700 }, (_, i) => `new-${i}`).join('\n');
    const rows = diffLines(before, after);
    const stats = diffStats(rows);
    // 700×700 = 49 万格 > 16 万上限 → 全部按「删除 + 新增」处理
    expect(stats.removed).toBe(700);
    expect(stats.added).toBe(700);
    expect(stats.changed).toBe(1400);
  });

  it('公共前后缀被正确跳过（大文档只改中间一行也很快）', () => {
    const base = Array.from({ length: 500 }, (_, i) => `line-${i}`);
    const before = base.join('\n');
    const mutated = [...base];
    mutated[250] = 'CHANGED';
    const rows = diffLines(before, mutated.join('\n'));
    const stats = diffStats(rows);
    expect(stats.removed).toBe(1);
    expect(stats.added).toBe(1);
    expect(rows.filter((r) => r.kind === 'same')).toHaveLength(499);
  });
});
