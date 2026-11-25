/**
 * 市售产品搜索结果卡片（重设计版，从 RetailProductSearchPanel.tsx 抽取）
 *
 * 设计目标（apple-design + Emil Kowalski 设计工程）：
 * - 信息层级靠「字号 + 字重 + 间距 + 对比」建立，不靠堆徽章；每个元素挣得位置。
 * - 安全/风险信号最先被读到：过敏原/污染物 → 左侧警示描边 + 首位 destructive 徽章。
 * - 徽章洪水收敛：过敏原截断 +「+N」、添加剂 3 个 → 1 个「共 N 种」、分类/剂型去徽章化为 muted 文本。
 * - 比价上下文：净含量（规格）+ 每 100g 归一价 + 货币符号来自 currency 字段。
 * - 动效克制：<300ms、--ease-out、active:scale-[0.97]、无 scale(0) 起始、hover gate 在 @media(hover:hover)、
 *   transition（可中断）而非 keyframe；reduced-motion 由全局样式清零过渡。
 * - OFF 数据诚实：字段无值/空/Unknown 一律不渲染，绝不臆造或占位（无图仅 Package 图标占位，非数据）。
 */
import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge, Button, Tooltip } from '@/components/ui';
import { Star, Package, AlertTriangle, Sparkles, ClipboardList, Activity } from 'lucide-react';
import { StarRating } from './StarRating';
import type { RetailProductDetail } from '../../../../api/searchNew';
import {
  getOriginBadge,
  getEcoscoreColor,
  humanizeTag,
  formatCurrencySymbol,
  getSpec,
  getPer100gPrice,
  hasSafetySignal,
  formatDataQuality,
  getCardNutritionStats,
  getNutritionGrade,
  getNutritionGradeVariant,
  getNovaGroup,
  getGenericName,
  foldBadgesByCap,
  type BadgeSlot,
} from './cardHelpers';
import { localizeTag } from './allergenDict';

// 徽章截断上限（克制不洪水）：过敏原 / 污染物最多展示几枚，其余入「+N」与抽屉
const ALLERGEN_PREVIEW_COUNT = 2;
const CONTAMINANT_PREVIEW_COUNT = 1;
// 功效紧凑预览上限
const EFFECT_PREVIEW_COUNT = 3;

/** 营养摘要键 → i18n key（克制：只取 6 项最高价值宏量营养，完整表交抽屉） */
const NUTRITION_LABEL_KEYS: Record<string, string> = {
  'energy-kcal': 'nutritionEnergy',
  fat: 'nutritionFat',
  proteins: 'nutritionProtein',
  carbohydrates: 'nutritionCarbohydrates',
  sugars: 'nutritionSugars',
  salt: 'nutritionSalt',
};
function nutritionLabel(key: string): string {
  return NUTRITION_LABEL_KEYS[key] ?? key;
}

