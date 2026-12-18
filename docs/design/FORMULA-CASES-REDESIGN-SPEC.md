# 配方案例库（/formulas/cases）设计对齐规范

> 目标：让「配方案例库」页面在视觉与交互上对齐仪表盘（/dashboard）的设计语言，消除三套并存的视觉体系，修复对比度与控件可用性问题。

## 1. 参考对象（仪表盘）

仪表盘的视觉语法（摘自 `frontend/src/pages/dashboard/DashboardPage.tsx`）：

1. 页面外壳：`max-w-[1600px] mx-auto px-2 sm:px-5 lg:px-[var(--space-apple-lg)] py-4 sm:py-[var(--space-apple-lg)]`，区块间距 `space-y-4`。
2. 欢迎横幅：`.surface-primary`（实底 `#047857`）+ `rounded-[var(--radius-Apple-md)]` + `shadow-sm`；标题 `text-lg sm:text-xl font-semibold`；说明 `text-white/80 text-xs sm:text-sm`；横幅内**所有文字显式白字**（`.surface-primary` 自带 `color:#fff`，h1~h6/p 有继承修正）。
3. 横幅工具行：与标题用 `border-t border-white/10` 分隔；搜索框为 `bg-white dark:bg-white/15 rounded-full px-[var(--space-apple-md)] py-1.5` 胶囊；操作按钮为 `Button variant="ghost" size="sm"`，白字/白 90%，`min-w-[44px]`。
4. 分段控件：`bg-black/15 dark:bg-white/15 rounded-full` 容器，内层按钮 `px-3 py-2 min-h-[44px] text-xs font-medium`，选中 `bg-white text-[var(--color-primary-text)]`，未选中 `text-white/90`。
5. 统计卡：`Card` + `StatCard`（3px 顶部色条、`px-5 pt-4 pb-5`、标签 12px/600、数值 20px/600 tabular-nums、图标 28×28 圆角 8px），栅格 `grid-cols-1 min-[480px]:grid-cols-2 md:grid-cols-4 gap-[var(--space-apple-sm)]`。
6. 内容卡：`Card`（`.card`：白底/深色 `#0f172a`、`--border-subtle` 边框、`--shadow-card` 轻阴影、`--radius-md` 14px、`overflow:hidden`）；卡头 `px-6 pt-6 pb-4`，卡标题 `text-sm font-semibold`，右上「查看全部」链接 `text-xs text-primary-700 font-semibold flex items-center gap-1 min-h-[44px]`。
7. 列表行：`divide-y divide-neutral-100 dark:divide-neutral-800/40`；行 `px-6 py-3`，hover `bg-neutral-50 dark:bg-neutral-800/40`；行内标题 `text-sm font-semibold`，副文本 `text-xs text-[var(--text-muted)]`。
8. 空态：卡内居中，图标底 `bg-[var(--bg-tertiary)]` 圆角方块，标题 `text-base font-semibold`，说明 `text-sm text-[var(--text-muted)]`，CTA 居中。
9. 交互：`transition-colors duration-200`；按钮 `active:scale-95`；hover 仅改边框/阴影/底色，不做大位移；触控目标 ≥44×44。
10. 深色模式：由 `.dark` 类驱动，卡底 `#0f172a`、边框白 6%、文字 `--text-primary` 反转；横幅继续用 `.surface-primary`（不参与反转），文字保持白色。

## 2. 现状问题（P0/P1）

