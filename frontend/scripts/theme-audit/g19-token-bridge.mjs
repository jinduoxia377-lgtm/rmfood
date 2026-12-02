#!/usr/bin/env node
/**
 * g19-token-bridge.mjs — GATE-19：令牌桥接完整性（静态源码级防回归门禁）
 * ============================================================================
 * 依据：D-66 / D-67 / D-68 / D-69（index.css @theme 桥接决策）
 *      docs/design/RMFOOD-主题系统设计规范.md §10
 *
 * 背景（实测塌陷事故）：
 *   Tailwind v4 **只对 @theme 中已登记的令牌**生成工具类。若源码书写了某工具类、
 *   但对应令牌未在 index.css 的 @theme 桥接（且无同名裸 CSS 类），该类**静默不生成**：
 *     · bg-*  → 背景透明（配 text-white 即白字落空）
 *     · text-*(字号) → 字号回落继承值 → 标题/正文/统计数字层级全乱
 *   静态 grep、tsc、vite build 全都不会报错 —— 只有产物级比对能发现（GATE-12 的思路）。
 *
 * 与 GATE-12 的分工（互补，不重复）：
 *   GATE-12：品牌色阶【数字档】(primary-50..950) —— 需 dist/ 编译产物。
 *   GATE-19：① 品牌色【语义后缀】(-container/-surface/-main/-hover/...) —— 纯静态，不需 dist/
 *            ② 字号工具类 (text-hN / text-body* / text-caption / text-overline / text-tiny)
 *            ③ 非标准数字档笔误 (neutral-750 / primary-940 / accent-350 等)
 *
 * 断言：
 *   GATE-19 [M2] 语义色后缀工具类的令牌已在 @theme 登记
 *   GATE-20 [M2] 字号工具类的令牌已在 @theme 登记
 *   GATE-21 [M2] 无非标准品牌色数字档（笔误档位）
 *
 * 用法（由 theme-gate.mjs 注入 rec 后调用；也可独立运行）：
 *   node scripts/theme-audit/g19-token-bridge.mjs
 *
 * 退出码：0 = 全部通过；1 = 有失败。
 */

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = process.cwd();
const SRC = join(ROOT, 'src');
const INDEX_CSS = join(SRC, 'index.css');
const THEME_CSS = join(SRC, 'styles/tokens/typography.css');

// 语义后缀白名单：只校验这些后缀（其余后缀要么由 GATE-12 管数字档，要么不是颜色工具类）
const COLOR_SUFFIXES = new Set([
  'container', 'surface', 'surface-hover', 'main', 'hover', 'dark', 'light',
  'text', 'contrast-text', 'foreground', 'border', 'bg', 'on-primary', 'on-secondary',
]);
const COLOR_FAMILIES = new Set([
  'primary', 'secondary', 'accent', 'success', 'warning', 'danger', 'error', 'info', 'neutral',
]);
const COLOR_PREFIXES = ['bg', 'text', 'border', 'from', 'to', 'via', 'ring', 'fill', 'stroke', 'divide', 'outline', 'shadow', 'decoration', 'accent'];
const COLOR_STEPS = new Set(['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950']);

// 字号族：Tailwind v4 由 @theme 的 --text-<name> 生成 text-<name>
const FONT_STEMS = ['body-lg', 'body-sm', 'body', 'caption', 'overline', 'tiny', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'];

let rec = () => {};
export function setGateRec(fn) { rec = fn; }

// ── 复用 theme-gate 的注释剥离口径，避免把注释里的示例类名当真实使用 ──
function stripComments(css) {
  let out = '';
  let i = 0;
  while (i < css.length) {
    if (css[i] === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      const stop = end === -1 ? css.length : end + 2;
      out += css.slice(i, stop).replace(/[^\n]/g, ' ');
      i = stop;
      continue;
    }
    out += css[i];
    i++;
  }
  return out;
}

/** walkFiles：与 theme-gate.mjs 口径一致（跳过 node_modules/__tests__/dist/coverage） */
function walkFiles(dir, exts, out = []) {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (/node_modules|__tests__|dist|coverage/.test(e.name)) continue;
      walkFiles(p, exts, out);
    } else if (exts.some(x => e.name.endsWith(x))) out.push(p);
  }
  return out;
}

