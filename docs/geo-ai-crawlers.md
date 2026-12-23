# GEO / AI 爬虫可读性规范（前端）

> 目标：让大模型搜索引擎与 AI 爬虫（GPTBot / ClaudeBot / PerplexityBot / Google-Extended /
> Applebot-Extended 等）**看得见、读得懂**站点内容与实体关系。
> 实施日期：2026-12-23。协议纪律：生产对外入口 `https://rmfood.cn`（80 仅 301 升级，见 docs/https-tls-plan.md），所有对外 URL 一律 `https://rmfood.cn`。

## 1. 入口文件（构建期静态资产，`frontend/public/`）

| 文件 | 作用 | 规范 |
|---|---|---|
| `llms.txt` | LLM 站点摘要索引（llmstxt.org） | H1 + blockquote 摘要 + `##` 分节 + `- [标题](url): 说明`，禁裸 URL |
| `llms-full.txt` | 完整站点说明（能力/数据源/公开页/引用规范） | 与 llms.txt 同源一致，2–4 KB |
| `robots.txt` | 放行 AI 与中文搜索引擎，声明两份 sitemap | 注释区指向 llms.txt / llms-full.txt |
| `sitemap.xml` | 仅公开可索引页面，三语 hreflang 互指 | 35 个 URL / 108 条 hreflang |

`index.html` 另加发现链接：

```html
<link rel="llms" href="/llms.txt" type="text/markdown" />
<link rel="alternate" type="text/markdown" href="/llms-full.txt" title="llms-full.txt" />
```

## 2. Schema.org 结构化数据

### 2.1 站点级底座（`index.html`，`data-site-jsonld`）

路由无关的 `@graph`：`Organization`（含 logo / address / contactPoint / availableLanguage）、
`WebSite`（三语 `inLanguage`）、`SoftwareApplication`。
任何 SPA 路由的初始 HTML 都带着它，不执行 JS 的爬虫也能识别站点身份。

### 2.2 页面级节点

| 路由 | 组件 | JSON-LD |
|---|---|---|
| `/`、`/en`、`/de` 与 5 个 section 页 | `HomeSEO` + `home-snapshot.mjs` 预渲染 | Organization / WebSite / SoftwareApplication（`/about-platform` 另有 AboutPage） |
| `/landing` | `landing/SEO.tsx` | Organization / SoftwareApplication / FAQPage / HowTo / Dataset / ItemList |
| `/news/*` | `NewsSEO` | CollectionPage / ItemList / NewsArticle / BreadcrumbList / FAQPage |
| `/docs`、`/faqs`、`/about`、`/careers`、`/privacy`、`/terms`、`/api-docs` | `PageSEO` | WebPage / AboutPage / TechArticle / FAQPage + BreadcrumbList |
| `/peptide-dictionary`、`/herb-dictionary` | `PageSEO localized` | CollectionPage + BreadcrumbList + hreflang 三语互指 |

`PageSEO` 统一设置：title / description / robots（`max-snippet:-1` 放开 AI 摘录）/
OG / Twitter / canonical / hreflang（仅真实存在三语版本的页面）/ WebPage + BreadcrumbList。

## 3. 不执行 JS 的爬虫看到什么

1. **预渲染**：`home-snapshot.mjs` 产出 18 个静态页（3 首页 + 5 section × 3 语言），
   head 与正文均为真实内容，与运行时 SEO 组件逐字段对齐。
2. **SPA 回退外壳** `dist/spa.html`：未预渲染路由（`/docs`、`/news`、目录页等）由 nginx
   回退到该外壳——带站点级 JSON-LD + llms 链接 + `<noscript>` 公开入口，且**不带页面级
   canonical**，避免被当成首页副本。
3. **noscript**：站点身份 + 全部公开入口链接 + 联系邮箱。

## 4. 部署保障（`deploy/`）

- `Dockerfile.deploy`：显式 `COPY` robots.txt / sitemap.xml / llms.txt / llms-full.txt。
- `nginx.conf`：
  - `location = /llms.txt`、`= /llms-full.txt`：`text/plain; charset utf-8` + 短缓存 + `try_files =404`；
  - `location ~* ...\.(txt|xml|json|webmanifest)$`：缺失文件 404，**禁止 SPA 回退假 200**；
  - `location /`：`try_files $uri $uri/ /spa.html`；
  - `location = /docs/`：301 → `/docs`（规范地址无尾斜杠）。
- `scripts/sync_robots_sitemap.sh`：同步/校验 4 个 GEO 文件 + HTTP 冒烟。
- `scripts/verify_geo.sh`：独立冒烟脚本（200 + text/plain、缺失 .txt 必须 404、代理前缀未误伤）。

## 5. 守门测试

`frontend/src/__tests__/geoFiles.test.ts`（11 条）钉死：

- llms*.txt 的 H1 / blockquote / Markdown 链接 / 无裸 URL / 无 https / 无受保护路由；
- robots.txt 的 llms 声明与 AI + 中文搜索引擎放行；
- sitemap.xml 仅 `https://rmfood.cn`、无受保护路由、hreflang 完整；
- index.html 的站点级 JSON-LD 可解析且含三大实体、llms 发现链接、noscript。

## 6. 后续建议

1. 开通 443 并把全站 URL 统一为 `https://`（当前所有声明均为 http，与多数 AI 引擎偏好不一致）。
2. 为 `/news`、目录详情页做构建期或运行时预渲染，让不执行 JS 的爬虫拿到列表正文。
3. 发布首批新闻后复核 `/news/rss.xml`、`/sitemap-news.xml` 非空。
