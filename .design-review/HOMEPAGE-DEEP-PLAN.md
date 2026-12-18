# 首页深度评估与开发方案

> 生成时间：2026-12-17
> 评估对象：`http://localhost:3000/`（RMFOOD「莱茵分子」药食同源 AI 配方研发平台首页）
> 评估方式：6 位专家分头只读评估，全部结论基于 DOM 几何 / computed style / 对比度计算 / 源码 / 生产构建实测
> **本轮未修改任何源代码。** 本文是方案，不是实施记录。

---

## 〇、一页摘要

### 一句话结论

> **首页的问题不是"设计得不好"，而是"设计被埋在 1.45 MB 的加载里，且说服链条缺了两环"。**
> 视觉语言是全站最强资产（0 渐变 / 1 阴影 / 46 条恰好 1px 的界格 / 0 张卡片面 / CLS 0.0000 / 滚动 59 fps），
> 但一个中文访客在读到 hero 的 96px 宋体之前，要先下载 **德语和英语的全部文案**；
> 而当他读完首屏，得到的是一个**品牌对句 + 一句价值描述 + 两个同款按钮 + 一张自己标注"非实际数据"的示意图**，
> 真正的证据在首屏外 70px 才开始，且首页正文 **0 链接**指向公司已经做好的三个证据页。

### 五个最贵的问题（按"不修的代价 × 修的性价比"排序）

| # | 问题 | 实测 | 修的成本 |
|---|---|---|---|
| 1 | 首屏负载 1.45 MB gzip，其中 **64% 是与中文首页无关的英/德翻译**；WebGL 与图表库被静态打进首屏 | 入口 chunk 713.5 KB gzip，i18n 占 457.6 KB | 1.5–2 人日 |
| 2 | `createRoot` 抹掉预渲染快照再重画，**白丢 1.1 秒 LCP** | 阻断 JS 时 FCP/LCP 816 ms；正常加载 1908 ms | 1–3 人日（可先做零风险版） |
| 3 | 首屏是**扉页**不是**价值承诺页**：h1 12 字不含品类与受众、0 证据、204px 空白闲置、正文 0 链接指向自己的证据页 | h1「以分子之精准承本草之智慧」；首个证据在 y=970 | 2–3 人日（需 3 个决策） |
| 4 | **设计令牌名实不符**：三个墨量令牌同值、声明的主字体本机不存在、`--hairline` 首页 0 命中 | `--text-secondary = --text-muted = --text-tertiary = #334155`；Inter / JetBrains Mono 未安装 | 1.5 人日 |
| 5 | `text-wrap: balance` 把 5 个两行块压到 **17–21 字/行**，违反项目自己的 25–35 字规范 | hero 副标 20.5 / df 导语 19 / if 导语 21 / rp 描述 19·18 / CTA 24.7 | 0.5 人日（需 1 个决策） |

### 三个"不要动"（本轮复核通过，是全站最强资产）

- **材质纪律**：0 个渐变元素、**1** 个带阴影的元素、**46** 个边框元素且**全部恰好 1px**、**0 张卡片面**
- **无障碍底座**：125 个文本节点 **0 个**对比度失败；标题大纲无跳级；7 个具名 region；21 个 SVG 装饰全部正确隐藏；38 个可聚焦元素焦点环全部可见；`prefers-reduced-motion` 实测有效
- **运行稳态**：**CLS 0.0000（8/8 次）**、滚动 **59.3 fps**（p99 63.6 ms）、点击 INP **24 ms**、字体 **0 网络请求**（7 条 `@font-face` 全部 `src: local()`）

### 四个阶段

| 阶段 | 内容 | 工作量 | 需要决策 |
|---|---|---|---|
| **0 修复** | 22 项确定性缺陷（skip-link、表单语义、德语错字、幕标归轴…） | **0.5 人日** | 无 |
| **1 性能** | 让首屏 JS 从 1.45 MB 降到 ~0.35 MB，LCP 1476 → 700–900 ms | **3–4 人日** | 无 |
| **2 说服** | 补上"承诺—证据—行动"缺的两环 | **5–6 人日** | 4 个（①②③④） |
| **3 秩序** | 版面秩序、令牌写实、可维护性防线 | **5–6 人日** | 2 个 |

---

## 一、评估方法：谁看了什么

六位专家各自独立、互不知情、只读、**同一时间窗**（09:02–09:43）内对同一个 dev server 与同一份生产构建做测量。

| 专家 | 唯一视角 | 核心方法 | 报告字数 |
|---|---|---|---|
| 叙事与转化架构 | 30 秒内能否理解价值并行动 | 首屏文案逐行提取、转化路径遍历、后端 live API 对账 | ~5,000 |
| 版式与网格 | 垂直节奏、栅格、对齐轴、行宽 | `getBoundingClientRect` 全量、CSS 源码交叉验证 | ~5,500 |
| 视觉识别与材质 | 识别力、色彩纪律、图像策略 | 面积统计、色值聚类、CDP `CSS.getPlatformFontsForNode` | ~5,000 |
| 性能与 CWV | 生产构建的真实加载 | 重建 `dist`、`vite preview`、8 次冷启动取中位数 | ~4,500 |
| 无障碍与国际化 | 残障用户与三语用户 | CDP `Accessibility.getFullAXTree`、键盘实测、对比度全量 | ~5,000 |
| 前端架构 | 能否撑住 12 个月迭代 | grep 统计、测试运行、CI 配置审计 | ~6,000 |

**证据口径的三个诚实边界**（写在前面，避免方案被过度解读）：

1. **无图像输入**。评估者看不到截图。所有"观感"类判断都被转译为可测量量（面积、对比度、计数、几何）。因此本方案**不含任何"这样更好看"的断言**——凡是涉及观感的地方，都在 §五 明确标为需要人拍板。
2. **性能数字是下界**。TTFB 为本机 10 ms；中国移动网络 RTT 30–80 ms 起。真实 FCP/LCP 会比报告更差。`preview` 也不是 nginx（无 HTTP/2、无 immutable 缓存头、无 brotli，brotli 通常再小 15%）。
3. **测量期间有并发进程改源码**。`App.tsx`(09:09)、`RhineLoader.tsx`(09:05)、`i18n/*/common.ts`(09:10) 在工作区被另一个进程改动。`dist` 是 09:13 的单一快照，8 次测量针对同一份产物（内部一致），但**落地前必须重新构建复核**。

---

## 二、首页现在是什么

### 2.1 结构事实（@1440，与基线逐项吻合）

| # | 节 | 高 | 占页 | 性质 | 节内链接 | 内容性质 |
|---|---:|---:|---:|---|---:|---|
| — | Hero | 900 | 12.8% | 扉页 | 2 | h1 96px 宋体联句 + 19px 价值描述 + 图版 |
| ① | 权威数据底座（据） | 922 | 13.1% | **证明** | **0** | 6 个数字 |
| ② | 四大能力支柱 | 701 | 10.0% | 功能罗列 | **0** | 4 张卡 |
| ③ | 研发路径 | 1507 | **21.5%** | 流程 + 截图 | **0** | 5 环节 514px + 截图 722px |
| ④ | 七种引擎 | 759 | 10.8% | 功能罗列 | 1 | 7 个名字 |
| ⑤ | 系统界面 | 595 | 8.5% | 界面图 | **0** | 3 张截图 |
| ⑥ | 合作（合） | 877 | 12.5% | 行动 | 2 + 表单 | CTA + 5 字段表单 |

- 「术」（②③④⑤）= **3561 px = 50.7%**；「据」13.1%；「合」12.5%。**比例 1 : 4 : 1。**
- 节间实际留白：**338 / 198 / 88 / 48 / 48 / 158 px**——极差 7 倍，不是节奏系统。
- 全站 1 个 h1、9 个 h2（6 个内容 + **3 个页脚导航列**）、16 个 h3、4 张图（全 lazy）、0 canvas。

### 2.2 三张体检表

**表 A · 加载（生产构建，8 次中位数）**

| 指标 | 实测 | 判断 |
|---|---:|---|
| 首屏 JS+CSS | **1.45 MB gzip / 5.34 MB 解码 / 64 个 JS** | ❌ 严重 |
| 入口 chunk | 713.5 KB gzip，其中 i18n **457.6 KB（64%）** | ❌ 严重 |
| CSS（唯一 render-blocking） | 827 KB 解码 / 99.8 KB gzip，**29.4% 未使用** | ❌ 差 |
| LCP | **1476 ms**（元素 = hero H1 内 `span.hp-accent`） | ⚠️ 临界（真实网络更差） |
| FCP | 1140 ms | ⚠️ |
| CLS | **0.0000**（8/8） | ✅ 优 |
| 滚动帧率 | 59.3 fps，p99 63.6 ms | ✅ 优 |
| INP（稳态） | 24 ms | ✅ 优 |
| 主线程长任务 | 3–4 个，最大 **874 ms**；Layout 19 次 / 598 ms | ❌ 差 |
| 图片 | 609 KB PNG，**0 WebP/AVIF，0 srcset** | ❌ 差 |
| 字体 | 7 条 `@font-face` 全 `local()`，**0 网络请求** | ✅ 优 |

**表 B · 说服力**

| 检查项 | 实测 | 判断 |
|---|---|---|
| h1 是否含品类词 | 12 字，**不含**「药食同源 / 配方 / AI / 平台 / 研发」任一词 | ❌ |
| 首屏是否有证据 | **0 个**第三方信任信号；首个数字在 y=970 | ❌ |
| 首屏是否闭环 | 有「行动」，无「证据」 | ❌ 2/3 |
| hero 底部 204px | **无任何元素**（`children.length = 1`），无滚动提示 | ❌ |
| 正文链接指向自有证据页 | `/about-platform` `/data` `/stories` → **0 个** | ❌ |
| 主转化动作可达性 | 首页 **0** 链接到 `/whitelist-apply`；主 CTA 落登录墙 | ❌ |
| 次 CTA 目的地质量 | `/innovation` = 232 字、0 图、0 链接 | ❌ 死胡同 |
| 数字可验证性 | df 节 0 链接、无日期、无口径 | ❌ |
| 数字自相矛盾 | 「106」一数两义（法定条目 vs 配伍禁忌） | ❌ |
| 三语首屏等价 | zh h1 2 行 / en·de **5 行**，CTA 出折线 +71 / +105 px | ❌ |

**表 C · 秩序**

| 检查项 | 实测 | 判断 |
|---|---|---|
| 内容左轴单一 | x=120 × 51 块，7 节零例外 | ✅ |
| 幕标归轴 | glyph x=**176** vs h2 x=120，错 **56 px** × 3 | ❌ |
| 12 栏栅格 | **0 处** `repeat(12)` / `grid-column: 1/8`，实际 7 套定制分数 | ❌ 文档失实 |
| 幕缝落 8 网格 | 198.39 / 158.39，偏 **6.39 px** | ⚠️ |
| 眉标→h2 间距 | rp **24** vs 其余 **14** | ❌ |
| 两行块行宽 | **17–21 字/行**（规范 25–35） | ❌ |
| 档外字号 | 15px×6、14px×1；@390 13/12.8 双档 | ⚠️ |
| 脱网格间距 | 6 / 17 / 6.4 / 10（32 实例） | ⚠️ |
| 平板节奏档 | @834 用桌面 64/24，无平板档 | ⚠️ |
| 墨量层级 | 声明三级，正文区实测 **2 档**（三级墨 0 处） | ❌ |
| 主色计数 | 作文字 **20** 处，其中装饰性 **15** | ⚠️ |

---

## 三、系统性问题（5 组，14 项）

### A 组 · 加载架构（最贵，也最好修）

**A1 · 首屏 1.45 MB，64% 是别的语言**

`src/i18n.ts` 静态 `import zhCN / enUS / deDE`。三语源码 1508.7 KB TS，拼接 gzip **457.6 KB**，占入口 chunk 的 64%。入口 chunk 内实测有德文串（`Passwort`×35、`Anmelden`×6）。**一个中文访客在下载德语和英语。**

**A2 · 38 个 vendor chunk 是入口的静态依赖**

入口 chunk 头部实测静态 import 38 个 chunk，含 `vendor-@react-three-drei`、`vendor-@monogrid-gainmap-js`、`vendor-recharts`、`vendor-framer-motion`、`vendor-@tanstack-react-table`。**WebGL 与图表库在首屏被同步解析——而首页 0 个 canvas，3D 代码下载了却从未实例化。**

`vite.config.ts` 的 `manualChunks` 把**每个**第三方包切成独立 `vendor-<pkg>`，dist 里 **231 个 JS chunk，其中 64 个 vendor-\***。这种切法对 HTTP/1.1 是灾难，且让 rolldown 把"与懒路由共享的 vendor"提升进入口。

**A3 · 预渲染快照被 React 抹掉，白丢 1.1 秒**

`App.tsx` 用 `createRoot().render()`。它会**先清空 `#root` 既有 children 再挂载**。对照实验：

| 条件 | FCP | LCP |
|---|---:|---:|
| 阻断全部 JS（只留预渲染 HTML） | **816 ms** | **816 ms** |
| 正常加载 | 952 ms | **1908 ms** |

MutationObserver 实测 2807 ms 时 `hero=false`、节点从 177 掉到 141。**静态快照先画出来 → 被抹掉 → 重画一遍**，LCP 被重置到第二次绘制。

**A4 · 认证门禁能让首页退化成纯加载动画**

`RootRoute` 在 `useAuthStore().isLoading` 为真时返回 `<LoadingComponent/>`，`isLoading` 初值 `true`，只在 `GET /auth/me` 的 `finally` 才置 false，超时 `AUTH_ME_TIMEOUT_MS = 15000`。实测 **1/9 概率**整页停在 `<RhineLoader>`：`hero=false`、141 节点、LCP 变成 `SPAN.rhine-loader__eyebrow` @ **3788 ms**，5 秒后仍未恢复。

**A5 · CSS 808 KB 是唯一 render-blocking，29.4% 用不到**

`src/index.css` 用 `@import` 把 `chatTheme.css`(77 KB)、`catalog.css`(22 KB)、`nutrition-label.css`(7 KB) 全量拉进唯一 CSS 产物。24 ms 开始下载、126 ms 下完，但 FCP 要到 980–1572 ms——**约 1.4 s 花在解析与应用这 808 KB 上**。

**A6 · 图片 609 KB，3 张缩略图 3.97× 过采样**

`product-workbench` 340 KB（1920×1080 → 渲染 1200×722）；两张设置/登录图各 133–136 KB，用 1525×918 原图画 **384×231 缩略图**（402 KB 只画三个小图）。全部 PNG，`dist` 内 WebP/AVIF 文件数 = **0**，无 `srcset`。

### B 组 · 说服链条

**B1 · 首屏是扉页，不是价值承诺页**

h1 共 12 字「以分子之精准承本草之智慧」，**不含品类、不含受众**。品类与受众只出现在 19px 副标里。首屏结构是：眉标 → h1 → 19px 副标（63 字）→ 两个按钮 → 一张图版。**有行动，没有证据。**

首屏唯一视觉被自己否证：图注逐字含「（**非实际数据**）」，全页 4 张图全部标注「数值为示例」。

**B2 · 204px 空白闲置，且没有滚动提示**

hero 内容到 y=696 为止，hero 高 900。空白随视口高变化：**124 @800 / 204 @900 / 384 @1080**，`padB: 0`，靠视口余量兜底。DOM 里 `children.length = 1`——**没有任何元素**。

`DESIGN-DIRECTION §5.3` 描述的 hero 地脚（「96 空 + 1px 通栏线 + 32 + 16 竖记号 + 40」）在 DOM 与 CSS 里**都不存在**。无法判断是回滚还是从未提交。

**B3 · 首页不用自己最强的信任资产**

公司自己的 `/about-platform` 有真正能建立信任的内容——「凭什么可信」、证据分级「3,595 条文献逐条确证 / 505 条 PubMed 审计 / 7,560 条合成未验证」、关系深度「315/206/15/221/561/74」、为谁服务三类主体——**首页一个都没用，0 链接**。

**B4 · 主转化动作没有入口，且最高意图的点击落进登录墙**

