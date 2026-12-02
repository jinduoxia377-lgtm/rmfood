# 莱茵分子落地页 · 视觉设计与 UX 审计报告

- **审计对象**：`frontend/src/pages/landing/`（LandingPage.css + sections/ + preview/ + shared/）
- **对照基线**：`frontend/src/theme/`、`frontend/src/styles/tokens/`（base.css / dark.css / typography.css）、`frontend/src/config/`、`frontend/design-system/`
- **审计维度**：排版层级 / 间距节奏 / 色彩对比 / 视觉一致性 / 组件状态 / 暗色模式 / 动效 / 可读性 / 响应式 / 空加载态 / 导航
- **结论**：只读审计，未修改任何源码；仅产出本报告。

---

## 一、摘要

### 整体设计成熟度评分：**6.0 / 10**

| 维度 | 评分 | 一句话结论 |
|:-----|:----:|:-----------|
| 排版层级 | 6.5 | 有 token 阶梯（36/28/24/22/18/16），但落地页实际只用到 36/24/22/15，正文 15px 低于 16px 基准，h3 卡标题 15px 与正文同号仅靠字重区分 |
| 间距节奏 | 5.5 | section padding、grid gap、卡片 padding 三者均未统一到 `--space-*` 体系 |
| 色彩对比（亮色） | 8.0 | 亮色下基本达标；`--color-primary-700`（4.83:1）已按 P0 修复，多数 12px 小字通过，但多处贴近 4.5:1 阈值 |
| 色彩对比（暗色） | 3.0 | **暗色下存在 1:1（不可读）与 1.4–3.2:1（不达标）的多处硬伤** |
| 视觉一致性 | 5.5 | 圆角/阴影/图标尺寸大体统一，但卡片阴影、圆角（4/6/8px 并存）、padding 不一致 |
| 组件状态 | 6.0 | hover/focus 大体完整，focus-visible 有全局环；但 UseCases 悬停边框是无效 CSS，多个卡片缺 disabled/active 反馈 |
| 暗色模式 | 3.5 | **多个 section/卡片硬编码 `#fff`，暗色下白底 + 浅灰文字对比失败**；表单输入文字 1:1 不可见 |
| 动效 | 7.5 | Reveal/hover/倒计时均克制，`prefers-reduced-motion` 全局处理到位；个别 500ms 略长 |
| 可读性 | 7.0 | 行宽全部 <75ch；代码块可读；但表格在极窄屏横向滚动依赖外层 `overflow-x-auto`，未全覆盖 |
| 响应式 | 6.5 | 网格断点合理、小屏塌单列无溢出；**移动端汉堡菜单动画 max-height 300px 会裁切底部 CTA** |
| 空/加载态 | 4.5 | Suspense 仅一个居中 spinner（60vh 占位），与真实 section 高度差大，产生布局跳动；无骨架屏 |
| 导航 | 7.0 | 锚点 `scroll-margin-top:80px` 到位、44px 热区到位；但暗色下未滚动态导航为白底 + 浅灰链接（对比不足） |

### 主要问题（Top 5，按影响排序）

1. **暗色模式表单不可用**：Pricing / CTABanner 弹窗的输入框与标签在暗色下为 `#0f172a` 文字压 `#0f172a` 背景（≈1:1），输入内容不可见。
2. **暗色模式大面积白底卡片/区块**：Algorithms、UseCases、SocialProof、FAQ、LaunchCountdown、Navbar 移动菜单等多处硬编码 `#fff`，暗色下与暗画布割裂，且内部 `--text-secondary`（暗色 #94a3b8）压白底仅 ≈3.2:1，正文不可读。
3. **聊天用户气泡暗色对比失败**：`linear-gradient(primary-600→700)` 在暗色反转成浅绿，白字 ≈1.3:1。
4. **数据底座聚合横幅暗色数值不可见**：`secondary-300`/`accent-300` 暗色下为深蓝/深紫（≈1.7–1.8:1），压深色横幅几乎看不见。
5. **UseCases / Algorithms 顶部装饰色条与悬停边框是无效 CSS**：`var(--color-*) + '50'` 字符串拼接产生非法颜色，色条从不渲染、悬停边框从不生效。

---

## 二、按严重度分组的问题清单

> 严重度：**阻断**（页面/功能在特定模式不可用）/ **高**（明显破坏体验或合规）/ **中**（不一致/欠打磨）/ **低**（轻微/打磨项）。
> 每条含：位置 → 问题 → 建议。

