# 莱茵新闻（Rhein News）产品与内容架构方案

- 文档版本：v0.1（评审稿）
- 状态：待产品、内容、法务、前端、后端联合评审
- 日期：2026-12-18
- 负责人：产品与内容架构
- 范围：栏目定位、信息架构、内容模型、编辑发布工作流、官网露出、多语言、MVP 范围、验收与运营规范、风险与决策点
- 约束：本方案只做设计，不包含业务代码；代码库只读核实，唯一写入文件为本文件

> **标注约定**：文中 `【待确认 D-xx】` 表示需要业务方拍板的决策点，集中汇总在 §11。带 `建议` 的条目是本文推荐值，不是既成事实。

---

## 0. 一页结论（TL;DR）

1. **定位**：莱茵新闻是莱茵分子面向研发客户、行业伙伴、媒体与内部员工的**官方信息源**，记录公司进展、产品与技术发布、行业与法规解读、科研合作与活动公告。它不是健康科普，不是客户案例库，也不是技术白皮书。
2. **边界**：新闻只回答“发生了什么、我们发布了什么、这意味着什么”；案例回答“谁用平台做成了什么”；研发创新回答“我们怎么做”；数据资源回答“有哪些数据、口径是什么”。同一事实只允许一个 canonical 页面，其他栏目只做摘要 + 链接。
3. **模型**：采用“**文章组 + 语言版本**”两表结构（`news_articles` + `news_article_translations`），中文为必选源语言，英/德为可选版本；正文以 **Markdown 为源、后端消毒后输出 HTML**；分类单选、标签多选、专题手动策展。
4. **流程**：新增 `EDITOR` 角色；编辑写稿 → 审核通过 → 发布/定时发布 → 下线/归档；草稿 2 秒自动保存、发布时留修订快照、预览链接 `noindex`、定时发布由后端 60 秒循环幂等执行。
5. **官网露出**：顶栏新增「莱茵新闻」第 6 项，同时把「宣传页」从顶栏移到页脚以控制宽度；首页新增一个**低高度、无大图、最多 3 条**的“最新动态”条，放在首屏之后，首屏保持现状不动。
6. **多语言**：中文优先；英/德只发布经人工审核的版本；没有译文的文章不生成 `/en`、`/de` 详情 URL，直接访问 302 回中文；`hreflang` 只声明真实存在的语言版本，`x-default` 指向中文。
7. **MVP**：公开列表/详情/分类/标签/基础搜索、RSS、动态 sitemap、完整 SEO 头、后台 CRUD 与审核发布、草稿自动保存、修订、预览、定时发布、下线、图片上传、首页入口与模块、埋点。**不做**评论、点赞、读者账号、邮件群发、自动翻译直发、富文本 WYSIWYG、新闻详情 SSR/预渲染（见 §8、§11）。
8. **最大风险**：现有站点是 CSR，AI 爬虫不执行 JS（ADR-047 已确认）。新闻详情若要被生成式引擎稳定抓取，必须额外做“发布期静态快照”，这会增加发布链路复杂度——这是本方案最需要拍板的技术产品决策（D-02）。

---

## 1. 现状与约束（代码核实）

以下事实来自只读检查，作为方案边界；未修改任何代码。

| # | 事实 | 代码位置 | 对方案的影响 |
|---|---|---|---|
| 1 | 站点根 `/` 对游客和登录用户都渲染企业官网 `HomePage` | `frontend/src/App.tsx:303-318`、`:503-518` | 新闻首页入口必须放在公开官网体系，不依赖登录态 |
| 2 | 官网首页当前结构是 Hero + 数据底座 + 能力支柱 + 研发链路 + 算法引擎 + 界面 + 合作 CTA；`StoriesSection` 已不在首页挂载 | `frontend/src/pages/home/HomePage.tsx:288-340` | 首页新增新闻模块必须控制高度，不能破坏现有“据/术/合”节奏 |
| 3 | 官网导航是 `HomeChrome.tsx` 内硬编码 `navLinks`，共 5 项：关于平台 `/about-platform`、平台能力 `/platform`、研发创新 `/innovation`、数据资源 `/data`、精选 `/stories` | `frontend/src/pages/home/HomeChrome.tsx:154-160` | 加新闻必须同步改导航、移动端菜单、页脚和 `localePath` 白名单 |
| 4 | 导航文案在 `pages.home.nav.links.*`，三语各自维护 | `frontend/src/i18n/zh-CN/pages/home.ts:10-25` | 新增 `news` key 必须三语齐全，且过 `i18n-key-guard` |
| 5 | 现有公开内容页范式：`StoriesPage` = `SectionLayout` + `StoriesSection` + `HomeSEO` | `frontend/src/pages/StoriesPage.tsx:7-18` | 新闻列表/详情可复用 `SectionLayout` 外壳，但 SEO 需独立的动态组件 |
| 6 | 多语言 URL 规则：中文无前缀、en `/en`、de `/de`；`localePath` 用白名单判断哪些路径有语言变体 | `frontend/src/i18n/localePrefixes.ts:26-30`、`frontend/src/i18n/localePath.ts:28-38` | `/news` 必须加入 `LOCALE_CAPABLE`，否则英文站导航会掉回中文 |
| 7 | `HomeSEO` 的 canonical/hreflang 以 `https://rmfood.cn` 为 BASE，三语互指，`x-default` 指中文 | `frontend/src/pages/home/HomeSEO.tsx:25`、`:70-79` | 新闻 SEO 必须沿用同一协议与同一套 hreflang 口径，不能混 https/www |
| 8 | 现有 `/api/v1/articles` 是内存里的 3 条健康知识示例，不写库、不可用于生产新闻 | `backend/app/api/articles.py:17-58`、`backend/app/main.py:958-964` | **不要复用**；新建独立 `news` 模块，避免与“健康文章”语义混淆 |
| 9 | 后端模型基类自动提供 `id`/`created_at`/`updated_at`，表名为蛇形复数 | `backend/app/models/base.py:23-43` | 新闻模型可直接继承 `BaseModel`，但需补软删除、发布字段、索引 |
| 10 | 角色枚举只有 `GUEST/RESEARCHER/FORMULATOR/REVIEWER/ADMIN`，**没有 EDITOR** | `backend/app/models/enums.py:6-11` | 必须新增 `EDITOR`；`REVIEWER` 是现有配方审核角色，不能默认等同新闻审核 |
| 11 | 鉴权依赖提供 `get_db_session`、`get_current_active_user`、`require_role`、`require_permissions` | `backend/app/api/deps.py:50-54`、`:128-226`、`:229-275` | 新闻后台用权限字符串（`news:write`/`news:review`/`news:publish`），不要只判 ADMIN |
| 12 | 路由自动发现：`api/*.py` 与 `api/v1/*.py` 中模块级 `router = APIRouter()` 会被注册；公开只读投影放在 `api/public/` 共享 router 下 | `backend/app/api/router_registry.py:145-243`、`backend/app/api/public/__init__.py:16-20` | 新闻公开 API 放 `api/public/news.py`；后台放 `api/news_admin.py` 或 `api/v1/news_admin.py` |
| 13 | 上传已有魔数校验、大小限制、UUID 文件名；静态目录 `/uploads` 已挂载 | `backend/app/api/attachments.py:77-140`、`backend/app/main.py:1027` | 新闻图片可复用同一套安全工具，但要单独建 `news_media` 做版权/alt/图集 |
| 14 | 已有 asyncio 定时循环（白名单过期每 5 分钟）和 `get_scheduler()`；定时发布可复用同一模式 | `backend/app/main.py:275-282`、`:331-352` | 不引入新队列依赖；用 60 秒循环 + 数据库行锁实现定时发布 |
| 15 | 已有 `Translation` 表按 `entity/entity_id/locale/field_path` 存译文 | `backend/app/models/translation.py:19-53` | 新闻正文是整篇内容，不建议复用该表；用独立 `news_article_translations` 更清晰 |
| 16 | 静态 `sitemap.xml` 只含固定营销页/目录页，没有动态内容机制；`robots.txt` 只声明 `/sitemap.xml` | `frontend/public/sitemap.xml`、`frontend/public/robots.txt:1-3` | 新闻必须有动态 sitemap（或发布期生成），并追加到 robots |
| 17 | 生产 nginx 对 `/platform`、`/innovation`、`/data`、`/stories` 等做构建期静态直出；`/en`、`/de` 也是静态页 | `deploy/nginx/nginx.conf:54-99` | 新闻若要走静态快照，需要新增 location 和发布期生成步骤；否则落 SPA 回退 |
| 18 | 首页 `home-snapshot.mjs` 在构建期注入静态 HTML；`/stories` 等子页有预渲染 | `frontend/package.json:8`、`docs/adr/ADR-047-首页GEO预渲染架构决策.md` | 新闻首页模块若进静态快照会很快过期；建议只快照导航/页脚，不把最新标题写死 |

**结论**：新闻是一个**新的公开内容域 + 新的后台内容工作流**，不是给 `/stories` 加字段，也不是把 `/api/v1/articles` 改成数据库版。建议独立模块、独立权限、独立 SEO 组件、独立 sitemap/RSS。

---

## 2. 栏目定位与目标用户

### 2.1 一句话定位

> **莱茵新闻是莱茵分子对外的官方信息源：用可核验的事实、明确的日期和可追溯的来源，记录公司在药食同源功能性食品研发领域的产品进展、技术判断、合规观察与合作动态。**

### 2.2 目标用户与核心任务

| 优先级 | 用户 | 他们来新闻栏看什么 | 核心任务（JTBD） | 期望动作 |
|---|---|---|---|---|
| P0 | 已准入客户 / 研发负责人 | 平台版本更新、方法/数据口径变化、合规提醒、维护公告 | “我用的平台最近有什么变化，会不会影响我的配方/报告？” | 回工作台验证、联系客户成功 |
| P0 | 潜在客户 / 品牌研发负责人 | 公司是否可靠、在做什么、是否懂法规与研发 | “这家公司值不值得约一次沟通？” | 申请准入、提交合作咨询 |
| P1 | 行业伙伴 / 科研机构 | 合作、联合研究、会议、技术进展 | “有没有合作切入点？” | 邮件/合作表单 |
| P1 | 媒体 / 投资 / 招聘候选人 | 公司里程碑、融资/资质/团队 | “这条信息能否引用/值得关注？” | 媒体联络、投递 |
| P1 | 内部员工 | 统一对外口径、可转发素材 | “官方怎么说？” | 转发、引用 |

**非目标用户**：C 端消费者、寻求疾病治疗建议的患者、只想看养生科普的泛流量。新闻栏目不承担健康科普与导流任务；如要做科普，应另立“知识/科普”栏目并走医学审核。

### 2.3 与其他栏目的边界（避免重复）

| 维度 | 莱茵新闻 `/news` | 精选案例 `/stories` | 研发创新 `/innovation` | 数据资源 `/data` | 关于平台 `/about-platform` |
|---|---|---|---|---|---|
| 核心问题 | 发生了什么 / 我们发布了什么 | 谁用平台做成了什么 | 我们如何研发 / 技术原理 | 有哪些数据、口径、版本 | 我们是谁、资质与团队 |
| 内容单位 | 单条事实、公告、解读、活动 | 客户案例（含配方/结果） | 方法论、技术长文 | 数据资产清单、口径说明 | 品牌/公司介绍 |
| 时间性 | 强（有发布日期，会更新） | 弱（长期有效） | 弱（长期有效） | 中（随数据版本更新） | 弱 |
| 主要 CTA | 阅读原文 / 联系 / 申请准入 | 查看案例 / 咨询 | 了解能力 / 申请准入 | 查数据 / 看口径 | 联系 / 进入平台 |
| 不该放什么 | 客户成功故事全文、方法论长文、数据表全文 | 公司公告、法规原文转载 | 单次活动通知、人事任免 | 公司新闻、活动 | 日常动态 |
| canonical 归属 | 新闻自身 | 案例自身 | 创新页自身 | 数据页自身 | 关于页自身 |

**去重规则（编辑必须执行）**：

1. **一事一稿**：同一事实只写一条新闻。若事实是客户案例，新闻只写“我们发布了某案例/某合作”，详情链接到 `/stories/...`，不复制案例正文。
2. **发布公告 vs 数据变更**：数据版本/口径变更，新闻发“变更说明”，`/data` 保留完整 changelog；新闻正文只写影响与日期，不复制全量数据表。
3. **技术解读 vs 研发创新**：技术原理、算法细节归 `/innovation`；新闻只做“我们发布了某能力/某版本”的摘要，并链接到创新页或文档。
4. **法规解读 vs 法规库**：法规原文/条款库归 `/regulations`（登录后）或数据资源；新闻做“对客户意味着什么”的解读，必须标注“非法律意见”，并链接原文。
5. **禁止全文转载**：未获授权的第三方文章不得全文转载；只做摘要 + 来源链接 + 评论，且 `source_type=reprint` 必须记录授权备注。
6. **交叉链接**：每篇新闻至少 1 个站内相关链接（案例/创新/数据/文档/申请），但不得为了内链而内链。

