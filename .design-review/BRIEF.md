# RMFOOD「莱茵分子」首页 UI/UX 设计评审 · 专家团共享简报

> 本文件是 5 位专家的唯一事实来源（single source of truth）。所有提案必须引用本文件中的**实测数据**，不得编造页面外观描述——评审发起时无法读取像素级截图（当前模型无视觉输入），因此结论必须建立在 DOM 度量、CSS 令牌、源码与文本结构之上。

---

## 一、项目定位

- 产品：**莱茵分子（RMFOOD）**——药食同源 AI 配方研发平台（TCM food-medicine homology formulation R&D）。
- 目标页：`http://localhost:3000/`（Vite dev server，React + react-router v7 + Tailwind）。
- 访客分流：未登录 → `HomePage`（企业官网首页，`src/pages/home/HomePage.tsx`）；已登录 → `/dashboard`。
- 目标用户：**配方研发机构、功能性食品企业、科研团队**（B2B / 科研机构 / 高端功能性食品）。
- 页面性质：**可信科研机构官网的「前门」**（源码注释原话），刻意不做定价表/倒计时/强推销。
- 品牌语感：`以分子之精准 / 承本草之智慧`（Hero H1，Noto Serif SC 96px）。
- 品牌名「莱茵分子」+ 地名「福建省厦门市湖里区」→ 中德/中西合璧的品牌叙事。

**首页 12 个区块顺序（实测 top 偏移，桌面 1440×900，总高 7348px）：**

| # | 区块 class | top | 高度 | 标题 |
|---|---|---|---|---|
| — | `nav.hp-nav` | 0 | 64 | 莱茵分子 + 关于平台/平台能力/研发创新/数据资源/精选 + 语言切换 + 宣传页 + 进入平台 |
| 1 | `hp-hero` | 0 | 682 | 以分子之精准 / 承本草之智慧 |
| 2 | `hp-data-foundation` | 760 | 1129 | 可量化的权威数据底座 |
| 3 | `hp-section-alt hp-capability-pillars` | 1966 | 730 | 四大能力支柱，支撑全链路研发 |
| 4 | `hp-research-pipeline` | 2697 | 1459 | 类药物研发路径，驱动配方创新 |
| 5 | `hp-section-alt hp-algorithm-engines` | 4156 | 794 | 七种优化引擎，由统一调度器自动匹配 |
| 6 | `hp-interface` | 4949 | 607 | 同一套界面，数据与判断都在同一处可查 |
| 7 | `hp-overview` | 5557 | 202 | 平台入口 |
| 8 | `hp-cta` | 5837 | 991 | 携手推进药食同源配方研发 |
| — | `footer.sf-root` | 6828 | 520 | SiteFooter（品牌 + 平台/资源/公司/联系我们 四列 + 免责声明 + 备案） |

移动端（390×844）总高 8860px，`hp-cta` 膨胀到 1597px（表单竖排），`hp-interface` 膨胀到 1195px。

---

## 二、实测设计度量（客观证据，勿改写）

### 2.1 设计令牌
- 令牌总数 **531**（`src/styles/tokens/` + `index.css` 汇总，`--` 前缀变量）。
- 主色：`--color-primary-300 = #047857`（Tailwind emerald-700），`--color-primary-400 = #059669`，`--color-primary-500 = #34d399`。
- 强调色：`--color-accent-500 = #8b5cf6`（Tailwind violet-500）。
- 中性色：`--color-neutral-700 = #334155`（slate-700），`--color-neutral-500 = #64748b`（slate-500）。
- 字体令牌：
  - `--font-sans: 'Inter','Noto Sans SC','Noto Sans TC',system-ui,...`
  - `--font-serif: 'Noto Serif SC','Source Han Serif SC',Georgia,'Times New Roman','Songti SC','STSong','SimSun',serif`
  - `--font-mono: 'JetBrains Mono','Fira Code',Consolas,'PingFang SC','Microsoft YaHei',...`
- 圆角：`--radius-xs 4px / sm 6px / md 8px / lg 12px / xl 16px / 2xl 20px / full 9999px`。
- 阴影（深色系硬编码！）：`--shadow-sm = 0 1px 3px rgba(0,0,0,0.3)`、`--shadow-md = 0 2px 8px rgba(0,0,0,0.3)`、`--shadow-card = var(--shadow-apple-soft)`。
- 动效：`--ease-standard = cubic-bezier(0.25,0.1,0.25,1.0)`（Material standard）、`--ease-spring = cubic-bezier(0.16,1,0.3,1)`、`--duration-fast 100ms / normal 200ms / slow 300ms / emphasis 500ms`。
- 空间：`--space-1 4px … --space-24 96px`，另有 Apple 系 `--space-apple-sm 12px / md 17px / lg 24px / xl 32px / section 80px`。

