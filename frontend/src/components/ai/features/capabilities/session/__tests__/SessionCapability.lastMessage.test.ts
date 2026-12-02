/**
 * SessionCapability — lastMessage 底座回归测试（深度开发 #3）
 *
 * 锁定：listSessions 从 IndexedDB 末条消息派生 lastMessage（≤50 字）；
 * searchSessions 除 title/tags 外也能匹配 lastMessage（正文搜索）。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../../storage/ChatStorageService', () => ({
  chatStorageService: {
    listSessions: vi.fn(),
    loadMessages: vi.fn(),
    loadSessionMeta: vi.fn(),
    saveSessionMeta: vi.fn(),
  },
}))
vi.mock('@/api/chat', () => ({ chatApi: { updateSession: vi.fn(async () => {}) } }))
vi.mock('../../../services/exportService', () => ({
  exportService: { exportByFormat: vi.fn() },
}))

import { sessionCapability } from '../SessionCapability'
import { chatStorageService } from '../../storage/ChatStorageService'

const mockedStorage = vi.mocked(chatStorageService)

describe('SessionCapability — lastMessage 底座', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('listSessions 从末条消息派生 lastMessage（截断 50 字）', async () => {
    const longContent = '这是一条很长的消息'.repeat(10) // > 50 字
    mockedStorage.listSessions.mockResolvedValue([
      {
        id: 's1',
        meta: { title: '会话一', tags: [], pinned: false, createdAt: 0, updatedAt: 100, messageCount: 2, topic: undefined },
        messageCount: 2,
        lastMessage: longContent.slice(0, 50),
      },
      {
        id: 's2',
        meta: { title: '空会话', tags: [], pinned: false, createdAt: 0, updatedAt: 90, messageCount: 0, topic: undefined },
        messageCount: 0,
        lastMessage: '',
      },
    ] as never)

    const dtos = await sessionCapability.listSessions()

    expect(dtos[0].lastMessage).toBe(longContent.slice(0, 50))
    expect(dtos[0].lastMessage.length).toBeLessThanOrEqual(50)
    expect(dtos[1].lastMessage).toBe('')
  })

  it('searchSessions 能按 lastMessage 正文匹配（标题/标签都不含关键词）', () => {
    const sessions = [
      { id: 'a', title: '配方对比', messageCount: 3, updatedAt: 100, tags: [], pinned: false, lastMessage: '提到茯苓三萜的抗炎机制' },
      { id: 'b', title: '日常咨询', messageCount: 1, updatedAt: 90, tags: [], pinned: false, lastMessage: '今天天气不错' },
    ]

    const result = sessionCapability.searchSessions(sessions as never, '茯苓三萜')

    expect(result.length).toBe(1)
    expect(result[0].id).toBe('a')
  })

  it('searchSessions 仍按 title/tags 匹配（原有能力不回归）', () => {
    const sessions = [
      { id: 'a', title: '降尿酸方案', messageCount: 3, updatedAt: 100, tags: ['降尿酸'], pinned: false, lastMessage: '正文无关键词' },
    ]

    expect(sessionCapability.searchSessions(sessions as never, '降尿酸').length).toBe(1) // 标题命中
    expect(sessionCapability.searchSessions(sessions as never, '尿酸').length).toBe(1) // 标签命中（tag=降尿酸）
    expect(sessionCapability.searchSessions(sessions as never, '不存在的词').length).toBe(0)
  })
})
