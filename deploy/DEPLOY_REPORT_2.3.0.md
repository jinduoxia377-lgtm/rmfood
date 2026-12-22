# 部署报告 · v2.3.0

| 项 | 值 |
|:---|:---|
| 发布版本 | **2.2.0 → 2.3.0** |
| 发布提交 | `fdb5a25e` release: v2.3.0 — 国际法规参考域 + 肽目录图片 + 新闻机器翻译元数据 |
| 目标环境 | 106.12.20.131（百度云 2C4G / Ubuntu 24.04 / Docker Compose） |
| 部署根目录 | `/opt/rmfood`，compose 项目 `deploy`，网络 `rmfood-net` |
| 数据库 schema | `20261221_000002` → **`20261222_000007`** |
| 部署时间 | 2026-12-22 19:26–19:52（Asia/Shanghai） |
| 结论 | 成功。4 个容器全部 healthy，`/health` 返回 `2.3.0`，旗舰案例已入库并公开可见 |

---

## 一、本次上线内容

| 功能 | 说明 |
|:---|:---|
| 国际法规参考域（ADR-049） | 只读参考域：模型 / Schema / 路由 / 服务 + 5 个数据源适配器（FDA GRAS、EFSA、JFSA、CODEX、US FDA）。`POST /sync` 幂等。前端 `InternationalRegulationPanel` + 三语 i18n。 |
| 肽目录图片 | `peptide_catalog_image` 元数据表（只存路径 / 来源 / sha256，不存二进制）+ 128 张 webp（1×1 与 4×3 各 64）随前端产物下发。 |
| 新闻机器翻译元数据 | `news_article_translations` 新增 5 个 `mt_*` 列，支持「机器生成 → 人工审校」状态机，未审校译文禁止发布。 |
| 版本号展示修复 | 页脚由长期错显的 `v2.1.0` 修正为随版本走。 |

### 版本号错显的根因

页脚读 `envConfig.app.version`，该值来自 `frontend/.env` 的 `VITE_APP_VERSION`。
该文件被 `frontend/.gitignore` 忽略，且**不在** `version:bump` 的 8 个承载点同步范围内，
自 2.2.0 起一直停在 `2.1.0`，而 `/health` 读的是镜像内 `backend/app/version.py`（2.2.0）——
两者脱钩，页脚与健康检查各说各话。

修法（两层，缺一不可）：

1. `frontend/vite.config.ts` 在构建期从**仓库根 `package.json`** 注入
   `define: { 'import.meta.env.VITE_APP_VERSION': JSON.stringify(PKG_VERSION) }`。
   注意 `__dirname` 是 `frontend/`，所以根清单必须写成 `'../package.json'`。
2. `frontend/src/config/env.ts` 去掉可选链：`import.meta.env?.VITE_APP_VERSION`
   中的 `?.` 会让 Vite 的 `define` 字面量替换**失效**，从而静默回落到 `'1.0.0'` 或 `.env` 旧值。
   这是"改了配置却不生效"的真正成因，比 `.env` 本身更隐蔽。

> 构建产物里还有 1 处 `2.1.0`，是 `themeStore.ts:553` 的**主题导出格式版本**，与产品版本无关，
> 被 `ThemeImport.test.ts:211` 断言锁定，不应改动。

---

## 二、数据库迁移

`20261221_000002 → 20261222_000007`，5 个 revision **线性串联、单 head、全部可 downgrade**。

| revision | 内容 | 风险 |
|:---|:---|:---|
| `20261222_000003` | 译文 MT 元数据（5 个可空列） | 加列，元数据级 |
| `20261222_000004` | 建 `peptide_catalog_images` | 新空表 + 普通索引 |
| `20261222_000005` | 建 `international_regulatory_records` | 新空表 + 普通索引 |
| `20261222_000006` | 国际法规有界文本列加宽 | varchar 加宽，PG 元数据级，不重写表 |
| `20261222_000007` | 加 `topic` 列（NOT NULL + 常量默认） | PG11+ fast default，且建列时表为空 |

