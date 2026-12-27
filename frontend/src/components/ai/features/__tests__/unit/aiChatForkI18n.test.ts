/**
 * R6：消息级分支反馈的 i18n 文案（ai.chat.fork.*）。
 *
 * 这些 key 由 hooks/useForkMessage 消费，若任一语言缺 key，i18next 会回退显示 key 本身
 * （用户看到 "ai.chat.fork.created"），本测试锁死三语可用性与插值。
 */
import { describe, it, expect, afterEach } from 'vitest'
import i18n from '@/i18n'

const KEYS = ['created', 'view', 'viewAction', 'viewActionAlt', 'failed', 'failedReason', 'unsaved', 'unknownReason'] as const

describe('ai.chat.fork.* 三语文案（R6 分支反馈）', () => {
  afterEach(async () => {
    await i18n.changeLanguage('zh-CN')
  })

  it('zh-CN 提供全部 key 且插值生效', async () => {
    await i18n.changeLanguage('zh-CN')
    expect(i18n.t('ai.chat.fork.created', { title: '分支 @abc123' })).toBe('已创建分支「分支 @abc123」')
    expect(i18n.t('ai.chat.fork.failedReason', { reason: '网络错误' })).toBe('原因：网络错误')
    for (const k of KEYS) {
      const v = i18n.t(`ai.chat.fork.${k}`)
      expect(v).not.toContain('ai.chat.fork')
      expect(v.length).toBeGreaterThan(0)
    }
  })

  it('en-US 提供全部 key', async () => {
    await i18n.changeLanguage('en-US')
    expect(i18n.t('ai.chat.fork.created', { title: 'Branch @abc123' })).toContain('Branch @abc123')
    for (const k of KEYS) {
      expect(i18n.t(`ai.chat.fork.${k}`)).not.toContain('ai.chat.fork')
    }
  })

  it('de-DE 提供全部 key', async () => {
    await i18n.changeLanguage('de-DE')
    expect(i18n.t('ai.chat.fork.created', { title: 'Zweig @abc123' })).toContain('Zweig @abc123')
    for (const k of KEYS) {
      expect(i18n.t(`ai.chat.fork.${k}`)).not.toContain('ai.chat.fork')
    }
  })

  it('分支按钮原有文案 forkHere 不受影响', async () => {
    await i18n.changeLanguage('zh-CN')
    expect(i18n.t('ai.chat.forkHere')).toBe('从此处分支')
    expect(i18n.t('ai.chat.history.fork')).toBe('创建分支')
  })
})
