import { describe, it, expect, afterAll } from 'vitest'
import { render, screen } from '@testing-library/react'
import { useTranslation } from 'react-i18next'
import i18n from '../../../../i18n'

// Reproduce EXACTLY how IngredientsTab now resolves keys, using the REAL
// react-i18next useTranslation hook with keyPrefix — which i18n.t() cannot simulate.
function Probe() {
  const { t } = useTranslation(undefined, { keyPrefix: 'pages' })
  return (
    <div>
      <span data-testid="title">{t('database.ingredients.title')}</span>
      <span data-testid="loading">{t('database.ingredients.loading')}</span>
      <span data-testid="cat">{t('database.ingredients.cats.活血化瘀药')}</span>
      <span data-testid="prop">{t('database.ingredients.props.compound_count')}</span>
      <span data-testid="unit">{t('database.ingredients.units.kind')}</span>
      <span data-testid="meridian">{t('database.ingredients.meridianOrgans.Liver')}</span>
      {/* dynamic-built cat (unknown -> falls back to raw) */}
      <span data-testid="catUnknown">{t('database.ingredients.cats.不存在的分类', '不存在的分类')}</span>
    </div>
  )
}

describe('IngredientsTab keyPrefix=pages 真实钩子解析', () => {
  afterAll(async () => { await i18n.changeLanguage('zh-CN') })

  it('zh-CN resolves ingredient keys via keyPrefix', async () => {
    await i18n.changeLanguage('zh-CN')
    render(<Probe />)
    expect(screen.getByTestId('title').textContent).toBe('成分库')
    expect(screen.getByTestId('loading').textContent).toBe('加载中...')
    expect(screen.getByTestId('cat').textContent).toBe('活血化瘀药')
    expect(screen.getByTestId('prop').textContent).toBe('化合物数')
    expect(screen.getByTestId('unit').textContent).toBe('种')
    expect(screen.getByTestId('meridian').textContent).toBe('肝')
    expect(screen.getByTestId('catUnknown').textContent).toBe('不存在的分类') // raw fallback, no leaked key
  })

  it('en-US resolves ingredient keys via keyPrefix', async () => {
    await i18n.changeLanguage('en-US')
    render(<Probe />)
    expect(screen.getByTestId('title').textContent).toBe('Ingredient Library')
    expect(screen.getByTestId('loading').textContent).toBe('Loading...')
    expect(screen.getByTestId('prop').textContent).toBe('Compounds')
    expect(screen.getByTestId('unit').textContent).toBe('') // measure word empty in en
    expect(screen.getByTestId('meridian').textContent).toBe('Liver')
  })

  it('de-DE resolves ingredient keys via keyPrefix', async () => {
    await i18n.changeLanguage('de-DE')
    render(<Probe />)
    expect(screen.getByTestId('title').textContent).toBe('Inhaltsstoffbibliothek')
    expect(screen.getByTestId('loading').textContent).toBe('Wird geladen...')
    expect(screen.getByTestId('prop').textContent).toBe('Verbindungen')
    expect(screen.getByTestId('meridian').textContent).toBe('Leber')
  })
})
