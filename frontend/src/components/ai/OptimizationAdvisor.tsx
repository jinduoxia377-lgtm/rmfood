/**
 * 智能配方优化建议组件
 * 基于AI分析提供配方改进方向
 * 增强版：支持预览、确认、回退和历史记录
 */
import { useState, useMemo, useCallback, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Card } from '@/components/ui'
import {
  Lightbulb, TrendingUp, AlertTriangle, CheckCircle, DollarSign,
  Heart, ChevronDown, ChevronUp, Sparkles,
  Eye, Undo2, Clock, X, Check, ArrowRight, AlertCircle,
} from 'lucide-react'

export interface OptimizationSuggestion {
  id: string
  type: 'ingredient' | 'dosage' | 'taste' | 'stability' | 'cost' | 'safety'
  priority: 'high' | 'medium' | 'low'
  title: string
  description: string
  expectedImprovement?: number
  currentValue?: string
  suggestedValue?: string
  reasoning?: string
  confidence: number
}

export interface SuggestionPreview {
  suggestionId: string
  changes: {
    field: string
    before: unknown
    after: unknown
  }[]
  estimatedScoreChange: {
    synergy?: number
    taste?: number
    stability?: number
    safety?: number
    overall?: number
  }
}

interface SuggestionHistoryEntry {
  id: string
  timestamp: number
  suggestion: OptimizationSuggestion
  changes: SuggestionPreview['changes']
  estimatedScoreChange: SuggestionPreview['estimatedScoreChange']
  reverted: boolean
}

interface FormulaData {
  formulaName: string
  effects: string[]
  ingredients: {
    name: string
    dosage: string
    role: string
  }[]
  scores: {
    synergy: number
    taste: number
    stability: number
    safety: number
    cost: number
    overall: number
  }
}

interface OptimizationAdvisorProps {
  formula: FormulaData
  onApplySuggestion?: (suggestion: OptimizationSuggestion) => void
  onApplyAll?: (suggestions: OptimizationSuggestion[]) => void
  onRevert?: (historyId: string, suggestion: OptimizationSuggestion) => void
}

const STORAGE_KEY = 'formula_suggestion_history'
const MAX_HISTORY_SIZE = 5

