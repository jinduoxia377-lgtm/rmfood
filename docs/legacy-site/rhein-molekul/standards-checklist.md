# 莱茵分子（Rhein Molekul）新增页面 · 工程与设计规范清单

> **性质**：只读审计产出（规范组）。**用法**：新增页面立项/合并前逐条勾选，每条给出证据文件。
> **审计范围**：`frontend/` + 仓库根 `docs/`。**基线日期**：2026-12-25（代码为实测，非文档转述）。
> **效力顺序**：`docs/design/RMFOOD-主题系统设计规范.md`（v1.1.12，Normative）＞ ADR 决策记录 ＞ `frontend/UI-DESIGN-SYSTEM.md`（**已废弃，禁止作为依据**）。

---

## 0. 文档效力判定（先看这一节，避免引错规范）

| 文档 | 判定 | 处置 |
|:--|:--|:--|
| [`docs/design/RMFOOD-主题系统设计规范.md`](../../design/RMFOOD-主题系统设计规范.md) | **权威（唯一）** | 新增页面必须遵守 |
| [`docs/design/DESIGN.md`](../../design/DESIGN.md) | 部分有效 | 仅「品牌标识 / 资产」章节有效 |
| [`frontend/UI-DESIGN-SYSTEM.md`](../../../frontend/UI-DESIGN-SYSTEM.md) | **DEPRECATED** | 仅存档；其中 `#22C55E`、Major Third 排版等均已过时 |
| `docs/adr/ADR-012~016` | 历史 | 仅作背景，多处断言与代码不符 |
| [`docs/adr/ADR-036-主题令牌双源收敛与生成器L0名映射.md`](../../adr/ADR-036-主题令牌双源收敛与生成器L0名映射.md) | 有效（约束项） | `@theme` 106 条登记不得删除、不得改 `inline` |
| 本清单 | 派生（准入用） | 与规范冲突时以规范为准 |

---

## 1. 设计 token 与样式

### 1.1 五层架构（必须理解，否则会写错层）

| 层 | 位置 | 职责 | 硬约束 |
|:--|:--|:--|:--|
| **L0 令牌源（SSOT）** | [`frontend/src/styles/tokens/base.css`](../../../frontend/src/styles/tokens/base.css)（`:root` 亮）、[`dark.css`](../../../frontend/src/styles/tokens/dark.css)（`.dark` 暗） | 所有颜色/间距/圆角/层级定义处 | 颜色**只**在这两个文件定义；新增必须成对登记 |
| **L1 映射** | [`frontend/src/index.css`](../../../frontend/src/index.css) | `@theme` 向 Tailwind v4 暴露工具类；`@custom-variant dark` | 106 条登记声明**不得删除、不得改 `@theme inline`**（ADR-036） |
| **L2 语义类** | [`semantic-utils.css`](../../../frontend/src/styles/components/semantic-utils.css)、`index.css` | 有语义的类名 | **禁止**在此定义新色值 |
| **L3 组件** | `frontend/src/components/**`、`pages/**` | 消费 L1/L2 | **禁止**硬编码颜色 |
| **L4 程序化取色** | `useChartTheme()` / `getChartTheme()` | 图表/Canvas/导出 | **禁止**自建调色板数组 |

### 1.2 可用 token 名单（实测自 `base.css` / `dark.css` / `type-scale.css`）

**颜色族**（自有语义族，`--color-<族>-<档>`）：`primary` `secondary` `accent` `success` `warning` `error` `danger` `info` `neutral` `brand` `tertiary` `knowledge` `rhine` `cyan` `purple` `orange`；档位 `50/100/…/900/950`。

