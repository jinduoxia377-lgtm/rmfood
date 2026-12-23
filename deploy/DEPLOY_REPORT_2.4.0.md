# 部署报告 · v2.4.0

| 项 | 值 |
|:---|:---|
| 发布版本 | **2.3.0 → 2.4.0**（MINOR） |
| 发布提交 | `4a781c09` release: v2.4.0 — 肽物质级国际法规参考域 + HTTPS 上线 + 新闻修复 |
| 目标环境 | 106.12.20.131（百度云 2C4G / Ubuntu 24.04 / Docker Compose） |
| 部署根目录 | `/opt/rmfood`，compose 项目 `deploy`，网络 `rmfood-net` |
| 数据库 schema | `20261222_000007` → **`20261223_000008`** |
| 部署时间 | 2026-12-23 23:03–23:33（Asia/Shanghai） |
| 结论 | 成功。4 容器 healthy，`/health` 返回 `2.4.0`，端到端验证 `ALL_GREEN`（RESULT_FAIL=0） |

---

## 一、本次上线内容

### 新增：肽物质级国际法规参考域

两张只读参考表（迁移 `20261223_000008`）：

| 表 | 列数 | 说明 |
|:---|:---|:---|
| `peptide_substances` | 11 | 物质级目录：code / 中英名 / 品类 / 同义词 / 源蛋白 / 典型分子量 / content_hash |
| `peptide_regulatory_entries` | 17 | 物质 × 辖区 × 监管路径的状态行，每行带 `official_url` 与 `evidence_quote` |

索引 7 个（`ix_peptide_substances_category`、`ix_peptide_entries_{substance,jurisdiction,route}`、
`pk_*`、`uq_peptide_entry_scope`）。

与既有 `international_regulatory_records` 的分工：后者是**法规条文级**（一条法规一条记录），
前者是**物质级**（回答「某肽在欧盟/美国/日本分别是什么监管状态」）。两者均为只读参考，
不参与配方合规判定。

### 新增：国际法规快照补真实数据

- `eu.json`：`records` 0 → **7**（新型食品 2015/2283、健康声称 1924/2006 与 432/2012、
  补充剂 2002/46、传统草药 2001/83、拒绝授权 2012/379、新型食品状态咨询 2018/456）
- `fda_gras.json`：`records` 0 → **2**（GRN 21、GRN 1171）

### 新增：前端与 GEO

证据等级计量（`EvidenceTierGauge` + `evidenceTier.ts`）、`PageSEO` / `site.ts`、
首页 `KpiSnapshotNote` 与 `OrvitVisual` 首屏视觉、`huangqiCaseRelations` 黄芪案例关系、
24 张新增肽目录 webp（12 物质 × 2 尺寸）。

### 修复

- 新闻译文 slug 长度上限（v1.3.4）：`stem[:70]` 可能截在连字符上，而 `is_valid_slug`
  不允许以连字符结尾 → 新增 `_truncate_slug()` 折叠并 strip。
- 机器翻译恢复（v1.3.3）：换 Key + 新增 `Settings.llm_http_proxy` / `LLM_HTTP_PROXY`
  （默认空即直连，避免全局 `trust_env` 把内网调用一起改道）。
- `ResearchPipelineSection.onTabKeyDown` 标注的是全局 DOM `KeyboardEvent`，而 React 传
  合成事件 → tsc `TS2345`；改用 `ReactKeyboardEvent<HTMLButtonElement>`。

---

## 二、重要前置发现：HTTPS 已由今天早先的会话上线

本次开始前生产已是 **HTTPS 形态**，不是上一轮报告的纯 HTTP：

| 事实 | 证据 |
|:---|:---|
| 证书已签发 | `deploy/certs/fullchain.pem`，Let's Encrypt，`CN=rmfood.cn`，有效期 2026-12-23 → **2027-03-23** |
| nginx 已监听 443 | 容器内 `0.0.0.0:443 LISTEN`，compose 端口 `0.0.0.0:443->443/tcp` |
| HTTP 全量 301 | `http://rmfood.cn/` → `https://rmfood.cn/`，HSTS `max-age=300` |
| 公网 443 正常 | `https://rmfood.cn/` → 200 |

这些改动（`deploy/nginx/nginx.conf` +164 行、compose 挂载 `certs/` 与 `acme-webroot/`、
`Dockerfile.deploy` EXPOSE 80 443、`issue_cert.sh` / `enable_https.sh` / `verify_geo.sh`）
在 12-23 14:35–14:48 已上机，`rmfood-web` 镜像当日 14:48 重建过一次。

**因此本次没有重传 deploy 配置**，改为逐文件核对 MD5：

