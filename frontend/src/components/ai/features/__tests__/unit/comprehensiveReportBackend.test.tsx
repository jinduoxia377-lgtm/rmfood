/**
 * 综合报告（多配方）路径接入后端真实分析/AI 的测试
 *
 * 锚定一致性缺口：此前综合报告纯客户端统计，未接后端 analyze/AI 摘要，
 * 比单配方报告浅。本测试锁定：
 * - generateComprehensiveReport 协同章节暴露 radarData(6维)+mechanismDescription 诚实占位，
 *   供 applyBackendAnalysisToSections 追加真实结论（与单配方渲染契约一致）。
 * - 综合路径在 enableAIAnalysis 时调用后端 /ai/formula/report/analyze（合并全部配方成分），
 *   并复用 applyBackendAnalysisToSections 把真实结论写入协同章节。
 * - 后端可用时 generateAISummary 走真 LLM（/ai/formula/report/ai-summary）。
 * - 后端不可用/失败时优雅降级：保留客户端综合报告，AI 摘要降级到规则摘要。
 * 诚实优先：后端未返回维度保持 pending，绝不编造。
 */
import '@testing-library/jest-dom'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import api from '@/api/client'
import { generateComprehensiveReport } from '../../utils/reportEngine'
import { useReportGenerator } from '../../hooks/useReportGenerator'
import type { AIRecognizedFormula, ReportSection } from '@/types/ai.types'

// ===== Mock axios 客户端 =====
vi.mock('@/api/client', () => ({
  default: { post: vi.fn(), get: vi.fn() },
}))

function makeFormula(overrides: Partial<AIRecognizedFormula>): AIRecognizedFormula {
  return {
    id: 'f1',
    name: '配方A',
    ingredientCount: 2,
    confidence: 0.9,
    sourceMessageId: 'm1',
    parsedAt: new Date(),
    rawData: {} as never,
    ingredients: [
      { name: '黄芪', dosage: '15g' },
      { name: '当归', dosage: '10g' },
    ],
    ...overrides,
  } as AIRecognizedFormula
}

function getSection(sections: ReportSection[], type: string): ReportSection {
  const s = sections.find(x => x.type === type)
  expect(s, `缺少 ${type} 章节`).toBeDefined()
  return s!
}

const backendAnalysis = {
  success: true,
  ingredient_count: 3,
  target_population: 'adult',
  synergy: {
    available: true,
    pair_count: 1,
    pairs: [{
      ingredient_pair: ['黄芪', '当归'],
      overall_si: 0.72,
      dominant_mechanism: 'taste_matrix',
      dominant_mechanism_label: '味觉矩阵',
      mechanisms: [],
      data_coverage: { has_taste_data: true, has_network_targets: false, note: '覆盖味觉库' },
    }],
    mean_si: 0.72,
    max_si: 0.72,
    min_si: 0.72,
  },
  compatibility: { available: true, overall_score: 88, passed_checks: 9, total_checks: 10, issues: [] },
  sensory: { available: true, scores: { overall: 7.5, taste: 7, flavor: 8, mouthfeel: 7, appearance: 8 }, pros: ['口感协调'], cons: [] },
  pending_dimensions: ['稳定性', '合规性'],
}

describe('generateComprehensiveReport 协同章节诚实占位', () => {
  it('协同章节含 radarData(6维) + mechanismDescription(诚实占位)，供追加真实结论', () => {
    const report = generateComprehensiveReport([
      makeFormula({ id: 'f1', name: 'A' }),
      makeFormula({ id: 'f2', name: 'B' }),
    ])
    const c = getSection(report.sections, 'synergy-assessment').content ?? {}
    expect(Array.isArray(c.radarData)).toBe(true)
    expect(c.radarData.length).toBeGreaterThan(0)
    expect(c.radarData[0].scores.length).toBe(6)
    // 诚实化：六维 value 一律 0（待评估占位），不编造
    c.radarData[0].scores.forEach((s: { value: number }) => expect(s.value).toBe(0))
    expect(typeof c.mechanismDescription).toBe('string')
    expect(c.mechanismDescription.length).toBeGreaterThan(0)
  })
})

describe('useReportGenerator 综合路径接入后端', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('enableAIAnalysis 时调后端 analyze（合并全部配方成分）并把真实结论写入协同章节 + 走真 AI 摘要', async () => {
    const postMock = vi.mocked(api.post)
    postMock.mockImplementation(async (url: string) => {
      if (url === '/ai/formula/report/analyze') return { data: backendAnalysis }
      if (url === '/ai/formula/report/ai-summary') {
        return { data: { success: true, summary: '真实AI执行摘要', fallback_available: false } }
      }
      return { data: {} }
    })

    const formulas = new Map([
      ['f1', makeFormula({ id: 'f1', name: 'A' })],
      ['f2', makeFormula({ id: 'f2', name: 'B', ingredients: [{ name: '枸杞', dosage: '12g' }] })],
    ])
    const { result } = renderHook(() => useReportGenerator(formulas, { enableAIAnalysis: true }))

    await act(async () => {
      await result.current.handleGenerateReport()
    })

    // 调用了后端 analyze
    const analyzeCall = postMock.mock.calls.find(c => c[0] === '/ai/formula/report/analyze')
    expect(analyzeCall).toBeDefined()
    const req = analyzeCall![1] as { ingredients: { name: string }[]; formula_name: string }
    // 合并了两个配方的全部成分（黄芪/当归/枸杞）
    const names = req.ingredients.map(i => i.name)
    expect(names).toEqual(expect.arrayContaining(['黄芪', '当归', '枸杞']))
    expect(req.formula_name).toContain('综合报告')

    // 报告协同章节被写入后端真实结论（SI 0.720）
    const report = result.current.reportData
    expect(report).not.toBeNull()
    const synContent = getSection(report!.sections, 'synergy-assessment').content ?? {}
    expect(synContent.mechanismDescription).toContain('0.720')
    expect(synContent.mechanismDescription).toContain('黄芪 + 当归')

    // AI 摘要走真 LLM（报告已提交后调用，lastAnalysisRef 已持有后端分析结果）
    await act(async () => {
      await result.current.generateAISummary()
    })
    expect(postMock.mock.calls.some(c => c[0] === '/ai/formula/report/ai-summary')).toBe(true)
    expect(result.current.aiSummary).toBe('真实AI执行摘要')
  })

  it('后端不可用时优雅降级：保留客户端综合报告，AI 摘要降级规则摘要', async () => {
    const postMock = vi.mocked(api.post)
    postMock.mockRejectedValue(new Error('network down'))

    const formulas = new Map([['f1', makeFormula({ id: 'f1', name: 'A' })]])
    const { result } = renderHook(() => useReportGenerator(formulas, { enableAIAnalysis: true }))

    await act(async () => {
      await result.current.handleGenerateReport()
    })

    // 报告仍生成（客户端综合统计），协同章节保留诚实占位（未被后端结论污染）
    const report = result.current.reportData
    expect(report).not.toBeNull()
    const synContent = getSection(report!.sections, 'synergy-assessment').content ?? {}
    expect(synContent.mechanismDescription).not.toContain('0.720')

    // AI 摘要降级到规则摘要（显式调用，后端不可用 → 规则摘要，不含"真实AI执行摘要"）
    await act(async () => {
      await result.current.generateAISummary()
    })
    expect(result.current.aiSummary).not.toBe('真实AI执行摘要')
    expect(result.current.aiSummary).not.toBeNull()
  })
})
