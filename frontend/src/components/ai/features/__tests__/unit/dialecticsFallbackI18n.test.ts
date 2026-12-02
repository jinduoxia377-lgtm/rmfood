import { describe, it, expect, beforeAll } from 'vitest'
import i18n from '../../../../../i18n'

const REQUIRED_KEYS = [
  'ai.chat.ruleEngineFallback',
  'ai.chat.ruleEngineFallbackHint',
  'ai.chat.templateSuffix',
  'ai.chat.chatTab.dialecticsFallbackBannerTitle',
  'ai.chat.chatTab.dialecticsFallbackBannerDesc',
]

describe('辨证规则引擎降级新增翻译 key 三语完整性', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('zh-CN')
  })

  it('zh-CN 所有 key 均可解析且非 key 本身', () => {
    for (const key of REQUIRED_KEYS) {
      const value = i18n.t(key)
      expect(value, `zh-CN missing: ${key}`).not.toBe(key)
      expect(value, `zh-CN empty: ${key}`).not.toBe('')
    }
  })

  it('en-US 所有 key 均可解析且非 key 本身', async () => {
    await i18n.changeLanguage('en-US')
    for (const key of REQUIRED_KEYS) {
      const value = i18n.t(key)
      expect(value, `en-US missing: ${key}`).not.toBe(key)
      expect(value, `en-US empty: ${key}`).not.toBe('')
    }
  })

  it('de-DE 所有 key 均可解析且非 key 本身', async () => {
    await i18n.changeLanguage('de-DE')
    for (const key of REQUIRED_KEYS) {
      const value = i18n.t(key)
      expect(value, `de-DE missing: ${key}`).not.toBe(key)
      expect(value, `de-DE empty: ${key}`).not.toBe('')
    }
  })

  it('ruleEngineFallback 三语均为通俗文案（非工程术语）', async () => {
    await i18n.changeLanguage('zh-CN')
    expect(i18n.t('ai.chat.ruleEngineFallback')).toBe('模板参考')
    await i18n.changeLanguage('en-US')
    expect(i18n.t('ai.chat.ruleEngineFallback')).toBe('Template')
    await i18n.changeLanguage('de-DE')
    expect(i18n.t('ai.chat.ruleEngineFallback')).toBe('Vorlagenbezogen')
  })

  it('ruleEngineFallbackHint 三语语义为「模板参考，非个性化 AI 分析」', async () => {
    await i18n.changeLanguage('zh-CN')
    expect(i18n.t('ai.chat.ruleEngineFallbackHint')).toContain('模板')
    await i18n.changeLanguage('en-US')
    expect(i18n.t('ai.chat.ruleEngineFallbackHint')).toContain('Template')
    await i18n.changeLanguage('de-DE')
    expect(i18n.t('ai.chat.ruleEngineFallbackHint')).toContain('Vorlage')
  })

  it('切换回默认语言', async () => {
    await i18n.changeLanguage('zh-CN')
    expect(i18n.t('ai.chat.dialecticsAnalysis')).toBe('辨证分析')
  })
})