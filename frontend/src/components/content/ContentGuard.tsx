/**
 * 新闻管理访问守卫：EDITOR / REVIEWER / ADMIN 可进，其余显示 403 提示。
 *
 * 放在路由层而不是页面内，保证「无权限」时不会先拉接口再白屏；
 * 后端 `require_permissions` 仍是最终裁决（前端守卫只负责体验）。
 */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldAlert } from 'lucide-react';
import { useAuthStore } from '@/stores/auth';

const NEWS_ROLES = new Set(['editor', 'reviewer', 'admin']);

export function ContentGuard({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user) as { role?: string } | null;
  const role = String(user?.role ?? '').toLowerCase();

  if (!NEWS_ROLES.has(role)) {
    return (
      <div className="news-admin-denied" role="alert">
        <ShieldAlert size={28} aria-hidden="true" />
        <h1>{t('pages.newsAdmin.guard.deniedTitle')}</h1>
        <p>{t('pages.newsAdmin.guard.deniedBody')}</p>
      </div>
    );
  }
  return <>{children}</>;
}

export default ContentGuard;
