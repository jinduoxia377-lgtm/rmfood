/**
 * useReveal — reveal-on-scroll hook（首页各 section / SectionLayout 共用）
 *
 * 显现引擎：把 .hp-reveal 元素加入 IntersectionObserver，进入视口即加 hp-visible（只触发一次）。
 * 从 HomePage.tsx 原样搬移（修过的 reveal 竞态 bug），逻辑不得改动。
 */
import { useEffect, useRef } from 'react';

export function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    /* 兜底：先给根节点打上 .hp-reveal-ready，CSS 只在该类存在时才把 .hp-reveal
       压成 opacity:0。若脚本被拦截 / 组件未挂载 / IO 抛错，页面内容仍完整可见，
       而不是整页停在不可见状态（原写法把「隐藏」写死在 CSS 里，JS 一失败就没有出口）。 */
    el.classList.add('hp-reveal-ready');

    // 显现引擎：把元素加入 IntersectionObserver，进入视口即加 hp-visible（只触发一次）。
    const reveal = (node: Element, io: IntersectionObserver) => {
      if (!node.classList.contains('hp-visible')) io.observe(node);
    };

    // 异步内容（如「精选故事」API 返回后挂载的卡片）在首次 effect 跑完后才带 .hp-reveal
    // 进入 DOM，若只在挂载时 querySelectorAll 一次，这些卡片永不被 observe → 停在 opacity:0
    // 不显现。故用 MutationObserver 监听后续新增的 .hp-reveal 并补观察（只关注子树增删，
    // attributes 不监听，避免 hp-visible 类变更触发死循环）。
    if (!('IntersectionObserver' in window)) {
      el.querySelectorAll<HTMLElement>('.hp-reveal').forEach((e) => e.classList.add('hp-visible'));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('hp-visible');
            io.unobserve(entry.target);
          }
        });
      },
      { rootMargin: '0px 0px -80px 0px' },
    );
    el.querySelectorAll<HTMLElement>('.hp-reveal').forEach((e) => reveal(e, io));

    const mo = new MutationObserver((mutations) => {
      mutations.forEach((m) => {
        m.addedNodes.forEach((n) => {
          if (!(n instanceof HTMLElement)) return;
          if (n.classList.contains('hp-reveal')) reveal(n, io);
          n.querySelectorAll<HTMLElement>('.hp-reveal').forEach((e) => reveal(e, io));
        });
      });
    });
    mo.observe(el, { childList: true, subtree: true });

    return () => {
      io.disconnect();
      mo.disconnect();
    };
  }, []);
  return ref;
}
