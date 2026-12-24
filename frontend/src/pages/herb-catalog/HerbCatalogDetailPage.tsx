/**
 * HerbCatalogDetailPage — 中药材详情页
 *
 * 路由：/herb-dictionary/:id（RMCHM 主键，如 1929；含 /en、/de 前缀版本）
 * 访问：公开，无需登录
 * 版式参考：https://www.glbiochem.co.jp/zh/dictionary/soy-peptide
 *
 * 数据来源：
 * - 条目主体：GET /api/v1/databases/rmchm/herbs/{id}（api/catalog.ts 的 fetchHerbCatalogItem）；
 * - 成分 / 靶点 / 疾病：GET /api/v1/databases/rmchm/herbs/{id}/relations，读 RMCHM 真实明细表，
 *   计数为后端 SELECT COUNT(*) 实算（不用 rmchm_herbs.*_count 那三列失真计数）；
 * - 药食同源公告：GET /api/v1/databases/cfam/herbs，按 name_cn 精确匹配。
 * 所有数据源未收录时只提示「暂未收录」，不回填、不推断。
 * 「同类药材」按该条目的功效分类再拉一页（page_size=6），服务端过滤，不在前端伪造相似度。
 */
import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import {
  HERB_RELATIONS_LIMIT,
  UNCLASSIFIED,
  fetchHerbCatalogItem,
  fetchHerbCatalogItems,
  fetchHerbImageUrl,
  fetchHerbOfficialInfo,
  fetchHerbRelations,
  isHerbObOver100,
  mapHerbOfficialFields,
  mapHerbRelationsFields,
} from '@/api/catalog';
import { localePath } from '@/i18n/localePath';
import { Badge, Button, DetailSkeleton, EmptyState } from '@/components/ui';
import CatalogDetailShell from '@/components/catalog/CatalogDetailShell';
import CatalogFieldGroup from '@/components/catalog/CatalogFieldGroup';
import { resolveCatalogFieldLabel } from '@/components/catalog/catalogFieldLabel';
import { translateHerbTagLabel } from '@/components/catalog/herbTagLabel';
import type {
  CatalogField,
  CatalogFieldGroup as FieldGroup,
  CatalogTag,
} from '@/types/catalog';
import { resolveMediaUrl } from '@/utils/mediaUrl';
import { usePageTitle } from '@/hooks/usePageTitle';
import PageSEO from '@/components/seo/PageSEO';

const NS = 'pages.herbCatalog';
const ROUTE = '/herb-dictionary';

/**
 * 图片来源代号 → i18n 子键。
 *
 * 后端 image_source 是采集代号（106FAM / mmid / baike / bing），直接上屏
 * 「图片来源：mmid」既不可读也不可信；这里翻成人话，未知代号才原样展示。
 */
const IMAGE_SOURCE_KEYS: Record<string, string> = {
  '106FAM': 'fam106',
  mmid: 'mmid',
  baike: 'baike',
  bing: 'bing',
};

/**
 * 表头文案来自 i18n（`tableHeads.<catalogFieldKey>`，数组）。
 * i18n 缺失时回退数据层的中文兜底表头，避免渲染出「tableHeads.compounds」这种键名。
 */
function readTableHead(
  raw: unknown,
  fallback: string[] | undefined,
): string[] | undefined {
  return Array.isArray(raw) && raw.every((cell) => typeof cell === 'string')
    ? (raw as string[])
    : fallback;
}

