/**
 * IngredientDeepAnalysis v2.0 - 成分深度分析可视化系统
 *
 * 功能特性:
 * - 多维度成分画像（功效热力图、安全性雷达、来源分布）
 * - 成分对比分析（并排对比、差异高亮）
 * - 功效关联网络图
 * - 智能成分推荐（基于缺失功效补全）
 * - 禁忌检测与警告系统
 */

import React, { useState, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Microscope,
  Shield,
  Zap,
  Activity,
  Layers,
  Thermometer
} from 'lucide-react'
import type { Ingredient, EfficacyTag, IngredientSource } from '@/types/ai.types'
import { IngredientSource as SourceEnum } from '@/types/ai.types'

// ==================== 类型定义 ====================

export interface AnalysisDimension {
  id: string
  label: string
  icon: React.ReactNode
  score: number
  maxScore: number
  color: string
  description: string
  details: string[]
}

export interface IngredientProfile {
  ingredient: Ingredient
  dimensions: AnalysisDimension[]
  overallScore: number
  strengths: EfficacyTag[]
  weaknesses: EfficacyTag[]
  riskLevel: 'low' | 'medium' | 'high' | 'critical'
  recommendations: string[]
}

export interface ComparisonResult {
  ingredientA: IngredientProfile
  ingredientB: IngredientProfile
  similarities: string[]
  differences: { aspect: string; valueA: string; valueB: string }[]
  synergyPotential: number
  recommendation: string
}

export interface RecommendedIngredient {
  name: string
  source: IngredientSource
  efficacyTags: EfficacyTag[]
  synergyScore: number
  rationale: string
  dosage: { min: number; max: number; optimal: number }
  confidence: 'high' | 'medium' | 'low'
}

// ==================== 常量配置 ====================

const DIMENSION_CONFIG: AnalysisDimension[] = [
  {
    id: 'efficacy',
    label: 'ai.ingredient.dim.efficacy.label',
    icon: React.createElement(Zap, { className: "w-4 h-4" }),
    score: 0,
    maxScore: 10,
    color: 'var(--color-secondary-500)',
    description: 'ai.ingredient.dim.efficacy.desc',
    details: []
  },
  {
    id: 'safety',
    label: 'ai.ingredient.dim.safety.label',
    icon: React.createElement(Shield, { className: "w-4 h-4" }),
    score: 0,
    maxScore: 10,
    color: 'var(--color-primary-400)',
    description: 'ai.ingredient.dim.safety.desc',
    details: []
  },
  {
    id: 'bioavailability',
    label: 'ai.ingredient.dim.bioavailability.label',
    icon: React.createElement(Activity, { className: "w-4 h-4" }),
    score: 0,
    maxScore: 10,
    color: 'var(--color-accent-500)',
    description: 'ai.ingredient.dim.bioavailability.desc',
    details: []
  },
  {
    id: 'stability',
    label: 'ai.ingredient.dim.stability.label',
    icon: React.createElement(Thermometer, { className: "w-4 h-4" }),
    score: 0,
    maxScore: 10,
    color: '#D97706',
    description: 'ai.ingredient.dim.stability.desc',
    details: []
  },
  {
    id: 'versatility',
    label: 'ai.ingredient.dim.versatility.label',
    icon: React.createElement(Layers, { className: "w-4 h-4" }),
    score: 0,
    maxScore: 10,
    color: '#D946EF',
    description: 'ai.ingredient.dim.versatility.desc',
    details: []
  },
  {
    id: 'researchDepth',
    label: 'ai.ingredient.dim.researchDepth.label',
    icon: React.createElement(Microscope, { className: "w-4 h-4" }),
    score: 0,
    maxScore: 10,
    color: 'var(--color-info-600)',
    description: 'ai.ingredient.dim.researchDepth.desc',
    details: []
  }
]

