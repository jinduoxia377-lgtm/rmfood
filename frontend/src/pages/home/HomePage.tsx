/**
 * HomePage — 莱茵分子 企业门户首页（精简为 Hero + 合作 CTA）
 *
 * 定位：可信科研机构官网的「前门」，独立于促销落地页（/landing）。
 * 结构纪律（本次拆分后）：
 *   - 共用外壳（HomeNav / HomeLanguageSwitcher）→ HomeChrome.tsx；统一页脚 → SiteFooter
 *   - 共用布局壳（skip-link + nav + main reveal + footer）→ SectionLayout.tsx
 *   - reveal-on-scroll hook → useReveal.ts
 *   - 各内容 section（About/Pillars/Innovation/DataAssets/Stories）→ sections/*.tsx
 *     （它们将由另一路编排为独立路由页；本精简首页仅保留 Hero + Collaborate）
 *
 * 设计纪律：
 *   - 前缀 hp-，不复用 lp-，避免与落地页冲突
 *   - 纯净白底、克制留白、排版驱动；实底强调色一律 --color-primary-surface
 *   - 不出现定价表/倒计时/强推销 CTA（那些属于促销落地页）
 *   - 全部数字来自已核验事实（dataSources.ts / algorithms.ts / pipeline.ts）
 *
 * i18n：全部可见文案经 react-i18next t('pages.home.*') 组装。
 * 路由：公开访问（未登录访客的根入口）；已登录用户由 App.tsx 重定向到 /dashboard。
 */
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ArrowRight, Mail, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import HomeSEO from './HomeSEO';
import { useReveal } from './useReveal';
import { HomeNav } from './HomeChrome';
import SiteFooter from '@/components/layout/SiteFooter';
import './HomePage.css';

