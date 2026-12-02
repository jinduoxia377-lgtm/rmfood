import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';

/**
 * GitHub Pages 落地页专用构建配置。
 *
 * 只打包落地页入口（landing.html），产物输出到 dist-landing/，
 * 避免把整个应用（登录、受保护路由、后台业务）带入静态营销站。
 *
 * 使用方式：
 *   node scripts/build-landing-pages.mjs
 */
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // 不复用 public/ 全量资源（含 echarts、审计截图等与落地页无关的 8MB+ 文件），
  // 由 scripts/build-landing-pages.mjs 只拷贝 logo 等必要静态资源。
  publicDir: false,
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    outDir: 'dist-landing',
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      input: path.resolve(__dirname, 'landing.html'),
    },
  },
  // GitHub Pages 项目站点（username.github.io/repo/）需 base='/repo/'；
  // 自定义域名（agnet.ltd）走 base='/'。由 scripts/build-landing-pages.mjs 依据
  // LANDING_CUSTOM_DOMAIN / GH_PAGES_BASE 自动注入，避免硬编码。
  base: process.env.GH_PAGES_BASE ?? '/',
});