### 🔴 阻断（1 条）

#### B-1 暗色模式表单输入文字 1:1 不可见
- **位置**：`frontend/src/pages/landing/sections/Pricing.tsx:34-39`（`inputStyle`）；`frontend/src/pages/landing/sections/CTABanner.tsx:41-46`（`inputStyle`）+ `:188`（`DialogContent className="bg-card text-neutral-900"`）；另 `:178` 提交按钮 `bg-neutral-900`
- **问题**：输入框 `color: var(--color-neutral-900)`、`background: var(--bg-secondary)`。暗色下两者均为 `#0f172a`（neutral-900 不反转、bg-secondary 暗色=#0f172a），文字与背景同为深色 → 对比度 ≈ **1:1**，姓名/邮箱/公司/行业/预算/备注的输入内容、占位符、标签全部不可见；弹窗标题/描述也被 `text-neutral-900` 强制成深色压深底。这是暗色模式下表单的**功能性故障**。
- **建议**：输入框前景改用 `var(--text-primary)`（暗色下=浅色）、背景改用 `var(--bg-surface-container)`；去掉 `DialogContent` 上的 `text-neutral-900`，改 `text-[var(--text-primary)]`；提交按钮 `bg-neutral-900` 在暗色下与底同色，改用 `bg-card` + `text-neutral-900` 或语义主按钮令牌。全站搜索 `color: 'var(--color-neutral-900'` 的输入框统一替换。

### 🟠 高（6 条）

#### H-1 聊天用户气泡 / 发送按钮 暗色下白字压浅绿
- **位置**：`frontend/src/pages/landing/sections/preview/ChatPreview.tsx:467`（用户气泡 `linear-gradient(135deg, var(--color-primary-600) 0%, var(--color-primary-700) 100%)` + `color:'#fff'`）；`:519`（发送按钮 `background: var(--color-primary-700)` + 白色 icon）
- **问题**：暗色下 `--color-primary-600`→`#6ee7b7`、`--color-primary-700`→`#a7f3d0`（浅绿），白字对比 ≈ **1.3:1**；发送按钮白色图标压浅绿也 ≈1.3:1。用户气泡内文字在暗色下不可读。
- **建议**：用户气泡/发送按钮改用**不随暗色反转**的实底令牌 `var(--color-primary-surface)`（亮暗均为深绿，白字 4.83–7.78:1），或用 `color-mix` 固定深色。不要用会反转的 `primary-600/700` 承载白字。

#### H-2 Algorithms 区块卡片 暗色下白底 + 浅灰正文（对比失败）
- **位置**：`frontend/src/pages/landing/sections/Algorithms.tsx:57`（AlgoCard `background:'#fff'`）、`:161`（SynergyCard `background:'#fff'`）、`:190`（PerformanceTable `background:'#fff'`）、`:224`（section `background:'#fff'`）；正文/副标题/标签用 `text-[var(--text-secondary)]` / `text-[color:var(--text-muted)]`（暗色 #94a3b8）或 `--color-primary-700`（暗色 #a7f3d0 浅绿）
- **问题**：暗色下卡片/区块保持白底，内部正文（#94a3b8）压白底 ≈ **3.2:1**（15px 正文 FAIL），算法 metric 徽章（#a7f3d0 浅绿）压白底 ≈**1.4:1**（12px FAIL）。暗色下算法区块整体不可读且与暗画布割裂。
- **建议**：卡片/区块背景改用 `var(--bg-surface-container)` / `var(--bg-canvas)`；文字统一 `text-[var(--text-secondary)]` 且暗色下依赖 `.dark` 覆盖即可（前提是背景不再是硬编码白）。

#### H-3 UseCases 卡片 暗色下白底 + 浅灰正文（对比失败）
- **位置**：`frontend/src/pages/landing/sections/UseCases.tsx:38`（`background: hovered ? '#fff' : '#fff'` 恒为白）、`:71`（desc `text-[var(--text-secondary)]`）、`:91`/`:107`（step label/detail、metrics 用 text-muted）
- **问题**：暗色下卡片白底，desc（#94a3b8）压白 ≈3.2:1、step detail / metric label（#94a3b8）≈3.2:1，均为 FAIL；与暗画布割裂。
- **建议**：背景改 `var(--bg-surface-container)`，去掉恒白三元表达式；文字改用 `--text-secondary`/`--text-muted`（暗色自动提亮）。

