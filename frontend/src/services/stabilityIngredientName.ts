/**
 * 成分名解析（与后端 stability_model.resolve_ingredient_name 逐条对齐）
 *
 * 背景：第四轮后端给稳定性引擎加了名称归一化（NFKC / 去空白与分隔符 /
 * 繁体→简体 / 逐层剥形态后缀，共 143 成分 172 别名），但前端本地计算器仍
 * 只做「精确 → 别名」两步精确匹配。于是 `枸杞 子`（带空格）、`龍眼肉`（繁体）、
 * `当归粉`（带后缀）在本地解析失败 → 走未知成分保守兜底（0.2667 / 9.6 月），
 * 而 AI 侧能解析出真实值（枸杞子 → 0.5333 / 19.2 月）——同一配方两个答案。
 *
 * 修复方式：规则**从快照读取**（后端 `name_normalization` 自描述下发），
 * 前端不再硬编码一份会过期的正则；快照缺失时才用下面的兜底常量
 * （与后端 name_normalization.version=3 同值）。
 *
 * 第六轮（version 3）新增两件事，均为「真名不得被改写」不变量的前端镜像：
 *   1. 权威药材正名集合 `canonical_herb_names`（tcm_herbs 612 条）——
 *      命中即终止解析，避免 `甘草`→`甘草酸`、`枸杞子`→`枸杞` 这类改写；
 *   2. 炮制/加工前缀剥离 `strip_prefixes`（炙/炒/煅/酒/醋/蜜…），
 *      与后缀剥离共用「每层剥完先查正名守卫」的语义。
 *
 * 第八轮（本文件同步）修两个真实缺陷：
 *   1. **单字候选保护**：剥离后只剩 1 个字的候选不得参与匹配。
 *      后端实测 `艾片`→剥「片」→「艾」→别名 `艾→艾叶`，冰片类被当成艾叶；
 *   2. **分支不锁死**：逐层剥离改为 BFS，每层同时走「剥后缀」「剥前缀」
 *      两条分支。旧实现先剥后缀失败才在前缀上继续，`焦栀子` 会被先剥成
 *      `焦栀` 即锁死，永远到不了「栀子」。
 * 前后端必须保持同一套语义，否则「本地计算」与「AI 分析」解析结果分叉。
 *
 * 本模块不依赖任何运行时库（只用 `import type`），因此可被 tsx / vitest 直接
 * 导入做前后端一致性测试。
 */
import type {
  StabilityDbIngredientParams,
  StabilityNameNormalization,
  StabilityParamsSnapshot,
} from '@/types/ai.api'

/** 参数来自哪一层：精选表（真实 Ea）还是数据库层（Ea 为标注常数） */
export type IngredientParamsLayer = 'curated' | 'db'

export interface ResolvedIngredientParams {
  params: StabilityDbIngredientParams
  layer: IngredientParamsLayer
}

/** 兜底：归一化需剔除的字符集（与后端 _NAME_SEPARATOR_CHARS 同值） */
const FALLBACK_NORM_SEPARATOR_CHARS: string[] = [
  '\u3000', '·', '•', '・', '-', '_', '—', '–', '/', '\\',
  ',', '，', '、', ';', '；', ':', '：',
  '(', ')', '（', '）', '[', ']', '【', '】', '{', '}', '《', '》',
]

/** 兜底：可剥离的形态/炮制后缀（与后端 INGREDIENT_SUFFIXES 同值，长后缀优先） */
const FALLBACK_STRIP_SUFFIXES: string[] = [
  '提取物', '颗粒', '饮片', '粉剂', '粉', '片', '干', '子', '仁', '肉',
  // 第八轮增补：荆芥炭→荆芥、大蓟炭→大蓟、龟甲胶→龟甲（药典炮制/加工形态）
  '炭', '胶',
]

/**
 * 兜底：可剥离的炮制/加工前缀（与后端 INGREDIENT_PREFIXES 同值，长前缀优先）。
 * 第六轮新增：炙黄芪→黄芪、蜜炙甘草→甘草、炒白术→白术、煅牡蛎→牡蛎。
 * 第八轮新增：法半夏/清半夏→半夏（药典法定炮制品）；胆南星 另由别名兜底。
 */
