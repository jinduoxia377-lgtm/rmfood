/**
 * verify-prerender-hydration.mjs — 验证预渲染正文在 React 挂载后不会与真实内容重复
 *
 * 为什么必须验
 * ────────────
 * 预渲染把静态正文塞进 `<div id="root">`。如果 React 挂载时**没有**清空这个容器，
 * 用户就会看到两份正文（一份旧的静态、一份新的组件渲染），SEO 上也会被判定为
 * 内容堆砌。本脚本用真实浏览器验证：挂载后 `#root` 内的 `[data-prerendered]`
 * 必须消失，且可见 `<h1>` 恰好一个。
 *
 * 做法
 * ────
 * 自带一个极简静态服务器托管 `dist/`（含 SPA 回退），不依赖 vite preview，
 * 也不引入新依赖；用项目已有的 @playwright/test 驱动 chromium。
 *
 * 用法：node scripts/verify-prerender-hydration.mjs
 */
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(HERE, '..', 'dist');
// 端口由系统分配（listen 0）：原先写死 4789，紧接着其它构建/校验步骤运行时
// 上一轮的静态服务可能还占着该端口，导致本脚本偶发整体失败（实测出现过一次
// 「紧接 npm run build 之后跑 → FAIL，单独再跑 → 15/15 PASS」）。
const PORT = 0;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

/** 静态服务：先找精确文件，再找 `<path>/index.html`，最后回退 dist/index.html（SPA）。 */
function startServer() {
  const server = createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url ?? '/').split('?')[0]);
    const candidates = [
      path.join(DIST, urlPath),
      path.join(DIST, urlPath, 'index.html'),
    ];
    let file = candidates.find((c) => existsSync(c) && statSync(c).isFile());
    if (!file) file = path.join(DIST, 'index.html');
    if (!existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, { 'content-type': MIME[ext] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  return new Promise((resolve) =>
    server.listen(PORT, '127.0.0.1', () => resolve({ server, port: server.address().port })),
  );
}

const LANGS = [
  { prefix: '', code: 'zh-CN' },
  { prefix: '/en', code: 'en-US' },
  { prefix: '/de', code: 'de-DE' },
];
const SLUGS = ['products', 'quality', 'partners', 'contact', 'about'];

const { server, port } = await startServer();
const browser = await chromium.launch();
const failures = [];
let checked = 0;

try {
  for (const lang of LANGS) {
    for (const slug of SLUGS) {
      const route = `${lang.prefix}/${slug}`;
      const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
      const page = await context.newPage();
      try {
        await page.goto(`http://127.0.0.1:${port}${route}`, {
          waitUntil: 'networkidle',
          timeout: 60000,
        });
        await page.waitForTimeout(900);

        const probe = await page.evaluate(() => ({
          // 预渲染块残留在 #root 内 = 重复正文
          leftover: document.querySelector('#root [data-prerendered]') !== null,
          // 可见 h1 数量（noscript 不渲染，所以这里就是真实正文标题数）
          h1Count: document.querySelectorAll('h1').length,
          h1Text: (document.querySelector('h1')?.textContent ?? '').trim(),
          rootChildren: document.querySelector('#root')?.children.length ?? 0,
          title: document.title,
        }));

        checked++;
        if (probe.leftover) failures.push(`${route}: #root 内仍残留 [data-prerendered]，正文会重复`);
        if (probe.h1Count !== 1) failures.push(`${route}: 可见 h1 数量应为 1，实际 ${probe.h1Count}`);
        if (!probe.h1Text) failures.push(`${route}: h1 文本为空`);
        if (probe.rootChildren === 0) failures.push(`${route}: #root 为空，React 可能没挂载`);
        if (!probe.title) failures.push(`${route}: document.title 为空`);

        console.log(
          `  ${route.padEnd(16)} leftover=${probe.leftover} h1=${probe.h1Count} rootChildren=${probe.rootChildren} title="${probe.title}"`,
        );
      } catch (e) {
        failures.push(`${route}: 访问失败 ${e.message}`);
      } finally {
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
  await new Promise((r) => server.close(r));
}

console.log(`\n检查 ${checked} 条路由，失败 ${failures.length} 项`);
if (failures.length) {
  for (const f of failures) console.log('  ❌ ' + f);
  process.exit(1);
}
console.log('✅ 预渲染正文在挂载后全部被 React 接管，无重复');
