# 莱茵新闻 · 后端架构与 API 方案（03）

> 角色：后端架构负责人（backend-arch）
> 范围：只读代码库后的**可实施方案**；唯一写入文件为本文件。
> 代码基线：`D:\RMFOODFP`，FastAPI 0.115 + SQLAlchemy 2.0.35(async) + PostgreSQL + Alembic 1.13。
> 契约基线：本文的端点/字段已与同目录 `01-product.md`（内容模型、状态、URL、分类/标签、三语）和 `02-frontend.md` §5（`frontend/src/api/news.ts` 的 TS 类型与调用方式）对齐；未对齐项集中在 §0.2 与 §10。
> 结论先行：**新增独立模块 `news`**（公开只读 `/api/v1/public/news/*` + 管理端 `/api/v1/admin/news/*`），**不复用**现有 `/api/v1/articles`（内存假数据）；核心表 `news_articles` + 三语 `news_article_translations`，状态机 6 态，公开读带 `Cache-Control`/ETag，管理端写走 CSRF + 审计 + 角色门控。

---

## 0. 事实核对与跨文档对齐

### 0.1 brief/既有假设 vs 代码事实

| # | 假设 | 代码事实（证据） | 对方案的影响 |
|---|---|---|---|
| F1 | 「APScheduler 已存在，可复用」 | 依赖里有 `apscheduler==3.10.4`（`backend/requirements.txt:61`），但**实际调度器不是 APScheduler**：`app/core/analytics_reports/scheduled_reports.py:4` 明写「使用 asyncio 实现轻量级定时任务调度（替代 APScheduler）」，且是**报表专用**（`register(template_id, cron, recipients)`，`_run_job` 只发邮件） | 定时发布不塞进报表调度器；用「公开查询谓词 + lifespan 60s 扫尾」（§2.4），与 `01-product.md:19` 的「60 秒循环幂等执行」一致 |
| F2 | 角色有 EDITOR/REVIEWER/ADMIN | `app/models/enums.py:6-11` 实际 `GUEST/RESEARCHER/FORMULATOR/REVIEWER/ADMIN`，**无 EDITOR**；`01-product.md:19/42` 明确要求新增 `EDITOR`，且「REVIEWER 是配方审核角色，不能默认等同新闻审核」 | 采用**方案 A：新增 EDITOR**（零 DB 迁移），见 §4；方案 B 仅作降级 |
| F3 | 公开 API 前缀 `/api/v1/public/peptide-catalog/*` | 属实：`api/public/__init__.py:17` 共享 router `prefix="/public"`，`main.py:966-969` 以 `/api/v1` 挂载 | 新闻公开读沿用 `/api/v1/public/news/*` |
| F4 | 已有公开文章接口可复用 | `api/articles.py` 是模块级 `SAMPLE_ARTICLES` 假数据（`articles.py:18-58`），无表；`main.py:958-964` 已注册 `/api/v1/articles` | 不复用、不改动；`01-product.md:40` 同结论 |
| F5 | 公开读范式 homepage/collaboration | `homepage.py:33` 进程内 TTL 600s；`collaboration.py:111-117` 按 IP 限流、`:47-61` 入参 camelCase | 公开读 = 进程内 TTL + `Cache-Control`；公开上报 = 同一限流依赖 |
| F6 | 分页字段 | 主流 `{items,total,page,page_size}`（`admin.py:168-172`、`schemas/base.py:18-25`）；公开肽目录 `public/peptide_catalog.py:459-464` 为 `{total,page,page_size,items}` | 公开响应按 `02-frontend.md:421-426` 用 **camelCase `pageSize`**；管理端用 snake_case `page_size` |
| F7 | 字段命名 camelCase 还是 snake_case | 公开投影用 camelCase（`peptide_catalog.py:189-225`；`frontend/src/api/publicPeptideCatalog.ts:12-13` 明写「后端直接给 camelCase，前端不二次映射」）；管理端 CRUD 用 snake_case | 公开读全 camelCase（含 `pageSize`），管理端全 snake_case，见 §3.1 |
| F8 | 上传范式 | `attachments.py:107-158` 大小→魔数→白名单；`utils/file_security.py:226-302` `validate_image_file`（魔数/大小/扩展名），头像 2MB（`:90`）；`users.py:149-206` 头像落盘**未二次编码**；`main.py:1024-1027` 把 `backend/uploads` 挂 `/uploads`（公开） | 复用 `validate_image_file` + **Pillow 二次编码**；Pillow 已在 venv（`utils/captcha.py:11`）但**未列入 requirements.txt**，需补 |
| F9 | 审计中间件自动覆盖 | `core/middleware/audit_middleware.py:348-354`：仅 `POST/PUT/DELETE/PATCH` 或 `status>=400` 落库，GET 只进内存；`deps.py:108-115` 写 `request.state` 供其取用户 | 管理端写自动有 HTTP 级审计；**业务状态变更需显式 `AuditService.log`**；公开阅读上报是 POST 会**误落库**，必须排除（§6.4） |
| F10 | CSRF | `main.py:597` 注册 `CsrfProtectMiddleware`；`security_middleware.py:898-1057` 对**所有**写方法双提交校验，仅硬编码白名单（`:991` collaboration 等） | 管理端写天然受保护（`client.ts:57` 自动注入 `X-CSRF-Token`）；公开 view 上报需豁免一行（§6.5） |
| F11 | 全局限流 | `main.py:600-604` 生产 `requests_per_minute=30`、`requests_per_hour=1000`，按 IP 全局生效（`security_middleware.py:279-300`，白名单仅 `127.0.0.1/::1`）；`EndpointRateLimiter`（`rate_limiter.py:40-45`）只对 `/api/v1/databases/*` 加规则 | **公开新闻会被 30 rpm/IP 卡死**（P0，§6.3/§10） |
| F12 | 缓存后端 | `cache_system.py:45-60`：L1 进程内默认开（TTL 300），**L2 Redis 默认 `l2_enabled=False`**；`invalidate_by_tag`（`:358-384`）仅在 L2 可用时跨进程；主 `Dockerfile:72` 为 `--workers 4` | 跨 worker 失效不可靠 → 「版本号进 key」+ 短 TTL（§5） |
| F13 | 路由自动发现 | `api/__init__.py:38-74` 的 `_LAZY_ROUTER_MODULES` 是 `api_router` 延迟注册清单；`router_registry.py:204-258` 又对 `app/api/*.py` 全量扫描再注册一遍（`main.py:729` 与 `main.py:750`），既有模块存在重复注册（先匹配为准） | 新模块只加 `_LAZY_ROUTER_MODULES`，不改 `main.py` |
| F14 | 迁移版本 | DB 实际 `alembic_version = 20261202_000000`（只读查询）；文件 head 为 `20261203_000001_add_formula_analysis_columns.py`（`down_revision=20261202_000000`）；`alembic.ini` `file_template=%Y%m%d_%H%M%S_slug` | 新闻迁移 `down_revision="20261203_000001"`，部署先补该 revision（§7） |
| F15 | 权限体系 | 三套并存：`deps.py:177-327`（`require_role` + `_get_user_permissions`）、`core/rbac/permission.py:13-104`（`Permission` + `ROLE_PERMISSIONS`）、`api/formulas.py:1879-1911`（私有 `_ROLE_PERMISSIONS`） | 新闻只用 `deps.require_role` + `PermissionChecker`，不新增第四套（§4） |

### 0.2 与 01/02 两份文档的差异（必须先裁决，否则前端联调必撞）

| # | 冲突 | 01-product | 02-frontend | 本文取舍 |
|---|---|---|---|---|
| G1 | 状态集合 | 有 `pending_review`/`approved`/`offline`，且 `offline` 详情返回 **410 Gone**（`01-product.md:117-118`） | `NewsStatus` 只有 `draft/scheduled/published/archived`；`offline` 后公开页 **404**（`02-frontend.md:389/439`） | 后端按 **6 态**实现（§2.1）；`offline` 返回 **410**，前端需把 410 与 404 同页处理并补「已下线」文案（§9.2 协调项 C1） |
| G2 | 分类 URL | `/news/category/:slug`（`01-product.md:124`） | `/news/c/:category`（`02-frontend.md:14/172`） | 前端路由由 02 定；**后端只提供 `category` 查询参数**，sitemap 里分类 URL 按 02 的 `/news/c/{code}` 生成（§3.2 P5 注） |
| G3 | 公开列表端点 | `GET /api/v1/public/news?q=`（`01-product.md:125`） | `GET /api/v1/public/news`（`02-frontend.md:367`） | 采用 02：`GET /api/v1/public/news`（不带 `/articles`） |
| G4 | 置顶与分页 | 置顶区 1 大 2 小，列表 10 条/页 | 列表响应 `pinned?`，建议「置顶不进 total，仅第 1 页单列」（`02-frontend.md:307/865`） | `pinned` 仅第 1 页且无筛选时返回（≤3 条），**不计入** `total`，`items` 不含置顶 |
| G5 | 三语 URL | 详情 slug 为「当前语言的 slug」，缺译文 302 回中文（`01-product.md:21/123/136`） | 详情返回 `translations`、`contentLocale`、`availableLocales`（`02-frontend.md:409-417`） | 新增 `news_article_translations` 表（per-locale slug）；后端**回退中文**并置 `contentLocale='zh-CN'`，由前端 302（§1.1/§3.2） |
| G6 | 预览有效期 | 24h（`01-product.md:97`） | 未定义 | 24h（§3.6） |
| G7 | 管理端 TS 类型 | — | 只引用 `AdminNewsItem/AdminNewsDetail/NewsDraft/AdminNewsParams`，**未给定义** | 本文 §3.4 给出管理端字段（snake_case），02 需补类型 |
| G8 | 审核 UI | 有「编辑写稿 → 审核通过」 | 后台状态机无 `pending_review`，无「提交审核」按钮（`02-frontend.md:442`） | 后端保留 `submit/review` 端点；前端 v1 至少给 ADMIN 直发，EDITOR 必须走 submit（§9.2 C2） |
| G9 | sitemap/RSS 路径 | `/sitemap-news.xml`、`/news/rss.xml`（`01-product.md:95-96`） | 未定义 | 后端提供 `/api/v1/public/news/sitemap.xml`、`/api/v1/public/news/rss.xml?locale=`；nginx 加 alias 把 `/sitemap-news.xml`、`/news/rss.xml` 反代过去（§9.2 C3） |

---

## 1. 数据模型

### 1.1 表清单与取舍

| 表 | 是否建 | 理由 |
|---|---|---|
| `news_categories` | ✅ | 5 个固定分类（`company/product/regulation/research/events`，`01-product.md:96-102`），要 code/slug、三语名、计数、排序；复用 `categories`（无 slug、绑配方域）会污染 |
| `news_tags` + `news_article_tags` | ✅ | 受控词表（≤5 个/篇，`01-product.md:108-109`）+ 热门标签计数；独立于配方的 `tags`（`formula.py:78-88` 的 `Tag` 带 `formulas` 关系） |
| `news_articles` | ✅（核心） | 中文（canonical）工作副本：正文、状态、SEO、置顶、计数、审核、转载授权 |
| `news_article_translations` | ✅ | **02 要求 per-locale slug 与 `translations{locale:{slug,title}}`**（G5）。复用 `translations` 表无法满足「(locale, slug) 唯一 + 独立发布状态」，故新建；`translations` 继续服务其它模块 |
| `news_article_revisions` | ✅ | 发布快照/回滚/审计留痕。不复用 `change_events`：通用 CDC（`change_event.py:30-100`）**无监听器写入**（全仓无业务 `listen(`），且无「按文章取版本/回滚」能力 |
| `news_media` | ⏸ 暂不建 | 图片以 URL 存 `cover_image_url` 与正文内联；媒体库/孤儿清理 Phase 2，避免首版多表多端点 |
| `news_slug_redirects` | ⏸ Phase 2 | 01 已列为 P1（`01-product.md:136`）；Phase 1 规定「已发布文章 slug 不可改」即可规避 |

> 软删除：`news_articles`、`news_categories` 用 `SoftDeleteMixin`（`models/base.py:56-87`，`deleted_at` 可空+索引）；`news_tags` 硬删除（关联 CASCADE）。

### 1.2 表结构（DDL 级）

#### `news_categories`

| 列 | 类型 | 约束/默认 | 说明 |
|---|---|---|---|
| id | BIGINT | PK | 内部主键 |
| code | VARCHAR(50) | NOT NULL, UNIQUE | `company/product/regulation/research/events`（公开筛选用它） |
| name | VARCHAR(100) | NOT NULL | 中文名 |
| name_en | VARCHAR(100) | NULL | 英文名（01 §2.4 三语） |
| name_de | VARCHAR(100) | NULL | 德文名 |
| description | TEXT | NULL | 分类说明（SEO） |
| parent_id | BIGINT | FK self ON DELETE SET NULL, NULL | 两级（预留） |
| sort_order | INTEGER | NOT NULL DEFAULT 0 | 导航排序 |
| is_active | BOOLEAN | NOT NULL DEFAULT true | 停用不删 |
| deleted_at | TIMESTAMPTZ | NULL, INDEX | 软删 |
| created_at / updated_at | TIMESTAMPTZ | NOT NULL | `now_utc_mapped` |

