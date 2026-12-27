import { chromium } from '@playwright/test';

const BASE = 'https://rmfood.cn';
const targets = [
  '/products', '/quality', '/partners', '/contact', '/about',
  '/en/products', '/de/products', '/en/quality', '/de/partners', '/en/contact', '/de/about',
  '/products/soy-peptide',
];

const browser = await chromium.launch();
let fails = 0;

for (const path of targets) {
  // 每页独立 context：否则上一页写入 localStorage 的语言偏好会串到下一页
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  const bad = [];
  page.on('response', (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url().replace(BASE, '')}`); });
  try {
    const resp = await page.goto(BASE + path, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForSelector('h1', { timeout: 20000 });
    await page.waitForTimeout(1500);
    const finalUrl = page.url();
    const title = await page.title();
    const h1 = ((await page.locator('h1').first().textContent()) || '').trim();
    const root = await page.locator('#root').count();
    const ok = resp.status() < 400 && h1.length > 0 && root > 0;
    if (!ok) fails++;
    console.log(`${ok ? 'OK  ' : 'FAIL'} ${path} -> ${finalUrl.replace(BASE, '')} [${resp.status()}] title="${title}" h1="${h1}" root=${root}`);
    if (bad.length) console.log('     4xx/5xx: ' + [...new Set(bad)].slice(0, 4).join(' | '));
  } catch (e) {
    fails++;
    console.log(`FAIL ${path} EXCEPTION ${e.message.slice(0, 140)}`);
    if (bad.length) console.log('     4xx/5xx: ' + [...new Set(bad)].slice(0, 4).join(' | '));
  }
  await ctx.close();
}

console.log(`\n结果: ${targets.length - fails}/${targets.length} 通过, 失败 ${fails}`);
await browser.close();
process.exit(fails ? 1 : 0);
