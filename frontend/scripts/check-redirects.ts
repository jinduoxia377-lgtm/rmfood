/**
 * 旧站 URL 重定向实测：node --experimental-strip-types scripts/check-redirects.ts
 *
 * 对 LEGACY_REDIRECTS 里的每条映射，真实访问旧路径，断言：
 *   1. 浏览器最终落在目标路径（不是 404、不是停在旧路径）；
 *   2. 目标页有且只有一个 h1（说明渲染的是真页面，不是兜底壳）。
 *
 * 这是唯一能证明「旧链接不会被送到 404」的检查，别只靠读代码。
 */
import { chromium } from '@playwright/test';
import { LEGACY_REDIRECTS } from '../src/config/legacyRedirects.ts';

const BASE = process.env.BASE ?? 'http://localhost:3000';

const browser = await chromium.launch();
let bad = 0;

for (const { from, to } of LEGACY_REDIRECTS) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  try {
    await page.goto(`${BASE}${from}`, { waitUntil: 'networkidle', timeout: 60000 });
    // 首页 hero 的 h1 出现晚于 networkidle（进场动画 / 懒加载区块），固定 sleep 会假阴性：
    // `/home → /` 曾因此在 h1 尚未挂载时就数出 0 个。改为等 h1 真正进 DOM，再留一帧落定。
    await page.locator('h1').first().waitFor({ state: 'attached', timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(300);
    const pathname = new URL(page.url()).pathname;
    const h1Count = await page.locator('h1').count();
    const h1 = await page.locator('h1').first().textContent();

    const problems: string[] = [];
    if (pathname !== to) problems.push(`落在 ${pathname}，期望 ${to}`);
    if (h1Count !== 1) problems.push(`h1 数量 = ${h1Count}`);
    if (/404|not found|页面不存在/i.test(h1 ?? '')) problems.push('目标页是 404');
    if (errors.length) problems.push(`运行时报错：${errors[0]}`);

    if (problems.length) {
      bad++;
      console.log(`FAIL ${from} → ${to} | ${problems.join('; ')}`);
    } else {
      console.log(`OK   ${from} → ${pathname} | h1="${(h1 ?? '').trim().slice(0, 28)}"`);
    }
  } catch (err) {
    bad++;
    console.log(`FAIL ${from} → ${to} | ${(err as Error).message}`);
  } finally {
    await context.close();
  }
}

await browser.close();
console.log(bad === 0 ? `ALL OK (${LEGACY_REDIRECTS.length} 条)` : `${bad} 条失败`);
process.exit(bad === 0 ? 0 : 1);