无表重写、无回填、无 `DROP`/`TRUNCATE`、无「NOT NULL 且无默认」。

**执行方式**：逐 revision 显式 `alembic upgrade <REV>`，任一失败即中止，不依赖 `start.sh` 的自动升级。
实测 5 个 revision 全部 `UPGRADE_EXIT=0`，迁移后 `AFTER=20261222_000007`。

**顺序不可调换**：新代码在 `news_service.py`、`news_admin_service.py` 里模块级读写 `mt_*` 列，
schema 未就绪时公开新闻详情与译文列表会直接 `UndefinedColumn` 500。因此先迁移、后切换容器。

---

## 三、部署步骤与耗时

| # | 步骤 | 结果 |
|:---|:---|:---|
| 0 | 生产只读前置核对 | `news_article_translations` 无 `mt_*` 列（正常基线）；`formulas` id 范围 3..1743；`organizations` 仅 3、10 |
| 1 | 全量备份 | `backups/rmfood_db_20261222_192641.sql.gz`（8.3 MB，gzip 校验通过，158 表）；镜像打标 `rollback-2.3.0-20261222_192641`；配置备份到 `backups/deploy_20261222_192641/` |
| 2 | 上传与替换 | 包 13.3 MB / 2241 条目，MD5 `5a7ccf197cdf2fdf9dbf9f4388568e14`（上传后远端复核一致）。只替换 `backend/{app,alembic,alembic.ini,scripts}` 与 `frontend/dist`；`data/`、`conf/`、`ml_artifacts/` 未变，未重传 |
| 3 | 构建镜像 | **233 秒**。`requirements.txt` 未变，legacy builder 命中昨日缓存（对比 2.2.0 的 ~50 分钟）。产物 `rmfood-backend:58c7f8fbd5f4`、`rmfood-web:844fe76262f7` |
| 4 | 迁移 | 5 个 revision 全部成功 → `20261222_000007` |
| 5 | 切换 | 新镜像内先做导入自检（`routes=1625 version=2.3.0`），通过后 `up -d --force-recreate backend web`；冷启动 120 秒后双双 healthy |
| 6 | 验证 | 见下表 |
| 7 | 旗舰案例入库 | 案例 id=13 |

> 为什么用 legacy builder：BuildKit 在本机反复报
> `session healthcheck failed fatally: Unavailable: connection error: only one connection allowed`。
> `DOCKER_BUILDKIT=0 COMPOSE_DOCKER_CLI_BUILD=0` 可稳定复用缓存。

---

## 四、上线验证

| 项 | 结果 |
|:---|:---|
| `/health` | `{"status":"healthy","version":"2.3.0"}` |
| 容器 | backend / web / postgres / redis **全部 healthy** |
| 前端入口 | `/assets/index-BjJopJ11.js` → 200 |
| 页脚版本串 | `env-GakqrTxO.js` 内 `version:"2.3.0"`，经 nginx 实测可取到 |
| 页面路由 | `/`、`/landing`、`/news`、`/en/news`、`/de/news`、`/peptide-catalog`、`/regulations/international`、`/sitemap.xml`、`/sitemap-news.xml`、`/news/rss.xml` 全部 **200** |
| 国际法规 API | `/`、`/stats`、`/sources` 均 **200**（`/stats` 返回 `total:0`，库空属预期） |
| 案例 API | `/api/v1/formulas/cases` 200，`/stats` 返回 `total:13` |
| 登录链路 | `POST /api/v1/auth/login` → 200，返回 access_token |
| 肽图片 | `/peptides/<中文名>_1x1.webp` 经 URL 编码 → **200**（容器内 4690 B，nginx 用户） |
| 后端日志 | 无 traceback / `UndefinedColumn` / `ModuleNotFound` / critical |
| schema | `20261222_000007` |

