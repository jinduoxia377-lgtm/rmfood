/**
 * 市售产品详情链路【独立集成审计】测试
 *
 * 定位：只读审计 + 只固化「当前真实行为」，不修改任何生产代码。
 * 覆盖 5 个审计维度：
 *
 *  A. i18n 完整性 —— 抽屉引用的**每一个** rp() 键在 zh-CN / en-US / de-DE 三语
 *     `pages/database.ts` 是否都存在、非空、占位符一致。
 *  B. a11y —— role="dialog"/aria-modal/焦点陷阱/Esc 关闭/焦点归还，
 *     以及 enriching 加载提示的 role="status"/aria-live。
 *  C. 边界场景 —— 无条码 / 非数字条码 / 8 位 EAN-8 / manual 本地产品是否**误触发**
 *     OFF 补全；OFF 503/超时下抽屉是否仍显示缓存数据、无未捕获异常、失败提示是否诚实。
 *  D. 极端 nutrition —— 上百个键的渲染与折叠；父组件 re-render 后折叠态是否保持。
 *  E. 脏数据 —— key_ingredients 为 null/字符串/数组、nutrition 结构异常时不崩溃。
 *
 * 标注约定：以【AUDIT-FINDING S?】开头的用例固化的是**当前有缺陷的行为**，
 * 一旦生产代码修复，这些用例会失败——这是刻意设计的「修复提醒」，同时把
 * 缺陷行为钉成可复现证据。
 *
 * ⚠ 审计期间 mapper 与前端组件正被并行修改：本文件的断言以
 * `git stash` 之外的快照为准（见审计报告「快照」节）。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import fs from 'node:fs'
import path from 'node:path'
import '@/i18n'
import i18n from '@/i18n'
import RetailProductDetailDrawer from '../RetailProductDetailDrawer'
import RetailProductSearchPanel, {
  isMeaningfulValue,
  mergeEnrichedProduct,
} from '../RetailProductSearchPanel'
import type { RetailProductDetail } from '@/api/searchNew'
import zhCN from '@/i18n/zh-CN/pages/database'
import enUS from '@/i18n/en-US/pages/database'
import deDE from '@/i18n/de-DE/pages/database'

// ── 依赖 mock（搜索面板链路）──
const mocks = vi.hoisted(() => ({
  searchOpenFoodFacts: vi.fn(),
  getOpenFoodFactsCategories: vi.fn(),
  getSearchSuggestions: vi.fn(),
  addToPantryRetailProduct: vi.fn(),
  removeFromPantryRetailProduct: vi.fn(),
  getPantryRetailProducts: vi.fn(),
  getProductsByCategory: vi.fn(),
  getOpenFoodFactsSyncStats: vi.fn(),
  getOpenFoodFactsReport: vi.fn(),
  getOpenFoodFactByBarcode: vi.fn(),
  getOpenFoodFactById: vi.fn(),
  loggerWarn: vi.fn(),
}))

vi.mock('@/api/searchNew', () => ({
  searchOpenFoodFacts: mocks.searchOpenFoodFacts,
  getOpenFoodFactsCategories: mocks.getOpenFoodFactsCategories,
  getSearchSuggestions: mocks.getSearchSuggestions,
  addToPantryRetailProduct: mocks.addToPantryRetailProduct,
  removeFromPantryRetailProduct: mocks.removeFromPantryRetailProduct,
  getPantryRetailProducts: mocks.getPantryRetailProducts,
  getProductsByCategory: mocks.getProductsByCategory,
  getOpenFoodFactsSyncStats: mocks.getOpenFoodFactsSyncStats,
  getOpenFoodFactsReport: mocks.getOpenFoodFactsReport,
  getOpenFoodFactByBarcode: mocks.getOpenFoodFactByBarcode,
  getOpenFoodFactById: mocks.getOpenFoodFactById,
}))

vi.mock('@/stores/toastStore', () => {
  const addToast = vi.fn()
  return {
    useToastStore: (selector?: (state: Record<string, unknown>) => unknown) => {
      const state = { addToast }
      return selector ? selector(state) : state
    },
  }
})

vi.mock('@/utils/safeLogger', () => ({
  logger: { info: vi.fn(), warn: mocks.loggerWarn, error: vi.fn(), debug: vi.fn() },
}))

beforeEach(() => {
  vi.clearAllMocks()
  if (i18n.language !== 'zh-CN') void i18n.changeLanguage('zh-CN')
})

// ═══════════════════════════════════════════════════════════════
// A. i18n 完整性：抽屉每一个 rp() 键 × 三语
// ═══════════════════════════════════════════════════════════════

const LOCALES = { 'zh-CN': zhCN, 'en-US': enUS, 'de-DE': deDE } as const

/** 抽屉源码路径（vitest 从 frontend/ 运行，cwd 即 frontend） */
const DRAWER_SRC = path.resolve(process.cwd(), 'src/pages/database/tabs/RetailProductDetailDrawer.tsx')