| 类别 | 可用令牌 | 备注 |
|:--|:--|:--|
| 品牌主色（实测） | `--color-primary-50 #F0FAF5` / `-400 #79AB96` / `-500 #518F77` / `-600 #32765E` / `-900 #14362A` | ⚠️ 规范 §3.2 表仍写 `#10b981`，**已与代码不一致**，以 `base.css` 为准 |
| 主色语义 | `--color-primary`、`-hover`、`-container`、`-surface`、`--color-on-primary-surface` | 实底 + 固定前景走 `-surface` 对 |
| 文本 | `--text-primary`、`-secondary`、`-tertiary`、`-muted`、`-disabled` | 正文/次级/三级墨/弱化 |
| 表面 | `--bg-canvas`、`--bg-surface`、`--bg-surface-container`、`--bg-surface-elevated` | 页面底/卡片/容器/浮层 |
| 边框 | `--border-default`、`--border-subtle`、`--border-divider` | — |
| 圆角 | `--radius-xs 4` `-sm 6` `-md 8` `-lg 12` `-xl 16` `-2xl 20` `-full/-pill 9999`（px） | — |
| 间距 | `--space-0…24` = 0/4/8/12/16/20/24/32/40/48/64/96 px | ⚠️ `--space-*` **未进 `@theme`**，只能 `var()` 消费，不能写 `p-4` 之外的 token 类 |
| 字号 | `--fs-caption/-body/-lead/-h3/-h2/-h1/-display/-figure/-figure-xl`（clamp 流式）+ `--text-body`、`-body-lg`、`-body-sm` 角色 | 行高/字距成对：`--lh-*`、`--ls-*` |
| 阴影 | `--shadow-card`、`-card-hover`、`-elevated`、`-glass`、`-md`、`-lg` | 暗色有独立值 |
| 动效 | `--duration-fast 100`、`-normal 200`、`-emphasis`；`--ease-out`、`-spring`、`-settle`、`-elegant` | 主题切换用 `.theme-transition` |
| 层级 | `--z-dropdown/-header/-modal-backdrop/-modal-content/-overlay/-sidebar/-toast/-tooltip` | 禁止写裸 `z-[9999]` |

**消费优先级**（必须按序）：① 语义类 `text-text-primary` ② `semantic-utils.css` 类 ③ Tailwind 语义类 `bg-card` ④ 中性色阶 `bg-neutral-100`（自带反转，禁配 `dark:`）⑤ 图表 `useChartTheme()`。**禁止**第 6 类：品牌色阶类 `bg-primary-500`。

### 1.3 禁止事项（勾选，违反即 P0/P1 缺陷）

- [ ] 组件层无 `hex/rgb/hsl` 字面量（规范 I4 / C-2 / C-3；`npm run theme:validate` 专责）
- [ ] 无「反转色阶实底 + `text-white`」组合（C-24；`GATE-14` 已全量清零，新增即回归）
- [ ] 暗色适配走 `.dark` 反转，**不写** `bg-white dark:bg-neutral-900`（C-1）、**不写** `@media (prefers-color-scheme: dark)`（C-13）
- [ ] 无动态类名拼接 `bg-${x}-500`、`w-${size}`（C-9/C-10，Tailwind v4 静态提取不到 → 静默无色）
- [ ] 组件内**不定义**业务色常量对象（C-12）
- [ ] **不内联** `boxShadow`（C-19），不用 `!important` 覆盖颜色（C-14），不在 `<style>` 重定义 `--color-*`（C-11）
- [ ] 图表/Canvas 不自建调色板、不直接给 Canvas 赋 `var(--…)` 字符串（C-20/C-21/C-23）
- [ ] `hover/active` 不改变元素尺寸（C-17）；颜色不作为唯一状态指示（C-18）；focus 不得 `outline:none` 而无替代（C-16）
- [ ] 新增令牌须**成对**改 `base.css` + `dark.css` 并更新规范 §3.4 清单（T6 / I2 / I3）

---

## 2. 可复用 UI 组件（43 个导出，口径：`components/ui/index.ts`）

> 统一从 `@/components/ui` 导入，禁止跨目录深引（`@/components/ui/Button`）。全部已迁移 shadcn/ui + Radix，品牌令牌经 `styles/tokens/base.css` 映射。

