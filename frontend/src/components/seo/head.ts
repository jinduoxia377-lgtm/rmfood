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
 *   - 所有对外 URL 一律 https://（apex，无 www），由调用方保证；源见 config/site.ts。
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
  // 先移除旧的 JSON-LD：同时识别运行时标记(data-seo-script)与构建期预渲染标记(data-prerendered)，
  // 否则 home-snapshot.mjs 注入的构建期 ld+json 清理不到，会与运行时块叠加成 2 份重复 @graph。
  document
    .querySelectorAll('script[data-seo-script], script[data-prerendered]')
    .forEach((el) => el.remove());

  const script = document.createElement('script');
  script.setAttribute('type', 'application/ld+json');
  script.setAttribute('data-seo-script', 'true');
  script.textContent = JSON.stringify(data);
  document.head.appendChild(script);
}

/**
 * 写入一组 <link rel="alternate" hreflang>。
 *
 * 原为 HomeSEO.tsx 内的局部函数；landing 也需要同一组互指标签，故提到共享模块，
 * 避免两份实现漂移（hreflang 只写一份，语义由调用方给全）。
 *
 * 先清理本工具此前写入的（data-hreflang 标记），避免语言切换/页间导航叠加重复标签。
 */
export function setHreflang(entries: Array<{ lang: string; href: string }>) {
  document.querySelectorAll('link[rel="alternate"][data-hreflang]').forEach((el) => el.remove());
  for (const { lang, href } of entries) {
    const link = document.createElement('link');
    link.setAttribute('rel', 'alternate');
    link.setAttribute('hreflang', lang);
    link.setAttribute('href', href);
    link.setAttribute('data-hreflang', 'true');
    document.head.appendChild(link);
  }
}
