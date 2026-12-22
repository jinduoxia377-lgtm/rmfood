import { test, expect } from '@playwright/test';
import { login } from './login-helper';

/**
 * 莱茵新闻端到端冒烟：公开侧三语 + 后台列表/分类标签页。
 *
 * 公开侧只做只读断言；管理端仅「封面图上传」一条会写入开发库（改的是草稿 5
 * 的封面，可重复执行），其余为只读。完整撰写→审核→发布链路由
 * news-workflow.spec.ts 覆盖。
 *
 * 注意：dev 环境 Vite HMR 会保持长连接，`networkidle` 永不触发，
 * 因此统一用 `domcontentloaded` + 显式断言等待。
 */

const EDITOR_USER = process.env.NEWS_E2E_USER ?? 'news_editor';
const EDITOR_PASS = process.env.NEWS_E2E_PASS ?? 'TestPassword123!';

test.describe('莱茵新闻 · 公开侧', () => {
  test('导航第 6 项进入列表，卡片可进详情', async ({ page }) => {
    // 首页顶栏：第 6 项「莱茵新闻」存在且指向 /news
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const navLink = page.locator('nav a[href="/news"]').first();
    await expect(navLink).toBeVisible({ timeout: 45_000 });

    // 列表页：标题 + 至少一张卡片
    await page.goto('/news', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: '莱茵新闻', level: 1 })).toBeVisible({
      timeout: 45_000,
    });

    // 排除分类/标签页链接，只取文章详情
    const firstArticle = page
      .locator('main a[href^="/news/"]:not([href^="/news/category/"]):not([href^="/news/t/"])')
      .first();
    await expect(firstArticle).toBeVisible({ timeout: 45_000 });
    await firstArticle.click();
    await expect(page).toHaveURL(/\/news\/[^/]+$/, { timeout: 45_000 });
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  });

  test('英文镜像渲染 News 标题', async ({ page }) => {
    await page.goto('/en/news', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'News', level: 1 })).toBeVisible({
      timeout: 30000,
    });
  });

  test('首页「最新动态」节存在且「查看全部」指向新闻列表', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const section = page.locator('#hp-news');
    await section.scrollIntoViewIfNeeded();
    await expect(section.getByRole('heading', { name: '最新动态', level: 2 })).toBeVisible({
      timeout: 45_000,
    });
    // 卡片来自真实接口；至少「查看全部」必须始终可用（不依赖接口是否成功）
    await expect(section.getByRole('link', { name: '查看全部新闻' })).toHaveAttribute(
      'href',
      '/news',
    );
  });

  test('桌面 ≥1024 列表显示分类侧栏并隐藏横向 tabs', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto('/news', { waitUntil: 'domcontentloaded' });
    const sidebar = page.locator('.news-side');
    await expect(sidebar).toBeVisible({ timeout: 45_000 });
    await expect(sidebar.getByRole('link', { name: /全部/ })).toBeVisible();
    // 侧栏与 tabs 互斥：桌面不再重复出现同一组分类
    await expect(page.locator('.news-tabs')).toBeHidden();

    // 窄屏回到 tabs
    await page.setViewportSize({ width: 390, height: 900 });
    await expect(sidebar).toBeHidden();
    await expect(page.locator('.news-tabs')).toBeVisible();
  });

  test('德文镜像渲染 Aktuelles 标题', async ({ page }) => {
    await page.goto('/de/news', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Aktuelles', level: 1 })).toBeVisible({
      timeout: 30000,
    });
  });
});

