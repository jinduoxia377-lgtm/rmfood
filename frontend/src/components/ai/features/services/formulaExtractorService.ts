/**
 * formulaExtractorService — 从结构化聊天内容提取配方数据
 *
 * 功能：
 * 1. 从 StructuredContent JSON 中提取配方信息
 * 2. 从 Markdown 文本中解析表格数据
 * 3. 构建完整的 FormulaCandidate 对象
 *
 * 用法：
 * ```ts
 * const formula = extractFormulaFromContent(structuredContent)
 * if (formula) {
 *   await saveFormula(formula)
 * }
 * ```
 */
import { logger } from '@/utils/safeLogger'
import type { StructuredContent } from '../components/structured/types'
import type { AIRecognizedFormula } from '@/types/ai.types'
import {
  FES_EFFECT_MIN_LENGTH,
  FES_TABLE_MIN_CELLS,
  FES_CONFIDENCE_WITH_INGREDIENTS,
  FES_CONFIDENCE_NO_INGREDIENTS,
} from '@/config/ai/constants'

/** 从 content-block 中提取的配方成分 */
export interface ExtractedIngredient {
  name: string
  dosage: string
  function: string
  role?: '君' | '臣' | '佐' | '使'
  /** 性味归经（专业配方设计卡 data-table 列） */
  natureFlavor?: string
  /** 功效成分（活性物质） */
  activeCompound?: string
  /** 作用机理 */
  mechanism?: string
}

/** 从结构化内容提取的完整配方 */
export interface ExtractedFormula {
  name: string
  description: string
  ingredients: ExtractedIngredient[]
  /** 多维评分数据 */
  scores?: Record<string, number>
  /** 配伍思路 */
  rationale?: string
  /** 注意事项 */
  precautions?: string[]
  /** 生产工艺 */
  productionSteps?: string[]
  /** 预期功效 */
  expectedEffects?: string[]
  /** 服用建议（含周期） */
  dosageAdvice?: string
  /** 监测与迭代建议 */
  monitoringAdvice?: string
  /** 参考文献 */
  references?: string[]
  /** 来源 block 的原始数据 */
  rawContent?: StructuredContent
}

/**
 * 列 key/label 归一化匹配。
 *
 * LLM 输出的 data-table 列名常有变体（ingredient / 成分 / 名称 / 药材 …）。
 * 原实现对每个字段只硬编码单个 key（如仅 'name'），列名漂移时 `row[nameKey]`
 * 取不到值、成分被 `.filter(row => row[nameKey])` 静默丢弃。
 * 此函数按 key 或 label（忽略大小写、去空白）匹配一组别名，命中即返回真实列 key。
 */
function findColumnKey(
  columns: Array<{ key: string; label: string }>,
  aliases: readonly string[],
  fallback: string,
): string {
  const norm = (s: unknown) => (typeof s === 'string' ? s.trim().toLowerCase() : '')
  for (const col of columns) {
    const candidates = [norm(col.key), norm(col.label)]
    if (candidates.some(c => c !== '' && aliases.includes(c))) {
      return col.key
    }
  }
  return fallback
}

/** 各字段接受的列名别名（已归一化为小写） */
const COLUMN_ALIASES = {
  name: ['name', 'ingredient', 'ingredientname', 'ingredient_name', 'herbname', 'herb', '组分', '成分', '成分名称', '名称', '药材', '原料', '中文名称'],
  dosage: ['dosage', 'dose', 'amount', 'content', '含量', '用量', '剂量', '用法用量'],
  function: ['function', 'efficacy', 'effect', '功能', '功效', '作用', '功能主治'],
  role: ['role', '配伍角色', '角色', '君臣佐使'],
  natureFlavor: ['nature_flavor', 'natureflavor', '性味', '性味归经', '性味功效'],
  activeCompound: ['active_compound', 'activecompound', '活性成分', '功效成分', '活性物质'],
  mechanism: ['mechanism', '机理', '作用机理', '机制'],
} as const

