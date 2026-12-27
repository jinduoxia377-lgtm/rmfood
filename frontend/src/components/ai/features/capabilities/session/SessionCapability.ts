/**
 * SessionCapability — 会话管理能力
 *
 * 参照 DeepSeek Harness Session fork/resume 设计：
 * - fork: 在指定位置创建会话分支
 * - resumeTo: 恢复到历史节点
 * - 完整的会话生命周期管理
 *
 * @version 1.0.0
 */

import type { ChatMessage } from '../../types'
import { chatStorageService } from '../storage/ChatStorageService'
import { chatApi } from '@/api/chat'
import { logger } from '@/utils/safeLogger'
import { exportService, type ExportFormat } from '../../services/exportService'
import i18n from '@/i18n'

/** 会话摘要 DTO（listSessions 返回体，补全 tags/pinned 供侧栏使用） */
export interface SessionSummaryDTO {
  id: string
  title: string
  messageCount: number
  updatedAt: number
  tags: string[]
  pinned: boolean
  /** 末条消息摘要（≤50 字，供侧栏预览/正文搜索） */
  lastMessage: string
}

export interface SessionForkOptions {
  /** 从哪条消息开始分叉（不传则从最后一条消息之后） */
  boundaryMessageId?: string
  /** 子会话 ID（不传则自动生成） */
  childSessionId?: string
  /** 子会话标题 */
  title?: string
}

export interface SessionResumeResult {
  sessionId: string
  messages: ChatMessage[]
  boundarySeq: number
}

export class SessionCapability {
  /**
   * 在当前会话指定位置创建分支
   * 参照 DSH: session.fork(source, boundary)
   */
  async fork(parentSessionId: string, options: SessionForkOptions = {}): Promise<string> {
    let messages = (await chatStorageService.loadMessages(parentSessionId)) as ChatMessage[]

    // 第四轮修复（真实缺陷）：loadMessages 只查 缓存/IndexedDB/localStorage，**不查后端**。
    // 而服务端会话的消息只存在后端（会话由 GET /chat/sessions/{id} 拉取），本地从未落盘，
    // 于是「创建分支」会得到一个 0 条消息的空会话 —— 与对话框承诺的
    // 「从最新消息处截断，创建一个包含历史的分支」完全相反，等于把上下文全丢了。
    // 这里在本地为空时回退到后端拉取一次。
    if (messages.length === 0) {
      try {
        const remote = await chatStorageService.fetchFromServer(parentSessionId)
        if (remote.length > 0) messages = remote as ChatMessage[]
      } catch (e) {
        logger.warn('[SessionCapability] 分支时从后端拉取父会话消息失败:', e)
      }
    }

    // 确定分叉边界
    let boundaryIndex = messages.length
    if (options.boundaryMessageId) {
      const idx = messages.findIndex((m: ChatMessage) => m.id === options.boundaryMessageId)
      if (idx !== -1) {
        boundaryIndex = idx + 1
      }
    }

    // 生成子会话 ID
    const childId = options.childSessionId ??
      `session-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`

    // 保存分支消息（read-modify-write：继承父会话 tags/pinned/createdAt/topic，仅覆盖 title/messageCount/updatedAt）
    const branchMessages = messages.slice(0, boundaryIndex)
    await chatStorageService.saveMessages(childId, branchMessages)

    // 更新元数据：继承父会话元数据，避免硬编码抹掉 tags/pinned
    const parentMeta = await chatStorageService.loadSessionMeta(parentSessionId)
    // P1-1/P1-2：兜底标题继承父标题（"父标题（分支）"语义），不再裸露 childId 尾巴；
    // 父标题缺失时退回 i18n「新对话」占位。forkTitle = `分支-{{title}}`（三语）。
    const parentTitle = parentMeta?.title?.trim()
    const fallbackForkTitle = i18n.t('ai.chat.history.forkTitle', {
      title: parentTitle || i18n.t('ai.chat.history.newConversation'),
    })
    await chatStorageService.saveSessionMeta(childId, {
      title: options.title || fallbackForkTitle,
      tags: parentMeta?.tags ?? [],
      pinned: false,
      createdAt: parentMeta?.createdAt ?? Date.now(),
      updatedAt: Date.now(),
      messageCount: branchMessages.length,
    })

    logger.info(`[SessionCapability] 会话分支已创建: ${parentSessionId} → ${childId} (${boundaryIndex}条消息)`)
    return childId
  }

