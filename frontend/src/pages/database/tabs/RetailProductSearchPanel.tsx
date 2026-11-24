/**
 * 零售产品搜索面板 — OFF 实时数据集成（Phase 4 增强版）
 *
 * 功能包括：
 * - 关键词搜索 + 分类浏览（DB缓存/实时API双模式）
 * - 持久化收藏（连接到后端pantry API）
 * - 产品对比选择
 * - 高级筛选（品牌、剂型、价格范围）
 * - 卡片/表格双视图切换
 * - 排序 + 分页
 * - 导出CSV（含收藏标记和选择标记）
 */
import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Card,
  Button, Input,
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
  Badge,
  Switch,
  Tooltip,
  EmptyState,
  Alert,
  Pagination,
  DataTable,
  ListSkeleton,
} from '@/components/ui';
import {
  Search, Filter, Zap, RefreshCw, Download,
  Grid, List, ArrowDownAZ, ArrowDownZA,
  Check, Star, Square, Package, AlertTriangle,
} from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';
import {
  searchOpenFoodFacts,
  getOpenFoodFactsCategories,
  getOpenFoodFactByBarcode,
  getSearchSuggestions,
  addToPantryRetailProduct,
  removeFromPantryRetailProduct,
  getPantryRetailProducts,
  type RetailProductDetail,
  type OFFCategoryInfo,
} from '../../../api/searchNew';
import { useToastStore } from '@/stores/toastStore';
import { logger } from '@/utils/safeLogger';
import RetailProductDetailDrawer from './RetailProductDetailDrawer';
import RetailProductCompareModal from './RetailProductCompareModal';
import RetailProductSyncPanel from './RetailProductSyncPanel';

// ── OFF 原始数据 → 前端统一格式 ──

interface OFFRawProduct {
  id?: number | string;
  /** OFF 条码（后端 external_id）。详情按条码补全依赖它，必须透传 */
  external_id?: string;
  sku?: string;
  barcode?: string;
  product_name?: string;
  brand?: string;
  category?: string;
  sub_category?: string;
  product_line?: string | null;
  formulation_type?: string | null;
  price?: number | null;
  avg_rating?: number | null;
  monthly_sales?: number | null;
  image_urls?: string[];
  effects?: string[];
  score?: number;
  allergens_tags?: string[];
  additives_tags?: string[];
  ecoscore_grade?: string | null;
  traces_tags?: string[];
  contaminants?: string[];
  source?: string;
  data_origin?: string;
  package_size?: string;
  volume_ml?: number | null;
  weight_g?: number | null;
  currency?: string;
  full_ingredients?: string | null;
  key_ingredients?: Record<string, unknown>;
  target_population?: string[];
  sales_channels?: string[];
  review_count?: number | null;
  data_quality?: number;
  reg_number?: string | null;
  reg_type?: string | null;
  approved_region?: string | null;
  crawl_timestamp?: string | null;
  updated_at?: string | null;
}

function mapOFFProduct(raw: OFFRawProduct): RetailProductDetail {
  return {
    id: Number(raw.id ?? 0),
    // 条码/唯一标识透传：详情「按条码实时补全」依赖它（此前被丢弃导致无法重拉）
    external_id: raw.external_id ?? raw.sku ?? raw.barcode,
    sku: raw.sku,
    barcode: raw.barcode ?? raw.external_id ?? raw.sku,
    product_name: raw.product_name || '',
    brand: raw.brand || 'Unknown',
    category: raw.category || '',
    sub_category: raw.sub_category,
    product_line: raw.product_line ?? undefined,
    formulation_type: raw.formulation_type || '',
    price: raw.price != null ? Number(raw.price) : 0,
    avg_rating: raw.avg_rating != null ? Number(raw.avg_rating) : 0,
    image_urls: Array.isArray(raw.image_urls) ? raw.image_urls : [],
    effects: Array.isArray(raw.effects) ? raw.effects : [],
    score: raw.score != null ? Number(raw.score) : 0,
    allergens_tags: Array.isArray(raw.allergens_tags) ? raw.allergens_tags : [],
    additives_tags: Array.isArray(raw.additives_tags) ? raw.additives_tags : [],
    ecoscore_grade: raw.ecoscore_grade ?? null,
    traces_tags: Array.isArray(raw.traces_tags) ? raw.traces_tags : [],
    contaminants: Array.isArray(raw.contaminants) ? raw.contaminants : [],
    source: raw.source,
    data_origin: raw.data_origin,
    package_size: raw.package_size,
    volume_ml: raw.volume_ml,
    weight_g: raw.weight_g,
    currency: raw.currency,
    full_ingredients: raw.full_ingredients,
    key_ingredients: raw.key_ingredients,
    target_population: raw.target_population,
    sales_channels: raw.sales_channels,
    review_count: raw.review_count,
    data_quality: raw.data_quality,
    // 商业/注册/时间戳字段透传（后端已提供，此前映射层丢弃导致详情页恒空）
    monthly_sales: raw.monthly_sales,
    reg_number: raw.reg_number ?? undefined,
    reg_type: raw.reg_type ?? undefined,
    approved_region: raw.approved_region ?? undefined,
    crawl_timestamp: raw.crawl_timestamp ?? undefined,
    updated_at: raw.updated_at ?? undefined,
  };
}

// ── 详情补全：字段「有意义」判定 + 合并（纯函数，导出供测试直接断言）──

/**
 * 后端/OFF 常用的「无数据」占位字符串（trim + 小写后比较）。
 *
 * 已知来源（审计实证）：
 * - `backend/app/services/data_sources/openfoodfacts_client.py:1803`
 *   `"brand": mapped.get("brand") or "Unknown"`；
 * - `backend/app/services/data_sources/openfoodfacts/mapper.py:115`
 *   `brand = raw.get("brands") or "Unknown"`（按条码补全端点返回的正是这份 mapper 输出）。
 *
 * 这些值必须判为「无意义」，否则按条码补全会把 'Unknown' 当成真实品牌，
 * 覆盖缓存行里本来更好的品牌名（S2）。
 */
const PLACEHOLDER_STRINGS: ReadonlySet<string> = new Set([
  'unknown',
  'n/a',
  'na',
  'none',
  'null',
  'undefined',
  '-',
  '--',
  '—',
  '–',
  '暂无',
  '未知',
  '不详',
]);

/** 字段是否有「有效值」：null/undefined/空白串/占位字符串/空数组/空对象/数值 0 → false */
export function isMeaningfulValue(v: unknown): boolean {
  if (v == null) return false;
  if (typeof v === 'string') {
    const s = v.trim();
    if (s === '') return false;
    return !PLACEHOLDER_STRINGS.has(s.toLowerCase());
  }
  if (typeof v === 'number') return Number.isFinite(v) && v !== 0;
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === 'object') return Object.keys(v as Record<string, unknown>).length > 0;
  return true;
}

/**
 * 缓存行（base）+ 按条码实时补全（enriched）合并。
 *
 * 规则：
 * - 顶层字段：仅当 enriched 的值「有意义」时才覆盖 —— 绝不用空值/占位符抹掉本地
 *   价格、功效、销量、品牌等 OFF 没有的字段；'Unknown'/'-' 等占位符不覆盖（S2）。
 * - `id` 永不覆盖：id 是列表卡片 / 收藏 / 对比的身份键。按条码补全端点的 payload
 *   可能带 `id`（后端 mapper 的 external_id = 条码），若覆盖会让收藏/对比指向条码
 *   数字而不是 retail_products 主键（S2-3 的最小防线，id 语义本身不在本文件改动）。
 * - `key_ingredients`：逐键合并，enriched 优先（OFF 单品是最权威来源）。
 */
