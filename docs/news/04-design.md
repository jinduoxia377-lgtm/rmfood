# 莱茵新闻 · 视觉与交互设计规范

> 项目：Rhein Molekül / 莱茵分子（RMFOOD）· 食品 / 多肽研发平台官网 + 工作台
> 文档：`docs/news/04-design.md`（同批 01 内容模型 / 02 接口 / 03 路由 i18n，本文只谈视觉与交互）
> 角色：视觉与交互设计负责人
> 状态：设计定稿，可直接交付前端实现
> 性质：**只读代码库产出**。本文不含组件代码；所有尺寸、间距、颜色、字重均落到现有令牌或本文 §7.3 的新增令牌清单。
> 目录速览：§1 决策总表 · §2 三方向与推荐 · §3 版式骨架 · §4 列表页 · §5 详情页 · §6 后台编辑器 · §7 令牌映射与深色对照 · §8 动效 · §9 无障碍 · §10 组件级规格表 · §11 实现踩坑 · §12 总结
> **ASCII 线框图 6 张**：§4.1 列表页（桌面 / 平板 / 移动同一骨架，差异见 §4.6 表格）、§4.5 置顶区、§4.8 骨架屏、§5.1 详情页（三栏）、§6.1 后台稿件列表、§6.2 后台编辑器。

---

## 0. 一句话结论

**推荐「编辑部 · 学术刊物」方向**：衬线标题 + 34em 行宽 + 界格代替投影 + 单一深绿强调色。
新闻不是营销页，是**可被引用、可被检索、可被长期维护**的出版物；本站已有的九档字号阶梯、中文衬线标题规则、四层背景亮度阶梯，本身就是一套编辑部排版系统，新闻页应当**继承它**而不是另起一套。

---

## 1. 结论先行：做什么 / 不做什么

| 决策 | 内容 | 依据 |
|:---|:---|:---|
| 视觉方向 | 编辑部 / 学术刊物（A），体内嵌「数据新闻」证据模块（B 的两块） | 见 §2 |
| 主色用量 | 全站强调色只用 `--color-primary-text` 一个语义；分类不用色块，用文字 | 现有设计方向「单一强调色」 |
| 卡片层级 | **零投影**，卡与带的界格用 1px `--hairline` | base.css §5.4 四层亮度阶梯 |
| 阅读行宽 | 正文 `34em`（= 34 汉字/行） | type-scale.css `--measure-body` |
| 标题字族 | 衬线 + `font-weight: 400` + `font-synthesis-weight: none` + 中文零字距 | cjk-title.css / subpage-typography.css |
| 新增颜色令牌 | **0 个** | 现有语义令牌已覆盖全部语义（§7.2） |
| 新增非颜色令牌 | 9 个，**全部作用域内声明**（不写进 `base.css`/`dark.css`） | §7.3 |
| 列表网格 | 桌面 **2 列**（不是 3 列），每页 12 条（2×6） | 3 列时单卡内文宽 ≈315px → 19.7 字/行，跌破中文下限（StoriesSection.tsx 注释实测 3 列 18.5 字/行） |
| 详情页 | 正文 3 栏（目录 / 正文 / 侧栏）≥1280，2 栏 1024–1279，单栏 <1024 | §5 |
| 后台编辑器 | Markdown 源码 + 实时预览（复用现有零依赖 `MarkdownRenderer` + `dompurify`） | §6.2 |
| 动效 | 进场 600ms、悬停只变颜色不变位置、按压 scale(0.97)、发布只有状态流转 | §8 |
| 代码落点 | 样式 `frontend/src/styles/components/news.css`（由 `NewsLayout` import，不进 `index.css`）；后台 `frontend/src/styles/components/news-admin.css` | 对齐 02-frontend §4.2 / §7.1 |
| 类前缀 | 公开页 `news-*`（BEM：`news-card__meta`），后台 `news-admin-*`；**不复用 `hp-*` / `lp-*` / `catalog-*`** | 与 02-frontend §7.1 一致 |
| 路由 | 公开 `/news`、`/news/:slug`、`/news/category/:slug`、`/news/t/:tag`、`/news/search?q=`；后台 `/content/news`、`/content/news/:id/edit` | 对齐 01-product §3.1、02-frontend §4.6 |

**明确不做（首版）**：

- 不做满幅大图/深底反白的「杂志封面」式详情页（暗色模式下大面积反白是历史事故高发区，见 THEME_* 系列报告）。
- 不做文字压在图片上的置顶卡（图片对比度不可控）。
- 不做无限滚动（分页可分享、可 SEO、可回退）。
- 不做阅读量/点赞数在公开页的高饱和强调（`--text-tertiary` 小字即可）。
- 不新增 `--surface-paper` 类材质令牌（曾实施后被撤回，见 base.css §4.4 注释）。

---

## 2. 视觉方向：三个候选

### 2.1 候选对照

| 维度 | A 编辑部 / 学术刊物 ⭐推荐 | B 数据新闻 / 实验室仪表 | C 品牌叙事 / 杂志长文 |
|:---|:---|:---|:---|
| 关键词 | 铅字、界格、留白、证据、可引用 | 栅格、等宽数字、指标条、证据卡、图表 | 大图、满幅、章节、情绪、节奏 |
| 标题字族 | 衬线 400（宋 / Noto Serif CJK） | 无衬线 600 | 无衬线 600 + display 档 |
| 正文字号 | `--fs-body` 16px / `--lh-body` 1.7 | 16px / 1.55（更紧，信息密度优先） | `--fs-lead` 17–19px / 1.75（慢读） |
| 行宽 | `--measure-body` 34em | 40em（图表需宽） | `--measure-lead` 30em |
| 色彩 | 纸白 + 墨 + 单一深绿 | 深绿 + 蓝 + 4 级语义状态色 | 深底反白 + 强调色 |
| 图片 | 16:9，`--radius-Apple-md`，图注在下，**不压字** | 图表截图带框线 + 数据卡 | 满幅 21:9 + 全出血 |
| 与现有站点关系 | 直接继承 `hp-*` / `--fs-*` / 四层背景 | 与 `/data` 区块撞脸（同为仪表化） | 与 `hp-*` 首页调性冲突 |
| 暗色风险 | 低（无大面积反白、无投影依赖） | 中（状态色多、色域宽） | **高**（满幅反白面积大） |
| 维护成本 | 低（纯排版，无组件化数据） | 中（每种图表都是组件） | 中（每期都要新图） |

### 2.2 评分（1–5，权重按「官网可信度 / 长期可维护 / 暗色安全」）

| 方向 | 可信度 ×0.4 | 可维护 ×0.3 | 暗色安全 ×0.2 | 差异化 ×0.1 | 加权 |
|:---|:---:|:---:|:---:|:---:|:---:|
| A 编辑部 | 5 | 5 | 5 | 4 | **4.8** |
| B 数据新闻 | 4 | 3 | 4 | 3 | 3.6 |
| C 品牌叙事 | 3 | 4 | 2 | 5 | 3.4 |

### 2.3 推荐 A 的四条硬理由

1. **站点已经是一套编辑部排版。** `cjk-title.css` 把「衬线 + 400 + 禁合成粗体 + 中文零字距 + text-wrap: balance」收敛为唯一一处定义；`type-scale.css` 把字号收敛为九档并给出 `--measure-body: 34em`（34 字/行，正是中文长文舒适区间 25–35 的中位）。新闻页只要**不违反**这两条，视觉就自动与首页、`/platform`、`/stories` 同源。
2. **品牌气质是「以分子之精准」。** 精密 = 克制。方向 B 的仪表化会把新闻页做成第二张 `/data`；方向 C 的情绪化大图与「精准」相斥。
3. **暗色模式的历史包袱。** 仓库里有 200+ 份 THEME_* 报告与 `theme:gate` 门禁（GATE-04/05/11 专查反白色阶与对比度）。**任何依赖「大面积反白 + 图压字」的版式，都是给已知高发故障区加面积。** A 方向的面几乎全部由「纸色 / 带色 / 卡色 + 墨色」构成，令牌翻转即安全。
4. **可引用性 = 可信度。** 研究机构官网的新闻会被截图、被转述、被放进申报材料。衬线标题 + 明确作者 + 明确日期 + 明确引用格式（§5.9）比任何动效都更能传递「这是可以引用的东西」。

### 2.4 A 方向的融合策略（吸收 B 的两块）

在正文体内保留两个**结构化证据模块**，用于数据型新闻（例如「某多肽体外活性数据发布」）：

- **证据条（`news-evidence`）**：一行 2–4 个 `label / value / unit`，value 用 `--fs-h3` 衬线 + `font-variant-numeric: tabular-nums`，label 用 `--fs-caption` `--text-tertiary`。
- **数据表（`news-table`）**：见 §5.5，横向可滚 + `tabindex="0"` + `role="region"`。

这两块**不引入图表库**（recharts/d3 虽在依赖中，但正文里嵌交互图表会带来暗色、a11y、导出三重成本）。需要图就放**静态图 + 图注 + 数据表兜底**。

---

## 3. 版式骨架（三个界面共用）

### 3.1 栅格与断点

| 档位 | 视口 | 容器 | 边距 | 列表网格 | 详情正文 |
|:---|:---|:---|:---|:---|:---|
| 移动 | ≤ 767px | 流式 | 24px（`px-6`） | 1 列 | 单栏，满宽 − 48px |
| 平板 | 768–1023px | 流式 | 24px | 2 列（gap 24px） | 单栏，`max-width: var(--measure-body)` |
| 桌面 | 1024–1279px | `max-w-6xl` 1152px | 32px（`lg:px-8`） | 2 列（gap 32px） | 2 栏：正文 544 + 目录 200 |
| 宽屏 | ≥ 1280px | `max-w-6xl` 1152px | 32px | 2 列（gap 32px） | 3 栏：目录 200 / 正文 544 / 侧栏 200 |

> 断点与全站一致（Tailwind 默认 640/768/1024/1280）。`768` 是 `main h1 → 20px !important` 的触发点（mobile.css），也是 `.hp-nav` 收起汉堡菜单的点（1024）。

### 3.2 容器与垂直节奏

- 容器：`<div class="max-w-6xl mx-auto px-6 lg:px-8">`（与首页/子页完全一致，勿自造）。
- 区块间距：`padding: var(--space-apple-section) 0`（80px）；≤768px 减半（`.hp-section` 已有该媒体查询，直接复用类）。
- 页面顶部：`.hp-nav` 是 `position: fixed`，高 `64px + var(--safe-area-inset-top)`；**所有页面内容第一屏必须留 `padding-top: calc(64px + var(--safe-area-inset-top))`**。
- 页头到列表：`--space-apple-xl` 32px；列表到分页：`--space-apple-xl` 32px。

### 3.3 标题层级（公开页，继承 `.hp-subpage`）

| 层 | 元素 | 字号 | 行高 | 字族/字重 | 用途 |
|:---|:---|:---|:---|:---|:---|
| L1 | `h1` | `--fs-h1`（30→40） | `--lh-h1` 1.2 | 衬线 400 | 页面标题 / 文章标题 |
| L2 | `h2` | `--fs-h2`（26→32） | `--lh-h2` 1.3 | 衬线 400 | 区块标题 / 置顶卡标题 / 正文小节 |
| L3 | `h3` | `--fs-h3`（20→24） | `--lh-h3` 1.4 | 衬线 400 | 卡片标题 / 正文子节 |
| L4 | `h4` | `--fs-h3` 降一档 → 用 `--fs-body` 600 | 1.5 | 无衬线 600 | 侧栏小节、表单分组 |
| 眉标 | `.news-eyebrow` | `--fs-caption` | 1.5 | 衬线 400，`letter-spacing: .02em` | 分类 / 「置顶」/ 日期栏 |
| 正文 | `p` | `--fs-body` 16 | `--lh-body` 1.7 | 无衬线 400 | — |
| 导语 | `.news-lead` | `--fs-lead`（17→19） | `--lh-lead` 1.75 | 无衬线 400 | 页头副标题 / 文章副标题 |
| 元信息 | `.news-meta` | `--fs-caption` | 1.5 | 无衬线 500，`tabular-nums` | 日期 / 阅读时长 / 作者 |

> ⚠️ 移动端陷阱：`mobile.css` 有 `@media (max-width:767px){ main h1{font-size:20px!important} main h2{font-size:18px!important} }`。新闻页必须像 `subpage-typography.css` 那样**同级用 `!important` 夺回**，否则 390 视口下文章标题会掉到 20px（低于 `--fs-caption` 之上的可读预期，且与九档阶梯脱钩）。

---

## 4. 列表页设计（`/news`）

### 4.1 结构总览

