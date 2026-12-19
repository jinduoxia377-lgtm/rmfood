# 莱茵新闻 · 前端方案（02-frontend）

> 角色：前端架构负责人｜范围：只读代码库 + 仅写本文件｜栈：React 19 / Vite 8 / react-router-dom v7（createBrowserRouter）/ TanStack Query v5 / Tailwind v4 / i18next（zh-CN·en-US·de-DE）/ lucide-react / zustand
> 结论先行：**可以不改应用壳、不动后端，按「公开营销页 + 独立后台内容区」两层落地**。真正的硬约束只有 4 个：① 导航第 6 项在 lg(1024) 会溢出；② `localePath` 白名单不包含 `/news` 会丢 `/en` `/de` 前缀；③ `HomeNav` 的 active 判定是精确相等，详情页不会高亮；④ 新闻不进 `home-snapshot.mjs`，AI 爬虫拿不到正文（需产品决策）。

---

## 0. 关键决策速览

| 决策点 | 结论 | 理由（代码证据） |
|---|---|---|
| 导航放哪 | 只加 `HomeNav` 第 6 项 `/news`；**不进**应用侧栏（公开页不属应用壳） | `HomeChrome.tsx:154-165` 是公开官网唯一导航；`navConfig.ts` 是登录后工作台导航，语义不同 |
| 后台放哪 | 应用壳内 `/content/news`，走 `MainLayout` + 内容守卫 | `App.tsx:520-991` 受保护布局路由；`navConfig.ts:63-136` 单组单入口 |
| URL | `/news`、`/news/:slug`、`/news/c/:category`、`/news/t/:tag`，分页 `?page=`，搜索 `?q=` | 静态段优先，避免 `/news/c` 被 `:slug` 吞掉 |
| 多语言 | `/en/news…`、`/de/news…` 真镜像（同一组件，i18n 由路径推导） | `App.tsx:488-491` 的 SECTION 镜像法 + `i18n.ts` 的 `langFromPath()` |
| 公开读 | `fetch`（不带 Cookie/CSRF），管理端 `axios`（`api/client.ts`） | `publicPeptideCatalog.ts:7-13` 的既定范式 |
| 正文渲染 | 复用 `MarkdownRenderer`，给它加 2 个可选 props | 组件在模块加载时把 `<style>` 注入 `document.head`（`MarkdownRenderer.tsx:1783-1797`），公开页可用；但内置目录需可关闭 |
| 首页露出 | **v1 不做**，v1.1 再评估 | 首页 `home-snapshot.mjs` 是构建期静态快照，拿不到 API，塞异步区块会造成「预渲染空态」 |
| SEO | 新增 `NewsSEO`，复用 `components/seo/head.ts`；文章 JSON-LD = NewsArticle + BreadcrumbList | `HomeSEO.tsx` 的 `SECTION_SEO` 只认 5 个固定 seoPath，不能承载动态文章 |

---

## 1. 现状勘察（与方案强相关的既有实现）

### 1.1 公开导航

- `HomeNav`：`frontend/src/pages/home/HomeChrome.tsx:111-263`。
  - `navLinks` 数组（`:154-160`）：`/about-platform /platform /innovation /data /stories`，label 走 `pages.home.nav.links.*`。
  - active 判定（`:149-152`）：先剥 `/en|/de` 首段得 `currentPath`，再 `currentPath === to` —— **精确相等**，子路径不高亮。
  - 移动端（`:237-260`）：同一 `navLinks.map` 渲染，`onClick={() => setOpen(false)}` 自动关菜单，无需为新项单独改。
  - 链接前缀：`lp = (to) => localePath(to, i18n.language)`（`:165`）。
- 语言切换器（`:42-53`）：`stripLocalePrefix` + 重新拼前缀，**子路径自动保留**，`/en/news/x` → `/de/news/x` 不需要改代码，只需 `/news` 在白名单里。
- 白名单：`frontend/src/i18n/localePath.ts:28-38` 的 `LOCALE_CAPABLE`，且 `isLocaleCapable()` 对白名单项做了「前缀 + `/`」放宽（`:47-53`），所以**加一条 `/news` 即覆盖全部详情/分类/标签**。
- 页脚：`frontend/src/constants/footerNav.ts`，`product` 列复用 `pages.home.nav.links.*`，`SiteFooter.tsx:204` 走 `localePath`。
- 独立落地页导航 `pages/landing/sections/Navbar.tsx` + `data/navbar.ts` 是 hash 锚点，**与本需求无关，不动**（且 `landing-guard.mjs` 会校验其链接必须能解析到 `App.tsx` 的 `path:` 字面量）。

### 1.2 路由与懒加载

- `App.tsx:326-332`：`SECTION_LANG_ROUTES`（5 个扁平 `{path, element}`），`:488-491` 用 `flatMap` 生成 `/en/*` `/de/*`。
- `App.tsx:352-393`：`CATALOG_ROUTES` + `CATALOG_LOCALE_ROUTES`，是**嵌套路由**范式（父壳 + `index` + 详情），新闻应复用它而不是 `SECTION_LANG_ROUTES`（后者没有子路由）。
- 懒加载统一 `lazyWithPreload`（`components/LazyLoad.tsx`），`Suspense fallback={<LoadingComponent />}`。
- 错误边界：`core/errorBoundary.tsx` 的 `ModuleErrorBoundary`（`moduleName` / `onError`），公开页目前未用，新闻页建议加。
- 兜底：`App.tsx:994` `{ path: '*', element: <Navigate to="/404" replace /> }`。

### 1.3 数据层

- `frontend/src/api/client.ts`：axios + `withCredentials` + CSRF + 401 刷新；**公开匿名接口不要用它**（会带鉴权副作用，`useFeaturedStories.ts:13-16` 已写明这个坑）。
- `frontend/src/api/publicPeptideCatalog.ts`：fetch 范式（`requestJson`、`ApiError` 带 `status`、`useQuery` hook、`staleTime` 对齐 `Cache-Control: max-age=300`）。
- 全局 query 默认：`utils/queryClient.ts:3-32`，`staleTime 5min`、`refetchOnMount:false`、`refetchOnWindowFocus:'always'`、5xx 重试 2 次。
- 图片：`/uploads` 由 vite（`vite.config.ts:29-32`）与 nginx（`deploy/nginx/nginx.conf:185`）代理，前端直接用相对 URL。

### 1.4 i18n 与守卫

- 聚合：`frontend/src/i18n/zh-CN/index.ts:9-52`（`pages/*` 逐个 import 后 `deepMerge`），en/de 同构；新增 `pages/news.ts` 需在 3 个 `index.ts` 各加一行 import + 一处 deepMerge。
- key 守卫：`frontend/scripts/i18n-key-guard.mjs:28` 只比对 `['ai','common','nav']` —— **`pages.*` 不在自动护栏内**，但 `i18n-hardcode-guard.mjs` 会扫全量 `src/**/*.tsx` 的硬编码中文（`--strict` 才 exit 1）。
- 主题守卫：`frontend/scripts/theme-audit/theme-gate.mjs`（GATE-08 未解析 `var()`、GATE-09 自引用令牌、GATE-19/20 语义色/字号工具类登记、GATE-23 反转色+白字、GATE-24 对比度）。
- 构建期快照：`frontend/scripts/home-snapshot.mjs` 只处理 `SECTIONS`（5 个营销页）× 3 语 + 3 首页，正文是**构建期静态字符串**（`:322-418`），`#root` 被整体替换（`:657-662`）。
- 路由守卫脚本：`landing-guard.mjs:83-112` 只扫 `pages/landing/sections/*.tsx` 的链接，新闻不进 landing 则零影响。

### 1.5 设计令牌

- `frontend/src/styles/tokens/base.css` / `dark.css`：`--bg-canvas / --bg-surface-* / --text-primary|secondary|muted / --border-color / --color-primary* / --space-* / --radius-* / --text-h* / --fs-*`。
- 公开子页排版：`pages/home/subpage-typography.css` 的 `#hp-main.hp-subpage`（h1–h4、`.hp-lead`、`.hp-card p`）可直接复用，新闻页给 `SectionLayout` 传 `className="hp-subpage news-page"` 即可继承。
- 目录页 CSS 的加载方式值得抄：`styles/components/catalog.css` 只由 `CatalogRouteShell.tsx:21` import，**随路由 chunk 加载**，不增加首页 CSS。新闻同理。

---

## 2. 导航集成（精确改法）

### 2.1 `HomeChrome.tsx` 的 diff 级改法

```tsx
// frontend/src/pages/home/HomeChrome.tsx
type NavLinkItem = { label: string; to: string; matchPrefix?: boolean };

const navLinks: NavLinkItem[] = [
  { label: t('pages.home.nav.links.about'), to: '/about-platform' },
  { label: t('pages.home.nav.links.platform'), to: '/platform' },
  { label: t('pages.home.nav.links.innovation'), to: '/innovation' },
  { label: t('pages.home.nav.links.data'), to: '/data' },
  { label: t('pages.home.nav.links.stories'), to: '/stories' },
  // 新增：莱茵新闻。4 字标签与既有导航同构；英文 News / 德文 Aktuelles
  { label: t('pages.home.nav.links.news'), to: '/news', matchPrefix: true },
];

// active 判定：列表页精确命中，详情/分类/标签页前缀命中
const isActive = (l: NavLinkItem) =>
  currentPath === l.to || (l.matchPrefix === true && currentPath.startsWith(`${l.to}/`));
```

