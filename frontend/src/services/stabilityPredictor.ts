/**
 * StabilityPredictor - 稳定性预测算法
 *
 * 基于 Arrhenius 方程的货架寿命预测引擎，**与后端同一参数源**：
 *
 * - 后端 `POST /api/v1/stability/predict`（stability_model.py 的
 *   `ArrheniusStabilityEngine.predict`）是 AI 分析口径；
 * - 后端 `GET /api/v1/stability/params` 把该引擎实际使用的成分参数表、
 *   别名表、光照/包装/湿度/相互作用因子原样返回；
 * - 本文件通过 `loadRemoteParams()` 取该快照，按**同一公式**逐成分计算
 *   `k_eff`，因此「本地计算」与「AI 分析」在同条件下给出一致结果。
 *
 * 历史问题（已修复）：本文件曾用单一套通用参数（baseRate 0.001 + Q10=2）
 * 完全忽略成分差异，导致同条件本地 99 分/5.0 年 vs AI 27 分/9.6 个月的 3.7 倍偏差。
 *
 * 远程参数不可用时：`predict()` 自动回退到简化模型，并通过
 * `getParamsStatus() === 'fallback'` / `lastUsedRemoteParams === false`
 * 让 UI 明确标注「本地估算（简化参数，仅供参考）」，不冒充精确值。
 */

import { aiApi } from '@/api/ai'
import type {
  StabilityDataPoint,
  StabilityAssessment,
  StorageCondition,
  FactorContribution,
  ArrheniusParams,
} from '@/types/stability.types'
import type {
  StabilityIngredientParams,
  StabilityParamsSnapshot,
} from '@/types/ai.api'
import {
  buildNameNormalizationRules,
  normalizeIngredientName,
  resolveIngredientNameInTable,
  resolveIngredientParams,
} from '@/services/stabilityIngredientName'
import { logger } from '@/utils/safeLogger'

interface PredictionInput {
  /** 初始有效成分含量 (%) */
  initialPotency: number
  /** 目标最低含量 (通常为 90% 或 80%) */
  targetPotency: number
  /** 储存条件 */
  storageCondition: StorageCondition
  /** 配方成分列表（名称） */
  ingredients?: string[]
  /**
   * 各成分用量（mg），可选。与后端一致：省略时按等权（1/成分数）加权。
   * 传了则必须与 `ingredients` 一一对应，`undefined` 表示该味走等权兜底。
   */
  dosagesMg?: Array<number | undefined>
}

/** 参数来源：remote = 后端同源参数；fallback = 简化模型（仅供参考） */
export type StabilityParamsStatus = 'unknown' | 'remote' | 'fallback'

/** 气体常数 J/(mol·K) —— 与后端 R_GAS 一致 */
const R_GAS = 8.314
/** 参考温度（°C）—— 与后端 T_REF=298.15K 一致；有远程参数时以快照为准 */
const DEFAULT_REF_TEMP_C = 25

/**
 * 简化回退模型的保守默认参数 —— 与后端未知成分兜底参数同值
 * （stability_model.UNKNOWN_INGREDIENT_PARAMS：k_25=0.005, Ea=70000,
 * base_shelf_life=12 月）。回退时宁可保守，也不能给出比 AI 分析更乐观的
 * 数字（旧实现 baseRate=0.001 会算出 99 分/5 年，正是本次要修的偏差来源）。
 */
const FALLBACK_K25 = 0.005
const FALLBACK_EA = 70000
const FALLBACK_BASE_SHELF_MONTHS = 12
const FALLBACK_SHELF_RATIO = 0.8
const FALLBACK_SCORE_DENOMINATOR = 36
/**
 * 回退路径的额外保守折扣：不知道成分构成时按「整方按最不稳定成分」处理，
 * 再乘该系数，确保回退结果不会显得比同条件 AI 结果更乐观（旧实现 99 分/5 年
 * 正是这么来的）。UI 同时会标注「简化参数，仅供参考」。
 */
const FALLBACK_CONSERVATIVE_FACTOR = 1.3

/** 远程参数内存缓存（成功加载后不再重复请求；失败不缓存，下次重试） */
let paramsCache: StabilityParamsSnapshot | null = null
let paramsStatus: StabilityParamsStatus = 'unknown'
let paramsPromise: Promise<StabilityParamsSnapshot | null> | null = null