/** 抽屉源码里全部 `rp('key')` 键（去重） */
function drawerRpKeys(): string[] {
  const src = fs.readFileSync(DRAWER_SRC, 'utf8')
  const keys = [...src.matchAll(/\brp\(\s*'([A-Za-z0-9_]+)'/g)].map((m) => m[1])
  return [...new Set(keys)].sort()
}

function retailBlock(locale: keyof typeof LOCALES): Record<string, string> {
  return (LOCALES[locale] as { database: { retailProduct: Record<string, string> } })
    .database.retailProduct
}

/** enriching 加载提示的文案（用于精确定位，避免与失败提示的 role=status 冲突） */
const ENRICHING_TEXT = /正在拉取完整产品数据|Fetching the complete product|vollständige Produktdaten/

describe('A. i18n 完整性（抽屉 rp 键 × 三语）', () => {
  it('抽屉源码可读 + 解析出的 rp 键 ≥ 60 个（防止正则失配造成假绿灯）', () => {
    expect(fs.existsSync(DRAWER_SRC)).toBe(true)
    expect(drawerRpKeys().length).toBeGreaterThanOrEqual(60)
  })

  it('每一个 rp 键在 zh-CN / en-US / de-DE 都存在且非空', () => {
    const missing: string[] = []
    const empty: string[] = []
    for (const key of drawerRpKeys()) {
      for (const locale of Object.keys(LOCALES) as Array<keyof typeof LOCALES>) {
        const value = retailBlock(locale)[key]
        if (value === undefined) missing.push(`${locale}:${key}`)
        else if (String(value).trim() === '') empty.push(`${locale}:${key}`)
      }
    }
    // 失败信息里直接给出缺失清单，便于修复
    expect({ missing, empty }).toEqual({ missing: [], empty: [] })
  })

  it('三语 retailProduct 键集合完全一致（无跨语漂移）', () => {
    const keys = (locale: keyof typeof LOCALES) => Object.keys(retailBlock(locale)).sort()
    expect(keys('en-US')).toEqual(keys('zh-CN'))
    expect(keys('de-DE')).toEqual(keys('zh-CN'))
  })

  it('含 {{count}} 占位符的键三语占位符一致（否则插值丢失）', () => {
    const placeholders = (value: string) =>
      [...String(value).matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort()
    const drift: string[] = []
    for (const key of drawerRpKeys()) {
      const zh = placeholders(retailBlock('zh-CN')[key] ?? '')
      for (const locale of ['en-US', 'de-DE'] as const) {
        const other = placeholders(retailBlock(locale)[key] ?? '')
        if (zh.join(',') !== other.join(',')) drift.push(`${locale}:${key}`)
      }
    }
    expect(drift).toEqual([])
  })

  it('enriching 加载文案在抽屉渲染时真的被插值（不是原始 key）', () => {
    render(<RetailProductDetailDrawer open product={baseProduct()} onClose={() => {}} enriching />)
    const dialog = screen.getByRole('dialog')
    const hint = within(dialog).getByText(ENRICHING_TEXT)
    expect(hint.textContent).toContain(retailBlock('zh-CN').detailEnriching)
    expect(hint.textContent).not.toContain('detailEnriching')
  })
})

// ═══════════════════════════════════════════════════════════════
// 公共 fixture
// ═══════════════════════════════════════════════════════════════

function baseProduct(overrides: Partial<RetailProductDetail> = {}): RetailProductDetail {
  return {
    id: 7,
    product_name: '审计用乳清蛋白',
    brand: 'AuditBrand',
    category: '营养补充剂',
    formulation_type: '粉剂',
    price: 199,
    currency: 'CNY',
    avg_rating: 4.5,
    review_count: 10,
    image_urls: [],
    effects: [],
    target_population: [],
    sales_channels: [],
    allergens_tags: [],
    additives_tags: [],
    traces_tags: [],
    contaminants: [],
    full_ingredients: '乳清蛋白',
    source: 'openfoodfacts',
    data_origin: 'internet_cache',
    key_ingredients: {
      nutrition: { 'energy-kcal': 375, proteins: 80 },
      nutrition_grade: 'a',
      packaging: '袋装',
      origins: ['New Zealand'],
    },
    external_id: '3017620422003',
    ...overrides,
  } as RetailProductDetail
}

function renderDrawer(product: RetailProductDetail = baseProduct(), enriching = false) {
  return render(
    <RetailProductDetailDrawer open product={product} onClose={() => {}} enriching={enriching} />,
  )
}

// ═══════════════════════════════════════════════════════════════
// B. a11y
// ═══════════════════════════════════════════════════════════════

describe('B. a11y（抽屉语义 / 焦点 / Esc / 加载提示）', () => {
  it('role="dialog" + aria-modal="true" + 可访问名含产品名', () => {
    renderDrawer()
    const dialog = screen.getByRole('dialog')
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(dialog.getAttribute('aria-label')).toContain('审计用乳清蛋白')
  })

  it('Esc 关闭：触发 onClose（经退出动画/超时兜底）', async () => {
    const onClose = vi.fn()
    render(<RetailProductDetailDrawer open product={baseProduct()} onClose={onClose} />)
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(onClose).toHaveBeenCalled(), { timeout: 1500 })
  })

  it('打开时焦点移入抽屉，卸载时焦点归还触发元素', async () => {
    const trigger = document.createElement('button')
    trigger.textContent = 'open'
    document.body.appendChild(trigger)
    trigger.focus()
    expect(document.activeElement).toBe(trigger)

    const { unmount } = render(
      <RetailProductDetailDrawer open product={baseProduct()} onClose={() => {}} />,
    )
    const dialog = screen.getByRole('dialog')
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true))

    unmount()
    await waitFor(() => expect(document.activeElement).toBe(trigger))
    trigger.remove()
  })

  it('Tab 焦点陷阱：焦点在最后一个可聚焦元素时 Tab 回到第一个', () => {
    renderDrawer()
    const dialog = screen.getByRole('dialog')
    const focusables = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      ),
    )
    expect(focusables.length).toBeGreaterThan(1)
    const first = focusables[0]
    const last = focusables[focusables.length - 1]

    last.focus()
    fireEvent.keyDown(window, { key: 'Tab' })
    expect(document.activeElement).toBe(first)

    first.focus()
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(last)
  })

  it('enriching 加载提示：role="status" + aria-live="polite" + 文案可见', () => {
    renderDrawer(baseProduct(), true)
    const dialog = screen.getByRole('dialog')
    const hint = within(dialog).getByText(ENRICHING_TEXT)
    const live = hint.closest('[role="status"]')
    expect(live).not.toBeNull()
    expect(live!.getAttribute('aria-live')).toBe('polite')
  })

  it('enriching=false 且未失败时不渲染加载提示（无误报）', () => {
    renderDrawer(baseProduct(), false)
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).queryByText(ENRICHING_TEXT)).toBeNull()
  })

  it('关闭按钮 aria-label 已本地化（英文界面为 Close，非硬编码中文）', async () => {
    await i18n.changeLanguage('en-US')
    try {
      renderDrawer()
      const dialog = screen.getByRole('dialog')
      // 已修复：aria-label 走 i18n，英文界面应为 Close
      expect(dialog.querySelector('button[aria-label="Close"]')).not.toBeNull()
      // 焦点初始化改用稳定 data-* 定位，不再依赖 aria-label 文案
      expect(dialog.querySelector('[data-rp-drawer-close]')).not.toBeNull()
    } finally {
      await i18n.changeLanguage('zh-CN')
    }
  })

  it('「全部营养」折叠按钮具备 aria-expanded / aria-controls，且随展开态切换', () => {
    renderDrawer(
      baseProduct({
        key_ingredients: { nutrition: { 'energy-kcal': 375, proteins: 80, zinc: 4, iron: 2 } },
      }),
    )
    const toggle = screen.getByRole('button', { name: /全部营养/ })
    // 已修复：具备展开态与受控区域关联
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    const controls = toggle.getAttribute('aria-controls')
    expect(controls).toBeTruthy()
    expect(document.getElementById(controls as string)).not.toBeNull()
  })
})

