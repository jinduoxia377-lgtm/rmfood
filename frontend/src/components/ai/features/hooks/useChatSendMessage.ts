/**
 * useChatSendMessage - 消息发送处理 Hook (v12.0 精简版)
 *
 * 精简说明 (2026-06-26):
 * - 移除工作记忆写入（纯内存操作，无持久化）
 * - 移除短期记忆兴趣画像更新（纯副作用，无反馈闭环）
 * - 移除 buildEnhancedPrompt 中的系统元数据注入（[记忆摘要]、[意图分析] 等）
 *   → 这些是系统层面关注点，不应作为用户输入发送给 LLM
 * - 保留：多轮对话指代消解、RAG 增强、配方意图检测
 * - 场景 System Prompt 改由后端注入（role="system"），不再前端拼接
 *
 * @version 12.0.0
 * @lastUpdated 2026-06-26
 */

import { useCallback, useEffect, useRef } from 'react';
import { useChatMessages } from './useChatMessages';
import type { ChatTabOrchestratorReturn } from './useChatTabOrchestrator';
import { formulaIntelligenceService } from '../services/formulaIntelligenceService';
import { logger } from '@/utils/safeLogger';
import type { IntentDetectionResult } from '../services/hybridNLPEngineV2';
import { useModelStore } from '@/stores/modelStore';

/**
 * RAG 增强专属超时（毫秒）—— 与后端单次检索预算对齐。
 *
 * RAG 是「可选增强」，但本地 CPU 检索链路（fastembed 嵌入 + ChromaDB 向量检索 +
 * jieba/BM25 + RRF 融合）实测热延迟约 7-8.3s。原 8s 预算几乎无余量，2/3 的查询会超时，
 * 触发「RAG 增强不可用」降级横幅。现对齐后端单次预算 12s（rag.ts RAG_QUERY_TIMEOUT）：
 * - 热查询（约 7-8s）有充足余量，正常返回知识库参考；
 * - 后端 12s 仍失败时前端同步中止，对话照常继续，仅在助手回复上显示
 *   微妙的「RAG 增强不可用」提示（见 MessageBubble / metadata.ragDegraded）。
 *
 * 注意：此值必须 ≥ rag.ts 的 RAG_QUERY_TIMEOUT（12s），否则前端会先于后端单次尝试
 * 中止，导致 rag.ts 的 withRetry 重试逻辑成为永远不可达的死代码。
 */
const RAG_TIMEOUT = 12_000;

export interface MultiTurnProcessResult {
  resolvedInput: string;
  topicUpdate?: {
    type: 'switch' | 'return' | 'continue';
    topic?: { id: string; title: string };
  };
}

export interface UseChatSendMessageOptions {
  orchestrator: ChatTabOrchestratorReturn;
  /** RAG 增强回调；第二参为 AbortSignal（P1-11：8s 超时/卸载时中止底层检索） */
  ragAugment?: (question: string, signal?: AbortSignal) => Promise<{ question: string; rag_context: string[] | null }>;
  /** LLM 是否可用（用于降级路径优化：不可用时跳过无效预处理） */
  llmAvailable?: boolean;
  /** 当前场景模式，用于后端注入对应 system prompt */
  scenarioMode?: string;
}

export interface UseChatSendMessageReturn {
  handleSendMessage: (content: string) => Promise<void>;
  isSending: boolean;
}