索引：`uq_news_categories_code`、`ix_news_categories_parent`、`ix_news_categories_active_sort (is_active, sort_order)`、`ix_news_categories_deleted`。

#### `news_tags`

| 列 | 类型 | 约束/默认 |
|---|---|---|
| id | BIGINT | PK |
| name | VARCHAR(50) | NOT NULL, UNIQUE（中文名，`tags: string[]` 用它） |
| slug | VARCHAR(60) | NOT NULL, UNIQUE（pinyin，筛选参数用） |
| name_en / name_de | VARCHAR(50) | NULL |
| color | VARCHAR(20) | NULL DEFAULT `#6366f1` |
| usage_count | INTEGER | NOT NULL DEFAULT 0（发布/下线增量维护） |
| created_at | TIMESTAMPTZ | NOT NULL |

#### `news_articles`（canonical zh-CN 工作副本）

| 列 | 类型 | 约束/默认 | 说明 |
|---|---|---|---|
| id | BIGINT | PK | 管理端用；公开列表也返回 `id`（02 的 `NewsListItem.id`，用于 key/去重） |
| slug | VARCHAR(200) | NOT NULL, UNIQUE | 中文 canonical slug；公开 `/news/{slug}`（zh） |
| title | VARCHAR(200) | NOT NULL | |
| subtitle | VARCHAR(300) | NULL | |
| summary | VARCHAR(500) | NULL | 列表摘要 + meta description |
| content_markdown | TEXT | NOT NULL | **唯一内容真源**（Markdown，§6.1） |
| plain_text | TEXT | NOT NULL DEFAULT '' | 由 markdown 去标签得到，供 `q` 的 ILIKE（`01-product.md:125`） |
| cover_image_url | VARCHAR(500) | NULL | `/uploads/news/...` 或 http(s) |
| cover_image_alt | VARCHAR(200) | NULL | |
| category_id | BIGINT | FK `news_categories.id` ON DELETE SET NULL, INDEX | |
| author_id | BIGINT | FK `users.id` ON DELETE SET NULL, INDEX | 作者/编辑 |
| reviewer_id | BIGINT | FK `users.id` ON DELETE SET NULL, INDEX | 审核人 |
| status | VARCHAR(20) | NOT NULL DEFAULT `'draft'`, INDEX | `NewsStatus`（§2.1）；沿用 `Formula.status` 的 String+server_default（`formula.py:103-106`） |
| is_pinned | BOOLEAN | NOT NULL DEFAULT false | 置顶 |
| pin_weight | INTEGER | NOT NULL DEFAULT 0 | 置顶组内权重（01 §3.2 `ORDER BY is_pinned DESC, pin_weight DESC`） |
| view_count | INTEGER | NOT NULL DEFAULT 0 | API 字段 `views` |
| word_count | INTEGER | NOT NULL DEFAULT 0 | 阅读时长 `readingMinutes` |
| scheduled_at | TIMESTAMPTZ | NULL | `status='scheduled'` 必填 |
| published_at | TIMESTAMPTZ | NULL, INDEX | 公开排序键 |
| offline_at / archived_at / reviewed_at | TIMESTAMPTZ | NULL | |
| review_notes | TEXT | NULL | 驳回/下线原因（管理端可见） |
| published_revision_id | BIGINT | FK `news_article_revisions.id` ON DELETE SET NULL, NULL | 当前线上版本 |
| seo_title / seo_description | VARCHAR(200/500) | NULL | 缺省回退 title/summary |
| seo_keywords | JSONB | NULL | `seo.keywords: string[]`（02） |
| canonical_url / og_image_url | VARCHAR(500) | NULL | |
| source_type | VARCHAR(20) | NOT NULL DEFAULT `'original'` | `original/reprint/translation`（01 §2.3 禁止未授权全文转载） |
| source_name / source_url | VARCHAR(200/500) | NULL | |
| authorization_note | VARCHAR(500) | NULL | 转载授权备注（`source_type=reprint` 时建议必填） |
| disclaimer | TEXT | NULL | 免责声明（健康内容合规） |
| locale | VARCHAR(10) | NOT NULL DEFAULT `'zh-CN'` | canonical 语言，固定 zh-CN |
| deleted_at | TIMESTAMPTZ | NULL, INDEX | 软删 |
| created_at / updated_at | TIMESTAMPTZ | NOT NULL | |

索引：

```sql
CREATE UNIQUE INDEX uq_news_articles_slug ON news_articles (slug);
CREATE INDEX ix_news_articles_status_published ON news_articles (status, published_at DESC NULLS LAST);
CREATE INDEX ix_news_articles_category_status ON news_articles (category_id, status);
CREATE INDEX ix_news_articles_pin ON news_articles (is_pinned DESC, pin_weight DESC, published_at DESC NULLS LAST);
CREATE INDEX ix_news_articles_author ON news_articles (author_id);
CREATE INDEX ix_news_articles_scheduled ON news_articles (scheduled_at) WHERE status = 'scheduled';
CREATE INDEX ix_news_articles_deleted ON news_articles (deleted_at);
```

#### `news_article_translations`

| 列 | 类型 | 约束/默认 | 说明 |
|---|---|---|---|
| id | BIGINT | PK | |
| article_id | BIGINT | FK `news_articles.id` ON DELETE CASCADE, INDEX, NOT NULL | |
| locale | VARCHAR(10) | NOT NULL | `en` / `de` |
| slug | VARCHAR(200) | NOT NULL | 本地化 slug；`UNIQUE(locale, slug)` |
| title / subtitle | VARCHAR(200/300) | NOT NULL / NULL | |
| summary | VARCHAR(500) | NULL | |
| content_markdown | TEXT | NOT NULL | |
| plain_text | TEXT | NOT NULL DEFAULT '' | |
| seo_title / seo_description / seo_keywords | VARCHAR/JSONB | NULL | |
| is_published | BOOLEAN | NOT NULL DEFAULT false | 译文单独发布（01：英/德只发布人工审核版本） |
| published_at / updated_at | TIMESTAMPTZ | NULL / NOT NULL | |
| created_at | TIMESTAMPTZ | NOT NULL | |

约束：`uq_news_tr_article_locale (article_id, locale)`、`uq_news_tr_locale_slug (locale, slug)`、`ix_news_tr_article`。

#### `news_article_tags`

`(article_id, tag_id)` 复合 PK，双向 FK CASCADE；`ix_news_article_tags_tag (tag_id)`。

#### `news_article_revisions`（不可变快照）

| 列 | 类型 | 约束/默认 |
|---|---|---|
| id | BIGINT | PK |
| article_id | BIGINT | FK CASCADE, INDEX, NOT NULL |
| version_no | INTEGER | NOT NULL，`UNIQUE(article_id, version_no)` |
| status_snapshot | VARCHAR(20) | NOT NULL |
| snapshot | JSONB | NOT NULL（title/summary/content_markdown/cover/category/tags/seo/source/word_count） |
| editor_id | BIGINT | FK `users.id` SET NULL, NULL |
| change_note | VARCHAR(500) | NULL |
| created_at | TIMESTAMPTZ | NOT NULL |

保留最近 **30** 版/篇（发布/下线/归档/回滚各生成 1 个；`restore` 生成新版本而非覆盖历史，符合 `02-frontend.md:445`）。

### 1.3 状态常量

`app/models/enums.py` 追加（与 `FormulaStatus` 同风格，`str, enum.Enum`）：

```python
class NewsStatus(str, enum.Enum):
    DRAFT = "draft"
    PENDING_REVIEW = "pending_review"
    SCHEDULED = "scheduled"
    PUBLISHED = "published"
    OFFLINE = "offline"
    ARCHIVED = "archived"
```

DB 列 `String(20)` 存 value，不建 PG 枚举、不建 CHECK（沿用 `formulas.status` 现状）；应用层用枚举校验。

### 1.4 slug 规则

- 中文 canonical：`pypinyin==0.55.0`（已在 `requirements.txt`）→ `lazy_pinyin(title)` → 小写 → 非 `[a-z0-9]` 折叠为 `-` → 去首尾 → 截断 80；空则 `news-{yyyymmdd}-{6位随机}`。
- 冲突：自动生成时 `-2/-3` 递增（≤20 次），仍冲突 409 `SLUG_CONFLICT`；**显式传入的 slug 冲突直接 409**（不静默改，前端 `admin.slugTaken` 提示）。
- 译文 slug：管理员在翻译面板手填（英文/德文），`UNIQUE(locale, slug)`；不允许与其它语言的 slug 冲突即可。
- 已发布文章 canonical slug **不可修改**（URL/SEO 稳定）；译文 slug 在译文未发布时可改，发布后同样锁定。

---

## 2. 状态机

### 2.1 状态与公开语义

| 状态 | 含义 | 公开端行为 |
|---|---|---|
| `draft` | 编辑中 | **404** |
| `pending_review` | 已提交待审 | **404**（仅预览 token 可看） |
| `scheduled` | 已审通过、定时未到 | **404**；到点自动可见（§2.4） |
| `published` | 已发布 | **200** |
| `offline` | 已下线（可重新发布） | **410 Gone**（`01-product.md:118`；前端当前按 404 处理，见 G1） |
| `archived` | 归档（终态） | **200**，响应 `archived: true`，前端顶部提示「已归档」（`01-product.md:118`）；不再进列表/分类/标签/sitemap/RSS |

公开可见谓词（单点函数 `_public_visible()`，列表/详情/分类计数/标签计数/sitemap/RSS 全用它）：

```python
public_visible = and_(
    NewsArticle.deleted_at.is_(None),
    NewsArticle.status == NewsStatus.PUBLISHED,
)
```

> `archived` 的详情单独放行（`status in (published, archived)` 且 `published_at is not null`），但**列表只查 published**。

### 2.2 转换表

| 当前 | 事件/端点 | 目标 | 允许角色 | 副作用 |
|---|---|---|---|---|
| `draft` | `POST /admin/news/{id}/submit` | `pending_review` | EDITOR（本人）、ADMIN | 校验 title/summary/content/category/tags≥1；写 revision；清 `review_notes` |
| `pending_review` | `POST /admin/news/{id}/review` `{decision:"approve", publish_now:true}` | `published` | REVIEWER、ADMIN | `published_at=now()`；新建 revision 并回填 `published_revision_id`；`reviewer_id/reviewed_at`；审计；清缓存；标签计数 +1 |
| `pending_review` | `POST /review` `{decision:"approve", scheduled_at}` | `scheduled` | REVIEWER、ADMIN | `scheduled_at`；其余同上（发布时再生成 revision） |
| `pending_review` | `POST /review` `{decision:"reject", notes}` | `draft` | REVIEWER、ADMIN | `review_notes`；`reviewer_id/reviewed_at`；不生成 revision |
| `pending_review` | `POST /admin/news/{id}/withdraw` | `draft` | EDITOR（本人）、ADMIN | 撤回改稿 |
| `draft` / `pending_review` / `offline` | `POST /admin/news/{id}/publish` | `published` | **ADMIN**（EDITOR 必须走 submit） | 跳过审核的直发通道，仅 ADMIN；写 revision；审计；清缓存 |
| `scheduled` | 扫尾任务 | `published` | SYSTEM | 原子 claim；`published_at=max(scheduled_at, now())`；生成 revision；审计；清缓存 |
| `scheduled` | `POST /admin/news/{id}/unpublish` | `offline` | REVIEWER、ADMIN | 取消定时；`offline_at`；审计 |
| `published` | `POST /admin/news/{id}/unpublish` | `offline` | REVIEWER、ADMIN | `offline_at`；审计；清缓存；标签计数 -1 |
| `offline` | `POST /admin/news/{id}/publish` | `published` | ADMIN | 重新生成 revision；审计；清缓存 |
| `published` / `offline` / `scheduled` | `POST /admin/news/{id}/archive` | `archived` | ADMIN | `archived_at`；审计；清缓存 |
| `archived` | `POST /admin/news/{id}/restore` | `published` | ADMIN | 恢复上线（01 未定，先给 ADMIN；`02-frontend.md:442` 状态机也含 archived→published） |
| `draft` / `pending_review` / `offline` | `DELETE /admin/news/{id}` | 软删 | EDITOR（本人 draft）、ADMIN | 已发布/归档禁止直接删（409） |

并发：所有转换用**条件 UPDATE**，禁止「先 SELECT 再改」：

```python
res = await db.execute(
    update(NewsArticle)
    .where(NewsArticle.id == article_id, NewsArticle.status == expected)
    .values(status=target, updated_at=now_utc_mapped())
    .returning(NewsArticle.id)
)
if res.scalar_one_or_none() is None:
    raise HTTPException(409, detail={"error_code": "STATE_CONFLICT", "message": "状态已变化，请刷新后重试"})
```

### 2.3 内容修改锁

- `PUT /admin/news/{id}` 在 `published`/`scheduled` 下只允许：`is_pinned`、`pin_weight`、`seo_title`、`seo_description`、`seo_keywords`、`canonical_url`、`og_image_url`、`cover_image_url`、`cover_image_alt`、`category_id`、`tag_ids`、`translations`。
- 修改 `title/subtitle/summary/content_markdown` → 409 `CONTENT_LOCKED_WHILE_PUBLISHED`（提示先下线或新建版本）。这样公开读直接读 `news_articles` 是安全的，revision 只负责历史/回滚。

