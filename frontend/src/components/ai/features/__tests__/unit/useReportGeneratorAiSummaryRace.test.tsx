/**
 * useReportGenerator AI 摘要闭包竞态回归测试
 *
 * Bug：handleGenerateReport 里 setReportData(report)（异步批处理）后紧接调用
 * generateAISummary()，而 generateAISummary 闭包捕获的 reportData 仍是旧值（null），
 * 开头 `if (!reportData) return ''` 提前返回，导致真实浏览器里 POST /report/ai-summary
 * 从未发出，弹窗/导出一直用启发式降级摘要。
 *
 * 修复：新增 reportDataRef，在 handleGenerateReport 里 setReportData 后同步赋值
 * reportDataRef.current = report，generateAISummary 改读 ref。
 *
 * 本测试锁定该竞态：renderHook 后同步触发 handleGenerateReport，无需等待重渲染，
 * 断言 generateAISummary 真正执行（发起 ai-summary 调用 / 返回非空摘要），而非提前 ''。
 */
import '@testing-library/jest-dom'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import {
  useReportGenerator,
} from '../../hooks/useReportGenerator'
import {
  analyzeFormulaReport,
  generateReportAiSummary,
} from '../../services/reportAnalysisApi'
import type { AIRecognizedFormula } from '@/types/ai.types'

// ===== Mock 后端分析 / AI 摘要客户端 =====
vi.mock('../../services/reportAnalysisApi', () => ({
  analyzeFormulaReport: vi.fn(),
  generateReportAiSummary: vi.fn(),
  shouldFallbackToHeuristicSummary: vi.fn((r: { success: boolean; summary: string | null; fallback_available?: boolean }) =>
    !r.success || !r.summary || r.fallback_available === true),
}))

const formula: AIRecognizedFormula = {
  id: 'f1',
  name: '补气方',
  ingredientCount: 2,
  confidence: 0.9,
  sourceMessageId: 'm1',
  parsedAt: new Date(),
  rawData: {} as never,
  ingredients: [
    { name: '黄芪', dosage: '15g' },
    { name: '当归', dosage: '10g' },
  ],
  tags: ['补气'],
}

describe('useReportGenerator AI 摘要闭包竞态', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('handleGenerateReport 后 generateAISummary 应真正发起 ai-summary 并返回真 LLM 摘要（非提前 return \'\'）', async () => {
    // 后端 analyze 成功 → 存入 lastAnalysisRef，触发真 AI 分支
    vi.mocked(analyzeFormulaReport).mockResolvedValue({
      success: true,
      ingredient_count: 2,
      formula_name: '补气方',
      target_population: 'adult',
      synergy: { available: false },
      compatibility: { available: false },
      sensory: { available: false },
      pending_dimensions: [],
    } as never)
    // 后端 ai-summary 返回真 LLM 摘要
    vi.mocked(generateReportAiSummary).mockResolvedValue({
      success: true,
      summary: '本方黄芪配当归，补气生血，协同增效。',
      fallback_available: false,
    })

    const { result } = renderHook(() => useReportGenerator(new Map([['f1', formula]])))

    // 关键：同步在 handleGenerateReport 的 act 内完成，模拟真实"点生成报告"流程，
    // generateAISummary 在 setReportData 尚未重渲染时即被调用（这正是竞态现场）。
    await act(async () => {
      await result.current.handleGenerateReport('f1')
    })

    // ai-summary 必须真的被发起（修复前因提前 return '' 而从未调用）
    expect(generateReportAiSummary).toHaveBeenCalledTimes(1)
    const summary = await result.current.generateAISummary()
    expect(summary).toBe('本方黄芪配当归，补气生血，协同增效。')
  })

  it('后端不可用时 generateAISummary 应回退到非空规则摘要（不提前 return \'\'）', async () => {
    // analyze 抛错 → lastAnalysisRef 为 null → 走规则摘要分支
    vi.mocked(analyzeFormulaReport).mockRejectedValue(new Error('backend down'))

    const { result } = renderHook(() => useReportGenerator(new Map([['f1', formula]])))

    let summary = ''
    await act(async () => {
      await result.current.handleGenerateReport('f1')
      summary = await result.current.generateAISummary()
    })

    // 修复前：reportData 闭包为 null → 提前 return ''。修复后应产出非空规则摘要。
    expect(summary).not.toBe('')
    expect(summary).toContain('补气方')
    expect(summary).toContain('核心发现')
  })
})