```
+-----------------------------------------------------------------+
| .hp-nav (fixed 64px)                                            |
+-----------------------------------------------------------------+
|                        padding-top 64px                          |
|                                                                 |
|  首页 / 莱茵新闻                        <- 面包屑（12.8px）      |
|                                                                 |
|  莱茵新闻 · NEWSROOM                    <- .news-eyebrow        |
|  莱茵新闻                               <- h1 --fs-h1 衬线 400   |
|  记录莱茵分子在食源肽、配方与合规上的公开进展。            [RSS]   |
|  <- .news-lead --fs-lead / --measure-lead 30em / RSS 入口        |
|                                                                 |
|  [全部] 公司动态 产品与技术 行业与法规 科研与合作 活动与公告       |
|  --------------------------------------------------  1px 线      |
|                          [ 搜索新闻...            (x) ]         |
|                                                                 |
+=================================================================+
|  置顶区（仅第 1 页、无筛选时显示）                                |
|  +----------------------------+  +---------------------------+  |
|  |   封面 16:9                |  | 置顶 · 公司动态             |  |
|  |                            |  | 莱茵分子完成 A 轮融资       |  |
|  |                            |  | ← h2 --fs-h2 衬线 400      |  |
|  +----------------------------+  | 导语 3 行 …                |  |
|                                  | 2026-12-18 · 阅读 6 分钟    |  |
|                                  +---------------------------+  |
|                                  +---------------------------+  |
|                                  | 产品与技术 · 12-16         |  |
|                                  | 小卡标题 2 行 …             |  |
|                                  +---------------------------+  |
|                                  +---------------------------+  |
|                                  | 行业与法规 · 12-15         |  |
|                                  | 小卡标题 2 行 …             |  |
|                                  +---------------------------+  |
+=================================================================+
|  最新动态（2 列网格，gap 32px，每页 12 条 = 2 列 × 6 行）           |
|  +-------------------+  +-------------------+                    |
|  | 封面 16:9         |  | 封面 16:9         |                    |
|  +-------------------+  +-------------------+                    |
|  | 公司动态           |  | 产品与技术         |                    |
|  | 标题两行 …         |  | 标题两行 …         |                    |
|  | 摘要三行 …         |  | 摘要三行 …         |                    |
|  | 12-18 · 6 分钟     |  | 12-15 · 4 分钟     |                    |
|  +-------------------+  +-------------------+                    |
|  ...（共 12 张）                                                 |
|                                                                 |
|            [ < ]  1  2  3 …  9  [ > ]   共 42 条                 |
+-----------------------------------------------------------------+
| ≥1280：右侧 240px 栏（RSS / 热门标签 / 相关栏目），与网格并排     |
+-----------------------------------------------------------------+
| SiteFooter                                                      |
+-----------------------------------------------------------------+
```

> 侧栏（≥1280 才出现，01-product §3.2 第 7 条）：240px 宽，`position: sticky; top: var(--news-toc-offset)`。三个块依次为「订阅（RSS 复制按钮 + 一句说明）」「热门标签（≤8 个 chip）」「相关栏目（/stories、/data、/innovation 三个文字链接）」。块间 1px `--hairline`，块内 padding 16px 0。**移动端不渲染侧栏**，其内容下沉到列表底部（用同一组件 + `hidden xl:block` / `xl:hidden` 两个实例，避免重复 DOM 语义）。

### 4.2 页头

| 元素 | 规格 | 令牌 |
|:---|:---|:---|
| 面包屑 | 12.8px，`--text-tertiary`，分隔符 `/`，末项 `--text-primary` 且 `aria-current="page"` | `--fs-caption` |
| 眉标 | `莱茵新闻 · NEWSROOM`，`--fs-caption`，衬线 400，`letter-spacing: .02em`，`--text-tertiary` | `--fs-caption` |
| 标题 h1 | `--fs-h1`，衬线 400，`text-wrap: balance`，下边距 16px | `--fs-h1` / `--lh-h1` |
| 副标题 | `--fs-lead`，`--text-secondary`，`max-width: var(--measure-lead)`（30em），下边距 40px | `--fs-lead` / `--measure-lead` |
| RSS 入口 | 副标题同一行右侧（移动端落到副标题下方），`Rss` 图标 16px + 「RSS」，44px 高，`--text-secondary`，hover → `--color-primary-text` | `--fs-body` |
| 分类 nav | 见 §4.3 | — |
| 搜索框 | 见 §4.4 | — |

### 4.3 分类 nav（5 类固定，链接而非 tabpanel）

**决策：用链接（`<a href>` + `aria-current="page"`），不用 `role="tablist"`、也不用 `aria-pressed`。**

理由：分类是**导航**，URL 走路径（`/news/category/:slug`，01-product §3.1），必须可分享、可抓取、无 JS 可用。`aria-current="page"` 是「当前所在页面」的正确语义；`aria-pressed` 属于切换按钮，用在这里会让读屏播报「已按下」而非「当前页」。

分类与三语名以 `news_categories` 表为准（01-product §2.4），前端**不硬编码中文**：

| slug | 中文 | English | Deutsch |
|:---|:---|:---|:---|
| `company` | 公司动态 | Company | Unternehmen |
| `product` | 产品与技术 | Product & Tech | Produkt & Technik |
| `regulation` | 行业与法规 | Industry & Regulation | Branche & Regulierung |
| `research` | 科研与合作 | Research & Collaboration | Forschung & Kooperation |
| `events` | 活动与公告 | Events & Notices | Veranstaltungen & Hinweise |

```
桌面 / 平板：下划线式（6 项 = 全部 + 5 类）
  全部   公司动态   产品与技术   行业与法规   科研与合作   活动与公告
  ----   ← 当前项 2px --color-primary 下划线
  ────────────────────────────────────────────────  1px --hairline 通栏底线

移动：横向滚动 chip 行（.scrollbar-hide）
  [全部] [公司动态] [产品与技术] [行业与…]  →→
```

| 属性 | 桌面 | 移动 |
|:---|:---|:---|
| 高度 | 44px（触控达标） | 44px |
| 横向内距 | 16px | 12px |
| 字号 | `--fs-body` 16px | `--fs-body` 16px |
| 字重 | 500（未选）/ 600（选中） | 同 |
| 颜色 | `--text-secondary` / 选中 `--text-primary` | 同 |
| 下划线 | 选中 2px `--color-primary`，`inset 0 -2px` | 无（改为 1px 全边框 + `--color-primary` 文字） |
| 焦点 | 全局 `:focus-visible` 环 | 同 |
| 数量 | 6 项在 1024 宽下合计约 560px，**不会溢出**；1280 起更宽裕 | — |

> 移动端 chip 容器：`display:flex; overflow-x:auto; gap: 8px; scrollbar-width:none;` 复用现有 `.scrollbar-hide` 工具类（focus-scroll.css 已提供）。**不要**隐藏滚动条却不给键盘路径——chip 本身是可聚焦的 `<a>`，方向键不可用时 Tab 仍可遍历。

### 4.4 搜索

| 属性 | 值 |
|:---|:---|
| 高度 | 44px（桌面 44，移动 44） |
| 宽度 | 桌面 320px，平板 100%，移动 100% |
| 字号 | `--fs-body` 16px（**必须 ≥16px**，否则 iOS 聚焦缩放，见 mobile.css） |
| 边框 | 1px `--hairline`；聚焦 → 1px `--color-primary` + 3px `--color-primary-container` 外环 |
| 底 | `--surface-card`（不是 `--bg-tertiary`，避免比带更暗） |
| 圆角 | `--radius-Apple-sm` 8px |
| 占位符 | `--text-muted`，**必须 `opacity: 1`**（浏览器默认半透明会拉低对比度，见 HomePage.css 同名注释） |
| 清空按钮 | lucide `X` 16px，`aria-label="清除搜索"`，仅在有值时出现，44×44 热区 |
| 图标 | lucide `Search` 16px，`aria-hidden="true"` |
| 防抖 | 300ms；输入后 400ms 才更新 `aria-live` 计数 |
| 行为 | 写入 `?q=`；回车立即提交；`Escape` 清空并保持焦点 |
| 无结果 | 走 §4.8 空态，文案区分「搜索无结果」与「暂无内容」 |

### 4.5 置顶区（`news-pinned`：1 大卡 + 2 小卡）

只有一组，用于当期最重要的 1–3 条稿件。**仅在第 1 页且无筛选（无 `q`/`tag`/`category`）时显示**；无置顶时整区不渲染、不占位（01-product §3.2 第 2 条）。置顶项不重复出现在网格（前端按 id 去重兜底）。

```
+--------------------------------------------------------------+
|  +--------------------------+  +----------------------------+ |
|  |                          |  | 置顶 · 公司动态             | |
|  |      封面 16:9           |  |                            | |
|  |   --radius-Apple-md      |  | 莱茵分子完成 A 轮融资        | |
|  |   1px --hairline 边框    |  | ← h2 --fs-h2 衬线 400      | |
|  |                          |  |                            | |
|  +--------------------------+  | 导语 3 行，--fs-lead       | |
|                                |                            | |
|                                | 2026-12-18 · 阅读 8 分钟    | |
|                                | ← .news-meta --fs-caption   | |
|                                +----------------------------+ |
|                                ── 1px --hairline ───────────  |
|                                +----------------------------+ |
|                                | 产品与技术 · 12-16          | |
|                                | 小卡标题 2 行 …             | |
|                                +----------------------------+ |
|                                ── 1px --hairline ───────────  |
|                                +----------------------------+ |
|                                | 行业与法规 · 12-15          | |
|                                | 小卡标题 2 行 …             | |
|                                +----------------------------+ |
+--------------------------------------------------------------+
```

| 属性 | 桌面（≥1024） | 平板 / 移动 |
|:---|:---|:---|
| 布局 | `grid-template-columns: 7fr 5fr`，gap 32px，纵向居中 | 单列堆叠：封面在上，文字在下，gap 24px |
| 外框 | 1px `--hairline`，`--radius-Apple-lg` 18px，**无投影**，底 `--surface-card` | 同 |
| 内距 | 32px（`--space-apple-xl`） | 0（封面满出血）+ 文字 24px |
| 封面 | 16:9，`object-fit: cover`，`--radius-Apple-md` 11px，1px `--hairline` | 顶部圆角随外框 |
| 眉标 | 「置顶」用 `--color-primary-text`，其后 `·` + 分类名 | 同 |
| 标题 | `--fs-h2`，衬线 400，2 行截断 | 同 |
| 导语 | `--fs-lead`，`--text-secondary`，3 行截断 | 2 行截断 |
| 元信息 | 日期 + 阅读时长 | 同 |
| hover | 边框 → `--color-primary`，底 → `--surface-band`，240ms `--ease-rise`；**不位移** | 不适用（无 hover） |
| 整卡可点 | `<a>` 包裹整卡；标题是 h2，链接文字即标题（不要 `aria-label` 重复） | 同 |
| 右栏结构 | `5fr` 列内纵向堆叠：大卡文字区 → 2 张无封面小卡，小卡之间 1px `--hairline` | 小卡接在大卡之后，同一条竖线 |
| 小卡（`news-pinned__item`） | 高 96px，padding 20px 0；眉标 `分类 · 日期`（`--fs-caption`，`--text-tertiary`）+ 标题 `--fs-h3` 衬线 400 / 2 行截断 / `--text-primary` | 同 |
| 小卡 hover | 标题 → `--color-primary-text`，200ms | 不适用 |
| 小卡可点 | 整卡 `<a>`；小卡标题用 `h3`（大卡用 `h2`，层级不跳） | 同 |

### 4.6 卡片网格（`news-card`）

| 属性 | 桌面 | 平板 | 移动 |
|:---|:---|:---|:---|
| 列数 | 2 | 2 | 1 |
| 每页条数 | 12（2 列 × 6 行） | 12 | 12（01/02 定的 `pageSize = 12`，2 列下正好 6 行） |
| 列间距 | 32px | 24px | 0（纵向 24px） |
| 卡内距 | 24px（`--space-apple-lg`） | 24px | 20px |
| 封面比例 | **16:9** | 16:9 | 16:9 |
| 封面圆角 | `--radius-Apple-md` 11px（上圆角，下方贴文字区） | 同 | 同 |
| 标题 | `--fs-h3`（20→24），衬线 400，**2 行截断**，`text-wrap: balance` | 同 | 同 |
| 摘要 | `--fs-body` 16px / `--lh-body` 1.7，`--text-secondary`，**桌面 3 行、平板/移动 2 行**截断 | 2 行 | 2 行 |
| 元信息 | `--fs-caption`，`--text-tertiary`，`tabular-nums`，`日期 · 分类 · 阅读时长` | 同 | 同 |
| 卡底 | `--surface-card` | 同 | 同 |
| 边框 | 1px `--hairline`，`--radius-Apple-md` 11px | 同 | 同 |
| 阴影 | **无** | 无 | 无 |
| hover | 边框 `--color-primary` + 底 `--surface-band`，240ms；标题色 → `--color-primary-text`，200ms | 无 hover | 无 hover |
| active | `transform: scale(0.995)`，120ms `--ease-spring` | — | — |

**为什么 2 列而不是 3 列**：1152px 容器下 3 列时单卡内文宽 = `(1152 − 2×32) / 3 − 48 = 314px` → @16px 仅 19.6 字/行；2 列时 `(1152 − 32) / 2 − 48 = 512px` → 32 字/行，正好落在 25–35 舒适区。摘要固定 3 行截断，属于 type-scale.css 明确豁免的「两行及以上块按右边界齐优先」范畴，但 3 行仍应尽量接近舒适区间，故取 2 列。

> ⚠️ **与 02-frontend §4.3「3 列 × 4 行」的分歧**：02 的 `pageSize = 12` 在 2 列下同样成立（2 × 6 = 12），因此**只改列数，不改接口参数**。若团队坚持 3 列（例如为了同屏信息量），必须同时满足两条补偿：卡片摘要**压到 2 行**、标题压到 2 行，并在验收时接受「19.6 字/行 < 中文下限 25 字/行」这一偏离；否则不通过设计评审。裁决权在本文（设计负责人），理由与 StoriesSection.tsx 的实测一致。

**德语长词兜底**（必须实现，`/de/news` 会踩）：

