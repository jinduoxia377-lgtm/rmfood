/**
 * Algorithms 组件 v1 — 算法引擎展示区块
 *
 * 内容结构：
 *   1. 标题区
 *   2. 7 大优化算法引擎卡片（2列网格）
 *   3. 5 种协同作用机制（带公式）
 *   4. 性能基准数据表
 */
import { useState } from 'react';
import { Reveal } from '../shared/Reveal';
import {
  algorithms, synergyMechanisms, performanceMetrics,
  getAlgoIcon, type Algorithm, type AlgoCategory,
} from '../data/algorithms';
import { ChevronDown, ChevronUp, Copy, Check, ArrowRight } from 'lucide-react';

// ── 维度标签映射 ─────────────────────────────────────────────────
const ALGO_COLORS: Record<AlgoCategory, {
  primary: string;
  primaryLight: string;
  primaryBorder: string;
  primaryRGB: string;
  /** P0 对比度修复：文本专用深色（白底 4.5:1+） */
  primaryText: string;
}> = {
  optimizer: {
    primary: 'var(--color-primary-600, #059669)',
    primaryLight: 'var(--color-success-50, #ecfdf5)',
    primaryBorder: 'var(--color-success-200, #a7f3d0)',
    primaryRGB: '5,150,105',
    primaryText: 'var(--color-primary-700, #047857)',
  },
};