// ═══════════════════════════════════════════════════════════════
// C. 边界场景：补全触发门控 + OFF 故障降级
// ═══════════════════════════════════════════════════════════════

function mockSearchWith(overrides: Record<string, unknown>) {
  mocks.searchOpenFoodFacts.mockResolvedValue({
    items: [{ ...baseProduct(), ...overrides }],
    total: 1,
    page: 1,
    page_size: 20,
    data_source: 'postgresql_ilike',
  })
}

async function openDetailFromSearch(keyword = '蛋白粉') {
  mocks.getOpenFoodFactsCategories.mockResolvedValue([])
  mocks.getPantryRetailProducts.mockResolvedValue([])
  mocks.getSearchSuggestions.mockResolvedValue({ suggestions: [] })
  const user = userEvent.setup()
  render(<RetailProductSearchPanel />)
  await user.type(screen.getByPlaceholderText(/输入中文关键词/), keyword)
  // 默认 realtime=true → 搜索按钮文案为 '实时搜索 OpenFoodFacts'
  await user.click(screen.getByRole('button', { name: '实时搜索 OpenFoodFacts' }))
  await waitFor(() => expect(screen.getByText('审计用乳清蛋白')).toBeTruthy())
  await user.click(screen.getByText('审计用乳清蛋白'))
  await screen.findByRole('dialog')
  return user
}

