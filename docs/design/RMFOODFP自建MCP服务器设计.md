# RMFOODFP 自建 MCP 服务器设计

> 状态：草案 v0.1（2026-11-09）
> 范围：把 RMFOODFP 平台自身的数据与能力暴露为 **MCP 服务器**，供外部 AI 客户端（Claude Desktop / Cursor / 其它平台）调用。
> 关联：[ADR-001 六边形架构重构](../adr/ADR-001-六边形架构重构.md)、[ADR-004 DDD 有界上下文划分](../adr/ADR-004-领域驱动设计有界上下文划分.md)、[ADR-006 认证授权与访问控制](../adr/ADR-006-认证授权与访问控制策略.md)、[ADR-010 AI/ML 服务集成](../adr/ADR-010-AI-ML服务集成架构策略.md)

---

## 1. 背景与双向定位

RMFOODFP 已具备 **MCP 客户端**能力：settings 页可管理外部 MCP 服务器（`ai_mcp_servers` 表，`McpServerConfig`），支持 stdio / sse / http 三种传输，由 `app/services/ai/agent/mcp_bridge.py` 连接外部服务器（如 pubmed / github），把它们的工具注册进 AI 员工的 orchestrator，作为"外部能力"。

本设计补齐另一半：**RMFOODFP 作为 MCP 服务器（被调方）**，把平台的配方 / 食物 / 中药能力暴露为 MCP 工具，让外部 AI 客户端能查询。

### 1.1 双向定位的价值

| 角色 | 现状 | 价值 |
|:-----|:-----|:-----|
| MCP **客户端**（已具备） | 调外部 pubmed / github / 营养数据库 | AI 员工"借外部能力"，扩展知识边界 |
| MCP **服务器**（本设计） | 被外部 Claude/Cursor 调 | 平台成为"配方领域事实源"，外部 AI 直接消费平台数据，形成生态入口 |

一个具体场景：用户在 **Cursor** 里写科研笔记，直接 `@rmfood` 调用 `search_herbs` / `get_ingredient` 查药食同源原料的性味归经，无需切换到 RMFOODFP 网页。平台数据被"嵌入"到开发者的日常工作流，提升粘性与专业口碑。

### 1.2 与既有 `services/mcp_server` 的关系（关键，勿混淆）

探查发现，仓库里已有一套 **MCP 服务器服务层**，但它不是"独立可被外部客户端拉起的服务器"：

| 路径 | 角色 | 传输 | 备注 |
|:-----|:-----|:-----|:-----|
| `app/services/mcp_server/__init__.py` | 工具注册表 `MCP_TOOL_REGISTRY`（约 20 个只读工具） | — | 工具 schema 定义 |
| `app/services/mcp_server/handlers.py` | 工具执行（`handle_tool_call`） | — | 部分 handler 为简化桩（见 §3.4） |
| `app/services/mcp_server/api.py` | FastAPI 端点 `/api/v1/mcp/*` | HTTP | 平台进程内暴露 |
| `app/api/v1/github_mcp_router.py` | GitHub MCP 代理 | HTTP JSON-RPC | 手写 JSON-RPC 先例 |
| `app/services/ai/agent/mcp_bridge.py` | **MCP 客户端** | http/sse/stdio | 调外部，非本设计范围 |
| `app/mcp_server/`（**本设计新增**） | 独立进程 stdio MCP 服务器适配器 | **stdio** | 供 Claude Desktop / Cursor `command` 拉起 |

结论：**不需要从零造工具**。`services/mcp_server` 已经定义了合理的只读工具集与查询逻辑；本设计的 `app/mcp_server/` 是它的一个 **stdio 传输适配器**，复用同一套工具语义与数据访问，是六边形架构里的一个新 **adapter**。

---

## 2. 技术选型

### 2.1 决策：MVP 采用零依赖手写 JSON-RPC，暂不引入 mcp SDK 服务器封装

`backend/venv` 已安装 **`mcp==2.2.0`**。但有一个**重大版本坑**：

