/**
 * HerbCatalogPage — 中药材库目录页
 *
 * 路由：/herb-dictionary（及 /en、/de 前缀版本）
 * 访问：公开，无需登录（外壳由 CatalogRouteShell 按登录态切换）
 * 版式：与 /peptide-dictionary 同一套编辑式目录（刊头 → 图例 → 吸顶工具栏 →
 *       分类轨 → 结果栏 → 分区/目录 → 数据说明），样式全部来自
 *       styles/components/catalog-peptide.css 的
 *       `:is(.catalog-page--peptide, .catalog-page--herb)` 作用域，本页不另写页面级 CSS。
 *
 * 数据来源：后端 RMCHM 药材库
 *   - 分类：GET /api/v1/databases/rmchm/stats → category_distribution
 *   - 条目：GET /api/v1/databases/rmchm/herbs（服务端分页，page_size=24）
 * 数据流与旧版完全一致：首屏只请求概览（分类 + 统计），选中分类、输入关键词或
 * 切到「药食同源」视图后才请求条目，避免一次拉 726 条。
 *
 * ── 54 个功效分类的轨：为什么是「单行横滑 + 全部分类开关」────────────
 * 参考页（多肽）只有 5 个来源分区，一条轨直接铺开即可；中药材库有 54 个分类。
 *   1) 全量换行：旧版实测铺 6 行、约 280px，把首屏条目挤到折叠线以下；
 *   2) 只放 top-N：能压成一行，但其余 40 多个分类在页面上没有入口，
 *      而首屏「分类目录」正是按分类浏览的主路径，等于砍掉主路径的一半；
 *   3) 单行横滑 + 「全部分类」开关（本页采用）：收起时只渲染前 12 个分类，
 *      整条轨固定一行（44px），其余分类在横滑里；点「全部分类 54」在文档流里
 *      展开成多行、再点收起。它同时满足「首屏只占一行」和「54 个分类都能点到」，
 *      且展开态不是浮层：不遮正文、不需要焦点陷阱，键盘 Tab 顺序即视觉顺序。
 * 两个配套细节：
 *   - 当前选中的分类即使排在 12 名之后也保留在可见行里（否则从分类目录点进来时，
 *     轨道上看不到「已选中」的证据，用户会以为筛选没生效）；
 *   - 轨放在吸顶工具栏**之外**：展开到多行时若仍在吸顶区，吸顶高度会从约 60px
 *     涨到 300px 以上并遮住结果，所以吸顶区只保留检索、视图切换与结果计数。
 */
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { ArrowUp } from 'lucide-react';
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
import CatalogCategoryRail from '@/components/catalog/CatalogCategoryRail';
import CatalogCard from '@/components/catalog/CatalogCard';
import PageSEO from '@/components/seo/PageSEO';
import { translateHerbTagLabel } from '@/components/catalog/herbTagLabel';
import type { CatalogItem } from '@/types/catalog';
import '@/styles/components/catalog-peptide.css';

const NS = 'pages.herbCatalog';
const ROUTE = '/herb-dictionary';
const PAGE_SIZE = 24;

/** 分类轨收起时展示的分类数：1440px 下单行约能放下 11–13 个 chip */
const RAIL_VISIBLE = 12;

type HerbView = 'category' | 'foodHomology';

