/**
 * 星级评分（市售产品共享展示组件）
 *
 * 抽到独立文件做单一真源：搜索面板（表格视图）与结果卡片（retail/ProductCard）
 * 此前各持一份实现，易漂移。纯展示、无状态，评分四舍五入到最近整星。
 */
import React from 'react';
import { Star } from 'lucide-react';

export const StarRating: React.FC<{ value: number; size?: number; ariaLabel?: string }> = ({ value, size = 14, ariaLabel }) => (
  <div
    className="flex items-center gap-0.5"
    role="img"
    aria-label={ariaLabel}
  >
    {[1, 2, 3, 4, 5].map((star) => (
      <Star
        key={star}
        size={size}
        aria-hidden="true"
        className={star <= Math.round(value) ? 'fill-warning text-warning' : 'text-muted-foreground'}
      />
    ))}
  </div>
);

export default StarRating;