/**
 * 新闻管理外壳（/content/news/*）：按路由懒加载样式 + 二级导航 + 嵌套 Outlet。
 * 权限由 `ContentGuard` 在路由层拦截；后端 `require_permissions` 仍是最终裁决。
 */
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LayoutList, Tags } from 'lucide-react';
import '@/styles/tokens/type-scale.css';
import '@/styles/components/news-admin.css';

const TABS = [
  { to: '/content/news', end: true, icon: LayoutList, labelKey: 'pages.newsAdmin.nav.articles' },
  {
    to: '/content/news/taxonomy',
    end: false,
    icon: Tags,
    labelKey: 'pages.newsAdmin.nav.taxonomy',
  },
] as const;

export default function NewsAdminLayout() {
  const { t } = useTranslation();
  const { pathname } = useLocation();

  // 编辑器是全屏写作态，不显示二级导航（避免误离开正在自动保存的稿件）
  const isEditor = /\/content\/news\/[^/]+\/edit$/.test(pathname);
  if (isEditor) return <Outlet />;

  return (
    <>
      <nav className="news-admin-subnav" aria-label={t('pages.newsAdmin.nav.aria')}>
        {TABS.map((tab) => {
          const Icon = tab.icon;
          return (
            <NavLink
              key={tab.to}
              to={tab.to}
              end={tab.end}
              className={({ isActive }) =>
                `news-admin-subnav-link${isActive ? ' is-active' : ''}`
              }
            >
              <Icon size={15} aria-hidden="true" />
              {t(tab.labelKey)}
            </NavLink>
          );
        })}
      </nav>
      <Outlet />
    </>
  );
}
