/**
 * 真实资源树注册断言：导入编译后的三语 resources，验证本轮新增的关键 key 真存在。
 * mimic 组件真实 t() 调用路径（i18next 默认 ns=translation）。
 */
import { describe, it, expect } from 'vitest'
import zhCN from '@/i18n/zh-CN'
import enUS from '@/i18n/en-US'
import deDE from '@/i18n/de-DE'

// 组件实际调用 t('formula.detail.xxx')，i18next 默认 ns=translation，
// 资源树挂载在 translation 命名空间，但 formula.ts 根 key 是 formula，
// 且 zh-CN/index.ts 把它合并进 pages.formula → 完整路径 pages.formula.formula.detail...
const trees: Record<string, any> = { 'zh-CN': zhCN, 'en-US': enUS, 'de-DE': deDE }

// 组件 t() 默认 ns=translation，i18next 查 resources[lng].translation.<key>。
// 资源树：translation.pages.formula.detail...（formula 合并进 pages.formula）。
const keys = [
  'translation.pages.formula.detail.actions.backToList',
  'translation.pages.formula.detail.actions.delete',
  'translation.pages.formula.detail.mechanismBlock.heading',
  'translation.pages.formula.detail.deepAnalysis.optimize',
  'translation.pages.formula.detail.deleteConfirm.confirmDelete',
  'translation.pages.formula.detail.peptideTable.heading',
  'translation.pages.formula.detail.stepsBlock.addStep',
  'translation.pages.formula.detail.compareModal.formulaCompare',
  'translation.pages.formula.detail.analysisCard.synergy',
  'translation.pages.formula.detail.audit.reject',
]

function get(obj: any, path: string) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj)
}

describe('本轮新增 i18n key 真实注册验证', () => {
  for (const lang of Object.keys(trees)) {
    it(`${lang}: 关键 key 均已注册为字符串（非 undefined）`, () => {
      for (const key of keys) {
        const val = get(trees[lang], key)
        expect(val, `${lang} 缺 key: ${key}`).toBeTruthy()
        expect(typeof val, `${lang} key 非字符串: ${key}`).toBe('string')
      }
    })
  }
})