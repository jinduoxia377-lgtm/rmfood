'use client'

import * as React from 'react'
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
      'fixed inset-0 z-[var(--z-modal-backdrop,1000)] bg-black/65 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
      className
    )}
    {...props}
  />
))
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName

/* ── maxWidth → 静态 class（Tailwind v4 静态扫描可见） ──────────────────────────
 * 原实现 `maxWidth && \`max-w-[${maxWidth}]\`` 有两个缺陷：
 *   ① 运行时拼接的任意值 class 永远不会被 Tailwind v4 扫描生成 → prop 完全失效；
 *   ② 基础类里已有 `max-w-lg`，即便生成了也可能被字母序/后写顺序吞掉（max-w-lg 排在
 *      max-w-md 之前），调用方拿到的仍是 lg 宽度。
 * 这里改为：档位名/max-w-* 片段 → 字面量 class（原样下发，扫描器可见）；
 * 任意 CSS 长度 → 内联 --dialog-max-w + 静态 clamp class；
 * 宽度上限同时用内联 maxWidth（长属性，不重置 min-width）作为唯一权威来源。 */
const DIALOG_WIDTH_STATIC: Record<string, string> = {
  xs: 'max-w-xs',
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-2xl',
  '2xl': 'max-w-2xl',
  '3xl': 'max-w-3xl',
  '4xl': 'max-w-4xl',
  '5xl': 'max-w-5xl',
  '6xl': 'max-w-6xl',
  '7xl': 'max-w-7xl',
  full: 'max-w-full',
  none: 'max-w-none',
}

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

/** 任意 CSS 长度走变量时使用的静态 class */
const DIALOG_VAR_WIDTH_CLASS = 'max-w-[min(100vw-2rem,var(--dialog-max-w,42rem))]'
/** 只限"不超视口"的兜底层（不承担档位语义） */
const DIALOG_VIEWPORT_GUARD_CLASS = 'max-w-[min(100vw-1rem,var(--dialog-abs-max-w))]'

const RE_MAX_W_TOKEN = /^((?:[\w-]+:)*)max-w-([\w./-]+|\[[^\]]+\])$/
const RE_CSS_LENGTH =
  /^(?:\d*\.?\d+(?:px|rem|em|vw|vh|dvh|svh|lvh|ch|ex|%|pt|cm|mm|in|q)?|-?(?:calc|min|max|clamp|var)\([^;{}]*\))$/i

/** 480px 断点：低于此值弹层为全屏（见 max-[479px]: 块），内联宽度上限须让位 */
const DIALOG_FULLSCREEN_QUERY = '(max-width: 479px)'

/** ≤479px 时内联 maxWidth 会压过 max-[479px]:max-w-none，故用媒体查询求值后跳过 */
function useDialogFullscreen(): boolean {
  const [fullscreen, setFullscreen] = React.useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(DIALOG_FULLSCREEN_QUERY).matches
      : false
  )
  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mql = window.matchMedia(DIALOG_FULLSCREEN_QUERY)
    const onChange = () => setFullscreen(mql.matches)
    onChange()
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }, [])
  return fullscreen
}

/** 把 maxWidth 规约成「字面量 class + 内联 maxWidth / CSS 变量」；纯函数、可单测 */
export function resolveDialogWidth(
  size: 'sm' | 'md' | 'lg' | 'xl' = 'md',
  maxWidth?: string,
  isMobile = false,
): { widthClass: string; style: React.CSSProperties } {
  const sizeClasses: Record<string, string> = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-2xl',
  }
  if (isMobile) return { widthClass: '', style: {} }

  const raw = (maxWidth ?? '').trim()
  const style: React.CSSProperties = {}

  if (!raw) {
    // 无覆盖：size 档位；内容超长时仍需收缩，故补 min-w-0 与内联上限
    const rem = DIALOG_WIDTH_REM[size] ?? '28rem'
    style.maxWidth = `min(calc(100vw - 2rem), ${rem})`
    return { widthClass: sizeClasses[size] ?? sizeClasses.md, style }
  }

  if (DIALOG_WIDTH_REM[raw]) {
    style.maxWidth = DIALOG_WIDTH_REM[raw] === 'none' ? 'none' : `min(calc(100vw - 2rem), ${DIALOG_WIDTH_REM[raw]})`
    return { widthClass: DIALOG_WIDTH_STATIC[raw], style }
  }

  if (RE_MAX_W_TOKEN.test(raw)) {
    // 已是 max-w-* 字面量片段（可含 sm:/lg: 跨断点）→ 原样下发
    if (!raw.includes(':')) {
      const token = raw.slice('max-w-'.length)
      const known = DIALOG_WIDTH_REM[token]
      if (known && known !== 'none') style.maxWidth = `min(calc(100vw - 2rem), ${known})`
      else if (!known && RE_CSS_LENGTH.test(token)) style.maxWidth = `min(calc(100vw - 2rem), ${token})`
    }
    return { widthClass: raw, style }
  }

  if (RE_CSS_LENGTH.test(raw)) {
    // 任意长度：静态 clamp class + 内联变量（class 可见，值由变量提供）
    ;(style as Record<string, string>)['--dialog-max-w'] = raw
    style.maxWidth = `min(calc(100vw - 2rem), ${raw})`
    return { widthClass: DIALOG_VAR_WIDTH_CLASS, style }
  }

  // 无法识别：不静默退回 lg 默认窄宽度
  return { widthClass: 'max-w-none', style }
}

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
    size?: 'sm' | 'md' | 'lg' | 'xl'
    maxWidth?: string
  }
