import { afterEach, describe, expect, it, vi } from 'vitest';
import { encodeMediaUrl, resolveMediaUrl } from '../mediaUrl';

/**
 * 中文媒体路径的 URL 编码。
 *
 * 甲方要求「图片用产品名称命名」，所以 `image_url` 里必然有中文。浏览器渲染
 * `<img src>` 时会自己补编码，但 fetch / CSS url() / preload / SSR 不会，缺了这层
 * 就是静默 404。这里把规则钉死。
 */
describe('encodeMediaUrl', () => {
  it('把中文路径编成 UTF-8 百分号编码', () => {
    expect(encodeMediaUrl('/uploads/products/peptides/牡蛎肽粉_1x1.webp')).toBe(
      '/uploads/products/peptides/%E7%89%A1%E8%9B%8E%E8%82%BD%E7%B2%89_1x1.webp',
    );
  });

  it('保留 URL 结构字符（/ ? # & =）不被编码', () => {
    expect(encodeMediaUrl('/a/b/c.webp?v=1&x=2#frag')).toBe('/a/b/c.webp?v=1&x=2#frag');
  });

  it('纯 ASCII 路径逐字节不变', () => {
    const ascii = '/peptides/oyster_4x3.webp';
    expect(encodeMediaUrl(ascii)).toBe(ascii);
  });

  it('对已编码的串幂等（不会二次编码成 %25）', () => {
    const encoded = '/uploads/products/peptides/%E7%89%A1%E8%9B%8E%E8%82%BD%E7%B2%89_1x1.webp';
    expect(encodeMediaUrl(encoded)).toBe(encoded);
    expect(encodeMediaUrl(encodeMediaUrl(encoded))).toBe(encoded);
  });

  it('对原始中文路径也幂等（第二次调用不变）', () => {
    const once = encodeMediaUrl('/peptides/燕麦肽粉_4x3.webp');
    expect(encodeMediaUrl(once)).toBe(once);
  });

  it('空值返回空串，不返回 undefined / "undefined"', () => {
    expect(encodeMediaUrl(undefined)).toBe('');
    expect(encodeMediaUrl(null)).toBe('');
    expect(encodeMediaUrl('')).toBe('');
  });

  it('编码结果能真的取到文件（与后端 quote() 一致）', () => {
    // 后端 urllib.parse.quote('牡蛎肽粉_1x1.webp') 的结果，两条链路必须一致，
    // 否则前端拼的 URL 与后端静态目录实际文件名对不上。
    const expected =
      '%E7%89%A1%E8%9B%8E%E8%82%BD%E7%B2%89_1x1.webp';
    expect(encodeMediaUrl('牡蛎肽粉_1x1.webp')).toBe(expected);
  });
});

/**
 * 生产环境可达性：`/uploads/...` 相对谁。
 *
 * 背景（生产事故预演）：`food_materials.image_url` 是相对**后端主机**的路径。
 * 同源部署靠前端 origin 上的 nginx `/uploads` 反代；一旦前后端分域或换 CDN，
 * 同源就没有这个代理，图片会全部失效。这里钉死两种模式的取舍。
 */
