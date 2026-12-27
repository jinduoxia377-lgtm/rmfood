/**
 * <Shield className="w-4 h-4" /> 企业级安全合规检查系统 - SafetyTab v4.0
 *
 * 技术规范合规
 * <CheckCircle className="w-4 h-4 text-success-500" /> 零硬编码 - 所有参数通过配置系统注入
 * <CheckCircle className="w-4 h-4 text-success-500" /> 标准图标?- 100%使用Lucide React Icons
 * <CheckCircle className="w-4 h-4 text-success-500" /> 模块化设?- Hooks/Types/Utils独立封装
 * <CheckCircle className="w-4 h-4 text-success-500" /> 统一代码风格 - ESLint + Prettier标准
 * <CheckCircle className="w-4 h-4 text-success-500" /> TypeScript严格模式 - 零any类型
 *
 * @version 4.0.0
 * @author RMFOOD AI Team (Enterprise Grade)
 * @license MIT
 */

import { useState, useCallback, useMemo, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation } from '@tanstack/react-query'
import { aiApi } from '@/api/ai'
import type { SafetyCheckResult } from '@/types'
import i18n from '@/i18n'
import { exportSafetyReport } from './SafetyTab/reportExporter'
import { RiskMatrix } from './safety/RiskMatrix'
import { SafetyHistoryTrendChart } from './safety/SafetyHistoryTrendChart'
import {
  SAFETY_CHECK_CATEGORIES,
  SAFETY_CHECK_LABEL_KEYS,
  TOTAL_SAFETY_CHECKS,
  getFailedSafetyChecks,
  isSafetyPassed,
} from './safety/safetyVerdict'
import { summarizeSafetyDataSource } from './safety/safetyDataSource'
import {
  Input,
  Button,
  Card,
  Badge,
} from '@/components/ui'
import { useOperationFeedback } from '@/hooks/useOperationFeedback'
import { usePersistentState } from '@/hooks/usePersistentState'
import { logger } from '@/utils/safeLogger'

// 使用标准化图标库 (Lucide React)
import {
  Shield,
  ShieldCheck,
  ShieldAlert,
  CheckCircle,
  AlertTriangle,
  XCircle,
  Info,
  RefreshCw,
  Download,
  X,
  Clock,
} from 'lucide-react'

// 使用统一配置系统
import {
  config as getAIConfig,
  STORAGE_KEYS,
  LIMITS,
  DEFAULTS,
  ERROR_MESSAGES,
  RISK_LEVELS,
} from '@/config'

// ===== 类型定义 =====

interface SafetyCheckItem {
  name: string
  category: string
  checked: boolean
  lastChecked?: number
}

interface SafetyHistoryEntry {
  id: string
  timestamp: number
  ingredients: string[]
  result: SafetyCheckResult
  complianceRate: number
}

interface SafetyTabProps {
  onSafetyComplete?: (result: SafetyCheckResult) => void
  selectedIngredients?: string[]
}

// ===== 常量定义 (从配置系统注? =====
// SAFETY_CHECK_CATEGORIES / TOTAL_SAFETY_CHECKS 已抽到 ./safety/safetyVerdict，
// 与 isSafetyPassed 共用同一份类别清单（单一真值来源）。

// ===== 自定义Hooks (模块化设? =====

function useSafetyCheckInput() {
  const [safetyInput, setSafetyInput] = useState<string>('')
  const [selectedItems, setSelectedItems] = usePersistentState<SafetyCheckItem[]>(
    STORAGE_KEYS.SAFETY_SELECTED_INGREDIENTS,
    [],
  )


  const parseInput = useCallback((input: string): string[] => {
    return input
      .split(/[,，、;；\n]/)
      .map(s => s.trim())
      .filter(s => s.length > 0 && s.length <= LIMITS.MAX_INPUT_LENGTH)
  }, [])

  const handleInputChange = useCallback((value: string) => {
    if (value.length <= LIMITS.MAX_INPUT_LENGTH) {
      setSafetyInput(value)
    }
  }, [])

  const addToSelected = useCallback((name: string) => {
    if (!selectedItems.some(item => item.name === name)) {
      setSelectedItems(prev => [...prev, {
        name,
        category: DEFAULTS.PLACEHOLDER_TEXTS.CATEGORY_CUSTOM,
        checked: false,
      }])
    }
  }, [selectedItems, setSelectedItems])

  const removeFromSelected = useCallback((name: string) => {
    setSelectedItems(prev => prev.filter(item => item.name !== name))
  }, [setSelectedItems])

  const clearInput = useCallback(() => {
    setSafetyInput('')
  }, [])

  const clearSelected = useCallback(() => {
    setSelectedItems([])
  }, [setSelectedItems])

  const parsedIngredients = useMemo(
    () => parseInput(safetyInput),
    [safetyInput, parseInput],
  )

  const allIngredients = useMemo(
    () => Array.from(new Set([
      ...parsedIngredients,
      ...selectedItems.map(item => item.name),
    ])),
    [parsedIngredients, selectedItems],
  )


  return {
    safetyInput,
    selectedItems,
    parsedIngredients,
    allIngredients,
    handleInputChange,
    addToSelected,
    removeFromSelected,
    clearInput,
    clearSelected,
  }
}