| 级别 | 问题 | 证据 |
|:--|:--|:--|
| P0 | 横幅用 `bg-gradient-to-r from-[var(--color-primary-surface)] to-[var(--color-primary-surface-hover)]` 但未用 `.surface-primary`，h1 继承 `--text-primary`（近黑），亮色下深绿底黑字，对比度约 2.6:1 | `FormulaCasesPage.tsx:722-731`；`before-cases-desktop-light.png` |
| P0 | 筛选下拉用原生 `<select>` 且无边框/背景样式，整行渲染成「全部分类 最新创建 …」纯文本，用户无法识别这是控件 | `FormulaCasesPage.tsx:879-915`；`before-cases-desktop-light.png` |
| P1 | 页面存在三套视觉体系：渐变横幅 + 200px 高统计卡 + 独立分类行 + 独立筛选卡 + 热门横滑卡，与仪表盘「横幅→统计→卡内列表」不一致 | 截图对比 |
| P1 | 统计卡高约 200px（`StatCard` 固定内边距 + 外层无高度约束），首屏被四张空卡占满 | `before-cases-mobile.png` |
| P1 | 分类 chips、热门案例、筛选卡、结果栅格四处重复表达筛选/导航，信息层级混乱；热门案例横向滚动在移动端不可发现 | 截图 |
| P1 | 缺少结果计数与当前筛选摘要；清除筛选按钮只在空态出现 | 源码 |
| P1 | URL 查询参数只在初始化读取，筛选变化不回写 URL，分享/返回后状态丢失 | `FormulaCasesPage.tsx:640-651` |
| P2 | 编辑入口 hover 才出现且样式与仪表盘按钮不一致；移动端网格单列卡片过高 | 截图 |
| P2 | 加载骨架与真实卡片形状不一致（骨架 44px 封面 vs 实际 176px/144px） | `FormulaCasesPage.tsx:931-948` |

## 3. 目标结构

```
PageShell (max-w-[1600px] mx-auto px-2 sm:px-5 lg:px-[var(--space-apple-lg)] py-4 sm:py-lg space-y-4)
├─ Banner .surface-primary rounded-[--radius-Apple-md] p-4 sm:p-lg shadow-sm
│  ├─ Row1: 标题区(h1 + 说明 + 计数徽章) | 视图分段控件
│  └─ Row2 (border-t border-white/10 pt-3 mt-3): 搜索胶囊 | 新建配方(ghost) | 创建案例(白底实心)
├─ Stats: 4 × StatCard（仪表盘同款）
├─ ControlSurface (Card, px-6 pt-6 pb-4)
│  ├─ Row1: 搜索输入(桌面) + 分类 Select + 排序 Select + 排序方向按钮 + 仅推荐 Checkbox
│  └─ Row2: 分类 chips 横滑（全部 + 各分类计数）+ 展开更多
├─ Results (Card)
│  ├─ CardHeader: 「案例」/结果计数 + 当前筛选摘要 + 清除筛选 + 仅推荐
│  ├─ CardBody: 网格卡片 / 列表行 / 骨架 / 错误 / 空态
│  └─ CardFooter: 分页
└─ Modals: 创建 / 编辑（沿用现有逻辑，仅统一卡头/按钮样式）
```

## 4. 关键组件规格

### 4.1 横幅（对齐仪表盘）
- 容器：`surface-primary rounded-[var(--radius-Apple-md)] p-4 sm:p-[var(--space-apple-lg)] shadow-sm`
- h1：`text-lg sm:text-xl font-semibold leading-snug tracking-tight`，显式 `text-white`
- 说明：`mt-0.5 text-white/80 text-xs sm:text-sm`
- 计数徽章：`bg-white/15 text-white text-xs font-medium rounded-full px-2.5 py-0.5 tabular-nums`
- 分段控件：`bg-black/15 dark:bg-white/15 rounded-full`，按钮 `px-3 sm:px-[var(--space-apple-md)] py-1.5 sm:py-2 min-h-[44px] text-xs font-medium`，选中 `bg-white text-[var(--color-primary-text)] shadow-sm`，未选 `text-white/90 hover:text-white`，`aria-pressed`
- 工具行：`flex flex-wrap items-center gap-2 pt-3 mt-3 border-t border-white/10`
- 搜索胶囊：`flex items-center gap-2 bg-white dark:bg-white/15 rounded-full px-[var(--space-apple-md)] py-1.5 flex-1 min-w-[200px] min-h-[44px]`；输入 `bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none flex-1`
- 次要按钮：`Button variant="ghost" size="sm"` + `text-white/90 hover:text-white hover:bg-white/10`
- 主按钮：`Button size="sm"` + `bg-white text-[var(--color-primary-text)] hover:bg-white/90 shadow-sm font-semibold`

### 4.2 统计卡
沿用 `StatCard` 四张：案例总数(FileText/primary)、推荐案例(Award/warning)、总浏览(TrendingUp/info)、总点赞(Heart/success)。栅格 `grid-cols-1 min-[480px]:grid-cols-2 md:grid-cols-4 gap-[var(--space-apple-sm)]`。

