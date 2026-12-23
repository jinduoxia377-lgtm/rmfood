# ADR-047: 首页 GEO 生成式引擎优化与构建期预渲染

- 状态: ✅ 已接受（P0 根因已实施；多语言 URL 化列为后续）
- 日期: 2026-12-03
- 领域: 前端 / GEO / SEO / 构建流程
- 关联: [ADR-009 前端架构与状态管理](./ADR-009-前端架构与状态管理策略.md)

## 背景与问题

首页 `/` 原本是纯客户端渲染（CSR）的 SPA 空壳：`frontend/index.html` 只含 `title` + `meta description`，所有 GEO（Generative Engine Optimization，生成式引擎优化）信号——JSON-LD 结构化数据、canonical、og:/twitter: 系列、以及首屏可见正文——全部锁在 `HomeSEO.tsx` 的 `useEffect` 里，经 `components/seo/head.ts` 用 `document.createElement + appendChild` 动态注入 DOM。

**核心缺陷**：不执行 JavaScript 的 AI 爬虫（GPTBot / ClaudeBot / PerplexityBot / Google-Extended / OAI-SearchBot 等）抓取 `https://rmfood.cn/` 时，拿到的是约 3.6KB（dev）/ 8.8KB（生产）的空白壳——零结构化信号、零正文。首页在生成式引擎眼里等同"无内容的空白页"。

经 3 位专家（技术实现 / 内容可引用性 / 多语言一致性）并行审查 + lead 亲验（dev 与生产初始 HTML 均 `JSON-LD/canonical/og:title = False`）确认，这是 GEO 的**致命单点故障**，其余所有优化在它解决前均无效。

## 决策

### D1：构建期预渲染（方案 B — 无浏览器依赖）✅ 已实施

在 `vite build` 之后，用纯 Node 脚本 `frontend/scripts/home-snapshot.mjs` 对 `dist/index.html` 做构建期注入，不引入 Puppeteer/Chromium 重依赖：

```
"build": "tsc -b && vite build && node scripts/home-snapshot.mjs"
```

脚本职责：
1. 从 `src/i18n/zh-CN/pages/home.ts` 读取真实 zh-CN 文案对象（**单一事实源**，不复制字符串，杜绝与源翻译漂移）。
2. 组装 `<head>` 全套 GEO 信号：title / description / keywords / canonical / og:* / twitter:* / JSON-LD（Organization + WebSite + SoftwareApplication），与 `HomeSEO.tsx` 逐字段对齐，所有 URL 严格 `https://rmfood.cn`（协议纪律，生产 https 不可达）。
3. 组装 `#root` 内首屏可见快照：hero 标题/副标题 + about 段落 + 6 个数据资产 label/value + 平台能力要点 + 页脚品牌，根节点带 `data-prerendered="home-zh-CN"` 标记。

**hydration 纪律**：React 的 `createRoot().render()` 会*清空* `#root` 既有 children 再挂载，因此静态快照在 JS 加载后被正常接管、不会触发 hydration mismatch 报错。快照仅作首屏 SEO 兜底。

**被否决的方案**：
- vite-plugin-prerender（方案 A）：依赖 Puppeteer 下载 Chromium，构建重、CI 易失败——**否决**。
- 升级 Next.js/Remix SSR：与现有 nginx 纯静态 + 无 Node 运行时部署架构根本冲突——**否决**。

### D2：多语言 URL 化（hreflang 前置）✅ 已实施（2026-12-03）

现状：三语（zh-CN/en-US/de-DE）共用同一 URL `https://rmfood.cn/`，靠 `i18n.changeLanguage` 前端切换。搜索引擎抓取的静态 HTML 永远是中文，en/de 内容只在 JS 执行后存在。**即使补 hreflang 标签，因缺 per-language 独立可索引 URL 也无效。**