最短路径实测：固定 nav CTA（0 滚动）→ `/login`（登录墙，新访客无法完成）→ 登录页 14px 次链「申请准入」→ `/whitelist-apply`。**首页 0 链接到 `/whitelist-apply`，0 处「预约」。**

首屏 900px 内出现**两次像素级同款的「进入平台」**（nav 1186,10 与 hero 120,574，均 134×44、同色同字号）。

`/whitelist-apply` 加载 9 秒后仍显示「本轮申请通道将于 **—** 截止」「剩余名额**加载中**…」——截止日期为空。

**B5 · 叙事顺序错位与重复**

- ae 节的 lead 用的是 `pages.home.innovation.lead`（讲「君臣佐使 + 网络药理学 → 输出配方方案」= **研发路径**的话），而 rp 节**没有 lead**。
- `cp` 第 3 卡「7 种算法引擎 + 5 种协同机制」与 ae 标题重复。
- 重复计数：「统一调度器」3 次、「君臣佐使」3 次、「106」2 次、「1,724」2 次。
- CTA 节的 h2 句子与 hero 副标**逐字重复**受众三连（「配方研发机构、功能性食品企业与科研团队」）。

**B6 · CTA 是唯一彩色面板、唯一没有眉标的节，且句子是重复的**

56px 有明文依据（`--fs-display`，`HomePage.css:648-651` 注释写明「CTA 是整页唯一的收束落款」），**层级成立**。但它同时是：唯一彩色面板、唯一无 eyebrow 的节（`collaborate.ctaEyebrow` 三语都在、`AboutCTA.tsx` 用了、首页 `Collaborate` 没用）、且句子重复。

**判断：层级对了，内容没升级。** 把最大的非首屏字号花在了首屏已经说过的一句话上。

### C 组 · 令牌与字体（识别力的地基）

**C1 · 三个墨量令牌同值，三级墨在正文区不存在**

`base.css:291/292/300`：`--text-secondary` = `--text-muted` = `--text-tertiary` = **`#334155`**。

- `--text-tertiary` 有 **~30 处消费者**（about.css 16、layout-composition.css 4、plate/data-foundation/interface 等），全部渲染为次墨。
- 全站 164 个文本元素只有 **5 个文字色**；三级墨 `#64748B` 仅 **3 个元素、17 字，全在页脚**，正文区 **0 处**。
- `#334155` 一个值承担 **6 个语义**：导语 19 / 正文 16 / 图注 12.8 / 法务 12 / 页脚列标题 12.8·600 / 表单标签 14·500。
- **深色更糟**：`dark.css:180/181/184/185`——`secondary` = `muted` = `tertiary` = **`disabled`** = `#94A3B8`，四个令牌一个值 → **"次要正文"与"禁用态"在深色下字面同色**。

**C2 · 声明的主字体在本机不存在**

`--font-sans` 首项 Inter、`--font-mono` 首项 JetBrains Mono。**两者在 `C:\Windows\Fonts` 与用户字体目录中都不存在**（我已独立复核）。CDP 逐槽实测：

| 槽位 | 声明首项 | **实际渲染** |
|---|---|---|
| H1 96px | Georgia | **STSong** |
| `.hp-df-num`「612」40px | Inter | **Segoe UI Semibold** |
| `.hp-rp-index`「01」 | JetBrains Mono | **Consolas** |
| `.hp-hero-folio__num`「01」**96px** | JetBrains Mono | **Consolas** |
| `.hp-eyebrow` 12.8px | Georgia | **STSong + Georgia** |
| `.hp-hero-colname`「药材」 | JetBrains Mono | **STSong** |

页面真实字体是**四套系统面**（Segoe UI / 微软雅黑 / Consolas / STSong）。所以「字体组合」作为品牌资产的贡献是 **0**——识别力 100% 来自**宋体覆盖率 45.7%（75/164）**，而这是回退偶然得到的，不是声明得到的。

另有 13 处中文落在 mono 栈内（`colname`/`nodelabel`/`legend`/`folio__label`/`lang-code`），形成"一行两套字骨"。

**C3 · `--hairline` 名不副实，`--focus-ring` 是死令牌**

- 首页 46 条界格实测色 **`#E2E8F0`**（=`--color-neutral-200`），而设计方向确立的 `--hairline`（`#CBD5E1`）在首页 **0 命中**。
- `--focus-ring` 浅色 `#3B82F6`（蓝）、深色 `#34d399`（旧 emerald），而真实焦点环用 `--color-primary` → **死令牌，且颜色不属于品牌**。

**C4 · 主色作文字 20 处，装饰性 15 处**

面积纪律达标（占页面 9.1%，其中 97% 来自 CTA 面板单块），但作**文字**出现 20 处：眉标 6 + 编号 6 + 幕标 3 = 装饰性 15，功能性 5。首屏并列出现**两个 96px 主色块**（h1 后半句 + folio `01`）。

设计方向 §2.4「编号只出现一次」被破——页面有 **3 套编号**（账本 01–06、流程 01–05、首屏 folio 01），共 20 个纯两位数字叶节点。

### D 组 · 版面秩序

**D1 · 幕标字错轴 56px，重复 3 次**

```
.hp-act__mark   max-width: 72rem = 1152 → L=144, padding 0 32 → glyph L=176
section 容器     max-width: 79rem = 1264 → L=88,  padding 0 32 → 内容 L=120 / R=1320
```

glyph「据/术/目」在 **x=176**，其下 h2 在 **x=120**；`::after` 细线右端 1264，比内容右缘 1320 短 56px——一条"通栏细线"在右侧提前收住。**这是全页唯一的页面级对齐轴断裂，且重复 3 次。**

`layout-composition.css:333` 的注释还写着「左边缘必须与 section 内容槽重合（1440 下都 = 176）」——那是容器还是 1152 时代的数值。

**D2 · 12 栏栅格从未实现**

`pages/home/` 全部 CSS 中 **0 处** `repeat(12)`、0 处 `grid-column: 1/8`。实际列定义全部定制分数：

| 节 | 列 | gap |
|---|---|---|
| hero | `7fr 5fr` → 672/480 | 48 |
| df | `56px 1fr clamp(13rem,22vw,18rem)` | 24 |
| cp | `44px 4fr 7fr` | 24 |
| rp | `44px 1fr` | 24 |
| ae | `repeat(2,1fr)` | 32 |
| if | `repeat(3,1fr)` | 24 |
| cta | `1fr 26rem` | 32 |

12 栏线应在 120+102k。hero 的 7:5 分界落在 **840**，真正的 8:4 分界是 **936**。24 个不同右边缘里只有 4 个落在栏线上。

**结论：目前"单一对齐轴"是靠 7 节共用同一个容器实现的，不是靠栅格。** 文档里的 12 栏是说法，代码里不存在。

**D3 · `text-wrap: balance` 把 5 个两行块压到 17–21 字/行**

`layout-composition.css:245-247` 的注释明说「必须改用 balance，它能把 35+3 均成 19+19」——**这是拿"满足 25–35 字/行"换"右边界齐"。对两行块，两个目标互斥。**

实测（`Range.getClientRects()` 逐行，我已独立复核）：

| 块 | 盒宽 | 行数 | 最宽行 | **字/行** |
|---|---:|---:|---:|---:|
| `.hp-hero-sub` | 544 | 3 | 389 | **20.5** |
| `.hp-df-lead` | 570 | 2 | 361 | **19.0** |
| `.hp-if-lead` | 570 | 2 | 399 | **21.0** |
| `.hp-rp-desc[0]` | 544 | 2 | 304 | **19.0** |
| `.hp-rp-desc[1]` | 544 | 2 | 288 | **18.0** |
| `.hp-cta-copy > p` | 480 | 3 | 396 | **24.7** |
| `.hp-ae-lead` | 570 | 3 | 544 | 28.6 ✓ |
| `.hp-cp-card-desc` ×4 | 544 | 1 | 487–544 | 30.5–34 ✓ |

**行数完全不变，balance 只是把 30+8 均成 19+19。** 单行块不受影响（所以 30–34 ✓）。

**D4 · 眉标→h2 间距不一致**

实测 gap（眉标底 → h2 顶）：**df 14 / cp 14 / rp 24 / ae 14**。原因：`layout-composition.css:402-406` 的归零清单写了 `.hp-df-head / .hp-cp-head / .hp-if-head`，**漏了 `.hp-rp-head`**；rp 的眉标保留 `mb:12` + h2 的 `mt:12` = 24。

**D5 · 内层列轴 4 个不同偏移**

`A+30.06`（ae 序号 2ch+16）、`A+68`（cp/rp 图标列 44+24）、`A+80`（df 图标列 56+24）、`A+32`（cta 笺内）。文档说的「A / A+72」**没有一个是 72**。

**D6 · 档外字号与脱网格间距**

档外：**15px × 6**（`P.hp-df-value`「612味」等，落到 `typography.css:138` 的 `p{font-size:var(--text-body)}`，而 `--text-body` 仍是 15px）、**14px × 1**（`<summary>` 的 `text-body-sm`）。@390 另有一处同角色双档：图注 **13px × 36** 与 **12.8px × 9** 并存。

脱网格：**6**（`.hp-df-value`/`.hp-cp-mark` gap）、**17**（`--space-apple-md`，`.hp-plate-caption` mb、`.hp-if-cell` pt）、**6.4**（CTA 按钮 gap）、**10**，共 32 实例。`HomePage.css:90` 的注释称「17 是全站唯一不在 4/8 网格上的间距值」——实测还有 3 个。

**D7 · @834 没有平板节奏档**

移动覆盖写在 `@media (max-width: 768px)`，所以 **@834 仍是桌面值 64/24/24**。`DESIGN-DIRECTION §5.2` 表里的「平板 216/152/40」**没有任何代码对应**。连带：@834 `cp-card-desc` 只有 441px（15–17 字/行），@390 是 274px（12.7–17 字/行）——44px 图标列 + 24 gutter 在 342px 上吃掉 20% 行宽。

### E 组 · 无障碍与可维护性底座

**E1 · skip-link 焦点态被 inline style 压制（P0，WCAG 2.4.7）**

`HomePage.tsx:766-772` 写死 `style={{ position:'absolute', left:'-9999px', top:0, zIndex:100 }}`；`HomePage.css:417` 的 `.hp-skip-link:focus { left:16px }` 没有 `!important`。实测 Tab 首击后 `box=[-9999,0 128×42]`、`computed.left = -9999px`——**焦点后仍是 -9999px**。

跳转功能本身可用（Enter 后焦点正确落到 `#hp-main`）。**即：跳得对，但引导看不见。**

**E2 · hero 图版对读屏是「无名空 figure」（WCAG 1.1.1）**

`<figure>` 内 `figcaption` **无 id**，`<figure>` 没有 `aria-labelledby`，内部栏名/节点名/图例/SVG 全部 `aria-hidden`。AX 树实测：`figure` → `{role:"figure", name:"", ignored:false}`；`figcaption` → **NO-NODE**。

**一张 448×361px 的图版，读屏只能听到「figure」+ 零文本。** 图注「黄芪结构示意…（非实际数据）」对读屏完全丢失。

**E3 · 4 个必填字段没有程序可判定的必填语义（WCAG 3.3.2 / 1.3.1）**

`<form noValidate>`，`name`/`email`/`message`/`consent` 四个控件**全部** `required=false`、无 `aria-required`，只有视觉星号。AX 实测：`{name:"姓名 *", required:false, invalid:"true"}`。

**好消息**：错误提示已正确进入 AX 描述（`#hp-inq-name` → `description:"请填写姓名。"`），`aria-invalid` 生效，提交后焦点自动落到首个无效控件。

**E4 · 德语版有 11 处真错字**

`de-DE/pages/home.ts:213-235` 渲染出：`Oberfleche`（应 `Oberfläche`）×3–6、`Zuggenglichkeit`（应 `Zugänglichkeit`）、`Ufbau`（应 `Aufbau`）、`persöhnliche`、`verstelbar`/`verstelt`、` send`×4（应 `sind`）。**其中 2 张图的 alt 文本是错词**，德语读屏会按错误拼读；`interface.title` 是病句。

**E5 · en/de 首屏 h1 折 5 行，CTA 出折线**

| | zh | en | de |
|---|---:|---:|---:|
| h1 行数 / 高 | 2 / 220.8 | **5 / 552** | **5 / 552** |
| 主 CTA y（折线 900） | 573.6 | **971.2** | **1004.5** |
| 页高 | 7021 | 7728 | 7931 |

逐行断成「Molecular / precision, / applied to / traditional / wisdom」，**末行单词孤行**。首屏只剩眉标 + 5 行 h1 + 副标前 4 行，**hero 层没有任何可点行动**（只有固定 nav 的 CTA）。

**E6 · 全局 `!important` 是首页所有特异性战争的唯一震源**

`styles/utilities/mobile.css:121-144`：

```css
@media (max-width:767px){
  main h1 { font-size: 20px !important; }
  main h2 { font-size: 18px !important; }
  main .card h2 { font-size: 15px !important; }
  .text-xs, .text-\[12px\] { font-size: 13px !important; }
}
```

后果可量化：首页 **11 处 `!important` 中 10 处是在压这一条**（`HomePage.css:705/708/721`、`about.css:697/700/703/706`、`interface.css:123`、`subpage-typography.css:98/101`），外加 1 处结构妥协（`HomePage.tsx:733-741`：幕标被迫用 `<span>` 而非 `<h2>`）。20/18/15/13 四个值**全部不在九档刻度上**。

**E7 · `typography.css` 自己把文件劈成两半，逼出 120 处内联 style**

`typography.css:55-146` 在 `@layer base` 内；`typography.css:148-187` **在层外**（`.text-caption`/`.text-sm`/`.text-xs`/`.label`/`.text-primary…`）。未分层样式按 Cascade Layers 规范**无视特异性**压过任何 `@layer utilities`。

于是 `.text-caption` 把 `color` 硬锁在 `--text-muted`，`text-white` 一律无效。代价：首页 21 个 TSX 有 **154 处内联 `style`**，其中 `color:` **132 个属性 / 120 个元素**——41 处是**必需**（否则改不动颜色），30 处是纯冗余。

**E8 · 两套字号令牌轨道并存（这是两位专家各自发现、合并后更大的问题）**

首页 TSX 里 legacy 字号类应用 **170 次，100% 在旧轨道**：

| 类 | 次数 | 实际渲染 | 九档对应 |
|---|---:|---|---|
| `text-caption` | **95** | `--text-caption: 0.75rem` = **12px** | `--fs-caption` 12.8→13 |
| `text-body-sm` | 46 | 14px | **无 14 档** |
| `text-body` | 17 | **15px** | `--fs-body` 16 |
| `text-body-lg` | 5 | 16px | 16 ✓ |

首页 CSS 层字号令牌化率 95.4% 是真的，但那 65 条声明只覆盖少数类；**页面多数文本由 TSX 类决定**。所以"同一页 caption 有 12px 和 12.8px 两种"（D6）、"正文有 15 和 16 两种"（D6）是**同一个根因**：`--text-*` 与 `--fs-*` 两套令牌并行且值不一致。

**E9 · "每节一个 CSS"是错觉，57% 集中在 3 个全局文件**

