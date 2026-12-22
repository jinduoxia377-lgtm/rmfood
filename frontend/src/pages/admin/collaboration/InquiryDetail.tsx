/**
 * 合作意向详情 —— 一个组件，两种容器。
 *
 * - ≥1200px：作为列表右侧常驻面板（sticky）。
 * - <1200px：由页面包进右侧 Sheet（Dialog）复用同一份内容。
 *
 * 为什么必须存在这一层：首页表单允许 4000 字意向说明，列表里的
 * line-clamp 只能算摘要；分诊的核心动作是「读完整段 → 决定联系/关闭」，
 * 没有稳定的阅读面，工作流就不成立。
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  AlertCircle,
  Building2,
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Globe2,
  Hash,
  Loader2,
  Mail,
  Phone,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { useToastStore } from '@/stores/toastStore'
import type { CollaborationInquiry, InquiryStatus } from '@/api/collaborationAdmin'
import { StatusPill, TypeBadge } from './InquiryBadges'
import { formatAbsoluteTime } from './meta'

interface InquiryDetailProps {
  inquiry: CollaborationInquiry
  locale: string
  busy: boolean
  errorText: string | null
  onStatus: (status: InquiryStatus) => void
  onPrev?: () => void
  onNext?: () => void
  hasPrev: boolean
  hasNext: boolean
  /** 放在右侧 Sheet 里时，给 DialogContent 自带的关闭按钮让出右上角。 */
  sheet?: boolean
  className?: string
}

const STATUS_ACTION_ICONS: Record<InquiryStatus, typeof Check> = {
  new: RotateCcw,
  contacted: Check,
  closed: AlertCircle,
}

