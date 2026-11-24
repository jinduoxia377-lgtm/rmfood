/**
 * 市售产品详情「按条码实时补全」正确性与竞态审计测试（audit-frontend-race 专有）
 *
 * 说明：同目录 `retail-detail-audit.test.tsx` 由并行审计任务（audit-integration）占用，
 * 本文件独立命名以避免并发覆盖，只覆盖本任务修复的 5 类缺陷。
 *
 * 每条用例都对应审计报告里的一条缺陷，且设计为「修复前失败、修复后通过」：
 *
 *  S2-1 跨产品竞态：A 的慢响应/失败不得清掉后打开的 B 的加载态
 *       （修复前：单一布尔 detailEnriching + finally 无条件 setDetailEnriching(false)）
 *  S2-2 占位值覆盖：补全返回 brand='Unknown'（后端 mapper 默认值）不得覆盖缓存行品牌
 *       （修复前：isMeaningfulValue('Unknown') === true）
 *  S2-3 id 身份：补全 payload 里的 id（条码）不得覆盖列表行 id（收藏/对比身份键）
 *       （修复前：mergeEnrichedProduct 逐键覆盖，收藏会拿条码当 product_id 发给后端）
 *  S3-1 失败提示：补全失败时抽屉内如实提示，而不是「加载提示消失但数据还是旧的」
 *       （修复前：catch 仅 logger.warn）
 *  S3-2 重复请求：同一产品反复开关抽屉只打一次 OFF（会话缓存 + 在途请求共享）
 *       （修复前：每次打开都重新请求）
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react'
import '@/i18n'
import RetailProductSearchPanel, {
  isMeaningfulValue,
  mergeEnrichedProduct,
  evictOldestCacheEntry,
} from '../RetailProductSearchPanel'
import type { RetailProductDetail } from '@/api/searchNew'

// ── mock 依赖（与 retail-product.test.tsx 同范式）──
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
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

beforeEach(() => {
  vi.resetAllMocks()
})

// ── 测试辅助 ──

type Deferred<T> = {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (reason?: unknown) => void
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

/** 后端 DB 缓存行（历史旧 schema，key_ingredients 稀疏）→ 前端 mapOFFProduct 的原始形状 */
function cachedRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 101,
    product_name: '缓存乳清蛋白',
    brand: 'BioFarma',
    category: '营养补充剂',
    price: 299,
    avg_rating: 4.6,
    image_urls: [],
    effects: ['增肌'],
    allergens_tags: [],
    additives_tags: [],
    ecoscore_grade: 'a',
    source: 'openfoodfacts',
    data_origin: 'internet_cache',
    external_id: '6901234567890',
    key_ingredients: { nutrition: { 'energy-kcal': 375, proteins: 80 } },
    ...overrides,
  }
}

/** 渲染面板 → 输入关键词 → 搜索（mock 返回给定 items） */
async function renderAndSearch(items: unknown[]) {
  mocks.searchOpenFoodFacts.mockResolvedValue({
    items,
    total: items.length,
    page: 1,
    page_size: 20,
    data_source: 'postgresql_ilike',
  })
  mocks.getOpenFoodFactsCategories.mockResolvedValue([])
  mocks.getPantryRetailProducts.mockResolvedValue([])
  mocks.getSearchSuggestions.mockResolvedValue({ suggestions: [] })

  render(<RetailProductSearchPanel />)
  fireEvent.change(screen.getByPlaceholderText(/输入中文关键词/), {
    target: { value: '蛋白粉' },
  })
  // 默认 realtime=true → 搜索按钮文案为 '实时搜索 OpenFoodFacts'
  fireEvent.click(screen.getByRole('button', { name: '实时搜索 OpenFoodFacts' }))
  await waitFor(() => expect(mocks.searchOpenFoodFacts).toHaveBeenCalled())
}

/** 打开某产品的详情抽屉（点产品名文本冒泡到卡片根 onClick） */
async function openDetail(name: string) {
  fireEvent.click(screen.getByText(name))
  return screen.findByRole('dialog')
}