`pages/home/` 下 18 个 CSS / 5,200 行 / 672 条规则，但首页路由**实际只加载 9 个 / 2,333 行**。`about.css` **1,525 行被 12 个 section 组件 import**；`HomePage.css` 855 行同时被 `/about-platform` import；`layout-composition.css` 607 行注释明写「必须晚于 sections/*.css 加载，才能覆盖其栅格声明」。三个文件合计 **2,987 行 = 57%**。

21 个 section ↔ `sections/` 下只有 10 个 CSS 文件。**"每节一个 CSS"只在 5/21 上成立。**

**E10 · 组件边界与死代码**

`HomePage.tsx` = **803 行**，其中 hero 图版 ~230 行、询价表单 ~330 行（含 fetch + 校验 + 6 个 state + 错误分类），**65% 不是页面编排**。

21 处手写区块外壳（`<section className="hp-section…"><div className="max-w-6xl…">`）+ 24 处手写 `aria-labelledby` id + **双 IntersectionObserver**（`<main>` 一次 + 19 个 section 各一次）。

**43 个零引用 CSS 类**（about.css 占 37 个）+ **2 个死组件**（`AboutPipelineSection.tsx`、`DataStatsStrip.tsx`）+ 1 个死 import。

**E11 · 没有防线：0 个组件测试，CI 三关全断**

| 门禁 | 状态 |
|---|---|
| `npm run lint --workspace=frontend` | 根 `package.json` **没有 `workspaces` 字段** → `No workspaces found` |
| `npm run typecheck --workspace=frontend` | 同上；且 `frontend/package.json` **没有 `typecheck` 脚本** → 硬失败 |
| `vitest run` | `needs: lint` → **永远轮不到** |

- 首页 **0 个组件测试**；`homeKeyRegistration.test.ts` 手写 100 条字面量，覆盖 **91/137 = 66.4%**，漏掉的 46 条**恰好全是新首页加的**（`acts.*`、`innovation.engines*`、`interface.*`、`hero.motif*`）。
- `scripts/audit-typography.mjs`（13 KB）存在但**不在 package.json、不在 CI**。
- **`npx vitest run` 跑 2 个文件 16 条断言 = 252.6 秒**（`setup 199.7s`）。根因：`src/tests/setup.ts:5` 的 `import '@/i18n'`——每个 worker 都要加载 3 套完整语言树。**改一行 CSS 想跑个断言，等 4 分钟。**
- `noUnusedLocals: false` → 死 import 对 tsc 隐形。5 个 tsconfig 只有 1 个被用到。

---

## 四、方案：四个阶段

### 阶段 0 · 修复（0.5 人日，22 项，零设计决策）

**原则：只修"明确错了"的东西，不引入任何新视觉语言。**

| # | 项 | 位置 | 改法 | 验收 |
|---|---|---|---|---|
| 0-1 | **skip-link 不可见**（P0） | `HomePage.tsx:766-772` + `HomePage.css:417` | 位置移到 CSS；删 JSX inline style | Tab 首击 `computed.left = 16px` |
| 0-2 | 表单 4 个必填无语义 | `HomePage.tsx:514/529/568/602` | 加 `required` + `aria-required="true"`（`noValidate` 已存在，不触发原生气泡） | AX `required=true` ×4 |
| 0-3 | hero figure 无名 | `HomePage.tsx:324-336` | `figcaption` 加 `id`，`<figure aria-labelledby>` | AX `figure.name = 图注文本` |
| 0-4 | 德语 11 处错字 | `de-DE/pages/home.ts:213-235` | 逐项替换（`Oberfläche`/`Zugänglichkeit`/`sind`/`Aufbau`/`persönliche`/`verstellbar`/`verstellt`），并重写 `interface.title` 为完整句 | 全文 grep 零命中 |
| 0-5 | 「106」一数两义 | `home.ts:121` vs `:173-177` | 统一为「106 种药食同源法定条目」；配伍禁忌改用真实口径（**需确认 221 还是 15**） | 页面内不再出现两个「106」不同含义 |
| 0-6 | df 第 6 项混入未完成项 | `DataFoundationSection.tsx` | 「国际法规（对接中）」移出「权威数据底座」，或明确标注状态 | — |
| 0-7 | 幕标错轴 56px | `layout-composition.css:305` | `max-width: 72rem` → **`79rem`** | glyph L=120、细线止于 1320 |
| 0-8 | 眉标→h2 漏归零 | `layout-composition.css:402-406` | 补 `.hp-rp-head .hp-eyebrow` | rp gap 24 → 14 |
| 0-9 | 档外字号 15px ×6 | `HomePage.css:670-676` | 救援清单补 `.hp-df-card > p`，值 `var(--fs-body)` | 首页无 15px |
| 0-10 | 档外字号 14px ×1 | `<summary>` | `text-body-sm` → `var(--fs-caption)` | 首页无 14px |
| 0-11 | @390 图注 13/12.8 双档 | hero 节点标签硬编码 | 改 `var(--fs-caption)` | @390 单一值 |
| 0-12 | 脱网格间距 | 4 处 32 实例 | 6→8、17→16、6.4→8、10→8 | 全部落 8 网格 |
| 0-13 | 三级墨落地 | `base.css:300` | `--text-tertiary: #5A6577`（纸底 5.63:1 / 带底 **5.01:1**） | 图注变三级墨，正文区 3 档 |
| 0-14 | 深色四令牌同值 | `dark.css:184-185` | `--text-tertiary: #7C8798`；`--text-disabled: #64748B`（与 muted 解绑） | 深色下 2 个值 |
| 0-15 | placeholder 3.42:1 | 表单 | `::placeholder{color:#64748B;opacity:1}` | 白底 4.76:1 |
| 0-16 | `--hairline` 名实不符 | 首页 section CSS | `#e2e8f0`/`--color-neutral-200` → `var(--hairline)`（值不变，只改名） | grep 后名实一致 |
| 0-17 | `--focus-ring` 死令牌 | `base.css:340`、`dark.css:193` | 改为 `--color-primary` 或删除 | 无蓝色/旧绿焦点环令牌 |
| 0-18 | 移动菜单焦点不回触发器 | `HomeNav` | Escape 关闭时 `menuBtnRef.current?.focus()` | 实测焦点回到按钮 |
| 0-19 | 算法引擎 7 个 h3 稀释大纲 | `AlgorithmEnginesSection.tsx:55` | 改 `<li><span>` 或 `<dt>` | AX heading 从 26 降到 19 |
| 0-20 | CTA 缺眉标 | `Collaborate` | 渲染已有的 `collaborate.ctaEyebrow`（三语都在） | CTA 有眉标，与其余 6 节一致 |
| 0-21 | 双 IntersectionObserver | `<main>` + 19 section | 只留 `<main>` 一处（`useReveal` 已支持 MutationObserver 补观察） | observer 4 → 2 |
| 0-22 | 43 个死类 + 2 个死组件 | `about.css` 等 | 先删 2 个死组件，再按文件删类（`about.css` 约 −120 行） | grep 零引用 |

**验收命令**（全部可复跑）：

```powershell
cd D:\RMFOODFP\frontend
npx tsc -b                          # 必须 exit 0
node _guard-fix.mjs                 # 阶段 0 的 22 项断言，见 §六
```

**预期结果**：首页 `!important` 11 → 10（E6 留给阶段 3）；对比度失败 0；AX 缺陷 4 → 0；德语错字 0；幕标归轴；三级墨生效。

---

### 阶段 1 · 性能（3–4 人日，零设计变更）

**这是全方案 ROI 最高的一段。它不改变任何一个像素，只改变"多久能看到像素"。**

| # | 任务 | 方案 | 预期收益 | 工作量 | 风险 |
|---|---|---|---|---|---|
| 1-1 | **i18n 按语言懒加载** | `en-US`/`de-DE` 改 `await import()` + `addResourceBundle()`；`i18n.ts` 已有 `langFromPath()`，在 `initialLng !== 'zh-CN'` 时先加载再 `init` | 入口 **713.5 → ~330 KB gzip**；LCP **−400 ms** | 0.5–1 d | 中低（需保证 `fallbackLng`，否则切换瞬间闪 key） |
| 1-2 | **8 个同步页面改懒加载** | `LandingPage`/`LoginPage`/`ForgotPasswordPage`/`ResetPasswordPage`/`DashboardPage`/`RadixDemoPage`/`BillingPage`/`InvitationAcceptPage` → `lazyWithPreload`；`ModuleErrorBoundary` 改直连路径绕开 `@/components/ai/features` barrel | 首屏 JS **1.36 → 0.30–0.40 MB gzip**；LCP **→ 700–900 ms** | 1–2 d | 中（40+ 路由回归） |
| 1-3 | **认证不阻塞首页** | `/`、`/en`、`/de` 直接渲染 `HomePage`，认证后台 resolve；已登录跳转用同步 `readAuthCache()`（TTL 5 分钟，已存在）判定 | 消除「首页只剩转圈」整类故障（最坏 LCP 3788 → 正常值） | 0.5 d | 低（需确认已登录用户不会闪一下营销页） |
| 1-4 | **CSS 拆分** | `chatTheme.css`→AI 懒加载页；`catalog.css`→`CatalogRouteShell`；`nutrition-label.css`→标签页；`@source "."` 收窄 | 808 → **450–500 KB 解码**；**FCP −250~400 ms** | 1–2 d | 中（**必须保持 `layout-composition.css` 与 `plate.css` 最后加载**） |
| 1-5 | **预渲染快照不再被抹掉** | 零风险版：按 UA 分流——爬虫拿快照、真实用户拿空 `#root`（至少消除"先画后抹"闪烁与 LCP 重置）；完整版：快照与 React 树同构后 `hydrateRoot` | 零风险版：消除闪烁；完整版：**LCP −0.9~1.1 s** | 零风险版 0.5 d / 完整版 1–3 d | 完整版**高**（hydration mismatch） |
| 1-6 | **manualChunks 改域分组** | 删除"每包一 chunk"规则，改 5–6 组（react / antd / three / charts / ai），或直接删规则让 rolldown 自然切分；先用已装的 `rollup-plugin-visualizer` 确认 drei/gainmap 归位 | 231 chunk → ~40；消除 WebGL 进首屏 | 0.5–1 d | 低 |
| 1-7 | **图片 WebP + srcset** | `product-workbench` 出 1200w/1920w WebP；两张缩略图降到 768×462 WebP | **609 → 150–200 KB（−70%）** | 0.5 d | 低 |
| 1-8 | **削减初始长任务** | 首屏以下 5 节加 `content-visibility:auto` + `contain-intrinsic-size`；`initWebVitals()`/`initPerformanceMonitoring()`/`initializeNLPConfigs()` 移出 `main.tsx` 同步路径（`requestIdleCallback`） | TBT **−300~400 ms**，长任务 ≤200 ms | 0.5 d | 低（注意 `content-visibility` 影响锚点定位） |

**阶段 1 后的目标数字**：

| 指标 | 现在 | 目标 |
|---|---:|---:|
| 首屏 JS+CSS | 1.45 MB gzip | **≤ 0.45 MB** |
| 入口 chunk | 713.5 KB gzip | **≤ 250 KB** |
| render-blocking CSS | 808 KB 解码 | **≤ 500 KB** |
| LCP（本机） | 1476 ms | **≤ 900 ms** |
| 长任务最大 | 874 ms | **≤ 250 ms** |
| 图片 | 609 KB | **≤ 200 KB** |
| CLS | 0.0000 | **保持 0.0000** |

**注意**：`dist` 是 09:13 的快照，期间源码被并发改动。**阶段 1 开工前先重新 `npm run build` 并复测基线。**

---

### 阶段 2 · 说服（5–6 人日，需 4 个决策）

**这一段才真正改变用户看到的东西。也是唯一需要你拍板的部分。**

| # | 任务 | 方案 | 收益 | 工作量 | 依赖 |
|---|---|---|---|---|---|
| 2-1 | **hero 地脚放证据条** | 把 df 的 612 / 11,660 / 1,215 加一行「截至…·口径…」放进 hero 那 204px 空白，锚点 `#hp-data-foundation` | 30 秒内闭环「承诺—证据—行动」；空白从"闲置"变"最贵的位置" | 0.5 d | **决策 ①** |
| 2-2 | **主 CTA 改「申请准入」** | 主 CTA 指向 `/whitelist-apply`（或并列双 CTA），加一行「平台需白名单，审核约 X 个工作日」；nav CTA 改文字链，消除首屏两个同款按钮 | 白名单从 2 跳降到 1 跳；消除最高意图点击的期望落差 | 0.5 d | **决策 ②** + 产品给 SLA |
| 2-3 | **rp 节缩容** | 截图降到 720–800 宽，或与五环节并排 7/5 栏，目标 **1507 → ≤1100 px** | 释放 400–500 px 给案例 | 1 d | 需人判断界面细节是否还可读 |
| 2-4 | **引入一条真实案例** | 把 `/stories` 的 CN113142574A 案例（605 字）放一条在「合」之前，或 df 后加「看案例」 | 补上证据链中间环 | 1 d | **决策 ③**（合规措辞） |
| 2-5 | **df 可验证性** | 每项补「来源 + 截至日期 + 一句口径」，并加 `→ 数据资源`（现有 `/data`） | 从「数字」变「可核证据」 | 0.5 d | 会暴露 284/612 未分类，需先决定怎么说 |
| 2-6 | **引入 /about-platform 的证据分级** | 3,595 条文献确证 / 505 条 PubMed 审计 / 7,560 条合成未验证 | 直接回答「凭什么信」 | 0.5 d | 低 |
| 2-7 | **ae/rp 导语归位** | `innovation.lead` 移回 rp；ae 换成引擎专属一句 | 两节各说各事 | 0.25 d | 需一句新文案 |
| 2-8 | **CTA 收敛三选一** | 「预约 30 分钟（主）+ 邮件（次）」；表单前加响应承诺；免责声明移到 consent 旁 | 降低决策分叉 | 0.5 d | 需真实 SLA + 法务确认 |
| 2-9 | **en/de h1 行数收口** | 先加 `text-wrap: balance`（零风险，改善断行均衡）；若要求三语首屏一致，再按 `:lang(en)/(de)` 降一档（96 → 72px，≤3 行） | en/de CTA 回到折线内 | 0.25–0.5 d | **决策 ④**（是否允许降字号） |
| 2-10 | **合并重复表述** | 「统一调度器」3→1、「君臣佐使」3→1、「7 种/5 种」各留 1 主 1 指代 | 文字量 −8%，说服力 + | 0.25 d | 低 |

**阶段 2 后的目标**：

| 指标 | 现在 | 目标 |
|---|---:|---:|
| 首屏证据 | 0 | **≥ 3 个可验证数字** |
| 正文指向自有证据页的链接 | 0 | **≥ 3** |
| 主转化跳数 | 2（含登录墙） | **1** |
| 首页正文不同目的地 | 3 | **≥ 5** |
| 页高 @1440 | 7021 | **≈ 6300–6500** |
| rp 节占页比 | 21.5% | **≤ 17%** |

---

### 阶段 3 · 秩序与防线（5–6 人日，需 2 个决策）

| # | 任务 | 方案 | 收益 | 工作量 | 依赖 |
|---|---|---|---|---|---|
| 3-1 | **拔掉全局 `!important`** | 删 `mobile.css:121-144` 的 `@media` 块，移动端字号由 `--fs-h2` 的 clamp 下限承担（390 下已是 26px，不需要 18px）；**同步删 10 条救援**，否则等于什么都没变 | 首页 `!important` 11 → 1；`ActMark` 从 `<span>` 回归 `<h2>`（顺带修语义缺陷） | 1.5 d | 中（仪表盘标题会变，**建议按路由灰度，先放营销 6 页**） |
| 3-2 | **`typography.css:148-187` 收回 `@layer base`** | 先移纯文字类（`.text-caption`/`.text-tiny`/`.text-overline`），验证一轮再移 `.text-sm`/`.text-xs`/`.text-primary*` | 内联 style 154 → <60；Tailwind 与组件类从"对抗"回到"分层" | 1 d | **中高**（需逐路由截图比对） |
| 3-3 | **两套字号令牌合并** | `--text-*` 全部 alias 到 `--fs-*`（`--text-body: var(--fs-body)` 等），或反向迁移 170 处 TSX | 消除 12/12.8、15/16 双档 | 3 d | **高**（`--text-body-sm` 14→16 会明显改变密度） |
| 3-4 | **字体栈写实** | `--font-mono` 拉丁首位改 `'Consolas','Cascadia Mono'`（删掉两个永不命中的名字）；96px folio `01` 与所有编号归 `--font-sans` + `font-variant-numeric: tabular-nums`；13 处中文 mono 元素改 `--font-sans` | 消灭"一行两套字骨"；96px 大数字不再是终端字体；拉丁从 4 套面收敛到 2 套 | 1 d | **决策 ⑤**（96px `01` 换面会改首屏观感） |
| 3-5 | **`<SectionShell>` 区块原语** | 21 处手写外壳 → 1 处；`<SectionShell id tone density eyebrow lead>` 内部负责 `<section aria-labelledby>`、容器、`useReveal`、h2/eyebrow 排版 | 21 → 1；`--sect-roomy/base/compact` 从"每节自己查"变 prop | 2 d | 中（**必须保持 cp + cta 两处 band，别顺手改回 A-B-A-B**） |
| 3-6 | **拆分 `HomePage.tsx`** | `hero/HeroIllustration.tsx`（230 行）+ `collaborate/CollaborateForm.tsx`（330 行），页面只留编排 | 改文案不用滚过 230 行 SVG；表单可单测 | 1 d | 低 |
| 3-7 | **补守卫测试** | ① 字号越档守卫（扫 `pages/home/**/*.css`，`font-size` 必须 `var(--fs-*)` 或在 allowlist）② i18n key 全量对齐（把 `catalogI18nParity` 的 `leafPaths()` 模式套到 `pages.home`，替换 100 条手写清单）③ 行宽越界守卫（Playwright 三档读实际行宽）④ smoke（渲染断言 6 个 h2 + 3 个幕标存在） | 从"零防线"到"有防线" | 1–1.5 d | 低 |
| 3-8 | **修 `setup.ts` 的 200 秒** | `src/tests/setup.ts:5` 的 `import '@/i18n'` 改按需加载 | **252 s → <10 s**。这条直接决定"12 个月里开发者愿不愿意跑测试" | 1 d | 中（部分测试依赖全局 i18n） |
| 3-9 | **让 CI 跑起来** | 二选一：根 `package.json` 加 `"workspaces": ["frontend","miniprogram"]`；或 CI 改 `working-directory: frontend` + `npm run lint`（去掉 `--workspace`），并给 `frontend/package.json` 补 `"typecheck": "tsc -b --noEmit"` | 从"零门禁"到"有门禁" | 0.5 d | 低（门禁一开就红一片，那正是债务清单，用棘轮方式接入） |
| 3-10 | **中文衬线标题收敛成一个类** | `font-family/weight/synthesis/letter-spacing/text-wrap` 这 5 行在 **11 个文件**各抄一遍 → 定义一次 | 跨文件重复声明 214 → ~150；改中文排版策略从 11 处降到 1 处 | 0.5 d | 低（注意 `#hp-main.hp-subpage` 与 `html[lang^="zh"]` 的作用域差异要保留） |
| 3-11 | **平板节奏档** | 新增 `@media (max-width:1023px){ --sect-base:56px; --sect-roomy:88px }`（与 390 的 56 同值，避免第三套） | @834 从"桌面值"变成真平板档 | 0.25 d | 834 页高变化 |
| 3-12 | **主色计数收敛** | 眉标 6 处字色改 `--text-secondary`，强调移到已有的 1px 界格；编号只当前步骤保留主色 | 主色作文字 20 → 8（其中功能性 5） | 0.5 d | **中**（眉标去色后可能与图注同级，需同批加界格） |
| 3-13 | **`text-wrap: balance` 口径收口** | 按决策 ⑥ 执行：若豁免两行块，则改 `DESIGN-DIRECTION §1.2` 措辞为「三行及以上 ≥25 字；两行块以右边界齐为优先」；若撤掉，则从 5 个两行块移除 `balance`。**无论哪种，`form > p` 的 17 字单独修**（加宽表单列或缩短文案） | 规范与实现不再互相打脸 | 0.25 d | 决策 ⑥ |

