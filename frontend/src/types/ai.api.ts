/**
 * AI 智能助手中心 — API 响应类型定义
 *
 * 所有 AI API 的请求/响应类型统一在此定义，
 * 由 src/api/ai.ts 导入使用。
 * 其他模块通过 '@/types/ai.api' 或 '@/api/ai'（重新导出）导入。
 *
 * @module types/ai.api
 */

// ===== 配方生成 =====

export interface PatentSynergyScores {
  bliss_independence: number;
  pk_interaction: number;
  gibbs_stability: number;
  network_pharmacology: number;
  taste_matrix: number;
  overall_si: number;
  weighted_score: number;
  dominant_mechanism: string;
  quality_level: string;
  confidence: number;
}

/**
 * 知识库 RAG 检索证据（配方生成响应级字段，后端 formula_generation_service 注入）。
 * 归一化层（api/ai.ts normalizeGenerateResponse）会将其透传到每个候选，
 * 供 FormulaResultsPro 渲染「知识库证据」摘要；缺失时 UI 显示「暂无知识库证据」占位。
 */
export interface RAGEvidence {
  /** RAG 检索是否真正返回了知识块 */
  enabled: boolean;
  /** 实际检索查询 */
  query: string;
  /** 检索到的知识块（source/score/content） */
  chunks: Array<{ source: string; score: number; content: string }>;
  /** 命中正向知识条目的药材中文名 */
  whitelist: string[];
  /** 命中禁忌/毒性/用量限制的药材中文名 */
  blacklist: string[];
  /** 知识摘要 */
  summary: string;
  /** 检索异常信息（可选） */
  error?: string | null;
}

/**
 * 配方候选统一类型（权威定义，见 types/index.ts 的 re-export）。
 *
 * 合并自原 types/index.ts 的 AICandidate（模型管理域字段：provider/model/maxTokens/...）
 * 与原 types/ai.api.ts 的 AICandidate（配方生成域字段），保留双方字段并集。
 * 配方生成主域字段（id/name/effects）保持必填，模型管理域字段全部可选。
 */
/** 安全合规三态（前端 UI 呈现口径，ADR-046 L5 可信呈现层） */
export type SafetyVerdictStatus = 'passed' | 'needs_attention' | 'unverified'

/**
 * 安全合规裁定（含信任来源）。
 * 原则「不向用户传递未经证实的信任」：无裁定 = unverified（灰态），禁止由评分反推。
 */
export interface SafetyVerdict {
  status: SafetyVerdictStatus
  /** 裁定来源：backend_verdict=后端安全闸门；explicit_flag=后端显式 safety_passed；none=无裁定（灰态） */
  source: 'backend_verdict' | 'explicit_flag' | 'none'
  /** 人类可读原因（violation/warning 摘要），unverified 时通常为 undefined */
  reason?: string
  /** 后端 violations 原文（needs_attention 时非空） */
  violations?: string[]
  /** 后端 warnings 原文 */
  warnings?: string[]
}

/**
 * 辨证推理链（C1 辨证推理透明化）。
 *
 * 后端 SyndromeInductionEngine 由体质/症状/指标归纳出的「体质→证型→治法→经典方骨架」
 * 推理链，作为 /ai/generate 的**响应级**字段 `syndrome_reasoning` 返回（自由 dict，无
 * response_model 剥离）。归一化层（api/ai.ts normalizeGenerateResponse）将其透传到每个
 * 候选并保留响应级，持久化到 ai_recommendations，详情页「辨证与目标」区块展示。
 *
 * 诚实红线：以下字段全部是后端已算出的真值，前端只透传/展示，零编造；
 * 降级/兜底路径后端不附加（保持 undefined），前端诚实降级不伪造证型/治法/骨架。
 */
export interface SyndromeReasoning {
  /** 主证型名（如「脾虚证」） */
  primary_syndrome?: string;
  /** 治法名数组（如 ['益气健脾']） */
  treatment_methods?: string[];
  /** 经典方骨架名（如「四君子汤」） */
  skeleton_name?: string;
  /** 骨架古籍出处（如「《太平惠民和剂局方》」） */
  skeleton_source?: string;
  /** 骨架偏置药材名（经 L0 准入的 106 目录药材） */
  bias_herbs?: string[];
  /** 体质权重（如 { '气虚质': 1.0 }） */
  constitution_weights?: Record<string, number>;
}

