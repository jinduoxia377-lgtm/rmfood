/**
 * Loading 全局加载指示器
 * 路由级页面加载时显示骨架屏 / 莱茵环形加载
 */
import { RhineLoader } from '@/components/ui/RhineLoader'

interface LoadingSpinnerProps {
  size?: 'sm' | 'md' | 'lg'
  text?: string
  className?: string
  fullScreen?: boolean
}

/**
 * 全局加载指示器 — 统一使用莱茵品牌环形（Material 3 基线）。
 * 旧实现为 lucide Loader2；现由 RhineLoader 承担四色序列与品牌几何。
 */
export function LoadingSpinner({ size = 'md', text, className, fullScreen = false }: LoadingSpinnerProps) {
  const sizeMap = { sm: 'xs', md: 'md', lg: 'lg' } as const

  if (fullScreen) {
    return (
      <RhineLoader
        size="xl"
        text={text}
        label={text}
        fullscreen
        className={className}
      />
    )
  }

  return (
    <RhineLoader
      size={sizeMap[size]}
      text={text}
      label={text}
      className={className}
    />
  )
}

/**
 * 页面级骨架屏 — 模拟内容布局
 */
export function PageSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      {/* PageHeader skeleton */}
      <div className="space-y-2">
        <div className="h-8 w-48 bg-neutral-200 dark:bg-neutral-700 rounded-lg" />
        <div className="h-4 w-72 bg-neutral-200 dark:bg-neutral-700 rounded-lg" />
      </div>

      {/* Stats skeleton */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="card p-5 space-y-3">
            <div className="h-4 w-16 bg-neutral-200 dark:bg-neutral-700 rounded" />
            <div className="h-8 w-12 bg-neutral-200 dark:bg-neutral-700 rounded" />
          </div>
        ))}
      </div>

      {/* Content skeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 card p-5 space-y-4">
          <div className="h-4 w-24 bg-neutral-200 dark:bg-neutral-700 rounded" />
          <div className="h-[280px] bg-neutral-100 dark:bg-neutral-800 rounded-xl" />
        </div>
        <div className="card p-5 space-y-4">
          <div className="h-4 w-24 bg-neutral-200 dark:bg-neutral-700 rounded" />
          <div className="h-[280px] bg-neutral-100 dark:bg-neutral-800 rounded-xl" />
        </div>
      </div>
    </div>
  )
}
