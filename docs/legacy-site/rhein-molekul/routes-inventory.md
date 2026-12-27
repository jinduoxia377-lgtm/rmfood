# 前端路由与「企业/产品/内容」页面清点

> 用途：判断现有前端（`frontend/src`）哪些路由/页面能承载「莱茵分子旧官网」的企业内容
> （品牌叙事、肽产品矩阵、工厂实拍、认证、合作伙伴、联系方式），哪些必须新建。
> 范围：只读清点，不改代码。依据文件：`frontend/src/App.tsx`（路由表）、`frontend/src/pages/**`。
> 旧站线索：`docs/legacy-site/rhein-molekul/_raw/urls.txt` 显示旧站页面族为
> `home / about / service / marketplace / pricing / bolg`（图片 URL 标注），可作为 URL 映射输入。

## 0. 总览

- 路由声明：`frontend/src/App.tsx` 中显式 `path:` 共 **88 处**；其中 5 处是「多语 section 模板项」，
  另有多处父/子路由由 `CATALOG_LOCALE_ROUTES`、`NEWS_LOCALE_ROUTES`、`SECTION_LANG_ROUTES` 动态展开。
- 展开后路由记录约 **124 条**：公开 **69 条**（含 `/en` `/de` 镜像），受保护 **55 条**（54 处 `path:` + `content/news` 的 index 子路由，均在 `AuthGuard` 下）。
- 多语镜像规则：`i18n.ts` 的 `langFromPath()` 读 pathname 首段（`/en` → en-US、`/de` → de-DE），
  路由本身复用同一组件；**只有**企业首页/5 个 section 页/两个目录/新闻/根路径做了 `/en` `/de` 镜像，
  `/about`、`/docs`、`/faqs` 等公开信息页**没有**语言前缀镜像（`/en/docs` 由兜底 `*` 剥前缀跳回中文页）。
- 页面归属：`pages/home/*` 是企业门户（三语），`pages/landing/*` 是促销落地页（中文为主），
  `pages/public/*` 是公开信息页（中文），`pages/peptide-catalog`、`pages/herb-catalog`、`pages/news` 是公开内容资产（三语）。

## 表 A：路由清单

> 同一组件在 `/en` `/de` 下复用的行合并为一行；`×3` = zh + en + de 三条记录。
> 「公开」= 无 `AuthGuard`；「多语镜像」= 有 `/en` `/de` 前缀路由且内容完整三语。

### A1. 公开路由（69 条记录）