> 验证时两处「假失败」已排除：
> ① 直接 curl 未编码的中文+空格路径返回 403/000，编码后 200——是 curl 用法问题，不是 nginx 拦截；
> ② `/api/v1/peptide-catalog-images` 404 属正常，图片是静态文件、没有该 API，表也不承担展示职责。

---

## 五、旗舰案例入库

用户口径：**只补旗舰案例**，保留生产既有 12 条经典案例（四君子汤…银翘散）。

### 结果

| 项 | 值 |
|:---|:---|
| 案例 id | **13**（原 12 条 → 13 条） |
| 标题 | 枸杞桑椹决明明目饮——用眼过度·肝血不足型眼干视疲劳循证配方（旗舰案例） |
| 分类 / 标签 | 清肝明目 / 7 个标签 |
| `is_featured` | `true` |
| `organization_id` | **`NULL`**（公开可见，理由见下） |
| 正文长度 | 3051 字符 |
| 关联公式 | id=1744「枸杞桑椹决明明目饮」，`status=published` |
| 成分 | 6 味，`formula_ingredients` 6 行（益智仁 18g / 大豆 15g / 丝瓜络 9g / 草豆蔻 9g / 白扁豆 6g / 马齿苋 3g） |
| 机制 / 安全 | `ai_recommendations`、`safety_check` 均已写入；`composition` 含 6 成分 + 8 工艺步骤 |

### 与仓库脚本的三处必要差异

仓库的 `backend/scripts/seed_flagship_case.py` 是**照开发库写死的**，直接在生产跑会失败或写脏数据：

1. **DSN** 原为 `postgresql://postgres:password@localhost:5432/rmfood`，生产账号是 `rmfood`、库在 compose 网络的 `postgres` 主机。
2. **公式** 原为 `UPDATE ... WHERE id=1744`，但生产 `formulas` 的 id 范围是 3..1743 —— `UPDATE` 会**静默命中 0 行**，直到 `formula_ingredients` 外键插入才失败，现场极难判断根因。改为「按名查找，不存在则创建」。
3. **组织** 原为 `ORG_ID=1601`，生产 `organizations` 只有 3 和 10，1601 是开发库残留。
   而 `formula_cases._build_base_query` 对登录用户按
   `organization_id = 当前 org OR organization_id IS NULL` 过滤 ——
   既有 12 条案例挂在 1601 下，对**任何登录用户都不可见**（既有数据缺陷，本次未动）。
   旗舰案例因此取 `NULL`：匿名访客不加 org 过滤、登录用户命中 `IS NULL`，两种视角都可见。

> 上述三处已同步修正回仓库脚本（读 `RMFOOD_DSN` / `DATABASE_URL`、按名创建公式、
> 案例 org 取 NULL），使仓库脚本与生产实际行为一致，避免下次重建再踩。

---

## 六、回滚方案

回滚点齐备，三样都在：

| 资产 | 位置 |
|:---|:---|
| 数据库全量备份 | `/opt/rmfood/backups/rmfood_db_20261222_192641.sql.gz`（8.3 MB / 158 表） |
| 2.2.0 镜像 | `rmfood-backend:rollback-2.3.0-20261222_192641`、`rmfood-web:rollback-2.3.0-20261222_192641` |
| 被覆盖的代码与产物 | `/opt/rmfood/backups/code_20261222_194012/`（app / alembic / scripts / dist 四个 tar.gz） |
| 配置 | `/opt/rmfood/backups/deploy_20261222_192641/` |

回滚顺序：先回代码与镜像（`up -d` 用回滚 tag），再视情况降 schema。
`20261222_000006` 的 downgrade 会缩窄 varchar，若已有超长值会被 PG 拒绝；
`000003` / `000007` 的 downgrade 会删列 —— 数据不可恢复，降 schema 前务必确认。

