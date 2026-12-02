/**
 * 功效标签 i18n key 映射（显示层专用）
 *
 * 架构铁律：
 * - EfficacyTag 的中文标签串是引擎标识符 / onClick 值 / 数据键（全仓大量
 *   `effects.includes('补气养血')`），**绝不可改其值**。
 * - 本映射仅用于「显示点」把中文标签映射到 i18n slug，渲染译名。
 * - onClick?.(tag) / 数据匹配仍传原中文 tag。
 *
 * slug 稳定：新增 EfficacyTag 必须同步在此追加 + 三语 ai.efficacyTag.tags.<slug>.*。
 */
import type { EfficacyTag, TagCategory } from '@/types/ai.types'

/** 中文标签 → i18n slug（46 个全覆盖） */
export const EFFICACY_TAG_I18N_KEYS: Record<EfficacyTag, string> = {
  补气养血: 'qiBloodTonification',
  抗氧化: 'antioxidant',
  降血压: 'lowerBloodPressure',
  降血糖: 'lowerBloodSugar',
  增强免疫: 'enhanceImmunity',
  抗疲劳: 'antiFatigue',
  改善睡眠: 'improveSleep',
  安神: 'calmMind',
  护肝: 'protectLiver',
  健脾益胃: 'strengthenSpleenStomach',
  美容养颜: 'beautySkin',
  抗炎: 'antiInflammatory',
  调节血脂: 'regulateBloodLipids',
  保护心血管: 'protectCardiovascular',
  延缓衰老: 'antiAging',
  促进消化: 'promoteDigestion',
  补肾壮阳: 'tonifyKidneyYang',
  清热解毒: 'clearHeatDetoxify',
  祛风除湿: 'dispelWindDampness',
  活血化瘀: 'activateBloodResolveStasis',
  止咳化痰: 'relieveCoughPhlegm',
  润肺止咳: 'moistenLungRelieveCough',
  利水消肿: 'promoteUrinationReduceEdema',
  收敛固涩: 'astringeConsolidate',
  温中散寒: 'warmMiddleDispelCold',
  疏肝理气: 'sootheLiverRegulateQi',
  滋阴润燥: 'nourishYinMoistenDryness',
  益气固表: 'boostQiConsolidateExterior',
  补血活血: 'tonifyBloodActivateCirculation',
  调和脾胃: 'harmonizeSpleenStomach',
  宁心安神: 'quietHeartCalmSpirit',
  聪耳明目: 'benefitEarsEyes',
  强筋健骨: 'strengthenSinewsBones',
  乌须发: 'darkenHairBeard',
  生津止渴: 'generateFluidsRelieveThirst',
  涩肠止泻: 'astringeIntestineStopDiarrhea',
  降脂减肥: 'reduceLipidsWeight',
  抗肿瘤: 'antiTumor',
  抗病毒: 'antiViral',
  抗菌: 'antiBacterial',
  抗过敏: 'antiAllergic',
  保胎: 'preventMiscarriage',
  通乳: 'promoteLactation',
  驱虫: 'expelParasites',
  解表散寒: 'releaseExteriorDispelCold',
  和解少阳: 'harmonizeShaoyang',
}

/** 分类枚举 → i18n slug（14 个） */
export const EFFICACY_CATEGORY_I18N_KEYS: Record<TagCategory, string> = {
  immune: 'immune',
  antioxidant: 'antioxidant',
  cardiovascular: 'cardiovascular',
  metabolic: 'metabolic',
  digestive: 'digestive',
  nervous: 'nervous',
  beauty: 'beauty',
  anti_aging: 'antiAging',
  bone_joint: 'boneJoint',
  liver_kidney: 'liverKidney',
  respiratory: 'respiratory',
  energy: 'energy',
  sleep: 'sleep',
  other: 'other',
}

/** 取标签译名 i18n key（如 ai.efficacyTag.tags.qiBloodTonification.name） */
export function efficacyTagI18nKey(tag: EfficacyTag, suffix: 'name' | 'description' | 'cautions' = 'name'): string {
  const slug = EFFICACY_TAG_I18N_KEYS[tag] ?? 'other'
  return `ai.efficacyTag.tags.${slug}.${suffix}`
}

/** 取分类译名 i18n key（如 ai.efficacyTag.category.immune.name） */
export function efficacyCategoryI18nKey(category: TagCategory): string {
  const slug = EFFICACY_CATEGORY_I18N_KEYS[category] ?? 'other'
  return `ai.efficacyTag.category.${slug}.name`
}
