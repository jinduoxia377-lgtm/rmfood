/**
 * 配方报告真实分析 API 客户端
 *
 * 封装后端「配方报告分析」端点，供配方面板「生成报告」功能调用：
 * - POST /api/v1/ai/formula/report/analyze      真实调用 synergy/compatibility/sensory 引擎
 * - POST /api/v1/ai/formula/report/ai-summary   调用 LLMService 生成真实 AI 执行摘要/方解叙事
 *
 * 请求封装与鉴权复用项目统一 axios 实例（@/api/client，baseURL=/api/v1，
 * 自动携带 JWT Cookie/CSRF），与 ai.ts 的 validateAiFormula 等保持一致。
 *
 * 诚实优先：后端引擎未覆盖的维度返回 null / pending，前端不得以常量冒充实测值。
 * AI 摘要在 LLM 不可用/超时时返回 success=false，调用方应降级到现有启发式摘要。
 *
 * @version 1.0.0
 */

import api from '@/api/client'

/* ================================================================== */
/*  公共入参类型                                                        */
/* ================================================================== */

/** 配方报告分析入参中的单个成分 */
export interface ReportIngredientInput {
  /** 成分名称 */
  name: string
  /** 剂量（克/天），可选 */
  dosage?: number
  /** 功效描述，可选 */
  efficacy?: string
  /** 君臣佐使角色，可选 */
  role?: string
  /** 用量（毫克），可选 */
  amount_mg?: number
  /** 占比 %，可选 */
  percentage?: number
}

/** 目标人群 */
export type TargetPopulation = 'adult' | 'pregnant' | 'children' | 'elderly'

/* ================================================================== */
/*  /report/analyze 返回类型                                            */
/* ================================================================== */

/** 协同机制的数据来源：引擎实测 / 味觉库 / 默认参数 / 待实测 */
export type MechanismDataSource = 'engine' | 'taste_predictor' | 'default' | 'pending'

/** 单个协同机制的得分 */
export interface SynergyMechanism {
  /** 机制类型（如 bliss_independence / pk_interaction / gibbs_stability / network_pharmacology / taste_matrix） */
  mechanism_type: string
  /** 机制中文名 */
  mechanism_label: string
  /** 得分（范围随机制不同） */
  score: number
  /** 置信度 [0,1] */
  confidence: number
  /** 数据来源标注：pending 表示缺少实测参数，得分不代表实测协同强度 */
  data_source: MechanismDataSource
  /** 说明/备注 */
  note: string | null
}

/** 单个成分对的协同分析结果 */
export interface SynergyPairResult {
  /** 成分对 [name_a, name_b] */
  ingredient_pair: string[]
  /** 综合协同指数 SI [0,1]；引擎失败时为 null */
  overall_si: number | null
  /** 主导机制类型 */
  dominant_mechanism: string | null
  /** 主导机制中文名 */
  dominant_mechanism_label: string | null
  /** 5 种机制的得分明细 */
  mechanisms: SynergyMechanism[]
  /** 该成分对的数据覆盖情况 */
  data_coverage: {
    has_taste_data: boolean
    has_network_targets: boolean
    note: string
  }
  /** 引擎调用失败时的错误信息 */
  error?: string
}

/** 协同作用分析（两两）汇总 */
export interface SynergyAnalysis {
  available: boolean
  /** 成分对数量 */
  pair_count?: number
  /** 各成分对结果 */
  pairs?: SynergyPairResult[]
  /** 平均 SI */
  mean_si?: number | null
  /** 最高 SI */
  max_si?: number | null
  /** 最低 SI */
  min_si?: number | null
  /** 主导机制分布 {机制类型: 出现次数} */
  dominant_mechanism_distribution?: Record<string, number>
  /** 引擎标识 */
  engine?: string
  /** 成分不足等场景的说明 */
  note?: string
  /** 引擎不可用时的错误 */
  error?: string
}

/** 兼容性问题条目 */
export interface CompatibilityIssue {
  level: 'error' | 'warning' | 'info'
  category: 'chemical' | 'pharmacological' | 'nutritional' | 'regulatory'
  description: string
  scientific_basis: string
  suggestion: string
  affected_ingredients: string[]
  /** 严重度 0-10 */
  severity_score: number
}

/** 兼容性数据覆盖情况 */
export interface CompatibilityDataCoverage {
  total_ingredients: number
  covered_ingredients: number
  coverage_ratio: number
  note: string
}

/** 兼容性检测（4 层）结果 */
export interface CompatibilityAnalysis {
  available: boolean
  /** 综合得分 0-100 */
  overall_score?: number | null
  passed_checks?: number
  total_checks?: number
  error_count?: number
  warning_count?: number
  info_count?: number
  issues?: CompatibilityIssue[]
  recommendations?: string[]
  data_coverage?: CompatibilityDataCoverage
  /** 模块不可用时的错误 */
  error?: string
}

/** 感官综合评分 */
export interface SensoryScores {
  overall: number
  taste: number
  flavor: number
  mouthfeel: number
  appearance: number
}