### 2.4 定时发布（不依赖报表调度器）

1. **公开读谓词兜底（零延迟）**：`status='published'`，外加 `(status='scheduled' AND scheduled_at<=now())` 在**详情/列表**的可见判断里 OR 进去（`_public_visible_or_due()`），避免扫尾延迟导致读者看不到。
2. **lifespan 60s 扫尾**（对齐 `01-product.md:19`；模式抄 `main.py:331-352` 的 `_whitelist_expiry_loop`）：

```python
async def _news_publish_loop():
    while True:
        await asyncio.sleep(60)
        try:
            async with get_session_factory()() as session:
                rows = (await session.execute(
                    select(NewsArticle.id)
                    .where(NewsArticle.status == NewsStatus.SCHEDULED,
                           NewsArticle.scheduled_at <= now_utc_mapped(),
                           NewsArticle.deleted_at.is_(None))
                    .order_by(NewsArticle.scheduled_at).limit(50)
                    .with_for_update(skip_locked=True)
                )).scalars().all()
                for aid in rows:
                    await news_service.publish_scheduled(session, aid)
                await session.commit()
        except Exception as e:
            logger.warning("[NewsPublish] 扫尾失败（非致命）: %s", e)
```

多 worker 安全：`FOR UPDATE SKIP LOCKED` + 条件 UPDATE（`status=='scheduled'`），重复执行只有一个成功；审计只记一次。

### 2.5 状态机测试矩阵

合法 14 条、非法组合 409、并发双 approve 一成一败、定时到点只发布一次（§8）。

---

## 3. API 契约

### 3.1 全局约定

| 项 | 约定 | 依据 |
|---|---|---|
| 公开读 | `/api/v1/public/news/*`；**camelCase** 字段；`pageSize`；匿名 | `02-frontend.md:367-436` |
| 管理端 | `/api/v1/admin/news/*`；**snake_case** 字段；`page_size`；登录+角色 | `02-frontend.md:498-510` + 仓库管理端惯例 |
| 公开 ID | 列表/详情返回 `id`（02 需要）；分类 `code`；标签 `slug`；不返回 `author.email`、`review_notes`、`deleted_at` | 02 类型 |
| 时间 | ISO 8601 UTC（`2026-12-18T06:00:00Z`）；DB 全 `TIMESTAMPTZ` | `base.py:38-43` |
| 错误体 | `{"detail": "<中文>"}`；需机器区分时 `{"detail":{"error_code","message"}}`（slug/状态/预览 token） | 仓库主流（`detail="` 449 次 vs `detail={` 24 次） |
| 422 | 全局处理器 `{detail, success:false, error, errors[]}` | `main.py:651-665` |
| 写成功 | 创建 201 + 对象；转换 200 + 对象；删除 204 | `attachments.py:77` |
| 公开缓存 | 列表 `public, max-age=300, s-maxage=300`；详情 `max-age=600, s-maxage=600`；分类/标签 `max-age=1800`；预览/view `no-store` | `02-frontend.md:487-489` 的 staleTime 对齐 |
| 管理端缓存 | 全部 `Cache-Control: no-store` | 编辑后即时可见 |

### 3.2 公开读端点

| # | 方法 | 路径 | 鉴权 | 请求 | 响应 | 错误 |
|---|---|---|---|---|---|---|
| P1 | GET | `/api/v1/public/news` | 匿名 | `locale`（默认 `zh-CN`）、`page=1`、`page_size=10`（≤50）、`category`（code）、`tag`（slug）、`q`（≤100 字）、`sort=latest`（默认）\|`views` | `{items:[NewsListItem], total, page, pageSize, pinned?:[NewsListItem]}`；`pinned` 仅第 1 页且无 `category/tag/q` 时返回（≤3），**不计入 total**，`items` 不含置顶 | 404（非法 category/tag：`01-product.md:165-166` 要求 404）、422、429 |
| P2 | GET | `/api/v1/public/news/{slug}` | 匿名 | `locale` | `NewsDetail` = `NewsListItem` + `body`、`seo{title,description,keywords[]}`、`translations{locale:{slug,title}}`、`related[]`（3-4 条，同分类/标签优先）、`archived?` | 404（draft/pending_review/scheduled 未到点/已删）、**410**（offline）、403（预览 token 无效时由 P7 负责）、429 |
| P3 | GET | `/api/v1/public/news/categories` | 匿名 | `locale` | `[{code, name, count}]`（数组，非 `items`；`count`=已发布文章数；三语名按 locale） | — |
| P4 | GET | `/api/v1/public/news/tags` | 匿名 | `locale`、`limit=30`（≤100） | `[{slug, name, count}]`（按 count 降序） | — |
| P5 | GET | `/api/v1/public/news/sitemap.xml` | 匿名 | — | `application/xml`：每条 `<url>` 含 `<loc>`、`<lastmod>`、`<changefreq>weekly</changefreq>`、`<priority>0.7</priority>`，以及三语 `<xhtml:link rel="alternate" hreflang=...>`（仅真实存在的语言版本，`01-product.md:21`）；`base=settings.news.public_base_url` | 正常不 500：异常时返回空 `<urlset>` + `X-News-Sitemap: degraded`（抄 `homepage.py` 永不 500 的约定） |
| P6 | POST | `/api/v1/public/news/{slug}/view` | 匿名（CSRF 豁免） | 空 body | 204 | 404/410（不可见）；429 |
| P7 | GET | `/api/v1/public/news/preview/{token}` | 无（token 即凭证） | — | `NewsDetail` + `preview:true`、`noindex:true`；`Cache-Control: no-store` + `X-Robots-Tag: noindex, nofollow` | 403 `PREVIEW_TOKEN_INVALID` |
| P8 | GET | `/api/v1/public/news/rss.xml` | 匿名 | `locale` | RSS 2.0（该语言最近 20 条；`title/link/guid/pubDate/description/category/author/language`；`lastBuildDate`；`atom:link rel=self`）；`Cache-Control: public, max-age=300`（`01-product.md:129-130`） | — |

公开投影（`NewsListItem`，camelCase，与 `02-frontend.md:395-412` 逐字段一致）：

```json
{
  "id": 12,
  "slug": "rhein-peptide-platform-v2-1",
  "title": "莱茵活性肽平台 v2.1 发布",
  "summary": "本次更新……",
  "coverImage": "/uploads/news/202612/9f3c....webp",
  "category": {"code": "product", "name": "产品与技术"},
  "tags": ["活性肽", "版本发布"],
  "author": {"id": 3, "name": "莱茵编辑部", "avatar": null},
  "publishedAt": "2026-12-18T06:00:00Z",
  "updatedAt": "2026-12-18T06:00:00Z",
  "readingMinutes": 3,
  "views": 128,
  "pinned": false,
  "contentLocale": "zh-CN",
  "availableLocales": ["zh-CN", "en"]
}
```

`NewsDetail` 追加：`body`（Markdown 原文）、`seo{title,description,keywords[]}`、`translations{"en":{"slug":"...","title":"..."}}`、`related[]`。

三语解析：`locale=zh-CN` 读 `news_articles`；`en/de` 读 `news_article_translations`（`is_published=true` 且文章 `published`）；无译文 → **回退 zh 内容**并置 `contentLocale="zh-CN"`，`availableLocales` 只列真实存在的，前端据 `contentLocale≠locale` 做 302（`02-frontend.md:409`）。

### 3.3 管理端端点

基址 `/api/v1/admin/news`，鉴权：`EDITOR+`=EDITOR/REVIEWER/ADMIN，`REVIEWER+`=REVIEWER/ADMIN，`ADMIN`=仅管理员。

| # | 方法 | 路径 | 鉴权 | 请求 | 响应/说明 | 错误 |
|---|---|---|---|---|---|---|
| A1 | GET | `/` | EDITOR+ | `page`、`page_size`（≤100）、`status`（可多值逗号）、`category_id`、`tag_id`、`author_id`、`q`、`locale`、`sort=updated_at_desc`（默认）\|`created_at_desc` | `{items:[AdminNewsItem], total, page, page_size, total_pages}` | 401/403 |
| A2 | POST | `/` | EDITOR+ | `NewsDraft`（§3.4） | 201 `AdminNewsDetail`（`status:"draft"`） | 409 `SLUG_CONFLICT`、400 `INVALID_CATEGORY`、422 |
| A3 | GET | `/{id}` | EDITOR+ | — | `AdminNewsDetail`（含 `content_markdown`、`plain_text` 不返回、`tags`、`translations`、`revisions_count`、`published_revision_id`、`updated_at`） | 404 |
| A4 | PUT | `/{id}` | EDITOR+ | `NewsDraft`（部分字段）；`autosave=1` 时允许只传变更字段（02 的 2s 自动保存，`02-frontend.md:390/504`） | 200 `AdminNewsDetail`；`autosave=1` 不写 revision、不触发状态变化；非 autosave 全量校验 | 404、409 `CONTENT_LOCKED_WHILE_PUBLISHED`、409 `EDIT_CONFLICT`（乐观锁，见下）、422 |
| A5 | DELETE | `/{id}` | EDITOR+（本人 draft）/ADMIN | — | 204 软删；已发布/归档 → 409 `PUBLISHED_ARTICLE_DELETE_FORBIDDEN` | 404/409 |
| A6 | POST | `/{id}/submit` | EDITOR+（本人）/ADMIN | — | 200 `{status:"pending_review"}` | 409、400 `ARTICLE_INCOMPLETE` |
| A7 | POST | `/{id}/withdraw` | EDITOR+（本人）/ADMIN | — | 200 `{status:"draft"}` | 409 |
| A8 | POST | `/{id}/review` | REVIEWER+ | `{decision:"approve"\|"reject", notes?, publish_now?:bool, scheduled_at?:iso}` | 200 `{status:"published"\|"scheduled"\|"draft", published_at?, scheduled_at?, published_revision_id?}` | 409、400 `SCHEDULED_AT_IN_PAST` |
| A9 | POST | `/{id}/publish` | ADMIN（直发）；EDITOR/REVIEWER → 403 | — | 200 `{status:"published", published_at, published_revision_id}` | 403、409 |
| A10 | POST | `/{id}/unpublish` | REVIEWER+ | `{reason?:str(≤500)}` | 200 `{status:"offline", offline_at}` | 409 |
| A11 | POST | `/{id}/schedule` | REVIEWER+ | `{publish_at: iso}`（>now） | 200 `{status:"scheduled", scheduled_at}` | 400、409 |
| A12 | POST | `/{id}/archive` | ADMIN | `{reason?}` | 200 `{status:"archived"}` | 409 |
| A13 | POST | `/{id}/restore` | ADMIN | — | 200 `{status:"published"}`（archived→published） | 409 |
| A14 | POST | `/{id}/pin` | EDITOR+ | `{pinned:bool, pin_weight?:int}` | 200 `{pinned, pin_weight}` | 404 |
| A15 | PUT | `/order` | EDITOR+ | `{items:[{id,pin_weight}]}`（1..200） | 200 `{updated:n}`（单事务） | 400 `INVALID_ORDER` |
| A16 | POST | `/uploads` | EDITOR+ | multipart `file` | 201 `{url,width,height,mime,size}` | 413/415/422 |
| A17 | GET | `/categories` | EDITOR+ | `include_inactive=false` | `{items:[CategoryAdmin]}` | 401/403 |
| A18 | POST | `/categories` | ADMIN | `{code,name,name_en?,name_de?,description?,parent_id?,sort_order?}` | 201 | 409 `CATEGORY_CODE_CONFLICT` |
| A19 | PUT | `/categories/{id}` | ADMIN | 同上（部分） | 200 | 404/409 |
| A20 | DELETE | `/categories/{id}` | ADMIN | — | 204；有文章引用 → 409 `CATEGORY_IN_USE`（否则软删） | 404/409 |
| A21 | GET | `/tags` | EDITOR+ | `q?`、`limit` | `{items:[TagAdmin]}` | — |
| A22 | POST | `/tags` | ADMIN（01：新增标签需管理员审批） | `{name,slug?,name_en?,name_de?,color?}` | 201 | 409 `TAG_NAME_CONFLICT` |
| A23 | PUT | `/tags/{id}` | ADMIN | `{name?,name_en?,name_de?,color?}` | 200 | 404/409 |
| A24 | DELETE | `/tags/{id}` | ADMIN | — | 204（硬删，关联级联） | 404 |
| A25 | GET | `/{id}/revisions` | EDITOR+ | `page`、`page_size` | `{items:[{id,created_at,author,title,word_count,status_snapshot,change_note}], total,...}` | 404 |
| A26 | GET | `/{id}/revisions/{revId}` | EDITOR+ | — | `{id, snapshot, ...}` | 404 |
| A27 | POST | `/{id}/revisions/{revId}/restore` | EDITOR+ | `{note?}` | 200 `{status:"draft", new_revision_id}`（恢复为**新**版本，不覆盖历史；`02-frontend.md:445`） | 404/409 |
| A28 | POST | `/{id}/preview-token` | EDITOR+ | — | 200 `{token, expires_at, url:"/news/preview/{token}"}`（24h） | 404 |
| A29 | PUT | `/{id}/translations/{locale}` | EDITOR+ | `TranslationUpsert`（§3.4） | 200 `{locale, slug, is_published}` | 404/409 `TRANSLATION_SLUG_CONFLICT` |
| A30 | DELETE | `/{id}/translations/{locale}` | ADMIN | — | 204 | 404 |
| A31 | POST | `/{id}/translations/{locale}/publish` | REVIEWER+ | — | 200 `{is_published:true, published_at}` | 404/409 |
| A32 | GET | `/stats` | EDITOR+ | — | `{counts:{draft,pending_review,scheduled,published,offline,archived}, total_views, top_articles:[{id,title,views}]}` | — |

