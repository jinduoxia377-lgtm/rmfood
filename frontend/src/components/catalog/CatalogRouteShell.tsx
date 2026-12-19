/**
 * CatalogRouteShell — 原料目录两页的条件外壳
 *
 * 被 /peptide-dictionary 与 /herb-dictionary（含详情子路由）复用：
 * - 已登录用户：渲染 MainLayout（保留侧边栏），因为 MainLayout 内部自带 <Outlet/>，
 *   放在本路由元素里时其 Outlet 解析到的仍是本路由的子路由，页面照常落入应用壳。
 * - 未登录访客：渲染 PublicLayout（轻导航 + 页脚），满足「不登录即可查询」。
 * - 会话恢复中：先显示占位，避免公开外壳与登录态外壳之间闪烁（与 AuthGuard 同一竞态处理）。
 *
 * 若后续发现 MainLayout 与 KeepAliveOutlet 组合冲突，可让两态都走 PublicLayout，
 * 改动只在本文件，页面组件不受影响。
 */
import { useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import MainLayout from '@/components/layout/MainLayout';
import PublicLayout from '@/pages/public/PublicLayout';
import { useAuthStore } from '@/stores/auth';
// 阶段 1-7：目录页样式随本外壳加载（6 条目录路由全部渲染在这里），
// 不再挂在全局 index.css 上为首页增加 24.4 KB。
import '@/styles/components/catalog.css';

export default function CatalogRouteShell() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isLoading = useAuthStore((s) => s.isLoading);
  const fetchUser = useAuthStore((s) => s.fetchUser);

  // 与 AuthGuard 一致：登录态下补齐用户信息，保证侧边栏用户区不显示空数据
  useEffect(() => {
    if (isAuthenticated && !isLoading) fetchUser();
  }, [isAuthenticated, isLoading, fetchUser]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)]">
        <Loader2 className="w-6 h-6 animate-spin text-[var(--text-muted)]" aria-hidden="true" />
      </div>
    );
  }

  if (isAuthenticated) return <MainLayout />;

  return (
    <PublicLayout showLanguageSwitch>
      <Outlet />
    </PublicLayout>
  );
}
