# 莱茵分子（RMFOOD）首页 UI/UX 设计方向书

> **性质**：五位全球级设计专家的独立评审 + 首席综合裁决。所有结论建立在**实测数据**之上（Playwright DOM 度量、CSS 令牌解析、源码核对），不建立在截图观感之上。
> **评审对象**：`http://localhost:3000/`（React + Vite + Tailwind v4 + CSS 变量令牌）
> **评审日期**：2026-12-16
> **文档版本**：v1.0（含 3 轮事实修正）

---

## 〇、阅读方式

- 第 1 节是**诊断**：当前页面真实存在的问题，每条附实测证据。
- 第 2 节是**方向**：一句话定义这套设计，以及为什么是它。
- 第 3–8 节是**六大系统**：字体、色彩、空间、节奏、动效、转化。每节含「现状 → 目标 → 可粘贴代码」。
- 第 9 节是**裁决记录**：五位专家之间的 7 处冲突及最终裁定。
- 第 10 节是**实施路线图**：P0/P1/P2，含验收命令。
- 第 11 节是**边界**：这次评审做不到什么。

---

## 一、诊断：当前页面的真实问题

### 1.1 一句话概括

> 这不是「中国风不够」，而是**一套欧美 SaaS 模板语言，在讲一个中国本草的故事**——而且这套模板自身的令牌语义已经坏了。

页面在**形式**上已经做过努力：H1 用 96px 宋体「以分子之精准 / 承本草之智慧」，有幕标单字「据/术/合」，有 JetBrains Mono 编号 01–07。但这些是**孤岛**，不是体系。

### 1.2 六个结构性缺陷（按严重度）

| # | 缺陷 | 实测证据 | 严重度 |
|---|---|---|---|
| **D1** | **中文没有指定字体面** | 全站 0 个 `@font-face`；`--font-sans` 里 Inter 在前，中文实际回落 `SimSun` / `Microsoft YaHei UI`。32 处 `Noto Serif SC` 也**只是声明**，并未加载。宋体实际只覆盖 32 处，Inter 声明 216 处 | 🔴 致命 |
| **D2** | **令牌阶序在明暗间镜像翻转** | `base.css:9-19` 是 50 最浅→950 最深；`dark.css:9-19` 是 50 最深→950 最浅。`--color-primary: var(--color-primary-500)` → 浅色得 `#10b981`，深色得 `#34d399`（亮绿）。任何 `bg-primary` 填充在深色下变成亮绿底+白字 | 🔴 致命 |
| **D3** | **品牌色 = 成功色 = CTA 底色** | `--color-primary-surface`、`--color-success-700`、CTA 面板底色**三者同为 `#047857`**（`base.css:70/121/170`）。CTA 内 `#0f172a` 压 `#047857` 实测 **3.26:1**，不达 AA | 🔴 致命 |
| **D4** | **层级靠投影抬起，不靠墨色浓淡** | 卡片 hover 是 `translateY(-2px)` + `rgba(4,120,87,.08)` 阴影（`HomePage.css:184`）——欧美 SaaS 语汇。宋画没有投影，远近靠墨的浓淡 | 🟠 严重 |
| **D5** | **节奏只有中档，没有大停顿** | 区块缝 238/198/158/120/80/80，**最大:最小 = 3.0**。7348px ÷ 900 = 8.16 屏，12 个标题 → 每 612px 重新开始一次，又长又平 | 🟠 严重 |
| **D6** | **首屏没有翻页线** | Hero 682px = 160 天头 + 522 内容 + **0 地脚**（`.hp-hero{padding-bottom:0}`）。天头:地脚 = 160:0，下一区块标题（`df top=760`）被塞进 1440×900 首屏 | 🟠 严重 |

### 1.3 三个被证伪的初始假设（诚实记录）

评审过程中，我最初的三条判断被专家用源码**证伪**，已全部修正：

| 初始判断 | 实测真相 | 修正依据 |
|---|---|---|
| 「深色主题完全不生效」 | **正常工作**：`html.class="dark"`、`body=#020617`、`text=#f1f5f9`。真实问题是**令牌阶序翻转** | 我的测量注入了错误的 localStorage 键（应用用 Zustand persist v7，键为 `activeThemeId`/`mode`） |
| 「揭示动效 200ms 太快」 | 实际 **320ms + 8px + `--ease-out`**。问题不在快，在**位移幅度与区块尺度失配** | `HomePage.css:19` |
| 「12.8px 是非规范散值」 | 是 `--fs-caption` 的**既有合法取值** | `type-scale.css:21` |

另有一条：`--fs-h2` 令牌本是 `24→32`，但实测 H2 渲染为 **40px**（误用 `--fs-h1`），H3 为 **25px**（误用旧值）。**令牌没问题，组件用错了令牌。**

---

## 二、设计方向：**素笺·釉色·界格**

### 2.1 一句话定义

> **把 emerald 与 Inter 从「语言」降级为「工具」，让宋体、墨色阶、界格、天头地脚四件事承担全部中国性。**

### 2.2 三层隐喻

| 层 | 隐喻 | 落到什么 |
|---|---|---|
| **纸（素笺）** | 版心是一张宣纸 | 暖白纸底、1% 帘纹、1px 界格、无投影 |
| **釉（釉色）** | 品牌色是宋代青瓷釉，不是系统状态绿 | 低彩度（C≤0.08）、含铁黄绿偏移（H167）、明度压低（L 0.444） |
| **格（界格）** | 版式是金石拓片的界格 | 12 栏、8px 基、两根轴（A / A+72）、宋体为骨 |

### 2.3 为什么是「釉」而不是「绿」

现用 `#047857` 是 Tailwind emerald-700，与 `--color-success-700` **逐字相同**。用户无法区分「品牌」与「成功」。而且：

- 彩度 `OKLCH(0.52 0.10 163)` → 降 30% 到 `OKLCH(0.444 0.070 167.6)`，从「系统成功色」变成「器物釉色」
- 色相 163° → 167.6°，落在赭石（H48）、缃（H88）同一「铁系颜料」区间，与暖纸底 `#F7F5F1` 和谐；emerald 的冷青与暖底互斥
- 白字对比度 5.48 → **7.34**，CTA 的 3.26 问题在同一变量下自动消失

### 2.4 设计原则（六条，可逐条验收）

1. **宋体为骨**：宋体只出现在「编辑面」——标题、幕标、眉标、图注、页脚。正文用黑体，因为 Windows 没有屏幕级中文宋体（SimSun 16px 是点阵 hinting 的细笔画）。
2. **墨色代投影**：层级由「焦/重/浓/淡/清」五档墨色 + 1px 界格承担，不用 `box-shadow`。纸不会浮起来。
3. **疏可走马，密不透风**：区块缝的**比值**要 ≥4.0（现 3.0）。加大缝比增加区块更能制造停顿。
4. **阶数不反转**：色阶在明暗下**同值**（器物不变），只有语义层随模式翻转（光变）。这是 D2 的唯一解。
5. **编号只出现一次**：幕标与章号不重复表达章节序。删章号，留幕标。
6. **每 200ms 位移不超过 16px**：位移 ÷ 时长是感知单位；320ms 配 8px 等于「闪一下」。

---

## 三、字体系统

### 3.1 现状

| 项 | 实测 |
|---|---|
| `@font-face` | **0 个**（HomePage.css:619 自述「字体使用系统字体回退」） |
| 中文实际渲染面 | Hero 中文 → `SimSun`；正文 → `Microsoft YaHei UI`（`base.css:291-296` CDP 实测注释） |
| `--font-sans` | `'Inter','Noto Sans SC',...` —— Inter 在前，中文**没有指定面** |
| 字号实际使用 | 96(Hero) / 40(H2，误用 h1 令牌) / 25(H3，误用旧值) / 20 / 17 / 16(144次) / 12.8 / 12 |
| 字距 | 全部 `normal`（`--ls-*` 是**死令牌**，各 section 写死 `letter-spacing:0`） |

### 3.2 目标：宋体 7 级阶梯 + 黑体 6 类 + 等宽 2 类

```css
/* 新增 frontend/src/styles/tokens/font-stacks.css
   7 条全部 local()：0 新文件、0 网络请求，仅给系统字体套 unicode-range/size-adjust */
@font-face{font-family:'RM Sans SC PingFang';src:local('PingFang SC');font-weight:100 900;font-display:swap;size-adjust:100%;unicode-range:U+3000-303F,U+3400-4DBF,U+4E00-9FFF,U+F900-FAFF,U+FE30-FE4F,U+FF00-FFEF}
@font-face{font-family:'RM Sans SC YaHei';src:local('Microsoft YaHei'),local('Microsoft YaHei UI');font-weight:100 900;font-display:swap;size-adjust:100%;unicode-range:U+3000-303F,U+3400-4DBF,U+4E00-9FFF,U+F900-FAFF,U+FE30-FE4F,U+FF00-FFEF}
@font-face{font-family:'RM Sans SC Noto';src:local('Noto Sans CJK SC'),local('Noto Sans SC');font-weight:100 900;font-display:swap;size-adjust:100%;unicode-range:U+3000-303F,U+3400-4DBF,U+4E00-9FFF,U+F900-FAFF,U+FE30-FE4F,U+FF00-FFEF}
@font-face{font-family:'RM Sans SC SimSun';src:local('SimSun'),local('宋体');font-weight:100 900;font-display:swap;size-adjust:104%;unicode-range:U+3000-303F,U+3400-4DBF,U+4E00-9FFF,U+F900-FAFF,U+FE30-FE4F,U+FF00-FFEF}
@font-face{font-family:'RM Serif SC Songti';src:local('Songti SC'),local('STSong');font-weight:100 900;font-display:swap;size-adjust:100%;unicode-range:U+3000-303F,U+3400-4DBF,U+4E00-9FFF,U+F900-FAFF,U+FE30-FE4F,U+FF00-FFEF}
@font-face{font-family:'RM Serif SC Noto';src:local('Noto Serif CJK SC'),local('Noto Serif SC');font-weight:100 900;font-display:swap;size-adjust:100%;unicode-range:U+3000-303F,U+3400-4DBF,U+4E00-9FFF,U+F900-FAFF,U+FE30-FE4F,U+FF00-FFEF}
@font-face{font-family:'RM Serif SC SimSun';src:local('SimSun'),local('宋体');font-weight:100 900;font-display:swap;size-adjust:100%;unicode-range:U+3000-303F,U+3400-4DBF,U+4E00-9FFF,U+F900-FAFF,U+FE30-FE4F,U+FF00-FFEF}
```

```css
/* 替换 base.css:290-304；同时删除 dark.css:301-303（同值副本会覆盖深色修复） */
--font-sans:'Inter','Segoe UI Variable','Segoe UI',-apple-system,BlinkMacSystemFont,
            'RM Sans SC PingFang','RM Sans SC YaHei','RM Sans SC Noto','RM Sans SC SimSun',sans-serif;
--font-serif:Georgia,'Times New Roman','RM Serif SC Songti','RM Serif SC Noto','RM Serif SC SimSun',serif;
--font-mono:'JetBrains Mono','Cascadia Mono',Consolas,'RM Serif SC Songti','RM Serif SC Noto','RM Serif SC SimSun',ui-monospace,monospace;
```

