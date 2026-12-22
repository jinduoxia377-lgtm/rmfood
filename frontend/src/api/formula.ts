/**
 * 配方深度集成 API 服务
 *
 * 提供所有与协同配方设计相关的 API 调用函数
 * 包含 RESTful API 和 WebSocket 支持
 */

import api from './client'
import { logger } from '@/utils/safeLogger'
import type {
  SynergyAnalysisRequest,
  SynergyAnalysisResponse,
  RatioOptimizationRequest,
  RatioOptimizationResponse,
  CompatibilityCheckRequest,
  CompatibilityCheckResponse,
  EffectPredictionRequest,
  EffectPredictionResponse,
  SafetyCheckRequest,
  SafetyCheckResponse,
  DeepGenerationRequest,
  DeepGenerationResponse,
  OptimizationProgressMessage,
  LabValidationUploadRequest,
  LabValidationResponse,
  ValidationReportConfig,
  ThresholdUpdateRequest,
  SystemHealthStatus,
  FormulaImportRequest,
  FormulaImportResult,
  FormulaExportRequest,
  FormulaExportOptions,
  OperationLog,
  OperationLogQueryParams,
  FormulaPermission,
  FormulaListQueryParams,
  FormulaListResponse,
  FormulaCreatePayload,
  FormulaVersion,
  VersionDiffResult,
  FormulaStatistics,
  IngredientConfig,
  MultiAlgorithmRequest,
  MultiAlgorithmResponse,
} from '@/types/formula'

import type { Formula } from '@/types/index'

// ==================== 基础配置 ====================

const FORMULA_BASE_URL = '/formulas'

// ==================== 1. 协同效应分析 API ====================

export async function analyzeSynergy(
  request: SynergyAnalysisRequest,
): Promise<SynergyAnalysisResponse> {
  const response = await api.post(`${FORMULA_BASE_URL}/synergy/analyze`, request)
  return response.data
}

// 批量协同分析（多对成分）
export async function batchAnalyzeSynergy(
  pairs: { ingredient_a: string; ingredient_b: string }[],
): Promise<SynergyAnalysisResponse[]> {
  const results = await Promise.all(
    pairs.map(pair => analyzeSynergy(pair)),
  )
  return results
}

// ==================== 2. 配比优化 API ====================

export async function optimizeRatio(
  request: RatioOptimizationRequest,
): Promise<RatioOptimizationResponse> {
  const response = await api.post(`${FORMULA_BASE_URL}/ratio/optimize`, request)
  return response.data
}

// 快速优化（使用默认参数）
export async function quickOptimizeRatio(
  ingredients: Omit<IngredientConfig, 'efficacy_base' | 'safety_score' | 'stability_score'>[],
): Promise<RatioOptimizationResponse> {
  return optimizeRatio({
    ingredients,
    population_size: 80,
    max_generations: 40,
  })
}

// MILP 配比优化（基于营养约束的精确求解）
export interface OptimizeLPRequest {
  total_dosage_g: number
  max_cost?: number
}

export interface MILPSolution {
  formula_id: number
  formula_name: string
  total_dosage_g: number
  feasible: boolean
  min_cost: number
  ratios: Array<{
    ingredient: string
    dosage_g: number
    percentage: number
  }>
  nutrition_matrix: Record<string, number>
  violation?: Record<string, number>
  solve_time_ms: number
}

export async function optimizeLP(
  formulaId: number,
  options?: OptimizeLPRequest,
): Promise<MILPSolution> {
  const response = await api.post(
    `${FORMULA_BASE_URL}/${formulaId}/optimize/lp`,
    null,
    { params: options },
  )
  return response.data
}

// ==================== 3. 兼容性检测 API ====================

export async function checkCompatibility(
  request: CompatibilityCheckRequest,
): Promise<CompatibilityCheckResponse> {
  const response = await api.post(`${FORMULA_BASE_URL}/compatibility/check`, request)
  return response.data
}

// 快速兼容性检查
export async function quickCheckCompatibility(
  ingredients: { name: string; amount_mg: number; percentage: number }[],
): Promise<CompatibilityCheckResponse> {
  return checkCompatibility({ ingredients })
}

// ==================== 4. 效果预测 API ====================

export async function predictEffect(
  request: EffectPredictionRequest,
): Promise<EffectPredictionResponse> {
  const response = await api.post(`${FORMULA_BASE_URL}/effect/predict`, request)
  return response.data
}

// 标准效果预测（24小时模拟）
export async function standardPredictEffect(
  formulaIngredients: {
    name: string
    amount_mg: number
    percentage: number
  }[],
): Promise<EffectPredictionResponse> {
  return predictEffect({
    formula_ingredients: formulaIngredients,
    body_weight_kg: 70,
    simulation_hours: 24,
    time_points: 100,
  })
}

// ==================== 5. 安全检查 API ====================

export async function checkSafety(
  request: SafetyCheckRequest,
): Promise<SafetyCheckResponse> {
  const response = await api.post(`${FORMULA_BASE_URL}/safety/check`, request)
  return response.data
}