| # | 路由路径 | 页面组件文件 | 页面主题（一句话） | 公开 | 多语镜像 |
|---|---------|-------------|-------------------|:---:|:---:|
| 1 | `/` `/en` `/de` | `frontend/src/pages/home/HomePage.tsx`（经 `RootRoute`，App.tsx:355） | 企业门户首页：Hero + 数据底座/能力支柱/研发管线/算法引擎/界面 + 合作 CTA | 是 | 是（三语，SEO hreflang） |
| 2 | `/platform` ×3 | `frontend/src/pages/PlatformPage.tsx` | 平台能力四幕（支柱/管线/引擎/界面） | 是 | 是 |
| 3 | `/innovation` ×3 | `frontend/src/pages/InnovationPage.tsx` | 研发创新：5 步流程 + 7 种算法（单 section 复用） | 是 | 是 |
| 4 | `/data` ×3 | `frontend/src/pages/DataPage.tsx` | 数据资产 KPI（6 类数据源，实时计数可降级） | 是 | 是 |
| 5 | `/stories` ×3 | `frontend/src/pages/StoriesPage.tsx` | 精选故事（实时数据，无数据时空状态） | 是 | 是 |
| 6 | `/about-platform` ×3 | `frontend/src/pages/AboutPlatformPage.tsx` | 关于平台五幕叙事 + 公开轻量数据工具 | 是 | 是 |
| 7 | `/about` | `frontend/src/pages/public/AboutPage.tsx` | **公司简介（企业画册口径：产品/应用/生产质量/实拍/资质/联系）** | 是 | **否（仅中文，关闭语言切换器）** |
| 8 | `/landing` | `frontend/src/pages/landing/LandingPage.tsx` | 促销着陆页（Hero→痛点→功能→管线→算法→口碑→场景→**原料目录 PeptideMaterials**→数据源→定价→FAQ→CTA） | 是 | 否（中文为主；`/en/landing`、`/de/landing` 重定向到 `/en` `/de`） |
| 9 | `/docs` | `frontend/src/pages/public/DocsPage.tsx` | 平台使用文档（快速开始/AI 对话/图谱/合规/协作） | 是 | 否 |
| 10 | `/api-docs` | `frontend/src/pages/public/ApiDocsPage.tsx` | API 文档 | 是 | 否 |
| 11 | `/faqs` | `frontend/src/pages/public/FaqsPage.tsx` | 平台常见问题（含 FAQPage JSON-LD） | 是 | 否 |
| 12 | `/careers` | `frontend/src/pages/public/CareersPage.tsx` | 加入我们（4 个厦门岗位） | 是 | 否 |
| 13 | `/privacy` | `frontend/src/pages/public/PrivacyPage.tsx` | 隐私政策 | 是 | 否 |
| 14 | `/terms` | `frontend/src/pages/public/TermsPage.tsx` | 服务条款 | 是 | 否 |
| 15 | `/peptide-dictionary` ×3 | `frontend/src/pages/peptide-catalog/PeptideCatalogPage.tsx` | 食源活性多肽目录（24 条，分类轨/检索/证据档） | 是（`CatalogRouteShell`：游客公开壳） | 是 |
| 16 | `/peptide-dictionary/:code` ×3 | `frontend/src/pages/peptide-catalog/PeptideCatalogDetailPage.tsx` | 多肽条目详情（LP-xx，5 章 + hero） | 是 | 是 |
| 17 | `/peptide-dictionary/sequence/:code` ×3 | `frontend/src/pages/peptide-catalog/PublicPeptideSequenceDetailPage.tsx` | 公开序列详情（12 字段公开投影 + DOI/溯源） | 是 | 是 |
| 18 | `/herb-dictionary` ×3 | `frontend/src/pages/herb-catalog/HerbCatalogPage.tsx` | 中药材库目录（后端 RMCHM，54 分类/药食同源视图） | 是 | 是 |
| 19 | `/herb-dictionary/:id` ×3 | `frontend/src/pages/herb-catalog/HerbCatalogDetailPage.tsx` | 中药材详情（成分/靶点/疾病/公告） | 是 | 是 |
| 20 | `/news` ×3 | `frontend/src/pages/news/NewsListPage.tsx`（壳 `NewsLayout.tsx`） | 莱茵新闻列表（含 `?q=` 搜索，不单建搜索路由） | 是 | 是（译文缺失回退中文并提示） |
| 21 | `/news/category/:slug` ×3 | `frontend/src/pages/news/NewsCategoryPage.tsx` | 新闻分类页 | 是 | 是 |
| 22 | `/news/t/:tag` ×3 | `frontend/src/pages/news/NewsTagPage.tsx` | 新闻标签页 | 是 | 是 |
| 23 | `/news/:slug` ×3 | `frontend/src/pages/news/NewsDetailPage.tsx` | 新闻详情（404/410/5xx 三态 + 目录/相关阅读/分享） | 是 | 是 |
| 24 | `/login` | `frontend/src/pages/auth/LoginPage.tsx`（`GuestGuard`） | 登录 | 是（仅游客） | 否 |
| 25 | `/forgot-password` | `frontend/src/pages/auth/ForgotPasswordPage.tsx`（`GuestGuard`） | 找回密码 | 是（仅游客） | 否 |
| 26 | `/auth/reset-password` | `frontend/src/pages/auth/ResetPasswordPage.tsx`（`GuestGuard`） | 重置密码（邮件链接落点） | 是（仅游客） | 否 |
| 27 | `/whitelist-apply` | `frontend/src/pages/whitelist/WhitelistApplyPage.tsx`（`GuestGuard`） | 白名单申请（含倒计时） | 是（仅游客） | 否 |
| 28 | `/invitations/accept` | `frontend/src/pages/invitations/InvitationAcceptPage.tsx` | 接受组织邀请 | 是 | 否 |
| 29 | `/404` | `frontend/src/pages/NotFoundPage.tsx` | 404（2026-12 移到公开层） | 是 | 否 |
| 30 | `*` | `frontend/src/components/routing/LocaleFallbackRedirect.tsx` | 未知路径兜底：剥 `/en` `/de` 前缀回中文页，否则 404 | 是 | — |