### 2.4 内容分类（固定 5 类，单选）

| 分类 slug | 中文名 | 英文名 | 德文名（建议） | 内容示例 | 主要作者 | 建议节奏 |
|---|---|---|---|---|---|---|
| `company` | 公司动态 | Company | Unternehmen | 资质、团队、融资、办公地址、重要合作 | 品牌/管理层 | 月度 |
| `product` | 产品与技术 | Product & Tech | Produkt & Technik | 版本发布、功能上线、算法/数据更新、维护公告 | 产品/研发 | 双周 |
| `regulation` | 行业与法规 | Industry & Regulation | Branche & Regulierung | 食品法规、标签、新原料、合规解读 | 法规/内容 | 月度 |
| `research` | 科研与合作 | Research & Collaboration | Forschung & Kooperation | 联合研究、论文、会议、专家合作 | 研发/BD | 季度 |
| `events` | 活动与公告 | Events & Notices | Veranstaltungen & Hinweise |  webinar、展会、系统维护、假期公告 | 市场/运营 | 按需 |

> 【待确认 D-01】分类是否就这 5 类？是否要把“平台公告/维护通知”独立成第 6 类？建议 MVP 先用 5 类，维护公告归 `events`，避免分类过细导致空页。

### 2.5 标签规范

- 标签是**受控词表**，不是自由词；编辑只能从已有标签中选择，新增标签需管理员审批。
- 每篇最多 5 个标签；至少 1 个。
- 标签用于相关阅读和聚合页，不用于主导航。
- 建议首批 15–20 个：`药食同源`、`活性肽`、`配方设计`、`合规`、`标签`、`新原料`、`白名单`、`版本发布`、`数据更新`、`算法`、`知识图谱`、`合作`、`会议`、`招聘`、`ESG`。
- 标签页仅在**已发布文章数 ≥ 3** 时允许索引；否则 `noindex,follow`，避免薄页。

---

## 3. 信息架构（IA）

### 3.1 URL 体系

| 页面 | 中文（默认） | 英文 | 德文 | 索引策略 | 说明 |
|---|---|---|---|---|---|
| 新闻列表 | `/news` | `/en/news` | `/de/news` | `index,follow` | 栏目首页，含置顶/最新 |
| 新闻详情 | `/news/:slug` | `/en/news/:slug` | `/de/news/:slug` | 已发布 `index,follow`；预览/下线 `noindex` | slug 为本地化英文/拼音，不含日期 |
| 分类列表 | `/news/category/:slug` | `/en/news/category/:slug` | `/de/news/category/:slug` | `index,follow` | 5 个固定分类 |
| 标签列表 | `/news/tag/:slug` | `/en/news/tag/:slug` | `/de/news/tag/:slug` | ≥3 篇 `index,follow`；否则 `noindex,follow` | 受控标签 |
| 专题 | `/news/topic/:slug` | `/en/news/topic/:slug` | `/de/news/topic/:slug` | `index,follow`（P1） | 手动策展集合 |
| 搜索 | `/news/search?q=` | `/en/news/search?q=` | `/de/news/search?q=` | `noindex,follow` | 站内搜索，不参与排名 |
| 分页 | `/news?page=2` | `/en/news?page=2` | `/de/news?page=2` | 第 2 页起 `noindex,follow` | 避免索引膨胀；列表仍可爬 |
| RSS | `/news/rss.xml` | `/en/news/rss.xml` | `/de/news/rss.xml` | 不适用 | RSS 2.0，服务端生成 |
| 新闻 sitemap | `/sitemap-news.xml` | 同左 | 同左 | 不适用 | 动态生成，含三语 hreflang |
| 预览 | `/news/preview/:token` | 同左 | 同左 | `noindex,nofollow` | 签名 token，24h 过期 |
| 后台 | `/admin/news` | 同左 | 同左 | 不适用 | 登录 + 新闻角色守卫 |

**URL 规则**：

- 详情 slug 使用**小写英文/拼音 + 连字符**，例如 `rhein-peptide-platform-v2-1`；不使用中文、空格、下划线、日期。中文标题改动不导致 URL 变化；如需改 slug，旧 slug 301 到新 slug（保留 `news_slug_redirects` 或 `news_article_slugs` 历史表，P1）。
- 分类/标签/专题 slug 与 `news_categories`/`news_tags`/`news_topics` 的 `slug` 一致。
- 语言前缀严格复用 `localePrefixes.ts`：中文无前缀，en `/en`，de `/de`；不得出现 `/zh`。
- 所有 URL 使用 `https://rmfood.cn`（现有协议纪律），不混 https/www。

> 【待确认 D-11】详情 URL 是否要带日期（如 `/news/2026/12/18/...`）？建议**不带**：新闻会更新，带日期会造成“旧文新改”的 URL 语义冲突，且不利于长期引用。日期放在 `datePublished` 与页面元信息中。

### 3.2 列表页

**页面结构（从上到下）**：

1. 页头：eyebrow `NEWSROOM / 新闻中心`，H1「莱茵新闻」，一句导语（栏目定位），右侧 RSS 入口。
2. 置顶区：最多 1 条大卡（有封面）+ 2 条小卡；仅当 `is_pinned=true` 且已发布。没有置顶时不显示该区，不占位。
3. 分类筛选：全部 / 公司动态 / 产品与技术 / 行业与法规 / 科研与合作 / 活动与公告；当前分类高亮；移动端横向滚动。
4. 文章列表：每页 10 条；列表项含分类、日期、标题、摘要（最多 2 行）、可选封面缩略图；点击整行可进入详情。
5. 分页：上一页/下一页 + 页码；不做无限滚动（SEO 与可访问性更稳）。
6. 空状态：无文章时显示“暂无新闻”，不显示假卡片；后台可预览空状态。
7. 侧栏（≥1280 才显示）：RSS/订阅说明、热门标签、相关栏目链接（案例/创新/数据）；移动端全部下沉到列表底部。

**排序**：

```
ORDER BY is_pinned DESC, pin_weight DESC, published_at DESC, id DESC
```

置顶只在列表/分类内生效；首页模块取最新 3 条（可包含置顶，但按时间排序，避免首页长期不变）。

**过滤**：

- `category`：分类 slug；非法 slug 返回 404。
- `tag`：标签 slug；非法返回 404。
- `q`：标题/摘要/正文纯文本模糊搜索（MVP 用 `ILIKE`，见 §3.6）。
- `year`：可选，按发布年份筛选（P1）。
- 所有筛选参数参与 canonical 策略：分类页 canonical 自指；标签/搜索 canonical 到对应列表并 `noindex`。

### 3.3 详情页

**结构**：

1. 面包屑：首页 / 莱茵新闻 / 分类 / 标题。
2. 文章头：分类、标题（H1）、副标题、作者/编辑、发布日期、更新时间、阅读时长、分享按钮。
3. 封面图（16:9，带 alt；无封面时用品牌几何占位，不编造图片）。
4. 正文：Markdown 渲染后的 HTML；H2/H3 层级；图片/图集；引用/来源；表格可横向滚动。
5. 文末：标签、资料来源/授权说明、免责声明、作者简介/编辑部说明。
6. 相关阅读：3 条，同分类/标签优先，按发布时间倒序；不足 3 条时用最新文章补齐；不推荐自己。
7. 转化区：与新闻主题相关的单一 CTA（申请准入 / 联系合作 / 查看相关案例），不要堆叠 3 个以上按钮。
8. 返回列表。

**状态**：

- `published`：正常渲染；`dateModified` 与页面“更新于”一致。
- `draft`/`pending_review`/`approved`/`scheduled`：公开 404；仅预览 token 可看。
- `offline`：410 Gone（曾发布后被下线），页面说明“该内容已下线”，并给返回列表链接；从 sitemap/RSS 移除。
- `archived`：默认保留可访问，顶部显示“已归档”提示；是否 `noindex` 由内容类型决定（法规类保留索引，过期公告可 `noindex`）。
- 译文缺失：不生成该语言详情 URL；直接访问 302 到中文详情（见 §7）。

### 3.4 分类与标签

- 分类：固定 5 类，单选；分类页有独立 H1、导语、`ItemList` JSON-LD；分类页可索引。
- 标签：受控词表，多选（≤5）；标签页是聚合页，不写独立文案；少于 3 篇不索引。
- 分类/标签名称存后端（三语字段），前端不硬编码中文；页面 chrome 用 i18n，内容用 API 返回的本地化字段。

### 3.5 专题（P1）

- 定义：围绕一个主题的手动策展集合，例如“药食同源合规观察 2026”“活性肽前沿”“平台版本发布”。
- 结构：专题头图/导语 + 按编辑排序的文章列表 + 订阅该专题（P1）。
- MVP：只建表与后台“加入专题”能力；**不做**前台专题页（避免半成品）。P1 再做专题页、专题 RSS。
- 专题不是分类：一篇文章只能有 1 个分类，但可属于多个专题。

### 3.6 搜索

- MVP：`GET /api/v1/public/news?q=`，对 `title`、`summary`、`plain_text` 做 `ILIKE '%q%'`；按发布时间倒序；每页 10 条；空结果给建议（清空筛选/看全部）。
- 中文搜索：`ILIKE` 对中文子串有效，但不做分词/相关度；MVP 可接受。数据量 > 500 篇后再评估 PostgreSQL `pg_trgm`/`zhparser` 或 Meilisearch。
- 安全：参数化查询；长度限制 100 字符；对 `%`/`_` 转义；限流 30 次/分钟/IP。
- SEO：搜索页 `noindex,follow`；不生成 sitemap；不参与 hreflang。
- 埋点：`news_search`（query、result_count、locale）。

> 【待确认 D-03】MVP 搜索是否要覆盖正文？建议覆盖标题+摘要+正文纯文本；如果性能不达标，降级为标题+摘要+标签，正文不搜。

### 3.7 订阅与 RSS

**MVP 做 RSS，不做邮件群发**：

- RSS 2.0：`/news/rss.xml`（zh）、`/en/news/rss.xml`、`/de/news/rss.xml`；每语言 20 条；`title`、`link`、`guid`（永久链接）、`pubDate`、`description`（摘要，不全文）、`category`、`author`、`language`。
- `lastBuildDate` 取该语言最新发布时间；`atom:link rel="self"` 指向自身；`Cache-Control: public, max-age=300`。
- 页面提供“复制 RSS 链接”和说明；不弹订阅弹窗。
- 邮件订阅（P1）：独立表单，**双 opt-in**；`news_subscribers` 表；确认邮件、退订链接；未确认不发送；遵守《个人信息保护法》与 GDPR（如在欧盟投放）。MVP 只放“RSS 订阅”与“合作联系”，不收集邮箱做群发。

> 【待确认 D-04】邮件订阅是否进 MVP？建议**不进**。RSS 已满足“订阅”能力；邮件群发涉及 ESP、退信、合规与运营人力，放到 P1。

### 3.8 分享

- 优先使用 **Web Share API**（移动端原生分享）；桌面端提供“复制链接”“邮件分享”。
- 微信分享：P1 生成当前页二维码（可用前端 `qrcode` 库或后端生成），不引入第三方分享 SDK（隐私/性能/追踪风险）。
- 分享 URL 使用 canonical；带 `?utm_source=share&utm_medium=...` 时 canonical 仍指向无参数 URL，避免重复内容。
- 分享按钮必须有 `aria-label`，图标 + 文字（不要只有图标）；点击后 toast“链接已复制”。
- 埋点：`news_share`（channel: native/copy/email/qr）。

### 3.9 相关阅读

- MVP：同分类优先、同标签次之，按 `published_at DESC` 取 3 条；排除当前文章与未发布/下线。
- 不足 3 条：用最新已发布文章补齐；仍不足则显示 1–2 条，不凑数。
- P1：后台可手动指定 3 条相关文章（`related_article_ids` JSONB 或关系表）；支持“编辑推荐”。
- 相关阅读不跨语言：英文详情只推荐英文已发布文章；不足时推荐中文？**不**，避免语言跳变；显示“暂无英文相关阅读”。

### 3.10 面包屑与导航

- 面包屑：`首页 > 莱茵新闻 > 分类 > 标题`；分类页：`首页 > 莱茵新闻 > 分类`。
- 新闻栏目内导航：列表 / 分类 / 标签 / 专题（P1）/ RSS；不与主导航重复。
- 顶栏「莱茵新闻」在当前路径为 `/news` 或其子路径时高亮；`HomeChrome` 的 `isActive` 目前是精确匹配，需要为 `/news` 增加前缀匹配（见 §6）。
- 详情页返回列表时保留来源筛选？MVP 用浏览器返回；不做复杂状态恢复。

