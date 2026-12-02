#!/usr/bin/env node
/* eslint-disable no-console */
/**
 * landing-contrast.mjs — /landing 落地页对比度护栏（设计审计 P3#9）
 *
 * 用 Playwright 加载构建产物（dist/），枚举全部文本节点的计算颜色 + 有效背景，
 * 计算 WCAG 2.1 对比度，断言：
 *   - 大字号（≥24px，或 ≥18.66px 且粗体）≥ 3:1
 *   - 其余正文/小字 ≥ 4.5:1
 * 亮色与暗色两种模式分别审计；发现对比不足即以非零退出阻断。
 *
 * 用法：npm run build && npm run guard:contrast
 * 依赖：@playwright/test（devDependencies）。
 */
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.resolve(__dirname, '..');
const DIST = path.join(FRONTEND, 'dist');
const PORT = 4176;
const BASE = `http://localhost:${PORT}`;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon',
};

function startStaticServer() {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      let filePath = path.join(DIST, urlPath);
      if (!existsSync(filePath) || urlPath.endsWith('/')) filePath = path.join(DIST, urlPath === '/' ? 'index.html' : path.join(urlPath, 'index.html'));
      if (!existsSync(filePath)) filePath = path.join(DIST, 'index.html');
      res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
      res.end(readFileSync(filePath));
    });
    server.listen(PORT, () => resolve(server));
  });
}

// ── 颜色解析（支持 rgb/rgba/color(srgb)/color(srgb-linear)/oklab）──
function clamp01(v) { return Math.max(0, Math.min(1, v)); }
function toGamma(u) { return u <= 0.0031308 ? 12.92 * u : 1.055 * Math.pow(u, 1 / 2.4) - 0.055; }
function toLinear(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }

function parseColor(str) {
  if (!str) return { r: 255, g: 255, b: 255, a: 0 };
  const s = str.trim().toLowerCase();
  if (s === 'transparent' || s === 'rgba(0, 0, 0, 0)') return { r: 0, g: 0, b: 0, a: 0 };
  // oklab(...)
  const okl = s.match(/^oklab\(\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)$/);
  if (okl) {
    const L = +okl[1], a = +okl[2], b = +okl[3], alpha = okl[4] ? +okl[4] : 1;
    const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
    const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
    const s_ = L - 0.0894841775 * a - 1.2914855480 * b;
    const l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_;
    const r = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    const b2 = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
    return { r: clamp01(toGamma(clamp01(r))), g: clamp01(toGamma(clamp01(g))), b: clamp01(toGamma(clamp01(b))), a: alpha };
  }
  // color(srgb-linear ...)
  const cl = s.match(/^color\(\s*srgb-linear\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)$/);
  if (cl) return { r: clamp01(toGamma(+cl[1])), g: clamp01(toGamma(+cl[2])), b: clamp01(toGamma(+cl[3])), a: cl[4] ? +cl[4] : 1 };
  // color(srgb ...)
  const cs = s.match(/^color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)$/);
  if (cs) return { r: clamp01(+cs[1]), g: clamp01(+cs[2]), b: clamp01(+cs[3]), a: cs[4] ? +cs[4] : 1 };
  // rgb()/rgba()
  const rgb = s.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+))?\s*\)$/);
  if (rgb) return { r: +rgb[1] / 255, g: +rgb[2] / 255, b: +rgb[3] / 255, a: rgb[4] !== undefined ? +rgb[4] : 1 };
  // fallback：假定为已解析的 rgb()/hex 之外，返回白底
  return { r: 255, g: 255, b: 255, a: 1 };
}

function over(bottom, top) {
  const a = top.a + bottom.a * (1 - top.a);
  if (a === 0) return { r: 0, g: 0, b: 0, a: 0 };
  return {
    r: (top.r * top.a + bottom.r * bottom.a * (1 - top.a)) / a,
    g: (top.g * top.a + bottom.g * bottom.a * (1 - top.a)) / a,
    b: (top.b * top.a + bottom.b * bottom.a * (1 - top.a)) / a,
    a,
  };
}

