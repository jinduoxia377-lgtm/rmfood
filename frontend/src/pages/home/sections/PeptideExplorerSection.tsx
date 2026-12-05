/**
 * PeptideExplorerSection — /about-platform「功能 D：活性肽分面下钻浏览器（PeptideExplorer）」
 *
 * 真实交互（非展示）：顶部类型树（type-stats 27 类型按 parent_code 层级可折叠，每类 count_all +
 *   循证双色 lit vs synthetic）→ 左/顶筛选条（链长 4 档 / 溯源 provenance 默认 literature_confirmed /
 *   来源 Kingdom / 活性类型可搜索下拉）→ 结果表（序列 mono / 来源蛋白 / 活性 / MW / 链长 / 溯源徽章）
 *   → 行点击展开详情抽屉（机理 + DOI + 证据 + activity_display）→ 排序切换 + 分页。
 * 公开轻量预览 + 登录引导：底部「导出全库 CSV 需登录」钩子（不实际下载）。不重复受保护 /databases。
 *
 * 诚实红线：
 *   - 默认 provenance='literature_confirmed'（3595 条），绝不默认展示合成未验证行；
 *   - 每行溯源徽章 traceability(doi/database/none)，有 literature_doi 显示 DOI 外链；
 *   - 合成行 activity_display 被后端抑制，前端原样呈现该占位、绝不编造活性值；
 *   - 活性一律标「体外/预测活性，非人体疗效」；mechanism_of_action / evidence_note 原样呈现不加工。
 *
 * 数据纪律：复用 peptideExplorerApi（AbortController + 3000ms 超时，永不 throw/hang）。type-stats 失败
 *   → 退化为纯 activity-types 平铺筛选；字段缺失 → 隐藏对应列/徽章；列表失败 → 友好空态。
 * i18n：消费 about.peptideExplorer.*（lead 统一补进 i18n，本组件不建键）。
 * CSS：hp-section/hp-eyebrow/hp-h2/hp-lead/hp-card + about.css 的 hp-pe-* 专属样式（纯令牌）。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  Loader2, Dna, ChevronRight, ExternalLink, LogIn,
  FlaskConical, Database, CircleDashed, Filter, ArrowUpDown, BookOpen, ListTree,
} from 'lucide-react';
import { useReveal } from '../useReveal';
import {
  usePeptideExplorerStatic,
  fetchPeptides,
  fetchPeptideDetail,
  formatPeptideNumber,
  formatDecimal1,
  type PeptideListItem,
  type PeptideDetail,
  type PeptideTypeStat,
} from '../peptideExplorerApi';
import '../about.css';

/* ── 链长 4 档（与后端 chain_length_class 枚举一致） ── */
const CHAIN_LENGTH_CLASSES = ['DI_TRI_PEPTIDE', 'SHORT_PEPTIDE', 'MEDIUM_PEPTIDE', 'LONG_PEPTIDE'] as const;
type ChainLengthClass = (typeof CHAIN_LENGTH_CLASSES)[number];

/* ── 溯源 provenance：默认 literature_confirmed（诚实红线） ── */
type Provenance = 'literature_confirmed' | 'synthetic_unverified' | 'all';
const PROVENANCE_DEFAULT: Provenance = 'literature_confirmed';

/* ── Kingdom ── */
const KINGDOMS = ['ANIMALIA', 'PLANTAE'] as const;

/* ── 排序字段（后端支持子集） ── */
type SortField = 'sequence' | 'molecular_weight' | 'activity_value' | 'net_charge' | 'hydrophobicity';
const SORT_FIELDS: SortField[] = ['sequence', 'molecular_weight', 'activity_value', 'net_charge', 'hydrophobicity'];

const PAGE_SIZE = 20;

/** 序号脊竖排 section 名（接 about.css .hp-about-bignum::after{content:attr(data-label)} 钩子）。
 *  纯展示/aria-hidden 装饰，走本文件常量而非新增 i18n 键。 */
const SPINE_LABEL = '活性肽';

/** 详情抽屉终态机。 */
type DetailState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'unavailable' }
  | { kind: 'ready'; data: PeptideDetail };

