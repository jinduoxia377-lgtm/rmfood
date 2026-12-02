import { describe, it, expect } from 'vitest'
import { isPlaceholderConstitution } from '../placeholderConstitution'

describe('isPlaceholderConstitution（F7 占位过滤）', () => {
  it('纯占位前缀（（未提供）/未提供）判定为占位', () => {
    expect(isPlaceholderConstitution('（未提供）')).toBe(true)
    expect(isPlaceholderConstitution('未提供')).toBe(true)
    expect(isPlaceholderConstitution('（未提供）体质信息暂缺')).toBe(true)
  })

  it('以「待用户提供」开头且无实质判断词 → 占位', () => {
    expect(isPlaceholderConstitution('待用户提供更多症状细节以判断体质')).toBe(true)
    expect(isPlaceholderConstitution('待用户提供舌象、睡眠、二便等信息。')).toBe(true)
  })

  it('以「待用户提供」开头但含实质判断词 → 保留（不误伤）', () => {
    expect(isPlaceholderConstitution('待用户提供更多信息，初步判断为气阴两虚倾向')).toBe(false)
    expect(isPlaceholderConstitution('待用户提供更多症状，常见于肝郁脾虚体质，建议疏肝健脾')).toBe(false)
  })

  it('「用户询问…非特定」无判断词 → 占位；含判断词 → 保留', () => {
    expect(isPlaceholderConstitution('用户询问的体质倾向非特定单一类型')).toBe(true)
    expect(isPlaceholderConstitution('用户询问的体质倾向非特定单一类型，初步判断为湿热质')).toBe(false)
  })

  it('正常 constitution 一律保留', () => {
    expect(isPlaceholderConstitution('近期熬夜较多，眼睛干涩，大便粘腻，属湿热质倾向')).toBe(false)
    expect(isPlaceholderConstitution('长期压力大，睡眠浅，多梦，气虚质')).toBe(false)
  })

  it('空字符串 / 空白 / null / undefined 判定为占位', () => {
    expect(isPlaceholderConstitution('')).toBe(true)
    expect(isPlaceholderConstitution('   ')).toBe(true)
    expect(isPlaceholderConstitution(null)).toBe(true)
    expect(isPlaceholderConstitution(undefined)).toBe(true)
  })
})