/** 从 index.css @theme 提取已登记的 --color-<name> 令牌；并收集全 styles 下 .bg-/.text-<name> 裸类 */
function registeredColors() {
  const set = new Set();
  if (existsSync(INDEX_CSS)) {
    const css = readFileSync(INDEX_CSS, 'utf8');
    for (const m of css.matchAll(/--color-([a-z0-9-]+)\s*:/g)) set.add(m[1]);
  }
  // 裸类逃生舱：semantic-utils.css 等手工定义的 .bg-<name> / .text-<name> 同样使工具类可用
  for (const f of walkFiles(join(SRC, 'styles'), ['.css'])) {
    const css = readFileSync(f, 'utf8');
    for (const m of css.matchAll(/\.(?:bg|text|border|ring)-(primary|secondary|accent|success|warning|danger|error|info|neutral)-([a-z][a-z0-9-]*)\s*[,{]/g)) {
      set.add(`${m[1]}-${m[2]}`);
    }
  }
  return set;
}

/** Tailwind v4 内建字号档（无需 @theme 登记，天然可用） */
const TAILWIND_BUILTIN_FONT = new Set([
  'xs', 'sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl', '6xl', '7xl', '8xl', '9xl',
]);

/** 已登记字号 = index.css @theme 的 --text-<name> ∪ 全 styles 下 .text-<name> 裸类 ∪ Tailwind 内建档 */
function registeredFontSizes() {
  const set = new Set(TAILWIND_BUILTIN_FONT);
  if (existsSync(INDEX_CSS)) {
    const css = readFileSync(INDEX_CSS, 'utf8');
    for (const m of css.matchAll(/--text-([a-z0-9-]+)\s*:/g)) set.add(m[1]);
  }
  for (const f of walkFiles(join(SRC, 'styles'), ['.css'])) {
    const css = readFileSync(f, 'utf8');
    for (const m of css.matchAll(/\.text-([a-z0-9-]+)\s*[,{]/g)) set.add(m[1]);
  }
  // index.css 中语义化 utility 类（如 .text-text-primary 等）也计入
  if (existsSync(INDEX_CSS)) {
    const css = readFileSync(INDEX_CSS, 'utf8');
    for (const m of css.matchAll(/\.text-([a-z0-9-]+)\s*[,{]/g)) set.add(m[1]);
  }
  return set;
}

/** 收集源码中对语义色后缀工具类的使用：返回 Map<类名, 文件:行[]> */
function collectColorSuffixUsage() {
  const re = new RegExp(
    `(?:[a-z][a-z0-9]*:)*\\b(${COLOR_PREFIXES.join('|')})-(${[...COLOR_FAMILIES].join('|')})-([a-z][a-z0-9-]*)\\b`,
    'g',
  );
  const used = new Map();
  for (const f of walkFiles(SRC, ['.ts', '.tsx'])) {
    const t = stripComments(readFileSync(f, 'utf8'));
    const rel = relative(ROOT, f);
    for (const line of t.split('\n')) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(line)) !== null) {
        const [, prefix, family, rawSuffix] = m;
        // 剥掉尾部 opacity 修饰符（如 primary-600/40 → suffix 不含数字，天然剥离）
        const suffix = rawSuffix.replace(/\/.*$/, '');
        if (!COLOR_SUFFIXES.has(suffix)) continue;          // 数字档 → GATE-12；未知后缀 → 不误报
        if (suffix.startsWith('on-')) continue;             // on-primary 等由令牌层保证，此处不校验
        const name = `${prefix}-${family}-${suffix}`;
        const where = `${rel}`;
        if (!used.has(name)) used.set(name, new Set());
        used.get(name).add(where);
      }
    }
  }
  return used;
}

/**
 * 收集源码中【项目字号族】工具类使用。
 * ⚠️ Tailwind 里 `text-*` 既是字号命名空间也是颜色命名空间（text-accent-main /
 * text-muted-foreground 是颜色，归 GATE-19），故此处只认【项目规范字号词干】，
 * 避免「把颜色类误判为字号」的误报。词干 = base.css 定义的 --text-* 集合。
 */
function collectFontSizeUsage() {
  const STEMS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'body-lg', 'body-sm', 'body', 'caption', 'overline', 'tiny'];
  const re = new RegExp(`\\btext-(${STEMS.join('|')})\\b(?!-)`, 'g');
  const used = new Map();
  for (const f of walkFiles(SRC, ['.ts', '.tsx'])) {
    const t = stripComments(readFileSync(f, 'utf8'));
    const rel = relative(ROOT, f);
    for (const line of t.split('\n')) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(line)) !== null) {
        const stem = m[1];
        const where = `${rel}`;
        if (!used.has(stem)) used.set(stem, new Set());
        used.get(stem).add(where);
      }
    }
  }
  return used;
}

/** 收集非标准数字档笔误（不在 50..950 白名单内的数字档） */
function collectOddStepUsage() {
  const re = new RegExp(
    `\\b(?:${COLOR_PREFIXES.join('|')})-(?:${[...COLOR_FAMILIES].join('|')})-(\\d{2,4})\\b`,
    'g',
  );
  const used = new Map();
  for (const f of walkFiles(SRC, ['.ts', '.tsx'])) {
    const t = stripComments(readFileSync(f, 'utf8'));
    const rel = relative(ROOT, f);
    for (const line of t.split('\n')) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(line)) !== null) {
        const step = m[1];
        if (COLOR_STEPS.has(step)) continue;
        const name = m[0];
        if (!used.has(name)) used.set(name, new Set());
        used.get(name).add(`${rel}`);
      }
    }
  }
  return used;
}