export class StabilityPredictor {
  /** 兼容旧调用：通用 Arrhenius 参数（仅在 fallback 路径参考，不参与远程同源计算） */
  private arrheniusParams: ArrheniusParams = {
    A: 1e10,
    Ea: 75000,
    R: R_GAS,
  }

  /** 本次 `predict()` 是否使用了后端同源参数（false = 简化回退） */
  private usedRemoteParams = false

  /**
   * 加载后端参数快照（带内存缓存）。
   *
   * - 成功：缓存并返回快照，`getParamsStatus() === 'remote'`
   * - 失败：静默降级（不抛出、不弹错），`getParamsStatus() === 'fallback'`，
   *   `predict()` 自动回退到简化模型并由 UI 标注「仅供参考」。
   *
   * 并发调用共享同一个 in-flight Promise，避免重复请求。
   */
  async loadRemoteParams(): Promise<StabilityParamsSnapshot | null> {
    if (paramsCache) return paramsCache
    if (paramsPromise) return paramsPromise

    paramsPromise = (async () => {
      try {
        const snapshot = await aiApi.stabilityParams()
        if (!snapshot || !snapshot.params || Object.keys(snapshot.params).length === 0) {
          // 结构不符（旧后端未部署该端点时可能返回 404 或空 data）
          logger.warn('[stabilityPredictor] /stability/params 返回空参数，回退简化模型')
          paramsStatus = 'fallback'
          return null
        }
        paramsCache = snapshot
        paramsStatus = 'remote'
        logger.info(
          `[stabilityPredictor] 已加载后端同源参数：${Object.keys(snapshot.params).length} 味成分，` +
            `评分分母 ${snapshot.score_denominator_months} 月`,
        )
        return snapshot
      } catch (err) {
        // 静默回退：稳定性本地计算不应因参数端点不可用而整体失败
        logger.warn('[stabilityPredictor] 加载 /stability/params 失败，本地计算回退简化参数:', err)
        paramsStatus = 'fallback'
        return null
      } finally {
        paramsPromise = null
      }
    })()

    return paramsPromise
  }

  /** 当前参数来源状态（UI 据此标注「仅供参考」） */
  getParamsStatus(): StabilityParamsStatus {
    return paramsStatus
  }

  /** 当前是否已拿到后端同源参数 */
  isRemoteParamsLoaded(): boolean {
    return paramsCache !== null
  }

  /** 上一次 `predict()` 是否使用后端同源参数 */
  getLastUsedRemoteParams(): boolean {
    return this.usedRemoteParams
  }

  predict(input: PredictionInput): StabilityAssessment {
    const params = paramsCache
    this.usedRemoteParams = params !== null

    const condition = input.storageCondition
    const names = (input.ingredients ?? []).map((n) => String(n).trim()).filter(Boolean)
    const targetPotency = input.targetPotency > 0 ? input.targetPotency : 90

    if (params) {
      const remote = this.predictWithSharedParams(input, params, names, targetPotency)
      if (remote) return remote
    }
    // 远程参数缺失 → 简化模型（UI 会标注仅供参考）
    return this.predictSimplified(input, condition, names)
  }

  // ═══════════════════════════════════════════
  // 后端同源计算（公式与 stability_model.py 一致）
  // ═══════════════════════════════════════════

