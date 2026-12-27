import { existsSync, readFileSync } from 'node:fs'
import { resolve as resolvePath } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  buildNameNormalizationRules,
  isKnownIngredient,
  lookupIngredientParams,
  normalizeIngredientName,
  resolveIngredientNameInTable,
  resolveIngredientParams,
  stripIngredientPrefix,
  stripIngredientSuffix,
} from './stabilityIngredientName'
import type { StabilityIngredientParams, StabilityParamsSnapshot } from '@/types/ai.api'

/** 与后端 stability_model 同形的最小参数快照（只覆盖本测试用到的成分） */
const P = (k: number): StabilityIngredientParams => ({
  k_25: k,
  Ea: 70000,
  light_factor: 1,
  base_shelf_life: 24,
  ph_window: [5, 7],
})

/** 快照的公共骨架（本模块只用 params / aliases / name_normalization） */
const snapshotShell = (): Omit<StabilityParamsSnapshot, 'params' | 'aliases' | 'name_normalization'> => ({
  ref_temp_c: 25,
  score_denominator_months: 36,
  shelf_life_base_ratio: 0.8,
  threshold_90: 0.9,
  threshold_80: 0.8,
  months_to_predict_default: 24,
  months_to_predict_max: 60,
  unknown_default: { k_25: 0.005, Ea: 70000, base_shelf_life: 12 },
  light_factors: { dark: 0.5, normal: 1, ambient: 1, bright: 1.5 },
  packaging_factors: { standard: 1, amber_bottle: 0.8 },
  humidity_accel_threshold: 65,
  humidity_accel_per_pct: 0.02,
  interaction_pairs: [],
})

/** 权威正名（这里只放测试用到的子集；完整的 612 条见 r6-alias-audit.json） */
const MIN_CANONICAL = [
  '枸杞子', '枸杞', '甘草', '龙眼肉', '大枣', '桑椹', '苏子', '荆芥穗',
  '广藿香', '八角茴香', '生姜', '姜黄', '生地黄', '当归', '黄芪', '干姜',
  '三七', '人参', '山药', '麦冬', '白术', '牡蛎', '维生素C', '红枣', '桂圆',
  // 第八轮：炮制品基原 + 只在正名/db_params 层的名字
  '栀子', '荆芥', '大蓟', '龟甲', '半夏', '天南星', '硫磺', '艾叶',
  '阿胶', '棕榈炭', '冰片', '蒲黄', '瓜蒌',
]

const snapshot: StabilityParamsSnapshot = {
  ...snapshotShell(),
  params: {
    枸杞: P(0.02),
    干姜: P(0.03),
    三七: P(0.015),
    红枣: P(0.025),
    黄芪: P(0.02),
    人参: P(0.018),
    山药: P(0.022),
    麦冬: P(0.02),
    白术: P(0.021),
    牡蛎: P(0.01),
    当归: P(0.023),
    维生素C: P(0.015),
    // 第八轮：精选表里有参数的炮制品基原
    栀子: P(0.019),
    荆芥: P(0.02),
    半夏: P(0.017),
  },
  // 注意：这里刻意**不**放「甘草→甘草酸」「枸杞子→枸杞」这类历史违例，
  // 它们正是第六轮修掉的缺陷（见 backend 不变量与 r6-alias-audit.json）。
  aliases: {
    枸杞果: '枸杞',
    田七: '三七',
    枣子: '红枣',
    淮山: '山药',
    黄耆: '黄芪',
    麦门冬: '麦冬',
    // 第八轮：药典炮制品 / 矿物异体字（目标可落在 params 或 canonical）
    法半夏: '半夏',
    清半夏: '半夏',
    姜半夏: '半夏',
    胆南星: '天南星',
    硫黄: '硫磺',
    艾: '艾叶',
    姜: '生姜',
  },
  name_normalization: {
    version: 3,
    strip_suffixes: [
      '提取物', '颗粒', '饮片', '粉剂', '粉', '片', '干', '子', '仁', '肉', '炭', '胶',
    ],
    strip_prefixes: [
      '蜜炙', '姜炙', '酒炙', '醋炙', '盐炙', '土炒', '麸炒', '清炒', '砂炒',
      '蜜', '炙', '酒', '醋', '盐', '姜', '炒', '煅', '制', '生', '焦', '燀',
      '法', '清', '胆',
    ],
    traditional_to_simplified: {
      龍: '龙', 薑: '姜', 乾: '干', 參: '参', 黃: '黄', 耆: '耆',
      麥: '麦', 門: '门', 棗: '枣', 蓮: '莲', 陳: '陈',
    },
    canonical_herb_names: MIN_CANONICAL,
    separators: {
      chars: ['·', '-', '（', '）', '(', ')', '　'],
      collapse_whitespace: true,
    },
    max_suffix_strips: 3,
  },
}

