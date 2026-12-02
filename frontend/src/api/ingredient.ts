/**
 * Ingredient Analysis API Client
 * 对接 /ingredients/* 端点（axios baseURL 已含 /api/v1，路径不带前缀）
 */
import api from './client'

export interface IngredientItem {
  name: string
  additive?: string
}

export interface AnalyzeRequest {
  ingredient_text: string
  ingredients?: IngredientItem[]
  nutrition?: Record<string, number>
  serving_size?: string
}

export interface AdditiveInfo {
  eCode: string
  name: string
  function: string
  risk: 'low' | 'medium' | 'high'
  maxUsage?: string
  carcinogen?: boolean
  allergen?: boolean
  phenylketonuria?: boolean
}

export interface AnalysisResult {
  timestamp: string
  ingredientText: string
  ingredients: string[]
  nutriScore: number
  nutriGrade: { grade: string; color: string; label: string }
  novaResult: { group: number; label: string; description: string }
  additives: AdditiveInfo[]
  allergens: Array<{ name: string; level: string }>
  herbalIngredients: Array<{ name: string; tcmProperty: string }>
  nutritionTable: Array<{ nutrient: string; value: number; unit: string }>
  suggestions: Array<{ type: string; message: string }>
  overallScore: number
  overallGrade: { grade: string; color: string; label: string }
  riskLevel: 'low' | 'medium' | 'high'
  riskMessages: string[]
  servingSize: string
}

export interface FoodHomologyItem {
  name: string
  property: string
  category: string
  effect: string
}

/** TCMHerb 药学成分明细（成分库浏览模块） */
export interface IngredientLibraryItem {
  id: string
  name: string
  nameCn: string
  pinyin: string
  latin: string
  category: string
  description: string
  properties: Array<{ name: string; value: string; unit: string }>
  ob_percent: number | null
  dl_value: number | null
  is_food_homology: boolean
  compounds: any[]
  targets: any[]
  diseases: any[]
}

/** 成分库统计（stats 端点） */
export interface IngredientLibraryStats {
  total: number
  food_homology_count: number
  categories: Array<{ category: string; count: number }>
}

export const ingredientApi = {
  analyze: (data: AnalyzeRequest) => api.post<AnalysisResult>('/ingredients/analyze', data),

  batchAnalyze: (data: { items: AnalyzeRequest[] }) =>
    api.post<Array<AnalysisResult>>('/ingredients/batch-analyze', data),

  getAdditives: () =>
    api.get<{ success: boolean; data: AdditiveInfo[]; total: number }>('/ingredients/additives'),

  getFoodHomology: () =>
    api.get<{ success: boolean; data: FoodHomologyItem[]; total: number }>('/ingredients/food-homology'),

  getHealthScore: (score: number) =>
    api.get(`/ingredients/health-score/${score}`),

  /** 成分库列表（走 TCMHerb，支持搜索/分类/药食同源筛选/分页） */
  getIngredients: (params?: {
    page?: number
    page_size?: number
    search?: string
    category?: string
    is_food_homology?: boolean
  }) =>
    api.get<{ success: boolean; data: { items: IngredientLibraryItem[]; total: number; page: number; page_size: number } }>(
      '/ingredients',
      { params },
    ),

  /** 成分库统计（总数/药食同源数/分类分布，供筛选下拉） */
  getIngredientStats: () =>
    api.get<{ success: boolean; data: IngredientLibraryStats }>('/ingredients/stats'),

  /** 单个成分药学明细 */
  getIngredientDetail: (id: string | number) =>
    api.get<{ success: boolean; data: IngredientLibraryItem }>(`/ingredients/${id}`),
}