const ENRICHING_TEXT = /正在拉取完整产品数据/

// ═══════════════════════════════════════════
// 0. 纯函数：占位值判定 + 合并规则（S2）
// ═══════════════════════════════════════════
describe('isMeaningfulValue：占位值必须判为「无意义」(S2)', () => {
  it("'Unknown' / '-' / 空白 / '未知' 都不算有效值（修复前 'Unknown' 被判为有意义）", () => {
    expect(isMeaningfulValue('Unknown')).toBe(false)
    expect(isMeaningfulValue(' unknown ')).toBe(false)
    expect(isMeaningfulValue('-')).toBe(false)
    expect(isMeaningfulValue('—')).toBe(false)
    expect(isMeaningfulValue('  ')).toBe(false)
    expect(isMeaningfulValue('未知')).toBe(false)
    expect(isMeaningfulValue(null)).toBe(false)
    expect(isMeaningfulValue(undefined)).toBe(false)
    expect(isMeaningfulValue([])).toBe(false)
    expect(isMeaningfulValue({})).toBe(false)
  })

  it('真实值仍判为有意义（避免误伤）', () => {
    expect(isMeaningfulValue('BioFarma')).toBe(true)
    expect(isMeaningfulValue('汤臣倍健')).toBe(true)
    expect(isMeaningfulValue(['Carrefour'])).toBe(true)
    expect(isMeaningfulValue({ packaging: '袋装' })).toBe(true)
  })
})

describe('mergeEnrichedProduct：合并规则 (S2)', () => {
  const base = {
    id: 101,
    product_name: '缓存乳清蛋白',
    brand: 'BioFarma',
    price: 299,
    key_ingredients: { nutrition: { proteins: 80 } },
  } as unknown as RetailProductDetail

  it("enriched brand='Unknown' 不得覆盖本地更好品牌（修复前会被覆盖）", () => {
    const enriched = {
      brand: 'Unknown',
      product_name: '',
      category: null,
    } as unknown as RetailProductDetail
    const merged = mergeEnrichedProduct(base, enriched)
    expect(merged.brand).toBe('BioFarma')
    expect(merged.product_name).toBe('缓存乳清蛋白')
  })

  it('enriched id（条码）不得覆盖 base id（修复前会被覆盖成条码）', () => {
    const enriched = { id: '6901234567890' } as unknown as RetailProductDetail
    const merged = mergeEnrichedProduct(base, enriched)
    expect(merged.id).toBe(101)
  })

  it('有意义的富数据覆盖 + key_ingredients 逐键合并（enriched 优先）', () => {
    const enriched = {
      brand: 'BioFarma New',
      key_ingredients: { packaging: '袋装', nutrition: { proteins: 90 } },
    } as unknown as RetailProductDetail
    const merged = mergeEnrichedProduct(base, enriched)
    expect(merged.brand).toBe('BioFarma New')
    expect(merged.key_ingredients).toMatchObject({
      packaging: '袋装',
      nutrition: { proteins: 90 },
    })
    // 本地价格不被空值抹掉
    expect(merged.price).toBe(299)
  })
})