**关键决策：拉丁在前，不是中文在前。** CSS 回退是**逐字形**的，CJK 字体自带拉丁字形——中文放前会让「AI / 612」被雅黑接管。正确解法是拉丁在前 + `unicode-range` 把 CJK 面单独声明。

### 3.3 九档阶梯（替换 `type-scale.css`）

| 令牌 | 桌面 | 移动 | 场景 | 旧值映射 |
|---|---|---|---|---|
| `--fs-caption` | 12.8 | 13 | 图注/眉标/序号/法务 | 12.8 保留；12 并入 |
| `--fs-body` | 16 | 16 | 正文/按钮/表单/导航 | 16 + **17 并入** |
| `--fs-lead` | 19 | 17 | 导语/Hero 副标 | 20→19（中文视觉重约 15%） |
| `--fs-h3` | 24 | 20 | 卡片/子标题 | 25→24 |
| `--fs-h2` | 32 | 26 | 区块 H2 | **H2 40→32**（修正误用 `--fs-h1`） |
| `--fs-h1` | 40 | 30 | KPI/幕标 | 40 保留 |
| `--fs-display` | 56 | 36 | CTA H2（single-use poster） | 64→56 |
| `--fs-figure` | 96 | 48 | Hero H1 | 96 保留（**不得降**：6×96=576>520 才折成 3+3 联句） |
| `--fs-figure-xl` | 112 | 60 | /about 巨幅 | 128→112 |

```css
:is(#hp-main,.lp-root){
  --fs-caption:max(12.8px,.8rem); /* 保留 type-scale.css:21 既有档，配 px 地板防根字号漂移 */
  --fs-body:1rem;
  --fs-lead:clamp(1.0625rem,.19vw + 1.016rem,1.1875rem);
  --fs-h3:clamp(1.25rem,.381vw + 1.157rem,1.5rem);
  --fs-h2:clamp(1.625rem,.571vw + 1.486rem,2rem);
  --fs-h1:clamp(1.875rem,.952vw + 1.643rem,2.5rem);
  --fs-display:clamp(2.25rem,1.905vw + 1.786rem,3.5rem);
  --fs-figure:clamp(2.75rem,4.571vw + 1.886rem,6rem);
  --lh-caption:1.5;--ls-caption:0;   --lh-body:1.7;--ls-body:0;
  --lh-lead:1.75;--ls-lead:0;        --lh-h3:1.4;--ls-h3:0;
  --lh-h2:1.3;--ls-h2:0;             --lh-h1:1.2;--ls-h1:0;
  --lh-display:1.15;--ls-display:0;  --lh-figure:1.12;--ls-figure:0;
}
/* 中文禁用负字距（-0.02/-0.025em 是拉丁值）；英文/德文才收紧 */
:is(#hp-main,.lp-root):lang(en),:is(#hp-main,.lp-root):lang(de){
  --ls-figure:-.02em;--ls-display:-.02em;--ls-h1:-.015em;--ls-h2:-.01em;
}
```

### 3.4 数字：KPI 用 tabular sans，不用 mono

现状 `.hp-df-num` 用 `--font-mono` 40px，但 JetBrains Mono **未加载**→ Consolas；单位 16px 却是 sans，同一条数据线两套 vertical metrics。

```css
#hp-main.hp-home .hp-df-num{
  font-family:var(--font-sans);
  font-size:var(--fs-h1);
  font-weight:500;
  font-synthesis-weight:none;
  line-height:1.1;
  letter-spacing:0;
  font-variant-numeric:tabular-nums lining-nums;
}
```

依据：科研年报（Nature/NEJM）用正文字 + tabular figures；mono 是 IDE 语汇。改后数字与单位共享 baseline/x-height，不再靠 `align-items:baseline` 硬凑。

---

## 四、色彩系统

### 4.1 现状问题

| 问题 | 证据 |
|---|---|
| 品牌色 = 成功色 = CTA 底 | 三者同为 `#047857`（`base.css:70/121/170`） |
| 色阶明暗镜像翻转 | `base.css` 50→950 由浅到深；`dark.css` 50→950 由深到浅 |
| 只有 4 个文字色 | `#0f172a`(169) / `#334155`(94) / `#047857`(31) / `#ffffff`(5) |
| CTA 对比度不足 | `#0f172a` / `#047857` = **3.26:1** |
| `--color-error` 双重定义 | `#E69F00`（色盲友好）被 `#f87171` 覆盖 |

### 4.2 五层色阶（明暗**同值**，直接替换现有令牌）

**君·青瓷 `--color-primary-*`（H167）**
`50 #F0FAF5 · 100 #E0F2EA · 200 #C4E1D4 · 300 #A0C9B7 · 400 #79AB96 · 500 #518F77 · 600 #32765E · 700 #26604C · 800 #1D4B3A · 900 #14362A · 950 #071E16`

**臣·黛青 `--color-secondary-*`（H256）**
`50 #F2F7FE · 100 #E5EEF9 · 200 #CCDBED · 300 #ACC0D9 · 400 #89A0BF · 500 #6782A5 · 600 #4D698E · 700 #3E5574 · 800 #30425A · 900 #213043 · 950 #101A27`

**佐·缃 `--color-accent-*`（H88）**
`50 #FBF6EC · 100 #F6EEDA · 200 #ECDFBE · 300 #DDCB9E · 400 #C5AD74 · 500 #9D8138 · 600 #826614 · 700 #6B530C · 800 #54410C · 900 #3E2F07 · 950 #241A02`

**墨·中性 `--color-neutral-*`（H70）**
`50 #F7F5F1 · 100 #EFECE9 · 200 #DDD8D4 · 300 #C2BDB7 · 400 #A39D97 · 500 #867F77 · 600 #6F6860 · 700 #59534B · 800 #423C35 · 900 #2E2924 · 950 #13100C`

**使·朱砂 `--color-danger-*`（H27）**
`50 #FFF4F2 · 100 #FDE7E4 · 200 #F6CFC9 · 300 #E5AEA7 · 400 #D18980 · 500 #BB635A · 600 #A14840 · 700 #823B35 · 800 #652E29 · 900 #4A211E · 950 #2B100E`

**赭石 `--color-warning-*`（H48）**
`50 #FEF5F0 · 100 #FCE8DF · 200 #F3D1C0 · 300 #E2B29A · 400 #CA8E70 · 500 #B16D49 · 600 #955430 · 700 #7B4325 · 800 #5F341C · 900 #462513 · 950 #291307`

### 4.3 语义层：阶数不反转，语义翻转

```css
/* base.css —— 唯一阶数层（明暗同值，dark.css 不得重定义） */
:root{
  --color-primary-50:#F0FAF5; /* … */ --color-primary-950:#071E16;
  /* 语义层（浅色）*/
  --color-primary:            var(--color-primary-700); /* #26604C */
  --color-primary-surface:    var(--color-primary-700); /* 白字 7.34 */
  --color-primary-surface-hover: var(--color-primary-800); /* 9.91 */
  --color-on-primary-surface: #FFFFFF;
  --color-primary-text:       var(--color-primary-700);
  --color-primary-border:     var(--color-primary-200);
  --color-primary-container:  var(--color-primary-100);
}
/* dark.css —— 只翻转语义层，不出现任何 -50..-950 */
.dark{
  --color-primary:            var(--color-primary-300); /* 10.60 on #0B0F0D */
  --color-primary-surface:    var(--color-primary-700); /* 仍深，白字 7.34 */
  --color-primary-text:       var(--color-primary-300);
  --color-primary-border:     var(--color-primary-900);
  --bg-canvas:#0B0F0D; --bg-surface-container:#131816; --bg-surface-raised:#1A201D;
  --border-color:#2A322E; --border-strong:#3E4A44;
  --text-primary:#EFECE9; --text-secondary:#C2BDB7; --text-muted:#A39D97;
}
```

### 4.4 材质：纸 / 瓷 / 绢（纯 CSS，零 `url()`）

| 令牌 | 浅色 | 用途 |
|---|---|---|
| `--surface-paper` | `#F7F5F1` + 帘纹 | 页面 canvas / `.hp-section` |
| `--surface-porcelain` | `#FCFBF9`，`inset 0 1px 0 #FFF` | 卡片（靠明度而非阴影分层） |
| `--surface-silk` | `#EFEBE4`，顶边高光 | 页脚 / 免责声明区 |
| `--shadow-paper` | `inset 0 1px 0 rgba(255,255,255,.9), 0 1px 2px -1px rgba(46,41,36,.10), 0 6px 16px -8px rgba(46,41,36,.08)` | 静置卡片 |
| `--shadow-lacquer` | `inset 0 1px 0 rgba(255,255,255,.95), 0 0 0 1px rgba(46,41,36,.08), 0 18px 40px -18px rgba(46,41,36,.22)` | hover / 浮层 |

**帘纹（宣纸）**，只用于 3 处整幅区块，卡片禁用（会让 16px 正文发灰）：
```css
background-image:
  repeating-linear-gradient(90deg, rgba(46,41,36,.012) 0 1px, transparent 1px 3px),
  repeating-linear-gradient(0deg,  rgba(46,41,36,.010) 0 1px, transparent 1px 4px);
```

**阴影全部改为暖黑 `rgba(46,41,36,·)` 且透明度 ≤0.22**——杜绝 `rgba(0,0,0,0.3)` 在浅色下形成「脏灰」。

### 4.5 对比度验收（新方案实测）

| 组合 | 前景 / 背景 | 对比度 | 达标 |
|---|---|---|---|
| 正文 / 白底 | `#2E2924` / `#FFFFFF` | **14.40** | ✅ AAA |
| 正文 / 纸底 | `#2E2924` / `#F7F5F1` | **13.22** | ✅ AAA |
| 次级正文 / 纸底 | `#59534B` / `#F7F5F1` | 6.98 | ✅ AA |
| 白字 / 主色实底 | `#FFFFFF` / `#26604C` | **7.34** | ✅ AAA |
| 主色文字 / 纸底 | `#26604C` / `#F7F5F1` | 6.74 | ✅ AA |
| 主色文字 / 深底 | `#A0C9B7` / `#0B0F0D` | **10.60** | ✅ AAA |
| 深色正文 / 卡片 | `#EFECE9` / `#131816` | 15.25 | ✅ AAA |
| 缃文字 / 白 | `#6B530C` / `#FFFFFF` | 7.32 | ✅ AAA |
| 缃图形 / 白（仅图形） | `#9D8138` / `#FFFFFF` | 3.73 | ⚠️ 仅 ≥24px |
| 朱砂 / 白 | `#A14840` / `#FFFFFF` | 5.97 | ✅ AA |
| **CTA 原状** | `#0F172A` / `#047857` | **3.26** | ❌ 不达标 |

