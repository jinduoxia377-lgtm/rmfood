/**
 * P2 回归测试：发送按钮「假成功态」移除
 *
 * 背景：ChatInputPro 此前 onSend() 后无条件 setSendSuccess(true) 1s，显示绿✓，
 * 与真实 API 结果无关——网络失败仍显示成功对勾，且可与 chatError/sendStatus:failed 矛盾。
 * 修复：移除 sendSuccess 假成功态，发送按钮仅反映真实状态（可发送/流式中 Stop/禁用）。
 * 本文件锁定：点击发送后不再出现「成功对勾」，仍显示发送图标（真实反馈由流式回复承载）。
 */
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import ChatInputPro from '../ChatInput'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'zh-CN', changeLanguage: vi.fn() } }),
}))

vi.mock('@/stores/modelStore', () => ({
  useModelStore: () => ({ availableModels: [] }),
  getModelMeta: () => ({ id: 'deepseek-chat', label: 'DeepSeek', color: 'text-success-500' }),
}))

describe('ChatInputPro 发送按钮状态（P2 假成功态修复）', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('点击发送应调用 onSend，且不出现「成功对勾」假成功态', () => {
    const onSend = vi.fn()
    render(<ChatInputPro value="hello" onChange={vi.fn()} onSend={onSend} isStreaming={false} />)

    const sendBtn = screen.getByLabelText('ai.chat.send')
    fireEvent.click(sendBtn)

    expect(onSend).toHaveBeenCalledTimes(1)
    // 关键回归：发送后按钮仍显示「发送」图标，而非无条件出现的成功对勾
    expect(sendBtn.querySelector('.lucide-check')).toBeNull()
    expect(sendBtn.querySelector('.lucide-send')).not.toBeNull()
    // 按钮仍处于「可发送」语义（aria-label 未被伪造成成功态）
    expect(sendBtn.getAttribute('aria-label')).toBe('ai.chat.send')
  })

  it('isStreaming 时按钮切换为「停止生成」语义（真实状态驱动）', () => {
    const onStop = vi.fn()
    render(<ChatInputPro value="hello" onChange={vi.fn()} onSend={vi.fn()} onStop={onStop} isStreaming={true} />)

    const stopBtn = screen.getByLabelText('ai.chat.stopGenerating')
    fireEvent.click(stopBtn)
    expect(onStop).toHaveBeenCalledTimes(1)
    expect(stopBtn.querySelector('.lucide-square')).not.toBeNull()
  })
})