### 3.11 页面状态与错误

| 状态 | 表现 | HTTP/SEO |
|---|---|---|
| 加载中 | 骨架屏（列表 5 行/详情标题+段落），不阻塞导航 | — |
| 空列表 | 说明 + 清除筛选 + 返回全部 | 200，`noindex`? 空分类可 200 |
| 详情不存在 | 404 页面 + 返回新闻列表 | 404 |
| 已下线 | 410 页面 + 说明 + 返回列表 | 410，`noindex` |
| 译文缺失 | 302 到中文详情 | 302，不索引 |
| 网络错误 | 错误提示 + 重试；不白屏 | — |
| 预览过期 | 403 + “预览链接已过期” | 403，`noindex` |

### 3.12 移动端

- 单列；左右 16px；正文 16px/1.75；标题 `clamp`；图片全宽、16:9、`loading=lazy`。
- 分类筛选横向滚动，带渐隐提示；不换行成多行。
- 分享按钮在文章头右侧，44×44 触控区；长按可复制链接。
- 相关阅读 1 列；转化 CTA 在文末，不悬浮遮挡。
- 表格横向滚动容器；代码块可横向滚动；不产生页面级横向滚动。
- 底部不固定“下载 App/关注公众号”横幅，避免遮挡内容。

---

## 4. 内容模型（字段级建议）

### 4.1 设计原则

1. **文章组 + 语言版本**：`news_articles` 表示“一个新闻事件/一篇稿件的逻辑实体”；`news_article_translations` 存每种语言的内容、slug、SEO。这样一篇中文稿可以有英/德版本，共享分类、封面、作者、发布时间。
2. **中文必选，英/德可选**：中文版本是源语言与 `x-default`；没有译文的语言不生成 URL。
3. **正文 Markdown 为源，HTML 为派生物**：编辑写 Markdown；后端消毒后生成 `body_html`；公开 API 返回 HTML；后台返回 Markdown。
4. **状态与内容分离**：文章组有编辑状态；语言版本有翻译状态；发布 = 文章组 `published` 且至少中文版本 `published`。
5. **一切可追溯**：作者、编辑、审核人、来源、授权、修订、发布时间、更新时间、下线原因都要留痕。
6. **软删除**：`deleted_at` 保留；公开查询一律排除；管理员可恢复。

### 4.2 实体关系

```
users 1 ──< news_articles >── 1 news_categories
news_articles 1 ──< news_article_translations
news_articles 1 ──< news_article_media
news_articles 1 ──< news_revisions
news_articles 1 ──< news_article_drafts   （每语言一行）
news_articles >──< news_tags               （news_article_tags）
news_topics   >──< news_articles           （news_topic_articles，P1）
news_subscribers                            （P1，独立）
```

### 4.3 表清单与优先级

| 表 | 用途 | MVP | P1 | 说明 |
|---|---|---|---|---|
| `news_articles` | 文章组/编辑主记录 | ✅ | | 状态、置顶、作者、来源、时间 |
| `news_article_translations` | 每语言正文与 SEO | ✅ | | 中文必选；en/de 可选 |
| `news_categories` | 5 个固定分类 | ✅ | | 三语名称 |
| `news_tags` | 受控标签 | ✅ | | 三语名称 |
| `news_article_tags` | 文章-标签 | ✅ | | 多对多 |
| `news_media` | 封面/图集/内文图 | ✅ | | alt/版权/尺寸 |
| `news_article_drafts` | 自动保存工作副本 | ✅ | | 每文章+语言一行 |
| `news_revisions` | 发布/手动快照 | ✅ | | 可恢复 |
| `news_topics` | 专题 | 表结构 | 页面 | MVP 可先建表不开放 |
| `news_topic_articles` | 专题-文章 | 表结构 | 页面 | 手动排序 |
| `news_subscribers` | 邮件订阅 | 不做 | ✅ | 双 opt-in |
| `news_article_events` | 工作流时间线 | 可选 | ✅ | 也可先用现有审计日志 |
| `news_preview_tokens` | 外部预览 | 不做 | ✅ | 签名 token |

### 4.4 字段定义

#### 4.4.1 `news_articles`（文章组）

| 字段 | 类型 | 约束/默认 | 说明 |
|---|---|---|---|
| `id` | BIGINT | PK, autoincrement | 内部 ID，不对外暴露 |
| `category_id` | BIGINT | FK `news_categories.id`, NOT NULL, ON DELETE RESTRICT | 主分类，单选 |
| `cover_media_id` | BIGINT | FK `news_media.id`, NULL | 封面；与 `cover_image_url` 二选一 |
| `cover_image_url` | VARCHAR(500) | NULL | 外部封面/兜底；内部图片优先用 media |
| `author_id` | BIGINT | FK `users.id`, NULL | 内部作者；外部作者用 `author_name` |
| `author_name` | VARCHAR(100) | NOT NULL | 展示署名快照，如“莱茵分子编辑部” |
| `author_title` | VARCHAR(100) | NULL | 作者头衔快照 |
| `editor_id` | BIGINT | FK `users.id`, NULL | 最后编辑 |
| `reviewer_id` | BIGINT | FK `users.id`, NULL | 最后审核 |
| `source_name` | VARCHAR(200) | NULL | 来源名称；原创为 NULL |
| `source_url` | VARCHAR(500) | NULL | 来源链接；转载必填 |
| `source_type` | VARCHAR(20) | NOT NULL, default `original` | `original/reprint/commissioned/ai_assisted` |
| `copyright_note` | VARCHAR(500) | NULL | 授权/版权备注，不公开展示全文 |
| `status` | VARCHAR(20) | NOT NULL, default `draft`, index | 见 §4.5 |
| `is_pinned` | BOOLEAN | NOT NULL, default false | 列表置顶 |
| `pin_weight` | INT | NOT NULL, default 0 | 越大越靠前 |
| `sort_weight` | INT | NOT NULL, default 0 | 预留手动排序 |
| `view_count` | INT | NOT NULL, default 0 | 展示用阅读量；是否公开见 D-09 |
| `published_at` | TIMESTAMPTZ | NULL, index | 首次发布时间（UTC） |
| `scheduled_at` | TIMESTAMPTZ | NULL | 定时发布时间（UTC） |
| `offline_at` | TIMESTAMPTZ | NULL | 下线时间 |
| `archived_at` | TIMESTAMPTZ | NULL | 归档时间 |
| `default_locale` | VARCHAR(10) | NOT NULL, default `zh-CN` | 源语言 |
| `version` | INT | NOT NULL, default 1 | 乐观锁；每次保存 +1 |
| `deleted_at` | TIMESTAMPTZ | NULL, index | 软删除 |
| `created_at` | TIMESTAMPTZ | NOT NULL | BaseModel |
| `updated_at` | TIMESTAMPTZ | NOT NULL | BaseModel |

**索引**：

- `(status, published_at DESC)`
- `(category_id, status, published_at DESC)`
- `(is_pinned, pin_weight DESC, published_at DESC)`
- `(published_at DESC)`
- `(deleted_at)`
- 可选：`(status, scheduled_at)` 供定时发布扫描。

> **实施提示（循环外键）**：`news_articles.cover_media_id` 与 `news_media.article_id` 会形成循环外键。Alembic 迁移需先建两张表，再用 `ALTER TABLE ... ADD CONSTRAINT` 补 `cover_media_id` 外键；若想降低首期复杂度，MVP 可先只用 `cover_image_url` + `news_media` 记录版权/alt，P1 再引入 `cover_media_id`。

#### 4.4.2 `news_article_translations`（语言版本）

| 字段 | 类型 | 约束/默认 | 说明 |
|---|---|---|---|
| `id` | BIGINT | PK | |
| `article_id` | BIGINT | FK `news_articles.id`, NOT NULL, ON DELETE CASCADE, index | |
| `locale` | VARCHAR(10) | NOT NULL | `zh-CN` / `en-US` / `de-DE` |
| `slug` | VARCHAR(160) | NOT NULL | 本地化 slug；小写英文/拼音 |
| `title` | VARCHAR(200) | NOT NULL | 页面 H1 / RSS title |
| `subtitle` | VARCHAR(300) | NULL | 副标题 |
| `summary` | VARCHAR(500) | NOT NULL | 列表摘要 / meta description 兜底 |
| `body_md` | TEXT | NOT NULL | Markdown 源 |
| `body_html` | TEXT | NOT NULL | 消毒后的 HTML（后端生成） |
| `plain_text` | TEXT | NOT NULL | 搜索/阅读时长/摘要用纯文本 |
| `reading_time_minutes` | INT | NULL | 由字数计算；中文 300 字/分钟 |
| `word_count` | INT | NULL | 字数/词数 |
| `cover_alt` | VARCHAR(200) | NULL | 封面 alt |
| `seo_title` | VARCHAR(200) | NULL | 为空时用 `title` |
| `seo_description` | VARCHAR(320) | NULL | 为空时用 `summary` |
| `og_title` | VARCHAR(200) | NULL | 为空时用 `seo_title` |
| `og_description` | VARCHAR(320) | NULL | 为空时用 `seo_description` |
| `og_image_url` | VARCHAR(500) | NULL | 为空时用封面；需 1200×630 |
| `robots` | VARCHAR(50) | NOT NULL, default `index,follow` | `noindex` 用于未审校机翻/特殊稿 |
| `canonical_override` | VARCHAR(500) | NULL | 仅转载/联合发布时使用；默认空 |
| `translation_status` | VARCHAR(20) | NOT NULL, default `draft` | 见 §4.5 |
| `translation_source` | VARCHAR(20) | NOT NULL, default `human` | `human/mt/mt_reviewed` |
| `reviewer_id` | BIGINT | FK `users.id`, NULL | 该语言审核人 |
| `reviewed_at` | TIMESTAMPTZ | NULL | 审核时间 |
| `published_at` | TIMESTAMPTZ | NULL | 该语言发布时间 |
| `disclaimer_type` | VARCHAR(20) | NOT NULL, default `general` | 见 §4.5 |
| `disclaimer_text` | TEXT | NULL | 自定义免责声明；为空用模板 |
| `created_at` | TIMESTAMPTZ | NOT NULL | |
| `updated_at` | TIMESTAMPTZ | NOT NULL | |

**约束**：

- `UNIQUE(article_id, locale)`
- `UNIQUE(locale, slug)`
- `CHECK (locale IN ('zh-CN','en-US','de-DE'))`（也可用应用层校验，便于未来扩展）
- 中文行必须存在；`news_articles` 创建时同步创建 `zh-CN` 草稿行。

#### 4.4.3 `news_categories`

| 字段 | 类型 | 约束/默认 | 说明 |
|---|---|---|---|
| `id` | BIGINT | PK | |
| `slug` | VARCHAR(64) | UNIQUE, NOT NULL | `company/product/regulation/research/events` |
| `name_zh` | VARCHAR(64) | NOT NULL | 中文名 |
| `name_en` | VARCHAR(64) | NOT NULL | 英文名 |
| `name_de` | VARCHAR(64) | NOT NULL | 德文名 |
| `description_zh` | VARCHAR(500) | NULL | 分类页导语 |
| `description_en` | VARCHAR(500) | NULL | |
| `description_de` | VARCHAR(500) | NULL | |
| `sort_order` | INT | NOT NULL, default 0 | 展示顺序 |
| `is_active` | BOOLEAN | NOT NULL, default true | 停用不展示 |
| `created_at`/`updated_at` | TIMESTAMPTZ | NOT NULL | |

> 说明：分类只有 5 个，三语用列而不是翻译表，查询简单；若未来语言增加，再迁移到 `news_category_translations`。`【待确认 D-05】` 是否接受这种“固定三语列”的取舍。

#### 4.4.4 `news_tags` 与 `news_article_tags`

`news_tags`：

| 字段 | 类型 | 约束/默认 | 说明 |
|---|---|---|---|
| `id` | BIGINT | PK | |
| `slug` | VARCHAR(64) | UNIQUE, NOT NULL | 受控 slug |
| `name_zh`/`name_en`/`name_de` | VARCHAR(64) | NOT NULL | 三语标签名 |
| `is_active` | BOOLEAN | NOT NULL, default true | 停用不展示 |
| `created_at`/`updated_at` | TIMESTAMPTZ | NOT NULL | |

`news_article_tags`：

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `article_id` | BIGINT | FK `news_articles.id`, PK | |
| `tag_id` | BIGINT | FK `news_tags.id`, PK | |
| `created_at` | TIMESTAMPTZ | NOT NULL | |

索引：`(tag_id, article_id)`、`(article_id)`。

#### 4.4.5 `news_media`