---

## 五、空间系统

### 5.1 栅格与轴（现状 1152 / 无栏定义 / 三根伪轴）

| 断点 | 版心 | 边距 | 栏 | gutter | 栏宽 | 正文 1–7 | 边注 9–12 |
|---|---|---|---|---|---|---|---|
| 1440 | 1200 | 120 | 12 | 24 | 78 | 690 | 384 |
| 1280 | 1200 | 40 | 12 | 24 | 78 | 690 | 384 |
| 1024 | 960 | 32 | 8 | 24 | 99 | 591 | 222 |
| 834 | 786 | 24 | 6 | 24 | 111 | 516 | 111 |
| 390 | 342 | 24 | 4 | 16 | 73.5 | 342 | — |

**轴规则（唯一）**：`A = 栏 1 左缘`；`B = A + 72`（图标列 48 + gutter 24）。**只有两根轴**，取消现有 176/208/244 三根伪轴。

- 中轴（nav / hero / cta / footer）：陈述、收束
- 偏心（df / cp / rp / ae / if）：论证，9–12 栏只放图注与图版
- 题头 `max-width:44rem(704)` → `grid-column:1/8`（=690）。704 是第 4 根轴。

### 5.2 垂直节奏：只改三值，比值 3.0 → 6.0

| 档 | 每侧 | 缝（含幕标 64） | 桌面 | 平板 | 移动 |
|---|---|---|---|---|---|
| roomy | 112 | 288 | 288 | 216 | 128 |
| base | 64 | 192 | 192 | 152 | 112 |
| compact | 24 | 48 | 48 | 40 | 32 |
| 扉页翻页 | 地脚 184 + 112 | 360 | 360 | 240 | 152 |

```css
#hp-main.hp-home{
  --sect-roomy:112px;   /* 原 calc(80px * 1.5) = 120 */
  --sect-base:64px;     /* 原 80 */
  --sect-compact:24px;  /* 原 40 */
}
```

**依据**：章节题头簇 168px，换章需 ≥0.7×168 ≈ 118px 的空白才读作「断」；现有两处 80px 低于阈值，三节连读成一节。**加大缝比增加区块更能制造停顿**——加区块只会增加「开头」（12→每 612px 一次），加缝才产生「停顿」。

### 5.3 首屏：682 → 900，地脚是主角

| | 1440×900 | 834×1112 | 390×844 |
|---|---|---|---|
| Hero 高 | **900**（`min-height:100svh`，下限 820） | 736 | 728 |
| 天头 | 160 = 64 nav + 96 | 152 | 136 |
| 内容 | 556（图版 486×392） | 496 | 496 |
| **地脚** | **184** = 96 空 + 1px 通栏线 + 32 + 16 竖记号 + 40 | 88 | 96 |
| 首屏露出 | 0（折叠线 = 章节线） | 376 | 116（仅幕标） |

```css
#hp-main.hp-home .hp-hero{
  min-height:100svh;
  min-height:max(820px,100svh);
  display:flex; flex-direction:column; justify-content:space-between;
  padding-bottom:0; /* 地脚由 .hp-hero-foot 吸收视口余量，不写死 height */
}
#hp-main.hp-home .hp-hero-foot{ flex:1 1 auto; max-height:184px; }
```

**地脚不写死 height**：1440×900 得 184，1440×800 得 84，永不溢出。

### 5.4 背景四层（修正「带与卡同值」）

现状 `.hp-section-alt` 取 `--bg-surface-container`，与 `--card-bg-solid` **同值**（浅 `#fff` / 深 `#0f172a`），而 `.hp-card` 取 `--bg-canvas` → **卡永远比所在带更暗**，浅色带对比 1.05:1。

| 层 | 令牌 | 浅色 | 深色 | ΔL* 相邻 |
|---|---|---|---|---|
| L0 | `--surface-page` | `#f8fafc` | `#020617` | — |
| L1 | `--surface-band` | `#e8edf3` | `#0f172a` | 4.7 / 6.1 |
| L2 | `--surface-card` | `#ffffff` | `#1e293b` | 6.4 / 8.5 |
| 线 | `--hairline` | `#cbd5e1` | `#334155` | — |

**`.hp-section-alt` 从 6 处删到 2 处**（只留 cp 与 cta）。

### 5.5 序列重排：12 → 9 区块

| 现 | 区块 | 现高 | 新高 | 处置 |
|---|---|---|---|---|
| 1 | hero | 682 | 900 | 加地脚 |
| 2 | df | 1129 | 640 | 删四栏图版（与账本同 6 项双编码），6 点改 2×3 |
| 3 | cp | 730 | 640 | 账本行 padding 24→32 |
| 4 | rp | 1459 | 1300 | 序号并入标题 |
| 5 | ae | 794 | 740 | — |
| 6 | if | 607 | 600 | 3 格保留 |
| 7 | **overview** | 202 | **0** | **删除**，5 链接进 footer |
| 8 | cta | 991 | 808 | 表单 2 列，textarea 5→3 行 |
| 9 | footer | 520 | 560 | 接收 5 入口 |

**删 overview 的依据**：202px / 5 链接 = 40px/链接，位于「器」与「门」之间——读者正决定行动，却被塞回索引；且与顶栏、页脚**三重重复**。

总高 7348 → **≈6500**。

---

## 六、动效系统

### 6.1 现状

| 项 | 实测 |
|---|---|
| 揭示 | `.hp-reveal` → `translateY(8px)` + `320ms var(--ease-out)`（`HomePage.css:19`） |
| 交错延迟 | 封顶 120ms（`delay-1..6` 全部 120ms） |
| `--ease-spring` | 与 `--ease-elegant` **取值完全相同**（`base.css:437-438`），名存实亡 |
| reduced-motion | **存在**（3 处），但散落 9 个文件，`.hp-cta-primary:active`、`.hp-card:hover` 无降级点 |

### 6.2 中国节奏：顿—行—提

中国节奏不是「慢」，是**顿—行—提**：起笔有力（缓出曲线的瞬时起步），行笔匀（近线性），收笔留（减速到位而非刹停）。落到 CSS 是**三条独立曲线**，不是一条曲线切三段。

| 令牌 | 值 | 用途 |
|---|---|---|
| `--ease-rise` | `cubic-bezier(0.16, 1, 0.30, 1)` | 起势：reveal、hover、press |
| `--ease-carry` | `cubic-bezier(0.40, 0.05, 0.60, 0.95)` | 承接：长距离位移 |
| `--ease-settle` | `cubic-bezier(0.30, 0, 0.12, 1)` | 收束：退场、折叠 |
| `--ease-yun` | `cubic-bezier(0.45, 0, 0.20, 1)` | 对称切换（tab/开关） |
| `--ease-spring` | `cubic-bezier(0.34, 1.32, 0.64, 1)` | 仅按压回弹（过冲 ≈4.4%） |

```css
--duration-instant: 120ms;  /* 按压反馈 —— 100ms 低于运动感知阈值(~150ms)，读作"闪" */
--duration-quick:   200ms;  /* hover、边框/背景色 */
--duration-base:    280ms;  /* 通用 UI 状态 */
--duration-mid:     400ms;  /* 面板/折叠 */
--duration-reveal:  600ms;  /* 内容揭示基准 */
--duration-hero:    720ms;  /* 首屏/旗舰图版 */
```

**位移-时长公式**（写进注释供维护）：`duration = clamp(520ms, 480 + 位移px / 2, 700ms)`
- 8px → 520ms｜16px → 560ms｜20px → 600ms｜24px → 660ms

### 6.3 揭示节奏（12 区块）

```css
.hp-reveal{
  opacity:0; transform:translate3d(0,16px,0);
  transition:opacity 600ms var(--ease-rise), transform 600ms var(--ease-rise);
  will-change:opacity, transform;
}
.hp-reveal.hp-visible{ opacity:1; transform:none; will-change:auto; }
```

| 区块 | delay | 位移 | 说明 |
|---|---|---|---|
| hero 眉标/标题/副标/CTA/图版 | 0/80/160/240/320 | 24→16→12→8→24 | 唯一超过 5 档的组 |
| df | 0 / 120 / 200+60n | 24/20/16 | |
| cp | 0 / 200+70n | 24/16 | 总延迟 ≤320ms |
| rp | 0 / 240+60n / 400 | 24/16/20 | |
| 其余 | 0 / 200+70n | 20/16 | |

**明确说不**：
- ❌ **视差**：6 处 A-B-A-B 交替底纹会互相滑移露缝；`hp-nav` 已有 `backdrop-filter:blur(12px)`，再加一层是双重合成负担。
- ❌ **sticky**：`hp-cta` 移动端 1597px > 视口 844px，必然产生嵌套滚动陷阱。
- ✅ **进度指示只做 1 条**：2px 顶部线，`scaleX` 走 `animation-timeline:scroll()`，**线性**（进度必须线性，缓动会撒谎）；`@supports not` 时 `display:none`；移动端 `display:none`。

### 6.4 移动端 Hero：裁切，不是缩小

现状 `hidden lg:block` 让 433×522 图版在 <1024px **完全消失**，只留 64px 装饰带——有图元、无栏名、无图注、无图例。

**方案：横向裁切 + 右侧羽化（纯 CSS）**。缩到 342px 会让 1.25px 描边和 12.8px 标签失效。

```css
@media (max-width:1023px){
  .hp-hero-figure{ display:block; margin-top:32px; }
  .hp-hero-figure .hp-hero-folio__num{ display:none; } /* 96px 数字在移动端是噪音 */
  .hp-hero-figure .hp-hero-plate{
    -webkit-mask-image:linear-gradient(90deg,#000 62%,transparent 100%);
            mask-image:linear-gradient(90deg,#000 62%,transparent 100%);
  }
  .hp-hero-figure .hp-hero-graph{ view-box:0 0 240 290; max-width:100%; }
  .hp-hero-figure .hp-hero-cols{ grid-template-columns:repeat(2,minmax(0,1fr)); }
  .hp-hero-figure .hp-hero-legend{ padding-left:0; font-size:12px; }
  .hp-hero-motif-band{ display:none; } /* 与图版重复 */
}
```

裁切后高度 ≈ 237px，Hero 移动端总高 682 → ≈890px。

---

## 七、转化系统

### 7.1 现状

`hp-cta` 表单 7 字段一次全露，`textarea rows={5}` + `p-[24px]` 嵌在 emerald 面板里，移动端 **1597px**（> 视口 844px 的 1.9 倍）。其中 `phone` / `organization` 后端本就允许为空（`HomePage.tsx:461` `|| undefined`）。

### 7.2 目标：7 → 5 字段 + 渐进披露