export function PeptideExplorerSection() {
  const { t, i18n } = useTranslation();
  const ref = useReveal<HTMLElement>();
  const { typeStats, activityTypes } = usePeptideExplorerStatic();

  // 分面状态
  const [selectedType, setSelectedType] = useState<string | undefined>(undefined); // undefined=全部
  const [chainLength, setChainLength] = useState<ChainLengthClass | undefined>(undefined);
  const [provenance, setProvenance] = useState<Provenance>(PROVENANCE_DEFAULT);
  const [kingdom, setKingdom] = useState<string | undefined>(undefined);
  const [activityType, setActivityType] = useState<string | undefined>(undefined);
  const [sort, setSort] = useState<SortField>('molecular_weight');
  const [order, setOrder] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);

  // 列表数据
  const [list, setList] = useState<{ items: PeptideListItem[]; total: number } | null>(null);
  const [listLoading, setListLoading] = useState(true);

  // 详情抽屉（行展开）
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<DetailState>({ kind: 'idle' });
  const [detailCache, setDetailCache] = useState<Map<number, DetailState>>(new Map());
  const expandedIdRef = useRef<number | null>(null);
  expandedIdRef.current = expandedId;

  // 活性类型可搜索下拉
  const [activityQuery, setActivityQuery] = useState('');
  const [activityOpen, setActivityOpen] = useState(false);
  const activityBoxRef = useRef<HTMLDivElement>(null);

  // 类型树折叠（按 parent_code 分组，默认全展开）
  const [collapsedParents, setCollapsedParents] = useState<Set<string>>(new Set());

  const isZh = (i18n?.language ?? '').toLowerCase().startsWith('zh');

  /* ── 列表下钻：任一分面/排序/分页变化 → 拉一次（组件卸载/竞态用 AbortController 取消） ── */
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    setListLoading(true);
    (async () => {
      const res = await fetchPeptides(
        {
          peptide_type: selectedType,
          chain_length_class: chainLength,
          provenance,
          origin_kingdom: kingdom,
          activity_type: activityType,
          sort,
          order,
          page,
          page_size: PAGE_SIZE,
        },
        controller.signal,
      );
      if (cancelled) return;
      setList(res ? { items: res.items, total: res.total } : null);
      setListLoading(false);
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [selectedType, chainLength, provenance, kingdom, activityType, sort, order, page]);

  /* ── 任一分面变化 → 重置到第 1 页（分页本身变化不重置） ── */
  useEffect(() => {
    setPage(1);
  }, [selectedType, chainLength, provenance, kingdom, activityType]);

  /* ── 点类型树节点 / 收起已展开行：切类型同时收起详情 ── */
  function selectType(code: string | undefined) {
    setSelectedType((prev) => (prev === code ? undefined : code));
    setExpandedId(null);
    setDetail({ kind: 'idle' });
  }

  /* ── 行点击 → 展开详情抽屉（缓存防重复打端点） ── */
  async function toggleExpand(item: PeptideListItem) {
    const id = item.id;
    if (id === undefined) return;
    if (expandedId === id) {
      setExpandedId(null);
      setDetail({ kind: 'idle' });
      return;
    }
    setExpandedId(id);
    const cached = detailCache.get(id);
    if (cached) {
      setDetail(cached);
      return;
    }
    setDetail({ kind: 'loading' });
    const data = await fetchPeptideDetail(id);
    const next: DetailState = data ? { kind: 'ready', data } : { kind: 'unavailable' };
    if (expandedIdRef.current === id) setDetail(next);
    setDetailCache((m) => new Map(m).set(id, next));
  }

  /* ── 活性类型下拉：点击外部关闭 ── */
  useEffect(() => {
    if (!activityOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (activityBoxRef.current && !activityBoxRef.current.contains(e.target as Node)) setActivityOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [activityOpen]);

  /* ── 类型树：按 parent_code 分组，父组内按 count_all 降序 ── */
  const typeGroups = useMemo(() => {
    const types = typeStats?.peptide_types ?? [];
    const byParent = new Map<string, PeptideTypeStat[]>();
    for (const tp of types) {
      const parent = tp.parent_code ?? '_';
      const arr = byParent.get(parent) ?? [];
      arr.push(tp);
      byParent.set(parent, arr);
    }
    return Array.from(byParent.entries())
      .map(([parent, children]) => ({
        parent,
        children: children.sort((a, b) => (b.count_all ?? 0) - (a.count_all ?? 0)),
      }))
      .sort((a, b) => a.parent.localeCompare(b.parent));
  }, [typeStats]);

  // type-stats 失败 → 退化为纯 activity-types 平铺筛选（隐藏类型树，其余可用）
  const treeDegraded = !typeStats;
  const filterDegraded = !activityTypes;

  const filteredActivityOptions = useMemo(() => {
    const q = activityQuery.trim().toLowerCase();
    const opts = activityTypes ?? [];
    if (!q) return opts;
    return opts.filter(
      (a) =>
        (a.type_en ?? '').toLowerCase().includes(q) ||
        (a.type_cn ?? '').toLowerCase().includes(q),
    );
  }, [activityTypes, activityQuery]);

  const total = list?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const items = list?.items ?? [];
  const showEmpty = !listLoading && list !== null && items.length === 0;
  const showUnavailable = !listLoading && list === null; // 端点失败/超时降级

  const selectedTypeStat = useMemo(
    () => typeStats?.peptide_types?.find((tp) => tp.code === selectedType),
    [typeStats, selectedType],
  );

  function toggleParent(parent: string) {
    setCollapsedParents((prev) => {
      const next = new Set(prev);
      if (next.has(parent)) next.delete(parent);
      else next.add(parent);
      return next;
    });
  }

  function toggleOrder() {
    setOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
  }

  return (
    <section ref={ref} id="about-platform-peptides" className="hp-section hp-about-section--compact" aria-labelledby="hp-platform-peptides-title">
      <div className="hp-about-shell max-w-6xl mx-auto px-6 lg:px-8">
        <span className="hp-about-bignum" aria-hidden="true" data-label={SPINE_LABEL}>05</span>
        <div className="max-w-2xl mb-8">
          <span className="hp-eyebrow">{t('pages.about.peptideExplorer.eyebrow')}</span>
          <h2 id="hp-platform-peptides-title" className="hp-h2">{t('pages.about.peptideExplorer.title')}</h2>
          <p className="hp-lead">{t('pages.about.peptideExplorer.subtitle')}</p>
        </div>

        <div className="hp-card p-6">
          {/* ── 顶部类型树：27 类型按 parent_code 分层可折叠，循证双色计数 ── */}
          {!treeDegraded && (
            <div className="hp-pe-tree" role="tree" aria-label={t('pages.about.peptideExplorer.typeTree')}>
              <p className="text-caption mb-2 inline-flex items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
                <ListTree size={13} /> {t('pages.about.peptideExplorer.typeTree')}
              </p>
              {/* 全部入口 */}
              <button
                type="button"
                onClick={() => selectType(undefined)}
                aria-pressed={selectedType === undefined}
                className={`hp-pe-type-node ${selectedType === undefined ? 'is-active' : ''} text-caption`}
              >
                <span className="hp-pe-type-name">{t('pages.about.peptideExplorer.filter.allTypes')}</span>
                <span className="hp-pe-type-count">{formatPeptideNumber(typeStats?.totals?.all ?? 0)}</span>
              </button>
              {typeGroups.map((group) => {
                const collapsed = collapsedParents.has(group.parent);
                return (
                  <div key={group.parent} className="hp-pe-type-group">
                    <button
                      type="button"
                      onClick={() => toggleParent(group.parent)}
                      aria-expanded={!collapsed}
                      className="hp-pe-parent text-caption"
                    >
                      <ChevronRight size={12} className={`hp-about-chevron ${collapsed ? '' : 'open'}`} />
                      <span>{group.parent}</span>
                    </button>
                    {!collapsed && (
                      <div className="hp-pe-type-children">
                        {group.children.map((tp) => {
                          const code = tp.code;
                          if (!code) return null;
                          const active = selectedType === code;
                          return (
                            <button
                              key={code}
                              type="button"
                              onClick={() => selectType(code)}
                              aria-pressed={active}
                              title={tp.definition}
                              className={`hp-pe-type-node ${active ? 'is-active' : ''} text-caption`}
                            >
                              <span className="hp-pe-type-name">{(isZh ? tp.name_cn : tp.name_en) ?? code}</span>
                              <span className="hp-pe-evid" aria-hidden="true">
                                <span className="hp-pe-evid-lit" style={{ flexGrow: tp.count_lit_confirmed ?? 0 }} />
                                <span className="hp-pe-evid-syn" style={{ flexGrow: tp.count_synthetic_unverified ?? 0 }} />
                              </span>
                              <span className="hp-pe-type-count">{formatPeptideNumber(tp.count_all ?? 0)}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {treeDegraded && (
            <p className="text-caption mb-4" style={{ color: 'var(--text-secondary)' }}>
              {t('pages.about.peptideExplorer.typeTreeDegraded')}
            </p>
          )}

          {/* ── 选中类型的定义（循证克制，原样呈现） ── */}
          {selectedTypeStat?.definition && (
            <p className="hp-pe-typedef text-caption">
              <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                {(isZh ? selectedTypeStat.name_cn : selectedTypeStat.name_en) ?? selectedType}:
              </span>{' '}
              {selectedTypeStat.definition}
            </p>
          )}

          {/* ── 筛选条：链长 / 溯源 / Kingdom / 活性类型（可搜索） ── */}
          <div className="hp-pe-filters">
            <Filter size={14} className="hp-pe-filter-icon" aria-hidden="true" />

            {/* 链长 */}
            <label className="hp-pe-filter">
              <span className="hp-pe-filter-label text-caption">{t('pages.about.peptideExplorer.filter.chainLength')}</span>
              <select
                value={chainLength ?? ''}
                onChange={(e) => setChainLength((e.target.value || undefined) as ChainLengthClass | undefined)}
                className="hp-pe-select text-body-sm"
              >
                <option value="">{t('pages.about.peptideExplorer.filter.all')}</option>
                {CHAIN_LENGTH_CLASSES.map((c) => (
                  <option key={c} value={c}>{t(`about.peptideExplorer.chain.${c}`)}</option>
                ))}
              </select>
            </label>

            {/* 溯源（默认 literature_confirmed） */}
            <label className="hp-pe-filter">
              <span className="hp-pe-filter-label text-caption">{t('pages.about.peptideExplorer.filter.provenance')}</span>
              <select
                value={provenance}
                onChange={(e) => setProvenance(e.target.value as Provenance)}
                className="hp-pe-select text-body-sm"
              >
                <option value="literature_confirmed">{t('pages.about.peptideExplorer.provenance.literatureConfirmed')}</option>
                <option value="synthetic_unverified">{t('pages.about.peptideExplorer.provenance.syntheticUnverified')}</option>
                <option value="all">{t('pages.about.peptideExplorer.provenance.all')}</option>
              </select>
            </label>

            {/* 来源 Kingdom */}
            <label className="hp-pe-filter">
              <span className="hp-pe-filter-label text-caption">{t('pages.about.peptideExplorer.filter.kingdom')}</span>
              <select
                value={kingdom ?? ''}
                onChange={(e) => setKingdom(e.target.value || undefined)}
                className="hp-pe-select text-body-sm"
              >
                <option value="">{t('pages.about.peptideExplorer.filter.all')}</option>
                {KINGDOMS.map((k) => (
                  <option key={k} value={k}>{k}</option>
                ))}
              </select>
            </label>

            {/* 活性类型（可搜索下拉；type-stats 失败时这是唯一保留的筛选维度） */}
            <div className="hp-pe-filter" ref={activityBoxRef}>
              <span className="hp-pe-filter-label text-caption">{t('pages.about.peptideExplorer.filter.activityType')}</span>
              <div className="hp-pe-combo">
                <input
                  type="text"
                  value={activityOpen ? activityQuery : (activityType ?? '')}
                  onChange={(e) => {
                    setActivityQuery(e.target.value);
                    setActivityOpen(true);
                  }}
                  onFocus={() => {
                    setActivityQuery('');
                    setActivityOpen(true);
                  }}
                  placeholder={t('pages.about.peptideExplorer.filter.activityPlaceholder')}
                  aria-label={t('pages.about.peptideExplorer.filter.activityType')}
                  className="hp-pe-select hp-pe-combo-input text-body-sm"
                />
                {activityType && !activityOpen && (
                  <button
                    type="button"
                    onClick={() => setActivityType(undefined)}
                    className="hp-pe-combo-clear text-caption"
                    aria-label={t('pages.about.peptideExplorer.filter.clearActivity')}
                  >
                    ×
                  </button>
                )}
                {activityOpen && (
                  <ul className="hp-pe-combo-list" role="listbox">
                    <li>
                      <button
                        type="button"
                        onClick={() => { setActivityType(undefined); setActivityOpen(false); }}
                        className="hp-pe-combo-opt text-caption"
                      >
                        {t('pages.about.peptideExplorer.filter.all')}
                      </button>
                    </li>
                    {filteredActivityOptions.map((a) => {
                      const label = (isZh ? a.type_cn : a.type_en) ?? a.type_en ?? '';
                      return (
                        <li key={a.type_en ?? label}>
                          <button
                            type="button"
                            onClick={() => { setActivityType(a.type_en ?? undefined); setActivityOpen(false); }}
                            className="hp-pe-combo-opt text-caption"
                          >
                            <span>{label}</span>
                            {a.count !== undefined && (
                              <span className="hp-pe-combo-count">{formatPeptideNumber(a.count)}</span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                    {filteredActivityOptions.length === 0 && (
                      <li className="hp-pe-combo-empty text-caption">{t('pages.about.peptideExplorer.filter.noActivityMatch')}</li>
                    )}
                  </ul>
                )}
              </div>
            </div>
          </div>
          {filterDegraded && (
            <p className="text-caption mt-2" style={{ color: 'var(--text-secondary)' }}>
              {t('pages.about.peptideExplorer.activityDegraded')}
            </p>
          )}

          {/* ── 排序 + 计数 ── */}
          <div className="hp-pe-toolbar">
            {/* 失败降级（list=null）时不显示计数，避免「共 0 条」被误读为空库 */}
            {!showUnavailable && (
              <p className="text-caption" style={{ color: 'var(--text-secondary)' }}>
                {t('pages.about.peptideExplorer.resultCount', { count: formatPeptideNumber(total) })}
              </p>
            )}
            <label className="hp-pe-sort">
              <ArrowUpDown size={13} aria-hidden="true" />
              <span className="text-caption">{t('pages.about.peptideExplorer.sort.label')}</span>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as SortField)}
                className="hp-pe-select text-caption"
              >
                {SORT_FIELDS.map((f) => (
                  <option key={f} value={f}>{t(`about.peptideExplorer.sort.${f}`)}</option>
                ))}
              </select>
              <button type="button" onClick={toggleOrder} className="hp-pe-order text-caption" aria-label={t('pages.about.peptideExplorer.sort.toggleOrder')}>
                {order === 'asc' ? '↑' : '↓'}
              </button>
            </label>
          </div>

          {/* ── loading ── */}
          {listLoading && (
            <p className="text-body-sm mt-4 inline-flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
              <Loader2 size={16} className="animate-spin text-[var(--color-primary)]" />
              {t('pages.about.peptideExplorer.loading')}
            </p>
          )}

          {/* ── 结果表 ── */}
          {!listLoading && items.length > 0 && (
            <div className="hp-pe-table-wrap">
              <table className="hp-pe-table">
                <thead>
                  <tr>
                    <th className="text-caption">{t('pages.about.peptideExplorer.col.sequence')}</th>
                    <th className="text-caption">{t('pages.about.peptideExplorer.col.source')}</th>
                    <th className="text-caption">{t('pages.about.peptideExplorer.col.activity')}</th>
                    <th className="text-caption">{t('pages.about.peptideExplorer.col.mw')}</th>
                    <th className="text-caption">{t('pages.about.peptideExplorer.col.chainLength')}</th>
                    <th className="text-caption">{t('pages.about.peptideExplorer.col.traceability')}</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((p, i) => {
                    const id = p.id ?? i;
                    const isOpen = expandedId === id;
                    return (
                      <PeptideRow
                        key={`${p.id ?? p.sequence}-${i}`}
                        item={p}
                        open={isOpen}
                        isZh={isZh}
                        onToggle={() => toggleExpand(p)}
                        t={t}
                        detail={isOpen ? detail : { kind: 'idle' }}
                      />
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* ── 空态 / 降级 ── */}
          {showEmpty && (
            <p className="text-body-sm mt-5" style={{ color: 'var(--text-secondary)' }}>
              {t('pages.about.peptideExplorer.empty')}
            </p>
          )}
          {showUnavailable && (
            <p className="text-body-sm mt-5" style={{ color: 'var(--text-secondary)' }}>
              {t('pages.about.peptideExplorer.unavailable')}
            </p>
          )}

          {/* ── 分页 ── */}
          {!listLoading && total > PAGE_SIZE && (
            <nav className="hp-pe-pager" aria-label={t('pages.about.peptideExplorer.pagination')}>
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="hp-pe-pager-btn text-caption"
              >
                {t('pages.about.peptideExplorer.prevPage')}
              </button>
              <span className="text-caption" style={{ color: 'var(--text-secondary)' }}>
                {t('pages.about.peptideExplorer.pageOf', { page: formatPeptideNumber(page), total: formatPeptideNumber(totalPages) })}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="hp-pe-pager-btn text-caption"
              >
                {t('pages.about.peptideExplorer.nextPage')}
              </button>
            </nav>
          )}

          {/* ── 合规免责 + 登录引导（导出钩子，不实际下载） ── */}
          <p className="text-caption mt-6" style={{ color: 'var(--text-secondary)' }}>
            {t('pages.about.peptideExplorer.inVitroNote')}
          </p>
          <Link to="/login" className="hp-cta-outline inline-flex items-center gap-2 mt-4">
            <LogIn size={16} />
            {t('pages.about.peptideExplorer.export.loginHint')}
          </Link>
        </div>
      </div>
    </section>
  );
}

/* ═══════════ 行 + 详情抽屉（拆出子组件，便于行内展开渲染） ═══════════ */
function PeptideRow(props: {
  item: PeptideListItem;
  open: boolean;
  isZh: boolean;
  onToggle: () => void;
  t: (k: string, opts?: Record<string, unknown>) => string;
  detail: DetailState;
}) {
  const { item: p, open, isZh, onToggle, t, detail } = props;
  const mw = formatDecimal1(p.molecular_weight);
  return (
    <>
      <tr
        className={`hp-pe-row ${open ? 'is-open' : ''}`}
        onClick={onToggle}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onToggle();
          }
        }}
      >
        <td className="hp-pe-cell">
          <button type="button" className="hp-pe-seq text-caption" onClick={onToggle} aria-expanded={open}>
            <ChevronRight size={12} className={`hp-about-chevron ${open ? 'open' : ''}`} />
            <span className="font-mono">{p.sequence ?? '—'}</span>
          </button>
        </td>
        <td className="hp-pe-cell text-caption">
          {p.source_protein ?? '—'}
          {p.source_organism && <span className="hp-pe-organism"> · {p.source_organism}</span>}
        </td>
        <td className="hp-pe-cell text-caption">{activityCell(p, t)}</td>
        <td className="hp-pe-cell text-caption">{mw ?? '—'}</td>
        <td className="hp-pe-cell text-caption">
          {p.chain_length_class ? t(`about.peptideExplorer.chain.${p.chain_length_class}`) : (p.length ?? '—')}
        </td>
        <td className="hp-pe-cell">{traceabilityCell(p, t)}</td>
      </tr>
      {open && (
        <tr className="hp-pe-detail-row">
          <td colSpan={6}>
            <div className="hp-pe-detail">
              {detail.kind === 'loading' && (
                <span className="inline-flex items-center gap-2 text-body-sm" style={{ color: 'var(--text-secondary)' }}>
                  <Loader2 size={14} className="animate-spin text-[var(--color-primary)]" />
                  {t('pages.about.peptideExplorer.loading')}…
                </span>
              )}
              {detail.kind === 'unavailable' && (
                <p className="text-body-sm" style={{ color: 'var(--text-secondary)' }}>
                  {t('pages.about.peptideExplorer.detail.unavailable')}
                </p>
              )}
              {detail.kind === 'ready' && <DetailBody d={detail.data} t={t} />}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

/** 活性单元格：合成行显示后端抑制占位（不编造），文献行显示 activity_display 或定性 activity_type。 */
function activityCell(p: PeptideListItem, t: (k: string) => string) {
  if (p.activity_display) return <span>{p.activity_display}</span>;
  if (p.provenance === 'synthetic_unverified') {
    return <span style={{ color: 'var(--text-tertiary, var(--text-secondary))' }}>{t('pages.about.peptideExplorer.synthetic.suppressed')}</span>;
  }
  if (p.activity_type) return <span>{p.activity_type}</span>;
  return <span style={{ color: 'var(--text-tertiary, var(--text-secondary))' }}>—</span>;
}

/** 溯源徽章：doi（外链）/ database / none；字段缺失→隐藏徽章。 */
function traceabilityCell(p: PeptideListItem, t: (k: string) => string) {
  const tr = p.traceability;
  if (p.literature_doi) {
    return (
      <a
        href={`https://doi.org/${p.literature_doi}`}
        target="_blank"
        rel="noreferrer noopener"
        onClick={(e) => e.stopPropagation()}
        className="hp-pe-badge hp-pe-badge-doi text-caption"
      >
        <ExternalLink size={11} /> {t('pages.about.peptideExplorer.badge.doi')}
      </a>
    );
  }
  if (tr === 'database') {
    return (
      <span className="hp-pe-badge hp-pe-badge-db text-caption">
        <Database size={11} /> {t('pages.about.peptideExplorer.badge.database')}
      </span>
    );
  }
  if (tr === 'none') {
    return (
      <span className="hp-pe-badge hp-pe-badge-none text-caption">
        <CircleDashed size={11} /> {t('pages.about.peptideExplorer.badge.none')}
      </span>
    );
  }
  return null;
}

/** 详情抽屉正文：机理 + DOI + 证据 + activity_display，原样呈现不加工成疗效承诺。 */
function DetailBody({ d, t }: { d: PeptideDetail; t: (k: string) => string }) {
  return (
    <div className="hp-pe-detail-body">
      {d.activity_display && (
        <p className="text-body-sm">
          <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
            {t('pages.about.peptideExplorer.detail.activity')}
          </span>{' '}
          {d.activity_display}
        </p>
      )}
      {d.activity_types && d.activity_types.length > 0 && (
        <p className="text-caption">
          <FlaskConical size={12} className="inline mr-1 -mt-0.5 text-[var(--color-primary)]" />
          {t('pages.about.peptideExplorer.detail.activityTypes')}: {d.activity_types.join('、')}
        </p>
      )}
      {d.mechanism_of_action && (
        <p className="text-caption">
          <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
            {t('pages.about.peptideExplorer.detail.mechanism')}
          </span>{' '}
          {d.mechanism_of_action}
        </p>
      )}
      {d.assay_dose !== undefined && d.assay_dose !== null && (
        <p className="text-caption">
          <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
            {t('pages.about.peptideExplorer.detail.assay')}
          </span>{' '}
          {String(d.assay_dose)}
        </p>
      )}
      {d.evidence_note && (
        <p className="text-caption">
          <BookOpen size={12} className="inline mr-1 -mt-0.5 text-[var(--color-primary)]" />
          <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
            {t('pages.about.peptideExplorer.detail.evidence')}
          </span>{' '}
          {d.evidence_note}
        </p>
      )}
      {d.literature_doi && (
        <p className="text-caption">
          <a
            href={`https://doi.org/${d.literature_doi}`}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center gap-1 underline"
            style={{ color: 'var(--color-primary)' }}
          >
            {d.literature_doi} <ExternalLink size={11} />
          </a>
        </p>
      )}
    </div>
  );
}
