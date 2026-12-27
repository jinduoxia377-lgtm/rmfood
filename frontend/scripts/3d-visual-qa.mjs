#!/usr/bin/env node
/**
 * 3D 分子查看器「量化视觉回归」——WebGL 参考渲染 vs Canvas2D 兼容渲染
 *
 * 用法（在 frontend 目录）：node scripts/3d-visual-qa.mjs
 * 依赖：@playwright/test（已安装）。前端 :3000、后端 :8000 需已运行。
 *
 * 判定逻辑见 VERDICT 段：以 WebGL 渲染的像素统计为参考，衡量兼容渲染的差距。
 * 注意：Canvas 的 toDataURL 对 preserveDrawingBuffer:false 的 WebGL 恒为黑，
 *      因此统一用元素截图 + 页面内 Image 解码 + getImageData 统计。
 */
import { resolveGatePassword } from './theme-audit/gate-credentials.mjs';
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const BASE = 'http://localhost:3000';
const OUT_DIR = path.resolve('_qa');
const SEQ = { short: 'VLGYT', long: 'ACDEFGHIKLMNPQRSTVWY' };
const MODES = ['ball-stick', 'space-filling', 'tube'];
const PATHS = {
  webgl: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
  software: ['--disable-3d-apis', '--disable-webgl', '--disable-webgl2'],
};
const NOISE = /(401|metrics\/client-perf|Download the React DevTools|\[vite\])/;

fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(OUT_DIR, { recursive: true });