| 字段 | 处置 | 理由 |
|---|---|---|
| `name` | 保留，必填 | 线索质量 |
| `email` | 保留，必填 | 唯一可回访渠道 |
| `inquiryType` | 保留，必填 | 决定路由与响应 SLA |
| `message` | 保留，必填，`rows 3` | |
| `consent` | 保留，必填 | 合规 |
| `organization` | **移入 `<details>` 折叠** | 后端允许空，可从 email 域名推断 |
| `phone` | **移入折叠** | 可选，非 B2B 主渠道 |

**顺序**：`name` → `email` → `inquiryType` → `message` → `consent`，折叠区放 `organization` + `phone`。用 `<details>` 复用现有 i18n 键，**不新增 key**。

```css
/* 移动端去 emerald 面板（实测 #0f172a / #047857 = 3.26:1 不达标） */
@media (max-width:767px){
  .hp-cta-panel > div[style*="--color-primary-surface"]{ background:var(--bg-surface); }
  .hp-cta-copy h2, .hp-cta-copy p{ color:var(--text-primary); }
  .hp-cta form{ padding:20px; }
}
```

**移动端高度目标**：`hp-cta` ≤ **900px**（−44%），表单块 ≤ **520px**。

### 7.3 微交互参数

| 元素 | hover | active | focus-visible |
|---|---|---|---|
| `.hp-cta-primary` | bg `--color-primary-surface-hover`，`translateY(-1px)`，`--shadow-lift`，200ms `--ease-rise` | `scale(0.97)`，120ms `--ease-spring` | 双环（见下） |
| `a.hp-card` | `border-color:--color-primary` + `background:--surface-band`，240ms | `scale(0.995)`，160ms | 双环 |
| `.hp-overview-link` | 下划线 `scaleX(0→1)`，240ms `--ease-settle` | 无位移 | 双环 |

**焦点环统一**：从 `outline:2px solid` 改为**双 box-shadow 环**——`0 0 0 2px var(--bg-canvas)` 内环保证在任意底色（含 emerald 面板、深色）可见，外环 `--color-primary`。

### 7.4 reduced-motion 完整降级（统一收进一处）

```css
@media (prefers-reduced-motion:reduce){
  .hp-reveal{ opacity:1; transform:none; transition:opacity 200ms linear; }
  .hp-reveal-delay-1,…,-6{ transition-delay:0ms; }
  .hp-cta-primary,.hp-cta-outline,a.hp-card,.hp-nav-link,.hp-overview-link{
    transition-duration:0ms; transform:none !important;
  }
  #hp-scroll-progress{ display:none; }
  html{ scroll-behavior:auto; }
}
```

---

## 八、编号语言：单字保留，章号删除

这是中国美学专家提出的、五位专家中唯一有分歧的判断，最终裁定如下：

| 元素 | 现状 | 裁定 | 理由 |
|---|---|---|---|
| `.hp-act__glyph`（单字「据/术/合」） | 40px 宋体，opacity .34，无界格 | **保留并强化** → opacity **.48** + 左界格 `border-left:1px solid currentColor; padding-left:16px` | 3 字语义封闭、三语可译、宋体字骨，是全页第二个中国气质锚点。从「悬空水印」变「题签」 |
| 章号 96px 01–06 | `top:80;right:32` 绝对定位 | **删除** | 与幕标重复表达章节序；mono 大数字在中文语境是外来物；且它是「6 节同构」的最大噪声源 |
| `.hp-eyebrow` | JetBrains Mono + uppercase 套中文 | **换骨不换位** → `var(--font-serif)`，12.8px，ls 0 | 中文实际落 mono 兜底（D1）。改后形成分工：**宋体为骨（标题/眉标/图注/幕标/题跋）、等宽为筋（编号/单位/备案）** |
| en/de 幕标 `II/III/IV` | **缺 I** | 补 `I` | 三幕编号从 II 起跳，是 bug |

---

## 九、裁决记录：七处专家冲突

| # | 冲突 | 专家 A 立场 | 专家 B 立场 | **裁定** | 理由 |
|---|---|---|---|---|---|
| C1 | **是否更换主色** | 色彩专家：换青瓷 `#26604C` | 字体/空间/动效专家：保留 emerald `#047857` | **换** | 只有换色能同时解决 D3（品牌=成功=CTA 三合一）与 CTA 3.26:1。且色彩专家已给出 11 阶完整色阶与对比度验收，迁移成本为零（Tailwind 类名不变） |
| C2 | **章号 96px 去留** | 中国美学 + 空间专家：删除 | 字体专家：保留（作 mono 第二使用点） | **删除** | 与幕标重复是结构问题；字体专家保留它只是为了满足「每档 ≥2 使用点」的形式指标，不是内容理由 |
| C3 | **Hero 高度** | 中国美学：810 | 空间：900（`100svh`） | **900** | 810 在 1440×900 下仍有 90px 露出下一区块标题；900 实现「折叠线 = 章节线」。中国美学专家的 810 已在其报告中自陈「露 90px 幕标作引首」，两案实际接近，取 900 |
| C4 | **版心宽度** | 字体：未提 | 空间：1200 | **1200** | 1200 是 78px 栏宽 × 12 + 24 × 11 的整数结果；现有 1152 无法整分 |
| C5 | **背景交替层数** | 中国美学：留 3 处 | 空间：留 2 处 | **2 处**（cp + cta） | 空间专家提供了 ΔL* 实测，2 处足以制造「幕」的分隔；3 处会让 A-B-A-B 节奏回来 |
| C6 | **表单字段数** | 动效：7→5 | 空间：未提 | **5 + 2 折叠** | 两者不冲突，合并 |
| C7 | **衬线覆盖范围** | 中国美学：serif ≥90 处 | 字体：serif 9 类 | **9 类** | 中国美学专家的「90 处」是同一目标的数量表达，字体专家给出了具体类别清单。合并为「9 类，≥120 处」 |

---

## 十、实施路线图

### P0（本轮可完成，纯 CSS + 少量 TSX）

| # | 任务 | 文件 | 验收 |
|---|---|---|---|
| P0-1 | **修复令牌阶序**：`base.css` 换 5 层色阶，`dark.css` 删除 9-19/37-47/55-65 三块阶数反转 | `styles/tokens/base.css`、`dark.css` | 深色下 `--color-primary-300 = #A0C9B7`（不是 `#047857`） |
| P0-2 | **CTA 走语义对**：面板底 `--color-primary-surface`、文字 `--color-on-primary-surface` | `pages/home/HomePage.css` | 对比度 7.34:1 |
| P0-3 | **字体栈**：新增 `font-stacks.css`（7 条 local），改 `base.css:290-304`，删 `dark.css:301-303` | `styles/tokens/` | serif ≥120 处 |
| P0-4 | **字号阶梯**：替换 `type-scale.css` 九档；5 个 section 的 `--fs-h1`→`--fs-h2` | `type-scale.css` + 5 个 section CSS | H2=32、H3=24 |
| P0-5 | **节奏**：`--sect-roomy 112 / base 64 / compact 24` | `layout-composition.css` | 缝比 6.0 |
| P0-6 | **首屏**：`min-height:100svh` + `.hp-hero-foot` | `layout-composition.css` | Hero=900，首屏露出 0 |
| P0-7 | **揭示**：320ms/8px → 600ms/16px，delay 阶梯 | `HomePage.css:12-36` | |
| P0-8 | **编号语言**：删章号、幕标强化、眉标换宋体、补 en/de 的 `I` | `HomePage.css` + i18n | |

### P1（一周内）

- P1-1 背景四层（`--surface-page/band/card/hairline`），`.hp-section-alt` 6→2
- P1-2 栅格 1200/12 栏，取消 3 根伪轴
- P1-3 卡片去投影，改墨色浓淡 + 1px 界格
- P1-4 移动端 Hero 裁切复活
- P1-5 表单 5 字段 + 折叠，`hp-cta` ≤900px
- P1-6 删除 `hp-overview`，5 链接进 footer

### P2（两周内）

- P2-1 材质层（纸/瓷/绢 + 帘纹，仅 3 处）
- P2-2 滚动进度指示（1 条，线性，`@supports` 降级）
- P2-3 动效曲线三段式替换
- P2-4 `df` 区块重排（删四栏图版，6 点 2×3，1129→640）
- P2-5 全站 reduced-motion 收口

### 验收命令

```bash
# 令牌阶序（深色）
node -e "…" # 或 Playwright CDP 读取 --color-primary-300
# 字体实际渲染面
CDP: CSS.getPlatformFontsForNode → 统计 serif ≥120
# 对比度
Playwright + WCAG 公式 → CTA ≥4.5
# 高度
document.body.scrollHeight → 7348 → ≈6500
# 移动端 CTA
document.querySelector('.hp-cta').offsetHeight → ≤900
```

---
## 十一、P1 落地记录（本轮已实施 + 实测验收）

P0 与 P1 已全部落地。本节记录**实际做了什么、实测多少、以及三处被证据推翻的原始判断**。
验收脚本：`frontend/_p1.mjs`（背景/版心/图版/表单）、`frontend/_p1b.mjs`（卡片/羽化）。

### 11.1 六项 P1 的处置与实测

| # | 任务 | 处置 | 实测结果 |
|---|---|---|---|
| P1-1 | 背景四层 + `.hp-section-alt` 6→2 | **已做** | 浅色 `page #f8fafc / band #e8edf3 / card #ffffff / hairline #cbd5e1`；深色 `#020617 / #0f172a / #1e293b / #334155`（亮度方向反转）。首页 alt 使用点 **1 处**（cp），加 cta 面板共 2 层 ✅ |
| P1-2 | 栅格 1200/12 栏 | **已做（仅版心）** | 内容宽 **1088 → 1200**；容器 `max-width:79rem`。各断点实测：1440→1200、834→786、390→342，**与 §5.1 表格逐行一致** ✅。「三根伪轴」在首页 CSS 中**不存在**（仅 about.css 注释提及），无需删除 |
| P1-3 | 卡片去投影，改墨色浓淡 + 1px 界格 | **已做** | `.hp-card`：`box-shadow:none`、`1px solid var(--hairline)`、bg `--surface-card`。浅色 `#fff`/边框 `#cbd5e1`；深色 `#1e293b`/边框 `#334155` ✅ |
| P1-4 | 移动端 Hero 裁切复活 | **已做（偏离文档 2 处，见 11.3）** | 390 视口：图版 `display:block`、**342×406**；装饰带 `display:none`；`01` 门楣 `display:none`；右缘羽化仅作用于 `.hp-hero-plate__body` ✅ |
| P1-5 | 表单 5 字段 + 折叠，`hp-cta` ≤900 | **部分达成** | 字段 7→**5 可见 + 2 折叠**；`textarea rows 5→3`；`<details>` 默认关闭、零 JS。移动端 `hp-cta` **1597 → 1440**、表单块 **→795**。**未达 ≤900 / ≤520 目标**，原因见 11.2 ✅/⚠️ |
| P1-6 | 删除 `hp-overview`，5 链接进 footer | **已做** | `.hp-overview` 节点数 **0**；页脚吸收后含 `/platform /innovation /data /stories /about-platform`。全页 12→9 区块 ✅ |