// ── Hero ───────────────────────────────────────────────────────
function MoleculeVisual() {
  // 抽象分子网络（隐喻 配方图谱 / 药材–成分–靶点 关联）
  const nodes = [
    { x: 120, y: 90, r: 14, c: 'var(--color-primary)' },
    { x: 220, y: 60, r: 9, c: 'var(--color-secondary-500)' },
    { x: 200, y: 160, r: 11, c: 'var(--color-accent-500)' },
    { x: 90, y: 190, r: 8, c: 'var(--color-secondary-500)' },
    { x: 280, y: 120, r: 7, c: 'var(--color-primary-400)' },
    { x: 60, y: 120, r: 10, c: 'var(--color-primary-600)' },
    { x: 160, y: 230, r: 9, c: 'var(--color-primary)' },
    { x: 260, y: 210, r: 8, c: 'var(--color-accent-400)' },
  ];
  const edges = [
    [0, 1], [0, 2], [0, 5], [1, 4], [2, 4], [2, 7], [3, 5], [3, 6], [5, 6], [2, 6], [4, 7],
  ];
  return (
    <svg viewBox="0 0 340 280" className="w-full max-w-md mx-auto" aria-hidden="true" role="presentation">
      <defs>
        <radialGradient id="hp-hero-glow" cx="50%" cy="45%" r="55%">
          <stop offset="0%" stopColor="var(--color-primary-100)" stopOpacity="0.9" />
          <stop offset="100%" stopColor="var(--color-primary-50)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="170" cy="140" r="135" fill="url(#hp-hero-glow)" />
      <g stroke="var(--color-primary-300)" strokeWidth="1.4" opacity="0.7">
        {edges.map(([a, b], i) => (
          <line key={i} x1={nodes[a].x} y1={nodes[a].y} x2={nodes[b].x} y2={nodes[b].y} />
        ))}
      </g>
      {nodes.map((n, i) => (
        <g key={i}>
          <circle cx={n.x} cy={n.y} r={n.r + 5} fill={n.c} opacity="0.15" />
          <circle cx={n.x} cy={n.y} r={n.r} fill={n.c} opacity="0.9" />
        </g>
      ))}
    </svg>
  );
}

// ── 移动端 Hero 视觉锚点 ────────────────────────────────────────
// 桌面端 Hero 右列已有 MoleculeVisual；移动端该列 hidden，首屏纯文字。
// 此带复用同一分子图元语言（节点/边/配色令牌），改为扁宽、低对比、边缘羽化，
// 作为 CTA 下方的视觉锚点填补空白，低调不抢标题焦点。仅 <lg 显示。
function HeroMotifBand() {
  const nodes = [
    { x: 40, y: 34, r: 7, c: 'var(--color-primary)' },
    { x: 110, y: 20, r: 5, c: 'var(--color-secondary-500)' },
    { x: 96, y: 52, r: 6, c: 'var(--color-accent-500)' },
    { x: 178, y: 38, r: 8, c: 'var(--color-primary)' },
    { x: 250, y: 22, r: 5, c: 'var(--color-primary-400)' },
    { x: 236, y: 56, r: 6, c: 'var(--color-secondary-500)' },
    { x: 318, y: 40, r: 7, c: 'var(--color-accent-400)' },
  ];
  const edges: Array<[number, number]> = [[0, 1], [0, 2], [1, 3], [2, 3], [3, 4], [3, 5], [4, 6], [5, 6]];
  return (
    <div className="hp-hero-motif-band lg:hidden" aria-hidden="true">
      <svg viewBox="0 0 360 72" className="hp-hero-motif-svg" role="presentation">
        <g stroke="var(--color-primary-300)" strokeWidth="1.2" opacity="0.5">
          {edges.map(([a, b], i) => (
            <line key={i} x1={nodes[a].x} y1={nodes[a].y} x2={nodes[b].x} y2={nodes[b].y} />
          ))}
        </g>
        {nodes.map((n, i) => (
          <g key={i}>
            <circle cx={n.x} cy={n.y} r={n.r + 4} fill={n.c} opacity="0.12" />
            <circle cx={n.x} cy={n.y} r={n.r} fill={n.c} opacity="0.75" />
          </g>
        ))}
      </svg>
    </div>
  );
}

function Hero() {
  const { t } = useTranslation();
  return (
    <section className="hp-section pt-[calc(96px+64px)]" aria-labelledby="hp-hero-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8 grid lg:grid-cols-2 gap-12 items-center">
        <div>
          <span className="hp-eyebrow">{t('pages.home.hero.eyebrow')}</span>
          <h1 id="hp-hero-title" className="hp-hero-title">
            {t('pages.home.hero.titleLine1')}<br />
            <span className="hp-accent">{t('pages.home.hero.titleLine2')}</span>
          </h1>
          <p className="hp-hero-sub mt-6">
            {t('pages.home.hero.subtitle')}
          </p>
          <div className="flex flex-wrap items-center gap-3 mt-8">
            <Link to="/login" className="hp-cta-primary">{t('pages.home.hero.ctaPrimary')} <ArrowRight size={16} /></Link>
            <Link to="/innovation" className="hp-cta-outline">{t('pages.home.hero.ctaSecondary')}</Link>
          </div>
          <HeroMotifBand />
        </div>
        <div className="hidden lg:block"><MoleculeVisual /></div>
      </div>
    </section>
  );
}

// ── 平台导览：5 个独立页入口卡片（精简首页的分区导航） ──────────
// 拆分多路由页后，根页不再堆全部内容；此处给出各独立页的入口（复用现有 i18n key，不新增）。
const OVERVIEW_CARDS = [
  { to: '/about-platform', label: 'pages.home.nav.links.about', desc: 'pages.home.about.lead' },
  { to: '/platform', label: 'pages.home.nav.links.platform', desc: 'pages.home.pillars.lead' },
  { to: '/innovation', label: 'pages.home.nav.links.innovation', desc: 'pages.home.innovation.lead' },
  { to: '/data', label: 'pages.home.nav.links.data', desc: 'pages.home.dataAssets.lead' },
  { to: '/stories', label: 'pages.home.nav.links.stories', desc: 'pages.home.stories.title' },
] as const;

function PlatformOverview() {
  const { t } = useTranslation();
  return (
    <section className="hp-section hp-section-alt" aria-label={t('pages.home.nav.ariaNav')}>
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {OVERVIEW_CARDS.map(({ to, label, desc }) => (
            <Link
              key={to}
              to={to}
              className="hp-card hp-reveal block group p-[var(--space-apple-lg)]"
              style={{ color: 'var(--text-primary)' }}
            >
              <span className="hp-eyebrow">{t(label)}</span>
              <p className="text-body-sm leading-[1.7] mt-2" style={{ color: 'var(--text-secondary)' }}>
                {t(desc)}
              </p>
              <span className="inline-flex items-center gap-1.5 mt-4 text-body-sm font-medium" style={{ color: 'var(--color-primary)' }}>
                {t(label)} <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

// ── 合作 CTA + 合作意向表单（真实 POST，绝不编造提交结果） ────────
type InquiryType = 'research' | 'partnership' | 'data' | 'other';
type ErrorKind = 'rateLimited' | 'duplicate' | 'generic' | null;

interface InquiryFormValues {
  name: string;
  email: string;
  organization: string;
  phone: string;
  inquiryType: InquiryType;
  message: string;
  consent: boolean;
}

const INQUIRY_TYPES: InquiryType[] = ['research', 'partnership', 'data', 'other'];
const INQUIRY_ENDPOINT = '/api/v1/collaboration/inquiries';
const INQUIRY_TIMEOUT_MS = 8000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** 客户端校验：返回 { 字段: i18n 错误 key }；空对象表示通过。 */
function validateInquiry(v: InquiryFormValues): Record<string, string> {
  const errs: Record<string, string> = {};
  if (!v.name.trim()) errs.name = 'pages.home.collaborate.form.validation.nameRequired';
  if (!v.email.trim()) errs.email = 'pages.home.collaborate.form.validation.emailRequired';
  else if (!EMAIL_RE.test(v.email.trim())) errs.email = 'pages.home.collaborate.form.validation.emailInvalid';
  if (!v.message.trim()) errs.message = 'pages.home.collaborate.form.validation.messageRequired';
  if (!v.consent) errs.consent = 'pages.home.collaborate.form.validation.consentRequired';
  return errs;
}

function CollaborateForm() {
  const { t } = useTranslation();
  const [values, setValues] = useState<InquiryFormValues>({
    name: '', email: '', organization: '', phone: '',
    inquiryType: 'research', message: '', consent: false,
  });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [success, setSuccess] = useState(false);
  const [errorKind, setErrorKind] = useState<ErrorKind>(null);
  const [retryAfter, setRetryAfter] = useState<number | null>(null);

  function setField<K extends keyof InquiryFormValues>(key: K, val: InquiryFormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: val }));
    // 用户开始修改该字段即清除其错误提示
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key as string];
      return next;
    });
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const errs = validateInquiry(values);
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setPending(true);
    setErrorKind(null);
    setRetryAfter(null);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), INQUIRY_TIMEOUT_MS);
    try {
      const res = await fetch(INQUIRY_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          name: values.name.trim(),
          email: values.email.trim(),
          organization: values.organization.trim() || undefined,
          phone: values.phone.trim() || undefined,
          inquiryType: values.inquiryType,
          message: values.message.trim(),
          consent: values.consent,
        }),
        signal: controller.signal,
      });
      if (res.status === 201) {
        setSuccess(true);
        return;
      }
      if (res.status === 429) {
        setErrorKind('rateLimited');
        const ra = res.headers.get('Retry-After');
        const secs = ra != null ? Number(ra) : NaN;
        if (Number.isFinite(secs)) setRetryAfter(secs);
        return;
      }
      if (res.status === 409) {
        setErrorKind('duplicate');
        return;
      }
      // 422 校验失败 / 400 / 5xx / 其它 → 通用失败（不臆测具体字段）
      setErrorKind('generic');
    } catch {
      // 网络错误 / 超时 / 端点未上线(404 会被上面的 !ok 分支? 实际 fetch 对 404 不抛，
      // 404 走上方 generic)。此处只兜真正的网络/超时异常。
      setErrorKind('generic');
    } finally {
      window.clearTimeout(timeoutId);
      setPending(false);
    }
  }

  if (success) {
    return (
      <div
        className="mt-8 max-w-2xl mx-auto rounded-[var(--radius-Apple-md)] bg-white p-[var(--space-apple-lg)] text-center"
        role="status"
      >
        <CheckCircle2 size={32} aria-hidden="true" style={{ color: 'var(--color-success)' }} />
        <p className="text-body-lg font-medium mt-3" style={{ color: 'var(--text-primary)' }}>
          {t('pages.home.collaborate.form.success')}
        </p>
      </div>
    );
  }

  const inputStyle = (hasError: boolean) => ({
    borderColor: hasError ? 'var(--color-error)' : 'var(--border-color)',
    color: 'var(--text-primary)',
  });
  const errText = (key?: string) =>
    key ? (
      <p className="text-xs mt-1" style={{ color: 'var(--color-error-text)' }}>{t(key)}</p>
    ) : null;

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="mt-8 max-w-2xl mx-auto text-left rounded-[var(--radius-Apple-md)] bg-white p-[var(--space-apple-lg)]"
    >
      {/* 合规中性说明：研究/产业合作对接，非医疗咨询渠道 */}
      <p className="text-body-sm leading-[1.6] mb-5" style={{ color: 'var(--text-secondary)' }}>
        {t('pages.home.collaborate.form.note')}
      </p>

      <div className="grid md:grid-cols-2 gap-4">
        <div>
          <label htmlFor="hp-inq-name" className="block text-body-sm font-medium mb-1.5" style={{ color: 'var(--text-primary)' }}>
            {t('pages.home.collaborate.form.nameLabel')} *
          </label>
          <input
            id="hp-inq-name" name="name" type="text" autoComplete="name"
            value={values.name} onChange={(e) => setField('name', e.target.value)}
            placeholder={t('pages.home.collaborate.form.namePlaceholder')}
            className="w-full min-h-[44px] px-3 rounded-[var(--radius-Apple-sm)] border bg-white text-body focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/30"
            style={inputStyle(!!fieldErrors.name)}
            aria-invalid={!!fieldErrors.name}
          />
          {errText(fieldErrors.name)}
        </div>
        <div>
          <label htmlFor="hp-inq-email" className="block text-body-sm font-medium mb-1.5" style={{ color: 'var(--text-primary)' }}>
            {t('pages.home.collaborate.form.emailLabel')} *
          </label>
          <input
            id="hp-inq-email" name="email" type="email" autoComplete="email"
            value={values.email} onChange={(e) => setField('email', e.target.value)}
            placeholder={t('pages.home.collaborate.form.emailPlaceholder')}
            className="w-full min-h-[44px] px-3 rounded-[var(--radius-Apple-sm)] border bg-white text-body focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/30"
            style={inputStyle(!!fieldErrors.email)}
            aria-invalid={!!fieldErrors.email}
          />
          {errText(fieldErrors.email)}
        </div>
        <div>
          <label htmlFor="hp-inq-org" className="block text-body-sm font-medium mb-1.5" style={{ color: 'var(--text-primary)' }}>
            {t('pages.home.collaborate.form.orgLabel')}
          </label>
          <input
            id="hp-inq-org" name="organization" type="text" autoComplete="organization"
            value={values.organization} onChange={(e) => setField('organization', e.target.value)}
            placeholder={t('pages.home.collaborate.form.orgPlaceholder')}
            className="w-full min-h-[44px] px-3 rounded-[var(--radius-Apple-sm)] border bg-white text-body focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/30"
            style={inputStyle(false)}
          />
        </div>
        <div>
          <label htmlFor="hp-inq-phone" className="block text-body-sm font-medium mb-1.5" style={{ color: 'var(--text-primary)' }}>
            {t('pages.home.collaborate.form.phoneLabel')}
          </label>
          <input
            id="hp-inq-phone" name="phone" type="tel" autoComplete="tel"
            value={values.phone} onChange={(e) => setField('phone', e.target.value)}
            placeholder={t('pages.home.collaborate.form.phonePlaceholder')}
            className="w-full min-h-[44px] px-3 rounded-[var(--radius-Apple-sm)] border bg-white text-body focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/30"
            style={inputStyle(false)}
          />
        </div>
      </div>

      <div className="mt-4">
        <label htmlFor="hp-inq-type" className="block text-body-sm font-medium mb-1.5" style={{ color: 'var(--text-primary)' }}>
          {t('pages.home.collaborate.form.inquiryTypeLabel')}
        </label>
        <select
          id="hp-inq-type" name="inquiryType"
          value={values.inquiryType} onChange={(e) => setField('inquiryType', e.target.value as InquiryType)}
          className="w-full min-h-[44px] px-3 rounded-[var(--radius-Apple-sm)] border bg-white text-body focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/30"
          style={inputStyle(false)}
        >
          {INQUIRY_TYPES.map((opt) => (
            <option key={opt} value={opt}>
              {t(`pages.home.collaborate.form.inquiryTypeOptions.${opt}`)}
            </option>
          ))}
        </select>
      </div>

      <div className="mt-4">
        <label htmlFor="hp-inq-message" className="block text-body-sm font-medium mb-1.5" style={{ color: 'var(--text-primary)' }}>
          {t('pages.home.collaborate.form.messageLabel')} *
        </label>
        <textarea
          id="hp-inq-message" name="message" rows={5} maxLength={4000}
          value={values.message} onChange={(e) => setField('message', e.target.value)}
          placeholder={t('pages.home.collaborate.form.messagePlaceholder')}
          className="w-full px-3 py-2 rounded-[var(--radius-Apple-sm)] border bg-white text-body leading-[1.6] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/30"
          style={inputStyle(!!fieldErrors.message)}
          aria-invalid={!!fieldErrors.message}
        />
        {errText(fieldErrors.message)}
      </div>

      <div className="mt-4">
        <label htmlFor="hp-inq-consent" className="flex items-start gap-2.5 cursor-pointer">
          <input
            id="hp-inq-consent" name="consent" type="checkbox"
            checked={values.consent} onChange={(e) => setField('consent', e.target.checked)}
            className="mt-1 h-4 w-4 rounded border"
            style={{ accentColor: 'var(--color-primary)' }}
            aria-invalid={!!fieldErrors.consent}
          />
          <span className="text-body-sm leading-[1.6]" style={{ color: 'var(--text-primary)' }}>
            {t('pages.home.collaborate.form.consent')} *
          </span>
        </label>
        {errText(fieldErrors.consent)}
      </div>

      {errorKind && (
        <div
          className="mt-4 rounded-[var(--radius-Apple-sm)] px-4 py-3 text-body-sm flex items-start gap-2"
          style={{ background: 'var(--color-error-bg)', color: 'var(--color-error-text)' }}
          role="alert"
        >
          <AlertCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          <div>
            <p>{t(`pages.home.collaborate.form.error${errorKind.charAt(0).toUpperCase()}${errorKind.slice(1)}`)}</p>
            {errorKind === 'rateLimited' && retryAfter != null && (
              <p className="text-xs mt-1">
                {t('pages.home.collaborate.form.errorRateLimitedRetry', { seconds: retryAfter })}
              </p>
            )}
          </div>
        </div>
      )}

      <button
        type="submit"
        disabled={pending}
        className="mt-6 inline-flex items-center justify-center gap-2 w-full md:w-auto min-h-[44px] px-8 rounded-[var(--radius-Apple-sm)] font-semibold text-body text-white transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
        style={{ background: 'var(--color-primary-surface)' }}
      >
        {pending ? (
          <>
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
            {t('pages.home.collaborate.form.submitting')}
          </>
        ) : (
          t('pages.home.collaborate.form.submit')
        )}
      </button>
    </form>
  );
}