const resolve = (n: string) => resolveIngredientNameInTable(n, snapshot)

describe('normalizeIngredientName', () => {
  const rules = buildNameNormalizationRules(snapshot)

  it('剔除空白与分隔符（含全角空格、全角括号）', () => {
    expect(normalizeIngredientName('枸杞　子', rules)).toBe('枸杞子')
    expect(normalizeIngredientName(' 枸杞-子 ', rules)).toBe('枸杞子')
    expect(normalizeIngredientName('当归（片）', rules)).toBe('当归片')
  })

  it('繁体转简体（逐字）', () => {
    expect(normalizeIngredientName('乾薑', rules)).toBe('干姜')
    // 归一化只做字形：黃→黄、耆→耆；「黄耆 → 黄芪」靠别名表，见 resolve 用例
    expect(normalizeIngredientName('黃耆', rules)).toBe('黄耆')
  })

  it('NFKC 归一全角字母数字', () => {
    expect(normalizeIngredientName('ＶＣ１', rules)).toBe('VC1')
  })

  it('空值与纯空白返回空串', () => {
    expect(normalizeIngredientName('', rules)).toBe('')
    expect(normalizeIngredientName('   ', rules)).toBe('')
  })
})

describe('stripIngredientSuffix / stripIngredientPrefix', () => {
  it('长后缀优先，且不会把正名剥空', () => {
    expect(stripIngredientSuffix('枸杞子提取物', ['提取物', '子'])).toBe('枸杞子')
    expect(stripIngredientSuffix('子', ['子'])).toBe('子')
    expect(stripIngredientSuffix('枸杞', ['粉'])).toBe('枸杞')
  })

  it('长前缀优先（蜜炙 先于 蜜，姜炙 先于 姜），且不会把正名剥空', () => {
    expect(stripIngredientPrefix('蜜炙甘草', ['蜜炙', '蜜'])).toBe('甘草')
    expect(stripIngredientPrefix('炙黄芪', ['蜜炙', '炙'])).toBe('黄芪')
    expect(stripIngredientPrefix('蜜', ['蜜'])).toBe('蜜')
    expect(stripIngredientPrefix('枸杞', ['炙'])).toBe('枸杞')
  })
})

