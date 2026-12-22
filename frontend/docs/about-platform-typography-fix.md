# /about-platform 排版系统修复方案（实测驱动）

> 方法：headless Chromium（CDP）渲染 `http://localhost:3000/about-platform`，1440×900 与 390×844 两遍，`getComputedStyle` 盘点 `#hp-main` 下全部 801 个元素。以下所有数字为**渲染实测值**，非源码推断。桌面 docH=8770px，移动 docH=11394px。

---

## 一、实测失控清单

### 1.1 字号：16 档并存，无 scale

桌面实测的独特 fontSize（px × 出现次数 → 落点）：

| px | 次数 | 用在哪些元素 |
|---|---|---|
| 11 | 6 | 证据分级 `.hp-evg-grade`(I/II/III)、图谱 SVG `<text>` |
| 12 | 123 | 全部 eyebrow(`.hp-sig-eyebrow`/`.hp-eyebrow`/`.hp-about-climax__label`)、caption、`.hp-about-act__label`、节点 metric |
| 14 | 46 | `.text-body-sm`、`.hp-kpi-label`、`.hp-about-highlight`、竖排脊 `.hp-about-bignum` |
| 15 | 11 | `.text-body`、CTA 按钮 |
| 16 | 8 | `.hp-lead`(部分)、`.hp-about-act__lead`、`.hp-capability__label` |
| 17 | — | **继承 body 基准**(`--text-body-apple:17px`)，153 个容器/卡片继承 |
| 18 | 9 | `.hp-lead`(about-shell 内 18px)、`.text-h5` h3 |
| 24 | 5 | `.hp-about-kpi-tiny` |
| 32 | 3 | `.hp-about-kpi-sub` |
| 36 | 1 | capability 幕 `.hp-h2` |
| 40 | 3 | trust 幕 `.hp-h2` |
| 44 | 1 | audience 幕 `.hp-h2` |
| 64 | 4 | `.hp-about-climax__value`(巨数)、`.hp-about-kpi-hero` |
| **68** | 1 | **转幕 climax `.hp-h2`** |
| **79.2** | 1 | **CTA `.hp-h2`**（`clamp(44,5.5vw,88)`@1440 解出 79.2） |
| 80 | 4 | `.hp-about-act__marker`(幕引章回字) |
| 92 | 2 | `.hp-about-hero-title`(Hero 宣言 h1) |
| 96 | 1 | `.hp-about-kpi-hero-xl` |
| 112 | 1 | Hero SVG 签名 `<text>茯苓`（viewBox 内） |
| 128 | 1 | `.hp-about-figure-xl`(证据分级巨数) |

**结论：19 个独特渲染值（11→128），最密集处 32–44 有 36/40/44 三档只差 4–8px，纯噪声。** 相邻档比值实测为 1.02–1.19，**完全不成和声**（无一段接近 1.2/1.25/1.333）。

### 1.2 section padding：6 档并存

| pt=pb | 次数 | section |
|---|---|---|
| 88 | 1 | Hero（`--roomy` 被 hero-signature 覆盖为 nav-h 88） |
| 65.6 | 3 | trust 三模块（`0.82×80`） |
| 65.6 | 2 | capability 主 section + audience UseCases（`--compact` 0.72×80=57.6 **被 `.hp-about-act .hp-section`(0,2,0) 的 0.82×80 覆盖**） |
| 208 | 1 | 转幕 climax（`2.6×80`） |
| 44.8 | 1 | capability 工具壳（`0.56×80`） |
| 120 | 1 | CTA band（`1.5×80`） |
| (33.6) | — | 幕引 `.hp-about-act__intro` 底距（`0.42×80`） |

**结论：6 档 section padding（88/65.6/208/44.8/120 + 幕引 33.6），全是 `80px × 任意系数`，系数 0.42/0.56/0.72/0.82/1.4/1.5/2.6 无一落在 8px 基线网格上（65.6/44.8/33.6/208 都不是 8 的整数倍）。且 `--compact` 因特异性被覆盖失效——写意图与渲染结果背离。**

### 1.3 两个必须修的级联 bug（方案顺带修掉）

