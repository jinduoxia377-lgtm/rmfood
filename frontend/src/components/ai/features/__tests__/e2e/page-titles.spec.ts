/**
 * 页面标题（document.title）端到端用例
 *
 * 覆盖改造前最典型的三类故障：
 *   1. 应用页 / 认证页标签页恒为静态站点标题（52 条路由零标题）；
 *   2. 营销 section 页标题是长营销句、与静态预渲染 HTML 不一致；
 *   3. SPA 从公开页跳到登录页后，上一页的 canonical 仍留在 <head>（实测 /docs → /login）。
 *
 * 运行：npx playwright test page-titles（需要 dev server 已起在 localhost:3000）
 * 放在此目录是因为 playwright.config.ts 的 testDir 固定在这里（不另起配置）。
 */
import { expect, test } from '@playwright/test';

/** 静态公开页：{路径, 期望标题} */
const PUBLIC_TITLES: Array<{ path: string; title: string }> = [
  { path: '/', title: '莱茵分子 — 药食同源 AI 配方研发平台' },
  { path: '/docs', title: '帮助文档 · 莱茵分子' },
  { path: '/faqs', title: '常见问题 · 莱茵分子' },
  { path: '/api-docs', title: 'API 参考 · 莱茵分子' },
  { path: '/about', title: '公司简介 · 莱茵分子' },
  { path: '/careers', title: '加入我们 · 莱茵分子' },
  { path: '/privacy', title: '隐私政策 · 莱茵分子' },
  { path: '/terms', title: '服务条款 · 莱茵分子' },
  { path: '/platform', title: '平台能力 · 莱茵分子' },
  { path: '/innovation', title: '研发创新 · 莱茵分子' },
  { path: '/data', title: '数据底座 · 莱茵分子' },
  { path: '/stories', title: '应用案例 · 莱茵分子' },
  { path: '/about-platform', title: '关于平台 · 莱茵分子' },
  { path: '/login', title: '登录 · 莱茵分子' },
  { path: '/forgot-password', title: '找回密码 · 莱茵分子' },
  { path: '/404', title: '页面未找到 · 莱茵分子' },
];

test.describe('页面标题', () => {
  for (const { path, title } of PUBLIC_TITLES) {
    test(`${path} → ${title}`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveTitle(title, { timeout: 20000 });
    });
  }

  test('英文页标题跟随界面语言', async ({ page }) => {
    await page.goto('/en/platform');
    await expect(page).toHaveTitle('Platform · RMFOOD', { timeout: 20000 });
  });

  test('德文页标题跟随界面语言', async ({ page }) => {
    await page.goto('/de/platform');
    await expect(page).toHaveTitle('Plattform · RMFOOD', { timeout: 20000 });
  });

  test('未知路径落到公开 404（不再被 AuthGuard 弹到登录页）', async ({ page }) => {
    await page.goto('/unknown-route-xyz');
    await expect(page).toHaveURL(/\/404$/, { timeout: 20000 });
    await expect(page).toHaveTitle('页面未找到 · 莱茵分子');
  });

  test('SPA 跳转后标题、robots 与 canonical 同步更新（/docs → /login）', async ({ page }) => {
    await page.goto('/docs');
    await expect(page).toHaveTitle('帮助文档 · 莱茵分子');

    const canonical = page.locator('link[rel="canonical"]');
    await expect(canonical).toHaveAttribute('href', /\/docs$/);

    await page.locator('a[href="/login"]').first().click();

    await expect(page).toHaveTitle('登录 · 莱茵分子', { timeout: 20000 });
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    // 改造前这里仍留着 https://rmfood.cn/docs —— 登录页对搜索引擎暴露了公开页的规范地址
    await expect(canonical).toHaveCount(0);
  });

  test('应用页 noindex（未登录访问受保护路由会先落登录页）', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/, { timeout: 20000 });
    await expect(page).toHaveTitle('登录 · 莱茵分子');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  });

  test('带语言前缀的中文页跳回中文（不再 404）', async ({ page }) => {
    // 改造前 /en/docs 落 /404 —— 旧链接、搜索快照进来的用户就是死路
    await page.goto('/en/docs');
    await expect(page).toHaveURL(/\/docs$/, { timeout: 20000 });
    await expect(page).toHaveTitle('帮助文档 · 莱茵分子');

    await page.goto('/de/privacy');
    await expect(page).toHaveURL(/\/privacy$/);
  });

  test('带前缀但页面确实不存在时仍走 404', async ({ page }) => {
    await page.goto('/en/unknown-route-xyz');
    await expect(page).toHaveURL(/\/404$/, { timeout: 20000 });
    // 语言由 /en 前缀决定，跳转后仍保持英文界面 —— 所以标题是英文写法
    await expect(page).toHaveTitle(/Page not found · RMFOOD|页面未找到 · 莱茵分子/);
  });

  test('canonical 跟随 URL 前缀，而不是界面语言', async ({ page }) => {
    // 改造前英文会话访问 /news 会自指到 /en/news（中文 URL 声明成英文页的规范地址）
    await page.goto('/en/news');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/en\/news$/);

    await page.goto('/news');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/news$/);
    await expect(page.locator('link[rel="canonical"]')).not.toHaveAttribute('href', /\/en\/news$/);
  });
});
