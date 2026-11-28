import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import i18n from '../../../../i18n'

/**
 * 【端到端渲染文本验证·肽分析器 i18n】
 * 目的：不依赖 ECharts 真实渲染（jsdom 下 ECharts 停在 skeleton），改为直接用真实 i18n 实例
 * 验证「分析器会渲染出的每一段文本」在 en-US / de-DE 下：
 *   1) 已解析（非原始 key 回显，如 pages.database.peptide.xxx）
 *   2) 无中文字符泄漏（en/de 绝不能出现 CJK）
 *   3) 复数（count=1 vs count=2）走对分支
 *   4) 占位符插值正确
 * 覆盖静态 key + 所有 KEY 映射的动态 key（等价于验证所有会渲染的文本）。
 */

const PREFIX = 'pages.database.peptide.'

type Leaf = { key: string; value: string }

/** 深度遍历 peptide 子树，收集所有叶子（字符串）节点的完整 key 与值 */
function collectLeaves(lang: string): Leaf[] {
  const bundle = i18n.getResourceBundle(lang, 'translation') as any
  const peptide = bundle?.pages?.database?.peptide
  expect(peptide).toBeTruthy()
  const leaves: Leaf[] = []
  const walk = (node: any, path: string) => {
    if (node === null || node === undefined) return
    if (typeof node === 'string') {
      leaves.push({ key: path, value: node })
      return
    }
    if (typeof node === 'object') {
      for (const k of Object.keys(node)) walk(node[k], path ? `${path}.${k}` : k)
    }
  }
  walk(peptide, '')
  return leaves.map(l => ({ key: `${PREFIX}${l.key}`, value: l.value }))
}

const CJK = /[\u4e00-\u9fff\u3400-\u4dbf\u3000-\u303f\uff00-\uffef]/