export interface AICandidate {
  id: string;
  name: string;
  /**
   * 成分列表。
   * 注意：后端 /ai/generate 主端点实际返回 `herb_combination`（[{name,name_cn,dosage,dosage_g,role}]），
   * 归一化层（api/ai.ts normalizeGenerateCandidate）会将其映射到此字段；
   * 直接消费原始响应时该字段可能缺失，请用 `herb_combination ?? []` 兜底。
   */
  ingredients?: {
    name: string;
    dosage: string;
    unit: string;
    amount_mg?: number;
    dosage_g?: number;
  }[];
  /**
   * 综合评分。
   * 后端主端点返回 `overall_score`，归一化层会补 `score = overall_score`；
   * 直接消费原始响应时该字段可能缺失，请用 `overall_score ?? synergy_score ?? 0` 兜底。
   */
  score?: number;
  effects: string[];
  formula_name?: string;
  herb_combination?: Array<{
    name?: string;
    /** 后端 genetic 系列字段改名后的中文名（task-1 后端同步），归一化层优先读取 */
    name_cn?: string;
    id?: string;
    /** 显示剂量字符串（如 "12g"）；数值剂量请用 dosage_g / dosage_mg */
    dosage?: string;
    dosage_g?: number;
    /** 历史字段名：GA 系列数值即克（不再 /1000），归一化层按克处理 */
    dosage_mg?: number;
    role?: string;
  }>;
  synergy_score?: number;
  patent_synergy_scores?: PatentSynergyScores;
  peptide_candidates?: { name: string; sequence: string }[];
  safety_passed?: boolean;
  /**
   * 安全合规三态裁定（ADR-046 L5）。由 api/ai.ts deriveSafetyVerdict 唯一推导：
   * passed（绿）/ needs_attention（黄）/ unverified（灰虚线，未校验）。
   * UI 必须按此渲染，禁止由 safety_score 反推绿色「安全合规」。
   */
  safety_verdict?: SafetyVerdict;
  /** 归一化层（api/ai.ts normalizeGenerateCandidate）补充的安全性得分（0-1；null/缺失=未校验，不补0） */
  safety_score?: number;
  /** 成本/功效得分（后端 /ai/generate 主端点返回，归一化层透传保留） */
  cost_score?: number;
  efficacy_score?: number;
  safety_details?: { warnings: string[]; contraindications: string[]; summary: string };
  taste_score?: number;
  stability_score?: number;
  overall_score?: number;
  /** 部分评估服务失败时为 true（降级标志，UI 应明示「部分评估暂不可用」，禁止伪造默认分） */
  degraded?: boolean;
  generated_by?: string;
  generated_at?: string;
  description?: string;
  /**
   * 后端 L4 机理阐释（阶段2续 `/ai/generate` 每候选招带，normalizeGenerateCandidate
   * 经 `...c` spread 透传保留）。含 explanation（方解与机理主文本）、mechanisms
   * （逐药材成分→靶点网络药理）、synergy（配伍协同）等；degraded=true 表示机理生成降级。
   * 方解面板应优先消费此字段（后端现成机理），无则回退 interpretFormula / explanation。
   */
  mechanism?: {
    explanation?: string;
    constitution?: string;
    mechanisms?: Array<{
      herb?: string;
      effects?: string;
      compounds?: string[];
      targets?: string[];
      diseases?: string[];
      note?: string;
    }>;
    synergy?: string;
    safety?: Record<string, unknown>;
    usage?: Record<string, unknown>;
    monitoring?: Array<Record<string, unknown>>;
    disclaimer?: string;
    degraded?: boolean;
  };
  algorithm_info?: {
    strategy: string;
    generation: number;
    evaluations: number;
    convergence_generation: number;
  };
  explanation?: {
    formula_name: string;
    structure_analysis: string;
    mechanism_explanation: string;
    synergistic_analysis: string;
    suitable_population: string;
    contraindications: string;
    usage_instructions: string;
    monitoring_suggestions: string;
  };
  /**
   * 知识库 RAG 检索证据（响应级，归一化层 normalizeGenerateResponse 透传到每个候选）。
   * 缺失时 UI 显示「暂无知识库证据」占位，不报错。
   */
  rag_evidence?: RAGEvidence;
  /**
   * 辨证推理链（响应级，归一化层 normalizeGenerateResponse 透传到每个候选）。
   * 由后端 SyndromeInductionEngine 由体质/症状/指标归纳，缺失时 UI 诚实降级不渲染。
   */
  syndrome_reasoning?: SyndromeReasoning;

  // ── 模型管理域字段（合并自原 types/index.ts AICandidate；配方生成域通常不使用）──
  provider?: string;
  model?: string;
  version?: string;
  capabilities?: string[];
  maxTokens?: number;
  costPerToken?: number;
  latencyMs?: number;
  accuracyScore?: number;
  safetyRating?: 'safe' | 'moderate' | 'risky' | 'unknown';
  isAvailable?: boolean;
  documentationUrl?: string;
  config?: Record<string, unknown>;
  target_population?: string;
  contraindications?: string;
  candidateId?: string;
}

export interface GenerationRecord {
  generation: number;
  best_fitness: number;
  avg_fitness: number;
  min_fitness: number;
  diversity: number;
}

/**
 * 遗传算法候选方案（前端统一使用归一化后的字段）。
 * 后端 genetic.py 实际返回 candidates[].herb_combination[{name,dosage_mg}] +
 * fitness/efficacy/safety/taste/cost，由 api/ai.ts 归一化为 ingredients/
 * efficacy_score/.../overall_score/confidence/explanation；原始字段保留便于调试/导出。
 */