// 快速安全检查
export async function quickSafetyCheck(
  ingredients: { name: string; amount_mg: number; percentage: number }[],
  targetGroup: 'adult' | 'pregnant' | 'children' | 'elderly' = 'adult',
): Promise<SafetyCheckResponse> {
  return checkSafety({
    ingredients,
    target_group: targetGroup,
    daily_dosage_g: ingredients.reduce((sum, ing) => sum + ing.amount_mg, 0) / 1000,
    usage_scenario: 'supplement',
  })
}

// ==================== 5b. 全局稳定性/风味预测（无需配方 ID）====================

export interface GlobalStabilityRequest {
  ingredients: { name: string; percentage?: number }[]
  temperature_c?: number
  humidity_pct?: number
  light_exposure?: string
}

export async function predictStability(
  request: GlobalStabilityRequest,
): Promise<{ predicted_shelf_life_months: number; stability_score: number; risk_factors: any[]; storage_recommendations: string[] }> {
  const response = await api.post(`${FORMULA_BASE_URL}/stability/predict`, request)
  return response.data
}

export interface GlobalTasteRequest {
  ingredients: { name: string; percentage?: number }[]
}

export async function predictTaste(
  request: GlobalTasteRequest,
): Promise<{ taste_profile: { bitter: number; sweet: number; umami: number; astringent: number; sour: number }; balance_score: number; acceptability: number }> {
  const response = await api.post(`${FORMULA_BASE_URL}/taste/predict`, request)
  return response.data
}

// ==================== 6. 增强配方生成 (完整管线) ====================

export async function generateDeepFormula(
  request: DeepGenerationRequest,
): Promise<DeepGenerationResponse> {
  const response = await api.post(`${FORMULA_BASE_URL}/deep-generation`, request)
  return response.data
}

// 一键智能生成（推荐参数）
export async function generateSmartFormula(
  ingredients: {
    name: string
    amount_mg: number
    percentage: number
    min_ratio?: number
    max_ratio?: number
    cost_per_gram?: number
  }[],
  options?: {
    targetEfficacy?: number
    safetyPriority?: boolean
    targetPopulation?: string
  },
): Promise<DeepGenerationResponse> {
  return generateDeepFormula({
    ingredients,
    mode: 'deep_integration',
    target_efficacy: options?.targetEfficacy ?? 0.75,
    safety_priority: options?.safetyPriority ?? true,
    target_population: options?.targetPopulation ?? 'adult',
    use_caching: true,
  })
}

// ==================== 7. 安全阈值管理 API (管理员) ====================

export async function getSafetyThresholds() {
  const response = await api.get(`${FORMULA_BASE_URL}/safety-thresholds`)
  return response.data
}

export async function updateSafetyThreshold(
  ingredientName: string,
  updates: Record<string, any>,
) {
  const response = await api.put(
    `${FORMULA_BASE_URL}/safety-thresholds/${encodeURIComponent(ingredientName)}`,
    updates,
  )
  return response.data
}

// ==================== 8. WebSocket 实时进度推送 ====================

type ProgressCallback = (message: OptimizationProgressMessage) => void

class OptimizationWebSocket {
  private ws: WebSocket | null = null
  private url: string
  private callbacks = new Set<ProgressCallback>()
  private reconnectAttempts = 0
  private maxReconnectAttempts = 3
  private reconnectDelay = 1000

  constructor(url = `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}${FORMULA_BASE_URL.replace('/api', '')}/ws/optimization-progress`) {
    this.url = url
  }

  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        this.ws = new WebSocket(this.url)

        this.ws.onopen = () => {
          logger.info('[WebSocket] 连接成功')
          this.reconnectAttempts = 0
          resolve()
        }

        this.ws.onmessage = (event) => {
          try {
            const message: OptimizationProgressMessage = JSON.parse(event.data)
            this.callbacks.forEach(callback => callback(message))
          } catch (error) {
            logger.error('[WebSocket] 消息解析失败:', error)
          }
        }

        this.ws.onerror = (error) => {
          logger.error('[WebSocket] 错误:', error)
          reject(error)
        }

        this.ws.onclose = () => {
          logger.info('[WebSocket] 连接关闭')
          this.attemptReconnect()
        }
      } catch (error) {
        reject(error)
      }
    })
  }

  private attemptReconnect() {
    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      this.reconnectAttempts++
      setTimeout(() => {
        logger.info(`[WebSocket] 尝试重连 (${this.reconnectAttempts}/${this.maxReconnectAttempts})...`)
        this.connect().catch(err => {
          logger.error('[WebSocket] 重连失败:', err)
        })
      }, this.reconnectDelay * this.reconnectAttempts)
    }
  }

  onProgress(callback: ProgressCallback): () => void {
    this.callbacks.add(callback)

    // 返回取消订阅函数
    return () => {
      this.callbacks.delete(callback)
    }
  }

  sendStartOptimization(taskId: string) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        type: 'start_optimization',
        task_id: taskId,
      }))
    }
  }

  disconnect() {
    if (this.ws) {
      this.ws.close()
      this.ws = null
    }
    this.callbacks.clear()
  }
}

