/**
 * IngredientSearchSection — /about-platform「功能 A：药食同源原料实时检索器」
 *
 * 真实交互（非展示）：受控输入框 → 300ms 防抖（useFoodMaterialSearch）→ 实时结果列表
 *   → 点击行展开详情（关联确证活性肽 + DOI 溯源）。公开轻量预览，底部登录引导，不重复 /databases。
 *
 * 数据纪律：复用 aboutPlatformApi（AbortController + 3000ms 超时 + 300ms 防抖 + 结果缓存防限流 60/min，
 *   永不 throw/hang）。端点失败/超时 → 友好空态 + 登录引导。详情 404（pending/review 原料）→
 *   返回 null → 渲染「暂不可用」而非报错。
 * 合规：effects 仅作传统功效描述 + 免责说明；确证肽仅展示带 DOI 的条目；循证克制语气。
 *
 * i18n：消费 pages.about.platform.search.*（另一路 about-func-i18n 建键，本组件不建键）。
 * CSS：hp-section/hp-eyebrow/hp-h2/hp-lead/hp-card + about.css 的 hp-about-search-input/hp-about-result-row/hp-about-highlight。
 */
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Search, ChevronDown, ChevronRight, Loader2, Leaf, ShieldCheck, Dna, ExternalLink, LogIn } from 'lucide-react';
import { useReveal } from '../useReveal';
import {
  useFoodMaterialSearch,
  fetchFoodMaterialDetail,
  type FoodMaterial,
  type FoodMaterialDetail,
} from '../aboutPlatformApi';
import '../about.css';

/** 详情请求三种终态：加载中 / 不可用(null/404) / 可用数据。 */
type DetailState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'unavailable' }
  | { kind: 'ready'; data: FoodMaterialDetail };

