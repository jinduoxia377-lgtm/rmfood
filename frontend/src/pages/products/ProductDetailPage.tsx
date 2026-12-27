/**
 * ProductDetailPage — 单个产品方向详情（/products/:slug）
 *
 * 只渲染旧官网确实发布过的字段；缺失项集中放到「资料待补」折叠区，
 * 不臆造规格、不写剂量建议、不做功效承诺。
 */
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import PageSEO from '@/components/seo/PageSEO';
import { SectionLayout } from '../home/SectionLayout';
import { localePath } from '@/i18n/localePath';
import { usePageTitle } from '@/hooks/usePageTitle';
import { categoryOf, getProduct, posterFor, type ProductCategory } from '@/knowledge/products';
import './products.css';

const CATEGORY_LABEL: Record<ProductCategory, string> = {
  collagen: 'pages.products.catCollagen',
  marine: 'pages.products.catMarine',
  plant: 'pages.products.catPlant',
  animal: 'pages.products.catAnimal',
};

/** 旧站「未发布」类占位 gap，折叠区里合并成一句，避免刷屏 */
const isPlaceholderGap = (g: string) => /not-published|not-stated/i.test(g);

export default function ProductDetailPage() {
  const { t, i18n } = useTranslation();
  const { slug = '' } = useParams();
  const lang = i18n.language;
  const isZh = lang.startsWith('zh');
  const product = getProduct(slug);

  // 详情页标题 = 「产品名 · 产品 · 站点名」。routeTitles 只登记「类型」，
  // 实体名只能在这里拿到，故 hook 必须在提前 return 之前无条件调用。
  usePageTitle(product ? (isZh ? product.nameZh : product.nameEn) : null);

  if (!product) {
    return (
      <SectionLayout className="hp-subpage pr-page">
        <div className="pr-shell pr-detail">
          <Link className="pr-back" to={localePath('/products', lang)}>
            <ArrowLeft size={16} aria-hidden="true" />
            {t('pages.products.detailBack')}
          </Link>
          <h1 className="pr-title">{t('pages.products.empty')}</h1>
        </div>
      </SectionLayout>
    );
  }

  const name = isZh ? product.nameZh : product.nameEn;
  const altName = isZh ? product.nameEn : product.nameZh;
  const poster = isZh ? posterFor(product.slug) : null;
  const realGaps = product.dataGaps.filter((g) => !isPlaceholderGap(g));
  const placeholderCount = product.dataGaps.length - realGaps.length;
  const specEntries = Object.entries(product.specs).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].trim() !== '',
  );
  const email = 'Info@amogr.com';

  return (
    <SectionLayout className="hp-subpage pr-page">
      <PageSEO
        path={`/products/${product.slug}`}
        title={name}
        description={`${name} · ${t('pages.products.seoDescription')}`}
        type="TechArticle"
        localized
        breadcrumb={[
          { name: t('pages.products.title'), path: '/products' },
          { name, path: `/products/${product.slug}` },
        ]}
      />

      <div className="pr-shell pr-detail">
        <Link className="pr-back" to={localePath('/products', lang)}>
          <ArrowLeft size={16} aria-hidden="true" />
          {t('pages.products.detailBack')}
        </Link>

        <span className="pr-eyebrow">{t(CATEGORY_LABEL[categoryOf(product.slug)])}</span>
        <h1 className="pr-title">{name}</h1>
        <p className="pr-lead">{altName}</p>

        <div className="pr-detail-grid">
          <div>
            <section className="pr-section" aria-labelledby="pr-overview">
              <h2 id="pr-overview" className="pr-section-title">
                {t('pages.products.detailOverview')}
              </h2>
              <div className="pr-section-body">
                <div className="pr-field">
                  <span className="pr-field-label">{t('pages.products.detailLegacyName')}</span>
                  <span className="pr-field-value">{product.legacyName}</span>
                </div>
                <div className="pr-field">
                  <span className="pr-field-label">{t('pages.products.detailSource')}</span>
                  <span className="pr-field-value">
                    {product.source ?? (
                      <span className="pr-pending">{t('pages.products.detailNotPublished')}</span>
                    )}
                  </span>
                </div>
                <div className="pr-field">
                  <span className="pr-field-label">{t('pages.products.detailProcess')}</span>
                  <span className="pr-field-value">
                    {product.process ?? (
                      <span className="pr-pending">{t('pages.products.detailNotPublished')}</span>
                    )}
                  </span>
                </div>
                <div className="pr-field">
                  <span className="pr-field-label">{t('pages.products.detailDosage')}</span>
                  <span className="pr-field-value">
                    {product.dosage ?? (
                      <span className="pr-pending">{t('pages.products.detailNotPublished')}</span>
                    )}
                  </span>
                </div>
                <div className="pr-field">
                  <span className="pr-field-label">{t('pages.products.detailMoq')}</span>
                  <span className="pr-field-value">
                    {product.moq ?? (
                      <span className="pr-pending">{t('pages.products.detailNotPublished')}</span>
                    )}
                  </span>
                </div>
              </div>
            </section>

            {product.keyComponents.length > 0 && (
              <section className="pr-section" aria-labelledby="pr-components">
                <h2 id="pr-components" className="pr-section-title">
                  {t('pages.products.detailComponents')}
                </h2>
                <ul className="pr-tags pr-section-body">
                  {product.keyComponents.map((c) => (
                    <li key={c} className="pr-tag">
                      {c}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {product.applications.length > 0 && (
              <section className="pr-section" aria-labelledby="pr-applications">
                <h2 id="pr-applications" className="pr-section-title">
                  {t('pages.products.detailApplications')}
                </h2>
                <ul className="pr-tags pr-section-body">
                  {product.applications.map((a) => (
                    <li key={a} className="pr-tag">
                      {a}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {specEntries.length > 0 && (
              <section className="pr-section" aria-labelledby="pr-specs">
                <h2 id="pr-specs" className="pr-section-title">
                  {t('pages.products.detailSpecs')}
                </h2>
                <div className="pr-section-body">
                  {specEntries.map(([k, v]) => (
                    <div className="pr-field" key={k}>
                      <span className="pr-field-label">{k}</span>
                      <span className="pr-field-value">{v}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {product.claims.length > 0 && (
              <section className="pr-section" aria-labelledby="pr-claims">
                <h2 id="pr-claims" className="pr-section-title">
                  {t('pages.products.detailClaims')}
                </h2>
                <ul className="pr-gap-list pr-section-body">
                  {product.claims.map((c) => (
                    <li key={c.text}>{c.text}</li>
                  ))}
                </ul>
                <p className="pr-aside-note">{t('pages.products.detailClaimsNote')}</p>
              </section>
            )}

            <section className="pr-section" aria-labelledby="pr-gaps">
              <h2 id="pr-gaps" className="pr-section-title">
                {t('pages.products.detailGaps')}
              </h2>
              <p className="pr-section-body">{t('pages.products.detailGapsNote')}</p>
              <details className="pr-section-body">
                <summary>
                  {t('pages.products.detailGaps')} · {product.dataGaps.length}
                </summary>
                <ul className="pr-gap-list">
                  {realGaps.map((g) => (
                    <li key={g}>{g}</li>
                  ))}
                  {placeholderCount > 0 && (
                    <li className="pr-pending">
                      {t('pages.products.detailNotPublished')} × {placeholderCount}
                    </li>
                  )}
                </ul>
              </details>
            </section>
          </div>

          <aside className="pr-aside" aria-labelledby="pr-cta">
            <h2 id="pr-cta" className="pr-aside-title">
              {t('pages.products.ctaTitle')}
            </h2>
            <p className="pr-aside-desc">{t('pages.products.ctaDesc')}</p>
            <ul className="pr-aside-list">
              <li>
                <a href={`mailto:${email}?subject=${encodeURIComponent(name + ' · 规格书与样品')}`}>
                  {t('pages.products.ctaEmail')} · {email}
                </a>
              </li>
            </ul>
            {poster && (
              <img
                className="pr-poster"
                src={poster}
                alt={name}
                width={2048}
                height={1152}
                loading="lazy"
                decoding="async"
              />
            )}
            <p className="pr-aside-note">{t('pages.products.ctaNote')}</p>
          </aside>
        </div>
      </div>
    </SectionLayout>
  );
}
