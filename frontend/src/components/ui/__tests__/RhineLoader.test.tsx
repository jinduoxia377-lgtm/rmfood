import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { RhineLoader } from '../RhineLoader'
import { LoadingSpinner, ProgressSpinner } from '../LoadingSpinner'
import { Button } from '../Button'

describe('RhineLoader', () => {
  it('renders an accessible indeterminate progress ring', () => {
    const { container } = render(<RhineLoader label="正在加载配方" />)
    const bar = screen.getByRole('progressbar', { name: '正在加载配方' })

    expect(bar.tagName.toLowerCase()).toBe('svg')
    expect(bar.getAttribute('viewBox')).toBe('0 0 48 48')
    expect(bar.querySelectorAll('circle')).toHaveLength(2)
    expect(bar.querySelector('.rhine-loader__arc')?.getAttribute('pathLength')).toBe('100')
    expect(container.querySelector('.rhine-loader')).toHaveAttribute('aria-busy', 'true')
  })

  it('renders the caption and reuses it as the accessible name', () => {
    render(<RhineLoader text="正在生成配方…" />)

    expect(screen.getByRole('progressbar', { name: '正在生成配方…' })).toBeInTheDocument()
    expect(screen.getByText('正在生成配方…')).toHaveClass('rhine-loader__caption')
  })

  it('hides decorative instances from assistive technology', () => {
    const { container } = render(<RhineLoader decorative tone="current" />)

    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    expect(container.querySelector('.rhine-loader')).toHaveAttribute('data-tone', 'current')
  })

  it('maps named sizes to CSS geometry tokens', () => {
    const { container } = render(<RhineLoader size="lg" />)
    expect(container.querySelector('.rhine-loader')).toHaveAttribute('data-size', 'lg')
  })

  it('adds the precision dial only at rich sizes', () => {
    const { container, rerender } = render(<RhineLoader size="xl" />)
    const root = container.querySelector('.rhine-loader')

    expect(root).toHaveAttribute('data-rich', 'true')
    expect(container.querySelectorAll('.rhine-loader__tick')).toHaveLength(12)
    expect(container.querySelector('.rhine-loader__orbit')).toBeInTheDocument()
    expect(container.querySelector('.rhine-loader__arc-highlight')).toBeInTheDocument()

    rerender(<RhineLoader size="md" />)
    expect(container.querySelector('.rhine-loader__dial')).not.toBeInTheDocument()
    expect(root).not.toHaveAttribute('data-rich')
  })

  it('renders an optional brand eyebrow above the caption', () => {
    const { container } = render(
      <RhineLoader size="xl" eyebrow="RHINE MOLECULAR" text="Wird geladen…" />,
    )

    expect(container.querySelector('.rhine-loader__eyebrow')).toHaveTextContent('RHINE MOLECULAR')
    expect(screen.getByRole('progressbar', { name: 'Wird geladen…' })).toBeInTheDocument()
  })

  it('converts numeric sizes and stroke widths into viewBox units', () => {
    const { container } = render(<RhineLoader size={40} strokeWidth={4} />)
    const root = container.querySelector('.rhine-loader') as HTMLElement

    expect(root.style.getPropertyValue('--rhine-size')).toBe('40px')
    // 4 CSS px at 40px rendered size → 4 * 48 / 40 = 4.8 viewBox units
    expect(root.style.getPropertyValue('--rhine-stroke')).toBe('4.8px')
  })

  it('renders a fullscreen scrim when requested', () => {
    const { container } = render(<RhineLoader fullscreen text="加载中" />)
    expect(container.querySelector('.rhine-loader')).toHaveClass('rhine-loader--fullscreen')
  })

  it('can hide the track', () => {
    const { container } = render(<RhineLoader track={false} />)
    expect(container.querySelector('.rhine-loader__track')).not.toBeInTheDocument()
  })

  it('is adopted by the shared LoadingSpinner primitive', () => {
    const { container } = render(<LoadingSpinner size="lg" text="加载中" />)
    expect(container.querySelector('.rhine-loader')).toHaveAttribute('data-size', 'xl')
    expect(screen.getByRole('progressbar', { name: '加载中' })).toBeInTheDocument()
  })

  it('is used decoratively inside a loading Button', () => {
    const { container } = render(<Button loading>提交</Button>)
    const ring = container.querySelector('.rhine-loader')

    expect(ring).toHaveAttribute('data-tone', 'current')
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })

  it('renders determinate progress with a normalized arc offset', () => {
    const { container } = render(<ProgressSpinner progress={42} text="导入中" />)
    const bar = screen.getByRole('progressbar', { name: '导入中' })
    const circles = container.querySelectorAll('circle')

    expect(bar).toHaveAttribute('aria-valuenow', '42')
    expect(circles[1]).toHaveAttribute('pathLength', '100')
    expect(circles[1]).toHaveAttribute('stroke-dashoffset', '58')
  })

  it('clamps determinate progress to 0–100', () => {
    render(<ProgressSpinner progress={140} />)
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100')
  })
})
