/**
 * P0-7 回归测试：详情面板/消息高亮等 5 个 context 状态不再被冻结。
 *
 * 修复前：ChatStateProvider 的 detailsCall/detailsOpen/showKBPanel/searchQuery/highlightedMessageId
 *          五个 useState 无 setter（只解构了值），context 恒为初值；ChatTab 的 onDetailsMessage 只更新
 *          本地镜像，同步 effect 依赖恒 null 的 context 值 → 详情面板成死 UI。
 * 修复后：补齐 setter 并经 context 暴露；ChatTab 直接读写 context。
 * 本测试通过 context setter 驱动（等价于 MessageBubble→onDetails 触发链的终点），
 * 断言 DetailsPanel 真正渲染 —— 锁死「setter 存在且能驱动 ChatTab UI」。
 */
import '@testing-library/jest-dom'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ChatTab } from '../../ChatTab'
import { ChatStateProvider } from '../../ChatStateProvider'
import { useChatState } from '../../ChatStateContext'

vi.mock('@/components/ai/features/services/chatService', () => ({
  chatService: {
    sendMessage: vi.fn(),
    sendMessageStream: vi.fn(),
    clearAuthToken: vi.fn(),
    closeAllPendingRequests: vi.fn(),
    retryLastMessage: vi.fn(),
    getStateMachine: vi.fn(() => ({ addStateListener: () => () => {} })),
  },
}))
vi.mock('@/components/ai/features/services/eventBus', () => ({
  eventBus: { emit: vi.fn(), subscribe: vi.fn(() => vi.fn()) },
}))
vi.mock('@/components/ai/features/services/storageService', () => ({
  storageService: { get: vi.fn(() => null), set: vi.fn(), remove: vi.fn() },
}))
vi.mock('@/components/ai/features/capabilities/storage/ChatStorageService', () => ({
  chatStorageService: {
    saveMessages: vi.fn().mockResolvedValue(undefined),
    deleteMessages: vi.fn().mockResolvedValue(undefined),
  },
}))
vi.mock('@/api/modelClient', () => ({
  ModelClient: { getModelStatus: vi.fn().mockResolvedValue({ data: { available: true, models: ['default'] } }) },
}))
vi.mock('@/api/ai', () => ({ aiApi: { chat: vi.fn() } }))
vi.mock('@/api/client', () => ({
  default: { post: vi.fn().mockResolvedValue({ data: {} }), get: vi.fn().mockResolvedValue({ data: {} }) },
}))
vi.mock('@/utils/safeLogger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), log: vi.fn() },
}))

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })

/** 探针：调用 context 暴露的详情 setter（等价 onDetailsMessage 触发链终点） */
function DetailsProbe() {
  const { setDetailsCall, setDetailsOpen } = useChatState()
  return (
    <button
      data-testid="details-probe"
      onClick={() => {
        setDetailsCall({
          id: 'test-call-1',
          name: 'assistant_analysis',
          args: { foo: 'bar' },
          status: 'completed',
        })
        setDetailsOpen(true)
      }}
    >
      open-details
    </button>
  )
}

describe('P0-7 冻结状态修复：详情面板可达', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('context 暴露 5 个 setter（修复前为 undefined）', () => {
    let captured: Record<string, unknown> = {}
    function Capture() {
      const ctx = useChatState()
      captured = {
        setDetailsCall: ctx.setDetailsCall,
        setDetailsOpen: ctx.setDetailsOpen,
        setShowKBPanel: ctx.setShowKBPanel,
        setSearchQuery: ctx.setSearchQuery,
        setHighlightedMessageId: ctx.setHighlightedMessageId,
      }
      return null
    }
    render(
      <QueryClientProvider client={queryClient}>
        <ChatStateProvider>
          <Capture />
        </ChatStateProvider>
      </QueryClientProvider>,
    )
    expect(typeof captured.setDetailsCall).toBe('function')
    expect(typeof captured.setDetailsOpen).toBe('function')
    expect(typeof captured.setShowKBPanel).toBe('function')
    expect(typeof captured.setSearchQuery).toBe('function')
    expect(typeof captured.setHighlightedMessageId).toBe('function')
  })

  it('onDetails 触发链终点（setDetailsCall+setDetailsOpen）驱动 ChatTab 渲染 DetailsPanel', async () => {
    render(
      <QueryClientProvider client={queryClient}>
        <ChatStateProvider>
          <ChatTab />
          <DetailsProbe />
        </ChatStateProvider>
      </QueryClientProvider>,
    )

    // 修复前：点击只更新 ChatTab 本地镜像，context detailsOpen/detailsCall 恒初值 → DetailsPanel 永不出现
    fireEvent.click(screen.getByTestId('details-probe'))

    // 修复后：context 状态真更新 → DetailsPanel 渲染出 selectedCall.id
    await waitFor(() => {
      expect(screen.getByText(/test-call-1/)).toBeInTheDocument()
    })
  })
})