describe('resolveIngredientNameInTable（与后端 resolve_ingredient_name 同序）', () => {
  it('1 原样精确命中', () => {
    expect(resolve('枸杞')).toBe('枸杞')
  })

  it('1b ★不变量：权威正名终止解析，不被别名改写', () => {
    // 甘草 是 tcm_herbs 真实药材，历史缺陷是把它改成「甘草酸」
    expect(resolve('甘草')).toBe('甘草')
    expect(resolve('甘草粉')).toBe('甘草')
    // 枸杞子(id=74) 与 枸杞(id=3) 都是真药材，不得互相吞并
    expect(resolve('枸杞子')).toBe('枸杞子')
    expect(resolve('枸杞')).toBe('枸杞')
    // 龙眼肉 不得被改成「桂圆」
    expect(resolve('龙眼肉')).toBe('龙眼肉')
    expect(resolve('大枣')).toBe('大枣')
    expect(resolve('桑椹')).toBe('桑椹')
    expect(resolve('苏子')).toBe('苏子')
    expect(resolve('荆芥穗')).toBe('荆芥穗')
    expect(resolve('广藿香')).toBe('广藿香')
    expect(resolve('八角茴香')).toBe('八角茴香')
  })

  it('2 别名命中（仅 DB 未收录的写法）', () => {
    expect(resolve('枸杞果')).toBe('枸杞')
    expect(resolve('田七')).toBe('三七')
    expect(resolve('枣子')).toBe('红枣')
    expect(resolve('淮山')).toBe('山药')
  })

  it('3 归一化后命中（带空格 / 全角空格 / 分隔符 / 繁体）', () => {
    expect(resolve('枸杞 子')).toBe('枸杞子')
    expect(resolve('枸杞　子')).toBe('枸杞子')
    expect(resolve('当-归')).toBe('当归')
    expect(resolve('乾薑')).toBe('干姜')
    expect(resolve('黃耆')).toBe('黄芪')
    expect(resolve('麥門冬')).toBe('麦冬')
    expect(resolve('龍眼肉')).toBe('龙眼肉')
  })

  it('4 剥形态后缀后命中（含双层后缀）', () => {
    expect(resolve('三七粉')).toBe('三七')
    expect(resolve('田七粉')).toBe('三七')
    expect(resolve('人参粉')).toBe('人参')
    expect(resolve('当归颗粒')).toBe('当归')
    expect(resolve('当归（片）')).toBe('当归')
  })

  it('4b 剥炮制前缀后命中（炙 / 蜜炙 / 炒 / 生 / 煅 / 酒）', () => {
    expect(resolve('炙黄芪')).toBe('黄芪')
    expect(resolve('蜜炙甘草')).toBe('甘草')
    expect(resolve('炒白术')).toBe('白术')
    expect(resolve('生黄芪')).toBe('黄芪')
    expect(resolve('煅牡蛎')).toBe('牡蛎')
    expect(resolve('酒当归')).toBe('当归')
  })

  it('4c 正名守卫：剥离到权威正名即停，不会继续剥', () => {
    // 枸杞子粉 → 枸杞子（不变量）而不是继续剥成「枸杞」
    expect(resolve('枸杞子粉')).toBe('枸杞子')
    // 炮制前缀剥出正名后同样终止
    expect(resolve('炙甘草')).toBe('甘草')
  })

  it('不会把「子」「仁」这类短后缀把正名剥坏', () => {
    expect(resolve('生姜')).toBe('生姜')
    expect(resolve('姜黄')).toBe('姜黄')
    expect(resolve('生地黄')).toBe('生地黄')
  })

  it('5 未知时返回原名（调用方走保守默认参数）', () => {
    expect(resolve('神秘草药')).toBe('神秘草药')
    expect(resolve('乾坤')).toBe('乾坤')
    expect(resolve('')).toBe('')
  })

  it('原型链上的键不会被当成成分', () => {
    expect(resolve('constructor')).toBe('constructor')
    expect(resolve('__proto__')).toBe('__proto__')
  })
})

