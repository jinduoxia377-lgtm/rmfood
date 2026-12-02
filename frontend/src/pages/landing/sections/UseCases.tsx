/**
 * UseCases 组件 v10 — 学术案例研究风格（升级 v10）
 *
 * 升级要点（v10）：
 *   - 背景色从 var(--color-neutral-50, #f8fafc) 改为 #fff（与 DataSources 区分）
 *   - 去掉"应用场景 X"机械编号，改为场景关键词标签
 *   - 圆角 rounded-sm → rounded-[var(--radius-Apple-sm)]
 *   - CTA 文案强化
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { getIcon } from '../shared/iconFactory';
import { Reveal } from '../shared/Reveal';
import {
  sectionLabel, sectionTitle, sectionDesc, useCases, scenarioConfig,
} from '../data/useCases';
import type { Scenario } from '../data/useCases';
import { ChevronRight } from 'lucide-react';
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/shadcn';

/** 场景标签映射：scenario key → 展示标签 */
const SCENARIO_LABELS: Record<Scenario, string> = {
  tcm: '药食同源',
  peptide: '生物活性肽',
  eln: '实验数据管理',
};

function ScenarioCard({ item, index }: { item: (typeof useCases)[0]; index: number }) {
  const [hovered, setHovered] = useState(false);
  const cfg = scenarioConfig[item.scenario as Scenario];
  const IconComp = getIcon(item.icon);

  return (
    <Reveal delay={`lp-reveal-delay-${index + 1}`}>
      <div
        className="lp-card-white relative overflow-hidden transition-all duration-200 cursor-default"
        style={{
          background: 'var(--bg-surface-container)',
          border: `1px solid ${hovered ? `color-mix(in srgb, ${cfg.primary} 40%, transparent)` : 'var(--color-neutral-200, #e2e8f0)'}`,
        }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        {/* 顶部色条（极简，无渐变） */}
        <div className="h-0.5 w-full" style={{ background: `color-mix(in srgb, ${cfg.primary} 50%, transparent)` }} />

        <div className="p-[var(--space-apple-lg)]">
          {/* 场景标识 — 关键词标签替代"应用场景 X" */}
          <div className="flex items-center gap-2.5 mb-[var(--space-apple-md)]">
            <div
              className="w-8 h-8 rounded-[var(--radius-Apple-sm)] flex items-center justify-center shrink-0"
              style={{ background: cfg.primaryLight, color: cfg.primaryText, border: `1px solid ${cfg.primaryBorder}` }}
            >
              {/* eslint-disable-next-line react-hooks/static-components */}
              <IconComp size={15} strokeWidth={1.8} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-0.5">
                <h3 className="text-[16px] font-semibold text-neutral-900 truncate">{item.title}</h3>
                <span
                  className="shrink-0 lp-label px-2 py-0.5 rounded-[var(--radius-Apple-sm)]"
                  style={{ background: cfg.primaryLight, color: cfg.primaryText, border: `1px solid ${cfg.primaryBorder}` }}
                >
                  {SCENARIO_LABELS[item.scenario as Scenario]}
                </span>
              </div>
            </div>
          </div>

          {/* 描述 */}
          <p className="text-[14px] leading-[1.7] text-[var(--text-secondary)] mb-5 min-h-[66px]">
            {item.desc}
          </p>

          {/* 工作流程（如方法学） */}
          <div className="mb-5">
            <div className="lp-caption mb-2.5">
              工作流程
            </div>
            <div className="space-y-[var(--space-apple-sm)]">
              {item.workflow.map((step, i) => (
                <div key={step.label} className="flex items-start gap-2.5">
                  <div
                    className="w-5 h-5 rounded-[var(--radius-Apple-sm)] flex items-center justify-center lp-tiny font-bold shrink-0 mt-0.5"
                    style={{ background: hovered ? cfg.primaryLight : 'var(--color-neutral-100, #f1f5f9)', color: hovered ? cfg.primaryText : 'var(--color-neutral-600, #475569)', border: `1px solid ${cfg.primaryBorder}` }}
                  >
                    {i + 1}
                  </div>
                  <div className="pt-0.5">
                    <div className="lp-label" style={{ color: 'var(--text-primary)' }}>{step.label}</div>
                    <div className="lp-caption">{step.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 指标数据表 */}
          <div className="mb-5">
            <div className="lp-caption mb-2">
              核心指标
            </div>
            <div className="overflow-x-auto max-w-full">
              <table className="w-full text-[12px] border-collapse">
                <tbody>
                  {item.metrics.map((m, i) => (
                    <tr key={m.label} style={{ borderBottom: i < item.metrics.length - 1 ? '1px solid var(--color-neutral-100, #f1f5f9)' : 'none' }}>
                      <td className="py-1 px-2 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{m.label}</td>
                      <td className="py-1 px-2 text-right font-mono font-semibold" style={{ color: 'var(--color-primary-700, #047857)' }}>
                        {m.value}
                        {m.unit && <span className="font-normal text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] ml-0.5">{m.unit}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 反向锚点（仅肽卡片）：互链回同页「食源性多肽原料供应目录」区块，与 Footer /#peptide-materials 互为反向。
              同页（UseCases 与 PeptideMaterials 同在 LandingPage）→ 用纯 hash 平滑滚动。次级 ghost 链接，用场景色，不抢主 CTA。 */}
          {item.scenario === 'peptide' && (
            <a
              href="#peptide-materials"
              className="inline-flex items-center gap-1 mb-5 min-h-[44px] text-[13px] font-medium transition-colors hover:underline underline-offset-2"
              style={{ color: cfg.primary }}
            >
              浏览食源性多肽原料供应目录
              <ChevronRight size={13} />
            </a>
          )}

          {/* CTA */}
          <Dialog>
            <DialogTrigger asChild>
              <button
                type="button"
                className="w-full inline-flex items-center justify-center gap-2 px-[var(--space-apple-sm)] py-2.5 min-h-[44px] rounded-[var(--radius-Apple-sm)] lp-label transition-colors"
                style={{
                  background: hovered ? cfg.primaryLight : 'var(--bg-surface-container)',
                  color: cfg.primaryText,
                  border: `1px solid ${cfg.primaryBorder}`,
                }}
              >
                {item.ctaText}
                <ChevronRight size={12} />
              </button>
            </DialogTrigger>
            <DialogContent size="sm">
              <DialogHeader>
                <DialogTitle>{item.title}</DialogTitle>
                <DialogDescription>{item.desc}</DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Link to="/login" className="w-full sm:w-auto">
                  <Button style={{ background: 'var(--color-neutral-900, #0f172a)' }}>立即体验</Button>
                </Link>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>
    </Reveal>
  );
}

export default function UseCases() {
  const titleLines = sectionTitle.split('\n');

  return (
    <section id="use-cases" aria-label="应用场景案例" className="lp-section--md" style={{ background: 'var(--bg-surface-container)', borderTop: '1px solid var(--color-neutral-200, #e2e8f0)' }}>
      <div className="max-w-6xl mx-auto px-[var(--space-apple-md)] sm:px-6 lg:px-8">

        {/* 标题区 */}
        <Reveal>
          <div className="mb-10">
            <span className="lp-section-tag block mb-[var(--space-apple-sm)]">
              {sectionLabel}
            </span>
            <h2 className="lp-h2 mb-[var(--space-apple-sm)]">
              {titleLines.map((line, i) => (
                <span key={i}>{line}{i < titleLines.length - 1 && <br />} </span>
              ))}
            </h2>
            <p className="lp-body-sm max-w-lg" style={{ color: 'var(--text-secondary)' }}>
              {sectionDesc}
            </p>
          </div>
        </Reveal>

        {/* 三场景卡片 */}
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-3 gap-5">
          {useCases.map((c, i) => (
            <ScenarioCard key={c.id} item={c} index={i} />
          ))}
        </div>

      </div>
    </section>
  );
}
