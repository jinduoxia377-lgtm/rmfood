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
 * 本页仅有中文版本（footerNav: zhOnly），故关闭顶栏语言切换器，
 * 挂载时如处于 en/de 语言偏好则归位中文，避免顶栏语言与正文不一致。
 *
 * 文案纪律：保留产品研究与应用方向表述，但不复述疗效/剂量，
 * 应用区与页尾给出资料说明与不构成医疗功效承诺的免责声明。
 */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowRight, Mail } from 'lucide-react';
import { SectionLayout } from '../home/SectionLayout';
import { localePath } from '@/i18n/localePath';
import PageSEO from '@/components/seo/PageSEO';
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

const facts = [
  { name: '活性肽产品', value: '29', unit: '项' },
  { name: '应用方向', value: '6', unit: '类' },
  { name: '生产资质', value: 'EU-GMP', unit: '认证工厂' },
];

const advantages = [
  {
    title: '生产流程控制',
    desc: '从原辅料验收、热水浸提、酶解到灭菌与干燥，以流程控制贯穿生产全过程。',
  },
  {
    title: '原材料 / 产品严格监控',
    desc: '对原材料与产品实施严格质量监控，把好投入端与交付端的每一道关口。',
  },
  {
    title: '认证工厂',
    desc: '生产企业为 EU-GMP 认证工厂；认证范围以原件为准。',
  },
  {
    title: '专业技术开发能力',
    desc: '核心团队具备天然活性多肽与多糖提取经验，持续开发高效、高纯度的活性成分提取技术。',
  },
];

const photos = [
  {
    image: rdLab,
    width: 1200,
    height: 448,
    title: '研发实验室',
    desc: '活性成分提取与分离研究',
    alt: '研发实验室台面上的试剂瓶与实验器材',
  },
  {
    image: rdEnzyme,
    width: 1200,
    height: 536,
    title: '酶解室',
    desc: '胞内酶技术，酶解过滤与脱色脱味',
    alt: '酶解室内的不锈钢酶解罐与配套管路',
  },
  {
    image: rdUht,
    width: 992,
    height: 675,
    title: 'UHT 超高温灭菌',
    desc: '对蛋白多肽液进行超高温瞬时杀菌',
    alt: 'UHT 超高温灭菌车间内的不锈钢换热设备',
  },
  {
    image: rdDryer,
    width: 1400,
    height: 613,
    title: '喷雾干燥塔',
    desc: '将无菌多肽液喷雾干燥为生物活性多肽',
    alt: '喷雾干燥塔与配套输送管路',
  },
];

const processSteps = [
  { title: '验收与预处理', desc: '清洗除杂得原辅料。' },
  { title: '热水浸提与过滤', desc: '滤液入酶解，滤渣分流。' },
  { title: '胞内酶技术与酶解', desc: '酶解、脱色脱味得肽液。' },
  { title: 'UHT 超高温灭菌', desc: '杀菌后为无菌多肽液。' },
  { title: '喷雾干燥', desc: '干燥制得活性多肽。' },
  { title: '生物活性多肽', desc: '天然生物活性多肽成品。' },
];

const products = [
  '鱼胶原蛋白肽',
  '弹性蛋白肽',
  '大豆肽',
  '豌豆肽',
  '海参肽',
  '牡蛎肽',
  '牛骨胶原蛋白肽',
  '桑叶肽',
];

const applications = [
  { title: '运动营养', desc: '运动后恢复与耐力维持的营养支持方案。' },
  { title: '特医特膳', desc: '术后营养与蛋白组件的研究与应用方案。' },
  { title: '普通食品', desc: '日常食品与饮品的活性肽配料应用。' },
  { title: '保健食品', desc: '抗氧化与心血管相关的水解胶原蛋白研究。' },
  { title: '酒类饮料', desc: '无醇啤酒与酒类发酵的风味及成本控制。' },
  { title: '生物医药', desc: '氮源用于生物医药、益生菌与酶制剂。' },
];

const researchInstitutes = ['德国吉森大学', '江南大学', '中国农业大学'];

const EMAIL_LINK = 'mailto:lambert.chen@rmfood.cn';