> **mcp 2.x 把 `FastMCP` 改名为 `MCPServer`**。`mcp/server/fastmcp.py` 已被替换为一个只抛 `ModuleNotFoundError` 的桩，注释明确写：
> *"This is mcp 2.x, where FastMCP was renamed to MCPServer (from `mcp.server.mcpserver import MCPServer`) ... or pin 'mcp<2' to keep running v1 code."*

这意味着网上绝大多数 FastMCP 教程 / 示例（`from mcp.server.fastmcp import FastMCP`）在当前环境**全部失效**，且 2.x API 仍在演进。

**选型对比：**

| 方案 | 优点 | 缺点 | 结论 |
|:-----|:-----|:-----|:-----|
| **A. 零依赖手写 JSON-RPC over stdio**（采纳） | 无 SDK 版本风险；MCP 协议本体极小（line-delimited JSON-RPC 2.0）；仓库已有两个成熟先例（`demo_stdio_mcp_server.py`、`github_mcp_router.py`） | 需自己维护协议方法；不支持 streamable-http / 资源订阅等高级能力 | ✅ MVP 采纳 |
| B. mcp 2.x `MCPServer` | 官方 SDK | 2.x 改名后生态示例失效；API 未稳；引入对 SDK 大版本的耦合 | ⏸️ 暂缓，待 2.x 稳定或高级能力刚需时再评估 |
| C. 独立 `fastmcp` 库（PyPI） | 高层封装 | 新增重依赖；与项目"不随意引入大依赖"约束冲突 | ❌ 不采纳 |

**理由**：MVP 只需 `initialize` / `tools/list` / `tools/call` 三个方法、stdio 一种传输，手写约 150 行即可稳定跑通，且与现有 `demo_stdio_mcp_server.py`、`github_mcp_router.py` 风格一致、易维护。协议升级（如 streamable-http）是**传输层**关注点，届时可在 `app/mcp_server/` 内新增 http adapter，不影响工具层。

### 2.2 与 FastAPI 的契合

stdio 服务器是**独立进程**，不内嵌 FastAPI。它复用的是**服务层 / 模型层**（`app.models.*`、`app.services.*`、`app.core.database.session.get_db`），而非 HTTP 路由。鉴权对 stdio 形态靠"本地进程信任 + 启动参数绑定租户"（§5），不涉及 HTTP token 校验。HTTP(SSE/streamable-http) 形态（§6）则可直接挂在现有 FastAPI 上，复用 `api.py` 的依赖注入。

---

## 3. 工具清单

### 3.1 设计原则

1. **只读优先**：MCP 对外暴露一律只读（SELECT），无任何写工具。配方设计/优化涉及写库与商业算法，**不对外暴露**。
2. **复用既有 handler 语义**：工具名与 `services/mcp_server/handlers.py` 对齐，避免两套语义。
3. **诚实分级**：数据模型成熟、handler 真实可用的才列入可暴露；handler 为桩/依赖不完整的不列入。

### 3.2 工具清单（按成熟度分级）

#### ✅ P0 — MVP（数据模型成熟，handler 真实，骨架已实现前 2 个）

| 工具名 | 输入 | 输出 | 数据来源 | 只读 |
|:-------|:-----|:-----|:---------|:----:|
| `search_herbs` | `query:str`(名称/拼音), `limit:int≤50` | `[{id,name,pinyin,property(四气),flavor(五味),category}]` | `FoodMaterial` 表（`app/models/food_material.py`） | ✅ |
| `get_ingredient` | `ingredient_id:int` 或 `name:str` | `{id,name,pinyin,property,flavor,category,meridian(归经),toxicity,functions(功效)}` | `FoodMaterial` 表 | ✅ |
| `list_ingredients` | `property?`(寒/凉/平/温/热), `category?`(根茎/花叶/果实/种子), `limit≤50` | `[{id,name,property,category}]` | `FoodMaterial` 表 | ✅ |

> 说明：`search_herbs` / `get_ingredient` 已在骨架 `app/mcp_server/tools.py` 实现（MVP 只暴露这 2 个）。`list_ingredients` 为紧随其后的第 3 个，handler 已存在于 `handlers.py`。

#### 🟡 P1 — 次批（数据模型成熟，但需补 handler 或确认字段）

