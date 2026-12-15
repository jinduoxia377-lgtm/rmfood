/**
 * HeroMetricsBar — Hero 底部全宽指标浮标
 *
 * 从 Hero.tsx 拆出（v11 性能优化）：
 *   - 纯静态指标列表（4 项）
 *   - 无状态，无副作用
 *
 * i18n：数值（106 / 1,215 / 6 / 7）是跨语言不变量，只有单位标签走 t()。
 */
import { useTranslation } from 'react-i18next';

/** 指标定义：数值 + 单位标签键。数值与 languages 无关，故仍写在代码里。 */
const METRICS: { value: string; labelKey: string }[] = [
  { value: '106',   labelKey: 'pages.landing.metrics.legalItems' },
  { value: '1,215', labelKey: 'pages.landing.metrics.entityNodes' },
  { value: '6',     labelKey: 'pages.landing.metrics.dataSources' },
  { value: '7',     labelKey: 'pages.landing.metrics.engines' },
];

/** 四个圆点各自的取色（沿用原有 tertiary 色语义） */
const DOT_COLORS = [
  'var(--color-primary-700, #047857)',
  'var(--color-accent-700, #6d28d9)',
  'var(--color-secondary-700, #1d4ed8)',
  'var(--color-warning-700, #b45309)',
];

export default function HeroMetricsBar() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center justify-center gap-[var(--space-apple-sm)] mt-8 pt-6 border-t" style={{ borderColor: 'var(--color-neutral-200, #e2e8f0)' }}>
      {METRICS.map((m, i) => (
        <span key={m.labelKey} className="lp-hero-metric">
          <span aria-hidden="true" style={{ color: DOT_COLORS[i] }}>●</span>
          <strong>{m.value}</strong> {t(m.labelKey)}
        </span>
      ))}
    </div>
  );
}