export interface GeneticCandidate {
  ingredients: Array<{ id: string; name_cn: string; dosage: number }>;
  efficacy_score: number;
  safety_score: number;
  taste_score: number;
  cost_score: number;
  overall_score: number;
  confidence: number;
  explanation: string | null;
  milp_result?: MILPResult;
  nutrition_score?: number;
  nutrition_matrix?: Record<string, number>;
  // ── 后端原始字段（兼容实际响应，归一化时保留）──
  rank?: number;
  herb_combination?: Array<{
    name?: string;
    /** 后端 genetic 系列字段改名后的中文名 */
    name_cn?: string;
    id?: string;
    dosage_mg?: number;
    dosage?: string | number;
    dosage_g?: number;
    role?: string;
  }>;
  fitness?: number;
  efficacy?: number;
  safety?: number;
  taste?: number;
  cost?: number;
  /**
   * 后端 L4 机理阐释（`/ai/generate` 每候选招带，阶段2续接入）。
   * 含 explanation（方解与机理主文本）、mechanisms（逐药材成分→靶点网络药理）、
   * synergy（配伍协同）等；degraded=true 表示机理生成降级。
   * 由 normalizeGeneticCandidate 保留，供方解面板优先消费（无则回退 interpretFormula）。
   */
  mechanism?: {
    explanation?: string;
    constitution?: string;
    mechanisms?: Array<{
      herb?: string;
      effects?: string;
      compounds?: string[];
      targets?: string[];
      diseases?: string[];
      note?: string;
    }>;
    synergy?: string;
    safety?: Record<string, unknown>;
    usage?: Record<string, unknown>;
    monitoring?: Array<Record<string, unknown>>;
    disclaimer?: string;
    degraded?: boolean;
  };
}

export interface GeneticGenerateResponse {
  candidates: GeneticCandidate[];
  history: GenerationRecord[];
  algorithm: string;
  total_generations: number;
  total_evaluations: number;
  best_score: number;
  execution_time_ms?: number;
  convergence_generation?: number;
  hybrid_mode?: boolean;
  // ── 后端原始顶层字段 ──
  run_id?: string;
  total_candidates?: number;
  stop_reason?: string;
}

// ===== 多目标优化 =====

export interface MOObjective {
  name: string;
  key: string;
  direction: 'maximize' | 'minimize';
  weight: number;
  description?: string;
}

export interface MOParetoPoint {
  objective_values: Record<string, number>;
  rank: number;
  crowding_distance: number;
}

export interface MOCandidate {
  ingredients: Array<{ id: string; name_cn: string; dosage: number }>;
  objective_scores: Record<string, number>;
  overall_fitness: number;
  pareto_rank: number;
  crowding_distance: number;
  explanation: string | null;
  // ── 后端原始字段（兼容实际响应，归一化时保留）──
  rank?: number;
  herb_combination?: Array<{
    name?: string;
    /** 后端 genetic 系列字段改名后的中文名 */
    name_cn?: string;
    id?: string;
    dosage_mg?: number;
    dosage?: string | number;
    dosage_g?: number;
    role?: string;
  }>;
  scores?: Record<string, number>;
  fitness?: number;
  is_pareto_optimal?: boolean;
}

export interface MOBestByObjective {
  objective_key: string;
  objective_name: string;
  score: number;
  ingredients: Array<{ id: string; name_cn: string; dosage: number }>;
  explanation: string;
}

export interface MultiObjectiveResponse {
  candidates: Array<MOCandidate & {
    nutrition_score?: number;
    nutrition_matrix?: Record<string, number>;
    compliance_status?: 'compliant' | 'warning' | 'violation';
  }>;
  pareto_front?: MOParetoPoint[];
  best_by_objective?: MOBestByObjective[];
  history?: GenerationRecord[];
  algorithm?: string;
  mode?: string;
  objectives_config?: Array<{ name: string; key: string; direction: string; weight: number }>;
  nutrition_objectives?: NutritionObjectiveConfig[];
  total_generations: number;
  total_evaluations?: number;
  execution_time_ms?: number;
  convergence_generation?: number;
  stop_reason?: string;
  // ── 后端原始顶层字段 ──
  run_id?: string;
  total_candidates?: number;
  best_score?: number;
}

export interface MOPresetInfo {
  name: string;
  objectives: MOObjective[];
  mode: string;
  default_params: {
    population_size: number;
    generations: number;
    mutation_rate: number;
    crossover_rate: number;
  };
}

// ===== 安全检查 =====

