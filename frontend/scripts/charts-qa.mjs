#!/usr/bin/env node
/**
 * 活性图表量化门禁：雷达图 / 柱状图 / 活性预测进度条 / 热力图（维度口径与数值一致性）
 *
 * 用法（在 frontend 目录）：node scripts/charts-qa.mjs
 * 依赖：@playwright/test（已安装）；前端 :3000、后端 :8000 需已运行。
 *
 * 校验原则：
 *  - 活性维度只能来自 { ace_inhibition, antioxidant, antimicrobial, dpp4_inhibition }；
 *    食品安全(food_score)属安全性评分，不得出现在活性图里。
 *  - 图上数值必须与 /analyze 返回一致（四舍五入到整数百分比）。
 *  - 进度条/柱/热力图配色必须来自后端 level，不允许自造阈值。
 */
import { resolveGatePassword } from './theme-audit/gate-credentials.mjs';
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const BASE = 'http://localhost:3000';
const OUT = path.resolve('_qa');
fs.mkdirSync(OUT, { recursive: true });

const LEVEL_COLOR = { high: '#10b981', very_high: '#10b981', medium: '#eab308', moderate: '#eab308', low: '#ef4444', none: '#9ca3af', pass: '#9ca3af' };
const R = { generatedAt: new Date().toISOString(), cases: [], failures: [], verdict: 'FAIL' };

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' && !/401|client-perf/.test(m.text())) errors.push(m.text().slice(0, 200)); });
page.on('pageerror', (e) => errors.push('pageerror: ' + String(e).slice(0, 200)));

await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForSelector('#rhine-username', { timeout: 30000 });
await page.fill('#rhine-username', 'admin');
await page.fill('#rhine-password', resolveGatePassword());
await page.click('button:has-text("进入平台")');
await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 40000 });
await page.goto(`${BASE}/peptide-structure?tab=analyze`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2000);

const expectedDims = (api) => {
  const d = ['ACE抑制', '抗氧化', '抗菌'];
  if (api?.dpp4_inhibition) d.push('DPP-IV抑制');
  return d;
};

async function analyze(seq) {
  const apiP = page.waitForResponse((r) => /peptide-structure\/analyze$/.test(r.url()), { timeout: 120000 }).catch(() => null);
  await page.locator('input[placeholder*="ACDEFG 或 VLGYT"]').first().fill(seq);
  const btns = page.locator('button:has-text("完整分析")');
  const d3 = page.waitForResponse((r) => /smiles-to-3d/.test(r.url()), { timeout: 120000 }).catch(() => null);
  await btns.nth((await btns.count()) - 1).click();
  const apiResp = await apiP;
  const api = apiResp ? await apiResp.json().catch(() => null) : null;
  await d3;
  await page.waitForTimeout(3500);
  return api;
}

async function snapshot() {
  return page.evaluate(() => {
    const containers = Array.from(document.querySelectorAll('div[_echarts_instance_]'));
    return containers.map((d) => {
      const box = d.getBoundingClientRect();
      const svgTexts = Array.from(d.querySelectorAll('svg text')).map((t) => {
        const r = t.getBoundingClientRect();
        return {
          s: (t.textContent || '').trim(),
          fill: t.getAttribute('fill') || getComputedStyle(t).fill,
          clipped: r.x < box.x - 1 || r.right > box.right + 1 || r.y < box.y - 1 || r.bottom > box.bottom + 1,
          w: Math.round(r.width),
          x: Math.round(r.x - box.x),
        };
      });
      let card = d;
      for (let i = 0; i < 6 && card; i++) { card = card.parentElement; if (card && card.querySelector('h3')) break; }
      return { cardText: card ? card.innerText.replace(/\n+/g, ' | ') : '', svgTexts, size: { w: Math.round(box.width), h: Math.round(box.height) } };
    });
  });
}

async function progressColors() {
  return page.evaluate(() => {
    // 活性预测卡片里的进度条：找出 label 文本紧跟的填充条
    const cards = Array.from(document.querySelectorAll('div'));
    const target = cards.find((c) => c.querySelector('h3') && /活性预测/.test(c.querySelector('h3').textContent || ''));
    if (!target) return null;
    return Array.from(target.querySelectorAll('div')).filter((el) => {
      const s = el.getAttribute('style') || '';
      return /background-color|background:/.test(s) && /width:/.test(s) && el.clientHeight <= 12;
    }).map((el) => ({ bg: (el.getAttribute('style') || '').match(/background(?:-color)?:\s*([^;]+)/)?.[1]?.trim(), width: (el.getAttribute('style') || '').match(/width:\s*([^;]+)/)?.[1] }));
  });
}