// ═══════════════════════════════════════════════════════════════════
// 第八轮：单字候选保护 / BFS 分支不锁死 / 炮制品与异体字增补
//
// 缺陷 1：艾片 → 剥「片」→ 单字「艾」→ 别名 艾→艾叶（冰片类被当成艾叶）。
// 缺陷 2：焦栀子 → 旧实现先剥「子」得「焦栀」即锁死，永远到不了「栀子」。
// 前后端必须给出同一解析结果，否则本地计算与 AI 分析再次分叉。
// ═══════════════════════════════════════════════════════════════════
describe('第八轮：单字候选保护 / BFS 分支 / 炮制品别名', () => {
  it('单字候选保护：艾片 / 艾炭 不再解析成 艾叶', () => {
    expect(resolve('艾片')).toBe('艾片')
    expect(resolve('艾炭')).toBe('艾炭')
    // 根因证据：剥「片」确实只剩单字「艾」
    expect(stripIngredientSuffix('艾片', ['片'])).toBe('艾')
  })

  it('单字保护只作用于剥离候选：直接输入单字仍按别名解析', () => {
    expect(resolve('艾')).toBe('艾叶')
    expect(resolve('姜')).toBe('生姜')
  })

  it('BFS：焦栀子 走通「剥前缀」分支（不再锁死在剥后缀）', () => {
    expect(resolve('焦栀子')).toBe('栀子')
    // 前缀 + 后缀复合写法也走通
    expect(resolve('焦栀子粉')).toBe('栀子')
    // 后缀 + 前缀的旧路径不得回归
    expect(resolve('炒瓜蒌子')).toBe('瓜蒌')
  })

  it('药典炮制品 / 矿物异体字 → 基原', () => {
    expect(resolve('法半夏')).toBe('半夏')
    expect(resolve('清半夏')).toBe('半夏')
    expect(resolve('姜半夏')).toBe('半夏')
    expect(resolve('胆南星')).toBe('天南星')
    expect(resolve('硫黄')).toBe('硫磺')
    expect(resolve('荆芥炭')).toBe('荆芥')
    expect(resolve('大蓟炭')).toBe('大蓟')
    expect(resolve('龟甲胶')).toBe('龟甲')
    expect(resolve('蒲黄炭')).toBe('蒲黄')
  })

  it('别名目标可落在 canonical-only（硫磺 / 天南星 不在 params）', () => {
    expect(lookupIngredientParams('硫磺', snapshot)).toBeUndefined()
    expect(resolve('硫黄')).toBe('硫磺')
    expect(lookupIngredientParams('天南星', snapshot)).toBeUndefined()
    expect(resolve('胆南星')).toBe('天南星')
  })

  it('不误伤：本身即正名的加工品 / 独立提取物保持原样', () => {
    expect(resolve('阿胶')).toBe('阿胶')
    expect(resolve('棕榈炭')).toBe('棕榈炭')
    expect(resolve('地黄')).toBe('地黄')
    expect(resolve('天然冰片')).toBe('天然冰片')
    expect(resolve('鹿角胶')).toBe('鹿角胶')
    expect(resolve('血余炭')).toBe('血余炭')
  })
})

describe('快照缺失 name_normalization 时的兜底', () => {
  const legacy: StabilityParamsSnapshot = { ...snapshot, name_normalization: undefined }
  const rules = buildNameNormalizationRules(legacy)

  it('兜底分隔符/后缀/前缀/层数与后端 version=3 同值', () => {
    expect(rules.maxSuffixStrips).toBe(3)
    expect(rules.stripSuffixes).toContain('提取物')
    expect(rules.stripPrefixes).toContain('蜜炙')
    expect(rules.collapseWhitespace).toBe(true)
    // 正名集合没有兜底值：快照缺失时不启用不变量守卫
    expect(rules.canonicalNames.size).toBe(0)
  })

  it('兜底路径仍能解析带空格的名字（不再走未知兜底）', () => {
    // 旧快照（无 canonical_herb_names）只能复刻旧后端的「剥后缀」行为：
    // 枸杞 子 → 枸杞子 → 剥「子」→ 枸杞。这正是第六轮新增正名守卫要修的
    // 缺陷，因此新快照（version 3）不会走到这里 —— 见上方数据驱动不变量用例。
    expect(resolveIngredientNameInTable('枸杞 子', legacy)).toBe('枸杞')
  })

  it('兜底无繁体映射表时不做字形替换（保持与旧后端一致）', () => {
    expect(resolveIngredientNameInTable('乾薑', legacy)).toBe('乾薑')
  })
})