| 字段 | 类型 | 约束/默认 | 说明 |
|---|---|---|---|
| `id` | BIGINT | PK | |
| `article_id` | BIGINT | FK `news_articles.id`, NULL, ON DELETE CASCADE | 内文图/图集；封面可为 NULL |
| `url` | VARCHAR(500) | NOT NULL | 如 `/uploads/news/2026/12/xxx.webp` |
| `storage_key` | VARCHAR(300) | NULL | 对象存储 key（如未来迁移） |
| `mime` | VARCHAR(50) | NOT NULL | `image/webp` 等 |
| `width`/`height` | INT | NOT NULL | 像素 |
| `size_bytes` | BIGINT | NOT NULL | 文件大小 |
| `alt_zh`/`alt_en`/`alt_de` | VARCHAR(200) | NULL | 无障碍 alt |
| `caption_zh`/`caption_en`/`caption_de` | VARCHAR(500) | NULL | 图注 |
| `credit` | VARCHAR(200) | NULL | 摄影/来源署名 |
| `license_type` | VARCHAR(20) | NOT NULL, default `owned` | `owned/commissioned/licensed/public_domain/ai_generated/unknown` |
| `license_url` | VARCHAR(500) | NULL | 授权凭证链接/备注 |
| `sort_order` | INT | NOT NULL, default 0 | 图集顺序 |
| `created_by` | BIGINT | FK `users.id`, NULL | |
| `created_at` | TIMESTAMPTZ | NOT NULL | |

**规则**：`license_type=unknown` 的图片不得发布；`ai_generated` 必须在图注/正文中披露；所有图片必须有 alt（封面 alt 存 translation，内文 alt 存 media）。

#### 4.4.6 `news_article_drafts`（自动保存）

| 字段 | 类型 | 约束/默认 | 说明 |
|---|---|---|---|
| `id` | BIGINT | PK | |
| `article_id` | BIGINT | FK, NOT NULL, ON DELETE CASCADE | |
| `locale` | VARCHAR(10) | NOT NULL | |
| `payload` | JSONB | NOT NULL | 工作副本：title/subtitle/summary/body_md/seo 等 |
| `version` | INT | NOT NULL, default 1 | 乐观锁 |
| `saved_by` | BIGINT | FK `users.id`, NOT NULL | |
| `saved_at` | TIMESTAMPTZ | NOT NULL | 最近自动保存时间 |
| `created_at`/`updated_at` | TIMESTAMPTZ | NOT NULL | |

`UNIQUE(article_id, locale)`；不存 `body_html`，发布时再生成。

#### 4.4.7 `news_revisions`

| 字段 | 类型 | 约束/默认 | 说明 |
|---|---|---|---|
| `id` | BIGINT | PK | |
| `article_id` | BIGINT | FK, NOT NULL, ON DELETE CASCADE | |
| `locale` | VARCHAR(10) | NOT NULL | |
| `version_no` | INT | NOT NULL | 从 1 递增 |
| `snapshot` | JSONB | NOT NULL | 完整快照：文章组字段 + 该语言字段 |
| `editor_id` | BIGINT | FK `users.id`, NOT NULL | |
| `change_note` | VARCHAR(500) | NULL | 发布说明/修改原因 |
| `created_at` | TIMESTAMPTZ | NOT NULL | |

`UNIQUE(article_id, locale, version_no)`；保留最近 100 个版本/文章或 24 个月，超出归档清理（P1）。

#### 4.4.8 `news_topics` / `news_topic_articles`（P1，MVP 建表）

`news_topics`：`id`、`slug`（UNIQUE）、`title_zh/en/de`、`description_zh/en/de`、`cover_media_id`、`is_active`、`sort_order`、`created_at/updated_at`。

`news_topic_articles`：`topic_id`、`article_id`、`sort_order`、`is_pinned`、`created_at`；PK `(topic_id, article_id)`。

#### 4.4.9 `news_subscribers`（P1）

`id`、`email`（唯一，小写归一）、`locale`、`status`（`pending/confirmed/unsubscribed`）、`confirm_token_hash`、`unsubscribe_token_hash`、`consent_version`、`confirmed_at`、`unsubscribed_at`、`ip_hash`、`created_at`。不存明文 token；不存原始 IP。

### 4.5 枚举

| 枚举 | 值 | 说明 |
|---|---|---|
| `NewsStatus` | `draft` 草稿 / `pending_review` 待审 / `approved` 已审 / `scheduled` 定时 / `published` 已发布 / `offline` 已下线 / `archived` 已归档 / `rejected` 已驳回 | 文章组状态；对外可简化为「草稿/待审/已发布/已下线/归档」5 态，`approved`/`scheduled`/`rejected` 是内部流转态 |
| `NewsTranslationStatus` | `draft` / `pending_review` / `published` / `outdated` | 语言版本状态；`missing` 用“行不存在”表示 |
| `NewsSourceType` | `original` / `reprint` / `commissioned` / `ai_assisted` | 来源类型；`ai_assisted` 必须人工复核 |
| `NewsTranslationSource` | `human` / `mt` / `mt_reviewed` | `mt` 未审校不得发布；`mt_reviewed` 可发布但需披露 |
| `NewsMediaLicense` | `owned` / `commissioned` / `licensed` / `public_domain` / `ai_generated` / `unknown` | `unknown` 禁止发布 |
| `NewsDisclaimerType` | `none` / `general` / `medical` / `forward_looking` / `third_party` | 决定模板 |

### 4.6 正文格式选型

**推荐：Markdown（CommonMark + GFM 子集）作为唯一源格式；后端消毒生成 HTML。**

| 方案 | 优点 | 缺点 | 结论 |
|---|---|---|---|
| **Markdown** | 可 diff、可版本化、易被 AI 辅助起草、无 HTML 噪声、迁移成本低、天然适合表格/列表/引用 | 需要约束语法；图片/表格需前端样式；复杂排版能力弱 | ✅ 采用 |
| 富文本 HTML（WYSIWYG） | 编辑直观、排版自由 | 粘贴 Word 产生脏 HTML；难 diff；XSS 面大；版本对比差；样式易漂移 | ❌ 不用 |
| MDX | 可在正文嵌 React 组件 | 内容与代码耦合；安全/构建复杂；编辑门槛高 | ❌ 不用（至少 MVP） |
| Notion/飞书块 | 编辑体验好 | 需第三方依赖/导出；结构化块存储复杂；SEO 渲染链路长 | ❌ 不用 |

**允许的 Markdown 子集**：

- 标题：仅 `##`/`###`（`#` 由页面 H1 承担，禁止正文再出现 H1）。
- 段落、粗体、斜体、删除线、链接、有序/无序列表、引用、代码、表格、分隔线、图片。
- 不允许原始 HTML（`<script>`、`<iframe>`、`<style>`、`<form>`、`on*` 事件等一律剥离）。
- 外链统一 `rel="noopener noreferrer"`；非白名单域名的链接可加 `nofollow`。
- 图片只允许 `/uploads/news/...` 或白名单 CDN；外链图片需先下载/授权。
- 表格：GFM 表格；移动端外层 `overflow-x:auto`。
- 脚注/参考文献：MVP 用文末“资料来源”列表；P1 可加脚注。

**消毒与渲染链路**：

1. 编辑保存 `body_md`。
2. 后端用 `nh3`（或现有 `bleach`）按 allowlist 生成 `body_html`，同时生成 `plain_text`。
3. 公开 API 返回 `body_html`；前端用受信任的 HTML 容器渲染（`dangerouslySetInnerHTML` 仅在“后端已消毒”这一前提下），并配 CSP。
4. 后台 API 返回 `body_md`，编辑器用等宽文本域 + 预览；预览也走后端消毒。
5. 任何 Markdown 解析器升级都要跑 XSS 回归用例（`<img onerror>`、`javascript:`、`data:`、SVG 等）。

> 【待确认 D-06】是否接受“后端生成 HTML、前端直接渲染”的信任模型？建议接受，但必须加 CSP 与消毒测试；若安全团队要求零 `dangerouslySetInnerHTML`，则改为前端 `react-markdown + rehype-sanitize`，包体增加约 40–60KB gzip。

### 4.7 阅读量与排序

- `view_count`：详情 API 成功后异步 `UPDATE ... SET view_count = view_count + 1`；同一匿名访客 60 分钟内去重（cookie/`ip_hash`，不存原始 IP）。
- 不在页面显示精确阅读量（避免虚荣指标与“刷量”诱导）；可在后台看趋势。`【待确认 D-09】`
- 排序不使用阅读量作为主因子；置顶/时间优先。热门标签/热门文章（P1）可用阅读量 + 编辑权重，但必须标注“按阅读量”。

### 4.8 API 契约（建议）

#### 公开只读

| 方法 | 路径 | 鉴权 | 说明 | 缓存 |
|---|---|---|---|---|
| GET | `/api/v1/public/news` | 无 | 列表；`locale/page/page_size/category/tag/q/year` | `public, max-age=60` |
| GET | `/api/v1/public/news/{slug}` | 无 | 详情；`locale` | `public, max-age=300` |
| GET | `/api/v1/public/news/categories` | 无 | 分类 + 计数 | `public, max-age=300` |
| GET | `/api/v1/public/news/tags` | 无 | 标签 + 计数 | `public, max-age=300` |
| GET | `/api/v1/public/news/topics/{slug}` | 无 | 专题（P1） | `public, max-age=300` |
| GET | `/api/v1/public/news/rss.xml` | 无 | RSS；`locale` | `public, max-age=300` |
| GET | `/api/v1/public/news/sitemap.xml` | 无 | 新闻 sitemap | `public, max-age=300` |
| POST | `/api/v1/public/news/subscriptions` | 无 | 邮件订阅（P1） | `no-store` |
| POST | `/api/v1/public/news/events` | 无 | 埋点（P1；限流） | `no-store` |

**响应示例（列表）**：

```json
{
  "items": [
    {
      "slug": "rhein-peptide-platform-v2-1",
      "title": "莱茵分子发布活性肽配方引擎 2.1",
      "subtitle": "新增多目标约束与法规校验",
      "summary": "本次更新聚焦……",
      "category": {"slug": "product", "name": "产品与技术"},
      "tags": [{"slug": "版本发布", "name": "版本发布"}],
      "cover": {"url": "/uploads/news/2026/12/xxx.webp", "alt": "……", "width": 1600, "height": 900},
      "author": {"name": "莱茵分子编辑部"},
      "published_at": "2026-12-18T02:00:00Z",
      "updated_at": "2026-12-18T02:00:00Z",
      "reading_time_minutes": 4,
      "is_pinned": false,
      "locale": "zh-CN"
    }
  ],
  "total": 42,
  "page": 1,
  "page_size": 10,
  "locale": "zh-CN"
}
```

**详情响应**：在列表字段基础上增加 `body_html`、`toc`、`gallery`、`related`、`seo`、`hreflang`、`source`、`disclaimer`；不返回 `body_md`（后台接口才返回）。

#### 后台

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | `/api/v1/admin/news/articles` | `news:read` | 列表；按状态/分类/作者/关键词 |
| POST | `/api/v1/admin/news/articles` | `news:write` | 创建（自动建中文草稿） |
| GET | `/api/v1/admin/news/articles/{id}` | `news:read` | 详情（含 md、draft、revisions） |
| PATCH | `/api/v1/admin/news/articles/{id}` | `news:write` | 更新元数据 |
| PUT | `/api/v1/admin/news/articles/{id}/draft` | `news:write` | 自动保存工作副本 |
| POST | `/api/v1/admin/news/articles/{id}/submit` | `news:write` | 提交审核 |
| POST | `/api/v1/admin/news/articles/{id}/review` | `news:review` | 通过/驳回（body: decision, note） |
| POST | `/api/v1/admin/news/articles/{id}/publish` | `news:publish` | 立即发布 |
| POST | `/api/v1/admin/news/articles/{id}/schedule` | `news:publish` | 定时发布 |
| POST | `/api/v1/admin/news/articles/{id}/offline` | `news:publish` | 下线 |
| POST | `/api/v1/admin/news/articles/{id}/archive` | `news:publish` | 归档 |
| GET | `/api/v1/admin/news/articles/{id}/revisions` | `news:read` | 版本列表 |
| POST | `/api/v1/admin/news/articles/{id}/revisions/{version}/restore` | `news:write` | 恢复为新草稿 |
| POST | `/api/v1/admin/news/articles/{id}/preview-token` | `news:review` | 生成预览 token（P1） |
| POST | `/api/v1/admin/news/media` | `news:write` | 上传图片 |
| CRUD | `/api/v1/admin/news/categories` | `news:admin` | 分类管理 |
| CRUD | `/api/v1/admin/news/tags` | `news:admin` | 标签管理 |
| CRUD | `/api/v1/admin/news/topics` | `news:admin` | 专题管理（P1） |

**错误格式**：沿用现有 `{error_code, message, details}`；409 用于版本冲突；403 区分“无权限”与“状态不允许”；422 给字段级错误。

**公开投影纪律**：公开 API 不返回 `author_id`、`editor_id`、`reviewer_id`、`source_url` 的内部备注、`copyright_note`、草稿/修订、其他语言未发布内容。`source_url` 可公开（转载来源），但需审核。