const FALLBACK_STRIP_PREFIXES: string[] = [
  '蜜炙', '姜炙', '酒炙', '醋炙', '盐炙', '土炒', '麸炒', '清炒', '砂炒',
  '蜜', '炙', '酒', '醋', '盐', '姜', '炒', '煅', '制', '生', '焦', '燀',
  '法', '清', '胆',
]

/** 兜底：最多剥离几层后缀（与后端 _MAX_SUFFIX_STRIPS 同值） */
const FALLBACK_MAX_SUFFIX_STRIPS = 3

/**
 * 剥离后候选的最小长度（与后端 _MIN_STRIPPED_CANDIDATE_LEN 同值）。
 * 单字候选只可能是剥离过度（艾片→艾→艾叶），一律拒绝匹配。
 */
const MIN_STRIPPED_CANDIDATE_LEN = 2

export interface NameNormalizationRules {
  stripSuffixes: string[]
  stripPrefixes: string[]
  tradToSimp: Record<string, string>
  separatorChars: string[]
  collapseWhitespace: boolean
  maxSuffixStrips: number
  /**
   * 权威药材正名集合（后端 `tcm_herbs.name`，612 条）。
   * ★核心不变量★：命中该集合的输入一律终止解析，绝不进入别名改写或
   * 后缀/前缀剥离 —— 数据库里真实存在的药材名不得被改写成别处。
   */
  canonicalNames: Set<string>
}

/** 规则按快照对象身份缓存（参数快照在内存里是稳定的，不会每次 predict 重建） */
let normRulesCache: { snapshot: StabilityParamsSnapshot; rules: NameNormalizationRules } | null = null

export function buildNameNormalizationRules(params: StabilityParamsSnapshot): NameNormalizationRules {
  if (normRulesCache !== null && normRulesCache.snapshot === params) return normRulesCache.rules

  const raw: StabilityNameNormalization | undefined = params.name_normalization
  const suffixes =
    raw && Array.isArray(raw.strip_suffixes) && raw.strip_suffixes.length > 0
      ? raw.strip_suffixes
      : FALLBACK_STRIP_SUFFIXES
  const prefixes =
    raw && Array.isArray(raw.strip_prefixes) && raw.strip_prefixes.length > 0
      ? raw.strip_prefixes
      : FALLBACK_STRIP_PREFIXES
  const tradToSimp =
    raw && raw.traditional_to_simplified && Object.keys(raw.traditional_to_simplified).length > 0
      ? raw.traditional_to_simplified
      : {}
  const sepChars =
    raw && raw.separators && Array.isArray(raw.separators.chars) && raw.separators.chars.length > 0
      ? raw.separators.chars
      : FALLBACK_NORM_SEPARATOR_CHARS
  const collapseWhitespace = raw && raw.separators ? raw.separators.collapse_whitespace !== false : true
  const maxSuffixStrips =
    raw && typeof raw.max_suffix_strips === 'number' && raw.max_suffix_strips > 0
      ? raw.max_suffix_strips
      : FALLBACK_MAX_SUFFIX_STRIPS
  // 正名集合没有兜底值：快照不带就不启用不变量守卫（旧后端行为），
  // 避免前端凭空捏造一份会过期的 612 条名单。
  const canonicalNames = new Set<string>(
    raw && Array.isArray(raw.canonical_herb_names) ? raw.canonical_herb_names : [],
  )

  const rules: NameNormalizationRules = {
    stripSuffixes: suffixes,
    stripPrefixes: prefixes,
    tradToSimp,
    separatorChars: sepChars,
    collapseWhitespace,
    maxSuffixStrips,
    canonicalNames,
  }
  normRulesCache = { snapshot: params, rules }
  return rules
}

/**
 * 归一化成分名：NFKC → 繁体转简体 → 去空白/分隔符。
 *
 * 与后端 normalize_ingredient_name 同序同义（后端额外做的 `str.strip()`
 * 由本函数的 trim 覆盖）。仅做字形与格式归一，不做语义替换。
 */
