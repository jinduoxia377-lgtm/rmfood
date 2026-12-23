#!/usr/bin/env node
/* eslint-disable no-console */
/**
 * prerender-landing.mjs — /landing 落地页预渲染 → landing-static 单一来源生成器
 *
 * 作用：Vite SPA 构建后，用 Playwright 渲染 /landing，产出静态 HTML 快照，
 *       覆盖 landing-static/index.html（生产 nginx 直接吐它的发布面），
 *       供不支持 JS 的爬虫/环境使用（含 SEO meta、canonical、JSON-LD、首屏内容）。
 *
 * 用法（先 build 再 prerender）：
 *   npm run build && npm run prerender:landing
 *
 * 流程：
 *   1. 用 Node 内置 http 静态服务 dist/（无子进程，跨平台稳定）
 *   2. Playwright 打开 /landing，滚动到底触发所有懒加载 section
 *   3. 捕获完整渲染 HTML
 *   4. 后处理：
 *      a. 剥除 React bundle 引用（<script src="/assets/...">、<link href="/assets/...">）
 *         —— 静态页是死 HTML，加载 React bundle 会二次接管 / 404。
 *      b. 回补 #compliance-notice 医疗免责区块（React 页无此 section，YMYL 硬合规）。
 *      c. 补 <script src="/landing-static/landing.js" defer> 登录态探测（React dump 无）。
 *   5. 备份现有 landing-static/index.html → index.html.pre-prerender.bak（防覆盖成品）
 *   6. 写入 landing-static/index.html，关闭静态服务
 *
 * 可配置（环境变量）：
 *   PRERENDER_PORT  静态服务端口（默认 4174）
 *   PRERENDER_OUT   输出路径（默认 <frontend>/landing-static/index.html）
 *
 * 依赖：@playwright/test（devDependencies 已含）。
 */
import { createServer } from 'node:http';
import { readFileSync, existsSync, writeFileSync, copyFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.resolve(__dirname, '..');
const DIST = path.join(FRONTEND, 'dist');
const STATIC_DIR = path.join(FRONTEND, 'landing-static');
const OUT = process.env.PRERENDER_OUT
  ? path.resolve(process.env.PRERENDER_OUT)
  : path.join(STATIC_DIR, 'index.html');
const BACKUP = OUT + '.pre-prerender.bak';
const PORT = Number(process.env.PRERENDER_PORT ?? 4174);
const BASE = `http://localhost:${PORT}`;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

/**
 * 医疗免责（YMYL 硬合规）固定尾巴 —— 与手写静态页 #compliance-notice 逐字一致。
 * React 渲染的 /landing 无此 section；作为发布面必须常驻，故内置为常量。
 * 守协议 https://rmfood.cn（页脚）、不改文案。
 */
const COMPLIANCE_NOTICE = `    <!-- 医疗免责（YMYL 硬合规：发布方 + 日期） -->
    <section id="compliance-notice">
      <h2>医疗免责声明（重要）</h2>
      <div class="notice">
        <p><strong>本平台不提供医疗建议。</strong>平台内容为药食同源辅助调理参考，<strong>不能替代医师诊断与治疗</strong>。若您有健康问题或正在服药，请先咨询专业医师或注册营养师。功效表述遵循「现有研究表明可能具有……潜力」的循证口径，不作绝对化疗效声明。</p>
      </div>
      <p class="muted">发布方：莱茵（厦门）分子生物科技有限公司 · 最近更新：2026-11-27</p>
    </section>`;

/** 登录态探测脚本（已登录访客跳 /dashboard；AI 抓取器不执行 JS，不受影响）。
 *  路径必须是 /landing-static/landing.js —— 匹配 Dockerfile 拷贝位置。 */
const LANDING_JS = `<script src="/landing-static/landing.js" defer></script>`;

function startStaticServer() {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      // SPA 回退：非静态资源请求回退到 index.html
      let filePath = path.join(DIST, urlPath);
      if (!existsSync(filePath) || urlPath.endsWith('/')) {
        filePath = path.join(DIST, urlPath === '/' ? 'index.html' : path.join(urlPath, 'index.html'));
      }
      if (!existsSync(filePath)) filePath = path.join(DIST, 'index.html');
      const ext = path.extname(filePath);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      res.end(readFileSync(filePath));
    });
    server.listen(PORT, () => resolve(server));
  });
}

/**
 * 剥除 React bundle 引用（任何 src/href 指向含 /assets/ 的 script/link 标签）：
 *   - <script src="/assets/xxx.js"></script>（含中间内容，避免残留空标签）
 *   - <link href="/assets/xxx.css" ...>
 *   - 绝对 URL 形式同样剥除：<link rel="modulepreload" href="http://localhost:4174/assets/xxx.js">
 *     （Playwright dump 出的 modulepreload 带 host 前缀，仅匹配相对 /assets/ 会漏掉，
 *       生产环境会向该 host 发起预加载请求并失败 → 死链/性能噪声）
 * href 引号的值为任意 host 前缀 + assets/（"任意字符 assets/" 同时覆盖
 * 相对 "/assets/..." 与绝对 "http://host/assets/..."）。
 * 静态页是死 HTML，加载 React bundle 会二次接管或 404。
 */
function stripAssetBundles(html) {
  return html
    .replace(/<script\b[^>]*\bsrc="[^"]*assets\/[^"]*"[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<link\b[^>]*\bhref="[^"]*assets\/[^"]*"[^>]*>/gi, '');
}

/** 在 </body> 前注入 compliance-notice + landing.js（幂等：已存在则不重复）。 */
function injectTail(html) {
  let next = html;
  // 回补 #compliance-notice（若无则插入）
  if (!next.includes('id="compliance-notice"')) {
    next = next.replace('</body>', `${COMPLIANCE_NOTICE}\n  </body>`);
  }
  // 补 landing.js（若 dump 未含）
  if (!next.includes('/landing-static/landing.js')) {
    next = next.replace('</body>', `  ${LANDING_JS}\n  </body>`);
  }
  return next;
}

async function main() {
  if (!existsSync(path.join(DIST, 'index.html'))) {
    throw new Error('dist/ 未构建，请先运行 `npm run build`');
  }
  console.log('[prerender] 启动静态服务…');
  const server = await startStaticServer();

  try {
    console.log('[prerender] 渲染 /landing…');
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(`${BASE}/landing`, { waitUntil: 'networkidle', timeout: 45000 });
    // 滚动到底触发所有懒加载 section（慢速停留，确保 IntersectionObserver 触发）
    await page.evaluate(async () => {
      const step = 400;
      for (let y = 0; y <= document.body.scrollHeight; y += step) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 180));
      }
      // 最后停在底部，等待懒加载内容渲染完成
      window.scrollTo(0, document.body.scrollHeight);
      await new Promise((r) => setTimeout(r, 2500));
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(1500);
    const rawHtml = await page.content();
    await browser.close();

    // 后处理：剥 bundle → 注入 compliance-notice + landing.js
    let html = stripAssetBundles(rawHtml);
    html = injectTail(html);

    // 备份现有成品，防覆盖刚同步好的发布面
    if (existsSync(OUT)) {
      copyFileSync(OUT, BACKUP);
      console.log(`[prerender] 已备份现有成品 → ${BACKUP}`);
    }

    writeFileSync(OUT, html, 'utf8');
    console.log(`[prerender] ✅ 已写入 ${OUT}（${(html.length / 1024).toFixed(1)} KB）`);
  } finally {
    server.close();
  }
}

main().catch((e) => {
  console.error('[prerender] 失败:', e.message);
  process.exit(1);
});
