#!/usr/bin/env node
/**
 * 将落地页静态产物发布到 GitHub Pages（gh-pages 分支），并校验 Pages 配置。
 *
 * 前置：
 *   1. 已拥有 RMFOOD/platform 仓库写入权限的 Fine-grained PAT；
 *   2. Token 具备 Contents: Read/Write 与 Pages: Read/Write；
 *   3. 通过环境变量 GH_TOKEN 传入（不要把 token 写进仓库文件）。
 *
 * 用法：
 *   $env:GH_TOKEN = "<pat>"
 *   node scripts/deploy-landing-pages.mjs
 *
 * 流程：
 *   build → 在 dist-landing 内初始化临时 git 仓库 → 强制推送 gh-pages
 *   → 通过 REST API 确保 Pages 源为 gh-pages:/、自定义域名为 agnet.ltd
 *   → 输出 Pages 状态与访问地址。
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const REPO = process.env.GH_PAGES_REPO?.trim() || 'RMFOOD/platform';
const CUSTOM_DOMAIN = process.env.LANDING_CUSTOM_DOMAIN?.trim() || 'agnet.ltd';
const BRANCH = process.env.GH_PAGES_BRANCH?.trim() || 'gh-pages';
// main 分支模式：Pages 源 main:/ 直接服务，无需 Pages 写权限切换源
const MAIN_MODE = BRANCH === 'main';

if (!/^[\w.-]+\/[\w.-]+$/.test(REPO)) {
  console.error(`[deploy] 非法仓库名: ${REPO}`);
  process.exit(2);
}

const root = path.resolve(import.meta.dirname, '..');
const outDir = path.join(root, 'dist-landing');
const token = process.env.GH_TOKEN?.trim();

if (!token) {
  console.error('[deploy] 缺少 GH_TOKEN 环境变量（Fine-grained PAT：Contents + Pages 读写）。');
  process.exit(2);
}

const run = (cmd, opts = {}) =>
  execSync(cmd, {
    stdio: 'inherit',
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    ...opts,
  });

// 1) 构建（确保发布的是最新落地页）
console.log('[deploy] 构建落地页静态站点…');
run('node scripts/build-landing-pages.mjs', { cwd: root });

if (!fs.existsSync(path.join(outDir, 'index.html'))) {
  throw new Error('[deploy] dist-landing/index.html 不存在，构建未完成');
}

// 2) 在产物目录创建一次性提交并推送 gh-pages
console.log(`[deploy] 提交并推送 ${BRANCH} 分支…`);

// 幂等：清理上次残留的 .git，避免 add/commit 空树报错
const nestedGit = path.join(outDir, '.git');
if (fs.existsSync(nestedGit)) {
  fs.rmSync(nestedGit, { recursive: true, force: true });
}

// main 分支模式：产物即仓库根，Pages 源 main:/ 直接服务
// gh-pages 模式：独立分支承载产物，通过 API 切换 Pages 源
const git = (args) => run(`git ${args}`, { cwd: outDir });
const remote = `https://x-access-token:${token}@github.com/${REPO}.git`;
const stamp = new Date().toISOString().replace('T', ' ').slice(0, 19);

console.log(`[deploy] 提交并推送 ${BRANCH} 分支…`);
git('init -q');
git(`checkout -q -B ${BRANCH}`);
git('add -A');
git(
  `-c user.name="RMFOOD Deploy" -c user.email="deploy@agnet.ltd" commit -qm ` +
    `"deploy(landing): ${stamp} Pages 静态落地页"`,
);
git(`push --force --quiet ${remote} ${BRANCH}:${BRANCH}`);

// 清理嵌套 .git，避免污染工作区
fs.rmSync(path.join(outDir, '.git'), { recursive: true, force: true });
console.log('[deploy] 推送完成');

// 3) 通过 API 确保 Pages 配置正确
const api = async (method, endpoint, body) => {
  const res = await fetch(`https://api.github.com${endpoint}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'rmfood-landing-deploy',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data };
};

console.log('[deploy] 检查 GitHub Pages 站点…');
let pages = await api('GET', `/repos/${REPO}/pages`);

if (pages.status === 404) {
  console.log('[deploy] Pages 尚未启用，创建 gh-pages 源…');
  const created = await api('POST', `/repos/${REPO}/pages`, {
    source: { branch: BRANCH, path: '/' },
  });
  if (created.status >= 400) {
    console.error('[deploy] 启用 Pages 失败：', created.status, created.data);
    process.exit(1);
  }
  pages = await api('GET', `/repos/${REPO}/pages`);
} else if (pages.status >= 400) {
  console.error('[deploy] 读取 Pages 配置失败：', pages.status, pages.data);
  process.exit(1);
}

const current = pages.data ?? {};
const needsUpdate = !MAIN_MODE && (current.source?.branch !== BRANCH || current.source?.path !== '/');

if (MAIN_MODE) {
  // main 分支模式：只确保 cname 绑定（若已设置则跳过，避免重复调用）
  if (current.cname !== CUSTOM_DOMAIN) {
    console.log('[deploy] main 模式：绑定自定义域名…');
    const updated = await api('PUT', `/repos/${REPO}/pages`, { cname: CUSTOM_DOMAIN });
    if (updated.status >= 400) {
      console.warn(
        `[deploy] ⚠️ 绑定自定义域名失败（${updated.status}）：需要 Pages 写权限。` +
          `当前站点仍可通过 ${current.html_url} 访问。`,
      );
    } else {
      pages = await api('GET', `/repos/${REPO}/pages`);
    }
  }
} else if (needsUpdate) {
  console.log('[deploy] 校正 Pages 源与自定义域名…');
  const updated = await api('PUT', `/repos/${REPO}/pages`, {
    source: { branch: BRANCH, path: '/' },
    cname: CUSTOM_DOMAIN,
  });
  if (updated.status >= 400) {
    console.error('[deploy] 更新 Pages 配置失败：', updated.status, updated.data);
    process.exit(1);
  }
  pages = await api('GET', `/repos/${REPO}/pages`);
}

const final = pages.data ?? {};
const publishUrl = final.html_url ?? `https://${CUSTOM_DOMAIN}/`;
console.log('');
console.log('========== GitHub Pages 状态 ==========');
console.log(`仓库     : ${REPO}`);
console.log(`分支     : ${BRANCH}${MAIN_MODE ? ' (main 模式：Pages 源 = main:/)' : ''}`);
console.log(`站点地址 : ${publishUrl}`);
console.log(`状态     : ${final.status ?? 'unknown'}`);
console.log(`发布源   : ${final.source?.branch ?? '?'}${final.source?.path ?? ''}`);
console.log(`自定义域名: ${final.cname ?? '(未设置)'}`);
console.log(`HTTPS 强制: ${final.https_enforced ? '已启用' : '未启用'}`);
console.log(`证书状态 : ${final.https_certificate?.state ?? 'pending'}`);
console.log('======================================');
console.log('');
console.log(`[deploy] DNS 生效后访问：https://${CUSTOM_DOMAIN}/`);
console.log(`[deploy] 站点直连地址：${publishUrl}`);
