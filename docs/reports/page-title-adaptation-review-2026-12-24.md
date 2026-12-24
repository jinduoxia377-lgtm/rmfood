# 全站页面标题（document.title）适配审查报告

- 日期：2026-12-24
- 范围：`frontend/`（React 19 + react-router-dom v7 + i18next + Vite）
- 方法：路由全表静态审计 + 无头浏览器运行时实测（CDP，30+ 路由，含客户端跳转与语言切换）
- 结论：**问题成立且比反馈更严重** —— 不只是"标题不随页面变"，而是全站缺少统一的标题体系：约 60 条渲染路由没有标题、4 套写法并存、跨壳跳转会残留上一页的标题与 canonical、en/de 界面下标题仍是中文。

> **实施状态：已完成（2026-12-24）。** 四个待决策项按本报告推荐值落地，逐项改动、测试与运行时验证见
> [页面标题适配 — 实施记录](./page-title-implementation-2026-12-24.md)。

---

## 1. 结论速览

| # | 结论 | 严重度 |
|:--|:--|:--|
| 1 | 应用壳（AuthGuard + MainLayout）下 **52 条受保护路由**（含 `/404`）全部没有 `document.title`，标签页恒为 `index.html` 的静态标题 | P0 |
| 2 | 公开侧只有 4 个 SEO 组件（HomeSEO / PageSEO / NewsSEO / landing SEO）会写标题，覆盖约 20 个页面（44 条 URL）；其余 5 条认证页 + 3 条目录详情路由没有标题 | P0 |
| 3 | SPA 从公开页跳到无 SEO 组件的页面时，**标题、canonical、robots 全部残留**（实测 `/docs` → 点"登录"：URL 变 `/login`，标题仍是"帮助文档 — 莱茵分子 RMFOOD"，canonical 仍是 `https://rmfood.cn/docs`） | P0 |
| 4 | 认证页在 en/de 界面下标题仍是中文静态标题（实测 `/en` 会话下 `/login`：`<html lang="en-US">`，h1 英文，标题中文） | P0 |
| 5 | 标题格式有 4 套写法，分隔符 `—` / `·` / `|` / 空格混用，站点名 `莱茵分子` / `莱茵分子 RMFOOD` / `莱茵（厦门）分子生物科技有限公司 | RMFOOD` / `莱茵新闻` 并存 | P1 |
| 6 | `/about-platform` 标题为"药食同源 配方研发平台 关于 — 莱茵分子 RMFOOD"，语序与分隔符均错乱 | P1 |
| 7 | `/landing` 与 `/` 的中文标题**逐字相同**（重复标题） | P1 |
| 8 | 营销页用口号当标签页标题（`/platform` → "四大能力支柱，支撑全链路研发"），用户无法从标签页识别当前页面 | P1 |
| 9 | 目录页标题"迟到"：`/peptide-dictionary` 首屏先显示静态标题，2.5s 时仍是静态标题，约 7s 后才变成"食源活性多肽"（懒加载 chunk + 取数 + 挂载） | P1 |
| 10 | 开发环境与生产环境首页标题不一致：dev 为 `… | 从想法到配方，一气呵成`，生产预渲染为 `…`（无后半句） | P1 |
| 11 | 动态详情页标题不随实体变化（配方名 / 实验名 / 文章名 / 药材名 / 批号），目录详情页连标题都没有（实测 `/peptide-dictionary/LP-01`：h1"乳三肽"，标题是站点静态标题） | P2 |
| 12 | 7 个信息页的 SEO 标题在组件里硬编码中文（`title="帮助文档 — 莱茵分子 RMFOOD"`），无法走 `t()`，与全站三语策略不一致；且全站没有 `noindex` 区分公开页与应用页 | P2 |
| 13 | 没有任何标题回归测试，`i18n-key-guard.mjs` 的 `NAMESPACES` 只含 `['ai','common','nav']`，`pages.*` 的错值（如 about.seo.title）永远进不了 CI | P2 |

---

## 2. 审查范围与现状全景

### 2.1 路由与标题覆盖矩阵

| 路由域 | 路由数 | 标题来源 | 现状 |
|:--|:--|:--|:--|
| 首页 `/`、`/en`、`/de` | 3 | `HomeSEO` | ✅ 有标题，语言正确 |
| 营销 section（`/platform` `/innovation` `/data` `/stories` `/about-platform`，各含 `/en` `/de`） | 15 | `HomeSEO` + `SECTION_SEO` | ⚠️ 有标题但用营销口号；about-platform 格式错乱 |
| 信息页（`/docs` `/api-docs` `/faqs` `/about` `/careers` `/privacy` `/terms`） | 7 | `PageSEO`（标题由页面组件硬编码传入） | ⚠️ 分隔符/站点名不统一 |
| 原料目录（`/peptide-dictionary` `/herb-dictionary`，各含 `/en` `/de`） | 6 | `PageSEO` | ⚠️ 标题无站点名；**详情路由 3 条完全无标题** |
| 新闻（`/news` + `category/:slug` + `t/:tag` + `:slug`，各含 `/en` `/de`） | 12 | `NewsSEO` | ⚠️ 站点名用子品牌"莱茵新闻" |
| 落地页 `/landing` | 1 | landing `SEO` | ⚠️ 与首页同标题 |
| 认证/邀请（`/login` `/forgot-password` `/auth/reset-password` `/whitelist-apply` `/invitations/accept`） | 5 | **无** | ❌ 静态标题 |
| 应用壳（`MainLayout` 下） | 52（含 `/404`） | **无** | ❌ 静态标题 |
| 兜底 `*` → `/404` | — | 重定向 | ❌ 游客被弹到 `/login` |

