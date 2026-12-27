/**
 * ChatStateProvider - AI 对话状态容器 (ADR-029 P1-1)
 *
 * 所有业务逻辑在此初始化，通过 Context 提供给子组件。
 * ChatTab 组件只负责渲染布局，不包含任何状态逻辑。
 *
 * @version 1.0.0
 * @created 2026-09-21
 */

import React, { useState, useEffect, useRef, useMemo, ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ModelClient } from '@/api/modelClient'
import { logger } from '@/utils/safeLogger'
import { useScenarioStore } from '@/stores/scenarioStore'
import { useModelStore } from '@/stores/modelStore'

// ===== Hooks =====
import { useChatTabOrchestrator } from './hooks/useChatTabOrchestrator'
import { useChatSendMessage } from './hooks/useChatSendMessage'
import { useChatCallbacks } from './hooks/useChatCallbacks'
import { useRAGContext } from '@/hooks/useRAGContext'
import { useFormulaActions } from './hooks/useFormulaActions'
import { useMessageEditing } from './hooks/useMessageEditing'
import { useChatHandlers } from './hooks/useChatHandlers'
import { useChatMessages } from './hooks/useChatMessages'
import { useFormulaManager } from './hooks/useFormulaManager'
import { useReportGenerator } from './hooks/useReportGenerator'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'
import { useForkMessage } from './hooks/useForkMessage'

// ===== Services =====
import { sessionCapability } from './capabilities/session/SessionCapability'
import { chatStorageService } from './capabilities/storage/ChatStorageService'
import type { SyncNotice } from './capabilities/storage/ChatStorageService'
import type { HistorySession } from './components/pro'
import type { BackendThinkingStep } from './hooks/useThinkingProcessV3'
import type { ThinkingStepExport } from './ChatStateContext'
import { useToastStore } from '@/stores/toastStore'
import i18n from '@/i18n'

// ===== Context =====
import { ChatStateContext } from './ChatStateContext'

interface ChatStateProviderProps {
  children: ReactNode
}

