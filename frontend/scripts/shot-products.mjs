/**
 * 视觉走查截图：/products 列表与详情、en/de 变体。
 * 用法：node scripts/shot-products.mjs [baseUrl]
 * 产出：docs/legacy-site/rhein-molekul/screenshots/*.png
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.argv[2] ?? 'http://localhost:3000';
const OUT = path.resolve('..', 'docs', 'legacy-site', 'rhein-molekul', 'screenshots');
fs.mkdirSync(OUT, { recursive: true });

const targets = [
  ['/products', 'products-zh-1440'],
  ['/products/soy-peptide', 'product-soy-zh-1440'],
  ['/en/products', 'products-en-1440'],
  ['/de/products', 'products-de-1440'],
  ['/quality', 'quality-zh-1440'],
  ['/en/quality', 'quality-en-1440'],
  ['/de/quality', 'quality-de-1440'],
  ['/partners', 'partners-zh-1440'],
  ['/contact', 'contact-zh-1440'],
  ['/en/partners', 'partners-en-1440'],
  ['/de/contact', 'contact-de-1440'],
];

const browser = await chromium.launch();

for (const [route, name] of targets) {
  // 每个目标用独立 context：否则上一个页面的语言偏好（localStorage）会带过来，
  // 中文页会被渲染成德文，测出来的就不是 URL 决定语言的行为。
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const url = `${BASE}${route}`;
  try {
    await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(1500);
    const file = path.join(OUT, `${name}.png`);
    await page.screenshot({ path: file, fullPage: false });
    const title = await page.title();
    const h1 = await page.locator('h1').first().textContent();
    console.log(`OK ${route} | title="${title}" | h1="${(h1 ?? '').trim()}"`);
  } catch (err) {
    console.log(`FAIL ${route} | ${err.message}`);
  } finally {
    await context.close();
  }
}

await browser.close();