> 全站路由 121 条 URL（含 `/en` `/de` 前缀与动态段）；其中只有约 20 个页面（44 条 URL）由 SEO 组件写标题，**约 60 条渲染路由没有任何标题**。

### 2.2 四套标题写法

| 来源 | 文件 | 写法 | 示例 | 问题 |
|:--|:--|:--|:--|:--|
| 静态 HTML | `frontend/index.html:31` | 品牌 — 定位 \| 口号 | `莱茵分子 — 药食同源 AI 配方研发平台 \| 从想法到配方，一气呵成` | 所有未设标题页面的兜底；dev/prod 不一致 |
| HomeSEO | `frontend/src/pages/home/HomeSEO.tsx:163` | `document.title = title` | `莱茵分子 — 药食同源 AI 配方研发平台`；section 页为营销口号 | 无站点名后缀 |
| PageSEO | `frontend/src/components/seo/PageSEO.tsx:74` | `document.title = title`（调用方传全串） | `帮助文档 — 莱茵分子 RMFOOD` | 页面内硬编码，en/de 不可用 |
| NewsSEO | `frontend/src/pages/news/NewsSEO.tsx:184` | `${title} · ${siteName}` | `莱茵新闻`、`文章标题 · 莱茵新闻` | 站点名是新闻子品牌 |
| landing SEO | `frontend/src/pages/landing/SEO.tsx:175` | `document.title = title` | `莱茵分子 — 药食同源 AI 配方研发平台` | 与首页重复 |

### 2.3 运行时实测（节选）

| 路由 | 实测 `document.title` | 首个 h1 | 判定 |
|:--|:--|:--|:--|
| `/` | 莱茵分子 — 药食同源 AI 配方研发平台 | 以分子之精准 承本草之智慧 | ✅ |
| `/en` | RMFOOD — AI Formula R&D Platform for Food-Medicine Homology | Molecular precision, applied to traditional wisdom | ✅ |
| `/platform` | 四大能力支柱，支撑全链路研发 | （无 h1） | ⚠️ 口号当标题 |
| `/about-platform` | 药食同源 配方研发平台 关于 — 莱茵分子 RMFOOD | 把典籍里的配伍智慧，交给可验证的现代科学 | ❌ 格式错乱 |
| `/docs` | 帮助文档 — 莱茵分子 RMFOOD | 帮助文档 | ⚠️ 分隔符 |
| `/api-docs` | API 参考 — 莱茵分子 RMFOOD | API 参考 | ⚠️ |
| `/about` | 公司简介 — 莱茵（厦门）分子生物科技有限公司 \| RMFOOD | 生物活性肽 从研发到生产 | ⚠️ 双分隔符 |
| `/peptide-dictionary` | 食源活性多肽（**约 7s 后才出现**，之前是静态标题） | 食源活性多肽 | ⚠️ 迟到 |
| `/peptide-dictionary/LP-01` | 莱茵分子 — 药食同源 AI 配方研发平台 \| 从想法到配方，一气呵成 | 乳三肽 | ❌ 无标题 |
| `/herb-dictionary` | 中药材库 | 中药材库 | ⚠️ 无站点名 |
| `/news` | 莱茵新闻 | 莱茵新闻 | ⚠️ 无平台站点名 |
| `/landing` | 莱茵分子 — 药食同源 AI 配方研发平台 | 对话式配方研发… | ❌ 与 `/` 重复 |
| `/login` | 莱茵分子 — 药食同源 AI 配方研发平台 \| 从想法到配方，一气呵成 | 融合分子生物学…（en 会话下为英文） | ❌ 无标题/语言错位 |
| `/404`、`/dashboard`、`/settings`、`/unknown-route` | 重定向到 `/login`，静态标题 | 登录页 | ❌ 未登录不可达 |
| `/docs` → 点击"登录"（客户端跳转） | **帮助文档 — 莱茵分子 RMFOOD**（canonical 仍 `https://rmfood.cn/docs`，robots 仍 index） | 登录页 | ❌ 残留 |
| `/en/docs`、`/de/faqs`、`/en/about` | 重定向到 `/login`（这些语言前缀页不存在） | 登录页 | ⚠️ 外链落点死胡同 |
| `/news/t/company` | `company · Rhein News`（tag slug 未人性化） | company | ⚠️ 标签名直接透出 |

### 2.4 首屏标题闪烁（实测）

所有 SEO 页面的标题都是"先静态、后正确"：页面 HTML 一落地就是 `index.html` 的静态标题，要等懒加载 chunk 下载 + 组件挂载 + `useEffect` 执行后才替换。