describe('C. 边界场景：详情按条码补全的门控', () => {
  it('产品无条码：不触发 OFF 补全，抽屉照常显示缓存数据', async () => {
    mockSearchWith({ external_id: undefined, sku: undefined, barcode: undefined })
    await openDetailFromSearch()
    await waitFor(() => expect(screen.getByText('袋装')).toBeTruthy())
    expect(mocks.getOpenFoodFactByBarcode).not.toHaveBeenCalled()
  })

  it('条码非数字（"ABC1234567890"）：不触发 OFF 补全', async () => {
    mockSearchWith({ external_id: 'ABC1234567890' })
    await openDetailFromSearch()
    await waitFor(() => expect(screen.getByText('袋装')).toBeTruthy())
    expect(mocks.getOpenFoodFactByBarcode).not.toHaveBeenCalled()
  })

  it('8 位 EAN-8 条码现在能正常补全（前后端已放宽为 ^\\d{8,14}$）', async () => {
    // EAN-8 是 OFF 合法条码。修复前前后端同用 ^\d{10,17}$ → 该类产品永远拿不到完整单品。
    // 现已统一为 ^\d{8,14}$（EAN-8/UPC-A/EAN-13/ITF-14），应正常触发补全。
    mocks.getOpenFoodFactByBarcode.mockResolvedValue({
      id: '12345678',
      product_name: '袋装',
      source: 'openfoodfacts_api',
      key_ingredients: { packaging: 'EAN8 补全包装' },
    })
    mockSearchWith({ external_id: '12345678' })
    await openDetailFromSearch()
    await waitFor(() => {
      expect(mocks.getOpenFoodFactByBarcode).toHaveBeenCalledWith('12345678', true)
    })
  })

  it('7 位/15 位等非法长度条码仍被拦截，不触发补全', async () => {
    mockSearchWith({ external_id: '1234567' })
    await openDetailFromSearch()
    await waitFor(() => expect(screen.getByText('袋装')).toBeTruthy())
    expect(mocks.getOpenFoodFactByBarcode).not.toHaveBeenCalled()
  })

  it('手工/本地产品（source=manual）：不触发 OFF 补全', async () => {
    mockSearchWith({
      source: 'manual',
      data_origin: 'local_reference',
      external_id: '3017620422003',
    })
    await openDetailFromSearch()
    await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy())
    expect(mocks.getOpenFoodFactByBarcode).not.toHaveBeenCalled()
  })

  it('实时搜索结果（source=openfoodfacts_api）也不重复拉取', async () => {
    mockSearchWith({ source: 'openfoodfacts_api', data_origin: 'internet_realtime' })
    await openDetailFromSearch()
    await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy())
    expect(mocks.getOpenFoodFactByBarcode).not.toHaveBeenCalled()
  })
})

