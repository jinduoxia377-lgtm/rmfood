/**
 * QualityPage — 工厂与质量（/quality，含 /en、/de）
 *
 * 这一页的核心不是「贴证书墙」，而是把旧站含糊的资质表述摊开：
 * 每条标准 + 旧站原话 + 现行版本 + 可信状态，再统一声明「证书以原件为准」。
 * 旧站列示的 6 张徽标图不直接上墙——其中没有一张能作为有效认证（见 errata）。
 */
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';
import PageSEO from '@/components/seo/PageSEO';
import { SectionLayout } from '../home/SectionLayout';
import { FACILITY_PHOTOS, STANDARDS, type StandardStatus } from '@/knowledge/quality';
import './quality.css';

const EMAIL = 'Info@amogr.com';

const STATUS_KEY: Record<StandardStatus, string> = {
  renewal: 'pages.quality.statusRenewal',
  verify: 'pages.quality.statusVerify',
  'not-certification': 'pages.quality.statusNotCert',
};

/** standards.id → pages.quality.noteXxx（noteKey 由 id 首字母大写推导） */
function noteKey(id: string): string {
  return `pages.quality.note${id.charAt(0).toUpperCase()}${id.slice(1)}`;
}

export default function QualityPage() {
  const { t } = useTranslation();

  return (
    <SectionLayout className="hp-subpage qa-page">
      <PageSEO
        path="/quality"
        description={t('pages.quality.seoDescription')}
        localized
        breadcrumb={[{ name: t('pages.quality.title'), path: '/quality' }]}
      />

      <section className="qa-hero">
        <div className="qa-shell">
          <span className="qa-eyebrow">{t('pages.quality.eyebrow')}</span>
          <h1 className="qa-title">{t('pages.quality.title')}</h1>
          <p className="qa-lead">{t('pages.quality.lead')}</p>
        </div>
      </section>

      <section className="qa-section" aria-labelledby="qa-standards">
        <div className="qa-shell">
          <h2 id="qa-standards" className="qa-h2">
            {t('pages.quality.secStandards')}
          </h2>
          <p className="qa-sub">{t('pages.quality.secStandardsLead')}</p>

          <div className="qa-table-wrap">
            <table className="qa-table">
              <thead>
                <tr>
                  <th scope="col">{t('pages.quality.colStandard')}</th>
                  <th scope="col">{t('pages.quality.colLegacy')}</th>
                  <th scope="col">{t('pages.quality.colCurrent')}</th>
                  <th scope="col">{t('pages.quality.colStatus')}</th>
                </tr>
              </thead>
              <tbody>
                {STANDARDS.map((row) => (
                  <tr key={row.id}>
                    <th scope="row">{row.name}</th>
                    <td>
                      <code>{row.legacy}</code>
                    </td>
                    <td>{row.current || '—'}</td>
                    <td>
                      <span className="qa-tag" data-status={row.status}>
                        {t(STATUS_KEY[row.status])}
                      </span>
                      <div className="qa-doc-desc">{t(noteKey(row.id))}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="qa-note">{t('pages.quality.standardsNote')}</p>
        </div>
      </section>

      <section className="qa-section" aria-labelledby="qa-docs">
        <div className="qa-shell">
          <h2 id="qa-docs" className="qa-h2">
            {t('pages.quality.secDocs')}
          </h2>
          <p className="qa-sub">{t('pages.quality.secDocsLead')}</p>

          <ul className="qa-docs">
            <li className="qa-doc">
              <h3 className="qa-doc-title">{t('pages.quality.docCoaTitle')}</h3>
              <p className="qa-doc-desc">{t('pages.quality.docCoaDesc')}</p>
            </li>
            <li className="qa-doc">
              <h3 className="qa-doc-title">{t('pages.quality.docTdsTitle')}</h3>
              <p className="qa-doc-desc">{t('pages.quality.docTdsDesc')}</p>
            </li>
            <li className="qa-doc">
              <h3 className="qa-doc-title">{t('pages.quality.docThirdPartyTitle')}</h3>
              <p className="qa-doc-desc">{t('pages.quality.docThirdPartyDesc')}</p>
            </li>
          </ul>
        </div>
      </section>

      <section className="qa-section" aria-labelledby="qa-facility">
        <div className="qa-shell">
          <h2 id="qa-facility" className="qa-h2">
            {t('pages.quality.secFacility')}
          </h2>
          <p className="qa-sub">{t('pages.quality.secFacilityLead')}</p>

          <div className="qa-photos">
            {FACILITY_PHOTOS.map((photo) => (
              <figure className="qa-photo" key={photo.key}>
                <img
                  src={photo.src}
                  alt={t(`pages.quality.photo${photo.key === 'lab' ? 'Lab' : 'Workshop'}`)}
                  width={photo.width}
                  height={photo.height}
                  loading="lazy"
                  decoding="async"
                />
                <figcaption>
                  {t(`pages.quality.photo${photo.key === 'lab' ? 'Lab' : 'Workshop'}`)}
                </figcaption>
              </figure>
            ))}
          </div>

          <div className="qa-cta">
            <p className="qa-cta-text">{t('pages.quality.ctaText')}</p>
            <a className="qa-cta-link" href={`mailto:${EMAIL}?subject=Certificate%20and%20test%20report`}>
              {t('pages.quality.ctaLink')} · {EMAIL}
              <ArrowRight size={16} aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>
    </SectionLayout>
  );
}