function Hero() {
  return (
    <section className="ac-hero" aria-labelledby="ac-hero-title">
      <div className="ac-shell">
        <div className="ac-hero-grid">
          <div className="ac-hero-copy">
            <span className="ac-eyebrow">企业简介 · 活性肽与植物提取物</span>
            <h1 id="ac-hero-title" className="ac-hero-title">
              生物活性肽
              <br />
              <span className="ac-hero-title-accent">从研发到生产</span>
            </h1>
            <p className="ac-hero-lead">
              面向食品饮料、生物医药企业，
              <br />
              提供活性肽与植物提取物，
              <br />
              覆盖研发、生产与应用研究。
            </p>
            <p className="ac-hero-sub">产品远销欧洲、美洲、日韩与东南亚市场。</p>
            <div className="ac-actions">
              <a href="#ac-contact" className="hp-cta-primary">
                获取产品资料 <ArrowDown size={16} aria-hidden="true" />
              </a>
              <a href="#ac-products" className="hp-cta-outline">查看产品与应用</a>
            </div>
          </div>

          <figure className="ac-hero-figure">
            <figcaption className="ac-figcaption">
              产品与原料 · 生物活性肽与植物提取物
            </figcaption>
            <div className="ac-hero-art">
              <img
                src={heroPeptides}
                alt="植物叶片与培养皿中的生物活性肽粉末"
                width={1580}
                height={1160}
                className="ac-hero-img"
              />
            </div>
          </figure>
        </div>

        <dl className="ac-facts">
          {facts.map((fact) => (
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

function Products() {
  return (
    <section id="ac-products" className="ac-section ac-products" aria-labelledby="ac-products-title">
      <div className="ac-shell">
        <span className="ac-folio" aria-hidden="true">01</span>
        <header className="ac-head hp-reveal">
          <span className="ac-eyebrow">产品与应用</span>
          <h2 id="ac-products-title" className="ac-h2">
            29 项活性肽，
            <br />
            对应六类应用方向
          </h2>
          <p className="ac-lead">
            从鱼胶原蛋白肽、牛骨胶原蛋白肽，
            <br />
            到大豆肽、豌豆肽与桑叶肽，
            <br />
            覆盖动物源与植物源。
          </p>
        </header>

        <div className="ac-product-strip hp-reveal">
          <div className="ac-product-side">
            <span className="ac-eyebrow">代表产品</span>
            <p className="ac-product-lead">动物源与植物源，8 项代表产品。</p>
            <p className="ac-product-note">
              完整清单、规格与应用资料，
              <a href={EMAIL_LINK} className="ac-text-link" aria-label="来信获取完整产品清单与规格">来信获取 <ArrowRight size={13} aria-hidden="true" /></a>
            </p>
          </div>
          <ol className="ac-product-list">
            {products.map((name, i) => (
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
            <span className="ac-eyebrow">六类应用方向</span>
          </div>
          <div className="ac-apps-grid">
            {applications.map((app, i) => (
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
            以上为产品研究与应用方向，不构成医疗功效承诺或产品功能声称；具体应用须符合适用法规要求，并以企业正式技术资料为准。
          </p>
        </div>
      </div>
    </section>
  );
}

function Quality() {
  return (
    <section id="ac-quality" className="ac-section ac-quality" aria-labelledby="ac-quality-title">
      <div className="ac-shell">
        <span className="ac-folio" aria-hidden="true">02</span>
        <header className="ac-head hp-reveal">
          <span className="ac-eyebrow">生产与质量</span>
          <h2 id="ac-quality-title" className="ac-h2">
            四项能力，
            <br />
            覆盖从原料到成品的每一步
          </h2>
          <p className="ac-lead">
            生产流程控制、原材料与产品监控，
            <br />
            认证工厂与专业技术开发，
            <br />
            四项支撑落在从原料到成品的每一道工序。
          </p>
        </header>

        <div className="ac-adv-grid">
          <ol className="ac-adv-list">
            {advantages.map((item, i) => (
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
            <figcaption className="ac-qual-cap">资质与认证</figcaption>
            <div className="ac-qual-media">
              <img
                src={qualifications}
                alt="资质与认证标识：FDA、ISO、SGS、CNAS、MSC、FSSC 22000、危害分析与临界控制点、犹太洁食、清真、IAF"
                width={1279}
                height={507}
                loading="lazy"
                className="ac-qual-img"
              />
            </div>
            <p className="ac-qual-note">
              证书编号、有效期与适用范围以原件及正式资料为准。
            </p>
          </figure>
        </div>

        <div className="ac-research-block">
          <div className="ac-subhead hp-reveal">
            <span className="ac-eyebrow">研发与生产</span>
            <h3 id="ac-research-title" className="ac-subhead-title">
              从实验室到生产线，
              <br />
              把每一段工艺做清楚
            </h3>
            <p className="ac-subhead-lead">
              研发实验室、检测样品室、样品调试室与酶解室承担研发验证；
              <br />
              UHT 超高温瞬时杀菌与喷雾干燥塔完成从多肽液到成品的生产。
            </p>
          </div>

          <div className="ac-photo-grid">
            {photos.map((photo, i) => (
              <figure
                key={photo.title}
                className={`ac-photo${i === 0 ? ' ac-photo--lead' : ''}${i === 3 ? ' ac-photo--full-mobile' : ''} hp-reveal hp-reveal-delay-1`}
              >
                <div className="ac-photo-media">
                  <img
                    src={photo.image}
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
              <span className="ac-eyebrow">天然生物活性多肽生产工艺</span>
              <p className="ac-process-intro">从原辅料验收到活性肽成品的主要工艺路径</p>
            </div>
            <ol className="ac-process-list">
              {processSteps.map((step, i) => (
                <li
                  key={step.title}
                  className={`ac-process-step${i === processSteps.length - 1 ? ' ac-process-step--end' : ''}`}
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
              滤渣分支：经干燥粉碎、包装后作为副产物。
            </p>
            <p className="ac-inline-cta">
              需要完整产品清单与规格？
              <a href={EMAIL_LINK} className="ac-text-link" aria-label="来信获取完整产品清单与规格">来信获取 <ArrowRight size={14} aria-hidden="true" /></a>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

function Company() {
  return (
    <section id="ac-about" className="ac-section ac-company" aria-labelledby="ac-about-title">
      <div className="ac-shell">
        <span className="ac-folio" aria-hidden="true">03</span>
        <header className="ac-head hp-reveal">
          <span className="ac-eyebrow">企业介绍</span>
          <h2 id="ac-about-title" className="ac-h2">
            专注活性蛋白、多肽
            <br />
            与植物提取物
          </h2>
          <p className="ac-lead">
            研发、生产与应用研究在同一条链路里完成，
            <br />
            服务食品饮料与生物医药客户。
          </p>
        </header>

        <figure className="ac-campus hp-reveal">
          <img
            src={campusBuilding}
            alt="厦门火炬创新创业园内的创业大厦与园区环境"
            width={1800}
            height={664}
            loading="lazy"
            className="ac-campus-img"
          />
          <figcaption className="ac-campus-cap">厦门火炬创新创业园 · 创业大厦</figcaption>
        </figure>

        <div className="ac-company-grid">
          <div className="ac-prose hp-reveal">
            <p>
              莱茵分子位于厦门火炬创新创业园，
              <br />
              专注动植物活性蛋白、多肽与植物提取物，
              <br />
              产品远销欧洲、美洲、日韩与东南亚市场。
            </p>
            <p>
              从原辅料验收到喷雾干燥，
              <br />
              研发、生产与应用研究在同一条链路里衔接；
              <br />
              以流程控制和质量管理支撑每个产品方向。
            </p>
          </div>

          <aside className="ac-team hp-reveal hp-reveal-delay-1" aria-labelledby="ac-team-title">
            <span className="ac-eyebrow">团队与科研合作</span>
            <h3 id="ac-team-title" className="ac-team-title">生物工程与产业技术专家团队</h3>
            <p className="ac-team-desc">
              核心团队具备天然活性多肽与多糖提取经验，开发出高效、高纯度的活性成分提取技术。
            </p>

            <div className="ac-partners">
              <span className="ac-partners-label">合作科研机构</span>
              <ul className="ac-partners-list">
                {researchInstitutes.map((name) => (
                  <li key={name}>{name}</li>
                ))}
              </ul>
              <span className="ac-partners-more">等科研机构</span>
            </div>

            <div className="ac-vision">
              <span className="ac-eyebrow">企业愿景</span>
              <p className="ac-vision-quote">
                构建全球一流的生物科技公司，
                <br />
                以创新与卓越为翼，
                <br />
                致力于提升人类健康与生活品质。
              </p>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}

function Contact() {
  const { i18n } = useTranslation();
  return (
    <section id="ac-contact" className="ac-section ac-contact" aria-labelledby="ac-contact-title">
      <div className="ac-shell">
        <span className="ac-folio" aria-hidden="true">04</span>
        <div className="ac-contact-panel">
          <div className="ac-contact-copy">
            <span className="ac-eyebrow ac-eyebrow--on-primary">联系我们</span>
            <h2 id="ac-contact-title" className="ac-contact-title">
              从一份产品清单，
              <br />
              开始下一次合作
            </h2>
            <p className="ac-contact-lead">
              欢迎食品饮料、生物医药企业联系，
              <br />
              来信请注明公司、目标品类与用途；
              <br />
              按您的方向提供产品清单与规格资料。
            </p>
            <div className="ac-contact-actions">
              <a href={EMAIL_LINK} className="ac-cta-btn-primary">
                <Mail size={16} aria-hidden="true" /> 邮件获取产品资料
              </a>
              <Link to={localePath('/about-platform', i18n.language)} className="ac-cta-link">
                了解 RMFOOD 平台 <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="ac-contact-card">
            <p className="ac-contact-company">莱茵（厦门）分子生物科技有限公司</p>
            <p className="ac-contact-en" lang="en-US">
              RHEIN (XIAMEN) MOLEKÜL BIOTECH CO., LTD.
            </p>
            <address className="ac-contact-list">
              <div className="ac-contact-row">
                <span className="ac-contact-label">地址</span>
                <p className="ac-contact-value">
                  厦门火炬高新区创业园火炬东路 11-1 号创业大厦 604 室
                </p>
              </div>
              <div className="ac-contact-row">
                <span className="ac-contact-label">电话</span>
                <p className="ac-contact-value">
                  <a href="tel:+865925565505" className="ac-contact-link" aria-label="电话：0592-5565505">0592-5565505</a>
                </p>
              </div>
              <div className="ac-contact-row">
                <span className="ac-contact-label">手机</span>
                <p className="ac-contact-value">
                  <a href="tel:+8615060666902" className="ac-contact-link" aria-label="手机：+86 15060666902">+86 15060666902</a>
                </p>
              </div>
              <div className="ac-contact-row">
                <span className="ac-contact-label">邮箱</span>
                <p className="ac-contact-value">
                  <a href={EMAIL_LINK} className="ac-contact-link" aria-label="邮箱：lambert.chen@rmfood.cn">lambert.chen@rmfood.cn</a>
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

  // 本页仅有中文版本。若访客从 /en、/de 或上次语言偏好进入，
  // 顶栏/页脚会拿英文/德文键，与中文正文不一致；统一归位到中文。
  useEffect(() => {
    if (i18n.language && !i18n.language.startsWith('zh')) {
      void i18n.changeLanguage('zh-CN');
    }
  }, [i18n.language]);

  return (
    <>
      <PageSEO
        path="/about"
        title="公司简介 — 莱茵（厦门）分子生物科技有限公司 | RMFOOD"
        description="莱茵（厦门）分子生物科技有限公司位于厦门火炬创新创业园，为食品饮料、生物医药等行业提供动植物源活性肽与植物提取物，业务覆盖研发、生产与应用研究。"
        keywords="莱茵分子, 莱茵（厦门）分子生物科技有限公司, 生物活性肽, 植物提取物, 多肽, 厦门火炬创新创业园"
        type="AboutPage"
      />
      <SectionLayout className="hp-subpage hp-about-company" showLanguageSwitcher={false}>
        <Hero />
        <Products />
        <Quality />
        <Company />
        <Contact />
        <div className="ac-colophon" role="note">
          <div className="ac-shell">
            <p>
              资料说明：本页企业信息、图片与资质标识仅作企业介绍之用；认证范围、产品规格与其他企业信息请以正式证书、企业文件及最新资料为准。
            </p>
          </div>
        </div>
      </SectionLayout>
    </>
  );
}