const EFFICACY_TAG_DETAILS: Record<EfficacyTag, {
  category: string
  mechanism: string
  evidenceLevel: 'strong' | 'moderate' | 'emerging'
  relatedTags: EfficacyTag[]
}> = {
  '补气养血': {
    category: '气血调节',
    mechanism: '促进造血功能、改善微循环',
    evidenceLevel: 'strong',
    relatedTags: ['增强免疫', '抗疲劳', '美容养颜']
  },
  '抗氧化': {
    category: '细胞保护',
    mechanism: '清除自由基、减少氧化应激',
    evidenceLevel: 'strong',
    relatedTags: ['延缓衰老', '保护心血管', '抗炎']
  },
  '降血压': {
    category: '心血管健康',
    mechanism: '扩张血管、调节血管紧张素',
    evidenceLevel: 'moderate',
    relatedTags: ['保护心血管', '调节血脂']
  },
  '降血糖': {
    category: '代谢调节',
    mechanism: '促进胰岛素分泌、提高敏感性',
    evidenceLevel: 'moderate',
    relatedTags: ['调节血脂', '健脾益胃']
  },
  '增强免疫': {
    category: '免疫系统',
    mechanism: '激活免疫细胞、增强防御能力',
    evidenceLevel: 'strong',
    relatedTags: ['补气养血', '抗疲劳', '抗炎']
  },
  '抗疲劳': {
    category: '能量代谢',
    mechanism: '提升线粒体功能、改善能量代谢',
    evidenceLevel: 'moderate',
    relatedTags: ['增强免疫', '补气养血', '改善睡眠']
  },
  '改善睡眠': {
    category: '神经系统',
    mechanism: '调节神经递质、舒缓神经系统',
    evidenceLevel: 'moderate',
    relatedTags: ['抗疲劳', '安神']
  } as Record<string, unknown>,
  '护肝': {
    category: '器官保护',
    mechanism: '促进肝细胞再生、解毒功能',
    evidenceLevel: 'strong',
    relatedTags: ['抗氧化', '降血糖']
  },
  '健脾益胃': {
    category: '消化系统',
    mechanism: '促进消化酶分泌、调理脾胃功能',
    evidenceLevel: 'strong',
    relatedTags: ['促进消化', '增强免疫']
  },
  '美容养颜': {
    category: '外观改善',
    mechanism: '促进胶原蛋白合成、改善肤质',
    evidenceLevel: 'emerging',
    relatedTags: ['抗氧化', '延缓衰老', '补气养血']
  },
  '抗炎': {
    category: '炎症调控',
    mechanism: '抑制炎症因子、减轻炎症反应',
    evidenceLevel: 'strong',
    relatedTags: ['抗氧化', '保护心血管', '增强免疫']
  },
  '调节血脂': {
    category: '代谢调节',
    mechanism: '降低胆固醇、调节脂质代谢',
    evidenceLevel: 'moderate',
    relatedTags: ['保护心血管', '降血糖']
  },
  '保护心血管': {
    category: '心血管健康',
    mechanism: '保护心肌、改善血液循环',
    evidenceLevel: 'strong',
    relatedTags: ['降血压', '调节血脂', '抗氧化']
  },
  '延缓衰老': {
    category: '抗衰老',
    mechanism: '对抗氧化损伤、修复细胞',
    evidenceLevel: 'emerging',
    relatedTags: ['抗氧化', '美容养颜', '增强免疫']
  },
  '促进消化': {
    category: '消化系统',
    mechanism: '促进胃肠蠕动、帮助消化吸收',
    evidenceLevel: 'strong',
    relatedTags: ['健脾益胃']
  },
  '安神': {
    category: '神经系统',
    mechanism: '镇静安神、调节情绪状态',
    evidenceLevel: 'moderate',
    relatedTags: ['改善睡眠', '抗疲劳']
  }
}

// ==================== 核心分析函数 ====================

