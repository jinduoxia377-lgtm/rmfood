import React, { memo, useState, useCallback } from 'react'

import { logger } from '@/utils/safeLogger';
import { useTranslation } from 'react-i18next';
import {
  Brain,
  X,
  Loader2,
  Zap,
  Copy,
  Download,
  History,
  Check,
  AlertCircle,
} from 'lucide-react'
import type {
  DeepThinkingPanelProps,
  DeepThinkingAnalysis,
  AnalysisHistoryItem,
} from './DeepThinkingPanel.types'
import {
  INTENT_LABELS,
  SENTIMENT_LABELS,
  INTENT_COLORS,
} from './DeepThinkingPanel.types'

const MAX_HISTORY_ITEMS = 5

const KeywordTag: React.FC<{ keyword: string; index: number }> = memo(({ keyword, index }) => {
  const colors = [
    'bg-secondary-100 text-secondary-700 dark:bg-secondary-300/25 dark:text-secondary-700',
    'bg-success-100 text-success-700 dark:bg-success-300/25 dark:text-success-600',
    'bg-accent-100 text-accent-700 dark:bg-accent-300/25 dark:text-accent-700',
    'bg-warning-100 text-warning-700 dark:bg-warning-300/25 dark:text-warning-700',
    'bg-danger-100 text-danger-700 dark:bg-danger-300/25 dark:text-danger-700',
  ]

  return (
    <span
      className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all hover:scale-105 ${colors[index % colors.length]}`}
    >
      {keyword}
    </span>
  )
})

KeywordTag.displayName = 'KeywordTag'

const IntentBadge: React.FC<{ intent: string }> = memo(({ intent }) => {
  const { t } = useTranslation()
  const intentType = intent as keyof typeof INTENT_LABELS
  const label = INTENT_LABELS[intentType] || 'ai.deepThinking.status.unknown'
  const colorConfig = INTENT_COLORS[intentType] || INTENT_COLORS.general

  return (
    <div className={`text-center p-2.5 ${colorConfig.bgColor} rounded-lg`}>
      <div className={`text-xs ${colorConfig.color} mb-1 font-medium`}>{t('ai.deepThinking.intentLabel')}</div>
      <div className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">{t(label)}</div>
    </div>
  )
})

IntentBadge.displayName = 'IntentBadge'

const SentimentIndicator: React.FC<{ sentiment: 'positive' | 'negative' | 'neutral' }> = memo(({ sentiment }) => {
  const { t } = useTranslation()
  const config = SENTIMENT_LABELS[sentiment]

  const getProgressWidth = () => {
    switch (sentiment) {
      case 'positive': return '85%'
      case 'negative': return '75%'
      case 'neutral': return '50%'
      default: return '50%'
    }
  }

  return (
    <div className={`${config.bgColor} rounded-lg p-2.5`}>
      <div className="text-xs text-neutral-500 dark:text-neutral-400 mb-1.5 font-medium">{t('ai.deepThinking.sentimentLabel')}</div>
      <div className={`text-sm font-semibold mb-2 ${config.color}`}>{t(config.label)}</div>
      <div className="w-full bg-neutral-200 dark:bg-neutral-600 rounded-full h-1.5">
        <div
          className={`h-1.5 rounded-full transition-all duration-500 ${
            sentiment === 'positive' ? 'bg-success-500' :
            sentiment === 'negative' ? 'bg-error-500' : 'bg-neutral-400'
          }`}
          style={{ width: getProgressWidth() }}
        />
      </div>
    </div>
  )
})

SentimentIndicator.displayName = 'SentimentIndicator'

const ComplexityGauge: React.FC<{ complexity: number }> = memo(({ complexity }) => {
  const { t } = useTranslation()
  const percentage = Math.round(complexity * 100)
  const radius = 24
  const circumference = 2 * Math.PI * radius
  const offset = circumference - (complexity * circumference)

  const getColor = () => {
    if (percentage <= 33) return { stroke: 'var(--color-primary-400)', text: 'text-success-500', bg: 'bg-success-50 dark:bg-success-300/20' }
    if (percentage <= 66) return { stroke: '#D97706', text: 'text-warning-500', bg: 'bg-warning-50 dark:bg-warning-300/20' }
    return { stroke: '#FF3B30', text: 'text-error-500', bg: 'bg-error-50 dark:bg-error-300/20' }
  }

  const colors = getColor()

  return (
    <div className={`${colors.bg} rounded-lg p-2.5`}>
      <div className="text-xs text-neutral-500 dark:text-neutral-400 mb-1.5 font-medium">{t('ai.deepThinking.complexityLabel')}</div>
      <div className="flex items-center justify-center">
        <div className="relative w-14 h-14">
          <svg className="w-14 h-14 transform -rotate-90" viewBox="0 0 56 56">
            <circle
              cx="28"
              cy="28"
              r={radius}
              stroke="currentColor"
              strokeWidth="4"
              fill="none"
              className="text-neutral-200 dark:text-neutral-400"
            />
            <circle
              cx="28"
              cy="28"
              r={radius}
              stroke={colors.stroke}
              strokeWidth="4"
              fill="none"
              strokeDasharray={circumference}
              strokeDashoffset={offset}
              strokeLinecap="round"
              className="transition-all duration-500 ease-out"
            />
          </svg>
          <div className={`absolute inset-0 flex items-center justify-center text-sm font-bold ${colors.text}`}>
            {percentage}%
          </div>
        </div>
      </div>
    </div>
  )
})

ComplexityGauge.displayName = 'ComplexityGauge'

const SuggestedQuestionCard: React.FC<{
  question: string
  onApply: (question: string) => void
  index: number
}> = memo(({ question, onApply }) => {
  const { t } = useTranslation()
  return (
    <button
      onClick={() => onApply(question)}
      className="w-full flex items-center gap-2 px-3 py-2.5 text-sm text-neutral-700 dark:text-neutral-300 hover:bg-gradient-to-r hover:from-secondary-50 hover:to-accent-50 dark:hover:from-secondary-900/20 dark:hover:to-accent-900/20 rounded-lg transition-all duration-200 group border border-transparent hover:border-secondary-200 dark:hover:border-secondary-800"
    >
      <Zap className="w-3.5 h-3.5 text-warning-500 flex-shrink-0 group-hover:scale-110 transition-transform" />
      <span className="flex-1 text-left truncate group-hover:text-secondary-600 dark:group-hover:text-secondary-400 transition-colors">
        {question}
      </span>
      <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] opacity-0 group-hover:opacity-100 transition-opacity">
        {t('ai.deepThinking.clickToApply')}
      </span>
    </button>
  )
})

SuggestedQuestionCard.displayName = 'SuggestedQuestionCard'

const ShimmerSkeleton: React.FC = memo(() => (
  <div className="space-y-4 animate-pulse">
    <div>
      <div className="h-3 bg-neutral-200 dark:bg-neutral-700 rounded w-16 mb-2"></div>
      <div className="flex gap-1.5">
        {[1, 2, 3].map(i => (
          <div key={i} className="h-7 w-16 bg-neutral-200 dark:bg-neutral-700 rounded-full"></div>
        ))}
      </div>
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      {[1, 2, 3].map(i => (
        <div key={i} className="h-20 bg-neutral-200 dark:bg-neutral-700 rounded-lg"></div>
      ))}
    </div>
    <div>
      <div className="h-3 bg-neutral-200 dark:bg-neutral-700 rounded w-20 mb-2"></div>
      <div className="space-y-1.5">
        {[1, 2].map(i => (
          <div key={i} className="h-10 bg-neutral-200 dark:bg-neutral-700 rounded-lg"></div>
        ))}
      </div>
    </div>
  </div>
))

ShimmerSkeleton.displayName = 'ShimmerSkeleton'

const DeepThinkingPanel: React.FC<DeepThinkingPanelProps> = ({
  analysis,
  isVisible,
  isAnalyzing,
  onApplyQuestion,
  onClose,
}) => {
  const { t } = useTranslation()
  const [history, setHistory] = useState<AnalysisHistoryItem[]>([])
  const [showHistory, setShowHistory] = useState(false)
  const [copied, setCopied] = useState(false)

  const addToHistory = useCallback((analysisData: DeepThinkingAnalysis) => {
    const newItem: AnalysisHistoryItem = {
      id: Date.now().toString(),
      timestamp: Date.now(),
      analysis: analysisData,
    }

    setHistory(prev => [newItem, ...prev].slice(0, MAX_HISTORY_ITEMS))
  }, [])

  React.useEffect(() => {
    if (analysis && !isAnalyzing) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      addToHistory(analysis)
    }
  }, [analysis, isAnalyzing, addToHistory])

  const handleCopyToClipboard = useCallback(async () => {
    if (!analysis) return

    try {
      const text = `${t('ai.deepThinking.copyResultTitle')}\n${'='.repeat(40)}\n\n${t('ai.deepThinking.keywordsLabel')}: ${analysis.keywords.join(', ')}\n${t('ai.deepThinking.intentLabel')}: ${t(INTENT_LABELS[analysis.intent as keyof typeof INTENT_LABELS] || analysis.intent)}\n${t('ai.deepThinking.sentimentLabel')}: ${t(SENTIMENT_LABELS[analysis.sentiment].label)}\n${t('ai.deepThinking.complexityLabel')}: ${Math.round(analysis.complexity * 100)}%\n\n${t('ai.deepThinking.suggestedQuestions')}:\n${analysis.suggestedQuestions.map((q, i) => `${i + 1}. ${q}`).join('\n')}`

      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (err) {
      logger.error('复制失败:', err)
    }
  }, [analysis, t])

  const handleExportJSON = useCallback(() => {
    if (!analysis) return

    const exportData = {
      exportedAt: new Date().toISOString(),
      analysis,
      metadata: {
        version: '1.0.0',
        generator: 'DeepThinkingPanel',
      },
    }

    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `deep-thinking-analysis-${Date.now()}.json`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }, [analysis])

  const formatTimestamp = useCallback((timestamp: number) => {
    const date = new Date(timestamp)
    const now = new Date()
    const diffMs = now.getTime() - date.getTime()
    const diffMins = Math.floor(diffMs / 60000)

    if (diffMins < 1) return t('ai.deepThinking.time.justNow')
    if (diffMins < 60) return t('ai.deepThinking.time.minutesAgo', { count: diffMins })
    if (diffMins < 1440) return t('ai.deepThinking.time.hoursAgo', { count: Math.floor(diffMins / 60) })
    return date.toLocaleDateString('zh-CN')
  }, [t])

  if (!isVisible) return null

  return (
    <div
      id="deep-thinking-panel"
      className="absolute bottom-full left-4 right-4 sm:left-6 sm:right-6 lg:left-8 lg:right-8 mb-2 bg-white dark:bg-neutral-800 rounded-2xl shadow-xl border border-neutral-200/80 dark:border-neutral-700/80 overflow-hidden z-50 animate-in slide-in-from-bottom-2 fade-in duration-200 max-h-96"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-neutral-100 dark:border-neutral-700 flex items-center justify-between bg-gradient-to-r from-neutral-50 to-white dark:from-neutral-800 dark:to-neutral-800">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 bg-gradient-to-br from-secondary-500 to-accent-600 rounded-lg">
            <Brain className="w-4 h-4 text-white" />
          </div>
          <span className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">{t('ai.deepThinking.title')}</span>
          {isAnalyzing && (
            <div className="flex items-center gap-1.5 text-xs text-secondary-500">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>{t('ai.deepThinking.analyzing')}</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1">
          {analysis && !isAnalyzing && (
            <>
              <button
                onClick={() => setShowHistory(!showHistory)}
                className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg transition-all hover:scale-110"
                title={t('ai.deepThinking.historyTitle')}
                aria-label={t('ai.deepThinking.historyAria')}
              >
                <History className="w-4 h-4 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] hover:text-secondary-500" />
              </button>
              <button
                onClick={handleCopyToClipboard}
                className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg transition-all hover:scale-110"
                title={t('ai.deepThinking.copyTitle')}
                aria-label={t('ai.deepThinking.copyAria')}
              >
                {copied ? (
                  <Check className="w-4 h-4 text-success-500" />
                ) : (
                  <Copy className="w-4 h-4 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] hover:text-secondary-500" />
                )}
              </button>
              <button
                onClick={handleExportJSON}
                className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg transition-all hover:scale-110"
                title={t('ai.deepThinking.exportTitle')}
                aria-label={t('ai.deepThinking.exportAria')}
              >
                <Download className="w-4 h-4 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] hover:text-secondary-500" />
              </button>
            </>
          )}
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-error-50 dark:hover:bg-error-900/20 rounded-lg transition-all hover:scale-110 ml-1"
            aria-label={t('ai.deepThinking.closeAria')}
          >
            <X className="w-4 h-4 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] hover:text-error-500" />
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="p-4 space-y-4 max-h-72 overflow-y-auto scrollbar-thin scrollbar-thumb-slate-300 dark:scrollbar-thumb-slate-600">
        {isAnalyzing || !analysis ? (
          <ShimmerSkeleton />
        ) : showHistory && history.length > 0 ? (
          /* History View */
          <div className="space-y-2">
            <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium flex items-center gap-2">
              <History className="w-3.5 h-3.5" />
              {t('ai.deepThinking.historyHeading', { count: MAX_HISTORY_ITEMS })}
            </div>
            {history.map((item) => (
              <div
                key={item.id}
                className="p-3 bg-neutral-50 dark:bg-neutral-700/30 rounded-lg border border-neutral-200 dark:border-neutral-600 hover:border-secondary-300 dark:hover:border-secondary-700 transition-colors cursor-pointer"
                 role="button" tabIndex={0} onClick={() => onApplyQuestion(item.analysis.suggestedQuestions[0] || '')}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{formatTimestamp(item.timestamp)}</span>
                  <span className={`text-xs font-medium ${
                    SENTIMENT_LABELS[item.analysis.sentiment].color
                  }`}>
                    {t(SENTIMENT_LABELS[item.analysis.sentiment].label)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {item.analysis.keywords.slice(0, 3).map((kw, i) => (
                    <span key={i} className="text-xs bg-white dark:bg-neutral-600 px-1.5 py-0.5 rounded text-neutral-600 dark:text-neutral-300">
                      {kw}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          /* Main Analysis View */
          <>
            {/* Keywords Section */}
            <div>
              <div className="text-xs text-neutral-500 dark:text-neutral-400 mb-2.5 font-medium flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5" />
                {t('ai.deepThinking.keywordsHeading')}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {analysis.keywords.map((keyword, i) => (
                  <KeywordTag key={i} keyword={keyword} index={i} />
                ))}
              </div>
            </div>

            {/* Metrics Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <IntentBadge intent={analysis.intent} />
              <SentimentIndicator sentiment={analysis.sentiment} />
              <ComplexityGauge complexity={analysis.complexity} />
            </div>

            {/* Suggested Questions */}
            {analysis.suggestedQuestions.length > 0 && (
              <div>
                <div className="text-xs text-neutral-500 dark:text-neutral-400 mb-2.5 font-medium flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-warning-500" />
                  {t('ai.deepThinking.suggestedQuestions')}
                  <span className="ml-auto text-xs bg-secondary-100 text-secondary-600 dark:bg-secondary-300/25 dark:text-secondary-700 px-1.5 py-0.5 rounded-full">
                    {t('ai.deepThinking.questionCount', { count: analysis.suggestedQuestions.length })}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {analysis.suggestedQuestions.map((question, i) => (
                    <SuggestedQuestionCard
                      key={i}
                      question={question}
                      onApply={onApplyQuestion}
                      index={i}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Footer Hint */}
            <div className="pt-2 border-t border-neutral-100 dark:border-neutral-700 text-xs text-neutral-400 text-center flex items-center justify-center gap-3">
              <span>{t('ai.deepThinking.hintClickQuestion')}</span>
              <span>·</span>
              <span>{t('ai.deepThinking.hintEscClose')}</span>
              <span>·</span>
              <span>{t('ai.deepThinking.hintShortcuts')}</span>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

export default memo(DeepThinkingPanel)