/**
 * 从 StructuredContent 中提取配方
 *
 * 提取策略：
 * 1. header block → 配方名称 + 描述
 * 2. data-table block → 成分列表
 * 3. metrics block → 多维评分
 * 4. callout blocks → 配伍思路/注意事项/功效
 * 5. list block → 生产工艺步骤
 */
export function extractFormulaFromContent(content: StructuredContent): ExtractedFormula | null {
  if (!content || !Array.isArray(content.blocks) || content.blocks.length === 0) {
    return null
  }

  const formula: ExtractedFormula = {
    name: '',
    description: '',
    ingredients: [],
    scores: {},
    rationale: '',
    precautions: [],
    productionSteps: [],
    expectedEffects: [],
    dosageAdvice: '',
    monitoringAdvice: '',
    references: [],
    rawContent: content,
  }

  // P0 修复：一张配方卡可能含多个 data-table（配方组成/剂量安全性/营养成分/活性成分/靶点通路/个体化调整…）。
  // 旧逻辑对每个 data-table 都 `formula.ingredients = ...`（覆盖），导致真正的「配方组成」
  // 被后面的分析表清空/退化（实测：4 味精确克重 10g/10g/10g/3g 被覆盖成 2 味范围剂量 5-10g）。
  // 现只采纳「配方组成」表（标题含配方/组成，或首个含名称+剂量的表），后续分析表不再覆盖。
  let compositionTableFound = false

  for (const block of content.blocks) {
    switch (block.type) {
      case 'header': {
        const h = block.data as { title?: string; description?: string }
        if (h.title) formula.name = h.title.replace(/^[🧪💊🍵🥤]?\s*/u, '')
        if (h.description) formula.description = h.description
        break
      }

      case 'data-table': {
        const dt = block.data as {
          title?: string
          columns?: Array<{ key: string; label: string }>
          rows?: Array<Record<string, unknown>>
        }
        if (dt.columns && dt.rows) {
          const nameKey = findColumnKey(dt.columns, COLUMN_ALIASES.name, 'name')
          const dosageKey = findColumnKey(dt.columns, COLUMN_ALIASES.dosage, 'dosage')
          const funcKey = findColumnKey(dt.columns, COLUMN_ALIASES.function, 'function')
          const roleKey = findColumnKey(dt.columns, COLUMN_ALIASES.role, 'role')
          const natureFlavorKey = findColumnKey(dt.columns, COLUMN_ALIASES.natureFlavor, 'nature_flavor')
          const activeCompoundKey = findColumnKey(dt.columns, COLUMN_ALIASES.activeCompound, 'active_compound')
          const mechanismKey = findColumnKey(dt.columns, COLUMN_ALIASES.mechanism, 'mechanism')

          const candidateIngredients = dt.rows
            .filter(row => row[nameKey])
            .map(row => ({
              name: String(row[nameKey] ?? ''),
              dosage: String(row[dosageKey] ?? ''),
              function: String(row[funcKey] ?? ''),
              role: row[roleKey] as ExtractedIngredient['role'],
              natureFlavor: row[natureFlavorKey] ? String(row[natureFlavorKey]) : undefined,
              activeCompound: row[activeCompoundKey] ? String(row[activeCompoundKey]) : undefined,
              mechanism: row[mechanismKey] ? String(row[mechanismKey]) : undefined,
            }))

          // 空候选（无名称列内容）→ 非配方组成表，跳过
          if (candidateIngredients.length === 0) break

          // 判定"配方组成"表：标题含配方/组成/组方，或行内含剂量
          const tableTitle = String(dt.title || '')
          const titleIsComposition = /配方|组成|组方|方剂/.test(tableTitle)
          const hasDosage = candidateIngredients.some(i => i.dosage)
          const isComposition = titleIsComposition || hasDosage

          // 非组成表（如靶点-通路、纯营养成分）不作为配方组成
          if (!isComposition) break
          // 已采纳组成表后，仅"标题明确为配方组成"的表可覆盖；其余分析表一律跳过
          if (compositionTableFound && !titleIsComposition) break

          formula.ingredients = candidateIngredients
          compositionTableFound = true
        }
        break
      }

      case 'metrics': {
        const m = block.data as { items?: Array<{ label: string; value: number }> }
        if (m.items) {
          formula.scores = Object.fromEntries(
            m.items.map(i => [i.label, typeof i.value === 'number' ? i.value : parseFloat(String(i.value)) || 0])
          )
        }
        break
      }

      case 'callout': {
        const c = block.data as { variant?: string; title?: string; content?: string }
        if (!c.content) break
        const lowerTitle = (c.title || '').toLowerCase()
        const lowerVariant = (c.variant || '').toLowerCase()

        if (lowerTitle.includes('配伍') || lowerTitle.includes('思路')) {
          formula.rationale = c.content
        } else if (lowerTitle.includes('注意') || lowerVariant === 'warning') {
          // 解析注意事项为数组
          const lines = c.content.split(/(?=\d+[.、])/).filter(s => s.trim())
          formula.precautions = lines.map(l => l.trim()).filter(Boolean)
        } else if (lowerTitle.includes('监测') || lowerTitle.includes('迭代') || lowerTitle.includes('复查')) {
          // 监测与迭代建议
          formula.monitoringAdvice = c.content
        } else if (lowerTitle.includes('预期') || lowerTitle.includes('功效')) {
          const lines = c.content.split(/[；;。]/).filter(s => s.trim().length > FES_EFFECT_MIN_LENGTH)
          formula.expectedEffects = lines.map(l => l.trim()).filter(Boolean)
        } else if (lowerTitle.includes('总结') || lowerVariant === 'summary') {
          // 保存为备选描述
          if (!formula.description) formula.description = c.content
        }
        break
      }

      case 'list': {
        const l = block.data as { variant?: string; title?: string; items?: Array<{ label: string; description?: string }> }
        if (l.items && l.items.length > 0) {
          const lowerTitle = (l.title || '').toLowerCase()
          const lowerVariant = (l.variant || '').toLowerCase()
          const firstLabel = l.items[0].label

          // 制备工艺 SOP（variant=number 或标题含「工艺/SOP」）
          if (lowerTitle.includes('工艺') || lowerTitle.includes('sop') || lowerVariant === 'number' && !lowerTitle.includes('参考')) {
            formula.productionSteps = l.items.map(i => `${i.label}${i.description ? '：' + i.description : ''}`)
          } else if (lowerTitle.includes('参考') || lowerVariant === 'analysis' || firstLabel.includes('药典') || firstLabel.includes('文献')) {
            // 参考文献
            formula.references = l.items.map(i => (i.description ? `${i.label}：${i.description}` : i.label)).filter(Boolean)
          } else if (firstLabel.includes('原料') || firstLabel.includes('水处理') || firstLabel.includes('溶解')) {
            // 兼容旧协议：生产工艺
            formula.productionSteps = l.items.map(i => `${i.label}${i.description ? '：' + i.description : ''}`)
          }
        }
        break
      }

      case 'timeline': {
        const t = block.data as {
          title?: string
          duration_days?: number
          phases?: Array<{ key: string; label: string; days: number[] }>
          items?: Array<{ day?: number; phase?: string; title?: string; description?: string; dosage?: string }>
        }
        if (t) {
          const parts: string[] = []
          if (t.title) parts.push(t.title)
          if (t.duration_days) parts.push(`周期 ${t.duration_days} 天`)
          if (t.phases?.length) {
            parts.push(
              t.phases.map(p => `${p.label}(${p.days?.[0] ?? '-'}-${p.days?.[1] ?? ''}天)`).join(' / ')
            )
          }
          if (t.items?.length) {
            parts.push(t.items.map(i => [i.day ? `第${i.day}天` : '', i.title, i.dosage].filter(Boolean).join('：')).join('；'))
          }
          formula.dosageAdvice = parts.join('。')
        }
        break
      }
    }
  }

  // 如果未从 data-table 提取到成分，尝试从 ingredients detail blocks 提取
  if (formula.ingredients.length === 0) {
    for (const block of content.blocks) {
      if (block.type === 'ingredient-detail') {
        const d = block.data as { name?: string; dosage_range?: string; efficacy?: string }
        if (d.name) {
          formula.ingredients.push({
            name: d.name,
            dosage: d.dosage_range || '',
            function: d.efficacy || '',
          })
        }
      }
    }
  }

  // 基本验证
  if (!formula.name && formula.ingredients.length === 0) {
    logger.warn('[formulaExtractor] 未能从内容中提取有效配方:', content)
    return null
  }

  logger.info('[formulaExtractor] 提取配方成功:', {
    name: formula.name,
    ingredientCount: formula.ingredients.length,
  })

  return formula
}

