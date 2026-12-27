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
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { SectionShell } from './SectionShell';
import { formatKpiValue, type HomeKpisState } from '../useHomeKpis';
import { KpiSnapshotNote, useKpiSnapshotText } from '../KpiSnapshotNote';

const ITEM_INDEXES = [0, 1, 2, 3, 4, 5] as const;

/* ── 账本分组（2026-12 增补）─────────────────────────────────────────
   问题：6 行平铺 1253px，读者读完知道「有六类源」，却读不到「为什么是这六类」。
   分组只划一条线 —— 法定目录与标准（官方口径） / 平台自有数据。
   这条线是本节最该先说清楚的事：哪些数是国家定的，哪些是我们自己算的。
   下标与 i18n dataAssets.items 同序，改动顺序要同时改这里。 */
type LedgerGroup = 'all' | 'statutory' | 'own';
const STATUTORY_ROWS: ReadonlySet<number> = new Set([3, 4]);
const GROUP_KEYS = ['all', 'statutory', 'own'] as const;

/** 首屏证据条点某一项时，请求账本展开对应行（row 是 0–5 的行下标）。 */
export interface LedgerFocusRequest {
  row: number;
  /** 单调递增的请求号：连点同一项也要重新展开，不能因为 row 没变而被 React 忽略 */
  nonce: number;
}