describe('C2. OFF 故障降级（503 / 超时 / 空响应）', () => {
  it('OFF 503：抽屉仍显示缓存数据，无未捕获异常，加载提示消失+失败提示出现', async () => {
    mockSearchWith({ external_id: '3017620422003' })
    let rejectFn: (e: Error) => void = () => {}
    mocks.getOpenFoodFactByBarcode.mockReturnValue(
      new Promise((_resolve, reject) => { rejectFn = reject }),
    )
    await openDetailFromSearch()

    const dialog = screen.getByRole('dialog')
    // 补全中：加载提示出现，缓存数据同时在（先秒开）
    await waitFor(() => expect(within(dialog).getByText(ENRICHING_TEXT)).toBeTruthy())
    expect(within(dialog).getByText('袋装')).toBeTruthy()
    expect(within(dialog).getByText('375.0')).toBeTruthy()

    // OFF 503 / 超时 → reject
    rejectFn(new Error('503 Service Unavailable'))
    await waitFor(() => expect(within(dialog).queryByText(ENRICHING_TEXT)).toBeNull())
    // 缓存数据仍在（无白屏）
    expect(within(dialog).getByText('袋装')).toBeTruthy()
    expect(within(dialog).getByText('New Zealand')).toBeTruthy()
    // 诚实降级：静默记 warning + 抽屉内失败提示（enrichFailed → offUnavailable）
    expect(mocks.loggerWarn).toHaveBeenCalled()
    const failedNotice = within(dialog).getByText(retailBlock('zh-CN').offUnavailable)
    expect(failedNotice.closest('[role="status"]')).not.toBeNull()
  })

  it('OFF 返回 null（未找到条码）：保留缓存数据，不崩溃、不误报失败', async () => {
    mockSearchWith({ external_id: '3017620422003' })
    mocks.getOpenFoodFactByBarcode.mockResolvedValue(null)
    await openDetailFromSearch()
    const dialog = screen.getByRole('dialog')
    await waitFor(() => expect(within(dialog).queryByText(ENRICHING_TEXT)).toBeNull())
    expect(within(dialog).getByText('袋装')).toBeTruthy()
    expect(within(dialog).queryByText(retailBlock('zh-CN').offUnavailable)).toBeNull()
  })

  it('补全成功：稀疏缓存行被补全字段覆盖，加载提示消失', async () => {
    mockSearchWith({ external_id: '3017620422003' })
    mocks.getOpenFoodFactByBarcode.mockResolvedValue({
      id: 7,
      product_name: '审计用乳清蛋白',
      source: 'openfoodfacts',
      key_ingredients: {
        nutrition: { 'energy-kcal': 375, proteins: 80 },
        manufacturing_places: ['Auckland'],
        emb_codes: 'EMB 1234',
      },
    })
    await openDetailFromSearch()
    const dialog = screen.getByRole('dialog')
    await waitFor(() => expect(within(dialog).getByText('Auckland')).toBeTruthy())
    expect(within(dialog).getByText('EMB 1234')).toBeTruthy()
    // 缓存行原有的 key_ingredients 不被覆盖丢失（{...base, ...enriched} 浅合并）
    expect(within(dialog).getByText('袋装')).toBeTruthy()
    await waitFor(() => expect(within(dialog).queryByText(ENRICHING_TEXT)).toBeNull())
    expect(mocks.getOpenFoodFactByBarcode).toHaveBeenCalledWith('3017620422003', true)
  })

  it('性能：同一产品二次打开命中会话缓存，不再打 OFF（每次打开都请求的旧问题已修）', async () => {
    mockSearchWith({ external_id: '3017620422003' })
    mocks.getOpenFoodFactByBarcode.mockResolvedValue({
      id: 7,
      product_name: '审计用乳清蛋白',
      source: 'openfoodfacts',
      key_ingredients: { packaging: '袋装' },
    })
    const user = await openDetailFromSearch()
    await waitFor(() => expect(mocks.getOpenFoodFactByBarcode).toHaveBeenCalledTimes(1))

    // 关闭抽屉（Esc）后再次打开同一产品
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), { timeout: 2000 })
    await user.click(screen.getByText('审计用乳清蛋白'))
    await screen.findByRole('dialog')
    await waitFor(() => expect(screen.getByText('袋装')).toBeTruthy())
    // 命中缓存：仍然只请求了 1 次
    expect(mocks.getOpenFoodFactByBarcode).toHaveBeenCalledTimes(1)
  })

  it('补全失败后重新打开同一产品：失败提示复位，不残留（无跨产品脏提示）', async () => {
    mockSearchWith({ external_id: '3017620422003' })
    mocks.getOpenFoodFactByBarcode.mockRejectedValueOnce(new Error('timeout'))
    mocks.getOpenFoodFactByBarcode.mockResolvedValueOnce({
      id: 7,
      product_name: '审计用乳清蛋白',
      source: 'openfoodfacts',
      key_ingredients: { manufacturing_places: ['Auckland'] },
    })
    const user = await openDetailFromSearch()
    let dialog = screen.getByRole('dialog')
    await waitFor(() =>
      expect(within(dialog).getByText(retailBlock('zh-CN').offUnavailable)).toBeTruthy(),
    )

    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), { timeout: 2000 })
    await user.click(screen.getByText('审计用乳清蛋白'))
    dialog = await screen.findByRole('dialog')
    // 第二次成功 → 不应再显示失败提示
    await waitFor(() => expect(within(dialog).getByText('Auckland')).toBeTruthy())
    expect(within(dialog).queryByText(retailBlock('zh-CN').offUnavailable)).toBeNull()
  })
})

