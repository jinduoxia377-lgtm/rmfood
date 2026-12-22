/**
 * 合作意向分诊 —— 状态徽标 / 类型徽标。
 *
 * 与 AuditLogPage 的「操作标签」同一套视觉：圆角小标签 + 圆点，
 * 只是把状态色收敛到 meta.ts 一处。
 */
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'
import type { InquiryStatus } from '@/api/collaborationAdmin'
import { statusMeta, typeLabelKey } from './meta'

export function StatusPill({
  status,
  className,
  size = 'md',
}: {
  status: InquiryStatus
  className?: string
  size?: 'sm' | 'md'
}) {
  const { t } = useTranslation()
  const meta = statusMeta(status)

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full font-medium',
        size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-xs',
        meta.pill,
        className,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', meta.dot)} aria-hidden="true" />
      {t(meta.labelKey)}
    </span>
  )
}

export function TypeBadge({ inquiryType }: { inquiryType: string }) {
  const { t } = useTranslation()
  return (
    <span className="inline-flex items-center rounded-full border border-[var(--border-color)] bg-[var(--bg-tertiary)] px-2 py-0.5 text-xs text-[var(--text-secondary)]">
      {t(typeLabelKey(inquiryType))}
    </span>
  )
}
