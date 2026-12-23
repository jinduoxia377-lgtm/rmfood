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
 *  - **机器翻译（v1.3）**：一键 LLM 生成 en/de 草稿，落库即标记「机器翻译待审」；
 *    待审稿发布按钮禁用，审核人点「标记为已校订」后才可发布（与后端 409 对齐）。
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
  ShieldCheck,
  Sparkles,
  TriangleAlert,
  Trash2,
  X,
} from 'lucide-react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import type { i18n as I18nInstance } from 'i18next';
import {
  deleteTranslation,
  listTranslations,
  machineTranslateTranslation,
  publishTranslation,
  reviewTranslation,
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
  EMPTY_MT_INFO,
  TRANSLATION_LOCALES,
  copySourceIntoDraft,
  emptyTranslationForm,
  formatMtTime,
  isMtInfoEqual,
  isMtPending,
  isMtUnavailableCode,
  mtReplacesHumanDraft,
  isTranslationFormEqual,
  mtBlocksPublish,
  mtInfoFrom,
  mtNeedsOverwriteConfirm,
  toTranslationPayload,
  translationCompleteness,
  translationMissingFields,
  translationToForm,
  type MtInfo,
  type TranslationFormState,
  type TranslationLocale,
  type TranslationSource,
} from './newsTranslation';

