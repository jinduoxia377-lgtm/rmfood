/**
 * P0-6 回归测试：流式进度条不得用「时间兜底假进度」压制后端真进度。
 *
 * 修复前：时间兜底定时器 `setStreamProgressState(prev => Math.max(prev, target))` 独立爬升到 90，
 *          与 applyProgress 的 `Math.max(prev, p)` 合并后，时间假进度（快速到 60/85/90）会压住后端
 *          慢速上报的真进度（如 5%），进度条造假。
 * 修复后：applyProgress 记录真实进度峰值 realProgressRef；时间兜底以真进度为硬上限
 *          （有真进度时 cap=real，不覆盖；完全无真进度时 cap=90 保留兜底爬升）。
 */
import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { useChatMessages } from '../../hooks/useChatMessages'

// 捕获 chatService 状态机监听器，测试里用它把 isStreaming 置真（定时器 effect 依赖 isStreaming）
const state = vi.hoisted(() => ({
  listener: null as null | ((from: string, to: string) => void),
}))

vi.mock('../../services/chatService', () => ({
  chatService: {
    sendMessage: vi.fn(),
    sendMessageStream: vi.fn(),
    clearAuthToken: vi.fn(),
    closeAllPendingRequests: vi.fn(),
    abortCurrentStream: vi.fn(),
    retryLastMessage: vi.fn(),
    getStateMachine: () => ({
      addStateListener: (l: (from: string, to: string) => void) => {
        state.listener = l
        return () => {}
      },
    }),
  },
}))

vi.mock('../../services/storageService', () => ({
  storageService: { get: vi.fn(() => null), set: vi.fn(), remove: vi.fn() },
}))

vi.mock('../../services/eventBus', () => ({
  eventBus: { emit: vi.fn(), subscribe: vi.fn(() => vi.fn()) },
}))

vi.mock('../../capabilities/storage/ChatStorageService', () => ({
  chatStorageService: {
    saveMessages: vi.fn().mockResolvedValue(undefined),
    deleteMessages: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/utils/safeLogger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), log: vi.fn() },
}))

/** 经状态机监听器把 isStreaming 置为真（ChatState.Streaming = 'streaming'） */
function goStreaming() {
  act(() => {
    state.listener?.('idle', 'streaming')
  })
}

describe('P0-6 流式进度条：真进度优先，时间兜底不覆盖', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('后端上报真进度 5% 后，时间兜底定时器不把进度顶到 90%', () => {
    const { result } = renderHook(() => useChatMessages())
    goStreaming()

    // 后端上报真进度 5%
    act(() => {
      result.current.setStreamProgress(5, 'generating')
    })
    expect(result.current.streamProgress).toBe(5)

    // 时间推进 31s（定时器 target 会到 90）；修复前会覆盖成 90，修复后应守住真进度 5
    act(() => {
      vi.advanceTimersByTime(31000)
    })
    expect(result.current.streamProgress).toBe(5)
  })

  it('后端真进度 40% 时，时间兜底只在其下平滑，不越过 40%', () => {
    const { result } = renderHook(() => useChatMessages())
    goStreaming()

    act(() => {
      result.current.setStreamProgress(40, 'llm_start')
    })
    act(() => {
      vi.advanceTimersByTime(31000)
    })
    // 兜底上限=真进度 40，最终不得越过 40
    expect(result.current.streamProgress).toBe(40)
  })

  it('完全无后端进度时，时间兜底仍缓慢爬升到 90（保留兜底能力）', () => {
    const { result } = renderHook(() => useChatMessages())
    goStreaming()

    // 不调用 setStreamProgress（后端不发 progress）→ realProgressRef=0 → cap=90
    act(() => {
      vi.advanceTimersByTime(31000)
    })
    expect(result.current.streamProgress).toBe(90)
  })

  it('真进度 100（done）后保持 100，时间兜底不回退', () => {
    const { result } = renderHook(() => useChatMessages())
    goStreaming()

    act(() => {
      result.current.setStreamProgress(100, 'done')
    })
    act(() => {
      vi.advanceTimersByTime(5000)
    })
    expect(result.current.streamProgress).toBe(100)
  })
})
