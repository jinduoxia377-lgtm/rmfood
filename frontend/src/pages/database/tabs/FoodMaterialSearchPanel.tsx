/**
 * 食品原料搜索面板
 *
 * 对标 Potion AI VFT 的 Raw Material Search 界面。
 * 集成到 DatabasePage 的新 Tab 中。
 *
 * 能力：
 * - 搜索 + 名称标准化 + 筛选
 * - 结果卡片 → 详情抽屉（FoodMaterialDetailDrawer）
 * - Pantry 收藏 / 取消收藏（乐观更新 + toast）
 * - 多选 + 批量配方合规检查（弹窗分组展示 violations/warnings/info）
 */
import React, { useState, useCallback, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import {
  Card,
  Button, Input,
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
  Badge,
  Accordion, AccordionItem, AccordionTrigger, AccordionContent,
  EmptyState,
  Pagination,
  Dialog, DialogContent, DialogHeader, DialogTitle,
  useToast,
} from '@/components/ui';
import {
  Search, Filter, List,
  ShieldCheck, Star, CheckSquare, X, AlertTriangle,
  Sparkles,
} from 'lucide-react';
import {
  searchFoodMaterials,
  listFoodMaterials,
  type FoodMaterialFilter,
  type FoodMaterialSearchResult,
  type FoodMaterialSearchResponse,
  type FormulaComplianceResult,
  type ComplianceViolation,
  normalizeName,
  checkMaterialCompliance,
  checkFormulaCompliance,
  extractApiErrorMessage,
  type NormalizeResult,
} from '../../../api/searchNew';
import { databaseApi } from '@/api/database';
import { logger } from '@/utils/safeLogger';
import FoodMaterialDetailDrawer from './FoodMaterialDetailDrawer';

interface FoodMaterialSearchPanelProps {
  className?: string;
}

type BadgeVariant = 'default' | 'success' | 'warning' | 'destructive' | 'info' | 'neutral';

/**
 * 数组字段空值防御（L-D1）：搜索 extra 里除 3 个安全概念（interactions/contraindications/
 * approved_regions，后端已强制 []）外的其它 list 字段（effects/aliases/active_ingredients/
 * image_urls/sales_channels…）DB 为 null 时仍会以 null 透传到卡片。凡 .map/.length/.join/.slice
 * 前一律经此归一，null/非数组退化成空数组，避免 TypeError 崩卡片；非空数据展示不变。
 */
const asArray = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

/**
 * 卡片统一展示模型 —— 把「搜索结果」与「浏览全部列表」两种来源归一到此，
 * 让 MaterialCard 复用同一渲染。score 仅搜索模式有值；浏览模式 undefined → 隐藏相关度。
 */
interface DisplayMaterial {
  id: number;
  nameCn: string;
  nameLatin?: string;
  category?: string;
  foodHomology?: boolean;
  toxicity?: string;
  effects: string[];
  description?: string;
  /** 相关度（0~1）。浏览模式无此值 → 不显示相关度块 */
  score?: number;
  similarity?: number;
}

/** 搜索结果 → 展示模型 */
function searchResultToDisplay(r: FoodMaterialSearchResult): DisplayMaterial {
  return {
    id: r.id,
    nameCn: (r.extra.name_cn as string | undefined) ?? r.name,
    nameLatin: r.extra.name_latin as string | undefined,
    category: r.extra.category as string | undefined,
    foodHomology: r.extra.food_homology as boolean | undefined,
    toxicity: r.extra.toxicity_class as string | undefined,
    effects: asArray<string>(r.extra.effects),
    description: r.extra.description as string | undefined,
    score: r.score,
    similarity: r.extra.similarity as number | undefined,
  };
}

/** 浏览列表项（FoodMaterial.to_dict()，扁平结构）→ 展示模型（无相关度） */
function listItemToDisplay(m: unknown): DisplayMaterial {
  const rec = (m && typeof m === 'object' ? m : {}) as Record<string, unknown>;
  return {
    id: typeof rec.id === 'number' ? rec.id : Number(rec.id),
    nameCn: (rec.name_cn as string | undefined) ?? (rec.name_en as string | undefined) ?? `原料 #${String(rec.id)}`,
    nameLatin: rec.name_latin as string | undefined,
    category: rec.category as string | undefined,
    foodHomology: rec.food_homology as boolean | undefined,
    toxicity: rec.toxicity_class as string | undefined,
    effects: asArray<string>(rec.effects),
    description: rec.description as string | undefined,
  };
}

/** 单条合规结果徽章配色 */
function severityVariant(severity: string | undefined): BadgeVariant {
  const s = (severity ?? '').toLowerCase();
  if (s.includes('critical') || s.includes('high') || s.includes('error') || s.includes('danger') || s.includes('violation')) {
    return 'destructive';
  }
  if (s.includes('warn') || s.includes('medium')) {
    return 'warning';
  }
  return 'info';
}

/** 卡片功效预览：最多展示几条 + 单条截断长度 */
const EFFECT_PREVIEW_COUNT = 3;
const EFFECT_LABEL_MAX = 18;

/**
 * 拆分单条功效的「核心名 + 证据限定语」。
 * 后端 effects 现为文献级长句，常带括号证据限定（如「抗氧化（体外）」）
 * 或末尾 [PMID x] 引用。卡片为浏览面，仅截取括号前的核心名做紧凑标签，
 * 证据限定语不塞进 chip（抽屉展示全量细节）；无括号时退回原串。
 * 纯展示层裁剪，不改动/编造功效内容。
 */
function splitEffectLabel(effect: string): { core: string; detail: string } {
  const parenIdx = effect.search(/[（(]/);
  const core = (parenIdx >= 0 ? effect.slice(0, parenIdx) : effect).trim();
  return { core, detail: effect.trim() };
}

/** 功效空态：诚实中性提示，不伪装为有功效 */
const EffectsEmptyHint: React.FC = () => (
  <div className="flex items-center gap-[var(--space-1)] text-xs text-muted-foreground mt-[var(--space-1_5)]">
    <Sparkles className="h-3 w-3 shrink-0" />
    <span>暂无功效记录（未录入或待审校）·点卡片看详情</span>
  </div>
);

/**
 * P1-5 卡片骨架屏：列表加载态用已知形状的占位卡替代居中 spinner。
 * 匹配真实卡片布局（勾选块 + 名称行 + 徽章行 + 功效/描述行）。每块用 .fm-skel 叠一层
 * start→mid→end 三档令牌渐变，动画只动 background-position（合成器友好，不触发 layout/paint
 * 布局），是真实的 shimmer 而非整块 pulse。base.css 现已定义 --skeleton-end，故三档齐全；
 * 暗色由 --skeleton-*-dark 覆盖自动生效，这里只引用浅色令牌名。全局 reduced-motion 下被清零。
 */
const CARD_SKELETON_COUNT = 4;

/**
 * P1-4：骨架屏 shimmer 样式只注入一次（由 CardSkeletonList 渲染，而非每个骨架卡各注入一遍）。
 * 时序/缓动与 FoodMaterialDetailDrawer 的 .fm-skeleton 完全对齐：1.4s var(--ease-out)，
 * start→mid→end→mid→start 三档令牌高光扫过，仅动画 background-position（合成器友好）。
 * 类名沿用 .fm-skel（不与抽屉的 .fm-skeleton 冲突），暗色由 --skeleton-*-dark 同名令牌自动覆盖。
 */
const CardSkeletonStyles: React.FC = () => (
  <style>{`
    @keyframes fm-skel-shimmer {
      from { background-position: 100% 0; }
      to { background-position: -100% 0; }
    }
    .fm-skel {
      background-image: linear-gradient(90deg,
        var(--skeleton-start) 0%,
        var(--skeleton-mid) 40%,
        var(--skeleton-end) 50%,
        var(--skeleton-mid) 60%,
        var(--skeleton-start) 100%);
      background-size: 200% 100%;
      background-repeat: no-repeat;
      animation: fm-skel-shimmer 1.4s var(--ease-out) infinite;
    }
    @media (prefers-reduced-motion: reduce) {
      .fm-skel { animation: none; background-position: 50% 0; }
    }
  `}</style>
);

const CardSkeleton: React.FC = () => (
  <div className="card mb-[var(--space-apple-sm)] p-[var(--space-apple-md)] rounded-[var(--radius-Apple-sm)] border border-border" aria-hidden="true">
    <div className="flex justify-between items-start gap-3">
      <div className="flex-1 min-w-0 flex gap-3">
        {/* 勾选块占位 */}
        <div className="fm-skel h-4 w-4 rounded-[var(--radius-sm)] shrink-0 mt-1 bg-[var(--skeleton-mid)]" />
        <div className="min-w-0 flex-1 space-y-2">
          {/* 名称行 */}
          <div className="fm-skel h-4 w-1/3 rounded-[var(--radius-sm)] bg-[var(--skeleton-start)]" />
          {/* 徽章行 */}
          <div className="flex gap-1.5">
            <div className="fm-skel h-4 w-16 rounded-[var(--radius-pill)] bg-[var(--skeleton-mid)]" />
            <div className="fm-skel h-4 w-20 rounded-[var(--radius-pill)] bg-[var(--skeleton-mid)]" />
          </div>
          {/* 功效行 */}
          <div className="fm-skel h-3 w-full rounded-[var(--radius-sm)] bg-[var(--skeleton-start)]" />
          {/* 描述行 */}
          <div className="fm-skel h-3 w-2/3 rounded-[var(--radius-sm)] bg-[var(--skeleton-start)]" />
        </div>
      </div>
      {/* 右侧相关度 + 收藏占位 */}
      <div className="w-16 space-y-2 shrink-0">
        <div className="fm-skel h-3 w-full rounded-[var(--radius-sm)] bg-[var(--skeleton-start)]" />
        <div className="fm-skel h-8 w-full rounded-[var(--radius-Apple-sm)] bg-[var(--skeleton-mid)]" />
      </div>
    </div>
  </div>
);
const CardSkeletonList: React.FC<{ count?: number }> = ({ count = CARD_SKELETON_COUNT }) => {
  const { t } = useTranslation();
  return (
    <div role="status" aria-label={t('common.loading')}>
      {/* P1-4：shimmer 样式整表只注入一次，避免 .map 内每张骨架卡重复注入 <style> */}
      <CardSkeletonStyles />
      {Array.from({ length: count }).map((_, i) => (
        <CardSkeleton key={i} />
      ))}
    </div>
  );
};

/**
 * 食品原料搜索结果卡片
 */
const MaterialCard: React.FC<{
  material: DisplayMaterial;
  selected: boolean;
  onToggleSelect: (id: number) => void;
  onOpenDetail: (id: number) => void;
  isFavorited: boolean;
  onToggleFavorite: (id: number) => void;
  favoriteLoading: boolean;
  /** 列表中的序号：用于入场动画的短 stagger（超过 10 项后不再递增，避免长列表迟滞） */
  enterIndex?: number;
}> = ({ material, selected, onToggleSelect, onOpenDetail, isFavorited, onToggleFavorite, favoriteLoading, enterIndex = 0 }) => {
  const [complianceChecked, setComplianceChecked] = useState(false);
  const [compliancePassed, setCompliancePassed] = useState<boolean | null>(null);

  // 入场动画（P1-4b）：挂载后按 stagger 短延迟置为 entered → CSS transition 淡入+上移。
  // 用 transition 而非 keyframe（可中断、reduced-motion 下被全局清零）。非阻塞：opacity 不拦截交互。
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    const delay = Math.min(enterIndex, 10) * 35;
    const t = setTimeout(() => setEntered(true), delay);
    return () => clearTimeout(t);
  }, [enterIndex]);

  const handleCheckCompliance = useCallback(async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const resp = await checkMaterialCompliance(material.id);
      const r = resp as unknown as { passed?: boolean };
      setCompliancePassed(r?.passed ?? null);
      setComplianceChecked(true);
    } catch {
      // 检查失败/无数据 → 显式中性「待评估」，不误导为不合规
      setCompliancePassed(null);
      setComplianceChecked(true);
    }
  }, [material.id]);

  // 毒性徽章诚实化：「无毒」多为历史导入的默认值（非真实毒性评估），渲染为中性灰，
  // 不再伪装成绿色「安全通过」；「小毒」「有毒」是真实评估，保留 warning 警示色。
  const isDefaultNonToxic = material.toxicity === '无毒';
  const toxicityColor: BadgeVariant = isDefaultNonToxic ? 'neutral' : 'warning';
  // P1-1b：真实毒性（小毒/有毒）是食品卡片最高风险信号 → 卡片左侧加警示色描边，
  // 让安全信号先于分类/药食同源被读到；默认值「无毒(未评估)」不加描边（中性、不夸大）。
  const hasRealToxicity = Boolean(material.toxicity) && !isDefaultNonToxic;
  const hasRelevance = material.score !== undefined;

  // 功效预览：取前 N 条核心名做紧凑标签，证据限定语留在 title（抽屉看全量），
  // 超出 N 条以「+N」指示，详情交给抽屉。纯展示层裁剪，不改动数据。
  const effects = asArray<string>(material.effects);
  const effectCount = effects.length;
  const effectPreview = effects.slice(0, EFFECT_PREVIEW_COUNT).map((e) => {
    const { core, detail } = splitEffectLabel(e);
    const truncated = core.length > EFFECT_LABEL_MAX ? `${core.slice(0, EFFECT_LABEL_MAX)}…` : core;
    return { key: e, label: truncated || e, full: detail };
  });
  const extraEffectCount = Math.max(0, effectCount - EFFECT_PREVIEW_COUNT);

  return (
    <div
      className={[
        'card card-hover cursor-pointer mb-[var(--space-apple-sm)] p-[var(--space-apple-md)] rounded-[var(--radius-Apple-sm)] border border-border',
        // P1-4b 入场：opacity/translate 过渡（stagger 见 entered）；P1-4c 按压反馈 active:scale。
        // 统一 transition 覆盖 box-shadow/transform/opacity。入场收尾用 --ease-out（Emil：入场收尾干脆）；
        // hover 阴影半段 gate 在 @media(hover:hover) 后面，避免触屏点按误触发 hover 阴影。
        'transition-[box-shadow,transform,opacity] duration-[var(--duration-normal)] ease-[var(--ease-out)]',
        entered ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2',
        'active:scale-[0.97]',
        // hover 阴影 gate 在 @media(hover:hover) 后：触屏点按不误触发 hover 阴影；
        // hover 状态保留 --ease-standard（in-out），与入场 --ease-out 区分。
        '[@media(hover:hover)]:hover:shadow-[var(--shadow-md)] [@media(hover:hover)]:hover:ease-[var(--ease-standard)]',
        // P1-1b 真实毒性：左侧警示描边
        hasRealToxicity ? 'border-l-[3px] border-l-[var(--color-warning)]' : '',
      ].filter(Boolean).join(' ')}
      onClick={() => onOpenDetail(material.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenDetail(material.id); } }}
    >
      <div className="flex justify-between items-start gap-3">
        {/* 多选框 + 主体 */}
        <div className="flex-1 min-w-0 flex gap-3">
          <label
            className="flex items-center justify-center cursor-pointer shrink-0 min-h-[44px] min-w-[44px]"
            onClick={(e) => e.stopPropagation()}
            aria-label={`选择 ${material.nameCn}`}
          >
            <input
              type="checkbox"
              className="h-4 w-4 accent-primary cursor-pointer"
              checked={selected}
              onChange={() => onToggleSelect(material.id)}
              // 键盘可达性（WCAG 2.1.1）：卡片整体是 role="button"，Enter/Space 会冒泡到卡片
              // 的 onKeyDown 开抽屉并 preventDefault，吞掉勾选框自身的激活。这里拦截 keydown
              // 不再冒泡，让 Space 正常切换勾选、不误开抽屉（click 的 stopPropagation 在 label 上）。
              onKeyDown={(e) => e.stopPropagation()}
            />
          </label>
          <div className="min-w-0 flex-1">
            <div className="text-lg font-bold mb-1 truncate">
              {material.nameCn}
              {material.nameLatin && (
                <span className="text-xs font-mono italic text-muted-foreground ml-2">
                  ({material.nameLatin})
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {/* P1-1b：毒性/安全徽章提升为第一信号（在分类、药食同源之前渲染）；
                  真实毒性附警示图标，默认值「无毒(未评估)」保持中性无图标。 */}
              {material.toxicity && (
                <Badge
                  variant={toxicityColor}
                  title={isDefaultNonToxic ? '默认值·未经毒性评估（历史导入默认，非毒性评估结论）' : undefined}
                  className={hasRealToxicity ? 'font-medium' : undefined}
                >
                  {/* 诚实化（M2）：卡片浏览面不再只显示裸「无毒」——历史导入默认值易被
                      误读为「已评估无毒」，对不悬停/触屏用户尤其如此。内联「未评估」限定，
                      与抽屉的「无毒（默认值·未评估）」口径一致，但保持卡片紧凑。 */}
                  {hasRealToxicity && <AlertTriangle className="h-3 w-3 mr-1 inline-block shrink-0" />}
                  {isDefaultNonToxic ? '无毒（未评估）' : material.toxicity}
                </Badge>
              )}
              {material.category && <Badge variant="info">{material.category}</Badge>}
              {material.foodHomology === true && <Badge variant="success">药食同源</Badge>}
            </div>
            {/* 功效预览：紧凑标签 + 截断 + 「+N」，证据限定语入 title；详情交抽屉 */}
            {effectCount > 0 ? (
              <div
                className="flex items-center gap-1.5 flex-wrap mt-1.5 text-xs text-muted-foreground line-clamp-2"
                title={asArray<string>(material.effects).join('；')}
              >
                <Sparkles className="h-3 w-3 shrink-0" />
                <span className="shrink-0">功效:</span>
                {effectPreview.map((e) => (
                  <span
                    key={e.key}
                    title={e.full}
                    className="inline-block max-w-full rounded-[var(--radius-sm)] bg-muted px-1.5 py-0.5 text-xs text-muted-foreground truncate align-middle"
                  >
                    {e.label}
                  </span>
                ))}
                {extraEffectCount > 0 && (
                  <span className="text-muted-foreground">+{extraEffectCount}</span>
                )}
              </div>
            ) : (
              <EffectsEmptyHint />
            )}
            {material.description && (
              // P1-6：只靠 line-clamp-2 做省略（CSS ellipsis），移除 JS substring 截断，
              // 避免「......」与切断词组；null 已由上面的 && 守卫。
              <div className="text-xs text-muted-foreground mt-2 line-clamp-2">
                {material.description}
              </div>
            )}
          </div>
        </div>
        {/* P2：minWidth 由内联样式改为 Tailwind，且仅在确有相关度时预留列宽（浏览模式不预留） */}
        <div className={`text-right ml-4 shrink-0 ${hasRelevance ? 'min-w-[80px]' : ''}`}>
          {hasRelevance && (
            <>
              <div className="text-xs text-muted-foreground">相关度</div>
              {/* B1：相关度是元数据，14px/500 + tabular-nums（% 数字不抖），不再压过原料名 */}
              <div className="text-sm font-mono font-medium text-muted-foreground tabular-nums">
                {((material.score ?? 0) * 100).toFixed(1)}%
              </div>
              {material.similarity !== undefined && (
                <div className="text-xs text-muted-foreground mt-1">
                  语义: <span className="font-mono">{(material.similarity * 100).toFixed(1)}%</span>
                </div>
              )}
            </>
          )}
          {/* 收藏按钮 */}
          <Button
            variant={isFavorited ? 'warning' : 'outline'}
            size="sm"
            icon={<Star className={`h-3.5 w-3.5 ${isFavorited ? 'fill-current' : ''}`} />}
            loading={favoriteLoading}
            aria-pressed={isFavorited}
            // P1-3：视觉保持 h-7 紧凑，用 ::before 透明命中区（-inset-2）扩到 ≥44px。
            // B3：嵌套按压统一到卡片同档 active:scale-[0.97]（cn/twMerge 覆盖 Button 基类的 active:scale-95），
            // 让嵌套可按压元素共享一个可预期的缩放幅度；星标本体不重复加 scale。
            className={`relative h-7 text-xs before:content-[''] before:absolute before:-inset-2 active:scale-[0.97] ${hasRelevance ? 'mt-2' : ''}`}
            onClick={(e) => { e.stopPropagation(); onToggleFavorite(material.id); }}
            // 拦截 keydown 不冒泡到卡片 role="button"：Enter/Space 在此按钮上触发收藏本身，
            // 而不是冒泡开抽屉（卡片级 preventDefault 会吞掉按钮激活）。原生 button 的
            // Enter/Space click 仍正常触发 onClick。
            onKeyDown={(e) => e.stopPropagation()}
          >
            {isFavorited ? '已收藏' : '收藏'}
          </Button>
        </div>
      </div>
      {/* 合规检查（单条） */}
      {!complianceChecked ? (
        <Button
          variant="ghost"
          size="sm"
          icon={<ShieldCheck className="h-3.5 w-3.5" />}
          onClick={handleCheckCompliance}
          // 同上：拦截 keydown 冒泡，Enter/Space 触发合规检查而非冒泡开抽屉。
          onKeyDown={(e) => e.stopPropagation()}
          // P1-3：::before 透明命中区把 h-7 扩到 ≥44px，视觉保持紧凑。
          className="relative mt-2 h-7 text-xs before:content-[''] before:absolute before:-inset-2"
        >
          合规检查
        </Button>
      ) : (
        <Badge
          variant={compliancePassed === null ? 'neutral' : compliancePassed ? 'success' : 'destructive'}
          className="mt-2"
        >
          {compliancePassed === null ? '待评估·数据不足' : compliancePassed ? '合规' : '不合规'}
        </Badge>
      )}
    </div>
  );
};

