/**
 * NewsTranslationPanel — 实时多语言译文面板
 *
 * 设计要点：
 *  - **逐语言独立草稿**：切到 DE 再切回 EN，EN 未保存的输入仍在（各自持有 dirty 状态）。
 *  - **1.2s 防抖自动保存**：必填项齐全才发请求；保存期间用户又改了内容时保持 dirty，
 *    下一轮继续存，绝不用服务端快照覆盖本地（用 editVersionRef 判断）。
 *  - **乐观锁**：回传 `base_updated_at`，收到 409 EDIT_CONFLICT 就停止自动保存并提示重新加载，
 *    避免两个编辑互相把对方内容静默覆盖。
 *  - **不渲染 portal**：由父层 createPortal 到 body，这里只负责面板内容与焦点管理。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Eye,
  Loader2,
  Pencil,
  RefreshCw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import type { i18n as I18nInstance } from 'i18next';
import {
  deleteTranslation,
  listTranslations,
  publishTranslation,
  upsertTranslation,
  type ArticleTranslation,
} from '@/api/newsAdmin';
import type { NewsGeo } from '@/api/news';
import i18n, { ensureLanguage } from '@/i18n';
import MarkdownRenderer from '@/components/ai/features/components/pro/MarkdownRenderer';
import '@/styles/components/news-translation-panel.css';
// 预览必须与公开详情页长得一模一样，所以复用同一份样式与同一批渲染组件
import '@/styles/components/news.css';
import { NewsFaq, NewsGeoSummary, NewsSources } from '@/pages/news/components/NewsGeoBlocks';
import NewsGeoPanel from './NewsGeoPanel';
import NewsMarkdownEditor from './NewsMarkdownEditor';
import {
  TRANSLATION_LOCALES,
  copySourceIntoDraft,
  emptyTranslationForm,
  isTranslationFormEqual,
  toTranslationPayload,
  translationCompleteness,
  translationMissingFields,
  translationToForm,
  type TranslationFormState,
  type TranslationLocale,
  type TranslationSource,
} from './newsTranslation';

export interface NewsTranslationPanelProps {
  articleId: number;
  articleStatus: string;
  canPublish: boolean;
  canDelete: boolean;
  source: TranslationSource;
  translations: ArticleTranslation[];
  onSaved: (saved: ArticleTranslation) => void;
  onPublished: (saved: ArticleTranslation) => void;
  onDeleted: (locale: string) => void;
  onClose: () => void;
  onUploadImage: (file: File) => Promise<string>;
}

/**
 * 预览用 i18n 实例：公开页的 GEO 块文案来自站点语言包，
 * 若沿用后台界面语言，英文预览里会出现「AI 摘要」这种中文标签，就不是「所见即读者所见」了。
 * 按语言缓存一份 clone（最多 en/de 两个），避免每次渲染都克隆。
 */
const previewI18nCache = new Map<string, I18nInstance>();

interface DraftState {
  form: TranslationFormState;
  dirty: boolean;
  saving: boolean;
  savedAt: string | null;
  error: string | null;
  conflict: boolean;
}

const AUTOSAVE_DELAY = 1200;