### 2.2 字号阶梯（桌面实测使用频次）
`96px(3) · 64px(1) · 40px(15) · 25px(19) · 20px(4) · 17px(37) · 16px(144) · 12.8px(62) · 12px(9)`

**问题**：96/64/40/25 为衬线标题阶；16px 承担了正文/按钮/标签/表单/导航**全部**角色（144 次），17px 与 16px 并存无明确语义区分。缺 28/32/36 中间阶，导致 H2(40) → H3(25) 跨度 60%。

> ⚠️ **修正**：12.8px **不是**散值，它是 `--fs-caption` 的取值（`styles/tokens/type-scale.css:21`），属已有九档阶梯的成员。真正的问题是 17px 与 16px 并存、以及 64px 只出现 1 次却占据一档。

### 2.3 字体实际承担者（桌面实测，按出现次数）
- `Inter` **216 处**（承载全部中文正文、按钮、表单、导航、页脚）
- `JetBrains Mono` **52 处**（eyebrow、编号 01/02、数据单位、图注、备案号）
- `Noto Serif SC` **32 处**（仅 h1/h2/h3 与少量 glyph）

**问题**：中文正文实际由拉丁字体 Inter 渲染 → 汉字回落系统字体（Windows 上常见 Microsoft YaHei / SimSun），与设计稿的 Noto Sans SC 不一致，且中西文基线、字重不匹配。`Noto Serif SC` 使用面过窄，未形成「宋体为骨」的体系。

### 2.4 色彩使用（桌面实测）
- 文字色：`#0f172a`(169) / `#334155`(94) / `#047857`(31) / `#ffffff`(5)
- 背景色：`#ffffff`(19) / `#f8fafc`(10) / `#047857`(4)
- `body`：`background: #f8fafc`，`color: #0f172a`

**问题**：仅 4 个文字色 → 色彩语言高度扁平，无品牌专属色；强调色只有一种 emerald，未建立「君臣佐使」式的色彩层级。

### 2.5 深色主题：工作正常，但令牌阶序在明暗间「颠倒」（已实测修正）
> ⚠️ 本节为修正版。初版曾误判为「深色完全不生效」，原因是测量时用 localStorage 注入，被 Zustand persist（`rmfood-theme-storage`，version 7，键为 `activeThemeId` / `mode`）覆盖。**勿再沿用旧结论。**

**实测结果（`colorScheme: dark`，1440×900）：**
| 属性 | 浅色 | 深色 |
|---|---|---|
| `html.className` | `""` | `dark` ✅ |
| `body` 背景 | `#f8fafc` | `#020617` ✅ |
| `body` 文字 | `#0f172a` | `#f1f5f9` ✅ |
| `--color-primary-300` | `#6ee7b7` | `#047857` |
| `--color-primary-500` | `#10b981` | `#34d399` |
| `--bg-canvas` | `#f8fafc` | `#020617` |
| `--color-neutral-900` | `#0f172a` | `#0f172a`（**未变**） |
| `--border-color` | `#e2e8f0` | `#64748b` |
| `--card-bg-solid` | `#ffffff` | `#0f172a` ✅ |

**真正的问题：令牌阶序在明暗间「镜像翻转」。**
- 浅色（`base.css:9-19`）：`50=#ecfdf5`（最浅）→ `950=#022c22`（最深）
- 深色（`dark.css:9-19`）：`50=#022c22`（最深）→ `950=#f0fdf4`（最浅）
- 即 `dark.css` 是 `base.css` 的**逐阶反转**，`--color-primary` 指向 `--color-primary-500`：浅色得到中绿 `#10b981`，深色得到**亮绿 `#34d399`**。
- 后果：任何以 `--color-primary` 作**填充背景**的组件，在深色下变成亮绿底 + 白字 → 对比度崩坏。语义令牌 `--color-primary-surface`（=`--color-primary-200`）在深色下指向 `#065f46` 才勉强可用，但全站并未统一走语义令牌。
- `--color-neutral-900` 在 `dark.css` 中未重定义（仍为 `#0f172a`），与「深色下 900 应为亮色」的直觉相反，易致深色背景上的深色文字。
- 结论：**深色模式不是没生效，而是语义层缺失**——直接用阶数令牌而非语义令牌，必然在明暗切换时出错。