### A2. 受保护路由（55 条记录，均在 `AuthGuard` + `MainLayout` 下，无 `/en` `/de` 镜像）

| 路由路径 | 组件 | 主题 |
|---------|------|------|
| `formula` | `Navigate → /formulas` | 旧链接重定向 |
| `dashboard` | `pages/dashboard/DashboardPage.tsx` | 工作台 |
| `billing` | `pages/billing/BillingPage.tsx` | 套餐/订阅 |
| `radix-demo` | `pages/radix-demo/RadixDemoPage.tsx` | 组件演示 |
| `content/news`（index/`new`/`taxonomy`/`:id/edit`） | `pages/content/news/NewsAdmin*` | 新闻管理端（EDITOR/REVIEWER/ADMIN，`ContentGuard`） |
| `formulas` / `formulas/new` / `formulas/:id` / `formulas/:id/edit` / `formulas/templates` / `formulas/compare` / `formulas/test` | `pages/formula/Formula*Page.tsx` | 配方列表/新建/详情/编辑/模板/对比/测试 |
| `formulas/cases` / `formulas/cases/:id` / `formulas/cases/new` | `FormulaCasesPage` / `FormulaCaseDetailPage` / 重定向 | 案例库 |
| `batches` / `batches/new` / `batches/:id` / `trace/:mode` | `pages/batch/Batch*Page.tsx` / `TracePage.tsx` | 批次与追溯 |
| `experiments` / `new` / `:id` / `:id/edit` / `calendar` / `share/:shareId` | `pages/experiment/*` | 实验全流程 + 分享 |
| `doe` / `stability` / `documents` / `compliance` / `label-check` / `ingredient-analysis` / `labels` | `DoePage` `StabilityPage` `DocumentExtractPage` `ComplianceCheckPage` `LabelCheckPage` `IngredientAnalysisPage` `LabelGeneratorPage` | 研发工具 |
| `ai` / `academic-report` | `AIAssistantPage` / `AcademicReportPage` | AI 对话 / 学术报告 |
| `databases` / `peptide-structure` | `DatabasePage` / `PeptideStructurePage` | 数据库 / 多肽结构 |
| `regulations` / `international-regulations` / `terminology` / `workflows` / `agent` | `RegulationsPage` / 重定向 / `TerminologyPage` / `WorkflowPage` / `AgentPage` | 法规/术语/工作流/智能体 |
| `analytics` | `AnalyticsPage`（`PlanGuard`） | 高级分析（套餐门槛） |
| `organizations` / `organizations/:id` | `OrganizationsPage` / `OrganizationDetail` | 组织管理 |
| `integrations` / `tokens` | `IntegrationsPage` / `TokenDocPage` | 集成 / 令牌 |
| `notifications` / `settings` | `NotificationPage` / `SettingsPage` | 通知 / 设置 |
| `users` / `audit-logs` / `collaboration-inquiries` | `UserManagementPage` / `AuditLogPage` / `CollaborationInquiriesPage`（`AdminGuard`） | 管理员区 |

## 表 B：企业展示相关页面清单

> 内容成熟度口径：**空壳** = 无实质内容或只有占位；**骨架** = 单 section/复用组件、无独立信息架构；
> **完整** = 有独立信息架构、真实数据/文案、SEO 与响应式。

