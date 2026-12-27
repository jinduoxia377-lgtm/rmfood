import { useRef, useCallback, useEffect } from 'react'
import { useMutation } from '@tanstack/react-query'
import { aiApi } from '@/api/ai'
import type { AICandidate } from '@/api/ai'
import { useGenerationProgress } from '@/hooks/useGenerationProgress'
import { useOperationFeedback } from '@/hooks/useOperationFeedback'
import { useGenerationStore, type GenerationGeneratorType } from '@/stores/generationStore'
import { DEFAULTS, ERROR_MESSAGES } from '@/config'
import { logger } from '@/utils/safeLogger'
import { AppError, ErrorFactory } from '@/utils/errorHandler'
import { getUserMessage } from '@/constants/errorCodes'
import i18n from '@/i18n'
import { isAiQuotaError, quotaErrorMessage } from '../../utils/friendlyError'

type GeneratorType = GenerationGeneratorType

/** 后端返回的 generator 值 → 前端标准类型 的映射 */
function normalizeGenerator(raw: string | undefined | null): GeneratorType {
  switch (raw) {
    case 'ga_optimizer':
      return 'ga'
    case 'rule_engine':
    case 'unified_engine_v2':
    case 'seven_step_engine':
    case 'rule_engine_fallback':
      return 'rule_engine'
    case 'neural_network':
    case 'neural_engine':
      return 'neural_network'
    case 'llm':
      return 'llm'
    default:
      return 'rule_engine'
  }
}

interface EffectOption {
  id: string
  label: string
  labelKey: string
  category: string
  categoryKey: string
  popular: boolean
}

interface UseFormulaGenerationOptions {
  effectLabels: string[]
  selectedEffects: EffectOption[]
  onGenerateSuccess?: (candidates: AICandidate[]) => void
  algorithmConfig?: Record<string, unknown>
  constraints?: Record<string, unknown>
  useLlm?: boolean
}

interface GenerationResult {
  candidates: AICandidate[]
  total: number
  generator: GeneratorType
  /**
   * 降级标志（可信呈现·原则2）：true=本次由规则引擎兜底、未经 GA 优化，
   * 由 api/ai.ts normalizeGenerateResponse 从后端响应级 degraded 字段透传。
   */
  degraded?: boolean
  /** 降级原因（后端 fallback_reason 原文） */
  fallback_reason?: string
  algorithm_info?: {
    strategy: string
    generation: number
    evaluations: number
    convergence_generation: number
  }
}

