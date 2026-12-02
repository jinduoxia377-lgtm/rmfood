/**
 * useChatCallbacks - ChatTab 回调管理 Hook (v3.0)
 *
 * v3.0 更新 (2026-08-23):
 * ✅ 统一存储层：使用 ChatStorageService 替代散乱 localStorage
 * ✅ 后端回退：本地无数据时尝试从后端加载
 * ✅ 会话隔离：每个会话独立存储，切换安全
 *
 * v12 决策 (2026-06-26)：工作记忆 / 短期记忆已从主聊天链路移除（原为纯内存/无反馈闭环），
 * 对应回调一并删除。如需恢复用户级三级记忆，需产品决策后重新设计（含后端持久化）。
 *
 * @version 3.1.0
 */

import { useCallback, useRef } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import type { HistorySession } from '../components/pro'
import { logger } from '@/utils/safeLogger'
import type { ChatMessage } from '../types'
import { chatApi } from '@/api/chat'
import { chatStorageService } from '../capabilities/storage/ChatStorageService'
import { isDefaultSessionTitle, extractSessionTitleFromMessages } from '../capabilities/storage/ChatStorageService'
import { sessionCapability } from '../capabilities/session/SessionCapability'
import { chatService } from '../services/chatService'
import i18n from '@/i18n'
import { useToastStore } from '@/stores/toastStore'

export interface UseChatCallbacksOptions {
  historySessions: HistorySession[]
  setHistorySessions: Dispatch<SetStateAction<HistorySession[]>>
  setActiveSessionId: Dispatch<SetStateAction<string | null>>
  historyVisible: boolean
  setHistoryVisible: Dispatch<SetStateAction<boolean>>
  clearMessages: () => void
  clearAllFormulas: () => void
  clearMultiTurnDialogue: () => void
  /** 当前消息列表（用于会话切换时保存/恢复） */
  messages: ChatMessage[]
  /** 替换当前消息列表（用于从目标会话恢复） */
  setMessages: (messages: ChatMessage[]) => void
  /** 当前活跃会话ID */
  activeSessionId: string | null
}

export interface UseChatCallbacksReturn {
  handleClearChat: () => void
  handleNewSession: () => void
  handleSelectSession: (id: string) => void
  handleDeleteSession: (id: string) => void
  handleRenameSession: (id: string, title: string) => void
  handlePinSession: (id: string) => void
  handleSetTags: (id: string, tags: string[]) => Promise<void>
  handleExportSession: (id: string, format?: 'markdown' | 'json') => Promise<void>
  handleForkSession: (sessionId: string, title: string) => Promise<string>
  toggleHistory: () => void
  updateSessionMetadata: (sessionId: string, msgs: ChatMessage[]) => void
  syncSessionsFromServer: () => Promise<void>
}

