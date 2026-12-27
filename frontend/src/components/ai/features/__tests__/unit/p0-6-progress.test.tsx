/**
 * P0-6 回归测试：流式进度条不得用「时间兜底假进度」压制后端真进度。
 *
 * 当前契约（见 useChatMessages.ts）：
 * - 进度条在 streamStatus==='active' 期间打开（resetStreamProgress / sendMessage 开头），done/error 后关闭；
 * - 只有后端真实进度（type=progress SSE 事件 → applyProgress(..., isRealProgress=true)）写入
 *   realProgressRef，作为时间兜底的硬上限：有真进度时兜底不得越过它；
 * - 本地预处理阶段（handleSendMessage 的 setStreamProgress(5/10/20)）不写 realProgressRef，
 *   不得把兜底上限锁死在 5/10/20；
 * - 完全无真进度时，兜底按时间缓慢爬升，封顶 85（留 15% 给后端 done 事件）；
 * - 进度只进不退。
 */
import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, beforeEach, afterEach, vi, Mock } from 'vitest'
import { useChatMessages } from '../../hooks/useChatMessages'
import { chatService } from '../../services/chatService'

vi.mock('../../services/chatService', () => ({
  chatService: {
    sendMessage: vi.fn(),
    sendMessageStream: vi.fn(),
    clearAuthToken: vi.fn(),
    closeAllPendingRequests: vi.fn(),
    abortCurrentStream: vi.fn(),
    retryLastMessage: vi.fn(),
    getStateMachine: () => ({ addStateListener: () => () => {}, transition: vi.fn() }),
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

/** 冲刷 promise 链（微任务），不依赖真实时钟：让流式生成器分片被消费 */
async function flushMicrotasks(times = 30) {
  for (let i = 0; i < times; i++) await Promise.resolve()
}

/** 构造「先吐若干分片、随后悬挂」的 SSE 流；返回释放函数（用于清理悬挂 promise） */
function hangingStream(chunks: Array<Record<string, unknown>>) {
  let release: () => void = () => {}
  ;(chatService.sendMessageStream as Mock).mockImplementation(async function* () {
    for (const chunk of chunks) yield chunk
    await new Promise<void>(resolve => { release = resolve })
  })
  return () => release()
}

/** 发起一次 sendMessage 并等待首个分片被消费 */
async function startSend() {
  const { result } = renderHook(() => useChatMessages())
  let sendPromise: Promise<void> = Promise.resolve()
  act(() => { sendPromise = result.current.sendMessage('你好') })
  await act(async () => { await flushMicrotasks() })
  return {
    result,
    done: async () => { await act(async () => { await sendPromise }) },
  }
}

describe('P0-6 流式进度条：真进度优先，时间兜底不覆盖', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('后端上报真进度 5% 后，时间兜底定时器不把进度顶到 85%', async () => {
    const release = hangingStream([
      { done: false, content: '部分', progress: { percent: 5, stage: 'generating' } },
    ])
    const { result, done } = await startSend()

    expect(result.current.streamProgress).toBe(5)
    // 进度条处于打开态（时间兜底定时器确实在跑），否则本用例退化为「定时器没启动」的空断言
    expect(result.current.streamStatus).toBe('active')

    // 时间推进 31s（无真进度时定时器 target 会到 85）；兜底上限=真进度 5，不得越过
    await act(async () => { await vi.advanceTimersByTimeAsync(31_000) })
    expect(result.current.streamProgress).toBe(5)

    release()
    await done()
  })

  it('后端真进度 40% 时，时间兜底只在其下平滑，不越过 40%', async () => {
    const release = hangingStream([
      { done: false, content: '部分', progress: { percent: 40, stage: 'llm_start' } },
    ])
    const { result, done } = await startSend()

    expect(result.current.streamProgress).toBe(40)
    await act(async () => { await vi.advanceTimersByTimeAsync(31_000) })
    // 兜底上限=真进度 40，最终不得越过 40
    expect(result.current.streamProgress).toBe(40)

    release()
    await done()
  })

  it('完全无后端进度时，时间兜底仍缓慢爬升并封顶 85（保留兜底能力）', async () => {
    const { result } = renderHook(() => useChatMessages())
    // 打开进度条（与 handleSendMessage 一致：预处理开始即 reset）
    act(() => { result.current.resetStreamProgress() })

    // 不注入任何后端 progress → realProgressRef=0 → cap=85，按时间阶梯爬升
    await act(async () => { await vi.advanceTimersByTimeAsync(5_000) })
    expect(result.current.streamProgress).toBe(25)
    await act(async () => { await vi.advanceTimersByTimeAsync(6_000) })
    expect(result.current.streamProgress).toBe(45)
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
    expect(result.current.streamProgress).toBe(70)
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
    expect(result.current.streamProgress).toBe(85)

    // 再推进 60s：兜底封顶 85，不得把进度条顶满（留 15% 给后端 done）
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000) })
    expect(result.current.streamProgress).toBe(85)
  })

  it('进度 100（done）后保持 100，时间兜底不回退', async () => {
    const { result } = renderHook(() => useChatMessages())
    act(() => { result.current.resetStreamProgress() })
    act(() => {
      result.current.setStreamProgress(100, 'done')
    })
    expect(result.current.streamProgress).toBe(100)
    await act(async () => { await vi.advanceTimersByTimeAsync(5_000) })
    expect(result.current.streamProgress).toBe(100)
  })
})
