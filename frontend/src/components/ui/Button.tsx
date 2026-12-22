import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'
import { RhineLoader } from './RhineLoader'

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 active:scale-95 [@media(hover:hover)]:hover:scale-105 [&_svg]:pointer-events-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90',
        primary: 'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90',
        destructive: 'bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90',
        danger: 'bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90',
        outline: 'border border-input bg-background hover:bg-accent hover:text-accent-foreground',
        secondary: 'bg-secondary text-secondary-foreground shadow-sm hover:bg-secondary/80',
        ghost: 'hover:bg-accent hover:text-accent-foreground',
        link: 'text-primary underline-offset-4 hover:underline',
        success: 'bg-success text-success-foreground shadow-sm hover:bg-success/90',
        warning: 'bg-warning text-warning-foreground shadow-sm hover:bg-warning/90',
        ai: 'bg-gradient-to-r from-[var(--color-accent-surface)] to-[var(--color-primary-surface)] text-white shadow-md hover:shadow-lg',
        amber: 'bg-warning text-warning-foreground shadow-sm hover:bg-warning/90',
        glass: 'backdrop-blur-md bg-white/90 dark:bg-[var(--bg-surface-container)] border border-white/40 dark:border-neutral-500/30 text-neutral-800 dark:text-neutral-100 shadow-lg hover:bg-white dark:hover:bg-neutral-900/80',
      },
      /* A-10 触控目标（10/10 判据）：原 h-9(36px) / h-8(32px) / icon 36×36
         均低于 WCAG 2.5.5 的 44×44，实测仪表盘 18 个可交互元素不达标。
         统一把最小触控区抬到 44×44；lg(h-11=44) / xl(h-12=48) 本就达标，保持不动。
         `link` 变体用于行内链接时可在调用处用 size="none" 规避（见下方）。 */
      size: {
        default: 'min-h-[44px] px-4 py-2 text-sm',
        md: 'min-h-[44px] px-4 py-2 text-sm',
        sm: 'min-h-[44px] rounded-full px-4 text-xs',
        lg: 'h-11 rounded-full px-8 text-base',
        xl: 'h-12 rounded-full px-10 text-base',
        icon: 'min-w-[44px] min-h-[44px]',
        none: '',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
)

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean
  loading?: boolean
  icon?: React.ReactNode
  iconRight?: React.ReactNode
  fullWidth?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, loading, asChild = false, children, disabled, fullWidth, ...props }, ref) => {
    // loading 状态下不能使用 asChild，否则 Slot 会收到多个子元素而崩溃
    const Comp = (asChild && !loading) ? Slot : 'button'
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }), fullWidth && 'w-full')}
        ref={ref}
        disabled={disabled || loading}
        aria-disabled={disabled || loading || undefined}
        aria-busy={loading || undefined}
        {...props}
      >
        {loading ? (
          <span className="inline-flex items-center gap-2">
            <RhineLoader size="xs" tone="current" decorative />
            {children}
          </span>
        ) : (
          children
        )}
      </Comp>
    )
  }
)
Button.displayName = 'Button'

export { Button, buttonVariants }
