# Rhein Molekül 旧站图片资产清单（人读版）

> 状态：**未采集到任何图片资产**（成功 0 / 失败 62）。本文件在采集被中止后按实际结果落盘，不含臆测条目。
> 生成时间：2026-12-25（Asia/Shanghai）

## 汇总

| 目录 | 张数 | 说明 |
|:--|--:|:--|
| `frontend/public/legacy/rhein-molekul/hero/` | 0 | 未创建（无成功文件） |
| `frontend/public/legacy/rhein-molekul/products/` | 0 | 未创建 |
| `frontend/public/legacy/rhein-molekul/facility/` | 0 | 未创建 |
| `frontend/public/legacy/rhein-molekul/certifications/` | 0 | 未创建 |
| `frontend/public/legacy/rhein-molekul/partners/` | 0 | 未创建 |
| `frontend/public/legacy/rhein-molekul/brand/` | 0 | 未创建 |
| **合计** | **0** | 0 字节 |

- 缺图：全部（6 个页面所有内容图均缺失）
- 模糊图：无（无样本）
- 疑似重复图：无（无样本，无法计算哈希）

## 已确认可用的替代线索

页面在真实浏览器中渲染时，图片**确实被成功请求并返回 200**（`image/jpeg`、`image/png`）。一次首页加载观测到 11 个 `sitesv-images-rt` 图片响应，例如：

| 请求 URL 尾段 | HTTP | MIME |
|:--|:--|:--|
| `…Sx6QCIA=w16383` | 200 | image/png |
| `…W28004sM=w1280` | 200 | image/jpeg |
| `…_jApveFn=w1280` | 200 | image/png |
| `…58iHo1HM=w1280` | 200 | image/jpeg |
| `…tx5A6gx4=w1280` | 200 | image/jpeg |
| `…h8YdT6Lg=w1280` | 200 | image/jpeg |
| `…FdeTxySo=w1280` | 200 | image/jpeg |

这些 token **不出现在静态 HTML 中**，说明真实 URL 由 Google Sites 前端 JS 在运行时生成，需从网络层抓取。

## 失败清单

完整逐条清单见 [`failed-urls.csv`](failed-urls.csv)（62 行：`id / sourceUrl / pages / attemptedSizes / directFetchStatus / browserFetchStatus / reason`）。
根因分析见 [`assets-report.md`](assets-report.md)。