function nowLabel(): string {
  return new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function draftFrom(
  locale: TranslationLocale,
  translations: ArticleTranslation[],
  baseSlug: string,
): DraftState {
  const existing = translations.find((item) => item.locale === locale);
  return {
    form: existing ? translationToForm(existing) : emptyTranslationForm(locale, baseSlug),
    dirty: false,
    saving: false,
    savedAt: null,
    error: null,
    conflict: false,
  };
}

function errorCodeOf(error: unknown): string | null {
  const code = (error as { response?: { data?: { detail?: { error_code?: string } } } })?.response
    ?.data?.detail?.error_code;
  return typeof code === 'string' ? code : null;
}

function errorMessageOf(error: unknown, fallback: string): string {
  const message = (error as { response?: { data?: { detail?: { message?: string } } } })?.response
    ?.data?.detail?.message;
  return typeof message === 'string' && message.trim() ? message : fallback;
}

export default function NewsTranslationPanel({
  articleId,
  articleStatus,
  canPublish,
  canDelete,
  source,
  translations,
  onSaved,
  onPublished,
  onDeleted,
  onClose,
  onUploadImage,
}: NewsTranslationPanelProps): ReactElement {
  const { t } = useTranslation();
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  /** 编辑版本号：保存期间若用户继续输入，返回值就不能覆盖本地 */
  const editVersionRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const aliveRef = useRef(true);

  const initialLocale: TranslationLocale = (() => {
    const hasEn = translations.some((item) => item.locale === 'en');
    const hasDe = translations.some((item) => item.locale === 'de');
    return !hasEn && hasDe ? 'de' : 'en';
  })();

  const [locale, setLocale] = useState<TranslationLocale>(initialLocale);
  const [drafts, setDrafts] = useState<Record<TranslationLocale, DraftState>>(() => ({
    en: draftFrom('en', translations, source.slug),
    de: draftFrom('de', translations, source.slug),
  }));
  const [copied, setCopied] = useState(false);
  /** 预览开关：编辑态 / 读者视角 */
  const [showPreview, setShowPreview] = useState(false);
  const [previewI18n, setPreviewI18n] = useState<I18nInstance | null>(null);
  const [busy, setBusy] = useState<'publish' | 'delete' | 'reload' | null>(null);

  useEffect(() => {
    if (!showPreview) return;
    const cached = previewI18nCache.get(locale);
    if (cached) {
      setPreviewI18n(cached);
      return;
    }
    let cancelled = false;
    void ensureLanguage(locale).then(() => {
      if (cancelled) return;
      const instance = i18n.cloneInstance({ lng: locale });
      previewI18nCache.set(locale, instance);
      setPreviewI18n(instance);
    });
    return () => {
      cancelled = true;
    };
  }, [showPreview, locale]);

  const draft = drafts[locale];
  const form = draft.form;

  /* 焦点管理：打开时聚焦关闭按钮，卸载时把焦点还给触发元素 */
  useEffect(() => {
    restoreFocusRef.current = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();
    aliveRef.current = true;
  return () => {
      aliveRef.current = false;
      restoreFocusRef.current?.focus?.();
    };
  }, []);

  const patchForm = useCallback(
    (updater: (previous: TranslationFormState) => TranslationFormState) => {
      editVersionRef.current += 1;
      setDrafts((previous) => {
        const current = previous[locale];
        return {
          ...previous,
          [locale]: {
            ...current,
            form: updater(current.form),
            dirty: true,
            error: null,
          },
        };
      });
    },
    [locale],
  );

  /* 服务端数据刷新：只在草稿不 dirty 时同步，dirty 绝不覆盖 */
  useEffect(() => {
    setDrafts((previous) => {
      let changed = false;
      const next = { ...previous };
      for (const code of TRANSLATION_LOCALES) {
        const current = previous[code];
        if (current.dirty || current.saving) continue;
        const existing = translations.find((item) => item.locale === code);
        const incoming = existing
          ? translationToForm(existing)
          : emptyTranslationForm(code, source.slug);
        if (!isTranslationFormEqual(current.form, incoming)) {
          next[code] = { ...current, form: incoming };
          changed = true;
        }
      }
      return changed ? next : previous;
    });
  }, [translations, source.slug]);

  /* ── 自动保存 ─────────────────────────────────────────────── */

  const persist = useCallback(
    async (code: TranslationLocale, version: number) => {
      const current = drafts[code];
      if (!current) return;
      const { form: snapshot } = current;
      if (translationMissingFields(snapshot).length > 0) return;

      setDrafts((previous) => ({
        ...previous,
        [code]: { ...previous[code], saving: true, error: null },
      }));

      try {
        const saved = await upsertTranslation(articleId, code, toTranslationPayload(snapshot));
        if (!aliveRef.current) return;
        onSaved(saved);
        setDrafts((previous) => {
          const target = previous[code];
          const stale = editVersionRef.current !== version;
          return {
            ...previous,
            [code]: {
              ...target,
              // 保存期间有新输入：保留本地内容与 dirty，只更新乐观锁基准
              form: stale
                ? { ...target.form, base_updated_at: saved.updated_at ?? null }
                : { ...translationToForm(saved), locale: code },
              dirty: stale,
              saving: false,
              savedAt: nowLabel(),
              error: null,
              conflict: false,
            },
          };
        });
      } catch (error) {
        if (!aliveRef.current) return;
        const conflict = errorCodeOf(error) === 'EDIT_CONFLICT';
        setDrafts((previous) => ({
          ...previous,
          [code]: {
            ...previous[code],
            saving: false,
            conflict,
            error: conflict
              ? t('pages.newsAdmin.translations.conflict')
              : errorMessageOf(error, t('pages.newsAdmin.translations.autoSaveError')),
          },
        }));
      }
    },
    [articleId, drafts, onSaved, t],
  );

  const activeDraft = drafts[locale];
  const activeMissing = translationMissingFields(activeDraft.form);

  useEffect(() => {
    if (!activeDraft.dirty || activeDraft.saving || activeDraft.conflict) return;
    if (activeMissing.length > 0) return;
    const version = editVersionRef.current;
    const code = locale;
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void persist(code, version);
    }, AUTOSAVE_DELAY);
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
    // persist 依赖 drafts，故用 activeDraft 的关键字段驱动，避免无限循环
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeDraft.dirty,
    activeDraft.saving,
    activeDraft.conflict,
    activeDraft.form,
    activeMissing.length,
    locale,
  ]);

  const saveNow = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    void persist(locale, editVersionRef.current);
  };

  /* ── 切换语言 / 关闭 ─────────────────────────────────────── */

  const switchLocale = (next: TranslationLocale) => {
    if (next === locale) return;
    if (drafts[locale].dirty) {
      const ok = window.confirm(t('pages.newsAdmin.translations.switchLocaleDirty'));
      if (!ok) return;
    }
    setCopied(false);
    setLocale(next);
  };

  const requestClose = () => {
    if (drafts[locale].dirty) {
      const ok = window.confirm(t('pages.newsAdmin.translations.closeDirty'));
      if (!ok) return;
    }
    onClose();
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Tab') return;
    const node = panelRef.current;
    if (!node) return;
    const focusables = node.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    } else if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    }
  };

  /* ── 同步 / 发布 / 删除 ──────────────────────────────────── */

  const handleCopySource = () => {
    patchForm((previous) => copySourceIntoDraft(previous, source));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const canPublishNow =
    canPublish &&
    !draft.conflict &&
    activeMissing.length === 0 &&
    (articleStatus === 'published' || articleStatus === 'archived');

  const handlePublish = async () => {
    if (!canPublishNow || busy) return;
    if (!window.confirm(t('pages.newsAdmin.translations.publishConfirm'))) return;
    setBusy('publish');
    try {
      // 先落盘再发布，避免发布的是旧内容
      if (draft.dirty && activeMissing.length === 0) {
        const saved = await upsertTranslation(articleId, locale, toTranslationPayload(form));
        onSaved(saved);
      }
      const published = await publishTranslation(articleId, locale);
      onPublished(published);
      setDrafts((previous) => ({
        ...previous,
        [locale]: {
          form: { ...translationToForm(published), locale },
          dirty: false,
          saving: false,
          savedAt: nowLabel(),
          error: null,
          conflict: false,
        },
      }));
    } catch (error) {
      setDrafts((previous) => ({
        ...previous,
        [locale]: {
          ...previous[locale],
          error: errorMessageOf(error, t('pages.newsAdmin.translations.publishError')),
        },
      }));
    } finally {
      setBusy(null);
    }
  };

  const handleDelete = async () => {
    if (!canDelete || busy) return;
    if (!window.confirm(t('pages.newsAdmin.translations.deleteConfirm'))) return;
    setBusy('delete');
    try {
      await deleteTranslation(articleId, locale);
      onDeleted(locale);
      setDrafts((previous) => ({
        ...previous,
        [locale]: {
          form: emptyTranslationForm(locale, source.slug),
          dirty: false,
          saving: false,
          savedAt: null,
          error: null,
          conflict: false,
        },
      }));
    } catch (error) {
      setDrafts((previous) => ({
        ...previous,
        [locale]: {
          ...previous[locale],
          error: errorMessageOf(error, t('pages.newsAdmin.translations.saveError')),
        },
      }));
    } finally {
      setBusy(null);
    }
  };

  const handleReload = async () => {
    setBusy('reload');
    try {
      const items = await listTranslations(articleId);
      const existing = items.find((item) => item.locale === locale);
      setDrafts((previous) => ({
        ...previous,
        [locale]: {
          form: existing ? translationToForm(existing) : emptyTranslationForm(locale, source.slug),
          dirty: false,
          saving: false,
          savedAt: null,
          error: null,
          conflict: false,
        },
      }));
      editVersionRef.current += 1;
    } catch (error) {
      setDrafts((previous) => ({
        ...previous,
        [locale]: {
          ...previous[locale],
          error: errorMessageOf(error, t('pages.newsAdmin.loadError')),
        },
      }));
    } finally {
      setBusy(null);
    }
  };

  /* ── 展示派生值 ──────────────────────────────────────────── */

  const percent = translationCompleteness(form);
  const missingLabels = activeMissing
    .map((field) => t(`pages.newsAdmin.translations.fields.${field}`))
    .join(' / ');

  const statusText = draft.conflict
    ? t('pages.newsAdmin.translations.conflict')
    : draft.saving
      ? t('pages.newsAdmin.translations.autosaving')
      : draft.dirty
        ? t('pages.newsAdmin.translations.dirty')
        : draft.savedAt
          ? t('pages.newsAdmin.translations.savedAt', { time: draft.savedAt })
          : t('pages.newsAdmin.translations.autosaveOn');

  const publishedOf = (code: TranslationLocale) =>
    translations.find((item) => item.locale === code)?.is_published ?? false;

    const previewGeo: NewsGeo | null = useMemo(() => {
    const geo = form.geo;
    const hasAny =
      Boolean(geo.geo_answer.trim()) ||
      geo.geo_takeaways.some((item) => item.trim()) ||
      geo.geo_faq.some((item) => item.question.trim() && item.answer.trim()) ||
      geo.geo_citations.some((item) => item.title.trim() && item.url.trim());
    if (!hasAny) return null;
    return {
      answer: geo.geo_answer.trim() || null,
      takeaways: geo.geo_takeaways.map((item) => item.trim()).filter(Boolean),
      faq: geo.geo_faq
        .filter((item) => item.question.trim() && item.answer.trim())
        .map((item) => ({ question: item.question.trim(), answer: item.answer.trim() })),
      citations: geo.geo_citations
        .filter((item) => item.title.trim() && item.url.trim())
        .map((item) => ({
          title: item.title.trim(),
          url: item.url.trim(),
          publisher: item.publisher?.trim() || null,
        })),
      entities: geo.geo_entities.map((item) => item.trim()).filter(Boolean),
    };
  }, [form.geo]);

  return (
    <aside
      ref={panelRef}
      className="news-admin-panel news-translation-panel"
      role="dialog"
      aria-modal="true"
      aria-label={t('pages.newsAdmin.translations.title')}
      onKeyDown={onKeyDown}
    >
      <header className="ntp-header">
        <div className="ntp-header__text">
          <h2 className="ntp-title">{t('pages.newsAdmin.translations.title')}</h2>
          <p className="ntp-lede">{t('pages.newsAdmin.translations.lede')}</p>
        </div>
        {/* 编辑 / 预览：预览用的是公开详情页那套渲染器，所见即读者所见 */}
        <div className="ntp-viewswitch" role="group" aria-label={t('pages.newsAdmin.translations.preview')}>
          <button
            type="button"
            className={`ntp-viewswitch__btn${showPreview ? '' : ' ntp-viewswitch__btn--active'}`}
            aria-pressed={!showPreview}
            onClick={() => setShowPreview(false)}
          >
            <Pencil size={14} aria-hidden="true" />
            <span>{t('pages.newsAdmin.translations.editTab')}</span>
          </button>
          <button
            type="button"
            className={`ntp-viewswitch__btn${showPreview ? ' ntp-viewswitch__btn--active' : ''}`}
            aria-pressed={showPreview}
            onClick={() => setShowPreview(true)}
          >
            <Eye size={14} aria-hidden="true" />
            <span>{t('pages.newsAdmin.translations.preview')}</span>
          </button>
        </div>
        <button
          ref={closeButtonRef}
          type="button"
          className="ntp-icon-btn"
          aria-label={t('pages.newsAdmin.translations.close')}
          title={t('pages.newsAdmin.translations.close')}
          onClick={requestClose}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </header>

      <div className="ntp-tabs" role="tablist" aria-label={t('pages.newsAdmin.translations.title')}>
        {TRANSLATION_LOCALES.map((code) => {
          const active = code === locale;
          const state = drafts[code];
          return (
            <button
              key={code}
              type="button"
              role="tab"
              id={`ntp-tab-${code}`}
              aria-selected={active}
              aria-controls={`ntp-panel-${code}`}
              className={`ntp-tab${active ? ' ntp-tab--active' : ''}`}
              onClick={() => switchLocale(code)}
            >
              <span className="ntp-tab__label">
                {code === 'en'
                  ? t('pages.newsAdmin.translations.localeEn')
                  : t('pages.newsAdmin.translations.localeDe')}
              </span>
              <span className="ntp-tab__badges">
                {publishedOf(code) ? (
                  <span className="ntp-badge ntp-badge--live">
                    {t('pages.newsAdmin.translations.published')}
                  </span>
                ) : (
                  <span className="ntp-badge">{t('pages.newsAdmin.translations.unpublished')}</span>
                )}
                {state.dirty && (
                  <span className="ntp-badge ntp-badge--warn">
                    {t('pages.newsAdmin.translations.dirty')}
                  </span>
                )}
                {state.conflict && (
                  <span className="ntp-badge ntp-badge--error">
                    {t('pages.newsAdmin.translations.conflict')}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>

      <div
        className="ntp-status"
        aria-live="polite"
        data-state={
          draft.conflict ? 'conflict' : draft.saving ? 'saving' : draft.dirty ? 'dirty' : 'clean'
        }
      >
        {draft.conflict ? (
          <AlertTriangle size={14} aria-hidden="true" />
        ) : draft.saving ? (
          <Loader2 size={14} className="ntp-spin" aria-hidden="true" />
        ) : (
          <CheckCircle2 size={14} aria-hidden="true" />
        )}
        <span>{statusText}</span>
        <span className="ntp-status__live">{t('pages.newsAdmin.translations.live')}</span>
      </div>

      <div className="ntp-progress">
        <div
          className="ntp-progress__bar"
          role="progressbar"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={t('pages.newsAdmin.translations.completeness', { percent })}
        >
          <span className="ntp-progress__fill" style={{ width: `${percent}%` }} />
        </div>
        <span className="ntp-progress__text">
          {t('pages.newsAdmin.translations.completeness', { percent })}
        </span>
      </div>

      {missingLabels ? (
        <p className="ntp-missing">
          {t('pages.newsAdmin.translations.missingFields', { fields: missingLabels })}
        </p>
      ) : canPublishNow ? (
        <p className="ntp-ready">{t('pages.newsAdmin.translations.ready')}</p>
      ) : (
        // 字段齐全但稿件本身还没发布：文案必须说清楚，不能显示「可以发布」再给个禁用按钮
        <p className="ntp-missing">{t('pages.newsAdmin.translations.notReady')}</p>
      )}

      {draft.error && (
        <div className="ntp-error" role="alert">
          <AlertTriangle size={14} aria-hidden="true" />
          <span>{draft.error}</span>
          {draft.conflict && (
            <button
              type="button"
              className="ntp-btn ntp-btn--ghost"
              onClick={() => void handleReload()}
              disabled={busy === 'reload'}
            >
              <RefreshCw size={13} aria-hidden="true" />
              {t('pages.newsAdmin.translations.reload')}
            </button>
          )}
        </div>
      )}

      {!showPreview && (
        <div className="ntp-body" role="tabpanel" id={`ntp-panel-${locale}`} aria-labelledby={`ntp-tab-${locale}`}>
          <section className="ntp-source" aria-label={t('pages.newsAdmin.translations.sourceLabel')}>
            <h3 className="ntp-section-title">{t('pages.newsAdmin.translations.sourceLabel')}</h3>
            <p className="ntp-source__title">{source.title || '—'}</p>
            {source.subtitle && <p className="ntp-source__subtitle">{source.subtitle}</p>}
            {source.summary && <p className="ntp-source__summary">{source.summary}</p>}
            <details className="ntp-source__body">
              <summary>{t('pages.newsAdmin.translations.body')}</summary>
              <pre>{source.content_markdown || '—'}</pre>
            </details>
          </section>

          <section className="ntp-target" aria-label={t('pages.newsAdmin.translations.targetLabel')}>
            <h3 className="ntp-section-title">{t('pages.newsAdmin.translations.targetLabel')}</h3>

            <div className="ntp-row">
              <div className="ntp-field">
                <label htmlFor={`ntp-slug-${locale}`}>{t('pages.newsAdmin.translations.slug')}</label>
                <input
                  id={`ntp-slug-${locale}`}
                  type="text"
                  value={form.slug}
                  disabled={draft.conflict}
                  onChange={(event) =>
                    patchForm((previous) => ({ ...previous, slug: event.target.value }))
                  }
                />
              </div>
              <div className="ntp-field">
                <label htmlFor={`ntp-title-${locale}`}>
                  {t('pages.newsAdmin.translations.fields.title')}
                </label>
                <input
                  id={`ntp-title-${locale}`}
                  type="text"
                  value={form.title}
                  disabled={draft.conflict}
                  onChange={(event) =>
                    patchForm((previous) => ({ ...previous, title: event.target.value }))
                  }
                />
              </div>
            </div>

            <div className="ntp-field">
              <label htmlFor={`ntp-subtitle-${locale}`}>
                {t('pages.newsAdmin.translations.subtitle')}
              </label>
              <input
                id={`ntp-subtitle-${locale}`}
                type="text"
                value={form.subtitle}
                disabled={draft.conflict}
                onChange={(event) =>
                  patchForm((previous) => ({ ...previous, subtitle: event.target.value }))
                }
              />
            </div>

            <div className="ntp-field">
              <label htmlFor={`ntp-summary-${locale}`}>
                {t('pages.newsAdmin.translations.summary')}
              </label>
              <textarea
                id={`ntp-summary-${locale}`}
                rows={3}
                value={form.summary}
                disabled={draft.conflict}
                onChange={(event) =>
                  patchForm((previous) => ({ ...previous, summary: event.target.value }))
                }
              />
            </div>

            <div className="ntp-row">
              <div className="ntp-field">
                <label htmlFor={`ntp-seo-title-${locale}`}>
                  {t('pages.newsAdmin.editor.seoTitle')}
                </label>
                <input
                  id={`ntp-seo-title-${locale}`}
                  type="text"
                  value={form.seo_title}
                  disabled={draft.conflict}
                  onChange={(event) =>
                    patchForm((previous) => ({ ...previous, seo_title: event.target.value }))
                  }
                />
              </div>
              <div className="ntp-field">
                <label htmlFor={`ntp-seo-desc-${locale}`}>
                  {t('pages.newsAdmin.editor.seoDescription')}
                </label>
                <input
                  id={`ntp-seo-desc-${locale}`}
                  type="text"
                  value={form.seo_description}
                  disabled={draft.conflict}
                  onChange={(event) =>
                    patchForm((previous) => ({ ...previous, seo_description: event.target.value }))
                  }
                />
              </div>
            </div>

            <div className="ntp-field">
              <span className="ntp-label">{t('pages.newsAdmin.translations.body')}</span>
              <NewsMarkdownEditor
                id={`translation-body-${locale}`}
                value={form.content_markdown}
                minRows={12}
                disabled={draft.conflict}
                onChange={(next) =>
                  patchForm((previous) => ({ ...previous, content_markdown: next }))
                }
                onSave={saveNow}
                onUploadImage={onUploadImage}
                ariaLabel={`${t('pages.newsAdmin.translations.body')} · ${t(
                  `pages.newsAdmin.translations.locale${locale === 'en' ? 'En' : 'De'}`,
                )}`}
              />
            </div>

            <div className="ntp-geo">
              <h4 className="ntp-subsection-title">{t('pages.newsAdmin.translations.geo')}</h4>
              <NewsGeoPanel
                compact
                idPrefix={`tgeo-${locale}`}
                value={form.geo}
                disabled={draft.conflict}
                source={{
                  title: form.title,
                  summary: form.summary,
                  content_markdown: form.content_markdown,
                }}
                onChange={(next) => patchForm((previous) => ({ ...previous, geo: next }))}
              />
            </div>
          </section>
        </div>
      )}

      {showPreview && (
        <div
          className="ntp-preview"
          role="region"
          aria-label={t('pages.newsAdmin.translations.preview')}
        >
          <div className="ntp-preview__head">
            <span className="ntp-preview__locale">
              {locale === 'en'
                ? t('pages.newsAdmin.translations.localeEn')
                : t('pages.newsAdmin.translations.localeDe')}
            </span>
            <span className="ntp-preview__note">
              {t('pages.newsAdmin.translations.previewNote')}
            </span>
          </div>
          {/* 用目标语言的 i18n 实例渲染，标签才会跟着译文语言走 */}
          <I18nextProvider i18n={previewI18n ?? i18n}>
            <article className="ntp-preview__article">
            {form.title.trim() ? (
              <h1 className="ntp-preview__title">{form.title}</h1>
            ) : (
              <h1 className="ntp-preview__title ntp-preview__title--empty">
                {t('pages.newsAdmin.translations.previewTitleEmpty')}
              </h1>
            )}
            {form.subtitle.trim() && (
              <p className="ntp-preview__subtitle">{form.subtitle}</p>
            )}
            {form.summary.trim() && <p className="ntp-preview__summary">{form.summary}</p>}
            {form.content_markdown.trim() ? (
              <div className="ntp-preview__body">
                <MarkdownRenderer content={form.content_markdown} showToc={false} />
              </div>
            ) : (
              <p className="ntp-preview__empty">
                {t('pages.newsAdmin.translations.previewEmpty')}
              </p>
            )}
            {previewGeo && <NewsGeoSummary geo={previewGeo} />}
            {previewGeo && <NewsFaq faq={previewGeo.faq} />}
            {previewGeo && <NewsSources citations={previewGeo.citations} />}
            </article>
          </I18nextProvider>
        </div>
      )}

      <footer className="ntp-footer">
        <div className="ntp-footer__left">
          <button type="button" className="ntp-btn ntp-btn--ghost" onClick={handleCopySource}>
            <Copy size={14} aria-hidden="true" />
            {t('pages.newsAdmin.translations.copySource')}
          </button>
          {copied && (
            <span className="ntp-copied" role="status">
              {t('pages.newsAdmin.translations.copied')}
            </span>
          )}
          <span className="ntp-hint">{t('pages.newsAdmin.translations.publishHint')}</span>
        </div>
        <div className="ntp-footer__right">
          {canDelete && (
            <button
              type="button"
              className="ntp-btn ntp-btn--danger"
              onClick={() => void handleDelete()}
              disabled={busy !== null}
            >
              <Trash2 size={14} aria-hidden="true" />
              {t('pages.newsAdmin.translations.delete')}
            </button>
          )}
          <button
            type="button"
            className="ntp-btn"
            onClick={saveNow}
            disabled={draft.saving || draft.conflict || activeMissing.length > 0}
          >
            {draft.saving ? (
              <Loader2 size={14} className="ntp-spin" aria-hidden="true" />
            ) : (
              <CheckCircle2 size={14} aria-hidden="true" />
            )}
            {t('pages.newsAdmin.translations.saveNow')}
          </button>
          <button
            type="button"
            className="ntp-btn ntp-btn--primary"
            onClick={() => void handlePublish()}
            disabled={!canPublishNow || busy !== null}
            title={
              canPublishNow
                ? t('pages.newsAdmin.translations.publish')
                : t('pages.newsAdmin.translations.notReady')
            }
          >
            {busy === 'publish' ? (
              <Loader2 size={14} className="ntp-spin" aria-hidden="true" />
            ) : (
              <Send size={14} aria-hidden="true" />
            )}
            {t('pages.newsAdmin.translations.publish')}
          </button>
        </div>
      </footer>
    </aside>
  );
}
