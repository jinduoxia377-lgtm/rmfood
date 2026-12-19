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
import type { CatalogItem } from '@/types/catalog';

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
}

function pickName(item: CatalogItem, lang: string): string {
  if (!lang.toLowerCase().startsWith('zh') && item.catalogItemNameEn) return item.catalogItemNameEn;
  return item.catalogItemName;
}

export default function CatalogCard({ item, to, lang, openLabel, showAlias = true }: CatalogCardProps) {
  const name = pickName(item, lang);
  // 非中文界面且有英文名时，标题是英文；否则标题是中文数据值，需要标 zh-CN 供读屏正确发音
  const titleLang = !lang.toLowerCase().startsWith('zh') && item.catalogItemNameEn ? undefined : 'zh-CN';

  return (
    <Link to={to} className="catalog-card" aria-label={`${openLabel}: ${name}`}>
      {item.catalogItemImageUrl ? (
        <img
          className="catalog-card__image"
          src={item.catalogItemImageUrl}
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

        {item.catalogItemNameEn && lang.toLowerCase().startsWith('zh') ? (
          <p className="catalog-card__en">{item.catalogItemNameEn}</p>
        ) : null}

        {showAlias && item.catalogItemAlias ? (
          <p className="catalog-card__alias" title={item.catalogItemAlias}>
            {item.catalogItemAlias}
          </p>
        ) : null}

        {item.catalogItemSummary ? (
          // 摘要按两行截断，title 让悬停能读到完整摘要（与别名行一致）
          <p className="catalog-card__summary" lang="zh-CN" title={item.catalogItemSummary}>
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
          <p className="catalog-card__source" lang="zh-CN">
            {item.catalogItemSource}
          </p>
        ) : null}
      </div>
    </Link>
  );
}
