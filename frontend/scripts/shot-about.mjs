/**
 * 基线/复检截图：node scripts/shot-about.mjs <输出名> [路由]
 * 默认截 /about 的整页长图，用于重构前后像素比对。
 */
import { chromium } from '@playwright/test';
import path from 'node:path';

const OUT = 'D:\\RMFOODFP\\docs\\legacy-site\\rhein-molekul\\screenshots';
const name = process.argv[2] ?? 'about-baseline-1440';
const route = process.argv[3] ?? '/about';
const BASE = process.env.BASE ?? 'http://localhost:3000';

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();

await page.goto(`${BASE}${route}`, { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(2500);
const height = await page.evaluate(() => document.body.scrollHeight);
await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });
const h1 = await page.locator('h1').first().textContent();
console.log(`saved ${name}.png | height=${height} | h1="${(h1 ?? '').trim()}"`);

await browser.close();