// 创建 WebSocket 实例工厂
export function createOptimizationWebSocket(url?: string) {
  return new OptimizationWebSocket(url)
}

// ==================== 导出统一服务对象 ====================

export const formulaApi = {
  // 协同分析
  analyzeSynergy,
  batchAnalyzeSynergy,

  // 配比优化
  optimizeRatio,
  quickOptimizeRatio,

  // 兼容性检查
  checkCompatibility,
  quickCheckCompatibility,

  // 效果预测
  predictEffect,
  standardPredictEffect,

  // 安全检查
  checkSafety,
  quickSafetyCheck,

  // 增强生成
  generateDeepFormula,
  generateSmartFormula,

  // 阈值管理
  getSafetyThresholds,
  updateSafetyThreshold,

  // WebSocket
  createOptimizationWebSocket,

  // 实验室验证
  uploadLabValidationData,
  getValidationResults,
  generateValidationReport,

  // 系统健康
  getSystemHealthStatus,

  // ===== 新增：基础 CRUD =====
  list: listFormulas,
  get: getFormula,
  create: createFormula,
  update: updateFormula,
  patch: patchFormula,
  delete: deleteFormula,
  batchDelete: batchDeleteFormulas,

  // ===== 新增：审核流程 =====
  submit: submitFormula,
  review: reviewFormula,

  // ===== 新增：版本管理 =====
  versions: getFormulaVersions,
  getVersionDiff,
  rollbackToVersion,
  createVersion: createFormulaVersion,

  // ===== 新增：AI 推荐 =====
  recommendations: getAIRecommendations,

  // ===== 新增：导入导出 =====
  importFormulas,
  exportFormulas,
  downloadImportTemplate,

  // ===== 新增：操作日志 =====
  getOperationLogs,
  getOperationLogDetail,
  exportLogs,
  createBatchOperationLogs,

  // ===== 新增：权限检查 =====
  checkPermission,
  getUserPermissions,

  // ===== 新增：统计数据 =====
  getStatistics: getFormulaStatistics,

  // ===== 新增：批量状态变更 =====
  batchUpdateStatus: (ids: number[], status: string) =>
    api.patch(`${FORMULA_BASE_URL}/batch-status`, { ids, status }).then((r) => r.data),

  // ===== 新增：配比优化 =====
  optimizeLP,
  optimizeMultiAlgorithm,

  // ===== 新增：配方深度分析 =====
  analyzeFormulaSynergy,
  predictFormulaStability,
  predictFormulaTaste,
  checkFormulaSafety,
  checkFormulaCompatibility,
  predictFormulaEffect,

  // ===== 新增：全局分析（无需配方 ID，用于新建配方实时预览）=====
  predictStability,
  predictTaste,

  // ===== 新增：模板管理 =====
  getFormulaTemplates,
  createFormulaTemplate,
  updateFormulaTemplate,
  deleteFormulaTemplate,

  // ===== 新增：配方复制 =====
  copyFormula,
  exportFormulaPDF,
  exportFormulaExcel,
  applyOptimization,
  saveAnalysisResult,
  getAnalysisHistory,
}

// ==================== 9. 实验室验证 API（真实后端 /api/v1/lab-validation）====================

const LAB_VALIDATION_BASE_URL = '/lab-validation'

export async function uploadLabValidationData(
  request: LabValidationUploadRequest,
): Promise<LabValidationResponse> {
  // 前端请求形状 → 后端 LabExperimentData 形状
  const payload = {
    experiment_id: request.experiment_id,
    lab_name: request.metadata?.lab_name || '未命名实验室',
    experiment_date: (request.metadata?.test_date || new Date().toISOString().slice(0, 10)),
    researcher_name: request.metadata?.researcher || 'unknown',
    target_type: 'formula' as const,
    target_name: String(request.formula_id),
    target_id: Number(request.formula_id) || undefined,
    method_description: request.metadata?.notes,
    equipment_used: request.metadata?.instrument_info,
    measured_parameters: (Array.isArray(request.raw_data) && request.raw_data[0]) || request.raw_data || {},
    predicted_values: {},
  }
  const response = await api.post(`${LAB_VALIDATION_BASE_URL}/experiments`, payload)
  const submitResult = response.data || {}

  // 触发验证对比
  let validation: Record<string, any> = {}
  if (submitResult.experiment_id) {
    try {
      const vr = await api.post(`${LAB_VALIDATION_BASE_URL}/validate/${encodeURIComponent(submitResult.experiment_id)}`, {
        experiment_id: submitResult.experiment_id,
        tolerance_range: 0.1,
        significance_level: 0.05,
      })
      validation = vr.data || {}
    } catch {
      // 验证失败不阻断上传结果
    }
  }

  return {
    success: !!submitResult.success,
    validation_id: submitResult.experiment_id || request.experiment_id,
    data_points_count: Array.isArray(request.raw_data) ? request.raw_data.length : 0,
    validation_summary: validation.validation_summary || {},
    detailed_comparison: validation.parameter_comparisons || [],
    recommendations: validation.recommendations || [],
    quality_score: validation.overall_score || 0,
  }
}

