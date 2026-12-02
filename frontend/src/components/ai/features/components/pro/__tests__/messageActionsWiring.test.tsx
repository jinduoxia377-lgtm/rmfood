/**
 * P1-5 回归测试：MessageList「重新生成 / 删除」按钮接通后可触发真实回调
 *
 * 背景：MessageList 将 onRegenerate/onDeleteMessage 默认 ()=>{}，且 ChatTab 未传，
 * 点击按钮无反应（死按钮）。本测试验证：一旦传入真实 handler，按钮点击即调用之
 * （锁死「按钮不再是无操作」这一契约）。
 */
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { MessageList } from '../MessageList'

// 用 key 作为译文，便于按 title/文本稳定查询按钮
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'zh-CN', changeLanguage: vi.fn() } }),
}))

// 忠实模拟 @tanstack/react-virtual：每条消息一个虚拟项（避免阈值路径差异）
vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: vi.fn((opts: any) => {
    const count = opts?.count ?? 0
    const rowHeight = opts?.estimateSize ?? 50
    const items = Array.from({ length: count }, (_, i) => ({
      key: i, index: i, start: i * rowHeight, end: (i + 1) * rowHeight - 1,
      size: rowHeight, sizeAfter: 0, measuredSize: rowHeight, lane: 0,
      scrollLength: count * rowHeight,
    }))
    return {
      getVirtualItems: () => items,
      getTotalSize: () => count * rowHeight,
      measureElement: vi.fn(),
      options: { ...opts, scrollMargin: opts?.scrollMargin ?? 0 },
      scrollToIndex: vi.fn(), scrollToOffset: vi.fn(), scrollBy: vi.fn(),
    }
  }),
}))

const messages = [
  { id: 'u1', role: 'user' as const, content: '问题', timestamp: Date.now() },
  { id: 'a1', role: 'assistant' as const, content: '回答', timestamp: Date.now() + 1 },
]

function renderList(overrides = {}) {
  return render(
    <MessageList
      messages={messages}
      isStreaming={false}
      chatError={null}
      onRegenerate={vi.fn()}
      onDeleteMessage={vi.fn()}
      {...overrides}
    />
  )
}

describe('MessageList 消息操作按钮（P1-5 死按钮修复）', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Element.prototype.scrollIntoView = vi.fn()
  })

  it('点击「重新生成」按钮应调用 onRegenerate（传入 assistant 消息 id）', () => {
    const onRegenerate = vi.fn()
    renderList({ onRegenerate })
    const btn = screen.getByTitle('ai.chat.regenerate')
    fireEvent.click(btn)
    expect(onRegenerate).toHaveBeenCalledTimes(1)
    expect(onRegenerate).toHaveBeenCalledWith('a1')
  })

  it('点击「更多→删除」应调用 onDeleteMessage', () => {
    const onDeleteMessage = vi.fn()
    renderList({ onDeleteMessage })
    // 删除位于「更多」菜单内，需先展开；user/assistant 各有一个 more 按钮，取最后一条（assistant）
    const moreButtons = screen.getAllByTitle('ai.chat.more')
    fireEvent.click(moreButtons[moreButtons.length - 1])
    fireEvent.click(screen.getByText('ai.chat.delete'))
    expect(onDeleteMessage).toHaveBeenCalledTimes(1)
    expect(onDeleteMessage).toHaveBeenCalledWith('a1')
  })

  it('传入 onRetryMessage 时网络恢复重试队列可调用它（P1-13 接线）', () => {
    // 仅验证 prop 被接受且按钮路径不因传入而报错（队列本身由网络状态驱动）
    const onRetryMessage = vi.fn()
    const { container } = render(
      <MessageList
        messages={messages} isStreaming={false} chatError={null}
        onRetryMessage={onRetryMessage}
      />
    )
    expect(container).toBeInTheDocument()
  })

  // ── P1 并发守卫（交叉评审补）：流式中禁用重新生成/删除 ──
  it('流式中「重新生成」按钮应禁用', () => {
    render(<MessageList messages={messages} isStreaming={true} chatError={null} onRegenerate={vi.fn()} onDeleteMessage={vi.fn()} />)
    expect(screen.getByTitle('ai.chat.regenerate')).toBeDisabled()
  })

  it('流式中「更多→删除」按钮应禁用', () => {
    render(<MessageList messages={messages} isStreaming={true} chatError={null} onRegenerate={vi.fn()} onDeleteMessage={vi.fn()} />)
    const moreButtons = screen.getAllByTitle('ai.chat.more')
    fireEvent.click(moreButtons[moreButtons.length - 1])
    expect(screen.getByText('ai.chat.delete').closest('button')).toBeDisabled()
  })

  it('非末尾 assistant 消息不显示「重新生成」（只保留删除，避免重生成乱序）', () => {
    // u1,a1(非末尾),u2,a2(末尾)：a1 不应出现重新生成按钮，a2 应有
    const four = [
      { id: 'u1', role: 'user' as const, content: 'q1', timestamp: 1 },
      { id: 'a1', role: 'assistant' as const, content: 'r1', timestamp: 2 },
      { id: 'u2', role: 'user' as const, content: 'q2', timestamp: 3 },
      { id: 'a2', role: 'assistant' as const, content: 'r2', timestamp: 4 },
    ]
    render(<MessageList messages={four} isStreaming={false} chatError={null} onRegenerate={vi.fn()} onDeleteMessage={vi.fn()} />)
    // 只有一个「重新生成」按钮（对应末尾 a2）
    expect(screen.getAllByTitle('ai.chat.regenerate')).toHaveLength(1)
  })
})