export function IngredientSearchSection() {
  const { t } = useTranslation();
  const ref = useReveal<HTMLElement>();

  const [query, setQuery] = useState('');
  const { data: results, loading } = useFoodMaterialSearch(query);

  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<DetailState>({ kind: 'idle' });
  // 已请求过详情的 id → 结果，避免重复打端点（限流防护）
  const [detailCache, setDetailCache] = useState<Map<number, DetailState>>(new Map());
  // 用 ref 跟踪当前展开 id，避免异步回调里读到过期闭包值
  const expandedIdRef = useRef<number | null>(null);
  expandedIdRef.current = expandedId;

  async function toggleExpand(item: FoodMaterial) {
    const id = item.id;
    if (id === undefined) return;
    // 再次点击已展开行 → 收起
    if (expandedId === id) {
      setExpandedId(null);
      setDetail({ kind: 'idle' });
      return;
    }
    setExpandedId(id);
    // 命中缓存 → 即时展示
    const cached = detailCache.get(id);
    if (cached) {
      setDetail(cached);
      return;
    }
    setDetail({ kind: 'loading' });
    const data = await fetchFoodMaterialDetail(id);
    // 404（待审原料）与失败统一 → unavailable，非报错
    const next: DetailState = data ? { kind: 'ready', data } : { kind: 'unavailable' };
    if (expandedIdRef.current === id) setDetail(next);
    setDetailCache((m) => new Map(m).set(id, next));
  }

  const hasQuery = query.trim().length > 0;
  const showEmpty = hasQuery && !loading && (!results || results.length === 0);

  return (
    <section ref={ref} id="about-platform-search" className="hp-section" aria-labelledby="hp-platform-search-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div className="max-w-2xl mb-8">
          <span className="hp-eyebrow">{t('pages.about.platform.search.eyebrow')}</span>
          <h2 id="hp-platform-search-title" className="hp-h2">{t('pages.about.platform.search.title')}</h2>
          <p className="hp-lead">{t('pages.about.platform.search.subtitle')}</p>
        </div>

        <div className="hp-card p-6">
          {/* 受控输入框（防抖检索） */}
          <div className="relative">
            <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-tertiary,var(--text-secondary))]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('pages.about.platform.search.placeholder')}
              aria-label={t('pages.about.platform.search.title')}
              className="hp-about-search-input text-body pl-11 pr-10 py-3"
            />
            {loading && (
              <Loader2 size={18} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--color-primary)] animate-spin" />
            )}
          </div>
          <p className="text-caption mt-2" style={{ color: 'var(--text-secondary)' }}>
            {t('pages.about.platform.search.searchHint')}
          </p>

          {/* 结果列表 */}
          {results && results.length > 0 && (
            <ul className="mt-5 flex flex-col gap-2">
              {results.map((item) => {
                const isOpen = expandedId === item.id;
                return (
                  <li key={item.id ?? item.name_cn} className="hp-reveal">
                    <button
                      type="button"
                      onClick={() => toggleExpand(item)}
                      aria-expanded={isOpen}
                      className="hp-about-result-row text-body-sm px-4 py-3"
                    >
                      <span className="flex items-center gap-2">
                        {isOpen ? (
                          <ChevronDown size={16} className="shrink-0 text-[var(--color-primary)]" />
                        ) : (
                          <ChevronRight size={16} className="shrink-0 text-[var(--text-tertiary,var(--text-secondary))]" />
                        )}
                        <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {item.name_cn}
                        </span>
                        {item.food_homology && (
                          <span className="hp-about-highlight text-caption px-2 py-0.5 gap-1">
                            <Leaf size={12} /> {t('pages.about.platform.search.foodHomologyBadge')}
                          </span>
                        )}
                      </span>
                      {/* 别名 / 分类 / 安全等级 一行 */}
                      <span className="block text-caption mt-1 pl-6" style={{ color: 'var(--text-secondary)' }}>
                        {item.aliases && item.aliases.length > 0 && (
                          <span>{item.aliases.slice(0, 3).join('、')} · </span>
                        )}
                        {item.category && (
                          <span>
                            {t('pages.about.platform.search.categoryLabel')} {item.category} ·{' '}
                          </span>
                        )}
                        {item.toxicity_class && (
                          <span className="inline-flex items-center gap-1">
                            <ShieldCheck size={12} />
                            {t('pages.about.platform.search.safetyLabel')} {item.toxicity_class}
                          </span>
                        )}
                      </span>
                    </button>

                    {/* 展开详情：关联确证活性肽 + DOI 溯源 */}
                    {isOpen && (
                      <div className="mt-2 mb-1 ml-6 mr-2 p-4 text-body-sm" style={{ borderLeft: '2px solid var(--color-primary)', color: 'var(--text-secondary)' }}>
                        {detail.kind === 'loading' && (
                          <span className="inline-flex items-center gap-2">
                            <Loader2 size={14} className="animate-spin text-[var(--color-primary)]" />
                            {t('pages.about.platform.search.viewDetail')}…
                          </span>
                        )}
                        {detail.kind === 'unavailable' && (
                          <span>{t('pages.about.platform.search.resultsEmpty')}</span>
                        )}
                        {detail.kind === 'ready' && (
                          <div className="flex flex-col gap-3">
                            {detail.data.effects && (
                              <p>
                                <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                                  {t('pages.about.platform.search.effectsNote')}
                                </span>{' '}
                                {detail.data.effects}
                              </p>
                            )}
                            {/* 确证活性肽：仅展示带 DOI 的（已在 api 层过滤） */}
                            {detail.data.bioactive_peptides && detail.data.bioactive_peptides.length > 0 ? (
                              <div>
                                <p className="inline-flex items-center gap-1.5 font-medium" style={{ color: 'var(--text-primary)' }}>
                                  <Dna size={14} className="text-[var(--color-primary)]" />
                                  {t('pages.about.platform.search.relatedPeptides')}
                                </p>
                                <ul className="mt-2 flex flex-col gap-2">
                                  {detail.data.bioactive_peptides.map((p, i) => (
                                    <li key={`${p.sequence}-${i}`} className="text-caption" style={{ color: 'var(--text-secondary)' }}>
                                      <span className="font-medium" style={{ color: 'var(--text-primary)' }}>{p.sequence}</span>
                                      {p.activity_type && <span> · {p.activity_type}</span>}
                                      {p.literature_doi && (
                                        <span className="block mt-0.5">
                                          {t('pages.about.platform.search.peptideTraceability')}:{' '}
                                          <a
                                            href={`https://doi.org/${p.literature_doi}`}
                                            target="_blank"
                                            rel="noreferrer noopener"
                                            className="inline-flex items-center gap-1 underline"
                                            style={{ color: 'var(--color-primary)' }}
                                          >
                                            {p.literature_doi} <ExternalLink size={11} />
                                          </a>
                                        </span>
                                      )}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            ) : (
                              <p className="text-caption">{t('pages.about.platform.search.relatedPeptides')}: —</p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {/* 空态：有词但无结果 / 端点失败降级 */}
          {showEmpty && (
            <p className="text-body-sm mt-5" style={{ color: 'var(--text-secondary)' }}>
              {t('pages.about.platform.search.resultsEmpty')}
            </p>
          )}

          {/* 合规免责 + 登录引导 */}
          <p className="text-caption mt-5" style={{ color: 'var(--text-secondary)' }}>
            {t('pages.about.platform.search.effectsNote')}
          </p>
          <Link to="/login" className="hp-cta-outline inline-flex items-center gap-2 mt-4">
            <LogIn size={16} />
            {t('pages.about.platform.search.loginForFull')}
          </Link>
        </div>
      </div>
    </section>
  );
}