// ═══════════════════════════════════════════════════════════════
// D. 极端 nutrition（上百键）
// ═══════════════════════════════════════════════════════════════

const MAIN_KEYS = [
  'energy-kcal', 'fat', 'saturated-fat', 'carbohydrates', 'sugars',
  'fiber', 'proteins', 'salt', 'sodium',
]

function hugeNutrition(keyCount = 150): Record<string, number> {
  const nutrition: Record<string, number> = {
    'energy-kcal': 375, proteins: 80, fat: 6.5, carbohydrates: 8,
    sugars: 2, fiber: 1, salt: 0.2, sodium: 0.08, 'saturated-fat': 1.1,
  }
  for (let i = 0; i < keyCount; i++) nutrition[`micro-nutrient-${i}`] = i + 0.5
  return nutrition
}

describe('D. 极端 nutrition（上百键）', () => {
  it('主营养直接可见，其余进折叠区且计数正确；首屏渲染不退化', () => {
    const nutrition = hugeNutrition(150)
    const started = performance.now()
    renderDrawer(baseProduct({ key_ingredients: { nutrition } }))
    const elapsed = performance.now() - started

    expect(screen.getByText('375.0')).toBeTruthy()
    expect(screen.getByText('80.0')).toBeTruthy()
    const expectedRest = Object.keys(nutrition).length
      - MAIN_KEYS.filter((k) => k in nutrition).length
    expect(screen.getByText(new RegExp(`全部营养（${expectedRest}）`))).toBeTruthy()
    expect(screen.getByRole('button', { name: /全部营养/ }).textContent).toContain('▾')
    // 宽上限，仅防量级回归（实测值留痕见控制台）
    expect(elapsed).toBeLessThan(3000)
    // eslint-disable-next-line no-console
    console.info(`[audit] 159 键 nutrition 首次渲染耗时 ${elapsed.toFixed(1)}ms`)
  })

  it('渲染成本对照：159 键 vs 9 键（仅留痕，不设比例断言以避免抖动）', () => {
    // AnimatedCollapse 折叠时子节点仍挂载（grid 0fr + visibility:hidden），
    // 因此上百键的 DOM 成本在「收起」状态下同样存在 —— 这是本次量测的意义。
    const small = { 'energy-kcal': 375, proteins: 80, fat: 6.5 }
    const t0 = performance.now()
    const first = renderDrawer(baseProduct({ key_ingredients: { nutrition: small } }))
    const smallMs = performance.now() - t0
    first.unmount()

    const t1 = performance.now()
    const second = renderDrawer(baseProduct({ key_ingredients: { nutrition: hugeNutrition(150) } }))
    const hugeMs = performance.now() - t1
    second.unmount()

    // eslint-disable-next-line no-console
    console.info(`[audit] 3 键=${smallMs.toFixed(1)}ms / 159 键=${hugeMs.toFixed(1)}ms（jsdom，含 5 个分区整体渲染）`)
    expect(hugeMs).toBeLessThan(3000)
    expect(smallMs).toBeGreaterThan(0)
  })

  it('展开后全部长尾行进入 DOM 且可读', async () => {
    const nutrition = hugeNutrition(150)
    renderDrawer(baseProduct({ key_ingredients: { nutrition } }))
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /全部营养/ }))
    expect(screen.getByRole('button', { name: /全部营养/ }).textContent).toContain('▴')
    expect(screen.getByText('micro nutrient 0')).toBeTruthy()
    expect(screen.getByText('micro nutrient 149')).toBeTruthy()
  })

  it('父组件 re-render 后折叠态得以保留（NutritionCollapse 已提到模块顶层）', async () => {
    // 修复前：NutritionCollapse 定义在抽屉函数体内，每次渲染都是新组件类型 →
    // React 卸载重建 → 内部 useState(false) 复位。真实时序是补全回包后
    // enriching 由 true→false 触发 re-render，用户刚展开的折叠区被收起。
    const nutrition = hugeNutrition(150)
    const product = baseProduct({ key_ingredients: { nutrition } })
    const { rerender } = render(
      <RetailProductDetailDrawer open product={product} onClose={() => {}} enriching />,
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /全部营养/ }))
    expect(screen.getByRole('button', { name: /全部营养/ }).textContent).toContain('▴')

    rerender(
      <RetailProductDetailDrawer open product={product} onClose={() => {}} enriching={false} />,
    )
    // 修复后：仍保持展开
    expect(screen.getByRole('button', { name: /全部营养/ }).textContent).toContain('▴')
  })

  it('主区现在展示 energy-kj（后端归一的 kJ 能量不再掉进折叠区）', () => {
    renderDrawer(
      baseProduct({
        key_ingredients: { nutrition: { 'energy-kcal': 375, 'energy-kj': 1570, proteins: 80 } },
      }),
    )
    expect(screen.getByText('375.0')).toBeTruthy()
    // kJ 能量进主区（修复前它被挤进「全部营养」折叠区）
    expect(screen.getByText('1570.0')).toBeTruthy()
    // 三项全在主区 → 没有长尾项 → 不渲染折叠按钮
    expect(screen.queryByRole('button', { name: /全部营养/ })).toBeNull()
  })

  it('微量营养素不再被塌成 0.0：vitamin-d 1e-7 g 显示为 0.10 µg', () => {
    // 后端 round(...,10) 保住 1e-7 g（=0.1 µg）；前端换算后按量级选精度，
    // 修复前统一 toFixed(1) 会显示成「0.0 µg」。
    renderDrawer(
      baseProduct({ key_ingredients: { nutrition: { 'vitamin-d': 1e-7, 'energy-kcal': 375 } } }),
    )
    expect(screen.getByText(/^0\.10$/)).toBeTruthy()
  })

  it('普通营养换算与单位正确：钙 0.113 g → 113 mg，蛋白 10 g → 10.0 g', () => {
    renderDrawer(
      baseProduct({ key_ingredients: { nutrition: { calcium: 0.113, proteins: 10 } } }),
    )
    // 钙按 OFF 克存储，换算后应为 113（mg），而不是 0.1
    expect(screen.getByText(/^113$/)).toBeTruthy()
    expect(screen.getByText(/^10\.0$/)).toBeTruthy()
  })
})

