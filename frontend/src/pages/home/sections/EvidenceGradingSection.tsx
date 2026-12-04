/**
 * EvidenceGradingSection — /about-platform「证据分级」区块（接 type-stats）
 *
 * 独有内容：用从未公开展示过的 GET /api/v1/databases/peptides/type-stats，
 * 诚实展示活性肽库的三级证据强度（文献确证 / PubMed 审计 / 合成未验证）+ 食源占比。
 * 循证克制正面体现：synthetic_unverified / unresolved 不隐藏、不做卖点，如实标注。
 *
 * 数据纪律（抄 DataAssetsSection 降级语义，绝不 hang）：
 *   - 复用 aboutData.useTypeStats()（AbortController + 3000ms 超时，公开接口、无鉴权副作用）。
 *   - 数据 null / 字段缺失 → 回落 i18n 静态文案（不带伪造数字）。
 *   - 数字字段缺失/0 → 隐藏该数字（不显示 0 当卖点）；食源分区缺项隐藏对应徽标。
 *   - label/unit/desc 一律 t()（项目铁律：后端只回数字）。
 *
 * i18n：消费 pages.about.evidence.*（另一路 about-new-i18n 建键，本组件不建键）。
 * CSS：hp-section/hp-eyebrow/hp-h2/hp-lead/hp-card/hp-kpi-*（HomePage.css，经 about.css 兜底）。
 */
import { useTranslation } from 'react-i18next';
import { BookOpen, Microscope, FlaskConical, Leaf, Ban, CircleDashed } from 'lucide-react';
import { useReveal } from '../useReveal';
import { useTypeStats, formatKpiNumber } from '../aboutData';
import '../about.css';

/** 数字字段缺 0/缺失时不显示 0 当卖点：返回 null 由调用方隐藏。（纯函数，非 hook） */
function fmtLevel(n: number | undefined): string | null {
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? formatKpiNumber(n) : null;
}

export function EvidenceGradingSection() {
  const { t } = useTranslation();
  const ref = useReveal<HTMLElement>();
  const stats = useTypeStats();

  const totals = stats?.totals;
  const food = stats?.food_partition;

  // 三级证据：lit_confirmed / pubmed_audited / synthetic_unverified
  const levels = [
    {
      icon: BookOpen,
      value: fmtLevel(totals?.lit_confirmed),
      label: t('pages.about.evidence.levels.litConfirmed.label'),
      desc: t('pages.about.evidence.levels.litConfirmed.desc'),
    },
    {
      icon: Microscope,
      value: fmtLevel(totals?.pubmed_audited),
      label: t('pages.about.evidence.levels.pubmedAudited.label'),
      desc: t('pages.about.evidence.levels.pubmedAudited.desc'),
    },
    {
      icon: FlaskConical,
      value: fmtLevel(totals?.synthetic_unverified),
      label: t('pages.about.evidence.levels.syntheticUnverified.label'),
      desc: t('pages.about.evidence.levels.syntheticUnverified.desc'),
    },
  ];

  // 食源三分区（缺项隐藏，unresolved 诚实展示）
  const partitions = [
    { icon: Leaf, value: fmtLevel(food?.food_derived), label: t('pages.about.evidence.food.foodDerived') },
    { icon: Ban, value: fmtLevel(food?.non_food), label: t('pages.about.evidence.food.nonFood') },
    { icon: CircleDashed, value: fmtLevel(food?.unresolved), label: t('pages.about.evidence.food.unresolved') },
  ].filter((p) => p.value !== null); // 缺 0/缺失 → 隐藏徽标

  return (
    <section ref={ref} id="about-evidence" className="hp-section hp-about-grid-bg" aria-labelledby="hp-about-evidence-title">
      <div className="hp-about-shell max-w-6xl mx-auto px-6 lg:px-8">
        <span className="hp-about-bignum" aria-hidden="true">06</span>
        <div className="max-w-2xl mb-10">
          <span className="hp-eyebrow">{t('pages.about.evidence.eyebrow')}</span>
          <h2 id="hp-about-evidence-title" className="hp-h2">{t('pages.about.evidence.title')}</h2>
          <p className="hp-lead">{t('pages.about.evidence.lead')}</p>
        </div>

        {/* 三级证据强度网格 */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {levels.map((lv, i) => {
            const Icon = lv.icon;
            return (
              <div key={lv.label} className={`hp-card p-6 hp-reveal hp-reveal-delay-${(i % 3) + 1}`}>
                <div className="flex items-start justify-between">
                  <div>
                    <div className={i === 0 ? 'hp-about-kpi-hero' : 'hp-about-kpi-sub'}>
                      {lv.value ?? t('pages.about.evidence.noData')}
                      <span className="text-body-sm font-medium ml-1.5" style={{ color: 'var(--text-secondary)' }}>
                        {t('pages.about.evidence.unitEntries')}
                      </span>
                    </div>
                    <div className="hp-kpi-label">{lv.label}</div>
                    <div className="hp-kpi-desc">{lv.desc}</div>
                  </div>
                  {/* A4 紫色语义：文献确证(BookOpen)=本草墨绿；现代科学核验(Microscope/FlaskConical)=紫 */}
                  <Icon size={22} className={`shrink-0 ${i === 0 ? 'text-[var(--color-primary)]' : 'text-[var(--color-accent)]'} opacity-60`} />
                </div>
                {/* 递进强度条：宽度递减 + 颜色深浅递进，让「分级递进」看得见 */}
                <div className="hp-about-strength" aria-hidden="true">
                  <div className={`hp-about-strength-fill lv${i + 1}`} />
                </div>
              </div>
            );
          })}
        </div>

        {/* 食源占比：真食源 / 非食源 / 待归类（待归类诚实展示，循证克制） */}
        {partitions.length > 0 && (
          <div className="mt-6 pt-6" style={{ borderTop: '1px solid var(--border-color, #e2e8f0)' }}>
            <p className="text-caption mb-3" style={{ color: 'var(--text-secondary)' }}>
              {t('pages.about.evidence.food.scopeNote')}
            </p>
            <div className="flex flex-wrap gap-2.5">
              {partitions.map((p) => {
                const Icon = p.icon;
                return (
                  <span
                    key={p.label}
                    className="inline-flex items-center gap-1.5 text-body-sm font-medium px-3 py-1.5"
                    style={{
                      color: 'var(--text-primary)',
                      background: 'var(--color-primary-50, #ecfdf5)',
                      border: '1px solid var(--border-color, #e2e8f0)',
                      borderRadius: 'var(--radius-Apple-sm)',
                    }}
                  >
                    <Icon size={14} className="text-[var(--color-primary)] opacity-70" />
                    {p.label} · {p.value}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        <p className="text-caption mt-6" style={{ color: 'var(--text-secondary)' }}>
          {t('pages.about.evidence.scopeNote')}
        </p>
      </div>
    </section>
  );
}