export function ChatStateProvider({ children }: ChatStateProviderProps) {
  // ===== 2. 核心消息状态 =====
  const chatMessages = useChatMessages()
  const {
    messages, input, setInput, isStreaming, setIsStreaming,
    chatError, setChatError, clearMessages, addMessage, updateMessage,
    retryLastMessage, clearError, isPaused, pauseStreaming,
    setActiveSessionId, checkCompaction,
    streamProgress, streamStageKey, streamChars, streamStatus, streamSteps,
  } = chatMessages

  // ===== 3. 引擎编排 =====
  const orchestrator = useChatTabOrchestrator()
  orchestrator.scenarioSwitcher.setAutoSwitch(false)

  // 将 thinkingProcessV3.state.steps 转为简化格式，供 ChatMessages 消费
  // 使用 useMemo 派生，避免 useEffect+setState 带来的重渲染闪烁
  const thinkingSteps = useMemo<ThinkingStepExport[]>(() => {
    const steps = orchestrator.thinkingProcessV3.state.steps
    if (steps.length > 0) {
      return steps.map(s => ({
        step: s.title,
        content: s.description,
        status: s.status === 'completed' ? 'complete' : s.status === 'processing' ? 'thinking' : 'pending',
        detail: s.details,
      }))
    }
    return []
  }, [orchestrator.thinkingProcessV3.state.steps])

  // 后端 thinking_steps → 前端思维可视化同步
  const lastProcessedMsgCountRef = useRef(0)
  useEffect(() => {
    const currentCount = messages.length
    if (currentCount <= lastProcessedMsgCountRef.current) return
    lastProcessedMsgCountRef.current = currentCount
    const recentMsgs = messages.slice(-10)
    const lastAssistant = [...recentMsgs].reverse().find((m) => m.role === 'assistant' && !m.isLoading)
    if (lastAssistant) {
      const msg = lastAssistant as { role: string; content: string; isLoading?: boolean; thinking_steps?: BackendThinkingStep[] }
      if (msg.thinking_steps && Array.isArray(msg.thinking_steps) && msg.thinking_steps.length > 0) {
        orchestrator.thinkingProcessV3.loadExternalSteps(msg.thinking_steps, msg.content)
      }
    }
  }, [messages, orchestrator.thinkingProcessV3])

  // ===== 4. 模型状态 =====
  // 与 AIAssistantPage 的 ['ai-model-status'] 查询共享缓存：不再 refetchOnMount /
  // staleTime: 0 强制重发，避免同页出现 3~4 个并发 /ai/models/status。
  const { data: modelStatus } = useQuery({
    queryKey: ['ai-model-status'],
    queryFn: ModelClient.getModelStatus,
    staleTime: 60_000, retry: 1,
  })
  const llmAvailable = modelStatus?.llm?.status === 'active'
  // 模型选择：优先使用 store 中用户选择的模型，回退到后端默认模型
  const { selectedModel, fetchModels } = useModelStore()
  const llmModel = selectedModel || (modelStatus?.llm?.model ?? '')

  // 首次加载时拉取可用模型列表（带上已查到的模型状态，避免 store 再打一次 status）
  useEffect(() => {
    // 等待 ai-model-status 到达后再拉取：否则 fromStatus 为空时 store 会自己再打一次
    // /ai/models/status，与页面查询重复。status 失败时模型选择器仍有本地降级清单。
    if (!modelStatus) return
    void fetchModels({ provider: modelStatus?.llm?.provider, model: modelStatus?.llm?.model })
  }, [fetchModels, modelStatus])

  // ===== 5. 会话统计 =====
  const assistantCount = messages.filter(m => m.role === 'assistant').length

  // ===== 6. RAG 上下文 =====
  const rag = useRAGContext()

  // ===== 7. 场景模式 =====
  const scenarioMode = useScenarioStore(s => s.mode)

  // ===== 8. 消息发送 =====
  const chatHook = useChatSendMessage(chatMessages, {
    orchestrator, ragAugment: rag.augment, llmAvailable, scenarioMode,
  })

  // ===== 9. 导出管理 =====

  // ===== 10. 配方管理 =====
  const {
    formulas, formulaIndex, formulaCount, expandedIds, selectedIds,
    selectedForDetail, isDetailModalOpen, toggleExpand, selectFormula,
    selectAll, showDetailTable,
    closeDetailTable, importFormulas, exportFormulas: handleExportFormulas,
    clearAllFormulas,
    // v8.1 接线：面板缺失能力（重命名/删除/收藏/取消选择/批量删除/标签/评分）
    renameFormula, removeFormula, toggleFavorite, clearSelection,
    batchDelete, batchTag, getFormulaScore,
    // v9.0 接线：单卡标签管理（addTag/removeTag 后端已记版本快照，此前无 UI 入口）
    addTag, removeTag,
    // v8.2 接线：批量收藏 / 配方对比
    batchFavorite, compareFormulas,
    // v8.2 接线：优先级 / 版本历史
    setPriority, getVersionHistory, rollbackToVersion,
    // v8.3 接线：批量导出（此前未接线）
    batchExport,
    // v8.3 接线：仅清空内存缓存
    clearMemoryCache,
    // v8.5 接线：持久化失败提示
    storageError,
    clearStorageError,
    // v8.5 接线：批量删除撤销
    undoBatchDelete,
    canUndoBatchDelete,
    batchLimitExceeded,
    clearBatchLimitExceeded,
  } = useFormulaManager()

  // ===== 11. 报告生成 =====
  const {
    handleGenerateReport, reportData, isGeneratingReport,
    showReportModal, setShowModal: setShowReportModal,
    versions: reportVersions, currentVersion: currentReportVersion, compareVersions: compareReportVersions,
    exportToPDF, exportToWord,
  } = useReportGenerator(formulaIndex)

  // ===== 12. 会话管理 =====
  const [historySessions, setHistorySessions] = useState<HistorySession[]>([])
  const [activeSessionId, setActiveSessionIdState] = useState<string | null>(null)
  const [historyVisible, setHistoryVisible] = useState(false)
  const initializedRef = useRef(false)

  // ── 对话时长（状态条 Clock）──
  // 根因（2026-12-25）：旧实现用 messages[0].timestamp 为基准，持久化会话首条消息可能来自数天前
  // （实测活动会话首条为 4 天前），于是 elapsed 恒等于「会话年龄」（348,962s → 显示 5816m2s），
  // 且空置也持续增长。改为以「当前会话被激活的时刻」为基准：切换/新建会话即重置，
  // 仅在有消息时计时；配合 ComposerStatusBar 的 d/h/m/s 格式化显示「本次对话时长」。
  const [sessionActivatedAt, setSessionActivatedAt] = useState(() => Date.now())
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  useEffect(() => {
    setSessionActivatedAt(Date.now())
    setElapsedSeconds(0)
  }, [activeSessionId])
  useEffect(() => {
    if (messages.length === 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setElapsedSeconds(0); return
    }
    const tick = () => setElapsedSeconds(Math.floor((Date.now() - sessionActivatedAt) / 1000))
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [sessionActivatedAt, messages.length])

  useEffect(() => {
    if (initializedRef.current) return
    initializedRef.current = true
    sessionCapability.listSessions()
      .then(async sessions => {
        const mapped: HistorySession[] = sessions.map(s => ({
          id: s.id, title: s.title, messageCount: s.messageCount, lastMessage: '', timestamp: s.updatedAt,
          tags: [], pinned: false,
        }))
        setHistorySessions(mapped)
        if (mapped.length > 0) {
          setActiveSessionIdState(mapped[0].id)
          // R5：本地已有会话时后台分批备份到云端（增量水位，失败静默；不阻塞首屏）。
          // 旧实现只在产生新消息/改名时逐条 sync，存量会话换设备后永远上不了云。
          // 用 typeof 守卫兼容测试里只 mock 部分方法的 chatStorageService。
          try {
            const syncAll = (chatStorageService as {
              syncAllToServer?: (options?: { force?: boolean }) => Promise<unknown>
            }).syncAllToServer
            if (typeof syncAll === 'function') {
              void syncAll.call(chatStorageService).catch((syncErr: unknown) => {
                logger.warn('[ChatStateProvider] 后台批量同步失败（不影响本地会话）:', syncErr)
              })
            }
          } catch (syncErr) {
            logger.warn('[ChatStateProvider] 后台批量同步不可用:', syncErr)
          }
          return
        }
        // 无历史会话：先尝试从服务器云端恢复（治本：即使本地 IndexedDB 被清/缓存失效，登录后仍可恢复）
        try {
          const restored = await chatStorageService.restoreFromServer()
          if (restored > 0) {
            const refreshed = await sessionCapability.listSessions()
            const remapped: HistorySession[] = refreshed.map(s => ({
              id: s.id, title: s.title, messageCount: s.messageCount, lastMessage: '', timestamp: s.updatedAt,
              tags: [], pinned: false,
            }))
            setHistorySessions(remapped)
            if (remapped.length > 0) {
              setActiveSessionIdState(remapped[0].id)
              logger.info(`[ChatStateProvider] 已从云端恢复 ${restored} 个会话`)
              return
            }
          }
        } catch (restoreErr) {
          logger.warn('[ChatStateProvider] 云端恢复失败（不影响本地会话）:', restoreErr)
        }
        // 云端也无会话：自动创建一个新会话，确保首次对话也能持久化恢复（修复「刷新后历史消失」）
        try {
          const newId = await sessionCapability.createSession('新对话')
          setActiveSessionIdState(newId)
          setHistorySessions(prev => [{
            id: newId, title: '新对话', messageCount: 0, lastMessage: '', timestamp: Date.now(),
            tags: [], pinned: false,
          }, ...prev])
          logger.info('[ChatStateProvider] 无历史会话，已自动创建新会话:', newId)
        } catch (createErr) {
          logger.warn('[ChatStateProvider] 自动创建会话失败（对话将仅在内存中）:', createErr)
        }
      })
      .catch(err => logger.warn('[ChatStateProvider] 加载会话列表失败:', err))
  }, [])

  // ===== R5：同步完整性事件 → toast =====
  // 服务层不直接 import UI/toast（保持分层），这里订阅 chatStorageService 的轻量事件，
  // 用仓库现有 useToastStore 告知「云端有 N 个会话未能恢复」，不再只写 logger.warn。
  useEffect(() => {
    const subscribe = (chatStorageService as {
      onSyncNotice?: (listener: (notice: SyncNotice) => void) => () => void
    }).onSyncNotice
    if (typeof subscribe !== 'function') return () => {}
    const unsubscribe = subscribe.call(chatStorageService, (notice: SyncNotice) => {
      if (notice.type !== 'restore_incomplete') return
      if (notice.dropped > 0) {
        useToastStore.getState().addToast({
          type: 'warning',
          title: i18n.t('ai.chat.sync.restoreIncompleteTitle'),
          message: i18n.t('ai.chat.sync.restoreIncompleteMessage', {
            count: notice.dropped,
            restored: notice.restored,
          }),
          duration: 8000,
        })
      }
      if (notice.truncated > 0) {
        useToastStore.getState().addToast({
          type: 'warning',
          title: i18n.t('ai.chat.sync.restoreTruncatedTitle'),
          message: i18n.t('ai.chat.sync.restoreTruncatedMessage', { count: notice.truncated }),
          duration: 8000,
        })
      }
    })
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe()
    }
  }, [])

  // 同步会话 ID 到持久化层
  useEffect(() => {
    setActiveSessionId(activeSessionId)
  }, [activeSessionId, setActiveSessionId])

  // ── 专项：刷新后自动恢复最近会话内容 ──
  // activeSessionId 就绪且当前消息区为空时，从存储自动加载，无需用户手动点击历史入口。
  useEffect(() => {
    if (!activeSessionId) return
    if (messages.length > 0) return
    let cancelled = false
    chatStorageService.loadMessages(activeSessionId)
      .then(msgs => {
        if (cancelled || msgs.length === 0) return
        chatMessages.replaceMessages(msgs)
        logger.info(`[ChatStateProvider] 已自动恢复最近会话 ${activeSessionId}（${msgs.length} 条消息）`)
      })
      .catch(err => logger.warn('[ChatStateProvider] 自动恢复会话消息失败（不影响后续对话）:', err))
    return () => { cancelled = true }
  }, [activeSessionId, messages.length, chatMessages])

  // ===== R6：消息级「从此处分支」反馈 =====
  // 旧实现 fork 成功后静默切换会话、失败只写 logger.error、activeSessionId 为空直接 return，
  // 用户看到的是「点了没反应」。现由 useForkMessage 统一给出成功/失败/未保存三种 toast 反馈。
  const handleForkMessage = useForkMessage({
    activeSessionId,
    setActiveSessionId: setActiveSessionIdState,
    setHistorySessions,
  })

  // ===== 16. Details 面板 =====
  const [detailsCall, setDetailsCall] = useState<{ id: string; name: string; args: Record<string, unknown>; result?: string; status: string; durationMs?: number } | null>(null)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [showKBPanel, setShowKBPanel] = useState(false)

  // ===== 17. 回调管理 =====
  const callbacks = useChatCallbacks({
    historySessions, setHistorySessions, setActiveSessionId: setActiveSessionIdState,
    historyVisible, setHistoryVisible, clearMessages, clearAllFormulas,
    // 工作记忆/短期记忆已按 v12 决策从主聊天链路移除（无持久化/无反馈闭环），不再传入空实现。
    // 如需恢复用户级三级记忆，需产品决策后重新设计（含后端持久化）。
    clearMultiTurnDialogue: orchestrator.multiTurnDialogue.clearDialogue,
    messages, setMessages: chatMessages.replaceMessages, activeSessionId,
  })

  // ===== 18. 键盘快捷键 =====
  useKeyboardShortcuts({ disabled: isStreaming })

  // ===== 19. 消息编辑 =====
  const messageEditing = useMessageEditing({
    messages, editMessage: chatMessages.editMessage,
    removeMessage: chatMessages.removeMessage,
    retractMessage: chatMessages.retractMessage,
    // 流式并发守卫：旧实现未传 isStreaming → useMessageEditing 永远认为未在流式，
    // 编辑/删除/重新生成在 SSE 期间可并发触发第二路流（双回复/抢占位）。
    isStreaming,
    sendMessage: async (content: string) => {
      await chatHook.handleSendMessage(content)
      if (activeSessionId) {
        // 读取最新消息（闭包里的 messages 是发起前的旧快照，会把新回复覆盖掉）
        callbacks.updateSessionMetadata(activeSessionId, chatMessages.getMessages())
      }
    },
  })

  // ===== 20. UI 状态 =====
  const [showFormulaList, setShowFormulaList] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null)

  // ===== 21. 聊天处理器 =====
  const chatHandlers = useChatHandlers({
    input, isStreaming, activeSessionId, chatError, setChatError, clearError,
    retryLastMessage, handleSendMessage: chatHook.handleSendMessage,
    updateSessionMetadata: callbacks.updateSessionMetadata, messages,
    showReportModal, setShowReportModal,
    isDetailModalOpen, closeDetailTable,
    showFormulaList, setShowFormulaList,
    checkCompaction,
  })

  // ===== 22. 配方操作 =====
  const formulaActions = useFormulaActions({
    formulas, selectedIds, selectedForDetail, expandedIds, formulaCount,
    isDetailModalOpen,
    onToggleExpand: toggleExpand, onShowDetail: showDetailTable, onCloseDetail: closeDetailTable,
    onGenerateReport: handleGenerateReport, onExport: handleExportFormulas,
    onClearStorage: clearAllFormulas,
    // v8.3 修复：批量导出此前是空函数默认值（「导出选中」点了没反应）
    onBatchExport: (ids, format) => { void batchExport(ids, format) },
    onBatchDelete: (ids) => batchDelete(ids),
    onBatchTag: (ids, tags) => batchTag(ids, tags),
    onSelectAll: selectAll,
    onToggleSelect: (id, sel) => selectFormula(id, sel ?? false),
    onImport: importFormulas,
    // v8.1 接线：把 useFormulaManager 的真实能力接到面板
    onRenameFormula: (id, newName) => renameFormula(id, newName),
    onRemoveFormula: (id) => removeFormula(id),
    onToggleFavorite: (id) => toggleFavorite(id),
    onClearSelection: () => clearSelection(),
    getFormulaScore,
    // v8.2：批量收藏 / 配方对比（对比返回结果供面板展示）
    onBatchFavorite: (ids, favorite) => batchFavorite(ids, favorite),
    onCompare: (id1, id2) => compareFormulas(id1, id2),
    // v8.2：优先级 / 版本历史
    onSetPriority: (id, priority) => setPriority(id, priority),
    onGetVersions: (id) => getVersionHistory(id),
    onRollbackVersion: (id, version) => rollbackToVersion(id, version),
    // v8.3：仅清空内存缓存（不清本地存储）
    onClearMemoryCache: () => clearMemoryCache(),
    // v9.0：单卡标签管理（此前只有批量标签，单卡无法增删标签）
    onAddTag: (id, tag) => addTag(id, tag),
    onRemoveTag: (id, tag) => removeTag(id, tag),
  })

  // ===== 23. 构建 Context Value =====
  const contextValue = useMemo<Parameters<typeof ChatStateContext.Provider>[0]['value']>(() => ({
    // 消息
    messages, input, setInput, isStreaming, setIsStreaming,
    chatError, setChatError, clearMessages, addMessage, updateMessage,
    retryLastMessage, clearError, isPaused, pauseStreaming,
    editMessage: messageEditing.handleEditMessage,
    retractMessage: messageEditing.handleRetractMessage,
    regenerateMessage: (messageId: string) => { void messageEditing.handleRegenerateMessage(messageId) },
    setActiveSessionId, checkCompaction,

    // 实时进度条
    streamProgress, streamStageKey, streamChars, streamStatus, streamSteps,

    // 会话
    historySessions, setHistorySessions,
    activeSessionId, setActiveSessionIdCtx: setActiveSessionIdState,
    historyVisible, setHistoryVisible,

    // UI
    isDetailModalOpen, selectedForDetail,
    showFormulaList, setShowFormulaList, searchQuery, setSearchQuery, highlightedMessageId, setHighlightedMessageId,
    detailsCall, setDetailsCall, detailsOpen, setDetailsOpen, showKBPanel, setShowKBPanel,

    // 引擎
    llmAvailable, llmModel, scenarioMode,
    assistantCount, elapsedSeconds,

    // RAG
    ragEnabled: rag.isEnabled,
    ragIsSeeded: rag.isSeeded,
    ragIsSeeding: rag.isSeeding,
    onToggleRAG: rag.toggleRAG,
    onTriggerSeed: rag.triggerSeed,
    ragChunks: rag.chunks,
    ragLastSources: rag.lastSources,
    ragHasActiveChunks: rag.hasActiveChunks,
    ragLastQuerySuccess: rag.lastQuerySuccess,
    ragClearChunks: rag.clearChunks,

    // 配方
    formulaCount, expandedIds, selectedIds, formulas,
    formulaActions, onClearStorage: clearAllFormulas,
    // v8.5：本地持久化失败提示
    formulaStorageError: storageError,
    clearFormulaStorageError: clearStorageError,
    // v8.5：批量删除撤销
    undoBatchDelete,
    canUndoBatchDelete,
    batchLimitExceeded,
    clearBatchLimitExceeded,

    // 报告
    showReportModal, setShowReportModal, reportData, isGeneratingReport,
    reportVersions, currentReportVersion, compareReportVersions,
    // 报告导出（PDF/Word 走后端端点，供弹窗 onExport 注入）
    exportToPDF, exportToWord,

    // 方法
    handleSendMessage: chatHook.handleSendMessage,
    handleNewSession: callbacks.handleNewSession,
    handleSelectSession: callbacks.handleSelectSession,
    handleDeleteSession: callbacks.handleDeleteSession,
    handleRenameSession: callbacks.handleRenameSession,
    handleClearChat: callbacks.handleClearChat,
    handleRetry: chatHandlers.handleRetry,
    handleSend: chatHandlers.handleSend,
    handleForkMessage,
    // 第四轮修复：会话级分支复用 useChatCallbacks 里「fork 后 listSessions 刷新侧栏」的实现，
    // 取代 ChatTab 内联的那份（内联版不刷新列表 → 新分支在侧栏看不到）。
    handleForkSession: callbacks.handleForkSession,
    toggleHistory: callbacks.toggleHistory,
    syncSessionsFromServer: callbacks.syncSessionsFromServer,
    handleGenerateReport,

    // 思考过程
    thinkingSteps,
  }), [
    messages, input, isStreaming, chatError, assistantCount, elapsedSeconds,
    streamProgress, streamStageKey, streamChars, streamStatus, streamSteps,
    historySessions, activeSessionId, historyVisible,
    llmAvailable, llmModel, scenarioMode, rag,
    formulaCount, expandedIds, selectedIds, formulas, formulaActions, clearAllFormulas,
    showReportModal, setShowReportModal, reportData, isGeneratingReport,
    reportVersions, currentReportVersion, compareReportVersions,
    handleGenerateReport,
    exportToPDF, exportToWord,
    showFormulaList, setShowFormulaList, searchQuery, setSearchQuery, highlightedMessageId, setHighlightedMessageId,
    detailsCall, setDetailsCall, detailsOpen, setDetailsOpen, showKBPanel, setShowKBPanel, isDetailModalOpen, selectedForDetail,
    chatHook, callbacks, chatHandlers, messageEditing, formulaActions,
    handleForkMessage,
    orchestrator.thinkingProcessV3.state.steps,
  ])

  return (
    <ChatStateContext.Provider value={contextValue}>
      {children}
    </ChatStateContext.Provider>
  )
}

export default ChatStateProvider