  /**
   * 按后端 `ArrheniusStabilityEngine.predict` 的公式复算：
   *
   *   k_eff(已知) = arrhenius(k_25, Ea, T) × light(档位) × light_factor(成分) × pack(档位) × humidity
   *   k_eff(未知) = arrhenius(0.005, 70000, T)              ← 后端未知分支不乘光照/包装/湿度
   *   k_weighted  = Σ k_eff_i × weight_i（weight = 用量/总用量，缺省等权）
   *   k_weighted *= (1 + max(0, 相互作用加速和))
   *   shelf_90    = 首次跌破 90% 的月数（窗口内未跌破则返回窗口长度，与后端一致）
   *   predicted   = min(shelf_90, min(base_shelf_life) × 0.8)
   *   score       = min(1, predicted / 36)（与后端 0-1 同刻度）
   */
  private predictWithSharedParams(
    input: PredictionInput,
    params: StabilityParamsSnapshot,
    names: string[],
    _targetPotency: number,
  ): StabilityAssessment | null {
    if (names.length === 0) return null

    const condition = input.storageCondition
    const refTempC = Number.isFinite(params.ref_temp_c) ? params.ref_temp_c : DEFAULT_REF_TEMP_C
    const refTempK = refTempC + 273.15

    const lightKey = this.resolveLightKey(condition.lightExposure)
    const packKey = this.resolvePackagingKey(condition.packaging)
    const baseLight = params.light_factors?.[lightKey] ?? 1.0
    const packFactor = params.packaging_factors?.[packKey] ?? 1.0
    // 货架期封顶系数（后端 SHELF_LIFE_BASE_RATIO）。DB 层的反除需要同一个值，
    // 提前取出避免循环内重复读快照。
    const baseRatioForCap = params.shelf_life_base_ratio ?? 0.8
    const humidityAccel =
      condition.humidity > (params.humidity_accel_threshold ?? 65)
        ? 1 + (params.humidity_accel_per_pct ?? 0.02) * (condition.humidity - (params.humidity_accel_threshold ?? 65))
        : 1.0

    const resolved = names.map((name) => this.resolveIngredientName(name, params))
    const dosages = input.dosagesMg ?? []
    const totalDosage = names.reduce((sum, _n, i) => sum + (this.numericDosage(dosages[i]) ?? 1), 0)
    const uniformWeight = 1 / names.length

    const contributions: Array<{
      name: string
      resolved: string
      kEff: number
      weight: number
      known: boolean
    }> = []
    let weightedKSum = 0
    let minBaseShelf = Number.POSITIVE_INFINITY
    const unknownNames: string[] = []

    names.forEach((name, index) => {
      const resolvedName = resolved[index]
      const hit = resolveIngredientParams(resolvedName, params)
      const props: StabilityIngredientParams | undefined = hit?.params
      const dosage = this.numericDosage(dosages[index])
      const weight =
        dosage !== undefined && totalDosage > 0 ? dosage / totalDosage : uniformWeight

      let kEff: number
      let known: boolean

      if (props) {
        kEff =
          this.arrheniusRate(props.k_25, props.Ea, condition.temperature, refTempK) *
          baseLight *
          (props.light_factor ?? 1.0) *
          packFactor *
          humidityAccel
        // ★ 与后端同口径 ★
        // 后端 stability_model.py 对 DB 层做了「反除」：
        //   `stability_data.shelf_life_months` 存的是**最终推荐货架期**，
        //   引擎先 `base_sl = shelf_life_months / SHELF_LIFE_BASE_RATIO`，
        //   封顶时再 `min(shelf_90, base_sl × ratio)` 回落到该值。
        // 精选表的 `base_shelf_life` 是**未打折的原始参考货架期**，封顶直接 ×ratio。
        // 前端若把两层当同一口径，DB 层会得到 `base × 0.8`，比后端短 20%
        // （实测 枸杞子 密封条件：前端 8.4 vs 后端 10.5）。
        const baseShelfForCap =
          hit?.layer === 'db' && baseRatioForCap > 0
            ? props.base_shelf_life / baseRatioForCap
            : props.base_shelf_life
        minBaseShelf = Math.min(minBaseShelf, baseShelfForCap)
        known = true
      } else {
        // 与后端未知分支一致：保守默认 + 不叠加光照/包装/湿度
        const k25 = params.unknown_default?.k_25 ?? 0.005
        const ea = params.unknown_default?.Ea ?? 70000
        kEff = this.arrheniusRate(k25, ea, condition.temperature, refTempK)
        minBaseShelf = Math.min(minBaseShelf, params.unknown_default?.base_shelf_life ?? 12)
        unknownNames.push(name)
        known = false
      }

      weightedKSum += kEff * weight
      contributions.push({ name, resolved: resolvedName, kEff, weight, known })
    })

    // 成分相互作用（与后端 INTERACTION_PAIRS 同表、同 max(0, Σ) 规则）
    const interactionAccel = this.checkInteractions(resolved, params)
    if (interactionAccel > 0) weightedKSum *= 1 + interactionAccel

    // 货架期：后端默认积分窗口 24 个月（窗口内未跌破阈值时后端返回窗口长度）
    const windowMonths = Math.max(
      1,
      Math.round(
        params.months_to_predict_default ??
          Math.min(params.months_to_predict_max ?? 24, 24),
      ),
    )
    const threshold90 = params.threshold_90 ?? 0.9
    const threshold80 = params.threshold_80 ?? 0.8
    const rate = weightedKSum

    // 后端 calculate_shelf_life 返回的是 round(插值, 2) 后的 shelf_90/shelf_80，
    // 再与 min(base_shelf×ratio) 取 min，最后 round(…, 1)。必须同序：
    //   先 round(shelf_90, 2) → 再 min → 再 round(…, 1)，
    // 否则 4.253 这类值会在「先 min 后 round」的路径上得到 4.3（后端为 4.2）。
    const shelf90 = roundTo(this.integratedShelfLifeMonths(rate, threshold90, windowMonths), 2)
    const shelf80 = roundTo(this.integratedShelfLifeMonths(rate, threshold80, windowMonths), 2)
    const baseRatio = params.shelf_life_base_ratio ?? 0.8
    const predictedMonths =
      minBaseShelf !== Number.POSITIVE_INFINITY
        ? Math.min(shelf90, minBaseShelf * baseRatio)
        : shelf90

    // 与后端完全同口径：
    // - predicted_months 先算未舍入值 → 用它算 score → 最后才对预测月数 round(…, 1)；
    //   若先用舍入后的月数算 score，会在 9.5/9.51 这类边界产生 0.0003 分偏差。
    const denominator = params.score_denominator_months || 36
    const score0to1 = roundTo(Math.min(1, Math.max(0, predictedMonths / denominator)), 4)
    const roundedMonths = roundTo(predictedMonths, 1)

    const shelfLifeDays = Math.round(roundedMonths * 30)

    return {
      // 展示层统一 0-100 刻度：score(0-1) × 100，与 AI 路径（后端 ×100）同刻度
      score: clampScore(score0to1 * 100),
      shelfLifeDays,
      degradationPathway: this.identifyDegradationPathways(),
      criticalFactors: this.buildCriticalFactors(condition, unknownNames, contributions, params),
      storageRecommendations: this.generateRecommendations(
        condition,
        shelfLifeDays,
        unknownNames.length > 0,
      ),
      timeSeriesData: this.generateMonthlySeries(
        rate,
        Math.max(windowMonths, Math.ceil(roundedMonths)),
      ),
      factorContributions: this.calculateFactorContributionsFromParams(
        condition,
        params,
        refTempK,
        lightKey,
        packKey,
        humidityAccel,
      ),
      parameterSource: 'remote',
      shelfLifeMonths: roundedMonths,
      shelfLifeDetails: {
        monthsTo90: roundTo(shelf90, 2),
        monthsTo80: roundTo(shelf80, 2),
        predictedMonths: roundedMonths,
        score: score0to1,
        integrationWindowMonths: windowMonths,
      },
      unknownIngredients: unknownNames,
    }
  }