export function useChatSendMessage(
  chatMessages: ReturnType<typeof useChatMessages>,
  options: UseChatSendMessageOptions,
): UseChatSendMessageReturn {
  const { orchestrator, ragAugment, llmAvailable = true, scenarioMode } = options;
  const { messages, sendMessage: chatServiceSendMessage, setInput, updateMessage, setStreamProgress, resetStreamProgress } = chatMessages;
  // 从 model store 获取当前选中的模型（非响应式，发送时读取最新值）
  const selectedModel = useModelStore.getState().selectedModel;
  const {
    nlpEngine,
    multiTurnDialogue,
    thinkingProcessV3,
  } = orchestrator;

  const isSendingRef = useRef(false);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  // P1-11: 持有当前 RAG 请求的 AbortController，Hook 卸载时中止，防止迟到结果写入状态
  const ragAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      ragAbortRef.current?.abort();
      ragAbortRef.current = null;
    };
  }, []);

  const handleSendMessage = useCallback(
    async (contentToSend: string) => {
      const trimmed = contentToSend.trim();
      if (!trimmed || isSendingRef.current) return;
      isSendingRef.current = true;

      // P0 修复：240s 兜底定时器 — 防止单次挂死锁死整个模块
      // 即使 finally 块永远执行不到，4 分钟后也会自动解锁
      const safetyTimerId = setTimeout(() => {
        if (isSendingRef.current) {
          logger.warn('[handleSendMessage] Safety timer: forced reset of isSendingRef after 240s');
          isSendingRef.current = false;
        }
      }, 240_000);

      const { startThinking: startThinkingV3, stopThinking: stopThinkingV3 } = thinkingProcessV3;
      startThinkingV3(trimmed);

      try {
        // ── P0 修复：乐观清空 — 在任何预处理之前立即清空，防止预处理挂起导致输入框保留 ──
        setInput('');
        // ── 实时进度：请求准备开始（点击发送立即可见进度条；本地阶段 0→5→10→20）──
        resetStreamProgress()
        setStreamProgress(5, 'preparing')

        // ── 降级路径优化：LLM 不可用时跳过所有无效预处理──
        // 原因：thinking_engine 是规则匹配，NLP/RAG/配方意图检测的输出对它无用，
        // 反而会污染 prompt（如注入 JSON 格式指令会让 thinking_engine 困惑）
        let finalContent = trimmed;
        let ragContext: string[] | undefined = undefined;
        // RAG 降级标记：RAG 增强超时/失败时置 true，用于在助手回复上显示
        // 微妙的「RAG 增强不可用」提示（不阻断对话流程）。
        let ragDegraded = false;

        if (llmAvailable) {
          // LLM 可用：执行完整预处理管线
          // ── P0 修复：预处理步骤加超时保护，防止 NLP/multi-turn/RAG 挂起 ──
          const PREPROCESS_TIMEOUT = 15_000;

          const withTimeout = <T>(promise: Promise<T>, ms: number, label: string): Promise<T> =>
            Promise.race([
              promise,
              new Promise<T>((_, reject) =>
                setTimeout(() => reject(new Error(`${label} timeout after ${ms}ms`)), ms)
              ),
            ]);

          // Step 1: NLP 意图识别（仅用于后续逻辑分支，不注入用户 Prompt）
          let intentResult: IntentDetectionResult | null = null;
          try {
            intentResult = await withTimeout(nlpEngine.detectIntent(trimmed, {
              context: messages.slice(-5).map((m) => m.content),
              history: messages.slice(-10).map((m) => `${m.role}: ${m.content.length > 200 ? m.content.slice(0, 200) + '…' : m.content}`),
            }), PREPROCESS_TIMEOUT, 'NLP');
          } catch (e) {
            logger.warn('[handleSendMessage] Intent detection failed:', e);
          }

          // Step 2: 多轮对话处理（指代消解 + 话题追踪）
          try {
            await withTimeout(multiTurnDialogue.processUserInput(
              trimmed,
              messages as Parameters<typeof multiTurnDialogue.processUserInput>[1],
              async (text: string) => {
                // 复用已计算的 intentResult，避免重复调用 NLP 引擎
                if (intentResult && text === trimmed) {
                  return { intent: intentResult.primaryIntent, confidence: intentResult.confidence };
                }
                const result = await nlpEngine.detectIntent(text);
                return { intent: result.primaryIntent, confidence: result.confidence };
              },
            ), PREPROCESS_TIMEOUT, 'multi-turn');
          } catch (e) {
            logger.warn('[handleSendMessage] Multi-turn processing failed:', e);
          }

          // Step 3: RAG 知识库增强（可选）
          // 使用专属 RAG_TIMEOUT（8s）而非通用 PREPROCESS_TIMEOUT（15s）：
          // RAG 是可选增强，失败必须更快（更快失败 = 更快降级），用户无需等待 15s。
          if (ragAugment) {
            // 实时进度：知识库检索中（前端本地驱动 10）
            setStreamProgress(10, 'rag_retrieving');
            // P1-11: 8s 超时竞态修复 —— 竞速结束（成功/超时）时 abort 底层 queryRAG，
            // 防止迟到的检索成功仍 setChunks 污染「知识库参考」横幅。
            const ragController = new AbortController();
            ragAbortRef.current = ragController;
            try {
              const { question: ragQuestion, rag_context: rc } = await withTimeout(
                ragAugment(trimmed, ragController.signal),
                RAG_TIMEOUT,
                'RAG',
              );
              if (rc && rc.length > 0) {
                // 使用原始问题（不含 augmented_prompt），rag_context 通过参数传递给后端
                finalContent = ragQuestion;
                ragContext = rc;
                logger.info('[handleSendMessage] RAG context will be injected as rag_context:', {
                  chunks: ragContext.length,
                });
              }
              // rc 为空（无相关知识）≠ 降级，不提示；仅超时/异常才视为不可用。
              ragDegraded = false;
            } catch (e) {
              ragDegraded = true;
              logger.warn('[handleSendMessage] RAG augmentation failed, degraded to plain question:', e);
            } finally {
              // 无论成功还是超时，都中止底层请求，防止迟到结果写入共享状态
              ragController.abort();
              if (ragAbortRef.current === ragController) ragAbortRef.current = null;
            }
            // 实时进度：检索阶段结束（无论成败），进入辨证/生成阶段（后端事件会锚定更高值）
            setStreamProgress(20, 'dialectics');
          }

          // Step 4: 配方意图检测 → 注入结构化输出指令
          const formulaIntent = formulaIntelligenceService.detectIntent(trimmed);
          // 只对【配方设计/优化/分析】类请求注入「专业配方设计卡」结构化输出指令；
          // 成分查询（ingredient_query）与普通问答（general_chat）不注入——
          // 避免普通问题被强制按配方报告格式输出（答非所问）。
          const isFormulaCardIntent =
            formulaIntent === 'formula_design' ||
            formulaIntent === 'formula_optimize' ||
            formulaIntent === 'formula_analyze';
          if (isFormulaCardIntent) {
            // 修复：移除超长 JSON 示例模板（后端 system prompt 已含完整专业配方设计卡协议与字段规范），
            // 仅保留一句简短指令，避免 question 超过后端 2000 字符上限导致 422。
            finalContent =
              finalContent +
              `
 
【结构化输出要求】
请以「专业配方设计卡」格式输出配方方案，使用 JSON 代码块包裹。JSON 之后只允许 1-2 句简短说明，禁止长篇 Markdown 报告。`;
          }
        }
        // llmAvailable=false: finalContent = trimmed（原始输入，不做任何污染）

        // Step 5: 发送消息（skipProgressReset=true：保留上方预处理阶段已推进的进度，
        // 避免流式开始瞬间把进度条打回 0%）
        await chatServiceSendMessage(finalContent, trimmed, scenarioMode, ragContext, selectedModel || undefined, true);

        // Step 5.5: RAG 降级用户反馈 —— 在助手回复上标记 metadata.ragDegraded，
        // MessageBubble 据此显示微妙的「RAG 增强不可用」提示（不阻断对话流程）。
        if (ragDegraded) {
          try {
            const assistantMsgs = messagesRef.current.filter((m) => m.role === 'assistant');
            const lastAssistant = assistantMsgs[assistantMsgs.length - 1];
            if (lastAssistant) {
              updateMessage(lastAssistant.id, {
                metadata: {
                  ...(lastAssistant.metadata ?? {}),
                  ragDegraded: true,
                },
              });
            }
          } catch (e) {
            logger.warn('[handleSendMessage] RAG degradation hint mark failed:', e);
          }
        }

        // Step 6: 同步更新多轮对话（不再用 setTimeout）
        try {
          const currentMessages = messagesRef.current;
          const latestMsgs = currentMessages.filter((m) => m.role === 'assistant');
          if (latestMsgs.length > 0) {
            const last = latestMsgs[latestMsgs.length - 1];
            multiTurnDialogue.addConversationTurn(
              { id: `mt-${Date.now()}`, role: 'user', content: trimmed, timestamp: Date.now() },
              { id: `mt-ai-${Date.now()}`, role: 'assistant', content: last.content, timestamp: Date.now() },
            );
          }
        } catch (e) {
          logger.warn('[handleSendMessage] Post-processing failed:', e);
        }
      } catch (error) {
        logger.error('[handleSendMessage] Send failed:', error);
        throw error;
      } finally {
        clearTimeout(safetyTimerId);
        stopThinkingV3();
        isSendingRef.current = false;
      }
    },
    [
      messages,
      chatServiceSendMessage,
      setInput,
      updateMessage,
      nlpEngine,
      multiTurnDialogue,
      thinkingProcessV3,
      ragAugment,
      llmAvailable,
      scenarioMode,
    ],
  );

  return {
    handleSendMessage,
    get isSending() {
      return isSendingRef.current;
    },
  };
}
