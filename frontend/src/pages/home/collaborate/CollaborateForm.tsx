/**
 * CollaborateForm — 合作意向表单（阶段 3-6 从 HomePage.tsx 拆出）
 *
 * 为什么拆：这 330 行是一个自洽的功能单元（字段、客户端校验、真实 POST、
 * 四类错误态、无后端时的兜底）。放在 850 行的页面文件里，它既无法单独测试，
 * 也让人误以为它属于"页面编排"。拆出后 HomePage 只负责把 section 摆好。
 *
 * ⚠️ 真实 POST，绝不编造提交结果：
 *   INQUIRY_ENDPOINT = '/api/v1/collaboration/inquiries'
 *   超时 8s；失败按 rateLimited / duplicate / generic 三类分别给出可操作提示，
 *   不笼统地说"提交失败"。无后端时如实告知，不假装成功。
 *
 * 无障碍（阶段 0-2 表单必填语义）：4 个必填字段（name / email / message / consent）
 * 同时带 `required` 与 `aria-required="true"`，并按校验状态输出
 * `aria-invalid` + `aria-describedby` 指向错误文本；错误汇总容器带 role="alert"。
 * `<form>` 上有 noValidate：让浏览器原生气泡让位给本文件的 i18n 错误文案，
 * 否则中英文混排且样式不受控。
 *
 * CSS 作用域：HomePage.css 的 .hp-form* 规则，全部限定 #hp-main.hp-home。
 */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, AlertCircle, Loader2, ChevronRight } from 'lucide-react';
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