乐观锁（A4）：请求带 `base_updated_at`（前端本地 `baseUpdatedAt`），服务端比对 `updated_at`，不一致返回 409 `EDIT_CONFLICT` + 当前对象（02 的「他人已修改」弹窗，`02-frontend.md:426`）。

### 3.4 管理端请求/响应字段（snake_case）

`NewsDraft`（`extra="forbid"`；`PUT` 时全可选）：

| 字段 | 类型 | 校验 |
|---|---|---|
| title | str | 1..200（非空去空白） |
| slug | str? | `^[a-z0-9]+(?:-[a-z0-9]+)*$`，≤80；缺省自动生成；显式冲突 409 |
| subtitle / summary | str? | ≤300 / ≤500 |
| content_markdown | str | 1..200000 |
| cover_image_url / cover_image_alt | str? | 站内 `/uploads/` 或 http(s)；≤200 |
| category_id | int | 必填（01 单选） |
| tag_ids | list[int] | 1..5（`01-product.md:109`）；去重、存在性校验 |
| seo_title / seo_description | str? | ≤200 / ≤500 |
| seo_keywords | list[str]? | ≤10，每项 ≤30 |
| canonical_url / og_image_url | str? | http(s) 或站内路径 |
| source_type | enum? | `original/reprint/translation`；`reprint` 时 `authorization_note` 必填（服务端校验） |
| source_name / source_url / authorization_note | str? | ≤200/500/500 |
| disclaimer | str? | ≤1000 |
| is_pinned / pin_weight | bool / int | 默认 false / 0 |
| base_updated_at | iso? | 乐观锁 |

`TranslationUpsert`：`slug`（必填，`^[a-z0-9-]+$`）、`title`、`summary?`、`content_markdown`、`seo_title?`、`seo_description?`、`seo_keywords?`；`locale` 限 `en`/`de`（zh-CN 是 canonical，不允许走翻译端点）。

`AdminNewsItem`（A1/A3 返回，snake_case）：`id, slug, title, subtitle, summary, category_id, category{code,name}, tag_ids[], tag_names[], author_id, author_name, reviewer_id, status, is_pinned, pin_weight, view_count, word_count, scheduled_at, published_at, offline_at, archived_at, updated_at, created_at, content_locales[], translations{locale:{slug,is_published,published_at}}`。

### 3.5 阅读量上报

- `POST /api/v1/public/news/{slug}/view` → 204；前端 `sessionStorage` 同会话去重（`02-frontend.md:320`），后端再加 1 小时/IP/slug 去重。
- 计数：`UPDATE news_articles SET view_count = view_count + 1 WHERE id=:id AND status IN ('published','archived')`。
- **不落 `audit_logs`**：`AuditMiddleware.exclude_paths` 加 `/api/v1/public/news`（否则每次阅读插一行审计，§6.4）。
- 限流：`rate_limit_dependency("news-view", 60, 60)`；返回体空（02 用 `mutation retry:0`）。

### 3.6 预览 token

- 生成：`POST /admin/news/{id}/preview-token`（EDITOR+），24h（G6）。
- **不要复用** `utils/auth.create_access_token`（`utils/auth.py:69-97` 强制 `type="access"`，若被 `get_current_user` 接受会把 `sub` 当用户 ID 查库 → 越权）。新增：

```python
def create_news_preview_token(article_id: int, locale: str | None = None) -> tuple[str, datetime]:
    exp = datetime.now(timezone.utc) + timedelta(hours=24)
    payload = {"sub": str(article_id), "loc": locale or "zh-CN",
               "scope": "news:preview", "type": "news_preview",
               "exp": exp, "iat": datetime.now(timezone.utc),
               "iss": settings.security.jwt_issuer, "aud": settings.security.jwt_audience,
               "jti": secrets.token_hex(8)}
    return jwt.encode(payload, settings.secret_key, algorithm=settings.security.jwt_algorithm), exp
```

- 校验：`jwt.decode(..., issuer=..., audience=...)` + `payload["type"]=="news_preview"` + `scope=="news:preview"`；失败统一 403 `PREVIEW_TOKEN_INVALID`（不区分过期/伪造）。
- 预览范围：`draft/pending_review/offline/archived`（`published` 直接走 P2）；返回 `Cache-Control: no-store` + `X-Robots-Tag: noindex, nofollow`（`01-product.md:97`）。

### 3.7 错误码总表

| HTTP | error_code | 场景 |
|---|---|---|
| 400 | `ARTICLE_INCOMPLETE` / `INVALID_CATEGORY` / `INVALID_TAG` / `SCHEDULED_AT_IN_PAST` / `INVALID_ORDER` / `AUTHORIZATION_REQUIRED` | 提交/校验/转载授权缺失 |
| 401 | （deps 统一） | 未登录/令牌无效 |
| 403 | `INSUFFICIENT_ROLE` / `PERMISSION_DENIED` / `PREVIEW_TOKEN_INVALID` / `CSRF token missing` | 角色/权限/预览/CSRF |
| 404 | `ARTICLE_NOT_FOUND` / `CATEGORY_NOT_FOUND` / `TAG_NOT_FOUND` / `TRANSLATION_NOT_FOUND` | 不存在或不可见（draft/pending_review/scheduled） |
| **410** | `ARTICLE_OFFLINE` | 已下线（`01-product.md:118`） |
| 409 | `SLUG_CONFLICT` / `STATE_CONFLICT` / `CONTENT_LOCKED_WHILE_PUBLISHED` / `EDIT_CONFLICT` / `PUBLISHED_ARTICLE_DELETE_FORBIDDEN` / `CATEGORY_IN_USE` / `CATEGORY_CODE_CONFLICT` / `TAG_NAME_CONFLICT` / `TRANSLATION_SLUG_CONFLICT` | 冲突 |
| 413 | `IMAGE_TOO_LARGE` | >8MB（02 客户端上限 8MB，`02-frontend.md:431`） |
| 415 | `UNSUPPORTED_IMAGE_TYPE` | 非 JPEG/PNG/WebP |
| 422 | （全局） | Pydantic 校验 |
| 429 | `RATE_LIMITED` | 全局限流/端点限流 |
| 500 | （全局） | `GlobalExceptionHandler` 统一信封 |

---

## 4. 权限

### 4.1 核实

`UserRole`（`models/enums.py:6-11`）：`GUEST/RESEARCHER/FORMULATOR/REVIEWER/ADMIN`，**无 EDITOR**。`users.role` 为 `VARCHAR(20)`、存大写枚举名、**无 CHECK**（`Enum(native_enum=False)` 默认不建约束；迁移里只有 `ix_users_role`），所以新增枚举成员**不需要 DB 迁移**。`01-product.md:19/42` 明确要 EDITOR，且 REVIEWER 不等于新闻审核。

### 4.2 方案 A（推荐，零迁移）

- `models/enums.py`：`UserRole` 加 `EDITOR = "editor"`。
- `models/user_model.py:116-122` 的 `permission_level` 加 `EDITOR: 3`（与 REVIEWER 同级，不改变既有 0-4 相对序；ADMIN 仍 4）。全仓未见以 `permission_level` 判权的代码（只有定义处），风险可控。
- `core/rbac/permission.py`：加 `NEWS_READ="news:read"`、`NEWS_WRITE="news:write"`、`NEWS_SUBMIT="news:submit"`、`NEWS_REVIEW="news:review"`、`NEWS_PUBLISH="news:publish"`、`NEWS_MANAGE="news:manage"`，并映射到 `ROLE_PERMISSIONS`（EDITOR/REVIEWER/ADMIN）。
- `deps.py:278-326` 的 `_get_user_permissions` 同步加上述权限（供 `require_permissions` 使用）。
- 前端需同步：`frontend/src/types/index.ts` 的 `Role` 加 `EDITOR`、`usePermission.tsx` 映射、角色下拉；02 的 `ContentGuard` 已按 `role==='editor'` 写（`02-frontend.md:414-418`），后端加了就通。
- 影响：`users.py` 的角色更新接口用 `role: UserRole`，自动接受新值；`GUEST` 等既有角色不受影响。

**方案 B（降级，仅在 EDITOR 无法上线时）**：不改枚举，编辑用 `REVIEWER` + `preferences.extra_permissions=["news:write","news:submit"]`（`deps.py:323-325` 已支持），发布仍只给 REVIEWER/ADMIN。缺点：违反 01 的角色语义、权限藏在用户 JSON 不可审计，仅作过渡。

### 4.3 端点-角色矩阵

| 能力 | EDITOR | REVIEWER | ADMIN | 依赖 |
|---|---|---|---|---|
| 读管理列表/详情/统计/修订 | ✅ | ✅ | ✅ | `require_role(EDITOR, REVIEWER, ADMIN)` |
| 建/改草稿、autosave、提交审核、撤回、预览 token、置顶排序 | ✅（本人） | ✅ | ✅ | 同上 + 本人校验 |
| 审核通过/驳回/下线/定时/译文发布 | ❌ | ✅ | ✅ | `require_role(REVIEWER, ADMIN)` |
| 立即发布（跳过审核） | ❌ | ❌ | ✅ | `require_role(ADMIN)` |
| 归档/恢复/删除已发布/分类/标签/译文删除 | ❌ | ❌ | ✅ | `require_role(ADMIN)` |
| 删除草稿 | ✅（本人） | ✅ | ✅ | 服务层校验 |
| 图片上传 | ✅ | ✅ | ✅ | `require_role(EDITOR, REVIEWER, ADMIN)` |
| 公开读 | 匿名 | 匿名 | 匿名 | 无 |

统一依赖（避免三套权限系统再分叉）：

```python
from ..api.deps import require_role
from ..models.enums import UserRole
from ..core.rbac.permission import PermissionChecker

NewsEditor = Annotated[User, Depends(require_role(UserRole.EDITOR, UserRole.REVIEWER, UserRole.ADMIN))]
NewsReviewer = Annotated[User, Depends(require_role(UserRole.REVIEWER, UserRole.ADMIN))]
NewsAdmin = Annotated[User, Depends(require_role(UserRole.ADMIN))]
```

> 不采用 `formulas.py:1879-1911` 的私有 `_ROLE_PERMISSIONS`；新闻权限只进 `core/rbac` 与 `deps._get_user_permissions` 两处。

---

## 5. 缓存与一致性

### 5.1 分层

| 层 | 机制 |
|---|---|
| 浏览器/CDN | `Cache-Control` + `ETag`；公开读可被 CDN 缓存，管理/预览 `no-store` |
| 应用 | `cache_service`（`cache_system.py`，L1 进程内）缓存**公开投影 dict**，不缓存 ORM 对象 |
| DB | 索引 + 分页；`COUNT` 与列表分开查（`admin.py:94` 写法） |

### 5.2 TTL 与 key（版本号进 key，跨 worker 一致）

| 资源 | key | TTL |
|---|---|---|
| 公开列表 | `news:list:{ver}:{sha1(params)}` | 60s |
| 公开详情 | `news:detail:{ver}:{locale}:{slug}` | 120s |
| 分类/标签 | `news:cats:{ver}:{locale}` / `news:tags:{ver}:{locale}` | 300s |
| sitemap / rss | `news:sitemap:{ver}` / `news:rss:{ver}:{locale}` | 300s |
| 管理端 / 预览 | 不缓存 | — |

```python
ver = int((await db.execute(
    select(func.coalesce(func.max(NewsArticle.updated_at), func.now()))
    .where(NewsArticle.deleted_at.is_(None))
)).scalar().timestamp())
```

发布/下线/归档/置顶/排序/改标题/分类改名/译文发布都会 `touch updated_at`（译文发布同时 `touch` 文章），`ver` 变化 → 旧 key 自然不再被读；旧条目靠 TTL 过期。代价：每请求一条 `max(updated_at)` 索引聚合（亚毫秒），换 4 worker 下的一致性。若启用 Redis L2（`CacheConfig.l2_enabled=True`），可叠加 `invalidate_by_tag("news")` 立即清跨进程缓存，作为加速而非正确性保证（L2 默认关，F12）。

### 5.3 失效动作

| 动作 | 处理 |
|---|---|
| 发布/下线/归档/恢复 | 条件 UPDATE → 写 revision（发布类）→ `touch updated_at` → 本 worker `cache_service.delete` 前缀（可选）→ 响应头 `X-News-Cache-Bust: {ver}` |
| 定时到点 | 同上，且只执行一次（条件 UPDATE） |
| 分类/标签/译文改名或发布 | 批量 `UPDATE news_articles SET updated_at=now() WHERE category_id=...`（或译文表 touch 文章）→ `ver` 变化 |
| 置顶/排序 | `touch updated_at`（列表顺序变化必须失效） |