// ── 算法卡片 ─────────────────────────────────────────────────────
function AlgoCard({ algo, index }: { algo: Algorithm; index: number }) {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const cfg = ALGO_COLORS[algo.category];
  const IconComp = getAlgoIcon(algo.icon);

  const handleCopy = () => {
    if (algo.backendClass) {
      navigator.clipboard.writeText(algo.backendClass).catch(() => {});
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  return (
    <Reveal delay={`lp-reveal-delay-${(index % 3) + 1}`}>
      <div
        className="lp-card-hover rounded-[var(--radius-Apple-sm)] overflow-hidden transition-all duration-200"
        style={{
          border: '1px solid var(--color-neutral-200, #e2e8f0)',
          background: 'var(--bg-surface-container)',
        }}
      >
        {/* 顶部色条 */}
        <div className="h-0.5 w-full" style={{ background: `color-mix(in srgb, ${cfg.primary} 60%, transparent)` }} />

        <div className="p-[var(--space-apple-lg)]">
          {/* 头部 */}
          <div className="flex items-start gap-[var(--space-apple-sm)] mb-[var(--space-apple-sm)]">
            <div
              className="w-8 h-8 rounded-[var(--radius-Apple-sm)] flex items-center justify-center shrink-0"
              style={{ background: cfg.primaryLight, color: cfg.primaryText, border: `1px solid ${cfg.primaryBorder}` }}
            >
              {/* eslint-disable-next-line react-hooks/static-components */}
              <IconComp size={15} strokeWidth={1.8} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-0.5">
                <h3 className="text-[16px] font-semibold text-neutral-900">{algo.title}</h3>
                {algo.metric && (
                  <span className="lp-caption font-mono shrink-0" style={{ color: 'var(--color-primary-700, #047857)' }}>
                    {algo.metric.value}
                  </span>
                )}
              </div>
              <div className="text-[12px] font-mono text-[var(--text-secondary)]">{algo.subtitle}</div>
            </div>
          </div>

          {/* 描述 */}
          <p className="text-[14px] leading-[1.7] text-[var(--text-secondary)] mb-[var(--space-apple-sm)]">
            {algo.desc}
          </p>

          {/* 技术标签 */}
          <div className="flex flex-wrap gap-1 mb-[var(--space-apple-sm)]">
            {algo.tech.map((t) => (
              <span
                key={t}
                className="text-[12px] px-1.5 py-0.5 rounded font-mono"
                style={{ background: cfg.primaryLight, color: cfg.primaryText, border: `1px solid ${cfg.primaryBorder}` }}
              >
                {t}
              </span>
            ))}
          </div>

          {/* 适用场景（展开时显示） */}
          {expanded && algo.applicable && (
            <div className="mb-[var(--space-apple-sm)] pt-3" style={{ borderTop: '1px solid var(--color-neutral-100, #f1f5f9)' }}>
              <div className="text-[12px] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mb-1.5">适用场景</div>
              <div className="flex flex-wrap gap-1">
                {algo.applicable.map((s) => (
                  <span
                    key={s}
                    className="text-[12px] px-2 py-0.5 rounded"
                    style={{ background: 'var(--color-neutral-50, #f8fafc)', color: 'var(--color-neutral-600, #475569)', border: '1px solid var(--color-neutral-200, #e2e8f0)' }}
                  >
                    {s}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* 后端类名 + 展开按钮 */}
          <div className="flex items-center justify-between pt-2" style={{ borderTop: '1px solid var(--color-neutral-100, #f1f5f9)' }}>
            <div className="flex items-center gap-1.5">
              {algo.backendClass && (
                <button
                  onClick={handleCopy}
                  aria-label="复制类名"
                  className="flex items-center gap-1 text-[12px] font-mono px-2 min-h-[44px] rounded transition-colors"
                  style={{ color: 'var(--text-secondary)', background: 'transparent', border: 'none' }}
                  title="复制类名"
                >
                  <span className="truncate max-w-[140px]">{algo.backendClass}</span>
                  {copied
                    ? <Check size={11} style={{ color: 'var(--color-primary-700, #047857)' }} />
                    : <Copy size={11} />}
                </button>
              )}
            </div>
            <button
              onClick={() => setExpanded(!expanded)}
              aria-expanded={expanded}
              className="flex items-center gap-0.5 text-[12px] text-[var(--text-secondary)] hover:text-neutral-800 transition-colors min-h-[44px] px-1"
            >
              {expanded ? '收起' : '详情'}
              {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </button>
          </div>
        </div>
      </div>
    </Reveal>
  );
}

// ── 协同机制卡片 ──────────────────────────────────────────────────
function SynergyCard({ mech, index }: { mech: typeof synergyMechanisms[0]; index: number }) {
  return (
    <Reveal delay={`lp-reveal-delay-${(index % 3) + 1}`}>
      <div
        className="lp-card-hover rounded-[var(--radius-Apple-sm)] p-[var(--space-apple-md)]"
        style={{ background: 'var(--bg-surface-container)', border: '1px solid var(--color-neutral-200, #e2e8f0)' }}
      >
        <div className="flex items-center justify-between mb-2">
          <h4 className="text-[16px] font-semibold text-neutral-800">{mech.name}</h4>
          <span
            className="text-[12px] font-mono px-1.5 py-0.5 rounded"
            style={{ background: 'var(--color-success-50, #f0fdf4)', color: 'var(--color-primary-700, #047857)', border: '1px solid var(--color-success-200, #bbf7d0)' }}
          >
            权重 {mech.weight}
          </span>
        </div>
        <div
          className="font-mono text-[12px] px-2 py-1.5 rounded mb-2"
          style={{ background: 'var(--color-neutral-900, #0f172a)', color: 'var(--color-success-600, #6ee7b7)', overflowX: 'auto' }}
        >
          {mech.formula}
        </div>
        <p className="text-[14px] leading-[1.65] text-[var(--text-secondary)]">{mech.desc}</p>
      </div>
    </Reveal>
  );
}

// ── 性能表格 ──────────────────────────────────────────────────────
function PerformanceTable() {
  return (
    <Reveal>
      <div
        className="rounded-[var(--radius-Apple-sm)] overflow-x-auto max-w-full"
        style={{ background: 'var(--bg-surface-container)', border: '1px solid var(--color-neutral-200, #e2e8f0)' }}
      >
        <table className="w-full text-[13px] md:text-[12px] border-collapse">
          <thead>
            <tr style={{ background: 'var(--bg-surface-raised)' }}>
              {['操作类型', 'P50', 'P95', 'P99', 'SLA 目标'].map((h) => (
                <th key={h} className="px-[var(--space-apple-sm)] py-2 text-left font-medium text-[var(--text-secondary)] whitespace-nowrap max-md:first:whitespace-normal">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {performanceMetrics.map((m, i) => (
              <tr key={i} style={{ borderBottom: i < performanceMetrics.length - 1 ? '1px solid var(--color-neutral-100, #f1f5f9)' : 'none' }}>
                <td className="px-[var(--space-apple-sm)] py-2 text-[var(--text-primary)] font-medium max-md:whitespace-normal">{m.operation}</td>
                <td className="px-[var(--space-apple-sm)] py-2 font-mono" style={{ color: 'var(--color-primary-700, #047857)' }}>{m.p50}</td>
                <td className="px-[var(--space-apple-sm)] py-2 font-mono" style={{ color: 'var(--color-secondary-700, #1d4ed8)' }}>{m.p95}</td>
                <td className="px-[var(--space-apple-sm)] py-2 font-mono" style={{ color: 'var(--color-warning-700, #b45309)' }}>{m.p99}</td>
                <td className="px-[var(--space-apple-sm)] py-2 font-mono text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{m.sla}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Reveal>
  );
}

// ── 主组件 ────────────────────────────────────────────────────────
export default function Algorithms() {
  const optimizerAlgos = algorithms.filter((a) => a.category === 'optimizer');

  return (
    <section id="algorithms" aria-label="算法引擎与性能基准" className="lp-section--sm" style={{ background: 'var(--bg-surface-container)', borderTop: '1px solid var(--color-neutral-200, #e2e8f0)' }}>
      <div className="max-w-6xl mx-auto px-[var(--space-apple-md)] sm:px-6 lg:px-8">

        {/* 标题区 */}
        <Reveal>
          <div className="mb-10">
            <span className="lp-section-tag block mb-[var(--space-apple-sm)]">算法引擎</span>
            <h2 className="lp-h2 mb-[var(--space-apple-sm)]">
              7 种优化算法 · 5 种协同机制 ·<br className="hidden sm:block" />
              统一调度器
            </h2>
            <p className="lp-body-sm max-w-2xl" style={{ color: 'var(--text-secondary)' }}>
              基于统一优化调度器（UnifiedOptimizer），UCB1 Bandit 在线选择策略并匹配算法引擎。
              5 种协同作用机制量化成分间交互，NSGA-III 支持 8 维目标 Pareto 优化，完整管线 P95 &lt; 3.2s（实验室内部压测示例）。
            </p>
          </div>
        </Reveal>

        {/* 优化算法引擎 */}
        <Reveal>
          <div className="mb-10">
            <div className="flex items-center gap-2 mb-5">
              <span
                className="lp-section-tag px-[var(--space-apple-sm)] py-1.5 shrink-0"
                style={{ background: 'var(--color-success-50, #ecfdf5)', color: 'var(--color-primary-700, #047857)', border: '1px solid var(--color-success-200, #a7f3d0)' }}
              >
                优化算法引擎
              </span>
              <span className="lp-caption text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">7 种求解器 · 统一接口 · 自动策略选择</span>
            </div>
            <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
              {optimizerAlgos.map((algo, i) => (
                <AlgoCard key={algo.id} algo={algo} index={i} />
              ))}
              {/* 第 8 张占位卡：补齐 4×2 网格尾行，作为前往工作台的 CTA（L-2） */}
              <Reveal delay="lp-reveal-delay-1">
                <a
                  href="/dashboard"
                  aria-label="前往工作台查看全部算法"
                  className="group flex flex-col items-center justify-center text-center rounded-[var(--radius-Apple-sm)] border border-dashed h-full min-h-[200px] p-[var(--space-apple-lg)] transition-colors"
                  style={{ borderColor: 'var(--color-neutral-200, #e2e8f0)', background: 'var(--bg-surface-container)' }}
                >
                  <span className="lp-mono text-[12px] text-[color:var(--text-secondary)] mb-1.5">7+ 算法引擎</span>
                  <span className="text-[16px] font-semibold mb-2" style={{ color: 'var(--color-primary-700, #047857)' }}>前往工作台查看全部算法</span>
                  <ArrowRight className="group-hover:translate-x-1 transition-transform" size={15} style={{ color: 'var(--color-primary-700, #047857)' }} />
                </a>
              </Reveal>
            </div>
          </div>
        </Reveal>

        {/* 协同作用机制 */}
        <Reveal>
          <div className="mb-10">
            <div className="flex items-center gap-2 mb-5">
              <span
                className="lp-section-tag px-[var(--space-apple-sm)] py-1.5 shrink-0"
                style={{ background: 'var(--color-success-50, #f0fdf4)', color: 'var(--color-primary-700, #047857)', border: '1px solid var(--color-success-200, #bbf7d0)' }}
              >
                协同机制
              </span>
              <span className="lp-caption text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">5 种数学模型 · 加权综合指数 SI</span>
            </div>
            <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-3 gap-5">
              {synergyMechanisms.slice(0, 5).map((mech, i) => (
                <SynergyCard key={mech.id} mech={mech} index={i} />
              ))}
            </div>
          </div>
        </Reveal>

        {/* 性能基准 */}
        <Reveal>
          <div className="mb-2">
            <div className="flex items-center gap-2 mb-5">
              <span
                className="lp-section-tag px-[var(--space-apple-sm)] py-1.5 shrink-0"
                style={{ background: 'var(--color-secondary-50, #eff6ff)', color: 'var(--color-secondary-700, #1d4ed8)', border: '1px solid var(--color-secondary-200, #bfdbfe)' }}
              >
                性能基准
              </span>
              <span className="lp-caption text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">实验室内部压测示例 · Intel i7 · Python 3.10 · 5 成分配方 · 非生产实测基准</span>
            </div>
            <PerformanceTable />
          </div>
        </Reveal>

      </div>
    </section>
  );
}