  /** Arrhenius 温度校正：k(T) = k_ref · exp[(Ea/R)(1/T₀ − 1/T)] */
  private arrheniusRate(kRef: number, ea: number, tempCelsius: number, refTempK: number): number {
    const tKelvin = tempCelsius + 273.15
    if (!Number.isFinite(tKelvin) || tKelvin <= 0) return 0
    const exponent = (ea / R_GAS) * (1 / refTempK - 1 / tKelvin)
    return kRef * Math.exp(exponent)
  }

  /**
   * 解析后月数：与后端 `integrate_degradation` + `calculate_shelf_life` 同算法。
   *
   * 后端月度步长 C(m) = exp(−rate·m)（m 从 1 开始，曲线索引 0 对应第 1 个月），
   * 首次跌破阈值的相邻两点之间做线性插值，返回插值得到的**曲线索引**。
   * 因此结果落在 [0, windowMonths−1]，窗口内未跌破时返回 windowMonths。
   */
  private integratedShelfLifeMonths(rate: number, threshold: number, windowMonths: number): number {
    if (!(rate > 0) || !(threshold > 0 && threshold < 1)) return windowMonths
    let previous = Math.exp(-rate * 1) // curve[0]：第 1 个月
    for (let index = 1; index < windowMonths; index += 1) {
      const remaining = Math.exp(-rate * (index + 1))
      if (remaining < threshold && previous >= threshold) {
        const t0 = index - 1
        const t1 = index
        if (Math.abs(remaining - previous) < 1e-12) return t1
        return t0 + ((threshold - previous) / (remaining - previous)) * (t1 - t0)
      }
      previous = remaining
    }
    return windowMonths
  }

