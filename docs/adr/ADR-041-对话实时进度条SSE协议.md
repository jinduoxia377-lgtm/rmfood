# ADR-041: 对话实时进度条 — 真实事件驱动的 SSE 协议

## 状态

✅ 已接受 (2026-10-31)

## 上下文

智能对话流式输出期间，用户无法感知处理进度（等待 LLM 首包/辨证/生成时可能长达数十秒）。需要一种**真实、非骨架**的进度反馈，而不是固定假进度条。

约束：
- 对话采用 SSE 流式（已有 meta/dialectics/step/content/ping/error/done 事件）。
- WebSocket 方案不可行（access token 在 HttpOnly Cookie，JS 无法拼接 WS URL）。
- 必须保持前后端契约兼容（旧前端/旧后端可降级）。

## 决策

采用**混合方案**：前端驱动确定性阶段（请求准备、RAG 检索），后端通过 SSE `progress` 事件补充真实生成阶段。

### SSE progress 事件协议

事件格式（沿用 `_format_sse_event("progress", data)`）：

```json
{
  "stage": "preparing" | "rag_retrieving" | "dialectics" | "llm_start"
         | "generating" | "safety_check" | "finalizing" | "done",
  "percent": 0 | 5 | 15 | 30 | 45 | 60 | 85 | 90 | 100,
  "chars": 1234
}
```

- `percent` 是阶段区间入口锚点；前端 `Math.max` 合并，**只进不退**。
- `chars` 仅 `generating` 阶段携带（累计已生成字符数，每累计 200 字符更新一次进度）。
- 后端在真实节点发送：辨证完成 30 → 首包到达 60 → 安全校验 85 → 收尾 90 → 完成 100。
- 规则引擎降级路径同样发送 progress（preparing→rag_retrieving→llm_start→done），保证进度条文案一致。

### 前端行为

- 新增 `ChatProgressBar` 组件（输入框上方）：2px 渐变进度线 + 阶段文字（三语 i18n）+ 已生成字数 + 步骤指示器（检索/辨证/生成/校验）。
- 状态：`streamProgress` / `streamStageKey` / `streamChars` / `streamStatus` / `streamSteps`（Context 注入）。
- 本地兜底定时器：后端不发 progress 时按时间平滑推进（0→5→15→45→60→85→90），与后端事件 max 合并。
- 非流式降级显示不确定动画（indeterminate）；失败变红（error）。

## 影响与注意

- 新增 `progress` 事件对旧前端无害（未知事件降级为空 content chunk）；旧后端无 progress 时前端有本地兜底。
- 事件协议常量已同步到 `sse_events.py` 的 `SSEEventType`。
- 测试：`test_chat_stream_protocol.py` 断言事件序列含 meta/progress/[DONE]。

## 涉及文件

- 后端：`app/api/ai_modules/chat.py`、`app/services/ai/sse_events.py`
- 前端：`ChatProgressBar.tsx`、`chatService.ts`、`useChatMessages.ts`、`useChatSendMessage.ts`、`ChatStateContext/Provider`、`ChatTab.tsx`、三语 i18n

## 验证

- `tsc` 0 错误、`eslint` 0 error、`py_compile` 通过
- `pytest tests/unit/infrastructure/test_chat_stream_protocol.py`：6/6 通过