/**
 * ChatStorageService — 跨设备同步（tags/pinned）回归测试
 *
 * 锁死 2026-11-07 新增的「置顶/标签跨设备同步」功能：
 * - syncToServer 上传快照时必须携带 tags/pinned（后端 /chat/sync 透传存储）
 * - restoreFromServer 从云端恢复时必须把 tags/pinned/title 回填到本地会话元数据
 *
 * 背景：此前快照只传 id/title/messages/timestamps，置顶与标签换设备/云端恢复后丢失。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ChatStorageService } from '../../../capabilities/storage/ChatStorageService'
import type { ChatMessage } from '../../../types'

// Mock 底层 IndexedDB 单例（capture 写入的完整记录）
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

vi.mock('../../../services/storageService', () => ({ storageService: {} }))
vi.mock('../../../services/chatService', () => ({ ensureCsrfToken: vi.fn(async () => 'csrf') }))

describe('ChatStorageService — 跨设备同步 tags/pinned', () => {
  let service: ChatStorageService
  const sessionId = 'session-1700000000-abc1234'
  const messages: ChatMessage[] = [
    { id: 'm1', role: 'user', content: '你好', timestamp: 1700000000000 },
    { id: 'm2', role: 'assistant', content: '回复', timestamp: 1700000001000 },
  ]

  beforeEach(() => {
    savedRecords.clear()
    vi.clearAllMocks()
    vi.restoreAllMocks()
    service = new ChatStorageService()
  })

  it('syncToServer 上传的快照携带 tags 与 pinned', async () => {
    await service.saveMessages(sessionId, messages)
    await service.saveSessionMeta(sessionId, {
      title: '置顶配方会话',
      tags: ['降尿酸', '食疗'],
      pinned: true,
      createdAt: 1700000000000,
      updatedAt: 1700000002000,
      messageCount: 2,
    })

    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ success: true }) }))
    vi.stubGlobal('fetch', fetchMock)

    await service.syncToServer(sessionId)

    // 找到 POST /chat/sync 的调用，解析 body
    const syncCall = fetchMock.mock.calls.find(
      ([url, init]: any[]) => String(url).includes('/chat/sync') && init?.method === 'POST',
    )
    expect(syncCall).toBeTruthy()
    const body = JSON.parse(syncCall![1].body)
    const snap = body.sessions[0]
    expect(snap.id).toBe(sessionId)
    expect(snap.tags).toEqual(['降尿酸', '食疗'])
    expect(snap.pinned).toBe(true)
  })

  it('restoreFromServer 把云端 tags/pinned/title 回填到本地元数据', async () => {
    // 模拟云端返回一个带 tags/pinned/title 的会话快照
    const cloudSnapshot = {
      success: true,
      sessions: [
        {
          id: sessionId,
          title: '云端置顶会话',
          tags: ['睡眠'],
          pinned: true,
          createdAt: 1700000000000,
          updatedAt: 1700000002000,
          messages: messages.map(m => ({ id: m.id, role: m.role, content: m.content, timestamp: m.timestamp })),
        },
      ],
    }
    const fetchMock = vi.fn(async (url: any) => {
      if (String(url).includes('/chat/sync/restore')) {
        return { ok: true, status: 200, json: async () => cloudSnapshot }
      }
      // 其余 fetch 一律 ok（本测试不依赖 saveMessages 触发 sync，此处仅兜底任何意外请求）
      return { ok: true, status: 200, json: async () => ({ success: true }) }
    })
    vi.stubGlobal('fetch', fetchMock)

    const restored = await service.restoreFromServer()
    expect(restored).toBe(1)

    const meta = await service.loadSessionMeta(sessionId)
    expect(meta?.tags).toEqual(['睡眠'])
    expect(meta?.pinned).toBe(true)
    expect(meta?.title).toBe('云端置顶会话')
  })

  it('restoreFromServer 对缺 tags/pinned 的旧快照安全降级（不崩、不误置顶）', async () => {
    const cloudSnapshot = {
      success: true,
      sessions: [
        {
          id: sessionId,
          title: '旧会话',
          // 无 tags / 无 pinned 字段（旧快照）
          messages: messages.map(m => ({ id: m.id, role: m.role, content: m.content, timestamp: m.timestamp })),
        },
      ],
    }
    vi.stubGlobal('fetch', vi.fn(async (url: any) => {
      if (String(url).includes('/chat/sync/restore')) {
        return { ok: true, status: 200, json: async () => cloudSnapshot }
      }
      return { ok: true, status: 200, json: async () => ({ success: true }) }
    }))

    const restored = await service.restoreFromServer()
    expect(restored).toBe(1)

    const meta = await service.loadSessionMeta(sessionId)
    expect(meta?.tags).toEqual([])
    expect(meta?.pinned).toBe(false)
  })

  // —— 空会话补记录（深度开发 #4）：先建会话→置顶/打标→再开聊，元数据需跨设备 ——
  it('syncToServer 对空 messages 会话仍上传含 pinned/tags 的快照（不早退）', async () => {
    // 空会话：只写元数据，不写任何消息
    await service.saveSessionMeta(sessionId, {
      title: '空的置顶会话',
      tags: ['助眠'],
      pinned: true,
      createdAt: 1700000000000,
      updatedAt: 1700000000000,
      messageCount: 0,
    })

    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ success: true }) }))
    vi.stubGlobal('fetch', fetchMock)

    await service.syncToServer(sessionId)

    const syncCall = fetchMock.mock.calls.find(
      ([url, init]: any[]) => String(url).includes('/chat/sync') && init?.method === 'POST',
    )
    expect(syncCall).toBeTruthy()
    const body = JSON.parse(syncCall![1].body)
    const snap = body.sessions[0]
    expect(snap.id).toBe(sessionId)
    expect(snap.pinned).toBe(true)
    expect(snap.tags).toEqual(['助眠'])
    expect(snap.messages).toEqual([])
  })

  it('restoreFromServer 恢复无 messages 但有 pinned/tags 的空会话', async () => {
    const cloudSnapshot = {
      success: true,
      sessions: [
        {
          id: sessionId,
          title: '云端空置顶会话',
          tags: ['祛湿'],
          pinned: true,
          createdAt: 1700000000000,
          updatedAt: 1700000000000,
          messages: [], // 空会话
        },
      ],
    }
    vi.stubGlobal('fetch', vi.fn(async (url: any) => {
      if (String(url).includes('/chat/sync/restore')) {
        return { ok: true, status: 200, json: async () => cloudSnapshot }
      }
      return { ok: true, status: 200, json: async () => ({ success: true }) }
    }))

    const restored = await service.restoreFromServer()
    expect(restored).toBe(1)

    const meta = await service.loadSessionMeta(sessionId)
    expect(meta?.pinned).toBe(true)
    expect(meta?.tags).toEqual(['祛湿'])
    expect(meta?.title).toBe('云端空置顶会话')
    // 消息确实为空
    const msgs = await service.loadMessages(sessionId)
    expect(msgs.length).toBe(0)
  })
})