渲染处把 `isActive(l.to)` 改为 `isActive(l)`（桌面 `:191-200`、移动 `:240-251` 各一处），`aria-current` 同步。移动端无需其他改动：新项自动进 `navLinks.map`，点击即 `setOpen(false)`。

**不要**把 `/news` 塞进「宣传页」旁的中文专属分支（`:208-216`）：新闻三语齐全，应和 5 个 section 同组。

### 2.2 i18n key（三语各一处）

`frontend/src/i18n/{zh-CN,en-US,de-DE}/pages/home.ts` → `home.nav.links` 增加：

| key | zh-CN | en-US | de-DE |
|---|---|---|---|
| `pages.home.nav.links.news` | 莱茵新闻 | News | Aktuelles |

（页脚 `FOOTER_NAV.product` 若加同一项，直接复用此 key，无需新 key。）

### 2.3 `/en` `/de` 前缀

`frontend/src/i18n/localePath.ts:28-38` 白名单加一行：

```ts
const LOCALE_CAPABLE = new Set<string>([
  '/', '/platform', '/innovation', '/data', '/stories', '/about-platform',
  '/peptide-dictionary', '/herb-dictionary',
  '/news', // ← 新增；isLocaleCapable 的前缀放宽已覆盖 /news/:slug、/news/c/:cat
]);
```

漏掉这一行的后果（已在原料目录上发生过一次）：英文站导航点「News」落到 `/news`，URL 语言前缀丢失，页面语言回退中文 —— 这正是 `localePath.ts:1-15` 注释里记录的历史 bug。

### 2.4 是否进应用侧栏 `navConfig.ts`

- **公开 `/news` 不进**。应用侧栏是「工作台」语义，公开营销页只有 `/` 一个例外（`navConfig.ts:72-77` 的「官网首页」），再加一个公开页会破坏分组语义。
- **后台入口要进**：在 `NAV_GROUPS` 的 `system` 组（或新增 `content` 组）加：

```ts
{ to: '/content/news', key: 'newsManage', label: '新闻管理', icon: Newspaper, adminOnly: true }
```

- `nav.ts`（三语）需补 `nav.items.newsManage`（`新闻管理 / News / News`）与（若新建组）`nav.groups.content`。⚠️ `nav` 命名空间在 `i18n-key-guard.mjs` 的护栏内，漏一个语言直接红。
- `isActive`（`navConfig.ts:154-168`）的长前缀逻辑天然支持 `/content/news/:id/edit`，无需改。
- `MOBILE_BOTTOM_NAV_ITEMS` 不加（已 7 项，底部栏拥挤）；`system` 组在移动端落在「更多功能」折叠区，符合后台低频入口定位。

### 2.5 导航项数量与 lg 断点宽度风险（重点）

**现状是刚好卡住**。`HomeChrome.tsx:186-189` 的注释记录了实测：768px 下「品牌 + 5 项 + 宣传页 + 进入平台 + 语言」需要 **884px**，所以桌面导航从 `md` 提到 `lg`。而 lg 断点下容器可用宽度：

```
max-w-6xl(1152) 受视口约束 → 1024 - 2×px-8(32) = 960px
```

第 6 项 `hp-nav-link` 的增量（`.hp-nav-link` 内边距 12×2=24px）：

| 语言 | 新增标签 | 增量宽 | 6 项合计（估算） | 1024 可用 | 结论 |
|---|---|---|---|---|---|
| zh | 莱茵新闻（4×16px） | +88px | ≈972px | 960px | **溢出 ~12px**，会换行/挤压 |
| en | News（4 拉丁字符） | +56px | ≈940px | 960px | 勉强 |
| de | Aktuelles（9 拉丁字符） | +96px | **≈980px** | 960px | 溢出，**德文最危险** |

> 以上为按 `--fs-body:1rem`、`.hp-nav-link padding 0 .75rem` 的算术估算，必须用真实字体在 1024/1280 实测（现有 `scripts/audit-marketing-matrix.mjs` 可复用）。

**三个可选修法（推荐 A）**：

| 方案 | 改动 | 代价 | 评价 |
|---|---|---|---|
| **A. 桌面断点 lg→xl(1280)** | `HomeChrome.tsx` 三处：`hidden lg:flex`→`hidden xl:flex`、汉堡 `lg:hidden`→`xl:hidden`、`hp-nav-mobile` 同步；`span.hidden lg:block`→`xl:block` | 1024–1279（平板横屏）改吃汉堡菜单 | ✅ 最稳，三语都不用重排；与「1024 是平板」的既有判断一致 |
| B. 保持 lg + 压缩 | `.hp-nav-link` 在 `@media (min-width:1024px)` 下 `padding-inline:.5rem`、`gap:0`，标签缩短为「新闻」 | 触控热区从 88→80px 宽（高度仍 44px 达标） | 省 32+48+20≈100px，zh 可过；de 仍紧 |
| C. lg 下隐藏「宣传页」 | `:213` 的 `span.hidden lg:block` → `hidden xl:block` | 中文站在 1024–1279 少一个入口 | 只救中文，救不了 de |

**验收**：三语 × 宽度 `{320, 768, 1024, 1280, 1440}` 下断言 `.hp-nav` 高度 = 64px（不换行）、`navLinks` 每项 `offsetHeight === 44`、无横向滚动。方案 A 时 1024 断言汉堡可见、桌面组 `display:none`。

---

## 3. 路由设计

### 3.1 URL 形态

| 页面 | zh | en | de | 说明 |
|---|---|---|---|---|
| 列表（第 1 页） | `/news` | `/en/news` | `/de/news` | canonical 自指 |
| 列表分页 | `/news?page=2` | `/en/news?page=2` | `/de/news?page=2` | `page<=1` 时**不写** query，避免 `/news?page=1` 与 `/news` 双 URL |
| 搜索 | `/news?q=关键词` | 同 | 同 | `robots: noindex,follow`（搜索结果页不进索引） |
| 排序 | `/news?sort=views`（可选） | 同 | 同 | 默认 `latest` 不写 query |
| 分类 | `/news/c/:category` | `/en/news/c/:category` | `/de/news/c/:category` | 静态段 `c/` 防止被 `:slug` 捕获 |
| 标签 | `/news/t/:tag` | `/en/news/t/:tag` | `/de/news/t/:tag` | 同上 |
| 详情 | `/news/:slug` | `/en/news/:slug` | `/de/news/:slug` | slug 为当前语言的 slug；后端返回 `translations` 供 hreflang |

补充约定：

- **尾斜杠**：nginx 对 `/en/`、`/de/`、`/platform/` 有 301（`deploy/nginx/nginx.conf:65-99`），`/news/` 没有；SPA 内部 `<Link>` 不会产生尾斜杠，可不管；若要统一，在 nginx 加一条 `location ~ ^(/en|/de)?/news/$ { return 301 $1/news; }`（可选）。
- **slug 大小写/非法字符**：后端保证 `^[a-z0-9-]+$`；前端详情页 `useParams` 后 `decodeURIComponent`，非法则渲染 404 态（不发请求）。
- **`/news/new` 之类保留字**：公开侧不存在；后台用 `/content/news/new`，与公开路由物理隔离。

### 3.2 `App.tsx` 接入（新增代码，插在 `CATALOG_LOCALE_ROUTES` 之后、`/` 之前）

```tsx
// ── 懒加载（与既有页面同风格）──
const NewsLayout = lazyWithPreload(() => import('@/pages/news/NewsLayout'));
const NewsListPage = lazyWithPreload(() => import('@/pages/news/NewsListPage'));
const NewsDetailPage = lazyWithPreload(() => import('@/pages/news/NewsDetailPage'));
const NewsAdminListPage = lazyWithPreload(() => import('@/pages/news/admin/NewsAdminListPage'));
const NewsEditorPage = lazyWithPreload(() => import('@/pages/news/admin/NewsEditorPage'));

// ── 公开新闻：嵌套路由，一份配置覆盖三语 ──
// 不复用 SECTION_LANG_ROUTES：那张表只有扁平 path，承载不了 :slug / c/:category。
const NEWS_LOCALE_ROUTES = ['', '/en', '/de'].map((prefix) => ({
  path: `${prefix}/news`,
  element: (
    <Suspense fallback={<LoadingComponent />}>
      <NewsLayout />
    </Suspense>
  ),
  children: [
    {
      index: true,
      element: (
        <ModuleErrorBoundary moduleName="新闻列表">
          <NewsListPage />
        </ModuleErrorBoundary>
      ),
    },
    // 静态段放在 :slug 之前（RR 本身按静态优先排序，这里只为可读性）
    { path: 'c/:category', element: <ModuleErrorBoundary moduleName="新闻分类"><NewsListPage /></ModuleErrorBoundary> },
    { path: 't/:tag',      element: <ModuleErrorBoundary moduleName="新闻标签"><NewsListPage /></ModuleErrorBoundary> },
    { path: ':slug',       element: <ModuleErrorBoundary moduleName="新闻详情"><NewsDetailPage /></ModuleErrorBoundary> },
  ],
}));
```

