/**
 * R6 回归测试：消息级「从此处分支」必须给用户可见反馈。
 *
 * 背景：`handleForkMessage` 旧实现 fork 成功后静默切换会话（分支点在最后一条消息时
 * 界面看起来完全没变化），失败只写 logger.error，activeSessionId 为空时直接 return。
 * 本测试锁死三条分支的反馈契约：
 * - 成功：success toast（含新分支标题）+ 自动切换会话 + 刷新历史列表
 * - 失败：error toast（含原因摘要），且 Promise 不 reject
 * - 未保存：warning toast，不调用 fork
 * 另覆盖：fork 成功但 listSessions 失败时仍按成功反馈、标题回退、原因摘要截断。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useForkMessage, summarizeForkError, FORK_ERROR_REASON_MAX } from '../useForkMessage'
import { useToastStore } from '@/stores/toastStore'
import i18n from '@/i18n'

const sessionMocks = vi.hoisted(() => ({
  fork: vi.fn(),
  listSessions: vi.fn(),
}))

vi.mock('../../capabilities/session/SessionCapability', () => ({
  sessionCapability: {
    fork: sessionMocks.fork,
    listSessions: sessionMocks.listSessions,
  },
}))

const CHILD = {
  id: 'child-1',
  title: '分支 @abc123',
  messageCount: 13,
  updatedAt: 1_700_000_000_000,
  tags: [],
  pinned: false,
  lastMessage: '',
}

function setup(activeSessionId: string | null = 'parent-1') {
  const setActiveSessionId = vi.fn()
  const setHistorySessions = vi.fn()
  const { result } = renderHook(() =>
    useForkMessage({ activeSessionId, setActiveSessionId, setHistorySessions }),
  )
  return { result, setActiveSessionId, setHistorySessions }
}

function toasts() {
  return useToastStore.getState().toasts
}

describe('useForkMessage（R6：分支反馈）', () => {
  beforeEach(() => {
    sessionMocks.fork.mockReset()
    sessionMocks.listSessions.mockReset()
    sessionMocks.listSessions.mockResolvedValue([CHILD])
    useToastStore.getState().clearAll()
    void i18n.changeLanguage('zh-CN')
  })

  afterEach(() => {
    useToastStore.getState().clearAll()
  })

  it('成功：提示「已创建分支：<新会话标题>」并自动切换到新分支', async () => {
    sessionMocks.fork.mockResolvedValue('child-1')
    const { result, setActiveSessionId, setHistorySessions } = setup('parent-1')

    await act(async () => {
      await result.current('msg-abc123')
    })

    expect(sessionMocks.fork).toHaveBeenCalledWith('parent-1', {
      boundaryMessageId: 'msg-abc123',
      title: '分支 @abc123',
    })
    // 切换 + 历史列表刷新（原有行为不回退）
    expect(setActiveSessionId).toHaveBeenCalledWith('child-1')
    expect(setHistorySessions).toHaveBeenCalledTimes(1)

    // 可见反馈：success toast 带新分支标题与「已切换」说明
    expect(toasts()).toHaveLength(1)
    expect(toasts()[0].type).toBe('success')
    expect(toasts()[0].title).toContain('已创建分支')
    expect(toasts()[0].title).toContain('分支 @abc123')
    expect(toasts()[0].message).toBe(i18n.t('ai.chat.fork.view'))
  })

  it('失败：error toast 含原因摘要，且 Promise 不 reject（无未捕获 rejection）', async () => {
    sessionMocks.fork.mockRejectedValue(new Error('后端 500：fork 端点不可用'))
    const { result, setActiveSessionId } = setup('parent-1')

    await act(async () => {
      // 若内部未 catch，这里会抛错使测试失败
      await result.current('msg-abc123')
    })

    expect(setActiveSessionId).not.toHaveBeenCalled()
    expect(toasts()).toHaveLength(1)
    expect(toasts()[0].type).toBe('error')
    expect(toasts()[0].title).toBe(i18n.t('ai.chat.fork.failed'))
    expect(toasts()[0].message).toContain('后端 500')
  })

  it('未保存会话（activeSessionId 为空）：warning toast，不调用 fork', async () => {
    const { result } = setup(null)

    await act(async () => {
      await result.current('msg-abc123')
    })

    expect(sessionMocks.fork).not.toHaveBeenCalled()
    expect(toasts()).toHaveLength(1)
    expect(toasts()[0].type).toBe('warning')
    expect(toasts()[0].message).toBe(i18n.t('ai.chat.fork.unsaved'))
  })

  it('fork 成功但 listSessions 失败：仍按成功反馈，不影响已切换的分支', async () => {
    sessionMocks.fork.mockResolvedValue('child-1')
    sessionMocks.listSessions.mockRejectedValue(new Error('list failed'))
    const { result, setActiveSessionId, setHistorySessions } = setup('parent-1')

    await act(async () => {
      await result.current('msg-abc123')
    })

    expect(setActiveSessionId).toHaveBeenCalledWith('child-1')
    expect(setHistorySessions).not.toHaveBeenCalled()
    expect(toasts()).toHaveLength(1)
    expect(toasts()[0].type).toBe('success')
    // 列表里查不到新会话时，回退用请求时传入的标题
    expect(toasts()[0].title).toContain('分支 @abc123')
  })

  it('summarizeForkError：压缩空白、超长截断、空原因回退「未知错误」', () => {
    expect(summarizeForkError(new Error('  boom\n  failed  '))).toBe('boom failed')
    expect(summarizeForkError('')).toBe(i18n.t('ai.chat.fork.unknownReason'))
    expect(summarizeForkError(undefined)).toBe(i18n.t('ai.chat.fork.unknownReason'))

    const long = summarizeForkError(new Error('x'.repeat(FORK_ERROR_REASON_MAX + 50)))
    expect(long.length).toBe(FORK_ERROR_REASON_MAX + 1)
    expect(long.endsWith('…')).toBe(true)
  })
})

/**
 * R7：成功 toast 上的「查看」必须是真的能点的动作（此前只是文案片段）。
 * 这里锁死 store 层的契约：action 存在、点击切到 childId、toast 立即移除、失败/未保存不带 action。
 */
