/**
 * DataStatsStrip — /about-platform「真实数据资产」紧凑统计条（M2）
 *
 * 与 /data 页 6 卡网格区分：本页是单行 4 卡紧凑 KPI strip
 * （tcmHerbs / peptides / graphNodes / foodHomology），仅作“数据底座”佐证。
 *
 * 数据纪律（抄 DataAssetsSection 降级语义，绝不 hang）：
 *   - 复用 useHomeKpis()（AbortController + 3000ms 超时，公开接口、无鉴权副作用）。
 *   - isLive=false（未上线/超时/失败/字段非数字）时 liveValues 全为 null
 *     → 4 卡全部回落到 i18n 静态 value，页面始终有数字可渲染。
 *   - label/unit/desc 一律 t()（项目铁律：后端只回数字）。
 *
 * i18n 复用现有 pages.home.dataAssets.items.{0,1,2,3}.*（不新建键）。
 * CSS：hp-kpi-value/hp-kpi-label/hp-kpi-desc 来自 HomePage.css（经 about.css 兜底）。
 */
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Dna, Network, ShieldCheck } from 'lucide-react';
import { useReveal } from '../useReveal';
import { useHomeKpis, formatKpiValue } from '../useHomeKpis';
import '../about.css';

export function DataStatsStrip() {
  const { t } = useTranslation();
  const ref = useReveal<HTMLElement>();
  const { kpis, isLive } = useHomeKpis();

  // 实时数字：仅 4 张 live 卡；isLive=false 时全为 null → 回落 i18n 静态 value。
  const liveValues: (string | null)[] =
    isLive && kpis
      ? [formatKpiValue(kpis.tcmHerbs), formatKpiValue(kpis.peptides), formatKpiValue(kpis.graphNodes), formatKpiValue(kpis.foodHomology)]
      : [null, null, null, null];

  const stats = [
    { icon: BookOpen, idx: 0, value: liveValues[0] },
    { icon: Dna, idx: 1, value: liveValues[1] },
    { icon: Network, idx: 2, value: liveValues[2] },
    { icon: ShieldCheck, idx: 3, value: liveValues[3] },
  ];

  return (
    <section ref={ref} id="about-data" className="hp-section" aria-labelledby="hp-about-data-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 hp-reveal">
          {stats.map(({ icon: Icon, idx, value }) => (
            <div key={idx} className="hp-card hp-about-stats-card">
              <div className="flex items-start justify-between">
                <div>
                  <div className="hp-kpi-value">
                    {value ?? t(`pages.home.dataAssets.items.${idx}.value`)}
                    <span className="text-body font-medium ml-1" style={{ color: 'var(--text-secondary)' }}>
                      {t(`pages.home.dataAssets.items.${idx}.unit`)}
                    </span>
                  </div>
                  <div className="hp-kpi-label">{t(`pages.home.dataAssets.items.${idx}.label`)}</div>
                  <div className="hp-kpi-desc">{t(`pages.home.dataAssets.items.${idx}.desc`)}</div>
                </div>
                <Icon size={22} className="text-[var(--color-primary)] opacity-60 shrink-0" />
              </div>
            </div>
          ))}
        </div>
        <div className="mt-6">
          <Link to="/data" className="inline-flex items-center gap-1.5 text-body-sm font-medium" style={{ color: 'var(--color-primary)' }}>
            {t('pages.home.dataAssets.title')}
            <ArrowRight size={16} />
          </Link>
        </div>
      </div>
    </section>
  );
}