路由表插入：

```tsx
...SECTION_LANG_ROUTES.flatMap(...),   // 既有
...CATALOG_LOCALE_ROUTES,              // 既有
...NEWS_LOCALE_ROUTES,                 // ← 新增
```

后台（放在既有受保护布局 `children` 内，`:530` 起的数组）：

```tsx
{ path: 'content/news',          element: <ContentGuard><NewsAdminListPage /></ContentGuard> },
{ path: 'content/news/new',      element: <ContentGuard><NewsEditorPage /></ContentGuard> },
{ path: 'content/news/:id/edit', element: <ContentGuard><NewsEditorPage /></ContentGuard> },
```

> `new` 与 `:id/edit` 不冲突：RR 静态段优先，`/content/news/new` 永远命中前者；但**必须**同时注册，否则 `:id` 会拿到 `id="new"` 触发 `NaN`（`App.tsx:576-581` 有同类注释可引）。

### 3.3 懒加载与错误边界

- 页面级 `lazyWithPreload`，父级一个 `Suspense` 即可覆盖 `NewsLayout` + 子页面；子级再包 `ModuleErrorBoundary` 保证「路由级错误只崩内容区，导航/页脚还在」。
- 可选：给 `/news` 路由加 `errorElement: <RouteErrorPage />`（新建 `pages/news/RouteErrorPage.tsx`，`useRouteError()` + `isRouteErrorResponse()`），兜住渲染期异常；与 `ModuleErrorBoundary` 二选一即可，建议都留（前者兜 loader/渲染，后者兜业务组件）。
- 预加载：首页导航 hover 时 `NewsListPage.preload()` 可作为 v1.1 优化（`lazyWithPreload` 已提供 `.preload()`），v1 不做，避免首页多一次网络请求。

### 3.4 与 `SECTION_LANG_ROUTES` / `HomeSEO` 的关系

- 新闻**不加入** `SECTION_LANG_ROUTES`，也不加入 `HomeSEO.SECTION_SEO`：`HomeSEO` 的 title/description 是「固定 key × 固定 seoPath」，文章标题是运行时数据，塞不进去。
- 新闻页仍复用 `SectionLayout`（导航/页脚/skip-link/reveal），只是 SEO 换成 `NewsSEO`。

---

## 4. 页面与组件拆分

### 4.1 公开侧组件树

```
NewsLayout                         // SectionLayout + Outlet + news.css + 可选 NewsNavContext
└─ /news
   ├─ NewsListPage                 // 数据编排 + URL 状态（page/q/category/tag/sort）
   │  ├─ NewsPageHeader            // eyebrow + h1 + lead（t()）
   │  ├─ NewsToolbar               // 搜索框 + 分类 chips + 排序
   │  │  ├─ NewsSearchInput        // 受控 + useDebounce(250ms)
   │  │  └─ NewsCategoryChips      // role=group + aria-pressed
   │  ├─ NewsPinnedCard            // 置顶（仅第 1 页、无筛选时显示）
   │  ├─ NewsGrid                  // 1/2/3 列响应式
   │  │  └─ NewsCard               // 封面(LazyImage) + 分类 + 标题 + 摘要 + 时间/阅读量
   │  ├─ NewsPagination            // 复用 components/ui 的 Pagination
   │  └─ NewsState                 // Skeleton / EmptyState / ErrorState 三态
   └─ /news/:slug
      ├─ NewsSEO                   // head.ts 全家桶 + JSON-LD
      ├─ NewsBreadcrumb            // 首页 / 新闻 / 分类 / 标题
      ├─ NewsArticleHeader         // 分类 + h1 + 作者/时间/阅读量 + 封面
      ├─ NewsArticleBody           // MarkdownRenderer(showToc=false) + prose 作用域
      ├─ NewsToc                   // 桌面 sticky 目录 + scroll-spy（IntersectionObserver）
      ├─ NewsShareBar              // 复制链接 + X/LinkedIn（可选微信二维码）
      ├─ NewsTags
      ├─ NewsRelated               // 同分类/同标签 3 条，后端 related 优先
      └─ NewsState                 // loading/404/500
```

### 4.2 新增文件清单（公开侧）

| 文件 | 职责 |
|---|---|
| `frontend/src/pages/news/NewsLayout.tsx` | `SectionLayout className="hp-subpage news-page"` + `<Outlet/>`；import `styles/components/news.css` |
| `frontend/src/pages/news/NewsListPage.tsx` | URL 状态 + 查询 + 三态 + 组合子组件 |
| `frontend/src/pages/news/NewsDetailPage.tsx` | slug 查询 + 404 + 组合子组件 + 阅读量上报 |
| `frontend/src/pages/news/NewsSEO.tsx` | 动态 head/JSON-LD（见 §7） |
| `frontend/src/pages/news/components/NewsBreadcrumb.tsx` | 面包屑（`nav[aria-label]` + `ol`） |
| `frontend/src/pages/news/components/NewsCard.tsx` | 列表卡（含 `time[dateTime]`） |
| `frontend/src/pages/news/components/NewsPinnedCard.tsx` | 置顶大卡 |
| `frontend/src/pages/news/components/NewsToolbar.tsx` | 搜索 + 分类 + 排序 |
| `frontend/src/pages/news/components/NewsPagination.tsx` | 页码 + 上一页/下一页 + `aria-current="page"` |
| `frontend/src/pages/news/components/NewsState.tsx` | 骨架/空/错误统一壳 |
| `frontend/src/pages/news/components/NewsArticleHeader.tsx` | 标题区 |
| `frontend/src/pages/news/components/NewsArticleBody.tsx` | Markdown 作用域 + h1 降级保护 |
| `frontend/src/pages/news/components/NewsToc.tsx` | 目录 + 锚点 + `aria-current` |
| `frontend/src/pages/news/components/NewsShareBar.tsx` | 分享 |
| `frontend/src/pages/news/components/NewsRelated.tsx` | 相关阅读 |
| `frontend/src/pages/news/hooks/useNewsToc.ts` | 从 Markdown 抽 h2/h3 + IntersectionObserver |
| `frontend/src/pages/news/hooks/useNewsListParams.ts` | URLSearchParams ↔ 查询参数（单一转换点） |
| `frontend/src/styles/components/news.css` | 页面样式（只用既有令牌） |

### 4.3 列表页规格

- **状态全部进 URL**（可分享/可刷新/可被 SEO 抓）：`page`（≥2 才写）、`q`（去首尾空格、≤80 字）、`category`（走 path 而非 query）、`tag`（path）、`sort`（`latest` 默认不写）。
- **筛选**：分类来自 `GET /public/news/categories`，用 chips 横向滚动（`overflow-x:auto` + `scrollbar-width:none`），当前项 `aria-pressed="true"`；标签页从 `/news/t/:tag` 进入时显示「标签：xxx」+ 清除按钮。
- **搜索**：`useDebounce(value, 250)`（`hooks/useDebounce.ts`），输入框 `type="search"`、`aria-label`、清除按钮；`q` 变化时 `page` 归 1；搜索中显示 `isFetching` 的细进度条而不是整页骨架（避免闪烁）。
- **分页**：复用 `components/ui/Common.tsx` 的 `Pagination`；`?page` 用 `setSearchParams(..., { replace: false })` 让浏览器历史可回退；滚动到列表顶部（`scrollIntoView({behavior:'smooth', block:'start'})`，`prefers-reduced-motion` 时 `auto`）。
- **置顶**：后端 `pinned: true` 且 `page===1 && !q && !tag` 时单独渲染大卡；置顶项**不重复**出现在网格（后端 `items` 已剔除置顶，或前端按 id 去重）。
- **骨架**：`CardSkeleton count={6}`（`components/ui/SkeletonPresets`），保持卡片尺寸一致，避免 CLS；首屏用 `Suspense` 的 `LoadingComponent` 还是页内骨架？**页内骨架**（`NewsListPage` 自身 `isLoading` 分支），Suspense 只兜懒加载。
- **空态**：`EmptyState`（`components/ui`），文案分两种：无任何文章 vs 筛选无结果（后者带「清除筛选」action）。
- **错误态**：`EmptyState variant="error"` + 重试 `refetch()`；4xx 显示「内容不存在」，5xx 显示「稍后重试」；错误对象透传 `NewsApiError.status`。
- **首屏数量**：`pageSize = 12`（3 列 × 4 行）；移动端同一数据源，仅列数变 1。

### 4.4 详情页规格

