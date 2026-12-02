/**
 * ReportVersions.tsx - 报告版本列表 + 两版本差异对比
 *
 * 基于 useReportGenerator 的 createVersion / compareVersions（章节指纹快照）：
 * - 列出全部版本（版本号 / 时间 / 变更说明）
 * - 选择两个版本后展示「新增 / 移除 / 修改」章节差异与摘要
 *
 * 诚实化：仅呈现真实记录的章节指纹差异，不做任何推测性内容重建。
 */

import React, { useState, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { GitCompare, History, ChevronDown, ChevronUp, AlertCircle } from 'lucide-react'
import { logger } from '@/utils/safeLogger'

export interface ReportVersionSummary {
  version: number
  timestamp: Date | string
  changes: string
  author: string
  hash: string
}

export interface VersionDiffSummary {
  version1: number
  version2: number
  addedSections: string[]
  removedSections: string[]
  modifiedSections: { section: string; changes: string[] }[]
  summary: string
}

export interface ReportVersionsProps {
  versions: ReportVersionSummary[]
  currentVersion: number
  compareVersions: (v1: number, v2: number) => VersionDiffSummary | null
}

function formatTime(ts: Date | string): string {
  const d = typeof ts === 'string' ? new Date(ts) : ts
  return Number.isNaN(d.getTime()) ? '-' : d.toLocaleString('zh-CN')
}

export const ReportVersions: React.FC<ReportVersionsProps> = ({
  versions,
  currentVersion,
  compareVersions,
}) => {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)
  const [left, setLeft] = useState<number | null>(null)
  const [right, setRight] = useState<number | null>(null)
  const [diff, setDiff] = useState<VersionDiffSummary | null>(null)

  // 版本按新→旧排列，便于先看到最新
  const sorted = useMemo(
    () => [...versions].sort((a, b) => b.version - a.version),
    [versions],
  )

  const handleCompare = () => {
    if (left == null || right == null || left === right) {
      setDiff(null)
      return
    }
    const result = compareVersions(left, right)
    setDiff(result)
    if (!result) logger.warn('[ReportVersions] 差异对比返回空（版本缺失）')
  }

  if (versions.length === 0) {
    return (
      <div className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 p-4 text-sm text-neutral-600 dark:text-neutral-300">
        <div className="flex items-center gap-2 mb-1">
          <History className="w-4 h-4 text-neutral-500" aria-hidden="true" />
          <span className="font-medium">{t('ai.report.professional.versions.title')}</span>
        </div>
        <p className="text-neutral-500 dark:text-neutral-400">
          {t('ai.report.professional.versions.empty')}
        </p>
      </div>
    )
  }

  return (
    <div className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800">
      <button
        type="button"
        onClick={() => setExpanded(e => !e)}
        className="w-full flex items-center gap-2 px-4 py-3 text-left"
        aria-expanded={expanded}
      >
        <History className="w-4 h-4 text-secondary-600 dark:text-secondary-300" aria-hidden="true" />
        <span className="font-medium text-neutral-800 dark:text-neutral-100 flex-1">
          {t('ai.report.professional.versions.title')}
          <span className="ml-2 text-xs text-neutral-500 dark:text-neutral-400">
            {t('ai.report.professional.versions.count', { count: versions.length })}
          </span>
        </span>
        {expanded
          ? <ChevronUp className="w-4 h-4 text-neutral-500" aria-hidden="true" />
          : <ChevronDown className="w-4 h-4 text-neutral-500" aria-hidden="true" />}
      </button>

      {expanded && (
        <div className="px-4 pb-4 space-y-3">
          <ul className="space-y-1 max-h-56 overflow-y-auto">
            {sorted.map(v => (
              <li
                key={v.version}
                className="flex items-start gap-2 px-3 py-2 rounded-md bg-neutral-50 dark:bg-neutral-900 text-sm"
              >
                <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-secondary-100 dark:bg-secondary-900 text-secondary-800 dark:text-secondary-200 shrink-0">
                  v{v.version}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-neutral-800 dark:text-neutral-100 truncate">{v.changes || '-'}</p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    {formatTime(v.timestamp)}
                    {v.version === currentVersion && (
                      <span className="ml-2 text-secondary-600 dark:text-secondary-300">
                        {t('ai.report.professional.versions.current')}
                      </span>
                    )}
                  </p>
                </div>
              </li>
            ))}
          </ul>

          {/* 两版本对比选择器 */}
          {versions.length >= 2 && (
            <div className="space-y-2 pt-2 border-t border-neutral-200 dark:border-neutral-700">
              <div className="flex items-center gap-2 text-sm">
                <GitCompare className="w-4 h-4 text-neutral-500" aria-hidden="true" />
                <span className="text-neutral-700 dark:text-neutral-200">
                  {t('ai.report.professional.versions.compare')}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={left ?? ''}
                  onChange={e => { setLeft(e.target.value ? Number(e.target.value) : null); setDiff(null) }}
                  className="px-2 py-1.5 rounded border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-sm text-neutral-800 dark:text-neutral-100"
                  aria-label={t('ai.report.professional.versions.from')}
                >
                  <option value="">{t('ai.report.professional.versions.from')}</option>
                  {sorted.map(v => (
                    <option key={v.version} value={v.version}>v{v.version}</option>
                  ))}
                </select>
                <span className="text-neutral-500">→</span>
                <select
                  value={right ?? ''}
                  onChange={e => { setRight(e.target.value ? Number(e.target.value) : null); setDiff(null) }}
                  className="px-2 py-1.5 rounded border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-sm text-neutral-800 dark:text-neutral-100"
                  aria-label={t('ai.report.professional.versions.to')}
                >
                  <option value="">{t('ai.report.professional.versions.to')}</option>
                  {sorted.map(v => (
                    <option key={v.version} value={v.version}>v{v.version}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleCompare}
                  disabled={left == null || right == null || left === right}
                  className="px-3 py-1.5 rounded bg-secondary-600 hover:bg-secondary-700 disabled:opacity-50 text-white text-sm transition-colors"
                >
                  {t('ai.report.professional.versions.compareBtn')}
                </button>
              </div>

              {diff && (
                <div className="mt-2 rounded-md border border-neutral-200 dark:border-neutral-700 p-3 text-sm space-y-2">
                  <p className="text-neutral-700 dark:text-neutral-200">{diff.summary}</p>
                  {diff.addedSections.length > 0 && (
                    <p className="text-success-700 dark:text-success-300">
                      + {t('ai.report.professional.versions.added')}：{diff.addedSections.join('、')}
                    </p>
                  )}
                  {diff.removedSections.length > 0 && (
                    <p className="text-error-700 dark:text-error-300">
                      − {t('ai.report.professional.versions.removed')}：{diff.removedSections.join('、')}
                    </p>
                  )}
                  {diff.modifiedSections.length > 0 && (
                    <p className="text-warning-700 dark:text-warning-300">
                      ~ {t('ai.report.professional.versions.modified')}：
                      {diff.modifiedSections.map(m => m.section).join('、')}
                    </p>
                  )}
                  {diff.addedSections.length === 0 && diff.removedSections.length === 0 && diff.modifiedSections.length === 0 && (
                    <p className="flex items-center gap-1 text-neutral-500 dark:text-neutral-400">
                      <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      {t('ai.report.professional.versions.noDiff')}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default ReportVersions