export function generateIngredientProfile(ingredient: Ingredient, t: (k: string) => string): IngredientProfile {
  const dimensions = DIMENSION_CONFIG.map(config => ({
    ...config,
    label: t(config.label),
    description: t(config.description),
    score: calculateDimensionScore(ingredient, config.id),
    maxScore: 10,
    details: generateDimensionDetails(ingredient, config.id, t)
  }))

  const overallScore = dimensions.reduce((sum, dim) => sum + dim.score, 0) / dimensions.length

  const allTags = ingredient.efficacyTags || []
  const strengths = allTags.filter(tag => {
    const detail = EFFICACY_TAG_DETAILS[tag]
    return detail && (detail.evidenceLevel === 'strong' || tag === '抗氧化' || tag === '增强免疫')
  })

  const weaknesses = allTags.filter(tag => {
    const detail = EFFICACY_TAG_DETAILS[tag]
    return detail && detail.evidenceLevel === 'emerging'
  })

  const precautions = ingredient.precautions || []
  let riskLevel: IngredientProfile['riskLevel'] = 'low'

  if (precautions.some(p => p.severity === 'high')) {
    riskLevel = 'critical'
  } else if (precautions.some(p => p.severity === 'medium')) {
    riskLevel = 'high'
  } else if (precautions.length > 2) {
    riskLevel = 'medium'
  }

  const recommendations = generateRecommendations(ingredient, dimensions, t)

  return {
    ingredient,
    dimensions,
    overallScore: Math.round(overallScore * 10) / 10,
    strengths,
    weaknesses,
    riskLevel,
    recommendations
  }
}

function calculateDimensionScore(ingredient: Ingredient, dimensionId: string): number {
  switch (dimensionId) {
    case 'efficacy':
      return calculateEfficacyDimension(ingredient)
    case 'safety':
      return calculateSafetyDimension(ingredient)
    case 'bioavailability':
      return calculateBioavailabilityDimension(ingredient)
    case 'stability':
      return calculateStabilityDimension(ingredient)
    case 'versatility':
      return calculateVersatilityDimension(ingredient)
    case 'researchDepth':
      return calculateResearchDepthDimension(ingredient)
    default:
      return 5
  }
}

function calculateEfficacyDimension(ingredient: Ingredient): number {
  const tags = ingredient.efficacyTags || []
  if (tags.length === 0) return 3

  let totalWeight = 0
  tags.forEach(tag => {
    const detail = EFFICACY_TAG_DETAILS[tag]
    if (detail) {
      totalWeight += detail.evidenceLevel === 'strong' ? 9 :
                     detail.evidenceLevel === 'moderate' ? 7 : 5
    } else {
      totalWeight += 6
    }
  })

  return Math.min(10, Math.round((totalWeight / tags.length) * 10) / 10)
}

function calculateSafetyDimension(ingredient: Ingredient): number {
  let score = 9
  const precautions = ingredient.precautions || []

  precautions.forEach(prec => {
    switch (prec.severity) {
      case 'high': score -= 4; break
      case 'medium': score -= 2; break
      default: score -= 0.5
    }
  })

  if (ingredient.amount > 30) score -= 1
  if (ingredient.amount > 50) score -= 1

  return Math.max(1, Math.round(score * 10) / 10)
}

function calculateBioavailabilityDimension(ingredient: Ingredient): number {
  let baseScore = 6

  const highBioavailabilityIngredients = ['人参皂苷', '多糖类', '黄酮类', '多肽']

  if (highBioavailabilityIngredients.some(hi => ingredient.name.includes(hi))) {
    baseScore += 2
  }

  if (ingredient.source === SourceEnum.PEPTIDE) {
    baseScore += 1.5
  }

  return Math.min(10, Math.round(baseScore * 10) / 10)
}

function calculateStabilityDimension(ingredient: Ingredient): number {
  let baseScore = 7

  if (ingredient.source === SourceEnum.EXCIPIENT) {
    baseScore = 9
  }

  if (ingredient.source === SourceEnum.PEPTIDE) {
    baseScore -= 0.5
  }

  return Math.min(10, Math.round(baseScore * 10) / 10)
}

