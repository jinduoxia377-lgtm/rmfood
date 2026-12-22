import { cn } from '@/lib/utils'
import { RhineLoader } from './RhineLoader'

interface LoadingSpinnerProps {
  size?: 'sm' | 'md' | 'lg'
  text?: string
  className?: string
}

/**
 * 统一加载指示器（莱茵环形）
 *
 * 旧实现是 `border-t-primary` 的通用圆环；现统一为 Material 3 基线 +
 * 品牌四色序列的 RhineLoader，保留原有 size / text / className API。
 *   sm(16px) → xs · md(32px) → lg · lg(48px) → xl
 */
export function LoadingSpinner({ size = 'md', text, className }: LoadingSpinnerProps) {
  const sizeMap = { sm: 'xs', md: 'lg', lg: 'xl' } as const

  return (
    <RhineLoader
      size={sizeMap[size]}
      text={text}
      label={text}
      className={className}
    />
  )
}

interface ProgressSpinnerProps {
  progress?: number
  text?: string
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

/**
 * 确定进度环 — 与 RhineLoader 共用 48 viewBox / r=20 / 圆头端点，
 * 但不参与旋转与四色循环；品牌青瓷弧 + 淡色底轨，中心显示百分比。
 */
export function ProgressSpinner({ progress = 0, text, size = 'md', className }: ProgressSpinnerProps) {
  const safeProgress = Math.max(0, Math.min(100, progress))

  const sizeClasses = {
    sm: 'w-12 h-12',
    md: 'w-16 h-16',
    lg: 'w-20 h-20',
  }

  const strokeWidth = {
    sm: 4.5,
    md: 4,
    lg: 3.5,
  }

  return (
    <div className={cn('flex flex-col items-center gap-2', className)}>
      <div className={cn('relative', sizeClasses[size])}>
        <svg
          className="w-full h-full transform -rotate-90"
          viewBox="0 0 48 48"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(safeProgress)}
          aria-label={text ?? '加载进度'}
        >
          <circle
            cx="24"
            cy="24"
            r="20"
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth[size]}
            className="text-primary-700 dark:text-primary-300 opacity-25"
          />
          <circle
            cx="24"
            cy="24"
            r="20"
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth[size]}
            pathLength={100}
            strokeDasharray={100}
            strokeDashoffset={100 - safeProgress}
            strokeLinecap="round"
            className="text-primary-600 dark:text-primary-400 transition-[stroke-dashoffset] duration-300 ease-out"
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-sm font-medium text-text-secondary">
            {Math.round(safeProgress)}%
          </span>
        </div>
      </div>
      {text && <p className="text-sm text-text-muted">{text}</p>}
    </div>
  )
}
