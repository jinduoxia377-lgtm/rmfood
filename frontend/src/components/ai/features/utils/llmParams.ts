/**
 * llmParams — 推理参数（滑块）到对话请求体的唯一读取点
 *
 * 背景：ModelSelector 的 5 个滑块把值持久化到 localStorage['rmfood_llm_params']
 * （temperature / maxTokens / topP / frequencyPenalty / presencePenalty，camelCase），
 * 但配置页传入的 onParamsChange 是空函数、请求链路也从不读取 —— 调了不生效。
 *
 * 本模块在「真正发请求」的 ChatService 内部被调用一次，负责：
 *  1. 读取 localStorage 并做范围钳制（与后端 chat.py 的钳制区间保持一致，
 *     前端先挡一层脏数据，避免把明显非法的值发给上游）；
 *  2. 转成后端 ChatRequest 的 snake_case 字段；
 *  3. 字段缺失/非法时不放入请求体 → 后端沿用原有默认行为（向后兼容）。
 */
import { logger } from '@/utils/safeLogger'

/** 与 ModelSelector.PARAMS_STORAGE_KEY 保持一致 */
export const LLM_PARAMS_STORAGE_KEY = 'rmfood_llm_params'

/** 后端 ChatRequest 可直接展开进请求体的推理参数（全部可选） */
export interface LlmRequestParams {
  temperature?: number
  max_tokens?: number
  top_p?: number
  frequency_penalty?: number
  presence_penalty?: number
}

/** 范围钳制规则（与后端一致：temperature 0–2、max_tokens 100–8000、top_p 0–1、penalty -2–2） */
const PARAM_RULES: Array<{
  storageKey: string
  requestKey: keyof LlmRequestParams
  min: number
  max: number
  integer?: boolean
}> = [
  { storageKey: 'temperature', requestKey: 'temperature', min: 0, max: 2 },
  { storageKey: 'maxTokens', requestKey: 'max_tokens', min: 100, max: 8000, integer: true },
  { storageKey: 'topP', requestKey: 'top_p', min: 0, max: 1 },
  { storageKey: 'frequencyPenalty', requestKey: 'frequency_penalty', min: -2, max: 2 },
  { storageKey: 'presencePenalty', requestKey: 'presence_penalty', min: -2, max: 2 },
]

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/**
 * 读取用户调节的推理参数。
 * 返回空对象表示「用户未调节过」→ 调用方不应向请求体写入任何字段。
 */
export function readLlmRequestParams(): LlmRequestParams {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(LLM_PARAMS_STORAGE_KEY)
  } catch {
    return {} // localStorage 不可用（隐私模式/配额满）→ 保持后端默认行为
  }
  if (!raw) return {}

  let parsed: Record<string, unknown>
  try {
    const json: unknown = JSON.parse(raw)
    if (!json || typeof json !== 'object') return {}
    parsed = json as Record<string, unknown>
  } catch {
    // 脏数据（历史版本/手改 localStorage）不阻断对话
    logger.debug('[llmParams] rmfood_llm_params 解析失败，忽略推理参数')
    return {}
  }

  const params: LlmRequestParams = {}
  for (const rule of PARAM_RULES) {
    const value = parsed[rule.storageKey]
    if (typeof value !== 'number' || !Number.isFinite(value)) continue
    const clamped = clamp(value, rule.min, rule.max)
    params[rule.requestKey] = rule.integer ? Math.round(clamped) : clamped
  }
  return params
}