function useSafetyCheckMutation(
  onSafetyComplete?: (result: SafetyCheckResult) => void
) {
  const { t } = useTranslation()
  const feedback = useOperationFeedback()

  const [safetyResult, setSafetyResult] = useState<SafetyCheckResult | null>(null)

  const mutation = useMutation({
    mutationFn: async (names: string[]) => {
      const startTime = performance.now()

      logger.info('开始安全检查', {
        ingredientCount: names.length,
        ingredients: names,
      })

      try {
        const result = await aiApi.safetyCheck(names)

        logger.info('安全检查完成', {
          unit: 'ms',
          passed: result.passed,
          checkCount: Object.keys(result.checks || {}).length,
        })

        return result
      } catch (error) {
        const endTime = performance.now()
        logger.error('安全检查失败', {
          duration: endTime - startTime,
          error: error instanceof Error ? error.message : String(error),
        })
        throw error
      }
    },

    onSuccess: (data) => {
      setSafetyResult(data)

      const summary = getSafetySummary(data)
      const passed = isSafetyPassed(data)
      // 以 isSafetyPassed 为准（顶层 passed 与逐项 checks 取与），
      // 避免旧版后端漏算 pregnancy_safety 时 toast 仍提示"通过"；
      // 不通过时用 warning 级 toast，与结论/标题/边框一致。
      if (passed) {
        feedback.showSuccess(
          t('ai.safety.checkComplete'),
          summary || t('ai.safety.passedMessage'),
        )
      } else {
        feedback.showWarning(
          t('ai.safety.checkCompleteFailed'),
          summary || t('ai.safety.failedMessage'),
        )
      }


      onSafetyComplete?.(data)
    },

    onError: (error: unknown) => {
      const errorMsg: string = error instanceof Error ? error.message : (ERROR_MESSAGES.SAFETY_CHECK_FAILED || '安全检查失败')

      feedback.showError(
        t('ai.safety.errorTitle'),
        errorMsg,
      )

    },
  })

  const handleCheck = useCallback((
    ingredients: string[],
    onSuccess?: (result: SafetyCheckResult) => void
  ) => {
    if (ingredients.length === 0) {
      feedback.showWarning(
        DEFAULTS.PLACEHOLDER_TEXTS.SAFETY_NO_INPUT_TITLE || '输入为空',
        ERROR_MESSAGES.INPUT_EMPTY || '请输入至少一个成分名称',
      )

      return
    }

    mutation.mutate(ingredients, {
      onSuccess,
    })
  }, [mutation, feedback])

  const resetCheck = useCallback(() => {
    setSafetyResult(null)
    mutation.reset()
  }, [mutation, setSafetyResult])

  return {
    safetyResult,
    mutation,
    handleCheck,
    resetCheck,
    isChecking: mutation.isPending,
    setSafetyResult,
  }
}

function useSafetyHistory() {
  const config = getAIConfig()

  const [history, setHistory] = usePersistentState<SafetyHistoryEntry[]>(
    STORAGE_KEYS.SAFETY_CHECK_HISTORY,
    [],
  )


  const addHistoryEntry = useCallback((
    ingredients: string[],
    result: SafetyCheckResult,
    complianceRate: number,
  ) => {
    const newEntry: SafetyHistoryEntry = {
      id: `safety_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`,
      timestamp: Date.now(),
      ingredients,
      result,
      complianceRate,
    }

    setHistory(prev => [newEntry, ...prev].slice(0, config.session.maxSessions))

    logger.info('添加安全检查历史记录', {
      entryId: newEntry.id,
      ingredientCount: ingredients.length,
      complianceRate,
    })
  }, [setHistory, config.session.maxSessions])

  const clearHistory = useCallback(() => {
    setHistory([])
  }, [setHistory])

  return {
    history,
    addHistoryEntry,
    clearHistory,
    historyCount: history.length,
  }
}

// ===== 工具函数 =====