### 11.2 未达成项：为什么 `hp-cta ≤900` 不可能（算术）

移动端 390 视口实测分解：`hp-cta 1440` = 文案块 **421** + 表单 **795** + 间距/内边距 224。
表单 795 的构成（逐子节点实测）：说明段 102 + 姓名/邮箱 166 + 类型 75 + 说明域 133 + 同意 75 + 折叠 44 + 提交 44 + 各段间距 ≈ 156。

要压到 520，必须再砍 **275px**。可砍的三处及其代价：
1. 说明段 102 → 删掉。**不可**：合规中性声明，删了等于让「非医疗咨询渠道」这句消失。
2. 姓名/邮箱改 2 列 → 省 83。**不可**：342px 下每列 163px，邮箱输入框放不下 `name@example.com` 占位符。
3. 标签改 placeholder-only → 省约 100。**不可**：违反 WCAG 2.5.8 触控目标与标签常显原则，且表单一旦失去标签，读屏与自动填充都会退化。

**结论**：§7.2 的「≤900 / ≤520」是未做算术的估计值。本轮已拿到该节真正可拿的收益
（字段 −2、行数 −2、折叠 +1，移动端全页 9338 → **9019**），但绝对目标需重新标定。
若确实要压到 900，正确做法是**改结构**（例如移动端把 CTA 文案折叠成一行标题），不是继续压表单 —— 那已超出 P1-5 范围。

### 11.3 三处被证据推翻的判断（本轮修正）

**修正 A — `view-box` 不是 CSS 属性。** §6.4 的代码块写 `.hp-hero-graph{ view-box:0 0 240 290 }`。
`viewBox` 是 SVG 呈现属性，无法从样式层覆盖；真做「横向裁切」必须同步缩放
`.hp-hero-nodelabels` 的百分比定位，否则节点编号会与圆点错位。
**改为**「满宽 + 右缘羽化」：描边靠 `vector-effect:non-scaling-stroke` 保持，12.8px 标签是 HTML 文字不随 SVG 缩放，两者都不失效；羽化给编辑观感且不破坏坐标对齐。

**修正 B — 羽化不能加在 `.hp-hero-plate` 上。** 该层还包含 `.hp-hero-cols`（栏名）与
`.hp-hero-legend`（图例）。整层羽化会把图例第二项的右半边字擦掉 —— 那是「虚线=关联」这条信息本身。
**改为**只作用于 `.hp-hero-plate__body`。实测：`plate__body.mask` 生效，`cols` / `legend` 均为 `none`。

**修正 C — 「卡片比带更暗」只在一半页面成立。** P1-1/P1-3 修的是「带」与「卡」的关系，
但实测 `/innovation` 等页**没有 `.hp-section-alt`**，卡片直接落在页底上：
浅色 `bodyVsCard = 1.05`、深色 `1.38`。也就是说，在这些页面上真正让卡片立起来的是
**1px 界格 + 去掉投影**，不是 ΔL* 跳变。§5.4 的「ΔL* 4.7 / 6.4」只在**带内**成立。
这一点必须写清楚，否则「四层已修好」会被误读成「所有页面卡片都浮起来了」。

### 11.4 验收命令（可复跑）

```powershell
cd D:\RMFOODFP\frontend
node _p1.mjs      # 背景四层 / 版心 / 图版 / 表单 / 页脚 / overview
node _p1b.mjs     # .hp-card（/innovation）+ 移动端羽化 + CTA 面板
```

---

## 十二、P2 落地记录（本轮已实施 + 实测验收）

P2 五项已落地，其中 **P2-1（材质层）在用户看过截图后被整体撤回**（见 12.7）。本节记录**做了什么、实测多少、以及被证据推翻或被用户否决的判断**。
验收脚本：`frontend/_p2.mjs`（材质/进度/曲线/reduced-motion/df）、`frontend/_p2b.mjs`（卡片/页脚/全路由）。

### 12.1 五项 P2 的处置与实测

| # | 任务 | 处置 | 实测结果 |
|---|---|---|---|
| P2-1 | 材质层 纸/瓷/绢 + 帘纹 | **已实施 → 已整体撤回**（见 12.7） | 实施时实测：帘纹 `texturedCount = 3`、带/纸 1.28:1、正文/纸 16.4（AAA）。**撤回后**：`texturedCount = 0`、页底回 `#f8fafc`、带回 `#e8edf3`、页脚回 `#ffffff`；令牌（`--surface-paper/-silk/-band-paper`、`--texture-xuan`、`--shadow-lacquer`）已从 `base.css`/`dark.css` 删除 ⛔ |
| P2-2 | 滚动进度 1 条 | **已做** | `#hp-scroll-progress`：`2px` / `z-index:55` / `animation-timeline: scroll(root)` / `linear`。**零 JS、零滚动监听**。reduced-motion 下 `display:none`；390 视口 `display:none`；`@supports not` 兜底 `display:none` ✅ |
| P2-3 | 动效曲线三段式 | **已做** | reveal `rise`；CTA 底色 `rise 200ms` + 位移 `spring 120ms`；nav 抬升 `settle`；移动菜单/语言浮层 `settle`；箭头 hover `rise`。首页 CSS 已无裸 `ease` 与 `ease-out` ✅ |
| P2-4 | df 区块重排 | **部分达成**（见 12.2） | 「四栏·六记号」图版 DOM 已删：`dfFig=false`、`dfLanes=false`、账本 6 行保留。区块 **1129 → 919**；全页 7230 → **7028**。**未达 640** ⚠️ |
| P2-5 | reduced-motion 收口 | **已做** | 唯一权威落点 `styles/accessibility/environment.css`。实测 reduce：进度条 `display:none`、reveal `transform:none` / `opacity:1`、`transition-duration 1e-05s`、`scroll-behavior:auto` ✅ |

### 12.2 未达成项：df 为什么是 919 而不是 640

§5.5 给 df 的目标 640 是**按「删图版 + 6 点改 2×3 卡片」两个动作一起算的**。
但 6 张卡片在本轮之前就已经改成了**单列账本**（透明底 + 界格 + 行序 `01–06`），
理由写在 `data-foundation.css` 原注释里：这一节的内容是「可比较的量」，表格是它的本征形式，
卡片边框会暗示「六个独立产品」。**账本是比 2×3 更好的方案**，所以只执行了「删图版」。

结果：1129 → **919**（−210，−18.6%），全页 7230 → **7028**。
要再压到 640 必须把账本改回卡片网格 —— 那是**用信息形态换像素**，不该做。
**结论：640 这个数字随「6 点改 2×3」一并作废，正确基线是 919。**

### 12.3 帘纹只落 3 处（实测口径，已被 12.7 撤回）

验收方式不是数选择器，而是在运行时统计「`background-image` 含 `repeating-linear-gradient` 的元素数」：

```js
Array.from(document.querySelectorAll('*'))
  .filter(e => getComputedStyle(e).backgroundImage.includes('repeating-linear-gradient')).length
// 实施时 = 3；撤回后 = 0
```

实施时命中：`.hp-page`（纸）、`.hp-section-alt`（带）、`footer`（绢）。**正文区与账本 0 命中。**
这条断言比「我记得只写了 3 条规则」强，因为它防的是后代元素继承或意外串联。
撤回时用同一条断言验证「确实一个都没留下」——`texturedCount = 0`。

### 12.4 五处被证据推翻或收敛的判断

**修正 D — 「瓷」在首页没有落点，故不发布。** §4.4 给了 `--surface-porcelain(#FCFBF9)` 与 `--shadow-paper`。
但 P1-6 删掉 `PlatformOverview` 之后首页已无 `.hp-card`，P2-4 又把 df 的 6 张卡片改成单列账本。
即「素笺·界格」收敛后的首页**没有任何浮起来的卡片面**，瓷无从附着。
实测确认：`/innovation` 的 `.hp-card` 背景是 `rgb(255,255,255)`（`--surface-card`，不在 `.hp-page` 作用域内），
而首页 `.hp-card` 节点数 = **0**。写一条 `.hp-page .hp-card{...}` 是零命中规则 —— 永不生效，还会误导后来者。
**处置：两个令牌都不发布**，在 `base.css` 原地留注释说明「若将来重新出现卡片，瓷的正确做法是 inset 釉光，不是整串 `--shadow-paper`」。

**修正 E — 绢做「带」只有 1.09:1，必须压深一档。** 首版把 `.hp-section-alt` 直接设为 `--surface-silk(#efebe4)`，
实测带 vs 纸底 = **1.09:1**（浅）/ **1.05:1**（深），低于 P1 自己确立的基线（带 vs 卡 1.18），带会读成「什么也没发生」。
**新增 `--surface-band-paper`**：浅 `#e1dacd`（**1.28:1**）、深 `#212925`（**1.29:1**，方向相反 —— 暗色下带更亮）。
绢保留给页脚（有 top hairline 兜底，1.09 可接受）。

**修正 F — §5.5 的「6 点改 2×3」已被账本取代。** 详见 12.2。这一条不是失败，是方案升级后目标过期。

**修正 G — `dark.css` 把 `--ease-spring` 悄悄覆写成了 `--ease-rise`。**
`dark.css:323` 原本写 `--ease-spring: cubic-bezier(0.16, 1, 0.3, 1)`，与 `--ease-rise` **完全同值** ——
即暗色下「按压回弹」被降级成「起势」，过冲消失，按压比浅色更平。
这正是 §6.1 点名 `--ease-spring 名存实亡` 的同一缺陷，只是 P0 当时只修了 `base.css`，漏了暗色覆写。
实测：修复前暗色 CTA `transform 0.12s cubic-bezier(0.16,1,0.3,1)`，修复后 `cubic-bezier(0.34,1.32,0.64,1)` ✅。
**动效曲线与主题无关**，不应随明暗切换；已在原地留注释防止再被覆写。

**修正 H — `.hp-page` 的内联 `background` 必须删掉，否则材质永不生效。**
根节点原本带 `style={{ background: 'var(--bg-canvas)' }}`，内联样式优先级高于样式表，
`HomePage.css` 里写多少材质规则都会被它压住。
**处置：删除内联 `background` 与 `color`，改由 `.hp-page` 规则承载。**

### 12.5 验收命令（可复跑）

```powershell
cd D:\RMFOODFP\frontend
node _p2.mjs      # 材质令牌 / 帘纹计数 / 进度条 / 三条曲线 / reduce / 移动端
node _p2b.mjs     # .hp-card（/innovation）/ 页脚材质 / 全路由无横向滚动
```

### 12.6 仍未做的（明确划出边界）

- **全站换纸**：`--bg-canvas` 仍是冷白 `#f8fafc`。首页这一张纸是**作用域内**的，
  `/platform`、`/data`、登录页等仍是屏幕冷白。全站换肤要改 500+ 处引用，是一次独立决策。