### 2.6 令牌冲突
- `--color-error` 同时被定义为 `#E69F00`（Okabe-Ito 色盲友好橙）与 `#f87171`（Tailwind red-400）→ 后定义覆盖前定义，无障碍配色意图丢失。
- `--border-color = #FFFFFF`（深色值）与 `--shadow-apple-soft` 的 `rgba(0,0,0,0.3)`（深色阴影）混入浅色主题。
- 语义层与阶数层混用：`--color-primary`（阶数）与 `--color-primary-surface`（语义）并存，组件层各自取用，是 2.5 节深色问题的根因。

### 2.7 对比度
- 自动扫描未捕获到 <4.5:1 的正文对比度失败（因嵌套背景近似计算局限），但发现 `hp-cta` 面板内 `#0f172a` 深色文字叠在 `#047857` emerald 背景上（移动端实测 `contrast: 3.26`）→ **CTA 区文字对比度不足**。
- `#047857` 上的白字对比度约 5.24（勉强过 AA），但作为大面积品牌色偏「工具绿」。

### 2.8 版式与栅格
- 内容宽度：`max-w-6xl`（1152px）+ `px-6 / lg:px-8`，桌面 1440 视口下左右各留 144px。
- Hero 高度仅 682px（1440×900 视口下首屏下方即见下一区块标题），**首屏留白偏紧，未形成「呼吸感」**。
- 12 个区块中 6 个用 `.hp-section-alt` 交替背景，节奏为 A-B-A-B 机械交替。

### 2.9 动效
- `useReveal` hook（IntersectionObserver）+ `.hp-reveal / .hp-visible`，仅位移/透明度。
- **实测揭示计时：`HomePage.css:19` 的 320ms + `--ease-out`，位移 8px**（`about-motion.css:24` 的 700ms spring 只作用于 `/about-platform`，且 `.hp-section .hp-reveal` 特异性更高）。
- 问题不在「快」，而在**位移幅度与区块尺度失配**：320ms 配 8px 位移，对 1129/1459px 高的区块等于「闪一下」。
- 交错延迟封顶 120ms（`delay-1..6`），5 张卡片在 160ms 内全部落位，不构成叙事。
- `--ease-spring` 与 `--ease-elegant` **取值完全相同**（`base.css:437-438`），spring 名存实亡。
- **reduced-motion 实际存在**：`HomePage.css:451-456`（`.hp-reveal{transition:none}`）、`animations.css:381`、`useReveal.ts:24`（非 IO 降级）。问题是**不成体系**——`.hp-cta-primary/.hp-cta-outline:active`、`.hp-card:hover`、`hp-hero-motif-band` 均无统一降级点，散落 9 个文件。

### 2.9b 版式实测补充（中国美学专家核对）
- 节奏令牌已有三档：`--sect-roomy 120 / base 80 / compact 40`（`layout-composition.css:73-80`），产出区块缝 240/200/120/80/80/160，**最大/最小比仅 3.0**。
- `.hp-hero{padding-bottom:0}`（`layout-composition.css:40`）→ 天头 160 : 地脚 0，幕标「据」上无气口。
- 幕标单字 40px/opacity .34（`HomePage.css:446-455`）与章号 96px/opacity .14（`:565-580`）**重复表达章节序**。
- en/de 幕标编号为 `II/III/IV`，**缺 I**（`en-US/home.ts:37-39`）。
- 题头块宽度全为 704px（`layout-composition.css:484-487`），左轴存在 176/208/244 三根伪轴。
- 卡片阴影 `rgba(4,120,87,.08)` + `translateY(-2px)`（`HomePage.css:184`）是欧美 SaaS 的抬起语义。

### 2.10 内容与信息架构
- Hero 副标题 20px/Inter，一段 60+ 字长句，未拆分为可扫读的要点。
- `hp-overview`「平台入口」仅 5 个链接，高度 202px，信息密度极低，是**页面最弱区块**。
- `hp-interface` 3 张界面截图 + 12.8px 说明，说明文字过小（12.8px）。
- `hp-cta` 表单 7 个字段（姓名/邮箱/机构/电话/合作类型/意向说明/同意勾选），移动端 1597px 高，是**转化漏斗的断点**。
- 页脚 `sf-root` 520px，含 4 列导航 + 两段 12px 免责声明 + 备案号，法律信息与品牌信息未分层。