| 文件 | 本地 | 服务器 | 结论 |
|:---|:---|:---|:---|
| `Dockerfile.deploy` | `8d5c01cb…` | `8d5c01cb…` | 一致 |
| `docker-compose.deploy.yml` | `92dab55c…` | `92dab55c…` | 一致 |
| `nginx/nginx.conf` | `0bcbe492…` | `0bcbe492…` | 一致 |
| `scripts/sync_robots_sitemap.sh` | `fd20da4b…` | `fd20da4b…` | 一致 |
| `deploy.sh` | `af4e827e…` | `f2ec0987…` | **不一致**（运维辅助脚本，不参与运行栈，未同步） |
| `frontend/public/llms-full.txt` | 4122 B | 4122 B | 一致 |

---

## 三、数据库迁移

`20261222_000007 → 20261223_000008`，单 revision、单 head、可 downgrade。

内容：新建 `peptide_substances` 与 `peptide_regulatory_entries` 两表 + 7 个索引。
两表在迁移时均为空表，无回填、无表重写、无 `DROP`。

**执行顺序**：先迁移、后切容器。新后端代码启动时会 import `peptide_regulation` 模型，
表不存在不会导致启动失败，但 API 一查就 500。

实测：`UPGRADE_EXIT=0`，`AFTER=20261223_000008`，`HEAD_OK=1`，
`peptide_substances_cols=11`、`peptide_regulatory_entries_cols=17`。

---

## 四、部署步骤

| # | 步骤 | 结果 |
|:---|:---|:---|
| 1 | 生产快照 | `backups/rmfood_db_20261223_230302.sql.gz`（8.4 MB / 160 表，gzip 校验通过）；镜像打标 `rollback-2.4.0-20261223_230302`；配置 + 证书 + `.env` 备份到 `backups/deploy_20261223_230302/`（`chmod 700`） |
| 2 | 上传 | 包 14.4 MB / 2296 条目，MD5 `047f56b989ef602d2ef3fa283236451f`（上传后远端复核一致） |
| 3 | 替换 | 只替换 `backend/{app,alembic,alembic.ini,scripts}` 与 `frontend/dist`；`data/`、`conf/`、`ml_artifacts/` 未变未重传 |
| 4 | 重建镜像 | `rmfood-backend:408cc2052c9f`、`rmfood-web:12220c064662`。日志 271 行，前端层因 `COPY frontend/` 失效需重跑 npm 层，故耗时明显长于上轮的 233 秒 |
| 5 | 迁移 | 1 个 revision → `20261223_000008` |
| 6 | 切换 | 新镜像内导入自检 `routes=1629 version=2.4.0`，通过后 `up -d --force-recreate`；冷启动 120 秒双双 healthy |
| 7 | 数据入库 | 见下节 |
| 8 | 验证 | `ALL_GREEN`，`RESULT_FAIL=0` |

---

## 五、参考数据入库

### 遇到的坑：CSRF 双提交

首次入库两个 `POST /sync` 均返回 `403 {"detail":"CSRF token missing"}`。
`security_middleware` 的 CSRF 中间件校验 `X-CSRF-Token` 头与 `csrf_token` cookie 一致，
且**登录成功会轮换 `csrf_token`**（防会话固定）。所以顺序必须是：

1. `GET /api/v1/agent/csrf-token` 播种 cookie
2. `POST /api/v1/auth/login`（会轮换 token）
3. 从 cookie jar 重新读取轮换后的 `csrf_token`
4. 带 `X-CSRF-Token` 头调用 `POST /sync`

### 结果

| 项 | 入库前 | 入库后 |
|:---|:---|:---|
| `peptide_substances` | 0 | **27** |
| `peptide_regulatory_entries` | 0 | **81** |
| `international_regulatory_records` 总量 | 159 | **163** |
| `eu` | 5 | **7**（新增 EU-2012-379、EU-2018-456） |
| `fda_gras` | 0 | **2**（GRN-21、GRN-1171） |
| `jfsa` / `us_fda` / `jp_mhlw` / `codex` | 146 / 3 / 3 / 2 | 不变 |

同步接口返回：肽监管 `{"substances":27,"entries":81,"source_version":"2026-12-23"}`；
国际法规 `duration_seconds=15.23`，`total_written=163`，`errors={}`。

肽监管分布：品类 `plant 12 / collagen 4 / dairy 3 / medicinal_homology 3 / aquatic 3 / egg 1 / other 1`；
辖区 `jp 38 / eu 23 / us 20`；路径 `functional_claims 27 / gras 19 / novel_food 16 / food_medicinal 11 / health_claim 8`。

