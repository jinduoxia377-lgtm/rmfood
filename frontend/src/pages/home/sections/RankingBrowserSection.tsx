/**
 * RankingBrowserSection — /about-platform「功能 C：活性肽 / 药食同源热度排行浏览器」
 *
 * 真实交互（非展示）：Tab 切换「高活性肽 / 药食同源热度」→ 各取一个公开排行端点（limit=25）→ 排行榜列表。
 * 深化：
 *   - 提升至 Top25（原 limit=10）；
 *   - 肽行可展开（水解酶 / 序列长度 / 测量类型等细节）；
 *   - 药材行可展开（化合物数 / 靶点数 / 分类）+ 跨模块联动按钮（带入网络药理链路 / 原料检索）；
 *   - 客户端排序切换（肽：排名/活性值/分子量；药材：排名/热度/OB）。
 * 公开轻量预览，底部登录引导看完整排行。不重复受保护 /databases 页。
 *
 * URL 状态同步（GEO/可分享）：useSearchParams 同步当前 tab（?tab=peptides|herbs，replace 不刷页），
 *   支持深链；跨模块通过写入 ?herb= / ?q= 与兄弟 section 通信（本组件不直接改兄弟内部状态）。
 *
 * 数据纪律：复用 aboutPlatformApi（AbortController + 3000ms 超时，永不 throw/hang）。Tab 首次切换
 *   才拉对应端点并缓存，避免一次打两个；失败/超时 → 友好空态 + 登录引导。
 * 合规：活性一律标「体外/预测活性，非人体疗效」；循证克制，不做疗效承诺。
 *
 * i18n：消费 pages.about.platform.ranking.*（本组件不建键，新增键由 lead 统一补）。
 * CSS：hp-section 系列 + about.css 的 hp-about-tab / hp-about-chip / hp-about-highlight。
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Loader2,
  Dna,
  Flame,
  Trophy,
  FlaskConical,
  LogIn,
  ChevronDown,
  ChevronRight,
  Network,
  Search,
} from 'lucide-react';
import { useReveal } from '../useReveal';
import {
  fetchRankingPeptides,
  fetchRankingFoodHomology,
  formatDecimal1,
  formatDecimal2,
  formatNumber,
  type RankingPeptide,
  type RankingHerb,
} from '../aboutPlatformApi';
import '../about.css';

type Tab = 'peptides' | 'herbs';
type PeptideSort = 'rank' | 'activity' | 'mw';
type HerbSort = 'rank' | 'heat' | 'ob';

/** 公开轻量预览条数（Top N）。 */
const PREVIEW_LIMIT = 25;

/** 序号脊竖排 section 名（接 about.css .hp-about-bignum::after{content:attr(data-label)} 钩子）。
 *  纯展示/aria-hidden 装饰，走本文件常量而非新增 i18n 键。 */
const SPINE_LABEL = '活性排行';

