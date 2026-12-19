/**
 * 新闻撰写/编辑（/content/news/new、/content/news/:id/edit）
 *
 * 依据 02-frontend.md §6：Markdown 源码 + 实时预览、2s 防抖自动保存、
 * `updated_at` 乐观锁冲突提示、按角色显示提交/审核/发布/下线、修订历史。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Clock,
  Eye,
  History,
  ImagePlus,
  Loader2,
  Save,
  Send,
  X,
} from 'lucide-react';
import MarkdownRenderer from '@/components/ai/features/components/pro/MarkdownRenderer';
import {
  archiveNews,
  createNews,
  createPreviewToken,
  getNews,
  listCategories,
  listNews,
  listRevisions,
  listTags,
  publishNews,
  restoreNews,
  reviewNews,
  scheduleNews,
  submitNews,
  unpublishNews,
  updateNews,
  uploadNewsImage,
  withdrawNews,
  type AdminNewsDetail,
  type NewsDraftPayload,
  type NewsRevisionItem,
} from '@/api/newsAdmin';
import { useAuthStore } from '@/stores/auth';

interface FormState {
  title: string;
  subtitle: string;
  summary: string;
  content_markdown: string;
  cover_image_url: string;
  cover_image_alt: string;
  category_id: number | null;
  tag_ids: number[];
  seo_title: string;
  seo_description: string;
  source_type: 'original' | 'reprint' | 'translation';
  source_name: string;
  source_url: string;
  authorization_note: string;
  scheduled_at: string;
}

const EMPTY_FORM: FormState = {
  title: '',
  subtitle: '',
  summary: '',
  content_markdown: '',
  cover_image_url: '',
  cover_image_alt: '',
  category_id: null,
  tag_ids: [],
  seo_title: '',
  seo_description: '',
  source_type: 'original',
  source_name: '',
  source_url: '',
  authorization_note: '',
  scheduled_at: '',
};

function toForm(detail: AdminNewsDetail): FormState {
  return {
    title: detail.title ?? '',
    subtitle: detail.subtitle ?? '',
    summary: detail.summary ?? '',
    content_markdown: detail.content_markdown ?? '',
    cover_image_url: detail.cover_image_url ?? '',
    cover_image_alt: detail.cover_image_alt ?? '',
    category_id: detail.category_id,
    tag_ids: detail.tag_ids ?? [],
    seo_title: detail.seo_title ?? '',
    seo_description: detail.seo_description ?? '',
    source_type: detail.source_type ?? 'original',
    source_name: detail.source_name ?? '',
    source_url: detail.source_url ?? '',
    authorization_note: detail.authorization_note ?? '',
    scheduled_at: detail.scheduled_at ? detail.scheduled_at.slice(0, 16) : '',
  };
}

function toPayload(form: FormState, baseUpdatedAt: string | null): NewsDraftPayload {
  return {
    title: form.title,
    subtitle: form.subtitle || null,
    summary: form.summary || null,
    content_markdown: form.content_markdown,
    cover_image_url: form.cover_image_url || null,
    cover_image_alt: form.cover_image_alt || null,
    category_id: form.category_id,
    tag_ids: form.tag_ids,
    seo_title: form.seo_title || null,
    seo_description: form.seo_description || null,
    source_type: form.source_type,
    source_name: form.source_name || null,
    source_url: form.source_url || null,
    authorization_note: form.authorization_note || null,
    scheduled_at: form.scheduled_at ? new Date(form.scheduled_at).toISOString() : null,
    base_updated_at: baseUpdatedAt,
  };
}

export default function NewsEditorPage() {
  const { id } = useParams<{ id: string }>();
  const articleId = id ? Number(id) : null;
  const isNew = !articleId;
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const reviewMode = searchParams.get('review') === '1';

  const user = useAuthStore((state) => state.user) as { role?: string } | null;
  const role = String(user?.role ?? '').toLowerCase();
  const canReview = role === 'reviewer' || role === 'admin';
  const canPublish = role === 'reviewer' || role === 'admin';

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [detail, setDetail] = useState<AdminNewsDetail | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [conflict, setConflict] = useState(false);
  const [showPreview, setShowPreview] = useState(true);
  const [reviewNotes, setReviewNotes] = useState('');
  const [revisions, setRevisions] = useState<NewsRevisionItem[] | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const baseUpdatedAt = detail?.updated_at ?? null;

  const detailQuery = useQuery({
    queryKey: ['admin-news-detail', articleId],
    queryFn: () => getNews(articleId as number),
    enabled: Boolean(articleId),
  });
  const categoriesQuery = useQuery({ queryKey: ['admin-news-categories'], queryFn: listCategories });
  const tagsQuery = useQuery({ queryKey: ['admin-news-tags'], queryFn: () => listTags() });

  useEffect(() => {
    if (detailQuery.data) {
      setDetail(detailQuery.data);
      setForm(toForm(detailQuery.data));
      setDirty(false);
    }
  }, [detailQuery.data]);

  const patch = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  };

  const applyDetail = useCallback((next: AdminNewsDetail) => {
    setDetail(next);
    setForm(toForm(next));
    setDirty(false);
  }, []);

  const refreshLists = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin-news'] });
    void queryClient.invalidateQueries({ queryKey: ['news'] });
  };

  const handleError = (error: unknown) => {
    const code = (error as { response?: { data?: { detail?: { error_code?: string } } } })
      ?.response?.data?.detail?.error_code;
    if (code === 'EDIT_CONFLICT') {
      setConflict(true);
      setStatus({ kind: 'error', text: t('pages.newsAdmin.editor.conflict') });
      return;
    }
    if (code === 'CONTENT_LOCKED_WHILE_PUBLISHED') {
      setStatus({ kind: 'error', text: t('pages.newsAdmin.editor.contentLocked') });
      return;
    }
    const message =
      (error as { response?: { data?: { detail?: { message?: string } } } })?.response?.data
        ?.detail?.message ?? t('pages.newsAdmin.editor.saveError');
    setStatus({ kind: 'error', text: message });
  };

  const saveMutation = useMutation({
    mutationFn: async (autosave: boolean) => {
      const payload = toPayload(form, autosave ? null : baseUpdatedAt);
      if (isNew) return createNews(payload);
      return updateNews(articleId as number, payload, autosave);
    },
    onMutate: () => {
      setSaving(true);
      setStatus(null);
    },
    onSuccess: (next) => {
      applyDetail(next);
      refreshLists();
      setStatus({ kind: 'ok', text: t('pages.newsAdmin.editor.saved') });
      if (isNew && next.id) {
        navigate(`/content/news/${next.id}/edit`, { replace: true });
      }
    },
    onError: handleError,
    onSettled: () => setSaving(false),
  });

  // 自动保存：仅已有稿件 + 可编辑态 + 有改动；2s 防抖
  useEffect(() => {
    if (isNew || !detail || !dirty || saving) return;
    if (!['draft', 'pending_review', 'scheduled', 'offline'].includes(detail.status)) return;
    if (!form.title.trim()) return;
    const timer = window.setTimeout(() => {
      saveMutation.mutate(true);
    }, 2000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, dirty, isNew, detail, saving]);

  const actionMutation = useMutation({
    mutationFn: async (kind: string) => {
      if (!articleId) return null;
      switch (kind) {
        case 'submit':
          return submitNews(articleId);
        case 'withdraw':
          return withdrawNews(articleId);
        case 'approve':
          return reviewNews(articleId, {
            decision: 'approve',
            publish_now: true,
            notes: reviewNotes || undefined,
          });
        case 'reject':
          return reviewNews(articleId, {
            decision: 'reject',
            notes: reviewNotes || undefined,
          });
        case 'publish':
          return publishNews(articleId);
        case 'unpublish':
          return unpublishNews(articleId, reviewNotes || undefined);
        case 'archive':
          return archiveNews(articleId);
        case 'restore':
          return restoreNews(articleId);
        case 'schedule':
          return scheduleNews(articleId, new Date(form.scheduled_at).toISOString());
        default:
          throw new Error(`unknown action ${kind}`);
      }
    },
    onSuccess: (next) => {
      if (next) applyDetail(next);
      refreshLists();
      setStatus({ kind: 'ok', text: t('pages.newsAdmin.editor.actionDone') });
    },
    onError: handleError,
  });

  const handleUpload = async (file: File) => {
    setUploading(true);
    try {
      const result = await uploadNewsImage(file);
      patch('cover_image_url', result.url);
    } catch {
      setStatus({ kind: 'error', text: t('pages.newsAdmin.editor.uploadError') });
    } finally {
      setUploading(false);
    }
  };

  const openRevisions = async () => {
    if (!articleId) return;
    try {
      const data = await listRevisions(articleId);
      setRevisions(data.items);
    } catch {
      setStatus({ kind: 'error', text: t('pages.newsAdmin.editor.revisionsError') });
    }
  };

  const openPreview = async () => {
    if (!articleId) return;
    try {
      const data = await createPreviewToken(articleId);
      setPreviewUrl(data.url);
      window.open(data.url, '_blank', 'noopener');
    } catch {
      setStatus({ kind: 'error', text: t('pages.newsAdmin.editor.previewError') });
    }
  };

  const statusLabel = useMemo(() => {
    if (!detail) return t('pages.newsAdmin.status.draft');
    return t(`pages.newsAdmin.status.${detail.status}`, { defaultValue: detail.status });
  }, [detail, t]);

  if (detailQuery.isError) {
    return (
      <div className="news-admin">
        <p className="news-admin-error" role="alert">
          {t('pages.newsAdmin.loadError')}
        </p>
        <Link to="/content/news" className="news-admin-btn news-admin-btn--ghost">
          {t('pages.newsAdmin.editor.back')}
        </Link>
      </div>
    );
  }

  const locked = detail ? !['draft', 'pending_review', 'scheduled', 'offline'].includes(detail.status) : false;

  return (
    <div className="news-admin news-admin-editor">
      <header className="news-admin-header">
        <div>
          <Link to="/content/news" className="news-admin-back">
            <ArrowLeft size={14} aria-hidden="true" />
            {t('pages.newsAdmin.editor.back')}
          </Link>
          <h1>{isNew ? t('pages.newsAdmin.newArticle') : t('pages.newsAdmin.editor.title')}</h1>
          <p className="news-admin-lede">
            {detail ? (
              <>
                <span className={`news-admin-badge is-${detail.status}`}>{statusLabel}</span>
                <span className="news-admin-slug">/news/{detail.slug}</span>
                <span className="news-admin-views">
                  <Eye size={13} aria-hidden="true" />
                  {detail.view_count}
                </span>
              </>
            ) : (
              t('pages.newsAdmin.editor.lede')
            )}
          </p>
        </div>
        <div className="news-admin-editor-actions">
          {dirty && <span className="news-admin-dirty">{t('pages.newsAdmin.editor.unsaved')}</span>}
          {saving && <Loader2 size={16} className="news-admin-spin" aria-hidden="true" />}
          <button
            type="button"
            className="news-admin-btn news-admin-btn--primary"
            disabled={saving || !form.title.trim()}
            onClick={() => saveMutation.mutate(false)}
          >
            <Save size={16} aria-hidden="true" />
            {t('pages.newsAdmin.editor.save')}
          </button>
        </div>
      </header>

      {status && (
        <p
          className={status.kind === 'ok' ? 'news-admin-ok' : 'news-admin-error'}
          role={status.kind === 'ok' ? 'status' : 'alert'}
        >
          {status.text}
        </p>
      )}
      {conflict && (
        <div className="news-admin-conflict" role="alert">
          <p>{t('pages.newsAdmin.editor.conflict')}</p>
          <button
            type="button"
            className="news-admin-btn news-admin-btn--ghost"
            onClick={() => {
              setConflict(false);
              void detailQuery.refetch();
            }}
          >
            {t('pages.newsAdmin.editor.reload')}
          </button>
        </div>
      )}

      {detail && (
        <div className="news-admin-statusbar">
          <span>{t('pages.newsAdmin.editor.currentStatus')}: {statusLabel}</span>
          <div className="news-admin-row-actions">
            {detail.status === 'draft' && (
              <button
                type="button"
                className="news-admin-btn news-admin-btn--ghost"
                disabled={actionMutation.isPending}
                onClick={() => actionMutation.mutate('submit')}
              >
                <Send size={14} aria-hidden="true" />
                {t('pages.newsAdmin.actions.submit')}
              </button>
            )}
            {detail.status === 'pending_review' && canReview && (
              <>
                <button
                  type="button"
                  className="news-admin-btn news-admin-btn--primary"
                  disabled={actionMutation.isPending}
                  onClick={() => actionMutation.mutate('approve')}
                >
                  {t('pages.newsAdmin.actions.approvePublish')}
                </button>
                <button
                  type="button"
                  className="news-admin-btn news-admin-btn--ghost"
                  disabled={actionMutation.isPending}
                  onClick={() => actionMutation.mutate('reject')}
                >
                  {t('pages.newsAdmin.actions.reject')}
                </button>
              </>
            )}
            {detail.status === 'pending_review' && (
              <button
                type="button"
                className="news-admin-btn news-admin-btn--ghost"
                disabled={actionMutation.isPending}
                onClick={() => actionMutation.mutate('withdraw')}
              >
                {t('pages.newsAdmin.actions.withdraw')}
              </button>
            )}
            {canPublish && detail.status !== 'published' && detail.status !== 'archived' && (
              <button
                type="button"
                className="news-admin-btn news-admin-btn--ghost"
                disabled={actionMutation.isPending}
                onClick={() => actionMutation.mutate('publish')}
              >
                {t('pages.newsAdmin.actions.publish')}
              </button>
            )}
            {canPublish && detail.status === 'published' && (
              <button
                type="button"
                className="news-admin-btn news-admin-btn--ghost"
                disabled={actionMutation.isPending}
                onClick={() => actionMutation.mutate('unpublish')}
              >
                {t('pages.newsAdmin.actions.unpublish')}
              </button>
            )}
            {canPublish && detail.status === 'archived' && (
              <button
                type="button"
                className="news-admin-btn news-admin-btn--ghost"
                disabled={actionMutation.isPending}
                onClick={() => actionMutation.mutate('restore')}
              >
                {t('pages.newsAdmin.actions.restore')}
              </button>
            )}
            <button
              type="button"
              className="news-admin-btn news-admin-btn--ghost"
              onClick={openPreview}
            >
              <Eye size={14} aria-hidden="true" />
              {t('pages.newsAdmin.actions.preview')}
            </button>
            <button
              type="button"
              className="news-admin-btn news-admin-btn--ghost"
              onClick={openRevisions}
            >
              <History size={14} aria-hidden="true" />
              {t('pages.newsAdmin.actions.revisions')}
            </button>
          </div>
        </div>
      )}

      {reviewMode && canReview && (
        <label className="news-admin-field">
          <span>{t('pages.newsAdmin.editor.reviewNotes')}</span>
          <textarea
            rows={2}
            value={reviewNotes}
            onChange={(event) => setReviewNotes(event.target.value)}
            placeholder={t('pages.newsAdmin.editor.reviewNotesPlaceholder')}
          />
        </label>
      )}

      <div className="news-admin-grid">
        <section className="news-admin-main" aria-label={t('pages.newsAdmin.editor.content')}>
          <label className="news-admin-field">
            <span>{t('pages.newsAdmin.editor.titleLabel')}</span>
            <input
              type="text"
              value={form.title}
              maxLength={200}
              onChange={(event) => patch('title', event.target.value)}
              placeholder={t('pages.newsAdmin.editor.titlePlaceholder')}
            />
          </label>
          <label className="news-admin-field">
            <span>{t('pages.newsAdmin.editor.summary')}</span>
            <textarea
              id="news-summary"
              rows={2}
              value={form.summary}
              maxLength={500}
              onChange={(event) => patch('summary', event.target.value)}
            />
          </label>

          <div className="news-admin-editor-split">
            <label className="news-admin-field news-admin-field--grow">
              <span className="news-admin-label-row">
                {t('pages.newsAdmin.editor.body')}
                <button
                  type="button"
                  className="news-admin-linkbtn"
                  onClick={() => setShowPreview((prev) => !prev)}
                >
                  {showPreview ? t('pages.newsAdmin.editor.hidePreview') : t('pages.newsAdmin.editor.showPreview')}
                </button>
              </span>
              <textarea
                className="news-admin-markdown"
                value={form.content_markdown}
                onChange={(event) => patch('content_markdown', event.target.value)}
                placeholder={t('pages.newsAdmin.editor.bodyPlaceholder')}
                spellCheck={false}
              />
            </label>
            {showPreview && (
              <div className="news-admin-preview" aria-label={t('pages.newsAdmin.editor.preview')}>
                {form.content_markdown.trim() ? (
                  <MarkdownRenderer content={form.content_markdown} showToc={false} />
                ) : (
                  <p className="news-admin-muted">{t('pages.newsAdmin.editor.previewEmpty')}</p>
                )}
              </div>
            )}
          </div>
        </section>

        <aside className="news-admin-side" aria-label={t('pages.newsAdmin.editor.meta')}>
          <label className="news-admin-field">
            <span>{t('pages.newsAdmin.editor.category')}</span>
            <select
              value={form.category_id ?? ''}
              onChange={(event) =>
                patch('category_id', event.target.value ? Number(event.target.value) : null)
              }
            >
              <option value="">{t('pages.newsAdmin.editor.categoryPlaceholder')}</option>
              {categoriesQuery.data?.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>

          <fieldset className="news-admin-field">
            <legend>{t('pages.newsAdmin.editor.tags')}</legend>
            <div className="news-admin-taglist">
              {tagsQuery.data?.map((tag) => (
                <label key={tag.id} className="news-admin-tag">
                  <input
                    type="checkbox"
                    checked={form.tag_ids.includes(tag.id)}
                    onChange={(event) =>
                      patch(
                        'tag_ids',
                        event.target.checked
                          ? [...form.tag_ids, tag.id]
                          : form.tag_ids.filter((item) => item !== tag.id),
                      )
                    }
                  />
                  {tag.name}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="news-admin-field">
            <span>{t('pages.newsAdmin.editor.cover')}</span>
            {form.cover_image_url ? (
              <div className="news-admin-cover">
                <img src={form.cover_image_url} alt="" />
                <button
                  type="button"
                  className="news-admin-btn news-admin-btn--ghost"
                  onClick={() => patch('cover_image_url', '')}
                >
                  <X size={14} aria-hidden="true" />
                  {t('pages.newsAdmin.editor.removeCover')}
                </button>
              </div>
            ) : (
              <label className="news-admin-upload">
                {uploading ? (
                  <Loader2 size={16} className="news-admin-spin" aria-hidden="true" />
                ) : (
                  <ImagePlus size={16} aria-hidden="true" />
                )}
                {t('pages.newsAdmin.editor.uploadCover')}
                <input
                  id="news-cover-upload"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void handleUpload(file);
                  }}
                />
              </label>
            )}
            <input
              type="text"
              value={form.cover_image_url}
              onChange={(event) => patch('cover_image_url', event.target.value)}
              placeholder="/uploads/news/..."
            />
          </div>

          <label className="news-admin-field">
            <span>{t('pages.newsAdmin.editor.seoTitle')}</span>
            <input
              id="news-seo-title"
              type="text"
              value={form.seo_title}
              maxLength={200}
              onChange={(event) => patch('seo_title', event.target.value)}
            />
          </label>
          <label className="news-admin-field">
            <span>{t('pages.newsAdmin.editor.seoDescription')}</span>
            <textarea
              id="news-seo-description"
              rows={2}
              value={form.seo_description}
              maxLength={500}
              onChange={(event) => patch('seo_description', event.target.value)}
            />
          </label>

          <label className="news-admin-field">
            <span>{t('pages.newsAdmin.editor.sourceType')}</span>
            <select
              value={form.source_type}
              onChange={(event) =>
                patch('source_type', event.target.value as FormState['source_type'])
              }
            >
              <option value="original">{t('pages.newsAdmin.editor.sourceOriginal')}</option>
              <option value="reprint">{t('pages.newsAdmin.editor.sourceReprint')}</option>
              <option value="translation">{t('pages.newsAdmin.editor.sourceTranslation')}</option>
            </select>
          </label>
          {form.source_type !== 'original' && (
            <label className="news-admin-field">
              <span>{t('pages.newsAdmin.editor.authorizationNote')}</span>
              <input
                id="news-authorization-note"
                type="text"
                value={form.authorization_note}
                onChange={(event) => patch('authorization_note', event.target.value)}
              />
            </label>
          )}

          <label className="news-admin-field">
            <span>
              <Clock size={13} aria-hidden="true" /> {t('pages.newsAdmin.editor.schedule')}
            </span>
            <input
              id="news-scheduled-at"
              type="datetime-local"
              value={form.scheduled_at}
              onChange={(event) => patch('scheduled_at', event.target.value)}
            />
            <button
              type="button"
              className="news-admin-btn news-admin-btn--ghost"
              disabled={!articleId || !form.scheduled_at || !canPublish}
              onClick={() => actionMutation.mutate('schedule')}
            >
              {t('pages.newsAdmin.actions.schedule')}
            </button>
          </label>

          {locked && <p className="news-admin-muted">{t('pages.newsAdmin.editor.lockedHint')}</p>}
          {detail?.review_notes && (
            <p className="news-admin-note">
              {t('pages.newsAdmin.editor.reviewNote')}: {detail.review_notes}
            </p>
          )}
          {previewUrl && <p className="news-admin-muted">/news{previewUrl}</p>}
        </aside>
      </div>

      {revisions && (
        <section className="news-admin-revisions" aria-label={t('pages.newsAdmin.actions.revisions')}>
          <header>
            <h2>{t('pages.newsAdmin.actions.revisions')}</h2>
            <button
              type="button"
              className="news-admin-btn news-admin-btn--ghost"
              onClick={() => setRevisions(null)}
            >
              {t('pages.newsAdmin.close')}
            </button>
          </header>
          {revisions.length === 0 ? (
            <p className="news-admin-muted">{t('pages.newsAdmin.editor.noRevisions')}</p>
          ) : (
            <ul>
              {revisions.map((revision) => (
                <li key={revision.id}>
                  <span>v{revision.version_no}</span>
                  <span>{revision.status_snapshot}</span>
                  <span>{revision.created_at?.slice(0, 19).replace('T', ' ')}</span>
                  {revision.change_note && <span>{revision.change_note}</span>}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
