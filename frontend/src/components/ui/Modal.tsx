'use client'

import * as React from 'react'
import { useEffect, useRef, useState } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'

const Dialog = DialogPrimitive.Root
const DialogTrigger = DialogPrimitive.Trigger
const DialogPortal = DialogPrimitive.Portal
const DialogClose = DialogPrimitive.Close

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      'fixed inset-0 z-[1000] bg-black/60 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
      className
    )}
    {...props}
  />
))
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName

/* ── maxWidth / maxHeight → 静态 class + 内联 style（Tailwind v4 静态扫描可见） ─────
 * 背景：Tailwind v4 只识别源码里的**字面量** class，运行时拼出的 `max-w-[${maxWidth}]`
 * 不会被生成 —— 之前"传了 maxWidth 就生效"只是巧合。同样关键的是：v4 按类名字母序输出，
 * `.max-w-lg` 排在 `.max-w-2xl` 之前，所以"后写"字面量也不保证胜出（跨断点 lg:/sm:
 * 更是只能靠源码顺序）。因此这里把 props 规约成两类东西：
 *
 *   A. 固定、字面量的 class（供扫描器生成，永不随运行时值变化）：
 *        · size 档位               → max-w-sm / max-w-md / max-w-lg / max-w-[min(...&lt;42rem)]
 *        · maxWidth 任意 CSS 长度  → max-w-[min(100vw-2rem,var(--dialog-max-w,42rem))]
 *        · maxHeight 任意 CSS 长度 → max-h-[min(90dvh,var(--dialog-max-h))]
 *        · 基线高度                → max-h-[90dvh]（dvh 随移动端地址栏伸缩；90vh 会裁掉底部按钮）
 *
 *   B. 内联 style（唯一、无层叠歧义、不受字母序影响）：
 *        · --dialog-max-w / --dialog-max-h：由调用方传入的任意值填充
 *        · maxWidth：宽度上限的**唯一权威**来源
 *
 * 为什么宽度上限走内联 maxWidth 而不是 class：
 *   宽度上限只能用 `max-width`（长属性）表达。如果用 `max-w-*`（即 `max-width` 简写）
 *   去"覆盖"一个已存在的 max-width，简写会连 min-width 一起重置为初始值，超长表格 /
 *   不换行内容会把弹窗重新撑破视口。内联 max-width 是长属性，只覆盖宽度上限本身。
 *
 * 为什么 max-w-none 需媒体查询特判：inline `maxWidth` 会压过 `max-[479px]:max-w-none`，
 *   所以全屏与否由 480px media query 求值（useDialogFullscreen）传入 —— 全屏时不吃内联宽度。 */

/** 任意长度走 CSS 变量时使用的静态 class（字面量，扫描器可见） */
const DIALOG_VAR_WIDTH_CLASS = 'max-w-[min(100vw-2rem,var(--dialog-max-w,42rem))]'
const DIALOG_VAR_HEIGHT_CLASS = 'max-h-[min(90dvh,var(--dialog-max-h))]'
/** 基线高度（始终写在覆盖项之前，twMerge 亦以最后一个无前缀 max-h-* 为准） */
const DIALOG_BASE_HEIGHT_CLASS = 'max-h-[90dvh]'
/** 兜底层：只限制"不超出视口"，不承担档位语义；max-w-* 长度可安全叠加（都在 8px 内层） */
const DIALOG_VIEWPORT_GUARD_CLASS = 'max-w-[min(100vw-1rem,var(--dialog-abs-max-w))]'

/** size 档位 → 字面量 class（xl 对齐原 max-w-2xl=42rem，并以 100vw-2rem 封顶） */
const DIALOG_WIDTH_STATIC: Record<string, string> = {
  xs: 'max-w-xs',
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: DIALOG_VAR_WIDTH_CLASS,
  '2xl': 'max-w-2xl',
  '3xl': 'max-w-3xl',
  '4xl': 'max-w-4xl',
  '5xl': 'max-w-5xl',
  '6xl': 'max-w-6xl',
  '7xl': 'max-w-7xl',
  full: 'max-w-full',
  none: 'max-w-none',
}

