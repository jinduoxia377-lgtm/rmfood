/**
 * PartnersPage — 合作伙伴与科研网络（/partners，含 /en、/de）
 *
 * 只列机构名录，不贴第三方标志（无授权文件），不写合作形式（旧站未说明）。
 * 详见 errata.md「证书与伙伴标志的目视复核」。
 */
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';
import PageSEO from '@/components/seo/PageSEO';
import { SectionLayout } from '../home/SectionLayout';
import { PARTNER_GROUPS, partnersOf, type PartnerGroup } from '@/knowledge/partners';
import './partners.css';

const EMAIL = 'Info@amogr.com';

const GROUP_TITLE: Record<PartnerGroup, string> = {
  academic: 'pages.partners.groupAcademic',
  park: 'pages.partners.groupPark',
  industry: 'pages.partners.groupIndustry',
};

const GROUP_DESC: Partial<Record<PartnerGroup, string>> = {
  academic: 'pages.partners.groupAcademicDesc',
  industry: 'pages.partners.groupIndustryDesc',
};

const COUNTRY_KEY: Record<string, string | undefined> = {
  DE: 'pages.partners.countryDe',
  JP: 'pages.partners.countryJp',
  CN: 'pages.partners.countryCn',
};

export default function PartnersPage() {
  const { t, i18n } = useTranslation();
  const isZh = i18n.language.startsWith('zh');

  return (
    <SectionLayout className="hp-subpage pt-page">
      <PageSEO
        path="/partners"
        description={t('pages.partners.seoDescription')}
        localized
        breadcrumb={[{ name: t('pages.partners.title'), path: '/partners' }]}
      />

      <section className="pt-hero">
        <div className="pt-shell">
          <span className="pt-eyebrow">{t('pages.partners.eyebrow')}</span>
          <h1 className="pt-title">{t('pages.partners.title')}</h1>
          <p className="pt-lead">{t('pages.partners.lead')}</p>

          <div className="pt-note">
            <h2 className="pt-note-title">{t('pages.partners.noteTitle')}</h2>
            <p className="pt-note-body">{t('pages.partners.note')}</p>
          </div>
        </div>
      </section>

      <section className="pt-groups">
        <div className="pt-shell">
          {PARTNER_GROUPS.map((group) => {
            const list = partnersOf(group);
            if (list.length === 0) return null;
            return (
              <div className="pt-group" key={group}>
                <div className="pt-group-head">
                  <h2 className="pt-h2">{t(GROUP_TITLE[group])}</h2>
                  <span className="pt-count">{t('pages.partners.countLabel', { count: list.length })}</span>
                </div>
                {GROUP_DESC[group] && <p className="pt-group-desc">{t(GROUP_DESC[group]!)}</p>}

                <ul className="pt-list">
                  {list.map((partner) => {
                    const countryKey = COUNTRY_KEY[partner.country];
                    const showZh = isZh && partner.nameZh !== partner.name;
                    return (
                      <li className="pt-item" key={partner.id}>
                        <span className="pt-name">{partner.name}</span>
                        {showZh && <span className="pt-name-zh">{partner.nameZh}</span>}
                        {countryKey && <span className="pt-country">{t(countryKey)}</span>}
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      </section>

      <div className="pt-shell">
        <div className="pt-cta">
          <p className="pt-cta-text">{t('pages.partners.ctaText')}</p>
          <a
            className="pt-cta-link"
            href={`mailto:${EMAIL}?subject=${encodeURIComponent('Partnership inquiry')}`}
          >
            {t('pages.partners.ctaLink')} · {EMAIL}
            <ArrowRight size={16} aria-hidden="true" />
          </a>
        </div>
      </div>
    </SectionLayout>
  );
}