// ═══════════════════════════════════════════════════════════════
// F. 映射层透传：mergeEnrichedProduct / isMeaningfulValue
// ═══════════════════════════════════════════════════════════════

describe('F. 映射层透传（缓存行 + 补全数据的合并语义）', () => {
  it('isMeaningfulValue：null/空白/占位符/空容器/数值 0 判为无意义', () => {
    for (const v of [null, undefined, '', '   ', 'Unknown', 'unknown', '-', '—', '未知', [], {}, 0]) {
      expect(isMeaningfulValue(v)).toBe(false)
    }
    // 数值 0 也在补全场景视为无意义：0 价/0 评分会抹掉本地真实值。
    for (const v of ['Carrefour', 3.5, false, ['a'], { a: 1 }]) {
      expect(isMeaningfulValue(v)).toBe(true)
    }
  })

  it('补全不覆盖身份键 id（收藏/对比指向主键而非条码）', () => {
    const merged = mergeEnrichedProduct(
      baseProduct({ id: 7 }),
      { id: '3017620422003', product_name: 'x' } as unknown as RetailProductDetail,
    )
    expect(merged.id).toBe(7)
  })

  it('补全不用占位符抹掉本地品牌/价格/功效', () => {
    const merged = mergeEnrichedProduct(
      baseProduct({ brand: 'AuditBrand', price: 199, effects: ['增肌'] }),
      {
        brand: 'Unknown',
        price: null,
        effects: [],
        product_name: '审计用乳清蛋白',
      } as unknown as RetailProductDetail,
    )
    expect(merged.brand).toBe('AuditBrand')
    expect(merged.price).toBe(199)
    expect(merged.effects).toEqual(['增肌'])
  })

  it('key_ingredients 逐键合并：补全优先，缓存行独有键保留', () => {
    const merged = mergeEnrichedProduct(
      baseProduct({ key_ingredients: { nutrition: { proteins: 80 }, packaging: '袋装' } }),
      {
        key_ingredients: { manufacturing_places: ['Auckland'], nutrition: { proteins: 81 } },
      } as unknown as RetailProductDetail,
    )
    const ki = merged.key_ingredients as Record<string, unknown>
    expect(ki.packaging).toBe('袋装')                       // 缓存行独有 → 保留
    expect(ki.manufacturing_places).toEqual(['Auckland'])   // 补全新增 → 写入
    expect((ki.nutrition as Record<string, number>).proteins).toBe(81) // 补全优先
  })

  it('key_ingredients 的 nutrition 已深合并：补全只带部分营养键时不丢缓存行其余营养', () => {
    const merged = mergeEnrichedProduct(
      baseProduct({ key_ingredients: { nutrition: { 'energy-kcal': 375, proteins: 80, fat: 6.5 } } }),
      {
        key_ingredients: { nutrition: { proteins: 81 } },
      } as unknown as RetailProductDetail,
    )
    const nutrition = (merged.key_ingredients as Record<string, unknown>).nutrition as Record<string, number>
    // 补全的 proteins 覆盖，缓存行原有的 energy-kcal/fat 必须保留
    expect(nutrition.proteins).toBe(81)
    expect(nutrition['energy-kcal']).toBe(375)
    expect(nutrition.fat).toBe(6.5)
  })

  it('补全 payload 的 price:0 / avg_rating:0 不再抹掉本地有效价格与评分', () => {
    // isMeaningfulValue 已把数值 0 判为无意义（不覆盖本地真实值）。
    const merged = mergeEnrichedProduct(
      baseProduct({ price: 199, avg_rating: 4.5 }),
      { price: 0, avg_rating: 0 } as unknown as RetailProductDetail,
    )
    expect(merged.price).toBe(199)
    expect(merged.avg_rating).toBe(4.5)
  })

  it("补全 payload 的 'Unknown' 品牌不覆盖本地真实品牌", () => {
    const merged = mergeEnrichedProduct(
      baseProduct({ brand: 'BioFarma' }),
      { brand: 'Unknown' } as unknown as RetailProductDetail,
    )
    expect(merged.brand).toBe('BioFarma')
  })
})


