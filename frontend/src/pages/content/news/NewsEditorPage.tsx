/**
 * 新闻撰写/编辑（/content/news/new、/content/news/:id/edit）
 *
 * 依据 02-frontend.md §6：Markdown 源码 + 实时预览、2s 防抖自动保存、
 * `updated_at` 乐观锁冲突提示、按角色显示提交/审核/发布/下线、修订历史。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Clock,
  Eye,
  History,
  ImagePlus,
  Languages,
  Loader2,
  Pencil,
  RotateCcw,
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
  getRevision,
  listCategories,
  listNews,
  listRevisions,
  listTags,
  listTranslations,
  publishNews,
  restoreNews,
  restoreRevision,
  reviewNews,
  scheduleNews,
  submitNews,
  unpublishNews,
  updateNews,
  uploadNewsImage,
  withdrawNews,
  type AdminNewsDetail,
  type ArticleTranslation,
  type NewsDraftPayload,
  type NewsRevisionItem,
} from '@/api/newsAdmin';
import { useAuthStore } from '@/stores/auth';
/* 修订历史「与当前稿对比」：自写逐行 LCS，不引 diff 依赖（02-frontend §: v1.1） */
import { diffLines, diffStats } from './diffLines';
/* v1.2：GEO 面板 / 专业 Markdown 编辑器 / 实时译文面板 */
import NewsGeoPanel from './NewsGeoPanel';
import NewsMarkdownEditor from './NewsMarkdownEditor';
import NewsTranslationPanel from './NewsTranslationPanel';
import {
  emptyGeoForm,
  geoFromPartial,
  geoToPayload,
  type NewsGeoForm,
} from './newsGeo';

interface FormState {
  title: string;
  subtitle: string;
  summary: string;
  content_markdown: string;
  cover_image_url: string;
  cover_image_alt: string;
  /** 社交分享图（og:image）；留空回退到封面图 */
  og_image_url: string;
  category_id: number | null;
  tag_ids: number[];
  seo_title: string;
  seo_description: string;
  /** v1.2 GEO：AI 摘要 / 要点 / FAQ / 来源 / 实体 / 目标问题 + 关键词 */
  geo: NewsGeoForm;
  source_type: 'original' | 'reprint' | 'translation';
  source_name: string;
  source_url: string;
  authorization_note: string;
  scheduled_at: string;
}

/** 01-product.md：每篇最多 5 个标签，至少 1 个 */
const MAX_TAGS = 5;

const EMPTY_FORM: FormState = {
  title: '',
  subtitle: '',
  summary: '',
  content_markdown: '',
  cover_image_url: '',
  cover_image_alt: '',
  og_image_url: '',
  category_id: null,
  tag_ids: [],
  seo_title: '',
  seo_description: '',
  geo: emptyGeoForm(),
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
    og_image_url: detail.og_image_url ?? '',
    category_id: detail.category_id,
    tag_ids: detail.tag_ids ?? [],
    seo_title: detail.seo_title ?? '',
    seo_description: detail.seo_description ?? '',
    geo: geoFromPartial(detail),
    source_type: detail.source_type ?? 'original',
    source_name: detail.source_name ?? '',
    source_url: detail.source_url ?? '',
    authorization_note: detail.authorization_note ?? '',
    scheduled_at: detail.scheduled_at ? detail.scheduled_at.slice(0, 16) : '',
  };
}

function toPayload(form: FormState, baseUpdatedAt: string | null): NewsDraftPayload {
  const geo = geoToPayload(form.geo);
  return {
    title: form.title,
    subtitle: form.subtitle || null,
    summary: form.summary || null,
    content_markdown: form.content_markdown,
    cover_image_url: form.cover_image_url || null,
    cover_image_alt: form.cover_image_alt || null,
    og_image_url: form.og_image_url || null,
    category_id: form.category_id,
    tag_ids: form.tag_ids,
    seo_title: form.seo_title || null,
    seo_description: form.seo_description || null,
    seo_keywords: geo.seo_keywords,
    geo_answer: geo.geo_answer,
    geo_takeaways: geo.geo_takeaways,
    geo_faq: geo.geo_faq,
    geo_citations: geo.geo_citations,
    geo_entities: geo.geo_entities,
    geo_target_queries: geo.geo_target_queries,
    source_type: form.source_type,
    source_name: form.source_name || null,
    source_url: form.source_url || null,
    authorization_note: form.authorization_note || null,
    scheduled_at: form.scheduled_at ? new Date(form.scheduled_at).toISOString() : null,
    base_updated_at: baseUpdatedAt,
  };
}

