/**
 * R5：云端快照完整性提示条。
 *
 * 背景：聊天会话的「云端快照」在超限时会静默丢会话——单条 >256KB 被后端丢弃、
 * 整体超限被截断、200 条上限淘汰最旧，而前端只写 logger.warn，用户界面毫无提示。
 *
 * 本组件把本地「未同步列表」（chatStorageService 持久化）在聊天页顶部显示出来，
 * 并提供「重试同步」按钮（走 syncAllToServer 的强制全量分批上传）。
 *
 * 分层：服务层只广播 onSyncNotice 事件，不 import UI；本组件属于 UI 层，
 * 自行订阅事件并读服务状态，不引入新的全局 store。
 */
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, RefreshCw, X } from 'lucide-react'
import { chatStorageService } from '../capabilities/storage/ChatStorageService'
import type { SyncAllResult, UnsyncedSession } from '../capabilities/storage/ChatStorageService'
import { useToastStore } from '@/stores/toastStore'
import { logger } from '@/utils/safeLogger'

/** 测试里 chatStorageService 常被 mock 成只含少量方法，这里做运行时守卫 */
interface SyncServiceLike {
  getUnsyncedSessions?: () => UnsyncedSession[]
  onSyncNotice?: (listener: () => void) => () => void
  syncAllToServer?: (options?: { force?: boolean }) => Promise<SyncAllResult>
}

const syncService = chatStorageService as unknown as SyncServiceLike

export function SyncIntegrityBanner() {
  const { t } = useTranslation()
  const [unsynced, setUnsynced] = useState<UnsyncedSession[]>([])
  const [dismissed, setDismissed] = useState(false)
  const [retrying, setRetrying] = useState(false)

  const refresh = useCallback(() => {
    if (typeof syncService.getUnsyncedSessions !== 'function') {
      setUnsynced([])
      return
    }
    try {
      setUnsynced(syncService.getUnsyncedSessions())
    } catch (e) {
      logger.warn('[SyncIntegrityBanner] 读取未同步列表失败:', e)
      setUnsynced([])
    }
  }, [])

  useEffect(() => {
    refresh()
    if (typeof syncService.onSyncNotice !== 'function') return () => {}
    const unsubscribe = syncService.onSyncNotice(() => refresh())
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe()
    }
  }, [refresh])

  const handleRetry = useCallback(async () => {
    if (typeof syncService.syncAllToServer !== 'function') return
    setRetrying(true)
    try {
      const result = await syncService.syncAllToServer({ force: true })
      setUnsynced(result.unsynced)
      if (result.unsynced.length > 0) {
        useToastStore.getState().addToast({
          type: 'warning',
          title: t('ai.chat.sync.unsyncedTitle'),
          message: t('ai.chat.sync.unsyncedMessage', { count: result.unsynced.length }),
          duration: 8000,
        })
      } else {
        useToastStore.getState().addToast({
          type: 'success',
          title: t('ai.chat.sync.retrySuccess'),
          duration: 4000,
        })
      }
    } catch (e) {
      logger.warn('[SyncIntegrityBanner] 重试同步失败:', e)
    } finally {
      setRetrying(false)
    }
  }, [t])

  if (dismissed || unsynced.length === 0) return null

  // 只展示前 3 个标题，避免长列表撑爆提示条
  const titles = unsynced.slice(0, 3).map(u => u.title).filter(Boolean)

  return (
    <div
      role="status"
      className="mx-4 mt-3 flex items-start gap-2.5 rounded-xl border border-warning-200 bg-warning-50 px-3 py-2 text-xs text-warning-800 dark:border-warning-800/40 dark:bg-warning-300/10 dark:text-warning-700"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning-500" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{t('ai.chat.sync.unsyncedBanner', { count: unsynced.length })}</p>
        <p className="mt-0.5 truncate opacity-80">
          {titles.join('、')}
          {unsynced.length > titles.length ? ' …' : ''}
        </p>
      </div>
      <button
        type="button"
        onClick={() => void handleRetry()}
        disabled={retrying}
        className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-warning-700 transition-colors hover:bg-warning-100 disabled:cursor-not-allowed disabled:opacity-50 dark:text-warning-700 dark:hover:bg-warning-900/30"
      >
        <RefreshCw className={`h-3 w-3 ${retrying ? 'animate-spin' : ''}`} />
        {t('ai.chat.sync.retry')}
      </button>
      <button
        type="button"
        aria-label={t('ai.chat.sync.dismiss')}
        onClick={() => setDismissed(true)}
        className="shrink-0 rounded-md p-1 text-warning-600 transition-colors hover:bg-warning-100 dark:text-warning-600 dark:hover:bg-warning-900/30"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}

export default SyncIntegrityBanner