已实施（仅首页三语，登录后功能页对 AI 爬虫无意义故不做全站）：
1. **三语预渲染**：`home-snapshot.mjs` 扩展为循环产出 `dist/index.html`(zh)、`dist/en/index.html`、`dist/de/index.html`，各自 canonical 自指、注入 hreflang 四标签（zh-CN/en-US/de-DE + x-default→zh）、og:locale:alternate、`<html lang>` 对应。
2. **nginx 精确 location**：`deploy/nginx/nginx.conf` 仿 `/landing` 加 `location = /en`、`= /de`（+ `/en/`→301 `/en` 规范化），直吐对应静态页，请求不进 SPA。随 `Dockerfile COPY frontend/dist/` 自动进镜像。
3. **SPA 接管两处补修**（消除真人访客语言跳变）：`App.tsx` 加 `/en` `/de` 路由（指向 RootRoute，绕开通配 `*`→/404）；`i18n.ts` 初始语言读 URL 路径（`langFromPath()`，/en→en-US、/de→de-DE，URL 权威于 localStorage）。
4. **语言切换同步 URL**：`HomePage.tsx` 的 `change()` 切英/德走 `window.location.assign('/en'|'/de')` 整页加载（拿对应预渲染页），切中回 `/`。

验证：`/`、`/en`、`/de` 生产各返回 200 + 正确 canonical + hreflang×4 + JSON-LD + 对应 `<html lang>`；`/landing`、`/api/health` 回归 200。

## 已落地的 GEO 修正（本次一并完成）

| 项 | 改动 | 文件 |
|---|---|---|
| applicationCategory 合规定位 | `MedicalApplication` → `BusinessApplication`（平台定位为"辅助研发"，非医疗软件，避免触发 AI 拒答/强加医疗免责） | `HomeSEO.tsx:77` |
| 虚假信任信号 | 删除不可达的 `sameAs: ['https://github.com/rmfood']`（空优于虚假） | `HomeSEO.tsx:54` |
| 多语言实体一致性 | `contactPoint.availableLanguage` 补齐为 `['zh-CN','en-US','de-DE']` | `HomeSEO.tsx:60` |
| Neo4j 数字准确性 | 静态回落 `14.7K` → `1,215` 节点（live 实测 `graphNodes=1215`，原值虚高 12 倍），三语同步 | 三语 `pages/home.ts` |
| stories 死文案 | 清理残留虚高数字（14.7K 实体/24 万边），三语 grep 复查无残留 | 三语 `pages/home.ts` |
| description 长度 | en 286→145 字符、de 336→139 字符（≤160 GEO 上限） | en-US/de-DE `pages/home.ts` |
| robots.txt | 新建，显式允许 GPTBot/ClaudeBot/PerplexityBot/Google-Extended/OAI-SearchBot 等 AI 爬虫 | `frontend/public/robots.txt` |
| sitemap.xml | 新建，含 `/`、`/landing`、`/databases`、`/formulas`、`/formulas/cases` | `frontend/public/sitemap.xml` |
| favicon 品牌 | `/vite.svg`（脚手架默认）→ `/favicon.svg` + `apple-touch-icon` | `frontend/index.html` |

## 验证结果

- `npm run build` exit 0，`[home-snapshot] ✅ 已注入 dist/index.html（14.1 KB）`。
- 构建自动产出的 `dist/index.html`（14389 字节，原 3613 空壳）经 UTF-8 复核：`BusinessApplication`/`canonical`/`og:title`/`og:image`/`莱茵分子`/`TCMSP`/`Neo4j`/`data-prerendered` 全部 True。
- `dist/robots.txt`、`dist/sitemap.xml` 正确进入产物。
- `npx tsc --noEmit` exit 0（三语文案改动类型安全）。

## 后果与风险

- **正向**：AI 爬虫首次能读到首页全量 GEO 信号与正文，首页具备被生成式引擎引用的基础。
- **快照维护**：快照文案来自 zh-CN home.ts 单一事实源，首页文案改动会自动反映到下次 build 的快照；但若首页结构大改（新增 section），需同步更新 `home-snapshot.mjs` 的快照组装逻辑。
- **多语言 GAP 未闭环**：en/de 对生成式引擎仍不可见（D2 未实施）。这是已知遗留，需独立排期做 URL 语言化。
- **canonical 单一**：首页与落地页 canonical 互不争抢（首页持根域 `/`，落地页持 `/landing`），符合既有决策。

## 参考

- 审查结论存档：跨会话记忆「RMFOODFP 首页 GEO 审查结论：CSR空壳致AI不可见」
- GEO 信号注入助手：`frontend/src/components/seo/head.ts`
- 预渲染脚本：`frontend/scripts/home-snapshot.mjs`