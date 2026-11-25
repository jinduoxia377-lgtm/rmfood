/**
 * 市售产品详情抽屉——13 项 key_ingredients 字段【渲染实测】
 *
 * 目的：后端已补全 key_ingredients（代码里 `ki`）的 13 项字段，本文件验证的
 * 不是「读没读」，而是「是否真的每一项都被渲染到 UI」（读了但没渲染 = 真缺口）。
 *
 * 覆盖 13 字段 → 渲染位置：
 *  1. nutrition(嵌套 hyphen 键)        → 营养分区主营养 InfoRow + 折叠微量
 *  2. nutrition_grade                  → 营养分区徽章 + 头部徽章
 *  3. nova_group                       → 头部徽章 + 安全分区
 *  4. labels                           → 基本信息分区 detailLabels
 *  5. countries                        → 市场分区 detailCountries
 *  6. serving_size                     → 基本信息分区 detailServingSize
 *  7. ingredients[{text,id,percent}]   → 成分分区 chips + 百分比
 *  8. categories_tags                  → 基本信息分区 detailCategories
 *  9. packaging                        → 基本信息分区 detailPackaging
 * 10. quantity                         → 基本信息分区 detailQuantity
 * 11. stores                           → 市场分区 detailStores
 * 12. emb_codes                        → 安全分区 detailEmbCodes
 * 13. additives_n                      → 安全分区 detailAdditivesCount「共 N 种」徽章
 *
 * 扩展契约（第二 describe）：OFF 溯源 6 项 key_ingredients 字段 → 渲染位置：
 *  14. generic_name              → 基本信息分区 detailGenericName（品牌附近）
 *  15. brand_owner               → 基本信息分区 detailBrandOwner（品牌附近）
 *  16. origins                   → 市场分区 detailOrigins（原料来源地，数组 join）
 *  17. manufacturing_places      → 市场分区 detailManufacturingPlaces（生产地，数组 join）
 *  18. purchase_places           → 市场分区 detailPurchasePlaces（购买地，数组 join）
 *  19. environment_impact_level  → 安全分区 detailEnvironmentImpact（环境影响等级）
 *
 * 直接 render Drawer（open=true + Portal 到 document.body），语言锁定 zh-CN。
 */
import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import '@/i18n'
import RetailProductDetailDrawer from '../RetailProductDetailDrawer'
import type { RetailProductDetail } from '@/api/searchNew'

/** 含全 13 项 key_ingredients 字段的 mock product（每项取非空、可断言的唯一文本） */
function fullProduct(): RetailProductDetail {
  return {
    id: 99,
    product_name: '全字段测试麦片',
    brand: 'RenderBrand',
    category: '谷物早餐',
    sub_category: '即食麦片',
    formulation_type: '冲调',
    price: 49.9,
    currency: 'CNY',
    package_size: '500g',
    image_urls: [],
    full_ingredients: '全麦粉、糖、盐',
    effects: ['提供能量'],
    target_population: ['健身人群'],
    sales_channels: ['天猫'],
    avg_rating: 4.3,
    review_count: 128,
    allergens_tags: ['gluten:小麦'],
    additives_tags: ['E322'],
    traces_tags: ['nuts:坚果'],
    contaminants: [],
    ecoscore_grade: 'b',
    source: 'openfoodfacts',
    data_origin: 'internet_realtime',
    data_quality: 0.92,
    key_ingredients: {
      // 1. nutrition（嵌套 hyphen 键，主营养 + 微量）
      nutrition: {
        'energy-kcal': 375,
        proteins: 8.2,
        fat: 6.5,
        carbohydrates: 68,
        sugars: 22,
        fiber: 7.1,
        salt: 0.3,
        calcium: 120,
      },
      // 2. nutrition_grade
      nutrition_grade: 'a',
      // 3. nova_group
      nova_group: 4,
      // 4. labels
      labels: ['en:organic', 'en:vegetarian'],
      // 5. countries
      countries: ['en:china', 'en:germany'],
      // 6. serving_size
      serving_size: '40 g',
      // 7. ingredients（含 percent）
      ingredients: [
        { text: '全麦粉', id: 'whole-wheat-flour', percent: 62 },
        { text: '蔗糖', id: 'sucrose', percent: 18 },
      ],
      // 8. categories_tags
      categories_tags: ['en:breakfast-cereals', 'en:cereals'],
      // 9. packaging
      packaging: '纸盒包装',
      // 10. quantity
      quantity: '500 g',
      // 11. stores
      stores: ['Carrefour', 'Walmart'],
      // 12. emb_codes
      emb_codes: 'EMB 20123A',
      // 13. additives_n
      additives_n: 3,
      // 扩展契约：OFF 溯源 6 项（origins/manufacturing_places/purchase_places/brand_owner/generic_name/environment_impact_level）
      origins: ['Brazil', 'India'],
      manufacturing_places: ['Thailand', 'Vietnam'],
      purchase_places: ['Costco', 'Tesco'],
      brand_owner: 'GlobalFood Inc.',
      generic_name: '即食谷物',
      environment_impact_level: 'moderate',
    },
    // 头部/市场扩展字段
    external_id: '3017620422003',
    sku: 'SKU-99',
    product_line: '经典系列',
    monthly_sales: 540,
    reg_number: 'REG-2024-99',
    reg_type: '普通食品',
    approved_region: '中国',
    crawl_timestamp: '2024-06-01T00:00:00Z',
  }
}