- **正文排版**：`NewsArticleBody` 用 `MarkdownRenderer content={body} showToc={false} className="news-prose"`；外层 `max-width: var(--measure-body, 42rem)`（中文 25–35 字/行），`line-height: 1.8`；标题字体沿用 `#hp-main.hp-subpage` 的衬线规则（`subpage-typography.css:18-35`）。
- **h1 保护**：文章正文只允许 `##` 起步（编辑器侧约束 + 渲染侧把 `#` 降级为 `h2`），否则页面出现两个 h1。落地方式：`NewsArticleBody` 先 `body.replace(/^#\s+/gm, '## ')`（只处理行首，不碰代码块内 —— 若担心误伤，改为编辑器保存前校验并提示）。
- **目录**：`useNewsToc` 从 `MarkdownRenderer` 的 heading id 规则（`slugify`，`MarkdownRenderer.tsx:79`）无法直接复用（不导出），故 `NewsToc` 自行用同一 `slugify` 规则扫 `##`/`###`；`<nav aria-label={t('pages.news.detail.tocTitle')}>`，当前节 `aria-current="location"`；移动端折叠为 `<details>`（原生键盘可用）。
- **相关阅读**：优先 `detail.related`（后端算好，避免前端再请求），缺失时用 `category` 拉 3 条（`useNewsList({category, pageSize:3})`，`staleTime` 复用列表缓存）。
- **分享**：`navigator.share` 可用则调用，否则复制链接 + `Toast` 提示；X/LinkedIn 用 `window.open`，`rel="noopener noreferrer"`；不引入第三方 SDK。
- **阅读量**：`POST /public/news/:slug/view`，`sessionStorage` 键 `news-viewed:{slug}` 去重（同一会话只报一次），失败静默；展示用 `detail.views`，不做乐观 +1（避免和服务端不一致）。
- **SEO**：见 §7；`og:type=article`、`article:published_time`、`article:modified_time`、`article:tag`。
- **404**：`NewsApiError.status===404` → `EmptyState`「文章不存在或已下线」+ 返回列表；同时 `NewsSEO` 写 `robots: noindex`。

### 4.5 首页露出模块（可选，建议 v1.1）

- 位置：`HomePage.tsx:333-336` 的 `together` 幕内、`<Collaborate />` 之前，作为 `NewsTeaserSection`。
- 数据：`useQuery` + `fetch` 3 条（`staleTime 5min`），**无数据不渲染**（`return null`），绝不回退假卡片 —— 与 `StoriesSection.tsx:159-167` 的中性空态纪律一致。
- 为什么 v1 不做：
  1. 首页有构建期静态快照（`home-snapshot.mjs`），异步区块在快照里只能是空态，等于给爬虫一段空 HTML；
  2. 首页 bundle 已经很大（`App.tsx:44-64` 的注释），新闻卡 + 查询 hook 会再进首屏；
  3. 导航已经有 `/news` 入口，露出模块的边际收益低。
- v1.1 若做：给 `NewsTeaserSection` 加 `min-height` 防 CLS，并在 `home-snapshot.mjs` 里加一个「静态 3 卡」兜底（读构建期 JSON，不读 API）。

### 4.6 后台组件树

```
/content/news
└─ NewsAdminListPage
   ├─ PageHeader（标题 + 「新建」按钮）
   ├─ NewsAdminFilters（状态 tabs + 搜索 + 分类）
   ├─ NewsAdminTable
   │  ├─ 桌面：table（标题/分类/状态/作者/更新时间/阅读量/操作）
   │  └─ 移动：卡片列表（同一数据，`md:hidden`/`hidden md:block` 两套）
   └─ NewsAdminRowActions（编辑/预览/发布/下线/删除）

/content/news/new | /content/news/:id/edit
└─ NewsEditorPage
   ├─ NewsEditorHeader（返回 + 状态 badge + SaveStatusIndicator + 发布/下线/预览）
   ├─ NewsEditorForm（标题/摘要/封面/分类/标签/语言/SEO 折叠面板）
   ├─ NewsMarkdownEditor
   │  ├─ 工具栏（加粗/标题/列表/引用/链接/图片/表格）
   │  ├─ textarea（等宽、Tab 插入两空格）
   │  └─ 预览面板（MarkdownRenderer，分屏/切换）
   ├─ NewsImageUploader（拖拽 + 选择 + 进度 + 插入 Markdown）
   ├─ NewsPublishPanel（立即发布 / 定时 datetime-local / 下线）
   └─ NewsRevisionDrawer（历史列表 + 恢复确认）
```

---

## 5. 数据层（`frontend/src/api/news.ts`）

### 5.1 接口契约假设（需与 `01-backend.md` 对齐，未对齐项见 §11）

| 方法 | 路径 | 鉴权 | 说明 |
|---|---|---|---|
| GET | `/api/v1/public/news` | 匿名 | `locale,page,page_size,category,tag,q,sort` → `{items,total,page,page_size,pinned?}` |
| GET | `/api/v1/public/news/{slug}` | 匿名 | `locale` → 详情（含 `body`、`translations`、`related`） |
| GET | `/api/v1/public/news/categories` | 匿名 | `locale` → `[{code,name,count}]` |
| GET | `/api/v1/public/news/tags` | 匿名 | `locale` → `[{slug,name,count}]` |
| POST | `/api/v1/public/news/{slug}/view` | 匿名 | 阅读量 +1，`204` |
| GET | `/api/v1/admin/news` | 管理员/编辑 | 全状态列表，`status,q,page` |
| GET | `/api/v1/admin/news/{id}` | 同上 | 编辑态详情（含 `body`、`seo`、`scheduled_at`） |
| POST | `/api/v1/admin/news` | 同上 | 创建草稿 |
| PUT | `/api/v1/admin/news/{id}` | 同上 | 保存（`autosave=1` 时允许只传部分字段） |
| POST | `/api/v1/admin/news/{id}/publish` | 同上 | 立即发布 |
| POST | `/api/v1/admin/news/{id}/unpublish` | 同上 | 下线 |
| POST | `/api/v1/admin/news/{id}/schedule` | 同上 | `{publish_at}` 定时 |
| DELETE | `/api/v1/admin/news/{id}` | 同上 | 删除（软删） |
| POST | `/api/v1/admin/news/uploads` | 同上 | multipart，返回 `{url,width,height}` |
| GET | `/api/v1/admin/news/{id}/revisions` | 同上 | 历史列表 |
| POST | `/api/v1/admin/news/{id}/revisions/{revId}/restore` | 同上 | 恢复为新版本 |

字段命名与 `publicPeptideCatalog.ts` 一致：**后端直接给 camelCase**，前端不二次映射（`publicPeptideCatalog.ts:10-13` 的纪律）。

### 5.2 TS 类型（可直接落盘）

```ts
export type NewsStatus = 'draft' | 'scheduled' | 'published' | 'archived';
export type NewsSort = 'latest' | 'views';

export interface NewsCategoryRef { code: string; name: string; }
export interface NewsAuthorRef { id: number; name: string; avatar: string | null; }

export interface NewsListItem {
  id: number;
  slug: string;
  title: string;
  summary: string;
  coverImage: string | null;
  category: NewsCategoryRef | null;
  tags: string[];
  author: NewsAuthorRef | null;
  publishedAt: string | null;
  updatedAt: string;
  readingMinutes: number;
  views: number;
  pinned: boolean;
  /** 该条实际内容语言（后端回退后可能 ≠ 请求 locale） */
  contentLocale: string;
  availableLocales: string[];
}

export interface NewsDetail extends NewsListItem {
  body: string;                    // Markdown 原文
  seo: { title: string | null; description: string | null; keywords: string[] };
  translations: Record<string, { slug: string; title: string }>;
  related: NewsListItem[];
}

export interface NewsPage<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface NewsListParams {
  locale: string;
  page?: number;
  pageSize?: number;
  category?: string;
  tag?: string;
  q?: string;
  sort?: NewsSort;
}
```

### 5.3 公开读：fetch，不碰 axios

```ts
const BASE = `${envConfig.api.baseUrl.replace(/\/$/, '')}/public/news`;
export class NewsApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.name = 'NewsApiError'; this.status = status; }
}
async function requestJson<T>(url: string, locale: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, {
    signal,
    headers: { Accept: 'application/json', 'Accept-Language': locale },
  });
  if (!res.ok) throw new NewsApiError(res.status, `新闻请求失败（HTTP ${res.status}）`);
  return (await res.json()) as T;
}
```

理由（与 `publicPeptideCatalog.ts:7-13` 同）：`client.ts` 会注入 CSRF、在 401 时触发刷新/重定向，公开页不该有任何鉴权副作用。管理端一律走 `import api from './client'`（自动带 Cookie + CSRF）。

### 5.4 query key 设计

```ts
export const newsKeys = {
  all: ['news'] as const,
  pub: {
    lists: () => [...newsKeys.all, 'pub', 'list'] as const,
    list: (p: NewsListParams) => [...newsKeys.pub.lists(), normalize(p)] as const,
    details: () => [...newsKeys.all, 'pub', 'detail'] as const,
    detail: (slug: string, locale: string) => [...newsKeys.pub.details(), slug, locale] as const,
    categories: (locale: string) => [...newsKeys.all, 'pub', 'categories', locale] as const,
    tags: (locale: string) => [...newsKeys.all, 'pub', 'tags', locale] as const,
  },
  adm: {
    all: () => [...newsKeys.all, 'adm'] as const,
    list: (p: AdminNewsParams) => [...newsKeys.adm.all(), 'list', normalize(p)] as const,
    detail: (id: number | 'new') => [...newsKeys.adm.all(), 'detail', id] as const,
    revisions: (id: number) => [...newsKeys.adm.all(), 'revisions', id] as const,
  },
};
```

`normalize(p)` 去掉 `undefined` 并把 `page/pageSize` 补默认值 —— 保证「`?page=1`」与「不带 page」命中同一缓存。

### 5.5 缓存与错误策略

