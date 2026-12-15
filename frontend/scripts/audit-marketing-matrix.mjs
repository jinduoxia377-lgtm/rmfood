#!/usr/bin/env node
/**
 * audit-marketing-matrix.mjs — 营销站全矩阵视觉/可访问性回归
 *
 * 为什么常驻：本项目的营销页由「多套并行 CSS 系统 + 三语 + 双主题 + 三个断点」共同决定，
 * 单看某条规则极易误判（此前三轮专家审计合计 8 条结论被实测推翻）。
 * 该脚本提供一台可复现的尺子：改完任何营销面样式后跑一次，看问题数是否下降。
 *
 * 用法：
 *   node scripts/audit-marketing-matrix.mjs            # 全矩阵（约 15 分钟）
 *   node scripts/audit-marketing-matrix.mjs --quick    # 仅 1440 亮色（约 2 分钟）
 *
 * 覆盖：3 语 × 6/7 路由 × 3 视口 × 2 主题 = 114 组合
 *
 * 已内置的三条判据纪律（都是踩过的坑）：
 *   1. 横向溢出只认**文档级** scrollWidth > clientWidth。
 *      元素级 right > clientWidth 会把被 overflow:clip 裁剪的装饰层误报成 bug。
 *   2. CJK 孤字必须**逐字符**建 Range 再按行聚合。
 *      对整段建一个 Range 时 getClientRects() 返回「每行一个矩形」，
 *      于是「末行矩形数 === 1」恒成立，会把所有多行段落误判为孤字。
 *   3. /landing 只在 zh 下测。/en/landing 与 /de/landing 是过渡重定向，
 *      测它们等于拿首页数据冒充 landing。
 */
import { chromium } from '@playwright/test';

const QUICK = process.argv.includes('--quick');

const ROUTES = ['', 'platform', 'data', 'innovation', 'stories', 'about-platform', 'landing'];
const routesFor = (loc) => ROUTES.filter((r) => r !== 'landing' || loc === '');
const VPS = QUICK ? [[1440, 900]] : [[1440, 900], [1024, 768], [390, 844]];
const LOCALES = ['', 'en/', 'de/'];
const THEMES = QUICK ? [false] : [false, true];
const BASE = process.env.AUDIT_BASE || 'http://localhost:3000';

const b = await chromium.launch();
const problems = [];
let combos = 0;

