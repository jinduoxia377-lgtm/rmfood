/**
 * ChatStorageService — P0 回归测试
 *
 * 锁死 2026-11-06 修复的「保存即抹除」数据丢失 bug（reports/chat-history/02-architecture.md §2.3）：
 * 旧 saveMessages 硬编码 `title: 会话 ${id.slice(-8)}` + `tags: []`，导致每次保存消息都
 * 抹掉用户重命名的标题、标签与置顶状态。修复后必须 read-modify-write 保留这些字段。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ChatStorageService } from '../../../capabilities/storage/ChatStorageService'
import type { ChatMessage } from '../../../types'
import { ChatTopic } from '../../../types/chatHistory.types'
import i18n from '@/i18n'

// Mock 底层 IndexedDB 单例，捕获 saveSession 写入的完整记录
const savedRecords = new Map<string, any>()

vi.mock('../../../services/chatHistoryStorage', () => ({
  chatHistoryStorage: {
    getSession: vi.fn(async (id: string) => savedRecords.get(id) ?? null),
    saveSession: vi.fn(async (session: any) => {
      savedRecords.set(session.id, JSON.parse(JSON.stringify(session)))
    }),
    getAllSessions: vi.fn(async () => Array.from(savedRecords.values())),
  },
}))

// Mock 后端同步 / 缓存依赖，隔离网络
vi.mock('../../../services/storageService', () => ({ storageService: {} }))
vi.mock('../../../services/chatService', () => ({ ensureCsrfToken: vi.fn(async () => 'csrf') }))

describe('ChatStorageService — P0 保存即抹除修复', () => {
  let service: ChatStorageService
  const sessionId = 'session-1700000000-abc1234'
  const messages: ChatMessage[] = [
    { id: 'm1', role: 'user', content: '你好', timestamp: 1700000000000 },
    { id: 'm2', role: 'assistant', content: '回复', timestamp: 1700000001000 },
  ]

  beforeEach(() => {
    savedRecords.clear()
    vi.clearAllMocks()
    service = new ChatStorageService()
  })

  it('首次保存消息时，无既有会话，使用默认标题与空标签', async () => {
    await service.saveMessages(sessionId, messages)
    const rec = savedRecords.get(sessionId)
    expect(rec).toBeTruthy()
    // P1-1/P1-2：默认标题改走 i18n「新对话」，不再裸露 id 尾巴
    expect(rec.title).toBe(i18n.t('ai.chat.history.newConversation'))
    expect(rec.title).not.toContain(sessionId.slice(-8))
    expect(rec.metadata.tags).toEqual([])
    expect(rec.metadata.pinned).toBe(false)
    expect(rec.metadata.messageCount).toBe(2)
  })

  it('保存消息不得覆盖用户已重命名的标题', async () => {
    await service.saveMessages(sessionId, messages)
    // 用户重命名
    await service.saveSessionMeta(sessionId, {
      title: '我的配方咨询',
      tags: [],
      createdAt: 1700000000000,
      updatedAt: 1700000002000,
      messageCount: 2,
    })
    expect(savedRecords.get(sessionId).title).toBe('我的配方咨询')

    // 再次保存消息（追加一轮），标题必须保留
    await service.saveMessages(sessionId, [...messages, { id: 'm3', role: 'user', content: '再问', timestamp: 1700000003000 }])
    expect(savedRecords.get(sessionId).title).toBe('我的配方咨询')
    expect(savedRecords.get(sessionId).metadata.messageCount).toBe(3)
  })

  it('保存消息不得清空已设置的标签', async () => {
    await service.saveMessages(sessionId, messages)
    await service.saveSessionMeta(sessionId, {
      title: '带标签会话',
      tags: ['降尿酸', '食疗'],
      createdAt: 1700000000000,
      updatedAt: 1700000002000,
      messageCount: 2,
    })

    // 旧 bug：再保存消息会重置 tags 为 []
    await service.saveMessages(sessionId, messages)
    expect(savedRecords.get(sessionId).metadata.tags).toEqual(['降尿酸', '食疗'])
  })

  it('保存消息不得清除置顶状态（pinned）', async () => {
    await service.saveMessages(sessionId, messages)
    await service.saveSessionMeta(sessionId, {
      title: '置顶会话',
      tags: [],
      pinned: true,
      createdAt: 1700000000000,
      updatedAt: 1700000002000,
      messageCount: 2,
    })
    expect(savedRecords.get(sessionId).metadata.pinned).toBe(true)

    await service.saveMessages(sessionId, messages)
    expect(savedRecords.get(sessionId).metadata.pinned).toBe(true)
  })

  it('listSessions / loadSessionMeta 透出 tags 与 pinned', async () => {
    await service.saveMessages(sessionId, messages)
    await service.saveSessionMeta(sessionId, {
      title: '完整会话',
      tags: ['睡眠'],
      pinned: true,
      createdAt: 1700000000000,
      updatedAt: 1700000002000,
      messageCount: 2,
    })

    const meta = await service.loadSessionMeta(sessionId)
    expect(meta?.tags).toEqual(['睡眠'])
    expect(meta?.pinned).toBe(true)

    const list = await service.listSessions()
    const found = list.find(s => s.id === sessionId)
    expect(found?.meta.tags).toEqual(['睡眠'])
    expect(found?.meta.pinned).toBe(true)
  })

  it('topic 缺省降级为 KNOWLEDGE_QUERY，不抛错', async () => {
    await service.saveMessages(sessionId, messages)
    const rec = savedRecords.get(sessionId)
    expect(rec.metadata.topic).toBe(ChatTopic.KNOWLEDGE_QUERY)
  })
})
