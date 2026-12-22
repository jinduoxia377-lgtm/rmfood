import { test, expect, type APIRequestContext } from '@playwright/test';
import { login } from './login-helper';

/**
 * 莱茵新闻 · 全流程验收（唯一会写开发库的用例）
 *
 * 覆盖文档里此前只做过「手工验收」的链路：
 *   撰写（含封面上传）→ 保存 → 提交审核 → 审核通过并发布 → 公开页可见
 *   → 下线 → 公开页 410 态 → 清理删除
 *
 * 约定：
 *  - 稿件标题带 `test-news-workflow` 前缀且每次运行唯一，用例结束一定删干净；
 *  - 依赖 `workers: 1`（见 playwright.news.config.ts），避免与其它用例抢开发库。
 */

const EDITOR = { user: 'news_editor', pass: 'TestPassword123!' };
const REVIEWER = { user: 'news_reviewer', pass: 'TestPassword123!' };
const ADMIN = { user: 'admin', pass: process.env.DEV_TEST_PASSWORD ?? 'smoke_test_2026' };

const TITLE_PREFIX = 'test-news-workflow';
/** 每次运行用不同标题：避免与上一轮残留稿件撞 slug，也让清理可按前缀批量删 */
const TITLE = `${TITLE_PREFIX} ${Date.now()}`;
const SUMMARY = '自动化验收：封面图、审核发布、下线与 410 语义。';
const BODY = [
  '## 验收说明',
  '',
  '本文由 Playwright 全流程用例创建，结束时会自动删除。',
  '',
  '- 封面上传',
  '- 审核发布',
  '- 下线 410',
].join('\n');

interface ArticleRow {
  id: number;
  slug: string;
  title: string;
  status: string;
}

/**
 * 列表接口：开发环境后端偶发重启（运维/其它会话），中间会短暂返回 502。
 * 这里做有界重试，避免整条用例被一次瞬时 502 打断。
 */
async function listArticles(request: APIRequestContext): Promise<ArticleRow[]> {
  let lastStatus = 0;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await request.get('/api/v1/admin/news?page_size=50');
    if (response.ok()) {
      return ((await response.json()) as { items: ArticleRow[] }).items;
    }
    lastStatus = response.status();
    if (lastStatus < 500) break; // 4xx 不重试
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error(`列表接口失败：${lastStatus}`);
}

async function findArticle(request: APIRequestContext, title: string): Promise<ArticleRow | null> {
  return (await listArticles(request)).find((item) => item.title === title) ?? null;
}

async function csrfHeaders(request: APIRequestContext) {
  const state = await request.storageState();
  const token = state.cookies.find((cookie) => cookie.name === 'csrf_token')?.value ?? '';
  return { 'X-CSRF-Token': token };
}

/** 清理本轮 + 历史残留：已发布/已归档的稿件要先下线/恢复才能删 */
async function removeArticle(request: APIRequestContext) {
  const headers = await csrfHeaders(request);
  const leftovers = (await listArticles(request)).filter((item) =>
    item.title.startsWith(TITLE_PREFIX),
  );

  for (const article of leftovers) {
    if (article.status === 'archived') {
      await request.post(`/api/v1/admin/news/${article.id}/restore`, { headers, data: {} });
    }
    if (article.status === 'published' || article.status === 'scheduled') {
      const offline = await request.post(`/api/v1/admin/news/${article.id}/unpublish`, {
        headers,
        data: {},
      });
      expect(
        offline.ok(),
        `下线验收稿件失败（id=${article.id}）：${offline.status()} ${await offline.text()}`,
      ).toBeTruthy();
    }
    const removed = await request.delete(`/api/v1/admin/news/${article.id}`, { headers });
    expect(
      removed.ok(),
      `删除验收稿件失败（id=${article.id} status=${article.status}）：${removed.status()} ${await removed.text()}`,
    ).toBeTruthy();
  }
}