---

## 六、上线验证（`RESULT_FAIL=0`）

| 项 | 结果 |
|:---|:---|
| `/health` | `{"status":"healthy","version":"2.4.0"}` |
| 容器 | backend / web / postgres / redis 全部 healthy |
| 前端入口 | `/assets/index-DBltWSR7.js` |
| 页脚版本串 | `env-DwnsfdDF.js` 内 `version:"2.4.0"`，经 nginx 实测可取 |
| 页面路由 | `/`、`/landing`、`/news`、`/en/news`、`/de/news`、`/peptide-catalog`、`/peptide-catalog/regulation`、`/regulations/international`、`/cases` 全部 200 |
| GEO 入口 | `/llms.txt` 200 `text/plain; charset=utf-8` 2141B；`/llms-full.txt` 200 4122B；`/robots.txt` 200；`/sitemap.xml` 200 `text/xml` |
| 新功能 API | `/api/v1/peptide-regulations/{stats,}`、`/api/v1/international-regulations/stats`、`/api/v1/formulas/cases/stats`、`/api/v1/health` 全部 200 |
| schema | `20261223_000008` |
| HTTPS | `http://` → 301 `https://rmfood.cn/`；`strict-transport-security: max-age=300` |
| 后端日志 | 无 traceback / `UndefinedColumn` / `ModuleNotFound` / critical |

---

## 七、回滚方案

`/opt/rmfood/_rollback_2.4.0.sh`，用法 `bash _rollback_2.4.0.sh 20261223_230302 [--with-schema]`。

| 资产 | 位置 |
|:---|:---|
| 数据库全量备份 | `backups/rmfood_db_20261223_230302.sql.gz`（8.4 MB / 160 表） |
| 2.3.0 镜像 | `rmfood-{backend,web}:rollback-2.4.0-20261223_230302` |
| 被覆盖代码与产物 | `backups/code_20261223_2303xx/`（app / alembic / scripts / dist 四个 tar.gz） |
| 配置 + 证书 + `.env` | `backups/deploy_20261223_230302/`（`chmod 700`） |

脚本默认**不降 schema**：`000008` 只新增两张只读表，2.3.0 代码不认识它们也不会出错，
先回代码 + 镜像即可恢复服务；确认要彻底回退表结构时才加 `--with-schema`。
库回灌命令（会覆盖 2.4.0 之后的所有写入）已在脚本末尾打印。

---

## 八、遗留问题

| 级别 | 问题 | 说明 |
|:---|:---|:---|
| 待确认 | `efsa` 源仍为 0 条 | 同步返回 `efsa: 0`，`errors` 为空，属「空快照是合法状态」；未做进一步核查 |
| P1 | 机器翻译依赖生产 `.env` 的 Key | 本轮未改动 `deploy/.env`；Key 与代理（`LLM_HTTP_PROXY`）是否在生产可用未在本轮验证 |
| P1 | `Pillow` 仍未在 `requirements.txt` 声明 | 沿用上轮结论：靠 chromadb 传递依赖提供，补声明需重建 pip 层 |
| P2 | `deploy.sh` 本地与服务器不一致 | 运维辅助脚本，不参与运行栈，本轮未同步 |
| P2 | 构建耗时上升 | 前端层失效导致 `npm ci` 重跑；后续可考虑把 `frontend/package-lock.json` 单列 COPY 以保留该层缓存 |
| — | 工作区仍有 212 个根目录审计产物未跟踪 | `audit-*.png`、`_jp_*.html`、`.chrome-*`、`.tmp_*`、`_work/` 等，本轮按不提交处理，未清理 |

---

## 九、发布门禁

| 门禁 | 结果 |
|:---|:---|
| ruff（24 个暂存 `.py`） | 通过（修 4 处 import 排序/未用 import，修 1 处 `grAS_records` → `gras_records` 的 N806/F821） |
| `tsc --noEmit` | 通过，0 诊断（修复 1 处 `TS2345` 后） |
| `ui-guard` | 0 处违规 |
| 版本一致性（8 承载点） | 全部 `2.4.0`，双写清单一致 |
| 后端 `compileall` | 通过 |
| 后端导入自检 | 本地 `routes=1630 version=2.4.0`；容器内 `routes=1629 version=2.4.0` |
| alembic head | `20261223_000008`，唯一 head |
| 前端构建 | 退出码 0，`dist/assets` 282 文件，`dist/peptides` 156 个 webp，dist 24.2 MB，无 `2.3.0` 残留 |
| 打包内容核对 | 含 `20261223_000008`、`peptide_regulation` 13 个文件、`peptides.json`、156 个 webp |