describe('肽分析器 i18n 端到端渲染文本验证', () => {
  afterAll(async () => {
    // 还原默认语言，避免污染其它测试
    await i18n.changeLanguage('zh-CN')
  })

  for (const lang of ['en-US', 'de-DE'] as const) {
    describe(`语言 ${lang}`, () => {
      beforeAll(async () => {
        await i18n.changeLanguage(lang)
      })

      it('peptide 子树存在且非空', () => {
        const leaves = collectLeaves(lang)
        expect(leaves.length).toBeGreaterThan(50)
      })

      it('所有叶子均已解析（无原始 key 回显）', () => {
        const leaves = collectLeaves(lang)
        const leaked: string[] = []
        for (const { key } of leaves) {
          const resolved = i18n.t(key)
          // 原始 key 回显 = t() 返回了 key 路径本身
          if (resolved === key) leaked.push(key)
        }
        expect(leaked).toEqual([])
      })

      it('所有叶子均无中文字符泄漏', () => {
        const leaves = collectLeaves(lang)
        const cjkLeak: { key: string; value: string }[] = []
        for (const { key, value } of leaves) {
          if (CJK.test(value)) cjkLeak.push({ key, value })
        }
        expect(cjkLeak).toEqual([])
      })

      it('t() 解析结果同样无中文泄漏（含插值路径）', () => {
        const leaves = collectLeaves(lang)
        const cjkLeak: { key: string; resolved: string }[] = []
        for (const { key } of leaves) {
          const resolved = i18n.t(key, { count: 2, n: 3, base: 1, adjusted: 2, value: 1, dbs: 'X' } as any)
          if (typeof resolved === 'string' && CJK.test(resolved)) cjkLeak.push({ key, resolved })
        }
        expect(cjkLeak).toEqual([])
      })
    })
  }

  describe('复数分支（en-US / de-DE）', () => {
    it.each([
      ['en-US', 'db.externalSource', 1, '1 record'],
      ['en-US', 'db.externalSource', 2, '2 records'],
      ['en-US', 'ext.hitCount', 1, '1 record'],
      ['de-DE', 'db.externalSource', 1, '1 Eintrag'],
      ['de-DE', 'db.externalSource', 2, '2 Einträge'],
      ['de-DE', 'ext.hitCount', 1, '1 Eintrag'],
    ] as [string, string, number, string][])(
      '%s %s count=%i → 含 "%s"',
      async (lang, key, count, expected) => {
        await i18n.changeLanguage(lang)
        const out = i18n.t(`${PREFIX}${key}`, { count, dbs: 'X' })
        expect(out).toContain(expected)
        expect(CJK.test(out as string)).toBe(false)
      }
    )

    it('zh-CN 单形式（无 _one/_other 分支，同一模板插值 {{count}}）', async () => {
      await i18n.changeLanguage('zh-CN')
      // zh-CN 无复数分支：应仍用 externalSource 单模板，{{count}} 被插值进同一句式
      const one = i18n.t(`${PREFIX}db.externalSource`, { count: 1, dbs: 'X' })
      const two = i18n.t(`${PREFIX}db.externalSource`, { count: 2, dbs: 'X' })
      expect(CJK.test(one as string)).toBe(true)                 // 含中文
      expect(one).toContain('共 1 条')                            // count 已插值
      expect(two).toContain('共 2 条')
      // 同一模板：去掉数字后两句式完全一致（证明没有走不同分支）
      const norm = (s: string) => s.replace(/\d+/, 'N')
      expect(norm(one as string)).toBe(norm(two as string))
    })

    it('复数 key 存在性：zh-CN 无 _one/_other，en/de 有', async () => {
      const peptide = (lang: string) => (i18n.getResourceBundle(lang, 'translation') as any).pages.database.peptide
      // zh-CN：单形式，无复数分支 key（externalSource 在 db 块，hitCount 在 ext 块）
      expect(peptide('zh-CN').db.externalSource_one).toBeUndefined()
      expect(peptide('zh-CN').db.externalSource_other).toBeUndefined()
      expect(peptide('zh-CN').db.externalSource).toBeTruthy()
      expect(peptide('zh-CN').ext.hitCount_one).toBeUndefined()
      expect(peptide('zh-CN').ext.hitCount).toBeTruthy()
      // en-US / de-DE：有复数分支
      for (const lang of ['en-US', 'de-DE'] as const) {
        expect(peptide(lang).db.externalSource_one).toBeTruthy()
        expect(peptide(lang).db.externalSource_other).toBeTruthy()
        expect(peptide(lang).ext.hitCount_one).toBeTruthy()
        expect(peptide(lang).ext.hitCount_other).toBeTruthy()
      }
    })
  })

  describe('协同药材按钮（显示/查询值分离）', () => {
    const HERBS = ['huangqi', 'renshen', 'gouqizi', 'shanzha', 'juhua', 'gegen', 'suanzaoren', 'lingzhi']

    it.each(['en-US', 'de-DE'] as const)('%s 药材显示标签均无中文泄漏', async (lang) => {
      await i18n.changeLanguage(lang)
      for (const h of HERBS) {
        const label = i18n.t(`${PREFIX}synergy.herb.${h}`)
        expect(label).not.toBe(`${PREFIX}synergy.herb.${h}`) // 已解析
        expect(CJK.test(label as string)).toBe(false)          // 无中文
      }
    })

    it.each(['en-US', 'de-DE'] as const)('%s herbPlaceholder 已本地化', async (lang) => {
      await i18n.changeLanguage(lang)
      const ph = i18n.t(`${PREFIX}synergy.herbPlaceholder`)
      expect(ph).not.toBe(`${PREFIX}synergy.herbPlaceholder`)
      expect(CJK.test(ph as string)).toBe(false)
    })

    it('zh-CN 药材显示标签为中文（药材本名，属预期）', async () => {
      await i18n.changeLanguage('zh-CN')
      expect(i18n.t(`${PREFIX}synergy.herb.huangqi`)).toBe('黄芪')
      expect(i18n.t(`${PREFIX}synergy.herb.lingzhi`)).toBe('灵芝')
    })
  })

  describe('realSource 新增 key 三语一致存在', () => {
    it.each(['zh-CN', 'en-US', 'de-DE'] as const)('%s statusTitle/searchFailed/authors 已解析', async (lang) => {
      await i18n.changeLanguage(lang)
      for (const k of ['realSource.statusTitle', 'realSource.searchFailed', 'realSource.authors']) {
        const v = i18n.t(`${PREFIX}${k}`)
        expect(v).not.toBe(`${PREFIX}${k}`)
      }
    })
  })
})