function Collaborate() {
  const { t } = useTranslation();
  return (
    <section className="hp-section" aria-labelledby="hp-cta-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div
          className="rounded-[var(--radius-Apple-sm)] p-[var(--space-apple-lg)] md:p-[var(--space-apple-xl)]"
          style={{ background: 'var(--color-primary-surface)' }}
        >
          <div className="text-center max-w-2xl mx-auto">
            <h2 id="hp-cta-title" className="text-h2 font-semibold text-white mb-4">
              {t('pages.home.collaborate.title')}
            </h2>
            <p className="text-body-lg leading-[1.75] text-white/90">
              {t('pages.home.collaborate.paragraph')}
            </p>
          </div>

          <CollaborateForm />

          <div className="flex flex-wrap items-center justify-center gap-3 mt-8">
            <a
              href="mailto:contact@rmfood.cn"
              className="inline-flex items-center gap-2 border border-white/60 text-white min-h-[44px] px-6 rounded-[var(--radius-Apple-sm)] font-semibold text-body hover:bg-white/10 transition-colors"
            >
              <Mail size={16} /> {t('pages.home.collaborate.form.secondaryEmail')} contact@rmfood.cn
            </a>
            <Link
              to="/login"
              className="inline-flex items-center gap-2 bg-white min-h-[44px] px-6 rounded-[var(--radius-Apple-sm)] font-semibold text-body"
              style={{ color: 'var(--color-primary-surface)' }}
            >
              {t('pages.home.collaborate.enterPlatform')} <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

// ── 页面编排（精简为 Hero + 合作 CTA；内容 section 见 sections/） ──
export default function HomePage() {
  const { t } = useTranslation();
  const mainRef = useReveal<HTMLElement>();
  return (
    <div className="min-h-screen" style={{ background: 'var(--bg-canvas)', color: 'var(--text-primary)' }}>
      <HomeSEO />
      <a
        href="#hp-main"
        className="hp-skip-link"
        style={{ position: 'absolute', left: '-9999px', top: 0, zIndex: 100 }}
      >
        {t('pages.home.skipLink')}
      </a>
      <HomeNav />
      <main id="hp-main" ref={mainRef} tabIndex={-1}>
        <Hero />
        <PlatformOverview />
        <Collaborate />
      </main>
      <SiteFooter variant="marketing" tone="light" />
    </div>
  );
}