/**
 * 从 Markdown 文本中解析配方表格
 * 兼容旧版 Markdown 格式输出
 */
export function extractFormulaFromMarkdown(text: string): ExtractedFormula | null {
  const formula: ExtractedFormula = {
    name: '',
    description: '',
    ingredients: [],
    scores: {},
    rationale: '',
    precautions: [],
    productionSteps: [],
    expectedEffects: [],
    dosageAdvice: '',
  }

  // 提取配方名称（标题行）
  const titleMatch = text.match(/^#\s+(.+)$/m)
  if (titleMatch) {
    formula.name = titleMatch[1].replace(/^[🧪💊🍵🥤]?\s*/u, '').trim()
  }

  // 解析表格
  const tableLines = text.match(/\|(.+)\|[\s\S]*?\|(?:[-:| ]+)\|([\s\S]*?)(?=\n\s*\|.*?:|$)/)
  if (tableLines) {
    const rows = tableLines[2].split('\n').filter(l => l.trim().startsWith('|'))
    for (const row of rows) {
      const cells = row.split('|').filter(c => c.trim())
      if (cells.length >= FES_TABLE_MIN_CELLS) {
        formula.ingredients.push({
          name: cells[0]?.trim() || '',
          dosage: cells[1]?.trim() || '',
          function: cells[2]?.trim() || '',
        })
      }
    }
  }

  // 提取注意事项
  const warningMatch = text.match(/####\s*注意事项[\s\S]*?(?=####|$)/)
  if (warningMatch) {
    const lines = warningMatch[0].split('\n').filter(l => l.trim().startsWith('-') || l.trim().match(/^\d+\./))
    formula.precautions = lines.map(l => l.replace(/^[-\d.]+\s*/, '').trim()).filter(Boolean)
  }

  return formula.ingredients.length > 0 ? formula : null
}

/**
 * 将提取的配方转换为 AIRecognizedFormula 格式
 * 以便直接保存到 formulaIndex
 */
export function toAIRecognizedFormula(extracted: ExtractedFormula): AIRecognizedFormula {
  return {
    id: '',
    name: extracted.name || '未命名配方',
    ingredientCount: extracted.ingredients.length,
    confidence: extracted.ingredients.length > 0 ? FES_CONFIDENCE_WITH_INGREDIENTS : FES_CONFIDENCE_NO_INGREDIENTS,
    sourceMessageId: '',
    parsedAt: new Date(),
    rawData: {} as AIRecognizedFormula['rawData'],
    ingredients: extracted.ingredients.map(i => ({
      name: i.name,
      dosage: i.dosage,
      role: i.role,
    })),
  }
}

/**
 * 生成配方的唯一 ID
 */
export function generateFormulaId(name: string, timestamp: number = Date.now()): string {
  const slug = name
    .replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, '-')
    .slice(0, 20)
    .toLowerCase()
  return `formula_${slug}_${timestamp}`
}
