/**
 * 新闻管理外壳（/content/news/*）：只负责按路由懒加载样式与嵌套 Outlet。
 * 权限由 `ContentGuard` 在路由层拦截；后端 `require_permissions` 仍是最终裁决。
 */
import { Outlet } from 'react-router-dom';
import '@/styles/tokens/type-scale.css';
import '@/styles/components/news-admin.css';

export default function NewsAdminLayout() {
  return <Outlet />;
}
