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
 * 语言前缀约定不在这里定义 —— 见 `./localePrefixes`（三种语言的唯一权威）。
 */

import { localePrefix, stripLocalePrefix } from './localePrefixes';

// 语言前缀的对外出口保持在这里，既有调用方无需改动
export { localePrefix };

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
  // 公开原料目录页（食源活性多肽 / 中药材库），三语齐全
  '/peptide-dictionary',
  '/herb-dictionary',
  // 莱茵新闻公开侧（列表 / 详情 / 分类 / 标签）。加这一条即覆盖全部子路径：
  // isLocaleCapable 对白名单项做了「前缀 + '/'」放宽（见下方函数注释）。
  // 漏掉它的直接后果：/en/news 下导航与卡片链接全部退回中文路径。
  '/news',
  // 产品矩阵（旧官网内容迁入）：列表与 /products/:slug 详情，三语齐全。
  '/products',
  // 工厂与质量（旧官网资质内容迁入）。
  '/quality',
  // 合作伙伴与科研网络（旧官网伙伴标志转录）。
  '/partners',
  // 联系我们（旧官网联系方式迁入）。
  '/contact',
  // 公司简介（2026-12 起补 en/de 镜像，文案见 content/aboutCompany）。
  '/about',
]);

/**
 * 白名单命中判断。
 *
 * 目录类页面存在详情子路径（/peptide-dictionary/LP-13、/herb-dictionary/1929），
 * 只做精确相等会让详情页丢语言前缀，所以这里额外允许「白名单项 + '/'」的前缀命中。
 * 白名单里的 '/' 是首页，不参与前缀匹配，否则等于全站放开。
 */
function isLocaleCapable(path: string): boolean {
  if (LOCALE_CAPABLE.has(path)) return true;
  for (const entry of LOCALE_CAPABLE) {
    if (entry !== '/' && path.startsWith(`${entry}/`)) return true;
  }
  return false;
}

/**
 * 把站内绝对路径转成当前语言的路径。
 * 不在白名单内的路径原样返回（保持既有行为，不制造 404）。
 * 带查询串/哈希的路径（如 '/login?redirect=/landing'）按路径部分判断后拼回。
 *
 * 已带语言前缀的路径先剥前缀再拼目标前缀 —— 语言切换器直接传 location.pathname，
 * 若只判白名单，'/en/peptide-dictionary' 不在白名单里，会原样返回，
 * 出现「文案已变德文、URL 仍停在 /en」的不一致（三种语言之间来回切都会踩到）。
 */
export function localePath(to: string, lang: string | undefined): string {
  const prefix = localePrefix(lang);

  // 拆出 path / query / hash，只对 path 做白名单判断
  const m = /^([^?#]*)([?#].*)?$/.exec(to);
  const path = m?.[1] ?? to;
  const tail = m?.[2] ?? '';

  const barePath = stripLocalePrefix(path) || '/';
  if (!isLocaleCapable(barePath)) return to;

  // 首页：'/' + '/en' => '/en'（不能产生 '/en/'，那会被 router 当成另一个路由）；
  // 中文无前缀时仍返回 '/'，不能返回空串。
  if (barePath === '/') return prefix ? `${prefix}${tail}` : `/${tail}`;
  return `${prefix}${barePath}${tail}`;
}