export function normalizeIngredientName(name: string, rules: NameNormalizationRules): string {
  const trimmed = String(name ?? '').trim()
  if (!trimmed) return ''
  let text = trimmed
  try {
    text = text.normalize('NFKC')
  } catch {
    // 极老环境无 String.prototype.normalize：保留原文，后续步骤照常执行
  }
  if (Object.keys(rules.tradToSimp).length > 0) {
    let converted = ''
    for (const ch of text) converted += rules.tradToSimp[ch] ?? ch
    text = converted
  }
  if (rules.collapseWhitespace) text = text.replace(/\s/gu, '')
  if (rules.separatorChars.length > 0) {
    const sepSet = new Set(rules.separatorChars)
    let cleaned = ''
    for (const ch of text) if (!sepSet.has(ch)) cleaned += ch
    text = cleaned
  }
  return text
}

/** 剥离一层形态后缀；无可剥离后缀时原样返回（与后端 strip_ingredient_suffix 同义） */
export function stripIngredientSuffix(name: string, suffixes: string[]): string {
  if (!name) return name
  for (const suffix of suffixes) {
    if (name.endsWith(suffix) && name.length > suffix.length) {
      return name.slice(0, name.length - suffix.length)
    }
  }
  return name
}

/** 剥离一层炮制/加工前缀；无可剥离前缀时原样返回（与后端 strip_ingredient_prefix 同义） */
export function stripIngredientPrefix(name: string, prefixes: string[]): string {
  if (!name) return name
  for (const prefix of prefixes) {
    if (name.startsWith(prefix) && name.length > prefix.length) {
      return name.slice(prefix.length)
    }
  }
  return name
}

/** 安全取表项：避免 'constructor' / '__proto__' 这类键命中原型链 */
export function lookupEntry<T>(table: Record<string, T> | undefined, key: string): T | undefined {
  if (!table || !key) return undefined
  if (!Object.prototype.hasOwnProperty.call(table, key)) return undefined
  return table[key]
}

/**
 * 把任意写法解析为参数表中的正名；无法解析时返回原始名称。
 *
 * 顺序（与后端 resolve_ingredient_name 逐条一致）：
 *   原样精确 → ★正名守卫★ → 原样别名（目标可落在参数表或正名）
 *   → 归一化(NFKC/去空白与分隔符/繁体→简体) → 精确 → ★正名守卫★ → 别名
 *   → 广度优先逐层剥离形态后缀/炮制前缀（最多 maxSuffixStrips 层，
 *     每层**同时**尝试剥后缀与剥前缀两条分支，每层先查正名守卫，
 *     剥离后不足 2 个字的候选一律拒绝）
 *   → 仍未命中则返回原名（调用方走保守默认参数）。
 *
 * ★核心不变量★：输入若是权威药材正名（canonicalNames），结果必然等于自身。
 * 正名守卫一旦命中就终止解析，绝不再做别名改写或后缀/前缀剥离。
 *
 * 只做「同一张表的同一套查找」，不引入任何前端私有别名，避免两套真值。
 */