### 5.4 HTTP 缓存头

| 端点 | Cache-Control | ETag |
|---|---|---|
| P1 列表 | `public, max-age=300, s-maxage=300` | `W/"n{ver}-{sha1(query)}"` |
| P2 详情 | `public, max-age=600, s-maxage=600` | `W/"n{ver}-{sha1(locale+slug)}"` |
| P3/P4 | `public, max-age=1800, s-maxage=1800` | `W/"n{ver}-{locale}-{kind}"` |
| P5 sitemap / P8 rss | `public, max-age=300, s-maxage=300` | `W/"n{ver}-{locale}-{kind}"` |
| P6/P7/A* | `no-store` | — |

`If-None-Match` 命中 → 304（`Response(status_code=304)`，无 body）。

### 5.5 一致性边界

- 公开读最终一致：最坏 TTL（60/120s）内旧缓存仍可能被读；`ver` 把窗口压到一次聚合查询。前端另有 5/10min `staleTime`（02），可接受。
- 管理端强一致：不经缓存。
- 阅读量最终一致：允许少量丢失；前端不做乐观 +1（02）。
- 标签/分类计数：`usage_count` 增量维护，允许短暂偏差；P3/P4 的 `count` 用实时 `COUNT`（走索引）或每日重算。

---

## 6. 安全与合规

### 6.1 XSS / 正文渲染

**契约：正文只存 Markdown，不存 HTML；服务端不渲染 HTML。**

- 已核实 `MarkdownRenderer` 无 `dangerouslySetInnerHTML`（`MarkdownRenderer.tsx:95` 的 `isSafeUrl`、`:671` 用于链接、`:447/:656` 用于图片），且是零依赖 React 元素渲染 → 公开 API 返回 Markdown 最安全。
- 后端写入校验：
  - `content_markdown` 1..200000；
  - 拒绝 `</script`、`<iframe`、`<object`、`<embed`、`javascript:`、`data:text/html`（400 `UNSAFE_CONTENT`）；
  - 图片/链接 URL 仅 `/uploads/` 相对路径与 `http(s)://`；`source_url` 同；
  - `plain_text` 由服务端从 markdown 去标签生成（供搜索），**不接受客户端传入**。
- 若设计稿改富文本 HTML：必须加 `nh3`/`bleach` 白名单清洗（当前 requirements **没有**），写入时清洗、存 `content_html`，公开只回清洗后 HTML；新增依赖需审批，+1 人日。
- 单测：`<script>`、`<img onerror>`、`[x](javascript:...)` 被拒或转义。

### 6.2 上传（图片）

1. 大小 ≤ **8MB**（与 02 客户端校验一致，`02-frontend.md:431`）；超限 413。
2. 魔数：`detect_file_mime_from_content`（`file_security.py:185-223`）只认 JPEG/PNG/WebP；**拒绝 SVG/GIF/BMP/TIFF** → 415。
3. Pillow 二次编码：`Image.open(BytesIO)` → `verify()` → 重新 `open` → `convert("RGB")` → `thumbnail((1920,1920))` → WebP(quality=85) → 剥离 EXIF/ICC；`Image.MAX_IMAGE_PIXELS=40_000_000` 防解压炸弹。Pillow 在 venv（`captcha.py:11`）但**未在 requirements 声明**，需补 `Pillow>=10`。
4. 存储：`backend/uploads/news/{yyyy}/{mm}/{uuid4().hex}.webp`（`uploads` 已挂 `/uploads`，`main.py:1024-1027`）；返回 `{url,width,height,mime,size}`。
5. 文件名全 UUID（不保留原名，防路径穿越，参考 `attachments.py:155-160`）。
6. 草稿图片：`/uploads` 公开、UUID 不可枚举；若合规要求草稿图不可公开，Phase 2 改「发布时才生成公开 URL」或预览端点带 token 读图（风险 R5）。
7. 请求体上限：`REQUEST_SIZE_LIMITS`（`security_middleware.py:781-785`）**只定义未接入**；依赖端点内检查 + nginx `client_max_body_size ≥ 10m`。

### 6.3 限流

| 端点 | 策略 |
|---|---|
| P1 列表（含 `q` 搜索） | 搜索 30 次/分/IP（`01-product.md:125`）；无 `q` 时 60 次/分/IP |
| P2 详情 | 120 次/分/IP |
| P3/P4/P5/P8 | 60 次/分/IP |
| P6 阅读上报 | 60 次/分/IP + 1h/slug/IP 去重 |
| A* 管理端 | 60 次/分/用户 |
| A16 上传 | 10 次/分/IP |

**P0 风险**：`main.py:600-604` 全局生产 **30 次/分/IP、1000 次/时/IP**，对所有路径生效（`security_middleware.py:279-300`，白名单仅 localhost）。公开新闻正常浏览（列表 1 + 详情 1 + 分类/标签各 1 + 静态资源）一分钟就会超。三选一（需 lead/运维拍板）：

1. **（推荐）** `RateLimitMiddleware` 对 `GET /api/v1/public/` 放行，交给端点级 `rate_limit_dependency`；改动集中在 `security_middleware.py:332-339`。
2. 生产全局提到 120-300 次/分（影响全站爬虫防护强度）。
3. 靠 CDN 缓存把回源压到 30 次/分以下（不可靠，翻页/首屏仍会超）。

未拍板前新闻公开接口**不可上线**（R1）。

### 6.4 审计

- 自动覆盖：`AuditMiddleware` 对写方法与 `>=400` 落 `audit_logs`（`audit_middleware.py:348-354`），用户来自 `deps.py:108-115`；管理端写自动有 HTTP 级审计。
- 业务审计（显式）：`AuditService.log`（`audit_system.py:144-235`），`resource_type="news_article"`（`AuditResourceType` 无 NEWS，但 `:219` 对非枚举走 `str()`，字符串可用；建议加 `NEWS_ARTICLE="news_article"`），`action` 用 `UPDATE` 或新增 `PUBLISH/OFFLINE/ARCHIVE`（`AuditAction` 是字符串存储，加成员无迁移）。`details` 放 `from_status/to_status/version_no/note`；`old_value/new_value` 只放元数据摘要，**不放正文全文**（防膨胀/泄漏）。
- 公开阅读上报**不落审计**：`AuditMiddleware.exclude_paths` 加 `/api/v1/public/news`（该前缀下 GET 本来只进内存）。
- 不记录：公开 GET、预览 GET。

### 6.5 CSRF

- 管理端写：`client.ts:57` 自动带 `X-CSRF-Token`（读 cookie），`security_middleware.py:1044-1057` 校验；**无需豁免**。
- 公开 view 上报（P6）是 POST，会被 CSRF 拦（匿名无 cookie → 403）。在 `security_middleware.py:991` 的 collaboration 豁免之后加：

```python
if request.url.path.startswith("/api/v1/public/news/"):
    return await call_next(request)
```

仅覆盖公开命名空间，无状态危害（+1 阅读量，另有 IP 限流/去重）。备选是改成 GET（不推荐：违反幂等，会被预取/爬虫放大）。

### 6.6 预览 / 隐私 / 合规

- 预览 token：24h、`type=news_preview`、不参与 `get_current_user`（§3.6）；不做撤销列表（Phase 2 可加 `jti` 黑名单）。
- 公开响应**不含**：作者 email、用户 id（作者 `id` 02 类型需要，仅数字 id，不敏感）、`review_notes`、`deleted_at`、内部路径。
- 作者展示名：`users.full_name` 空则 `username`；头像 `avatar_url` 可为 null。
- 转载合规：`source_type=reprint` 必须填 `authorization_note`（服务端校验，01 §2.3）；`source_url` 仅 http(s)；`disclaimer` 在详情页展示（健康内容「非医疗建议」）。
- 阅读上报只存 `slug+ip` 内存去重，不落库；不采集读者个人信息（PII）。

---

## 7. 迁移与种子

### 7.1 Alembic revision

- 文件：`backend/alembic/versions/20261218_000001_add_news_tables.py`（`alembic.ini` `file_template=%Y%m%d_%H%M%S_slug`）。
- `revision="20261218_000001"`；`down_revision="20261203_000001"`（当前**文件链** head；DB 实际在 `20261202_000000`，部署先补 `20261203_000001`）。
- 建 6 张表（含 `news_article_tags`、`news_article_translations`）+ 索引；`downgrade()` 逆序 drop。
- 新模型必须在 `app/models/__init__.py` 导出（运行时与 `env.py:48-63` 的 `Base.metadata` 都依赖）。
- 索引/约束命名沿用现有风格（`ix_/uq_`，参考 `20261202_000000_add_collaboration_inquiries.py`）。

### 7.2 种子（`backend/scripts/seed_news.py`，幂等，按 `code`/`slug` upsert）

- 分类 5 个（`01-product.md:96-102`）：`company 公司动态 Company Unternehmen`、`product 产品与技术 Product & Tech Produkt & Technik`、`regulation 行业与法规 Industry & Regulation Branche & Regulierung`、`research 科研与合作 Research & Collaboration Forschung & Kooperation`、`events 活动与公告 Events & Notices Veranstaltungen & Hinweise`。
- 标签 15 个（`01-product.md:111`）：`药食同源 yaoshi-tongyuan`、`活性肽 huoxing-tai`、`配方设计 peifang-sheji`、`合规 hegui`、`标签 biaoqian`、`新原料 xinyuanliao`、`白名单 baimingdan`、`版本发布 banben-fabu`、`数据更新 shuju-gengxin`、`算法 suanfa`、`知识图谱 zhishi-tupu`、`合作 hezuo`、`会议 huiyi`、`招聘 zhaopin`、`ESG esg`。
- 示例文章 3 篇：`draft`、`published`（`published_at=now-1d`）、`scheduled`（`scheduled_at=now+1h`）；1 篇带 `en` 译文（`is_published=true`）验证三语回退/`translations`。
- 运行：`backend/venv/Scripts/python.exe scripts/seed_news.py`（`AsyncSessionLocal` + `settings`）。

### 7.3 部署顺序

1. 备份 DB → `alembic current/heads` 核对 → `alembic upgrade head`（`20261202_000000` → `20261203_000001` → `20261218_000001`）。
2. 部署代码（4 worker 重启）→ 跑 seed（仅首次/空库）。
3. nginx：加 `/sitemap-news.xml`、`/news/rss.xml`、`/en/news/rss.xml`、`/de/news/rss.xml` 的 alias（§9.2 C3）。
4. 冒烟：P1/P2/P5/P8、A1/A2/A4、view、上传。
5. 回滚：`alembic downgrade 20261203_000001`（仅新闻未上线时；已发布内容随表删除，先导出）。

---

## 8. 测试计划

### 8.1 单测

| 文件 | 覆盖 |
|---|---|
| `test_news_slug.py` | 中文→拼音 slug、去重 `-2`、空标题回退、显式冲突 409、译文 slug 唯一 |
| `test_news_state_machine.py` | 合法 14 条 + 非法 409；双 approve 并发只成一；定时谓词；`offline→410`/`archived→200` |
| `test_news_i18n.py` | 有/无译文、`contentLocale` 回退、`availableLocales`、hreflang 只含真实语言 |
| `test_news_permissions.py` | 匿名/EDITOR/REVIEWER/ADMIN 矩阵；EDITOR 直发 403；方案 B 降级 |
| `test_news_security.py` | `<script>`/`javascript:` 拒绝；预览 token 伪造/过期；上传魔数/大小/WebP 重编码/EXIF 剥离 |
| `test_news_cache.py` | `ver` 计算、key 稳定、TTL、304 |
| `test_news_sitemap_rss.py` | XML 结构、只含 published、hreflang、RSS 20 条、空表不 500 |

### 8.2 接口测试（复用 `tests/conftest.py`）

- fixtures：`client`（`conftest.py:44-53`，`with TestClient(app)` 跑 lifespan）、`async_client`、`db_session`（`:169-233` 真 PG）、`create_user`（`:250-287`）、`admin_headers`/`researcher_headers`（`:96-104`）。
- 公开：分页边界（`page_size=0/51` → 422）、`category/tag/q/sort/pinned`、置顶不计 total、404（draft/pending_review/scheduled）、**410**（offline）、200（archived）、缓存头、304。
- 管理：创建→submit→review approve→公开可见→unpublish→410 全链路；`PUT autosave=1` 不产生 revision；发布态改正文 409；`EDIT_CONFLICT` 409；`restore` 生成新版本；`PUT /order` 事务。
- 权限：每端点×角色，用 `app.dependency_overrides[get_current_user]`（参考 `test_food_material_review_status_endpoint.py:30-47`）。
- 安全：无 CSRF 的 POST 403；P6 无 CSRF 但超限 429；伪造 `reviewer_id/published_at` 422（`extra="forbid"`）；view 不写 `audit_logs`（断言行数）。
- 回归：旧 `/api/v1/articles` 不被遮蔽；`/api/v1/public/peptide-catalog/*` 不受影响。

### 8.3 命令