/**
 * ★数据驱动不变量测试★
 *
 * 直接读后端审计产物 tools/r6-alias-audit.json（由
 * backend/scripts/r6_alias_audit.py 从 tcm_herbs 生成），用**真实**的
 * params / aliases / canonical_herb_names 组装快照，断言：
 *   1. 612 个真实药材名全部解析到自身（前后端同一不变量）；
 *   2. 别名表中没有任何「真名被改写」的条目；
 *   3. 29 个成分/提取物条目仍能按自身名字命中。
 *
 * 该产物随别名表一起提交；改别名后请重跑审计脚本再跑本测试。
 */
function locateAuditArtifact(): string {
  // vitest 的 cwd 是 frontend/，产物在仓库根的 tools/ 下
  const candidates = [
    resolvePath(process.cwd(), '..', 'tools', 'r6-alias-audit.json'),
    resolvePath(process.cwd(), 'tools', 'r6-alias-audit.json'),
  ]
  const found = candidates.find((p) => existsSync(p))
  if (!found) {
    throw new Error(
      `未找到审计产物 r6-alias-audit.json，请先在 backend 目录运行 ` +
        `venv\\Scripts\\python.exe scripts\\r6_alias_audit.py。候选路径: ${candidates.join(' | ')}`,
    )
  }
  return found
}

interface R6AuditArtifact {
  name_normalization_version: number
  counts: { ingredients: number; aliases: number; canonical_herbs?: number }
  canonical_herb_names: string[]
  params_keys: string[]
  alias_map: Record<string, string>
  name_normalization: NonNullable<StabilityParamsSnapshot['name_normalization']>
  invariant_self_resolution: { total: number; self_resolved: number; violations: number }
  invariant_aliases: { total: number; key_is_real_herb_violations: number }
  non_herb_ingredients: { count: number; self_hit: number; items: { name: string }[] }
}

const audit: R6AuditArtifact = JSON.parse(readFileSync(locateAuditArtifact(), 'utf8'))

const realSnapshot: StabilityParamsSnapshot = {
  ...snapshotShell(),
  params: Object.fromEntries(audit.params_keys.map((k) => [k, P(0.01)])),
  aliases: audit.alias_map,
  name_normalization: audit.name_normalization,
}