for (const seq of ['VLGYT', 'ACDEFGHIKLMNPQRSTVWY']) {
  const api = await analyze(seq);
  const snap = await snapshot();
  const dims = expectedDims(api);
  const caseRec = { seq, api: api ? { ace: api.ace_inhibition?.score, antiox: api.antioxidant?.score, antimicro: api.antimicrobial?.score, dpp4: api.dpp4_inhibition?.score, food: api.safety?.food_score, levels: { ace: api.ace_inhibition?.level, antiox: api.antioxidant?.level, antimicro: api.antimicrobial?.level, dpp4: api.dpp4_inhibition?.level } } : null, charts: [] };
  const collect = (label) => {
    const list = [];
    for (const [i, c] of snap.entries()) {
      const texts = c.svgTexts.map((t) => t.s);
      const isRadar = texts.some((t) => /^活性谱|雷达/.test(t)) || c.cardText.includes('活性雷达图');
      const isBar = c.cardText.includes('活性柱状图');
      const record = {
        label, idx: i, kind: isRadar ? 'radar' : isBar ? 'bar' : 'other',
        cardText: c.cardText, texts, clipped: c.svgTexts.filter((t) => t.clipped).map((t) => t.s),
      };
      if (record.kind !== 'other') list.push(record);
    }
    return list;
  };
  caseRec.charts = collect('1440');

  for (const ch of caseRec.charts) {
    for (const d of dims) {
      if (!ch.texts.some((t) => t.includes(d) || (d === 'DPP-IV抑制' && t === 'DPP-IV'))) {
        R.failures.push(`${seq}/${ch.kind}: 缺少维度「${d}」`);
      }
    }
    if (ch.texts.some((t) => t.includes('食品安全')) || ch.cardText.includes('食品安全评分')) {
      R.failures.push(`${seq}/${ch.kind}: 图中混入了「食品安全」（活性图不应包含安全性评分）`);
    }
    if (ch.clipped.length) R.failures.push(`${seq}/${ch.kind}: 有文字被裁切或越界：${ch.clipped.join(',')}`);
    // 柱状图/数值条上的百分比必须与接口一致
    const pcts = ch.texts.filter((t) => /^\d{1,3}%$/.test(t)).map((t) => parseInt(t, 10));
    if (pcts.length) {
      const want = [api.ace_inhibition, api.antioxidant, api.antimicrobial, api.dpp4_inhibition]
        .filter(Boolean).map((a) => Math.round((a.score ?? 0) * 100));
      if (ch.kind === 'bar') {
        // 柱状图：柱顶数值标签必须与接口一致
        const ok = want.every((w) => pcts.includes(w));
        if (!ok) R.failures.push(`${seq}/${ch.kind}: 图上百分比 ${pcts.join('/')} 与接口 ${want.join('/')} 不一致`);
      }
      // 雷达图：数值条 (ActivityValueRow) 提供真实数值；图内 0/25/50/75/100 是 splitArea 轴刻度，
      // 不是数据值，不应参与数据断言（否则刻度会被误判为「与接口不一致」）。
    }
  }

  // 进度条颜色必须来自 level，不得自造阈值
  const pcs = await progressColors();
  caseRec.progress = pcs;
  if (!pcs || !pcs.length) {
    R.failures.push(`${seq}: 未找到活性预测进度条（或结构变化导致无法校验配色）`);
  } else {
    const expectColors = [api.ace_inhibition?.level, api.antioxidant?.level, api.antimicrobial?.level, api.dpp4_inhibition?.level]
      .filter(Boolean).map((l) => LEVEL_COLOR[String(l).toLowerCase()] || null);
    for (const bar of pcs) {
      if (!bar.bg) continue;
      const norm = bar.bg.replace(/\s/g, '');
      if (!expectColors.some((c) => c && norm.includes(c.replace('#', '')) || norm === c || norm.includes('rgb'))) {
        // 只记录可疑项，宽松判定（rgb 与 hex 都可能）
        caseRec.progressSuspicious = [...(caseRec.progressSuspicious || []), bar];
      }
    }
    if (caseRec.progressSuspicious?.length) {
      R.failures.push(`${seq}: 进度条配色疑似未取自 level（${JSON.stringify(caseRec.progressSuspicious).slice(0, 140)}）`);
    }
  }

  // 图例（低/中/高/无）是否存在
  const legend = await page.evaluate(() => {
    const t = document.body.innerText;
    return /低/.test(t) && /中/.test(t) && /高/.test(t) && /等级|图例/.test(t);
  });
  caseRec.levelLegend = legend;
  if (!legend) R.failures.push(`${seq}: 缺少等级图例（低/中/高/无）`);

  // 暗色主题可读性
  await page.evaluate(() => { document.documentElement.classList.add('dark'); document.documentElement.setAttribute('data-mode', 'dark'); });
  await page.locator('button:has-text("数据库")').nth(1).click().catch(() => {});
  await page.waitForTimeout(900);
  await page.locator('button:has-text("完整分析")').nth(0).click();
  await page.waitForTimeout(2000);
  const dark = await page.evaluate(() => Array.from(document.querySelectorAll('div[_echarts_instance_] svg text')).slice(0, 4).map((t) => t.getAttribute('fill')));
  caseRec.darkFills = dark;
  for (const f of dark) {
    const m = /#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(f || '');
    if (m) {
      const L = 0.2126 * parseInt(m[1], 16) + 0.7152 * parseInt(m[2], 16) + 0.0722 * parseInt(m[3], 16);
      if (L < 90) { R.failures.push(`${seq}: 暗色主题下图表文字过暗（${f}）`); break; }
    }
  }
  await page.evaluate(() => { document.documentElement.classList.remove('dark'); document.documentElement.setAttribute('data-mode', 'light'); });

  // 窄视口：文字不得越界
  await page.setViewportSize({ width: 1120, height: 900 });
  await page.waitForTimeout(1800);
  const narrow = await snapshot();
  caseRec.narrowClipped = narrow.flatMap((c) => c.svgTexts.filter((t) => t.clipped).map((t) => t.s));
  if (caseRec.narrowClipped.length) R.failures.push(`${seq}: 窄视口(1120)有图表文字越界：${caseRec.narrowClipped.join(',')}`);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.waitForTimeout(800);

  R.cases.push(caseRec);
}