### 2.11 技术栈约束（实施必须遵守）
- React 18 + TypeScript + Vite + Tailwind（`tailwind.config` 存在）+ CSS 变量令牌体系。
- 首页 CSS 文件：`HomePage.css`(33KB)、`sections/data-foundation.css`、`capability-pillars.css`、`research-pipeline.css`、`algorithm-engines.css`、`interface.css`、`layout-composition.css`、`plate.css`、`graphics/home-graphics.css`、`hero-graphics.css`、`hero-signature.css`、`about*.css`。
- 已有 i18n（react-i18next，`pages.home.*`），三语：zh / en / de。
- 已有 `styles/tokens/type-scale.css`（九档字号阶梯，`--fs-*` / `--lh-*`）。
- 必须保持：可访问性（skip-link、aria-labelledby、44px 触控目标）、i18n 键不破坏、已有 SEO/预渲染不动。
- 禁止：引入付费字体 CDN（国内网络）；破坏现有 Tailwind 类；改动后端/路由；`@font-face` 新增字体文件。

### 2.12 更正记录（由专家核对后修正，后续专家勿再重复）
| 原简报说法 | 实测真相 | 依据 |
|---|---|---|
| 深色主题完全不生效 | **正常工作**（`html.dark`、`body=#020617`）；真实问题是**令牌阶序明暗镜像翻转** | §2.5 |
| 揭示动效 200ms 太快 | 实际 **320ms / 8px / `--ease-out`**；问题在位移与区块尺度失配 | `HomePage.css:19` |
| 无 reduced-motion | **存在**（3 处），但不成体系、散落 9 文件 | `HomePage.css:451-456`、`animations.css:381`、`useReveal.ts:24` |
| 12.8px 是散值 | 是 `--fs-caption` 的既有取值 | `type-scale.css:21` |
| `--ease-spring` 是弹簧曲线 | 与 `--ease-elegant` **取值相同**，名存实亡 | `base.css:437-438` |

---

## 三、设计要求（用户原话）

> 「组织全球顶级美学设计专家团队，结合中国美学对 http://localhost:3000/ 页面的 UI/UX 设计进行专业设计」

因此每位专家需回答：**如何把「中国美学」转译为可落地、可度量的设计决策**，而不是贴国风贴纸。

---

## 四、评审维度分工

| 专家 | 代号 | 维度 |
|---|---|---|
| 中国美学与设计哲学 | `east-aesthetic` | 气韵/留白/虚实/章法/印章/卷轴/金石/宋韵，转译为版式与节奏 |
| 字体与信息设计 | `typography` | 中英混排、宋黑体系、字号阶梯、字距行高、可读性 |
| 色彩与材质 | `color-material` | 品牌色系（青瓷/黛/赭/缃）、明暗主题、对比度、材质层次 |
| 空间与版式 | `spatial-layout` | 栅格、留白率、垂直节奏、首屏构图、区块序列 |
| 交互与动效 | `interaction-motion` | 动效曲线/时长、揭示节奏、表单转化、微交互、可访问性 |

---

## 五、交付格式（每位专家必须严格遵守）

输出 Markdown，**不超过 1200 字**，结构如下：

```
## 1. 核心判断（3–5 条，每条一句话，直指问题，必须引用 §2 的实测数据）
## 2. 设计立场（你的维度在「中国美学 + 分子科学」之间的取舍，1 段）
## 3. 具体方案（可落地的决策，必须含具体数值 / CSS 变量名 / 色值 / 字号 / 间距）
   - 每条给「现状 → 目标 → 依据」
## 4. P0 三件事（最高优先级，必须能在本轮实现）
## 5. 风险与禁止项
```

**硬性要求：**
1. 每条方案必须可映射到**具体 CSS 变量或文件**，不接受「更优雅」「更现代」这类无操作性的形容词。
2. 涉及色值必须给出 HEX + 用途 + 对比度（对白底/深底）。
3. 涉及字号必须给出 px 值与使用场景，并说明与现有 `96/64/40/25/20/17/16/12.8/12` 阶梯的替换关系。
4. 若你认为某条实测结论有误，必须指出并说明依据，不得沉默采纳。
5. 不得提出需要外部字体 CDN、需要改后端、需要重构路由的方案。

完成后把最终 Markdown 作为你的回复正文返回（不要只写文件路径）。
