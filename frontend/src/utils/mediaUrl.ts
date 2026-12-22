/*
 * 媒体地址归一化。两个函数，各管一件事：
 *
 * `encodeMediaUrl` —— 只做百分号编码。带中文（或其他非 ASCII）字符的路径转成
 * 可安全请求的 URL。浏览器渲染 `<img src>` 时会自己补编码，但以下场景不会，
 * 且都会静默 404：
 *   - `fetch(url)`、`new Image().src`（部分运行时）、`navigator.sendBeacon`
 *   - 拼进 `background-image: url(...)`、`<link rel=preload href>`、og:image
 *   - 服务端渲染或 Node 侧请求（没有浏览器的容错）
 *   - 需要把 URL 写进日志/缓存键/比对的地方（原始中文与编码串不相等）
 * 规则：保留 RFC 3986 的 URL 合法字符（含 `%`，因此对已编码的串**幂等**），
 * 其余字符按 UTF-8 逐码点编码，纯 ASCII 路径逐字节不变。
 *
 * `resolveMediaUrl` —— 编码 + 决定「相对谁」。后端返回的 `/uploads/...` 是
 * 相对**后端主机**的路径；同源部署靠 nginx 的 `/uploads` 反向代理取图，
 * 前后端分离或 CDN 则要显式配 `VITE_MEDIA_BASE_URL`。渲染图片一律用它。
 */
import { logger } from '@/utils/safeLogger';

const URL_SAFE = new Set(
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789" +
    "-._~:/?#[]@!$&'()*+,;=%",
);

export function encodeMediaUrl(url?: string | null): string {
  if (!url) return '';
  let out = '';
  // for...of 按码点迭代，代理对（emoji 等）不会被拆成两半
  for (const ch of url) {
    const code = ch.codePointAt(0) as number;
    if (code < 128 && URL_SAFE.has(ch)) {
      out += ch;
    } else {
      try {
        out += encodeURIComponent(ch);
      } catch {
        // 孤立代理项等无法编码的输入：原样保留，不要让渲染崩掉
        out += ch;
      }
    }
  }
  return out;
}

/**
 * 由**后端主机**提供、而不是前端静态资源目录提供的路径前缀。
 *
 * 区分这两类很重要：
 *   - `/peptides/...`（辞条产品图）住在前端 `public/`，跟随前端 origin，
 *     绝不能加上后端前缀，否则指向一个不存在的地址。
 *   - `/uploads/...`（原料库/API 的 `image_url`）住在后端 `backend/uploads/`，
 *     只有在「前端 origin 上有 `/uploads` 反向代理」时才可同源访问。
 *   - `/api/...`（药典图 `/api/v1/rmchm/images/<中文>.jpg`，606 张）也是后端
 *     提供的；前后端分域时必须拼后端基址，否则全部裂图。
 */
const API_SERVED_PREFIXES = ['/uploads/', '/static/', '/api/'] as const;

/** 任何形如 `scheme:` 的绝对地址。 */
const ANY_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/**
 * 允许直通的绝对地址 scheme 白名单 —— 与 `utils/avatarUrl.ts` 保持一致。
 * 不在白名单里的（`javascript:` / `ftp:` / …）一律丢弃，避免把不可信输入
 * 直接塞进 `<img src>` 或后续 `fetch`。
 */
const SAFE_ABSOLUTE_URL = /^(?:https?:|data:|blob:)/i;

/**
 * 媒体基址（可空）。取 `VITE_MEDIA_BASE_URL`，例如：
 *   - 留空（默认）：同源，靠前端 origin 上的 `/uploads` 反向代理取图
 *   - `https://api.rmfood.cn`：后端与前端分属不同域名/端口，图片直连后端
 *   - `https://cdn.rmfood.cn`：图片走 CDN
 *
 * 注意：**不要**从 `window.location.hostname + ':8000'` 自动推断。生产环境
 * 后端在 nginx 后面同源（`VITE_API_BASE_URL=/api/v1`），`:8000` 往往没有对外
 * 暴露；自动推断会把本来能用的同源代理换成必然失败的直连。
 *
 * 形态校验：只接受 `http(s)://` 或协议相对 `//`。写成 `/api`、`evil.com` 这类
 * 值会静默产出坏 URL（实测过），因此直接忽略并告警。
 */
function getMediaBase(): string {
  const raw = ((import.meta.env?.VITE_MEDIA_BASE_URL as string | undefined) ?? '').trim();
  if (!raw) return '';
  if (!/^(?:https?:\/\/|\/\/)/i.test(raw)) {
    logger.warn(
      '[mediaUrl] VITE_MEDIA_BASE_URL 必须以 http(s):// 或 // 开头，已忽略该配置',
      { value: raw },
    );
    return '';
  }
  return raw.replace(/\/+$/, '');
}

/**
 * 把后端返回的媒体路径解析成浏览器真正能请求到的 URL。
 *
 * 解决的问题：`food_materials.image_url` 是**相对后端主机**的路径
 * （`/uploads/products/peptides/牡蛎肽粉_1x1.webp`）。它相对谁，取决于
 * 前端和后端是否同源：
 *   - 开发：Vite 代理 `/uploads/` → 同源可用
 *   - 生产：需要前端 origin 上有 `/uploads` 反向代理 → 同源可用
 *     （`frontend/docker/nginx.conf`、`deploy/nginx/nginx.conf` 等已配置）
 *   - 前后端分离 / CDN：同源没有代理 → 必须显式配 `VITE_MEDIA_BASE_URL`
 *
 * 默认行为是「同源」：不改变现有可用的部署，也不去猜一个可能没开的后端端口。
 */
export function resolveMediaUrl(url?: string | null): string {
  const trimmed = (url ?? '').trim();
  if (!trimmed) return '';
  const encoded = encodeMediaUrl(trimmed);

  // 协议相对（//cdn/...）：原样返回
  if (encoded.startsWith('//')) return encoded;
  // 带 scheme 的绝对地址：只放行安全白名单，其余丢弃（如 javascript:）
  if (ANY_SCHEME.test(encoded)) {
    return SAFE_ABSOLUTE_URL.test(encoded) ? encoded : '';
  }

  // 相对路径必须根锚定：`uploads/x.webp` 会被浏览器按当前路由解析成
  // `/peptide-dictionary/uploads/x.webp`，DB 里一旦少写前导斜杠就静默 404
  const rooted = encoded.startsWith('/') ? encoded : `/${encoded}`;

  const base = getMediaBase();
  if (!base) return rooted; // 同源，交给代理
  if (!API_SERVED_PREFIXES.some((prefix) => rooted.startsWith(prefix))) {
    return rooted; // 前端 public 资源，跟随前端 origin
  }
  return base + rooted;
}