| # | 页面文件 | 当前承载什么内容 | 成熟度 |
|---|---------|-----------------|:------:|
| 1 | `frontend/src/pages/public/AboutPage.tsx` | 企业画册级：Hero 定位 + 29 项/6 类/EU-GMP 事实条 → 01 产品与应用（8 项代表产品 + 六类应用方向）→ 02 生产与质量（4 项能力 + 资质墙 FDA/ISO/SGS/CNAS/MSC/FSSC22000/HACCP/Kosher/Halal/IAF + 研发/酶解/UHT/喷雾干燥 4 张实拍 + 六步工艺）→ 03 企业介绍（园区实景 + 团队/科研合作 + 愿景）→ 04 联系（公司全称/地址/电话/手机/邮箱） | **完整** |
| 2 | `frontend/src/pages/landing/sections/PeptideMaterials.tsx` | 15 类食源多肽原料供应目录：来源蛋白、供应形态、法规状态、L2 代表序列、证据档、过敏原；三语 COPY；数据来自 `landing/data/peptideMaterials.ts` | **完整** |
| 3 | `frontend/src/pages/landing/sections/SocialProof.tsx` | 信任指标 + 合作机构 Logo 行（8 个**匿名示例**：「某中医药大学」等）+ 用户评价；带「不构成合作背书」免责文案 | **完整（但伙伴为匿名占位）** |
| 4 | `frontend/src/pages/landing/sections/CTABanner.tsx` | 预约表单（行业/预算/备注，`submitDemoBooking`）+ 成功/失败态 | 完整 |
| 5 | `frontend/src/pages/landing/sections/Pricing.tsx` / `FAQ.tsx` / `Features.tsx` / `Pipeline.tsx` / `DataSources.tsx` / `UseCases.tsx` / `Hero.tsx` | 平台定价、问答、能力卡、研发链路、数据源、场景、首屏 | 完整（平台口径，非旧站企业口径） |
| 6 | `frontend/src/pages/landing/LandingPage.tsx` | 上述 section 的编排层（11 个 section，Hero/Navbar eager，其余懒加载） | 完整 |
| 7 | `frontend/src/pages/PlatformPage.tsx` | 平台能力四幕（CapabilityPillars/ResearchPipeline/AlgorithmEngines/Interface + AboutCTA） | **完整** |
| 8 | `frontend/src/pages/AboutPlatformPage.tsx` | 关于平台五幕（AboutSection/证据分级/数据来源/网络药理/工具/CTA） | **完整** |
| 9 | `frontend/src/pages/InnovationPage.tsx` | 仅一行装配 `InnovationSection`（5 步流程 + 7 算法） | **骨架** |
| 10 | `frontend/src/pages/DataPage.tsx` | 仅一行装配 `DataAssetsSection`（6 张 KPI 卡） | **骨架** |
| 11 | `frontend/src/pages/StoriesPage.tsx` | 仅一行装配 `StoriesSection`（实时精选，无数据空状态） | **骨架** |
| 12 | `frontend/src/pages/home/HomePage.tsx` | 企业门户首页：Hero + 数据底座/能力支柱/研发管线/算法引擎/界面 + 合作表单 CTA | 完整（平台叙事，非旧站公司叙事） |
| 13 | `frontend/src/pages/public/DocsPage.tsx` | 平台使用文档（Accordion） | 完整（主题为平台） |
| 14 | `frontend/src/pages/public/FaqsPage.tsx` | 平台 FAQ 8 条 + FAQPage JSON-LD | 完整（主题为平台） |
| 15 | `frontend/src/pages/public/CareersPage.tsx` | 招聘 4 岗（厦门，含部门/要求） | 完整（可承接「加入我们」） |
| 16 | `frontend/src/pages/public/ApiDocsPage.tsx` | API 文档 | 完整（主题为平台） |
| 17 | `frontend/src/pages/public/PrivacyPage.tsx` / `TermsPage.tsx` | 隐私政策 / 服务条款（含公司主体「莱茵（厦门）分子生物科技有限公司」） | 完整 |
| 18 | `frontend/src/pages/peptide-catalog/PeptideCatalogPage.tsx` | 24 条食源活性多肽目录：刊头/证据四档图例/吸顶工具栏/5 来源分区轨/卡片/数据说明（范围、口径、快照、脱敏、7 图例、4 证据等级、15 缺口） | **完整** |
| 19 | `frontend/src/pages/peptide-catalog/PeptideCatalogDetailPage.tsx` | LP-xx 详情：hero + 5 章（要点/作用与证据/可标边界/工艺与质量/安全与法规）+ 数据来源页脚 | **完整** |
| 20 | `frontend/src/pages/peptide-catalog/PublicPeptideSequenceDetailPage.tsx` | 公开序列详情：12 字段 + 家族定义 + provenance/DOI/traceability + 免责 | 完整 |
| 21 | `frontend/src/pages/herb-catalog/HerbCatalogPage.tsx` / `HerbCatalogDetailPage.tsx` | 中药材库目录/详情（后端 RMCHM，54 分类，成分/靶点/疾病关联） | **完整** |
| 22 | `frontend/src/pages/news/NewsLayout.tsx` + `NewsListPage/CategoryPage/TagPage/DetailPage` | 莱茵新闻公开侧：三语列表/分类/标签/详情 + 分享/相关阅读/SEO | **完整** |
| 23 | `frontend/src/pages/home/sections/*` | 首页 section 组件库：DataFoundation/CapabilityPillars/ResearchPipeline/AlgorithmEngines/Interface/DataAssets/Innovation/Stories/AboutCTA/UseCases 等 | 完整（可被新页复用） |