export function mergeEnrichedProduct(
  base: RetailProductDetail,
  enriched: RetailProductDetail,
): RetailProductDetail {
  const b = base as Record<string, unknown>;
  const e = enriched as Record<string, unknown>;
  const merged: Record<string, unknown> = { ...b };
  for (const key of Object.keys(e)) {
    if (key === 'key_ingredients' || key === 'id') continue;
    if (isMeaningfulValue(e[key])) merged[key] = e[key];
  }
  const baseKi = (b.key_ingredients ?? {}) as Record<string, unknown>;
  const enrichedKi = (e.key_ingredients ?? {}) as Record<string, unknown>;
  const mergedKi: Record<string, unknown> = { ...baseKi, ...enrichedKi };
  // nutrition 必须深合并：浅合并会让补全返回的 nutrition 子对象整体替换缓存行的，
  // 若补全 payload 只带部分营养键，缓存行其余营养键会直接丢失。
  const baseNutrition = (baseKi.nutrition ?? {}) as Record<string, unknown>;
  const enrichedNutrition = (enrichedKi.nutrition ?? {}) as Record<string, unknown>;
  if (isMeaningfulValue(baseNutrition) || isMeaningfulValue(enrichedNutrition)) {
    mergedKi.nutrition = { ...baseNutrition, ...enrichedNutrition };
  }
  merged.key_ingredients = mergedKi;
  return merged as RetailProductDetail;
}

/**
 * 会话缓存 FIFO 淘汰：写入新条目后若超上限，按 Map 插入序删最老一条。
 * 抽成纯函数便于单测（无需跑真实抽屉开/关循环）。
 */
export function evictOldestCacheEntry(
  cache: Map<string, unknown>,
  limit: number,
): void {
  if (cache.size > limit) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
}

/** 详情补全会话缓存上限（条码 → OFF 单品 payload）；FIFO 淘汰，防止长会话无限增长 */
const ENRICHMENT_CACHE_LIMIT = 50;

/**
 * 顶层 source 契约值（与后端 mapper 单一事实源对齐）。
 * - OFF_SOURCE_CACHE='openfoodfacts'：DB 缓存行，需按条码补全。后端 ~14 处缓存判定 SQL
 *   与本门控都依赖这个精确串，改动须双向同步。
 * - OFF_SOURCE_REALTIME='openfoodfacts_api'：实时搜索结果，已是 OFF 超集字段，**不补全**。
 * 参考：backend/app/services/{data_sources/,}openfoodfacts/mapper.py 的同名常量。
 */
const OFF_SOURCE_CACHE = 'openfoodfacts';
const OFF_SOURCE_REALTIME = 'openfoodfacts_api';
/** 条码长度契约：与后端路由一致，覆盖 EAN-8(8)/UPC-A(12)/EAN-13(13)/ITF-14(14) */
const OFF_BARCODE_PATTERN = /^\d{8,14}$/;

// ── 数据来源徽标 ──
type OriginBadgeVariant = 'warning' | 'info' | 'neutral' | 'default';

function getOriginBadge(origin?: string, source?: string): { labelKey: string; tooltipKey: string; variant: OriginBadgeVariant } | null {
  const o = (origin ?? '').toLowerCase();
  const s = (source ?? '').toLowerCase();
  if (o === 'internet_realtime') {
    return { labelKey: 'originRealtimeBadge', tooltipKey: 'originRealtimeTooltip', variant: 'warning' };
  }
  if (o === 'internet_cache') {
    return { labelKey: 'originCacheBadge', tooltipKey: 'originCacheTooltip', variant: 'info' };
  }
  if (o === 'local_reference' || s === 'manual') {
    return { labelKey: 'originLocalBadge', tooltipKey: 'originLocalTooltip', variant: 'neutral' };
  }
  return null;
}

type ViewMode = 'card' | 'table';
type SortField = 'brand' | 'price' | 'product_name';
type SortDir = 'asc' | 'desc';

// 热门搜索词引导（i18n 键；点击即搜索）
const HOT_SEARCH_KEYS = [
  'hotSearchProteinPowder',
  'hotSearchCollagenPeptide',
  'hotSearchVitaminC',
  'hotSearchProbiotic',
  'hotSearchFishOil',
] as const;

// ── 星级评分组件 ──
const StarRating: React.FC<{ value: number; size?: number }> = ({ value, size = 14 }) => {
  return (
    <div className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          size={size}
          className={star <= Math.round(value) ? 'fill-warning text-warning' : 'text-muted-foreground'}
        />
      ))}
    </div>
  );
};

// ── 生态评分色 ──
function getEcoscoreColor(grade?: string): string {
  switch (grade) {
    case 'a': return 'success';
    case 'b': return 'info';
    case 'c': return 'primary';
    case 'd': return 'warning';
    default: return 'neutral';
  }
}

// ── 产品结果卡片（对齐 FoodMaterialSearchPanel MaterialCard 金标准）──

const ADDITIVE_PREVIEW_COUNT = 3;