### 4.3 控制面（筛选）
- 容器 `Card`，卡头 `px-6 pt-6 pb-4`，标题 `text-sm font-semibold text-[var(--text-primary)]`，右侧「筛选」计数或重置。
- 第一行：桌面搜索 `Input`（`max-w-md`，`min-h-[44px]`，前缀 Search 图标，后缀清除按钮）；分类 `Select`（Radix，`SelectTrigger min-h-[44px] min-w-[150px]`）；排序 `Select`（`min-w-[140px]`）；方向切换 `Button variant="outline" size="icon"`（ArrowUpDown，aria-label「切换排序方向」）；「仅推荐」`Checkbox label="仅推荐"`。
- 第二行：分类 chips `overflow-x-auto scrollbar-hide flex gap-2 py-1`，chip `px-3.5 py-1.5 min-h-[36px] rounded-full text-sm font-medium`，选中 `bg-[var(--color-primary-container)] text-[var(--color-primary-text)] border border-[var(--color-primary-border)]`，未选 `bg-[var(--bg-tertiary)] text-[var(--text-secondary)] hover:bg-[var(--border-color)]`；末尾「更多/收起」虚线 chip。
- 全部控件 `focus-visible:ring-2 focus-visible:ring-ring`。

### 4.4 结果卡
- 容器 `Card`；卡头 `px-6 pt-6 pb-4`，左「案例」+ 计数 `text-xs text-[var(--text-muted)]`；右：当前筛选摘要（`bg-[var(--bg-tertiary)] rounded-full px-2.5 py-1 text-xs`，每项可点击移除）+「清除筛选」文本按钮。
- 网格：`grid grid-cols-1 min-[480px]:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4 p-6 pt-0`。
- 卡片（`CaseCard`）：`group relative rounded-[var(--radius-Apple-md)] border border-[var(--border-color)] bg-[var(--bg-secondary)] overflow-hidden transition-all duration-200 hover:border-[var(--color-primary-border)] hover:shadow-card-hover`；封面 160px（有图）/分类渐变 128px（无图，大字取分类前 2 字）；正文 `p-[var(--space-apple-md)]`；标题 `text-[15px] font-semibold line-clamp-2 min-h-[2.6em]`；摘要 `text-sm text-[var(--text-muted)] line-clamp-2 min-h-[2.8em]`；标签行；页脚 `pt-3 mt-1 border-t` 三指标 + 编辑入口。
- 列表行（`CaseListItem`）：`px-6 py-3.5`，分类方块 40×40，标题 `text-sm font-semibold`，摘要 `text-xs line-clamp-1`，右侧指标 + ChevronRight；hover `bg-[var(--bg-tertiary)]/60`。
- 骨架：与真实卡同形（封面 128px + 标题/摘要/页脚条），`animate-pulse`。
- 错误：卡内 `AlertTriangle` + 「案例列表加载失败」+ 重试按钮。
- 空态（库空）：`EmptyState` 标题「暂无案例」，CTA「创建第一个案例」。
- 空态（筛选无结果）：标题「当前筛选下没有案例」，CTA「清除筛选」。
- 分页：卡底 `px-6 py-4 border-t`，左「共 N 条 · 第 x/y 页」，右页码（上一页/下一页 + 页码），当前页 `bg-[var(--color-primary-container)] text-[var(--color-primary-text)]`。

## 5. 状态矩阵

| 状态 | 表现 |
|:--|:--|
| stats 加载 | 数值 `…`，图标保留 |
| stats 失败 | 数值 `—`，不伪装 0 |
| 列表加载 | 6 张同形骨架 |
| 列表失败 | 错误卡 + 重试，绝不显示「暂无案例」 |
| 库为空 | 「暂无案例」+ 创建 CTA |
| 筛选无结果 | 「当前筛选下没有案例」+ 清除筛选 |
| 分类为空 | chips 仅「全部」 |
| 热门为空 | 不渲染热门区块（或合并为筛选排序入口） |
| 长标题 | 2 行截断 + `title` 属性 |
| 无封面 | 分类渐变块 + 2 字标签 |
| AI/推荐 | 左上 AI 徽章、右上「推荐」徽章 |
| 作者本人 | 卡片右上编辑入口（触屏常显、桌面 hover 显示） |

## 6. 可访问性清单