#### H-4 数据底座聚合横幅 暗色下数值不可见
- **位置**：`frontend/src/pages/landing/sections/DataSources.tsx:163-176`（横幅 `background: var(--color-neutral-900)` + 数值 `color: var(--color-secondary-300)` / `var(--color-accent-300)`）
- **问题**：暗色下 `--color-secondary-300`→`#1d4ed8`（深蓝）、`--color-accent-300`→`#6d28d9`（深紫），压在 `#0f172a` 深横幅上仅 **≈1.7–1.8:1**，"38K+""128K" 两大数字在暗色下几乎不可见（亮色下正常，因亮色 300 档为浅色）。
- **建议**：数值改用暗色下保持亮色的令牌（如 `--color-secondary-100/200`、`--color-accent-100/200`），或改用 `--color-success-100`/`--color-secondary-100` 等暗色可读档位；或为横幅单独定义 `--data-panel-value-*` 语义令牌。

#### H-5 UseCases / Algorithms 顶部装饰色条 + 悬停边框 为无效 CSS
- **位置**：`frontend/src/pages/landing/sections/UseCases.tsx:39`（`border: 1px solid ${hovered ? cfg.primary + '40' : ...}`）、`:45`（`background: cfg.primary + '50'`）；`frontend/src/pages/landing/sections/Algorithms.tsx:61`（`background: cfg.primary + '60'`）
- **问题**：`cfg.primary` 是 `'var(--color-primary-700, #047857)'` 字符串，拼接 `+'40'` 得到 `"var(--color-primary-700, #047857)40"` —— **非法颜色值**，浏览器整条 `border`/`background` 声明被丢弃。结果：UseCases 卡片顶部 2px 色条**从不渲染**、悬停边框**从不生效**（hover 时仍落回类默认边框）；Algorithms 卡片顶部色条同样不渲染。
- **建议**：改用 `color-mix(in srgb, var(--color-primary-700) 40%, transparent)`；或在数据层直接给出带透明度的十六进制/`--alpha` 令牌，避免对 `var()` 字符串做字符串拼接。

#### H-6 移动端汉堡菜单内容被 max-height 裁切
- **位置**：`frontend/src/pages/landing/sections/Navbar.tsx:183`（`animation: 'lp-mobile-menu 0.2s ease'`）+ `frontend/src/pages/landing/LandingPage.css:247-250`（`@keyframes lp-mobile-menu { to { max-height: 300px } }`）+ `:183`（`overflow-hidden`）
- **问题**：菜单含 6 个导航链接（各 `min-h-[44px]`）+ 分隔线 + 底部 CTA（44px），总高约 **≥370px**，但动画 `max-height` 封顶 300px 且容器 `overflow:hidden` → **底部「免费开始研发」CTA 在小屏被裁切不可见**，且动画结束后仍保持 300px 截断。
- **建议**：`max-height` 提升到 480–520px（或改用 `max-height: 100vh`），或将 `overflow:hidden` 仅在动画期间启用、结束后移除；更稳妥是用 `grid-template-rows: 0fr→1fr` 或 `max-height: calc(100vh - 64px)`。

### 🟡 中（12 条）

#### M-1 Section 垂直 padding 不统一
- **位置**：`Features.tsx:110`（`py-20 lg:py-24` = 80/96px）vs `Algorithms.tsx:224`、`SocialProof.tsx:170`、`UseCases.tsx:156`、`DataSources.tsx:142`、`Pricing.tsx:229`、`FAQ.tsx:15`（均 `py-16 lg:py-20` = 64/80px）、`Hero.tsx:30`（`pt-12 pb-16`）、`CTABanner.tsx:142`（`py-16`）
- **问题**：Features 比其余所有 section 多 16px 上下 padding，Hero 用 `pt-12/pb-16` 另一套，区块节奏不统一。
- **建议**：统一为 `py-20 lg:py-24` 或 `py-16 lg:py-20`（建议后者，并引入 `--space-section-y` 语义令牌），Hero/CTA 单独约定并注释。

