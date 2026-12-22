/**
 * 合作意向页的纯展示逻辑。
 *
 * 这些 helper 决定列表里的状态点/徽标文案和时间显示，
 * 一旦顺序或兜底写错，页面不会报错，只会静默显示错误状态 —— 所以单独测。
 */
import { describe, expect, it } from 'vitest'

import {
  STATUS_ORDER,
  TYPE_ORDER,
  formatAbsoluteTime,
  formatRelativeTime,
  formatWaiting,
  statusMeta,
  typeLabelKey,
} from '@/pages/admin/collaboration/meta'

const now = Date.now()
const minutesAgo = (minutes: number) => new Date(now - minutes * 60_000).toISOString()
const hoursAgo = (hours: number) => new Date(now - hours * 3_600_000).toISOString()

describe('statusMeta', () => {
  it('covers every status in STATUS_ORDER', () => {
    for (const status of STATUS_ORDER) {
      const meta = statusMeta(status)
      expect(meta.labelKey).toContain('pages.collaborationInquiries.status')
      expect(meta.icon).toBeTruthy()
      expect(meta.pill).toBeTruthy()
      expect(meta.dot).toBeTruthy()
    }
  })

  it('falls back to the "new" look for unknown values from older payloads', () => {
    // 后端将来新增状态时，前端旧版本不能把整行渲染成空白。
    expect(statusMeta('unknown').labelKey).toBe(statusMeta('new').labelKey)
  })
})

describe('typeLabelKey', () => {
  it('has a label for every known type', () => {
    for (const type of TYPE_ORDER) {
      expect(typeLabelKey(type)).toMatch(/^pages\.collaborationInquiries\.type/)
    }
  })

  it('passes unknown types through instead of hiding them', () => {
    expect(typeLabelKey('legacy')).toBe('legacy')
  })
})

describe('formatRelativeTime', () => {
  it('uses minutes / hours buckets', () => {
    expect(formatRelativeTime(minutesAgo(5), 'zh-CN')).toContain('5')
    expect(formatRelativeTime(hoursAgo(3), 'zh-CN')).toContain('3')
  })

  it('returns an empty string for an invalid timestamp', () => {
    expect(formatRelativeTime('not-a-date', 'zh-CN')).toBe('')
  })
})

describe('formatAbsoluteTime', () => {
  it('returns a non-empty localized string', () => {
    expect(formatAbsoluteTime('2026-12-19T12:00:00Z', 'de-DE').length).toBeGreaterThan(0)
  })

  it('returns a dash for an invalid timestamp', () => {
    expect(formatAbsoluteTime('not-a-date', 'zh-CN')).toBe('-')
  })
})

describe('formatWaiting', () => {
  it('reuses the relative-time wording', () => {
    expect(formatWaiting(minutesAgo(2), 'zh-CN')).toBe(formatRelativeTime(minutesAgo(2), 'zh-CN'))
  })
})