| 组件 | 路径 | 用途（一句话） |
|:--|:--|:--|
| `Button` | [`ui/Button.tsx`](../../../frontend/src/components/ui/Button.tsx) | 主/次/幽灵/危险按钮，CVA 变体 + Radix Slot |
| `Dialog` / `Modal` | [`ui/Modal.tsx`](../../../frontend/src/components/ui/Modal.tsx) | 模态对话框族（Overlay/Content/Header/Footer/Title/Description） |
| `Select` | [`ui/Select.tsx`](../../../frontend/src/components/ui/Select.tsx) | Radix 下拉选择（Trigger/Content/Item/Separator） |
| `Tabs` | [`ui/Tabs.tsx`](../../../frontend/src/components/ui/Tabs.tsx) | 标签页（List/Trigger/Content） |
| `Accordion` | [`ui/shadcn/accordion.tsx`](../../../frontend/src/components/ui/shadcn/accordion.tsx) | 折叠面板（Item/Trigger/Content） |
| `Checkbox` | [`ui/Checkbox.tsx`](../../../frontend/src/components/ui/Checkbox.tsx) | Radix 复选（渲染为 `role=checkbox`，需 `aria-label`） |
| `Switch` | [`ui/Switch.tsx`](../../../frontend/src/components/ui/Switch.tsx) | 开关切换 |
| `Input` | [`ui/Input.tsx`](../../../frontend/src/components/ui/Input.tsx) | 单行输入 |
| `Textarea` | [`ui/Textarea.tsx`](../../../frontend/src/components/ui/Textarea.tsx) | 多行文本 |
| `Slider` | [`ui/Slider.tsx`](../../../frontend/src/components/ui/Slider.tsx) | 数值滑块 |
| `Badge` | [`ui/Badge.tsx`](../../../frontend/src/components/ui/Badge.tsx) | 状态/标签徽章（CVA 变体） |
| `StatusBadge` | [`ui/Common.tsx`](../../../frontend/src/components/ui/Common.tsx) | 业务状态徽章（草稿/待审/已批准） |
| `Card` | [`ui/Card.tsx`](../../../frontend/src/components/ui/Card.tsx) | 卡片容器（Header/Title/Description/Content/Footer） |
| `StatCard` | [`ui/StatCard.tsx`](../../../frontend/src/components/ui/StatCard.tsx) | 统计卡（标签→图标+数值+趋势→副标题） |
| `Table*` / `DataTable` | [`ui/shadcn/data-table.tsx`](../../../frontend/src/components/ui/shadcn/data-table.tsx) | 表格原语 + 可排序/分页数据表 |
| `Pagination` | [`ui/Common.tsx`](../../../frontend/src/components/ui/Common.tsx) | 分页器 |
| `Skeleton` | [`ui/Skeleton.tsx`](../../../frontend/src/components/ui/Skeleton.tsx) | 骨架块原语 |
| `SkeletonPresets` | [`ui/SkeletonPresets.tsx`](../../../frontend/src/components/ui/SkeletonPresets.tsx) | 表格/列表/详情/卡片/表单/图表等 8 种骨架预设 |
| `RhineLoader` | [`ui/RhineLoader.tsx`](../../../frontend/src/components/ui/RhineLoader.tsx) | 品牌专属环形加载指示器 |
| `LoadingSpinner` / `ProgressSpinner` | [`ui/LoadingSpinner.tsx`](../../../frontend/src/components/ui/LoadingSpinner.tsx) | 通用加载态 |
| `LoadingState` | [`ui/LoadingState.tsx`](../../../frontend/src/components/ui/LoadingState.tsx) | 加载态组合（含公式生成/面板骨架） |
| `PageState` | [`ui/PageState.tsx`](../../../frontend/src/components/ui/PageState.tsx) | 统一 loading/empty/error/success 四态 |
| `EmptyState` | [`ui/EmptyState.tsx`](../../../frontend/src/components/ui/EmptyState.tsx) | 空状态提示 |
| `EmptyStateIllustration` | [`ui/EmptyStateIllustration.tsx`](../../../frontend/src/components/ui/EmptyStateIllustration.tsx) | 空状态插画（多种类型） |
| `PageHeader` | [`ui/PageHeader.tsx`](../../../frontend/src/components/ui/PageHeader.tsx) | 页面标题区 |
| `Alert` | [`ui/Alert.tsx`](../../../frontend/src/components/ui/Alert.tsx) | 内联提示（Title/Description，注意标题层级） |
| `Toast` / `ToastContainer` | [`ui/Toast.tsx`](../../../frontend/src/components/ui/Toast.tsx) | 轻提示 + 视口容器 + `useToast()` |
| `Tooltip` | [`ui/Tooltip.tsx`](../../../frontend/src/components/ui/Tooltip.tsx) | 悬浮提示（需 Provider） |
| `Progress` | [`ui/Progress.tsx`](../../../frontend/src/components/ui/Progress.tsx) | 进度条 |
| `Divider` | [`ui/Divider.tsx`](../../../frontend/src/components/ui/Divider.tsx) | 分隔线 |
| `Icon` | [`ui/Icon.tsx`](../../../frontend/src/components/ui/Icon.tsx) | Lucide 图标按名渲染 |
| `LazyImage` | [`ui/LazyImage.tsx`](../../../frontend/src/components/ui/LazyImage.tsx) | 视口内懒加载图片 |
| `FocusRing` | [`ui/FocusRing.tsx`](../../../frontend/src/components/ui/FocusRing.tsx) | 统一焦点环（无障碍） |
| `ConditionalRender` | [`ui/ConditionalRender.tsx`](../../../frontend/src/components/ui/ConditionalRender.tsx) | 条件渲染包装 |
| `ErrorBoundary` | [`ui/ErrorBoundary.tsx`](../../../frontend/src/components/ui/ErrorBoundary.tsx) | 渲染异常兜底 |
| `OperationFeedback` | [`ui/OperationFeedback.tsx`](../../../frontend/src/components/ui/OperationFeedback.tsx) | 操作结果反馈（成功/失败/进行中） |
| `SaveStatusIndicator` | [`ui/SaveStatusIndicator.tsx`](../../../frontend/src/components/ui/SaveStatusIndicator.tsx) | 保存状态（已保存/保存中/未保存） |
| `ShortcutHelp` | [`ui/ShortcutHelp.tsx`](../../../frontend/src/components/ui/ShortcutHelp.tsx) | 快捷键帮助面板 |
| `CommandPalette` | [`ui/CommandPalette.tsx`](../../../frontend/src/components/ui/CommandPalette.tsx) | 全局搜索/命令面板 |
| `NotificationBell` | [`ui/NotificationBell.tsx`](../../../frontend/src/components/ui/NotificationBell.tsx) | 通知铃铛 + 未读 |
| `WebSocketStatus` | [`ui/WebSocketStatus.tsx`](../../../frontend/src/components/ui/WebSocketStatus.tsx) | 连接状态/同步延迟 |
| `RadixBadge` / `RadixText` | [`ui/RadixComponents.tsx`](../../../frontend/src/components/ui/RadixComponents.tsx) | 轻量 Badge/Text 包装 |

