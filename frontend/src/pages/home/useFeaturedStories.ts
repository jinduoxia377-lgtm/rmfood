/**
 * useFeaturedStories — 首页「精选故事」实时精选案例拉取
 *
 * 设计纪律（与 useHomeKpis 一致：克制、可降级、绝不挂起、绝不编造）：
 *   - 挂载时拉取一次 GET /api/v1/formulas/cases?featured_only=true&page_size=3
 *     （公开、匿名可访问；后端返回真实精选案例，当前为 2 条，不凑数）。
 *   - AbortController + 3000ms 超时：超时/网络错误/非 200/结构不合法一律降级。
 *   - 返回 { stories, isLive }；isLive 仅在拿到合法 case 数组时为 true。
 *     任何失败路径返回 { stories: null, isLive: false } —— 永不 throw、永不 hang。
 *   - 关键纪律：不缓存、不伪造。拿不到真实数据就由 HomePage 渲染中性空状态，
 *     绝不回退到硬编码卡片（避免把 3 张假卡当真内容展示）。
 *
 * HTTP 选型：用原生 fetch + 相对路径 /api/...，而非常规 api/client.ts（axios）。
 *   原因：client.ts 会自动附加 CSRF/鉴权头，并在 401/5xx 触发 token 刷新与重定向拦截器；
 *   首页是未登录访客的公开入口，必须避免任何鉴权副作用。相对路径经 vite dev proxy
 *   (/api → http://localhost:8000) 转发，无需关心绝对 baseURL。
 *
 * i18n：后端只返回结构化中立数据（category code、tags、cover_image URL 等）；
 *   卡片上的 tag/标题/描述等可见文案由 HomePage 用 t() 或原始结构化字段组装（项目铁律）。
 *   注：案例 title/summary 为创作者录入的真实内容（非 locale 文案），原样展示属结构化数据。
 */
import { useEffect, useState } from 'react';

/** 后端 /formulas/cases 返回的单条精选案例（仅保留首页卡片要渲染的字段） */
export interface FeaturedStory {
  id: number;
  title: string;
  category: string;
  tags: string[];
  cover_image: string | null;
  summary: string;
  is_featured: boolean;
  created_at: string;
}

interface CasesEnvelope {
  cases: FeaturedStory[];
  total: number;
  featured: number;
}

const STORIES_ENDPOINT = '/api/v1/formulas/cases?featured_only=true&page_size=3';
const STORIES_TIMEOUT_MS = 3000;

/** 案例数组结构校验：每条至少要有 id/title/summary 才认为可用，避免渲染残缺卡。 */
function isUsableStories(d: unknown): d is CasesEnvelope {
  if (!d || typeof d !== 'object') return false;
  const obj = d as Record<string, unknown>;
  if (!Array.isArray(obj.cases)) return false;
  return obj.cases.every(
    (c) =>
      c != null &&
      typeof c === 'object' &&
      typeof (c as FeaturedStory).id === 'number' &&
      typeof (c as FeaturedStory).title === 'string' &&
      typeof (c as FeaturedStory).summary === 'string',
  );
}

export function useFeaturedStories(): { stories: FeaturedStory[] | null; isLive: boolean } {
  const [stories, setStories] = useState<FeaturedStory[] | null>(null);
  const [isLive, setIsLive] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), STORIES_TIMEOUT_MS);
    let cancelled = false;

    (async () => {
      try {
        const res = await fetch(STORIES_ENDPOINT, {
          method: 'GET',
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) return; // 非 200（含 404 未上线）→ 空状态回落
        const json = (await res.json()) as CasesEnvelope;
        if (cancelled) return;
        if (!isUsableStories(json)) return; // 结构不合法 → 空状态回落
        setStories(json.cases);
        setIsLive(true);
      } catch {
        // AbortError(超时)/网络错误/JSON 解析错误 → 保持空状态回落，不抛出
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, []);

  return { stories, isLive };
}