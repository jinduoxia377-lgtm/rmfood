/**
 * ScrollProgress — 顶部线性阅读进度条（2px）。
 *
 * 原 HomePage.tsx 只有空 DOM、无样式，实测高度 0、完全不可见。
 * 这里用 transform: scaleX() 更新（不触发布局），只在浏览器端滚动时写样式；
 * reduced-motion 下由 environment.css 的 #hp-scroll-progress display:none 隐藏。
 */
import { useEffect, useRef } from 'react';

export function ScrollProgress() {
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const update = () => {
      const max = Math.max(0, document.body.scrollHeight - window.innerHeight);
      const ratio = max > 0 ? Math.max(0, Math.min(1, window.scrollY / max)) : 0;
      bar.style.transform = `scaleX(${ratio})`;
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);

  return <div id="hp-scroll-progress" ref={barRef} aria-hidden="true" />;
}