> 新增页面**先查此表**；确实缺失才新建，且必须落 `components/ui/` 并加入 `index.ts` 导出。

---

## 3. i18n 规范

### 3.1 三语是硬约束

- 语言集合唯一权威：[`i18n/localePrefixes.ts`](../../../frontend/src/i18n/localePrefixes.ts) → `LOCALE_CODES = ['zh-CN','en-US','de-DE']`
- URL 约定（与 hreflang 一致）：`zh-CN` 无前缀、`en-US` → `/en`、`de-DE` → `/de`。**禁止**再写第二份前缀映射表（历史 5 处散落导致切语言后 URL 不动）
- 新增语言化页面必须同步 [`i18n/localePath.ts`](../../../frontend/src/i18n/localePath.ts) 的 `LOCALE_CAPABLE` 白名单，否则该页导航/卡片链接丢语言前缀

### 3.2 文件结构与 key 组织

```
frontend/src/i18n/
├── localePrefixes.ts      # 语言前缀唯一权威
├── localePath.ts          # 站内链接加前缀（白名单制）
├── zh-CN|en-US|de-DE/
│   ├── index.ts           # 汇总：deepMerge(ai, common, nav, titles, { pages: {...} })
│   ├── ai.ts / common.ts / nav.ts / titles.ts
│   └── pages/<pageName>.ts  # 每页一个文件，一页一模块
```

