import { useTranslation } from 'react-i18next'
import { RhineLoader } from '@/components/ui/RhineLoader';
export interface GraphSkeletonProps {
  isLoading: boolean
}

export default function GraphSkeleton({ isLoading }: GraphSkeletonProps) {
  const { t } = useTranslation()
  if (!isLoading) return null
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-white/60 dark:bg-neutral-900/60 backdrop-blur-sm rounded-xl animate-fade-in z-50">
      <div className="text-center space-y-4">
        <RhineLoader size={64} decorative className="mx-auto" />
        <p className="text-sm text-neutral-500 dark:text-neutral-400 font-medium">{t('common.graphLoading')}</p>
        <p className="text-xs text-neutral-400 dark:text-neutral-400">{t('common.forceLayoutComputing')}</p>
      </div>
    </div>
  )
}