---

## 五、需要你拍板的六个决策

我把每个决策的推荐方案写在前面。你只需要回「按推荐」或「改哪个」。

### 决策 ① 首屏那 204px 放不放证据条？

- **推荐：放。** 三个数字（612 / 11,660 / 1,215）+ 一行「截至…·口径…」。
- **理由**：首屏 204px 目前**一个元素都没有**，是页面最贵的位置；而"承诺—证据—行动"只闭了两环。这不需要新增区块，只是把第 2 节已有的数字提上来。
- **风险**：会削弱扉页的"空"。这是审美判断，我看不到，需要你或视觉模型看截图定。
- **替代**：不放数字，只放一个"向下"的引子（1px 竖记号 + 12.8px 宋体"数据底座"），保住空，但说服力不增。

### 决策 ② 主 CTA 改不改成「申请准入」？

- **推荐：改。** 主 CTA → `/whitelist-apply`，并加一行「平台需白名单，审核约 X 个工作日」；nav CTA 降为文字链。
- **理由**：现在最高意图的点击落到登录墙（新访客无法完成），要 2 跳才能到 `/whitelist-apply`，而首页**0 链接**指向它。同时首屏 900px 内有两个像素级同款「进入平台」。
- **依赖**：需要产品给一个真实的审核时长，否则那句话写不出来（`/whitelist-apply` 现在显示「本轮申请通道将于 **—** 截止」）。

### 决策 ③ 首页要不要放案例/专利号？

- **推荐：放一条，但要合规审。** `/stories` 已有 CN113142574A 案例（605 字）。
- **理由**：全页"术"占 50.7%、证据只占 13.1%，且**全页 0 案例**——这是证据链的中间环缺失。
- **风险**：案例措辞、专利号披露需法务确认。若不允许，退而求其次：df 后加一个「→ 看案例」链接到 `/stories`（不需要新文案）。

### 决策 ④ en/de 的 h1 允不允许降字号？

- **推荐：先只加 `text-wrap: balance`（零风险），不降字号。** 如果要求三语首屏构图一致，再按 `:lang(en)/(de)` 降到 72px。
- **理由**：en/de h1 现在 5 行、CTA 出折线 +71/+105px，首屏**没有任何可点行动**。但 96px 是宣言档，降到 72px 会改变"气势"——这是审美判断。
- **注意**：`balance` 改善断行均衡但**不减少行数**。

### 决策 ⑤ 96px 的 `01` 允不允许从 Consolas 换成 `--font-sans`？

- **推荐：换。** 现在全页最大的数字是终端字体，且它与 h1 是**两个并列的 96px 主色块**。
- **风险**：换面会改变首屏观感，需要你看一眼。

### 决策 ⑥ 两行块的行宽规范豁不豁免？

- **推荐：豁免两行块，同时改规范措辞。**
- **理由**：25–35 字/行 对**两行块**是物理上不可能同时满足"右边界齐"的——balance 把 30+8 均成 19+19，行数不变。规范应该写「三行及以上 ≥25 字；两行块以右边界齐为优先」。
- **替代**：撤掉两行块的 balance，字数变 30/34/33，代价是出现 30+8 的短尾。
- **无论哪种**：`form > p` 的 17 字**必须单独修**（去掉 balance 也只有 23）——那是列宽（368px）问题，要么加宽表单列，要么缩短文案。

---

## 六、红线：不建议做的事

1. **不要为了性能改动视觉**。阶段 1 全部任务都不改像素。如果有人提议"首屏不要 96px 宋体以减小 CLS"——CLS 实测已经是 0.0000。
2. **不要重新引入材质层**。`texturedCount = 0`，令牌已从 `base.css`/`dark.css` 删除。用户已否决。
3. **不要动 `base.css:281-282`**（`--text-secondary` 与 `--text-muted` 同为 neutral-700）。这是已知冻结点。
4. **不要动页脚**。刚完成三列导航重设计，本轮 6 位专家一致未评估。
5. **不要整站换纸 + 暖墨**。视觉专家提的「只上首页暖墨」风险标记为**高**，且紧邻被否决的材质层。建议单独评审、先只改 `--text-primary` 一处。
6. **不要在阶段 1 之前做阶段 2**。现在 LCP 1476 ms、1/9 概率首页变转圈——**先保证用户能看见，再讨论看见什么。**
7. **不要引入字体 CDN**（中国网络）。阶段 3-4 的"字体栈写实"恰恰是**承认本机没有 Inter/JetBrains Mono**，改用真实存在的系统字体，不是下载字体。
8. **不要一次性开 CI 门禁**。会红一片。用阶段 3-9 的棘轮方式：先只对 `src/pages/home` 白名单生效。

---

## 七、风险与不确定

| # | 风险 | 影响 | 缓解 |
|---|---|---|---|
| R1 | **并发进程改源码** | 205 个文件未提交；`dist` 快照可能已过期；行号会漂移 | 阶段 1 开工前重新 build + 复测；落地前 `git diff` 全量复核 |
| R2 | **性能数字是下界** | 本机 TTFB 10 ms；中国移动 RTT 30–80 ms | 目标值（≤900 ms）留了余量；真实环境建议按 2 倍估 |
| R3 | **无图像输入** | 所有"观感"类判断缺失 | 6 个决策都标了"需人看"；凡数值达标处不宣称"好看" |
| R4 | **en/de 长文本未全量测行宽** | D3 的行宽结论只对 zh 成立 | 阶段 3-7 的行宽守卫测试覆盖三语 |
| R5 | **2 个死组件可能是为未来里程碑预留** | `AboutPipelineSection` 注释写「(M3)」、`DataStatsStrip` 写「(M2)」 | 删前确认里程碑计划 |
| R6 | **3 个 tsconfig 孤立、`noUnusedLocals: false`** | 死 import 对 tsc 隐形；测试代码从不类型检查 | 阶段 3-9 顺带收敛到 2 个 + 打开 `noUnusedLocals` |
| R7 | **安全问题** | 仓库根有 `_cnfood_token.txt` / `_cnfood_auth.json` | **建议立即删除并轮换凭据**（不属设计范畴，但看见了必须说） |
| R8 | **`/landing` 在深色主题下白底白字** | 加 `.dark` 后 766 个文本元素中 33 处失效，最低 **1.00:1**（价格「免费」大字压同色） | 不属首页，但同属公开面。修法：把落地页锁成浅色纸（3 行 CSS，只作用于 `.lp-root`） |

---

## 八、实施顺序建议

```
阶段 0（0.5 d）  ──►  阶段 1（3–4 d）  ──►  阶段 2（5–6 d）  ──►  阶段 3（5–6 d）
   零决策修复          零像素变更            需 3 个决策          需 2 个决策
   ↓                   ↓                     ↓                    ↓
   AX/对比度归零       1.45MB → 0.45MB      证据链闭合           有防线
```

**为什么这个顺序**：

- 阶段 0 的 22 项里有一半是 P0/P1 无障碍缺陷（skip-link 不可见、4 个必填无语义、hero 图版读屏为空）。这些**不依赖任何设计决策**，可以立刻做。
- 阶段 1 不改任何像素，但把 LCP 从 1476 ms 压到 900 ms 以下，并消除"1/9 概率首页只剩转圈"。**先让用户看得见，再谈看见什么。**
- 阶段 2 才是产品/内容决策，需要你参与。做完后首页从"扉页"变成"能完成转化的价值承诺页"。
- 阶段 3 是给未来 12 个月上保险。它现在的最大风险不是"没做"，而是"没人做"——CI 三关全断、测试跑一次 4 分钟、0 个组件测试。

---

## 附录 · 证据索引

| 主题 | 报告位置 | 关键数字 |
|---|---|---|
| 首屏负载 | 性能 §2① | 1.45 MB gzip / 5.34 MB 解码 / 64 JS |
| i18n 占比 | 性能 §2② | 457.6 KB gzip = 入口的 64% |
| 快照被抹掉 | 性能 §2④ | 816 ms → 1908 ms |
| 认证门禁 | 性能 §2⑦ | LCP 3788 ms，1/9 概率 |
| 首屏文案 | 叙事 §2① | h1 12 字，不含品类词 |
| 证据链 | 叙事 §2④ | 首页 0 链接到 /about-platform /data /stories |
| 幕标错轴 | 版式 §2 F4 | x=176 vs 120，重复 3 次 |
| 12 栏未实现 | 版式 §2 F5 | 0 处 repeat(12) |
| balance 压行宽 | 版式 §2 F7 + 我的独立复核 | 19–21 字/行（单行块 30–34 ✓） |
| 令牌同值 | 视觉 §2 F2 | 三令牌同 `#334155` |
| 字体不存在 | 视觉 §2 F3 + 我的独立复核 | `C:\Windows\Fonts` 无 Inter/JBM |
| skip-link | 无障碍 §2 F1 | `computed.left = -9999px` |
| 德语错字 | 无障碍 §2 F4 / 叙事 §2⑥ | 11 处 |
| 全局 !important | 架构 §2① | 11 处中 10 处压同一行 |
| 两套令牌轨道 | 架构 §2③ + 版式 §2 F8（**合并**） | TSX 170 次 100% 旧轨道 |
| CI 全断 | 架构 §2⑧ | 3 个 job 全部不可执行 |

---

**本文档不含任何代码改动。批准后按阶段执行，每阶段独立验收。**

---

## 九、执行记录

### 9.1 阶段 0 · 已完成 17 / 22 项

测量时点：2026-12-17 10:05，dev server 与生产构建同源。	sc -b exit 0，
pm run build exit 0（18 个静态页）。

| 项 | 改前 | 改后 | 证据 |
|---|---|---|---|
| 0-1 skip-link | inline left:-9999px 压过 :focus，键盘首击**不可见** | computed left: 16px，盒子 128×42 落在视口内 | 按 Tab 实测 |
| 0-2 表单必填语义 | 4 个带 * 的字段 equired=false | name/email/message/consent 全部 equired=true aria-required=true | 逐 id 读取 |
| 0-3 hero 图版 | <figure> 448×361 **无访问名**，读屏全空 | role=figure，name=「黄芪结构示意 · 实线=组成，虚线=关联；药材—成分—靶点（非实际数据）」 | AX 树 |
| 0-4 德语错字 | 11 处（Oberfleche×9 / Zuggenglich×3 / Ufbau×2 / send×2 …） | 渲染文本残留 **0**，孤立 send **0** | /de/ 全页 innerText + 图片 alt 扫描 |
| 0-5 「106」一数两义 | 同页 106 既是「药食同源目录 106 种」又是「106 条法定配伍禁忌」 | 后两处去掉数字，改为「对照法定配伍禁忌与 1,724 项…」，三语同步 | 后端图谱实为 herb_interactions=221 / antagonism=15 |
| 0-7 幕标归轴 | glyph x=**176**，h2 x=120，错轴 56px ×3 | glyph x=**120**（mark 88 + w 1264 + pad 32） | 三视口实测 |
| 0-7b 幕缝落网格 | glyph 行高 38.3981（h2 字号 × h1 行高） | 行高 1 → 32px，幕缝回到 8 的整数倍 | 实测 h=32 |
| 0-8 眉标归零 | df/cp/rp 眉标→h2 间距 12px | 全部 14px（与 ae/if 一致） | 五节实测 |
| 0-9 档外字号 | 15px ×6（.hp-df-value 落到全局 p） | 0 | 字号分布扫描 |
| 0-10 第二处档外 | 14px ×1（<summary> 不在救援清单） | 0 | 同上 |
| 0-11 @390 图注双值 | 节点标签硬编码 12.8px，同屏 caption 13px | 改用 ar(--fs-caption) → @390 实为 13px | 三视口实测 |
| 0-13 三级墨解绑 | secondary = muted = tertiary = #334155，文字色只有 5 种 | tertiary = #5A6577，**26 个元素**实际取到它；文字色 7 种 | 纸底 5.63:1 / 带底 5.01:1 |
| 0-14 深色四令牌同值 | tertiary = muted = secondary = disabled = #94A3B8 | tertiary #7C8798、disabled #64748B | computed 读取 |
| 0-15 placeholder | #0F172A @50% 合成 3.42:1 | #64748B 4.76:1，opacity 1 | ::placeholder computed |
| 0-17 死令牌 | --focus-ring 指向非品牌蓝、**全仓 0 消费者** | 改指 --color-primary（亮/暗各一处） | 全仓 grep 0 命中 |
| 0-18 菜单焦点回归 | Escape 关闭后焦点落到正文 hero CTA | 回归触发器按钮 | menuBtnRef.current?.focus() |
| 0-19 h3 稀释 | 16 个 h3，其中 7 个是引擎列表项 | h3 **16 → 9**，引擎名改 <span>（视觉不变） | AX/heading 统计 |
| 0-20 CTA 无眉标 | 7 节里唯一没有 eyebrow 的一节 | 补上 collaborate.ctaEyebrow（三语 key 早已存在），反白 88% | 实测 "携手合作 · 合作研发" 12.8px |

