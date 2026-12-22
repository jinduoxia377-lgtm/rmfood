# RMFOOD 项目框架树状图

> **项目**：RMFOOD 智能配方设计平台（药食同源功能性食品 AI 配方研发平台）
> **版本**：2.1.0（权威源 `package.json`，ADR-038）
> **盘点日期**：2026-12-21
> **盘点方式**：4 名分析员并行只读扫描 + README 权威口径交叉核对，逐目录实测
> **口径说明**：本文数量为**当前磁盘实测**（含版本库跟踪文件）。README「项目规模实测」统计于 2026-10-28，其后代码有新增，故个别数字略有差异，差异处已在正文标注。

---

## 0. 阅读指引

| 章节 | 回答什么问题 |
|:---|:---|
| [§1 系统全景](#1-系统全景) | 一图看懂这个平台由哪几块组成、怎么串起来 |
| [§2 仓库顶层树](#2-仓库顶层树) | 仓库根目录每个文件夹是干什么的 |
| [§3 后端框架树](#3-后端框架树backend) | FastAPI 后端的分层、依赖方向、业务域 |
| [§4 前端框架树](#4-前端框架树frontend) | React 前端的入口链路、路由域、组件域 |
| [§5 小程序框架树](#5-小程序框架树miniprogram) | 微信小程序的页面、分包、组件、工具层 |
| [§6 AI 能力层与数据层](#6-ai-能力层与数据层) | AI 服务怎么组织、知识从哪来、数据怎么流 |
| [§7 工程与部署框架树](#7-工程与部署框架树) | 镜像、编排、网关、CI/CD、可观测性 |
| [§8 治理体系](#8-治理与安全体系) | ADR 决策体系与 7 层安全 |
| [§9 待确认项](#9-待确认与风险清单) | 盘点中发现的口径差异与风险点 |

---

## 1. 系统全景

### 1.1 分层全景图

```mermaid
flowchart TB
    subgraph CLIENT["① 交付端"]
        direction LR
        W["Web 前端<br/>React 19 · Vite 8 · TS 5.7"]
        M["微信小程序<br/>原生 · 32 组件 · 3 分包"]
    end

    subgraph EDGE["② 接入层"]
        direction LR
        CF["Cloudflare Tunnel<br/>rmfood.agnet.ltd"]
        NGX["Nginx<br/>/ · /api · /ws · /uploads"]
    end

    subgraph APP["③ 后端应用 · FastAPI 0.115 / Python 3.12"]
        direction TB
        API["api 接口层<br/>REST · WebSocket · SSE"]
        APPF["application 应用门面<br/>mobile_facade · rag_service"]
        DOM["domain 领域层<br/>实体 + Port 端口"]
        INF["infrastructure 适配器<br/>事件总线 · 缓存 · 搜索"]
        SVC["services 业务服务<br/>34 子包 / 20+ 业务域"]
        CORE["core 共享内核<br/>12 组横切能力"]
        MDL["models ORM (65) + schemas DTO (21)"]
        CQ["cqrs 事件与查询"]
    end

    subgraph AI["④ AI 能力层"]
        direction LR
        LLM["LLM Provider<br/>DeepSeek · OpenAI · 本地"]
        RAG["RAG<br/>向量 + BM25 + RRF + 精排"]
        ALG["算法库<br/>GA · NSGA-3 · MOEA-D · MCTS · LP"]
        KG["知识图谱<br/>PageRank · Louvain · k-core"]
        FACT["事实引擎<br/>确定性指标计算"]
    end

    subgraph STORE["⑤ 数据与基础设施"]
        direction LR
        PG[("PostgreSQL 16<br/>105 迁移")]
        RD[("Redis 7<br/>缓存 / 队列")]
        CH[("ChromaDB<br/>向量检索")]
        N4[("Neo4j<br/>可选")]
        ES[("Elasticsearch<br/>可选")]
    end

    CLIENT --> EDGE --> APP
    APP --> AI
    APP --> STORE
    AI --> STORE
```

### 1.2 分层职责速查

| 层 | 位置 | 职责 | 关键约束 |
|:---|:---|:---|:---|
| 交付端 | `frontend/` `miniprogram/` | 用户界面与交互 | 只通过 REST / WS / SSE 访问后端 |
| 接入层 | `docker/nginx/` `deploy/nginx/` `conf/nginx.conf` | TLS、静态资源、路径分流 | 生产入口走 Cloudflare Tunnel |
| 接口层 | `backend/app/api/` | 入参校验、鉴权依赖、路由编排 | 不含业务逻辑 |
| 业务层 | `backend/app/services/` | 领域计算与编排 | 可依赖 models / core |
| 领域层 | `backend/app/domain/` | 实体 + Port 抽象 | 理论零外部依赖（ADR-001 渐进落地） |
| 适配层 | `backend/app/infrastructure/` | Port 的技术实现 | 可依赖 domain / models |
| 共享内核 | `backend/app/core/` | 配置、DB、安全、可观测 | **不得反向依赖** api/services（`.importlinter`） |
| AI 层 | `backend/app/services/ai*` `core/ai_infra/` | LLM、RAG、算法、Agent | 统一走 Provider 抽象 + 熔断降级 |

### 1.3 一次典型请求的链路

```text
浏览器 / 小程序
   └─ Nginx (80/443)
        └─ FastAPI 中间件链
             请求 → analytics_response_time → audit → error_handler
                  → rate_limiter → CORS → security_middleware
                  → encoding → error_alert → health_check → 路由
                   └─ api/*.py  校验 + 鉴权依赖
                        └─ services/*  业务编排
                             ├─ domain (Port) → infrastructure (适配器)
                             ├─ models / schemas  持久化
                             └─ core/*  缓存 / 限流 / 审计 / 指标
                                  └─ PostgreSQL / Redis / ChromaDB
```

---

## 2. 仓库顶层树

```text
D:\RMFOODFP\
│
├── frontend/                    # ① Web 前端（React 19 / Vite 8 / TS 5.7）主交付
├── miniprogram/                 # ② 微信小程序（原生框架 + Apple 设计语言组件）
├── backend/                     # ③ FastAPI 后端（Python 3.12，890 端点）
│
├── docs/                        # ④ 文档资产（约 587 篇）
│   ├── adr/                     #    ★ 架构决策记录 001–048（权威索引 index.md）
│   ├── release/                 #    发布流程：总览 / CHECKLIST / ROLLBACK
│   ├── deployment/              #    部署指南 / 检查清单 / 局域网部署
│   ├── ai/ algorithms/ api/     #    AI 与算法、接口契约
│   ├── design/ marketing/ news/ #    设计规范、营销、新闻
│   ├── ops/ security/ tests/    #    运维、安全、测试
│   ├── reviews/ plans/ reports/ #    代码审查 / 实施计划 / 审计报告
│   └── 中国普通配方设计思路/ 营养成分表公式算法/ 食源性多肽原材料COA/  # 领域专题
│
├── data/                        # ⑤ 数据资产（知识库 / 图谱 / 向量库）
│   ├── ancient_books/           #    42 部中医古籍原文
│   ├── TCMSP/ SymMap/ CFAM/     #    中药系统药理 / 症状-草药 / 药食同源清单
│   ├── rmchm/ RMCHM_IMAGES/     #    中药材同源分析数据与图片
│   ├── chromadb*/ chroma_db*/   #    ChromaDB 向量库实例
│   └── synergy/ 106FAM/         #    协同系数 / 药食同源图片
├── models/                      #    模型权重（PepINVENT：best_generator.pt）
├── openfoodfacts/               #    Open Food Facts 全量产品 CSV（157MB）
├── tcmsp_data/                  #    TCMSP 原始抓取与批处理数据
├── fastembed_cache/             #    bge-small-zh-v1.5 本地嵌入模型缓存
│
├── docker/                      # ⑥ 容器运行时配置
│   ├── nginx/                   #    局域网 / TLS 反向代理配置
│   ├── prometheus/ rules/       #    指标采集与告警规则
│   ├── grafana/ provisioning/   #    仪表盘与数据源自动装配
│   ├── loki/ promtail/ tempo/   #    日志聚合 / 日志采集 / 分布式追踪
│   └── alertmanager/ dev/       #    告警路由 / 开发态编排
├── deploy/                      # ⑦ 生产一键部署（真实生产入口）
│   ├── deploy.sh                #    Ubuntu 24.04 / 2C4G 一键脚本
│   ├── docker-compose.deploy.yml#    生产编排（资源限额 + 健康检查）
│   ├── Dockerfile.deploy        #    预构建产物镜像
│   └── nginx/ scripts/          #    反代配置 / 启动脚本（迁移 + 启服务）
├── certs/                       #    TLS 证书（agnet.ltd）
├── conf/                        #    主机侧 nginx 配置 + LLM 提示词
│
├── scripts/                     # ⑧ 项目级工程脚本
│   ├── version/                 #    ★ 版本治理（bump / check / sources + 测试）
│   ├── setup-hooks.mjs          #    Husky 钩子接线（postinstall 自动执行）
│   ├── qc-ratchet.mjs           #    print/console 棘轮（只减不增）
│   └── qc-baseline.json         #    棘轮基线
├── tools/                       #    一次性诊断与提交辅助脚本
│
├── tests/                       # ⑨ 根级 pytest 测试集（unit / e2e / security / performance）
├── e2e-evidence/                #    端到端证据：截图 + 导出产物
├── tests-reports/               #    htmlcov + coverage.xml + 测试结果
├── .github/workflows/           # ⑩ CI/CD：ci-cd.yml（11 Job）+ security-scan.yml
├── .husky/                      #    提交门禁 pre-commit / pre-push
├── .devcontainer/               #    开发容器（含 postgres16 + redis7）
├── .codegraph/ .design-review/  #    代码图谱索引 / 设计审计产物
│
├── Dockerfile                   # 主镜像（4 阶段多阶段构建）
├── Dockerfile.optimized         # 2C4G 优化版（1 worker）
├── Dockerfile.backend-only      # 前后端分离：仅后端
├── Dockerfile.frontend-only     # 前后端分离：仅前端
├── docker-compose.yml           # 开发编排（PG/Redis/backend/frontend/nginx/监控）
├── .dockerignore .env.example   # 构建忽略 / 环境变量模板
│
├── start.ps1 stop.ps1           # ★ Windows 一键启停（非 Docker 推荐路径）
├── 启动项目.cmd 停止项目.cmd      #    双击包装器
├── install.sh                   #    Linux root 一键安装
├── kill_ports.ps1               #    释放 3000 / 8000
├── pytest.ini                   #    pytest 配置（asyncio_mode=auto）
├── package.json                 # ★ 版本权威源 + hooks / qc / version 脚本
├── CHANGELOG.md                 #    Keep a Changelog + SemVer
├── DESIGN.md                    #    主题系统开发规范 v2.0
├── CLAUDE.md                    #    AI 协作规范
└── README.md                    #    项目总览（规模 / 架构 / 门禁 / 安全 / 发布）
```

> **卫生提示**：仓库根目录另有大量历史审计报告（`THEME_*.md` 系列 100+ 篇）、
> 临时诊断脚本（`check_*.py` / `test_*.py` / `verify_*.py`）与截图 PNG，
> 属历史产物，**不构成框架组成部分**，建议后续统一归档至 `docs/reports/`。

---

## 3. 后端框架树（`backend/`）

### 3.1 目录树

```text
backend/
├── app/                                # ★ FastAPI 应用主体（783 个 .py）
│   │
│   ├── main.py                         # 应用工厂 create_app() + lifespan + 路由总装配
│   ├── version.py                      # 平台版本常量（单一事实源之一，ADR-038）
│   │
│   ├── api/                            # ── 接口层 ──
│   │   ├── __init__.py                 # api_router：9 个核心路由立即挂载 + 延迟路由表
│   │   ├── deps.py                     # 认证 / DB Session / 角色权限依赖
│   │   ├── router_registry.py          # 自动发现注册（关键立即 / 其余延迟）
│   │   ├── api_version.py              # /api/v1 版本元数据与中间件
│   │   ├── *.py   (64)                 # 顶层领域路由：auth users formulas experiments
│   │   │                               #   ai chat databases knowledge_base search
│   │   │                               #   dashboard workflows notifications websocket
│   │   │                               #   organizations teams integrations sync admin
│   │   │                               #   audit terminology whitelist + 肽模块 7 个
│   │   ├── v1/    (44)                 # 企业级扩展路由：agent bot group batches doe
│   │   │                               #   kg report document import compliance label
│   │   │                               #   stability metrics usage quota tenant version
│   │   │                               #   plugin mcp fact_engine explainability
│   │   ├── ai_modules/ (16)            # AI 子路由，共享 prefix=/ai
│   │   ├── db_modules/ (16)            # 数据检索子路由，共享 prefix=/databases
│   │   └── public/                     # 公开只读投影：news / peptide_catalog（禁写）
│   │
│   ├── domain/                         # ── 领域层（零外部依赖）──
│   │   ├── agents.py bots.py           # Agent / Bot 领域实体
│   │   ├── knowledge.py sensory.py     # 知识 / 感官评价
│   │   ├── mobile.py digital_twin.py   # 移动端 / 数字孪生
│   │   ├── rag.py registration.py      # RAG / 注册
│   │   ├── *_ports.py                  # Port 端口接口（6 个）
│   │   ├── events/formula_events.py    # 配方领域事件
│   │   └── models/formula_model.py     # 遗留 ORM 模型（违反零依赖，待确认）
│   │
│   ├── application/                    # ── 应用层（用例编排）──
│   │   ├── mobile_facade.py            # 移动端门面（注入 MobileServicePort）
│   │   └── rag_service.py              # 已标 DEPRECATED（线上版在 services/ai/rag）
│   │
│   ├── infrastructure/                 # ── 适配器层（Port 实现）──
│   │   ├── agents_impl.py bots_impl.py # Agent / Bot 适配器
│   │   ├── event_bus.py                # 进程内事件总线
│   │   ├── microservice_event_bus.py   # 微服务事件总线
│   │   ├── cache.py search_service.py  # 缓存 / 搜索适配器
│   │   ├── mobile_service.py           # 移动端服务实现
│   │   ├── rag_impl.py                 # 已标 DEPRECATED
│   │   └── herb_knowledge_adapters.py  # 药材知识 / 注册引擎 / 感官引擎
│   │
│   ├── services/                       # ── 业务服务层（34 子包 + 顶层服务）──
│   │   ├── ai/             (139)       # LLM 编排 / Agent / RAG / 算法 / 模型 / 安全
│   │   ├── formula/        ( 42)       # 配方引擎：协同 / 相容 / 风味 / 稳定性 / 七步
│   │   ├── data_sources/   ( 27)       # TCMSP / DFBP / OFF / 图服务 / 法规 / 采集
│   │   ├── ai_models/      ( 25)       # 神经网络 / MCTS / 退火 / 梯度 / PepInvent
│   │   ├── peptide_analyzer/(14)       # 肽活性 / 安全预测 / ML 训练 / 数据源
│   │   ├── import_engine/  ( 12)       # 导入适配器 / 映射器 / Celery
│   │   ├── search/         ( 11)       # BM25 / 混合 / 向量 / ES / 中文 NLP
│   │   ├── openfoodfacts/  (  9)       # OFF 客户端 / 加载 / 本地化 / 同步追踪
│   │   ├── peptide_analysis_v2/( 7)    # 特征抽取 / 预处理 / UniProt
│   │   ├── batch/ sync/    (6 / 6)     # 批次溯源 ｜ 同步协议 / 冲突 / Diff
│   │   ├── kg/             (  5)       # 图引擎 / 图查询 / 推理 Agent
│   │   ├── report/ compliance/         # 报告 ｜ 合规 ｜ 营养 ｜ 实验解析
│   │   │   nutrition/ experiment/ (4 each)
│   │   ├── doe/ fact_engine/           # 试验设计 ｜ 确定性事实引擎
│   │   ├── label_check/ label_generator/  # 配料表核查 / 标签生成
│   │   ├── multi_tenant/ team/         # 租户隔离 ｜ 团队协作
│   │   ├── notification/ analytics/    # 通知 ｜ 行为分析
│   │   ├── auth/ auth_service/         # 认证
│   │   ├── ml/ tasks/ version/         # 推荐训练 ｜ 异步任务 ｜ 版本
│   │   ├── mcp_server/ plugin_registry/# MCP 服务 ｜ 插件注册
│   │   ├── document_extractor/         # 文档抽取
│   │   ├── food_search/ fact_engine/   # 食品搜索
│   │   └── *.py   (57)                 # 横跨业务的服务：llm_service / whitelist 等
│   │
│   ├── core/                           # ── 共享内核（12 组横切能力，99 模块）──
│   │   ├── config.py                   # Pydantic Settings 单例（DB/Redis/JWT/CORS）
│   │   ├── database/                   # Base / Session / 连接池 / 索引 / init_db
│   │   ├── security/                   # JWT / Crypto / TOTP / 上传 / SQL 注入 / TLS
│   │   ├── rbac/                       # 角色-权限矩阵 + 权限生命周期
│   │   ├── middleware/                 # 审计 / 异常 / 健康检查 / 限流 / 编码
│   │   ├── observability/              # 日志 / Prometheus 指标 / Tracing / 领域事件
│   │   ├── performance/                # 多级缓存 / 批处理 / 任务队列 / 韧性
│   │   ├── realtime/                   # WebSocket 管理 / 协同编辑 / 通知中心
│   │   ├── workflow/                   # DAG 调度器 / 执行器协议
│   │   ├── multi_tenant/               # 租户解析 / 隔离策略 / 配额
│   │   ├── compliance/                 # GDPR / 备份恢复 / CDC / 迁移审计
│   │   ├── api_framework/              # 响应契约 / 分页 / 版本 / 懒加载
│   │   ├── ai_infra/                   # 模型管理 / AI 限流 / AI 异常
│   │   ├── distributed/                # Ray 集群 / Redis 客户端
│   │   └── analytics_reports/          # 分析引擎 / 异常检测 / 报表调度
│   │
│   ├── models/       (65)              # SQLAlchemy ORM
│   ├── schemas/      (21)              # Pydantic DTO
│   ├── cqrs/                           # 查询服务 + 事件处理器（handlers/ queries/）
│   ├── factories/                      # 适配器工厂注册表（按环境选实现）
│   ├── middleware/                     # 遗留脱敏中间件（与 core 版并存，待确认）
│   ├── websockets/                     # 遗留团队通知 WS Handler
│   ├── mcp_server/                     # 零依赖 stdio MCP Server + 只读工具集
│   ├── utils/                          # 认证 / 验证码 / 加密 / 邮件 / 文件安全
│   ├── data/                           # 运行时导入 CSV 与 mock 数据
│   ├── static/docs/                    # 静态文档资源
│   └── tests/                          # 应用内测试（api / unit / integration / e2e）
│
├── alembic/                            # ★ 迁移链：env.py + versions/（105 个 .py）
├── migrations/                         # 手写 SQL 数据补丁 / 一次性导入
├── tests/                              # pytest 主测试集（unit / integration / api / security）
├── conf/prompts/                       # LLM 提示词单一事实源（default.yaml）
├── config/                             # 遗留 PepINVENT 配置（引用缺失模块，待确认）
├── deploy/                             # k8s 4 个清单 + docker-compose-dev
├── scripts/                            # 数据治理 / 回填 / 诊断 / 导入脚本
├── requirements/                       # 分层依赖：base / db / api / ml / prod / dev
├── services/import_engine/             # 顶层残留空壳（待确认）
├── .env.example .env.production.example .env.rag.example
├── alembic.ini pyproject.toml pytest.ini .importlinter
├── Dockerfile.backend Dockerfile.rag   # 生产镜像（多阶段）
└── start_backend.ps1 start.bat         # 本地启动脚本
```

### 3.2 分层与依赖方向

```mermaid
flowchart TB
    API["api 接口层<br/>HTTP / WS / SSE"]
    APP["application 应用层<br/>用例编排"]
    DOM["domain 领域层<br/>实体 + Port"]
    INF["infrastructure 适配器<br/>Port 实现"]
    SVC["services 业务服务<br/>领域计算"]
    CORE["core 共享内核"]
    MDL["models / schemas"]

    API --> APP
    API --> SVC
    APP --> DOM
    INF -.->|实现| DOM
    INF --> MDL
    SVC --> MDL
    SVC --> CORE
    API --> CORE
    INF --> CORE
    DOM -.->|零外部依赖| CORE
```

| 依赖契约 | 规则 | 载体 |
|:---|:---|:---|
| 契约 1 | `core/` 不得反向依赖 `api/` `services/` `models/` | `.importlinter` |
| 契约 2 | `domain/` 零外部依赖（纯 Python） | 代码审查 + `.importlinter` |
| 契约 3 | `models/` 不得引用 `services/` `api/` | `.importlinter` |
| 契约 4 | `api/` 不承载业务逻辑，只做校验与编排 | 代码审查 |

> ⚠️ **ADR-001（六边形架构重构）状态为「⏸️ 已暂停」**，当前为**渐进式落地**：
> 17 个领域端口 + 16 个适配器已存在，但多数业务仍走 `api → services → models` 主链路。
> 已知偏差：`domain/models/formula_model.py` 仍 import SQLAlchemy；
> `app/middleware/`、`app/websockets/` 与 `core/middleware`、`core/realtime` 存在并行实现。

### 3.3 业务域 → 代码位置 映射

| # | 业务域 | 服务目录 | 关键路由前缀 | 前端对应页 |
|:-:|:---|:---|:---|:---|
| 1 | **配方研发与优化**（核心域） | `services/formula` | `/api/v1/formulas` `/ai/generate*` | `/formulas/*` |
| 2 | **AI 智能与 Agent**（核心域） | `services/ai` `ai_models` `core/ai_infra` | `/api/v1/ai` `/agent` | `/ai` `/agent` |
| 3 | 实验与 DOE | `services/experiment` `doe` | `/api/v1/experiments` `/doe` | `/experiments` `/doe` |
| 4 | 肽分析与设计 | `peptide_analyzer` `peptide_analysis_v2` | `/api/v1/peptides` `/ai/peptide` | `/peptide-structure` |
| 5 | 知识图谱与知识库 | `services/kg` `data_sources` | `/api/v1/kg` `/rag` | `/databases` |
| 6 | 营养与标签 | `nutrition` `label_generator` `label_check` | `/api/v1/labels` `/label-check` | `/labels` `/label-check` |
| 7 | 合规与安全 | `services/compliance` `core/compliance` | `/api/v1/compliance` | `/compliance` `/regulations` |
| 8 | 事实引擎与报告 | `fact_engine` `report` | `/api/v1/facts` `/reports` | `/academic-report` |
| 9 | 数据导入与外部源 | `import_engine` `openfoodfacts` `data_sources` | `/api/v1/imports` `/databases` | `/databases` |
| 10 | 搜索 | `services/search` `food_search` | `/api/v1/search` | `/search` |
| 11 | 云同步 | `services/sync` | `/api/v1/sync` | `/settings` |
| 12 | 团队 / 通知 / 实时 | `team` `notification` `core/realtime` | `/api/v1/teams` `/ws` | `/notifications` |
| 13 | 多租户与组织 | `services/multi_tenant` `core/multi_tenant` | `/api/v1/tenant` `/organizations` | `/organizations` |
| 14 | 分析与报表 | `core/analytics_reports` `analytics` | `/api/v1/analytics` `/dashboard` | `/analytics` `/dashboard` |
| 15 | 认证 / 用户 / 权限 | `auth` `auth_service` `core/rbac` | `/api/v1/auth` `/users` | `/login` `/users` |
| 16 | 批记录与样品 | `services/batch` | `/api/v1/batches` `/samples` | `/batches` |
| 17 | MCP 与插件 | `mcp_server` `plugin_registry` | `/api/v1/mcp` `/plugins` | — |
| 18 | 新闻与内容 | `news_service` `news_admin_service` | `/api/v1/public/news` | `/news` `/content/news` |
| 19 | 企业级集成 | `api/enterprise.py` | `/api/v1/enterprise` `/integrations` | `/integrations` |
| 20 | 订阅计费 | — | `/api/v1/billing` | `/billing` |

### 3.4 路由注册三阶段

```text
main.py::create_app()
  ├─ ① api/__init__.py  → api_router 立即挂载 9 个核心路由
  │      auth · oauth2_auth · users · formulas · databases
  │      knowledge_graph · homepage · collaboration · news_admin
  ├─ ② lifespan 启动   → register_lazy_routers()
  │      加载 _LAZY_ROUTER_MODULES（ingredients · peptides · workflows · admin
  │      · search · chat · rag_router … 约 30 个）
  └─ ③ router_registry.register_all()
        自动扫描 api/*.py 与 api/v1/*.py；关键 12 个立即，其余延迟
```

> 前缀去重：`formula_integration`、`herb_food`、`search_analytics`、`file_generator`
> 自带完整 `/api/v1` 前缀，`main.py::_eff_api_prefix()` 避免重复叠加。

### 3.5 中间件链与生命周期

```text
请求 → analytics_response_time → audit_middleware → error_handler(全局异常)
     → rate_limiter(滑动窗口) → CORS → security_middleware(安全头)
     → encoding(UTF-8 强制) → error_alert → health_check → 路由
```

| 阶段 | 操作 | 模块 |
|:---|:---|:---|
| 启动 | 日志初始化 + 版本打印 | `core/observability/logging_config` |
| 启动 | 数据库初始化（建表 / 种子） | `core/database/init_db` |
| 启动 | CDC 变更捕获监听 | `core/compliance/cdc_listener` |
| 启动 | 缓存服务初始化 | `core/performance/cache_system` |
| 启动 | WebSocket 连接管理器 | `core/realtime/websocket_manager` |
| 启动 | 延迟注册非关键路由 | `api/register_lazy_routers` |
| 关闭 | CDC / WebSocket / 缓存有序关闭 | — |

---

## 4. 前端框架树（`frontend/`）

### 4.1 目录树

```text
frontend/
├── index.html                      # 主应用外壳（含首屏主题预置内联脚本）
├── landing.html                    # 营销落地页独立入口
├── package.json                    # 依赖 + 30+ 构建/守卫/测试脚本
├── vite.config.ts                  # 主构建：@ 别名 / :3000 / /api 代理 / manualChunks
├── vite.landing.config.ts          # 落地页专用构建（outDir=dist-landing）
├── vitest.config.ts                # jsdom 单测 + v8 覆盖率阈值（70%）
├── playwright.config.ts            # e2e：AI 模块四浏览器
├── tsconfig*.json (4 套)           # app / build / node / test 工程配置
├── eslint.config.js                # ESLint 9 + i18next / react-hooks 插件
├── components.json                 # shadcn CLI 配置
│
├── public/                         # 静态资源（构建原样拷贝）
│   ├── brand/                      #    品牌 logo / favicon / PWA 图标
│   ├── echarts/ peptides/          #    ECharts 本地副本 / 肽产品图
│   ├── sw.js manifest.webmanifest  #    Service Worker / PWA 清单
│   └── robots.txt sitemap.xml llms.txt  # SEO + GEO 文件
├── landing-static/                 # prerender 后的静态落地页
├── design-system/                  # 设计规范文档集（9 份 md）
├── docker/                         # nginx.conf 系列 + Dockerfile.prod
│
├── scripts/                        # 构建 / 守卫 / 审计脚本
│   ├── theme-audit/                #    theme-gate.mjs（运行时主题探针）
│   ├── home-snapshot.mjs           #    构建后生成 18 张预渲染页
│   ├── prerender-landing.mjs       #    Playwright 渲染落地页
│   ├── i18n-key-guard.mjs          #    三语 key 一致性守卫
│   ├── ui-guard.mjs                #    UI / 可访问性基线守卫
│   └── landing-guard.mjs           #    落地页数据真实性 / JSON-LD 守卫
│
└── src/                            # ★ 应用源码（约 1,500 文件）
    ├── main.tsx                    # 入口：polyfills → WebVitals → NLP → i18n → createRoot
    ├── App.tsx                     # ★ 路由唯一事实源（createBrowserRouter，87 处 path）
    ├── i18n.ts                     # i18next 初始化（zh 同步，en/de 动态 import）
    ├── index.css                   # Tailwind 4 入口 + dark 变体
    ├── polyfills.ts                # 浏览器兼容垫片（须最先导入）
    ├── landing-standalone.tsx      # 静态落地页独立入口
    │
    ├── api/           (51)         # axios 接口模块，按业务域一文件
    │   ├── client.ts               #    唯一 axios 实例（Cookie / CSRF / 401 刷新）
    │   └── apiConfig / apiInit     #    Mock↔真实 API 适配层
    ├── components/    (32 域)      # 组件域（见 §4.4）
    ├── pages/         (38 域)      # 页面域（见 §4.3）
    ├── stores/        (18)         # zustand store（auth / theme / toast / 生成 / 评审）
    │   ├── ThemeProvider.tsx       #    主题 Context
    │   └── theme.presets.ts theme.storage.ts
    ├── hooks/         (57)         # 复用 hook（权限 / 导出 / 性能 / 快捷键 / 实时同步）
    ├── services/      (48)         # 领域服务（PDF/Word/Excel 导出 / WebSocket / 检索）
    ├── utils/         (67)         # 工具（request / queryClient / rbac / formulaParser）
    ├── types/         (34)         # 类型声明
    ├── theme/                     # 主题门面（index.ts 再导出）
    ├── styles/                    # 设计令牌与分层 CSS
    │   ├── tokens/                #    base / dark / typography / font-stacks / type-scale
    │   ├── components/            #    按组件域的 CSS
    │   ├── utilities/             #    焦点 / 滚动 / 图标 / 微交互
    │   └── accessibility/         #    a11y 模式
    ├── i18n/          (105)       # zh-CN / en-US / de-DE 三语包（按页面拆分）
    ├── theme-pro/                 # DSH Cordis 插件（host / client），与应用零引用
    ├── config/        (25)        # env / apiEndpoints / ai / nlp / chart / table
    ├── constants/                 # businessRules / errorCodes / footerNav
    ├── contexts/                  # AIContext.tsx（唯一 React Context）
    ├── core/                      # errorBoundary / errorUtils / frontend-architecture
    ├── data/ knowledge/           # 离线静态知识库 + 类型化访问器
    ├── features/performance/      # Monitor.tsx（性能监控实验特性）
    ├── lib/ assets/ dev/          # animation / utils ｜ 图片 ｜ 开发态调试
    ├── __tests__/ tests/          # 24 个跨模块单测 + setup / axe 工具
    └── __mocks__/                 # 测试替身
```

### 4.2 入口链路与分层

```text
index.html（主题预置，防首屏闪烁）
  └── main.tsx（polyfills → WebVitals → 性能上报 → NLP 配置 → i18nReady → createRoot）
       └── App.tsx
            └── ErrorBoundary
                 └── ThemeProvider          ← Design Token + 主题令牌（ADR-036/037）
                      └── QueryClientProvider（TanStack Query）
                           └── ToastProvider
                                └── ShortcutHelpProvider
                                     └── RouterProvider（React Router v7 Data Router）
                                          └── ToastContainer
```

| 层 | 内容 | 职责 |
|:---|:---|:---|
| 入口层 | `index.html` `main.tsx` `App.tsx` | 全局上下文组装、主题预置、语言就绪 |
| 路由层 | `App.tsx`（单文件 `createBrowserRouter`） | 三种外壳 + 5 类守卫 + 懒加载 |
| 页面层 | `pages/*` | 页面编排，业务计算下沉 |
| 组件层 | `components/*` | `ui/` 基础件、`layout/` 外壳、`ai/` 重度子系统 |
| 状态层 | `stores/*` + react-query | zustand 客户端状态 / react-query 服务端状态 |
| 数据层 | `api/*` `services/*` `utils/queryClient.ts` | 唯一 axios 实例 + 端点声明 + 查询缓存 |
| 样式层 | Tailwind 4 + `styles/tokens/*` | Design Token 双源收敛 |

**路由守卫**

| 守卫 | 范围 | 逻辑 |
|:---|:---|:---|
| `RootRoute` | `/` `/en` `/de` | 任何身份都渲染官网首页，不重定向 |
| `AuthGuard` | 受保护子路由 | 未认证 → `/login`；persist 恢复中 → Loading |
| `GuestGuard` | `/login` `/forgot-password` | 已登录 → `/dashboard` |
| `AdminGuard` | `/users` `/audit-logs` `/collaboration-inquiries` | 非 ADMIN → `/dashboard` |
| `PlanGuard` | `/analytics` `/peptide-structure` | 套餐能力校验 |
| `ContentGuard` | `/content/news/*` | 内容管理权限 |

### 4.3 页面路由域清单（38 域）

**公开区（无 AuthGuard）**

| 路由 | 页面目录 | 业务域 |
|:---|:---|:---|
| `/` `/en` `/de` | `pages/home/HomePage` | 企业官网首页 |
| `/login` `/forgot-password` `/auth/reset-password` | `pages/auth/*` | 认证 |
| `/whitelist-apply` | `pages/whitelist/*` | 准入白名单 |
| `/invitations/accept` | `pages/invitations/*` | 组织邀请 |
| `/landing` | `pages/landing/*` | 营销落地页 |
| `/docs` `/api-docs` `/faqs` `/about` `/careers` `/privacy` `/terms` | `pages/public/*` | 公开信息 |
| `/platform` `/innovation` `/data` `/stories` `/about-platform` | 顶层页 | 官网栏目 |
| `/peptide-dictionary` `/:code` `/sequence/:code` | `pages/peptide-catalog/*` | 食源肽目录 |
| `/herb-dictionary` `/:id` | `pages/herb-catalog/*` | 中药材目录 |
| `/news` `/category/:slug` `/t/:tag` `/:slug` | `pages/news/*` | 公开新闻 |

**受保护区（AuthGuard + MainLayout）**

| 路由 | 页面目录 | 业务域 |
|:---|:---|:---|
| `/dashboard` | `pages/dashboard/*` | 工作台概览 |
| `/formulas` `/new` `/cases` `/:id` `/templates` `/compare` | `pages/formula/*` | **配方研发（最复杂域）** |
| `/experiments` `/new` `/:id` `/calendar` `/share/:shareId` | `pages/experiment/*` | 实验管理 |
| `/doe` | `pages/experiment/DoePage` | 实验设计 DOE |
| `/batches` `/new` `/:id` `/trace/:mode` | `pages/batch/*` | 批记录与追溯 |
| `/stability` | `pages/stability/*` | 稳定性分析 |
| `/documents` | `pages/documents/*` | 文档提取 |
| `/compliance` `/regulations` | `pages/compliance/*` `pages/regulations/*` | 合规与法规 |
| `/label-check` `/labels` `/ingredient-analysis` | `pages/label/*` `labels/*` `ingredient/*` | 标签与配料 |
| `/terminology` | `pages/terminology/*` | 术语管理 |
| `/databases` | `pages/database/*` | 数据库 / 知识图谱 |
| `/peptide-structure`（PlanGuard） | `pages/peptide-structure/*` | 肽链结构 |
| `/ai` `/agent` `/workflows` | `pages/ai/*` `agent/*` `workflow/*` | **AI 助手 / 智能体 / 流程编排** |
| `/academic-report` | `pages/academic/*` | 学术报告 |
| `/analytics`（PlanGuard） | `pages/analytics/*` | 经营分析 |
| `/organizations` `/:id` | `pages/organizations/*` | 组织与权限 |
| `/integrations` `/billing` `/notifications` | 对应页面域 | 集成 / 计费 / 通知 |
| `/settings` | `pages/settings/*` | 个人与系统设置 |
| `/users` `/audit-logs` `/collaboration-inquiries`（AdminGuard） | `pages/user/*` `admin/*` | 管理后台 |
| `/content/news/*`（ContentGuard） | `pages/content/news/*` | 新闻内容管理 |
| `/tokens` `/radix-demo` | 顶层页 | 设计令牌 / 组件演示 |
| `/404` `*` | `pages/NotFoundPage.tsx` | 错误兜底 |

### 4.4 组件域（32 域 / 689 文件）

```text
components/
├── ai/            (407)  # ★ 最大域：chat / 生成 / 安全 / 多目标 / RAG / bot / 可视化
│   ├── features/         #    12 个 Tab + components / services / hooks / __tests__
│   │   ├── components/pro/          # 专业版对话组件（ChatMessages / ChatInputPro /
│   │   │                            #   ChatSidebar / MarkdownRenderer / TypewriterText）
│   │   └── components/structured/   # 结构化消息块（10 个 Block）
│   ├── bots/ charts/ rag/ renderers/ visualization/ shared/
│   └── services/ state/ hooks/ workers/ i18n/
├── ui/            ( 64)  # 基础件（Button / Card / Modal / Toast / PageHeader）
│   └── shadcn/           #    Radix 包装（23 个原语）
├── database/      ( 58)  # 数据检索中心（KnowledgeGraph / graph / herb）
├── dashboard/     ( 23)  # 仪表盘（实时同步 / 模板导出 / 团队面板）
├── analytics/     ( 22)  # charts / skeleton / widgets
├── academic/      ( 19)  # 报告编辑器 / 章节树 / 引用 / 导出 / 评审
├── formula/       ( 18)  # 配方图表 / Pareto / 桑基图 / 3D 分子 / 协同设计器
├── layout/               # MainLayout / AppSidebar / MobileBottomNav / navConfig
├── theme/                # ThemeSwitcher / ThemePanel
├── seo/                  # head.ts（canonical / meta / JSON-LD 纯 DOM 助手）
├── catalog/              # 原料目录共享壳（CatalogRouteShell / Card / SearchBar）
├── common/               # ConfirmDialog / Highlight / Section
├── history-sidebar/ experiment/ coa/ import/ inference/ integrations/
├── mobile/ molecule/ notification/ nutrition/ report/ search/ sync/ team/
├── batch/ brand/ content/ file/ workflow/ auth/
├── ErrorBoundary.tsx LazyLoad.tsx   # 根级错误边界与可预加载懒加载
```

### 4.5 质量守卫与测试

| 守卫 / 脚本 | 命令 | 校验内容 |
|:---|:---|:---|
| 主题门禁 | `npm run theme:gate` | 静态层 GATE-01/02/03/08/09/12 阻断 |
| 主题隔离审计 | `npm run theme:audit:css` | CSS 主题隔离 |
| 令牌校验 | `npm run theme:validate` | Design Token 一致性 |
| UI 一致性守卫 | `npm run ui:guard` | 与基线对比回归 |
| 三语 key 守卫 | `npm run i18n:guard` | zh / en / de key 对齐 |
| 落地页守卫 | `npm run landing:guard` | 数据真实性 / JSON-LD / 暗色 |
| 单测 | `npm run test` | Vitest + jsdom，覆盖率阈值 70% |
| E2E | `npm run test:e2e` | Playwright 四浏览器 |
| 类型检查 | `npm run typecheck` | `tsc -b --noEmit` |

---

## 5. 小程序框架树（`miniprogram/`）

### 5.1 目录树

```text
miniprogram/
├── app.json                       # ★ 权威路由：主包 14 页 + 2 分包；darkmode；懒加载
├── app.js                         # App 入口：初始化 8 个管理器 + 登录态 + 更新检查
├── app.wxss app-global.wxss       # 全局样式 + Apple 视觉层
├── design-tokens.wxss             # 设计令牌
├── typography.wxss                # 字号体系
├── grid-system.wxss layout-system.wxss  # 栅格 / 布局
├── dark-mode.wxss theme.json      # 暗色模式与 light/dark 主题变量
├── sitemap.json                   # 仅 index / search 允许微信索引
├── project.config.json            # packNpmManually → ./miniprogram_npm
│
├── config/
│   ├── api.js                     # baseUrl / uploadUrl / wsUrl / timeout / tokenKey
│   └── env.js                     # 环境判定（development / production）
│
├── pages/                         # 主包页面（14 域 / 73 文件）
│   ├── index/                     #    首页（tab1，GEO 预渲染落地）
│   ├── search/                    #    搜索（tab3）
│   ├── database/                  #    本草 / 食材库
│   │   └── herb-detail/           #    药材详情
│   ├── profile/                   #    我的（tab4）
│   │   ├── index/ history/        #    主页 / 浏览历史
│   │   ├── favorites/ feedback/   #    收藏 / 意见反馈
│   ├── calendar/                  #    节气 / 日程
│   ├── constitution/              #    体质辨识
│   ├── compliance/                #    合规标准
│   ├── settings/                  #    设置
│   ├── agreement/ privacy/        #    用户协议 / 隐私政策
│   ├── icon-showcase/             #    图标系统展示（开发辅助）
│   └── compare/ login/ test/      #    对比 / 登录 / 联调（注册状态待确认）
│
├── packages/                      # 分包
│   ├── chat/                      #    AI 对话（tab2）
│   ├── formulas/                  #    配方库 + 详情
│   └── ingredient/                #    配料表分析
│
├── components/                    # ★ 32 个自定义组件（128 文件）
│   ├── Apple 系列 5               #    AppleButton / AppleCard / AppleList
│   │                              #    AppleNavBar / AppleSearchBar
│   ├── 业务卡片 4                 #    FormulaCard / NutritionLabel / HealthScore / GlobalIcons
│   ├── 性能与体验 4               #    VirtualList / SkeletonLoader / LazyImage / ErrorBoundary
│   └── 基础控件 19                #    Button Card Input Checkbox Radio Switch Stepper
│                                  #    Tabs Tag Badge ProgressBar Divider Modal
│                                  #    Toast Loading EmptyState Avatar NavBar Icon
│
├── utils/                         # 47 个 .js
│   ├── 请求与鉴权                 #    request / api / api_call / auth / websocket*
│   ├── 业务服务                   #    database / search / formula_manager / compliance
│   │                              #    ingredient_analysis / ocr_service / report_export
│   ├── 缓存与性能                 #    cache_manager / offline_cache / page_preloader
│   │                              #    image_compressor / image_lazy_loader / performance
│   ├── 主题与交互                 #    theme / design_tokens / token_colors
│   │                              #    micro_animation / touch_feedback / gesture_navigator
│   └── 基础设施                   #    logger / error_handler / storage / navigation / init
│
├── i18n/base.json                 # 多端基础配置
├── assets/icons (31) images (4)   # tabBar 图标与图片
├── miniprogram_npm/weui-wxss      # 唯一 npm 产物（忽略内部）
├── docs/                          # 18 篇：ARCHITECTURE / PROJECT_SPEC / UIUX_*
└── scripts/                       # build-npm / tokenize-* / mobile-audit
```

### 5.2 小程序能力要点

| 维度 | 实现 |
|:---|:---|
| 分包 | `chat`（AI 对话）· `formulas`（配方）· `ingredient`（配料分析） |
| 设计语言 | Apple HIG 风格组件层（`Apple*.wxss`）+ Design Token 化 |
| 主题 | `theme.json` + `dark-mode.wxss`，light/dark 双态 |
| 性能 | `lazyCodeLoading=requiredComponents` · 虚拟列表 · 骨架屏 · 图片压缩/懒加载 · 页面预载 |
| 离线 | `offline_cache.js` + `cache_manager.js` 双层缓存 |
| 登录态 | `auth.js` 统一 token 管理 + `websocket.js` 长连接 |
| 多端 | `project.config.json` 声明 `multiPlatform`（支持多端输出） |

> ⚠️ **配置漂移（待确认）**：`config/env.js` 硬编码 `development` 与内网 IP `172.20.6.83`；
> 生产占位域名 `api.rmfood.com` 与实际证书/隧道域名 `agnet.ltd` 不一致；
> `config/api.js` 的 `tokenKey='rmfood_token'` 与 `app.js` 读写的 `access_token` 键名不同。

---

## 6. AI 能力层与数据层

### 6.1 AI 能力层树

```text
AI 能力层
│
├─ ① API 入口（统一挂 /api/v1）
│   ├── api/ai_modules/        # prefix=/ai
│   │   ├── chat.py            #   /chat /chat/stream(SSE) /follow-up-suggestions
│   │   ├── generation.py      #   /generate/advanced /generate/seven-step /safety-check
│   │   ├── genetic.py         #   GA / 多目标 / 统一优化 + 流式 SSE
│   │   ├── formula_intelligence.py  # 配方校验 / 知识检索 / 结构修复 / 反馈
│   │   ├── models_and_tools.py      # LLM 列表 / 测试 / taste-stability-peptide 打分
│   │   └── optimization recommendations experiment report_analysis coordination
│   ├── api/rag_router.py      #   /rag/upload /documents /search /seed /stats /cache/*
│   ├── api/v1/{fact_engine,doe,kg,agent,bot}_router.py
│   └── api/{knowledge_base,knowledge_graph,chat}.py
│
├─ ② 服务层
│   ├── services/ai/                    # 门面：algorithms / orchestration / pipelines
│   │   ├── orchestration/              #   chat_engine · react_chain · multimodal
│   │   │                               #   super_intelligence_ensembler
│   │   ├── dialectics_service.py       #   中医辨证分析（与 LLM 流并行）
│   │   ├── formula_intelligence.py     #   原料库检索 + 十八反/十九畏校验
│   │   ├── providers/                  #   llm_provider · provider_factory（Fallback
│   │   │                               #   / 健康检查 / 负载均衡）· connection_pool
│   │   ├── rag/                        #   ★ RAG 子系统（19 模块，见下）
│   │   ├── prompt_service.py           #   YAML 热加载 + 场景化 Prompt
│   │   ├── sse_events.py               #   SSE 事件枚举（meta/dialectics/step/progress/
│   │   │                               #   content/ping/error/done）
│   │   ├── agent/                      #   orchestrator · workflow_engine · task_planner
│   │   │                               #   debate_mechanism · group_chat · memory · mcp_bridge
│   │   │   └── tools/                  #   rag/formula/safety/compliance/literature/
│   │   │                               #   experiment/cost/stability/taste/compare/delegate/qa
│   │   ├── algorithms/                 #   genetic · bayesian · nsga3 · moead-cmaes
│   │   │                               #   milp · auto_solver · unified_optimizer
│   │   ├── models/                     #   PyTorch：generator / discriminator / trainer
│   │   │                               #   rl_tuner / autoregressive / device_manager
│   │   ├── safety/                     #   prompt_guard · instruction_hierarchy
│   │   │                               #   output_filter · safety_gate · herb_whitelist
│   │   └── shared/                     #   response_cache · event_bus · inference_queue
│   │                                   #   observability · metrics_collector · ab_test
│   ├── services/ai_models/             # 模型服务簇 + llm/（ports / adapter / gateway）
│   ├── services/kg/                    # graph_engine（PageRank/Louvain/k-core）· reasoning
│   ├── services/fact_engine/           # 成本/合规/过敏原/异常/理论折算 + AIReportWriter
│   ├── services/doe/                   # CCD/BBD/混料/全因子 + 响应面 + 主动学习
│   ├── services/peptide_analyzer/      # 活性/安全预测 · NumPy MLP · 真实训练
│   ├── services/peptide_analysis_v2/   # 特征抽取 · 预处理 · UniProt/SwissProt
│   └── services/llm_service.py         # 全局 LLM 配置（DB 持久化 + AES 密钥）
│
├─ ③ 基础设施
│   ├── core/ai_infra/ai_models.py      # AIModelManager：注册 / 缓存 / 熔断 / A/B / 成本
│   ├── core/ai_infra/ai_rate_limiter.py# AI_LIMITS（formula_generation / ai_chat / peptide_*）
│   ├── core/ai_infra/ai_exceptions.py  # AIException 体系
│   ├── ChromaDB PersistentClient       # collection=rag_documents，余弦 HNSW，租户过滤
│   ├── fastembed（ONNX 本地嵌入）      # 免 API Key
│   └── 缓存：嵌入 LRU(5000) · response_cache · BM25 内存索引（jieba）
│
└─ ④ 模型 / Prompt / 向量库资产
    ├── Prompt：backend/conf/prompts/default.yaml（106KB，场景化 System Prompt）
    │           + DB 表 prompt_templates / prompt_versions
    ├── 嵌入模型：fastembed_cache bge-small-zh-v1.5（512 维，离线）
    ├── 精排模型：bge-reranker-base（~278MB，缺失自动降级 RRF/BM25）
    ├── PyTorch 权重：models/best_generator.pt
    └── 向量库：
        ├── backend/data/chromadb_v2   rag_documents = 16,087（线上主库）
        ├── backend/data/chromadb      rag_documents = 175（旧）
        ├── data/chroma_db             ancient_books = 38,642（古籍）
        └── data/chroma_db_fangji      fangji_books   = 3,749（方剂）
```

### 6.2 数据资产与管线树

```text
数据资产
├── data/（根）
│   ├── ancient_books/           # 42 部中医古籍原文
│   ├── CFAM/                    # 药食同源清单（PDF + merged.json + import.sql）
│   ├── TCMSP/                   # 中药系统药理数据库（45 个 xlsx）
│   ├── SymMap/                  # 症状-草药-成分映射
│   ├── rmchm/ RMCHM_IMAGES/     # 中药材同源分析 + 图片
│   ├── chromadb*/ chroma_db*/   # ChromaDB 实例
│   └── synergy/ 106FAM/         # 协同系数 ｜ 药食同源图片
├── backend/data/
│   ├── ancient_books_md/        # 42 部古籍 Markdown + manifest
│   ├── CFAM/ synergy/ terminology/  # 术语库（herb_food_catalog / nutrition_gb / tcm_ontology）
│   ├── models/bge-reranker-base/
│   └── chromadb*/               # 向量库与备份
├── openfoodfacts/               # 全量产品 CSV（157MB）
├── tcmsp_data/                  # TCMSP 抓取与批处理
├── backend/static/data/106FAM/  # 静态图片
├── models/best_generator.pt     # PepINVENT 权重
└── backend/ml_artifacts/        # ACE QSAR 系数 / 肽排序器 / 泛化报告

数据管线
├── 结构化导入：services/import_engine/
│   └── Adapter → FieldMapper → DB（BATCH_SIZE=500，幂等 upsert，ImportReport）
├── 外部数据源：services/data_sources/
│   ├── tcmsp_client / dfbp_client / openfoodfacts_client / off_api
│   ├── symmap_relations（compound→target→disease，限速 1 req/s）
│   ├── china_food_regulations / herb_dosage_database
│   └── auto_sync（APScheduler：TCMSP 每 6h / DFBP 每日 02:00，checksum 变化才写）
├── OFF 服务层：services/openfoodfacts/（client / loader / localizer / mapper / sync_tracker）
├── 同步协议：services/sync/（msgpack 分块 + 心跳 + 冲突检测 + 变更队列）
├── ETL：backend/scripts/etl_sync_pipeline.py
└── RAG 入库：rag_router/upload → DocumentProcessor 分块 → Embedding → Chroma（租户隔离）
    ├── seeder.py：3 个种子文档
    ├── incremental_indexer.py（mtime + hash 增量）
    └── batch_importer.py（CSV 批量）
```

### 6.3 核心领域实体

| 实体 | 所在文件 | 关键关系 | 业务域 |
|:---|:---|:---|:---|
| **Formula** 配方 | `models/formula.py` | creator→users；M:N Ingredient/Peptide/Category/Tag；1:N Version；1:N Experiment | 配方研发（核心） |
| FormulaVersion | `models/formula.py` | N:1 Formula；快照与回滚 | 配方研发 |
| Ingredient 成分 | `models/formula.py` | 关联 Formula；批号 lot | 配方研发 |
| Peptide 肽 | `models/formula.py` | 关联 Formula；Analysis / Design | 肽科学 |
| Experiment / ExperimentData | `models/experiment.py` | formula_id；1:N Data | 实验管理 |
| TCMHerb 药材 | `models/external_data.py` | 1:N PK/PD；KGNode.herb_id | 知识图谱 |
| FoodMaterial 原料 | `models/food_material.py` | gb_code；compound_refs | 原料 / 合规 |
| KGNode / KGEdge | `models/knowledge_graph.py` | herb_id / peptide_id | 知识图谱 |
| ChatSession / ChatMessage | `models/chat.py` | `client_session_id`（ADR-040） | AI 对话 |
| AIBot / BotMemory / BotGroup | `models/bot.py` | 人设 + 跨会话记忆 + 群聊 | AI Agent |
| Workflow / WorkflowTask | `models/workflow.py` | 验证工作流（ADR-030） | 工作流 |
| PromptTemplate / PromptVersion | `models/prompt_template.py` | Prompt 版本管理 | AI 基础设施 |
| RagKnowledgeSource | `models/rag_knowledge_source.py` | source 唯一 + chunk_count | 知识库 |
| AIModelConfig | `models/ai_model_config.py` | 模型 / 密钥配置 | AI 基础设施 |

> 数据分级：`DataClassification`（L1 公开 / L2 内部 / L3 机密 / L4 绝密）定义于
> `models/enums.py`，`ClassifiedMixin` 由 `models/base.py` 提供（ADR-003）。

### 6.4 AI 关键链路

**① 对话主链路（SSE）**

```text
POST /api/v1/ai/chat/stream
  ├─ 鉴权 + ensure_ai_quota + ai_rate_limiter.check_request
  ├─ SSE 连接槽（≤5）
  ├─ 用户密钥优先于全局 LLM（llm_service）
  ├─ 急症关键词扫描 → 命中即只吐就医引导，绝不调 LLM
  ├─ System Prompt 构建（prompt_service 场景 Prompt + 三态依据标记）
  ├─ 辨证任务并行（dialectics_service）
  ├─ llm.chat_stream 经队列消费
  │    （首包 60s / 总 120s / 空闲 30s 超时，15s ping 心跳）
  ├─ 逐 chunk 脱敏 + content 事件
  ├─ finish_reason=="length" 且为配方卡 → 自动续写
  ├─ 输出安全检查 / 剂量预校验 / 克重守恒校验
  └─ progress(85→90→100) + step + data: [DONE] → 落库
```

**② RAG 检索链路**

```text
/rag/search
  → 查询扩展（TCM 同义词）
  → 向量检索 ∥ BM25（懒构建，构建期自动降级纯向量）
  → 仅保留租户可见块
  → RRF 融合
  → Cross-Encoder 精排（RAG_USE_RERANKER 开关）
  → 书名感知前置（detect_ancient_book_sources）
  → 结构化增强 Prompt
```

**③ 确定性事实链路**（"数字由软件算，AI 只写叙述"）

```text
/api/v1/fact_engine/*
  → FactEngine.generate_fact_bundle()
     成本 / 合规 / 过敏原 / 异常值 / 理论折算（纯计算）
  → AIReportWriter（4 种 tone）
  → LLM 仅生成叙述文本
```

**④ 配方生成链路**

```text
/ai/generate* → generation_service
  → 算法路径（GA / NSGA-3 / MOEA-D / 贝叶斯）或模型路径（PyTorch / 统一引擎）
  → 安全闸门（safety_gate / safety_checker）
  → 结构化结果 + SSE 事件
```

**⑤ 知识图谱链路**

```text
/kg → KnowledgeGraphReasoningEngine（路径 / 协同 / 冲突推理）
    → KnowledgeGraphEngine（PageRank / Louvain / k-core / ego 网络）
```

---

## 7. 工程与部署框架树

### 7.1 构建与镜像

| 文件 | 用途 | 特点 |
|:---|:---|:---|
| `Dockerfile` | 主镜像（4 阶段） | backend-builder→backend-production（py3.11 非 root / 4 workers）+ frontend-builder→frontend-production（nginx 1.25） |
| `Dockerfile.optimized` | 2C4G 优化 | uvicorn 1 worker |
| `Dockerfile.backend-only` | 前后端分离 | 仅后端镜像 |
| `Dockerfile.frontend-only` | 前后端分离 | 仅前端 nginx 镜像 |
| `deploy/Dockerfile.deploy` | 生产实际入口 | prebuilt-dist + frontend-artifacts + backend-runtime |
| `backend/Dockerfile.rag` | RAG 独立镜像 | 含 ChromaDB + fastembed |

### 7.2 运行时拓扑

```mermaid
flowchart LR
    U["浏览器 / 小程序"]
    CF["Cloudflare Tunnel<br/>rmfood.agnet.ltd"]
    NG["Nginx<br/>:80 / :443"]

    subgraph NET["rmfood-net"]
        FE["frontend 容器<br/>nginx :80"]
        BE["backend 容器<br/>uvicorn :8000"]
        PG[("postgres:16")]
        RD[("redis:7")]
        CH[("chromadb<br/>profile: with-rag")]
    end

    subgraph OBS["可观测性栈"]
        PR["Prometheus"]
        GR["Grafana"]
        LK["Loki / Promtail"]
        TP["Tempo"]
        AM["Alertmanager"]
    end

    U --> CF --> NG
    NG -->|"/"| FE
    NG -->|"/api /ws /uploads"| BE
    BE --> PG
    BE --> RD
    BE -.->|可选| CH
    BE --> PR
    PR --> GR
    BE --> LK
    BE --> TP
    PR --> AM
```

**容器启动序列**（`deploy/scripts/start.sh`）：

```text
等 PostgreSQL 就绪 → alembic upgrade head → uvicorn 2 workers --proxy-headers
```

### 7.3 CI/CD 流水线（`ci-cd.yml`，11 Job）

```text
push / PR / workflow_dispatch
  │
  ├─ version-gate ─── 8 个版本承载点一致性校验（秒级）
  │
  ├─ lint ─── ruff check + eslint + tsc
  │     │
  │     ├─ security-scan ─── bandit + safety
  │     ├─ test-backend  ─── pytest + alembic heads + create_app
  │     ├─ test-frontend ─── vitest + coverage
  │     └─ theme-gate    ─── 主题门禁 + theme:validate
  │
  ├─ build ─── docker/build-push-action → ghcr（backend / frontend）
  │
  ├─ deploy-staging    ─── develop 分支：SSH → docker compose pull/up
  ├─ deploy-production ─── main 分支：滚动更新（先 backend 健康检查再 frontend）
  │
  ├─ smoke-test ─── /api/health 断言 + 首页 200
  └─ rollback   ─── 失败自动回退上一版镜像 tag
```

### 7.4 质量门禁清单

| 门禁 | 载体 | 触发 | 阈值 |
|:---|:---|:---|:---|
| 版本一致性 | `scripts/version/check-version.js` | CI + pre-commit | 8 承载点全一致 |
| 后端 lint | `ruff check/format` | CI + pre-commit | 阻断 |
| 前端 lint | `eslint` | CI | `continue-on-error`（非阻断） |
| 类型检查 | `tsc -b --noEmit` | CI + pre-commit | 阻断 |
| 安全扫描 | `bandit` + `safety` | CI | CRITICAL/HIGH > 0 即 fail |
| 后端测试 | `pytest` | CI + pre-push | ADR 目标 ≥75%，CI 暂 `--cov-fail-under=0` |
| 前端测试 | `vitest --coverage` | CI + pre-push | 70%（AI 核心 95%） |
| 主题门禁 | `theme-gate.mjs --milestone M1` | CI | 静态层阻断 |
| 棘轮（print/console） | `qc-ratchet.mjs` | pre-commit | 只减不增（基线 18/7 文件） |
| `as any` 上限 | pre-commit | commit | ≤ 50 |
| UI 一致性 | `ui-guard.mjs` | pre-commit | 基线对比 |
| 版本发布 | `version:bump` | 手动 + CI | 同步 8 个文件 |

### 7.5 版本发布链路（ADR-038）

```text
package.json.version（权威源）
  → npm run version:bump -- <patch|minor|major|rc>
      同步写入 8 个承载点：
        package.json · frontend/package.json · miniprogram/package.json
        backend/pyproject.toml · backend/app/version.py
        .env.example · backend/.env.example · CHANGELOG.md
  → npm run version:check（一致性 + JS/Python 双写清单漂移）
  → git tag → CI build 推 ghcr → deploy → smoke → 失败自动 rollback
```

---

## 8. 治理与安全体系

### 8.1 ADR 决策体系（48 条）

| 领域 | ADR 编号 |
|:---|:---|
| 架构模式与分层 | 001 六边形架构 · 004 DDD 有界上下文 · 011 架构收敛 |
| 通信与数据 | 002 事件驱动 · 003 数据分类分级 · 007 迁移版本管理 |
| 运维与交付 | 005 可观测性 · 008 CI/CD 流水线 · 038 语义化版本发布 |
| 安全 | 006 认证授权与访问控制 |
| 前端与 UI | 009 前端架构 · 012–016 主题系统 · 017–019 Dashboard · 020–026 配方详情页 · 027 Radix 迁移 · 031–035 UI/UX · 036–037 主题令牌 · 047 GEO 预渲染 · 048 品牌标识 |
| AI 与对话 | 010 AI/ML 集成 · 040 会话 ID 统一 · 041 SSE 协议 · 042 暂停状态机 · 043 流式安全 · 044 缓存加固 · 045 限流配额 |
| 业务与集成 | 028 微信小程序 · 030 配方在线验证工作流 · 039 API 契约版本 · 046 连接池治理 |

> 编号 001–048 内存在 7 组**同号双文档**（012 / 019 / 024 / 028 / 029 / 030 / 034 / 046），
> 按「M4 治理裁决」不删除不改名，以 `NNNb` 后缀登记续篇。

### 8.2 七层纵深防御

| 层 | 领域 | 关键措施 | 代码位置 |
|:--:|:---|:---|:---|
| L7 | 应用层 | Pydantic v2 校验 · DOMPurify · CSRF（JWT Bearer）· 参数化查询 | `core/middleware/` |
| L6 | 认证授权 | JWT 双 Token · OAuth2 · RBAC 5 级 · 账户锁定 · 设备限制 · TOTP | `core/rbac/` `core/security/` |
| L5 | 速率限制 | 滑动窗口 · 多维（全局/IP/用户/端点）· AI 独立限流 | `core/middleware/rate_limiter.py` |
| L4 | 数据保护 | bcrypt(cost=12) · 脱敏 · 审计日志 · AES-256-GCM 密钥 | `core/database/data_masking.py` |
| L3 | 网络传输 | HSTS · CORS 精确配置 · TLS | `core/security/security_middleware.py` |
| L2 | 容器安全 | 非 root 用户 · 多阶段构建 | `Dockerfile` |
| L1 | 供应链 | pip-audit + bandit + safety + npm audit | CI/CD |

### 8.3 测试体系

| 层 | 位置 | 数量 |
|:---|:---|:---|
| 后端单元 | `backend/tests/unit/` | ~93 |
| 后端集成 | `backend/tests/integration/` | ~29 |
| 后端 API | `backend/tests/api/` | ~23 |
| 后端安全 | `backend/tests/security/` | 3 |
| 后端应用内 | `backend/app/tests/` | 13 |
| 根级 | `tests/` | 16 + e2e |
| 前端单测 | `frontend/src/**/__tests__` | 233 |
| 前端 E2E | `frontend/src/components/ai/features/__tests__/e2e` | Playwright 四浏览器 |
| RAG 服务级 E2E | `services/ai/rag/test_rag_e2e.py` | 1（真实 PG + 隔离 ChromaDB） |

---

## 9. 待确认与风险清单

### 9.1 统计口径差异（README 2026-10-28 口径 vs 当前实测）

| 项 | README 口径 | 当前实测 | 说明 |
|:---|:---:|:---:|:---|
| `api/` 顶层文件 | 61 | 64 | 含 `deps.py` `router_registry.py` 等基础设施文件 |
| `api/v1/` | 44 | 44 | 一致 |
| `api/ai_modules/` | 13 | 16 | 新增子路由 |
| `api/db_modules/` | 14 | 16 | 新增子路由 |
| `services/` 子包 | 20+ 子域 | 34 | 新增子域 |
| `models/` | 55 | 65 | 新增 ORM 模型 |
| `frontend/pages/` 目录 | 33 一级页面域 | 38 | 新增页面域 |
| `frontend/components/` 目录 | ~35 | 32 | 归并整理 |
| `miniprogram/components/` | 31 | 32 | 新增组件 |
| `alembic/versions/` | 75 | 105 `.py`（108 文件） | 迁移持续新增 |

### 9.2 待确认项

| # | 项 | 影响 | 建议 |
|:-:|:---|:---|:---|
| 1 | `domain/models/formula_model.py` 仍 import SQLAlchemy | 违反 domain 零依赖（ADR-001） | 确认是否仍被使用，评估迁移 |
| 2 | `app/middleware/` `app/websockets/` 与 `core/` 并行实现 | 存在遗留副本 | 确认归属并合并 |
| 3 | `app/application/rag_service.py` `infrastructure/rag_impl.py` 已 DEPRECATED | 线上版在 `services/ai/rag/` | 清理或明确保留 |
| 4 | `backend/config/` import 的 `pepinvent_config` 不存在 | 疑似死代码 | 确认后删除 |
| 5 | `backend/services/import_engine/` 仅 `__init__.py` | 顶层残留空壳 | 确认后删除 |
| 6 | Alembic 多 head（27 个未被引用的 head） | 迁移链可能分叉 | 需要 `alembic merge` 评估 |
| 7 | 小程序 `config/env.js` 硬编码开发环境 + 内网 IP | 生产打包风险 | 改为构建期注入 |
| 8 | 小程序 `tokenKey` 与 `access_token` 键名不一致 | 登录态可能失效 | 统一键名 |
| 9 | 小程序 5 个页面未在 `app.json` 注册 | `login` `compare` `test` `favorites` `feedback` | 确认入口或补注册 |
| 10 | `models/` 仅 `best_generator.pt`，`.env.example` 指向另两个 `.pt` | 模型权重缺失 | 补权重或修正配置 |
| 11 | `frontend/src/theme-pro/` 是 Cordis 插件（React 18 peer），应用内零引用 | 依赖版本冲突风险 | 确认是否移出 `src/` |
| 12 | `frontend/package/` 是 `@react-three/fiber` dist 副本 | 来源不明 | 建议移出框架图 |
| 13 | `docker/compose.prod.yml` 自述 dead config | 废弃编排 | 删除或标注 |
| 14 | ADR-008 清单未勾选自动部署，但 `ci-cd.yml` 已实现 | 文档滞后 | 更新 ADR-008 |
| 15 | ADR-010 约定 pgvector + Neo4j，实际用 ChromaDB + PG 表 | 实现偏移 | 补 ADR 说明 |
| 16 | 根目录 100+ 篇 `THEME_*.md` 与临时脚本 | 仓库噪声 | 归档至 `docs/reports/` |
| 17 | `torch` 被 9 个文件 import 但 `requirements*.txt` 未声明 | 依赖缺口 | 补入依赖声明 |

---

## 附录 A：技术栈速查

**前端**：React 19.2 · React Router 7 · TypeScript 5.7 · Vite 8 · Tailwind 4 · Radix UI（16 原语）· zustand 5 · TanStack Query 5 · i18next 26 · framer-motion 12 · three.js · Recharts / d3 · Vitest / Playwright / ESLint 9

**后端**：FastAPI 0.115 · uvicorn 0.30 · SQLAlchemy 2.0（async）· asyncpg · Pydantic 2.9 · Alembic 1.13 · python-jose / bcrypt · httpx / aiohttp · numpy / scipy / pandas · ChromaDB 0.5 + fastembed · jieba · RDKit / SELFIES / Peplink · OpenTelemetry · Sentry · Celery + Redis + APScheduler · python-docx / reportlab / openpyxl · pytest 8.3

**基础设施**：PostgreSQL 16 · Redis 7 · ChromaDB · Neo4j（可选）· Elasticsearch（可选）· Nginx 1.25 · Docker 多阶段 · Kubernetes（可选）· Cloudflare Tunnel · Prometheus / Grafana / Loki / Tempo / Alertmanager

---

## 附录 B：关键入口文件索引

| 用途 | 文件 |
|:---|:---|
| 后端应用工厂 | `backend/app/main.py` |
| 后端配置 | `backend/app/core/config.py` |
| 路由注册 | `backend/app/api/router_registry.py` |
| 版本单一事实源 | `backend/app/version.py` |
| 前端入口 | `frontend/src/main.tsx` |
| 前端路由 | `frontend/src/App.tsx` |
| 前端构建 | `frontend/vite.config.ts` |
| 小程序入口 | `miniprogram/app.js` |
| 小程序路由 | `miniprogram/app.json` |
| 版本权威源 | `package.json` |
| 架构决策索引 | `docs/adr/index.md` |
| CI 流水线 | `.github/workflows/ci-cd.yml` |
| 生产编排 | `deploy/docker-compose.deploy.yml` |
| 一键启停 | `start.ps1` / `stop.ps1` |