| 路由 | 首帧标题（`early`） | 稳定后标题 | 达到稳定的耗时 |
|:--|:--|:--|:--|
| `/docs` | 静态标题 | 帮助文档 — 莱茵分子 RMFOOD | ~1–2s |
| `/platform` | 静态标题 | 四大能力支柱，支撑全链路研发 | ~1–2s |
| `/peptide-dictionary` | 静态标题 | 食源活性多肽 | **> 2.5s，约 7s** |
| `/de/news` | 静态标题 | Aktuelles · Rhein News | 不稳定（实测多次停在静态标题） |

> 用户视角：打开页面后标签页先显示"莱茵分子 — 药食同源 AI 配方研发平台 | 从想法到配方，一气呵成"，随后才跳成页面标题——这正是"前端页面没有实时适配标题"的直接观感来源之一。全局 `TitleManager` 在路由变化时**同步**写入，可以消除这段空窗。

---

## 3. 专家审查结论

### 3.1 SEO / GEO 视角

1. **canonical 污染是比标题更严重的副作用**：`PageSEO` / `HomeSEO` / `NewsSEO` 都只在挂载时写 head，从不清理。SPA 从公开页跳走后，`<link rel="canonical">`、`meta[name=description]`、`meta[name=robots]`、JSON-LD 仍指向上一个公开页。实测 `/docs` → `/login` 后 canonical 仍是 `/docs`。这意味着登录页、应用页对外声明自己是 `/docs`，会被搜索引擎/爬虫误解为重复内容。
2. **应用页应显式 `noindex`**：受保护页面（配方、实验、组织、审计日志等）是私有数据界面，不应被索引。目前从公开页进入应用页后，robots 仍是 `index, follow, max-image-preview:large`。
3. **营销页标题建议改为"页面名 · 站点名"**：把口号留给 `<h1>` 与 `description`。标签页是用户识别"我在哪"的唯一线索，"四大能力支柱，支撑全链路研发"无法回答这个问题。若坚持用口号做 SERP 标题，也应至少带站点名后缀，避免无主标题。
4. **`/landing` 与 `/` 重复标题**会削弱两个 URL 的区分度；落地页应加限定词（如"抢先体验"），或直接 `noindex`（它本身是营销投放页）。
5. **`/about-platform` 的 `pages.about.seo.title` 三语都要修**（zh 语序错乱、en/de 同时出现 `—` 和 `|`）。
6. **预渲染与运行时必须同源**：`home-snapshot.mjs` 用 `pages.home.pillars.title` 等营销文案写静态 HTML；若运行时改为"页面名 · 站点名"，必须同步改脚本并重跑 `npm run build`（`tsc -b && vite build && node scripts/home-snapshot.mjs`），否则爬虫看到的口号标题与用户看到的不一致。

### 3.2 前端架构视角

**核心判断：这不是"给 40 个页面各加一行"的问题，而是缺一层路由级标题基础设施。**

四个候选方案对比：

| 方案 | 做法 | 侵入性 | 优点 | 缺点 |
|:--|:--|:--|:--|:--|
| A. 全局订阅 `router.subscribe` | `App.tsx` 创建 router 后订阅 state.matches | 1 个文件 | 覆盖所有路由，包括懒加载前的首帧；不依赖组件挂载 | 拿不到详情页数据；与 SEO 组件有竞争，需短路规则 |
| B. 集中路由标题表 + `<RouteTitle/>` 挂 `MainLayout` | 一个 `routeTitles.ts` + 一个组件 | 2 个文件 + 1 行 | 与路由表解耦、易测试、diff 小 | 公开页（不在 MainLayout 内）仍需单独处理 |
| C. 每页 `usePageTitle()` | 40+ 页面各调一次 | 40+ 文件 | 最显式 | 新页面必然遗忘；改动面大；无法保证覆盖率 |
| D. 扩展 SEO 组件 | 在 PageSEO 外再抽 AppSEO | 2 个文件 | 复用现有模式 | 每个页面仍要写一个组件调用，等价于 C |

**推荐：A + B 的组合**，即"全局 `TitleManager` + 集中路由标题表 + 详情页动态覆盖"：

- `TitleManager` 挂在 `App.tsx`（router 创建后订阅），覆盖公开页、认证页、应用页全部路由，**首帧即设置**，消除"标题迟到"；
- 路由 → 标题 key 的映射集中在 `frontend/src/config/routeTitles.ts`，并附一条覆盖率单测（遍历 `router.routes` 断言每条路由都有规则），杜绝"新页面忘了加标题"；
- 已有 4 个 SEO 组件的路由（`/`、`/en`、`/de`、5 个 section、7 个信息页、2 个目录列表、新闻 4 类、`/landing`）在表中标记 `seo: true`，`TitleManager` **短路跳过**，标题仍由 SEO 组件负责（公开页的 canonical/JSON-LD 逻辑不动）；
- 目录详情、配方详情等 8 条动态路由由页面调用 `usePageTitle(name)` 覆盖，未取到数据时回落到"类型 · 站点名"。