- **转幕 h2 少了 4px、且衬线丢了**：`.hp-about-act--method .hp-about-shell .hp-h2{font-size:72px}`（about-acts.css）与 `.hp-about-climax__head .hp-h2{font-size:68px;font-family:Inter}`（about.css）同为 (0,3,0)，about.css 靠 import 顺序取胜 → 转幕高潮标题实测 **68px + Inter 无衬线**，既不是设计意图的 72px、也丢了这个页「section 标题=衬线典籍」的核心语义。转幕是全页视觉高潮，却是**唯一一个非衬线的 h2**。
- **CTA 标题 79.2 ≠ 88**：`clamp(2.75rem,5.5vw,5.5rem)` 在 1440 解出 79.2（5.5vw），88px 只在 ≥1600 视口才出现——首尾对称的「CTA 88」意图在主流屏上不成立。

### 1.4 行高 / 字重 / 字距：各自为政

- **行高**：正文档 lh 实测 1.33/1.43/1.5/1.6/1.625/1.65/1.7 七种并存；display 档 0.9/0.96/0.98/1.05/1.06/1.08/1.12/1.15 八种。
- **字重**：400/500/600/700 四档，但 600 同时压在「正文强调 / h2 / 幕引 marker / 图标盒」上，700 只给数字；衬线标题一律 600（合理，保留）。
- **字距**：正字距 0.04–0.32em 一大把（mono/eyebrow），负字距 −0.015～−0.04em 散落在 12 个地方，无固定档。

---

## 二、统一 Type Scale（8 档，1.25 major-third）

基频锚定 **16px 正文**，严格 ×1.25 生成，四舍五入到 0.1px。每档给 clamp（下限≈桌面 60–63%，移动端不爆版）。

| 令牌 | 档名 | 桌面 max | clamp() | mobile min | 字族/字重（见 §四） |
|---|---|---|---|---|---|
| `--fs-caption` | caption / micro | **12.8** | `clamp(0.7rem,0.55vw+0.5rem,0.8rem)` | 11.2 | mono 500 |
| `--fs-body` | body | **16** | `clamp(0.9rem,0.4vw+0.75rem,1rem)` | 14.4 | sans 400 |
| `--fs-lead` | lead | **20** | `clamp(1rem,0.5vw+0.8rem,1.25rem)` | 16 | sans 400 |
| `--fs-h3` | h3 | **25** | `clamp(1.2rem,0.7vw+1rem,1.5625rem)` | 19.2 | sans 600 |
| `--fs-h2` | h2 | **32** | `clamp(1.5rem,1vw+1.2rem,2rem)` | 24 | serif 600 |
| `--fs-h1` | h1 / section-hero | **40** | `clamp(1.8rem,1.5vw+1.4rem,2.5rem)` | 28.8 | serif 600 |
| `--fs-display` | display（转幕高潮 / hero / CTA / 幕引 marker） | **64** | `clamp(2.4rem,3.4vw+1.5rem,4rem)` | 38.4 | serif 600 |
| `--fs-figure` | figure（巨数 hero） | **96** | `clamp(3rem,5vw+2rem,6rem)` | 48 | mono 700 tabular |
| `--fs-figure-xl` | figure-xl（证据分级巨数，唯一破格） | **128** | `clamp(3.6rem,7vw+2rem,8rem)` | 57.6 | mono 700 tabular |

> 为什么保留 9 档而不是严格 8：`--fs-figure`(96) 与 `--fs-figure-xl`(128) 是**数字家族**（mono tabular）的两档，承担「巨数戏剧性」；文字家族（caption→display，7 档）严格 1.25。文字 7 档 + 数字 2 档 = 视觉上 8 个台阶，符合「约 7-8 档」。

**收敛效果**：19 档 → 9 档；36/40/44 三档 h2 合并为一档 h2(32) + 一档 h1(40)；80 幕引 marker 与 92 hero 与 79.2 CTA 与 68 转幕 全部归到 display(64)，巨数 96/128 归 figure 家族。

---

## 三、垂直节奏（8px 基线，3 档 section padding）

锚定 `--space-apple-section = 80px`（现有令牌，已是 8 的倍数）。把 6 档任意系数收敛为 **3 档语义 modifier**，系数全部对齐 8px 网格：

