/**
 * P2 回归测试：240s 发送超时兜底 与 正常完成 的竞态
 *
 * 背景：useChatMessages 的 sendStatus 超时定时器（240s）此前在「流式循环结束后」才
 * clearTimeout（且在结构化解析之后），恰≈240s 时可能出现「超时错误气泡 + 真实回复」并存。
 * 修复：流收到 done 即同步置 sendSettled 并 clearTimeout，超时回调再检查 sendSettled。
 * 本文件锁定该契约：正常完成后即使定时器到期也不得注入超时错误；流真正悬挂时兜底仍生效。
 */
import { renderHook, act } from '@testing-library/react'
import '@testing-library/jest-dom'
import { describe, it, expect, beforeEach, afterEach, vi, Mock } from 'vitest'
import { useChatMessages } from '../../../hooks/useChatMessages'
import { chatService } from '../../../services/chatService'

vi.mock('../../../services/chatService', () => ({
  chatService: {
    sendMessage: vi.fn().mockResolvedValue({ content: '非流式', role: 'assistant', formulas: [], timestamp: 0 }),
    sendMessageStream: vi.fn(),
    clearAuthToken: vi.fn(),
    closeAllPendingRequests: vi.fn(),
    abortCurrentStream: vi.fn(),
    retryLastMessage: vi.fn(),
    getStateMachine: vi.fn(() => ({ addStateListener: () => () => {}, transition: vi.fn() })),
  },
}))

vi.mock('../../../services/storageService', () => ({
  storageService: { get: vi.fn(() => null), set: vi.fn(), remove: vi.fn() },
}))

vi.mock('../../../services/eventBus', () => ({
  eventBus: { emit: vi.fn(), subscribe: vi.fn(() => vi.fn()) },
}))

vi.mock('../../../capabilities/storage/ChatStorageService', () => ({
  chatStorageService: { saveMessages: vi.fn().mockResolvedValue(undefined), deleteMessages: vi.fn().mockResolvedValue(undefined) },
}))

describe('useChatMessages — 发送超时兜底与正常完成竞态（P2）', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('流式正常完成后，即使定时器到期也不应出现超时错误（不与真实回复并存）', async () => {
    vi.useFakeTimers()
    ;(chatService.sendMessageStream as Mock).mockImplementation(async function* () {
      yield { done: false, content: '完整回复' }
      yield { done: true, content: '' }
    })

    const { result } = renderHook(() => useChatMessages())

    await act(async () => {
      await result.current.sendMessage('你好')
    })

    // 流已完成：用户消息标记为 sent
    const userMsg = result.current.messages.find(m => m.role === 'user')
    expect(userMsg?.sendStatus).toBe('sent')
    // 真实回复已到达
    const assistant = result.current.messages.filter(m => m.role === 'assistant')
    expect(assistant.some(m => m.content.includes('完整回复'))).toBe(true)

    // 推进 240s（甚至更久）：不得追加「发送超时」错误气泡
    act(() => { vi.advanceTimersByTime(240_000) })

    const timeoutBubble = result.current.messages.find(
      m => m.role === 'assistant' && typeof m.error === 'string' && m.error.includes('超时')
    )
    expect(timeoutBubble).toBeUndefined()
    // 用户消息保持 sent，未被超时兜底改写为 failed
    expect(result.current.messages.find(m => m.role === 'user')?.sendStatus).toBe('sent')
  })

  it('流真正悬挂超过 240s 时，超时兜底仍应触发（sendStatus→failed + 超时气泡）', async () => {
    vi.useFakeTimers()
    let releaseStream: () => void = () => {}
    ;(chatService.sendMessageStream as Mock).mockImplementation(async function* () {
      yield { done: false, content: '部分' }
      // 模拟网络悬挂：永不 done，直到测试释放
      await new Promise<void>(resolve => { releaseStream = resolve })
    })

    const { result } = renderHook(() => useChatMessages())

    let sendPromise: Promise<void> = Promise.resolve()
    act(() => { sendPromise = result.current.sendMessage('你好') })

    // 推进 240s，触发超时兜底
    await act(async () => { await vi.advanceTimersByTimeAsync(240_000) })

    const userMsg = result.current.messages.find(m => m.role === 'user')
    expect(userMsg?.sendStatus).toBe('failed')
    const timeoutBubble = result.current.messages.find(
      m => m.role === 'assistant' && typeof m.error === 'string' && m.error.includes('超时')
    )
    expect(timeoutBubble).toBeDefined()

    // 清理：释放挂起的流，让 sendMessage 落定，避免悬挂 promise 泄漏到下一用例
    releaseStream()
    await act(async () => { await sendPromise })
  })

  it('流式进行中并发 sendMessage 应早退，不再起第二路流（P1 并发锁）', async () => {
    vi.useFakeTimers()
    let releaseFirst: () => void = () => {}
    ;(chatService.sendMessageStream as Mock).mockImplementation(async function* () {
      yield { done: false, content: '第一路' }
      // 第一路挂起，模拟流式进行中
      await new Promise<void>(resolve => { releaseFirst = resolve })
    })

    const { result } = renderHook(() => useChatMessages())

    // 发起第一路（不 await，保持流式进行中 → streamingRef=true）
    let firstSend: Promise<void> = Promise.resolve()
    act(() => { firstSend = result.current.sendMessage('第一条') })
    // 第一路已同步调用 sendMessageStream 一次
    expect(chatService.sendMessageStream).toHaveBeenCalledTimes(1)

    // 并发第二路：应被并发锁早退，不再调用 sendMessageStream
    await act(async () => { await result.current.sendMessage('第二条') })
    expect(chatService.sendMessageStream).toHaveBeenCalledTimes(1) // 仍为 1，第二路未起流

    // 清理：释放第一路，让其落定
    releaseFirst()
    await act(async () => { await firstSend })
  })
})