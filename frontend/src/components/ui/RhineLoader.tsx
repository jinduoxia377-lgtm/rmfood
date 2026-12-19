/**
 * RhineLoader — 莱茵分子专属环形加载指示器
 *
 * 设计基线：Material Design 3 Circular Progress Indicator
 *   · 48 × 48 画布，r = 20，4px 描边（8.33%），圆头端点
 *   · 双阶段圆弧伸缩 + 360° 匀速旋转 + 四色品牌序列
 *   · 非确定进度使用 role="progressbar"（不提供 aria-valuenow）
 *
 * 品牌定制：
 *   · 圆弧 10%–72%，圆弧断点永久 ≥28%，断点由淡色底轨承托
 *   · 蓝 → 红 → 黄 → 绿四色矿物序列，绿色以品牌青瓷为锚点
 *   · 线宽随尺寸光学补偿，16px 仍保有 2px 视觉重量
 *   · 全部颜色 / 线宽 / 时长均为 CSS 变量，支持主题与调用方覆写
 *
 * @example
 * <RhineLoader size="xl" text="正在生成配方…" label="正在生成配方" />
 * <RhineLoader size="xs" tone="current" decorative /> // 按钮内联
 */
import * as React from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'

export type RhineLoaderSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl'
export type RhineLoaderTone = 'brand' | 'current'

const SIZE_PX: Record<RhineLoaderSize, number> = {
  xs: 16,
  sm: 20,
  md: 24,
  lg: 32,
  xl: 48,
}

export interface RhineLoaderProps extends Omit<React.HTMLAttributes<HTMLSpanElement>, 'children'> {
  /** 预设尺寸或 12–96 之间的像素值；默认 md（24px） */
  size?: RhineLoaderSize | number
  /** brand = 四色品牌序列；current = 单色 currentColor（按钮 / 彩色底） */
  tone?: RhineLoaderTone
  /** 无障碍名称；未提供时回退到 text，再回退到 common.loading */
  label?: string
  /** 可见说明文字，渲染在环下方 */
  text?: string
  /** 可选品牌眉标，渲染在说明文字上方（如 RHINE MOLECULAR） */
  eyebrow?: string
  /** 渲染为固定全屏遮罩（Material scrim） */
  fullscreen?: boolean
  /** 是否显示淡色底轨，默认 true */
  track?: boolean
  /** 纯装饰：不暴露 progressbar 角色，供已有 aria-busy 的按钮使用 */
  decorative?: boolean
  /** 描边宽度（CSS px，按渲染尺寸换算到 viewBox）；默认随尺寸光学补偿 */
  strokeWidth?: number
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/**
 * 光学补偿线宽：16px → 2.00，24px → 2.50，32px → 3.00，48px → 4.00。
 * 与 CSS 中 [data-size] 的 --rhine-stroke 保持一致。
 */
function opticalStrokePx(sizePx: number): number {
  return clamp(sizePx * 0.0625 + 1, 1.75, 4.75)
}

export const RhineLoader = React.forwardRef<HTMLSpanElement, RhineLoaderProps>(function RhineLoader(
  {
    size = 'md',
    tone = 'brand',
    label,
    text,
    eyebrow,
    fullscreen = false,
    track = true,
    decorative = false,
    strokeWidth,
    className,
    style,
    ...rest
  },
  ref,
) {
  const { t } = useTranslation()
  const numeric = typeof size === 'number'
  const sizePx = numeric ? clamp(size, 12, 96) : SIZE_PX[size]
  const strokePx = clamp(strokeWidth ?? opticalStrokePx(sizePx), 1, 8)
  /* viewBox 固定 48，CSS px 需按渲染尺寸换算回用户单位 */
  const strokeUnits = (strokePx * 48) / sizePx

  const cssVars: React.CSSProperties | undefined =
    numeric || strokeWidth !== undefined
      ? ({
          '--rhine-size': `${sizePx}px`,
          '--rhine-stroke': `${strokeUnits}px`,
        } as React.CSSProperties)
      : undefined

  const accessibleName = label ?? text ?? t('common.loading')
  /* ≥40px 启用刻度盘 / 轨道 / 辉光等精细层；小尺寸保持干净，不增加噪声 */
  const rich = sizePx >= 40

  return (
    <span
      ref={ref}
      className={cn(
        'rhine-loader',
        fullscreen && 'rhine-loader--fullscreen',
        className,
      )}
      style={{ ...cssVars, ...style }}
      data-size={numeric ? undefined : size}
      data-tone={tone}
      data-rich={rich || undefined}
      aria-busy={decorative ? undefined : true}
      {...rest}
    >
      <span className="rhine-loader__body">
        <span className="rhine-loader__visual">
          {rich && (
            <svg
              className="rhine-loader__dial"
              viewBox="0 0 48 48"
              fill="none"
              aria-hidden="true"
              focusable="false"
            >
              <circle className="rhine-loader__halo" cx="24" cy="24" r="20" />
              <g className="rhine-loader__ticks">
                {Array.from({ length: 12 }, (_, index) => {
                  const major = index % 3 === 0
                  return (
                    <line
                      key={index}
                      className={
                        major
                          ? 'rhine-loader__tick rhine-loader__tick--major'
                          : 'rhine-loader__tick'
                      }
                      x1="24"
                      y1={major ? '0.8' : '1.2'}
                      x2="24"
                      y2="1.9"
                      transform={`rotate(${index * 30} 24 24)`}
                    />
                  )
                })}
              </g>
              <circle className="rhine-loader__orbit" cx="24" cy="24" r="23.7" />
            </svg>
          )}

          <svg
            className="rhine-loader__svg"
            viewBox="0 0 48 48"
            fill="none"
            role={decorative ? undefined : 'progressbar'}
            aria-hidden={decorative || undefined}
            aria-label={decorative ? undefined : accessibleName}
            focusable="false"
          >
            {/* -90° 让 dash 起点落在 12 点方向；外层 svg 负责 360° 旋转 */}
            <g transform="rotate(-90 24 24)">
              {track && (
                <circle
                  className="rhine-loader__track"
                  cx="24"
                  cy="24"
                  r="20"
                  pathLength={100}
                />
              )}
              <circle
                className="rhine-loader__arc"
                cx="24"
                cy="24"
                r="20"
                pathLength={100}
              />
              {rich && (
                <circle
                  className="rhine-loader__arc-highlight"
                  cx="24"
                  cy="24"
                  r="20"
                  pathLength={100}
                />
              )}
            </g>
          </svg>
        </span>

        {(eyebrow || text) && (
          <span className="rhine-loader__text">
            {eyebrow && <span className="rhine-loader__eyebrow">{eyebrow}</span>}
            {text && <span className="rhine-loader__caption">{text}</span>}
          </span>
        )}
      </span>
    </span>
  )
})

RhineLoader.displayName = 'RhineLoader'
