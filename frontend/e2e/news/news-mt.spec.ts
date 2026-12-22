import { test, expect, type Page } from '@playwright/test';
import { login } from './login-helper';

/**
 * 莱茵新闻 v1.3 端到端：自动机器翻译 + 「机器翻译待审」闸门。
 *
 * 约定：
 *  - 后台用例一律围绕草稿 5（`/content/news/5/edit`），反复执行只会在同一篇草稿上
 *    重新机翻 / 重新校订，不会污染已发布文章。
 *  - 机器翻译是真实 LLM 调用（约 5–15s），所以断言超时放宽到 120s。
 *  - 每次都自动接受 confirm：草稿有未保存修改或译文已校订时面板会二次确认。
 *  - 公开页披露用例只读已发布的英文版，不写任何数据。
 */

const EDITOR_USER = process.env.NEWS_E2E_USER ?? 'news_editor';
const REVIEWER_USER = process.env.NEWS_E2E_REVIEWER ?? 'news_reviewer';
const PASS = process.env.NEWS_E2E_PASS ?? 'TestPassword123!';
const EDIT_PATH = '/content/news/5/edit';

const MT_PENDING_REASON = '机器翻译稿尚未人工校订，确认校订后才能发布';
const NOT_READY = '尚未满足发布条件';

