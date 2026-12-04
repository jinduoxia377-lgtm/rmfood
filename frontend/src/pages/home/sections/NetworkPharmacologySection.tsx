/**
 * NetworkPharmacologySection — /about-platform「功能 B：药材→化合物网络药理链路探索」
 *
 * 真实交互（非展示）：药材名输入 / 热门药材 chips → GET cross-search → 「1 药材 → N 化合物」两跳
 *   （不画完整图谱）。化合物卡显示 OB/DL/MW；ob≥30 && dl≥0.18 高亮「潜在活性化合物」+ 循证说明。
 * 公开轻量预览，底部登录引导看全谱图谱。⚠️ KG 全谱端点全需鉴权(401)，本组件只用 cross-search。
 *
 * 数据纪律：复用 aboutPlatformApi.fetchCrossSearch（AbortController + 3000ms 超时，永不 throw/hang）。
 *   失败/超时 → 友好空态 + 登录引导。热门药材为检索词本身（后端按中文药名匹配，属数据标识，非 UI 文案）。
 * 合规：OB/DL 阈值提示仅代表研究优先级，不代表疗效；循证克制语气。
 *
 * i18n：消费 pages.about.platform.explore.*（另一路 about-func-i18n 建键，本组件不建键）。
 * CSS：hp-section 系列 + about.css 的 hp-about-search-input / hp-about-chip / hp-about-link-node / hp-about-highlight。
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Search, Loader2, ArrowRight, Sparkles, Network, LogIn } from 'lucide-react';
import { useReveal } from '../useReveal';
import {
  fetchCrossSearch,
  formatDecimal1,
  formatDecimal2,
  formatNumber,
  type CrossSearchResult,
} from '../aboutPlatformApi';
import '../about.css';

/** 热门药材检索词（后端按中文药名匹配，属数据标识；非 UI 标签故不 i18n）。 */
const POPULAR_HERBS = ['菊花', '生姜', '枸杞', '山药'] as const;

/** 潜在活性化合物阈值（网络药理学常用）：OB≥30% 且 DL≥0.18。 */
const OB_THRESHOLD = 30;
const DL_THRESHOLD = 0.18;

export function NetworkPharmacologySection() {
  const { t } = useTranslation();
  const ref = useReveal<HTMLElement>();

  const [inputValue, setInputValue] = useState('');
  const [activeHerb, setActiveHerb] = useState<string | null>(null);
  const [result, setResult] = useState<CrossSearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false); // 是否已发起过一次检索（区分初始态与空结果）

  async function runSearch(name: string) {
    const herb = name.trim();
    if (!herb) return;
    setInputValue(herb);
    setActiveHerb(herb);
    setSearched(true);
    setLoading(true);
    const data = await fetchCrossSearch(herb);
    setResult(data);
    setLoading(false);
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    void runSearch(inputValue);
  }

  const herb = result?.herb;
  const compounds = result?.compounds ?? [];
  const highlighted = compounds.filter(
    (c) => (c.ob ?? -Infinity) >= OB_THRESHOLD && (c.dl ?? -Infinity) >= DL_THRESHOLD,
  );
  const showEmpty = searched && !loading && (!result || (compounds.length === 0 && !herb));

  return (
    <section ref={ref} id="about-platform-explore" className="hp-section hp-section-alt" aria-labelledby="hp-platform-explore-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div className="max-w-2xl mb-8">
          <span className="hp-eyebrow">{t('pages.about.platform.explore.eyebrow')}</span>
          <h2 id="hp-platform-explore-title" className="hp-h2">{t('pages.about.platform.explore.title')}</h2>
          <p className="hp-lead">{t('pages.about.platform.explore.subtitle')}</p>
        </div>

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
                onClick={() => void runSearch(h)}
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

          {/* 两跳链路：药材节点 → 化合物节点 */}
          {!loading && herb && (
            <div className="mt-6">
              <div className="flex flex-wrap items-center gap-3">
                <span className="hp-about-link-node text-body-sm px-4 py-2">
                  <span className="font-semibold">{herb.name_cn}</span>
                  {herb.name_latin && (
                    <span className="text-caption ml-2" style={{ color: 'var(--text-secondary)' }}>
                      {herb.name_latin}
                    </span>
                  )}
                </span>
                <ArrowRight size={20} className="hp-about-link-arrow" />
                <span className="text-body-sm" style={{ color: 'var(--text-secondary)' }}>
                  {herb.compound_count !== undefined
                    ? t('pages.about.platform.explore.compoundsCount', { count: formatNumber(herb.compound_count) })
                    : t('pages.about.platform.explore.compoundNode')}
                </span>
              </div>
              {herb.effects && (
                <p className="text-caption mt-2" style={{ color: 'var(--text-secondary)' }}>
                  {herb.effects}
                </p>
              )}
            </div>
          )}

          {/* 化合物卡片网格（OB/DL/MW；阈值高亮潜在活性） */}
          {!loading && compounds.length > 0 && (
            <div className="mt-5 grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {compounds.slice(0, 12).map((c, i) => {
                const isPotential =
                  (c.ob ?? -Infinity) >= OB_THRESHOLD && (c.dl ?? -Infinity) >= DL_THRESHOLD;
                const ob = formatDecimal1(c.ob);
                const dl = formatDecimal2(c.dl);
                const mw = formatDecimal1(c.mw);
                return (
                  <div
                    key={c.mol_id ?? `${c.name}-${i}`}
                    className={`hp-card p-4 ${isPotential ? 'hp-reveal' : ''}`}
                    style={
                      isPotential
                        ? { borderColor: 'var(--color-primary)' }
                        : undefined
                    }
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-body-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                        {c.name}
                      </span>
                      {isPotential && (
                        <span className="hp-about-highlight text-caption px-2 py-0.5 gap-1 shrink-0">
                          <Sparkles size={12} /> {t('pages.about.platform.explore.potentialActive')}
                        </span>
                      )}
                    </div>
                    {c.mol_id && (
                      <p className="text-caption mt-1" style={{ color: 'var(--text-secondary)' }}>{c.mol_id}</p>
                    )}
                    <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-caption" style={{ color: 'var(--text-secondary)' }}>
                      {ob !== null && (
                        <span>
                          {t('pages.about.platform.explore.obLabel')} {ob}
                        </span>
                      )}
                      {dl !== null && (
                        <span>
                          {t('pages.about.platform.explore.dlLabel')} {dl}
                        </span>
                      )}
                      {mw !== null && (
                        <span>
                          {t('pages.about.platform.explore.mwLabel')} {mw}
                        </span>
                      )}
                    </dl>
                  </div>
                );
              })}
            </div>
          )}

          {/* 空态：检索无结果 / 端点失败降级 */}
          {showEmpty && (
            <p className="text-body-sm mt-6" style={{ color: 'var(--text-secondary)' }}>
              {t('pages.about.platform.explore.emptyHint')}
            </p>
          )}

          {/* 循证说明 + 登录引导 */}
          {(highlighted.length > 0 || compounds.length > 0) && (
            <p className="text-caption mt-5" style={{ color: 'var(--text-secondary)' }}>
              {t('pages.about.platform.explore.potentialHint')}
            </p>
          )}
          <Link to="/login" className="hp-cta-outline inline-flex items-center gap-2 mt-4">
            <LogIn size={16} />
            {t('pages.about.platform.explore.loginForGraph')}
          </Link>
        </div>
      </div>
    </section>
  );
}