```css
#hp-main.hp-news .news-card { overflow-wrap: break-word; }
html[lang^="de"] #hp-main.hp-news .news-card :is(h2, h3, p) { hyphens: auto; }
```

（与 `subpage-typography.css` 对 `.hp-card` 的处理逐条同源；`Präzise Inhaltsstoffberechnung` 这类单字 30 字符在 512px 栏、24px 字号下无法自然换行。）

### 4.7 分页（`news-pagination`）

```
        [ < 上一页 ]   1   2   3   ...   9   [ 下一页 > ]
                  共 42 条 · 第 1 / 9 页
```

| 属性 | 值 |
|:---|:---|
| 按钮尺寸 | **44×44px**（现有 `Common.tsx` 的 `Pagination` 是 32×32，**不达标，不复用**） |
| 字号 | `--fs-body` 16px，页码 `tabular-nums` |
| 当前页 | 底 `--color-primary-surface`，字 `--color-on-primary-surface`，`aria-current="page"` |
| 普通页 | 字 `--text-secondary`，底透明，边框 1px `--hairline` |
| 禁用 | 字 `--text-disabled`，`aria-disabled="true"`，`cursor: not-allowed` |
| 省略号 | `--text-tertiary`，不可聚焦（`<span aria-hidden="true">`） |
| 计数 | `--fs-caption`，`--text-tertiary`，`aria-live="polite"`（翻页后播报「第 2 页，共 9 页」） |
| 键盘 | 原生 `<button>`；容器 `<nav aria-label="新闻分页">` |
| URL | `?page=2`，可分享；同时输出 `<link rel="prev/next">` |
| 移动 | 隐藏页码，只留「上一页 / 下一页」+ 「第 1 / 9 页」文本，44px 高 |

> **与 02-frontend §4.3「复用 `components/ui/Common.tsx` 的 `Pagination`」的裁决：不复用，新建 `NewsPagination`。**
> 现组件的三条硬伤：① 页码按钮 `w-8 h-8` = 32×32，低于 44×44 触控下限；② 文案「共 N 条 / 上一页 / 下一页」与 `aria-label="分页"` 硬编码中文，进 `/en/news`、`/de/news` 即失效；③ `totalPages <= 1` 时 `return null`，第 1 页时整块消失造成高度跳动。
> 替代方案（改 `Common.tsx`）会波及全站约 40 处分页，回归面远大于收益，**不采纳**。若后续要统一，应作为独立任务先把 `Pagination` 改成 44px + 接收 `labels` prop，再让新闻页回切。

### 4.8 空态 / 加载态 / 错误态（三态严格区分）

| 态 | 触发 | 视觉 | 文案（i18n key） | a11y |
|:---|:---|:---|:---|:---|
| 加载 | 首屏 / 翻页 / 改筛选 | 3 张骨架卡（封面 16:9 + 2 行标题 + 2 行摘要 + 元信息行），`.skeleton` shimmer 1.8s | —（不显示文字） | `aria-busy="true"` 于列表容器；`.skeleton` 元素 `aria-hidden="true"` |
| 空（无内容） | 后端 0 条 | 虚线框 1px dashed `--hairline`，`--radius-Apple-sm`，`min-height: 240px`，居中图标 lucide `Newspaper` 32px `--text-tertiary` | `pages.news.empty.title` / `.desc` | `role="status"` |
| 空（筛选无结果） | `q` 或 `category` 有值 | 同上，图标换 `SearchX` | `pages.news.empty.filtered` + 按钮「清除筛选」 | `role="status"`，按钮可聚焦 |
| 错误 | 请求失败 / 超时 / 结构不合法 | 同虚线框，图标 `AlertTriangle` 32px `--color-error`，主按钮「重试」（`hp-cta-outline`） | `pages.news.error.title` / `.retry` | `role="alert"` |

**数据纪律（沿用 `useFeaturedStories` 的做法）**：拿不到真实数据时**只渲染空态，绝不渲染编造卡片**；请求超时 3s 即降级；不 throw、不 hang。

骨架屏规格：

```
+-------------------+  封面区：aspect-ratio 16/9，--radius-Apple-md
|    (skeleton)     |
+-------------------+
| ▓▓▓▓▓▓▓▓▓▓▓▓      |  标题行 1：60% 宽 × 24px 高
| ▓▓▓▓▓▓▓▓          |  标题行 2：40% 宽 × 24px 高
| ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓  |  摘要：100% × 16px
| ▓▓▓▓▓▓▓▓▓▓▓▓      |  摘要：70% × 16px
| ▓▓▓▓ · ▓▓ · ▓▓    |  元信息：3 段 13px
+-------------------+
```

> `.skeleton` 的 `animation: shimmer` 已在 `micro-interactions.css` 中被 `prefers-reduced-motion: reduce` 关闭，**不要**在新闻 CSS 里重写 duration（environment.css 是唯一权威）。

---

## 5. 详情页设计（`/news/:slug`）

### 5.1 结构总览（桌面 ≥1280，三栏）

```
+-------------------------------------------------------------------+
| .hp-nav (fixed 64px)                                              |
+-------------------------------------------------------------------+
| ▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁ 阅读进度条 2px（可选，reduced-motion 下隐藏）|
+-------------------------------------------------------------------+
| 首页 / 莱茵新闻 / 公司动态                    <- 面包屑 ol         |
| <- 返回新闻列表                                                    |
+-------------------------------------------------------------------+
| 公司动态 · 2026-12-18 · 更新于 2026-12-19                          |
| 某多肽体外活性研究取得进展，IC50 达 0.42 mM                          |
| <- h1 --fs-h1 衬线 400 / --lh-h1 / 2 行内                         |
| 我们以 34 个食源肽段为起点，用统一方法测定了……                       |
| <- .news-lead --fs-lead / --measure-lead                           |
| [头像] 王 · 研究负责人   阅读 8 分钟   1,204 次阅读   [分享 ▾]      |
+===================================================================+
|  [                   封面 16:9 满容器宽                    ]      |
|  图 1  黄芪来源肽段的体外活性测定装置示意。图注：--fs-caption      |
+-------------------------------------------------------------------+
|  +-----------+   +-----------------------------+   +-----------+  |
|  | 目录       |   | 正文（34em / 544px）        |   | 相关阅读   |  |
|  | (sticky)  |   |                             |   |           |  |
|  |           |   | ## 一、研究背景              |   | 3 张迷你卡 |  |
|  | 一、研究背景 |   | 段落 …（16/1.7，段距 20px）  |   |           |  |
|  | 二、方法与数据 |   |                             |   |           |  |
|  | 三、结果    |   | > 引用块（3px 左规线）        |   |           |  |
|  | 四、讨论    |   |                             |   |           |  |
|  |           |   | [证据条：2–4 个指标]         |   |           |  |
|  |           |   |                             |   |           |  |
|  +-----------+   +-----------------------------+   +-----------+  |
+-------------------------------------------------------------------+
| 文末区块（正文宽度内，非侧栏）                                      |
|  #活性肽 #药食同源 #版本发布            <- 标签，≤5 个 chip        |
|  ── 资料来源与授权 ──                                             |
|  ── 免责声明（法规类必现）──                                        |
|  ── 作者 / 编辑部简介 ──                                          |
|  [ 单一 CTA：申请准入 / 联系合作 / 查看相关案例 ]                    |
+-------------------------------------------------------------------+
| 上一篇 / 下一篇（左右两栏）                                        |
+-------------------------------------------------------------------+
| 返回新闻列表（居中）                                                |
+-------------------------------------------------------------------+
| SiteFooter                                                        |
+-------------------------------------------------------------------+
```

### 5.2 文章头

| 元素 | 规格 | 令牌 |
|:---|:---|:---|
| 面包屑 | `首页 / 莱茵新闻 / 分类 / 标题`，`<nav aria-label>` + `<ol>`；末项为当前页（`aria-current="page"`，`--text-primary`），超长时中间项用 `…` 折叠 | `--fs-caption` |
| 返回列表 | lucide `ArrowLeft` 16px + 「返回新闻列表」，44px 高，`--text-secondary`，hover → `--color-primary-text` | — |
| 眉标行 | `分类 · 发布日期 · 更新于`，`--fs-caption`，`--text-tertiary`，`letter-spacing: .02em`；日期为 `<time datetime>` | `--fs-caption` |
| h1 | `--fs-h1`（30→40），衬线 400，`text-wrap: balance`，`margin-top: 12px` | `--fs-h1` / `--lh-h1` |
| 副标题 | `--fs-lead`，`--text-secondary`，`--measure-lead` 30em，`margin-top: 16px` | `--fs-lead` |
| 作者行 | 头像 40px 圆形（无头像则首字衬线 + `--color-primary-container` 底）+ 作者名 `--fs-body` 500 `--text-primary` + 分隔点 + 阅读时长 + 分隔点 + 阅读量（`--text-tertiary`，`tabular-nums`）；`margin-top: 24px` | `--space-apple-lg` |
| 分享 | 桌面放作者行右侧；移动放文末区块（§5.10） | — |
| 头到封面 | 40px | `--space-apple-xl` + 8 |
| 「已归档」提示 | `status=archived` 时在 h1 上方插一条 `.news-notice`：底 `--color-warning-container`、字 `--text-primary`、左 3px `--color-warning`、`role="note"` | `--color-warning-container` |
| 「已下线」页 | `status=offline` 时整页替换为 `EmptyState`：「该内容已下线」+ 返回列表；HTTP 410（01-product §3.3） | — |

### 5.3 封面

| 属性 | 桌面 | 移动 |
|:---|:---|:---|
| 宽度 | 容器满宽（1152 − 64 = 1088px） | 满宽 − 48px |
| 比例 | 16:9（`aspect-ratio: 16 / 9`） | 16:9 |
| 圆角 | `--radius-Apple-lg` 18px | 11px |
| 边框 | 1px `--hairline` | 同 |
| 图 | `object-fit: cover`，`loading="eager"`（首屏 LCP），`decoding="async"`，显式 `width`/`height` 防 CLS | 同 |
| 无封面 | 渲染 `.news-cover-fallback`：底 `--surface-band`，中央 `--color-primary` 7% 的 24px 网格纹（复用 `.hp-story-figure::before` 的做法）+ 品牌字标 | 同 |
| 图注 | 封面下方 8px，`--fs-caption`，`--text-tertiary`，`<figcaption>`，左对齐，`max-width: 100%` | 同 |

### 5.4 正文排版（`news-article`）

作用域：`#hp-main.hp-news .news-article`。行宽 `max-width: var(--measure-body)`（34em / 544px @16px）。

| 元素 | 字号 | 行高 | 间距 | 颜色 | 备注 |
|:---|:---|:---|:---|:---|:---|
| `p` | `--fs-body` 16 | `--lh-body` 1.7（27.2px） | 段间 20px（`--space-5`） | `--text-secondary` | 覆盖全局 `p{margin-bottom:16px}` |
| `h2` | `--fs-h2` 26→32 | `--lh-h2` 1.3 | 上 48px / 下 16px | `--text-primary` | 衬线 400；移动端需 `!important`（§3.3） |
| `h3` | `--fs-h3` 20→24 | `--lh-h3` 1.4 | 上 32px / 下 12px | `--text-primary` | 衬线 400 |
| `h4` | `--fs-body` 16 / 600 | 1.5 | 上 24px / 下 8px | `--text-primary` | 无衬线 600（避免四级衬线过密） |
| `a` | 继承 | — | — | `--color-primary-text` | `text-decoration: underline; text-underline-offset: 3px; text-decoration-thickness: 1px` |
| `strong` | 继承 | — | — | `--text-primary` | 600；中文禁合成粗（`font-synthesis-weight: none`） |
| `em` | 继承 | — | — | `--text-primary` | 中文不用斜体（字形会歪），用 `font-style: normal` + 字重 500 |
| `ul / ol` | `--fs-body` | 1.7 | 上下 20px，左内距 24px | `--text-secondary` | marker 色 `--color-primary`；`li + li` 8px |
| `blockquote` | `--fs-lead` 17→19 | `--lh-lead` 1.75 | 上下 32px | `--text-primary` | 左 3px `--color-primary-border`，左内距 24px，底 `--color-primary-container` @ 40% 可省略（默认不加底） |
| `blockquote cite` | `--fs-caption` | 1.5 | 上 8px | `--text-tertiary` | 前面加 `—` |
| `figure` | — | — | 上下 32px | — | 满行宽；`<figcaption>` `--fs-caption` `--text-tertiary` 上距 8px |
| `hr` | — | — | 上下 48px | 1px `--hairline` | 分隔章节 |
| `table` | `--fs-body` 16 | 1.5 | 上下 32px | — | 见 §5.5 |
| `code`（行内） | 继承 16 | 继承 | 左右 6px | `--text-primary` | `--font-mono`，底 `--bg-tertiary`，`--radius-xs` 4px，padding 2px 6px |
| `pre` | `--fs-body` 16 | 1.6 | 上下 32px | `--text-primary` | `--font-mono`，底 `--bg-tertiary`，`--radius-sm` 6px，padding 16px，`overflow-x:auto`，**`tabindex="0"`**（键盘可滚） |
| `mark` | 继承 | — | — | `--text-primary` | 底 `--color-warning-container`，padding 0 2px |
| 首段 | — | — | — | `--text-primary` | 首段可用 `--fs-lead`（导语式）——**仅在编辑显式选择时**，不自动 |

> 中文正文**不用斜体**：`em` 在 CJK 字体里会被合成倾斜，笔画走形；用字重与颜色表达强调。

