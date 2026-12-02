/**
 * P0-4 收口回归：降级辨证 evidence 条目渲染出「非权威」降权标记。
 *
 * 后端降级路径 evidence 显式 authoritative:false，前端据此给该条目叠加
 * 更弱一档视觉降权（opacity + 「非权威参考」标记），但保留诚实声明可读（降权非隐藏）。
 */
import '@testing-library/jest-dom'
import { describe, it, expect, beforeAll } from 'vitest'
import React from 'react'
import { render, screen } from '@testing-library/react'
import i18n from '../../../../../../i18n'
import { DialecticsCallout } from '../MessageBubble'

describe('降级辨证 evidence 非权威降权标记', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('zh-CN')
  })

  it('authoritative:false 的 evidence 条目渲染出「非权威参考」标记', () => {
    const dialectics = {
      engine: 'rule_engine_fallback',
      urgent: false,
      constitution_tendency: '常见证型参考：阴虚质（以面诊为准）',
      syndrome_points: '具体证型需面诊辨证。',
      regulation_goals: ['滋阴'],
      evidence: [
        {
          claim: '本结果由内置规则库生成，仅作传统经验参考，不构成诊断。',
          level: '传统经验整理',
          source: '内置规则知识库（降级）',
          authoritative: false,
        },
      ],
      cautions: ['本建议为辅助调理，不能替代医师诊断与治疗'],
      referral_message: '',
    }
    const { container } = render(<DialecticsCallout dialectics={dialectics as never} />)
    // 非权威标记可见（降权而非隐藏）；span 文本带「· 」前缀，用正则匹配
    expect(screen.getByText(/非权威参考/)).toBeInTheDocument()
    // 降权条目带 opacity 弱化样式
    const weakenedEl = container.querySelector('p.opacity-70')
    expect(weakenedEl).not.toBeNull()
    expect(weakenedEl?.textContent).toContain('不构成诊断')
  })

  it('真证据（authoritative 省略，非降级）不渲染非权威标记', () => {
    const dialectics = {
      engine: 'llm_rag',
      urgent: false,
      constitution_tendency: '阴虚质',
      syndrome_points: '阴虚火旺',
      regulation_goals: ['滋阴'],
      evidence: [
        { claim: '百合多糖可调节炎症通路', level: '临床研究', source: 'PubMed' },
      ],
      cautions: [],
      referral_message: '',
    }
    render(<DialecticsCallout dialectics={dialectics as never} />)
    expect(screen.queryByText('非权威参考')).toBeNull()
    expect(screen.getByText(/百合多糖/)).toBeInTheDocument()
  })
})