export function RankingBrowserSection() {
  const { t } = useTranslation();
  const ref = useReveal<HTMLElement>();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');

  const [tab, setTab] = useState<Tab>(() => (tabParam === 'herbs' ? 'herbs' : 'peptides'));
  const [peptides, setPeptides] = useState<RankingPeptide[] | null>(null);
  const [herbs, setHerbs] = useState<RankingHerb[] | null>(null);
  const [loading, setLoading] = useState(false);

  // 客户端排序 + 行展开态
  const [peptideSort, setPeptideSort] = useState<PeptideSort>('rank');
  const [herbSort, setHerbSort] = useState<HerbSort>('rank');
  const [expandedPeptide, setExpandedPeptide] = useState<number | null>(null);
  const [expandedHerb, setExpandedHerb] = useState<number | null>(null);

  // 读同步：外部改 ?tab=（深链 / 前进后退）→ 跟随
  useEffect(() => {
    const next: Tab = tabParam === 'herbs' ? 'herbs' : 'peptides';
    setTab((cur) => (cur === next ? cur : next));
  }, [tabParam]);

  // Tab 首次进入才拉对应端点并缓存；切回已拉过的 tab 不重复请求
  useEffect(() => {
    let cancelled = false;
    if (tab === 'peptides' && peptides !== null) return;
    if (tab === 'herbs' && herbs !== null) return;
    setLoading(true);
    (async () => {
      if (tab === 'peptides') {
        const data = await fetchRankingPeptides(PREVIEW_LIMIT);
        if (!cancelled) setPeptides(data);
      } else {
        const data = await fetchRankingFoodHomology(PREVIEW_LIMIT);
        if (!cancelled) setHerbs(data);
      }
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  function changeTab(next: Tab) {
    setTab(next);
    setSearchParams((prev) => {
      if ((prev.get('tab') ?? 'peptides') === next) return prev;
      prev.set('tab', next);
      return prev;
    }, { replace: true });
  }

  /** 跨模块联动：药材带入网络药理链路（写 ?herb= + 平滑滚动到链路分区）。 */
  function bringToExplore(name: string) {
    setSearchParams((prev) => {
      prev.set('herb', name);
      return prev;
    }, { replace: true });
    document.getElementById('about-platform-explore')?.scrollIntoView({ behavior: 'smooth' });
  }

  /** 跨模块联动：药材带入原料检索器（写 ?q= + 平滑滚动到检索分区）。 */
  function bringToSearch(name: string) {
    setSearchParams((prev) => {
      prev.set('q', name);
      return prev;
    }, { replace: true });
    document.getElementById('about-platform-search')?.scrollIntoView({ behavior: 'smooth' });
  }

  const showPeptides = tab === 'peptides';

  // 排序后的肽列表
  const sortedPeptides: RankingPeptide[] = (() => {
    const list = [...(peptides ?? [])];
    if (peptideSort === 'activity') {
      // LOWER_IS_STRONGER：活性值越小越强，升序
      list.sort((a, b) => (a.activity_value ?? Infinity) - (b.activity_value ?? Infinity));
    } else if (peptideSort === 'mw') {
      list.sort((a, b) => (b.molecular_weight ?? -Infinity) - (a.molecular_weight ?? -Infinity));
    } else {
      list.sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity));
    }
    return list;
  })();

  // 排序后的药材列表
  const sortedHerbs: RankingHerb[] = (() => {
    const list = [...(herbs ?? [])];
    if (herbSort === 'heat') {
      list.sort((a, b) => (b.heat_score ?? -Infinity) - (a.heat_score ?? -Infinity));
    } else if (herbSort === 'ob') {
      list.sort((a, b) => (b.ob_percent ?? -Infinity) - (a.ob_percent ?? -Infinity));
    } else {
      list.sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity));
    }
    return list;
  })();

  const items = showPeptides ? sortedPeptides : sortedHerbs;
  const showEmpty = !loading && (!items || items.length === 0);

  return (
    <section ref={ref} id="about-platform-ranking" className="hp-section" aria-labelledby="hp-platform-ranking-title">
      <div className="hp-about-shell max-w-6xl mx-auto px-6 lg:px-8">
        <span className="hp-about-bignum" aria-hidden="true" data-label={SPINE_LABEL}>04</span>
        <div className="max-w-2xl mb-8">
          <span className="hp-eyebrow">{t('pages.about.platform.ranking.eyebrow')}</span>
          <h2 id="hp-platform-ranking-title" className="hp-h2">{t('pages.about.platform.ranking.title')}</h2>
          <p className="hp-lead">{t('pages.about.platform.ranking.subtitle')}</p>
        </div>

        <div className="hp-card p-6">
          {/* Tab 切换 */}
          <div role="tablist" aria-label={t('pages.about.platform.ranking.title')} className="inline-flex flex-wrap gap-2">
            <button
              type="button"
              role="tab"
              aria-selected={showPeptides}
              onClick={() => changeTab('peptides')}
              className="hp-about-tab text-body-sm px-4 py-2 inline-flex items-center gap-1.5"
            >
              <Dna size={14} /> {t('pages.about.platform.ranking.tabPeptides')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={!showPeptides}
              onClick={() => changeTab('herbs')}
              className="hp-about-tab text-body-sm px-4 py-2 inline-flex items-center gap-1.5"
            >
              <Flame size={14} /> {t('pages.about.platform.ranking.tabHerbs')}
            </button>
          </div>

          {/* 预览条数说明 */}
          {!loading && items && items.length > 0 && (
            <p className="text-caption mt-3" style={{ color: 'var(--text-secondary)' }}>
              {t('pages.about.platform.ranking.previewTop', { count: formatNumber(items.length) })}
            </p>
          )}

          {/* 客户端排序切换 */}
          {!loading && items && items.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-caption" style={{ color: 'var(--text-secondary)' }}>
                {t('pages.about.platform.ranking.sortLabel')}
              </span>
              {showPeptides ? (
                <>
                  {(['rank', 'activity', 'mw'] as PeptideSort[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={peptideSort === m}
                      onClick={() => setPeptideSort(m)}
                      className="hp-about-chip text-caption px-3 py-1.5"
                      style={peptideSort === m ? { borderColor: 'var(--color-primary)', color: 'var(--color-primary)' } : undefined}
                    >
                      {m === 'rank' && t('pages.about.platform.ranking.sortRank')}
                      {m === 'activity' && t('pages.about.platform.ranking.sortActivity')}
                      {m === 'mw' && t('pages.about.platform.ranking.sortMw')}
                    </button>
                  ))}
                </>
              ) : (
                <>
                  {(['rank', 'heat', 'ob'] as HerbSort[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={herbSort === m}
                      onClick={() => setHerbSort(m)}
                      className="hp-about-chip text-caption px-3 py-1.5"
                      style={herbSort === m ? { borderColor: 'var(--color-primary)', color: 'var(--color-primary)' } : undefined}
                    >
                      {m === 'rank' && t('pages.about.platform.ranking.sortRank')}
                      {m === 'heat' && t('pages.about.platform.ranking.sortHeat')}
                      {m === 'ob' && t('pages.about.platform.ranking.sortOb')}
                    </button>
                  ))}
                </>
              )}
            </div>
          )}

          {loading && (
            <p className="text-body-sm mt-6 inline-flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
              <Loader2 size={16} className="animate-spin text-[var(--color-primary)]" />
              {t('pages.about.platform.ranking.rankLabel')}…
            </p>
          )}

          {/* 排行榜列表（肽行 / 药材行可展开） */}
          {!loading && showPeptides && sortedPeptides.length > 0 && (
            <ol className="mt-5 flex flex-col gap-2">
              {sortedPeptides.map((p, i) => {
                const isOpen = expandedPeptide === i;
                return (
                  <li key={`${p.sequence}-${i}`} className="hp-reveal px-4 py-3" style={{ border: '1px solid var(--border-color,#e2e8f0)', borderRadius: 'var(--radius-Apple-sm)' }}>
                    <button
                      type="button"
                      onClick={() => setExpandedPeptide((cur) => (cur === i ? null : i))}
                      aria-expanded={isOpen}
                      className="w-full text-left flex items-start gap-3"
                    >
                      <span className="inline-flex items-center gap-1 text-caption font-semibold shrink-0 mt-0.5" style={{ color: 'var(--color-primary)' }}>
                        <Trophy size={13} /> {p.rank ?? i + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1 text-body-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                          {isOpen ? <ChevronDown size={14} className="shrink-0 text-[var(--color-primary)]" /> : <ChevronRight size={14} className="shrink-0 text-[var(--text-tertiary,var(--text-secondary))]" />}
                          <span className="font-mono">{p.sequence}</span>
                          {p.activity_type && (
                            <span className="text-caption ml-1" style={{ color: 'var(--text-secondary)' }}>{p.activity_type}</span>
                          )}
                        </span>
                        <span className="block text-caption mt-1" style={{ color: 'var(--text-secondary)' }}>
                          <FlaskConical size={12} className="inline mr-1 -mt-0.5" />
                          {t('pages.about.platform.ranking.activityLabel')}{' '}
                          <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                            {p.activity_display ?? (p.activity_value !== undefined ? `${p.activity_value}${p.activity_unit ?? ''}` : '—')}
                          </span>
                          {p.source_protein && (
                            <span> · {t('pages.about.platform.ranking.sourceProtein')} {p.source_protein}</span>
                          )}
                          {p.molecular_weight !== undefined && (
                            <span> · {t('pages.about.platform.ranking.molWeight')} {formatDecimal1(p.molecular_weight)}</span>
                          )}
                        </span>
                      </span>
                    </button>
                    {/* 展开：肽细节（水解酶 / 序列长度 / 测量类型） */}
                    {isOpen && (
                      <dl className="mt-2 ml-8 pt-2 flex flex-wrap gap-x-4 gap-y-1 text-caption" style={{ borderTop: '1px solid var(--border-color,#e2e8f0)', color: 'var(--text-secondary)' }}>
                        {p.hydrolysis_enzyme && (
                          <span>{t('pages.about.platform.ranking.detailHydrolysis')} {p.hydrolysis_enzyme}</span>
                        )}
                        {p.seq_length !== undefined && (
                          <span>{t('pages.about.platform.ranking.detailSeqLength')} {p.seq_length}</span>
                        )}
                        {p.measure_type && (
                          <span>{t('pages.about.platform.ranking.detailMeasureType')} {p.measure_type}</span>
                        )}
                        {p.activity_value !== undefined && (
                          <span>{t('pages.about.platform.ranking.activityLabel')} {p.activity_value}{p.activity_unit ?? ''}</span>
                        )}
                      </dl>
                    )}
                  </li>
                );
              })}
            </ol>
          )}

          {/* M1 数据口径提示：活性值可能同质（同值并列），避免被误读为精排名 */}
          {!loading && showPeptides && sortedPeptides.length > 0 && (
            <p className="text-caption mt-3" style={{ color: 'var(--text-tertiary)' }}>
              {t('pages.about.platform.ranking.activityTieNote')}
            </p>
          )}

          {!loading && !showPeptides && sortedHerbs.length > 0 && (
            <ol className="mt-5 flex flex-col gap-2">
              {sortedHerbs.map((h, i) => {
                const isOpen = expandedHerb === i;
                return (
                  <li key={`${h.name_cn}-${i}`} className="hp-reveal px-4 py-3" style={{ border: '1px solid var(--border-color,#e2e8f0)', borderRadius: 'var(--radius-Apple-sm)' }}>
                    <button
                      type="button"
                      onClick={() => setExpandedHerb((cur) => (cur === i ? null : i))}
                      aria-expanded={isOpen}
                      className="w-full text-left flex items-start gap-3"
                    >
                      <span className="inline-flex items-center gap-1 text-caption font-semibold shrink-0 mt-0.5" style={{ color: 'var(--color-primary)' }}>
                        <Trophy size={13} /> {h.rank ?? i + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1 text-body-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                          {isOpen ? <ChevronDown size={14} className="shrink-0 text-[var(--color-primary)]" /> : <ChevronRight size={14} className="shrink-0 text-[var(--text-tertiary,var(--text-secondary))]" />}
                          {h.name_cn}
                          {h.name_latin && (
                            <span className="text-caption ml-1" style={{ color: 'var(--text-secondary)' }}>{h.name_latin}</span>
                          )}
                        </span>
                        <span className="block text-caption mt-1 flex flex-wrap gap-x-3 gap-y-1" style={{ color: 'var(--text-secondary)' }}>
                          {h.heat_score !== undefined && (
                            <span className="inline-flex items-center gap-1">
                              <Flame size={12} className="text-[var(--color-primary)]" />
                              {t('pages.about.platform.ranking.heatScore')} {formatNumber(h.heat_score)}
                            </span>
                          )}
                          {h.ob_percent !== undefined && (
                            <span>OB {formatDecimal1(h.ob_percent)}</span>
                          )}
                          {h.dl_value !== undefined && (
                            <span>DL {formatDecimal2(h.dl_value)}</span>
                          )}
                          {h.effects && <span>· {h.effects}</span>}
                        </span>
                      </span>
                    </button>
                    {/* 展开：药材细节 + 跨模块联动 */}
                    {isOpen && (
                      <div className="mt-2 ml-8 pt-2" style={{ borderTop: '1px solid var(--border-color,#e2e8f0)' }}>
                        <dl className="flex flex-wrap gap-x-4 gap-y-1 text-caption" style={{ color: 'var(--text-secondary)' }}>
                          {h.compound_count !== undefined && (
                            <span>{t('pages.about.platform.ranking.detailCompoundCount')} {formatNumber(h.compound_count)}</span>
                          )}
                          {h.target_count !== undefined && (
                            <span>{t('pages.about.platform.ranking.detailTargetCount')} {formatNumber(h.target_count)}</span>
                          )}
                          {h.category && (
                            <span>{t('pages.about.platform.ranking.detailCategory')} {h.category}</span>
                          )}
                        </dl>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => bringToExplore(h.name_cn ?? '')}
                            className="hp-about-chip text-caption px-3 py-1.5 inline-flex items-center gap-1"
                          >
                            <Network size={12} /> {t('pages.about.platform.ranking.bringToExplore')}
                          </button>
                          <button
                            type="button"
                            onClick={() => bringToSearch(h.name_cn ?? '')}
                            className="hp-about-chip text-caption px-3 py-1.5 inline-flex items-center gap-1"
                          >
                            <Search size={12} /> {t('pages.about.platform.ranking.bringToSearch')}
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          )}

          {/* M3 药材传统功效免责 + M2 OB 口径提示（就近呈现，循证克制） */}
          {!loading && !showPeptides && sortedHerbs.length > 0 && (
            <div className="mt-3 flex flex-col gap-1">
              <p className="text-caption" style={{ color: 'var(--text-tertiary)' }}>
                {t('pages.about.platform.search.effectsNote')}
              </p>
              <p className="text-caption" style={{ color: 'var(--text-tertiary)' }}>
                {t('pages.about.platform.ranking.obRawNote')}
              </p>
            </div>
          )}

          {/* 空态：端点失败 / 无数据降级 */}
          {showEmpty && (
            <p className="text-body-sm mt-6" style={{ color: 'var(--text-secondary)' }}>
              {t('pages.about.platform.ranking.inVitroNote')}
            </p>
          )}

          {/* 合规免责 + 登录引导 */}
          <p className="text-caption mt-5" style={{ color: 'var(--text-secondary)' }}>
            {t('pages.about.platform.ranking.inVitroNote')}
          </p>
          <Link to="/login" className="hp-cta-outline inline-flex items-center gap-2 mt-4">
            <LogIn size={16} />
            {t('pages.about.platform.ranking.loginForRanking')}
          </Link>
        </div>
      </div>
    </section>
  );
}
