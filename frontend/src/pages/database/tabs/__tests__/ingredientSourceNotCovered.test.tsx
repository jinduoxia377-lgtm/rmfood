import { describe, it, expect, afterAll } from 'vitest'
import { render, screen } from '@testing-library/react'
import { useTranslation } from 'react-i18next'
import i18n from '../../../../i18n'

// Mirror IngredientDetail's empty-state decision + t usage (keyPrefix 'pages').
function DetailProbe({ hasPharmacology }: { hasPharmacology: boolean }) {
  const { t } = useTranslation(undefined, { keyPrefix: 'pages' })
  const item = hasPharmacology
    ? { has_pharmacology: true, compounds: [{ name: 'X' }], targets: [], diseases: [] }
    : { has_pharmacology: false, compounds: [], targets: [], diseases: [] }
  const hasData = typeof item.has_pharmacology === 'boolean'
    ? item.has_pharmacology
    : (item.compounds?.length ?? 0) > 0 || (item.targets?.length ?? 0) > 0 || (item.diseases?.length ?? 0) > 0
  return (
    <div>
      {!hasData && item.description ? null : !hasData ? (
        <div data-testid="msg">{t('database.ingredients.sourceNotCovered')}</div>
      ) : (
        <div data-testid="msg">{t('database.ingredients.compounds', { count: item.compounds.length })}</div>
      )}
    </div>
  )
}

describe('成分库 source-not-covered 标注（真实钩子解析）', () => {
  afterAll(async () => { await i18n.changeLanguage('zh-CN') })

  // 2026-12 修正：本文件原先依赖 `i18n.changeLanguage()` **同步**生效（不 await）。
  // 阶段 1 把 en/de 改成按语言懒加载后，changeLanguage 必须先取回语言包 chunk
  // 再 addResourceBundle，因此返回的 Promise 未 resolve 前语言不会切换 ——
  // 不 await 就会读到上一语种的文案。这不是 i18n 的缺陷，是测试原先依赖了
  // 一个从未被保证的同步语义（全仓其余 200+ 处调用点都正确 await 了）。
  it('has_pharmacology=false → 显示 sourceNotCovered（三语）', async () => {
    await i18n.changeLanguage('zh-CN')
    const { unmount } = render(<DetailProbe hasPharmacology={false} />)
    expect(screen.getByTestId('msg').textContent).toBe('TCMSP 数据源暂未收录该成分的药学数据（化合物 / 靶点 / 疾病）')
    unmount()

    await i18n.changeLanguage('en-US')
    const r2 = render(<DetailProbe hasPharmacology={false} />)
    expect(screen.getByTestId('msg').textContent).toBe('TCMSP source does not currently cover pharmacology data (compounds / targets / diseases) for this ingredient')
    r2.unmount()

    await i18n.changeLanguage('de-DE')
    const r3 = render(<DetailProbe hasPharmacology={false} />)
    expect(screen.getByTestId('msg').textContent).toBe('Die TCMSP-Quelle enthält derzeit keine pharmakologischen Daten (Verbindungen / Ziele / Krankheiten) zu diesem Inhaltsstoff')
    r3.unmount()
  })

  it('has_pharmacology=true → 不显示 sourceNotCovered，显示数据块', async () => {
    await i18n.changeLanguage('zh-CN')
    render(<DetailProbe hasPharmacology={true} />)
    const txt = screen.getByTestId('msg').textContent ?? ''
    expect(txt).not.toContain('TCMSP 数据源')
    expect(txt).toContain('化合物 (1)')
  })
})
