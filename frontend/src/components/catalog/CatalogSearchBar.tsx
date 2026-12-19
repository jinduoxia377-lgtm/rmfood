/**
 * CatalogSearchBar — 目录页检索框
 *
 * 被「食源活性多肽」（按名称/英文名/代表序列/缩写）与「中药材库」
 * （按中文名/拼音/拉丁学名）复用。防抖由页面用 useDebounce 处理，本组件只负责输入与清除。
 */
import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui';

interface CatalogSearchBarProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  /** 无障碍名称（视觉上由 placeholder 承担） */
  label: string;
  clearLabel: string;
}

export default function CatalogSearchBar({
  value,
  onChange,
  placeholder,
  label,
  clearLabel,
}: CatalogSearchBarProps) {
  return (
    <div className="catalog-search">
      <Search size={16} aria-hidden="true" className="catalog-search__icon" />
      <Input
        className="catalog-search__input"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={label}
        type="search"
      />
      {value ? (
        <button
          type="button"
          className="catalog-search__clear"
          onClick={() => onChange('')}
          aria-label={clearLabel}
        >
          <X size={14} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