  /**
   * 与后端 `resolve_ingredient_name` 逐条对齐的成分名解析（第五轮修复）。
   *
   * 实际算法在 `services/stabilityIngredientName.ts`（可独立测试），这里只做委托：
   * 原样精确 → 原样别名 → 归一化(NFKC/去空白与分隔符/繁体→简体) → 归一化别名
   * → 逐层剥形态后缀 → 仍未命中则返回原名（调用方走保守默认参数）。
   */
  private resolveIngredientName(name: string, params: StabilityParamsSnapshot): string {
    return resolveIngredientNameInTable(name, params)
  }

  /** 相互作用加速（正数为加速，负数为保护；与后端一致只取正向部分） */
  private checkInteractions(resolvedNames: string[], params: StabilityParamsSnapshot): number {
    const pairs = params.interaction_pairs ?? []
    let accel = 0
    for (const pair of pairs) {
      const pairNames = pair.names ?? []
      if (pairNames.every((n) => resolvedNames.includes(n))) accel += pair.accel ?? 0
    }
    return Math.max(0, accel)
  }

  /** 光照档位 → 后端因子键（前端 dark/ambient/bright，后端另接受 normal） */
  private resolveLightKey(light: StorageCondition['lightExposure']): string {
    if (light === 'dark') return 'dark'
    if (light === 'bright') return 'bright'
    return 'ambient'
  }

  /** 包装档位 → 后端因子键（sealed/semi-permeable/open 后端已直接接受） */
  private resolvePackagingKey(packaging: StorageCondition['packaging']): string {
    if (packaging === 'sealed') return 'sealed'
    if (packaging === 'open') return 'open'
    return 'semi-permeable'
  }

  /** 月度降解曲线（timeSeriesData 契约不变，timeUnit='month'） */
  private generateMonthlySeries(rate: number, months: number): StabilityDataPoint[] {
    const data: StabilityDataPoint[] = []
    for (let month = 0; month <= months; month += 1) {
      const potency = 100 * Math.exp(-rate * month)
      data.push({
        time: month,
        timeUnit: 'month',
        potency: Math.max(0, Math.min(100, potency)),
        impurities: Math.max(0, 100 - potency),
        ph: undefined,
        moisture: undefined,
      })
    }
    return data
  }

  private buildCriticalFactors(
    condition: StorageCondition,
    unknownNames: string[],
    contributions: Array<{ name: string; resolved: string; kEff: number; weight: number; known: boolean }>,
    params: StabilityParamsSnapshot,
  ): string[] {
    const factors: string[] = []

    if (condition.temperature > 30) {
      factors.push(`高温环境(${condition.temperature}°C)加速降解`)
    }
    if (condition.humidity > (params.humidity_accel_threshold ?? 65)) {
      factors.push(`高湿度(${condition.humidity}%)促进水解反应`)
    }
    if (condition.lightExposure === 'bright') {
      factors.push('强光照射导致光敏性成分分解')
    }
    if (condition.packaging === 'open') {
      factors.push('开放包装增加氧化和吸湿风险')
    }
    if (unknownNames.length > 0) {
      // ★ R6 修正 ★ 区分「数据库里确实有这味药材」与「真正的未知成分」。
      //
      // 旧实现把所有没命中**本地**参数表的名称一律报成「未知成分」。但本地表
      // 只有 143 条精选参数，数据库 tcm_herbs/stability_data 有 612 味；
      // 像「枸杞子」这种库里明确存在的药材，被报成「未知成分」是不诚实的，
      // 会让用户以为数据不存在。这里用快照下发的 canonical_herb_names 判定：
      //   - 在 612 正名里 → 「数据库中已收录，本地参数表未收录」，并引导用 AI 分析；
      //   - 不在里面      → 才是真正的未知成分。
      const rules = buildNameNormalizationRules(params)
      const canonicalNames = rules.canonicalNames
      // 注意：unknownNames 里是**原始写法**（如「枸杞 子」），而正名集合存的是
      // 规范名（「枸杞子」）。必须先归一化再判定，否则带空格/繁体的真实药材
      // 仍会被误判成「未知成分」——这正是本次要修的偏差。
      const isKnownHerb = (raw: string): boolean => {
        if (canonicalNames.size === 0) return false
        return canonicalNames.has(raw) || canonicalNames.has(normalizeIngredientName(raw, rules))
      }
      const knownHerbs = unknownNames.filter((n) => isKnownHerb(n))
      const trulyUnknown = unknownNames.filter((n) => !isKnownHerb(n))
      if (knownHerbs.length > 0) {
        factors.push(
          `以下药材数据库中已收录、但本地参数表未收录，此处按保守默认参数估算，`
          + `请用「AI 分析」获取真实参数：${knownHerbs.join('、')}`,
        )
      }
      if (trulyUnknown.length > 0) {
        factors.push(`未知成分(${trulyUnknown.join('、')})使用保守默认参数，建议加速试验验证`)
      }
    }

    // 按有效降解贡献降序，标出主导成分（与后端 ingredient_contribution 同口径）
    const sorted = [...contributions].sort(
      (a, b) => b.kEff * b.weight - a.kEff * a.weight,
    )
    const total = sorted.reduce((sum, c) => sum + c.kEff * c.weight, 0)
    if (total > 0 && sorted[0]) {
      const top = sorted[0]
      const pct = ((top.kEff * top.weight) / total) * 100
      factors.push(`主导降解成分：${top.name}（贡献 ${pct.toFixed(0)}%，加速整体降解）`)
    }

    if (!factors.length) {
      factors.push('当前条件下稳定性良好')
    }

    return factors
  }