/** 感官味觉轮廓（0-10） */
export interface SensoryTasteProfile {
  sweetness: number
  sourness: number
  bitterness: number
  spiciness: number
  saltiness: number
  umami: number
  astringency: number
}

/** 感官口感质地（0-10） */
export interface SensoryMouthfeelProfile {
  thickness: number
  smoothness: number
  freshness: number
  richness: number
  aftertaste: number
}

/** 感官风味描述 */
export interface SensoryFlavorNote {
  name: string
  intensity: number
  description: string
}

/** 感官评价结果（理论预测，非人体实测） */
export interface SensoryAnalysis {
  available: boolean
  formula_name?: string
  taste_profile?: SensoryTasteProfile | null
  mouthfeel?: SensoryMouthfeelProfile | null
  scores?: SensoryScores | null
  flavor_notes?: SensoryFlavorNote[]
  pros?: string[]
  cons?: string[]
  optimization_suggestions?: string[]
  recommended_uses?: string[]
  data_coverage?: {
    total_ingredients: number
    covered_ingredients: number
    covered_names: string[]
    note: string
  }
  /** 模块不可用时的错误 */
  error?: string
}

/** /report/analyze 完整返回 */
export interface ReportAnalysisResult {
  success: boolean
  /** 参与分析的成分数量 */
  ingredient_count: number
  formula_id?: string | null
  formula_name?: string | null
  target_population: TargetPopulation
  /** 协同作用分析；成分不足或引擎不可用时 available=false */
  synergy: SynergyAnalysis | null
  /** 兼容性检测；引擎不可用时 available=false */
  compatibility: CompatibilityAnalysis | null
  /** 感官评价；引擎不可用时 available=false */
  sensory: SensoryAnalysis | null
  /** 暂无真实数据的维度列表（标注为待实测） */
  pending_dimensions: string[]
  /** 入参为空等场景的错误信息 */
  error?: string
}

/* ================================================================== */
/*  /report/ai-summary 类型                                             */
/* ================================================================== */

/** /report/ai-summary 请求 */
export interface AiSummaryRequest {
  /** 配方成分列表（用于补充上下文） */
  ingredients?: ReportIngredientInput[]
  /** 配方名称 */
  formula_name?: string
  /** /report/analyze 的完整分析结果；未提供 digest 时用于生成事实摘要 */
  analysis?: ReportAnalysisResult
  /** 预生成的事实摘要文本（优先于 analysis） */
  analysis_digest?: string
  target_population?: TargetPopulation
}

/** AI 摘要失败错误 */
export interface AiSummaryError {
  code: 'LLM_UNAVAILABLE' | 'LLM_TIMEOUT' | 'LLM_ERROR' | 'EMPTY_SUMMARY' | 'INTERNAL_ERROR'
  message: string
}

/** /report/ai-summary 返回 */
export interface AiSummaryResult {
  success: boolean
  /** 生成的执行摘要/方解叙事文本；失败时为 null */
  summary: string | null
  model?: string | null
  provider?: string | null
  usage?: Record<string, number> | null
  /** 失败原因；成功时缺省 */
  error?: AiSummaryError
  /** true 表示后端建议前端降级到启发式摘要 */
  fallback_available: boolean
}

/* ================================================================== */
/*  API 调用封装                                                        */
/* ================================================================== */

/**
 * 配方报告真实分析（协同/兼容性/感官）
 * POST /api/v1/ai/formula/report/analyze
 *
 * @param req 配方成分列表 + 可选 formula_id/formula_name/target_population
 * @returns 结构化分析结果；引擎未覆盖维度标注 pending，调用方据此诚实展示
 */
export async function analyzeFormulaReport(
  req: {
    ingredients: ReportIngredientInput[]
    formula_id?: string
    formula_name?: string
    target_population?: TargetPopulation
  },
): Promise<ReportAnalysisResult> {
  const res = await api.post<ReportAnalysisResult>('/ai/formula/report/analyze', req)
  return res.data
}

/**
 * 配方报告 AI 执行摘要/方解叙事（真实 LLM）
 * POST /api/v1/ai/formula/report/ai-summary
 *
 * 传入 analyzeFormulaReport 的结果（或其 digest）以生成基于真实数据的摘要。
 * LLM 不可用/超时时返回 success=false，调用方应降级到现有启发式摘要：
 * @example
 * const r = await generateReportAiSummary({ analysis, formula_name })
 * const summary = r.success ? r.summary : heuristicFallback()
 *
 * @param req 分析结果 + 配方名称（+ 可选 digest/成分/人群）
 * @returns 摘要文本或降级信号
 */
export async function generateReportAiSummary(
  req: AiSummaryRequest,
): Promise<AiSummaryResult> {
  const res = await api.post<AiSummaryResult>('/ai/formula/report/ai-summary', req)
  return res.data
}

/**
 * 判断 AI 摘要是否需要降级（success=false 且建议降级）。
 * 便于调用方一行判断是否回退到启发式摘要。
 */
export function shouldFallbackToHeuristicSummary(result: AiSummaryResult): boolean {
  return !result.success || !result.summary || result.fallback_available === true
}
