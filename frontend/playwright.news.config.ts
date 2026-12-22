import { defineConfig, devices } from '@playwright/test';

/**
 * 莱茵新闻端到端冒烟（独立于 AI e2e，避免每次跑全量 AI 用例）。
 *
 * 运行：
 *   cd frontend
 *   npx playwright test -c playwright.news.config.ts
 *
 * 前置：后端 8000 + 前端 3000 已启动；开发库存在演示账号
 * （backend/scripts/seed_news_demo_users.py 可重新播种）。
 */
export default defineConfig({
  testDir: './e2e/news',
  fullyParallel: false,
  workers: 1,
  // 开发环境（Vite HMR + 单 worker 后端 + 共享开发库）偶发首屏/登录抖动，
  // 允许重试一次；断言本身仍然严格，失败信息会带出页面提示。
  retries: 1,
  // 开发环境后端可能同时承载其它流量，登录/首屏较慢，放宽单用例超时
  timeout: 120_000,
  expect: { timeout: 30_000 },
  reporter: [['list']],
  use: {
    // 默认用 127.0.0.1：Vite 监听 0.0.0.0（仅 IPv4），而 Windows 上
    // `localhost` 可能先解析到 ::1 → ECONNREFUSED（实测踩过）。
    baseURL: process.env.NEWS_E2E_BASE ?? 'http://127.0.0.1:3000',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    actionTimeout: 30000,
    navigationTimeout: 60000,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1000 } },
    },
  ],
});