function renderDrawer(product: RetailProductDetail = fullProduct()) {
  return render(
    <RetailProductDetailDrawer
      open
      product={product}
      onClose={() => {}}
    />,
  )
}

describe('13 项 key_ingredients 字段渲染实测', () => {
  it('① nutrition 嵌套：主营养 InfoRow 渲染 energy-kcal/proteins，微量折叠', () => {
    renderDrawer()
    // 主营养区：energy-kcal=375、proteins=8.2 直接可见
    expect(screen.getByText('375.0')).toBeTruthy()
    expect(screen.getByText('8.2')).toBeTruthy()
    // 微量营养（calcium=120）进折叠区，按钮存在（默认折叠）；8 项中仅 calcium 非主营养 → 1
    expect(screen.getByText(/全部营养（1）/)).toBeTruthy()
  })

  it('② nutrition_grade：营养等级徽章渲染（a → success）', () => {
    renderDrawer()
    // 头部 + 营养区各一枚；徽章文本 "营养等级: A" 被拆成多文本节点，用正则跨节点匹配
    const badges = screen.getAllByText(/营养等级:\s*A/)
    expect(badges.length).toBeGreaterThanOrEqual(1)
  })

  it('③ nova_group：NOVA 徽章渲染（头部 + 安全分区）', () => {
    renderDrawer()
    // 头部徽章 + 安全分区各一枚；"NOVA 4" 拆成多文本节点，用正则跨节点匹配
    expect(screen.getAllByText(/NOVA\s*4/).length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText(/NOVA 加工等级/).length).toBeGreaterThanOrEqual(1)
  })

  it('④ labels：标签渲染（readableTag 去前缀 + 连字符转空格）', () => {
    renderDrawer()
    // en:organic → "organic"、en:vegetarian → "vegetarian"
    expect(screen.getByText(/organic/)).toBeTruthy()
    expect(screen.getByText(/vegetarian/)).toBeTruthy()
  })

  it('⑤ countries：销售地区渲染', () => {
    renderDrawer()
    expect(screen.getByText('销售地区')).toBeTruthy()
    expect(screen.getByText('china, germany')).toBeTruthy()
  })

  it('⑥ serving_size：份量渲染', () => {
    renderDrawer()
    expect(screen.getByText('份量')).toBeTruthy()
    expect(screen.getByText('40 g')).toBeTruthy()
  })

  it('⑦ ingredients 数组：配料 chip + 百分比渲染', () => {
    renderDrawer()
    expect(screen.getByText('全麦粉')).toBeTruthy()
    expect(screen.getByText('蔗糖')).toBeTruthy()
    // percent → toFixed(0)% 
    expect(screen.getByText('62%')).toBeTruthy()
    expect(screen.getByText('18%')).toBeTruthy()
    // 计数徽章
    expect(screen.getByText(/2 种成分/)).toBeTruthy()
  })

  it('⑧ categories_tags：分类标签渲染（readableTag）', () => {
    renderDrawer()
    expect(screen.getByText('分类标签')).toBeTruthy()
    expect(screen.getByText('breakfast cereals, cereals')).toBeTruthy()
  })

  it('⑨ packaging：包装渲染', () => {
    renderDrawer()
    expect(screen.getByText('包装')).toBeTruthy()
    expect(screen.getByText('纸盒包装')).toBeTruthy()
  })

  it('⑩ quantity：净含量渲染', () => {
    renderDrawer()
    expect(screen.getByText('净含量')).toBeTruthy()
    expect(screen.getByText('500 g')).toBeTruthy()
  })

  it('⑪ stores：销售渠道(OFF)渲染', () => {
    renderDrawer()
    expect(screen.getByText('销售渠道(OFF)')).toBeTruthy()
    expect(screen.getByText('Carrefour, Walmart')).toBeTruthy()
  })

  it('⑫ emb_codes：生产批码渲染', () => {
    renderDrawer()
    expect(screen.getByText('生产批码')).toBeTruthy()
    expect(screen.getByText('EMB 20123A')).toBeTruthy()
  })

  it('⑬ additives_n：「共 N 种」计数徽章渲染', () => {
    renderDrawer()
    expect(screen.getByText('共 3 种')).toBeTruthy()
  })

  it('13 字段齐全时 5 个分区同时可见（基本信息/营养/安全/成分/市场）', () => {
    renderDrawer()
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(/基本信息/)).toBeTruthy()
    expect(within(dialog).getByText(/营养成分/)).toBeTruthy()
    expect(within(dialog).getByText(/食品安全/)).toBeTruthy()
    expect(within(dialog).getByText(/成分表/)).toBeTruthy()
    expect(within(dialog).getByText(/市场信息/)).toBeTruthy()
  })
})

