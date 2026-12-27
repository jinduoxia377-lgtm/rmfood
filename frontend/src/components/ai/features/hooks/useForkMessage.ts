/**
 * R6：消息级「从此处分支」的用户反馈。
 *
 * 背景（用户投诉点）：`handleForkMessage` 原先 fork 成功后静默
 * `setActiveSessionId(childId)` + 刷新历史列表，界面没有任何提示；分支点落在最后一条
 * 消息时，分支会话的消息内容与原会话完全一致，用户看到的是「点了没反应」。
 * 失败分支只写 `logger.error`，`activeSessionId` 为空时更是直接 `return`，用户毫无感知。
 *
 * 本 hook 把三种结果都转成可见 toast（复用仓库既有 useToastStore）：
 * - 成功：提示新分支标题，并带一个真正可点的「查看」按钮（R7）
 * - 失败：提示失败 + 原因摘要（不把堆栈整段丢给用户）
 * - 未保存会话：提示「当前会话尚未保存，无法分支」
 *
 * R7：成功 toast 的「查看」此前只是文案片段（ai.chat.fork.view 里的一句「查看」），
 * 用户反馈「点了没反应」。现在改为 store 的 action 按钮：点击 → 切到刚创建的分支
 * （setActiveSessionId(childId)）+ 立即关闭该 toast；当前已在该分支上时点击同样不报错（幂等）。
 * 失败 / 未保存两类 toast 不带 action（没有可跳转的目标）。
 *
 * 分层：hook 只做「业务结果 → 文案」，不直接操作 DOM；文案全部走 i18n（ai.chat.fork.*）。
 * 所有异常都在内部消化，返回的 Promise 永不 reject，避免未捕获的 promise rejection。
 */

import { useCallback } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import i18n from '@/i18n'
import { logger } from '@/utils/safeLogger'
import { useToastStore } from '@/stores/toastStore'
import type { ToastActionConfig } from '@/stores/toastStore'
import { sessionCapability } from '../capabilities/session/SessionCapability'
import type { HistorySession } from '../components/pro'

/** 失败原因摘要的最大长度：过长错误只保留开头，避免 toast 被撑爆 */
export const FORK_ERROR_REASON_MAX = 120

/**
 * 把任意异常压成一句可展示的原因摘要。
 * 空消息回退到 i18n「未知错误」；保留前 FORK_ERROR_REASON_MAX 个字符。
 */
export function summarizeForkError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '')
  const text = raw.replace(/\s+/g, ' ').trim()
  if (!text) return i18n.t('ai.chat.fork.unknownReason')
  return text.length > FORK_ERROR_REASON_MAX ? `${text.slice(0, FORK_ERROR_REASON_MAX)}…` : text
}

export interface UseForkMessageOptions {
  /** 当前会话 ID；为空表示会话尚未保存（新会话创建前） */
  activeSessionId: string | null
  setActiveSessionId: (sessionId: string) => void
  setHistorySessions: Dispatch<SetStateAction<HistorySession[]>>
}

/**
 * 返回消息级分支处理器：`handleForkMessage(messageId)`。
 * 成功/失败/未保存三种结果都会给出可见反馈，且不会抛出。
 */
export function useForkMessage(options: UseForkMessageOptions): (messageId: string) => Promise<void> {
  const { activeSessionId, setActiveSessionId, setHistorySessions } = options

  return useCallback(async (messageId: string): Promise<void> => {
    // 1) 未保存会话：不再静默 return（此前点了完全无反应）
    if (!activeSessionId) {
      useToastStore.getState().addToast({
        type: 'warning',
        message: i18n.t('ai.chat.fork.unsaved'),
        duration: 6000,
      })
      logger.warn('[useForkMessage] 当前会话尚未保存，已提示用户无法分支')
      return
    }

    const fallbackTitle = `分支 @${messageId.slice(-6)}`
    try {
      const childId = await sessionCapability.fork(activeSessionId, {
        boundaryMessageId: messageId,
        title: fallbackTitle,
      })

      // 2) 先切到新分支（保持既有行为：切换即「查看」）
      setActiveSessionId(childId)

      // 刷新历史列表失败不影响「分支已创建」，单独兜底，避免把成功当失败报
      let childTitle = fallbackTitle
      try {
        const refreshed = await sessionCapability.listSessions()
        setHistorySessions(refreshed.map(s => ({
          id: s.id, title: s.title, messageCount: s.messageCount, lastMessage: '',
          timestamp: s.updatedAt, tags: [], pinned: false,
        })))
        childTitle = refreshed.find(s => s.id === childId)?.title || fallbackTitle
      } catch (listErr) {
        logger.warn('[useForkMessage] 分支后刷新历史列表失败（不影响已创建的分支）:', listErr)
      }

      // R7：成功 toast 带「查看」动作按钮（此前只是一句文案，点了没有任何反应）。
      // 点击 = 切到刚创建的分支 + 关闭该 toast。创建成功时已经自动切换过一次，
      // 所以用户当前已在该分支上时再次点击也不会报错（幂等）。
      let toastId = ''
      const viewAction: ToastActionConfig = {
        label: i18n.t('ai.chat.fork.viewAction'),
        altText: i18n.t('ai.chat.fork.viewActionAlt'),
        onClick: () => {
          setActiveSessionId(childId)
          if (toastId) useToastStore.getState().removeToast(toastId)
        },
      }

      toastId = useToastStore.getState().addToast({
        type: 'success',
        title: i18n.t('ai.chat.fork.created', { title: childTitle }),
        message: i18n.t('ai.chat.fork.view'),
        duration: 6000,
        action: viewAction,
      })
      logger.info(`[useForkMessage] 已分支至新会话: ${childId}`)
    } catch (e) {
      // 3) 失败：不再只写日志，给出明确原因摘要
      logger.error('[useForkMessage] 分支失败:', e)
      useToastStore.getState().addToast({
        type: 'error',
        title: i18n.t('ai.chat.fork.failed'),
        message: i18n.t('ai.chat.fork.failedReason', { reason: summarizeForkError(e) }),
        duration: 8000,
      })
    }
  }, [activeSessionId, setActiveSessionId, setHistorySessions])
}

export default useForkMessage
