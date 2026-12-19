/**
 * 公开序列库 · 序列条目区（P3）
 *
 * 数据来自 `/api/v1/public/peptide-catalog/items`（L2 文献确证公开集，291 条）。
 * 筛选：家族 / 活性 / 链长四档 / 关键词（序列、来源蛋白、来源物种）。
 * 分页 20 条/页，页码与总数都来自接口响应，不在前端自行切片。
 *
 * 版式：
 * - ≥768px：表格（编号 / 序列 / 链长档 / 分子量 / 来源 / 活性 / 方法 / DOI）
 * - <768px：卡片列表。390px 下不出现横向表格，避免页面横向滚动。
 *
 * 空值口径：measure 为空显示「—」，doi 为空显示「文献待补」，不渲染死链。
 */
import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button, EmptyState, TableSkeleton } from '@/components/ui';
import { useBreakpoint } from '@/hooks/useMobile';
import { useDebounce } from '@/hooks/useDebounce';
import { localePath } from '@/i18n/localePath';
import {
  PUBLIC_PEPTIDE_PAGE_SIZE,
  usePublicPeptideItems,
  type PublicPeptideCategory,
  type PublicPeptideCounts,
  type PublicPeptideItem,
} from '@/api/publicPeptideCatalog';
import {
  NS,
  PUBLIC_ACTIVITY_CODES,
  PUBLIC_CHAIN_OPTIONS,
  activityLabel,
  chainClassLabel,
  doiHref,
  formatCount,
  formatMetric,
  isFoodFamily,
} from './publicPeptideLabels';
import SequenceCopyButton from './SequenceCopyButton';

const ROUTE = '/peptide-dictionary';

interface PublicPeptideSequencesProps {
  family: string | null;
  onFamilyChange: (code: string | null) => void;
  categories: PublicPeptideCategory[];
  catalogVersion?: string;
  counts?: PublicPeptideCounts;
}