describe('扩展契约 6 项 OFF 溯源字段渲染实测', () => {
  it('① generic_name：通用名渲染在基本信息分区（品牌附近）', () => {
    renderDrawer()
    expect(screen.getByText('通用名')).toBeTruthy()
    expect(screen.getByText('即食谷物')).toBeTruthy()
  })

  it('② brand_owner：品牌所有者渲染在基本信息分区', () => {
    renderDrawer()
    expect(screen.getByText('品牌所有者')).toBeTruthy()
    expect(screen.getByText('GlobalFood Inc.')).toBeTruthy()
  })

  it('③ origins：原料来源地渲染在市场分区（数组 join）', () => {
    renderDrawer()
    expect(screen.getByText('原料来源地')).toBeTruthy()
    expect(screen.getByText('Brazil, India')).toBeTruthy()
  })

  it('④ manufacturing_places：生产地渲染在市场分区（数组 join）', () => {
    renderDrawer()
    expect(screen.getByText('生产地')).toBeTruthy()
    expect(screen.getByText('Thailand, Vietnam')).toBeTruthy()
  })

  it('⑤ purchase_places：购买地渲染在市场分区（数组 join）', () => {
    renderDrawer()
    expect(screen.getByText('购买地')).toBeTruthy()
    expect(screen.getByText('Costco, Tesco')).toBeTruthy()
  })

  it('⑥ environment_impact_level：环境影响等级渲染在安全分区', () => {
    renderDrawer()
    expect(screen.getByText('环境影响等级')).toBeTruthy()
    expect(screen.getByText('moderate')).toBeTruthy()
  })

  it('6 项新字段齐全时无值仍诚实渲染：空 origins/空 generic_name 不臆造值', () => {
    const sparse = fullProduct()
    sparse.key_ingredients = {
      ...sparse.key_ingredients,
      origins: [],
      manufacturing_places: undefined,
      generic_name: '',
    } as typeof sparse.key_ingredients
    renderDrawer(sparse)
    // 有值的照常渲染
    expect(screen.getByText('购买地')).toBeTruthy()
    expect(screen.getByText('环境影响等级')).toBeTruthy()
    // 无值的字段不臆造值（label 行与既有 stores/countries 同范式恒显，但 value 为空、无伪造内容）
    expect(screen.queryByText('Brazil, India')).toBeNull()
    expect(screen.queryByText('Thailand, Vietnam')).toBeNull()
    expect(screen.queryByText('即食谷物')).toBeNull()
  })
})
