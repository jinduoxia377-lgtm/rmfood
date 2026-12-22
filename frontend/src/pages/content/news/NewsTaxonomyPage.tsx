/**
 * 新闻分类 / 标签维护（/content/news/taxonomy）
 *
 * 分类用于公开侧固定栏目导航，标签用于跨分类聚合；
 * 两者都允许编辑写稿时选择，因此统一在此维护（02-frontend.md §6）。
 *
 * 数据契约见 `api/newsAdmin.ts`（管理端 snake_case）。
 * 文案统一走 `pages.newsAdmin.taxonomy.*`；样式复用 `news-admin.css`。
 */
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  createCategory,
  createTag,
  deleteCategory,
  deleteTag,
  listCategories,
  listTags,
  updateCategory,
  updateTag,
  type NewsCategoryItem,
  type NewsCategoryPayload,
  type NewsTagItem,
  type NewsTagPayload,
} from '@/api/newsAdmin';

interface CategoryFormState {
  name: string;
  code: string;
  nameEn: string;
  nameDe: string;
  description: string;
  sortOrder: string;
  isActive: boolean;
}

interface TagFormState {
  name: string;
  slug: string;
  nameEn: string;
  nameDe: string;
  color: string;
}

const EMPTY_CATEGORY_FORM: CategoryFormState = {
  name: '',
  code: '',
  nameEn: '',
  nameDe: '',
  description: '',
  sortOrder: '0',
  isActive: true,
};

const EMPTY_TAG_FORM: TagFormState = {
  name: '',
  slug: '',
  nameEn: '',
  nameDe: '',
  color: '',
};

