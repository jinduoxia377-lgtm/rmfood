/**
 * SyndromeReasoningSummary - 辨证推理摘要（紧凑版，供生成结果卡片/报告弹窗复用）
 *
 * 诚实呈现后端 SyndromeInductionEngine 归纳的「体质→证型→治法→经典方骨架」推理链真值。
 * 与详情页 FormulaDetailPage 的「辨证推理」区块同一诚实契约：
 *   - syndrome_reasoning 缺失（老配方/降级兜底路径后端未附加）→ 整段不渲染，绝不编造证型/治法/骨架。
 *   - 字段级缺失（如无治法/无骨架）→ 对应行不渲染（诚实降级）。
 *   - 常驻免责「辨证推理由体质/症状/指标归纳，参考非诊断」。
 *
 * 复用已备 i18n key（ai.formula.generateTab.syndromeReasoning* / primarySyndrome /
 * treatmentMethods / classicSkeleton / biasHerbs / syndromeReasoningDisclaimer），三语言齐备。
 */
import React from 'react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/ui'
import type { SyndromeReasoning } from '@/types/ai.api'

interface SyndromeReasoningSummaryProps {
  /** 后端 SyndromeInductionEngine 归纳的推理链真值；缺失则整段不渲染（诚实降级）。 */
  syndromeReasoning?: SyndromeReasoning
  /** 紧凑模式（卡片用）：更小字号与间距。默认 false（报告弹窗用）。 */
  compact?: boolean
}

export const SyndromeReasoningSummary: React.FC<SyndromeReasoningSummaryProps> = ({
  syndromeReasoning,
  compact = false,
}) => {
  const { t } = useTranslation()

  // 诚实降级：无推理链真值 → 整段不渲染（绝不编造证型/治法/骨架）
  if (!syndromeReasoning) return null

  const treatmentMethods = syndromeReasoning.treatment_methods ?? []
  const biasHerbs = syndromeReasoning.bias_herbs ?? []
  const hasSkeleton = Boolean(
    syndromeReasoning.skeleton_name || syndromeReasoning.skeleton_source
  )

  const titleSize = compact ? 'text-xs' : 'text-sm'
  const pad = compact ? 'p-2.5' : 'p-3'

  return (
    <div>
      <h4 className={`${titleSize} font-semibold text-[var(--text-primary)] mb-1`}>
        {t('ai.formula.generateTab.syndromeReasoningTitle')}
      </h4>
      <div className={`space-y-1.5 rounded-[var(--radius-Apple-md)] border border-[var(--border-color)] ${pad} bg-[var(--bg-secondary)]`}>
        {/* 主证型 */}
        {syndromeReasoning.primary_syndrome && (
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="primary">{syndromeReasoning.primary_syndrome}</Badge>
            <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
              {t('ai.formula.generateTab.primarySyndrome')}
            </span>
          </div>
        )}

        {/* 治法 */}
        {treatmentMethods.length > 0 && (
          <div>
            <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
              {t('ai.formula.generateTab.treatmentMethods')}：
            </span>
            <div className="flex flex-wrap gap-1.5 mt-1">
              {treatmentMethods.map((m, i) => (
                <Badge key={i} variant="secondary">{m}</Badge>
              ))}
            </div>
          </div>
        )}

        {/* 经典方骨架（名 + 古籍出处） */}
        {hasSkeleton && (
          <div className="text-sm text-[var(--text-primary)]">
            <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
              {t('ai.formula.generateTab.classicSkeleton')}：
            </span>
            {syndromeReasoning.skeleton_name && (
              <span className="font-medium">{syndromeReasoning.skeleton_name}</span>
            )}
            {syndromeReasoning.skeleton_source && (
              <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                {' '}（{syndromeReasoning.skeleton_source}）
              </span>
            )}
          </div>
        )}

        {/* 骨架偏置药材（经 L0 准入的目录药材） */}
        {biasHerbs.length > 0 && (
          <div className="text-sm text-[var(--text-primary)]">
            <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
              {t('ai.formula.generateTab.biasHerbs')}：
            </span>
            <span>{biasHerbs.join('、')}</span>
          </div>
        )}

        {/* 常驻免责：归纳参考非诊断 */}
        <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
          {t('ai.formula.generateTab.syndromeReasoningDisclaimer')}
        </p>
      </div>
    </div>
  )
}

export default SyndromeReasoningSummary