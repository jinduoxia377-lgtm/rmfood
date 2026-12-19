/**
 * NewsLayout — 新闻公开页的壳（02-frontend §4.1 / 04-design §3）
 *
 * 复用 `SectionLayout`（= HomeNav + `<main id="hp-main">` + SiteFooter），
 * 满足「必须落在 #hp-main 内」的硬约束 —— `--fs-*` 九档字号令牌的挂载点就是 #hp-main
 * （type-scale.css:29）。
 *
 * 三个关键副作用：
 *  1. 显式 import type-scale.css：该文件不是 index.css 的全局依赖，
 *     只有 HomePage / LandingPage / AboutPlatformPage 自己引；漏引则 `--fs-*` 全 UNDEFINED。
 *  2. import news.css：随路由 chunk 加载，不加重首页体积。
 *  3. pathname 变化时滚回顶部：只在 pathname 变化时触发，
 *     `?q=` / `?page=` 这类同页 query 变化不抢滚动（否则搜索框会跳走）。
 */
import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { SectionLayout } from '@/pages/home/SectionLayout';
import '@/styles/tokens/type-scale.css';
import '@/styles/components/news.css';

export default function NewsLayout() {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [pathname]);

  return (
    <SectionLayout className="hp-subpage news-page">
      <div className="news-page__inner">
        <Outlet />
      </div>
    </SectionLayout>
  );
}