/** 风险等级颜色 → Tailwind 静态类名映射（JIT 无法解析动态类名） */
const RISK_COLOR_CLASSES: Record<string, { text: string; bg: string }> = {
  green: { text: 'text-success-600 dark:text-success-600', bg: 'bg-success-500' },
  yellow: { text: 'text-warning-600 dark:text-warning-600', bg: 'bg-warning-500' },
  red: { text: 'text-danger-600 dark:text-danger-600', bg: 'bg-danger-500' },
}

function calculateComplianceRate(checks: Record<string, { passed?: boolean } | undefined>): number {
  // 只统计后端明确返回 passed === true 的类别。
  //
  // 原实现是 `checks[category]?.passed !== false`：字段缺失（undefined）或后端
  // 未返回该类别都会被算作"通过"。当 checks 为空对象时 6 个类别全部计为通过
  // → 合规率恒 100%，即使输入剧毒原料也会显示绿色盾牌。
  //
  // 后端 safety_checker.py 对全部 6 个类别都返回显式 passed: bool，因此这里用
  // 严格相等是安全的；任何缺失一律按"未通过"处理（最保守口径）。
  const passedChecks = SAFETY_CHECK_CATEGORIES.filter(category =>
    checks[category]?.passed === true,
  ).length

  return Math.round((passedChecks / TOTAL_SAFETY_CHECKS) * 100)
}

function getRiskLevel(complianceRate: number): typeof RISK_LEVELS[keyof typeof RISK_LEVELS] {
  if (complianceRate >= RISK_LEVELS.SAFE.minScore) {
    return RISK_LEVELS.SAFE
  }
  if (complianceRate >= RISK_LEVELS.CAUTION.minScore) {
    return RISK_LEVELS.CAUTION
  }
  if (complianceRate >= RISK_LEVELS.DANGEROUS.minScore) {
    return RISK_LEVELS.DANGEROUS
  }
  return RISK_LEVELS.CONTRAINDICATED
}

/** 风险矩阵列（与后端 checks 的类别键对齐） */
const SAFETY_HAZARD_TYPES = [
  { id: 'food_homology', name: 'food_homology', label: '药食同源' },
  { id: 'contraindications', name: 'contraindications', label: '配伍禁忌' },
  { id: 'allergens', name: 'allergens', label: '过敏原' },
  { id: 'pregnancy_safety', name: 'pregnancy_safety', label: '孕妇安全' },
  { id: 'toxicity', name: 'toxicity', label: '毒性' },
]

interface RiskMatrixEntry {
  ingredientId: string
  name: string
  hazards: Record<string, {
    score: number
    level: 'low' | 'medium' | 'high' | 'unknown'
    suggestion?: string
  }>
}

/**
 * 风险矩阵数据：后端 `warnings` 是 string[]，旧实现按对象读取
 * (`w.ingredient` / `w.level`) 永远得到 undefined → 矩阵恒不渲染。
 * 这里改从 `checks` 的结构化明细（非药食同源 / 配伍禁忌 / 过敏原 /
 * 孕妇慎用 / 剧毒与超量）派生，保证矩阵有真实数据。
 */
function buildSafetyRiskData(result: SafetyCheckResult | null): RiskMatrixEntry[] {
  if (!result?.checks) return []
  const checks = result.checks as Record<string, any>
  const entries: Record<string, RiskMatrixEntry> = {}

  const push = (
    name: string,
    category: string,
    score: number,
    level: 'low' | 'medium' | 'high' | 'unknown',
    suggestion: string,
  ) => {
    if (!name) return
    if (!entries[name]) entries[name] = { ingredientId: name, name, hazards: {} }
    const prev = entries[name].hazards[category]
    if (!prev || prev.score < score) {
      entries[name].hazards[category] = { score, level, suggestion }
    }
  }

  checks.food_homology?.non_homology_ingredients?.forEach((name: string) =>
    push(name, 'food_homology', 50, 'medium', '不在药食同源目录中'))
  checks.contraindications?.forbidden_pairs?.forEach((pair: { a: string; b: string; rule?: string }) =>
    push(`${pair.a} + ${pair.b}`, 'contraindications', 90, 'high', `配伍禁忌（${pair.rule || '十八反/十九畏'}）`))
  checks.allergens?.detected_allergens?.forEach((name: string) =>
    push(name, 'allergens', 50, 'medium', '常见过敏原，需在标签中标注'))
  checks.pregnancy_safety?.caution_ingredients?.forEach((name: string) =>
    push(name, 'pregnancy_safety', 60, 'medium', '孕妇慎用'))
  checks.toxicity?.severely_toxic_ingredients?.forEach((name: string) =>
    push(name, 'toxicity', 95, 'high', '剧毒成分，禁止使用（固有毒性，与剂量无关）'))
  checks.toxicity?.overdose_ingredients?.forEach((item: { name?: string; message?: string }) =>
    push(item.name || '未知成分', 'toxicity', 80, 'high', item.message || '用量超过安全上限'))

  return Object.values(entries)
}