export function InquiryDetail({
  inquiry,
  locale,
  busy,
  errorText,
  onStatus,
  onPrev,
  onNext,
  hasPrev,
  hasNext,
  sheet = false,
  className,
}: InquiryDetailProps) {
  const { t } = useTranslation()
  const addToast = useToastStore((state) => state.addToast)
  const [confirming, setConfirming] = useState<InquiryStatus | null>(null)
  const confirmButtonRef = useRef<HTMLButtonElement | null>(null)

  // 切换到另一条线索时由父组件用 key 重建本组件，二次确认自然不会残留。
  useEffect(() => {
    if (confirming) confirmButtonRef.current?.focus()
  }, [confirming])

  const actions: { to: InquiryStatus; labelKey: string; tone: 'primary' | 'ghost' | 'danger' }[] =
    inquiry.status === 'new'
      ? [
          {
            to: 'contacted',
            labelKey: 'pages.collaborationInquiries.actionContacted',
            tone: 'primary',
          },
          {
            to: 'closed',
            labelKey: 'pages.collaborationInquiries.actionClosed',
            tone: 'danger',
          },
        ]
      : inquiry.status === 'contacted'
        ? [
            {
              to: 'closed',
              labelKey: 'pages.collaborationInquiries.actionClosed',
              tone: 'danger',
            },
            {
              to: 'new',
              labelKey: 'pages.collaborationInquiries.actionReopen',
              tone: 'ghost',
            },
          ]
        : [
            {
              to: 'new',
              labelKey: 'pages.collaborationInquiries.actionReopen',
              tone: 'primary',
            },
          ]

  async function copyValue(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value)
      addToast({
        type: 'success',
        title: t('pages.collaborationInquiries.copied'),
        message: label,
      })
    } catch {
      // 非安全上下文 / 权限拒绝：明确告知，避免用户以为已复制。
      addToast({
        type: 'error',
        title: t('pages.collaborationInquiries.copyFailed'),
      })
    }
  }

  async function copyAll() {
    const lines = [
      inquiry.name,
      inquiry.email,
      inquiry.phone ?? '',
      inquiry.organization ?? '',
      '',
      inquiry.message,
    ].filter((line) => line !== '')
    await copyValue(lines.join('\n'), t('pages.collaborationInquiries.copyAll'))
  }

  return (
    <div className={cn('flex h-full min-h-0 flex-col', className)}>
      {/* 头部：姓名 + 状态 + 类型 + 导航 */}
      <header
        className={cn(
          'flex items-start gap-3 border-b border-[var(--border-color)] px-4 py-3.5 sm:px-5',
          sheet && 'pr-14 sm:pr-14',
        )}
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-lg font-semibold text-[var(--text-primary)]">
              {inquiry.name}
            </h2>
            <StatusPill status={inquiry.status} />
            <TypeBadge inquiryType={inquiry.inquiry_type} />
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-muted)]">
            {inquiry.organization ? (
              <span className="inline-flex min-w-0 items-center gap-1">
                <Building2 size={12} className="shrink-0" aria-hidden="true" />
                <span className="truncate">{inquiry.organization}</span>
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1">
              <CalendarClock size={12} aria-hidden="true" />
              {formatAbsoluteTime(inquiry.created_at, locale)}
            </span>
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onPrev}
            disabled={!hasPrev}
            aria-label={t('pages.collaborationInquiries.prevInquiry')}
            title={t('pages.collaborationInquiries.prevInquiry')}
            className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-Apple-sm)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-tertiary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            onClick={onNext}
            disabled={!hasNext}
            aria-label={t('pages.collaborationInquiries.nextInquiry')}
            title={t('pages.collaborationInquiries.nextInquiry')}
            className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-Apple-sm)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-tertiary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </header>

      {/* 正文 */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">
        <section aria-labelledby="collab-detail-contact">
          <div className="flex items-center justify-between gap-2">
            <h3
              id="collab-detail-contact"
              className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
            >
              {t('pages.collaborationInquiries.contactHeading')}
            </h3>
            <button
              type="button"
              onClick={copyAll}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-[var(--radius-Apple-sm)] px-2 text-xs text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
            >
              <Copy size={12} aria-hidden="true" />
              {t('pages.collaborationInquiries.copyAll')}
            </button>
          </div>

          <dl className="mt-2 divide-y divide-[var(--border-color)]/60 rounded-[var(--radius-Apple-md)] border border-[var(--border-color)]/60 bg-[var(--bg-tertiary)]/40">
            <ContactRow
              icon={<Mail size={14} aria-hidden="true" />}
              label={t('pages.collaborationInquiries.fieldEmail')}
              value={inquiry.email}
              href={`mailto:${inquiry.email}`}
              copyLabel={t('pages.collaborationInquiries.copyEmail')}
              onCopy={() => copyValue(inquiry.email, t('pages.collaborationInquiries.copyEmail'))}
            />
            {inquiry.phone ? (
              <ContactRow
                icon={<Phone size={14} aria-hidden="true" />}
                label={t('pages.collaborationInquiries.fieldPhone')}
                value={inquiry.phone}
                href={`tel:${inquiry.phone.replace(/\s+/g, '')}`}
                copyLabel={t('pages.collaborationInquiries.copyPhone')}
                onCopy={() =>
                  copyValue(inquiry.phone!, t('pages.collaborationInquiries.copyPhone'))
                }
              />
            ) : null}
            {inquiry.organization ? (
              <ContactRow
                icon={<Building2 size={14} aria-hidden="true" />}
                label={t('pages.collaborationInquiries.fieldOrganization')}
                value={inquiry.organization}
                copyLabel={t('pages.collaborationInquiries.copyOrg')}
                onCopy={() =>
                  copyValue(inquiry.organization!, t('pages.collaborationInquiries.copyOrg'))
                }
              />
            ) : null}
          </dl>
        </section>

        <section className="mt-5" aria-labelledby="collab-detail-message">
          <h3
            id="collab-detail-message"
            className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
          >
            {t('pages.collaborationInquiries.messageHeading')}
          </h3>
          <p className="mt-2 whitespace-pre-wrap break-words rounded-[var(--radius-Apple-md)] border border-[var(--border-color)]/60 bg-[var(--bg-secondary)] p-3.5 text-sm leading-6 text-[var(--text-primary)]">
            {inquiry.message}
          </p>
        </section>

        <section className="mt-5" aria-labelledby="collab-detail-meta">
          <h3
            id="collab-detail-meta"
            className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
          >
            {t('pages.collaborationInquiries.metaHeading')}
          </h3>
          <dl className="mt-2 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
            <MetaItem
              icon={<CalendarClock size={12} aria-hidden="true" />}
              label={t('pages.collaborationInquiries.submittedAt')}
              value={formatAbsoluteTime(inquiry.created_at, locale)}
            />
            <MetaItem
              icon={<CalendarClock size={12} aria-hidden="true" />}
              label={t('pages.collaborationInquiries.updatedAt')}
              value={formatAbsoluteTime(inquiry.updated_at, locale)}
            />
            <MetaItem
              icon={<Hash size={12} aria-hidden="true" />}
              label={t('pages.collaborationInquiries.idLabel')}
              value={`#${inquiry.id}`}
            />
            <MetaItem
              icon={<Globe2 size={12} aria-hidden="true" />}
              label={t('pages.collaborationInquiries.ip')}
              value={inquiry.ip_address ?? '-'}
            />
          </dl>

          <p className="mt-2 flex items-start gap-1.5 text-xs text-[var(--text-muted)]">
            <ShieldCheck
              size={13}
              className="mt-0.5 shrink-0 text-[var(--color-success-text)]"
              aria-hidden="true"
            />
            {t('pages.collaborationInquiries.consentNote')}
          </p>
        </section>
      </div>

      {/* 状态流转 */}
      <footer className="border-t border-[var(--border-color)] px-4 py-3 sm:px-5">
        {errorText ? (
          <p
            role="alert"
            className="mb-2 flex items-start gap-1.5 text-xs text-[var(--color-error-text)]"
          >
            <AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            {errorText}
          </p>
        ) : null}

        {confirming ? (
          <div
            role="group"
            aria-label={t('pages.collaborationInquiries.confirmAction')}
            className="rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)] bg-[var(--bg-tertiary)] p-2.5"
          >
            <p className="text-xs text-[var(--text-secondary)]">
              {confirming === 'closed'
                ? t('pages.collaborationInquiries.confirmClose')
                : t('pages.collaborationInquiries.confirmReopen')}
            </p>
            <div className="mt-2 flex items-center gap-2">
              <button
                ref={confirmButtonRef}
                type="button"
                disabled={busy}
                onClick={() => {
                  onStatus(confirming)
                  setConfirming(null)
                }}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-[var(--radius-Apple-sm)] bg-[var(--color-danger-surface)] px-3 text-sm font-medium text-white transition-colors hover:bg-[var(--color-danger-surface-deep)] disabled:opacity-50"
              >
                {busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : null}
                {t('pages.collaborationInquiries.confirm')}
              </button>
              <button
                type="button"
                onClick={() => setConfirming(null)}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)] px-3 text-sm text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-secondary)]"
              >
                {t('pages.collaborationInquiries.cancel')}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {actions.map((action) => {
              const Icon = STATUS_ACTION_ICONS[action.to]
              const needsConfirm = action.to === 'closed' || action.to === 'new'
              return (
                <button
                  key={action.to}
                  type="button"
                  disabled={busy}
                  onClick={() => (needsConfirm ? setConfirming(action.to) : onStatus(action.to))}
                  className={cn(
                    'inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-[var(--radius-Apple-sm)] px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] disabled:cursor-not-allowed disabled:opacity-50',
                    action.tone === 'primary' &&
                      'bg-[var(--color-primary-surface)] text-white hover:bg-[var(--color-primary-surface-hover)]',
                    action.tone === 'danger' &&
                      'border border-[var(--color-error-border)] text-[var(--color-error-text)] hover:bg-[var(--color-error-bg)]',
                    action.tone === 'ghost' &&
                      'border border-[var(--border-color)] text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]',
                  )}
                >
                  {busy ? (
                    <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Icon size={14} aria-hidden="true" />
                  )}
                  {t(action.labelKey)}
                </button>
              )
            })}
          </div>
        )}

      </footer>
    </div>
  )
}

