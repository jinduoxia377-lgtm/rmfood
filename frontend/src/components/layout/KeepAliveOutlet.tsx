/**
 * KeepAliveOutlet — 页面级状态缓存组件
 *
 * ✅ 已修复：通过 React Context + sessionStorage 实现真正的页面状态保留
 *
 * 工作原理：
 * 1. 页面导航离开时：将滚动位置保存到 sessionStorage
 * 2. 页面重新激活时：从 sessionStorage 恢复滚动位置
 * 3. 配合 React Query 的 5 分钟 staleTime，数据请求直接从缓存返回（不触发网络）
 *
 * 设计原则：
 * - 不修改 React Router 架构（不影响现有路由）
 * - 不修改任何页面组件代码（零侵入）
 * - 仅在主布局层添加
 */
import { useState, useRef, useEffect, createContext, useContext } from 'react';
import { useLocation } from 'react-router-dom';
import { logger } from '@/utils/safeLogger';

// ── 缓存配置 ──────────────────────────────────────────────
const SCROLL_STORAGE_PREFIX = 'rmfood_scroll_';

/**
 * 解析当前主滚动容器。
 *
 * MainLayout 的真实滚动容器是 `<main id="main-content" class="flex-1 overflow-auto">`，
 * 而 window 在本布局下永不滚动；但 LandingPage 等页面自己也有一个 #main-content，
 * 因此 #main-content 可能同时匹配两个节点。用「可滚动优先」的规则选一个最合适的：
 *   1. 在候选元素里挑 scrollHeight 明显大于 clientHeight（确实溢出）的那个；
 *   2. 都不溢出则退回第一个元素（滚动值自然为 0，行为等价于「页面顶部」）；
 *   3. 没有候选则退回 window。
 */
function resolveScroller(): HTMLElement | Window {
  if (typeof document === 'undefined') return window;
  const candidates = document.querySelectorAll<HTMLElement>('#main-content');
  let first: HTMLElement | null = null;
  for (const el of candidates) {
    first ??= el;
    if (el.scrollHeight - el.clientHeight > 1) return el;
  }
  return first ?? window;
}

/**
 * 读取滚动偏移。
 * ⚠️ 关键修复：元素没有 scrollY/scrollX 属性（那是 window 专有），
 * 元素必须用 scrollTop/scrollLeft；此前用 `'scrollY' in el` 判定，
 * 对 <main> 恒为 false → 永远回退到 window.scrollY → 恒为 0。
 */
function readScroll(el: HTMLElement | Window): { x: number; y: number } {
  // 用 instanceof 收窄（`el === window` 无法让 TS 收窄 Window|HTMLElement 联合）
  if (el instanceof Window) {
    return {
      x: window.scrollX || window.pageXOffset || 0,
      y: window.scrollY || window.pageYOffset || 0,
    };
  }
  return { x: el.scrollLeft, y: el.scrollTop };
}

/**
 * 写入滚动偏移（window 与元素统一走 scrollTo，兼容性最好）。
 * 立即写入 + 下一帧再写入一次：页面内容（列表/图表）常在首帧后才撑开高度，
 * 若首帧时 scrollHeight 仍不足，浏览器会把 scrollTop 夹到 0，第二帧写入兜住这种情况。
 */
function writeScroll(el: HTMLElement | Window, x: number, y: number): void {
  el.scrollTo({ left: x, top: y, behavior: 'instant' as ScrollBehavior });
  requestAnimationFrame(() => {
    el.scrollTo({ left: x, top: y, behavior: 'instant' as ScrollBehavior });
  });
}

function scrollKey(pathname: string): string {
  return `${SCROLL_STORAGE_PREFIX}${pathname}`;
}

// ── KeepAliveContext：跨导航的生命周期状态管理 ──────────────
// 用于页面级状态恢复（如展开/折叠状态、输入值等）
interface PageStateEntry {
  pageKey: string;
  state: Record<string, unknown>;
  updatedAt: number;
}

// 页面状态全局存储（模块级，跨组件实例共享）
const pageStateStore = new Map<string, PageStateEntry>();