export async function getValidationResults(
  formulaId: string,
  params?: { data_type?: string; limit?: number; offset?: number },
): Promise<any> {
  const response = await api.get(`${LAB_VALIDATION_BASE_URL}/experiments`, {
    params: {
      target_name: String(formulaId),
      page: Math.floor((params?.offset || 0) / (params?.limit || 20)) + 1,
      page_size: params?.limit || 20,
    },
  })
  const data = response.data || {}
  return {
    results: data.data || [],
    total: data.total || 0,
  }
}

export async function generateValidationReport(
  validationId: string,
  config?: ValidationReportConfig,
): Promise<any> {
  void config;
  // 后端当前无独立报告导出端点；返回实验完整详情（含验证结论与对比数据）
  const response = await api.get(`${LAB_VALIDATION_BASE_URL}/experiments/${encodeURIComponent(validationId)}`)
  return response.data
}

// ==================== 10. 系统健康监控 API ====================

export async function getSystemHealthStatus(): Promise<SystemHealthStatus> {
  const response = await api.get('/system/health')
  return response.data
}

// ==================== 11. 批量阈值管理 (管理员) ====================

export async function batchUpdateThresholds(
  updates: ThresholdUpdateRequest[],
): Promise<{ success_count: number; failed_items: { name: string; error: string }[] }> {
  const response = await api.put(`${FORMULA_BASE_URL}/safety-thresholds/batch`, updates)
  return response.data
}

export async function exportThresholdsToCSV(): Promise<string> {
  const response = await api.get(`${FORMULA_BASE_URL}/safety-thresholds/export`, {
    responseType: 'text',
  })
  return response.data
}

// ==================== 12. 基础 CRUD API（补充缺失方法）====================

export async function listFormulas(
  params?: FormulaListQueryParams,
): Promise<FormulaListResponse> {
  const response = await api.get(`${FORMULA_BASE_URL}`, { params })
  return response.data
}

export async function getFormula(id: string | number): Promise<Formula> {
  const response = await api.get(`${FORMULA_BASE_URL}/${id}`)
  return response.data
}

export async function createFormula(data: FormulaCreatePayload): Promise<Formula> {
  const response = await api.post(`${FORMULA_BASE_URL}`, data)
  return response.data
}

export async function updateFormula(
  id: string | number,
  data: Partial<FormulaCreatePayload>,
): Promise<Formula> {
  const response = await api.put(`${FORMULA_BASE_URL}/${id}`, data)
  return response.data
}

export async function patchFormula(
  id: string | number,
  data: Partial<FormulaCreatePayload>,
): Promise<Formula> {
  const response = await api.put(`${FORMULA_BASE_URL}/${id}`, data)
  return response.data
}

export async function deleteFormula(id: string | number): Promise<void> {
  await api.delete(`${FORMULA_BASE_URL}/${id}`)
}

export async function batchDeleteFormulas(
  ids: (string | number)[],
): Promise<{ success: number; failed: number }> {
  const response = await api.post(`${FORMULA_BASE_URL}/batch-delete`, { ids })
  return response.data
}

// ==================== 13. 审核流程 API ====================

export async function submitFormula(id: string | number): Promise<Formula> {
  const response = await api.post(`${FORMULA_BASE_URL}/${id}/submit`)
  return response.data
}

export async function reviewFormula(
  id: string | number,
  approved: boolean,
  notes?: string,
): Promise<Formula> {
  const response = await api.post(`${FORMULA_BASE_URL}/${id}/review`, {
    approved,
    notes,
  })
  return response.data
}

// ==================== 14. 版本管理 API ====================

export async function getFormulaVersions(formulaId: string | number): Promise<FormulaVersion[]> {
  const response = await api.get(`${FORMULA_BASE_URL}/${formulaId}/versions`)
  return response.data
}

export async function getVersionDiff(
  formulaId: string | number,
  v1: string,
  v2: string,
): Promise<VersionDiffResult> {
  const response = await api.get(
    `${FORMULA_BASE_URL}/${formulaId}/versions/diff`,
    { params: { v1, v2 } },
  )
  return response.data
}

export async function rollbackToVersion(
  formulaId: string | number,
  versionId: string,
): Promise<Formula> {
  const response = await api.post(
    `${FORMULA_BASE_URL}/${formulaId}/versions/${versionId}/rollback`,
  )
  return response.data
}

// ==================== 15. AI 推荐 API ====================

/** 后端 GET /formulas/recommendations 返回的成分级推荐项（formula_module.get_ai_recommendations） */
export interface AIIngredientRecommendation {
  ingredient_id: number
  name: string
  name_cn: string | null
  category: string | null
  is_food_homology: boolean
  /** 后端原始加权分（0~70+），非 0~1；展示时按需归一化 */
  score: number
  match_reasons: string[]
}

/**
 * AI 成分推荐（原始成分级形状）。
 * 修复：此前误调 POST /formulas/ai/recommendations（该路由不存在 → 404）。
 * 后端真实端点为 GET /formulas/recommendations，body 为 AIRecommendationRequest
 * {target_effects, preferred_categories?, max_results?}（formulas.py:322, schemas/formula.py:121）。
 *
 * 保持返回后端原始成分级形状：FormulaNewPage 直接消费（category/is_food_homology/
 * match_reasons/数值 score，点击添加成分到配方）。需要卡片形状的调用方
 * （FormulaDetailPage Tab5）自行映射，见该页 loadRecommendations。
 */
