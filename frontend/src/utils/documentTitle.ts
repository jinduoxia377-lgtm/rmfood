/**
 * documentTitle.ts — 全站 <title> 的唯一写入器
 *
 * 职责边界：
 *   - 静态页 / 应用页：按 routeTitles.ts 的规则拼 `{page} · {site}`；
 *   - 详情页：`usePageTitle(实体名)` 通过本模块登记名称，拼 `{name} · {type} · {site}`；
 *   - 公开页（rule.seo）：只写标题，canonical / JSON-LD / robots 仍由各 SEO 组件负责；
 *   - 非 SEO 页（应用页 / 认证页）：写标题 + robots=noindex + 清掉上一页残留的
 *     canonical / hreflang / JSON-LD / description。这是本次改造修掉的核心缺陷之一：
 *     实测 `/docs` 客户端跳到 `/login` 后，canonical 仍指向 `https://rmfood.cn/docs`。
 *
 * 为什么用 router.subscribe 而不是组件内 useEffect：
 *   懒加载页面在 chunk 到达前不挂载，useEffect 方案会让标签页先显示 index.html 的
 *   静态标题（实测 /peptide-dictionary 约 7s 后才变成正确标题）。router.subscribe
 *   在导航完成瞬间同步写入，首帧即正确。
 */
import i18n from '@/i18n';
import { matchRouteTitle, SITE_NAME_KEY } from '@/config/routeTitles';

/** 详情页名称截断上限：中文 16 字，其他 32 字符（超长名称保留类型与站点名） */
const NAME_LIMIT_ZH = 16;
const NAME_LIMIT_OTHER = 32;

/** 站点名兜底（i18n 未就绪时也不能让标签页空着） */
const SITE_FALLBACK = '莱茵分子';

export function truncateTitleName(name: string, language: string): string {
  const normalized = name.replace(/\s+/g, ' ').trim();
  if (!normalized) return '';
  const limit = language.toLowerCase().startsWith('zh') ? NAME_LIMIT_ZH : NAME_LIMIT_OTHER;
  const chars = Array.from(normalized);
  if (chars.length <= limit) return normalized;
  return `${chars.slice(0, limit - 1).join('')}…`;
}

export function composePageTitle(page: string, site: string, raw = false): string {
  if (raw) return page || site;
  if (!page) return site;
  return `${page} · ${site}`;
}

export function composeDetailTitle(
  name: string | null,
  type: string,
  site: string,
  language: string,
): string {
  const trimmed = name ? truncateTitleName(name, language) : '';
  return trimmed ? `${trimmed} · ${type} · ${site}` : `${type} · ${site}`;
}

/* ── 详情页动态名称登记表 ────────────────────────────────────────────────
 * 用 Map<pathname, name> 而不是单个槽位：路由切换时旧页面的卸载清理（delete）
 * 不会误删新页面刚登记的名称。
 */
const dynamicNames = new Map<string, string>();
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((listener) => listener());
}

export function setDynamicTitle(pathname: string, name: string | null | undefined): void {
  const trimmed = name?.replace(/\s+/g, ' ').trim();
  if (trimmed) dynamicNames.set(pathname, trimmed);
  else dynamicNames.delete(pathname);
  notify();
}

export function getDynamicTitle(pathname: string): string | null {
  return dynamicNames.get(pathname) ?? null;
}

export function subscribeDocumentTitle(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/* ── 应用页 head 收敛 ────────────────────────────────────────────────── */

const NOINDEX = 'noindex, nofollow';

function ensureMeta(name: string): HTMLMetaElement {
  let el = document.querySelector(`meta[name="${name}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute('name', name);
    document.head.appendChild(el);
  }
  return el;
}

/**
 * 非 SEO 页的 head 收敛：noindex + 清掉上一页公开页残留的索引信号。
 * 只清本工具/SEO 组件写入的节点（data-seo-script / data-prerendered / data-hreflang），
 * 不动 index.html 里的站点级 JSON-LD（data-site-jsonld）。
 */
function applyAppHead(): void {
  ensureMeta('robots').setAttribute('content', NOINDEX);
  document.querySelectorAll('meta[name="description"], meta[name="keywords"]').forEach((el) => el.remove());
  document.querySelectorAll('link[rel="canonical"], link[rel="alternate"][data-hreflang]').forEach((el) => el.remove());
  document.querySelectorAll('script[data-seo-script], script[data-prerendered]').forEach((el) => el.remove());
}

/* ── 主入口 ──────────────────────────────────────────────────────────── */

export function applyDocumentTitle(pathname: string): void {
  if (typeof document === 'undefined') return;

  const rule = matchRouteTitle(pathname);
  const language = rule?.lng ?? i18n.language ?? 'zh-CN';
  const t = (key: string): string => i18n.t(key, { lng: language });
  const site = t(SITE_NAME_KEY) || SITE_FALLBACK;

  if (!rule) {
    document.title = composePageTitle('', site);
    applyAppHead();
    return;
  }

  if (rule.detail) {
    document.title = composeDetailTitle(getDynamicTitle(pathname), t(rule.key), site, language);
  } else {
    document.title = composePageTitle(t(rule.key), site, rule.raw);
  }

  if (!rule.seo) applyAppHead();
}

interface RouterStateLike {
  navigation: { state: string };
  location: { pathname: string };
}

interface SubscribableRouter {
  subscribe(listener: (state: RouterStateLike) => void): () => void;
}

/**
 * 安装标题同步：路由变化（导航完成）→ 写标题；语言切换 → 重算；
 * 详情页登记名称 → 重算。返回卸载函数。
 */
export function installDocumentTitle(router: SubscribableRouter): () => void {
  if (typeof document === 'undefined') return () => {};

  const applyCurrent = (): void => applyDocumentTitle(window.location.pathname);

  const unsubscribeRouter = router.subscribe((state) => {
    if (state.navigation.state !== 'idle') return;
    applyDocumentTitle(state.location.pathname);
  });
  const unsubscribeDynamic = subscribeDocumentTitle(applyCurrent);
  i18n.on('languageChanged', applyCurrent);

  // 首屏：subscribe 不会为「当前已就绪的路由」补发事件，必须显式应用一次。
  applyCurrent();

  return () => {
    unsubscribeRouter();
    unsubscribeDynamic();
    i18n.off('languageChanged', applyCurrent);
  };
}
