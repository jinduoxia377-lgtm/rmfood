/**
 * NewsCover — 封面图（16:9），加载失败静默降级为无图
 *
 * 为什么单独成组件：封面在卡片 / 置顶 / 详情三处复用，且都必须
 * 1) 懒加载；2) 图片 404/被 CDN 清理时不出现破图（onError 置空）；
 * 3) 无图时不占位（卡片自然收缩），不出现一条空灰带。
 */
import { useState } from 'react';

export function NewsCover({
  src,
  alt,
  className = 'news-cover',
  loading = 'lazy',
  width,
  height,
}: {
  src: string | null | undefined;
  alt: string;
  className?: string;
  loading?: 'lazy' | 'eager';
  width?: number;
  height?: number;
}) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return null;

  return (
    <img
      className={className}
      src={src}
      alt={alt}
      loading={loading}
      decoding="async"
      width={width}
      height={height}
      onError={() => setFailed(true)}
    />
  );
}
