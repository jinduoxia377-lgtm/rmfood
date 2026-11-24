/**
 * 零售产品详情抽屉
 *
 * 右侧滑出面板，分区展示市售产品全字段：头部摘要 / 基本信息 / 营养成分 / 安全性 / 成分表 / 市场与来源。
 * 取代旧的 820px Dialog + 5 Tab（用户反馈「内容堆在一个小卡片当中」）——抽屉全高滚动 +
 * 分区卡范式，与食品原料详情（FoodMaterialDetailDrawer）跨模块统一。
 *
 * 设计：
 * - 外壳 Portal + 固定定位右侧抽屉（项目无现成 Drawer/Sheet，沿用金标准范式）。
 * - 展示原语（Section/InfoRow/hasValue/asArray/AnimatedCollapse）复用 detailDrawerPrimitives.tsx。
 * - Apple 令牌间距/圆角（--space-apple-* / --radius-Apple-*），曲线走全局 --ease-drawer。
 * - 诚实渲染：所有数据补全字段经 hasValue 守卫，空值不渲染、不臆造。
 */
import React, { useCallback, useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Badge, Button } from '@/components/ui';
import {
  Info, FileText, AlertTriangle, Tags, ShoppingCart, Globe,
  Database, ShieldCheck, Star, ExternalLink, FlaskConical,
  Package, Check, X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { RetailProductDetail } from '../../../api/searchNew';
import {
  Section, InfoRow, hasValue, asArray, AnimatedCollapse, getDrawerFocusables,
} from './detailDrawerPrimitives';

interface RetailProductDetailDrawerProps {
  open: boolean;
  product: RetailProductDetail | null;
  onClose: () => void;
  /** 正在按条码向 OFF 拉取完整单品（缓存行数据较稀疏时后台补全），用于显示加载提示 */
  enriching?: boolean;
  /**
   * 按条码补全失败（已保留缓存数据）。用于在抽屉内如实提示「数据未刷新」，
   * 避免用户只看到加载提示消失、却以为当前数据就是完整数据（S3）。
   */
  enrichFailed?: boolean;
  /** 收藏态 + 回调：抽屉承载列表卡同款动作，避免用户为收藏/对比被迫关闭 */
  isFav?: boolean;
  onToggleFav?: () => void;
  isSelected?: boolean;
  onToggleSelect?: () => void;
}

/** 将 OFF 标签（如 en:vitamin-c）转成可读名 */
function readableTag(tag?: string): string {
  if (!tag) return ''
  return tag.replace(/^[a-z]{2}:/, '').replace(/-/g, ' ')
}

/**
 * OFF 营养素：键 → 显示单位 + 【存储单位→显示单位的换算】。
 *
 * 关键事实（数据质量审计实证）：OFF 所有 `*_100g` 营养值【统一以克存储】——
 * 实测 `calcium_100g = 0.113`（= 113 mg），同一响应里的 `calcium_unit` / taxonomy 的
 * `unit:en: mg` 只是**显示单位**提示，不是存储单位。
 *
 * 因此旧实现「键→单位映射 + 原值 toFixed(1)」有两个量级错误：
 * - mg 类（钙/铁/锌…）：显示值比真值小 1000 倍（113 mg 显示成 0.1 mg）；
 * - µg 类（维生素 A/D/B12…）：小 1,000,000 倍。
 *
 * 换算链：显示值 = 存储值（克） × GRAM_TO_DISPLAY[显示单位]，再按量级选精度。
 */
// 配料原文语种码 → 可读标签（mapper 只产出 OFF 实际存在的语种，此处仅做展示名映射；
// 未列出的语言码原样大写显示，绝不臆造语言）
const LANG_LABELS: Readonly<Record<string, string>> = {
  default: '原文',
  zh: '中文', en: 'EN', de: 'DE', fr: 'FR', es: 'ES', it: 'IT', nl: 'NL',
  pt: 'PT', pl: 'PL', ru: 'RU', ar: 'AR', bg: 'BG', ro: 'RO', lt: 'LT',
  sq: 'SQ', hi: 'HI', or: 'OR', ab: 'AB', ja: 'JA', ko: 'KO', th: 'TH',
  vi: 'VI', id: 'ID', sv: 'SV', cs: 'CS', da: 'DA', fi: 'FI', no: 'NO',
  hu: 'HU', el: 'EL', tr: 'TR', uk: 'UK', he: 'HE', sk: 'SK', sl: 'SL',
  hr: 'HR', et: 'ET', ca: 'CA', lv: 'LV', kk: 'KK',
}

const MG_NUTRIENT_KEYS: ReadonlySet<string> = new Set([
  // 17 个 mg 类键（数据专家清单）
  'caffeine', 'calcium', 'cholesterol', 'copper', 'iron', 'magnesium',
  'manganese', 'phosphorus', 'potassium',
  'vitamin-b1', 'vitamin-b2', 'vitamin-b3', 'vitamin-b5', 'vitamin-b6',
  'vitamin-c', 'vitamin-e', 'zinc',
])

const UG_NUTRIENT_KEYS: ReadonlySet<string> = new Set([
  // 12 个 µg 类键（数据专家清单）
  'vitamin-a', 'vitamin-d', 'vitamin-b12', 'vitamin-b9', 'folates',
  'vitamin-k', 'beta-carotene', 'selenium', 'iodine', 'chromium',
  'molybdenum', 'biotin',
])

/**
 * 非「克」类特殊单位（OFF 官方口径）：
 * - alcohol 是 % vol（不是 g）；
 * - 能量 kcal/kJ 是能量，不是质量，不能乘 1000。
 */
const SPECIAL_NUTRIENT_UNITS: Readonly<Record<string, string>> = {
  alcohol: '% vol',
  'energy-kcal': 'kcal',
  'energy': 'kJ',
  'energy-kj': 'kJ',
}

/** 克 → 显示单位的换算因子（能量/酒精等非质量单位保持 1，不换算） */
const GRAM_TO_DISPLAY: Readonly<Record<string, number>> = {
  g: 1,
  mg: 1_000,
  'µg': 1_000_000,
  kcal: 1,
  kJ: 1,
  '% vol': 1,
}

/**
 * 显示单位（决定换算因子）。
 * 只对「已知口径」的键给 mg/µg；未知键一律 g（宁可单位保守，也不乘错 1000 倍）。
 */
function displayUnitFor(nutrient: string): string {
  const k = nutrient.toLowerCase()
  const special = SPECIAL_NUTRIENT_UNITS[k]
  if (special) return special
  if (MG_NUTRIENT_KEYS.has(k)) return 'mg'
  if (UG_NUTRIENT_KEYS.has(k)) return 'µg'
  return 'g'
}

/** 克存储值 → 显示单位值（能量/酒精原值返回） */
function fromGrams(value: number, unit: string): number {
  const factor = GRAM_TO_DISPLAY[unit] ?? 1
  return factor === 1 ? value : value * factor
}

/**
 * 换算后按量级选精度，避免 `113.00000000000001 mg` 这类浮点长尾：
 * ≥10 → 0 位小数；≥1 → 1 位；≥0.01 → 2 位；更小值用 2 位有效数字（不塌成 0.00）。
 */
function formatNutrientValue(value: number): string {
  if (value >= 10) return value.toFixed(0)
  if (value >= 1) return value.toFixed(1)
  if (value >= 0.01) return value.toFixed(2)
  if (value > 0) return String(Number(value.toPrecision(2)))
  return '0'
}

/**
 * 与后端 mapper._is_non_nutrient_key（backend/app/services/data_sources/openfoodfacts/mapper.py:74）
 * 对齐的前端防御：`ki.nutriments` 回退路径绕过后端黑名单，
 * 存量脏行里的 nutrition-score / nova-group / carbon-footprint / ph 等元数据不得当营养素渲染。
 */
const NON_NUTRIENT_PREFIXES: readonly string[] = [
  'nutrition-score', 'nutriscore', 'nova-group', 'carbon-footprint',
  'environmental', 'ecoscore', 'fruits-vegetables',
  'collagen-meat-protein-ratio', 'water-hardness', 'energy-from-fat',
]
function isNonNutrientNutrimentKey(nutrient: string): boolean {
  const k = nutrient.toLowerCase()
  if (k === 'ph') return true
  if (k.includes('estimate')) return true
  return NON_NUTRIENT_PREFIXES.some((prefix) => k.startsWith(prefix))
}

/**
 * 营养行：[键, 值, 是否以克存储]。
 * 克存储 = OFF `*_100g` 语义（嵌套 nutrition / nutriments 回退）；
 * false = 实时平铺后缀键（值已是 mg/µg/g 显示单位）。
 */
type NutrientEntry = [nutrient: string, value: number | string, storedInGrams: boolean]

/**
 * 实时路径平铺营养键（带 _g/_mg/_mcg/_kj/_kcal 后缀）→ OFF hyphen 显示键。
 * 双 schema 兼容：实时新数据无嵌套 nutrition 对象，营养平铺在 ki 顶层；
 * 这里把平铺后缀键归一到 mainKeys / displayUnitFor 认识的显示键。
 * 注意：平铺键的**值已经带显示单位**（calcium_mg 的值就是 mg），不得再乘换算因子。
 * 仅映射有值(>0)的键，缺值不进表（诚实渲染）。
 */
const FLAT_NUTRITION_KEY_MAP: Record<string, string> = {
  energy_kcal: 'energy-kcal',
  energy_kj: 'energy-kj',
  proteins_g: 'proteins',
  fats_g: 'fat',
  saturated_fat_g: 'saturated-fat',
  carbs_g: 'carbohydrates',
  sugars_g: 'sugars',
  fiber_g: 'fiber',
  sodium_mg: 'sodium',
  salt_g: 'salt',
  cholesterol_mg: 'cholesterol',
  calcium_mg: 'calcium',
  iron_mg: 'iron',
  magnesium_mg: 'magnesium',
  potassium_mg: 'potassium',
  zinc_mg: 'zinc',
  vitamin_c_mg: 'vitamin-c',
  vitamin_a_mcg: 'vitamin-a',
  vitamin_d_mcg: 'vitamin-d',
  vitamin_b12_mcg: 'vitamin-b12',
}

/**
 * 由平铺键的【原始后缀】推断单位（_mg→mg、_mcg→µg、_kj→kJ、_kcal→kcal、其余 g）。
 * 不能只靠归一后的显示键走 inferUnit——如 sodium_mg 归一为 sodium，而 OFF 的 sodium
 * 口径是 g，会错标单位。故平铺路径用后缀覆盖单位，保证诚实渲染。
 */
function inferFlatUnit(flatKey: string): string {
  const k = flatKey.toLowerCase()
  if (k.endsWith('_mcg')) return 'µg'
  if (k.endsWith('_mg')) return 'mg'
  if (k.endsWith('_kj')) return 'kJ'
  if (k.endsWith('_kcal')) return 'kcal'
  return 'g'
}

function getEcoscoreVariant(grade?: string): 'success' | 'warning' | 'destructive' | 'default' {
  switch (grade) {
    case 'a': return 'success'
    case 'b': return 'success'
    case 'c': return 'warning'
    case 'd': return 'warning'
    case 'e': return 'destructive'
    default: return 'default'
  }
}

/** 安全分区锚点 id（供置顶安全横幅 scrollIntoView 跳转） */
const SAFETY_SECTION_ID = 'retail-drawer-safety';

/**
 * 「全部营养」折叠区：避免长尾微量营养素把分区撑得过长。
 *
 * ⚠️ 必须定义在**模块顶层**，不能定义在抽屉组件体内：
 * 组件体内定义会让 React 在父组件每次 re-render 时重建组件类型 → 卸载重挂，
 * 导致用户展开后又被收回（详情按条码补全回包正好会触发一次 re-render）。
 * 提到顶层后展开态得以保留，同时避免上百行 InfoRow 的重复挂载。
 */
const NutritionCollapse: React.FC<{
  rows: NutrientEntry[];
  renderRow: (r: NutrientEntry) => React.ReactNode;
  count: number;
  label: string;
}> = ({ rows, renderRow, count, label }) => {
  const [open, setOpen] = useState(false);
  const contentId = useId();
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls={contentId}
        className="cursor-pointer text-xs text-muted-foreground select-none hover:text-foreground rounded-[var(--radius-Apple-sm)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {label} {open ? '▴' : '▾'}
      </button>
      <AnimatedCollapse open={open}>
        <div id={contentId} className="mt-1">{rows.map(renderRow)}</div>
      </AnimatedCollapse>
    </div>
  )
}

