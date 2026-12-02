import { useState, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import type { GenerationProgress } from '@/hooks/useGenerationProgress'
import { Loader2, X, CheckCircle2, AlertCircle, Clock } from 'lucide-react'

interface GenerationProgressPanelProps {
  progress: GenerationProgress
  onCancel?: () => void
  showCancelButton?: boolean
  className?: string
}

const STAGE_CONFIG = {
  idle: {
    label: 'ai.generate.progress.stageIdle',
    color: 'bg-neutral-400',
    gradient: 'from-neutral-400 to-neutral-500',
    icon: null,
  },
  preparing: {
    label: 'ai.generate.progress.stagePreparing',
    color: 'bg-secondary-500',
    gradient: 'from-secondary-400 to-secondary-600',
    icon: Loader2,
  },
  generating: {
    label: 'ai.generate.progress.stageGenerating',
    color: 'bg-info-500',
    gradient: 'from-info-400 to-info-600',
    icon: Loader2,
  },
  optimizing: {
    label: 'ai.generate.progress.stageOptimizing',
    color: 'bg-warning-500',
    gradient: 'from-warning-400 to-warning-600',
    icon: Loader2,
  },
  validating: {
    label: 'ai.generate.progress.stageValidating',
    color: 'bg-accent-500',
    gradient: 'from-accent-400 to-accent-600',
    icon: Loader2,
  },
  complete: {
    label: 'ai.generate.progress.stageComplete',
    color: 'bg-success-500',
    gradient: 'from-success-400 to-success-600',
    icon: CheckCircle2,
  },
  error: {
    label: 'ai.generate.progress.stageError',
    color: 'bg-error-500',
    gradient: 'from-error-400 to-error-600',
    icon: AlertCircle,
  },
}

function formatTime(seconds: number | undefined, t: (key: string, opts?: Record<string, unknown>) => string): string {
  if (!seconds) return ''
  if (seconds < 60) return t('ai.generate.progress.timeSeconds', { n: Math.round(seconds) })
  const mins = Math.floor(seconds / 60)
  const secs = Math.round(seconds % 60)
  return t('ai.generate.progress.timeMinSec', { m: mins, s: secs })
}

export function GenerationProgressPanel({
  progress,
  onCancel,
  showCancelButton = true,
  className,
}: GenerationProgressPanelProps) {
  const { t } = useTranslation()
  const config = STAGE_CONFIG[progress.stage]
  const isActive = progress.stage !== 'idle' && progress.stage !== 'complete' && progress.stage !== 'error'
  const [announcement, setAnnouncement] = useState('')
  const cancelButtonRef = useRef<HTMLButtonElement>(null)
  const previousStage = useRef(progress.stage)

  useEffect(() => {
    if (previousStage.current !== progress.stage) {
      if (progress.stage === 'complete') {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setAnnouncement(t('ai.generate.progress.announceComplete'))
      } else if (progress.stage === 'error') {

        setAnnouncement(t('ai.generate.progress.announceFailed'))
      } else if (progress.stage === 'generating') {

        setAnnouncement(t('ai.generate.progress.announceGenerating'))
      }
      previousStage.current = progress.stage
    }
  }, [progress.stage])

  useEffect(() => {
    if (isActive && cancelButtonRef.current) {
      cancelButtonRef.current.focus()
    }
  }, [isActive])

  const handleCancelKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onCancel?.()
    }
  }

  if (progress.stage === 'idle') {
    return null
  }

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-xl border bg-white dark:bg-neutral-800 shadow-lg',
        'border-neutral-200 dark:border-neutral-700',
        className,
      )}
      role="region"
      aria-labelledby="progress-panel-title"
    >
      <style>{`
        @keyframes indeterminate-slide {
          0% { transform: translateX(-100%); }
          100% { transform: translateX(400%); }
        }
      `}</style>
      <span id="progress-panel-title" className="sr-only">{t('ai.generate.progress.title')}</span>
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>
      <div className="relative p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {config.icon && (
              <div className={cn(
                'w-8 h-8 rounded-full flex items-center justify-center',
                'bg-gradient-to-br ' + config.gradient,
                isActive && 'animate-pulse',
              )}>
                <config.icon className="w-4 h-4 text-white" />
              </div>
            )}
            {!config.icon && progress.stage === 'complete' && (
              <div className="w-8 h-8 rounded-full flex items-center justify-center bg-gradient-to-br from-success-400 to-success-600">
                <CheckCircle2 className="w-4 h-4 text-white" />
              </div>
            )}
            {!config.icon && progress.stage === 'error' && (
              <div className="w-8 h-8 rounded-full flex items-center justify-center bg-gradient-to-br from-error-400 to-error-600">
                <AlertCircle className="w-4 h-4 text-white" />
              </div>
            )}
            <div>
              <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                {t(config.label)}
              </span>
              {progress.message && (
                <span className="ml-2 text-sm text-neutral-500 dark:text-neutral-400">
                  {progress.message}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3">
            {progress.estimatedTimeRemaining && isActive && (
              <div className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                <Clock className="w-3.5 h-3.5" />
                <span>{t('ai.generate.progress.etaRemaining', { time: formatTime(progress.estimatedTimeRemaining, t) })}</span>
              </div>
            )}

            {progress.canCancel && showCancelButton && onCancel && (
              <button
                ref={cancelButtonRef}
                onClick={onCancel}
                onKeyDown={handleCancelKeyDown}
                className={cn(
                  'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium',
                  'bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300',
                  'hover:bg-danger-100 dark:hover:bg-danger-900/30 hover:text-danger-600 dark:hover:text-danger-400',
                  'transition-colors duration-200',
                  'focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2',
                )}
                aria-label={t('ai.generate.progress.cancelAria')}
              >
                <X className="w-3.5 h-3.5" />
                {t('ai.generate.progress.cancel')}
              </button>
            )}
          </div>
        </div>

        <div className="relative">
          <div
            className="h-3 bg-neutral-100 dark:bg-neutral-700 rounded-full overflow-hidden"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuetext={progress.indeterminate ? t('ai.generate.progress.indeterminateValue') : `${progress.progress}%`}
            aria-label={progress.indeterminate ? t('ai.generate.progress.progressAriaIndeterminate') : t('ai.generate.progress.progressAria', { p: progress.progress })}
          >
            {progress.indeterminate ? (
              // P1-1：不确定进度 —— 滑动动画条，不伪造百分比
              <div
                className="h-full w-1/3 rounded-full bg-gradient-to-r from-transparent via-white/80 to-transparent"
                style={{ animation: 'indeterminate-slide 1.2s ease-in-out infinite' }}
              />
            ) : (
              <div
                className={cn(
                  'h-full rounded-full transition-all duration-500 ease-out',
                  'bg-gradient-to-r ' + config.gradient,
                  isActive && 'animate-pulse',
                )}
                style={{ width: `${progress.progress}%` }}
              />
            )}
          </div>

          <div className="flex justify-between text-xs text-neutral-500 dark:text-neutral-400">
            <span>{progress.message}</span>
            {progress.indeterminate ? (
              <span className="font-medium text-primary-700 dark:text-primary-700">{t('ai.generate.progress.processing')}</span>
            ) : (
              <span className="font-medium text-primary-700 dark:text-primary-700">{progress.progress}%</span>
            )}
          </div>

          <div className="flex justify-between mt-1.5">
            <span className="text-xs text-neutral-500 dark:text-neutral-400">
              {progress.indeterminate ? t('ai.generate.progress.waitingResponse') : (progress.progress < 100 ? `${progress.progress}%` : '100%')}
            </span>
            <div className="flex gap-1">
              {['preparing', 'generating', 'optimizing', 'validating'].map((stage) => {
                const stageProgress = {
                  preparing: 10,
                  generating: 40,
                  optimizing: 70,
                  validating: 90,
                }[stage]!
                const isComplete = progress.progress >= stageProgress
                const isCurrent = progress.stage === stage
                const dotColorClass = isComplete
                  ? isCurrent
                    ? config.color
                    : 'bg-neutral-400'
                  : 'bg-neutral-300 dark:bg-neutral-600'
                return (
                  <div
                    key={stage}
                    className={cn(
                      'w-1.5 h-1.5 rounded-full transition-all duration-300',
                      dotColorClass,
                    )}
                  />
                )
              })}
            </div>
          </div>
        </div>

        {progress.stage === 'complete' && (
          <div className="flex items-center gap-2 text-sm text-success-600 dark:text-success-600">
            <CheckCircle2 className="w-4 h-4" />
            <span>{progress.message || t('ai.generate.progress.success')}</span>
          </div>
        )}

        {progress.stage === 'error' && (
          <div className="flex items-center gap-2 text-sm text-error-600 dark:text-error-600">
            <AlertCircle className="w-4 h-4" />
            <span>{progress.message || t('ai.generate.progress.failedRetry')}</span>
          </div>
        )}
      </div>
    </div>
  )
}
