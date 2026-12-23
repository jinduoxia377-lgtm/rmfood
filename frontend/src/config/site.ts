/**
 * 站点唯一对外源（apex，无 www，无尾斜杠）。
 *
 * 为什么集中到一个常量：
 *   canonical / hreflang / og:url / JSON-LD @id / sitemap / llms.txt 必须指向同一个源，
 *   历史上这套 URL 曾以字面量 `https://rmfood.cn` 散落在 10+ 个文件里（276+ 处），
 *   启用 HTTPS 时只能逐个改，极易漏掉一处 —— 漏一处就是一个指向不可达源的 canonical。
 *
 * 环境变量覆盖：
 *   VITE_SITE_ORIGIN=https://staging.example.com npm run build   # 预发/本地预渲染
 *   生产默认 https://rmfood.cn（与 docs/https-tls-plan.md 的 TLS 方案一致）。
 */
const RAW = import.meta.env.VITE_SITE_ORIGIN as string | undefined;

/** 形如 `https://rmfood.cn`，保证无尾斜杠。 */
export const SITE_ORIGIN = (RAW && RAW.trim() ? RAW.trim() : 'https://rmfood.cn').replace(/\/+$/, '');

/** 站点根 URL（带尾斜杠），用于 JSON-LD `url` 字段。 */
export const SITE_URL = `${SITE_ORIGIN}/`;