**代码骨架**（落点文件已标注）：

```ts
// frontend/src/config/routeTitles.ts（新增）
export interface RouteTitleRule {
  pattern: string;            // '/formulas/:id'，与 App.tsx 路由表一一对应
  key: string;                // 静态页名 i18n key
  detailKey?: string;         // 详情页"类型" key（如 titles.detail.formula）
  seo?: boolean;              // true = 由公开页 SEO 组件负责，TitleManager 跳过
  noindex?: boolean;          // 应用页/开发页
}

export const ROUTE_TITLE_RULES: RouteTitleRule[] = [
  { pattern: '/dashboard', key: 'nav.items.dashboard' },
  { pattern: '/formulas', key: 'nav.items.formulas' },
  { pattern: '/formulas/:id', key: 'nav.items.formulas', detailKey: 'titles.detail.formula' },
  // … 其余 50 条
  { pattern: '/docs', key: 'titles.routes.docs', seo: true },
  { pattern: '/peptide-dictionary/:code', key: 'pages.peptideCatalog.title', detailKey: 'titles.detail.peptide' },
];
```

```ts
// frontend/src/utils/title.ts（新增）
export function composeTitle(opts: {
  page?: string; name?: string; type?: string; site: string; detail?: boolean;
}): string {
  if (opts.detail && opts.name) return `${truncate(opts.name)} · ${opts.type} · ${opts.site}`;
  return opts.page ? `${opts.page} · ${opts.site}` : opts.site;
}
```

```ts
// frontend/src/config/TitleManager.tsx（新增，App.tsx 内 <TitleManager/> 或 router.subscribe 回调）
// 订阅 router 状态 → 解析 pathname → 命中规则 → composeTitle → document.title
// 命中 seo:true 时只清 noindex、不写标题；命中应用页时写标题并设 robots=noindex
```

```ts
// 详情页（8 处）调用
usePageTitle(formula?.name);   // 数据到位后覆盖为 "人参配伍方 · 配方详情 · 莱茵分子"
```

**为什么不用"每页加一行"**：项目已有 52 条受保护路由且仍在增长（新闻管理、组织、集成都是新加模块），逐页写法无法保证新增路由有标题；集中表 + 覆盖率测试可以把"忘记"变成 CI 失败。

**关键实现细节（易踩坑）**：

1. **顺序**：`TitleManager` 在导航发生时先写"页面名 · 站点名"，页面数据到位后由 `usePageTitle` 覆盖；页面卸载时清空覆盖值，避免带进下一页。
2. **SEO 短路**：`seo:true` 的路由不写标题，否则会与 SEO 组件的 `useEffect` 打架（两者都写 `document.title`，最后执行者胜，结果依赖挂载顺序）。
3. **head 清理**：从 SEO 页跳到非 SEO 页时，要移除 canonical / hreflang / JSON-LD，并设 `robots=noindex`；否则就是上文实测的 canonical 污染。
4. **语言**：标题必须随 `i18n.language` 重算（`TitleManager` 订阅 `languageChanged`），否则 `/en` 会话下切到 `/login` 仍是中文。
5. **`/404` 层级**：`/404` 当前在 AuthGuard 内（`App.tsx:1105-1112`），游客访问不存在路径会被 `*` 重定向到 `/404` 再被 AuthGuard 弹到 `/login`。应把 `/404` 提到公开层，并设 `noindex`。

### 3.3 国际化视角

**好消息**：key 底子不差。用与 `i18n-key-guard.mjs` 相同的 Vite SSR 方式加载三语 `index.ts` 并遍历，标题类 key 共 **117 个，三语全部存在，无缺失、无未翻译同值**。真正缺的是"把 key 接到 `document.title`"。

**需要修的值**：

| key | 现状 | 问题 | 建议 |
|:--|:--|:--|:--|
| `pages.about.seo.title` | zh `药食同源 配方研发平台 关于 — 莱茵分子 RMFOOD`；en/de 同时含 `—` 与 `\|` | 语序错乱、双分隔符 | `关于平台 · 莱茵分子` / `About the Platform · RMFOOD` / `Über die Plattform · RMFOOD` |
| `pages.landing.seo.title` | 与 `pages.home.seo.title` 逐字相同 | 两个 URL 重复标题 | 加"抢先体验"限定词 |
| `pages.news.meta.siteName` | `莱茵新闻` / `Rhein News` | 与平台站点名不一致 | 改平台站点名，或明确保留新闻子品牌 |

**站点名权威值**（`pages.home.seo.siteName`）：zh `莱茵分子` / en `RMFOOD` / de `RMFOOD`。新闻侧另有 `pages.news.meta.siteName` = `莱茵新闻` / `Rhein News`。

**统一模板（建议）**：

