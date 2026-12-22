/**
 * NewsGeoPanel — GEO（生成式引擎优化）编辑面板
 *
 * 三块内容：
 *  1. 就绪度评分（`geoScore`）+ 检查清单：告诉编辑「还差什么」，而不是只给个分数；
 *  2. 字段编辑：AI 摘要 / 要点 / FAQ / 来源 / 实体 / 目标问题；
 *  3. GEO 预览：所见即所得地展示生成式引擎会摘录的结构。
 *
 * 完全受控（value/onChange），不做本地状态持久化，因此可同时用于中文稿与译文抽屉。
 */
import { useMemo, useState, type ReactElement } from 'react';
import { Check, Plus, Sparkles, Trash2, Wand2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import '@/styles/components/news-geo-panel.css';
import {
  GEO_LIMITS,
  extractGeoDraft,
  geoScore,
  mergeGeoDraft,
  splitKeywordInput,
  type GeoCheckKey,
  type NewsGeoForm,
} from './newsGeo';

export interface NewsGeoPanelProps {
  value: NewsGeoForm;
  onChange: (next: NewsGeoForm) => void;
  source?: { title?: string; summary?: string; content_markdown?: string };
  disabled?: boolean;
  compact?: boolean;
  idPrefix?: string;
  showPreview?: boolean;
}

const CHECK_LABEL: Record<GeoCheckKey, string> = {
  answer: 'checkAnswer',
  takeaways: 'checkTakeaways',
  faq: 'checkFaq',
  citations: 'checkCitations',
  entities: 'checkEntities',
  keywords: 'checkKeywords',
};

export default function NewsGeoPanel({
  value,
  onChange,
  source,
  disabled = false,
  compact = false,
  idPrefix = 'geo',
  showPreview = true,
}: NewsGeoPanelProps): ReactElement {
  const { t } = useTranslation();
  const [extracted, setExtracted] = useState(false);

  const score = useMemo(() => geoScore(value), [value]);
  const levelText =
    score.level === 'excellent'
      ? t('pages.newsAdmin.geo.scoreExcellent')
      : score.level === 'good'
        ? t('pages.newsAdmin.geo.scoreGood')
        : t('pages.newsAdmin.geo.scoreWeak');

  const patch = <K extends keyof NewsGeoForm>(key: K, next: NewsGeoForm[K]) => {
    onChange({ ...value, [key]: next });
  };

  const canExtract = Boolean(
    !disabled && (source?.content_markdown?.trim() || source?.summary?.trim()),
  );

  const handleExtract = () => {
    const draft = extractGeoDraft(source ?? {});
    onChange(mergeGeoDraft(value, draft));
    setExtracted(true);
  };

  const id = (name: string) => `${idPrefix}-${name}`;
  const cls = compact ? 'ngp ngp--compact' : 'ngp';

  return (
    <section className={cls} aria-labelledby={id('title')}>
      <header className="ngp__header">
        <div className="ngp__intro">
          <h3 className="ngp__title" id={id('title')}>
            <Sparkles size={16} aria-hidden="true" />
            {t('pages.newsAdmin.geo.title')}
          </h3>
          <p className="ngp__lede">{t('pages.newsAdmin.geo.lede')}</p>
        </div>
        <div className="ngp__score" role="group" aria-label={t('pages.newsAdmin.geo.score')}>
          <div className="ngp__score-value">
            <strong>{score.score}</strong>
            <span>/100</span>
          </div>
          <div
            className="ngp__score-bar"
            role="progressbar"
            aria-valuenow={score.score}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={t('pages.newsAdmin.geo.score')}
          >
            <span
              className={`ngp__score-fill ngp__score-fill--${score.level}`}
              style={{ width: `${score.score}%` }}
            />
          </div>
          <span className="ngp__score-level">{levelText}</span>
        </div>
      </header>

      <ul className="ngp__checks">
        {score.checks.map((check) => (
          <li
            key={check.key}
            className={`ngp__check${check.ok ? ' ngp__check--ok' : ''}`}
          >
            {check.ok ? (
              <Check size={14} aria-hidden="true" />
            ) : (
              <X size={14} aria-hidden="true" />
            )}
            <span>{t(`pages.newsAdmin.geo.${CHECK_LABEL[check.key]}`)}</span>
            <span className="ngp__check-points">
              {check.earned}/{check.weight}
            </span>
          </li>
        ))}
      </ul>

      {canExtract && (
        <div className="ngp__extract">
          <button
            type="button"
            className="ngp__btn ngp__btn--ghost"
            onClick={handleExtract}
            disabled={disabled}
          >
            <Wand2 size={14} aria-hidden="true" />
            {t('pages.newsAdmin.geo.extract')}
          </button>
          <span className="ngp__hint">{t('pages.newsAdmin.geo.extractHint')}</span>
          {extracted && (
            <span className="ngp__extracted" role="status">
              {t('pages.newsAdmin.geo.extracted')}
            </span>
          )}
        </div>
      )}

      <div className="ngp__grid">
        {/* AI 摘要 */}
        <div className="ngp__field ngp__field--wide">
          <label htmlFor={id('answer')}>{t('pages.newsAdmin.geo.answer')}</label>
          <textarea
            id={id('answer')}
            value={value.geo_answer}
            rows={3}
            maxLength={2000}
            placeholder={t('pages.newsAdmin.geo.answerPlaceholder')}
            disabled={disabled}
            onChange={(event) => patch('geo_answer', event.target.value)}
          />
          <span className="ngp__hint">
            {t('pages.newsAdmin.geo.answerHint')} · {value.geo_answer.trim().length}/2000
          </span>
        </div>

        {/* 关键词 */}
        <div className="ngp__field ngp__field--wide">
          <label htmlFor={id('keywords')}>{t('pages.newsAdmin.geo.keywords')}</label>
          <input
            id={id('keywords')}
            type="text"
            value={value.seo_keywords.join(', ')}
            placeholder={t('pages.newsAdmin.geo.keywordsPlaceholder')}
            disabled={disabled}
            onChange={(event) => patch('seo_keywords', splitKeywordInput(event.target.value))}
          />
          <span className="ngp__hint">{t('pages.newsAdmin.geo.keywordsHint')}</span>
        </div>

        {/* 关键要点 */}
        <div className="ngp__field ngp__field--wide">
          <span className="ngp__label">{t('pages.newsAdmin.geo.takeaways')}</span>
          <span className="ngp__hint">{t('pages.newsAdmin.geo.takeawaysHint')}</span>
          <ul className="ngp__rows">
            {value.geo_takeaways.map((item, index) => (
              <li className="ngp__row" key={`takeaway-${index}`}>
                <input
                  type="text"
                  value={item}
                  maxLength={300}
                  placeholder={t('pages.newsAdmin.geo.takeawayPlaceholder', { index: index + 1 })}
                  aria-label={t('pages.newsAdmin.geo.takeawayPlaceholder', { index: index + 1 })}
                  disabled={disabled}
                  onChange={(event) => {
                    const next = [...value.geo_takeaways];
                    next[index] = event.target.value;
                    patch('geo_takeaways', next);
                  }}
                />
                <button
                  type="button"
                  className="ngp__icon-btn"
                  aria-label={t('pages.newsAdmin.geo.removeItem', { index: index + 1 })}
                  title={t('pages.newsAdmin.geo.remove')}
                  disabled={disabled}
                  onClick={() =>
                    patch(
                      'geo_takeaways',
                      value.geo_takeaways.filter((_, i) => i !== index),
                    )
                  }
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="ngp__btn ngp__btn--ghost"
            disabled={disabled || value.geo_takeaways.length >= GEO_LIMITS.takeaways}
            onClick={() => patch('geo_takeaways', [...value.geo_takeaways, ''])}
          >
            <Plus size={14} aria-hidden="true" />
            {t('pages.newsAdmin.geo.addTakeaway')}
          </button>
          {value.geo_takeaways.length >= GEO_LIMITS.takeaways && (
            <span className="ngp__limit">
              {t('pages.newsAdmin.geo.limit', { max: GEO_LIMITS.takeaways })}
            </span>
          )}
        </div>

        {/* FAQ */}
        <div className="ngp__field ngp__field--wide">
          <span className="ngp__label">{t('pages.newsAdmin.geo.faq')}</span>
          <span className="ngp__hint">{t('pages.newsAdmin.geo.faqHint')}</span>
          <ul className="ngp__rows">
            {value.geo_faq.map((item, index) => (
              <li className="ngp__faq" key={`faq-${index}`}>
                <div className="ngp__faq-head">
                  <span className="ngp__index">#{index + 1}</span>
                  <button
                    type="button"
                    className="ngp__icon-btn"
                    aria-label={t('pages.newsAdmin.geo.removeItem', { index: index + 1 })}
                    title={t('pages.newsAdmin.geo.remove')}
                    disabled={disabled}
                    onClick={() =>
                      patch(
                        'geo_faq',
                        value.geo_faq.filter((_, i) => i !== index),
                      )
                    }
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </div>
                <input
                  type="text"
                  value={item.question}
                  maxLength={300}
                  placeholder={t('pages.newsAdmin.geo.faqQuestion')}
                  aria-label={`${t('pages.newsAdmin.geo.faqQuestion')} ${index + 1}`}
                  disabled={disabled}
                  onChange={(event) => {
                    const next = value.geo_faq.map((faq, i) =>
                      i === index ? { ...faq, question: event.target.value } : faq,
                    );
                    patch('geo_faq', next);
                  }}
                />
                <textarea
                  value={item.answer}
                  rows={2}
                  maxLength={2000}
                  placeholder={t('pages.newsAdmin.geo.faqAnswer')}
                  aria-label={`${t('pages.newsAdmin.geo.faqAnswer')} ${index + 1}`}
                  disabled={disabled}
                  onChange={(event) => {
                    const next = value.geo_faq.map((faq, i) =>
                      i === index ? { ...faq, answer: event.target.value } : faq,
                    );
                    patch('geo_faq', next);
                  }}
                />
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="ngp__btn ngp__btn--ghost"
            disabled={disabled || value.geo_faq.length >= GEO_LIMITS.faq}
            onClick={() =>
              patch('geo_faq', [...value.geo_faq, { question: '', answer: '' }])
            }
          >
            <Plus size={14} aria-hidden="true" />
            {t('pages.newsAdmin.geo.addFaq')}
          </button>
          {value.geo_faq.length >= GEO_LIMITS.faq && (
            <span className="ngp__limit">
              {t('pages.newsAdmin.geo.limit', { max: GEO_LIMITS.faq })}
            </span>
          )}
        </div>

        {/* 来源引用 */}
        <div className="ngp__field ngp__field--wide">
          <span className="ngp__label">{t('pages.newsAdmin.geo.citations')}</span>
          <span className="ngp__hint">{t('pages.newsAdmin.geo.citationsHint')}</span>
          <ul className="ngp__rows">
            {value.geo_citations.map((item, index) => (
              <li className="ngp__citation" key={`citation-${index}`}>
                <div className="ngp__faq-head">
                  <span className="ngp__index">#{index + 1}</span>
                  <button
                    type="button"
                    className="ngp__icon-btn"
                    aria-label={t('pages.newsAdmin.geo.removeItem', { index: index + 1 })}
                    title={t('pages.newsAdmin.geo.remove')}
                    disabled={disabled}
                    onClick={() =>
                      patch(
                        'geo_citations',
                        value.geo_citations.filter((_, i) => i !== index),
                      )
                    }
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </div>
                <input
                  type="text"
                  value={item.title}
                  maxLength={300}
                  placeholder={t('pages.newsAdmin.geo.citationTitle')}
                  aria-label={`${t('pages.newsAdmin.geo.citationTitle')} ${index + 1}`}
                  disabled={disabled}
                  onChange={(event) => {
                    const next = value.geo_citations.map((citation, i) =>
                      i === index ? { ...citation, title: event.target.value } : citation,
                    );
                    patch('geo_citations', next);
                  }}
                />
                <input
                  type="url"
                  value={item.url}
                  maxLength={500}
                  placeholder={t('pages.newsAdmin.geo.citationUrl')}
                  aria-label={`${t('pages.newsAdmin.geo.citationUrl')} ${index + 1}`}
                  disabled={disabled}
                  onChange={(event) => {
                    const next = value.geo_citations.map((citation, i) =>
                      i === index ? { ...citation, url: event.target.value } : citation,
                    );
                    patch('geo_citations', next);
                  }}
                />
                <input
                  type="text"
                  value={item.publisher ?? ''}
                  maxLength={200}
                  placeholder={t('pages.newsAdmin.geo.citationPublisher')}
                  aria-label={`${t('pages.newsAdmin.geo.citationPublisher')} ${index + 1}`}
                  disabled={disabled}
                  onChange={(event) => {
                    const next = value.geo_citations.map((citation, i) =>
                      i === index ? { ...citation, publisher: event.target.value } : citation,
                    );
                    patch('geo_citations', next);
                  }}
                />
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="ngp__btn ngp__btn--ghost"
            disabled={disabled || value.geo_citations.length >= GEO_LIMITS.citations}
            onClick={() =>
              patch('geo_citations', [
                ...value.geo_citations,
                { title: '', url: '', publisher: '' },
              ])
            }
          >
            <Plus size={14} aria-hidden="true" />
            {t('pages.newsAdmin.geo.addCitation')}
          </button>
          {value.geo_citations.length >= GEO_LIMITS.citations && (
            <span className="ngp__limit">
              {t('pages.newsAdmin.geo.limit', { max: GEO_LIMITS.citations })}
            </span>
          )}
        </div>

        {/* 实体 */}
        <div className="ngp__field">
          <label htmlFor={id('entities')}>{t('pages.newsAdmin.geo.entities')}</label>
          <input
            id={id('entities')}
            type="text"
            value={value.geo_entities.join(', ')}
            placeholder={t('pages.newsAdmin.geo.entitiesPlaceholder')}
            disabled={disabled}
            onChange={(event) => patch('geo_entities', splitKeywordInput(event.target.value))}
          />
          <span className="ngp__hint">{t('pages.newsAdmin.geo.entitiesHint')}</span>
        </div>

        {/* 目标问题（内部） */}
        <div className="ngp__field">
          <label htmlFor={id('target-queries')}>{t('pages.newsAdmin.geo.targetQueries')}</label>
          <textarea
            id={id('target-queries')}
            value={value.geo_target_queries.join('\n')}
            rows={3}
            placeholder={t('pages.newsAdmin.geo.targetQueriesPlaceholder')}
            disabled={disabled}
            onChange={(event) =>
              patch(
                'geo_target_queries',
                event.target.value.split('\n').map((line) => line.trim()).filter(Boolean),
              )
            }
          />
          <span className="ngp__hint">{t('pages.newsAdmin.geo.targetQueriesHint')}</span>
        </div>
      </div>

      {showPreview && (
        <div className="ngp__preview" aria-label={t('pages.newsAdmin.geo.preview')}>
          <h4 className="ngp__preview-title">{t('pages.newsAdmin.geo.preview')}</h4>
          {value.geo_answer.trim() || value.geo_takeaways.some((item) => item.trim()) ? (
            <>
              {value.geo_answer.trim() && <p className="ngp__preview-answer">{value.geo_answer}</p>}
              {value.geo_takeaways.filter((item) => item.trim()).length > 0 && (
                <ul className="ngp__preview-list">
                  {value.geo_takeaways
                    .filter((item) => item.trim())
                    .map((item, index) => (
                      <li key={`preview-takeaway-${index}`}>{item}</li>
                    ))}
                </ul>
              )}
              {value.geo_faq.filter((item) => item.question.trim() && item.answer.trim()).length >
                0 && (
                <dl className="ngp__preview-faq">
                  {value.geo_faq
                    .filter((item) => item.question.trim() && item.answer.trim())
                    .map((item, index) => (
                      <div key={`preview-faq-${index}`}>
                        <dt>{item.question}</dt>
                        <dd>{item.answer}</dd>
                      </div>
                    ))}
                </dl>
              )}
              {value.geo_citations.filter((item) => item.url.trim()).length > 0 && (
                <ul className="ngp__preview-sources">
                  {value.geo_citations
                    .filter((item) => item.url.trim())
                    .map((item, index) => (
                      <li key={`preview-citation-${index}`}>
                        <span>{item.title || item.url}</span>
                        {item.publisher && (
                          <span className="ngp__preview-publisher">{item.publisher}</span>
                        )}
                      </li>
                    ))}
                </ul>
              )}
            </>
          ) : (
            <p className="ngp__preview-empty">{t('pages.newsAdmin.geo.previewEmpty')}</p>
          )}
        </div>
      )}
    </section>
  );
}
