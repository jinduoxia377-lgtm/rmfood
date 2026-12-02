/**
 * 合规检查 API 客户端
 *
 * P0 修复（P1-C1）：此前全量裸 `fetch` + 硬编码 `/api/v1/compliance`，绕过全局 axios 客户端——
 * 未注入 X-CSRF-Token（POST /check/realtime|bulk、/fix 可能 403）、未接 401 刷新/403 配额事件、
 * 未显式 credentials。现收敛到全局 axios client（baseURL 已含 /api/v1，故路径省略该前缀），
 * 自动注入 CSRF、接入 401 刷新链、403 派发 ai-quota-exceeded、withCredentials 携带会话 Cookie。
 */

import api from './client'

export interface Ingredient {
  name: string;
  dosage_mg: number;
}

export interface ComplianceViolation {
  ingredient: string;
  type: 'exceeds_limit' | 'prohibited_combo' | 'child_forbidden' | 'not_in_directory';
  message: string;
  max_allowed?: number;
  actual_value?: number;
}

export interface ComplianceResult {
  score: number;
  // P2-C4 对齐：compliance 检查端点返回 non_compliant；部分公式优化端点(api/ai.ts)用 violation。
  // 二者同义（都表示「不合规」），前端消费处用 else 分支兜底，故联合类型兼容两者。
  status: 'compliant' | 'warning' | 'non_compliant' | 'violation';
  violations: ComplianceViolation[];
  warnings: string[];
  suggestions: string[];
}

export interface RealtimeFeedback {
  current_score: number;
  new_score: number;
  score_delta: number;
  status: string;
  new_violations: ComplianceViolation[];
  suggestions: string[];
}

export interface AutoFixResult {
  original_score: number;
  fixed_score: number;
  original_status: string;
  fixed_status: string;
  fixes: Array<{
    ingredient: string;
    old_dosage_mg: number;
    new_dosage_mg: number;
    action: string;
  }>;
  remaining_violations: ComplianceViolation[];
  fixed_ingredients: Ingredient[];
}

export const complianceApi = {
  /** 实时合规检查（配方编辑时调用） */
  realtimeCheck(
    ingredients: Ingredient[],
    options: { newIngredient?: Ingredient; population?: string } = {},
  ): Promise<{ success: boolean; data: ComplianceResult | RealtimeFeedback }> {
    return api
      .post<{ success: boolean; data: ComplianceResult | RealtimeFeedback }>('/compliance/check/realtime', {
        current_ingredients: ingredients,
        new_ingredient: options.newIngredient,
        population: options.population ?? 'adults',
      })
      .then((r) => r.data);
  },

  /** 批量合规检查 */
  bulkCheck(
    ingredients: Ingredient[],
    population = 'adults',
  ): Promise<{ success: boolean; data: ComplianceResult }> {
    return api
      .post<{ success: boolean; data: ComplianceResult }>('/compliance/check/bulk', { ingredients, population })
      .then((r) => r.data);
  },

  /** 自动修复配方 */
  autoFix(
    ingredients: Ingredient[],
    population = 'adults',
  ): Promise<{ success: boolean; data: AutoFixResult }> {
    return api
      .post<{ success: boolean; data: AutoFixResult }>('/compliance/fix', { ingredients, population })
      .then((r) => r.data);
  },

  /** 查询药食同源目录限量 */
  getLimits(): Promise<{ success: boolean; data: { limits: Record<string, number> } }> {
    return api
      .get<{ success: boolean; data: { limits: Record<string, number> } }>('/compliance/limits')
      .then((r) => r.data);
  },

  /** 查询禁忌搭配 */
  getProhibited(): Promise<{ success: boolean; data: { combinations: Array<{ pair: string[]; rule: string }> } }> {
    return api
      .get<{ success: boolean; data: { combinations: Array<{ pair: string[]; rule: string }> } }>('/compliance/prohibited')
      .then((r) => r.data);
  },

  /** 查询GB 2760食品添加剂使用标准 */
  getGB2760(): Promise<{ success: boolean; data: { source: string; additives: Array<{ name: string; max_usage: string; categories: string[] }> } }> {
    return api
      .get<{ success: boolean; data: { source: string; additives: Array<{ name: string; max_usage: string; categories: string[] }> } }>('/compliance/gb2760')
      .then((r) => r.data);
  },

  /** 查询GB 14880营养强化剂使用标准 */
  getGB14880(): Promise<{ success: boolean; data: { source: string; enrichers: Array<{ name: string; min: string; max: string; categories: string[] }> } }> {
    return api
      .get<{ success: boolean; data: { source: string; enrichers: Array<{ name: string; min: string; max: string; categories: string[] }> } }>('/compliance/gb14880')
      .then((r) => r.data);
  },

  /** 查询中国食品安全禁用品清单 */
  getGBProhibited(): Promise<{ success: boolean; data: { source: string; items: string[] } }> {
    return api
      .get<{ success: boolean; data: { source: string; items: string[] } }>('/compliance/gb-prohibited')
      .then((r) => r.data);
  },

  /** 查询食品安全国家标准目录（支持分类筛选） */
  getStandards(category?: string): Promise<{ success: boolean; data: { source: string; count: number; standards: any[] } }> {
    return api
      .get<{ success: boolean; data: { source: string; count: number; standards: any[] } }>('/compliance/standards', {
        params: category ? { category } : undefined,
      })
      .then((r) => r.data);
  },

  /** 查询药食同源目录完整信息 */
  getFoodHomology(name?: string): Promise<{ success: boolean; data: { source: string; count: number; materials: any[] } }> {
    return api
      .get<{ success: boolean; data: { source: string; count: number; materials: any[] } }>('/compliance/food-homology', {
        params: name ? { name } : undefined,
      })
      .then((r) => r.data);
  },
};

/**
 * 合规状态 Hook
 *
 * 在配方编辑时实时计算合规分数并给出反馈
 */
import { useState, useCallback } from 'react';

export function useComplianceCheck(
  ingredients: Ingredient[],
  population: 'adults' | 'children' | 'elderly' = 'adults',
) {
  const [result, setResult] = useState<ComplianceResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const check = useCallback(async () => {
    if (!ingredients.length) {
      setResult(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await complianceApi.bulkCheck(ingredients, population);
      setResult(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : '合规检查失败');
    } finally {
      setLoading(false);
    }
  }, [ingredients, population]);

  return { result, loading, error, check };
}