describe('resolveMediaUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('默认同源：不加前缀，交给 nginx / Vite 代理', () => {
    expect(resolveMediaUrl('/uploads/products/peptides/牡蛎肽粉_1x1.webp')).toBe(
      '/uploads/products/peptides/%E7%89%A1%E8%9B%8E%E8%82%BD%E7%B2%89_1x1.webp',
    );
  });

  it('配置 VITE_MEDIA_BASE_URL 后，/uploads 拼上后端/CDN 主机', () => {
    vi.stubEnv('VITE_MEDIA_BASE_URL', 'https://api.example.com');
    expect(resolveMediaUrl('/uploads/products/peptides/a_1x1.webp')).toBe(
      'https://api.example.com/uploads/products/peptides/a_1x1.webp',
    );
  });

  it('基址尾斜杠不会拼出双斜杠', () => {
    vi.stubEnv('VITE_MEDIA_BASE_URL', 'https://cdn.example.com/');
    expect(resolveMediaUrl('/uploads/x.webp')).toBe('https://cdn.example.com/uploads/x.webp');
  });

  it('前端 public 资源（/peptides）永不加后端前缀', () => {
    // 辞条产品图住在前端 public/，跟随前端 origin。误加 API 前缀会指向不存在的地址。
    vi.stubEnv('VITE_MEDIA_BASE_URL', 'https://api.example.com');
    expect(resolveMediaUrl('/peptides/牡蛎肽粉_4x3.webp')).toBe(
      '/peptides/%E7%89%A1%E8%9B%8E%E8%82%BD%E7%B2%89_4x3.webp',
    );
  });

  it('已是绝对地址的原样返回（不再拼前缀）', () => {
    vi.stubEnv('VITE_MEDIA_BASE_URL', 'https://api.example.com');
    expect(resolveMediaUrl('https://cdn.other.com/uploads/x.webp')).toBe(
      'https://cdn.other.com/uploads/x.webp',
    );
    expect(resolveMediaUrl('data:image/png;base64,AAAA')).toBe('data:image/png;base64,AAAA');
  });

  it('协议相对地址（//host/...）原样返回', () => {
    vi.stubEnv('VITE_MEDIA_BASE_URL', 'https://api.example.com');
    expect(resolveMediaUrl('//cdn.example.com/x.webp')).toBe('//cdn.example.com/x.webp');
  });

  it('不从 hostname 自动推断 :8000（生产后端在 nginx 后同源，:8000 未对外）', () => {
    // 这条是防回归：曾经 utils/api-config.ts 的 getBackendUrl() 会对非 localhost
    // 返回 `${hostname}:8000`，照抄进媒体解析就会把能用的同源代理换成必然失败的直连。
    vi.unstubAllEnvs();
    const out = resolveMediaUrl('/uploads/x.webp');
    expect(out).toBe('/uploads/x.webp');
    expect(out).not.toContain(':8000');
  });

  it('空值仍返回空串', () => {
    vi.stubEnv('VITE_MEDIA_BASE_URL', 'https://api.example.com');
    expect(resolveMediaUrl(undefined)).toBe('');
    expect(resolveMediaUrl(null)).toBe('');
    expect(resolveMediaUrl('')).toBe('');
  });

  // ── 核查轮补的边界（2026-12-21）──────────────────────────────────

  it('后端提供的 /api/ 媒体（药典图）也要拼基址', () => {
    // 606 张药典图是 /api/v1/rmchm/images/<中文>.jpg，分域部署时不拼基址会全部裂图
    vi.stubEnv('VITE_MEDIA_BASE_URL', 'https://api.example.com');
    expect(resolveMediaUrl('/api/v1/rmchm/images/香薷.jpg')).toBe(
      'https://api.example.com/api/v1/rmchm/images/%E9%A6%99%E8%96%B7.jpg',
    );
  });

  it('前导空格被 trim，不会变成 %20/uploads', () => {
    expect(resolveMediaUrl('  /uploads/a.webp  ')).toBe('/uploads/a.webp');
  });

  it('缺前导斜杠的相对路径会被根锚定', () => {
    // 否则浏览器按当前路由解析成 /peptide-dictionary/uploads/a.webp → 静默 404
    expect(resolveMediaUrl('uploads/a.webp')).toBe('/uploads/a.webp');
  });

  it('形态非法的 VITE_MEDIA_BASE_URL 被忽略（不静默产出坏 URL）', () => {
    // 运维最容易从 VITE_API_BASE_URL 抄成 /api，或漏写 scheme
    vi.stubEnv('VITE_MEDIA_BASE_URL', '/api');
    expect(resolveMediaUrl('/uploads/a.webp')).toBe('/uploads/a.webp');
    vi.stubEnv('VITE_MEDIA_BASE_URL', 'evil.com');
    expect(resolveMediaUrl('/uploads/a.webp')).toBe('/uploads/a.webp');
  });

  it('非 http(s)/data/blob 的 scheme 被丢弃', () => {
    expect(resolveMediaUrl('javascript:alert(1)')).toBe('');
    expect(resolveMediaUrl('ftp://x/a.webp')).toBe('');
  });

  it('query 与 fragment 保留，路径部分照常编码', () => {
    expect(resolveMediaUrl('/uploads/牡蛎肽粉_1x1.webp?x=1#f')).toBe(
      '/uploads/%E7%89%A1%E8%9B%8E%E8%82%BD%E7%B2%89_1x1.webp?x=1#f',
    );
  });
});
