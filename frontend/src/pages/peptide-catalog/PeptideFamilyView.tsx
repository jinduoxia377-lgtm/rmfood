/**
 * 列表页「按蛋白家族」视图
 *
 * 把公开序列库的 22 个食源蛋白家族变成主列表的分组维度：每个家族下先列
 * 人工编排关联的辞条（带标注），再按需展开该家族的文献确证序列。
 *
 * 数据关系说明：辞条与序列库之间没有外键，辞条归属是人工编排的编辑索引
 * （见 peptideFamilyLinks.ts），界面上必须标明这一点。
 */
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { localePath } from '@/i18n/localePath';
import CatalogCard from '@/components/catalog/CatalogCard';
import type { CatalogCategory, CatalogItem } from '@/types/catalog';
import type { PublicPeptideCategory } from '@/api/publicPeptideCatalog';
import { usePublicPeptideItems } from '@/api/publicPeptideCatalog';
import {
  PEPTIDE_UNMAPPED_REASON,
  entryCodesForFamily,
} from './peptideFamilyLinks';

const NS = 'pages.peptideCatalog';
const ROUTE = '/peptide-dictionary';

interface FamilyViewProps {
  families: PublicPeptideCategory[];
  categories: CatalogCategory[];
  lang: string;
}

/** 单家族的文献确证序列：默认收起，展开后按 10 条一页增长 */
function FamilySequences({ family, lang }: { family: PublicPeptideCategory; lang: string }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [pageSize, setPageSize] = useState(10);

  const query = usePublicPeptideItems({
    family: family.code,
    page: 1,
    pageSize,
  });

  if (family.countConfirmed === 0) {
    return <p className="catalog-family__empty">{t(`${NS}.familySequencesEmpty`)}</p>;
  }

  if (!expanded) {
    return (
      <button
        type="button"
        className="catalog-family__toggle"
        onClick={() => setExpanded(true)}
      >
        {t(`${NS}.familySequencesToggle`, { count: family.countConfirmed })}
      </button>
    );
  }

  const items = query.data?.items ?? [];
  const total = query.data?.total ?? family.countConfirmed;

  return (
    <div className="catalog-family__sequences">
      {query.isLoading ? (
        <p className="catalog-family__empty">{t(`${NS}.familySequencesLoading`)}</p>
      ) : query.isError ? (
        <p className="catalog-family__empty">{t(`${NS}.familySequencesError`)}</p>
      ) : (
        <>
          <div className="catalog-dict__scroll">
            <table className="catalog-dict__table catalog-family__table">
              <caption className="sr-only">
                {t(`${NS}.familySequencesCaption`, { family: family.nameCn })}
              </caption>
              <thead>
                <tr>
                  <th scope="col">{t(`${NS}.familySeqColSeq`)}</th>
                  <th scope="col">{t(`${NS}.familySeqColLen`)}</th>
                  <th scope="col">{t(`${NS}.familySeqColMw`)}</th>
                  <th scope="col">{t(`${NS}.familySeqColActivity`)}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.code}>
                    <td>
                      <Link
                        className="catalog-family__seq-link"
                        to={localePath(`${ROUTE}/sequence/${item.code}`, lang)}
                      >
                        <code lang="en">{item.sequence}</code>
                      </Link>
                    </td>
                    <td>{item.length}</td>
                    <td>{item.molecularWeight != null ? item.molecularWeight.toFixed(2) : '—'}</td>
                    <td lang="zh-CN">{item.activityNameCn.join('、') || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="catalog-family__actions">
            <span className="catalog-family__meta">
              {t(`${NS}.familySequencesShown`, { shown: items.length, total })}
            </span>
            {items.length < total ? (
              <button
                type="button"
                className="catalog-family__toggle"
                onClick={() => setPageSize((size) => size + 20)}
              >
                {t(`${NS}.familySequencesMore`)}
              </button>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}

export default function PeptideFamilyView({ families, categories, lang }: FamilyViewProps) {
  const { t } = useTranslation();

  const itemsById = useMemo(() => {
    const map = new Map<string, CatalogItem>();
    for (const category of categories) {
      for (const item of category.catalogCategoryItems) {
        map.set(item.catalogItemId, item);
      }
    }
    return map;
  }, [categories]);

  const foodFamilies = useMemo(
    () => families.filter((family) => family.partition !== 'other'),
    [families],
  );

  const unmapped = useMemo(
    () =>
      Object.keys(PEPTIDE_UNMAPPED_REASON)
        .map((code) => itemsById.get(code))
        .filter((item): item is CatalogItem => Boolean(item)),
    [itemsById],
  );

  return (
    <>
      {foodFamilies.map((family) => {
        const codes = entryCodesForFamily(family.code);
        const entries = codes
          .map((code) => itemsById.get(code))
          .filter((item): item is CatalogItem => Boolean(item));
        return (
          <section key={family.code} className="catalog-section catalog-family">
            <h2 className="catalog-section__title" lang="zh-CN">
              {family.nameCn}
              <span className="catalog-section__count">{family.countConfirmed}</span>
            </h2>
            <p className="catalog-section__desc" lang="zh-CN">
              {family.definition}
            </p>

            {entries.length > 0 ? (
              <>
                <p className="catalog-family__badge">{t(`${NS}.familyLinkNote`)}</p>
                <div className="catalog-grid">
                  {entries.map((item) => (
                    <CatalogCard
                      key={item.catalogItemId}
                      item={item}
                      to={localePath(`${ROUTE}/${item.catalogItemId}`, lang)}
                      lang={lang}
                      openLabel={t(`${NS}.title`)}
                      showAlias={false}
                    />
                  ))}
                </div>
              </>
            ) : null}

            <FamilySequences family={family} lang={lang} />
          </section>
        );
      })}

      {unmapped.length > 0 ? (
        <section className="catalog-section catalog-family">
          <h2 className="catalog-section__title" lang="zh-CN">
            {t(`${NS}.familyUnmappedTitle`)}
            <span className="catalog-section__count">{unmapped.length}</span>
          </h2>
          <p className="catalog-section__desc" lang="zh-CN">
            {t(`${NS}.familyUnmappedDesc`)}
          </p>
          <div className="catalog-grid">
            {unmapped.map((item) => (
              <CatalogCard
                key={item.catalogItemId}
                item={item}
                to={localePath(`${ROUTE}/${item.catalogItemId}`, lang)}
                lang={lang}
                openLabel={t(`${NS}.title`)}
                showAlias={false}
              />
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
