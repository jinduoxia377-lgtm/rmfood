---
version: 1.1
name: RMFOOD-design-system
description: RMFOOD配方平台设计系统 — 基于 Supabase 极简翠绿 + Notion 温暖极简风格，专为中药配方研发与数据管理平台打造。深翠绿主色传达自然与信任，海洋蓝辅助色体现科学与精确，生物紫点缀 AI 与创新。CJK 优化的字体系统确保中英文混合排版品质。包含 RhineLoader 品牌环形加载规范。
---

## Overview

RMFOOD 配方平台的设计语言追求**专业、清晰、可信赖**。作为一款中药配方研发与数据管理工具，界面需要在科学严谨性与传统中医药文化之间取得平衡。

**核心设计原则：**
- **翠绿即交互**：深翠绿主色（`{colors.primary}`）是界面上唯一的交互色彩事件 — 用于主 CTA 按钮、选中态、焦点环。品牌标识自带独立色层（标识蓝），不参与界面配色，见 [Brand Identity](#brand-identity)
- **白色画布**：大面积留白让数据说话，无装饰性渐变背景
- **近黑文字**：`{colors.ink}` 近黑而非纯黑，减轻视觉疲劳
- **CJK 优先**：字体系统针对中英文混排优化，确保汉字清晰可读
- **数据驱动**：表格、图表、统计卡片是核心 UI 元素，需保持高信息密度下的可读性

## Colors

### Brand Colors

| Token | Hex | Role |
|-------|-----|------|
| `{colors.primary}` | `#059669` | 功能主色 — 按钮、选中态（**非标识色**，见 [Brand Identity](#brand-identity)） |
| `{colors.primary-deep}` | `#047857` | 主色深色 — 按压态 |
| `{colors.primary-soft}` | `#34D399` | 主色浅色 — 图表、标签 |
| `{colors.primary-bg}` | `#ECFDF5` | 主色背景 — 选中行、hover 态 |
| `{colors.secondary}` | `#2563EB` | 辅助色 — 链接、信息、次要按钮 |
| `{colors.secondary-deep}` | `#1D4ED8` | 辅助色深色 — 按压态 |
| `{colors.accent}` | `#7C3AED` | 点缀色 — AI 功能、创新标识 |
| `{colors.accent-soft}` | `#EDE9FE` | 点缀色背景 |

### Surface Colors

| Token | Hex | Role |
|-------|-----|------|
| `{colors.canvas}` | `#F8FAFC` | 页面背景 |
| `{colors.surface}` | `#FFFFFF` | 卡片、容器背景 |
| `{colors.surface-raised}` | `#FFFFFF` | 浮层（Modal、Dropdown） |
| `{colors.surface-hover}` | `#F1F5F9` | 悬停态表面 |

### Ink (Text) Colors

| Token | Hex | Role |
|-------|-----|------|
| `{colors.ink}` | `#0F172A` | 主文字 — 标题、正文 |
| `{colors.ink-secondary}` | `#334155` | 次要文字 — 辅助说明 |
| `{colors.ink-muted}` | `#64748B` | 弱化文字 — 占位符、禁用态 |
| `{colors.ink-faint}` | `#94A3B8` | 极弱文字 — 水印、装饰 |
| `{colors.on-primary}` | `#FFFFFF` | 主色上的文字 |

### Border Colors

| Token | Hex | Role |
|-------|-----|------|
| `{colors.hairline}` | `#E2E8F0` | 默认边框 |
| `{colors.hairline-strong}` | `#CBD5E1` | 强调边框 — 输入框焦点 |

### Semantic Colors

| Token | Hex | Role |
|-------|-----|------|
| `{colors.success}` | `#16A34A` | 成功 — 审核通过、保存成功 |
| `{colors.warning}` | `#D97706` | 警告 — 待审核、库存不足 |
| `{colors.danger}` | `#DC2626` | 危险 — 删除、驳回 |
| `{colors.info}` | `#0891B2` | 信息 — 提示、帮助 |

### Formula Status Colors

| Token | Hex | Status |
|-------|-----|--------|
| `{colors.status-draft}` | `#94A3B8` | 草稿 |
| `{colors.status-pending}` | `#F59E0B` | 待审核 |
| `{colors.status-approved}` | `#059669` | 已通过 |
| `{colors.status-rejected}` | `#EF4444` | 已驳回 |
| `{colors.status-revision}` | `#F97316` | 修订中 |

### Dark Mode Adjustments

暗色模式下，主色向亮色偏移以保证可读性：
- `primary`: `#34D399`（而非 `#059669`）
- `ink`: `#F1F5F9`（近白而非近黑）
- `surface`: `#1E293B`（深灰蓝）
- `canvas`: `#0F172A`（深蓝黑）

## Brand Identity

> 品牌标识是**资产**，不是主题色。本节是标识的唯一规范来源；令牌实现在
> `frontend/src/styles/tokens/base.css`，资产在 `frontend/public/brand/`，
> 渲染入口是 `@/components/brand/BrandLogo`。决策记录见 ADR-048。

### Two Color Layers, One Hard Rule

| 层 | 令牌 | 实际值 | 用途 | 参与暗色反转 |
|:---|:-----|:-------|:-----|:-------------|
| 功能主色 | `--color-primary-*` | `#26604C`（青瓷） | 按钮、选中态、焦点环、链接 | 是 |
| 品牌标识色 | `--color-brand-*` | `#3D3E99`（标识蓝） | 标识资产、品牌面板、OG 图 | **否** |

**唯一硬规则：`--color-brand` 不得作为按钮、链接、选中态的交互实底。**
交互色一律走 `--color-primary-surface`。两套色只在「品牌时刻」交汇——认证页品牌面板、
页脚标识区、营销页头；功能控件内**禁止**出现标识蓝。

> 因此上文 `### Brand Colors` 表中的 `{colors.primary}` 指**功能主色**，不是标识色；
> 标识色由本节定义。（该表数值为旧值，以 `base.css` 为准，待统一。）

### Logo Assets

| 文件 | 规格 | 形态 | 使用场景 |
|:-----|:-----|:-----|:---------|
| `rhine-mark.svg` | 矢量 | 图形（原色蓝） | 浅底页头 / 抽屉 / 页脚，32–40px |
| `rhine-mark-light.svg` | 矢量 | 图形（白底镂空） | 暗色页头、靛蓝品牌面板 |
| `rhine-mark-mono.svg` | 矢量 | 单色（`currentColor`） | 仅限单色印刷、共版位 |
| `rhine-full.png` / `@2x` | 360×77 / 720×155 | 横版锁合（原色） | 营销页头，可用宽度 ≥120px |
| `rhine-full-light.png` / `@2x` | 同上 | 横版锁合（白字标） | 深底营销位 |
| `rhine-mark.png` / `@2x` | 192² / 384² | 图形位图 | 小程序、非 CSS 环境 |
| `favicon-16/32/48.png`、`favicon.ico` | — | 标签页图标 | `index.html` |
| `apple-touch-icon.png` | 180² | iOS 主屏 | `index.html` |
| `icon-192/512.png` | — | PWA | `manifest.webmanifest` |
| `icon-maskable-512.png` | 512² | PWA maskable | 56% 安全区 |

### Rendering Contract

所有标识位**必须**经组件渲染，禁止直接写 `<img src="/brand/…">`：

```tsx
import { BrandLogo } from '@/components/brand/BrandLogo'
```

| Prop | 类型 | 默认 | 说明 |
|:-----|:-----|:-----|:-----|
| `variant` | `'full' \| 'mark'` | `'full'` | 横版锁合 / 仅图形 |
| `tone` | `'auto' \| 'light' \| 'dark' \| 'mono'` | `'auto'` | 明暗策略 |
| `height` | `number` | `30` | `full` 为锁合高度，`mark` 为边长（px） |
| `alt` | `string` | `'莱茵分子 Rhine Molecular'` | 可访问名称 |
| `priority` | `boolean` | `false` | 首屏标识位（禁用懒加载 + 提升抓取优先级） |

- `tone="auto"` 同时输出明暗两枚 `<img>`，由 `.dark` 类切换。**不得**改用
  `prefers-color-scheme`——手动切主题时标识会不跟随。
- 必须显式输出 `width` / `height`，禁止布局偏移（CLS）。
- 相邻已有可见品牌文字（如「莱茵分子」）时传 `alt=""`，标识对辅助技术隐藏。

### Variant Selection

| 可用宽度 / 容器 | 变体 |
|:----------------|:-----|
| ≥120px 且需读出公司字标 | `full` |
| 32–64px 方形容器 | `mark` |
| <32px | `mark`（**禁止**用 `full`，字标必糊） |
| 16px favicon | 专用 favicon 资产，禁止缩放 mark |
| 1:1 图标位 | `mark`（锁合 4.65:1，不可塞入方形） |

### On-Surface Rules

| 底色 | 变体 | 禁止 |
|:-----|:-----|:-----|
| 浅色（白 / 素笺 / 青瓷容器） | 原色蓝 | 加投影、改色 |
| 深色（暗色页头、`#14143A` 品牌面板） | 白底镂空 | **把蓝色改浅**（不得提亮 `#3D3E99`） |
| 单色场景（印刷、共版位） | `mono` | 用于主品牌位 |

暗色适配的正确做法是**换资产**，不是换颜色：标识色是固定色，不参与色阶反转。

### Contrast Requirements

| 前景 / 背景 | 实测 | 要求 |
|:------------|-----:|:-----|
| `#3D3E99` / `#FFFFFF` | 8.95:1 | ≥4.5 |
| `#3D3E99` / `#F7F5F1`（素笺） | 8.22:1 | ≥4.5 |
| `#FFFFFF` / `#2C2D74`（品牌面板·亮） | 12.11:1 | ≥4.5 |
| `#FFFFFF` / `#23235E`（品牌面板·暗） | 14.25:1 | ≥4.5 |
| `#C9C9E9` / `#2C2D74`（面板内眉标与图标） | 7.50:1 | ≥4.5 |

品牌面板内的次要文字与图标**必须**取 `--color-brand-200` 族，**不得**使用功能主色
（青瓷），否则构成跨色系混用。

### Prohibited

- 拉伸、压扁、裁切标识；改变品牌蓝 `#3D3E99`。
- 在标识上叠加投影、描边、渐变或非品牌辉光（认证面板的品牌辉光除外）。
- 把标识放进彩色实底（深底请改用白底镂空资产）。
- 用 `mono` 替代主品牌位。
- 手工修改 `public/brand/` 下的资产。

### Asset Pipeline

资产由脚本从母版生成，**不得手工修图**：

```powershell
.\.venv\Scripts\python.exe temp\build_brand_assets.py
```

- 母版为 2003×531 平涂双色位图：图形区 385×385、锁合区 1791×385。
- 位图不做直接缩放：按 alpha + 亮度重建为双色，4× 超采样后降采样。母版被 webp
  压缩破坏，直接放大到 512px 会出现块状噪点。
- 图形另经矢量描摹，favicon 由该 SVG 栅格化。
- 更换母版时同步更新脚本顶部的裁切常量。

### Checklist

- [ ] 无 `<img src="/brand/…">` 直写
- [ ] 暗色下使用镂空资产，而非提亮的蓝
- [ ] 相邻已有品牌文字时 `alt=""`
- [ ] 显式输出 `width` / `height`
- [ ] 交互控件未使用 `--color-brand`
- [ ] 品牌面板内的文字与图标为 `--color-brand-*` 族

## Typography

### Font Family

- **UI / 正文**：`'Microsoft YaHei', 'PingFang SC', 'Noto Sans SC', system-ui, -apple-system, sans-serif`
- **等宽 / 代码**：`'JetBrains Mono', 'Fira Code', 'Consolas', 'Monaco', monospace`
- **衬线 / 装饰**：`'Noto Serif SC', 'Source Han Serif SC', 'SimSun', serif`

### CJK-Optimized Type Scale

| Token | Size | Weight | Line Height | Letter Spacing | Use |
|-------|------|--------|-------------|----------------|-----|
| `{typography.display}` | 32px | 700 | 1.2 | -0.02em | 大屏统计数字 |
| `{typography.h1}` | 22px | 700 | 1.25 | -0.015em | 页面标题 |
| `{typography.h2}` | 18px | 600 | 1.3 | -0.01em | 区块标题 |
| `{typography.h3}` | 16px | 600 | 1.35 | -0.01em | 卡片标题 |
| `{typography.h4}` | 15px | 600 | 1.4 | 0 | 小节标题 |
| `{typography.body-lg}` | 16px | 400 | 1.7 | 0 | 大正文（移动端基准） |
| `{typography.body}` | 15px | 400 | 1.6 | 0 | 标准正文 |
| `{typography.body-sm}` | 14px | 400 | 1.5 | 0 | 紧凑正文 |
| `{typography.caption}` | 12px | 400 | 1.5 | 0.01em | 辅助说明 |
| `{typography.overline}` | 11px | 500 | 1.45 | 0.05em | 标签、表头（大写） |
| `{typography.button-md}` | 14px | 500 | 1.0 | 0 | 按钮文字 |
| `{typography.button-sm}` | 12px | 500 | 1.0 | 0 | 小按钮文字 |
| `{typography.code}` | 14px | 400 | 1.5 | 0 | 代码块 |

### CJK Typography Rules

- 中文正文行高 ≥ 1.6（确保汉字不拥挤）
- 标题字重 600-700（CJK 字体需要更重的字重来区分层级）
- 最小正文字号 14px（CJK 字符 12px 以下可读性差）
- 中英文混排时，英文单词前后加空格

## Spacing

基于 8px 基础单位：

| Token | Value | Use |
|-------|-------|-----|
| `{spacing.xs}` | 4px | 极小间距 — 图标与文字 |
| `{spacing.sm}` | 8px | 小间距 — 标签内边距 |
| `{spacing.md}` | 16px | 中等间距 — 卡片内边距 |
| `{spacing.lg}` | 24px | 大间距 — 区块间距 |
| `{spacing.xl}` | 32px | 超大间距 — 页面内边距 |
| `{spacing.2xl}` | 48px | 特大间距 — 章节间距 |
| `{spacing.3xl}` | 64px | 巨无霸间距 — Hero 区域 |

## Border Radius

| Token | Value | Use |
|-------|-------|-----|
| `{rounded.sm}` | 4px | 标签、徽章 |
| `{rounded.md}` | 8px | 按钮、输入框、表格 |
| `{rounded.lg}` | 12px | 卡片、Modal |
| `{rounded.xl}` | 16px | 大容器 |
| `{rounded.full}` | 9999px | 药丸标签、头像 |

## Elevation

| Level | Value | Use |
|-------|-------|-----|
| 0 | `none` | 平面元素 |
| 1 | `0 1px 2px rgba(0,0,0,0.05)` | 卡片默认 |
| 2 | `0 4px 6px rgba(0,0,0,0.07)` | 卡片悬停、下拉菜单 |
| 3 | `0 10px 15px rgba(0,0,0,0.1)` | Modal 遮罩层 |
| 4 | `0 20px 25px rgba(0,0,0,0.1)` | Dialog |

## Components

### Buttons

**`button-primary`** — 主 CTA 按钮
- 背景 `{colors.primary}`，文字 `{colors.on-primary}`（白色），字号 `{typography.button-md}`
- 内边距 `10px 20px`（高度 40px），圆角 `{rounded.md}`
- 悬停：背景 `{colors.primary-deep}`，上移 1px，阴影 `{elevation.2}`
- 按压：scale(0.98)
- 禁用：opacity 0.45，cursor not-allowed
- 加载：`RhineLoader` `xs` + `tone="current"` + `decorative`，父按钮保留 `aria-busy="true"`

**`button-secondary`** — 次要按钮
- 透明背景，文字 `{colors.secondary}`，边框 `1.5px solid {colors.secondary}`
- 悬停：`{colors.secondary}` 5% 透明度背景

**`button-ghost`** — 幽灵按钮
- 透明背景，文字 `{colors.ink-secondary}`，边框 `1px solid {colors.hairline}`
- 悬停：`{colors.surface-hover}` 背景

**`button-danger`** — 危险操作按钮
- 背景 `{colors.danger}`，文字白色
- 悬停：深红色 `#B91C1C`

**`button-ai`** — AI 功能按钮
- 渐变背景 `{colors.accent}` → `{colors.secondary}`（紫→蓝）
- 文字白色，悬停上移 1px

### Cards

**`card-default`** — 标准卡片
- 背景 `{colors.surface}`，圆角 `{rounded.lg}`，边框 `1px solid {colors.hairline}`
- 阴影 `{elevation.1}`，内边距 `{spacing.lg}`（24px）
- 悬停：阴影 `{elevation.2}`，边框色微变

**`card-glass`** — 毛玻璃卡片
- 背景 `rgba(255,255,255,0.72)`，backdrop-filter blur(16px)
- 圆角 `{rounded.xl}`，内边距 `{spacing.xl}`

**`card-interactive`** — 可交互卡片
- 同 card-default，添加 cursor-pointer
- 悬停：上移 2px + `{elevation.2}`

### Stat Cards

**`stat-card`** — 统计数字卡片
- 居中布局，内边距 `{spacing.lg}`
- 数值：`{typography.display}` 字号，`{colors.primary}` 颜色，`{font-mono}` 等宽字体
- 标签：`{typography.caption}` 字号，`{colors.ink-muted}` 颜色
- 图标：左上角小图标，`{colors.ink-muted}` 颜色

### Data Tables

**`data-table`** — 数据表格
- 表头：`{colors.primary-bg}` 背景，`{colors.primary}` 文字，字号 `{typography.overline}`（11px），加粗
- 表格行：`{typography.body-sm}` 字号，`{colors.ink-secondary}` 文字
- 行悬停：`{colors.primary-bg}` 背景
- 边框：底部 `1px solid {colors.hairline}`
- 斑马纹：可选，偶数行 `{colors.canvas}` 背景

### Inputs

**`input-default`** — 标准输入框
- 高度 38px，内边距 `0 14px`，圆角 `{rounded.md}`
- 边框 `1.5px solid {colors.hairline}`，背景 `{colors.surface}`
- 焦点：边框 `{colors.primary}`，外发光 `0 0 0 3px rgba(5,150,105,0.1)`
- 错误：边框 `{colors.danger}`，下方红色提示文字

### Tabs

**`tabs-list`** — 标签页容器
- 水平排列，间距 3px，内边距 4px
- 背景 `{colors.surface}`，圆角 `{rounded.md}`，边框 `1px solid {colors.hairline}`

**`tabs-trigger`** — 标签页按钮
- 内边距 `8px 16px`，字号 `{typography.body-sm}`，字重 500
- 默认：`{colors.ink-secondary}` 文字
- 悬停：`{colors.ink}` 文字 + `{colors.surface-hover}` 背景
- 激活：`{colors.primary}` 背景，白色文字，字重 600

### Badges & Tags

**`badge-status`** — 状态徽章
- 圆角 `{rounded.full}`，内边距 `3px 10px`
- 字号 `{typography.overline}`（11px），字重 600
- 每种状态有独立配色（草稿灰/待审核黄/通过绿/驳回红/修订橙）

**`tag`** — 分类标签
- 圆角 `{rounded.full}`，内边距 `2px 9px`
- 字号 10.5px，字重 600
- 7 种颜色变体（绿/蓝/紫/琥珀/红/青/灰）

### Loading Indicator (RhineLoader)

**定位**：Web 前端非确定加载的规范实现。**新代码必须**使用 `RhineLoader`；存量 `border-*-animate-spin`、裸 `<Loader2 className="animate-spin" />`、页面级居中 spinner 应在触碰对应组件时迁移。刷新按钮、状态图标、工具按钮仍保留 Lucide 图标语义，不在此列。确定进度使用 `ProgressSpinner`，**禁止**给 `RhineLoader` 传百分比。

- **权威实现**：[RhineLoader.tsx](../../frontend/src/components/ui/RhineLoader.tsx)
- **详细规范**：[RHINE-LOADER.md](../../frontend/design-system/RHINE-LOADER.md)
- **样式文件**：[rhine-loader.css](../../frontend/src/styles/components/rhine-loader.css)

#### 几何

| 项目 | 规范 |
|:-----|:-----|
| 画布 | `viewBox="0 0 48 48"`，半径 `r=20`，圆头端点 |
| 线宽 | `xl` 为 **4px**（8.33%）；小尺寸按光学补偿，16px 仍保有 2px 视觉重量 |
| 圆弧 | 弧长 **10%–72%**，断点永久 **≥28%**；`pathLength="100"` 归一化 dash |
| 弧动画 | `stroke-dashoffset` **0 → -18 → -90**，与 `stroke-dasharray` 配合完成伸缩 |
| 精细层 | 渲染尺寸 **≥40px** 启用：12 刻度表盘、反向点状轨道、青瓷光晕、白色弧高光、眉标与标题细线 |
| 尺寸 | `xs 16` / `sm 20` / `md 24` / `lg 32` / `xl 48`；支持 12–96 的数值尺寸 |

`<40px` 时**禁止**启用精细层，避免小尺寸噪声；`data-rich` 仅由实际渲染尺寸驱动。

#### 动效

| 动效 | 时长 | 缓动 |
|:-----|:-----|:-----|
| 整环 360° 旋转 | 1.5s | `linear`，无限循环 |
| 圆弧伸缩 | 1.5s | 生长 `cubic-bezier(0.05, 0.7, 0.1, 1)`；收缩 `cubic-bezier(0.3, 0, 0.8, 0.15)` |
| 四色循环 | 6s | 蓝 → 红 → 黄 → 绿，颜色交叉 300ms |
| 光晕呼吸 | 4s | `ease-in-out`，仅精细层 |

动效只使用 `transform` 与 SVG 属性，不使用 Canvas / GIF / 外部图片。`prefers-reduced-motion: reduce` 或 `.reduce-motion` 下**必须**停止旋转与呼吸，保留 72% 静态弧与品牌青瓷；`forced-colors` 下切换为系统色，保持可辨识。

#### 色彩与主题

| 色相 | 亮色 | 暗色 | 语义 |
|:-----|:-----|:-----|:-----|
| 蓝 | `#2563EB` | `#3B82F6` | 数据、算法、理性 |
| 红 | `#DC2626` | `#F87171` | 活性、验证、警示边界 |
| 黄 | `#B7791F` | `#FBBF24` | 药食同源、原料、温度 |
| 绿 | `#32765E` | `#79AB96` | 品牌锚点、自然、安全 |

对应令牌：`--color-rhine-blue` / `--color-rhine-red` / `--color-rhine-yellow` / `--color-rhine-green` / `--color-rhine-track`，亮/暗值分别定义于 `base.css` / `dark.css`。

- 组件内**禁止**硬编码 hex；颜色、线宽、时长全部通过 `--color-rhine-*`、`--rhine-*` 令牌消费。
- 亮/暗主题切换由令牌完成，不得用 `dark:` 覆盖四色。
- 按钮内联使用 `tone="current"`，继承 `currentColor`，不引入第五种颜色。
- 四色是增强信号，**不得作为唯一状态信号**；圆弧运动本身必须能表达加载。

#### 使用矩阵

| 场景 | 参数 |
|:-----|:-----|
| 路由 / 鉴权 / 全屏阻塞 | `size="xl"` + `eyebrow="RHINE MOLECULAR"` + `text={t('common.loading')}` |
| 页面区域 / 卡片加载 | `size="lg"`，优先骨架屏，无法匹配布局时用环形 |
| 行内 / 小区域 | `size="md"`，不加眉标与说明 |
| 按钮内联 | `size="xs"` + `tone="current"` + `decorative`，父按钮 `aria-busy="true"` |
| 确定进度 | `ProgressSpinner`，禁止 `RhineLoader` |
| 图谱 / 重计算 | `size={64}`，配 `common.graphLoading` 与 `common.forceLayoutComputing` |

同一视口**不应**出现多个 `≥48px` 的精细层加载器；列表/表格优先骨架屏，避免用加载器替代内容结构。

#### 无障碍

- 非确定进度使用 `role="progressbar"`，**不提供** `aria-valuenow`；确定进度由 `ProgressSpinner` 提供数值。
- 可访问名称优先级：`label` → `text` → `t('common.loading')`；不得留空。
- 纯装饰实例必须 `decorative`，输出 `aria-hidden="true"`，且父级已有 `aria-busy`。
- 环、图标与 UI 边界对背景对比度 ≥ **3:1**（WCAG 1.4.11）；加载说明文字 ≥ **4.5:1**；不得仅靠颜色传达状态。
- 减少动效、强制颜色模式、高对比度模式下必须有明确降级。

#### 国际化

组件本身不硬编码可见文案，全部由调用方传入。约定键：

- `common.loading`：通用加载
- `common.graphLoading` / `common.forceLayoutComputing`：图谱加载与力导向计算
- `common.loadingTcmData`：中药数据加载
- `common.loadingTemplate`：模板加载
- `common.searching` / `common.loadingMore`：检索与加载更多
- `pages.analytics.loading` / `noTrendData` / `firstLoadHint`
- `pages.regulations.loading`
- `pages.academic.loading`

页面级加载文案**禁止**硬编码中文；`/de`、`/en` 路由下不得出现「加载中」「正在加载」。

#### 验收

```bash
npx vitest run src/components/ui/__tests__/RhineLoader.test.tsx \
  src/components/ui/__tests__/RhineLoader.i18n.test.tsx
npx tsc -b --pretty false
npm run build
```

Playwright 至少验证 `?lang=de`、`?lang=en` 的 harness 与 `/de`、`/en` 页面：无中文加载文案、无控制台错误、`≥40px` 精细层存在、`<40px` 不渲染精细层。

#### Do / Don't

- ✅ 页面级加载用 `xl`，并给 `text` 与 `label` 同一本地化文案。
- ✅ 按钮加载用 `xs / current / decorative`，保留按钮尺寸与可点击区域。
- ✅ 减少动效时保留静态弧，不隐藏加载状态。
- ❌ 不要用 `RhineLoader` 表达百分比进度。
- ❌ 不要给 `RhineLoader` 叠加自定义 hex 或 `dark:` 四色覆盖。
- ❌ 不要把 `Loader2`、`RefreshCw` 等刷新/状态图标全部替换为环形加载器。

## Layout Principles

### Page Layout
- **侧边栏**：264px 展开 / 72px 折叠
- **顶栏**：64px 高度
- **内容区**：最大宽度 1280px，水平居中
- **页面内边距**：`{spacing.xl}`（32px）桌面端，`{spacing.md}`（16px）移动端

### Grid System
- 12 列网格，列间距 `{spacing.lg}`（24px）
- 统计卡片：4 列（桌面）/ 2 列（平板）/ 1 列（移动）
- 列表 + 详情：8:4 或 9:3 分割

### Whitespace
- 区块间距：`{spacing.2xl}`（48px）
- 卡片间距：`{spacing.lg}`（24px）
- 表单元素间距：`{spacing.md}`（16px）
- 段落间距：`{spacing.md}`（16px）

## Do's and Don'ts

### Do
- ✅ 使用 `{colors.primary}` 翠绿仅用于主 CTA、选中态、品牌元素 — 做减法
- ✅ 数据表格使用 11px 表头 + 14px 行高，保持信息密度
- ✅ 中英文混排时英文前后加空格
- ✅ 按钮最小高度 32px（移动端），触摸目标 ≥ 40px
- ✅ 使用 `{typography.caption}` 作为辅助文字，`{typography.overline}` 作为标签
- ✅ 暗色模式使用偏亮的主色（`#34D399` vs `#059669`）
- ✅ 按钮使用药丸形状（`border-radius: 9999px`）
- ✅ 标题使用 600 (semibold) 字重，非 700 (bold)
- ✅ 正文基准字号 17px（Apple editorial reading pace）
- ✅ 卡片和按钮无装饰性阴影，层级通过边框和背景对比建立

### Don't
- ❌ 不要新增非系统颜色 — 图表中的紫/黄/粉仅用于数据可视化
- ❌ 不要使用纯黑文字（`#000`）— 始终使用 `{colors.ink}` 近黑
- ❌ 不要在白色背景上使用浅色文字 — 对比度需 ≥ 4.5:1
- ❌ 不要使用装饰性渐变背景 — 白色画布是设计本身
- ❌ 不要使用装饰性阴影 — 卡片/按钮无阴影, 层级通过边框和背景对比建立
- ❌ 不要使用装饰性背景环境光 (body::before/after radial gradients)
- ❌ 不要使用 12px 以下的中文字号 — CJK 字符可读性要求
- ❌ 不要使用 700 字重作为标题 — 标题使用 600 (semibold)

## Responsive Behavior

| Breakpoint | Width | Layout |
|------------|-------|--------|
| Desktop | ≥ 1024px | 侧边栏 + 内容区，最大 1280px |
| Tablet | 768–1023px | 折叠侧边栏（图标模式），卡片 2 列 |
| Mobile | < 768px | 隐藏侧边栏（汉堡菜单），卡片 1 列 |

### Mobile Adaptations
- 按钮高度缩减（32px → 28px 移动端）
- 表格横向滚动
- 标题字号缩减（22px → 20px → 18px）
- 统计卡片全宽单列

## Motion

| Token | Duration | Easing | Use |
|-------|----------|--------|-----|
| `{motion.fast}` | 150ms | ease-out | 微交互（hover 颜色变化） |
| `{motion.normal}` | 200ms | ease-in-out | 标准过渡（展开/折叠） |
| `{motion.slow}` | 300ms | ease-out | 页面进入动画 |
| `{motion.modal}` | 400ms | cubic-bezier(0.16,1,0.3,1) | Modal 弹入 |

- `prefers-reduced-motion` 时所有动画时长归零
- 使用 `transform` 和 `opacity` 做动画（GPU 加速）
- `RhineLoader` 使用独立的 1.5s 旋转/伸缩与 6s 四色循环，不被通用 `{motion.*}` 覆盖；减少动效时停转并保留静态弧

## Agent Prompt Guide

### Quick Start
复制此 DESIGN.md 到项目根目录，然后在与 AI 编程助手对话时使用以下提示词：

```
请参考 DESIGN.md 中的设计系统，帮我在 RMFOOD 配方平台中构建[组件名/页面名]。
使用 DESIGN.md 中定义的颜色 token、字体 token 和组件规格。
```

### Color Quick Reference
- 主按钮：`bg-[#059669] text-white hover:bg-[#047857] rounded-full`
- 次要按钮：`border-[#2563EB] text-[#2563EB] rounded-full`
- 卡片：`bg-white border border-[#E2E8F0]`（无阴影）
- 标题：`text-[#0F172A] font-semibold`（600 非 700）
- 正文：`text-[#334155] text-[17px]`
- 辅助：`text-[#64748B]`
- 成功：`text-[#16A34A]`
- 警告：`text-[#D97706]`
- 危险：`text-[#DC2626]`

### Typography Quick Reference
- 页面标题：`text-[22px] font-bold leading-[1.25]`
- 区块标题：`text-[18px] font-semibold leading-[1.3]`
- 卡片标题：`text-[16px] font-semibold leading-[1.35]`
- 正文：`text-[15px] leading-[1.6]`
- 辅助文字：`text-[12px] text-[#64748B]`
- 标签/表头：`text-[11px] font-medium uppercase tracking-wider`

### Loading Quick Reference
- 页面加载：`<RhineLoader size="xl" eyebrow="RHINE MOLECULAR" text={t('common.loading')} label={t('common.loading')} />`
- 区域加载：`<RhineLoader size="lg" text={t('common.loading')} />`
- 按钮加载：`<RhineLoader size="xs" tone="current" decorative />`，父按钮加 `aria-busy="true"`
- 确定进度：`<ProgressSpinner progress={value} />`，不要用 `RhineLoader`
- 详细规范：[RHINE-LOADER.md](../../frontend/design-system/RHINE-LOADER.md)
