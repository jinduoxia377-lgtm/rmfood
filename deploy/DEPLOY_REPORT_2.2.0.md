# RMFOOD 平台 2.2.0 生产部署报告

- **部署时间**：2026-12-22 00:18 – 02:06（Asia/Shanghai）
- **生产服务器**：106.12.20.131（Baidu Cloud，Ubuntu 24.04，2C4G）
- **版本变更**：2.1.0 → **2.2.0**
- **前端入口**：`index-CrD36ErK.js`（269 个 assets）
- **数据库 schema**：`20261202_000000` → **`20261221_000002`**（4 个迁移）
- **部署方式**：本地构建产物打包（70.9MB）→ SFTP 上传 → 服务器 `docker compose build` → 显式迁移 → `up -d`

---

## 一、上线内容

| 模块 | 内容 |
|:-----|:-----|
| 莱茵新闻（Rhein News） | 6 张新表（分类/标签/文章/翻译/版本/关联）、公开面匿名投影、GEO 字段（直接答案/要点/FAQ/引用/实体/目标查询）、管理端 EDITOR/REVIEWER/ADMIN 状态机 |
| 配方深度分析 | `formulas` 表补 4 个分析 JSON 列（稳定性/风味/兼容性/效果曲线），修复 save 后静默丢数据 |
| 数据同步 | 放宽 `data_snapshots` 历史行 NOT NULL，修复 TCMSP/DFBP 快照写入 100% 失败 |
| 协作意向 | 意向队列 CSV 导出 + 新询价站内通知 |
| 安全 | 新增 `outbound_guard` SSRF 校验（先解析后校验 + 主机白名单）、`/uploads` 媒体代理加固、CSRF 收紧 PATCH |
| 前端 | 肽目录 v2（字典/家族/公开序列）、新闻前端（多语言 + GEO 面板 + Markdown 编辑器）、首页新闻模块、RHINE loader、语言切换 |

---

## 二、部署过程中发现并修复的问题

### 1. 【P0 生产阻断】新代码依赖未声明 → `ModuleNotFoundError: No module named 'jwt'`

- **现象**：切换后后端崩溃循环，`/health` 404，生产中断。
- **根因**：`backend/app/services/news_service.py:28` 使用 `import jwt`（PyJWT），而 `backend/requirements.txt` 只声明了 `python-jose`（其导入名是 `jose`，不是 `jwt`）。本地 venv 恰好装了 PyJWT，因此本地导入通过、镜像缺失。
- **处置**：`requirements.txt` 补 `PyJWT==2.15.0` 并重建后端镜像。
- **衍生排查**：对 `backend/app` 全量 AST 导入扫描，与镜像内可导入模块做差集，确认 28 个缺失模块中**只有 `jwt` 是无 try/except 保护的模块级导入**，其余均为既有可选依赖。

### 2. 【P0 静默故障】启动脚本吞掉迁移失败

- **现象**：`deploy/scripts/start.sh:39` 原为 `alembic upgrade head 2>&1 || echo "警告"`，`set -e` 被抵消。回滚验证时旧镜像因不认识新版本号迁移失败，脚本仅打印警告后继续 `exec uvicorn`，后端在旧 schema 上对外服务（本次实测复现）。
- **处置**：改为迁移失败即 `exit 1`，容器退出而非静默降级。

### 3. 【工程问题】BuildKit 会话故障导致构建卡死

- **现象**：`docker compose build` 挂起 20+ 分钟无输出；`journalctl -u docker` 反复出现 `session healthcheck failed fatally: Unavailable: connection error: only one connection allowed`，BuildKit 内容目录 1.4G 无增长。
- **处置**：终止卡死构建，改用传统构建器（`DOCKER_BUILDKIT=0`）完成构建。代价是不复用 BuildKit 缓存（完整重装 apt 107MB + pip 全部依赖，耗时约 50 分钟）。
- **建议**：后续为 pip 增加 BuildKit cache mount（`--mount=type=cache,target=/root/.cache/pip`），可把重复构建从 ~50 分钟压到几分钟。

### 4. 后端冷启动耗时约 6 分钟

- **现象**：首次以 2.1.0 镜像启动时 CPU 100%、内存接近 2G 上限持续约 6 分钟（worker 打开 `chromadb_v2/chroma.sqlite3`，读写约 107MB）。healthcheck `start_period` 仅 60s，期间显示 unhealthy。
- **建议**：将 compose healthcheck `start_period` 提高到 300s，避免冷启动被误判为不健康；或把 RAG 索引加载改为懒加载。

---

## 三、服务中断窗口（如实记录）

| 时间 | 事件 |
|:-----|:-----|
| 00:40:20 | 以缺 `jwt` 的新镜像 `up -d`，后端进入崩溃循环 |
| 00:40 – 01:03 | **生产 API 不可用约 23 分钟**（前端仍可打开，新闻接口 404） |
| 01:03:44 | 回滚至 2.1.0 后端镜像，`/health` 恢复 200 |
| 01:04 – 01:58 | 重建含 PyJWT 的后端镜像（BuildKit 卡死后改用传统构建器） |
| 02:04:30 | 切换至 2.2.0 后端，90 秒内 healthy |