| 工具名 | 输入 | 输出 | 数据来源 | 只读 | 成熟度备注 |
|:-------|:-----|:-----|:---------|:----:|:-----------|
| `list_formulas` | `organization_id?`, `status?`, `limit` | `[{id,name,status,category,created_at}]` | `Formula` 表 | ✅ | 模型成熟；需补 **tenant 过滤** |
| `get_formula` | `formula_id`, `include_versions?` | 配方详情 + 成分列表 | `Formula` 表 | ✅ | `ingredients` 字段结构需确认 |
| `search_formulas` | `query`, `category?`, `limit` | `[{id,name,category,status}]` | `Formula` 表 | ✅ | 模型成熟 |
| `get_erb_property` | `name:str` | 性味归经/毒性/功效 | `FoodMaterial` 表 | ✅ | handler 已存在 |
| `search_knowledge_graph` | `query`, `node_type?`, `limit` | `[{id,label,type,content_preview}]` | `KnowledgeGraphNode` 表 | ✅ | 模型存在；内容质量待评估 |

#### 🔴 P2 — 暂不暴露（诚实评估：当前不适合对外）

| 工具名（候选） | 不暴露的原因 |
|:---------------|:-------------|
| `check_compliance` / `check_contraindications` | 依赖 `SafetyCheckerService`；**合规判定属核心安全设施**，对外输出需极谨慎，且 [记忆](../../../CLAUDE.md) 记录配方生成存在"结构性合规失效"，暴露前必须先修复合规可信度 |
| `calculate_cost` | 依赖 `FactEngine`；成本模型涉及商业敏感与组织私有数据，需严格 tenant 隔离后评估 |
| `get_stability_prediction` | 依赖 `ArrheniusStabilityModelService`；预测结果科学严谨性待验证，不宜对外 |
| `trace_*` / `list_samples` / `get_sample_result` / `list_doe_runs` / `get_doe_model` | 批次追溯 / 样品测试 / DOE 涉及**组织私有实验数据**；且 `handlers.py` 中 `trace_ingredient_forward`、`list_doe_runs`、`get_doe_model` 当前是**返回提示文本的桩**，非真实实现 |
| 配方设计 / 优化 / 体质辨识 / 营养计算（氮折算系数） | 属核心算法 + 写路径 + 个性化上下文，**设计上就不做只读 MCP 工具**；未来若暴露应走"生成任务 + 轮询"异步模式，且不在 MVP |

### 3.3 营养计算 / 体质辨识为何不在 MVP

用户提问中列了"营养计算（氮折算系数）、体质辨识"。诚实评估：
- **氮折算系数**：是配方生成/营养成分计算的内部算法环节，强依赖配方上下文与个性化输入，单独作为只读 MCP 工具语义不清（输入输出难界定），且属于核心算法。**不列入**。
- **体质辨识**：属诊断类功能，涉及健康建议，合规与责任边界敏感，且依赖用户主观输入的交互流程，不适合做成无状态只读 MCP 工具。**不列入**。

### 3.4 既有 handler 的成熟度诚实说明

`services/mcp_server/handlers.py` 中约 20 个 handler **并非都可用于对外暴露**：
- 真实实现：`_search_herbs`、`_get_ingredient`、`_list_ingredients`、`_list_formulas`、`_get_formula`、`_search_formulas`、`_get_erb_property`、`_search_knowledge_graph`、`_list_organizations`、`_get_organization`、`_get_batch` 等。
- **桩/简化**：`_trace_ingredient_forward`（返回 note）、`_list_doe_runs`（返回 note）、`_get_doe_model`（返回 note）、`_trace_batch_ingredients`（简化为按组织查 lot）。
- 本设计 MVP 只暴露前两类中数据模型最干净、纯字典表、无 tenant 纠缠的 `search_herbs` / `get_ingredient`。

---

## 4. 架构契合（六边形 / Ports & Adapters）

### 4.1 分层与依赖方向

六边形架构要求**领域层零外部依赖**，适配器实现端口接口。MCP 服务器是**驱动侧适配器（driving adapter）**——它接收外部请求，调用领域/应用服务，**不绕过**服务层直接写业务逻辑。

