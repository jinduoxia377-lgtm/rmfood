# RMFOOD 智能配方设计平台

> 面向药食同源功能性食品的 AI 驱动配方研发平台
>
> 传统中医食疗智慧 × 现代营养学 × 分子生物学数据库 × 多目标优化算法

<p align="center">
  <img src="https://img.shields.io/badge/Version-2.2.0-brightgreen.svg" alt="Version" />
  <img src="https://img.shields.io/github/v/release/rmfood/rmfood-platform?label=Release&color=brightgreen" alt="Release" />
  <img src="https://img.shields.io/badge/Python-3.12+-blue.svg" alt="Python" />
  <img src="https://img.shields.io/badge/FastAPI-0.115.0-green.svg" alt="FastAPI" />
  <img src="https://img.shields.io/badge/React-19.2-61DAFB.svg" alt="React" />
  <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6.svg" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Vite-8.0-646CFF.svg" alt="Vite" />
  <img src="https://img.shields.io/badge/TailwindCSS-4.1-06B6D4.svg" alt="TailwindCSS" />
  <img src="https://img.shields.io/badge/License-MIT-yellow.svg" alt="License" />
  <img src="https://img.shields.io/badge/TypeScript_Errors-0-success.svg" alt="TypeScript Errors" />
  <img src="https://img.shields.io/badge/AI_API-API%20v1-orange.svg" alt="AI API" />
</p>