> 页面计数：**35 个文件**（23 个页面级文件 + 12 个 `landing/sections` 组件），其中企业内容真正成熟的是
> `/about`、`/platform`、`/about-platform`、`peptide-catalog` 两页、`herb-catalog` 两页、`news` 五页。

## 表 C：现有产品展示能力现状（peptide-catalog）

### C1. 列表页 `/peptide-dictionary`（`PeptideCatalogPage.tsx`，832 行）

- 结构：`CatalogHeader` 刊头 → 证据四档图例（`EvidenceTierGauge`）→ 吸顶工具栏（`CatalogSearchBar`：名称/序列/缩写检索 + 视图）→ `CatalogCategoryRail` 5 个来源分区（milk/plant/animal/aquatic/other）→ 结果栏 + `CatalogCard` 列表 → 底部「数据说明」。
- 数据来源：
  - `frontend/src/knowledge/peptide-catalog.json`（**24 条**，莱茵研发部附件转录）；
  - `_meta` 由 `loadPeptideCatalogMeta()` 单独加载（数据集范围、口径、快照日期、脱敏版本、7 条图例、4 条证据等级、15 条数据缺口），缺失时该区降级不渲染表格；
  - 运行时经 `frontend/src/api/catalog.ts` 的 `fetchPeptideCatalog()` 取数，检索/分类/关联在 `frontend/src/knowledge/peptideCatalog.ts`。
- i18n：`pages.peptideCatalog`，分类名有 en 数据值、无 de 值（回退英文/中文并标 `lang`）。

### C2. 详情页 `/peptide-dictionary/:code`（`PeptideCatalogDetailPage.tsx`，873 行）

- 顶部注释即信息架构（`docs/design/peptide-dictionary-ia-spec-v1.md`）：
  - hero：编号/分类/名称/证据档 chip/判定 chip/可标 chip/摘要
  - **01 本篇要点**、**02 作用与证据**（人体证据评述）、**03 可标边界**（可写与禁写、注册路径）、**04 工艺与质量**（莱茵工艺、检测要点、质量与放行）、**05 安全与法规**（安全性、法规定位）
  - 页脚：数据来源与免责声明
- 实现：`CatalogDetailShell` + `CatalogFieldGroup` + `PeptideDictionarySections`（`PeptideChapter`/`PeptideToc`/各 Block）；
  去重规范「单键单归属」：`HIDDEN_FIELD_KEYS`（10 个停渲染键）+ 每区块白名单，摘要只出现一次。
- 序列子路由 `/sequence/:code`（`PublicPeptideSequenceDetailPage.tsx`）只渲染公开投影 12 字段，不展示工艺/未公开序列。

### C3. 与「企业产品矩阵」的差距（关键）

| 维度 | 现有 peptide-catalog | 旧站「肽产品矩阵」需要 |
|------|---------------------|----------------------|
| 对象 | 研究级条目（LP-xx，文献证据/序列/可标边界） | 商品/SKU（29 项活性肽：鱼胶原蛋白肽、大豆肽、桑叶肽…） |
| 字段 | 证据档、作用机制、工艺、法规定位 | 规格/剂型/含量/包装/MOQ/COA/报价/应用配方 |
| 入口 | 字典检索（学术用户） | 产品目录 + 应用场景 + 索样/询价 |
| 数据源 | `knowledge/peptide-catalog.json`（24 条静态转录） | 产品主数据（需新建） |

## 可复用结论

### 可直接承接（改内容即可上线，不必新建壳）