function calculateVersatilityDimension(ingredient: Ingredient): number {
  const tags = ingredient.efficacyTags || []

  const categories = new Set(
    tags.map(tag => EFFICACY_TAG_DETAILS[tag]?.category).filter(Boolean)
  )

  let score = 4 + categories.size * 1.2

  if (tags.length >= 5) score += 1

  return Math.min(10, Math.round(score * 10) / 10)
}

function calculateResearchDepthDimension(ingredient: Ingredient): number {
  const tags = ingredient.efficacyTags || []

  const strongEvidenceCount = tags.filter(tag =>
    EFFICACY_TAG_DETAILS[tag]?.evidenceLevel === 'strong'
  ).length

  const moderateEvidenceCount = tags.filter(tag =>
    EFFICACY_TAG_DETAILS[tag]?.evidenceLevel === 'moderate'
  ).length

  const score = 4 + strongEvidenceCount * 1.2 + moderateEvidenceCount * 0.8

  return Math.min(10, Math.round(score * 10) / 10)
}

function generateDimensionDetails(ingredient: Ingredient, dimensionId: string, t: (k: string) => string): string[] {
  const details: string[] = []

  switch (dimensionId) {
    case 'efficacy':
      details.push(t('ai.ingredient.details.tagCount', { count: ingredient.efficacyTags?.length || 0 }))
      if (ingredient.efficacyTags && ingredient.efficacyTags.length > 0) {
        details.push(`${t('ai.ingredient.details.mainEfficacy')}: ${ingredient.efficacyTags.slice(0, 3).join('、')}`)
      }
      break
    case 'safety':
      details.push(t('ai.ingredient.details.precautionCount', { count: ingredient.precautions?.length || 0 }))
      if (ingredient.amount > 30) {
        details.push(t('ai.ingredient.details.highDosage'))
      }
      break
    case 'bioavailability':
      details.push(`${t('ai.ingredient.details.ingredientType')}: ${ingredient.source === SourceEnum.TCM ? t('ai.ingredient.details.typeTCM') : ingredient.source === SourceEnum.PEPTIDE ? t('ai.ingredient.details.typePeptide') : t('ai.ingredient.details.typeExcipient')}`)
      break
    case 'stability':
      details.push(`${t('ai.ingredient.details.stabilityBase')}: ${ingredient.source === SourceEnum.EXCIPIENT ? t('ai.ingredient.details.excellent') : t('ai.ingredient.details.good')}`)
      break
    case 'versatility': {
      const categories = new Set(
        (ingredient.efficacyTags || []).map(tag => EFFICACY_TAG_DETAILS[tag]?.category).filter(Boolean)
      )
      details.push(t('ai.ingredient.details.coverage', { count: categories.size }))
      break
    }
    case 'researchDepth': {
      const strongCount = (ingredient.efficacyTags || []).filter(tag =>
        EFFICACY_TAG_DETAILS[tag]?.evidenceLevel === 'strong'
      ).length
      details.push(t('ai.ingredient.details.strongEvidence', { count: strongCount }))
      break
    }
  }

  return details
}

function generateRecommendations(ingredient: Ingredient, dimensions: AnalysisDimension[], t: (k: string) => string): string[] {
  const recommendations: string[] = []

  const weakDimensions = dimensions.filter(dim => dim.score < 6)
  weakDimensions.forEach(dim => {
    switch (dim.id) {
      case 'efficacy':
        recommendations.push(t('ai.ingredient.rec.efficacy'))
        break
      case 'safety':
        recommendations.push(t('ai.ingredient.rec.safety'))
        break
      case 'bioavailability':
        recommendations.push(t('ai.ingredient.rec.bioavailability'))
        break
      default:
        recommendations.push(t('ai.ingredient.rec.generic', { label: dim.label }))
    }
  })

  if (recommendations.length === 0) {
    recommendations.push(t('ai.ingredient.rec.excellent'))
  }

  return recommendations
}