describe('useForkMessage（R7：成功 toast 的「查看」动作）', () => {
  beforeEach(() => {
    sessionMocks.fork.mockReset()
    sessionMocks.listSessions.mockReset()
    sessionMocks.listSessions.mockResolvedValue([CHILD])
    useToastStore.getState().clearAll()
    void i18n.changeLanguage('zh-CN')
  })

  afterEach(() => {
    useToastStore.getState().clearAll()
  })

  it('成功：toast 携带可点击 action，点击切到 childId 并移除 toast', async () => {
    sessionMocks.fork.mockResolvedValue('child-1')
    const { result, setActiveSessionId } = setup('parent-1')

    await act(async () => {
      await result.current('msg-abc123')
    })

    const success = toasts()[0]
    expect(success.type).toBe('success')
    expect(success.action).toBeDefined()
    expect(success.action?.label).toBe(i18n.t('ai.chat.fork.viewAction'))
    // Radix ToastAction 要求 altText：读屏用户需要动作说明，不能只有可见文本
    expect(success.action?.altText).toBe(i18n.t('ai.chat.fork.viewActionAlt'))
    expect(typeof success.action?.onClick).toBe('function')

    // 清掉创建时那次自动切换的调用，验证点击本身也会切换
    setActiveSessionId.mockClear()
    act(() => {
      success.action?.onClick()
    })

    expect(setActiveSessionId).toHaveBeenCalledWith('child-1')
    expect(toasts()).toHaveLength(0)
  })

  it('失败：error toast 不携带 action', async () => {
    sessionMocks.fork.mockRejectedValue(new Error('fork failed'))
    const { result } = setup('parent-1')

    await act(async () => {
      await result.current('msg-abc123')
    })

    expect(toasts()).toHaveLength(1)
    expect(toasts()[0].type).toBe('error')
    expect(toasts()[0].action).toBeUndefined()
  })

  it('未保存会话：warning toast 不携带 action', async () => {
    const { result } = setup(null)

    await act(async () => {
      await result.current('msg-abc123')
    })

    expect(toasts()).toHaveLength(1)
    expect(toasts()[0].type).toBe('warning')
    expect(toasts()[0].action).toBeUndefined()
  })

  it('幂等：同一个 action 连续点击两次不抛错，toast 仍为空', async () => {
    sessionMocks.fork.mockResolvedValue('child-1')
    const { result, setActiveSessionId } = setup('parent-1')

    await act(async () => {
      await result.current('msg-abc123')
    })

    const action = toasts()[0].action
    expect(action).toBeDefined()
    setActiveSessionId.mockClear()

    expect(() => {
      act(() => {
        action?.onClick()
      })
      // 第一次点击后 toast 已移除，但 action 回调仍可安全再调用（removeToast 幂等）
      act(() => {
        action?.onClick()
      })
    }).not.toThrow()

    expect(setActiveSessionId).toHaveBeenCalledTimes(2)
    expect(setActiveSessionId).toHaveBeenNthCalledWith(1, 'child-1')
    expect(setActiveSessionId).toHaveBeenNthCalledWith(2, 'child-1')
    expect(toasts()).toHaveLength(0)
  })
})
