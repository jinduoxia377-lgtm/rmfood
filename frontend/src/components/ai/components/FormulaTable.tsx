import { logger } from '@/utils/safeLogger'
import { useTranslation } from 'react-i18next'
import { useState, useMemo, useCallback, useRef, useEffect, memo } from 'react'
import type {
  FormulaTableData,
  Ingredient,
  EfficacyTag,
} from '@/types/ai.types'
// 导入枚举值（不仅是类型）
import { IngredientSource } from '@/types/ai.types'

import type { EfficacyTagMeta } from '@/types/efficacyTag.types'
import type { EvaluatedPrecaution } from '@/services/precautionEngine'
import { efficacyTagService } from '@/services/efficacyTagService'
import EfficacyTagList from './EfficacyTagList'

import { Badge } from '@/components/ui'
import {
  Search,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  Filter,
  Loader2,
  AlertCircle,
  Info,
  Leaf,
  Dna,
  Package,
} from 'lucide-react'

import PrecautionDetailPanel from './PrecautionDetailPanel'

type SortField = 'name' | 'amount' | 'percentage'
type SortDirection = 'asc' | 'desc'

interface SortConfig {
  field: SortField
  direction: SortDirection
}

interface FormulaTableProps {
  data: FormulaTableData
  isLoading?: boolean
}

type TagMatchStatus = 'idle' | 'loading' | 'success' | 'error'

const SOURCE_CONFIG: Record<IngredientSource, {
  label: string
  color: string
  bgColor: string
  borderColor: string
  icon: React.ReactNode
}> = {
  [IngredientSource.TCM]: {
    label: 'ai.table.source.tcm',
    color: 'text-success-600 dark:text-success-600',
    bgColor: 'bg-success-50 dark:bg-success-300/20',
    borderColor: 'border-l-success-500',
    icon: <Leaf className="w-3.5 h-3.5" />,
  },
  [IngredientSource.PEPTIDE]: {
    label: 'ai.table.source.peptide',
    color: 'text-primary-700 dark:text-primary-700',
    bgColor: 'bg-primary-50 dark:bg-primary-300/20',
    borderColor: 'border-l-primary-500',
    icon: <Dna className="w-3.5 h-3.5" />,
  },
  [IngredientSource.EXCIPIENT]: {
    label: 'ai.table.source.excipient',
    color: 'text-neutral-600 dark:text-neutral-400',
    bgColor: 'bg-neutral-50 dark:bg-neutral-800/50',
    borderColor: 'border-l-slate-400',
    icon: <Package className="w-3.5 h-3.5" />,
  },
}

const SEVERITY_CONFIG: Record<string, { color: string; label: string }> = {
  low: { color: 'text-info-600 bg-info-50 dark:bg-info-300/25', label: 'ai.table.severity.low' },
  medium: { color: 'text-warning-600 bg-warning-50 dark:bg-warning-300/25', label: 'ai.table.severity.medium' },
  high: { color: 'text-danger-600 bg-danger-50 dark:bg-danger-300/25', label: 'ai.table.severity.high' },
}

function useDebounce<T>(value: T, delay: number): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value)

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedValue(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])

  return debouncedValue
}