- 命名空间：`ai`、`common`、`nav`、`titles`、`pages.*`
- key 形式：`pages.<pageName>.<语义名>`，语义名用 lowerCamelCase，禁止句点拼长句；示例（`pages/herbCatalog.ts`）：`title`、`subtitle`、`eyebrow`、`composition`、`searchPlaceholder`、`tagFoodHomology`、`statCategories`、`dirCount`（插值 `{{count}}`）
- `document.title` 专用 key 放 `titles.*`（与 `pages.*` 并列，不嵌套）；站点名 key 固定 `pages.home.seo.siteName`

### 3.3 新增文案流程（6 步，缺一步即不合格）

1. 在 `zh-CN/pages/<page>.ts` 建 `export default { <page>: { … } }`
2. 同结构复制到 `en-US/pages/<page>.ts`、`de-DE/pages/<page>.ts`（键集必须**完全一致**、值非空）
3. 三处 `index.ts` 中 `import` 并加入 `deepMerge({}, …, <page>)`
4. 若页面进入浏览器标题体系，在 [`config/routeTitles.ts`](../../../frontend/src/config/routeTitles.ts) 加规则（静态段排在动态段之前，`key` 只写页面名，站点名由 `composeTitle` 追加）
5. 跑 `npm run i18n:guard`（覆盖 `ai/common/nav/titles` 四命名空间）
6. 为 `pages.*` 补注册测试（参照 [`i18n/__tests__/catalogI18nParity.test.ts`](../../../frontend/src/i18n/__tests__/catalogI18nParity.test.ts)）：断言三语键集相同 + 每个值为非空字符串 + 插值占位符一致

### 3.4 缺 key 的兜底行为（务必知道）

- [`i18n.ts`](../../../frontend/src/i18n.ts)：`fallbackLng: ['zh-CN','en-US']`、`supportedLngs` 三语、`load: 'currentOnly'`
- **缺 key 不报错**，i18next 静默回落中文 → 英文/德文页露出中文，CI 仍可能全绿。因此**必须**有断言测试（`catalogI18nParity`、`*KeyRegistration` 系列）
- 中文包静态导入（默认语言零往返），`en-US`/`de-DE` 懒加载；新增语言需同时改 `LOCALE_CODES` + `LOCALE_PREFIX` + `LAZY_LOADERS`

---

## 4. SEO 规范

### 4.1 `PageSEO` 必填 / 常用 props

[`components/seo/PageSEO.tsx`](../../../frontend/src/components/seo/PageSEO.tsx)（通用公开页 head 注入）

| prop | 必填 | 说明 |
|:--|:--:|:--|
| `path` | ✅ | 无语言前缀路由，如 `/docs`、`/peptide-dictionary` |
| `description` | ✅ | 页面描述 |
| `title` | 建议省略 | 省略时从 `config/routeTitles.ts` 解析，保证 `<title>`/og/面包屑/JSON-LD 单一数据源 |
| `localized` | 按需 | 该页是否真有 `/en` `/de` 版本；**false 时不得伪造 hreflang** |
| `type` | 按需 | `WebPage`(默认)/`AboutPage`/`CollectionPage`/`TechArticle`/`FAQPage` |
| `extraJsonLd` | 按需 | 追加 `@graph` 节点（FAQPage、ItemList 等） |
| `breadcrumb` | 按需 | 缺省「首页 → 当前页」 |
| `noindex` | 按需 | 应用页/认证页默认 noindex |
| `ogImage` | 按需 | 缺省 `${SITE_ORIGIN}/og-cover.png` |

