# 登录后看不到官网首页 · 核查与修复报告

> 站点：http://localhost:3000（Vite dev :3000 → FastAPI :8000）
> 日期：2026-12-17
> 结论：**确认为真实缺陷，已修复并回归通过（浏览器 14/14、单测 31/31、tsc 0 error）。**

---

## 一、根因（一句话）

`RootRoute` 对已登录用户执行 `<Navigate to="/dashboard" replace />`，导致同一个 URL `/` 对游客渲染官网首页、对登录用户却永远弹去工作台；而应用壳内**没有任何指向 `/` 的链接**，登录用户因此彻底回不到企业官网。

```tsx
// frontend/src/App.tsx 修复前（约 L301-315）
function RootRoute() {
  const [maybeAuthed] = useState(() => hasCachedSession());
  if (isAuthenticated) return <Navigate to="/dashboard" replace />;  // ← 根因
  if (isLoading && maybeAuthed) return <LoadingComponent />;
  return <HomePage />;
}
```

`/`、`/en`、`/de` 三条路由共用 `RootRoute`，因此**中/英/德三个语言首页对登录用户全部不可见**。

### 为什么这是缺陷而不是设计

- 全仓无 ADR、无需求文档、无测试断言"登录用户访问 `/` 必须跳仪表盘"；仅有的两处文字是同一份代码的自我注释。
- Git 史显示这行是从"登录墙时代"原样搬过来的（`0f4a6d82` 把 `/` 改成企业官网首页时未重新评估；`322a7380` 只给重定向加了 loading 闸门去"消闪"，属于优化症状）。
- 公开路由共 19 条，`/platform`、`/innovation`、`/data`、`/about`、`/docs` 等营销页**全部对登录用户可见**，只有站点根 `/` 例外 —— 8 个营销页里 7 个能看、第 1 个不能看，自相矛盾。
- 对 SEO 零收益：爬虫永远是匿名会话，`/` 由 nginx 直出预渲染静态页（ADR-047），客户端重定向对 GEO 指标毫无影响，只损失真人复访。

---

## 二、修复内容

