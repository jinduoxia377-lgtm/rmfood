/**
 * ProductsPage — 活性肽产品矩阵（/products，含 /en、/de）
 *
 * 内容口径：只呈现旧官网已发布的原料方向与工艺，未发布的字段留给详情页
 * 标注「资料待补」；本页不做功效承诺。
 *
 * 版式：复用企业门户外壳（SectionLayout → HomeNav + SiteFooter），
 * 与 /about 同一套发丝线界格与衬线标题。
 */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Input } from '@/components/ui';
import PageSEO from '@/components/seo/PageSEO';
import { SectionLayout } from '../home/SectionLayout';
import { localePath } from '@/i18n/localePath';
import {
  CATEGORIES,
  PRODUCTS,
  categoryOf,
  countByCategory,
  posterFor,
  productsOf,
  productsWithDetail,
  type ProductCategory,
} from '@/knowledge/products';
import './products.css';

type Filter = ProductCategory | 'all';

const FILTER_LABEL: Record<Filter, string> = {
  all: 'pages.products.filterAll',
  collagen: 'pages.products.filterCollagen',
  marine: 'pages.products.filterMarine',
  plant: 'pages.products.filterPlant',
  animal: 'pages.products.filterAnimal',
};

const CATEGORY_LABEL: Record<ProductCategory, string> = {
  collagen: 'pages.products.catCollagen',
  marine: 'pages.products.catMarine',
  plant: 'pages.products.catPlant',
  animal: 'pages.products.catAnimal',
};

export default function ProductsPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const isZh = lang.startsWith('zh');
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');

  const counts = useMemo(() => countByCategory(), []);
  const rows = useMemo(() => {
    const base = productsOf(filter);
    const q = query.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (p) => p.nameZh.toLowerCase().includes(q) || p.nameEn.toLowerCase().includes(q) || p.slug.includes(q),
    );
  }, [filter, query]);

  const filters: Filter[] = ['all', ...CATEGORIES];

  return (
    <SectionLayout className="hp-subpage pr-page">
      <PageSEO
        path="/products"
        description={t('pages.products.seoDescription')}
        type="CollectionPage"
        localized
        breadcrumb={[{ name: t('pages.products.title'), path: '/products' }]}
      />

      <section className="pr-hero">
        <div className="pr-shell">
          <span className="pr-eyebrow">{t('pages.products.eyebrow')}</span>
          <h1 className="pr-title">{t('pages.products.title')}</h1>
          <p className="pr-lead">{t('pages.products.lead')}</p>

          <dl className="pr-facts">
            <div>
              <dd className="pr-fact-value">{PRODUCTS.length}</dd>
              <dt className="pr-fact-name">{t('pages.products.statTotal')}</dt>
            </div>
            <div>
              <dd className="pr-fact-value">{productsWithDetail()}</dd>
              <dt className="pr-fact-name">{t('pages.products.statDetail')}</dt>
            </div>
            <div>
              <dd className="pr-fact-value">{CATEGORIES.length}</dd>
              <dt className="pr-fact-name">{t('pages.products.statCategories')}</dt>
            </div>
          </dl>
        </div>
      </section>

      <div className="pr-shell">
        <div className="pr-toolbar">
          <div className="pr-search">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('pages.products.searchPlaceholder')}
              aria-label={t('pages.products.searchPlaceholder')}
              size="sm"
            />
          </div>
          <ul className="pr-filters" aria-label={t('pages.products.filterAll')}>
            {filters.map((f) => (
              <li key={f}>
                <button
                  type="button"
                  className="pr-chip"
                  aria-pressed={filter === f}
                  onClick={() => setFilter(f)}
                >
                  {t(FILTER_LABEL[f])}
                  <span className="pr-chip-count">
                    {f === 'all' ? PRODUCTS.length : counts[f]}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>

        <p className="pr-fact-name" role="status">
          {t('pages.products.countLabel', { count: rows.length })}
        </p>

        {rows.length === 0 ? (
          <div className="pr-empty">
            <h2 className="pr-section-title">{t('pages.products.empty')}</h2>
            <p className="pr-section-body">{t('pages.products.emptyHint')}</p>
            <button
              type="button"
              className="pr-chip"
              onClick={() => {
                setQuery('');
                setFilter('all');
              }}
            >
              {t('pages.products.clearFilters')}
            </button>
          </div>
        ) : (
          <ul className="pr-grid">
            {rows.map((p) => {
              const poster = isZh ? posterFor(p.slug) : null;
              const ready = p.process !== null || p.source !== null;
              return (
                <li key={p.slug}>
                  <Link className="pr-card" to={localePath(`/products/${p.slug}`, lang)}>
                    {poster ? (
                      <img
                        className="pr-card-media"
                        src={poster}
                        alt={t('pages.products.title') + ' · ' + p.nameZh}
                        width={2048}
                        height={1152}
                        loading="lazy"
                        decoding="async"
                      />
                    ) : (
                      <div className="pr-card-plate" aria-hidden="true">
                        {p.nameEn}
                      </div>
                    )}
                    <div className="pr-card-body">
                      <span className="pr-card-name">{isZh ? p.nameZh : p.nameEn}</span>
                      <span className="pr-card-en">{isZh ? p.nameEn : p.nameZh}</span>
                      <div className="pr-card-meta">
                        <span className="pr-status">{t(CATEGORY_LABEL[categoryOf(p.slug)])}</span>
                        <span className="pr-status" data-state={ready ? 'ready' : 'pending'}>
                          {ready ? t('pages.products.cardReady') : t('pages.products.cardPending')}
                        </span>
                      </div>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </SectionLayout>
  );
}