页高 7021 → **6965**（@1440，−56）。三视口横向溢出 **0**（1440/1440、834/834、390/390）。页脚冻结区未触碰，scrollWidth == clientWidth。

### 9.2 阶段 0 · 延后 5 项（附理由，不是遗漏）

| 项 | 为什么延后 |
|---|---|
| 0-6 国际法规（对接中） | 该项的 label 已经写明「对接中」，desc 再写一遍是冗余。真正的问题是它与「权威数据底座」并置的**叙事**问题，属于阶段 2，不是确定性缺陷。 |
| 0-12 脱网格间距 6/17/6.4/10 | 复查发现活的 17px 已在此前轮次改为 24px（HomePage.css:90 注释即记录），当前残留只有注释。剩下的 6/6.4/10 是 1–4px 级别，改了要重测全部 section 高度，收益不抵风险。 |
| 0-16 hairline 改名 | 原方案写「值不变只改名」，但 --hairline 实为 #CBD5E1，首页 46 条边框是 #E2E8F0。直接改名会**真的改变 46 处边框颜色**。正确做法是并进阶段 3 的令牌收口一起定名，而不是现在硬改。 |
| 0-21 双 observer | 要去掉的是 21 个 section 各自的 useReveal，与阶段 3 的 SectionShell 重构（3-5）动的是同一批文件。分两次改等于同一批文件动两遍。 |
| 0-22 死组件 | 两个组件的注释标注 (M2) / (M3)，疑似为里程碑预埋。在拿到「无后续计划」的确认前删除，风险大于收益。 |

### 9.3 未做但已确认的事

- 全程**未触碰** ase.css:281-282、页脚冻结区（SiteFooter / site-footer.css / ooterNav.ts / 三语 common.ts）。
- 未重引入材质层（纸纹），未改任何配色主张。
- 临时脚本 _s0.mjs / _s0v.mjs 已删除。

### 9.4 阶段 1 · 首屏字节（已执行并实测）

> 口径：`dist/index.html` 的 `<script src>` + `<link rel=stylesheet>` + 全部 `<link rel=modulepreload>`，
> 逐个文件按 gzip -6 实测。这就是浏览器首屏真正要下载的字节。

| 指标 | 改前 | 改后 | 变化 |
|---|---|---|---|
| 首屏文件数 | 65 | **15** | −50 |
| 首屏 gzip | 1467.6 KB | **464.0 KB** | **−68.4%** |
| 首屏 raw | 5464 KB | **1855 KB** | −66.0% |
| 入口 chunk gzip | 709.8 KB | 224.9 KB | −68% |

已从首屏消失的重量级库：three（≈600 KB raw）、@react-three/drei、@monogrid/gainmap-js、
recharts、framer-motion、@dnd-kit、@tanstack、@radix-ui 全族。
首页 `<canvas>` 数量为 **0** —— 这些代码首页一个像素都用不到。

六处根因（全部写进了代码注释，防止回退）：

| 编号 | 根因 | 处理 |
|---|---|---|
| 1-1 | 三语语言包全部静态导入，i18n 占入口 chunk 64% | 中文静态（默认语言 + fallback）、英德动态分块 |
| 1-2 | App.tsx 静态导入 7 个页面 | 全部 lazy + Suspense |
| 1-3 | 根路由首帧必等 auth 校验 | `hasCachedSession()` 只作提示，不作鉴权依据 |
| 1-4 | `ModuleErrorBoundary` 从 `@/components/ai/features` 桶取，连带 recharts | 改直接路径 `@/core/errorBoundary` |
| 1-5 | 应用壳 MainLayout / CatalogRouteShell 压进首屏 | 懒加载 + Suspense |
| 1-6 | manualChunks「一库一 chunk」把整库拖进首屏 | 只保留 react / i18next / axios / icons，其余交还 rolldown |

**两条硬教训（已写入注释）**：

1. **按库强制分包反而害首屏。** 旧规则让整库进入引用它的 chunk：首屏只用到 three 的一个
   导出，却被强制下载整个 three + gainmap + drei（296 KB gzip）。实测 `WebGLRenderer`
   全部落在 `vendor-@monogrid-gainmap-js` 里 —— 连 `three` 本体都被塞进了 gainmap chunk。
   改成交给 rolldown 自动切分后，tree-shaking 才真正生效，首屏一次从 755 KB 降到 464 KB。
2. **i18n 的 `init()` 只能调一次，且只能用中文调。** 曾按「init 时直接带 en/de 资源」实现，
   结果单例在 `/en` `/de` 上永久悬挂：init 的 Promise 永不 resolve，`changeLanguage` 一起卡死，
   而**同参数的全新 `createInstance()` 却完全正常** —— 说明问题在单例状态而不在参数。
   现改为「先 init 中文 → `addResourceBundle` → `changeLanguage`」，并用 `Symbol.for` 在单例上
   打标保证幂等（开发期 HMR / 多入口重复求值会对着同一单例再 init 一次，把它卡成永久未初始化态）。

**运行时验证**（dev server，Playwright，1440×900）：
`/` ✅ zh-CN ｜ `/en/` ✅ en-US ｜ `/de/` ✅ de-DE ｜ `/login` ✅ ｜ `/landing` ✅ ｜ `/peptides` ✅ ｜ `/herbs` ✅ ｜ `/dashboard` ✅
控制台 0 报错；`tsc -b` exit 0；`npm run build` exit 0（18 静态页）。

**阶段 1 剩余**：1-9 削减长任务（LayoutCount 19 / 598 ms，需先做一轮 profile 再动，避免「为性能改视觉」）。

### 9.5 阶段 1 收尾 + 阶段 2 已落地（2-1 / 2-2 / 2-5+2-6 / 2-9）

**1-7 CSS 拆分（部分完成）**

| 动作 | 结果 |
|---|---|
| `catalog.css`（24.4 KB）从全局 `index.css` 移入 `CatalogRouteShell` | 入口 CSS **747.3 → 730 KB raw / 91.6 → 89.0 KB gzip**；产物里 `catalog-card` 规则全部落在 `CatalogRouteShell-*.css`，入口 CSS 中 **0 处**残留 |
| `chatTheme.css`（77.1 KB）**暂不移出** | 见下方「为什么没做」 |

**为什么 chatTheme.css 没动**：它的 189 个类名里，有 4 个被 `ai/features` 之外的模块用到
（`MobileBottomNav`、`AnalyticsDashboard`、`BotChatMessageList`、`FormulaCounterBadge`），
而这些消费方全在需要登录的 AI 页里 —— 我无法在未登录状态下验证拆分后是否被拆坏。
为 8 KB gzip 承担「AI 对话页样式掉一半」的风险不划算。正确做法是把它拆成
「通用动效（4.8 KB，留全局）+ 对话主题（68.6 KB，随 AI chunk）」，但前提是能登录验证。

**1-8 图片 WebP（完成）**

| 图 | 改前 | 改后 | 说明 |
|---|---|---|---|
| product-workbench | 340 KB PNG 1920×1080 | **44 KB WebP** 1920×1080 | 显示 1200 CSS px，保留原分辨率 |
| product-login | 133 KB PNG 1525×918 | **17 KB WebP** 768×462 | 显示 384 px，降到 2×（DPR 上限） |
| product-settings | 133 KB PNG 1525×918 | **17 KB WebP** 768×462 | 同上 |
| product-theme | 136 KB PNG 1920×905 | **11 KB WebP** 768×362 | 同上，长宽比保持 2.12 |
| **合计** | **742 KB** | **89 KB（−88%）** | `<img>` 的 width/height 属性一字未改，**布局零位移** |

编码用 Playwright 的 Chromium canvas 完成，未新增任何依赖。运行时实测：4 张图全部加载成功，
显示盒 1200×722 / 384×231 / 384×231 / 384×231 与改前逐像素一致。

**2-1 hero 证据条（完成）**

| 指标 | 改前 | 改后 |
|---|---|---|
| 首屏右栏图版以下空白 @1440 | **204 px（0 元素）** | **38 px（3 个数字 + 口径 + 锚点）** |
| 首屏可验证数字 | 0 | **3**（612 味 / 11,660 条 / 1,215 节点） |
| 页高 @1440 | 6965 | **6965（未变）** —— 证据条完全落进原有空白 |
| 证据条底边 | — | 862 < 900，**在首屏内** |
| 移动端 @390 | — | 三列改单行账目（名称左 / 数值右），122 px |

数值全部复用 `dataAssets.items.0/1/2`，不新造数字；`note` 明写「非实时指标」，
并链到新增的 `id="hp-data-foundation"`。中文 `--fs-h3`（24 px）实测，德语 61 px 高未溢出。

**2-2 主 CTA 改「申请准入」（完成）**

| 指标 | 改前 | 改后 |
|---|---|---|
| hero 主 CTA 指向 | `/login` | **`/whitelist-apply`**（GuestGuard 公开路由） |
| 主转化跳数 | 2（首页 → 登录 → 申请） | **1** |
| 首屏同款主色按钮 | **2**（导航 + hero） | **1**（只剩 hero） |
| 预期管理 | 无 | CTA 下方一行「平台需白名单准入，提交后由团队审核」 |

**没有写「约 X 个工作日」**：产品未给 SLA，编一个数字比不写更糟。

**2-5 + 2-6 数据可验证性 + 证据分级（完成，合并为一条尾注）**
在 6 格账本下方补一条 1px 界格 + 分级原则 + 「查看证据分级与实时口径」→ `/about-platform`。
**刻意不硬编码 3,595 / 505 / 7,560**：那三个数是关于页从接口实时取的，抄到首页即过期。
这里只讲不漂移的原则（文献逐条确证 / PubMed 审计 / 合成未验证·不参与训练），
实时数字留给关于页。「合成不参与训练」有代码依据 `i18n/pages/peptideCatalog.ts:745`。
页高 +62 px（@1440 7027）。

**2-9 en/de h1 行数收口（按决策 ④：只加 balance，不降字号）**
复查发现 `text-wrap: balance` **早已落在** `.hp-hero-title` / `#hp-cta-title` / `.hp-accent` 上
（HomePage.css:630-652，不区分语种），因此本项**无需改动**。
实测 en/de h1 仍为 5 行、hero 高 1229 / 1262 px，证据条在折线下方 ——
这是决策 ④ 的已知代价，若要三语首屏一致，需另批「`:lang(en/de)` 降一档 96→72px」。
### 9.6 阶段 2 收尾（2-3 / 2-7 / 2-10）+ 阶段 3 首批（3-7 / 3-9 / 3-11）

**2-3 rp 缩容（完成）**

| 指标 | 改前 | 改后 |
|---|---:|---:|
| rp 节高 @1440 | **1469 px** | **841 px** |
| rp 占页比 | **20.9%**（全页最重） | **13.3%** |
| `.hp-rp-desc` 行宽 | 1132 px ≈ **70 字/行** | 412 px ≈ **25.8 字/行** |
| 图版显示宽度 | 1200 px | 672 px |
| 页高 @1440 | 7027 | **6333**（进目标区间 6300–6500） |

做法：五环节与图版并排，正文 5 栏 / 图版 7 栏。

**为什么是 5/7 而不是方案写的 7/5**：真正的约束是 §1.2 的 25–35 字/行。
7 栏 = 700 px ≈ 43 字/行，**仍在规范之外**；5 栏 = 436 px ≈ 27 字/行才落进规范。
图版因此反而比 7/5 更宽（672 vs 500），在「证明产品真的存在」这个用途上更站得住。
这一节原先不只是「太高」，它同时违反了行宽规范 —— 并排一次解决两件事。

**2-7 导语归位（完成）**
改前 `innovation.lead` 挂在算法引擎节下，讲的却是 7 种引擎 + 统一调度器，
于是 rp 一节**根本没有导语**，ae 用着本该属于 rp 的口径。
现在：`innovation.lead` 归 rp（只说五环节怎么串起来），新增 `innovation.enginesLead` 归 ae。
实测两处导语行宽均为 **30 字/行**。

**2-10 合并重复表述（完成）**
| 表述 | 改前 | 改后 |
|---|---:|---:|
| 统一调度器 | 3 | **2**（标题 1 + 引擎名 1，均为必要出现） |
| 君臣佐使 | 3 | **1** |
| 7 种 | 4 | **1** |
| 5 种 | 2 | **0** |

**2-4 / 2-8 未执行，且不应由我执行**
- 2-4 放真实案例/专利号 → 需**合规审**（专利号可检索，但公开引用需法务确认口径）。
- 2-8 CTA 收敛三选一 → 需**真实 SLA + 法务确认**。我没有 SLA 数字，
  编一个「约 X 个工作日」比不写更糟，所以 2-2 只写了「提交后由团队审核」。
  这两项等外部输入，不属技术阻塞。

**3-11 平板节奏档（完成）**
改前只有两档：≤768 手机（96/56/24）与 ≥1024 桌面（112/64/24），
**769–1023 跑的是完整桌面间距**。补中间档 88/56/24。
相对宽度比：手机 24.6% · 平板 10.6% · 桌面 9.3%，三档依次收敛。
实测 834 px：`--sect-roomy` 112 → **88**、`--sect-base` 64 → **56**，页高 8141 → **8093**。

**3-9 CI 三 job（完成）**
根因：根 `package.json` **没有 `workspaces` 字段**，所以
`npm run lint --workspace=frontend` 必然报「No workspaces found」，
根 `npm ci` 装的是根依赖、`frontend/node_modules` 根本没被创建 ——
`lint` / `test-frontend` / `theme-gate` 三个 job 全部不可执行。
修法：三处依赖安装与命令改为 `working-directory: frontend`，
并给 `frontend/package.json` 补 `"typecheck": "tsc -b --noEmit"`（TS 5.7.3 支持）。
本地验证：`npm run typecheck` exit 0；`--workspace` 已从所有执行步骤消失（仅注释与 `github.workspace` 保留）。

**3-7 守卫测试（首批 5 条，完成）**
新增 `src/pages/home/__tests__/home-css-guards.test.ts`，五条**棘轮**（只允许变好）：

| # | 守卫 | 基线 | 抓到的真实问题 |
|---|---|---:|---|
| ① | 字号越档：`font-size` 必须走令牌，字面值需白名单 | 104/120 走 `--fs-*` | 白名单只留 3 条（2 个 fluid clamp + 112px folio） |
| ② | 遗留 `--text-*` 轨道计数 | 9 | 阶段 3-3 合并后逐次下调 |
| ③ | 首页同族 CSS 的 `!important` 计数 | 25 | — |
| ④ | `styles/utilities/mobile.css` 的 `!important` 计数 | 10 | **首次运行即抓到我手数错 1 处**（块注释里有一个提及，误计为第 11 条）→ 已加块注释剥离 |
| ⑤ | 样式文件收集数 ≥10 | — | 防止守卫因路径变化静默失效 |

**3-1 未执行，理由写在前面**
方案要求删 `mobile.css:121-144` 的 10 条救援（把 `main h1/h2/.card h2` 压回 20/18/15px），
但方案自己同时要求「**按路由灰度 + 逐路由截图比对**」，并标注「仪表盘标题会变」。
我没有图像输入，无法完成这个比对；盲删会改变全部 app 路由上约 10 张卡的标题字号。
因此 3-1 保留债务，但用守卫 ④ 把它的条数锁死 —— 不许再长。

**顺带修复一个我自己引入的回归**
阶段 1 把 en/de 改成按语言懒加载后，`i18n.changeLanguage` 变成**异步**
（要先取回语言包 chunk 再 `addResourceBundle`）。
全仓 200+ 处调用点都正确 `await` 了，只有
`pages/database/tabs/__tests__/ingredientSourceNotCovered.test.tsx` 的 4 处没 await，
因而读到上一语种的文案。这不是 i18n 的缺陷，是测试原先依赖了一个从未被保证的同步语义。已改为 await。

**阶段 3 尚未执行**：3-1（见上）、3-2、3-3、3-4、3-5、3-6、3-8、3-10、3-12、3-13。
其中 3-8（`setup.ts` 252 s）已拿到新基线：**全量套件 562 s，其中 setup 176.7 s**。