for (const loc of LOCALES) {
  for (const route of routesFor(loc)) {
    for (const [w, h] of VPS) {
      for (const dark of THEMES) {
        combos++;
        const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
        const tag = `${loc || 'zh'}/${route || 'home'}@${w}${dark ? '-dark' : ''}`;
        try {
          await p.goto(`${BASE}/${loc}${route}`, { waitUntil: 'networkidle', timeout: 45000 });
          await p.waitForTimeout(1700);
          if (dark) {
            await p.evaluate(() => {
              const el = document.documentElement;
              el.setAttribute('data-theme', 'dark-default');
              el.classList.add('dark');
            });
            await p.waitForTimeout(700);
          }
          await p.evaluate(async () => {
            for (let y = 0; y < document.body.scrollHeight; y += 800) {
              window.scrollTo(0, y);
              await new Promise((r) => setTimeout(r, 40));
            }
            window.scrollTo(0, 0);
          });
          await p.waitForTimeout(500);

          const res = await p.evaluate(() => {
            const out = [];
            const vis = (el) => {
              const r = el.getBoundingClientRect();
              const c = getComputedStyle(el);
              return r.width > 0 && r.height > 0 && c.visibility !== 'hidden' && c.display !== 'none';
            };

            // 1) 文档级横向溢出
            const de = document.documentElement;
            if (de.scrollWidth > de.clientWidth + 2) out.push(`H-OVERFLOW-DOC ${de.scrollWidth}>${de.clientWidth}`);

            // 2) 标题字号下限
            for (const el of document.querySelectorAll('h1, h2, h3')) {
              if (!vis(el)) continue;
              const fs = parseFloat(getComputedStyle(el).fontSize);
              const tg = el.tagName;
              if (tg === 'H1' && fs < 28) out.push(`H1-SMALL ${fs}px`);
              if (tg === 'H2' && fs < 22) out.push(`H2-SMALL ${fs}px`);
              if (tg === 'H3' && fs < 18) out.push(`H3-SMALL ${fs}px`);
            }

            // 3) CJK 负字距（中文方字不应为负）
            for (const el of document.querySelectorAll('h1, h2, h3, p, span, a, li')) {
              if (!vis(el) || el.children.length > 0) continue;
              const txt = el.textContent || '';
              if (!/[\u4e00-\u9fff]/.test(txt)) continue;
              const ls = parseFloat(getComputedStyle(el).letterSpacing);
              if (!isNaN(ls) && ls < -0.05) out.push(`CJK-NEG-TRACK ${ls}px "${txt.trim().slice(0, 10)}"`);
            }

            // 4) 可聚焦元素可访问名称
            for (const el of document.querySelectorAll('a[href], button')) {
              if (!vis(el)) continue;
              const name = (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || '').trim();
              if (!name) out.push(`NO-ACC-NAME ${el.tagName.toLowerCase()}`);
            }

            // 5) ARIA 悬空引用
            for (const attr of ['aria-controls', 'aria-labelledby', 'aria-describedby']) {
              for (const el of document.querySelectorAll(`[${attr}]`)) {
                for (const id of (el.getAttribute(attr) || '').split(/\s+/).filter(Boolean)) {
                  if (!document.getElementById(id)) out.push(`DANGLING ${attr}=${id}`);
                }
              }
            }

            // 6) 图片 alt
            for (const img of document.querySelectorAll('img')) {
              if (img.getAttribute('alt') === null) out.push(`IMG-NO-ALT ${img.src.split('/').pop()}`);
            }

            // 7) CJK 孤字（逐字符测量）
            const lineChars = (el) => {
              const node = [...el.childNodes].find((x) => x.nodeType === 3 && x.textContent.trim());
              if (!node) return null;
              const txt = node.textContent;
              const rows = new Map();
              for (let i = 0; i < txt.length; i++) {
                if (!txt[i].trim()) continue;
                const rg = document.createRange();
                rg.setStart(node, i);
                rg.setEnd(node, i + 1);
                const rc = rg.getBoundingClientRect();
                if (rc.width === 0) continue;
                const k = Math.round(rc.top / 6) * 6;
                rows.set(k, (rows.get(k) || 0) + 1);
              }
              return [...rows.values()];
            };
            for (const el of document.querySelectorAll('p, .hp-lead, .hp-kpi-desc')) {
              if (!vis(el) || el.children.length > 0) continue;
              const txt = (el.textContent || '').trim();
              if (txt.length < 24 || !/[\u4e00-\u9fff]/.test(txt)) continue;
              const lc = lineChars(el);
              if (!lc || lc.length < 2) continue;
              const lastN = lc[lc.length - 1];
              if (lastN <= 2) out.push(`WIDOW-${lastN}CHAR "${txt.slice(0, 12)}…" (${txt.length}字/${lc.length}行 ${JSON.stringify(lc)})`);
            }

            return [...new Set(out)];
          });

          res.forEach((x) => problems.push(`${tag} :: ${x}`));
        } catch (e) {
          problems.push(`${tag} :: LOAD-FAIL ${String(e).slice(0, 80)}`);
        }
        await p.context().close();
      }
    }
  }
}

await b.close();

console.log(`\n=== ${combos} 组合，${problems.length} 个问题 ===`);
const grouped = {};
for (const p of problems) {
  const [tag, msg] = p.split(' :: ');
  const k = msg
    .replace(/\s+\d.*$/, '')
    .replace(/\s+"[^"]*"?.*$/, '')
    .trim();
  (grouped[k] ||= []).push(tag);
}
const entries = Object.entries(grouped).sort((a, c) => c[1].length - a[1].length);
for (const [k, v] of entries) console.log(`[${String(v.length).padStart(3)}] ${k}\n      e.g. ${v.slice(0, 3).join(' | ')}`);

console.log(`
已知且经复核的非缺陷（不要重复调查）：
  · H3-SMALL  —— 页脚栏目标题为惯例小字；landing 卡片题为 18px，均非离刻度缺陷
  · WIDOW-2CHAR —— 仅见于 390px；手机物理宽度做不到中文 25 字/行
`);
process.exit(problems.some((p) => /CJK-NEG-TRACK|DANGLING|NO-ACC-NAME|IMG-NO-ALT|H-OVERFLOW-DOC|LOAD-FAIL|H1-SMALL|H2-SMALL/.test(p)) ? 1 : 0);