function formatRevisionTime(value: string | null | undefined): string {
  if (!value) return '—';
  return value.slice(0, 19).replace('T', ' ');
}

/** getRevision 的响应结构以实际后端为准，这里做宽松读取。 */
function readRevisionContent(raw: unknown): { title: string | null; content: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { title: null, content: '' };
  }
  const root = raw as Record<string, unknown>;
  const candidates: Record<string, unknown>[] = [root];
  for (const key of ['detail', 'revision', 'snapshot', 'article']) {
    const nested = root[key];
    if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
      candidates.push(nested as Record<string, unknown>);
    }
  }
  for (const candidate of candidates) {
    const content =
      typeof candidate.content_markdown === 'string'
        ? candidate.content_markdown
        : typeof candidate.body === 'string'
          ? candidate.body
          : null;
    if (content !== null) {
      return {
        title: typeof candidate.title === 'string' ? candidate.title : null,
        content,
      };
    }
  }
  return { title: null, content: '' };
}

/** restoreRevision 可能直接返回详情，也可能包在 detail 里；宽松识别。 */
function readRestoredDetail(raw: unknown): AdminNewsDetail | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const root = raw as Record<string, unknown>;
  const candidates: unknown[] = [root.detail, root.article, root.news, root];
  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) continue;
    const record = candidate as Record<string, unknown>;
    if (
      typeof record.id === 'number' &&
      typeof record.slug === 'string' &&
      typeof record.title === 'string' &&
      typeof record.status === 'string' &&
      typeof record.content_markdown === 'string'
    ) {
      return record as unknown as AdminNewsDetail;
    }
  }
  return null;
}

/**
 * RevisionDiff — 修订版本与当前稿的逐行对比（v1.1）
 *
 * 为什么是单栏线性列表：抽屉宽 720px，左右双栏每栏不到 340px，
 * 中文正文会被挤成 8 字/行；单栏 + 行号 + 增删底色反而更好读。
 * 行号放在 `<span aria-hidden>` 里：读屏用户听「旧稿第 12 行」没有意义，
 * 真正有意义的是行内容与增删语义（用 sr-only 前缀表达）。
 */