/** size 档位 / Tailwind 宽度 token → 内联 maxWidth（与 DIALOG_WIDTH_STATIC 一一对应） */
const DIALOG_WIDTH_REM: Record<string, string> = {
  xs: '20rem',
  sm: '24rem',
  md: '28rem',
  lg: '32rem',
  xl: '42rem',
  '2xl': '42rem',
  '3xl': '48rem',
  '4xl': '56rem',
  '5xl': '64rem',
  '6xl': '72rem',
  '7xl': '80rem',
  full: '100%',
  none: 'none',
}

/** max-w-<token>，token 可为 Tailwind 比例名或任意值 */
const RE_MAX_W_TOKEN = /^((?:[\w-]+:)*)max-w-([\w./-]+|\[[^\]]+\])$/
/** max-h-<token> */
const RE_MAX_H_TOKEN = /^((?:[\w-]+:)*)max-h-([\w./-]+|\[[^\]]+\])$/
/** 单个 CSS 长度字面量：140px / 85vw / 56rem / calc() / min() / clamp() / var() … */
const RE_CSS_LENGTH =
  /^(?:\d*\.?\d+(?:px|rem|em|vw|vh|dvh|svh|lvh|ch|ex|%|pt|cm|mm|in|q)?|-?(?:calc|min|max|clamp|var)\([^;{}]*\))$/i

/** 480px 断点：低于此值弹层为全屏（见 max-[479px]: 块），内联宽度上限须让位 */
const DIALOG_FULLSCREEN_QUERY = '(max-width: 479px)'

export interface DialogSizing {
  /** 追加到 className 的 class（全部为字面量） */
  widthClass: string
  heightClass: string
  /** 内联样式：仅含 --dialog-max-w / --dialog-max-h / maxWidth；全屏时为 {} */
  style: React.CSSProperties
}

/**
 * 把 maxWidth / maxHeight 规约成「字面量 class + 内联 CSS 变量 / maxWidth」。
 * 纯函数、无 DOM 依赖，便于单测；isMobile 由调用方按 480px 断点求值传入。
 */
export function resolveDialogSizing(
  size: 'sm' | 'md' | 'lg' | 'xl' = 'md',
  maxWidth?: string,
  maxHeight?: string,
  isMobile = false,
): DialogSizing {
  /* 全屏模式（≤479px）：宽度交给 max-[479px]: 块，内联 maxWidth 会压过 max-w-none，
     导致手机上无法全屏。宽度上限整段跳过，高度同样让位给 max-h-none。 */
  if (isMobile) {
    const h = (maxHeight ?? '').trim()
    const style: React.CSSProperties = {}
    if (h && RE_CSS_LENGTH.test(h)) (style as Record<string, string>)['--dialog-max-h'] = h
    return { widthClass: '', heightClass: h && RE_MAX_H_TOKEN.test(h) ? h : '', style }
  }

  const style: React.CSSProperties = {}
  const rawWidth = (maxWidth ?? '').trim()
  const rawHeight = (maxHeight ?? '').trim()

  /* ── 宽度上限（内联 maxWidth 是唯一权威来源） ── */
  let widthClass = DIALOG_WIDTH_STATIC[size]
  let tierRem: string | undefined = DIALOG_WIDTH_REM[size]

  if (rawWidth) {
    if (DIALOG_WIDTH_REM[rawWidth]) {
      // ① 文档化档位名：sm / md / lg / xl / 2xl / full / none …
      widthClass = DIALOG_WIDTH_STATIC[rawWidth]
      tierRem = DIALOG_WIDTH_REM[rawWidth]
    } else if (RE_MAX_W_TOKEN.test(rawWidth)) {
      // ② 已是 max-w-* class 片段（可能含 sm:/lg: 跨断点）→ 原样下发；单值同时内联
      widthClass = rawWidth
      if (!rawWidth.includes(':')) {
        const token = rawWidth.slice('max-w-'.length)
        tierRem = DIALOG_WIDTH_REM[token] ?? (RE_CSS_LENGTH.test(token) ? token : undefined)
      } else {
        tierRem = undefined
      }
    } else if (RE_CSS_LENGTH.test(rawWidth)) {
      // ③ 任意 CSS 长度：内联 CSS 变量 + 静态 clamp class
      widthClass = DIALOG_VAR_WIDTH_CLASS
      ;(style as Record<string, string>)['--dialog-max-w'] = rawWidth
      tierRem = rawWidth
    } else {
      // ④ 无法识别：不静默退回 size 的窄宽度；退化为「不超视口」+ 交由 className 兜底
      widthClass = 'max-w-none'
      tierRem = undefined
    }
  }

  // 期望宽未知（max-w-none / 无法识别）→ 不封顶，只保留视口兜底。
  const desired = tierRem && tierRem !== 'none' ? tierRem : undefined
  if (desired) style.maxWidth = `min(calc(100vw - 2rem), ${desired})`

  /* ── 高度上限（max-h-* 短属性，class 可控；基线在前、覆盖项在后） ── */
  let heightClass = DIALOG_BASE_HEIGHT_CLASS
  if (rawHeight) {
    if (RE_MAX_H_TOKEN.test(rawHeight)) {
      heightClass = rawHeight
    } else if (RE_CSS_LENGTH.test(rawHeight)) {
      heightClass = DIALOG_VAR_HEIGHT_CLASS
      ;(style as Record<string, string>)['--dialog-max-h'] = rawHeight
    }
  }

  return { widthClass, heightClass, style }
}

