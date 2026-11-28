/**
 * RMFOOD 实时仪表盘组件 — 增强版
 * ========================
 *
 * 功能模块：
 *   1. 概览总览 — 统计卡片(含Sparkline趋势) + 增强分布图(recharts) + 数据质量评分
 *   2. 热门排行 — TOP15 药材 + TOP20 活性肽
 *   3. 关联分析 — OB/DL散点 + MW-活性散点 + 关联网络
 *   4. 数据质量 — 完整性评分 + 健康度指标 + 优化建议
 *
 * 新增增强：
 *   - Sparkline 趋势迷你图（SVG 微型折线 + 箭头 + 百分比）
 *   - 数据质量评分面板（圆形进度环 SVG 手写）
 *   - 最近活动时间线（5条操作记录）
 *   - 快速操作按钮组（同步/导出/报告/缓存）
 *   - 性能指标区域（响应时间/缓存/API/连接池）
 *   - recharts 增强图表（水平渐变条形图 / 阈值参考线 / 累计曲线 / skeleton loading）
 *
 * 支持 60 秒自动刷新，React.memo 性能优化
 */

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Line,
  ReferenceLine,
  ComposedChart,
  Legend,
  PieChart,
  Pie,
} from 'recharts';
import {
  RefreshCw,
  Download,
  BarChart3,
  Trash2,
  Trophy,
  Flame,
  Zap,
  ChevronRight,
  TrendingUp,
  Beaker,
  Dna,
  Leaf,
  Medal,
  Loader2,
  Sparkles,
  Gauge,
  BadgeCheck,
  HeartPulse,
  ShieldCheck,
  Crown,
} from 'lucide-react';
import { databaseApi } from '@/api/database';
import type { FoodHomologyRankItem, ActivePeptideRankItem } from '@/api/database';
import { resolveActivity } from '@/services/activityMetrics';
import { useToast, Card, CardHeader, CardTitle, CardContent, ErrorBoundary } from '@/components/ui';
import { useBreakpoint } from '@/hooks/useMobile';
import { useTranslation } from 'react-i18next';


import { logger } from '@/utils/safeLogger';
// ─── 类型定义 ───

interface DashboardOverviewData {
  timestamp: string;
  summary: {
    total_herbs: number;
    total_peptides: number;
    food_homology_count: number;
    total_graph_nodes: number;
    high_quality_herbs: number;
    high_activity_peptides: number;
    category_count: number;
    activity_type_count: number;
  };
  ob_distribution: Record<string, number>;
  dl_distribution: Record<string, number>;
  seq_length_distribution: Record<string, number>;
  categories: { category: string; count: number }[];
  activity_types: { type: string; count: number }[];
  enzymes: { enzyme: string; count: number }[];
  source_organisms: { organism: string; count: number }[];
  top_herbs_by_ob: {
    name_cn: string;
    ob_percent: number;
    dl_value: number;
    compound_count: number;
    category: string;
    is_food_homology: boolean;
  }[];
  top_active_peptides: {
    sequence: string;
    activity_value: number | string;
    activity_unit: string;
    source_protein: string;
    molecular_weight: number;
    hydrolysis_enzyme: string;
    // P0 活性度量重构：后端新落库字段（存在时用于诚实前缀/单位，缺失时回退旧字段）
    measure_type?: string | null;
    value_numeric?: number | null;
    value_unit?: string | null;
    potency_direction?: string | null;
    activity_display?: string | null;
    needs_review?: boolean | null;
  }[];
  graph_stats: Record<string, number | string | boolean | unknown[]>;
}

interface DashboardTrends {
  generated_at?: string;
  ob_dl_scatter: {
    x: number;
    y: number;
    name: string;
    category: string;
    is_food_homology: boolean;
  }[];
  compound_target_correlation: { x: number; y: number; name: string }[];
  mw_activity_scatter: {
    x: number;
    y: number;
    seq_len: number;
    source: string;
  }[];
  category_effect_heatmap: { category: string; effect: string; value: number }[];
  analysis_notes: Record<string, string>;
}

interface DataQualityReport {
  generated_at: string;
  herb_data: {
    total_records: number;
    quality_score: number;
    grade: string;
    field_completeness: Record<string, number | string | boolean>;
    health_indicators: Record<string, number | string | boolean>;
  };
  peptide_data: {
    total_records: number;
    quality_score: number;
    grade: string;
    field_completeness: Record<string, number | string | boolean>;
    health_indicators: Record<string, number | string | boolean>;
  };
  overall_score: number;
  recommendations: string[];
}

interface ActivityRecord {
  id: string;
  timestamp: string;
  type: 'sync' | 'import' | 'edit' | 'delete' | 'export';
  target: string;
  operator: string;
  detail?: string;
}

interface PerformanceMetrics {
  avgQueryTimeMs: number;
  cacheHitRate: number;
  apiCallsToday: number;
  connectionPoolActive: number;
  connectionPoolIdle: number;
  connectionPoolSize: number;
}

type TabKey = 'overview' | 'ranking' | 'trends' | 'quality';
type RankingSubTab = 'food-homology' | 'active-peptides';

// ─── 常量配置 ───

const TABS: { key: TabKey; labelKey: string }[] = [
  { key: 'overview', labelKey: 'subTabOverview' },
  { key: 'ranking', labelKey: 'subTabRanking' },
  { key: 'trends', labelKey: 'subTabTrends' },
  { key: 'quality', labelKey: 'subTabQuality' },
];

const RANKING_TABS: {
  key: RankingSubTab;
  labelKey: string;
  icon: React.ComponentType<any>;
  color: string;
  bgGradient: string;
}[] = [
  {
    key: 'food-homology',
    labelKey: 'rankTabFoodHomology',
    icon: Leaf,
    color: 'text-[var(--color-primary-text)]',
    bgGradient: 'from-success-500/10 to-success-500/5',
  },
  {
    key: 'active-peptides',
    labelKey: 'rankTabActivePeptides',
    icon: Dna,
    color: 'text-[var(--color-accent-text)]',
    bgGradient: 'from-accent-500/10 to-accent-500/5',
  },
];

const RANK_BADGE_STYLES: Record<number, string> = {
  /* A-28 / P1-1：原 warning-400/500、neutral-300/400 配白字实测 1.5~2.3:1（亮暗两态均 <3:1）。
     金/铜改用不反转的 -surface 令牌配白字（与 STAT_CARD_GRADIENTS 同源）；
     银（neutral-300/400 浅底）前景改深色，避免白字压浅底。 */
  1: 'bg-gradient-to-br from-[var(--color-warning-surface)] to-[var(--color-warning-surface-deep)] text-white shadow-sm',
  2: 'bg-gradient-to-br from-[var(--color-neutral-300)] to-[var(--color-neutral-400)] text-[var(--color-neutral-900)] shadow-sm',
  3: 'bg-gradient-to-br from-[var(--color-warning-surface)] to-[var(--color-warning-surface)] text-white shadow-sm',
};

const REFRESH_INTERVAL_MS = 60_000;

const PIE_COLORS = [
  'var(--color-primary-600, var(--color-primary-500))',
  'var(--color-info-600, var(--color-secondary-500))',
  'var(--color-warning-600, #B45309)',
  'var(--color-danger-600, #B91C1C)',
  'var(--color-accent-600, var(--color-accent-500))',
  'var(--color-info-600, var(--color-info-600))',
  'var(--color-success-500, var(--color-primary-400))',
  'var(--color-warning-500, #D97706)',
];

/* A-28：原来写死 500→600 档。暗色下品牌色阶是反转的(D-50)，500/600 恰是【最亮】的一档，
   白字压上去实测只有 1.75~2.48:1（/databases KPI 卡 25 处违规全来自这里）。
   改用按模式取值的 -surface 令牌：亮色 700→800、暗色 200→100，白字 5.0~8.7:1。 */
const STAT_CARD_GRADIENTS = [
  'from-[var(--color-secondary-surface)] to-[var(--color-secondary-surface-deep)]',
  'from-[var(--color-success-surface)] to-[var(--color-success-surface-deep)]',
  'from-[var(--color-accent-surface)] to-[var(--color-accent-surface-deep)]',
  'from-[var(--color-warning-surface)] to-[var(--color-warning-surface-deep)]',
  'from-[var(--color-danger-surface)] to-[var(--color-danger-surface-deep)]',
  'from-[var(--color-info-surface)] to-[var(--color-info-surface-deep)]',
  'from-[var(--color-accent-surface)] to-[var(--color-accent-surface-deep)]',
];

// 活动类型 → i18n key（label 在组件内用 t() 解析；模块级无法直接调用 t）
const ACTIVITY_TYPE_CONFIG: Record<string, { color: string; labelKey: string }> = {
  sync: { color: 'var(--color-secondary, #0A84FF)', labelKey: 'activitySync' },
  import: { color: 'var(--color-primary, var(--color-primary-400))', labelKey: 'activityImport' },
  edit: { color: 'var(--color-warning, #FF9F0A)', labelKey: 'activityEdit' },
  delete: { color: 'var(--color-error, #FF3B30)', labelKey: 'activityDelete' },
  export: { color: 'var(--color-tertiary, var(--color-accent-500))', labelKey: 'activityExport' },
};

// ============================================================
// 子组件 1: Sparkline 趋势迷你图 (SVG 手写)
// ============================================================

interface SparklineProps {
  data: number[];
  width?: number;
  height?: number;
  color?: string;
  positive?: boolean;
}

