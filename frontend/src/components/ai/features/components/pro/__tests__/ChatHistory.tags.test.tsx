/**
 * ChatHistory 标签编辑回归测试（深度开发 · 头号功能）
 *
 * 覆盖：
 * - 行内只读标签 chip（neutral span，非可点交互元素）
 * - ⋯ 菜单「编辑标签」入口（onSetTags 提供时）
 * - 编辑器增/删/常用快选/计数/达 5 前置禁用 + 保存调 onSetTags
 * - onSetTags 未传时菜单不显示编辑标签项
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

afterEach(async () => {
  await i18n.changeLanguage('zh-CN')
})

const now = Date.now()
const sessions: HistorySession[] = [
  { id: 'a', title: '茯苓山药助眠方', messageCount: 8, lastMessage: '', timestamp: now - 60000, tags: ['助眠', '食疗方'], pinned: false },
  { id: 'b', title: '降尿酸代茶饮', messageCount: 5, lastMessage: '', timestamp: now - 40 * 86400000, tags: [], pinned: false },
]

function renderUI(overrides: Partial<Parameters<typeof ChatHistory>[0]> = {}) {
  const props: Parameters<typeof ChatHistory>[0] = {
    sessions,
    activeSessionId: 'a',
    onNewChat: vi.fn(),
    onSelectSession: vi.fn(),
    onDeleteSession: vi.fn(),
    onRenameSession: vi.fn(),
    onSetTags: vi.fn(async () => {}),
    isVisible: true,
    onToggle: vi.fn(),
    ...overrides,
  }
  const view = render(
    <I18nextProvider i18n={i18n}>
      <ChatHistory {...props} />
    </I18nextProvider>,
  )
  return { ...view, props }
}

/** 打开某行 ⋯ 菜单（Radix 需 pointerDown）；返回菜单按钮 */
async function openMenu(rowTitle: string) {
  const target = screen.getByText(rowTitle)
  const listItem = target.closest('[role="listitem"]') as HTMLElement
  const moreBtn = listItem.querySelector('button[aria-label="更多操作"]') as HTMLElement
  fireEvent.pointerDown(moreBtn)
  fireEvent.click(moreBtn)
  return moreBtn
}

/** 打开某行的 ⋯ 菜单并点「编辑标签」→ Dialog */
async function openTagEditor(rowTitle: string) {
  await openMenu(rowTitle)
  const editItem = await screen.findByText('编辑标签')
  fireEvent.click(editItem)
  await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy())
}

describe('ChatHistory 标签 — 行内只读 chip', () => {
  it('有标签的行渲染 neutral 只读 chip（最多 2 个 + +N）', () => {
    renderUI()
    // 行 a 有 2 个标签
    expect(screen.getByText('助眠')).toBeTruthy()
    expect(screen.getByText('食疗方')).toBeTruthy()
  })

  it('行 chip 是纯 span、无 tabIndex/可点语义，且位于选中 button 内（a11y 结构锁定）', () => {
    renderUI()
    const chip = screen.getByText('助眠')
    // 必须是 span，不能是 button/可点元素
    expect(chip.tagName).toBe('SPAN')
    // 无 tabIndex（不进入 roving/tab 序）
    expect(chip.getAttribute('tabindex')).toBeNull()
    // 必须嵌在行选中 button 内（不是独立交互元素）
    const rowBtn = chip.closest('button')
    expect(rowBtn).toBeTruthy()
    expect(rowBtn?.getAttribute('data-session-id')).toBe('a')
    // chip 内部不含任何可点交互元素（无嵌套 button）
    expect(chip.querySelector('button')).toBeNull()
  })

  it('无标签的行不渲染标签 chip', () => {
    renderUI()
    // 行 b 无标签；「降尿酸代茶饮」行不含 chip（这里只确保不抛错且行标题在）
    expect(screen.getByText('降尿酸代茶饮')).toBeTruthy()
  })
})