### 5.5 表格（正文内）

```
+------------------------------------------------------+
| 参数            单位      对照组      实验组           |  <- 表头底 --surface-band
+------------------------------------------------------+
| IC50            mM        1.02       0.42  ↓58%      |  <- 数字 tabular-nums
| 半衰期          h         2.4        5.1             |
+------------------------------------------------------+
```

| 属性 | 值 |
|:---|:---|
| 字号 | `--fs-body` 16 / 行高 1.5 |
| 表头 | 底 `--surface-band`，字 `--text-primary` 600，`text-align: left`，padding 12px 16px |
| 单元格 | padding 12px 16px，底 `--surface-card`，下边框 1px `--hairline` |
| 数字列 | `font-variant-numeric: tabular-nums`，右对齐（在编辑器侧标记） |
| 圆角 | 外层容器 `--radius-Apple-sm` 8px + `overflow: hidden` |
| 溢出 | 外层 `<div class="news-table-wrap" role="region" aria-label="表格：{caption}" tabindex="0">`，`overflow-x: auto` |
| 移动 | 横向滚动，首列 `position: sticky; left: 0; background: var(--surface-card)` |
| 无障碍 | 必须有 `<caption>`（可视觉隐藏）；表头用 `<th scope="col">` |

### 5.6 目录（TOC，`news-toc`）

```
本文目录
├ 一、研究背景            <- 当前项：--color-primary-text + 左侧 2px 规线
├ 二、方法与数据
├ 三、结果
└ 四、讨论
```

| 属性 | 桌面（≥1280） | 1024–1279 | <1024 |
|:---|:---|:---|:---|
| 位置 | 第 1 栏，`position: sticky` | 第 1 栏（窄 176px） | 折叠到正文上方（`<details>`） |
| 宽度 | 200px | 176px | 100% |
| sticky 偏移 | `top: calc(64px + var(--safe-area-inset-top, 0px) + 24px)` | 同 | — |
| 字号 | `--fs-body` 16 / 行高 1.5 | 同 | 同 |
| 项间距 | 12px | 12px | 8px |
| 当前项 | `--color-primary-text` 600 + 左侧 2px `--color-primary`（`padding-left: 12px`） | 同 | 同 |
| 非当前 | `--text-tertiary` 400，hover → `--text-primary` | 同 | 同 |
| 最大高度 | `max-height: calc(100vh - 120px); overflow-y: auto; scrollbar-width: thin` | 同 | 无 |
| 语义 | `<nav aria-label="本文目录"><ol>` | 同 | 同 |
| 当前项标记 | `aria-current="location"` | 同 | 同 |
| 滚动监听 | `IntersectionObserver`，`rootMargin: "-80px 0px -70%"`；节流 100ms | 同 | 同 |

**为什么目录用 `<ol>` 而不是 `<ul>`**：章节有顺序，读屏会播报「列表 4 项」，序号由样式给，不重复播报。

### 5.7 侧栏（相关阅读 / 上下篇）

| 块 | 规格 |
|:---|:---|
| 相关阅读 | 3 条**迷你卡**：无封面，只有「分类眉标 + 2 行标题 + 日期」，条目间 1px `--hairline` 分隔，条目 padding 16px 0；标题 `--fs-body` 500 衬线？→ 用**衬线 400 / `--fs-body`**（小尺寸下衬线在 16px 仍可读，且与正文标题同族） |
| 上一篇 / 下一篇 | 位于正文之后、整页宽（不是侧栏）：左右两栏 `grid-template-columns: 1fr 1fr`，gap 32px；每栏：「上一篇」眉标 `--fs-caption` `--text-tertiary` + 标题 `--fs-h3` 衬线 2 行截断；左侧对齐 / 右侧右对齐；移动端纵向堆叠 |
| 分隔 | 上下篇块上方 1px `--hairline`，`margin-top: 64px`，`padding-top: 32px` |
| 相关阅读为空 | 整块不渲染（不留空壳） |

### 5.8 返回列表

- 位置 1：文章头左上（§5.2），所有视口都显示。
- 位置 2：文章尾、相关阅读之后，居中或左对齐的 `hp-cta-outline`（44px 高）「返回新闻列表」。
- 滚动位置恢复：从列表点入时把列表滚动位置存 `sessionStorage`，返回时恢复；列表页 `useEffect` 里 `scrollTo(0, saved)`，避免用户被弹回顶部。

### 5.9 分享

| 项 | 规格 |
|:---|:---|
| 主按钮 | 「复制链接」：lucide `Link2` 16px + 文案；44px 高；`hp-cta-outline` 样式 |
| 反馈 | 点击后按钮文字变「已复制」，2s 后复原；同时 `aria-live="polite"` 播报「链接已复制」；失败播报「复制失败，请手动复制」 |
| 次按钮 | 二维码（`qrcode` 依赖已在 package.json）：点击弹出 200×200 弹层，`--z-modal-content`，`aria-modal="true"`，`Escape` 关闭并回焦 |
| 邮件 | `mailto:?subject=…&body=…`（`encodeURIComponent`，标题走当前语言） |
| 移动 | 分享条移到文章尾，横向排列，每个 44×44 |
| 图标按钮 | 必须 `aria-label`（lucide 图标 `aria-hidden`） |

### 5.10 文末区块（标签 / 来源 / 免责 / 作者 / 单一 CTA）

位置：正文之后、上下篇之前，宽度与正文同（`var(--news-measure)`）。整块与正文之间 64px 留白 + 1px `--hairline`。

| 块 | 规格 | 备注 |
|:---|:---|:---|
| 标签 | `#标签` chip，高 32px，内距 12px，底 `--color-primary-container`，字 `--color-primary-text` `--fs-caption`，圆角 `--radius-pill`；最多 5 个；整块 `<ul>` + `aria-label="标签"` | 受控词表（01-product §2.5），点击进 `/news/t/:tag` |
| 资料来源与授权 | 折叠面板（`<details>` 原生）标题 `--fs-body` 500，内容 `--fs-caption` `--text-tertiary`，链接可点 | 仅当文章填了 `sources` 时渲染 |
| 免责声明 | 底 `--surface-band`，内距 16px，`--fs-caption` `--text-secondary`，圆角 `--radius-Apple-sm`；**法规/健康类文章必现** | 文案由 `pages.news.detail.disclaimer` 提供，不写死 |
| 作者 / 编辑部简介 | 头像 40 + 姓名 16/500 + 一句话简介 13/`--text-tertiary`；最多 2 人 | 与 §5.2 作者行同源数据 |
| 单一 CTA | 每篇**最多 1 个**：`hp-cta-primary`（申请准入）或 `hp-cta-outline`（联系合作）；由文章字段 `cta_type` 决定，缺省不渲染 | 01-product §3.3 第 7 条：不堆叠 3 个以上按钮 |
| 分享（移动） | 文末区块顶部，`NewsShareBar` 横向 | 桌面仍在文章头 |

> 上下篇与「返回列表」在文末区块**之后**（§5.7 / §5.8），顺序固定：标签 → 来源 → 免责 → 作者 → CTA → 上下篇 → 返回列表。

---

## 6. 后台撰写界面设计

> 后台在**应用壳**（`MainLayout`）内，不在 `#hp-main` 内。因此：
> **公开页用九档 `--fs-*` / `hp-*` / 衬线标题；后台用平台 `--text-*` / `.card` / `.input` / `.badge` / 无衬线。两套令牌不可交叉使用**（`--fs-*` 只在 `:is(#hp-main, .lp-root, .sf-root)` 内定义，后台取到的是 UNDEFINED）。

### 6.1 稿件列表（`/content/news`）

```
+---------------------------------------------------------------------------+
| 新闻管理                                            [+ 新建稿件]           |
| 共 42 篇 · 已发布 28 · 待审 3 · 定时 2 · 草稿 11                            |
+---------------------------------------------------------------------------+
| [搜索标题/作者…        ]  [状态 ▾]  [分类 ▾]  [排序：更新时间 ▾]           |
+---------------------------------------------------------------------------+
| [x] | 标题                       | 分类     | 状态   | 更新    | 操作     |
+---------------------------------------------------------------------------+
| [ ] | 某多肽体外活性研究…         | 科研与合作 | ●已发布 | 12-18  | 编辑 ⋯   |
| [ ] | 莱茵分子完成 A 轮…          | 公司动态 | ●待审   | 12-17  | 编辑 ⋯   |
| [ ] | 关于配料表新规的解读         | 行业与法规 | ●草稿   | 12-16  | 编辑 ⋯   |
+---------------------------------------------------------------------------+
| 已选 2 项：  [批量发布] [批量下线] [批量删除] [取消选择]                    |
+---------------------------------------------------------------------------+
|                                  [ < ] 1 2 3 [ > ]                        |
+---------------------------------------------------------------------------+
```

| 元素 | 规格 |
|:---|:---|
| 页头 | `PageHeader` 组件（现有 `components/ui/PageHeader.tsx`），标题 `--text-h3` 600 |
| 统计行 | `--text-caption`，`--text-muted`，`tabular-nums` |
| 工具条 | 高 56px，sticky（`top: var(--header-height)`），底 `--bg-surface-container`，下边框 1px `--border-color` |
| 搜索 | `.input` 高 40px，宽 280px；移动端满宽 |
| 状态筛选 | 下拉（Radix `Select`，已在 `components/ui/shadcn/select.tsx`） |
| 分类筛选 | 同上 |
| 表格 | `--text-body` 14px（平台档），行高 56px，行 hover 底 `--hover-bg`（`.row-hover` 工具类已存在） |
| 标题列 | `--text-body` 500，`--text-primary`，1 行截断 + `title` 属性 |
| 状态徽章 | 复用 `.badge .badge-draft / .badge-pending / .badge-approved / .badge-archived`（见 §6.5 映射） |
| 勾选列 | 宽 48px，`<input type="checkbox">` 44×44 热区；表头全选带 `indeterminate` |
| 操作列 | 「编辑」文字按钮 + `⋯` 菜单（Radix `DropdownMenu`：预览 / 复制链接 / 下线 / 删除） |
| 批量条 | 出现时**替换**工具条（不叠加），高度 56px，`role="region" aria-label="批量操作"` |
| 删除确认 | Radix `AlertDialog`，`--z-modal-backdrop` 1000 / `--z-modal-content` 1001，危险按钮底 `--color-error` |
| 空态 | `EmptyState` 组件（`variant="empty"`），带「新建稿件」主按钮 |
| 加载 | 表格 8 行骨架（`Skeleton` 组件，`skeleton` 类） |
| 错误 | `EmptyState variant="error"` + 「重试」 |
| 移动端 | `<1024` 表格换成卡片列表（标题 + 状态徽章 + 分类/更新两行元信息 + `⋯`），操作全部收进 `DropdownMenu`（02-frontend §7.2）；**不做横向滚动表格** |
| 修订历史 | `⋯` → 「修订历史」打开右侧抽屉 `NewsRevisionDrawer`（宽 420，`--z-modal-content`）：版本号 + 时间 + 作者 + 「恢复」按钮，恢复前二次确认 |
| 图片上传 | 编辑器内拖拽/粘贴/选择；上传中显示进度条（`--color-primary` 2px），完成后自动插入 `![alt](url)`；失败 Toast + 保留原内容 |

### 6.2 编辑器布局（`/content/news/:id/edit`）

**决策：左正文 + 右预览（可关），右固定发布侧栏。**

```
+---------------------------------------------------------------------------------+
| < 返回列表   稿件标题…                          [保存状态] [预览] [发布 ▾]        |
+---------------------------------------------------------------------------------+
| 标题 [_______________________________________________________________] 42/60    |
| 摘要 [_____________________________________________________________] 88/160   |
|                                                                                 |
| +------------------------------------------+  +------------------------------+  |
| | [B][I][H2][H3][链接][列表][引用][代码][图] |  | 实时预览                     |  |
| +------------------------------------------+  |  (MarkdownRenderer)          |  |
| | 正文（Markdown 源码，等宽）               |  |                              |  |
| |                                          |  |  某多肽体外活性研究取得进展    |  |
| | ## 一、研究背景                           |  |  导语…                        |  |
| |                                          |  |  ## 一、研究背景              |  |
| | 我们以 34 个食源肽段为起点……              |  |  我们以 34 个食源肽段为起点…   |  |
| |                                          |  |                              |  |
| +------------------------------------------+  +------------------------------+  |
| | 字数 1,842 · 预计阅读 5 分钟               |                                |
+---------------------------------------------------------------------------------+
|  右侧固定侧栏 320px：                                                            |
|   +--------------------------------------+                                      |
|   | 状态   [草稿 ▾]                       |                                      |
|   | 发布   [ 立即 ] [ 定时 ▾ 2026-12-20  ] |                                      |
|   | 分类   [科研与合作 ▾]                  |                                      |
|   | 标签   [#多肽][#活性][+ 添加]  3/8     |                                      |
|   | 封面   [ 拖入图片 / 点击选择 ]  16:9   |                                      |
|   | SEO    ▾ 标题 / 描述 / slug / OG      |                                      |
|   | 语言   [中文][EN][DE]  ← 三语版本     |                                      |
|   +--------------------------------------+                                      |
+---------------------------------------------------------------------------------+
```

