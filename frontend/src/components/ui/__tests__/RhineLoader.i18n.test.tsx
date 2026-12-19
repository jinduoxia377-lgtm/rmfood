import { render, screen } from '@testing-library/react'
import { afterAll, describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import { RhineLoader } from '../RhineLoader'
import { PageState } from '../PageState'
import { LoadingState } from '../LoadingState'

const originalLanguage = i18n.language

afterAll(async () => {
  await i18n.changeLanguage(originalLanguage)
})

describe('RhineLoader multilingual loading text', () => {
  it('resolves German text through PageState defaults', async () => {
    await i18n.changeLanguage('de-DE')
    render(<PageState isLoading />)

    expect(screen.getByRole('progressbar', { name: 'Wird geladen...' })).toBeInTheDocument()
    expect(screen.getByText('Wird geladen...')).toBeInTheDocument()
  })

  it('localizes the default accessible name', async () => {
    await i18n.changeLanguage('de-DE')
    render(<RhineLoader />)

    expect(screen.getByRole('progressbar', { name: 'Wird geladen...' })).toBeInTheDocument()
  })

  it('resolves English text through LoadingState defaults', async () => {
    await i18n.changeLanguage('en-US')
    render(<LoadingState />)

    expect(screen.getByRole('progressbar', { name: 'Loading...' })).toBeInTheDocument()
    expect(screen.getByText('Loading...')).toBeInTheDocument()
  })
})
