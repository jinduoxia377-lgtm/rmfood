# RhineLoader · 莱茵环形加载组件设计规范

> 本文件是 [RMFOOD 系统设计规范 · Loading Indicator](../../docs/design/DESIGN.md#loading-indicator-rhineloader) 的详细组件附录；与系统设计规范冲突时，以系统设计规范为准。

> 版本：1.2 · 2026-12  
> 位置：`frontend/src/components/ui/RhineLoader.tsx`  
> 样式：`frontend/src/styles/components/rhine-loader.css`  
> 令牌：`frontend/src/styles/tokens/base.css` / `dark.css`（`--color-rhine-*`）  
> 设计基线：Google Material Design 3 Circular Progress Indicator

---

## 1. 设计目标

用一个可被全站复用的矢量环形加载组件，替换项目中 `border-*-animate-spin`
一类通用圆环，解决三个问题：

1. **专业度**：几何、线宽、端点、节奏与 Material 3 基线对齐，而不是临时拼出来的
   `border` 圆环。
2. **品牌识别**：不是 Google 四色环的复制品。圆弧占比、线宽梯度、四色矿物序列、
   青瓷绿锚点都来自莱茵品牌体系。
3. **可维护**：颜色、线宽、时长全部令牌化；亮/暗主题、减少动效、强制颜色模式
   都有明确降级；不依赖任何外部图片。

---

## 2. 品牌基因如何落到几何与动效

| 品牌维度 | 设计决策 | 实现位置 |
| --- | --- | --- |
| **莱茵缺口** | 圆弧最大只到 **72%**，圆弧断点永久 **≥28%**；断点由 16% 透明度底轨承托 | `@keyframes rhine-arc` |
| **四色矿物序列** | 蓝 → 红 → 黄 → 绿，绿色以品牌青瓷为锚点 | `@keyframes rhine-colors` |
| **线条粗细** | 48px 用 Material 原生 **4px / 8.33%**；小尺寸做光学补偿，16px 仍有 2px 视觉重量 | `[data-size]` + `opticalStrokePx()` |
| **动效节奏** | 1.5s 一转、一呼一吸；四色 6s 一轮；颜色交叉 300ms | `--rhine-duration` / `--rhine-color-duration` |
| **品牌色适配** | 亮色用矿物深色（白底 ≥3:1）；暗色提亮同色相 | `--color-rhine-*` |
| **自然缓动** | 生长用 M3 emphasized-decelerate，收缩用 emphasized-accelerate | `cubic-bezier(0.05,0.7,0.1,1)` / `(0.3,0,0.8,0.15)` |

### 2.1 「莱茵缺口」

Material 的圆弧通常允许接近闭合。莱茵版本把最大弧长固定为 72%，让环上始终
留出一道 ≥28% 的开口——它既是四色切换的视觉容器，也对应品牌叙事里
「莱茵河从不闭合的弧线」。开口随旋转扫过整圈，不会让加载指示器看起来像
一个已经完成的进度环。

### 2.2 四色语义

| 色相 | 亮色值 | 暗色值 | 语义 |
| --- | --- | --- | --- |
| 蓝 | `#2563eb`（Ocean Blue） | `#3b82f6` | 数据、算法、理性 |
| 红 | `#dc2626`（朱砂） | `#f87171` | 活性、验证、警示边界 |
| 黄 | `#b7791f`（缃黄） | `#fbbf24` | 药食同源、原料、温度 |
| 绿 | `#32765e`（青瓷） | `#79ab96` | 品牌锚点、自然、安全 |

黄色没有直接使用 Material 的 `#fbbc05`：它在白底只有 1.9:1，会在大面积白底
界面里「消失」。`#b7791f` 是品牌化的缃黄/琥珀，白底 3.64:1，满足 WCAG 1.4.11
对非文本图形的 3:1 要求。

### 2.3 与 Material 3 Circular Progress 的逐项对照

| Material 3 规范 | RhineLoader 实现 | 结论 |
| --- | --- | --- |
| 默认 48dp 画布 | `viewBox 0 0 48 48`，`xl` = 48px | 一致 |
| 半径 20、描边 4dp（8.33%） | `r=20`，`xl` 描边 4 / 48 | 一致 |
| 圆头端点 | `stroke-linecap: round` | 一致 |
| 不确定进度：容器旋转 + 弧伸缩 | `rhine-rotate` + `rhine-arc` | 一致 |
| 旋转为匀速 | `linear`，1500ms | 一致 |
| 生长/收缩使用强调缓动 | M3 emphasized-decelerate / accelerate | 一致 |
| 非文本图形 ≥3:1 | 四色亮/暗均 ≥3:1 | 达标 |
| 减少动效 | 静态 72% 弧，保留品牌青瓷 | 达标 |
| 强制颜色 | `CanvasText` / `GrayText` | 达标 |
| 无外部图片、矢量缩放 | 内联 SVG + `viewBox` | 一致 |
| 色彩 | 品牌四色序列（Material 允许品牌化） | 品牌扩展 |

> 结论：几何、端点、旋转/伸缩结构与无障碍行为遵循 M3；四色序列与
> 「莱茵缺口」是品牌层扩展，不改变 Material 的进度语义。

---

## 3. 几何规格

固定画布 `viewBox="0 0 48 48"`，圆心 `(24,24)`，半径 `r=20`，
`pathLength=100` 把周长归一化为 100 个单位，因此 `stroke-dasharray` 的数值
就是「周长的百分比」。

| 尺寸 | 渲染尺寸 | 描边（CSS px） | 描边（viewBox 单位） | 描边占直径 |
| --- | --- | --- | --- | --- |
| `xs` | 16px | 2.00 | 6.0 | 12.5% |
| `sm` | 20px | 2.25 | 5.4 | 11.25% |
| `md` | 24px | 2.50 | 5.0 | 10.42% |
| `lg` | 32px | 3.00 | 4.5 | 9.38% |
| `xl` | 48px | 4.00 | 4.0 | 8.33%（M3 原生比例） |

数值尺寸 `size={12…96}` 使用同一套光学公式：

```text
strokePx   = clamp(sizePx * 0.0625 + 1, 1.75, 4.75)
strokeUnit = strokePx * 48 / sizePx
```

圆头端点（`stroke-linecap: round`）与圆角连接，是 Material 3 环形进度的
标准处理；起点通过 `<g transform="rotate(-90 24 24)">` 固定在 12 点方向，
外层 `<svg>` 负责 360° 旋转。

### 3.1 精细层（≥40px 自动启用）

小尺寸的按钮内联必须安静；大尺寸的页面级加载则承担品牌展示。组件在
`sizePx >= 40` 时自动叠一层**固定刻度盘**，主环仍然独立旋转：

| 层 | 规格 | 作用 |
| --- | --- | --- |
| 12 格刻度 | `r 22.1–23.2`，每 30° 一格，每 3 格加长 | 仪器刻度，建立「精密」语义 |
| 点状轨道 | `r=23.7`，`dasharray .4 2.2`，32s 反向旋转 | 缓慢的纵深，不与主环抢注意力 |
| 青瓷辉光 | `r=20`，8px 模糊描边，4s 呼吸 | 品牌绿的环境光 |
| 弧心高光 | 白色 0.22×描边宽的细线，随弧同步 | 陶瓷釉面的厚度 |
| 说明文字 | 14px + 两侧 18px 细线 | 标本标签感，适合大尺寸展示 |

这些层全部是装饰：`aria-hidden="true"`，不参与 `role="progressbar"` 的语义。
`<40px` 时不渲染，避免 16px 按钮里出现糊成一团的刻度。`data-rich` 是 CSS
挂载点；调用方不需要手动开关。

---

## 4. 动效规格

### 4.1 时间轴

| 动效 | 时长 | 曲线 | 循环 |
| --- | --- | --- | --- |
| 容器旋转 | 1500ms | `linear` | 无限 |
| 圆弧伸缩 | 1500ms | M3 emphasized（分段） | 无限 |
| 四色切换 | 6000ms | `linear` | 无限 |

`6000 / 1500 = 4`：每转一圈完成一次「呼吸」，每转一圈切换一个主色相，
四圈正好走完蓝→红→黄→绿。三个循环的首尾状态一致，因此看不到重置点。

### 4.2 圆弧关键帧（`pathLength=100`）

| 进度 | dasharray | dashoffset | 视觉 |
| --- | --- | --- | --- |
| 0% | `10 100` | `0` | 10% 小弧，位于 12 点后侧 |
| 50% | `72 100` | `-18` | 72% 最大弧，保留 28% 缺口 |
| 100% | `10 100` | `-90` | 10% 小弧，回到 12 点前侧 |

0→50% 使用 `cubic-bezier(0.05, 0.7, 0.1, 1)`（M3 emphasized-decelerate），
50→100% 使用 `cubic-bezier(0.3, 0, 0.8, 0.15)`（emphasized-accelerate）。
两个分段在 50% 处速度都趋近 0，弧长变化不会出现「折角」。

### 4.3 颜色关键帧

| 区间（6s 周期） | 颜色 |
| --- | --- |
| 0%–20% | 蓝 |
| 20%–25% | 蓝→红交叉（300ms） |
| 25%–45% | 红 |
| 45%–50% | 红→黄交叉 |
| 50%–70% | 黄 |
| 70%–75% | 黄→绿交叉 |
| 75%–95% | 绿 |
| 95%–100% | 绿→蓝交叉 |

每个色相停留 1.2s，交叉 300ms；首尾同为蓝色，循环点无硬切。

---

## 5. 组件 API

```tsx
import { RhineLoader } from '@/components/ui/RhineLoader'

<RhineLoader size="xl" text="正在生成配方…" label="正在生成配方" />
<RhineLoader size="xl" eyebrow="RHINE MOLECULAR" text="Wird geladen…" label="Wird geladen…" />
<RhineLoader size="xs" tone="current" decorative />        // 按钮内联
<RhineLoader fullscreen text="正在载入工作台…" />          // 全屏遮罩
```

| 属性 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `size` | `'xs'｜'sm'｜'md'｜'lg'｜'xl'｜number` | `'md'` | 预设或 12–96 的像素值；≥40 启用精细层 |
| `tone` | `'brand'｜'current'` | `'brand'` | 四色序列，或单色 `currentColor` |
| `label` | `string` | `text ?? t('common.loading')` | 无障碍名称 |
| `text` | `string` | — | 环下方的可见说明 |
| `eyebrow` | `string` | — | 说明文字上方的品牌眉标，如 `RHINE MOLECULAR` |
| `fullscreen` | `boolean` | `false` | 固定全屏遮罩 |
| `track` | `boolean` | `true` | 是否显示 16% 透明度的底轨 |
| `decorative` | `boolean` | `false` | 不暴露 `progressbar` 角色，供已有 `aria-busy` 的按钮使用 |
| `strokeWidth` | `number` | 光学补偿 | CSS px，按渲染尺寸换算到 viewBox |
| `className` / `style` | 原生 | — | 外层 `<span>` 透传 |

> 组件渲染为 `<span>`（phrasing content），因此可以安全放进 `<button>`。
> 需要块级居中时，用父级 `text-center` 或 `flex justify-center`；不要只依赖
> `mx-auto`（行内元素不会靠 auto margin 水平居中）。

### 5.1 主题与定制

```css
/* 调用方可在局部覆写 */
.recipe-panel .rhine-loader {
  --rhine-duration: 1800ms;        /* 更慢的呼吸 */
  --rhine-color-duration: 7200ms;  /* 更慢的四色 */
  --rhine-track-opacity: 0.24;     /* 更清晰的底轨 */
}
```

完整变量：`--rhine-size`、`--rhine-stroke`、`--rhine-duration`、
`--rhine-color-duration`、`--rhine-blue`、`--rhine-red`、`--rhine-yellow`、
`--rhine-green`、`--rhine-track`、`--rhine-track-opacity`、`--rhine-tick`、
`--rhine-halo-low`、`--rhine-halo-high`。

### 5.2 多语言

组件本身不硬编码可见文案：`label` / `text` / `eyebrow` 全部由调用方传入，
因此同一套几何可以服务中文、德语、英语。项目内约定：

```tsx
const { t } = useTranslation()

<RhineLoader
  size="xl"
  eyebrow="RHINE MOLECULAR"
  text={t('common.loading')}
  label={t('common.loading')}
/>
```

- `common.loading`：中文「加载中...」/ 德语「Wird geladen...」/ 英语「Loading...」
- `common.remainingTime`、`common.generatingFormula`、`common.exportingFile`
  用于 `LoadingState` / `GeneratingState` / `ExportingState` 的可见文案。
- `common.graphLoading`、`common.forceLayoutComputing`、`common.loadingTcmData`、
  `common.loadingTemplate` 用于图谱骨架、中药数据加载与模板加载提示。
- `common.searching`、`common.loadingMore` 用于文献检索与虚拟列表加载更多。
- 全屏路由 fallback（`App.tsx`）已改为 `t('common.loading')`；切换 `/de`
  路由时页面级加载文字随语言变化。
- 页面级加载文案已统一接入 i18n：数据分析（`pages.analytics.loading`、
  `noTrendData`、`firstLoadHint`）、法规（`pages.regulations.loading`）、
  学术报告（`pages.academic.loading`），其余通用场景复用 `common.loading`。
- 设计预览页支持 `?lang=zh|de|en`，右上角有语言切换，所有区块标题、说明、
  按钮文案同步切换。

---

## 6. 无障碍

- **角色**：非确定进度使用 `role="progressbar"`，不提供 `aria-valuenow`；
  `aria-label` 取 `label` → `text` → `t('common.loading')`。
- **按钮内联**：`decorative` 会移除 `progressbar` 角色并设置 `aria-hidden`，
  由按钮自身的 `aria-busy` 表达状态，避免读屏重复播报。
- **减少动效**：`prefers-reduced-motion: reduce` 或 `.reduce-motion` 下停止旋转与
  四色循环，保留 72% 静态弧 + 品牌青瓷，仍能表达「加载中」。
- **强制颜色**：`forced-colors: active` 下轨道用 `GrayText`、弧用 `CanvasText`。
- **对比度**：四色在亮/暗底均 ≥3:1；说明文字使用 `--text-secondary`，≥4.5:1。
- **不依赖颜色**：环的伸缩与旋转本身即可表达加载状态，四色是增强而非唯一信号。

---

## 7. 已接入位置

### 7.1 共享原语（一次替换，全站生效）

| 文件 | 变化 |
| --- | --- |
| `frontend/src/App.tsx` | Suspense / 鉴权加载页 → `RhineLoader xl` |
| `components/Loading.tsx` | `LoadingSpinner` / `fullScreen` → `RhineLoader` |
| `components/ui/LoadingSpinner.tsx` | `LoadingSpinner` → `RhineLoader`；`ProgressSpinner` 复用同几何 |
| `components/ui/LoadingState.tsx` | spinner / progress 两态 → `RhineLoader` + `ProgressSpinner` |
| `components/ui/PageState.tsx` | 页面 loading 态 → `RhineLoader lg` |
| `components/ui/Button.tsx` | 按钮 loading → `RhineLoader xs / current / decorative` |
| `components/ui/CommandPalette.tsx` | 搜索中 → `RhineLoader sm` |
| `components/ui/OperationFeedback.tsx` | 操作反馈 loading → `RhineLoader xs / current` |

### 7.2 页面级通用圆环（32 个文件 / 51 处）

学术报告、数据库总览、交叉检索、搜索分析、多肽结构、实验分享、个人资料、
图谱骨架、搜索结果、性能监控、图表引擎、团队管理、通知中心、全局搜索、
配方新建/编辑/详情、操作日志、批次追溯、实验详情、报告生成、AI 洞察、
外部数据面板、药材图片、下拉刷新、移动端组件、多肽结构分析器、标签/分类树、
零售商品详情、API Key 诊断、AI 协同雷达图等，均已从
`border-*-animate-spin` 切换为 `RhineLoader`。

### 7.3 保留的图标型旋转

`Loader2` / `RefreshCw` 等 Lucide 图标仍用于「刷新按钮」「状态图标」等
**动作语义**，不属于通用加载指示器；它们保留图标语义，不强行替换成环形。
确定进度场景使用 `ProgressSpinner`，而不是 `RhineLoader`。

---

## 8. 验证记录

- 单元测试：`npx vitest run src/components/ui/__tests__/RhineLoader.test.tsx`
  → 13 passed（角色、尺寸、线宽换算、精细层开关、眉标、暗色、减少动效、全屏、
  装饰模式、`LoadingSpinner` / `Button` 集成、确定进度的 aria 值与 dashoffset 钳制）。
- 多语言测试：`npx vitest run src/components/ui/__tests__/RhineLoader.i18n.test.tsx`
  → 2 passed（`PageState` 德语默认文案、`LoadingState` 英语默认文案）。
- 类型检查：`npx tsc -b` → 通过。
- 浏览器计算样式（Playwright，1440×1180）：
  - 尺寸 16/20/24/32/48 → 实际 16/20/24/32/48px；
  - 描边 token 6/5.4/5/4.5/4 → 实际 2/2.25/2.5/3/4 CSS px；
  - 四色采样：`rgb(37,99,235)` → `rgb(220,38,38)` → `rgb(183,121,31)` →
    `rgb(50,118,94)`，中间帧可见交叉色；
  - 暗色：`rgb(59,130,246)` / `rgb(50,118,94)` 轨道；
  - reduced-motion：`animation-name: none`，`dasharray: 72 100`；
  - 精细层：96/64/48px 渲染 12 格刻度 + 点状轨道 + 弧心高光；24px 不渲染；
  - 语言：`?lang=de` 时页面标题、区块说明与加载文字为德语，`?lang=en` 为英语；
  - 控制台无错误。
- 视觉快照：`screenshots/rhine-loader/`（亮/暗全页、相位条、xl 特写、实时帧）。
- 设计预览页：`http://localhost:3000/rhine-loader-harness.html`
  （`?lang=de|en` 语言，`?theme=dark` 暗色，`?paused=1` 冻结相位）。

---

## 9. 迁移指南

旧写法：

```tsx
<div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
```

新写法：

```tsx
import { RhineLoader } from '@/components/ui/RhineLoader'

<RhineLoader size="lg" decorative />
```

规则：

1. **页面级 / 空态**：`size="lg"` 或 `"xl"`，保留原说明文字。
2. **按钮 / 彩色底**：`size="xs"` + `tone="current"` + `decorative`。
3. **全屏**：`<RhineLoader fullscreen text="…" />`，不要再手写遮罩。
4. **确定进度**：用 `ProgressSpinner`，不要给 `RhineLoader` 传百分比。
5. **不要**把 `Loader2` 图标全部替换：刷新、状态、工具按钮仍应保留图标语义。
