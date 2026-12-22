/**
 * useLatestNews — 首页「最新动态」实时拉取（v1.1）
 *
 * 与 useFeaturedStories / useHomeKpis 同一套纪律：克制、可降级、绝不挂起、绝不编造。
 *   - 挂载时拉一次 GET /api/v1/public/news?page_size=3（匿名只读，不带 Cookie/CSRF）；
 *   - AbortController + 3000ms 超时；超时 / 网络错误 / 非 200 / 结构不合法一律降级；
 *   - 返回 { items, status }，status 三态：'loading' | 'live' | 'idle'。
 *     任何失败路径都落到 'idle'（渲染中性空状态），绝不 throw、绝不 hang，
 *     也绝不回退到硬编码卡片（避免把假新闻当真内容展示）。
 *
 * 复用 `@/api/news` 的 fetchNewsList：它本来就是 fetch + 相对路径，没有鉴权副作用，
 * 结构定义与公开新闻页完全一致，避免首页另造一份字段名。
 */
import { useEffect, useState } from 'react';
import { fetchNewsList, toNewsLocale, type NewsListItem } from '@/api/news';

/** 首页展示 3 条：桌面一行三卡，移动端纵向堆叠 */
export const HOME_NEWS_LIMIT = 3;
const TIMEOUT_MS = 3000;

export type LatestNewsStatus = 'loading' | 'live' | 'idle';

export interface LatestNewsState {
  items: NewsListItem[];
  status: LatestNewsStatus;
}

/** 至少要有 slug + title 才认为可渲染，避免出现半张空卡 */
function isUsableItem(item: unknown): item is NewsListItem {
  if (!item || typeof item !== 'object') return false;
  const row = item as NewsListItem;
  return typeof row.slug === 'string' && row.slug.length > 0 && typeof row.title === 'string';
}

export function useLatestNews(language: string, limit: number = HOME_NEWS_LIMIT): LatestNewsState {
  const [items, setItems] = useState<NewsListItem[]>([]);
  const [status, setStatus] = useState<LatestNewsStatus>('loading');
  // 归一化后再做依赖：i18n 初始化期间 language 可能 undefined → 'zh-CN' 抖动一次，
  // 直接依赖 language 会多发一次请求（第一条被 abort，控制台留下 ERR_ABORTED 噪音）。
  const newsLocale = toNewsLocale(language);

  useEffect(() => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
    let cancelled = false;

    setStatus('loading');
    (async () => {
      try {
        const page = await fetchNewsList(
          { locale: newsLocale, page: 1, pageSize: limit },
          controller.signal,
        );
        if (cancelled) return;
        // 公开列表把置顶文章单独放在 pinned（items 与 total 都不含置顶），
        // 首页要的是「最新的 N 条」，所以两者合并并按 id 去重。
        const merged = [...(page?.pinned ?? []), ...(page?.items ?? [])].filter(isUsableItem);
        const seen = new Set<number>();
        const rows = merged
          .filter((row) => (seen.has(row.id) ? false : (seen.add(row.id), true)))
          .slice(0, limit);
        if (rows.length === 0) {
          setStatus('idle');
          return;
        }
        setItems(rows);
        setStatus('live');
      } catch {
        // AbortError（超时）/ 网络错误 / 非 2xx / JSON 解析失败 → 中性空状态
        if (!cancelled) setStatus('idle');
      } finally {
        window.clearTimeout(timeoutId);
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [newsLocale, limit]);

  return { items, status };
}
