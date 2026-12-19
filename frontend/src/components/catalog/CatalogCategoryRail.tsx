/**
 * CatalogCategoryRail — 分类筛选条
 *
 * 被「食源活性多肽」与「中药材库」复用。分类数据来自契约第一级
 * （多肽：JSON 的 catalogCategories；中药材：/rmchm/stats 的 category_distribution），
 * count 为该分类下的条目数，由页面计算后传入。
 */
interface CatalogCategoryOption {
  id: string;
  name: string;
  count: number;
}

interface CatalogCategoryRailProps {
  categories: CatalogCategoryOption[];
  /** null 表示「全部」 */
  activeId: string | null;
  onSelect: (id: string | null) => void;
  allLabel: string;
  label: string;
}

export default function CatalogCategoryRail({
  categories,
  activeId,
  onSelect,
  allLabel,
  label,
}: CatalogCategoryRailProps) {
  const total = categories.reduce((sum, category) => sum + category.count, 0);

  return (
    <div className="catalog-rail" role="group" aria-label={label}>
      <button
        type="button"
        className="catalog-rail__chip"
        aria-pressed={activeId === null}
        onClick={() => onSelect(null)}
      >
        {allLabel}
        <span className="catalog-rail__count">{total}</span>
      </button>
      {categories.map((category) => (
        <button
          key={category.id}
          type="button"
          className="catalog-rail__chip"
          aria-pressed={activeId === category.id}
          onClick={() => onSelect(category.id)}
        >
          {category.name}
          <span className="catalog-rail__count">{category.count}</span>
        </button>
      ))}
    </div>
  );
}