export interface SafetyCheckResult {
  safe?: boolean;
  passed?: boolean;
  riskLevel?: 'safe' | 'caution' | 'danger' | 'contraindicated' | 'low' | 'medium' | 'high' | 'critical';
  checkedAt?: string;
  checkedBy?: string;
  summary?: string;
  errors?: string[];
  checks?: Record<string, { passed?: boolean }>;
  /**
   * R6 新增（只增不改）：安全判定的数据来源。
   * 用于区分「数据库真实档案支撑的结论」与「仅硬编码红线兜底」，
   * 以及列出数据库里查不到、未能判定的成分。
   */
  data_sources?: {
    db_safety_profiles_loaded?: boolean;
    db_profile_names?: string[];
    not_evaluated?: string[];
    /** R7：药食同源目录来自哪张表 / 哪份内置清单 */
    food_homology_catalog_source?: string | null;
    /** R7：反畏是否取到了数据库结构化证据 */
    antagonism_from_db?: boolean;
    /** R7：缺剂量上限、剂量维度未校验的药材 */
    dosage_unavailable?: string[];
    /** R7：每味药材的剂量取自哪个源 */
    dosage_sources?: Record<string, string>;
    /**
     * R8 新增：配伍禁忌证据覆盖的完整口径。
     * 用来区分「查过且没有禁忌」与「证据面本来只有 8 对」。
     */
    antagonism_counts?: {
      structured_pairs?: number;
      structured_herbs?: number;
      text_pairs?: number;
      text_pairing?: number;
      text_dietary?: number;
      text_new_pairs?: number;
      text_new_pairing?: number;
      text_new_dietary?: number;
      merged_pairs?: number;
      merged_pairing?: number;
      merged_dietary?: number;
      duplicates_structured_and_text?: number;
      excluded_category_objects?: number;
      hardcoded_red_line_pairs?: number;
      /** R9：药典 28 对红线里数据能佐证多少对 / 只剩硬编码兜底多少对 */
      hardcoded_red_line_corroborated?: number;
      hardcoded_red_line_only?: number;
      /** R9：非药对型提示条数（类别型对象 / 古语 / 服药期间忌食） */
      advisories?: number;
      advisories_total?: number;
      rows_scanned?: number | null;
    };
    /**
     * R9 新增：非药对型提示（**不阻断**，但必须展示）。
     * 类别型对象（橘皮忌与耗气药同用）、古语（榧子皮反绿豆）、
     * 服药期间忌食（服地黄、首乌者不可食）。
     */
    antagonism_advisories?: Array<{
      herb?: string;
      kind?: string;
      partner?: string;
      subject_surface?: string | null;
      related_objects?: string[];
      evidence?: string | null;
      blocking?: boolean;
      note?: string | null;
      source?: string | null;
    }>;
    /** R9 新增：药典 28 对红线里数据无法佐证的对（只能靠硬编码兜底） */
    antagonism_redline_only_pairs?: string[];
    /** R9 新增：第八轮 §9 五条「待确认」的最终定性（处置 + 依据） */
    antagonism_review_decisions?: Array<{
      item?: string;
      surface?: string;
      decision?: string;
      rationale?: string;
      blocking?: boolean;
    }>;
    /** R9 新增：TPSA / alogP / 剂量 / severe 四项「确实缺失」的显式披露 */
    data_completeness?: {
      items?: {
        tpsa?: { total_rows?: number; available_count?: number; missing?: number; reason?: string };
        alogp?: {
          total_rows?: number;
          available_count?: number;
          missing?: number;
          missing_breakdown?: { in_rmchm_herbs?: number; not_in_rmchm_herbs?: number };
          reason?: string;
        };
        dosage?: {
          total_rows?: number;
          available_count?: number;
          missing?: number;
          filler_default_rows?: number;
          real_dosage_rows?: number;
          filler_caveat?: string;
        };
        severe?: { available?: boolean; level_available?: boolean; curated_severe_total?: number };
      };
      note?: string;
    };
    /** R9 新增：哪些药材的 extra_knowledge 含填充默认值字段（不可用于判定） */
    filler_fields_by_herb?: Record<string, string[]>;
    filler_field_summary?: {
      rows?: number;
      annotated_rows?: number;
      unusable_fields?: Record<string, string>;
    };
    antagonism_structured_pairs?: number;
    antagonism_text_new_pairs?: number;
    antagonism_merged_pairs?: number;
    antagonism_merged_pairing?: number;
    antagonism_merged_dietary?: number;
    antagonism_excluded_category_objects?: number;
    antagonism_hardcoded_red_line_pairs?: number;
    /** R8：食物相忌（非阻断提示） */
    dietary_antagonism?: Array<{
      herb?: string;
      partner?: string;
      evidence_text?: string;
      source_table?: string;
    }>;
    /**
     * R8 新增：数据库毒性标注质量（``safety_data_quality.db_label_error_stats()``）。
     * 数据库把 8 味剧毒药材标成「无毒」，纠正依赖 JSON 毒性文件 —— 这条依赖必须可见。
     */
    toxicity_label_errors?: {
      curated_severe_total?: number;
      curated_severe_in_catalog?: number;
      db_label_errors?: number;
      db_label_errors_by_kind?: Record<string, number>;
      json_toxicity_entries?: number;
      severe_corrected_by_json?: number;
      severe_corrected_herbs?: string[];
      severe_unresolved?: number;
      severe_unresolved_herbs?: string[];
      policy?: string;
    };
  };
  warnings: Array<{
    ingredient?: string;
    level?: 'info' | 'warning' | 'danger';
    code?: string;
    message: string;
    severity?: string;
    category?: string;
  }>;
  details?: Record<string, unknown>;
}

// ===== 口感预测 =====

export interface TastePredictionResponse {
  sweetness: number;
  bitterness: number;
  astringency: number;
  pungency?: number;
  saltiness?: number;
  /** 后端 5 味均返回 0-1 归一强度（含 sourness）；旧类型漏录 sourness。 */
  sourness?: number;
  overall_score: number;
  flavor_notes: string[];
}

// ===== 稳定性预测 =====

/**
 * 稳定性风险因子 —— 对齐后端 stability_model.py 的 `risk_factors`。
 * severity 是 0-1 数值（如 0.3 / 0.2 / 0.15），不是字符串。
 */
export interface StabilityRiskFactor {
  type: string;
  severity: number;
  description?: string;
}