export async function getAIRecommendations(
  effects: string[],
  options?: { preferred_categories?: string[]; max_results?: number },
): Promise<AIIngredientRecommendation[]> {
  const response = await api.get<{ recommendations: AIIngredientRecommendation[]; total: number }>(
    `${FORMULA_BASE_URL}/recommendations`,
    {
      // 后端 get_recommendations 用 data: AIRecommendationRequest（Pydantic body），
      // FastAPI GET 端点从 request body 读取（非 query string）。实测 GET+body 才 200，
      // GET+params 因 body 缺失 → 422。故用 data 而非 params。
      data: {
        target_effects: effects,
        preferred_categories: options?.preferred_categories ?? [],
        max_results: options?.max_results ?? 6,
      },
    },
  )
  return response.data?.recommendations ?? []
}

// ==================== 16. 导入导出 API ====================

export async function importFormulas(
  request: FormulaImportRequest,
  onProgress?: (progress: number) => void,
): Promise<FormulaImportResult> {
  const formData = new FormData()
  formData.append('file', request.file)
  formData.append('mode', request.mode)

  if (request.options) {
    formData.append('options', JSON.stringify(request.options))
  }

  const response = await api.post(`${FORMULA_BASE_URL}/import`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: (progressEvent) => {
      if (onProgress && progressEvent.total) {
        const progress = Math.round((progressEvent.loaded * 100) / progressEvent.total)
        onProgress(progress)
      }
    },
  })

  return response.data
}

export async function exportFormulas(
  request: FormulaExportRequest,
  options?: FormulaExportOptions,
): Promise<Blob> {
  const response = await api.post(
    `${FORMULA_BASE_URL}/export`,
    request,
    {
      params: options,
      responseType: 'blob',
    },
  )
  return response.data
}

export async function downloadImportTemplate(): Promise<Blob> {
  const response = await api.get(`${FORMULA_BASE_URL}/import/template`, {
    responseType: 'blob',
  })
  return response.data
}

// ==================== 17. 操作日志 API ====================

export async function getOperationLogs(
  params?: OperationLogQueryParams,
): Promise<{ data: OperationLog[]; total: number }> {
  const response = await api.get(`${FORMULA_BASE_URL}/logs`, { params })
  return response.data
}

export async function getOperationLogDetail(id: string): Promise<OperationLog> {
  const response = await api.get(`${FORMULA_BASE_URL}/logs/${id}`)
  return response.data
}

export async function exportLogs(
  params: OperationLogQueryParams,
  format: 'excel' | 'csv',
): Promise<Blob> {
  const response = await api.get(`${FORMULA_BASE_URL}/logs/export`, {
    params: { ...params, format },
    responseType: 'blob',
  })
  return response.data
}

export async function createBatchOperationLogs(
  logs: {
    action: string
    target_type: string
    target_id: string
    target_name: string
    details?: Record<string, unknown>
    result: string
    error_message?: string
    operator_id: string
    operator_name: string
    operator_role: string
    ip_address?: string
    user_agent?: string
    created_at: string
    metadata?: Record<string, unknown>
  }[],
): Promise<void> {
  await api.post(`${FORMULA_BASE_URL}/logs/batch`, logs)
}

// ==================== 17b. 配方模板 API ====================

export interface FormulaTemplateItem {
  id: number
  code: string
  name: string
  description?: string | null
  category?: string | null
  effects: string[]
  ingredients: { name: string; role?: string; dosage?: string; category?: string }[]
  usage?: string | null
  usage_count: number
  is_featured: boolean
  is_active: boolean
}

export async function getFormulaTemplates(
  params?: { category?: string; include_inactive?: boolean },
): Promise<{ items: FormulaTemplateItem[]; total: number }> {
  const response = await api.get(`${FORMULA_BASE_URL}/templates`, { params })
  return response.data
}

// ==================== 18. 权限检查 API ====================

export async function checkPermission(permission: FormulaPermission): Promise<boolean> {
  const response = await api.get(`${FORMULA_BASE_URL}/permissions/check`, {
    params: { permission },
  })
  return response.data.has_permission
}

export async function getUserPermissions(): Promise<FormulaPermission[]> {
  const response = await api.get(`${FORMULA_BASE_URL}/permissions`)
  return response.data.permissions
}

// ==================== 19. 统计数据 API ====================

export async function getFormulaStatistics(): Promise<FormulaStatistics> {
  const response = await api.get(`${FORMULA_BASE_URL}/statistics`)
  return response.data
}

// ==================== 20. 营养成分计算 API ====================

export interface NutritionSummary {
  formula_id: number
  total_weight_g: number
  nutrition_per_100g: Record<string, number>
  total_nutrition: Record<string, number>
  allergens: string[]
  compliance: {
    passed: string[]
    issues: string[]
    is_compliant: boolean
  }
  warnings: string[]
}

