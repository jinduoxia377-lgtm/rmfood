/**
 * AboutPage — 公司简介（/about）
 *
 * 内容依据企业画册资料重编，仅呈现可核的企业事实：
 *   企业定位与介绍、企业愿景、企业优势与资质、研发与生产工艺、
 *   29 项活性肽代表产品、六类应用方向、联系方式与资料说明。
 *
 * 信息架构（B2B 买方路径：能供什么 → 为什么可信 → 我们是谁 → 怎么联系）
 *   Hero（定位 + 产品图 + 29 / 6 / EU-GMP 事实条）
 *   → 01 产品与应用（代表产品名录 + 六类应用方向）
 *   → 02 生产与质量（四项能力 + 资质墙 + 研发单元 + 六步工艺轨 + 来信 CTA）
 *   → 03 企业介绍（园区实景 + 团队与科研合作 + 企业愿景）
 *   → 04 联系（深色 CTA 面板 + 联系卡）
 *
 * 版式：
 *   - 复用 SectionLayout / HomeNav / SiteFooter 与企业门户同一套外壳；
 *   - “页谱”体系：≥1024px 章节内容左置 64px 页谱栏，一条发丝线纵贯页身，
 *     衬线 01–04 页码标记章节；≤1023px 收起页谱，回归单栏阅读；
 *   - 沿用九档字号令牌、衬线标题、发丝线界格与主色 CTA。
 *
 * 2026-12 起本页三语齐全：正文取自 src/content/aboutCompany/{zh-CN,en-US,de-DE}.ts，
 * 组件内用 const c = getAboutCompany(i18n.language) 取用，顶栏语言切换器已开放。
 * （此前仅中文版本，靠挂载时归位 zh-CN + 关闭切换器规避语言错位，该逻辑已移除。）
 *
 * 文案纪律：保留产品研究与应用方向表述，但不复述疗效/剂量，
 * 应用区与页尾给出资料说明与不构成医疗功效承诺的免责声明。
 *
 * 文案抽取：全部文案已移入 @/content/aboutCompany（AboutCompanyCopy），
 * 组件内用 const c = getAboutCompany(i18n.language) 取用；英文/德文为 TODO 占位。
 */
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowRight, Mail } from 'lucide-react';
import { SectionLayout } from '../home/SectionLayout';
import { localePath } from '@/i18n/localePath';
import PageSEO from '@/components/seo/PageSEO';
import { getAboutCompany, type AboutCompanyCopy } from '@/content/aboutCompany';
import heroPeptides from '@/assets/about/hero-peptides.webp';
import campusBuilding from '@/assets/about/campus-building.webp';
import qualifications from '@/assets/about/qualifications.webp';
import rdLab from '@/assets/about/rd-lab.webp';
import rdEnzyme from '@/assets/about/rd-enzyme.webp';
import rdUht from '@/assets/about/rd-uht.webp';
import rdDryer from '@/assets/about/rd-dryer.webp';
import '../home/HomePage.css';
import '@/styles/tokens/type-scale.css';
import '../about-company.css';

const EMAIL_LINK = 'mailto:lambert.chen@rmfood.cn';