export function OptimizationAdvisor({
  formula,
  onApplySuggestion,
  onRevert,
}: OptimizationAdvisorProps) {
  const { t } = useTranslation()
  const [expandedSuggestions, setExpandedSuggestions] = useState<Set<string>>(new Set())
  const [appliedSuggestions, setAppliedSuggestions] = useState<Set<string>>(new Set())
  const [previewSuggestion, setPreviewSuggestion] = useState<OptimizationSuggestion | null>(null)
  const [confirmSuggestion, setConfirmSuggestion] = useState<OptimizationSuggestion | null>(null)
  const [suggestionHistory, setSuggestionHistory] = useState<SuggestionHistoryEntry[]>([])
  const [showHistory, setShowHistory] = useState(false)

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored) {
      try {
        const parsed = JSON.parse(stored) as SuggestionHistoryEntry[]
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSuggestionHistory(parsed)
      } catch {
        localStorage.removeItem(STORAGE_KEY)
      }
    }
  }, [])

  const saveHistory = useCallback((history: SuggestionHistoryEntry[]) => {
    const trimmed = history.slice(0, MAX_HISTORY_SIZE)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed))
    setSuggestionHistory(trimmed)
  }, [])

  const generatePreview = useCallback((suggestion: OptimizationSuggestion): SuggestionPreview => {
    const changes: SuggestionPreview['changes'] = []
    let scoreChange: SuggestionPreview['estimatedScoreChange'] = {}

    switch (suggestion.type) {
      case 'ingredient':
        if (suggestion.suggestedValue) {
          changes.push({
            field: 'ingredients',
            before: formula.ingredients,
            after: [...formula.ingredients, { name: '甘草', dosage: '2g', role: '使药' }],
          })
        }
        scoreChange = { synergy: 0.15, overall: 0.12 }
        break
      case 'dosage':
        if (suggestion.suggestedValue && formula.ingredients.length > 0) {
          const newIngredients = [...formula.ingredients]
          newIngredients[0] = { ...newIngredients[0], dosage: suggestion.suggestedValue }
          changes.push({
            field: `ingredients.${formula.ingredients[0].name}.dosage`,
            before: formula.ingredients[0].dosage,
            after: suggestion.suggestedValue,
          })
        }
        scoreChange = { synergy: 0.12, overall: 0.08 }
        break
      case 'taste':
        if (suggestion.suggestedValue) {
          changes.push({
            field: 'ingredients',
            before: formula.ingredients,
            after: [...formula.ingredients, { name: '罗汉果', dosage: '0.5g', role: '矫味剂' }],
          })
        }
        scoreChange = { taste: 0.2, overall: 0.1 }
        break
      case 'stability':
        changes.push({
          field: 'scores.stability',
          before: formula.scores.stability,
          after: Math.min(1, formula.scores.stability + 0.18),
        })
        scoreChange = { stability: 0.18, overall: 0.1 }
        break
      case 'cost':
        if (suggestion.suggestedValue) {
          changes.push({
            field: 'estimatedCost',
            before: formula.scores.cost,
            after: 0.72,
          })
        }
        scoreChange = { overall: 0.05 }
        break
      case 'safety':
        changes.push({
          field: 'scores.safety',
          before: formula.scores.safety,
          after: Math.min(1, formula.scores.safety + 0.15),
        })
        scoreChange = { safety: 0.15, overall: 0.1 }
        break
    }

    if (suggestion.type === 'ingredient' && formula.effects.includes('补气')) {
      scoreChange = { synergy: 0.22, overall: 0.18 }
    }

    return {
      suggestionId: suggestion.id,
      changes,
      estimatedScoreChange: scoreChange,
    }
  }, [formula])

  const handlePreview = useCallback((suggestion: OptimizationSuggestion) => {
    setPreviewSuggestion(suggestion)
  }, [])

  const handleConfirm = useCallback((suggestion: OptimizationSuggestion) => {
    setConfirmSuggestion(suggestion)
    setPreviewSuggestion(null)
  }, [])

  const handleApplySuggestion = useCallback((suggestion: OptimizationSuggestion) => {
    const preview = generatePreview(suggestion)
    const historyEntry: SuggestionHistoryEntry = {
      id: `hist-${Date.now()}`,
      timestamp: Date.now(),
      suggestion,
      changes: preview.changes,
      estimatedScoreChange: preview.estimatedScoreChange,
      reverted: false,
    }

    const newHistory = [historyEntry, ...suggestionHistory].slice(0, MAX_HISTORY_SIZE)
    saveHistory(newHistory)

    setAppliedSuggestions((prev) => new Set(prev).add(suggestion.id))
    setConfirmSuggestion(null)
    onApplySuggestion?.(suggestion)
  }, [suggestionHistory, saveHistory, generatePreview, onApplySuggestion])

  const handleRevert = useCallback((historyId: string) => {
    const entry = suggestionHistory.find((h) => h.id === historyId)
    if (!entry) return

    saveHistory(suggestionHistory.map((h) =>
      h.id === historyId ? { ...h, reverted: true } : h,
    ))

    setAppliedSuggestions((prev) => {
      const next = new Set(prev)
      next.delete(entry.suggestion.id)
      return next
    })

    onRevert?.(historyId, entry.suggestion)
  }, [suggestionHistory, saveHistory, onRevert])

  const suggestions = useMemo(() => {
    const result: OptimizationSuggestion[] = []

    // 成分协同优化建议
    if (formula.ingredients.length > 1) {
      const herbNames = formula.ingredients.map(i => i.name)
      const hasLicorice = herbNames.some(name => name.includes('甘草'))
      const hasAstragalus = herbNames.some(name => name.includes('黄芪'))
      const hasGinseng = herbNames.some(name => name.includes('人参') || name.includes('党参'))

      if (!hasLicorice) {
        result.push({
          id: 'ing-1',
          type: 'ingredient',
          priority: 'high',
          title: t('ai.advisor.engine.title.harmonize'),
          description: t('ai.advisor.engine.description.harmonize'),
          expectedImprovement: 0.15,
          suggestedValue: t('ai.advisor.engine.suggestedValue.harmonize'),
          reasoning: t('ai.advisor.engine.reasoning.harmonize'),
          confidence: 0.92,
        })
      }

      // 补气类配方优化
      if ((formula.effects.includes('补气') || formula.effects.includes('益气') || formula.effects.includes('健脾')) && !hasAstragalus) {
        result.push({
          id: 'ing-2',
          type: 'ingredient',
          priority: 'high',
          title: t('ai.advisor.engine.title.qiCore'),
          description: t('ai.advisor.engine.description.qiCore'),
          expectedImprovement: 0.22,
          suggestedValue: t('ai.advisor.engine.suggestedValue.qiCore'),
          reasoning: t('ai.advisor.engine.reasoning.qiCore'),
          confidence: 0.91,
        })
      }

      // 补气配方辅助成分
      if ((formula.effects.includes('补气') || formula.effects.includes('益气')) && hasAstragalus && !hasGinseng) {
        result.push({
          id: 'ing-3',
          type: 'ingredient',
          priority: 'medium',
          title: t('ai.advisor.engine.title.addCodonopsis'),
          description: t('ai.advisor.engine.description.addCodonopsis'),
          expectedImprovement: 0.18,
          suggestedValue: t('ai.advisor.engine.suggestedValue.addCodonopsis'),
          reasoning: t('ai.advisor.engine.reasoning.addCodonopsis'),
          confidence: 0.88,
        })
      }
    }

    // 剂量优化建议
    const lowScoreIngredients = formula.ingredients.filter((_, i) => {
      const score = formula.scores.synergy * (1 - i * 0.1)
      return score < 0.6
    })
    if (lowScoreIngredients.length > 0) {
      const monarchHerb = formula.ingredients[0]
      result.push({
        id: 'dos-1',
        type: 'dosage',
        priority: 'high',
        title: t('ai.advisor.engine.title.monarchDose'),
        description: t('ai.advisor.engine.description.monarchDose', { herbName: monarchHerb?.name || t('ai.advisor.engine.monarchFallback') }),
        currentValue: monarchHerb?.dosage || '1.0-2.0g',
        suggestedValue: t('ai.advisor.engine.suggestedValue.monarchDose'),
        expectedImprovement: 0.15,
        reasoning: t('ai.advisor.engine.reasoning.monarchDose'),
        confidence: 0.85,
      })
    }

    // 君臣佐使配伍优化
    if (formula.ingredients.length >= 3) {
      const roles = formula.ingredients.map(i => i.role)
      const hasMonarch = roles.some(r => r.includes('君'))
      const hasMinister = roles.some(r => r.includes('臣'))
      const hasAssistant = roles.some(r => r.includes('佐'))

      if (!hasMonarch || !hasMinister || !hasAssistant) {
        result.push({
          id: 'dos-2',
          type: 'dosage',
          priority: 'medium',
          title: t('ai.advisor.engine.title.junChenZuoShi'),
          description: t('ai.advisor.engine.description.junChenZuoShi'),
          expectedImprovement: 0.12,
          suggestedValue: t('ai.advisor.engine.suggestedValue.junChenZuoShi'),
          reasoning: t('ai.advisor.engine.reasoning.junChenZuoShi'),
          confidence: 0.82,
        })
      }
    }

    // 口感优化建议
    if (formula.scores.taste < 0.7) {
      const bitterIngredients = formula.ingredients.filter(i =>
        ['黄连', '黄芩', '黄柏', '苦参', '龙胆草', '金银花', '连翘'].includes(i.name),
      )

      if (bitterIngredients.length > 0) {
        result.push({
          id: 'tas-1',
          type: 'taste',
          priority: 'high',
          title: t('ai.advisor.engine.title.reduceBitterness'),
          description: t('ai.advisor.engine.description.reduceBitterness', { count: bitterIngredients.length }),
          expectedImprovement: 0.25,
          suggestedValue: t('ai.advisor.engine.suggestedValue.reduceBitterness'),
          reasoning: t('ai.advisor.engine.reasoning.reduceBitterness', { ingredients: bitterIngredients.map(i => i.name).join('、') }),
          confidence: 0.88,
        })
      } else {
        result.push({
          id: 'tas-2',
          type: 'taste',
          priority: 'medium',
          title: t('ai.advisor.engine.title.flavorHarmony'),
          description: t('ai.advisor.engine.description.flavorHarmony'),
          expectedImprovement: 0.18,
          suggestedValue: t('ai.advisor.engine.suggestedValue.flavorHarmony'),
          reasoning: t('ai.advisor.engine.reasoning.flavorHarmony'),
          confidence: 0.82,
        })
      }
    }

    // 稳定性优化建议
    if (formula.scores.stability < 0.7) {
      const heatSensitiveIngredients = formula.ingredients.filter(i =>
        ['人参', '党参', '黄芪', '枸杞', '当归'].includes(i.name),
      )

      result.push({
        id: 'sta-1',
        type: 'stability',
        priority: 'high',
        title: t('ai.advisor.engine.title.stability'),
        description: t('ai.advisor.engine.description.stability', { count: heatSensitiveIngredients.length }),
        expectedImprovement: 0.2,
        suggestedValue: t('ai.advisor.engine.suggestedValue.stability'),
        reasoning: t('ai.advisor.engine.reasoning.stability', { ingredients: heatSensitiveIngredients.map(i => i.name).join('、') }),
        confidence: 0.85,
      })
    }

    // 成本优化建议
    if (formula.scores.cost > 0.5) {
      const expensiveIngredients = formula.ingredients.filter(i =>
        ['人参', '鹿茸', '虫草', '燕窝', '阿胶'].includes(i.name),
      )

      if (expensiveIngredients.length > 0) {
        result.push({
          id: 'cos-1',
          type: 'cost',
          priority: 'medium',
          title: t('ai.advisor.engine.title.cost'),
          description: t('ai.advisor.engine.description.cost', { count: expensiveIngredients.length }),
          expectedImprovement: 0.25,
          currentValue: t('ai.advisor.engine.costHigh'),
          suggestedValue: t('ai.advisor.engine.suggestedValue.cost'),
          reasoning: t('ai.advisor.engine.reasoning.cost', { ingredients: expensiveIngredients.map(i => i.name).join('、') }),
          confidence: 0.78,
        })
      }
    }

    // 安全性优化建议
    if (formula.scores.safety < 0.8) {
      const cautionIngredients = formula.ingredients.filter(i =>
        ['附子', '川乌', '草乌', '半夏', '天南星', '细辛'].includes(i.name),
      )

      if (cautionIngredients.length > 0) {
        result.push({
          id: 'saf-1',
          type: 'safety',
          priority: 'high',
          title: t('ai.advisor.engine.title.safetyControl'),
          description: t('ai.advisor.engine.description.safetyControl', { count: cautionIngredients.length }),
          expectedImprovement: 0.18,
          suggestedValue: t('ai.advisor.engine.suggestedValue.safetyControl'),
          reasoning: t('ai.advisor.engine.reasoning.safetyControl', { ingredients: cautionIngredients.map(i => i.name).join('、') }),
          confidence: 0.92,
        })
      } else {
        result.push({
          id: 'saf-2',
          type: 'safety',
          priority: 'medium',
          title: t('ai.advisor.engine.title.safetyAssess'),
          description: t('ai.advisor.engine.description.safetyAssess'),
          expectedImprovement: 0.12,
          reasoning: t('ai.advisor.engine.reasoning.safetyAssess'),
          confidence: 0.85,
        })
      }
    }

    // 功效针对性优化
    if (formula.effects.includes('清热解毒') || formula.effects.includes('抗炎')) {
      const hasChrysanthemum = formula.ingredients.some(i => i.name.includes('菊花'))
      if (!hasChrysanthemum) {
        result.push({
          id: 'eff-1',
          type: 'ingredient',
          priority: 'medium',
          title: t('ai.advisor.engine.title.heatClearing'),
          description: t('ai.advisor.engine.description.heatClearing'),
          expectedImprovement: 0.16,
          suggestedValue: t('ai.advisor.engine.suggestedValue.heatClearing'),
          reasoning: t('ai.advisor.engine.reasoning.heatClearing'),
          confidence: 0.86,
        })
      }
    }

    if (formula.effects.includes('滋阴') || formula.effects.includes('润燥')) {
      const hasLily = formula.ingredients.some(i => i.name.includes('百合'))
      if (!hasLily) {
        result.push({
          id: 'eff-2',
          type: 'ingredient',
          priority: 'medium',
          title: t('ai.advisor.engine.title.nourishYin'),
          description: t('ai.advisor.engine.description.nourishYin'),
          expectedImprovement: 0.15,
          suggestedValue: t('ai.advisor.engine.suggestedValue.nourishYin'),
          reasoning: t('ai.advisor.engine.reasoning.nourishYin'),
          confidence: 0.84,
        })
      }
    }

    // 剂型适配建议
    if (formula.scores.taste < 0.6 && formula.scores.stability < 0.7) {
      result.push({
        id: 'form-1',
        type: 'ingredient',
        priority: 'medium',
        title: t('ai.advisor.engine.title.dosageForm'),
        description: t('ai.advisor.engine.description.dosageForm'),
        expectedImprovement: 0.22,
        suggestedValue: t('ai.advisor.engine.suggestedValue.dosageForm'),
        reasoning: t('ai.advisor.engine.reasoning.dosageForm'),
        confidence: 0.80,
      })
    }

    return result.sort((a, b) => {
      const priorityOrder = { high: 0, medium: 1, low: 2 }
      return priorityOrder[a.priority] - priorityOrder[b.priority]
    })
  }, [formula])

  const handleApplyAll = useCallback(() => {
    const unapplied = suggestions.filter((s) => !appliedSuggestions.has(s.id))
    unapplied.forEach((s) => {
      const preview = generatePreview(s)
      const historyEntry: SuggestionHistoryEntry = {
        id: `hist-${Date.now()}-${s.id}`,
        timestamp: Date.now(),
        suggestion: s,
        changes: preview.changes,
        estimatedScoreChange: preview.estimatedScoreChange,
        reverted: false,
      }
      saveHistory([historyEntry, ...suggestionHistory].slice(0, MAX_HISTORY_SIZE))
      setAppliedSuggestions((prev) => new Set(prev).add(s.id))
    })
  }, [suggestions, appliedSuggestions, suggestionHistory, saveHistory, generatePreview])

  const toggleExpanded = useCallback((id: string) => {
    setExpandedSuggestions((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }, [])

  const highPriorityCount = suggestions.filter((s) => s.priority === 'high' && !appliedSuggestions.has(s.id)).length
  const activeHistoryCount = suggestionHistory.filter((h) => !h.reverted).length

  return (
    <>
      <Card className="overflow-hidden">
        <div className="px-4 py-3 bg-gradient-to-r from-warning-50 to-warning-50 dark:from-warning-900/20 dark:to-warning-900/20 border-b border-neutral-100 dark:border-neutral-800">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Lightbulb className="w-4 h-4 text-warning-600 dark:text-warning-700" />
              <span className="font-medium text-warning-700 dark:text-warning-700">{t('ai.advisor.title')}</span>
              <span className="text-xs px-1.5 py-0.5 bg-warning-100 dark:bg-warning-300/30 text-warning-700 dark:text-warning-700 rounded-full">
                {suggestions.length} {t('ai.advisor.count')}
              </span>
            </div>
            <div className="flex items-center gap-3">
              {highPriorityCount > 0 && (
                <span className="text-xs text-error-500">{t('ai.advisor.highPriorityCount', { count: highPriorityCount })}</span>
              )}
              {activeHistoryCount > 0 && (
                <button
                  onClick={() => setShowHistory(!showHistory)}
                  className="flex items-center gap-1 text-xs text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300"
                >
                  <Clock className="w-3 h-3" />
                  {t('ai.advisor.history')}({activeHistoryCount})
                </button>
              )}
            </div>
          </div>
        </div>

        {showHistory && suggestionHistory.length > 0 && (
          <SuggestionHistoryPanel
            history={suggestionHistory}
            onRevert={handleRevert}
            onClose={() => setShowHistory(false)}
          />
        )}

        {previewSuggestion && (
          <SuggestionPreviewPanel
            suggestion={previewSuggestion}
            preview={generatePreview(previewSuggestion)}
            formula={formula}
            onConfirm={() => handleConfirm(previewSuggestion)}
            onCancel={() => setPreviewSuggestion(null)}
          />
        )}

        {confirmSuggestion && (
          <SuggestionConfirmDialog
            suggestion={confirmSuggestion}
            preview={generatePreview(confirmSuggestion)}
            onConfirm={() => handleApplySuggestion(confirmSuggestion)}
            onCancel={() => setConfirmSuggestion(null)}
          />
        )}

        <div className="max-h-96 overflow-y-auto">
          {suggestions.length === 0 ? (
            <div className="p-6 text-center">
              <Sparkles className="w-8 h-8 text-warning-400 mx-auto mb-2" />
              <p className="text-sm text-neutral-600 dark:text-neutral-400">{t('ai.advisor.nearOptimal')}</p>
              <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mt-1">{t('ai.advisor.noOptimizationSpace')}</p>
            </div>
          ) : (
            <div className="divide-y divide-neutral-50 dark:divide-neutral-800">
              {suggestions.map((suggestion) => (
                <SuggestionItem
                  key={suggestion.id}
                  suggestion={suggestion}
                  isExpanded={expandedSuggestions.has(suggestion.id)}
                  isApplied={appliedSuggestions.has(suggestion.id)}
                  onToggle={() => toggleExpanded(suggestion.id)}
                  onPreview={() => handlePreview(suggestion)}
                  onApply={() => handleConfirm(suggestion)}
                />
              ))}
            </div>
          )}
        </div>

        {suggestions.length > 0 && appliedSuggestions.size < suggestions.length && (
          <div className="p-3 border-t border-neutral-100 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/50">
            <button
              onClick={handleApplyAll}
              disabled={appliedSuggestions.size === suggestions.length}
              className="w-full py-2 flex items-center justify-center gap-2 text-sm bg-warning-500 text-white rounded-lg hover:bg-warning-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <CheckCircle className="w-4 h-4" />
              {t('ai.advisor.applyAll', { count: suggestions.length - appliedSuggestions.size })}
            </button>
          </div>
        )}
      </Card>
    </>
  )
}

interface SuggestionItemProps {
  suggestion: OptimizationSuggestion
  isExpanded: boolean
  isApplied: boolean
  onToggle: () => void
  onPreview: () => void
  onApply: () => void
}

function SuggestionItem({ suggestion, isExpanded, isApplied, onToggle, onPreview, onApply }: SuggestionItemProps) {
  const { t } = useTranslation()
  const TypeIcon = {
    ingredient: Heart,
    dosage: TrendingUp,
    taste: Heart,
    stability: AlertTriangle,
    cost: DollarSign,
    safety: AlertTriangle,
  }[suggestion.type]

  const TypeColor = {
    ingredient: 'text-danger-500',
    dosage: 'text-secondary-500',
    taste: 'text-danger-500',
    stability: 'text-warning-500',
    cost: 'text-success-500',
    safety: 'text-error-500',
  }[suggestion.type]

  const PriorityBadge = {
    high: { label: 'ai.advisor.priority.high', class: 'bg-error-100 text-error-700 dark:bg-error-300/30 dark:text-error-600' },
    medium: { label: 'ai.advisor.priority.medium', class: 'bg-warning-100 text-warning-700 dark:bg-warning-300/30 dark:text-warning-700' },
    low: { label: 'ai.advisor.priority.low', class: 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400' },
  }[suggestion.priority]

  return (
    <div className={`transition-colors ${isApplied ? 'bg-success-50 dark:bg-success-300/15' : ''}`}>
      <div
        className="px-4 py-3 flex items-start gap-3 cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-800/50"
         role="button" tabIndex={0} onClick={onToggle}
      >
        <div className={`w-8 h-8 rounded-lg ${isApplied ? 'bg-success-100' : 'bg-neutral-100 dark:bg-neutral-800'} flex items-center justify-center shrink-0`}>
          {isApplied ? (
            <CheckCircle className="w-4 h-4 text-success-500" />
          ) : (
            <TypeIcon className={`w-4 h-4 ${TypeColor}`} />
          )}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className={`text-xs px-1.5 py-0.5 rounded ${PriorityBadge.class}`}>
              {t(PriorityBadge.label)}
            </span>
            <h4 className="text-sm font-medium text-neutral-900 dark:text-neutral-100">{suggestion.title}</h4>
          </div>

          <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] line-clamp-2">{suggestion.description}</p>

          {suggestion.expectedImprovement && (
            <div className="flex items-center gap-1 mt-1.5">
              <TrendingUp className="w-3 h-3 text-success-500" />
              <span className="text-xs text-success-600 dark:text-success-600">
                {t('ai.advisor.expectedImprovement')}: +{(suggestion.expectedImprovement * 100).toFixed(0)}%
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-col items-center gap-2 shrink-0">
          {isExpanded ? (
            <ChevronUp className="w-4 h-4 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]" />
          )}

          {!isApplied && (
            <div className="flex items-center gap-1">
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  onPreview()
                }}
                className="px-2 py-1 text-xs bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300 rounded hover:bg-neutral-200 dark:hover:bg-neutral-600 transition-colors flex items-center gap-1"
              >
                <Eye className="w-3 h-3" />
                {t('ai.advisor.preview')}
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  onApply()
                }}
                className="px-2 py-1 text-xs bg-warning-100 dark:bg-warning-300/30 text-warning-700 dark:text-warning-700 rounded hover:bg-warning-200 dark:hover:bg-warning-900/60 transition-colors"
              >
                {t('ai.advisor.apply')}
              </button>
            </div>
          )}
        </div>
      </div>

      {isExpanded && (
        <div className="px-4 pb-3 pl-14 animate-fade-in">
          <div className="p-3 bg-neutral-50 dark:bg-neutral-800/50 rounded-lg space-y-2">
            {suggestion.currentValue && suggestion.suggestedValue && (
              <div>
                <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('ai.advisor.adjustmentSuggestion')}</span>
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-xs text-error-500 line-through">{suggestion.currentValue}</span>
                  <span className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">→</span>
                  <span className="text-xs text-success-500 font-medium">{suggestion.suggestedValue}</span>
                </div>
              </div>
            )}

            {suggestion.reasoning && (
              <div>
                <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('ai.advisor.optimizationPrinciple')}</span>
                <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">{suggestion.reasoning}</p>
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-neutral-200 dark:border-neutral-700">
              <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('ai.advisor.confidence')}</span>
              <div className="flex items-center gap-2">
                <div className="w-16 h-1.5 bg-neutral-200 dark:bg-neutral-700 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-info-500 rounded-full"
                    style={{ width: `${suggestion.confidence * 100}%` }}
                  />
                </div>
                <span className="text-xs font-medium text-info-600 dark:text-info-700">
                  {(suggestion.confidence * 100).toFixed(0)}%
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

interface SuggestionPreviewPanelProps {
  suggestion: OptimizationSuggestion
  preview: SuggestionPreview
  formula: FormulaData
  onConfirm: () => void
  onCancel: () => void
}

function SuggestionPreviewPanel({ preview, onConfirm, onCancel }: SuggestionPreviewPanelProps) {
  const { t } = useTranslation()
  return (
    <div className="p-4 border-b border-neutral-100 dark:border-neutral-800 bg-secondary-50 dark:bg-secondary-300/20 animate-fade-in">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Eye className="w-4 h-4 text-secondary-500" />
          <span className="text-sm font-medium text-secondary-700 dark:text-secondary-700">{t('ai.advisor.previewTitle')}</span>
        </div>
        <button
          onClick={onCancel}
          className="p-1 hover:bg-secondary-100 dark:hover:bg-secondary-900/40 rounded"
        >
          <X className="w-4 h-4 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]" />
        </button>
      </div>

      <div className="space-y-3">
        <div className="p-3 bg-white dark:bg-neutral-800 rounded-lg">
          <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mb-2">{t('ai.advisor.changesToApply')}</p>
          <div className="space-y-2">
            {preview.changes.map((change, idx) => (
              <div key={idx} className="flex items-center gap-2 text-xs">
                <span className="text-neutral-600 dark:text-neutral-400 w-24 truncate">{change.field}</span>
                <span className="text-error-500 line-through">
                  {typeof change.before === 'object' ? JSON.stringify(change.before).slice(0, 30) + '...' : typeof change.before === 'string' ? change.before : String(change.before)}
                </span>
                <ArrowRight className="w-3 h-3 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]" />
                <span className="text-success-500">
                  {typeof change.after === 'object' ? JSON.stringify(change.after).slice(0, 30) + '...' : typeof change.after === 'string' ? change.after : String(change.after)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="p-3 bg-white dark:bg-neutral-800 rounded-lg">
          <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mb-2">{t('ai.advisor.estimatedScoreChange')}</p>
          <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-2">
            {Object.entries(preview.estimatedScoreChange).map(([key, value]) => (
              <div key={key} className="flex items-center justify-between">
                <span className="text-xs text-neutral-600 dark:text-neutral-400">
                  {key === 'synergy' ? t('ai.advisor.score.synergy') : key === 'taste' ? t('ai.advisor.score.taste') : key === 'stability' ? t('ai.advisor.score.stability') : t('ai.advisor.score.overall')}
                </span>
                <span className={`text-xs font-medium ${value && value > 0 ? 'text-success-500' : 'text-error-500'}`}>
                  {value && value > 0 ? '+' : ''}{(value * 100).toFixed(0)}%
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            onClick={onCancel}
            className="px-3 py-1.5 text-xs text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded"
          >
            {t('ai.advisor.cancel')}
          </button>
          <button
            onClick={onConfirm}
            className="px-3 py-1.5 text-xs bg-warning-500 text-white rounded hover:bg-warning-600"
          >
            {t('ai.advisor.confirmApply')}
          </button>
        </div>
      </div>
    </div>
  )
}

interface SuggestionConfirmDialogProps {
  suggestion: OptimizationSuggestion
  preview: SuggestionPreview
  onConfirm: () => void
  onCancel: () => void
}

function SuggestionConfirmDialog({ suggestion, onConfirm, onCancel }: SuggestionConfirmDialogProps) {
  const { t } = useTranslation()
  const isSafetyRelated = suggestion.type === 'safety' || suggestion.priority === 'high'

  return (
    <div className="p-4 border-b border-neutral-100 dark:border-neutral-800 bg-warning-50 dark:bg-warning-300/20 animate-fade-in">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-warning-500" />
          <span className="text-sm font-medium text-warning-700 dark:text-warning-700">{t('ai.advisor.confirmTitle')}</span>
        </div>
        <button
          onClick={onCancel}
          className="p-1 hover:bg-warning-100 dark:hover:bg-warning-900/40 rounded"
        >
          <X className="w-4 h-4 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]" />
        </button>
      </div>

      {isSafetyRelated && (
        <div className="mb-3 p-2 bg-error-100 dark:bg-error-300/30 rounded-lg flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-error-500 mt-0.5 shrink-0" />
          <p className="text-xs text-error-700 dark:text-error-600">
            {t('ai.advisor.safetyWarning')}
          </p>
        </div>
      )}

      <div className="p-3 bg-white dark:bg-neutral-800 rounded-lg mb-3">
        <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100 mb-1">{suggestion.title}</p>
        <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{suggestion.description}</p>
      </div>

      <div className="flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400 mb-3">
        <Check className="w-3 h-3 text-success-500" />
        <span>{t('ai.advisor.revertHint')}</span>
      </div>

      <div className="flex items-center justify-end gap-2">
        <button
          onClick={onCancel}
          className="px-3 py-1.5 text-xs text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded"
        >
          {t('ai.advisor.cancel')}
        </button>
        <button
          onClick={onConfirm}
          className="px-3 py-1.5 text-xs bg-success-500 text-white rounded hover:bg-success-600 flex items-center gap-1"
        >
          <Check className="w-3 h-3" />
          {t('ai.advisor.confirmApply')}
        </button>
      </div>
    </div>
  )
}

interface SuggestionHistoryPanelProps {
  history: SuggestionHistoryEntry[]
  onRevert: (historyId: string) => void
  onClose: () => void
}

function SuggestionHistoryPanel({ history, onRevert, onClose }: SuggestionHistoryPanelProps) {
  const { t } = useTranslation()
  return (
    <div className="p-4 border-b border-neutral-100 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/50">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]" />
          <span className="text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ai.advisor.historyTitle')}</span>
        </div>
        <button
          onClick={onClose}
          className="p-1 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded"
        >
          <X className="w-4 h-4 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]" />
        </button>
      </div>

      <div className="space-y-2 max-h-48 overflow-y-auto">
        {history.map((entry) => (
          <div
            key={entry.id}
            className={`p-3 rounded-lg ${
              entry.reverted
                ? 'bg-neutral-100 dark:bg-neutral-700/50 opacity-60'
                : 'bg-white dark:bg-neutral-800'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  {entry.reverted && (
                    <span className="text-xs px-1.5 py-0.5 bg-neutral-200 dark:bg-neutral-600 text-neutral-500 dark:text-neutral-400 rounded">
                      {t('ai.advisor.reverted')}
                    </span>
                  )}
                  <span className={`text-xs px-1.5 py-0.5 rounded ${
                    entry.suggestion.priority === 'high'
                      ? 'bg-error-100 text-error-700 dark:bg-error-300/30 dark:text-error-600'
                      : entry.suggestion.priority === 'medium'
                      ? 'bg-warning-100 text-warning-700 dark:bg-warning-300/30 dark:text-warning-700'
                      : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-700 dark:text-neutral-400'
                  }`}>
                    {entry.suggestion.priority === 'high' ? t('ai.advisor.priority.high') : entry.suggestion.priority === 'medium' ? t('ai.advisor.priority.medium') : t('ai.advisor.priority.low')}
                  </span>
                  <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] truncate">{entry.suggestion.title}</span>
                </div>
                <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mt-1">
                  {new Date(entry.timestamp).toLocaleString('zh-CN')}
                </p>
              </div>

              {!entry.reverted && (
                <button
                  onClick={() => onRevert(entry.id)}
                  className="p-1.5 text-xs text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded flex items-center gap-1"
                >
                  <Undo2 className="w-3 h-3" />
                  {t('ai.advisor.revert')}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

interface ScoreInterpretationProps {
  scores: FormulaData['scores']
}

export function ScoreInterpretation({ scores }: ScoreInterpretationProps) {
  const { t } = useTranslation()
  const dimensions = [
    { key: 'synergy', label: 'ai.advisor.dim.synergy', icon: Heart, color: 'rose' },
    { key: 'taste', label: 'ai.advisor.dim.taste', icon: Heart, color: 'pink' },
    { key: 'stability', label: 'ai.advisor.dim.stability', icon: AlertTriangle, color: 'amber' },
    { key: 'safety', label: 'ai.advisor.dim.safety', icon: AlertTriangle, color: 'red' },
    { key: 'cost', label: 'ai.advisor.dim.cost', icon: DollarSign, color: 'green' },
    { key: 'overall', label: 'ai.advisor.dim.overall', icon: Sparkles, color: 'primary' },
  ] as const

  const getScoreLevel = (score: number) => {
    if (score >= 0.8) return { label: 'ai.advisor.level.excellent', class: 'text-success-600 dark:text-success-600' }
    if (score >= 0.6) return { label: 'ai.advisor.level.good', class: 'text-secondary-600 dark:text-secondary-700' }
    if (score >= 0.4) return { label: 'ai.advisor.level.average', class: 'text-warning-600 dark:text-warning-700' }
    return { label: 'ai.advisor.level.needsImprovement', class: 'text-error-600 dark:text-error-600' }
  }

  return (
    <Card className="p-4">
      <h3 className="text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-4">{t('ai.advisor.scoreInterpretation')}</h3>

      <div className="space-y-3">
        {dimensions.map(({ key, label, icon: Icon, color }) => {
          const score = scores[key]
          const level = getScoreLevel(score)

          return (
            <div key={key} className="flex items-center gap-3">
              <div className={`w-8 h-8 rounded-lg bg-${color}-100 dark:bg-${color}-900/20 flex items-center justify-center`}>
                <Icon className={`w-4 h-4 text-${color}-500`} />
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs text-neutral-600 dark:text-neutral-400">{t(label)}</span>
                  <div className="flex items-center gap-2">
                    <span className={`text-xs font-medium ${level.class}`}>{t(level.label)}</span>
                    <span className="text-xs font-bold text-neutral-700 dark:text-neutral-300">
                      {score.toFixed(2)}
                    </span>
                  </div>
                </div>
                <div className="w-full h-1.5 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full bg-${color}-500 rounded-full transition-all duration-500`}
                    style={{ width: `${score * 100}%` }}
                  />
                </div>
              </div>
            </div>
          )
        })}
      </div>

      <div className="mt-4 p-3 bg-primary-50 dark:bg-primary-300/20 rounded-lg">
        <div className="flex items-start gap-2">
          <Lightbulb className="w-4 h-4 text-primary-500 mt-0.5" />
          <div>
            <p className="text-xs font-medium text-primary-700 dark:text-primary-700">{t('ai.advisor.adviceTitle')}</p>
            <p className="text-xs text-primary-700 dark:text-primary-700 mt-0.5">
              {t('ai.advisor.adviceText')}
            </p>
          </div>
        </div>
      </div>
    </Card>
  )
}