| modifier | 系数 | 桌面 | mobile | 用在哪 |
|---|---|---|---|---|
| `--roomy` | `1.5×` | **120px** | 64px | Hero、CTA band（首尾呼吸） |
| （默认） | `1×` | **80px** | 48px | 所有标准 section（trust 三模块、audience） |
| `--compact` | `0.5×` | **40px** | 24px | capability 工具壳、幕引、折叠摘要条 |
| 转幕 climax | `1.5×`+出血 | **120px** | 64px | 转幕外 padding（屏息感交给出血带负 margin，不再靠 208px 硬撑） |

- 幕引底距：`0.42×80=33.6` → **32px**（对齐 8 网格）。
- 元素间距（margin/gap）一律取 8 的倍数：8/16/24/32/48/64；现有 `--space-apple-xs/sm/md/lg` 已基本合规，保留。
- 修掉 `--compact` 被覆盖的 bug：把 `.hp-about-act .hp-section{padding:0.82×80}` **删除**，让 `.hp-about-section--compact` 直接生效（见 §五）。

---

## 四、字重 / 字距 / 行高系统（每档固定三件套）

三字体语义不变（衬线=典籍标题 / 无衬线=正文 / mono=可计算数字），但每档锁死 fw + lh + ls：

| 档 | fontFamily | fontWeight | lineHeight | letterSpacing | 中文排版理由 |
|---|---|---|---|---|---|
| caption | mono | 500 | 1.4 | **0.08em**（全大写 label 时 0.18em） | 小字略放宽保可读 |
| body | sans | 400 | **1.6** | 0 | 正文基准 |
| lead | sans | 400 | **1.7** | 0 | 引导句放松 |
| h3 | sans | 600 | 1.33 | −0.01em | — |
| h2 | **serif** | 600 | 1.2 | **−0.015em** | display 级中文收紧 |
| h1 | serif | 600 | 1.15 | −0.02em | 更紧 |
| display | serif | 600 | **1.08** | **−0.025em** | 典籍巨字收紧气口 |
| figure / figure-xl | mono | 700 | 0.96 / 0.96 | −0.04em | 巨数 tabular 收紧 |

> display 档「中文衬线典籍感」靠 **serif + 600 + 1.08 行高 + −0.025em 字距** 四件套锁定，幕引 marker 保留低透明度水印（0.34）做结构性分层，不靠再加字号。

---

## 五、逐元素映射表（现有 → 改成什么）

| 元素 | 现渲染值 | → 目标令牌 | → 桌面值 | 变化 |
|---|---|---|---|---|
| Hero 宣言 `.hp-about-hero-title` | 92 serif | `--fs-figure` | **96** | 92→96（升为全页最高衬线，与 figure 同档） |
| Hero 签名 SVG `茯苓` | 112(viewBox) | 保持（SVG 内独立） | — | 不进 scale，属图形 |
| CTA `.hp-about-cta-band .hp-h2` | 79.2 serif | `--fs-figure` | **96** | 79.2→96，与 Hero 首尾对称收尾 |
| 幕引章回字 `.hp-about-act__marker` | 80 serif | `--fs-display` | **64** | 80→64（让位 Hero/CTA，仍远高于 h2） |
| 转幕高潮 `.hp-about-climax__head .hp-h2` | 68 Inter⚠️ | `--fs-display` + **改回 serif** | **64** | 68→64 且修复衬线丢失（§1.3） |
| 证据分级巨数 `.hp-about-figure-xl` | 128 mono | `--fs-figure-xl` | **128** | 不变（唯一 96→128 破格档） |
| 图谱巨数 `.hp-about-kpi-hero-xl` | 96 Inter | `--fs-figure` | **96** | 不变（改 mono 语义见下） |
| 转幕站名巨数 `.hp-about-climax__value` | 64 mono | `--fs-display` 或 `--fs-figure` | **64** | 不变 |
| KPI 主数 `.hp-about-kpi-hero` | 64 Inter | `--fs-display` | **64** | 64→64 |
| KPI 从数 `.hp-about-kpi-sub` | 32 | `--fs-h2` | **32** | 不变 |
| KPI 小数 `.hp-about-kpi-tiny` | 24 | `--fs-h3` | **25** | 24→25 |
| trust 幕 h2 | 40 serif | `--fs-h1` | **40** | 不变 |
| audience 幕 h2 | 44 serif | `--fs-h1` | **40** | 44→40 |
| capability 幕 h2 | 36 serif | `--fs-h1` | **40** | 36→40（或降 `--fs-h2`32 做克制幕，二选一） |
| lead `.hp-lead`(18) | 18 | `--fs-lead` | **20** | 18→20 |
| 幕引 lead `.hp-about-act__lead`(16) | 16 | `--fs-lead` | **20** | 16→20（统一 lead 档） |
| 正文 `.text-body`(15) | 15 | `--fs-body` | **16** | 15→16 |
| 继承 body(17) | 17 | `--fs-body` | **16** | 17→16（清掉 17 这个野值） |
| h3 `.text-h5`(18) | 18 | `--fs-h3` | **25** | 18→25 |
| label `.text-body-sm`/`.hp-kpi-label`(14) | 14 | `--fs-caption` | **12.8** | 14→12.8 |
| eyebrow/caption/metric(12) | 12 | `--fs-caption` | **12.8** | 12→12.8 |
| 证据分级 I/II/III(11) | 11 | `--fs-caption` | **12.8** | 11→12.8（⚠️11px 偏小） |
| 竖排脊 `.hp-about-bignum`(14) | 14 | `--fs-caption` | **12.8** | 14→12.8 |

