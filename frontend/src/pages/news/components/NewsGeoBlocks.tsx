/**
 * NewsGeoBlocks — 公开详情页的 GEO（生成式引擎优化）展示块
 *
 * 三个纯展示组件（无副作用），只消费后端公开详情新增的 `geo` 投影：
 *  - NewsGeoSummary：AI 摘要 + 关键要点（`<aside data-speakable>`，对应 JSON-LD speakable）
 *  - NewsFaq：FAQ（原生 `<details>`，无 JS 交互）
 *  - NewsSources：来源引用（仅允许 http/https，拒绝 javascript: 等危险协议）
 *
 * 老文章没有 geo / 全空列表时返回 null，不渲染空壳块。
 * answer 是 Markdown 纯文本而非 HTML：一律按纯文本渲染，换行交给 CSS `white-space: pre-line`，
 * 不使用 dangerouslySetInnerHTML。
 */
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { NewsGeo, NewsGeoCitation, NewsGeoFaq } from '@/api/news';

/** 去掉首尾空白并丢弃空串：后端可能返回 `[""]` 或带空白的条目 */
function nonEmptyStrings(values: string[] | null | undefined): string[] {
  return (values ?? []).map((value) => value.trim()).filter(Boolean);
}

/** 仅接受 http/https 的绝对 URL，避免把 `javascript:` / 相对路径写进可点击来源 */
export function isHttpUrl(value: string | null | undefined): value is string {
  if (typeof value !== 'string') return false;
  return /^https?:\/\/\S+$/i.test(value.trim());
}

export function NewsGeoSummary({ geo }: { geo?: NewsGeo | null }): ReactElement | null {
  const { t } = useTranslation();
  const answer = geo?.answer?.trim() ?? '';
  const takeaways = nonEmptyStrings(geo?.takeaways);

  if (!answer && takeaways.length === 0) return null;

  return (
    <aside className="news-geo" aria-labelledby="news-geo-title">
      <h2 id="news-geo-title" className="news-section-title">
        {t('pages.news.detail.aiSummary')}
      </h2>
      {answer && (
        <p className="news-geo__answer" data-speakable>
          {answer}
        </p>
      )}
      {takeaways.length > 0 && (
        <>
          <h3 className="news-geo__subtitle">{t('pages.news.detail.keyTakeaways')}</h3>
          <ul className="news-geo__list">
            {takeaways.map((item, index) => (
              <li key={`${index}-${item}`}>{item}</li>
            ))}
          </ul>
        </>
      )}
    </aside>
  );
}

export function NewsFaq({ faq }: { faq?: NewsGeo['faq'] }): ReactElement | null {
  const { t } = useTranslation();
  const valid = (faq ?? []).filter(
    (item): item is NewsGeoFaq =>
      Boolean(item && item.question?.trim() && item.answer?.trim()),
  );

  if (valid.length === 0) return null;

  return (
    <section
      className="news-faq"
      aria-labelledby="news-faq-title"
      aria-label={t('pages.news.detail.faqAria')}
    >
      <h2 id="news-faq-title" className="news-section-title">
        {t('pages.news.detail.faqTitle')}
      </h2>
      <div className="news-faq__list">
        {valid.map((item, index) => (
          <details className="news-faq__item" key={`${index}-${item.question.trim()}`}>
            <summary>{item.question.trim()}</summary>
            <p>{item.answer.trim()}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

export function NewsSources({
  citations,
}: {
  citations?: NewsGeo['citations'];
}): ReactElement | null {
  const { t } = useTranslation();
  const valid = (citations ?? []).filter(
    (item): item is NewsGeoCitation => Boolean(item) && isHttpUrl(item.url),
  );

  if (valid.length === 0) return null;

  return (
    <section
      className="news-sources"
      aria-labelledby="news-sources-title"
      aria-label={t('pages.news.detail.sourcesAria')}
    >
      <h2 id="news-sources-title" className="news-section-title">
        {t('pages.news.detail.sourcesTitle')}
      </h2>
      <ul className="news-sources__list">
        {valid.map((citation, index) => {
          const url = citation.url.trim();
          const title = citation.title?.trim() || url;
          const publisher = citation.publisher?.trim();
          return (
            <li className="news-sources__item" key={`${url}-${index}`}>
              <a href={url} target="_blank" rel="noopener noreferrer">
                {title}
              </a>
              {publisher && <span className="news-sources__publisher">{publisher}</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