export async function getFormulaNutrition(formulaId: number): Promise<NutritionSummary> {
  const response = await api.get(`${FORMULA_BASE_URL}/${formulaId}/nutrition`)
  return response.data
}

// ==================== 21. 营养成分表（GB 28050）====================

export interface NutritionLabelItem {
  nutrient: string
  unit: string
  is_mandatory: boolean
  per_100g: number
  per_serving: number | null
  nrv_percent: number | null
  claim?: string
}

export interface ServingInfo {
  serving_size_g: number
  servings_per_container: number
  package_size_g: number
}

export interface EnergyCheck {
  calculated_kj: number
  listed_kj: number
  diff_kj: number
  match: boolean
}

export interface ComplianceResult {
  is_compliant: boolean
  standard: string
  violations: any[]
  warnings: any[]
}

export interface NutritionLabelResult {
  formula_id: number
  formula_name: string
  serving_info: ServingInfo
  per_100g: Record<string, number>
  per_serving: Record<string, number>
  nrv_percentages: Record<string, number>
  label_items: NutritionLabelItem[]
  energy_check: EnergyCheck
  claims: string[]
  compliance: ComplianceResult
  unknown_ingredients: string[]
  warnings: string[]
  generated_at: string
  unit_system?: string
  display_unit?: string
}

export interface CalculateNutritionLabelRequest {
  serving_size_g?: number
  servings_per_container?: number
  unit_system?: string
}

export async function calculateNutritionLabel(
  formulaId: number,
  params: CalculateNutritionLabelRequest = {},
): Promise<NutritionLabelResult> {
  const response = await api.get<NutritionLabelResult>(
    `${FORMULA_BASE_URL}/${formulaId}/nutrition`,
    { params },
  )
  return response.data
}

// ==================== 22. 配方发布 API ====================

export async function publishFormula(formulaId: number): Promise<any> {
  const response = await api.post(`${FORMULA_BASE_URL}/${formulaId}/publish`)
  return response.data
}

export async function archiveFormula(formulaId: number): Promise<any> {
  const response = await api.post(`${FORMULA_BASE_URL}/${formulaId}/archive`)
  return response.data
}

export default formulaApi

// ==================== 23. 多算法融合优化 API ====================

export async function optimizeMultiAlgorithm(
  request: MultiAlgorithmRequest,
): Promise<MultiAlgorithmResponse> {
  const response = await api.post(`${FORMULA_BASE_URL}/optimize/multi-algorithm`, request)
  return response.data
}

// ==================== 24. 配方深度分析 API ====================

export interface FormulaSynergyResult {
  formula_id: number
  overall_si?: number
  pairs?: any[]
}

export interface FormulaStabilityResult {
  formula_id: number
  predicted_shelf_life_months?: number
  stability_score?: number
  risk_factors?: any[]
}

export interface FormulaTasteResult {
  formula_id: number
  taste_profile?: { bitter: number; sweet: number; umami: number; astringent: number; sour: number }
  balance_score?: number
  acceptability?: number
}

export interface FormulaSafetyResult {
  formula_id: number
  is_safe?: boolean
  overall_risk_score?: number
  alerts?: any[]
}

export interface FormulaCompatibilityResult {
  formula_id: number
  overall_score?: number
  error_count?: number
  warning_count?: number
  issues?: any[]
}

export async function analyzeFormulaSynergy(formulaId: number): Promise<FormulaSynergyResult> {
  const response = await api.post(`${FORMULA_BASE_URL}/${formulaId}/synergy/analyze`)
  return response.data
}

export async function predictFormulaStability(
  formulaId: number,
  options?: { temperature_c?: number; humidity_pct?: number; light_exposure?: string },
): Promise<FormulaStabilityResult> {
  const response = await api.post(`${FORMULA_BASE_URL}/${formulaId}/stability/predict`, null, { params: options })
  return response.data
}

export async function predictFormulaTaste(formulaId: number): Promise<FormulaTasteResult> {
  const response = await api.post(`${FORMULA_BASE_URL}/${formulaId}/taste/predict`)
  return response.data
}

export async function checkFormulaSafety(
  formulaId: number,
  options?: { daily_dosage_g?: number; target_group?: string },
): Promise<FormulaSafetyResult> {
  const response = await api.post(`${FORMULA_BASE_URL}/${formulaId}/safety/check`, null, { params: options })
  return response.data
}

export async function checkFormulaCompatibility(formulaId: number): Promise<FormulaCompatibilityResult> {
  const response = await api.post(`${FORMULA_BASE_URL}/${formulaId}/compatibility/check`)
  return response.data
}

export async function predictFormulaEffect(formulaId: number, options?: any): Promise<EffectPredictionResponse> {
  void options;
  const response = await api.post(`${FORMULA_BASE_URL}/${formulaId}/effect/predict`)
  return response.data
}

// ==================== 25. 模板管理 API ====================

export interface FormulaTemplate {
  id: number
  code: string
  name: string
  description?: string
  category?: string
  effects: string[]
  usage_count: number
  is_featured: boolean
}