export default function HerbCatalogDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { t, i18n } = useTranslation();

  const itemQuery = useQuery({
    queryKey: ['catalog', 'herb', 'item', id],
    queryFn: () => fetchHerbCatalogItem(id ?? ''),
    enabled: Boolean(id),
    staleTime: 5 * 60 * 1000,
  });

  const item = itemQuery.data ?? null;
  const isZh = i18n.language.toLowerCase().startsWith('zh');

  // 标签页标题：中药材名 · 中药材详情 · 莱茵分子
  // 必须在这里算：usePageTitle 是 hook，不能放到下面的 early return 之后。
  const titleName = !isZh && item?.catalogItemNameEn ? item.catalogItemNameEn : item?.catalogItemName;
  usePageTitle(titleName);

  /**
   * 图片兜底：详情接口不返回 image_url，27 味 image_path 为空。
   * 条目自带图片时不发请求；缺图才按中文名查 /databases/herb-image。
   */
  const imageFallbackQuery = useQuery({
    queryKey: ['catalog', 'herb', 'image', item?.catalogItemName],
    queryFn: () => fetchHerbImageUrl(item?.catalogItemName ?? ''),
    enabled: Boolean(item && !item.catalogItemImageUrl),
    staleTime: 30 * 60 * 1000,
  });

  // 分类名直接取自映射后的「分类」字段，避免再解析一次 RMCHM 原始字段
  const categoryName =
    item?.catalogItemDetailFields.find((field) => field.catalogFieldKey === 'category')
      ?.catalogFieldValue ?? '';

  // 「未分类」只是兜底分类，不拿它去查同类药材（否则会拉回一批无关条目）
  const relatedCategory =
    categoryName && categoryName !== UNCLASSIFIED ? categoryName : '';

  const relatedQuery = useQuery({
    queryKey: ['catalog', 'herb', 'related', relatedCategory],
    queryFn: () => fetchHerbCatalogItems({ category: relatedCategory, pageSize: 6 }),
    enabled: Boolean(relatedCategory),
    staleTime: 5 * 60 * 1000,
  });

  const related = useMemo(
    () =>
      (relatedQuery.data?.catalogCategories[0]?.catalogCategoryItems ?? [])
        .filter((entry) => entry.catalogItemId !== item?.catalogItemId)
        .slice(0, 5),
    [relatedQuery.data, item],
  );

  // 明细查询用 catalogItemId（数字字符串），接口按 RMCHM 主键检索，不是中文名
  const relationsQuery = useQuery({
    queryKey: ['catalog', 'herb', 'relations', item?.catalogItemId],
    queryFn: () => fetchHerbRelations(item?.catalogItemId ?? '', HERB_RELATIONS_LIMIT),
    enabled: Boolean(item?.catalogItemId),
    staleTime: 5 * 60 * 1000,
  });

  const researchFields = useMemo(
    () => (relationsQuery.data ? mapHerbRelationsFields(relationsQuery.data) : []),
    [relationsQuery.data],
  );

  // 药食同源公告按中文名精确匹配，同样要等条目加载完
  const officialQuery = useQuery({
    queryKey: ['catalog', 'herb', 'official', item?.catalogItemName],
    queryFn: () => fetchHerbOfficialInfo(item?.catalogItemName ?? ''),
    enabled: Boolean(item?.catalogItemName),
    staleTime: 5 * 60 * 1000,
  });

  const officialFields = useMemo(
    () => mapHerbOfficialFields(officialQuery.data ?? null),
    [officialQuery.data],
  );

  const functionMissing =
    !item?.catalogItemDetailFields.find((field) => field.catalogFieldKey === 'function')
      ?.catalogFieldValue;

  /** 图片来源代号翻成人话；未知代号才原样展示（不编造来源） */
  const imageSourceText = (code: string): string => {
    const key = IMAGE_SOURCE_KEYS[code];
    return key ? t(`${NS}.imageSources.${key}`) : code;
  };

  /**
   * 界面层字段改写：只改需要翻译的展示值，数据源原值不受影响。
   * - imageSource：代号 → 三语人话
   * - category：兜底值「未分类」→ 当前语言
   */
  const localizeField = (field: CatalogField): CatalogField => {
    if (field.catalogFieldKey === 'imageSource') {
      const code = field.catalogFieldValue.trim();
      return { ...field, catalogFieldValue: code ? imageSourceText(code) : '' };
    }
    if (field.catalogFieldKey === 'category' && field.catalogFieldValue === UNCLASSIFIED) {
      return { ...field, catalogFieldValue: t(`${NS}.tagUnclassified`) };
    }
    return field;
  };

  const group = (key: FieldGroup): CatalogField[] =>
    item
      ? item.catalogItemDetailFields
          .filter((field) => field.catalogFieldGroup === key)
          .map(localizeField)
      : [];

  /** 条目自带字段 + 查询得到的字段合并（研究组 / 公告组各自只有后者） */
  const groupWith = (key: FieldGroup, extra: CatalogField[]): CatalogField[] => [
    ...group(key),
    ...extra.filter((field) => field.catalogFieldGroup === key),
  ];

  const label = (field: CatalogField) => resolveCatalogFieldLabel(t, NS, field);

  /** 表头：优先页面语言包，缺翻译时回退数据层兜底表头 */
  const resolveTableHead = (field: CatalogField): string[] | undefined =>
    readTableHead(
      t(`${NS}.tableHeads.${field.catalogFieldKey}`, { returnObjects: true }),
      field.catalogFieldTable?.catalogFieldTableHead,
    );

  /**
   * research 组的提示，三种情况互斥：
   * - 查询失败 → 「加载失败」，不能静默消失（否则与「暂未收录」在视觉上无法区分）；
   * - 查询成功但三个明细都为空 → 「暂未收录」；
   * - 有明细 → 实算计数：只拼非零维度（约 7% 药材是「有成分但无靶点」，
   *   把 0 条也写进句子会被读成「该药材没有靶点」），末尾补一句表格只显示前 limit 条。
   * 加载中不给提示：闪一句「暂未收录」会被误读成真的没有数据。
   */
  const researchNote = (() => {
    if (relationsQuery.isError) return t(`${NS}.dataErrorResearch`);
    if (!relationsQuery.isSuccess) return undefined;
    if (researchFields.length === 0) return t(`${NS}.dataGapResearch`);

    const counts = relationsQuery.data?.catalogRelationCounts;
    if (!counts) return undefined;
    const parts: string[] = [];
    if (counts.catalogRelationCompoundCount > 0) {
      parts.push(
        t(`${NS}.researchCountCompounds`, { count: counts.catalogRelationCompoundCount }),
      );
    }
    if (counts.catalogRelationTargetCount > 0) {
      parts.push(t(`${NS}.researchCountTargets`, { count: counts.catalogRelationTargetCount }));
    }
    if (counts.catalogRelationDiseaseCount > 0) {
      parts.push(t(`${NS}.researchCountDiseases`, { count: counts.catalogRelationDiseaseCount }));
    }
    if (parts.length === 0) return undefined;
    return [...parts, t(`${NS}.researchLimitNote`, { limit: HERB_RELATIONS_LIMIT })].join(' · ');
  })();

  const backToList = localePath(ROUTE, i18n.language);

  if (itemQuery.isLoading) {
    return (
      <div className="catalog-detail">
        <DetailSkeleton />
      </div>
    );
  }

  if (itemQuery.isError) {
    return (
      <div className="catalog-detail catalog-state">
        <EmptyState
          variant="error"
          title={t(`${NS}.errorTitle`)}
          description={t(`${NS}.errorDesc`)}
          action={<Button onClick={() => itemQuery.refetch()}>{t(`${NS}.retry`)}</Button>}
        />
      </div>
    );
  }

  if (!item) {
    return (
      <div className="catalog-detail catalog-state">
        <EmptyState
          title={t(`${NS}.notFoundTitle`)}
          description={t(`${NS}.notFoundDesc`)}
          action={
            <Button variant="outline" asChild>
              <Link to={backToList}>{t(`${NS}.backToList`)}</Link>
            </Button>
          }
        />
      </div>
    );
  }

  // 详情接口不返回 image_url，缺图时用按名兜底结果；加载失败一律按无图处理
  const imageUrl = item.catalogItemImageUrl || imageFallbackQuery.data || undefined;

  // en/de 界面标题优先英文名（全库仅 2 味有），为空回落中文名并标注中文语言
  const titleUsesEnglish = !isZh && Boolean(item.catalogItemNameEn);
  const displayName = titleUsesEnglish ? item.catalogItemNameEn! : item.catalogItemName;

  // OB > 100% 只加口径脚注，不截断、不改数据值（126/527 条，最大 151.52）
  const obDlField = group('evidence').find((field) => field.catalogFieldKey === 'obDl');
  const obOver100 = obDlField ? isHerbObOver100(obDlField.catalogFieldValue) : false;

  /** 固定标签按当前语言展示；分类名等数据值保持中文并标注语言 */
  const tagView = (tag: CatalogTag): { label: string; lang?: string } => {
    const translated = translateHerbTagLabel(t, NS, tag.catalogTagLabel);
    return translated
      ? { label: translated }
      : { label: tag.catalogTagLabel, lang: 'zh-CN' };
  };

  const breadcrumb = (
    <>
      <Link to={backToList}>{t(`${NS}.breadcrumbRoot`)}</Link>
      <span aria-hidden="true">/</span>
      {/* 分类名是 RMCHM 中文数据值，标注语言让屏幕阅读器用中文发音；兜底分类走 i18n */}
      <span lang={categoryName === UNCLASSIFIED ? undefined : 'zh-CN'}>
        {categoryName === UNCLASSIFIED ? t(`${NS}.tagUnclassified`) : categoryName}
      </span>
      <span aria-hidden="true">/</span>
      <span lang="zh-CN">{item.catalogItemName}</span>
    </>
  );

  const hero = (
    <header className="catalog-hero">
      <p className="catalog-hero__eyebrow">{item.catalogItemCode}</p>
      <div className="catalog-hero__head">
        <div>
          <h1 className="catalog-hero__title" lang={titleUsesEnglish ? undefined : 'zh-CN'}>
            {displayName}
          </h1>
          {item.catalogItemSource ? <p className="catalog-hero__sub">{item.catalogItemSource}</p> : null}
        </div>
        {imageUrl ? (
          <img
            className="catalog-hero__image"
            src={resolveMediaUrl(imageUrl)}
            // 图片是数据源采集的药材图，alt 用中文正名（与页面标题语言无关）
            alt={item.catalogItemName}
            loading="lazy"
            onError={(event) => {
              // 坏图直接隐藏，避免出现破图图标
              event.currentTarget.style.display = 'none';
            }}
          />
        ) : null}
      </div>
      {item.catalogItemTags.length > 0 ? (
        <div className="catalog-hero__tags">
          {item.catalogItemTags.map((tag) => {
            const view = tagView(tag);
            return (
              <Badge
                key={`${tag.catalogTagLabel}-${tag.catalogTagTone}`}
                variant={tag.catalogTagTone}
                lang={view.lang}
              >
                {view.label}
              </Badge>
            );
          })}
        </div>
      ) : null}
      {item.catalogItemSummary ? (
        <p className="catalog-hero__summary" lang="zh-CN">
          {item.catalogItemSummary}
        </p>
      ) : null}
    </header>
  );

  const sidebar = (
    <>
      <CatalogFieldGroup
        title={t(`${NS}.groupFact`)}
        fields={group('fact')}
        resolveLabel={label}
        copyLabel={t(`${NS}.copyLabel`)}
        copiedLabel={t(`${NS}.copiedLabel`)}
      />
      {related.length > 0 ? (
        <section className="catalog-related">
          <h2 className="catalog-related__title">{t(`${NS}.relatedTitle`)}</h2>
          <ul className="catalog-related__list">
            {related.map((entry) => (
              <li key={entry.catalogItemId}>
                <Link
                  className="catalog-related__link"
                  to={localePath(`${ROUTE}/${entry.catalogItemId}`, i18n.language)}
                >
                  <span lang="zh-CN">{entry.catalogItemName}</span>
                  <span className="catalog-related__code">{entry.catalogItemCode}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );

  const footer = (
    <div className="catalog-disclaimer">
      <h2 className="catalog-disclaimer__title">{t(`${NS}.disclaimerTitle`)}</h2>
      <p className="catalog-disclaimer__body">{t(`${NS}.disclaimerBody`)}</p>
    </div>
  );

  return (
    <>
      {/* GEO：详情页此前没有 SEO 组件（无 canonical / JSON-LD）。<title> 由 TitleManager
          负责（PageSEO 在 detail 路由上不写 title），这里只补 head。 */}
      <PageSEO
        path={`${ROUTE}/${id ?? ''}`}
        title={displayName}
        description={item?.catalogItemSummary || t(`${NS}.subtitle`)}
        keywords={displayName}
        localized
      />
      <CatalogDetailShell
      breadcrumbLabel={t(`${NS}.breadcrumbLabel`)}
      breadcrumb={breadcrumb}
      hero={hero}
      sidebar={sidebar}
      footer={footer}
    >
      <CatalogFieldGroup
        title={t(`${NS}.groupQuality`)}
        fields={group('quality')}
        resolveLabel={label}
        copyLabel={t(`${NS}.copyLabel`)}
        copiedLabel={t(`${NS}.copiedLabel`)}
        note={functionMissing ? t(`${NS}.dataGapFunction`) : undefined}
        // 毒性结构化提示：is_toxic 全 false 但 105 味性味文本含「毒」，
        // 只在值旁提示「性味含毒性描述」，不改字段、不下毒性结论
        resolveBadge={(field) =>
          field.catalogFieldKey === 'nature' && field.catalogFieldValue.includes('毒')
            ? t(`${NS}.natureToxicHint`)
            : undefined
        }
      />
      <CatalogFieldGroup
        title={t(`${NS}.groupEvidence`)}
        fields={group('evidence')}
        resolveLabel={label}
        copyLabel={t(`${NS}.copyLabel`)}
        copiedLabel={t(`${NS}.copiedLabel`)}
        footnote={obOver100 ? t(`${NS}.obFootnote`) : undefined}
      />
      <CatalogFieldGroup
        title={t(`${NS}.groupResearch`)}
        fields={groupWith('research', researchFields)}
        resolveLabel={label}
        copyLabel={t(`${NS}.copyLabel`)}
        copiedLabel={t(`${NS}.copiedLabel`)}
        resolveTableHead={resolveTableHead}
        note={researchNote}
      />
      <CatalogFieldGroup
        title={t(`${NS}.groupOfficial`)}
        fields={groupWith('official', officialFields)}
        resolveLabel={label}
        copyLabel={t(`${NS}.copyLabel`)}
        copiedLabel={t(`${NS}.copiedLabel`)}
      />
    </CatalogDetailShell>
    </>
  );
}
