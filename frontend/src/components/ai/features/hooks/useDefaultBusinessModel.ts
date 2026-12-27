/**
 * useDefaultBusinessModel — 读取用户设置的「默认业务模型」
 *
 * 背景：配置页 `DefaultModelSection` 把选择写入 localStorage['rmfood_default_model']
 * 并 PUT /api/v1/ai/models/default（后端 SystemConfig 键 default_model_<uid>），
 * 但此前没有任何业务入口读取该值，设置后行为不变。
 *
 * 本 Hook 是该值的唯一读取入口：
 *  1. 优先 localStorage（用户刚改完立即生效，无需等网络）；
 *  2. localStorage 无有效值时 GET /api/v1/ai/models/default 回填（跨设备/清缓存后恢复），
 *     请求复用 `fetchWithCsrf`（与配置页同一套 CSRF/凭据处理）；
 *  3. 返回值一律用业务模型白名单校验，非法值回落 `formula_gpt`。
 *
 * 注意：业务 `ModelType`（formula_gpt 等）与 `modelStore.selectedModel`
 * （LLM 模型 id，如 deepseek-chat）是两套概念，本 Hook 只处理前者。
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchWithCsrf } from '@/utils/csrf'
import { API_ENDPOINTS } from '@/config/apiEndpoints'
import { logger } from '@/utils/safeLogger'

/** localStorage 键：与 ConfigManagementPanel.DefaultModelSection 写入的键保持一致 */
export const DEFAULT_BUSINESS_MODEL_STORAGE_KEY = 'rmfood_default_model'

/** 业务模型白名单：与配置页 BUSINESS_MODELS 的可选项一致（顺序即展示顺序） */
export const BUSINESS_MODEL_WHITELIST = [
  'formula_gpt',
  'synergy_net',
  'safety_checker',
  'taste_predictor',
] as const

export type BusinessModelType = (typeof BUSINESS_MODEL_WHITELIST)[number]

/** 无设置/非法设置时的兜底业务模型 */
export const DEFAULT_BUSINESS_MODEL: BusinessModelType = 'formula_gpt'

/** 后端默认模型端点（返回 {success, model_type, configured}） */
export const DEFAULT_BUSINESS_MODEL_ENDPOINT = `${API_ENDPOINTS.AI.BASE}/models/default`

// ── 模块级去重 ────────────────────────────────────────────────
// StricMode / 多次挂载会让同页的默认模型读取并发两次（GET /ai/models/default）。
// 用共享进行中 Promise + 2s 短缓存合并，多个组件共享同一次网络往返。
export interface RemoteDefaultModel {
  configured: boolean
  model_type: string | null
}
let remoteDefaultModelInFlight: Promise<RemoteDefaultModel | null> | null = null
let remoteDefaultModelCached: RemoteDefaultModel | null = null
let remoteDefaultModelFetchedAt = 0
const REMOTE_DEFAULT_MODEL_TTL_MS = 2_000

export async function loadRemoteDefaultModel(): Promise<RemoteDefaultModel | null> {
  if (remoteDefaultModelCached && Date.now() - remoteDefaultModelFetchedAt < REMOTE_DEFAULT_MODEL_TTL_MS) {
    return remoteDefaultModelCached
  }
  if (remoteDefaultModelInFlight) return remoteDefaultModelInFlight
  remoteDefaultModelInFlight = (async (): Promise<RemoteDefaultModel | null> => {
    try {
      const data = await fetchWithCsrf<{
        success?: boolean
        model_type?: string | null
        configured?: boolean
      }>(DEFAULT_BUSINESS_MODEL_ENDPOINT, { method: 'GET' })
      const result: RemoteDefaultModel = {
        configured: data?.configured === true,
        model_type: data?.model_type ?? null,
      }
      remoteDefaultModelCached = result
      remoteDefaultModelFetchedAt = Date.now()
      return result
    } catch {
      // 未登录/后端不可用：保留本地值，不打扰用户
      return null
    } finally {
      remoteDefaultModelInFlight = null
    }
  })()
  return remoteDefaultModelInFlight
}

/** 类型守卫：只认白名单内的业务模型，杜绝脏数据把入口指向不存在的模块 */
export function isBusinessModelType(value: unknown): value is BusinessModelType {
  return typeof value === 'string' && (BUSINESS_MODEL_WHITELIST as readonly string[]).includes(value)
}

/** 同步读取 localStorage 中的默认业务模型（供首次渲染直接使用，避免闪一下错误入口） */
export interface StoredBusinessModel {
  modelType: BusinessModelType
  /** true = 用户显式设置过（localStorage 有合法值）；false = 未设置，走默认值 */
  configured: boolean
}

function readRawStoredValue(): string | null {
  try {
    return localStorage.getItem(DEFAULT_BUSINESS_MODEL_STORAGE_KEY)
  } catch {
    // localStorage 不可用（隐私模式/配额满/SSR）时静默降级
    return null
  }
}

export function readStoredBusinessModel(): StoredBusinessModel {
  const raw = readRawStoredValue()
  if (isBusinessModelType(raw)) {
    return { modelType: raw, configured: true }
  }
  return { modelType: DEFAULT_BUSINESS_MODEL, configured: false }
}

export interface DefaultBusinessModelState {
  /** 校验后的业务模型类型（永不返回白名单之外的值） */
  modelType: BusinessModelType
  /** 用户是否显式设置过默认模型（决定入口是否按默认值切换，未设置时保持既有行为） */
  configured: boolean
  /** 远端回填是否仍在进行 */
  isLoading: boolean
  /** 手动重新拉取（一般无需调用） */
  refresh: () => Promise<void>
}

export function useDefaultBusinessModel(): DefaultBusinessModelState {
  // 首次渲染直接用 localStorage，避免异步等待导致的入口闪烁
  const [initial] = useState<StoredBusinessModel>(readStoredBusinessModel)
  const [modelType, setModelType] = useState<BusinessModelType>(initial.modelType)
  const [configured, setConfigured] = useState<boolean>(initial.configured)
  const [isLoading, setIsLoading] = useState<boolean>(!initial.configured)

  const mountedRef = useRef(true)
  // 记录挂载时的原始 localStorage 值：远端回填只在用户未在此期间改写时生效，
  // 防止「配置页刚保存了新值」被更早发出的 GET 响应覆盖。
  const rawAtMountRef = useRef<string | null>(readRawStoredValue())

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const data = await loadRemoteDefaultModel()
      if (!mountedRef.current) return
      if (data?.configured && isBusinessModelType(data.model_type)) {
        // 本地值在此期间被用户改写 → 以本地为准，不覆盖
        if (readRawStoredValue() === rawAtMountRef.current) {
          setModelType(data.model_type)
          setConfigured(true)
          try {
            localStorage.setItem(DEFAULT_BUSINESS_MODEL_STORAGE_KEY, data.model_type)
          } catch {
            // 写入失败不影响本次会话内的生效
          }
        }
      }
    } catch (error) {
      // 未登录/后端不可用：保留本地值，不打扰用户
      logger.debug('[useDefaultBusinessModel] 读取后端默认模型失败，沿用本地值', {
        error: error instanceof Error ? error.message : String(error),
      })
    } finally {
      if (mountedRef.current) setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  return { modelType, configured, isLoading, refresh }
}

export default useDefaultBusinessModel