#### M-2 Grid gap 不统一
- **位置**：`Features.tsx:134`（`gap-5`=20px）、`UseCases.tsx:177`（`gap-5`）、`Algorithms.tsx:254/274`（`gap-4`=16px）、`Pricing.tsx:252`（`gap-4`）、`SocialProof.tsx:110`（`gap-4`）/`:31`（`gap-[var(--space-apple-sm)]`=12px）/`:65`（`gap-2`=8px）
- **问题**：20 / 16 / 12 / 8px 四种 gap 并存，卡片网格节奏不一致。
- **建议**：统一卡片网格为 `gap-5`（20px），元数据/徽章行用 `gap-2`/`gap-3`；避免同层级混用 `--space-*` 与任意值。

#### M-3 卡片内边距不统一
- **位置**：`Features.tsx:47`、`UseCases.tsx:47`（`p-[var(--space-apple-lg)]`=24px）；`Algorithms.tsx:63`（`p-5`=20px）、`Pricing.tsx:256`（`p-5`=20px）；`Algorithms.tsx:160`（SynergyCard `p-[var(--space-apple-md)]`=17px）；`FAQ.tsx:32-35`（`px-4 py-4`=16px）
- **问题**：24 / 20 / 17 / 16px 四种卡片 padding 并存。
- **建议**：统一内容卡片为 24px（`--space-apple-lg`），次级卡片 20px；FAQ 改用与其它卡片一致的 `--space-apple-md`。

#### M-4 正文 15px 低于 16px 基准
- **位置**：`frontend/src/styles/tokens/base.css:294-296`（`--text-body: 0.9375rem`=15px）→ `LandingPage.css:418-424`（`.lp-body`）、多处 `text-[15px]`
- **问题**：落地页正文统一 15px，低于审计要求的 **16px 基准**（`--text-body-lg` 才是 16px）。中文 15px 虽可读，但作为「专业级」目标建议正文抬到 16px，或明确声明采用 15px 密度档（则需在规范中固化，避免被误判）。
- **建议**：`.lp-body` / 主要段落改用 `var(--text-body-lg)`（16px），或为落地页单独定义 `--lp-body: 16px`；卡内描述可保留 15px，但需在设计规范注明两档。

#### M-5 卡片圆角不一致
- **位置**：多数卡片 `rounded-[var(--radius-Apple-sm)]`=8px（Features/Algorithms/UseCases/Pricing）；`.lp-data-card` 用 `--radius-sm`=6px（`LandingPage.css:722`）；`FAQ.tsx:30` 内联 `borderRadius:'4px'` 覆盖 8px 类；`.lp-card`/`.lp-card-white`/`.lp-metric-card` 用 8px
- **问题**：4 / 6 / 8px 三种圆角并存（FAQ 的 4px 内联覆盖类 8px 属于明显疏漏）。
- **建议**：统一内容卡片 8px（`--radius-Apple-sm`）；数据卡/小徽章可 6px；删除 FAQ 内联 `borderRadius` 以恢复 8px。

#### M-6 卡片阴影体系不一致
- **位置**：`.lp-card/.lp-card-white/.lp-metric-card` 有基础阴影 + hover 升级（`LandingPage.css:947-959`）；而 AlgoCard、SynergyCard、UseCases 卡片、Pricing 卡片、FAQ 项**仅靠边框，无基础阴影**（各自内联 style 无 box-shadow）
- **问题**：同一「卡片语言」下，一部分卡片有 e1 阴影、一部分只有 1px 边框，层级表达不统一。
- **建议**：为所有内容卡片统一注入 `box-shadow: 0 1px 2px color-mix(...)` 基础层 + hover e2 升级；或统一「边框优先」路线，去掉个别卡片的基础阴影。

#### M-7 排版阶梯断层 + 类名与 token 级别错位
- **位置**：`LandingPage.css:392-416`（`.lp-h1`=`--text-h1`36px；`.lp-h2`=`--text-h3`24px；`.lp-h3`=`--text-h4`22px）；卡标题多为 `text-[15px] font-bold`（`Features.tsx:59`、`Algorithms.tsx:75`、`UseCases.tsx:59`）；CTA 标题用 `.lp-h3`=22px（`CTABanner.tsx:167`）
- **问题**：① 24px（区块标题）→ 15px（卡标题）之间无 18/20px 过渡，出现明显「断崖」；② `.lp-h2` 实际映射到 `--text-h3`、`.lp-h3` 映射到 `--text-h4`，**类名与 token 级别错位**，易误用；③ 卡标题 15px 与正文 15px 同号，仅靠 `font-bold` 区分，层级弱。
- **建议**：新增/改用 `.lp-h2`→`--text-h2`(28px)、卡标题统一 `--text-h5`(18px) 或 16px semibold；明确 `.lp-h2`=区块标题、`.lp-h3`=子标题、卡标题=`.lp-h4`，消除错位。

