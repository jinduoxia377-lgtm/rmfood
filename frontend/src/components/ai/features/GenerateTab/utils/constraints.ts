import type { PersonalConstraints } from '../components/ConstraintPanel'

/**
 * P0 可信呈现·原则3「个性化必须真实」：把 ConstraintPanel 的个人约束
 * （过敏原/禁忌/体质/饮食/用药/烹饪）展开为后端 /ai/generate 接受的单层
 * snake_case constraints。空值/空数组不发送，避免用空值覆盖后端默认或伪装个性化。
 *
 * 供功效模式（GenerateTab）与聊天模式（GenerationInputPro.handleChatSend）
 * 共用，保证两条路径发给后端的约束语义完全一致。
 */
export function personalConstraintsToApi(
  c: PersonalConstraints | undefined | null,
): Record<string, unknown> {
  if (!c) return {}
  const out: Record<string, unknown> = {}
  if (c.ageGroup) out.age_group = c.ageGroup
  if (c.gender) out.gender = c.gender
  if (typeof c.weight === 'number' && c.weight > 0) out.weight = c.weight
  if (typeof c.height === 'number' && c.height > 0) out.height = c.height
  if (c.allergies?.length) out.allergies = c.allergies
  if (c.contraindications?.length) out.contraindications = c.contraindications
  if (c.dietaryRestrictions?.length) out.dietary_restrictions = c.dietaryRestrictions
  if (c.conditions?.length) out.conditions = c.conditions
  if (c.currentMedications?.length) out.current_medications = c.currentMedications
  if (c.cookingMethod) out.cooking_method = c.cookingMethod
  if (typeof c.cookingTime === 'number' && c.cookingTime > 0) out.cooking_time = c.cookingTime
  if (c.preferredFormat) out.preferred_format = c.preferredFormat
  // 辨证与目标增强（选A）：体质 + 客观指标随 constraints 透传后端（constraints 为自由 dict，
  // 后端 schema 无需改）。仅存真值：未选体质不发送；客观指标过滤空行（name 与 value 皆非空）。
  // 注意：GA 引擎当前主要 key off target_effects，体质/指标作为辨证上下文记录参与生成参考，
  // 并非"已据体质生成"，前端需诚实标注。
  if (c.constitution) out.constitution = c.constitution
  const indicators = (c.objectiveIndicators ?? []).filter(
    (ind) => typeof ind?.name === 'string' && ind.name.trim() && typeof ind?.value === 'string' && ind.value.trim(),
  )
  if (indicators.length) out.objective_indicators = indicators
  // 舌脉录入（第50批）：结构化舌象/脉象透传后端 induce()（后端 formula_generation_service
  // 已接线 tongue=constraints.get("tongue"), pulse=constraints.get("pulse")）。仅非空时发送，
  // 保持向后兼容；tongue 为 string[]（舌质+舌苔合并），pulse 为 string。后端保证舌脉只进
  // supporting 绝不进 required，前端仅透传不改后端门控逻辑。
  if (c.tongue?.length) out.tongue = c.tongue
  if (c.pulse) out.pulse = c.pulse
  return out
}
