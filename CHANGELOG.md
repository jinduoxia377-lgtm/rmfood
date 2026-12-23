# 变更日志（CHANGELOG）

本文件记录 RMFOOD 智能配方设计平台的所有重要变更。

格式基于 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，
版本号遵循 [语义化版本 2.0.0](https://semver.org/lang/zh-CN/)。

> **版本策略**：完整规范见 [ADR-038 语义化版本发布体系](docs/adr/ADR-038-语义化版本发布体系.md)。
> **版本号单一事实源**：[package.json](package.json)（平台发布版本）／ [backend/app/version.py](backend/app/version.py)（后端运行时）。
> **一致性门禁**：`npm run version:check`，CI 中由 `version-gate` job 强制执行。
>
> ⚠️ 本仓库的 **平台发布版本**（本文件）与 **REST API 契约版本**（`v1` / `v2`，见
> [api_version.py](backend/app/api/api_version.py)）是两个独立轴，不得混用。

---

## [Unreleased]

> 暂无。此前本节收录的版本治理与仓库卫生工作已随 `[2.2.0]` 发布，详见下方
> 「Added — 工程治理与基础设施」「Changed」「Fixed — 其他」「Removed」。

---

## [2.4.0] - 2026-12-23

> **平台版本** `2.3.0 → 2.4.0`：MINOR 提升，新增向后兼容功能，**无破坏性 API 变更**。

### Added — 肽物质级国际法规参考域

- 新增 `peptide_substances` 与 `peptide_regulatory_entries` 两张只读参考表
  （迁移 `20261223_000008`）。前者是物质级目录（code / 中英名 / 品类 / 同义词 /
  源蛋白 / 典型分子量 / content_hash），后者是「物质 × 辖区 × 监管路径」的状态行，
  每行携带 `official_url` 与 `evidence_quote`，可回溯到官方原文。
- 种子数据 `backend/app/services/peptide_regulation/seed/peptides.json`：
  **27 个肽物质 / 81 条法规条目**，覆盖欧盟、美国、日本、Codex 等辖区。
- 后端：`app/models/peptide_regulation.py`、`app/schemas/peptide_regulation.py`、
  `app/services/peptide_regulation/`（domain / ports / service / sql_store / seed，
  沿用六边形架构的端口-适配器分层）、`app/api/v1/peptide_regulations_router.py`。
- 前端：`PeptideSubstanceView`（物质级视图）、`api/peptideRegulation.ts`、三语词条。

> 与既有 `international_regulatory_records` 的分工：后者是**法规条文级**（一条法规一条记录），
> 前者是**物质级**（回答「某肽在欧盟/美国/日本分别是什么监管状态」）。两者均为只读参考，
> 不参与配方合规判定。

### Added — 国际法规快照补真实数据

- `eu.json`：`records` 由 0 → **7**。新增新型食品 (EU) 2015/2283、营养与健康声称
  (EC) 1924/2006、授权健康声称清单 (EU) 432/2012、食品补充剂 2002/46/EC、
  传统草药 2001/83/EC、拒绝授权决定 (EU) 2012/379（胶原蛋白肽关节健康声称）、
  新型食品状态咨询 (EU) 2018/456。
- `fda_gras.json`：`records` 由 0 → **2**。GRN 21（Pork collagen）与
  GRN 1171（*E. coli* K-12 生产的 collagen polypeptide），均取自 FDA GRAS
  Notice Inventory 详情页。

### Added — 前端与 GEO

- 证据等级计量 `EvidenceTierGauge` + `pages/peptide-catalog/evidenceTier.ts`
  （肽目录按证据强度分级呈现）。
- `components/seo/PageSEO.tsx`、`config/site.ts`：页面级 SEO 与站点常量收敛。
- 首页：`KpiSnapshotNote`（KPI 口径注记）、`hero/OrvitVisual` + `hero-orbit.css`
  （首屏视觉）、`hero/huangqiCaseRelations.ts`（黄芪案例关系图数据）。
- GEO 入口 `llms.txt` / `llms-full.txt`，由 `Dockerfile.deploy` 显式 `COPY` 进镜像，
  nginx 用精确 `location` 以 `text/plain; charset=utf-8` 直出。
- 肽目录图片新增 12 个物质 × 2 尺寸 = **24 张 webp**。

### Changed — 部署形态与安全

- **HTTPS 上线**：TLS 在本机 nginx 终结，443 承载正文，80 全量 301 到 https；
  证书 Let's Encrypt（`deploy/certs/`，acme.sh DNS-01 签发，只读挂载进容器）；
  启用顺序由 `deploy/scripts/issue_cert.sh` → `enable_https.sh`（含 `nginx -t` 预检）保证。
- HSTS 先以 `max-age=300` 观察（`map $hsts_value` 使明文响应不带该头），
  确认无混合内容后再上调，preload 不可逆故最后考虑。
- nginx：缺失的 `.txt/.xml/.json/.webmanifest` 一律返回 404，不再用首页 HTML 冒充
  200（「假 200」会让 AI 爬虫把首页当 llms.txt 读）；`/docs/` 精确 301 收敛到 `/docs`，
  不影响 `/docs/` 子路径的 404 保护。

### Fixed — 新闻

- 译文 slug 长度上限（v1.3.4）：自动保存稳定 400「slug 不超过 80 字符」。
  `stem[:70]` 可能正好截在连字符上，而 `is_valid_slug` 不允许以连字符结尾，
  新增 `_truncate_slug()` 折叠连续连字符并 strip 首尾，再回落到 `slugify_title`。
- 机器翻译恢复（v1.3.3）：两个独立原因叠加——原 Key 被服务商停用，且后端只能经本地
  代理出站。新增 `Settings.llm_http_proxy`（`LLM_HTTP_PROXY`）与
  `llm_service._resolve_llm_proxy()`，有值时传给 `httpx.AsyncClient(proxy=...)`；
  默认空即直连，避免全局 `trust_env` 把内网调用一起改道。

## [2.3.0] - 2026-12-22

> **平台版本** `2.2.0 → 2.3.0`：MINOR 提升，新增向后兼容功能，**无破坏性 API 变更**。

### Added

- 国际法规只读参考域（ADR-049）：模型 / Schema / 路由 / 服务 + 5 个数据源适配器
  （FDA GRAS、EFSA、JFSA、CODEX、US FDA），`POST /sync` 幂等；前端
  `InternationalRegulationPanel` + 三语 i18n。
- 肽目录图片：`peptide_catalog_images` 元数据表（只存路径 / 来源 / sha256，不存二进制）
  + 128 张 webp 随前端产物下发。
- 新闻机器翻译元数据：`news_article_translations` 新增 5 个 `mt_*` 列，支持
  「机器生成 → 人工审校」状态机，未审校译文禁止发布。

### Fixed

- 页脚版本号长期显示 `v2.1.0`：根因是 `SiteFooter` 读的 `VITE_APP_VERSION` 来自
  被 gitignore 的 `frontend/.env`，且不在 `version:bump` 的 8 个承载点同步范围内；
  同时 `env.ts` 的 `import.meta.env?.X` 可选链会让 Vite `define` 的字面量替换失效。
  改为构建期从根 `package.json` 注入并去掉可选链。

### Changed

- 旗舰案例脚本改为读 `RMFOOD_DSN` / `DATABASE_URL`、按名创建公式、案例 org 取 NULL，
  不再写死开发库的 `FORMULA_ID=1744` / `ORG_ID=1601`。
## [2.2.0] - 2026-12-21

> **覆盖区间**：`v2.1.0`（2026-10-30）之后 → `fffe7f21`（2026-12-19），**451 次提交**
> （`feat` 151 / `fix` 161 / `chore` 36 / `docs` 24 / `refactor` 13 / `design` 11 / `test` 8）。
> **平台版本** `2.1.0 → 2.2.0`：MINOR 提升，新增向后兼容功能，**无破坏性 API 变更**。
> **REST API 契约版本**仍为 `v1`（两轴独立，见 ADR-039）。
> 本条目同时收纳此前 `[Unreleased]` 中的版本治理与仓库卫生工作（实际落地于 2026-10-25 ~ 10-28）。

### Added — 公开内容面（2026-12）

- **莱茵新闻模块**（`9a3970ad` / `f268418b` / `93b2c294`）：独立内容域，不复用 `/api/v1/articles` 内存假数据
  - 数据模型 6 表：`news_categories` / `news_tags` / `news_article_tags` / `news_articles` / `news_article_translations` / `news_article_revisions`
  - 6 态审核状态机（`draft → pending_review → published | scheduled | draft`，另有 `offline` / `archived`）：10 个事件 / 14 条合法转换，全部走**条件 UPDATE**（`WHERE status IN (...)`），并发只有一个命中，其余 409 `STATE_CONFLICT`
  - 修订快照保留最近 30 版；en / de 独立 slug 与独立发布；发布后正文类字段锁定（409 `CONTENT_LOCKED_WHILE_PUBLISHED`）
  - 公开端 8 端点：列表 / 详情 / 分类 / 标签 / `sitemap.xml` / `rss.xml` / 预览 token / 阅读上报；进程内 L1 TTL 缓存（key 带 `max(updated_at)` 版本号）+ 弱 ETag `W/"n{ver}-{sha1}"` + 端点级限流（列表 60/min、带 `q` 30/min、详情 120/min）
  - GEO 字段：`geo_answer` / `takeaways` / `faq` / `citations` / `entities`（`geo_target_queries` 仅内部）；详情页注入 `NewsArticle` + `FAQPage` JSON-LD
  - 管理端 33 路由（A1–A32）：CRUD / 状态流转 / 修订 / 译文 / 分类标签 / 上传 / 统计；6 项 `news:*` 权限（EDITOR 只能操作本人稿件）
  - 前端：三语公开栏目（`/news`、`/news/category/:slug`、`/news/t/:tag`、`/news/:slug`）+ 管理端 `/content/news/*`（列表 / 编辑器 53KB / 分类标签页）
- **匿名只读投影 `/api/v1/public/`**（`9a3970ad`）：统一挂载 news + peptide_catalog 的公开面；响应一律**白名单字段**、绝不 `model_dump` ORM、禁 DDL/DML、`Cache-Control: public, max-age=300`
- **公开肽目录 L2 端点**：`/public/peptide-catalog/categories` / `items` / `items/{code}`（序列编号 `PT-{家族}-{sha1(sequence)前6位}`，与自增 id 解耦）

### Added — 原料目录 v2（免登录可查）

- **食源肽字典** `/peptide-dictionary`（`f268418b`）：L1 策展辞条（`peptide-catalog.json`，60 条 / 5 分类，快照 2026-12-16）+ 蛋白家族视图（`?view=family`）+ 公开序列详情 `/sequence/PT-…`（12 个白名单字段 + provenance / DOI / traceability + 免责声明）
- **中药材库目录** `/herb-dictionary`：RMCHM 分类统计 → 分页条目（24/页，含药食同源开关）→ 成分 / 靶点 / 疾病明细 + CFAM 公告 + 同类药材
- 两条目录均支持 `/en`、`/de`（`CATALOG_ROUTES` / `CATALOG_LOCALE_ROUTES`）；`CatalogRouteShell` 按登录态自动切 `MainLayout` / `PublicLayout`
- 共享组件域 `frontend/src/components/catalog/`（13 文件）：`CatalogHeader` / `CatalogSearchBar` / `CatalogCategoryRail` / `CatalogCard` / `CatalogDetailShell` / `CatalogFieldGroup` / `CatalogFieldValue`
- 双数据源隔离：L1 `staleTime: Infinity`，L2 前端 5 分钟与后端 300s 对齐，queryKey 第三段固定 `peptide-public` 避免互覆盖缓存

### Added — 食源肽数据库（2026-11，35 次 `peptides` 提交）

- **三档溯源**（`c949878b`）：响应派生字段 `traceability` = `doi`（逐条 DOI 确证）/ `database`（数据库级 APD 背书）/ `none`；`type-stats` 增 `count_lit_doi` / `count_lit_apd`（守恒 `doi + apd == lit_confirmed`）
- **零 LLM 幻觉富集**：PubMed 摘要逐字富集 `experimental_evidence` **0 → 505 行**；确定性关键词富集 EE **790** / MOA **765** / TD **441**
- **理化属性范围过滤**（MW / 净电荷 / pI / 疏水性）+ 服务端全库排序 + 按当前筛选导出全库 CSV（列表所见 = 导出所得）
- **机理证据等级**徽章 + 筛选（`mechanism_evidence_level` 迁移 `20261124_000008`）
- `sequence_canonical` 规范化列；`peptide_type_categories` 增 `uniprot_accession`
- **类型维度治理**：`peptide_type_code` 覆盖 **3% → 86% → 100%**（释义驱动确定性映射 + 受控词表扩 4 码 + `AMBIGUOUS` 重映射 153 行）；`activity_types` 受控化 28 → 16 + parent 层级；新增 `is_food_derived` + `food_partition` 食源分区
- **活性度量轴**：`potency_direction` 派生 + `resolve_activity` 读适配 + 前端方向感知（修三处方向错误）；度量轴加列（纯结构，不删列）
- 一键 3D 结构查看（接线已有 3D 管线）；肽分析器 Tab 补齐 **WAI-ARIA Tabs** 键盘可达性（方案 C）
- **数据扩量**：批次 1 载体行 + 序列级确证肽；91 条逐条核验确证肽；129 条三重确证肽入库（库内确证肽达 **232**，补齐蛋清 / 乳清 / 牛骨胶原品类）；活性维度具体化 **52 → 198**；`quality_score` 透明计算 + `source_url`（真 DOI / PMID）补全；MW 计算 97% / 来源生物 83% / 来源蛋白 100%
- BIOPEP-UWM 外部库补 `name`（精确序列匹配，零伪造）；理化缺口补全脚本（确定性算法）
- 食源性多肽深度开发：D7 功能 100% 回填 + D2 来源界新维度全链路

### Added — 食品原料库（2026-11，22 次提交）

- **TCMSP 开放数据库**补 OB% / DL 真实派生值：**11 伪 → 86 真**（纠正核心科学字段伪造数据）；拉丁名二次匹配 83 → 86（触达收录天花板）
- **Wikimedia Commons** 开放 API 补 `image_url`：**0 → 91/128（71%）**
- 字段缺口补齐：`toxicity_class` / `name_en` / `name_latin` / `approved_regions` / 过敏原
- **专家字段级审校工作流**：管理员 / 配方师界面录入 `interactions` / `contraindications` + 字段级审校审计表（`provenance` 溯源）
- `active_ingredients` 策划：TCMSP 原始倾倒蒸馏为有意义活性成分
- **真·语义搜索**：全量 512 维嵌入 + 混合检索；jieba 应用侧预分词激活真·中文全文召回；`TCM_SYNONYMS` 10 → 46 词条
- UI/UX 对齐中药材基准 + 专家审校信息架构重构；共享字段映射 + 详情序列化器（契约收敛 / 越界安全 / 审计加固）

### Added — 市售产品 / Open Food Facts（2026-11）

- OFF 开放 API 补全管道（修 **429 误判为「条码不存在」**）+ 诚实评估结论
- **Open Prices** 开放 API 补 `price` / `currency`（纠正此前「price 无开源源」误判）
- 零售 `search_vector` 全文检索；详情抽屉多语种配料 + NOVA 判定卡 + 多图切换

### Added — 中医辨证与配方引擎（2026-11，第 35–51 批）

- **证型 7 → 11**：新增**血瘀**（桃红四物食养加减版）、**阳虚寒盛**、**食滞胃脘**、**心脾两虚**（归脾汤骨架）、**肝阳上亢**；扩症状同义词表 15 条；与阴虚火旺互斥校验
- **舌脉后端地基** + 前端录入端到端接线；客观指标 lab 扩展（尿酸 / 血糖 / 血脂映射，**血压诚实留空**）
- 中医体质 + 客观指标作为**生成一等输入**；无症状场景兜底融合体质
- **辨证推理链透明化**：体质 → 证型 → 治法 → 经典方骨架透传展示（生成结果页 `f25507fa` + 详情页）
- **君臣佐使真正驱动 GA**（`7ec1ebe9`）：`optimize()` 新增 `skeleton_constraints` 参数，`_evaluate_structural_compliance` 末尾追加「骨架君药命中」加分（命中率 × 0.6 + 剂量合规率 × 0.4）经 fitness 生效；无骨架约束时零贡献（诚实降级）
- **药材白名单三级分级**：L1 食品 106 / L2 新食品原料 / L3 禁用（治本权威源）；`safety_gate` 三闸接入配方 v2；兜底三道闸（白名单 / 剂量上限 / 真实 safety）
- 配方侧深挖：优化参数化 + 循证溯源落库 + AI 生成循证快照（GA 评分 + RAG 引用）；方解 / 适配禁忌结构化报告 + Markdown 导出；研发要素字段可编辑；配方食源肽候选渲染（关联肽库活性 / 功能）；成分 → 食药同源 / 食材机理联动
- 新增算法与服务：`milp_dose_refiner.py`（MILP 剂量精修）、`formula_intelligence.py`、`preference_vector_service.py`、`ai/safety/{safety_gate,herb_whitelist,canonical_names,safety_knowledge_service}.py`、`ai/syndrome/syndrome_induction.py`、`ai/structured_json_repair.py`
- **RAG 套件**：ChromaDB 兼容层 / 批量导入 / 基准 / 增量索引 / 监控 / PubMed 适配 / 限流 / reranker / 来源展示 / 配方 RAG hook
- **MCP**：自建 stdio MCP 服务器（独立进程）+ `mcp_server/domain/` 7 个工具模块

### Added — 企业官网 / 设计系统 / 品牌 / GEO（2026-12）

- **企业门户首页 `/`**（`12c305e7` 撤销 `/` → `/dashboard` 重定向）：登录用户同样渲染官网首页；促销落地页降级为 `/landing`
- **官网拆为 5 个独立路由页**（`cd98583a`）：`/platform`、`/innovation`、`/data`、`/stories`、`/about-platform`，每页独立 SEO + 构建期预渲染 + nginx 直出
- **ADR-047 构建期预渲染**（`5034c480` / `5fab9a2b`）：18 页（3 首页 + 5 栏目 × 3 语）；hreflang **四标签**互指 + `og:locale:alternate` + JSON-LD `@graph`（Organization / WebSite / SoftwareApplication）；幂等（`stripAllPrerender` 先剥后注，防跨页污染）；否决 `vite-plugin-prerender` 与 Next/Remix SSR
- **GEO 抓取入口**：`robots.txt` 放行 11 个 AI / 生成式爬虫（GPTBot / OAI-SearchBot / ChatGPT-User / ClaudeBot / PerplexityBot / Google-Extended / Applebot-Extended / cohere-ai / Bytespider 等）+ `sitemap.xml` + `llms.txt`
- **首页设计系统「素笺 · 釉色 · 界格」**（`2b0724d8` / `427bf97a`）：暖白纸底 `#F7F5F1` + 青瓷釉色 `#26604C`（降彩度 30%，与 `--color-success-700` 解耦）+ 12 栏界格 + 八向 8px 基 + **九档字阶**（`type-scale.css` 唯一权威，挂载 `:is(#hp-main, .lp-root, .sf-root)`）+ 幕标章回（据 / 术 / 合）+ Hero 图版三条编码律（栏位 = 实体类别 / 圆径 = 关联度 / 线型线色 = 组成或关联）
- **ADR-048 品牌标识资产系统**（`fffe7f21`）：20 个固定资产（`full` / `mark` / `light` / `mono` 按语境派生）+ 唯一渲染入口 `BrandLogo`（零 JS 明暗切换：`tone="auto"` 同时输出明暗双图靠 `.dark` 类切换）+ favicon / apple-touch / **PWA manifest** + `--color-brand-*` 令牌层（标识蓝 `#3D3E99` 与功能青瓷刻意分离）
- **三语 i18n**（`c4cefb9a` / `a78a5cb1` / `93b2c294`）：中 / 英 / 德 **43 命名空间 × 3 语**；`localePrefixes.ts` 为唯一权威（此前散落 5 处，加 de-DE 时漏改导致「文案变德文、URL 仍停 /en」）；判定优先级 **URL 前缀 > localStorage > zh-CN**；切换走整页 `location.assign` 以命中预渲染 HTML
- **三层 i18n 护栏**：`i18n:guard`（Vite SSR 真加载模块，非正则；每语言独立 server 避免 8704 条假阳性）+ `pages.*` 逐 key vitest 断言（7 个测试）+ `i18n-hardcode-guard.mjs` 硬编码中文扫描
- `landing:guard` 6 项防退化：数据真实性黑名单 / 路由死链 / JSON-LD 单一来源 / 暗色 `#fff` 残留 / 静态页双源一致 / prerender 13 区块齐备 + URL 全 apex
- 落地页静态化链路：`prerender:landing`（Playwright 渲染 → 剥 `/assets/` 引用 → 回补 `#compliance-notice`）+ `landing.js` 异步探测登录态（`GET /api/auth/me`，200 → `/dashboard`）

### Added — 商务与运营（2026-12）

- **合作意向分诊队列**（`cf2a572d` / `90ff1700`）：此前公开 POST 端点只写不读，线索进库后只能连库跑 SQL
  - 管理端读侧：筛选 / 排序 / 分页 / 详情 / 批量操作，筛选与选中项写入 URL；`status_counts` 应用 `search` / `inquiry_type` 但**忽略 status**（否则选中某状态后另两个角标归零）
  - 状态机 `new → contacted → closed`（允许改回 `new`）：`SELECT … FOR UPDATE` 行锁防 lost update；状态未变直接返回（幂等）；改回 `new` 撞部分唯一索引 → 409 `duplicate_active`
  - CSV 导出：与列表共用 `_filtered_inquiries_stmt`、不分页、硬上限 50,000 行（超出 413）；UTF-8 BOM 防 Excel 乱码；`_csv_safe` 对 `= + - @ / Tab / CR` 开头加前导单引号**防公式注入**
  - 新询价站内通知：给所有 ADMIN 各发一条（`category=COLLABORATION`）；通知失败只记 warning 并回滚通知事务，**不影响公开提交**
- 公开询价端点加固：IP 限流 5 次 / 600s + 同邮箱仅一条 `new`（部分唯一索引兜底）+ 120s 冷却 + `consent` 必须为 `true`

### Added — 工程治理与基础设施

- **批次制开发治理**（`docs/开发规划路线图_2026-11-25.md`）：4 位独立专家并行只读勘察汇总，P0 / P1 / P2 分级 + 「有据可做 / 需先验证前提 / 暂缓」诚实标注；累计完成 **51 批**，每批含 `docs(roadmap)` 回写
- 数据库连接池**平台感知**：非 Windows 启用 `QueuePool` + `pre_ping`，Windows 保持 `NullPool`（ADR-046 已拍板已实施）
- 本草古籍 Markdown 语料库入库（`data(backend)`，22.6MB / 43 文件）
- 中国药典 2025 一部补全 `tcm_herbs` 用法用量 / 注意禁忌 / 功能主治
- 登录成功轮换 CSRF token、登出清除 `csrf_token`、CSRF 头构造统一入口
- 图谱割裂切 B 表 + 知识参考书目端点（`knowledge-sources`）+ `reported_activity` 迁移
- 配料表核查 v2 深度开发 + UI/UX 设计系统规范化
- `test_xinpi_liangxu_batch42.py` / `test_peptide_traceability_p12.py` / `test_skeleton_constraint_drive_p03.py` / `literaturePseudoCitationDegrade.test.ts` / `homeKeyRegistration` 等专项回归测试
- **发布文档集** [docs/release/](docs/release/)：发布流程总览（含平台版本 / API 契约两轴判定表）、`CHECKLIST`、`ROLLBACK`（四类回滚场景 SOP）
- [ADR-039 API 契约版本命名统一](docs/adr/ADR-039-API契约版本命名统一.md)（📋 提案）

### Changed

- 前端 `as any` 清理（类型明确化，`tsc` 全量 exit 0）；后端 ruff 积压清理（`api` 1656 → 193、`models` 461 → 38）；`style(backend)` ruff lint 全量修复
- **GA 性能调优**（S1-6）：`population` 50 → 40、`generations` 40 → 20、早停 `patience` 15 → 8
- `dashboard` statistics 把 8 条 SQL 合并为单条 `UNION ALL`，消除串行往返
- 提交钩子门禁：ruff 门禁改用 backend venv python，默认报告放行 + `RUFF_BLOCK=1` 严格阻止
- 工作流 / 实验 / 分析：区分 403 并显示服务端详情，替换静默空状态
- 版本工具链：`version:bump -- final`（rc 转正只剥离后缀）、`--verify-source-list`（双写清单集合与顺序校验）、`version:test`（45 用例）
- `.husky/pre-commit` 重写为 bash 单一权威（9 节）；`hooks:setup` 接线到 `.git/hooks/pre-commit`
- print / console.log 棘轮：`qc-ratchet.mjs` + `qc-baseline.json` + `qc:baseline`（逐文件计数，只减不增）
- 文档：ADR-046 连接池 docstring 诚实修正；肽库端点 docstring 溯源分层计数准确化；`session.py` `NullPool` docstring 修正
- 首页版面规范 v2：编号 / 轴 / 节奏 / 节头四项归位；模块间距收紧 30%；案例库页面对齐仪表盘设计语言

### Fixed — 数据诚信（红线）

- **清除编造 DFBP 溯源**：合成层 **7,633 条**假 `dfbp_id` 全部清除
- **合成肽编造定量值不外泄**（`5ea67950`）：`synthetic_unverified` **7,560 行**的 `activity_value` / `value_numeric` / `value_unit` 置空（原由 `random.gauss` / `lognormvariate` seed42 编造）
- **学术报告剥离整库编造伪引用**（`3354e820`）：`LITERATURE_DATABASE` 24 条带 DOI 文献经 CrossRef 批量核验为**整库系统性编造**——0/24 作者名匹配、存在的 14 条 DOI 指向完全无关论文、10/24 DOI 本身不存在；文献段整段诚实降级为「文献证据待核验 / 暂无可溯源文献条目」，参考文献仅保留可核验权威来源（药典 [M] / 药食同源目录 [S]）
- **TCMSP OB% / DL** 11 伪 → 86 真；**Wikimedia 图片** 0 → 91/128
- **APD 3,304 行** `measure_source` 补 `none`（幂等 / dry-run）
- 规则引擎反伪造 + 缺失功效词归一；`peptide_type_code` 诚实语义桶（非填充）
- **活性定量回填诚实不做**（P1-2b）：抽样 `pubmed_audited` 505 条中 141 条含 IC50 / EC50 / MIC 模式，但共享摘要导致**伪归属**（同一摘要被多条不同序列引用），正则抽取会把共享值错误归属到每行 → 绝不批量写入无法逐行核验归属的定量值

### Fixed — 合规与安全

- **医疗红线**：剧毒药固有毒性拦截 + RAG manager 签名对齐（P0-A / P0-B）
- **配方 v2 接入 `safety_gate` 三闸**消除合规缺口（P0-3）；兜底三道闸（白名单 / 剂量上限 / 真实 safety）+ S0-6 约束接入
- **30+ 写端点补鉴权**：`compliance` / `doe` / `kg`（synergy / conflict / all）/ `explainability` / `label-check`（ocr / ingredients）/ `report` / `report-export`（pdf / markdown）/ `ingredient-analysis`（ocr / batch）/ `data_flywheel`（collect / validate / train）/ `core`（`submit_task` / `clear_cache`）
- **`tenant_router` 3 个变更端点要求 ADMIN 角色**（此前未认证即可修改多租户隔离与 AI 配置）
- **内部资料撤出静态根目录**，**自助注册默认关闭**（`1f3f2065`）
- 页脚合规声明补全 + 报告措辞中性化 + landing 表单接真实端点（`26e203a0`）；随后按产品方明确否决**撤回登录后页脚的合规声明**（`fix(footer)`）
- **CSRF 加固**：token 仅在缺失时下发（消除 GET 轮换竞态）、头构造去重、token 刷新补 CSRF 头、`location.replace` 跳登录页、agent SSE 去缓存以适配轮换

### Fixed — 其他

- **登录后仍可访问企业官网首页**（`12c305e7`）：`/` 不再重定向到 `/dashboard`，此前登录后再也看不到官网首页
- **`dashboard` / `formulas` 状态统计键名对不上**（`8ff45c91`）：进行中 / 已完成 / 待审核恒为 0
- **审计身份缺失**：`request.state.user_id` / `username` 无人写入致 HTTP 审计 uid 恒为 `None`（`9a3970ad`）
- `SafetyTab` PDF 导出中文乱码（迁移到浏览器打印方案 C）
- 流程管理模块执行 / 鉴权 / 编辑闭环
- `formula-cases`：列表信封 + 可见性统一 + 写端点鉴权 + 案例编辑 + 入参校验
- 食品原料端点：public rate-limit + detail id bounds 422 + `review_status` gating
- `food-peptide` 诚实渲染 + 列表 null 安全 + 错误详情健壮解析
- 肽品类筛选分页限制（`source_protein` 品类精确过滤服务端化）
- `/ai` 页四子标签 UI/UX（Safety / Synergy / Taste / Stability）
- 首页系统性缺陷：暗色表单 / 层级倒挂 / 孤字 / 地标重名
- 版本号口径：`package.json` ×3 / `pyproject.toml` / `config.py` / README 多源不一致 → 8 承载点统一 + `version-gate` CI 门禁
- **提交钩子空转**：`.husky/pre-commit` 从未被执行——husky 未安装在根目录、`frontend/package.json` 无 `prepare` 脚本、`core.hooksPath` 为空，而实际生效的 `.git/hooks/pre-commit` 未被 Git 跟踪；此前 README 宣称的 husky + lint-staged 提交钩子长期是虚假状态
- `version-sources.js` / `bump-version.js` / `version.py` 三处注释「7 个承载点」更正为 8；`version.py` 注释中 `CURRENT_API_API_VERSION` 笔误更正
- **ADR-007 两条不存在的迁移路径**（`backend/app/migrations/versions/`、`backend/app/core/migration.py`）更正为实际结构
- **README 三处失实描述**更正：提交钩子机制、`print()` 清理状态、husky / lint-staged 状态

### Removed

- **构建产物从版本控制移除**（`e6dd60fb`）：7 个目录 / **675 个文件**；过程产物加入 `.gitignore`（`c11ecfb7`）
- 1,139 个运行期产物移出 Git 索引（`pg_data_new/` 971 + `coverage_measurements/` 95 + `pytest-of-Administrator/` 73），`backend/` 跟踪文件 2,891 → 1,731
- 根目录 21 个一次性临时输出与误操作产物移出索引，归档至 `backend/archive/trash-2026-10-25/`
- 删除 `public/favicon.svg`、`public/logos/logo.svg`，旧图归档 `docs/design/logo-case-study/assets/legacy-logo.svg`
- 删除首页 `PlatformOverview` 索引节（12 → 9 区块，5 个入口由页脚吸收）；删除 Hero 的 96px 孤立「01」

### 迁移与部署注意

- **新增迁移**：末位 tracked 为 `20261218_000001_add_news_tables.py`（新闻 6 表）；`20261221_000002_add_news_geo_fields.py`（GEO 6 列）当前**尚未入库**（`git status` 为未跟踪）
- **Alembic 迁移链存在多 head**：103 个版本文件中解析出 27 个未被引用的 head，合并前须 `alembic merge` 评估
- **新闻模块尚未经数据库实跑验证**：提交 `9a3970ad` 自述「本机无 Postgres，后端测试无法实跑」
- **CI `rollback` job 仍只回滚镜像**，不执行任何 `alembic` 调用；带迁移的版本回滚后数据库仍停在新 schema（须人工按 `docs/release/ROLLBACK.md` 场景 D 执行）
- **`torch` 依赖仍未在 `requirements*.txt` 声明**（源码 9 处 `import torch`）
- 本次未打 tag；如需发布执行：`git tag -a v2.2.0 -m "v2.2.0 - RMFOOD 平台 2026-12-21"`
## [2.1.0] - 2026-10-30

### Added

- **白名单组织体系**：Rhine Molecular 白名单组织（启动自动 ensure + owner_id + 管理员列表特例），免费版与部分 Pro 功能（org-grant + 500 配额），配额仅计新流程已批准，用户加入组织写 `organization_members` 行
- **租户隔离（tenant scope）**：AI 配方生成、GA 生成、实验列表、全局搜索与分析均解析生效组织（cookie 认证路径），未授权用户看到升级提示（`RequirePlan` / `PlanGate`）
- **任务提交注册表**：`submit_task` 真注册表（不再伪造 pending），`list_formulas` 委托 `QueryService`，清理 `clear_cache` 死分支
- **RAG 知识库与配方生成 100% 功能闭环**（含药典十九畏禁忌回填，禁忌 29→55/142）
- **智能体模块 P1/P2/P3 修复** + 工作流耗时优化 + 前端全量测试修复与 i18n 接入

### Changed

- 前端 `as any` 清理（类型明确化，`tsc` 全量 exit 0）；后端 ruff 积压清理（`api` 1656→193、`models` 461→38、`services/core/application` 等）
- 提交钩子门禁：ruff 门禁改用 backend venv python，默认报告放行 + `RUFF_BLOCK=1` 严格阻止
- 工作流/实验/分析：区分 403 并显示服务端详情，替换静默空状态

### Fixed

- **安全**：30+ 写端点补鉴权（`compliance` / `doe` / `kg` / `explainability` / `label-check` / `report` / `export` / `ingredient-analysis` / `data_flywheel` / `core`），`tenant_router` 3 个变更端点要求 ADMIN 角色
- 后端真 `NameError`（F821 ×36 + 3）与 `F601` 重复字典键 ×10（首值被覆写真 bug）修复
- 分析 4 处 schema 不匹配（静默降级 dashboard 指标）修复；日志 `os.getpid` 遮蔽致 `UnboundLocalError`（F823 真运行时 bug）修复
- 白名单：org-grant 403/成员详情、并发 409、缓存 TTL、配额去重计数修复
## [2.0.0] - 2026-10-25

> **首个正式语义化版本发布**。此前项目无任何 git tag、无 CHANGELOG，
> 版本号停留在 `1.0.0`（三处 package.json）而 `backend/pyproject.toml` 已为 `2.0.0`。
> 本次以 `backend/pyproject.toml` 既有的 `2.0.0` 为锚点，统一全平台版本号，
> 并补齐版本治理基础设施。累计涵盖 **564 次提交**（2026-06-10 → 2026-10-25）与
> **48 篇 ADR**（001–039，含 7 组同号续篇）。

### Added — 版本治理基础设施

- 建立平台版本**单一事实源** `backend/app/version.py`（`__version__` / `VERSION_TUPLE` / `RELEASE_DATE`）
- 版本一致性门禁脚本 `scripts/version/check-version.js`（8 个承载点交叉校验 + 双写清单漂移检测）
- 版本发布助手 `scripts/version/bump-version.js`（patch / minor / major / rc / prerelease / final 原子化更新）
- CI 新增 `version-gate` job，PR 与 push 均强制校验版本一致性
- 根 [package.json](package.json) 新增 `version:check` / `version:bump` / `version:current` 脚本
- 本文件（CHANGELOG）与 [ADR-038](docs/adr/ADR-038-语义化版本发布体系.md) 版本策略记录
- 首个发布标签 `v2.0.0`

### Changed — 平台版本统一

- 平台发布版本由 `1.0.0` 统一升级为 **`2.0.0`**，覆盖 8 个承载点：
  `package.json` / `frontend/package.json` / `miniprogram/package.json` /
  `backend/pyproject.toml` / `backend/app/version.py` / `.env.example` /
  `backend/.env.example` / `CHANGELOG.md`

### Fixed — 运行时版本注入链路

- **修复 `APP_VERSION` 死配置**：`AppInfoConfig` 原无 `alias`，`.env.example` 声明的
  `APP_VERSION` 从未流入运行时。现 `Settings` 新增 `app_version_override` 字段
  （`alias="APP_VERSION"`），`settings.app_version` 属性按
  **环境变量 > `app.version.PLATFORM_VERSION`** 优先级取值
- 后端启动信息、健康检查、API 版本端点、OpenAPI 文档、API Docs 中间件的版本字段
  全部由死值 `"1.0.0"` 改为读取统一事实源，返回 `2.0.0`

### Added — 平台主要能力（本版本区间累计交付）

**AI 智能研发**
- 神经网络配方生成（`neural_formula_network` / `unified_formula_engine`）
- 多目标优化：GA / NSGA-3 / MOEA-D-CMA-ES / MCTS / 并行 MCTS / 模拟退火 / 梯度下降 / 贝叶斯 / LP
- 食源性肽序列分析与设计：Peplink + RDKit + SELFIES + `peptide_analyzer` 全套管线
- LLM 多 Provider 抽象（OpenAI / DeepSeek / 智谱 / 通义千问 / vLLM 自定义端点）
- RAG 检索增强（ChromaDB + FastEmbed 本地 embedding + 文档版本管理）
- Agent 多智能体编排（14 个工具 + MCP 桥接 + 辩论机制 + 记忆服务）

**数据与知识**
- TCMSP / SymMap / RMCHM / CFAM 四源中药数据库融合，**75 个 Alembic 迁移版本**
- DFBP 活性肽数据库 + UniProt / SwissProt 在线客户端
- Open Food Facts 同步 + 本地化映射 + 商品条码检索
- 知识图谱引擎 + 图查询 + 推理 Agent + 推理引擎（Neo4j 可选）
- BM25 / 混合 / 向量 / Elasticsearch 多路检索 + 中文 NLP（jieba）

**实验与合规**
- 电子实验记录本（ELN）+ 实验结果回写配方
- ANIML / JCAMP 仪器数据解析 + 信号处理
- 批次与样本溯源 + 自定义字段 + 价格变动影响分析
- COA 生成器（Word / PDF 导出）
- China Food Regulations 合规引擎 v1 / v2 + 预设约束

**企业能力**
- 多租户隔离（配额 + 安全 + AI 配置）
- RBAC 5 级角色 + 权限生命周期 + 细粒度装饰器
- 团队 / @提及解析 / 邀请链接 / 团队仪表板
- 云端同步（变更队列 + 冲突检测 + Diff 检测 + 同步协议）
- Prompt 版本历史 + Diff 对比 + 回滚
- WebSocket 实时通信（连接管理器 + 广播 + 团队通知）

**前端体验**
- 自建设计系统（Design Token 双源收敛 + 令牌生成器 + 主题门禁 CI）
- Radix UI / shadcn-ui 设计系统迁移
- AI 助手中心 12 个 Tab（对话 / 生成 / 安全 / 协同 / 口感 / 稳定性 / 学术 / Agent / 多目标 / GA / 敏感性 / 向导）
- 微信小程序端（31 个组件 + 3 个分包 + 14 个主包页面域）
- 中英双语国际化（105 个 i18n 文件）

### Fixed — 工程质量

- **TypeScript 编译错误清零**：从 1,331 → 140 → **0**（`tsc --noEmit` 实测通过）
- `console.log` 清理（413 → 0）
- bare `except` 修复（136 → 0）
- AI 硬编码阈值集中化治理（14 个引擎，2026-10-25 批次）
- `xlsx` 替换为 `exceljs`，移除未使用依赖 `passlib`

### Security

- 7 层纵深防御（OWASP Top 10 全覆盖）
- JWT 双 Token（Access + Refresh）+ bcrypt（cost=12）+ 账户锁定（5 次 / 15 分钟）
- API Key AES-256-GCM 加密 + HKDF 密钥派生 + 密钥轮换
- AI 安全专项：Prompt 注入防护 / 输出过滤 / 指令层级隔离 / 批量安全检查
- pip-audit + bandit + safety 供应链扫描接入 CI

### Docs

- [README.md](README.md) 全量重写为实测口径（962 行，41 个内部链接全部验证可达）
- ADR 索引治理：46 篇文档，7 组同号续篇以 `NNNb` 后缀登记
- 新增 ADR-038（语义化版本发布体系）

---

## [1.0.0] - 2026-06-10

> ⚠️ **历史版本，未打 git tag**。`1.0.0` 从未正式发布，仅为
> 三个 `package.json` 的初始默认值。此处登记仅用于保持版本谱系完整。

项目初始化（`git log --max-parents=0` → `71ddbb4 feat: initial commit - RMFOOD智能配方设计平台`），
同期建立 ADR-001 ~ ADR-005：六边形架构 / 事件驱动架构 / 数据分类分级 /
DDD 有界上下文 / 可观测性体系。

---

## 版本谱系

| 版本 | 发布日期 | 类型 | 基线 |
|:-----|:--------:|:-----|:-----|
| `1.0.0` | 2026-06-10 | 初始（未发布，无 tag） | 项目初始化 |
| **`2.0.0`** | **2026-10-25** | **首个正式发布** | **563 commits / 46 ADR** |

## 后续版本约定

| 变更类型 | 触发 MAJOR（3.0.0） | 触发 MINOR（2.1.0） | 触发 PATCH（2.0.1） |
|:---------|:-------------------|:--------------------|:--------------------|
| REST API 破坏性变更 | ✅（同时新建 API 契约版本） | — | — |
| 数据库不兼容迁移 | ✅ | — | — |
| 新增页面 / Tab / 路由 | — | ✅ | — |
| 新增后端端点（向后兼容） | — | ✅ | — |
| 缺陷修复 / 重构（无行为变化） | — | — | ✅ |
| 文档更新 | — | — | ✅ |

> 发布候选使用 `rc`：`2.1.0-rc.1` → `2.1.0-rc.2` → `2.1.0`。
> 完整规则见 [ADR-038](docs/adr/ADR-038-语义化版本发布体系.md)。