#### M-8 暗色模式 Pricing 非推荐卡为浅色
- **位置**：`Pricing.tsx:257`（`bg-neutral-50` 非推荐卡）
- **问题**：暗色下 `--color-neutral-50` **不反转**（仍 `#f8fafc`），非推荐两卡在暗色下为浅色，与暗画布及深色推荐卡（`bg-neutral-900`）并排，明暗反差割裂。
- **建议**：非推荐卡改用 `var(--bg-surface-container)`（暗色=#0f172a），推荐卡保持 `bg-neutral-900`；或引入 `--pricing-card-bg` 语义令牌。

#### M-9 暗色模式 FAQ 项 / 倒计时横幅 为白底
- **位置**：`FAQ.tsx:30`（`background:'#fff'`）；`LaunchCountdown.tsx:109`（`background:'#fff'`）、`:50`（倒计时单元 `background: var(--color-neutral-50)` 暗色仍 #f8fafc）
- **问题**：暗色下 FAQ 折叠项、倒计时横幅保持白色，与暗画布割裂；FAQ 题/答文字用 `--color-neutral-800/600`（暗色仍深色）压白底虽可读，但整体视觉「亮条嵌暗页」。
- **建议**：FAQ 项背景改 `var(--bg-surface-container)`，题/答改 `var(--text-primary)`/`var(--text-secondary)`；倒计时横幅改 `var(--bg-surface-container)`，单元背景改 `var(--bg-surface-raised)`、文字改 `var(--text-primary)`。

#### M-10 Footer 信任标识 desc 11px + 对比不足
- **位置**：`Footer.tsx:139`（`text-[11px] text-neutral-500`）
- **问题**：① 11px 低于设计系统 12px 中文可读地板（A-11）；② `#64748b` 压在 ~`#111827`（footer 底）上 ≈ **3.1:1**，12px 以下小字需 ≥4.5:1 → FAIL。
- **建议**：升到 12px 且改用 `text-neutral-400`（暗色下 #94a3b8，压 #0f172a ≈7:1）。

#### M-11 暗色模式产品预览 GraphTab 白底 + 图例小字对比不足
- **位置**：`GraphTab.tsx:91`（图谱区 `background:'#fff'`）、`:85`（搜索框 `background:'#fff'`）、`:140-146`（图例 chip `color-mix(...neutral-50 95%)` + `text-[color:var(--text-muted)]` 12px）
- **问题**：暗色下图谱区/搜索框保持白底（预览窗主体是 `--bg-surface-container`=暗色，内部却亮白，割裂）；节点 `bg` 令牌暗色反转成深色（success-50→#022c22）压白底，明暗颠倒；图例 12px `--text-muted`（暗色 #94a3b8）压浅 chip ≈**3.2:1** FAIL。
- **建议**：图谱区/搜索框背景改用 `var(--bg-surface-container)`，节点填充改用暗色不反转的深色档（如 `--color-success-200` 暗色下保持可读）或用 `--kg-*` 语义色；图例文字改 `--text-secondary` 并配合深底。

#### M-12 Suspense 加载占位与真实内容高度差异大
- **位置**：`LandingPage.tsx:38-51`（`SectionFallback`：`minHeight:'60vh'` + 居中 spinner）；`LandingPage.css:961-970`（`.lp-suspense-spinner`）
- **问题**：懒加载 section 的 fallback 为固定 60vh spinner 占位，与各 section 实际高度（如 DataSources ~500px、Pricing ~600px、FAQ ~400px）差异大，加载完成瞬间产生**明显布局跳动**；且仅有 spinner、无骨架形态，用户无法预估内容结构。
- **建议**：为每个懒加载 section 提供与其真实内容高度接近的骨架屏（占位区块 + 顶部标题条 + 卡片轮廓），或至少按 section 类型给出近似高度；用 CSS 骨架动画替换 spinner。

### 🟢 低（6 条）