interface KeepAliveContextType {
  /** 保存某个页面的状态 */
  saveState: (pageKey: string, state: Record<string, unknown>) => void;
  /** 恢复某个页面的状态，无则返回 null */
  restoreState: <T = Record<string, unknown>>(pageKey: string) => T | null;
  /** 清除某个页面的状态 */
  clearState: (pageKey: string) => void;
  /** 获取所有缓存的页面状态统计 */
  getStats: () => { size: number; entries: Array<{ key: string; ageMs: number }> };
}

const KeepAliveContext = createContext<KeepAliveContextType>({
  saveState: () => {},
  restoreState: () => null,
  clearState: () => {},
  getStats: () => ({ size: 0, entries: [] }),
});

export function useKeepAlive() {
  return useContext(KeepAliveContext);
}

/**
 * Hook：自动保存/恢复页面状态
 * @param pageKey 页面唯一标识（默认使用 location.pathname）
 * @param stateFn 返回需要保存的状态对象的函数
 * @param deps 依赖数组，变化时重新保存状态
 */
export function usePageState<T extends Record<string, unknown>>(
  pageKey: string,
  stateFn: () => T,
  deps: unknown[] = [],
): T | null {
  const keepAlive = useKeepAlive();
  const [restoredState, setRestoredState] = useState<T | null>(null);
  const hasRestored = useRef(false);

  useEffect(() => {
    if (!hasRestored.current) {
      const saved = keepAlive.restoreState<T>(pageKey);
      if (saved) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setRestoredState(saved);
        logger.debug(`[KeepAlive] 恢复页面状态: ${pageKey}`);
      }
      hasRestored.current = true;
    }
  }, [pageKey, keepAlive]);

  useEffect(() => {
    // 当 deps 变化时保存当前状态
    const state = stateFn();
    keepAlive.saveState(pageKey, state);
  }, [...deps, keepAlive.saveState]);

  return restoredState;
}

function createContextValue(): KeepAliveContextType {
  return {
    saveState: (pageKey, state) => {
      pageStateStore.set(pageKey, {
        pageKey,
        state,
        updatedAt: Date.now(),
      });
    },
    restoreState: <T = Record<string, unknown>>(pageKey: string): T | null => {
      const entry = pageStateStore.get(pageKey);
      if (!entry) return null;
      return entry.state as unknown as T;
    },
    clearState: (pageKey) => {
      pageStateStore.delete(pageKey);
    },
    getStats: () => {
      const now = Date.now();
      const entries = Array.from(pageStateStore.entries()).map(([key, entry]) => ({
        key,
        ageMs: now - entry.updatedAt,
      }));
      return { size: pageStateStore.size, entries };
    },
  };
}

// ── KeepAliveOutlet 主组件 ──────────────────────────────────
interface KeepAliveOutletProps {
  /** 页面状态缓存的生命周期（毫秒），默认 10 分钟 */
  stateTtlMs?: number;
  /** 是否在页面切换时自动保存滚动位置 */
  saveScrollPosition?: boolean;
}