export function CollaborateForm() {
  const { t } = useTranslation();
  const formRef = useRef<HTMLFormElement>(null);
  const successRef = useRef<HTMLDivElement>(null);
  const [values, setValues] = useState<InquiryFormValues>({
    name: '', email: '', organization: '', phone: '',
    inquiryType: 'research', message: '', consent: false,
  });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [success, setSuccess] = useState(false);
  const [errorKind, setErrorKind] = useState<ErrorKind>(null);
  const [retryAfter, setRetryAfter] = useState<number | null>(null);

  /* 成功后表单整块被替换成成功区：此时焦点原本会掉回 <body>，
     键盘/读屏用户失去位置（WCAG 2.4.3 焦点顺序 / 4.1.3 状态消息）。
     成功区可编程聚焦（tabIndex=-1），这里在它挂载后把焦点送过去。 */
  useEffect(() => {
    if (success) successRef.current?.focus();
  }, [success]);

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
    if (Object.keys(errs).length > 0) {
      /* 校验失败时若焦点原地不动，读屏用户听不到任何变化（错误文案只在控件获得焦点时才经
         aria-describedby 播报）。故聚焦首个无效控件，把「无效 + 具体原因」一次性送进朗读队列；
         纯焦点移动，不新增任何文案/i18n key。 */
      const firstInvalid = (['name', 'email', 'message', 'consent'] as const).find((f) => errs[f]);
      if (firstInvalid) {
        formRef.current?.querySelector<HTMLElement>(`#hp-inq-${firstInvalid}`)?.focus();
      }
      return;
    }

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
      // 与表单同一类缺陷：成功态原本也写死 bg-white，暗色下近白文字压白底不可见。
      <div
        ref={successRef}
        tabIndex={-1}
        className="mt-8 max-w-2xl mx-auto rounded-[var(--radius-Apple-md)] bg-[var(--bg-surface)] p-[var(--space-apple-lg)] text-center"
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
  const errText = (key: string | undefined, fieldId: string) =>
    key ? (
      /* 错误文案带稳定 id，供控件的 aria-describedby 引用：
         读屏用户聚焦控件时才能听到「为什么无效」（WCAG 3.3.1 错误可感知 / 4.1.3 状态消息）。
         注意：id 只在出错时渲染，aria-describedby 也只在出错时输出，避免悬空引用。 */
      <p id={`${fieldId}-error`} className="text-xs mt-1" style={{ color: 'var(--color-error-text)' }}>{t(key)}</p>
    ) : null;

  return (
    // ⚠️ 不能用 bg-white：它是写死的白色、没有暗色变体。暗色模式下表单底仍是
    // rgb(255,255,255)，而标签文字走 --text-primary 变成 rgb(241,245,249)（近白），
    // 实测对比度仅 1.10:1，标签肉眼完全不可见（WCAG 1.4.3 严重不达标）。
    // --bg-surface 亮色=#ffffff、暗色=#0f172a，随主题翻转。
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      noValidate
      aria-busy={pending}
      className="mt-8 max-w-2xl mx-auto text-left rounded-[var(--radius-Apple-md)] bg-[var(--bg-surface)] p-[var(--space-apple-lg)]"
    >
      {/* 合规中性说明：研究/产业合作对接，非医疗咨询渠道 */}
      <p className="text-body-sm leading-[1.6] mb-5" style={{ color: 'var(--text-secondary)' }}>
        {t('pages.home.collaborate.form.note')}
      </p>

      {/* 输入框/下拉/文本域同理：原来也是写死 bg-white，而它们的文字色是 --text-primary，
          暗色下「近白文字 + 白底」，用户敲进去的内容完全看不见。统一换 --bg-surface
          （亮色=#ffffff，与改前零差异；暗色=#0f172a，文字对比度约 16:1）。 */}
      <div className="grid md:grid-cols-2 gap-4">
        <div>
          <label htmlFor="hp-inq-name" className="block text-body-sm font-medium mb-2" style={{ color: 'var(--text-primary)' }}>
            {t('pages.home.collaborate.form.nameLabel')} *
          </label>
          <input
            id="hp-inq-name" name="name" type="text" autoComplete="name"
            required
            aria-required="true"
            value={values.name} onChange={(e) => setField('name', e.target.value)}
            placeholder={t('pages.home.collaborate.form.namePlaceholder')}
            className="w-full min-h-[44px] px-3 rounded-[var(--radius-Apple-sm)] border bg-[var(--bg-surface)] text-body focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/30"
            style={inputStyle(!!fieldErrors.name)}
            aria-invalid={!!fieldErrors.name}
            aria-describedby={fieldErrors.name ? 'hp-inq-name-error' : undefined}
          />
          {errText(fieldErrors.name, 'hp-inq-name')}
        </div>
        <div>
          <label htmlFor="hp-inq-email" className="block text-body-sm font-medium mb-2" style={{ color: 'var(--text-primary)' }}>
            {t('pages.home.collaborate.form.emailLabel')} *
          </label>
          <input
            id="hp-inq-email" name="email" type="email" autoComplete="email"
            required
            aria-required="true"
            value={values.email} onChange={(e) => setField('email', e.target.value)}
            placeholder={t('pages.home.collaborate.form.emailPlaceholder')}
            className="w-full min-h-[44px] px-3 rounded-[var(--radius-Apple-sm)] border bg-[var(--bg-surface)] text-body focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/30"
            style={inputStyle(!!fieldErrors.email)}
            aria-invalid={!!fieldErrors.email}
            aria-describedby={fieldErrors.email ? 'hp-inq-email-error' : undefined}
          />
          {errText(fieldErrors.email, 'hp-inq-email')}
        </div>
      </div>

      <div className="mt-4">
        <label htmlFor="hp-inq-type" className="block text-body-sm font-medium mb-2" style={{ color: 'var(--text-primary)' }}>
          {t('pages.home.collaborate.form.inquiryTypeLabel')}
        </label>
        <select
          id="hp-inq-type" name="inquiryType"
          value={values.inquiryType} onChange={(e) => setField('inquiryType', e.target.value as InquiryType)}
          className="w-full min-h-[44px] px-3 rounded-[var(--radius-Apple-sm)] border bg-[var(--bg-surface)] text-body focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/30"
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
        <label htmlFor="hp-inq-message" className="block text-body-sm font-medium mb-2" style={{ color: 'var(--text-primary)' }}>
          {t('pages.home.collaborate.form.messageLabel')} *
        </label>
        <textarea
          id="hp-inq-message" name="message" rows={3} maxLength={4000}
          required
          aria-required="true"
          value={values.message} onChange={(e) => setField('message', e.target.value)}
          placeholder={t('pages.home.collaborate.form.messagePlaceholder')}
          className="w-full px-3 py-2 rounded-[var(--radius-Apple-sm)] border bg-[var(--bg-surface)] text-body leading-[1.6] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/30"
          style={inputStyle(!!fieldErrors.message)}
          aria-invalid={!!fieldErrors.message}
          aria-describedby={fieldErrors.message ? 'hp-inq-message-error' : undefined}
        />
        {errText(fieldErrors.message, 'hp-inq-message')}
      </div>

      <div className="mt-4">
        {/* WCAG 2.5.8（AA）：原 checkbox 仅 h-4 w-4 = 16×16px 的可点区，低于 24×24 下限，
            手机上很难点中。视觉尺寸保持不变（16px 方框是设计语言的一部分），
            只把 <label> 撑成 ≥44px 高的触控目标并把内容垂直居中：
            文字行高 1.6 × 14px ≈ 22px + 上下 py-3(12px×2) = 46px ≥ 44px。
            label 与 input 通过 htmlFor/id 关联，点击 label 任意位置都会切换勾选。 */}
        <label
          htmlFor="hp-inq-consent"
          className="flex items-center gap-2.5 py-3 cursor-pointer min-h-[44px]"
        >
          <input
            id="hp-inq-consent" name="consent" type="checkbox"
            required
            aria-required="true"
            checked={values.consent} onChange={(e) => setField('consent', e.target.checked)}
            className="h-4 w-4 shrink-0 rounded border"
            style={{ accentColor: 'var(--color-primary)' }}
            aria-invalid={!!fieldErrors.consent}
            aria-describedby={fieldErrors.consent ? 'hp-inq-consent-error' : undefined}
          />
          <span className="text-body-sm leading-[1.6]" style={{ color: 'var(--text-primary)' }}>
            {t('pages.home.collaborate.form.consent')} *
          </span>
        </label>
        {errText(fieldErrors.consent, 'hp-inq-consent')}
      </div>

      {/* 必填三项（姓名 / 邮箱 / 意向说明 / 同意）在上，机构与电话折叠进
          <details> —— 它们对「能否开始对话」不是必需，摊在外面会让表单
          看起来比实际重。summary 本身是 ≥44px 的触控目标，chevron 展开时旋转 90°。 */}
      <details className="mt-4 hp-cta-extra">
        <summary
          className="flex items-center gap-2 min-h-[44px] cursor-pointer text-body-sm font-medium select-none"
          style={{ color: 'var(--text-secondary)' }}
        >
          <ChevronRight size={16} className="hp-cta-extra__chev" aria-hidden="true" />
          {t('pages.home.collaborate.form.optionalSummary')}
        </summary>
        <div className="grid md:grid-cols-2 gap-4 pt-3">
          <div>
            <label htmlFor="hp-inq-org" className="block text-body-sm font-medium mb-2" style={{ color: 'var(--text-primary)' }}>
              {t('pages.home.collaborate.form.orgLabel')}
            </label>
            <input
              id="hp-inq-org" name="organization" type="text" autoComplete="organization"
              value={values.organization} onChange={(e) => setField('organization', e.target.value)}
              placeholder={t('pages.home.collaborate.form.orgPlaceholder')}
              className="w-full min-h-[44px] px-3 rounded-[var(--radius-Apple-sm)] border bg-[var(--bg-surface)] text-body focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/30"
              style={inputStyle(false)}
            />
          </div>
          <div>
            <label htmlFor="hp-inq-phone" className="block text-body-sm font-medium mb-2" style={{ color: 'var(--text-primary)' }}>
              {t('pages.home.collaborate.form.phoneLabel')}
            </label>
            <input
              id="hp-inq-phone" name="phone" type="tel" autoComplete="tel"
              value={values.phone} onChange={(e) => setField('phone', e.target.value)}
              placeholder={t('pages.home.collaborate.form.phonePlaceholder')}
              className="w-full min-h-[44px] px-3 rounded-[var(--radius-Apple-sm)] border bg-[var(--bg-surface)] text-body focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/30"
              style={inputStyle(false)}
            />
          </div>
        </div>
      </details>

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
