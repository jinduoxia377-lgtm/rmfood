/**
 * 语言前缀回退：`/en/docs`、`/de/faqs` 这类「加了语言前缀、但该页没有语言版本」的 URL。
 *
 * 信息页与认证流程只有中文版，URL 本身不带 /en /de。改造前这些 URL 会落到 `*` 兜底 →
 * /404：用户从旧链接、搜索引擎快照或手改 URL 进来就是死路（实测 /en/docs、
 * /de/faqs 均如此）。现在先剥掉前缀，命中「仅中文的公开页」就跳回该页，其余仍走 404
 * —— 不能把 `/en/根本不存在的路径` 也跳回中文页，那会把 404 语义抹掉。
 *
 * 为什么放在兜底路由里而不是新增 14 条显式重定向：
 *  1. 路由表不必为每种前缀 × 每个页面各加一条，少 14 条规则；
 *  2. `/en/*` 这类 splat 与已有 `/en/platform` 等静态路由争排名，容易踩坑；
 *  3. 兜底路由本来就接住这些 URL，逻辑只多一个判断。
 */
import { Navigate, useLocation } from 'react-router-dom';
import { stripLocalePrefix } from '@/i18n/localePrefixes';

/**
 * 有固定 URL、但只有中文版的公开路径。
 * 与 `i18n/localePath.ts` 的 LOCALE_CAPABLE 白名单互补：那边列「有语言版本的」，
 * 这边列「只有中文、但值得重定向而不是 404 的」。
 */
const ZH_ONLY_PUBLIC_PATHS = new Set<string>([
  '/docs',
  '/api-docs',
  '/faqs',
  '/about',
  '/careers',
  '/privacy',
  '/terms',
  '/login',
  '/forgot-password',
  '/auth/reset-password',
  '/invitations/accept',
]);

/**
 * 判定某个 URL 是否应该「剥掉语言前缀跳回中文页」。
 * @returns 命中时返回目标路径（不含 search/hash），否则 null。
 *
 * 纯函数，便于单测：组件本身只负责把它接到 `<Navigate>` 上。
 */
export function localeFallbackTarget(pathname: string): string | null {
  // 尾斜杠不影响判定：'/en/docs/' 与 '/en/docs' 是同一页
  const normalized = pathname.replace(/\/+$/, '') || '/';
  const stripped = stripLocalePrefix(normalized);
  if (stripped === normalized) return null;
  return ZH_ONLY_PUBLIC_PATHS.has(stripped) ? stripped : null;
}

export default function LocaleFallbackRedirect() {
  const location = useLocation();
  const target = localeFallbackTarget(location.pathname);

  if (target) {
    // 保留 search / hash：/en/auth/reset-password?token=… 的令牌不能丢
    return (
      <Navigate
        to={{ pathname: target, search: location.search, hash: location.hash }}
        replace
      />
    );
  }

  return <Navigate to="/404" replace />;
}
