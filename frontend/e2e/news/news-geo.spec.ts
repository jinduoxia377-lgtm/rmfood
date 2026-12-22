import { test, expect } from '@playwright/test';
import { login } from './login-helper';

/**
 * 莱茵新闻 v1.2 端到端：专业 Markdown 编辑器 + GEO 面板 + 实时多语言译文。
 *
 * 全部用例围绕草稿 5（`/content/news/5/edit`）——它是开发库里专供撰写的稿件，
 * 反复执行只会把同一批 GEO/译文内容写回去，不会污染已发布文章。
 *
 * dev 环境 Vite HMR 长连接让 `networkidle` 永不触发，统一用 `domcontentloaded` + 显式断言。
 */

const EDITOR_USER = process.env.NEWS_E2E_USER ?? 'news_editor';
const EDITOR_PASS = process.env.NEWS_E2E_PASS ?? 'TestPassword123!';
const EDIT_PATH = '/content/news/5/edit';

test.describe('莱茵新闻 v1.2 · 正文编辑器', () => {
  test.beforeEach(async ({ page }) => {
    await login(page, EDITOR_USER, EDITOR_PASS);
    await page.goto(EDIT_PATH, { waitUntil: 'domcontentloaded' });
    // 编辑器数据加载完成：正文编辑区出现
    await expect(page.locator('#news-content')).toBeVisible({ timeout: 45_000 });
  });

  test('工具栏存在，选中文本加粗会写入 Markdown 标记', async ({ page }) => {
    const toolbar = page.getByRole('toolbar', { name: 'Markdown 工具栏' });
    await expect(toolbar).toBeVisible();
    await expect(toolbar.getByRole('button', { name: '加粗' })).toBeEnabled();

    const body = page.locator('#news-content');
    await body.fill('莱茵峰会');
    await body.evaluate((node: HTMLTextAreaElement) => {
      node.focus();
      node.setSelectionRange(0, node.value.length);
    });
    await toolbar.getByRole('button', { name: '加粗' }).click();
    await expect(body).toHaveValue('**莱茵峰会**');
  });

  test('双栏模式同时显示编辑区与实时预览', async ({ page }) => {
    const body = page.locator('#news-content');
    await body.fill('## 双栏标题\n\n正文段落。');
    await page.getByRole('button', { name: '双栏' }).click();
    const preview = page.getByRole('region', { name: '实时预览' });
    await expect(preview).toBeVisible();
    await expect(preview.getByRole('heading', { name: '双栏标题' })).toBeVisible();
    await expect(body).toBeVisible();
  });

  test('统计栏随正文长度更新', async ({ page }) => {
    await page.locator('#news-content').fill('莱茵新闻');
    await expect(page.locator('.nme-stats')).toContainText('4 字符');
  });
});