### 4.2 输出与硬约束

- 输出：`title`、`description`、`keywords`、`robots`（`index, follow, max-image-preview:large, max-snippet:-1`）、Open Graph、Twitter Card、`canonical`、`hreflang`、JSON-LD
- **canonical 语言前缀取 URL，不取界面语言**（否则中文 URL 被声明成英文规范地址）
- `hreflang`：仅 `localized=true` 输出三语 + `x-default`；非本地化页**必须显式清空**（SPA 切路由会残留上一页 alternates）
- **JSON-LD**：`@graph` = WebPage 子类型节点（`@id: <canonical>#webpage`，`isPartOf: <origin>/#website`，`publisher: <origin>/#organization`）+ `BreadcrumbList`（`@id: <canonical>#breadcrumb`）+ `extraJsonLd`
- 协议纪律：一律 `https://rmfood.cn`（apex，无 www），源集中在 [`config/site.ts`](../../../frontend/src/config/site.ts)
- 标题拼接统一走 `composePageTitle`；详情页由 `TitleManager` 负责，`PageSEO` 不碰 `<title>`

### 4.3 sitemap / llms.txt 是否自动生成 → **不自动**

| 资产 | 位置 | 生成方式 |
|:--|:--|:--|
| `sitemap.xml` | [`frontend/public/sitemap.xml`](../../../frontend/public/sitemap.xml) | **静态手维护**，无生成脚本 |
| `sitemap-news.xml` | `frontend/public/` | 静态（`robots.txt` 已声明引用） |
| `robots.txt` / `llms.txt` / `llms-full.txt` | `frontend/public/` | 静态手维护 |
| 构建期 head 预渲染 | [`frontend/scripts/home-snapshot.mjs`](../../../frontend/scripts/home-snapshot.mjs) | `npm run build` 最后一步注入 meta/hreflang/canonical/JSON-LD 到 `dist/` |

**新增可索引页面时必须手工**在 `sitemap.xml` 增 `<url>`（三语各一条 + `xmlns:xhtml` 的 `hreflang="zh-CN"/"en"/"de"/"x-default"` 互指），并由 [`src/__tests__/geoFiles.test.ts`](../../../frontend/src/__tests__/geoFiles.test.ts) 守门：仅 `https://rmfood.cn`、`<loc>` 唯一、禁 `/formulas|/databases|/dashboard|/login|/billing|/admin`、必须含四种 hreflang。

---

## 5. 资源与构建

### 5.1 Vite 配置事实（[`vite.config.ts`](../../../frontend/vite.config.ts)）

- `base`：**未设置** → 默认 `/`（部署必须挂在域名根）
- `publicDir`：**未设置** → 默认 `frontend/public/`
- alias：`@` → `frontend/src`；dev 端口 `3000`；代理 `/api/`、`/uploads/`、`/health` → `http://127.0.0.1:8000`（前缀**必须带尾斜杠**，否则 `/api-docs` 被误转）
- 版本号构建期从根 `package.json` 注入 `VITE_APP_VERSION`（单一事实源，勿手改 `.env`）

### 5.2 图片放哪 / 怎么命名

| 类型 | 位置 | 引用方式 |
|:--|:--|:--|
| 前端静态图（辞条产品图等） | `frontend/public/<域>/`，现为 `peptides/`（156 张） | `resolveMediaUrl('/peptides/x_4x3.webp')` —— `/peptides/` **不加**后端前缀 |
| 后端图（原料库 `image_url`、药典图） | `backend/uploads/…`、`/api/v1/rmchm/images/…` | 同源经 nginx 反代；分域时配 `VITE_MEDIA_BASE_URL` |
| 品牌资产 | `frontend/public/brand/`（`rhine-*`、favicon、`icon-*`、`apple-touch-icon`） | 暗色**换资产**（`*-light` 白底镂空），**禁止**把标识蓝提亮 |