- **暖墨**：正文仍是 `#0f172a`（冷黑），§4.5 表的 `#2E2924`（暖墨）未落地 —— 同上，属全站级改动。
- **`--ease-carry` 在首页无消费者**：§6.3「明确说不」已排除视差与 sticky，
  首页不存在长距离位移，硬造一个消费者才是真的错。令牌保留给后续面板类动效。
- 页脚在 reduced-motion 下的 `margin-top` 复位规则（`HomePage.css` 旧块）指向 `.hp-hero-motif-band`，
  而该元素自 P1-4 起恒为 `display:none` —— 属死规则，待清理（P3）。

### 12.7 撤回记录：材质层（P2-1）被用户否决

这是本轮**唯一一次实施后整体回滚**，必须留在文档里，因为它是一条关于「谁有最终否决权」的记录。

**过程**：P2-1 按 §4.4 落地——页底改暖白纸 `#f7f5f1` + 1.2% 帘纹，带改 `#e1dacd`，页脚改绢 `#efebe4`，浮层阴影改暖黑。
所有可量化指标都通过：正文/纸底 **16.4:1（AAA）**、带/纸底 **1.28:1**、帘纹命中数精确为 3、暗色方向反转正确。
用户看过截图后反馈：**「首页的页面背景还是调回来，感觉不好看。」**

**处置**：P2-1 整体撤回，不做「调淡一点」的折中。理由：
- 材质层的收益是**近看**的（凑近才看得见经纬），代价是**整页观感**——这是一个不对称的赌注，赢面小；
- 我已经说明过自己无法查看截图，那么在这类纯观感判断上，**用户的判断就是唯一有效的证据**，不该用「实测达标」去反驳；
- 折中（把 1.2% 降到 0.5%）只会得到一个「既没有材质感、又多了点噪点」的中间态，不如干净回退。

**撤回范围**（全部可验证）：

| 项 | 撤回后实测 |
|---|---|
| 页底 | 浅 `rgb(248,250,252)` / 深 `rgb(2,6,23)`（原 `--bg-canvas`）✅ |
| 帘纹 | `texturedCount = 0`；`.hp-page` / `.hp-section-alt` / `footer` 的 `background-image` 均为 `none` ✅ |
| 带 | `rgb(232,237,243)`（`--surface-band`）✅ |
| 页脚 | 浅 `rgb(255,255,255)` / 深 `rgb(15,23,42)`（`site-footer.css` 自带）✅ |
| 浮层阴影 | 回 `0 12px 32px rgba(15,23,42,.12)` ✅ |
| 令牌 | `--surface-paper` / `--surface-silk` / `--surface-band-paper` / `--texture-xuan` / `--shadow-lacquer` 从 `base.css`、`dark.css` **删除**（不留零消费者死令牌）✅ |

**P2-2 / P2-3 / P2-4 / P2-5 未受影响**，全部保持生效：
进度条仍 `animation-timeline: scroll(root)`、CTA 仍 `rise 200ms + spring 120ms`、df 仍 919、reduced-motion 收口仍在。

**一条可复用的教训**：截图体积是判断「纹理是否可见」的廉价代理指标。
整页 1.2% 帘纹让 `desktop-light.png` 从 **300KB 涨到 1433KB（4.8 倍）**，因为 1440×7028 的每个像素都被扰动、PNG 无法压缩；
撤回后回到 **284KB**。**如果一张「几乎看不见」的纹理让 PNG 涨了 5 倍，那它其实一点也不看不见。**

---

## 十三、排版规范化与页脚重设计（本轮）

用户提出两件事：**「首页的排版存在问题」** 与 **「页脚设计存在严重问题」**。
本轮不引入新的设计语言，只做一件事：把页面拉回项目**自己写的**规范。

### 13.1 方法：两条独立审计线 + 度量裁决

派两位专家各做一次**只读、不共享上下文**的独立审计，再用我自己的度量复核。
这个顺序是刻意的 —— 前几轮我吃过「先有结论再找证据」的亏。

| 审计线 | 产出 | 结果 |
|---|---|---|
| 排版审计（`typo-auditor`） | 扫描 92 个文本元素 × 3 视口，用 `Range.getClientRects()` 逐字测折行、CDP `getPlatformFontsForNode` 测**实际渲染字体** | 15 条缺陷，**纠正了我 2 条判断** |
| 页脚审计（`footer-auditor`） | 逐条核对比度、触控目标、14 条链接、栅格数学、明暗两态 | 8 条 P1 + 14 条 P2，**纠正了我 1 条判断** |

**为什么这个顺序重要**：我先前凭 DOM 度量判定的三条结论，有两条被证据推翻（见 §13.6）。
如果我先动手再找依据，那两条错误就会被写进代码。

### 13.2 排版：缺陷与修复

| # | 缺陷 | 实测证据 | 修复 |
|---|---|---|---|
| T1 | **页脚根本没吃到九档令牌** | 在 `/`、`/docs` 的 `footer` 上读自定义属性：`--fs-body`、`--fs-caption`、`--lh-body` **全部 UNDEF**（只有 `/landing` 有值）。根因：`type-scale.css` 的作用域是 `:is(#hp-main, .lp-root)`，而页脚在 `<main>` 之外 | `:is(#hp-main, .lp-root, **.sf-root**)`，两处（主块 + 移动端地板） |
| T2 | **h2 行高用错档** | 5 个 section h2 的行高 = 字号 × **1.2**（= `--lh-h1`），而令牌 `--lh-h2` = 1.3。32px 两行时行盒只有 38.4px，上下墨迹几乎相接 | 5 处 `var(--lh-h1)` → `var(--lh-h2)` |
| T3 | **h2 版心不一致** | 5 个 h2 中 4 个 704px，`hp-if-head` 那个 **1200px**。根因：另外四节都有 `max-width: 44rem`，本节没有 | `.hp-if-head { max-width: 44rem }` |
| T4 | **基准字号 17px 不在阶梯上** | `body` 渲染 17px（`--text-body-apple`），`html` = 16px，九档 `--fs-body` = 1rem。页脚 `<li>` 17px 套 `<a>` 16px，同一行两种字号 | `body { font-size: 1rem }` |
| T5 | **中文图注用等宽字体** | CDP 实测一条中文图注内 **37 个汉字落 STSong、3 个拉丁落 Consolas** —— 一行两套字体、两套 x-height。根因：`--font-mono` 指向 JetBrains Mono，项目不加载，落到 Consolas，而 Consolas 无中文字形 | `.hp-plate-caption` 的 `--font-mono` → `--font-sans` |

### 13.3 页脚：为什么说它「严重」

严重不在于难看，而在于**有几处会真的坏掉**，其中一处连检查都测不到：

**F1 · 一个死链，而且只在开发环境坏**
页脚「API 参考」指向 `/api-docs`。`vite.config.ts` 的代理键写作 `'/api'`，Vite 按前缀匹配，
于是 `/api-docs` 被转发给 FastAPI：

```
curl http://localhost:3000/api-docs
→ HTTP 404  application/json  {"detail":"Not Found"}
```

关键细节：**生产 nginx 全部写的是 `location /api/`（带斜杠）**，所以这个路由在生产是正常的。
也就是说这是一个「只在 localhost 上坏」的 bug，根因是 dev 与 prod 语义不一致。
修复是把代理键改成 `'/api/'`、`'/uploads/'`，与 nginx 对齐。

> 顺带说明为什么客户端导航一直没暴露它：SPA 内 `<Link>` 不发 HTTP 请求，
> 只有新标签页打开 / Ctrl+点击 / 直接输 URL / 爬虫才会拿到那串 JSON。

**F2 · 一个溢出，被 `overflow-x: clip` 静默吞掉**
`/de/` @390：`footer.scrollWidth = 462` vs `clientWidth = 390`，溢出 **72px**。
德语标签 "Netzregistrierung der öffentlichen Sicherheit"（44 字符）+ `whitespace-nowrap` 撑破容器。
而 `mobile.css` 对 `body` 施加了 `overflow-x: clip` → **不出滚动条、不报错、文字直接被切掉**。
常规的「`document.body.scrollWidth === clientWidth`」检查完全测不到它（body 仍报 390）。
修复：去掉 `nowrap`，`.sf-icp { overflow-wrap: anywhere }`。验收后 `390 / 390`。

**F3 · 页脚同时存在三条对齐轴**
左对齐的 6 栏栅格（x=120）、居中 768px 的声明块（`text-center max-w-3xl mx-auto`）、
左右两端的版权行。「界格」的前提是对齐轴单一 —— 页脚是全站最后一块版心，
它的轴必须和正文是同一条。

**F4 · 墨色坍缩成单值**
`base.css:281-282` 里 `--text-secondary` 与 `--text-muted` **同值**（都是 neutral-700 `#334155`）。
于是页脚 7 个文本角色（品牌宣言/列标题/链接/地址/免责/备案/版权）计算色**全部 `rgb(51,65,85)`**。
「墨色代投影」在这套页脚上只剩一级墨。

**F5 · 列分配失衡**
联系列只有 2 条内容却独占 1/6 栅格（173px），桌面实测列高 281px 里 **155px 是空白**；
移动端它与 5 条的「公司」列同排，右侧整块空洞。

**F6 · 版权行文本粘连**
`© 2026 莱茵（厦门）分子生物科技有限公司公安联网备案 闽ICP备2025096032号-2`
分隔只有一个 `ml-2` 的 8px margin —— 文本层、读屏、复制粘贴出来都是连读的一句话。

**F7 · 一个什么都不做的链接**
「微信」的 `href` 是 `"#"`，实测点击后 URL 变 `/landing#`、`scrollY` 不变（4137 → 4137）。

### 13.4 页脚重设计

结构从 5 块改成 4 块，栅格 6 栏改 12 栏：

```
改前：品牌(2) 平台(1) 资源(1) 公司(1) 联系(1)      → 12 条链接 + 2 条联系
改后：品牌+联系(3) 平台(3) 资源(3) 公司(3)          → 联系方式并入品牌块
```

三列**等宽**是刻意的：列宽不等会让三列的标题基线看起来像三种层级；
底部参差是页脚的常规形态，比「等宽但每列硬凑条数」更诚实。

| 改动 | 解决 | 依据 |
|---|---|---|
| 联系方式并入品牌块 | F5 | 联系本质属于「谁 + 怎么联系」，不属于导航 |
| 声明块改左对齐 + `34em` | F3、行宽 63 字 → 34 字 | 与栅格共用同一条轴 |
| 版权行加 `<span class="sf-sep">·</span>` | F6 | 文本层要有真分隔符，不能靠 margin |
| `--sf-muted` → `neutral-500`，链接提到 `--sf-text` | F4 | 只重绑 `.sf-root` 内的变量，不动全局 |
| 列标题 `--sf-secondary` + `fw600` + `ls:0` | 层级倒挂 | 标签靠「更小 + 更浅 + 更重」三重区分 |
| `.sf-icp { overflow-wrap: anywhere }` | F2 | 德语 44 字符标签必须能断 |
| 删除微信项 | F7 | 宁可少一个入口，不留一个假装能点的洞 |
| 社交图标补 `:focus-visible` | 深色态焦点环 2.42:1 → 6.9:1 | 未达 WCAG 1.4.11 的 3:1 |