| 场景 | 模板 | zh | en | de |
|:--|:--|:--|:--|:--|
| 静态页 | `{页面} · {站点}` | 系统概览 · 莱茵分子 | Overview · RMFOOD | Übersicht · RMFOOD |
| 详情页 | `{名称} · {类型} · {站点}` | 三七配伍方 · 配方详情 · 莱茵分子 | Sanqi Formula · Formula Details · RMFOOD | … |
| 首页 | 不加后缀 | 莱茵分子 — 药食同源 AI 配方研发平台 | RMFOOD — AI Formula R&D Platform… | RMFOOD — KI-… |
| 404 | `{页面} · {站点}` | 页面未找到 · 莱茵分子 | Page not found · RMFOOD | Seite nicht gefunden · RMFOOD |

- **分隔符统一 `·`（U+00B7，两侧空格）**；首页品牌 lockup 保留 `—`（固定短语，且被预渲染固化）。
- **en/de 站点名用 `RMFOOD`**，不译"莱茵分子"（与 JSON-LD `Organization.name` 一致）。
- **长度**：zh ≤ 30 字，en/de ≤ 60 字符；详情页名称 zh 16 字 / en 32 字符封顶，用 `…` 截断，`{类型}`、`{站点}` 永不截断。
- **命名空间**：新增 `titles.*`（`frontend/src/i18n/<locale>/titles.ts`，三语 `index.ts` 作为顶层兄弟并入 `translation`，不要塞进 `pages`），叶子用 camelCase，与全仓既有 key 风格一致。

**新增量**：31 条应用路由可直接复用 `nav.items.<key>`（4 字，天然适配标签页宽度）；需新增约 **33 个 `titles.*` 叶子 + 2 个模板 key**。

**护栏**：`i18n-key-guard.mjs:28` 的 `NAMESPACES = ['ai','common','nav']` **不含 `pages.*`，也不含新 `titles`** —— 这是 about 标题错值能长期存活的根因。必须把 `titles`（以及 `pages`，若成本可接受）加入护栏，否则新 key 只有运行时才暴露。

### 3.4 QA 视角

**回归测试建议**：

| 层级 | 文件 | 断言 |
|:--|:--|:--|
| 单测 | `frontend/src/config/__tests__/routeTitles.test.ts`（新增） | ① 遍历 `router.routes` 断言每条路由都有规则（覆盖率）；② 规则 key 在三语中都存在；③ `composeTitle` 的截断/回落/空值 |
| 单测 | `frontend/src/i18n/__tests__/titlesKeyRegistration.test.ts`（新增） | 三语 `titles` 叶子集相等、非空、`{{placeholder}}` 集合一致 |
| e2e | `frontend/e2e/titles.spec.ts`（新增） | 公开路由逐条 `await expect(page).toHaveTitle(...)`；客户端跳转 `/docs` → `/login` 后标题与 canonical 正确；`/peptide-dictionary/LP-01` 标题为"乳三肽 · …"；`/404` 可达；en/de 会话下标题为对应语言 |

**手工验收清单**（上线前）：

1. 浏览器打开 10 个代表性页面，标签页标题各不相同且能识别页面；
2. `/docs` → 点"登录"，标签页立即变为"登录 · 莱茵分子"，DevTools 中 canonical 消失；
3. `/en` 会话下打开 `/login`，标题为英文；
4. 配方详情页打开一个真实配方，标题包含配方名；
5. 浏览器后退/前进，标题跟随；
6. `npm run build` 后检查 `dist/platform/index.html` 等预渲染页标题与运行时一致。

---

## 4. 全站标题映射表（zh / en / de）

> 下表为落地用精简版（覆盖全部 52 条受保护路由与 28 类公开路由）。key 标 **新增** 的落在 `titles.ts`。

### 4.1 公开路由