/** 月度降解曲线点 —— 后端字段是 `remaining_pct`（0-1），不是 `stability`。 */
export interface StabilityMonthlyPoint {
  month: number;
  remaining_pct: number;
}

export interface StabilityShelfLifeDetails {
  months_to_90: number | null;
  months_to_80: number | null;
  predicted_months: number | null;
  confidence: number;
}

/**
 * 参数来源（第六轮新增）：
 * - curated      药典精选 INGREDIENT_STABILITY 命中
 * - db-derived   stability_data 真实回填参数（alogP 推导 / 类目先验）
 * - unknown      未收录，使用保守兜底参数
 * - unsupported  确认非中药材（tcm_herbs 未收录），不静默当 unknown
 * - catalog_only RMCHM 药材目录（765 味）收录但本系统无 Arrhenius 参数，
 *                仍用保守默认参数计算，不是「非药材」
 */
export type StabilityParamsSource =
  | 'curated'
  | 'db-derived'
  | 'unknown'
  | 'unsupported'
  | 'catalog_only';

export interface StabilityIngredientContribution {
  name: string;
  resolved_name?: string;
  k_25_per_month?: number;
  effective_k_per_month?: number;
  weight?: number;
  contribution_pct?: number;
  known?: boolean;
  risk_type?: string;
  params_source?: StabilityParamsSource;
  /** 参数置信度 0-1（curated 0.75；alogP 推导 0.35-0.70；类目先验 0.20-0.30） */
  confidence?: number;
  derived_from?: string;
  unsupported_reason?: string | null;
  light_sensitivity?: 'low' | 'medium' | 'high' | null;
  oxidation_sensitivity?: 'low' | 'medium' | 'high' | null;
  sensitivity_derived_from?: string;
}

export interface StabilityCoverage {
  requested: number;
  curated: number;
  db_derived: number;
  unknown: number;
  unsupported?: number;
  /** RMCHM 药材目录收录但本系统无 Arrhenius 参数的成分数（第九轮 WP5） */
  catalog_only?: number;
}

export interface StabilityPredictionResponse {
  /** 综合稳定性评分 [0, 1] */
  stability_score: number;
  estimated_shelf_life_months: number;
  risk_factors: StabilityRiskFactor[];
  monthly_curve: StabilityMonthlyPoint[];
  /** 后端返回 string[]，不是单个 string */
  storage_advice: string[];
  shelf_life_details?: StabilityShelfLifeDetails | null;
  /** 每成分参数来源 / 置信度 / 推导依据（第六轮新增，只增不改） */
  ingredient_contribution?: StabilityIngredientContribution[];
  /** 参数覆盖统计（第六轮新增） */
  coverage?: StabilityCoverage;
}

/**
 * 稳定性引擎参数快照 —— 对齐后端 `GET /api/v1/stability/params`
 * （backend/app/api/v1/stability_router.py → stability_model.get_parameter_snapshot）。
 *
 * 单一参数源：前端本地计算（services/stabilityPredictor.ts）直接使用本结构，
 * 不再维护第二套 Arrhenius 参数，从而与 AI 分析（POST /stability/predict）
 * 在相同储存条件下给出一致评分。
 */
export interface StabilityIngredientParams {
  /** 25°C 下月度降解速率（%/月） */
  k_25: number;
  /** 活化能 J/mol */
  Ea: number;
  /** 光照降解加速系数（1.0 = 无影响） */
  light_factor: number;
  /** 参考货架期（月） */
  base_shelf_life: number;
  /** 最佳 pH 窗口 [min, max] */
  ph_window: [number, number];
}

/**
 * 数据库真实药材参数（第七轮新增，来自 `stability_data` 表，612 味）。
 *
 * 与 `StabilityIngredientParams` 的区别只有两点，都是**诚实性**要求：
 * 1. `ea_source` 标明 `Ea` 的来源。`stability_data` 没有逐味 Ea，
 *    下发的是「精选表 Ea 的中位数」这一模型常数，必须如实标注，
 *    不能让它看起来像实测值。
 * 2. `source` / `confidence` / `derived_from` 让界面能显示这味药材的参数
 *    到底是人工精选、数据库推导还是同类药材中位数推断。
 */
export interface StabilityDbIngredientParams extends StabilityIngredientParams {
  /** `Ea` 的来源标注。目前只有模型常数一种取值。 */
  ea_source?: string;
  /** 参数来源：`curated` | `rmchm_merged_herbs_v324` | `class-prior` 等 */
  source?: string;
  /** 置信度 0~1（`class-prior` 最低，约 0.2~0.3） */
  confidence?: number;
  /** 推导依据原文，可审计 */
  derived_from?: string;
}

export interface StabilityInteractionPair {
  names: string[];
  accel: number;
}

/**
 * 名称归一化规则（后端 `name_normalization`，第五轮新增）。
 *
 * 前端本地计算器必须按同一套规则解析成分名，否则「枸杞 子」「龍眼肉」
 * 「三七粉」这类写法会在本地命中失败、在 AI 侧命中成功，两边结果再次分叉
 * （第三轮刚统一过参数源，第四轮后端新增归一化后又产生了新的分叉风险）。
 *
 * 规则自描述：后端改字符集/后缀表时前端自动跟随，无需发版。
 */