| 查询 | staleTime | gcTime | 额外 |
|---|---|---|---|
| 列表 | 5min（对齐后端 `max-age=300`） | 10min | `placeholderData: keepPreviousData`（翻页不闪骨架） |
| 详情 | 10min | 30min | `retry: (n,e) => e.status===404 ? false : n<1` |
| 分类/标签 | 30min | 60min | 低频 |
| 后台列表 | 0 | 5min | `refetchOnMount:'always'`（默认 false 会看不到别人的修改） |
| 后台详情 | 0 | 0 | 同上；保存成功后 `setQueryData` 回填 |
| 阅读量上报 | — | — | `mutation`，`retry:0`，静默失败 |

公开页错误态：404 → 「不存在」+ 列表回链；5xx/网络 → 可重试；403（若后端将来要求登录）→ 「请登录后查看」。

### 5.6 管理端封装

```ts
export const newsAdminApi = {
  list: (p: AdminNewsParams) => api.get<NewsPage<NewsAdminItem>>('/admin/news', { params: p }).then(r => r.data),
  get: (id: number) => api.get<NewsAdminDetail>(`/admin/news/${id}`).then(r => r.data),
  create: (d: NewsDraft) => api.post<NewsAdminDetail>('/admin/news', d).then(r => r.data),
  update: (id: number, d: Partial<NewsDraft>, opts?: { autosave?: boolean }) =>
    api.put<NewsAdminDetail>(`/admin/news/${id}`, d, { params: opts?.autosave ? { autosave: 1 } : undefined }).then(r => r.data),
  publish: (id: number) => api.post(`/admin/news/${id}/publish`),
  unpublish: (id: number) => api.post(`/admin/news/${id}/unpublish`),
  schedule: (id: number, publishAt: string) => api.post(`/admin/news/${id}/schedule`, { publish_at: publishAt }),
  remove: (id: number) => api.delete(`/admin/news/${id}`),
  upload: (file: File, onProgress?: (p: number) => void) => { /* FormData + onUploadProgress */ },
  revisions: (id: number) => api.get<NewsRevision[]>(`/admin/news/${id}/revisions`).then(r => r.data),
  restore: (id: number, revId: number) => api.post(`/admin/news/${id}/revisions/${revId}/restore`),
};
```

保存成功后统一 `queryClient.invalidateQueries({ queryKey: newsKeys.pub.all })`，让公开页在后台发布后下一次进入即刷新（不强制公开页实时刷新）。

---

## 6. 后台撰写端

### 6.1 位置与权限

- **位置**：应用壳内 `/content/news`（列表）、`/content/news/new`、`/content/news/:id/edit`。理由：复用 `MainLayout`（侧栏、通知、命令面板、面包屑、移动底栏）、`AuthGuard`、主题与语言切换；独立路由会重复造壳。
- **权限**：新增 `ContentGuard`（放在 `App.tsx`，与 `AdminGuard` 并列）：

```tsx
function ContentGuard({ children }: { children: ReactNode }) {
  const { user, isLoading, isAuthenticated } = useAuthStore();
  if (isLoading) return <LoadingComponent />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  const role = (user?.role ?? '').toLowerCase();
  const perms = (user as { permissions?: string[] })?.permissions ?? [];
  if (role !== 'admin' && role !== 'editor' && !perms.includes('content:write')) {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
}
```

> 依赖后端新增 `editor` 角色或 `permissions` 字段；未就绪时先退化为 `AdminGuard`（一行替换），不阻塞前端。

### 6.2 编辑器：Markdown + 实时预览 + 自动保存

- **输入**：`<textarea>`（受控），等宽字体 `var(--font-mono)`，`Tab` 插入两空格（`onKeyDown` 拦截 + `setRangeText`），行高 1.7，`min-height: 60vh`。
- **预览**：`MarkdownRenderer`（`showToc={false}`），分屏 `grid lg:grid-cols-2`；移动端用 `Tabs`（`components/ui/Tabs`）切「编辑 / 预览」，避免上下两个长滚动区。
- **工具栏**：`lucide-react` 图标 + `aria-label`；按钮通过 `selectionStart/selectionEnd` 包裹选区（加粗/标题/列表/引用/链接/图片/表格）。
- **自动保存**：
  - 触发：内容/标题/摘要变更后 `debounce 2000ms`，且距上次保存 ≥5s；`visibilitychange`/`beforeunload` 立即 flush。
  - 状态：复用 `components/ui/SaveStatusIndicator`（已从 `components/ui` 桶导出），但它**把中文写死在组件里**（`未保存/保存中.../已保存/保存失败`，`toLocaleTimeString('zh-CN')`）。二选一：① 给它加可选 `labels?: Partial<Record<SaveStatus, string>>` + `locale?: string`（推荐，改动 1 个文件，AI 页零影响）；② 在 `pages/news/admin/components/NewsSaveStatus.tsx` 用 `t()` 自建。**不要**直接裸用，否则德文后台出现中文状态。
  - 冲突：保存响应带 `updated_at`；若服务端 `updated_at` 比本地 `baseUpdatedAt` 新，弹 `Modal`「他人已修改」，提供「覆盖 / 重新加载」。
  - 失败：保留本地草稿，`Toast` 提示，指数退避重试 2 次（`retry` 已在 queryClient 默认）。
- **草稿恢复**：`localStorage` 键 `news:draft:{id|new}`，值 `{data, savedAt, baseUpdatedAt}`；进入编辑器时比较：
  - 本地 `savedAt` > 服务端 `updatedAt` → `Modal`「发现未保存的本地草稿」→「恢复 / 丢弃」；
  - 服务端更新 → 直接用服务端，删除过期本地草稿。
  - `beforeunload`：有未保存变更时 `e.preventDefault()`（浏览器会弹原生确认）。

### 6.3 图片上传

- `POST /admin/news/uploads`（`FormData`，字段 `file`），复用 `attachment.ts` 的 `api.post` + `multipart/form-data` 写法；`onUploadProgress` 更新进度条。
- 客户端校验：`image/jpeg|png|webp`、≤8MB、`createImageBitmap` 读宽高（可选压缩到 ≤2000px 长边，v1 不做，交给后端）。
- 上传成功：在光标处插入 `![alt](url)`；同时提供「设为封面」按钮写 `coverImage`。
- 失败：`Toast` + 重试按钮；`/uploads` 已是 vite/nginx 代理，无需改配置。
- 粘贴/拖拽：`onPaste` 拦截 `image/*`、`onDrop` 上传 —— 提升效率，v1 可选。

### 6.4 发布 / 下线 / 定时

| 操作 | 交互 | 校验 |
|---|---|---|
| 存草稿 | 工具栏常驻 | 标题必填（否则禁用） |
| 立即发布 | 按钮 + 二次确认 `Modal` | 标题/摘要/正文/分类齐全；slug 唯一（409 → 提示改 slug） |
| 定时发布 | `datetime-local`（默认 +1h），显示时区「Asia/Shanghai」 | 必须晚于当前时间；`schedule` 成功 → 状态 `scheduled` |
| 下线 | 二次确认 | 已发布才可下线；下线后公开页 404 |
| 删除 | 二次确认（输入标题确认，防误删） | 仅 admin |

状态机：`draft → published → archived`、`draft → scheduled → published`、`published → archived → published`（重新发布）。每次状态变更后 `invalidateQueries(newsKeys.adm.detail(id))` + 公开列表失效。

### 6.5 编辑历史

- `GET /admin/news/{id}/revisions` → `[{id, createdAt, author, title, wordCount}]`。
- 抽屉列表：时间 + 作者 + 字数 + 「恢复」；恢复前 `Modal` 确认；恢复成功后写新版本（不覆盖历史），`Toast`「已恢复到 14:32 的版本」。
- v1 不做 diff 视图（引入 diff 库或自写 LCS 都超预算），只做「恢复整版」；diff 列 v1.1。

### 6.6 `MarkdownRenderer` 的复用改造（最小 diff）

`frontend/src/components/ai/features/components/pro/MarkdownRenderer.tsx`：

```tsx
interface MarkdownRendererProps {
  content: string;
  /** 关闭内置 h2 目录（新闻详情页用自己的 sticky 目录） */
  showToc?: boolean;
  /** 正文外层附加类名（news-prose 作用域） */
  className?: string;
}

export default function MarkdownRenderer({ content, showToc, className }: MarkdownRendererProps) {
  ...
  const showTOC = showToc ?? (h2Headings.length >= 3);
  return <div className={['chat-md-root', className].filter(Boolean).join(' ')}>...</div>;
}
```

- 默认值不变 → AI 对话零回归。
- 样式注入是模块级 `injectMDStyles()`（`:1783-1797`），公开页 import 后自动有样式，**不需要** `chatTheme.css`。
- 从 `@/components/ai/features/components/pro/MarkdownRenderer` **直接默认导入**，不要经 `pro/index.ts` 桶（桶里没导出它，且桶会连带 ChatMessages 等）。
- 包体：该文件 ~1800 行，进新闻详情 chunk（懒加载），可接受；后续若嫌大，再抽 `MarkdownRendererLite`。

---

## 7. 样式、深色、响应式、可访问性

### 7.1 文件与令牌