| 路由 | zh | en | de | key |
|:--|:--|:--|:--|:--|
| `/` `/en` `/de` | 莱茵分子 — 药食同源 AI 配方研发平台 | RMFOOD — AI Formula R&D Platform for Food-Medicine Homology | RMFOOD — KI-Rezeptur-F&E-Plattform für Arznei-Lebensmittel-Homologie | `pages.home.seo.title` |
| `/platform` | 平台能力 · 莱茵分子 | Platform · RMFOOD | Plattform · RMFOOD | 新增 `titles.routes.platform` |
| `/innovation` | 研发创新 · 莱茵分子 | Innovation · RMFOOD | Innovation · RMFOOD | 新增 |
| `/data` | 数据底座 · 莱茵分子 | Data Foundation · RMFOOD | Datenfundament · RMFOOD | 新增 |
| `/stories` | 应用案例 · 莱茵分子 | Case Studies · RMFOOD | Anwendungsfälle · RMFOOD | 新增 |
| `/about-platform` | 关于平台 · 莱茵分子 | About the Platform · RMFOOD | Über die Plattform · RMFOOD | `pages.about.seo.title`（改值） |
| `/docs` | 帮助文档 · 莱茵分子 | Help & Docs · RMFOOD | Hilfe & Dokumentation · RMFOOD | 新增 `titles.routes.docs` |
| `/api-docs` | API 参考 · 莱茵分子 | API Reference · RMFOOD | API-Referenz · RMFOOD | 新增 |
| `/faqs` | 常见问题 · 莱茵分子 | FAQ · RMFOOD | Häufige Fragen · RMFOOD | 新增 |
| `/about` | 公司简介 · 莱茵分子 | Company · RMFOOD | Unternehmen · RMFOOD | 新增 |
| `/careers` | 加入我们 · 莱茵分子 | Careers · RMFOOD | Karriere · RMFOOD | 新增 |
| `/privacy` | 隐私政策 · 莱茵分子 | Privacy Policy · RMFOOD | Datenschutz · RMFOOD | 新增 |
| `/terms` | 服务条款 · 莱茵分子 | Terms of Service · RMFOOD | Nutzungsbedingungen · RMFOOD | 新增 |
| `/login` | 登录 · 莱茵分子 | Sign in · RMFOOD | Anmelden · RMFOOD | 新增 `titles.routes.login` |
| `/forgot-password` | 找回密码 · 莱茵分子 | Forgot password · RMFOOD | Passwort vergessen · RMFOOD | `pages.auth.forgot.title` |
| `/auth/reset-password` | 重置密码 · 莱茵分子 | Set a new password · RMFOOD | Neues Passwort festlegen · RMFOOD | `pages.auth.reset.title` |
| `/whitelist-apply` | 申请白名单 · 莱茵分子 | Whitelist Application · RMFOOD | Whitelist-Bewerbung · RMFOOD | `pages.whitelist.pageTitle` |
| `/invitations/accept` | 组织邀请 · 莱茵分子 | Organization invitation · RMFOOD | Organisationseinladung · RMFOOD | 新增 |
| `/landing` | 莱茵分子 — 药食同源 AI 配方研发平台（抢先体验） | RMFOOD — AI Formula R&D Platform (Preview) | RMFOOD — KI-Plattform (Vorschau) | `pages.landing.seo.title`（改值） |
| `/peptide-dictionary` | 食源活性多肽 · 莱茵分子 | Food-Derived Bioactive Peptides · RMFOOD | Bioaktive Peptide · RMFOOD | `pages.peptideCatalog.title` |
| `/peptide-dictionary/:code` | {名称} · 食源多肽详情 · 莱茵分子 | {name} · Peptide Details · RMFOOD | … | 新增 `titles.detail.peptide` |
| `/peptide-dictionary/sequence/:code` | {code} · 肽序列详情 · 莱茵分子 | … | … | 新增 |
| `/herb-dictionary` | 中药材库 · 莱茵分子 | Chinese Medicinal Herbs · RMFOOD | Chinesische Arzneipflanzen · RMFOOD | `pages.herbCatalog.title` |
| `/herb-dictionary/:id` | {名称} · 中药材详情 · 莱茵分子 | {name} · Herb Details · RMFOOD | … | 新增 `titles.detail.herb` |
| `/news` | 莱茵新闻 | News · Rhein News | Aktuelles · Rhein News | `pages.news.list.title` |
| `/news/category/:slug` | {分类} · 莱茵新闻 | {category} · Rhein News | … | 动态 |
| `/news/t/:tag` | {标签} · 莱茵新闻 | {tag} · Rhein News | … | 动态 |
| `/news/:slug` | {文章标题} · 莱茵新闻 | {title} · Rhein News | … | NewsSEO 文章 |

### 4.2 应用壳路由（全部当前无标题）