- **命名**：`<中文名>_1x1.webp` / `<中文名>_4x3.webp`（同一实体两种比例）；ASCII slug 亦可（`oyster_4x3.webp`）。文件名不得与后端源图同名
- **格式**：`webp` 优先（现有 156 张全为 webp）；OG 图用 `png`（`og-cover.png` 1200×630 量级）
- **编码**：带中文/空格的路径**必须**经 `encodeMediaUrl()` / `resolveMediaUrl()`（[`utils/mediaUrl.ts`](../../../frontend/src/utils/mediaUrl.ts)），裸拼会静默 404（`fetch`/`og:image`/`background-image` 不自动编码）
- **渲染**：懒加载用 `LazyImage`；禁止 `<img src>` 直连后端 `:8000`

### 5.3 构建 / 校验命令（`frontend/` 下执行）

```bash
npm run dev        # 开发 :3000
npm run build      # tsc -b && vite build && node scripts/home-snapshot.mjs（含 head 预渲染）
npm run preview    # 预览产物
```

---

## 6. 质量门槛（现有 scripts 全表，新增页面按需勾）

| 命令 | 作用 | 是否阻塞 |
|:--|:--|:--:|
| `npm run lint` | ESLint 9 flat config（`no-var`/`no-redeclare`/`no-irregular-whitespace`/`no-unused-vars`/hooks 规则） | 建议 |
| `npm run typecheck` | `tsc -b --noEmit` | **阻塞**（pre-commit 实跑 `npx tsc --noEmit`） |
| `npm test` | Vitest（`src/**/*.{test,spec}.ts(x)`，jsdom，排除 `**/e2e/**`） | **阻塞**（pre-push） |
| `npm run test:e2e` | Playwright（testDir 仅 `src/components/ai/features/__tests__/e2e`，chromium/firefox/webkit/mobile） | 按需 |
| `npm run theme:gate` | 16 项 `GATE-*` 断言（对比度、`@theme` 生成、循环引用等） | **阻塞** |
| `npm run theme:validate` | 令牌白名单/值校验（0 error 基线） | **阻塞** |
| `npm run ui:guard` | UI/无障碍静态护栏（匿名控件、渐变实底白字、标题跳级等） | **阻塞**（pre-commit） |
| `npm run i18n:guard` | 三语 key 集合一致性（`ai/common/nav/titles`） | **阻塞** |
| `npm run landing:guard` | 落地页专项护栏 | 按需 |

- **`.ui-guard-baseline.json` 的作用**：棘轮基线。当前内容为 `{}`（**0 容忍**）→ 任何新增违规直接失败；仅允许用 `npm run ui:guard:baseline` 收紧（"只减不增"），**不得**为了过钩子而放宽。
- `pre-commit` 实际顺序：肽结构防护 → 后端 `print()` 棘轮 → 前端 `console.log` 棘轮 → `tsc` → ruff → `ui:guard` → 版本一致性。`pre-push`：后端 pytest + 前端 vitest。

---

## 7. 验收清单（合并前必须全部通过，12 条）