| 属性 | 桌面 ≥1440 | 1280–1439 | 1024–1279 | <1024 |
|:---|:---|:---|:---|:---|
| 正文 + 预览 | 左右各 50%，gap 0（中间 1px `--border-color`） | 60 / 40 | 预览默认关闭（可切换） | 预览改为 Tab 切换 |
| 发布侧栏 | 固定右栏 320px | 300px | 抽屉（`Radix Dialog`，右侧滑出 360px） | 全屏底部抽屉 |
| 编辑区最小高 | `calc(100vh - 220px)` | 同 | 同 | 同 |
| 工具栏 | 单行，sticky（`top: var(--header-height)`） | 同 | 同 | 横向滚动 |
| 侧栏滚动 | 独立 `overflow-y: auto` | 同 | 同 | 同 |

### 6.3 工具栏

| 组 | 项 | 图标（lucide） | 插入语法 |
|:---|:---|:---|:---|
| 块样式 | 正文 / H2 / H3 / 引用 / 代码块 | `Pilcrow` / `Heading2` / `Heading3` / `Quote` / `Code2` | `## ` / `### ` / `> ` / 三个反引号围栏 |
| 行内 | 加粗 / 斜体 / 行内代码 / 链接 | `Bold` / `Italic` / `Code` / `Link2` | `**` / `*` / `` ` `` / `[](url)` |
| 列表 | 无序 / 有序 | `List` / `ListOrdered` | `- ` / `1. ` |
| 插入 | 图片 / 表格 / 分隔线 / 证据条 | `Image` / `Table` / `Minus` / `BarChart3` | `![]()` / 表格模板 / `---` / 自定义块 |
| 历史 | 撤销 / 重做 | `Undo2` / `Redo2` | — |

| 属性 | 值 |
|:---|:---|
| 按钮 | 36×36px（图标 16px），`--radius-sm` 6px，hover 底 `--hover-bg`，按下 `scale(0.96)` 120ms |
| 分组间隔 | 1px 竖线 `--border-color`，高 20px，左右 8px |
| 禁用态 | `--text-disabled`，`cursor: not-allowed` |
| 焦点 | 全局环；工具栏整体 `role="toolbar" aria-label="格式工具栏"`，方向键左右移动（roving tabindex） |
| 快捷键 | `Ctrl/Cmd+B/I/K`、`Ctrl/Cmd+S`（保存）；`Shift+?` 弹出快捷键说明（现有 `ShortcutHelp`） |

### 6.4 发布侧栏

| 字段 | 控件 | 校验 | 错误提示位置 |
|:---|:---|:---|:---|
| 状态 | Radix `Select`：草稿 / 待审 / 已发布 / 已下线 | — | — |
| 发布时间 | `datetime-local` + 「立即发布」开关 | 定时时间必须 > 当前时间 | 字段下 12.8px `--color-error` |
| 分类 | Radix `Select`（单选，必填） | 必填 | 字段下 |
| 标签 | chips 输入，最多 8 个，每个 ≤ 12 字 | 超限禁用「添加」并提示 | 输入框下 |
| 封面 | 拖拽区 16:9 预览，点击选择；≤ 2MB，WebP/JPG/PNG | 比例/体积/格式 | 拖拽区下 + 顶部汇总 |
| SEO 标题 | `input` + 计数 `42/60` | ≤ 60 字 | 计数变 `--color-error` |
| SEO 描述 | `textarea` + 计数 `88/160` | ≤ 160 字 | 同上 |
| slug | `input`，ASCII only | 唯一 + `^[a-z0-9-]+$`；与已有冲突时实时提示 | 字段下 |
| 语言版本 | 三 Tab（中文 / EN / DE） | 至少中文完整；其他语言可标「未翻译」 | Tab 上 `●` 标记 |

### 6.5 状态与徽章映射（复用现有令牌，不新增颜色）

| 业务状态（01-product §5.3 状态机） | 徽章类 | 语义 |
|:---|:---|:---|
| `draft` 草稿 | `.badge-draft` | 灰，未完成 |
| `pending_review` 待审 | `.badge-pending` | 琥珀，等人处理 |
| `approved` 已审核 | `.badge-approved` | 绿，可发布 |
| `scheduled` 定时 | `.badge-info` | 蓝，已排期 |
| `published` 已发布 | `.badge-primary` | 绿容器，对外可见 |
| `offline` 已下线 | `.badge-archived` | 灰，下架 |
| `archived` 已归档 | `.badge-neutral` | 灰，只读 |
| `rejected` 驳回 | `.badge-rejected` | 红，需改 |
| `revision` 需修订 | `.badge-revision` | 橙，改稿中 |

> 这些类在 `badges-tabs.css` 中已有（`.badge-info` L51、`.badge-neutral` L53），且暗色变体（`--badge-*-dark`）在 `dark.css` 中齐备（L491–508）。**不要新造 `--badge-news-*`**。
> ⚠️ 例外记录：`.badge-info` / `.badge-neutral` / `.badge-warning` / `.badge-danger` 目前内部是硬编码 `rgba()`（L47–54），属既有技术债，**不在本次范围内重构**；新闻模块只消费它们，不复制其写法。若将来统一令牌化，改为 `--color-info-container` / `--color-neutral-muted` / `--color-warning-container` / `--color-error-container`。

### 6.6 校验与错误提示

三层，缺一不可：

1. **字段级**（即时）：`aria-invalid="true"` + `.input-error` 类 + `aria-describedby` 指向错误文本 + 错误文本 `--fs-caption` `--color-error`。
2. **汇总级**（提交时）：编辑器顶部插入 `role="alert"` 的错误条，列出全部问题并可点击跳转；同时 `scrollIntoView` + `focus()` 第一个出错字段。
3. **发布后**（服务端）：Toast（`--z-toast` 1200）「发布成功 · 已生成公开链接」+ 按钮组变「查看」/「继续编辑」；失败时 Toast 为 `--color-error` 且**保留编辑内容**，文案说明原因（网络 / 权限 / 校验）。

自动保存：`SaveStatusIndicator`（现有组件：`unsaved / saving / saved / error`），间隔 30s + 失焦时；`Ctrl+S` 立即保存。⚠️ 该组件内部文案是硬编码中文（`未保存/保存中…/已保存/保存失败`），后台可接受，但**若要在三语后台使用必须先接 `t()`**。

离开保护：路由切换 / `beforeunload` 时，若 `status === 'unsaved'` 弹确认（`AlertDialog`：「有未保存的修改，确定离开？」）。

### 6.7 后台令牌说明

后台**不用** `--fs-*`（在 `#hp-main` 外为 UNDEFINED，GATE-08 会报错）。使用：

- 字号：`--text-h3`（页标题）/ `--text-body` 15px（表格、正文）/ `--text-body-sm` 14px（标签）/ `--text-caption` 12px（辅助）
- 面：`--bg-surface-container`（页）/ `--surface-card`（卡）/ `--bg-tertiary`（输入底）
- 线：`--border-color` / `--border-subtle`
- 圆角：`--radius-md` 8px（卡、输入）/ `--radius-sm` 6px（按钮）
- 阴影：`--shadow-apple-soft`（唯一允许的卡阴影，后台允许，公开页不允许）

---

## 7. 设计令牌映射

### 7.1 复用清单（已存在，直接用）

**颜色**

| 令牌 | 亮色 | 暗色 | 用途 |
|:---|:---|:---|:---|
| `--bg-canvas` | #f8fafc | #020617 | 页面底 |
| `--surface-page` | #f8fafc | #020617 | 同上（显式语义） |
| `--surface-band` | #e8edf3 | #0f172a | 带 / hover 底 |
| `--surface-card` | #ffffff | #1e293b | 卡 / 阅读面 |
| `--hairline` | #cbd5e1 | #334155 | 1px 界格（**代替投影**） |
| `--border-color` | #e2e8f0 | #64748b | 后台表格线 |
| `--border-subtle` | rgba(0,0,0,.04) | rgba(255,255,255,.06) | 弱分隔 |
| `--text-primary` | #0f172a | #f1f5f9 | 标题 / 强调正文 |
| `--text-secondary` | #334155 | #94a3b8 | 正文（10.3:1 / 7.87:1） |
| `--text-tertiary` | #5A6577 | #7C8798 | 元信息（5.63:1 / 5.55:1） |
| `--text-muted` | #334155 | #94a3b8 | 占位符、禁用说明 |
| `--text-disabled` | #475569 | #64748B | 禁用文字 |
| `--color-primary-text` | #26604C（6.74:1） | #79AB96（≈7:1） | 分类 / 链接 / 强调 |
| `--color-primary-surface` | #26604C | #1D4B3A | 主 CTA 实底 |
| `--color-on-primary-surface` | #ffffff | #ffffff | CTA 文字 |
| `--color-primary-container` | #E0F2EA | rgba(81,143,119,.15) | 输入聚焦外环、chip 底、mark 底 |
| `--color-primary-border` | #26604C | #518F77 | 引用左规线 |
| `--color-error` | #b91c1c | #f87171 | 错误态 |
| `--color-warning-container` | rgba(245,158,11,.12) | rgba(251,191,36,.12) | `<mark>` 底 |
| `--badge-*`（6 类） | 见 base.css | 见 dark.css L491–508 | 稿件状态 |
| `--focus-ring` | #26604C | #518F77 | 焦点环 |
| `--skeleton-start/mid/end` | 灰阶 | 灰阶 | 骨架 |

**字号 / 行高 / 行宽（公开页）**：`--fs-caption` / `--fs-body` / `--fs-lead` / `--fs-h3` / `--fs-h2` / `--fs-h1` / `--fs-display`；`--lh-caption/body/lead/h3/h2/h1`；`--ls-*`（中文恒 0）；`--measure-body` / `--measure-lead` / `--measure-tight`。
**字号（后台）**：`--text-h3/h4`、`--text-body`、`--text-body-sm`、`--text-caption`、`--text-overline`。

**字族**：`--font-sans`（无衬线 + CJK 面，见 font-stacks.css）、`--font-serif`（标题）、`--font-mono`（代码 / 日期 / 计数）。

**间距**：`--space-1..24`、`--space-apple-xs(8) / sm(12) / md(17) / lg(24) / xl(32) / section(80)`。

**圆角**：`--radius-xs(4) / sm(6) / md(8) / lg(12) / xl(16) / 2xl(20) / full`、`--radius-Apple-sm(8) / md(11) / lg(18)`、`--radius-pill`。

**动效**：`--duration-instant(120) / quick(200) / base(280) / mid(400) / reveal(600) / hero(720)`、`--ease-rise` / `--ease-settle` / `--ease-spring` / `--ease-standard`。

**层**：`--z-header(100)`、`--z-dropdown(500)`、`--z-modal-backdrop(1000)`、`--z-modal-content(1001)`、`--z-toast(1200)`。
**布局**：`--header-height(56)`、`--sidebar-width(176)`、`--safe-area-inset-top/bottom`。

**类**：`.hp-nav` / `.hp-nav-scrolled` / `.hp-nav-link` / `.hp-nav-link-active` / `.hp-skip-link` / `.hp-section` / `.hp-section-alt` / `.hp-eyebrow` / `.hp-h2` / `.hp-lead` / `.hp-card` / `.hp-empty-state` / `.hp-cta-primary` / `.hp-cta-outline` / `.hp-reveal` + `.hp-reveal-delay-1..6`；`.skeleton` / `.animate-skeleton`；`.badge*` / `.tag*` / `.tabs-list` / `.tabs-trigger`；`.card` / `.input` / `.input-error` / `.row-hover` / `.scrollbar-hide` / `.focus-visible-ring`。

### 7.2 新增**颜色**令牌：0 个（这是本次最重要的令牌决策）

逐条论证为什么不需要新颜色：

| 需要表达的语义 | 复用的令牌 | 亮色 | 暗色 | 为何足够 |
|:---|:---|:---|:---|:---|
| 阅读面（比页面亮一档） | `--surface-card` | #ffffff | #1e293b | 四层亮度阶梯已保证「卡比带亮」，无需 `--surface-paper`（已被撤回） |
| 分隔 / 界格 | `--hairline` | #cbd5e1 | #334155 | 设计方向「墨色代替投影」，卡不浮起 |
| 正文墨 | `--text-secondary` | #334155 | #94a3b8 | 两档均过 AA |
| 元信息墨 | `--text-tertiary` | #5A6577 | #7C8798 | 已与 secondary 解绑，三级墨真实存在 |
| 强调 / 链接 | `--color-primary-text` | #26604C | #79AB96 | 亮 6.74:1、暗 ≈7:1，小字可读 |
| CTA 实底 | `--color-primary-surface` | #26604C | #1D4B3A | GATE-11 已校验含 hover |
| 分类 chip 底 | `--color-primary-container` | #E0F2EA | rgba(81,143,119,.15) | 两主题均自动翻转 |
| 引用左规线 | `--color-primary-border` | #26604C | #518F77 | 3px 非文本元素，UI 对比达标 |
| 代码块底 | `--bg-tertiary` | #f1f5f9 | #1e293b | 暗色下正好比卡浅一档 |
| `<mark>` 底 | `--color-warning-container` | 琥珀 12% | 琥珀 12% | 字用 `--text-primary`，两主题均高对比 |
| 错误 | `--color-error` | #b91c1c | #f87171 | 已有 |
| 稿件状态 | `--badge-*` + `-dark` | 6 套 | 6 套 | 齐备 |

**因此：新闻模块不新增任何 `--color-*` / `--bg-*` / `--text-*` 颜色令牌。** 这样 GATE-06（徽章对比度）、GATE-11（主色表面）、GATE-19/20/21（令牌桥接）全部零改动风险。