| 路由 | zh | en | de | key |
|:--|:--|:--|:--|:--|
| `/dashboard` | 系统概览 · 莱茵分子 | Overview · RMFOOD | Übersicht · RMFOOD | `nav.items.dashboard` |
| `/formulas` | 配方管理 · 莱茵分子 | Formulas · RMFOOD | Formeln · RMFOOD | `nav.items.formulas` |
| `/formulas/new` | 新建配方 · 莱茵分子 | New Formula · RMFOOD | Neue Formel · RMFOOD | 新增 |
| `/formulas/:id` | {名称} · 配方详情 · 莱茵分子 | {name} · Formula Details · RMFOOD | … | 新增 `titles.detail.formula` |
| `/formulas/:id/edit` | {名称} · 编辑配方 · 莱茵分子 | {name} · Edit Formula · RMFOOD | … | 新增 |
| `/formulas/cases` | 案例库 · 莱茵分子 | Case Library · RMFOOD | Fallbibliothek · RMFOOD | `nav.items.caseLibrary` |
| `/formulas/cases/:id` | {名称} · 案例详情 · 莱茵分子 | {name} · Case Details · RMFOOD | … | 新增 |
| `/formulas/templates` | 配方模板 · 莱茵分子 | Formula Templates · RMFOOD | Formelvorlagen · RMFOOD | 新增 |
| `/formulas/compare` | 配方对比 · 莱茵分子 | Formula Comparison · RMFOOD | Formelvergleich · RMFOOD | 新增 |
| `/formulas/test` | 配方功能测试 · 莱茵分子 | Formula Feature Test · RMFOOD | … | 新增（noindex） |
| `/batches` | 生产批次 · 莱茵分子 | Batches · RMFOOD | Chargen · RMFOOD | `nav.items.batches` |
| `/batches/new` | 新建批记录 · 莱茵分子 | New Batch Record · RMFOOD | Neuer Chargeneintrag · RMFOOD | 新增 |
| `/batches/:id` | {批号} · 批记录详情 · 莱茵分子 | {batchNo} · Batch Details · RMFOOD | … | 新增 |
| `/trace/:mode` | 批次溯源 · 莱茵分子 | Batch Traceability · RMFOOD | Chargenrückverfolgung · RMFOOD | 新增 |
| `/experiments` | 实验管理 · 莱茵分子 | Experiments · RMFOOD | Experimente · RMFOOD | `nav.items.experiments` |
| `/experiments/new` | 新建实验 · 莱茵分子 | New Experiment · RMFOOD | Neues Experiment · RMFOOD | `pages.experimentForm.titleNew` |
| `/experiments/:id` | {名称} · 实验详情 · 莱茵分子 | {title} · Experiment Details · RMFOOD | … | 新增 |
| `/experiments/:id/edit` | {名称} · 编辑实验 · 莱茵分子 | … | … | `pages.experimentForm.titleEdit` |
| `/experiments/calendar` | 实验日历 · 莱茵分子 | Experiment Calendar · RMFOOD | Experimentkalender · RMFOOD | `pages.experimentCalendar.title` |
| `/experiments/share/:shareId` | {名称} · 实验分享 · 莱茵分子 | … | … | 新增 |
| `/doe` | 实验设计 · 莱茵分子 | DoE · RMFOOD | DoE · RMFOOD | `nav.items.doe` |
| `/stability` | 稳定分析 · 莱茵分子 | Stability · RMFOOD | Stabilität · RMFOOD | `nav.items.stability` |
| `/documents` | 智能提取 · 莱茵分子 | Extraction · RMFOOD | Extraktion · RMFOOD | `nav.items.documents` |
| `/compliance` | 合规核验 · 莱茵分子 | Compliance · RMFOOD | Compliance · RMFOOD | `nav.items.compliance` |
| `/label-check` | 配料核查 · 莱茵分子 | Label Check · RMFOOD | Kennzeichnung · RMFOOD | `nav.items.labelCheck` |
| `/ingredient-analysis` | 配料分析 · 莱茵分子 | Ingredients · RMFOOD | Inhaltsstoffe · RMFOOD | `nav.items.ingredientAnalysis` |
| `/labels` | 标签生成 · 莱茵分子 | Labels · RMFOOD | Etiketten · RMFOOD | `nav.items.labels` |
| `/ai` | 智能助手 · 莱茵分子 | AI Assistant · RMFOOD | KI-Assistent · RMFOOD | `nav.items.ai` |
| `/academic-report` | 学术报告 · 莱茵分子 | Reports · RMFOOD | Berichte · RMFOOD | `nav.items.academicReport` |
| `/databases` | 数据检索 · 莱茵分子 | Databases · RMFOOD | Datenbanken · RMFOOD | `nav.items.databases` |
| `/peptide-structure` | 肽链结构 · 莱茵分子 | Peptides · RMFOOD | Peptide · RMFOOD | `nav.items.peptideStructure` |
| `/regulations` | 法规标准 · 莱茵分子 | Regulations · RMFOOD | Vorschriften · RMFOOD | `nav.items.regulations` |
| `/terminology` | 术语辞典 · 莱茵分子 | Glossary · RMFOOD | Glossar · RMFOOD | `nav.items.terminology` |
| `/workflows` | 流程管理 · 莱茵分子 | Workflows · RMFOOD | Workflows · RMFOOD | `nav.items.workflows` |
| `/agent` | 智能协作 · 莱茵分子 | AI Agents · RMFOOD | KI-Agenten · RMFOOD | `nav.items.agent` |
| `/analytics` | 数据分析 · 莱茵分子 | Analytics · RMFOOD | Analysen · RMFOOD | `nav.items.analytics` |
| `/organizations` | 组织架构 · 莱茵分子 | Organizations · RMFOOD | Organisationen · RMFOOD | `nav.items.organizations` |
| `/organizations/:id` | {名称} · 组织详情 · 莱茵分子 | … | … | 新增 |
| `/integrations` | 系统集成 · 莱茵分子 | Integrations · RMFOOD | Integrationen · RMFOOD | `nav.items.integrations` |
| `/tokens` | 设计令牌 · 莱茵分子 | Design Tokens · RMFOOD | Design-Tokens · RMFOOD | 新增（noindex） |
| `/notifications` | 消息通知 · 莱茵分子 | Notifications · RMFOOD | Benachrichtigungen · RMFOOD | `nav.items.notifications` |
| `/settings` | 系统设置 · 莱茵分子 | Settings · RMFOOD | Einstellungen · RMFOOD | `nav.items.settings` |
| `/users` | 用户管理 · 莱茵分子 | Users · RMFOOD | Benutzer · RMFOOD | `nav.items.users` |
| `/audit-logs` | 审计日志 · 莱茵分子 | Audit Logs · RMFOOD | Auditprotokolle · RMFOOD | `nav.items.auditLogs` |
| `/collaboration-inquiries` | 合作意向 · 莱茵分子 | Collaboration Inquiries · RMFOOD | Kooperationsanfragen · RMFOOD | `nav.items.collaborationInquiries` |
| `/content/news` | 新闻管理 · 莱茵分子 | News management · RMFOOD | Newsverwaltung · RMFOOD | `nav.items.newsManage` |
| `/content/news/new` | 新建新闻 · 莱茵分子 | New article · RMFOOD | Neuer Beitrag · RMFOOD | `pages.newsAdmin.newArticle` |
| `/content/news/taxonomy` | 分类与标签 · 莱茵分子 | Categories & tags · RMFOOD | Kategorien & Schlagworte · RMFOOD | `pages.newsAdmin.taxonomy.title` |
| `/content/news/:id/edit` | 编辑新闻 · 莱茵分子 | Edit article · RMFOOD | Beitrag bearbeiten · RMFOOD | `pages.newsAdmin.editor.title` |
| `/billing` | 组织订阅与账单 · 莱茵分子 | Subscription & Billing · RMFOOD | Abonnement & Abrechnung · RMFOOD | 新增 |
| `/radix-demo` | 组件演示 · 莱茵分子 | Component Demo · RMFOOD | Komponenten-Demo · RMFOOD | 新增（noindex） |
| `/404` | 页面未找到 · 莱茵分子 | Page not found · RMFOOD | Seite nicht gefunden · RMFOOD | 新增 `titles.routes.notFound` |