- 新建 `frontend/src/styles/components/news.css`，由 `NewsLayout.tsx` import（对齐 `CatalogRouteShell.tsx:21`，**不要**加进 `index.css`，否则首页多一份 CSS）。
- 只用既有令牌：`--bg-canvas`、`--bg-surface-container`、`--bg-surface-raised`、`--text-primary/secondary/muted`、`--border-color`、`--color-primary(-text/container)`、`--space-apple-*`、`--radius-Apple-*`、`--fs-*`、`--lh-*`、`--measure-*`、`--duration-*`、`--ease-*`。
- **不新增全局 `--news-*` 变量**（theme-gate GATE-08 会扫未解析 `var()`，GATE-09 扫自引用）；需要局部变量时在 `.news-page { --news-x: ... }` 作用域内定义，且值必须是既有令牌。
- 类名一律 `news-` 前缀（BEM 变体 `news-card__meta`），与 `hp-*`、`catalog-*` 隔离。
- 深色模式：令牌在 `.dark` 自动翻转（`tokens/dark.css`），**禁止**在 `news.css` 写 `#fff`/`rgba(0,0,0,.x)` 实底；图片边框用 `var(--border-color)`；封面遮罩用 `color-mix(in srgb, var(--bg-canvas) …)`。
- 中文排版：正文继承 `#hp-main.hp-subpage`（衬线标题 + 中文零字距 + 禁合成粗体）；`news-prose` 只加 `max-width`、`line-height`、段落间距、`h2` 上边距、`figure/figcaption` 样式。
- 代码块/表格由 `MarkdownRenderer` 自带样式（`chat-md-*`），新闻页不覆盖，避免与 AI 页漂移。

### 7.2 响应式断点

| 断点 | 列表 | 详情 | 后台 |
|---|---|---|---|
| <640 | 1 列，chips 横滚，分页「上一页/下一页 + 页码」 | 单列，目录折叠为 `<details>`，封面全宽 | 卡片列表，操作收进 `DropdownMenu` |
| 640–1023 | 2 列 | 单列 + 目录折叠 | 卡片列表 |
| ≥1024 | 3 列，左侧可选分类侧栏（v1.1） | `grid-cols-[minmax(0,1fr)_240px]`，目录 sticky `top:88px` | 表格 |
| ≥1280 | 内容 `max-width:1120px` 居中 | 正文 `42rem` 居中 | 表格 + 右侧发布面板 sticky |

### 7.3 可访问性清单（WCAG 2.1 AA）

- **焦点**：所有交互元素 `:focus-visible` 用全局 `focus-scroll.css` 的环，不自定义 outline；路由切换后 `SectionLayout` 的 `<main tabIndex={-1}>` 已可聚焦，`NewsLayout` 进入时 `mainRef.current?.focus()`（`useEffect` + `pathname` 依赖）保证键盘用户从导航跳到正文。
- **aria**：
  - 列表：`<ul role="list">` 或 `article` 卡片；`nav[aria-label=分页]`；当前页 `aria-current="page"`。
  - 详情：`<article aria-labelledby="news-title">`；`<time dateTime>`；封面 `alt` 由编辑填，缺省 `alt=""`（装饰）。
  - 目录：`<nav aria-label>`；当前项 `aria-current="location"`。
  - 搜索：`<input type="search" aria-label>`；结果数 `role="status" aria-live="polite"`（「找到 N 篇」）。
  - 骨架：`role="status" aria-busy="true"` + 视觉隐藏文案「加载中」。
- **键盘**：Tab 顺序 = 导航 → 面包屑 → 标题 → 正文链接 → 目录 → 相关；`Escape` 关闭移动菜单（已有）；目录锚点点击后焦点移到对应 `h2`（`tabIndex={-1}`）。
- **对比度**：正文 `--text-primary` 对 `--bg-canvas` 已达标；分类 chip 用 `--color-primary-text`（白底 6.74:1，`base.css` 注释有据）；禁用态单独验。
- **动效**：`prefers-reduced-motion: reduce` 下关闭 reveal/滚动平滑（`useReveal` 已按媒体查询处理，新闻页复用即可）。
- **图片**：`loading="lazy"`（首屏封面 `fetchpriority="high"` + `loading="eager"`）、`decoding="async"`、固定 `aspect-ratio` 防 CLS。
- **表单（后台）**：每个输入有 `<label htmlFor>`；错误信息 `aria-describedby` + `role="alert"`；`SaveStatusIndicator` 加 `aria-live="polite"`。

### 7.4 国际化文案清单（新增 key）

**A. 导航（3 个文件，各 1 条）**

| key | 说明 |
|---|---|
| `pages.home.nav.links.news` | HomeNav + 页脚复用 |
| `nav.items.newsManage` | 应用侧栏（admin） |
| `nav.groups.content` | 仅当新建分组时需要 |

**B. `pages.news.*`（新文件 `i18n/{zh-CN,en-US,de-DE}/pages/news.ts`）**

| 分组 | key（相对 `pages.news.`） | v1 |
|---|---|---|
| meta | `meta.title` `meta.description` `meta.keywords` | ✅ |
| 列表 | `list.eyebrow` `list.title` `list.lead` `list.searchPlaceholder` `list.searchLabel` `list.clearSearch` `list.filterCategory` `list.filterTag` `list.filterAll` `list.sortLabel` `list.sortLatest` `list.sortViews` `list.pinned` `list.emptyTitle` `list.emptyDesc` `list.emptyFilteredTitle` `list.emptyFilteredDesc` `list.clearFilter` `list.errorTitle` `list.errorDesc` `list.retry` `list.prev` `list.next` `list.pageOf` `list.pageStatus` `list.readMore` `list.resultCount` `list.views` `list.readingTime` | ✅ |
| 详情 | `detail.breadcrumbHome` `detail.breadcrumbNews` `detail.tocTitle` `detail.relatedTitle` `detail.tagsTitle` `detail.shareLabel` `detail.copyLink` `detail.copied` `detail.shareX` `detail.shareLinkedIn` `detail.backToList` `detail.readingTime` `detail.views` `detail.author` `detail.publishedAt` `detail.updatedAt` `detail.noTranslation` `detail.coverAlt` `detail.notFoundTitle` `detail.notFoundDesc` `detail.errorTitle` `detail.errorDesc` `detail.retry` | ✅ |
| 后台 | `admin.title` `admin.subtitle` `admin.newArticle` `admin.backToList` `admin.searchPlaceholder` `admin.filterStatus` `admin.allStatus` `admin.statusDraft` `admin.statusScheduled` `admin.statusPublished` `admin.statusArchived` `admin.colTitle` `admin.colCategory` `admin.colStatus` `admin.colAuthor` `admin.colUpdated` `admin.colViews` `admin.colActions` `admin.edit` `admin.preview` `admin.publish` `admin.unpublish` `admin.schedule` `admin.delete` `admin.deleteTitle` `admin.deleteBody` `admin.cancel` `admin.confirm` `admin.save` `admin.saving` `admin.saved` `admin.saveFailed` `admin.autoSavedAt` `admin.unsaved` `admin.publishAt` `admin.publishAtHint` `admin.editorTitle` `admin.editorSlug` `admin.editorSummary` `admin.editorCover` `admin.editorContent` `admin.editorTags` `admin.editorCategory` `admin.editorLocale` `admin.editorSeoTitle` `admin.editorSeoDesc` `admin.uploadImage` `admin.uploadHint` `admin.uploadFailed` `admin.insertImage` `admin.imageAlt` `admin.previewTitle` `admin.historyTitle` `admin.historyEmpty` `admin.historyRestore` `admin.historyRestoreTitle` `admin.historyRestoreBody` `admin.revisionAt` `admin.draftRestored` `admin.draftLocalNewer` `admin.draftDiscard` `admin.unsavedLeave` `admin.createSuccess` `admin.saveSuccess` `admin.publishSuccess` `admin.unpublishSuccess` `admin.scheduleSuccess` `admin.deleteSuccess` `admin.titleRequired` `admin.contentRequired` `admin.slugTaken` | ✅（约 70 条） |
| 错误 | `errors.network` `errors.forbidden` `errors.notFound` `errors.unknown` | ✅ |

> 三语齐备是硬要求：`i18n:guard` 只守 `nav`，但 `pages.*` 缺 key 会在 en/de 直接显示 key 名（`i18next` 默认行为），属 P0 缺陷。**建议 v1 先写 62 条公共/详情/后台必需项，后台的「历史/草稿恢复」文案随 v1.1 一起补**，避免一次性 90×3 的翻译量拖慢排期。

---

## 8. SEO

### 8.1 新增 `NewsSEO`（复用 `components/seo/head.ts`）

```tsx
interface NewsSEOProps {
  locale: string;
  canonicalPath: string;                 // '/news' | '/news/slug' | '/news/c/xx'
  title: string;
  description: string;
  image?: string | null;
  type: 'website' | 'article';
  robots?: string;                       // 默认 'index, follow, max-image-preview:large'
  article?: {
    publishedAt: string; updatedAt: string;
    author: string; section?: string; tags: string[]; readingMinutes: number;
  };
  alternates?: Array<{ lang: string; href: string }>;  // 仅“确实存在”的语言
}
```

内部：`setMeta('description'|'keywords'|'robots')`、`setMetaProperty('og:*')`、`setCanonical`、`setHreflang`、`setJsonLd`。canonical 规则与 `HomeSEO.tsx:70-79` 完全一致：`BASE + localePrefix(locale) + canonicalPath`，`x-default` 指向中文。

