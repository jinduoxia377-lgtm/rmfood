/**
 * 安全检查「最终是否通过」的唯一真值来源（single source of truth）
 *
 * 历史缺陷：后端 `safety_checker.check()` 计算顶层 `passed` 时漏掉了
 * `pregnancy_safety` / `peptide_safety`，于是「含孕妇慎用成分（桃仁、红花等）」
 * 的配方会返回 `passed: true` 且 `summary: "配方通过安全合规检查"`，但
 * `checks.pregnancy_safety.passed` 明明是 `false` —— 前端因此显示"通过"，
 * 与合规率 83% 自相矛盾。
 *
 * 后端已把 `passed` 改为 6 个检查项的逻辑与；前端仍保留这层兜底，
 * 这样即使后端尚未重载（旧进程仍在跑），界面也不会再出现"通过"误报。
 *
 * 口径（最保守）：
 * - 顶层 `passed` 必须为 `true`；
 * - 且 6 个检查类别必须逐项 `passed === true`（字段缺失一律按未通过）。
 */
import type { SafetyCheckResult } from '@/types'

/** 后端 `checks` 的 6 个检查类别（顺序即界面展示顺序） */
export const SAFETY_CHECK_CATEGORIES = [
  'food_homology',
  'contraindications',
  'allergens',
  'pregnancy_safety',
  'toxicity',
  'peptide_safety',
] as const

/** 安全检查类别数量（合规率分母） */
export const TOTAL_SAFETY_CHECKS = SAFETY_CHECK_CATEGORIES.length

/**
 * 检查类别 → i18n 文案 key（「未通过检查项」区块与报告共用）。
 *
 * 键名保持与后端 `checks` 的类别键一致；未知类别回退显示原始键名。
 */
export const SAFETY_CHECK_LABEL_KEYS: Record<string, string> = {
  food_homology: 'ai.safety.blockingChecks.labels.foodHomology',
  contraindications: 'ai.safety.blockingChecks.labels.contraindications',
  allergens: 'ai.safety.blockingChecks.labels.allergens',
  pregnancy_safety: 'ai.safety.blockingChecks.labels.pregnancySafety',
  toxicity: 'ai.safety.blockingChecks.labels.toxicity',
  peptide_safety: 'ai.safety.blockingChecks.labels.peptideSafety',
}

/**
 * 判定一次安全检查是否真正通过。
 *
 * 顶层 `passed` 与逐项 `checks` 必须同时为真；两者不一致时以"未通过"为准，
 * 避免后端漏算某个检查项时界面误报"通过"。
 */
export function isSafetyPassed(
  result: SafetyCheckResult | null | undefined,
): boolean {
  if (!result || result.passed !== true) return false

  const checks = result.checks as
    | Record<string, { passed?: boolean } | undefined>
    | undefined
  if (!checks) return false

  return SAFETY_CHECK_CATEGORIES.every(
    (category) => checks[category]?.passed === true,
  )
}

/**
 * 返回未通过的检查类别（顺序同 SAFETY_CHECK_CATEGORIES）。
 *
 * 用途：当后端未返回 `errors`（旧进程仍在跑）而结论又是不通过时，界面用它兜底
 * 展示「未通过检查项」，杜绝"0 个错误 + 判不通过"的自相矛盾。
 */
export function getFailedSafetyChecks(
  result: SafetyCheckResult | null | undefined,
): string[] {
  const checks = result?.checks as
    | Record<string, { passed?: boolean } | undefined>
    | undefined
  if (!checks) return []

  return SAFETY_CHECK_CATEGORIES.filter(
    (category) => checks[category]?.passed !== true,
  )
}