export interface NewsTranslationPanelProps {
  articleId: number;
  articleStatus: string;
  /** 父层译文列表仍在加载：此时面板里的 MT / 草稿状态都是空值，不能据此发起操作 */
  loading: boolean;
  canPublish: boolean;
  canDelete: boolean;
  /** 可触发机器翻译（需要 news:update） */
  canTranslate: boolean;
  /** 可确认人工校订（需要 news:review） */
  canReview: boolean;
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
  /** 值本身不合法（如 slug 超长）：重试多少次都一样，等用户改完再自动保存 */
  retryBlocked: boolean;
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
    retryBlocked: false,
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
  loading,
  canPublish,
  canDelete,
  canTranslate,
  canReview,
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
  /**
   * 机器翻译状态按语言各存一份：服务端是唯一真相，但面板不能等父层刷新才更新，
   * 否则「点完自动翻译 → 徽章不变 → 还能点发布」的错觉会被做出来。
   */
  const [mtInfo, setMtInfo] = useState<Record<TranslationLocale, MtInfo>>(() => ({
    en: mtInfoFrom(translations.find((item) => item.locale === 'en')),
    de: mtInfoFrom(translations.find((item) => item.locale === 'de')),
  }));
  const [mtBusy, setMtBusy] = useState(false);
  /** 机器翻译结果提示（含模型与耗时），一次性展示 */
  const [mtNotice, setMtNotice] = useState<string | null>(null);
  /** 机器翻译能力不可用（凭证失效 / 未配置）：不是本稿的问题，重试没用，直接挡住入口 */
  const [mtBlocked, setMtBlocked] = useState<{ code: string; message: string } | null>(null);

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
            retryBlocked: false,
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
    // MT 状态是纯服务端派生值：面板打开时 translations 往往还没到（父层先开面板再拉列表），
    // 只在挂载时 seed 会读到空数组 —— 结果是「已校订」的稿被当成新稿，点自动翻译被后端 409 打回。
    setMtInfo((previous) => {
      const next: Record<TranslationLocale, MtInfo> = {
        en: mtInfoFrom(translations.find((item) => item.locale === 'en')),
        de: mtInfoFrom(translations.find((item) => item.locale === 'de')),
      };
      // 父层在 translations 为 null 时传的是新建的 []，依赖每次渲染都变；
      // 返回 previous 才能避免「setState → 重渲染 → 再 setState」的死循环
      return isMtInfoEqual(previous.en, next.en) && isMtInfoEqual(previous.de, next.de)
        ? previous
        : next;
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
              retryBlocked: false,
            },
          };
        });
      } catch (error) {
        if (!aliveRef.current) return;
        const errCode = errorCodeOf(error);
        const conflict = errCode === 'EDIT_CONFLICT';
        // INVALID_SLUG 是内容问题：继续每 1.2s 重试只会刷屏 400
        const retryBlocked = errCode === 'INVALID_SLUG';
        setDrafts((previous) => ({
          ...previous,
          [code]: {
            ...previous[code],
            saving: false,
            conflict,
            retryBlocked,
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
    if (activeDraft.retryBlocked) return;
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

  /** 当前语言的机器翻译状态 */
  const activeMt = mtInfo[locale];
  /** 该语言已有落库的人工译文内容（机翻会把它顶掉，而译文没有版本历史） */
  const existingRow = translations.find((item) => item.locale === locale);
  const humanDraftAtRisk =
    Boolean(existingRow) &&
    Boolean((existingRow?.title ?? '').trim() || (existingRow?.content_markdown ?? '').trim());
  const mtPending = mtBlocksPublish(activeMt);

  const canPublishNow =
    canPublish &&
    !loading &&
    !draft.conflict &&
    // 机器稿未经人工校订不得发布（后端同样 409，这里先挡住，别让用户白点）
    !mtPending &&
    activeMissing.length === 0 &&
    (articleStatus === 'published' || articleStatus === 'archived');

  /** 一键机器翻译：生成 → 落库（待审）→ 覆盖当前草稿 */
  const handleMachineTranslate = async () => {
    // 列表没到就点：本地 mtInfo 还是空值，会把「已校订」的稿当成新稿（后端 409）
    if (loading || mtBusy || busy !== null) return;
    // 覆盖已校订的稿，或丢弃用户未保存的本地修改 —— 都要先问一句
    const overwrite = mtNeedsOverwriteConfirm(activeMt);
    if (overwrite && !window.confirm(t('pages.newsAdmin.translations.mtOverwriteConfirm'))) {
      return;
    }
    if (
      mtReplacesHumanDraft(activeMt, humanDraftAtRisk) &&
      !window.confirm(t('pages.newsAdmin.translations.mtReplaceConfirm'))
    ) {
      return;
    }
    if (draft.dirty && !window.confirm(t('pages.newsAdmin.translations.mtDirtyConfirm'))) {
      return;
    }
    setMtBusy(true);
    setMtNotice(null);
    try {
      const { translation, meta } = await machineTranslateTranslation(articleId, locale, overwrite);
      setMtBlocked(null);
      onSaved(translation);
      setMtInfo((previous) => ({ ...previous, [locale]: mtInfoFrom(translation) }));
      setDrafts((previous) => ({
        ...previous,
        [locale]: {
          form: { ...translationToForm(translation), locale },
          dirty: false,
          saving: false,
          savedAt: nowLabel(),
          error: null,
          conflict: false,
        },
      }));
      editVersionRef.current += 1;
      setMtNotice(
        t('pages.newsAdmin.translations.mtDone', {
          model: meta.mt_model || 'LLM',
          ms: meta.elapsed_ms,
        }),
      );
    } catch (error) {
      const code = errorCodeOf(error);
      const message = errorMessageOf(error, t('pages.newsAdmin.translations.mtError'));
      // 凭证失效 / 未配置模型：重试一万次也没用，必须让用户知道该找谁改 Key。
      // 这种情况由常驻横幅统一说明，行内错误就不再重复一遍（两段同样的长文案很吵）。
      const blocked = isMtUnavailableCode(code);
      if (blocked) {
        setMtBlocked({ code: code ?? 'MT_UNAVAILABLE', message });
      }
      setDrafts((previous) => ({
        ...previous,
        [locale]: {
          ...previous[locale],
          error: blocked ? null : message,
        },
      }));
    } finally {
      setMtBusy(false);
    }
  };

  /** 人工校订确认：通过后机器稿才允许发布 */
  const handleReview = async () => {
    if (!canReview || busy !== null) return;
    try {
      const reviewed = await reviewTranslation(articleId, locale);
      onSaved(reviewed);
      setMtInfo((previous) => ({ ...previous, [locale]: mtInfoFrom(reviewed) }));
      setDrafts((previous) => ({
        ...previous,
        [locale]: {
          ...previous[locale],
          // 校订会 commit 一次 → 后端 updated_at 变了。不刷新乐观锁基准的话，
          // 校订后第一次自动保存会带着旧时间戳提交，必然 409 EDIT_CONFLICT。
          form: { ...previous[locale].form, base_updated_at: reviewed.updated_at },
        },
      }));
      setMtNotice(t('pages.newsAdmin.translations.mtReviewed'));
    } catch (error) {
      setDrafts((previous) => ({
        ...previous,
        [locale]: {
          ...previous[locale],
          error: errorMessageOf(error, t('pages.newsAdmin.translations.mtError')),
        },
      }));
    }
  };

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
      setMtInfo((previous) => ({ ...previous, [locale]: EMPTY_MT_INFO }));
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
      setMtInfo((previous) => ({ ...previous, [locale]: mtInfoFrom(existing) }));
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
                {mtInfo[code].status === 'pending_review' && (
                  <span className="ntp-badge ntp-badge--mt">
                    {t('pages.newsAdmin.translations.mtBadgePending')}
                  </span>
                )}
                {mtInfo[code].status === 'reviewed' && (
                  <span className="ntp-badge ntp-badge--mt-done">
                    {t('pages.newsAdmin.translations.mtBadgeReviewed')}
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

      {mtBlocked && (
        <div className="ntp-mt-blocked" role="alert">
          <TriangleAlert size={14} className="ntp-mt-blocked__icon" aria-hidden="true" />
          <div className="ntp-mt-blocked__body">
            <strong className="ntp-mt-blocked__title">
              {t('pages.newsAdmin.translations.mtUnavailableTitle')}
            </strong>
            <span className="ntp-mt-blocked__detail">{mtBlocked.message}</span>
            <span className="ntp-mt-blocked__hint">
              {t('pages.newsAdmin.translations.mtUnavailableHint')}
            </span>
          </div>
        </div>
      )}

      {activeMt.status && (
        <div
          className={`ntp-mt ntp-mt--${activeMt.status}`}
          role="note"
          aria-label={t(
            activeMt.status === 'pending_review'
              ? 'pages.newsAdmin.translations.mtBadgePending'
              : 'pages.newsAdmin.translations.mtBadgeReviewed',
          )}
        >
          <Sparkles size={14} className="ntp-mt__icon" aria-hidden="true" />
          <div className="ntp-mt__body">
            <strong className="ntp-mt__title">
              {activeMt.status === 'pending_review'
                ? t('pages.newsAdmin.translations.mtNoticeTitlePending')
                : t('pages.newsAdmin.translations.mtNoticeTitleReviewed')}
            </strong>
            <span className="ntp-mt__meta">
              {t('pages.newsAdmin.translations.mtNoticeBody', {
                model: activeMt.model ?? 'LLM',
                time: formatMtTime(activeMt.generatedAt),
              })}
              {activeMt.reviewedAt
                ? ` · ${t('pages.newsAdmin.translations.mtReviewedAt', {
                    time: formatMtTime(activeMt.reviewedAt),
                  })}`
                : ''}
            </span>
          </div>
          {isMtPending(activeMt) &&
            (canReview ? (
              <button
                type="button"
                className="ntp-btn ntp-btn--ghost ntp-mt__action"
                onClick={() => void handleReview()}
                disabled={busy !== null || mtBusy}
              >
                <ShieldCheck size={13} aria-hidden="true" />
                {t('pages.newsAdmin.translations.mtReview')}
              </button>
            ) : (
              <span className="ntp-mt__hint">
                {t('pages.newsAdmin.translations.mtReviewHint')}
              </span>
            ))}
        </div>
      )}

      {mtPending && !missingLabels ? (
        // 字段齐全但机器稿未校订：这条原因必须比「可以发布」优先出现
        <p className="ntp-missing">{t('pages.newsAdmin.translations.mtNeedsReview')}</p>
      ) : missingLabels ? (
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
          {canTranslate && (
            <button
              type="button"
              className="ntp-btn ntp-btn--ghost ntp-btn--mt"
              onClick={() => void handleMachineTranslate()}
              disabled={loading || mtBusy || busy !== null || draft.conflict || Boolean(mtBlocked)}
              title={t('pages.newsAdmin.translations.mtTranslateHint')}
            >
              {mtBusy ? (
                <Loader2 size={14} className="ntp-spin" aria-hidden="true" />
              ) : (
                <Sparkles size={14} aria-hidden="true" />
              )}
              {mtBusy
                ? t('pages.newsAdmin.translations.mtRunning')
                : t('pages.newsAdmin.translations.mtTranslate')}
            </button>
          )}
          {copied && (
            <span className="ntp-copied" role="status">
              {t('pages.newsAdmin.translations.copied')}
            </span>
          )}
          {mtNotice && (
            <span className="ntp-copied ntp-mt-notice" role="status">
              {mtNotice}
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
                : mtPending
                  ? t('pages.newsAdmin.translations.mtNeedsReview')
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