---

## 七、遗留问题（不影响本次上线）

| 级别 | 问题 | 说明 |
|:---|:---|:---|
| P1 | 机器翻译上线即 503 | 生产 `deploy/.env` 的 `OPENAI_API_KEY` 为空。`news_mt_service` 在 `llm_service.is_available` 为假时抛 `MT_UNAVAILABLE`。填入 Key 后即可用（`OPENAI_BASE_URL=https://api.deepseek.com`、`LLM_MODEL=deepseek-chat` 已配）。 |
| P1 | `Pillow` 未在 `requirements.txt` 声明 | 当前靠 chromadb 传递依赖提供（镜像内实测 12.3.0），且 `app/utils/news_image.py` 早已模块级 `from PIL import ...`。一旦 chromadb 被裁掉就是第二个 PyJWT 事故。补声明需重建 pip 层。 |
| P1 | `/sync` 仅校验登录、`/sources` 每次实时探测 | 任意登录用户可触发外网抓取；`/sources` 3 个 live 源最坏约 15s，前端面板挂载即调用。建议加管理员权限 / 限流 / 60s 缓存。 |
| P1 | `peptide_catalog_images` 是空表且无运行时读者 | 图片展示走静态文件，不依赖该表。要填充需 `reports/peptides/images/entries.json`（被 `.dockerignore` 排除）与 uploads 卷，本次按「只建表」处理。 |
| P2 | 索引名漂移 | 迁移建 `uq_peptide_catalog_images_code`，模型是 `unique=True, index=True`，按命名约定应为 `ix_...`，未来 autogenerate 会误报 drop/create。 |
| P2 | 国际法规数据为空 | `seed/fda_gras.json`、`seed/efsa.json` 的 `records` 为 0；首次 `POST /sync` 后 FDA GRAS / EFSA 两源仍是空（空快照是合法状态）。 |
| P2 | 8 张未被引用的 webp | `peptide-catalog.json` 引用 120 个，磁盘 128 个，0 缺失、8 个多余（牦牛骨髓肽粉 / 藜麦米低聚肽粉 / 鲜牛骨胶原蛋白肽粉 / 黄芪肽粉 各 2 张）。 |
| P2 | MT 超时与 nginx 边界重合 | `news_mt_service` 120s == nginx `proxy_read_timeout 120s`，慢请求可能先 504 而后端仍在跑。 |

---

## 八、构建期已知告警（既有，非本次引入）

- `Some chunks are larger than 500 kB`：`PeptideStructureAnalyzer` 1125.82 kB、`peptide-i18n` 988.32 kB。
- 3 条 `[INEFFECTIVE_DYNAMIC_IMPORT]`：`src/api/searchNew.ts`、`FormulaPanel.tsx`、`userProfileService.ts`。
- 后端导入 1 条 `pkg_resources is deprecated`（jieba `_compat.py`）。
- 容器启动日志 `[Static] 药材图片目录不存在: /data/106FAM，跳过挂载`。

---

## 九、发布门禁

| 门禁 | 结果 |
|:---|:---|
| ruff（44 个暂存 `.py`） | 通过（修 3 处 import 排序 / 未用 import，删 1 处未用变量） |
| `tsc --noEmit` | 通过，0 诊断，161.0s |
| `ui-guard` | 0 处违规 |
| 版本一致性（8 个承载点） | 全部 `2.3.0`，双写清单一致 |
| 后端 `compileall` | 通过 |
| 后端导入自检 | `routes 1631`（本地）/ `1625`（容器），`version 2.3.0` |
| alembic head | `20261222_000007`，唯一 head |
| 前端构建 | 退出码 0，360.2s，`dist/assets` 270 文件，`dist/peptides` 128 个 webp / 1,672,400 B |

> 本地 `routes` 与容器内相差 6，来自按环境开关的模块（如本地 dev-only 路由），非本次引入。