// ==================== 对比分析 ====================

export function compareIngredients(ingA: Ingredient, ingB: Ingredient, t: (k: string) => string): ComparisonResult {
  const profileA = generateIngredientProfile(ingA, t)
  const profileB = generateIngredientProfile(ingB, t)

  const commonTags = (ingA.efficacyTags || []).filter(tag =>
    (ingB.efficacyTags || []).includes(tag)
  )

  const similarities: string[] = [
    `${t('ai.ingredient.compare.commonEfficacy')}: ${commonTags.length > 0 ? commonTags.join('、') : t('ai.ingredient.compare.noCommon')}`,
    ingA.source === ingB.source ? t('ai.ingredient.compare.sameSource') : '',
    Math.abs(ingA.amount - ingB.amount) < 5 ? t('ai.ingredient.compare.similarDosage') : ''
  ].filter(Boolean)

  const differences = [
    { aspect: t('ai.ingredient.compare.overallScore'), valueA: `${profileA.overallScore}`, valueB: `${profileB.overallScore}` },
    { aspect: t('ai.ingredient.compare.tagCount'), valueA: `${ingA.efficacyTags?.length || 0}`, valueB: `${ingB.efficacyTags?.length || 0}` },
    { aspect: t('ai.ingredient.compare.dosage'), valueA: `${ingA.amount}${ingA.unit}`, valueB: `${ingB.amount}${ingB.unit}` },
    { aspect: t('ai.ingredient.compare.riskLevel'), valueA: getRiskLabel(profileA.riskLevel, t), valueB: getRiskLabel(profileB.riskLevel, t) }
  ]

  const synergyPotential = calculateSynergyPotential(ingA, ingB)

  const recommendation = generateComparisonRecommendation(profileA, profileB, synergyPotential, t)

  return {
    ingredientA: profileA,
    ingredientB: profileB,
    similarities,
    differences,
    synergyPotential,
    recommendation
  }
}

function getRiskLabel(level: string, t: (k: string) => string): string {
  const labels: Record<string, string> = {
    low: t('ai.ingredient.risk.low'),
    medium: t('ai.ingredient.risk.medium'),
    high: t('ai.ingredient.risk.high'),
    critical: t('ai.ingredient.risk.critical')
  }
  return labels[level] || level
}

function calculateSynergyPotential(ingA: Ingredient, ingB: Ingredient): number {
  const commonTags = (ingA.efficacyTags || []).filter(tag =>
    (ingB.efficacyTags || []).includes(tag)
  )

  let potential = 50 + commonTags.length * 10

  if (ingA.source !== ingB.source) {
    potential += 15
  }

  const allTags = [...(ingA.efficacyTags || []), ...(ingB.efficacyTags || [])]
  const uniqueCategories = new Set(allTags.map(tag => EFFICACY_TAG_DETAILS[tag]?.category).filter(Boolean))
  potential += uniqueCategories.size * 3

  return Math.min(100, Math.round(potential))
}

function generateComparisonRecommendation(
  profileA: IngredientProfile,
  profileB: IngredientProfile,
  synergy: number,
  t: (k: string) => string
): string {
  if (synergy >= 75) {
    return t('ai.ingredient.synergy.high', { synergy })
  } else if (synergy >= 60) {
    return t('ai.ingredient.synergy.medium', { synergy })
  } else {
    return t('ai.ingredient.synergy.low', { synergy })
  }
}

// ==================== 智能推荐 ====================