function ContactRow({
  icon,
  label,
  value,
  href,
  copyLabel,
  onCopy,
}: {
  icon: ReactNode
  label: string
  value: string
  href?: string
  copyLabel: string
  onCopy: () => void
}) {
  return (
    <div className="flex items-center gap-2 px-3 py-2.5">
      <span className="shrink-0 text-[var(--text-muted)]">{icon}</span>
      <dt className="sr-only">{label}</dt>
      <dd className="min-w-0 flex-1">
        {href ? (
          <a
            href={href}
            className="block truncate text-sm text-[var(--color-primary-text)] hover:underline"
            title={value}
          >
            {value}
          </a>
        ) : (
          <span className="block truncate text-sm text-[var(--text-primary)]" title={value}>
            {value}
          </span>
        )}
      </dd>
      <button
        type="button"
        onClick={onCopy}
        aria-label={copyLabel}
        title={copyLabel}
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-Apple-sm)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
      >
        <Copy size={14} aria-hidden="true" />
      </button>
    </div>
  )
}

function MetaItem({
  icon,
  label,
  value,
}: {
  icon: ReactNode
  label: string
  value: string
}) {
  return (
    <div className="min-w-0 rounded-[var(--radius-Apple-sm)] bg-[var(--bg-tertiary)]/50 px-2.5 py-2">
      <dt className="flex items-center gap-1 text-[var(--text-muted)]">
        {icon}
        {label}
      </dt>
      <dd className="mt-0.5 truncate text-[var(--text-primary)]" title={value}>
        {value}
      </dd>
    </div>
  )
}