>(({ className, children, size = 'md', maxWidth, style, ...props }, ref) => {
  const isMobile = useDialogFullscreen()
  const { t } = useTranslation()
  const width = resolveDialogWidth(size, maxWidth, isMobile)
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        ref={ref}
        style={{ ...width.style, ...style }}
        className={cn(
          /* 基础类：原 max-w-lg 已移出，宽度改由 size 档位 / maxWidth 决定（避免 max-w-lg 压掉 max-w-md） */
          'fixed left-[50%] top-[50%] z-[var(--z-modal-backdrop,1000)] w-full min-w-0 translate-x-[-50%] translate-y-[-50%] gap-4 rounded-2xl border bg-card p-6 shadow-lg duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-[48%] data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-[48%]',
          /* 视口兜底 + 档位/覆盖 class（全为字面量，扫描器可见） */
          DIALOG_VIEWPORT_GUARD_CLASS,
          width.widthClass,
          /* 高度上限用 dvh：移动端地址栏伸缩时 90vh 会超出可视区 */
          'max-h-[90dvh] overflow-hidden',
          /* P2 小屏适配：≤479px 切换为全屏（inset:0 铺满 + 去圆角/边框/阴影，
             底部安全区留白）。480px 以上保持原居中卡片。
             Tailwind 默认未生成 inset-0，故用 left/top/right/bottom-0 显式展开。 */
          'max-[479px]:left-0 max-[479px]:top-0 max-[479px]:right-0 max-[479px]:bottom-0 max-[479px]:translate-x-0 max-[479px]:translate-y-0 max-[479px]:max-w-none max-[479px]:max-h-none max-[479px]:rounded-none max-[479px]:border-0 max-[479px]:p-4 max-[479px]:pb-[max(1rem,env(safe-area-inset-bottom))] max-[479px]:shadow-none max-[479px]:data-[state=open]:slide-in-from-bottom max-[479px]:data-[state=closed]:slide-out-to-bottom',
          className
        )}
        {...props}
      >
        {/* 合并为单个子元素，避免 Radix Slot 报错 */}
        <div className="relative">
          {children}
          {/* A-11 触控目标：36×36 → 44×44（WCAG 2.5.5）。定位改 right-2/top-2：
              原 h-9 w-9 + right-4 的水平占用是 right-52px，44×44 + right-2 后
              左缘仍是 right-52px，标题可用宽度不变。无障碍名称走 i18n
              （原来 sr-only 硬编码英文 Close，中文界面会读英文）。 */}
          <DialogPrimitive.Close
            className="absolute right-2 top-2 inline-flex h-11 w-11 items-center justify-center rounded-lg opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none data-[state=open]:bg-accent data-[state=open]:text-muted-foreground"
            aria-label={t('common.close')}
          >
            <X className="h-[18px] w-[18px]" aria-hidden="true" />
          </DialogPrimitive.Close>
        </div>
      </DialogPrimitive.Content>
    </DialogPortal>
  )
})
DialogContent.displayName = DialogPrimitive.Content.displayName

const DialogHeader = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn('flex flex-col space-y-1.5 text-center sm:text-left', className)}
    {...props}
  />
)
DialogHeader.displayName = 'DialogHeader'

const DialogFooter = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      'flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2',
      className
    )}
    {...props}
  />
)
DialogFooter.displayName = 'DialogFooter'

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn('text-lg font-semibold leading-none tracking-tight', className)}
    {...props}
  />
))
DialogTitle.displayName = DialogPrimitive.Title.displayName

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn('text-sm text-muted-foreground', className)}
    {...props}
  />
))
DialogDescription.displayName = DialogPrimitive.Description.displayName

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