  private calculateFactorContributionsFromParams(
    condition: StorageCondition,
    params: StabilityParamsSnapshot,
    refTempK: number,
    lightKey: string,
    packKey: string,
    humidityAccel: number,
  ): FactorContribution[] {
    // 温度因子取参考成分（k_25=1 归一化）的 Arrhenius 比值，与后端 Ea 口径一致
    const contributions: FactorContribution[] = []

    const lightFactor = params.light_factors?.[lightKey] ?? 1.0
    const packFactor = params.packaging_factors?.[packKey] ?? 1.0
    const humidityFactor = humidityAccel

    contributions.push({
      factor: '温度',
      impact: Math.exp((75000 / R_GAS) * (1 / refTempK - 1 / (condition.temperature + 273.15))),
      description:
        condition.temperature > 25
          ? `${condition.temperature}°C 高于标准温度，按 Arrhenius 方程加速降解`
          : condition.temperature < 25
            ? `${condition.temperature}°C 低于标准温度，降解速率降低`
            : '温度适宜',
    })

    contributions.push({
      factor: '湿度',
      impact: humidityFactor,
      description:
        condition.humidity > (params.humidity_accel_threshold ?? 65)
          ? `湿度 ${condition.humidity}% 超过 ${params.humidity_accel_threshold}% 阈值，按后端系数加速 ${((humidityFactor - 1) * 100).toFixed(0)}%`
          : '湿度可控',
    })

    contributions.push({
      factor: '光照',
      impact: lightFactor,
      description:
        condition.lightExposure === 'bright'
          ? '强光导致光敏物质分解（档位因子 ' + lightFactor + '）'
          : condition.lightExposure === 'dark'
            ? '避光保存效果良好（档位因子 ' + lightFactor + '）'
            : '正常光照条件（档位因子 ' + lightFactor + '）',
    })

    contributions.push({
      factor: '包装',
      impact: packFactor,
      description:
        condition.packaging === 'sealed'
          ? '密封包装有效阻隔外界影响（档位因子 ' + packFactor + '）'
          : condition.packaging === 'open'
            ? '开放包装风险较高（档位因子 ' + packFactor + '）'
            : '半透膜包装需注意（档位因子 ' + packFactor + '）',
    })

    return contributions
  }

  // ═══════════════════════════════════════════
  // 简化回退模型（远程参数不可用时；UI 必须标注仅供参考）
  // ═══════════════════════════════════════════