export function recommendComplementaryIngredients(
  currentIngredients: Ingredient[],
  targetEfficacies?: EfficacyTag[],
  t: (k: string) => string = (k) => k
): RecommendedIngredient[] {
  const currentTags = currentIngredients.flatMap(ing => ing.efficacyTags || [])
  const missingTags = targetEfficacies?.filter(tag => !currentTags.includes(tag)) ||
    (Object.keys(EFFICACY_TAG_DETAILS) as EfficacyTag[]).filter(tag => !currentTags.includes(tag))

  const CANDIDATE_DB: RecommendedIngredient[] = [
    {
      name: t('ai.ingredient.candidate.goji.name'),
      source: SourceEnum.TCM,
      efficacyTags: ['抗氧化', '延缓衰老', '护肝', '增强免疫'],
      synergyScore: 85,
      rationale: t('ai.ingredient.candidate.goji.rationale'),
      dosage: { min: 9, max: 20, optimal: 15 },
      confidence: 'high'
    },
    {
      name: t('ai.ingredient.candidate.poria.name'),
      source: SourceEnum.PEPTIDE,
      efficacyTags: ['增强免疫', '健脾益胃', '抗疲劳', '安神'],
      synergyScore: 88,
      rationale: t('ai.ingredient.candidate.poria.rationale'),
      dosage: { min: 5, max: 15, optimal: 10 },
      confidence: 'high'
    },
    {
      name: t('ai.ingredient.candidate.grapeseed.name'),
      source: SourceEnum.PEPTIDE,
      efficacyTags: ['抗氧化', '保护心血管', '美容养颜', '抗炎'],
      synergyScore: 82,
      rationale: t('ai.ingredient.candidate.grapeseed.rationale'),
      dosage: { min: 2, max: 8, optimal: 5 },
      confidence: 'high'
    },
    {
      name: t('ai.ingredient.candidate.jujube.name'),
      source: SourceEnum.TCM,
      efficacyTags: ['补气养血', '健脾益胃', '改善睡眠', '美容养颜'],
      synergyScore: 80,
      rationale: t('ai.ingredient.candidate.jujube.rationale'),
      dosage: { min: 10, max: 25, optimal: 15 },
      confidence: 'high'
    },
    {
      name: t('ai.ingredient.candidate.curcumin.name'),
      source: SourceEnum.PEPTIDE,
      efficacyTags: ['抗炎', '抗氧化', '保护心血管', '护肝'],
      synergyScore: 86,
      rationale: t('ai.ingredient.candidate.curcumin.rationale'),
      dosage: { min: 1, max: 5, optimal: 3 },
      confidence: 'high'
    }
  ]

  const recommendations = CANDIDATE_DB
    .map(candidate => {
      const matchingTags = candidate.efficacyTags.filter(tag =>
        missingTags.includes(tag as EfficacyTag)
      )
      const adjustedScore = candidate.synergyScore + matchingTags.length * 5

      return {
        ...candidate,
        synergyScore: Math.min(100, adjustedScore),
        rationale: matchingTags.length > 0
          ? `${candidate.rationale}${t('ai.ingredient.candidate.supplement', { tags: matchingTags.join('、') })}`
          : candidate.rationale
      }
    })
    .sort((a, b) => b.synergyScore - a.synergyScore)
    .slice(0, 5)

  return recommendations
}

// ==================== 导出Hook ====================

export function useIngredientDeepAnalysis() {
  const { t } = useTranslation()
  const [selectedIngredient, setSelectedIngredient] = useState<Ingredient | null>(null)
  const [compareMode, setCompareMode] = useState(false)
  const [compareTarget, setCompareTarget] = useState<Ingredient | null>(null)

  const getProfile = useCallback((ingredient: Ingredient) => {
    return generateIngredientProfile(ingredient, t)
  }, [t])

  const compare = useCallback((ingA: Ingredient, ingB: Ingredient) => {
    return compareIngredients(ingA, ingB, t)
  }, [t])

  const getRecommendations = useCallback((
    ingredients: Ingredient[],
    targets?: EfficacyTag[]
  ) => {
    return recommendComplementaryIngredients(ingredients, targets, t)
  }, [t])

  return {
    selectedIngredient,
    setSelectedIngredient,
    compareMode,
    setCompareMode,
    compareTarget,
    setCompareTarget,
    getProfile,
    compare,
    getRecommendations
  }
}
