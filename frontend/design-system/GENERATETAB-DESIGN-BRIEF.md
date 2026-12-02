# GenerateTab「配方生成」模块设计优化简报（设计系统 v4.0）

本文件是「配方生成」(GenerateTab) 模块 UI/排版优化的**唯一权威简报**。
所有改动必须严格遵守 `frontend/design-system/DESIGN.md`（RMFOOD 设计系统 v4.0）。

---

## 一、可用文字工具类（关键 —— 很多类根本不存在）

Tailwind v4 只生成 `@theme` 登记 + CSS 中实际定义的类。**本项目的文字工具类只有这些**：

### 已定义（可用）
| 类名 | 字号 | 行高 | 用途 |
|------|------|------|------|
| `.text-body-lg` | 16px | 1.625 | 大号正文段落 |
| `.text-body` | 15px | 1.5 | **标准正文 ⭐**（中文基准，优先用这个） |
| `.text-body-sm` | 14px | 1.43 | 辅助说明 |
| `.text-caption` | 12px | 1.33 | 注释 / 时间戳 / 细则 |
| `.text-tiny` | — | — | 极小字 |
| `.text-overline` | 12px | 1.45, weight 500, +0.05em, uppercase | 标签 / 徽章 / 枚举 |
| `.text-xs` | 12px | 1.33 | 等同 caption |
| `.text-sm` | 14px | 1.43 | 等同 body-sm |
| `.text-primary` | — | — | 颜色：主文字色（非字号！见下） |
| `.text-secondary` / `.text-muted` / `.text-disabled` | — | — | 颜色令牌 |

### 标题（元素级 / `.h1`–`.h4` 类，无 `text-hN` 工具类）
| 选择器 | 字号 | 行高 | 用途 |
|--------|------|------|------|
| `h1` / `.h1` | 36px | 1.22 | 页面主标题 |
| `h2` / `.h2` | 28px | 1.28 | 区块标题 |
| `h3` / `.h3` | 24px | 1.33 | 子区块标题 |
| `h4` / `.h4` | 22px | 1.36 | 卡片标题 |

### ❌ 不存在（用了会静默失效，渲染成继承字号 —— 必须全部替换）
`text-title-sm`、`text-title-md`、`text-display-sm`、`text-display-lg`、
`text-headline`、`text-headline-sm`、`text-label-sm`、`text-overline` 之外的任何 `text-title*/text-display*/text-headline*/text-label*`。

**替换映射（模块内已确认的违规用法）：**
| 违规类 | 语义 | 改为 |
|--------|------|------|
| `text-title-sm`（卡片/区块标题） | 卡片标题 | `text-h4`（用 `<h4 class="text-h4">`）或加粗 `.text-body` |
| `text-headline-sm`（HeaderPro 主标题） | 区块标题 | `text-h3` 或 `<h2 class="h2">` |
| `text-display-sm`（结果统计大数字） | 强调数字 | 用 `.text-h3`/`.text-h4` + `font-bold`；数字加 `font-mono` |
| `text-label-sm`（徽章/小标签） | 徽章文字 | `.text-overline` 或 `.text-caption` |
| `text-body-sm` / `text-caption` / `text-overline` | — | ✅ 已合法，保留 |

> ⚠️ 注意：`.text-primary` 在本项目是**颜色类**（主文字色），不是字号。
> 统计数字上用 `text-display-sm font-bold text-primary` 会叠加颜色，正确做法是字号用 `.text-h4`、颜色按语义（主数字可用 `text-primary` 颜色类，但别误当字号）。

---

## 二、三色体系（严禁第四品牌色）
- **Forest Green（主色 primary）**：主操作、成功状态、品牌、自然健康语义。CTA「开始生成」= primary。
- **Ocean Blue（辅色 secondary / info）**：信息链接、次要操作、数据可视化图表。
- **Bio Purple（强调色 accent）**：**仅** AI 功能标识、AI 生成按钮、智能推荐。
- 语义色：success=#10B981、warning=#F59E0B、error=#EF4444、info=#3B82F6。
- ❌ 不得混用语义：不要把 Forest Green 用于 AI 功能，不要把 Bio Purple 用于成功状态。
- ❌ 不得引入第四种品牌色。