// ═══════════════════════════════════════════
// 1. S2-1 跨产品竞态：A 的慢响应不得清掉 B 的加载态
// ═══════════════════════════════════════════
describe('详情补全跨产品竞态 (S2-1)', () => {
  it('A 的响应晚于 B 打开时才返回 → 仍显示 B 的加载提示，且 A 的数据不覆盖 B', async () => {
    const reqA = deferred<RetailProductDetail | null>()
    const reqB = deferred<RetailProductDetail | null>()
    mocks.getOpenFoodFactByBarcode
      .mockImplementationOnce(() => reqA.promise)
      .mockImplementationOnce(() => reqB.promise)

    await renderAndSearch([
      cachedRow({ id: 101, product_name: '产品A', external_id: '6900000000001' }),
      cachedRow({ id: 102, product_name: '产品B', external_id: '6900000000002' }),
    ])

    // 打开 A → A 请求在途
    await openDetail('产品A')
    await waitFor(() => expect(mocks.getOpenFoodFactByBarcode).toHaveBeenCalledTimes(1))
    expect(screen.getByText(ENRICHING_TEXT)).toBeTruthy()

    // 立刻关闭再打开 B（模拟「快速点开 A、关闭、点开 B」）
    fireEvent.click(within(screen.getByRole('dialog')).getByLabelText('关闭'))
    // 直接点 B 的卡片：抽屉退出动画未结束也不影响事件，openProductDetail 会推进请求序号
    await openDetail('产品B')
    await waitFor(() => expect(mocks.getOpenFoodFactByBarcode).toHaveBeenCalledTimes(2))
    expect(screen.getByText(ENRICHING_TEXT)).toBeTruthy()

    // ── 关键步骤：让 A 的请求在 B 之后返回 ──
    await act(async () => {
      reqA.resolve({
        id: '6900000000001',
        key_ingredients: { packaging: 'A包装' },
      } as unknown as RetailProductDetail)
      await reqA.promise
    })

    // 修复前：A 的 finally 无条件 setDetailEnriching(false) → B 的加载提示被提前清掉
    expect(screen.getByText(ENRICHING_TEXT)).toBeTruthy()
    // A 的数据也不得回填到 B 的详情
    expect(screen.queryByText('A包装')).toBeNull()

    // B 返回后：B 的富数据出现，加载提示消失
    await act(async () => {
      reqB.resolve({
        id: '6900000000002',
        key_ingredients: { packaging: 'B包装' },
      } as unknown as RetailProductDetail)
      await reqB.promise
    })
    await waitFor(() => {
      expect(screen.getByText('B包装')).toBeTruthy()
      expect(screen.queryByText(ENRICHING_TEXT)).toBeNull()
    })
  })

  it('A 请求失败晚于 B 打开 → 不得把 B 标记为补全失败（失败标记也按请求守卫）', async () => {
    const reqA = deferred<RetailProductDetail | null>()
    const reqB = deferred<RetailProductDetail | null>()
    mocks.getOpenFoodFactByBarcode
      .mockImplementationOnce(() => reqA.promise)
      .mockImplementationOnce(() => reqB.promise)

    await renderAndSearch([
      cachedRow({ id: 201, product_name: '产品A2', external_id: '6900000000011' }),
      cachedRow({ id: 202, product_name: '产品B2', external_id: '6900000000012' }),
    ])

    await openDetail('产品A2')
    await waitFor(() => expect(mocks.getOpenFoodFactByBarcode).toHaveBeenCalledTimes(1))
    fireEvent.click(within(screen.getByRole('dialog')).getByLabelText('关闭'))
    await openDetail('产品B2')
    await waitFor(() => expect(mocks.getOpenFoodFactByBarcode).toHaveBeenCalledTimes(2))

    await act(async () => {
      reqA.reject(new Error('OFF 429 Too Many Requests'))
      await reqA.promise.catch(() => {})
    })

    // B 仍在加载：A 的失败不得提前结束 B 的加载态，也不得在 B 的抽屉里显示失败提示
    expect(screen.getByText(ENRICHING_TEXT)).toBeTruthy()
    expect(screen.queryByText(/实时数据源暂不可用/)).toBeNull()
  })
})

// ═══════════════════════════════════════════
// 2. S2-2 占位值覆盖：'Unknown' 不得覆盖真实品牌
// ═══════════════════════════════════════════
describe('补全占位值覆盖 (S2-2)', () => {
  it("补全返回 brand='Unknown' 时，抽屉仍展示缓存行的品牌（修复前显示 Unknown）", async () => {
    mocks.getOpenFoodFactByBarcode.mockResolvedValue({
      id: '6901234567890',
      product_name: '',
      // 后端 mapper：brand = raw.get('brands') or 'Unknown'（OFF 无品牌时的默认值）
      brand: 'Unknown',
      category: null,
      key_ingredients: { packaging: '袋装充氮' },
    } as unknown as RetailProductDetail)

    await renderAndSearch([cachedRow()])
    const dialog = await openDetail('缓存乳清蛋白')

    await waitFor(() => expect(screen.getByText('袋装充氮')).toBeTruthy())
    // 真实品牌保留在抽屉内（头部徽章 + 基本信息行各一处），且占位符没有渗进抽屉
    expect(within(dialog).getAllByText('BioFarma').length).toBeGreaterThan(0)
    expect(within(dialog).queryByText('Unknown')).toBeNull()
  })
})

