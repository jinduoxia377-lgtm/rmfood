/**
 * BrandLogo — 莱茵分子品牌标识的唯一渲染入口。
 *
 * ── 为什么要组件化 ──
 * 全项目此前有 6 处各自手写的「Beaker 图标 + 文字」占位标识（Landing Navbar、
 * MainLayout 页头、AuthBrandPanel、SiteFooter、PublicLayout、移动端抽屉），
 * 尺寸/颜色/字重各不相同，且都不是真实品牌标识。真实标识是横版锁合
 * （图形 + PEPTIDE 字标 + RHEIN MOLEKÜL 副标），单一文件直接套用会在
 * 小尺寸和暗色底上同时失效：字标糊成一团、蓝字标在深底上对比度不足。
 *
 * ── 变体策略（按可用空间选，而不是按页面选）──
 *   full  横版锁合：≥120px 宽度可容纳字标时使用（营销页头、OG）
 *   mark  仅图形：<120px 或方形容器（页头图标、头像、移动端、favicon）
 *
 * ── 明暗策略 ──
 *   浅色底 → 原色蓝（rhine-full / rhine-mark）
 *   深色底 → 白色字标 + 白色底镂空图形（rhine-full-light / rhine-mark-light）
 *   tone="auto" 时两张图同时输出、由 `.dark` 类切换（与 themeStore 同一开关，
 *   不依赖 prefers-color-scheme，避免手动切主题时标识不跟随）。
 *
 * 资产由 temp/build_brand_assets.py 从母版 PNG 生成（含 4x 超采样重建 +
 * 矢量描摹），位于 frontend/public/brand/。
 */
import { cn } from '@/lib/utils'

/** 横版锁合宽高比（1791 / 385，取自母版实测） */
const FULL_RATIO = 1791 / 385

export type BrandLogoVariant = 'full' | 'mark'
/**
 * light = 浅底（原色蓝）；dark = 深底（白色字标 / 白底镂空）；
 * auto = 跟随 `.dark` 类；mono = 单色（currentColor，仅 mark 变体）。
 * mono 用 CSS mask 实现，因此能真正继承父级文字色 —— `<img src="svg">`
 * 里的 currentColor 会退化成黑色，做不到跟随主题。
 */
export type BrandLogoTone = 'auto' | 'light' | 'dark' | 'mono'

export interface BrandLogoProps {
  /** full = 图形 + 字标 + 副标；mark = 仅图形 */
  variant?: BrandLogoVariant
  /** auto = 跟随 .dark 类；light = 强制浅底配色；dark = 强制深底配色 */
  tone?: BrandLogoTone
  /** full 为锁合高度，mark 为图形边长（px） */
  height?: number
  /** 可访问名称，默认「莱茵分子 Rhine Molecular」 */
  alt?: string
  className?: string
  imgClassName?: string
  /** 首屏品牌位传 true（禁用懒加载 + 提升抓取优先级） */
  priority?: boolean
}

interface Source {
  light: string
  dark: string
  mono?: string
  lightSrcSet?: string
  darkSrcSet?: string
}

const SOURCES: Record<BrandLogoVariant, Source> = {
  full: {
    light: '/brand/rhine-full.png',
    dark: '/brand/rhine-full-light.png',
    lightSrcSet: '/brand/rhine-full.png 1x, /brand/rhine-full@2x.png 2x',
    darkSrcSet: '/brand/rhine-full-light.png 1x, /brand/rhine-full-light@2x.png 2x',
  },
  mark: {
    light: '/brand/rhine-mark.svg',
    dark: '/brand/rhine-mark-light.svg',
    mono: '/brand/rhine-mark-mono.svg',
  },
}

export function BrandLogo({
  variant = 'full',
  tone = 'auto',
  height = 30,
  alt = '莱茵分子 Rhine Molecular',
  className,
  imgClassName,
  priority = false,
}: BrandLogoProps) {
  const isFull = variant === 'full'
  const width = isFull ? Math.round(height * FULL_RATIO) : height
  const src = SOURCES[variant]
  /* full 没有单色资产：mono 只对 mark 生效，其余情况退化为 light，
     否则下面的明暗双图会同时输出（两张并排）。 */
  const resolvedTone: BrandLogoTone = tone === 'mono' && !src.mono ? 'light' : tone

  const imgProps = {
    width,
    height,
    alt,
    draggable: false,
    decoding: 'async' as const,
    loading: priority ? ('eager' as const) : ('lazy' as const),
    ...(priority ? { fetchPriority: 'high' as const } : {}),
  }

  const baseImg = cn('block select-none object-contain', imgClassName)

  /* 单色：用 mask 让标识形状跟随 currentColor，适用于必须收敛为墨色/釉色的版式。
     full 没有单色资产，故 mono 只对 mark 生效，full 回退到浅底配色。 */
  if (resolvedTone === 'mono' && src.mono) {
    const mask = `url(${src.mono})`
    /* alt="" 时（相邻已有品牌文字）整体对辅助技术隐藏，避免空 label 的 img role */
    const a11y = alt ? { role: 'img' as const, 'aria-label': alt } : { 'aria-hidden': true }
    return (
      <span
        {...a11y}
        className={cn('inline-block shrink-0', className)}
        style={{
          width,
          height,
          backgroundColor: 'currentColor',
          maskImage: mask,
          WebkitMaskImage: mask,
          maskSize: 'contain',
          WebkitMaskSize: 'contain',
          maskRepeat: 'no-repeat',
          WebkitMaskRepeat: 'no-repeat',
          maskPosition: 'center',
          WebkitMaskPosition: 'center',
        }}
      />
    )
  }

  return (
    <span
      className={cn('inline-flex shrink-0 items-center', className)}
      style={{ width, height }}
    >
      {resolvedTone !== 'dark' && (
        <img
          {...imgProps}
          src={src.light}
          srcSet={src.lightSrcSet}
          className={cn(baseImg, resolvedTone === 'auto' && 'dark:hidden')}
          data-brand-logo="light"
        />
      )}
      {resolvedTone !== 'light' && (
        <img
          {...imgProps}
          src={src.dark}
          srcSet={src.darkSrcSet}
          className={cn(baseImg, resolvedTone === 'auto' && 'hidden dark:block')}
          data-brand-logo="dark"
        />
      )}
    </span>
  )
}

export default BrandLogo
