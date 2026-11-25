/**
 * P0-5 辨证推理透明化（生成结果页）——诚实降级契约测试
 *
 * 背景：生成结果卡片（NeuralResultCard，FormulaResultsPro 复用）与学术报告弹窗
 * （AcademicReportEnhanced）此前完全不渲染辨证/体质/推理链，也无「参考非诊断」标注。
 * P0-5 新增 SyndromeReasoningSummary 组件接入两处，复用后端 SyndromeInductionEngine
 * 已落库真值（candidate.syndrome_reasoning）。
 *
 * 诚实红线（与详情页 FormulaDetailPage 同一契约）：
 *   - syndrome_reasoning 缺失（老配方/降级兜底路径后端未附加）→ 整段不渲染，绝不编造证型/治法/骨架。
 *   - 字段级缺失（无治法/无骨架/无偏置药材）→ 对应行不渲染（诚实降级）。
 *   - 有真值时常驻免责「辨证推理由体质/症状/指标归纳，参考非诊断」。
 */
import React from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'

import { SyndromeReasoningSummary } from '../SyndromeReasoningSummary'
import type { SyndromeReasoning } from '@/types/ai.api'

/** 后端 SyndromeInductionEngine 归纳的完整推理链真值（真实非编造） */
const fullReasoning: SyndromeReasoning = {
  primary_syndrome: '脾虚证',
  treatment_methods: ['益气健脾', '化湿'],
  skeleton_name: '四君子汤',
  skeleton_source: '《太平惠民和剂局方》',
  bias_herbs: ['茯苓', '党参', '白术'],
  constitution_weights: { '气虚质': 1.0 },
}

describe('P0-5 SyndromeReasoningSummary 诚实降级契约', () => {
  it('syndrome_reasoning 缺失 → 整段不渲染（绝不编造证型/治法/骨架）', () => {
    const { container } = render(<SyndromeReasoningSummary />)
    // 无推理链真值 → 组件返回 null，标题「辨证推理」不得出现
    expect(container.firstChild).toBeNull()
    expect(screen.queryByText('辨证推理')).toBeNull()
    // 不得编造任何证型/治法/骨架文案
    expect(screen.queryByText('脾虚证')).toBeNull()
  })

  it('有完整真值 → 渲染主证型/治法/骨架/偏置药材 + 常驻免责', () => {
    render(<SyndromeReasoningSummary syndromeReasoning={fullReasoning} />)
    // 标题
    expect(screen.getByText('辨证推理')).toBeTruthy()
    // 主证型（Badge 真值）
    expect(screen.getByText('脾虚证')).toBeTruthy()
    // 治法真值
    expect(screen.getByText('益气健脾')).toBeTruthy()
    expect(screen.getByText('化湿')).toBeTruthy()
    // 经典方骨架名 + 古籍出处
    expect(screen.getByText('四君子汤')).toBeTruthy()
    expect(screen.getByText(/太平惠民和剂局方/)).toBeTruthy()
    // 骨架偏置药材
    expect(screen.getByText('茯苓、党参、白术')).toBeTruthy()
    // 常驻免责「参考非诊断」
    expect(screen.getByText(/参考非诊断/)).toBeTruthy()
  })

  it('字段级缺失（无治法/无骨架/无偏置）→ 对应行不渲染，已有字段仍诚实渲染', () => {
    const partial: SyndromeReasoning = { primary_syndrome: '阴虚火旺证' }
    render(<SyndromeReasoningSummary syndromeReasoning={partial} />)
    // 主证型诚实渲染
    expect(screen.getByText('阴虚火旺证')).toBeTruthy()
    // 无治法 → 治法标签不渲染对应 Badge（益气健脾属其它证型，不得误现）
    expect(screen.queryByText('益气健脾')).toBeNull()
    // 无骨架 → 四君子汤不得出现（绝不编造）
    expect(screen.queryByText('四君子汤')).toBeNull()
    // 免责仍常驻（只要组件渲染）
    expect(screen.getByText(/参考非诊断/)).toBeTruthy()
  })

  it('compact 模式（卡片用）同样诚实降级：缺失不渲染、有值渲染免责', () => {
    const { container, unmount } = render(
      <SyndromeReasoningSummary syndromeReasoning={undefined} compact />
    )
    expect(container.firstChild).toBeNull()
    unmount()
    render(<SyndromeReasoningSummary syndromeReasoning={fullReasoning} compact />)
    expect(screen.getByText('脾虚证')).toBeTruthy()
    expect(screen.getByText(/参考非诊断/)).toBeTruthy()
  })
})