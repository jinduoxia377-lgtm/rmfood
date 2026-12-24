# 页面标题适配 — 实施记录（2026-12-24）

> 对应评审报告：`docs/reports/page-title-adaptation-review-2026-12-24.md`
> 结论：**全站 100+ 条路由已有与实际页面匹配的浏览器标签页标题**，公开页静态预渲染标题与 SPA 运行时标题逐字一致。

---

## 1. 四个待决策项：按报告推荐值执行

| 决策项 | 采用 | 说明 |
|:--|:--|:--|
| 营销页标题格式 | `{页面名} · {站点名}` | 例：`平台能力 · 莱茵分子` / `Platform · RMFOOD` |
| 新闻后缀 | **保留**「莱茵新闻 / Rhein News」子品牌 | `/news` 为 `莱茵新闻`（不追加站点名）；分类/标签/文章由 `NewsSEO` 细化 |
| 详情页模板 | `{名称} · {类型} · {站点名}` | 名称超长截断：中文 16 字 / 英德 32 字符，超出以 `…` 结尾 |
| 应用页 noindex | 是 | 全部受保护路由 + 认证页写 `robots=noindex, nofollow` 并清空 canonical / JSON-LD / description |

站点名取值：`pages.home.seo.siteName` → 中文 `莱茵分子`、英/德 `RMFOOD`。分隔符统一为 `·`（U+00B7，两侧带空格）。

---

## 2. 改动清单

### 阶段 0 · 止血（3 处标题值错误 + 404 归属）

| 文件 | 改动 |
|:--|:--|
| `frontend/src/i18n/{zh-CN,en-US,de-DE}/pages/about.ts` | `seo.title` 从 `药食同源 配方研发平台 关于 — 莱茵分子 RMFOOD` 之类畸形串改为 `关于平台 · 莱茵分子` / `About the Platform · RMFOOD` / `Über die Plattform · RMFOOD` |
| `frontend/src/i18n/{zh-CN,en-US,de-DE}/pages/landing.ts` | 落地页标题追加「（抢先体验）/ (Preview) / (Vorschau)」，不再与首页标题逐字相同 |
| `frontend/src/App.tsx` | `/404` 从 `AuthGuard` 子路由移到公开层 —— 此前游客访问不存在路径会 `* → /404 → /login`，永远看不到 404 页 |
| `frontend/index.html` | 静态兜底标题去掉 `\| 从想法到配方，一气呵成`，与运行时首页标题一致（生产由预渲染覆盖，`spa.html` 回退外壳沿用本行） |

### 阶段 1 · 统一标题机制

| 新增文件 | 职责 |
|:--|:--|
| `frontend/src/i18n/{zh-CN,en-US,de-DE}/titles.ts` | `titles.routes.*`（页面名）+ `titles.detail.*`（详情类型），三语各 47 条 |
| `frontend/src/config/routeTitles.ts` | 路由 → 标题规则表（115 条），字段：`pattern / key / raw / seo / noindex / detail / lng` |
| `frontend/src/utils/documentTitle.ts` | 唯一 `<title>` 写入器：`composePageTitle` / `composeDetailTitle` / `applyDocumentTitle` / `installDocumentTitle`；非 SEO 页 head 收敛 |
| `frontend/src/hooks/usePageTitle.ts` | 详情页登记实体名（`Map<pathname, name>`，卸载即清理） |

注册与接线：
- `frontend/src/i18n/{zh-CN,en-US,de-DE}/index.ts` — `titles` 作为 `pages.*` 的**兄弟**命名空间合并（与 `common` / `nav` 同范式）。
- `frontend/src/App.tsx` — `useEffect(() => installDocumentTitle(router), [])`；导出 `router` 供覆盖率测试遍历。
- `frontend/scripts/i18n-key-guard.mjs` — `NAMESPACES` 加入 `titles`，三语 key 漂移进 CI。

**为什么用 `router.subscribe` 而不是每页 `useEffect`**：懒加载页面在 chunk 到达前不挂载，组件方案会让标签页先显示 `index.html` 的静态标题（改造前实测 `/peptide-dictionary` 约 7s 后才变正确）。`router.subscribe` 在导航完成瞬间同步写入，首帧即正确。