// ═══════════════════════════════════════════
// 3. S2-3 id 身份：收藏/对比必须用列表行 id，而不是条码
// ═══════════════════════════════════════════
describe('补全 payload 的 id 不得篡改身份键 (S2-3)', () => {
  it('补全后抽屉内点收藏，仍以列表行 id 调用收藏 API（修复前传条码）', async () => {
    mocks.addToPantryRetailProduct.mockResolvedValue({ status: 'added' })
    mocks.getOpenFoodFactByBarcode.mockResolvedValue({
      id: '6901234567890',
      brand: 'BioFarma',
      key_ingredients: { packaging: '袋装充氮' },
    } as unknown as RetailProductDetail)

    await renderAndSearch([cachedRow()])
    const dialog = await openDetail('缓存乳清蛋白')
    await waitFor(() => expect(screen.getByText('袋装充氮')).toBeTruthy())

    fireEvent.click(within(dialog).getByRole('button', { name: '收藏' }))
    await waitFor(() => expect(mocks.addToPantryRetailProduct).toHaveBeenCalledTimes(1))
    expect(mocks.addToPantryRetailProduct).toHaveBeenCalledWith(101)
  })
})

// ═══════════════════════════════════════════
// 4. S3-1 补全失败的用户体验：抽屉内诚实提示
// ═══════════════════════════════════════════
describe('补全失败提示 (S3-1)', () => {
  it('补全失败后抽屉显示失败提示，同时保留缓存数据', async () => {
    mocks.getOpenFoodFactByBarcode.mockRejectedValue(new Error('OFF timeout'))

    await renderAndSearch([cachedRow()])
    const dialog = await openDetail('缓存乳清蛋白')

    await waitFor(() => expect(within(dialog).getByText(/实时数据源暂不可用/)).toBeTruthy())
    // 加载提示不能和失败提示同时挂着
    expect(screen.queryByText(ENRICHING_TEXT)).toBeNull()
    // 缓存数据仍在（不被失败抹掉）
    expect(within(dialog).getAllByText('BioFarma').length).toBeGreaterThan(0)
  })
})

// ═══════════════════════════════════════════
// 5. S3-2 重复请求：反复开关同一产品不重复打 OFF
// ═══════════════════════════════════════════
describe('补全请求频次 (S3-2)', () => {
  it('同一产品关闭后再打开：复用会话缓存，不再请求 OFF（修复前会请求第二次）', async () => {
    mocks.getOpenFoodFactByBarcode.mockResolvedValue({
      id: '6901234567890',
      brand: 'BioFarma',
      key_ingredients: { packaging: '袋装充氮' },
    } as unknown as RetailProductDetail)

    await renderAndSearch([cachedRow()])
    await openDetail('缓存乳清蛋白')
    await waitFor(() => expect(screen.getByText('袋装充氮')).toBeTruthy())
    expect(mocks.getOpenFoodFactByBarcode).toHaveBeenCalledTimes(1)

    // 关闭抽屉（退出动画超时兜底 260ms 后卸载）
    fireEvent.click(within(screen.getByRole('dialog')).getByLabelText('关闭'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), { timeout: 3000 })

    // 重新打开同一产品
    await openDetail('缓存乳清蛋白')

    // 修复前：第二次请求 OFF（次数变 2）；修复后：命中会话缓存，仍为 1
    expect(mocks.getOpenFoodFactByBarcode).toHaveBeenCalledTimes(1)
    // 缓存数据立刻可见
    await waitFor(() => expect(screen.getByText('袋装充氮')).toBeTruthy())
  })
})