export interface StabilityNameNormalization {
  /** 规则版本（1 = 仅后缀+繁体；2 = 增加 separators 与 max_suffix_strips；
   *  3 = 增加 strip_prefixes 与 canonical_herb_names） */
  version: number;
  /** 可剥离的形态/炮制后缀（长后缀优先） */
  strip_suffixes: string[];
  /** 可剥离的炮制/加工前缀（version >= 3，长前缀优先） */
  strip_prefixes?: string[];
  /** 繁体 → 简体 逐字映射 */
  traditional_to_simplified: Record<string, string>;
  /**
   * 权威药材正名（version >= 3，`tcm_herbs.name`，612 条）。
   * ★核心不变量★：命中该集合的名称一律终止解析，不被别名/剥离改写。
   */
  canonical_herb_names?: string[];
  /** 归一化时剔除的字符集（version >= 2） */
  separators?: {
    chars: string[];
    /** true = 额外剔除所有空白（含 \u3000 之外的 \t\n 等） */
    collapse_whitespace: boolean;
  };
  /** 最多剥离几层后缀/前缀（version >= 2） */
  max_suffix_strips?: number;
}

export interface StabilityParamsSnapshot {
  /** 成分名 → Arrhenius 参数（与后端 INGREDIENT_STABILITY 同一张表） */
  params: Record<string, StabilityIngredientParams>;
  /**
   * 数据库真实药材参数层（第七轮新增，612 味，来自 `stability_data` 表）。
   *
   * ★为什么单独一层而不是并进 `params`★
   * `params` 里每一条的 `Ea` 都是**人工精选的逐味真实值**；而 `stability_data`
   * 只有 `degradation_rate` / `shelf_life_months` 是真实的，**没有逐味 Ea**。
   * 若把两者并进同一张表，前端就无法区分「这个 Ea 是真的」还是「这个 Ea 是模型常数」，
   * 等于把模型常数伪装成实测数据。分成两层后，`ea_source` 字段可以如实标注。
   *
   * 查找顺序：`params`（精选，含真实 Ea）→ `db_params`（数据库，Ea 为标注常数）
   * → `unknown_default`（保守兜底）。
   */
  db_params?: Record<string, StabilityDbIngredientParams>;
  /**
   * `stability_data.tpsa_avg` 为何全为空（快照级说明，不在每条里重复）。
   * 界面据此显示「TPSA 无数据」，而不是显示成 `TPSA = 0` 这种假数据。
   */
  tpsa_unavailable_reason?: string;
  /** 成分别名表（前端必须用与后端相同的解析规则） */
  aliases: Record<string, string>;
  /** 名称归一化规则（快照缺失时前端回退到内置同值兜底） */
  name_normalization?: StabilityNameNormalization;
  /** 覆盖度计数（已收录成分数 / 别名数 / 权威正名数等） */
  counts?: {
    ingredients: number;
    aliases: number;
    canonical_herbs?: number;
    /** 数据库参数层条数（第七轮新增，正常为 612） */
    db_params?: number;
    /** 数据库参数层是否成功构造（false 时 `db_params_error` 有原因） */
    db_params_available?: boolean;
    /** 构造失败原因（仅在失败时出现） */
    db_params_error?: string;
    strip_suffixes?: number;
    strip_prefixes?: number;
    traditional_to_simplified?: number;
  };
  /** 参考温度 °C（25） */
  ref_temp_c: number;
  /** 评分分母（score = 预测月数 / 该值，封顶 1.0） */
  score_denominator_months: number;
  /** 货架期上限系数（参考货架期 × 该值） */
  shelf_life_base_ratio: number;
  threshold_90: number;
  threshold_80: number;
  /** 后端货架期积分窗口默认值（月）——本地计算必须同窗口 */
  months_to_predict_default: number;
  /** 后端货架期积分窗口上限（月） */
  months_to_predict_max: number;
  /** 未知成分兜底参数（无 light_factor，未知成分不乘光照/包装因子） */
  unknown_default: {
    k_25: number;
    Ea: number;
    base_shelf_life: number;
  };
  /** 光照档位因子：dark/normal/ambient/bright */
  light_factors: Record<string, number>;
  /** 包装档位因子：standard/amber_bottle/vacuum/nitrogen_flushed/sealed/semi-permeable/open */
  packaging_factors: Record<string, number>;
  /** 湿度 > 该阈值时开始加速 */
  humidity_accel_threshold: number;
  /** 湿度每超出 1 个百分点的加速比例 */
  humidity_accel_per_pct: number;
  /** 成分相互作用表 */
  interaction_pairs: StabilityInteractionPair[];
}

// ===== 肽序列分析 =====

export interface PeptideResult {
  sequence: string;
  molecular_weight: number;
  logp: number;
  tpsa: number;
  activity_scores: Record<string, number>;
  composite_score: number;
  smiles?: string;
  amino_acid_count: number;
  properties?: Record<string, unknown>;
}

export interface PeptideGenerateResponse {
  success: boolean;
  data: {
    peptides: PeptideResult[];
    total: number;
    generation_method: string;
    target_effects: string[];
    diversity_metrics: {
      diversity_score: number;
      unique_count: number;
      average_similarity: number;
    };
    generated_at: string;
    processing_time_ms: number;
  };
}