### 阶段 2 · 详情页动态标题 + 应用页 noindex

`usePageTitle(...)` 接入 11 个详情页：

`FormulaDetailPage`（配方名）、`FormulaEditPage`、`ExperimentDetailPage`（实验名）、`ExperimentEditPage`、`ExperimentSharePage`、`BatchDetailPage`（批号）、`OrganizationDetail`（组织名）、`FormulaCaseDetailPage`（案例标题）、`PeptideCatalogDetailPage`（多肽名，含英文名优先）、`PublicPeptideSequenceDetailPage`（序列号）、`HerbCatalogDetailPage`（药材名，含英文名优先）。

非 SEO 路由进入时统一执行 head 收敛：`robots=noindex, nofollow`、移除 `link[rel=canonical]`、`link[rel=alternate][data-hreflang]`、`meta[name=description|keywords]`、`script[data-seo-script]`。站点级 JSON-LD（`data-site-jsonld`）不受影响。

### 阶段 3 · 公开页与预渲染对齐

| 文件 | 改动 |
|:--|:--|
| `frontend/src/components/seo/PageSEO.tsx` | `title` 变为可选，缺省时按 `path` 从 `routeTitles.ts` 解析；`document.title` 统一走 `composePageTitle`；`og:title` / 面包屑 / JSON-LD `name` 用纯页面名 |
| `frontend/src/pages/public/{Docs,Faqs,ApiDocs,Careers,Privacy,Terms,About}Page.tsx` | 删除 7 处硬编码标题串，标题只有一个数据源 |
| `frontend/src/pages/home/HomeSEO.tsx` | 删除 `SECTION_SEO.titleKey`，页面名改由 `matchRouteTitle(seoPath)` 解析；`document.title` 走 `composePageTitle`；`AboutPage` JSON-LD 名称改用 `titles.routes.aboutPlatform` |
| `frontend/scripts/home-snapshot.mjs` | 新增 `loadAllTitleTrees()`，section 页标题按 `{titles.routes.*} · {siteName}` 生成 —— 静态 HTML 与运行时逐字一致 |

### 阶段 4 · 测试

| 文件 | 覆盖 |
|:--|:--|
| `frontend/src/config/__tests__/routeTitles.test.ts` | 遍历 `router.routes` 断言**每条路由都有标题规则**（新增页面未登记即红灯）、静态段优先、raw/seo/lng 语义、拼接与截断 |
| `frontend/src/utils/__tests__/documentTitle.test.ts` | 123 条规则逐条断言实际 `document.title`（含 52 条无法登录点检的应用页）、三语切换、详情页名称、head 收敛 |
| `frontend/src/i18n/__tests__/titlesKeyRegistration.test.ts` | `titles.*` 三语 key 一致、无空值；路由表引用的每个 key（含 `nav.items.*` / `pages.*`）三语都存在 |
| `frontend/src/components/ai/features/__tests__/e2e/page-titles.spec.ts` | Playwright：16 条公开页标题、en/de、未知路径落 404、`/docs → /login` SPA 跳转后标题 + noindex + canonical 移除 |

---

## 3. 验证证据

### 3.1 单测

```
src/config/__tests__/routeTitles.test.ts              172 passed
src/utils/__tests__/documentTitle.test.ts             124 passed
src/i18n/__tests__/titlesKeyRegistration.test.ts        4 passed
```

`npm run i18n:guard` → `[i18n-key-guard] OK - zh-CN / en-US / de-DE keys in sync`

### 3.2 构建与预渲染（`npm run build` 全绿）

| 静态页 | 预渲染 `<title>` |
|:--|:--|
| `dist/index.html` | 莱茵分子 — 药食同源 AI 配方研发平台 |
| `dist/platform/index.html` | 平台能力 · 莱茵分子 |
| `dist/innovation/index.html` | 研发创新 · 莱茵分子 |
| `dist/data/index.html` | 数据底座 · 莱茵分子 |
| `dist/stories/index.html` | 应用案例 · 莱茵分子 |
| `dist/about-platform/index.html` | 关于平台 · 莱茵分子 |
| `dist/en/platform/index.html` | Platform · RMFOOD |
| `dist/de/platform/index.html` | Plattform · RMFOOD |
| `dist/en/about-platform/index.html` | About the Platform · RMFOOD |

