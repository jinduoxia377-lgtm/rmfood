/**
 * localePath — 按当前语言生成站内链接（唯一实现）
 *
 * 背景（实测）：marketing 导航与页脚此前全部使用裸路径。在 /en/ 下渲染时，
 * 导航 href 是 `/platform`、`/landing`，点下去就把语言丢了 —— 英文访客读到的
 * 是中文页。这不是样式问题，是语言路由完整性问题。
 *
 * 设计取舍：只给**确实存在语言变体**的路径加前缀，用白名单而不是「一律加前缀」。
 * 因为站内还有大量无语言变体的路由（/login、/forgot-password、/auth/*、
 * /invitations/*、/docs、/api-docs、/faqs、/about、/careers、/privacy、/terms
 * 以及全部登录后应用路由）。对它们加 /en 前缀会得到 404 或落到兜底守卫，
 * 反而更糟。新增语言化页面时必须同步维护 LOCALE_CAPABLE 这一处。
 *
 * 语言前缀约定（与 i18n.ts 的 langFromPath、HomeSEO 的 LANG_PREFIX 一致）：
 *   zh-CN → 无前缀   en-US → /en   de-DE → /de
 */

/**
 * 存在 { '', '/en', '/de' } 三套 URL 的营销页路径。
 * ⚠️ 不含 '/landing'：着陆页仅中文（内容是中国市场专属，十余个组件仍硬编码中文），
 * /en/landing 与 /de/landing 目前是重定向到 /en、/de 的过渡路由。
 * 待 landing 真正完成本地化、并把这两个路由改回渲染 LandingPage 时，再加回此处。
 */
const LOCALE_CAPABLE = new Set<string>([
  '/',
  '/platform',
  '/innovation',
  '/data',
  '/stories',
  '/about-platform',
]);

const PREFIX: Record<string, string> = {
  'zh-CN': '',
  'en-US': '/en',
  'de-DE': '/de',
};

/** 当前语言对应的 URL 前缀（'' | '/en' | '/de'）。 */
export function localePrefix(lang: string | undefined): string {
  if (!lang) return '';
  // i18n 的 language 可能是 'en-US' / 'en' 两种写法，按首段匹配。
  const seg = lang.split('-')[0];
  if (seg === 'en') return PREFIX['en-US'];
  if (seg === 'de') return PREFIX['de-DE'];
  return '';
}

/**
 * 把站内绝对路径转成当前语言的路径。
 * 不在白名单内的路径原样返回（保持既有行为，不制造 404）。
 * 带查询串/哈希的路径（如 '/login?redirect=/landing'）按路径部分判断后拼回。
 */
export function localePath(to: string, lang: string | undefined): string {
  const prefix = localePrefix(lang);
  if (!prefix) return to;

  // 拆出 path / query / hash，只对 path 做白名单判断
  const m = /^([^?#]*)([?#].*)?$/.exec(to);
  const path = m?.[1] ?? to;
  const tail = m?.[2] ?? '';

  if (!LOCALE_CAPABLE.has(path)) return to;

  // 首页：'/' + '/en' => '/en'（不能产生 '/en/'，那会被 router 当成另一个路由）
  if (path === '/') return `${prefix}${tail}`;
  return `${prefix}${path}${tail}`;
}