test.describe('莱茵新闻 · 全流程', () => {
  test.describe.configure({ mode: 'serial' });
  // 这条用例要开 4 个浏览器上下文、登录 5 次、走 12 次页面导航；
  // 开发环境（Vite 按需编译 + 单 worker 后端）实测 60–180s，120s 的默认预算不够。
  test.setTimeout(300_000);

  // 用例中途失败也必须清干净：否则开发库会留下 test-news-workflow 稿件
  test.afterAll(async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await login(page, ADMIN.user, ADMIN.pass);
    await removeArticle(context.request);
    await context.close();
  });

  test('撰写 → 审核 → 发布 → 公开可见 → 下线 410 → 清理', async ({ browser }) => {
    const editorContext = await browser.newContext();
    const reviewerContext = await browser.newContext();
    const visitorContext = await browser.newContext();
    const adminContext = await browser.newContext();

    let created: ArticleRow | null = null;

    try {
      await test.step('1. EDITOR 撰写并上传封面', async () => {
        const editor = await editorContext.newPage();
        await login(editor, EDITOR.user, EDITOR.pass);

        await editor.goto('/content/news/new', { waitUntil: 'domcontentloaded' });
        await expect(editor.locator('#news-title')).toBeVisible({ timeout: 45_000 });

        await editor.fill('#news-title', TITLE);
        await editor.fill('#news-summary', SUMMARY);
        await editor.fill('#news-content', BODY);

        // 标签是必填（≥1 且 ≤5）：未选时保存按钮禁用并给出提示，不能等到服务端 400
        const saveButton = editor.locator('.news-admin-editor-actions button');
        await expect(saveButton).toBeDisabled();
        await expect(editor.getByText('请至少选择 1 个标签').first()).toBeVisible();
        await editor.locator('.news-admin-taglist input[type="checkbox"]').first().check();
        await expect(saveButton).toBeEnabled();

        // 分类也是「提交审核」的前置条件
        await editor.locator('#news-category').selectOption({ index: 1 });

        // 上传偶发丢事件（输入框重挂时 change 落在游离节点）：以 URL 出现为准重试一次
        for (let attempt = 0; attempt < 2; attempt += 1) {
          await editor.locator('#news-cover-upload').setInputFiles('e2e/news/fixtures/cover.png');
          try {
            await expect(editor.locator('#news-cover-url')).not.toHaveValue('', {
              timeout: 25_000,
            });
            break;
          } catch (error) {
            if (attempt === 1) {
              const message = await editor
                .locator('.news-admin-error')
                .first()
                .innerText()
                .catch(() => '<无错误提示>');
              throw new Error(`封面未上传成功，页面提示：${message}\n${error}`);
            }
          }
        }

        await saveButton.click();
        // 新建保存后会 replace 到 /content/news/<id>/edit（组件重挂，状态提示随之消失）
        await expect(editor).toHaveURL(/\/content\/news\/\d+\/edit$/, { timeout: 60_000 });
        await expect(editor.locator('.news-admin-statusbar')).toContainText('草稿', {
          timeout: 45_000,
        });

        created = await findArticle(editorContext.request, TITLE);
        expect(created, '保存后应能在列表里查到新稿件').not.toBeNull();
        expect(created!.status).toBe('draft');
      });

      await test.step('2. 提交审核', async () => {
        const editor = editorContext.pages()[0] ?? (await editorContext.newPage());
        await editor.getByRole('button', { name: '提交审核', exact: true }).click();
        await expect(editor.locator('.news-admin-statusbar')).toContainText('待审核', {
          timeout: 45_000,
        });
      });

      await test.step('3. REVIEWER 审核通过并发布', async () => {
        const reviewer = await reviewerContext.newPage();
        await login(reviewer, REVIEWER.user, REVIEWER.pass);
        await reviewer.goto(`/content/news/${created!.id}/edit`, { waitUntil: 'domcontentloaded' });
        await expect(reviewer.locator('.news-admin-statusbar')).toContainText('待审核', {
          timeout: 45_000,
        });

        await reviewer.getByRole('button', { name: '通过并发布', exact: true }).click();
        await expect(reviewer.locator('.news-admin-statusbar')).toContainText('已发布', {
          timeout: 45_000,
        });
      });

      await test.step('4. 公开侧可见（封面 + index + 搜索命中）', async () => {
        const visitor = await visitorContext.newPage();
        await visitor.goto(`/news/${created!.slug}`, { waitUntil: 'domcontentloaded' });
        // 开发环境 Vite 首次编译详情页路由（Markdown 渲染器等）可能很慢，
        // 给首屏更宽的预算；断言本身不变。
        await expect(visitor.getByRole('heading', { name: TITLE, level: 1 })).toBeVisible({
          timeout: 90_000,
        });
        await expect(visitor.locator('.news-cover')).toBeVisible();
        await expect
          .poll(() => visitor.locator('meta[name="robots"]').getAttribute('content'), {
            timeout: 15_000,
          })
          .toContain('index');

        await visitor.goto(`/news?q=${encodeURIComponent(TITLE_PREFIX)}`, {
          waitUntil: 'domcontentloaded',
        });
        await expect(visitor.getByRole('link', { name: TITLE }).first()).toBeVisible({
          timeout: 45_000,
        });
      });

      await test.step('5. 下线 → 新访客 410', async () => {
        const reviewer = reviewerContext.pages()[0];
        await reviewer.getByRole('button', { name: '下线', exact: true }).click();
        await expect(reviewer.locator('.news-admin-statusbar'))
          .toContainText('已下线', { timeout: 45_000 })
          .catch(async (error) => {
            const message = await reviewer
              .locator('.news-admin-error')
              .first()
              .innerText()
              .catch(() => '<页面没有错误提示>');
            throw new Error(`下线失败，页面提示：${message}\n${error}`);
          });

        // 全新上下文 = 「下线之后才来的读者」，不受同一浏览器已缓存的 200 影响
        const offlineContext = await browser.newContext();
        const lateVisitor = await offlineContext.newPage();
        await lateVisitor.goto(`/news/${created!.slug}`, { waitUntil: 'domcontentloaded' });
        await expect(lateVisitor.getByText('该内容已下线')).toBeVisible({ timeout: 45_000 });
        await offlineContext.close();
      });

      await test.step('6. 清理', async () => {
        const admin = await adminContext.newPage();
        await login(admin, ADMIN.user, ADMIN.pass);
        await removeArticle(adminContext.request);
        expect(await findArticle(adminContext.request, TITLE)).toBeNull();
      });
    } finally {
      await editorContext.close();
      await reviewerContext.close();
      await visitorContext.close();
      await adminContext.close();
    }
  });
});
