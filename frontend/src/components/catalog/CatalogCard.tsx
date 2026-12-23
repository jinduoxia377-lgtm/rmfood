/**
 * CatalogCard — 目录条目卡片
 *
 * 被「食源活性多肽」与「中药材库」两个目录页复用。卡片内容全部来自契约第二级
 * CatalogItem：编号/名称/别名/摘要/标签，以及中药材缩略图。
 *
 * 语言策略：en/de 界面下名称优先用 catalogItemNameEn（多肽数据自带英文名），
 * 缺失时回落中文原名；叙述性字段本身只有中文原文，由页脚统一说明，不在此处伪造译文。
 */
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui';
import EvidenceTierGauge from '@/components/catalog/EvidenceTierGauge';
import { evidenceTierRank } from '@/pages/peptide-catalog/evidenceTier';
import type { CatalogItem } from '@/types/catalog';
import { resolveMediaUrl } from '@/utils/mediaUrl';

interface CatalogCardProps {
  item: CatalogItem;
  to: string;
  /** 当前界面语言（zh-CN / en-US / de-DE），决定名称用中文还是英文 */
  lang: string;
  openLabel: string;
  /**
   * 是否把 catalogItemAlias 当「别名」展示，默认 true（中药材数据里它是真别名）。
   * 多肽数据里该字段实际存的是「代表序列/组成」，页面传 false 避免语义错位。
   */
  showAlias?: boolean;
  /**
   * default：中药材库沿用原卡片（缩略图 + 实底 Badge）；
   * index：食源活性多肽的「索引条目」——编号与证据档同行、摘要 14px、来源钉底。
   */
  variant?: 'default' | 'index';
  /** index 变体的来源标签（UI 文案，如「来源 / Source」） */
  sourceLabel?: string;
  /**
   * index 变体证据档标签的前缀（如「证据档」）。
   * 只有「有临床试验支持」这类档位名单独出现在卡片上时，读起来像产品功效宣称；
   * 加上主语后明确是「本目录的证据档」，避免误读。
   */
  tierLabel?: string;
  /** 内容语言：数据翻译后为当前界面语言，未翻译时仍 zh-CN */
  contentLang?: string;
  /**
   * 刻度条读屏模板，含 {{rank}} 占位（如「第 {{rank}} 档，共 4 档」）。
   * 档位由数据 tone 决定，只有卡片自己知道段数，所以由卡片填充占位。
   */
  tierSrLabel?: string;
}

function pickName(item: CatalogItem, lang: string): string {
  if (!lang.toLowerCase().startsWith('zh') && item.catalogItemNameEn) return item.catalogItemNameEn;
  return item.catalogItemName;
}

function nameLang(item: CatalogItem, lang: string): string {
  if (!lang.toLowerCase().startsWith('zh') && item.catalogItemNameEn) return 'en';
  return 'zh-CN';
}