**路由顺序**：`/categories`、`/tags`、`/topics/...`、`/rss.xml`、`/sitemap.xml` 必须先于 `/{slug}` 注册；否则 `categories` 会被当作 slug。与现有 `App.tsx` 中「静态段优先于 `:code`」的处理同理。

---

## 5. 编辑与发布工作流

### 5.1 角色与职责

| 角色 | 建议枚举 | 职责 | 不能做什么 |
|---|---|---|---|
| 编辑 EDITOR | 新增 `EDITOR` | 选题、写稿、配图、填 SEO、提交审核、处理驳回 | 不能发布/下线/归档；不能改他人稿件（除非被指派） |
| 审核 REVIEWER | 复用 `REVIEWER` + `news:review` | 事实/合规/语言审核、通过/驳回、发布/定时/下线 | 不能管理角色与分类（除非同时 ADMIN） |
| 管理员 ADMIN | 现有 `ADMIN` | 全部权限、分类/标签/专题、定时任务、审计、紧急下线 | — |

**关键**：`REVIEWER` 目前是配方审核角色，不能默认获得新闻审核权。通过 `require_permissions(["news:review"])` 控制；管理员在用户管理中授予。前端 `UserRole` 枚举需同步增加 `EDITOR`（`frontend/src/types/index.ts:65-71`），否则类型与权限判断会漏。

### 5.2 权限矩阵

| 能力 | EDITOR | REVIEWER | ADMIN |
|---|---|---|---|
| 查看后台新闻列表 | ✅ 自己的 + 待审 | ✅ 全部 | ✅ 全部 |
| 创建稿件 | ✅ | ✅ | ✅ |
| 编辑自己的草稿 | ✅ | ✅ | ✅ |
| 编辑他人草稿 | ❌（除非指派） | ✅ | ✅ |
| 上传图片 | ✅ | ✅ | ✅ |
| 提交审核 | ✅ | ✅ | ✅ |
| 审核通过/驳回 | ❌ | ✅ | ✅ |
| 立即发布 | ❌ | ✅ | ✅ |
| 定时发布 | ❌ | ✅ | ✅ |
| 下线/恢复 | ❌ | ✅ | ✅ |
| 归档/恢复 | ❌ | ❌ | ✅ |
| 删除（软删）/恢复 | ❌ | ❌ | ✅ |
| 分类/标签/专题管理 | ❌ | ❌ | ✅ |
| 查看阅读统计 | ✅ 自己的 | ✅ 全部 | ✅ 全部 |
| 管理订阅者（P1） | ❌ | ❌ | ✅ |
| 分配角色 | ❌ | ❌ | ✅ |

> 【待确认 D-07】是否要求“三权分立”（编辑写、审核审、管理员发）？建议**不要求**：MVP 由 REVIEWER 审核后直接发布，减少一个角色与一次等待；ADMIN 保留最终否决/下线权。若法务要求更严，再加 `PUBLISHER` 角色。

### 5.3 状态机

```
draft ──submit──► pending_review ──approve──► approved ──publish──► published
  ▲                    │                          │                     │
  │                    └──reject──► rejected      └──schedule──► scheduled
  │                                                                  │ due
  │                                                                  ▼
  └──────────────────── restore ◄── archived ◄── archive ────── published
                                                                     │
                                                                     └──offline──► offline
```

| 当前状态 | 动作 | 目标状态 | 允许角色 | 前置条件 |
|---|---|---|---|---|
| `draft` | 提交审核 | `pending_review` | EDITOR/REVIEWER/ADMIN | 中文标题、slug、摘要、正文、封面/alt、SEO 必填项完整 |
| `pending_review` | 通过 | `approved` | REVIEWER/ADMIN | 审核清单通过；无未处理驳回意见 |
| `pending_review` | 驳回 | `rejected` | REVIEWER/ADMIN | 必须填写驳回原因 |
| `rejected` | 继续编辑 | `draft` | EDITOR/REVIEWER/ADMIN | 自动回到草稿 |
| `approved` | 立即发布 | `published` | REVIEWER/ADMIN | 中文版本 `published`；发布时间设为 now |
| `approved` | 定时发布 | `scheduled` | REVIEWER/ADMIN | `scheduled_at > now` |
| `scheduled` | 到点发布 | `published` | 系统 | 幂等；行锁；写审计 |
| `scheduled` | 取消定时 | `approved` | REVIEWER/ADMIN | 清空 `scheduled_at` |
| `published` | 下线 | `offline` | REVIEWER/ADMIN | 记录原因；公开 410 |
| `offline` | 重新发布 | `published` | REVIEWER/ADMIN | 重新校验；保留原 `published_at` 或更新？见下 |
| `published`/`offline` | 归档 | `archived` | ADMIN | 记录原因 |
| `archived` | 恢复 | `draft` | ADMIN | 作为新草稿，不直接上线 |
| 任意 | 软删除 | `deleted_at` | ADMIN | 仅后台；公开 404 |

**重新发布的时间语义**：`published_at` 保留首次发布时间；`updated_at` 表示最近修改；列表排序仍用 `published_at`。若希望“重新置顶到最新”，由 `pin_weight` 或手动 `sort_weight` 控制，不篡改 `published_at`。

### 5.4 草稿自动保存

- 触发：编辑器输入停止 **2 秒** 后；切换语言 tab、上传图片、失焦时立即保存。
- 请求：`PUT /admin/news/articles/{id}/draft`，body 包含 `locale`、`payload`、`version`、`saved_at`。
- 后端：`news_article_drafts` upsert；`version` 乐观锁；成功后返回新版本号与服务器时间。
- 冲突：返回 409 + 最新草稿；前端提示“其他编辑已更新，是否查看/覆盖”，不静默覆盖。
- 失败：指数退避重试 3 次；仍失败则本地缓存（`localStorage`，按 `articleId+locale`），恢复时提示“有未同步的本地草稿”。
- UI：顶部显示“已保存 HH:mm”/“保存中”/“保存失败，重试”；不要用 alert。
- 自动保存**不**创建 `news_revisions`，避免每 2 秒一条版本。

### 5.5 版本与修订

- 触发快照：提交审核、审核通过、发布、下线、归档、手动“保存版本”。
- 内容：文章组字段 + 该语言全部内容字段 + 分类/标签/封面引用；存 JSONB。
- 查看：版本列表（时间、作者、说明、状态）；并排 diff（P1 可只显示文本 diff）。
- 恢复：把快照写入 `news_article_drafts`，状态回到 `draft`，不直接覆盖已发布版本；发布后生成新版本号。
- 保留：每文章每语言最近 100 个版本或 24 个月；清理任务记录日志。
- 审计：谁在何时发布/下线/恢复，写现有审计日志 + `news_article_events`（P1）。

### 5.6 预览

- **内部预览（MVP）**：`/admin/news/articles/{id}/preview`，登录 + `news:read`；渲染与公开详情同一组件，但 `preview=1`：不显示分享/不计数/不写埋点/`noindex`。
- **外部预览（P1）**：`POST .../preview-token` 生成 32 字节随机 token，存 hash、24h 过期、绑定文章；URL `/news/preview/{token}`；`noindex,nofollow`；可撤销；访问不记阅读量。
- 预览必须显示“预览”横幅，避免被误当正式发布。
- 预览内容不进入 sitemap/RSS/搜索。

### 5.7 定时发布

- 字段：`scheduled_at`（UTC），状态 `scheduled`；后台按 `Asia/Shanghai` 输入与展示，API 存 UTC。
- 执行：复用现有 asyncio 循环模式（`main.py:331-352`），每 **60 秒** 扫描：
  ```sql
  SELECT id FROM news_articles
  WHERE status='scheduled' AND scheduled_at <= now() AND deleted_at IS NULL
  ORDER BY scheduled_at
  FOR UPDATE SKIP LOCKED
  LIMIT 20;
  ```
  对每篇执行发布事务；幂等：已 `published` 则跳过；更新 `published_at=now()`、`status='published'`；清缓存；写审计。
- 多实例安全：`FOR UPDATE SKIP LOCKED` 防重复；或使用数据库 advisory lock。
- 失败：记录错误、状态保持 `scheduled`、告警；不自动重试无限次（最多 3 次，间隔 5 分钟）。
- 时区/DST：统一 UTC；展示时用 `Asia/Shanghai`；德文站如需 `Europe/Berlin` 显示，按 locale 格式化，但存储不变。

### 5.8 撤回、下线、归档

- **撤回（撤回审核）**：编辑在 `pending_review` 可撤回为 `draft`；审核中不锁定内容，但提示“审核中修改会重新进入待审”。
- **下线**：`published → offline`；公开 410；从列表/RSS/sitemap 移除；保留数据；可恢复。
- **归档**：`published/offline → archived`；默认保留 URL 可访问（加“已归档”提示）；公告类可 `noindex`；不删除。
- **删除**：仅 ADMIN 软删除；公开 404；30 天内可恢复；超过后由清理任务物理删除（P1）。
- **紧急下线**：ADMIN 一键下线，绕过审核；必须填写原因；通知编辑/审核；记录审计。

### 5.9 审核 SLA 与通知

- 提交后站内通知审核人（P1 邮件）；审核 SLA：**2 个工作日**；超时提醒；紧急稿（法规生效/安全公告）2 小时内。
- 驳回必须给“具体可改”的意见，不能只写“再改改”。
- 审核清单（必须逐项勾选）：事实/数字来源、标题不夸大、无绝对化疗效、图片版权、alt、SEO 完整、无敏感信息、免责声明、链接可达、移动端预览。
- 发布后 24 小时内内容负责人复查一次线上页面（标题/日期/作者/分享图）。

### 5.10 后台页面与路由

| 页面 | 路由 | 说明 |
|---|---|---|
| 新闻列表 | `/admin/news` | 状态 tabs、筛选、搜索、批量操作（P1） |
| 新建 | `/admin/news/new` | 默认中文 |
| 编辑 | `/admin/news/:id/edit` | 语言 tabs、Markdown 编辑 + 预览、SEO 面板、发布面板 |
| 审核队列 | `/admin/news/review` | REVIEWER/ADMIN |
| 分类/标签 | `/admin/news/taxonomy` | ADMIN |
| 专题 | `/admin/news/topics` | P1 |
| 预览 | `/admin/news/:id/preview` | 只读 |

- 路由挂在现有 `MainLayout` + `AuthGuard` 下；不要用只允许 ADMIN 的 `AdminGuard`，否则 EDITOR/REVIEWER 进不去。
- 新增 `NewsRoleGuard`（前端）或页面内根据 `user.role`/permissions 控制；后端必须再校验，前端守卫只是体验。
- 侧边栏入口：`navConfig.ts` 新增「新闻管理」到 `system` 或 `enterprise` 组；仅对有新闻权限的角色显示（P1；MVP 可先显示给 ADMIN/REVIEWER，EDITOR 通过 URL 进入）。

---

## 6. 官网首页露出策略

### 6.1 导航项位置

**现状**：`HomeNav` 的 `navLinks` 是 5 项 + 宣传页（仅中文）+ 进入平台 + 语言切换；桌面断点 `lg`（1024），移动端汉堡菜单。代码注释已记录：768 下 5 项 + 宣传页 + CTA + 语言 + 品牌需要约 884px，因此断点提到 1024。

**建议**：

| 端 | 变更 |
|---|---|
| 桌面 ≥1024 | 在「数据资源」与「精选」之间插入「莱茵新闻」→ `/news`；同时**把「宣传页」从顶栏移除**（移到页脚资源列），用释放的宽度容纳第 6 项 |
| 桌面 1024–1199 | 若实测仍溢出：隐藏「精选」顶栏项（保留页脚与 `/stories` 页面），或折叠为“更多”下拉；**不允许换行/两行导航** |
| 移动 <1024 | 汉堡菜单中按「关于平台 → 平台能力 → 研发创新 → 数据资源 → 莱茵新闻 → 精选」顺序；语言切换仍在底部；每项 ≥44px |
| 多语言 | `to` 一律经 `localePath('/news', i18n.language)`；`/en/news`、`/de/news` 必须存在；中文无前缀 |
| 高亮 | 当前路径为 `/news` 或其子路径时高亮；`HomeChrome` 的 `isActive` 目前精确相等，需要为 `/news` 增加前缀匹配 |

**文案**：

- 中文：`莱茵新闻`（固定栏目名，不用“新闻中心”作为导航）
- 英文：`Rhein News`（建议；也可 `Newsroom`，见 D-10）
- 德文：`Rhein News` 或 `Aktuelles`（建议 `Rhein News` 保持品牌；`Aktuelles` 更本地化，见 D-10）

**顺序理由**：新闻是“事实层”，放在“数据资源”（资产层）之后、“精选”（证明层）之前，形成“能力 → 数据 → 动态 → 案例 → 合作”的阅读路径；不抢“平台能力/研发创新”的主叙事。

