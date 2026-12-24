/**
 * usePageTitle — 详情页把实体名写进浏览器标签页标题
 *
 * 用法（数据到位后自动生效，卸载时自动回落到「类型 · 站点名」）：
 *   usePageTitle(formula?.name);
 *
 * 与 routeTitles.ts 的分工：路由表只登记「类型」（配方详情 / 实验详情…），
 * 实体名来自接口，只能在页面内拿到，因此由本 hook 登记到 documentTitle.ts。
 */
import { useEffect } from 'react';
import { setDynamicTitle } from '@/utils/documentTitle';

export function usePageTitle(name: string | null | undefined): void {
  const pathname = typeof window === 'undefined' ? '' : window.location.pathname;

  useEffect(() => {
    setDynamicTitle(pathname, name);
    return () => setDynamicTitle(pathname, null);
  }, [pathname, name]);
}