  private predictSimplified(
    input: PredictionInput,
    condition: StorageCondition,
    names: string[],
  ): StabilityAssessment {
    const degradationRate = this.calculateDegradationRate(condition)
    const shelfLifeMonths = Math.min(
      this.integratedShelfLifeMonths(degradationRate, 0.9, 24),
      FALLBACK_BASE_SHELF_MONTHS * FALLBACK_SHELF_RATIO,
    ) / FALLBACK_CONSERVATIVE_FACTOR
    const shelfLifeDays = Math.round(roundTo(shelfLifeMonths, 1) * 30)
    const score = clampScore(
      Math.min(1, Math.max(0, shelfLifeMonths / FALLBACK_SCORE_DENOMINATOR)) * 100,
    )

    return {
      score,
      shelfLifeDays,
      degradationPathway: this.identifyDegradationPathways(),
      criticalFactors: this.identifyCriticalFactors(input, names),
      storageRecommendations: this.generateRecommendations(
        condition,
        shelfLifeDays,
        names.length > 0,
      ),
      timeSeriesData: this.generateMonthlySeries(
        degradationRate,
        Math.max(24, Math.ceil(shelfLifeMonths)),
      ),
      factorContributions: this.buildFallbackFactorContributions(condition),
      parameterSource: 'fallback',
      shelfLifeMonths: roundTo(shelfLifeMonths, 1),
      unknownIngredients: names,
    }
  }

  /**
   * 简化回退模型的降解速率：保守默认 Arrhenius 参数 × 光照/包装/湿度档位因子。
   * 与后端未知成分分支同源（不按成分差异区分），因此回退结果只会偏保守。
   */
  private calculateDegradationRate(condition: StorageCondition): number {
    return (
      this.arrheniusRate(
        FALLBACK_K25,
        FALLBACK_EA,
        condition.temperature,
        DEFAULT_REF_TEMP_C + 273.15,
      ) *
      this.calculateLightFactor(condition.lightExposure) *
      this.calculatePackagingFactor(condition.packaging) *
      this.calculateHumidityFactor(condition.humidity)
    )
  }

  private calculateHumidityFactor(humidityPercent: number): number {
    // 与后端一致：> 65% 起 1 + 0.02×(H−65)；阈值以下无加速
    return humidityPercent > 65 ? 1 + 0.02 * (humidityPercent - 65) : 1.0
  }

  private calculateLightFactor(lightExposure: StorageCondition['lightExposure']): number {
    // 与后端 LIGHT_FACTOR_MAP 同值（dark 0.8 / normal·ambient 1.0 / bright 1.5）
    switch (lightExposure) {
      case 'dark':
        return 0.8
      case 'ambient':
        return 1.0
      case 'bright':
        return 1.5
      default:
        return 1.0
    }
  }

  private calculatePackagingFactor(packaging: StorageCondition['packaging']): number {
    // 与后端 PACKAGING_FACTOR_MAP 同值（sealed 0.6 / semi-permeable 1.0 / open 1.5）
    switch (packaging) {
      case 'sealed':
        return 0.6
      case 'semi-permeable':
        return 1.0
      case 'open':
        return 1.5
      default:
        return 1.0
    }
  }

  private identifyCriticalFactors(input: PredictionInput, names: string[]): string[] {
    const factors: string[] = []
    const condition = input.storageCondition

    if (condition.temperature > 30) {
      factors.push(`高温环境(${condition.temperature}°C)加速降解`)
    }
    if (condition.humidity > 70) {
      factors.push(`高湿度(${condition.humidity}%)促进水解反应`)
    }
    if (condition.lightExposure === 'bright') {
      factors.push('强光照射导致光敏性成分分解')
    }
    if (condition.packaging === 'open') {
      factors.push('开放包装增加氧化和吸湿风险')
    }
    if (names.length > 0) {
      factors.push('简化参数未区分成分差异，仅供参考')
    }
    if (!factors.length) {
      factors.push('当前条件下稳定性良好')
    }

    return factors
  }

  private generateRecommendations(
    condition: StorageCondition,
    shelfLifeDays: number,
    hasUnknown: boolean,
  ): string[] {
    const recommendations: string[] = []

    if (condition.temperature > 25) {
      recommendations.push('建议降低储存温度至 25°C 以下，可延长保质期约 50%')
    }
    if (condition.humidity > 60) {
      recommendations.push('建议控制相对湿度在 40-60%，使用干燥剂或密封包装')
    }
    if (condition.lightExposure !== 'dark') {
      recommendations.push('建议避光保存（棕色瓶或不透明容器）')
    }
    if (condition.packaging !== 'sealed') {
      recommendations.push('建议使用密封包装，防止氧气和水分侵入')
    }
    if (hasUnknown) {
      recommendations.push('配方含未知成分，建议做加速稳定性试验（40°C/75%RH）验证')
    }

    if (shelfLifeDays < 90) {
      recommendations.push('保质期较短，建议小批量生产、快速周转')
    } else if (shelfLifeDays > 365) {
      recommendations.push('稳定性良好，可考虑批量生产和长期储备')
    }

    recommendations.push(
      `预计保质期：${Math.round(shelfLifeDays / 30)} 个月`,
    )

    return recommendations.slice(0, 6)
  }