- 横幅标题显式 `text-white`；横幅内按钮 `text-white` 或白底深绿字，均 ≥ 4.5:1。
- 所有筛选控件有可访问名称（`aria-label` 或关联 `label`）。
- 视图切换 `role="group"` + `aria-pressed`；搜索框 `role="searchbox"`/`type="search"` + `aria-label`。
- 结果计数使用 `aria-live="polite"`，加载中 `role="status"`。
- 分类 chip 使用 `aria-pressed`；「更多」`aria-expanded`。
- 编辑入口保持 `title="编辑案例"`（测试依赖），并补 `aria-label`。
- 分页 `nav aria-label="分页"`，当前页 `aria-current="page"`。
- 模态框沿用 `role="dialog" aria-modal` + Esc + 滚动锁定（现有 `useModalA11y`）。

## 7. 保留的契约（测试/路由/URL）

- h1 文案「配方案例库」；搜索 placeholder「搜索案例标题、简介...」；「网格」「列表」按钮；「暂无案例」「当前筛选下没有案例」「清除筛选」「案例列表加载失败」「重新加载」；「创建案例」按钮（精确名称）；编辑入口 `title="编辑案例"`；创建弹窗 `role="dialog"` + Esc。
- 路由 `/formulas/cases?category=&sort_by=&sort_dir=&featured_only=&view=` 双向同步。

## 8. 实施记录（已落地，与上文规范的差异以此为准）

### 8.1 与规范的偏差

| 规范 | 实际实现 | 原因 |
|:--|:--|:--|
| 网格 `grid-cols-1 min-[480px]:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4` | 同上（保留断点式栅格） | 曾试 `repeat(auto-fit,minmax(280px,1fr))`，1440 下被拉成 2 张 545px 超宽卡片，视觉重心失衡 |
| 卡片编辑入口在右上 | 右下角浮层按钮，44×44，`opacity-0` + `group-hover/focus-within/[pointer:coarse]:opacity-100` | 右上与封面上的「推荐」徽章重叠 |
| 控制面（筛选）独立卡头 `px-6 pt-6 pb-4` | 直接使用 `.card` 自带内边距，内部元素不再自带 `px-6` | 见 8.2，重复内边距会导致双重缩进 |

### 8.2 必须绕开的既有样式缺陷

`frontend/src/styles/mobile.css:141` 有一条**未分层的**规则：

```css
main .card > div { padding-left: 0 !important; padding-right: 0 !important; }
```

它本意是移动端去掉卡片内的水平内边距，但因为没有 `@media` 包裹也没有放进 `@layer`，**在所有宽度下都生效**，会压掉 `.card` 直接子元素的 `px-6`。因此：

- 卡片**直接子元素**不要写 `px-*`，否则桌面端会表现为「内容贴到卡片右边缘 / 控件被裁切」；
- 需要内边距时给 `.card` 自己加，或用非直接子元素包一层；
- 新增卡片类组件时，优先复用 `.card` 的 24px 内边距，不要再叠加一层。

该规则本身未改动（属于全局移动端样式，影响面大），仅在页面侧规避。

### 8.3 弹窗补充行为

- **焦点**：打开后聚焦首个**可见**输入控件（`data-autofocus` → `input, textarea` → 首个可聚焦元素），并按 `getBoundingClientRect()` 过滤零尺寸元素——Radix `Select` 在 `<form>` 内会渲染一个隐藏原生 `<select>`，不过滤会把焦点丢到不可见控件。
- **重挂载**：`EditCaseModal` 拆成「外层按 `item.id` 设 key」+「内层表单以 props 初始化 state」，避免在 effect 里 `setState`（会触发级联渲染并残留脏状态）。
- **关联配方下拉**：加载失败给出「无法读取配方列表 + 重试」；组织下无配方给出「先新建一个配方」跳转，不再只有一个点不开的空下拉。
- 面板宽度 `max-w-xl` → `max-w-2xl`，长摘要更好读。

### 8.4 筛选下拉的未知值

URL 携带已不存在的分类（如 `?category=不存在的分类`）时，Radix 找不到对应 `SelectItem` 会把触发器渲染成**空白框**。实现中为该值补一个 `<SelectItem>{值}（无匹配）</SelectItem>` 占位项，保证触发器始终有可读文案。

### 8.5 新增样式工具类

`frontend/src/styles/utilities/focus-scroll.css` 追加 `.scrollbar-hide`（隐藏滚动条但保留滚轮/键盘滚动），供分类 chips 横滑使用。