---

## 5. 实施计划

| 阶段 | 内容 | 工作量 | 风险 |
|:--|:--|:--|:--|
| 0 热修 | 修 `pages.about.seo.title` 三语值；给 5 条认证页加最小标题；`/landing` 标题加限定词 | 0.5 人日 | 低 |
| 1 机制 | 新增 `titles.ts`（三语）+ `routeTitles.ts` + `composeTitle` + `TitleManager`；`TitleManager` 接入 `App.tsx`；覆盖率单测 | 1.5 人日 | 中（与 4 个 SEO 组件的短路规则要测透） |
| 2 详情与 head | 8 条动态详情页 `usePageTitle`；非 SEO 路由清理 canonical/JSON-LD 并设 `noindex`；`/404` 提到公开层 | 1.5 人日 | 中（`/404` 改动涉及守卫层级） |
| 3 公开页统一 | PageSEO 调用方改走 `titles.routes.*`；`i18n-key-guard` 加 `titles`；重跑预渲染与 `landing:guard` | 1 人日 | 中（预渲染产物与运行时必须一致） |
| 4 测试 | 新增单测 + Playwright e2e；接入 `npm run test` / `test:e2e` | 1 人日 | 低 |
| — | **合计** | **约 5.5 人日** | — |

**回滚策略**：阶段 1 的 `TitleManager` 用一个 `enabled` 开关包裹，出问题可立即关闭回退到现状（SEO 组件不受影响）；阶段 3 的文案改动独立提交，可单独 revert。

---

## 6. 待决策项（需产品/设计确认）

1. **营销页标题**：用"页面名 · 站点名"（推荐，标签页可识别），还是保留营销口号（SEO 导向）？
2. **新闻子品牌**：`/news` 继续用"莱茵新闻 / Rhein News"作为后缀，还是统一为平台站点名"莱茵分子 / RMFOOD"？
3. **详情页模板**：`{名称} · {类型} · {站点}`（信息最全但长）还是 `{名称} · {站点}`（更短）？
4. **应用页 noindex**：是否同意对全部受保护页设 `robots=noindex`（私有数据界面不应被索引）？

---

## 7. 证据附录

- 路由表：`frontend/src/App.tsx:449-1118`
- 静态标题：`frontend/index.html:31`
- 标题写入点：`HomeSEO.tsx:163`、`PageSEO.tsx:74`、`NewsSEO.tsx:184`、`landing/SEO.tsx:175`
- 导航标签：`frontend/src/components/layout/navConfig.ts:67-144`；三语：`frontend/src/i18n/{zh-CN,en-US,de-DE}/nav.ts`
- 站点名：`frontend/src/i18n/zh-CN/pages/home.ts:512`（`莱茵分子`）、`en-US/pages/home.ts:476`、`de-DE/pages/home.ts:481`（`RMFOOD`）
- about 标题错值：`frontend/src/i18n/zh-CN/pages/about.ts:151`
- 预渲染脚本：`frontend/scripts/home-snapshot.mjs`（输出 `dist/{platform,innovation,data,stories,about-platform}/index.html` 与 `/en` `/de`）
- 运行时实测脚本（临时，未入库）：`tmp_title_audit/tmp-title-probe.mjs`、`tmp-spa-head.mjs`、`tmp-lang-title.mjs`；全量公开路由扫描结果见 `tmp_title_audit/public-audit.json`（含 `early` 首帧标题与稳定后标题）
- 登录态扫描：`tmp_title_audit/authed-audit.mjs`（实测 `admin` 登录返回 401，未能覆盖受保护页；受保护页"无标题"结论来自源码审计：`pages/` 下除 SEO 组件外零 `document.title` 写入）
