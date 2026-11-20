# 落地页 GitHub Pages 部署手册（agnet.ltd）

> 目标：把 `frontend/src/pages/landing/` 的营销落地页以纯静态站点发布到 GitHub Pages，
> 通过 `https://agnet.ltd` 访问；平台应用仍由独立部署提供（登录/注册等 CTA 跳转过去）。

## 1. 架构

| 项目 | 值 |
|:-----|:---|
| GitHub 仓库 | `RMFOOD/platform`（private） |
| Pages 发布源 | `gh-pages` 分支，根目录 `/` |
| 自定义域名 | `agnet.ltd`（`CNAME` 文件随产物发布） |
| 构建入口 | `frontend/landing.html` → `frontend/src/landing-standalone.tsx` |
| 构建配置 | `frontend/vite.landing.config.ts` |
| 产物目录 | `frontend/dist-landing/`（已 gitignore） |
| 应用跳转地址 | 构建时 `VITE_LANDING_APP_URL`，默认 `https://rmfood.agnet.ltd` |

落地页只打包营销站点，不包含登录、后台、受保护路由；`/login`、`/docs`、`/privacy`
等平台路径由客户端路由重定向到 `VITE_LANDING_APP_URL` 对应路径。

## 2. 构建

```powershell
cd D:\RMFOODFP\frontend
node scripts/build-landing-pages.mjs
```

产物自检：

- `dist-landing/index.html`、`404.html`、`CNAME`、`.nojekyll`
- `assets/` 全部指纹资源存在
- 本地预览（模拟 Pages 的 404 回退）：

```powershell
node scripts/preview-landing.mjs dist-landing 4173
# http://127.0.0.1:4173
```

## 3. 发布

Fine-grained PAT 权限：

- Repository access：仅 `RMFOOD/platform`
- Permissions：`Contents: Read and write`、`Pages: Read and write`
- 有效期建议 ≤ 7 天，发布完成后立即吊销

```powershell
$env:GH_TOKEN = "<fine-grained-pat>"
cd D:\RMFOODFP\frontend
node scripts/deploy-landing-pages.mjs
```

脚本会：构建 → 强制推送 `gh-pages` → 校正 Pages 源与自定义域名 → 输出站点状态。

## 4. DNS（必须，当前缺失）

`agnet.ltd` 当前使用 DNSPod（`display.dnspod.net` / `red.dnspod.net`），
但 apex 与 www 均无 A/CNAME 记录，因此域名目前完全无法解析。
需要在 DNSPod 添加：

| 主机记录 | 类型 | 记录值 | TTL |
|:---------|:-----|:-------|:----|
| `@` | A | `185.199.108.153` | 600 |
| `@` | A | `185.199.109.153` | 600 |
| `@` | A | `185.199.110.153` | 600 |
| `@` | A | `185.199.111.153` | 600 |
| `www` | CNAME | `rmfood.github.io` | 600 |

可选 IPv6（AAAA）：

```
2606:50c0:8000::153
2606:50c0:8001::153
2606:50c0:8002::153
2606:50c0:8003::153
```

注意事项：

- 不要开启 DNSPod/Cloudflare 的代理（橙色云朵）；GitHub Pages 需要直连解析。
- `www` 的 CNAME 指向组织 Pages 域名 `rmfood.github.io`，不要指向仓库路径。
- 解析生效后，GitHub 需要几分钟签发 Let's Encrypt 证书；证书就绪后在
  Settings → Pages 勾选 **Enforce HTTPS**。

## 5. 验收清单

- [ ] `Resolve-DnsName agnet.ltd` 返回 4 个 `185.199.x.153`
- [ ] `https://agnet.ltd/` 返回 200，标题为「莱茵分子 — 药食同源 AI 配方研发平台」
- [ ] `https://agnet.ltd/#pricing`、`#faq` 等锚点正常
- [ ] `https://agnet.ltd/login` 跳转到 `https://rmfood.agnet.ltd/login`
- [ ] `https://www.agnet.ltd/` 可访问（CNAME 生效）
- [ ] 移动端 390px 无横向溢出
- [ ] Settings → Pages 显示 `Your site is live at https://agnet.ltd/`
- [ ] 证书签发后已启用 Enforce HTTPS

## 6. 已知问题

1. **DNS 未配置**：这是当前域名无法访问的根因，必须在 DNSPod 手工添加记录。
2. **应用域名 `rmfood.agnet.ltd` 当前返回 Cloudflare 409 / TLS 握手失败**：
   落地页 CTA 依赖该域名；若暂不可用，可用生产地址重建：
   `$env:VITE_LANDING_APP_URL = "http://106.12.20.131"; node scripts/deploy-landing-pages.mjs`。
3. **私有仓库 Pages**：GitHub Free 账户的私有仓库不支持 Pages；若 API 返回
   403/404，需要 GitHub Pro/Team，或将仓库转为 public。
4. `/api/v1/auth/me?_silent=true` 在静态站会 404（未登录属预期），
   不影响页面渲染，仅在控制台留一条网络错误。
5. 落地页 SEO canonical 仍指向 `https://www.rmfood.cn/landing`，
   域名切换后建议同步更新 `frontend/src/pages/landing/SEO.tsx` 的 `SITE_URL`。