export function DataFoundationSection({
  kpiState,
  focusRequest,
  onFocusHandled,
}: {
  kpiState: HomeKpisState;
  focusRequest?: LedgerFocusRequest | null;
  onFocusHandled?: () => void;
}) {
  const { t } = useTranslation();
  const [openRow, setOpenRow] = useState<number | null>(null);
  const [tableView, setTableView] = useState(false);
  const [group, setGroup] = useState<LedgerGroup>('all');
  const snapshotText = useKpiSnapshotText(kpiState);
  const live = kpiState.isLive && kpiState.kpis ? kpiState.kpis : null;

  /* 首屏证据条 →「这一行的口径在哪」。
     锚点本身由浏览器完成滚动（scroll-margin-top 让开固定顶栏），
     这里只负责把目标行展开，读者落地即看到口径/快照/边界，而不是还要再点一次。 */
  useEffect(() => {
    if (!focusRequest) return;
    const { row } = focusRequest;
    /* 直达行的目标是卡片视图里的展开按钮；若读者此前切到了表格视图，
       先把视图切回来，否则 scrollIntoView 找不到 hp-df-toggle-{row}。 */
    setTableView(false);
    /* 分组会隐藏其它行：证据条跳转的目标行可能不在当前分组里，先切回「全部」。 */
    setGroup('all');
    setOpenRow(row);
    onFocusHandled?.();
    /* 锚点只会落到节首（#hp-data-foundation），目标行可能在 500px 以下。
       等浏览器完成锚点跳转后再把该行滚到顶栏之下，读者落地即看到「这一行的口径」，
       而不是先看到节标题再自己找行。scroll-margin-block-start 在 CSS 里。
       重试 3 帧：切换视图（表格 → 卡片）后的重渲染可能比第一帧晚，
       第一帧找不到按钮时不能就此放弃滚动。 */
    let raf = 0;
    let tries = 0;
    const scrollToRow = () => {
      const rowEl = document.getElementById(`hp-df-toggle-${row}`)?.closest('li');
      if (rowEl) {
        rowEl.scrollIntoView({ block: 'start' });
        return;
      }
      if (tries < 3) {
        tries += 1;
        raf = window.requestAnimationFrame(scrollToRow);
      }
    };
    raf = window.requestAnimationFrame(scrollToRow);
    return () => window.cancelAnimationFrame(raf);
  }, [focusRequest, onFocusHandled]);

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

  /* 六行数据只算一次，卡片视图与表格视图共用 —— 两种排版必须是同一份数字，
     否则「表格查看」就会变成第二个真相来源（正是这节最怕的事）。 */
  const rows = ITEM_INDEXES.map((i) => ({
    i,
    valueText:
      liveValues[i] != null ? (liveValues[i] as string) : t(`pages.home.dataAssets.items.${i}.value`),
    labelText: t(`pages.home.dataAssets.items.${i}.label`),
    unitText: t(`pages.home.dataAssets.items.${i}.unit`),
    descText: t(`pages.home.dataAssets.items.${i}.desc`),
    scopeText: t(`pages.home.dataAssets.scopes.${i}`, {
      nodes: nodesText,
      edges: edgesText,
      count: platformCount ?? '—',
    }),
    limitText: t(`pages.home.dataAssets.boundaries.${i}`),
    rowSnapshot: i <= 3 ? snapshotText : t('pages.home.dataAssets.staticRowSnap'),
  }));

  /* 分组只在渲染层过滤，不改 rows 本身 —— 表格视图与卡片视图共用同一份结果，
     不会出现「表格 6 行、卡片 2 行」的对不上。 */
  const visibleRows =
    group === 'all'
      ? rows
      : rows.filter((r) => STATUTORY_ROWS.has(r.i) === (group === 'statutory'));

  const countOf = (g: LedgerGroup) =>
    g === 'all'
      ? ITEM_INDEXES.length
      : ITEM_INDEXES.filter((i) => STATUTORY_ROWS.has(i) === (g === 'statutory')).length;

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
      {/* 表格查看：卡片视图适合读，表格视图适合逐行比对口径。
          两者是同一份数据；按钮用 aria-pressed 而不是 aria-expanded，
          因为它切换的是「视图形态」，不是展开一段内容。 */}
      <div className="hp-df-toolbar">
        {/* 口径分组：三个按钮是「筛选器」不是「标签页」——
            它们过滤同一份列表，而不是切换三块内容，
            所以用 role=group + aria-pressed，不用 tablist（后者语义是切换面板）。 */}
        <div className="hp-df-groups" role="group" aria-label={t('pages.home.dataAssets.groupLabel')}>
          {GROUP_KEYS.map((g) => (
            <button
              key={g}
              type="button"
              className="hp-df-group"
              aria-pressed={group === g}
              onClick={() => setGroup(g)}
            >
              {t(`pages.home.dataAssets.group${g === 'all' ? 'All' : g === 'statutory' ? 'Statutory' : 'Own'}`)}
              <span className="hp-df-group-count" aria-hidden="true">
                {countOf(g)}
              </span>
            </button>
          ))}
        </div>
        <button
          type="button"
          className="hp-df-view-toggle"
          aria-pressed={tableView}
          onClick={() => setTableView((v) => !v)}
        >
          {t(
            tableView
              ? 'pages.home.dataAssets.tableToggleOff'
              : 'pages.home.dataAssets.tableToggleOn',
          )}
        </button>
      </div>
      {tableView ? (
        /* 窄屏横向滚动容器要能被键盘滚动，故 role=region + tabIndex=0。 */
        <div
          className="hp-df-table-wrap"
          role="region"
          tabIndex={0}
          aria-label={t('pages.home.dataAssets.tableCaption')}
        >
          <table className="hp-df-table">
            <caption>{t('pages.home.dataAssets.tableCaption')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('pages.home.dataAssets.tableColItem')}</th>
                <th scope="col">{t('pages.home.dataAssets.tableColValue')}</th>
                <th scope="col">{t('pages.home.dataAssets.tableColScope')}</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => (
                <tr key={row.i}>
                  <th scope="row">{row.labelText}</th>
                  <td>
                    {row.valueText}
                    <span className="hp-df-table-unit">{row.unitText}</span>
                  </td>
                  <td>{row.scopeText}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="hp-df-grid">
          {visibleRows.map((row) => {
            const { i } = row;
            const isOpen = openRow === i;
            return (
              <li
                key={i}
                className={`hp-df-card hp-reveal hp-reveal-delay-${(i % 3) + 1}`}
              >
                <div className="hp-df-value">
                  <p className="hp-df-value-line">
                    <span className="hp-df-num">{row.valueText}</span>
                    <span className="hp-df-unit">{row.unitText}</span>
                  </p>
                  <button
                    id={`hp-df-toggle-${i}`}
                    type="button"
                    className="hp-df-toggle"
                    aria-expanded={isOpen}
                    aria-controls={`hp-df-detail-${i}`}
                    aria-label={`${t(isOpen ? 'pages.home.dataAssets.detailClose' : 'pages.home.dataAssets.detailOpen')}: ${row.labelText}`}
                    onClick={() => setOpenRow((curr) => (curr === i ? null : i))}
                  >
                    {t(isOpen ? 'pages.home.dataAssets.detailClose' : 'pages.home.dataAssets.detailOpen')}
                    <span aria-hidden="true">{isOpen ? '−' : '+'}</span>
                  </button>
                </div>
                <p className="hp-df-label">{row.labelText}</p>
                <p className="hp-df-desc">
                  {row.descText}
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
                        <dd>{row.scopeText}</dd>
                      </div>
                      <div>
                        <dt>{t('pages.home.dataAssets.snapLabel')}</dt>
                        <dd>{row.rowSnapshot}</dd>
                      </div>
                      <div>
                        <dt>{t('pages.home.dataAssets.limitLabel')}</dt>
                        <dd>{row.limitText}</dd>
                      </div>
                    </dl>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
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
