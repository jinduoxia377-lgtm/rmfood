/**
 * 合作意向分诊 —— 状态/类型的视觉与文案元数据。
 *
 * 为什么单独一支：列表、详情、批量条、CSV 提示四处都要用同一套状态色与文案 key，
 * 复制三份必然会漂移。这里只放纯常量与纯函数，方便单测。
 */
import { Inbox, UserCheck, XCircle, type LucideIcon } from 'lucide-react'

import type { InquiryStatus, InquiryType } from '@/api/collaborationAdmin'

export const STATUS_ORDER: InquiryStatus[] = ['new', 'contacted', 'closed']

export interface StatusMeta {
  labelKey: string
  icon: LucideIcon
  /** 状态徽标：容器色 + 文本色（亮/暗都达 AA） */
  pill: string
  /** 圆点/强调条颜色 */
  dot: string
  /** 状态卡选中时的边框/背景 */
  activeCard: string
}

export const STATUS_META: Record<InquiryStatus, StatusMeta> = {
  new: {
    labelKey: 'pages.collaborationInquiries.statusNew',
    icon: Inbox,
    pill: 'bg-[var(--color-primary-container)] text-[var(--color-primary-text)]',
    dot: 'bg-[var(--color-primary-text)]',
    activeCard:
      'border-[var(--color-primary)] bg-[var(--color-primary-container)]',
  },
  contacted: {
    labelKey: 'pages.collaborationInquiries.statusContacted',
    icon: UserCheck,
    pill: 'bg-info-100 text-info-700 dark:bg-info-300/25 dark:text-info-700',
    dot: 'bg-info-500',
    activeCard: 'border-info-500 bg-info-100 dark:bg-info-300/20',
  },
  closed: {
    labelKey: 'pages.collaborationInquiries.statusClosed',
    icon: XCircle,
    pill: 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300',
    dot: 'bg-neutral-400',
    activeCard:
      'border-neutral-400 bg-neutral-100 dark:bg-neutral-800 dark:border-neutral-500',
  },
}

export const TYPE_ORDER: InquiryType[] = ['research', 'partnership', 'data', 'other']

export const TYPE_KEYS: Record<InquiryType, string> = {
  research: 'pages.collaborationInquiries.typeResearch',
  partnership: 'pages.collaborationInquiries.typePartnership',
  data: 'pages.collaborationInquiries.typeData',
  other: 'pages.collaborationInquiries.typeOther',
}

/** 未知状态兜底：历史脏数据不应让整页白屏。 */
export function statusMeta(status: string): StatusMeta {
  return STATUS_META[status as InquiryStatus] ?? STATUS_META.new
}

export function typeLabelKey(inquiryType: string): string {
  return TYPE_KEYS[inquiryType as InquiryType] ?? inquiryType
}

/**
 * 相对时间（「3 天前」/「2 小时前」）。
 *
 * 分诊关心的是「等了多久」，绝对时间放在详情与 title 里。
 * Intl.RelativeTimeFormat 自带三语词形，无需为 3 种语言各写一套。
 */
export function formatRelativeTime(iso: string, locale: string): string {
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ''

  const diffMs = then - Date.now()
  const absMs = Math.abs(diffMs)
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 31_536_000_000],
    ['month', 2_592_000_000],
    ['day', 86_400_000],
    ['hour', 3_600_000],
    ['minute', 60_000],
  ]

  try {
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
    for (const [unit, ms] of units) {
      if (absMs >= ms) return rtf.format(Math.round(diffMs / ms), unit)
    }
    return rtf.format(Math.round(diffMs / 60_000), 'minute')
  } catch {
    return new Date(iso).toLocaleString(locale)
  }
}

/** 绝对时间：详情与 title 用，避免相对时间丢失精确信息。 */
export function formatAbsoluteTime(iso: string, locale: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '-'
  return date.toLocaleString(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** 已经等待了多久（详情用，带「等待中」语义）。 */
export function formatWaiting(iso: string, locale: string): string {
  return formatRelativeTime(iso, locale)
}