```
┌────────────────────────────────────────────────────────────────┐
│                     外部 MCP 客户端                              │
│         (Claude Desktop / Cursor / 其它平台)                     │
└───────────────────────────┬────────────────────────────────────┘
                            │ stdio (line-delimited JSON-RPC 2.0)
                            ▼
┌────────────────────────────────────────────────────────────────┐
│  驱动适配器  app/mcp_server/server.py        [新增]              │
│  - JSON-RPC 解析 / 分发（initialize/tools/list/tools/call）      │
│  - UTF-8 强制、错误映射、进程生命周期                             │
└───────────────────────────┬────────────────────────────────────┘
                            │ 调用（同进程函数调用）
                            ▼
┌────────────────────────────────────────────────────────────────┐
│  工具适配层  app/mcp_server/tools.py         [新增]              │
│  - TOOL_DEFINITIONS（工具 JSON Schema，MVP 2 个）                │
│  - call_tool() → 参数校验 → 路由到数据访问 → 降级兜底            │
└────────────┬──────────────────────────────┬────────────────────┘
             │ 优先：真实数据                  │ 降级：静态示例数据
             ▼                              ▼
┌────────────────────────────┐  ┌──────────────────────────────┐
│  服务/模型层（复用，不改）    │  │  内置示例数据 _SAMPLE_HERBS    │
│  app.models.food_material   │  │  （仅骨架验证用，标记         │
│  FoodMaterial               │  │   _source="sample"，绝不      │
│  app.core...get_db (port)   │  │   伪装成真实库）              │
└────────────┬───────────────┘  └──────────────────────────────┘
             │ async SQLAlchemy
             ▼
        ┌─────────┐
        │ Postgres│
        └─────────┘
```

### 4.2 关键设计点

1. **领域层零改动**：`app/mcp_server/` 只 **import** `app.models.*` 与 `get_db` 端口，不修改任何领域/模型代码。MCP 是"外挂适配器"。
2. **与既有 `services/mcp_server` 的关系**：`app/mcp_server/tools.py` 当前**自带精简工具定义**（MVP 2 个），刻意不直接 import `services.mcp_server.MCP_TOOL_REGISTRY`，原因：后者含约 20 个工具，其中多数不满足"只读可暴露"标准（§3.4），直接复用注册表会一次暴露全部（含桩 handler）。**后续统一**：P1 阶段应把 `app/mcp_server/tools.py` 的工具定义重构为"从 `services/mcp_server` 注册表按白名单挑选"，避免两处维护。这是已知的**技术债**，记入 §7 路线图。
3. **端口复用**：数据访问走 `app.core.database.session.get_db` 这一既有端口（async generator yielding `AsyncSession`），与平台其它 adapter 一致。
4. **降级策略显式化**：真实库不可用时降级到静态示例数据，结果带 `_source: "sample"` 标记，**绝不伪装成真实数据**——呼应平台"降级标记不得被丢弃"的历史教训（见配方生成审计记忆）。

---

## 5. 安全与鉴权

### 5.1 威胁模型

对外暴露 = 把内部数据放到平台信任边界之外。主要风险：
1. 未授权访问（数据泄露）
2. 越权跨租户读取
3. 滥用 / 资源耗尽
4. 通过工具输出侧信道泄露敏感字段

### 5.2 鉴权方案（按传输形态）

| 形态 | 鉴权机制 | 说明 |
|:-----|:---------|:-----|
| **stdio**（MVP） | **本地进程信任 + 启动参数绑定租户** | stdio 由本地客户端（Claude Desktop）拉起子进程，等价于"本机已授权用户"。通过 `--tenant <id>` 启动参数绑定单一租户，子进程**只能访问该租户数据**。无网络暴露面。 |
| **HTTP / SSE**（P1） | **API Key / Bearer Token** | 复用 `github_mcp_router.py` 的双通道模式：`X-Internal-Token`（内部服务）或 `Authorization: Bearer <JWT>`（登录用户）。生产建议签发**专用 MCP API Key**（scope 限定只读工具集），落库加密（复用 `EncryptionUtils` + `auth_token_encrypted` 同款方案）。 |