1. **`/about`（`public/AboutPage.tsx`）** —— 品牌叙事 + 产品名录 + 工厂实拍 + 认证墙 + 联系方式已齐备，是旧站企业内容的**主承接页**。
   缺口：仅中文（需补 en/de 镜像或做语言开关）、产品仅 8 项代表（29 项需补全/接数据）。
2. **`landing/sections/PeptideMaterials.tsx`** —— 15 类原料矩阵（来源/形态/法规/序列/证据/过敏原）三语完整、数据层独立，
   最适合改造成「肽产品矩阵」公开表格（新增规格/COA/MOQ 列即可）。
3. **`peptide-catalog` 列表/详情** —— 三语 + 公开壳 + 分节详情 + SEO + 空/错态，可直接作为「单产品详情页」的骨架；
   但需新增商品字段，不能直接沿用研究口径。
4. **`SectionLayout` + `HomeNav`/`SiteFooter` + 幕结构（`PlatformPage`/`AboutPlatformPage`）+ `AboutCTA`** ——
   旧站「品牌叙事/关于我们」新页的现成版式骨架，样式令牌与响应式已就绪。
5. **`NewsLayout`/`NewsCard`/`NewsSEO`/`NewsDetailPage`** —— 可承接旧站 `bolg` 的新闻/动态；三语与译文回退已实现。
6. **`SocialProof` 合作机构行 + 免责声明机制** —— 版式可复用，但现数据是匿名示例，**不能**当作真实合作伙伴展示。

### 必须新建

1. **「肽产品矩阵 / 产品目录」页（商品口径）** —— 29 项产品的规格、剂型、应用、认证、COA/样品申请；现有字典页字段不匹配，改造成本高于新建。
2. **「工厂与质量」独立页** —— 车间实拍（研发/酶解/UHT/喷雾干燥已有 4 张可复用）、产线、六步工艺、证书原图与编号、参观/验厂预约；现仅在 `/about` 内嵌，无独立 URL 与证书明细。
3. **「合作伙伴」页** —— 真实机构 + 授权状态 + 合作案例；现有 landing 伙伴为匿名示例且明确免责，不能直接上线。
4. **「联系我们」独立页** —— 表单（询盘入库，可复用 `CollaborationInquiriesPage` 后台队列）+ 地图 + 多联系人；现仅 `/about` 底部邮件/电话与 landing 的 demo 预约表单（`submitDemoBooking`，语义不符）。
5. **旧站 URL 迁移层** —— `home/about/service/marketplace/pricing/bolg` → 新路由的 301/重定向表（含 `/en` `/de` 变体），以及 `/about` 的 en/de 内容镜像。

### 不建议复用

- `/landing` 整体：定位是「平台促销」（定价、倒计时、痛点），与旧站 B2B 企业官网叙事不同；其 section 可拆用，页面本身不建议作为旧站首页。
- `/docs`、`/api-docs`、`/faqs`、`/privacy`、`/terms`：主题是 RMFOOD 平台，与旧站企业内容无关（`/terms` 仅公司主体信息可引用）。
- `/innovation`、`/data`、`/stories`：目前是单 section 骨架页，可作为旧站栏目的占位，但需补信息架构后才算「可承载」。

---

### 证据索引

- 路由表：`frontend/src/App.tsx:378-624`（公开）、`:626-1155`（受保护）、`:1159`（兜底）。
- 多语机制：`App.tsx:587-593`（section 多语展开）、`:420-445`（目录多语）、`:460-483`（新闻多语）。
- 公开壳与语言开关：`frontend/src/pages/public/PublicLayout.tsx:6-22`、`frontend/src/components/catalog/CatalogRouteShell.tsx:44`。
- 企业内容：`frontend/src/pages/public/AboutPage.tsx:1-26`（信息架构）、`:198-260`（产品/应用）、`:264-310`（质量/资质）、`:478-540`（联系）。
- 原料矩阵：`frontend/src/pages/landing/sections/PeptideMaterials.tsx:1-10`（定位/合规纪律）、`:94-153`（zh COPY）。
- 伙伴占位：`frontend/src/pages/landing/data/socialProof.ts:39-57`。
- 多肽字典：`frontend/src/pages/peptide-catalog/PeptideCatalogPage.tsx:1-18`、`PeptideCatalogDetailPage.tsx:1-23`、`PublicPeptideSequenceDetailPage.tsx:1-14`。
