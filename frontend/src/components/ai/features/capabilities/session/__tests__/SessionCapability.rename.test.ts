/**
 * SessionCapability.renameSession 云同步回归测试（P2 修复 #1）
 *
 * 锁定：renameSession 末尾必须调 chatStorageService.syncToServer(sessionId)，
 * 与 pinSession/setSessionTags 的快照双写对齐。此前 rename 只做关系端点
 * chatApi.updateSession 双写、漏了 /chat/sync 快照 → 空会话重命名后跨设备不持久。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../../storage/ChatStorageService', () => ({
  chatStorageService: {
    loadSessionMeta: vi.fn(),
    saveSessionMeta: vi.fn(),
    syncToServer: vi.fn(),
  },
}))
vi.mock('@/api/chat', () => ({ chatApi: { updateSession: vi.fn(async () => {}) } }))

import { sessionCapability } from '../SessionCapability'
import { chatStorageService } from '../../storage/ChatStorageService'
import { chatApi } from '@/api/chat'

const mockedStorage = vi.mocked(chatStorageService)
const mockedChatApi = vi.mocked(chatApi)

describe('SessionCapability.renameSession 云同步', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedStorage.syncToServer.mockResolvedValue(undefined)
  })

  it('重命名后调用 syncToServer（对齐 pin/tags 快照双写）', async () => {
    mockedStorage.loadSessionMeta.mockResolvedValue({
      title: '旧标题',
      tags: ['助眠'],
      pinned: false,
      createdAt: 1,
      updatedAt: 2,
      messageCount: 3,
    } as never)

    await sessionCapability.renameSession('sess-1', '新标题')

    expect(mockedStorage.saveSessionMeta).toHaveBeenCalledWith(
      'sess-1',
      expect.objectContaining({ title: '新标题' }),
    )
    // 关系端点双写（已存在云会话的标题更新）
    expect(mockedChatApi.updateSession).toHaveBeenCalledWith('sess-1', { title: '新标题' })
    // P2 关键断言：快照同步必须触发（空会话跨设备持久化靠它）
    expect(mockedStorage.syncToServer).toHaveBeenCalledWith('sess-1')
  })

  it('syncToServer 抛错不阻塞重命名（best-effort，本地已改）', async () => {
    mockedStorage.loadSessionMeta.mockResolvedValue({
      title: '旧',
      tags: [],
      pinned: false,
      createdAt: 0,
      updatedAt: 0,
      messageCount: 0,
    } as never)
    mockedStorage.syncToServer.mockRejectedValue(new Error('network down'))

    // 不应抛出（对齐 pin/tags 的 try/catch 兜底）
    await expect(sessionCapability.renameSession('sess-2', '新')).resolves.toBeUndefined()
    expect(mockedStorage.saveSessionMeta).toHaveBeenCalled()
  })

  it('会话元数据不存在时（loadSessionMeta 返回 null）不触发同步', async () => {
    mockedStorage.loadSessionMeta.mockResolvedValue(null as never)

    await sessionCapability.renameSession('sess-missing', 'x')

    expect(mockedStorage.saveSessionMeta).not.toHaveBeenCalled()
    expect(mockedStorage.syncToServer).not.toHaveBeenCalled()
  })
})