function relLuminance({ r, g, b }) {
  const L = [r, g, b].map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return 0.2126 * L[0] + 0.7152 * L[1] + 0.0722 * L[2];
}
function contrast(c1, c2) {
  const l1 = relLuminance(c1), l2 = relLuminance(c2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

// ── 主审计 ──
async function auditPage(page, mode) {
  // 滚动挂载全部懒加载 section
  await page.evaluate(async () => {
    for (let y = 0; y <= document.body.scrollHeight; y += 400) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 130)); }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(1200);

  const samples = await page.evaluate(() => {
    const isTextNode = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim() !== '');
    const out = [];
    const els = [...document.querySelectorAll('#main-content *, footer *')].filter((el) => {
      if (['STYLE', 'SCRIPT', 'NOSCRIPT', 'TEMPLATE', 'CODE'].includes(el.tagName)) return false;
      if (el.closest('[hidden]')) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
      return isTextNode(el);
    });
    for (const el of els) {
      const cs = getComputedStyle(el);
      const t = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join('').replace(/\s+/g, ' ').slice(0, 34);
      if (!t) continue;
      // 背景链（根 → 元素，含 alpha 与是否渐变），交给 Node 端合成
      const chain = [];
      let cur = el;
      while (cur && cur !== document.documentElement) {
        const c = getComputedStyle(cur);
        chain.unshift({ bg: c.backgroundColor, img: c.backgroundImage !== 'none' });
        cur = cur.parentElement;
      }
      chain.unshift({ bg: getComputedStyle(document.documentElement).backgroundColor, img: false });
      out.push({
        text: t, color: cs.color, bgChain: chain, fs: parseFloat(cs.fontSize), fw: parseInt(cs.fontWeight, 10),
        sec: (el.closest('section[id]') || {}).id || 'root',
      });
    }
    return out;
  });

  const fails = [];
  let pass = 0;
  let skipped = 0;
  const seen = new Set();
  for (const s of samples) {
    // 跳过渐变/图片背景（如头像渐变、彩色统计），无法可靠计算对比度
    if (s.bgChain.some((c) => c.img)) { skipped++; continue; }
    let acc = { r: 1, g: 1, b: 1, a: 1 }; // 白底兜底
    for (const bg of s.bgChain) acc = over(acc, parseColor(bg.bg));
    const fg = parseColor(s.color);
    const ratio = contrast(fg, acc);
    const large = s.fs >= 24 || (s.fs >= 18.66 && s.fw >= 700);
    const need = large ? 3 : 4.5;
    const key = [s.sec, s.text, Math.round(ratio * 10)].join('|');
    if (ratio + 0.01 < need) {
      if (seen.has(key)) continue; // 去重
      seen.add(key);
      fails.push({ ...s, ratio, need, fg });
    } else {
      pass++;
    }
  }
  return { fails, pass, total: samples.length, skipped };
}

async function main() {
  if (!existsSync(path.join(DIST, 'index.html'))) throw new Error('dist/ 未构建，请先运行 `npm run build`');
  const server = await startStaticServer();
  let allFails = [];
  try {
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(`${BASE}/landing`, { waitUntil: 'networkidle', timeout: 45000 });
    console.log('═══ /landing 对比度护栏 ═══');
    for (const mode of ['light', 'dark']) {
      await page.evaluate((m) => { document.documentElement.classList.toggle('dark', m === 'dark'); }, mode);
      await page.waitForTimeout(300);
      const r = await auditPage(page, mode);
      console.log(`\n[${mode === 'dark' ? '暗色' : '亮色'}] 采样 ${r.total} · 通过 ${r.pass} · 失败 ${r.fails.length} · 跳过渐变 ${r.skipped}`);
      for (const f of r.fails) {
        console.error(`  ✗ ${f.sec} ${f.text} — ${f.fs}px/${f.fw} 对比 ${f.ratio.toFixed(2)}:1 < ${f.need}:1（fg ${f.color}）`);
      }
      allFails = allFails.concat(r.fails);
    }
    await browser.close();
  } finally {
    server.close();
  }
  if (allFails.length) {
    console.error(`\n❌ 对比度护栏未通过：${allFails.length} 处不足。`);
    process.exit(1);
  }
  console.log('\n✅ 对比度护栏全部通过（正文 ≥4.5:1 / 大字号 ≥3:1）。');
}

main().catch((e) => { console.error('[contrast] 失败:', e.message); process.exit(1); });
