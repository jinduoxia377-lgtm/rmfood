/**
 * IngredientSearchSection — /about-platform「功能 A：药食同源原料实时检索器」
 *
 * 真实交互（非展示）：受控输入框 → 300ms 防抖（useFoodMaterialSearch）→ 实时结果列表
 *   → 点击行展开「原料档案」多分区详情：身份（拉丁名/英文名/别名/分类）、安全分级、活性成分、
 *   适应症（配循证免责）、GB 标准、功效（配免责）、关联确证活性肽（仅带 DOI）。字段缺失→隐藏该分区。
 * 公开轻量预览，底部登录引导，不重复 /databases。
 *
 * URL 状态同步（GEO/可分享）：useSearchParams 双向绑定检索词（?q=枸杞）与展开原料 id（?focus=15），
 *   replace 方式改 URL 不刷页；外部改 ?q（如排行页跨模块带入）→ 读同步 effect 回灌输入框。
 *
 * 数据纪律：复用 aboutPlatformApi（AbortController + 3000ms 超时 + 300ms 防抖 + 结果缓存防限流 60/min，
 *   永不 throw/hang）。端点失败/超时 → 友好空态 + 登录引导。详情 404（pending/review 原料）→
 *   返回 null → 渲染「暂不可用」而非报错。
 * 合规：effects/indications 仅作传统功效描述 + 免责说明；确证肽仅展示带 DOI 的条目；循证克制语气。
 *
 * i18n：消费 pages.about.platform.search.*（本组件不建键，新增键由 lead 统一补）。
 * CSS：hp-section/hp-eyebrow/hp-h2/hp-lead/hp-card + about.css 的 hp-about-search-input/hp-about-result-row/hp-about-highlight。
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Search,
  ChevronDown,
  ChevronRight,
  Loader2,
  Leaf,
  ShieldCheck,
  Dna,
  ExternalLink,
  LogIn,
  Tag,
  FlaskConical,
  Info,
  BadgeCheck,
} from 'lucide-react';
import { useReveal } from '../useReveal';
import {
  useFoodMaterialSearch,
  fetchFoodMaterialDetail,
  type FoodMaterial,
  type FoodMaterialDetail,
} from '../aboutPlatformApi';
import '../about.css';

/** 序号脊竖排 section 名（接 about.css .hp-about-bignum::after{content:attr(data-label)} 钩子）。
 *  纯展示/aria-hidden 装饰，走本文件常量而非新增 i18n 键。 */
const SPINE_LABEL = '原料检索';

/** 详情请求三种终态：加载中 / 不可用(null/404) / 可用数据。 */
type DetailState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'unavailable' }
  | { kind: 'ready'; data: FoodMaterialDetail };

/** 原料档案单分区（标题 + 内容）。内容为空由调用方保证不渲染。 */
function ProfileBlock({
  icon,
  label,
  children,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
}) {
  return (
    <div>
      <p className="inline-flex items-center gap-1.5 font-medium" style={{ color: 'var(--text-primary)' }}>
        {icon}
        {label}
      </p>
      <div className="mt-1 text-caption" style={{ color: 'var(--text-secondary)' }}>
        {children}
      </div>
    </div>
  );
}

