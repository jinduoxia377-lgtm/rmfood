/**
 * ChatHistory — 「跳到当前会话」按钮回归测试（深度开发 #6）
 *
 * 锁定：有活跃会话时头部显示定位按钮；点击滚动定位到活跃会话行；
 * 无活跃会话时不渲染该按钮。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { I18nextProvider } from 'react-i18next'
import i18n from '@/i18n'
import ChatHistory from '../ChatHistory'
import type { HistorySession } from '../ChatHistory'

beforeEach(() => {
  // jsdom 未实现 scrollIntoView（jumpToCurrent 依赖）
  ;(window.Element.prototype as unknown as Record<string, unknown>).scrollIntoView = vi.fn()
})
afterEach(async () => { await i18n.changeLanguage('zh-CN') })

const now = Date.now()
const sessions: HistorySession[] = [
  { id: 'a', title: '会话甲', messageCount: 3, lastMessage: '', timestamp: now - 60000, tags: [], pinned: false },
  { id: 'b', title: '会话乙', messageCount: 2, lastMessage: '', timestamp: now - 3600000, tags: [], pinned: false },
]

function renderUI(activeSessionId: string | null) {
  return render(
    <I18nextProvider i18n={i18n}>
      <ChatHistory
        sessions={sessions}
        activeSessionId={activeSessionId}
        onNewChat={vi.fn()}
        onSelectSession={vi.fn()}
        onDeleteSession={vi.fn()}
        onRenameSession={vi.fn()}
        isVisible={true}
        onToggle={vi.fn()}
      />
    </I18nextProvider>,
  )
}

describe('ChatHistory 跳到当前会话按钮', () => {
  it('有活跃会话时渲染定位按钮（aria-label 正确）', () => {
    renderUI('a')
    expect(screen.getByRole('button', { name: '定位到当前会话' })).toBeInTheDocument()
  })

  it('点击定位按钮滚动 + 聚焦活跃会话行', () => {
    const { container } = renderUI('b')
    const spy = vi.fn()
    // 活跃行 b 挂 scrollIntoView（jsdom 未实现）
    const rowB = container.querySelector('button[data-session-id="b"]') as HTMLElement
    expect(rowB).toBeTruthy()
    rowB.scrollIntoView = spy

    // jumpToCurrent 用 window.setTimeout(120ms) 延迟聚焦 → 用假定时器控制
    vi.useFakeTimers()
    try {
      fireEvent.click(screen.getByRole('button', { name: '定位到当前会话' }))
      expect(spy).toHaveBeenCalled()
      vi.advanceTimersByTime(150)
      expect(document.activeElement).toBe(rowB)
    } finally {
      vi.useRealTimers()
    }
  })

  it('无活跃会话时不渲染定位按钮', () => {
    renderUI(null)
    expect(screen.queryByRole('button', { name: '定位到当前会话' })).toBeNull()
  })
})