### 3.3 运行时逐路由实测（headless Chrome CDP，dev server :3000）

| 路由 | 运行时 `<title>` | robots | canonical |
|:--|:--|:--|:--|
| `/` | 莱茵分子 — 药食同源 AI 配方研发平台 | index | https://rmfood.cn/ |
| `/docs` | 帮助文档 · 莱茵分子 | index | https://rmfood.cn/docs |
| `/faqs` | 常见问题 · 莱茵分子 | index | https://rmfood.cn/faqs |
| `/about` | 公司简介 · 莱茵分子 | index | https://rmfood.cn/about |
| `/platform` | 平台能力 · 莱茵分子 | index | https://rmfood.cn/platform |
| `/innovation` | 研发创新 · 莱茵分子 | index | https://rmfood.cn/innovation |
| `/data` | 数据底座 · 莱茵分子 | index | https://rmfood.cn/data |
| `/stories` | 应用案例 · 莱茵分子 | index | https://rmfood.cn/stories |
| `/about-platform` | 关于平台 · 莱茵分子 | index | https://rmfood.cn/about-platform |
| `/login` | 登录 · 莱茵分子 | noindex | — |
| `/forgot-password` | 找回密码 · 莱茵分子 | noindex | — |
| `/404`、`/unknown-route-xyz` | 页面未找到 · 莱茵分子 | noindex | — |
| `/news` | 莱茵新闻 | index | https://rmfood.cn/news |
| `/peptide-dictionary` | 食源活性多肽 · 莱茵分子 | index | https://rmfood.cn/peptide-dictionary |
| `/landing` | 莱茵分子 — 药食同源 AI 配方研发平台（抢先体验） | index | https://rmfood.cn/landing |
| `/en/platform` | Platform · RMFOOD | index | https://rmfood.cn/en/platform |
| `/de/platform` | Plattform · RMFOOD | index | https://rmfood.cn/de/platform |

SPA 跳转（改造前 canonical 残留的那条路径）：

```
/docs  →  title=帮助文档 · 莱茵分子  canonical=https://rmfood.cn/docs  robots=index…
点击「登录」
/login →  title=Sign in · RMFOOD    canonical=(null)              robots=noindex, nofollow
```

`/unknown-route-xyz` 现在稳定落在 `/404`（改造前会因 AuthGuard 弹到 `/login`）。

---

## 4. 已知遗留（不在本次范围）

1. **`catalogI18nParity.test.ts` 2 条失败为预存在**：目录字段标签 33 vs 断言 32、数据字段 22 vs >30，源自工作区中未提交的 `knowledge/peptide-*.json` 目录数据变更（该文件 diff 为 664 插入 / 516 删除），与标题改造无关。本次改造开始前的第一次回归就已经是这个状态。
2. **应用页标题依赖 UI 当前语言**（路径无语言前缀时）：英文界面下 `/dashboard` 得到 `Dashboard · RMFOOD`，与页面正文语言一致，属预期。
3. **`NotFoundPage` 快捷入口图标色类名笔误（已修，见第 9 节）**：`text-[var(--color-primary-text)]0` 末尾多一个 `0`，该 class 不生效。排查后发现是**全站 98 处**同一问题，已单独修复。

### 收尾补丁 1：canonical 前缀改按 URL 推导

排查中发现 `PageSEO` / `NewsSEO` / `HomeSEO` / 落地页 `SEO` 的 canonical 前缀取自 `i18n.language`，于是**英文会话访问无前缀 URL 时会自指到 `/en/…`**：`/news` 的规范地址被写成 `https://rmfood.cn/en/news`，`/peptide-dictionary` 同样。这会让中文 URL 与英文 URL 互相声明对方为规范地址。

已改为从 `window.location.pathname` 取前缀（`localePrefixOfPath`），canonical 与 URL 严格一致，hreflang 仍按三种语言各自生成。实测：

