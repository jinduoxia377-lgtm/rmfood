/**
 * P0-8 回归测试：restoreFromServer 跳过「本地已删除」的会话（删除墓碑防御）。
 *
 * 修复前：删除会话后，云端 /chat/sync/restore 返回的快照仍含该会话，restoreFromServer 无墓碑过滤，
 *          直接 saveMessages/saveSessionMeta 把已删会话复活（全删场景当场复活）。
 * 修复后：deleteMessages 记录删除墓碑（localStorage），restoreFromServer 对墓碑命中的会话 continue 跳过。
 * 后端 is_active 过滤由后端任务负责，本测试只锁前端墓碑防御。
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

// 真实 Map 后端的 storageService mock：让删除墓碑在同一 service 实例内跨调用持久
const store = vi.hoisted(() => new Map<string, unknown>())

vi.mock('../../services/storageService', () => ({
  storageService: {
    get: vi.fn((k: string) => (store.has(k) ? store.get(k) : null)),
    set: vi.fn((k: string, v: unknown) => {
      store.set(k, v)
    }),
    remove: vi.fn((k: string) => {
      store.delete(k)
    }),
  },
}))

vi.mock('../../services/chatHistoryStorage', () => ({
  chatHistoryStorage: {
    getSession: vi.fn().mockResolvedValue(null),
    saveSession: vi.fn().mockResolvedValue(undefined),
    deleteSession: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('../../services/chatService', () => ({
  ensureCsrfToken: vi.fn().mockResolvedValue('csrf'),
}))

vi.mock('@/utils/safeLogger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), log: vi.fn() },
}))

import { chatHistoryStorage } from '../../services/chatHistoryStorage'
import { ChatStorageService } from '../../capabilities/storage/ChatStorageService'

describe('P0-8 删除复活：restoreFromServer 跳过墓碑会话', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    store.clear()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('墓碑命中的会话不被恢复，其余正常恢复', async () => {
    const svc = new ChatStorageService()
    // 本地已删除 deleted-1 → 记录墓碑
    svc.recordDeletedSession('deleted-1')

    // 云端快照仍含 deleted-1（未清理）+ kept-1
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          success: true,
          sessions: [
            { id: 'deleted-1', title: '已删会话', messages: [{ id: 'm1', role: 'user', content: 'x', timestamp: 1 }] },
            { id: 'kept-1', title: '保留会话', messages: [{ id: 'm2', role: 'user', content: 'y', timestamp: 2 }] },
          ],
        }),
      }),
    )

    const restored = await svc.restoreFromServer()

    // 只有 kept-1 被恢复
    expect(restored).toBe(1)
    // deleted-1 绝不被写回
    expect(chatHistoryStorage.saveSession).not.toHaveBeenCalledWith(
      expect.objectContaining({ id: 'deleted-1' }),
    )
    // kept-1 正常写回
    expect(chatHistoryStorage.saveSession).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'kept-1' }),
    )
  })

  it('无墓碑时所有会话照常恢复（不误杀）', async () => {
    const svc = new ChatStorageService()
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          success: true,
          sessions: [
            { id: 'a', title: 'A', messages: [{ id: 'ma', role: 'user', content: 'a', timestamp: 1 }] },
            { id: 'b', title: 'B', messages: [{ id: 'mb', role: 'user', content: 'b', timestamp: 2 }] },
          ],
        }),
      }),
    )
    const restored = await svc.restoreFromServer()
    expect(restored).toBe(2)
    expect(chatHistoryStorage.saveSession).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }))
    expect(chatHistoryStorage.saveSession).toHaveBeenCalledWith(expect.objectContaining({ id: 'b' }))
  })
})