export default function HerbCatalogPage() {
  const { t, i18n } = useTranslation();
  const isZh = i18n.language.toLowerCase().startsWith('zh');
  const [keyword, setKeyword] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  /* 分类轨展开态。页面需要它来决定吸顶范围：收起（1 行）时工具栏+轨整体吸顶，
     展开（7 行、300px+）时取消吸顶，否则会盖住结果区。 */
  const [railExpanded, setRailExpanded] = useState(false);
  /**
   * 视图：按功效分类（默认）/ 仅药食同源。
   *
   * 旧版把「仅药食同源」做成筛选条里的一个 chip，与 54 个分类 chip 混在同一行，
   * 语义层级不清（一个是浏览维度、一个是属性过滤）。现在它升为第二个浏览视图，
   * 与参考页的「按来源 / 按蛋白家族」同构：两个视图共用同一套条目接口与分页，
   * 只是 foodHomology 参数不同，所以服务端过滤与分页行为都不变。
   */
  const [view, setView] = useState<HerbView>('category');
  const foodHomologyOnly = view === 'foodHomology';
  const debouncedKeyword = useDebounce(keyword, 250);

  const overviewQuery = useQuery({
    queryKey: ['catalog', 'herb', 'overview'],
    queryFn: fetchHerbCatalogOverview,
    staleTime: 5 * 60 * 1000,
  });

  // 首屏只展示分类目录；选了分类、输入了关键词或切到药食同源视图后才请求条目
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
    categoryIdOrName === UNCLASSIFIED ? t(`${NS}.tagUnclassified`) : categoryIdOrName;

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

  const railOptions = useMemo(
    () =>
      categories.map((category) => ({
        id: category.catalogCategoryId,
        name: categoryLabel(category.catalogCategoryId),
        count: category.catalogCategoryCount,
        /* en/de 界面下分类名仍是中文数据值，必须标 lang，
           否则屏幕阅读器按界面语言去念中文。未分类走 i18n 译文，不标。 */
        lang:
          isZh || category.catalogCategoryId === UNCLASSIFIED ? undefined : 'zh-CN',
      })),
    // categoryLabel 只依赖 i18n 的 t，随 i18n.language 一起变化
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [categories, i18n.language],
  );

  const resetToList = () => setPage(1);

  /** 切视图时清掉分类筛选：药食同源视图不渲染分类轨，留着会变成隐形筛选 */
  const switchView = (next: HerbView) => {
    if (next === view) return;
    setView(next);
    if (next === 'foodHomology') setCategoryId(null);
    /* 分类轨会卸载，组件内部展开态随之重置；页面这侧的标记必须同步清掉，
       否则切回分类视图时吸顶组会停在「未钉住」状态。 */
    setRailExpanded(false);
    resetToList();
  };

  const activeCategoryName = categoryId ? categoryLabel(categoryId) : '';

  const matchedCount = total;

  /**
   * 结果行文案。
   *
   * 这是页面上唯一的 live region：条数、当前筛选与「正在检索」都收在这一行，
   * 避免骨架屏、分区标题、分页各播报一次。
   */
  const countText =
    overviewQuery.isLoading || (showItems && itemsQuery.isLoading)
      ? t(`${NS}.loadingCatalog`)
      : keyword !== debouncedKeyword
        ? t(`${NS}.searching`)
        : view === 'foodHomology'
          ? t(`${NS}.resultCountFiltered`, {
              name: t(`${NS}.viewByFoodHomology`),
              count: matchedCount,
            })
          : debouncedKeyword
            ? t(`${NS}.resultCountQuery`, {
                query: debouncedKeyword,
                count: matchedCount,
              })
            : categoryId
              ? t(`${NS}.resultCountFiltered`, {
                  name: activeCategoryName,
                  count: matchedCount,
                })
              : t(`${NS}.resultCountAll`, {
                  count: overview?.catalogTotalHerbs ?? 0,
                  categories: categories.length,
                });

  // 「数据说明」是附录：默认收起，页头图例与结果行两处深链都要先展开再滚动，
  // 否则锚点会落进 display:none 的容器里（与参考页同一个坑）。
  const [notesOpen, setNotesOpen] = useState(false);
  const [showBackTop, setShowBackTop] = useState(false);

  useEffect(() => {
    const onScroll = () => setShowBackTop(window.scrollY > 720);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const scrollToId = (id: string) => {
    window.requestAnimationFrame(() => {
      document.getElementById(id)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    });
  };

  const openNotes = () => {
    setNotesOpen(true);
    scrollToId('herb-catalog-notes');
  };

  const openTagLegend = () => {
    setNotesOpen(true);
    scrollToId('herb-tag-legend');
  };

  /** 三个标签图例：色块只用于区分检索标签，不暗示安全性结论 */
  const tagLegend = [
    { key: 'foodHomology', tone: 'foodHomology', label: t(`${NS}.tagFoodHomology`) },
    { key: 'toxic', tone: 'toxic', label: t(`${NS}.tagToxic`) },
    { key: 'unclassified', tone: 'unclassified', label: t(`${NS}.tagUnclassified`) },
  ];

  const renderItems = () => {
    if (itemsQuery.isLoading) {
      // 加载态必须有可读出的状态：只有骨架块时读屏拿不到任何信息
      return (
        <div className="catalog-state" role="status" aria-live="polite" aria-busy="true">
          <p className="catalog-state__text">{t(`${NS}.loadingCatalog`)}</p>
          <CardSkeleton count={8} />
        </div>
      );
    }

    if (itemsQuery.isError) {
      return (
        <div className="catalog-state" role="alert">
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
            description={
              debouncedKeyword
                ? t(`${NS}.emptyDescQuery`, { query: debouncedKeyword })
                : t(`${NS}.emptyDesc`)
            }
            action={
              <div className="catalog-state__actions">
                {debouncedKeyword ? (
                  <Button variant="outline" onClick={() => setKeyword('')}>
                    {t(`${NS}.clearKeywordAction`)}
                  </Button>
                ) : null}
                {categoryId ? (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setCategoryId(null);
                      resetToList();
                    }}
                  >
                    {t(`${NS}.clearFilters`)}
                  </Button>
                ) : null}
                <Button
                  variant="outline"
                  onClick={() => {
                    setKeyword('');
                    setCategoryId(null);
                    setView('category');
                    resetToList();
                  }}
                >
                  {t(`${NS}.clearSearchAction`)}
                </Button>
              </div>
            }
          />
        </div>
      );
    }

    const heading = debouncedKeyword
      ? t(`${NS}.searchResultTitle`)
      : view === 'foodHomology'
        ? t(`${NS}.foodHomologyTitle`)
        : categoryId
          ? categoryLabel(categoryId)
          : t(`${NS}.filterAll`);
    const headingLang = debouncedKeyword || view === 'foodHomology' || !isZh ? undefined : 'zh-CN';

    return (
      <section className="catalog-section" aria-labelledby="herb-items-title">
        <div className="catalog-section__head">
          <span className="catalog-section__index" aria-hidden="true">
            01
          </span>
          <h2 id="herb-items-title" className="catalog-section__title" lang={headingLang}>
            {heading}
          </h2>
        </div>
        <div className="catalog-plate">
          <ul className="catalog-grid catalog-grid--list">
            {items.map((item) => (
              <li key={item.catalogItemId}>
                <CatalogCard
                  item={localizeItem(item)}
                  to={localePath(`${ROUTE}/${item.catalogItemId}`, i18n.language)}
                  lang={i18n.language}
                  openLabel={t(`${NS}.title`)}
                />
              </li>
            ))}
          </ul>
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
        <div className="catalog-state" role="status" aria-live="polite" aria-busy="true">
          <p className="catalog-state__text">{t(`${NS}.loadingCatalog`)}</p>
          <CardSkeleton count={8} />
        </div>
      );
    }

    if (overviewQuery.isError) {
      return (
        <div className="catalog-state" role="alert">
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
      <section className="catalog-section" aria-labelledby="herb-directory-title">
        <div className="catalog-section__head">
          <span className="catalog-section__index" aria-hidden="true">
            01
          </span>
          <h2 id="herb-directory-title" className="catalog-section__title">
            {t(`${NS}.categoryOverviewTitle`)}
          </h2>
          <span className="catalog-section__count">
            {t(`${NS}.sectionCount`, { count: categories.length })}
          </span>
        </div>
        <p className="catalog-section__desc">{t(`${NS}.categoryOverviewDesc`)}</p>
        <div className="catalog-plate">
          <ul className="catalog-grid catalog-grid--list">
            {categories.map((category) => (
              <li key={category.catalogCategoryId}>
                <button
                  type="button"
                  className="catalog-dir-card"
                  aria-label={`${t(`${NS}.browseCategory`)}: ${categoryLabel(category.catalogCategoryId)}`}
                  onClick={() => {
                    setCategoryId(category.catalogCategoryId);
                    resetToList();
                  }}
                >
                  <span className="catalog-dir-card__name" lang={isZh ? undefined : 'zh-CN'}>
                    {categoryLabel(category.catalogCategoryId)}
                  </span>
                  <span className="catalog-dir-card__count">
                    {t(`${NS}.dirCount`, { count: category.catalogCategoryCount })}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>
    );
  };

  const tagLegendTitle = t(`${NS}.tagLegendTitle`);

  return (
    <div className="catalog-page catalog-page--herb">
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
        variant="editorial"
        eyebrow={t(`${NS}.eyebrow`)}
        composition={overview ? t(`${NS}.composition`, { count: categories.length }) : ''}
        title={t(`${NS}.title`)}
        subtitle={t(`${NS}.subtitle`)}
        stats={stats}
        sourceLabel={t(`${NS}.sourceLabel`)}
        sourceValue={
          overview?.catalogSource
            ? t(`${NS}.sourceValue`, { source: overview.catalogSource })
            : '—'
        }
      >
        {/* 合规提示常驻：标签只表示数据源属性，不等于安全性或疗效结论 */}
        <p className="catalog-legend__caveat">{t(`${NS}.caveat`)}</p>

        <div className="catalog-legend">
          <div className="catalog-legend__head">
            <h2 className="catalog-legend__title">{t(`${NS}.legendTitle`)}</h2>
            <button type="button" className="catalog-legend__jump" onClick={openTagLegend}>
              {t(`${NS}.legendJump`)}
            </button>
          </div>
          <ul className="catalog-legend__list catalog-legend__list--3">
            {tagLegend.map((entry) => (
              <li
                key={entry.key}
                className="catalog-legend__item catalog-legend__item--herb"
                data-tag-tone={entry.tone}
              >
                <span className="catalog-legend__swatch" aria-hidden="true" />
                <span className="ev-tier__name">{entry.label}</span>
              </li>
            ))}
          </ul>
        </div>
      </CatalogHeader>

      {/* 吸顶组：收起态把「工具栏 + 分类轨」一起钉在顶部，滚到条目中部仍能改分类；
          展开态取消吸顶（7 行 300px+ 的吸顶区会盖住结果），此时只有工具栏自己
          继续吸顶（catalog-toolbar--sticky 未移除）。 */}
      <div
        className={`catalog-sticky-group${railExpanded ? '' : ' catalog-sticky-group--pinned'}`}
      >
      <div
        className="catalog-toolbar catalog-toolbar--sticky"
        aria-busy={itemsQuery.isFetching || keyword !== debouncedKeyword}
      >
        <div className="catalog-toolbar__row">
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
          <div className="catalog-viewswitch" role="group" aria-label={t(`${NS}.viewLabel`)}>
            <button
              type="button"
              className={`catalog-viewswitch__btn${
                view === 'category' ? ' catalog-viewswitch__btn--active' : ''
              }`}
              aria-pressed={view === 'category'}
              onClick={() => switchView('category')}
            >
              {t(`${NS}.viewByCategory`)}
            </button>
            <button
              type="button"
              className={`catalog-viewswitch__btn${
                view === 'foodHomology' ? ' catalog-viewswitch__btn--active' : ''
              }`}
              aria-pressed={view === 'foodHomology'}
              onClick={() => switchView('foodHomology')}
            >
              {t(`${NS}.viewByFoodHomology`)}
            </button>
          </div>
        </div>
      </div>

      {/* 分类轨：54 个分类收成一行，其余藏进横滑与「全部分类」开关 */}
      {view === 'category' ? (
        <CatalogCategoryRail
          categories={railOptions}
          activeId={categoryId}
          onSelect={(id) => {
            setCategoryId(id);
            resetToList();
          }}
          allLabel={t(`${NS}.filterAll`)}
          label={t(`${NS}.filterLabel`)}
          collapsible={{
            limit: RAIL_VISIBLE,
            expandLabel: t(`${NS}.expandCategories`, { count: categories.length }),
            collapseLabel: t(`${NS}.collapseCategories`),
          }}
          onExpandedChange={setRailExpanded}
        />
      ) : null}
      </div>

      {/* 结果行：左侧条目数与当前筛选，右侧数据说明锚点 */}
      <div className="catalog-resultbar">
        <div className="catalog-resultbar__left">
          <p className="catalog-resultbar__count" role="status" aria-live="polite">
            {countText}
          </p>
          {view === 'category' && categoryId ? (
            <div className="catalog-resultbar__filter">
              <span className="catalog-resultbar__chip">{activeCategoryName}</span>
              <button
                type="button"
                className="catalog-resultbar__clear"
                onClick={() => {
                  setCategoryId(null);
                  resetToList();
                }}
              >
                {t(`${NS}.clearFilters`)}
              </button>
            </div>
          ) : null}
        </div>
        <a
          className="catalog-resultbar__notes"
          href="#herb-catalog-notes"
          onClick={(event) => {
            event.preventDefault();
            openNotes();
          }}
        >
          {t(`${NS}.notesJump`)}
        </a>
      </div>

      {showItems ? renderItems() : renderDirectory()}

      <section
        id="herb-catalog-notes"
        className="catalog-notes"
        aria-labelledby="herb-catalog-notes-title"
      >
        <h2 id="herb-catalog-notes-title" className="catalog-notes__title">
          {t(`${NS}.dataNotesTitle`)}
        </h2>

        {/* 口径与来源属附录：默认收起，不横在分类目录与条目网格之间 */}
        <details
          className="catalog-notes__fold"
          open={notesOpen}
          onToggle={(event) => setNotesOpen((event.currentTarget as HTMLDetailsElement).open)}
        >
          <summary className="catalog-notes__fold-summary">{t(`${NS}.dataNotesToggle`)}</summary>

          <div className="catalog-notes__block">
            <h3 className="catalog-notes__block-title">{t(`${NS}.dataNotesScopeTitle`)}</h3>
            <p className="catalog-notes__scope">
              {t(`${NS}.dataNotesScope`, {
                total: overview?.catalogTotalHerbs ?? 0,
                categories: categories.length,
              })}
            </p>
          </div>

          <div className="catalog-notes__block">
            <h3 className="catalog-notes__block-title">{t(`${NS}.dataNotesFieldsTitle`)}</h3>
            <p className="catalog-notes__scope">{t(`${NS}.dataNotesFields`)}</p>
          </div>

          <div className="catalog-notes__block" id="herb-tag-legend">
            <h3 className="catalog-notes__block-title">{tagLegendTitle}</h3>
            <p className="catalog-notes__scope">{t(`${NS}.tagLegendBody`)}</p>
            <div
              className="catalog-value__scroll"
              role="region"
              aria-label={tagLegendTitle}
              // 窄屏下表格横向溢出：容器必须可聚焦，键盘用户才能用方向键读到右侧列
              tabIndex={0}
            >
              <table className="catalog-notes__table" aria-label={tagLegendTitle}>
                <thead>
                  <tr>
                    <th scope="col">{t(`${NS}.tagHeadLabel`)}</th>
                    <th scope="col">{t(`${NS}.tagHeadMeaning`)}</th>
                    <th scope="col">{t(`${NS}.tagHeadUsage`)}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{t(`${NS}.tagFoodHomology`)}</td>
                    <td>{t(`${NS}.tagFoodHomologyDesc`)}</td>
                    <td>{t(`${NS}.tagFoodHomologyUsage`)}</td>
                  </tr>
                  <tr>
                    <td>{t(`${NS}.tagToxic`)}</td>
                    <td>{t(`${NS}.tagToxicDesc`)}</td>
                    <td>{t(`${NS}.tagToxicUsage`)}</td>
                  </tr>
                  <tr>
                    <td>{t(`${NS}.tagUnclassified`)}</td>
                    <td>{t(`${NS}.tagUnclassifiedDesc`)}</td>
                    <td>{t(`${NS}.tagUnclassifiedUsage`)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="catalog-notes__block">
            <h3 className="catalog-notes__block-title">{t(`${NS}.sourceTitle`)}</h3>
            <p className="catalog-notes__scope">{t(`${NS}.disclaimerBody`)}</p>
            <p className="catalog-notes__meta">
              <span className="catalog-notes__meta-label">{t(`${NS}.statVersion`)}</span>
              <span>{overview?.catalogSource || '—'}</span>
            </p>
          </div>

          <p className="catalog-disclaimer__body">{t(`${NS}.zhOriginalNote`)}</p>
        </details>
      </section>

      {/* 54 个分类的目录 + 726 条分页都很长，滚到底后给一个回顶按钮 */}
      {showBackTop ? (
        <button
          type="button"
          className="catalog-backtop-list"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label={t(`${NS}.backToTopList`)}
        >
          <ArrowUp size={18} aria-hidden="true" />
          <span>{t(`${NS}.backToTopList`)}</span>
        </button>
      ) : null}
    </div>
  );
}
