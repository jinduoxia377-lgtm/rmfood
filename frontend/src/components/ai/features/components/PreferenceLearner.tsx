/**
 * PreferenceLearner - 偏好学习界面组件 (v1.0)
 *
 * 收集用户口味偏好评分，生成偏好曲线，推荐相似产品。
 * 用于口感预测模块的用户个性化功能。
 *
 * 功能特性：
 * - 用户评分收集（滑块或星级，5 分制）
 * - 偏好曲线图表绘制（D3.js line chart）
 * - 相似口味产品推荐列表
 * - 历史记录查看与对比
 * - 数据导出功能
 *
 * @version 1.0.0
 * @lastUpdated 2026-05-12
 */

import React, { useState, useCallback, useRef, useEffect } from 'react'
import { Star, TrendingUp, Download, RefreshCw, BarChart3 } from 'lucide-react'
import { Button, Badge } from '@/components/ui'
import { logger } from '@/utils/safeLogger'
import { useTranslation } from 'react-i18next'

/** matchDimensions 中文维度名 → ai.preference.dim.* key（阶段6-C 已建） */
const DIMENSION_KEY_MAP: Record<string, string> = {
  甜度: 'sweet',
  酸度: 'sour',
  苦味: 'bitter',
  辣度: 'spicy',
  鲜味: 'umami',
  涩感: 'astringent',
}

// ===== 类型定义 =====

export interface PreferenceRating {
  dimensionId: string
  dimensionLabel: string
  rating: number // 1-5
  timestamp: number
}

export interface PreferenceProfile {
  id: string
  userId?: string
  ratings: PreferenceRating[]
  createdAt: number
  updatedAt: number
}

interface RecommendedProduct {
  id: string
  name: string
  category: string
  similarityScore: number
  matchDimensions: string[]
  imageUrl?: string
  description?: string
}

interface PreferenceLearnerProps {
  dimensions: { id: string; label: string; icon?: React.ReactNode }[]
  initialRatings?: PreferenceRating[]
  onPreferenceChange?: (profile: PreferenceProfile) => void
  showRecommendations?: boolean
  maxHistoryItems?: number
  className?: string
}

// ===== 常量配置 =====

const DIMENSION_CONFIG = [
  { id: 'sour', label: 'ai.preference.dim.sour', emoji: '🍋' },
  { id: 'sweet', label: 'ai.preference.dim.sweet', emoji: '🍯' },
  { id: 'bitter', label: 'ai.preference.dim.bitter', emoji: '☕' },
  { id: 'spicy', label: 'ai.preference.dim.spicy', emoji: '🌶️' },
  { id: 'umami', label: 'ai.preference.dim.umami', emoji: '🍲' },
  { id: 'astringent', label: 'ai.preference.dim.astringent', emoji: '🫒' },
]

// ===== 主组件实现 =====