### 6.2 首页是否加新闻模块

**建议：加，但只做“低高度动态条”，不做大卡/轮播。**

- **位置**：`DataFoundationSection` 之后、`CapabilityPillarsSection` 之前；或放在“合”幕的 `Collaborate` 之前。推荐放在“据”幕末尾（数据底座之后），因为新闻是“可核验的近期事实”，与证据层同属“据”；但不得进入首屏。
- **形态**：
  - 节标题「莱茵新闻」+ eyebrow「最新动态」+ 右侧“全部新闻 →”。
  - 3 条，单行/两行列表：日期（`2026.12.18`）+ 分类 + 标题；**无封面大图**、无摘要（或最多 1 行摘要）。
  - 桌面三列或单列三行；移动端 2 条 + “查看全部”。
  - 高度目标：桌面 ≤ 240px，移动 ≤ 280px。
- **数据**：`GET /api/v1/public/news?page_size=3&locale=...`；失败/0 条时**整节不渲染**（不显示空状态、不占位），避免首页出现“暂无新闻”的死块。
- **首屏不拥挤**：
  1. 新闻模块不得出现在 Hero 之前或 Hero 内；
  2. 首屏（1440×900）仍只保留 Hero + 证据条；
  3. 不使用自动轮播/视频/弹窗/悬浮订阅；
  4. 图片懒加载；为模块预留固定高度，避免 CLS；
  5. 首页只显示标题，不显示正文，减少 DOM 与 LCP 压力；
  6. 首页模块不参与首页静态快照（避免快照里的新闻过期），只保留导航/页脚链接。
- **与 Stories 的关系**：首页当前没有 StoriesSection；不要因为加新闻而恢复“大卡故事区”。新闻条是“最新事实”，Stories 是“深度证明”，两者不在同一视觉层级。

### 6.3 页脚

- `frontend/src/constants/footerNav.ts` 的 `product` 列增加 `{ labelKey: 'pages.home.nav.links.news', to: '/news' }`，放在 `data` 与 `stories` 之间。
- 顶栏移除的「宣传页」放到 `resources` 列，保留 `zhOnly: true`；不要把 `/landing` 加到 `LOCALE_CAPABLE`（它仍只有中文版）。
- 该列从 4 项变 5 项；页脚是策展，不要求四列等长（现有注释已说明）。
- 页脚链接同样走 `localePath`，`/news` 必须在白名单内。

### 6.4 需要同步修改的现有文件（实施清单，不在本方案改代码）

| 文件 | 改动 |
|---|---|
| `frontend/src/pages/home/HomeChrome.tsx` | `navLinks` 增加 news；`isActive` 支持 `/news` 前缀；移动端顺序；移除顶栏宣传页 |
| `frontend/src/i18n/{zh-CN,en-US,de-DE}/pages/home.ts` | `nav.links.news`；首页新闻条 `home.news.*`；如移除宣传页，保留 `promotion` key 供页脚/其他使用 |
| `frontend/src/constants/footerNav.ts` | product 列加 news |
| `frontend/src/i18n/localePath.ts` | `LOCALE_CAPABLE` 加 `/news`（并允许子路径） |
| `frontend/src/App.tsx` | 新增 `/news`、`/news/:slug`、`/news/category/:slug`、`/news/tag/:slug`、`/news/search` 及 `/en`、`/de` 前缀；懒加载页面 |
| `frontend/src/pages/news/*` | 新增列表/详情/分类/标签/搜索/SEO 组件；复用 `SectionLayout` 与设计令牌 |
| `frontend/src/pages/home/HomePage.tsx` | 插入 `<NewsStrip />`；不改 Hero 结构 |
| `frontend/src/pages/home/HomeSEO.tsx` | 可选：为 `/news` 列表增加 SECTION_SEO；详情用独立 `NewsSEO` |
| `frontend/public/sitemap.xml` | 增加 `/news` 三语列表 URL（详情由动态 sitemap 承担） |
| `frontend/public/robots.txt` | 增加 `Sitemap: https://rmfood.cn/sitemap-news.xml` |
| `deploy/nginx/nginx.conf` 与 `frontend/docker/nginx.conf` | 为 `/news/rss.xml`、`/sitemap-news.xml` 增加代理/重写；如做静态快照，增加 news 子页 location |
| `frontend/scripts/home-snapshot.mjs` | 仅加入导航/页脚静态文本；不把动态新闻标题写入快照 |

> 【待确认 D-08】是否移除顶栏「宣传页」？建议**移除并移到页脚**。理由：它是中文市场专属促销入口，不是核心栏目；保留会让 6 项导航在 1024 下溢出。若业务坚持保留，则必须把「精选」折叠到“更多”菜单。

### 6.5 首屏拥挤的量化验收

- 1440×900：首屏不出现新闻模块；Hero H1 仍为两行；证据条完整可见；无横向滚动。
- 1024×768：导航单行，无换行；6 项（或 5 项 + 更多）总宽不超过容器；汉堡菜单不出现（≥1024 用桌面导航）。
- 768×1024：导航折叠为汉堡；菜单 6 项可滚动；语言切换可见。
- 375×667：新闻条 2 条；标题不截断；触控目标 ≥44px；无 CLS >0.1。

---

## 7. 多语言策略

### 7.1 总体策略

- **中文优先**：`zh-CN` 是源语言、默认语言、`x-default`；所有文章必须先有中文完整版本。
- **英/德可选**：`en-US`、`de-DE` 只在人工审核通过后发布；**不做机翻直发**。
- **内容与 UI 分离**：页面 chrome（按钮、分页、分享、空状态）走 i18n；文章标题/正文/分类名走数据库；两者不能混。
- **不伪造翻译**：没有译文的文章不生成 `/en`、`/de` 详情 URL；不用中文正文冒充英文页。

### 7.2 语言版本矩阵与降级

| 场景 | 中文页 | 英文页 | 德文页 | 行为 |
|---|---|---|---|---|
| 三语齐全 | ✅ | ✅ | ✅ | 各自 canonical；hreflang 三语 + x-default zh |
| 仅中文 | ✅ | ❌ | ❌ | 只生成中文 URL；en/de 列表不展示；直接访问 en/de slug → 302 中文详情 |
| 中文 + 英文 | ✅ | ✅ | ❌ | hreflang zh/en + x-default；de 访问 302 中文 |
| 中文 + 英文 + 德文，德文过期 | ✅ | ✅ | ⚠️ `outdated` | 德文页顶部提示“基于 X 日中文版，最新以中文为准”；是否 `noindex` 见 D-12 |
| 机翻未审 | ✅ | ⚠️ 草稿 | ⚠️ 草稿 | 不发布；后台可预览；公开不生成 URL |
| 中文下线 | 410 | 410 | 410 | 所有语言一起下线；sitemap/RSS 移除 |

**列表页降级**：

- `/en/news` 只显示英文已发布文章；如果为 0，显示“暂无英文新闻”+ 链接到中文列表；不把中文标题硬塞进英文列表。
- 分类/标签页同理；分类名有英文就用英文，没有则显示中文名 + `lang="zh-CN"` 标注（P1 可隐藏未翻译分类）。
- 语言切换器在列表页始终可用；在详情页若无译文，显示禁用项“English（暂无译文）”，不跳到中文正文冒充英文页。

### 7.3 canonical 与 hreflang

**规则**：

1. 每个语言版本 **canonical 自指**：`https://rmfood.cn/news/foo`、`https://rmfood.cn/en/news/foo`、`https://rmfood.cn/de/news/foo`。
2. `hreflang` 只列**真实存在且已发布**的语言版本 + `x-default`（中文）。
3. 未翻译的语言不输出 `hreflang`，也不生成 URL。
4. 分类/标签/专题列表页同样按语言自指；若分类名未翻译，该语言分类页可不存在。
5. 搜索/标签薄页/预览/草稿：`noindex`；canonical 仍自指或指向分类基页（搜索页 canonical 指向 `/news`）。
6. 转载/联合发布：只有获得授权且内容相同，才用 `canonical_override` 指向原始来源；否则自指并注明来源。

**示例（中文 + 英文，无德文）**：

```html
<link rel="canonical" href="https://rmfood.cn/news/rhein-peptide-platform-v2-1">
<link rel="alternate" hreflang="zh-CN" href="https://rmfood.cn/news/rhein-peptide-platform-v2-1">
<link rel="alternate" hreflang="en-US" href="https://rmfood.cn/en/news/rhein-peptide-platform-v2-1-en">
<link rel="alternate" hreflang="x-default" href="https://rmfood.cn/news/rhein-peptide-platform-v2-1">
```

**英文页 canonical 自指**：

```html
<link rel="canonical" href="https://rmfood.cn/en/news/rhein-peptide-platform-v2-1-en">
```

**禁止**：英文页 canonical 指向中文页（会被视为重复内容，且用户语言不一致）；中文页 canonical 指向英文页（除非中文是翻译版且英文是原文，需明确）。

### 7.4 SEO 字段规则

| 字段 | 规则 | 兜底 |
|---|---|---|
| `seo_title` | ≤ 30 个中文字符（约 60 字符宽）/≤ 60 拉丁字符；含核心关键词；不堆砌 | `title` |
| `seo_description` | 70–120 个中文字符/120–160 拉丁字符；含事实与价值；不夸大 | `summary` |
| `og_title` | 与 `seo_title` 一致或更短 | `seo_title` |
| `og_description` | 与 `seo_description` 一致 | `seo_description` |
| `og_image` | 1200×630，绝对 URL，有 alt | 封面裁剪 |
| `robots` | 已发布 `index,follow,max-image-preview:large`；预览/下线 `noindex,nofollow`；搜索/薄标签 `noindex,follow` | |
| `canonical` | 自指；无参数；`https://rmfood.cn` | |
| `article:published_time` | ISO 8601 UTC | `published_at` |
| `article:modified_time` | ISO 8601 UTC | `updated_at` |
| `article:section` | 分类本地化名 | 分类 slug |
| `article:tag` | 标签本地化名 | 标签 slug |

**页面 `<html lang>`**：`zh-CN` / `en-US` / `de-DE`；`dir="ltr"`（三语均 LTR）。

**JSON-LD（NewsArticle）**：

```json
{
  "@context": "https://schema.org",
  "@type": "NewsArticle",
  "headline": "……",
  "description": "……",
  "image": ["https://rmfood.cn/uploads/news/2026/12/xxx.webp"],
  "datePublished": "2026-12-18T02:00:00Z",
  "dateModified": "2026-12-18T02:00:00Z",
  "inLanguage": "zh-CN",
  "author": {"@type": "Organization", "name": "莱茵分子编辑部"},
  "publisher": {
    "@type": "Organization",
    "name": "莱茵分子",
    "logo": {"@type": "ImageObject", "url": "https://rmfood.cn/logo.png"}
  },
  "mainEntityOfPage": {"@type": "WebPage", "@id": "https://rmfood.cn/news/foo"},
  "articleSection": "产品与技术",
  "keywords": ["活性肽", "版本发布"],
  "isAccessibleForFree": true
}
```

另加 `BreadcrumbList`；不要伪造 `aggregateRating`、`author` 头像、阅读量。

### 7.5 sitemap 与 RSS

- **sitemap**：新增 `GET /sitemap-news.xml`（后端动态生成），只含 `published` 且 `robots` 可索引的文章；每条 `<url>` 含 `loc`、`lastmod`；三语版本用 `xhtml:link rel="alternate" hreflang` 互指；`x-default` 指中文。
- **列表页**：`/news`、`/en/news`、`/de/news` 加入静态 `sitemap.xml`（低频变化）。
- **robots**：追加 `Sitemap: https://rmfood.cn/sitemap-news.xml`；不要移除现有 `/sitemap.xml`。
- **RSS**：每语言独立；只含已发布；摘要不全文；`guid` 用 canonical URL；`pubDate` 用 RFC 822；`lastBuildDate` 最新；`language` 对应 `zh-cn`/`en-us`/`de-de`。
- **缓存**：sitemap/RSS `max-age=300`；发布/下线后主动失效（P1 可用内部 purge 接口；MVP 靠短 TTL）。

### 7.6 翻译生产与质量

- 流程：中文定稿 → 机翻初稿（可选）→ 术语表校对 → 人工审校 → `mt_reviewed`/`human` → 审核 → 发布。
- 术语表：品牌名（Rhein Molekül / 莱茵分子）、产品名、法规名、活性肽/药食同源等；德文法律术语需法务确认。
- 禁止：机翻未审发布；英文页出现中文段落；德文页用英文占位。
- 披露：`ai_assisted` 或 `mt_reviewed` 在文末注明“本译文由机器辅助、经人工审校”。
- 翻译版本更新：中文更新后，英/德标记 `outdated`，通知译者；未更新前页面提示“以中文最新版为准”。