/** 后端 4xx 的 `detail.message` 优先展示，否则回退到 i18n 文案。 */
function backendMessage(error: unknown): string | null {
  const detail = (error as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (detail && typeof detail === 'object') {
    const message = (detail as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim()) return message;
  }
  return null;
}

function toCategoryPayload(form: CategoryFormState): NewsCategoryPayload {
  const sortOrder = Number.parseInt(form.sortOrder, 10);
  return {
    code: form.code.trim(),
    name: form.name.trim(),
    name_en: form.nameEn.trim() || null,
    name_de: form.nameDe.trim() || null,
    description: form.description.trim() || null,
    sort_order: Number.isNaN(sortOrder) ? 0 : sortOrder,
    is_active: form.isActive,
  };
}

function toTagPayload(form: TagFormState): NewsTagPayload {
  return {
    name: form.name.trim(),
    slug: form.slug.trim(),
    name_en: form.nameEn.trim() || null,
    name_de: form.nameDe.trim() || null,
    color: form.color.trim() || null,
  };
}

export default function NewsTaxonomyPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const [categoryForm, setCategoryForm] = useState<CategoryFormState>(EMPTY_CATEGORY_FORM);
  const [editingCategoryId, setEditingCategoryId] = useState<number | null>(null);
  const [categoryFormOpen, setCategoryFormOpen] = useState(false);

  const [tagForm, setTagForm] = useState<TagFormState>(EMPTY_TAG_FORM);
  const [editingTagId, setEditingTagId] = useState<number | null>(null);
  const [tagFormOpen, setTagFormOpen] = useState(false);

  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const categoriesQuery = useQuery({
    queryKey: ['admin-news-categories'],
    queryFn: () => listCategories(),
    staleTime: 60_000,
  });
  const tagsQuery = useQuery({
    queryKey: ['admin-news-tags'],
    queryFn: () => listTags(),
    staleTime: 60_000,
  });

  const invalidateTaxonomy = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin-news-categories'] });
    void queryClient.invalidateQueries({ queryKey: ['admin-news-tags'] });
    // 列表页与编辑器也会展示分类名 / 标签名，保持同步。
    void queryClient.invalidateQueries({ queryKey: ['admin-news'] });
  };

  const resetCategoryForm = () => {
    setEditingCategoryId(null);
    setCategoryForm(EMPTY_CATEGORY_FORM);
    setCategoryFormOpen(false);
  };

  const resetTagForm = () => {
    setEditingTagId(null);
    setTagForm(EMPTY_TAG_FORM);
    setTagFormOpen(false);
  };

  const categoryMutation = useMutation({
    mutationFn: ({ id, payload }: { id: number | null; payload: NewsCategoryPayload }) =>
      id == null ? createCategory(payload) : updateCategory(id, payload),
    onSuccess: (_data, variables) => {
      setStatus({
        kind: 'ok',
        text: t(
          variables.id == null
            ? 'pages.newsAdmin.taxonomy.created'
            : 'pages.newsAdmin.taxonomy.updated',
        ),
      });
      resetCategoryForm();
      invalidateTaxonomy();
    },
    onError: (error) => {
      setStatus({
        kind: 'error',
        text: backendMessage(error) ?? t('pages.newsAdmin.taxonomy.saveError'),
      });
    },
  });

  const deleteCategoryMutation = useMutation({
    mutationFn: (id: number) => deleteCategory(id),
    onSuccess: (_data, id) => {
      setStatus({ kind: 'ok', text: t('pages.newsAdmin.taxonomy.deleted') });
      if (editingCategoryId === id) resetCategoryForm();
      invalidateTaxonomy();
    },
    onError: (error) => {
      setStatus({
        kind: 'error',
        text: backendMessage(error) ?? t('pages.newsAdmin.taxonomy.saveError'),
      });
    },
  });

  const tagMutation = useMutation({
    mutationFn: ({ id, payload }: { id: number | null; payload: NewsTagPayload }) =>
      id == null ? createTag(payload) : updateTag(id, payload),
    onSuccess: (_data, variables) => {
      setStatus({
        kind: 'ok',
        text: t(
          variables.id == null
            ? 'pages.newsAdmin.taxonomy.created'
            : 'pages.newsAdmin.taxonomy.updated',
        ),
      });
      resetTagForm();
      invalidateTaxonomy();
    },
    onError: (error) => {
      setStatus({
        kind: 'error',
        text: backendMessage(error) ?? t('pages.newsAdmin.taxonomy.saveError'),
      });
    },
  });

  const deleteTagMutation = useMutation({
    mutationFn: (id: number) => deleteTag(id),
    onSuccess: (_data, id) => {
      setStatus({ kind: 'ok', text: t('pages.newsAdmin.taxonomy.deleted') });
      if (editingTagId === id) resetTagForm();
      invalidateTaxonomy();
    },
    onError: (error) => {
      setStatus({
        kind: 'error',
        text: backendMessage(error) ?? t('pages.newsAdmin.taxonomy.saveError'),
      });
    },
  });

  const startCreateCategory = () => {
    setEditingCategoryId(null);
    setCategoryForm(EMPTY_CATEGORY_FORM);
    setCategoryFormOpen(true);
    setStatus(null);
  };

  const startEditCategory = (item: NewsCategoryItem) => {
    setEditingCategoryId(item.id);
    setCategoryForm({
      name: item.name,
      code: item.code,
      nameEn: item.name_en ?? '',
      nameDe: item.name_de ?? '',
      description: item.description ?? '',
      sortOrder: String(item.sort_order),
      isActive: item.is_active,
    });
    setCategoryFormOpen(true);
    setStatus(null);
  };

  const startCreateTag = () => {
    setEditingTagId(null);
    setTagForm(EMPTY_TAG_FORM);
    setTagFormOpen(true);
    setStatus(null);
  };

  const startEditTag = (item: NewsTagItem) => {
    setEditingTagId(item.id);
    setTagForm({
      name: item.name,
      slug: item.slug,
      nameEn: item.name_en ?? '',
      nameDe: item.name_de ?? '',
      color: item.color ?? '',
    });
    setTagFormOpen(true);
    setStatus(null);
  };

  const handleCategorySubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!categoryForm.name.trim() || !categoryForm.code.trim()) return;
    categoryMutation.mutate({ id: editingCategoryId, payload: toCategoryPayload(categoryForm) });
  };

  const handleTagSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!tagForm.name.trim() || !tagForm.slug.trim()) return;
    tagMutation.mutate({ id: editingTagId, payload: toTagPayload(tagForm) });
  };

  const categories = categoriesQuery.data ?? [];
  const tags = tagsQuery.data ?? [];
  const categoryFormVisible = categoryFormOpen || editingCategoryId != null;
  const tagFormVisible = tagFormOpen || editingTagId != null;

  return (
    <div className="news-admin">
      <header className="news-admin-header">
        <div>
          <Link to="/content/news" className="news-admin-back">
            <ArrowLeft size={14} aria-hidden="true" />
            {t('pages.newsAdmin.editor.back')}
          </Link>
          <h1>{t('pages.newsAdmin.taxonomy.title')}</h1>
          <p className="news-admin-lede">{t('pages.newsAdmin.taxonomy.lede')}</p>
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

      {/* ── 分类 ─────────────────────────────────────────── */}
      <section aria-label={t('pages.newsAdmin.taxonomy.categories')}>
        <div className="news-admin-section-head">
          <h2>{t('pages.newsAdmin.taxonomy.categories')}</h2>
          <button
            type="button"
            className="news-admin-btn news-admin-btn--primary"
            onClick={startCreateCategory}
          >
            <Plus size={16} aria-hidden="true" />
            {t('pages.newsAdmin.taxonomy.newCategory')}
          </button>
        </div>

        {categoryFormVisible && (
          <form className="news-admin-inline-form" onSubmit={handleCategorySubmit}>
            <h2>
              {editingCategoryId == null
                ? t('pages.newsAdmin.taxonomy.newCategory')
                : t('pages.newsAdmin.taxonomy.edit')}
            </h2>
            <div className="news-admin-form-grid">
              <label className="news-admin-field">
                <span>{t('pages.newsAdmin.taxonomy.name')}</span>
                <input
                  type="text"
                  aria-label={t('pages.newsAdmin.taxonomy.name')}
                  value={categoryForm.name}
                  onChange={(event) =>
                    setCategoryForm((prev) => ({ ...prev, name: event.target.value }))
                  }
                  required
                />
              </label>
              <label className="news-admin-field">
                <span>{t('pages.newsAdmin.taxonomy.code')}</span>
                <input
                  type="text"
                  aria-label={t('pages.newsAdmin.taxonomy.code')}
                  value={categoryForm.code}
                  onChange={(event) =>
                    setCategoryForm((prev) => ({ ...prev, code: event.target.value }))
                  }
                  required
                />
              </label>
              <label className="news-admin-field">
                <span>{t('pages.newsAdmin.taxonomy.nameEn')}</span>
                <input
                  type="text"
                  aria-label={t('pages.newsAdmin.taxonomy.nameEn')}
                  value={categoryForm.nameEn}
                  onChange={(event) =>
                    setCategoryForm((prev) => ({ ...prev, nameEn: event.target.value }))
                  }
                />
              </label>
              <label className="news-admin-field">
                <span>{t('pages.newsAdmin.taxonomy.nameDe')}</span>
                <input
                  type="text"
                  aria-label={t('pages.newsAdmin.taxonomy.nameDe')}
                  value={categoryForm.nameDe}
                  onChange={(event) =>
                    setCategoryForm((prev) => ({ ...prev, nameDe: event.target.value }))
                  }
                />
              </label>
              <label className="news-admin-field">
                <span>{t('pages.newsAdmin.taxonomy.sortOrder')}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label={t('pages.newsAdmin.taxonomy.sortOrder')}
                  value={categoryForm.sortOrder}
                  onChange={(event) =>
                    setCategoryForm((prev) => ({ ...prev, sortOrder: event.target.value }))
                  }
                />
              </label>
              <label className="news-admin-field">
                <span>{t('pages.newsAdmin.taxonomy.active')}</span>
                <input
                  type="checkbox"
                  checked={categoryForm.isActive}
                  onChange={(event) =>
                    setCategoryForm((prev) => ({ ...prev, isActive: event.target.checked }))
                  }
                />
              </label>
              <label className="news-admin-field">
                <span>{t('pages.newsAdmin.taxonomy.description')}</span>
                <textarea
                  rows={2}
                  aria-label={t('pages.newsAdmin.taxonomy.description')}
                  value={categoryForm.description}
                  onChange={(event) =>
                    setCategoryForm((prev) => ({ ...prev, description: event.target.value }))
                  }
                />
              </label>
            </div>
            <div className="news-admin-row-actions">
              <button
                type="submit"
                className="news-admin-btn news-admin-btn--primary"
                disabled={
                  categoryMutation.isPending ||
                  !categoryForm.name.trim() ||
                  !categoryForm.code.trim()
                }
              >
                <Check size={14} aria-hidden="true" />
                {t('pages.newsAdmin.taxonomy.save')}
              </button>
              <button
                type="button"
                className="news-admin-btn news-admin-btn--ghost"
                onClick={resetCategoryForm}
              >
                <X size={14} aria-hidden="true" />
                {t('pages.newsAdmin.taxonomy.cancel')}
              </button>
            </div>
          </form>
        )}

        {categoriesQuery.isLoading && (
          <p className="news-admin-muted">{t('pages.newsAdmin.loading')}</p>
        )}
        {categoriesQuery.isError && (
          <p className="news-admin-error" role="alert">
            {t('pages.newsAdmin.taxonomy.loadError')}
          </p>
        )}
        {!categoriesQuery.isLoading && !categoriesQuery.isError && categories.length === 0 && (
          <p className="news-admin-empty">{t('pages.newsAdmin.taxonomy.empty')}</p>
        )}

        {categories.length > 0 && (
          <div className="news-admin-table-wrap">
            <table className="news-admin-table news-admin-table--compact">
              <thead>
                <tr>
                  <th scope="col">{t('pages.newsAdmin.taxonomy.name')}</th>
                  <th scope="col">{t('pages.newsAdmin.taxonomy.code')}</th>
                  <th scope="col">{t('pages.newsAdmin.taxonomy.nameEn')}</th>
                  <th scope="col">{t('pages.newsAdmin.taxonomy.nameDe')}</th>
                  <th scope="col">{t('pages.newsAdmin.taxonomy.sortOrder')}</th>
                  <th scope="col">{t('pages.newsAdmin.taxonomy.active')}</th>
                  <th scope="col">{t('pages.newsAdmin.taxonomy.articleCount')}</th>
                  <th scope="col" className="news-admin-col-actions">
                    {t('pages.newsAdmin.taxonomy.edit')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {categories.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.name}</strong>
                      {item.description && (
                        <p className="news-admin-muted">{item.description}</p>
                      )}
                    </td>
                    <td>
                      <span className="news-admin-code">{item.code}</span>
                    </td>
                    <td>{item.name_en || '—'}</td>
                    <td>{item.name_de || '—'}</td>
                    <td>{item.sort_order}</td>
                    <td>
                      {item.is_active ? (
                        <span className="news-admin-badge is-published">
                          {t('pages.newsAdmin.taxonomy.active')}
                        </span>
                      ) : (
                        <span className="news-admin-badge is-archived">
                          {t('pages.newsAdmin.taxonomy.inactiveBadge')}
                        </span>
                      )}
                    </td>
                    <td>{item.article_count ?? 0}</td>
                    <td>
                      <div className="news-admin-row-actions">
                        <button
                          type="button"
                          className="news-admin-btn news-admin-btn--ghost"
                          aria-label={t('pages.newsAdmin.taxonomy.edit')}
                          onClick={() => startEditCategory(item)}
                        >
                          <Pencil size={14} aria-hidden="true" />
                          {t('pages.newsAdmin.taxonomy.edit')}
                        </button>
                        <button
                          type="button"
                          className="news-admin-btn news-admin-btn--danger"
                          disabled={deleteCategoryMutation.isPending}
                          aria-label={t('pages.newsAdmin.taxonomy.delete')}
                          onClick={() => {
                            if (window.confirm(t('pages.newsAdmin.taxonomy.deleteConfirm'))) {
                              deleteCategoryMutation.mutate(item.id);
                            }
                          }}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                          {t('pages.newsAdmin.taxonomy.delete')}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ── 标签 ─────────────────────────────────────────── */}
      <section aria-label={t('pages.newsAdmin.taxonomy.tags')}>
        <div className="news-admin-section-head">
          <h2>{t('pages.newsAdmin.taxonomy.tags')}</h2>
          <button
            type="button"
            className="news-admin-btn news-admin-btn--primary"
            onClick={startCreateTag}
          >
            <Plus size={16} aria-hidden="true" />
            {t('pages.newsAdmin.taxonomy.newTag')}
          </button>
        </div>

        {tagFormVisible && (
          <form className="news-admin-inline-form" onSubmit={handleTagSubmit}>
            <h2>
              {editingTagId == null
                ? t('pages.newsAdmin.taxonomy.newTag')
                : t('pages.newsAdmin.taxonomy.edit')}
            </h2>
            <div className="news-admin-form-grid">
              <label className="news-admin-field">
                <span>{t('pages.newsAdmin.taxonomy.name')}</span>
                <input
                  type="text"
                  aria-label={t('pages.newsAdmin.taxonomy.name')}
                  value={tagForm.name}
                  onChange={(event) =>
                    setTagForm((prev) => ({ ...prev, name: event.target.value }))
                  }
                  required
                />
              </label>
              <label className="news-admin-field">
                <span>{t('pages.newsAdmin.taxonomy.slug')}</span>
                <input
                  type="text"
                  aria-label={t('pages.newsAdmin.taxonomy.slug')}
                  value={tagForm.slug}
                  onChange={(event) =>
                    setTagForm((prev) => ({ ...prev, slug: event.target.value }))
                  }
                  required
                />
              </label>
              <label className="news-admin-field">
                <span>{t('pages.newsAdmin.taxonomy.nameEn')}</span>
                <input
                  type="text"
                  aria-label={t('pages.newsAdmin.taxonomy.nameEn')}
                  value={tagForm.nameEn}
                  onChange={(event) =>
                    setTagForm((prev) => ({ ...prev, nameEn: event.target.value }))
                  }
                />
              </label>
              <label className="news-admin-field">
                <span>{t('pages.newsAdmin.taxonomy.nameDe')}</span>
                <input
                  type="text"
                  aria-label={t('pages.newsAdmin.taxonomy.nameDe')}
                  value={tagForm.nameDe}
                  onChange={(event) =>
                    setTagForm((prev) => ({ ...prev, nameDe: event.target.value }))
                  }
                />
              </label>
              <label className="news-admin-field">
                <span>{t('pages.newsAdmin.taxonomy.color')}</span>
                <input
                  type="text"
                  aria-label={t('pages.newsAdmin.taxonomy.color')}
                  value={tagForm.color}
                  onChange={(event) =>
                    setTagForm((prev) => ({ ...prev, color: event.target.value }))
                  }
                />
              </label>
            </div>
            <div className="news-admin-row-actions">
              <button
                type="submit"
                className="news-admin-btn news-admin-btn--primary"
                disabled={tagMutation.isPending || !tagForm.name.trim() || !tagForm.slug.trim()}
              >
                <Check size={14} aria-hidden="true" />
                {t('pages.newsAdmin.taxonomy.save')}
              </button>
              <button
                type="button"
                className="news-admin-btn news-admin-btn--ghost"
                onClick={resetTagForm}
              >
                <X size={14} aria-hidden="true" />
                {t('pages.newsAdmin.taxonomy.cancel')}
              </button>
            </div>
          </form>
        )}

        {tagsQuery.isLoading && <p className="news-admin-muted">{t('pages.newsAdmin.loading')}</p>}
        {tagsQuery.isError && (
          <p className="news-admin-error" role="alert">
            {t('pages.newsAdmin.taxonomy.loadError')}
          </p>
        )}
        {!tagsQuery.isLoading && !tagsQuery.isError && tags.length === 0 && (
          <p className="news-admin-empty">{t('pages.newsAdmin.taxonomy.empty')}</p>
        )}

        {tags.length > 0 && (
          <div className="news-admin-table-wrap">
            <table className="news-admin-table news-admin-table--compact">
              <thead>
                <tr>
                  <th scope="col">{t('pages.newsAdmin.taxonomy.name')}</th>
                  <th scope="col">{t('pages.newsAdmin.taxonomy.slug')}</th>
                  <th scope="col">{t('pages.newsAdmin.taxonomy.nameEn')}</th>
                  <th scope="col">{t('pages.newsAdmin.taxonomy.nameDe')}</th>
                  <th scope="col">{t('pages.newsAdmin.taxonomy.color')}</th>
                  <th scope="col">{t('pages.newsAdmin.taxonomy.usageCount')}</th>
                  <th scope="col" className="news-admin-col-actions">
                    {t('pages.newsAdmin.taxonomy.edit')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {tags.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.name}</strong>
                    </td>
                    <td>
                      <span className="news-admin-code">{item.slug}</span>
                    </td>
                    <td>{item.name_en || '—'}</td>
                    <td>{item.name_de || '—'}</td>
                    <td>
                      {item.color ? (
                        <span className="news-admin-code">{item.color}</span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>{item.usage_count}</td>
                    <td>
                      <div className="news-admin-row-actions">
                        <button
                          type="button"
                          className="news-admin-btn news-admin-btn--ghost"
                          aria-label={t('pages.newsAdmin.taxonomy.edit')}
                          onClick={() => startEditTag(item)}
                        >
                          <Pencil size={14} aria-hidden="true" />
                          {t('pages.newsAdmin.taxonomy.edit')}
                        </button>
                        <button
                          type="button"
                          className="news-admin-btn news-admin-btn--danger"
                          disabled={deleteTagMutation.isPending}
                          aria-label={t('pages.newsAdmin.taxonomy.delete')}
                          onClick={() => {
                            if (window.confirm(t('pages.newsAdmin.taxonomy.deleteConfirm'))) {
                              deleteTagMutation.mutate(item.id);
                            }
                          }}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                          {t('pages.newsAdmin.taxonomy.delete')}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