## 三、暗色模式
- 暗色画布用 **slate-950 (#020617)**，**严禁纯黑 #000000**。
- 遮罩层：`bg-black/50` → 改为 `bg-slate-950/60`（配 backdrop-blur 更佳）。
- 所有卡片/表面需 dark: 变体：`bg-white dark:bg-slate-900`、边框 `border-slate-200 dark:border-slate-700`。
- 暗色下 focus ring 需 `ring-offset-slate-900`。

## 四、卡片与阴影
- 默认卡片：`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm`
- ❌ 卡片禁用大 drop-shadow / shadow-2xl —— 用 hairline 边框 + 微阴影建立层次。
- 弹窗（Modal）是例外，可用 `shadow-2xl`。
- 玻璃卡仅用于重要信息聚合区：`bg-white/72 dark:bg-slate-900/72 backdrop-blur-xl rounded-2xl`。

## 五、圆角
- 按钮/输入框：`rounded-sm`(6px)；卡片：`rounded-xl`(16px)；弹窗：`rounded-2xl`(20px)；
  chip/pill：`rounded-full`。**最小 6px，禁止 <6px 的圆角。**

## 六、触摸目标（WCAG 2.1 AA）
- **所有可交互元素 ≥ 44×44px**（按钮、链接、chip、选项卡、下拉、图标按钮）。
- 小 chip / 分类 pill 视觉可小，但需通过 padding 把点击区扩到 ≥44px 高
  （如 `py-2`→`min-h-[44px]`，或 `p-2` + 居中）。图标按钮给 `aria-label`。

## 七、图标
- **统一 Lucide React 图标，严禁 emoji 作为 UI 图标**。
- 现有违规：快捷模板用 🛡️⚡😴🍵✨❤️、提示用 ⚠ —— 全部换成 lucide 图标
  （Shield / Zap / Moon / CupSoda / Sparkles / HeartPulse / AlertTriangle）。
- 关闭按钮用 `<X>`，不要用 `✕` 文本。

## 八、排版与信息密度
- 中文正文 15px（`.text-body`）；行高 1.5–1.625。
- 数字/公式/剂量用 `font-mono`（JetBrains Mono）。
- 负字距仅用于 Display 标题，正文不用。
- 「信息密度平衡」：紧凑但不拥挤的列表/表格布局。

## 九、动画
- 尊重 `prefers-reduced-motion`：禁用或大幅降低动画。
- 过渡 `transition-all duration-200`。

## 十、本模块已确认的具体问题清单（按文件）

### GenerateTab.tsx
- **重复的快捷键提示条**：GenerateTab 顶部 (L492-517) 与 HeaderPro 底部 (L189-206) 各有一份 Ctrl+Enter/Esc/Ctrl+K 提示 —— 保留 HeaderPro 那份，删除 GenerateTab 顶部重复条。
- 所有 Modal 遮罩 `bg-black/50` → `bg-slate-950/60`；`shadow-2xl` 弹窗可保留。
- 「专业版」徽章 `absolute top-4 right-4` 易与 HeaderPro 内容重叠 → 收敛为 HeaderPro 内的正式徽章或移除浮层。
- 缓存信息面板 `bg-info/5` 等确保 dark 变体。

### HeaderPro.tsx
- `text-headline-sm`(L85) 不存在 → `h2 class="h2"` 或 `.text-h3`。
- `text-label-sm`(L89,106,132,151) 不存在 → `.text-overline`。
- `bg-surface` 表面 + 各按钮 dark 变体核对。
- 右侧操作按钮过多（引擎状态/聊天/历史/AI开关/高级/重新生成 6 个）→ 分组、收进溢出菜单或用图标按钮，避免换行拥挤。
- 历史按钮同时显示数字 span 和 Badge（L131-132 重复）→ 去重。

### GenerationInputPro.tsx
- 快捷模板 emoji 图标 (L33-38) → lucide 图标。
- **重复响应式前缀 bug**：`grid-cols-1 sm:grid-cols-3 sm:grid-cols-6`(L360) 和 `sm:grid-cols-3 sm:grid-cols-4`(L479) —— `sm:` 前缀写了两次，后者覆盖前者。修正为 `grid-cols-2 sm:grid-cols-3 lg:grid-cols-6` 等合理断点。
- 模板卡片/功效 chip 触摸目标 ≥44px。
- `text-title-sm`(L466) 不存在 → `.text-h4`。
- 模式切换 / 计数 pill 的 dark 变体核对。

### FormulaResultsPro.tsx
- `text-display-sm`(L185,189,193,197) 统计数字不存在 → `.text-h4` + `font-mono`。
- `text-title-sm`(L212,273,373) 不存在 → `.text-h4`。
- ⚠ emoji 提示 (L335,356) → lucide `<AlertTriangle>`。
- `✕`(L792, GenerateTab) → lucide `<X>`。
- **底部操作栏过载**：底部一行塞了 6+ 个按钮（安全通过/平均分/最佳解释/显示统计/保存全部/版本对比/智能推荐/配方解释）→ 重排：左侧状态信息、右侧主操作 2-3 个 + 「更多」溢出菜单。
- 卡片网格 `md:grid-cols-2 lg:grid-cols-3` + gap 核对；空状态 `border-2 border-dashed` 用 hairline 风格。
- 各 `bg-*-10` 提示条补 dark 变体。

### ConstraintPanel.tsx
- 年龄段用 emoji 图标 👶👴 (L44,46) → lucide `<Baby>` / `<UserRound>` 等。

---

## 十一、验收标准
1. 无任何 `text-title*/text-display*/text-headline*/text-label*` 未定义类残留（可 grep 验证）。
2. 无 emoji 作为 UI 图标。
3. 无 `bg-black/50` 遮罩（改 slate-950）。
4. 所有可交互元素触摸目标 ≥44px。
5. 明暗两模式均有合理表面/边框/文字对比（≥4.5:1 正文）。
6. 遵守三色体系，无第四品牌色。
7. `npm run build`（tsc -b && vite build）通过，无新增 TS/构建错误。
8. 不改动任何业务逻辑 / hook 契约 / props 接口（纯 UI/排版层）。
