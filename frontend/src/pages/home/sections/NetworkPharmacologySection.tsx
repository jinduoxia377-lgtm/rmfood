/**
 * NetworkPharmacologySection — /about-platform「功能 B：药材→化合物网络药理链路探索」
 *
 * 真实交互（非展示）：药材名输入 / 热门药材 chips → GET cross-search → 「1 药材 → N 化合物 + M 相关肽」。
 *   化合物卡显示 OB/DL/MW；ob≥30 && dl≥0.18 高亮「潜在活性化合物」。深化：
 *   - 去 slice(0,12) 截断 → 「共 N 个化合物」+ 展开全部 / 折叠；
 *   - 渲染响应里的 related_peptides（序列/来源/活性/相关性）为「相关肽」分区，与化合物并列；
 *   - 客户端筛选（全部 / 仅潜在活性）+ 排序（OB 降序 / MW 降序）；
 *   - 化合物卡可点展开（mol_id + Caco-2/ALogP/BBB/Hacc/Hdon）。
 * 公开轻量预览，底部登录引导看全谱图谱。⚠️ KG 全谱端点全需鉴权(401)，本组件只用 cross-search。
 *
 * URL 状态同步（GEO/可分享）：useSearchParams 以 ?herb=菊花 为检索的单一事实源（replace 不刷页）。
 *   输入/chips/排行页跨模块带入都只改 ?herb=，由 effect 统一拉取；深链 ?herb=菊花 挂载即检索。
 *
 * 数据纪律：复用 aboutPlatformApi.fetchCrossSearch（AbortController + 3000ms 超时，永不 throw/hang）。
 *   失败/超时 → 友好空态 + 登录引导。热门药材为检索词本身（后端按中文药名匹配，属数据标识，非 UI 文案）。
 * 合规：OB/DL 阈值提示仅代表研究优先级，不代表疗效；相关肽为研究参考，循证克制语气。
 *
 * i18n：消费 pages.about.platform.explore.*（本组件不建键，新增键由 lead 统一补）。
 * CSS：hp-section 系列 + about.css 的 hp-about-search-input / hp-about-chip / hp-about-tab / hp-about-link-node / hp-about-highlight。
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Search,
  Loader2,
  ArrowRight,
  Sparkles,
  Network,
  LogIn,
  Dna,
  ChevronRight,
  ChevronDown,
  FlaskConical,
} from 'lucide-react';
import { useReveal } from '../useReveal';
import {
  fetchCrossSearch,
  formatDecimal1,
  formatDecimal2,
  formatNumber,
  type CrossSearchCompound,
  type CrossSearchResult,
} from '../aboutPlatformApi';
import '../about.css';

/** 热门药材检索词（后端按中文药名匹配，属数据标识；非 UI 标签故不 i18n）。 */
const POPULAR_HERBS = ['菊花', '生姜', '枸杞', '山药'] as const;

/**
 * 默认预加载药材：无 ?herb= 参数时用它触发 cross-search，使满宽出血高潮带「一进页面即可见」。
 *   选「茯苓」：平台常用、cross-search 稳定返回、含 compound_count / 化合物 / 相关肽，足以铺满三站网络。
 *   ⚠️ 循证诚实：默认词为真实 cross-search 返回，非编造数据；失败/空结果则网络舞台回落三站骨架占位，检索卡恒可用。
 *   认知摩擦修复：默认预加载会在 band 头部显式提示「示例展示 · 茯苓」（defaultHerbHint），
 *   用户主动检索后（herbParam 非空）提示消失——让「我没搜怎么有结果」有解释。
 */
const DEFAULT_HERB = '茯苓';

/**
 * 三站骨架占位（band 失败/空态保留「药材→化合物→肽」结构）：
 * 数据不可用时网络舞台不整块消失，而是呈现三座空车站 + 占位符，身份与结构恒在。
 */
const EMPTY_STATIONS = ['herbNode', 'compoundNode', 'relatedPeptidesTitle'] as const;