export default function PublicPeptideSequences({
  family,
  onFamilyChange,
  categories,
  catalogVersion,
  counts,
}: PublicPeptideSequencesProps) {
  const { t, i18n } = useTranslation();
  const { isMobile } = useBreakpoint();
  const isZh = i18n.language.toLowerCase().startsWith('zh');

  const [activity, setActivity] = useState('');
  const [chain, setChain] = useState('');
  const [keyword, setKeyword] = useState('');
  // 页码按筛选键（家族）分开保存：外部切换家族时自然回到第 1 页，不需要副作用里 setState
  const pageKey = family ?? '';
  const [pageByKey, setPageByKey] = useState<Record<string, number>>({});
  const page = pageByKey[pageKey] ?? 1;
  const setPage = useCallback(
    (next: number | ((current: number) => number)) => {
      setPageByKey((prev) => {
        const current = prev[pageKey] ?? 1;
        const value = typeof next === 'function' ? next(current) : next;
        return { ...prev, [pageKey]: value };
      });
    },
    [pageKey],
  );
  const debouncedKeyword = useDebounce(keyword, 300);

  const families = useMemo(() => categories.filter(isFoodFamily), [categories]);
  const activeFamily = family ? families.find((item) => item.code === family) : undefined;

  const params = useMemo(
    () => ({
      page,
      pageSize: PUBLIC_PEPTIDE_PAGE_SIZE,
      family,
      activity: activity || null,
      chain: chain || null,
      q: debouncedKeyword || null,
    }),
    [page, family, activity, chain, debouncedKeyword],
  );

  const { data, isLoading, isError, refetch } = usePublicPeptideItems(params);
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PUBLIC_PEPTIDE_PAGE_SIZE));

  const clearFilters = () => {
    onFamilyChange(null);
    setActivity('');
    setChain('');
    setKeyword('');
    setPage(1);
  };

  const familyName = (code: string) => {
    const category = families.find((item) => item.code === code);
    if (!category) return code;
    return isZh ? category.nameCn : category.nameEn || category.nameCn;
  };

  const detailPath = (code: string) => localePath(`${ROUTE}/sequence/${code}`, i18n.language);

  const activityCell = (item: PublicPeptideItem) => {
    if (item.activity.length === 0) return <span className="catalog-sequences__missing">—</span>;
    return (
      <span className="catalog-sequences__activity">
        {item.activity.map((code) => (
          <span key={code} className="catalog-sequences__activity-chip">
            {activityLabel(code, t)}
          </span>
        ))}
      </span>
    );
  };

  const doiCell = (item: PublicPeptideItem) => {
    const href = doiHref(item.doi);
    if (!href) {
      return <span className="catalog-sequences__missing">{t(`${NS}.sequenceDoiMissing`)}</span>;
    }
    return (
      <a
        className="catalog-sequences__doi"
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        title={item.doi ?? undefined}
      >
        {item.doi}
      </a>
    );
  };

  const measureCell = (item: PublicPeptideItem) => (
    <span className={item.measure?.trim() ? undefined : 'catalog-sequences__missing'}>
      {item.measure?.trim() || '—'}
    </span>
  );

  const sourceCell = (item: PublicPeptideItem) => (
    <span className="catalog-sequences__source">
      {item.sourceProtein || '—'}
      {item.sourceOrganism ? (
        <span className="catalog-sequences__organism">{` / ${item.sourceOrganism}`}</span>
      ) : null}
    </span>
  );

  return (
    <section
      id="peptide-sequences"
      className="catalog-sequences"
      aria-labelledby="peptide-sequences-title"
    >
      <div className="catalog-sequences__head">
        <div className="catalog-sequences__intro">
          <h2 id="peptide-sequences-title" className="catalog-sequences__title">
            {t(`${NS}.sequenceSectionTitle`)}
          </h2>
          <p className="catalog-sequences__desc">{t(`${NS}.sequenceSectionDesc`)}</p>
        </div>
        <p className="catalog-sequences__version">
          {t(`${NS}.sequenceVersionLabel`)}：{catalogVersion || '—'}
        </p>
      </div>

      {/* 口径说明：公开条数来自接口 counts，未验证部分只给计数，不给数据 */}
      <p className="catalog-sequences__scope">
        {t(`${NS}.sequenceScopeNote`, {
          confirmed: counts ? formatCount(counts.l2) : '—',
          unverified: counts ? formatCount(counts.unverifiedHidden) : '—',
        })}
      </p>

      <div className="catalog-sequences__filters">
        <label className="catalog-sequences__field">
          <span className="catalog-sequences__label">{t(`${NS}.sequenceFilterFamily`)}</span>
          <select
            className="catalog-sequences__select"
            value={family ?? ''}
            aria-label={t(`${NS}.sequenceFilterFamily`)}
            onChange={(event) => {
              onFamilyChange(event.target.value || null);
              setPage(1);
            }}
          >
            <option value="">{t(`${NS}.sequenceFilterFamilyAll`)}</option>
            {families.map((category) => (
              <option key={category.code} value={category.code}>
                {isZh ? category.nameCn : category.nameEn || category.nameCn}
              </option>
            ))}
          </select>
        </label>

        <label className="catalog-sequences__field">
          <span className="catalog-sequences__label">{t(`${NS}.sequenceFilterActivity`)}</span>
          <select
            className="catalog-sequences__select"
            value={activity}
            aria-label={t(`${NS}.sequenceFilterActivity`)}
            onChange={(event) => {
              setActivity(event.target.value);
              setPage(1);
            }}
          >
            <option value="">{t(`${NS}.sequenceFilterActivityAll`)}</option>
            {PUBLIC_ACTIVITY_CODES.map((code) => (
              <option key={code} value={code}>
                {activityLabel(code, t)}
              </option>
            ))}
          </select>
        </label>

        <label className="catalog-sequences__field">
          <span className="catalog-sequences__label">{t(`${NS}.sequenceFilterChain`)}</span>
          <select
            className="catalog-sequences__select"
            value={chain}
            aria-label={t(`${NS}.sequenceFilterChain`)}
            onChange={(event) => {
              setChain(event.target.value);
              setPage(1);
            }}
          >
            <option value="">{t(`${NS}.sequenceFilterChainAll`)}</option>
            {PUBLIC_CHAIN_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {t(`${NS}.${option.labelKey}`)}
              </option>
            ))}
          </select>
        </label>

        <label className="catalog-sequences__field catalog-sequences__field--search">
          <span className="catalog-sequences__label">{t(`${NS}.sequenceFilterKeyword`)}</span>
          <input
            type="search"
            className="catalog-sequences__input"
            value={keyword}
            aria-label={t(`${NS}.sequenceFilterKeyword`)}
            placeholder={t(`${NS}.sequenceFilterKeywordPlaceholder`)}
            onChange={(event) => {
              setKeyword(event.target.value);
              setPage(1);
            }}
          />
        </label>
      </div>

      {activeFamily ? (
        <p className="catalog-sequences__active">
          {t(`${NS}.sequenceActiveFamily`, { name: familyName(activeFamily.code) })}
          <Button variant="ghost" size="sm" onClick={() => onFamilyChange(null)}>
            {t(`${NS}.familyClear`)}
          </Button>
        </p>
      ) : null}

      {isLoading ? (
        <TableSkeleton rows={6} columns={7} hasActions={false} />
      ) : isError ? (
        <EmptyState
          variant="error"
          title={t(`${NS}.sequenceErrorTitle`)}
          description={t(`${NS}.sequenceErrorDesc`)}
          action={<Button onClick={() => refetch()}>{t(`${NS}.sequenceRetry`)}</Button>}
        />
      ) : items.length === 0 ? (
        <EmptyState
          title={t(`${NS}.sequenceEmptyTitle`)}
          description={t(`${NS}.sequenceEmptyDesc`)}
          action={
            <Button variant="outline" onClick={clearFilters}>
              {t(`${NS}.sequenceFilterClear`)}
            </Button>
          }
        />
      ) : isMobile ? (
        // 390px：表格转卡片，避免 8 列表格把页面撑出横向滚动
        <ul className="catalog-seq-cards" aria-label={t(`${NS}.sequenceTableLabel`)}>
          {items.map((item) => (
            <li key={item.code} className="catalog-seq-card">
              <div className="catalog-seq-card__head">
                <Link className="catalog-sequences__code" to={detailPath(item.code)}>
                  {item.code}
                </Link>
                <span className="catalog-seq-card__chain">{chainClassLabel(item.chainClass, t)}</span>
              </div>
              <div className="catalog-seq-card__sequence">
                <code lang="en">{item.sequence}</code>
                <SequenceCopyButton
                  value={item.sequence}
                  label={`${t(`${NS}.sequenceCopy`)} ${item.code}`}
                  copiedLabel={t(`${NS}.sequenceCopied`)}
                />
              </div>
              <dl className="catalog-seq-card__facts">
                <div className="catalog-seq-card__row">
                  <dt>{t(`${NS}.sequenceHeadMolecularWeight`)}</dt>
                  <dd>{formatMetric(item.molecularWeight, i18n.language)}</dd>
                </div>
                <div className="catalog-seq-card__row">
                  <dt>{t(`${NS}.sequenceHeadSource`)}</dt>
                  <dd>{sourceCell(item)}</dd>
                </div>
                <div className="catalog-seq-card__row">
                  <dt>{t(`${NS}.sequenceHeadActivity`)}</dt>
                  <dd>{activityCell(item)}</dd>
                </div>
                <div className="catalog-seq-card__row">
                  <dt>{t(`${NS}.sequenceHeadMeasure`)}</dt>
                  <dd>{measureCell(item)}</dd>
                </div>
                <div className="catalog-seq-card__row">
                  <dt>{t(`${NS}.sequenceHeadDoi`)}</dt>
                  <dd>{doiCell(item)}</dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
      ) : (
        <div className="catalog-sequences__table-wrap">
          <table className="catalog-sequences__table" aria-label={t(`${NS}.sequenceTableLabel`)}>
            <thead>
              <tr>
                <th scope="col">{t(`${NS}.sequenceHeadCode`)}</th>
                <th scope="col">{t(`${NS}.sequenceHeadSequence`)}</th>
                <th scope="col">{t(`${NS}.sequenceHeadChain`)}</th>
                <th scope="col">{t(`${NS}.sequenceHeadMolecularWeight`)}</th>
                <th scope="col">{t(`${NS}.sequenceHeadSource`)}</th>
                <th scope="col">{t(`${NS}.sequenceHeadActivity`)}</th>
                <th scope="col">{t(`${NS}.sequenceHeadMeasure`)}</th>
                <th scope="col">{t(`${NS}.sequenceHeadDoi`)}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.code}>
                  <td>
                    <Link className="catalog-sequences__code" to={detailPath(item.code)}>
                      {item.code}
                    </Link>
                  </td>
                  <td>
                    <div className="catalog-sequences__sequence">
                      <code lang="en">{item.sequence}</code>
                      <SequenceCopyButton
                        value={item.sequence}
                        label={`${t(`${NS}.sequenceCopy`)} ${item.code}`}
                        copiedLabel={t(`${NS}.sequenceCopied`)}
                      />
                    </div>
                  </td>
                  <td>{chainClassLabel(item.chainClass, t)}</td>
                  <td className="catalog-sequences__numeric">
                    {formatMetric(item.molecularWeight, i18n.language)}
                  </td>
                  <td>{sourceCell(item)}</td>
                  <td>{activityCell(item)}</td>
                  <td>{measureCell(item)}</td>
                  <td>{doiCell(item)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!isLoading && !isError && items.length > 0 ? (
        <div className="catalog-sequences__pager">
          <span className="catalog-sequences__total">
            {t(`${NS}.sequenceTotal`, { total: formatCount(total) })}
          </span>
          <div className="catalog-sequences__pager-controls">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              {t(`${NS}.sequencePrev`)}
            </Button>
            <span className="catalog-sequences__page">
              {t(`${NS}.sequencePage`, { page, pages })}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= pages}
              onClick={() => setPage((current) => Math.min(pages, current + 1))}
            >
              {t(`${NS}.sequenceNext`)}
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
