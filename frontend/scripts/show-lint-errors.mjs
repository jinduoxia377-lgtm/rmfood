/**
 * 列出 eslint JSON 报告里指定目录的全部 error（含行号、规则、消息）。
 * 用法：node scripts/show-lint-errors.mjs <报告路径> <路径前缀> [条数]
 */
import { readFileSync } from 'node:fs';

const [, , reportPath, prefix = 'src/', limitArg = '200'] = process.argv;
const report = JSON.parse(readFileSync(reportPath, 'utf8'));
const limit = Number(limitArg);

function relPath(filePath) {
  const n = String(filePath).split('\\').join('/');
  const i = n.toLowerCase().indexOf('/frontend/');
  return i >= 0 ? n.slice(i + '/frontend/'.length) : n;
}

const rows = [];
for (const file of report) {
  const rel = relPath(file.filePath);
  if (!rel.startsWith(prefix)) continue;
  for (const m of file.messages) {
    if (m.severity !== 2) continue;
    rows.push({ rel, line: m.line, rule: m.ruleId ?? 'FATAL', msg: m.message });
  }
}

rows.sort((a, b) => a.rel.localeCompare(b.rel) || a.line - b.line);
console.log(`共 ${rows.length} 个 error（前缀 ${prefix}）\n`);
for (const r of rows.slice(0, limit)) {
  console.log(`${r.rel}:${r.line}  [${r.rule}]\n    ${r.msg}`);
}
if (rows.length > limit) console.log(`\n…还有 ${rows.length - limit} 条未显示`);
