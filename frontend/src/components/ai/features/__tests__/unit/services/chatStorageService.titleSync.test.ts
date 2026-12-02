/**
 * ChatStorageService.syncToServer — 上传 title 真源回归测试（P1-D2）
 *
 * 锁定：syncToServer 上传 title 优先读 IndexedDB 会话 meta 真值，
 * localStorage 列表仅作兜底。此前上传读 localStorage（可能是 rename 前旧值/裸切片），
 * 导致 rename→IndexedDB→sync 链路不一致，云端被 localStorage 旧值覆盖、restore 再回写造成跳变。
 *
 * 同时锁定：title 兜底不再裸露 id 尾巴（P1-1）。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ChatStorageService } from '../../../capabilities/storage/ChatStorageService'
import i18n from '@/i18n'

// Mock 底层 IndexedDB 单例（内存 Map）
const savedRecords = new Map<string, any>()
vi.mock('../../../services/chatHistoryStorage', () => ({
  chatHistoryStorage: {
    getSession: vi.fn(async (id: string) => {
      const rec = savedRecords.get(id)
      return rec ? JSON.parse(JSON.stringify(rec)) : null
    }),
    saveSession: vi.fn(async (session: any) => {
      savedRecords.set(session.id, JSON.parse(JSON.stringify(session)))
    }),
    getAllSessions: vi.fn(async () =>
      Array.from(savedRecords.values()).map(s => JSON.parse(JSON.stringify(s))),
    ),
  },
}))

// Mock localStorage 缓存层（可注入旧值，验证 IndexedDB 优先）
const lsStore = new Map<string, any>()
vi.mock('../../../services/storageService', () => ({
  storageService: {
    get: vi.fn((key: string) => lsStore.get(key)),
    set: vi.fn((key: string, v: any) => { lsStore.set(key, v) }),
  },
}))
vi.mock('../../../services/chatService', () => ({ ensureCsrfToken: vi.fn(async () => 'csrf') }))

const sessionId = 'session-1700000000-abc1234'

function seedLocalStorageList(title: string) {
  lsStore.set('rmfood_chat_sessions_v2', [
    { id: sessionId, title, messageCount: 2, lastMessage: '', timestamp: 1 },
  ])
}

describe('ChatStorageService.syncToServer — 上传 title 真源（P1-D2）', () => {
  let service: ChatStorageService
  let capturedBody: any

  beforeEach(() => {
    savedRecords.clear()
    lsStore.clear()
    vi.clearAllMocks()
    service = new ChatStorageService()
    capturedBody = null
    // 捕获 POST /chat/sync 的请求体
    vi.stubGlobal('fetch', vi.fn(async (_url: string, opts: any) => {
      capturedBody = JSON.parse(opts.body)
      return { ok: true, json: async () => ({ success: true }) }
    }))
  })

  it('IndexedDB meta 标题与 localStorage 旧值冲突时，上传 IndexedDB 真值', async () => {
    // IndexedDB 真源：用户 rename 后的最新标题
    await service.saveSessionMeta(sessionId, {
      title: '重命名后的新标题',
      tags: [],
      createdAt: 1,
      updatedAt: 2,
      messageCount: 2,
    })
    // localStorage 残留 rename 前的旧值/裸切片
    seedLocalStorageList('会话 abc1234')

    await service.syncToServer(sessionId)

    expect(capturedBody?.sessions?.[0]?.title).toBe('重命名后的新标题')
    expect(capturedBody.sessions[0].title).not.toBe('会话 abc1234')
  })

  it('IndexedDB 无 meta 时，回退到 localStorage 列表标题（仍不裸露 id）', async () => {
    // 不写 IndexedDB meta
    seedLocalStorageList('localStorage兜底标题')

    await service.syncToServer(sessionId)

    expect(capturedBody?.sessions?.[0]?.title).toBe('localStorage兜底标题')
  })

  it('IndexedDB 与 localStorage 均无标题时，兜底为 i18n「新对话」，不裸露 id', async () => {
    await service.syncToServer(sessionId)

    const title = capturedBody?.sessions?.[0]?.title
    expect(title).toBe(i18n.t('ai.chat.history.newConversation'))
    expect(title).not.toContain(sessionId.slice(-8))
  })
})