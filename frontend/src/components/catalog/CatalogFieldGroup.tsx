/**
 * CatalogFieldGroup — 详情页字段组
 *
 * 被多肽详情页（工艺 / 质量与放行 / 证据与合规 / 结论与依据）与中药材详情页
 * （性状与功效 / 研究数据 / 成分与靶点 / 药食同源公告）复用。数据来自契约第三级
 * CatalogField.catalogFieldGroup，空值字段在这里统一过滤，避免出现空白行或空表格。
 */
import CatalogFieldValue from './CatalogFieldValue';
import type { CatalogField } from '@/types/catalog';

interface CatalogFieldGroupProps {
  /**
   * 分组标题。章节化之后多数区块由外层 PeptideBlock 提供 h3，
   * 此时不传 title，只渲染定义列表本体，避免同一标题出现两次。
   */
  title?: string;
  fields: CatalogField[];
  /** 字段标签解析：由页面注入 i18n，未命中时回落数据自带中文标签 */
  resolveLabel: (field: CatalogField) => string;
  copyLabel: string;
  copiedLabel: string;
  /** 该组的提示文案：数据缺口、口径说明或加载失败都由页面决定文案内容 */
  note?: string;
  /** 组尾脚注（口径说明，如「OB 为计算值，可大于 100%」），显示在字段列表下方 */
  footnote?: string;
  /** table 形态表头的 i18n 覆盖，缺省回退数据层兜底表头 */
  resolveTableHead?: (field: CatalogField) => string[] | undefined;
  /** 字段值旁的告警标签（如性味含毒性描述），由页面按数据值判定并注入文案 */
  resolveBadge?: (field: CatalogField) => string | undefined;
  /** 锚点 ID：同时用于 section 的 id 与 aria-labelledby，缺省不生成锚点 */
  id?: string;
  /** 标题层级：章节内的区块用 3，顶层分组用 2（默认） */
  headingLevel?: 2 | 3;
  /** 归属区块名，写进 data-section，供「单键单归属」门禁断言 */
  sectionId?: string;
  /** data-key 前缀：同一页里不同来源的同名键（如词典 compliance 的 allergen）靠它区分 */
  keyPrefix?: string;
  /**
   * 字段值的语言标记。数据原文恒为中文，传 'zh-CN' 让读屏用中文发音；
   * 只标 dd 不标 dt——dt 是界面文案，标成中文会让 en/de 页读错。
   */
  valueLang?: string;
  /** 裸渲染：只出定义列表，不要分组外框（用于嵌在自有外框的区块里，避免双重边框） */
  bare?: boolean;
}

export default function CatalogFieldGroup({
  title,
  fields,
  resolveLabel,
  copyLabel,
  copiedLabel,
  note,
  footnote,
  resolveTableHead,
  resolveBadge,
  id,
  headingLevel = 2,
  sectionId,
  keyPrefix = '',
  valueLang,
  bare = false,
}: CatalogFieldGroupProps) {
  /**
   * 可见性判定不能只看 catalogFieldValue：table 形态把数据放在
   * catalogFieldTable.catalogFieldTableRows，catalogFieldValue 通常是空串，
   * 只看文本值会把整张表格过滤掉，新分组就渲染成空的了。
   */
  const hasValue = (field: CatalogField) =>
    field.catalogFieldValue.trim() !== '' ||
    (field.catalogFieldTable?.catalogFieldTableRows.length ?? 0) > 0;
  const visible = fields.filter(hasValue);
  if (visible.length === 0 && !note) return null;

  /**
   * 语气由「有没有可见字段」决定，不需要页面传参：
   * 无字段时的提示是数据缺口/加载失败（该用告警色），有字段时是口径说明
   * （如实算计数，该用中性色）。页面只关心文案，不关心配色。
   */
  const noteTone = visible.length === 0 ? 'warning' : 'info';
  const titleId = id && title ? `${id}-title` : undefined;
  const Heading = headingLevel === 3 ? 'h3' : 'h2';

  return (
    <section
      className={bare ? 'catalog-group catalog-group--bare' : 'catalog-group'}
      id={id}
      aria-labelledby={titleId}
      data-section={sectionId}
    >
      {title ? (
        <Heading className="catalog-group__title" id={titleId}>
          {title}
        </Heading>
      ) : null}
      {note ? (
        <p
          className={
            noteTone === 'info'
              ? 'catalog-group__note catalog-group__note--info'
              : 'catalog-group__note'
          }
        >
          {note}
        </p>
      ) : null}
      <dl className="catalog-group__list">
        {visible.map((field) => (
          <div
            key={field.catalogFieldKey}
            className="catalog-group__row"
            // 词典键自带命名空间前缀（dict: / dictp:），不再叠加字段前缀
            data-key={
              field.catalogFieldKey.includes(':')
                ? field.catalogFieldKey
                : `${keyPrefix}${field.catalogFieldKey}`
            }
          >
            <dt>{resolveLabel(field)}</dt>
            <dd lang={valueLang}>
              <CatalogFieldValue
                field={field}
                copyLabel={copyLabel}
                copiedLabel={copiedLabel}
                badge={resolveBadge?.(field)}
                tableHead={resolveTableHead?.(field)}
                tableLabel={resolveLabel(field)}
              />
            </dd>
          </div>
        ))}
      </dl>
      {footnote ? <p className="catalog-group__footnote">{footnote}</p> : null}
    </section>
  );
}