const metricsInPage = async (page, b64, uiBars) =>
  page.evaluate(async ({ data, uiBars }) => {
    const img = new Image();
    await new Promise((res, rej) => {
      img.onload = res;
      img.onerror = () => rej(new Error('decode failed'));
      img.src = 'data:image/png;base64,' + data;
    });
    const w = img.width, h = img.height;
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const g = cv.getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, w, h).data;

    // 统计整张画布，但**屏蔽 UI chrome 所在行**：UI 重构后顶栏（y≈12-40）与底部控制栏（y≈312-406）
    // 是压在画布上的玻璃面板，其亮色文字/图标若计入会被当成「分子」撑满包围盒到 100%（实测）。
    // uiBars 由 DOM 实测传入（顶栏/底栏相对画布的 y 范围），这些行的像素不计 ink/bbox/core，
    // 但 lum 仍填充（Sobel 边缘用邻域，跳行会让边缘行失真，故照常算 lum、只在统计处跳过）。
    const top = 8, bottom = h - 8;
    const left = 8, right = w - 8;
    const vw = right - left, vh = bottom - top;
    // 关键：截图是 devicePixelRatio 缩放过的（实测 dpr=2 时 PNG 为 2244×838，而 uiBars 按
    // 逻辑画布 419px 量）。屏蔽行必须按 h/逻辑高 缩放，否则只盖住上半、底栏完全漏屏蔽，
    // 其亮色文字被当分子撑满 bbox（实测 100×94.9、质心偏到 60.6%）。
    const dpr = h / (uiBars?.canvasH || h);
    const rowMasked = new Uint8Array(h);
    for (const bar of [uiBars?.top, uiBars?.bottom]) {
      if (bar && Number.isFinite(bar.y0) && Number.isFinite(bar.y1)) {
        const y0 = Math.max(0, Math.floor(bar.y0 * dpr));
        const y1 = Math.min(h - 1, Math.ceil(bar.y1 * dpr));
        for (let y = y0; y <= y1; y++) rowMasked[y] = 1;
      }
    }
    const hist = new Array(16).fill(0);
    const colors = new Set();
    let ink = 0, high = 0, sumL = 0, sumS = 0;
    let coreN = 0, coreSum = 0, coreSum2 = 0, coreSx = 0, coreSy = 0;
    let minX = w, minY = h, maxX = -1, maxY = -1;
    const lum = new Float32Array(vw * vh);

    for (let y = top; y < bottom; y++) {
      const masked = rowMasked[y] === 1;
      for (let x = left; x < right; x++) {
        const i = (y * w + x) * 4;
        const r = d[i], gg = d[i + 1], b = d[i + 2];
        const L = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
        lum[(y - top) * vw + (x - left)] = L;
        if (masked) continue; // UI 栏行：算 lum 但不计入任何统计
        sumL += L;
        hist[Math.min(15, Math.floor(L / 16))]++;
        const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
        sumS += mx === 0 ? 0 : (mx - mn) / mx;
        if (colors.size < 40000) colors.add((r >> 3) + ',' + (gg >> 3) + ',' + (b >> 3));
        if (L > 70) ink++;
        if (L > 210) high++;
        // 分子本体：阈值 100，排除星点/网格/雾；只有本体参与包围盒、质心与反差统计
        if (L > 100) {
          coreN++; coreSum += L; coreSum2 += L * L; coreSx += x; coreSy += y;
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
      }
    }
    // Sobel 边缘密度
    let edges = 0;
    for (let y = 1; y < vh - 1; y++) {
      for (let x = 1; x < vw - 1; x++) {
        const i = y * vw + x;
        const gx = -lum[i - vw - 1] - 2 * lum[i - 1] - lum[i + vw - 1] + lum[i - vw + 1] + 2 * lum[i + 1] + lum[i + vw + 1];
        const gy = -lum[i - vw - 1] - 2 * lum[i - vw] - lum[i - vw + 1] + lum[i + vw - 1] + 2 * lum[i + vw] + lum[i + vw + 1];
        if (Math.hypot(gx, gy) > 60) edges++;
      }
    }
    const total = vw * vh;
    const norm = hist.map((v) => +(v / total).toFixed(5));
    const coreMean = coreN ? coreSum / coreN : 0;
    const coreStd = coreN ? Math.sqrt(Math.max(0, coreSum2 / coreN - coreMean * coreMean)) : 0;

    // 边缘密度只统计分子包围盒内部（排除网格与星点）
    let edgeBox = 0;
    if (coreN > 0) {
      const x0 = Math.max(1, minX - left), x1 = Math.min(vw - 2, maxX - left);
      const y0 = Math.max(1, minY - top), y1 = Math.min(vh - 2, maxY - top);
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const i = y * vw + x;
          const gx = -lum[i - vw - 1] - 2 * lum[i - 1] - lum[i + vw - 1] + lum[i - vw + 1] + 2 * lum[i + 1] + lum[i + vw + 1];
          const gy = -lum[i - vw - 1] - 2 * lum[i - vw] - lum[i - vw + 1] + lum[i + vw - 1] + 2 * lum[i + vw] + lum[i + vw + 1];
          if (Math.hypot(gx, gy) > 60) edgeBox++;
        }
      }
      edgeBox = (edgeBox / ((x1 - x0 + 1) * (y1 - y0 + 1))) * 100;
    }

    return {
      size: `${w}x${h}`,
      inkPct: +((ink / total) * 100).toFixed(2),
      inkBBoxPct: coreN ? { w: +(((maxX - minX + 1) / vw) * 100).toFixed(1), h: +(((maxY - minY + 1) / vh) * 100).toFixed(1) } : null,
      corePct: +((coreN / total) * 100).toFixed(2),
      coreStd: +coreStd.toFixed(1),
      centroidPct: coreN ? { x: +(((coreSx / coreN) - left) / vw * 100).toFixed(1), y: +(((coreSy / coreN) - top) / vh * 100).toFixed(1) } : null,
      meanLum: +(sumL / total).toFixed(2),
      meanSaturation: +(sumS / total).toFixed(3),
      highlightPct: +((high / total) * 100).toFixed(2),
      edgeDensity: +edgeBox.toFixed(2),
      colorBuckets: colors.size,
      hist: norm,
    };
  }, b64);

async function boot(args) {
  const browser = await chromium.launch({ args });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' && !NOISE.test(m.text())) errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + String(e).slice(0, 200)));

  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('#rhine-username', { timeout: 30000 });
  await page.fill('#rhine-username', 'admin');
  await page.fill('#rhine-password', resolveGatePassword());
  await page.click('button:has-text("进入平台")');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 40000 });
  await page.goto(`${BASE}/peptide-structure?tab=analyze`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);
  return { browser, page, errors };
}

