/**
 * diffLines — 逐行差异（修订历史「与当前稿对比」用，v1.1）
 *
 * 为什么自己写：02-frontend.md §: 引入 diff 库超预算，而这里只需要**按行的
 * LCS**（不做词级高亮、不做三路合并），几十行代码即可，且不增加依赖面。
 *
 * 复杂度：经典 LCS 的 DP 表是 O(n·m)。先剥掉公共前后缀把中段缩到最小，
 * 再对中段建表；中段仍过大（> 400×400 = 16 万格）时退化为「整段替换」——
 * 结果依然**诚实**（不会漏掉任何增删），只是不细分到行。
 *
 * 输出是**线性**的行列表（不是左右双栏）：后台抽屉只有 720px 宽，
 * 双栏在窄屏上每栏不到 340px，中文正文会被挤成 8 字/行。
 */

export type DiffKind = 'same' | 'add' | 'del';

export interface DiffRow {
  kind: DiffKind;
  text: string;
  /** 旧稿行号（1 起；新增行为 null） */
  oldNo: number | null;
  /** 新稿行号（1 起；删除行为 null） */
  newNo: number | null;
}

/** 中段 DP 表的格子数上限：超过就退化为整段替换 */
const MAX_CELLS = 400 * 400;

function splitLines(value: string): string[] {
  // 统一换行，保留空行（空行也是内容，删掉一段空行在 diff 里应当可见）
  return value.replace(/\r\n?/g, '\n').split('\n');
}

export function diffLines(before: string, after: string): DiffRow[] {
  const oldLines = splitLines(before ?? '');
  const newLines = splitLines(after ?? '');

  // ── 公共前缀 ──
  let start = 0;
  while (start < oldLines.length && start < newLines.length && oldLines[start] === newLines[start]) {
    start += 1;
  }

  // ── 公共后缀 ──
  let oldEnd = oldLines.length;
  let newEnd = newLines.length;
  while (oldEnd > start && newEnd > start && oldLines[oldEnd - 1] === newLines[newEnd - 1]) {
    oldEnd -= 1;
    newEnd -= 1;
  }

  const rows: DiffRow[] = [];
  for (let i = 0; i < start; i += 1) {
    rows.push({ kind: 'same', text: oldLines[i], oldNo: i + 1, newNo: i + 1 });
  }

  const midOld = oldLines.slice(start, oldEnd);
  const midNew = newLines.slice(start, newEnd);

  if (midOld.length > 0 || midNew.length > 0) {
    if (midOld.length * midNew.length > MAX_CELLS) {
      // 退化：整段替换（仍是真实差异，只是不细分到行）
      midOld.forEach((text, i) => {
        rows.push({ kind: 'del', text, oldNo: start + i + 1, newNo: null });
      });
      midNew.forEach((text, i) => {
        rows.push({ kind: 'add', text, oldNo: null, newNo: start + i + 1 });
      });
    } else {
      rows.push(...lcsDiff(midOld, midNew, start));
    }
  }

  for (let i = oldEnd; i < oldLines.length; i += 1) {
    rows.push({
      kind: 'same',
      text: oldLines[i],
      oldNo: i + 1,
      newNo: newEnd + (i - oldEnd) + 1,
    });
  }

  return rows;
}

/** 对中段做 LCS 回溯；`offset` 是剥掉公共前缀后的行号偏移 */
function lcsDiff(oldMid: string[], newMid: string[], offset: number): DiffRow[] {
  const n = oldMid.length;
  const m = newMid.length;

  // table[i][j] = oldMid[i:] 与 newMid[j:] 的 LCS 长度
  const table: Uint16Array[] = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      table[i][j] =
        oldMid[i] === newMid[j]
          ? table[i + 1][j + 1] + 1
          : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }

  const rows: DiffRow[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (oldMid[i] === newMid[j]) {
      rows.push({ kind: 'same', text: oldMid[i], oldNo: offset + i + 1, newNo: offset + j + 1 });
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      rows.push({ kind: 'del', text: oldMid[i], oldNo: offset + i + 1, newNo: null });
      i += 1;
    } else {
      rows.push({ kind: 'add', text: newMid[j], oldNo: null, newNo: offset + j + 1 });
      j += 1;
    }
  }
  while (i < n) {
    rows.push({ kind: 'del', text: oldMid[i], oldNo: offset + i + 1, newNo: null });
    i += 1;
  }
  while (j < m) {
    rows.push({ kind: 'add', text: newMid[j], oldNo: null, newNo: offset + j + 1 });
    j += 1;
  }
  return rows;
}

/** 统计增删行数（UI 显示「+3 / −1」用） */
export function diffStats(rows: DiffRow[]): { added: number; removed: number; changed: number } {
  let added = 0;
  let removed = 0;
  for (const row of rows) {
    if (row.kind === 'add') added += 1;
    else if (row.kind === 'del') removed += 1;
  }
  return { added, removed, changed: added + removed };
}