describe('★数据驱动不变量（来自 r6-alias-audit.json 的真实 612 药材）', () => {
  it('审计产物本身自洽（612 条正名 / version 3）', () => {
    expect(audit.canonical_herb_names.length).toBe(612)
    expect(audit.name_normalization_version).toBe(3)
    expect(audit.counts.canonical_herbs).toBe(612)
    expect(audit.invariant_self_resolution.violations).toBe(0)
    expect(audit.invariant_self_resolution.self_resolved).toBe(612)
  })

  it('612 个真实药材名全部解析到自身（0 例外）', () => {
    const failures = audit.canonical_herb_names.filter(
      (name) => resolveIngredientNameInTable(name, realSnapshot) !== name,
    )
    expect(failures).toEqual([])
  })

  it('别名表中没有「真名被改写」的条目', () => {
    const canonical = new Set(audit.canonical_herb_names)
    const violations = Object.keys(audit.alias_map).filter((k) => canonical.has(k))
    expect(violations).toEqual([])
    expect(audit.invariant_aliases.key_is_real_herb_violations).toBe(0)
  })

  it('29 个成分/提取物条目仍可按自身名字命中', () => {
    expect(audit.non_herb_ingredients.count).toBe(29)
    const failures = audit.non_herb_ingredients.items
      .map((i) => i.name)
      .filter((name) => resolveIngredientNameInTable(name, realSnapshot) !== name)
    expect(failures).toEqual([])
  })

  it('关键真名的解析结果（回归锁定）', () => {
    expect(resolveIngredientNameInTable('甘草', realSnapshot)).toBe('甘草')
    expect(resolveIngredientNameInTable('甘草酸', realSnapshot)).toBe('甘草酸')
    expect(resolveIngredientNameInTable('枸杞子', realSnapshot)).toBe('枸杞子')
    expect(resolveIngredientNameInTable('枸杞', realSnapshot)).toBe('枸杞')
    expect(resolveIngredientNameInTable('乾薑', realSnapshot)).toBe('干姜')
    expect(resolveIngredientNameInTable('炙黄芪', realSnapshot)).toBe('黄芪')
    expect(resolveIngredientNameInTable('枸杞 子', realSnapshot)).toBe('枸杞子')
  })

  it('第八轮修复在真实快照上成立（与后端审计结果一致）', () => {
    // 单字候选保护：艾片 不得变成艾叶
    expect(resolveIngredientNameInTable('艾片', realSnapshot)).toBe('艾片')
    // BFS：焦栀子 走通剥前缀分支
    expect(resolveIngredientNameInTable('焦栀子', realSnapshot)).toBe('栀子')
    // 药典炮制品 / 矿物异体字
    expect(resolveIngredientNameInTable('法半夏', realSnapshot)).toBe('半夏')
    expect(resolveIngredientNameInTable('清半夏', realSnapshot)).toBe('半夏')
    expect(resolveIngredientNameInTable('胆南星', realSnapshot)).toBe('天南星')
    expect(resolveIngredientNameInTable('硫黄', realSnapshot)).toBe('硫磺')
    expect(resolveIngredientNameInTable('荆芥炭', realSnapshot)).toBe('荆芥')
    expect(resolveIngredientNameInTable('大蓟炭', realSnapshot)).toBe('大蓟')
    expect(resolveIngredientNameInTable('龟甲胶', realSnapshot)).toBe('龟甲')
    expect(resolveIngredientNameInTable('蒲黄炭', realSnapshot)).toBe('蒲黄')
    // 诚实 unsupported：不得映射
    expect(resolveIngredientNameInTable('地黄', realSnapshot)).toBe('地黄')
    expect(resolveIngredientNameInTable('天然冰片', realSnapshot)).toBe('天然冰片')
    expect(resolveIngredientNameInTable('鹿角胶', realSnapshot)).toBe('鹿角胶')
    expect(resolveIngredientNameInTable('阿胶', realSnapshot)).toBe('阿胶')
    expect(resolveIngredientNameInTable('棕榈炭', realSnapshot)).toBe('棕榈炭')
  })
})

// ═══════════════════════════════════════════════════════════════════
// 第七轮：两层参数查找（精选 params → 数据库 db_params → 兜底）
//
// 背景：数据库 `stability_data` 有 612 味药材参数，而精选表只有 143 条。
// 旧实现只看 `params`，导致数据库里明确收录的药材（如「枸杞子」）被
// 报成「未知成分」并走保守兜底。
// ═══════════════════════════════════════════════════════════════════
describe('lookupIngredientParams（第七轮：精选层 + 数据库层）', () => {
  const curated = P(0.02)
  const dbOnly: StabilityIngredientParams = {
    k_25: 0.05,
    Ea: 75000,
    light_factor: 1.2,
    base_shelf_life: 7.7,
    ph_window: [4, 8],
  }

  const twoLayer: StabilityParamsSnapshot = {
    ...snapshotShell(),
    params: { 枸杞: curated },
    db_params: { 枸杞子: dbOnly, 枸杞: { ...dbOnly, k_25: 0.99 } },
    aliases: {},
  }

  it('命中精选层时返回精选层（真实 Ea 优先，不被数据库层覆盖）', () => {
    const got = lookupIngredientParams('枸杞', twoLayer)
    expect(got).toEqual(curated)
    expect(got?.k_25).toBe(0.02)
  })

  it('精选层没有时回落到数据库层', () => {
    const got = lookupIngredientParams('枸杞子', twoLayer)
    expect(got).toEqual(dbOnly)
    expect(got?.base_shelf_life).toBe(7.7)
  })

  it('两层都没有返回 undefined（交由 unknown_default 兜底）', () => {
    expect(lookupIngredientParams('未知药材XYZ', twoLayer)).toBeUndefined()
  })

  it('快照没有 db_params 时不抛错，行为与旧版一致', () => {
    const legacy: StabilityParamsSnapshot = { ...snapshotShell(), params: { 枸杞: curated }, aliases: {} }
    expect(lookupIngredientParams('枸杞', legacy)).toEqual(curated)
    expect(lookupIngredientParams('枸杞子', legacy)).toBeUndefined()
  })

  it('不会命中原型链（__proto__ / constructor / toString）', () => {
    for (const key of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
      expect(lookupIngredientParams(key, twoLayer)).toBeUndefined()
    }
  })

  it('isKnownIngredient 认数据库层，不再把库里有的药材当未知', () => {
    expect(isKnownIngredient('枸杞', twoLayer)).toBe(true)
    expect(isKnownIngredient('枸杞子', twoLayer)).toBe(true)
    expect(isKnownIngredient('未知药材XYZ', twoLayer)).toBe(false)
  })

  it('db_params 里带来源与 Ea 标注字段时原样透出（不吞字段）', () => {
    const labelled: StabilityParamsSnapshot = {
      ...snapshotShell(),
      params: {},
      db_params: {
        阿胶: {
          ...dbOnly,
          ea_source: 'model_constant:median_of_curated_ea',
          source: 'class-prior',
          confidence: 0.25,
          derived_from: 'class-prior:category=补虚药;no_alogp',
        },
      },
      aliases: {},
    }
    const got = lookupIngredientParams('阿胶', labelled)
    expect(got?.ea_source).toBe('model_constant:median_of_curated_ea')
    expect(got?.source).toBe('class-prior')
    expect(got?.confidence).toBe(0.25)
    expect(got?.derived_from).toContain('class-prior')
  })
})