#### L-1 `lp-mono` 类未定义（无效类）
- **位置**：`Pricing.tsx:281`、`Footer.tsx:155/157`（`className="lp-mono"`）
- **问题**：`LandingPage.css` 无 `.lp-mono` 定义，该类为 no-op；`Footer` 的 ICP 文字本希望 mono 字体，实际未生效（幸有 `text-[12px]` 兜底字号，但字体非 mono）。
- **建议**：在 `LandingPage.css` 定义 `.lp-mono { font-family: var(--font-mono); }`，或直接改用 `font-mono` 工具类。

#### L-2 算法卡 4 列网格 7 张卡尾行不齐
- **位置**：`Algorithms.tsx:254`（`grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4`）
- **问题**：审计范围内所述「桌面 6 列」与现状不符——当前为 **xl 4 列**；7 张算法卡在 4 列（4+3）、3 列（3+3+1）下尾行不齐，视觉重心偏移（响应式塌单列无溢出，这部分是达标的）。
- **建议**：若保持 7 张卡，建议 3 列或 4 列但补 1 张「了解更多」占位卡补齐尾行；或调整为 8 张卡实现 4×2 满行。

#### L-3 Reveal 默认 `opacity:0` 无 JS 时内容不可见
- **位置**：`shared/Reveal.tsx` + `shared/useReveal.ts`（IntersectionObserver 加 `lp-visible`）；`LandingPage.css:20-28`（`.lp-reveal{opacity:0}`）
- **问题**：若 JS 被禁用或 IntersectionObserver 异常（旧浏览器），所有 `.lp-reveal` 内容保持 `opacity:0` 不可见，属渐进增强缺口；`prefers-reduced-motion` 下虽有 `.lp-reveal{opacity:1}`，但仅在 CSS 支持 `@media` 时生效，旧环境无兜底。
- **建议**：在 `useReveal` 内加 `if (!('IntersectionObserver' in window)) { el.classList.add('lp-visible'); return; }` 兜底。

#### L-4 桌面导航链接横向间距过近
- **位置**：`Navbar.tsx:124`（`gap-0.5`=2px）+ `LandingPage.css:486-496`（`.lp-nav-link` padding 12px）
- **问题**：相邻链接水平间隔仅 2px，桌面端易误触相邻链接，视觉上也偏挤（高度 44px 达标，属热区 OK）。
- **建议**：`gap` 提到 `gap-1`（4px）或 `gap-2`（8px），并给 `.lp-nav-link` 水平 padding 保持 ≥12px。

#### L-5 Hero CTA 图标尺寸不统一
- **位置**：`Hero.tsx:57`（`ArrowRight size={13}`）、`:60`（`ChevronRight size={14}`）
- **问题**：同一 CTA 行内箭头图标 13/14px 不一，且偏小。
- **建议**：统一为 14px，或统一 `size={0.875rem}`，并统一主/次 CTA 图标规格。

#### L-6 暗色下 Navbar 未滚动态为白底 + 浅灰链接
- **位置**：`Navbar.tsx:84`（`background: color-mix(in srgb, #ffffff 95%, transparent)`，未滚动态内联）+ `.dark .lp-nav-link{color:neutral-400}`（`LandingPage.css:1049-1051`）
- **问题**：暗色下页面顶部（未滚动）导航为 **95% 白底**，`.dark .lp-nav-link` 浅灰 `#94a3b8` 压白底 ≈**3.2:1**（15px 链接 FAIL）；仅 `.dark .navbar-scrolled` 覆盖了滚动态，未滚动态缺失暗色覆盖。
- **建议**：为 `.dark` 加未滚动态覆盖：`.dark nav { background: color-mix(in srgb, #0f172a 95%, transparent); }`，或改为在 JS 中用 `bg` token 而非硬编码 `#ffffff`。

---

## 三、已知 P0 复核（primary 700 级）

- **结论：已修复且当前亮色下无残留违规，但处于阈值边缘，建议加 token 护栏。**
- 复核点：`text-primary-main`（=`--color-primary`=primary-surface `#047857`）在 Hero 品牌 `:37`、Features keyMetric `:61` 等 12px 文本上 = **4.83:1**（AA 4.5:1 达标）；`--color-primary-text`=`#059669` = **5.24:1**；`--color-primary-700` 直接用途（Pricing check `:274`、DataSources `colorText` 等）均为 4.83:1。
- 残余风险：
  - 这些 12px 文本压白底仅 **4.83:1**，贴近阈值，任何 `--color-primary` 令牌回退（如被改回 500 档 #10b981=2.54:1）会立刻 FAIL → 建议在 CI/审计脚本中加入「文字对比 ≥4.5:1」护栏。
  - 暗色下 `--color-primary-700`=`#a7f3d0`，凡在**暗色下仍为浅底**的元素上使用它会 FAIL（见 H-2 算法 metric 徽章、H-1 聊天气泡）；核心是「浅底 + 反转色」组合，需按 H-1/H-2 一并整改。

