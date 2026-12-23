/**
 * HerbCatalogPage — 中药材库目录页
 *
 * 路由：/herb-dictionary（及 /en、/de 前缀版本）
 * 访问：公开，无需登录（外壳由 CatalogRouteShell 按登录态切换）
 * 版式参考：https://www.glbiochem.co.jp/zh/peptide-dictionary（分类 → 条目两级浏览）
 *
 * 数据来源：后端 RMCHM 药材库
 *   - 分类：GET /api/v1/databases/rmchm/stats → category_distribution
 *   - 条目：GET /api/v1/databases/rmchm/herbs（服务端分页，page_size=24）
 * 首屏是「功效分类目录」，选中分类或输入关键词后切到条目网格，避免一次拉 726 条。
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import {
  UNCLASSIFIED,
  fetchHerbCatalogItems,
  fetchHerbCatalogOverview,
} from '@/api/catalog';
import { localePath } from '@/i18n/localePath';
import { useDebounce } from '@/hooks/useDebounce';
import { Button, CardSkeleton, EmptyState, Pagination } from '@/components/ui';
import CatalogHeader from '@/components/catalog/CatalogHeader';
import CatalogSearchBar from '@/components/catalog/CatalogSearchBar';
import CatalogCard from '@/components/catalog/CatalogCard';
import PageSEO from '@/components/seo/PageSEO';
import { translateHerbTagLabel } from '@/components/catalog/herbTagLabel';
import type { CatalogItem } from '@/types/catalog';

const NS = 'pages.herbCatalog';
const ROUTE = '/herb-dictionary';
const PAGE_SIZE = 24;

export default function HerbCatalogPage() {
  const { t, i18n } = useTranslation();
  const [keyword, setKeyword] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [foodHomologyOnly, setFoodHomologyOnly] = useState(false);
  const debouncedKeyword = useDebounce(keyword, 250);

  const overviewQuery = useQuery({
    queryKey: ['catalog', 'herb', 'overview'],
    queryFn: fetchHerbCatalogOverview,
    staleTime: 5 * 60 * 1000,
  });

  // 首屏只展示分类目录；选了分类、输入了关键词或勾选药食同源后才请求条目
  const showItems = Boolean(categoryId || debouncedKeyword || foodHomologyOnly);

  const itemsQuery = useQuery({
    queryKey: ['catalog', 'herb', 'items', categoryId, debouncedKeyword, foodHomologyOnly, page],
    queryFn: () =>
      fetchHerbCatalogItems({
        category: categoryId,
        keyword: debouncedKeyword,
        foodHomology: foodHomologyOnly,
        page,
        pageSize: PAGE_SIZE,
      }),
    enabled: showItems,
    staleTime: 60 * 1000,
  });

  const overview = overviewQuery.data;
  const categories = overview?.catalogCategories ?? [];
  const items = itemsQuery.data?.catalogCategories[0]?.catalogCategoryItems ?? [];
  const total = itemsQuery.data?.catalogTotal ?? 0;

  /** 未分类是适配层给的兜底值，界面层必须翻译；其余分类名是数据源原文 */
  const categoryLabel = (categoryIdOrName: string): string =>
    categoryIdOrName === UNCLASSIFIED
      ? t(`${NS}.tagUnclassified`)
      : categoryIdOrName;

  /** 卡片标签里的固定文案翻译，分类名等数据值保持原样 */
  const localizeItem = (item: CatalogItem): CatalogItem => {
    if (item.catalogItemTags.length === 0) return item;
    return {
      ...item,
      catalogItemTags: item.catalogItemTags.map((tag) => ({
        ...tag,
        catalogTagLabel: translateHerbTagLabel(t, NS, tag.catalogTagLabel) ?? tag.catalogTagLabel,
      })),
    };
  };

  // 统计口径全部来自 /rmchm/stats：分类数 / total_herbs / food_homology_count / source
  const stats = [
    { label: t(`${NS}.statCategories`), value: overview ? String(categories.length) : '—' },
    { label: t(`${NS}.statItems`), value: overview ? String(overview.catalogTotalHerbs) : '—' },
    {
      label: t(`${NS}.statFoodHomology`),
      value: overview ? String(overview.catalogFoodHomologyCount) : '—',
    },
    { label: t(`${NS}.statVersion`), value: overview?.catalogSource || '—' },
  ];

  const resetToList = () => {
    setPage(1);
  };

  const renderItems = () => {
    if (itemsQuery.isLoading) {
      return (
        <div className="catalog-state">
          <CardSkeleton count={8} />
        </div>
      );
    }

    if (itemsQuery.isError) {
      return (
        <div className="catalog-state">
          <EmptyState
            variant="error"
            title={t(`${NS}.errorTitle`)}
            description={t(`${NS}.errorDesc`)}
            action={<Button onClick={() => itemsQuery.refetch()}>{t(`${NS}.retry`)}</Button>}
          />
        </div>
      );
    }

    if (items.length === 0) {
      return (
        <div className="catalog-state">
          <EmptyState
            title={t(`${NS}.emptyTitle`)}
            description={t(`${NS}.emptyDesc`)}
            action={
              <Button
                variant="outline"
                onClick={() => {
                  setKeyword('');
                  setCategoryId(null);
                  setFoodHomologyOnly(false);
                  resetToList();
                }}
              >
                {t(`${NS}.clearSearchAction`)}
              </Button>
            }
          />
        </div>
      );
    }

    const heading = debouncedKeyword
      ? t(`${NS}.searchResultTitle`)
      : categoryId
        ? categoryLabel(categoryId)
        : t(`${NS}.filterAll`);

    return (
      <section className="catalog-section">
        <h2 className="catalog-section__title">
          {heading}
          <span className="catalog-section__count">{total}</span>
        </h2>
        <div className="catalog-grid">
          {items.map((item) => (
            <CatalogCard
              key={item.catalogItemId}
              item={localizeItem(item)}
              to={localePath(`${ROUTE}/${item.catalogItemId}`, i18n.language)}
              lang={i18n.language}
              openLabel={t(`${NS}.title`)}
            />
          ))}
        </div>
        <div className="catalog-pager">
          <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPageChange={setPage} />
        </div>
      </section>
    );
  };

  const renderDirectory = () => {
    if (overviewQuery.isLoading) {
      return (
        <div className="catalog-state">
          <CardSkeleton count={8} />
        </div>
      );
    }

    if (overviewQuery.isError) {
      return (
        <div className="catalog-state">
          <EmptyState
            variant="error"
            title={t(`${NS}.errorTitle`)}
            description={t(`${NS}.errorDesc`)}
            action={<Button onClick={() => overviewQuery.refetch()}>{t(`${NS}.retry`)}</Button>}
          />
        </div>
      );
    }

    return (
      <section className="catalog-directory">
        <h2 className="catalog-directory__title">{t(`${NS}.categoryOverviewTitle`)}</h2>
        <p className="catalog-directory__desc">{t(`${NS}.categoryOverviewDesc`)}</p>
        <div className="catalog-directory__grid">
          {categories.map((category) => (
            <button
              key={category.catalogCategoryId}
              type="button"
              className="catalog-dir-card"
              aria-label={`${t(`${NS}.browseCategory`)}: ${categoryLabel(category.catalogCategoryId)}`}
              onClick={() => {
                setCategoryId(category.catalogCategoryId);
                resetToList();
              }}
            >
              <span className="catalog-dir-card__name">{categoryLabel(category.catalogCategoryId)}</span>
              <span className="catalog-dir-card__count">
                {category.catalogCategoryCount} {t(`${NS}.statItems`)}
              </span>
            </button>
          ))}
        </div>
      </section>
    );
  };

  return (
    <div className="catalog-page">
      {/* GEO：目录页三语各有独立 URL，canonical 自指 + hreflang 互指（PageSEO localized） */}
      <PageSEO
        path={ROUTE}
        localized
        title={t(`${NS}.title`)}
        description={t(`${NS}.subtitle`)}
        keywords={t(`${NS}.title`)}
        type="CollectionPage"
      />
      {/* 统计与版本号全部来自 /rmchm/stats，页面不再写死 rmchm_v324 */}
      <CatalogHeader
        title={t(`${NS}.title`)}
        subtitle={t(`${NS}.subtitle`)}
        stats={stats}
        sourceLabel={t(`${NS}.sourceLabel`)}
        sourceValue={
          overview?.catalogSource
            ? t(`${NS}.sourceValue`, { source: overview.catalogSource })
            : '—'
        }
      />

      <div className="catalog-toolbar">
        <CatalogSearchBar
          value={keyword}
          onChange={(value) => {
            setKeyword(value);
            resetToList();
          }}
          placeholder={t(`${NS}.searchPlaceholder`)}
          label={t(`${NS}.searchLabel`)}
          clearLabel={t(`${NS}.clearSearch`)}
        />
        <div className="catalog-rail" role="group" aria-label={t(`${NS}.filterLabel`)}>
          <button
            type="button"
            className="catalog-rail__chip"
            aria-pressed={categoryId === null}
            onClick={() => {
              setCategoryId(null);
              resetToList();
            }}
          >
            {t(`${NS}.filterAll`)}
          </button>
          <button
            type="button"
            className="catalog-rail__chip"
            aria-pressed={foodHomologyOnly}
            onClick={() => {
              setFoodHomologyOnly((prev) => !prev);
              resetToList();
            }}
          >
            {t(`${NS}.filterFoodHomology`)}
          </button>
          {overview
            ? categories.map((category) => (
                <button
                  key={category.catalogCategoryId}
                  type="button"
                  className="catalog-rail__chip"
                  aria-pressed={categoryId === category.catalogCategoryId}
                  onClick={() => {
                    setCategoryId(category.catalogCategoryId);
                    resetToList();
                  }}
                >
                  {categoryLabel(category.catalogCategoryId)}
                  <span className="catalog-rail__count">{category.catalogCategoryCount}</span>
                </button>
              ))
            : null}
        </div>
      </div>

      {showItems ? renderItems() : renderDirectory()}

      <p className="catalog-disclaimer__body">{t(`${NS}.zhOriginalNote`)}</p>
    </div>
  );
}