function Hero({ c }: { c: AboutCompanyCopy }) {
  return (
    <section className="ac-hero" aria-labelledby="ac-hero-title">
      <div className="ac-shell">
        <div className="ac-hero-grid">
          <div className="ac-hero-copy">
            <span className="ac-eyebrow">{c.hero.eyebrow}</span>
            <h1 id="ac-hero-title" className="ac-hero-title">
              {c.hero.titleLine1}
              <br />{' '}
              <span className="ac-hero-title-accent">{c.hero.titleLine2}</span>
            </h1>
            <p className="ac-hero-lead">
              {c.hero.leadLine1}
              <br />{' '}
              {c.hero.leadLine2}
              <br />{' '}
              {c.hero.leadLine3}
            </p>
            <p className="ac-hero-sub">{c.hero.sub}</p>
            <div className="ac-actions">
              <a href="#ac-contact" className="hp-cta-primary">
                {c.hero.ctaPrimary} <ArrowDown size={16} aria-hidden="true" />
              </a>
              <a href="#ac-products" className="hp-cta-outline">{c.hero.ctaOutline}</a>
            </div>
          </div>

          <figure className="ac-hero-figure">
            <figcaption className="ac-figcaption">
              {c.hero.figureCaption}
            </figcaption>
            <div className="ac-hero-art">
              <img
                src={heroPeptides}
                alt={c.hero.imageAlt}
                width={1580}
                height={1160}
                className="ac-hero-img"
              />
            </div>
          </figure>
        </div>

        <dl className="ac-facts">
          {c.facts.map((fact) => (
            <div key={fact.name} className="ac-fact">
              <dt className="ac-fact-name">{fact.name}</dt>
              <dd className="ac-fact-value">
                <span className="ac-fact-num">{fact.value}</span>
                {fact.unit ? <span className="ac-fact-unit">{fact.unit}</span> : null}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function Products({ c }: { c: AboutCompanyCopy }) {
  return (
    <section id="ac-products" className="ac-section ac-products" aria-labelledby="ac-products-title">
      <div className="ac-shell">
        <span className="ac-folio" aria-hidden="true">{c.productsSection.folio}</span>
        <header className="ac-head hp-reveal">
          <span className="ac-eyebrow">{c.productsSection.eyebrow}</span>
          <h2 id="ac-products-title" className="ac-h2">
            {c.productsSection.titleLine1}
            <br />{' '}
            {c.productsSection.titleLine2}
          </h2>
          <p className="ac-lead">
            {c.productsSection.leadLine1}
            <br />{' '}
            {c.productsSection.leadLine2}
            <br />{' '}
            {c.productsSection.leadLine3}
          </p>
        </header>

        <div className="ac-product-strip hp-reveal">
          <div className="ac-product-side">
            <span className="ac-eyebrow">{c.productsSection.stripEyebrow}</span>
            <p className="ac-product-lead">{c.productsSection.stripLead}</p>
            <p className="ac-product-note">
              {c.productsSection.stripNote}
              <a href={EMAIL_LINK} className="ac-text-link" aria-label={c.productsSection.stripLinkAriaLabel}>{c.productsSection.stripLinkLabel} <ArrowRight size={13} aria-hidden="true" /></a>
            </p>
          </div>
          <ol className="ac-product-list">
            {c.products.map((name, i) => (
              <li key={name} className="ac-product-item">
                <span className="ac-product-idx" aria-hidden="true">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span className="ac-product-name">{name}</span>
              </li>
            ))}
          </ol>
        </div>

        <div className="ac-apps">
          <div className="ac-apps-head hp-reveal">
            <span className="ac-eyebrow">{c.productsSection.appsEyebrow}</span>
          </div>
          <div className="ac-apps-grid">
            {c.applications.map((app, i) => (
              <article key={app.title} className="ac-app hp-reveal hp-reveal-delay-1">
                <span className="ac-app-idx" aria-hidden="true">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <h3 className="ac-app-title">{app.title}</h3>
                <p className="ac-app-desc">{app.desc}</p>
              </article>
            ))}
          </div>
          <p className="ac-disclaim">
            {c.productsSection.disclaimer}
          </p>
        </div>
      </div>
    </section>
  );
}

function Quality({ c }: { c: AboutCompanyCopy }) {
  // 图片资源引用留在组件内，按 c.photos 的下标对齐，文案层不持有资源路径。
  const photoImages = [rdLab, rdEnzyme, rdUht, rdDryer];
  return (
    <section id="ac-quality" className="ac-section ac-quality" aria-labelledby="ac-quality-title">
      <div className="ac-shell">
        <span className="ac-folio" aria-hidden="true">{c.qualitySection.folio}</span>
        <header className="ac-head hp-reveal">
          <span className="ac-eyebrow">{c.qualitySection.eyebrow}</span>
          <h2 id="ac-quality-title" className="ac-h2">
            {c.qualitySection.titleLine1}
            <br />{' '}
            {c.qualitySection.titleLine2}
          </h2>
          <p className="ac-lead">
            {c.qualitySection.leadLine1}
            <br />{' '}
            {c.qualitySection.leadLine2}
            <br />{' '}
            {c.qualitySection.leadLine3}
          </p>
        </header>

        <div className="ac-adv-grid">
          <ol className="ac-adv-list">
            {c.advantages.map((item, i) => (
              <li key={item.title} className="ac-adv-item hp-reveal">
                <span className="ac-adv-idx" aria-hidden="true">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <div>
                  <h3 className="ac-adv-title">{item.title}</h3>
                  <p className="ac-adv-desc">{item.desc}</p>
                </div>
              </li>
            ))}
          </ol>

          <figure className="ac-qual hp-reveal hp-reveal-delay-1">
            <figcaption className="ac-qual-cap">{c.qualitySection.qualCaption}</figcaption>
            <div className="ac-qual-media">
              <img
                src={qualifications}
                alt={c.qualitySection.qualAlt}
                width={1279}
                height={507}
                loading="lazy"
                className="ac-qual-img"
              />
            </div>
            <p className="ac-qual-note">
              {c.qualitySection.qualNote}
            </p>
          </figure>
        </div>

        <div className="ac-research-block">
          <div className="ac-subhead hp-reveal">
            <span className="ac-eyebrow">{c.qualitySection.researchEyebrow}</span>
            <h3 id="ac-research-title" className="ac-subhead-title">
              {c.qualitySection.researchTitleLine1}
              <br />{' '}
              {c.qualitySection.researchTitleLine2}
            </h3>
            <p className="ac-subhead-lead">
              {c.qualitySection.researchLeadLine1}
              <br />{' '}
              {c.qualitySection.researchLeadLine2}
            </p>
          </div>

          <div className="ac-photo-grid">
            {c.photos.map((photo, i) => (
              <figure
                key={photo.title}
                className={`ac-photo${i === 0 ? ' ac-photo--lead' : ''}${i === 3 ? ' ac-photo--full-mobile' : ''} hp-reveal hp-reveal-delay-1`}
              >
                <div className="ac-photo-media">
                  <img
                    src={photoImages[i]}
                    alt={photo.alt}
                    width={photo.width}
                    height={photo.height}
                    loading="lazy"
                    className="ac-photo-img"
                  />
                </div>
                <figcaption className="ac-photo-cap">
                  <span className="ac-photo-idx" aria-hidden="true">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span className="ac-photo-text">
                    <strong className="ac-photo-title">{photo.title}</strong>
                    <span className="ac-photo-desc">{photo.desc}</span>
                  </span>
                </figcaption>
              </figure>
            ))}
          </div>

          <div className="ac-process hp-reveal">
            <div className="ac-process-head">
              <span className="ac-eyebrow">{c.qualitySection.processEyebrow}</span>
              <p className="ac-process-intro">{c.qualitySection.processIntro}</p>
            </div>
            <ol className="ac-process-list">
              {c.processSteps.map((step, i) => (
                <li
                  key={step.title}
                  className={`ac-process-step${i === c.processSteps.length - 1 ? ' ac-process-step--end' : ''}`}
                >
                  <span className="ac-process-idx" aria-hidden="true">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <h3 className="ac-process-title">{step.title}</h3>
                  <p className="ac-process-desc">{step.desc}</p>
                </li>
              ))}
            </ol>
            <p className="ac-process-note">
              {c.qualitySection.processNote}
            </p>
            <p className="ac-inline-cta">
              {c.qualitySection.processCtaQuestion}
              <a href={EMAIL_LINK} className="ac-text-link" aria-label={c.qualitySection.processCtaAriaLabel}>{c.qualitySection.processCtaLabel} <ArrowRight size={14} aria-hidden="true" /></a>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

function Company({ c }: { c: AboutCompanyCopy }) {
  return (
    <section id="ac-about" className="ac-section ac-company" aria-labelledby="ac-about-title">
      <div className="ac-shell">
        <span className="ac-folio" aria-hidden="true">{c.companySection.folio}</span>
        <header className="ac-head hp-reveal">
          <span className="ac-eyebrow">{c.companySection.eyebrow}</span>
          <h2 id="ac-about-title" className="ac-h2">
            {c.companySection.titleLine1}
            <br />{' '}
            {c.companySection.titleLine2}
          </h2>
          <p className="ac-lead">
            {c.companySection.leadLine1}
            <br />{' '}
            {c.companySection.leadLine2}
          </p>
        </header>

        <figure className="ac-campus hp-reveal">
          <img
            src={campusBuilding}
            alt={c.companySection.campusAlt}
            width={1800}
            height={664}
            loading="lazy"
            className="ac-campus-img"
          />
          <figcaption className="ac-campus-cap">{c.companySection.campusCaption}</figcaption>
        </figure>

        <div className="ac-company-grid">
          <div className="ac-prose hp-reveal">
            <p>
              {c.companySection.prose1Line1}
              <br />{' '}
              {c.companySection.prose1Line2}
              <br />{' '}
              {c.companySection.prose1Line3}
            </p>
            <p>
              {c.companySection.prose2Line1}
              <br />{' '}
              {c.companySection.prose2Line2}
              <br />{' '}
              {c.companySection.prose2Line3}
            </p>
          </div>

          <aside className="ac-team hp-reveal hp-reveal-delay-1" aria-labelledby="ac-team-title">
            <span className="ac-eyebrow">{c.companySection.teamEyebrow}</span>
            <h3 id="ac-team-title" className="ac-team-title">{c.companySection.teamTitle}</h3>
            <p className="ac-team-desc">
              {c.companySection.teamDesc}
            </p>

            <div className="ac-partners">
              <span className="ac-partners-label">{c.companySection.partnersLabel}</span>
              <ul className="ac-partners-list">
                {c.researchInstitutes.map((name) => (
                  <li key={name}>{name}</li>
                ))}
              </ul>
              <span className="ac-partners-more">{c.companySection.partnersMore}</span>
            </div>

            <div className="ac-vision">
              <span className="ac-eyebrow">{c.companySection.visionEyebrow}</span>
              <p className="ac-vision-quote">
                {c.companySection.visionLine1}
                <br />{' '}
                {c.companySection.visionLine2}
                <br />{' '}
                {c.companySection.visionLine3}
              </p>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}

function Contact({ c }: { c: AboutCompanyCopy }) {
  const { i18n } = useTranslation();
  return (
    <section id="ac-contact" className="ac-section ac-contact" aria-labelledby="ac-contact-title">
      <div className="ac-shell">
        <span className="ac-folio" aria-hidden="true">{c.contactSection.folio}</span>
        <div className="ac-contact-panel">
          <div className="ac-contact-copy">
            <span className="ac-eyebrow ac-eyebrow--on-primary">{c.contactSection.eyebrow}</span>
            <h2 id="ac-contact-title" className="ac-contact-title">
              {c.contactSection.titleLine1}
              <br />{' '}
              {c.contactSection.titleLine2}
            </h2>
            <p className="ac-contact-lead">
              {c.contactSection.leadLine1}
              <br />{' '}
              {c.contactSection.leadLine2}
              <br />{' '}
              {c.contactSection.leadLine3}
            </p>
            <div className="ac-contact-actions">
              <a href={EMAIL_LINK} className="ac-cta-btn-primary">
                <Mail size={16} aria-hidden="true" /> {c.contactSection.ctaEmail}
              </a>
              <Link to={localePath('/about-platform', i18n.language)} className="ac-cta-link">
                {c.contactSection.ctaPlatform} <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="ac-contact-card">
            <p className="ac-contact-company">{c.contactSection.companyName}</p>
            <p className="ac-contact-en" lang="en-US">
              {c.contactSection.companyNameEn}
            </p>
            <address className="ac-contact-list">
              <div className="ac-contact-row">
                <span className="ac-contact-label">{c.contactSection.addressLabel}</span>
                <p className="ac-contact-value">
                  {c.contactSection.addressValue}
                </p>
              </div>
              <div className="ac-contact-row">
                <span className="ac-contact-label">{c.contactSection.phoneLabel}</span>
                <p className="ac-contact-value">
                  <a href="tel:+865925565505" className="ac-contact-link" aria-label={c.contactSection.phoneAriaLabel}>{c.contactSection.phoneValue}</a>
                </p>
              </div>
              <div className="ac-contact-row">
                <span className="ac-contact-label">{c.contactSection.mobileLabel}</span>
                <p className="ac-contact-value">
                  <a href="tel:+8615060666902" className="ac-contact-link" aria-label={c.contactSection.mobileAriaLabel}>{c.contactSection.mobileValue}</a>
                </p>
              </div>
              <div className="ac-contact-row">
                <span className="ac-contact-label">{c.contactSection.emailLabel}</span>
                <p className="ac-contact-value">
                  <a href={EMAIL_LINK} className="ac-contact-link" aria-label={c.contactSection.emailAriaLabel}>{c.contactSection.emailValue}</a>
                </p>
              </div>
            </address>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function AboutPage() {
  const { i18n } = useTranslation();
  const c = getAboutCompany(i18n.language);

  return (
    <>
      <PageSEO
        path="/about"
        description={c.seo.description}
        keywords={c.seo.keywords}
        type="AboutPage"
        localized
        breadcrumb={[{ name: c.hero.eyebrow, path: '/about' }]}
      />
      <SectionLayout className="hp-subpage hp-about-company">
        <Hero c={c} />
        <Products c={c} />
        <Quality c={c} />
        <Company c={c} />
        <Contact c={c} />
        <div className="ac-colophon" role="note">
          <div className="ac-shell">
            <p>
              {c.colophon.note}
            </p>
          </div>
        </div>
      </SectionLayout>
    </>
  );
}