/**
 * 批量合规结果分组渲染
 */
const ComplianceGroup: React.FC<{
  title: string;
  variant: BadgeVariant;
  items: ComplianceViolation[];
}> = ({ title, variant, items }) => {
  if (items.length === 0) return null;
  return (
    <div className="mb-[var(--space-apple-md)]">
      <div className="flex items-center gap-2 mb-2">
        <Badge variant={variant}>{title}</Badge>
        <span className="text-xs text-muted-foreground">{items.length} 条</span>
      </div>
      <div className="space-y-2">
        {items.map((item, idx) => (
          <div
            key={`${item.code ?? 'c'}-${idx}`}
            className="rounded-[var(--radius-Apple-sm)] border border-border p-[var(--space-apple-sm)] bg-background"
          >
            <div className="flex items-start gap-2">
              <Badge variant={severityVariant(item.severity)} className="shrink-0">
                {item.code ?? item.severity ?? '提示'}
              </Badge>
              <span className="text-sm break-words">{item.message ?? '—'}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

/**
 * 食品原料搜索面板主组件
 */
const FoodMaterialSearchPanel: React.FC<FoodMaterialSearchPanelProps> = ({ className }) => {
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<FoodMaterialSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  // P0-1：搜索失败必须区别于「无结果」。此 state 承载可读错误信息，非 null 时渲染错误态
  // 而非「未找到匹配的原料」（后者是「请求成功但 0 命中」的真实声明）。
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchTime, setSearchTime] = useState(0);
  const [filters, setFilters] = useState<Partial<FoodMaterialFilter>>({});
  const [currentPage, setCurrentPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [searchModes] = useState({ bm25: 0.4, vector: 0.3, rule: 0.3 });
  const [normalized, setNormalized] = useState<NormalizeResult | null>(null);

  // ── 详情抽屉 ──
  const [detailId, setDetailId] = useState<number | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);

  // ── Pantry 收藏（本地 Set + 乐观更新）──
  const [favoriteIds, setFavoriteIds] = useState<Set<number>>(new Set());
  const [favoriteLoadingId, setFavoriteLoadingId] = useState<number | null>(null);

  // ── 多选 + 批量合规 ──
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [batchLoading, setBatchLoading] = useState(false);
  const [batchResult, setBatchResult] = useState<FormulaComplianceResult | null>(null);
  const [batchModalOpen, setBatchModalOpen] = useState(false);

  // P1-4a：批量浮条入场/退场动画（translate-y + opacity）。用 mounted/shown 两态 +
  // CSS transition（可中断、reduced-motion 下被清零），退场更快（~150ms）后再卸载。
  const [batchMounted, setBatchMounted] = useState(false);
  const [batchShown, setBatchShown] = useState(false);
  useEffect(() => {
    if (selectedIds.size > 0) {
      setBatchMounted(true);
      const raf = requestAnimationFrame(() => setBatchShown(true));
      return () => cancelAnimationFrame(raf);
    }
    setBatchShown(false);
    const t = setTimeout(() => setBatchMounted(false), 150);
    return () => clearTimeout(t);
  }, [selectedIds.size]);

  // 初次加载已收藏列表
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const pantry = await databaseApi.getPantry('food_material');
        if (cancelled) return;
        const items = (pantry?.items ?? []) as Array<{ type?: string; data?: { id?: number } }>;
        const ids = new Set<number>();
        for (const it of items) {
          if (it?.type === 'food_material' && typeof it?.data?.id === 'number') {
            ids.add(it.data.id);
          }
        }
        setFavoriteIds(ids);
      } catch (err) {
        logger.error('[FoodMaterial] 加载收藏列表失败:', err);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // ── 浏览全部模式（默认）──
  const [mode, setMode] = useState<'browse' | 'search'>('browse');
  const [browseCategory, setBrowseCategory] = useState<string>('all');
  const [browseHomology, setBrowseHomology] = useState<string>('all'); // all | true | false
  const [browsePage, setBrowsePage] = useState(1);
  const BROWSE_PER_PAGE = 50;
  // 后端 list 端点 limit 上限 200；当前 128 条（含 106 药食同源）一次可全量返回。
  // 一次取全量后做客户端筛选 + 分页：分类下拉用真实数据 distinct 得到，总数 = 筛选后长度，
  // 用户明确看到「共 128 条」，不会再误以为「只有 40 条」。
  const BROWSE_FETCH_LIMIT = 200;

  // 全量目录（真实后端数据，不伪造）；react-query 承载加载态，避免 setState-in-effect
  const {
    data: browseRaw,
    isLoading: browseLoading,
    error: browseError,
    refetch: browseRefetch,
  } = useQuery<unknown[], Error>({
    queryKey: ['foodMaterialsBrowse'],
    queryFn: () => listFoodMaterials({ limit: BROWSE_FETCH_LIMIT, offset: 0 }),
  });

  const browseAll = useMemo<DisplayMaterial[]>(
    () => (Array.isArray(browseRaw) ? browseRaw : []).map(listItemToDisplay),
    [browseRaw],
  );

  // 分类下拉选项：从真实数据 distinct（不硬编码、不伪造）
  const browseCategories = useMemo(() => {
    const set = new Set<string>();
    for (const m of browseAll) {
      if (m.category) set.add(m.category);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'zh'));
  }, [browseAll]);

  // 客户端筛选
  const browseFiltered = useMemo(() => browseAll.filter((m) => {
    if (browseCategory !== 'all' && m.category !== browseCategory) return false;
    if (browseHomology === 'true' && m.foodHomology !== true) return false;
    if (browseHomology === 'false' && m.foodHomology !== false) return false;
    return true;
  }), [browseAll, browseCategory, browseHomology]);

  const browseTotal = browseFiltered.length;
  const browsePageCount = Math.max(1, Math.ceil(browseTotal / BROWSE_PER_PAGE));
  const browsePageItems = browseFiltered.slice((browsePage - 1) * BROWSE_PER_PAGE, browsePage * BROWSE_PER_PAGE);

  const enterBrowseMode = useCallback(() => {
    setMode('browse');
    setQuery('');
    setResults([]);
    setNormalized(null);
    setTotal(0);
    setSelectedIds(new Set());
    setBrowsePage(1);
  }, []);

  // 执行搜索
  const handleSearch = useCallback(async (page = 1) => {
    if (!query.trim()) return;
    setMode('search');
    setLoading(true);
    setSearchError(null); // P0-1：每次新搜索先清掉上一次的错误
    try {
      // 名称标准化
      const normResult = await normalizeName(query.trim());
      setNormalized(normResult);

      const response: FoodMaterialSearchResponse = await searchFoodMaterials({
        query: normResult.canonical,
        filters: { ...filters, ...normResult },
        page,
        per_page: 20,
        search_modes: searchModes,
      });
      setResults(response.results);
      setTotal(response.total);
      setSearchTime(response.search_time_ms);
      setCurrentPage(page);
      // 换页/换词时清空多选，避免误操作不可见项
      setSelectedIds(new Set());
    } catch (err) {
      // P0-1：失败时置可读错误并清空结果，让 UI 渲染错误态（含重试），
      // 而不是误渲染成「未找到匹配的原料」（那是成功 0 命中才有的诚实声明）。
      logger.error('搜索失败:', err);
      setSearchError(extractApiErrorMessage(err, '搜索失败，请稍后重试'));
      setResults([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [query, filters, searchModes]);

  // ── 多选 ──
  const toggleSelect = useCallback((id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  const clearSelection = useCallback(() => setSelectedIds(new Set()), []);

  // ── 详情抽屉 ──
  const openDetail = useCallback((id: number) => {
    setDetailId(id);
    setDetailOpen(true);
  }, []);
  const closeDetail = useCallback(() => setDetailOpen(false), []);

  // ── 收藏 / 取消收藏（乐观更新）──
  const toggleFavorite = useCallback(async (id: number) => {
    const wasFavorited = favoriteIds.has(id);
    // 乐观更新
    setFavoriteIds((prev) => {
      const next = new Set(prev);
      if (wasFavorited) next.delete(id); else next.add(id);
      return next;
    });
    setFavoriteLoadingId(id);
    try {
      if (wasFavorited) {
        await databaseApi.removeFromPantryFoodMaterial(id);
        toast.success('已取消收藏');
      } else {
        await databaseApi.addToPantryFoodMaterial(id);
        toast.success('已加入收藏');
      }
    } catch (err) {
      // 回滚
      setFavoriteIds((prev) => {
        const next = new Set(prev);
        if (wasFavorited) next.add(id); else next.delete(id);
        return next;
      });
      toast.error(
        extractApiErrorMessage(err, wasFavorited ? '取消收藏失败' : '收藏失败')
      );
      logger.error('[FoodMaterial] 收藏操作失败:', err);
    } finally {
      setFavoriteLoadingId(null);
    }
  }, [favoriteIds, toast]);

  // ── 批量合规检查 ──
  const selectedArray = useMemo(() => Array.from(selectedIds), [selectedIds]);

  const runBatchCompliance = useCallback(async () => {
    if (selectedArray.length === 0) return;
    setBatchLoading(true);
    try {
      const result = await checkFormulaCompliance(selectedArray);
      setBatchResult(result ?? {});
      setBatchModalOpen(true);
    } catch (err) {
      toast.error(extractApiErrorMessage(err, '批量合规检查失败'));
      logger.error('[FoodMaterial] 批量合规检查失败:', err);
    } finally {
      setBatchLoading(false);
    }
  }, [selectedArray, toast]);

  const batchGroups: Array<{ key: string; title: string; variant: BadgeVariant; items: ComplianceViolation[] }> = useMemo(() => [
    { key: 'violations', title: '配伍禁忌 Violations', variant: 'destructive', items: batchResult?.violations ?? [] },
    { key: 'warnings', title: '警告 Warnings', variant: 'warning', items: batchResult?.warnings ?? [] },
    { key: 'info', title: '提示 Info', variant: 'info', items: batchResult?.info ?? [] },
  ], [batchResult]);

  const batchHasAny = batchGroups.some((g) => g.items.length > 0);

  return (
    <div className={className}>
      {/* 搜索栏 */}
      <Card className="mb-[var(--space-apple-md)]">
        <div className="flex flex-col gap-4">
          {/* 搜索输入行 */}
          <div className="flex gap-2">
            <Input
              placeholder="搜索食品原料 (如: 黄芪、胶原蛋白肽)... "
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleSearch(); }}
              prefix={<Search className="h-4 w-4 text-muted-foreground" />}
              className="flex-1"
            />
            <Button
              variant="primary"
              size="lg"
              icon={<Search className="h-4 w-4" />}
              loading={loading}
              onClick={() => handleSearch()}
            >
              搜索
            </Button>
            <Button
              variant={mode === 'browse' ? 'secondary' : 'outline'}
              size="lg"
              icon={<List className="h-4 w-4" />}
              onClick={enterBrowseMode}
            >
              浏览全部
            </Button>
          </div>

          {/* 模式提示 */}
          <div className="text-xs text-muted-foreground">
            {mode === 'browse'
              ? '当前：浏览全部目录（默认）。可按分类 / 药食同源筛选，点击卡片查看详情。'
              : '当前：搜索结果。点击「浏览全部」可回到完整目录。'}
          </div>

          {/* 名称标准化提示 */}
          {normalized && normalized.canonical !== normalized.original && (
            <Badge variant="info" className="self-start">
              已标准化: {normalized.original} → {normalized.canonical}
              {normalized.aliases_found.length > 0 && (
                <span className="ml-2 opacity-70">
                  ({normalized.aliases_found.length} 个别名)
                </span>
              )}
            </Badge>
          )}

          {/* 筛选器 (Accordion 替代 Collapse) */}
          <Accordion type="single" collapsible>
            <AccordionItem value="filters">
              <AccordionTrigger>筛选条件</AccordionTrigger>
              <AccordionContent>
                <div className="flex flex-wrap gap-2">
                  <Select
                    value={filters.category}
                    onValueChange={(v: string) => setFilters((f) => ({ ...f, category: v }))}
                    placeholder="分类"
                  >
                    <SelectTrigger className="min-w-[150px] flex-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="中药材">中药材</SelectItem>
                      <SelectItem value="食品添加剂">食品添加剂</SelectItem>
                      <SelectItem value="普通食品">普通食品</SelectItem>
                      <SelectItem value="保健食品">保健食品</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select
                    value={filters.toxicity_class}
                    onValueChange={(v: string) => setFilters((f) => ({ ...f, toxicity_class: v }))}
                    placeholder="毒性等级"
                  >
                    <SelectTrigger className="min-w-[120px] flex-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="无毒">无毒</SelectItem>
                      <SelectItem value="小毒">小毒</SelectItem>
                      <SelectItem value="有毒">有毒</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select
                    value={filters.food_homology != null ? String(filters.food_homology) : undefined}
                    onValueChange={(v: string) => setFilters((f) => ({ ...f, food_homology: v === 'true' }))}
                    placeholder="药食同源"
                  >
                    <SelectTrigger className="min-w-[120px] flex-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="true">是</SelectItem>
                      <SelectItem value="false">否</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button
                    variant="outline"
                    size="sm"
                    icon={<Filter className="h-3.5 w-3.5" />}
                    onClick={() => setFilters({})}
                  >
                    重置筛选
                  </Button>
                </div>
              </AccordionContent>
            </AccordionItem>
          </Accordion>

          {/* 搜索模式权重 */}
          <div className="text-xs text-muted-foreground">
            搜索模式: BM25: {searchModes.bm25} | 向量: {searchModes.vector} | 规则: {searchModes.rule}
          </div>
        </div>
      </Card>

      {/* ── 浏览全部模式 ── */}
      {mode === 'browse' ? (
        <>
          {/* 浏览筛选：分类 + 药食同源（客户端筛选，全量已加载） */}
          <div className="flex flex-wrap items-center gap-2 mb-[var(--space-apple-sm)]">
            <Select
              value={browseCategory}
              onValueChange={(v: string) => { setBrowseCategory(v); setBrowsePage(1); }}
            >
              <SelectTrigger className="min-w-[160px] flex-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部分类</SelectItem>
                {browseCategories.map((c) => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={browseHomology}
              onValueChange={(v: string) => { setBrowseHomology(v); setBrowsePage(1); }}
            >
              <SelectTrigger className="min-w-[150px] flex-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部原料</SelectItem>
                <SelectItem value="true">药食同源</SelectItem>
                <SelectItem value="false">非药食同源</SelectItem>
              </SelectContent>
            </Select>
            <span className="text-sm text-muted-foreground">
              共 <b className="text-foreground">{browseTotal}</b> 条原料
              {browseCategory !== 'all' || browseHomology !== 'all' ? '（已筛选）' : ''}
            </span>
          </div>

          {browseLoading ? (
            // P1-5：列表加载态用卡片骨架屏替代居中 spinner
            <CardSkeletonList count={CARD_SKELETON_COUNT} />
          ) : browseError ? (
            // P1-2a：浏览错误态补「重试」主按钮（react-query refetch）
            <EmptyState
              variant="error"
              title="目录加载失败"
              description={extractApiErrorMessage(browseError, '请稍后重试')}
              action={
                <Button variant="primary" size="md" icon={<ShieldCheck className="h-4 w-4" />} onClick={() => browseRefetch()}>
                  重试
                </Button>
              }
            />
          ) : browsePageItems.length === 0 ? (
            // P1-2b：筛选无结果的死胡同补「重置筛选」主按钮
            <EmptyState
              title="该筛选下暂无原料"
              description="请调整分类或药食同源筛选条件"
              action={
                <Button variant="primary" size="md" onClick={() => { setBrowseCategory('all'); setBrowseHomology('all'); setBrowsePage(1); }}>
                  重置筛选
                </Button>
              }
            />
          ) : (
            <>
              <div className="mb-[var(--space-apple-sm)] text-xs text-muted-foreground">
                共 {browseTotal} 条 · 第 {browsePage}/{browsePageCount} 页 · 每页 {BROWSE_PER_PAGE} 条 · 点击卡片查看详情 · 勾选可批量合规检查
              </div>
              {browsePageItems.map((material, idx) => (
                <MaterialCard
                  key={material.id}
                  material={material}
                  selected={selectedIds.has(material.id)}
                  onToggleSelect={toggleSelect}
                  onOpenDetail={openDetail}
                  isFavorited={favoriteIds.has(material.id)}
                  onToggleFavorite={toggleFavorite}
                  favoriteLoading={favoriteLoadingId === material.id}
                  enterIndex={idx}
                />
              ))}
              {browsePageCount > 1 && (
                <Pagination
                  page={browsePage}
                  pageSize={BROWSE_PER_PAGE}
                  total={browseTotal}
                  onPageChange={(page) => setBrowsePage(page)}
                  className="mt-[var(--space-apple-md)]"
                />
              )}
            </>
          )}
        </>
      ) : (
        /* ── 搜索结果模式 ── */
        loading ? (
          // P1-5：搜索加载态用卡片骨架屏；小 spinner 仅保留在提交按钮的 loading 态
          <CardSkeletonList count={CARD_SKELETON_COUNT} />
        ) : searchError ? (
          // P0-1：搜索失败 ≠ 无结果。渲染错误态 + 重试，不再误报「未找到匹配的原料」
          <EmptyState
            variant="error"
            title="搜索失败"
            description={searchError}
            action={
              <Button variant="primary" size="md" icon={<Search className="h-4 w-4" />} onClick={() => handleSearch(currentPage)}>
                重试
              </Button>
            }
          />
        ) : results.length > 0 ? (
          <>
            <div className="mb-[var(--space-apple-sm)] text-xs text-muted-foreground">
              找到 {total} 条结果，耗时 {searchTime.toFixed(1)}ms · 点击卡片查看详情 · 勾选可批量合规检查
            </div>
            {results.map((result, idx) => (
              <MaterialCard
                key={result.id}
                material={searchResultToDisplay(result)}
                selected={selectedIds.has(result.id)}
                onToggleSelect={toggleSelect}
                onOpenDetail={openDetail}
                isFavorited={favoriteIds.has(result.id)}
                onToggleFavorite={toggleFavorite}
                favoriteLoading={favoriteLoadingId === result.id}
                enterIndex={idx}
              />
            ))}
            {total > 20 && (
              <Pagination
                page={currentPage}
                pageSize={20}
                total={total}
                onPageChange={(page) => {
                  setCurrentPage(page);
                  handleSearch(page);
                }}
                className="mt-[var(--space-apple-md)]"
              />
            )}
          </>
        ) : query ? (
          // 成功但 0 命中 → 才是真正的「未找到」。补「清空筛选并重搜」动作，避免死胡同（P1-2b）
          <EmptyState
            title="未找到匹配的原料"
            description="请尝试更换关键词或调整筛选条件"
            action={
              <Button variant="primary" size="md" icon={<Filter className="h-4 w-4" />} onClick={() => { setFilters({}); handleSearch(1); }}>
                清空筛选并重搜
              </Button>
            }
          />
        ) : (
          <EmptyState
            title="请输入关键词开始搜索"
            description="支持按名称、分类、药食同源属性搜索食品原料"
          />
        )
      )}

      {/* 批量操作浮条 —— P1-4a：mounted/shown 两态驱动入场(200ms --ease-out)/退场(150ms)过渡 */}
      {batchMounted && (
        <div
          className={[
            'fixed bottom-6 left-1/2 -translate-x-1/2 z-[var(--z-dropdown)] flex items-center gap-3 rounded-[var(--radius-Apple-md)] border border-border bg-background px-[var(--space-apple-md)] py-3 shadow-[var(--shadow-xl)]',
            'transition-[opacity,transform]',
            // 入场（shown）用 --ease-out 收尾干脆；退场用 duration-150（无对应令牌，保留字面量）。
            batchShown ? 'translate-y-0 opacity-100 duration-[var(--duration-normal)] ease-[var(--ease-out)]' : 'translate-y-2 opacity-0 duration-150 ease-[var(--ease-standard)]',
          ].join(' ')}
          role="toolbar"
          aria-label="批量操作"
        >
          <CheckSquare className="h-4 w-4 text-primary" />
          {/* P2：选中数变化对屏幕阅读器播报 */}
          <span className="text-sm font-medium" role="status" aria-live="polite">已选 {selectedArray.length} 项</span>
          <Button
            variant="primary"
            size="md"
            icon={<ShieldCheck className="h-3.5 w-3.5" />}
            loading={batchLoading}
            onClick={runBatchCompliance}
          >
            批量合规检查
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="取消选择"
            onClick={clearSelection}
            className="h-11 w-11 min-w-[44px] min-h-[44px]"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}

      {/* 批量合规结果弹窗 */}
      <Dialog open={batchModalOpen} onOpenChange={setBatchModalOpen}>
        <DialogContent className="max-w-[640px] max-h-[80dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-primary" />
              批量配方合规检查结果
            </DialogTitle>
          </DialogHeader>
          <div className="text-xs text-muted-foreground mb-[var(--space-apple-sm)]">
            检查原料 {selectedArray.length} 项
          </div>
          {!batchHasAny ? (
            <div className="flex flex-col items-center justify-center py-10 gap-2 text-center">
              <ShieldCheck className="h-10 w-10 text-success" />
              <div className="text-base font-medium text-success">未发现配伍禁忌</div>
              <div className="text-xs text-muted-foreground">所选原料组合未检出违规项</div>
            </div>
          ) : (
            <>
              {batchGroups.map((g) => (
                <ComplianceGroup
                  key={g.key}
                  title={g.title}
                  variant={g.variant}
                  items={g.items}
                />
              ))}
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-2">
                <AlertTriangle className="h-3 w-3" />
                结果基于后端配伍规则引擎，仅供配方设计参考，不替代专业医师判断。
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* 详情抽屉 */}
      <FoodMaterialDetailDrawer
        open={detailOpen}
        materialId={detailId}
        onClose={closeDetail}
        isFavorited={detailId != null && favoriteIds.has(detailId)}
        onToggleFavorite={toggleFavorite}
        favoriteLoading={detailId != null && favoriteLoadingId === detailId}
      />
    </div>
  );
};

export default FoodMaterialSearchPanel;
