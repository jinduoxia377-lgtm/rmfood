/**
 * ContactPage — 联系我们（/contact，含 /en、/de）
 *
 * 表单不做假提交：填完点按钮只在本地拼一封 mailto，交给用户的邮件客户端发送。
 * 本站不收集任何表单数据，因此不需要「提交成功」的假反馈，也不存在丢单。
 */
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Mail } from 'lucide-react';
import PageSEO from '@/components/seo/PageSEO';
import { SectionLayout } from '../home/SectionLayout';
import './contact.css';

const EMAIL = 'Info@amogr.com';
const SITE = 'www.amogr.com';

const TOPICS = ['topicSample', 'topicSpec', 'topicSupply', 'topicAudit'] as const;

interface FormState {
  name: string;
  company: string;
  email: string;
  topic: string;
  qty: string;
  message: string;
}

const EMPTY: FormState = { name: '', company: '', email: '', topic: '', qty: '', message: '' };

export default function ContactPage() {
  const { t } = useTranslation();
  const uid = useId();
  const [form, setForm] = useState<FormState>(EMPTY);

  const set = (key: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }));

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const topicLabel = form.topic ? t(`pages.contact.${form.topic}`) : '';
    const subject = [topicLabel, form.company].filter(Boolean).join(' · ') || 'Inquiry';
    const body = [
      `${t('pages.contact.nameLabel')}: ${form.name}`,
      `${t('pages.contact.companyLabel')}: ${form.company}`,
      `${t('pages.contact.emailFieldLabel')}: ${form.email}`,
      `${t('pages.contact.topicLabel')}: ${topicLabel}`,
      `${t('pages.contact.qtyLabel')}: ${form.qty}`,
      '',
      `${t('pages.contact.messageLabel')}:`,
      form.message,
    ].join('\n');
    window.location.href = `mailto:${EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }

  const field = (key: keyof FormState) => `${uid}-${key}`;

  return (
    <SectionLayout className="hp-subpage ct-page">
      <PageSEO
        path="/contact"
        description={t('pages.contact.seoDescription')}
        localized
        breadcrumb={[{ name: t('pages.contact.title'), path: '/contact' }]}
      />

      <section className="ct-hero">
        <div className="ct-shell">
          <span className="ct-eyebrow">{t('pages.contact.eyebrow')}</span>
          <h1 className="ct-title">{t('pages.contact.title')}</h1>
          <p className="ct-lead">{t('pages.contact.lead')}</p>
        </div>
      </section>

      <div className="ct-shell ct-main">
        <section className="ct-info" aria-labelledby="ct-info-title">
          <h2 id="ct-info-title" className="ct-h2">
            {t('pages.contact.infoTitle')}
          </h2>

          <dl className="ct-info-list">
            <div className="ct-info-row">
              <dt>{t('pages.contact.emailLabel')}</dt>
              <dd>
                <a href={`mailto:${EMAIL}`}>{EMAIL}</a>
              </dd>
            </div>
            <div className="ct-info-row">
              <dt>{t('pages.contact.siteLabel')}</dt>
              <dd>{SITE}</dd>
            </div>
            <div className="ct-info-row">
              <dt>{t('pages.contact.addressLabel')}</dt>
              <dd>{t('pages.contact.address')}</dd>
            </div>
          </dl>

          <ul className="ct-scenarios">
            <li className="ct-scenario">
              <h3 className="ct-scenario-title">{t('pages.contact.scenario1Title')}</h3>
              <p className="ct-scenario-desc">{t('pages.contact.scenario1Desc')}</p>
            </li>
            <li className="ct-scenario">
              <h3 className="ct-scenario-title">{t('pages.contact.scenario2Title')}</h3>
              <p className="ct-scenario-desc">{t('pages.contact.scenario2Desc')}</p>
            </li>
            <li className="ct-scenario">
              <h3 className="ct-scenario-title">{t('pages.contact.scenario3Title')}</h3>
              <p className="ct-scenario-desc">{t('pages.contact.scenario3Desc')}</p>
            </li>
          </ul>
        </section>

        <section className="ct-form" aria-labelledby="ct-form-title">
          <h2 id="ct-form-title" className="ct-h2">
            {t('pages.contact.formTitle')}
          </h2>

          <form onSubmit={handleSubmit} noValidate>
            <div className="ct-grid">
              <div className="ct-field">
                <label className="ct-label" htmlFor={field('name')}>
                  {t('pages.contact.nameLabel')}
                  <span className="ct-required" aria-hidden="true">*</span>
                </label>
                <input
                  id={field('name')}
                  className="ct-input"
                  value={form.name}
                  onChange={set('name')}
                  required
                  autoComplete="name"
                />
              </div>

              <div className="ct-field">
                <label className="ct-label" htmlFor={field('company')}>
                  {t('pages.contact.companyLabel')}
                </label>
                <input
                  id={field('company')}
                  className="ct-input"
                  value={form.company}
                  onChange={set('company')}
                  autoComplete="organization"
                />
              </div>

              <div className="ct-field">
                <label className="ct-label" htmlFor={field('email')}>
                  {t('pages.contact.emailFieldLabel')}
                  <span className="ct-required" aria-hidden="true">*</span>
                </label>
                <input
                  id={field('email')}
                  className="ct-input"
                  type="email"
                  value={form.email}
                  onChange={set('email')}
                  required
                  autoComplete="email"
                />
              </div>

              <div className="ct-field">
                <label className="ct-label" htmlFor={field('topic')}>
                  {t('pages.contact.topicLabel')}
                </label>
                <select id={field('topic')} className="ct-select" value={form.topic} onChange={set('topic')}>
                  <option value="">{t('pages.contact.topicPlaceholder')}</option>
                  {TOPICS.map((topic) => (
                    <option key={topic} value={topic}>
                      {t(`pages.contact.${topic}`)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="ct-field">
                <label className="ct-label" htmlFor={field('qty')}>
                  {t('pages.contact.qtyLabel')}
                </label>
                <input
                  id={field('qty')}
                  className="ct-input"
                  value={form.qty}
                  onChange={set('qty')}
                  placeholder={t('pages.contact.qtyPlaceholder')}
                />
              </div>

              <div className="ct-field ct-field--full">
                <label className="ct-label" htmlFor={field('message')}>
                  {t('pages.contact.messageLabel')}
                </label>
                <textarea
                  id={field('message')}
                  className="ct-textarea"
                  value={form.message}
                  onChange={set('message')}
                  placeholder={t('pages.contact.messagePlaceholder')}
                />
              </div>
            </div>

            <div className="ct-actions">
              <button type="submit" className="ct-submit">
                <Mail size={16} aria-hidden="true" />
                {t('pages.contact.submit')}
              </button>
              <span className="ct-hint">{t('pages.contact.requiredHint')}</span>
            </div>

            <p className="ct-hint ct-hint--block">{t('pages.contact.submitNote')}</p>
            <p className="ct-legal">{t('pages.contact.legalNote')}</p>
          </form>
        </section>
      </div>
    </SectionLayout>
  );
}