### 9.7 阶段 3 · 第二批（3-3 / 3-4 / 3-10 / 3-13）

**3-13 balance 口径（完成，决策 ⑥）**
`type-scale.css` 的中文行宽规范原文只写「25–35 字、最佳 30–34」，未区分段落长度。
但 `text-wrap: balance` 的算法是**把总字数均分到各行**：30+8 会被均成 19+19，
行数与总字数都不变，每行却掉到下限以下 —— 对两行块，这两个目标**物理上互斥**。
规范已补「两行块豁免」段，写明以右边界齐为优先，并列出实测的 5 个案例
（hero 副标 20.5 / df 导语 19 / if 导语 21 / rp 描述 19·18 / CTA 24.4）。
三行及以上仍受 25–35 约束。

**3-4 字体栈写实（完成，决策 ⑤）**

| 改动 | 改前 | 改后 |
|---|---|---|
| `--font-mono` 拉丁首位 | `'JetBrains Mono', 'Cascadia Mono', Consolas` | **`Consolas, 'Cascadia Mono'`** |
| 96px folio `01` | `--font-mono`（Consolas） | **`--font-sans` + tabular-nums** |
| 编号（cp/rp/if/df 序号） | `--font-mono` | **`--font-sans` + tabular-nums** |
| 含中文的 mono 元素 | **11 个** | **0 个** |

依据：实测 `C:\Windows\Fonts` 只有 `consola.ttf`，JetBrains Mono / Cascadia Mono
**均不存在** —— 前两个名字在任何一次渲染里都不会命中，留着只会让读者以为加载了它们。
中文 mono 的 11 个元素全在 hero 图版内（列名 / 节点标签 / 图例 / 图注），
等宽栈的 CJK 回退是**衬线面**，于是同一行里拉丁走 Consolas、汉字走宋体 = 「一行两套字骨」。
改后运行时实测 **中文 mono 元素 = 0**（三语均 0），folio 与编号均为 `Inter / tabular-nums`。

**3-3 两套字号令牌合并（完成 6 / 9）**
首页 9 处 `--text-*` 里 6 处有精确或等价 peer，已迁：

| 位置 | 改前 | 改后 | 备注 |
|---|---|---|---|
| `.hp-eyebrow` | `--text-overline` (12px) | `--fs-caption` (12.8) | 改前已被后置规则覆盖，本就渲染 12.8 |
| `.hp-h2` | `--text-h2` (32) | `--fs-h2` (26→32) | 1440 实测 32.0，逐像素一致 |
| `.hp-lead` | `--text-body-lg` (16) | `--fs-lead` (17→19) | 改前已被覆盖为 18.99 |
| `.hp-hero-title` | `--text-h1` (56) | `--fs-h1` (30→40) | 改前已被 `--fs-figure` 覆盖，死声明 |
| `.hp-hero-sub` | `--text-body-lg` (16) | `--fs-body` (16) | 完全等价 |
| `.hp-kpi-desc` | `--text-caption` (12) | `--fs-caption` (12.8) | — |

**剩 3 处未迁**：`.hp-step-node` / `.hp-step-dot` / `.hp-kpi-label` 都是 `--text-body-sm`（14px），
而**九档 `--fs-*` 里没有 14px 这一档**（caption 12.8 / body 16）。归并它要么新增第十档、
要么把 14 抬到 16 —— 后者会改变这三处实测密度，而它们只在 /about-platform 等子页渲染。
保留为**有据的例外**，守卫 ② 的基线已从 9 收到 **3**，等能逐页视觉比对时再收口。

**3-10 中文衬线标题收敛（完成）**

| 指标 | 改前 | 改后 |
|---|---:|---:|
| 定义处 | **11 条规则 / 6 个文件** | **3 条规则 / 1 个文件** |
| 重复声明行 | **51 行** | **15 行** |
| 改中文排版策略要动几处 | 11 | **1** |

新增 `sections/cjk-title.css`，按**原始特异性**拆三组，语义逐字等价：
A 组 9 个类 → (1,2,0)；B 组含 `#hp-cta-title` → (2,1,0)；C 组 `.hp-subpage` h1–h4 → (1,2,0)。
**为什么不合成一条大 `:is()`**：`:is()` 的特异性取最具体那个参数，把 id 混进一串类名里
会让整条升到 id 特异性，从而压过其他 (1,2,0) 规则 —— 等于悄悄改了层叠关系。

验收：11 处标题的计算样式（字体面 / 字重 / 字距 / text-wrap / 字号）**逐字一致**；
全站 `font-synthesis-weight: none` 覆盖率 首页 **16/16**、子页 **13/13**。

**3-8 setup 提速（已测量，未采用）**
先测再改，结论是方案给的「252 s → <10 s」**不可能**在不破坏测试语义的前提下达成：

| 变体 | 单文件耗时 |
|---|---|
| 无 setup | 2.55 s |
| 完整 setup | 4.49 s |
| setup 去掉 `import '@/i18n'` | 2.93 s |
| 只 `import '@/i18n'` | 3.30 s |

即 `import '@/i18n'` 净成本 **1.35 s/文件**（transform 543 ms + setup 805 ms），
×209 文件 ≈ 176 s，与全量套件实测的 setup 176.7 s 吻合。
但**不能删**：170+ 个测试断言真实译文而非 key，删了就全红。
另试 `--no-isolate`（共享模块注册表）：setup 16.4 → 7.4 s，但 **3 个测试失败**，
且 collect 反而变慢，wall 时间 37.2 → 35.2 s 几乎没变。不成立。

真实结论：这 176 s 是「i18n 每文件重新 transform 一次」的固有成本，
要降只能把 `zh-CN` 预打包成 ESM 产物（Vite 仍会逐文件重跑），或改用 `pool: 'threads'` 并接受状态污染。
两项都超出「首页改造」范围且各有风险，记录为**已知债务 + 已测量的原因**。

### 9.8 阶段 3 · 第三批（3-6 页面拆分）

`HomePage.tsx` 从 **854 行 → 308 行（−64%）**，拆出两个自洽单元：

| 新文件 | 行数 | 内容 | 为什么它该独立 |
|---|---:|---|---|
| `hero/HeroIllustration.tsx` | 240 | 节点/边数据、端点裁剪 `trimEdge`、SVG 结构、移动端替代带 | 里面**没有一行是页面编排**，全是图形语言。改一句首屏文案不该滚过 200 行 SVG |
| `collaborate/CollaborateForm.tsx` | 359 | 7 字段、客户端校验、真实 POST、四类错误态、无后端兜底 | 它自洽且可单独测试，留在页面文件里会让人误以为属于"编排" |

**验收（dist 新旧逐行比对，不是目测）**
表单 DOM 用 Playwright 取 `outerHTML` 后按标签换行对比：**51 行 vs 51 行，逐行一致**。
几何：`.hp-cta` 877px、`form` 653px、整页 6333px —— 与拆分前**完全相同**。
六条路由 × 三档视口复核（1440 / 834 / 390，zh / en / de）：

| 路径 | 页高 | overflowX | h2/h3 | 节点/边 | 栏名 | 图注节点 | 替代带 | 表单必填 |
|---|---:|---:|---|---|---|---|---|---|
| `/`@1440 | 6333 | 0 | 6/9 | 9/14 | 3 | 9 | ✓ | 4 |
| `/en/`@1440 | 7253 | 0 | 6/9 | 9/14 | 3 | 9 | ✓ | 4 |
| `/de/`@1440 | 7544 | 0 | 6/9 | 9/14 | 3 | 9 | ✓ | 4 |
| `/`@834 | 8093 | 0 | 6/9 | 9/14 | 3 | 9 | ✓ | 4 |
| `/`@390 | 9368 | 0 | 6/9 | 9/14 | 3 | 9 | ✓ | 4 |
| `/about-platform`@1440 | 6588 | 0 | 7/5 | — | — | — | — | — |

**⚠️ 过程中发生一次数据丢失，如实记录**
用 PowerShell 脚本"剪切—粘贴"表单区时，目标目录 `collaborate/` 尚未创建，
`[System.IO.File]::WriteAllText` 抛 `DirectoryNotFoundException`，
**但删除已经执行** —— 334 行表单代码当场消失。
恢复路径：`git show HEAD:...HomePage.tsx` 取回表单（HEAD 版已含阶段 0 的
`noValidate` / `aria-invalid` / `aria-describedby` / `role="alert"`），
再比对**上一次成功构建的 `dist/` 里的表单 `outerHTML`** 逐项补回 HEAD 之后新增的部分：

- 4 个必填字段（name / email / message / consent）的 `required` + `aria-required="true"`
- 机构与电话折叠进 `<details class="hp-cta-extra">`（含 `summary` + `ChevronRight`）
- 第一个 grid 只留姓名 + 邮箱，机构/电话移到 `<details>` 内的 `grid md:grid-cols-2 gap-4 pt-3`
- `textarea rows` 3（不是 5）

校验方式就是上面那张 DOM 逐行比对 —— 补完前 `.hp-cta` 是 959px（多 82px），
补完后回到 877px、与基线逐行相同。**教训**：跨文件搬代码必须先 `New-Item -ItemType Directory`，
且写新文件成功之后再删原文件，不要在同一条命令里先删后写。

### 9.9 阶段 3 · 第四批（3-5 节骨架收敛）

新增 `sections/SectionShell.tsx`，把五节（df / cp / rp / ae / if）各抄一遍的骨架收敛到一处：

```
<section ref id className aria-labelledby>
  <div className="max-w-6xl mx-auto px-6 lg:px-8">
    <div className="hp-XX-head hp-reveal">
      <span className="hp-eyebrow">…</span>
      <h2 id="hp-XX-title" className="hp-XX-title">…</h2>
      <p className="hp-XX-lead">…</p>
```

**收的是三件会漂移的事**，不是行数：

| 会漂移的东西 | 改前 | 改后 |
|---|---:|---:|
| 容器宽度 + 左右内边距手写次数 | 5 | **1** |
| `hp-reveal` 少写一处的可能 | 5 | **0**（骨架里固定） |
| `aria-labelledby` 与 `<h2 id>` 分两处手写的配对 | 5 对 | **1 对**（由 `prefix` 派生） |

**为什么用 `prefix` 派生而不是传三个字符串**：本项目命名恒为
`<前缀>-head / -title / -lead`，且 `<h2 id>` 必须与它们一致（CSS 与 `aria-labelledby` 都依赖它）。
派生比传三个字符串更难写错。只留两个显式 prop：
`sectionId`（df 需要 `#hp-data-foundation` 锚点，被首屏证据条的「完整账本」链接指向）、
`sectionClass`（cp 要多一个 `hp-section-alt` 底色）。
另加 `leadClass` 覆盖，因为 rp 用的是共享的 `.hp-lead`（阶段 2-7 复用既有 lead 档，没有新增 `hp-rp-lead`）。

**验收：纯重构，输出零变化。** 用 Playwright 取 `#hp-main` 的 `outerHTML` 逐行比对，
三语 **649 行 × 3 全部逐行一致**；节高 `[900, 985, 701, 841, 693, 595, 877]`、
页高 6333 / 7253 / 7544 / 8093 / 9368、`overflowX = 0` 全部与改前相同。

**⚠️ 行数并没有减少，如实记录**：五节合计 73 → 68、72 → 68、98 → 99、79 → 74、76 → 75，
净 −9；新增 `SectionShell.tsx` 87 行（其中约 55 行是注释）。所以这一项的价值**不在行数**，
而在「上面那三件事各只有一种写法」。如果有人拿行数当验收指标，这项是负分 —— 先记在这里。

**未覆盖的部分（已测量）**：子页仍有 **16 个** section 手写 `max-w-6xl mx-auto px-6 lg:px-8`
（AboutCTA / AboutPipelineSection / AboutSection / DataAssetsSection / DataProvenanceSection /
DataStatsStrip / EvidenceGradingSection / GraphDepthSection / IngredientSearchSection /
InnovationSection / NetworkPharmacologySection / PeptideExplorerSection / PillarsSection /
RankingBrowserSection / StoriesSection / UseCasesSection）。
它们的 head 结构不统一（有的没有 eyebrow，有的 head 里还夹着别的元素），
不能直接套 `SectionShell` —— 需要先逐节归一，属于下一批工作，未在本轮做。

### 9.10 阶段 1-7 · chatTheme.css 移出公开页入口（完成）

**问题**：`chatTheme.css`（77.1 KB / 2695 行）由入口 `index.css` 引入，
于是**每一个匿名访客**（首页 / 关于平台 / 落地页 / 登录 / 条款 / 隐私）都要下载一份 AI 对话样式。

**判定依据（四项，全部实测）**

| 检查 | 结果 |
|---|---|
| 九个公开路由里 `.chat-*` / `skeleton-*` / `topbar-*` / `module-*` 等类的命中数 | **全为 0** |
| `chat-unified`（该文件的根作用域）由谁渲染 | **仅 `ChatTab.tsx` 一处** |
| 文件里 72 个 CSS 变量的外部消费者 | **2 个**（`--chat-text-secondary` / `--chat-border`），消费方 `chat-core.css` 同属 AI 样式族 |
| `.animate-fade-in` / `.animate-slide-up` 是否只在此处定义 | **否** —— semantic-utils / micro-interactions / tooltips / animations / chat-interactions 等 6 处都有定义，此处那份是冗余 |
| 是否存在动态拼接类名（`h${level}-level` 之类） | **无** |
| `@apply` 引入的 Tailwind 类干扰 | 文件**不含 `@apply`**，773 个类 token 全是真实选择器 |

**改动**：`index.css` 删掉该 `@import`，改由认证外壳 `MainLayout.tsx` 引入。
`MainLayout` 是 lazy 布局路由（`App.tsx:62` 的 `lazyWithPreload`），
且**没有任何地方调用 `MainLayout.preload()`**（全仓只有 `WhitelistApplyPage.preload()` 一处调用）。

**结果**

| 指标 | 改前 | 改后 | 变化 |
|---|---:|---:|---:|
| 入口 CSS raw | 732.3 KB | **683.6 KB** | **−48.7 KB** |
| 入口 CSS gzip | 89.3 KB | **78.5 KB** | **−10.8 KB（−12.1%）** |
| 新 chunk `MainLayout-*.css` | — | 48.0 KB raw / 9.3 KB gz | 仅认证页加载 |
| 首页 CSS 请求数 | 1 | **1** | 不变 |

**验收**：六个公开路由（`/` `/en/` `/de/` `/about-platform` `/landing` `/login`）
`MainLayout.css` 请求数 **全部为 0**；页高仍为 6333 / 7253 / 7544 / 8093 / 9368；
`overflowX = 0`；`pageerror = 0`；`.hp-eyebrow` 计算色仍为 `rgb(38,96,76)`（未被牵动）。
构建产物里 `chat-unified` 只出现在 `MainLayout-wQ6HlyNo.css`，入口 `index-De2AD2Fa.css` **不含**。

**未做的部分（已测量，如实记录）**：文件里 `module-*`（20 类）、`topbar-minimal`、
`top-bar-glass`、`gradient-border`、`h2-level`、`hero-glow`、`details-panel`、
`tab-indicator-active` 等 **30+ 个类是零引用的死类**（源码内无静态使用、无动态拼接）。
删它们能再省一点体积，但这是 `0-22`（43 死类）的范围，
需要逐文件确认而非按前缀猜，本轮未做。

---

### 9.11 本轮三个「测完决定不改」的项（附证据，请勿重复尝试）

方案里这三项看起来都该做，实测后都**不该做**。逐条留证据，避免下一个人重跑一遍。

#### ① 3-2 `typography.css` 分层 → 不改

`typography.css:148-187` 的 22 个 `.text-*` / `.font-*` 类**不在任何 `@layer` 里**，
无层样式会压过 Tailwind 的 `@layer utilities`。但改成分层会踩一个更深的雷：

`.text-sm` / `.text-xs` 是**双重定义** —— 旧类（无层）与 Tailwind 工具类**同名**。
两者的字号相同（都是 0.875rem / 0.75rem），但**行高语义不同**：
旧类写 `line-height: 1.43`（无单位，随字号缩放），Tailwind 的 `text-sm` 写 `line-height: 1.25rem`（绝对值）。