> **本文档的数据口径**
>
> 本 README 中所有规模数字均来自仓库实测（`git ls-files` + `git ls-tree HEAD` + `tsc --noEmit` + `grep` 统计），
> 统计基准日为 **2026-12-21**，基准提交 **`fffe7f21`**（品牌标识资产系统 / 目录页 v2 / 莱茵新闻合入）。
> 发布版本号由 [CHANGELOG.md](CHANGELOG.md) 与 [git tag](https://github.com/rmfood/rmfood-platform/tags) 权威记录，
> 见 [ADR-038 语义化版本发布体系](docs/adr/ADR-038-语义化版本发布体系.md)。
> 凡无法实测的口径（成熟度百分比）均明确标注来源或标注「待复核」，不写推测数字。
> 规模口径为**已提交（tracked）仓库状态**；工作区未提交/未跟踪文件（RAG 知识库新增模块已于 2026-10-28 纳入 `git ls-files` 跟踪，见「RAG 知识库」小节）单列于对应章节，不混入 tracked 计数。

---

## 目录

- [项目概述](#项目概述)
- [版本与代际地图](#版本与代际地图)
- [项目规模实测](#项目规模实测)
- [功能全景](#功能全景)
- [技术架构](#技术架构)
- [迭代里程碑时间线](#迭代里程碑时间线)
- [架构决策记录（ADR）](#架构决策记录adr)
- [工程质量与质量门禁](#工程质量与质量门禁)
- [测试策略](#测试策略)
- [安全体系](#安全体系)
- [快速开始](#快速开始)
- [项目结构](#项目结构)
- [CI/CD 流水线](#cicd-流水线)
- [Docker 部署](#docker-部署)
- [已知技术债务](#已知技术债务)
- [贡献指南](#贡献指南)
- [许可证与致谢](#许可证与致谢)

---

## 项目概述

**RMFOOD (Recipe Management for Optimal Organic Design)** 是一个企业级 AI 智能配方设计平台，
专注于**药食同源功能性食品**的研发全流程。

平台以「君臣佐使」配伍原则为中医逻辑基座，以网络药理学预测与多目标优化算法为现代工程手段，
覆盖 **配方设计 → 安全合规评估 → 实验验证 → COA 出具 → 学术报告** 的完整研发链路，
并提供 Web 端 + 微信小程序双端交付。

### 核心能力矩阵

| 维度 | 能力 | 技术实现 |
|:-----|:-----|:---------|
| **AI 智能研发** | 神经网络配方生成 | `neural_formula_network` / `unified_formula_engine` / `pytorch_generator` |
| | 多目标优化 | GA / NSGA-3 / MOEA-D-CMA-ES / MCTS / 并行 MCTS / 模拟退火 / 梯度下降 / 贝叶斯 / LP |
| | 肽序列设计与分析 | Peplink + RDKit + SELFIES + `peptide_analyzer` 全套管线 |
| | LLM 对话系统 | Provider 抽象层（OpenAI / DeepSeek / 智谱 / 通义千问 / vLLM 自定义端点）+ 连接池 |
| | RAG 检索增强 | ChromaDB + FastEmbed 本地 embedding + 文档版本管理 + 增量索引 / 批量导入 / 重排序 / 速率限制 / 监控告警 / 性能基准（Phase 5） |
| | Agent 多智能体 | 编排器 / 辩论机制 / 分组会话 / 记忆服务 / 14 个工具 + MCP 桥接 |
| **数据驱动决策** | 中药材数据库 | TCMSP / SymMap / RMCHM / CFAM 四源融合，Alembic 持续迁移 |
| | 活性肽数据库 | DFBP + UniProt/SwissProt 在线客户端 |
| | 食品原料库 | Open Food Facts 同步 + 本地化映射 + 商品条码检索 |
| | 知识图谱 | 图引擎 + 查询 + 推理 Agent + 推理引擎（Neo4j 可选） |
| | 检索体系 | BM25 / 混合检索 / 向量检索 / Elasticsearch（可选）/ 中文 NLP（jieba） |
| **实验管理** | 电子实验记录本 | 实验生命周期 + 结果回写配方 + 分享链接 |
| | 仪器数据解析 | ANIML / JCAMP 解析器 + 信号处理器 |
| | 批次与溯源 | 批次服务 / 样本追踪 / 自定义字段 / 价格变动影响分析 |
| | COA 出具 | COA 生成器 + Word/PDF 下载 |
| | 合规性检查 | China Food Regulations 集成 + 合规引擎 v1/v2 + 预设约束 |
| **协作与企业功能** | 多租户隔离 | 租户配额 / 租户安全 / AI 配置隔离 |
| | 权限控制 | RBAC 5 级角色 + 权限生命周期 + 细粒度装饰器 |
| | 团队协作 | 团队 / 团队仪表板 / @提及解析 / 邀请链接 |
| | 云端同步 | 变更队列 + 冲突检测 + Diff 检测 + 同步协议 |
| | 版本控制 | Prompt 版本历史 + Diff 对比 + 回滚 |
| | 实时通信 | WebSocket 连接管理器 + 广播 + 团队通知 / 在线状态 |
| **工程质量** | 国际化 | i18next 中英双语（105 个 i18n 文件，AI 模块独立命名空间） |
| | 主题系统 | Design Token 双源收敛 + 令牌生成器 + 主题门禁 CI |
| | 插件架构 | 插件注册中心 / 核心插件 / API Key 管理 |
| | 容器化部署 | Docker Compose 5 服务 + 多阶段构建 |

---

## 版本与代际地图

> ✅ **本仓库自 `v2.0.0`（2026-10-25）起建立正式语义化版本体系**，
> 决策记录见 [ADR-038 语义化版本发布体系](docs/adr/ADR-038-语义化版本发布体系.md)，
> 变更历史见 [CHANGELOG.md](CHANGELOG.md)，首个标签 `v2.0.0`。

### 单一权威源模型

平台发布版本以**根 `package.json` 的 `version`** 为唯一权威源，其余 7 处为镜像。
CI 中 `version-gate` job 强制 8 处一致，漂移即阻断流水线。

| # | 文件 | 角色 |
|:-:|:-----|:-----|
| 1 | [`package.json`](package.json) | **权威源** |
| 2 | [`frontend/package.json`](frontend/package.json) | Web 前端镜像 |
| 3 | [`miniprogram/package.json`](miniprogram/package.json) | 微信小程序镜像 |
| 4 | [`backend/pyproject.toml`](backend/pyproject.toml) | 后端构建元数据 |
| 5 | [`backend/app/version.py`](backend/app/version.py) | 后端运行时事实源 |
| 6 | [`.env.example`](.env.example) | 环境变量示例（根） |
| 7 | [`backend/.env.example`](backend/.env.example) | 环境变量示例（后端） |
| 8 | [`CHANGELOG.md`](CHANGELOG.md) | 变更历史条目 |

**本地操作**

```bash
npm run version:check        # 校验 8 个承载点一致（人类可读）
npm run version:check:ci     # 同上，JSON 输出（CI 使用）
npm run version:bump -- patch    # 2.0.0 -> 2.0.1
npm run version:bump -- minor    # 2.0.0 -> 2.1.0
npm run version:bump -- major    # 2.0.0 -> 3.0.0
npm run version:bump -- rc       # 2.1.0 -> 2.1.0-rc.1
npm run version:current          # 打印当前版本
```

`bump` 脚本只改文件、**不执行 git commit**，以便人工审阅完整 diff 后再提交打 tag。

**提交钩子接线**（`npm install` 自动接线；手动重接线可选）

```bash
npm install            # postinstall 自动把 .husky/{pre-commit,pre-push} 接线到 .git/hooks/ 同名文件
npm run hooks:setup    # 修改钩子后手动重新接线（幂等，自动备份旧钩子，非 git 环境安全跳过）
npm run qc:baseline    # 仅在有意保留新增违规时刷新 print/console 基线
```

> ✅ 提交钩子已治理：`husky` / `lint-staged` 死声明（曾出现在 `frontend/package.json` 但从未接线）
> 已移除。`.husky/pre-commit`（9 节：肽结构防还原 / print·console 棘轮 / as any / tsc / ruff /
> UI 护栏 / 未定义名称 / 版本门禁）与 `.husky/pre-push`（测试门禁）是唯一权威源，经
> `npm install`（`postinstall`）自动接线到 `.git/hooks/` 同名文件，亦可 `npm run hooks:setup` 手动重接线。

### 两个正交的版本轴（勿混用）

| 轴 | 当前值 | 含义 | 权威位置 | 运行时暴露 |
|:--:|:------:|:-----|:---------|:-----------|
| **A. 平台发布版本** | **`2.2.0`** | 整个平台迭代到第几代 | `package.json` | `app.version`、`/api/v1/info` 的 `app_version` |
| **B. REST API 契约版本** | **`v1`** | 接口协议第几版 | [`backend/app/api/api_version.py`](backend/app/api/api_version.py) | `X-API-Version` 响应头、`api_versions` 矩阵 |

**两轴独立演进**：平台 `2.x` 全程运行 API `v1`。实测 `GET /api/v1/info`
返回 `{"api_version": "1.0.0", "app_version": "2.2.0"}`，两轴并列可见。
平台 MAJOR 不必然意味着 API MAJOR，反之亦然。

### 其他代际标记（模块内部代号，不纳入平台版本）

| 层级 | 当前代数 | 依据（可核查） |
|:-----|:--------:|:---------------|
| **架构决策** | **ADR-048**（共 48 篇编号文档 + 8 组同号续篇，57 个 `.md`） | [docs/adr/index.md](docs/adr/index.md)，最新 ADR-048（品牌标识资产系统）日期 2026-12-18 |
| **数据库迁移** | **第 103 个 Alembic 版本文件** | `git ls-files backend/alembic/versions/*.py` = 103 |
| **AI 助手中心（模块 CHANGELOG）** | **v8.0.0** | [frontend/src/components/ai/features/CHANGELOG.md](frontend/src/components/ai/features/CHANGELOG.md)：`[8.0.0] - 2026-05-12` |
| **AI 助手中心（源码标记）** | **v9.0** | `KnowledgeGraph.tsx` / `usePerformanceMonitor.ts` / `useReportGenerator.ts` / `MemoizedChatMessage.tsx` / `GraphTab.tsx` 内标记 |
| **前端子系统** | **v8.0 → v9.0** | v8.0：`useFormulaManager` / `useOfflineManager` / `ChatInputArea` / `formulaTransformer` / `useKeyboardShortcuts`；v9.0：`KnowledgeGraph` / `usePerformanceMonitor` / `useReportGenerator` / `MemoizedChatMessage`（流式渲染引擎） |
| **智能引擎代际** | **V4** | `professionalIntelligenceEngineV4.ts`（最新）、`useThinkingProcessV3`、`ChatSidebarV4.tsx`、Hybrid NLP 引擎 V2 |
| **微信小程序** | 独立迭代中 | [ADR-028-微信小程序开发方案.md](docs/adr/ADR-028-微信小程序开发方案.md) 状态「📋 提案」 |

> ℹ️ 上表中的 `v8.0.0` / `v9.0` / `V4` 均为**模块内部代号**，与平台发布版本正交，
> 不驱动 CHANGELOG 与 git tag。是否将其并入统一版本体系留待 AI 模块下一次大版本时决策。

### 版本口径演变（已解决）

| 冲突项 | 历史说法 A | 历史说法 B | 处理结果 |
|:-------|:-----------|:-----------|:---------|
| 平台版本 | `package.json` = 1.0.0 | README = v2.0 | ✅ 以 `pyproject.toml` 既有的 `2.0.0` 为锚点统一，8 处一致，打 `v2.0.0` tag |
| `APP_VERSION` 环境变量 | `.env.example` 声明 | 运行时从不读取（死配置） | ✅ `Settings` 新增 `app_version_override`，环境变量已可生效 |
| 运行时 `app_version` | 硬编码 `"1.0.0"` | 构建产物实际 2.0.0 | ✅ 改为读取 `backend/app/version.py`，返回 `2.0.0` |
| 版本端点 | `/api`、`/api/v1/info` 未注册 | — | ✅ 修复 `_IncludedRouter.path` AttributeError，端点首次成功注册 |
| AI 模块版本 | README = v10.0 | 模块 CHANGELOG = v8.0.0 | ⏸️ 保留为正交轴，README 不再宣称 AI v10.0 |
| 引擎版本 | V2 / V3 / V4 混用 | 易被误读为平台 v4.0 | ⏸️ 登记为「引擎内部代号」，独立 ADR 待定 |
| 迁移数量 | 旧 README = 16 个 | 实测 = **103 个**（2026-12-21 复核） | ✅ 本文件已更正 |
| TS 错误数 | 旧 README = 140 个 | 实测 = **0 个** | ✅ 本文件已更正为 0 |

---

## 项目规模实测

> 统计方法：`git -c core.quotepath=false ls-files`（仅统计版本库跟踪文件，
> 不含 `node_modules` / `venv` / `__pycache__`；禁用路径转义以正确统计含中文名的文件）
> 统计时间：2026-12-21 ｜ 基准提交：**`fffe7f21`** ｜ 累计提交：**1,021 次**
>
> 较上轮（2026-10-28，567 次提交 / 1,731 跟踪文件）：**+454 次提交**，
> 跟踪文件 **1,731 → 9,077**（含 2026-12 新闻、目录 v2、品牌资产等新增模块）。

### 总量

| 维度 | 实测数量 |
|:-----|:--------:|
| Git 提交总数 | **1,021** |
| 发布标签（`git tag -l`） | **1**（仅 `v2.0.0`；`2.1.0` 与 `2.2.0` 已进 CHANGELOG 但未打 tag） |
| 后端 Python 文件（`backend/` 全部） | **1,682** |
| 后端应用代码（`backend/app/`，`.py`） | **861** |
| 后端 API 端点装饰器 | **949** |
| 前端源码文件（`frontend/src/`） | **1,801** |
| 前端测试文件（`__tests__` + `*.test.*` + `*.spec.*`） | **242** |
| 后端测试文件（`backend/tests/` + `app/tests/` + 根 `tests/`） | **314** |
| Alembic 迁移版本文件（`backend/alembic/versions/`） | **103** |
| 微信小程序源码（不含 `miniprogram_npm` 依赖） | **327** |
| 文档资产（`docs/`） | **738** |
| 架构决策记录（`docs/adr/`，`.md`） | **57**（编号 001–048 + 8 组同号续篇 + `index.md`） |
| GitHub Actions 工作流 | **2**（含 11 个 Job） |
| 版本治理脚本（`scripts/version/`） | **3** |

### 后端分层（`backend/app/`，861 个 `.py` 文件）

| 层 | 文件数 | 说明 |
|:---|:------:|:-----|
| `services/` | **441** | 业务服务，34 个子包 / 20+ 业务域 |
| `api/` | **142** | 路由层（顶层 64 / `v1/` 44 / `db_modules/` 16 / `ai_modules/` 15 / `public/` 3） |
| `core/` | **104** | 核心基础设施（配置/数据库/安全/RBAC/可观测/性能/实时/合规） |
| `models/` | **65** | SQLAlchemy ORM 模型 |
| `schemas/` | **22** | Pydantic Schema |
| `domain/` | **17** | 领域层（端口 + 领域模型，零外部依赖） |
| `infrastructure/` | **16** | 适配器实现 |
| `tests/` | 15 | 应用内测试 |
| `utils/` | 13 | 工具（加密/邮件/验证码/设备指纹/新闻安全） |
| `cqrs/` | 7 | 命令查询职责分离 + 事件处理器 |
| `application/` | 3 | 应用门面（`mobile_facade` / `rag_service`） |
| 其他（`data/` `factories/` `middleware/` `websockets/` `mcp_server/` + 根） | 16 | `main.py` / `version.py`（版本单一事实源，ADR-038）/ `__init__.py` / `mock_ai_responses` / `adapters_factory` / `data_masking` / `notification_handler` |

### 后端服务子域 Top（`backend/app/services/`，34 个子包）

| 子域 | 文件数 | 核心职责 |
|:-----|:------:|:---------|
| `ai/` | 163 | Agent 编排 / 算法 / 模型 / 对话 / RAG / 安全 / Prompt / Provider / 辨证 |
| `data_sources/` | 44 | TCMSP / DFBP / Open Food Facts / 图服务 / 法规 / 采集管线 / 药典剂量库 |
| `formula/` | 44 | 配伍 / 协同 / 营养 / 稳定性 / 口感 / 质量 / 安全预警 / LP 求解 / 内容本地化 |
| `ai_models/` | 25 | 神经网络引擎 / MCTS / 模拟退火 / 梯度下降 / PepInvent / 打分器 |
| `peptide_analyzer/` | 15 | 活性预测 / 安全预测 / ML 训练 / NumPy MLP / 真实数据源客户端 |
| `search/` | 13 | BM25 / 混合 / 向量 / ES / 流式 / 合规 / 中文 NLP / 食品原料检索 / TTL 缓存 |
| `import_engine/` | 12 | 导入适配器 / Celery 任务 / 映射器 |
| `mcp_server/` | 10 | MCP 域工具（成分/疾病/配方/药材/知识图谱 7 个 domain 模块） |
| `openfoodfacts/` | 9 | OFF 客户端 / 加载 / 本地化 / 映射 / 同步追踪 |
| `peptide_analysis_v2/` | 7 | 特征抽取 / 预处理 / UniProt / SwissProt |
| `batch/` / `sync/` | 6 / 6 | 批次溯源 ｜ 同步协议 / 冲突 / Diff |
| `kg/` | 5 | 图引擎 / 图查询 / 推理 Agent / 推理引擎 |
| `report/` / `compliance/` / `experiment/` | 5 / 4 / 4 | 报告与深度分析 ｜ 合规 ｜ 仪器解析 |

### 前端分层（`frontend/src/`，1,801 文件）

| 层 | 文件数 | 层 | 文件数 |
|:---|:------:|:---|:------:|
| `components/` | **854** | `hooks/` | 62 |
| `pages/` | **350** | `services/` | 49 |
| `i18n/` | **145** | `api/` | 55 |
| `utils/` | 74 | `types/` | 34 |
| `config/` | 31 | `stores/` | 26 |
| `styles/` | 23 | `theme/` / `theme-pro/` | 4 / 5 |

> 全 `frontend/src/` 测试文件合计 **242 个**（含各子目录内嵌 `__tests__/` 与 `*.test.*` / `*.spec.*`）。
> i18n 由「中英双语」升级为**中 / 英 / 德三语**（129 个语言包文件）。

### 前端组件域（`frontend/src/components/`，854 文件 / 32 域）

| 组件域 | 文件数 | 组件域 | 文件数 |
|:-------|:------:|:-------|:------:|
| **`ai/`** | **563** | `layout/` | 8 |
| `ui/` | 66 | `history-sidebar/` | 8 |
| `database/` | 59 | `search/` / `coa/` / `nutrition/` | 4 / 4 / 4 |
| `dashboard/` | 23 | `theme/` | 4 |
| `analytics/` | 22 | `experiment/` / `report/` / `sync/` | 3 / 2 / 2 |
| `academic/` | 19 | `molecule/` / `import/` / `file/` | 2 / 2 / 2 |
| `formula/` | 18 | 其余（batch / workflow / auth / team / mobile / integrations / notification / content / brand / seo） | 各 1–3 |
| **`catalog/`** | **13** | | |

> `catalog/` 与 `brand/`、`content/`、`seo/` 为 2026-11~12 新增域：
> 原料目录共享外壳、品牌标识统一渲染入口、内容管理护栏、SEO/GEO 注入助手。

### 后端文件分布（`backend/` 全量 2,086 个跟踪文件）

| 位置 | 文件数 | 位置 | 文件数 |
|:-----|:------:|:-----|:------:|
| `app/` | 935 | `scripts/` | 497 |
| `app/services/` | 441 | `tests/` | 254 |
| `static/` | 109 | `alembic/` | 107 |
| `app/api/` | 142 | `migrations/` | 25 |
| `app/core/` | 104 | `backend/` 根目录 | 71 |
| `app/models/` | 65 | `requirements*` | 17 |
| `app/data/` | 44 | 其余（`ml_artifacts`/`data`/`deploy`/`services`/`.github`/`reports`/`conf`/`config`） | 71 |

> 其中 Python 源文件共 **1,682 个**（`app/` 861 + `tests/` 249 + `scripts/` 497 +
> `alembic/` 103 + `backend/` 根目录 36）。
>
> **运行期产物已移出索引**（2026-10-25 仓库卫生治理）：`pg_data_new/` 971 +
> `coverage_measurements/` 95 + `pytest-of-Administrator/` 73 = **1,139 个文件**已
> `git rm --cached`（仅移出索引，磁盘文件保留），治理前占 `backend/` 跟踪文件的 39.4%。
> 三者均已加入 `.gitignore`。另将根目录 21 个一次性
> 临时输出/误操作产物移出索引并归档至 `backend/archive/trash-2026-10-25/`（52 文件
> 共 42.9 MB，磁盘保留）。
>
> **2026-12 再次治理**：7 个构建产物目录 / 675 个文件从版本控制移除（commit `e6dd60fb`），
> 过程产物加入 `.gitignore`（`c11ecfb7`）。

---

## 功能全景

### 交付端

| 端 | 目录 | 状态 | 说明 |
|:---|:-----|:----:|:-----|
| **Web 前端** | `frontend/` | 主交付 | React 19 + Vite 8 + TS 5.7，38 个一级页面域，中/英/德三语 |
| **微信小程序** | `miniprogram/` | 并行迭代 | 32 个自定义组件 + 3 个分包 + 14 个主包页面域 |
| **后端 API** | `backend/` | 主服务 | FastAPI，949 个端点，`/api/v1` 主前缀 |
| **公开内容面** | `backend/app/api/public/` | 2026-12 新增 | 匿名只读投影：莱茵新闻 + 食源肽目录（白名单字段，禁写） |

### Web 前端：38 个一级页面域

| 分类 | 页面域 |
|:-----|:-------|
| **AI 与研发** | `ai`（AI 助手中心）、`agent`（Agent 工作流）、`workflow`（可视化工作流）、`experiment`（实验管理）、`stability`（稳定性）、`peptide-structure`（肽链结构分析）、`ingredient`（成分分析） |
| **配方与产品** | `formula`（配方管理，最复杂域）、`batch`（批次）、`label` / `labels`（标签）、`terminology`（术语标准化） |
| **数据与知识** | `database`（数据检索中心，6 Tab）、`analytics`（数据分析，4 Tab）、`documents`（文档）、`regulations`（法规）、`compliance`（合规标准） |
| **公开原料目录** 🆕 | `peptide-catalog`（食源肽字典：辞条 / 家族 / 公开序列）、`herb-catalog`（中药材库目录） |
| **内容与品牌** 🆕 | `news`（莱茵新闻，三语公开栏目）、`content`（新闻管理端）、`home`（企业官网首页 + 5 栏目） |
| **企业与协作** | `organizations`（组织管理，6 Tab）、`teams` 相关、`invitations`（邀请）、`billing`（订阅计费）、`integrations`（集成）、`notification`（通知） |
| **系统与治理** | `dashboard`（首页仪表盘）、`settings`（设置）、`user`、`admin`（管理后台 + 合作意向分诊）、`auth`（认证）、`whitelist`（白名单预注册） |
| **公开与营销** | `landing`（落地页）、`public`（公开文档/FAQ/定价）、`radix-demo`（组件演示） |

### 2026-11 ~ 2026-12 新增能力矩阵

| 模块 | 交付内容 | 关键提交 / 依据 |
|:-----|:---------|:----------------|
| **食品原料库** | 全量 128 味富集；TCMSP OB%/DL 真实派生值（11 伪 → 86 真）；Wikimedia 图片 0 → 91/128；毒性分级 / 合规 / 过敏原；**专家字段级审校面板 + provenance 溯源表**；512 维语义嵌入 + 混合检索 | 2026-11-06 ~ 11-25，`市售产品` 系列 22 次提交 |
| **市售产品 / OFF** | OFF 在线实时搜索、详情抽屉多语种配料、NOVA 判定卡、多图切换、Open Prices 价格补全、零售全文检索 `search_vector` | 2026-11-07 ~ 11-25 |
| **食源肽数据库** | 机理证据等级徽章 + 筛选；DOI 逐条 / 数据库级 APD / PMID 审计**三档溯源**；PubMed 摘要逐字富集 505 行；理化属性（MW / 净电荷 / pI / 疏水性）过滤与排序；全库 CSV 导出；序列规范化列；3D 结构一键查看；**清除 7,633 条编造 DFBP 溯源 + 合成行定量值置空** | 2026-11-24 ~ 11-28，35 次 `peptides` 提交 |
| **中医辨证体系** | 证型扩展至 11 个（血瘀 / 阳虚寒盛 / 食滞胃脘 / 心脾两虚 / 肝阳上亢 …）；舌脉录入地基；体质 + 客观指标作为生成一等输入；**辨证推理链透明化**（体质→证型→治法→经典方）；君臣佐使剂量约束真正驱动 GA | 2026-11-25 ~ 11-26，`syndrome` 系列 |
| **莱茵新闻** 🆕 | 三语公开栏目 + 匿名只读 JSON/RSS/sitemap + EDITOR/REVIEWER/ADMIN 后台 + 6 态审核状态机（14 条合法转换，条件 UPDATE 防并发）+ 修订快照（保留 30 版）+ GEO 字段（answer/takeaways/FAQ/citations） | 2026-12-19，`9a3970ad` / `f268418b` / `93b2c294` |
| **公开原料目录 v2** 🆕 | 食源肽字典（L1 策展 60 条 / 5 分类 + L2 文献确证 291 条）+ 22 个食源家族视图 + 公开序列详情（12 白名单字段）；中药材目录（RMCHM 分类 → 条目 → 成分/靶点/疾病）；免登录可查，按登录态自动切外壳 | 2026-12-19，`f268418b` |
| **品牌标识系统** 🆕 | 20 个固定资产（full / mark / light / mono 按语境派生）+ 唯一渲染入口 `BrandLogo` + favicon / apple-touch / PWA manifest + `--color-brand-*` 令牌层（标识蓝 `#3D3E99` 与功能青瓷刻意分离） | ADR-048，2026-12-18 ~ 12-19 |
| **合作意向分诊** 🆕 | 管理端读侧队列（筛选 / 排序 / 分页 / 详情 / 批量）+ `new → contacted → closed` 状态机（行锁 + 部分唯一索引）+ CSV 导出（防公式注入）+ 新询价站内通知 | 2026-12-18，`cf2a572d` / `90ff1700` |
| **首页设计系统** 🆕 | 设计语言「素笺 · 釉色 · 界格」：暖白纸底 + 青瓷釉色（降彩度 30%）+ 12 栏界格 + **九档字阶**（`type-scale.css` 唯一权威）+ 幕标章回结构（据 / 术 / 合）+ Hero 图版三条编码律 | 2026-12-15 ~ 12-18，`2b0724d8` / `427bf97a` |
| **GEO 预渲染** 🆕 | 构建期无浏览器预渲染 **18 页**（3 首页 + 5 栏目 × 3 语）+ hreflang 四标签互指 + JSON-LD `@graph` + `robots.txt` 放行 11 个 AI 爬虫 + `llms.txt` + `landing:guard` 6 项防退化 | ADR-047，2026-12-03 |
| **三语 i18n** 🆕 | 中 / 英 / 德 129 个语言包（43 命名空间 × 3）+ `localePrefixes.ts` 唯一权威 + URL 前缀优先判定 + 三层护栏（key 守卫 / 页面断言 / 硬编码扫描） | 2026-12-15 ~ 12-19 |

> 🆕 标记为 2026-10-28 之后新增或重构的模块。

### AI 智能助手中心（`/ai`，核心模块）

位于 [frontend/src/components/ai/features/](frontend/src/components/ai/features/)，443 个文件（`components/ai/` 全域 563）。
Tab 入口定义于 `features/` 顶层：

| Tab | 组件 | 能力 |
|:----|:-----|:-----|
| **智能对话** | `ChatTab.tsx` | 流式响应（`MemoizedChatMessage` v9.0 流式渲染引擎）、思考过程可视化 V3、多会话管理、斜杠命令、@引用回复、文件上传、命令面板、语言切换 |
| **配方生成** | `GenerateTab.tsx` | 遗传算法 / 多目标 / 神经网络多模式、多候选批量生成与对比、帕累托前沿、约束面板、算法配置、配方解释、版本管理、多格式导出 |
| **多目标优化** | `MultiObjectivePanel.tsx` | 帕累托前沿、目标权重、收敛分析 |
| **遗传算法** | `GeneticAlgorithmPanel.tsx` | 种群 / 适应度 / 选择-交叉-变异可视化、GA 图表 |
| **敏感性分析** | `SensitivityAnalysis.tsx` | 单因子滑块实时重算、龙卷风图、场景对比 |
| **安全合规检查** | `SafetyTab.tsx` | 成分安全审查、禁忌检测、过敏原识别、风险矩阵、合规仪表盘、批量检测、安全报告 |
| **协同功效分析** | `SynergyTab.tsx` | 协同/拮抗效应、雷达图、功效网络、推荐参数面板 |
| **口感预测** | `TastePredictTab.tsx` | 口感评分、3D 风味雷达（`FlavorWheel3D`）、偏好学习 |
| **稳定性评估** | `StabilityPredictTab.tsx` | 稳定性评分、时间序列、降解曲线、龙卷风敏感性 |
| **学术报告** | `AcademicReportTab.tsx` | 模板引擎 v1.0、版本控制与 Diff、PDF/Word 导出 |
| **Agent 工作流** | `AgentWorkflowTab.tsx` | 多智能体编排可视化、工作流节点、React Chain |
| **配方向导** | `FormulaWizard.tsx` | 分步配置（功效目标 → 约束 → 高级选项）、权重拖拽、预设保存 |
| **候选对比** | `CandidateComparison.tsx` | 多候选并排、雷达叠加、成分差异高亮、帕累托散点 |

**专业版对话组件**（`features/components/pro/`，22 个文件）：
`ChatMessages` / `ChatInputPro` / `ChatSidebar` / `ChatSidebarV4` / `MarkdownRenderer`（零依赖）/ `TypewriterText`（打字机 + 跳过）/ `ChatHistory` / `MessageList` / `MessageBubble` / `ReasoningRow` / `InlineReasoningRow` / `DetailsPanel` / `ComposerStatusBar` / `FollowUpSuggestionsBar` / `FormulaCard` / `EnhancedContentRenderer` / `ThinkingProcess` / `WorkflowNodeVisualizer` / `DSActions`

**结构化消息块**（`features/components/structured/blocks/`）：
`HeaderBlock` / `ListBlock` / `DataTableBlock` / `MetricsBlock` / `CalloutBlock` / `DividerBlock` / `TimelineBlock` / `ChartBlock` / `SynergyChartBlock` / `IngredientDetailBlock`

使用方式：`import { ChatMessages } from './components/pro'`

### RAG 知识库（知识检索子系统）

后端 `services/ai/rag/`，ChromaDB + FastEmbed 本地 embedding，共 19 个模块文件（**全部已跟踪**）
（核心 8 + Phase 5 三件套 + 服务级增强 6 + 服务级测试 1 + `__init__`）。

| 分组 | 模块 | 职责 |
|:-----|:-----|:-----|
| **核心** | `rag_service` / `vector_store` / `embedding_service` | 检索编排 / 向量库 / 本地 embedding |
| | `document_processor` / `document_version_manager` / `seeder` / `models` / `_chroma_compat` | 文档处理 / 版本管理 / 种子注入 / 数据模型 / Chroma 兼容层 |
| **Phase 5**（2026-10-26） | `benchmark` / `monitor` / `README` | 性能基准框架 / 监控告警服务 / 系统文档 |
| **服务级增强** | `batch_importer` / `incremental_indexer` / `pubmed_adapter` / `reranker` / `rate_limiter` / `formula_rag_hook` | 批量导入 / 增量索引 / PubMed 适配 / 重排序 / 速率限制 / 配方 RAG 钩子 |
| **部署配置** | `backend/.env.rag.example` / `backend/Dockerfile.rag` / `backend/requirements-rag.txt` / `backend/scripts/seed_rag_formula_docs.py` | 环境变量 / 容器化 / 依赖 / 配方文档种子 |
| **服务级测试** | `test_rag_e2e.py` | 服务级端到端（TestClient + 真实 PostgreSQL + 隔离 ChromaDB） |

**服务级端到端闭环（2026-10-28）**：
A 未登录鉴权 401 ✅ → B 种子注入 330 块 + 检索可见 ✅ → C 跨租户隔离 ✅ → D 种子禁删 403 ✅ →
E 平台库 `safety_off` 结构化报告 ✅ → F 缓存键 / `name_cn` / 分块截断（≤1200 字）✅。
**P0-1..P0-5 + P1-6 全部闭环**，P0/P1/P2/P3 主体项修复完成；剩余为非功能性项（LLM 超时、reranker 缺装、平台库字段补全度）。

> ✅ **版本管理状态**：已纳入版本管理（2026-10-28，`git add`）：rag/ 全部 19 个模块文件 +
> 部署配置（`.env.rag.example` / `Dockerfile.rag` / `requirements-rag.txt`）+ 种子脚本
> `seed_rag_formula_docs.py` 均已跟踪，计入 `git ls-files` tracked 计数。

### 微信小程序

| 维度 | 实测 |
|:-----|:-----|
| 自定义组件 | **32 个**（含 Apple 系列设计语言组件 + `GlobalIcons` 统一图标） |
| 主包页面域 | **14 个** |
| 分包 | **3 个**：`chat`（对话）、`formulas`（配方列表/详情）、`ingredient`（成分分析） |
| 源码文件（不含 npm 依赖） | **327 个** |

**组件清单**：`AppleButton` / `AppleCard` / `AppleList` / `AppleNavBar` / `AppleSearchBar` / `Avatar` / `Badge` / `Button` / `Card` / `Checkbox` / `Divider` / `EmptyState` / `ErrorBoundary` / `FormulaCard` / `GlobalIcons` / `HealthScore` / `Icon` / `Input` / `LazyImage` / `Loading` / `Modal` / `NavBar` / `NutritionLabel` / `ProgressBar` / `Radio` / `SkeletonLoader` / `Stepper` / `Switch` / `Tabs` / `Tag` / `Toast` / `VirtualList`

**主包页面**：`index` / `search` / `database`（+`herb-detail`）/ `compliance` / `constitution`（体质辨识）/ `calendar` / `compare` / `profile`（+`history` / `favorites` / `feedback`）/ `settings` / `login` / `agreement` / `privacy` / `icon-showcase`

> 已按计划完成「数据检索中心」与「合规标准」两个主项目模块在小程序端的落地（对应 `pages/database` 与 `pages/compliance`）。

### 后端能力域

| 域 | 关键模块 |
|:---|:---------|
| **AI 服务** | `services/ai/` — Agent 编排（14 工具 + MCP 桥）、算法库（GA/NSGA-3/MOEA-D/MCTS/贝叶斯/LP/统一优化器 + MILP 剂量精修）、模型（GAN 判别器/自回归生成器/RL 调参/信号编码器）、对话引擎、RAG、安全（Prompt 防护/输出过滤/指令层级/批量检查/**`safety_gate` + `herb_whitelist` + `canonical_names`**）、**辨证（`syndrome/syndrome_induction`）**、**配方智能（`formula_intelligence`）**、**偏好向量（`preference_vector_service`）** |
| **配方引擎** | `services/formula/` — 七步引擎、协同引擎 + 计算器、营养引擎 + 缓存、稳定性预测、口感预测、功效模拟、框架引擎、质量引擎、保存引擎、色香引擎、PK/PD 数据库、LP 求解器、多算法编排器、安全预警系统、**内容本地化（`content_localization`）**、**安全检查构建器（`safety_check_builder`）** |
| **肽分析** | `peptide_analyzer/` + `peptide_analysis_v2/` — 活性预测、安全预测、NumPy MLP、真实 ML 训练、SwissProt/UniProt 客户端、特征抽取、预处理、**活性归属解析（`activity_resolver`）** |
| **数据源** | `data_sources/` — TCMSP / DFBP / Open Food Facts / 图服务 / 中国法规 / 自动同步 / 采集管线 + 校验器、**SymMap 关系（`symmap_relations`）**、**药典剂量库（`herb_dosage_database`）** |
| **搜索** | `search/` — BM25 / 混合 / 向量 / ES / 流式 / 中文 NLP / 合规引擎 v1/v2 / 搜索分析 / 优化器、**食品原料检索（`food_search` + 拼音）**、**TTL 缓存** |
| **知识图谱** | `kg/` — 图引擎、图查询、推理 Agent、推理引擎 |
| **实验与批次** | `experiment/`（ANIML/JCAMP 解析 + 信号处理）、`batch/`（批次/样本追踪/自定义字段/价格影响）、`doe/`（实验设计）、`coa_generator` + `coa_service`（COA） |
| **合规与营养** | `compliance/`（合规引擎 + 预设约束）、`nutrition/`（营养数据库 + 标签生成 + 导出）、`label_check` / `label_generator` |
| **公开内容面** 🆕 | `public/` — 莱茵新闻（`news_service` 1460 行：状态机 / 三语回退 / L1 TTL 缓存 / ETag / 阅读去重 / 预览 token）、新闻管理端（`news_admin_service` 2132 行：乐观锁 / 内容锁 / 修订 / 审计 / 译文 / 60s 定时发布）、公开肽目录投影（`public_read_rate_limit`） |
| **商务线索** 🆕 | `api/collaboration.py` — 公开 POST（IP 限流 5/600s + 邮箱去重 + 冷却）与管理端分诊队列（状态机 + CSV 导出 + ADMIN 站内通知） |
| **企业能力** | `multi_tenant/`（隔离策略 + 租户 AI 配置 + 配额）、`sync/`（协议 + 冲突 + Diff + 变更队列）、`team/`、`version/`、`notification/`（@提及解析）、`audit_service` |
| **扩展框架** | `plugin_registry/`、`mcp_server/`（**7 个 domain 工具模块**）、`fact_engine/`、`import_engine/`（适配器 + Celery）、`document_extractor/` |
| **架构分层** | `domain/`（端口：agent/bot/herb/knowledge/mobile/rag/sensory/registration）、`infrastructure/`（适配器实现 + 事件总线 + 微服务网关）、`cqrs/`（事件处理器 + 查询）、`application/`（门面） |

### 后端 API 域

`backend/app/api/` 共 142 个文件、949 个端点：

- **顶层路由（64 个文件）**：`auth` / `oauth2_auth` / `users` / `user_settings` / `formulas` / `ingredients` / `experiments` / `ai` / `chat` / `databases` / `knowledge_base` / `knowledge_graph` / `search` / `search_analytics` / `dashboard` / `workflows` / `notifications` / `websocket` / `analytics` / `analytics_scheduler` / `organizations` / `teams` / `integrations` / `file_generator` / `attachments` / `comments` / `comment_likes` / `activity` / `categories` / `tags` / `terminology` / `admin` / `audit` / `enterprise` / `pre_register` / `pre_register_admin` / `whitelist` / `sync` / `articles` / `api_version` / `router_registry` + **肽模块 7 个**（`peptides` / `peptide_analysis_routes` / `peptide_design_routes` / `peptide_structure_routes` / `advanced_peptide` / `food_peptide_routes` / `pepinvent`）+ `lab_validation` / `formula_integration` / `formula_validation` / `coa_routes` / `herb_food` / `herb_images` / `rmchm_images` / `mobile` / `rag_router` + 🆕 **`news_admin`**（780 行 / 33 路由）/ **`collaboration`**（合作意向）/ **`homepage`**（官网栏目数据）
- **`v1/`（44 个文件）**：企业级路由 — `ai_task` / `agent` / `bot` / `group` / `batches` / `samples` / `tasks` / `task_group` / `doe` / `experiment_data` / `formula_cases` / `ingredient_analysis` / `kg` / `report` / `report_export` / `document` / `import` / `compliance` / `label` / `label_check` / `stability` / `metrics` / `usage` / `quota` / `tenant` / `version` / `sync` / `team` / `team_dashboard` / `notification` / `websocket` / `workflow_exec` / `plugin` / `mcp` / `admin_mcp` / `github_mcp` / `data_flywheel` / `fact_engine` / `explainability` / `core` / `query` / `mo_stream` / `ray`
- **`db_modules/`（16 个文件）**：数据检索中心 — `herbs`（TCMSP/SymMap/药食同源）/ `compounds` / `peptides` / `cfam_herbs` / `database_extras`（RMCHM/CFAM/药材图片）/ `food_materials` / `retail_products` / `pantry`（收藏）/ `openfoodfacts` / `search`（统一搜索 + 知识图谱 + 同步）/ `dashboard`（热度排行 + 趋势 + 数据质量）/ `sync` / `import_db` + 🆕 `_redaction`（公开字段脱敏）/ `peptide_type_stats`（肽分档统计）
- **`ai_modules/`（15 个文件）**：`chat` / `generation` / `generation_v2` / `optimization` / `genetic` / `recommendations` / `coordination` / `experiment` / `models_and_tools` / `versions` / `demo` / `utility_endpoints` / `outbound_guard` + 🆕 `formula_intelligence`（配方校验 + 知识检索）/ `report_analysis`（深度分析）
- **`public/`（3 个文件）** 🆕：**匿名只读投影**统一挂载点，共享 `APIRouter(prefix="/public")`；`news.py`（570 行：列表 / 详情 / 分类 / 标签 / sitemap.xml / rss.xml / 预览 / 阅读上报）+ `peptide_catalog.py`（515 行：公开肽目录 L2）；响应一律**白名单字段**、绝不 `model_dump` ORM、`Cache-Control: public, max-age=300`、禁 DDL/DML

---

## 技术架构

### 系统架构全景

```
┌─────────────────────────────────────────────────────────────────┐
│                        交付端                                    │
│   Web 前端 (React 19 + TS 5.7 + Vite 8 + Tailwind 4)            │
│   · 38 页面域 · 中/英/德三语 · 构建期预渲染 18 页 (ADR-047)      │
│   微信小程序 (原生 + 32 组件 + 3 分包)                           │
└───────────────────────────────┬─────────────────────────────────┘
                                │ REST / WebSocket / SSE
┌───────────────────────────────▼─────────────────────────────────┐
│                     后端 (FastAPI 0.115 / Python 3.12)          │
│                                                                  │
│   api (142 文件 / 949 端点)                                     │
│     顶层 64 │ v1/ 44 │ db_modules/ 16 │ ai_modules/ 15 │ public/ 3 │
│                                                        ↑ 匿名只读投影 │
│   application (门面) ─── core (104 模块基础设施)               │
│        │                    │                            │      │
│   domain (端口) ─────── infrastructure (适配器)              │
│        │                    │                            │      │
│   cqrs (事件/查询) ── services (441 文件 / 34 子包)          │
│                              │                              │    │
│   models (65 ORM) ─── schemas (22 Pydantic)                 │
└───────────────────────────────┬─────────────────────────────────┘
                                │
        ┌───────────────┬───────┴───────┬────────────────┬─────────┐
        ▼               ▼               ▼                ▼         ▼
   PostgreSQL 16     Redis 7        ChromaDB        Neo4j (可选)  Elasticsearch (可选)
   16+ 迁移表         缓存/队列      向量检索           知识图谱       全文搜索
        │
        └── Alembic 103 个迁移版本
```

### 后端架构模式

- **六边形架构（Ports & Adapters）**：`domain/`（端口 + 领域模型，零外部依赖）↔ `infrastructure/`（适配器）↔ `application/`（门面）
  - 注：[ADR-001 六边形架构重构](docs/adr/ADR-001-六边形架构重构.md) 状态为「⏸️ 已暂停」，当前为**渐进式落地**状态（17 个领域端口 + 16 个适配器已存在）
- **DDD 有界上下文**：[ADR-004](docs/adr/ADR-004-领域驱动设计有界上下文划分.md)
- **CQRS + 事件驱动**：`cqrs/handlers/`（`formula_updated_handler` / `event_handlers`）+ `infrastructure/event_bus.py` + `microservice_event_bus.py`
- **应用工厂**：`app/main.py` → `create_app()` + `lifespan` 生命周期（数据库初始化 / CDC 监听 / 缓存 / WebSocket / 延迟路由注册）
- **路由注册**：`api/router_registry.py` 自动发现注册 + `main.py` 内 36 处 `include_router` / `prefix`

### 应用生命周期（`backend/app/main.py`）

| 阶段 | 操作 | 模块 |
|:-----|:-----|:-----|
| 启动 | 日志初始化 + 版本打印 | `core/observability/logging_config` |
| 启动 | 数据库初始化（建表 / 种子数据） | `core/database/init_db` |
| 启动 | CDC 变更捕获监听器 | `core/compliance/cdc_listener` |
| 启动 | 缓存服务初始化 | `core/performance/cache_system` |
| 启动 | WebSocket 连接管理器 | `core/realtime/websocket_manager` |
| 启动 | 延迟注册非关键路由 | `api/register_lazy_routers` |
| 关闭 | CDC / WebSocket / 缓存有序关闭 | — |

### 中间件链

```
请求 → analytics_response_time → audit_middleware → error_handler (全局异常)
     → rate_limiter (速率限制) → CORS → security_middleware (安全响应头)
     → encoding (UTF-8 强制) → error_alert → health_check
     → 路由处理
```

### 前端架构

```
ErrorBoundary
  └── ThemeProvider          (Design Token + 主题令牌双源收敛, ADR-036/037)
      └── QueryClientProvider (TanStack Query)
          └── ToastProvider
              └── ShortcutHelpProvider
                  └── RouterProvider  (React Router v7 Data Router)
                      └── ToastContainer
```

**路由守卫与站点根入口**

| 守卫 | 范围 | 逻辑 |
|:-----|:-----|:-----|
| `RootRoute` | `/`、`/en`、`/de` | **对任何身份都渲染企业官网首页（HomePage）**，不重定向。进入工作台由首页导航 CTA、应用壳侧边栏「官网首页」与登录动作承担（2026-12 修复：此前登录用户访问 `/` 会被弹到 `/dashboard`，导致登录后再也看不到官网首页） |
| `AuthGuard` | 受保护子路由 | 未认证 → `/login`；persist 恢复中 → Loading |
| `GuestGuard` | `/login`、`/forgot-password` | 已登录 → `/dashboard` |
| `AdminGuard` | `/users`、`/audit-logs`、`/collaboration-inquiries` | 非 ADMIN → `/dashboard` |
| `ContentGuard` 🆕 | `/content/news/*` | 仅 `editor` / `reviewer` / `admin`（后端 `require_permissions` 为最终裁决） |
| `PlanGuard` 🆕 | `/analytics`、`/peptide-structure` | 套餐能力校验，未授权显示升级提示 |

**公开路由（无守卫）** 🆕

| 路由 | 说明 |
|:-----|:-----|
| `/news`、`/news/category/:slug`、`/news/t/:tag`、`/news/:slug`（+`/en`、`/de`） | 莱茵新闻三语公开栏目 |
| `/peptide-dictionary`、`/peptide-dictionary/:code`、`/peptide-dictionary/sequence/:code`（+`/en`、`/de`） | 食源肽字典（辞条 / 公开序列） |
| `/herb-dictionary`、`/herb-dictionary/:id`（+`/en`、`/de`） | 中药材库目录 |
| `/platform`、`/innovation`、`/data`、`/stories`、`/about-platform`（+`/en`、`/de`） | 企业官网 5 个栏目页（构建期预渲染） |

> 原料目录使用 `CatalogRouteShell`：已登录 → `MainLayout`，游客 → `PublicLayout`，会话恢复中先占位。

**关键 npm 脚本**（`frontend/package.json`）

| 命令 | 用途 |
|:-----|:-----|
| `dev` / `preview` | 开发（`:3000`）/ 预览 |
| `build` | 生产构建 = `tsc -b && vite build && node scripts/home-snapshot.mjs`（**含 18 页 GEO 预渲染**） |
| `build:prerender` | 跳过 `tsc` 的预渲染构建 |
| `lint` / `typecheck` | ESLint 9 flat config / `tsc -b --noEmit` |
| `test` / `test:watch` / `test:coverage` / `test:ci` / `test:ui` | Vitest 系列 |
| `test:e2e` / `test:e2e:ui` | Playwright（四浏览器） |
| `theme:gate` / `theme:gate:m1` / `theme:gate:ci` | **主题门禁**（含 `--require-render` 渲染强制校验） |
| `theme:audit:css` / `theme:validate` | 主题隔离审计 / 令牌校验 |
| `ui:guard` / `ui:guard:baseline` | **UI 一致性守卫**（基线对比） |
| **`i18n:guard`** 🆕 | **三语 key 一致性守卫**（Vite SSR 真加载模块，非正则） |
| **`landing:guard`** 🆕 | 落地页守卫：数据真实性 / 路由死链 / JSON-LD / 暗色残留 / **prerender 防退化** |
| **`prerender:landing`** 🆕 | Playwright 渲染 `/landing` → 静态 HTML |
| **`build:pep-section`** 🆕 | 肽段静态章节生成 |
| **`build:landing-static`** 🆕 | 落地页静态化全链路（build → prerender → pep-section → guard） |
| `audit:lighthouse` | Lighthouse 性能审计 |
| `build:optimized` | Terser 优化构建 |
| `postinstall` | 安装后钩子 |

### GEO 预渲染与三语 URL（ADR-047）

首页原为 CSR 空壳（生产 HTML 仅 8.8KB），不执行 JS 的生成式爬虫只能抓到空白页。方案：**构建期预渲染、无浏览器依赖**（否决 `vite-plugin-prerender` 的 Chromium 重依赖与 Next/Remix SSR 的部署冲突）。

| 项 | 实现 |
|:---|:---|
| 预渲染范围 | **18 页** = 3 首页（`/`、`/en`、`/de`）+ 5 栏目 × 3 语（`platform` / `innovation` / `data` / `stories` / `about-platform`） |
| 文案来源 | 单一事实源 `src/i18n/*/pages/home.ts`，Node 22 `--experimental-strip-types` 加载，**不复制字符串** |
| 注入内容 | `<head>` 全套（title / description / canonical / og / twitter / JSON-LD `@graph`）+ `#root` 内首屏可见快照（带 `data-prerendered` 标记） |
| 幂等 | `stripAllPrerender` 先剥除所有预渲染块再注入，防跨页正文污染 |
| hreflang | 四标签互指（`zh-CN` / `en-US` / `de-DE` / `x-default→zh`）+ `og:locale:alternate` |
| 三语 URL | `zh` 无前缀 / `en` → `/en` / `de` → `/de`；`localePrefixes.ts` 为唯一权威 |
| nginx | 精确 `location = /en`、`= /de`（尾斜杠 301）+ 5 栏目正则直吐静态页，不进 SPA |
| 爬虫入口 | `robots.txt` 显式放行 **11 个 AI / 生成式爬虫**（GPTBot / OAI-SearchBot / ClaudeBot / PerplexityBot / Google-Extended / Applebot-Extended / cohere-ai / Bytespider 等）+ `llms.txt` |
| 防退化 | `landing:guard` 6 项：数据真实性黑名单 / 路由死链 / JSON-LD 单一来源 / 暗色 `#fff` 残留 / 静态页双源一致 / **prerender 13 区块齐备 + URL 全 apex** |

### 前端技术栈

| 层级 | 技术 | 版本 |
|:-----|:-----|:----:|
| 框架 | React / React DOM | ^19.2.4 |
| 路由 | React Router DOM | ^7.6.1 |
| 语言 | TypeScript | ^5.7.3 |
| 构建 | Vite / @vitejs/plugin-react | ^8.0.10 / ^6.0.1 |
| 样式 | TailwindCSS + @tailwindcss/vite + @tailwindcss/postcss | ^4.1.8 / ^4.2.2 / ^4.3.3 |
| 状态管理 | Zustand | ^5.0.5 |
| 服务端状态 | @tanstack/react-query | ^5.101.0 |
| 表格 / 虚拟滚动 | @tanstack/react-table / @tanstack/react-virtual | ^8.21.3 / ^3.13.24 |
| 设计系统 | Radix UI（16 个原语包）+ class-variance-authority + clsx + tailwind-merge | — |
| 图标 | lucide-react / @ant-design/icons | ^0.525.0 / ^6.3.2 |
| 3D | three + @react-three/fiber + @react-three/drei + @use-gesture/react | ^0.160.0 / 9.7.0 / 10.7.8 / ^10.3.1 |
| 图表 | Recharts / d3 | ^2.15.3 / ^7.9.0 |
| 动效 | framer-motion | ^12.40.0 |
| 拖拽 | @dnd-kit/core + sortable + utilities | ^6.3.1 / ^10.0.0 / ^3.2.2 |
| 国际化 | i18next + react-i18next（**中 / 英 / 德三语**，43 命名空间） | ^26.2.0 / ^17.0.8 |
| HTTP / 安全 | axios / dompurify | ^1.10.0 / ^3.4.2 |
| 导出 | jspdf + jspdf-autotable / exceljs / docx / html2canvas / qrcode | ^4.2.1 / ^5.0.7 / ^4.4.0 / ^9.6.1 / ^1.4.1 / ^1.5.4 |
| 搜索 / 工具 | fuse.js / date-fns / lodash-es | ^7.3.0 / ^4.1.0 / ^4.18.1 |
| 监控 | @sentry/react + @sentry/tracing / web-vitals | ^10.66.0 / ^7.120.4 / ^5.2.0 |
| 无障碍 | @axe-core/react + axe-core | ^4.11.3 / ^4.11.4 |
| 测试 | Vitest + @vitest/coverage-v8 / @testing-library/react / @playwright/test | ^3.2.4 / ^16.3.2 / ^1.59.1 |
| 代码质量 | ESLint + typescript-eslint / tsx / terser / rollup-plugin-visualizer | ^9.39.4 / ^8.58.0 / ^4.23.15 / ^5.46.1 / ^7.0.1 |

### 后端技术栈

| 层级 | 技术 | 版本 |
|:-----|:-----|:----:|
| 框架 | FastAPI | ==0.115.0 |
| ASGI | uvicorn[standard] | ==0.30.0 |
| ORM | SQLAlchemy[asyncio] + asyncpg | ==2.0.35 / ==0.29.0 |
| 验证 | Pydantic + pydantic-settings + jsonschema | ==2.9.0 / ==2.5.0 / ==4.23.0 |
| 迁移 | Alembic | ==1.13.2 |
| 认证 | python-jose[cryptography] + bcrypt + email-validator | ==3.3.0 / ==4.2.0 / >=2.0.0 |
| HTTP | httpx / aiohttp | ==0.27.2 / ==3.14.5 |
| 数值 | numpy / scipy / pandas | ==1.26.4 / ==1.14.0 / >=2.0.0 |
| 向量检索 | ChromaDB + fastembed | ==0.5.0 / ==0.8.0 |
| 中文 NLP | jieba | ==0.42.1 |
| 化学信息学 | RDKit + SELFIES + Peplink | >=2023.9.0 / >=2.1.1 / >=0.1.2 |
| 可观测 | OpenTelemetry API/SDK + Sentry | ==1.28.0 / >=1.44.0 |
| 任务/缓存 | Celery + Redis + APScheduler + cachetools | >=5.3.0 / >=4.6.0 / ==3.10.4 / >=5.3.0 |
| 文档导出 | python-docx + reportlab + openpyxl + pdfminer.six | ==1.1.2 / ==4.2.5 / ==3.1.5 / ==20240706 |
| 安全扫描 | pip-audit + bandit + psutil | >=2.7.0 / >=1.7.0 / >=5.9.0 |
| 测试 | pytest + pytest-asyncio + pytest-cov + pytest-mock + factory-boy + freezegun + testcontainers | ==8.3.3 / ==0.24.0 / ==6.0.0 / ==3.14.0 / ==3.3.1 / ==1.5.1 / ==4.8.1 |

依赖声明分片：`requirements.txt`（42 项主依赖）+ `requirements-clean.txt` + `requirements-dev.txt` + `requirements/{base,api,db,ml,dev,prod}.txt`

> ⚠️ **依赖声明缺口**：`torch` 在源码中被 9 个文件 `import`（含 `services/ai/models/pytorch_generator.py`），
> 但 `requirements*.txt` **未声明 torch**；`transformers` 在源码中 0 引用但旧 README 曾列为依赖。
> 需核实 torch 的实际安装来源并补入依赖声明。详见 [已知技术债务](#已知技术债务)。

---

## 迭代里程碑时间线

> 数据来源：`git log`（1,021 次提交，2026-06-10 → 2026-12-19）+ [docs/adr/index.md](docs/adr/index.md)

### 提交分布

| 月份 | 提交数 | 占比 |
|:-----|:------:|:----:|
| 2026-06 | 25 | 2.4% |
| 2026-07 | 48 | 4.7% |
| 2026-08 | 150 | 14.7% |
| 2026-09 | 136 | 13.3% |
| 2026-10 | 284 | 27.8% |
| **2026-11** | **255** | **25.0%** |
| **2026-12** | **123** | **12.0%** |

| 提交类型 | 数量 | 类型 | 数量 |
|:---------|:----:|:-----|:----:|
| `fix` | 433 | `chore` | 78 |
| `feat` | 231 | `refactor` | 49 |
| `docs` | 97 | 其他 | 63 |
| `design` | 11 | `test` | 22 |
| `i18n` | 2 | `style` / `perf` / `build` / `data` | 9 |

> `fix` 仍占约 42%，但 2026-11 ~ 12 的 `feat` 占比显著回升（151 次）——
> 项目从「打磨整改期」转入**功能扩张 + 数据诚信治理并行期**。
> 2026-11-25 起建立 [开发规划路线图](docs/开发规划路线图_2026-11-25.md)「批次制」治理，
> 已完成 **51 批**，每批含 `docs(roadmap)` 回写。

### 关键里程碑

| 日期 | 事件 | 依据 |
|:-----|:-----|:-----|
| **2026-06-10** | 项目初始化 `71ddbb4` | `git log --max-parents=0` |
| **2026-06-05** | 架构奠基：ADR-001~005（六边形架构 / 事件驱动 / 数据分类分级 / DDD 有界上下文 / 可观测性） | ADR 001–005 |
| **2026-06-15** | 基础设施：ADR-006~010（认证授权 / 数据库迁移 / CI-CD / 前端架构 / AI-ML 集成） | ADR 006–010 |
| **2026-06-30** | 架构收敛决策 | ADR-011 |
| **2026-05-11 / 05-12** | AI 助手中心 v7.0.0 → v8.0.0（插件架构、流式引擎、多会话、报告引擎、i18n、a11y） | AI CHANGELOG |
| **2026-07-25** | 微信小程序开发方案立项（状态：提案中） | ADR-028 |
| **2026-08-15** | 主题系统统一专项：ADR-012~016（精简统一 / 完整性补齐 / 组件级迁移 / 完整性审计 / 深度审计） | ADR 012–016 |
| **2026-08-16** | Dashboard + 配方详情页深度开发：ADR-017~026（含 TS 错误修复、Hooks 顺序修复、配方详情页 Phase 3） | ADR 017–026 |
| **2026-08-23** | Radix UI / shadcn-ui 设计系统迁移 | ADR-027 |
| **2026-08-28** | 配方详情页成分列表 Tab UI 修复（034 + 034b 双层修复） | ADR 034 / 034b |
| **2026-09-05** | AI 对话架构融合（ADR-012b）+ 微信小程序方案（ADR-028b） | ADR 012b / 028b |
| **2026-09-21** | AI 对话框架重构（ADR-029 实现篇 + 029b 方案篇） | ADR 029 / 029b |
| **2026-09-22** | 配方在线验证工作流架构设计 | ADR-030b |
| **2026-09-23 ~ 09-30** | 配方详情页 UI-UX 三轮重构：ADR-031（重构）→ 032（全面优化）→ 033（深度审查与修复）→ 035（CSS 布局深度优化） | ADR 031–035 |
| **2026-09-17** | 食源性多肽肽链结构分析模块立项（独立开发后合并模式） | 项目记忆 |
| **2026-10-02** | 主题令牌治理收官：ADR-036（双源收敛 + 生成器 L0 名映射）→ ADR-037（页头表面令牌） | ADR 036 / 037 |
| **2026-10-24** | AI 阈值集中化重构启动（`deepThinkingService` 深度思考置信度） | commit `f7e1b18` |
| **2026-10-25** | AI 阈值集中化重构完成（14 个引擎）+ 已知成分接入后端稳定性数据库 | commits `f7e1b18` → `05a7759` |
| **2026-10-25** | 🏷️ **首个正式发布 `v2.0.0`**：建立语义化版本体系（8 承载点 + 3 脚本 + CI 门禁）、补 LICENSE、建 CHANGELOG | ADR-038 / CHANGELOG.md |
| **2026-10-26** | 版本治理加固 + 仓库卫生治理 + 发布文档集（`3d3d810`）；提交钩子从未执行的修复与单一权威合并（`ed219ed`） | commits `3d3d810` / `ed219ed` |
| **2026-10-27** | RAG 修复：翻译体系 / UI 主题 / Markdown 排版三大问题 | commit `216c247` |
| **2026-10-28** | 🧭 **RAG 知识库服务级端到端闭环**：Phase 5 收尾（基准/监控/文档/部署）+ P0-1..P0-5 + P1-6 服务级实测通过 + P0/P1/P2/P3 主体项全部修复 | `reports/rag-*.md` |
| **2026-10-30** | 🏷️ **发布 `v2.1.0`**：白名单组织体系 + 租户隔离（tenant scope）+ 任务提交注册表 + RAG 100% 功能闭环（禁忌 29→55/142）+ 智能体 P1/P2/P3 修复 | CHANGELOG `[2.1.0]` |
| **2026-11-06 ~ 11-25** | 🥗 **食品原料库深度建设**：TCMSP OB%/DL 真实派生值（11 伪 → 86 真）、Wikimedia 图片 0 → 91/128、毒性分级 / 过敏原 / 合规、**专家字段级审校 + provenance 溯源**、512 维语义嵌入 + 混合检索 | `food-materials` 22 次提交 |
| **2026-11-07 ~ 11-25** | 🛒 **市售产品 / Open Food Facts**：在线实时搜索、多语种配料抽屉、NOVA 判定卡、Open Prices 价格补全、零售 `search_vector` 全文检索 | `retail-*` 系列 |
| **2026-11-24 ~ 11-28** | 🧬 **食源肽数据库治理**：三档溯源（DOI / APD / PMID 审计）、PubMed 逐字富集 505 行、理化属性过滤排序、全库 CSV 导出、3D 结构查看、**清除 7,633 条编造溯源 + 合成行定量值置空** | `peptides` 35 次提交 |
| **2026-11-25 ~ 11-26** | 🌿 **中医辨证体系扩展**：证型 7 → 11（血瘀 / 阳虚寒盛 / 食滞胃脘 / 心脾两虚 / 肝阳上亢 …）、舌脉录入地基、体质 + 客观指标作为一等输入、**辨证推理链透明化**、君臣佐使剂量约束真正驱动 GA | `syndrome` 系列 |
| **2026-11-25** | 📋 **建立批次制开发治理**：`docs/开发规划路线图_2026-11-25.md`（4 位专家并行勘察汇总，P0/P1/P2 分级 + 「有据可做 / 需先验证前提 / 暂缓」诚实标注），累计 51 批 | roadmap 文档 |
| **2026-12-03** | 🔍 **ADR-047 首页 GEO 预渲染**：构建期无浏览器预渲染 18 页 + hreflang 四标签 + JSON-LD `@graph` + `robots.txt` 放行 11 个 AI 爬虫 + `llms.txt` | ADR-047 |
| **2026-12-04** | 🏠 企业官网拆为 5 个独立路由页（platform / innovation / data / stories / about-platform）+ 每页 SEO + 构建期预渲染 + nginx 直出 | commit `cd98583a` |
| **2026-12-15 ~ 12-18** | 🎨 **首页设计系统落地**「素笺 · 釉色 · 界格」：暖白纸底 + 青瓷釉色 + 12 栏界格 + **九档字阶** + 幕标章回（据 / 术 / 合）+ Hero 图版三条编码律 | `2b0724d8` / `427bf97a` |
| **2026-12-15 ~ 12-19** | 🌐 **三语 i18n 收口**：中/英/德 129 个语言包（43 命名空间 × 3）、`localePrefixes.ts` 唯一权威、三层护栏（key 守卫 / 页面断言 / 硬编码扫描） | `c4cefb9a` / `a78a5cb1` |
| **2026-12-18** | 🤝 **合作意向分诊队列**：读侧队列 + `new → contacted → closed` 状态机 + CSV 导出（防公式注入）+ ADMIN 站内通知 | `cf2a572d` / `90ff1700` |
| **2026-12-19** | 🏷️ **品牌标识资产系统**（ADR-048）：20 个固定资产 + 唯一渲染入口 `BrandLogo` + PWA manifest + `--color-brand-*` 令牌层 | ADR-048，`fffe7f21` |
| **2026-12-19** | 📰 **莱茵新闻模块**：三语公开栏目 + 匿名只读投影（JSON/RSS/sitemap）+ 6 态审核状态机 + 修订快照 + GEO 字段 | `9a3970ad` / `f268418b` |
| **2026-12-19** | 📚 **公开原料目录 v2**：食源肽字典（L1 60 条 + L2 291 条 + 22 家族 + 公开序列）+ 中药材目录，免登录可查 | `f268418b`（当前 HEAD） |
| **2026-12-21** | 🏷️ **发布 `v2.2.0`**：收纳 `v2.1.0` 之后 451 次提交——公开内容面（新闻 / 原料目录 v2）、食源肽与食品原料数据治理、中医辨证 7→11 证型、首页设计系统 + GEO 预渲染 + 三语 i18n、品牌标识系统、合作意向分诊；MINOR 提升，**无破坏性 API 变更**（API 仍为 `v1`） | CHANGELOG `[2.2.0]` / ADR-038 |

### 2026-12-19 提交批次（当前最新，HEAD = `fffe7f21`）

```
fffe7f21  feat(brand): 品牌标识资产系统与统一渲染入口，补 PWA 图标与 manifest
f268418b  feat(catalog,news): 目录页 v2（肽字典/家族/公开序列）与莱茵新闻前端，路由接线
9a3970ad  feat(backend): 莱茵新闻模块、公开面匿名投影、审计身份修复、配方深度分析落库
93b2c294  i18n: 新增 news / newsAdmin 命名空间，补齐四组文案与 locale 前缀解析
c11ecfb7  chore(repo): 过程产物加入忽略清单
93dda420  docs(design): 设计评审文档入库——设计方向、首页深度方案、专家裁决、站点地图审计
90ff1700  feat(collaboration): 意向队列 CSV 导出 + 新询价站内通知
cf2a572d  feat(collaboration): 合作意向分诊队列（读侧 + 状态流转）
0497d9ea  design(formula-cases): 案例库页面对齐仪表盘设计语言，修复横幅对比度与筛选控件
b6e135b3  design(home,footer): 收紧首页模块间距 30%，删除页脚品牌陈述
427bf97a  design(home): 首页版面规范 v2——编号、轴、节奏、节头四项归位
8ff45c91  fix(dashboard,formulas): 状态统计键名对不上，进行中/已完成/待审核恒为 0
03b1f31d  design(home): 首页图版重拍——系统界面三格与研发链路大图换成当前构建实拍
12c305e7  fix(home): 登录后仍可访问企业官网首页（/ 不再重定向到 /dashboard）
```

### 2026-12-17 提交批次（仓库卫生 + 合规收口）

```
26e203a0  fix(compliance): 页脚合规声明补全、报告措辞中性化、landing 表单接上真实端点
e6dd60fb  chore(repo): 构建产物从版本控制移除（7 个目录 / 675 个文件）
6fff337b  i18n(home,footer): 首页与页脚文案——九档字阶口径、CTA 与转化文案、页脚信息架构
2b0724d8  design(home): 首页设计系统落地——素笺·釉色·界格 + 九级字阶 + 页脚信息架构
1f3f2065  security: 内部资料撤出静态根目录，自助注册默认关闭
```

> **当前工作重心**（2026-12）：**三条线并行**
>
> 1. **公开内容面建设** —— 莱茵新闻 + 公开原料目录 v2 + 匿名只读投影，把「对外可见」做成独立可审计的接口层（白名单字段、限流、缓存、GEO）。
> 2. **设计系统与品牌收口** —— 首页「素笺·釉色·界格」设计语言 + 九档字阶 + 品牌标识资产系统（ADR-048）+ 三语 i18n 全覆盖。
> 3. **数据诚信治理** —— 按 [开发规划路线图](docs/开发规划路线图_2026-11-25.md) 批次制推进，坚守「零编造」红线：清除编造 DFBP 溯源 7,633 条、合成行定量值置空、伪引用文献整段诚实降级、TCMSP OB%/DL 11 伪 → 86 真。
>
> 遗留风险见 [已知技术债务](#已知技术债务)，其中新闻模块 GEO 面板与部分前端文件尚未提交入库。

---

## 架构决策记录（ADR）

> 完整索引：[docs/adr/index.md](docs/adr/index.md) ｜ 57 个文档，编号 001–048 + 8 组同号续篇

### 当前活跃 ADR

| # | 标题 | 状态 | 日期 | 领域 |
|:-:|:-----|:----:|:----:|:-----|
| 001 | [六边形架构重构](docs/adr/ADR-001-六边形架构重构.md) | ⏸️ 已暂停 | 2026-06-05 | 架构模式 |
| 002 | [事件驱动架构选型](docs/adr/ADR-002-事件驱动架构选型.md) | ✅ 已接受 | 2026-06-05 | 通信模式 |
| 003 | [数据分类分级体系](docs/adr/ADR-003-数据分类分级体系.md) | ✅ 已接受 | 2026-06-05 | 数据治理 |
| 004 | [DDD 有界上下文划分](docs/adr/ADR-004-领域驱动设计有界上下文划分.md) | ✅ 已接受 | 2026-06-05 | 领域建模 |
| 005 | [可观测性体系](docs/adr/ADR-005-可观测性体系.md) | ✅ 已接受 | 2026-06-05 | 运维 |
| 006 | [认证授权与访问控制](docs/adr/ADR-006-认证授权与访问控制策略.md) | ✅ 已接受 | 2026-06-15 | 安全 |
| 007 | [数据库迁移与版本管理](docs/adr/ADR-007-数据库迁移与版本管理策略.md) | ✅ 已接受 | 2026-06-15 | 数据 |
| 008 | [CI/CD 流水线](docs/adr/ADR-008-CI-CD流水线与持续交付策略.md) | ✅ 已接受 | 2026-06-15 | DevOps |
| 009 | [前端架构与状态管理](docs/adr/ADR-009-前端架构与状态管理策略.md) | ✅ 已接受 | 2026-06-15 | 前端 |
| 010 | [AI/ML 服务集成](docs/adr/ADR-010-AI-ML服务集成架构策略.md) | ✅ 已接受 | 2026-06-15 | AI/ML |
| 011 | [架构收敛决策](docs/adr/ADR-011-架构收敛决策.md) | ✅ 已接受 | 2026-06-30 | 架构收敛 |
| 012 | [主题系统精简与统一](docs/adr/ADR-012-主题系统精简与统一.md) | ✅ 已接受 | 2026-08-15 | 前端/UI/UX |
| 013 | [主题系统完整性补齐](docs/adr/ADR-013-主题系统完整性补齐.md) | ✅ 已接受 | 2026-08-15 | 前端/UI/UX |
| 014 | [主题系统组件级迁移](docs/adr/ADR-014-主题系统组件级迁移.md) | ✅ 已接受 | 2026-08-15 | 前端/UI/UX |
| 015 | [主题系统完整性审计与修复](docs/adr/ADR-015-主题系统完整性审计与修复.md) | ✅ 已接受 | 2026-08-15 | 前端/UI/UX |
| 016 | [主题系统深度审计与补齐](docs/adr/ADR-016-主题系统深度审计与补齐.md) | ✅ 已接受 | 2026-08-15 | 前端/UI/UX |
| 017 | [Dashboard UI/UX 深度审计与升级方案](docs/adr/ADR-017-Dashboard-UIUX深度审计与升级方案.md) | ✅ 已接受 | 2026-08-16 | 前端/UI/UX |
| 018 | [Dashboard UI/UX 深度修复与升级](docs/adr/ADR-018-Dashboard-UIUX深度修复与升级.md) | ✅ 已执行 | 2026-08-16 | 前端/UI/UX |
| 019 | [Dashboard UI/UX 深度设计审计与执行](docs/adr/ADR-019-Dashboard-UIUX深度设计审计与执行.md) | ✅ 已执行 | 2026-08-16 | 前端/UI/UX |
| 020 | [配方案例页面 TypeScript 错误修复](docs/adr/ADR-020-TypeScript错误修复-配方案例页面.md) | ✅ 已执行 | 2026-08-16 | 前端/TS |
| 021 | [配方管理页面 UI/UX 深度审计与语义化修复](docs/adr/ADR-021-配方管理页面UIUX深度审计与语义化修复.md) | ✅ 已执行 | 2026-08-16 | 前端/UI/UX |
| 022 | [Invalid time value 错误修复](docs/adr/ADR-022-InvalidTimeValue错误修复.md) | ✅ 已执行 | 2026-08-16 | 前端/TS |
| 023 | [公式详情页 React Hooks 顺序错误修复](docs/adr/ADR-023-公式详情页Hooks顺序错误修复.md) | ✅ 已执行 | 2026-08-16 | 前端/React |
| 024 | [配方详情页深度开发](docs/adr/ADR-024-配方详情页深度开发.md) | ✅ 已执行 | 2026-08-16 | 前端/产品化 |
| 025 | [配方详情页深度审查与开发方案](docs/adr/ADR-025-配方详情页深度审查与开发方案.md) | ✅ 已执行 | 2026-08-16 | 前端/审查 |
| 026 | [配方详情页 Phase 3 深度开发方案](docs/adr/ADR-026-配方详情页Phase3深度开发方案.md) | ✅ 已执行 | 2026-08-16 | 前端/产品化 |
| 027 | [Radix UI / shadcn/ui 设计系统迁移](docs/adr/ADR-027-Radix-UI-shadcn-ui迁移.md) | ✅ 已接受 | 2026-08-23 | 前端/UI/UX |
| 028 | [微信小程序开发方案](docs/adr/ADR-028-微信小程序开发方案.md) | 📋 提案 | 2026-07-25 | 前端/小程序 |
| 030 | [配方在线验证工作流架构设计](docs/adr/ADR-030-配方在线验证工作流架构设计.md) | ✅ 已接受 | 2026-09-22 | 实验管理/工作流 |
| 031 | [配方详情页 UI-UX 重构](docs/adr/ADR-031-配方详情页UI-UX重构.md) | ✅ 已执行 | 2026-09-25 | 前端/UI/UX |
| 032 | [配方详情页 UI-UX 全面优化](docs/adr/ADR-032-配方详情页UI-UX全面优化.md) | ✅ 已执行 | 2026-09-26 | 前端/UI/UX |
| 033 | [配方详情页 UI-UX 深度审查与修复](docs/adr/ADR-033-配方详情页UI-UX深度审查与修复.md) | ✅ 已执行 | 2026-09-27 | 前端/UI/UX |
| 034 | [配方详情页成分列表 Tab UI 修复](docs/adr/ADR-034-配方详情页成分列表Tab%20UI修复.md) | ✅ 已执行 | 2026-08-28 | 前端/UI/UX |
| 034b | [配方详情页成分列表 Tab UI 深度修复](docs/adr/ADR-034-配方详情页成分列表Tab%20UI深度修复.md) | ✅ 已执行 | 2026-08-28 | 前端/UI/UX |
| 035 | [CSS 布局深度优化方案](docs/adr/ADR-035-CSS布局深度优化方案.md) | ✅ 已接受 | 2026-09-30 | 前端/UI/UX |
| 036 | [主题令牌双源收敛与生成器 L0 名映射](docs/adr/ADR-036-主题令牌双源收敛与生成器L0名映射.md) | ✅ 已接受 | 2026-10-02 | 前端/UI/UX |
| 037 | [页头表面令牌（不参与反转的实底色）](docs/adr/ADR-037-页头表面令牌（不参与反转的实底色）.md) | ✅ 已接受 | 2026-10-02 | 前端/UI/UX |
| 038 | [语义化版本发布体系](docs/adr/ADR-038-语义化版本发布体系.md) | ✅ 已接受 | 2026-10-25 | 工程治理/版本管理 |
| 039 | [API 契约版本命名统一](docs/adr/ADR-039-API契约版本命名统一.md) | 📋 提案 | 2026-10-25 | 工程治理/API 契约 |
| **040** | [前后端会话 ID 空间统一（`client_session_id`）](docs/adr/ADR-040-前后端会话ID空间统一.md) | ✅ 已接受 | 2026-10-31 | AI 对话/数据模型 |
| **041** | [对话实时进度条 SSE 协议](docs/adr/ADR-041-对话实时进度条SSE协议.md) | ✅ 已接受 | 2026-10-31 | AI 对话/SSE |
| **042** | [对话暂停状态机修复（P0）](docs/adr/ADR-042-对话暂停状态机修复.md) | ✅ 已接受 | 2026-10-31 | AI 对话/状态机 |
| **043** | [流式输出安全过滤](docs/adr/ADR-043-流式输出安全过滤.md) | ✅ 已接受 | 2026-10-31 | AI 对话/安全 |
| **044** | [对话响应缓存安全加固](docs/adr/ADR-044-对话响应缓存安全加固.md) | ✅ 已接受 | 2026-10-31 | AI 对话/缓存 |
| **045** | [对话接口限流与配额计数修正](docs/adr/ADR-045-对话接口限流与配额计数修正.md) | ✅ 已接受 | 2026-10-31 | AI 对话/成本治理 |
| **046** | [数据库连接池与批量测试连接重置治理](docs/adr/ADR-046-数据库连接池与批量测试连接重置治理.md) | ✅ 已拍板已实施 | 2026-11-21 | 后端/数据访问/测试基建 |
| **046b** | [科学配方生成引擎 v2 架构](docs/adr/ADR-046-科学配方生成引擎v2架构.md) | 📋 提案 | 2026-11-09 | AI 配方生成/领域架构 |
| **047** | [首页 GEO 生成式引擎优化与构建期预渲染](docs/adr/ADR-047-首页GEO预渲染架构决策.md) | ✅ 已接受 | 2026-12-03 | 前端/GEO/SEO/构建 |
| **048** | [品牌标识资产系统与统一渲染入口](docs/adr/ADR-048-品牌标识资产系统与统一渲染入口.md) | ✅ 已接受 | 2026-12-18 | 前端/设计系统/品牌 |

### 同号多文档登记（M4 治理裁决）

> 历史原因有 8 组编号被两个不同主题的文档共用。**M4 裁决**：不删除、不改名
> （避免破坏跨文档引用），以 `NNNb` 后缀登记续篇；**后续新 ADR 从 036 起编号**。

| 编号 | 主文档 | 续篇（NNNb） | 说明 |
|:-----|:-------|:-------------|:-----|
| 012 | 主题系统精简与统一 | 智能对话架构融合（012b） | 不同领域（前端 UI vs AI 架构），历史误编号 |
| 019 | Dashboard UI/UX 深度设计审计 | 审计与执行（019b） | 同一审计的方案篇 + 执行篇 |
| 024 | 配方详情页深度开发方案 | 深度开发（024b） | 方案篇 + 执行篇 |
| 028 | 组织管理页面深度开发与 UI/UX 统一 | 微信小程序开发方案（028b） | 不同领域，历史误编号 |
| 029 | IMPLEMENTATION（对话框架实现） | AI 对话框架重构方案（029b） | 实现篇 + 方案篇 |
| 030 | 组织管理页面功能补全 | 配方在线验证工作流架构设计（030b） | 不同领域，历史误编号 |
| 034 | 成分列表 Tab UI 修复 | 深度修复（034b） | 浅层篇 + 深度篇 |
| **046** 🆕 | 数据库连接池与批量测试连接重置治理 | 科学配方生成引擎 v2 架构（046b） | 不同领域（数据访问 vs AI 配方生成），历史误编号 |

### ADR 编写原则

- **及时**：决策做出后立即记录
- **简洁**：一个决策一个 ADR
- **上下文优先**：背景和动机比方案更持久
- **保留选项**：记录考虑过的其他方案和否决原因
- **生命周期**：`提案 → 评审 → 已接受 / 已否决 → (可选) 已废弃 / 已替换`

**需要写 ADR 的情形**：引入新架构模式或技术栈、改变现有架构的重大决策、数据模型或 API 协议重大变更、外部服务/工具选型。

---

## 工程质量与质量门禁

### TypeScript 编译质量

| 指标 | 实测值（2026-10-25） | 说明 |
|:-----|:-------------------:|:-----|
| **编译错误数** | **0** | `npx tsc --noEmit` 实测通过，见 [TypeScript_Errors-0 badge](#rmfood-智能配方设计平台) |
| 严格模式 | 全量启用 | `strict: true` |
| ESLint | Flat Config 9.x | `typescript-eslint` ^8.58.0 |
| 历史轨迹 | 1,331 → 140 → **0** | 旧 README 记录至 140，现已清零 |

### 质量门禁（自动化）

| 门禁 | 命令 | 用途 |
|:-----|:-----|:-----|
| **版本门禁** | `npm run version:check` / `version:check:ci` | 8 个版本承载点一致性校验，CI 强制（ADR-038） |
| **版本发布** | `npm run version:bump -- patch\|minor\|major\|rc\|prerelease\|final` | 原子化更新全部承载点 + CHANGELOG 骨架（`final` 用于 rc 转正，只剥离后缀不推进 M.N.P） |
| **版本一致性校验** | `npm run version:check`（含双写清单校验） | 8 承载点一致性 + `version-sources.js` ↔ `version.py` 清单同步，`--json` 供 CI |
| **版本单元测试** | `npm run version:test` | `node:test` 覆盖 bump 运算 / 解析 / 漂移检测 / 退出码（45 用例） |
| **主题门禁** | `npm run theme:gate` / `theme:gate:ci`（`--require-render`） | 设计令牌一致性，CI 强制 |
| **主题审计** | `npm run theme:audit:css` / `theme:validate` | CSS 隔离审计 + 令牌校验 |
| **UI 守卫** | `npm run ui:guard` / `ui:guard:baseline` | UI 一致性基线对比 |
| **i18n 守卫** 🆕 | `npm run i18n:guard` | 三语 key 一致性（Vite SSR 真加载模块，避免正则假阳性） |
| **落地页守卫** 🆕 | `npm run landing:guard` | 数据真实性黑名单 / 路由死链 / JSON-LD / 暗色残留 / **prerender 防退化** |
| **硬编码扫描** 🆕 | `node scripts/i18n-hardcode-guard.mjs --strict` | 补 key 护栏看不见的硬编码中文（字符串 / JSX 文本 / alt·aria-label） |
| **令牌生成** | `npm run tokens:generate` | 从 TS 定义生成 CSS 变量（单一事实源） |
| **性能审计** | `npm run audit:lighthouse` | Lighthouse 评分 |
| **包体分析** | `rollup-plugin-visualizer` | 依赖体积可视化 |
| **提交钩子** | `.husky/pre-commit`（9 节：肽结构防还原 / print·console 棘轮 / as any / tsc / ruff / UI 护栏 / 未定义名称 / 版本门禁） | `npm run hooks:setup` 接线到 `.git/hooks/pre-commit` |
| **print/console 棘轮** | `npm run qc:baseline`（刷新）/ `node scripts/qc-ratchet.mjs print\|console` | 逐文件计数基线，只减不增：存量 **18 个文件** 的 print + **7 个文件** 的 console 不阻塞，新增即阻塞 |
| **后端扫描** | pip-audit + bandit | 依赖 CVE + AST 安全扫描 |

### 代码健康度（上一轮审计记录，2026-06-10，待下次全面复评）

| 维度 | 评分 | 依据 |
|:-----|:----:|:-----|
| 架构设计 | 8.5/10 | 六边形架构渐进落地、路由注册统一、端口注入 |
| 安全性 | 9/10 | console.log=0、bare except=0、API Key 加密、7 层纵深防御 |
| 性能 | 7.5/10 | 连接池优化、O(1) 缓存、N+1 已修复 |
| 可维护性 | 8.5/10 | 路由自动发现、request_id 传播、结构化日志 |
| 测试覆盖 | 6.5/10 | 259 后端测试用例、覆盖率阈值 70% |
| DevOps | 8/10 | devcontainer、部署脚本、每日安全扫描 |
| 可观测性 | 6/10 | request_id 传播、OTel 就绪、Prometheus 就绪 |

---

## 测试策略

### 测试分布（实测）

| 层 | 文件数 | 说明 |
|:---|:------:|:-----|
| 前端测试 | **242** | Vitest + @testing-library/react（`__tests__` + `*.test.*` + `*.spec.*`） |
| 后端测试（`backend/tests/`） | **249** | pytest，分层 unit / integration / api / security / e2e（全量文件 254） |
| 应用内测试（`backend/app/tests/`） | 15 | api / integration / e2e / unit |
| 根目录测试（`tests/`） | 45 | 跨模块 + e2e / fixtures / performance / security |
| **合计** | **≈551** | 较上轮（143 + 220 = 363）**+188** |

### 后端测试分层

```
backend/tests/                       (249 个 .py / 254 全量)
├── unit/            单元测试
├── integration/     集成测试（含 testcontainers[postgres]）
├── api/             接口测试
├── security/        安全专项
├── e2e/             端到端
└── 其余             功能/专项测试
```

### AI 模块测试（`frontend/src/components/ai/features/`，共 **133** 个测试相关文件 / 13 个 `__tests__` 目录）

- 覆盖：聊天流式渲染、会话管理、生成与校验、Agent 工作流、报告管线、导出、安全过滤、i18n 三语渲染、键盘可达性（WAI-ARIA Tabs）
- 另有 AI 端到端（Playwright）：`features/__tests__/e2e/` 四浏览器 + `frontend/e2e/news/` 独立配置

### 运行命令速查

```bash
# ═══════════ 后端 ═══════════
cd backend
pytest tests/ -v --cov=app --cov-report=html --cov-fail-under=60
pytest tests/ -m unit            # 快速单元
pytest tests/ -m integration     # 集成
black --check --diff app/ && ruff check app/

# ═══════════ 前端 ═══════════
cd frontend
npx tsc --noEmit                 # 类型检查（当前 0 错误）
npm run lint
npm run test                     # Vitest
npm run test:coverage            # 覆盖率
npm run test:e2e                 # Playwright
npm run theme:gate:ci            # 主题门禁（CI 模式）
npm run ui:guard                 # UI 一致性守卫
npm run build                    # 生产构建
```

### 覆盖率配置

| 配置项 | 值 |
|:-------|:---:|
| 后端阈值 | **60%**（`--cov-fail-under`） |
| 排除目录 | `ai_models/*`、`data_sources/*`、`peptide_analysis_v2/*` |

---

## 安全体系

本项目实施 **7 层纵深防御**，遵循 OWASP Top 10。

| 层级 | 领域 | 关键措施 | 代码位置 |
|:----:|:-----|:---------|:---------|
| L7 | 应用层 | Pydantic v2 输入验证 / DOMPurify XSS 防护 / CSRF（JWT Bearer）/ SQLAlchemy 参数化查询 / 全局异常处理 | `core/middleware/`、`utils/encryption.py` |
| L6 | 认证授权 | JWT 双 Token（Access + Refresh）/ OAuth2 / RBAC 5 级 / 账户锁定（5 次/15 分钟）/ 设备限制（5 台/用户）/ TOTP | `core/rbac/`、`core/security/account_lockout.py`、`core/security/totp.py` |
| L5 | 速率限制 | 滑动窗口 / 多维度（全局/IP/用户/端点）/ AI 独立限流 | `core/middleware/rate_limiter.py`、`core/ai_infra/ai_rate_limiter.py` |
| L4 | 数据保护 | bcrypt（cost=12）/ 数据脱敏 / 审计日志 / UTF-8 强制编码 / AES-256-GCM API Key 加密 | `core/database/data_masking.py`、`core/middleware/audit_middleware.py`、`utils/key_manager.py` |
| L3 | 网络传输 | 安全响应头（HSTS）/ CORS 精确配置 / TLS 配置 | `core/security/security_middleware.py`、`core/security/tls_config.py` |
| L2 | 容器安全 | 非 root 用户 / 多阶段构建 | `Dockerfile` |
| L1 | 供应链安全 | pip-audit + bandit + safety / npm audit | CI/CD |

### AI 安全专项（`backend/app/services/ai/safety/`）

| 模块 | 用途 |
|:-----|:-----|
| `prompt_guard.py` | Prompt 注入防护 |
| `output_filter.py` | 输出过滤 |
| `instruction_hierarchy.py` | 指令层级隔离 |
| `batch_safety_check.py` | 批量安全检查 |
| `safety_report_generator.py` | 安全报告生成 |

### 安全工具链

| 工具 | 扫描类型 | 集成 |
|:-----|:---------|:-----|
| pip-audit（>=2.7.0） | Python 依赖 CVE | CI/CD |
| bandit（>=1.7.0） | Python 代码安全（AST） | CI/CD |
| npm audit | Node.js 依赖 | CI/CD |

### 生产环境安全检查清单

- [ ] `SECRET_KEY` >= 32 位随机字符串
- [ ] `ADMIN_PASSWORD` >= 12 位（大小写 + 数字 + 特殊字符）
- [ ] `DEBUG=false`
- [ ] `DATABASE_URL` 使用 PostgreSQL
- [ ] `CORS_ORIGINS` 明确指定生产域名
- [ ] 生产启用 HTTPS + HSTS
- [ ] 定期执行安全扫描

---

## 快速开始

### 一键启动（推荐，非 Docker）

Windows 环境下两条命令完成，脚本会自动清理旧进程、检查依赖、启动服务并验证就绪状态。

```powershell
# 启动（自动等待前后端就绪）
.\start.ps1

# 停止
.\stop.ps1
```

启动成功后访问：

| 服务 | 地址 |
|:-----|:-----|
| 应用 | http://localhost:3000 |
| API | http://localhost:8000/api/v1 |
| Swagger UI | http://localhost:8000/docs |
| ReDoc | http://localhost:8000/redoc |
| OpenAPI JSON | http://localhost:8000/openapi.json |
| 健康检查 | http://localhost:8000/health |

### 环境要求

| 工具 | 版本 | 用途 |
|:-----|:----:|:-----|
| Python | 3.12+ | 后端运行 |
| Node.js | 20.x | 前端构建 |
| PostgreSQL | 16+（生产）/ SQLite（开发） | 数据库 |
| Redis | 7.x（可选） | 缓存 / 队列 |
| Docker + Compose | 2.0+（可选） | 容器化部署 |

### 方式一：本地开发（不使用 Docker）

<details>
<summary><b>克隆与后端启动</b></summary>

```bash
git clone https://github.com/your-org/rmfood-platform.git
cd rmfood-platform

cd backend
python -m venv venv
# Windows:
venv\Scripts\activate
# Linux/Mac:
source venv/bin/activate

pip install -r requirements.txt
cp ../.env.example .env
# 编辑 .env：SECRET_KEY 和 ADMIN_PASSWORD 为必填项

alembic upgrade head            # 103 个迁移版本
# 不要加 --reload（Windows 本机 StatReload 会持续占用 CPU；改代码后手动重启）
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

</details>

<details>
<summary><b>前端启动</b></summary>

```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev                     # http://localhost:3000
```

</details>

### 方式二：Docker 部署

```bash
cp .env.example .env            # 必填: SECRET_KEY, ADMIN_PASSWORD, POSTGRES_PASSWORD
docker compose up -d
```

| 服务 | 基础镜像 | 端口 | 资源限制 |
|:-----|:---------|:----:|:---------|
| backend | python:3.12-slim | 8000 | 2 CPU / 2 GB RAM |
| postgres | postgres:16-alpine | 5432 | 1 CPU / 1 GB RAM |
| redis | redis:7-alpine | 6379 | 0.5 CPU / 512 MB |
| frontend | node:20-alpine → nginx:alpine | 3000→80 | 1 CPU / 512 MB |
| nginx | nginx:alpine | 80/443 | 0.5 CPU / 128 MB |

Dockerfile 变体：`Dockerfile`（全量）/ `Dockerfile.backend-only` / `Dockerfile.frontend-only` / `Dockerfile.optimized`

数据卷：`backend-data` / `uploads-data` / `postgres-data` / `redis-data`

### 默认账号

| 项目 | 值 |
|:-----|:---|
| 用户名 | `admin` |
| 密码 | `.env` 中的 `ADMIN_PASSWORD`（开发见控制台掩码输出） |

> 生产环境必须设置强密码：`ADMIN_PASSWORD=YourStrongP@ssw0rd2024!`

---

## 项目结构

<details>
<summary><b>点击展开完整目录树</b></summary>

```
rmfood-platform/
│
├── backend/                                  # 后端 (FastAPI / Python 3.12)
│   ├── app/                                  # 应用代码 (861 文件)
│   │   ├── api/                              # 路由 (142 文件 / 949 端点)
│   │   │   ├── (顶层 64) auth users formulas experiments ai chat ...
│   │   │   │              肽模块 7 个 peptides*/peptide_*_routes/pepinvent
│   │   │   │              🆕 news_admin collaboration homepage
│   │   │   ├── v1/  (44)    企业级路由 ai_task agent batch doe report ...
│   │   │   ├── db_modules/ (16) 数据检索中心 herbs compounds peptides off ...
│   │   │   ├── ai_modules/ (15) generation optimization genetic ...
│   │   │   └── public/ (3)  🆕 匿名只读投影 news + peptide_catalog
│   │   ├── core/                (104) 配置/数据库/安全/RBAC/可观测/性能/实时/合规
│   │   ├── services/            (441) ai formula data_sources ai_models ... (34 子包)
│   │   │   └── ai/              (163) agent algorithms rag safety syndrome ...
│   │   ├── models/              (65)  SQLAlchemy ORM
│   │   ├── schemas/             (22)  Pydantic
│   │   ├── domain/              (17)  领域端口（六边形架构）
│   │   ├── infrastructure/      (16)  适配器实现
│   │   ├── cqrs/                (7)   事件处理器 + 查询
│   │   ├── application/         (3)   门面
│   │   ├── utils/ middleware/ websockets/ mcp_server/ data/ factories/
│   │   ├── tests/               (15)
│   │   ├── version.py           # 版本单一事实源（ADR-038）
│   │   └── main.py              # 工厂模式 + lifespan + 路由注册
│   ├── alembic/versions/         (103 迁移版本)
│   ├── tests/                    (249 .py / 254 全量)
│   ├── scripts/                  (497)
│   └── requirements*.txt         # 主 + clean + dev + requirements/{base,api,db,ml,dev,prod}
│
├── frontend/                               # 前端 (React 19 / Vite 8 / TS 5.7)
│   ├── src/                              (1,801 文件)
│   │   ├── pages/              (350)  38 个一级页面域
│   │   │   └── 🆕 news/ content/ peptide-catalog/ herb-catalog/ home/
│   │   ├── components/         (854)  ai(563) ui(66) database(59) dashboard(23) ...
│   │   │   ├── ai/features/    (443)  12 Tab + components services hooks __tests__
│   │   │   │   ├── components/pro/            专业版对话组件 (22)
│   │   │   │   └── components/structured/blocks/  结构化消息块 (10)
│   │   │   └── 🆕 catalog(13) brand content seo
│   │   ├── i18n/               (145)  中 / 英 / 德三语，43 命名空间 × 3
│   │   ├── utils/ hooks/ services/ api/ types/ config/ stores/
│   │   ├── theme/ theme-pro/ styles/ design-system/
│   │   ├── __tests__/ + tests/    (全 src 测试文件 242)
│   │   ├── App.tsx             # 6 守卫 + RouterProvider + 6 Provider
│   │   └── main.tsx
│   ├── scripts/                  # theme-gate/i18n-guard/landing-guard/ui-guard/home-snapshot
│   ├── public/                   # 🆕 brand/(20 资产) llms.txt robots.txt sitemap.xml
│   ├── landing-static/           # 🆕 落地页静态化产物 + 登录态探测 landing.js
│   ├── vite.config.ts / vite.landing.config.ts / tsconfig*.json
│   └── package.json
│
├── miniprogram/                            # 微信小程序
│   ├── pages/   (14 主包页面域, 73 文件)
│   ├── packages/(3 分包: chat formulas ingredient, 16 文件)
│   ├── components/ (32 组件, 128 文件)
│   ├── utils/ (49) assets/ (34) docs/ (17)
│   └── miniprogram_npm/ (634, 第三方依赖, 不计入源码)
│
├── docs/                                    # 文档资产 (738)
│   ├── adr/          (57)   架构决策记录 ← 权威索引（001–048 + 8 组续篇）
│   ├── release/      (8)    发布流程（总览 / CHECKLIST / ROLLBACK）
│   ├── reports/      (49)   审计报告
│   ├── reviews/      (89)   代码审查
│   ├── plans/        (40)   实施计划
│   ├── design/       (32)   设计规范（设计方向 / 首页版面规范 / 站点地图审计）
│   ├── deployment/   (8)    部署指南
│   ├── ai/ algorithms/ api/ assets/ marketing/ news/ ops/ security/ tests/
│   ├── 开发规划路线图_2026-11-25.md   # 🆕 批次制开发治理（51 批）
│   └── 中国普通配方设计思路/ 营养成分表公式算法/ 食源性多肽原材料COA/
│
├── tests/                 # 根级测试 (45)
├── scripts/               # 项目级脚本
│   └── version/         # 版本治理（version-sources / check-version / bump-version + 2 测试）
├── backend/archive/       # 卫生治理归档区（已 gitignore，仅本地留存，不入库）
├── models/ data/ tcmsp_data/ openfoodfacts/   # 数据与模型资产
├── deploy/ certs/ conf/ logs/                 # 部署与运行
│
├── .github/workflows/     # ci-cd.yml (11 Job) + security-scan.yml
├── .devcontainer/         # 开发容器
├── docker-compose.yml     # 5 服务编排
├── Dockerfile*            # 4 个变体
├── start.ps1 stop.ps1     # 一键启停（非 Docker 推荐）
├── STARTUP.md             # 启动说明
├── .env.example           # 环境变量模板
├── package.json           # 版本权威源（version:check / version:bump）
├── CHANGELOG.md           # 变更历史（Keep a Changelog）
├── LICENSE                # MIT License
├── pytest.ini
├── CLAUDE.md              # AI 协作规范
└── README.md              # 本文件
```

</details>

---

## CI/CD 流水线

GitHub Actions（[.github/workflows/](.github/workflows/)），Node 20 + Python 3.12。

### `ci-cd.yml`（11 个 Job）

| # | Job | 说明 |
|:-:|:-----|:-----|
| 1 | `version-gate` | **版本一致性门禁**：校验 8 个版本承载点指向同一版本号（ADR-038）。零第三方依赖、不设 `needs`，与 `lint` 并行秒级返回 |
| 2 | `lint` | 后端 Black/isort/Bandit + 前端 ESLint |
| 3 | `security-scan` | pip-audit + npm audit |
| 4 | `test-backend` | pytest + 覆盖率 |
| 5 | `test-frontend` | Vitest + 生产构建 |
| 6 | `theme-gate` | **主题令牌门禁**（`theme:gate:ci --require-render`） |
| 7 | `build` | 多阶段镜像构建 → `ghcr.io` |
| 8 | `deploy-staging` | 预发布环境 |
| 9 | `deploy-production` | 生产环境 |
| 10 | `smoke-test` | 部署后冒烟测试 |
| 11 | `rollback` | 回滚（**仅回滚镜像**，不执行数据库迁移回滚） |

> ⚠️ **`rollback` job 不覆盖数据库**：该 job 流程为取旧镜像 tag → `docker compose down` → `docker pull` → `up -d` → 健康检查，全程无任何 `alembic` 调用。已部署带数据库迁移的版本被回滚后，数据库仍停留在新 schema。数据库回滚须人工按 [docs/release/ROLLBACK.md](docs/release/ROLLBACK.md) 场景 D 执行（迁移前必备份）。

### `security-scan.yml`

定时（schedule）+ 手动（workflow_dispatch）触发的独立安全扫描。

---

## Docker 部署

### 镜像构建阶段

| 阶段 | 后端 | 前端 |
|:-----|:-----|:-----|
| Builder | python:3.12-slim（gcc + libffi） | node:20-alpine |
| Production | python:3.12-slim（appuser，gunicorn 4 workers） | nginx:alpine |

### 数据库迁移

```bash
alembic upgrade head          # 103 个迁移版本
alembic revision --autogenerate -m "描述"
alembic downgrade -1          # 回滚一个版本
```

---

## 已知技术债务

> 依据：本次 README 更新过程中实测发现的问题 + 上一轮审计记录（2026-06-10）

### 本次实测发现（2026-10-25）

| 优先级 | 项 | 说明 |
|:-------|:---|:-----|
| 🔴 P0 | **`torch` 依赖未声明** | 源码 9 个文件 `import torch`（含 `pytorch_generator.py`），但 `requirements*.txt` 均未声明；旧 README 曾声明 PyTorch ≥2.0.0。需核实安装来源并补入 |
| 🟠 P1 | **ADR-001 六边形架构处于「已暂停」状态** | 领域层/适配器层已存在（17 + 16 文件）但未完成收敛，存在 `app/core` 与 `app/infrastructure` 职责重叠 |
| 🟠 P1 | **ADR 编号历史误编号 7 组** | 已通过 `NNNb` 后缀治理，但旧编号仍在文件系统中并存，易误读 |
| 🟠 P1 | **REST API 契约版本内部不一致** | `CURRENT_API_VERSION = "1.0.0"` 与 `API_MATRIX` 的 `v1`/`v2` 键名不对齐；实测另有三处 `X-API-Version` 注入点三种取值、`api_root` 硬编码脱钩、`deprecates: "2026-01-01"` 已过期 10 个月仍标 `current`、`api_versioning.py`（795 行）从未注册。**方案已成型**：见 [ADR-039](docs/adr/ADR-039-API契约版本命名统一.md)（📋 提案，推荐双轨制），待评审接受后实施 |
| 🟡 P2 | **`transformers` 曾列为依赖但源码 0 引用** | 旧 README 声明 Transformers ≥4.35.0，实测无引用，需从文档中移除 |
| 🟡 P2 | **后端 `services/` 体量过大（441 文件）** | 子域边界清晰但缺乏模块间契约约束，需考虑引入接口层 |
| 🟡 P2 | **`backend/` 根目录 40 个一次性脚本入库** | 实测 40 个 tracked 脚本 = 启动/停止 12 + 探针/排障 28（README 旧称 36，偏低）。根目录 21 个一次性临时输出已移出索引并归档；**40 个脚本本体仍待决策**（迁入 `scripts/` 或删除，其中 12 个启动脚本与根 `start.ps1` 冗余）。另有 3 个 untracked 脚本，含 `test_chat_user_key.py` 硬编码 `password = "admin123"`（已被 `backend/test_*.py` 忽略，不会入库） |
| 🟡 P2 | **测试覆盖率偏低** | 上一轮审计 6.5/10，阈值 60%，目标 80%；当前 **242 前端 + 314 后端**测试文件 |
| 🟡 P2 | **AI 阈值集中化仅完成前端 14 个引擎** | 后端对应引擎（`services/ai/`）的硬编码阈值尚未同步治理 |
| 🟡 P2 | **AI 模块版本号仍与平台版本正交** | 模块 CHANGELOG = v8.0.0、源码标记 = v9.0，与平台 `v2.0.0` 互不驱动。刻意未合并（见 ADR-038），待 AI 模块下一次大版本决策 |
| 🟢 P3 | **`docs/` 根目录 310 个文件** | 文档散落，需按主题归档（`reports` / `reviews` / `plans` 已分目录） |
| 🟢 P3 | **`APP_VERSION` 环境变量覆盖未经生产验证** | 本地已验证 `APP_VERSION=9.9.9` 可覆盖成功，但 Docker / Compose 部署流水线尚未实际注入该变量，首次生产发布需观察 |
| 🟢 P3 | **CI `rollback` job 不回滚数据库** | 该 job 仅回滚镜像，全程无 `alembic` 调用。带迁移的版本被回滚后数据库仍停在新 schema，须人工按 [docs/release/ROLLBACK.md](docs/release/ROLLBACK.md) 场景 D 执行 |
| 🟢 P3 | **`v2.0.0` tag 是否已推送远端无法确认** | 本机 `git ls-remote --tags origin` 挂起超时（网络不通），本地 tag 已建且 `git describe` 可解析，但远端状态需联网环境复核 |

### 2026-10-28 复核新增（RAG 知识库服务级闭环）

| 优先级 | 项 | 说明 |
|:-------|:---|:-----|
| ✅ 已解决 | **RAG 知识库新增模块已纳入版本管理（2026-10-28）** | 14 个文件已 `git add` 纳入跟踪：Phase 5 三件套（`benchmark` / `monitor` / `README`）+ 服务级增强（`batch_importer` / `incremental_indexer` / `pubmed_adapter` / `reranker` / `rate_limiter` / `formula_rag_hook` + `_chroma_compat`）+ 部署配置（`.env.rag.example` / `Dockerfile.rag` / `requirements-rag.txt` / `seed_rag_formula_docs.py`），均计入 `git ls-files` tracked 计数；规模数字已复核（rag/ 19 个模块文件全部已跟踪） |
| 🟠 P1 | **工作区脏状态（750 处未提交改动）** | 截至 2026-10-28 工作区有 750 处未提交改动（含 17 处删除、292 处未跟踪）；其中 RAG 源码 14 文件已于 2026-10-28 `git add` 纳入跟踪，剩余未跟踪主要为 `reports/` 等本地验证产物。README tracked 口径基于 HEAD 提交态，与工作区实况存在差异，需在提交前收敛 |
| 🟡 P2 | **RAG 遗留非功能性项** | LLM 偶发 >150s 超时（`formula_design` 重场景，建议客户端超时 >200s / 重试）；`reranker` 缺装（自动降级）；平台库部分字段为空（数据补全度） |
| 🟡 P2 | **测试计数口径** | 后端测试 `.py` 文件 = **220**（`backend/tests/` 184 + `app/tests/` 13 + 根 `tests/` 23）；`backend/tests/` 全量文件（含非 `.py`）为 **189**，两种口径勿混用 |

### 2026-12 复核新增（新闻 / 目录 v2 / 品牌 / 数据诚信）

| 优先级 | 项 | 说明 |
|:-------|:---|:-----|
| 🟠 P1 | **新闻模块部分文件未入库** | `20261221_000002_add_news_geo_fields.py`、`NewsGeoPanel.tsx`、`NewsTranslationPanel.tsx`、`NewsMarkdownEditor.tsx`、`NewsTaxonomyPage.tsx`、`pages/news/components/NewsGeoBlocks.tsx`、`NewsSidebar.tsx`、`frontend/e2e/news/*` 在 `git status` 中为**未跟踪**；已跟踪的 news 后端/前端文件也处于 modified 状态。提交 `9a3970ad` 自述「本机无 Postgres，后端测试无法实跑」——**该模块尚未经数据库实跑验证** |
| 🟠 P1 | **`torch` 依赖仍未声明**（沿用 2026-10-25 发现） | 源码 9 个文件 `import torch`，`requirements*.txt` 仍无声明；`models/` 仅 `best_generator.pt`，而 `.env.example` 指向另两个 `pepinvent_*.pt` 文件缺失 |
| 🟠 P1 | **Alembic 迁移链存在多 head** | `versions/` 103 个 `.py`，脚本解析出 79 个 revision、**27 个未被引用的 head**；初始基线 `20260502_000000_initial_schema`，最新 `20261221_000002_add_news_geo_fields`。不可简单视为单主线，合并前须 `alembic merge` 评估 |
| 🟠 P1 | **品牌资产重建脚本未入库** | ADR-048 与 `public/brand/README.md` 称 `temp/build_brand_assets.py` 是「唯一事实源」，但 `temp/` 被 `.gitignore` 忽略 → **新克隆环境无法重建品牌资产** |
| 🟡 P2 | **ADR-046 编号冲突** | 同时存在「数据库连接池治理」与「科学配方生成引擎 v2 架构」两份，已按 `NNNb` 登记（046b），但索引仍有歧义 |
| 🟡 P2 | **ADR-047 正文未随实现更新** | ADR D1 仍写「只产出 `dist/index.html`」，而 `home-snapshot.mjs` 已扩为 **18 页**（3 首页 + 15 子页） |
| 🟡 P2 | **公开目录 sitemap 与实际参数不一致** | `sitemap.xml` 列了 22 条 `?family=CODE`，但列表页只读 `?view=family`、家族筛选不写 URL → 这些参数页**实际不会生效**；sitemap 也缺 `/herb-dictionary` 与 `/sequence/` 条目 |
| 🟡 P2 | **公开目录缺 SEO 组件** | `pages/peptide-catalog`、`pages/herb-catalog` 均无 `setMeta` / `setCanonical` / JSON-LD（对比 news 有 `NewsSEO`），纯 SPA 下仅依赖 `index.html` 全局 meta |
| 🟡 P2 | **食源家族数量口径不一** | 前端注释「22 个食源家族」，`docs/plans/peptide-catalog-v2-redaction-and-expansion.md` 与后端 docstring 为「291 条 / 16 个家族」，后端 `counts.l1` 为 24 → 对外口径需统一 |
| 🟡 P2 | **公开目录入口缺失** | `PublicLayout` 导航只有「首页 / 登录」，首页与落地页均未链接两个目录页；游客只能靠直达 URL、sitemap 或登录后侧边栏进入 |
| 🟡 P2 | **`PublicPeptideFamilies` / `PublicPeptideSequences` 未接线** | 全仓仅测试文件引用，生产页面无导入 → 「公开序列库」没有独立带筛选的列表入口 |
| 🟡 P2 | **小程序配置漂移** | `config/env.js` 硬编码 `development` 与内网 IP `172.20.6.83`；生产占位域名 `api.rmfood.com` 与证书/隧道域名 `agnet.ltd` 不一致；`api.js` 的 `tokenKey='rmfood_token'` 与 `app.js` 读写的 `access_token` 键名不同 |
| 🟡 P2 | **小程序 5 个页面未注册** | `login` / `compare` / `test` / `profile/favorites` / `profile/feedback` 磁盘存在但不在 `app.json` 的 `pages` / `subpackages` 中 |
| 🟢 P3 | **`llms.txt` / `robots.txt` 未入库** | `llms.txt` 为未跟踪（`??`）、`robots.txt` 为 modified（`M`）；`git log -- frontend/public/llms.txt` 无记录，是否已随镜像发布待确认 |
| 🟢 P3 | **`backend/` 根目录一次性脚本仍待决策** | 40 个 tracked 脚本（启动/停止 12 + 探针/排障 28），其中 12 个与根 `start.ps1` 冗余 |
| 🟢 P3 | **`docs/` 根目录 313 个文件** | 文档散落，需按主题归档（`reports` / `reviews` / `plans` 已分目录） |
| 🟢 P3 | **CI `rollback` job 不回滚数据库** | 仅回滚镜像，全程无 `alembic` 调用；带迁移的版本被回滚后数据库仍停在新 schema |

### 2026-12 已解决项

| 项 | 原状态 | 解决方式 |
|:---|:-------|:---------|
| 🟠 **数据诚信：编造溯源** | `synthetic_unverified` 7,633 条带假 `dfbp_id`；7,560 行合成肽带编造 IC50/μM | 清除假 DFBP 溯源；合成行 `activity_value` / `value_numeric` / `value_unit` **置空**；新增三档 `traceability`（`doi` / `database` / `none`）派生字段 |
| 🟠 **数据诚信：伪引用文献** | `LITERATURE_DATABASE` 24 条带 DOI 文献经 CrossRef 核验为**整库系统性编造**（0/24 作者匹配、14 条 DOI 指向无关论文、10 条 DOI 不存在） | 报告服务剥离伪引用渲染，整段诚实降级为「文献证据待核验」；回归测试 3/3 |
| 🟠 **数据诚信：伪造 OB%/DL** | 食品原料 OB%/DL 为编造值 | TCMSP 二次匹配补真实派生值，**11 伪 → 86 真** |
| 🟠 **机制空转：君臣佐使** | `skeleton_constraints` 算出但从未传入 GA，角色为事后贴标签 | `optimize()` 新增 `skeleton_constraints` 参数；`_evaluate_structural_compliance` 追加骨架君药命中加分，经 fitness 生效；契约测试 7/7 |
| 🟡 **构建产物入库** | 7 个构建产物目录 / 675 个文件被跟踪 | `git rm --cached` + `.gitignore` 过程产物规则（commit `e6dd60fb` / `c11ecfb7`） |
| 🟡 **内部资料泄露风险** | 内部资料位于静态根目录；自助注册开放 | 内部资料撤出静态根目录，**自助注册默认关闭**（commit `1f3f2065`） |
| 🟡 **审计身份缺失** | `request.state.user_id/username` 无人写入，HTTP 审计 uid 恒为 `None` | 修复写入链路，新闻模块审计身份正确落库 |
| 🟡 **ADR-046 连接池提案** | 📋 提案 | 升级为「已拍板已实施」，补部署灰度指引（commit `3b38c062`） |

### 本轮已解决（v2.0.0，2026-10-25）

| 项 | 原状态 | 解决方式 |
|:-----|:-------|:---------|
| 🔴 P0 版本号口径不统一 | `package.json` ×3 = 1.0.0、`pyproject.toml` = 2.0.0、`config.py` = "1.0.0"、README = v2.0 / v10.0、0 tag | 以 `pyproject.toml` 的 `2.0.0` 为锚点，8 个承载点统一，CI `version-gate` 强制，打 `v2.0.0` tag。见 [ADR-038](docs/adr/ADR-038-语义化版本发布体系.md) |
| 🔴 P0 运行时版本不可信 | `settings.app_version` 永远返回 `"1.0.0"` | 改为读取 `backend/app/version.py`，实测返回 `2.0.0` |
| 🟠 P1 `APP_VERSION` 死配置 | `.env.example` 声明但运行时从不读取 | `Settings` 新增 `app_version_override` 字段，环境变量已生效 |
| 🟠 P1 版本端点从未注册 | `register_version_routes` 因 `'_IncludedRouter' object has no attribute 'path'` 抛异常，被 try/except 静默降级 | 改用 `getattr(route, "path", None)` 防御，`/api` 与 `/api/v1/info` 首次成功注册 |
| 🟡 P2 `LICENSE` 文件缺失 | README 与徽章声明 MIT 但无实体文件 | 补入根目录 [`LICENSE`](LICENSE) |
| 🟠 P1 旧 README 数字严重过时 | 迁移 16 / TS 错误 140 / 后端 247 / 前端 839 / 端点 52 | 本文件已按实测全部更正（75 / 0 / 1,430 / 1,486 / 890） |
| 🟢 无版本治理工具 | 手工维护 6 处版本号 | 新增 `scripts/version/` 五个脚本 + 5 个 npm scripts |
| 🟡 P2 运行期产物被提交入库 | `pg_data_new/` 971 + `coverage_measurements/` 95 + `pytest-of-Administrator/` 73 = **1,139 文件**被跟踪，占 `backend/` 的 39.4% | 三者全部 `git rm --cached`（磁盘保留，不物理删除）+ `.gitignore` 卫生分区 15 条规则防回归；`backend/` 跟踪文件 **2,891 → 1,731** |
| 🟡 P2 运行期 OpenAPI 导出物入库 | `openapi_clean.json` / `openapi_cleaned.json` / `openapi_fixed.json` 合计 4.27 MB，前两者 md5 相同（重复副本），三者均 mojibake；全仓**零代码引用**（`main.py:952 get_openapi_fixed()` 是函数名巧合，动态调用 `get_openapi()` 不读文件） | 移出索引并归档 + `backend/openapi_*.json` 规则 |
| 🟡 P2 误命名的运行日志入库 | `herb_mechanisms_patch.txt` 名为"数据补丁"，实为 UTF-16 LE PowerShell 控制台日志（38,966 字节 / 19,483 字符，含 SciPy 版本告警） | 移出索引并归档 + 精确文件名规则 |
| 🟢 P3 版本承载点清单双写 | `version-sources.js` 与 `version.py` 的 `VERSION_SOURCE_FILES` 需人工同步，无自动化校验 | `check-version.js` 新增 `--verify-source-list`（默认开启），从 Python 侧正则解析并与 JS 侧双向对比（缺失/多余/顺序差异均非 0），`version:check` 与 `version:check:ci` 强制；实测双写一致 |
| 🟠 P1 rc 无法转正为正式版 | `version:bump -- rc` 后**无任何路径**产出正式版（patch/minor/major 保留 `-rc.N`，`prerelease` 反而推进 minor），脚本注释与实现不符 | 新增 `final` kind：只剥离 prerelease 后缀，M.N.P 与 build metadata 不变，已是正式版则报错；同时修正 `prerelease` 语义（正式版→bump patch 加标识符，预发布→递增标识符） |
| 🟢 版本工具链零测试 | `scripts/version/` 无任何单元测试 | 新增 `version:test`（`node:test`），**45 用例**覆盖 bump 运算 / 各 kind 解析 / 双写漂移检测 / build metadata 落盘 / 退出码，全绿 |
| 🟢 无发布流程文档 | 版本治理仅靠脚本注释与个人记忆 | 新增 [docs/release/](docs/release/) 三份文档（总览 / CHECKLIST / ROLLBACK），含两轴判定表、完整 checklist 与四类回滚场景 SOP |
| 🟠 P1 ADR-007 迁移路径陈旧 | 文中 `backend/app/migrations/versions/` 与 `backend/app/core/migration.py` 两条路径均不存在 | 已按实际结构更正为 `backend/alembic/versions/`（75 个版本文件）与 `backend/app/core/compliance/migration.py`，并补充 `backend/migrations/` 遗留目录说明与修订记录 |

### 上一轮已完成项（2026-06-10 审计，历史记录）

| 项 | 状态 |
|:-----|:----:|
| `xlsx` 替换为 ExcelJS | ✅ |
| TypeScript 5.7.3 稳定 | ✅ |
| 生产构建 minify | ✅ |
| Mock 数据分离（独立 `mockData.ts`） | ✅ |
| `console.log` 清理（413→0） | ✅ |
| bare except 修复（136→0） | ✅ |
| API Key 加密存储（AES-256-GCM + HKDF + 密钥轮换） | ✅ |
| 路由注册统一（自动发现注册中心） | ✅ |
| 六边形架构违规修复（`mobile_facade` 端口注入） | ✅ |
| request_id 传播（contextvars） | ✅ |
| 测试覆盖提升（+259 用例，阈值 70%） | ✅ |
| devcontainer（Python 3.12 + Node 20） | ✅ |
| 部署脚本（一键部署 + 数据库备份） | ✅ |
| 每日安全扫描（GitHub Actions 定时） | ✅ |
| 后端 `print()` 棘轮治理（存量 94 处 → 只减不增） | ✅（基线 `scripts/qc-baseline.json`） |
| OpenTelemetry 分布式追踪 | ✅ |
| API 版本协商机制（`X-API-Version` 响应头） | ✅ |
| 邮件服务（`forgot_password`） | ✅ |
| husky / lint-staged 提交钩子 | ✅ 已治理（2026-10-28）：死声明已移除、`.husky/{pre-commit,pre-push}` 经 `npm run hooks:setup` 接线到 `.git/hooks/`，pre-push 测试门禁已生效 |
| 移除未使用依赖（`passlib`） | ✅ |
| **TypeScript 编译错误清零（1,331 → 0）** | ✅（2026-10-25 实测） |

---

## 贡献指南

### 提交流程

```
Fork → Clone → 分支 (feature/fix/docs/refactor)
     → 编写 → 本地测试 → Conventional Commits → Push → PR
```

### 分支与提交规范

| 语言 | 工具链 | 规范 |
|:-----|:-------|:-----|
| Python | Ruff + Black + isort | target py312，禁 bare except |
| TypeScript | ESLint 9 + Prettier | strict mode，ES2023 |
| Commit | Conventional Commits | `feat:` / `fix:` / `docs:` / `refactor:` / `test:` / `chore:` |
| 测试 | pytest / Vitest / Playwright | 新功能必含测试 |

### 开发约定

1. **禁止使用假数据/模拟数据**交付生产功能；Mock 仅限开发期且须独立模块
2. **UI 图标一律使用纯 SVG**（`lucide-react` / `GlobalIcons`），禁止 emoji 充当功能图标
3. **主题样式必须走 Design Token**，禁止硬编码颜色；提交前跑 `npm run theme:gate`
4. **架构变更须先写 ADR**，参考 [docs/adr/index.md](docs/adr/index.md) 编写指南
5. **新增 AI 引擎阈值须集中配置**，禁止散落的魔法数字（参考 2026-10-25 治理批次）
6. **独立模块先行开发、全链路测试通过后再合并入主项目**
7. **发布须走文档化流程**：先按 [docs/release/](docs/release/) 判定改动属于轴 A（平台版本）还是轴 B（API 契约），再执行 CHECKLIST；回滚遵循 ROLLBACK 四类场景 SOP
8. **版本承载点禁止手工编辑**：一律用 `npm run version:bump`，否则 8 处镜像极易漂移

### 提交前自检

```bash
# 版本治理：一致性门禁 + 工具链自测
npm run version:check      # 8 个承载点 + JS/Python 双写清单
npm run version:test       # 45 个用例

# 前端
cd frontend && npx tsc --noEmit && npm run lint && npm run test && npm run theme:gate:ci

# 后端
cd backend && pytest tests/ -q && black --check app/ && ruff check app/
```

### 发布流程（简版，完整版见 [docs/release/CHECKLIST.md](docs/release/CHECKLIST.md)）

```
1. 判定轴      轴 A（平台版本）还是轴 B（API 契约）？两轴可独立演进
2. 提升版本    npm run version:bump -- patch|minor|major|rc    # rc 转正用 final
3. 手写 CHANGELOG   bump 只写骨架，条目内容必须手写
4. 门禁        npm run version:check && npm run version:test
5. 提交 + tag  git commit && git tag -a v<VERSION> -m "..."
```

> `version:bump` **绝不代提交**，只打印建议命令。tag 须为 annotated tag，推送需人工执行。

---

## 许可证与致谢

### 许可证

**[MIT License](LICENSE)**

完整条款见仓库根目录 [`LICENSE`](LICENSE)。自 `v2.0.0` 起（2026-10-25）LICENSE 实体文件已入库，
与 README 徽章、`package.json` 的 `license: MIT` 声明一致。

### 致谢

[FastAPI](https://fastapi.tiangolo.com/) · [React](https://react.dev/) · [TypeScript](https://www.typescriptlang.org/) · [Vite](https://vitejs.dev/) · [TailwindCSS v4](https://tailwindcss.com/) · [Radix UI](https://www.radix-ui.com/) · [SQLAlchemy](https://www.sqlalchemy.org/) · [Alembic](https://alembic.sqlalchemy.org/) · [Zustand](https://zustand.docs.pmnd.rs/) · [TanStack Query](https://tanstack.com/query) · [React Router](https://reactrouter.com/) · [Recharts](https://recharts.org/) · [d3](https://d3js.org/) · [three.js](https://threejs.org/) · [framer-motion](https://www.framer.com/motion/) · [i18next](https://www.i18next.com/) · [Playwright](https://playwright.dev/) · [Vitest](https://vitest.dev/)

**领域专用**：[Peplink](https://github.com/brianhbyrne/peplink) · [RDKit](https://www.rdkit.org/) · [SELFIES](https://selfies.molecular.cr/) · [PepINVENT](https://github.com/MolecularAI/PepINVENT) · [ChromaDB](https://www.trychroma.com/) · [FastEmbed](https://maartengr.github.io/FastEmbed/) · [Open Food Facts](https://world.openfoodfacts.org/) · [TCMSP](http://lcp.mbcn.net.cn/tcmsp.php) · [DFBP](https://www.dfbp.cn/)

**数据源**：TCMSP 中药系统药理学数据库 · SymMap · RMCHM · CFAM 药食同源目录 · DFBP 活性肽数据库 · UniProt / SwissProt · Open Food Facts

**标准与法规**：GB 16740-2014《食品安全国家标准 保健食品》· 中国药食同源物质目录 · 《中华本草》

---

<p align="center">

**RMFOOD 智能配方设计平台** · 药食同源 · AI 驱动 · 循证研发

Made with care by RMFOOD Team

</p>