| 会话语言 | URL | 修复前 canonical | 修复后 canonical |
|:--|:--|:--|:--|
| en | `/news` | `…/en/news` | `…/news` ✅ |
| en | `/peptide-dictionary` | `…/en/peptide-dictionary` | `…/peptide-dictionary` ✅ |
| en | `/en/peptide-dictionary` | `…/en/peptide-dictionary` | 不变 ✅ |
| de | `/de/news` | `…/de/news` | 不变 ✅ |

### 收尾补丁 2：带语言前缀的中文页不再 404

`/en/docs`、`/de/faqs`、`/en/login` 这类「加了语言前缀、但该页只有中文版」的 URL 此前落到 `*` 兜底 → `/404`，从旧链接或搜索快照进来的用户就是死路。

兜底路由改为 `components/routing/LocaleFallbackRedirect.tsx`：剥掉 `/en` `/de` 前缀后，命中「仅中文的公开页」白名单就跳回该页（**保留 search/hash**，`/en/auth/reset-password?token=…` 的令牌不丢），其余路径仍走 404 —— 不能把 `/en/根本不存在的路径` 也跳回中文页，那会抹掉 404 语义。

实测：`/en/docs → /docs`、`/de/privacy → /privacy`、`/en/unknown-xyz → /404`、`/en/auth/reset-password?token=abc → /auth/reset-password?token=abc`。

### 收尾补丁 3：原料目录详情页补 SEO，并锁定「详情页 title 归属」

三个目录详情页（`PeptideCatalogDetailPage` / `HerbCatalogDetailPage` / `PublicPeptideSequenceDetailPage`）此前完全没有 SEO 组件，`<title>` 有了但 canonical / robots / og / JSON-LD 全缺。现已挂上 `PageSEO`（`localized`，按 URL 前缀自指）。

同时发现一个冲突：`PageSEO` 也会写 `document.title`，与 TitleManager 的详情页写法（`名称 · 类型 · 站点名`）不一致，两套写法会互相覆盖、来回闪。现在 `PageSEO` 遇到 `routeTitles` 里标了 `detail` 的路由**只写 head、不碰 title**，并加了 `PageSEO.detailTitle.test.tsx` 锁住这个契约。

实测：

| 路由 | `<title>` | canonical |
|:--|:--|:--|
| `/peptide-dictionary/LP-01` | Lactotripeptide · Peptide Details · RMFOOD | `…/peptide-dictionary/LP-01` |
| `/herb-dictionary/1929` | 阿胶 · Herb Details · RMFOOD | `…/herb-dictionary/1929` |
| `/peptide-dictionary/sequence/PT-COL-58D3C8` | PT-COL-58D3C8 · Peptide Sequence Details · RMFOOD | `…/peptide-dictionary/sequence/PT-COL-58D3C8` |
| `/en/peptide-dictionary/LP-01` | Lactotripeptide · Peptide Details · RMFOOD | `…/en/peptide-dictionary/LP-01` |

> 路由表里这三条规则本来就带 `seo: true`，所以 TitleManager 不会给它们写 noindex；robots 完全由 `PageSEO` 决定，不存在「先 noindex 再 index」的时序竞争。

---

## 5. 回滚

标题机制与页面解耦，回滚按层进行：

- 只回滚样式/文案：改 `titles.ts` 或 `routeTitles.ts` 即可，无需动页面。
- 回滚整套机制：删除 `installDocumentTitle(router)` 那一行 `useEffect`，并把 `PageSEO` 的 `document.title` 恢复为 `title` 参数（其余 SEO head 逻辑不受影响）。
- 404 归属单独回滚：把 `/404` 路由移回 `AuthGuard` 子路由（不建议，会恢复「游客看不到 404」）。

---

## 6. 收尾补丁 4：404 页正文跟随界面语言

标签页标题按界面语言切换后，`NotFoundPage` 的正文仍是硬编码中文 —— 英文界面下会出现「标签页 Page not found、正文却是中文」的割裂，正是本次要消除的那类不一致。

新增 `pages.notFound`（`desc` / `back` / `dashboard` / `shortcutsLabel`，三语），h1 复用 `titles.routes.notFound`（与标签页标题同源，不会再漂移）；快捷入口标签复用 `nav.items.*`，顺带消掉「配方」与「配方管理」两套叫法。