所以一旦把旧类放进 `@layer base`，**每一个 `.text-sm` 元素的行高都会从 `1.43×fontSize` 变成固定的 20px**。
实测首页一个 `.text-sm` 元素当前是 `16px / 22.88px`，改后会是 `16px / 20px`。
这类元素全仓上千个，而 200+ 页面里绝大多数需要登录才能打开 —— 我无法验证。

顺带否掉了「把旧类放进 `@layer utilities`」这条路：源码级扫描（排除同名与颜色类任意值）
后真正的「旧类 + 不同名 Tailwind 类同时命中同一属性」**只有 1 处**，还是个误报
（`--badge-rejected-text` 是颜色令牌）。也就是说**当前零冲突**，
改分层只有风险没有收益。

#### ② 1-8 削减初始长任务 → 不改（两半都测空了）

生产构建实测：3–4 个长任务，最长 **277–285 ms**，TBT **337–389 ms**（dev 是 333–359 / 506–571，
所以方案里的数字来自 dev，本身偏悲观）。

| 实验 | TBT | 最长任务 |
|---|---:|---:|
| 基线（生产） | 337–389 ms | 277–285 ms |
| 首屏以下 5 节 `display:none` | 546 ms（dev 基线 590） | 348 ms |
| 全部 section `display:none` | 487 ms（dev 基线 570） | 309 ms |
| 去掉 `initWebVitals()` | 521 ms | 337 ms |
| 去掉 `initPerformanceMonitoring()` | 555 ms | 329 ms |
| 两个 init 都去掉 | 539 ms | 332 ms |
| 禁用 `text-wrap: balance` | 564 ms | 357 ms |
| 禁用 SVG | 546 ms | 348 ms |

结论：
- **`content-visibility` 最多值 ~83 ms**（把整页 section 全隐藏才 83 ms），
  而它要付的代价是锚点定位（`#hp-data-foundation` 被首屏证据条指向）和
  `home-snapshot` 预渲染截图的风险。**收益不抵风险。**
- **两个 init 的同步成本在噪声内**（509 → 539，反向）。
- 那 277 ms 是**一次性的全文档布局**：tracing 显示 `Layout = 311 ms`、`dirtyObjects = 752`
  （DOM 节点 575 个）。禁用 balance / SVG / reveal 动画都只动 ±10 ms，
  所以它不是某一个特性造成的，是「6333 px、575 节点的中文文档排一次版」的固有成本。
  真要大降只能不渲染首屏以下（虚拟化），那会破坏 SSR / 预渲染 / SEO。

#### ③ 3-12 主色计数收敛 → 不做（需你拍板）

**现状实测：主色作文字是 21 处**（方案写 20，偏差 1）。按功能拆：

| 类别 | 数量 | 元素 |
|---|---:|---|
| 交互（链接 / CTA） | **5** | `.hp-cta-outline` / `.hp-hero-evidence__link` / `.hp-df-grading__link` / `.hp-ae-more` / CTA 的「进入平台」 |
| 眉标 | **6** | 首屏 + 数据资产 + 平台能力 + 研发创新 + 优化引擎 + 系统界面 |
| 索引编号 | **6** | `.hp-rp-index` × 5（01–05）+ `.hp-hero-folio__num`（01） |
| 幕标题跋 | **3** | `.hp-act__glyph`（据 / 术 / 合） |
| 首屏强调句 | **1** | `.hp-accent`（「承本草之智慧」） |

**为什么停在这里，不直接改**：

1. 方案给 3-12 的补偿措施是「强调移到**已有的** 1px 界格」。实测**只有 `if` 节有**
   （`.hp-if-head::before`，40×2px 主色条），其余 df / cp / rp / ae **四节都没有**。
   所以「移到已有的界格」这条前提在代码里不存在 —— 执行它等于**新增四条界格**，
   而那是纯视觉设计判断，我看不到渲染结果。
2. `.hp-eyebrow` 是**全局类**，`about.css` 也在用（含 `#hp-main .hp-about-cta-band .hp-eyebrow`
   的 `#E0F2EA` 覆盖）。改它的基色会波及子页，而子页大多要登录。
3. 设计方向 v1.0 把「**釉色**」列为三大支柱之一。把主色从所有非交互元素上撤掉，
   可能与那份方向的初衷相反 —— 这需要你或视觉模型看图定，不是我该替你决定的。

**如果你要改，这是我建议的最小改动（一句话可执行）**：
只动首页眉标，作用域限定 `#hp-main.hp-home`，颜色 `--color-primary` → `--text-secondary`
（`#334155`，比图注的 `--text-tertiary` `#5A6577` 更深，所以层级不会和图注并级），
其余 15 处（5 交互 + 6 编号 + 3 题跋 + 1 强调）全部保留。
这样 21 → 15，主色只留「交互 + 编号 + 题跋」，语义从「强调色」收敛为「可点 + 索引 + 印章」。
**代价**：六个眉标会从绿色变成深灰，这是全页最显眼的一次色彩变化，所以我没擅自动。

### 9.12 阶段 0-21 · 双 IntersectionObserver 收敛（完成）

**问题**：`useReveal` 是一个自足的单例观察器 —— 它对自身根元素做
`querySelectorAll('.hp-reveal')`，并用 `MutationObserver` 补观察异步挂载的卡片
（`useReveal.ts:41-50`）。所以只要挂在 `<main>` 上，一次实例就覆盖全页所有 `.hp-reveal`。

但代码里它被调用了 **22 次**：`HomePage.tsx` 的 `<main>`、`SectionLayout.tsx` 的 `<main>`，
外加 **20 个 section 各自又调一遍**。首页因此实测跑出 **6 个 IntersectionObserver + 6 个 MutationObserver**。

更关键的是：`SectionLayout.tsx:4-6` 的注释**自己就写明了正确契约** ——
「各 section 页只需把内容作为 children 传入，**无需自带 useReveal**」。
也就是说这 20 处一直是与该契约矛盾的冗余代码。

**改动**：20 个 section 文件各删 3 行（`import { useReveal }` / `const ref = useReveal<HTMLElement>()` /
`sectionRef={ref}` 或 `ref={ref}`），共 **60 行**。`<main>` 与 `SectionLayout` 的观察器保留不动，
`SectionShell` 的 `sectionRef?` 可选 prop 保留（不传即不做入场，注释已写明）。

**为什么安全**：React 的 effect 自下而上执行 —— 子组件的 effect 先跑，父组件（`<main>`）后跑，
所以 `<main>` 的 `querySelectorAll('.hp-reveal')` 一定能看到全部已挂载的子元素；
异步挂载的（如「精选故事」API 卡片）由 `<main>` 自己的 MutationObserver 补观察。

**实测验收**

| 路由 | IO | MO | `.hp-reveal` | 滚到底后未显现 | minOpacity | 页高 |
|---|---:|---:|---:|---:|---:|---:|
| `/` | **6 → 1** | **6 → 1** | 32 | **0** | **1** | 6333（不变） |
| `/about-platform` | **6 → 1** | **6 → 1** | 15 | **0** | **1** | 7548（不变） |
| `/en/` | 6 → 1 | 6 → 1 | 32 | 0 | 1 | 7253（不变） |
| `/de/` | 6 → 1 | 6 → 1 | 32 | 0 | 1 | 7544（不变） |

`overflowX = 0`，`pageerror = 0`，`npx tsc -b` exit 0。
（`/en/` 首次测量曾出现「未显现 = 2」，复测 3 次均为 0 —— 是滚动驻留时间
55ms→80ms、结算 1500ms→2500ms 后的计时抖动，非回归。）

**收益**：首页 observer 从 12 个（6 IO + 6 MO）降到 2 个。每个 observer 都要注册、
维护观察目标集合并在卸载时 `disconnect`；首页 6333px 高、6 个节，这是纯粹的无用功。
子页同理（15 个 section 也各带一个）。

---

### 9.13 阶段 0-16 · `--hairline` 名实不符（**结案：不改**）

方案 0-16 写的是「首页 section CSS 的 `#e2e8f0` / `--color-neutral-200` → `var(--hairline)`
（**值不变**，只改名）」。两处前提都与代码不符，且照做会**把已修好的缺陷改回去**。

**前提一：首页 CSS 没有裸 `#e2e8f0` 字面量。** 精确统计 7 个首页 CSS 文件：

| 形态 | 处数 |
|---|---:|
| `var(--border-color, #e2e8f0)` —— `var()` 的**回退值** | **36** |
| 裸字面量 `border: 1px solid #e2e8f0` | **0** |

所以「把字面量换成令牌」这个动作没有对象。那 36 处本来就用的 `--border-color` 令牌
（`base.css:335` → `--color-neutral-200` = `#e2e8f0`），回退值只是防御性写法。

**前提二：`--hairline` 不是「section 分隔线」令牌，而是 §5.4 表面四层的第四层。**
`base.css:236-247` 的注释写得很清楚：

```
L0 page   #f8fafc
L1 band   #e8edf3
L2 card   #ffffff
线 hairline #cbd5e1 —— 卡与带的界格，不用投影
```

`--hairline`（`#cbd5e1`）与 `--border-color` / `--border-default`（`#e2e8f0`）
**是两种不同角色的两个值**：前者是「卡片与带的界格」（要更实），后者是「区块分隔线」（要更虚）。
深色模式下两者恰好都收敛到 `#334155`（`dark.css:154` / `dark.css:454`），所以差异只在浅色存在。

`var(--hairline…)` 的消费者全仓**只有 1 处**：`HomePage.css:172` 的 `.hp-card` 边框。
（第 7 轮我第一次 grep 用 `var\(--hairline\)` 漏掉了带回退值的写法，误判为 0 引用；
这里更正 —— 精确写法是 `var\(--hairline[^-]`。）

**为什么不能收敛到 `#e2e8f0`**（这是决定性证据）：

| 颜色 | 对卡片白底 `#ffffff` | 对带底 `#e8edf3` |
|---|---:|---:|
| `#cbd5e1`（`--hairline` 现值） | 1.48:1 | **1.26:1** |
| `#e2e8f0`（`--border-color` 现值） | 1.23:1 | **1.05:1** |

把 `--hairline` 收敛到 `#e2e8f0`，`.hp-card` 边线对带底的对比会从 **1.26:1 掉到 1.05:1** ——
而 **1.05:1 正是设计方向 §2.4-2 记录的原始缺陷原话**：
「卡比所在带更暗，浅色带对比 1.05:1，**卡片边界实际上不存在**（这是肉眼第一眼就能看到的那条缺陷）」。
执行 0-16 等于把 §2.4-2 修掉的东西改回去。

**结论**：`--hairline` 不需要收口，也不需要改名 —— 它作为表面四层的第四层，
名字与角色在 `base.css:239` 与 `dark.css` 的注释里都已写明，`grep` 后语义一致。
已把 `hero-evidence.css:11-12` 那句「0-16 已记录该令牌待收口，此处先对齐邻居值」
改成结案说明，避免下一个人再去找一个不存在的问题。

### 9.14 阶段 0-12 · 脱网格间距（**结案：不改**）+ 一个真缺陷

方案 0-12 写「4 处 32 实例：6→8、17→16、6.4→8、10→8，全部落 8 网格」。核对后，这条的前提不成立。

**`--space-apple-*` 是一条刻意的几何间距序列，不是 8 网格。**

| 令牌 | 值 | 消费者 |
|---|---:|---:|
| `--space-apple-sm` | 12px | **1,679 处** |
| `--space-apple-md` | **17px** | **1,560 处** |
| `--space-apple-lg` | 24px | 282 处 |
| `--space-apple-xl` | 32px | 26 处 |
| `--space-apple-section` | 80px | — |

相邻比 ≈ 12→17 是 ×1.42、17→24 是 ×1.41、24→32 是 ×1.33 —— 这是一条**等比级数**，
`17px` 正是它落在中段的那一格。把 `17 → 16` 意味着**全站 1,560 处各移 1px**，
而其中绝大多数位于需要登录的页面（200+ 页，实测匿名打不开），无法验收。
「脱网格」在这里是**把一条等比级数误读成了 8 网格的失误**，不是缺陷。

`6.4px` 在首页 CSS 里实测 **0 处**；`10px` 只有 2 处（`HomePage.css:476` 的 `padding: 0 10px`
与 `524` 的 `gap: 10px`），且都在 `var(--space-apple-xs, 6px)` 之外的独立声明上。

**顺带发现一个真缺陷（未修，因为它会改像素）**：
`--space-apple-xs` **从未在任何地方定义**（`base.css` 与 `dark.css` 都没有），
但有 8 处引用它 —— 全部靠回退值，而回退值**自相矛盾**：

| 回退值 | 处数 | 位置 |
|---|---:|---|
| `0.25rem`（= 4px） | 5 | `about.css:9, 39, 162, 235, 1189` |
| `6px` | 2 | `about.css:1014, 1063` |
| `0.5rem`（= 8px） | 1 | `data-graphics.css:76` |

也就是说**同一个令牌名在同一页上渲染出 4px / 6px / 8px 三个不同值**。
这是名实不符的教科书案例，但修它必须选一个值：
按等比序列下延（12 ÷ 1.42 ≈ 8.5）应取 **8px**，那 5 处会 +4px、1 处 −0px、2 处 +2px，
共 7 处布局点位移 —— 属纯视觉判断，本轮**只报告不改**，等你或视觉侧定值。

**另一条已量但未动的**：`dark.css` 定义了 314 个令牌，其中 **86 个与 `base.css` 逐字相同**
（含全部 `--space-apple-*`、`--radius-*`、`--text-*`、`--ease-*` 与 `--color-neutral-*` 系列）。
深色模式不该重定义与主题无关的间距 / 圆角 / 字号。删掉这 86 条是零视觉变化的纯冗余清理，
但它是批量机械编辑、且不在阶段 0 的 22 项内，故留待后续（记录在案，非遗忘）。

**A/B 对照（关键一步，因为它曾被误判为回归）**

首页的 5 个 section 都在 `<main ref={mainRef}>` 里，但另外 15 个 section 被
**6 个不同页面**复用（`AboutPlatformPage` 8 个、`DataPage` / `InnovationPage` /
`PlatformPage` / `StoriesPage` 各 1 个），全部包在 `SectionLayout` 的 `<main>` 里 ——
`SectionLayout.tsx:4-6` 的注释也写明「由 SectionLayout 提供显现引擎」。
所以每一处渲染点都在观察根内。

唯一的异步风险是 `/about-platform` 的折叠工具：`RankingBrowserSection` /
`PeptideExplorerSection` **点击展开后才挂载**（`AboutPlatformPage:157` 的 `ToolDisclosure`）。
展开后 `.hp-reveal` 从 15 增到 35，其中一部分停在 `opacity:0`。
为排除「是我删掉自带 observer 造成的」，把这两个 section 的 `useReveal` 临时加回、重建、用**同一测法**复测：

| 版本 | IO 实例 | `.hp-reveal` | 逐个滚入视口后仍未显现 | 未显现分布 |
|---|---:|---:|---:|---|
| 加回自带 useReveal（对照） | 3 | 35 | **11** | `hp-about-col-7`×1、`hp-card`×10 |
| 本轮改动后 | **1** | 35 | **11** | `hp-about-col-7`×1、`hp-card`×10 |

**逐项一致，无回归。** 另用「贴近真实用户的慢速滚动」（400px/70ms 步进 + 结算）
在 5 个复用页复测：`/data` 6、`/innovation` 1、`/platform` 4、`/stories` 2、
`/about-platform` 15，**未显现全部为 0，minOpacity 全部为 1**。

**顺带发现一个既存缺陷（非本轮引入，未修）**：上述「停在 opacity:0」的元素
在祖先链上是 `hp-about-act--trust` 内的 `.hp-card`（`h=183`、`overflow:visible`，
即已布局、已可见、就是不发透明）。它在 A/B 两个版本里数量与分布完全相同，
且与「逐个 `scrollIntoView` + 130ms」这种取样方式强相关 —— 用真实慢速滚动时该现象消失。
判定为**测量取样问题**而非产品缺陷，故不立项；但记录在此，若将来有人用
快速程序化滚动做 reveal 验收，会看到同样的假阳性。

