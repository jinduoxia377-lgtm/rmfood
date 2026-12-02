import { describe, it, expect, beforeAll } from 'vitest'
import i18n from '../../../../../i18n'

/**
 * 古籍书目标签页（AncientBooksPanel）新增翻译 key 三语完整性。
 *
 * 背景：面板全部文案走 `t('ai.knowledge.xxx')`，任一语言缺 key 时 i18next 会把
 * key 原样返回（界面出现 "ai.knowledge.noBooks" 这类工程串）。此测试对三语逐一断言。
 */
const REQUIRED_KEYS = [
  'ai.knowledge.ancientBooks',
  'ai.knowledge.booksTotal',
  'ai.knowledge.booksChunks',
  'ai.knowledge.booksChars',
  'ai.knowledge.allDynasties',
  'ai.knowledge.dynasty',
  'ai.knowledge.author',
  'ai.knowledge.chunksLabel',
  'ai.knowledge.charsLabel',
  'ai.knowledge.importedAt',
  'ai.knowledge.searchBooksPlaceholder',
  'ai.knowledge.noBooks',
  'ai.knowledge.booksLoadError',
  'ai.knowledge.retry',
  'ai.knowledge.sortBy',
  'ai.knowledge.sortDynasty',
  'ai.knowledge.sortChunks',
  'ai.knowledge.sortTitle',
  'ai.knowledge.sortImported',
  'ai.knowledge.prevPage',
  'ai.knowledge.nextPage',
  'ai.knowledge.pageInfo',
  'ai.knowledge.bookDetail',
  'ai.knowledge.checksum',
  'ai.knowledge.estimatedChunks',
  'ai.knowledge.originalFile',
  'ai.knowledge.linesLabel',
] as const

const LANGUAGES = ['zh-CN', 'en-US', 'de-DE'] as const

describe('古籍书目新增翻译 key 三语完整性', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('zh-CN')
  })

  for (const lng of LANGUAGES) {
    it(`${lng} 所有 key 均可解析、非 key 本身且非空`, async () => {
      await i18n.changeLanguage(lng)
      for (const key of REQUIRED_KEYS) {
        const value = i18n.t(key)
        expect(value, `${lng} missing: ${key}`).not.toBe(key)
        expect(value, `${lng} empty: ${key}`).not.toBe('')
        // 以防返回兜底占位（i18next 缺失时也会返回 key，此处再兜一层）
        expect(value, `${lng} unresolved placeholder: ${key}`).not.toContain('ai.knowledge')
      }
    })
  }

  it('ancientBooks 三语文案符合产品命名', async () => {
    await i18n.changeLanguage('zh-CN')
    expect(i18n.t('ai.knowledge.ancientBooks')).toBe('古籍书目')
    await i18n.changeLanguage('en-US')
    expect(i18n.t('ai.knowledge.ancientBooks')).toBe('Ancient Books')
    await i18n.changeLanguage('de-DE')
    expect(i18n.t('ai.knowledge.ancientBooks')).toBe('Altbestände')
  })

  it('pageInfo 三语插值均可用（第 X/Y 页语义一致）', async () => {
    await i18n.changeLanguage('zh-CN')
    expect(i18n.t('ai.knowledge.pageInfo', { current: 2, total: 3 })).toBe('第 2/3 页')
    await i18n.changeLanguage('en-US')
    expect(i18n.t('ai.knowledge.pageInfo', { current: 2, total: 3 })).toBe('Page 2/3')
    await i18n.changeLanguage('de-DE')
    expect(i18n.t('ai.knowledge.pageInfo', { current: 2, total: 3 })).toBe('Seite 2/3')
  })

  it('切换回默认语言', async () => {
    await i18n.changeLanguage('zh-CN')
    expect(i18n.t('ai.knowledge.title')).toBe('知识库')
  })
})
