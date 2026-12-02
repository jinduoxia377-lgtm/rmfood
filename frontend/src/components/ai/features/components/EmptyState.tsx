import React from 'react'
import { cn } from '@/lib/utils'
import { useTranslation } from 'react-i18next'
import { EmptyStateContent } from './EmptyStateContent'
import { StartConversationCard } from './StartConversationCard'
import '@/components/ai/features/styles/chat-core.css'
import '@/components/ai/features/styles/chat-interactions.css'
import '@/components/ai/features/styles/chat-accessibility.css'

export interface EmptyStateProps {
  title?: string
  subtitle?: string
  showStartCard?: boolean
  onStartClick?: () => void
  suggestions?: string[]
  className?: string
}

export const EmptyState = React.forwardRef<HTMLElement, EmptyStateProps>(({
  title,
  subtitle,
  showStartCard = true,
  onStartClick,
  suggestions,
  className,
}, ref) => {
  const { t } = useTranslation()
  const resolvedTitle = title ?? t('ai.empty.title')
  const resolvedSubtitle = subtitle ?? t('ai.empty.subtitle')
  return (
    <main
      id="empty-state-main"
      ref={ref}
      role="main"
      aria-label={t('ai.empty.chatAreaAria')}
      className={cn(
        'relative flex min-h-[40vh] flex-col items-center justify-center px-6 py-6',
        'sm:min-h-[45vh] sm:px-8 sm:py-7',
        'md:min-h-[50vh] md:py-8',
        'lg:min-h-[55vh]',
        'max-w-2xl mx-auto',
        'animate-[fadeInUp_0.5s_ease-out]',
        'bg-gradient-to-b from-white to-neutral-50/50',
        'dark:from-neutral-900 dark:to-neutral-950',
        'before:pointer-events-none before:absolute before:inset-0 before:bg-[radial-gradient(circle_at_50%_30%,rgba(99,102,241,0.05)_0%,transparent_70%)] dark:before:hidden',
        className,
      )}
    >
      {showStartCard ? (
        <div className="w-full animate-[scaleIn_0.4s_ease-out_0.1s_both]" role="region" aria-label={t('ai.empty.quickStartAria')}>
          <StartConversationCard
            onClick={onStartClick}
            suggestions={suggestions}
            title={resolvedTitle}
            subtitle={resolvedSubtitle}
          />
        </div>
      ) : (
        <section
          aria-labelledby="empty-state-title"
          className="w-full animate-[fadeInUp_0.6s_ease-out_0.1s_both]"
        >
          <EmptyStateContent
            title={resolvedTitle}
            subtitle={resolvedSubtitle}
            className="w-full"
          />
        </section>
      )}

      <div
        aria-live="polite"
        aria-atomic="true"
        className="es-live-region"
      >
        {title && t('ai.empty.currentStatus', { status: title })}
      </div>
    </main>
  )
})

EmptyState.displayName = 'EmptyState'

export default EmptyState