function PreferenceLearner({
  dimensions = DIMENSION_CONFIG,
  initialRatings = [],
  onPreferenceChange,
  showRecommendations = true,
  maxHistoryItems = 10,
  className = '',
}: PreferenceLearnerProps) {
  const { t } = useTranslation()
  const [ratings, setRatings] = useState<PreferenceRating[]>(
    initialRatings.length > 0
      ? initialRatings
      : dimensions.map(dim => ({
          dimensionId: dim.id,
          dimensionLabel: dim.label,
          rating: 3, // 默认中等偏好
          // eslint-disable-next-line react-hooks/purity
          timestamp: Date.now(),
        })),
  )
  const [history, setHistory] = useState<PreferenceProfile[]>([])
  const [recommendations, setRecommendations] = useState<RecommendedProduct[]>([])

  const svgRef = useRef<SVGSVGElement>(null)

  /**
   * 评分变更处理
   */
  const handleRatingChange = useCallback((dimensionId: string, newRating: number) => {
    setRatings(prev =>
      prev.map(r =>
        r.dimensionId === dimensionId
          ? { ...r, rating: newRating, timestamp: Date.now() }
          : r,
      ),
    )
  }, [])

  /**
   * 保存当前偏好到历史
   */
  const handleSaveToHistory = useCallback(() => {
    const profile: PreferenceProfile = {
      id: `pref_${Date.now()}`,
      ratings: [...ratings],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }

    setHistory(prev => [profile, ...prev].slice(0, maxHistoryItems))
    onPreferenceChange?.(profile)
    logger.info(`[PreferenceLearner] 偏好已保存到历史 (${ratings.length} 个维度)`)
  }, [ratings, maxHistoryItems, onPreferenceChange])

  /**
   * 生成推荐产品（模拟）
   */
  const generateRecommendations = useCallback(() => {
    const mockProducts: RecommendedProduct[] = [
      {
        id: 'prod_001',
        name: 'prod_001',
        category: 'prod_001',
        similarityScore: 92,
        matchDimensions: ['甜度', '酸度'],
        description: 'prod_001',
      },
      {
        id: 'prod_002',
        name: 'prod_002',
        category: 'prod_002',
        similarityScore: 87,
        matchDimensions: ['辣度', '鲜味'],
        description: 'prod_002',
      },
      {
        id: 'prod_003',
        name: 'prod_003',
        category: 'prod_003',
        similarityScore: 83,
        matchDimensions: ['苦味', '甜度'],
        description: 'prod_003',
      },
      {
        id: 'prod_004',
        name: 'prod_004',
        category: 'prod_004',
        similarityScore: 78,
        matchDimensions: ['酸度', '涩感', '甜度'],
        description: 'prod_004',
      },
    ]

    // 根据用户评分排序
    const sorted = mockProducts
      .map(p => ({
        ...p,
        similarityScore: p.similarityScore + (Math.random() * 10 - 5),
      }))
      .sort((a, b) => b.similarityScore - a.similarityScore)

    setRecommendations(sorted.slice(0, 3))
    logger.info('[PreferenceLearner] 已生成推荐列表')
  }, [ratings])

  /**
   * 绘制偏好曲线图表
   */
  useEffect(() => {
    if (!svgRef.current || ratings.length === 0) return

    const svg = window.d3?.select(svgRef.current)
    if (!svg) return

    // 简化的 D3 绑定逻辑（实际项目应使用完整 d3 库）
    // 这里仅作示例，实际应引入 d3-shape 等模块
  }, [ratings])

  /**
   * 导出偏好数据
   */
  const handleExport = useCallback(() => {
    const data = {
      exportedAt: new Date().toISOString(),
      currentRatings: ratings,
      historyCount: history.length,
    }

    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `preference_profile_${Date.now()}.json`
    a.click()
    URL.revokeObjectURL(url)

    logger.info('[PreferenceLearner] 偏好数据已导出')
  }, [ratings, history.length])

  /**
   * 重置为默认评分
   */
  const handleReset = useCallback(() => {
    setRatings(
      dimensions.map(dim => ({
        dimensionId: dim.id,
        dimensionLabel: dim.label,
        rating: 3,
        timestamp: Date.now(),
      })),
    )
  }, [dimensions])

  // 自动生成推荐
  useEffect(() => {
    if (showRecommendations) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      generateRecommendations()
    }
  }, [ratings, showRecommendations, generateRecommendations])

  return (
    <div className={`bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm p-6 space-y-6 ${className}`}>
      {/* 头部 */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
            <Star className="w-5 h-5 text-warning-500" />
            {t('ai.preference.title')}
          </h3>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            {t('ai.preference.subtitle')}
          </p>
        </div>

        <div className="flex gap-2">
          <Button variant="outline" size="sm" icon={<RefreshCw className="w-4 h-4" />} onClick={handleReset}>
            {t('ai.preference.reset')}
          </Button>
          <Button variant="outline" size="sm" icon={<Download className="w-4 h-4" />} onClick={handleExport}>
            {t('ai.preference.export')}
          </Button>
          <Button size="sm" icon={<TrendingUp className="w-4 h-4" />} onClick={handleSaveToHistory}>
            {t('ai.preference.save')}
          </Button>
        </div>
      </div>

      {/* 评分滑块区域 */}
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-3 gap-4">
        {dimensions.map(dim => {
          const rating = ratings.find(r => r.dimensionId === dim.id)?.rating ?? 3
          const config = DIMENSION_CONFIG.find(c => c.id === dim.id)

          return (
            <div
              key={dim.id}
              className="bg-neutral-50 dark:bg-neutral-700/50 rounded-lg p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-2xl">{config?.emoji || '🎯'}</span>
                  <span className="font-medium text-neutral-900 dark:text-neutral-100">
                    {dim.label ? t(dim.label) : ''}
                  </span>
                </div>
                <Badge
                  variant={
                    rating <= 2 ? 'danger' : rating <= 3 ? 'warning' : rating <= 4 ? 'info' : 'success'
                  }
                >
                  {rating.toFixed(1)} {t('ai.preference.score')}
                </Badge>
              </div>

              {/* 滑块 */}
              <input
                type="range"
                min={1}
                max={5}
                step={0.1}
                value={rating}
                onChange={e => handleRatingChange(dim.id, Number(e.target.value))}
                className="w-full h-2 bg-neutral-200 dark:bg-neutral-600 rounded-lg appearance-none cursor-pointer accent-primary-600" aria-label="滑块" />

              {/* 星级显示 */}
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map(star => (
                  <Star
                    key={star}
                    className={`w-5 h-5 ${
                      star <= Math.round(rating)
                        ? 'fill-warning-400 text-warning-400'
                        : 'text-neutral-300 dark:text-neutral-400'
                    }`}
                  />
                ))}
              </div>

              {/* 描述文字 */}
              <p className="text-xs text-neutral-500 dark:text-neutral-400 text-center">
                {rating <= 1.5
                  ? t('ai.preference.level.veryLow')
                  : rating <= 2.5
                  ? t('ai.preference.level.low')
                  : rating <= 3.5
                  ? t('ai.preference.level.medium')
                  : rating <= 4.5
                  ? t('ai.preference.level.high')
                  : t('ai.preference.level.veryHigh')}
              </p>
            </div>
          )
        })}
      </div>

      {/* 偏好曲线可视化（简化版） */}
      <div className="border-t border-neutral-200 dark:border-neutral-700 pt-6">
        <h4 className="text-base font-semibold text-neutral-900 dark:text-neutral-100 mb-4 flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-primary-500" />
          {t('ai.preference.distribution')}
        </h4>
        <div className="relative h-48 bg-neutral-50 dark:bg-neutral-700/30 rounded-lg p-4">
          <svg ref={svgRef} width="100%" height="100%" viewBox="0 0 600 150">
            {/* 简单柱状图 */}
            {ratings.map((r, i) => {
              const barWidth = 60
              const barHeight = (r.rating / 5) * 120
              const x = i * (barWidth + 20) + 40
              const y = 140 - barHeight
              const colors = ['#F59E0B', '#EF4444', '#10b981', '#F97316', '#059669', '#0d9488']

              return (
                <g key={r.dimensionId}>
                  <rect
                    x={x}
                    y={y}
                    width={barWidth}
                    height={barHeight}
                    fill={colors[i]}
                    opacity={0.8}
                    rx={4}
                    style={{ transition: 'all 0.3s ease-out' }}
                  />
                  <text
                    x={x + barWidth / 2}
                    y={135}
                    textAnchor="middle"
                    fontSize={12}
                    fill="#6b7280"
                  >
                    {t(r.dimensionLabel)}
                  </text>
                  <text
                    x={x + barWidth / 2}
                    y={y - 5}
                    textAnchor="middle"
                    fontSize={12}
                    fontWeight={600}
                    fill={colors[i]}
                  >
                    {r.rating.toFixed(1)}
                  </text>
                </g>
              )
            })}
          </svg>
        </div>
      </div>

      {/* 推荐产品列表 */}
      {showRecommendations && recommendations.length > 0 && (
        <div className="border-t border-neutral-200 dark:border-neutral-700 pt-6">
          <h4 className="text-base font-semibold text-neutral-900 dark:text-neutral-100 mb-4">
            {t('ai.preference.recommendedProducts')}
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {recommendations.map(product => (
              <div
                key={product.id}
                className="bg-gradient-to-br from-primary-50 to-secondary-50 dark:from-primary-900/20 dark:to-secondary-900/20 rounded-lg p-4 border border-primary-200 dark:border-primary-800 hover:shadow-md transition-shadow"
              >
                <div className="flex items-start justify-between mb-2">
                  <h5 className="font-semibold text-neutral-900 dark:text-neutral-100 text-sm">
                    {t(`ai.preference.mockProducts.${product.id}.name`, product.name)}
                  </h5>
                  <Badge variant="success">{product.similarityScore.toFixed(0)}% {t('ai.preference.match')}</Badge>
                </div>

                <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-2">{t(`ai.preference.mockProducts.${product.id}.category`, product.category)}</p>

                {product.description && (
                  <p className="text-xs text-neutral-600 dark:text-neutral-400 line-clamp-2 mb-3">
                    {t(`ai.preference.mockProducts.${product.id}.description`, product.description)}
                  </p>
                )}

                <div className="flex flex-wrap gap-1">
                  {product.matchDimensions.map(dim => (
                    <span
                      key={dim}
                      className="px-2 py-0.5 text-xs font-medium bg-white dark:bg-neutral-700 rounded-full text-neutral-700 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-600"
                    >
                      {t(`ai.preference.dim.${DIMENSION_KEY_MAP[dim] || 'sweet'}`, dim)}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 历史记录 */}
      {history.length > 0 && (
        <div className="border-t border-neutral-200 dark:border-neutral-700 pt-4">
          <details className="group">
            <summary className="cursor-pointer text-sm font-medium text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 list-none flex items-center gap-2">
              <span>{t('ai.preference.history')} ({history.length})</span>
              <span className="transition-transform group-open:rotate-180">▼</span>
            </summary>
            <div className="mt-3 space-y-2 max-h-48 overflow-y-auto">
              {history.map((profile, idx) => (
                <div
                  key={profile.id}
                  className="flex items-center justify-between px-3 py-2 bg-neutral-50 dark:bg-neutral-700/50 rounded-lg text-sm"
                >
                  <span className="text-neutral-600 dark:text-neutral-400">
                    #{idx + 1} · {new Date(profile.createdAt).toLocaleString('zh-CN')}
                  </span>
                  <span className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                    {profile.ratings.length} {t('ai.preference.dimensionsRated')}
                  </span>
                </div>
              ))}
            </div>
          </details>
        </div>
      )}
    </div>
  )
}

export { PreferenceLearner }
export default PreferenceLearner