export default function CatalogCard({
  item,
  to,
  lang,
  openLabel,
  showAlias = true,
  variant = 'default',
  sourceLabel,
  tierLabel,
  tierSrLabel,
  contentLang = 'zh-CN',
}: CatalogCardProps) {
  const name = pickName(item, lang);
  // 标题语言必须显式标注：en/de 界面取英文名时是 en，回落中文数据值时是 zh-CN
  const titleLang = nameLang(item, lang);
  const isZh = lang.toLowerCase().startsWith('zh');

  if (variant === 'index') {
    const tier = item.catalogItemTags[0];
    const tierRank = evidenceTierRank(tier?.catalogTagTone);

    return (
      <Link
        to={to}
        className="catalog-card catalog-card--index"
        aria-label={`${openLabel}: ${name} (${item.catalogItemCode})`}
      >
        <div className="catalog-card__body">
          <div className="catalog-card__meta">
            <span className="catalog-card__code">{item.catalogItemCode}</span>
            {tier ? (
              // 等级刻度取代原来的单色圆点：四档是有序等级，段数即档位（4=临床已证实）
              <span
                className={`ev-tier catalog-card__tier catalog-card__tier--rank-${tierRank ?? 0}`}
                data-tier-rank={tierRank ?? undefined}
              >
                {tierRank ? (
                  <EvidenceTierGauge
                    rank={tierRank}
                    srLabel={tierSrLabel ? tierSrLabel.replace('{{rank}}', String(tierRank)) : undefined}
                  />
                ) : null}
                {tierLabel ? (
                  <span className="catalog-card__tier-label">{tierLabel}</span>
                ) : null}
                <span className="ev-tier__name catalog-card__tier-text" lang={contentLang}>
                  {tier.catalogTagLabel}
                </span>
              </span>
            ) : null}
          </div>

          <h3 className="catalog-card__title" lang={titleLang}>
            {name}
          </h3>

          {item.catalogItemNameEn && isZh ? (
            <p className="catalog-card__en" lang="en">
              {item.catalogItemNameEn}
            </p>
          ) : null}

          {showAlias && item.catalogItemAlias ? (
            <p className="catalog-card__alias" title={item.catalogItemAlias}>
              {item.catalogItemAlias}
            </p>
          ) : null}

          {item.catalogItemSummary ? (
            <p className="catalog-card__summary" lang={contentLang} title={item.catalogItemSummary}>
              {item.catalogItemSummary}
            </p>
          ) : null}

          {item.catalogItemSource ? (
            <div className="catalog-card__foot">
              <p className="catalog-card__source" title={item.catalogItemSource}>
                {sourceLabel ? <span className="catalog-card__source-label">{sourceLabel}</span> : null}
                <span className="catalog-card__source-value" lang={contentLang}>
                  {item.catalogItemSource}
                </span>
              </p>
            </div>
          ) : null}
        </div>
      </Link>
    );
  }

  return (
    <Link
      to={to}
      className="catalog-card"
      aria-label={`${openLabel}: ${name} (${item.catalogItemCode})`}
    >
      {item.catalogItemImageUrl ? (
        <img
          className="catalog-card__image"
          src={resolveMediaUrl(item.catalogItemImageUrl)}
          // 列表卡已用 h3 名称 + Link aria-label 暴露可读名称，缩略图是装饰性的：
          // 用 role="presentation" 显式移出无障碍树（alt="" 的语义与之一致），
          // 避免读屏把图片名再念一遍，也避免 alt={name} 与卡片名称重复。
          role="presentation"
          alt=""
          loading="lazy"
          onError={(event) => {
            event.currentTarget.style.display = 'none';
          }}
        />
      ) : null}

      <div className="catalog-card__body">
        <div className="catalog-card__head">
          <h3 className="catalog-card__title" lang={titleLang}>
            {name}
          </h3>
          <span className="catalog-card__code">{item.catalogItemCode}</span>
        </div>

        {item.catalogItemNameEn && isZh ? (
          <p className="catalog-card__en" lang="en">
            {item.catalogItemNameEn}
          </p>
        ) : null}

        {showAlias && item.catalogItemAlias ? (
          <p className="catalog-card__alias" title={item.catalogItemAlias}>
            {item.catalogItemAlias}
          </p>
        ) : null}

        {item.catalogItemSummary ? (
          // 摘要按两行截断，title 让悬停能读到完整摘要（与别名行一致）
          <p className="catalog-card__summary" lang={contentLang} title={item.catalogItemSummary}>
            {item.catalogItemSummary}
          </p>
        ) : null}

        {item.catalogItemTags.length > 0 ? (
          <div className="catalog-card__tags">
            {item.catalogItemTags.map((tag) => (
              <Badge key={`${tag.catalogTagLabel}-${tag.catalogTagTone}`} variant={tag.catalogTagTone}>
                {tag.catalogTagLabel}
              </Badge>
            ))}
          </div>
        ) : null}

        {item.catalogItemSource ? (
          <p className="catalog-card__source" lang={contentLang}>
            {item.catalogItemSource}
          </p>
        ) : null}
      </div>
    </Link>
  );
}