---

## 四、设计升级建议（面向「专业级」目标）

> 以下为改造方向（不含具体实现），按优先级排序。全部为建议，未改动任何源码。

### P0 · 暗色模式完整性（先解决不可用/不可读）
1. **表单**：输入框/标签/弹窗统一改用 `var(--text-primary)` + `var(--bg-surface-container)`，删除所有 `color:'var(--color-neutral-900'` 的输入框硬编码（B-1）。
2. **硬编码白底清除**：全站搜索 `#fff`/`#ffffff`（审计命中 20+ 处），能替换为 `var(--bg-surface-container)` / `var(--bg-canvas)` 的一律替换；保留「产品预览窗口」这类刻意浅色 mockup 时，为其文字也改用暗色不反转档，或为预览窗单独声明一套暗色 token（H-2/H-3/H-8/M-9/M-11）。
3. **反转色承载白字的禁令**：凡「实底 + 白字」一律用 `--color-*-surface`（不反转）或 `--color-on-*-surface`，禁止用 `primary-600/700`、`secondary-300`、`accent-300` 等会反转的档位承载白字或浅底文字（H-1/H-4）。
4. **暗色 Navbar 未滚动态**补覆盖（L-6）。

### P1 · 一致的间距 / 圆角 / 阴影体系
5. 建立**语义间距令牌**：`--space-section-y`（80px/64px 档）、`--space-card-pad`（24px）、`--space-grid-gap`（20px），全站 section/card/grid 引用，消除 M-1/M-2/M-3。
6. **统一卡片语言**：所有内容卡片 8px 圆角 + 统一基础阴影 + 统一 hover 升级（M-5/M-6）；删除 FAQ 内联 `borderRadius`。

### P2 · Typography 阶梯
7. 正文抬至 16px（或明确声明 15px 密度档并写入规范）（M-4）。
8. 补齐 36 → 28 → 24 → 18 → 16 的落地页阶梯，消除 24→15 断崖；修正 `.lp-h2`/`.lp-h3` 与 token 级别错位（M-7）。

### P3 · 对比度合规（护栏化）
9. 引入**对比度 CI 护栏**：扫描落地页所有「文本色 + 背景」组合，断言正文 ≥4.5:1、大字号 ≥3:1；重点覆盖 12px 标签/徽章/小字（M-10/M-11）。
10. 修复 UseCases/Algorithms 色条与悬停边框的无效 CSS（改用 `color-mix`）（H-5）。

### P4 · 动效规范
11. 统一动效时长与缓动：hover 过渡统一 `--duration-fast/normal`，滚动 Reveal 保持 `--duration-emphasis` 但可下调至 400ms；确保所有自定义 keyframes（CTA `<style>` 注入、倒计时、spinner）都被全局 `prefers-reduced-motion` 覆盖（当前已覆盖，保持即可）。

### P5 · 响应式与加载态
12. 移动端汉堡菜单 `max-height` 修复（H-6）。
13. Suspense 升级为**近似骨架屏**（标题条 + 卡片轮廓 + 高度占位），消除布局跳动（M-12）。
14. 算法卡网格尾行补齐（L-2）。

---

## 五、审计方法与限定

- **方法**：静态源码审查（CSS token 解析 + JSX 样式扫描），比对 `base.css`/`dark.css`/`typography.css` 的 token 值；对比度按 WCAG 相对亮度公式手工核算（含暗色色阶反转后的解析值）。
- **限定**：
  - 未运行浏览器渲染/截图，hover、暗色、动画的最终视觉以源码 + token 推导为准，个别色彩混合（`color-mix`、半透明合成）为近似估算。
  - 未逐一核对 shadcn `Dialog/Accordion/Button` 底层样式（属 `components/ui/shadcn`），其暗色行为沿用 `dark.css` 的 `--background/--foreground` 等语义令牌。
  - `frontend/design-system/*.md` 与 `src/theme/*` 作为基线参考，未逐字比对。