test.describe('莱茵新闻 v1.2 · GEO 面板', () => {
  test.beforeEach(async ({ page }) => {
    await login(page, EDITOR_USER, EDITOR_PASS);
    await page.goto(EDIT_PATH, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#news-content')).toBeVisible({ timeout: 45_000 });
  });

  test('填写全部 GEO 字段后就绪度到 100 且清单全部打勾', async ({ page }) => {
    const panel = page.locator('.ngp').first();
    await panel.scrollIntoViewIfNeeded();
    await expect(panel.locator('.ngp__title')).toBeVisible();

    await page.locator('#geo-main-answer').fill('莱茵分子发布 2027 年度峰会日程，覆盖活性肽与药食同源方向。');
    await page.locator('#geo-main-keywords').fill('活性肽, 药食同源, 配方协同');
    await page.locator('#geo-main-entities').fill('活性肽, GLP-1, 药食同源');

    // 关键要点：清空后加 3 条
    const takeawayRows = panel.locator('.ngp__row');
    const existing = await takeawayRows.count();
    for (let index = existing - 1; index >= 0; index -= 1) {
      await takeawayRows.nth(index).getByRole('button').click();
    }
    for (const text of ['要点一', '要点二', '要点三']) {
      await panel.getByRole('button', { name: '添加要点' }).click();
      await panel.locator('.ngp__row input').last().fill(text);
    }

    // FAQ：加 2 组
    const faqRows = panel.locator('.ngp__faq');
    const faqExisting = await faqRows.count();
    for (let index = faqExisting - 1; index >= 0; index -= 1) {
      await faqRows.nth(index).getByRole('button').first().click();
    }
    for (const [question, answer] of [
      ['峰会什么时候举办？', '2027 年 3 月。'],
      ['面向哪些人群？', '研发与配方工程师。'],
    ]) {
      await panel.getByRole('button', { name: '添加问题' }).click();
      await panel.locator('.ngp__faq').last().locator('input[type="text"]').fill(question);
      await panel.locator('.ngp__faq').last().locator('textarea').fill(answer);
    }

    // 来源：加 1 条
    const citationRows = panel.locator('.ngp__citation');
    const citationExisting = await citationRows.count();
    for (let index = citationExisting - 1; index >= 0; index -= 1) {
      await citationRows.nth(index).getByRole('button').first().click();
    }
    await panel.getByRole('button', { name: '添加来源' }).click();
    const citation = panel.locator('.ngp__citation').last();
    await citation.locator('input[type="text"]').first().fill('莱茵年度报告');
    await citation.locator('input[type="url"]').fill('https://example.com/rhein-report');
    await citation.locator('input[type="text"]').last().fill('莱茵分子');

    await expect(panel.locator('.ngp__score-value strong')).toHaveText('100');
    await expect(panel.locator('.ngp__score-level')).toContainText('优秀');
    await expect(panel.locator('.ngp__check')).toHaveCount(6);
    await expect(panel.locator('.ngp__check--ok')).toHaveCount(6);

    // GEO 预览按最终结构展示
    const preview = panel.locator('.ngp__preview');
    await expect(preview).toContainText('峰会什么时候举办？');
    await expect(preview).toContainText('莱茵年度报告');
  });

  test('从正文提取草稿会填入 AI 摘要与要点', async ({ page }) => {
    await page.locator('#news-content').fill('## 背景\n\n- 第一条结论\n- 第二条结论\n- 第三条结论');
    const panel = page.locator('.ngp').first();
    await panel.scrollIntoViewIfNeeded();
    await panel.getByRole('button', { name: '从正文提取草稿' }).click();
    await expect(page.locator('#geo-main-answer')).not.toHaveValue('');
    await expect(page.getByRole('status').filter({ hasText: '已提取' })).toBeVisible();
  });
});

test.describe('莱茵新闻 v1.2 · 实时多语言译文', () => {
  test.beforeEach(async ({ page }) => {
    await login(page, EDITOR_USER, EDITOR_PASS);
    await page.goto(EDIT_PATH, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#news-content')).toBeVisible({ timeout: 45_000 });
  });

  test('打开译文面板，填写英文稿后 1.2s 自动保存并显示已保存时间', async ({ page }) => {
    await page.getByRole('button', { name: '多语言译文' }).click();
    const dialog = page.getByRole('dialog', { name: '多语言译文' });
    await expect(dialog).toBeVisible({ timeout: 30_000 });

    // 默认在 EN tab
    await expect(dialog.getByRole('tab', { name: /English/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    await dialog.locator('#ntp-slug-en').fill('2026-rhein-whitepaper-en');
    await dialog.locator('#ntp-title-en').fill('2026 Rhein Whitepaper (working draft)');
    await dialog.locator('#translation-body-en').fill('## Background\n\nEnglish body for e2e.');

    // 完成度到 100%
    await expect(dialog.locator('.ntp-progress__text')).toContainText('100');
    // 草稿 5 本身还没发布，所以文案是「尚未满足发布条件」而不是「可以发布」
    await expect(dialog.getByText('尚未满足发布条件')).toBeVisible();

    // 自动保存：状态区出现「已保存 HH:mm:ss」
    const status = dialog.locator('.ntp-status');
    await expect(status).toContainText('已保存', { timeout: 30_000 });

    // 关闭再打开，内容仍在（证明已落库，不是本地状态）
    await dialog.getByRole('button', { name: '关闭' }).click();
    await expect(dialog).toBeHidden();
    await page.getByRole('button', { name: '多语言译文' }).click();
    const reopened = page.getByRole('dialog', { name: '多语言译文' });
    await expect(reopened.locator('#ntp-title-en')).toHaveValue(
      '2026 Rhein Whitepaper (working draft)',
      { timeout: 30_000 },
    );
  });

  test('预览模式用公开页渲染器展示译文', async ({ page }) => {
    page.on('dialog', (dialog) => void dialog.accept());
    await page.getByRole('button', { name: '多语言译文' }).click();
    const dialog = page.getByRole('dialog', { name: '多语言译文' });
    await expect(dialog).toBeVisible({ timeout: 30_000 });

    await dialog.locator('#ntp-title-en').fill('Rhein Preview Title');
    await dialog.locator('#translation-body-en').fill('## Preview heading\n\nPreview body text.');
    await dialog
      .locator('#tgeo-en-answer')
      .fill('English AI answer shown in the public summary block.');

    // 视图切换器在面板头部，避免和编辑器工具栏里的「预览」按钮混淆
    await dialog.locator('.ntp-viewswitch').getByRole('button', { name: '预览' }).click();
    const preview = dialog.locator('.ntp-preview');
    await expect(preview).toBeVisible();
    await expect(preview.getByRole('heading', { name: 'Rhein Preview Title' })).toBeVisible();
    // 正文由 MarkdownRenderer 渲染：## 变成真正的标题，而不是原样显示
    await expect(preview.getByRole('heading', { name: 'Preview heading' })).toBeVisible();
    await expect(preview).toContainText('Preview body text.');
    await expect(preview).toContainText('与公开页面同一套渲染');
    // GEO 块文案跟着译文语言走（英文），而不是后台界面语言（中文）
    await expect(preview).toContainText('AI summary');
    await expect(preview).toContainText('English AI answer shown in the public summary block.');

    // 切回编辑态，表单还在
    await dialog.locator('.ntp-viewswitch').getByRole('button', { name: '编辑' }).click();
    await expect(dialog.locator('#ntp-title-en')).toHaveValue('Rhein Preview Title');
  });

  test('切换到德文 tab 是独立草稿，切回英文不丢内容', async ({ page }) => {
    // 切换语言时若当前草稿有未保存修改，面板会 confirm；e2e 里接受它
    page.on('dialog', (dialog) => void dialog.accept());

    await page.getByRole('button', { name: '多语言译文' }).click();
    const dialog = page.getByRole('dialog', { name: '多语言译文' });
    await expect(dialog).toBeVisible({ timeout: 30_000 });

    const titleEn = `EN draft ${Date.now()}`;
    await dialog.locator('#ntp-slug-en').fill('independent-draft-en');
    await dialog.locator('#ntp-title-en').fill(titleEn);

    await dialog.getByRole('tab', { name: /Deutsch/ }).click();
    await expect(dialog.getByRole('tab', { name: /Deutsch/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    // 德文 tab 是独立草稿，标题与英文不同
    await expect(dialog.locator('#ntp-title-de')).not.toHaveValue(titleEn);

    await dialog.getByRole('tab', { name: /English/ }).click();
    await expect(dialog.locator('#ntp-title-en')).toHaveValue(titleEn);
  });
});