export const ProductCard: React.FC<{
  product: RetailProductDetail;
  onClick?: () => void;
  onToggleFav: () => void;
  isFav: boolean;
  isSelected: boolean;
  onToggleSelect: () => void;
  /** 列表中的序号：用于入场动画的短 stagger（超过 10 项后不再递增，避免长列表迟滞） */
  enterIndex?: number;
}> = ({ product, onClick, onToggleFav, isFav, isSelected, onToggleSelect, enterIndex = 0 }) => {
  const { t, i18n } = useTranslation();
  const rp = useCallback(
    (key: string, opts?: Record<string, unknown>) =>
      t(`pages.database.retailProduct.${key}`, opts),
    [t],
  );

  // 入场动画（对齐 MaterialCard）：挂载后按 stagger 短延迟置为 entered → CSS transition 淡入+上移。
  // 用 transition 而非 keyframe（可中断）；opacity 不拦截交互；reduced-motion 下被全局清零。
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    const delay = Math.min(enterIndex, 10) * 35;
    const timer = setTimeout(() => setEntered(true), delay);
    return () => clearTimeout(timer);
  }, [enterIndex]);

  // ── 数据派生（全部诚实判定，空/Unknown 不渲染对应元素）──
  const allergens = product.allergens_tags ?? [];
  const contaminants = product.contaminants ?? [];
  const additives = product.additives_tags ?? [];
  const effects = product.effects ?? [];

  const hasImage = (product.image_urls?.length ?? 0) > 0;
  // 安全信号（过敏原/污染物/痕迹任一）→ 左侧警示描边，让风险先于品牌/分类被读到。
  const safety = hasSafetySignal(allergens, contaminants, product.traces_tags);

  const extraAllergen = Math.max(0, allergens.length - ALLERGEN_PREVIEW_COUNT);
  const extraContaminant = Math.max(0, contaminants.length - CONTAMINANT_PREVIEW_COUNT);
  const extraEffect = Math.max(0, effects.length - EFFECT_PREVIEW_COUNT);

  const hasPrice = (product.price ?? 0) > 0;
  const currencySym = formatCurrencySymbol(product.currency);
  const spec = getSpec(product.package_size, product.weight_g, product.volume_ml);
  const per100g = getPer100gPrice(product.price, product.weight_g);
  const dqText = formatDataQuality(product.data_quality);
  const originInfo = getOriginBadge(product.data_origin, product.source);
  // 来源 tooltip：来源说明 +（若有）数据完整度，二者同属「数据可信」元信息，合并为一次渐进式披露。
  const originTooltip = originInfo ? (
    <span>
      {rp(originInfo.tooltipKey)}
      {dqText && (
        <>
          <br />
          {rp('dataQualityTooltip', { pct: dqText })}
        </>
      )}
    </span>
  ) : null;
  const hasRating = (product.avg_rating ?? 0) > 0;
  const reviewCount = product.review_count ?? 0;
  const monthlySales = Number(product.monthly_sales ?? 0);
  const brand = product.brand && product.brand !== 'Unknown' ? product.brand : '';

  // 营养/健康补全（源自 key_ingredients，全部 hasValue 守卫；无值不渲染、不臆造占位）
  const ki = (product.key_ingredients ?? null) as Record<string, unknown> | null;
  const nutritionStats = getCardNutritionStats(ki);
  const nutritionGrade = getNutritionGrade(ki);
  const novaGroup = getNovaGroup(ki);
  const genericName = getGenericName(ki);

  const favLabel = isFav ? rp('removeFavorite') : rp('addFavorite');
  const selectLabel = isSelected ? rp('deselect') : rp('selectCompare');

  // ── 徽章封顶（框架 C）：把全部候选徽章按信号优先级 P1→P4 排成 slots，
  //    交给纯函数 foldBadgesByCap 裁决「谁可见、谁折叠」，再用 id 映射回真实节点渲染。
  //    安全徽章（过敏原/污染物）标 safety → 永不折叠；低优先级（来源/可持续）超预算则折叠，
  //    折叠必诚实（hiddenLabels → 「+N」tooltip 列出被隐藏了什么，绝不静默丢信息）。
  const badgeEntries: { slot: BadgeSlot; node: React.ReactNode }[] = [];
  // P1 安全：过敏原（destructive + 首枚警示图标；截断 +「+N」，全部 safety 永不折叠）
  allergens.slice(0, ALLERGEN_PREVIEW_COUNT).forEach((a, i) => {
    badgeEntries.push({
      slot: { id: `allergen-${a}`, label: localizeTag(a, i18n.language), safety: true },
      node: (
        <Badge key={`allergen-${a}`} variant="destructive">
          {i === 0 && <AlertTriangle className="h-3 w-3 mr-1 inline-block shrink-0" />}
          {localizeTag(a, i18n.language)}
        </Badge>
      ),
    });
  });
  if (extraAllergen > 0) {
    badgeEntries.push({
      slot: { id: 'allergen-extra', label: `+${extraAllergen}`, safety: true },
      node: (
        <Badge key="allergen-extra" variant="destructive" title={rp('allergenMore', { count: extraAllergen })}>
          +{extraAllergen}
        </Badge>
      ),
    });
  }
  // P1 安全：污染物（真实危害，destructive；截断 +「+N」，safety 永不折叠）
  contaminants.slice(0, CONTAMINANT_PREVIEW_COUNT).forEach((c) => {
    badgeEntries.push({
      slot: { id: `contaminant-${c}`, label: localizeTag(c, i18n.language), safety: true },
      node: (
        <Badge key={`contaminant-${c}`} variant="destructive">{localizeTag(c, i18n.language)}</Badge>
      ),
    });
  });
  if (extraContaminant > 0) {
    badgeEntries.push({
      slot: { id: 'contaminant-extra', label: `+${extraContaminant}`, safety: true },
      node: (
        <Badge key="contaminant-extra" variant="destructive" title={rp('contaminantMore', { count: extraContaminant })}>
          +{extraContaminant}
        </Badge>
      ),
    });
  }
  // P2 健康：添加剂收敛为单一「共 N 种」徽章（不再逐个铺原始 OFF 码）
  if (additives.length > 0) {
    const label = rp('additivesCount', { count: additives.length });
    badgeEntries.push({
      slot: { id: 'additives', label },
      node: <Badge key="additives" variant="warning">{label}</Badge>,
    });
  }
  // P2 健康：Nutri-Score 营养等级（a-e 按等级配色）
  if (nutritionGrade) {
    const label = rp('nutritionGradeLabel', { grade: nutritionGrade.toUpperCase() });
    badgeEntries.push({
      slot: { id: 'nutrition-grade', label },
      node: (
        <Badge key="nutrition-grade" variant={getNutritionGradeVariant(nutritionGrade) as 'success' | 'warning' | 'destructive' | 'neutral'}>
          {label}
        </Badge>
      ),
    });
  }
  // P2 健康：NOVA 超加工分级（1-4，超加工预警先于来源/可持续被关注）
  if (novaGroup != null) {
    const label = `${rp('novaGroupLabel')} ${novaGroup}`;
    badgeEntries.push({
      slot: { id: 'nova', label },
      node: (
        <Tooltip key="nova" content={rp('novaGroupLabel')} position="top">
          <Badge variant="neutral">{label}</Badge>
        </Tooltip>
      ),
    });
  }
  // P3 数据可信度：来源徽章（realtime/cache/local）；数据完整度折叠进同一 tooltip 渐进披露
  if (originInfo) {
    const label = rp(originInfo.labelKey);
    badgeEntries.push({
      slot: { id: 'origin', label },
      node: (
        <Tooltip key="origin" content={originTooltip} position="top" className="max-w-xs">
          <Badge variant={originInfo.variant}>{label}</Badge>
        </Tooltip>
      ),
    });
  }
  // P4 可持续性：ecoscore（按等级配色；标签本地化）——最低优先级，超预算时最先折叠
  if (product.ecoscore_grade) {
    const label = rp('ecoBadge', { grade: product.ecoscore_grade.toUpperCase() });
    badgeEntries.push({
      slot: { id: 'eco', label },
      node: (
        <Badge key="eco" variant={getEcoscoreColor(product.ecoscore_grade) as 'success' | 'info' | 'primary' | 'warning' | 'neutral'}>
          {label}
        </Badge>
      ),
    });
  }

  const badgeFold = foldBadgesByCap(badgeEntries.map((e) => e.slot));
  const badgeNodeById = new Map(badgeEntries.map((e) => [e.slot.id, e.node] as const));

  return (
    <div
      className={[
        'card card-hover cursor-pointer mb-[var(--space-apple-sm)] p-[var(--space-apple-md)] rounded-[var(--radius-Apple-sm)] border border-border',
        'transition-[box-shadow,transform,opacity] duration-[var(--duration-normal)] ease-[var(--ease-out)]',
        entered ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2',
        // Emil：按压反馈统一 0.97（对齐金标准）；嵌入按钮同档，缩放可预期。
        'active:scale-[0.97]',
        // hover 阴影 gate 在 @media(hover:hover) 后：触屏点按不误触发；hover 用 --ease-standard（in-out）。
        '[@media(hover:hover)]:hover:shadow-[var(--shadow-md)] [@media(hover:hover)]:hover:ease-[var(--ease-standard)]',
        // 最高风险信号 → 左侧警示描边（安全信号优先被读到）。
        safety ? 'border-l-[3px] border-l-[var(--color-warning)]' : '',
      ].filter(Boolean).join(' ')}
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick?.(); } }}
    >
      <div className="flex justify-between items-start gap-3">
        {/* 左：多选框 + 缩略图 + 主体 */}
        <div className="flex-1 min-w-0 flex gap-3">
          {/* ① 真实多选控件（对齐 MaterialCard）。Space 切换勾选不冒泡误开详情。 */}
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

          {/* ② 方形缩略图（无图仅 Package 图标占位，非数据） */}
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

          {/* ③ 主体信息：框架 A 垂直节奏——三个语义块（身份/信号/预览），块内紧凑、块间统一。
              节奏刻度：块内同语义 2px（mb-0.5 / space-y-0.5）· 块间 6px（mt-1.5 / space-y-1.5）。 */}
          <div className="min-w-0 flex-1">
            {/* 身份块：品名(L1) + 品牌(L2 inline) + 通用品类名(L3) + 分类/剂型(L3)。
                块内 2px 紧凑（同一语义组），末行 mb-1.5 收束身份块 → 与信号块留 6px。 */}
            <div className="text-lg font-semibold mb-0.5 truncate">
              {product.product_name}
              {brand && (
                <span className="text-sm font-normal text-muted-foreground ml-2">{brand}</span>
              )}
            </div>
            {genericName && (
              <div className="text-xs text-muted-foreground mb-0.5 truncate">{genericName}</div>
            )}
            {/* 分类/剂型：从徽章降级为一行 muted 元文本（去徽章洪水，弱化身份描述） */}
            {(product.category || product.formulation_type) && (
              <div className="text-xs text-muted-foreground mb-1.5 truncate">
                {[product.category, product.formulation_type].filter(Boolean).join(' · ')}
              </div>
            )}

            {/* 信号块（框架 A+C）：徽章行。优先级排序 + 封顶 ≤7（安全徽章永不折叠），
                超出折叠低优先级并以「+N」+ tooltip 诚实披露。mt-1.5 与身份块留 6px。 */}
            <div className="flex flex-wrap gap-1.5 items-center mt-1.5">
              {badgeFold.visibleIds.map((id) => badgeNodeById.get(id))}
              {badgeFold.hiddenCount > 0 && (
                <Badge
                  variant="neutral"
                  title={badgeFold.hiddenLabels.join(' · ')}
                  aria-label={badgeFold.hiddenLabels.join(' · ')}
                >
                  +{badgeFold.hiddenCount}
                </Badge>
              )}
            </div>

            {/* 预览块（框架 A）：功效/配料/营养三段，space-y-1.5 让相邻段等距 6px，
                与上方信号块同刻度。仅在至少一段有值时渲染（无值不空占位，OFF 诚实）。 */}
            {(effects.length > 0 || product.full_ingredients || nutritionStats.length >= 2) && (
              <div className="space-y-1.5 mt-1.5">
                {/* 功效紧凑预览：图标 + 截断标签 +「+N」，line-clamp 防溢出（详情交抽屉） */}
                {effects.length > 0 && (
                  <div
                    className="flex items-center gap-1.5 flex-wrap text-xs text-muted-foreground line-clamp-2"
                    title={effects.join('；')}
                  >
                    <Sparkles className="h-3 w-3 shrink-0" />
                    {effects.slice(0, EFFECT_PREVIEW_COUNT).map((e) => (
                      <span
                        key={e}
                        className="inline-block max-w-full rounded-[var(--radius-sm)] bg-muted px-1.5 py-0.5 text-xs text-muted-foreground truncate align-middle"
                      >
                        {humanizeTag(e)}
                      </span>
                    ))}
                    {extraEffect > 0 && <span className="text-muted-foreground">+{extraEffect}</span>}
                  </div>
                )}

                {/* 配料（透明度信号，Earn its place）：单行 line-clamp，详情交抽屉 */}
                {product.full_ingredients && (
                  <div className="flex items-start gap-1.5 text-xs text-muted-foreground line-clamp-1">
                    <ClipboardList className="h-3 w-3 shrink-0 mt-0.5" />
                    <span className="truncate">{product.full_ingredients}</span>
                  </div>
                )}

                {/* 营养摘要（每 100g，最高价值健康信号）：紧凑单行 mini-stats，克制不铺完整表。
                    只在至少 2 项有值时上卡（单值成行不成「摘要」，诚实且省位置）；tabular-nums 对齐比价。
                    框架 B 字阶：L3 数值 text-xs / L4 微注解（标签·单位）text-[11px]，仅此处用 11px。 */}
                {nutritionStats.length >= 2 && (
                  <div className="flex items-center gap-x-2.5 gap-y-1 flex-wrap">
                    <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground/70 shrink-0">
                      <Activity className="h-3 w-3 shrink-0" aria-hidden="true" />
                      {rp('nutritionTitle', { per: rp('per100g') })}
                    </span>
                    <span className="flex items-center gap-x-2.5 gap-y-1 flex-wrap tabular-nums">
                      {nutritionStats.map((s) => (
                        <span key={s.key} className="inline-flex items-baseline gap-0.5 whitespace-nowrap">
                          <span className="text-[11px] text-muted-foreground/70">{nutritionLabel(s.key)}</span>
                          <span className="text-xs font-semibold text-foreground">
                            {s.value >= 100 ? Math.round(s.value) : Number(s.value.toFixed(1))}
                          </span>
                          <span className="text-[11px] text-muted-foreground/70">{rp(s.unit)}</span>
                        </span>
                      ))}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 右：价格 + 净含量比价上下文 + 评分/口碑 + 收藏（框架 D）。
            min-w 恒定预留列宽：有价/无价、有评分/无评分的卡片右列等宽，
            收藏按钮与价格跨卡片对齐（避免短卡片收藏钮左移造成的对齐抖动）。
            框架 A 节奏：价格→规格归一簇→口碑→收藏各段统一 mt-1.5（6px），不再 mt-0.5/mt-1 混用。 */}
        <div className="text-right shrink-0 min-w-[96px]">
          {/* 价格：中性商业信息 → text-foreground（非红），小符号/大数字价签 + 等宽数字；货币取自 currency 字段 */}
          {hasPrice && (
            <div className="tabular-nums leading-tight">
              <span className="text-sm text-muted-foreground mr-0.5">{currencySym}</span>
              <span className="text-lg font-semibold text-foreground">
                {Number(product.price).toFixed(2)}
              </span>
            </div>
          )}
          {/* 规格·归一簇：净含量 + 每 100g 归一价，同属「比价上下文」语义，
              紧贴价格（mt-1.5）让「多少钱」脱离「多少量」也有意义。 */}
          {spec && (
            <div className="text-xs text-muted-foreground tabular-nums mt-1.5">
              {rp('netWeight')} {spec.text}{spec.unitKey ? rp(spec.unitKey) : ''}
            </div>
          )}
          {per100g != null && (
            <div className="text-xs text-muted-foreground tabular-nums mt-1.5">
              {currencySym}{per100g.toFixed(2)} / {rp('per100g')}
            </div>
          )}
          {/* 口碑簇：评分星 + 评价数 + 月销（muted、tabular，元数据不压过品名）。
              与上方规格簇留 6px（mt-1.5）；簇内各行 space-y-0.5（2px 同语义组）。 */}
          {(hasRating || reviewCount > 0 || monthlySales > 0) && (
            <div className="mt-1.5 space-y-0.5">
              {hasRating && (
                <StarRating
                  value={product.avg_rating ?? 0}
                  size={12}
                  ariaLabel={rp('ratingOutOf5', { rating: Math.round((product.avg_rating ?? 0) * 10) / 10 })}
                />
              )}
              {reviewCount > 0 && (
                <div className="text-xs text-muted-foreground tabular-nums">
                  {rp('reviewCount', { count: reviewCount })}
                </div>
              )}
              {monthlySales > 0 && (
                <div className="text-xs text-muted-foreground tabular-nums">
                  {rp('monthlySales', { count: monthlySales })}
                </div>
              )}
            </div>
          )}
          {/* 收藏：统一 Star，真实 Button + ::before 命中区扩到 ≥44px；嵌套按压同档 0.97。
              mt-1.5 与上方各段同刻度；行容器 items-start → 收藏钮锚在右列底部、跨卡片对齐。 */}
          <Button
            variant={isFav ? 'warning' : 'ghost'}
            size="sm"
            icon={<Star className={`h-3.5 w-3.5 ${isFav ? 'fill-current' : ''}`} />}
            aria-label={favLabel}
            className="relative mt-1.5 h-7 text-xs before:content-[''] before:absolute before:-inset-2 active:scale-[0.97]"
            onClick={(e) => { e.stopPropagation(); onToggleFav(); }}
            onKeyDown={(e) => e.stopPropagation()}
          >
            {favLabel}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default ProductCard;