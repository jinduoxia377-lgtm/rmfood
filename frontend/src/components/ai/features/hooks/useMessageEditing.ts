/**
 * useMessageEditing - 消息编辑/撤回 Hook (v1.0)
 *
 * 职责：
 * - 编辑消息后重新发送（截断后续对话分支）
 * - 撤回消息（同时删除紧随的 AI 回复）
 *
 * @version 1.0.0
 * @author RMFOOD Team
 */

import { useCallback } from 'react'
import { logger } from '@/utils/safeLogger'
import type { ChatMessage } from '../types'

interface UseMessageEditingOptions {
  messages: ChatMessage[]
  editMessage: (id: string, newContent: string) => void
  removeMessage: (id: string) => void
  retractMessage: (id: string) => void
  sendMessage: (content: string) => Promise<void>
  /** 流式进行中标志：重新生成/删除在流式中应拒绝，避免并发第二路流或摘掉正在写的占位（P1 并发守卫） */
  isStreaming?: boolean
}

export function useMessageEditing(opts: UseMessageEditingOptions) {
  const { messages, editMessage, removeMessage, retractMessage, sendMessage, isStreaming = false } = opts

  /** 编辑消息：更新内容 → 删除后续消息 → 重新发送 */
  const handleEditMessage = useCallback(
    async (id: string, newContent: string) => {
      editMessage(id, newContent)

      // 删除该消息之后的所有 AI 回复（对话分支截断）
      const idx = messages.findIndex((m) => m.id === id)
      if (idx !== -1) {
        const msgsAfter = messages.slice(idx + 1)
        for (const m of msgsAfter) {
          removeMessage(m.id)
        }
      }

      // 重新发送编辑后的消息
      await sendMessage(newContent)
    },
    [messages, editMessage, removeMessage, sendMessage],
  )

  /** 撤回消息：标记撤回 → 删除紧随的 AI 回复 */
  const handleRetractMessage = useCallback(
    (id: string) => {
      retractMessage(id)

      // 撤回用户消息后，同时删除紧随其后的 AI 回复
      const idx = messages.findIndex((m) => m.id === id)
      if (idx !== -1 && idx + 1 < messages.length) {
        const nextMsg = messages[idx + 1]
        if (nextMsg.role === 'assistant') {
          removeMessage(nextMsg.id)
        }
      }
      logger.info('[useMessageEditing] 消息已撤回')
    },
    [messages, retractMessage, removeMessage],
  )

  /** 删除单条消息（用户或 AI），仅移除该条，不影响相邻消息 */
  const handleDeleteMessage = useCallback(
    (id: string) => {
      // P1 并发守卫：流式中禁止删除（避免摘掉正在写的占位）
      if (isStreaming) {
        logger.warn('[useMessageEditing] 流式进行中，忽略删除请求:', { id })
        return
      }
      removeMessage(id)
      logger.info('[useMessageEditing] 消息已删除:', { id })
    },
    [removeMessage, isStreaming],
  )

  /** 重新生成指定 assistant 消息：移除该条，取其前面最近的 user 消息重新发送 */
  const handleRegenerateMessage = useCallback(
    async (id: string) => {
      // P1 并发守卫：流式中禁止重新生成（避免并发第二路流）。必须在 removeMessage 之前拦截，
      // 否则会出现「消息已删但未重生成」。
      if (isStreaming) {
        logger.warn('[useMessageEditing] 流式进行中，忽略重新生成请求:', { id })
        return
      }
      const idx = messages.findIndex((m) => m.id === id)
      if (idx === -1) {
        logger.warn('[useMessageEditing] 重新生成：目标消息不存在:', { id })
        return
      }
      // 向前找最近的 user 消息作为重新生成的输入
      let userIdx = -1
      for (let i = idx - 1; i >= 0; i--) {
        if (messages[i].role === 'user') { userIdx = i; break }
      }
      if (userIdx === -1) {
        logger.warn('[useMessageEditing] 重新生成：未找到前置 user 消息，跳过:', { id })
        return
      }
      const userContent = messages[userIdx].content
      // 移除被重新生成的 assistant 消息，避免重复回复
      removeMessage(id)
      logger.info('[useMessageEditing] 重新生成 assistant 消息:', { id, userIdx })
      await sendMessage(userContent)
    },
    [messages, removeMessage, sendMessage, isStreaming],
  )

  return {
    handleEditMessage,
    handleRetractMessage,
    handleDeleteMessage,
    handleRegenerateMessage,
  }
}