- [ ] **1. 令牌合规**：无 hex/rgb/hsl 字面量、无内联 boxShadow、无 `!important` 颜色覆盖 → `npm run theme:validate` 0 error；证据：[`scripts/theme-validate.ts`](../../../frontend/scripts/theme-validate.ts)、[`styles/tokens/base.css`](../../../frontend/src/styles/tokens/base.css)
- [ ] **2. 对比度达标**：亮/暗双模式实底+文字 ≥ 4.5:1（大文本 3:1）；无「反转色阶 + `text-white`」→ `npm run theme:gate` 全绿；证据：[`scripts/theme-audit/theme-gate.mjs`](../../../frontend/scripts/theme-audit/theme-gate.mjs)
- [ ] **3. 暗色正确**：只在 `.dark` 下反转、无 `prefers-color-scheme` 适配、无 `bg-white dark:bg-*` 双值 → 证据：[`styles/tokens/dark.css`](../../../frontend/src/styles/tokens/dark.css)、规范 §4.3 C-1/C-13
- [ ] **4. 组件复用**：使用 `components/ui` 既有组件，未重复造按钮/卡片/表格/Tabs/Badge → 证据：[`components/ui/index.ts`](../../../frontend/src/components/ui/index.ts)
- [ ] **5. 三语齐全**：`zh-CN`/`en-US`/`de-DE` 键集完全一致且值非空 → `npm run i18n:guard` + 页面 parity 测试；证据：[`i18n-key-guard.mjs`](../../../frontend/scripts/i18n-key-guard.mjs)、[`__tests__/catalogI18nParity.test.ts`](../../../frontend/src/i18n/__tests__/catalogI18nParity.test.ts)
- [ ] **6. 页面注册完整**：三处 `i18n/<locale>/index.ts` 已 import，`routeTitles.ts` 已有规则（覆盖率测试会遍历路由断言） → 证据：[`config/routeTitles.ts`](../../../frontend/src/config/routeTitles.ts)、[`config/__tests__/routeTitles.test.ts`](../../../frontend/src/config/__tests__/routeTitles.test.ts)
- [ ] **7. 语言路由**：若页面有 `/en` `/de` 变体，已加入 `LOCALE_CAPABLE` 白名单 → 证据：[`i18n/localePath.ts`](../../../frontend/src/i18n/localePath.ts)
- [ ] **8. SEO head 完整**：公开页挂 `PageSEO` 且 `path`/`description` 齐备；`localized` 与真实语言版本一致；canonical/hreflang/JSON-LD 正常 → 证据：[`components/seo/PageSEO.tsx`](../../../frontend/src/components/seo/PageSEO.tsx)
- [ ] **9. sitemap 已手工登记**：三语 URL + `xhtml:link` hreflang 互指，未含受保护路由 → `npm test -- geoFiles` 通过；证据：[`public/sitemap.xml`](../../../frontend/public/sitemap.xml)、[`src/__tests__/geoFiles.test.ts`](../../../frontend/src/__tests__/geoFiles.test.ts)
- [ ] **10. 图片合规**：静态图在 `public/<域>/`、`webp` + `_1x1/_4x3` 命名、经 `resolveMediaUrl` 引用、`LazyImage` 懒加载 → 证据：[`utils/mediaUrl.ts`](../../../frontend/src/utils/mediaUrl.ts)
- [ ] **11. 类型与测试**：`npm run typecheck` 0 error、`npm test` 全绿（新组件/新逻辑有测试） → 证据：[`package.json`](../../../frontend/package.json)、[`vitest.config.ts`](../../../frontend/vitest.config.ts)
- [ ] **12. 无障碍与 UI 护栏**：交互控件有可访问名、标题层级不跳级、focus 可见、颜色非唯一指示 → `npm run ui:guard` 通过（基线 `{}`，0 容忍）；证据：[`scripts/ui-guard.mjs`](../../../frontend/scripts/ui-guard.mjs)、[`.ui-guard-baseline.json`](../../../frontend/.ui-guard-baseline.json)

---

## 8. 本次审计发现的文档-代码不一致（建议单独立项修复）

1. **品牌主色值**：规范 §3.2 与 `frontend/UI-DESIGN-SYSTEM.md` 均写 `#10b981`，`base.css` 实测 `--color-primary-500: #518F77`、`-600: #32765E`。→ 新增页面**以 `base.css` 为准**；规范表需勘误。
2. **`--space-*` 未进 `@theme`**：规范 §1.1.10 已记录（D-65），故间距 token 只能 `var(--space-4)` 消费，写 `p-space-4` 不生成。
3. **`sitemap-news.xml` 未见实物**：`robots.txt` 与 `geoFiles.test.ts` 均声明/断言其存在，但 `frontend/public/` 清单中只有 `sitemap.xml`。新增新闻类页面时需确认该文件是否需补建。