async function openEditor(page: Page) {
  await page.goto(EDIT_PATH, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#news-content')).toBeVisible({ timeout: 45_000 });
}

async function openTranslationPanel(page: Page) {
  await page.getByRole('button', { name: '多语言译文' }).click();
  const dialog = page.getByRole('dialog', { name: '多语言译文' });
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  return dialog;
}

/** 上游不可用（凭证失效 / 未配置 / 5xx）时的错误文案前缀，命中则跳过而非判失败 */
const UPSTREAM_DOWN = /机器翻译不可用|机器翻译服务调用失败|机器翻译通道未配置/;

/**
 * 点「自动翻译」并等到 MT 状态条出现。
 *
 * 机器翻译是**真实外部服务**：凭证失效、欠费、上游 5xx 都会让这一步不可能成功。
 * 这类情况属于环境问题而非产品缺陷，因此显式 skip 并带上上游原文，避免把「环境挂了」
 * 报成「功能坏了」——同时它也不是静默忽略：跳过原因会打印在报告里。
 */
async function runMachineTranslate(page: Page) {
  const dialog = await openTranslationPanel(page);
  // 按钮文案在「自动翻译 / 生成中」之间切换，两种都要能点到
  const mtButton = dialog.locator('.ntp-footer').getByRole('button', { name: /自动翻译|生成中/ });
  const banner = dialog.locator('.ntp-mt').first();
  const errorBox = dialog.locator('.ntp-error').first();
  // 凭证失效 / 未配置模型时面板会挂常驻红色横幅并禁用入口，错误不再走行内提示
  const blocked = dialog.locator('.ntp-mt-blocked').first();

  await mtButton.click();
  // 等这一次请求真正结束（成功或失败），否则会在「旧状态条还在」的瞬间就往下断言。
  // 结束信号有两个：按钮重新可用，或出现错误文案——凭证失效时面板会常驻阻断入口，
  // 按钮不再恢复可用，只等「可用」会白等 180s 再报超时。
  await expect(mtButton).toBeDisabled({ timeout: 10_000 }).catch(() => {});
  await expect
    .poll(
      async () =>
        (await errorBox.isVisible().catch(() => false)) ||
        (await blocked.isVisible().catch(() => false)) ||
        (await mtButton.isEnabled().catch(() => false)),
      { timeout: 180_000, intervals: [500, 1000, 2000] },
    )
    .toBe(true);

  if (await blocked.isVisible().catch(() => false)) {
    const text = (await blocked.innerText()).trim();
    if (UPSTREAM_DOWN.test(text)) {
      test.skip(true, `机器翻译能力不可用，跳过本次机翻断言：${text.slice(0, 160)}`);
    }
    throw new Error(`机器翻译被阻断：${text}`);
  }

  if (await errorBox.isVisible().catch(() => false)) {
    const text = (await errorBox.innerText()).trim();
    if (UPSTREAM_DOWN.test(text)) {
      test.skip(true, `上游机器翻译服务不可用，跳过本次机翻断言：${text.slice(0, 160)}`);
    }
    throw new Error(`机器翻译失败：${text}`);
  }
  await expect(banner).toBeVisible({ timeout: 120_000 });
  return { dialog, banner };
}

test.describe('莱茵新闻 v1.3 · 自动机器翻译（编辑）', () => {
  test.beforeEach(async ({ page }) => {
    page.on('dialog', (dialog) => void dialog.accept());
    await login(page, EDITOR_USER, PASS);
    await openEditor(page);
  });

  test('一键机器翻译生成英文稿，标记「机器翻译待审」并挡住发布', async ({ page }) => {
    const { dialog, banner } = await runMachineTranslate(page);

    // 待审状态：状态条 + tab 徽章
    await expect(banner).toHaveClass(/ntp-mt--pending_review/);
    await expect(banner.locator('.ntp-mt__title')).toContainText('尚未人工校订');
    await expect(dialog.locator('.ntp-tab__badges').first()).toContainText('机器翻译待审');

    // 正文被真实译文填充（不是空壳）
    await expect(dialog.locator('#ntp-title-en')).not.toHaveValue('');
    await expect(dialog.locator('#translation-body-en')).not.toHaveValue('');

    // 发布闸门：文案优先说明「未校订」，按钮禁用
    await expect(dialog.getByText(MT_PENDING_REASON)).toBeVisible();
    await expect(
      dialog.locator('.ntp-footer').getByRole('button', { name: '发布译文' }),
    ).toBeDisabled();
  });

  test('编辑器没有审核权限：能看到待审，但没有校订按钮', async ({ page }) => {
    const { dialog, banner } = await runMachineTranslate(page);

    await expect(banner.getByText('需要审核权限才能确认校订')).toBeVisible();
    await expect(banner.getByRole('button', { name: '标记为已校订' })).toHaveCount(0);
  });
});

test.describe('莱茵新闻 v1.3 · 人工校订闸门（审核）', () => {
  test.beforeEach(async ({ page }) => {
    page.on('dialog', (dialog) => void dialog.accept());
    await login(page, REVIEWER_USER, PASS);
    await openEditor(page);
  });

  test('审核人标记已校订后，待审提示消失并解锁发布条件', async ({ page }) => {
    // 先机翻一次，保证状态是「待审」（用例可重复执行）
    const { dialog } = await runMachineTranslate(page);
    await expect(dialog.locator('.ntp-mt--pending_review')).toBeVisible();
    await expect(dialog.getByText(MT_PENDING_REASON)).toBeVisible();

    await dialog.getByRole('button', { name: '标记为已校订' }).click();

    await expect(dialog.locator('.ntp-mt--reviewed')).toBeVisible({ timeout: 30_000 });
    await expect(dialog.locator('.ntp-mt__title')).toContainText('已人工校订');
    await expect(dialog.locator('.ntp-tab__badges').first()).toContainText('机器翻译已校订');

    // 待审提示消失；草稿 5 本身未发布，所以回到「尚未满足发布条件」
    await expect(dialog.getByText(MT_PENDING_REASON)).toBeHidden();
    await expect(dialog.getByText(NOT_READY)).toBeVisible();
  });
});

test.describe('莱茵新闻 v1.3 · 公开页机器翻译披露', () => {
  test('机器翻译的英文详情页显示「机器翻译 + 人工校订」说明', async ({ page }) => {
    await page.goto('/en/news/rhein-annual-summit-2027-en', { waitUntil: 'domcontentloaded' });

    const notice = page.locator('.news-notice--mt');
    await expect(notice).toBeVisible({ timeout: 45_000 });
    await expect(notice).toContainText('machine translation');
    await expect(notice).toContainText('reviewed by an editor');
  });

  test('中文原稿不显示机器翻译说明', async ({ page }) => {
    await page.goto('/news/rhein-annual-summit-2027', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('h1#news-title')).toBeVisible({ timeout: 45_000 });
    await expect(page.locator('.news-notice--mt')).toHaveCount(0);
  });
});
