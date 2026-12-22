#!/usr/bin/env node
/**
 * i18n-hardcode-guard.mjs — 源码中文硬编码扫描
 *
 * 为什么需要它：
 *   `i18n-key-guard.mjs` 只比对三语资源文件的 key 一致性 —— 它看不见
 *   「组件里直接写中文字面量、绕过 t()」这类问题。页脚版权行
 *   `© {new Date().getFullYear()} {RHINE_BRAND_CONFIG.fullName}` 就是这么活下来的：
 *   key 护栏永远绿，因为压根没有用到 key。
 *
 * 扫描对象：src/**\/*.tsx、src/**\/*.ts（排除 src/i18n/**、__tests__、*.test.*）。
 * 命中条件：字符串字面量 / JSX 文本里含 CJK，且不是：
 *   - 注释（// 与 /* *\/、{/* *\/}）
 *   - import / export 语句
 *   - console.* / logger.* 调用
 *   - i18n 键名（含 '.' 的字符串，如 'common.footer.copyright.line'）
 *   - 与白名单模式匹配的行
 *
 * 用法：
 *   node scripts/i18n-hardcode-guard.mjs            终端报告
 *   node scripts/i18n-hardcode-guard.mjs --json     机器可读
 *   node scripts/i18n-hardcode-guard.mjs --strict   命中即 exit 1（CI 用）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src');

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const strict = args.includes('--strict');

/** 含 CJK 的字符串字面量（单引号/双引号/模板） */
const CJK = /[\u4e00-\u9fff]/;
const CJK_STRING = /(['"`])(?:\\.|(?!\1)[^\\])*?\1/g;
const JSX_TEXT = />([^<>{}]*[\u4e00-\u9fff][^<>{}]*)</g;
const JSX_ATTR = /\b(?:alt|title|placeholder|aria-label|label|description|text)\s*=\s*(['"])((?:\\.|(?!\1)[^\\])*?)\1/g;

/** 整行跳过：声明、导入、日志、纯注释 */
const SKIP_LINE = [
  /^\s*\/\//,
  /^\s*\*/,
  /^\s*\/\*/,
  /^\s*\{?\s*\/\*/,
  /^\s*import\s/,
  /^\s*export\s+(?:type|interface)\s/,
  /^\s*(?:console|logger)\.\w+\s*\(/,
  /^\s*\/\/ eslint-disable/,
];

/** 字符串内容本身允许的"非 UI"中文：邮箱/域名、示例数据、正则、日志标签 */
const ALLOW_CONTENT = [
  /^[\w.+-]+@[\w.-]+$/, // email
  /^https?:\/\//, // url
  /^[\w./-]+\.(?:cn|com|net|org|io)$/i, // domain
];

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (['node_modules', 'dist', '__tests__', '__mocks__'].includes(entry.name)) continue;
      walk(full, out);
    } else if (/\.(t|j)sx?$/.test(entry.name) && !/\.(test|spec)\./.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function isLocallySkipped(line, file) {
  if (SKIP_LINE.some((re) => re.test(line))) return true;
  // i18n 资源文件本身就是要写中文的
  if (/^i18n\//.test(file)) return true;
  // 数据/知识库目录（内容型中文，非 UI 文案）—— 不在 v1 范围
  if (file.startsWith('knowledge/') || file.startsWith('components/ai/features/services/')) return true;
  return false;
}

function scanFile(file) {
  const rel = path.relative(SRC, file).replace(/\\/g, '/');
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  const hits = [];
  let inBlockComment = false;

  lines.forEach((line, idx) => {
    const no = idx + 1;
    if (isLocallySkipped(line, rel)) return;

    // 粗粒度块注释状态（够用即可，误报率靠人工复核）
    if (inBlockComment) {
      if (line.includes('*/')) inBlockComment = false;
      return;
    }
    if (/\/\*/.test(line) && !/\*\//.test(line)) {
      inBlockComment = true;
      return;
    }
    if (/^\s*\}/.test(line) && !CJK.test(line)) return;

    // 1) 字符串字面量
    CJK_STRING.lastIndex = 0;
    let m;
    while ((m = CJK_STRING.exec(line))) {
      const content = m[0].slice(1, -1);
      if (!CJK.test(content)) continue;
      if (ALLOW_CONTENT.some((re) => re.test(content))) continue;
      // i18n 键名（含点）：'common.footer.copyright.line'
      if (/^[a-z][\w.-]*\.[a-z][\w.-]*$/i.test(content) && !/[\u4e00-\u9fff]/.test(content)) continue;
      hits.push({ file: rel, line: no, kind: 'string', text: content.trim().slice(0, 80) });
    }
    // 2) JSX 文本
    JSX_TEXT.lastIndex = 0;
    while ((m = JSX_TEXT.exec(line))) {
      const content = m[1].trim();
      if (!CJK.test(content)) continue;
      hits.push({ file: rel, line: no, kind: 'jsx-text', text: content.slice(0, 80) });
    }
    // 3) JSX 属性
    JSX_ATTR.lastIndex = 0;
    while ((m = JSX_ATTR.exec(line))) {
      const content = m[2].trim();
      if (!CJK.test(content)) continue;
      hits.push({ file: rel, line: no, kind: 'jsx-attr', text: content.slice(0, 80) });
    }
  });

  return hits;
}

function main() {
  const files = walk(SRC);
  const all = [];
  for (const f of files) all.push(...scanFile(f));

  // 去重：同一 file+line+text
  const seen = new Set();
  const hits = all.filter((h) => {
    const k = `${h.file}:${h.line}:${h.text}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  if (asJson) {
    console.log(JSON.stringify({ total: hits.length, files: files.length, hits }, null, 2));
  } else if (hits.length === 0) {
    console.log(`[i18n-hardcode-guard] OK — 扫描 ${files.length} 个源文件，未发现 UI 中文硬编码`);
  } else {
    console.error(`[i18n-hardcode-guard] 发现 ${hits.length} 处疑似中文硬编码（扫描 ${files.length} 个文件）:`);
    const byFile = new Map();
    for (const h of hits) {
      if (!byFile.has(h.file)) byFile.set(h.file, []);
      byFile.get(h.file).push(h);
    }
    for (const [file, list] of [...byFile.entries()].sort((a, b) => b[1].length - a[1].length)) {
      console.error(`  ${file} (${list.length})`);
      for (const h of list.slice(0, 6)) console.error(`    :${h.line} [${h.kind}] ${h.text}`);
      if (list.length > 6) console.error(`    … 其余 ${list.length - 6} 处省略`);
    }
    console.error('\n处理方式：迁到 src/i18n/{zh-CN,en-US,de-DE}/ 并在组件里用 t() 渲染；');
    console.error('确属数据/日志/白名单的，加到本脚本的 ALLOW_CONTENT 或 SKIP_LINE 并写清理由。');
  }

  return strict && hits.length > 0 ? 1 : 0;
}

process.exit(main());