```powershell
cd D:\RMFOODFP\backend
.\venv\Scripts\python.exe -m pytest tests/test_news_slug.py tests/test_news_state_machine.py tests/test_news_permissions.py tests/test_news_i18n.py -q
.\venv\Scripts\python.exe -m pytest tests/test_news_public_api.py tests/test_news_admin_api.py tests/test_news_security.py -q
```

### 8.4 验收

- [ ] P1-P8 全部 200/204 且缓存头正确；匿名可访问；置顶不计 total。
- [ ] draft/pending_review/scheduled 404；offline 410；archived 200 + `archived:true`。
- [ ] 14 条合法转换通、非法 409；定时到点 60s 内可见且审计 1 条。
- [ ] 三语：有译文返回本地化 slug/标题、`translations`/`availableLocales` 正确；无译文回退 zh + `contentLocale=zh-CN`。
- [ ] 权限矩阵全绿；EDITOR 直发 403；伪造字段 422。
- [ ] 上传非图片/超大/SVG 拒；WebP 且 EXIF 剥离。
- [ ] view 不写 `audit_logs`；发布/下线 60s 内公开端表现正确。

---

## 9. 文件级改动与工作量

### 9.1 后端

| 文件 | 改动 | 人日 |
|---|---|---|
| `backend/app/models/news.py`（新增） | 6 张 ORM 模型 + 关系 + 索引 | 1.0 |
| `backend/app/models/enums.py` | `NewsStatus`；`UserRole.EDITOR` | 0.1 |
| `backend/app/models/__init__.py` | 导出新模型 | 0.1 |
| `backend/app/services/news_service.py`（新增） | 状态机、slug、revision、缓存 ver、审计、预览 token、三语解析、公开投影 | 1.75 |
| `backend/app/api/public/news.py`（新增） | P1-P8 + sitemap/RSS XML + 阅读上报 | 1.5 |
| `backend/app/api/news_admin.py`（新增） | A1-A32（schema + 路由） | 2.25 |
| `backend/app/api/public/__init__.py` | `from . import news` | 0.05 |
| `backend/app/api/__init__.py` | `_LAZY_ROUTER_MODULES` 加 `'news_admin'` | 0.05 |
| `backend/app/utils/news_safety.py`（新增） | slug、markdown 危险片段校验、plain_text、阅读时长 | 0.5 |
| `backend/app/utils/news_image.py`（新增） | Pillow 二次编码/缩略/EXIF 剥离 | 0.5 |
| `backend/app/core/security/security_middleware.py` | CSRF 豁免 `/api/v1/public/news/`；全局限流对 `GET /api/v1/public/` 放行 | 0.25 |
| `backend/app/core/middleware/audit_system.py` | `AuditAction` + `AuditResourceType.NEWS_ARTICLE` | 0.1 |
| `backend/app/core/rbac/permission.py` | `NEWS_*` + EDITOR/REVIEWER/ADMIN 映射 | 0.25 |
| `backend/app/api/deps.py` | `_get_user_permissions` 加 news 权限 | 0.1 |
| `backend/app/core/config.py` | `news.public_base_url`（默认 `https://rmfood.cn`）、`news.image_max_size=8MB`、`news.preview_hours=24` | 0.1 |
| `backend/app/main.py` | lifespan 注册 `_news_publish_loop`；`AuditMiddleware.exclude_paths` 加 `/api/v1/public/news` | 0.25 |
| `backend/alembic/versions/20261218_000001_add_news_tables.py`（新增） | 建表/索引/降级 | 0.6 |
| `backend/scripts/seed_news.py`（新增） | 分类/标签/示例文章/译文 | 0.3 |
| `backend/requirements.txt` | 补 `Pillow` | 0.05 |
| `backend/tests/test_news_*.py`（7 个新增） | §8 | 1.75 |
| OpenAPI tag/描述 | 管理端 `莱茵新闻`、公开 `公开新闻` | 0.1 |
| **小计** | | **≈ 9.6 人日** |

### 9.2 非后端依赖（需并行）

| # | 事项 | 负责 | 说明 |
|---|---|---|---|
| C1 | 前端 410 处理 + 状态枚举补 `pending_review/offline`（G1） | frontend-arch | 详情页对 410 显示「已下线」，`NewsStatus` 联合类型扩展 |
| C2 | 后台「提交审核 / 审核通过 / 驳回」UI（G8） | frontend-arch | 否则 EDITOR 无法走流程；v1 可先只给 ADMIN 直发 |
| C3 | nginx alias：`/sitemap-news.xml`、`/news/rss.xml`、`/en/news/rss.xml`、`/de/news/rss.xml` → backend；`client_max_body_size 10m` | 运维 | 公开 URL 保持 01 约定 |
| C4 | 前端 `Role` 枚举 + 权限映射加 `editor` | frontend-arch | 方案 A 必需 |
| C5 | 前端补 `AdminNewsItem/AdminNewsDetail/NewsDraft/AdminNewsParams` 类型（G7） | frontend-arch | 本文 §3.4 是权威字段 |
| C6 | 生产全局限流调整（§6.3） | lead/运维 | **上线阻塞** |
| C7 | 分类 URL 形态 `/news/c/...` vs `/news/category/...` 裁决（G2） | lead | 影响 sitemap 里的分类链接 |

### 9.3 里程碑

| 阶段 | 内容 | 人日 |
|---|---|---|
| M1 模型/迁移/种子 | 6 表、迁移、seed、slug/状态机单测 | 2.2 |
| M2 公开读 | P1-P8 + 缓存/ETag + 三语 + XML | 2.3 |
| M3 管理写 | A1-A32 + 权限 + CSRF + 审计 | 2.8 |
| M4 上传/预览/修订/统计 | A16/A25-A28/A32 + 安全测试 | 1.3 |
| M5 联调/回归/部署 | 前端联调、限流拍板、nginx、冒烟 | 1.0 |
| **合计** | | **9.6** |

---

## 10. 风险

| # | 风险 | 等级 | 缓解 |
|---|---|---|---|
| R1 | 生产全局限流 30 rpm/IP 卡死公开新闻 | **P0** | §6.3 三选一，上线前拍板；staging 用 120 rpm 验证 |
| R2 | 4 worker + L2 默认关 → 发布后陈旧 | P1 | `ver` 进 key + 短 TTL；需秒级再启 Redis L2 |
| R3 | 新增 EDITOR 的前端联动（G1/C4） | P1 | 与 frontend-arch 同批；后端先兼容方案 B |
| R4 | 无 HTML 清洗依赖 | P1 | 锁 Markdown-only；上 HTML 必须先加 `nh3/bleach`（审批） |
| R5 | `/uploads` 公开，草稿图可被猜 | P2 | UUID 不可枚举；Phase 2 私有目录/预览 token 读图 |
| R6 | view 上报被审计落库灌爆 `audit_logs` | P1 | `exclude_paths` 加前缀 + 测试断言行数 |
| R7 | Alembic 版本漂移（DB 落后 1 revision） | P1 | 部署前 `current/heads` 核对；`down_revision=20261203_000001` |
| R8 | 重复注册（api_router + registry） | P2 | 既有现象；新模块只加 `_LAZY_ROUTER_MODULES` |
| R9 | 阅读量单行 UPDATE 热点 | P2 | 低流量先用；高流量切 Redis INCR 回写 |
| R10 | `q` 搜正文 ILIKE 慢 | P2 | 限 100 字；只搜 `title/summary/plain_text`；>500 篇再上 jieba 预分词（`food_material.py:80-87` 先例）或 pg_trgm |
| R11 | 迁移删表回滚丢内容 | P2 | 回滚前导出；生产禁直接 downgrade |
| R12 | 定时任务 4 worker 重复执行 | P2 | `FOR UPDATE SKIP LOCKED` + 条件 UPDATE；测试覆盖 |
| R13 | 跨文档契约冲突（G1/G2/G7/G8） | **P1** | 本文 §0.2 逐条列出；联调前由 lead 裁决并回写 01/02 |
| R14 | `archived` 公开可见但列表不可见，易被误解 | P2 | 详情 `archived:true`；sitemap 排除；前端提示 |
| R15 | 译文与中文版本不同步（发布中文后译文未更新） | P2 | `translations.updated_at < article.updated_at` 时管理端标「待更新」；公开仍展示旧译文 |
| R16 | 图片体积/EXIF 处理失败 | P2 | 二次编码失败回退原图（仅当魔数通过）并记 warn；不做静默放行 |

---

## 11. 总结（400 字内）

**核心模型**：6 表——`news_articles`（中文 canonical 工作副本 + 6 态状态机 + 置顶/计数/SEO/转载授权）、`news_categories`（5 固定类，三语名）、`news_tags` + `news_article_tags`（受控词表 ≤5/篇）、`news_article_translations`（en/de 独立 slug + 独立发布，支撑 hreflang）、`news_article_revisions`（发布快照/回滚）。所有状态转换走条件 UPDATE 防并发。

**端点**：公开 `/api/v1/public/news`（列表含 `pinned`/`pageSize`、详情含 `body/translations/related`、分类、标签、sitemap.xml、rss.xml、view 上报、预览），camelCase + `Cache-Control`/ETag；管理 `/api/v1/admin/news` 32 个端点（CRUD、autosave、submit/review/publish/unpublish/schedule/archive/restore、pin/order、uploads、revisions/restore、preview-token、分类/标签、译文、stats），snake_case + CSRF + 审计 + 角色门控。

**权限**：现有 `UserRole` 无 EDITOR；推荐零迁移新增 `EDITOR`（VARCHAR(20)、无 CHECK），前端同步角色枚举。

**关键风险**：①生产全局限流 30 rpm/IP 会卡死公开新闻（P0，上线前必须放行 `/api/v1/public/` 或提额）；②4 worker + Redis L2 默认关，靠 `max(updated_at)` 进缓存 key + 短 TTL；③阅读上报 POST 会被审计中间件落库，须加 `exclude_paths`；④无 HTML 清洗依赖，正文锁 Markdown-only；⑤DB 迁移落后一个 revision；⑥与 01/02 存在状态集（offline 410）、分类 URL、admin 类型等契约冲突，联调前需裁决。

**工作量**：后端约 9.6 人日。

---

## 变更记录 · 第三轮（2026-12-20，封面图专项）

### 1. 乐观锁误判（P0，影响全部保存）

`_check_optimistic_lock` 依赖 `_same_instant`，原本按**微秒**比较 `updated_at`。但对外线格式 `iso_utc()` 只序列化到秒，而 DB 的 `TIMESTAMPTZ` 带微秒——前端把刚 `GET` 到的 `updated_at` 原样回传也必然不等，于是**每一次 `PUT` 都返回 409 `EDIT_CONFLICT`**（编辑器自动保存、手动保存、换封面全部失败）。

修复：`_same_instant` 统一截到秒再比较（两侧都先 `as_naive_utc`）。新增回归用例 `test_update_with_returned_updated_at_succeeds`：用 GET 拿到的 `updated_at` 连续保存两次都必须 200。

### 2. 公开详情新增 `ogImage`

`_build_detail` 增加 `ogImage: article.og_image_url`（管理端可单独指定社交分享图，未填由前端回退封面图）。列表接口仍只给 `coverImage` / `coverImageAlt`，避免列表多传无用字段。

新增用例 `test_detail_cover_and_og_image_fields`：断言三个字段存在、种子稿件 `ogImage` 为空，写入后原样返回。

### 3. 图片上传接口行为（复核，未改代码）

`POST /api/v1/admin/news/uploads`（权限 `news:update`）实测返回：

| 场景 | 状态码 | error_code |
|:---|:---|:---|
| 正常 PNG/JPEG | 200 + `{url,width,height,mime,size}` | — |
| 非图片（伪造扩展名） | 415 | `UNSUPPORTED_IMAGE_TYPE` |
| 超过 8MB | 413 | `IMAGE_TOO_LARGE` |

上传后的文件由 `app.mount("/uploads", StaticFiles(...))` 提供，实测 `200 image/webp`。**注意**：上传失败的前端根因是请求头（见 02-frontend.md §17），接口本身没问题。

## 变更记录 · 第四轮（2026-12-20 晚，收尾）

### 1. en/de 分类与标签接口 500（P0，真实线上缺陷）

`GET /api/v1/public/news/categories?locale=en-US` 与 `.../tags?locale=de-DE` 直接 **500**：

```
TypeError: Boolean value of this clause is not defined
  news_service.py:1155 in public_tags
  .where(*([public_list_condition()] + ([localized] if localized else [])))
```

`localized_condition()` 对 en/de 返回 SQLAlchemy 表达式、对 zh-CN 返回 `None`；而 `if <表达式>` 会触发 `ClauseElement.__bool__` 抛异常。**只有中文站是好的，英德两站一进新闻页就有三个 500**（分类、标签、以及依赖它们的侧栏）。

修复：`conditions = [public_list_condition()]; if localized is not None: conditions.append(localized)`（`public_categories` / `public_tags` 各一处）。

新增回归用例 `test_categories_and_tags_localized_locale`（en-US / de-DE 参数化）。

### 2. 下线 / 归档 / 审核接口要求必填 body

`payload: ReasonIn` 声明为必填请求体，任何直接 `POST` 不带 body 的调用方都会得到 `422 body: Field required`。前端 axios 恰好会发 `{}` 所以没暴露，但脚本/其它服务会踩。

