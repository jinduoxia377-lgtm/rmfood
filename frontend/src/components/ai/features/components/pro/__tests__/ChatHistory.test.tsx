/**
 * ChatHistory 展示组件测试（ADR-029：全 props 注入，不依赖 IndexedDB/backend）
 *
 * 覆盖回归：
 * - D2 删除必经二次确认（Delete 键/菜单 → 模态 → 确认才调 onDeleteSession）
 * - D1 重命名输入框可访问名用 renameLabel（非 history.title）
 * - 活跃会话 aria-current；isVisible=false 不渲染；empty/搜索过滤；主题禁用类
 *
 * 注：置顶/重命名/删除入口在 Radix DropdownMenu 内，jsdom 下 Radix 菜单交互较脆，
 *     故删除走「行聚焦 + Delete 键」路径（同一 openDelete），重命名走 i18n key 断言。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { I18nextProvider } from 'react-i18next'
import i18n from '@/i18n'
import ChatHistory from '../ChatHistory'
import type { HistorySession } from '../ChatHistory'

// Radix Dialog/Dropdown portal 需要这些 DOM API（jsdom 缺省缺失）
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
  { id: 'a', title: '茯苓山药助眠方', messageCount: 8, lastMessage: '', timestamp: now - 60000, tags: [], pinned: false },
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

describe('ChatHistory 渲染', () => {
  it('渲染全部会话标题', () => {
    renderUI()
    expect(screen.getByText('茯苓山药助眠方')).toBeInTheDocument()
    expect(screen.getByText('降尿酸代茶饮')).toBeInTheDocument()
  })

  it('isVisible=false 时渲染 null', () => {
    const { container } = renderUI({ isVisible: false })
    expect(container).toBeEmptyDOMElement()
  })

  it('活跃会话行 aria-current="true"，非活跃无', () => {
    const { container } = renderUI({ activeSessionId: 'a' })
    const items = container.querySelectorAll('[role="listitem"]')
    expect(items.length).toBeGreaterThan(0)
    const active = items[0]
    expect(active).toHaveAttribute('aria-current', 'true')
    items.forEach(el => {
      if (el !== active) expect(el).not.toHaveAttribute('aria-current')
    })
  })

  it('空会话显示 empty 标题与新建 CTA', () => {
    const onNewChat = vi.fn()
    renderUI({ sessions: [], onNewChat })
    expect(screen.getByText(i18n.t('ai.chat.history.empty.title'))).toBeInTheDocument()
    // 头部「新建」图标按钮与 empty CTA 同名 → 取 CTA（列表区内那个）并点击
    const ctas = screen.getAllByRole('button', { name: i18n.t('ai.chat.history.newChat') })
    expect(ctas.length).toBeGreaterThanOrEqual(2)
    fireEvent.click(ctas[ctas.length - 1])
    expect(onNewChat).toHaveBeenCalledTimes(1)
  })

  it('error 态显示错误标题与重试', () => {
    const onRetry = vi.fn()
    renderUI({ error: new Error('boom'), onRetry })
    expect(screen.getByText(i18n.t('ai.chat.history.error.title'))).toBeInTheDocument()
    const retry = screen.getByRole('button', { name: i18n.t('ai.chat.history.error.retry') })
    fireEvent.click(retry)
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('loading 态显示骨架屏（aria-busy）且无会话内容', () => {
    renderUI({ isLoading: true })
    expect(screen.getByText(i18n.t('ai.chat.history.loading'))).toBeInTheDocument()
    expect(screen.queryByText('茯苓山药助眠方')).not.toBeInTheDocument()
  })
})

describe('ChatHistory 搜索', () => {
  // 搜索命中时标题被 <mark> 切分，需按元素 textContent 匹配（取标题 <p>）
  const title = (text: string) => (_c: string, el: Element | null) =>
    el?.tagName === 'P' && el.textContent === text

  it('输入关键词过滤会话', () => {
    renderUI()
    const input = screen.getByRole('searchbox')
    fireEvent.change(input, { target: { value: '茯苓' } })
    expect(screen.getByText(title('茯苓山药助眠方'))).toBeInTheDocument()
    expect(screen.queryByText(title('降尿酸代茶饮'))).not.toBeInTheDocument()
  })

  it('非搜索态标题按完整文本可查', () => {
    renderUI()
    expect(screen.getByText('茯苓山药助眠方')).toBeInTheDocument()
    expect(screen.getByText('降尿酸代茶饮')).toBeInTheDocument()
  })

  it('搜索无结果显示 searchNoResults', () => {
    renderUI()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '不存在关键词xyz' } })
    expect(screen.getByText(i18n.t('ai.chat.history.searchNoResults'))).toBeInTheDocument()
  })
})

describe('ChatHistory 删除确认（回归 D2）', () => {
  it('行聚焦 + Delete 键 → 打开确认模态，未直接删除', async () => {
    const onDeleteSession = vi.fn()
    renderUI({ onDeleteSession })
    const row = screen.getByRole('button', { name: /茯苓山药助眠方/ })
    fireEvent.keyDown(row, { key: 'Delete' })
    // 模态出现（role=dialog）
    const dialog = await waitFor(() => screen.getByRole('dialog'))
    expect(dialog).toBeInTheDocument()
    expect(onDeleteSession).not.toHaveBeenCalled()
  })

  it('确认删除 → 调 onDeleteSession(id)', async () => {
    const onDeleteSession = vi.fn()
    renderUI({ onDeleteSession })
    fireEvent.keyDown(screen.getByRole('button', { name: /茯苓山药助眠方/ }), { key: 'Delete' })
    const confirmBtn = await waitFor(() =>
      screen.getByRole('button', { name: i18n.t('ai.chat.history.deleteConfirm.confirm') }),
    )
    fireEvent.click(confirmBtn)
    await waitFor(() => expect(onDeleteSession).toHaveBeenCalledWith('a'))
  })

  it('取消删除 → 不调 onDeleteSession', async () => {
    const onDeleteSession = vi.fn()
    renderUI({ onDeleteSession })
    fireEvent.keyDown(screen.getByRole('button', { name: /茯苓山药助眠方/ }), { key: 'Delete' })
    const cancelBtn = await waitFor(() =>
      screen.getByRole('button', { name: i18n.t('ai.chat.topbar.cancel') }),
    )
    fireEvent.click(cancelBtn)
    expect(onDeleteSession).not.toHaveBeenCalled()
  })
})

describe('ChatHistory 主题合规', () => {
  it('不渲染任何禁用主题类（bg-white / bg-gray / 裸 hex）', () => {
    const { container } = renderUI({ isLoading: true })
    const html = container.innerHTML
    const forbidden = [/bg-white/, /bg-gray-\d/, /text-gray-\d/, /border-gray-\d/, /#[0-9a-fA-F]{6}/]
    forbidden.forEach(re => expect(html).not.toMatch(re))
  })
})

describe('ChatHistory 重命名 a11y key（回归 D1）', () => {
  it('renameLabel 与侧栏标题是不同的 key', () => {
    // 重命名可访问名不得复用 history.title（「对话历史」）
    expect(i18n.t('ai.chat.history.renameLabel')).not.toBe(i18n.t('ai.chat.history.title'))
    expect(i18n.t('ai.chat.history.renameLabel')).toBeTruthy()
  })

  it('三语均不返回 key 本身（已翻译）', async () => {
    const keys = [
      'ai.chat.history.searchPlaceholder', 'ai.chat.history.pin', 'ai.chat.history.unpin',
      'ai.chat.history.renameLabel', 'ai.chat.history.confirmRename', 'ai.chat.history.cancelRename',
      'ai.chat.history.more', 'ai.chat.history.listLabel', 'ai.chat.history.loading',
      'ai.chat.history.group.pinned', 'ai.chat.history.group.today',
      'ai.chat.history.deleteConfirm.title', 'ai.chat.history.deleteConfirm.confirm',
      'ai.chat.history.empty.title', 'ai.chat.history.error.retry',
    ]
    for (const lang of ['zh-CN', 'en-US', 'de-DE']) {
      await i18n.changeLanguage(lang)
      for (const k of keys) {
        expect(i18n.t(k), `${lang} ${k}`).not.toBe(k)
      }
    }
  })
})

// 触摸目标 / aria-label 存在性（新建 + 重命名/取消确认通过 label 定位）
describe('ChatHistory 图标按钮可访问名', () => {
  it('新建按钮有 aria-label', () => {
    renderUI()
    expect(screen.getByRole('button', { name: i18n.t('ai.chat.history.newChat') })).toBeInTheDocument()
  })
})

// 回归（UX）：末条摘要不再弹「用户提问原文全文」原生 tooltip
// 用户反馈「鼠标放置历史对话上面会有一段提示词，覆盖历史对话的名称」——根因是末条摘要
// <p> 带 title={session.lastMessage}，悬停弹出整句提问盖住会话名。末条摘要仅辅助预览，
// 单行 truncate 悬停不弹全文完全可用，title 非可靠 a11y 机制，移除后 a11y 无损。
describe('ChatHistory 会话行悬停体验（回归）', () => {
  it('末条摘要 <p> 不再有 title 属性（不弹 lastMessage 全文 tooltip）', () => {
    const withLastMessage: HistorySession[] = [
      {
        id: 'a',
        title: '茯苓山药助眠方',
        messageCount: 8,
        lastMessage: '我想咨询一个长达五十字的失眠调理问题，希望获得科学精准的药食同源配方建议',
        timestamp: now - 60000,
        tags: [],
        pinned: false,
      },
    ]
    const { container } = renderUI({ sessions: withLastMessage })
    const preview = container.querySelectorAll('[role="listitem"] p').length
    expect(preview).toBeGreaterThan(0)
    // 找到末条摘要 <p>（textContent 为 lastMessage 原文），断言其无 title
    const previewEl = Array.from(container.querySelectorAll('[role="listitem"] p'))
      .find(el => el.textContent === withLastMessage[0].lastMessage)
    expect(previewEl).toBeTruthy()
    expect(previewEl).not.toHaveAttribute('title')
  })

  it('标题 <p> 仍保留 title（显示会话名兜底），且与 lastMessage 不冲突', () => {
    renderUI()
    const titleEl = screen.getByText('茯苓山药助眠方')
    expect(titleEl).toHaveAttribute('title', '茯苓山药助眠方')
  })
})

// 回归（CSS 布局）：末条摘要 truncate 在真实浏览器溢出未截断。truncate 生效要求从 <p> 往上
// 每级 flex 子项允许收缩——flex 子项默认 min-width:auto 会拒绝收缩到内容宽度以下。断点在会话行
// <button>（flex 子项，min-content 被摘要 whitespace-nowrap 文本撑开）。修复给 button 补 min-w-0
// + overflow-hidden，配合内容容器已有 min-w-0 让摘要省略号生效。
describe('ChatHistory 会话行摘要行截断（回归）', () => {
  const withLastMessage: HistorySession[] = [
    {
      id: 'a',
      title: '茯苓山药助眠方',
      messageCount: 8,
      lastMessage: '我想咨询一个长达五十字的失眠调理问题，希望获得科学精准的药食同源配方建议',
      timestamp: now - 60000,
      tags: [],
      pinned: false,
    },
  ]

  it('末条摘要 <p> 带 truncate（overflow-hidden + text-ellipsis + whitespace-nowrap）', () => {
    const { container } = renderUI({ sessions: withLastMessage })
    const previewEl = Array.from(container.querySelectorAll('[role="listitem"] p'))
      .find(el => el.textContent === withLastMessage[0].lastMessage)
    expect(previewEl).toBeTruthy()
    expect(previewEl).toHaveClass('truncate')
  })

  it('摘要内容容器带 min-w-0（允许作为 flex 子项收缩到内容宽度以下）', () => {
    const { container } = renderUI({ sessions: withLastMessage })
    const previewEl = Array.from(container.querySelectorAll('[role="listitem"] p'))
      .find(el => el.textContent === withLastMessage[0].lastMessage)
    // 往上找一级：min-w-0 flex-1 内容容器
    const contentWrap = previewEl!.parentElement
    expect(contentWrap).toBeTruthy()
    expect(contentWrap).toHaveClass('min-w-0')
    expect(contentWrap).toHaveClass('flex-1')
  })

  it('会话行 <button> 带 min-w-0（flex 子项允许收缩，截断链不断）+ overflow-hidden 兜底', () => {
    const { container } = renderUI({ sessions: withLastMessage })
    const rowBtn = container.querySelector('[data-session-id]') as HTMLButtonElement
    expect(rowBtn).toBeTruthy()
    expect(rowBtn).toHaveClass('min-w-0')
    expect(rowBtn).toHaveClass('overflow-hidden')
    expect(rowBtn).toHaveClass('w-full')
  })
})