export function IngredientSearchSection() {
  const { t } = useTranslation();
  const ref = useReveal<HTMLElement>();
  const [searchParams, setSearchParams] = useSearchParams();

  // 检索词：初始化自 ?q=（深链），双向同步 URL
  const [query, setQuery] = useState(() => searchParams.get('q') ?? '');
  const { data: results, loading } = useFoodMaterialSearch(query);

  // 展开的原料 id：初始化自 ?focus=（深链）
  const [expandedId, setExpandedId] = useState<number | null>(() => {
    const f = searchParams.get('focus');
    if (!f) return null;
    const n = Number(f);
    return Number.isFinite(n) ? n : null;
  });

  // 详情状态 + 缓存（ref 避免缓存更新触发 effect 重跑）
  const [detail, setDetail] = useState<DetailState>({ kind: 'idle' });
  const detailCacheRef = useRef<Map<number, DetailState>>(new Map());
  // 用 ref 跟踪当前展开 id，避免异步回调里读到过期闭包值
  const expandedIdRef = useRef<number | null>(null);
  expandedIdRef.current = expandedId;

  // 读同步：外部改 ?q（排行页跨模块带入）→ 回灌输入框（相同则 no-op，避免与写同步打架）
  useEffect(() => {
    const q = searchParams.get('q') ?? '';
    setQuery((cur) => (cur === q ? cur : q));
  }, [searchParams]);

  // 写同步：检索词 → ?q=（replace 不刷页）
  useEffect(() => {
    setSearchParams((prev) => {
      const q = query.trim();
      const cur = prev.get('q') ?? '';
      if (q === cur) return prev;
      if (q) prev.set('q', q);
      else prev.delete('q');
      return prev;
    }, { replace: true });
  }, [query, setSearchParams]);

  // 写同步：展开 id → ?focus=（replace 不刷页）
  useEffect(() => {
    setSearchParams((prev) => {
      const next = expandedId !== null ? String(expandedId) : '';
      const cur = prev.get('focus') ?? '';
      if (cur === next) return prev;
      if (next) prev.set('focus', next);
      else prev.delete('focus');
      return prev;
    }, { replace: true });
  }, [expandedId, setSearchParams]);

  // 详情拉取：由 expandedId 驱动（点击/深链同一入口），命中 ref 缓存即时返回
  useEffect(() => {
    const id = expandedId;
    if (id === null) {
      setDetail({ kind: 'idle' });
      return;
    }
    const cached = detailCacheRef.current.get(id);
    if (cached) {
      setDetail(cached);
      return;
    }
    let cancelled = false;
    setDetail({ kind: 'loading' });
    void (async () => {
      const data = await fetchFoodMaterialDetail(id);
      if (cancelled) return;
      // 404（待审原料）与失败统一 → unavailable，非报错
      const next: DetailState = data ? { kind: 'ready', data } : { kind: 'unavailable' };
      if (expandedIdRef.current === id) setDetail(next);
      detailCacheRef.current.set(id, next);
    })();
    return () => {
      cancelled = true;
    };
  }, [expandedId]);

  function toggleExpand(item: FoodMaterial) {
    const id = item.id;
    if (id === undefined) return;
    setExpandedId((cur) => (cur === id ? null : id));
  }

  const hasQuery = query.trim().length > 0;
  const showEmpty = hasQuery && !loading && (!results || results.length === 0);

  return (
    <section ref={ref} id="about-platform-search" className="hp-section" aria-labelledby="hp-platform-search-title">
      <div className="hp-about-shell max-w-6xl mx-auto px-6 lg:px-8">
        <span className="hp-about-bignum" aria-hidden="true" data-label={SPINE_LABEL}>02</span>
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

                    {/* 展开详情：原料档案多分区（字段缺失→隐藏分区，不显示空） */}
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
                          <div className="flex flex-col gap-4">
                            {/* 身份：拉丁名 / 英文名 / 别名 / 分类 / 子类 */}
                            {(detail.data.name_latin ||
                              detail.data.name_en ||
                              (detail.data.aliases && detail.data.aliases.length > 0) ||
                              detail.data.category ||
                              detail.data.sub_category) && (
                              <div>
                                <p className="inline-flex items-center gap-1.5 font-medium" style={{ color: 'var(--text-primary)' }}>
                                  <Tag size={14} className="text-[var(--color-primary)]" />
                                  {detail.data.name_cn}
                                </p>
                                <dl className="mt-1 flex flex-col gap-0.5 text-caption" style={{ color: 'var(--text-secondary)' }}>
                                  {detail.data.name_latin && (
                                    <div>
                                      <dt className="inline">{t('pages.about.platform.search.latinName')}: </dt>
                                      <dd className="inline italic" style={{ color: 'var(--text-primary)' }}>{detail.data.name_latin}</dd>
                                    </div>
                                  )}
                                  {detail.data.name_en && (
                                    <div>
                                      <dt className="inline">{t('pages.about.platform.search.englishName')}: </dt>
                                      <dd className="inline" style={{ color: 'var(--text-primary)' }}>{detail.data.name_en}</dd>
                                    </div>
                                  )}
                                  {detail.data.aliases && detail.data.aliases.length > 0 && (
                                    <div>
                                      <dt className="inline">{t('pages.about.platform.search.aliasesLabel')}: </dt>
                                      <dd className="inline">{detail.data.aliases.join('、')}</dd>
                                    </div>
                                  )}
                                  {(detail.data.category || detail.data.sub_category) && (
                                    <div>
                                      <dt className="inline">{t('pages.about.platform.search.categoryLabel')}: </dt>
                                      <dd className="inline">
                                        {detail.data.category ?? '—'}
                                        {detail.data.sub_category ? ` · ${detail.data.sub_category}` : ''}
                                      </dd>
                                    </div>
                                  )}
                                </dl>
                              </div>
                            )}

                            {/* 安全分级 */}
                            {detail.data.toxicity_class && (
                              <ProfileBlock
                                icon={<ShieldCheck size={14} className="text-[var(--color-primary)]" />}
                                label={t('pages.about.platform.search.safetyLabel')}
                              >
                                {detail.data.toxicity_class}
                              </ProfileBlock>
                            )}

                            {/* 活性成分 */}
                            {detail.data.active_ingredients && detail.data.active_ingredients.length > 0 && (
                              <ProfileBlock
                                icon={<FlaskConical size={14} className="text-[var(--color-primary)]" />}
                                label={t('pages.about.platform.search.activeIngredientsLabel')}
                              >
                                <span className="flex flex-wrap gap-1.5">
                                  {detail.data.active_ingredients.map((ing, i) => (
                                    <span
                                      key={`${ing}-${i}`}
                                      className="text-caption px-2 py-0.5"
                                      style={{ border: '1px solid var(--border-color,#e2e8f0)', borderRadius: 'var(--radius-Apple-sm)', color: 'var(--text-secondary)' }}
                                    >
                                      {ing}
                                    </span>
                                  ))}
                                </span>
                              </ProfileBlock>
                            )}

                            {/* 适应症（配循证免责） */}
                            {detail.data.indications && (
                              <ProfileBlock
                                icon={<Info size={14} className="text-[var(--color-primary)]" />}
                                label={t('pages.about.platform.search.indicationsLabel')}
                              >
                                {detail.data.indications}
                                <span className="block mt-0.5">{t('pages.about.platform.search.effectsNote')}</span>
                              </ProfileBlock>
                            )}

                            {/* GB 标准 */}
                            {detail.data.gb_code && (
                              <ProfileBlock
                                icon={<BadgeCheck size={14} className="text-[var(--color-primary)]" />}
                                label={t('pages.about.platform.search.gbCodeLabel')}
                              >
                                {detail.data.gb_code}
                              </ProfileBlock>
                            )}

                            {/* 功效（配循证免责） */}
                            {detail.data.effects && (
                              <ProfileBlock
                                icon={<Leaf size={14} className="text-[var(--color-primary)]" />}
                                label={t('pages.about.platform.search.effectsLabel')}
                              >
                                {detail.data.effects}
                                <span className="block mt-0.5">{t('pages.about.platform.search.effectsNote')}</span>
                              </ProfileBlock>
                            )}

                            {/* 关联确证活性肽：仅展示带 DOI 的（已在 api 层过滤） */}
                            {detail.data.bioactive_peptides && detail.data.bioactive_peptides.length > 0 ? (
                              <ProfileBlock
                                icon={<Dna size={14} className="text-[var(--color-primary)]" />}
                                label={t('pages.about.platform.search.relatedPeptides')}
                              >
                                <ul className="flex flex-col gap-2">
                                  {detail.data.bioactive_peptides.map((p, i) => (
                                    <li key={`${p.sequence}-${i}`} className="text-caption">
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
                              </ProfileBlock>
                            ) : (
                              <p className="text-caption">
                                {t('pages.about.platform.search.relatedPeptides')}: —
                              </p>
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
