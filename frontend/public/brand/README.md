# 品牌标识资产（莱茵分子）

本目录是项目**唯一**的品牌标识来源。所有页面不得直接写
`<img src="/brand/…">`，统一使用组件：

```tsx
import { BrandLogo } from '@/components/brand/BrandLogo'

<BrandLogo variant="full" height={30} priority />      // 营销页头：图形 + PEPTIDE + 副标
<BrandLogo variant="mark" height={36} />               // 产品页头：仅图形
<BrandLogo variant="mark" height={40} tone="dark" />   // 深色面板：白底镂空
<BrandLogo variant="mark" height={32} tone="mono" />   // 克制版式：currentColor
```

## 为什么不是一张图

母版是一张 2003×531 的横版位图（透明底，品牌蓝 `#3D3E99`）。直接套用会在
四个场景同时失效：

| 场景 | 失效原因 |
|:--|:--|
| 32px 页头 | 1791px 宽缩到 32px 高 ≈ 7%，字标糊成一条线 |
| 16px favicon | 字标区 1371×333，远低于可读阈值 |
| 深色底 | `#3D3E99` 在 `#111827` 上几乎不可见 |
| 方形图标位 | 横版 4.65:1 与 1:1 容器比例不匹配 |

因此按「语境」派生资产，而不是按「页面」派生。

## 资产清单

| 文件 | 尺寸 | 用途 |
|:--|:--|:--|
| `rhine-mark.svg` | 矢量 1540² | 图形（浅底），页头/抽屉/页脚 |
| `rhine-mark-light.svg` | 矢量 | 图形（深底）：白底镂空 |
| `rhine-mark-mono.svg` | 矢量 | 单色：填充 `currentColor`，供 CSS mask 使用 |
| `rhine-full.png` / `@2x` | 360×77 / 720×155 | 横版锁合（浅底） |
| `rhine-full-light.png` / `@2x` | 同上 | 横版锁合（深底）：白色字标 |
| `rhine-mark.png` / `@2x` | 192² / 384² | 位图图形（旧接口/小程序） |
| `favicon-16/32/48.png`, `favicon.ico` | — | 浏览器标签页 |
| `apple-touch-icon.png` | 180² | iOS 主屏 |
| `icon-192.png`, `icon-512.png` | — | PWA |
| `icon-maskable-512.png` | 512² | PWA maskable（56% 安全区） |

根目录另有 `frontend/public/logo.png`（512²，图形）与
`frontend/public/og-cover.png`（1200×630），供 JSON-LD 与 `og:image` 使用。

## 重建

资产由脚本从母版生成，**不要手工改图**：

```powershell
.\.venv\Scripts\python.exe temp\build_brand_assets.py
```

脚本做三件事：

1. **去压缩噪点** —— 母版是平涂双色稿但被 webp 压缩破坏，放大到 512px 会出现
   块状噪点。脚本按 alpha + 亮度重建为双色，4× 超采样后再降采样。
2. **矢量描摹** —— 图形用 vtracer 描摹为 SVG，favicon 与任意尺寸都清晰。
3. **明暗/单色变体** —— 深底变体是「白底 + 镂空图形」，不是把蓝色改浅；
   单色变体把图形填成 `currentColor`。

母版路径写在脚本顶部；换母版时同步更新其中的裁切常量
（图形区 `TILE = (107, 63, 492, 448)`，锁合区 `FULL = (107, 63, 1898, 448)`）。

## 颜色

标识蓝是**品牌资产**，不参与暗色反转：

```css
--color-brand: #3D3E99;            /* 标识色 */
--color-brand-surface: #3D3E99;    /* 实底 + 白字，8.95:1 AAA */
--color-brand-panel-from: #2C2D74; /* 认证页品牌面板渐变 */
--color-brand-panel-to:   #14143A;
```

⚠️ **不要把 `--color-brand` 用作按钮/链接的交互实底。** 交互色统一走
`--color-primary-surface`（青瓷），否则暗色反转与既有对比度审计会失效。
标识色与功能主色刻意分离，只在「品牌时刻」（认证页、页脚标识区）交汇。

## 对比度

| 前景 / 背景 | 比值 | 等级 |
|:--|--:|:--|
| `#3D3E99` / `#FFFFFF` | 8.95:1 | AAA |
| `#3D3E99` / `#F7F5F1` | 8.22:1 | AAA |
| `#FFFFFF` / `#2C2D74` | 12.11:1 | AAA |
| `#FFFFFF` / `#23235E` | 14.25:1 | AAA |

## 已知遗留

- 小程序设计令牌仍是旧绿色（`#047857`），未采用标识蓝。
- GitHub Pages 落地页（`frontend/landing.html`）的构建脚本需同步拷贝 `public/brand`。
- nginx 的 `/manifest.json` 免缓存规则不匹配 `/manifest.webmanifest`。