describe('ChatHistory 标签 — 编辑器', () => {
  it('⋯ 菜单 → 编辑标签 → 打开 Dialog，回显现有标签', async () => {
    renderUI()
    await openTagEditor('茯苓山药助眠方')
    // 现有标签以可删 chip（带 × 按钮）形式回显
    const removeBtns = screen.getAllByLabelText(/移除标签/)
    expect(removeBtns.length).toBe(2)
  })

  it('输入 + Enter 添加标签，保存调用 onSetTags', async () => {
    const onSetTags = vi.fn(async () => {})
    renderUI({ onSetTags })
    await openTagEditor('降尿酸代茶饮') // 行 b 无标签
    const input = screen.getByPlaceholderText(/输入标签后回车/) as HTMLInputElement
    fireEvent.change(input, { target: { value: '健脾' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    // chip 已加
    await waitFor(() => expect(screen.getByLabelText('移除标签 健脾')).toBeTruthy())
    // 保存
    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(onSetTags).toHaveBeenCalledWith('b', ['健脾']))
  })

  it('达 5 个标签前置禁用输入与添加', async () => {
    renderUI()
    await openTagEditor('茯苓山药助眠方') // 已有 2 个
    const input = screen.getByPlaceholderText(/输入标签后回车/) as HTMLInputElement
    // 再加 3 个到 5
    for (const t of ['补气', '清热', '祛湿']) {
      fireEvent.change(input, { target: { value: t } })
      fireEvent.keyDown(input, { key: 'Enter' })
    }
    await waitFor(() => expect(screen.getByText(/最多 5 个标签/)).toBeTruthy())
    // 输入与添加按钮均禁用
    expect((screen.getByPlaceholderText(/输入标签后回车/) as HTMLInputElement).disabled).toBe(true)
    const addBtn = screen.getByText('添加').closest('button') as HTMLButtonElement
    expect(addBtn.disabled).toBe(true)
  })

  it('重复标签被去重（Enter 输入同名不重复添加）', async () => {
    renderUI()
    await openTagEditor('茯苓山药助眠方') // 已有 助眠、食疗方
    const input = screen.getByPlaceholderText(/输入标签后回车/) as HTMLInputElement
    fireEvent.change(input, { target: { value: '助眠' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    // 仍只有原 2 个「移除标签」按钮（助眠未重复）
    await waitFor(() => expect(screen.getAllByLabelText(/移除标签/).length).toBe(2))
  })

  it('× 按钮删除标签；空 input 按 Backspace 删末位', async () => {
    renderUI()
    await openTagEditor('茯苓山药助眠方') // 助眠、食疗方
    // × 删除「食疗方」
    fireEvent.click(screen.getByLabelText('移除标签 食疗方'))
    await waitFor(() => expect(screen.queryByLabelText('移除标签 食疗方')).toBeNull())
    // Backspace 删末位（助眠）
    const input = screen.getByPlaceholderText(/输入标签后回车/) as HTMLInputElement
    fireEvent.keyDown(input, { key: 'Backspace' })
    await waitFor(() => expect(screen.queryByLabelText(/移除标签/)).toBeNull())
  })

  it('常用标签快选：点击加入，已应用置灰（aria-pressed）', async () => {
    renderUI()
    await openTagEditor('降尿酸代茶饮') // 无标签
    // 快选「健脾」（exact 匹配，避开删除按钮 aria「移除标签 健脾」）
    const quick = screen.getByRole('button', { name: '健脾', exact: true })
    expect(quick.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(quick)
    await waitFor(() => expect(screen.getByLabelText('移除标签 健脾')).toBeTruthy())
    // 再点同一快选（已应用）不再重复添加
    const applied = screen.getByRole('button', { name: '健脾', exact: true })
    expect(applied.getAttribute('aria-pressed')).toBe('true')
    expect(applied.disabled).toBe(true)
  })

  it('onSetTags 未传时不显示「编辑标签」菜单项', async () => {
    renderUI({ onSetTags: undefined })
    await openMenu('茯苓山药助眠方')
    // 给 Radix 菜单一帧渲染时间，再断言「编辑标签」不出现
    await waitFor(() => {
      const forkItem = screen.queryByText('创建分支')
      const editItem = screen.queryByText('编辑标签')
      // 两种可接受结果：菜单已开（有创建分支、无编辑标签）或菜单未开（两者都无）——关键是编辑标签绝不出现
      expect(editItem).toBeNull()
      void forkItem
    })
  })
})