// ═══════════════════════════════════════════════════════════════════
// 第七轮：必须区分「精选层」与「数据库层」——后端对两层的货架期口径不同
//
// 后端 stability_model.py 对 DB 层做了反除：
//   base_sl = shelf_life_months / SHELF_LIFE_BASE_RATIO
// 封顶时再 min(shelf_90, base_sl × ratio)，回落到 DB 里存的最终推荐货架期。
// 精选层的 base_shelf_life 是未打折的原始参考货架期，封顶直接 ×ratio。
// 若前端不区分两层，DB 层会算出 base×0.8（实测 枸杞子 密封：8.4 vs 后端 10.5）。
// ═══════════════════════════════════════════════════════════════════
describe('resolveIngredientParams（第七轮：必须带回 layer 标识）', () => {
  const curated = P(0.02)
  const dbOnly: StabilityIngredientParams = {
    k_25: 0.05,
    Ea: 75000,
    light_factor: 1.2,
    base_shelf_life: 10.5,
    ph_window: [4, 8],
  }
  const twoLayer: StabilityParamsSnapshot = {
    ...snapshotShell(),
    params: { 枸杞: curated },
    db_params: { 枸杞子: dbOnly, 枸杞: { ...dbOnly, k_25: 0.99 } },
    aliases: {},
  }

  it('命中精选层 → layer=curated（base_shelf_life 是原始参考值，不反除）', () => {
    const got = resolveIngredientParams('枸杞', twoLayer)
    expect(got?.layer).toBe('curated')
    expect(got?.params.k_25).toBe(0.02)
  })

  it('只命中数据库层 → layer=db（base_shelf_life 是最终推荐值，需反除）', () => {
    const got = resolveIngredientParams('枸杞子', twoLayer)
    expect(got?.layer).toBe('db')
    expect(got?.params.base_shelf_life).toBe(10.5)
  })

  it('两层都没有 → undefined', () => {
    expect(resolveIngredientParams('未知药材XYZ', twoLayer)).toBeUndefined()
  })

  it('同一味两层都有时以精选层为准（真实 Ea 不被模型常数覆盖）', () => {
    const got = resolveIngredientParams('枸杞', twoLayer)
    expect(got?.layer).toBe('curated')
    expect(got?.params.Ea).toBe(70000)
    // 数据库层里该味的 k_25 是 0.99，不应被取到
    expect(got?.params.k_25).not.toBe(0.99)
  })
})