export function resolveIngredientNameInTable(
  name: string,
  params: StabilityParamsSnapshot,
): string {
  const raw = String(name ?? '').trim()
  if (!raw) return ''

  const table = params.params
  const aliasMap = params.aliases
  const rules = buildNameNormalizationRules(params)
  const isCanonical = (n: string): boolean => rules.canonicalNames.has(n)

  /**
   * 候选名 → 可终止解析的正名；未命中返回 undefined。
   * 别名目标允许落在「参数表条目」或「权威正名」：`硫黄→硫磺`、
   * `胆南星→天南星` 的目标只在 612 正名与 db_params 数据库层。
   */
  const matchCandidate = (candidate: string): string | undefined => {
    if (lookupEntry(table, candidate)) return candidate
    if (isCanonical(candidate)) return candidate
    const target = lookupEntry(aliasMap, candidate)
    if (target && (lookupEntry(table, target) || isCanonical(target))) return target
    return undefined
  }

  // 1 / 1b / 2. 原样：参数表 → ★正名守卫★ → 别名
  const direct = matchCandidate(raw)
  if (direct !== undefined) return direct

  // 3 / 3b. 归一化后匹配（去空格 / 繁体→简体 / 去分隔符）
  const norm = normalizeIngredientName(raw, rules)
  if (norm && norm !== raw) {
    const normalizedHit = matchCandidate(norm)
    if (normalizedHit !== undefined) return normalizedHit
  }
  if (!norm) return raw

  // 4. 广度优先逐层剥离：每层同时走「剥后缀」「剥前缀」两条分支。
  //    旧实现先剥后缀、失败才在前缀上继续，导致「焦栀子」先被剥成「焦栀」
  //    即锁死分支，永远不会拿原始名去试前缀「焦」。
  let frontier: string[] = [norm]
  const seen = new Set<string>([norm])
  for (let depth = 0; depth < rules.maxSuffixStrips; depth++) {
    const next: string[] = []
    for (const candidate of frontier) {
      for (const stripped of [
        stripIngredientSuffix(candidate, rules.stripSuffixes),
        stripIngredientPrefix(candidate, rules.stripPrefixes),
      ]) {
        if (stripped === candidate) continue
        // ★单字候选保护★ 剥到 1 个字必然是剥离过度（艾片→艾→艾叶）
        if (stripped.length < MIN_STRIPPED_CANDIDATE_LEN) continue
        if (seen.has(stripped)) continue
        seen.add(stripped)
        // ★不变量★ 剥离结果若已是参数表条目/权威正名 → 就地终止，不再继续剥
        // （枸杞子粉 → 枸杞子 即停，不会继续剥成「枸杞」）
        const hit = matchCandidate(stripped)
        if (hit !== undefined) return hit
        next.push(stripped)
      }
    }
    if (next.length === 0) break
    frontier = next
  }

  // 5. 未知：返回原名，交由调用方走保守默认参数
  return raw
}

/**
 * 两层参数查找（第七轮新增，纯函数、可单测）。
 *
 * 1. `params` —— 人工精选表（143 条），每味 `Ea` 都是**真实值**；
 * 2. `db_params` —— 数据库 `stability_data` 全量（612 味），`Ea` 是
 *    标注过的模型常数（见 `StabilityDbIngredientParams.ea_source`）。
 *
 * 精选优先：同一味两边都有时用精选表的真实 Ea，而不是常数。
 * 两层都没有返回 undefined，由调用方走 `unknown_default` 保守兜底。
 *
 * ⚠️ 必须同时返回 `layer`：后端对 DB 层做了「反除」——
 * `stability_data.shelf_life_months` 存的是**最终推荐货架期**，引擎在
 * `base_sl = shelf_life_months / SHELF_LIFE_BASE_RATIO` 之后再于封顶处
 * `min(shelf_90, base_sl × ratio)` 回落到该值；而精选表的
 * `base_shelf_life` 是**未打折的原始参考货架期**，封顶时直接 ×ratio。
 * 前端若把两者当同一口径，DB 层会算出 `base × 0.8`（比后端短 20%）。
 */
export function resolveIngredientParams(
  resolved: string,
  params: StabilityParamsSnapshot,
): ResolvedIngredientParams | undefined {
  const curated = lookupEntry(params.params, resolved)
  if (curated !== undefined) return { params: curated, layer: 'curated' }
  const db = lookupEntry(params.db_params, resolved)
  if (db !== undefined) return { params: db, layer: 'db' }
  return undefined
}

/** 只要参数值、不关心来自哪一层时用这个（`isKnownIngredient` 等）。 */
export function lookupIngredientParams(
  resolved: string,
  params: StabilityParamsSnapshot,
): StabilityDbIngredientParams | undefined {
  return resolveIngredientParams(resolved, params)?.params
}

/**
 * 解析后是否命中了参数表（即能否拿到 Arrhenius 参数）
 *
 * 第七轮：只看 `params` 会把数据库里明确收录的药材误判成「未知成分」。
 */
export function isKnownIngredient(resolved: string, params: StabilityParamsSnapshot): boolean {
  return lookupIngredientParams(resolved, params) !== undefined
}