export function useChatCallbacks(options: UseChatCallbacksOptions): UseChatCallbacksReturn {
  const {
    historySessions, setHistorySessions, setActiveSessionId,
    clearMessages, clearAllFormulas, clearMultiTurnDialogue,
    messages, setMessages, activeSessionId,
  } = options

  // 云端同步防抖定时器（治本：消息定期备份到服务器，刷新/清本地后可恢复）
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const handleClearChat = useCallback(() => {
    clearMessages()
    clearAllFormulas()
    clearMultiTurnDialogue()
  }, [clearMessages, clearAllFormulas, clearMultiTurnDialogue])

  /** 更新指定会话的元数据（消息数、最后消息） */
  const updateSessionMetadata = useCallback(async (sessionId: string, msgs: ChatMessage[]) => {
    // P1 修复：lastMessage 取真正的最后一条（含 assistant），与持久层 listSessions 口径一致，
    // 消除「聊天中预览=用户最后提问、刷新后=AI 最后回答」的跳变。
    const lastMsg = msgs[msgs.length - 1]
    // P1 修复：剥 markdown 语法 + 折叠换行再截断，避免预览出现 ###/|/半截语法
    const preview = (lastMsg?.content ?? '')
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/[#*`>|]/g, ' ')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 50)

    // ── P0 自动命名：会话标题仍是默认占位（「新对话」/空）时，用首条 user 消息命名 ──
    // 取首条 user 消息（不是末条），剥 markdown + 截断 ~30 字 + trim（D5 复用剥 markdown 逻辑）。
    // 只命名一次：标题一旦是有意义内容（含用户手动 rename / 已自动命名），isDefaultSessionTitle
    // 返回 false → 不再覆盖，避免标题随对话跳变。
    // ── P0 自动命名（改进：跳过寒暄/闲聊，取第一条有实质内容的 user 消息命名）──
    // 旧逻辑无脑取首条 user 消息原文 → 用户第一句是"你好"/"谢谢"/"6"时标题就成了这些无意义内容。
    // 改进：extractSessionTitleFromMessages 跳过无实质内容句、剥寒暄前缀，使标题反映真实主题。
    // 只命名一次：标题一旦有意义（含手动 rename / 已自动命名），isDefaultSessionTitle 返回 false → 不再覆盖。
    const autoTitle = extractSessionTitleFromMessages(msgs, 30)
    const shouldAutoName = !!autoTitle

    setHistorySessions(prev => prev.map(s =>
      s.id === sessionId
        // P1 修复：timestamp 只在消息数增长（真正新增了消息）时才刷新为当前时间，
        // 元数据刷新（pin/rename/纯保存）不再把整行虚假顶到「刚刚」，消除排序抖动。
        ? {
          ...s,
          messageCount: msgs.length,
          lastMessage: preview,
          timestamp: msgs.length > s.messageCount ? Date.now() : s.timestamp,
          // P0：仅当当前标题仍是默认占位时才写入自动名（React 态即时反馈）
          ...(shouldAutoName && isDefaultSessionTitle(s.title) ? { title: autoTitle } : {}),
        }
        : s
    ))
    // 统一保存到 IndexedDB
    try {
      await chatStorageService.saveMessages(sessionId, msgs)
      // P0：自动命名持久化到 IndexedDB 真源（侧栏 listSessions 读得到，防抖 sync 也带上）。
      // saveMessages 是 read-modify-write 会保留旧 title（可能是占位），故这里显式校正。
      if (shouldAutoName) {
        const meta = await chatStorageService.loadSessionMeta(sessionId)
        if (meta && isDefaultSessionTitle(meta.title)) {
          await chatStorageService.saveSessionMeta(sessionId, {
            ...meta,
            title: autoTitle,
            updatedAt: meta.updatedAt, // 不额外扰动排序时间
          })
        }
      }
    } catch (e) {
      logger.warn('[useChatCallbacks] 保存会话消息失败:', e)
    }
    // 治本：防抖同步到服务器，刷新/清缓存后仍可云端恢复
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current)
    syncTimerRef.current = setTimeout(() => {
      chatStorageService.syncToServer(sessionId).catch(e =>
        logger.warn('[useChatCallbacks] 同步会话到服务器失败（本地已保存，不影响使用）:', e))
    }, 2000)
  }, [setHistorySessions])

  const handleNewSession = useCallback(async () => {
    // 保存当前会话的消息（如果有活跃会话）
    if (activeSessionId && messages.length > 0) {
      try {
        await chatStorageService.saveMessages(activeSessionId, messages)
      } catch (e) {
        logger.warn('[useChatCallbacks] 保存当前会话失败:', e)
      }
      await updateSessionMetadata(activeSessionId, messages)
    }

    const newSession: HistorySession = {
      id: `session-${Date.now()}`,
      // P1-2：默认标题走 i18n（原硬编码中文「新对话」，en/de 环境也显示中文）
      title: i18n.t('ai.chat.history.newConversation'),
      messageCount: 0,
      lastMessage: '',
      timestamp: Date.now(),
      tags: [],
      pinned: false,
    }
    const updated = [newSession, ...historySessions]
    setHistorySessions(updated)
    setActiveSessionId(newSession.id)
    // 同步写入 IndexedDB 元数据，保证新会话在侧栏立即可见
    chatStorageService.saveSessionMeta(newSession.id, {
      title: newSession.title,
      tags: [],
      createdAt: newSession.timestamp,
      updatedAt: newSession.timestamp,
      messageCount: 0,
    }).catch(e => logger.warn('[useChatCallbacks] 保存新会话元数据失败:', e))

    // P0 修复：新建会话时【不能】调用 handleClearChat()/clearMessages()。
    // clearMessages() 会按 activeSessionIdRef.current（切换后仍指向旧会话）删除 IndexedDB 中
    // 刚保存的旧会话消息，造成数据丢失。这里改用 replaceMessages([])（即 setMessages([])）
    // 只清空内存消息，不触碰旧会话的 IndexedDB 数据；配方/多轮上下文一并重置。
    setMessages([])
    clearAllFormulas()
    clearMultiTurnDialogue()
  }, [historySessions, setHistorySessions, setActiveSessionId, activeSessionId, messages, updateSessionMetadata, setMessages, clearAllFormulas, clearMultiTurnDialogue])

  const handleSelectSession = useCallback(async (id: string) => {
    if (id === activeSessionId) return

    // 1. 保存当前会话的消息
    if (activeSessionId && messages.length > 0) {
      try {
        await chatStorageService.saveMessages(activeSessionId, messages)
      } catch (e) {
        logger.warn('[useChatCallbacks] 保存当前会话失败:', e)
      }
      await updateSessionMetadata(activeSessionId, messages)
    }

    // 2. 切换到目标会话
    setActiveSessionId(id)

    // 3. 从统一存储恢复消息（先本地，后后端）
    try {
      const restoredMessages = await chatStorageService.loadMessages(id)
      if (restoredMessages.length > 0) {
        logger.info(`[useChatCallbacks] 恢复会话 ${id} 的 ${restoredMessages.length} 条消息`)
        setMessages(restoredMessages)
        return
      }
    } catch (e) {
      logger.warn('[useChatCallbacks] 本地加载失败，尝试后端:', e)
    }

    // 4. 降级：从后端加载
    try {
      const serverMessages = await chatStorageService.fetchFromServer(id)
      if (serverMessages.length > 0) {
        setMessages(serverMessages)
        await chatStorageService.saveMessages(id, serverMessages)
        return
      }
    } catch (e) {
      logger.warn('[useChatCallbacks] 后端加载失败:', e)
    }

    // 5. 最终降级：清空内存（P0 修复：不调用 clearMessages()，避免误删上一会话刚保存的消息）
    setMessages([])
    clearAllFormulas()
    clearMultiTurnDialogue()
  }, [setActiveSessionId, activeSessionId, messages, setMessages, updateSessionMetadata, clearAllFormulas, clearMultiTurnDialogue])

  const handleDeleteSession = useCallback(async (id: string) => {
    const updated = historySessions.filter(s => s.id !== id)
    setHistorySessions(updated)
    // P1 修复：委托 sessionCapability.deleteSession（内部 IndexedDB 主删 + 后端关系行软删双写）。
    // 旧实现直调 chatStorageService.deleteMessages，绕过了 capability 的后端双写，
    // 导致「删除后云快照复活」窗口 + Option A 关系行删除从不触发。
    try {
      await sessionCapability.deleteSession(id)
    } catch (e) {
      logger.warn('[useChatCallbacks] 删除会话失败:', e)
    }
    // 如果删除的是当前活跃会话，清空消息并把 activeSessionId 切到剩余最近会话或 null，
    // 避免后续发送消息写入已删除的 session id（否则刷新后会话"复活"）。
    if (id === activeSessionId) {
      handleClearChat()
      setActiveSessionId(updated[0]?.id ?? null)
    }
  }, [historySessions, setHistorySessions, activeSessionId, handleClearChat, setActiveSessionId])

  const handleRenameSession = useCallback(async (id: string, title: string) => {
    const updated = historySessions.map(s => s.id === id ? { ...s, title } : s)
    setHistorySessions(updated)
    // P0 修复：委托 sessionCapability.renameSession（read-modify-write）。
    // 旧实现直写 saveSessionMeta({ tags: [], createdAt: Date.now() })，会抹掉用户标签并篡改创建时间。
    try {
      await sessionCapability.renameSession(id, title)
    } catch (e) {
      logger.warn('[useChatCallbacks] 重命名会话元数据保存失败:', e)
    }
  }, [historySessions, setHistorySessions])

  const handlePinSession = useCallback(async (id: string) => {
    try {
      const pinned = await sessionCapability.pinSession(id)
      // 本地同步翻转，保证侧栏即时反馈（真源已在 capability 写入 IndexedDB）
      setHistorySessions(prev => prev.map(s => s.id === id ? { ...s, pinned } : s))
    } catch (e) {
      logger.warn('[useChatCallbacks] 置顶会话失败:', e)
    }
  }, [setHistorySessions])

  const handleSetTags = useCallback(async (id: string, tags: string[]) => {
    // setSessionTags 返回 void；UI 已前置去重，这里再本地去重一次以同步侧栏（真源在 capability 写入 IndexedDB）
    const deduped = Array.from(new Set(tags))
    try {
      // sessionCapability.setSessionTags 去重 + best-effort 后端双写，且不改动 updatedAt（不扰动排序）
      await sessionCapability.setSessionTags(id, deduped)
      // 本地同步，保证侧栏即时反馈
      setHistorySessions(prev => prev.map(s => s.id === id ? { ...s, tags: deduped } : s))
    } catch (e) {
      // 存储层超限等错误兜底（UI 已前置拦截达 5 禁用，此处仅并发等异常路径）
      logger.warn('[useChatCallbacks] 设置标签失败:', e)
      throw e
    }
  }, [setHistorySessions])

  const handleExportSession = useCallback(async (id: string, format: 'markdown' | 'json' = 'markdown') => {
    try {
      const filename = await sessionCapability.exportSession(id, format)
      if (!filename) {
        logger.warn('[useChatCallbacks] 导出会话为空或失败:', id)
        // P2 修复：导出空会话/失败此前仅 logger.warn，界面无任何反馈。补轻量 toast（复用全局 toastStore，不引重依赖）。
        useToastStore.getState().addToast({
          type: 'warning',
          message: i18n.t('ai.chat.history.export.empty'),
        })
        return
      }
      useToastStore.getState().addToast({
        type: 'success',
        message: i18n.t('ai.chat.history.export.success', { filename }),
      })
    } catch (e) {
      logger.warn('[useChatCallbacks] 导出会话失败:', e)
      useToastStore.getState().addToast({
        type: 'error',
        message: i18n.t('ai.chat.history.export.failed'),
      })
    }
  }, [])

  const handleForkSession = useCallback(async (sessionId: string, title: string): Promise<string> => {
    try {
      const newId = await sessionCapability.fork(sessionId, {
        // P1-1：兜底不再用 sessionId 尾巴裸露 id。标题为空时传 undefined，
        // 交由 sessionCapability.fork 继承父标题（"父标题（分支）"），无 id 泄漏。
        title: title || undefined,
      })
      // P1 修复：fork 后刷新列表，否则侧栏看不到新分支（对照消息级 handleForkMessage 有 listSessions 刷新）。
      try {
        const refreshed = await sessionCapability.listSessions()
        setHistorySessions(refreshed.map(s => ({
          id: s.id, title: s.title, messageCount: s.messageCount, lastMessage: s.lastMessage ?? '', timestamp: s.updatedAt,
          tags: s.tags ?? [], pinned: s.pinned ?? false,
        })))
      } catch (listErr) {
        logger.warn('[useChatCallbacks] fork 后刷新列表失败:', listErr)
      }
      setActiveSessionId(newId)
      return newId
    } catch (e) {
      logger.warn('[useChatCallbacks] Fork failed:', e)
      return ''
    }
  }, [setHistorySessions, setActiveSessionId])

  const toggleHistory = useCallback(() => {
    options.setHistoryVisible(v => !v)
  }, [options.setHistoryVisible])

  const syncSessionsFromServer = useCallback(async () => {
    try {
      const data = await chatApi.getSessions({ page_size: 50 })
      const existingIds = new Set(historySessions.map(s => s.id))
      const toMerge: Array<{
        id: string
        title: string
        messageCount: number
        lastMessage: string
        timestamp: number
        tags: string[]
        pinned: boolean
      }> = []
      // client_session_id 命中已有本地会话 → 复用本地 id，仅刷新元数据（避免重复合并）
      // P1 修复：toUpdate 不含 pinned——pinned 由 setHistorySessions(prev) 保留本地值（关系端点无该字段）
      const toUpdate: Array<{ id: string; title: string; messageCount: number; timestamp: number; tags: string[] }> = []

      for (const s of data.items) {
        const clientId = s.client_session_id
        const mapped = {
          // P2 统一会话 ID：后端返回 client_session_id 时直接用它作为本地会话 id，
          // 使前后端 ID 空间一致；旧数据（无 client_session_id）仍用后端 int id 兜底。
          id: clientId || String(s.id),
          title: s.title,
          messageCount: s.message_count,
          lastMessage: '',
          timestamp: new Date(s.updated_at).getTime(),
          tags: (s as any).tags ?? [],
          pinned: false,
        }
        if (clientId && existingIds.has(clientId)) {
          // 已存在同 client_session_id 的本地会话 → 复用本地 id，仅刷新元数据
          // P1 修复：pinned 保留由下方 setHistorySessions(prev) 用新鲜 prev 处理（关系端点无 pinned 字段）
          toUpdate.push({ id: clientId, title: s.title, messageCount: s.message_count, timestamp: mapped.timestamp, tags: mapped.tags })
          continue
        }
        if (!existingIds.has(mapped.id)) {
          toMerge.push(mapped)
        }
      }

      if (toMerge.length > 0 || toUpdate.length > 0) {
        const updateMap = new Map(toUpdate.map(u => [u.id, u]))
        setHistorySessions(prev => {
          const next = [...prev, ...toMerge]
          return next.map(s => {
            const upd = updateMap.get(s.id)
            // P1 修复：更新已存在会话时显式保留本地 pinned（关系端点 getSessions 无 pinned 字段，
            // 不能让映射的 false 覆盖用户已 pin 状态）；用新鲜 prev 而非闭包 historySessions 避免过期读。
            return upd ? { ...s, title: upd.title, messageCount: upd.messageCount, timestamp: upd.timestamp, pinned: s.pinned } : s
          })
        })
        // 同步写入 IndexedDB，废弃 localStorage
        try {
          for (const s of [...toMerge, ...toUpdate]) {
            await chatStorageService.saveSessionMeta(s.id, {
              title: s.title,
              tags: (s as any).tags ?? [],
              createdAt: s.timestamp,
              updatedAt: s.timestamp,
              messageCount: s.messageCount,
            })
          }
        } catch (e) {
          logger.warn('[useChatCallbacks] 服务端会话写入 IndexedDB 失败:', e)
        }
        logger.info(`[useChatCallbacks] 手动同步：新增 ${toMerge.length} 个会话，刷新 ${toUpdate.length} 个会话`)
      }
    } catch (err) {
      logger.warn('[useChatCallbacks] 手动同步失败:', err)
    }
  }, [historySessions, setHistorySessions])

  return {
    handleClearChat,
    handleNewSession,
    handleSelectSession,
    handleDeleteSession,
    handleRenameSession,
    handlePinSession,
    handleSetTags,
    handleExportSession,
    handleForkSession,
    toggleHistory,
    updateSessionMetadata,
    syncSessionsFromServer,
  }
}