### 8.2 JSON-LD

- 列表/分类/标签：`@graph: [CollectionPage, ItemList(前 12 条), BreadcrumbList]`。
- 详情：`@graph: [NewsArticle, BreadcrumbList]`；`NewsArticle` 字段：`headline`、`description`、`image`、`datePublished`、`dateModified`、`author`（`Person`）、`publisher`（**内联** `Organization`，不要只写 `@id` —— 新闻页没有首页的 Organization 节点，只写 `@id` 会是悬空引用）、`articleSection`、`keywords`、`inLanguage`、`mainEntityOfPage`、`isAccessibleForFree: true`。
- `setJsonLd` 会先删 `[data-seo-script]` 与 `[data-prerendered]`（`head.ts:44-56`），与构建期快照不冲突。
- 禁止：虚构 `aggregateRating`、虚构阅读量、把 `views` 写进 JSON-LD（Google 已不支持 `interactionStatistic` 富结果，且易被判定为不实数据）。

### 8.3 hreflang 与语言回退

- 详情页 `translations` 有哪种语言就输出哪种，`x-default` 指向中文；**不要**给不存在的语言输出 alternate（会被判 hreflang 错误）。
- `contentLocale !== locale` 时：页面正常渲染，但在标题下显示一行 `detail.noTranslation`（「该文章暂无英文版本，以下为中文原文」），并给正文容器 `lang="zh-CN"`（读屏发音正确）。列表页同理给卡片标 `lang`。

### 8.4 sitemap / prerender / robots 的影响

| 项 | 现状 | 新闻接入后 | 建议 |
|---|---|---|---|
| `frontend/public/sitemap.xml` | 手写静态，仅收录首页/landing/目录等 | **不会自动收录新闻** | 新增 `frontend/scripts/generate-news-sitemap.mjs`（构建后/部署前跑，调公开 API 生成 `dist/sitemap-news.xml`），并在 `robots.txt` 加 `Sitemap: http://rmfood.cn/sitemap-news.xml`；同时更新 `deploy/scripts/sync_robots_sitemap.sh`（该脚本注释说明 robots/sitemap 不进镜像会被 SPA 兜底成假 200） |
| `home-snapshot.mjs` | 只处理 3 首页 + 5 section × 3 语 | **新闻不在内**，AI 爬虫（GPTBot/ClaudeBot 等不执行 JS）拿到空 `#root` | 三个选项：① 接受（Google 可渲染 JS，GEO 抓取器不行）；② 给 `/news` 列表加构建期静态快照（脚本 fetch 一次 API，产出 `dist[/en|/de]/news/index.html`，nginx 的 `try_files $uri $uri/` 会自动服务，无需改 nginx）；③ 详情页做 Playwright 预渲染（`prerender-landing.mjs` 范式），构建依赖后端，不推荐进 CI。**建议 ②，仅列表页** |
| `prerender-landing.mjs` | 只跑 `/landing` | 不影响 | 不改 |
| `landing-guard.mjs` | 只扫 landing 的链接与路由 | 不影响（新闻不进 landing） | 不改；若未来 landing 加新闻入口，必须先把 `/news` 写进 `App.tsx` 的 `path:` 字面量 |
| nginx | `location /` 的 `try_files $uri $uri/ /index.html`（`nginx.conf:116-119`） | `/news/:slug` 深链自动回退 SPA，**无需改 nginx**；若产出 `dist/news/index.html`，`$uri/` 直接命中 | 仅当要加 `/news/` 301 时改两处 nginx（`deploy/` 与 `frontend/docker/`，注释要求逐字一致） |

### 8.5 守卫脚本回归清单

| 脚本 | 触发点 | 新闻相关的注意 |
|---|---|---|
| `pnpm run i18n:guard` | `nav`/`common`/`ai` 三语 key 一致 | 加 `nav.items.newsManage` 必须三语齐 |
| `node scripts/i18n-hardcode-guard.mjs` | 扫全量 `src/**/*.tsx` 中文硬编码 | 所有可见文案必须 `t()`；`admin` 的 placeholder/aria 也算 |
| `pnpm run theme:gate` | CSS 令牌/对比度/语义类 | `news.css` 只用既有令牌；新增语义色需在 `@theme` 登记 |
| `pnpm run ui:guard` | input 无标签、aria、白字实底 | 搜索框/上传框/编辑器 textarea 必须 `aria-label` 或 `<label>` |
| `pnpm run landing:guard` | landing 链接可解析 | 不改 landing 即安全 |
| `npm run build` | `tsc -b` + `vite build` + `home-snapshot.mjs` | 新代码过 strict TS；`home-snapshot` 不新增 SECTIONS |

---

## 9. 文件级改动清单

### 新增（20 个源文件 + 1 个样式 + 1 个脚本）

```
frontend/src/api/news.ts
frontend/src/pages/news/NewsLayout.tsx
frontend/src/pages/news/NewsListPage.tsx
frontend/src/pages/news/NewsDetailPage.tsx
frontend/src/pages/news/NewsSEO.tsx
frontend/src/pages/news/RouteErrorPage.tsx
frontend/src/pages/news/components/NewsBreadcrumb.tsx
frontend/src/pages/news/components/NewsCard.tsx
frontend/src/pages/news/components/NewsPinnedCard.tsx
frontend/src/pages/news/components/NewsToolbar.tsx
frontend/src/pages/news/components/NewsPagination.tsx
frontend/src/pages/news/components/NewsState.tsx
frontend/src/pages/news/components/NewsArticleHeader.tsx
frontend/src/pages/news/components/NewsArticleBody.tsx
frontend/src/pages/news/components/NewsToc.tsx
frontend/src/pages/news/components/NewsShareBar.tsx
frontend/src/pages/news/components/NewsRelated.tsx
frontend/src/pages/news/hooks/useNewsToc.ts
frontend/src/pages/news/hooks/useNewsListParams.ts
frontend/src/pages/news/admin/NewsAdminListPage.tsx
frontend/src/pages/news/admin/NewsEditorPage.tsx
frontend/src/pages/news/admin/components/NewsAdminFilters.tsx
frontend/src/pages/news/admin/components/NewsAdminTable.tsx
frontend/src/pages/news/admin/components/NewsEditorHeader.tsx
frontend/src/pages/news/admin/components/NewsEditorForm.tsx
frontend/src/pages/news/admin/components/NewsMarkdownEditor.tsx
frontend/src/pages/news/admin/components/NewsImageUploader.tsx
frontend/src/pages/news/admin/components/NewsPublishPanel.tsx
frontend/src/pages/news/admin/components/NewsRevisionDrawer.tsx
frontend/src/pages/news/admin/hooks/useNewsDraft.ts
frontend/src/styles/components/news.css
frontend/src/i18n/{zh-CN,en-US,de-DE}/pages/news.ts
frontend/scripts/generate-news-sitemap.mjs            （可选，v1.1）
```

### 修改（约 12 处）

```
frontend/src/App.tsx                     // 懒加载 + NEWS_LOCALE_ROUTES + 后台 3 路由 + ContentGuard
frontend/src/pages/home/HomeChrome.tsx   // navLinks 第 6 项 + isActive 前缀匹配 +（方案 A）断点
frontend/src/i18n/localePath.ts          // LOCALE_CAPABLE + '/news'
frontend/src/components/layout/navConfig.ts // system 组 + 新闻管理（adminOnly）
frontend/src/i18n/zh-CN/nav.ts           // nav.items.newsManage
frontend/src/i18n/en-US/nav.ts           // 同上
frontend/src/i18n/de-DE/nav.ts           // 同上
frontend/src/i18n/zh-CN/pages/home.ts    // nav.links.news
frontend/src/i18n/en-US/pages/home.ts    // 同上
frontend/src/i18n/de-DE/pages/home.ts    // 同上
frontend/src/i18n/{zh-CN,en-US,de-DE}/index.ts // import news + deepMerge
frontend/src/constants/footerNav.ts      // product 列 + 新闻（可选）
frontend/src/components/ai/features/components/pro/MarkdownRenderer.tsx // showToc/className props
frontend/src/components/ui/SaveStatusIndicator.tsx // 可选 labels/locale（否则自建 NewsSaveStatus）
frontend/package.json                    // "sitemap:news"（可选）
frontend/public/robots.txt               // Sitemap-news 行（可选）
deploy/scripts/sync_robots_sitemap.sh    // 同步（可选）
```

**不改**：`vite.config.ts`（alias 已够）、`deploy/nginx/nginx.conf`（SPA fallback 已覆盖）、`frontend/docker/nginx.conf`（同上）、`index.css`（news.css 走路由 chunk）、`SiteFooter` 组件本身（只改数据文件）。

---

## 10. 工作量估算（1 名前端，人日）

