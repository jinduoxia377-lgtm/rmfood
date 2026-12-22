/**
 * 国际监管资料模块的 i18n 三语一致性护栏。
 *
 * 现有 scripts/i18n-key-guard.mjs 只覆盖 `ai` / `common` / `nav`，
 * `pages.*` 不在护栏内。本测试把本模块的 key 集合钉住，避免后续新增
 * 文案时只改中文、漏改英/德。
 */
import { describe, it, expect } from 'vitest'
import zh from '@/i18n/zh-CN/pages/internationalRegulation'
import en from '@/i18n/en-US/pages/internationalRegulation'
import de from '@/i18n/de-DE/pages/internationalRegulation'

function flatten(input: Record<string, unknown>, prefix = '', out: string[] = []): string[] {
  for (const [key, value] of Object.entries(input)) {
    const full = prefix ? `${prefix}.${key}` : key
    out.push(full)
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      flatten(value as Record<string, unknown>, full, out)
    }
  }
  return out
}

describe('internationalRegulation i18n parity', () => {
  it('zh-CN / en-US / de-DE 的 key 集合完全一致', () => {
    const zhKeys = flatten(zh as unknown as Record<string, unknown>).sort()
    const enKeys = flatten(en as unknown as Record<string, unknown>).sort()
    const deKeys = flatten(de as unknown as Record<string, unknown>).sort()

    expect(enKeys).toEqual(zhKeys)
    expect(deKeys).toEqual(zhKeys)
  })

  it('免责声明三语都不弱化（必须包含「不参与合规判定」的语义）', () => {
    expect(zh.internationalRegulation.disclaimer).toContain('不参与配方合规判定')
    expect(en.internationalRegulation.disclaimer.toLowerCase()).toContain('not a compliance determination')
    expect(de.internationalRegulation.disclaimer.toLowerCase()).toContain('keine compliance-feststellung')
  })
})
