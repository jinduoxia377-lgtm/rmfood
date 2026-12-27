/**
 * R7：ToastContainer 必须把 store 里的 action 渲染成真正可点击的按钮。
 *
 * 背景：分支成功 toast 里的「查看」原先只是一句文案片段，点了没有任何反应。
 * 现在 store 的 Toast 支持可选 action（label/altText/onClick），由本容器渲染为
 * Radix ToastAction —— 底层是原生 <button>（可 Tab 聚焦、可 Enter/Space 触发），
 * 而不是 <div onClick>。
 */
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../Toast'
import { ToastContainer } from '../ToastContainer'
import { useToastStore } from '@/stores/toastStore'

function renderContainer() {
  return render(
    <ToastProvider>
      <ToastContainer />
    </ToastProvider>,
  )
}

describe('ToastContainer（R7：可点击的 toast action）', () => {
  beforeEach(() => {
    useToastStore.getState().clearAll()
  })

  afterEach(() => {
    useToastStore.getState().clearAll()
  })

  it('把 action 渲染成原生 <button>，点击后执行回调并立即移除 toast', async () => {
    const onClick = vi.fn()
    act(() => {
      useToastStore.getState().addToast({
        type: 'success',
        title: '已创建分支「分支 @abc123」',
        message: '已切换到该分支',
        duration: 0,
        action: {
          label: '查看',
          altText: '查看刚刚创建的分支会话',
          onClick,
        },
      })
    })
    const { unmount } = renderContainer()

    // 键盘可达：真实 button（默认 tabIndex=0、type=button），不是 div[onClick]
    const btn = screen.getByRole('button', { name: '查看' })
    expect(btn.tagName).toBe('BUTTON')
    expect(btn).toHaveAttribute('type', 'button')
    expect(btn.tabIndex).toBe(0)

    // Radix 内部在点击后会做一次 provider 状态更新，放进 act 里避免 act 警告
    await act(async () => {
      fireEvent.click(btn)
    })

    expect(onClick).toHaveBeenCalledTimes(1)
    // 点击后 toast 立即消失，不残留
    expect(useToastStore.getState().toasts).toHaveLength(0)
    expect(screen.queryByRole('button', { name: '查看' })).not.toBeInTheDocument()

    unmount()
  })

  it('没有 action 的 toast 不渲染「查看」按钮（失败/未保存提示不带动作）', () => {
    act(() => {
      useToastStore.getState().addToast({
        type: 'error',
        title: '创建分支失败',
        message: '原因：后端 500',
        duration: 0,
      })
    })
    const { unmount } = renderContainer()

    expect(screen.getByText('创建分支失败')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '查看' })).not.toBeInTheDocument()

    unmount()
  })
})
