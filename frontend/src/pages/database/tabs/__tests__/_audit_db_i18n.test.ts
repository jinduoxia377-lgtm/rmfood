import { describe, it, expect, afterAll } from 'vitest'
import i18n from '../../../../i18n'

/**
 * 【/databases i18n 重构只读审计】GraphTab / DataManagementTab / HerbsTab
 * 用真实 i18n 实例校验三语 blocks：无 CJK 泄漏、三语 key 树一致、关键 key 可解析。
 * 仅审计用，审计后删除。
 */

const PREFIX = 'pages.database.'
const CJK = /[\u4e00-\u9fff\u3400-\u4dbf\u3000-\u303f\uff00-\uffef]/

type Leaf = { key: string; value: string }

function collectLeaves(lang: string, block: string): Leaf[] {
  const bundle = i18n.getResourceBundle(lang, 'translation') as any
  const node = bundle?.pages?.database?.[block]
  if (!node) return []
  const leaves: Leaf[] = []
  const walk = (n: any, p: string) => {
    if (n === null || n === undefined) return
    if (typeof n === 'string') { leaves.push({ key: p, value: n }); return }
    if (typeof n === 'object') for (const k of Object.keys(n)) walk(n[k], p ? `${p}.${k}` : k)
  }
  walk(node, '')
  return leaves
}

describe('/databases i18n 审计', () => {
  afterAll(async () => { await i18n.changeLanguage('zh-CN') })

  const blocks = ['graph', 'dataMgmt', 'herbs', 'searchAnalytics']

  for (const block of blocks) {
    describe(`块 ${block}`, () => {
      it('三语块均存在且 key 数一致', async () => {
        const counts = await Promise.all(['zh-CN', 'en-US', 'de-DE'].map(async (lang) => {
          await i18n.changeLanguage(lang)
          return collectLeaves(lang, block).length
        }))
        expect(counts[0]).toBeGreaterThan(10)
        expect(counts[1]).toBe(counts[0])
        expect(counts[2]).toBe(counts[0])
      })

      it('en-US / de-DE 无中文泄漏', async () => {
        for (const lang of ['en-US', 'de-DE'] as const) {
          await i18n.changeLanguage(lang)
          const leaked = collectLeaves(lang, block).filter(l => CJK.test(l.value))
          expect(leaked, `${lang} ${block} 泄漏: ${leaked.map(l => l.key).join(',')}`).toEqual([])
        }
      })

      it('所有叶子可解析（非原始 key 回显）', async () => {
        for (const lang of ['zh-CN', 'en-US', 'de-DE'] as const) {
          await i18n.changeLanguage(lang)
          const leaked = collectLeaves(lang, block)
            .filter(l => i18n.t(`${PREFIX}${block}.${l.key}`) === `${PREFIX}${block}.${l.key}`)
          expect(leaked, `${lang} ${block} 未解析: ${leaked.map(l => l.key).join(',')}`).toEqual([])
        }
      })
    })
  }

  // 关键动态 key 抽查（组件里 PREFIX+变量 拼出的）
  describe('关键 key 抽查', () => {
    it.each([
      ['graph', 'nodes.herb'], ['graph', 'nodes.compound'], ['graph', 'stat.herbs'],
      ['graph', 'view.graph'], ['graph', 'layout.force'], ['graph', 'filter.allTypes'],
      ['dataMgmt', 'tabs.import'], ['herbs', 'col.latin'],
    ] as const)('%s.%s 三语可解析', async (block, key) => {
      for (const lang of ['zh-CN', 'en-US', 'de-DE'] as const) {
        await i18n.changeLanguage(lang)
        const full = `${PREFIX}${block}.${key}`
        const v = i18n.t(full)
        expect(v, `${lang} ${full}`).not.toBe(full)
      }
    })
  })
})
