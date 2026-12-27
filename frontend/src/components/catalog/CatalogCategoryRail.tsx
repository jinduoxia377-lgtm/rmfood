/**
 * CatalogCategoryRail — 分类筛选条
 *
 * 被「食源活性多肽」与「中药材库」复用。分类数据来自契约第一级
 * （多肽：JSON 的 catalogCategories；中药材：/rmchm/stats 的 category_distribution），
 * count 为该分类下的条目数，由页面计算后传入。
 *
 * 中药材库有 54 个功效分类：直接换行铺开会占 6 行、把首屏条目推到折叠线以下。
 * 页面因此传 `collapsible`，轨收成单行横滑，只渲染前 N 个分类，末尾给一个
 * 「全部分类」开关。不传该 prop 时行为与多肽页完全一致（换行铺开），
 * 多肽页的输出不受影响。
 */
import { useId, useState } from 'react';

interface CatalogCategoryOption {
  id: string;
  name: string;
  /**
   * 分类名本身的语言（BCP-47）。中药材库在 en/de 界面下仍显示中文数据值，
   * 不标 lang 时屏幕阅读器会按当前界面语言去念中文，发音全错。
   * 界面文案（如「未分类」）由 i18n 提供，不传此字段。
   */
  lang?: string;
  count: number;
}

interface CatalogCategoryRailProps {
  categories: CatalogCategoryOption[];
  /** null 表示「全部」 */
  activeId: string | null;
  onSelect: (id: string | null) => void;
  allLabel: string;
  label: string;
  /**
   * 分类过多时启用「单行横滑 + 全部分类开关」模式。
   * 分类数不超过 limit 时不渲染开关，轨退化成普通单行。
   */
  collapsible?: {
    /** 收起时渲染的分类数（按传入顺序取前 N 个） */
    limit: number;
    expandLabel: string;
    collapseLabel: string;
  };
  /**
   * 展开态变化回调。页面靠它决定吸顶范围：
   * 收起（1 行）时把工具栏+轨一起吸顶，展开（7 行）时取消吸顶，
   * 否则 300px+ 的吸顶区会盖住结果。
   */
  onExpandedChange?: (expanded: boolean) => void;
}

export default function CatalogCategoryRail({
  categories,
  activeId,
  onSelect,
  allLabel,
  label,
  collapsible,
  onExpandedChange,
}: CatalogCategoryRailProps) {
  const [expanded, setExpanded] = useState(false);
  const railId = useId();
  const total = categories.reduce((sum, category) => sum + category.count, 0);

  const allChip = (
    <button
      type="button"
      className="catalog-rail__chip"
      aria-pressed={activeId === null}
      onClick={() => onSelect(null)}
    >
      {allLabel}
      <span className="catalog-rail__count">{total}</span>
    </button>
  );

  if (!collapsible) {
    return (
      <div className="catalog-rail" role="group" aria-label={label}>
        {allChip}
        {categories.map((category) => (
          <button
            key={category.id}
            type="button"
            className="catalog-rail__chip"
            aria-pressed={activeId === category.id}
            lang={category.lang}
            onClick={() => onSelect(category.id)}
          >
            {category.name}
            <span className="catalog-rail__count">{category.count}</span>
          </button>
        ))}
      </div>
    );
  }

  const head = categories.slice(0, collapsible.limit);
  const active = categories.find((category) => category.id === activeId);
  // 选中的分类即使排在 N 名之后也要留在可见行里：从分类目录点进来时，
  // 轨道上看不到「已选中」的证据会让用户以为筛选没生效。
  const collapsedList =
    active && !head.some((category) => category.id === active.id) ? [...head, active] : head;
  const visible = expanded ? categories : collapsedList;
  const showToggle = categories.length > collapsible.limit;

  return (
    <div className="catalog-rail-wrap">
      <div
        id={railId}
        className={`catalog-rail catalog-rail--scroll${expanded ? ' catalog-rail--expanded' : ''}`}
        role="group"
        aria-label={label}
      >
        {allChip}
        {visible.map((category) => (
          <button
            key={category.id}
            type="button"
            className="catalog-rail__chip"
            aria-pressed={activeId === category.id}
            lang={category.lang}
            onClick={() => {
              onSelect(category.id);
              /* 选完分类就收回单行：展开态不吸顶，留在展开态继续往下滚会把
                 工具栏和轨一起带走。收回后重新吸顶，选中的分类由 collapsedList
                 保留在可见行里（见上方注释），用户仍看得到选中证据。 */
              if (expanded) {
                setExpanded(false);
                onExpandedChange?.(false);
              }
            }}
          >
            {category.name}
            <span className="catalog-rail__count">{category.count}</span>
          </button>
        ))}
      </div>
      {showToggle ? (
        <button
          type="button"
          className="catalog-rail__toggle"
          aria-expanded={expanded}
          aria-controls={railId}
          onClick={() => {
            const next = !expanded;
            setExpanded(next);
            onExpandedChange?.(next);
          }}
        >
          {expanded ? collapsible.collapseLabel : collapsible.expandLabel}
        </button>
      ) : null}
    </div>
  );
}