### 5.3 多租户隔离

平台是 tenant 隔离的。MCP 工具**必须**带 tenant 约束：
- **stdio**：`--tenant <id>` 固定单租户。所有查询追加 `where(Model.tenant_id == tenant_id)`。
- **HTTP**：从鉴权主体（JWT `tenant_id` claim 或 API Key 绑定租户）解析 tenant，禁止客户端传入 `tenant_id` 参数。
- **当前实现说明（诚实）**：MVP 的 `search_herbs` / `get_ingredient` 查询 `FoodMaterial` **药食同源字典表**，该表在当前数据模型下是**全局共享字典**（无 `tenant_id`，所有租户共用同一份中药材字典），因此 MVP 暂不追加 tenant 过滤是**正确的**。但 `tools.py` 的 `call_tool()` 已预留 `tenant_id` 参数并在文档注明：一旦接入组织级数据（如 `Formula`、批次、样品），**必须**追加 `where(tenant_id == ...)`。此约束写入代码注释与本文档，防止后续接入私有数据时遗漏。

### 5.4 只读约束

- 工具层只做 `select`，无任何 `insert/update/delete`。
- `FoodMaterial` / `Formula` 等模型仅查询，不触发 ORM 级联写。
- 代码评审硬约束：`app/mcp_server/` 内不得出现写操作。

### 5.5 限流

| 形态 | 限流机制 |
|:-----|:---------|
| stdio | 单客户端单进程，天然串行（`for raw in sys.stdin` 逐条处理），无需额外限流。可在客户端侧限并发。 |
| HTTP（P1） | 复用平台既有限流设施（参考 ADR-045 对话接口限流思路）：按 API Key / 租户做令牌桶，`tools/call` 设 QPS 上限与日配额。 |

### 5.6 输出脱敏

对外工具输出仅返回白名单字段（如 `get_ingredient` 只返回性味归经/功效等公开字典信息），**不返回**内部主键外的敏感字段（成本、供应商、批次、配方完整克比）。工具输出经长度截断，防大结果拖垮客户端。

---

## 6. 两种暴露形态

### 6.1 stdio（MVP，已实现）

- **场景**：本地 AI 客户端（Claude Desktop / Cursor）。
- **形态**：客户端以 `command` 拉起 `python app/mcp_server/server.py --tenant 1`，通过 stdin/stdout 交换 line-delimited JSON-RPC。
- **配置示例**（Claude Desktop `claude_desktop_config.json`）：
  ```json
  {
    "mcpServers": {
      "rmfood": {
        "command": "D:/RMFOODFP/backend/venv/Scripts/python.exe",
        "args": ["D:/RMFOODFP/backend/app/mcp_server/server.py", "--tenant", "1"]
      }
    }
  }
  ```
  > 路径用正斜杠，规避 Windows 反斜杠被 shlex 当转义符（见 `mcp_bridge._split_stdio_command` 的 Windows 处理教训）。
- **鉴权**：本地进程信任 + `--tenant` 绑定。

### 6.2 HTTP(SSE / streamable-http)（P1，规划）

- **场景**：远程客户端、其它 SaaS 平台。
- **形态**：复用现有 FastAPI，新增 `/api/v1/mcp/rpc`（JSON-RPC over HTTP POST）或 streamable-http 端点，复用 `tools.py` 的 `call_tool`。**可与既有 `/api/v1/mcp/tools`（`api.py`）整合**。
- **鉴权**：API Key / JWT（§5.2）。
- **注意**：streamable-http 是 MCP 协议较新能力，若用 SDK 需回到 §2.1 的版本坑评估。MVP 后按需实现。

---

## 7. 分期落地路线