export function useFormulaGeneration({
  onGenerateSuccess,
  algorithmConfig,
  constraints,
  useLlm = false,
}: UseFormulaGenerationOptions) {
  const feedback = useOperationFeedback()
  const {
    progress,
    startProgress,
    completeProgress,
    errorProgress,
    resetProgress,
  } = useGenerationProgress()

  // P3：生成结果/生成中状态提升到全局 Zustand store，切换 tab 后结果仍在
  const generateResult = useGenerationStore((s) => s.generateResult)
  const setGenerateResult = useGenerationStore((s) => s.setGenerateResult)
  const generator = useGenerationStore((s) => s.generator)
  const setGenerator = useGenerationStore((s) => s.setGenerator)
  const errorMessage = useGenerationStore((s) => s.errorMessage)
  const setErrorMessage = useGenerationStore((s) => s.setErrorMessage)
  const storedIsGenerating = useGenerationStore((s) => s.isGenerating)
  const setIsGenerating = useGenerationStore((s) => s.setIsGenerating)
  // 可信呈现·原则2：降级标志/原因提升到全局 store（切 tab 后横幅仍在）
  const degraded = useGenerationStore((s) => s.degraded)
  const fallbackReason = useGenerationStore((s) => s.fallbackReason)
  const setDegraded = useGenerationStore((s) => s.setDegraded)
  const abortControllerRef = useRef<AbortController | null>(null)
  const generateTimer = useRef<ReturnType<typeof logger.startTimer> | null>(null)

  const mutation = useMutation({
    mutationFn: async (effects: string[]): Promise<GenerationResult> => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort()
      }
      abortControllerRef.current = new AbortController()

      const startTime = performance.now()
      setErrorMessage(null)

      // P1-1：启动后进入「不确定进度」（indeterminate）模式，等待真实 API 返回，
      // 不再在响应到达后同步伪造 30/60/80/100 的阶段跳变。
      startProgress(DEFAULTS.PLACEHOLDER_TEXTS.GENERATION_PREPARING)

      try {
        const result = await aiApi.generate(
          effects,
          constraints,
          useLlm,
          abortControllerRef.current.signal,
          algorithmConfig,
        )

        const endTime = performance.now()
        logger.info('配方生成API响应时间', {
          duration: endTime - startTime,
          unit: 'ms',
        })

        // 增强类型检查和数据验证
        if (!result) {
          logger.error('配方生成API返回空结果')
          throw ErrorFactory.ai.responseEmpty()
        }

        if (!result.candidates || !Array.isArray(result.candidates)) {
          logger.error('配方生成API返回无效的candidates数据', { result })
          throw ErrorFactory.ai.responseEmpty()
        }

        if (result.candidates.length === 0) {
          logger.warn('配方生成API返回空的候选列表')
        }

        // 验证每个候选对象的基本结构
        const validatedCandidates = result.candidates.map((candidate, index) => {
          if (!candidate.id) {
            logger.warn(`候选${index}缺少id，自动生成`, { candidate })
            candidate.id = `auto_${index}_${Date.now()}`
          }
          if (!candidate.name) {
            candidate.name = candidate.formula_name || `配方方案${index + 1}`
          }
          return candidate
        })

        return {
          candidates: validatedCandidates,
          total: validatedCandidates.length,
          generator: normalizeGenerator(result.generator),
          // 可信呈现·原则2：degraded/fallback_reason 从 api 层透传到 store/UI，不丢弃
          degraded: result.degraded ?? false,
          fallback_reason: result.fallback_reason,
        }
      } catch (error) {
        const endTime = performance.now()
        logger.error('配方生成API错误', {
          duration: endTime - startTime,
          error: error instanceof Error ? error.message : String(error),
          errorType: Object.prototype.toString.call(error),
        })

        if (error instanceof Error && error.name === 'AbortError') {
          logger.info('配方生成请求已取消')
          throw error
        }

        let enhancedError: AppError

        if (error instanceof AppError) {
          enhancedError = error
        } else if (error instanceof Error) {
          const errorStr = error.message

          if (errorStr.includes('NetworkError') || errorStr.includes('Failed to fetch') || errorStr.includes('ECONNREFUSED')) {
            enhancedError = ErrorFactory.network()
          } else if (errorStr.includes('timeout') || errorStr.includes('Timeout') || errorStr.includes('ETIMEDOUT')) {
            enhancedError = ErrorFactory.timeout()
          } else if (errorStr.includes('CSRF') || errorStr.includes('csrf')) {
            // 参考 chatService.handleHTTPError 403 分支：区分 CSRF token 缺失 vs 真正权限不足。
            // CSRF 失败给出明确自愈提示（重新获取 token 后重试），而非误报「权限不足」。
            enhancedError = new AppError({
              code: 'COMMON_CSRF_ERROR',
              message: '安全令牌（CSRF）已失效，请重试以自动重新获取',
              originalError: error,
            })
          } else if (errorStr.includes('401') || errorStr.includes('403') || errorStr.includes('Unauthorized') || errorStr.includes('认证')) {
            enhancedError = ErrorFactory.auth.permissionDenied()
          } else if (errorStr.includes('500') || errorStr.includes('Internal Server Error')) {
            enhancedError = ErrorFactory.serverError()
          } else {
            enhancedError = new AppError({ code: 'COMMON_UNKNOWN', message: errorStr, originalError: error })
          }
        } else if (typeof error === 'object' && error !== null) {
          const errorObj = error as Record<string, unknown>
          const message = String(errorObj.message || errorObj.detail || errorObj.error || getUserMessage('COMMON_UNKNOWN', i18n.language))
          enhancedError = new AppError({ code: 'COMMON_UNKNOWN', message, originalError: error })
        } else {
          enhancedError = ErrorFactory.ai.generationFailed()
        }

        throw enhancedError
      }
    },

    onMutate: () => {
      generateTimer.current = logger.startTimer('配方生成总耗时')
      setIsGenerating(true)
    },

    onSuccess: (data) => {
      generateTimer.current?.end()
      completeProgress()
      setIsGenerating(false)

      if (!data?.candidates || !Array.isArray(data.candidates) || data.candidates.length === 0) {
        const appError = ErrorFactory.ai.responseEmpty()
        errorProgress(appError.userMessage)
        setErrorMessage(appError.userMessage)
        feedback.showError(DEFAULTS.PLACEHOLDER_TEXTS.GENERATION_ERROR_TITLE, appError.userMessage)
        return
      }

      setGenerateResult(data.candidates)
      // mutationFn 已对 generator 归一化（如 'ga_optimizer' → 'ga'），这里直接使用，避免双重归一化
      setGenerator(data.generator)
      // 可信呈现·原则2：降级标志/原因写入 store，供 UI 降级横幅展示（兜底不得伪装成 GA 结果）
      setDegraded(data.degraded ?? false, data.fallback_reason)

      feedback.showSuccess(
        DEFAULTS.PLACEHOLDER_TEXTS.GENERATION_SUCCESS_TITLE,
        `${DEFAULTS.PLACEHOLDER_TEXTS.GENERATION_SUCCESS_MESSAGE_PREFIX} ${data.candidates.length} ${DEFAULTS.PLACEHOLDER_TEXTS.GENERATION_SUCCESS_MESSAGE_SUFFIX}`,
      )

      onGenerateSuccess?.(data.candidates)
    },

    onError: (error: unknown) => {
      generateTimer.current?.end()
      setIsGenerating(false)

      let errorMsg: string = ERROR_MESSAGES.FORMULA_GENERATION_FAILED
      let recoverySuggestion = ''
      let errorCode: string | number | null = null

      const appError = error instanceof AppError ? error : ErrorFactory.ai.generationFailed()

      // 第三轮修复：组织 AI 配额用尽也是 403，但绝不是"权限不足/需重新登录"。
      // AppError 的 userMessage 由错误码静态文案决定，拿不到"上限 100、已用 101"这类动态数字，
      // 所以这里直接按原始错误文本识别配额类错误并给出真实原因。
      const rawMsg = String((error as { message?: unknown })?.message ?? '')
      errorMsg = isAiQuotaError(rawMsg) ? quotaErrorMessage(rawMsg) : appError.userMessage
      recoverySuggestion = appError.retryable ? '请稍后重试' : ''
      errorCode = appError.code

      if (error instanceof AppError) {
        switch (error.category) {
          case 'COMMON':
            if (error.code === 'COMMON_NETWORK_ERROR') recoverySuggestion = '请检查网络后重试'
            else if (error.code === 'COMMON_TIMEOUT') recoverySuggestion = '请稍后重试'
            else if (error.code === 'COMMON_CSRF_ERROR') recoverySuggestion = '安全令牌已自动刷新，请重新点击生成'
            break
          case 'AUTH':
            recoverySuggestion = '请重新登录后再试'
            break
          case 'API':
            recoverySuggestion = '请稍后重试'
            break
          default:
            recoverySuggestion = appError.retryable ? '请稍后重试' : ''
        }
      } else if (typeof error === 'object' && error !== null) {
        const errorObj = error as Record<string, unknown>

        if ('response' in errorObj) {
          const response = errorObj.response as Record<string, unknown>
          errorCode = response.status as number

          if (response.data && typeof response.data === 'object') {
            const data = response.data as Record<string, unknown>
            if (data.detail && typeof data.detail === 'string') {
              errorMsg = data.detail
            } else if (data.message && typeof data.message === 'string') {
              errorMsg = data.message
            } else if (data.error && typeof data.error === 'string') {
              errorMsg = data.error
            }
          }

          if (errorCode === 401) {
            errorMsg = '认证已过期，请重新登录'
            recoverySuggestion = '请重新登录后再试'
          } else if (errorCode === 403) {
            errorMsg = '您没有权限执行此操作'
            recoverySuggestion = '请联系管理员获取权限'
          } else if (errorCode === 409) {
            errorMsg = '请求冲突，请等待当前操作完成'
            recoverySuggestion = '请等待当前请求完成后再试'
          } else if (errorCode >= 500) {
            errorMsg = '服务器错误，请稍后重试'
            recoverySuggestion = '请稍后重试或联系管理员'
          }
        } else if ('message' in errorObj && typeof errorObj.message === 'string') {
          errorMsg = errorObj.message
        }
      }

      const fullErrorMessage = recoverySuggestion
        ? `${errorMsg}\n\n${recoverySuggestion}`
        : errorMsg

      errorProgress(errorMsg)
      setErrorMessage(fullErrorMessage)

      feedback.showError(
        DEFAULTS.PLACEHOLDER_TEXTS.GENERATION_ERROR_TITLE,
        fullErrorMessage,
        8000,
      )

      logger.error('配方生成失败', {
        error: appError.toJSON(),
        suggestion: recoverySuggestion,
        errorCode,
        errorType: Object.prototype.toString.call(error),
      })
    },
  })

  // 将 react-query 的 isPending 同步到全局 store，保证切 tab 重挂载后生成中状态可恢复
  useEffect(() => {
    setIsGenerating(mutation.isPending)
  }, [mutation.isPending, setIsGenerating])

  const handleCancelGeneration = useCallback(() => {
    abortControllerRef.current?.abort()
    mutation.reset()
    resetProgress()
    setIsGenerating(false)
  }, [mutation, resetProgress, setIsGenerating])

  const handleReset = useCallback(() => {
    setGenerateResult(null)
    setErrorMessage(null)
    setIsGenerating(false)
    setDegraded(false)
    mutation.reset()
    resetProgress()
  }, [mutation, resetProgress, setGenerateResult, setErrorMessage, setIsGenerating, setDegraded])

  return {
    generateResult,
    setGenerateResult,
    generator,
    setGenerator,
    errorMessage,
    setErrorMessage,
    // 可信呈现·原则2：降级标志/原因对外暴露，供 GenerateTab/结果面板渲染降级横幅
    degraded,
    fallbackReason,
    mutation,
    progress,
    handleCancelGeneration,
    handleReset,
    isGenerating: storedIsGenerating || mutation.isPending,
  }
}