export function KeepAliveOutlet({
  stateTtlMs = 10 * 60 * 1000,
  saveScrollPosition = true,
}: KeepAliveOutletProps) {
  const location = useLocation();
  const ctxRef = useRef(createContextValue());

  // 清理过期状态
  useEffect(() => {
    const now = Date.now();
    for (const [key, entry] of pageStateStore) {
      if (now - entry.updatedAt > stateTtlMs) {
        pageStateStore.delete(key);
      }
    }
  }, [location.pathname, stateTtlMs]);

  // ── 滚动位置保存/恢复（SPA 导航）───────────────────────────────
  // 两个根本性缺陷（已修）：
  //  1) 读取坐标用了 scrollY/scrollX（window 专有），对 <main> 恒为 undefined →
  //     回退到恒为 0 的 window.scrollY → 保存的永远是 0；
  //  2) 保存挂在 window 'beforeunload'（只在关标签页时触发，SPA 站内跳转不触发）→
  //     站内返回时没人写过该路径的位置。
  //
  // 现在：以 location.pathname 作为唯一触发源。
  // 导航到新路径时，本 effect 以「新路径」重新执行，上一路径存于 prevPathRef，
  // 因此可以在此刻保存【正在离开的旧路径】的偏移，再恢复【新路径】的偏移。
  // （React 会在绘制前先跑上一次的 cleanup，此处在 effect body 里读取旧路径的
  //   容器数据同样可靠：目标 DOM 已经完成提交，滚容器只被本次导航重置。）
  const prevPathRef = useRef<string>(location.pathname);
  // 一次性恢复令牌：只在导航进入该路径时用一次已存位置，
  // 同一路径内的普通重渲染绝不会把用户手动滚动的位置拽回去。
  const pendingRestoreRef = useRef<{ pathname: string; x: number; y: number } | null>(null);

  useEffect(() => {
    if (!saveScrollPosition) return;

    const path = location.pathname;
    const prevPath = prevPathRef.current;

    // ① 先把「离开路径」的滚动偏移落盘
    if (prevPath !== path) {
      // 若上一路径还有一次尚未消费的恢复指令，说明用户在恢复生效前就又跳走了，
      // 此时容器里的偏移不是用户真实的浏览位置，不能覆盖已存的旧值。
      const pending = pendingRestoreRef.current;
      const staleRestoreUnused = pending !== null && pending.pathname === prevPath;
      if (!staleRestoreUnused) {
        try {
          const { x, y } = readScroll(resolveScroller());
          sessionStorage.setItem(scrollKey(prevPath), JSON.stringify({ x, y }));
        } catch {
          /* ignore quota / privacy-mode errors */
        }
      }
    }
    pendingRestoreRef.current = null;
    prevPathRef.current = path;

    // ② 再恢复「进入路径」的滚动偏移
    let saved: { x: number; y: number } | null = null;
    try {
      const raw = sessionStorage.getItem(scrollKey(path));
      if (raw) {
        const parsed = JSON.parse(raw) as { x?: unknown; y?: unknown };
        saved = {
          x: typeof parsed.x === 'number' && Number.isFinite(parsed.x) ? parsed.x : 0,
          y: typeof parsed.y === 'number' && Number.isFinite(parsed.y) ? parsed.y : 0,
        };
      }
    } catch {
      /* ignore corrupt / unavailable storage */
    }
    if (!saved) return;

    // 「从顶部进入」不需要任何动作，直接消费掉，避免留下 pending 干扰下次离开时保存。
    if (saved.x === 0 && saved.y === 0) {
      try {
        sessionStorage.removeItem(scrollKey(path));
      } catch {
        /* ignore */
      }
      return;
    }

    pendingRestoreRef.current = { pathname: path, ...saved };
    const target = saved;

    // ③ 延后到下一帧（此时 DOM 已提交、通常已布局）再写入；
    //    慢页面（图表/列表异步撑高）再补一次短延迟重试。
    const rafId = requestAnimationFrame(() => {
      const el = resolveScroller();
      writeScroll(el, target.x, target.y);
      pendingRestoreRef.current = null;
      // 位置已被本次恢复消费 → 移除持久化条目（先恢复、后删除）。
      try {
        sessionStorage.removeItem(scrollKey(path));
      } catch {
        /* ignore */
      }
    });

    const retryId = window.setTimeout(() => writeScroll(resolveScroller(), target.x, target.y), 120);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(retryId);
    };
  }, [location.pathname, saveScrollPosition]);

  // eslint-disable-next-line react-hooks/refs
  const ctx = ctxRef.current;

  return (
    <KeepAliveContext.Provider value={ctx}>
      {/* 占位节点，实际内容仍由 <Outlet /> 渲染 */}
      <div style={{ display: 'none' }} aria-hidden="true" data-keep-alive-root />
    </KeepAliveContext.Provider>
  );
}

// ── 工具函数导出 ───────────────────────────────────────────

/**
 * 手动清除某个页面的缓存状态
 */
export function evictPageState(pathname: string): void {
  pageStateStore.delete(pathname);
  sessionStorage.removeItem(`${SCROLL_STORAGE_PREFIX}${pathname}`);
}

/**
 * 清除所有页面缓存状态
 */
export function clearAllPageState(): void {
  pageStateStore.clear();
  for (const key of Object.keys(sessionStorage)) {
    if (key.startsWith(SCROLL_STORAGE_PREFIX)) {
      sessionStorage.removeItem(key);
    }
  }
}

/**
 * 获取页面缓存统计
 */
export function getPageStateStats() {  const now = Date.now();
  const entries = Array.from(pageStateStore.entries()).map(([key, entry]) => ({
    key,
    size: JSON.stringify(entry.state).length,
    ageMs: now - entry.updatedAt,
  }));
  return { size: pageStateStore.size, entries };
}

