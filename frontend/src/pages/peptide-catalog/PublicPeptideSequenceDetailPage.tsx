/**
 * 公开序列详情页（P3）
 *
 * 路由：/peptide-dictionary/sequence/:code（含 /en、/de 前缀版本）
 *
 * 与 LP-xx 详情页的关系：
 * - `/peptide-dictionary/:code` 已占用给 L1 策展条目（LP-xx）；
 * - `/peptide-dictionary/sequence/:code` 是静态段 `sequence` + 动态 code，
 *   React Router 按「静态段优先」匹配，`/peptide-dictionary/sequence/PT-...`
 *   不会落到 `:code` 的 LP 详情页。
 *
 * 页面只渲染公开投影的 12 个字段 + 家族定义 + 数据来源（provenance/DOI/traceability）
 * + 免责声明；不展示任何未公开序列或工艺字段。
 */
import { useMemo, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button, DetailSkeleton, EmptyState } from '@/components/ui';
import CatalogDetailShell from '@/components/catalog/CatalogDetailShell';
import { localePath } from '@/i18n/localePath';
import { usePageTitle } from '@/hooks/usePageTitle';
import PageSEO from '@/components/seo/PageSEO';
import {
  usePublicPeptideCategories,
  usePublicPeptideItem,
} from '@/api/publicPeptideCatalog';
import {
  NS,
  chainClassLabel,
  doiHref,
  formatMetric,
  mechanismLabel,
  provenanceLabel,
  traceabilityLabel,
} from './publicPeptideLabels';
import SequenceCopyButton from './SequenceCopyButton';

const ROUTE = '/peptide-dictionary';

function DetailGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="catalog-group">
      <h2 className="catalog-group__title">{title}</h2>
      <dl className="catalog-group__list">{children}</dl>
    </section>
  );
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="catalog-group__row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export default function PublicPeptideSequenceDetailPage() {
  const { code } = useParams<{ code: string }>();
  const { t, i18n } = useTranslation();
  const isZh = i18n.language.toLowerCase().startsWith('zh');

  const itemQuery = usePublicPeptideItem(code);
  const categoriesQuery = usePublicPeptideCategories();
  const item = itemQuery.data ?? null;
  const categories = categoriesQuery.data?.categories ?? [];

  // 标签页标题：序列编号 · 肽序列详情 · 莱茵分子
  usePageTitle(code);

  const family = useMemo(
    () => (item ? categories.find((category) => category.code === item.peptideTypeCode) : undefined),
    [categories, item],
  );

  const familyName = isZh
    ? family?.nameCn ?? item?.peptideTypeNameCn ?? item?.peptideTypeCode ?? ''
    : family?.nameEn ?? family?.nameCn ?? item?.peptideTypeNameCn ?? item?.peptideTypeCode ?? '';

  const backToList = localePath(ROUTE, i18n.language);
  const backToFamily = item
    ? localePath(`${ROUTE}?family=${encodeURIComponent(item.peptideTypeCode)}`, i18n.language)
    : backToList;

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
          title={t(`${NS}.sequenceDetailErrorTitle`)}
          description={t(`${NS}.sequenceDetailErrorDesc`)}
          action={<Button onClick={() => itemQuery.refetch()}>{t(`${NS}.retry`)}</Button>}
        />
      </div>
    );
  }

  if (!item) {
    return (
      <div className="catalog-detail catalog-state">
        <EmptyState
          title={t(`${NS}.sequenceDetailNotFoundTitle`)}
          description={t(`${NS}.sequenceDetailNotFoundDesc`)}
          action={
            <Button variant="outline" asChild>
              <Link to={backToList}>{t(`${NS}.sequenceDetailBack`)}</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const doiUrl = doiHref(item.doi);
  const definition = family?.definition || item.familyDefinition || '';

  const breadcrumb = (
    <>
      <Link to={backToList}>{t(`${NS}.sequenceDetailBreadcrumbRoot`)}</Link>
      <span aria-hidden="true">/</span>
      <span lang={isZh ? undefined : 'en'}>{familyName}</span>
      <span aria-hidden="true">/</span>
      <span>{item.code}</span>
    </>
  );

  const hero = (
    <header className="catalog-hero">
      <p className="catalog-hero__eyebrow">
        {item.code}
        {familyName ? (
          <>
            {' · '}
            <span lang={isZh ? undefined : 'en'}>{familyName}</span>
          </>
        ) : null}
      </p>
      <h1 className="catalog-hero__title catalog-sequence-detail__title">
        <code lang="en">{item.sequence}</code>
      </h1>
      <p className="catalog-hero__sub">
        {t(`${NS}.sequenceDetailSubtitle`, {
          family: familyName,
          length: formatMetric(item.length, i18n.language),
        })}
      </p>
    </header>
  );

  const sidebar = (
    <section className="catalog-related catalog-sequence-detail__family">
      <h2 className="catalog-related__title">{t(`${NS}.sequenceDetailFamilyTitle`)}</h2>
      <p className="catalog-notes__scope" lang="zh-CN">
        {definition || '—'}
      </p>
      {family?.examples ? (
        <p className="catalog-notes__scope" lang="zh-CN">
          <span className="catalog-sequence-detail__label">{t(`${NS}.familyExamplesLabel`)}</span>
          {family.examples}
        </p>
      ) : null}
      <p className="catalog-notes__meta">
        <span className="catalog-notes__meta-label">{t(`${NS}.sequenceVersionLabel`)}</span>
        <span>{categoriesQuery.data?.catalogVersion ?? '—'}</span>
      </p>
    </section>
  );

  const footer = (
    <div className="catalog-disclaimer">
      <h2 className="catalog-disclaimer__title">{t(`${NS}.sequenceDetailDisclaimerTitle`)}</h2>
      <p className="catalog-disclaimer__body">{t(`${NS}.sequenceDetailDisclaimerBody`)}</p>
    </div>
  );

  return (
    <>
      {/* GEO：序列详情此前没有 SEO 组件（无 canonical / JSON-LD）。<title> 由 TitleManager
          负责（PageSEO 在 detail 路由上不写 title），这里只补 head。 */}
      <PageSEO
        path={`${ROUTE}/sequence/${code ?? ''}`}
        title={code ?? ''}
        description={t(`${NS}.sequenceDetailSubtitle`)}
        keywords={code ?? ''}
        localized
      />
      <CatalogDetailShell
      breadcrumbLabel={t(`${NS}.breadcrumbLabel`)}
      breadcrumb={breadcrumb}
      hero={hero}
      sidebar={sidebar}
      footer={footer}
    >
      <DetailGroup title={t(`${NS}.sequenceDetailGroupSequence`)}>
        <DetailRow label={t(`${NS}.sequenceFields.sequence`)}>
          <div className="catalog-value catalog-value--sequence">
            <code lang="en">{item.sequence}</code>
            <SequenceCopyButton
              value={item.sequence}
              label={`${t(`${NS}.sequenceCopy`)} ${item.code}`}
              copiedLabel={t(`${NS}.sequenceCopied`)}
            />
          </div>
        </DetailRow>
        <DetailRow label={t(`${NS}.sequenceFields.length`)}>
          {formatMetric(item.length, i18n.language)}
        </DetailRow>
        <DetailRow label={t(`${NS}.sequenceFields.chainClass`)}>
          {chainClassLabel(item.chainClass, t)}
        </DetailRow>
        <DetailRow label={t(`${NS}.sequenceFields.molecularWeight`)}>
          {formatMetric(item.molecularWeight, i18n.language)}
        </DetailRow>
        <DetailRow label={t(`${NS}.sequenceFields.netCharge`)}>
          {formatMetric(item.netCharge, i18n.language)}
        </DetailRow>
        <DetailRow label={t(`${NS}.sequenceFields.isoelectricPoint`)}>
          {formatMetric(item.isoelectricPoint, i18n.language)}
        </DetailRow>
        <DetailRow label={t(`${NS}.sequenceFields.hydrophobicity`)}>
          {formatMetric(item.hydrophobicity, i18n.language)}
        </DetailRow>
      </DetailGroup>

      <DetailGroup title={t(`${NS}.sequenceDetailGroupSource`)}>
        <DetailRow label={t(`${NS}.sequenceFields.sourceProtein`)}>
          {item.sourceProtein || '—'}
        </DetailRow>
        <DetailRow label={t(`${NS}.sequenceFields.sourceOrganism`)}>
          {item.sourceOrganism || '—'}
        </DetailRow>
        <DetailRow label={t(`${NS}.sequenceFields.activity`)}>
          {item.activity.length > 0 ? (
            <span className="catalog-value catalog-value--chips">
              {item.activity.map((activityCode) => (
                <span key={activityCode} className="catalog-value__chip">
                  {t(`${NS}.activityLabels.${activityCode}`, { defaultValue: activityCode })}
                </span>
              ))}
            </span>
          ) : (
            '—'
          )}
        </DetailRow>
        <DetailRow label={t(`${NS}.sequenceFields.measure`)}>
          {item.measure?.trim() || '—'}
        </DetailRow>
        <DetailRow label={t(`${NS}.sequenceFields.doi`)}>
          {doiUrl ? (
            <a
              className="catalog-sequences__doi"
              href={doiUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              {item.doi}
            </a>
          ) : (
            <span className="catalog-sequences__missing">{t(`${NS}.sequenceDoiMissing`)}</span>
          )}
        </DetailRow>
      </DetailGroup>

      <DetailGroup title={t(`${NS}.sequenceDetailGroupTraceability`)}>
        <DetailRow label={t(`${NS}.traceabilityFields.provenance`)}>
          {provenanceLabel(item.provenance, t)}
        </DetailRow>
        <DetailRow label={t(`${NS}.traceabilityFields.traceability`)}>
          {traceabilityLabel(item.traceability, t)}
        </DetailRow>
        <DetailRow label={t(`${NS}.traceabilityFields.mechanismEvidenceLevel`)}>
          {mechanismLabel(item.mechanismEvidenceLevel, t)}
        </DetailRow>
      </DetailGroup>

      <p className="catalog-sequence-detail__back">
        <Button variant="outline" asChild>
          <Link to={backToFamily}>{t(`${NS}.sequenceDetailBackToSequence`)}</Link>
        </Button>
      </p>
    </CatalogDetailShell>
    </>
  );
}