// ═══════════════════════════════════════════
// 5b. S3-2b 会话缓存 FIFO 淘汰：超过上限后淘汰最老条码、保留最新
// ═══════════════════════════════════════════
describe('会话缓存 FIFO 淘汰 evictOldestCacheEntry (S3-2b)', () => {
  it('未超上限：不淘汰任何条目', () => {
    const cache = new Map<string, unknown>([['a', 1], ['b', 2]])
    evictOldestCacheEntry(cache, 50)
    expect(cache.size).toBe(2)
    expect(cache.has('a')).toBe(true)
    expect(cache.has('b')).toBe(true)
  })

  it('刚好到上限：不淘汰', () => {
    const cache = new Map<string, unknown>(Array.from({ length: 50 }, (_, i) => [`k${i}`, i]))
    evictOldestCacheEntry(cache, 50)
    expect(cache.size).toBe(50)
  })

  it('超过上限 1 条：淘汰最老（插入序首位），保留最新（S3-2b 核心语义）', () => {
    const cache = new Map<string, unknown>(Array.from({ length: 50 }, (_, i) => [`k${i}`, i]))
    // 写入第 51 条（最新）
    cache.set('k50', 50)
    evictOldestCacheEntry(cache, 50)
    // 淘汰最老的 k0，保留其余 + 最新 k50
    expect(cache.size).toBe(50)
    expect(cache.has('k0')).toBe(false)
    expect(cache.has('k1')).toBe(true)
    expect(cache.has('k50')).toBe(true)
  })

  it('连续多次写入：始终维持上限、始终淘汰最老（FIFO 而非 LRU/随机）', () => {
    const cache = new Map<string, unknown>()
    for (let i = 0; i < 60; i++) {
      cache.set(`k${i}`, i)
      evictOldestCacheEntry(cache, 50)
    }
    // 最终应恰好 50 条，且是最新的 k10..k59（最老 k0..k9 被逐个淘汰）
    expect(cache.size).toBe(50)
    expect(cache.has('k0')).toBe(false)
    expect(cache.has('k9')).toBe(false)
    expect(cache.has('k10')).toBe(true)
    expect(cache.has('k59')).toBe(true)
  })

  it('空缓存 / 单条：不抛错', () => {
    const empty = new Map<string, unknown>()
    expect(() => evictOldestCacheEntry(empty, 50)).not.toThrow()
    const single = new Map<string, unknown>([['a', 1]])
    expect(() => evictOldestCacheEntry(single, 50)).not.toThrow()
    expect(single.size).toBe(1)
  })
})

// ═══════════════════════════════════════════
// 6. S3-3 抽屉退出动画 vs 快速切换产品：新抽屉不得被旧的关闭定时器关掉
// ═══════════════════════════════════════════
describe('抽屉退出动画与快速切换 (S3-3)', () => {
  it('点关闭后 260ms 内打开另一个产品 → 新抽屉不被旧的退出兜底定时器关掉', async () => {
    mocks.getOpenFoodFactByBarcode.mockResolvedValue(null)

    await renderAndSearch([
      cachedRow({ id: 301, product_name: '产品C', external_id: '6900000000021' }),
      cachedRow({ id: 302, product_name: '产品D', external_id: '6900000000022' }),
    ])

    await openDetail('产品C')
    fireEvent.click(within(screen.getByRole('dialog')).getByLabelText('关闭'))
    // 退出动画未结束（200ms 动画 / 260ms 兜底）就打开另一个产品
    await openDetail('产品D')

    // 越过退出动画 + 兜底窗口
    await act(async () => { await new Promise((r) => setTimeout(r, 350)) })

    // 修复前：closing 未随产品切换复位 → 260ms 兜底定时器把刚打开的 D 抽屉关掉
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('产品D')).toBeTruthy()
  })
})