export async function createFormulaTemplate(data: Partial<FormulaTemplate>): Promise<FormulaTemplate> {
  const response = await api.post(`${FORMULA_BASE_URL}/templates`, data)
  return response.data
}

export async function updateFormulaTemplate(code: string, data: Partial<FormulaTemplate>): Promise<FormulaTemplate> {
  const response = await api.put(`${FORMULA_BASE_URL}/templates/${code}`, data)
  return response.data
}

export async function deleteFormulaTemplate(code: string): Promise<any> {
  const response = await api.delete(`${FORMULA_BASE_URL}/templates/${code}`)
  return response.data
}

// ==================== 26. 配方复制 API ====================

export async function copyFormula(formulaId: number): Promise<Formula> {
  const response = await api.post(`${FORMULA_BASE_URL}/${formulaId}/copy`)
  return response.data
}

// ==================== 27. 配方导出 API ====================

export interface ExportedFormula {
  id: number
  code: string
  name: string
  description: string
  status: string
  version: number
  target_effects: string[]
  dosage: string
  processing_method: string
  storage_conditions: string
  shelf_life: string
  ingredients: any[]
  peptides: any[]
  created_at: string
  updated_at: string
  format?: string
  generated_at?: string
}

export async function exportFormulaPDF(formulaId: number): Promise<ExportedFormula> {
  const response = await api.get(`${FORMULA_BASE_URL}/${formulaId}/export`, {
    params: { format_type: 'pdf' },
  })
  return response.data
}

export async function exportFormulaExcel(formulaId: number): Promise<Blob> {
  const response = await api.get(`${FORMULA_BASE_URL}/${formulaId}/export`, {
    params: { format_type: 'excel' },
    responseType: 'blob',
  })
  return response.data
}

// ==================== 28. 优化结果应用 API ====================

export interface OptimizeApplyRequest {
  ratios: Array<{
    ingredient: string
    dosage_g: number
    percentage: number
  }>
}

export interface OptimizeApplyResult {
  success: boolean
  formula_id: number
  message: string
  applied_ratios: any[]
}

export async function applyOptimization(
  formulaId: number,
  request: OptimizeApplyRequest,
): Promise<OptimizeApplyResult> {
  const response = await api.post(`${FORMULA_BASE_URL}/${formulaId}/optimize/apply`, request)
  return response.data
}

// ==================== 29. 分析结果持久化 API ====================

export async function saveAnalysisResult(
  formulaId: number,
  type: string,
  result: any,
): Promise<any> {
  const response = await api.post(`${FORMULA_BASE_URL}/${formulaId}/analysis/save`, { type, result })
  return response.data
}

export async function getAnalysisHistory(formulaId: number): Promise<any> {
  const response = await api.get(`${FORMULA_BASE_URL}/${formulaId}/analysis/history`)
  return response.data
}

// ==================== 配方案例库 API ====================

export interface FormulaCase {
  id: string | number
  title: string
  summary: string
  content?: string
  category: string
  tags: string[]
  cover_image?: string
  is_featured: boolean
  generated_by_ai: boolean
  views: number
  likes: number
  bookmarks?: number
  formula_name?: string
  formula_id?: string | number
  creator_name?: string
  created_by?: string
  created_at: string
  updated_at: string
}

export interface CaseComment {
  id: string | number
  content: string
  author: string
  user_name?: string
  parent_id?: string | number
  created_at: string
  likes: number
  replies?: CaseComment[]
}

export interface CaseListParams {
  page?: number
  page_size?: number
  sort_by?: string
  sort_dir?: 'asc' | 'desc'
  keyword?: string
  category?: string
  featured_only?: boolean
}

export interface CaseStats {
  total: number
  featured: number
  total_views: number
  total_likes: number
}

/** 配方案例分类及其数量，对应 GET /formulas/cases/categories 返回项 */
export interface CaseCategoryCount {
  category: string
  count: number
}

/** 创建配方案例请求体，字段与后端 formula_cases.py::CaseCreate 一一对应 */
export interface CreateFormulaCasePayload {
  title: string
  formula_id: number
  summary: string
  content: string
  category?: string
  tags?: string[]
  cover_image?: string | null
  is_featured?: boolean
  generated_by_ai?: boolean
}

/** 案例列表分页信封，对应后端 GET /formulas/cases 的 CaseListResponse。
 *  total = 当前筛选条件下的总条数（后端在 offset/limit 之前计数），
 *  featured = 当前返回页中推荐案例的数量（后端对已富化结果求和），
 *  cases = 当前页案例数组。 */
export interface CaseListResponse {
  cases: FormulaCase[]
  total: number
  featured: number
}

export async function getFormulaCases(params?: CaseListParams): Promise<CaseListResponse> {
  const response = await api.get('/formulas/cases', { params })
  return response.data
}

export async function getCaseStats(): Promise<CaseStats> {
  const response = await api.get('/formulas/cases/stats')
  return response.data
}

export async function getCaseCategories(): Promise<CaseCategoryCount[]> {
  const response = await api.get('/formulas/cases/categories')
  return response.data
}

export async function getTrendingCases(limit: number = 5): Promise<FormulaCase[]> {
  const response = await api.get('/formulas/cases/trending', { params: { limit } })
  return response.data
}