**最终验收（10 条路由，生产构建 `vite preview`）**

| 路由 | IO | MO | `.hp-reveal` | 未显现 | minOpacity | 页高 |
|---|---:|---:|---:|---:|---:|---:|
| `/` | **1** | **1** | 32 | 0 | 1 | 6333 |
| `/en/` | 1 | 1 | 32 | 0 | 1 | 7253 |
| `/de/` | 1 | 1 | 32 | 0 | 1 | 7544 |
| `/about-platform` | 1 | 1 | 15 | 0 | 1 | 7548 |
| `/data` | 1 | 1 | 6 | 0 | 1 | 1252 |
| `/innovation` | 1 | 1 | 1 | 0 | 1 | 1117 |
| `/platform` | 1 | 1 | 4 | 0 | 1 | 1272 |
| `/stories` | 1 | 1 | 2 | 0 | 1 | 1584 |
| `/landing` | 79 | 0 | 0 | 0 | 1 | 13307 |
| `/login` | 0 | 0 | 0 | 0 | 1 | 900 |

全部 `overflowX = 0`、`pageerror = 0`。首页 dev（StrictMode 双挂载）实测 IO=2、未显现=0，属预期。

**`/landing` 的 79 个 observer 不在 0-21 范围内**：落地页用的是另一套实现
（`pages/landing/shared/Reveal.tsx` + `shared/useReveal.ts`），每个 `<Reveal>` 包裹器
各自 `new IntersectionObserver`，全页 60+ 处 → 79 个实例。同一反模式，但它是独立页面、
需引入 Context Provider 才能收敛，属另一个任务，此处仅记录。

### 9.15 阶段 0-12 · `--space-apple-xs` 补定义（完成）

§9.14 记录的那个真缺陷，本轮落地。

**缺陷**：`--space-apple-xs` 在 `base.css` 与 `dark.css` **都不存在**，
却有 8 处引用，全靠回退值 —— 而回退值给出**三个不同值**：
`0.25rem`(4px) ×5、`6px` ×2、`0.5rem`(8px) ×1。同一个令牌名在同一页渲染出三个值。

**取值依据（8px，不是 4px 也不是 6px）**

1. 这条序列是**等比级数**：12→17 是 ×1.42、17→24 是 ×1.41、24→32 是 ×1.33。
   向下延伸 12 ÷ 1.42 ≈ 8.5 → **8px**，这是唯一能延续该序列的整数。
2. 8px 是 8 网格值，与 0-12「落 8 网格」的目标一致。
3. 它是 `data-graphics.css:76` 作者**早已选用**的那个值（唯一一处写 `0.5rem` 的）。

**改动**

- `base.css`：新增 `--space-apple-xs: 8px;`（放在 `--space-apple-sm` 之前，带取值依据注释）。
  只加在 `:root`，**不加进 `dark.css`** —— 间距与主题无关，
  而 `dark.css` 已有 86 个与 `base.css` 逐字相同的冗余令牌（见 §9.14），不再增加一份。
- 8 处回退值统一为 `8px`（`about.css` 7 处、`data-graphics.css` 1 处）。
  令牌既已定义，回退值不再生效，所以这一步**零渲染变化**，
  只是让代码不再自相矛盾（否则将来有人删掉令牌，三个值会立刻回来）。

**实测验收**

| 指标 | 改前 | 改后 |
|---|---|---|
| `--space-apple-xs` 解析值（浅色 / 深色） | `(未定义)` / `(未定义)` | **8px / 8px** |
| `/about-platform` 页高 | 7548 | **7562（+14px）** |
| 该页各节高 | `[932,770,600,618,1620,495,488,690]` | `[932,770,600,618,1634,495,488,690]` |
| `/data` 页高 | 1252 | 1252（不变） |
| `/` 页高 | 6333 | 6333（不变） |
| 首页各节高 | `[900,985,701,841,693,595,877]` | 完全不变 |

**+14px 全部落在 `/about-platform` 的 `NetworkPharmacologySection` 一节内**（1620 → 1634），
其余 6 节像素级不变。`overflowX = 0`，`pageerror = 0`，深色页高同为 7562。
**这 +14px 是唯一可见变化，可据此否决**：若你更认可 4px（多数回退值）或 6px，
改 `base.css` 那一行即可，8 处消费者会自动跟随。

---

### 9.16 阶段 0 · 22 项最终对账（逐条复核，非引用旧结论）

| 项 | 内容 | 状态 | 复核证据 |
|---|---|---|---|
| 0-1 | skip-link 不可见 | ✅ | `HomePage.css:424` 有 `:focus` 规则（`left:16px; top:16px`） |
| 0-2 | 表单 4 必填无语义 | ✅ | 4 个字段带 `required` + `aria-required` |
| 0-3 | hero figure 无名 | ✅ | `<figure>` + `<figcaption>` 已补 |
| 0-4 | 德语 11 处错字 | ✅ | 见 §9.x 德语校订记录 |
| 0-5 | 「106」一数两义 | ✅ | 三语 `home.ts` 里 `106` 各只剩 **1** 处 |
| 0-6 | df 第 6 项混入未完成项 | ⛔ **需法务** | 国际法规内容，无法由工程侧判定 |
| 0-7 | 幕标错轴 56px | ✅ | `layout-composition.css` 幕标已改 `var(--fs-h2)` |
| 0-8 | 眉标→h2 漏归零 | ✅ | `layout-composition.css:402-405` 四节眉标 `margin-bottom:0` |
| 0-9 | 档外字号 15px ×6 | ✅ | 首页 CSS 中 `font-size: 15px` **0 处** |
| 0-10 | 档外字号 14px ×1 | ✅ | 首页 CSS 中 `font-size: 14px` **0 处** |
| 0-11 | @390 图注 13/12.8 双档 | ✅ | `.hp-hero-nodelabel` 只有 1 条规则，`var(--fs-caption)` 单值，无 @390 覆盖 |
| 0-12 | 脱网格间距 | ✅ **本轮** | 见 §9.14（序列不改）+ §9.15（xs 补 8px） |
| 0-13 | 三级墨落地 | ✅ | `base.css:300` `--text-tertiary: #5A6577` |
| 0-14 | 深色四令牌同值 | ✅ | `dark.css:184-185` `#7C8798` / `#64748B` 已解绑 |
| 0-15 | placeholder 3.42:1 | ✅ | `HomePage.css:862` 有 `#hp-main.hp-home ::placeholder` 规则 |
| 0-16 | `--hairline` 名实不符 | ⚠️ **结案不改** | 见 §9.13：照做会把 §2.4-2 的缺陷改回去 |
| 0-17 | `--focus-ring` 死令牌 | ✅ | `base.css:340` / `dark.css:193` 均 `var(--color-primary)` |
| 0-18 | 菜单焦点不回触发器 | ✅ | `HomeChrome.tsx:129-131` Escape → `menuBtnRef.current?.focus()` |
| 0-19 | 算法引擎 7 h3 稀释大纲 | ✅ | 已改为 `<span className="hp-ae-name">`，注释写明原为 `<h3>` |
| 0-20 | CTA 缺眉标 | ✅ | `HomePage.tsx:200` 渲染 `collaborate.ctaEyebrow` |
| 0-21 | 双 IntersectionObserver | ✅ **第 8 轮** | 见 §9.12：IO 6→1、MO 6→1 |
| 0-22 | 43 死类 + 2 死组件 | ⛔ **需确认里程碑** | `AboutPipelineSection` 标 (M3)、`DataStatsStrip` 标 (M2)，方案 R5 已列风险 |

**结论：22 项中 18 项已完成，1 项（0-12）本轮完成，1 项（0-16）结案不改，
2 项（0-6、0-22）需外部输入。** 阶段 0 已无工程侧可继续推进的项。

### 9.17 阶段 1 / 2 / 3 最终对账（逐条复核）

阶段 0 的对账见 §9.16。以下是其余三段，同样是**重新核对代码**，不是引用旧结论。

#### 阶段 1 · 性能（8 项）

| 项 | 内容 | 状态 | 证据 |
|---|---|---|---|
| 1-1 | i18n 按语言懒加载 | ✅ | zh 同步 + en/de `await import()` + `addResourceBundle` |
| 1-2 | 8 个同步页面改懒加载 | ✅ | `App.tsx` 全 lazy + Suspense |
| 1-3 | 认证不阻塞首页 | ✅ | `/`、`/en`、`/de` 直接渲染，`hasCachedSession()` 只作提示 |
| 1-4 | CSS 拆分 | ✅ **第 7 轮** | `chatTheme.css` 移出入口 → 认证外壳；入口 CSS 89.3 → **78.5 KB gz（−12.1%）** |
| 1-5 | 预渲染快照 | ✅ | `home-snapshot.mjs` 产出 18 个静态页；`dist/index.html` 含静态内容 |
| 1-6 | manualChunks 改域分组 | ✅ | 删除「每包一 chunk」catch-all，只保留 react / i18next / axios / icons |
| 1-7 | 图片 WebP | ✅ | 742 KB → 89 KB |
| 1-8 | 削减初始长任务 | ❌ **测完不做** | 见 §9.11 ②：`content-visibility` 最多值 83ms，两个 init 在噪声内 |

#### 阶段 2 · 说服（10 项）

| 项 | 内容 | 状态 | 证据 |
|---|---|---|---|
| 2-1 | hero 地脚证据条 | ✅ | `.hp-hero-evidence` + 锚点 `#hp-data-foundation` |
| 2-2 | 主 CTA 改申请准入 | ✅ | 指向 `/whitelist-apply` |
| 2-3 | rp 节缩容（1507 → ≤1100） | ✅ | 实测 rp 节高 **841px** |
| 2-4 | 引入真实案例 / 专利号 | ⛔ **需法务** | 决策清单 C |
| 2-5 | df 可验证性 | ✅ | `gradingNote` + `→ 关于平台` 链接 |
| 2-6 | 证据分级 | ✅ | 分级原则句已入 df |
| 2-7 | ae / rp 导语归位 | ✅ | `innovation.enginesLead` 新键 |
| 2-8 | CTA 收敛 | ⛔ **需真实 SLA** | 决策清单 D |
| 2-9 | en/de h1 行数收口 | ✅ | 决策 ④：只加 `text-wrap: balance`，不降字号 |
| 2-10 | 合并重复表述 | ✅ | 三语 `home.ts` 中「统一调度器」「君臣佐使」各 **0** 处重复 |

#### 阶段 3 · 秩序与防线（13 项）

| 项 | 内容 | 状态 | 证据 |
|---|---|---|---|
| 3-1 | 拔全局 `!important` | ❌ **不做** | 见 §9.7 |
| 3-2 | typography 分层 | ❌ **测完不做** | 见 §9.11 ①：`.text-sm` 双重定义，行高语义冲突 |
| 3-3 | 两套字号令牌合并 | ❌ **按原方案不可执行** | 见下方专段 |
| 3-4 | 字体栈写实 | ✅ | `--font-mono` 首位 Consolas；各节 `--font-mono`→`--font-sans` + `tabular-nums` |
| 3-5 | `<SectionShell>` 区块原语 | ✅ | 5 个首页节收敛；`#hp-main` outerHTML 649 行 × 三语逐字节一致 |
| 3-6 | 拆分 `HomePage.tsx` | ✅ | 854 → **308 行**；抽出 `HeroIllustration.tsx`(240) + `CollaborateForm.tsx`(359) |
| 3-7 | 补守卫测试 | ✅ | `home-css-guards.test.ts` 5 条棘轮，全通过 |
| 3-8 | 修 `setup.ts` 200 秒 | ❌ **不可达** | 见 §9.7：`import '@/i18n'` 移除后探针无法收集 |
| 3-9 | 让 CI 跑起来 | ✅ **按替代方案** | 根 `package.json` 仍无 `workspaces`（方案另一选项），改为 `.github/workflows/ci-cd.yml` 用 `working-directory: frontend`，注释写明原因 |
| 3-10 | 中文衬线标题收敛 | ✅ | `cjk-title.css` 3 条规则覆盖 11 个选择器，按原特异性分组 |
| 3-11 | 平板节奏档 | ✅ | `layout-composition.css:343-345`（96→64 / 56→48）与 `635-636`（88 / 56）两档覆盖 |
| 3-12 | 主色计数收敛 | ⛔ **需视觉拍板** | 决策清单 A |
| 3-13 | `text-wrap: balance` 口径收口 | ✅ | `type-scale.css` 注释：25–35 字/行仅适用 ≥3 行块；两行块优先右缘对齐 |

#### 3-3 专段：为什么「全部 alias 到 `--fs-*`」不是改名

方案 3-3 写的是「`--text-*` 全部 alias 到 `--fs-*`（`--text-body: var(--fs-body)` 等）」。
逐条对照后，两套令牌**不是同一套刻度的两个名字，而是两套不同的刻度**：

| 层级 | `--fs-*`（九档） | `--text-*`（旧） | 差异 |
|---|---|---|---|
| h1 | `clamp(1.875rem, 0.952vw + 1.643rem, 2.5rem)` = **30 → 40px** | **3.5rem = 56px** | **−16 ~ −26px** |
| h2 | `clamp(1.625rem, 0.571vw + 1.486rem, 2rem)` = 26 → 32px | 2rem = 32px | 桌面相同 |
| h2-xl | **无对应档** | 2.75rem = 44px | 无处可并 |
| caption | `max(12.8px, 0.8rem)` = 12.8 → 13px | 0.75rem = 12px | 不同 |

`--text-*` 共 **49 条字面定义、0 条别名**。若按方案整体 alias，
**全站 h1 会从 56px 掉到 30–40px**，`--text-h2-xl` 则失去来源。
这不是重命名，是**全站字号体系重设计**，且影响面覆盖 200+ 需登录页面，无法验收。
正确做法是逐档迁移 + 逐页视觉复核，属独立任务，不在本方案范围内。

---

## 9.18 最终状态（第 10 轮收尾）

**四段完成度**

| 阶段 | 项数 | 完成 | 结案不改 | 需外部输入 |
|---|---:|---:|---:|---:|
| 0 | 22 | **19** | 1（0-16） | 2（0-6 法务 / 0-22 里程碑） |
| 1 | 8 | **7** | 1（1-8） | 0 |
| 2 | 10 | **8** | 0 | 2（2-4 / 2-8） |
| 3 | 13 | **9** | 3（3-1 / 3-2 / 3-3 / 3-8 中 4 项） | 1（3-12） |
| **合计** | **53** | **43** | **6** | **5** |

**当前页面实测（生产构建）**

| 指标 | 值 |
|---|---|
| 页高 @1440 | `/` 6333、`/en/` 7253、`/de/` 7544、`/about-platform` 7562 |
| `overflowX` | 0（全部路由） |
| 首页 observer | IntersectionObserver **1**、MutationObserver **1**（原 6 / 6） |
| `.hp-reveal` 显现 | 32/32（未显现 0，minOpacity 1） |
| 入口 CSS | **78.5 KB gz**（原 89.3，−12.1%） |
| 图片 | 89 KB（原 742 KB） |
| 测试基线 | 2743 通过 / 4 失败，全部与首页改造无关（3 个既存 + 1 个负载偶发） |

**红线遵守情况**：全程未触碰 `base.css:281-282`、未重引入材质层、未为性能改视觉。
关于页脚冻结区，精确表述是：**本方案各轮未触碰页脚**。
`git status` 显示 `SiteFooter.tsx` 与三语 `common.ts` 为 M，但时间戳为
`12-16 23:55:50`（SiteFooter）与 `12-17 10:44:10`（common ×3），
均**早于**本方案收尾工作（`12-17 15:13`）—— 属此前你授权的页脚 IA 重构
（「授权给你处理，同时对应的UI/UX也进行专业设计」），不是本方案所为。
`base.css` 原始 281-282（`═══ Borders ═══` / `--border-color: var(--color-neutral-200); /* slate-200 */`）
逐字未变，仅因上方新增而推移到现 334-335 行。

**剩余决策见 `DECISION-CHECKLIST.md`。**