describe('E. 脏数据健壮性', () => {
  const dirtyCases: Array<[string, unknown]> = [
    ['null', null],
    ['undefined', undefined],
    ['字符串', 'proteins:8'],
    ['数组', [{ nutrition: { proteins: 8 } }]],
    ['数字', 42],
  ]

  it.each(dirtyCases)('key_ingredients 为 %s 时不崩溃，抽屉正常渲染', (_label, dirty) => {
    const product = baseProduct({ key_ingredients: dirty as RetailProductDetail['key_ingredients'] })
    expect(() => renderDrawer(product)).not.toThrow()
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(screen.getByText('审计用乳清蛋白')).toBeTruthy()
  })

  it('nutrition 为字符串时不崩溃（可能渲染异常行，但不得白屏）', () => {
    const product = baseProduct({
      key_ingredients: { nutrition: 'abc' } as unknown as RetailProductDetail['key_ingredients'],
    })
    expect(() => renderDrawer(product)).not.toThrow()
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('nutrition 为数组时不崩溃', () => {
    const product = baseProduct({
      key_ingredients: { nutrition: [1, 2, 3] } as unknown as RetailProductDetail['key_ingredients'],
    })
    expect(() => renderDrawer(product)).not.toThrow()
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('nutrition 值为对象时被安全跳过，不再崩溃白屏', () => {
    // 修复前：抽屉零守卫，React 抛 "Objects are not valid as a React child"，
    // 项目无 ErrorBoundary → 整页白屏。修复后：条目构建与 renderRow 双重防御，
    // 非标量值直接跳过。
    const product = baseProduct({
      key_ingredients: {
        nutrition: { proteins: { value: 8, unit: 'g' }, fat: 6.5 },
      } as unknown as RetailProductDetail['key_ingredients'],
    })
    expect(() => renderDrawer(product)).not.toThrow()
    expect(screen.getByRole('dialog')).toBeTruthy()
    // 同对象里的标量值仍正常渲染
    expect(screen.getByText(/^6\.5$/)).toBeTruthy()
  })

  it('key_ingredients 里 labels/countries/stores 为对象/数字时 asArray 兜底不崩溃', () => {
    const product = baseProduct({
      key_ingredients: {
        labels: { a: 1 },
        countries: 123,
        stores: [null, undefined, 'Carrefour'],
      } as unknown as RetailProductDetail['key_ingredients'],
    })
    expect(() => renderDrawer(product)).not.toThrow()
    expect(screen.getByText(/Carrefour/)).toBeTruthy()
  })

  it('product 为 null 时抽屉不渲染（open 但无数据）', () => {
    const { container } = render(
      <RetailProductDetailDrawer open product={null} onClose={() => {}} />,
    )
    expect(container.querySelector('[role="dialog"]')).toBeNull()
  })
})
