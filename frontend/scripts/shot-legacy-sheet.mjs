/**
 * 生成旧站图片联络表（contact sheet），用于一次性目视核对标定是否可信。
 * 用法：node scripts/shot-legacy-sheet.mjs <outName> <relativeDir...>
 * 例：node scripts/shot-legacy-sheet.mjs certs certifications
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const [outName = 'sheet', ...dirs] = process.argv.slice(2);
const PUBLIC = path.resolve('public');
const TMP = path.join(PUBLIC, '__sheet.html');

const files = [];
for (const dir of dirs) {
  const abs = path.join(PUBLIC, 'legacy', 'rhein-molekul', dir);
  if (!fs.existsSync(abs)) continue;
  for (const f of fs.readdirSync(abs)) {
    if (/\.(png|jpe?g|webp)$/i.test(f)) files.push({ dir, file: f });
  }
}

const cells = files
  .map(
    ({ dir, file }) => `
    <figure>
      <img src="/legacy/rhein-molekul/${dir}/${file}" alt="${file}" />
      <figcaption><b>${file}</b></figcaption>
    </figure>`,
  )
  .join('');

fs.writeFileSync(
  TMP,
  `<!doctype html><meta charset="utf-8"><style>
  body{margin:0;background:#fff;font:13px/1.4 system-ui,sans-serif;color:#111}
  main{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;padding:14px}
  figure{margin:0;border:1px solid #ddd;border-radius:8px;padding:8px}
  img{width:100%;height:190px;object-fit:contain;background:#fafafa;display:block}
  figcaption{margin-top:6px;word-break:break-all}
  </style><main>${cells}</main>`,
);

const OUT = path.resolve('..', 'docs', 'legacy-site', 'rhein-molekul', 'screenshots');
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
await page.goto('http://localhost:3000/__sheet.html', { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(800);
const file = path.join(OUT, `${outName}.png`);
await page.screenshot({ path: file, fullPage: true });
console.log(`OK ${file} (${files.length} images)`);
await browser.close();
fs.unlinkSync(TMP);