### 7.3 新增**非颜色**令牌（9 个，**作用域内声明，不写进全局令牌文件**）

> 纪律（依据 `theme-audit/theme-gate.mjs` 的实际判据，不是猜测）：
> - **GATE-08** 是**编译产物级静态断言**：收集所有无 fallback 的 `var(--x)`，要求该名字在**任一已加载样式表中被声明过**（不要求声明在 `:root`）。因此把 9 个令牌声明在 `news.css` 的 `.news-page {}` 作用域里，**同样通过**。
> - **GATE-09** 扫自引用 `--x: var(--x)`：下面 9 个都没有自引用（`--news-measure: var(--measure-body)` 是别名，不是自引用）。
> - 结论：**不修改 `styles/tokens/base.css` 与 `styles/tokens/dark.css`**。理由：这 9 个是纯度量（亮/暗同值），进全局文件只会让「全站令牌表」多出 9 条与主题无关的条目，并扩大改动面；放在 `news.css` 顶部一处声明，作用域与消费方天然一致。

```css
/* styles/components/news.css 顶部，唯一声明处 */
#hp-main.hp-news,
.news-page {
  --news-measure: var(--measure-body);                      /* 34em，正文行宽 */
  --news-toc-width: 200px;                                  /* 目录栏宽 */
  --news-rail-width: 320px;                                 /* 后台发布侧栏宽（在 news-admin.css 里另声明） */
  --news-toc-offset: calc(64px + var(--safe-area-inset-top, 0px) + 24px); /* sticky 偏移 */
  --news-cover-ratio: 16 / 9;                               /* 封面比例，三处统一 */
  --news-quote-rule-w: 3px;                                 /* 引用左规线宽 */
  --news-progress-h: 2px;                                   /* 阅读进度条高 */
  --news-card-excerpt-lines: 3;                             /* 卡片摘要行数，≤767px 改 2 */
  --news-avatar-size: 40px;                                 /* 作者头像直径 */
}
```

| 令牌 | 值 | 用途 | 作用域 |
|:---|:---|:---|:---|
| `--news-measure` | `var(--measure-body)` | 正文行宽 34em | `.news-page` |
| `--news-toc-width` | `200px` | 目录栏宽 | `.news-page` |
| `--news-rail-width` | `320px` | 发布侧栏宽 | `.news-admin-editor` |
| `--news-toc-offset` | `calc(64px + safe-top + 24px)` | 目录 sticky 偏移（锚 `.hp-nav` 64px） | `.news-page` |
| `--news-cover-ratio` | `16 / 9` | 封面比例 | 两处 |
| `--news-quote-rule-w` | `3px` | 引用左规线宽 | `.news-page` |
| `--news-progress-h` | `2px` | 阅读进度条高 | `.news-page` |
| `--news-card-excerpt-lines` | `3`（≤767 改 2） | 卡片摘要行数 | `.news-page` |
| `--news-avatar-size` | `40px` | 作者头像 | 两处 |

> ⚠️ **作用域外不可见**：Radix `Dialog` / `DropdownMenu` 通过 Portal 挂到 `document.body`，**不继承** `.news-page` 的局部变量。凡在弹层内用到 `--news-*` 的地方，必须在该弹层根元素上重新声明（或改用全局令牌）。这是局部令牌唯一的坑，实现时务必检查。
>
> 若评审认为 9 个偏多，最小可用集是前 4 个（`--news-measure` / `--news-toc-width` / `--news-toc-offset` / `--news-cover-ratio`）；其余 5 个是「魔法数字」的命名化，建议保留以杜绝硬编码。

### 7.4 禁止清单（写了就是回归）

| 禁止 | 原因 | 正确做法 |
|:---|:---|:---|
| `#fff` / `#000` / `rgb(...)` / `rgba(...)` 字面量 | 暗色必翻车；GATE 体系以令牌为唯一口径 | 用 §7.1 令牌 |
| `color-mix()` 里混入字面量色 | 同上 | `color-mix(in srgb, var(--color-primary) 7%, transparent)`（首页已有先例） |
| 新造 `--color-brand-750` 类笔误档位 | GATE-21 直接失败 | 只用 50–950 标准档 |
| 在 `src/**/*.tsx` 写 `text-news-*` 之类未登记的工具类 | GATE-20：Tailwind v4 只对 `@theme` 已登记令牌生成类，未登记则**静默不生成**（字号回落继承值） | 要么写 CSS 类 `.news-*`，要么在 `index.css` 的 `@theme` 登记 `--text-news-*` |
| 给 `.hp-card` 加 `box-shadow` | 设计方向明令「墨色代替投影」 | 用 `--hairline` |
| 在新闻 CSS 里重复写 `prefers-reduced-motion` 的 duration | environment.css 是唯一权威，两处写 duration 会因加载顺序产生隐性 bug | 组件层只做属性复位（`transform:none` 等） |
| 复用 `Common.tsx` 的 `Pagination` | 32×32 触控不达标、文案硬编码中文 | 新建 `.news-pagination`（§4.7） |

### 7.5 深色模式对照表（逐界面）

**列表页**

| 区域 | 亮色 | 暗色 | 校验点 |
|:---|:---|:---|:---|
| 页面底 | `--bg-canvas` #f8fafc | #020617 | — |
| 页头区 | 透明（承 page） | 同 | — |
| 分类 tab 底线 | `--hairline` #cbd5e1 | #334155 | 1px，非文本 |
| 搜索框底 | `--surface-card` #fff | #1e293b | 与 page ΔL 足够 |
| 搜索框边框 | `--hairline` | #334155 | — |
| 占位符 | `--text-muted` #334155 | #94a3b8 | `opacity:1` |
| 置顶卡底 | `--surface-card` #fff | #1e293b | 与 page 对比 1.05:1 → 靠边框辨形 |
| 置顶卡边框 | `--hairline` | #334155 | — |
| 置顶卡 hover 底 | `--surface-band` #e8edf3 | #0f172a | 暗色下比卡**更暗**，方向正确（压下去而非浮起来） |
| 卡片底 | `--surface-card` | #1e293b | — |
| 卡片标题 | `--text-primary` | #f1f5f9 | — |
| 卡片摘要 | `--text-secondary` | #94a3b8 | 7.87:1 |
| 卡片元信息 | `--text-tertiary` | #7C8798 | 5.55:1 |
| 骨架 | `--skeleton-start/mid` | `--skeleton-dark-*` | 由 `.skeleton` 规则自动切换 |
| 空态虚线框 | `--hairline` dashed | #334155 | — |

**详情页**

| 区域 | 亮色 | 暗色 | 校验点 |
|:---|:---|:---|:---|
| 文章头背景 | 透明（承 page） | 同 | 不放大色块 |
| 封面边框 | `--hairline` | #334155 | 无边框时白底图会「飘」 |
| 正文底 | 承 page | 同 | **不给正文单独铺卡**（避免暗色下两块面打架） |
| 正文墨 | `--text-secondary` | #94a3b8 | 10.3 / 7.87 |
| 正文小节标题 | `--text-primary` | #f1f5f9 | — |
| 链接 | `--color-primary-text` | #79AB96 | 亮 6.74 / 暗 ≈7 |
| 引用左规线 | `--color-primary-border` | #518F77 | 3px UI 元素 |
| 引用文字 | `--text-primary` | #f1f5f9 | 比正文重一档 |
| 代码块底 | `--bg-tertiary` #f1f5f9 | #1e293b | 暗色下与正文面同色 → 加 1px `--hairline` 描边 |
| 表头底 | `--surface-band` | #0f172a | 暗色下比正文面暗一档 |
| 表线 | `--hairline` | #334155 | — |
| 目录非当前 | `--text-tertiary` | #7C8798 | — |
| 目录当前 | `--color-primary-text` | #79AB96 | + 2px 规线 |
| 进度条 | `--color-primary` | #518F77 | reduced-motion 下 `display:none` |

**后台**

| 区域 | 亮色 | 暗色 |
|:---|:---|:---|
| 页面底 | `--bg-surface-container` | `--bg-surface-container` |
| 表格行 hover | `--hover-bg` rgba(0,0,0,.04) | rgba(255,255,255,.04) |
| 表格线 | `--border-color` #e2e8f0 | #64748b |
| 输入底 | `--bg-tertiary` | `--bg-tertiary` |
| 输入聚焦 | 边框 `--color-primary` + 3px `--color-primary-container` | 同 |
| 错误输入 | 边框 `--color-error` + 3px `rgba(255,59,48,.1)` | 由 `.input-error` 的 `.dark` 规则接管 |
| 编辑器正文底 | `--surface-card` | `--surface-card` |
| 预览面 | `--bg-canvas` | `--bg-canvas` |
| 侧栏底 | `--surface-card` + 左边框 `--border-color` | 同 |
| 状态徽章 | `.badge-*` | `.badge-*-dark`（自动） |

---

## 8. 动效与反馈（克制）

### 8.1 动效预算

| 场景 | 属性 | 时长 | 曲线 | 说明 |
|:---|:---|:---|:---|:---|
| 列表卡进场 | `opacity 0→1` + `translateY(16px)→0` | 600ms | `--ease-rise` | 复用 `.hp-reveal` + `.hp-reveal-delay-1..6`（60ms 递进，最多 6 档） |
| 列表卡 hover | `border-color` / `background-color` | 240ms | `--ease-rise` | **不位移**（`.hp-card` 的既有约定） |
| 列表卡 active | `transform: scale(0.995)` | 120ms | `--ease-spring` | 唯一允许的位移动效 |
| 按钮 hover | `background-color` | 200ms | `--ease-rise` | — |
| 按钮 active | `scale(0.97)` | 120ms | `--ease-spring` | 与 `.hp-cta-primary` 一致 |
| 详情页头 / 封面进场 | `opacity` + `translateY(12px)` | 600ms | `--ease-rise` | **仅头部与封面**；正文不参与 |
| 正文段落 | **不动** | — | — | 内容必须即时可读；避免 CLS 与「读一半才浮现」 |
| 目录当前项切换 | `color` / `border-color` | 200ms | `--ease-standard` | 由 IntersectionObserver 触发 |
| 阅读进度条 | `transform: scaleX()` | 跟随滚动（无 transition） | — | `will-change: transform`；reduced-motion 下隐藏 |
| 骨架 shimmer | `background-position` | 1800ms 循环 | `ease-in-out` | 全局 `.skeleton` 已定义 |
| 分页切换 | 列表 `opacity 0.6→1` | 200ms | `--ease-settle` | 只做「换了一批」的轻微提示 |
| 抽屉 / 弹层 | `translateX` + `opacity` | 280ms（`--duration-base`） | `--ease-drawer` | 后台发布侧栏、二维码弹层 |
| 发布成功 | Toast 进 `translateY(8px)→0` + `opacity` | 200ms | `--ease-rise`；4s 后自动退 | **无彩带、无弹跳、无音效** |
| 保存状态 | 图标切换（无动画） | 0 | — | `SaveStatusIndicator` 原生行为 |

### 8.2 明确不要的动效

- 视差滚动、缩放跟随滚动、文字逐字浮现（长文阅读中这些是干扰）。
- 卡片 `translateY(-4px)` 抬起 + 阴影加深（已废弃的 SaaS 语汇）。
- 骨架屏 `scale` 呼吸。
- 发布按钮的 loading 转圈超过 400ms 未完成时应显示文字「发布中…」而非只有 spinner。

### 8.3 `prefers-reduced-motion`

三层保障，逐条对应现有实现：

1. **全局**：`environment.css` 已把 `animation-duration` / `transition-duration` 压到 `0.01ms`（不是 `0s`，否则 `transitionend` 不触发）。新闻模块**不重复声明** duration。
2. **组件级复位**（只写属性，不写时长）：
   ```css
   @media (prefers-reduced-motion: reduce) {
     #hp-main.hp-news .news-card:active { transform: none; }
     #hp-main.hp-news .hp-reveal { opacity: 1; transform: none; }
   }
   ```
3. **功能性元素隐藏**：阅读进度条在 `reduce` 下 `display: none`（`#hp-scroll-progress` 已有此先例）；`.skeleton` 的 shimmer 已由 `micro-interactions.css` 关闭。

其他环境适配（已全局提供，新闻模块不得破坏）：`prefers-reduced-transparency`（毛玻璃转实底）、`prefers-contrast: high`、`forced-colors: active`、`@media print`（打印时隐藏 nav / 分享 / 目录）。

> ⚠️ `forced-colors` 下 `background-image` 会被丢弃：因此**不能**只用背景色/渐变区分「置顶」与普通卡，必须有文字「置顶」或边框差异兜底。

---

## 9. 无障碍

### 9.1 对比度

| 文本用途 | 令牌 | 亮色比 | 暗色比 | 结论 |
|:---|:---|:---:|:---:|:---|
| 标题 / 强调正文 | `--text-primary` | ≈17:1 | ≈14:1 | AAA |
| 正文 | `--text-secondary` | 10.3:1 | 7.87:1 | AAA / AA |
| 元信息（12.8px） | `--text-tertiary` | 5.63:1 | 5.55:1 | AA（小字需 ≥4.5） |
| 链接 / 分类 | `--color-primary-text` | 6.74:1 | ≈7:1 | AA |
| CTA 文字 | `--color-on-primary-surface` on `--color-primary-surface` | 8.5:1 | 8.5:1 | AAA |
| 禁用文字 | `--text-disabled` | ≥4.5:1（仅非关键信息） | ≥4.5:1 | 允许 |
| 1px 界格（UI） | `--hairline` | 1.5:1（装饰） | 1.6:1（装饰） | 仅装饰，不承载信息 |
| 输入聚焦环 | `--color-primary` 3px | ≥3:1 | ≥3:1 | 1.4.11 达标 |
| 错误文字 | `--color-error` | 5.94:1 | ≥4.5:1 | AA |