const Sparkline = React.memo<SparklineProps>(
  ({ data, width = 60, height = 28, color = 'var(--card-bg-solid, #FFFFFF)', positive = true }) => {
    if (!data || data.length < 2) return null;

    const min = Math.min(...data);
    const max = Math.max(...data);
    const range = max - min || 1;
    const points = data
      .map((val, i) => {
        const x = (i / (data.length - 1)) * width;
        const y = height - ((val - min) / range) * height * 0.8 - height * 0.1;
        return `${x},${y}`;
      })
      .join(' ');

    const areaPoints = `0,${height} ${points} ${width},${height}`;

    return (
      <svg width={width} height={height} className="inline-block opacity-80">
        <defs>
          <linearGradient id={`spark-gradient-${positive ? 'up' : 'down'}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.3} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <polygon points={areaPoints} fill={`url(#spark-gradient-${positive ? 'up' : 'down'})`} />
        <polyline
          points={points}
          fill="none"
          stroke={color}
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  },
);
Sparkline.displayName = 'Sparkline';

// ============================================================
// 子组件 2: 增强统计卡片（含 Sparkline 趋势）
// ============================================================

interface EnhancedStatCard {
  title: string;
  value: number | string;
  unit?: string;
  trend?: number;
  trendData?: number[];
}

const StatCardGrid = React.memo(({ cards }: { cards: EnhancedStatCard[] }) => {
  return (
    <div className="grid grid-cols-1 min-[480px]:grid-cols-2 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-7 gap-2.5">
      {cards.map((card, i) => (
        <div
          key={card.title}
          className={`bg-gradient-to-br ${STAT_CARD_GRADIENTS[i % STAT_CARD_GRADIENTS.length]} rounded-[var(--radius-Apple-sm)] pt-3.5 pb-2.5 px-[var(--space-apple-sm)] shadow-md hover:shadow-lg transition-all hover:-translate-y-0.5 relative overflow-hidden`}
        >
          <div className="absolute top-0 left-0 right-0 h-px bg-[var(--bg-secondary)]/20"></div>
          <p className="text-gradient-muted font-semibold truncate leading-relaxed text-xs tracking-wide">
            {card.title}
          </p>
          <div className="flex items-end justify-between mt-2">
            <p className="text-gradient-primary font-bold leading-none tabular-nums tracking-tight text-xl">
              {typeof card.value === 'number' ? card.value.toLocaleString() : card.value}
              {card.unit && <span className="text-gradient-secondary ml-0.5 font-semibold text-xs">{card.unit}</span>}
            </p>
            {card.trend !== undefined && (
              <div className="flex items-center gap-0.5 mb-0.5">
                <span
                  className={`text-xs font-semibold leading-none ${card.trend >= 0 ? 'text-gradient-trend-up' : 'text-gradient-trend-down'}`}
                >
                  {card.trend >= 0 ? '↑' : '↓'}
                  {Math.abs(card.trend).toFixed(1)}%
                </span>
              </div>
            )}
          </div>
          {card.trendData && card.trendData.length >= 2 && (
            <div className="mt-2 flex justify-end">
              <Sparkline data={card.trendData} color="#ffffff" positive={(card.trend ?? 0) >= 0} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
});
StatCardGrid.displayName = 'StatCardGrid';

// ============================================================
// 子组件 3: 圆形进度环 (SVG 手写)
// ============================================================

interface ProgressRingProps {
  value: number;
  max?: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
  colorFn?: (value: number) => string;
}

const ProgressRing = React.memo<ProgressRingProps>(
  ({ value, max = 100, size = 100, strokeWidth = 8, label, colorFn }) => {
    const radius = (size - strokeWidth) / 2;
    const circumference = radius * 2 * Math.PI;
    const clampedValue = Math.min(Math.max(value, 0), max);
    const offset = circumference - (clampedValue / max) * circumference;

    const getColor =
      colorFn ||
      ((v: number) => {
        if (v >= 90) return 'var(--color-primary, var(--color-primary-400))';
        if (v >= 70) return 'var(--color-warning, #FF9F0A)';
        return 'var(--color-error, #FF3B30)';
      });

    const color = getColor(clampedValue);

    return (
      <div className="flex flex-col items-center">
        <div className="relative">
          <svg width={size} height={size} className="-rotate-90">
            <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--border-color)" strokeWidth={strokeWidth} />
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={color}
              strokeWidth={strokeWidth}
              strokeDasharray={circumference}
              strokeDashoffset={offset}
              strokeLinecap="round"
              style={{ transition: 'stroke-dashoffset 0.8s cubic-bezier(0.4, 0, 0.2, 1)' }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-base font-bold tabular-nums leading-none" style={{ color }}>
              {clampedValue.toFixed(0)}
            </span>
            {label && <span className="text-xs font-semibold text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mt-1 leading-none">{label}</span>}
          </div>
        </div>
      </div>
    );
  },
);
ProgressRing.displayName = 'ProgressRing';

// ============================================================
// 子组件 4: 数据质量评分面板
// ============================================================

interface QualityMetric {
  name: string;
  value: number;
  description: string;
}

const DataQualityPanel = React.memo(({ qualityData }: { qualityData: DataQualityReport | null }) => {
  const { t } = useTranslation();
  // 注意：useMemo 必须无条件先执行（Rules of Hooks），空态判断放在 hook 之后。
  const metrics: QualityMetric[] = useMemo(
    () => {
      // 时效性从 qualityData.generated_at 计算：越近越新鲜，满分100递减
      let freshness = 100;
      if (qualityData?.generated_at) {
        // eslint-disable-next-line react-hooks/purity
        const diffH = (Date.now() - new Date(qualityData.generated_at).getTime()) / 3600000;
        freshness = Math.max(0, Math.round(100 - diffH * 2));
      }
      return [
        { name: t('pages.database.qualityCompleteness'), value: qualityData?.herb_data?.quality_score ?? 0, description: t('pages.database.qualityDescFieldFill') },
        { name: t('pages.database.qualityAccuracy'), value: qualityData?.peptide_data?.quality_score ?? 0, description: t('pages.database.qualityDescValidation') },
        { name: t('pages.database.qualityConsistency'), value: qualityData?.overall_score ?? 0, description: t('pages.database.qualityDescRelation') },
        { name: t('pages.database.qualityFreshness'), value: freshness, description: t('pages.database.qualityDescFreshness') },
      ];
    },
    [qualityData],
  );

  /* 诚实呈现：质量报告接口未返回数据时，不再回落到编造的 85/78/82 假分数与进度环
     （与 PerformancePanel 的"暂无数据"占位保持同一诚实原则），改为显式空态占位，
     避免让用户误以为数据质量已被评估。 */
  if (!qualityData) {
    return (
      <Card>
        <CardHeader className="px-6 pt-6 pb-[var(--space-apple-md)]">
          <CardTitle as="h3" className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-[var(--space-apple-sm)]">
            <BadgeCheck size={18} className="text-[var(--text-muted)]" />
            {t('pages.database.qualityScoreTitle')}
          </CardTitle>
        </CardHeader>
        <CardContent className="px-6 pb-6 pt-0">
          <div className="text-center py-10">
            <p className="text-sm text-[var(--text-secondary)] font-medium">{t('pages.database.noData')}</p>
            <p className="text-xs text-[var(--text-muted)] mt-1">{t('pages.database.qualityNoDataHint')}</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="px-6 pt-6 pb-[var(--space-apple-md)]">
        <CardTitle as="h3" className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-[var(--space-apple-sm)]">
          <BadgeCheck size={18} className="text-[var(--text-muted)]" />
          {t('pages.database.qualityScoreTitle')}
        </CardTitle>
      </CardHeader>
      <CardContent className="px-6 pb-6 pt-0">
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-4 gap-6">
        {metrics.map((metric) => (
          <div key={metric.name} className="flex flex-col items-center gap-[var(--space-apple-sm)]">
            <div className="relative">
              <ProgressRing value={metric.value} size={80} strokeWidth={6} label={metric.name} />
            </div>
            <p className="text-xs text-[var(--text-secondary)] text-center leading-snug font-medium whitespace-nowrap">
              {metric.description}
            </p>
          </div>
        ))}
      </div>
      {qualityData?.overall_score !== undefined && (
        <div
          className={`mt-5 px-[var(--space-apple-md)] py-[var(--space-apple-md)] rounded-[var(--radius-Apple-sm)] text-center border ${
            qualityData.overall_score >= 85
              ? 'bg-[var(--color-primary-container)] text-[var(--color-primary-text)] border-[var(--color-success-border)]'
              : qualityData.overall_score >= 70
                ? 'bg-[var(--color-warning-container)] text-[var(--color-warning-text)] border-[var(--color-warning-border)]'
                : 'bg-[var(--color-error-container)] text-[var(--color-error-text)] border-[var(--color-error-border)]'
          }`}
        >
          <span className="text-xs font-medium opacity-80">{t('pages.database.qualityOverallScore')}:</span>
          <span className="font-bold text-xl ml-1.5 tabular-nums">{qualityData.overall_score}</span>
          <span className="ml-2 text-xs font-semibold px-1.5 py-0.5 rounded bg-black/5">
            Grade {qualityData.herb_data.grade || '-'}
          </span>
        </div>
      )}
      </CardContent>
    </Card>
  );
});
DataQualityPanel.displayName = 'DataQualityPanel';

// ============================================================
// 子组件 5: 最近活动时间线
// ============================================================

const ActivityTimeline = React.memo(({ records }: { records: ActivityRecord[] }) => {
  const { t } = useTranslation();
  if (!records || records.length === 0) {
    return (
      <div className="bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-md)] shadow-sm border border-[var(--border-color)] p-5">
        <h3 className="text-sm font-semibold tracking-tight text-[var(--text-primary)] mb-[var(--space-apple-sm)]">{t('pages.database.recentActivity')}</h3>
        <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] text-center py-[var(--space-apple-lg)] leading-[1.5]">{t('pages.database.recentActivityEmpty')}</p>
      </div>
    );
  }

  return (
    <div className="bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-md)] shadow-sm border border-[var(--border-color)] p-5">
      <h3 className="text-sm font-semibold tracking-tight text-[var(--text-primary)] mb-[var(--space-apple-md)]">{t('pages.database.recentActivity')}</h3>
      <div className="space-y-[var(--space-apple-sm)] relative before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-px before:bg-[var(--border-color)]">
        {records.map((record) => {
          const config = ACTIVITY_TYPE_CONFIG[record.type] || { color: 'var(--text-muted, #9A9A9F)', labelKey: null };
          const typeLabel = config.labelKey ? t(`pages.database.${config.labelKey}`) : record.type;
          const time = new Date(record.timestamp);
          return (
            <div key={record.id} className="flex items-start gap-[var(--space-apple-sm)] relative">
              <div
                className="w-[22px] h-[22px] rounded-[var(--radius-pill)] flex-shrink-0 flex items-center justify-center z-10 border-2 border-white shadow-sm"
                style={{ backgroundColor: config.color }}
              >
                <span className="w-1.5 h-1.5 rounded-[var(--radius-pill)] bg-[var(--bg-secondary)]" />
              </div>
              <div className="flex-1 min-w-0 pt-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-medium text-[var(--text-primary)]">{typeLabel}</span>
                  <span className="text-xs text-[var(--color-secondary-text)] truncate max-w-[140px]" title={record.target}>
                    {record.target}
                  </span>
                  <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                    {time.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                {record.detail && <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mt-0.5 truncate">{record.detail}</p>}
                <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mt-0.5">{t('pages.database.operator')}: {record.operator || t('pages.database.system')}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
});
ActivityTimeline.displayName = 'ActivityTimeline';

// ============================================================
// 子组件 6: 快速操作按钮组
// ============================================================

interface QuickActionsProps {
  onSyncAll: () => void;
  onExportStats: (format: 'json' | 'csv') => void;
  onQualityReport: () => void;
  onClearCache: () => void;
  syncing: boolean;
}

const QuickActions = React.memo<QuickActionsProps>(
  ({ onSyncAll, onExportStats, onQualityReport, onClearCache, syncing }) => {
    const toast = useToast();
    const { t } = useTranslation();
    // 导出子菜单：原为 `hidden group-hover:block`（触屏无 hover 不可达），且父按钮
    // onClick 是空函数 `() => {}`。改为点击展开/收起，父按钮真正负责开关。
    const [exportMenuOpen, setExportMenuOpen] = useState(false);
    const exportMenuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
      if (!exportMenuOpen) return;
      const handlePointerDown = (event: MouseEvent | TouchEvent) => {
        if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
          setExportMenuOpen(false);
        }
      };
      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape') setExportMenuOpen(false);
      };
      document.addEventListener('mousedown', handlePointerDown);
      document.addEventListener('touchstart', handlePointerDown);
      document.addEventListener('keydown', handleKeyDown);
      return () => {
        document.removeEventListener('mousedown', handlePointerDown);
        document.removeEventListener('touchstart', handlePointerDown);
        document.removeEventListener('keydown', handleKeyDown);
      };
    }, [exportMenuOpen]);

    const handleExportJSON = () => {
      setExportMenuOpen(false);
      onExportStats('json');
      toast.success(t('pages.database.toastExportJson'));
    };

    const handleExportCSV = () => {
      setExportMenuOpen(false);
      onExportStats('csv');
      toast.success(t('pages.database.toastExportCsv'));
    };

    return (
      <Card>
        <CardHeader className="px-6 pt-6 pb-[var(--space-apple-md)]">
          <CardTitle as="h3" className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-[var(--space-apple-sm)]">
            <Zap size={18} className="text-[var(--text-muted)]" />
            {t('pages.database.quickActionsTitle')}
          </CardTitle>
        </CardHeader>
        <CardContent className="px-6 pb-6 pt-0">
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-4">
          <button
            onClick={onSyncAll}
            disabled={syncing}
            className="group relative flex items-center gap-[var(--space-apple-sm)] px-[var(--space-apple-md)] py-3.5 bg-[var(--color-secondary-container)]/80 dark:bg-[var(--color-secondary-container)]/5 text-[var(--color-secondary-text)] dark:text-[var(--color-secondary-text)] rounded-[var(--radius-Apple-md)] hover:bg-[var(--color-secondary-container)] dark:hover:bg-[var(--color-secondary-container)]/10 disabled:opacity-40 transition-all duration-200 text-sm font-medium active:scale-[0.98]"
          >
            <div className="w-9 h-9 rounded-[var(--radius-Apple-sm)] bg-[var(--color-secondary-container)]/80 dark:bg-[var(--color-secondary-container)]/10 flex items-center justify-center shrink-0">
              <RefreshCw className={`w-4.5 h-4.5 ${syncing ? 'animate-spin' : ''}`} />
            </div>
            <span className="text-sm font-medium">{t('pages.database.syncAllData')}</span>
          </button>
          <div className="relative group" ref={exportMenuRef}>
            <button
              onClick={() => setExportMenuOpen((prev) => !prev)}
              aria-haspopup="menu"
              aria-expanded={exportMenuOpen}
              className="w-full group/button relative flex items-center gap-[var(--space-apple-sm)] px-[var(--space-apple-md)] py-3.5 bg-[var(--color-primary-container)]/80 dark:bg-[var(--color-primary-container)]/5 text-[var(--color-primary-text)] rounded-[var(--radius-Apple-md)] hover:bg-[var(--color-primary-container)] dark:hover:bg-[var(--color-primary-container)]/10 transition-all duration-200 text-sm font-medium active:scale-[0.98]"
            >
              <div className="w-9 h-9 rounded-[var(--radius-Apple-sm)] bg-[var(--color-primary-container)]/80 dark:bg-[var(--color-primary-container)]/10 flex items-center justify-center shrink-0">
                <Download className="w-4.5 h-4.5" />
              </div>
              <span className="text-sm font-medium">{t('pages.database.exportStats')}</span>
              <svg className={`w-3.5 h-3.5 opacity-50 ml-auto transition-transform duration-150 ${exportMenuOpen ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>
            {exportMenuOpen && (
              <div role="menu" className="absolute right-0 top-full mt-1.5 bg-[var(--bg-secondary)] shadow-lg rounded-[var(--radius-Apple-md)] border border-[var(--border-color)] py-1 z-[var(--z-dropdown)] min-w-[120px] max-w-[calc(100vw-2rem)] animate-in fade-in slide-in-from-top-1 duration-150">
                <button role="menuitem" onClick={handleExportJSON} className="w-full text-left px-[var(--space-apple-md)] py-2.5 min-h-[44px] text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] dark:hover:bg-[var(--bg-tertiary)] transition-colors">{t('pages.database.exportJson')}</button>
                <button role="menuitem" onClick={handleExportCSV} className="w-full text-left px-[var(--space-apple-md)] py-2.5 min-h-[44px] text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] dark:hover:bg-[var(--bg-tertiary)] transition-colors">{t('pages.database.exportCsv')}</button>
              </div>
            )}
          </div>
          <button
            onClick={onQualityReport}
            className="group relative flex items-center gap-[var(--space-apple-sm)] px-[var(--space-apple-md)] py-3.5 bg-[var(--color-warning-container)]/80 dark:bg-[var(--color-warning-container)]/5 text-[var(--color-warning-text)] rounded-[var(--radius-Apple-md)] hover:bg-[var(--color-warning-container)] dark:hover:bg-[var(--color-warning-container)]/10 transition-all duration-200 text-sm font-medium active:scale-[0.98]"
          >
            <div className="w-9 h-9 rounded-[var(--radius-Apple-sm)] bg-[var(--color-warning-container)]/80 dark:bg-[var(--color-warning-container)]/10 flex items-center justify-center shrink-0">
              <BarChart3 className="w-4.5 h-4.5" />
            </div>
            <span className="text-sm font-medium">{t('pages.database.qualityReport')}</span>
          </button>
          <button
            onClick={onClearCache}
            className="group relative flex items-center gap-[var(--space-apple-sm)] px-[var(--space-apple-md)] py-3.5 bg-danger-50/80 dark:bg-danger-500/5 text-danger-700 dark:text-danger-700 rounded-[var(--radius-Apple-md)] hover:bg-danger-100 dark:hover:bg-danger-500/10 transition-all duration-200 text-sm font-medium active:scale-[0.98]"
          >
            <div className="w-9 h-9 rounded-[var(--radius-Apple-sm)] bg-danger-100/80 dark:bg-danger-500/10 flex items-center justify-center shrink-0">
              <Trash2 className="w-4.5 h-4.5" />
            </div>
            <span className="text-sm font-medium">{t('pages.database.clearCache')}</span>
          </button>
        </div>
        </CardContent>
      </Card>
    );
  },
);
QuickActions.displayName = 'QuickActions';

// ============================================================
// 子组件 7: 性能指标区域
// ============================================================

const PerformancePanel = React.memo(({ metrics }: { metrics: PerformanceMetrics | null }) => {
  const { t } = useTranslation();
  // 诚实空态：性能监控 API 未接入（performanceMetrics 恒为 null）时，不再回落到
  // 硬编码假数据（42ms / 94.5% / 1287 调用 / 连接池 3+7/10），改为"暂无数据"占位，
  // 避免向用户展示看似真实实则虚构的性能指标（可信呈现·不显示误导性数字）。
  if (!metrics) {
    return (
      <Card>
        <CardHeader className="px-6 pt-6 pb-[var(--space-apple-md)]">
          <CardTitle as="h3" className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-[var(--space-apple-sm)]">
            <Gauge size={18} className="text-[var(--text-muted)]" />
            {t('pages.database.performanceTitle')}
          </CardTitle>
        </CardHeader>
        <CardContent className="px-6 pb-6 pt-0">
          <div className="text-center py-10">
            <p className="text-sm text-[var(--text-secondary)] font-medium">{t('pages.database.noData')}</p>
            <p className="text-xs text-[var(--text-muted)] mt-1">{t('pages.database.performanceNoDataHint')}</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  const displayMetrics = metrics;

  const poolUsagePercent = ((displayMetrics.connectionPoolActive / displayMetrics.connectionPoolSize) * 100).toFixed(0);

  return (
    <Card>
      <CardHeader className="px-6 pt-6 pb-[var(--space-apple-md)]">
        <CardTitle as="h3" className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-[var(--space-apple-sm)]">
          <Gauge size={18} className="text-[var(--text-muted)]" />
          {t('pages.database.performanceTitle')}
        </CardTitle>
      </CardHeader>
      <CardContent className="px-6 pb-6 pt-0">
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            value: displayMetrics.avgQueryTimeMs,
            unit: 'ms',
            label: t('pages.database.avgQueryTime'),
            color: 'blue',
            gradient: 'from-secondary-50/70 to-secondary-50/20',
            border: 'border-[var(--color-secondary-border)]/60',
            valueColor: 'text-[var(--color-secondary-text)]',
            unitColor: 'text-[var(--color-secondary-text)]',
          },
          {
            value: displayMetrics.cacheHitRate,
            unit: '%',
            label: t('pages.database.cacheHitRate'),
            color: 'emerald',
            gradient: 'from-success-50/70 to-success-50/20',
            border: 'border-[var(--color-success-border)]/60',
            valueColor: 'text-[var(--color-primary-text)]',
            unitColor: 'text-[var(--color-primary-text)]',
          },
          {
            value: displayMetrics.apiCallsToday.toLocaleString(),
            unit: '',
            label: t('pages.database.apiCallsToday'),
            color: 'violet',
            gradient: 'from-accent-50/70 to-accent-50/20',
            border: 'border-[var(--color-accent-border)]/60',
            valueColor: 'text-[var(--color-accent-text)]',
            unitColor: 'text-[var(--color-accent-text)]',
          },
          {
            value: poolUsagePercent,
            unit: '%',
            label: t('pages.database.poolUsage'),
            subText: `${displayMetrics.connectionPoolActive}/${displayMetrics.connectionPoolSize}`,
            showBar: true,
            barValue: parseFloat(poolUsagePercent),
            color: 'amber',
            gradient: 'from-warning-50/70 to-warning-50/20',
            border: 'border-[var(--color-warning-border)]/60',
            valueColor: 'text-[var(--color-warning-text)]',
            unitColor: 'text-[var(--color-warning-text)]',
          },
        ].map((metric) => (
          <div
            key={metric.label}
            className={`relative text-center p-5 bg-gradient-to-b ${metric.gradient} rounded-[var(--radius-Apple-md)] border ${metric.border}`}
          >
            <p
              className={`text-xl font-bold ${metric.valueColor} font-mono tabular-nums leading-tight`}
            >
              {metric.value}
              {metric.unit && (
                <span className={`text-xs font-normal ${metric.unitColor} ml-0.5`}>
                  {metric.unit}
                </span>
              )}
            </p>
            {/* A-35：原 text-[var(--text-muted)](#64748b) 压在 50/70 档的浅色渐变底
                rgb(244,249,255) 上只有 4.49:1，差 0.01 就达标 —— 提到 600 档。 */}
            <p className="text-xs text-[var(--text-secondary)] mt-2 leading-snug font-medium">{metric.label}</p>
            {'subText' in metric && (
              <>
                <div className="mt-2 flex items-center justify-center">
                  {/* A-35：原 text-[var(--text-muted)](#94a3b8) 压在 amber-50 系浅底上仅 2.5:1 */}
                  <span className="text-xs text-[var(--text-secondary)] font-mono tabular-nums">{metric.subText}</span>
                </div>
                {'showBar' in metric && (
                  <div className="mt-2 w-full h-1 bg-[var(--border-color)]/60 dark:bg-[var(--bg-secondary)]/60 rounded-[var(--radius-pill)] overflow-hidden">
                    <div
                      className="h-full rounded-[var(--radius-pill)] transition-all duration-700 ease-out"
                      style={{
                        width: `${metric.barValue ?? 0}%`,
                        backgroundColor: (metric.barValue ?? 0) > 80 ? 'var(--color-warning, #FF9F0A)' : 'var(--color-primary, var(--color-primary-400))',
                      }}
                    />
                  </div>
                )}
              </>
            )}
          </div>
        ))}
      </div>
      </CardContent>
    </Card>
  );
});
PerformancePanel.displayName = 'PerformancePanel';

// ============================================================
// 子组件 8: Skeleton Loading 占位符
// ============================================================

const ChartSkeleton = React.memo(() => (
  <div className="bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-md)] shadow-sm border border-[var(--border-color)] p-5 animate-pulse">
    <div className="h-4 bg-[var(--border-color)] rounded w-32 mb-[var(--space-apple-md)]" />
    <div className="space-y-[var(--space-apple-sm)]">
      {[...Array(5)].map((_, i) => (
        <div key={i} className="flex items-center gap-2">
          <div className="w-16 h-3 bg-[var(--border-color)] rounded" />
          <div className="flex-1 h-4 bg-[var(--border-color)] rounded" style={{ width: `${70 - i * 10}%` }} />
          <div className="w-8 h-3 bg-[var(--border-color)] rounded" />
        </div>
      ))}
    </div>
  </div>
));
ChartSkeleton.displayName = 'ChartSkeleton';

// ============================================================
// 子组件 9: OB 分布 — 水平条形图 + 渐变色 (recharts)
// ============================================================

const OBDistributionChart = React.memo(({ data, loading }: { data: Record<string, number>; loading: boolean }) => {
  const { t } = useTranslation();
  const { isMobile } = useBreakpoint();
  const chartHeight = isMobile ? 160 : 200;
  const chartData = useMemo(
    () =>
      Object.entries(data || {})
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([name, value]) => ({
          name: name.length > 10 ? name.slice(0, 10) + '..' : name,
          fullName: name,
          value,
        })),
    [data],
  );

  if (loading) return <ChartSkeleton />;
  if (chartData.length === 0)
    return (
      <div className="bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-md)] shadow-sm border border-[var(--border-color)] p-5 text-center text-sm text-[var(--text-muted)] py-12">
        {t('pages.database.chartObEmpty')}
      </div>
    );

  return (
    <Card>
      <CardHeader className="px-6 pt-6 pb-[var(--space-apple-md)]">
        <CardTitle as="h3" className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-[var(--space-apple-sm)]">
          <HeartPulse size={18} className="text-[var(--text-muted)]" />
          {t('pages.database.chartObTitle')}
        </CardTitle>
      </CardHeader>
      <CardContent className="px-6 pb-6 pt-0">
      {/* minWidth 兜底：recharts ResponsiveContainer 在挂载测得 width=0 时（StrictMode +
          React19 并发布局下首次 getBoundingClientRect 可能为 0）会 return null 整张图不渲染，
          且不抛错（静默空白）。minWidth 既设容器 CSS min-width，又是 calculatedWidth 下限，
          保证图至少以 280px 渲染，之后 ResizeObserver 接管响应式。 */}
      <ResponsiveContainer width="100%" height={chartHeight} minWidth={280}>
        <BarChart data={chartData} layout="vertical" margin={{ top: 10, right: 40, left: 80, bottom: 10 }}>
          <XAxis type="number" tick={{ fontSize: 12, fill: 'var(--text-muted, #9A9A9F)' }} axisLine={false} tickLine={false} />
          <YAxis dataKey="name" type="category" tick={{ fontSize: 12, fill: 'var(--text-secondary, #6E6E73)' }} axisLine={false} tickLine={false} width={80} />
          <Tooltip
            formatter={(value: number, _name, props) => [`${value}`, props?.payload?.fullName || t('pages.database.chartCount')]}
            contentStyle={{ fontSize: 14, borderRadius: 8 }}
          />
          <Bar dataKey="value" radius={[4, 4, 4, 4]} barSize={24}>
            {chartData.map((entry, index) => (
              <Cell key={index} fill={PIE_COLORS[index % PIE_COLORS.length]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      </CardContent>
    </Card>
  );
});
OBDistributionChart.displayName = 'OBDistributionChart';

// ============================================================
// 子组件 10: DL 分布 — 柱状图 + 阈值参考线 (recharts)
// ============================================================

const DLDistributionChart = React.memo(({ data, loading }: { data: Record<string, number>; loading: boolean }) => {
  const { t } = useTranslation();
  const { isMobile } = useBreakpoint();
  const chartHeight = isMobile ? 160 : 200;
  const chartData = useMemo(
    () =>
      Object.entries(data || {})
        .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
        .slice(0, 15)
        .map(([name, value]) => ({ name, value })),
    [data],
  );

  if (loading) return <ChartSkeleton />;
  if (chartData.length === 0)
    return (
      <div className="bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-md)] shadow-sm border border-[var(--border-color)] p-5 text-center text-sm text-[var(--text-muted)] py-10">
        {t('pages.database.chartDlEmpty')}
      </div>
    );

  return (
    <Card className="h-full">
      <CardHeader className="pb-3">
        <CardTitle as="h3" className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-[var(--space-apple-sm)]">
          <ShieldCheck size={18} className="text-[var(--text-muted)]" />
          {t('pages.database.chartDlTitle')}
        </CardTitle>
      </CardHeader>
      <CardContent>
      {/* minWidth 兜底：同 OB 图，防 StrictMode+React19 下测得 width=0 导致整图静默空白 */}
      <ResponsiveContainer width="100%" height={chartHeight} minWidth={280}>
        <BarChart data={chartData} margin={{ top: 10, right: 20, left: 10, bottom: 50 }}>
          <XAxis dataKey="name" tick={{ fontSize: 12, fill: 'var(--text-muted, #9A9A9F)' }} angle={-35} textAnchor="end" height={50} />
          <YAxis tick={{ fontSize: 12, fill: 'var(--text-muted, #9A9A9F)' }} axisLine={false} tickLine={false} />
          <Tooltip formatter={(v: number) => [`${v}`, t('pages.database.chartCount')]} contentStyle={{ fontSize: 14, borderRadius: 8 }} />
          <ReferenceLine y={0} stroke="#e5e7eb" strokeDasharray="3 3" />
          <ReferenceLine
            y={Math.max(...chartData.map((d) => d.value)) * 0.5}
            stroke="#D97706"
            strokeDasharray="6 4"
            label={{ value: t('pages.database.chartMedianRef'), position: 'right', fontSize: 12, fill: 'var(--color-warning, #FF9F0A)', fontWeight: 500 }}
          />
          <Bar dataKey="value" radius={[4, 4, 4, 4]}>
            {chartData.map((_, index) => (
              <Cell key={index} fill={PIE_COLORS[(index + 2) % PIE_COLORS.length]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      </CardContent>
    </Card>
  );
});
DLDistributionChart.displayName = 'DLDistributionChart';

// ============================================================
// 子组件 11: 序列长度分布 — 柱状图 + 累计曲线叠加 (recharts)
// ============================================================

const SeqLengthDistributionChart = React.memo(
  ({ data, loading }: { data: Record<string, number>; loading: boolean }) => {
    const { t } = useTranslation();
    const { isMobile } = useBreakpoint();
    const chartHeight = isMobile ? 160 : 200;
    const processed = useMemo(() => {
      const entries = Object.entries(data || {})
        .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
        .slice(0, 15)
        .map(([name, value]) => ({ name, value }));

      let cumulative = 0;
      const withCumulative = entries.map((item) => {
        // eslint-disable-next-line react-hooks/immutability
        cumulative += item.value;
        return { ...item, cumulative };
      });

      return withCumulative;
    }, [data]);

    if (loading) return <ChartSkeleton />;
    if (processed.length === 0)
      return (
        <div className="bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-md)] shadow-sm border border-[var(--border-color)] p-5 text-center text-sm text-[var(--text-muted)] py-10">
          {t('pages.database.chartSeqEmpty')}
        </div>
      );

    return (
      <Card className="h-full">
        <CardHeader className="pb-3">
          <CardTitle as="h3" className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-[var(--space-apple-sm)]">
          <Dna size={18} className="text-[var(--text-muted)]" />
          {t('pages.database.chartSeqTitle')}
        </CardTitle>
        </CardHeader>
        <CardContent>
        {/* minWidth 兜底：同 OB/DL 图，防 StrictMode+React19 下测得 width=0 导致整图静默空白 */}
        <ResponsiveContainer width="100%" height={chartHeight} minWidth={280}>
          <ComposedChart data={processed} margin={{ top: 10, right: 50, left: 10, bottom: isMobile ? 44 : 50 }}>
            {/* 可读性 P0：15 个类别落在 ~240px 绘图区里，每个类别仅 ~16px，而 12px
                文字横向排布需 ≥24px → 约 14 处标签重叠。与上方 DL 分布图（:862）对齐：
                倾斜 -35°、textAnchor=end、XAxis 高度 50 让标签纵向排开；移动端再
                用 interval=2 稀疏化，避免 240px 内挤 15 条斜标签。 */}
            <XAxis
              dataKey="name"
              tick={{ fontSize: 12, fill: 'var(--text-muted, #9A9A9F)' }}
              axisLine={false}
              tickLine={false}
              angle={-35}
              textAnchor="end"
              height={50}
              interval={isMobile ? 2 : 0}
            />
            <YAxis yAxisId="left" tick={{ fontSize: 12, fill: 'var(--text-muted, #9A9A9F)' }} axisLine={false} tickLine={false} />
            <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 12, fill: 'var(--color-tertiary, var(--color-accent-500))' }} axisLine={false} tickLine={false} width={40} />
            <Tooltip
              contentStyle={{ fontSize: 14, borderRadius: 8 }}
              formatter={(value: number, name: string) => {
                if (name === t('pages.database.chartCumulative')) return [`${value.toLocaleString()}`, t('pages.database.chartCumulative')];
                return [`${value}`, t('pages.database.chartCount')];
              }}
            />
            {/* D-62：图例文字原先继承 series 颜色（primary-500 #10b981 白底 2.54:1、
                accent-500 #8b5cf6 4.23:1），统一改用 --text-secondary。 */}
            <Legend
              wrapperStyle={{ fontSize: 14, paddingTop: 12 }}
              iconType="circle"
              iconSize={10}
              formatter={(value: string) => (
                <span style={{ color: 'var(--text-secondary, #475569)' }}>{value}</span>
              )}
            />
            <Bar
              yAxisId="left"
              dataKey="value"
              name={t('pages.database.chartCount')}
              radius={[4, 4, 4, 4]}
              fill="var(--color-primary-600, var(--color-primary-500))"
              opacity={0.85}
            >
              {processed.map((_, index) => (
                <Cell key={index} fill={PIE_COLORS[index % PIE_COLORS.length]} opacity={0.85} />
              ))}
            </Bar>
            <Line
              yAxisId="right"
              type="monotone"
              dataKey="cumulative"
              name={t('pages.database.chartCumulative')}
              stroke="var(--color-accent-700, #6d28d9)"
              strokeWidth={2}
              dot={{ r: 4, fill: 'var(--color-tertiary, var(--color-accent-500))' }}
              activeDot={{ r: 6 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
});
SeqLengthDistributionChart.displayName = 'SeqLengthDistributionChart';

// ============================================================
// 子组件 12: 药材分类分布 — 饼图 (recharts PieChart)
// ============================================================

const HerbCategoryDistributionChart = React.memo(
  ({ data, loading }: { data: { category: string; count: number }[]; loading: boolean }) => {
    const { t } = useTranslation();
    const { isMobile } = useBreakpoint();
    const chartHeight = isMobile ? 200 : 240;
    const chartData = useMemo(
      () =>
        (data || [])
          .slice()
          .sort((a, b) => b.count - a.count)
          .map((item) => ({ name: item.category, value: item.count })),
      [data],
    );

    if (loading) return <ChartSkeleton />;
    if (chartData.length === 0)
      return (
        <div className="bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-md)] shadow-sm border border-[var(--border-color)] p-5 text-center text-sm text-[var(--text-muted)] py-12">
          {t('pages.database.chartHerbCategoryEmpty')}
        </div>
      );

    return (
      <Card>
        <CardHeader className="pb-3">
          <CardTitle as="h3" className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-[var(--space-apple-sm)]">
            <Leaf size={18} className="text-[var(--text-muted)]" />
            {t('pages.database.chartHerbCategoryTitle')}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {/* minWidth 兜底：同 OB/DL/Seq 图，防 StrictMode+React19 下测得 width=0 导致整图静默空白 */}
          <ResponsiveContainer width="100%" height={chartHeight} minWidth={280}>
            <PieChart>
              <Pie
                rootTabIndex={-1}
                data={chartData}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                outerRadius={isMobile ? 60 : 75}
                label={false}
              >
                {chartData.map((_, index) => (
                  <Cell key={index} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip
                formatter={(value: number, name: string) => [`${value}`, name]}
                contentStyle={{ fontSize: 14, borderRadius: 8 }}
              />
              <Legend
                wrapperStyle={{ fontSize: 12 }}
                iconType="circle"
                iconSize={9}
                formatter={(value: string) => (
                  <span style={{ color: 'var(--text-secondary, #475569)' }}>{value}</span>
                )}
              />
            </PieChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
    );
  },
);
HerbCategoryDistributionChart.displayName = 'HerbCategoryDistributionChart';

// ============================================================
// 子组件 13: 活性肽类型分布 — 竖向柱状图 (recharts BarChart)
// ============================================================

const PeptideTypeDistributionChart = React.memo(
  ({ data, loading }: { data: { type: string; count: number }[]; loading: boolean }) => {
    const { t } = useTranslation();
    const { isMobile } = useBreakpoint();
    const chartHeight = isMobile ? 200 : 240;
    const chartData = useMemo(
      () =>
        (data || [])
          .slice()
          .sort((a, b) => b.count - a.count)
          .map((item) => ({
            // 长标签截断防重叠，保留完整名用于 tooltip
            name: item.type.length > 16 ? item.type.slice(0, 16) + '..' : item.type,
            fullName: item.type,
            value: item.count,
          })),
      [data],
    );

    if (loading) return <ChartSkeleton />;
    if (chartData.length === 0)
      return (
        <div className="bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-md)] shadow-sm border border-[var(--border-color)] p-5 text-center text-sm text-[var(--text-muted)] py-12">
          {t('pages.database.chartPeptideTypeEmpty')}
        </div>
      );

    return (
      <Card>
        <CardHeader className="pb-3">
          <CardTitle as="h3" className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-[var(--space-apple-sm)]">
            <Beaker size={18} className="text-[var(--text-muted)]" />
            {t('pages.database.chartPeptideTypeTitle')}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {/* minWidth 兜底：同 OB/DL/Seq 图，防 StrictMode+React19 下测得 width=0 导致整图静默空白 */}
          <ResponsiveContainer width="100%" height={chartHeight} minWidth={280}>
            <BarChart data={chartData} margin={{ top: 10, right: 20, left: 10, bottom: 60 }}>
              {/* 标签较长（如 ACE inhibitory）→ 倾斜 -35°、textAnchor=end 防重叠；移动端 interval 稀疏化 */}
              <XAxis
                dataKey="name"
                tick={{ fontSize: 12, fill: 'var(--text-muted, #9A9A9F)' }}
                angle={-35}
                textAnchor="end"
                height={60}
                interval={isMobile ? 1 : 0}
              />
              <YAxis tick={{ fontSize: 12, fill: 'var(--text-muted, #9A9A9F)' }} axisLine={false} tickLine={false} />
              <Tooltip
                formatter={(value: number, _name, props) => [`${value.toLocaleString()}`, props?.payload?.fullName || t('pages.database.chartPeptideTypeCount')]}
                contentStyle={{ fontSize: 14, borderRadius: 8 }}
              />
              <Bar dataKey="value" radius={[4, 4, 4, 4]}>
                {chartData.map((_, index) => (
                  <Cell key={index} fill={PIE_COLORS[index % PIE_COLORS.length]} opacity={0.88} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
    );
  },
);
PeptideTypeDistributionChart.displayName = 'PeptideTypeDistributionChart';

// ============================================================
// 主组件
// ============================================================

interface Props {
  onHerbClick?: (herbName: string) => void;
  onPeptideClick?: (sequence: string) => void;
}

export default function DashboardOverview({ onHerbClick, onPeptideClick }: Props) {
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [rankingSubTab, setRankingSubTab] = useState<RankingSubTab>('food-homology');
  const [overviewData, setOverviewData] = useState<DashboardOverviewData | null>(null);
  const [trendData, setTrendData] = useState<DashboardTrends | null>(null);
  const [qualityData, setQualityData] = useState<DataQualityReport | null>(null);
  const [foodHomologyRanking, setFoodHomologyRanking] = useState<FoodHomologyRankItem[] | null>(null);
  const [activePeptideRanking, setActivePeptideRanking] = useState<ActivePeptideRankItem[] | null>(null);
  const [rankingLoading, setRankingLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [hoveredRankItem, setHoveredRankItem] = useState<number | null>(null);
  const toast = useToast();
  const { t } = useTranslation();

  // 性能指标 — 从后端实时获取，未提供时展示占位提示
  const performanceMetrics = useMemo((): PerformanceMetrics | null => {
    if (!overviewData) return null;
    // TODO: 接入真实性能监控 API（查询耗时/缓存命中率/连接池状态）
    return null;
  }, [overviewData]);

  // 趋势数据 — 当前无历史快照接口，sparkline 暂时不展示虚假数据

  // 最近活动 — 基于实时数据派生，不再使用硬编码 mock 记录
  const recentActivities = useMemo((): ActivityRecord[] => {
    const records: ActivityRecord[] = [];

    // 每次数据刷新记录一次
    if (lastRefresh) {
      records.push({
        id: 'refresh',
        timestamp: lastRefresh.toISOString(),
        type: 'sync',
        target: t('pages.database.activityDashboardRefresh'),
        operator: 'system',
        detail: t('pages.database.activityOverviewUpdated'),
      });
    }

    // 如果有质量报告时间，记录一次
    if (qualityData?.generated_at) {
      records.push({
        id: 'quality',
        timestamp: qualityData.generated_at,
        type: 'sync',
        target: t('pages.database.activityQualityEval'),
        operator: 'system',
        detail: t('pages.database.activityQualityGenerated', { score: qualityData.overall_score }),
      });
    }

    // 如果有趋势数据，记录更新时间
    if (trendData?.generated_at) {
      records.push({
        id: 'trends',
        timestamp: trendData.generated_at,
        type: 'sync',
        target: t('pages.database.activityTrendAnalysis'),
        operator: 'system',
        detail: t('pages.database.activityTrendUpdated'),
      });
    }

    // 排序：最近的在前
    return records.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()).slice(0, 5);
  }, [lastRefresh, qualityData, trendData, t]);

  // 加载全部数据的统一方法
  const fetchAllData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const [overview, trends, quality] = await Promise.allSettled([
        databaseApi.getDashboardOverview(),
        databaseApi.getDashboardTrends(),
        databaseApi.getDataQuality(),
      ]);

      if (overview.status === 'fulfilled') setOverviewData(overview.value);
      if (trends.status === 'fulfilled') setTrendData(trends.value);
      if (quality.status === 'fulfilled') setQualityData(quality.value);

      const errors: string[] = [];
      if (overview.status === 'rejected') errors.push(t('pages.database.errOverviewLoad', { msg: (overview.reason as Error)?.message }));
      if (trends.status === 'rejected') errors.push(t('pages.database.errTrendsLoad', { msg: (trends.reason as Error)?.message }));
      if (quality.status === 'rejected') errors.push(t('pages.database.errQualityLoad', { msg: (quality.reason as Error)?.message }));

      if (errors.length > 0) setError(errors.join('; '));

      setLastRefresh(new Date());
    } catch (e) {
      setError(e instanceof Error ? e.message : t('pages.database.errUnknown'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  // 初始加载
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchAllData();
  }, [fetchAllData]);

  // 自动刷新
  useEffect(() => {
    if (!autoRefresh) return;
    const id = setInterval(fetchAllData, REFRESH_INTERVAL_MS);
    return () => clearInterval(id);
  }, [autoRefresh, fetchAllData]);

  // 热门排行数据获取（懒加载：仅当切换到 ranking tab 时才加载）
  const fetchRankingData = useCallback(
    async (subTab: RankingSubTab) => {
      if (subTab === 'food-homology' && foodHomologyRanking) return;
      if (subTab === 'active-peptides' && activePeptideRanking) return;

      setRankingLoading(true);
      try {
        const [fhResult, apResult] = await Promise.allSettled([
          databaseApi.getFoodHomologyRanking(),
          databaseApi.getActivePeptideRanking(),
        ]);

        if (fhResult.status === 'fulfilled') setFoodHomologyRanking(fhResult.value.items);
        if (apResult.status === 'fulfilled') setActivePeptideRanking(apResult.value.items);
      } catch (e) {
        logger.error('排行数据加载失败:', e);
      } finally {
        setRankingLoading(false);
      }
    },
    [foodHomologyRanking, activePeptideRanking],
  );

  // 当切换到 ranking tab 时触发懒加载
  useEffect(() => {
    if (activeTab === 'ranking') {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      fetchRankingData(rankingSubTab);
    }
  }, [activeTab, rankingSubTab, fetchRankingData]);

  // ---- 快速操作处理函数 ----
  const handleSyncAll = useCallback(async () => {
    setSyncing(true);
    try {
      toast.info(t('pages.database.toastSyncingAll'));
      // 调用真实后端同步 API
      const [herbResult, peptideResult] = await Promise.allSettled([
        databaseApi.syncHerbs(),
        databaseApi.syncPeptides(),
      ]);
      const herbDone = herbResult.status === 'fulfilled';
      const peptideDone = peptideResult.status === 'fulfilled';
      if (herbDone) {
        const h = herbResult.value as { status: string; inserted: number; updated: number };
        toast.success(t('pages.database.toastHerbSyncDone', { inserted: h.inserted, updated: h.updated }));
      }
      if (peptideDone) {
        const p = peptideResult.value as { status: string; inserted: number; updated: number };
        toast.success(t('pages.database.toastPeptideSyncDone', { inserted: p.inserted, updated: p.updated }));
      }
      if (!herbDone && !peptideDone) throw new Error(t('pages.database.syncFailedThrow'));
      fetchAllData();
    } catch {
      toast.error(t('pages.database.toastSyncFailed'));
    } finally {
      setSyncing(false);
    }
  }, [fetchAllData, toast, t]);

  const handleExportStats = useCallback(
    (format: 'json' | 'csv') => {
      if (!overviewData) {
        toast.warning(t('pages.database.toastNoDataToExport'));
        return;
      }
      const dateStamp = new Date().toISOString().slice(0, 10);
      const download = (blob: Blob, filename: string) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
      };

      if (format === 'csv') {
        // 真实导出 CSV：把 summary 与三类分布展平为 section,key,value 三列。
        // 此前 _format 被丢弃、恒导出 JSON，却向用户谎报"已导出 CSV"。
        const esc = (v: unknown) => {
          const s = String(v ?? '');
          return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        };
        const rows: string[] = ['section,key,value'];
        const summary = (overviewData.summary ?? {}) as Record<string, unknown>;
        for (const [k, v] of Object.entries(summary)) rows.push(`summary,${esc(k)},${esc(v)}`);
        const distSections: [string, Record<string, number> | undefined][] = [
          ['ob_distribution', overviewData.ob_distribution],
          ['dl_distribution', overviewData.dl_distribution],
          ['seq_length_distribution', overviewData.seq_length_distribution],
        ];
        for (const [section, dist] of distSections) {
          for (const [k, v] of Object.entries(dist ?? {})) rows.push(`${section},${esc(k)},${esc(v)}`);
        }
        download(new Blob(['\ufeff' + rows.join('\n')], { type: 'text/csv;charset=utf-8' }), `dashboard-stats-${dateStamp}.csv`);
        return;
      }

      const exportObj = {
        exportTime: new Date().toISOString(),
        summary: overviewData.summary,
        obDistribution: overviewData.ob_distribution,
        dlDistribution: overviewData.dl_distribution,
        seqLengthDistribution: overviewData.seq_length_distribution,
      };
      download(new Blob([JSON.stringify(exportObj, null, 2)], { type: 'application/json' }), `dashboard-stats-${dateStamp}.json`);
    },
    [overviewData, toast],
  );

  const handleQualityReport = useCallback(() => {
    if (!qualityData) {
      toast.warning(t('pages.database.toastNoQualityReport'));
      return;
    }
    const reportText = `
${t('pages.database.reportHeader')}
${t('pages.database.reportGeneratedAt', { time: qualityData.generated_at || new Date().toISOString() })}
${t('pages.database.reportOverallScore', { score: qualityData.overall_score })}

${t('pages.database.reportHerbSection')}
${t('pages.database.reportTotalRecords', { count: qualityData.herb_data.total_records })}
${t('pages.database.reportQualityScore', { score: qualityData.herb_data.quality_score })}
${t('pages.database.reportGrade', { grade: qualityData.herb_data.grade })}

${t('pages.database.reportPeptideSection')}
${t('pages.database.reportTotalRecords', { count: qualityData.peptide_data.total_records })}
${t('pages.database.reportQualityScore', { score: qualityData.peptide_data.quality_score })}
${t('pages.database.reportGrade', { grade: qualityData.peptide_data.grade })}

${t('pages.database.reportTipsSection')}
${(qualityData.recommendations || []).map((r, i) => `${i + 1}. ${r}`).join('\n')}
    `.trim();
    const blob = new Blob([reportText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quality-report-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(t('pages.database.toastQualityReportGenerated'));
  }, [qualityData, toast, t]);

  const handleClearCache = useCallback(() => {
    try {
      localStorage.removeItem('db-dashboard-cache');
      sessionStorage.clear();
      toast.success(t('pages.database.toastCacheCleared'));
      fetchAllData();
    } catch {
      toast.error(t('pages.database.toastCacheClearFailed'));
    }
  }, [fetchAllData, toast, t]);

  // 渲染各 Tab 内容
  const renderContent = () => {
    if (loading && !overviewData) {
      return (
        <div className="flex items-center justify-center py-20">
          <div className="text-center">
            <div className="animate-spin w-10 h-10 border-4 border-[var(--color-secondary-border)] border-t-[var(--color-primary)] rounded-[var(--radius-pill)] mx-auto mb-[var(--space-apple-sm)]" />
            <p className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] text-sm">{t('pages.database.loadingData')}</p>
          </div>
        </div>
      );
    }

    switch (activeTab) {
      case 'overview':
        return renderOverviewTab();
      case 'ranking':
        return renderRankingTab();
      case 'trends':
        return renderTrendsTab();
      case 'quality':
        return renderQualityTab();
      default:
        return null;
    }
  };

  // ---- Tab 1: 概览总览 (增强版) ----
  const renderOverviewTab = () => {
    if (!overviewData?.summary) return <div className="p-10 text-center text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('pages.database.noDataAvailable')}</div>;

    const summary = overviewData.summary;

    return (
      <div className="space-y-5">
        {/* Row 1: 统计卡片 */}
        <StatCardGrid
          cards={[
            {
              title: t('pages.database.kpiTotalHerbs'),
              value: summary.total_herbs ?? 0,
              unit: t('pages.database.unitKind'),
              trend: undefined,
            },
            {
              title: t('pages.database.kpiTotalPeptides'),
              value: summary.total_peptides ?? 0,
              unit: t('pages.database.unitItem'),
              trend: undefined,
            },
            {
              title: t('pages.database.statHomology'),
              value: summary.food_homology_count ?? 0,
              unit: t('pages.database.unitKind'),
              trend: undefined,
            },
            {
              title: t('pages.database.statGraphNodes'),
              value: summary.total_graph_nodes ?? 0,
              unit: t('pages.database.unitPiece'),
              trend: undefined,
            },
            {
              title: t('pages.database.kpiHighQualityHerbs'),
              value: summary.high_quality_herbs ?? 0,
              unit: t('pages.database.unitKind'),
              trend: undefined,
            },
            {
              title: t('pages.database.kpiHighActivityPeptides'),
              value: summary.high_activity_peptides ?? 0,
              unit: t('pages.database.unitItem'),
              trend: undefined,
            },
            {
              title: t('pages.database.kpiActivityTypes'),
              value: summary.activity_type_count ?? 0,
              unit: t('pages.database.unitKind'),
              trend: undefined,
            },
          ]}
        />

        {/* Row 2: 药材分类分布(饼图) + 活性肽类型分布(柱状图) — 紧跟统计卡片，复现原 shell「统计卡+两张分布图同在首屏顶部」设计。
            独立 ErrorBoundary，防单图抛错连累统计卡；fallback 必须传函数（传 ReactNode 会被忽略、落到全屏 defaultFallback）。 */}
        <ErrorBoundary
          moduleName="概览分布图(药材分类/活性肽类型)"
          fallback={() => (
            <div className="p-5 text-center text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] rounded-[var(--radius-Apple-md)] bg-[var(--bg-secondary)] border border-[var(--border-color)]">
              {t('pages.database.chartRenderError')}
            </div>
          )}
        >
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <HerbCategoryDistributionChart data={overviewData.categories || []} loading={loading} />
            <PeptideTypeDistributionChart data={overviewData.activity_types || []} loading={loading} />
          </div>
        </ErrorBoundary>

        {/* Row 3: 数据质量评分 + 快速操作 + 性能指标 */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <DataQualityPanel qualityData={qualityData} />
          <QuickActions
            onSyncAll={handleSyncAll}
            onExportStats={handleExportStats}
            onQualityReport={handleQualityReport}
            onClearCache={handleClearCache}
            syncing={syncing}
          />
          <PerformancePanel metrics={performanceMetrics} />
        </div>

        {/* Row 4: 增强分布图 (recharts) — 每行套 ErrorBoundary：单图运行时抛错只降级本行，不击穿整个概览（否则连统计卡一起白屏）。
            注意：ErrorBoundary 的 fallback 必须传函数（传 ReactNode 会被忽略、落到全屏 defaultFallback）。 */}
        <ErrorBoundary
          moduleName="概览分布图(OB/DL/序列长度)"
          fallback={() => (
            <div className="p-5 text-center text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] rounded-[var(--radius-Apple-md)] bg-[var(--bg-secondary)] border border-[var(--border-color)]">
              {t('pages.database.chartRenderError')}
            </div>
          )}
        >
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <OBDistributionChart data={overviewData.ob_distribution || {}} loading={loading} />
            <DLDistributionChart data={overviewData.dl_distribution || {}} loading={loading} />
            <SeqLengthDistributionChart data={overviewData.seq_length_distribution || {}} loading={loading} />
          </div>
        </ErrorBoundary>

        {/* Row 5: 最近活动时间线 */}
        <ActivityTimeline records={recentActivities} />

        {/* 底部信息栏 */}
        <div className="flex items-center justify-between text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] px-1">
          <span>{t('pages.database.statHerbCategories', { count: summary.category_count ?? 0 })}</span>
          <span>{t('pages.database.statActivityTypes', { count: summary.activity_type_count ?? 0 })}</span>
          <span>{t('pages.database.lastUpdated')}: {overviewData.timestamp || t('pages.database.unknown')}</span>
        </div>
      </div>
    );
  };

  // ---- 排行榜表头组件 ----
  const RankingHeader = React.memo(
    ({
      tabConfig,
      subTab,
      totalCount,
    }: {
      tabConfig: (typeof RANKING_TABS)[0];
      subTab: RankingSubTab;
      totalCount: number;
    }) => {
      const Icon = tabConfig.icon;
      return (
        <div className={`px-6 py-4 border-b border-[var(--border-color)] bg-gradient-to-r ${tabConfig.bgGradient}`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-[var(--space-apple-sm)]">
              <Icon className={`w-5 h-5 ${tabConfig.color}`} />
              <h3 className="text-[15px] font-bold tracking-tight text-[var(--text-primary)]">
                {subTab === 'food-homology' ? t('pages.database.rankFoodHomologyTitle') : t('pages.database.rankActivePeptidesTitle')}
              </h3>
              <span className="px-2 py-0.5 text-xs font-semibold uppercase tracking-wider bg-[var(--bg-secondary)]/80 rounded-[var(--radius-Apple-sm)] text-[var(--text-muted)] border border-[var(--border-color)]">
                TOP {Math.min(totalCount, 20)}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t('pages.database.realtimeData')}</span>
            </div>
          </div>
        </div>
      );
    },
  );
  RankingHeader.displayName = 'RankingHeader';

  // ---- Tab 2: 热门排行（深度开发版）----
  const renderRankingTab = () => {
    const currentData = rankingSubTab === 'food-homology' ? foodHomologyRanking : activePeptideRanking;
    const currentTabConfig = RANKING_TABS.find((t) => t.key === rankingSubTab)!;

    const RankingSkeleton = () => (
      <div className="space-y-[var(--space-apple-sm)] p-[var(--space-apple-lg)]">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 animate-pulse">
            <div className="w-9 h-9 rounded-[var(--radius-Apple-sm)] bg-[var(--border-color)] shrink-0" />
            <div className="flex-1 space-y-2">
              <div className={`h-4 bg-[var(--border-color)] rounded ${i % 3 === 0 ? 'w-2/5' : i % 3 === 1 ? 'w-1/3' : 'w-1/2'}`} />
              <div className="h-3 bg-[var(--bg-tertiary)] rounded w-3/5" />
            </div>
            <div className="w-16 h-6 bg-[var(--border-color)] rounded-[var(--radius-pill)]" />
          </div>
        ))}
      </div>
    );

    return (
      <div className="space-y-5">
        {/* 子标签切换器 + 统计信息 */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          {/* 左侧：子标签 */}
          <div className="flex items-center gap-1 bg-[var(--bg-tertiary)]/80 rounded-[var(--radius-Apple-md)] p-1 shadow-inner">
            {RANKING_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = rankingSubTab === tab.key;
              return (
                <button
                  key={tab.key}
                  onClick={() => {
                    setRankingSubTab(tab.key);
                    fetchRankingData(tab.key);
                  }}
                  className={`relative flex items-center gap-2 px-[var(--space-apple-md)] py-2.5 text-sm font-semibold rounded-[var(--radius-Apple-sm)] transition-all duration-200 ${
                    isActive
                      ? 'bg-[var(--bg-secondary)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]/50'
                  }`}
                >
                  <Icon className={`w-[17px] h-[17px] ${isActive ? tab.color : 'text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]'}`} />
                  {t(`pages.database.${tab.labelKey}`)}
                  {isActive && (
                    <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-6 h-0.5 bg-current rounded-[var(--radius-pill)] opacity-60" />
                  )}
                </button>
              );
            })}
          </div>

          {/* 右侧：统计卡片 */}
          {currentData && (
            <div className="flex items-center gap-[var(--space-apple-sm)]">
              <div
                className={`flex items-center gap-2 px-[var(--space-apple-md)] py-2 bg-gradient-to-r ${currentTabConfig.bgGradient} rounded-[var(--radius-Apple-md)] border border-[var(--border-color)]/80`}
              >
                <TrendingUp className={`w-4 h-4 ${currentTabConfig.color}`} />
                <span className="text-sm font-semibold text-[var(--text-primary)]">{t('pages.database.totalPrefix')}</span>
                <span className="text-lg font-bold tabular-nums text-[var(--text-primary)]">
                  {currentData.length}
                </span>
                <span className="text-sm font-medium text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('pages.database.recordsUnit')}</span>
              </div>
              <button
                onClick={() => fetchRankingData(rankingSubTab)}
                disabled={rankingLoading}
                className="inline-flex items-center gap-1.5 px-[var(--space-apple-sm)] py-2 text-[12px] font-semibold text-[var(--text-secondary)] bg-[var(--bg-secondary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-color)] rounded-[var(--radius-Apple-sm)] transition-colors disabled:opacity-40"
              >
                <Loader2 className={`w-3.5 h-3.5 ${rankingLoading ? 'animate-spin' : ''}`} />
                {t('pages.database.refresh')}
              </button>
            </div>
          )}
        </div>

        {/* 排行榜主体 */}
        <div className="bg-[var(--bg-secondary)] rounded-2xl shadow-sm border border-[var(--border-color)] overflow-hidden">
          {/* 表头 */}
          <RankingHeader tabConfig={currentTabConfig} subTab={rankingSubTab} totalCount={currentData?.length ?? 0} />

          {/* 内容区 */}
          {rankingLoading || !currentData ? (
            <RankingSkeleton />
          ) : currentData.length === 0 ? (
            <div className="p-16 text-center">
              <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-[var(--bg-tertiary)] mb-[var(--space-apple-md)]">
                <Trophy className="w-7 h-7 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]" />
              </div>
              <p className="text-sm font-medium text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('pages.database.noRankingData')}</p>
              <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mt-1">{t('pages.database.noRankingDataHint')}</p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-color)]">
              {currentData.map((item, index) => {
                const rank = index + 1;
                const isTop3 = rank <= 3;
                const isHovered = hoveredRankItem === index;

                if (rankingSubTab === 'food-homology') {
                  const herb = item as FoodHomologyRankItem;
                  return (
                    <div
                      key={herb.name_cn}
                      className={`group relative flex items-center gap-4 px-6 py-3.5 transition-all duration-200 cursor-pointer ${
                        isHovered ? 'bg-[var(--color-secondary-container)]/60' : 'hover:bg-[var(--bg-tertiary)]/50'
                      }`}
                      onMouseEnter={() => setHoveredRankItem(index)}
                      onMouseLeave={() => setHoveredRankItem(null)}
                      onClick={() => onHerbClick?.(herb.name_cn)}
                    >
                      {/* 排名徽章 */}
                      <div
                        className={`shrink-0 w-9 h-9 rounded-[var(--radius-Apple-md)] flex items-center justify-center text-sm font-bold transition-transform duration-200 ${
                          isHovered ? 'scale-110' : ''
                        } ${isTop3 ? RANK_BADGE_STYLES[rank] : 'bg-[var(--bg-tertiary)] text-[var(--text-muted)]'}`}
                      >
                        {isTop3 ? <Medal className="w-4 h-4" /> : <span className="tabular-nums">{rank}</span>}
                      </div>

                      {/* 名称与分类 */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[14px] text-[var(--text-primary)] truncate group-hover:text-[var(--color-secondary-text)] transition-colors">
                            {herb.name_cn}
                          </span>
                          {herb.is_food_homology && (
                            <span className="shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 text-xs font-semibold bg-[var(--color-primary-container)] text-[var(--color-primary-text)] rounded border border-[var(--color-success-border)]">
                              <Leaf className="w-2.5 h-2.5" />
                              {t('pages.database.badgeHomology')}
                            </span>
                          )}
                          {isTop3 && (
                            <Crown
                              className={`w-3.5 h-3.5 shrink-0 ${rank === 1 ? 'text-[var(--color-warning-text)]' : rank === 2 ? 'text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]' : 'text-[var(--color-warning-text)]'}`}
                            />
                          )}
                        </div>
                        <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mt-0.5 truncate">
                          {herb.category} · {herb.name_latin}
                        </p>
                      </div>

                      {/* 核心指标 */}
                      <div className="hidden md:flex items-center gap-5 shrink-0">
                        <div className="text-right">
                          <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] leading-none mb-0.5">OB%</p>
                          <p className="text-[14px] font-bold text-[var(--color-primary-text)] tabular-nums font-mono">
                            {Number(herb.ob_percent).toFixed(1)}
                          </p>
                        </div>
                        <div className="w-px h-7 bg-[var(--bg-tertiary)]" />
                        <div className="text-right">
                          <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] leading-none mb-0.5">{t('pages.database.colCompound')}</p>
                          <p className="text-[14px] font-semibold text-[var(--color-secondary-text)] tabular-nums">{herb.compound_count}</p>
                        </div>
                        <div className="w-px h-7 bg-[var(--bg-tertiary)]" />
                        <div className="text-right">
                          <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] leading-none mb-0.5">{t('pages.database.colHeatScore')}</p>
                          <p className="text-sm font-medium text-[var(--color-warning-text)] tabular-nums">
                            {Math.round(herb.heat_score)}
                          </p>
                        </div>
                      </div>

                      {/* 移动端简化指标 */}
                      <div className="flex md:hidden items-center gap-2 shrink-0">
                        <span className="px-2 py-1 text-xs font-bold bg-[var(--color-primary-container)] text-[var(--color-primary-text)] rounded-[var(--radius-Apple-sm)] tabular-nums font-mono">
                          OB {Number(herb.ob_percent).toFixed(1)}%
                        </span>
                      </div>

                      {/* 箭头 */}
                      <ChevronRight
                        className={`w-4 h-4 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] transition-all duration-200 ${isHovered ? 'translate-x-0.5 text-[var(--color-secondary-text)] opacity-100' : 'opacity-0'}`}
                      />
                    </div>
                  );
                } else {
                  const peptide = item as ActivePeptideRankItem;
                  return (
                    <div
                      key={`${peptide.sequence}-${index}`}
                      className={`group relative flex items-center gap-4 px-6 py-3.5 transition-all duration-200 cursor-pointer ${
                        isHovered ? 'bg-[var(--color-accent-container)]/60' : 'hover:bg-[var(--bg-tertiary)]/50'
                      }`}
                      onMouseEnter={() => setHoveredRankItem(index)}
                      onMouseLeave={() => setHoveredRankItem(null)}
                      onClick={() => onPeptideClick?.(peptide.sequence)}
                    >
                      {/* 排名徽章 */}
                      <div
                        className={`shrink-0 w-9 h-9 rounded-[var(--radius-Apple-md)] flex items-center justify-center text-sm font-bold transition-transform duration-200 ${
                          isHovered ? 'scale-110' : ''
                        } ${isTop3 ? RANK_BADGE_STYLES[rank] : 'bg-[var(--bg-tertiary)] text-[var(--text-muted)]'}`}
                      >
                        {isTop3 ? <Medal className="w-4 h-4" /> : <span className="tabular-nums">{rank}</span>}
                      </div>

                      {/* 序列与来源 */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-[14px] text-[var(--text-primary)] tracking-tight truncate group-hover:text-[var(--color-accent-text)] transition-colors">
                            {peptide.sequence}
                          </span>
                          {isTop3 && (
                            <Crown
                              className={`w-3.5 h-3.5 shrink-0 ${rank === 1 ? 'text-[var(--color-warning-text)]' : rank === 2 ? 'text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]' : 'text-[var(--color-warning-text)]'}`}
                            />
                          )}
                        </div>
                        <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mt-0.5 truncate flex items-center gap-1">
                          <Beaker className="w-3 h-3" />
                          {peptide.source_protein} · {peptide.hydrolysis_enzyme}
                        </p>
                      </div>

                      {/* 核心指标 */}
                      <div className="hidden lg:flex items-center gap-5 shrink-0">
                        <div className="text-right">
                          {(() => {
                            // 诚实前缀：measure_type 非空且≠UNSPECIFIED 才显示其 label，否则不显示前缀（不猜成 IC50）
                            const ra = resolveActivity(peptide);
                            const label = ra.measureType !== 'UNSPECIFIED' ? ra.measureLabel : '';
                            const unit = ra.valueUnit ?? peptide.activity_unit ?? '';
                            return (
                              <>
                                <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] leading-none mb-0.5">
                                  {label || '\u00A0'}
                                </p>
                                <p className="text-[14px] font-bold text-[var(--color-accent-text)] tabular-nums font-mono">
                                  {peptide.activity_value}
                                  <span className="text-xs font-normal ml-0.5 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                                    {unit}
                                  </span>
                                </p>
                              </>
                            );
                          })()}
                        </div>
                        <div className="w-px h-7 bg-[var(--bg-tertiary)]" />
                        <div className="text-right">
                          <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] leading-none mb-0.5">{t('pages.database.colMolWeight')}</p>
                          <p className="text-[14px] font-semibold text-[var(--text-secondary)] tabular-nums">
                            {peptide.molecular_weight?.toFixed(0) || '-'}
                          </p>
                        </div>
                        <div className="w-px h-7 bg-[var(--bg-tertiary)]" />
                        <div className="text-right">
                          <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] leading-none mb-0.5">{t('pages.database.colLength')}</p>
                          <p className="text-[14px] font-medium text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] tabular-nums">{peptide.seq_length}aa</p>
                        </div>
                      </div>

                      {/* 移动端/平板简化 */}
                      <div className="flex lg:hidden items-center gap-2 shrink-0">
                        <span className="px-2 py-1 text-xs font-bold bg-[var(--color-accent-container)] text-[var(--color-accent-text)] rounded-[var(--radius-Apple-sm)] tabular-nums font-mono">
                          {(() => {
                            // 诚实前缀：measure_type 非空且≠UNSPECIFIED 才显示其 label（不猜成 IC50）
                            const ra = resolveActivity(peptide);
                            const label = ra.measureType !== 'UNSPECIFIED' ? ra.measureLabel : '';
                            const unit = ra.valueUnit ?? peptide.activity_unit ?? '';
                            return (
                              <>
                                {label ? `${label} ` : ''}
                                {peptide.activity_value}
                                {unit}
                              </>
                            );
                          })()}
                        </span>
                      </div>

                      {/* 箭头 */}
                      <ChevronRight
                        className={`w-4 h-4 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] transition-all duration-200 ${isHovered ? 'translate-x-0.5 text-[var(--color-accent-text)] opacity-100' : 'opacity-0'}`}
                      />
                    </div>
                  );
                }
              })}
            </div>
          )}

          {/* 底部信息栏 */}
          {currentData && currentData.length > 0 && (
            <div className="px-6 py-[var(--space-apple-md)] bg-[var(--bg-tertiary)]/80 border-t border-[var(--border-color)] flex items-center justify-between text-xs text-[var(--text-muted)]">
              <div className="flex items-center gap-4">
                <span className="flex items-center gap-1">
                  <Flame className="w-3 h-3 text-[var(--color-warning-text)]" />
                  {t('pages.database.rankHeatNote')}
                </span>
                {rankingSubTab === 'food-homology' && (
                  <span className="flex items-center gap-1">
                    <Leaf className="w-3 h-3 text-[var(--color-primary-text)]" />
                    {t('pages.database.rankFoodOnlyNote')}
                  </span>
                )}
              </div>
              <span className="tabular-nums">
                {t('pages.database.updatedAt', { time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) })}
              </span>
            </div>
          )}
        </div>
      </div>
    );
  };

  // ---- Tab 3: 关联分析 ----
  const renderTrendsTab = () => {
    if (!trendData) return <div className="p-10 text-center text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('pages.database.noDataAvailable')}</div>;

    return (
      <div className="space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-md)] shadow-sm border border-[var(--border-color)] p-[var(--space-apple-md)]">
            <h4 className="text-xs font-semibold text-[var(--text-secondary)] mb-2">{t('pages.database.chartObVsDl')}</h4>
            <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
              {t('pages.database.trendObDesc', { count: (trendData.ob_dl_scatter || []).length })}
            </p>
          </div>
          <div className="bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-md)] shadow-sm border border-[var(--border-color)] p-[var(--space-apple-md)]">
            <h4 className="text-xs font-semibold text-[var(--text-secondary)] mb-2">{t('pages.database.chartMwVsActivity')}</h4>
            <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
              {t('pages.database.trendMwDesc', { count: (trendData.mw_activity_scatter || []).length })}
            </p>
          </div>
          <div className="bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-md)] shadow-sm border border-[var(--border-color)] p-[var(--space-apple-md)]">
            <h4 className="text-xs font-semibold text-[var(--text-secondary)] mb-2">{t('pages.database.chartCategoryEffect')}</h4>
            <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
              {t('pages.database.trendCatDesc', { count: (trendData.category_effect_heatmap || []).length })}
            </p>
          </div>
        </div>

        <div className="bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-md)] shadow-sm border border-[var(--border-color)] p-5">
          <h3 className="text-sm font-semibold tracking-tight text-[var(--text-primary)] mb-[var(--space-apple-sm)]">{t('pages.database.trendsTabNote')}</h3>
          <div className="space-y-2 text-sm">
            {Object.entries(trendData.analysis_notes || {}).map(([key, note]) => (
              <div key={key} className="flex items-center gap-2 text-[var(--text-secondary)]">
                <span className="w-2 h-2 rounded-[var(--radius-pill)] bg-[var(--color-secondary)]" />
                <span className="font-medium">{key}:</span>
                <span className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{note}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  // ---- Tab 4: 数据质量 ----
  const renderQualityTab = () => {
    if (!qualityData?.herb_data || !qualityData.peptide_data)
      return <div className="p-10 text-center text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('pages.database.noDataAvailable')}</div>;

    const statusColors: Record<string, string> = {
      A: 'bg-[var(--color-success-container)] text-[var(--color-success-text)]',
      B: 'bg-[var(--color-secondary-container)] text-[var(--color-secondary-text)]',
      C: 'bg-[var(--color-warning-container)] text-[var(--color-warning-text)]',
      D: 'bg-[var(--color-error-container)] text-[var(--color-error-text)]',
    };

    const gradeColor = (grade: string) => {
      if (grade === 'A') return 'text-[var(--color-success-text)]';
      if (grade === 'B') return 'text-[var(--color-secondary-text)]';
      if (grade === 'C') return 'text-[var(--color-warning-text)]';
      return 'text-[var(--color-error-text)]';
    };

    return (
      <div className="space-y-5">
        <div
          className={`rounded-[var(--radius-Apple-md)] p-[var(--space-apple-lg)] text-center ${
            (qualityData.overall_score ?? 0) >= 85
              ? 'bg-[var(--color-success-container)] border-2 border-[var(--color-success-border)]'
              : (qualityData.overall_score ?? 0) >= 70
                ? 'bg-[var(--color-warning-container)] border-2 border-[var(--color-warning-border)]'
                : 'bg-[var(--color-error-container)] border-2 border-[var(--color-error-border)]'
          }`}
        >
          <p className="text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mb-1">{t('pages.database.overallQualityScore')}</p>
          <p
            className={`text-5xl font-bold ${gradeColor((qualityData.overall_score ?? 0) >= 85 ? 'A' : (qualityData.overall_score ?? 0) >= 70 ? 'B' : 'C')}`}
          >
            {qualityData.overall_score ?? 0}
          </p>
          <p className="text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mt-1">
            {t('pages.database.herbQuality')}: {qualityData.herb_data.quality_score ?? 0} ({qualityData.herb_data.grade || 'N/A'}) | {t('pages.database.peptideQuality')}: {' '}
            {qualityData.peptide_data.quality_score ?? 0} ({qualityData.peptide_data.grade || 'N/A'})
          </p>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          <div className="bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-md)] shadow-sm border border-[var(--border-color)] p-5">
            <div className="flex items-center justify-between mb-[var(--space-apple-md)]">
              <h3 className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">{t('pages.database.herbDataQuality')}</h3>
              <span className={`text-xs px-2 py-1 rounded-[var(--radius-pill)] ${statusColors[qualityData.herb_data.grade || 'D']}`}>
                Grade {qualityData.herb_data.grade || 'N/A'}
              </span>
            </div>
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('pages.database.totalRecords')}</span>
                <span className="font-medium">{qualityData.herb_data.total_records ?? 0}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('pages.database.completenessRate')}</span>
                <span className="font-medium text-[var(--color-secondary-text)]">{qualityData.herb_data.quality_score ?? 0}%</span>
              </div>
              {qualityData.herb_data.health_indicators && (
                <>
                  <div className="flex justify-between text-sm">
                    <span className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('pages.database.withCompoundData')}</span>
                    <span className="font-medium">
                      {qualityData.herb_data.health_indicators.with_compounds || 0} {t('pages.database.unitRecord')}
                    </span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('pages.database.withTargetData')}</span>
                    <span className="font-medium">{qualityData.herb_data.health_indicators.with_targets || 0} {t('pages.database.unitRecord')}</span>
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-md)] shadow-sm border border-[var(--border-color)] p-5">
            <div className="flex items-center justify-between mb-[var(--space-apple-md)]">
              <h3 className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">{t('pages.database.peptideDataQuality')}</h3>
              <span className={`text-xs px-2 py-1 rounded-[var(--radius-pill)] ${statusColors[qualityData.peptide_data.grade || 'D']}`}>
                Grade {qualityData.peptide_data.grade || 'N/A'}
              </span>
            </div>
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('pages.database.totalRecords')}</span>
                <span className="font-medium">{qualityData.peptide_data.total_records ?? 0}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('pages.database.completenessRate')}</span>
                <span className="font-medium text-[var(--color-secondary-text)]">{qualityData.peptide_data.quality_score ?? 0}%</span>
              </div>
              {qualityData.peptide_data.health_indicators && (
                <>
                  <div className="flex justify-between text-sm">
                    <span className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('pages.database.withActivityValue')}</span>
                    <span className="font-medium">
                      {qualityData.peptide_data.health_indicators.has_activity_value || 0} {t('pages.database.unitRecord')}
                    </span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('pages.database.aceInhibitoryPeptides')}</span>
                    <span className="font-medium">
                      {qualityData.peptide_data.health_indicators.ace_inhibitory_count || 0} {t('pages.database.unitRecord')}
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-md)] shadow-sm border border-[var(--border-color)] p-5">
          <h3 className="text-sm font-semibold tracking-tight text-[var(--text-primary)] mb-[var(--space-apple-sm)]">{t('pages.database.optimizationTips')}</h3>
          <ul className="space-y-2">
            {(qualityData.recommendations || []).map((suggestion, i) => (
              <li key={i} className="flex items-start gap-2 text-sm">
                <span className="mt-1 w-1.5 h-1.5 rounded-[var(--radius-pill)] flex-shrink-0 bg-[var(--color-secondary-container)]" />
                <span className="text-[var(--text-secondary)]">{suggestion}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  };

  // ---- 工具栏 ----
  return (
    <div className="w-full">
      {/* A-22：页面唯一 h1 是 DatabasePage 的「数据库检索中心」，而本组件所有卡片标题
          都是 h3 —— 大纲直接从 1 跳到 3。补一个屏幕阅读器可见的 h2 作为本区块标题，
          使层级回到 h1 → h2 → h3（WCAG 1.3.1 / 2.4.6）。 */}
      <h2 className="sr-only">{t('pages.database.srOverviewTitle', { tab: (() => { const cur = TABS.find((tb) => tb.key === activeTab); return cur ? t(`pages.database.${cur.labelKey}`) : ''; })() })}</h2>
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-1 bg-[var(--bg-tertiary)]/80 rounded-[var(--radius-Apple-md)] p-1 shadow-inner">
          {TABS.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              /* A-22：原 px-[var(--space-apple-md)] py-2 实测只有 87×36，低于 WCAG 2.5.5 的 44×44。
                 补 inline-flex + min-h-[44px]，视觉内边距不变。 */
              className={`relative inline-flex items-center px-[var(--space-apple-md)] py-2 min-h-[44px] text-sm font-semibold rounded-[var(--radius-Apple-sm)] transition-all duration-200 tracking-tight ${
                activeTab === tab.key
                  ? 'bg-[var(--bg-secondary)] text-[var(--color-secondary-text)] shadow-sm'
                  : 'text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]/50'
              }`}
            >
              {t(`pages.database.${tab.labelKey}`)}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-[var(--space-apple-sm)]">
          {/* A-22：原为 20px 高的裸 label，命中区太小；补 min-h-[44px]（WCAG 2.5.5）。 */}
          <label className="flex items-center gap-2 cursor-pointer select-none group/refresh min-h-[44px] min-w-[44px]">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              /* A-22：原生复选框自身没有文本，屏幕阅读器只能读到「复选框」，
                 补 aria-label 让控件有可读名称（WCAG 4.1.2）。 */
              aria-label={t('pages.database.autoRefreshLabel')}
              className="w-[15px] h-[15px] rounded border-[var(--border-color)] text-[var(--color-secondary-text)] cursor-pointer accent-secondary-600 mt-px"
            />
            <span className="text-sm text-[var(--text-secondary)] font-medium group-hover/refresh:text-[var(--text-primary)] transition-colors">
              {t('pages.database.autoRefreshLabel')}
            </span>
          </label>

          <span className="text-xs text-[var(--text-muted)] font-mono tabular-nums px-1.5 py-0.5 bg-[var(--bg-tertiary)] rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)]">
            60s
          </span>

          <div className="w-px h-4 bg-[var(--border-color)]" />

          <button
            onClick={fetchAllData}
            disabled={loading}
            /* A-22：12.5px 不在排版令牌档位内（令牌为 12/14/15/16/17/18…），
               且实测 69×32 未达 44×44。统一改 text-xs(12px) + min-h-[44px]。 */
            className="inline-flex items-center gap-1.5 px-[var(--space-apple-sm)] py-1.5 min-h-[44px] text-xs font-semibold text-[var(--color-secondary-text)] bg-[var(--color-secondary-container)] hover:bg-[var(--color-secondary-container)] disabled:opacity-40 rounded-[var(--radius-Apple-sm)] transition-colors duration-150 active:bg-[var(--color-secondary-container)]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {loading ? t('pages.database.refreshing') : t('pages.database.refresh')}
          </button>

          {lastRefresh && (
            <span className="text-[12px] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-normal tabular-nums flex items-center gap-1.5 ml-0.5">
              <span className="relative flex h-1.5 w-1.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-[var(--radius-pill)] bg-[var(--color-primary)] opacity-75"></span>
                <span className="relative inline-flex rounded-[var(--radius-pill)] h-1.5 w-1.5 bg-[var(--color-primary-container)]"></span>
              </span>
              {lastRefresh.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
        </div>
      </div>

      {error && (
        <div className="mb-[var(--space-apple-md)] px-[var(--space-apple-md)] py-[var(--space-apple-md)] bg-[var(--color-error-container)] border border-[var(--color-error-border)] rounded-[var(--radius-Apple-sm)] text-sm text-[var(--color-error-text)]">{error}</div>
      )}

      <div className="min-h-[400px]">{renderContent()}</div>
    </div>
  );
}
