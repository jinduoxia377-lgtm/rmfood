/**
 * R5 回归：云端快照完整性（裁剪 + 分批 + 未同步列表）。
 *
 * 锁定修复前的静默丢会话：
 * - 单条 >256KB 的会话不再原样上传（后端会丢），而是裁剪为最近消息 + metadata.truncated；
 * - 批量同步按 ≤4MB/批多次 POST，不再把所有会话塞进一次请求；
 * - 后端 rejected 明细会落到本地「未同步列表」并广播 sync_skipped 事件。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  ChatStorageService,
  SYNC_SNAPSHOT_MAX_SESSION_BYTES,
  SYNC_SNAPSHOT_BATCH_BYTES,
} from '../../../capabilities/storage/ChatStorageService'
import type { SyncNotice } from '../../../capabilities/storage/ChatStorageService'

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

const lsStore = new Map<string, any>()
vi.mock('../../../services/storageService', () => ({
  storageService: {
    get: vi.fn((key: string) => lsStore.get(key) ?? null),
    set: vi.fn((key: string, v: any) => { lsStore.set(key, v) }),
    remove: vi.fn((key: string) => { lsStore.delete(key) }),
  },
}))
vi.mock('../../../services/chatService', () => ({ ensureCsrfToken: vi.fn(async () => 'csrf') }))

const fetchMock = vi.fn()
vi.stubGlobal('fetch', fetchMock)

async function seedSession(service: ChatStorageService, id: string, content: string) {
  await service.saveMessages(id, [
    { id: `${id}-m1`, role: 'assistant', content, timestamp: 1 },
  ] as any)
  await service.saveSessionMeta(id, {
    title: id,
    tags: [],
    createdAt: 1,
    updatedAt: Date.now(),
    messageCount: 1,
  })
}

function bytesOf(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length
}

describe('ChatStorageService — R5 云端快照完整性', () => {
  let service: ChatStorageService

  beforeEach(() => {
    savedRecords.clear()
    lsStore.clear()
    vi.clearAllMocks()
    service = new ChatStorageService()
    fetchMock.mockImplementation(async () => ({ ok: true, json: async () => ({ success: true }) }))
  })

  it('单条 >256KB 的会话裁剪后上传，并标记 metadata.truncated', async () => {
    const huge = 'x'.repeat(300 * 1024)
    await seedSession(service, 'sess-big', huge)

    await service.syncToServer('sess-big')

    const body = JSON.parse(fetchMock.mock.calls[0][1].body)
    const snapshot = body.sessions[0]
    expect(bytesOf(snapshot)).toBeLessThanOrEqual(SYNC_SNAPSHOT_MAX_SESSION_BYTES)
    expect(snapshot.truncated).toBe(true)
    expect(snapshot.metadata?.truncated).toBe(true)
    expect(snapshot.metadata?.originalMessageCount).toBe(1)
    expect(snapshot.messages).toHaveLength(1)
    expect(snapshot.messages[0].content.length).toBeLessThan(huge.length)
    expect(snapshot.messages[0].content).toContain('已截断')
    expect(service.getUnsyncedSessions()).toHaveLength(0)
  })

  it('批量同步按 ≤4MB/批拆分多次 POST，单条均 ≤256KB', async () => {
    const perSession = 'y'.repeat(200 * 1024)
    for (let i = 0; i < 25; i++) {
      await seedSession(service, `sess-${i}`, perSession)
    }

    const result = await service.syncAllToServer({ force: true })

    expect(result.synced).toBe(25)
    expect(result.batches).toBeGreaterThan(1)
    expect(fetchMock).toHaveBeenCalledTimes(result.batches)
    for (const call of fetchMock.mock.calls) {
      const body = JSON.parse(call[1].body)
      expect(bytesOf(body)).toBeLessThanOrEqual(SYNC_SNAPSHOT_BATCH_BYTES)
      expect(body.sessions.length).toBeGreaterThan(0)
      for (const session of body.sessions) {
        expect(bytesOf(session)).toBeLessThanOrEqual(SYNC_SNAPSHOT_MAX_SESSION_BYTES)
      }
    }
    expect(service.getUnsyncedSessions()).toHaveLength(0)
  })

  it('后端 rejected 明细落入本地未同步列表，并广播 sync_skipped；成功后被清空', async () => {
    const notices: SyncNotice[] = []
    service.onSyncNotice(n => notices.push(n))
    await seedSession(service, 'sess-rej', 'ok')

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        synced: 1,
        total: 1,
        rejected: [{ id: 'sess-rej', reason: 'too_large_single', bytes: 300000 }],
        rejected_count: 1,
      }),
    })
    await service.syncToServer('sess-rej')

    const unsynced = service.getUnsyncedSessions()
    expect(unsynced.map(u => u.id)).toContain('sess-rej')
    expect(unsynced[0].reason).toBe('too_large_single')
    expect(notices.some(n => n.type === 'sync_skipped')).toBe(true)

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, rejected: [], rejected_count: 0 }),
    })
    await service.syncToServer('sess-rej')
    expect(service.getUnsyncedSessions()).toHaveLength(0)
  })
})