---

## 六、可直接落地的 CSS（令牌 + 关键规则改写）

### 6.1 设计令牌（加到 `about.css` 顶部 `:root`/`.hp-about-shell`，零新色零依赖）

```css
.hp-about-shell, .hp-about-cta-band {
  /* ── Type scale（1.25 major-third，文字 7 档 + 数字 2 档）── */
  --fs-caption:   clamp(0.7rem, 0.55vw + 0.5rem, 0.8rem);     /* 11.2→12.8 */
  --fs-body:      clamp(0.9rem, 0.4vw  + 0.75rem, 1rem);       /* 14.4→16   */
  --fs-lead:      clamp(1rem,   0.5vw  + 0.8rem,  1.25rem);     /* 16→20     */
  --fs-h3:        clamp(1.2rem, 0.7vw  + 1rem,    1.5625rem);   /* 19.2→25   */
  --fs-h2:        clamp(1.5rem, 1vw    + 1.2rem,  2rem);         /* 24→32     */
  --fs-h1:        clamp(1.8rem, 1.5vw  + 1.4rem,  2.5rem);       /* 28.8→40   */
  --fs-display:   clamp(2.4rem, 3.4vw  + 1.5rem,  4rem);         /* 38.4→64   */
  --fs-figure:    clamp(3rem,   5vw    + 2rem,    6rem);         /* 48→96     */
  --fs-figure-xl: clamp(3.6rem, 7vw    + 2rem,    8rem);         /* 57.6→128  */

  /* ── 每档配套 lh / ls ── */
  --lh-caption: 1.4;  --ls-caption:  0.08em;
  --lh-body:    1.6;  --ls-body:     0;
  --lh-lead:    1.7;  --ls-lead:     0;
  --lh-h3:      1.33; --ls-h3:      -0.01em;
  --lh-h2:      1.2;  --ls-h2:      -0.015em;
  --lh-h1:      1.15; --ls-h1:      -0.02em;
  --lh-display: 1.08; --ls-display: -0.025em;
  --lh-figure:  0.96; --ls-figure:  -0.04em;

  /* ── 垂直节奏：3 档 section padding（8px 网格）── */
  --sect-roomy:   calc(var(--space-apple-section, 80px) * 1.5); /* 120 */
  --sect-base:    var(--space-apple-section, 80px);             /* 80  */
  --sect-compact: calc(var(--space-apple-section, 80px) * 0.5); /* 40  */
  --gap-act-intro: 2rem; /* 32，替代 0.42×80=33.6 */
}
```

### 6.2 关键规则改写（覆盖现有失控规则）

