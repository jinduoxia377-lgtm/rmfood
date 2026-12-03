/**
 * DataAssetsSection — 首页「数据资产」区块（KPI 实时计数，可降级）
 * 从 HomePage.tsx 原样搬移；保留降级语义：仅卡片 0–3 有公开实时源，
 * isLive=false（未上线/超时/失败）时全为 null → 全部回落到 i18n 静态 value。
 * KPI 拉取逻辑留在 useHomeKpis.ts（此处仅 import，不搬该文件）。
 */
import { useTranslation } from 'react-i18next';
import { BookOpen, Dna, Network, ShieldCheck, Scale, Globe } from 'lucide-react';
import { useReveal } from '../useReveal';
import { useHomeKpis, formatKpiValue } from '../useHomeKpis';

export function DataAssetsSection() {
  const { t } = useTranslation();
  const ref = useReveal<HTMLElement>();
  // 实时计数：仅卡片 0–3 有公开实时源；卡片 4/5（国标 / 国际法规）保持 i18n 静态值。
  // isLive=false（未上线/超时/失败）时，liveValues 全为 null → 全部回落到 i18n 静态 value。
  const { kpis, isLive } = useHomeKpis();
  const liveValues: (string | null)[] =
    isLive && kpis
      ? [
          formatKpiValue(kpis.tcmHerbs),
          formatKpiValue(kpis.peptides),
          formatKpiValue(kpis.graphNodes),
          formatKpiValue(kpis.foodHomology),
          null,
          null,
        ]
      : [null, null, null, null, null, null];

  const dataAssets = [
    { icon: BookOpen, value: liveValues[0] ?? t('pages.home.dataAssets.items.0.value'), unit: t('pages.home.dataAssets.items.0.unit'), label: t('pages.home.dataAssets.items.0.label'), desc: t('pages.home.dataAssets.items.0.desc') },
    { icon: Dna, value: liveValues[1] ?? t('pages.home.dataAssets.items.1.value'), unit: t('pages.home.dataAssets.items.1.unit'), label: t('pages.home.dataAssets.items.1.label'), desc: t('pages.home.dataAssets.items.1.desc') },
    { icon: Network, value: liveValues[2] ?? t('pages.home.dataAssets.items.2.value'), unit: t('pages.home.dataAssets.items.2.unit'), label: t('pages.home.dataAssets.items.2.label'), desc: t('pages.home.dataAssets.items.2.desc') },
    { icon: ShieldCheck, value: liveValues[3] ?? t('pages.home.dataAssets.items.3.value'), unit: t('pages.home.dataAssets.items.3.unit'), label: t('pages.home.dataAssets.items.3.label'), desc: t('pages.home.dataAssets.items.3.desc') },
    { icon: Scale, value: t('pages.home.dataAssets.items.4.value'), unit: t('pages.home.dataAssets.items.4.unit'), label: t('pages.home.dataAssets.items.4.label'), desc: t('pages.home.dataAssets.items.4.desc') },
    { icon: Globe, value: t('pages.home.dataAssets.items.5.value'), unit: t('pages.home.dataAssets.items.5.unit'), label: t('pages.home.dataAssets.items.5.label'), desc: t('pages.home.dataAssets.items.5.desc') },
  ];
  return (
    <section ref={ref} id="data" className="hp-section" aria-labelledby="hp-data-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div className="max-w-2xl mb-10">
          <span className="hp-eyebrow">{t('pages.home.dataAssets.eyebrow')}</span>
          <h2 id="hp-data-title" className="hp-h2">{t('pages.home.dataAssets.title')}</h2>
          <p className="hp-lead">{t('pages.home.dataAssets.lead')}</p>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {dataAssets.map((d, i) => {
            const Icon = d.icon;
            return (
              <div key={d.label} className={`hp-card p-6 hp-reveal hp-reveal-delay-${(i % 3) + 1}`}>
                <div className="flex items-start justify-between">
                  <div>
                    <div className="hp-kpi-value">
                      {d.value}<span className="text-body font-medium ml-1" style={{ color: 'var(--text-secondary)' }}>{d.unit}</span>
                    </div>
                    <div className="hp-kpi-label">{d.label}</div>
                    <div className="hp-kpi-desc">{d.desc}</div>
                  </div>
                  <Icon size={22} className="text-[var(--color-primary)] opacity-60 shrink-0" />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