/** 订阅 480px 断点；SSR / 首帧安全（默认 false = 非全屏，与视觉基线一致） */
function useDialogFullscreen(): boolean {
  const [fullscreen, setFullscreen] = React.useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(DIALOG_FULLSCREEN_QUERY).matches
      : false
  )
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mql = window.matchMedia(DIALOG_FULLSCREEN_QUERY)
    const onChange = () => setFullscreen(mql.matches)
    onChange()
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }, [])
  return fullscreen
}

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
    size?: 'sm' | 'md' | 'lg' | 'xl'
    maxWidth?: string
    maxHeight?: string
  }
>(({ className, children, size = 'md', maxWidth, maxHeight, style, ...props }, ref) => {
  const isMobile = useDialogFullscreen()
  /* 关闭按钮的无障碍名称要走 i18n：这个组件是全站弹层原语，
     英文/德文界面上「关闭」是唯一一句中文，屏幕阅读器会读错语言。 */
  const { t } = useTranslation()
  const sizing = resolveDialogSizing(size, maxWidth, maxHeight, isMobile)
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        ref={ref}
        style={{ ...sizing.style, ...style }}
        className={cn(
          'fixed left-[50%] top-[50%] z-[var(--z-modal-content,1001)] w-full translate-x-[-50%] translate-y-[-50%] rounded-2xl border bg-card shadow-2xl duration-200',
          'data-[state=open]:animate-in data-[state=closed]:animate-out',
          'data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
          'data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95',
          /* 宽度：min-w-0 让内容可收缩；基线 clamp + 档位字面量 class（内联 maxWidth 定上限） */
          'min-w-0',
          DIALOG_VIEWPORT_GUARD_CLASS,
          sizing.widthClass,
          /* 高度：基线在前，覆盖项在后（twMerge 对无前缀同类取最后一个） */
          DIALOG_BASE_HEIGHT_CLASS,
          sizing.heightClass,
          'overflow-hidden flex flex-col',
          /* 移动端小屏（≤479px）：切换为全屏底部弹层，避免通栏贴边、适配安全区 */
          'max-[479px]:left-0 max-[479px]:top-0 max-[479px]:right-0 max-[479px]:bottom-0 max-[479px]:translate-x-0 max-[479px]:translate-y-0 max-[479px]:max-w-none max-[479px]:max-h-none max-[479px]:rounded-none max-[479px]:border-0 max-[479px]:shadow-none max-[479px]:pb-[max(env(safe-area-inset-bottom),1rem)] max-[479px]:data-[state=open]:slide-in-from-bottom max-[479px]:data-[state=closed]:slide-out-to-bottom',
          className
        )}
        {...props}
      >
        {children}
        {/* 统一右上角关闭按钮（DialogContent 原语级补齐，避免弹层缺失关闭入口）
            A-11 触控目标：32×32 → 44×44（WCAG 2.5.5）。定位改 right-2/top-2 是
            刻意的：原 h-8 w-8 + right-4 的**水平占用**是 right-52px，改成
            44×44 + right-2 后左缘仍是 right-52px —— 标题可用宽度一分不变，
            不会让已有弹层标题撞到按钮；视觉上只是贴近角 8px。
            无障碍名称改走 i18n（原来硬编码中文「关闭」，英文/德文界面念中文）。 */}
        <DialogPrimitive.Close
          className="absolute right-2 top-2 z-20 flex h-11 w-11 items-center justify-center rounded-lg opacity-70 transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
          aria-label={t('common.close')}
        >
          <X className="h-[18px] w-[18px]" aria-hidden="true" />
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPortal>
  )
})
DialogContent.displayName = DialogPrimitive.Content.displayName

const DialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('flex flex-col space-y-1.5 text-center sm:text-left p-6 pb-0', className)} {...props} />
)
DialogHeader.displayName = 'DialogHeader'

const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2 p-6 pt-0', className)} {...props} />
)
DialogFooter.displayName = 'DialogFooter'

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title ref={ref} className={cn('text-lg font-semibold leading-none tracking-tight', className)} {...props} />
))
DialogTitle.displayName = DialogPrimitive.Title.displayName

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description ref={ref} className={cn('text-sm text-muted-foreground', className)} {...props} />
))
DialogDescription.displayName = DialogPrimitive.Description.displayName

export interface ModalProps {
  open: boolean
  onClose: () => void
  title?: string
  description?: string
  children: React.ReactNode
  className?: string
  size?: 'sm' | 'md' | 'lg' | 'xl'
  maxWidth?: string
  maxHeight?: string
}

export function Modal({ open, onClose, title, description, children, className, size = 'md', maxWidth, maxHeight }: ModalProps) {
  const previousActiveElement = useRef<HTMLElement | null>(null)
  const [mounted, setMounted] = useState(false)
  const { t } = useTranslation()

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true)
  }, [])
  useEffect(() => {
    if (!open) return
    previousActiveElement.current = document.activeElement as HTMLElement
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = ''; previousActiveElement.current?.focus() }
  }, [open])

  if (!open || !mounted) return null

  return (
    <Dialog open={open} onOpenChange={(isOpen: boolean) => !isOpen && onClose()}>
      <DialogContent ref={undefined} size={size} maxWidth={maxWidth} maxHeight={maxHeight} className={className}
        onOpenAutoFocus={(e: Event) => e.preventDefault()} onInteractOutside={(e: Event) => e.preventDefault()}>
        {/* 这里原本还有一个自绘的 32×32 关闭按钮，与 DialogContent 内置的那个
            完全同坐标、同尺寸，只是它带不透明底色。两者叠在一起时看不出来，
            但内置按钮按 A-11 抬到 44×44 后，外层那块不透明的 32×32 白底就会
            露在 44 命中区里、出现「一大一小两个圆角块」。内置按钮点击同样走
            Radix Close → onOpenChange(false) → onClose()，删掉不丢功能。 */}
        {(title || description) && (
          <DialogHeader>
            {title && <DialogTitle>{title}</DialogTitle>}
            {description && <DialogDescription>{description}</DialogDescription>}
          </DialogHeader>
        )}
        <div className="flex-1 overflow-auto px-6 pb-6">
          {children}
        </div>
        {children && (
          <DialogFooter>
            <button
              onClick={onClose}
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg px-4 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
            >
              {t('common.close')}
            </button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogClose,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
}
