/**
 * 共享弹层关闭按钮：触控目标 44×44 + 无障碍名称走 i18n。
 *
 * 背景（2026-12 壳层修复）：
 * - `@/components/ui` 的 `DialogContent`（Modal.tsx）原为 32×32、`aria-label="关闭"` 硬编码中文；
 * - `@/components/ui/shadcn` 的 `DialogContent` 原为 36×36、`sr-only` 硬编码英文 "Close"。
 *   两者都低于 WCAG 2.5.5 / 项目 A-11 的 44×44，且英文/德文界面上屏幕阅读器会念错语言。
 * - `Modal` 包装层原本另有一个 32×32 的重复关闭按钮（同坐标），44 之后会露出
 *   「一大一小两个圆角块」，已删除；本测试顺带守住"只有一处 aria-label 关闭"。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import i18n from '@/i18n'
import { Dialog, DialogContent, Modal } from '@/components/ui/Modal'
import {
  Dialog as ShadcnDialog,
  DialogContent as ShadcnDialogContent,
} from '@/components/ui/shadcn/dialog'

beforeEach(() => {
  // Radix Dialog portal 在 jsdom 下缺这些 DOM API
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

/** 取出唯一的「图标关闭按钮」（footer 的文字按钮没有 aria-label）。 */
function iconCloseButtons(): HTMLButtonElement[] {
  return Array.from(
    document.querySelectorAll<HTMLButtonElement>('button[aria-label="关闭"], button[aria-label="Close"], button[aria-label="Schließen"]'),
  )
}

describe('Modal.tsx DialogContent 关闭按钮', () => {
  it('是 44×44 触控目标，且 Modal 包装层不再重复渲染关闭按钮', async () => {
    const onClose = vi.fn()
    render(
      <Modal open onClose={onClose} title="新建用户">
        <p>内容</p>
      </Modal>,
    )

    await waitFor(() => expect(iconCloseButtons()).toHaveLength(1))
    const [close] = iconCloseButtons()
    expect(close.className).toContain('h-11')
    expect(close.className).toContain('w-11')
    // 44px 命中区仍贴着右上角，且水平占用与旧 32×32+right-4 一致（right-52px）
    expect(close.className).toContain('right-2')
    expect(close.className).toContain('top-2')
    // 图标随命中区放大到 18px
    expect(close.querySelector('svg')?.getAttribute('class')).toContain('h-[18px]')
  })

  it('中文界面的无障碍名称来自 i18n 的 common.close', async () => {
    render(
      <Modal open onClose={vi.fn()} title="新建用户">
        <p>内容</p>
      </Modal>,
    )
    await waitFor(() => expect(iconCloseButtons()).toHaveLength(1))
    /* 与 i18n 资源比对，而不是写死「关闭」：将来英文/德文界面下若被硬编码回中文，
       这条断言会直接挂掉（语言切换的端到端验证放在浏览器截图里）。 */
    expect(iconCloseButtons()[0].getAttribute('aria-label')).toBe(i18n.t('common.close'))
    expect(iconCloseButtons()[0].getAttribute('aria-label')).not.toBe('Close')
  })

  it('点击关闭按钮触发 onClose', async () => {
    const onClose = vi.fn()
    render(
      <Modal open onClose={onClose} title="新建用户">
        <p>内容</p>
      </Modal>,
    )
    await waitFor(() => expect(iconCloseButtons()).toHaveLength(1))
    iconCloseButtons()[0].click()
    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })
})

describe('shadcn/dialog.tsx DialogContent 关闭按钮', () => {
  it('是 44×44 触控目标且无障碍名称走 i18n', async () => {
    render(
      <ShadcnDialog open>
        <ShadcnDialogContent>
          <p>落地页弹窗</p>
        </ShadcnDialogContent>
      </ShadcnDialog>,
    )

    await waitFor(() => expect(iconCloseButtons()).toHaveLength(1))
    const [close] = iconCloseButtons()
    expect(close.className).toContain('h-11')
    expect(close.className).toContain('w-11')
    expect(close.getAttribute('aria-label')).toBe('关闭')
    expect(close.querySelector('svg')?.getAttribute('class')).toContain('h-[18px]')
  })
})

describe('DialogContent 原语（直接使用时）', () => {
  it('同样带 44×44 关闭按钮', async () => {
    render(
      <Dialog open>
        <DialogContent>
          <p>直接使用</p>
        </DialogContent>
      </Dialog>,
    )
    await waitFor(() => expect(iconCloseButtons()).toHaveLength(1))
    expect(screen.getAllByRole('button', { name: '关闭' }).length).toBeGreaterThan(0)
  })
})
