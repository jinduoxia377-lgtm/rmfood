/**
 * DataFoundationSection — 首页「数据底座」区块（6 类权威数据源）
 *
 * 2026-12 深挖：从静态账本升级为可核快照账本。
 *   - 父级 useHomeKpis 一次拉取（HomePage 传入 kpiState），Hero 证据条与本节共用，避免重复请求；
 *   - KPI 快照时间/缓存 TTL 显示在账本顶部；live 值优先、失败回落静态；
 *   - 每行可展开「口径 / 快照与缓存 / 边界」；官方目录 106 项与平台已标记数分开呈现；
 *   - 不把总量写成“已核验”，不宣称实时监测；国际监管资料行保持“— / 只读参考”。
 *
 * CSS 作用域：sections/data-foundation.css，全部限定 #hp-main.hp-home。
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { SectionShell } from './SectionShell';
import { formatKpiValue, type HomeKpisState } from '../useHomeKpis';
import { KpiSnapshotNote, useKpiSnapshotText } from '../KpiSnapshotNote';

const ITEM_INDEXES = [0, 1, 2, 3, 4, 5] as const;

export function DataFoundationSection({ kpiState }: { kpiState: HomeKpisState }) {
  const { t } = useTranslation();
  const [openRow, setOpenRow] = useState<number | null>(null);
  const snapshotText = useKpiSnapshotText(kpiState);
  const live = kpiState.isLive && kpiState.kpis ? kpiState.kpis : null;

  /* 0–2 用 live；3 保留官方目录 106（官方口径）并把平台已标记数单列；4/5 无公开实时源。 */
  const liveValues: (string | null)[] = [
    live ? formatKpiValue(live.tcmHerbs) : null,
    live ? formatKpiValue(live.peptides) : null,
    live ? formatKpiValue(live.graphNodes) : null,
    null,
    null,
    null,
  ];
  const platformCount = live ? formatKpiValue(live.foodHomology) : '101';
  const nodesText = live ? formatKpiValue(live.graphNodes) : '—';
  const edgesText = live ? formatKpiValue(live.graphEdges) : '—';

  return (
    <SectionShell
      prefix="hp-df"
      baseClass="hp-data-foundation"
      sectionId="hp-data-foundation"
      eyebrow={t('pages.home.dataAssets.eyebrow')}
      title={t('pages.home.dataAssets.title')}
      lead={t('pages.home.dataAssets.lead')}
    >
      <KpiSnapshotNote state={kpiState} className="hp-df-snapshot" />
      <ul className="hp-df-grid">
        {ITEM_INDEXES.map((i) => {
          const isOpen = openRow === i;
          const valueText = liveValues[i] != null
            ? liveValues[i] as string
            : t(`pages.home.dataAssets.items.${i}.value`);
          const labelText = t(`pages.home.dataAssets.items.${i}.label`);
          const scopeText = t(`pages.home.dataAssets.scopes.${i}`, {
            nodes: nodesText,
            edges: edgesText,
            count: platformCount ?? '—',
          });
          const limitText = t(`pages.home.dataAssets.boundaries.${i}`);
          const rowSnapshot = i <= 3
            ? snapshotText
            : t('pages.home.dataAssets.staticRowSnap');
          return (
            <li
              key={i}
              className={`hp-df-card hp-reveal hp-reveal-delay-${(i % 3) + 1}`}
            >
              <div className="hp-df-value">
                <p className="hp-df-value-line">
                  <span className="hp-df-num">{valueText}</span>
                  <span className="hp-df-unit">{t(`pages.home.dataAssets.items.${i}.unit`)}</span>
                </p>
                <button
                  id={`hp-df-toggle-${i}`}
                  type="button"
                  className="hp-df-toggle"
                  aria-expanded={isOpen}
                  aria-controls={`hp-df-detail-${i}`}
                  aria-label={`${t(isOpen ? 'pages.home.dataAssets.detailClose' : 'pages.home.dataAssets.detailOpen')}: ${labelText}`}
                  onClick={() => setOpenRow((curr) => (curr === i ? null : i))}
                >
                  {t(isOpen ? 'pages.home.dataAssets.detailClose' : 'pages.home.dataAssets.detailOpen')}
                  <span aria-hidden="true">{isOpen ? '−' : '+'}</span>
                </button>
              </div>
              <p className="hp-df-label">{labelText}</p>
              <p className="hp-df-desc">
                {t(`pages.home.dataAssets.items.${i}.desc`)}
                {i === 3 && platformCount != null && (
                  <span className="hp-df-platform">
                    {t('pages.home.dataAssets.officialPlatformCount', { count: platformCount })}
                  </span>
                )}
              </p>
              {isOpen && (
                <div
                  id={`hp-df-detail-${i}`}
                  className="hp-df-detail"
                  role="region"
                  aria-labelledby={`hp-df-toggle-${i}`}
                >
                  <dl className="hp-df-detail-list">
                    <div>
                      <dt>{t('pages.home.dataAssets.scopeLabel')}</dt>
                      <dd>{scopeText}</dd>
                    </div>
                    <div>
                      <dt>{t('pages.home.dataAssets.snapLabel')}</dt>
                      <dd>{rowSnapshot}</dd>
                    </div>
                    <div>
                      <dt>{t('pages.home.dataAssets.limitLabel')}</dt>
                      <dd>{limitText}</dd>
                    </div>
                  </dl>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {/* 阶段 2-5 / 2-6：从「数字」升级为「可核证据」。 */}
      <p className="hp-df-grading hp-reveal">
        {t('pages.home.dataAssets.gradingNote')}{' '}
        <Link to="/about-platform" className="hp-df-grading__link">
          {t('pages.home.dataAssets.gradingLink')}
        </Link>
      </p>
    </SectionShell>
  );
}