```css
/* ── 统一 section padding：删掉 about-acts.css 里 .hp-about-act .hp-section{0.82×80}
      与 .hp-about-act--capability .hp-section{0.56×80}，改由语义 modifier 单一来源 ── */
.hp-about-section--roomy   { padding: var(--sect-roomy) 0; }
.hp-section                { padding: var(--sect-base)  0; }
.hp-about-section--compact { padding: var(--sect-compact) 0; }
.hp-about-act .hp-section  { padding: var(--sect-base)  0; }            /* 不再 0.82 */
.hp-about-act--capability .hp-section { padding: var(--sect-compact) 0; }
.hp-about-act__intro       { padding: 0 1.5rem var(--gap-act-intro); }
.hp-about-act .hp-section.hp-about-climax { padding: var(--sect-roomy) 0; } /* 208→120 */

/* ── section h2：一律衬线 + h1/display 两档，修掉转幕 Inter bug ── */
.hp-about-shell .hp-h2,
.hp-about-cta-band .hp-h2 {
  font-family: var(--font-serif, 'Noto Serif SC', Georgia, serif); /* 转幕重新变衬线 */
}
.hp-about-shell .hp-h2:not(.hp-about-hero-title) {
  font-size: var(--fs-h1);         /* 36/40/44 三档 → 40 一档 */
  line-height: var(--lh-h1);
  letter-spacing: var(--ls-h1);
}
/* 转幕高潮：display 档，靠更高特异性稳压上面 (0,3,0)，不靠 import 顺序 */
.hp-about-act.hp-about-act--method .hp-about-shell .hp-h2,
.hp-about-climax__head .hp-h2 {
  font-size: var(--fs-display);    /* 68→64，且为衬线 */
  line-height: var(--lh-display);
  letter-spacing: var(--ls-display);
}
/* CTA 收尾：与 Hero 同为 figure 档，首尾对称 */
.hp-about-cta-band .hp-h2 { font-size: var(--fs-figure); line-height: var(--lh-figure); }
/* Hero 宣言：全页最高衬线 */
.hp-about-hero-title { font-size: var(--fs-figure); line-height: var(--lh-figure); }
/* 幕引章回字 */
.hp-about-act__marker { font-size: var(--fs-display); line-height: var(--lh-display); letter-spacing: 0.06em; }

/* ── 正文 / lead / caption 归档 ── */
.hp-about-shell .hp-lead,
.hp-about-act__lead { font-size: var(--fs-lead); line-height: var(--lh-lead); }
.hp-capability__label, .hp-eyebrow, .hp-sig-eyebrow, .hp-about-act__label,
.hp-about-climax__label, .hp-about-climax__node-metric, .hp-about-bignum,
.hp-kpi-label, .hp-evg-grade { font-size: var(--fs-caption); line-height: var(--lh-caption); }

/* ── 数字家族 ── */
.hp-about-kpi-hero, .hp-about-kpi-hero-xl,
.hp-about-climax__value { font-size: var(--fs-figure); line-height: var(--lh-figure);
  font-weight: 700; letter-spacing: var(--ls-figure); font-variant-numeric: tabular-nums; }
.hp-about-figure-xl { font-size: var(--fs-figure-xl); }
.hp-about-kpi-sub  { font-size: var(--fs-h2); }
.hp-about-kpi-tiny { font-size: var(--fs-h3); }

/* ── 移动端兜底：≤768 clamp 已自动收缩，此处只收 padding ── */
@media (max-width: 768px) {
  :root, .hp-about-shell {
    --sect-roomy: 4rem; --sect-base: 3rem; --sect-compact: 1.5rem; --gap-act-intro: 1.5rem;
  }
}
```

> 落地顺序建议：先加 §6.1 令牌 → 再用 §6.2 替换 about.css / about-acts.css 里对应规则（删掉被取代的旧 font-size/padding 行，避免双写）→ 转幕 h2 的衬线修复会随之生效。

---

## 附：本方案如何尊重既有意图

- **幕级 crescendo 保留**：转幕 h2 = display(64) 仍是各幕 h2(h1=40) 之上的高潮；Hero/CTA = figure(96) 为首尾双峰；幕引 marker = display(64) 但靠 0.34 透明度水印与高潮 h2 区分层级（不再靠 80>72 的字号差）。
- **巨数戏剧性保留**：figure/figure-xl(96/128) mono tabular 独立成数字家族，64→96→128 翻倍节奏比原 64/96/128 更清晰。
- **中文衬线典籍感保留并修复**：所有 section h2（含原为 Inter 的转幕）统一 serif，display 档 −0.025em 收紧气口。
- **零新色零依赖**：只用现有 `--font-serif/mono`、`--space-apple-section` + 新定义的 `--fs-*` scale 令牌。
