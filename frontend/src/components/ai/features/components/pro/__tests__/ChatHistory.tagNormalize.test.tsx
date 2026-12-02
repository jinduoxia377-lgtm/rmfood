/**
 * ChatHistory 标签归一化去重回归测试（P2 修复 #3）
 *
 * 锁定：加标签时 name.trim()，去重比较也 trim + 大小写不敏感，
 * 避免「助眠」/「助眠 」/「ABC」/「abc」等变体共存。chip key 用 trim 后的稳定值。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { I18nextProvider } from 'react-i18next'
import i18n from '@/i18n'
import ChatHistory from '../ChatHistory'
import type { HistorySession } from '../ChatHistory'

beforeEach(() => {
  const htmlEl = window.HTMLElement.prototype as unknown as Record<string, unknown>
  const elProto = window.Element.prototype as unknown as Record<string, unknown>
  htmlEl.scrollIntoView = vi.fn()
  htmlEl.hasPointerCapture = vi.fn(() => false)
  htmlEl.releasePointerCapture = vi.fn()
  htmlEl.setPointerCapture = vi.fn()
  elProto.scrollIntoView = vi.fn()
})
afterEach(async () => { await i18n.changeLanguage('zh-CN') })

const now = Date.now()
const sessions: HistorySession[] = [
  // 行 b 无标签，作干净底座
  { id: 'b', title: '降尿酸代茶饮', messageCount: 5, lastMessage: '', timestamp: now - 60000, tags: [], pinned: false },
]

function renderUI() {
  return render(
    <I18nextProvider i18n={i18n}>
      <ChatHistory
        sessions={sessions}
        activeSessionId="b"
        onNewChat={vi.fn()}
        onSelectSession={vi.fn()}
        onDeleteSession={vi.fn()}
        onRenameSession={vi.fn()}
        onSetTags={vi.fn(async () => {})}
        isVisible={true}
        onToggle={vi.fn()}
      />
    </I18nextProvider>,
  )
}

async function openTagEditor(rowTitle: string) {
  const target = screen.getByText(rowTitle)
  const listItem = target.closest('[role="listitem"]') as HTMLElement
  const moreBtn = listItem.querySelector('button[aria-label="更多操作"]') as HTMLElement
  fireEvent.pointerDown(moreBtn)
  fireEvent.click(moreBtn)
  const editItem = await screen.findByText('编辑标签')
  fireEvent.click(editItem)
  await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy())
}

async function addViaInput(value: string) {
  const input = screen.getByPlaceholderText(/输入标签后回车/) as HTMLInputElement
  fireEvent.change(input, { target: { value } })
  fireEvent.keyDown(input, { key: 'Enter' })
}

/** 当前编辑器内已应用标签 chip（带 × 移除按钮）数量；queryAll 变体在 0 个时不抛错 */
const appliedChipCount = () => screen.queryAllByLabelText(/移除标签/).length

describe('ChatHistory 标签归一化去重', () => {
  it('带首尾空格的标签被 trim 后入库（chip 显示 trim 值）', async () => {
    renderUI()
    await openTagEditor('降尿酸代茶饮')
    await addViaInput('  助眠  ')
    await waitFor(() => expect(appliedChipCount()).toBe(1))
    // chip 以 trim 后的值渲染（aria-label「移除标签 助眠」，非「助眠 」）
    expect(screen.getByLabelText('移除标签 助眠')).toBeTruthy()
  })

  it('同一标签加首尾空格的变体不去重共存（「助眠」+「  助眠  」只留 1 个）', async () => {
    renderUI()
    await openTagEditor('降尿酸代茶饮')
    await addViaInput('助眠')
    await addViaInput('  助眠  ')
    await waitFor(() => expect(appliedChipCount()).toBe(1))
  })

  it('大小写变体不共存（ABC + abc 只留 1 个）', async () => {
    renderUI()
    await openTagEditor('降尿酸代茶饮')
    await addViaInput('ABC')
    await addViaInput('abc')
    await waitFor(() => expect(appliedChipCount()).toBe(1))
  })

  it('全空白输入被忽略（不产生空 chip）', async () => {
    renderUI()
    await openTagEditor('降尿酸代茶饮')
    await addViaInput('    ')
    // 无 chip 生成
    expect(appliedChipCount()).toBe(0)
  })
})
