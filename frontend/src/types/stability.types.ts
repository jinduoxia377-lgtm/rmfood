/**
 * Stability Types - 稳定性评估数据模型
 *
 * 用于化学稳定性、物理稳定性和保质期预测的数据结构定义
 * 基于 Arrhenius 方程和 Q10 法则的货架寿命预测模型
 */

export interface StabilityDataPoint {
  /** 时间点 (天/月/年) */
  time: number
  /** 时间单位 */
  timeUnit: 'day' | 'month' | 'year'
  /** 有效成分含量 (%) */
  potency: number
  /** 杂质含量 (ppm) */
  impurities: number
  /** pH 值 */
  ph?: number
  /** 水分含量 (%) */
  moisture?: number
}

/** 储存条件配置 */
export interface StorageCondition {
  temperature: number
  humidity: number
  lightExposure: 'dark' | 'ambient' | 'bright'
  packaging: 'sealed' | 'semi-permeable' | 'open'
}

/** 稳定性评估结果 */
export interface StabilityAssessment {
  /** 综合稳定性评分 (0-100)。本地计算与 AI 分析同刻度（后端 0-1 × 100） */
  score: number
  /** 预测保质期 (天) */
  shelfLifeDays: number
  /** 主要降解途径 */
  degradationPathway: string[]
  /** 关键影响因素 */
  criticalFactors: string[]
  /** 储存建议 */
  storageRecommendations: string[]
  /** 时间序列数据 */
  timeSeriesData: StabilityDataPoint[]
  /** 各因素贡献分析 */
  factorContributions: FactorContribution[]
  /**
   * 参数来源（仅本地计算填充）：
   * - `remote`：使用后端 `/stability/params` 同源参数，与 AI 分析同口径；
   * - `fallback`：参数端点不可用，简化模型，UI 必须标注「仅供参考」。
   */
  parameterSource?: 'remote' | 'fallback'
  /** 预测保质期（月）—— 便于与 AI 分析（estimated_shelf_life_months）直接对照 */
  shelfLifeMonths?: number
  /** 货架期中间量（与后端 shelf_life_details 对齐） */
  shelfLifeDetails?: StabilityShelfLifeDetails
  /** 走保守默认参数的未知成分名（UI 可提示做加速试验） */
  unknownIngredients?: string[]
}

/** 货架期中间量（与后端 stability_model.ShelfLifeResult 对齐） */
export interface StabilityShelfLifeDetails {
  /** 降至 90% 活性所需月数（后端积分窗口内线性插值） */
  monthsTo90: number
  /** 降至 80% 活性所需月数 */
  monthsTo80: number
  /** 推荐货架期（月）= min(monthsTo90, 参考货架期 × 0.8) */
  predictedMonths: number
  /** 后端同刻度评分 [0, 1] */
  score: number
  /** 后端积分窗口（月），用于解释「未跌破阈值时取窗口长度」的行为 */
  integrationWindowMonths: number
}

/** 因素贡献度 */
export interface FactorContribution {
  factor: string
  impact: number
  description: string
}

/** Arrhenius 参数 */
export interface ArrheniusParams {
  /** 频率因子 (s^-1) */
  A: number
  /** 活化能 (J/mol) */
  Ea: number
  /** 气体常数 (8.314 J/(mol·K)) */
  R?: number
}

// const DEFAULT_ARRHENIUS_PARAMS: Required<ArrheniusParams> = {
//   A: 1e10,
//   Ea: 75000,
//   R: 8.314
// }