> 数值取自 `base.css` / `dark.css` 注释中的实测值；实现后须跑一次 `npm run theme:gate` 复核（GATE-05 / GATE-11）。

### 9.2 焦点可见

- 全局：`:focus-visible` 有 3px `--color-primary` 环（`focus-scroll.css`）+ 2px outline（`typography.css`）。新闻模块**不覆盖**，只在需要时加 `outline-offset`。
- 卡片是 `<a>`：焦点环会沿圆角矩形，需 `border-radius: inherit` 才能贴合（`.focus-visible-ring` 已有该处理）。
- 跳转链接：复用 `.hp-skip-link`（`focus` 时 `left:16px; top:16px`，底 `--color-primary-surface`，字 `--bg-surface-container`）。新闻页的 skip 目标应指向 `#news-main`（列表）或 `#news-article`（详情正文）。
- 焦点顺序：nav → 面包屑 → 分类 → 搜索 → 列表 → 分页 → 页脚。DOM 顺序即视觉顺序，不用 `tabindex` 重排。
- 路由切换后把焦点移到 `h1`（`tabIndex={-1}` + `focus({preventScroll:true})`），读屏用户才不会「留在旧页面」。
- 抽屉/弹层：打开时焦点移入，`Escape` 关闭，关闭后焦点回到触发器（`HomeChrome` 的语言菜单已是此实现，可参照）。

### 9.3 语义结构

```
列表页
  <main id="hp-main" class="hp-news hp-subpage">
    <h1>新闻与动态</h1>
    <nav aria-label="新闻分类"> … </nav>
    <form role="search"> <input type="search" aria-label="搜索新闻"> </form>
    <section aria-labelledby="news-pinned-title"> <h2 id="news-pinned-title">置顶</h2> … </section>
    <section aria-labelledby="news-latest-title">
      <h2 id="news-latest-title">最新动态</h2>
      <ul> <li> <article> <h3>标题</h3> … </article> </li> </ul>
    </section>
    <nav aria-label="新闻分页"> … </nav>
  </main>

详情页
  <main id="hp-main" class="hp-news hp-subpage">
    <article>
      <header> <p class="news-eyebrow">…</p> <h1>…</h1> <p class="news-lead">…</p> <div class="news-byline">…</div> </header>
      <figure> <img> <figcaption>…</figcaption> </figure>
      <nav aria-label="本文目录"> <ol> … </ol> </nav>
      <div class="news-article">
        <h2>一、研究背景</h2> <p>…</p>
        <blockquote>…<cite>…</cite></blockquote>
        <table><caption>…</caption>…</table>
      </div>
    </article>
    <section aria-labelledby="news-related-title"> <h2 id="news-related-title">相关阅读</h2> … </section>
    <nav aria-label="上一篇与下一篇"> … </nav>
  </main>
```

规则：
- 每页**只有一个 `h1`**；列表页的置顶卡标题是 `h2`（区块标题），卡片标题是 `h3`，**不跳级**。
- 正文小节从 `h2` 开始（文章标题是 `h1`），`h3` 只在 `h2` 之下。
- 目录用 `<nav>` + `<ol>`；当前项 `aria-current="location"`。
- 状态徽章必须有**文字**，不能只有颜色（色盲可达性）。
- 图片：封面 `alt` 描述画面内容（≤ 60 字）；纯装饰 `alt=""`；`<figure>` 内的图注用 `<figcaption>`，不要用 `<p class="caption">`。
- 表格：`<caption>` 必填；`<th scope="col">`；数字列右对齐。
- 阅读时长 / 日期用 `<time datetime="2026-12-18">`。

### 9.4 键盘

| 操作 | 键 | 说明 |
|:---|:---|:---|
| 遍历页面 | `Tab` / `Shift+Tab` | 所有交互元素原生可聚焦 |
| 跳过导航 | 首次 `Tab` → skip link | `.hp-skip-link` |
| 分类切换 | `Enter` / `Space` | 链接原生 |
| 搜索提交 | `Enter` | `<form>` 原生 |
| 清空搜索 | `Escape` | 焦点留在输入框 |
| 二维码弹层 | `Escape` 关闭 | 焦点回触发器 |
| 代码块横向滚动 | `←/→` 或 `Shift+滚轮` | `pre` 需 `tabindex="0"` |
| 表格横向滚动 | `←/→` | `.news-table-wrap` 需 `tabindex="0"` + `role="region"` |
| 后台工具栏 | `←/→` 在 `role="toolbar"` 内移动 | roving tabindex |
| 后台保存 | `Ctrl/Cmd+S` | — |
| 后台快捷键说明 | `Shift+?` | 复用 `ShortcutHelp` |

### 9.5 读屏文案

| 场景 | 实现 |
|:---|:---|
| 列表结果数 | `aria-live="polite"` 区：「共 42 条，当前第 1 页，9 页」 |
| 搜索防抖后 | 同上区播报「找到 7 条结果」/「没有找到匹配结果」 |
| 加载 | 列表容器 `aria-busy="true"`；骨架 `aria-hidden="true"` |
| 复制链接成功 | `aria-live="polite"`：「链接已复制」 |
| 图标按钮 | 全部 `aria-label`（如「分享」「复制链接」「清除搜索」「上一页」） |
| 阅读时长 | 「阅读约 8 分钟」完整句子，不写「8 min」 |
| 状态徽章 | 文字即标签；额外给 `aria-label="状态：已发布"` 避免读成裸词 |
| 封面缺失 | 不播报「图片加载失败」；装饰图 `alt=""` |

### 9.6 触控与移动

- 所有可点元素 ≥ 44×44px（`.hp-nav-link` 已是 44px 高，新闻模块沿用）。
- 输入框字号 ≥ 16px（否则 iOS 聚焦缩放，见 mobile.css）。
- 底部留 `padding-bottom: var(--safe-area-inset-bottom)`。
- 横向滚动容器 `-webkit-overflow-scrolling: touch`（mobile.css 已全局提供）。

---

## 10. 组件级视觉规格表（交付前端）

> 单位：px（除非标 rem/em）。所有 `var()` 见 §7。**暗色列只列差异**，未列即与亮色同令牌自动翻转。

### 10.1 公开页 · 列表

| 组件 | 类名 | 属性 | 亮色 | 暗色 |
|:---|:---|:---|:---|:---|
| 页容器 | `.news-page` | 容器 | `max-w-6xl` 1152 / 边距 32 | — |
| | | 上内距 | `calc(64px + safe-top + 48px)` | — |
| 面包屑 | `.news-crumbs` | 字号 / 色 | 12.8 `--fs-caption` / `--text-tertiary` | 同 |
| | | 下距 | 16 | — |
| 页标题 | `.news-h1` | 字号 / 行高 | `--fs-h1` 30→40 / `--lh-h1` 1.2 | — |
| | | 字族 / 字重 | 衬线 / 400（禁合成粗） | — |
| | | 字距 | 0（中文） | — |
| | | 下距 | 16 | — |
| 副标题 | `.news-lead` | 字号 / 行高 | `--fs-lead` 17→19 / 1.75 | — |
| | | 色 / 行宽 | `--text-secondary` / `--measure-lead` 30em | — |
| | | 下距 | 40 | — |
| 分类 nav | `.news-tabs` | 高 | 44 | — |
| | | 底线 | 1px `--hairline` | #334155 |
| | | 项内距 | 16 | — |
| 分类项 | `.news-tab` | 字号 / 字重 | `--fs-body` 16 / 500 | — |
| | | 色 | `--text-secondary` | #94a3b8 |
| | | 当前色 | `--text-primary` + 2px `--color-primary` 下划线 | — |
| 搜索 | `.news-search` | 高 / 宽 | 44 / 320（移动 100%） | — |
| | | 底 / 边 | `--surface-card` / 1px `--hairline` | #1e293b / #334155 |
| | | 圆角 | `--radius-Apple-sm` 8 | — |
| | | 字号 | 16（防 iOS 缩放） | — |
| 置顶卡 | `.news-pinned` | 栅格 | `7fr 5fr` / gap 32 | — |
| | | 外框 | 1px `--hairline` / `--radius-Apple-lg` 18 | #334155 |
| | | 内距 | 32 | — |
| | | 底 | `--surface-card` | #1e293b |
| | | 阴影 | 无 | 无 |
| | | hover | 边框 `--color-primary` / 底 `--surface-band` | #518F77 / #0f172a |
| 卡片 | `.news-card` | 栅格 | 2 列 / gap 32（平板 24） | — |
| | | 外框 | 1px `--hairline` / `--radius-Apple-md` 11 | — |
| | | 底 | `--surface-card` | #1e293b |
| | | 封面 | `aspect-ratio: 16/9` / `object-fit: cover` | — |
| | | 卡内距 | 24 | — |
| | | 标题 | `--fs-h3` 20→24 / 衬线 400 / 2 行 | — |
| | | 摘要 | 16 / 1.7 / 3 行（移动 2 行） / `--text-secondary` | #94a3b8 |
| | | 元信息 | 12.8 / `--text-tertiary` / `tabular-nums` | #7C8798 |
| | | 元信息上距 | 16 | — |
| | | hover | 边框 `--color-primary` + 底 `--surface-band` | — |
| 元信息分隔 | `.news-meta__dot` | 尺寸 / 色 | 3×3 圆 / `--text-tertiary` @ 60% | — |
| 分页 | `.news-pagination` | 按钮 | 44×44 / `--radius-sm` 6 | — |
| | | 当前页 | 底 `--color-primary-surface` / 字 `--color-on-primary-surface` | — |
| | | 普通 | 边框 `--hairline` / 字 `--text-secondary` | — |
| | | 计数 | 12.8 `--text-tertiary` | — |
| 空态 | `.news-empty` | 框 | 1px dashed `--hairline` / `--radius-Apple-sm` 8 | #334155 |
| | | 最小高 / 内距 | 240 / 32 20 | — |
| | | 图标 | 32 / `--text-tertiary` | #7C8798 |
| 骨架 | `.news-skeleton` | 封面 | `16/9` / `--radius-Apple-md` | — |
| | | 行高 | 标题 24×2、摘要 16×2、元信息 13×1 | — |
| | | 行宽 | 100% / 70% / 60% / 40% | — |

### 10.2 公开页 · 详情

| 组件 | 类名 | 属性 | 亮色 | 暗色 |
|:---|:---|:---|:---|:---|
| 文章栅格 | `.news-article-grid` | ≥1280 | `200px 544px 200px` / gap 48 | — |
| | | 1024–1279 | `176px 544px` / gap 48 | — |
| | | <1024 | 单列 / `max-width: var(--measure-body)` 居中 | — |
| 眉标 | `.news-eyebrow` | 字号 / 字距 | `--fs-caption` 12.8 / 0.02em / 衬线 | — |
| | | 色 | `--text-tertiary` | #7C8798 |
| 文章标题 | `.news-title` | 字号 / 行高 | `--fs-h1` / `--lh-h1` | — |
| | | 上距 | 12 | — |
| | | `text-wrap` | balance | — |
| 副标题 | `.news-subtitle` | 字号 / 行高 | `--fs-lead` / 1.75 | — |
| | | 色 / 行宽 | `--text-secondary` / 30em | #94a3b8 |
| | | 上距 | 16 | — |
| 作者行 | `.news-byline` | 上距 / 高 | 24 / 44 | — |
| | | 头像 | 40 圆 / 无头像时首字 `--color-primary-container` 底 + `--color-primary-text` 字 | 同 |
| | | 名 | 16 500 `--text-primary` | — |
| | | 分隔点 | 4×4 / `--text-tertiary` | — |
| | | 日期/时长 | 12.8 `--text-tertiary` `tabular-nums` | — |
| 封面 | `.news-cover` | 比例 / 圆角 | 16:9 / 18 | — |
| | | 边框 | 1px `--hairline` | #334155 |
| | | 上距 | 40 | — |
| 图注 | `.news-figcaption` | 字号 / 色 | 12.8 / `--text-tertiary` | #7C8798 |
| | | 上距 / 行宽 | 8 / 100% | — |
| 正文 | `.news-article` | 字号 / 行高 | 16 / 1.7 | — |
| | | 色 | `--text-secondary` | #94a3b8 |
| | | 行宽 | `var(--news-measure)` = 34em | — |
| | | 段距 | 20 | — |
| 正文 h2 | `.news-article h2` | 字号 / 行高 | `--fs-h2` 26→32 / 1.3 | — |
| | | 上距 / 下距 | 48 / 16 | — |
| 正文 h3 | `.news-article h3` | 字号 / 行高 | `--fs-h3` 20→24 / 1.4 | — |
| | | 上距 / 下距 | 32 / 12 | — |
| 引用 | `.news-quote` | 左线 | 3px `--color-primary-border` | #518F77 |
| | | 内距 | 左 24 / 上下 0 | — |
| | | 字号 / 行高 | `--fs-lead` 17→19 / 1.75 | — |
| | | 色 | `--text-primary` | #f1f5f9 |
| | | 上距 | 32 | — |
| 表格 | `.news-table` | 字号 / 行高 | 16 / 1.5 | — |
| | | 表头底 | `--surface-band` | #0f172a |
| | | 单元格内距 | 12 16 | — |
| | | 线 | 1px `--hairline` | #334155 |
| | | 数字 | `tabular-nums` 右对齐 | — |
| 代码块 | `.news-pre` | 字族 / 字号 | mono / 16 / 1.6 | — |
| | | 底 / 圆角 | `--bg-tertiary` / 6 | #1e293b + 1px `--hairline` |
| | | 内距 | 16 | — |
| 目录 | `.news-toc` | 宽 / sticky top | 200 / `var(--news-toc-offset)` 88 | — |
| | | 字号 / 行高 | 16 / 1.5 | — |
| | | 项间距 | 12 | — |
| | | 当前 | `--color-primary-text` 600 + 左 2px `--color-primary` | #79AB96 |
| | | 非当前 | `--text-tertiary` 400 | #7C8798 |
| 相关阅读 | `.news-related` | 条目标题 | 16 衬线 400 / 2 行 | — |
| | | 条目间距 | 16 / 1px `--hairline` 分隔 | — |
| 上下篇 | `.news-prevnext` | 栅格 / gap | 1fr 1fr / 32 | — |
| | | 上距 / 上内距 | 64 / 32 + 1px `--hairline` | — |
| 分享条 | `.news-share` | 按钮 | 44 高 / `hp-cta-outline` | — |
| 进度条 | `.news-progress` | 高 / 色 | 2 / `--color-primary` | #518F77 |
| | | 位置 | `position: fixed; top: calc(64px + safe-top)` | — |

