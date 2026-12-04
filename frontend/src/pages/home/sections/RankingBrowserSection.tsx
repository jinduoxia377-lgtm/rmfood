/**
 * RankingBrowserSection — /about-platform「功能 C：活性肽 / 药食同源热度排行浏览器」
 *
 * 真实交互（非展示）：Tab 切换「高活性肽 / 药食同源热度」→ 各取一个公开排行端点 → 排行榜列表。
 *   肽：序列 + 活性 + 来源蛋白 + 分子量；药材：热度 + OB/DL + 功效。公开轻量预览（limit=10），
 *   底部登录引导看完整排行。不重复受保护 /databases 页。
 *
 * 数据纪律：复用 aboutPlatformApi（AbortController + 3000ms 超时，永不 throw/hang）。Tab 首次切换
 *   才拉对应端点并缓存，避免一次打两个；失败/超时 → 友好空态 + 登录引导。
 * 合规：活性一律标「体外/预测活性，非人体疗效」；循证克制，不做疗效承诺。
 *
 * i18n：消费 pages.about.platform.ranking.*（另一路 about-func-i18n 建键，本组件不建键）。
 * CSS：hp-section 系列 + about.css 的 hp-about-tab / hp-about-highlight。
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Loader2, Dna, Flame, Trophy, FlaskConical, LogIn } from 'lucide-react';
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

export function RankingBrowserSection() {
  const { t } = useTranslation();
  const ref = useReveal<HTMLElement>();

  const [tab, setTab] = useState<Tab>('peptides');
  const [peptides, setPeptides] = useState<RankingPeptide[] | null>(null);
  const [herbs, setHerbs] = useState<RankingHerb[] | null>(null);
  const [loading, setLoading] = useState(false);

  // Tab 首次进入才拉对应端点并缓存；切回已拉过的 tab 不重复请求
  useEffect(() => {
    let cancelled = false;
    if (tab === 'peptides' && peptides !== null) return;
    if (tab === 'herbs' && herbs !== null) return;
    setLoading(true);
    (async () => {
      if (tab === 'peptides') {
        const data = await fetchRankingPeptides(10);
        if (!cancelled) setPeptides(data);
      } else {
        const data = await fetchRankingFoodHomology(10);
        if (!cancelled) setHerbs(data);
      }
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const showPeptides = tab === 'peptides';
  const items = showPeptides ? peptides : herbs;
  const showEmpty = !loading && (!items || items.length === 0);

  return (
    <section ref={ref} id="about-platform-ranking" className="hp-section" aria-labelledby="hp-platform-ranking-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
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
              onClick={() => setTab('peptides')}
              className="hp-about-tab text-body-sm px-4 py-2 inline-flex items-center gap-1.5"
            >
              <Dna size={14} /> {t('pages.about.platform.ranking.tabPeptides')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={!showPeptides}
              onClick={() => setTab('herbs')}
              className="hp-about-tab text-body-sm px-4 py-2 inline-flex items-center gap-1.5"
            >
              <Flame size={14} /> {t('pages.about.platform.ranking.tabHerbs')}
            </button>
          </div>

          {loading && (
            <p className="text-body-sm mt-6 inline-flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
              <Loader2 size={16} className="animate-spin text-[var(--color-primary)]" />
              {t('pages.about.platform.ranking.rankLabel')}…
            </p>
          )}

          {/* 排行榜列表 */}
          {!loading && items && items.length > 0 && (
            <ol className="mt-5 flex flex-col gap-2">
              {showPeptides
                ? (items as RankingPeptide[]).map((p, i) => (
                    <li key={`${p.sequence}-${i}`} className="hp-reveal flex items-start gap-3 px-4 py-3" style={{ border: '1px solid var(--border-color,#e2e8f0)', borderRadius: 'var(--radius-Apple-sm)' }}>
                      <span className="inline-flex items-center gap-1 text-caption font-semibold shrink-0 mt-0.5" style={{ color: 'var(--color-primary)' }}>
                        <Trophy size={13} /> {p.rank ?? i + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-body-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                          <span className="font-mono">{p.sequence}</span>
                          {p.activity_type && (
                            <span className="text-caption ml-2" style={{ color: 'var(--text-secondary)' }}>{p.activity_type}</span>
                          )}
                        </p>
                        <p className="text-caption mt-1" style={{ color: 'var(--text-secondary)' }}>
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
                        </p>
                      </div>
                    </li>
                  ))
                : (items as RankingHerb[]).map((h, i) => (
                    <li key={`${h.name_cn}-${i}`} className="hp-reveal flex items-start gap-3 px-4 py-3" style={{ border: '1px solid var(--border-color,#e2e8f0)', borderRadius: 'var(--radius-Apple-sm)' }}>
                      <span className="inline-flex items-center gap-1 text-caption font-semibold shrink-0 mt-0.5" style={{ color: 'var(--color-primary)' }}>
                        <Trophy size={13} /> {h.rank ?? i + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-body-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                          {h.name_cn}
                          {h.name_latin && (
                            <span className="text-caption ml-2" style={{ color: 'var(--text-secondary)' }}>{h.name_latin}</span>
                          )}
                        </p>
                        <p className="text-caption mt-1 flex flex-wrap gap-x-3 gap-y-1" style={{ color: 'var(--text-secondary)' }}>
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
                        </p>
                      </div>
                    </li>
                  ))}
            </ol>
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