**过程中自己引入又抓回来的一个 bug**：分隔符我先写了 `color: var(--sf-divider)`，
而 `--sf-divider` 指向 `--border-subtle`（`rgba(0,0,0,0.04)`）—— 那是给 1px 界格线用的，
拿来画字形实测计算色 `rgba(0,0,0,0.04)`，白底上几乎不可见，等于没加分隔符。
**令牌的类型（线色 vs 字色）不能混用**，已改 `--sf-muted`。

### 13.5 验收（可复跑：`frontend\_v1.mjs`）

| 项 | 改前 | 改后 |
|---|---|---|
| 页脚令牌 `--fs-body` | `UNDEF` | `1rem` ✅ |
| 页脚令牌 `--fs-caption` @390 | `0.8rem`（吞掉 13px 地板） | `max(13px, .8125rem)` ✅ |
| h2 行高比 | 1.2（5 处） | **1.3**（全部）✅ |
| h2 宽度 | 704×4 + **1200**×1 | 704×5 ✅ |
| `/de/` @390 页脚溢出 | 462 / 390（+72） | **390 / 390** ✅ |
| 中文图注字体 | 汉字 STSong + 拉丁 Consolas | 全部 Inter ✅ |
| 页脚墨色层级 | 1 级（#334155 ×7） | **3 级** #0f172a / #334155 / #64748b ✅ |
| 页脚对比度最小值 | 7.34:1 | 4.76:1（仍 ≥AA）✅ |
| 页脚高 @1440 | 572 | **547** |
| 页脚高 @834 | 974 | **972** |
| 页脚高 @390 | 1089 | **1050** |
| 文档横向溢出 | 0 | 0 ✅ |
| 构建 | — | exit 0，18 静态页 ✅ |
| `tsc --noEmit` | — | exit 0 ✅ |

`--fs-caption` 在 1440 是 12.8、在 390 是 13 —— 令牌地板真正生效了（改前页脚恒 12.8）。

### 13.6 被证据推翻的三条判断

这一节是本轮最该留下的东西。

| 我原本的判断 | 审计结论 |
|---|---|
| 「页脚图注铺满 1200px = **94 字/行**，严重超限」 | **推翻**。94 是**容器容量**（1200÷12.8），实际文案单行 **38.6 字**，在 40 字限内。真缺陷是「无 max-width + 中文用等宽」，不是行宽 |
| 「同节还有 16px 图注，两种字号」 | **推翻**。那是 `.hp-if-cap` flex 包裹层的继承值；可见字形是 12.8（索引）+ 24（名称） |
| 「首页 h2 共 5 个」 | **修正**：6 个（多一个 CTA h2 = 56px，属 display 档，不该混进来比） |
| 「body 17px 与九档冲突」 | **成立**，但审计员首轮没测到 —— 它第一次测量正好落在我重启 dev server 的窗口里，抓到的是旧 CSS。我在它复测前已改完 |

**教训**：`Range`/`getClientRects` 拿到的是**渲染结果**，容器宽度不是行宽。
我之前一直用「元素宽度 ÷ 字号」当行宽用，这个换算只在文本确实占满一行时才成立。
**容器容量 ≠ 实际行宽**，这是两个不同的量。

### 13.7 仍未做的（明确划出边界）

- **`/landing`、`/docs` 等页的页脚版心是 1088，首页是 1200**（差 112px）。
  这不是漏改：`info` 变体挂在 `PublicLayout` 上，其页面容器是 `max-w-4xl`/`max-w-6xl`，
  强制页脚 1200 会让页脚比正文宽 300px。**页脚宽度跟随所在页面的容器**是正确行为，
  但它确实让同一个共享组件有两种宽度 —— 记为已知项，不改。
- **16px 正文仍有 7 种行高**（1.0 / 1.43 / 1.5 / 1.6 / 1.65 / 1.7 / 1.75），
  只有 45% 命中 `--lh-body`。收口需要改 `typography.css` 的 `body{line-height:1.6}`
  与 `p{line-height:1.6}`，会牵动全站 500+ 处，不在本轮范围。
- **`p { font-size: var(--text-body) = 15px }`**（`typography.css:137`）是阶梯外的潜伏值，
  目前被子元素覆盖，无渲染影响。同样待单独立项。
- **`--fs-caption` 的 `max(12.8px, 0.8rem)` 与移动端 `@media` 地板双轨**：
  读令牌无法预测移动端值。建议收敛为单一 clamp。
- **`bare` 变体的两个源码隐患**（`hidden md:flex` 让 <768 整个管理台页脚消失；
  `paddingBottom: 64px` 无媒体查询，≥1024 仍留 64px 死白）。管理台路由 401 跳转，
  本轮无法实测，故不改。
- **微信入口**已删除而非替换：要放就该是二维码浮层，这需要素材，不是代码问题。

### 13.8 用户否决与二次裁决

用户原话：

> 「你又乱改，页面最底部的『本网站的内容仅供全球地区的医疗卫生专业人士参考。』以下不要乱动，调回原样。需要调整的内容『集成中医药知识图谱与生物活性肽数据库，结合多目标优化算法，为药食同源功能性食品的配方研发提供智能化辅助』是这个模块位置，设计存在问题，请你组织设计专家团队进行专业处理。」

这次否决推翻的是 §13.4 里两处**我自认为在改良**的改动。记录在案，因为它暴露了我的判断偏差。

#### ① 底部区段：逐字回滚（已验证）

| 项 | 我改成的 | 回滚后 |
|---|---|---|
| 声明块对齐 | 左对齐 + `34em` 限宽 | `text-center` + `max-w-3xl mx-auto` |
| 声明行距 | `mt-2` | `mt-3` |
| 版权行 | `.sf-copy-row` / `py` 改 `padding-block` | `py-4` + `items-center` |
| 分隔符 | `<span class="sf-sep">·</span>` | 删除，回到 `ml-2`（8px） |
| 备案号 | `.sf-icp` + `overflow-wrap:anywhere` | `whitespace-nowrap` |
| 字号 | 统一收到 `--fs-caption` 12.8px | `--text-caption` 12px |

**验证方式（不是目测）**：把 `ComplianceNotice` + `CopyrightRow` 两段函数
去掉所有注释后与 `git HEAD` 比对 —— 实质代码行数 33 : 33，`Compare-Object`
零差异。渲染侧实测也一致：`12px` / `text-center` / 768px / 版权行宽 457px /
`ml-2` = 8px / `whitespace-nowrap` / `sepCount=0`。

**代价（明确接受）**：`/de/` @390 页脚 `scrollWidth 418 / clientWidth 390`
（+28px，被 `overflow-x: clip` 静默裁切）**回来了**。这是 HEAD 就存在的缺陷，
不是本次引入 —— 按「调回原样」的要求原样保留。要修只需给那个 span 加
`overflow-wrap: anywhere` 并去掉 `nowrap`，属独立决策。

#### ② 品牌陈述：我的第一次尝试是错的

我的第一版方案是「品牌列 3→5 栏 + 导航收进 7 栏容器切 3 等分 + `text-wrap: balance`」。
独立专家（`brand-statement-expert`）用实测把它否掉了，四条理由全部成立：

| 我的假设 | 实测 | 结论 |
|---|---|---|
| `text-wrap: balance` 让末行不孤立 | **它收窄行盒**：@1440 481→416px（26 字/行），@1024 381→**272px**（17 字/行），@390 342→**272px** | 等于把修复原样取消 |
| 加宽到 5 栏就够 | 4 栏 = 378.7px = **23.7 字**，仍低于中文下限 25 字；30 字需 ≥480px = 5.07 栏 | 12 栏体系里列内**不可能**达标 |
| 只影响品牌列 | 联系方式被一起拉到 481px，内容仅 143px → 右侧 338px 空白 | 正是 §13.3 F5 声称修掉的空洞，被我改回来了 |
| @1024 也改善 | 5 栏 @1024 = 381px = 23.8 字/行（加 balance 后 17） | 未达标 |

**专家补充的、我漏掉的三个事实**：
1. 陈述是 **51 个字符**（49 汉字 + 2 个全角逗号），不是我说的 55；折 **3 行**不是我说的 4 行。
2. **拉丁语才是重灾区**：@1440 陈述 zh 3 行 / en **7 行** / de **8 行**；德语页脚 708px vs 中文 524px，多出的 184px 几乎全来自陈述。这不是「中文排版小瑕疵」，是**最差语种决定页脚高度**的结构缺陷。
3. @1024 是**全站最差档**：品牌列 216px = **13 字/行**，是下限的 52%。

#### ③ 最终方案：把陈述从列里拿出来，做成通栏「题跋」

设计判断：一句 51 字的品牌陈述在编辑形态上不是「栏内条目」，而是页脚的
**题跋（colophon）** —— 中文卷末题识的位置。它独占栅格之后一整行，
1px 界格与上方索引区分离，左缘仍在 A 轴（x=120，与陈述原位完全重合，
**不新增对齐轴**）。

```
改前：品牌(3) 平台(3) 资源(3) 公司(3)          ← 陈述挤在 276px 列里
改后：品牌(3) 平台(3) 资源(3) 公司(3)          ← 导航列宽 100% 还原
      ─────────────────────────────────
      品牌陈述（34em / 34 字 / 2 行）           ← 题跋行
```

**导航三列宽度、字标、联系方式全部还原为原值**，本次只搬动一个节点。

| 视口 | 陈述宽 | 字/行 | 行数 | 页脚高 |
|---|---|---|---|---|
| 1440 zh | 544 | **34** | 2 | 593 |
| 1024 zh | 544 | **34**（原 13） | 2 | 593 |
| 834 zh | 544 | **34** | 2 | 943 |
| 390 zh | 342 | 21（16px 正文物理上限） | 3 | 1078 |
| 1440 en | 544 | 4 行 | 4 | 679 |
| 1440 de | 544 | 4 行（原 8 行） | 4 | **695**（−13） |

**代价**：桌面中文 +69px（524→593），比 HEAD 的 572 高 21px；
en +14、de −13、834 −6、390 +21（HEAD 1089 → 1078）。

**为什么接受这个代价**：它是唯一在 ≥1024 全部档位都守住 30–34 字的结构。
三语合并看是净收益 —— 德语从 8 行降到 4 行，中文只是「51 字从 17 字/行
改成 34 字/行」的必然代价。

#### ④ 本轮新增的教训

**`text-wrap: balance` 是有代价的，不是免费的美化。** 它通过收窄行盒来平衡
各行长度，所以在「元素很宽、文本很短」时会让每行变短。它只适用于
「行数已定、末行过短」的短标题；用在正文段落上会把行宽改小。
我上一轮把它当成「让折行更好看」的通用手段加在了两处，其中一处就在本次
被推翻的这个模块上。

