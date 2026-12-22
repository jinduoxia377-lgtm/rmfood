#!/usr/bin/env node
/**
 * 构建 GitHub Pages 落地页静态站点。
 *
 * 产物目录：frontend/dist-landing/
 *   - index.html   （由 landing.html 重命名）
 *   - 404.html     （SPA 回退，GitHub Pages 直接托管）
 *   - CNAME        （自定义域名 agnet.ltd）
 *   - .nojekyll    （禁用 Jekyll 处理，保证 assets/ 下划线文件可用）
 *   - assets/*     （JS / CSS / 字体等指纹资源）
 *   - public/*     （logo、favicon 等静态资源）
 *
 * 用法：node scripts/build-landing-pages.mjs
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const outDir = path.join(root, 'dist-landing');
const CUSTOM_DOMAIN = process.env.LANDING_CUSTOM_DOMAIN?.trim() || 'agnet.ltd';
// GitHub Pages 项目站点（username.github.io/repo/）需 base='/repo/'；
// 自定义域名 agnet.ltd 直接走 base='/'。
const GH_PAGES_BASE = process.env.GH_PAGES_BASE?.trim() || '/';

execSync('npx vite build --config vite.landing.config.ts', {
  cwd: root,
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_ENV: 'production',
    GH_PAGES_BASE,
    LANDING_CUSTOM_DOMAIN: CUSTOM_DOMAIN,
  },
});

const builtHtml = path.join(outDir, 'landing.html');
const indexHtml = path.join(outDir, 'index.html');

if (!fs.existsSync(builtHtml)) {
  throw new Error(`[landing] 构建产物缺失: ${builtHtml}`);
}

fs.renameSync(builtHtml, indexHtml);

// publicDir 已关闭；只拷贝落地页真正引用的静态资源。
// landing.html 引用 /brand/*（rhine-mark.svg / favicon-32.png / favicon.ico / apple-touch-icon.png），
// 因此整个 public/brand 目录需递归落到 <outDir>/brand，否则末尾自检会因 href 缺失而抛错。
// 2026-12：旧的 public/logos 与 public/favicon.svg 占位资产已删除，不再拷贝。
const brandSrc = path.join(root, 'public', 'brand');
if (fs.existsSync(brandSrc)) {
  fs.cpSync(brandSrc, path.join(outDir, 'brand'), { recursive: true });
}

// GitHub Pages 对未知路径返回 404.html；复制入口以支持客户端路由回退。
fs.copyFileSync(indexHtml, path.join(outDir, '404.html'));

// 自定义域名与 Jekyll 开关必须位于发布目录根级。
fs.writeFileSync(path.join(outDir, 'CNAME'), `${CUSTOM_DOMAIN}\n`, 'utf8');
fs.writeFileSync(path.join(outDir, '.nojekyll'), '', 'utf8');

// 简单产物自检，避免把空壳发布上线。
const html = fs.readFileSync(indexHtml, 'utf8');
const assetRefs = [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)]
  .map((m) => m[1])
  .filter((ref) => !ref.startsWith('//'));
const missing = assetRefs.filter((ref) => !fs.existsSync(path.join(outDir, ref.replace(/^\//, ''))));
if (missing.length > 0) {
  throw new Error(`[landing] 产物引用缺失: ${missing.join(', ')}`);
}

const totalBytes = (dir) => {
  let sum = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const target = path.join(dir, entry.name);
    sum += entry.isDirectory() ? totalBytes(target) : fs.statSync(target).size;
  }
  return sum;
};
const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;

console.log('');
console.log(`[landing] 落地页静态站点已就绪: ${outDir}`);
console.log(`[landing] 自定义域名: ${CUSTOM_DOMAIN}`);
console.log(`[landing] 入口资源引用: ${assetRefs.length} 个，全部存在`);
console.log(`[landing] 产物体积: ${mb(totalBytes(outDir))}`);