async function runPath(pathName, args) {
  const { browser, page, errors } = await boot(args);
  const result = { renderPath: pathName, shots: {}, fps: {}, structural: {}, errors };

  for (const [seqKey, seq] of Object.entries(SEQ)) {
    await page.locator('input[placeholder*="ACDEFG 或 VLGYT"]').first().fill(seq);
    const btns = page.locator('button:has-text("完整分析")');
    const wait3d = page.waitForResponse((r) => /smiles-to-3d/.test(r.url()), { timeout: 120000 }).catch(() => null);
    await btns.nth((await btns.count()) - 1).click();
    const resp = await wait3d;
    result.structural[seqKey] = { status: resp ? resp.status() : 'none' };
    await page.waitForTimeout(5000);

    for (const mode of MODES) {
      await page.locator('select').last().selectOption(mode);
      await page.waitForTimeout(1300);
      const shotPath = path.join(OUT_DIR, `art-${pathName}-${mode}-${seqKey}.png`);
      // 只截画布元素（canvas 在 UI 覆盖层下方）：UI 重构后顶栏/底部控制栏是整条带亮色文字的
      // 玻璃面板，若截整张卡片会把面板文字当「分子」撑满墨迹包围盒（实测 bbox 高度虚高到 100%）。
      // 截 canvas 才能纯净度量分子渲染本身；两条路径都截 canvas，取景/高度仍可比。
      const canvasEl = page.locator('div.h-\\[420px\\]').first().locator('canvas').first();
      const buf = await canvasEl.screenshot({ timeout: 30000 });
      fs.writeFileSync(shotPath, buf);
      const uiBars = await page.evaluate(() => {
    const card = document.querySelector('div.h-\\[420px\\]');
    const canvas = card ? card.querySelector('canvas') : null;
    if (!card || !canvas) return { top: null, bottom: null, canvasH: 0 };
    const cRect = canvas.getBoundingClientRect();
    const toCanvasY = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { y0: Math.max(0, Math.round(r.top - cRect.top)), y1: Math.round(r.bottom - cRect.top) };
    };
    // 顶栏：inset-x-3 top-3；底部控制区：bottom-3 right-3。只取直接覆盖在画布上的那两条。
    const topBar = card.querySelector('div.absolute.inset-x-3.top-3');
    const bottomBar = card.querySelector('div.absolute.bottom-3.right-3');
    return { top: toCanvasY(topBar), bottom: toCanvasY(bottomBar), canvasH: Math.round(cRect.height) };
  });
  result.shots[`${seqKey}/${mode}`] = await metricsInPage(page, { data: buf.toString('base64'), uiBars }).catch(() => null);
    }
    await page.locator('select').last().selectOption('ball-stick');
    await page.waitForTimeout(800);

    // 拖拽帧率（长肽最有意义）
    if (seqKey === 'long') {
      const box = await page.locator('div.h-\\[420px\\]').first().boundingBox();
      await page.evaluate(() => {
        window.__frames = [];
        let last = performance.now();
        window.__stopFrames = false;
        const tick = (t) => {
          window.__frames.push(t - last);
          last = t;
          if (!window.__stopFrames) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      for (let i = 0; i < 30; i++) {
        await page.mouse.move(box.x + box.width / 2 + Math.sin(i / 5) * 150, box.y + box.height / 2 + Math.cos(i / 6) * 55);
      }
      await page.mouse.up();
      await page.waitForTimeout(500);
      const frames = await page.evaluate(() => { window.__stopFrames = true; return window.__frames.slice(5); });
      const sorted = frames.slice().sort((a, b) => a - b);
      result.fps.long = {
        frames: frames.length,
        medianMs: +sorted[Math.floor(sorted.length / 2)].toFixed(1),
        p95Ms: +sorted[Math.floor(sorted.length * 0.95)].toFixed(1),
        approxFps: +(1000 / sorted[Math.floor(sorted.length / 2)]).toFixed(1),
      };
    }
  }

  // 结构断言 + 画布尺寸
  result.structural.ui = await page.evaluate(() => {
    const card = document.querySelector('div.h-\\[420px\\]');
    const canvas = card ? card.querySelector('canvas') : null;
    const cs = canvas ? getComputedStyle(canvas) : null;
    return {
      softwareBadge: document.body.innerText.includes('软件渲染 · 兼容模式'),
      retryButton: document.body.innerText.includes('尝试启用 GPU 渲染'),
      deadMessage: document.body.innerText.includes('3D 预览暂不可用') || document.body.innerText.includes('当前浏览器未启用 WebGL'),
      chartLoading: document.body.innerText.includes('图表加载中'),
      errorText: document.body.innerText.includes('3D结构生成失败'),
      atomsLabel: (document.body.innerText.match(/(\d+) atoms/g) || []).slice(-1),
      canvas: canvas ? { w: canvas.width, h: canvas.height, cssW: Math.round(canvas.getBoundingClientRect().width), cssH: Math.round(canvas.getBoundingClientRect().height), display: cs ? cs.display : null } : null,
      container: card ? { w: Math.round(card.getBoundingClientRect().width), h: Math.round(card.getBoundingClientRect().height) } : null,
    };
  });

  // ── 专业交互 / 图例（深开发门禁）──
  result.structural.pro = await page.evaluate(() => {
    const card = document.querySelector('div.h-\\[420px\\]');
    if (!card) return null;
    const text = card.innerText;
    const buttons = Array.from(card.querySelectorAll('button')).map((b) => (b.getAttribute('title') || b.textContent || '').trim());
    return {
      buttons,
      hasAutoRotate: buttons.some((t) => /自动旋转|auto.?rotate/i.test(t)),
      hasReset: buttons.some((t) => /复位|重置|reset/i.test(t)),
      hasFullscreen: buttons.some((t) => /全屏|fullscreen/i.test(t)),
      hasExport: buttons.some((t) => /导出|export|png/i.test(t)),
      hasLegend: /图例/.test(text),
      legendCounts: (text.match(/(?:^|\s)([HCNOSPF])\s*[×x]?\s*(\d{1,4})(?=\s|$)/g) || []).slice(0, 8),
      tabIndex: card.getAttribute('tabindex'),
      ariaLabel: card.getAttribute('aria-label'),
    };
  });

  // 导出 PNG：必须真的触发下载。
  // 注意：WebGL 参考路径在 headless SwiftShader 下约 300ms/帧，导出时的同步 gl.render + 读回
  // 会阻塞主线程，点击响应明显慢于软件路径，因此点击超时给足余量（20s），只验证「能否真的下载」。
  let exportDownload = null;
  try {
    const btn = page.locator('div.h-\\[420px\\] button').filter({ hasText: /导出|PNG/i }).first();
    if ((await btn.count()) > 0) {
      const [dl] = await Promise.all([
        page.waitForEvent('download', { timeout: 30000 }),
        btn.click({ timeout: 20000 }),
      ]);
      exportDownload = dl.suggestedFilename();
      await dl.saveAs(path.join(OUT_DIR, `export-${pathName}.png`));
    } else {
      exportDownload = 'no-button';
    }
  } catch (e) {
    exportDownload = 'FAILED: ' + String(e).slice(0, 100);
  }
  result.structural.exportDownload = exportDownload;

  // 键盘可访问性：方向键必须能改变画面
  let keyboardChanged = null;
  try {
    const card = page.locator('div.h-\\[420px\\]').first();
    const before = (await card.screenshot({ timeout: 20000 })).toString('base64').slice(0, 3000);
    await card.click({ position: { x: 40, y: 200 } });
    for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(900);
    const after = (await card.screenshot({ timeout: 20000 })).toString('base64').slice(0, 3000);
    keyboardChanged = before !== after;
  } catch (e) {
    keyboardChanged = 'FAILED: ' + String(e).slice(0, 100);
  }
  result.structural.keyboardChanged = keyboardChanged;

  await browser.close();
  return result;
}

function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}

const report = { generatedAt: new Date().toISOString(), webgl: null, software: null, comparisons: [], verdict: 'FAIL', failures: [] };
report.webgl = await runPath('webgl', PATHS.webgl);
report.software = await runPath('software', PATHS.software);

for (const key of Object.keys(report.webgl.shots)) {
  const w = report.webgl.shots[key];
  const s = report.software.shots[key];
  const cmp = {
    key,
    inkBBoxDelta: { w: +(s.inkBBoxPct.w - w.inkBBoxPct.w).toFixed(1), h: +(s.inkBBoxPct.h - w.inkBBoxPct.h).toFixed(1) },
    histCosine: +cosine(s.hist, w.hist).toFixed(3),
    highlightDelta: +(s.highlightPct - w.highlightPct).toFixed(2),
    edgeRatio: +(s.edgeDensity / (w.edgeDensity || 1)).toFixed(2),
    meanLumDelta: +(s.meanLum - w.meanLum).toFixed(2),
    centroidSoftware: s.centroidPct,
  };
  report.comparisons.push(cmp);
}

for (const c of report.comparisons) {
  const [seqKey, mode] = c.key.split('/');
  const sw = report.software.shots[c.key];
  const wg = report.webgl.shots[c.key];
  // 尺寸对照只比「高度」（画面短边方向才是取景约束；宽度受 16:9 视口与网格线影响，不可直接比）。
  // 注意：WebGL 参考路径没有自动取景（固定 1.35 倍包围球余量，分子只占约 55% 高度），
  // 兼容渲染是自动取景（目标 ~82%），因此允许软件更大，只约束「同量级、不得溢出」。
  const heightRatio = +(sw.inkBBoxPct.h / (wg.inkBBoxPct.h || 1)).toFixed(2);
  if (heightRatio < 0.6 || heightRatio > 1.75) {
    report.failures.push(`${c.key}: 分子高度与 WebGL 参考比 ${heightRatio} 超出 0.60–1.75（软件 ${sw.inkBBoxPct.h}% / 参考 ${wg.inkBBoxPct.h}%）`);
  }
  if (sw.inkBBoxPct.h < 45) report.failures.push(`${c.key}: 分子只占画面高度 ${sw.inkBBoxPct.h}% < 45%（取景过小）`);
  if (sw.inkBBoxPct.h > 96) report.failures.push(`${c.key}: 分子占画面高度 ${sw.inkBBoxPct.h}% > 96%（有裁切风险）`);
  if (Math.abs(c.meanLumDelta) > 12) report.failures.push(`${c.key}: 平均亮度差 ${c.meanLumDelta} > 12`);
  const cen = c.centroidSoftware || { x: 50, y: 50 };
  if (cen.x < 42 || cen.x > 58 || cen.y < 34 || cen.y > 62) report.failures.push(`${c.key}: 软件渲染质心偏移 (${cen.x}%, ${cen.y}%)`);
  // 两条路径「所见同一」：默认取景下分子高度差必须 ≤10pp（WebGL 与兼容渲染同源取景后应几乎一致）
  if (Math.abs(sw.inkBBoxPct.h - wg.inkBBoxPct.h) > 10) {
    report.failures.push(`${c.key}: 两条路径取景不一致：软件 ${sw.inkBBoxPct.h}% vs WebGL ${wg.inkBBoxPct.h}%（差 ${Math.abs(sw.inkBBoxPct.h - wg.inkBBoxPct.h).toFixed(1)}pp > 10）`);
  }
  // 兼容渲染的「质量下限」：必须有渐变立体感、必须有高光但不能过曝、必须够清晰、配色不能过平
  if (sw.coreStd < 25) report.failures.push(`${c.key}: 软件照度反差 coreStd=${sw.coreStd} < 25（球体缺少明暗渐变）`);
  if (sw.highlightPct > 6) report.failures.push(`${c.key}: 软件高光占比 ${sw.highlightPct}% > 6%（过曝）`);
  if (sw.highlightPct < 0.005) report.failures.push(`${c.key}: 软件几乎没有高光（${sw.highlightPct}%）`);
  if (sw.edgeDensity < 1) report.failures.push(`${c.key}: 软件分子边缘密度 ${sw.edgeDensity}% < 1%（发糊）`);
  if (sw.edgeDensity > 45) report.failures.push(`${c.key}: 软件分子边缘密度 ${sw.edgeDensity}% > 45%（噪点/毛刺过多）`);
  if (sw.colorBuckets < 200 && mode !== 'tube') report.failures.push(`${c.key}: 软件配色桶 ${sw.colorBuckets} < 200（配色过平）`);
  if (mode === 'space-filling' && sw.inkPct < 0.2) report.failures.push(`${c.key}: 软件空间填充覆盖过小 ${sw.inkPct}%`);
  if (seqKey === 'long' && report.software.fps.long && report.software.fps.long.approxFps < 50) report.failures.push(`${c.key}: 软件渲染帧率 ${report.software.fps.long.approxFps}fps < 50`);
}

const ui = report.software.structural.ui;
const wui = report.webgl.structural.ui;
// ── 深开发门禁：专业交互 / 图例 / 导出 / 键盘 / 球棍 vs 空间填充 ──
for (const p of ['webgl', 'software']) {
  const pro = report[p].structural.pro;
  if (!pro) { report.failures.push(`${p}: 未找到 3D 容器，无法检查交互控件`); continue; }
  if (!pro.hasAutoRotate) report.failures.push(`${p}: 缺少「自动旋转」按钮`);
  if (!pro.hasReset) report.failures.push(`${p}: 缺少「复位视角」按钮`);
  if (!pro.hasFullscreen) report.failures.push(`${p}: 缺少「全屏」按钮`);
  if (!pro.hasExport) report.failures.push(`${p}: 缺少「导出 PNG」按钮`);
  if (!pro.hasLegend) report.failures.push(`${p}: 缺少元素图例（CPK 色块 + 计数）`);
  const dl = report[p].structural.exportDownload;
  if (typeof dl !== 'string' || !/\.png$/i.test(dl)) report.failures.push(`${p}: 导出 PNG 未触发下载（${dl}）`);
  if (report[p].structural.keyboardChanged !== true) report.failures.push(`${p}: 方向键无法旋转视图（键盘可访问性失败）`);
}
// 球棍与空间填充必须有肉眼可辨的体积差（球棍球径系数 0.42 vs 1.0），两条路径都查
for (const p of ['webgl', 'software']) {
  const ball = report[p].shots['long/ball-stick'];
  const fill = report[p].shots['long/space-filling'];
  if (ball && fill && ball.inkPct > 0) {
    const ratio = fill.inkPct / ball.inkPct;
    if (ratio < 1.25) report.failures.push(`${p}: 空间填充/球棍墨迹比 ${ratio.toFixed(2)} < 1.25（两种模式看起来几乎一样，球棍比例未修正）`);
  }
}

if (!ui.softwareBadge) report.failures.push('软件路径缺少「软件渲染 · 兼容模式」徽标');
if (!ui.retryButton) report.failures.push('软件路径缺少「尝试启用 GPU 渲染」按钮');
if (wui.softwareBadge) report.failures.push('WebGL 路径误显示软件渲染徽标');
if (ui.deadMessage || wui.deadMessage) report.failures.push('页面出现「3D 预览暂不可用 / 未启用 WebGL」提示');
if (ui.errorText || wui.errorText) report.failures.push('页面出现「3D结构生成失败」');
if (ui.chartLoading || wui.chartLoading) report.failures.push('页面出现「图表加载中」');
if (report.webgl.errors.length) report.failures.push('WebGL 路径控制台错误: ' + report.webgl.errors.slice(0, 2).join(' | '));
if (report.software.errors.length) report.failures.push('软件路径控制台错误: ' + report.software.errors.slice(0, 2).join(' | '));

report.verdict = report.failures.length === 0 ? 'PASS' : 'FAIL';
fs.writeFileSync(path.join(OUT_DIR, 'report.json'), JSON.stringify(report, null, 2));

// summary.md
const rows = report.comparisons.map((c) => {
  const w = report.webgl.shots[c.key], s = report.software.shots[c.key];
  return `| ${c.key} | ${w.inkBBoxPct.w}×${w.inkBBoxPct.h} | ${s.inkBBoxPct.w}×${s.inkBBoxPct.h} | ${c.histCosine} | ${w.highlightPct} / ${s.highlightPct} | ${w.edgeDensity} / ${s.edgeDensity} | ${w.meanLum} / ${s.meanLum} | ${w.colorBuckets} / ${s.colorBuckets} |`;
});
const md = `# 3D 分子查看器量化视觉回归

生成时间：${report.generatedAt}
结论：**${report.verdict}**
${report.failures.length ? '\n未达标项：\n' + report.failures.map((f) => `- ${f}`).join('\n') : '\n全部指标达标。\n'}

## 指标对照（WebGL 参考 / 软件兼容）

| 组合 | 墨迹包围盒(参考) | 墨迹包围盒(软件) | 直方图余弦 | 高光% | 边缘密度 | 平均亮度 | 颜色桶 |
|:--|:--|:--|:--|:--|:--|:--|:--|
${rows.join('\n')}

## 帧率（20 肽，327 原子，拖拽）
- WebGL：${report.webgl.fps.long ? `${report.webgl.fps.long.medianMs}ms / ~${report.webgl.fps.long.approxFps}fps (p95 ${report.webgl.fps.long.p95Ms}ms)` : '未测到'}
- 软件：${report.software.fps.long ? `${report.software.fps.long.medianMs}ms / ~${report.software.fps.long.approxFps}fps (p95 ${report.software.fps.long.p95Ms}ms)` : '未测到'}

## 结构断言
- 软件路径徽标/重试按钮：${ui.softwareBadge} / ${ui.retryButton}
- 死提示（3D 预览暂不可用）：${ui.deadMessage} / ${wui.deadMessage}
- 画布尺寸：${JSON.stringify(ui.canvas)} vs 容器 ${JSON.stringify(ui.container)}
- 控制台错误：WebGL ${report.webgl.errors.length} 条，软件 ${report.software.errors.length} 条
- 截图：_qa/art-*.png

## 专业交互（深开发门禁）
| 路径 | 自动旋转 | 复位 | 全屏 | 导出 | 图例 | 导出文件名 | 键盘旋转 |
|:--|:--|:--|:--|:--|:--|:--|:--|
| WebGL | ${report.webgl.structural.pro?.hasAutoRotate} | ${report.webgl.structural.pro?.hasReset} | ${report.webgl.structural.pro?.hasFullscreen} | ${report.webgl.structural.pro?.hasExport} | ${report.webgl.structural.pro?.hasLegend} | ${report.webgl.structural.exportDownload} | ${report.webgl.structural.keyboardChanged} |
| 软件 | ${report.software.structural.pro?.hasAutoRotate} | ${report.software.structural.pro?.hasReset} | ${report.software.structural.pro?.hasFullscreen} | ${report.software.structural.pro?.hasExport} | ${report.software.structural.pro?.hasLegend} | ${report.software.structural.exportDownload} | ${report.software.structural.keyboardChanged} |

## 球棍 vs 空间填充（体积差）
- WebGL：${(report.webgl.shots['long/space-filling']?.inkPct / (report.webgl.shots['long/ball-stick']?.inkPct || 1)).toFixed(2)}×
- 软件：${(report.software.shots['long/space-filling']?.inkPct / (report.software.shots['long/ball-stick']?.inkPct || 1)).toFixed(2)}×
`;
fs.writeFileSync(path.join(OUT_DIR, 'summary.md'), md);

console.log(md);
console.log('VERDICT: ' + report.verdict);
process.exit(report.verdict === 'PASS' ? 0 : 1);