实测（英文界面）：`/404` 的 h1 = `Page not found`、正文 = `The page you are looking for does not exist or has been moved…`、按钮 = `Go back` / `Back to workspace`，与标签页标题一致。

## 7. e2e 结果（真实浏览器）

`npx playwright test page-titles.spec.ts --project=chromium` → **24 passed (1.3m)**

覆盖：16 条公开页标题、en/de 语言切换、未知路径落 404、`/docs → /login` SPA 跳转后标题 + noindex + canonical 移除、受保护路由落登录页、`/en/docs → /docs` 语言前缀回退、`/en/unknown-route-xyz → /404`、canonical 跟随 URL 前缀。

## 8. 提交记录

| commit | 内容 |
|:--|:--|
| `9212a812` | 全站页面标题按实际页面适配（机制 + 115 条路由规则 + 详情页动态标题） |
| `7402a75b` | 带语言前缀的中文页不再 404 |
| `4ff928a3` | 原料目录详情页补 canonical/JSON-LD，锁定详情页 title 归属 |
| `2bcd8a10` | 404 页正文跟随界面语言，补齐标题 e2e 用例 |

四个 commit 都在本地 `deploy-20261121` 分支，**尚未 push**。

---

## 9. 收尾补丁 5：98 处被 token 迁移截断的主题色 class

修 404 页文案时发现图标色不生效，追下去是全站问题：提交 `d4bc564f` 把 `text-warning-500` 这类写法批量换成主题变量时，替换串后面多留了一个 `0`。

```diff
- text-warning-500
+ text-[var(--color-warning-text)]0     ← 多了一个 0
```

arbitrary value 后面跟 `0` 不是合法 class，Tailwind 直接不生成规则，于是这些图标和文字一直走默认颜色 —— 主题色从未生效。全站共 **28 个文件、98 处**，涉及 primary / accent / warning / secondary / success / error 六个变量，已一次性去掉多余的 `0`（正则只匹配该模式，无其它改动）。

实测 `/404` 快捷入口：修复前四个图标与文字全是默认灰，修复后分别显示绿 / 紫 / 橙 / 蓝，与设计意图一致。

| commit | 内容 |
|:--|:--|
| `97e341af` | fix(theme): 修掉 98 处被 token 迁移截断的主题色 class |

## 10. 收尾补丁 6：同源截断的 `bg-*` 与重复 BOM

把前缀从 `text-` 放开到 `bg/border/ring/fill/stroke/from/to/via/…` 全量重扫，又抓到同一迁移的另一种截断 —— 这次是容器底色：

```diff
- bg-success-50
+ bg-[var(--color-success-container)]0     ← 同样多一个 0
```

共 **52 处**：51 处 `bg-[var(--color-*-container)]0`，外加 1 处 `dark:bg-[var(--bg-tertiary)]0/20`（这个的 `0` 卡在透明度斜杠前面）。这些徽章、状态卡、选中态此前**根本没有底色**。

判定方式是读 computed style，同一个元素两种写法对比：

| class | 实际计算值 |
|:--|:--|
| `bg-[var(--color-success-container)]` | `rgba(16, 185, 129, 0.12)` ✅ 生效 |
| `bg-[var(--color-success-container)]0` | `rgba(0, 0, 0, 0)` ❌ 不生效 |
| `text-[var(--color-warning-text)]` | `rgb(146, 64, 14)` ✅ |
| `text-[var(--color-warning-text)]0` | `rgb(15, 23, 42)`（默认色）❌ |

构建产物 CSS 也已确认：新写法有规则、旧写法已不存在。全量复扫残留 **0**。

**同时修掉自己引入的副作用**：批量脚本对原本已带 BOM 的文件重复写入了 BOM（4 个文件出现 2~3 个 BOM，其中 2 个已随 `97e341af` 提交），现统一收敛为 1 个。脚本后续改为先剥离再写回。

| commit | 内容 |
|:--|:--|
| `f17fe389` | fix(theme): 修掉 52 处被截断的容器底色 class，并修正重复 BOM |
