/**
 * 标题结构抽查：新迁入的四页（/products、/quality、/partners、/contact）
 * 断言每个页面：恰好一个 h1；没有与 h1 文字重复的 h2；无标题层级跳级。
 */
import { chromium } from '@playwright/test';

const BASE = process.env.BASE ?? 'http://localhost:3000';
const ROUTES = ['/products', '/quality', '/partners', '/contact', '/about', '/en/about', '/de/about'];

const browser = await chromium.launch();
let bad = 0;

for (const route of ROUTES) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  await page.goto(`${BASE}${route}`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(800);

  const headings = await page.evaluate(() =>
    Array.from(document.querySelectorAll('h1,h2,h3,h4')).map((el) => ({
      level: Number(el.tagName.slice(1)),
      text: (el.textContent ?? '').replace(/\s+/g, ' ').trim(),
    })),
  );

  const h1s = headings.filter((h) => h.level === 1);
  const problems = [];
  if (h1s.length !== 1) problems.push(`h1 数量 = ${h1s.length}`);
  const h1Text = h1s[0]?.text ?? '';
  if (headings.some((h) => h.level === 2 && h.text === h1Text)) problems.push('h2 与 h1 文字重复');

  let prev = 1;
  for (const h of headings) {
    if (h.level > prev + 1) problems.push(`层级跳级 h${prev} → h${h.level}（${h.text}）`);
    prev = h.level;
  }

  if (problems.length) {
    bad++;
    console.log(`FAIL ${route} | ${problems.join('; ')}`);
  } else {
    console.log(`OK   ${route} | h1="${h1Text}" | h2=${headings.filter((h) => h.level === 2).length}`);
  }

  await context.close();
}

await browser.close();
console.log(bad === 0 ? 'ALL OK' : `${bad} page(s) failed`);
process.exit(bad === 0 ? 0 : 1);
