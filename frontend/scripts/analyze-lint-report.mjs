/**
 * 分析 eslint JSON 报告，按目录分类聚合。
 * 用法：node scripts/analyze-lint-report.mjs [报告路径]
 */
import { readFileSync } from 'node:fs';

const reportPath = process.argv[2] ?? 'D:/RMFOODFP/lint-report.json';
const report = JSON.parse(readFileSync(reportPath, 'utf8'));

const ROOT = 'D:/RMFOODFP/frontend/';

function relPath(filePath) {
  const n = String(filePath).split('\\').join('/');
  const i = n.toLowerCase().indexOf('/frontend/');
  return i >= 0 ? n.slice(i + '/frontend/'.length) : n;
}

function bucket(rel) {
  if (rel.startsWith('public/')) return 'public (vendored assets)';
  if (/^dist[-a-z0-9]*\//.test(rel)) return 'dist-* (build output)';
  if (rel.startsWith('src/')) return 'src (real source)';
  if (rel.startsWith('scripts/')) return 'scripts';
  if (rel.startsWith('e2e/')) return 'e2e';
  if (rel.startsWith('package/')) return 'package (generated)';
  if (rel.startsWith('temp') || rel.startsWith('_')) return 'temp/probe scratch';
  return 'other: ' + rel.split('/')[0];
}

const groups = new Map();
const rules = new Map();
const srcFiles = [];

for (const file of report) {
  if (!file.messages.length) continue;
  const rel = relPath(file.filePath);
  const b = bucket(rel);

  let g = groups.get(b);
  if (!g) { g = { files: 0, errors: 0, warnings: 0 }; groups.set(b, g); }
  g.files++;

  let errs = 0, warns = 0;
  for (const m of file.messages) {
    const isErr = m.severity === 2;
    if (isErr) { g.errors++; errs++; } else { g.warnings++; warns++; }
    if (b === 'src (real source)' && isErr) {
      const k = m.ruleId ?? 'FATAL';
      rules.set(k, (rules.get(k) ?? 0) + 1);
    }
  }
  if (b === 'src (real source)' && errs > 0) srcFiles.push({ rel, errs, warns });
}

console.log('=== 按目录分类（errors 降序）===');
for (const [k, v] of [...groups.entries()].sort((a, b) => b[1].errors - a[1].errors)) {
  console.log(
    k.padEnd(26),
    'files=' + String(v.files).padStart(5),
    'errors=' + String(v.errors).padStart(7),
    'warns=' + String(v.warnings).padStart(5),
  );
}

console.log('\n=== src 里的 error 规则（降序）===');
if (rules.size === 0) console.log('(无 —— src 已 0 error)');
for (const [k, v] of [...rules.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20)) {
  console.log(String(v).padStart(7), k);
}

console.log('\n=== src 里 error 最多的文件 ===');
for (const f of srcFiles.sort((a, b) => b.errs - a.errs).slice(0, 15)) {
  console.log(String(f.errs).padStart(6), f.rel);
}