| 阶段 | 目标 | 工具 | 状态 |
|:-----|:-----|:-----|:-----|
| **M0（MVP，本次）** | 证明骨架可跑通 MCP 握手 + 工具调用 | `search_herbs`、`get_ingredient`（stdio，静态兜底 + 真实库优先） | ✅ 已完成并验证 |
| **M1** | 补齐 P0 第 3 工具 + 接真实库验证 | + `list_ingredients`；真实 Postgres `FoodMaterial` 数据跑通 | ⏳ |
| **M2** | 工具定义统一 + P1 只读工具 | 从 `services/mcp_server` 注册表白名单挑选；+ `list_formulas` / `get_formula` / `search_formulas` / `get_erb_property`（含 tenant 过滤） | ⏳ |
| **M3** | HTTP 形态 + 鉴权限流 | `/api/v1/mcp/rpc` streamable-http；API Key 签发；限流配额 | ⏳ |
| **M4** | 高级能力评估 | 评估切 mcp SDK `MCPServer`（待 2.x 稳定）；资源订阅；写工具（如"提交配方草稿"，需强鉴权 + 审计） | ⏳ 远期 |

**技术债登记**：`app/mcp_server/tools.py` 当前自带工具定义，与 `services/mcp_server.MCP_TOOL_REGISTRY` 存在重复。M2 必须收敛为"单一注册表 + 白名单挑选"，避免两处维护漂移。

---

## 8. 骨架验证结果（M0）

**验证方式**：`backend/scripts/verify_mcp_skeleton.py` 以子进程拉起 `server.py`，通过 stdin/stdout 走完整 MCP 握手，断言关键响应。

**环境**：`backend/venv` Python 3.11.15，`mcp==2.2.0`（未使用，走零依赖手写 JSON-RPC）。

**结果：8/8 全部通过（退出码 0）**

| 断言 | 结果 |
|:-----|:-----|
| `initialize` 返回 `protocolVersion=2024-11-05` | ✅ PASS |
| `initialize` 返回 `serverInfo.name=rmfood-mcp` | ✅ PASS |
| `tools/list` 暴露 2 个工具 | ✅ PASS |
| 工具含 `search_herbs` | ✅ PASS |
| 工具含 `get_ingredient` | ✅ PASS |
| `search_herbs "huo"` 命中藿香（DB 超时→sample 兜底，标记 `source=sample`） | ✅ PASS |
| `get_ingredient "茯苓"` 返回性味归经（脾、肺、肾经） | ✅ PASS |
| 未知方法 `nope/method` 返回 `-32601` | ✅ PASS |

**关键工程细节（踩坑记录）**：
1. **Windows asyncio stdin 陷阱**：`asyncio.connect_read_pipe` 在把**重定向文件**作为 stdin 时不会触发 EOF，导致进程挂住不退出。改用同步 `for raw in sys.stdin` 循环（与 `demo_stdio_mcp_server.py` 一致），async 工具用 `loop.run_until_complete` 执行。
2. **UTF-8 强制**：Windows 子进程 stdout 默认跟随控制台代码页（GBK），会把中文工具描述写成非 UTF-8 字节破坏客户端解析。已在 `_serve` 入口 `sys.stdin/stdout.reconfigure(encoding="utf-8")` 强制。
3. **DB 超时降级**：真实库查询用 `asyncio.wait_for(..., timeout=3.0)` 包裹，Postgres 不可达时 3 秒内降级到静态示例数据，绝不挂住 stdio。

**复现命令**：
```
D:/RMFOODFP/backend/venv/Scripts/python.exe D:/RMFOODFP/backend/scripts/verify_mcp_skeleton.py
```

---

## 9. 待决问题 / 后续

1. **工具定义收敛**：M2 统一到 `services/mcp_server` 注册表 + 白名单（见 §7 技术债）。
2. **`FoodMaterial` 是否真的全局字典**：需与数据团队确认该表是否含组织私有行；若有，M1 即补 tenant 过滤。
3. **合规类工具**：`check_compliance` 等在合规可信度修复前**不对外**（见 §3.2 P2 与配方生成审计记忆）。
4. **是否需要写工具**：远期若暴露"提交配方草稿"，需强鉴权 + 审计日志 + 幂等，风险高，暂不规划。
5. **是否发正式 ADR**：本设计若被接受，建议登记为 ADR-047（自建 MCP 服务器），与 ADR-010（AI/ML 集成）互引。