// ── GATE-19：语义色后缀令牌桥接 ──
export function g19() {
  const registered = registeredColors();
  const used = collectColorSuffixUsage();
  const missing = [];
  for (const [name, wheres] of used) {
    // 工具类 bg-<family>-<suffix> 需要令牌 --color-<family>-<suffix>
    const tokenName = name.replace(/^(bg|text|border|from|to|via|ring|fill|stroke|divide|outline|shadow|decoration|accent)-/, '');
    if (registered.has(tokenName)) continue;
    // 裸类（semantic-utils.css 手工逃生舱）不在本门禁判定范围；此处以 @theme 登记为准
    missing.push({ name, tokenName, wheres: [...wheres] });
  }
  if (missing.length === 0) {
    rec('GATE-19', 'M2', '语义色后缀工具类的令牌已在 @theme 登记', 'pass',
      `源码使用的 ${used.size} 个语义色后缀类全部已桥接`);
    return;
  }
  const detail = missing.slice(0, 12).map(x =>
    `  · ${x.name}（需 --color-${x.tokenName}）← ${x.wheres.slice(0, 3).join(', ')}${x.wheres.length > 3 ? ` …（共 ${x.wheres.length} 文件）` : ''}`
  ).join('\n');
  rec('GATE-19', 'M2', '语义色后缀工具类的令牌已在 @theme 登记', 'fail',
    `源码使用了 ${missing.length}/${used.size} 个语义色后缀类，其令牌未在 index.css @theme 登记：\n${detail}\n` +
    (missing.length > 12 ? `  …（共 ${missing.length}）\n` : '') +
    '\n后果：这些类静默不生成 → bg-* 背景透明、text-* 回落继承色。\n' +
    '修复：在 index.css 的 @theme 中补 `--color-<族>-<后缀>: var(--color-<族>-<后缀>);`（D-66/D-68 手法）。\n' +
    '参照事故：bg-secondary-surface / text-info-foreground 曾整族静默失效。');
}

// ── GATE-20：字号令牌桥接 ──
export function g20() {
  const registered = registeredFontSizes();
  const used = collectFontSizeUsage();
  const missing = [];
  for (const [stem, wheres] of used) {
    if (registered.has(stem)) continue;
    missing.push({ stem, wheres: [...wheres] });
  }
  if (missing.length === 0) {
    rec('GATE-20', 'M2', '字号工具类的令牌已在 @theme 登记', 'pass',
      `源码使用的字号类全部已桥接（@theme 字号族 + typography.css 裸类，共 ${registered.size} 个可用）`);
    return;
  }
  const detail = missing.slice(0, 12).map(x =>
    `  · text-${x.stem} ← ${x.wheres.slice(0, 3).join(', ')}`
  ).join('\n');
  rec('GATE-20', 'M2', '字号工具类的令牌已在 @theme 登记', 'fail',
    `源码使用了 ${missing.length} 个未登记的字号类：\n${detail}\n` +
    (missing.length > 12 ? `  …（共 ${missing.length}）\n` : '') +
    '\n后果：这些类静默不生成 → 字号回落继承值，标题/正文/统计数字层级塌陷。\n' +
    '修复：在 index.css @theme 补 `--text-<name>: var(--text-<name>);`（D-67 手法，数字标题用 text-hN）。\n' +
    '参照事故：text-title-sm / text-display-sm / text-h4 曾整族静默失效导致排版混乱。');
}

// ── GATE-21：非标准数字档笔误 ──
export function g21() {
  const used = collectOddStepUsage();
  if (used.size === 0) {
    rec('GATE-21', 'M2', '无非标准品牌色数字档（笔误档位）', 'pass',
      `品牌色数字档全部落在 50..950 标准档内`);
    return;
  }
  const detail = [...used.entries()].slice(0, 12).map(([name, wheres]) =>
    `  · ${name} ← ${[...wheres].slice(0, 3).join(', ')}`
  ).join('\n');
  rec('GATE-21', 'M2', '无非标准品牌色数字档（笔误档位）', 'fail',
    `发现 ${used.size} 个非标准数字档（不在 50..950 白名单，Tailwind 不生成）：\n${detail}\n` +
    (used.size > 12 ? `  …（共 ${used.size}）\n` : '') +
    '\n成因：多为手误多打/少打一位数字（如 neutral-8000 → neutral-800、primary-940 → primary-950）。\n' +
    '修复：改为最近的合法档位 50/100/200/300/400/500/600/700/800/900/950。');
}

/** 独立运行入口（theme-gate 会注入 rec；此处给默认 rec 便于单跑） */
export function run() {
  g19(); g20(); g21();
}

if (process.argv[1] && process.argv[1].endsWith('g19-token-bridge.mjs')) {
  rec = (id, ms, title, status, detail) => {
    const icon = { pass: '✅', fail: '❌', warn: '⚠️ ', skip: '⏭️ ' }[status] || '?';
    console.log(`${icon} ${id} ${title}`);
    if (detail) String(detail).split('\n').forEach(l => console.log(`      ${l}`));
    if (status === 'fail') process.exitCode = 1;
  };
  console.log('── GATE-19/20/21 令牌桥接完整性（独立运行）──');
  run();
  if (process.exitCode !== 1) console.log('\n全部通过。');
}