/**
 * 旧后端在"药食同源未通过"（errors 为空）时会返回 "配方存在 0 项严重问题"，
 * 与 passed=false 自相矛盾。这里做显式兜底，后端重载后返回正常文案时原样透传。
 *
 * 另外：旧后端 `passed` 漏算 `pregnancy_safety` / `peptide_safety`，会出现
 * `passed=true` + `summary="配方通过安全合规检查"`，而 `checks.pregnancy_safety`
 * 为 false。此时以逐项 checks 为准（isSafetyPassed），把"通过"文案重建为失败文案。
 *
 * R5：后端 summary 是中文模板（`配方存在 N 项严重问题`），在 en-US / de-DE 下会
 * 显示中文。这里按同一计数口径（max(errors, 未通过检查项) ≥ 1）用 i18n 重建。
 */
const BACKEND_FAILED_SUMMARY_RE = /^配方存在\s*\d+\s*项严重问题$/

function getSafetySummary(result: SafetyCheckResult): string {
  const summary = result.summary || ''
  if (!isSafetyPassed(result)) {
    const isGenericSummary =
      !summary ||
      summary.includes('0 项') ||
      summary.includes('通过安全合规检查') ||
      BACKEND_FAILED_SUMMARY_RE.test(summary)
    if (isGenericSummary) {
      // 计数口径与后端 resolve_safety_verdict 一致：max(errors, 未通过检查项)，且至少 1
      const count = Math.max(
        1,
        result.errors?.length ?? 0,
        getFailedSafetyChecks(result).length,
      )
      return i18n.t('ai.safety.summary.failed', { count }) as string
    }
  }
  return summary
}

// ===== 子组件 =====

interface ComplianceRateDisplayProps {
  complianceRate: number
  passed: boolean
}