## 十四、页脚「网站地图」：IA 裁决与 UI/UX 重设计（本轮）

> 触发：用户三次指向页脚三列链接区（「website map」）。前两轮先出核查报告，
> 第三轮「授权给你专业处理，同时对应的 UI/UX 也进行专业设计」。
> 完整核查证据见 `SITEMAP-AUDIT.md`（三路独立专家：IA / 视觉排版 / 可用性无障碍）。

### 14.1 第一件事：它不是网站地图

| 事实 | 证据 |
|---|---|
| SPA 内**无** `/sitemap` 路由 | `App.tsx` 路由表 |
| 站内**有** `/sitemap.xml`（200，7 条 URL） | `/`、`/en`、`/de`、`/landing`、`/databases`、`/formulas`、`/formulas/cases` |
| 页脚**无任何链接**指向它 | 12 条 href 实测 |
| 页脚 12 条与 sitemap.xml 的 7 条**完全不对应** | 交集仅 `/`、`/en`、`/de` |
| AX 结构无 sitemap 语义 | `contentinfo` → 3 个 `navigation`，无 sitemap role/label/heading |
| 覆盖度 | 公开路由 19 条，页脚收录 12 条 |

**裁决：它是「三列精选页脚导航」，不是网站地图。** 页脚的职责是策展，不是索引全站；
真 sitemap 需要单一地标 + 完整性 + 层级，属独立页面（机器的用 `/sitemap.xml`）。
因此本轮**不新增** sitemap 区块，也不链到 `/sitemap.xml`（对人不产生价值）。
`/whitelist-apply` 实测已从 `LoginPage.tsx:176` 可达，故不塞进页脚。

### 14.2 IA 变更（依据，逐条）

| # | 变更 | 依据 |
|---|---|---|
| 1 | 列名「平台」→「产品」 | 原列名与首项「平台能力」互相复述 |
| 2 | 产品列 4 项**全部复用顶栏键** `pages.home.nav.links.*` | 同路由两名：`/platform` 顶栏「平台能力」/页脚「产品平台」，三语皆分叉 |
| 3 | 删除 `common.footer.nav.{platform,innovation,data}` 三键 | 变更 2 后无引用（已 grep 确认） |
| 4 | `/about` 改名「公司简介 / Company Profile / Firmenprofil」 | **德语下 `/about-platform` 与 `/about` 都叫「Über uns」**，同列相邻两条同名不同目标（WCAG 2.4.4）；英文 About / About Us 同样难分辨 |
| 5 | 隐私政策 / 服务条款移出「公司」列 → 题跋带右端 | 公司列 5→3，三列内容底差 **88px→44px**；法务回到常规位置。**未进入底部冻结区** |
| 6 | 列标题 `h3` → `h2`，`aria-label` → `aria-labelledby` | `/api-docs` 全页仅 `h1` 紧接页脚 `h3`（跳级）；原 nav 的 aria-label 与内部 h3 文案完全相同，读屏连报两遍 |
| 7 | 7 条仅中文的链接加 `hreflang="zh-CN"` | `/docs` `/api-docs` `/faqs` `/about` `/careers` `/privacy` `/terms` 目标页正文硬编码中文 |

`/about` 与 `/about-platform` 是**两个不同页面**（前者公司简介含 6 个发展里程碑，455 字；
后者平台介绍 1878 字），故都保留，只改名。

### 14.3 为什么没做「4/4/4 对齐」

为凑平列数而增删链接，等于用排版压力制造没有价值的入口。
三列内容底 44px（正好一行）配题跋带界格，参差被框住即可读作留白。
**这是编辑判断，不是漏排。**

### 14.4 UI/UX 设计决策

| 决策 | 数值 / 做法 | 理由 |
|---|---|---|
| 题跋带界格显影 | `--sf-divider`（`rgba(0,0,0,.04)` → 有效色 `#f5f5f5`，**1.09:1**）→ `--sf-border`（`#e2e8f0`，1.23:1） | 页脚顶线可见、内部三条线不可见，是同一种线的两种表现，属缺陷 |
| 法务链接层级 | caption 12.8px + `--sf-muted`（浅 4.76:1 / 深 6.96:1），触控仍 44px | 法务是三级信息，与主墨链接（16px / `--sf-text`）拉开 |
| 列标题保留 caption 档 | 12.8px / 600 / `--sf-secondary` / `letter-spacing:0` | 字号、字重、墨色三重区分已足；升 16px 会与链接同级，升 19px 会压过链接。**不新增 14px 档** |
| 移动端栅格 | `<768` 两栏 + 末列 `col-span-2`；`768–1023` 三栏等宽；`≥1024` 十二栏 | 原 `<1024` 恒两栏，第三列被挤到下一行且右侧 155–377px 全空 |

### 14.5 级联污染修复（P0，非本区但被本区暴露）

`LandingPage.css` 的 `html[lang^="zh"] .lp-root :is(h1,h2,h3,h4)` 特异性 (0,2,2)，
而共享页脚渲染在 `.lp-root` **之内**、`<main>` **之外**（实测 `.lp-root` 下 15 个标题，
12 个在 main 内，3 个是页脚 `.sf-heading`）。于是落地页的中文标题归零把页脚列标题的
`font-weight` 从 600 压成 400 —— 深色 `/landing` 的列标题变成 12.8px/400/`#cbd5e1`，
与法务小字 12px/400/`#cbd5e1` 同色同重、只差 0.8px，层级完全塌陷。

同类外溢：`html[lang^="zh"] .lp-root :is(p, li) { text-wrap: balance }` 把品牌陈述
从 34/17 字、544px 压成 **26/25 字、416px**（balance 靠收窄行盒平衡行宽，用在正文段落上
等于把行宽改小 —— 与 §13 记录的结论同一条）。

**修法：作用域收到 `.lp-root main`**（含移动端 `!important` 救援那条），三处。
不用 `:not(.sf-root *)`，避免依赖 Level 4 复杂选择器。

### 14.6 实测验收（改前 → 改后）

| 指标 | 改前 | 改后 |
|---|---:|---:|
| 页脚高 @1440 zh | 593 | **549** |
| 页脚高 @1024 | 593 | **549** |
| 页脚高 @834 | 943 | **665** |
| 页脚高 @390 zh | 1078 | **1046** |
| 页脚高 @1440 de | 695 | **651** |
| 页脚高 @390 de | 1335 | **1283** |
| 三列内容底极差 @1440 | 88px | **44px** |
| @834 列宽 | 377 / 377 / 786（第三列落单） | **241 × 3** |
| @390 第三列 | 155 落单，右侧 187px 全空 | **跨 2 栏 342px** |
| 深色列标题 | 12.8 / **400** / `#cbd5e1` | 12.8 / **600** / `#cbd5e1` |
| `/landing` 品牌陈述 | 416px（26/25 字，balance 外溢） | **544px（34/17 字）** |
| 题跋带界格对比度 | 1.09:1 | **1.23:1** |
| 德语重复标签 | `Über uns` × 2 | **0 重复** |

其余保持：12 条链接全部可达、`localePath` 正确、Tab 顺序 = 视觉顺序、
对比度全过 AA（法务最低 4.76:1）、触控全 ≥44px、中文 `letter-spacing` 计算值 `normal`、
三视口 × 三语无未翻译键、页面无横向溢出。
`/de` @390 的 `footer.scrollWidth 418` **未变**（属版权行冻结区，本轮按要求未动）。

### 14.7 本轮未做（需内容侧决策，非代码可解）

`/docs` `/api-docs` `/faqs` `/about` `/careers` `/privacy` `/terms` 七页正文硬编码中文
（`DocsPage.tsx` 无 `useTranslation`）。页脚标签已翻译，但目标页没有对应语言 ——
en/de 用户点进去会读到中文，刷新后 `html lang` 回落 `zh-CN`。
三选一需拍板：补翻译 / 标签不翻译 / 标注「仅中文」。本轮只加了 `hreflang="zh-CN"`。

## 十五、边界：这次评审做不到什么

必须诚实说明：

1. **无视觉输入**。本次评审发起时，当前模型**不具备图像输入能力**，所有结论建立在 DOM 度量、CSS 令牌解析、源码阅读之上，**未经过像素级视觉判断**。这意味着：
   - 我能确认「宋体只覆盖 32 处」，但**不能**确认「H1 的 96px 宋体在 1440 下看起来是否气韵足够」。
   - 我能确认「卡片与带同色、对比 1.05:1」，但**不能**确认「改后视觉层次是否真的立起来」。
   - 建议：**改完后必须由人（或视觉模型）复看截图**，尤其 C1（换色）与 C3（首屏 900）两处。
2. **截图为证但不为判据**。已抓取 6 张截图（桌面/平板/移动 × 明暗 + 登录页），存于 `.design-review/shots/`，供人工复核，但**我未查看其内容**。
3. **未做真实设备测试**。Windows 下 `SimSun` 在 12.8px 的渲染效果需实机确认；`size-adjust:104%` 是初值，需 CDP 复测。
4. **P0/P1 已落地，但验收仍是「度量级」而非「像素级」**。本文档最初是设计方案；P0 与 P1 现已实施（见第十一节）。改动前备份在 `.design-review/backup-20261216-113510/`。但由于第 1 条的限制，**没有任何一张截图是我亲眼审过的** —— 我给出的是可复跑的度量，观感仍需你或视觉模型复核。

---

## 附录：证据文件索引

| 文件 | 内容 |
|---|---|
| `.design-review/BRIEF.md` | 专家团共享简报（含 3 轮事实修正记录） |
| `.design-review/audit.json` | 桌面/深色/移动三套 DOM 度量（色彩、字号、对比度、区块位置） |
| `.design-review/tokens.json` | 531 个 CSS 令牌全量导出 |
| `.design-review/outline.txt` | 212 个元素的完整页面大纲（含字号/字重/行高） |
| `.design-review/dark-probe.json` | 深色主题三次测量对比（含被证伪的假设） |
| `.design-review/shots/` | 6 张截图（desktop-light/dark、tablet、mobile、mobile-dark、login） |
| `.design-review/page-info.json` | 每张截图的视口、主题、标题、字体族 |
| `frontend/_p1.mjs`、`frontend/_p1b.mjs` | P1 验收脚本（背景四层/版心/图版/表单；卡片/羽化） |
| `frontend/_p2.mjs`、`frontend/_p2b.mjs` | P2 验收脚本（材质/帘纹计数/进度条/曲线/reduce；卡片/页脚/全路由） |
| `frontend/_v1.mjs` | **P3 验收脚本**（页脚令牌解析/三档页脚高度/h2 行高与版心/墨色分级/`/de/`@390 溢出/深色对比度/图注字体） |

---

*本文档由 5 位专家独立评审 + 2 位独立审计员（排版、页脚）交叉复核 + 首席综合裁决生成。所有数值可追溯到实测数据；所有裁决可追溯到第 9 节；所有被推翻的判断可追溯到第 13.6 节。*