/** 潜在活性化合物阈值（网络药理学常用）：OB≥30% 且 DL≥0.18。 */
const OB_THRESHOLD = 30;
const DL_THRESHOLD = 0.18;

/** 化合物默认折叠条数（超出则显示「展开全部」）。 */
const COMPOUND_COLLAPSE_COUNT = 12;

/**
 * 交互壳分层：默认视图只保留 4 个行动点（检索输入+提交 / 热门药材 chips /
 * 「共 N 个化合物」摘要 / 一个「查看完整数据」展开触发），
 * 筛选·排序条、化合物网格、相关肽、登录引导全部收进默认收起的面板。
 * 面板 id 供 disclosure 的 aria-controls 指认。
 */
const CLIMAX_PANEL_ID = 'climax-data-panel';

type FilterMode = 'all' | 'potential';
type SortMode = 'ob' | 'mw';

function isPotential(c: CrossSearchCompound): boolean {
  return (c.ob ?? -Infinity) >= OB_THRESHOLD && (c.dl ?? -Infinity) >= DL_THRESHOLD;
}

export function NetworkPharmacologySection() {
  const { t } = useTranslation();
  const ref = useReveal<HTMLElement>();
  const [searchParams, setSearchParams] = useSearchParams();
  const herbParam = searchParams.get('herb') ?? '';

  const [inputValue, setInputValue] = useState(herbParam);
  const [result, setResult] = useState<CrossSearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(Boolean(herbParam));

  // 客户端筛选 / 排序 / 展开态
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [sortMode, setSortMode] = useState<SortMode>('ob');
  const [showAllCompounds, setShowAllCompounds] = useState(false);
  const [expandedCompoundKey, setExpandedCompoundKey] = useState<string | null>(null);
  // 完整数据面板的 disclosure 开关（默认收起）。仅控制挂载与否；
  // filterMode/sortMode/showAllCompounds/expandedCompoundKey 始终留在本组件 state 里，
  // 收起面板不会重置它们（条件渲染只卸载 DOM，不丢 state）。
  const [panelOpen, setPanelOpen] = useState(false);

  // ?herb= 为单一事实源：输入/chips/排行页带入都只改 URL，这里统一拉取（深链挂载即检索）。
  //   默认药材预加载：herbParam 为空时 fallback 到 DEFAULT_HERB（茯苓），使满宽出血高潮带默认渲染，
  //   而非默认空检索卡。URL 语义保持：默认态「等效于 ?herb=茯苓」但**不写 URL**（无参时 URL 干净）；
  //   仅用户主动检索经 runSearch 才写 ?herb=，覆盖默认。
  //   无 ref 去抖：effect 仅随 herbParam 变化触发；同词重复点击由 runSearch 的等值判断拦下，
  //   StrictMode 双挂载会多发一次请求（仅 dev），但不会卡 loading。
  useEffect(() => {
    const herb = herbParam.trim() || DEFAULT_HERB;
    let cancelled = false;
    setLoading(true);
    setSearched(true);
    setInputValue(herb);
    void (async () => {
      const data = await fetchCrossSearch(herb);
      if (cancelled) return;
      setResult(data);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [herbParam]);

  function runSearch(name: string) {
    const herb = name.trim();
    if (!herb) return;
    setInputValue(herb); // 即时回显
    setSearchParams((prev) => {
      if (prev.get('herb') === herb) return prev;
      prev.set('herb', herb);
      return prev;
    }, { replace: true });
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    void runSearch(inputValue);
  }

  function toggleCompound(key: string) {
    setExpandedCompoundKey((cur) => (cur === key ? null : key));
  }

  const herb = result?.herb;
  const allCompounds = result?.compounds ?? [];
  const relatedPeptides = result?.related_peptides ?? [];
  const matchSummary = result?.match_summary;

  const filtered = filterMode === 'potential' ? allCompounds.filter(isPotential) : allCompounds;
  const sorted = [...filtered].sort((a, b) => {
    if (sortMode === 'mw') return (b.mw ?? -Infinity) - (a.mw ?? -Infinity);
    return (b.ob ?? -Infinity) - (a.ob ?? -Infinity); // OB 降序
  });
  const shown = showAllCompounds ? sorted : sorted.slice(0, COMPOUND_COLLAPSE_COUNT);

  const highlightedCount = allCompounds.filter(isPotential).length;
  const showEmpty = searched && !loading && (!result || (allCompounds.length === 0 && !herb));

  // 三站骨架：数据不可用/加载中时保留「药材→化合物→肽」结构身份，不整块消失
  const showSkeleton = loading || !herb;

  return (
    <section ref={ref} id="about-platform-explore" className="hp-section hp-about-climax" aria-labelledby="hp-platform-explore-title">
      {/* 幕头（h2 + eyebrow + lead）无条件渲染在 section 顶部——这幕恒有身份、aria 恒有效，
          不再与 cross-search 成败耦合（此前失败即整幕无头）。 */}
      <div className="hp-about-climax__band">
        <div className="hp-about-climax__stage">
          <div className="hp-about-climax__head">
            <span className="hp-eyebrow">{t('pages.about.platform.explore.eyebrow')}</span>
            <h2 id="hp-platform-explore-title" className="hp-h2">{t('pages.about.platform.explore.title')}</h2>
            <p className="hp-lead">{t('pages.about.platform.explore.subtitle')}</p>
            {/* 默认预加载提示：仅默认态（用户未主动检索 herbParam 为空）显示，消除「我没搜怎么有结果」认知摩擦 */}
            {!herbParam && !loading && (
              <p className="text-caption mt-3" style={{ color: 'rgba(255,255,255,0.72)' }}>
                {t('pages.about.platform.explore.defaultHerbHint')}
              </p>
            )}
          </div>

          {/* 三站骨架：加载中/无数据时保留「药材→化合物→肽」结构，不整块消失 */}
          {showSkeleton ? (
            <div className="hp-about-climax__network" aria-hidden="true">
              {EMPTY_STATIONS.map((k) => (
                <div key={k} className="hp-about-climax__station">
                  <span className="hp-about-climax__label">{t(`pages.about.platform.explore.${k}`)}</span>
                  <p className="hp-about-climax__value">—</p>
                  <div className="hp-about-climax__nodes">
                    <span className="hp-about-climax__node" style={{ borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.2)', background: 'transparent' }}>
                      <span className="hp-about-climax__node-name" style={{ color: 'rgba(255,255,255,0.35)' }}>…</span>
                    </span>
                    <span className="hp-about-climax__node" style={{ borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.2)', background: 'transparent' }}>
                      <span className="hp-about-climax__node-name" style={{ color: 'rgba(255,255,255,0.35)' }}>…</span>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="hp-about-climax__network">
              {/* 站 1：药材（真实 name_cn / name_latin） */}
              <div className="hp-about-climax__station">
                <span className="hp-about-climax__label">{t('pages.about.platform.explore.herbNode')}</span>
                <p className="hp-about-climax__value hp-about-climax__value--herb">{herb.name_cn}</p>
                <div className="hp-about-climax__nodes">
                  <span className="hp-about-climax__node hp-about-climax__node--herb">
                    <span className="hp-about-climax__node-name">{herb.name_cn}</span>
                    {herb.name_latin && (
                      <span className="hp-about-climax__node-metric">{herb.name_latin}</span>
                    )}
                  </span>
                </div>
              </div>

              {/* 轨道 1：药材 → 化合物 */}
              <div className="hp-about-climax__track" aria-hidden="true">
                <span className="hp-about-climax__track-line" />
                <ArrowRight size={18} className="hp-about-track-chevron" />
                <span className="hp-about-climax__track-line" />
              </div>

              {/* 站 2：化合物（真实 compound_count + 化合物列表，OB 阈值高亮潜在活性） */}
              <div className="hp-about-climax__station">
                <span className="hp-about-climax__label">{t('pages.about.platform.explore.compoundNode')}</span>
                <p className="hp-about-climax__value">
                  {herb.compound_count !== undefined
                    ? formatNumber(herb.compound_count)
                    : formatNumber(allCompounds.length)}
                </p>
                {allCompounds.length > 0 && (
                  <div className="hp-about-climax__nodes">
                    {sorted.slice(0, 6).map((c, i) => {
                      const key = c.mol_id ?? `${c.name}-${i}`;
                      const ob = formatDecimal1(c.ob);
                      return (
                        <span
                          key={key}
                          className={`hp-about-climax__node ${isPotential(c) ? 'hp-about-climax__node--potential' : ''}`}
                        >
                          <span className="hp-about-climax__node-name">{c.name}</span>
                          {ob !== null && (
                            <span className="hp-about-climax__node-metric">OB {ob}</span>
                          )}
                        </span>
                      );
                    })}
                    {allCompounds.length > 6 && (
                      <span className="hp-about-climax__more">
                        +{formatNumber(allCompounds.length - 6)}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* 轨道 2：化合物 → 相关肽 */}
              <div className="hp-about-climax__track" aria-hidden="true">
                <span className="hp-about-climax__track-line" />
                <ArrowRight size={18} className="hp-about-track-chevron" />
                <span className="hp-about-climax__track-line" />
              </div>

              {/* 站 3：相关肽（真实 related_peptides / matched_peptides 计数） */}
              <div className="hp-about-climax__station">
                <span className="hp-about-climax__label">{t('pages.about.platform.explore.relatedPeptidesTitle')}</span>
                <p className="hp-about-climax__value">
                  {formatNumber(
                    relatedPeptides.length > 0
                      ? relatedPeptides.length
                      : (matchSummary?.matched_peptides ?? 0),
                  )}
                </p>
                {relatedPeptides.length > 0 && (
                  <div className="hp-about-climax__nodes">
                    {relatedPeptides.slice(0, 4).map((p, i) => {
                      const mw = formatDecimal1(p.molecular_weight);
                      return (
                        <span key={`${p.sequence}-${i}`} className="hp-about-climax__node">
                          <span className="hp-about-climax__node-name font-mono">{p.sequence}</span>
                          {mw !== null && (
                            <span className="hp-about-climax__node-metric">{t('pages.about.platform.explore.mwLabel')} {mw}</span>
                          )}
                        </span>
                      );
                    })}
                    {relatedPeptides.length > 4 && (
                      <span className="hp-about-climax__more">
                        +{formatNumber(relatedPeptides.length - 4)}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 安静的交互注脚：检索表单 / chips / 化合物网格 / 相关肽 / 登录引导，照常可用，不与高潮抢戏 */}
      <div className="hp-about-shell max-w-6xl mx-auto px-6 lg:px-8">
        {!loading && herb && herb.effects && (
          <div className="mb-6">
            <p className="text-caption" style={{ color: 'var(--text-secondary)' }}>
              {herb.effects}
            </p>
            {/* 传统功效免责（对齐检索器 effectsNote 口径）：就近呈现，循证克制、非医疗承诺 */}
            <p className="text-caption mt-1" style={{ color: 'var(--text-tertiary)' }}>
              {t('pages.about.platform.search.effectsNote')}
            </p>
          </div>
        )}
        <div className="hp-card p-6">
          {/* 药材名输入 + 提交 */}
          <form onSubmit={onSubmit} className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-tertiary,var(--text-secondary))]" />
              <input
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder={t('pages.about.platform.explore.placeholder')}
                aria-label={t('pages.about.platform.explore.title')}
                className="hp-about-search-input text-body pl-11 pr-4 py-3"
              />
            </div>
            <button type="submit" className="hp-cta-primary inline-flex items-center justify-center gap-2 py-3">
              {loading ? <Loader2 size={16} className="animate-spin" /> : <Network size={16} />}
              {t('pages.about.platform.explore.herbNode')}
            </button>
          </form>

          {/* 热门药材 chips */}
          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <span className="text-caption" style={{ color: 'var(--text-secondary)' }}>
              {t('pages.about.platform.explore.popularLabel')}
            </span>
            {POPULAR_HERBS.map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => runSearch(h)}
                className="hp-about-chip text-body-sm px-3 py-1.5"
              >
                {h}
              </button>
            ))}
          </div>

          {loading && (
            <p className="text-body-sm mt-6 inline-flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
              <Loader2 size={16} className="animate-spin text-[var(--color-primary)]" />
              {t('pages.about.platform.explore.herbNode')} → {t('pages.about.platform.explore.compoundNode')}…
            </p>
          )}

          {/* ③ 摘要行 + ④ 展开触发：默认视图始终在外层可见。
              摘要复用既有 compoundTotal 键（共 N 个化合物）；触发是真实 <button>，
              aria-expanded/aria-controls 指向下方条件渲染的完整数据面板。 */}
          <div className="hp-about-climax__summary">
            <p className="text-body-sm hp-about-climax__summary-text">
              {t('pages.about.platform.explore.compoundTotal', { count: formatNumber(allCompounds.length) })}
              {matchSummary?.total_compounds !== undefined &&
                matchSummary.total_compounds > allCompounds.length && (
                  <span className="hp-about-climax__summary-aside">
                    （{t('pages.about.platform.explore.compoundsCount', { count: formatNumber(matchSummary.total_compounds) })}）
                  </span>
                )}
            </p>
            <button
              type="button"
              className="hp-about-climax__toggle"
              aria-expanded={panelOpen}
              /* 面板条件渲染（收起时不挂载，避免白跑化合物/肽段请求），
                 故折叠态下该 ID 不存在；aria-controls 必须指向真实元素，
                 悬空引用是 axe 的 aria-valid-attr-value 违规。仅展开时输出。 */
              aria-controls={panelOpen ? CLIMAX_PANEL_ID : undefined}
              onClick={() => setPanelOpen((v) => !v)}
            >
              <span>
                {panelOpen
                  ? t('pages.about.platform.explore.collapse')
                  : t('pages.about.platform.explore.showFullData', { defaultValue: '查看完整数据' })}
              </span>
              <ChevronDown size={14} className="hp-about-climax__chevron" aria-hidden="true" />
            </button>
          </div>

          {/* 空态：检索无结果 / 端点失败降级——留在外层，收起面板时也能立刻看到原因 */}
          {showEmpty && (
            <p className="text-body-sm mt-4" style={{ color: 'var(--text-secondary)' }}>
              {t('pages.about.platform.explore.emptyHint')}
            </p>
          )}

          {/* ⑤⑥⑦⑧ 完整数据面板：默认收起，展开后筛选/排序/化合物网格/相关肽/登录引导全部照常工作 */}
          {panelOpen && (
            <div id={CLIMAX_PANEL_ID} className="hp-about-climax__panel">
              {/* 客户端筛选 + 排序控制条 */}
              {!loading && allCompounds.length > 0 && (
                <div className="mt-5 flex flex-wrap items-center gap-2">
                  <span className="text-caption" style={{ color: 'var(--text-secondary)' }}>
                    {t('pages.about.platform.explore.filterLabel')}
                  </span>
                  <button
                    type="button"
                    aria-pressed={filterMode === 'all'}
                    onClick={() => setFilterMode('all')}
                    className="hp-about-chip text-caption px-3 py-1.5"
                    style={filterMode === 'all' ? { borderColor: 'var(--color-primary)', color: 'var(--color-primary)' } : undefined}
                  >
                    {t('pages.about.platform.explore.filterAll')}
                  </button>
                  <button
                    type="button"
                    aria-pressed={filterMode === 'potential'}
                    onClick={() => setFilterMode('potential')}
                    className="hp-about-chip text-caption px-3 py-1.5 inline-flex items-center gap-1"
                    style={filterMode === 'potential' ? { borderColor: 'var(--color-primary)', color: 'var(--color-primary)' } : undefined}
                  >
                    <Sparkles size={12} />
                    {t('pages.about.platform.explore.filterPotential')}
                  </button>
                  <span className="text-caption ml-2" style={{ color: 'var(--text-secondary)' }}>
                    {t('pages.about.platform.explore.sortLabel')}
                  </span>
                  <button
                    type="button"
                    aria-pressed={sortMode === 'ob'}
                    onClick={() => setSortMode('ob')}
                    className="hp-about-chip text-caption px-3 py-1.5"
                    style={sortMode === 'ob' ? { borderColor: 'var(--color-primary)', color: 'var(--color-primary)' } : undefined}
                  >
                    {t('pages.about.platform.explore.sortObDesc')}
                  </button>
                  <button
                    type="button"
                    aria-pressed={sortMode === 'mw'}
                    onClick={() => setSortMode('mw')}
                    className="hp-about-chip text-caption px-3 py-1.5"
                    style={sortMode === 'mw' ? { borderColor: 'var(--color-primary)', color: 'var(--color-primary)' } : undefined}
                  >
                    {t('pages.about.platform.explore.sortMwDesc')}
                  </button>
                </div>
              )}

              {/* 展开全部 / 折叠：只作用于下方化合物网格（计数已上移到外层常显摘要行） */}
              {!loading && sorted.length > COMPOUND_COLLAPSE_COUNT && (
                <div className="mt-4 flex justify-end">
                  <button
                    type="button"
                    aria-expanded={showAllCompounds}
                    onClick={() => setShowAllCompounds((v) => !v)}
                    className="hp-about-chip text-caption px-3 py-1.5"
                  >
                    {showAllCompounds ? t('pages.about.platform.explore.collapse') : t('pages.about.platform.explore.expandAll')}
                  </button>
                </div>
              )}

              {/* 化合物卡片网格（OB/DL/MW；阈值高亮潜在活性；可点展开 ADME 详情） */}
              {!loading && shown.length > 0 && (
                <div className="mt-3 grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {shown.map((c, i) => {
                    const isPotentialFlag = isPotential(c);
                    const ob = formatDecimal1(c.ob);
                    const dl = formatDecimal2(c.dl);
                    const mw = formatDecimal1(c.mw);
                    const key = c.mol_id ?? `${c.name}-${i}`;
                    const isOpen = expandedCompoundKey === key;
                    const caco2 = formatDecimal1(c.caco2);
                    const alogp = formatDecimal1(c.alogp);
                    const bbb = formatDecimal1(c.bbb);
                    return (
                      <div
                        key={key}
                        className={`hp-card p-4 ${isPotentialFlag ? 'hp-reveal' : ''}`}
                        style={isPotentialFlag ? { borderColor: 'var(--color-primary)' } : undefined}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => toggleCompound(key)}
                            aria-expanded={isOpen}
                            className="inline-flex items-center gap-1 text-left text-body-sm font-medium"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            <ChevronRight
                              size={14}
                              className={`hp-about-chevron shrink-0 ${isOpen ? 'open text-[var(--color-primary)]' : 'text-[var(--text-tertiary,var(--text-secondary))]'}`}
                            />
                            {c.name}
                          </button>
                          {isPotentialFlag && (
                            <span className="hp-about-highlight text-caption px-2 py-0.5 gap-1 shrink-0">
                              <Sparkles size={12} /> {t('pages.about.platform.explore.potentialActive')}
                            </span>
                          )}
                        </div>
                        {c.mol_id && (
                          <p className="text-caption mt-1" style={{ color: 'var(--text-secondary)' }}>
                            {t('pages.about.platform.explore.molIdLabel')} {c.mol_id}
                          </p>
                        )}
                        <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-caption" style={{ color: 'var(--text-secondary)' }}>
                          {ob !== null && (
                            <span>{t('pages.about.platform.explore.obLabel')} {ob}</span>
                          )}
                          {dl !== null && (
                            <span>{t('pages.about.platform.explore.dlLabel')} {dl}</span>
                          )}
                          {mw !== null && (
                            <span>{t('pages.about.platform.explore.mwLabel')} {mw}</span>
                          )}
                        </dl>
                        {/* 展开：ADME / 类药性补充字段（实测响应含，缺失即隐藏） */}
                        {isOpen && (
                          <dl className="mt-2 pt-2 flex flex-wrap gap-x-4 gap-y-1 text-caption" style={{ borderTop: '1px solid var(--border-color,#e2e8f0)', color: 'var(--text-secondary)' }}>
                            {caco2 !== null && (
                              <span>{t('pages.about.platform.explore.caco2Label')} {caco2}</span>
                            )}
                            {alogp !== null && (
                              <span>{t('pages.about.platform.explore.alogpLabel')} {alogp}</span>
                            )}
                            {bbb !== null && (
                              <span>{t('pages.about.platform.explore.bbbLabel')} {bbb}</span>
                            )}
                            {c.hacc !== undefined && (
                              <span>{t('pages.about.platform.explore.haccLabel')} {c.hacc}</span>
                            )}
                            {c.hdon !== undefined && (
                              <span>{t('pages.about.platform.explore.hdonLabel')} {c.hdon}</span>
                            )}
                          </dl>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* 相关肽分区（related_peptides，与化合物并列；序列/来源/活性/相关性） */}
              {!loading && relatedPeptides.length > 0 && (
                <div className="mt-6">
                  <p className="inline-flex items-center gap-1.5 text-body-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                    <Dna size={14} className="text-[var(--color-primary)]" />
                    {t('pages.about.platform.explore.relatedPeptidesTitle')}
                    <span className="text-caption" style={{ color: 'var(--text-secondary)' }}>
                      ({formatNumber(relatedPeptides.length)})
                    </span>
                    {matchSummary?.matched_peptides !== undefined && (
                      <span className="text-caption" style={{ color: 'var(--text-secondary)' }}>
                        · {t('pages.about.platform.explore.matchedPeptides', { count: formatNumber(matchSummary.matched_peptides) })}
                      </span>
                    )}
                  </p>
                  <ul className="mt-2 grid sm:grid-cols-2 gap-2">
                    {relatedPeptides.map((p, i) => {
                      const mw = formatDecimal1(p.molecular_weight);
                      const actVal =
                        typeof p.activity_value === 'number'
                          ? formatDecimal1(p.activity_value)
                          : p.activity_value;
                      return (
                        <li
                          key={`${p.sequence}-${i}`}
                          className="text-caption px-3 py-2"
                          style={{ border: '1px solid var(--border-color,#e2e8f0)', borderRadius: 'var(--radius-Apple-sm)', color: 'var(--text-secondary)' }}
                        >
                          <span className="font-mono font-medium" style={{ color: 'var(--text-primary)' }}>{p.sequence}</span>
                          {p.activity_type && <span> · {p.activity_type}</span>}
                          {actVal !== undefined && actVal !== null && (
                            <span> · {t('pages.about.platform.explore.peptideActivityLabel')} {actVal}</span>
                          )}
                          {mw !== null && (
                            <span> · {t('pages.about.platform.explore.mwLabel')} {mw}</span>
                          )}
                          {(p.source_protein || p.source_organism) && (
                            <span className="block mt-0.5">
                              {t('pages.about.platform.explore.peptideSource')}{' '}
                              {[p.source_protein, p.source_organism].filter(Boolean).join(' / ')}
                            </span>
                          )}
                          {p.relevance_score !== undefined && (
                            <span className="block mt-0.5">
                              {t('pages.about.platform.explore.peptideRelevance')} {p.relevance_score}
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {/* 循证说明 + 登录引导（收进面板内：默认视图不抢戏，展开即可得） */}
              {(highlightedCount > 0 || allCompounds.length > 0 || relatedPeptides.length > 0) && (
                <p className="text-caption mt-5 inline-flex items-start gap-1.5" style={{ color: 'var(--text-secondary)' }}>
                  <FlaskConical size={13} className="shrink-0 mt-0.5" />
                  {t('pages.about.platform.explore.potentialHint')}
                </p>
              )}
              <Link to="/login" className="hp-cta-outline inline-flex items-center gap-2 mt-4">
                <LogIn size={16} />
                {t('pages.about.platform.explore.loginForGraph')}
              </Link>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
