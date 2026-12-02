/**
 * e2e_extraction_probe.test.ts — 用真实运行时响应实测前端提取管线
 *
 * 输入：D:/RMFOODFP/docs/reviews/e2e_chat_response.txt
 *   （由真实 POST /api/v1/ai/chat 响应的 content 字段原文保存而来，见 e2e 运行时诊断）
 *
 * 目的：判定 buildRecognizedFormulas 的双路径在真实数据上到底能提取几个配方、成分为何。
 * 只打印/断言，不修改业务源码。
 */
import { readFileSync } from 'fs'
import { describe, it } from 'vitest'

import { detectStructuredContent, resolveStructuredContent } from '@/components/ai/features/components/structured/utils'
import { extractFormulaFromContent, toAIRecognizedFormula } from '@/components/ai/features/services/formulaExtractorService'
import { extractAllFormulas } from '@/utils/formulaParser'

const REAL_CONTENT_PATH = 'D:/RMFOODFP/docs/reviews/e2e_chat_response.txt'
const realContent = readFileSync(REAL_CONTENT_PATH, 'utf8')

describe('E2E extraction probe (real runtime response)', () => {
  it('step0: 真实响应概况', () => {
    console.log('[probe] content length =', realContent.length)
    console.log('[probe] startsWith ```json =', realContent.trimStart().startsWith('```json'))
    console.log('[probe] contains "blocks" =', realContent.includes('"blocks"'))
    console.log('[probe] data-table 数量 =', (realContent.match(/"type":\s*"data-table"/g) || []).length)
  })

  it('step1: detectStructuredContent 能否解析', () => {
    const structured = detectStructuredContent(realContent)
    console.log('[probe][detectStructuredContent] result =', structured ? 'NOT NULL' : 'NULL')
    if (structured) {
      console.log('[probe][detectStructuredContent] responseType =', structured.responseType)
      console.log('[probe][detectStructuredContent] title =', structured.title)
      console.log('[probe][detectStructuredContent] blocks.length =', structured.blocks?.length)
      const types = (structured.blocks || []).map((b: any) => b.type)
      console.log('[probe][detectStructuredContent] block types =', JSON.stringify(types))
    }
    // 也测 resolveStructuredContent（与渲染同一五级链）
    const resolved = resolveStructuredContent(realContent)
    console.log('[probe][resolveStructuredContent] result =', resolved ? 'NOT NULL' : 'NULL', 'blocks =', resolved?.blocks?.length)
  })

  it('step2: extractFormulaFromContent 提取配方 + 成分', () => {
    const structured = detectStructuredContent(realContent)
    if (!structured) {
      console.log('[probe][extractFormulaFromContent] SKIP — structured 为 null')
      return
    }
    const extracted = extractFormulaFromContent(structured)
    console.log('[probe][extractFormulaFromContent] result =', extracted ? 'NOT NULL' : 'NULL')
    if (extracted) {
      console.log('[probe][extractFormulaFromContent] name =', extracted.name)
      console.log('[probe][extractFormulaFromContent] ingredients.length =', extracted.ingredients.length)
      console.log('[probe][extractFormulaFromContent] ingredients =', JSON.stringify(
        extracted.ingredients.map((i) => ({ name: i.name, dosage: i.dosage, role: i.role })), null, 0))
    }
  })

  it('step3: toAIRecognizedFormula + buildRecognizedFormulas 双路径模拟', () => {
    const structured = detectStructuredContent(realContent)
    let structuredFormulas: any[] = []
    if (structured) {
      const extracted = extractFormulaFromContent(structured)
      if (extracted) structuredFormulas = [extracted]
    }

    // 复刻 buildRecognizedFormulas 逻辑（useChatMessages.ts:33-74）
    let recognized: any[] = []
    if (Array.isArray(structuredFormulas) && structuredFormulas.length > 0) {
      const fromStructured = structuredFormulas.filter(Boolean).map((f) => toAIRecognizedFormula(f))
      const hasIngredients = fromStructured.some((f) => (f.ingredients?.length ?? 0) > 0)
      console.log('[probe][structured路径] 配方数 =', fromStructured.length,
        '| ingredientCount =', fromStructured.map((f) => f.ingredientCount),
        '| guard(有成分) =', hasIngredients)
      if (hasIngredients) {
        recognized = fromStructured
      }
    }
    if (recognized.length === 0) {
      console.log('[probe][结构化路径未产出含成分配方 → 走 markdown 兜底 extractAllFormulas]')
      const parsed = extractAllFormulas(realContent, 'e2e_msg')
      recognized = parsed.map((pf: any, idx: number) => ({
        id: `formula_e2e_msg_${(pf.name || '未命名').slice(0, 30)}_${idx}`,
        name: pf.name || '',
        ingredientCount: pf.ingredientCount || (pf.ingredients?.length ?? 0),
        ingredients: (pf.ingredients || []).map((i: any) => ({
          name: i.name,
          dosage: i.amount != null ? `${i.amount}${i.unit ?? ''}` : '',
        })),
      }))
    }
    console.log('[probe][buildRecognizedFormulas 最终] 配方数 =', recognized.length)
    recognized.forEach((f, i) => {
      console.log(`[probe][最终配方 #${i}] name=${f.name} ingredientCount=${f.ingredientCount ?? f.ingredients?.length} ingredients=`, JSON.stringify(f.ingredients))
    })
  })

  it('step4: extractAllFormulas 独立实测（markdown 兜底引擎）', () => {
    const parsed = extractAllFormulas(realContent, 'e2e_msg_direct')
    console.log('[probe][extractAllFormulas] 配方数 =', parsed.length)
    parsed.forEach((pf: any, i: number) => {
      console.log(`[probe][extractAllFormulas #${i}] name=${pf.name} ingredientCount=${pf.ingredientCount ?? pf.ingredients?.length}`, JSON.stringify(pf.ingredients))
    })
  })
})
