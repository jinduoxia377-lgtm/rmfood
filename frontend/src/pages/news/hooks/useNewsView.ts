/**
 * useNewsView — 阅读量上报（P6），同会话去重
 *
 * 后端对 `POST /api/v1/public/news/{slug}/view` 再做 1 小时/IP/slug 去重，
 * 前端 sessionStorage 去重是为了少打一次请求（02-frontend §5.6）。
 * 失败静默：阅读量是辅助指标，不阻塞阅读、不弹错误。
 */
import { useEffect } from 'react';
import { reportNewsView } from '@/api/news';

const STORAGE_PREFIX = 'news:viewed:';

function alreadyViewed(slug: string): boolean {
  try {
    return window.sessionStorage.getItem(`${STORAGE_PREFIX}${slug}`) === '1';
  } catch {
    // 隐私模式 / 禁用 storage：退化为每次上报，后端会去重
    return false;
  }
}

function markViewed(slug: string): void {
  try {
    window.sessionStorage.setItem(`${STORAGE_PREFIX}${slug}`, '1');
  } catch {
    // 忽略
  }
}

export function useNewsView(slug: string | undefined, enabled = true): void {
  useEffect(() => {
    if (!enabled || !slug) return;
    if (alreadyViewed(slug)) return;
    markViewed(slug);
    void reportNewsView(slug);
  }, [slug, enabled]);
}
