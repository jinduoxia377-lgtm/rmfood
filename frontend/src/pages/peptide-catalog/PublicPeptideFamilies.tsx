/**
 * 公开序列库 · 食源活性肽家族区（P3）
 *
 * 数据来自 `/api/v1/public/peptide-catalog/categories`：
 * 27 个受控类型码中，partition=other 的 5 个非食源/未解析码被 L2 口径排除
 * （countConfirmed 恒为 0），因此这里只渲染 22 个食源家族，按 4 个分区分组：
 * 乳源 / 植物源 / 动物源 / 水产源（后端 live 数据无「其他」食源分区）。
 *
 * 计数只显示「文献确证」与「合成未验证」两个数：未验证序列本身不公开，
 * 卡片里不出现任何序列或活性值，避免把不公开数据混进公开面。
 */
import { useTranslation } from 'react-i18next';
import { Button, CardSkeleton, EmptyState } from '@/components/ui';
import type { PublicPeptideCategory } from '@/api/publicPeptideCatalog';
import {
  FAMILY_PARTITION_ORDER,
  NS,
  formatCount,
  isFoodFamily,
  partitionLabel,
} from './publicPeptideLabels';

interface PublicPeptideFamiliesProps {
  categories: PublicPeptideCategory[];
  catalogVersion?: string;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  activeFamily: string | null;
  onSelectFamily: (code: string) => void;
}

export default function PublicPeptideFamilies({
  categories,
  catalogVersion,
  isLoading,
  isError,
  onRetry,
  activeFamily,
  onSelectFamily,
}: PublicPeptideFamiliesProps) {
  const { t, i18n } = useTranslation();
  const isZh = i18n.language.toLowerCase().startsWith('zh');

  const families = categories.filter(isFoodFamily);

  return (
    <section className="catalog-families" aria-labelledby="peptide-families-title">
      <div className="catalog-families__head">
        <h2 id="peptide-families-title" className="catalog-families__title">
          {t(`${NS}.familySectionTitle`)}
        </h2>
        <p className="catalog-families__version">
          {t(`${NS}.familySectionVersion`, { version: catalogVersion || '—' })}
        </p>
      </div>
      <p className="catalog-families__desc">{t(`${NS}.familySectionDesc`)}</p>
      <p className="catalog-families__note">{t(`${NS}.familySectionNote`)}</p>

      {isLoading ? (
        <CardSkeleton count={4} />
      ) : isError ? (
        <EmptyState
          variant="error"
          title={t(`${NS}.familyErrorTitle`)}
          description={t(`${NS}.familyErrorDesc`)}
          action={<Button onClick={onRetry}>{t(`${NS}.retry`)}</Button>}
        />
      ) : families.length === 0 ? (
        <EmptyState
          title={t(`${NS}.familyEmptyTitle`)}
          description={t(`${NS}.familyEmptyDesc`)}
        />
      ) : (
        FAMILY_PARTITION_ORDER.map((partition) => {
          const group = families.filter((family) => family.partition === partition);
          if (group.length === 0) return null;

          return (
            <div key={partition} className="catalog-families__group">
              <h3 className="catalog-families__group-title">
                {partitionLabel(partition, t)}
                <span className="catalog-families__group-count">
                  {t(`${NS}.familyGroupCount`, { count: group.length })}
                </span>
              </h3>
              <div className="catalog-family-grid">
                {group.map((family) => {
                  const isActive = activeFamily === family.code;
                  const title = isZh ? family.nameCn : family.nameEn || family.nameCn;

                  return (
                    <button
                      key={family.code}
                      type="button"
                      className="catalog-family-card"
                      aria-pressed={isActive}
                      data-family-code={family.code}
                      onClick={() => onSelectFamily(family.code)}
                      aria-label={`${title} · ${t(`${NS}.familyOpenAction`)}`}
                    >
                      <span className="catalog-family-card__head">
                        <span className="catalog-family-card__name" lang={isZh ? undefined : 'en'}>
                          {title}
                        </span>
                        <span className="catalog-family-card__code">{family.code}</span>
                      </span>
                      {isZh && family.nameEn ? (
                        <span className="catalog-family-card__en">{family.nameEn}</span>
                      ) : null}
                      {family.definition ? (
                        <span className="catalog-family-card__desc" lang="zh-CN" title={family.definition}>
                          {family.definition}
                        </span>
                      ) : null}
                      {family.examples ? (
                        <span className="catalog-family-card__examples" lang="zh-CN">
                          <span className="catalog-family-card__label">
                            {t(`${NS}.familyExamplesLabel`)}
                          </span>
                          {family.examples}
                        </span>
                      ) : null}
                      <span className="catalog-family-card__counts">
                        <span className="catalog-family-card__count catalog-family-card__count--confirmed">
                          {t(`${NS}.familyConfirmedCount`, {
                            count: formatCount(family.countConfirmed),
                          })}
                        </span>
                        <span className="catalog-family-card__count catalog-family-card__count--unverified">
                          {t(`${NS}.familyUnverifiedCount`, {
                            count: formatCount(family.countUnverified),
                          })}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })
      )}
    </section>
  );
}