export interface OptimizedPeptide {
  sequence: string;
  scores: Record<string, number>;
  weighted_score: number;
  iteration_improved: number;
  improvement_over_seed: number;
  properties?: Record<string, unknown>;
  seed_sequence?: string;
}

export interface PeptideOptimizeResponse {
  success: boolean;
  data: {
    optimized_peptides: OptimizedPeptide[];
    total: number;
    optimization_goals: Record<string, number>;
    seed_count: number;
    iterations_performed: number;
    generated_at: string;
    processing_time_ms: number;
  };
}

export interface SampleResponse {
  success: boolean;
  data: {
    peptides: Array<{
      sequence: string;
      log_probability: number;
      smiles?: string;
      properties?: Record<string, unknown>;
      molecular_weight: number;
      amino_acid_count: number;
    }>;
    total: number;
    diversity_metrics: {
      diversity_score: number;
      unique_count: number;
      average_similarity: number;
      similarity_matrix: number[][];
    };
    sampling_parameters: {
      requested_size: number;
      actual_size: number;
      temperature: number | null;
      top_k: number | null;
      metric: string;
    };
    generated_at: string;
    processing_time_ms: number;
  };
}

export interface PepinventStatusResponse {
  service_name: string;
  version: string;
  available: boolean;
  initialized: boolean;
  simulation_mode: boolean;
  device: string;
  dependencies: {
    available: boolean;
    missing: string[];
    version_info: Record<string, string | null>;
  };
  config: Record<string, unknown>;
  cache_stats: {
    cache_size: number;
    cache_enabled: boolean;
  };
}

// ===== GA 历史 =====

export interface GAHistoryRecord {
  run_id: string;
  algorithm_type: string;
  mode: string;
  preset_name: string | null;
  target_effects: string[];
  best_fitness: number;
  candidate_count: number;
  total_generations: number;
  execution_time_ms: number;
  stop_reason: string;
  final_diversity: number;
  created_at: string;
}

export interface GADetailResponse {
  run: GAHistoryRecord & {
    algorithm_params: Record<string, unknown>;
    objectives_config: Array<{ name: string; key: string; direction: string; weight: number }>;
    constraints: Record<string, unknown> | null;
    history: GenerationRecord[];
    pareto_front: MOParetoPoint[];
    best_by_objective: MOBestByObjective[];
  };
  candidates: Array<{
    rank: number;
    pareto_rank: number;
    crowding_distance: number;
    ingredients: Array<{ id: string; name_cn: string; dosage: number }>;
    ingredient_count: number;
    total_dosage: number;
    efficacy_score: number;
    safety_score: number;
    taste_score: number;
    cost_score: number;
    synergy_score: number;
    stability_score: number;
    admet_score: number;
    overall_fitness: number;
    objective_scores: Record<string, number>;
    explanation: string | null;
  }>;
}

// ===== 肽数据库 =====