修复：三处签名改为 `request: Request, payload: ReasonIn | None = None`，取用时 `payload.reason if payload else None`。新增用例 `test_unpublish_accepts_empty_body`。

### 3. 详情缓存策略（下线要立刻生效）

`Cache-Control` 从 `public, max-age=600, s-maxage=600` 改为：

```
public, max-age=0, s-maxage=60, must-revalidate
```

原因：稿件下线后，读者浏览器仍会在 10 分钟内命中本地缓存继续看到全文（撤稿场景不可接受）。现在浏览器每次重验证（ETag 命中仍是 304，成本极低），CDN 侧 60 秒。列表/分类/标签/XML 维持原值。

### 4. 第四轮验证

| 检查项 | 结果 |
|:---|:---|
| `pytest tests/test_news_public_api.py` | 22 通过 |
| `pytest tests/test_news_admin_api.py` | 19 通过 |
| 三语 `categories` / `tags` 实测 | zh-CN / en-US / de-DE 全部 200 |


## 变更记录 · 第五轮（2026-12-21 夜，v1.2 GEO / 译文实时化）

### 1. 数据模型：`geo_*` 六个字段

迁移 `backend/alembic/versions/20261221_000002_add_news_geo_fields.py`（`down_revision = "20261221_000001"`，已 apply，head 现为 `20261221_000002`），用 `op.batch_alter_table` 同时给两张表加列：

| 列 | 类型 | 公开 | 说明 |
|:---|:---|:---|:---|
| `geo_answer` | `Text NULL` | 是 | AI 摘要（答案先行，1–3 句） |
| `geo_takeaways` | `JSONB` 默认 `[]` | 是 | 关键要点，≤8 条 |
| `geo_faq` | `JSONB` 默认 `[]` | 是 | `[{question, answer}]`，≤10 组 |
| `geo_citations` | `JSONB` 默认 `[]` | 是 | `[{title, url, publisher}]`，≤20 条 |
| `geo_entities` | `JSONB` 默认 `[]` | 是 | 核心实体/术语，≤20 个 |
| `geo_target_queries` | `JSONB` 默认 `[]` | **否** | 目标问题，仅内部编辑参考 |

`news_articles`（中文稿）与 `news_article_translations` 各一套——译文可以有自己的 GEO，不必等中文稿。

### 2. 写契约

- `ArticleIn` 与译文 payload 都接受这 6 个字段；`seo_keywords` / `geo_*` 采用**显式存在才覆盖**（`"key" in payload`），因此部分更新不会把未提交的 GEO 字段清空。
- 译文 payload 新增可选 `base_updated_at`：客户端把「读到的最新 `updated_at`」带回来做乐观锁。
- `upsert_translation`（A29）与 `publish_translation`（A31）现在都返回**完整译文投影**（此前只回 id/locale），前端可直接用返回值回写缓存，不必二次拉取。
- 冲突判定用 `_same_instant()` 把微秒截到秒再比较：Postgres 存微秒、JSON 序列化会丢精度，不截断会把自己刚存的值判成过期（实测踩过）。

### 3. 读契约

- 公开详情新增 `geo: {answer, takeaways, faq, citations, entities}`，由 `_geo_view(article, translation)` 生成：**逐字段「译文优先，缺则回落中文稿」**。所以只翻了正文、没填 GEO 的译文不会把中文 GEO 抹掉。
- `geo_target_queries` 永不进公开响应。
- 公开详情同时返回 `canonicalSlug`（该语言真实存在的 slug），供前端拼 hreflang。

### 4. 已知缺口（本轮未修，记录在案）

`MUTABLE_WHILE_PUBLISHED` 目前只是文档常量，真正的发布态拦截只针对 `CONTENT_FIELDS = {title, subtitle, summary, content_markdown}`。因此：

- `geo_*` 在已发布稿件上**可以直接改**（与 `seo_*` 一致，符合预期）；
- 但同样意味着任何不在 `CONTENT_FIELDS` 里的未来字段默认都可改。若要收紧，应把拦截改成白名单判定，而不是继续往黑名单里加字段。
- 前端对已发布/定时稿件**关闭自动保存**（正文受内容锁），所以改 GEO 必须手动点「保存」——这是既有设计，本轮 e2e 据此调整用例。

### 5. 本轮验证

| 检查项 | 结果 |
|:---|:---|
| `alembic upgrade head` | 已 apply，head = `20261221_000002` |
| `pytest tests/test_news_geo_api.py` | 6 通过（新增） |
| `pytest tests/test_news_public_api.py + test_news_admin_api.py + test_news_geo_api.py` | **47 通过** |
| 公开详情实测 | `geo` 五字段齐备、`canonicalSlug` 正确、`geo_target_queries` 未泄漏 |
| 管理端实测 | A29/A31 返回完整译文投影；`base_updated_at` 过期 → 409 `EDIT_CONFLICT` |

## 变更记录 · 第六轮（2026-12-22，v1.3 自动机器翻译）

### 1. 数据模型：译文新增 5 个 MT 元数据列

迁移 `backend/alembic/versions/20261222_000003_add_translation_mt_meta.py`，给 `news_article_translations` 新增五个**全部可空**的列（人工撰写的译文这五列保持 `NULL`，行为与 v1.2 完全一致）：

| 列 | 说明 |
|:---|:---|
| `mt_provider` | 生成方 |
| `mt_model` | 模型标识 |
| `mt_generated_at` | 生成时间 |
| `mt_reviewed_at` | 人工校订通过时间 |
| `mt_reviewed_by` | 校订人 `users.id`（不建外键，与审计日志保持解耦） |

派生状态 `mt_status` **不落库**，由模型属性按时间戳计算：

| `mt_status` | 条件 | 含义 |
|:---|:---|:---|
| `None` | `mt_generated_at IS NULL` | 人工撰写，不受 MT 闸门约束 |
| `pending_review` | 有 `mt_generated_at`、无 `mt_reviewed_at` | 机器生成，待人工校订 |
| `reviewed` | 两者都有 | 已校订，可发布 |

不落库的理由：状态是几个时间戳的函数，一旦落库，每次写 `mt_*` 都得同步维护一列，迟早出现「状态列说已校订、时间戳说没校订」的不一致。

### 2. 新服务 `app/services/news_mt_service.py`

**职责：只产出 payload，不写库。** 落库仍走既有的 A29 upsert 链路——生成与保存分离，「生成失败」不会留下半条脏数据，也便于把上游故障与写库故障分开定位。

**提示词规则**（写死在服务里，不交给调用方）：

- 保结构：Markdown 的标题层级、列表、表格、代码块结构保持不变；
- 保链接：源文中的 URL 原样保留；
- 保数字：剂量、日期、百分比、法规编号一律不改写；
- **禁止编造源文没有的字段**：源文没有 FAQ / 要点 / 实体，就不要「顺手补全」。

**`_normalize(raw, source_keys=...)` 硬过滤**：模型输出先过一道白名单，`source_keys` 里没有的字段一律丢弃。模型很乐意「帮我把空字段补上」，这是最危险的一类幻觉——把编造的内容翻成外文，读者完全看不出来。

**`_lost_urls` 链接保全校验**：源文 URL 集合与译文 URL 集合求差；有丢失 → **重试一次** → 仍丢失则 422 `MT_LINK_LOST`。丢链接是最容易被忽略的翻译劣化。

**错误码**：

| 码 | HTTP | 场景 |
|:---|:---|:---|
| `MT_UNAVAILABLE` | 503 | 未配置 MT 通道 |
| `MT_UPSTREAM_ERROR` | 502 | 上游超时 / 5xx |
| `MT_INVALID_OUTPUT` | 422 | 归一化后仍不可用 |
| `MT_SOURCE_EMPTY` | 400 | 中文稿没有可译内容 |
| `MT_LOCALE_UNSUPPORTED` | 400 | 非 en / de |
| `MT_STALE_SOURCE` | 409 | 生成期间该译文被他人修改 / 创建 / 删除（见 §9） |
| `MT_CREDENTIAL_INVALID` | 503 | 上游拒绝当前凭证（401/403），重试无效，必须换 Key（见 §10） |

### 3. A33 / A34

**A33 `POST /api/v1/admin/news/{id}/translations/{locale}/machine-translate`**

- 权限 `news:update`；body `{overwrite}`。
- 闸门：译文**已发布** → 409 `TRANSLATION_PUBLISHED`（不能覆盖线上译文，要重译先下线）；已有译文且**已人工校订**、`overwrite=false` → 409 `MT_OVERWRITE_FORBIDDEN`（重译会丢弃校订结果，必须显式确认）。待审或人工草稿可直接覆盖，不需要 `overwrite`。前端已做确认弹窗，这里是双保险——API 必须自己守得住。
- slug 规则：**已有译文沿用原 slug**（保住线上 URL 与外部链接）；新译文用文章 slug；冲突时依次追加 `-2` … `-20`。

**A34 `POST …/translations/{locale}/review`**（前缀同 A33）

- 权限 `news:review`；body `{notes}`。
- **幂等**：重复调用不报错；第二次起**保留首次校订时间与校订人**（谁第一个签字就记谁，不被后到的确认覆盖）。
- 人工撰写的译文（`mt_status` 为 `None`）→ 409 `NOT_MACHINE_TRANSLATED`：这个端点只用于校订机器稿，不该成为「给任意译文盖个已校订章」的通道。

### 4. 发布闸门

`publish_translation` 在 `mt_status == pending_review` 时返回 409 `TRANSLATION_NEEDS_REVIEW`。

前端禁用按钮是**体验**，这里才是**闸门**：直接打 API、脚本批量发布、前端漏判，都必须被这一层挡住。

### 4.1 本轮未做（记录在案）

- **机翻频率限制**：A33 每次调用都是一次真实 LLM 请求（含费用），目前只靠 `news:update` 权限与前端按钮防重复点击，没有按用户 / 文章的冷却窗口或配额。批量重译多篇文章时要注意成本。
- **提示词注入**：中文稿正文是用户输入，会进入提示词。当前防线是输出侧的硬约束（`_normalize` 白名单 + 链接保全 + 长度截断）与人工校订闸门，而不是试图在输入侧过滤。
- **未做 MT 译文与中文稿的漂移检测**：中文稿改版后，已校订的外文稿不会自动回到待审。若中文侧改的是事实性内容，需要人工重新机翻。

### 5. 投影与公开披露

- `project_translation_full` 新增 6 个字段：`mt_provider` / `mt_model` / `mt_generated_at` / `mt_reviewed_at` / `mt_reviewed_by` / 派生 `mt_status`。
- `news_service._build_detail` 新增 `machineTranslated: {generatedAt, reviewedAt} | null`：机器稿给时间，人工稿给 `null`，公开页据此决定是否渲染披露行（见 `02-frontend.md` §21.5）。

### 6. 审计

| 动作 | 审计 action | 级别 |
|:---|:---|:---|
| 自动翻译生成 | `translation_machine_translate` | UPDATE |
| 人工校订通过 | `translation_review` | APPROVE |

两者都要能回答「这段外文是谁、用哪个模型、什么时候生成的，又是谁批准上线的」——机器翻译的合规追溯不能只靠时间戳。

### 7. 本轮验证

| 检查项 | 结果 |
|:---|:---|
| `alembic upgrade head` | 已应用 `20261222_000003`（`alembic current` = head，5 列均存在） |
| `pytest`（news 六件套） | **88 passed**，其中 `test_news_mt_api.py` **15 项** |
| A33 错误码矩阵 | 503 `MT_UNAVAILABLE` / 422 `MT_INVALID_OUTPUT` / 422 `MT_LINK_LOST` 各 1 项通过 |
| 发布闸门（待审 → 409） | 通过：`TRANSLATION_NEEDS_REVIEW` |
| A34 幂等与 `NOT_MACHINE_TRANSLATED` | 通过（重复确认保留首次校订时间/人） |
| 保真过滤 | 通过：源文没有的 `seo_keywords` / `geo_*` 即使模型编造也不落库 |
| 真实上游联调 | 09:06（de）/ 09:12（en）两次真实机翻成功；11:20 起上游 401，凭证问题 |

新增测试文件 `backend/tests/test_news_mt_api.py` 用打桩 LLM（`monkeypatch` 替换
`news_mt_service.llm_service`）覆盖：机翻→待审→校订→发布全链路、覆盖闸门、上游异常、
保真过滤、权限矩阵、公开披露。**打桩点必须在 `news_mt_service` 模块上**——它按名字绑定了
单例，patch `app.services.llm_service.llm_service` 不会生效。

顺带修掉一个 v1.2 遗留：`test_news_models.py` 的 `EXPECTED_COLUMNS` 没跟上 GEO 六列，
导致 `test_columns_match_documented_spec` 对 `news_articles` / `news_article_translations`
长期失败；本轮把 GEO 与 MT 两批列一起补齐。

### 8. 错误信息可诊断性

`MT_UPSTREAM_ERROR` 的 message 现在**带上上游原文**（截断 300 字符）：

```
机器翻译服务调用失败：API 认证失败 (401 Unauthorized): This token status is unavailable (request id: ...)
```