const ProductCard: React.FC<{
  product: RetailProductDetail;
  onClick?: () => void;
  onToggleFav: () => void;
  isFav: boolean;
  isSelected: boolean;
  onToggleSelect: () => void;
  /** 列表中的序号：用于入场动画的短 stagger（超过 10 项后不再递增，避免长列表迟滞） */
  enterIndex?: number;
}> = ({ product, onClick, onToggleFav, isFav, isSelected, onToggleSelect, enterIndex = 0 }) => {
  const { t } = useTranslation();
  const rp = useCallback(
    (key: string) => t(`pages.database.retailProduct.${key}`),
    [t],
  );

  // 入场动画（对齐 MaterialCard）：挂载后按 stagger 短延迟置为 entered → CSS transition 淡入+上移。
  // 用 transition 而非 keyframe（可中断、reduced-motion 下被全局清零）。opacity 不拦截交互。
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    const delay = Math.min(enterIndex, 10) * 35;
    const timer = setTimeout(() => setEntered(true), delay);
    return () => clearTimeout(timer);
  }, [enterIndex]);

  const hasImage = (product.image_urls?.length ?? 0) > 0;
  // 过敏原是零售食品卡片的最高风险健康信号 → 卡片左侧加警示色描边（对齐 MaterialCard 毒性描边）。
  const hasAllergens = (product.allergens_tags?.length ?? 0) > 0;
  const hasPrice = (product.price ?? 0) > 0;
  const favLabel = isFav ? rp('removeFavorite') : rp('addFavorite');
  const selectLabel = isSelected ? rp('deselect') : rp('selectCompare');
  const originInfo = getOriginBadge(product.data_origin, product.source);

  // 添加剂预览：截断至 N 条 + 「+N」指示，防徽章洪水（纯展示层裁剪）。
  const additives = product.additives_tags ?? [];
  const extraAdditiveCount = Math.max(0, additives.length - ADDITIVE_PREVIEW_COUNT);

  return (
    <div
      className={[
        'card card-hover cursor-pointer mb-[var(--space-apple-sm)] p-[var(--space-apple-md)] rounded-[var(--radius-Apple-sm)] border border-border',
        // 入场 + 按压 + hover 阴影 gate（对齐 MaterialCard）。入场收尾用 --ease-out；
        // hover 阴影半段 gate 在 @media(hover:hover) 后，避免触屏点按误触发 hover 阴影。
        'transition-[box-shadow,transform,opacity] duration-200 ease-[var(--ease-out)]',
        entered ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2',
        'active:scale-[0.985]',
        '[@media(hover:hover)]:hover:shadow-md [@media(hover:hover)]:hover:ease-[var(--ease-standard)]',
        // 最高风险信号（过敏原）→ 左侧警示描边，让安全信号先于分类/品牌被读到。
        hasAllergens ? 'border-l-[3px] border-l-[var(--color-warning)]' : '',
      ].filter(Boolean).join(' ')}
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick?.(); } }}
    >
      <div className="flex justify-between items-start gap-3">
        {/* 左：多选框 + 缩略图 + 主体 */}
        <div className="flex-1 min-w-0 flex gap-3">
          {/* ① 真实多选控件（对齐 MaterialCard）。键盘 Space 切换勾选，不冒泡误开详情。 */}
          <label
            className="flex items-center justify-center cursor-pointer shrink-0 min-h-[44px] min-w-[44px]"
            onClick={(e) => e.stopPropagation()}
            aria-label={selectLabel}
          >
            <input
              type="checkbox"
              className="h-4 w-4 accent-primary cursor-pointer"
              checked={isSelected}
              onChange={() => onToggleSelect()}
              onKeyDown={(e) => e.stopPropagation()}
            />
          </label>

          {/* ② 左侧方形缩略图（替换原顶部 max-h-120 块，恢复横向扫描） */}
          <div className="h-16 w-16 shrink-0 rounded-[var(--radius-sm)] border border-border bg-muted overflow-hidden flex items-center justify-center">
            {hasImage ? (
              <img
                src={product.image_urls?.[0]}
                alt={product.product_name}
                className="h-full w-full object-contain"
                loading="lazy"
                onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
              />
            ) : (
              <Package className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
            )}
          </div>

          {/* ③ 主体信息 */}
          <div className="min-w-0 flex-1">
            {/* 名称行：text-lg 建立层级；品牌降级为名称旁 muted 副文本（去徽章化） */}
            <div className="text-lg font-semibold mb-1 truncate">
              {product.product_name}
              {product.brand && product.brand !== 'Unknown' && (
                <span className="text-sm font-normal text-muted-foreground ml-2">{product.brand}</span>
              )}
            </div>

            {/* 单一徽章行：严格按信号优先级排序（健康风险 > 数据可信度 > 可持续性 > 身份描述） */}
            <div className="flex flex-wrap gap-1.5">
              {/* P1 安全：过敏原（destructive + 警示图标，最高风险先读） */}
              {product.allergens_tags?.map((a) => (
                <Badge key={a} variant="destructive">
                  <AlertTriangle className="h-3 w-3 mr-1 inline-block shrink-0" />{a}
                </Badge>
              ))}
              {/* P2 安全：添加剂（warning，截断至 3 +「+N」） */}
              {additives.slice(0, ADDITIVE_PREVIEW_COUNT).map((a) => (
                <Badge key={a} variant="warning">{a}</Badge>
              ))}
              {extraAdditiveCount > 0 && (
                <Badge variant="neutral">+{extraAdditiveCount}</Badge>
              )}
              {/* P3 数据可信度：来源（realtime=warning 未校验 / cache=info / local=neutral） */}
              {originInfo && (
                <Tooltip content={rp(originInfo.tooltipKey)} position="top" className="max-w-xs">
                  <Badge variant={originInfo.variant as "warning" | "info" | "neutral" | "default"}>
                    {rp(originInfo.labelKey)}
                  </Badge>
                </Tooltip>
              )}
              {/* P4 可持续性：ecoscore（按等级配色） */}
              {product.ecoscore_grade && (
                <Badge variant={getEcoscoreColor(product.ecoscore_grade) as "default" | "secondary" | "destructive" | "outline" | "success" | "warning" | "info" | "danger" | "neutral" | "primary"}>
                  Eco {product.ecoscore_grade.toUpperCase()}
                </Badge>
              )}
              {/* P5-P6 身份描述（弱化）：分类 / 剂型（剂型非正面语义，从 success 降为 outline） */}
              {product.category && <Badge variant="secondary">{product.category}</Badge>}
              {product.formulation_type && <Badge variant="outline">{product.formulation_type}</Badge>}
            </div>
          </div>
        </div>

        {/* 右：价格 / 评分 / 收藏 */}
        <div className={`text-right shrink-0 ${hasPrice ? 'min-w-[80px]' : ''}`}>
          {/* 价格：中性商业信息，非错误 → text-foreground（非红），小符号/大数字价签排版 + 等宽数字 */}
          {hasPrice && (
            <div className="tabular-nums">
              <span className="text-sm text-muted-foreground mr-0.5">¥</span>
              <span className="text-lg font-semibold text-foreground">
                {Number(product.price).toFixed(2)}
              </span>
            </div>
          )}
          {product.avg_rating && product.avg_rating > 0 ? (
            <div className="mt-1"><StarRating value={product.avg_rating} size={12} /></div>
          ) : null}
          {/* 收藏：统一 Star（去 Flame/Star 混用），真实 Button + ::before 命中区 */}
          <Button
            variant={isFav ? 'warning' : 'ghost'}
            size="sm"
            icon={<Star className={`h-3.5 w-3.5 ${isFav ? 'fill-current' : ''}`} />}
            aria-label={favLabel}
            className="relative mt-1 h-7 text-xs before:content-[''] before:absolute before:-inset-2 active:scale-[0.985]"
            onClick={(e) => { e.stopPropagation(); onToggleFav(); }}
            onKeyDown={(e) => e.stopPropagation()}
          >
            {isFav ? rp('removeFavorite') : rp('addFavorite')}
          </Button>
        </div>
      </div>
    </div>
  );
};

// ── 主搜索面板 ──