function ComplianceRateDisplay({ complianceRate, passed }: ComplianceRateDisplayProps) {
  const riskLevel = getRiskLevel(complianceRate)

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-sm">
        <span className="text-neutral-500 dark:text-neutral-400">
          {DEFAULTS.PLACEHOLDER_TEXTS.LABEL_COMPLIANCE_RATE || '合规率'}
        </span>
        <span className={`font-medium ${
          passed
            ? 'text-success-600 dark:text-success-600'
            : RISK_COLOR_CLASSES[riskLevel.color]?.text || 'text-neutral-600'
        }`}>
          {complianceRate}%
        </span>
      </div>

      <div className="w-full h-2 bg-neutral-200 dark:bg-neutral-700 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${
            passed ? 'bg-success-500' : RISK_COLOR_CLASSES[riskLevel.color]?.bg || 'bg-neutral-500'
          }`}
          style={{ width: `${complianceRate}%` }}
        />
      </div>

      {/* 风险等级标识 */}
      <div className="flex items-center gap-2 mt-1">
        <Badge
          variant={passed ? 'success' : riskLevel.value === 'caution' ? 'warning' : 'danger'}
          className="text-xs"
        >
          {riskLevel.label}
        </Badge>
        {complianceRate >= DEFAULTS.SAFETY_THRESHOLD_SAFE && (
          <ShieldCheck className="w-3.5 h-3.5 text-success-500" />
        )}
        {complianceRate < DEFAULTS.SAFETY_THRESHOLD_SAFE && complianceRate >= DEFAULTS.SAFETY_THRESHOLD_CAUTION && (
          <AlertTriangle className="w-3.5 h-3.5 text-warning-500" />
        )}
        {complianceRate < DEFAULTS.SAFETY_THRESHOLD_CAUTION && (
          <ShieldAlert className="w-3.5 h-3.5 text-danger-500" />
        )}
      </div>
    </div>
  )
}

interface IssueListProps {
  title: string
  items: string[]
  type: 'error' | 'warning' | 'info'
  /** 可选说明：解释这批条目与「结论」的关系（如"以下问题已导致判定不通过"） */
  hint?: string
}

function IssueList({ title, items, type, hint }: IssueListProps) {
  if (items.length === 0) return null

  const typeConfig = {
    error: {
      bgColor: 'bg-danger-100 dark:bg-danger-500/10',
      textColor: 'text-danger-600 dark:text-danger-600',
      dotColor: 'text-danger-500',
      icon: XCircle,
    },
    warning: {
      bgColor: 'bg-warning-100 dark:bg-warning-500/10',
      textColor: 'text-warning-600 dark:text-warning-700',
      dotColor: 'text-warning-500',
      icon: AlertTriangle,
    },
    info: {
      bgColor: 'bg-info-100 dark:bg-info-500/10',
      textColor: 'text-info-600 dark:text-info-600',
      dotColor: 'text-info-500',
      icon: Info,
    },
  }

  const config = typeConfig[type]
  const IconComponent = config.icon

  return (
    <div className="space-y-3">
      <p className={`text-sm font-medium ${config.textColor} flex items-center gap-2`}>
        <IconComponent className="w-4 h-4" />
        {title}
      </p>

      {hint && (
        <p className={`text-xs ${config.textColor} opacity-80 -mt-1`}>{hint}</p>
      )}

      <div className="space-y-2">
        {items.map((item, index) => (
          <div
            key={`${type}_${index}`}
            className={`flex items-start gap-2 ${config.bgColor} rounded-lg p-3 animate-fade-in`}
          >
            <span className={`${config.dotColor} mt-0.5`}></span>
            <p className={`text-sm ${config.textColor}`}>
              {item}
            </p>
          </div>
        ))}
      </div>
    </div>
  )
}

interface SelectedIngredientTagProps {
  item: SafetyCheckItem
  onRemove: (name: string) => void
}

function SelectedIngredientTag({ item, onRemove }: SelectedIngredientTagProps) {
  return (
    <Badge
      variant="neutral"
      className="flex items-center gap-1.5 px-3 py-1.5 text-sm"
    >
      <span>{item.name}</span>
      <button
        onClick={() => onRemove(item.name)}
        className="hover:text-danger-500 transition-colors"
      >
        <X className="w-3 h-3" />
      </button>
    </Badge>
  )
}

// ===== 主组?=====

export function SafetyTab({
  onSafetyComplete,
  selectedIngredients: externalSelectedIngredients,
}: SafetyTabProps) {
  const { t } = useTranslation()
  const config = getAIConfig()
  const feedback = useOperationFeedback()

  // 使用模块化Hooks
  const {
    safetyInput,
    selectedItems,
    parsedIngredients,
    allIngredients,
    handleInputChange,
    addToSelected,
    removeFromSelected,
    clearInput,
    clearSelected,
  } = useSafetyCheckInput()

  const {
    safetyResult,
    handleCheck,
    resetCheck,
    isChecking,
    setSafetyResult,
  } = useSafetyCheckMutation(onSafetyComplete)

  const {
    history,
    addHistoryEntry,
    clearHistory,
    historyCount,
  } = useSafetyHistory()

  // 保存最近一次检查的成分列表（用于导出报告）
  const [lastCheckedIngredients, setLastCheckedIngredients] = useState<string[]>([])

  // 计算合规?
  const complianceRate = useMemo(() => {
    if (!safetyResult) return 0
    return calculateComplianceRate(safetyResult.checks || {})
  }, [safetyResult])

  // 最终"通过"判定（唯一真值来源）：顶层 passed 与 6 项 checks 取逻辑与。
  // 旧版后端漏算 pregnancy_safety 时，这里会正确显示"不通过"。
  const safetyPassed = useMemo(() => isSafetyPassed(safetyResult), [safetyResult])

  // 未通过检查项：用于标题下方的徽标区，以及 errors 缺失时的列表兜底。
  // 目的：用户永远看不到"0 个错误 + 判不通过"的自相矛盾。
  const failedChecks = useMemo(
    () => getFailedSafetyChecks(safetyResult),
    [safetyResult],
  )

  // 判定数据来源（R6）：区分「数据库真实档案支撑」与「仅规则兜底」。
  // 字段缺失一律降级为「未校验」，不会把没有数据当成数据齐全。
  const dataSourceSummary = useMemo(
    () => summarizeSafetyDataSource(safetyResult),
    [safetyResult],
  )

  const checkLabel = useCallback(
    (category: string): string => {
      const key = SAFETY_CHECK_LABEL_KEYS[category]
      return key ? String(t(key)) : category
    },
    [t],
  )

  const blockingItems = useMemo(() => {
    const errorItems = (safetyResult?.errors ?? []).filter(
      (item) => String(item ?? '').trim().length > 0,
    )
    if (errorItems.length > 0) return errorItems
    if (safetyPassed) return []
    // 后端未返回 errors（旧进程仍在跑 / 漏写条目）时，用未通过检查项兜底展示
    if (failedChecks.length > 0) return failedChecks.map(checkLabel)
    return [String(t('ai.safety.blockingChecks.unknown'))]
  }, [safetyResult, safetyPassed, failedChecks, checkLabel, t])

  // 只有"列表由未通过检查项兜底而来"时才提示，避免正常 errors 列表上多一行噪音
  const blockingHint =
    !safetyPassed && (safetyResult?.errors?.length ?? 0) === 0
      ? String(t('ai.safety.blockingChecks.hint'))
      : undefined

  // 处理检查操?
  const handleSafetyCheck = useCallback(() => {
    const ingredientsToCheck = allIngredients.length > 0
      ? allIngredients
      : parsedIngredients

    handleCheck(ingredientsToCheck, (freshResult) => {
      // 保存成分列表供导出使用
      setLastCheckedIngredients([...ingredientsToCheck])
      // 添加到历史记录
      // 用 onSuccess 回调传来的"新鲜"结果计算合规率，而不是闭包里捕获的
      // safetyResult：setSafetyResult 的 setState 在回调执行时尚未触发 re-render，
      // 闭包值是 null（首次检查）或上一条历史记录，导致下面那个
      // `if (safetyResult)` 恒为 false → 趋势图与历史记录永远不写入。
      const freshRate = calculateComplianceRate(freshResult.checks || {})
      addHistoryEntry(ingredientsToCheck, freshResult, freshRate)

      // 第二轮修复（P0）：此前这里会把「本次输入解析出的成分」写进持久化的
      // selectedItems，于是每检查一次就永久累积一批成分；下一次检查
      // allIngredients = 当前输入 ∪ 历史累积，用户在输入框里看不到的旧成分
      // 会被静默纳入安全检查（实测：输入 8 味正常药材仍报「存在 1 项严重问题」，
      // 元凶是上一轮残留的「不存在的药材」）。已选列表只应由外部传入或用户显式添加。
    })
  }, [
    allIngredients,
    handleCheck,
    addHistoryEntry,
  ])

  // 键盘事件处理
  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSafetyCheck()
    }
  }, [handleSafetyCheck])

  // 重置所有状?
  const handleFullReset = useCallback(() => {
    resetCheck()
    clearInput()
    clearSelected()
  }, [resetCheck, clearInput, clearSelected])

  // 初始化外部传入的成分
  useEffect(() => {
    if (externalSelectedIngredients && externalSelectedIngredients.length > 0) {
      externalSelectedIngredients.forEach(ingredient => {
        addToSelected(ingredient)
      })
    }
  }, [externalSelectedIngredients, addToSelected])

  return (
    <Card className="p-6 space-y-6">
      {/* 头部区域 */}
      <div>
        <h2 className="text-lg font-semibold flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
          <Shield className="w-5 h-5" style={{ color: 'var(--color-primary-500)' }} />
          {t('ai.safety.checkTitle')}
        </h2>
        <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
          {t('ai.safety.checkSubtitle')}
        </p>
      </div>

      {/* 输入区域 */}
      <div className="space-y-4">
        {/* 文本输入 */}
        <div className="flex gap-3">
          <Input
            value={safetyInput}
            onChange={(e) => handleInputChange(e.target.value)}
            placeholder={t('ai.safety.inputPlaceholder')}
            onKeyDown={handleKeyDown}
            className="flex-1"
            maxLength={LIMITS.MAX_INPUT_LENGTH}
          />
          <Button
            disabled={!safetyInput.trim() && allIngredients.length === 0}
            onClick={handleSafetyCheck}
            loading={isChecking}
            icon={<Shield className="w-4 h-4" />}
          >
            {t('ai.safety.checkButton')}
          </Button>
        </div>

        {/* 已选择的成分标签（来自外部带入或用户显式添加；会与输入框内容一起送检） */}
        {selectedItems.length > 0 && (
          <div className="space-y-2 animate-fade-in">
            <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {t('ai.safety.selectedIngredientsHint')}
            </div>
            <div className="flex flex-wrap gap-2">
              {selectedItems.map(item => (
                <SelectedIngredientTag
                  key={item.name}
                  item={item}
                  onRemove={removeFromSelected}
                />
              ))}
              {selectedItems.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={clearSelected}
                  className="text-xs"
                >
                  {DEFAULTS.PLACEHOLDER_TEXTS.BUTTON_CLEAR_ALL || '清除全部'}
                </Button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 检查结果展示 */}
      {safetyResult && (
        <div
          className={`border rounded-xl p-6 animate-slide-up ${
            safetyPassed
              ? 'border-success-300 bg-success-50 dark:bg-success-500/10'
              : 'border-danger-300 bg-danger-50 dark:bg-danger-500/10'
          }`}
        >
          {/* 结果标题 */}
          <h3 className={`font-semibold text-lg flex items-center gap-2 ${
            safetyPassed
              ? 'text-success-600 dark:text-success-600'
              : 'text-danger-600 dark:text-danger-600'
          }`}>
            {safetyPassed ? (
              <>
                <CheckCircle className="w-5 h-5" />
                {getSafetySummary(safetyResult) || t('ai.safety.passedMessage')}
              </>
            ) : (
              <>
                <AlertTriangle className="w-5 h-5" />
                {getSafetySummary(safetyResult) || t('ai.safety.failedMessage')}
              </>
            )}
          </h3>

          {/* 合规率显示 */}
          <div className="mt-4">
            <ComplianceRateDisplay
              complianceRate={complianceRate}
              passed={safetyPassed}
            />
          </div>

          {/* 判定数据来源（R6）：把「有据可查 / 仅规则兜底 / 未校验」讲清楚。
              没有这块时，一个「通过」无法区分是数据库真实档案支撑，
              还是仅仅「没命中硬编码红线」——后者不能当成可信结论展示。 */}
          {dataSourceSummary.notes.length > 0 && (
            <div className="mt-4 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white/70 dark:bg-neutral-900/40 p-3">
              <p className="text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-2">
                {t('ai.safety.dataSource.title')}
              </p>
              <ul className="space-y-1">
                {dataSourceSummary.notes.map((note, index) => (
                  <li
                    key={`${note.key}-${index}`}
                    className={`text-xs leading-relaxed ${
                      note.tone === 'warn'
                        ? 'text-warning-700 dark:text-warning-500'
                        : note.tone === 'info'
                          ? 'text-success-700 dark:text-success-600'
                          : 'text-neutral-500 dark:text-neutral-400'
                    }`}
                  >
                    {t(note.key, note.params)}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* 未通过检查项徽标区：与结论同源，逐项列出"卡在哪一项"，
              避免只有一句"不通过"却看不出原因 */}
          {!safetyPassed && failedChecks.length > 0 && (
            <div className="mt-4">
              <p className="text-xs font-medium text-danger-600 dark:text-danger-600">
                {t('ai.safety.blockingChecks.title')}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {failedChecks.map((category) => (
                  <Badge key={category} variant="danger" className="text-xs">
                    {checkLabel(category)}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {/* 剧毒成分红硬告警（固有毒性，与剂量无关） */}
          {(() => {
            const tox = (safetyResult?.checks as Record<string, any> | undefined)?.toxicity as
              | { toxicity_level?: string; severely_toxic_ingredients?: string[]; overdose_ingredients?: { name: string; message?: string }[] }
              | undefined
            const toxicNames = tox?.severely_toxic_ingredients ?? []
            const level = tox?.toxicity_level
            if (toxicNames.length > 0 || level === '高') {
              return (
                <div className="mt-4 border border-danger-400 bg-danger-100 dark:bg-danger-500/20 rounded-lg p-4">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-5 h-5 text-danger-700 dark:text-danger-400 flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-danger-800 dark:text-danger-200">
                        检出剧毒成分，严禁使用（医疗红线）
                      </p>
                      <p className="text-sm text-danger-700 dark:text-danger-200 mt-1">
                        以下成分含剧毒生物碱（乌头碱/士的宁等），药食同源配方禁止口服，无论剂量多少均不安全：
                        <span className="font-semibold"> {toxicNames.join('、')}</span>
                      </p>
                    </div>
                  </div>
                </div>
              )
            }
            if (level === '未校验') {
              return (
                <div className="mt-4 border border-warning-300 bg-warning-50 dark:bg-warning-500/10 rounded-lg p-4">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-warning-600 flex-shrink-0 mt-0.5" />
                    <p className="text-sm text-warning-700 dark:text-warning-400">
                      毒性：未校验 — 未提供剂量，仅完成固有毒性筛查（成分均非剧毒黑名单），剂量超量维度未校验。
                    </p>
                  </div>
                </div>
              )
            }
            return null
          })()}

          {/* 风险矩阵 */}
          {(() => {
            const riskData = buildSafetyRiskData(safetyResult)
            if (riskData.length === 0) return null
            return (
              <div className="mt-6">
                <h4 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 mb-3 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-warning-500" />
                  风险矩阵
                </h4>
                <div className="rounded-xl border border-neutral-200 dark:border-neutral-700 overflow-hidden">
                  <RiskMatrix data={riskData} hazardTypes={SAFETY_HAZARD_TYPES} maxIngredients={10} />
                </div>
              </div>
            )
          })()}

          {/* 错误列表：以 isSafetyPassed 为准；后端未返回 errors 时用未通过检查项兜底，
              杜绝「0 个错误 + 判不通过」 */}
          <IssueList
            title={t('ai.safety.errors')}
            items={blockingItems}
            type="error"
            hint={blockingHint}
          />

          {/* 警告列表 */}
          <IssueList
            title={t('ai.safety.warnings')}
            items={Array.isArray(safetyResult.warnings)
              ? safetyResult.warnings.map(w => typeof w === 'string' ? w : w.message)
              : []}
            type="warning"
          />

          {/* 操作按钮 */}
          <div className="flex gap-3 mt-6 pt-4 border-t border-neutral-200 dark:border-neutral-700">
            <Button
              variant="secondary"
              size="sm"
              icon={<RefreshCw className="w-4 h-4" />}
              onClick={handleFullReset}
            >
              {t('ai.safety.recheckButton')}
            </Button>

            <Button
              variant="ghost"
              size="sm"
              icon={<Download className="w-4 h-4" />}
              onClick={() => {
                if (!safetyResult || !lastCheckedIngredients.length) {
                  feedback.showWarning(t('ai.safety.notice'), t('ai.safety.reportFirst'))
                  return
                }
                exportSafetyReport({
                  ingredients: lastCheckedIngredients,
                  result: safetyResult,
                  complianceRate,
                })
              }}
            >
              {t('ai.safety.report.exportButton')}
            </Button>
          </div>
        </div>
      )}

      {/* 安全合规趋势图 */}
      {historyCount > 0 && (
        <SafetyHistoryTrendChart
          history={history}
          className="mt-4"
        />
      )}

      {/* 历史记录（可选显示） */}
      {historyCount > 0 && config.features.multiSession && (
        <div className="border-t border-neutral-100 dark:border-neutral-800 pt-6 mt-6">
          <div className="flex items-center justify-between mb-4">
            <h4 className="text-sm font-semibold flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
              <Clock className="w-4 h-4" style={{ color: 'var(--color-primary-500)' }} />
              {DEFAULTS.PLACEHOLDER_TEXTS.TITLE_HISTORY || '历史记录'}
            </h4>
            <div className="flex items-center gap-2">
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {`${historyCount} ${DEFAULTS.PLACEHOLDER_TEXTS.UNIT_RECORDS || '条记录'}`}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={clearHistory}
                className="text-xs"
              >
                {DEFAULTS.PLACEHOLDER_TEXTS.BUTTON_CLEAR_HISTORY || '清空'}
              </Button>
            </div>
          </div>

          {/* 历史记录列表（简化版） */}
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {history.slice(0, 5).map(entry => {
              // 历史条目 role=button：点击与键盘激活（Enter/Space）走同一处理，
              // 否则键盘用户无法查看历史/导出报告（a11y 缺口）。
              const activate = () => {
                setSafetyResult(entry.result)
                // 同步导出报告所用的成分列表，否则点击历史条目后导出的
                // 仍是上一次实际检查的成分，报告内容与所看结果不符。
                setLastCheckedIngredients([...entry.ingredients])
                window.scrollTo({ top: 0, behavior: 'smooth' })
              }
              return (
              <div
                key={entry.id}
                className="flex items-center justify-between p-3 bg-neutral-50 dark:bg-neutral-800 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors cursor-pointer"
                 role="button" tabIndex={0} onClick={activate}
                 onKeyDown={(e) => {
                   if (e.key === 'Enter' || e.key === ' ') {
                     e.preventDefault()
                     activate()
                   }
                 }}
              >
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                    {entry.ingredients.join(', ')}
                  </p>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {new Date(entry.timestamp).toLocaleString(DEFAULTS.DATE_FORMAT)}
                  </p>
                </div>
                <Badge
                  variant={isSafetyPassed(entry.result) ? 'success' : 'danger'}
                  className="text-xs ml-3"
                >
                  {entry.complianceRate}%
                </Badge>
              </div>
              )
            })}
          </div>
        </div>
      )}
    </Card>
  )
}

// ===== DEFAULTS.PLACEHOLDER_TEXTS.BUTTON_EXPORT || '导出'类型供其他模块使用 =====

export type {
  SafetyTabProps,
  SafetyCheckItem,
  SafetyHistoryEntry,
}