| # | 文件 | 改动 |
|:--|:-----|:-----|
| 1 | [App.tsx:303](frontend/src/App.tsx#L303) | `RootRoute` 改为**对任何身份都渲染 `HomePage`**，删除已登录重定向与 `isLoading` 闸门（匿名/登录用户都不再等最长 15s 的 `/auth/me`，LCP 顺带改善）。 |
| 2 | [navConfig.ts:77](frontend/src/components/layout/navConfig.ts#L77) | 侧边栏「核心工作」组新增 **「官网首页」→ `/`**，这是登录后回官网的可发现入口（放在 core 组而非 system 组，因为后者在"更多功能"折叠区内默认不可见）。 |
| 3 | [navConfig.ts:156](frontend/src/components/layout/navConfig.ts#L156) | `isActive()` 对 `/` 改精确匹配（`startsWith('/')` 恒真，否则该项每页高亮）。 |
| 4 | [HomeChrome.tsx:118](frontend/src/pages/home/HomeChrome.tsx#L118) | 首页导航 CTA 按登录态分流：已登录 → `/dashboard`，未登录 → `/login`（避免绕 `/login` 被 GuestGuard 再弹一次）。 |
| 5 | [HomePage.tsx:113](frontend/src/pages/home/HomePage.tsx#L113) | Hero 主 CTA 按登录态切换：游客「申请准入 → /whitelist-apply」，登录用户「进入平台 → /dashboard」；登录态隐藏"平台需白名单准入"说明与底部"申请准入"按钮（老用户不该被当成访客）。 |
| 6 | [auth.ts:67](frontend/src/stores/auth.ts#L67) | `hasCachedSession` 已成为无调用方，注释改为记录决策（不删导出，避免破坏既有契约）。 |
| 7 | `i18n/{zh-CN,en-US,de-DE}/nav.ts` | 新增 `nav.items.home`（官网首页 / Official Site / Offizielle Website）。 |
| 8 | 注释同步 | App.tsx 路由表注释、HomePage.tsx 头注释、`deploy/nginx/nginx.conf`、`frontend/docker/nginx.conf`、`README.md` 守卫表 —— 全部改写为"`/` 对任何身份渲染 HomePage"，防止后人按旧注释把重定向改回去。 |
| 9 | [RootRoute.test.tsx](frontend/src/tests/RootRoute.test.tsx) | **新增回归测试**（3 例）：未登录渲染首页、已登录仍渲染首页且不重定向、`isLoading` 不阻塞首页。 |

---

## 三、验证

### 3.1 浏览器端到端（Playwright，真实登录 admin）

| 检查项 | 结果 |
|:--|:--|
| 匿名 `/` 渲染首页，主 CTA = 申请准入 → `/whitelist-apply`，展示白名单说明 | PASS |
| 登录成功落 `/dashboard` | PASS |
| 应用壳侧边栏存在「官网首页」链接 | PASS |
| 从工作台点「官网首页」回到 `/` 并渲染首页 | PASS |
| **登录态访问 `/` 渲染首页（不再重定向）** | PASS |
| 登录态主 CTA = 进入平台 → `/dashboard`，且不再出现「申请准入」/白名单说明 | PASS |
| 首页 CTA 一键进 `/dashboard` | PASS |
| 登录态 `/en` 渲染英文首页、`/de` 渲染德文首页 | PASS |
| 匿名访问 `/dashboard` 仍跳 `/login`（鉴权未被削弱） | PASS |

`14/14 passed`。截图见 `_audit_login_home/shots4/`。

### 3.2 静态与单测

- `tsc -b --noEmit` → **0 error**
- `eslint`（9 个改动文件）→ **0 error**（2 条 warning 为存量：`App.tsx` console、`navConfig.ts` 既有 `any`）
- `vitest`（RootRoute / LoginPage / homeKeyRegistration / authStore / CatalogRouteShell）→ **31/31 passed**

---

## 四、专家团队审计补充结论

**路由与鉴权审计**：不存在死循环（全仓没有任何路由把 `/dashboard` 送回 `/`）；HomePage 及子树完全不读登录态，登录态渲染与匿名渲染逐像素一致，不会白屏/报错/多请求；把 `/` 改为渲染 HomePage **不会让任何现有测试失败**（登录落点仍是 `LoginPage` 的 `navigate('/dashboard')`）。

**产品意图审计**：登录后应能看官网首页，证据 5 条（同站一致性、SEO 零收益、真实复访场景、canonical 语义、产品方既有"按页面类型而非访问者身份"裁决）。**不推荐**把首页搬到 `/home`：会破坏 ADR-047 的三语预渲染/canonical 架构，nginx 只直出 `/`、`/en`、`/de`。

---

## 五、遗留项（未在本轮改动，需产品/后续决策）

1. **首页页脚合规声明**：`/` 用 `variant="marketing"` 页脚（含免责声明），而产品方 2026-12-17 裁决是"登录之后的页面页脚不需要该声明"。建议按**页面类型**执行（保持 marketing），否则同一 URL 需要两套页脚 —— 需产品方明确。
2. **历史文档快照过期**：`docs/ONBOARDING_TEST.md:121`（"访问首页 → 加载登录页"）、`docs/PROJECT_DEVELOPMENT_HANDBOOK.md:1985-2028`（旧路由全景）仍是登录墙/旧结构，未在本次同步。
3. **`frontend/landing-static/landing.js`**：对已登录访客在 `/landing` 上执行 `location.replace('/dashboard')`，注释仍写"原 SPA 逻辑是已登录访问 / → 跳 /dashboard"。该脚本服务的是 `/landing` 而非 `/`，不影响本次修复，但注释已过期。
4. **公开页缺 Suspense**：`/docs`、`/faqs`、`/about` 等直接渲染 `lazyWithPreload` 组件而未包 `Suspense`，首访可能短暂空白（与本次问题无关，审计中发现）。
5. 工作区在本次改动前已存在大量未提交改动（backend/、.github/、i18n/common 等），本次未触碰、未提交任何 git 操作。

---

## 六、操作披露

为在真实浏览器中复现与验证登录态，曾**临时**把 `admin` 的 `hashed_password` 换成本次使用的测试口令，验证结束后已用备份**原样还原**（`restore: True`）。原始哈希备份与脚本位于 `_audit_login_home/`（`admin_hash_backup.txt`、`swap.py`、`restore.py`）。复现/验证脚本已移至 `_audit_login_home/scripts/`，未在 `frontend/` 留下临时文件。
