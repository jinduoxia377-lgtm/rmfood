/**
 * PeptideCatalogPage — 食源活性多肽目录页
 *
 * 路由：/peptide-dictionary（及 /en、/de 前缀版本）
 * 访问：公开，无需登录（外壳由 CatalogRouteShell 按登录态切换）
 * 版式参考：https://www.glbiochem.co.jp/zh/peptide-dictionary
 *          —— 分类分组卡片 + 证据四档图例 + 名称/序列/缩写检索
 *
 * 数据来源：src/knowledge/peptide-catalog.json（莱茵研发部附件转录，24 条）。
 * 本页只做检索、分类与版式，数据与文案全部来自 api/catalog.ts、knowledge loader 与 i18n 语言包。
 *
 * 底部「数据说明」区承载数据集级要素：数据集范围、口径说明（`catalogDatasetNote`，
 * 默认收起的可折叠区块）、快照日期、脱敏版本（`catalogSanitizationVersion` /
 * `catalogSanitizedAt` / `catalogDisclosureNotice`）、标注图例（7 条）、证据等级（4 条）、
 * 数据缺口清单（15 条）。
 * 这些表随 `_meta` 由 `loadPeptideCatalogMeta()` 单独加载；`_meta` 缺失时该查询失败，
 * 说明区降级为不渲染表格，不影响条目列表。
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowUp } from 'lucide-react';
import EvidenceTierGauge from '@/components/catalog/EvidenceTierGauge';
import { EVIDENCE_TIER_MAX, type EvidenceTierRank } from '@/pages/peptide-catalog/evidenceTier';
import { useQuery } from '@tanstack/react-query';
import { fetchPeptideCatalog } from '@/api/catalog';
import { usePublicPeptideCategories } from '@/api/publicPeptideCatalog';
import {
  countCatalogItems,
  filterCatalogCategories,
  loadPeptideCatalogI18n,
  loadPeptideCatalogMeta,
  searchCatalogItems,
} from '@/knowledge/peptideCatalog';
import { localePath } from '@/i18n/localePath';
import { useDebounce } from '@/hooks/useDebounce';
import { Button, CardSkeleton, EmptyState } from '@/components/ui';
import CatalogHeader from '@/components/catalog/CatalogHeader';
import CatalogSearchBar from '@/components/catalog/CatalogSearchBar';
import CatalogCategoryRail from '@/components/catalog/CatalogCategoryRail';
import CatalogCard from '@/components/catalog/CatalogCard';
import PageSEO from '@/components/seo/PageSEO';
import PeptideFamilyView from './PeptideFamilyView';
import { PEPTIDE_FAMILY_LINKS, PEPTIDE_UNMAPPED_REASON } from './peptideFamilyLinks';
import type { CatalogCategory } from '@/types/catalog';
import '@/styles/components/catalog-peptide.css';

const NS = 'pages.peptideCatalog';
const ROUTE = '/peptide-dictionary';

/**
 * 分类名的语言策略。
 *
 * 数据层每条分类都带 `catalogCategoryNameEn`（数据源原文），但没有德文名。
 * 五个来源分区是固定集合，直接用界面文案（三语齐全），比英文数据值更符合界面语言；
 * 其余分类（未来可能新增）才回退英文名，英文名也缺失时回落中文数据值，
 * 此时必须标 `lang="zh-CN"` 让屏幕阅读器按中文发音。
 */
const PARTITION_LABEL_KEYS: Record<string, string> = {
  milk: 'familyPartitionMilk',
  plant: 'familyPartitionPlant',
  animal: 'familyPartitionAnimal',
  aquatic: 'familyPartitionAquatic',
  other: 'familyPartitionOther',
};

/** 五个固定来源分区的界面描述（en/de 用译文，zh 优先数据原文） */
const PARTITION_DESC_KEYS: Record<string, string> = {
  milk: 'partitionDescMilk',
  plant: 'partitionDescPlant',
  animal: 'partitionDescAnimal',
  aquatic: 'partitionDescAquatic',
  other: 'partitionDescOther',
};