/** 创建配方案例，对应 POST /formulas/cases（后端要求案例必须挂靠已存在的配方） */
export async function createFormulaCase(payload: CreateFormulaCasePayload): Promise<FormulaCase> {
  const response = await api.post('/formulas/cases', payload)
  return response.data
}

/** 更新配方案例的字段，对应后端 formula_cases.py::CaseUpdate。
 *  与创建不同：formula_id 不可改（案例始终挂靠原配方），字段全部可选，只提交要改的。 */
export interface UpdateFormulaCasePayload {
  title?: string
  category?: string
  tags?: string[]
  summary?: string
  content?: string
  cover_image?: string | null
  is_featured?: boolean
}

/** 部分更新配方案例，对应 PUT /formulas/cases/{case_id}。
 *  仅案例作者可改；跨租户由后端返回 403。 */
export async function updateFormulaCase(
  id: string | number,
  payload: UpdateFormulaCasePayload,
): Promise<FormulaCase> {
  const response = await api.put(`/formulas/cases/${id}`, payload)
  return response.data
}

export async function getFormulaCase(id: string | number): Promise<FormulaCase> {
  const response = await api.get(`/formulas/cases/${id}`)
  return response.data
}

export async function toggleCaseLike(id: string | number): Promise<{ liked: boolean }> {
  const response = await api.post(`/formulas/cases/${id}/like`)
  return response.data
}

export async function getCaseComments(id: string | number) {
  const response = await api.get(`/formulas/cases/${id}/comments`)
  return response.data
}

export async function createCaseComment(id: string | number, comment: { content: string; author?: string }) {
  const response = await api.post(`/formulas/cases/${id}/comments`, comment)
  return response.data
}

export async function deleteFormulaCase(id: string | number): Promise<void> {
  await api.delete(`/formulas/cases/${id}`)
}

export async function toggleBookmark(id: string | number): Promise<{ bookmarked: boolean }> {
  const response = await api.post(`/formulas/cases/${id}/bookmark`)
  return response.data
}

export async function reportCase(id: string | number, reason: string, reportType?: string) {
  void reportType;
  const response = await api.post(`/formulas/cases/${id}/report`, { reason })
  return response.data
}

export async function getCasesByFormula(formulaId: string | number): Promise<FormulaCase[]> {
  const response = await api.get(`/formulas/cases/by-formula/${formulaId}`)
  return response.data
}

// ==================== 成分管理 API ====================

export interface AddIngredientRequest {
  ingredient_id: number
  dosage_g: number
  prep?: string
}

export interface RemoveIngredientRequest {
  ingredient_id: number
}

export interface UpdateIngredientRequest {
  ingredient_name: string
  dosage_g: number
  prep?: string
  ingredient_name_new?: string
}

export interface UpdateStepsRequest {
  steps: Array<{
    step_number: number
    description: string
    temperature?: { min: number; max: number; unit: string }
    duration?: { value: number; unit: string }
    equipment?: string
    notes?: string
  }>
}

export async function addIngredientToFormula(
  formulaId: number,
  data: AddIngredientRequest,
): Promise<any> {
  const response = await api.post(`/formulas/${formulaId}/ingredients/add`, data)
  return response.data
}

export async function removeIngredientFromFormula(
  formulaId: number,
  data: RemoveIngredientRequest,
): Promise<any> {
  const response = await api.post(`/formulas/${formulaId}/ingredients/remove`, data)
  return response.data
}

export async function removeIngredientByName(
  formulaId: number,
  ingredientName: string,
): Promise<any> {
  const response = await api.post(`/formulas/${formulaId}/ingredients/remove`, { ingredient_name: ingredientName })
  return response.data
}

export async function updateIngredientInFormula(
  formulaId: number,
  data: UpdateIngredientRequest,
): Promise<any> {
  const response = await api.post(`/formulas/${formulaId}/ingredients/update`, data)
  return response.data
}

export async function updateFormulaSteps(
  formulaId: number,
  data: UpdateStepsRequest,
): Promise<any> {
  const response = await api.put(`/formulas/${formulaId}/steps`, data)
  return response.data
}

// ==================== 成分搜索 API ====================

export interface HerbSearchResult {
  id: string
  name: string
  nameCn: string
  pinyin: string
  latin: string
  category: string
  is_food_homology: boolean
  properties?: Array<{ name: string; value: string; unit: string }>
}

export interface HerbSearchResponse {
  success: boolean
  data: {
    items: HerbSearchResult[]
    total: number
    page: number
    page_size: number
  }
}


export async function createFormulaVersion(
  formulaId: number,
  changeSummary?: string,
): Promise<any> {
  const response = await api.post(
    `${FORMULA_BASE_URL}/${formulaId}/versions`,
    { change_summary: changeSummary },
  )
  return response.data
}
export async function searchHerbs(
  keyword: string,
  page: number = 1,
  pageSize: number = 10,
): Promise<HerbSearchResponse> {
  const response = await api.get('/ingredients', {
    params: { search: keyword, page, page_size: pageSize },
  })
  return response.data
}