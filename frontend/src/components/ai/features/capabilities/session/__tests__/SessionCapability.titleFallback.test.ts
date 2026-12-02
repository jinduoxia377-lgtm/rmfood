/**
 * SessionCapability — 会话标题兜底回归测试（P1-1 裸 id 泄漏 + P1-2 硬编码中文）
 *
 * 锁定：
 * 1. createSession 无 title → 默认标题走 i18n「新对话」，不再硬编码中文 / 裸露 id。
 * 2. fork 无 options.title → 兜底标题继承父标题（"父标题（分支）"），不再用 childId 尾巴裸露 id。
 * 3. 两者在 en-US 语言环境下也不显示中文（i18n 生效）。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../../storage/ChatStorageService', () => ({
  chatStorageService: {
    loadMessages: vi.fn(),
    saveMessages: vi.fn(),
    loadSessionMeta: vi.fn(),
    saveSessionMeta: vi.fn(),
    syncToServer: vi.fn(),
  },
}))
vi.mock('@/api/chat', () => ({ chatApi: { updateSession: vi.fn(async () => {}) } }))

import { sessionCapability } from '../SessionCapability'
import { chatStorageService } from '../../storage/ChatStorageService'
import i18n from '@/i18n'

const mockedStorage = vi.mocked(chatStorageService)

describe('SessionCapability — 标题兜底（i18n / 无裸 id）', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedStorage.saveMessages.mockResolvedValue(undefined)
    mockedStorage.saveSessionMeta.mockResolvedValue(undefined)
    mockedStorage.syncToServer.mockResolvedValue(undefined)
  })

  it('createSession 无 title → 默认标题为 i18n「新对话」，不含 id', async () => {
    const id = await sessionCapability.createSession()
    expect(mockedStorage.saveSessionMeta).toHaveBeenCalledWith(
      id,
      expect.objectContaining({ title: i18n.t('ai.chat.history.newConversation') }),
    )
    // 不裸露 id 尾巴
    const arg = mockedStorage.saveSessionMeta.mock.calls[0][1]
    expect(arg.title).not.toContain(id.slice(-8))
    expect(arg.title).not.toContain(id.slice(-6))
  })

  it('createSession 传入 title 时使用传入值', async () => {
    await sessionCapability.createSession('自定义标题')
    expect(mockedStorage.saveSessionMeta).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ title: '自定义标题' }),
    )
  })

  it('fork 无 title → 兜底继承父标题（"父标题（分支）"），不裸露 childId', async () => {
    const parentId = 'session-parent-abc123'
    const parentMessages = [
      { id: 'pm1', role: 'user', content: '父会话消息', timestamp: 1 },
    ] as never
    mockedStorage.loadMessages.mockResolvedValue(parentMessages)
    mockedStorage.loadSessionMeta.mockResolvedValue({
      title: '父会话标题',
      tags: [],
      pinned: false,
      createdAt: 1,
      updatedAt: 2,
      messageCount: 1,
    } as never)

    const childId = await sessionCapability.fork(parentId)

    expect(mockedStorage.saveSessionMeta).toHaveBeenCalledWith(
      childId,
      expect.objectContaining({
        // forkTitle = `分支-{{title}}`，继承父标题
        title: i18n.t('ai.chat.history.forkTitle', { title: '父会话标题' }),
      }),
    )
    // 关键：不裸露 childId 尾巴
    const arg = mockedStorage.saveSessionMeta.mock.calls[0][1]
    expect(arg.title).not.toContain(childId.slice(-6))
    expect(arg.title).not.toMatch(/[a-f0-9]{6,}/i)
  })

  it('fork 父标题缺失 → 兜底用 i18n「新对话」占位，不裸露 id', async () => {
    const parentId = 'session-parent-xyz789'
    mockedStorage.loadMessages.mockResolvedValue([] as never)
    mockedStorage.loadSessionMeta.mockResolvedValue(null as never)

    const childId = await sessionCapability.fork(parentId)

    const arg = mockedStorage.saveSessionMeta.mock.calls[0][1]
    expect(arg.title).toBe(
      i18n.t('ai.chat.history.forkTitle', { title: i18n.t('ai.chat.history.newConversation') }),
    )
    expect(arg.title).not.toContain(childId.slice(-6))
  })

  it('fork 显式传入 title 时使用传入值（不覆盖）', async () => {
    mockedStorage.loadMessages.mockResolvedValue([
      { id: 'pm1', role: 'user', content: 'x', timestamp: 1 },
    ] as never)
    mockedStorage.loadSessionMeta.mockResolvedValue({
      title: '父', tags: [], pinned: false, createdAt: 0, updatedAt: 0, messageCount: 1,
    } as never)

    await sessionCapability.fork('session-p', { title: '我的分支名' })

    expect(mockedStorage.saveSessionMeta).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ title: '我的分支名' }),
    )
  })

  it('en-US 语言下 createSession 默认标题不显示中文', async () => {
    const zhTitle = i18n.t('ai.chat.history.newConversation')
    await i18n.changeLanguage('en-US')
    try {
      await sessionCapability.createSession()
      const arg = mockedStorage.saveSessionMeta.mock.calls[0][1]
      expect(arg.title).toBe(i18n.t('ai.chat.history.newConversation'))
      expect(arg.title).not.toBe(zhTitle) // 不是中文「新对话」
      expect(arg.title).not.toMatch(/[\u4e00-\u9fff]/) // 不含中文字符
    } finally {
      await i18n.changeLanguage('zh-CN')
    }
  })
})