> 说明：中断期间前端已是 2.2.0 产物，属「新前端 + 旧后端」混合态；页面可访问，新闻相关接口返回 404。

---

## 四、上线验证结果

| 检查项 | 结果 |
|:-------|:-----|
| `/health` 版本 | ✅ `version: 2.2.0`（外网 `http://106.12.20.131/health` 同样返回 2.2.0） |
| 容器状态 | ✅ backend / web / postgres / redis 全部 healthy |
| 页面路由 | ✅ `/` `/landing` `/news` `/en/news` `/de/news` `/robots.txt` `/sitemap.xml` `/sitemap-news.xml` `/news/rss.xml` 全 200 |
| 前端入口 | ✅ 服务端返回 `index-CrD36ErK.js`，资源本身 200 |
| 公开新闻 API | ✅ `/api/v1/public/news`、`/categories`、`/tags`、`sitemap.xml`、`rss.xml` 全 200 |
| 管理端新闻 API | ✅ 携带 admin token `/api/v1/admin/news` → 200 |
| 登录链路 | ✅ `POST /api/v1/auth/login` → 200（320 字符 token），`/auth/me` → 200 |
| 协作意向 API | ✅ `/api/v1/collaboration/inquiries` → 401（未认证，符合预期） |
| uploads 媒体 | ✅ `/uploads/products/peptides/人参低聚肽粉_1x1.webp` → 200（本次补齐 news/products 两个媒体目录） |
| 数据库 schema | ✅ `alembic_version = 20261221_000002`；`news_*` 表 6 张；`formulas` 4 个分析列齐备；`news_articles` 6 个 `geo_*` 列齐备 |
| 后端日志 | ✅ 无 traceback / ModuleNotFound / UndefinedColumn / 500 |

---

## 五、回滚预案（已验证可用）

**回滚资产**（均保留在服务器 `/opt/rmfood`）：

| 资产 | 位置 |
|:-----|:-----|
| 数据库全量备份 | `backups/rmfood_db_20261222.sql.gz`（8.3MB，gzip 校验通过，152 张表） |
| 代码树备份 | `backend.backup_pre_2.2.0_20261222/`（108MB） |
| 部署配置备份 | `backups/deploy_20261222/`（compose / Dockerfile / start.sh / nginx / env.production） |
| 旧镜像 | `rmfood-backend:rollback-pre-deploy-20261222`、`rmfood-web:rollback-pre-deploy-20261222` |

**回滚命令**（已写入 `_rollback_2.2.0.sh`）：

```bash
# 1) 降级 schema（4 个迁移逐级回退，均支持 downgrade）
docker compose run --rm -T --no-deps backend bash -c "cd /app && alembic downgrade 20261202_000000"

# 2) 恢复代码与配置
rm -rf backend && mv backend.backup_pre_2.2.0_20261222 backend

# 3) 恢复镜像并重启
docker tag rmfood-backend:rollback-pre-deploy-20261222 rmfood-backend:latest
docker compose up -d
```

**兜底**：若 schema 回退异常，直接以 `backups/rmfood_db_20261222.sql.gz` 恢复数据库（4 个迁移均为可空加列/建空表，无数据回填，风险低）。

---

## 六、遗留事项

1. **未提交的本地改动**：`backend/requirements.txt`（补 PyJWT）与 `deploy/scripts/start.sh`（迁移守卫）已随包上线，但仓库未提交——`pre-commit` 的 ruff 与无障碍护栏拦截了提交（涉及未跟踪脚本的既有风格问题）。建议单独修复后提交，否则下次从仓库重建会再次缺 PyJWT。
2. **`data_snapshots` 迁移为安全 no-op**：审计曾担心生产表缺 `table_name/record_id/snapshot_data` 三列，实测三列存在且已可空，迁移顺利通过。
3. **`AI_ALLOWED_OUTBOUND_HOSTS` 未配置**：默认仅放行 provider 预设域名（含 `api.deepseek.com`），当前生产 `OPENAI_BASE_URL=https://api.deepseek.com` 不受影响；但用户在 UI 配置**自定义 base_url** 将被 400 拒绝。如需支持自定义网关，需在 `deploy/.env` 增加该变量。
4. **新闻表当前为空**：`news_*` 为新建空表，需运营侧录入内容后前端才有数据。
5. **冷启动时间**：建议调高 healthcheck `start_period` 至 300s，并考虑 pip cache mount。

---

## 七、部署指纹

| 项 | 值 |
|:---|:---|
| 本地 git HEAD | `fffe7f21f74f9609c27f1d7da2dd15d1a792d9a1`（分支 `deploy-20261121`） |
| 工作区改动 | 269 文件，+15959 / −5564（含本次两个修复） |
| 上传包 MD5 | `0b935c4d6d5cf783d80602a39c1c6fa7`（本地与服务器一致） |
| 前端入口 | `index-CrD36ErK.js` |
| 后端镜像 | `rmfood-backend:latest`（1.92GB，2026-12-22 01:58 构建） |