### 7.7 语言切换体验

- 列表页：切换到对应语言列表；无内容时显示空状态 + 中文入口。
- 详情页：有译文 → 对应译文 URL；无译文 → 禁用并提示；不要静默跳中文。
- 切换使用整页加载（`window.location.assign`），与现有 `HomeChrome` 行为一致，确保 `/en`、`/de` 预渲染页生效。
- 语言选择持久化沿用 `rmfood-language`；URL 前缀优先于 localStorage（现有 `i18n.ts` 规则）。

---

## 8. MVP 与二期范围

### 8.1 MVP（第一期，必须上线）

| 模块 | 范围 | 验收关联 |
|---|---|---|
| 公开列表 | `/news` 三语；置顶、分类筛选、分页、空态、RSS 入口 | AC-01/02 |
| 公开详情 | slug、正文、封面/图集、作者、日期、标签、相关阅读、分享、免责声明 | AC-03 |
| 分类/标签 | 5 分类 + 受控标签；分类页可索引；标签页 ≥3 才索引 | AC-02 |
| 搜索 | 标题/摘要/正文 `ILIKE`；`noindex` | AC-13 |
| 后台 CRUD | 列表、新建、编辑、语言 tab、分类/标签、封面上传 | AC-06/11 |
| 工作流 | 草稿/待审/已审/定时/已发布/下线/归档/驳回；权限矩阵 | AC-06/07/09/10 |
| 草稿自动保存 | 2 秒防抖、冲突 409、本地兜底 | AC-07 |
| 修订 | 发布/下线/手动快照；恢复为新草稿 | AC-08 |
| 预览 | 内部预览；`noindex`；不计数 | AC-05 |
| 定时发布 | 60 秒循环；幂等；审计 | AC-09 |
| 图片 | 上传校验、WebP 衍生、alt/版权字段 | AC-11 |
| SEO | title/description/og/canonical/hreflang/JSON-LD/robots | AC-04 |
| sitemap/RSS | 动态 sitemap、三语 RSS、robots 追加 | AC-12/19 |
| 首页露出 | 顶栏第 6 项、移动菜单、页脚、首页动态条 | AC-01/14 |
| 埋点 | 列表/详情/分享/搜索/首页模块/CTA | AC-15 |
| 迁移/角色 | 新增 `EDITOR`；Alembic 迁移；权限种子 | AC-20 |

**MVP 明确不包含**：专题前台页、邮件订阅/群发、评论、点赞、收藏、读者账号、全文检索服务、新闻详情 SSR/静态快照、自动翻译直发、富文本 WYSIWYG、视频/播客、多租户新闻、A/B 测试、个性化推荐、微信小程序同步、自动社交分发。

### 8.2 二期（P1，验证后做）

| 项 | 价值 | 依赖 |
|---|---|---|
| 专题页 + 专题 RSS | 提升主题聚合与订阅 | 内容运营先有 2–3 个专题 |
| 邮件订阅（双 opt-in） | 直达客户 | ESP、合规、退订 |
| 手动相关阅读 | 编辑可控 | 后台 |
| 全文检索（pg_trgm/Meilisearch） | 搜索体验 | 数据量/性能 |
| 外部预览 token | 法务/客户审阅 | 签名服务 |
| 翻译记忆/术语表 | 三语质量与效率 | 术语库 |
| 新闻详情静态快照（GEO） | AI 爬虫可读 | 发布链路/nginx/构建 |
| 内容日历/选题看板 | 运营效率 | 后台 |
| 阅读分析看板 | 选题优化 | 埋点 |
| 旧 slug 301 管理 | URL 治理 | 历史表 |
| 文章事件时间线 | 审计/协作 | 表 |
| 批量操作/定时下线 | 运营效率 | 后台 |

### 8.3 明确不做（Not Now）

- 读者注册/登录、评论、点赞、收藏、关注作者。
- UGC/投稿系统、社区。
- 付费墙/会员新闻。
- 自动把新闻同步到公众号/ LinkedIn/ X；最多 P2 提供“复制文案”。
- AI 自动写稿并自动发布；AI 只做辅助，必须人工审核。
- 新闻详情页服务端渲染（SSR）或 Next.js 重构；如做，走静态快照，不动全站架构。
- 复杂多级审核（>3 角色）、会签、法务工单系统。
- 富文本 WYSIWYG、页面可视化搭建。
- 多租户/组织私有新闻。
- 实时协作编辑（Google Docs 式）。
- 新闻评论审核后台。
- 视频转码/播客托管。
- 个性化推荐/算法排序。

### 8.4 粗估与依赖顺序

| 阶段 | 内容 | 粗估（人周） |
|---|---|---|
| 1 | 模型/迁移/权限/公开 API/后台 CRUD | 2.5–3 |
| 2 | 工作流/自动保存/修订/预览/定时 | 2–2.5 |
| 3 | 公开页面/SEO/RSS/sitemap/首页/导航 | 2–2.5 |
| 4 | 图片/埋点/测试/运营手册 | 1–1.5 |
| 合计 | MVP | **7.5–9.5 人周**（不含法务审阅与内容生产） |

**顺序依赖**：角色/权限 → 模型/迁移 → 后台 CRUD → 工作流 → 公开 API → 公开页面/SEO → 首页/导航 → 埋点/验收。SEO 快照（若做）单独排期，不阻塞 MVP。

> 估算是工程粗估，需前端/后端负责人拆分确认；不含翻译、法务审核、设计稿与内容生产时间。

---

## 9. 验收标准、埋点与运营规范

### 9.1 验收标准（可测）

| ID | 场景 | 步骤 | 期望 |
|---|---|---|---|
| AC-01 | 导航露出 | 在 1440/1024/768/375 打开 `/`、`/en`、`/de` | 桌面显示「莱茵新闻」；移动菜单显示；链接分别为 `/news`、`/en/news`、`/de/news`；无换行/溢出；当前页高亮；键盘可聚焦 |
| AC-02 | 列表 | 访问 `/news` | 只显示 `published`；置顶优先；按 `published_at DESC`；每页 10 条；分类筛选生效；空态正常；分页可用 |
| AC-03 | 详情 | 访问已发布 slug | 200；标题/正文/作者/日期/封面/标签/相关阅读/分享齐全；`draft`/`offline` 不可访问；`offline` 返回 410 |
| AC-04 | SEO | 查看详情页源代码 | `title`、`meta description`、`canonical` 自指、`hreflang` 仅真实语言、`x-default` 中文、`og:type=article`、JSON-LD 合法、`html lang` 正确 |
| AC-05 | 预览 | 打开预览链接 | 页面可见；`noindex,nofollow`；不增加阅读量；无埋点；过期返回 403 |
| AC-06 | 权限 | EDITOR 尝试发布；REVIEWER 发布；ADMIN 归档 | EDITOR 403；REVIEWER 成功；ADMIN 成功；越权无状态变更 |
| AC-07 | 自动保存 | 编辑标题/正文，等待 2 秒，刷新 | 内容保留；显示“已保存”；并发编辑返回 409 并提示 |
| AC-08 | 修订 | 发布后修改再发布；查看版本 | 生成新版本；可查看/恢复；恢复不覆盖已发布版本 |
| AC-09 | 定时发布 | 设置 2 分钟后发布 | 状态 `scheduled`；到点后 60 秒内变 `published`；列表/RSS/sitemap 出现；审计有记录 |
| AC-10 | 下线 | 下线已发布文章 | 60 秒内列表/RSS/sitemap 移除；详情 410；缓存不返回旧内容 |
| AC-11 | 图片 | 上传 `exe`、超大图、正常 WebP | 非法类型 400；超大 400；正常返回 URL/尺寸/WebP；EXIF 被清理；alt 必填 |
| AC-12 | RSS | 请求 `/news/rss.xml` | XML 合法；20 条；绝对链接；`pubDate` 正确；`Content-Type: application/rss+xml` |
| AC-13 | 搜索 | 搜索关键词、特殊字符、空结果 | 有结果/空态；`%`/`_` 不注入；`noindex`；限流生效 |
| AC-14 | 首页模块 | 有 3 篇/0 篇新闻 | 有：显示 3 条、无大图、高度 ≤240px；0：整节隐藏；不造成 CLS |
| AC-15 | 埋点 | 浏览列表/详情/分享/搜索 | 事件各触发一次；字段完整；无 PII；adblock 不影响页面 |
| AC-16 | 无障碍 | 键盘/读屏 | 标题层级正确；图片 alt；分享按钮有名称；焦点可见；对比度 ≥4.5:1；跳转链接可用 |
| AC-17 | 性能 | Lighthouse 移动端 | LCP <2.5s（p75）；CLS <0.1；详情页 JS 增量 ≤80KB gzip（不含现有壳） |
| AC-18 | 缓存 | 发布/下线后刷新列表 | 60 秒内更新；不出现草稿；管理员接口 `no-store` |
| AC-19 | sitemap | 请求 `/sitemap-news.xml` | 只含 published；`lastmod` 正确；三语 alternate；无 noindex 文章 |
| AC-20 | 迁移/角色 | 执行迁移；创建 EDITOR 用户 | 迁移 up/down 成功；旧数据不丢；EDITOR 可登录但不能发布；现有角色不受影响 |

### 9.2 埋点事件

| 事件名 | 触发 | 关键属性 | 用途 |
|---|---|---|---|
| `news_list_view` | 列表页曝光 | locale, page, category, tag, q, result_count | 流量/筛选 |
| `news_article_view` | 详情页曝光 | slug, locale, category, position, referrer | 阅读量/来源 |
| `news_read_25/50/75/100` | 滚动到 25/50/75/100% | slug, locale, reading_time | 完读率 |
| `news_share` | 点击分享 | slug, locale, channel | 分享效果 |
| `news_search` | 搜索提交 | q, result_count, locale | 搜索质量 |
| `news_category_click` | 点击分类 | from, to_category, locale | 分类导航 |
| `news_related_click` | 点击相关阅读 | from_slug, to_slug, position | 相关阅读效果 |
| `news_home_module_click` | 点击首页新闻条 | slug, position, locale | 首页导流 |
| `news_nav_click` | 点击顶栏新闻 | locale, device | 导航效果 |
| `news_rss_click` | 点击 RSS | locale | 订阅意图 |
| `news_cta_click` | 点击文末 CTA | slug, cta_type, locale | 转化 |
| `news_preview_view` | 预览打开 | article_id, actor_role | 审核使用（不对外） |

**纪律**：不采集姓名/邮箱/IP 原文；`slug` 可公开，`article_id` 仅内部；埋点失败静默，不影响页面；提供 `navigator.sendBeacon` 兜底。

### 9.3 指标与目标（建议，待运营确认）

| 指标 | 定义 | 90 天目标（建议） |
|---|---|---|
| 月发布量 | 已发布文章数 | ≥ 12 篇（约每周 3 篇） |
| 月阅读量 | 详情页 PV | 1,500–3,000 |
| 完读率 | 阅读 75%+ / 详情 UV | ≥ 35% |
| 首页模块 CTR | 模块点击 / 模块曝光 | ≥ 8% |
| 新闻→平台 CTA CTR | CTA 点击 / 详情 UV | ≥ 5% |
| 搜索成功率 | 有结果搜索 / 总搜索 | ≥ 80% |
| RSS 订阅 | 抓取/订阅数 | 基线，不设硬目标 |
| 审核时效 | 提交→发布中位数 | ≤ 2 个工作日 |
| 纠错时效 | 发现→更正 | ≤ 24 小时 |

### 9.4 内容运营规范

**发稿节奏**：

- MVP 试运营：每周 2–3 篇，至少 1 篇 `product` 或 `regulation`；不凑数，宁可 2 篇。
- 稳定期：每周 3 篇；重大版本/法规当日发；活动提前 2 周、事后 3 天内复盘。
- 排期：每周一选题会，周三/周五发布；避免周五晚发重大公告。
- 节假日：提前准备 1 篇“维护/服务安排”；不空窗。

**选题原则**：

- 与客户决策相关：版本、合规、数据、方法、合作。
- 可核验：数字有来源、日期、口径；不编造客户名/效果。
- 不追热点：与业务无关的流量新闻不发。
- 不重复：先搜站内，已有则更新旧文并改 `updated_at`，不新发。

**写作规范**：

- 标题 ≤24 个中文字符；不用“震惊/必看/重磅”等标题党；不用绝对化疗效。
- 导语 1–2 句，回答“谁、什么、何时、为什么重要”。
- 正文结构：背景 → 事实/变化 → 影响 → 行动/链接；H2/H3 清晰。
- 每篇至少 1 个站内链接、1 个来源；外部来源给链接。
- 数字带单位、口径、时间；不确定的写“约/据…”。
- 涉及客户：需客户书面同意；匿名化；不披露配方机密。
- AI 辅助：在文末披露“本文使用 AI 辅助整理，经人工审核”。

