# /agent 页面「功能不能使用」诊断与深度开发报告

> 日期：2026-11-24 ｜ 执行：lead（四路专家并行审计 + 统一集成修复）
> 页面：http://localhost:3000/agent（多智能体协作中心，四 tab：智能体/研发助手/群聊/任务中心）

## 一、首要根因（已修复实证）

**后端 uvicorn(8000) 服务未启动。**

- 诊断：前端 vite(3000) 在运行，后端 8000 无 python 进程、`/health` 失败。
- 影响：/agent 四个 tab 的全部功能（bots/groups/tasks/usage）都依赖 `/api/v1/*` 后端接口，后端未启动 → 全部功能报错不可用。
- 修复：后台启动 `venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000`（冷启动约 170s）。
- 实证：重启后 `GET /health` → 200 healthy；通过前端 3000 端口 vite proxy 访问 `/api/v1/bots|groups|tasks|usage/stats|bots/available-models` 均返回 **401（未登录）而非 404/连接失败**，证明「vite proxy → 后端」整条链路已通，路由存在且受认证保护。

> 结论：用户所见「功能不能使用」的**主体是后端服务未启动**，而非代码缺失。后端路由（bot_router/group_router/task_router/usage_router + infrastructure/bots_impl.py + services/ai/agent/*）本就完整实现。

## 二、专家团队并行审计结论

四路专家（Bots / Chief / 群聊+任务 / 认证集成）逐文件只读审计，均运行 `tsc --noEmit`（exit 0）+ 三语 i18n 键比对（无缺失）。**未发现 P0/P1 级「整体不可用」缺陷**——前后端契约、路由装配、vite 代理、CSRF 放行、cookie 认证五大主干全部正确接线。以下为在「后端已启动」前提下仍存在的真实功能缺陷，已逐项修复。

## 三、已修复缺陷清单

### 前端（6 处）

| 严重度 | 文件 | 缺陷 | 修复 |
|---|---|---|---|
| **P1** | `AgentPage.tsx:286` | 渲染 `BotDetailDrawer` 只传 `onDeleted` 未传 `onUpdated`，编辑保存后 UI 仍显示旧名称/模型（用户表现为「保存无效」） | 接线 `onUpdated`，同步 `bots[]` 与 `selectedBot` |
| P2 | `BotDetailDrawer.tsx:164` | 删除 Bot 失败被静默吞掉（无 catch → unhandled rejection，与 BotList 不一致） | 补 catch + `window.alert`，复用 `botDeleteFailed` |
| P2 | `BotDetailDrawer.tsx:90` | 记忆列表加载失败被伪装成「暂无记忆」空态 | 加 `memoryLoadError` 状态 + 抽出可重试 `loadMemories` + 错误态渲染（含重试按钮） |
| P2 | `WorkflowNodeVisualizer.tsx:59` | 执行后节点标签回退英文枚举（`rag_retrieve` 等），与空闲态中文标签不一致 | `NODE_LABEL_KEYS` 补齐英文枚举→i18n key 映射（rag_retrieve/formula_design/compliance_check/report_generation/experiment_plan/final_answer） |
| P2 | `GroupChatView.tsx:450` | 归档群聊仍可点「成员」增删成员，绕过「归档只读」承诺 | `isArchived` 时禁用成员管理按钮 |
| **P1** | `api/agent.ts` | 非流式请求走裸 `fetch` 游离于全局 axios 拦截器外，丢失 401 自动刷新 + 403 统一处理，token 过期时 Chief tab 执行「静默失败」 | 非流式 `request()` 迁移到共享 `api` 实例（path 去重复 `/api/v1`）；SSE `executeStream` 保留 fetch（axios 不支持流式读取） |

### 后端（5 处，均为防御缺口，需重启生效）

| 严重度 | 文件 | 缺陷 | 修复 |
|---|---|---|---|
| P2 | `task_router.py:117` retry | 状态分支未穷举，completed/archived 任务会误触发重新派单 | 补 `elif status in ("completed","archived")` 拦截返回 |
| P2 | `task_router.py:159` restore | 无条件解除关联群聊归档，failed 任务恢复时与群聊实际状态脱节 | 仅当 `task.status=="archived"` 才 `set_group_archived(False)` |
| P2 | `group_router.py:139/157` | 归档群 `add_members`/`remove_member` 不校验 `archived_at`，可绕过只读 | 两端点加 `archived_at` 校验，归档群返回 400「群聊已归档（只读）」 |
| P2 | `workflow_engine.py:824` | 报告阶段辨证 LLM 未传 `user_id`，丢失用户维度个性化过滤 | 从 `context["user_id"]` 取值传入 `_build_response(user_id=...)` |
| **P1** | `task_team_service.py:308` recover_stale_tasks | 启动期对超时任务写 group_message，孤儿任务（群已删）触发 FK 违规使整个恢复循环崩溃，76 个卡死任务无法恢复 | 写消息前校验群存在性，孤儿任务跳过写消息仅标记失败；已实证恢复 76 个超时任务 |

## 四、验证

- `tsc --noEmit` → **EXIT=0**（全部前端改动无类型错误，含 agent.ts 迁移）
- `vitest run src/components/ai/bots` → **14/14 passed**（BotChatMessageList/bots/groups/task-center 四套件全绿，未破坏现有行为）
- 后端四文件 `py_compile` → **PY_SYNTAX_OK**；`BotGroupSession` 模型导入确认 OK
- 后端重启加载新代码后 `/health` → 200；代理链路 401 正常
- **启动期 FK 违规根治实证**：修复前日志报 `IntegrityError ... group_id=1302 不存在` 且恢复循环中断；修复后每个孤儿任务优雅降级为「跳过写消息仅标记失败」，最终 `已恢复 76 个超时任务（置为 failed）`，`Application startup complete` 干净收尾，无 FK 报错栈。

## 六、第 2 轮：专家团队并行开发剩余 5 项遗留（goal-0c73e1e0）

第 1 轮收尾后仍余 5 项遗留。本轮按**严格互不重叠的文件所有权**分 4 条并行专家流开发（第 3、5 项同属后端 DB/配置域，合并给一位专家避免迁移链冲突），lead 统一集成验证。

### 分工与成果

| 项 | 专家 | 文件所有权 | 成果 | 验证 |
|---|---|---|---|---|
| ① token 恒 0 | expert-usage-token | workflow_engine.py | `_merge_token_usage` 下沉采集 + 诚实 docstring；lead 补模板级口径注释 | py_compile PASS |
| ② stale closure | expert-agent-hook | useUnifiedAgent.ts | 镜像 ref `currentTurnRef` + 统一入口 `applyTurn`，latency/快照读最新值，API 不变 | tsc EXIT=0 + 16/16 测试 |
| ③ dev 账号 | expert-backend-ops | config.py + init_db.py | `DEV_TEST_PASSWORD` 环境变量 + 非生产 upsert admin 密码；PRODUCTION 硬禁止启动 | py_compile PASS + 生产 guard 实测触发 |
| ④ MCP 非admin空白 | expert-mcp-ux | McpServersPanel.tsx + 三语 settings.ts | 403 专属「需要管理员权限」空态（盾牌图标）+ 整个 mcpPanel i18n 化（61 键×3 语） | tsc EXIT=0 + 三语键完全一致 |
| ⑤ FK CASCADE | expert-backend-ops | 新增 Alembic 迁移 | 幂等迁移 `20261124_000009`（反射真实约束名，已 CASCADE 则 no-op） | py_compile PASS + alembic 单头线性 |

### ① 项的重要澄清（诚实口径）
经 lead 逐一核查全部 6 个 stage 实现，确认 **`compliance_check` / `ingredient_lookup` / `experiment_plan` 三类工作流模板根本不含 LLM 阶段**（合规=规则引擎、实验/RAG/配方=工具、final_answer=安全检查，全确定性调用）。故其 token=0 **是诚实正确结果，非缺陷**——第 1 轮 chief 专家将此误判为 P2。expert-usage-token 的 `_merge_token_usage` 是正确无害的防御性基础设施（未来某 stage 接入 LLM 即自动生效），但对该症状无实际改变。真正处置=澄清口径（已落 docstring + 模板注释），**不为凑非零 token 而编造**。

### ④ 项的范围说明
expert-mcp-ux 查明 `/agent` 页本身无 MCP 标签（真面板在 settings 页 `McpServersPanel.tsx`，已由 `user?.role==='admin'` 门控），故将缺陷面收敛到面板自身对 403 的兜底。它顺带把整个 mcpPanel 做 i18n 化（约 465 行×3 语），**超出原定范围但代码正确、tsc 全绿、三语键齐整（各 61 键无差异）、未破坏既有 i18n**，属有价值的额外改进。

### 第 2 轮集成验证
- 后端 7 文件 `py_compile` → **全 OK**
- Alembic → **单头线性** `20261124_000009`（`000008 -> 000009`）
- 整仓前端 `tsc --noEmit` → **EXIT=0**
- 前端 bots 测试 → **14/14 passed**
- 三语 mcpPanel → **各 61 键完全一致**（无裸键）
- 后端重启 → **health 200**，启动日志**无 FK 报错**，代理链路 401（未登录正常）

### 第 2 轮遗留决策点（交用户/运维）
1. **⑤ 迁移是否执行**：dev 库 `ai_bot_group_messages_group_id_fkey` **已是 CASCADE**（孤儿行=0），执行 `alembic upgrade head` 为幂等 no-op；其它/生产库执行前先跑只读孤儿检查（见迁移 docstring，>0 需先清理）。
2. **③ 用法**：dev 启动前设 `DEV_TEST_PASSWORD=<固定密码>`，重启后端触发 init_db upsert，之后用 `admin / <固定密码>` 登录冒烟。**生产编排务必不含该变量**（有启动 guard 兜底）。
3. 若需独立 `e2e_test` 账号（不污染 admin 密码），可改为 seed 专用账号。

### 第 3 轮：决策执行（已落地，2026-11-24）

用户指示"开始执行"，lead 亲自执行 ⑤③ 两项决策点并做登录态端到端冒烟：

**⑤ Alembic 迁移执行（已落地）**
- 只读预检：孤儿消息行=**0**、当前 FK **已为 `ON DELETE CASCADE`**、alembic_version=`20261124_000008`
- 执行 `alembic upgrade head` → EXIT=0，`20261124_000008 -> 20261124_000009`
- 迁移后验证：alembic_version=**`20261124_000009`**、FK 仍 `ON DELETE CASCADE`（幂等 no-op 符合预期）、孤儿行仍=0
- 临时检查脚本已清理

**③ 固定 dev 冒烟账号（已落地并验证）**
- 以 `DEV_TEST_PASSWORD=smoke_test_2026` 重启后端 → init_db upsert admin 密码
- 验证 `POST /api/v1/auth/login {admin / smoke_test_2026}` → **HTTP 200，access_token=True，plan=pro**
- 解锁登录态端到端冒烟

**登录态端到端冒烟（核心闭环）**
- 直连后端 8000：Bots列表(5)/可用模型(1)/群聊列表(5)/任务列表(11)/用量统计 → **全部 HTTP 200 + 真实数据**
- 经前端 3000 代理 + cookie 会话：login 200 → bots/tasks/usage/stats → **全部 HTTP 200**
- **从最初"全部 401 不可用"到如今"登录态全链路 200 可用"，/agent 功能可用性闭环完成**

## 七、运行环境备忘

- 后端：`cd backend && venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000`（冷启动约 170s，非 --reload，改代码需重启）
- 前端：`cd frontend && npx vite --port 3000 --mode development`
- 健康检查：`http://localhost:8000/health`
- 未登录访问 `/api/v1/*` 返回 401 属正常，不代表服务不可用。
