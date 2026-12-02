# ADR-040: 前后端会话 ID 空间统一（client_session_id）

## 状态

✅ 已接受 (2026-10-31)

## 上下文

RMFOOD 智能对话模块的会话历史存在架构级不一致：

1. **ID 空间不互通**：前端本地会话 ID 为字符串（`session-<ts>-<rand>`）；后端 `/chat/sessions` 使用 int 自增主键。
2. **服务器端会话被合并**：`_persist_chat_record` 对无 `bot_id` 的对话总是合并到用户最新一个活跃 `ChatSession`，导致多个本地会话在服务器端混成一个长对话。
3. **同步体验割裂**：`syncSessionsFromServer` 手动合并后端 int 会话到本地列表，点开后消息是合并的，用户无法区分不同本地会话。

## 决策

采用**方案 A（最小侵入、向后兼容）**：让后端按前端会话标识区分会话。

### 核心决策

1. **后端 `ChatSession` 新增 `client_session_id` 字段**（`String(128)`、可空、带索引），`to_dict()` 返回该字段。
2. **持久化按前端标识定位会话**：`_persist_chat_record` 在请求携带 `client_session_id` 时，按 `(user_id, client_session_id[, bot_id])` 查找/创建会话；不携带时维持旧行为（合并到最新活跃会话）。
3. **查询兼容字符串**：`GET /chat/sessions/{id}` 路径参数由 int 扩展为兼容字符串——纯数字按主键 id，非数字按 `client_session_id` 匹配，使前端 `fetchFromServer` 无需改 URL 即可按本地 id 直查。
4. **前端透传**：`/chat` 与 `/chat/stream` 请求体新增 `client_session_id`，前端在发送、非流式降级、重试时透传当前 `activeSessionId`。
5. **同步对齐**：`syncSessionsFromServer` 按 `client_session_id` 对齐本地会话——命中已有本地会话则复用本地 id 仅刷新元数据；未命中则以 `client_session_id` 作为本地 id 加入列表。

## 影响与注意

- **旧数据不迁移**：历史后端会话（无 `client_session_id`）仍按旧行为合并；首次携带新字段发消息会新建独立后端会话。短期方案可接受。
- **离线队列重放**：`offlineManager` 重放离线消息时 payload 未存 session id，仍落入最新活跃会话；如需彻底解决，后续在离线队列 payload 中增加 sessionId。
- **唯一性**：`client_session_id` 仅加索引未加唯一约束；极端并发下同一 `client_session_id` 可能建出重复会话，单用户顺序对话场景可忽略；如需更强保证可后续加唯一索引（需考虑多 `bot_id` 场景）。
- **内部 LLM 调用**（workflowEngine / llmCompaction / SubagentDelegation）不传 `client_session_id`，保持旧行为，不受影响。
- **迁移**：需执行 Alembic 迁移 `20261030_000000_add_chat_client_session_id`（或等价 SQL：`ALTER TABLE chat_sessions ADD COLUMN client_session_id VARCHAR(128) NULL; CREATE INDEX ix_chat_sessions_client_session_id ON chat_sessions (client_session_id);`）。

## 涉及文件

- 后端：`app/models/chat.py`、`app/api/ai_modules/chat.py`、`app/api/chat.py`、`alembic/versions/20261030_000000_add_chat_client_session_id.py`（+ 等价 SQL）
- 前端：`api/chat.ts`、`components/ai/features/services/chatService.ts`、`hooks/useChatMessages.ts`、`hooks/useChatCallbacks.ts`、`capabilities/storage/ChatStorageService.ts`

## 验证

- 后端 `python -m py_compile`：通过
- 前端 `npx tsc --noEmit`：0 错误
- 运行时确认（需迁移后）：不同本地会话对应不同后端会话（不再合并成长对话）