function RevisionDiff({ before, after }: { before: string; after: string }) {
  const { t } = useTranslation();
  const rows = useMemo(() => diffLines(before, after), [before, after]);
  const stats = useMemo(() => diffStats(rows), [rows]);
  const listRef = useRef<HTMLOListElement | null>(null);
  const firstChangeIndex = useMemo(
    () => rows.findIndex((row) => row.kind !== 'same'),
    [rows],
  );

  // 长文里改动常在末尾：打开对比后直接滚到第一处改动，
  // 否则用户看到的是「和原文一模一样」的前 20 行，会以为对比没生效。
  useEffect(() => {
    if (firstChangeIndex < 0) return;
    const node = listRef.current?.children[firstChangeIndex] as HTMLElement | undefined;
    node?.scrollIntoView({ block: 'center' });
  }, [firstChangeIndex, rows]);

  if (stats.changed === 0) {
    return (
      <p className="news-admin-muted" role="status">
        {t('pages.newsAdmin.revisions.diffNoChange')}
      </p>
    );
  }

  return (
    <div className="news-admin-diff-wrap">
      <p className="news-admin-diff-summary" role="status">
        <span className="news-admin-diff-summary__add">
          {t('pages.newsAdmin.revisions.diffAdded', { count: stats.added })}
        </span>
        <span className="news-admin-diff-summary__del">
          {t('pages.newsAdmin.revisions.diffRemoved', { count: stats.removed })}
        </span>
      </p>
      <ol className="news-admin-diff" ref={listRef}>
        {rows.map((row, index) => (
          <li
            key={`${row.kind}-${row.oldNo ?? 'x'}-${row.newNo ?? 'x'}-${index}`}
            className={`news-admin-diff__row is-${row.kind}`}
          >
            <span className="news-admin-diff__no" aria-hidden="true">
              {row.kind === 'del' ? row.oldNo : (row.newNo ?? row.oldNo)}
            </span>
            <span className="news-admin-diff__mark" aria-hidden="true">
              {row.kind === 'add' ? '+' : row.kind === 'del' ? '−' : ''}
            </span>
            {row.kind !== 'same' && (
              <span className="sr-only">
                {row.kind === 'add'
                  ? t('pages.newsAdmin.revisions.diffNewLabel', { line: row.newNo })
                  : t('pages.newsAdmin.revisions.diffOldLabel', { line: row.oldNo })}
              </span>
            )}
            <code className="news-admin-diff__text">{row.text || ' '}</code>
          </li>
        ))}
      </ol>
    </div>
  );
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
  // 机器翻译只要求 news:update（EDITOR / REVIEWER / ADMIN 都有），审核另需 news:review
  const canTranslate = role === 'editor' || canReview;

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [detail, setDetail] = useState<AdminNewsDetail | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [conflict, setConflict] = useState(false);
  const [reviewNotes, setReviewNotes] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  // 译文面板：v1.2 起由 NewsTranslationPanel 自治（逐语言草稿 + 自动保存 + 冲突处理），
  // 编辑器只保留"打开/关闭 + 服务端最新列表"两件事。
  const [translationsOpen, setTranslationsOpen] = useState(false);
  const [translationsLoading, setTranslationsLoading] = useState(false);
  const [translations, setTranslations] = useState<ArticleTranslation[] | null>(null);

  // 修订历史面板
  const [revisionsOpen, setRevisionsOpen] = useState(false);
  const [revisionsLoading, setRevisionsLoading] = useState(false);
  const [revisions, setRevisions] = useState<NewsRevisionItem[] | null>(null);
  const [revisionStatus, setRevisionStatus] = useState<{
    kind: 'ok' | 'error';
    text: string;
  } | null>(null);
  const [revisionPreview, setRevisionPreview] = useState<{
    revision: NewsRevisionItem;
    title: string | null;
    content: string;
  } | null>(null);
  const [revisionViewing, setRevisionViewing] = useState<number | null>(null);
  const [revisionRestoring, setRevisionRestoring] = useState<number | null>(null);
  /** 修订预览默认看原文；打开对比后走逐行 diff（v1.1） */
  const [revisionDiffMode, setRevisionDiffMode] = useState(false);

  const baseUpdatedAt = detail?.updated_at ?? null;

  /** 表单「改动版本号」：保存请求在途时用户又改了内容，就不能用服务端快照覆盖本地。
   *  实测踩过：点「移除封面」触发自动保存，保存返回前用户已上传新封面，
   *  响应一回来 applyDetail 把刚上传的 URL 又抹成空。 */
  const editVersionRef = useRef(0);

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
    editVersionRef.current += 1;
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
    if (code === 'ARTICLE_INCOMPLETE') {
      // 后端给的是字段名（content_markdown, category_id…），翻译成人话
      const raw = String(
        (error as { response?: { data?: { detail?: { message?: string } } } })?.response?.data
          ?.detail?.message ?? '',
      );
      const fields = raw
        .split(':')
        .pop()
        ?.split(',')
        .map((item) => item.trim())
        .filter(Boolean) ?? [];
      const labels = fields.map((field) =>
        t(`pages.newsAdmin.editor.fields.${field}`, { defaultValue: field }),
      );
      setStatus({
        kind: 'error',
        text: t('pages.newsAdmin.editor.submitBlockers', { fields: labels.join(' / ') }),
      });
      return;
    }
    const message =
      (error as { response?: { data?: { detail?: { message?: string } } } })?.response?.data
        ?.detail?.message ?? t('pages.newsAdmin.editor.saveError');
    setStatus({ kind: 'error', text: message });
  };

  const saveMutation = useMutation({
    // 写操作不重试：全局 defaultOptions 给 mutations 设了 retry: 1，
    // 会让一次点击发出两个 POST（实测「提交审核」连发 2 次）。
    // 创建/发布这类非幂等写操作重试可能产生重复稿件。
    retry: 0,
    mutationFn: async (arg: { autosave: boolean; override?: FormState }) => {
      // override：上传封面后要立刻落库，此时 setState 还没生效，闭包里的 form 是旧值
      const state = arg.override ?? form;
      const payload = toPayload(state, arg.autosave ? null : baseUpdatedAt);
      if (isNew) return createNews(payload);
      return updateNews(articleId as number, payload, arg.autosave);
    },
    onMutate: () => {
      setSaving(true);
      setStatus(null);
      // 记录提交瞬间的改动版本，响应回来时据此判断本地是否已被继续编辑
      return { version: editVersionRef.current };
    },
    onSuccess: (next, _arg, context) => {
      const version = (context as { version?: number } | undefined)?.version;
      // 保存期间用户又改了（典型：移除封面→自动保存→用户上传新封面），
      // 此时只能用服务端快照更新 detail（拿到新的 updated_at），不能回写 form，
      // 否则刚上传的封面 URL 会被旧快照抹掉。
      const editedDuringSave = version !== undefined && editVersionRef.current !== version;
      setDetail(next);
      if (!editedDuringSave) {
        setForm(toForm(next));
        setDirty(false);
      }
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
    // 校验不通过时不要自动保存：否则每 2s 打一次 400，控制台全是错
    if (formIssue) return;
    const timer = window.setTimeout(() => {
      saveMutation.mutate({ autosave: true });
    }, 2000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, dirty, isNew, detail, saving]);

  const actionMutation = useMutation({
    retry: 0,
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

  /**
   * 正文 / 译文里插图：只上传并返回 URL，不触碰封面字段。
   * 与 `handleUpload`（换封面）刻意分开——插图不应该改掉文章的封面。
   */
  const uploadInlineImage = async (file: File): Promise<string> => {
    const result = await uploadNewsImage(file);
    return result.url;
  };

  const handleUpload = async (file: File) => {
    setUploading(true);
    try {
      const result = await uploadNewsImage(file);
      // AC-11：封面 alt 未填时用标题兜底（后端不强制，但公开页读屏需要）
      const altFallback = form.cover_image_alt.trim()
        ? form.cover_image_alt
        : form.title.trim();
      const next: FormState = {
        ...form,
        cover_image_url: result.url,
        cover_image_alt: altFallback,
      };
      patch('cover_image_url', next.cover_image_url);
      if (altFallback !== form.cover_image_alt) patch('cover_image_alt', altFallback);

      if (detail && (detail.status === 'published' || detail.status === 'scheduled')) {
        // 已发布/已定时稿件没有自动保存（正文受内容锁），封面必须立刻落库，
        // 否则用户以为换好了，实际要手动点「保存」——实测踩过这个坑。
        saveMutation.mutate({ autosave: false, override: next });
      } else {
        setStatus({ kind: 'ok', text: t('pages.newsAdmin.editor.actionDone') });
      }
    } catch (error) {
      // 逐类报错：共享 axios 的 401/403、超限 413、类型不符 415/422、断网无 response
      const status = (error as { response?: { status?: number } })?.response?.status;
      const key =
        status === 401 || status === 403
          ? 'pages.newsAdmin.editor.uploadErrorAuth'
          : status === 413
            ? 'pages.newsAdmin.editor.uploadErrorSize'
            : status === 415 || status === 422
              ? 'pages.newsAdmin.editor.uploadErrorType'
              : status
                ? 'pages.newsAdmin.editor.uploadError'
                : 'pages.newsAdmin.editor.uploadErrorNetwork';
      setStatus({ kind: 'error', text: t(key) });
    } finally {
      setUploading(false);
    }
  };

  /* ── 译文面板（v1.2：面板自治，编辑器只负责打开与缓存最新列表） ── */

  const translationSource = {
    slug: detail?.slug ?? '',
    title: form.title,
    subtitle: form.subtitle || null,
    summary: form.summary || null,
    content_markdown: form.content_markdown,
  };

  const openTranslations = async () => {
    if (!articleId) return;
    setRevisionsOpen(false);
    setRevisionPreview(null);
    setTranslationsOpen(true);
    setTranslationsLoading(true);
    try {
      setTranslations(await listTranslations(articleId));
    } catch {
      setTranslations([]);
      setStatus({ kind: 'error', text: t('pages.newsAdmin.loadError') });
    } finally {
      setTranslationsLoading(false);
    }
  };

  const closeTranslations = () => {
    setTranslationsOpen(false);
  };

  /** 面板保存/发布后回写缓存，保持 tab 徽标与"已发布"状态实时 */
  const mergeTranslation = (saved: ArticleTranslation) => {
    setTranslations((previous) => {
      const list = previous ?? [];
      const index = list.findIndex((item) => item.locale === saved.locale);
      if (index === -1) return [...list, saved];
      const next = [...list];
      next[index] = saved;
      return next;
    });
    // 已发布译文会影响公开页缓存版本，刷新公开新闻查询
    void queryClient.invalidateQueries({ queryKey: ['news'] });
  };

  const dropTranslation = (locale: string) => {
    setTranslations((previous) => (previous ?? []).filter((item) => item.locale !== locale));
    void queryClient.invalidateQueries({ queryKey: ['news'] });
  };

  /* ── 修订历史面板 ─────────────────────────────────────────── */

  const openRevisions = async () => {
    if (!articleId) return;
    setTranslationsOpen(false);
    setRevisionPreview(null);
    setRevisionsOpen(true);
    setRevisionStatus(null);
    setRevisionsLoading(true);
    try {
      const data = await listRevisions(articleId);
      setRevisions(data.items);
    } catch {
      setRevisions([]);
      setRevisionStatus({ kind: 'error', text: t('pages.newsAdmin.editor.revisionsError') });
    } finally {
      setRevisionsLoading(false);
    }
  };

  const closeRevisions = () => {
    setRevisionsOpen(false);
    setRevisionPreview(null);
    setRevisionStatus(null);
  };

  // Esc 关闭右侧抽屉（译文 / 修订），与原生 dialog 行为一致（a11y）
  useEffect(() => {
    if (!translationsOpen && !revisionsOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (translationsOpen) closeTranslations();
      if (revisionsOpen) closeRevisions();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [translationsOpen, revisionsOpen]);

  const viewRevision = async (revision: NewsRevisionItem) => {
    if (!articleId) return;
    setRevisionViewing(revision.id);
    setRevisionStatus(null);
    setRevisionDiffMode(false);
    try {
      const raw = await getRevision(articleId, revision.id);
      const parsed = readRevisionContent(raw);
      setRevisionPreview({ revision, title: parsed.title, content: parsed.content });
    } catch {
      setRevisionStatus({ kind: 'error', text: t('pages.newsAdmin.editor.revisionsError') });
    } finally {
      setRevisionViewing(null);
    }
  };

  const restoreRevisionVersion = async (revision: NewsRevisionItem) => {
    if (!articleId) return;
    if (!window.confirm(t('pages.newsAdmin.revisions.restoreConfirm'))) return;
    setRevisionRestoring(revision.id);
    setRevisionStatus(null);
    try {
      const raw = await restoreRevision(articleId, revision.id);
      const restored = readRestoredDetail(raw);
      setRevisionsOpen(false);
      setRevisionPreview(null);
      if (restored) {
        applyDetail(restored);
      } else {
        void detailQuery.refetch();
      }
      refreshLists();
      setStatus({ kind: 'ok', text: t('pages.newsAdmin.revisions.restored') });
    } catch {
      setRevisionStatus({ kind: 'error', text: t('pages.newsAdmin.revisions.restoreError') });
    } finally {
      setRevisionRestoring(null);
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

  /**
   * 提交前的本地校验，与后端契约保持一致（01-product §: 标签 ≥1 且 ≤5）。
   * 不校验的话用户填完点保存只会拿到服务端 400「至少需要 1 个标签」，
   * 既不知道是哪个字段，也不会自动滚到那个字段。
   */
  const formIssue = useMemo(() => {
    if (!form.title.trim()) return t('pages.newsAdmin.editor.titleRequired');
    if (form.tag_ids.length === 0) return t('pages.newsAdmin.editor.tagMin');
    if (form.tag_ids.length > MAX_TAGS) return t('pages.newsAdmin.editor.tagMax');
    return null;
  }, [form.title, form.tag_ids, t]);

  /**
   * 提交审核的前置条件（后端 ARTICLE_INCOMPLETE 的同一套规则）。
   * 提前在本地拦下，避免用户点「提交审核」只拿到一串字段名。
   */
  const submitBlockers = useMemo(() => {
    const missing: string[] = [];
    if (!form.title.trim()) missing.push(t('pages.newsAdmin.editor.fields.title'));
    if (!form.summary.trim()) missing.push(t('pages.newsAdmin.editor.fields.summary'));
    if (!form.content_markdown.trim()) missing.push(t('pages.newsAdmin.editor.fields.content_markdown'));
    if (form.category_id === null) missing.push(t('pages.newsAdmin.editor.fields.category_id'));
    if (form.tag_ids.length === 0) missing.push(t('pages.newsAdmin.editor.fields.tag_ids'));
    return missing;
  }, [form.title, form.summary, form.content_markdown, form.category_id, form.tag_ids, t]);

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

  // 详情未到就渲染空表单：用户/自动化可能往里输入，随后被详情整体覆盖，
  // 封面文件更会因为输入框被替换而丢掉 change 事件。等详情到位再渲染。
  if (!isNew && !detail) {
    return (
      <div className="news-admin news-admin-editor">
        <p className="news-admin-muted" role="status">
          {t('pages.newsAdmin.loading')}
        </p>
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
          {formIssue ? (
            <span className="news-admin-dirty" role="note">
              {formIssue}
            </span>
          ) : (
            dirty && <span className="news-admin-dirty">{t('pages.newsAdmin.editor.unsaved')}</span>
          )}
          {saving && <Loader2 size={16} className="news-admin-spin" aria-hidden="true" />}
          <button
            type="button"
            className="news-admin-btn news-admin-btn--primary"
            disabled={saving || Boolean(formIssue)}
            title={formIssue ?? undefined}
            onClick={() => saveMutation.mutate({ autosave: false })}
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
              <>
                {submitBlockers.length > 0 && (
                  <span className="news-admin-muted">
                    {t('pages.newsAdmin.editor.submitBlockers', {
                      fields: submitBlockers.join(' / '),
                    })}
                  </span>
                )}
                <button
                  type="button"
                  className="news-admin-btn news-admin-btn--ghost"
                  disabled={actionMutation.isPending || submitBlockers.length > 0}
                  onClick={() => actionMutation.mutate('submit')}
                >
                  <Send size={14} aria-hidden="true" />
                  {t('pages.newsAdmin.actions.submit')}
                </button>
              </>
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
            {/* 译文面板依赖已存在的稿件 id；新建稿还没有可译的对象，先不显示入口 */}
            {!isNew && (
              <button
                type="button"
                className="news-admin-btn news-admin-btn--ghost"
                disabled={translationsLoading}
                onClick={() => void openTranslations()}
              >
                {translationsLoading ? (
                  <Loader2 size={14} className="news-admin-spin" aria-hidden="true" />
                ) : (
                  <Languages size={14} aria-hidden="true" />
                )}
                {t('pages.newsAdmin.translations.title')}
              </button>
            )}
            <button
              type="button"
              className="news-admin-btn news-admin-btn--ghost"
              onClick={() => void openRevisions()}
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
              id="news-title"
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

          <div className="news-admin-field news-admin-field--grow">
            <span className="news-admin-label-row">{t('pages.newsAdmin.editor.body')}</span>
            {/* v1.2：专业 Markdown 编辑器（工具栏 / 快捷键 / 双栏预览 / 插图 / 统计 / 全屏 / 目录） */}
            <NewsMarkdownEditor
              id="news-content"
              value={form.content_markdown}
              onChange={(next) => patch('content_markdown', next)}
              placeholder={t('pages.newsAdmin.editor.bodyPlaceholder')}
              onSave={() => saveMutation.mutate({ autosave: false })}
              onUploadImage={uploadInlineImage}
            />
          </div>

          {/* v1.2：SEO → GEO。就绪度 + AI 摘要 / 要点 / FAQ / 来源 / 实体，实时预览结构化摘要 */}
          <NewsGeoPanel
            idPrefix="geo-main"
            value={form.geo}
            onChange={(next) => patch('geo', next)}
            source={{
              title: form.title,
              summary: form.summary,
              content_markdown: form.content_markdown,
            }}
          />
        </section>

        <aside className="news-admin-side" aria-label={t('pages.newsAdmin.editor.meta')}>
          <label className="news-admin-field">
            <span>{t('pages.newsAdmin.editor.category')}</span>
            <select
              id="news-category"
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
              {tagsQuery.data?.map((tag) => {
                const checked = form.tag_ids.includes(tag.id);
                const full = !checked && form.tag_ids.length >= MAX_TAGS;
                return (
                  <label key={tag.id} className="news-admin-tag">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={full}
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
                );
              })}
            </div>
            <p className="news-admin-muted">
              {t('pages.newsAdmin.editor.tagCount', {
                count: form.tag_ids.length,
                max: MAX_TAGS,
              })}
            </p>
            {form.tag_ids.length === 0 && (
              <p className="news-admin-error" role="alert">
                {t('pages.newsAdmin.editor.tagMin')}
              </p>
            )}
          </fieldset>

          <div className="news-admin-field">
            <span>{t('pages.newsAdmin.editor.cover')}</span>
            {form.cover_image_url ? (
              <div className="news-admin-cover">
                <img
                  src={form.cover_image_url}
                  alt={form.cover_image_alt.trim() || form.title.trim()}
                />
                <button
                  type="button"
                  className="news-admin-btn news-admin-btn--ghost"
                  onClick={() => {
                    patch('cover_image_url', '');
                    patch('cover_image_alt', '');
                  }}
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
                {uploading
                  ? t('pages.newsAdmin.editor.coverUploading')
                  : t('pages.newsAdmin.editor.uploadCover')}
                <input
                  id="news-cover-upload"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={uploading}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    // 允许重复选择同一文件（否则清空后不再触发 change）
                    event.target.value = '';
                    if (file) void handleUpload(file);
                  }}
                />
              </label>
            )}
            <input
              id="news-cover-url"
              type="text"
              value={form.cover_image_url}
              onChange={(event) => patch('cover_image_url', event.target.value)}
              placeholder="/uploads/news/..."
            />
            <input
              id="news-cover-alt"
              type="text"
              value={form.cover_image_alt}
              maxLength={200}
              onChange={(event) => patch('cover_image_alt', event.target.value)}
              placeholder={t('pages.newsAdmin.editor.coverAltPlaceholder')}
              aria-label={t('pages.newsAdmin.editor.coverAlt')}
            />
            <p className="news-admin-muted">{t('pages.newsAdmin.editor.coverAltHint')}</p>

            {/* 社交分享图：og:image 专用，留空自动用封面图 */}
            <div className="news-admin-og">
              <input
                id="news-og-image"
                type="text"
                value={form.og_image_url}
                onChange={(event) => patch('og_image_url', event.target.value)}
                placeholder={t('pages.newsAdmin.editor.ogImagePlaceholder')}
                aria-label={t('pages.newsAdmin.editor.ogImage')}
              />
              {form.cover_image_url && (
                <button
                  type="button"
                  className="news-admin-btn news-admin-btn--ghost"
                  onClick={() => patch('og_image_url', form.cover_image_url)}
                >
                  {t('pages.newsAdmin.editor.useCover')}
                </button>
              )}
            </div>
            <p className="news-admin-muted">{t('pages.newsAdmin.editor.ogImageHint')}</p>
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

      {translationsOpen &&
        articleId !== null &&
        createPortal(
          <NewsTranslationPanel
            articleId={articleId}
            articleStatus={detail?.status ?? 'draft'}
            loading={translationsLoading}
            canPublish={canPublish}
            canDelete={role === 'admin'}
            canTranslate={canTranslate}
            canReview={canReview}
            source={translationSource}
            translations={translations ?? []}
            onSaved={mergeTranslation}
            onPublished={mergeTranslation}
            onDeleted={dropTranslation}
            onClose={closeTranslations}
            onUploadImage={uploadInlineImage}
          />,
          document.body,
        )}

      {revisionsOpen &&
        createPortal(
          <aside
          className="news-admin-panel"
          role="dialog"
          aria-modal="true"
          aria-label={t('pages.newsAdmin.revisions.title')}
        >
          <header className="news-admin-panel-head">
            <h2>{t('pages.newsAdmin.revisions.title')}</h2>
            <button
              type="button"
              className="news-admin-btn news-admin-btn--ghost"
              onClick={closeRevisions}
            >
              <X size={14} aria-hidden="true" />
              {t('pages.newsAdmin.close')}
            </button>
          </header>

          <div className="news-admin-panel-body">
            {revisionStatus && (
              <p
                className={revisionStatus.kind === 'ok' ? 'news-admin-ok' : 'news-admin-error'}
                role={revisionStatus.kind === 'ok' ? 'status' : 'alert'}
              >
                {revisionStatus.text}
              </p>
            )}

            {revisionPreview && (
              <div>
                <div className="news-admin-section-head">
                  <h2>
                    {t('pages.newsAdmin.revisions.version')} v
                    {revisionPreview.revision.version_no}
                    {revisionPreview.title ? ` · ${revisionPreview.title}` : ''}
                  </h2>
                  <div className="news-admin-row-actions">
                    <button
                      type="button"
                      className="news-admin-btn news-admin-btn--ghost"
                      aria-pressed={revisionDiffMode}
                      onClick={() => setRevisionDiffMode((prev) => !prev)}
                    >
                      {revisionDiffMode
                        ? t('pages.newsAdmin.revisions.viewOriginal')
                        : t('pages.newsAdmin.revisions.compare')}
                    </button>
                    <button
                      type="button"
                      className="news-admin-btn news-admin-btn--ghost"
                      onClick={() => setRevisionPreview(null)}
                    >
                      {t('pages.newsAdmin.close')}
                    </button>
                  </div>
                </div>

                {revisionDiffMode ? (
                  <RevisionDiff
                    before={revisionPreview.content}
                    after={form.content_markdown}
                  />
                ) : (
                  <div className="news-admin-preview">
                    {revisionPreview.content.trim() ? (
                      <MarkdownRenderer content={revisionPreview.content} showToc={false} />
                    ) : (
                      <p className="news-admin-muted">
                        {t('pages.newsAdmin.editor.previewEmpty')}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {revisionsLoading ? (
              <p className="news-admin-muted">{t('pages.newsAdmin.revisions.loading')}</p>
            ) : revisions && revisions.length === 0 ? (
              <p className="news-admin-muted">{t('pages.newsAdmin.revisions.empty')}</p>
            ) : (
              <ul className="news-admin-revision-list">
                {(revisions ?? []).map((revision) => (
                  <li key={revision.id} className="news-admin-revision-row">
                    <span>v{revision.version_no}</span>
                    <span className={`news-admin-badge is-${revision.status_snapshot}`}>
                      {t(`pages.newsAdmin.status.${revision.status_snapshot}`, {
                        defaultValue: revision.status_snapshot,
                      })}
                    </span>
                    <div>
                      <span className="news-admin-muted">
                        {formatRevisionTime(revision.created_at)}
                      </span>
                      {revision.change_note && (
                        <span className="news-admin-muted"> · {revision.change_note}</span>
                      )}
                    </div>
                    <div className="news-admin-row-actions">
                      <button
                        type="button"
                        className="news-admin-btn news-admin-btn--ghost"
                        disabled={revisionViewing === revision.id}
                        onClick={() => void viewRevision(revision)}
                      >
                        {revisionViewing === revision.id ? (
                          <Loader2 size={14} className="news-admin-spin" aria-hidden="true" />
                        ) : (
                          <Eye size={14} aria-hidden="true" />
                        )}
                        {t('pages.newsAdmin.revisions.view')}
                      </button>
                      <button
                        type="button"
                        className="news-admin-btn news-admin-btn--ghost"
                        disabled={revisionRestoring === revision.id}
                        onClick={() => void restoreRevisionVersion(revision)}
                      >
                        {revisionRestoring === revision.id ? (
                          <Loader2 size={14} className="news-admin-spin" aria-hidden="true" />
                        ) : (
                          <RotateCcw size={14} aria-hidden="true" />
                        )}
                        {t('pages.newsAdmin.revisions.restore')}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <footer className="news-admin-panel-foot">
            <button
              type="button"
              className="news-admin-btn news-admin-btn--ghost"
              onClick={closeRevisions}
            >
              {t('pages.newsAdmin.close')}
            </button>
          </footer>
          </aside>,
          document.body,
        )}
    </div>
  );
}