export interface PeptideAnalysisData {
  id: number;
  sequence: string;
  user_id: number;
  analysis_mode: 'quick' | 'deep' | 'custom';
  tags: string[];
  notes: string | null;
  peptide_id: number | null;
  created_at: string;
  updated_at: string;
  details: Array<{
    id: number;
    dimension_type: 'basic' | 'structure' | 'physicochemical' | 'bioactivity' | 'safety' | 'overall';
    data: Record<string, unknown>;
    created_at: string;
  }>;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface BatchResult {
  success_count: number;
  failed_items: Array<{ index: number; error: string; sequence?: string }>;
}

// ===== 肽设计 =====

export interface PeptideDesignData {
  id: number;
  project_name: string;
  user_id: number;
  target_effects: string[];
  objective_weights: Record<string, number>;
  constraints: Record<string, unknown> | null;
  seed_sequence: string | null;
  status: 'draft' | 'in_progress' | 'completed' | 'archived';
  version: number;
  parent_version_id: number | null;
  total_candidates: number;
  pareto_size: number;
  candidates: Array<{
    id: number;
    design_id: number;
    sequence: string;
    objectives_scores: Record<string, number>;
    rank: number;
    is_pareto_frontier: boolean;
    dominated_by_count: number;
    created_at: string;
  }>;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface VersionInfo {
  version: number;
  status: string;
  config_snapshot: Record<string, unknown>;
  candidate_count: number;
  created_at: string;
  change_summary: string | null;
}

export interface ComparisonResult {
  v1_version: number;
  v2_version: number;
  config_changes: Record<string, unknown>;
  candidate_changes: Record<string, unknown>;
  summary: string;
}

// ===== 配置管理 =====

export interface ModelHealth {
  model: string;
  latency_ms: number;
  success_rate: number;
  error_count: number;
  uptime_percentage: number;
}

export interface RateLimitInfo {
  requests_per_minute: number;
  requests_used: number;
  requests_remaining: number;
  reset_at: string;
}

// ===== 统计卡片 =====

export interface AISummaryStats {
  chatCount: number;
  generateCount: number;
  safetyChecks: number;
  synergyCount: number;
  tasteCount: number;
  stabilityCount: number;
  peptideAnalyzeCount: number;
  peptideDesignCount: number;
  knowledgeDocCount: number;
  modelStatus: { llm: string; status: 'active' | 'inactive' };
}

// ===== 知识库 =====

export interface KnowledgeDoc {
  id: string;
  title: string;
  type: 'pdf' | 'txt' | 'md' | 'url';
  chunks_count: number;
  uploaded_at: string;
  last_indexed_at: string;
}

export interface KnowledgeChunk {
  id: string;
  doc_id: string;
  content: string;
  embedding_dimension: number;
  metadata: Record<string, unknown>;
}

// ===== 搜索 =====

export interface SearchResult {
  id: string;
  type: 'formula' | 'ingredient' | 'analysis' | 'experiment';
  title: string;
  snippet: string;
  score: number;
}

// ═══════════════════════════════════════════════
// MILP / Nutrition types (GA-LP Hybrid)
// ═══════════════════════════════════════════════

/** 营养约束 */
export interface NutritionConstraint {
  nutrient: string;        // "protein", "fat", "carbohydrate", "sodium", etc.
  min_value: number | null; // per 100g
  max_value: number | null;
  target_value?: number | null;
}

/** MILP求解结果 */
export interface MILPResult {
  feasible: boolean;
  ratios: Record<string, number>;    // {herb_id: dosage_g}
  min_cost: number;
  nutrition_matrix: Record<string, number>;  // {nutrient: value_per_100g}
  violation: Record<string, number>;  // {constraint_key: violation_amount}
  solve_time_ms: number;
  warm_start_used: boolean;
}

/** 营养偏差目标 */
export interface NutritionDeviationObjective {
  nutrient: string;
  target: number;       // 目标值 per 100g
  tolerance: number;    // 容忍度
  direction: 'maximize' | 'minimize' | 'target';
  weight: number;       // 权重
}

/** 扩展的遗传算法请求（支持MILP混合模式） */
export interface GeneticHybridRequest {
  target_effects: string[];
  population_size?: number;
  generations?: number;
  mutation_rate?: number;
  crossover_rate?: number;
  elite_ratio?: number;
  tournament_size?: number;
  count?: number;
  constraints?: Record<string, unknown>;
  // 新增：混合模式参数
  hybrid_mode?: boolean;           // 是否启用 BinaryGA+MILP 混合
  nutrition_constraints?: NutritionConstraint[];
  total_dosage?: number;           // 总剂量(g)
  warm_start_enabled?: boolean;    // 是否启用warm start
  max_ingredients?: number;        // 最大药材数
  min_ingredients?: number;        // 最小药材数
}

/**
 * 扩展的遗传算法响应（包含MILP结果）
 *
 * 后端 hybrid 实际返回 ga_candidates / mo_candidates / combined_results 汇总结构，
 * 前端由 api/ai.ts 归一化填充 candidates；原 MILP 字段（dosage_lp/milp_result/
 * nutrition_*）后端暂未返回，全部改为可选。
 */
export interface GeneticHybridResponse {
  candidates: Array<GeneticCandidate & {
    dosage_lp?: number;       // MILP精确配比（后端暂未返回）
    dosage_raw?: number;      // GA原始剂量
    difference?: number;      // 差异量
  }>;
  history?: Array<{
    generation: number;
    best_fitness: number;
    avg_fitness: number;
    min_fitness: number;
    diversity: number;
    constraint_satisfaction_rate?: number;  // 约束满足率
    milp_solve_time_ms?: number;
  }>;
  total_generations: number;
  total_evaluations?: number;
  best_score: number;
  execution_time_ms?: number;
  convergence_generation?: number;
  algorithm: string;
  hybrid_mode?: boolean;
  nutrition_constraints_met?: boolean;
  constraint_violations?: Record<string, number>;
  // ── 后端 hybrid 实际响应字段 ──
  ga_candidates?: number;
  ga_history_length?: number;
  mo_candidates?: number;
  mo_history_length?: number;
  combined_results?: Array<{
    type?: string;
    rank?: number;
    fitness?: number;
    herbs?: string[];
    scores?: Record<string, number>;
    herb_combination?: Array<{
      name?: string;
      /** 后端 genetic 系列字段改名后的中文名 */
      name_cn?: string;
      id?: string;
      dosage_mg?: number;
      dosage?: string | number;
      dosage_g?: number;
      role?: string;
    }>;
  }>;
}

/** 营养偏差目标配置（用于多目标优化） */
export interface NutritionObjectiveConfig {
  key: 'nutrition_balance' | 'nutrition_protein' | 'nutrition_fat' |
       'nutrition_carb' | 'nutrition_sodium' | 'nutrition_calcium' |
       'nutrition_iron' | 'nutrition_energy';
  name: string;
  direction: 'maximize' | 'minimize';
  weight: number;
  target_range?: [number, number];  // [min, max] per 100g
  description: string;
}

/** 扩展的多目标响应（包含营养维度） */
export interface MultiObjectiveEnhancedResponse extends MultiObjectiveResponse {
  nutrition_objectives?: NutritionObjectiveConfig[];
  candidates: Array<MultiObjectiveResponse['candidates'][0] & {
    nutrition_score?: number;
    nutrition_matrix?: Record<string, number>;
    compliance_status?: 'compliant' | 'warning' | 'violation';
    compliance_details?: Array<{
      standard: string;
      nutrient: string;
      value: number;
      limit: number;
      status: 'pass' | 'fail' | 'warn';
    }>;
  }>;
}