const RetailProductSearchPanel: React.FC<{ className?: string }> = ({ className }) => {
  const { t } = useTranslation();
  // 翻译键快捷方式：retailProduct 命名空间（支持 i18next 插值参数）
  const rp = useCallback(
    (key: string, options?: Record<string, unknown>) => t(`pages.database.retailProduct.${key}`, options),
    [t],
  );
  const addToast = useToastStore((s) => s.addToast);
  // toast helper alias for compatibility（基于 store 的稳定引用，避免 effect 依赖导致重复请求）
  const toast = useMemo(() => ({
    success: (message: string, options?: { duration?: number; title?: string }) =>
      addToast({ type: 'success', message, ...options }),
    error: (message: string, options?: { duration?: number; title?: string }) =>
      addToast({ type: 'error', message, ...options }),
    warning: (message: string, options?: { duration?: number; title?: string }) =>
      addToast({ type: 'warning', message, ...options }),
    info: (message: string, options?: { duration?: number; title?: string }) =>
      addToast({ type: 'info', message, ...options }),
  }), [addToast]);

  // 搜索框建议列表的关闭定时器（组件卸载时清理，避免测试/开发环境下的定时器泄漏）
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    };
  }, []);

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<RetailProductDetail[]>([]);
  const [error, setError] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [suggestions, setSuggestions] = useState<import('../../../api/searchNew').SearchSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  // 默认开启实时：市售产品页的本质就是搜 OpenFoodFacts 在线产品，DB 仅作缓存。
  // 旧默认 false 会让 DB≥3 条命中时直接返回稀疏陈旧缓存行、绕过在线实时数据，
  // 用户感知为"不能实时搜索在线产品"。默认 true 使打开页面搜索即实时打 OFF；
  // 用户仍可手动关闭开关回退到纯缓存模式（离线/提速）。
  const [realtime, setRealtime] = useState(true);
  const [internetOnly, setInternetOnly] = useState(false);
  const [dataSource, setDataSource] = useState<string>('');
  const [offError, setOffError] = useState<string>('');
  const [offTotal, setOffTotal] = useState<number | null>(null);
  const [categories, setCategories] = useState<OFFCategoryInfo[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [showCategoryFilter, setShowCategoryFilter] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<RetailProductDetail | null>(null);
  const [detailVisible, setDetailVisible] = useState(false);
  // 详情补全中：打开详情后按条码实时拉取完整单品时置 true（抽屉显示加载提示）
  const [detailEnriching, setDetailEnriching] = useState(false);
  // 详情补全失败：fetch 失败/限流时置 true（抽屉内诚实提示，保留缓存数据）
  const [detailEnrichFailed, setDetailEnrichFailed] = useState(false);
  // 详情补全请求序号：每次打开/关闭抽屉都自增。异步回调只有「序号仍是当前值」时
  // 才有权回填数据 / 关加载态 —— 这是跨产品竞态的守卫（旧请求的 finally 不得清掉新产品的加载态）。
  const detailRequestSeqRef = useRef(0);
  // 条码补全结果会话缓存 + 同条码在途请求共享：
  // 反复开关同一产品不再重复打 OFF（OFF 有速率限制），也避免并发重复请求。
  const enrichmentCacheRef = useRef<Map<string, RetailProductDetail>>(new Map());
  const enrichmentInflightRef = useRef<Map<string, Promise<RetailProductDetail | null>>>(new Map());
  // 卸载：作废在途的详情补全请求，避免卸载后仍按旧序号回写状态
  useEffect(() => () => { detailRequestSeqRef.current += 1; }, []);
  const [compareVisible, setCompareVisible] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalResults, setTotalResults] = useState(0);

  // Phase 3: 新增状态
  const [viewMode, setViewMode] = useState<ViewMode>('card');
  const [favorites, setFavorites] = useState<Set<number>>(new Set());
  const [showFavOnly, setShowFavOnly] = useState(false);
  const [sortField, setSortField] = useState<SortField>('product_name');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  // Phase 4: 新增状态
  const [selectedProducts, setSelectedProducts] = useState<Set<number>>(new Set());
  const [priceRange, setPriceRange] = useState<{ min?: number; max?: number }>({});
  const [formulationType, setFormulationType] = useState<string>('');
  const [brandFilter, setBrandFilter] = useState<string>('');
  // Phase 5: 新增状态
  const [novaGroup, setNovaGroup] = useState<string>('');        // '' = 未选择
  const [minCompleteness, setMinCompleteness] = useState<string>(''); // '' = 未设置
  const [sortBy, setSortBy] = useState<string>('relevance');

  // 从服务器加载用户收藏（持久化）
  useEffect(() => {
    const loadFavorites = async () => {
      try {
        const pantryProducts = await getPantryRetailProducts();
        const favoriteIds = pantryProducts.map((p) => p.id);
        setFavorites(new Set(favoriteIds));
      } catch (err) {
        logger.error('[RetailProductSearch] 加载收藏失败:', err);
        toast.info(rp('favListLoadFailed'));
      }
    };
    loadFavorites();
  }, [toast, rp]);

  // 加载分类列表
  useEffect(() => {
    getOpenFoodFactsCategories()
      .then((cats) => setCategories(cats))
      .catch(() => setCategories([]));
  }, []);

  // 处理搜索
  const handleSearch = useCallback(async (
    page: number = 1,
    overrideQuery?: string,
    overrideOrigin?: 'all' | 'internet' | 'local',
  ) => {
    const keyword = (overrideQuery ?? query).trim();
    if (!keyword && !selectedCategory && !brandFilter && !formulationType && !priceRange.min && !priceRange.max) return;
    const origin = overrideOrigin ?? (internetOnly ? 'internet' : 'all');
    setLoading(true);
    setError('');
    setOffError('');
    setOffTotal(null);
    try {
      let transformed: RetailProductDetail[] = [];
      let source = '';
      let fallbackError = '';

      if (selectedCategory) {
        const m = await import('../../../api/searchNew');
        const categoryResp = await m.getProductsByCategory(selectedCategory, { page, page_size: 20, realtime });
        if (!categoryResp || !Array.isArray(categoryResp.items)) {
          setError(rp('serviceUnavailable'));
          setResults([]);
          setTotalResults(0);
          setDataSource('');
          return;
        }
        transformed = (categoryResp.items as OFFRawProduct[]).map(mapOFFProduct);
        source = categoryResp.data_source || 'unknown';
        setTotalResults(categoryResp.total ?? transformed.length);
      } else {
        const response = await searchOpenFoodFacts({
          query: keyword,
          page,
          page_size: 20,
          realtime,
          origin,
          brand: brandFilter,
          formulation_type: formulationType,
          min_price: priceRange.min,
          max_price: priceRange.max,
          nova_group: novaGroup ? Number(novaGroup) : undefined,
          min_completeness: minCompleteness ? parseFloat(minCompleteness) : undefined,
          sort_by: sortBy,
        });
        // response 为空（如请求被中止/拦截器返回 data:null）或 items 非数组时，
        // 给出明确可操作的中文错误，而不是笼统的“搜索请求失败”。
        if (!response || !Array.isArray(response.items)) {
          setError(rp('serviceUnavailable'));
          setResults([]);
          setTotalResults(0);
          setDataSource('');
          return;
        }
        transformed = (response.items as OFFRawProduct[]).map(mapOFFProduct);
        source = response.data_source || 'unknown';
        fallbackError = response.off_error || response.error || '';
        setTotalResults(response.total ?? transformed.length);
        setOffTotal(response.off_total ?? null);
      }

      setResults(transformed);
      setDataSource(source);
      setOffError(fallbackError);
      setCurrentPage(page);
    } catch (err: unknown) {
      const rawMsg = err instanceof Error ? err.message : '';
      const isNetworkError = /网络请求失败|超时|timeout|ECONNABORTED|Network Error|ERR_ABORTED|canceled/i.test(rawMsg);
      setError(
        isNetworkError
          ? rp('networkError')
          : rawMsg || rp('serviceUnavailable'),
      );
      setResults([]);
      setTotalResults(0);
      setDataSource('');
      setOffError('');
      setOffTotal(null);
    } finally {
      setLoading(false);
    }
  }, [query, selectedCategory, realtime, internetOnly, brandFilter, formulationType, priceRange, novaGroup, minCompleteness, sortBy, rp]);

  // ── 详情按条码实时补全 ──
  // 背景：搜索默认走 DB 缓存（realtime=false），而 DB 存量行是历史导入的旧 schema，
  // key_ingredients 稀疏（缺 packaging/stores/emb_codes/origins/manufacturing_places 等）。
  // 打开详情时按条码向 OFF 单品端点（/api/v2/product/{code}.json，返回完整字段）实时拉取，
  // 与缓存行【合并】（只用非空富数据覆盖，绝不用空值抹掉本地已有的价格/功效等），
  // 从而让详情页展示完整产品数据。失败保留缓存数据并诚实提示。
  const openProductDetail = useCallback(async (product: RetailProductDetail) => {
    // ① 每次打开都推进序号：此前在途请求的成功/失败/finally 全部失效（跨产品竞态守卫）
    const seq = ++detailRequestSeqRef.current;
    // 先秒开（用缓存数据渲染），再后台补全，避免等待网络
    setSelectedProduct(product);
    setDetailVisible(true);
    setDetailEnrichFailed(false);

    const p = product as Record<string, unknown>;
    const rawBarcode = p.external_id ?? p.barcode;
    // 数字型 external_id（历史脏数据）先转字符串，避免被下方的 typeof 校验静默跳过
    const barcode = typeof rawBarcode === 'number' ? String(rawBarcode) : rawBarcode;
    const source = (product.source ?? '').toLowerCase();
    // 仅补全 DB 缓存行（source=OFF_SOURCE_CACHE）。实时搜索结果为 OFF_SOURCE_REALTIME，
    // 本身已是 OFF 超集字段，无需重复拉取；手工/本地产品 source 为 'manual'，无 OFF 条码。
    // 条码长度须与后端路由校验一致（backend/app/api/db_modules/openfoodfacts.py）。
    if (
      source !== OFF_SOURCE_CACHE ||
      typeof barcode !== 'string' ||
      !OFF_BARCODE_PATTERN.test(barcode)
    ) {
      // 无需补全的产品也要清掉可能残留的加载态（旧产品在途请求已因序号自增而失效）
      setDetailEnriching(false);
      return;
    }

    // ② 命中会话缓存：直接合并，不再打 OFF（避免反复开关抽屉重复请求 / 触发限流）
    const cached = enrichmentCacheRef.current.get(barcode);
    if (cached) {
      setDetailEnriching(false);
      setSelectedProduct((prev) => (prev && prev.id === product.id
        ? mergeEnrichedProduct(prev, cached)
        : prev));
      return;
    }

    setDetailEnriching(true);
    try {
      // ③ 同条码在途请求共享：快速关闭再打开同一产品不并发重复请求
      let inflight = enrichmentInflightRef.current.get(barcode);
      if (!inflight) {
        inflight = getOpenFoodFactByBarcode(barcode, true).finally(() => {
          enrichmentInflightRef.current.delete(barcode);
        });
        enrichmentInflightRef.current.set(barcode, inflight);
      }
      const full = await inflight;
      if (full) {
        // 写会话缓存（FIFO 上限，防长会话无限增长）；失败不缓存，下次仍可重试
        const cache = enrichmentCacheRef.current;
        cache.set(barcode, full);
        evictOldestCacheEntry(cache, ENRICHMENT_CACHE_LIMIT);
        // 仅在「仍是同一产品 + 仍是当前这次请求」时回填，避免 A 的慢响应覆盖 B 的数据
        setSelectedProduct((prev) => (
          prev && prev.id === product.id && detailRequestSeqRef.current === seq
            ? mergeEnrichedProduct(prev, full)
            : prev
        ));
      }
    } catch (err) {
      // 失败不打断用户：保留缓存数据，但如实标记补全失败（抽屉内提示）
      logger.warn('[RetailProduct] 详情按条码补全失败，保留缓存数据', err);
      if (detailRequestSeqRef.current === seq) setDetailEnrichFailed(true);
    } finally {
      // ④ 只有「当前这次请求」有权关掉加载态：A 的慢响应/失败不得提前清掉 B 的加载态
      if (detailRequestSeqRef.current === seq) setDetailEnriching(false);
    }
  }, []);

  // 关闭详情：作废在途补全请求，防止其 late response 回写已关闭抽屉的状态
  const closeProductDetail = useCallback(() => {
    detailRequestSeqRef.current += 1;
    setDetailEnriching(false);
    setDetailEnrichFailed(false);
    setDetailVisible(false);
  }, []);

  // 搜索建议
  const handleInputChange = useCallback(async (value: string) => {
    setQuery(value);
    if (value.length >= 1) {
      try {
        const resp = await getSearchSuggestions(value, 10);
        setSuggestions(resp.suggestions.filter((s) => s.type === 'retail_product'));
        setShowSuggestions(true);
      } catch { /* 忽略建议请求错误 */ }
    } else {
      setShowSuggestions(false);
    }
  }, []);

  

  // 收藏切换（持久化到后端）
  const toggleFavorite = useCallback(async (id: number) => {
    const isCurrentlyFav = favorites.has(id);

    if (isCurrentlyFav) {
      try {
        await removeFromPantryRetailProduct(id);
        setFavorites((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
        toast.success(rp('favRemoved'));
      } catch (err) {
        logger.error('[RetailProductSearch] 取消收藏失败:', err);
        toast.error(rp('favRemoveFailed'));
      }
    } else {
      try {
        await addToPantryRetailProduct(id);
        setFavorites((prev) => {
          const next = new Set(prev);
          next.add(id);
          return next;
        });
        toast.success(rp('favAdded'));
      } catch (err) {
        logger.error('[RetailProductSearch] 收藏失败:', err);
        toast.error(rp('favAddFailed'));
      }
    }
  }, [favorites, setFavorites, toast, rp]);

  // 选择用于对比的产品
  const toggleSelect = useCallback((id: number) => {
    setSelectedProducts((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  // 排序 + 收藏过滤 + 选择过滤
  const filteredAndSortedItems = useMemo(() => {
    let arr = [...results];
    if (showFavOnly) arr = arr.filter((p) => favorites.has(p.id));
    arr.sort((a, b) => {
      const va = a[sortField] ?? '';
      const vb = b[sortField] ?? '';
      if (typeof va === 'number') return sortDir === 'asc' ? va - Number(vb) : Number(vb) - va;
      return sortDir === 'asc' ? String(va).localeCompare(String(vb)) : String(vb).localeCompare(String(va));
    });
    return arr;
  }, [results, showFavOnly, favorites, sortField, sortDir]);

  // 导出 CSV
  const exportCSV = useCallback(() => {
    const items = filteredAndSortedItems;
    if (!items.length) return;
    const headers = [
      rp('csvProductName'), rp('csvBrand'), rp('csvCategory'), rp('csvSubCategory'),
      rp('csvFormulation'), rp('csvPrice'), rp('csvRating'), rp('csvSpec'),
      rp('csvAllergens'), rp('csvAdditives'), rp('csvEcoscore'),
      rp('csvFavorite'), rp('csvCompare'),
    ];
    const rows = items.map((p) => [
      p.product_name || '',
      p.brand || '',
      p.category || '',
      p.sub_category || '',
      p.formulation_type || '',
      p.price ?? '',
      p.avg_rating ?? '',
      p.package_size || '',
      (p.allergens_tags || []).join(';'),
      (p.additives_tags || []).join(';'),
      p.ecoscore_grade || '',
      favorites.has(p.id) ? '★' : '',
      selectedProducts.has(p.id) ? '✓' : '',
    ]);
    const csv = [headers, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `retail_products_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [filteredAndSortedItems, favorites, selectedProducts, rp]);

  // 排序切换
  const toggleSort = (field: SortField) => {
    if (sortField === field) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortField(field); setSortDir('asc'); }
  };

  // 清空选择
  const clearSelection = useCallback(() => {
    setSelectedProducts(new Set());
  }, []);

  // 用于对比弹窗的已选产品列表
  const compareProducts = useMemo(
    () => results.filter((p) => selectedProducts.has(p.id)),
    [results, selectedProducts],
  );

  // 结果是否来自 OFF 实时/回退/缓存路径（相关度过滤后的 total 才有意义）
  const isApiSource =
    dataSource.includes('api') || dataSource.includes('fallback') || dataSource.includes('cache');

  // 来源统计：互联网真实/缓存产品 vs 平台参考数据
  const originCounts = useMemo(() => {
    let internet = 0;
    let local = 0;
    for (const p of results) {
      const o = (p.data_origin ?? '').toLowerCase();
      const s = (p.source ?? '').toLowerCase();
      if (o === 'internet_realtime' || o === 'internet_cache' || s === 'openfoodfacts') {
        internet += 1;
      } else if (o === 'local_reference' || s === 'manual') {
        local += 1;
      }
    }
    return { internet, local, total: internet + local };
  }, [results]);

  

  // 表格列定义（DataTable / ColumnDef 格式）
  // 列顺序按「决策优先级」：选择 → 标识 → 价格/评分/生态分（决策键）→ 品牌/分类（元数据）→ 收藏。
  // 注：DataTable 为 auto layout，size 仅作语义提示不作硬宽度（未消费），列宽由内容 + 单元格约束兜底。
  const tableColumns = useMemo<ColumnDef<RetailProductDetail, unknown>[]>(() => [
    {
      accessorKey: '_select',
      header: rp('colSelect'),
      size: 44,
      cell: ({ row }: { row: { original: RetailProductDetail } }) => {
        const sel = selectedProducts.has(row.original.id);
        return (
          <span
            role="button"
            tabIndex={0}
            aria-label={sel ? rp('deselect') : rp('selectCompare')}
            aria-pressed={sel}
            onClick={() => toggleSelect(row.original.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                toggleSelect(row.original.id);
              }
            }}
            className={`inline-flex h-5 w-5 cursor-pointer select-none items-center justify-center rounded-[var(--radius-Apple-sm)] ${
              sel ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
            }`}
            title={sel ? rp('deselect') : rp('selectCompare')}
          >
            {sel ? <Check className="h-4 w-4" /> : <Square className="h-4 w-4" />}
          </span>
        );
      },
    },
    {
      accessorKey: 'product_name',
      header: rp('colName'),
      size: 260,
      cell: ({ row }: { row: { original: RetailProductDetail } }) => {
        const originInfo = getOriginBadge(row.original.data_origin, row.original.source);
        return (
          <div className="flex min-w-0 flex-col items-start gap-1">
            <a
              onClick={() => { void openProductDetail(row.original); }}
              className="max-w-full truncate text-sm font-medium text-foreground hover:text-primary hover:underline cursor-pointer"
            >
              {row.original.product_name}
            </a>
            {originInfo && (
              <Tooltip content={rp(originInfo.tooltipKey)} position="top" className="max-w-xs">
                <Badge variant={originInfo.variant as "warning" | "info" | "neutral" | "default"} className="text-xs px-1.5 py-0">
                  {rp(originInfo.labelKey)}
                </Badge>
              </Tooltip>
            )}
          </div>
        );
      },
    },
    {
      accessorKey: 'price',
      header: rp('colPrice'),
      size: 100,
      cell: ({ row }: { row: { original: RetailProductDetail } }) => {
        const v = row.original.price;
        if (v == null || Number(v) <= 0) return <span className="text-muted-foreground">-</span>;
        return (
          <span className="block text-right text-sm font-semibold text-foreground tabular-nums">
            ¥{Number(v).toFixed(2)}
          </span>
        );
      },
    },
    {
      accessorKey: 'avg_rating',
      header: rp('colRating'),
      size: 110,
      cell: ({ row }: { row: { original: RetailProductDetail } }) => {
        const v = row.original.avg_rating;
        if (v == null || Number(v) <= 0) return <span className="text-xs text-muted-foreground">-</span>;
        return (
          <div className="flex items-center gap-1.5">
            <StarRating value={v} size={12} />
            <span className="text-xs text-muted-foreground tabular-nums">{Number(v).toFixed(1)}</span>
          </div>
        );
      },
    },
    {
      accessorKey: 'ecoscore_grade',
      header: rp('colEcoscore'),
      size: 90,
      cell: ({ row }: { row: { original: RetailProductDetail } }) => {
        const v = row.original.ecoscore_grade;
        return v ? (
          <Badge variant={getEcoscoreColor(v) as "default" | "secondary" | "destructive" | "outline" | "success" | "warning" | "info" | "danger" | "neutral" | "primary"} className="text-xs px-1.5 py-0">{v.toUpperCase()}</Badge>
        ) : <span className="text-muted-foreground">-</span>;
      },
    },
    {
      accessorKey: 'brand',
      header: rp('colBrand'),
      size: 140,
      cell: ({ row }: { row: { original: RetailProductDetail } }) => (
        <span className="text-sm text-foreground">{row.original.brand}</span>
      ),
    },
    {
      accessorKey: 'category',
      header: rp('colCategory'),
      size: 120,
      cell: ({ row }: { row: { original: RetailProductDetail } }) => (
        <span className="text-sm text-muted-foreground">{row.original.category || '-'}</span>
      ),
    },
    {
      accessorKey: '_fav',
      header: rp('colFavorite'),
      size: 56,
      cell: ({ row }: { row: { original: RetailProductDetail } }) => {
        const fav = favorites.has(row.original.id);
        return (
          <span
            role="button"
            tabIndex={0}
            aria-label={fav ? rp('removeFavorite') : rp('addFavorite')}
            aria-pressed={fav}
            onClick={(e) => { e.stopPropagation(); toggleFavorite(row.original.id); }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                toggleFavorite(row.original.id);
              }
            }}
            className={`inline-flex h-5 w-5 cursor-pointer select-none items-center justify-center rounded-[var(--radius-Apple-sm)] ${
              fav ? 'text-warning' : 'text-muted-foreground hover:text-foreground'
            }`}
            title={fav ? rp('removeFavorite') : rp('addFavorite')}
          >
            <Star className={`h-4 w-4 ${fav ? 'fill-warning' : ''}`} />
          </span>
        );
      },
    },
  ], [favorites, selectedProducts, toggleFavorite, toggleSelect, rp]);

  return (
    <div className={className}>
      {/* 搜索控制区 */}
      <Card className="mb-[var(--space-apple-md)]">
        <div className="flex flex-col gap-4">
          {/* 搜索栏 */}
          <div className="relative">
            <Input
              placeholder={rp('searchPlaceholder')}
              value={query}
              onChange={(e) => handleInputChange(e.target.value)}
              onFocus={() => suggestions.length > 0 && setShowSuggestions(true)}
              onBlur={() => {
                if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
                blurTimerRef.current = setTimeout(() => setShowSuggestions(false), 200);
              }}
              onKeyDown={(e) => { if (e.key === 'Enter') { setCurrentPage(1); handleSearch(1); } }}
              prefix={<Search className="h-4 w-4 text-muted-foreground" />}
              suffix={
                <span
                  className="cursor-pointer text-muted-foreground hover:text-primary"
                  role="button"
                  tabIndex={0}
                  aria-label={rp('searchAria')}
                  onClick={() => { setCurrentPage(1); handleSearch(1); }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setCurrentPage(1);
                      handleSearch(1);
                    }
                  }}
                  title={rp('searchAria')}
                >
                  <Search className="h-4 w-4" />
                </span>
              }
              className="w-full"
            />
            {showSuggestions && suggestions.length > 0 && (
              <div className="absolute top-full left-0 right-0 mt-1 bg-popover border border-border rounded-[var(--radius-Apple-sm)] shadow-md z-50 max-h-48 overflow-auto">
                {suggestions.map((s) => (
                  <div
                    key={s.text}
                    className="px-[var(--space-apple-sm)] py-2 cursor-pointer text-sm hover:bg-accent"
                    onMouseDown={(e) => {
                      // 阻止 mousedown 默认行为，避免输入框先触发 blur 导致建议列表在点击前关闭
                      e.preventDefault();
                      if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
                      setQuery(s.text);
                      setShowSuggestions(false);
                    }}
                  >
                    {s.text}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 筛选工具栏 */}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              icon={<Filter className="h-3.5 w-3.5" />}
              onClick={() => setShowCategoryFilter(!showCategoryFilter)}
            >
              {rp('categoryFilter')}
            </Button>

            {/* 品牌筛选 (Phase 4) */}
            {results.length > 0 && (
              <Input
                placeholder={rp('brandPlaceholder')}
                value={brandFilter}
                onChange={(e) => setBrandFilter(e.target.value)}
                className="w-[100px]"
              />
            )}

            {/* 剂型筛选 (Phase 4) */}
            <Input
              placeholder={rp('formulationPlaceholder')}
              value={formulationType}
              onChange={(e) => setFormulationType(e.target.value)}
              className="w-[100px]"
            />

            {/* NOVA 分组筛选 (Phase 5) */}
            <Select
              value={novaGroup}
              onValueChange={(v) => {
                setNovaGroup(v);
                setCurrentPage(1);
              }}
            >
              <SelectTrigger className="w-[120px]">
                <SelectValue placeholder={rp('novaGroupLabel')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">{rp('all')}</SelectItem>
                <SelectItem value="1">NOVA 1</SelectItem>
                <SelectItem value="2">NOVA 2</SelectItem>
                <SelectItem value="3">NOVA 3</SelectItem>
                <SelectItem value="4">NOVA 4</SelectItem>
              </SelectContent>
            </Select>

            {/* 数据完整度 (Phase 5) */}
            <Input
              type="number"
              min="0"
              max="1"
              step="0.1"
              placeholder={rp('completenessMin')}
              value={minCompleteness}
              onChange={(e) => setMinCompleteness(e.target.value)}
              className="w-[80px]"
            />

            {/* 排序 (Phase 5) */}
            <Select value={sortBy} onValueChange={setSortBy}>
              <SelectTrigger className="w-[100px]">
                <SelectValue placeholder={rp('sortByLabel')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="relevance">{rp('sortRelevance')}</SelectItem>
                <SelectItem value="quality">{rp('sortQuality')}</SelectItem>
                <SelectItem value="name">{rp('sortName')}</SelectItem>
                <SelectItem value="date">{rp('sortDate')}</SelectItem>
                <SelectItem value="nova">{rp('sortNova')}</SelectItem>
              </SelectContent>
            </Select>

            {/* 价格范围筛选 (Phase 4) */}
            <div className="flex items-center gap-1">
              <Input
                type="number"
                placeholder={rp('priceMinPlaceholder')}
                value={priceRange.min ?? ''}
                onChange={(e) => setPriceRange({ ...priceRange, min: e.target.value ? Number(e.target.value) : undefined })}
                className="w-[60px]"
              />
              <span className="text-muted-foreground">{rp('priceRangeSeparator')}</span>
              <Input
                type="number"
                placeholder=""
                value={priceRange.max ?? ''}
                onChange={(e) => setPriceRange({ ...priceRange, max: e.target.value ? Number(e.target.value) : undefined })}
                className="w-[60px]"
              />
            </div>

            {/* 注意：@/components/ui 把 TooltipWrapper 导出为 Tooltip，它内部自带一层
                TooltipTrigger。因此不能用 <Tooltip><TooltipTrigger>…</TooltipTrigger>
                的标准 shadcn 嵌套写法 —— 那会再包一层 <button>，与 Switch（也是
                <button>）形成 button 套 button 的无效 HTML。
                用 wrapper 原生 API：<Tooltip content="…"> 直接包裹 Switch，
                asChild 默认开启，Trigger 行为合并到 Switch 自身，只留一个交互元素。 */}
            <div className="flex items-center gap-1.5 px-2 py-1 rounded">
              <Zap className={`h-4 w-4 ${realtime ? 'text-warning' : 'text-muted-foreground'}`} aria-hidden="true" />
              <Tooltip
                content={rp('realtimeTooltip')}
                position="top"
                className="max-w-xs"
              >
                <Switch
                  checked={realtime}
                  onCheckedChange={setRealtime}
                  aria-label={rp('realtimeLabel')}
                />
              </Tooltip>
            </div>

            {dataSource && (
              <Badge variant={dataSource.includes('api') ? 'warning' : 'info'}>
                {rp('dataSourceLabel')}: {dataSource}
              </Badge>
            )}

            <Button
              variant="outline"
              size="sm"
              icon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => { setCurrentPage(1); handleSearch(1); }}
              loading={loading}
            >
              {rp('refresh')}
            </Button>
          </div>

          {/* 错误提示 */}
          {error && (
            <Alert variant="destructive" title={rp('searchFailed')} description={error}>
              <div className="mt-3">
                <Button
                  variant="outline"
                  size="sm"
                  icon={<RefreshCw className="h-3.5 w-3.5" />}
                  onClick={() => { setCurrentPage(1); handleSearch(1); }}
                >
                  {rp('retry')}
                </Button>
              </div>
            </Alert>
          )}

          {/* 高级筛选面板 (Phase 4) */}
          {showCategoryFilter && (
            <Card style={{ background: 'hsl(var(--accent))' }}>
              <Select
                value={selectedCategory}
                onValueChange={(value) => {
                  setSelectedCategory(value);
                  setCurrentPage(1);
                  handleSearch(1);
                }}
                disabled={categories.length === 0}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder={rp('browseCategory')} />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((c) => (
                    <SelectItem key={c.category_tag || c.category} value={c.category_tag || c.category}>
                      {c.category} ({c.count})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Card>
          )}

          {/* 搜索按钮 */}
          <Button
            variant="primary"
            size="lg"
            icon={<Search className="h-4 w-4" />}
            loading={loading}
            onClick={() => { setCurrentPage(1); handleSearch(1); }}
            className="w-full"
          >
            {realtime ? rp('searchRealtimeButton') : rp('searchButton')}
          </Button>
        </div>
      </Card>

      {/* 结果工具栏（Phase 3+4） */}
      {results.length > 0 && (
        <div className="flex items-center gap-2 mb-[var(--space-apple-sm)] flex-wrap">
          <span className="text-xs text-muted-foreground">
            {isApiSource ? (
              <>
                {rp('relevanceFiltered', { count: totalResults })}
                {offTotal != null && offTotal > totalResults && (
                  <Badge variant="outline" className="ml-2">
                    {rp('offRawMatches', { count: offTotal })}
                  </Badge>
                )}
              </>
            ) : (
              t('pages.database.retailProduct.foundProducts', { count: totalResults })
            )}
            {isApiSource && <Badge variant="warning" className="ml-2">{rp('realtimeBadge')}</Badge>}
            {!isApiSource && dataSource.includes('postgresql') && (
              <Badge variant="info" className="ml-2">{rp('localMatchBadge')}</Badge>
            )}
          </span>

          {/* 来源统计：共 N 款（X 互联网 / Y 平台参考） */}
          {originCounts.total > 0 && (
            <span className="text-xs text-muted-foreground">
              {rp('originStats', {
                total: totalResults,
                internet: originCounts.internet,
                local: originCounts.local,
              })}
            </span>
          )}

          {/* 仅看互联网产品开关 */}
          <div className="flex items-center gap-1.5">
            <Switch
              checked={internetOnly}
              onCheckedChange={(v) => {
                setInternetOnly(v);
                setCurrentPage(1);
                handleSearch(1, undefined, v ? 'internet' : 'all');
              }}
              aria-label={rp('originInternetOnly')}
            />
            <span className="text-xs text-muted-foreground">{rp('originInternetOnly')}</span>
          </div>

          <div className="flex-1" />

          {/* 收藏过滤 */}
          <Button
            variant={showFavOnly ? 'primary' : 'outline'}
            size="sm"
            icon={<Star className="h-3.5 w-3.5" />}
            onClick={() => setShowFavOnly(!showFavOnly)}
          >
            {rp('favoritesButton')}{favorites.size > 0 ? ` (${favorites.size})` : ''}
          </Button>

          {/* 对比操作 */}
          {selectedProducts.size > 0 && (
            <>
              <Button
                variant="default"
                size="sm"
                icon={<Check className="h-3.5 w-3.5" />}
                onClick={() => setCompareVisible(true)}
              >
                {rp('compareButton')} ({selectedProducts.size})
              </Button>
              <Button variant="outline" size="sm" onClick={clearSelection}>
                {rp('clearSelection')}
              </Button>
            </>
          )}

          {/* 排序 */}
          <Button
            variant="outline"
            size="sm"
            icon={
              sortField === 'price'
                ? sortDir === 'asc' ? <ArrowDownAZ className="h-3.5 w-3.5" /> : <ArrowDownZA className="h-3.5 w-3.5" />
                : null
            }
            onClick={() => toggleSort('price')}
          >
            {sortField === 'price' ? (sortDir === 'asc' ? rp('priceAsc') : rp('priceDesc')) : rp('priceSort')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            icon={
              sortField === 'brand'
                ? sortDir === 'asc' ? <ArrowDownAZ className="h-3.5 w-3.5" /> : <ArrowDownZA className="h-3.5 w-3.5" />
                : null
            }
            onClick={() => toggleSort('brand')}
          >
            {sortField === 'brand' ? (sortDir === 'asc' ? rp('brandAsc') : rp('brandDesc')) : rp('brandSort')}
          </Button>

          {/* 视图切换 */}
          <div className="flex rounded-[var(--radius-Apple-sm)] overflow-hidden border border-border">
            <Button
              variant={viewMode === 'table' ? 'primary' : 'ghost'}
              size="sm"
              icon={<List className="h-3.5 w-3.5" />}
              onClick={() => setViewMode('table')}
              className="rounded-r-none"
            />
            <Button
              variant={viewMode === 'card' ? 'primary' : 'ghost'}
              size="sm"
              icon={<Grid className="h-3.5 w-3.5" />}
              onClick={() => setViewMode('card')}
              className="rounded-l-none"
            />
          </div>

          {/* 导出 */}
          <Button variant="outline" size="sm" icon={<Download className="h-3.5 w-3.5" />} onClick={exportCSV}>
            {rp('exportCsv')}
          </Button>
        </div>
      )}

      {/* OFF 数据同步状态面板（结果工具栏下方、搜索结果上方） */}
      {results.length > 0 && (
        <RetailProductSyncPanel className="mb-[var(--space-apple-md)]" />
      )}

      {/* 搜索结果 */}
      {loading ? (
        <div className="space-y-4" role="status" aria-label={rp('loadingResults')}>
          <ListSkeleton items={4} hasAvatar={false} hasArrow={false} />
        </div>
      ) : filteredAndSortedItems.length > 0 ? (
        <>
          {viewMode === 'card' ? (
            filteredAndSortedItems.map((product, idx) => (
              <ProductCard
                key={product.id}
                product={product}
                enterIndex={idx}
                onClick={() => { void openProductDetail(product); }}
                onToggleFav={() => toggleFavorite(product.id)}
                isFav={favorites.has(product.id)}
                isSelected={selectedProducts.has(product.id)}
                onToggleSelect={() => toggleSelect(product.id)}
              />
            ))
          ) : (
            <DataTable
              columns={tableColumns}
              data={filteredAndSortedItems}
              pageSizeOptions={[20]}
            />
          )}

          {/* OFF 实时回退失败提示（本地结果仍在展示） */}
          {offError && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-warning/30 bg-warning/5 px-4 py-3 text-sm text-warning"
            >
              <Zap className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{rp('offUnavailable')}</span>
            </div>
          )}

          {/* 分页 */}
          {totalResults > 20 && (
            <Pagination
              page={currentPage}
              pageSize={20}
              total={totalResults}
              onPageChange={(page) => { setCurrentPage(page); handleSearch(page); }}
              className="mt-[var(--space-apple-md)]"
            />
          )}
        </>
      ) : error ? (
        <div className="text-center py-10">
          <div className="text-destructive">{rp('searchFailed')}: {error}</div>
          <Button
            variant="outline"
            size="sm"
            icon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={() => { setCurrentPage(1); handleSearch(1); }}
            className="mt-4"
          >
            {rp('retry')}
          </Button>
        </div>
      ) : query || selectedCategory ? (
        <div className="space-y-4">
          {/* 按 data_source / realtime / off_error 区分空结果文案 */}
          {realtime ? (
            <EmptyState
              title={rp('noRelevantTitle', { query })}
              description={rp('noRelevantDescription')}
            />
          ) : dataSource === 'postgresql_ilike_empty' && !realtime ? (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-info/30 bg-info/5 px-4 py-3 text-sm text-info"
            >
              <Zap className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{rp('emptyLocalGuide')}</span>
            </div>
          ) : dataSource.includes('api') || dataSource === 'empty' || dataSource === 'openfoodfacts_api' || dataSource === 'openfoodfacts_api_fallback' ? (
            <EmptyState title={rp('emptyApiTitle')} description={rp('emptyApiDescription')} />
          ) : (
            <EmptyState title={rp('noMatchTitle')} description={rp('noMatchDescription')} />
          )}

          {/* 热门搜索词引导：点击即搜索 */}
          <div className="flex flex-wrap items-center justify-center gap-2">
            <span className="text-xs text-muted-foreground">{rp('hotSearchesTitle')}:</span>
            {HOT_SEARCH_KEYS.map((key) => (
              <Button
                key={key}
                variant="outline"
                size="sm"
                onClick={() => {
                  const term = rp(key);
                  setQuery(term);
                  setCurrentPage(1);
                  handleSearch(1, term);
                }}
              >
                {rp(key)}
              </Button>
            ))}
          </div>
        </div>
      ) : (
        <EmptyState
          title={rp('initialTitle')}
          description={rp('initialDescription')}
        />
      )}

      {/* 详情弹窗 */}
      <RetailProductDetailDrawer
        open={detailVisible}
        product={selectedProduct}
        enriching={detailEnriching}
        enrichFailed={detailEnrichFailed}
        onClose={closeProductDetail}
        isFav={selectedProduct ? favorites.has(selectedProduct.id) : false}
        onToggleFav={selectedProduct ? () => toggleFavorite(selectedProduct.id) : undefined}
        isSelected={selectedProduct ? selectedProducts.has(selectedProduct.id) : false}
        onToggleSelect={selectedProduct ? () => toggleSelect(selectedProduct.id) : undefined}
      />
      {/* 产品对比弹窗 */}
      <RetailProductCompareModal
        visible={compareVisible}
        products={compareProducts}
        onClose={() => setCompareVisible(false)}
      />
    </div>
  );
};

export default RetailProductSearchPanel;