  /**
   * 回退路径的因素贡献（简化模型；因子取值与后端档位表一致：
   * 光照 dark/normal/bright = 0.8/1.0/1.5，包装 sealed/semi-permeable/open = 0.6/1.0/1.5，
   * 湿度 > 65% 起按 1 + 0.02×(H−65) 加速）。
   */
  private buildFallbackFactorContributions(
    condition: StorageCondition,
  ): FactorContribution[] {
    const tempFactor = Math.exp(
      (FALLBACK_EA / R_GAS) * (1 / (DEFAULT_REF_TEMP_C + 273.15) - 1 / (condition.temperature + 273.15)),
    )
    const contributions: FactorContribution[] = []

    contributions.push({
      factor: '温度',
      impact: tempFactor,
      description:
        condition.temperature > 25
          ? `${condition.temperature}°C 高于标准温度，按 Arrhenius 方程加速降解 ${(
              tempFactor - 1
            ).toFixed(2)} 倍`
          : condition.temperature < 25
            ? `${condition.temperature}°C 低于标准温度，降解速率降低`
            : '温度适宜',
    })

    contributions.push({
      factor: '湿度',
      impact: this.calculateHumidityFactor(condition.humidity),
      description:
        condition.humidity > 60
          ? '高湿环境促进水解和微生物生长'
          : '湿度可控',
    })

    contributions.push({
      factor: '光照',
      impact: this.calculateLightFactor(condition.lightExposure),
      description:
        condition.lightExposure === 'bright'
          ? '强光导致光敏物质分解'
          : condition.lightExposure === 'dark'
          ? '避光保存效果良好'
          : '正常光照条件',
    })

    contributions.push({
      factor: '包装',
      impact: this.calculatePackagingFactor(condition.packaging),
      description:
        condition.packaging === 'sealed'
          ? '密封包装有效阻隔外界影响'
          : condition.packaging === 'open'
          ? '开放包装风险较高'
          : '半透膜包装需注意',
    })

    return contributions
  }

  private identifyDegradationPathways(): string[] {
    return [
      '水解反应（水分参与）',
      '氧化反应（氧气参与）',
      '光解反应（紫外线诱导）',
      '热降解（高温加速）',
      '酶促降解（残留酶活性）',
    ]
  }

  setArrheniusParams(params: Partial<ArrheniusParams>): void {
    this.arrheniusParams = { ...this.arrheniusParams, ...params }
  }

  /** 当前简化模型参考参数（仅 fallback 路径使用，远程同源路径忽略） */
  getArrheniusParams(): ArrheniusParams {
    return { ...this.arrheniusParams }
  }

  private numericDosage(value: number | undefined): number | undefined {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined
  }
}

/**
 * 四舍五入，与 Python `round(x, digits)` 一致：在 **缩放后的十进制整数** 上取偶。
 *
 * Python 的 round(4.25, 1) 返回 4.2 而不是 4.3，原因就是它先算 4.25×10=42.5，
 * 再对 42.5 做「.5 取偶」得到 42。JS `Math.round` 是 half-up（42.5→43），
 * 直接用会在边界产生 0.1 月 / 0.0002 分偏差。这里在 scaled 上做 half-even。
 */
function roundTo(value: number, digits: number): number {
  if (!Number.isFinite(value)) return value
  const factor = Math.pow(10, digits)
  const scaled = value * factor
  const floor = Math.floor(scaled)
  const diff = scaled - floor
  // 十进制 .5 边界：IEEE754 下 4.25*10 = 42.49999999999999，diff 会略小于 0.5，
  // 因此用 1e-9 容差识别「恰在 .5 上」，并取偶（与 Python round 一致）。
  if (Math.abs(diff - 0.5) < 1e-9) {
    return (floor % 2 === 0 ? floor : floor + 1) / factor
  }
  return Math.round(scaled) / factor
}

function clampScore(score: number): number {
  if (!Number.isFinite(score)) return 0
  return Math.min(100, Math.max(0, score))
}

export const stabilityPredictor = new StabilityPredictor()
export default StabilityPredictor
