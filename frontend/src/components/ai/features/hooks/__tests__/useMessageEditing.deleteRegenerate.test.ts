/**
 * P1-5 回归测试：消息「重新生成 / 删除」处理器逻辑
 *
 * 背景：MessageList 的 onRegenerate/onDeleteMessage 此前默认 ()=>{}，ChatTab 未传，
 * 导致「重新生成/删除」是死按钮。修复后将 ChatTab 接线到
 * useMessageEditing.handleRegenerateMessage / handleDeleteMessage。
 * 本文件锁定这两个 handler 的行为契约。
 */
import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useMessageEditing } from '../useMessageEditing'
import type { ChatMessage } from '../../types'

function msg(id: string, role: 'user' | 'assistant', content: string): ChatMessage {
  return { id, role, content, timestamp: Date.now() }
}

describe('useMessageEditing — 删除/重新生成（P1-5）', () => {
  let editMessage: ReturnType<typeof vi.fn>
  let removeMessage: ReturnType<typeof vi.fn>
  let retractMessage: ReturnType<typeof vi.fn>
  let sendMessage: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.clearAllMocks()
    editMessage = vi.fn()
    removeMessage = vi.fn()
    retractMessage = vi.fn()
    sendMessage = vi.fn().mockResolvedValue(undefined)
  })

  function setup(messages: ChatMessage[], isStreaming = false) {
    return renderHook(() =>
      useMessageEditing({ messages, editMessage, removeMessage, retractMessage, sendMessage, isStreaming })
    )
  }

  describe('handleDeleteMessage', () => {
    it('应删除指定消息（调用 removeMessage）', () => {
      const { result } = setup([msg('u1', 'user', '你好'), msg('a1', 'assistant', '回复')])
      act(() => { result.current.handleDeleteMessage('a1') })
      expect(removeMessage).toHaveBeenCalledWith('a1')
    })

    it('删除不存在的消息时不抛错', () => {
      const { result } = setup([msg('u1', 'user', '你好')])
      expect(() => act(() => { result.current.handleDeleteMessage('ghost') })).not.toThrow()
    })
  })

  describe('handleRegenerateMessage', () => {
    it('重新生成 assistant 消息：移除该条并以最近前置 user 消息重发', async () => {
      const messages = [msg('u1', 'user', '问题A'), msg('a1', 'assistant', '回答A'), msg('u2', 'user', '问题B'), msg('a2', 'assistant', '回答B')]
      const { result } = setup(messages)
      await act(async () => { await result.current.handleRegenerateMessage('a2') })
      // 移除被重新生成的 assistant 消息
      expect(removeMessage).toHaveBeenCalledWith('a2')
      // 以其前面最近的 user 消息内容重发
      expect(sendMessage).toHaveBeenCalledWith('问题B')
    })

    it('重新生成首条 assistant 消息：以第一条 user 消息重发', async () => {
      const messages = [msg('u1', 'user', '首个问题'), msg('a1', 'assistant', '首个回答')]
      const { result } = setup(messages)
      await act(async () => { await result.current.handleRegenerateMessage('a1') })
      expect(removeMessage).toHaveBeenCalledWith('a1')
      expect(sendMessage).toHaveBeenCalledWith('首个问题')
    })

    it('目标消息不存在时不重发不移除', async () => {
      const { result } = setup([msg('u1', 'user', '问题')])
      await act(async () => { await result.current.handleRegenerateMessage('ghost') })
      expect(removeMessage).not.toHaveBeenCalled()
      expect(sendMessage).not.toHaveBeenCalled()
    })

    it('assistant 消息前无 user 消息时不重发', async () => {
      const { result } = setup([msg('a1', 'assistant', '孤立回答')])
      await act(async () => { await result.current.handleRegenerateMessage('a1') })
      expect(removeMessage).not.toHaveBeenCalled()
      expect(sendMessage).not.toHaveBeenCalled()
    })
  })

  describe('流式中并发守卫（P1，交叉评审补）', () => {
    it('流式中 handleDeleteMessage 应早退（不删除）', () => {
      const { result } = setup([msg('u1', 'user', '你好'), msg('a1', 'assistant', '回复')], true)
      act(() => { result.current.handleDeleteMessage('a1') })
      expect(removeMessage).not.toHaveBeenCalled()
    })

    it('流式中 handleRegenerateMessage 应早退（不删除也不重发，且在删除前拦截）', async () => {
      const { result } = setup([msg('u1', 'user', '你好'), msg('a1', 'assistant', '回复')], true)
      await act(async () => { await result.current.handleRegenerateMessage('a1') })
      expect(removeMessage).not.toHaveBeenCalled()
      expect(sendMessage).not.toHaveBeenCalled()
    })

    it('非流式时守卫不拦截（正常删除/重生成仍工作）', async () => {
      const messages = [msg('u1', 'user', '问题'), msg('a1', 'assistant', '回答')]
      const { result } = setup(messages, false)
      act(() => { result.current.handleDeleteMessage('a1') })
      expect(removeMessage).toHaveBeenCalledWith('a1')
      await act(async () => { await result.current.handleRegenerateMessage('a1') })
      expect(sendMessage).toHaveBeenCalledWith('问题')
    })
  })
})