| # | 模块 | 人日 | 备注 |
|---|---|---|---|
| 1 | 导航 + 路由 + `localePath` + `navConfig` | 0.75 | 含三语宽度实测与断点决策 |
| 2 | `api/news.ts`（类型/公开/管理/hooks/错误类） | 0.75 | 契约需先冻结 |
| 3 | 列表页 + 6 个子组件 + 骨架/空/错 | 2.0 | 含 URL 状态与分页 |
| 4 | 详情页 + MarkdownRenderer 改造 + 目录/分享/相关 | 2.5 | 目录 scroll-spy 占 0.5 |
| 5 | 后台列表（表格 + 移动卡片 + 操作） | 1.5 | 复用 `Pagination`/`PageHeader` |
| 6 | 编辑器（分屏/工具栏/自动保存/冲突/草稿恢复） | 3.0 | 本需求最大单点 |
| 7 | 发布/下线/定时/删除/历史 | 1.5 | 状态机 + 二次确认 |
| 8 | 三语文案（zh 撰写 + en/de 翻译校对） | 1.0 + 0.5×2 | 62 条 v1 |
| 9 | SEO（NewsSEO/JSON-LD/sitemap 脚本） | 1.0 | sitemap 脚本 0.25 |
| 10 | 样式/深色/响应式/a11y 自检 | 1.5 | 含 320/768/1024/1280 截图 |
| 11 | 测试 + 守卫 + 联调 + 回归 | 2.0 | vitest + 手工矩阵 |
| **合计** | | **17.5** | 加 15% buffer ≈ **20 人日（约 4 周）** |

**MVP（v1，可先上线）**：去掉 7（历史）、6 的冲突处理、9 的 sitemap、首页露出 → **11.5 人日（约 2.5 周）**，包含「列表 + 详情 + 编辑器 + 发布/下线 + 三语 + 基础 SEO」。
**v1.1**：定时发布、编辑历史、sitemap 脚本、首页露出、列表侧栏分类。

---

## 11. 风险点与缓解

| # | 风险 | 等级 | 触发条件 | 缓解 |
|---|---|---|---|---|
| R1 | lg 断点导航溢出（第 6 项） | **高** | 1024 宽 + 中文/德文 | 采用方案 A（xl 断点）或 B（压缩内边距 + 2 字标签）；三语 × 5 宽度断言，见 §2.5 |
| R2 | 漏加 `localePath` 白名单 | 高 | 英文站点导航 → 中文页 | 加 `/news` 并写一条单测：`localePath('/news/x','en-US') === '/en/news/x'` |
| R3 | active 精确匹配导致详情页无高亮 | 中 | 进入 `/news/:slug` | `matchPrefix` 标志 + 单测 `isActive` |
| R4 | 新闻不进预渲染，AI 爬虫读空壳 | **高（产品决策）** | GPTBot/ClaudeBot 抓 `/news/*` | 先接受并同步产品；v1.1 加列表页构建期快照（`dist/news/index.html`），nginx 零改动 |
| R5 | sitemap 不更新导致新文章不被发现 | 中 | 发布后 | v1 手工更新 `sitemap.xml`（低频）；v1.1 脚本生成 `sitemap-news.xml` |
| R6 | 后端契约未冻结（字段名/分页/locale 参数） | 中 | 联调 | 本文 §5.1 作为契约草案；`news.ts` 集中类型，改一处即可 |
| R7 | Markdown 渲染 XSS | 中 | 文章含 HTML/脚本 | `MarkdownRenderer` 全程 React 元素、无 `dangerouslySetInnerHTML`（已核实）；链接 `target` 强制 `_blank` + `rel`；后端仍需做 Markdown 白名单 |
| R8 | 自动保存与多人编辑冲突 | 中 | 两人同时编辑 | `updated_at` 版本比对 + 冲突 Modal；v1.1 加乐观锁 `If-Match` |
| R9 | 编辑器包体 / MarkdownRenderer 1797 行进详情 chunk | 低 | 首屏 | 详情页懒加载；列表页不 import 渲染器 |
| R10 | 三语文案量（~90 key × 3）拖期 | 中 | 排期 | v1 只上 62 条，后台历史/草稿文案随功能补；文案表先冻结 |
| R11 | 主题守卫失败（硬编码色/未定义 var） | 低 | 新增 CSS | 只用既有令牌；提交前跑 `theme:gate` |
| R12 | `home-snapshot.mjs` 因 home.ts 结构变化报错 | 低 | 加 `nav.links.news` | 只加叶子 key，不动树结构；本地跑一次 `npm run build` |
| R13 | nginx 两份配置不一致 | 低 | 若加 `/news/` 301 | 按 `nginx.conf:78-80` 注释同步 `deploy/` 与 `frontend/docker/` |
| R14 | 复用的旧组件内硬编码中文（`SaveStatusIndicator`、`EmptyState` 默认值等） | 中 | en/de 后台 | 复用前先 `grep` 中文；`SaveStatusIndicator` 加 `labels/locale` 或自建；提交前跑 `i18n-hardcode-guard.mjs --strict`（新闻新增文件必须 0 命中） |

---

## 12. 验收清单（DoD）

**功能**
- [ ] `/news`、`/news/:slug`、`/news/c/:cat`、`/news/t/:tag` 在 zh/en/de 三语下均可直达、可刷新、可分享。
- [ ] 导航「莱茵新闻」在首页高亮；进入详情页仍高亮；移动端菜单可开合且自动关闭。
- [ ] 列表：搜索/分类/标签/分页/置顶/骨架/空态/错误态全部可用；URL 可回退。
- [ ] 详情：正文排版正确、目录跳转、相关阅读、分享复制、阅读量上报一次。
- [ ] 后台：新建 → 自动保存 → 预览 → 发布 → 公开页可见 → 下线 → 公开页 404。
- [ ] 图片上传成功并插入 Markdown；失败有提示。
- [ ] 草稿恢复：刷新/崩溃后能选择恢复本地草稿。

**工程**
- [ ] `pnpm --dir frontend run typecheck` 通过。
- [ ] `pnpm --dir frontend run i18n:guard` 通过；`node scripts/i18n-hardcode-guard.mjs` 无新增命中。
- [ ] `pnpm --dir frontend run theme:gate` 通过；深色模式无「白底白字」。
- [ ] `pnpm --dir frontend run ui:guard` 无新增违规。
- [ ] `pnpm --dir frontend run landing:guard` 仍绿（未改 landing）。
- [ ] `npm run build` 成功，`home-snapshot.mjs` 仍产出 18 页且首页体积无明显增长。

**可访问性/响应式**
- [ ] axe 扫描 0 critical；键盘可完成「导航 → 列表 → 详情 → 分享」全链路。
- [ ] 320/768/1024/1280/1440 × 三语无横向滚动、无换行错位。
- [ ] `prefers-reduced-motion` 下无滚动动画。

---

## 13. 需与 `01-backend.md` 对齐的接口问题

1. 公开列表是否返回 `pinned` 置顶字段？置顶是否参与分页（建议：置顶不进 `total`，仅第 1 页单列）。
2. `locale` 缺失时后端回退中文还是 404？是否返回 `contentLocale` / `availableLocales`（前端需要它标 `lang` 与 hreflang）。
3. 文章 slug 是否按语言独立（`/en/news/{en-slug}`）？若是，`translations` 必须返回每种语言的 slug。
4. 详情接口是否内联 `related`（建议内联，省一次请求）？
5. 阅读量接口是否需要防刷（IP/会话）？前端已做会话去重。
6. 定时发布的时间语义：`publish_at` 用 UTC 还是带时区 ISO？前端按 ISO 8601 + 时区提交，后端存 UTC。
7. 图片上传返回 `url` 是否已是 `/uploads/...` 相对路径（前端直接拼）？尺寸上限/类型白名单。
8. 后台权限：新增 `editor` 角色还是 `permissions: ['content:write']`？决定 `ContentGuard` 的实现。
9. 历史版本是否包含正文全文（决定「恢复」是否需要额外请求）。
10. 软删除后 slug 是否可复用（影响 301/旧链接）。

---

## 14. 总结（≤400 字）

新闻前端分两层落地：公开侧在 `/news` 新增嵌套路由（列表 / 详情 / 分类 / 标签），复用 `SectionLayout` + `MarkdownRenderer` + `NewsSEO`，三语镜像 `/en` `/de`；后台侧在应用壳内 `/content/news` 提供列表、Markdown 分屏编辑、自动保存、图片上传、发布/下线/定时与历史恢复。

核心改动集中在 4 个文件：`App.tsx`（懒加载 + `NEWS_LOCALE_ROUTES` + 后台路由 + `ContentGuard`）、`HomeChrome.tsx`（第 6 项 + 前缀 active）、`localePath.ts`（白名单加 `/news`）、`navConfig.ts`（后台入口）；另加 `api/news.ts`、`pages/news/**`、`styles/components/news.css` 与三语 `pages/news.ts`。

风险：① 第 6 项在 lg(1024) 溢出（实测 884px 基线 + 88px），建议桌面断点 lg→xl；② 漏白名单会丢语言前缀；③ active 精确匹配导致详情页不高亮；④ 新闻不进 `home-snapshot.mjs`，不执行 JS 的 AI 爬虫读空壳，需产品决策（建议 v1.1 给列表页加构建期快照）；⑤ sitemap 静态，新文章需脚本或手工补。

估算：MVP 约 11.5 人日，完整版约 17.5 人日（含 buffer 20）。建议 v1 先上「列表 + 详情 + 编辑器 + 发布/下线 + 三语 + 基础 SEO」，定时/历史/首页露出/sitemap 脚本放 v1.1。