**图片规范**：

| 用途 | 尺寸 | 格式 | 大小 | 要求 |
|---|---|---|---|---|
| 封面 | 1600×900（16:9） | WebP/JPEG | ≤300KB | 主体居中，安全区；另生成 1200×630 OG |
| 内文图 | 宽 ≤1200 | WebP | ≤250KB | 不拉伸；alt 必填 |
| 图集 | 同上 | WebP | 单张 ≤300KB | 最多 12 张；图注/版权 |
| 作者头像 | 200×200 | WebP | ≤50KB | 可选 |

- 禁止：网络图片直接引用、带水印的竞品图、未授权的客户现场图、可识别人脸（除非授权）、AI 生成的写实人物/虚假数据图。
- 必须：`alt`、`credit`、`license_type`；第三方图保存授权凭证；AI 图注明“AI 生成示意图”。

**免责声明/合规提示**：

- 所有新闻页脚注：`本文为莱茵分子官方信息，不构成医疗建议、诊断或治疗依据；涉及法规的内容不构成法律意见，具体以官方原文及专业顾问意见为准。`
- 涉及功效/健康：使用“现有研究表明可能……”“有助于……”等限定语；禁止“治疗/治愈/替代药物/无副作用”。
- 涉及法规：标注法规名称、生效日期、适用范围；注明“非法律意见”。
- 涉及前瞻性信息（融资/合作/路线图）：加“前瞻性陈述，实际结果可能不同”。
- 转载：注明来源、作者、授权；保留原文链接；不修改原意。
- 隐私：不披露个人信息、客户名单、未公开配方；图片人物需授权。

### 9.5 发布前检查清单（DoD）

- [ ] 中文标题/副标题/摘要/正文完整；无错别字；事实与数字有来源。
- [ ] 分类正确；标签 ≤5；至少 1 个站内链接。
- [ ] 封面 16:9、alt、credit、license；图集 alt/图注齐全。
- [ ] SEO title/description/og 完整；slug 唯一；canonical 自指。
- [ ] 免责声明类型正确；无绝对化疗效/法律意见。
- [ ] 作者/编辑/审核人明确；发布日期/更新时间正确。
- [ ] 移动端预览通过；无横向滚动；表格可滚。
- [ ] 审核人通过；无未处理驳回意见。
- [ ] 发布后检查列表/RSS/sitemap/分享卡；24 小时内复查。

---

## 10. 风险与依赖

| # | 风险 | 影响 | 可能性 | 缓解 | 负责人 |
|---|---|---|---|---|---|
| R-01 | 健康/功效表述违规（广告法、食品安全法） | 高：处罚、信任损失 | 中 | 禁用词表、法务审核、免责声明、只引用有依据的研究、不做疗效承诺 | 内容 + 法务 |
| R-02 | 图片版权/肖像权 | 高：索赔、下架 | 中 | 只用自有/委托/授权图；`license_type` 必填；保存授权；AI 图披露 | 设计 + 法务 |
| R-03 | 审核时效不足 | 中：发布延迟、栏目停更 | 高 | 2 个工作日 SLA、备份审核人、紧急通道、选题提前 | 内容负责人 |
| R-04 | 缓存/静态产物不一致 | 中：旧文/下线文仍可见 | 中 | 短 TTL（60/300s）、发布/下线主动失效、sitemap/RSS 同步、SW 不缓存 HTML | 前端 + 运维 |
| R-05 | CSR 导致 AI 爬虫看不到新闻 | 高：GEO 失效 | 高 | MVP 先 meta+sitemap+RSS；P1 发布期静态快照；决策 D-02 | 前端 + 架构 |
| R-06 | 多语言质量/德文法律措辞 | 中：品牌/合规风险 | 中 | 人工审校、术语表、法务抽检；未审不发布 | 内容 + 法务 |
| R-07 | 新增 EDITOR 角色影响现有权限 | 中：越权/漏权 | 低 | 不改 DB 枚举类型（varchar）；补前端枚举；权限测试；默认不授予 | 后端 + 安全 |
| R-08 | 与 `/stories`、`/innovation`、`/data` 内容重复 | 中：SEO 内耗、用户困惑 | 中 | 编辑去重规则、canonical、交叉链接、选题会 | 内容 |
| R-09 | 静态 sitemap 无法覆盖动态新闻 | 中：收录慢 | 高 | 动态 `/sitemap-news.xml` + robots；nginx 代理 | 后端 + 运维 |
| R-10 | 图片上传安全（SVG/EXIF/大文件） | 中：XSS/存储 | 中 | 魔数校验、白名单、禁 SVG、重编码、大小限制、EXIF 清理 | 后端 + 安全 |
| R-11 | 定时发布多实例重复 | 中：重复发布/重复通知 | 低 | `FOR UPDATE SKIP LOCKED` + 幂等 + advisory lock | 后端 |
| R-12 | 阅读量写放大/刷量 | 低：性能/数据失真 | 中 | 异步计数、去重、不公开展示、限流 | 后端 |
| R-13 | 埋点隐私合规 | 中：合规风险 | 中 | 不采 PII、IP hash、告知、可关闭 | 前端 + 法务 |
| R-14 | 首页导航溢出 | 中：可用性/品牌 | 中 | 移除宣传页、1024 实测、必要时折叠精选、自动化视觉回归 | 前端 + 设计 |
| R-15 | 依赖邮件服务（P1） | 低：订阅不可用 | 中 | MVP 只做 RSS；P1 再选 ESP | 运营 |

**外部依赖**：

- 法务：免责声明模板、法规解读审阅、图片/客户授权模板。
- 设计：新闻列表/详情视觉规范、封面模板、空态/错误态、OG 图模板。
- 运维：nginx 动态 sitemap/RSS 代理、缓存策略、静态快照（若做）。
- 内容：编辑/审核人员、选题会、翻译资源。
- 数据：埋点接入现有分析系统（若无，先落库/日志，P1 建看板）。

---

## 11. 待确认决策点（建议拍板）

| ID | 决策点 | 选项 | 建议 | 影响 | 需要谁拍板 |
|---|---|---|---|---|---|
| D-01 | 分类是否固定 5 类 | 5 类 / 6 类（维护公告独立）/ 自由分类 | 5 类，维护公告归 `events` | 导航/筛选/SEO | 产品 + 内容 |
| D-02 | 新闻详情是否要求“不执行 JS 的爬虫可读” | MVP 只做 CSR+meta / MVP 加快照 / 推到 P1 | 先 CSR+meta+sitemap+RSS；若 GEO 是硬指标，则 MVP 加快照（+2–3 人周） | 发布链路、nginx、构建 | 产品 + 架构 |
| D-03 | 搜索范围 | 标题+摘要 / 加正文 / 全文检索服务 | 标题+摘要+正文 `ILIKE`；量大再升级 | 性能/体验 | 产品 + 后端 |
| D-04 | 邮件订阅是否进 MVP | 进 / 不进 | 不进；MVP 只 RSS | 合规/运营人力 | 产品 + 运营 |
| D-05 | 分类三语用列还是翻译表 | 三语列 / 翻译表 | 三语列（仅 5 类） | 模型复杂度 | 后端 |
| D-06 | 正文渲染信任模型 | 后端 HTML + CSP / 前端 Markdown 渲染 | 后端消毒 HTML + CSP + XSS 测试 | 安全/包体 | 安全 + 前端 |
| D-07 | 审核/发布是否三权分立 | 审核可发 / 审核+管理员发 | 审核可发；管理员可否决 | 流程速度/风控 | 内容 + 法务 |
| D-08 | 顶栏是否移除「宣传页」 | 移除 / 保留并折叠精选 | 移除，移到页脚 | 导航宽度/转化 | 产品 + 市场 |
| D-09 | 是否公开阅读量 | 公开 / 不公开 / 只显示“热门” | 不公开精确值；热门按阅读量但标注 | 内容导向/信任 | 产品 |
| D-10 | 英/德栏目名 | Rhein News / Newsroom / Aktuelles | 英文 `Rhein News`；德文 `Rhein News`（品牌一致） | 品牌/本地化 | 品牌 + 本地化 |
| D-11 | 详情 URL 是否带日期 | 带 / 不带 | 不带 | SEO/长期引用 | 产品 + SEO |
| D-12 | 译文过期是否 `noindex` | 保留索引+提示 / `noindex` | 法规类 `noindex`，一般类保留+提示 | SEO/合规 | 内容 + 法务 |
| D-13 | 是否允许转载 | 允许（授权）/ 不允许 | 允许但需授权+来源+不全文 | 内容供给/版权 | 法务 + 内容 |

> 最终交付时建议只让业务方拍 **D-02、D-04、D-06、D-07、D-08** 这 5 个；其余按本文推荐执行即可（D-10 栏目名可交品牌/本地化团队定）。

---

## 12. 附录

### 12.1 代码依据（只读核实）

| 主题 | 路径:行 |
|---|---|
| 首页 section 路由表 | `frontend/src/App.tsx:326-332` |
| section 路由注册 | `frontend/src/App.tsx:476-491` |
| 首页/多语言首页路由 | `frontend/src/App.tsx:503-518` |
| 导航硬编码 | `frontend/src/pages/home/HomeChrome.tsx:154-160` |
| 桌面/移动导航 | `frontend/src/pages/home/HomeChrome.tsx:190-201`、`:237-260` |
| 首页结构 | `frontend/src/pages/home/HomePage.tsx:288-340` |
| StoriesPage 范式 | `frontend/src/pages/StoriesPage.tsx:7-18` |
| SEO canonical/hreflang | `frontend/src/pages/home/HomeSEO.tsx:25`、`:70-79` |
| localePath 白名单 | `frontend/src/i18n/localePath.ts:28-38` |
| 语言前缀权威 | `frontend/src/i18n/localePrefixes.ts:19-30` |
| 导航 i18n | `frontend/src/i18n/zh-CN/pages/home.ts:10-25` |
| 页脚导航 | `frontend/src/constants/footerNav.ts:45-64` |
| BaseModel | `backend/app/models/base.py:23-43` |
| 鉴权依赖 | `backend/app/api/deps.py:50-54`、`:177-226`、`:229-275` |
| 角色枚举 | `backend/app/models/enums.py:6-11` |
| 现有 articles 示例 | `backend/app/api/articles.py:17-58` |
| articles 注册 | `backend/app/main.py:958-964` |
| 上传安全 | `backend/app/api/attachments.py:77-140` |
| 定时循环 | `backend/app/main.py:331-352` |
| 路由自动发现 | `backend/app/api/router_registry.py:145-243` |
| 公开只读 router | `backend/app/api/public/__init__.py:16-20` |
| 静态 sitemap | `frontend/public/sitemap.xml` |
| robots | `frontend/public/robots.txt:1-3` |
| nginx 预渲染 | `deploy/nginx/nginx.conf:54-99` |
| 首页快照 | `frontend/package.json:8`、`docs/adr/ADR-047-首页GEO预渲染架构决策.md` |

### 12.2 免责声明模板

**中文（默认）**：

> 本文为莱茵分子官方信息，不构成医疗建议、诊断或治疗依据。涉及功效的内容仅用于研发交流，具体以产品标签、法规要求及专业顾问意见为准。文中数据与引用以标注日期为准；如有更新，以最新版本为准。

**英文**：

> This article is official information from Rhein Molekül. It is not medical advice, diagnosis, or treatment guidance. Any efficacy-related content is for research communication only; refer to product labels, applicable regulations, and professional advice. Data and citations are current as of the date shown; the latest version prevails.

**德文**：

> Dieser Beitrag ist eine offizielle Information von Rhein Molekül. Er stellt keine medizinische Beratung, Diagnose oder Behandlungsempfehlung dar. Aussagen zu Wirkungen dienen ausschließlich der Forschungsinformation; maßgeblich sind Produktkennzeichnung, geltende Vorschriften und professionelle Beratung. Daten und Quellen gelten zum angegebenen Datum; die jeweils aktuelle Fassung ist maßgeblich.

### 12.3 与现有 `/api/v1/articles` 的关系

- 不复用、不改造、不合并。该接口是内存示例数据（3 条健康知识），与新闻的数据库、权限、SEO、工作流完全不同。
- 建议在 P1 将其标记为 deprecated 或从 OpenAPI 隐藏，避免前端/外部误用；若未来要做“健康科普”，另立栏目与医学审核流程。

### 12.4 开放问题（评审时补充）

- 新闻栏目是否需要独立品牌视觉（栏目 logo/色带）？
- 是否需要在工作台首页（`/dashboard`）也放一条“平台公告”？建议只放 `product/events` 两类，且不混入公开新闻流。
- 是否需要英文/德文 RSS 的邮件订阅桥接（P1）？
- 是否需要与微信公众号/领英的人工同步 SOP（P2）？
- 法务是否要求每篇法规解读都留“审阅人+审阅日期”公开字段？

---

**文档结束**