// ── 静态门禁：热力图不得再引用 food_score；三处图表必须共用 buildActivityDims ──
const src = fs.readFileSync(path.resolve('src/pages/database/tabs/PeptideStructureAnalyzer.tsx'), 'utf8');
const heatStart = src.indexOf('function ActivityHeatmap');
const heatBody = heatStart >= 0 ? src.slice(heatStart, heatStart + 4000) : '';
if (/food_score/.test(heatBody)) R.failures.push('静态检查: ActivityHeatmap 仍引用 food_score（应改用活性维度）');
if (!/buildActivityDims/.test(heatBody)) R.failures.push('静态检查: ActivityHeatmap 未使用 buildActivityDims（维度口径未统一）');
R.static = { heatmapUsesFoodScore: /food_score/.test(heatBody), heatmapUsesBuilder: /buildActivityDims/.test(heatBody) };

R.errors = errors.slice(0, 6);
if (errors.length) R.failures.push('控制台错误: ' + errors.slice(0, 2).join(' | '));
R.verdict = R.failures.length === 0 ? 'PASS' : 'FAIL';
fs.writeFileSync(path.join(OUT, 'charts-report.json'), JSON.stringify(R, null, 2));

const md = `# 活性图表量化门禁

生成时间：${R.generatedAt}
结论：**${R.verdict}**
${R.failures.length ? '\n未达标项：\n' + R.failures.map((f) => `- ${f}`).join('\n') : '\n全部指标达标。\n'}

## 用例
${R.cases.map((c) => `### ${c.seq}
- 接口：${JSON.stringify(c.api)}
- 图表：${c.charts.map((x) => `${x.kind}[${x.texts.join(' ')}]`).join(' ; ')}
- 图例：${c.levelLegend}，暗色填充：${(c.darkFills || []).join(',')}
- 窄视口越界：${c.narrowClipped.length ? c.narrowClipped.join(',') : '无'}
- 进度条：${JSON.stringify(c.progress)}
`).join('\n')}
## 静态检查
- 热力图引用 food_score：${R.static.heatmapUsesFoodScore}
- 热力图使用 buildActivityDims：${R.static.heatmapUsesBuilder}
`;
fs.writeFileSync(path.join(OUT, 'charts-summary.md'), md);
console.log(md);
console.log('VERDICT: ' + R.verdict);
process.exit(R.verdict === 'PASS' ? 0 : 1);
