/**
 * NewsCover — 封面图（16:9），加载失败静默降级为无图
 *
 * 为什么单独成组件：封面在卡片 / 置顶 / 详情三处复用，且都必须
 * 1) 懒加载；2) 图片 404/被 CDN 清理时不出现破图（onError 置空）；
 * 3) 无图时不占位（卡片自然收缩），不出现一条空灰带。
 *
 * 失败状态按 `src` 记录而不是一个布尔值：详情页切换文章时组件不重挂，
 * 布尔值会把「上一篇图挂了」带到下一篇，导致新文章的封面永远不显示。
 * 同时失败后重试一次——静态资源偶发 502（后端重启/代理抖动）不该
 * 让封面在本次会话里永久消失。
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
  /** 已经判定为坏图的 src（换图后自动失效） */
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  /** 已经重试过的 src，保证每张图只重试一次 */
  const [retriedSrc, setRetriedSrc] = useState<string | null>(null);
  /** 重试计数，作为 key 让 <img> 重新挂载并发起请求 */
  const [attempt, setAttempt] = useState(0);

  if (!src || failedSrc === src) return null;

  const handleError = () => {
    if (retriedSrc !== src) {
      setRetriedSrc(src);
      window.setTimeout(() => setAttempt((value) => value + 1), 400);
      return;
    }
    setFailedSrc(src);
  };

  return (
    <img
      key={`${src}#${attempt}`}
      className={className}
      src={src}
      alt={alt}
      loading={loading}
      decoding="async"
      width={width}
      height={height}
      onError={handleError}
    />
  );
}