test.describe('莱茵新闻 · 管理端', () => {
  test('EDITOR 可进列表并打开分类标签页', async ({ page }) => {
    await login(page, EDITOR_USER, EDITOR_PASS);

    await page.goto('/content/news', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: '新闻管理', level: 1 })).toBeVisible({
      timeout: 30000,
    });
    await expect(page.locator('.news-admin-table tbody tr').first()).toBeVisible();

    await page.getByRole('link', { name: '分类与标签' }).first().click();
    await expect(page).toHaveURL(/\/content\/news\/taxonomy$/, { timeout: 30000 });
    await expect(page.getByRole('heading', { name: '分类与标签', level: 1 })).toBeVisible();
    await expect(page.locator('.news-admin-table tbody tr').first()).toBeVisible();
  });

  /**
   * 封面图上传回归（两个真实故障）：
   *  1. 共享 axios 默认 `Content-Type: application/json` → 后端 422 `body.file: Field required`
   *     （上传永远失败，提示却是「仅支持 JPEG/PNG/WebP」）；
   *  2. 乐观锁按微秒比较 `updated_at`，而线格式只到秒 → 每次保存 409 EDIT_CONFLICT。
   */
  test('EDITOR 上传封面：回显、alt 兜底、真实落库', async ({ page }) => {
    await login(page, EDITOR_USER, EDITOR_PASS);
    await page.goto('/content/news/5/edit', { waitUntil: 'domcontentloaded' });

    const coverUrl = page.locator('#news-cover-url');
    await expect(coverUrl).toBeVisible({ timeout: 45_000 });
    // 表单在详情到达前就以空值渲染，必须等稿件真正加载完再操作，
    // 否则文件会被塞进即将被替换的输入框（change 事件丢失）。
    // 保存按钮在标题为空时 disabled，可作「已加载」信号。
    await expect(page.locator('.news-admin-editor-actions button')).toBeEnabled({
      timeout: 45_000,
    });

    // 从空态开始。原生 file input 被 CSS 隐藏（由 label 承担点击），
    // 所以只能用 toBeAttached 判断挂载，不能用 toBeVisible。
    const fileInput = page.locator('#news-cover-upload');
    await expect(async () => {
      if ((await fileInput.count()) === 0) {
        const removeButton = page.locator('.news-admin-cover button');
        if ((await removeButton.count()) > 0) await removeButton.click();
      }
      await expect(fileInput).toBeAttached({ timeout: 5_000 });
    }).toPass({ timeout: 90_000 });

    // 上传偶发丢事件：以「URL 是否出现」为准重试一次
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await fileInput.setInputFiles('e2e/news/fixtures/cover.png');
      try {
        await expect(coverUrl).not.toHaveValue('', { timeout: 20_000 });
        break;
      } catch (error) {
        if (attempt === 1) throw error;
      }
    }
    expect(await coverUrl.inputValue()).toMatch(
      /^\/uploads\/news\/\d{4}\/\d{2}\/[a-f0-9]{32}\.webp$/,
    );

    // AC-11：alt 未填时自动用标题兜底
    await expect(page.locator('#news-cover-alt')).not.toHaveValue('');

    // 文件真的可访问（不是 404 破图）：直接请求静态资源比等 <img> 解码稳定
    const coverPath = await coverUrl.inputValue();
    await expect
      .poll(async () => (await page.request.get(coverPath)).status(), { timeout: 20_000 })
      .toBe(200);
    const asset = await page.request.get(coverPath);
    expect(asset.headers()['content-type'] ?? '').toContain('image/webp');

    // 保存成功且没有「他人已修改」冲突
    await expect(page.locator('.news-admin-ok')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.news-admin-conflict')).toHaveCount(0);

    // 社交分享图：一键复用封面，并随保存落库
    const ogInput = page.locator('#news-og-image');
    await page.locator('.news-admin-og button').click();
    await expect(ogInput).not.toHaveValue('');
    const ogValue = await ogInput.inputValue();
    expect(ogValue).toBe(await coverUrl.inputValue());
    // 显式保存一次，避免与 2s 自动保存竞争
    await page.locator('.news-admin-editor-actions button').click();
    await expect(page.locator('.news-admin-dirty')).toHaveCount(0, { timeout: 30_000 });

    // 刷新后仍在（证明真的落库，而不是只改了本地 state）
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#news-cover-url')).not.toHaveValue('', { timeout: 45_000 });
    await expect(page.locator('#news-og-image')).toHaveValue(ogValue, { timeout: 45_000 });
  });
});