const RetailProductDetailDrawer: React.FC<RetailProductDetailDrawerProps> = ({
  open,
  product,
  onClose,
  enriching = false,
  enrichFailed = false,
  isFav = false,
  onToggleFav,
  isSelected = false,
  onToggleSelect,
}) => {
  const { t } = useTranslation()
  const rp = useCallback(
    (key: string, opts?: Record<string, unknown>): string => t(`pages.database.retailProduct.${key}`, opts),
    [t],
  )

  // P0-1 退出动画：closing=true 后面板滑出/遮罩淡出，onAnimationEnd（或超时兜底）才回调 onClose 卸载。
  // Esc / 点击遮罩 / 关闭按钮一律走 requestClose（进入 closing 流程），不瞬时卸载。
  const [closing, setClosing] = useState(false)
  // 配料原文语种切换（用户手动选中的语言码；null = 跟随 mapper 的默认择优）。
  // ⚠️ 必须声明在下方 `if (!open…) return null` 之前（hooks 规则）。
  const [activeIngLang, setActiveIngLang] = useState<string | null>(null)
  // 产品图片当前展示索引（OFF 常返回 front/ingredients/nutrition/packaging 多张）。
  // ⚠️ 同样必须在下方 `if (!open…) return null` 之前声明（hooks 规则）。
  const [imageIndex, setImageIndex] = useState(0);
  const panelRef = React.useRef<HTMLDivElement | null>(null);
  const previouslyFocusedRef = React.useRef<HTMLElement | null>(null);
  // onClose 可能是父组件每次渲染新建的箭头函数，用 ref 持有最新引用，稳定退出动画定时器。
  const onCloseRef = React.useRef<() => void>(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  const requestClose = useCallback(() => { setClosing(true); }, []);

  // 重新打开时复位 closing
  // 注意：deps 必须含产品身份键 —— 否则「点关闭 → 退出动画未结束就打开另一个产品」时
  // open 一直是 true，closing 仍为 true，260ms 的退出兜底定时器会把新打开的抽屉自己关掉。
  useEffect(() => { if (open) setClosing(false); }, [open, product?.id]);

  // 切换到不同产品时复位「视图态」，避免上一个产品的选择残留：
  // - imageIndex 越界（新产品图更少）虽已有 ?? [0] 兜底，仍应显式回主图；
  // - activeIngLang 指向新产品不存在的语种时会回落默认，但仍应清空以回到择优默认。
  const prevProductIdRef = React.useRef<number | undefined>(undefined);
  useEffect(() => {
    const pid = product?.id;
    if (prevProductIdRef.current !== undefined && prevProductIdRef.current !== pid) {
      setImageIndex(0);
      setActiveIngLang(null);
    }
    prevProductIdRef.current = pid;
  }, [product?.id]);

  // 退出动画超时兜底（260ms > 面板退出 200ms）
  useEffect(() => {
    if (!closing) return undefined;
    const timer = window.setTimeout(() => onCloseRef.current(), 260);
    return () => window.clearTimeout(timer);
  }, [closing]);

  // 面板退出动画结束 → 卸载。仅当事件目标是面板本身（滑出动画所在元素）且 closing 态。
  // ⚠️ 必须在下方 `if (!open…) return null` 之前声明（hooks 规则）。
  const handlePanelAnimationEnd = useCallback((e: React.AnimationEvent<HTMLDivElement>) => {
    if (!closing) return;
    if (e.target !== e.currentTarget) return;
    onCloseRef.current();
  }, [closing]);

  // 安全横幅 → 锚点滚动到安全性分区（reduced-motion 下立即跳转）
  const scrollToSafety = useCallback(() => {
    const el = document.getElementById(SAFETY_SECTION_ID);
    if (!el) return;
    const reduce = typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }, []);

  // S2 焦点管理（WCAG 2.4.3 / 4.1.2）：打开记录触发元素并移焦点入抽屉；关闭还原焦点。
  useEffect(() => {
    if (!open) return undefined;
    previouslyFocusedRef.current = (document.activeElement as HTMLElement) ?? null;
    const panel = panelRef.current;
    if (panel) {
      // 用稳定的 data-* 定位关闭按钮：不能用 aria-label 文案做选择器，
      // 否则一旦本地化文案变化（en/de），焦点初始化就静默失效。
      const closeBtn = panel.querySelector<HTMLElement>('[data-rp-drawer-close]');
      if (closeBtn) closeBtn.focus();
      else {
        const focusables = getDrawerFocusables(panel);
        (focusables[0] ?? panel).focus();
      }
    }
    return () => {
      const prev = previouslyFocusedRef.current;
      if (prev && typeof prev.focus === 'function') prev.focus();
      previouslyFocusedRef.current = null;
    };
  }, [open]);

  // Esc 关闭 + Tab 焦点陷阱
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); requestClose(); return; }
      if (e.key === 'Tab') {
        const panel = panelRef.current;
        if (!panel) return;
        const focusables = getDrawerFocusables(panel);
        if (focusables.length === 0) { e.preventDefault(); return; }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        const inPanel = active != null && panel.contains(active);
        if (e.shiftKey) {
          if (active === first || !inPanel) { e.preventDefault(); last.focus(); }
        } else if (active === last || !inPanel) {
          e.preventDefault(); first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, requestClose]);

  // 打开时锁定 body 滚动（还原进入前 overflow 值，StrictMode 双挂载成对抵消）
  useEffect(() => {
    if (!open) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prevOverflow; };
  }, [open]);

  if (!open || !product) return null;

  // ── 派生数据（early-return 之后，纯 const，不含 hook）──
  const ki = (product.key_ingredients ?? {}) as Record<string, unknown>
  const novaGroup = ki.nova_group as number | undefined
  // 营养等级双读：旧实时数据写 nutri_score（大写字母），存量数据写 nutrition_grade。
  // 统一 toLowerCase() 归一后再判断 a/b，两种 schema 都能点亮等级徽章。
  const nutritionGradeRaw = (ki.nutrition_grade as string | undefined) ?? (ki.nutri_score as string | undefined)
  const nutritionGrade = nutritionGradeRaw != null && nutritionGradeRaw !== ''
    ? String(nutritionGradeRaw).toLowerCase()
    : undefined
  const labels = asArray(ki.labels)
  const countries = asArray(ki.countries).map(readableTag)
  const servingSize = ki.serving_size as string | undefined
  // 数据补全：从 key_ingredients 挖掘此前未展示的 OFF 字段（均 hasValue 守卫）
  const categoriesTags = asArray(ki.categories_tags).map(readableTag)
  const packaging = ki.packaging as string | undefined
  const quantity = ki.quantity as string | undefined
  const stores = asArray(ki.stores)
  const embCodes = ki.emb_codes as string | undefined
  // 添加剂计数双读：存量数据键 additives_n，旧实时数据键 additives_count，都点亮计数徽章。
  const additivesN = (ki.additives_n as number | undefined) ?? (ki.additives_count as number | undefined)
  // 数据补全（扩展契约）：OFF 溯源 6 项，全部 hasValue 守卫，无值不渲染、不臆造。
  // origins/manufacturing_places/purchase_places 为供应链溯源（数组 → join 渲染），归市场分区；
  // generic_name/brand_owner 归基本信息（产品名/品牌附近）；
  // environment_impact_level 为环境影响，归安全分区（与 Eco-Score 相邻）。
  const origins = asArray(ki.origins)
  const manufacturingPlaces = asArray(ki.manufacturing_places)
  const purchasePlaces = asArray(ki.purchase_places)
  const brandOwner = ki.brand_owner as string | undefined
  const genericName = ki.generic_name as string | undefined
  const environmentImpactLevel = ki.environment_impact_level as string | undefined

  // ── OFF 消费端扩展（搜索响应本已携带，mapper 本轮才开始提取）──
  // 全部 hasValue / null 守卫：OFF 未给则不渲染，绝不臆造占位值。
  const nutriscoreScore = ki.nutriscore_score as number | undefined
  const ecoscoreScore = ki.ecoscore_score as number | undefined
  const nutrientLevelsRaw = ki.nutrient_levels
  const nutrientLevels = (
    nutrientLevelsRaw && typeof nutrientLevelsRaw === 'object'
      ? (nutrientLevelsRaw as Record<string, unknown>)
      : null
  )
  const ingredientsAnalysis = asArray(ki.ingredients_analysis).map(readableTag)
  const knownIngredientsN = ki.known_ingredients_n as number | undefined
  const unknownIngredientsN = ki.unknown_ingredients_n as number | undefined
  const packagingTags = asArray(ki.packaging_tags).map(readableTag)
  const packagingMaterials = asArray(ki.packaging_materials).map(readableTag)
  const packagingRecycling = asArray(ki.packaging_recycling).map(readableTag)


  // OFF 权威食品组 / 分类层级（父→子，比 categories_tags 更有结构）
  const foodGroups = asArray(ki.food_groups).map(readableTag)
  const categoriesHierarchy = asArray(ki.categories_hierarchy).map(readableTag)
  // NOVA 分组判定依据：{组号: [促成标记...]}，用于解释「为何判为超加工」
  const novaMarkersRaw = ki.nova_groups_markers
  const novaMarkers = (
    novaMarkersRaw && typeof novaMarkersRaw === 'object'
      ? (novaMarkersRaw as Record<string, unknown[]>)
      : null
  )
  // OFF 依配料库估算的营养值（仅作兜底提示，不与实测营养表混排）
  const nutrimentsEstimatedRaw = ki.nutriments_estimated
  const nutrimentsEstimatedCount = (
    nutrimentsEstimatedRaw && typeof nutrimentsEstimatedRaw === 'object'
      ? Object.keys(nutrimentsEstimatedRaw as Record<string, unknown>).length
      : 0
  )

  const extra = product as RetailProductDetail & Record<string, unknown>
  const barcode = (extra.external_id as string | undefined) ?? (extra.barcode as string | undefined)
  const sku = extra.sku as string | undefined
  const productLine = extra.product_line as string | undefined
  const monthlySales = extra.monthly_sales as number | null | undefined
  const regNumber = extra.reg_number as string | undefined
  const regType = extra.reg_type as string | undefined
  const approvedRegion = extra.approved_region as string | undefined
  const updatedAt = (extra.crawl_timestamp as string | undefined) ?? (extra.updated_at as string | undefined)

  const allergens = asArray(product.allergens_tags).map(readableTag)
  const additives = asArray(product.additives_tags).map(readableTag)
  const traces = asArray(product.traces_tags).map(readableTag)
  const contaminants = asArray(product.contaminants).map(readableTag)

  const origin = (product.data_origin ?? '').toLowerCase()
  const isLocalReference =
    origin === 'local_reference' || (product.source ?? '').toLowerCase() === 'manual'
  const sourceBadge =
    origin === 'internet_realtime' ? (
      <Badge variant="warning">{rp('originRealtimeBadge')}</Badge>
    ) : origin === 'internet_cache' ? (
      <Badge variant="info">{rp('originCacheBadge')}</Badge>
    ) : (
      <Badge>{rp('originLocalBadge')}</Badge>
    )

  // 安全横幅计数（与安全性分区口径逐字一致，不臆造）
  const bannerAllergens = allergens.length;
  const bannerAdditives = additives.length;
  const bannerContaminants = contaminants.length;
  const showSafetyBanner = bannerAllergens > 0 || bannerAdditives > 0 || bannerContaminants > 0;

  const name = product.product_name || rp('detailTitleFallback')

  // ── 营养成分（三段回退：嵌套 nutrition → OFF nutriments *_100g → 实时平铺 _g/_mg/_mcg 顶层键）──
  // 每条 entry 带「是否克存储」标记：OFF *_100g 语义的路径（含 nutriments 回退）必须换算了再渲染，
  // 平铺后缀键的值本身就是显示单位（calcium_mg 已是 mg），不得再换算。
  const renderNutrition = () => {
    let entries: NutrientEntry[] = []
    // 平铺路径单位覆盖：归一后的显示键（如 sodium）若按 OFF 口径走 displayUnitFor 会错标单位，
    // 故平铺键的单位由原始后缀推断后按显示键覆盖，renderRow 优先取覆盖值。
    const unitOverrides: Record<string, string> = {}
    const nutrition = ki.nutrition as Record<string, number | string> | undefined
    if (nutrition && Object.keys(nutrition).length > 0) {
      // OFF *_100g：值以克存储 → true（渲染时按显示单位换算）
      // 防御：nutrition 值理论上只应是 number/string；对象/数组等脏数据直接渲染会抛
      // "Objects are not valid as a React child" 并导致整页白屏（本项目无全局 ErrorBoundary）。
      entries = Object.entries(nutrition)
        .filter(([, v]) => typeof v === 'number' || typeof v === 'string')
        .map(([k, v]) => [k, v, true] as NutrientEntry)
    } else {
      // P0 数据补全：nutrition 精简版缺失时，回退读 OFF 完整 nutriments 的 *_100g 家族。
      // 防御：该路径绕过后端黑名单，存量脏行可能残留 nutrition-score / nova-group /
      // carbon-footprint / ph 等非营养素元数据，必须在渲染前过滤（不显示「Carbon Footprint 350 g」）。
      const nutriments = ki.nutriments as Record<string, unknown> | undefined
      if (nutriments && typeof nutriments === 'object') {
        entries = Object.entries(nutriments)
          .filter(([k, v]) => k.endsWith('_100g') && hasValue(v) && typeof v !== 'object')
          .filter(([k]) => !isNonNutrientNutrimentKey(k.replace(/_100g$/, '')))
          .map(([k, v]) => [k.replace(/_100g$/, ''), v as number | string, true] as NutrientEntry)
      }
      // 双 schema 兼容：nutrition/nutriments 均空时，回退读实时路径平铺的 *_g/_mg/_mcg 顶层键。
      // 仅映射 FLAT_NUTRITION_KEY_MAP 内、有值(>0)的键（诚实渲染，缺值不进表）。
      if (entries.length === 0) {
        for (const [flatKey, raw] of Object.entries(ki)) {
          const displayKey = FLAT_NUTRITION_KEY_MAP[flatKey]
          if (!displayKey) continue
          if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) continue
          entries.push([displayKey, raw, false])
          unitOverrides[displayKey] = inferFlatUnit(flatKey)
        }
      }
    }
    if (entries.length === 0) {
      return (
        <div className="flex items-center gap-2 text-muted-foreground text-sm py-6 justify-center">
          <Database className="h-4 w-4" />
          {isLocalReference ? rp('detailLocalNoNutrition') : rp('detailNoData')}
        </div>
      )
    }
    // 'energy-kj'：后端已把 energy_100g 归一到 energy-kj，必须在主区展示，
    // 否则 kJ 能量会掉进「全部营养」折叠区、与 kcal 分列两处。
    const mainKeys = ['energy-kcal', 'energy-kj', 'energy', 'fat', 'saturated-fat', 'carbohydrates', 'sugars', 'fiber', 'proteins', 'salt', 'sodium']
    const mainSet = new Set(mainKeys)
    const main = mainKeys
      .map((mk) => entries.find(([k]) => k.toLowerCase() === mk))
      .filter((e): e is NutrientEntry => e != null)
    const rest = entries.filter(([k]) => !mainSet.has(k.toLowerCase()))
    const renderRow = ([key, value, storedInGrams]: NutrientEntry) => {
      // 双重防御：即便脏数据绕过上方过滤，也跳过而非让整棵树崩溃
      if (value != null && typeof (value as unknown) === 'object') return null
      const unit = unitOverrides[key] ?? displayUnitFor(key)
      let display: string | number = value
      if (typeof value === 'number') {
        if (storedInGrams) {
          // 【关键】必须在格式化前换算：钙 0.113 g → 113 mg；维生素 A 0.0000009 g → 0.9 µg。
          // 先换算再选精度，否则 9e-7 先被 toFixed(1) 变成 0.0 再乘也救不回来。
          const converted = fromGrams(value, unit)
          display = unit === 'mg' || unit === 'µg'
            ? formatNutrientValue(converted)
            : converted.toFixed(1)
        } else {
          // 平铺后缀键：值已是显示单位，不换算
          display = value.toFixed(1)
        }
      }
      return (
        <InfoRow
          key={key}
          label={<span className="capitalize">{key.replace(/-/g, ' ')}</span>}
          value={
            <span>
              {display}
              {unit && <span className="text-muted-foreground ml-1">{unit}</span>}
            </span>
          }
        />
      )
    }
    return (
      <div className="text-sm">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs text-muted-foreground">{rp('detailNutritionPer100g')}</span>
          {nutritionGrade && (
            <Badge variant={['a', 'b'].includes(nutritionGrade) ? 'success' : 'warning'}>
              {rp('detailNutritionGrade')}: {nutritionGrade.toUpperCase()}
            </Badge>
          )}
        </div>
        {main.length > 0 && <div>{main.map(renderRow)}</div>}
        {rest.length > 0 && (
          <div className="mt-2">
            <NutritionCollapse
              rows={rest}
              renderRow={renderRow}
              count={rest.length}
              label={rp('detailAllNutrition', { count: rest.length })}
            />
          </div>
        )}
      </div>
    )
  }

  // ── 安全性分区 ──
  const renderSafety = () => {
    const empty = allergens.length === 0 && additives.length === 0 && traces.length === 0
      && contaminants.length === 0 && !product.ecoscore_grade && novaGroup == null
      && !hasValue(environmentImpactLevel)
    return (
      <div className="space-y-4 text-sm">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <AlertTriangle className="h-4 w-4 text-destructive" />
            <span className="font-medium">{rp('detailAllergens')}</span>
          </div>
          {allergens.length > 0 ? (
            <div className="flex flex-wrap gap-1">{allergens.map((a) => <Badge key={a} variant="destructive" className="capitalize">{a}</Badge>)}</div>
          ) : <div className="text-muted-foreground text-xs">{rp('detailNoData')}</div>}
        </div>
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <FlaskConical className="h-4 w-4 text-warning" />
            <span className="font-medium">{rp('detailAdditives')}</span>
            {/* 数据补全：添加剂数量快速安全信号（additives_n） */}
            {additivesN != null && (
              <Badge variant="neutral">{rp('detailAdditivesCount', { count: additivesN })}</Badge>
            )}
          </div>
          {additives.length > 0 ? (
            <div className="flex flex-wrap gap-1">{additives.map((a) => <Badge key={a} variant="warning" className="capitalize">{a}</Badge>)}</div>
          ) : <div className="text-muted-foreground text-xs">{rp('detailNoData')}</div>}
        </div>
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <ShieldCheck className="h-4 w-4 text-muted-foreground" />
            <span className="font-medium">{rp('detailTraces')}</span>
          </div>
          {traces.length > 0 ? (
            <div className="flex flex-wrap gap-1">{traces.map((tr) => <Badge key={tr} variant="secondary" className="capitalize">{tr}</Badge>)}</div>
          ) : <div className="text-muted-foreground text-xs">{rp('detailNoData')}</div>}
        </div>
        {contaminants.length > 0 && (
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <AlertTriangle className="h-4 w-4 text-destructive" />
              <span className="font-medium">{rp('detailContaminants')}</span>
            </div>
            <div className="flex flex-wrap gap-1">{contaminants.map((c) => <Badge key={c} variant="destructive" className="capitalize">{c}</Badge>)}</div>
          </div>
        )}
        {/* 数据补全：生产批码/工厂码（食品安全溯源） */}
        {hasValue(embCodes) && (
          <InfoRow label={rp('detailEmbCodes')} value={<span className="break-all">{String(embCodes)}</span>} />
        )}
        {product.ecoscore_grade && (
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-muted-foreground" />
            <span className="text-muted-foreground">{rp('detailEcoscore')}:</span>
            <Badge variant={getEcoscoreVariant(product.ecoscore_grade)}>Eco-Score {product.ecoscore_grade.toUpperCase()}</Badge>
          </div>
        )}
        {/* 数据补全（扩展契约）：环境影响等级（与 Eco-Score 相邻的环境信号） */}
        {hasValue(environmentImpactLevel) && (
          <InfoRow label={rp('detailEnvironmentImpact')} value={<span className="capitalize">{String(environmentImpactLevel)}</span>} />
        )}
        {novaGroup != null && (
          <div className="flex items-center gap-2">
            <Tags className="h-4 w-4 text-muted-foreground" />
            <span className="text-muted-foreground">{rp('detailNova')}:</span>
            <Badge variant={novaGroup <= 2 ? 'success' : novaGroup <= 3 ? 'warning' : 'destructive'}>NOVA {novaGroup}</Badge>
          </div>
        )}
        {/* OFF 消费端扩展：各评分体系的「数值分」（此前仅展示字母等级） */}
        {nutriscoreScore != null && (
          <InfoRow label={rp('detailNutriscoreScore')} value={String(nutriscoreScore)} />
        )}
        {ecoscoreScore != null && (
          <InfoRow label={rp('detailEcoscoreScore')} value={String(ecoscoreScore)} />
        )}
        {/* NOVA 判定依据：OFF 标记促成该分组的配料/类别（nova_groups_markers）。
            形如 {"3": ["sugar"], "4": ["e150d","flavouring"]}，即「哪些配料
            把本产品推到某 NOVA 组」。比单个 NOVA 数字更有说服力：数字是结论，
            markers 是依据。NOVA 4 = 超加工，单独给出警示样式。 */}
        {novaMarkers && Object.keys(novaMarkers).length > 0 && (
          <div className="rounded-[var(--radius-Apple-sm)] border border-border p-3 bg-muted">
            <div className="flex items-center gap-2 mb-2">
              <Tags className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <span className="font-medium">{rp('detailNovaMarkers')}</span>
            </div>
            <div className="space-y-2">
              {Object.entries(novaMarkers).map(([group, rawList]) => {
                const list = (Array.isArray(rawList) ? rawList : []).filter(
                  (x): x is string => typeof x === 'string' && x.trim() !== '',
                )
                if (list.length === 0) return null
                const groupIsUltra = String(group).trim() === '4'
                return (
                  <div key={String(group)} className="flex flex-wrap items-center gap-1.5">
                    <Badge variant={groupIsUltra ? 'destructive' : 'secondary'}>
                      NOVA {String(group)}
                    </Badge>
                    {list.map((mark) => (
                      <Badge key={`${group}-${mark}`} variant="outline" className="capitalize">
                        {mark}
                      </Badge>
                    ))}
                  </div>
                )
              })}
            </div>
            {novaGroup === 4 && (
              <p className="mt-2 text-xs text-destructive">
                {rp('detailNovaUltraProcessedHint')}
              </p>
            )}
          </div>
        )}
        {/* 营养等级：fat / saturated-fat / sugars / salt → low|moderate|high */}
        {nutrientLevels && (
          <InfoRow
            label={rp('detailNutrientLevels')}
            value={Object.entries(nutrientLevels)
              .map(([k, v]) => `${k}: ${String(v)}`)
              .join(', ')}
          />
        )}
        {/* 素食/纯素/棕榈油判定（OFF ingredients_analysis_tags） */}
        {ingredientsAnalysis.length > 0 && (
          <InfoRow label={rp('detailIngredientsAnalysis')} value={ingredientsAnalysis.join(', ')} />
        )}
        {/* 配料识别完整度：已知/未知条数（OFF 数据质量信号） */}
        {(knownIngredientsN != null || unknownIngredientsN != null) && (
          <InfoRow
            label={rp('detailIngredientsCompleteness')}
            value={`${rp('detailKnown')} ${knownIngredientsN ?? '-'} / ${rp('detailUnknown')} ${unknownIngredientsN ?? '-'}`}
          />
        )}
        {empty && (
          <div className="text-muted-foreground py-4 text-center">
            {isLocalReference ? rp('detailLocalNoSafety') : rp('detailSafetyNone')}
          </div>
        )}
      </div>
    )
  }

  // ── 成分表分区（原文全展开，去掉嵌套滚动条）──
  const renderIngredients = () => {
    const ingredientsArray = ki.ingredients as Array<{ text?: string; id?: string; percent?: number }> | undefined
    const ingredientsText = (ki.ingredients_text as string | undefined) || product.full_ingredients || ''
  // 多语种配料原文（mapper 收集 OFF 的 ingredients_text_<lang> 全量；无则空对象）
  const ingredientsByLang: Record<string, string> =
    ki.ingredients_by_lang && typeof ki.ingredients_by_lang === 'object'
      ? (ki.ingredients_by_lang as Record<string, string>)
      : {}
  const ingredientsLangs = Array.isArray(ki.ingredients_langs) ? (ki.ingredients_langs as string[]) : []
  const ingredientsDefaultLang = (ki.ingredients_default_lang as string | undefined) ?? undefined
  // 配料原文语种切换：activeIngLang 状态已提升到组件顶层（hooks 规则，须在
  // 任何 early-return 之前声明），此处只做展示文本的择优计算。
  const _pickedIngText =
    activeIngLang && ingredientsByLang[activeIngLang]
      ? ingredientsByLang[activeIngLang]
      : ingredientsDefaultLang && ingredientsByLang[ingredientsDefaultLang]
        ? ingredientsByLang[ingredientsDefaultLang]
        : ingredientsText
  const activeIngText = _pickedIngText
    return (
      <div className="space-y-3 text-sm">
        {ingredientsArray && ingredientsArray.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="font-medium">{rp('detailIngredientsLabel')}</span>
              <Badge variant="secondary">{ingredientsArray.length} {rp('detailIngredientCount')}</Badge>
            </div>
            <div className="flex flex-wrap gap-1">
              {ingredientsArray.map((ing, idx) => (
                <Badge key={`${ing.id ?? ing.text ?? idx}`} variant="outline" className="capitalize">
                  {ing.text ?? ing.id ?? ''}
                  {/* 数据补全：配料百分比（精准配方核心信息），hasValue 守卫 */}
                  {hasValue(ing.percent) && (
                    <span className="text-muted-foreground ml-1">{Number(ing.percent).toFixed(0)}%</span>
                  )}
                </Badge>
              ))}
            </div>
          </div>
        )}
        {ingredientsText ? (
          <div className="space-y-2">
            {ingredientsLangs.length > 1 && (
              <div className="flex flex-wrap items-center gap-1" role="group" aria-label={rp('detailIngredientsLang')}>
                <span className="text-xs text-muted-foreground mr-1">{rp('detailIngredientsLang')}:</span>
                {ingredientsLangs.map((code) => {
                  const label = LANG_LABELS[code] ?? code.toUpperCase()
                  const selected = (activeIngLang ?? ingredientsDefaultLang) === code
                  return (
                    <Button
                      key={code}
                      type="button"
                      size="sm"
                      variant={selected ? 'default' : 'outline'}
                      className="h-6 px-2 text-xs"
                      aria-pressed={selected}
                      onClick={() => setActiveIngLang(code)}
                    >
                      {label}
                    </Button>
                  )
                })}
              </div>
            )}
            <div
              className="rounded-[var(--radius-Apple-sm)] border border-border p-3 bg-muted whitespace-pre-wrap leading-relaxed"
              data-ing-lang={activeIngLang ?? ''}
            >
              {activeIngText}
            </div>
          </div>
        ) : (
          <div className="text-muted-foreground py-4 text-center">{rp('detailNoData')}</div>
        )}
      </div>
    )
  }

  // ── 市场与来源分区 ──
  const renderMarket = () => {
    const noMarket = !barcode && !sku && !productLine && monthlySales == null && product.review_count == null
      && !regNumber && !regType && !approvedRegion && countries.length === 0
      && !(product.sales_channels && product.sales_channels.length > 0) && !updatedAt
      && stores.length === 0
      && origins.length === 0 && manufacturingPlaces.length === 0 && purchasePlaces.length === 0
    return (
      <div className="text-sm">
        <div className="flex items-center gap-2 py-1.5 border-b border-border">
          <span className="text-muted-foreground">{rp('detailDataSource')}:</span>
          {sourceBadge}
          <span className="text-xs text-muted-foreground ml-auto break-all">{product.source || '-'}</span>
        </div>
        <InfoRow label={rp('detailDataQuality')} value={product.data_quality != null ? `${(product.data_quality * 100).toFixed(0)}%` : undefined} />
        <InfoRow label={rp('detailBarcode')} value={barcode} />
        <InfoRow label={rp('detailSku')} value={sku} />
        <InfoRow label={rp('detailProductLine')} value={productLine} />
        <InfoRow label={rp('detailMonthlySales')} value={monthlySales != null ? `${monthlySales}` : undefined} />
        <InfoRow label={rp('detailReviewCount')} value={product.review_count != null ? `${product.review_count}` : undefined} />
        <InfoRow label={rp('detailRegNumber')} value={regNumber} />
        <InfoRow label={rp('detailRegType')} value={regType} />
        <InfoRow label={rp('detailApprovedRegion')} value={approvedRegion} />
        {/* 数据补全：OFF 销售渠道 stores */}
        <InfoRow label={rp('detailStores')} value={stores.length > 0 ? stores.join(', ') : undefined} />
        <InfoRow label={rp('detailCountries')} value={countries.length > 0 ? countries.join(', ') : undefined} />
        {/* 数据补全（扩展契约）：供应链溯源 3 项（原料来源地/生产地/购买地） */}
        <InfoRow label={rp('detailOrigins')} value={origins.length > 0 ? origins.join(', ') : undefined} />
        <InfoRow label={rp('detailManufacturingPlaces')} value={manufacturingPlaces.length > 0 ? manufacturingPlaces.join(', ') : undefined} />
        <InfoRow label={rp('detailPurchasePlaces')} value={purchasePlaces.length > 0 ? purchasePlaces.join(', ') : undefined} />
        <InfoRow label={rp('detailSalesChannels')} value={product.sales_channels && product.sales_channels.length > 0 ? product.sales_channels.join(', ') : undefined} />
        <InfoRow label={rp('detailUpdatedAt')} value={updatedAt ? String(updatedAt).slice(0, 10) : undefined} />
        {noMarket && (
          <div className="text-muted-foreground py-4 text-center">
            {isLocalReference ? rp('detailLocalNoMarket') : rp('detailNoData')}
          </div>
        )}
      </div>
    )
  }

  // ── 基本信息分区（含价格价签 + 数据补全字段）──
  const renderBasic = () => {
    const hasAny = hasValue(product.brand) || hasValue(product.category) || hasValue(product.formulation_type)
      || hasValue(product.package_size) || hasValue(servingSize) || (product.price != null)
      || labels.length > 0 || categoriesTags.length > 0 || hasValue(packaging) || hasValue(quantity)
      || (product.effects && product.effects.length > 0) || (product.target_population && product.target_population.length > 0)
      || hasValue(genericName) || hasValue(brandOwner)
    return (
      <div className="text-sm">
        <InfoRow label={rp('detailBrand')} value={product.brand} />
        {/* 数据补全（扩展契约）：通用名（产品名/品牌附近）+ 品牌所有者 */}
        <InfoRow label={rp('detailGenericName')} value={hasValue(genericName) ? String(genericName) : undefined} />
        <InfoRow label={rp('detailBrandOwner')} value={hasValue(brandOwner) ? String(brandOwner) : undefined} />
        <InfoRow label={rp('detailCategory')} value={product.category} />
        <InfoRow label={rp('detailSubCategory')} value={product.sub_category} />
        <InfoRow label={rp('detailFormulation')} value={product.formulation_type} />
        {/* 数据补全：OFF 分类标签 / 包装 / 净含量 */}
        <InfoRow label={rp('detailCategories')} value={categoriesTags.length > 0 ? categoriesTags.join(', ') : undefined} />
        <InfoRow label={rp('detailPackaging')} value={hasValue(packaging) ? String(packaging) : undefined} />
        <InfoRow label={rp('detailQuantity')} value={hasValue(quantity) ? String(quantity) : undefined} />
        <InfoRow label={rp('detailPackage')} value={product.package_size} />
        <InfoRow label={rp('detailVolume')} value={product.volume_ml ? `${product.volume_ml} ml` : undefined} />
        <InfoRow label={rp('detailWeight')} value={product.weight_g ? `${product.weight_g} g` : undefined} />
        <InfoRow label={rp('detailServingSize')} value={servingSize} />
        {/* OFF 消费端扩展：包装材料 / 可回收性（结构化标签，非自由文本） */}
        {packagingMaterials.length > 0 && (
          <InfoRow label={rp('detailPackagingMaterials')} value={packagingMaterials.join(', ')} />
        )}
        {packagingRecycling.length > 0 && (
          <InfoRow label={rp('detailPackagingRecycling')} value={packagingRecycling.join(', ')} />
        )}
        {/* OFF 权威食品组（官方分类体系，搜索响应 100% 覆盖） */}
        {foodGroups.length > 0 && (
          <InfoRow label={rp('detailFoodGroups')} value={foodGroups.join(', ')} />
        )}
        {/* 分类层级：父类 → 子类（比扁平 categories_tags 更有结构） */}
        {categoriesHierarchy.length > 0 && (
          <InfoRow label={rp('detailCategoriesHierarchy')} value={categoriesHierarchy.join(' > ')} />
        )}
        {/* OFF 估算营养项数：仅当实测营养表缺失时，作为「有估算数据」的诚实提示 */}
        {nutrimentsEstimatedCount > 0 && (
          <InfoRow label={rp('detailNutrimentsEstimated')} value={String(nutrimentsEstimatedCount)} />
        )}
        {/* 价格：商业核心信息，独立价签排版（中性非红） */}
        {product.price != null && (
          <div className="flex items-center justify-between py-2 border-b border-border">
            <span className="text-sm text-muted-foreground">{rp('detailPrice')}</span>
            <span className="text-lg font-semibold text-foreground tabular-nums">
              {product.price}{' '}
              <span className="text-sm font-normal text-muted-foreground">{product.currency ?? 'CNY'}</span>
            </span>
          </div>
        )}
        <InfoRow label={rp('detailRating')} value={product.avg_rating != null && product.avg_rating > 0 ? Number(product.avg_rating).toFixed(1) : undefined} />
        <InfoRow label={rp('detailLabels')} value={labels.length > 0 ? labels.map(readableTag).join(', ') : undefined} />
        <InfoRow label={rp('detailEffects')} value={product.effects && product.effects.length > 0 ? product.effects.join('、') : undefined} />
        <InfoRow label={rp('detailTargetPopulation')} value={product.target_population && product.target_population.length > 0 ? product.target_population.join('、') : undefined} />
        {!hasAny && (
          <div className="text-muted-foreground py-6 text-center">{rp('detailNoData')}</div>
        )}
      </div>
    )
  }

  return createPortal(
    <div
      className="fixed inset-0"
      role="dialog"
      aria-modal="true"
      aria-label={`${rp('detailAriaLabel')}: ${name}`}
      style={{ zIndex: 'var(--z-modal-backdrop)' }}
    >
      <style>{`
        @keyframes rpDrawerSlideIn { from { transform: translateX(100%); } to { transform: translateX(0); } }
        @keyframes rpDrawerFadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes rpDrawerSlideOut { from { transform: translateX(0); } to { transform: translateX(100%); } }
        @keyframes rpDrawerFadeOut { from { opacity: 1; } to { opacity: 0; } }
        .rp-scrim-in { animation: rpDrawerFadeIn 180ms var(--ease-out); }
        .rp-panel-in { animation: rpDrawerSlideIn 240ms var(--ease-drawer); }
        .rp-scrim-out { animation: rpDrawerFadeOut 150ms var(--ease-out) forwards; }
        .rp-panel-out { animation: rpDrawerSlideOut 200ms var(--ease-drawer) forwards; }
        @media (prefers-reduced-motion: reduce) {
          .rp-scrim-in { animation: rpDrawerFadeIn 120ms var(--ease-out); }
          .rp-panel-in { animation: rpDrawerFadeIn 120ms var(--ease-out); }
          .rp-scrim-out { animation: rpDrawerFadeOut 80ms var(--ease-out) forwards; }
          .rp-panel-out { animation: rpDrawerFadeOut 80ms var(--ease-out) forwards; }
        }
      `}</style>
      {/* 遮罩：主题自适应 --overlay-bg + backdrop-blur-sm */}
      <div
        className={cn('absolute inset-0 bg-[var(--overlay-bg)] backdrop-blur-sm', closing ? 'rp-scrim-out' : 'rp-scrim-in')}
        onClick={requestClose}
      />
      {/* 右侧面板：max-w-[600px]（产品信息密度高于原料，比金标准 560 加宽 40px） */}
      <div
        ref={panelRef}
        tabIndex={-1}
        className={cn(
          'absolute right-0 top-0 h-full w-full max-w-[600px] bg-background shadow-2xl flex flex-col border-l border-border',
          closing ? 'rp-panel-out' : 'rp-panel-in',
        )}
        onAnimationEnd={handlePanelAnimationEnd}
      >
        {/* 头部：shrink-0，左图片+标题/徽章，右动作组+关闭 */}
        <div className="shrink-0 border-b border-border p-[var(--space-apple-md)] flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 flex items-start gap-3">
            {/* 固定尺寸图片容器：无图/加载失败用 Package 占位，避免头部塌陷跳位 */}
            <div className="shrink-0 w-[100px]">
              <div className="w-[100px] h-[100px] rounded-[var(--radius-Apple-sm)] border border-border bg-muted flex items-center justify-center overflow-hidden">
                {product.image_urls && product.image_urls.length > 0 ? (
                  <img
                    src={product.image_urls[imageIndex] ?? product.image_urls[0]}
                    alt={product.product_name}
                    className="max-w-full max-h-full object-contain"
                    onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
                  />
                ) : (
                  <Package className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
                )}
              </div>
              {/* 多图切换：OFF 常给 front / ingredients / nutrition / packaging 多张，
                  仅在 > 1 张时渲染缩略图条，单图/无图不占位 */}
              {product.image_urls && product.image_urls.length > 1 && (
                <div className="flex flex-wrap gap-1 mt-1 w-[100px]" role="group" aria-label={rp('detailImageViews')}>
                  {product.image_urls.map((url, idx) => (
                    <button
                      key={`${url}-${idx}`}
                      type="button"
                      aria-pressed={idx === imageIndex}
                      aria-label={`${rp('detailImageViews')} ${idx + 1}`}
                      onClick={() => setImageIndex(idx)}
                      className={cn(
                        'w-[23px] h-[23px] rounded-[4px] border overflow-hidden bg-muted',
                        idx === imageIndex ? 'border-primary ring-1 ring-primary' : 'border-border',
                      )}
                    >
                      <img src={url} alt="" className="w-full h-full object-cover" loading="lazy" />
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              <h2 className="text-lg font-semibold break-words">{name}</h2>
              <div className="flex flex-wrap gap-2 items-center">
                {sourceBadge}
                {/* 身份属性徽章中性化，语义色留给真实状态/评分 */}
                {hasValue(product.brand) && <Badge variant="outline">{product.brand}</Badge>}
                {hasValue(product.category) && <Badge variant="secondary">{product.category}</Badge>}
                {hasValue(product.formulation_type) && <Badge variant="outline">{product.formulation_type}</Badge>}
              </div>
              <div className="flex flex-wrap gap-2">
                {novaGroup != null && (
                  <Badge variant={novaGroup <= 2 ? 'success' : novaGroup <= 3 ? 'warning' : 'destructive'}>NOVA {novaGroup}</Badge>
                )}
                {nutritionGrade && (
                  <Badge variant={['a', 'b'].includes(nutritionGrade) ? 'success' : 'warning'}>
                    {rp('detailNutritionGrade')}: {nutritionGrade.toUpperCase()}
                  </Badge>
                )}
                {product.ecoscore_grade && (
                  <Badge variant={getEcoscoreVariant(product.ecoscore_grade)}>
                    Eco-Score: {product.ecoscore_grade.toUpperCase()}
                  </Badge>
                )}
                {product.avg_rating != null && product.avg_rating > 0 && (
                  <Badge variant="secondary">
                    <Star className="h-3 w-3 mr-1 text-warning fill-warning" />
                    {Number(product.avg_rating).toFixed(1)}
                  </Badge>
                )}
              </div>
            </div>
          </div>
          {/* 动作组：收藏/对比 + 关闭（上移至头部，解放正文纵向空间） */}
          <div className="flex items-center gap-2 shrink-0">
            {onToggleFav && (
              <Button
                variant={isFav ? 'warning' : 'outline'}
                size="sm"
                icon={<Star className={`h-3.5 w-3.5 ${isFav ? 'fill-current' : ''}`} />}
                onClick={onToggleFav}
              >
                {isFav ? rp('removeFavorite') : rp('addFavorite')}
              </Button>
            )}
            {onToggleSelect && (
              <Button
                variant={isSelected ? 'primary' : 'outline'}
                size="sm"
                icon={isSelected ? <Check className="h-3.5 w-3.5" /> : null}
                onClick={onToggleSelect}
                aria-pressed={isSelected}
              >
                {isSelected ? rp('deselect') : rp('selectCompare')}
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              aria-label={rp('detailClose')}
              data-rp-drawer-close=""
              onClick={requestClose}
              className="h-11 w-11 min-w-[44px] min-h-[44px] active:scale-[0.97] transition-transform"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* 正文：flex-1 overflow-y-auto，分区卡纵向滚动 */}
        <div className="flex-1 overflow-y-auto p-[var(--space-apple-md)]">
          {/* 缓存行补全提示：后台按条码拉取完整单品期间显示，避免用户误以为数据就这么少 */}
          {enriching && (
            <div
              role="status"
              aria-live="polite"
              className={cn(
                'w-full flex items-center gap-2 mb-[var(--space-apple-md)]',
                'rounded-[var(--radius-Apple-sm)] border border-border bg-muted px-[var(--space-apple-sm)] py-2',
              )}
            >
              <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-foreground" aria-hidden="true" />
              <span className="text-xs text-muted-foreground">{rp('detailEnriching')}</span>
            </div>
          )}

          {/* 缓存行补全失败提示：保留缓存数据展示，但如实告知「未拉到最新完整数据」，
              避免用户把稀疏的缓存数据误当成完整详情（S3）。 */}
          {!enriching && enrichFailed && (
            <div
              role="status"
              aria-live="polite"
              className={cn(
                'w-full flex items-center gap-2 mb-[var(--space-apple-md)]',
                'rounded-[var(--radius-Apple-sm)] border border-warning/30 bg-warning/5 px-[var(--space-apple-sm)] py-2',
              )}
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
              <span className="text-xs text-warning">{rp('offUnavailable')}</span>
            </div>
          )}

          {/* 安全横幅置顶（有过敏原/添加剂/污染物时出现，锚点跳安全性分区） */}
          {showSafetyBanner && (
            <button
              type="button"
              onClick={scrollToSafety}
              className={cn(
                'w-full flex items-start gap-2 text-left mb-[var(--space-apple-md)]',
                'rounded-[var(--radius-Apple-sm)] border border-warning/30 bg-warning/5 px-[var(--space-apple-sm)] py-2.5',
                'transition-colors hover:bg-warning/10',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              )}
            >
              <AlertTriangle className="h-4 w-4 text-warning shrink-0 mt-0.5" aria-hidden="true" />
              <span className="flex-1 min-w-0 text-sm text-warning">
                <span className="font-semibold">{rp('safetyBannerTitle')}</span>
                <span className="ml-1.5">
                  {bannerAllergens > 0 && <>{rp('detailAllergens')} {bannerAllergens}</>}
                  {bannerAdditives > 0 && <> · {rp('detailAdditives')} {bannerAdditives}</>}
                  {bannerContaminants > 0 && <> · {rp('detailContaminants')} {bannerContaminants}</>}
                </span>
              </span>
              <span className="text-xs text-warning shrink-0 mt-0.5">↓</span>
            </button>
          )}

          <Section title={rp('detailTabBasic')} icon={<Info className="h-4 w-4 text-info" />}>
            {renderBasic()}
          </Section>

          <Section title={rp('detailTabNutrition')} icon={<FileText className="h-4 w-4 text-primary" />}>
            {renderNutrition()}
          </Section>

          <Section title={rp('detailTabSafety')} icon={<ShieldCheck className="h-4 w-4 text-warning" />} id={SAFETY_SECTION_ID}>
            {renderSafety()}
          </Section>

          <Section title={rp('detailTabIngredients')} icon={<Tags className="h-4 w-4 text-success" />}>
            {renderIngredients()}
          </Section>

          <Section title={rp('detailTabMarket')} icon={<ShoppingCart className="h-4 w-4 text-info" />}>
            {renderMarket()}
            {barcode && (
              <div className="mt-3 flex justify-end">
                <a
                  href={`https://world.openfoodfacts.org/product/${encodeURIComponent(barcode)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                >
                  <ExternalLink className="h-3 w-3" />
                  OpenFoodFacts
                </a>
              </div>
            )}
          </Section>
        </div>
      </div>
    </div>,
    document.body,
  )
}

export default RetailProductDetailDrawer
