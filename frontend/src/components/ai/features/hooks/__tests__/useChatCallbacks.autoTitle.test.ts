/**
 * useChatCallbacks.updateSessionMetadata — 会话标题自动命名回归测试（P0 修复）
 *
 * 锁定：
 * 1. 会话标题仍是默认占位（i18n「新对话」/空）时，首条 user 消息到达后自动命名（剥 markdown + 截断 ~30）。
 * 2. 只命名一次：标题一旦是有意义内容（含用户手动 rename），后续发消息不再覆盖（不随对话跳变）。
 * 3. 自动命名同时持久化到 IndexedDB 真源（loadSessionMeta 读得到），侧栏 listSessions 可见。
 *
 * 采信底层 chatHistoryStorage（fake Map）让真实 ChatStorageService 逻辑端到端跑通，
 * 与 chatStorageService.p0.test.ts 的 mock 范式一致。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useChatCallbacks } from '../useChatCallbacks'
import { chatStorageService } from '../../capabilities/storage/ChatStorageService'
import i18n from '@/i18n'
import type { ChatMessage } from '../../types'

// Mock 底层 IndexedDB 单例（内存 Map），让真实 ChatStorageService 读写跑通
const savedRecords = new Map<string, any>()

vi.mock('../../services/chatHistoryStorage', () => ({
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
vi.mock('../../services/storageService', () => ({ storageService: {} }))
vi.mock('../../services/chatService', () => ({ ensureCsrfToken: vi.fn(async () => 'csrf') }))

// 兜底 stub fetch：updateSessionMetadata 末尾有 2s 防抖 syncToServer，避免测试环境真实网络噪声
vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({}) })))

const NEW = i18n.t('ai.chat.history.newConversation')

function seedSession(id: string, title: string) {
  // 直写底层 Map，构造 loadSessionMeta 可读的记录形状
  savedRecords.set(id, {
    id,
    title,
    messages: [],
    metadata: { tags: [], pinned: false, createdAt: 1, updatedAt: 1, messageCount: 0 },
  })
}

function createOptions(overrides = {}) {
  return {
    historySessions: [],
    setHistorySessions: vi.fn(),
    setActiveSessionId: vi.fn(),
    historyVisible: false,
    setHistoryVisible: vi.fn(),
    clearMessages: vi.fn(),
    clearAllFormulas: vi.fn(),
    clearMultiTurnDialogue: vi.fn(),
    messages: [] as ChatMessage[],
    setMessages: vi.fn(),
    activeSessionId: 's1' as string | null,
    ...overrides,
  }
}

describe('useChatCallbacks — 会话标题自动命名（P0）', () => {
  beforeEach(() => {
    savedRecords.clear()
    vi.clearAllMocks()
  })

  it('默认占位标题 + 首条 user 消息 → 自动命名为首条消息内容（剥 markdown、截断）', async () => {
    seedSession('s1', NEW)
    const options = createOptions()
    const { result } = renderHook(() => useChatCallbacks(options))

    const msgs: ChatMessage[] = [
      { id: 'm1', role: 'user', content: '### 助眠配方\n**红枣**与酸枣仁', timestamp: 1 },
      { id: 'm2', role: 'assistant', content: '好的', timestamp: 2 },
    ]
    await act(async () => { await result.current.updateSessionMetadata('s1', msgs) })

    // IndexedDB 真源已变成精炼标题（剥 markdown 后"助眠"命中主题词典 → ≤5 字）
    const meta = await chatStorageService.loadSessionMeta('s1')
    expect(meta?.title).toBe('失眠调理')

    // React 态也即时反映新标题
    const updater = options.setHistorySessions.mock.calls
      .map(c => c[0]).find(fn => typeof fn === 'function')
    expect(updater).toBeTruthy()
    const next = updater([{ id: 's1', title: NEW, messageCount: 0, lastMessage: '', timestamp: 0, tags: [], pinned: false }])
    expect(next[0].title).toBe('失眠调理')
  })

  it('只命名一次：标题已是有意义内容（用户手动 rename）后，后续消息不再覆盖', async () => {
    // 用户手动 rename 成与首条消息完全不同的稳定标题
    seedSession('s2', '我的助眠专题')
    const options = createOptions({ activeSessionId: 's2' })
    const { result } = renderHook(() => useChatCallbacks(options))

    // 首条 user 消息内容与当前标题差异很大，若误覆盖会跳变成消息内容
    const msgs: ChatMessage[] = [
      { id: 'm1', role: 'user', content: '完全不同的新问题关于降尿酸', timestamp: 1 },
    ]
    await act(async () => { await result.current.updateSessionMetadata('s2', msgs) })

    const meta = await chatStorageService.loadSessionMeta('s2')
    // 标题保持用户设定的稳定值，未被消息内容覆盖
    expect(meta?.title).toBe('我的助眠专题')
  })

  it('已自动命名的会话再次发消息，标题稳定不跳变', async () => {
    seedSession('s3', NEW)
    const options = createOptions({ activeSessionId: 's3' })
    const { result } = renderHook(() => useChatCallbacks(options))

    // 改进后命名走 extractSessionTitleFromMessages：取实质句并做主题映射（"助眠"→"失眠调理"，≤5 字）。
    const first: ChatMessage[] = [{ id: 'm1', role: 'user', content: '帮我设计一个助眠配方', timestamp: 1 }]
    await act(async () => { await result.current.updateSessionMetadata('s3', first) })
    const afterFirst = (await chatStorageService.loadSessionMeta('s3'))?.title
    expect(afterFirst).toBe('失眠调理')

    // 追加一轮（首条 user 消息不变，末条变化）——标题应保持首次命名（不跳变）
    const second: ChatMessage[] = [
      ...first,
      { id: 'm2', role: 'assistant', content: '这是配方', timestamp: 2 },
      { id: 'm3', role: 'user', content: '换个完全不同的话题', timestamp: 3 },
    ]
    await act(async () => { await result.current.updateSessionMetadata('s3', second) })
    const afterSecond = (await chatStorageService.loadSessionMeta('s3'))?.title
    expect(afterSecond).toBe('失眠调理')
  })

  it('标题硬上限 ≤5 字（长句兜底语义截断）', async () => {
    seedSession('s4', NEW)
    const options = createOptions({ activeSessionId: 's4' })
    const { result } = renderHook(() => useChatCallbacks(options))

    const long = '这是一个非常长的用户提问内容远远超过三十个字的限制用来验证截断逻辑是否生效正确'
    const msgs: ChatMessage[] = [{ id: 'm1', role: 'user', content: long, timestamp: 1 }]
    await act(async () => { await result.current.updateSessionMetadata('s4', msgs) })

    const meta = await chatStorageService.loadSessionMeta('s4')
    expect(meta?.title.length).toBeLessThanOrEqual(5)
    expect(meta?.title).toBe('这是一个非')
  })

  it('没有 user 消息（纯 assistant/system）时不自动命名', async () => {
    seedSession('s5', NEW)
    const options = createOptions({ activeSessionId: 's5' })
    const { result } = renderHook(() => useChatCallbacks(options))

    const msgs: ChatMessage[] = [{ id: 'm1', role: 'assistant', content: '主动问候', timestamp: 1 }]
    await act(async () => { await result.current.updateSessionMetadata('s5', msgs) })

    const meta = await chatStorageService.loadSessionMeta('s5')
    expect(meta?.title).toBe(NEW)
  })
})