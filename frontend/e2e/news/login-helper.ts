import { expect, type Page } from '@playwright/test';

/**
 * 共享登录助手（新闻 e2e 专用）。
 *
 * 开发环境里 `/login` 偶发首屏慢或首屏模块加载失败（Vite 按需编译 + HMR），
 * 直接 `page.fill('#rhine-username')` 会在 15s actionTimeout 上挂掉。
 * 这里统一：等元素 → 等按钮可用（登录页有失败冷却）→ 点提交 → 等离开登录页，
 * 失败重试一次并带出页面提示。
 */
export async function login(page: Page, user: string, pass: string) {
  let lastError: unknown = null;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    const username = page.locator('#rhine-username');
    await expect(username).toBeVisible({ timeout: 45_000 });
    await username.fill(user);
    await page.locator('#rhine-password').fill(pass);

    const submit = page.locator('button[type="submit"]');
    await expect(submit).toBeEnabled({ timeout: 30_000 });
    await submit.click();

    try {
      await expect(page).not.toHaveURL(/\/login/, { timeout: 30_000 });
      return;
    } catch (error) {
      lastError = error;
      const message = await page
        .locator('[role="alert"]')
        .first()
        .innerText()
        .catch(() => '<页面没有提示>');
      if (attempt === 1) throw new Error(`登录失败（${user}）：${message}\n${error}`);
    }
  }

  throw lastError;
}