### 10.3 后台

| 组件 | 类名 | 属性 | 值 |
|:---|:---|:---|:---|
| 页头 | `PageHeader` | 标题 | `--text-h3` 600 |
| | | 统计 | `--text-caption` `--text-muted` |
| 工具条 | `.nws-toolbar` | 高 / sticky | 56 / `top: var(--header-height)` |
| | | 底 / 下边框 | `--bg-surface-container` / 1px `--border-color` |
| 表格 | `.nws-table` | 行高 | 56 |
| | | 字号 | `--text-body` 15 |
| | | 行 hover | `--hover-bg` |
| | | 列 | 勾选 48 / 标题 flex / 分类 120 / 状态 96 / 更新 120 / 操作 120 |
| 勾选 | `.nws-check` | 热区 | 44×44 |
| 徽章 | `.badge` | 高 | 22（padding 3 10，字号 11 600） |
| 批量条 | `.nws-bulk` | 高 / 底 | 56 / `--surface-band` |
| 编辑器壳 | `.nws-editor` | 栅格 | `1fr var(--news-rail-width)` / gap 0 / 中缝 1px `--border-color` |
| 工具栏 | `.nws-toolbar-fmt` | 高 | 44 / sticky `top: var(--header-height)` |
| | | 按钮 | 36×36 / `--radius-sm` |
| 源码区 | `.nws-source` | 字族 / 字号 | mono / 15 / 1.7 |
| | | 底 / 内距 | `--surface-card` / 24 |
| | | 最小高 | `calc(100vh - 260px)` |
| 预览区 | `.nws-preview` | 底 | `--bg-canvas` |
| | | 内距 | 32 |
| | | 正文 | 复用 `.news-article`（但**不**加 `#hp-main` 作用域，改用 `.nws-preview .news-article` 的独立规则，字号走 `--text-body` 15） |
| 侧栏 | `.nws-rail` | 宽 / 内距 | 320 / 24 |
| | | 底 / 左边框 | `--surface-card` / 1px `--border-color` |
| | | 字段间距 | 24 |
| 字段标签 | `.nws-label` | 字号 / 字重 | 14 / 500 / `--text-secondary` |
| | | 下距 | 8 |
| 输入 | `.input` | 高 | 40（textarea 最小 88） |
| 计数 | `.nws-count` | 字号 / 色 | 12 / `--text-muted`；超限 `--color-error` |
| 错误文本 | `.nws-err` | 字号 / 色 | 12 / `--color-error`；上距 6 |
| 保存状态 | `SaveStatusIndicator` | 字号 | 13 |
| 主按钮 | `Button`（primary） | 高 / 圆角 | 40 / `--radius-sm` 6 |

---

## 11. 集成与实现注意事项（踩坑清单）

### 11.1 必须挂载在 `#hp-main` 内

`--fs-*` / `--measure-*` 只在 `:is(#hp-main, .lp-root, .sf-root)` 内定义（type-scale.css）。新闻页必须走 `SectionLayout`（它渲染 `<main id="hp-main">` 并引入 `type-scale.css`、`cjk-title.css`、`subpage-typography.css`）：

```tsx
<SectionLayout className="hp-subpage hp-news">…</SectionLayout>
```

**不要**自建外壳 —— 否则 9 档字号与 34em 行宽全部 UNDEFINED（这是 type-scale.css 文件头记录的原始事故）。

### 11.2 移动端 `!important` 反击

```css
@media (max-width: 767px) {
  #hp-main.hp-news :is(h1, .news-title) { font-size: var(--fs-h1) !important; }
  #hp-main.hp-news .news-article :is(h2) { font-size: var(--fs-h2) !important; }
}
```

否则 390 视口下 h1 被压到 20px、h2 压到 18px（`mobile.css` 的全局 `!important`）。同时注意 `main .card h2 → 15px !important` 只作用于 `.card` 类；新闻卡用 `.news-card`，天然免疫，**不要**给新闻卡加 `.card` 类。

### 11.3 i18n

- 新增 key：`pages.news.*`，三语各一份 `frontend/src/i18n/{zh-CN,en-US,de-DE}/pages/news.ts`，并在各自 `index.ts` 的 `deepMerge({ pages: … })` 中注册（对齐 02-frontend §7.4 的 key 清单，v1 先落 62 条）。
- key 结构：`pages.news.meta.*`、`pages.news.list.*`（含 `empty*` / `error*` / `prev` / `next` / `pageOf` / `readingTime`）、`pages.news.detail.*`（含 `tocTitle` / `share*` / `backToList` / `notFound*`）、`pages.news.admin.*`、`pages.news.errors.*`。
- `i18n:guard` 只守 `nav`；`pages.*` 缺 key 在 en/de 会直接显示 key 名（属 P0 缺陷），故三语必须齐备。
- 分类名走 key（`pages.news.list.filterCategory` + 分类表本地化字段），**不要**用后端返回的中文 category 字符串直接渲染（与 `useFeaturedStories` 的「后端只回结构化 code」纪律一致）。
- 日期用 `Intl.DateTimeFormat(i18n.language)`，不引 `date-fns`（避免三语 locale 包体）。
- 德语长词：`overflow-wrap: break-word` + `hyphens: auto`（§4.6）。

### 11.4 路由与语言前缀

- 路由：`/news`、`/news/:slug`、`/news/category/:slug`、`/news/t/:tag`；后台 `/content/news`、`/content/news/:id/edit`（对齐 02-frontend §4.6）。
- **`/news` 必须加入 `frontend/src/i18n/localePath.ts` 的 `LOCALE_CAPABLE`**，否则 `/en/news`、`/de/news` 会丢语言前缀（详情页因有「白名单项 + `/`」前缀匹配规则自动覆盖）。
- `HomeSEO` 的 `SECTION_SEO` 只服务静态营销页；新闻需要**独立的 `NewsSEO`**：
  - 列表：`og:type=website`，JSON-LD `CollectionPage`；
  - 详情：`og:type=article`、`article:published_time`、`article:modified_time`、`article:section`，JSON-LD `NewsArticle`（`headline` / `datePublished` / `dateModified` / `author` / `image` / `inLanguage` / `publisher`）。
  - 复用现有 `components/seo/head.ts` 的 `setMeta / setMetaProperty / setCanonical / setJsonLd / setHreflang`。
  - canonical 一律 `https://rmfood.cn`（**禁止 https / www**，与 HomeSEO 的协议纪律一致）。
- 预渲染风险：`scripts/home-snapshot.mjs` 与 nginx 只直出静态营销页。数据库驱动的新闻详情**无法在构建期预渲染**；若要 SEO 达标，需服务端渲染或构建期快照。首版可先接受客户端注入 meta（现有 `setMeta` 方案），但必须在 sitemap 中输出全部文章 URL，并在 `<noscript>` 中给出可读的标题与日期。

### 11.5 主题门禁

- 9 个非颜色令牌**在 `styles/components/news.css` 的 `.news-page` 作用域内声明一次**即可通过 GATE-08（该断言只要求「该名字在编译产物中被声明过」，不要求声明在 `:root`）；**不要**为此改动 `base.css` / `dark.css`。
- 唯一坑：Portal 弹层不继承局部令牌，需在弹层根元素重新声明（§7.3）。
- 不新增颜色令牌 → GATE-06 / GATE-11 / GATE-19 / GATE-20 / GATE-21 零改动。
- 交付前跑：`npm run theme:gate`（含 `--require-render` 的 CI 版本）。**深色模式必须逐界面过一遍 §7.5 对照表**，这是本项目历史事故最集中的地方。

### 11.6 性能

- 封面图：列表卡 `loading="lazy" decoding="async"`；详情页封面 `loading="eager"` + `fetchpriority="high"`（LCP）。
- 封面必须有显式 `width`/`height` 或 `aspect-ratio`，否则 CLS 必超阈值。
- 正文排版样式若单独成文件（如 `news-article.css`），只在详情页 `import`，不进列表页 chunk，沿用 `catalog.css` 从全局入口移出的做法；若合并进 `news.css`，则用 `.news-page--detail` 类限定规则，代价可接受。
- 骨架屏与真实卡片**尺寸一致**，避免加载完成后跳版。

### 11.7 交付验收（DoD）

- [ ] 390 / 768 / 1024 / 1440 / 1920 五档截图，亮 + 暗各一遍
- [ ] `theme:gate` 通过；`i18n:guard` 通过
- [ ] axe 无 serious / critical；键盘可完成「分类 → 搜索 → 打开文章 → 复制链接 → 返回」
- [ ] `prefers-reduced-motion: reduce` 下无位移与 shimmer
- [ ] 列表 / 详情 / 后台三界面**零硬编码颜色**（`grep -E "#[0-9a-fA-F]{3,8}|rgba?\("` 只允许出现在令牌文件与 `color-mix()` 内的 `transparent`）
- [ ] 中文标题在 1440 下不被 `balance` 拆成单字行；德语长词不溢出

---

### 11.8 与 01-product / 02-frontend 的对齐与分歧裁决

| # | 分歧点 | 01/02 的说法 | 本文裁决 | 谁需要改 |
|:---|:---|:---|:---|:---|
| 1 | 列表列数 | 02 §4.3「3 列 × 4 行」 | **2 列 × 6 行**，`pageSize` 仍为 12（接口参数不变） | 02 的注释文案 |
| 2 | 分页组件 | 02 §4.3「复用 `Common.tsx` 的 `Pagination`」 | **新建 `NewsPagination`**（44px + i18n）；理由见 §4.7 | 02 |
| 3 | 分类控件语义 | 02 §4.3「chips + `aria-pressed`」 | **链接 + `aria-current="page"`**，分类走路径 `/news/category/:slug` | 02 |
| 4 | 搜索 URL | 01 §3.1 `/news/search?q=`；02「`q` 进列表 URL」 | **列表页内 `?q=`**；若保留 `/news/search` 路由，须 302 到同一组件并 `noindex` | 01/02 择一 |
| 5 | 新增全局令牌 | 02 §7.1「不新增全局 `--news-*`」 | **一致**：9 个令牌在 `.news-page` 作用域内声明（§7.3） | — |
| 6 | 样式文件位置 | 02 §4.2 `styles/components/news.css` | **一致**；类前缀统一 `news-*` | — |
| 7 | 后台路由 | 02 §4.6 `/content/news` | **一致**（本文已改） | — |
| 8 | 正文行高 | 02 §4.4 `line-height: 1.8`（硬编码） | **`--lh-body` = 1.7**（用令牌，不硬编码）；若要 1.8 必须先加令牌 | 02 |
| 9 | 正文/表格样式归属 | 02 §7.1「代码块/表格沿用 `MarkdownRenderer` 的 `chat-md-*`，不覆盖」 | §5.4/§5.5 作为**验收基准**；实现优先给 `.news-prose` 做最小覆盖，避免正文样式与 AI 页漂移 | 实现时确认 |
| 10 | 置顶数量 | 01 §3.2「1 大卡 + 2 小卡」 | **一致**（§4.5） | — |
| 11 | 分类命名 | 01 §2.4 五类 | **一致**（§4.3 采用 `company/product/regulation/research/events`） | — |

---

## 12. 总结（≤300 字）

推荐「编辑部·学术刊物」：衬线标题＋34em 行宽＋界格代替投影＋单一深绿强调，继承九档字号与四层背景阶梯；体内嵌证据条与数据表。

令牌：颜色 0 新增，`--surface-card`／`--text-secondary`／`--color-primary-text` 覆盖全部语义，暗色自动翻转；仅 9 个非颜色令牌，作用域内声明即过 GATE-08。

实现：页须挂 `#hp-main`（否则 `--fs-*` UNDEFINED）；移动端 `!important` 反击 h1→20px；`/news` 进 `localePath` 白名单；卡用 `.news-card` 避开 `.card h2→15px`；列表 2 列、不复用 32px 分页；Portal 弹层重声明局部令牌。
