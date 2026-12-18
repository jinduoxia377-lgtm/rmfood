# 产品图版 2026-12（首页「系统界面」三格 + 研发链路大图）

首页 4 张界面实拍的重拍母版与拍摄参数。仓库里实际使用的产物在
`frontend/src/assets/`（WebP，2× 显示尺寸），这里是可再次导出的 2880×1734 母版。

## 母版 → 产物

| 母版（本目录） | 页面位置 | 产物 | 尺寸 |
|:--|:--|:--|:--|
| `01-ai.png` | `InterfaceSection` 格 01 | `frontend/src/assets/product-ai.webp` | 768×462 |
| `02-formulas.png` | `InterfaceSection` 格 02 | `product-formulas.webp` | 768×462 |
| `03-cases.png` | `InterfaceSection` 格 03 | `product-cases.webp` | 768×462 |
| `04-workbench.png` | `ResearchPipelineSection` 大图版 | `product-workbench.webp` | 1920×1156 |

母版均为 2880×1734（1440×867 CSS px @ DPR 2）。转 WebP q84 后：三格各 ~17–18 KB，
大图版 ~71 KB。

## 为什么是这个比例

图版在 CSS 里写死 `aspect-ratio: 1525/918` + `object-fit: cover`（`interface.css`、
`plate.css`）。1525/918 = 1.66122，而 1440×867 = 1.66090 —— `cover` 的裁切量小于 1px，
等于不裁。

旧图的两个坑（已修）：

- `product-login.webp` 与 `product-settings.webp` **字节完全相同**（同一张登录图），
  所以 01/02 两格显示的是同一画面，而图注写的是「登录」「设置」——图文不符。
- 旧 `product-theme.webp` 比例 2.12:1，被 `cover` 裁掉 21.7% 宽度；
  旧 `product-workbench.webp` 是 16:9，两侧各被裁 3.28%。

## 拍摄参数（可复现）

- 视口 1440×867 CSS px，`deviceScaleFactor: 2`，亮色主题，`zh-CN`，侧栏展开
  （`localStorage['rmfood-sidebar-collapsed'] = 'false'`），`scrollY = 0`，滚动条隐藏。
- 走真实登录表单，账号为演示租户 `莱茵分子 · 配方研发中心`（org 1903）成员。
- 动画与过渡冻结、`document.fonts.ready`、`img[loading=lazy]` 提升为 eager、
  失焦（不留光标与 focus ring）、无 hover / 无展开菜单。
- 路由：`/ai`、`/formulas`、`/formulas/cases`、`/dashboard`。
- 等待策略：先 warm-up 访问一遍所有路由（dev 下 Vite 按需编译，冷路由 30–60s 才挂载），
  再逐页等到正文出现且不含「加载中」，然后才截图。固定延时截图会把 Suspense 骨架
  拍进图里 —— 这是上一批图「看起来像坏图」的真正原因。

## 选题理由

三格按「判断 → 数据 → 证据」排列：智能助手（平台替人做判断）/ 配方管理（替人存数据）/
案例库（替人留证据）。三者共用同一套外壳（左侧导航 + 顶部工具条），所以这一行证明的是
「同一套界面」，不是三张功能拼贴。登录页不入选：它是唯一没有导航栏的画面，放进来会让
整行读成「一个门 + 两个系统」，且不含任何数据。

## 合规

图注统一写明「图中数值为示例，非实际业务指标」；文案只描述界面构成，不含功效暗示。
演示数据里的配方名已中性化（去掉 安神助眠 / 健脾 / 明目 / 消食 等功效词，保留剂型）。
