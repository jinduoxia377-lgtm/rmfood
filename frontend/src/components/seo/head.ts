/**
 * head.ts — 共享的 document head 操作工具
 *
 * 从落地页 SEO.tsx 抽出的 4 个纯 DOM 助手，供 HomeSEO / Landing SEO 共用，
 * 避免两套页面各自复制同一份 meta 注入逻辑。
 *
 * 关键约束：
 *   - setCanonical / setMeta / setMetaProperty 都是「改写单个已有标签」，不会追加重复标签，
 *     因此每个路由只挂载一个 SEO 组件即可保证 canonical 唯一。
 *   - setJsonLd 通过 data-seo-script 标记先清理旧脚本，避免多次挂载叠加 JSON-LD。
 *   - 所有对外 URL 一律 http://（生产 https 不可达），由调用方保证。
 */

export function setMeta(name: string, content: string) {
  let el = document.querySelector(`meta[name="${name}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute('name', name);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

export function setMetaProperty(property: string, content: string) {
  let el = document.querySelector(`meta[property="${property}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute('property', property);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

export function setCanonical(url: string) {
  let el = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', url);
}

export function setJsonLd(data: object) {
  // 先移除旧的 JSON-LD（通过 data-seo-script 标记识别）
  document.querySelectorAll('script[data-seo-script]').forEach((el) => el.remove());

  const script = document.createElement('script');
  script.setAttribute('type', 'application/ld+json');
  script.setAttribute('data-seo-script', 'true');
  script.textContent = JSON.stringify(data);
  document.head.appendChild(script);
}