「凭证失效」和「我们写错了」在运维层面是完全不同的两件事，只回一个
`RuntimeError` 会让人先去翻代码。

## 变更记录 · 第七轮（2026-12-22，v1.3 复审修复）

独立复审（只读）在第六轮代码里找出 6 个真实缺陷，逐个修掉并补了用例。

### 1. A33 生成期间被改写 → 静默覆盖他人成果（严重）

一次机翻要几十秒。原实现只在**生成前**判闸门，生成完直接 upsert：
期间别人保存的人工修改、点的校订、甚至发布的线上译文，都会被机器稿覆盖，
`mt_reviewed_at` 被清空、`is_published` 仍为 True → **未校订的机翻稿直接上线**。

修法两层：

- 生成前记下 `row.updated_at`，生成后用**只取列**的查询复检
  （`select(id, updated_at, is_published)`——ORM 身份映射会直接返回旧对象，读不到别人的提交）：
  行被创建 / 删除 / `updated_at` 变化 / 已发布 → 409 `MT_STALE_SOURCE` 或 `TRANSLATION_PUBLISHED`。
- `upsert_translation` 的 `mt_meta` 分支再兜一层：写入已发布译文直接 409（纵深防御）。

用例：`test_machine_translate_rejects_stale_edit`（并发人工修改不被覆盖）、
`test_machine_translate_rejects_publish_during_generation`。

### 2. 引用 URL 可被模型改写（数据可信度）

`_lost_urls` 只校验正文链接，`geo_citations` 的 URL 只要形如 `http(s)://` 就放行。
模型「顺手修正」来源链接（去 utm、换域名、翻译路径）会让读者点到不存在的来源——
比丢链接更隐蔽。

修法：`_clean_citations(value, allowed_urls)` 与源文引用 URL 集合比对，不匹配**整条丢弃**并记 warning。

### 3. 死常量 `MT_DEADLINE_SECONDS` → 真兜底

原常量定义了却没使用，注释却声称「整体兜底」。现在用
`asyncio.wait_for(chat(...), timeout=MT_DEADLINE_SECONDS)` 真正兜住
「连上了但一直不吐字」；超时 → 502 `MT_UPSTREAM_ERROR`（文案写明超时秒数）。

### 4. 重试原因不再误报

第一轮丢链接、第二轮返回非法 JSON 时，原实现沿用上一轮的 `lost` → 报成
`MT_LINK_LOST`，运维会去查链接而不是查模型输出。现在每轮重置 `lost` 与
`invalid_output` 标记，按最后一轮的真实原因报错。

### 5. 审计补足可追责字段

`translation_machine_translate` 的 details 增加 `overwrite` 与 `previous_mt_status`：
能回答「这次机翻是不是覆盖了某人的校订结论」，而不只是「谁点了机翻」。

### 6. 已知缺口（记录在案，本轮不修）

**删除重建可绕过「待审」闸门**：A30 允许删除待审机翻稿，随后 A29 用同样的正文
重建该语言版本 → 新行 `mt_*` 全空 → `mt_status=None` → 可直接发布。
现实约束是 RBAC：EDITOR 能删不能发，REVIEWER 能发不能删，同时具备两者只有 ADMIN
（ADMIN 本来就能审批一切）。因此这是**管理员权限内的操作**，不是越权；
但「编辑删掉机翻稿、人工粘贴后由审核人发布」这条洗稿路径无法从技术上区分。
若要堵死，需要给译文加修订快照并禁止无痕迹重建——超出本轮范围。

## 变更记录 · 第八轮（2026-12-22，v1.3.2 凭证失效可诊断）

### 事故：LLM 凭证被服务商停用，报错却指向错的控制台

现象：点「自动翻译」返回 502，文案写「API 认证失败 (401 Unauthorized): This token status is
unavailable」，接着提示「Key 应在 **https://platform.deepseek.com/** 获取」。

排查结论（逐层验证，不是猜）：

| 环节 | 结论 |
|:--|:--|
| 数据库存的 Key | 解密成功，`sk-JNt5…`（51 位，纯 ASCII），与 `.env` 里的 `OPENAI_API_KEY` **完全一致** |
| 存储/解密链路 | 无截断、无掩码写回、无 `*` 污染——「前端配置面板没保存完整」的假设不成立 |
| 上游 `/models` 与 `/chat/completions` | 两者都 401 `AgnesAI_error: This token status is unavailable` |
| 另一份配置 `llm_user_key_1` | 同一枚 Key，同样 401 |
| 结论 | **服务商侧把该 token 停用了**；本机没有任何可用替代 Key（无 DeepSeek/Ollama 等），因此代码无法自行恢复机翻 |

真正属于我们的缺陷是**诊断信息**：401 的排查提示把「去 DeepSeek 控制台换 Key」写死在代码里，
而运行时配的是 Agnes AI 网关，等于把人指向错的地方。

### 修法

1. `llm_service._auth_hint_text(base_url)`：按**实际配置的 base_url** 推导服务商控制台
   （deepseek / agnes / zhipu / dashscope / openai），认不出就退回主机名。
2. `news_mt_service._upstream_failure(detail)`：把上游异常分成两类——
   - 401/403（`invalid api key`、`token status is unavailable` 等特征）→
     **503 `MT_CREDENTIAL_INVALID`**，文案写明「`<主机>` 拒绝了当前凭证，重试无效，请更新 LLM Key」；
   - 其它 → 502 `MT_UPSTREAM_ERROR`（保留上游原文）。
   两者对使用者的含义不同：前者再点一万次也没用，后者值得重试。
3. `_upstream_host()` 全程 `getattr` 防御：这段代码只在**报错路径**上跑，
   它自己抛异常会把 503 变成 500，把最关键的运维信息弄丢（本轮就踩到一次，
   用打桩 LLM 复现出 500，已由 `test_credential_failure_is_reported_as_unavailable` 钉住）。

### 运维动作（非代码）

要让机翻恢复，必须换一枚可用 Key：在 LLM 配置面板（或 `backend/.env` 的
`OPENAI_API_KEY` + `OPENAI_BASE_URL`）填入有效 Key 后，点一次「自动翻译」验证；
面板会把凭证类失败常驻标红并禁用入口，换 Key 后刷新页面即可解除。

## 变更记录 · 第九轮（2026-12-23，v1.3.3 机翻恢复：换 Key + 出站代理）

### 两个独立原因叠加，只修一个都不会好

| # | 原因 | 证据 |
|:--|:--|:--|
| 1 | 原 Key 被服务商停用 | 旧 Key `sk-JNt5…` 对 `/models` 与 `/chat/completions` 均 401 `This token status is unavailable`；新 Key `sk-rtSO…` 同一地址 200 |
| 2 | 本机**只能经本地代理**访问服务商 | 直连 `curl` 返回 000（21s 超时）；`curl --proxy http://127.0.0.1:7897` 立即 200；WinINET 里配着 `ProxyEnable=1 / 127.0.0.1:7897`，而 httpx 只认环境变量 |

第 2 点是「换了 Key 仍然失败」的隐藏原因：即便凭证正确，后端进程没有代理环境变量时依旧 `ConnectError`。
所以只换 Key 不够。

### 代码改动

1. `Settings.llm_http_proxy`（`LLM_HTTP_PROXY`，默认空=直连）：显式配置，而不是全局打开
   `trust_env`——避免企业代理把内网调用一起改道。
2. `llm_service._resolve_llm_proxy()`：`settings.llm_http_proxy` 优先，其次
   `LLM_HTTP_PROXY / HTTPS_PROXY / ALL_PROXY` 环境变量；`_build_client()` 有值时把
   `proxy=` 传给 `httpx.AsyncClient`，并在启动日志打印「[LLM] 出站代理已启用: …」。
3. `backend/.env` 增加 `LLM_HTTP_PROXY=http://127.0.0.1:7897`（本机环境专用，部署机留空即可直连）。

### 凭证轮换（运维动作）

- **推荐**：LLM 配置面板填入新 Key → `update_config` 即时生效，无需重启。
- 或直接落库：`save_config_to_db(config)` + `save_user_config_to_db(config, user_id)`
  （Key 以 AES-256-GCM 加密存 `system_config`，`llm_runtime_config` 全局、`llm_user_key_<id>` 用户级）。
  注意 `llm_user_key_1` 是管理员个人 Key，AI 对话优先用它；只换全局会导致「对话仍 401、机翻正常」。

### 真机验证（2026-12-23 10:14–10:50）

| 项 | 结果 |
|:--|:--|
| `POST /admin/news/5/translations/de/machine-translate` | **200**，`mt_status=pending_review`，`mt_model=agnes-3-0-flash`，德语标题/摘要/正文均非空 |
| 校订（审核人） | **200**，`mt_reviewed_at`/`mt_reviewed_by` 落库 |
| 未校订直接发布 | 409（文章本身未发布，先被 `STATE_CONFLICT` 挡下） |
| AI 对话 `POST /ai/chat` | **200**，`model=agnes-3.0-flash`，`key_source=user`，返回真实模型回答（不再是 `rule-engine-fallback`） |
| `pytest tests/test_news_mt_api.py tests/test_news_admin_api.py` | **34 passed** |
| `playwright news-mt`（真实 LLM） | 2 条机翻用例 **passed**，无跳过；整组 3 passed / 1 次因 Vite 首屏超时的偶发失败已单独复跑通过 |

### 顺带记录的两个坑

- `POST /admin/news/{id}/translations/{locale}/review` 的响应体是**平铺的译文对象**，不是
  `{translation: {...}}`；用嵌套写法读 `mt_status` 会得到 `None`（排查时踩过一次）。
- 译文发布还受「文章本身未发布」约束（`STATE_CONFLICT`），它先于 `TRANSLATION_NEEDS_REVIEW` 触发，
  是预期行为，不是闸门失效。

## 变更记录 · 第十轮（2026-12-23，v1.3.4 slug 长度上限）

### 现象

译文面板每次自动保存都 400：「slug 只允许小写字母/数字/连字符，且不超过 80 字符」。
日志里同一秒内连续多条 `PUT /admin/news/2651/translations/en Status: 400`。

### 原因

文章 2651 的 slug 本身就**正好 80 字符**（长拼音标题）。面板默认译文 slug 是
`` `${文章slug}-${locale}` ``，直接拼就是 83 字符 → 每次 PUT 都被 `INVALID_SLUG` 拒绝，
而这个译文**根本建不出来**。更糟的是自动保存失败后 `dirty` 仍为 true，1.2s 后重试，
形成 400 刷屏循环。

### 改动

1. `newsTranslation.ts`：新增 `defaultTranslationSlug(base, locale)` 与
   `TRANSLATION_SLUG_MAX_LENGTH = 80`，先按 `80 - len('-en')` 截断再拼后缀，
   并去掉截断处的悬空连字符；`emptyTranslationForm` 改用它。
2. `NewsTranslationPanel.tsx`：草稿新增 `retryBlocked`，遇到 `INVALID_SLUG` 后
   停止自动重试（等用户改完再保存），避免 400 刷屏；编辑动作会清掉它。
3. 后端校验保持不变——80 字符是硬限制，客户端负责生成合法值。

### 验证

| 项 | 结果 |
|:--|:--|
| 面板默认 slug（文章 2651 / en） | `xia-men-zhan-tuan-…-a-bo-la-en`，**恰好 80 字符** |
| `PUT` 80 字符 slug | **200** |
| `PUT` 82 字符 slug | **400 INVALID_SLUG**（限制仍然生效，只是不再由默认值触发） |
| `npx tsc --noEmit` | 0 |
| vitest `newsTranslation.test.ts` | 33 passed（新增 4 条覆盖截断/悬空连字符/空值） |
| vitest news 全套 | 15 files passed（`catalogI18nParity` 的失败来自另一会话正在改的 `peptideFamilyLinks.ts`，与新闻无关） |
| `npm run build` | 通过 |

> 顺带：已发布文章的译文删除需要 `news:publish` 权限（编辑账号删除会 403），这是既有 RBAC 设计，不是缺陷。

### 第十轮补记（同日 12:05）：真正让「自动翻译」报 400 的是后端截断

前端默认值只是**另一条**路径上的漏洞。用户实际点的是「自动翻译」，走的是后端
`_unique_translation_slug`：

```
stem = article.slug            # 80 字符，合法
stem = stem[:70]               # …-zhong-   ← 截断点落在连字符上
is_valid_slug(stem) → False    # 正则 ^[a-z0-9]+(?:-[a-z0-9]+)*$ 不允许尾连字符
→ upsert_translation 抛 INVALID_SLUG 400
```

所以机翻在「文章 slug 较长」时**必然失败**，且失败点在校验，重试多少次都一样。

修复：新增 `_truncate_slug(stem, limit)`——先合并重复连字符、再截断、再 `strip('-')`，
不合法才回退 `slugify_title`。回归测试
`test_long_article_slug_yields_valid_translation_slug`（80 字符文章 slug + 第 70 位是连字符）。

真机验证（文章 2651 / en，旧行为 400）：**200**，译文 slug 69 字符且合法，
`mt_status=pending_review`。

> 顺带：11:57 那次 500 是数据库连接超时（同时段其它会话在压开发库，
> `/dashboard/*`、`/activity/*` 一起 500），与本次改动无关，稍后重试即 200。