  /**
   * 恢复到指定历史节点
   * 参照 DSH: session.resume(sessionId)
   */
  async resumeTo(sessionId: string, targetMessageId: string): Promise<SessionResumeResult | null> {
    const messages = (await chatStorageService.loadMessages(sessionId)) as ChatMessage[]
    const targetIndex = messages.findIndex((m: ChatMessage) => m.id === targetMessageId)

    if (targetIndex === -1) {
      logger.warn('[SessionCapability] resumeTo: 目标消息未找到', { targetMessageId })
      return null
    }

    // 返回目标节点及之前的所有消息
    const history = messages.slice(0, targetIndex + 1)

    logger.info(`[SessionCapability] 会话已恢复到: ${sessionId}@${targetMessageId} (${history.length}条消息)`)
    return {
      sessionId,
      messages: history,
      boundarySeq: targetIndex,
    }
  }

  /**
   * 创建新会话
   */
  async createSession(title?: string): Promise<string> {
    const sessionId = `session-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
    await chatStorageService.saveSessionMeta(sessionId, {
      // P1-2：默认标题走 i18n（原硬编码中文「新对话」，en/de 环境也显示中文）
      title: title || i18n.t('ai.chat.history.newConversation'),
      tags: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messageCount: 0,
    })
    logger.info(`[SessionCapability] 新会话已创建: ${sessionId}`)
    return sessionId
  }

  /**
   * 删除会话
   *
   * 双写：IndexedDB 主删 + 后端软删（best-effort，失败不阻塞——后端快照兜底）。
   * 后端 DELETE 现兼容 client_session_id（Option A），直接传前端 sessionId 即可。
   */
  async deleteSession(sessionId: string): Promise<void> {
    await chatStorageService.deleteMessages(sessionId)
    // 后端双写（best-effort）：消除「删除后云快照复活」窗口
    try {
      await chatApi.deleteSession(sessionId)
    } catch (e) {
      logger.warn(`[SessionCapability] 后端删除会话失败（本地已删，靠 sync 兜底）: ${sessionId}`, e)
    }
    logger.info(`[SessionCapability] 会话已删除: ${sessionId}`)
  }

  /**
   * 获取会话摘要列表（补全 tags/pinned 供侧栏搜索/置顶使用）
   */
  async listSessions(): Promise<SessionSummaryDTO[]> {
    const summaries = await chatStorageService.listSessions()
    return summaries.map((s: any) => ({
      id: s.id,
      title: s.meta.title,
      messageCount: s.messageCount,
      updatedAt: s.meta.updatedAt,
      tags: s.meta.tags ?? [],
      pinned: s.meta.pinned ?? false,
      lastMessage: s.lastMessage ?? '',
    }))
  }

  /**
   * 翻转置顶状态；返回新的 pinned 值
   */
  async pinSession(sessionId: string): Promise<boolean> {
    const meta = await chatStorageService.loadSessionMeta(sessionId)
    if (!meta) {
      logger.warn(`[SessionCapability] 置顶目标不存在: ${sessionId}`)
      return false
    }
    const nextPinned = !(meta.pinned ?? false)
    await chatStorageService.saveSessionMeta(sessionId, {
      ...meta,
      pinned: nextPinned,
      // P2 修复：不刷新 updatedAt。updatedAt 喂给侧栏 timestamp（排序/「刚刚」显示），
      // 元数据编辑（置顶）不应篡改最后活跃时间，否则行会虚假跳到顶部。
    })
    // 后端双写：ChatSession 无 pinned 一等列（pin 不像 tags），跨设备持久化走 /chat/sync
    // 快照透传（metadata_ 存 pinned）。此处触发快照同步，空会话置顶也能跨设备。
    try {
      await chatStorageService.syncToServer(sessionId)
    } catch (e) {
      logger.warn(`[SessionCapability] 置顶后快照同步失败（本地已改）: ${sessionId}`, e)
    }
    logger.info(`[SessionCapability] ${nextPinned ? '已置顶' : '已取消置顶'}会话: ${sessionId}`)
    return nextPinned
  }

  /**
   * 整体设置标签（去重、上限 MAX_TAGS_PER_SESSION 由存储层校验）
   */
  async setSessionTags(sessionId: string, tags: string[]): Promise<void> {
    const meta = await chatStorageService.loadSessionMeta(sessionId)
    if (!meta) {
      logger.warn(`[SessionCapability] 设置标签目标不存在: ${sessionId}`)
      return
    }
    // 去重
    const deduped = Array.from(new Set(tags))
    await chatStorageService.saveSessionMeta(sessionId, {
      ...meta,
      tags: deduped,
      // P2 修复：同 pinSession，不改 updatedAt（避免标签编辑扰动排序）
    })
    // 后端双写（best-effort）：后端 tags 为一等列，失败不阻塞（靠 sync 兜底）
    try {
      await chatApi.updateSession(sessionId, { tags: deduped })
    } catch (e) {
      logger.warn(`[SessionCapability] 后端设置标签失败（本地已改）: ${sessionId}`, e)
    }
    // 快照同步（best-effort）：空会话打标签也能跨设备（syncToServer 已支持空 messages）。
    try {
      await chatStorageService.syncToServer(sessionId)
    } catch (e) {
      logger.warn(`[SessionCapability] 标签后快照同步失败（本地已改）: ${sessionId}`, e)
    }
    logger.info(`[SessionCapability] 已设置会话标签: ${sessionId}`, { tags: deduped })
  }

  /**
   * 搜索会话（纯函数，客户端过滤）
   *
   * 对「已加载列表」做标题/标签的模糊匹配，置顶优先、updatedAt 降序。
   * 不触碰存储；逻辑平移自已退役的 useChatSessions.searchSessions。
   */
  searchSessions(sessions: SessionSummaryDTO[], query: string): SessionSummaryDTO[] {
    const q = query.trim().toLowerCase()
    if (!q) {
      // 无查询：置顶优先，其余按 updatedAt 降序
      return [...sessions].sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
        return b.updatedAt - a.updatedAt
      })
    }
    return sessions
      .filter(s =>
        s.title.toLowerCase().includes(q) ||
        s.tags.some(tag => tag.toLowerCase().includes(q)) ||
        (s.lastMessage ?? '').toLowerCase().includes(q)
      )
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
        return b.updatedAt - a.updatedAt
      })
  }

  /**
   * 重命名会话
   */
  async renameSession(sessionId: string, title: string): Promise<void> {
    const meta = await chatStorageService.loadSessionMeta(sessionId)
    if (meta) {
      await chatStorageService.saveSessionMeta(sessionId, {
        ...meta,
        title,
        // P2 修复：不刷新 updatedAt，重命名不应把会话虚假顶到「刚刚」
      })
      // 后端双写（best-effort）：保持云副本标题一致，失败不阻塞（靠 sync 兜底）
      try {
        await chatApi.updateSession(sessionId, { title })
      } catch (e) {
        logger.warn(`[SessionCapability] 后端重命名会话失败（本地已改）: ${sessionId}`, e)
      }
      // P2 修复：快照同步（对齐 pin/tags）。关系端点仅更新「已存在」云会话的标题，
      // 但空会话可能尚无云快照 → rename 后 /chat/sync 上传含 title 的完整快照，跨设备才持久。
      try {
        await chatStorageService.syncToServer(sessionId)
      } catch (e) {
        logger.warn(`[SessionCapability] 重命名后快照同步失败（本地已改）: ${sessionId}`, e)
      }
    }
  }

  /**
   * 导出单个会话为文件（Markdown/JSON 等），复用 exportService + 触发浏览器下载。
   *
   * @returns 导出的文件名（供 toast 反馈），失败返回 null
   */
  async exportSession(sessionId: string, format: ExportFormat = 'markdown'): Promise<string | null> {
    try {
      const [meta, messages] = await Promise.all([
        chatStorageService.loadSessionMeta(sessionId),
        chatStorageService.loadMessages(sessionId),
      ])
      if (!messages || messages.length === 0) {
        logger.warn(`[SessionCapability] 导出空会话，跳过: ${sessionId}`)
        return null
      }
      const content = exportService.exportByFormat(messages, format)
      const ext = format === 'markdown' ? 'md' : format
      const mime = format === 'markdown'
        ? 'text/markdown'
        : format === 'json'
          ? 'application/json'
          : format === 'html'
            ? 'text/html'
            : 'text/plain'
      // P1-1：导出文件名兜底走 i18n「新对话」，不再裸露 id 尾巴
      const baseName = (meta?.title || i18n.t('ai.chat.history.newConversation'))
        .replace(/[\\/:*?"<>|]/g, '_') // 文件名非法字符
        .slice(0, 40)
      const filename = `RMFOOD-${baseName}.${ext}`
      this.downloadFile(content, filename, mime)
      logger.info(`[SessionCapability] 已导出会话: ${filename}`)
      return filename
    } catch (e) {
      logger.warn(`[SessionCapability] 导出会话失败: ${sessionId}`, e)
      return null
    }
  }

  /** 触发浏览器下载（复用 ChatSharePanel 的 downloadFile 范式，6 行） */
  private downloadFile(content: string, filename: string, mimeType: string): void {
    const blob = new Blob([content], { type: `${mimeType};charset=utf-8` })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }
}

export const sessionCapability = new SessionCapability()
export default SessionCapability