const IngredientRow = memo(({
  ingredient,
  index,
  isHovered,
  onMouseEnter,
  onMouseLeave,
  onKeyDown,
  isExpanded,
  onToggleExpand,
  searchQuery,
  matchedTags,
  tagMetaCache,
  tagMatchStatus,
  matchError,
}: {
  ingredient: Ingredient
  index: number
  isHovered: boolean
  onMouseEnter: () => void
  onMouseLeave: () => void
  onKeyDown: (e: React.KeyboardEvent) => void
  isExpanded: boolean
  onToggleExpand: () => void
  searchQuery: string
  matchedTags?: Map<string, EfficacyTag[]>
  tagMetaCache?: Map<EfficacyTag, EfficacyTagMeta>
  tagMatchStatus?: TagMatchStatus
  matchError?: string | null
}) => {
  const sourceConfig = SOURCE_CONFIG[ingredient.source]
  const rowRef = useRef<HTMLTableRowElement>(null)
  const { t } = useTranslation()

  const highlightText = (text: string): (string | React.ReactElement)[] => {
    if (!searchQuery || !text) return [text]

    const regex = new RegExp(`(${searchQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi')
    const parts = text.split(regex)

    return parts.map((part, i) =>
      regex.test(part) ? (
        <mark key={i} className="bg-warning-200 dark:bg-warning-600/40 px-0.5 rounded">
          {part}
        </mark>
      ) : (
        part
      ),
    )
  }

  return (
    <>
      <tr
        ref={rowRef}
        className={`
          group relative border-b border-neutral-100 dark:border-neutral-700/50
          transition-all duration-150 ease-in-out
          ${index % 2 === 0 ? 'bg-white dark:bg-neutral-900/30' : 'bg-neutral-50/50 dark:bg-neutral-800/20'}
          ${isHovered ? 'bg-secondary-50/50 dark:bg-secondary-300/15 shadow-sm' : ''}
          ${sourceConfig.borderColor} border-l-4
          focus:outline-none focus:ring-2 focus:ring-primary-500/50 focus:z-10
        `}
        tabIndex={0}
        aria-label={`${t('ai.table.ingredientAria')} ${ingredient.name}`}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        onFocus={onMouseEnter}
        onBlur={onMouseLeave}
        onKeyDown={onKeyDown}
      >
        <td className="px-4 py-3">
          <div className="flex flex-col gap-0.5">
            <span className="font-medium text-neutral-900 dark:text-neutral-100 text-sm">
              {highlightText(ingredient.name)}
            </span>
            {ingredient.latinName && (
              <span className="text-xs text-neutral-500 dark:text-neutral-400 italic">
                {highlightText(ingredient.latinName)}
              </span>
            )}
          </div>
        </td>

        <td className="px-4 py-3">
          <div className="flex flex-col gap-0.5">
            <span className="font-mono text-sm text-neutral-700 dark:text-neutral-300">
              {ingredient.amount}{ingredient.unit}
            </span>
            <span className="text-xs text-neutral-500 dark:text-neutral-400">
              ({(ingredient.percentage ?? 0).toFixed(1)}%)
            </span>
          </div>
        </td>

        <td className="px-4 py-3">
          <div className="flex flex-wrap gap-1 max-w-[200px]">
            {tagMatchStatus === 'loading' && (
              <div className="flex gap-1">
                <div className="h-5 bg-neutral-200 dark:bg-neutral-700 rounded-full w-14 animate-pulse" />
                <div className="h-5 bg-neutral-200 dark:bg-neutral-700 rounded-full w-16 animate-pulse" />
              </div>
            )}

            {tagMatchStatus === 'error' && matchError && (
              <span
                className="inline-flex items-center px-2 py-1 text-xs rounded-full bg-error-50 dark:bg-error-300/20 text-error-600 dark:text-error-600 border border-error-200 dark:border-error-800"
                title={`${t('ai.table.matchFailed')}: ${matchError}`}
              >
                ⚠️ {t('ai.table.matchFailed')}
              </span>
            )}

            {tagMatchStatus === 'success' && matchedTags && (() => {
              const tags = matchedTags.get(ingredient.name) || []
              if (tags.length === 0) {
                return <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">—</span>
              }
              return (
                <EfficacyTagList
                  tags={tags}
                  metas={tagMetaCache}
                  maxVisible={3}
                  size="small"
                />
              )
            })()}

            {(tagMatchStatus === 'idle' || !matchedTags) && (ingredient.efficacyTags ?? []).length > 0 && (
              (ingredient.efficacyTags ?? []).map((tag) => (
                <Badge key={tag} variant="neutral" className="text-xs px-2 py-0.5">
                  {tag}
                </Badge>
              ))
            )}

            {(tagMatchStatus === 'idle' || !matchedTags) && (ingredient.efficacyTags ?? []).length === 0 && tagMatchStatus !== 'loading' && (
              <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">—</span>
            )}
          </div>
        </td>

        <td className="px-4 py-3">
          <div className="max-w-[180px] space-y-1">
            {(ingredient.precautions ?? []).slice(0, 2).map((precaution, idx) => (
              <div
                key={idx}
                className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full ${SEVERITY_CONFIG[precaution.severity]?.color || ''}`}
              >
                {precaution.severity === 'high' && <AlertCircle className="w-3 h-3" />}
                {precaution.content.length > 15 ? `${precaution.content.slice(0, 15)}...` : precaution.content}
              </div>
            ))}
            {(ingredient.precautions ?? []).length > 2 && (
              <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">+{(ingredient.precautions ?? []).length - 2}</span>
            )}
          </div>
        </td>

        <td className="px-4 py-3">
          <Badge
            className={`${sourceConfig.color} ${sourceConfig.bgColor} border-current gap-1`}
          >
            {sourceConfig.icon}
            {t(sourceConfig.label)}
          </Badge>
        </td>

        <td className="px-4 py-3 w-12">
          <button
            onClick={(e) => {
              e.stopPropagation()
              onToggleExpand()
            }}
            className="p-1 rounded hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
            aria-label={isExpanded ? t('ai.table.collapseDetail') : t('ai.table.expandDetail')}
            aria-expanded={isExpanded}
          >
            <Info className={`w-4 h-4 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
          </button>
        </td>
      </tr>

      {isExpanded && (
        <tr className="bg-secondary-50/30 dark:bg-secondary-300/10">
          <td colSpan={6} className="px-6 py-4">
            <IngredientDetail ingredient={ingredient} />
          </td>
        </tr>
      )}
    </>
  )
})

IngredientRow.displayName = 'IngredientRow'

const IngredientDetail = memo(({ ingredient }: { ingredient: Ingredient }) => {
  const { t } = useTranslation()
  return (
  <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
    <div className="space-y-2">
      <h4 className="font-semibold text-neutral-700 dark:text-neutral-300 flex items-center gap-2">
        <Leaf className="w-4 h-4" /> {t('ai.table.detail.pharmacology')}
      </h4>
      <p className="text-neutral-600 dark:text-neutral-400 leading-relaxed">
        {t('ai.table.detail.pharmacologyDesc', { name: ingredient.name, tags: (ingredient.efficacyTags ?? []).join('、'), role: t((ingredient.percentage ?? 0) > 10 ? 'ai.table.detail.rolePrimary' : 'ai.table.detail.roleSecondary') })}
      </p>
    </div>

    <div className="space-y-2">
      <h4 className="font-semibold text-neutral-700 dark:text-neutral-300 flex items-center gap-2">
        <Package className="w-4 h-4" /> {t('ai.table.detail.recommendedAmount')}
      </h4>
      <p className="text-neutral-600 dark:text-neutral-400 font-mono">
        {(ingredient.amount * 0.8).toFixed(0)}-{(ingredient.amount * 1.2).toFixed(0)}{ingredient.unit}
        <span className="block text-xs mt-1 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('ai.table.detail.safeRange')}</span>
      </p>
    </div>

    <div className="space-y-2">
      <h4 className="font-semibold text-neutral-700 dark:text-neutral-300 flex items-center gap-2">
        <AlertCircle className="w-4 h-4" /> {t('ai.table.detail.precautionsTitle')}
      </h4>
      <ul className="space-y-1 text-neutral-600 dark:text-neutral-400">
        {(ingredient.precautions ?? []).map((p, i) => (
          <li key={i} className="flex items-start gap-1">
            <span className={`mt-1.5 w-1.5 h-1.5 rounded-full ${
              p.severity === 'high' ? 'bg-danger-500' :
              p.severity === 'medium' ? 'bg-warning-500' : 'bg-info-500'
            }`} />
            {p.content}
          </li>
        ))}
      </ul>
    </div>

    <div className="space-y-2">
      <h4 className="font-semibold text-neutral-700 dark:text-neutral-300 flex items-center gap-2">
        <Dna className="w-4 h-4" /> {t('ai.table.detail.referencesTitle')}
      </h4>
      <p className="text-neutral-600 dark:text-neutral-400 text-xs leading-relaxed">
        {t('ai.table.detail.referencesNote')}
        {ingredient.source === IngredientSource.TCM && ` ${t('ai.table.detail.tcmReference')}`}
        {ingredient.source === IngredientSource.PEPTIDE && ` ${t('ai.table.detail.peptideReference')}`}
      </p>
    </div>
  </div>
  )
})

IngredientDetail.displayName = 'IngredientDetail'

const TableSkeleton = memo(() => (
  <tbody>
    {Array.from({ length: 8 }).map((_, i) => (
      <tr key={i} className="border-b border-neutral-100 dark:border-neutral-700/50 animate-pulse">
        <td className="px-4 py-3">
          <div className="h-4 bg-neutral-200 dark:bg-neutral-700 rounded w-3/4 mb-1" />
          <div className="h-3 bg-neutral-200 dark:bg-neutral-700 rounded w-1/2" />
        </td>
        <td className="px-4 py-3">
          <div className="h-4 bg-neutral-200 dark:bg-neutral-700 rounded w-16 mb-1" />
          <div className="h-3 bg-neutral-200 dark:bg-neutral-700 rounded w-12" />
        </td>
        <td className="px-4 py-3">
          <div className="flex gap-1">
            <div className="h-5 bg-neutral-200 dark:bg-neutral-700 rounded-full w-14" />
            <div className="h-5 bg-neutral-200 dark:bg-neutral-700 rounded-full w-16" />
          </div>
        </td>
        <td className="px-4 py-3">
          <div className="h-5 bg-neutral-200 dark:bg-neutral-700 rounded-full w-24" />
        </td>
        <td className="px-4 py-3">
          <div className="h-5 bg-neutral-200 dark:bg-neutral-700 rounded-full w-16" />
        </td>
        <td className="px-4 py-3">
          <div className="h-4 bg-neutral-200 dark:bg-neutral-700 rounded w-4" />
        </td>
      </tr>
    ))}
  </tbody>
))

TableSkeleton.displayName = 'TableSkeleton'

export function FormulaTable({ data, isLoading = false }: FormulaTableProps) {
  const { t } = useTranslation()
  const isDev = process.env.NODE_ENV === 'development'

  const [tagMatchStatus, setTagMatchStatus] = useState<TagMatchStatus>('idle')
  const [matchedTagMap, setMatchedTagMap] = useState<Map<string, EfficacyTag[]>>(new Map())
  const [tagMetaCache, setTagMetaCache] = useState<Map<EfficacyTag, EfficacyTagMeta>>(new Map())
  const [matchError, setMatchError] = useState<string | null>(null)

  useEffect(() => {
    if (!data?.ingredients || data.ingredients.length === 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTagMatchStatus('idle')
       
      setMatchedTagMap(new Map())
      return
    }

    setTagMatchStatus('loading')
    setMatchError(null)

    const timer = setTimeout(() => {
      try {
        const ingredientNames = data.ingredients.map((ing) => ({ name: ing.name || t('ai.table.unknownIngredient') }))
        const tagMap = efficacyTagService.batchMatchTags(ingredientNames)
        const metaCache = new Map<EfficacyTag, EfficacyTagMeta>()

        tagMap.forEach((tags) => {
          tags.forEach((tag) => {
            if (!metaCache.has(tag)) {
              const meta = efficacyTagService.getTagMeta(tag)
              if (meta) {
                metaCache.set(tag, meta)
              }
            }
          })
        })

        setMatchedTagMap(tagMap)
        setTagMetaCache(metaCache)
        setTagMatchStatus('success')

        if (isDev) {
          logger.log('[FormulaTable] Tag matching completed:', {
            totalIngredients: data.ingredients.length,
            matchedCount: tagMap.size,
            totalTags: Array.from(tagMap.values()).reduce((sum, tags) => sum + tags.length, 0),
          })
        }
      } catch (error) {
        logger.error('[FormulaTable] Tag matching failed:', error)
        setMatchError(error instanceof Error ? error.message : t('ai.table.matchFailed'))
        setTagMatchStatus('error')
      }
    }, 100)

    return () => clearTimeout(timer)
  }, [data?.ingredients, isDev, t])

  const enhancedData = useMemo(() => {
    if (!data) return { title: '', ingredients: [], totalAmount: 0 }

    const rawIngredients = data.ingredients || []
    const enhancedIngredients = rawIngredients.map((ing, index) => ({
      id: `ing-${index}-${ing.name || 'unknown'}`,
      name: ing.name || t('ai.table.unknownIngredient'),
      latinName: ing.latinName || '',
      amount: typeof ing.amount === 'number' ? ing.amount : 0,
      unit: ing.unit || 'g',
      percentage: typeof ing.percentage === 'number' ? ing.percentage : 0,
      efficacyTags: Array.isArray(ing.efficacyTags) ? ing.efficacyTags : [],
      precautions: Array.isArray(ing.precautions) ? ing.precautions : [],
      source: ing.source || IngredientSource.TCM,
      role: ing.role || '',
    }))

    const totalAmount = typeof data.totalAmount === 'number'
      ? data.totalAmount
      : enhancedIngredients
          .filter(ing => ing.unit === 'g')
          .reduce((sum, ing) => sum + ing.amount, 0)

    return {
      title: data.title || (data as { name?: string }).name || t('ai.table.detailTitle'),
      ingredients: enhancedIngredients,
      totalAmount,
      description: data.description || '',
      metadata: data.metadata || {},
      confidence: data.confidence || 1,
    }
  }, [data, t])

  const safeData = enhancedData
  const hasValidData = safeData && Array.isArray(safeData.ingredients) && safeData.ingredients.length > 0

  const handleClosePrecautionPanel = useCallback(() => {
    // eslint-disable-next-line react-hooks/immutability
    setPrecautionPanelVisible(false)
    // eslint-disable-next-line react-hooks/immutability
    setSelectedPrecautions([])
  }, [])

  if (isDev) {
    logger.log('[FormulaTable] Data prop received:', {
      title: safeData.title,
      ingredientsCount: safeData.ingredients?.length ?? 0,
      sources: safeData.ingredients?.map(ing => ({ name: ing.name, source: ing.source })),
      hasUndefinedSource: safeData.ingredients?.some(ing => !ing.source),
      isLoading,
    })
  }

  const [sortConfig, setSortConfig] = useState<SortConfig>({ field: 'percentage', direction: 'desc' })
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedSources, setSelectedSources] = useState<Set<IngredientSource>>(
    new Set(Object.values(IngredientSource)),
  )
  const [selectedTags, setSelectedTags] = useState<Set<EfficacyTag>>(new Set())
  const [hoveredRowId, setHoveredRowId] = useState<string | null>(null)
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null)
  const [precautionPanelVisible, setPrecautionPanelVisible] = useState(false)
  const [selectedPrecautions, setSelectedPrecautions] = useState<EvaluatedPrecaution[]>([])

  const debouncedSearch = useDebounce(searchQuery, 300)

  const prevDataRef = useRef<typeof data | null>(null)
  useEffect(() => {
    const hasDataChanged = JSON.stringify(prevDataRef.current) !== JSON.stringify(data)
    prevDataRef.current = data

    if (!hasDataChanged) return

    if (isDev) {
      logger.log('[FormulaTable] Data changed, resetting all filter states')
    }
    setSearchQuery('')
    setSelectedSources(new Set(Object.values(IngredientSource)))
    setSelectedTags(new Set())
    setSortConfig({ field: 'percentage', direction: 'desc' })
    setHoveredRowId(null)
    setExpandedRowId(null)
  }, [data, isDev])

  const allTags = useMemo(() => {
    const tags = new Set<EfficacyTag>()
    safeData.ingredients?.forEach((ing) => {
      if (Array.isArray(ing.efficacyTags)) {
        ing.efficacyTags.forEach((tag) => tags.add(tag))
      }
    })
    return Array.from(tags)
  }, [safeData.ingredients])

  const filteredAndSortedData = useMemo(() => {
    if (!hasValidData) return []

    const filtered = safeData.ingredients.filter((ingredient) => {
      const effectiveSource = ingredient.source || IngredientSource.TCM
      const sourceMatch = selectedSources.size === 0 || selectedSources.has(effectiveSource)
      const tagMatch = selectedTags.size === 0 || (Array.isArray(ingredient.efficacyTags) && ingredient.efficacyTags.some((tag) => selectedTags.has(tag)))
      const searchMatch =
        !debouncedSearch ||
        ingredient.name.toLowerCase().includes(debouncedSearch.toLowerCase()) ||
        ingredient.latinName?.toLowerCase().includes(debouncedSearch.toLowerCase())

      return sourceMatch && tagMatch && searchMatch
    })

    filtered.sort((a, b) => {
      let comparison = 0

      switch (sortConfig.field) {
        case 'name':
          comparison = a.name.localeCompare(b.name, 'zh-CN')
          break
        case 'amount':
          comparison = a.amount - b.amount
          break
        case 'percentage':
          comparison = a.percentage - b.percentage
          break
      }

      return sortConfig.direction === 'asc' ? comparison : -comparison
    })

    return filtered
  }, [hasValidData, safeData.ingredients, selectedSources, selectedTags, debouncedSearch, sortConfig])

  if (isDev) {
    logger.log('[FormulaTable] Filter result:', {
      totalIngredients: safeData.ingredients?.length ?? 0,
      filteredCount: filteredAndSortedData.length,
      selectedSources: Array.from(selectedSources),
      selectedTags: Array.from(selectedTags),
      searchQuery: debouncedSearch,
      sortConfig,
    })
  }

  const handleSort = useCallback((field: SortField) => {
    setSortConfig((prev) => ({
      field,
      direction: prev.field === field && prev.direction === 'asc' ? 'desc' : 'asc',
    }))
  }, [])

  const toggleSourceFilter = useCallback((source: IngredientSource) => {
    setSelectedSources((prev) => {
      const next = new Set(prev)
      if (next.has(source)) {
        next.delete(source)
      } else {
        next.add(source)
      }
      return next
    })
  }, [])

  const toggleTagFilter = useCallback((tag: EfficacyTag) => {
    setSelectedTags((prev) => {
      const next = new Set(prev)
      if (next.has(tag)) {
        next.delete(tag)
      } else {
        next.add(tag)
      }
      return next
    })
  }, [])

  const getSortIcon = (field: SortField) => {
    if (sortConfig.field !== field) {
      return <ArrowUpDown className="w-3.5 h-3.5 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] opacity-0 group-hover:opacity-100 transition-opacity" />
    }
    return sortConfig.direction === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-primary-500" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-primary-500" />
    )
  }

  const useVirtualScroll = filteredAndSortedData.length > 50

  if (isLoading) {
    return (
      <div className="w-full overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 shadow-sm">
        <table className="w-full" role="table" aria-label={t('ai.table.loadingAria')}>
          <thead className="bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-700">
            <tr>
              {[t('ai.table.col.name'), t('ai.table.col.amount'), t('ai.table.col.efficacyTags'), t('ai.table.col.precautions'), t('ai.table.col.source'), ''].map((header, i) => (
                <th key={i} className="px-4 py-3 text-left text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
                  {header || '\u00A0'}
                </th>
              ))}
            </tr>
          </thead>
          <TableSkeleton />
        </table>
      </div>
    )
  }

  if (!hasValidData) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-4 text-center bg-white dark:bg-neutral-900 rounded-lg border border-neutral-200 dark:border-neutral-700">
        <AlertCircle className="w-12 h-12 text-neutral-300 dark:text-neutral-400 mb-4" />
        <p className="text-neutral-500 dark:text-neutral-400 text-base font-medium">{t('ai.table.noData')}</p>
        <p className="text-neutral-400 dark:text-neutral-400 text-sm mt-2">{t('ai.table.noDataHint')}</p>
      </div>
    )
  }

  return (
    <div className="w-full space-y-4" role="region" aria-label={t('ai.table.tableAria')}>
      <div className="flex flex-col lg:flex-row gap-4 items-start lg:items-center justify-between">
        <div className="relative flex-1 max-w-md w-full">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]" />
          <input
            type="search"
            placeholder={t('ai.table.searchPlaceholder')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-sm border border-neutral-200 dark:border-neutral-600 rounded-lg
                       bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100
                       placeholder-neutral-400 dark:placeholder-neutral-500
                       focus:ring-2 focus:ring-primary-500/50 focus:border-primary-500
                       transition-all duration-200"
            aria-label={t('ai.table.searchAria')}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-sm text-neutral-600 dark:text-neutral-400">
            <Filter className="w-4 h-4" />
            <span className="font-medium">{t('ai.table.sourceLabel')}</span>
            {Object.entries(SOURCE_CONFIG).map(([key, config]) => (
              <label
                key={key}
                className="inline-flex items-center gap-1.5 cursor-pointer select-none"
              >
                <input
                  type="checkbox"
                  checked={selectedSources.has(key as IngredientSource)}
                  onChange={() => toggleSourceFilter(key as IngredientSource)}
                  className="rounded border-neutral-300 dark:border-neutral-700 text-primary-700 focus:ring-primary-500"
                  aria-label={`${t('ai.table.filterPrefix')}${t(config.label)}`}
                />
                <span className={`text-xs ${config.color}`}>{t(config.label)}</span>
              </label>
            ))}
          </div>
        </div>
      </div>

      {allTags.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">{t('ai.table.efficacyFilter')}:</span>
          {allTags.map((tag) => (
            <button
              key={tag}
              onClick={() => toggleTagFilter(tag)}
              className={`
                px-2.5 py-1 text-xs rounded-full transition-all duration-200
                border
                ${selectedTags.has(tag)
                  ? 'bg-primary-50 dark:bg-primary-300/25 text-primary-700 dark:text-primary-700 border-primary-300 dark:border-primary-700'
                  : 'bg-white dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-600 hover:border-neutral-300 dark:hover:border-neutral-500'
                }
              `}
              aria-pressed={selectedTags.has(tag)}
            >
              {tag}
            </button>
          ))}
          {selectedTags.size > 0 && (
            <button
              onClick={() => setSelectedTags(new Set())}
              className="text-xs text-primary-700 dark:text-primary-700 hover:underline"
            >
              {t('ai.table.clearAll')}
            </button>
          )}
        </div>
      )}

      <div className="w-full overflow-x-auto rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 shadow-sm">
        <table
          className="w-full min-w-[900px]"
          role="table"
          aria-label={`${safeData.title || t('ai.table.fallbackTitle')}${t('ai.table.ingredientList')}`}
          aria-rowcount={filteredAndSortedData.length}
        >
          <thead className="bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-700 sticky top-0 z-10">
            <tr>
              <th
                scope="col"
                className="px-4 py-3 text-left text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider cursor-pointer group hover:bg-neutral-100 dark:hover:bg-neutral-700/50 transition-colors"
                onClick={() => handleSort('name')}
                aria-sort={
                  sortConfig.field === 'name'
                    ? sortConfig.direction === 'asc' ? 'ascending' : 'descending'
                    : 'none'
                }
              >
                <div className="flex items-center gap-2">
                  {t('ai.table.col.name')}
                  {getSortIcon('name')}
                </div>
              </th>

              <th
                scope="col"
                className="px-4 py-3 text-left text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider cursor-pointer group hover:bg-neutral-100 dark:hover:bg-neutral-700/50 transition-colors"
                onClick={() => handleSort('amount')}
                aria-sort={
                  sortConfig.field === 'amount'
                    ? sortConfig.direction === 'asc' ? 'ascending' : 'descending'
                    : 'none'
                }
              >
                <div className="flex items-center gap-2">
                  {t('ai.table.col.amount')}
                  {getSortIcon('amount')}
                </div>
              </th>

              <th
                scope="col"
                className="px-4 py-3 text-left text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider"
              >
                {t('ai.table.col.efficacyTags')}
              </th>

              <th
                scope="col"
                className="px-4 py-3 text-left text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider"
              >
                {t('ai.table.col.precautions')}
              </th>

              <th
                scope="col"
                className="px-4 py-3 text-left text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider"
              >
                {t('ai.table.col.source')}
              </th>

              <th
                scope="col"
                className="px-4 py-3 w-12"
                aria-label={t('ai.table.operations')}
              >
                <span className="sr-only">{t('ai.table.detailLabel')}</span>
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/50">
            {filteredAndSortedData.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-12 text-center">
                  <div className="flex flex-col items-center gap-2">
                    <Search className="w-8 h-8 text-neutral-300 dark:text-neutral-400" />
                    <p className="text-sm text-neutral-500 dark:text-neutral-400 font-medium">
                      {safeData.ingredients?.length === 0
                        ? t('ai.table.noIngredients')
                        : t('ai.table.noMatch')}
                    </p>
                    {safeData.ingredients?.length > 0 && (
                      <>
                        <p className="text-xs text-neutral-400 dark:text-neutral-400">
                          {t('ai.table.hiddenByFilter', { count: safeData.ingredients.length })}
                          {(searchQuery || selectedTags.size > 0 || selectedSources.size !== Object.values(IngredientSource).length) && `，${t('ai.table.checkConditions')}`}
                        </p>
                        {searchQuery && (
                          <p className="text-xs text-primary-700 dark:text-primary-700">
                            {t('ai.table.searchKeyword')}: "{searchQuery}"
                          </p>
                        )}
                        {selectedSources.size !== Object.values(IngredientSource).length && (
                          <p className="text-xs text-warning-600 dark:text-warning-700">
                            {t('ai.table.excludedSources', { count: Object.values(IngredientSource).length - selectedSources.size })}
                          </p>
                        )}
                        {selectedTags.size > 0 && (
                          <p className="text-xs text-info-600 dark:text-info-600">
                            {t('ai.table.selectedTags', { count: selectedTags.size })}
                          </p>
                        )}
                      </>
                    )}
                    <button
                      onClick={() => {
                        setSearchQuery('')
                        setSelectedSources(new Set(Object.values(IngredientSource)))
                        setSelectedTags(new Set())
                      }}
                      className="mt-2 px-3 py-1.5 text-xs bg-primary-50 dark:bg-primary-300/25 text-primary-700 dark:text-primary-700 rounded-md hover:bg-primary-100 dark:hover:bg-primary-900/50 transition-colors"
                    >
                      {t('ai.table.resetFilters')}
                    </button>
                  </div>
                </td>
              </tr>
            ) : (
              filteredAndSortedData.map((ingredient, index) => (
                <IngredientRow
                  key={`${ingredient.name}-${ingredient.source}-${index}`}
                  ingredient={ingredient}
                  index={index}
                  isHovered={hoveredRowId === `${ingredient.name}-${ingredient.source}-${index}`}
                  onMouseEnter={() => setHoveredRowId(`${ingredient.name}-${ingredient.source}-${index}`)}
                  onMouseLeave={() => setHoveredRowId(null)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setExpandedRowId(
                        expandedRowId === `${ingredient.name}-${ingredient.source}-${index}`
                          ? null
                          : `${ingredient.name}-${ingredient.source}-${index}`,
                      )
                    }
                  }}
                  isExpanded={expandedRowId === `${ingredient.name}-${ingredient.source}-${index}`}
                  onToggleExpand={() =>
                    setExpandedRowId(
                      expandedRowId === `${ingredient.name}-${ingredient.source}-${index}`
                        ? null
                        : `${ingredient.name}-${ingredient.source}-${index}`,
                    )
                  }
                  searchQuery={debouncedSearch}
                  matchedTags={matchedTagMap}
                  tagMetaCache={tagMetaCache}
                  tagMatchStatus={tagMatchStatus}
                  matchError={matchError}
                />
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400 pt-2">
        <span>
          {t('ai.table.footer.total')} <strong className="text-neutral-700 dark:text-neutral-300">{filteredAndSortedData.length}</strong> {t('ai.table.footer.records')}
          {filteredAndSortedData.length !== safeData.ingredients?.length && (
            <span className="ml-2">
              （{t('ai.table.footer.filteredFrom', { count: safeData.ingredients?.length || 0 })}）
            </span>
          )}
        </span>
        {useVirtualScroll && (
          <span className="flex items-center gap-1">
            <Loader2 className="w-3 h-3 animate-spin" />
            {t('ai.table.virtualScroll')}
          </span>
        )}
      </div>

      {isDev && (
        <div className="mt-4 p-4 bg-gradient-to-r from-secondary-50 to-accent-50 dark:from-secondary-900/20 dark:to-accent-900/20 rounded-lg border border-secondary-200 dark:border-secondary-800">
          <div className="flex items-center justify-between mb-3">
            <h4 className="text-sm font-semibold text-secondary-800 dark:text-secondary-700 flex items-center gap-2">
              <span className="w-2 h-2 bg-secondary-500 rounded-full animate-pulse" />
              {t('ai.table.debug.title')}
            </h4>
            <span className="text-xs text-secondary-600 dark:text-secondary-700 font-mono">FormulaTable Debug</span>
          </div>
          <div className="grid grid-cols-1 min-[480px]:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div className="bg-white/60 dark:bg-neutral-800/60 p-2 rounded">
              <div className="text-neutral-500 dark:text-neutral-400">{t('ai.table.debug.received')}</div>
              <div className="font-mono font-bold text-neutral-900 dark:text-neutral-100">{safeData.ingredients?.length ?? 0} {t('ai.table.debug.count')}</div>
            </div>
            <div className="bg-white/60 dark:bg-neutral-800/60 p-2 rounded">
              <div className="text-neutral-500 dark:text-neutral-400">{t('ai.table.debug.filtered')}</div>
              <div className={`font-mono font-bold ${filteredAndSortedData.length === 0 ? 'text-error-600' : 'text-success-600'}`}>
                {filteredAndSortedData.length} {t('ai.table.debug.count')}
              </div>
            </div>
            <div className="bg-white/60 dark:bg-neutral-800/60 p-2 rounded">
              <div className="text-neutral-500 dark:text-neutral-400">{t('ai.table.debug.selectedSources')}</div>
              <div className="font-mono text-neutral-900 dark:text-neutral-100">
                {Array.from(selectedSources).join(', ') || t('ai.table.debug.none')}
              </div>
            </div>
            <div className="bg-white/60 dark:bg-neutral-800/60 p-2 rounded">
              <div className="text-neutral-500 dark:text-neutral-400">{t('ai.table.debug.searchKeyword')}</div>
              <div className="font-mono text-neutral-900 dark:text-neutral-100 truncate">
                {searchQuery || t('ai.table.debug.empty')}
              </div>
            </div>
          </div>
          {safeData.ingredients?.length > 0 && (
            <div className="mt-3 pt-3 border-t border-secondary-200 dark:border-secondary-800">
              <div className="text-xs text-neutral-500 dark:text-neutral-400 mb-2">{t('ai.table.debug.sourceDistribution')}：</div>
              <div className="flex flex-wrap gap-2">
                {Object.values(IngredientSource).map((source) => {
                  const count = safeData.ingredients?.filter(ing => ing.source === source).length ?? 0
                  const config = SOURCE_CONFIG[source]
                  return (
                    <span key={source} className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs ${config.bgColor} ${config.color}`}>
                      {t(config.label)}: {count}
                    </span>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      )}

      <PrecautionDetailPanel
        precautions={selectedPrecautions}
        visible={precautionPanelVisible}
        onClose={handleClosePrecautionPanel}
      />
    </div>
  )
}

export default memo(FormulaTable)