function categoryNameOf(
  category: CatalogCategory,
  isZh: boolean,
  t: (key: string) => string,
): { text: string; lang?: string } {
  const labelKey = PARTITION_LABEL_KEYS[category.catalogCategoryId];
  if (!isZh && labelKey) {
    return { text: t(`${NS}.${labelKey}`) };
  }
  if (!isZh && category.catalogCategoryNameEn) {
    return { text: category.catalogCategoryNameEn };
  }
  return { text: category.catalogCategoryName, lang: 'zh-CN' };
}

/** 数据表统一的可访问名称 + 窄屏横向滚动容器 */
function NotesTable({
  label,
  wide,
  children,
}: {
  label: string;
  wide?: 'evidence' | 'gaps';
  children: ReactNode;
}) {
  return (
    <div
      className="catalog-value__scroll"
      role="region"
      aria-label={label}
      // 窄屏下表格横向溢出：容器必须可聚焦，键盘用户才能用方向键读到右侧列
      tabIndex={0}
    >
      <table
        className={`catalog-notes__table${wide ? ` catalog-notes__table--${wide}` : ''}`}
        aria-label={label}
      >
        {children}
      </table>
    </div>
  );
}

export default function PeptideCatalogPage() {
  const { t, i18n } = useTranslation();
  const isZh = i18n.language.toLowerCase().startsWith('zh');
  const [keyword, setKeyword] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const debouncedKeyword = useDebounce(keyword, 250);

  // 视图：按来源（默认）/ 按蛋白家族，写入 URL query（?view=family），刷新后仍生效。
  // 两个视图共用同一批 24 条辞条，只是分组维度不同，不再是页面上两块独立内容。
  const [searchParams, setSearchParams] = useSearchParams();
  const view: 'source' | 'family' = searchParams.get('view') === 'family' ? 'family' : 'source';
  const publicCategoriesQuery = usePublicPeptideCategories();

  const setView = (next: 'source' | 'family') => {
    const params = new URLSearchParams(searchParams);
    if (next === 'family') params.set('view', 'family');
    else params.delete('view');
    setSearchParams(params, { replace: true });
  };

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['catalog', 'peptide'],
    queryFn: fetchPeptideCatalog,
    staleTime: Infinity,
  });

  // 数据集元信息（快照日期 / 范围 / 三张说明表）
  const { data: meta } = useQuery({
    queryKey: ['catalog', 'peptide', 'meta'],
    queryFn: loadPeptideCatalogMeta,
    staleTime: Infinity,
  });

  /** 数据层翻译（en/de 卡片摘要、来源、证据标签、数据说明）；缺失时回退中文。 */
  const { data: translation } = useQuery({
    queryKey: ['catalog', 'peptide', 'i18n', i18n.language],
    queryFn: () => loadPeptideCatalogI18n(i18n.language),
    staleTime: Infinity,
  });

  const categories = useMemo(() => {
    if (!data) return [];
    const base = filterCatalogCategories(data, categoryId, searchCatalogItems(data, debouncedKeyword));
    if (!translation) return base;
    return base.map((category) => ({
      ...category,
      catalogCategoryItems: category.catalogCategoryItems.map((item) => {
        const tr = translation.items[item.catalogItemCode];
        return {
          ...item,
          catalogItemSummary: tr?.summary ?? item.catalogItemSummary,
          catalogItemSource: tr?.source ?? item.catalogItemSource,
          catalogItemTags: (item.catalogItemTags ?? []).map((tag) => ({
            ...tag,
            catalogTagLabel: translation.tags[tag.catalogTagLabel] ?? tag.catalogTagLabel,
          })),
        };
      }),
    }));
  }, [data, categoryId, debouncedKeyword, translation]);

  /**
   * 关键词命中的各分组条数：筛选条上的数字要跟着检索变，
   * 否则输入 ACE 后结果只剩 8 条、chip 仍写「全部 60 / 乳源 5」。
   * 这里只按关键词过滤、不带分类筛选，避免选中某类后其它类都显示 0。
   */
  const matchedCountByCategory = useMemo(() => {
    if (!data) return null;
    const matched = filterCatalogCategories(data, null, searchCatalogItems(data, debouncedKeyword));
    return new Map(matched.map((category) => [category.catalogCategoryId, category.catalogCategoryItems.length]));
  }, [data, debouncedKeyword]);

  const railOptions = useMemo(
    () =>
      data
        ? data.catalogCategories.map((category) => ({
            id: category.catalogCategoryId,
            // 五个来源分区直接用界面分区文案（三语齐全）；未知分类才回退数据英文名/中文名
            name: categoryNameOf(category, isZh, t).text,
            count:
              matchedCountByCategory?.get(category.catalogCategoryId) ??
              category.catalogCategoryItems.length,
          }))
        : [],
    [data, isZh, t, matchedCountByCategory],
  );

  const metaLang = translation ? i18n.language : 'zh-CN';

  const matchedCount = categories.reduce((sum, category) => sum + category.catalogCategoryItems.length, 0);

  const stats = [
    { label: t(`${NS}.statCategories`), value: data ? String(data.catalogCategories.length) : '—' },
    {
      label: t(`${NS}.statItems`),
      value: data ? String(countCatalogItems(data)) : '—',
    },
    { label: t(`${NS}.statVersion`), value: data?.catalogDatasetVersion ?? '—' },
  ];

  /**
   * 刊头只留四档短名（与卡片证据档标签同一套词），并带等级刻度：
   * 顺序就是档位高低，4 段刻度让「临床已证实」与「仅临床前研究」一眼可数，
   * 不必再靠四个语义色去猜哪个更强。长定义只在「数据说明」的证据等级表里讲。
   */
  const tierChips = [
    { key: 'clinical', rank: 4 as EvidenceTierRank, short: t(`${NS}.evidenceTierClinical`) },
    { key: 'rct', rank: 3 as EvidenceTierRank, short: t(`${NS}.evidenceTierRct`) },
    { key: 'limited', rank: 2 as EvidenceTierRank, short: t(`${NS}.evidenceTierLimited`) },
    { key: 'preclinical', rank: 1 as EvidenceTierRank, short: t(`${NS}.evidenceTierPreclinical`) },
  ];

  /** 数据集总条数：筛选时用于「x 条（共 y 条）」 */
  const totalCount = data ? countCatalogItems(data) : 0;

  /**
   * 家族视图的分组条数。
   *
   * 家族关联是人工编排的边，不是数据自带关系；若只数「已挂家族」的条目，
   * 结果计数会与页面上真正渲染出的卡片数不一致（此前 60 vs 47）。
   * 这里按渲染口径算：已挂家族 + 未归入家族，两者相加必须等于数据集总数。
   */
  const familyCounts = useMemo(() => {
    if (!data) return { mapped: 0, unmapped: 0, total: 0 };
    const allCodes = new Set(
      data.catalogCategories.flatMap((category) =>
        category.catalogCategoryItems.map((item) => item.catalogItemCode),
      ),
    );
    const mapped = new Set<string>();
    for (const [code, links] of Object.entries(PEPTIDE_FAMILY_LINKS)) {
      if (links.length > 0 && allCodes.has(code)) mapped.add(code);
    }
    const unmapped = new Set(
      Object.keys(PEPTIDE_UNMAPPED_REASON).filter((code) => allCodes.has(code) && !mapped.has(code)),
    );
    return { mapped: mapped.size, unmapped: unmapped.size, total: allCodes.size };
  }, [data]);

  const localizedMeta = useMemo(() => {
    if (!meta || !translation) return meta;
    const m = translation.meta;
    return {
      ...meta,
      catalogDatasetScope: m.datasetScope || meta.catalogDatasetScope,
      catalogDatasetNote: m.datasetNote || meta.catalogDatasetNote,
      catalogDisclosureNotice: m.disclosureNotice || meta.catalogDisclosureNotice,
      catalogAnnotationLegend: (meta.catalogAnnotationLegend ?? []).map((entry) => ({
        ...entry,
        catalogLegendKey: translation.markers?.[entry.catalogLegendKey] ?? entry.catalogLegendKey,
        catalogLegendMeaning:
          m.annotationLegend[entry.catalogLegendKey]?.meaning || entry.catalogLegendMeaning,
        catalogLegendUsage:
          m.annotationLegend[entry.catalogLegendKey]?.usage || entry.catalogLegendUsage,
      })),
      catalogEvidenceLegend: (meta.catalogEvidenceLegend ?? []).map((entry) => ({
        ...entry,
        catalogEvidenceMeaning:
          m.evidenceLegend[entry.catalogEvidenceGrade]?.meaning || entry.catalogEvidenceMeaning,
        catalogEvidenceChinaClaimable:
          m.evidenceLegend[entry.catalogEvidenceGrade]?.chinaClaimable ||
          entry.catalogEvidenceChinaClaimable,
        catalogEvidenceHandling:
          m.evidenceLegend[entry.catalogEvidenceGrade]?.handling || entry.catalogEvidenceHandling,
      })),
      catalogDataGaps: (meta.catalogDataGaps ?? []).map((gap) => ({
        ...gap,
        catalogGapItem: m.dataGaps[gap.catalogGapId]?.item || gap.catalogGapItem,
        catalogGapStatus: m.dataGaps[gap.catalogGapId]?.status || gap.catalogGapStatus,
        catalogGapImpact: m.dataGaps[gap.catalogGapId]?.impact || gap.catalogGapImpact,
        catalogGapAction: m.dataGaps[gap.catalogGapId]?.action || gap.catalogGapAction,
      })),
    };
  }, [meta, translation]);

  const annotationLegend = localizedMeta?.catalogAnnotationLegend ?? [];
  const evidenceLegend = localizedMeta?.catalogEvidenceLegend ?? [];
  const dataGaps = localizedMeta?.catalogDataGaps ?? [];
  const ingredientAxis = localizedMeta?.catalogIngredientAxis ?? [];
  const ingredientAxisNote = localizedMeta?.catalogIngredientAxisNote ?? '';
  const datasetScope = localizedMeta?.catalogDatasetScope ?? '';
  const datasetNote = localizedMeta?.catalogDatasetNote ?? '';
  const snapshotDate = localizedMeta?.catalogSnapshotDate ?? '';
  const sanitizationVersion = localizedMeta?.catalogSanitizationVersion ?? '';
  const sanitizedAt = localizedMeta?.catalogSanitizedAt ?? '';
  const disclosureNotice = localizedMeta?.catalogDisclosureNotice ?? '';

  const activeCategoryName = categoryId
    ? railOptions.find((option) => option.id === categoryId)?.name ?? ''
    : '';

  // 「数据说明」折叠区由页面控制开合：刊头与结果行的深链要先打开它再滚动，
  // 否则锚点落到一个 display:none 的容器里（此前桌面端链接被隐藏、移动端点开无反应）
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

  /** 四档定义深链：展开数据说明并滚到证据等级表 */
  const openEvidenceTable = () => {
    setNotesOpen(true);
    scrollToId('evidence-grade-table');
  };

  /** 数据说明深链：展开并滚到区块起点 */
  const openNotes = () => {
    setNotesOpen(true);
    scrollToId('peptide-catalog-notes');
  };

  return (
    <div className="catalog-page catalog-page--peptide">
      {/* GEO：目录页三语各有独立 URL，canonical 自指 + hreflang 互指（PageSEO localized） */}
      <PageSEO
        path={ROUTE}
        localized
        title={t(`${NS}.title`)}
        description={t(`${NS}.subtitle`)}
        keywords={t(`${NS}.title`)}
        type="CollectionPage"
      />
      <CatalogHeader
        variant="editorial"
        eyebrow={t(`${NS}.eyebrow`)}
        composition={t(`${NS}.composition`)}
        title={t(`${NS}.title`)}
        subtitle={t(`${NS}.subtitle`)}
        stats={stats}
        sourceLabel={t(`${NS}.sourceLabel`)}
        sourceValue={translation?.meta.datasetSource || data?.catalogDatasetSource || '—'}
        sourceLang={translation?.meta.datasetSource ? i18n.language : 'zh-CN'}
      >
        {/* 合规提示常驻：证据档只表示研究证据强度，不等于中国可标功效 */}
        <p className="catalog-legend__caveat">{t(`${NS}.evidenceCaveat`)}</p>

        <div className="catalog-legend">
          <div className="catalog-legend__head">
            <h2 className="catalog-legend__title">{t(`${NS}.evidenceLegendTitle`)}</h2>
            <button type="button" className="catalog-legend__jump" onClick={openEvidenceTable}>
              {t(`${NS}.notesJumpEvidence`)}
            </button>
          </div>
          <ul className="catalog-legend__list">
            {tierChips.map((level) => (
              <li
                key={level.key}
                className="ev-tier catalog-legend__item"
                data-tier-rank={level.rank}
              >
                <EvidenceTierGauge
                  rank={level.rank}
                  size="md"
                  srLabel={t(`${NS}.tierRankSr`, { rank: level.rank })}
                />
                <span className="ev-tier__name">{level.short}</span>
              </li>
            ))}
          </ul>
        </div>
      </CatalogHeader>

      <div
        className={`catalog-toolbar${view === 'source' ? ' catalog-toolbar--sticky' : ''}`}
        aria-busy={isLoading || keyword !== debouncedKeyword}
      >
        <div className="catalog-toolbar__row">
          <CatalogSearchBar
            value={keyword}
            onChange={setKeyword}
            placeholder={t(`${NS}.searchPlaceholder`)}
            label={t(`${NS}.searchLabel`)}
            clearLabel={t(`${NS}.clearSearch`)}
          />
          <div className="catalog-viewswitch" role="group" aria-label={t(`${NS}.viewLabel`)}>
            <button
              type="button"
              className={`catalog-viewswitch__btn${view === 'source' ? ' catalog-viewswitch__btn--active' : ''}`}
              aria-pressed={view === 'source'}
              onClick={() => setView('source')}
            >
              {t(`${NS}.viewBySource`)}
            </button>
            <button
              type="button"
              className={`catalog-viewswitch__btn${view === 'family' ? ' catalog-viewswitch__btn--active' : ''}`}
              aria-pressed={view === 'family'}
              onClick={() => setView('family')}
            >
              {t(`${NS}.viewByFamily`)}
            </button>
          </div>
        </div>
        {view === 'source' ? (
          <CatalogCategoryRail
            categories={railOptions}
            activeId={categoryId}
            onSelect={setCategoryId}
            allLabel={t(`${NS}.filterAll`)}
            label={t(`${NS}.filterLabel`)}
          />
        ) : null}
        {/* 结果行：唯一一处 live region；条数、当前筛选与数据说明入口都收在这一行 */}
        <div className="catalog-toolbar__meta">
          <p className="catalog-resultbar__count" role="status" aria-live="polite">
            {isLoading
              ? t(`${NS}.loadingCatalog`)
              : keyword !== debouncedKeyword
                ? t(`${NS}.searching`)
                : view === 'family'
                  ? t(`${NS}.familyResultCount`, {
                      total: familyCounts.total,
                      mapped: familyCounts.mapped,
                      unmapped: familyCounts.unmapped,
                    })
                  : categoryId
                    ? t(`${NS}.resultCountFiltered`, {
                        name: activeCategoryName,
                        count: matchedCount,
                        total: totalCount,
                      })
                    : t(`${NS}.resultCount`, { count: matchedCount })}
          </p>
          {view === 'source' && categoryId ? (
            <div className="catalog-resultbar__filter">
              <span className="catalog-resultbar__chip">{activeCategoryName}</span>
              <button
                type="button"
                className="catalog-resultbar__clear"
                onClick={() => setCategoryId(null)}
              >
                {t(`${NS}.clearFilters`)}
              </button>
            </div>
          ) : null}
          <a
            className="catalog-resultbar__notes"
            href="#peptide-catalog-notes"
            onClick={(event) => {
              event.preventDefault();
              openNotes();
            }}
          >
            {t(`${NS}.notesJump`)}
          </a>
        </div>
      </div>

      {isLoading ? (
        // 加载态必须有可读出的状态：此前只有 8 个骨架块，读屏拿不到任何信息
        <div className="catalog-state" role="status" aria-live="polite" aria-busy="true">
          <p className="catalog-state__text">{t(`${NS}.loadingCatalog`)}</p>
          <CardSkeleton count={8} />
        </div>
      ) : isError ? (
        <div className="catalog-state" role="alert">
          <EmptyState
            variant="error"
            title={t(`${NS}.errorTitle`)}
            description={t(`${NS}.errorDesc`)}
            action={<Button onClick={() => refetch()}>{t(`${NS}.retry`)}</Button>}
          />
        </div>
      ) : matchedCount === 0 ? (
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
                  <Button variant="outline" onClick={() => setCategoryId(null)}>
                    {t(`${NS}.clearFilters`)}
                  </Button>
                ) : null}
                <Button
                  variant="outline"
                  onClick={() => {
                    setKeyword('');
                    setCategoryId(null);
                  }}
                >
                  {t(`${NS}.clearSearchAction`)}
                </Button>
              </div>
            }
          />
        </div>
      ) : view === 'family' ? (
        <PeptideFamilyView
          families={publicCategoriesQuery.data?.categories ?? []}
          categories={categories}
          lang={i18n.language}
        />
      ) : (
        categories.map((category, index) => {
          const sectionLabel = categoryNameOf(category, isZh, t);
          const translatedDescKey = PARTITION_DESC_KEYS[category.catalogCategoryId];
          const translatedDesc = translatedDescKey ? t(`${NS}.${translatedDescKey}`) : '';
          const desc = isZh
            ? category.catalogCategoryDesc || translatedDesc
            : translatedDesc || category.catalogCategoryDesc;
          const descLang = isZh || !translatedDesc ? 'zh-CN' : undefined;
          return (
            <section
              key={category.catalogCategoryId}
              id={`section-${category.catalogCategoryId}`}
              aria-labelledby={`section-${category.catalogCategoryId}-title`}
              className="catalog-section"
            >
              <div className="catalog-section__head">
                <span className="catalog-section__index" aria-hidden="true">
                  {String(index + 1).padStart(2, '0')}
                </span>
                {/* en/de 用界面分类名；回落中文时标 zh-CN（数据值，不是界面文案） */}
                <h2
                  id={`section-${category.catalogCategoryId}-title`}
                  className="catalog-section__title"
                  lang={sectionLabel.lang}
                >
                  {sectionLabel.text}
                </h2>
                <span className="catalog-section__count">
                  {t(`${NS}.sectionCount`, { count: category.catalogCategoryItems.length })}
                </span>
              </div>
              {desc ? (
                // zh 用数据源原文；en/de 优先界面译文，缺译文时回落中文原文并标 zh-CN
                <p className="catalog-section__desc" lang={descLang}>
                  {desc}
                </p>
              ) : null}
              <div className="catalog-plate">
                <ul className="catalog-grid catalog-grid--list">
                  {category.catalogCategoryItems.map((item) => (
                    <li key={item.catalogItemId}>
                      <CatalogCard
                        variant="index"
                        contentLang={metaLang}
                        item={item}
                        to={localePath(`${ROUTE}/${item.catalogItemId}`, i18n.language)}
                        lang={i18n.language}
                        openLabel={t(`${NS}.openEntry`)}
                        sourceLabel={t(`${NS}.sourcePrefix`)}
                        tierLabel={t(`${NS}.cardTierLabel`)}
                        tierSrLabel={t(`${NS}.tierRankSr`)}
                        // 多肽数据里的 catalogItemAlias 存的是「代表序列/组成」，不是别名；
                        // 序列已在详情 fact 组展示，列表卡不再以「别名」语义重复展示。
                        showAlias={false}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          );
        })
      )}

      {data ? (
        <section
          id="peptide-catalog-notes"
          className="catalog-notes"
          aria-labelledby="peptide-catalog-notes-title"
        >
          <h2 id="peptide-catalog-notes-title" className="catalog-notes__title">
            {t(`${NS}.dataNotesTitle`)}
          </h2>

          {/* 口径与来源属附录：默认收起，不再横在条目列表与家族视图之间 */}
          <details
            className="catalog-notes__fold"
            open={notesOpen}
            onToggle={(event) => setNotesOpen((event.currentTarget as HTMLDetailsElement).open)}
          >
            <summary className="catalog-notes__fold-summary">
              {t(`${NS}.dataNotesToggle`)}
            </summary>

          {datasetScope ? (
            <div className="catalog-notes__block">
              <h3 className="catalog-notes__block-title">{t(`${NS}.dataNotesScopeTitle`)}</h3>
              <p className="catalog-notes__scope" lang={metaLang}>
                {datasetScope}
              </p>
            </div>
          ) : null}

          {datasetNote ? (
            // 口径说明：唯一披露「未纳入 S8 专家分工 / R2·R3·R4 其余正文 / GLBiochem 辞条」
            // 「S1 与 docx 依据并存」「S5 与 docx 目标标准并存」「S2 只列 23 条」的文本。
            // 默认收起：原生 <details>/<summary> 支持键盘 Enter/Space 展开，无需额外 JS。
            <details className="catalog-notes__details">
              <summary className="catalog-notes__details-summary">
                {t(`${NS}.datasetNoteTitle`)}
              </summary>
              <p className="catalog-notes__details-body" lang={metaLang}>
                {datasetNote}
              </p>
            </details>
          ) : null}

          <p className="catalog-notes__meta">
            <span className="catalog-notes__meta-label">{t(`${NS}.dataNotesSnapshotLabel`)}</span>
            {snapshotDate ? <time dateTime={snapshotDate}>{snapshotDate}</time> : <span>—</span>}
          </p>

          {sanitizationVersion || sanitizedAt || disclosureNotice ? (
            // 脱敏版本小节：工艺信息只公开概括表述，这里显式给出「哪些维度未公开」，
            // 避免访客误以为工艺信息完整（方案 §3.6 的列表页披露位）。
            <div className="catalog-notes__block">
              <h3 className="catalog-notes__block-title">
                {t(`${NS}.dataNotesSanitizationTitle`)}
              </h3>
              {sanitizationVersion || sanitizedAt ? (
                <p className="catalog-notes__scope">
                  {t(`${NS}.dataNotesSanitizationBody`, {
                    version: sanitizationVersion || '—',
                    at: sanitizedAt || '—',
                  })}
                </p>
              ) : null}
              {disclosureNotice ? (
                // 数据层固定披露文案（中文原文），与上方界面文案并列展示
                <p className="catalog-notes__scope" lang={metaLang}>
                  {disclosureNotice}
                </p>
              ) : null}
            </div>
          ) : null}

          {annotationLegend.length > 0 ? (
            <div className="catalog-notes__block">
              <h3 className="catalog-notes__block-title">{t(`${NS}.annotationLegendTitle`)}</h3>
              <NotesTable label={t(`${NS}.annotationLegendTitle`)}>
                <thead>
                  <tr>
                    <th scope="col">{t(`${NS}.legendKeyHead`)}</th>
                    <th scope="col">{t(`${NS}.legendMeaningHead`)}</th>
                    <th scope="col">{t(`${NS}.legendUsageHead`)}</th>
                  </tr>
                </thead>
                <tbody>
                  {annotationLegend.map((entry, index) => (
                    <tr key={`${entry.catalogLegendKey}-${index}`}>
                      <td lang={metaLang}>{entry.catalogLegendKey}</td>
                      <td lang={metaLang}>{entry.catalogLegendMeaning}</td>
                      <td lang={metaLang}>{entry.catalogLegendUsage}</td>
                    </tr>
                  ))}
                </tbody>
              </NotesTable>
            </div>
          ) : null}

          {evidenceLegend.length > 0 ? (
            <div className="catalog-notes__block" id="evidence-grade-table">
              <h3 className="catalog-notes__block-title">{t(`${NS}.evidenceGradeTableTitle`)}</h3>
              {/* 四档的完整定义只在这里讲一次；刊头只留短名与合规提示 */}
              <p className="catalog-notes__scope">{t(`${NS}.evidenceLegendBody`)}</p>
              <NotesTable label={t(`${NS}.evidenceGradeTableTitle`)} wide="evidence">
                <thead>
                  <tr>
                    <th scope="col">{t(`${NS}.evidenceGradeHead`)}</th>
                    <th scope="col">{t(`${NS}.evidenceMeaningHead`)}</th>
                    <th scope="col">{t(`${NS}.evidenceChinaClaimableHead`)}</th>
                    <th scope="col">{t(`${NS}.evidenceHandlingHead`)}</th>
                  </tr>
                </thead>
                <tbody>
                  {evidenceLegend.map((entry, index) => (
                    <tr key={`${entry.catalogEvidenceGrade}-${index}`}>
                      <td
                        lang={metaLang}
                        className="ev-tier catalog-notes__grade"
                        data-tier-rank={(EVIDENCE_TIER_MAX - index) as EvidenceTierRank}
                      >
                        <EvidenceTierGauge
                          rank={(EVIDENCE_TIER_MAX - index) as EvidenceTierRank}
                          size="sm"
                          srLabel={t(`${NS}.tierRankSr`, { rank: EVIDENCE_TIER_MAX - index })}
                        />
                        <span className="ev-tier__name">
                          {translation?.tags[entry.catalogEvidenceGrade] ?? entry.catalogEvidenceGrade}
                        </span>
                      </td>
                      <td lang={metaLang}>{entry.catalogEvidenceMeaning}</td>
                      <td lang={metaLang}>{entry.catalogEvidenceChinaClaimable}</td>
                      <td lang={metaLang}>{entry.catalogEvidenceHandling}</td>
                    </tr>
                  ))}
                </tbody>
              </NotesTable>
            </div>
          ) : null}

          {dataGaps.length > 0 ? (
            <div className="catalog-notes__block">
              <h3 className="catalog-notes__block-title">{t(`${NS}.dataGapsTitle`)}</h3>
              <NotesTable label={t(`${NS}.dataGapsTitle`)} wide="gaps">
                <thead>
                  <tr>
                    <th scope="col">{t(`${NS}.gapIdHead`)}</th>
                    <th scope="col">{t(`${NS}.gapItemHead`)}</th>
                    <th scope="col">{t(`${NS}.gapStatusHead`)}</th>
                    <th scope="col">{t(`${NS}.gapImpactHead`)}</th>
                    <th scope="col">{t(`${NS}.gapActionHead`)}</th>
                    <th scope="col">{t(`${NS}.gapPriorityHead`)}</th>
                  </tr>
                </thead>
                <tbody>
                  {dataGaps.map((entry, index) => {
                    const isP0 = entry.catalogGapPriority === '高';
                    return (
                      // P0 只做「首列细色条 + 优先级胶囊」的克制强调，不整行铺告警色
                      <tr
                        key={`${entry.catalogGapId}-${index}`}
                        className={isP0 ? 'catalog-notes__row--p0' : undefined}
                      >
                        <td lang="zh-CN">{entry.catalogGapId}</td>
                        <td lang={metaLang}>{entry.catalogGapItem}</td>
                        <td lang={metaLang}>{entry.catalogGapStatus}</td>
                        <td lang={metaLang}>{entry.catalogGapImpact}</td>
                        <td lang={metaLang}>{entry.catalogGapAction}</td>
                        <td>
                          <span
                            className={`catalog-notes__priority${
                              isP0 ? ' catalog-notes__priority--p0' : ''
                            }`}
                          >
                            {translation?.priorities[entry.catalogGapPriority] ?? entry.catalogGapPriority}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </NotesTable>
            </div>
          ) : null}

          {ingredientAxis.length > 0 ? (
            <div className="catalog-notes__block">
              <h3 className="catalog-notes__block-title">{t(`${NS}.ingredientAxisTitle`)}</h3>
              <NotesTable label={t(`${NS}.ingredientAxisTitle`)} wide="gaps">
                <thead>
                  <tr>
                    <th scope="col">{t(`${NS}.ingredientNameHead`)}</th>
                    <th scope="col">{t(`${NS}.ingredientCodesHead`)}</th>
                    <th scope="col">{t(`${NS}.ingredientEvidenceHead`)}</th>
                  </tr>
                </thead>
                <tbody>
                  {ingredientAxis.map((entry) => (
                    <tr key={entry.catalogIngredientDbId}>
                      <td lang="zh-CN">{entry.catalogIngredientName}</td>
                      <td lang="zh-CN">{entry.catalogIngredientCodes.join('、')}</td>
                      <td>
                        {t(`${NS}.ingredientEvidenceCell`, {
                          lit: entry.catalogIngredientLiteratureCount,
                          syn: entry.catalogIngredientSyntheticCount,
                        })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </NotesTable>
              {ingredientAxisNote ? (
                <p className="catalog-notes__scope" lang={metaLang}>
                  {ingredientAxisNote}
                </p>
              ) : null}
            </div>
          ) : null}

          <p className="catalog-disclaimer__body">{t(`${NS}.zhOriginalNote`)}</p>
          </details>
        </section>
      ) : null}

      {/* 60 条卡片约 6 300px（移动端 18 000px），滚到底后给一个回顶按钮 */}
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
