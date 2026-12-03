#!/usr/bin/env node
/* eslint-disable no-console */
/**
 * home-snapshot.mjs — 首页 `/` 预渲染快照生成器（方案 B：无浏览器、构建期内联）
 *
 * 背景（GEO P0）：首页所有 GEO 信号原本锁在 HomeSEO.tsx 的 useEffect +
 *   head.ts 的 document.createElement 注入里，初始 HTML 是空 <div id="root">，
 *   不执行 JS 的 AI 爬虫（GPTBot / ClaudeBot / PerplexityBot / Google-Extended）
 *   抓 http://rmfood.cn/ 只能拿到空白壳，零结构化信号。
 *
 * 本模块职责（Vite build 之后，由 `npm run build` 末尾的 post-build 步骤调用 main()）：
 *   1. 加载 src/i18n/zh-CN/pages/home.ts 的真实 zh-CN 文案对象
 *      （单一事实来源，不复制字符串，杜绝与源翻译漂移）。
 *   2. 组装 <head> GEO 信号：title / description / keywords / canonical /
 *      og:* 全系列 / twitter:* / JSON-LD（Organization + WebSite + SoftwareApplication）。
 *      与 HomeSEO.tsx 逐字段对齐；所有 URL 一律 http://（生产 https 不可达）。
 *   3. 组装 #root 内的首屏可见快照（hero 标题/副标题 + about 段落 + 6 个数据资产
 *      label/value + 平台能力要点 + 页脚品牌）。
 *
 * hydration 纪律：React 的 createRoot().render() 会**清空 #root 既有 children 再挂载**，
 *   因此静态快照在 JS 加载后被正常接管、不会触发 hydration mismatch 报错。
 *   快照根节点带 data-prerendered 标记，便于调试识别。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.resolve(__dirname, '..');
const HOME_TS = path.join(FRONTEND, 'src', 'i18n', 'zh-CN', 'pages', 'home.ts');
const homeUrl = pathToFileURL(HOME_TS).href;

const SITE_URL = 'http://rmfood.cn/';

/** og:locale 下划线格式（与 i18n.language 的连字符格式不同）。 */
const OG_LOCALE = { 'zh-CN': 'zh_CN', 'en-US': 'en_US', 'de-DE': 'de_DE' };

function extractHome(tree) {
  const home = tree?.home;
  if (!home) throw new Error('[home-snapshot] 无法从 home.ts 解析出 home 文案树');
  return home;
}

/**
 * 加载 zh-CN 首页文案树（单一事实来源 = src/i18n/zh-CN/pages/home.ts）。
 *
 * home.ts 是纯对象字面量（零 import、零类型注解），因此最稳的加载方式是
 * Node 22 原生 `--experimental-strip-types`，完全不依赖 esbuild / rolldown。
 * 优先级：
 *   1. 当前进程已带 `--experimental-strip-types` → 直接 dynamic import。
 *   2. 否则 spawn 一个带该 flag 的子进程加载（Node >= 22.6，CI Node 22.22 满足）。
 *   3. 兜底 esbuild（Vite ≤7 环境里 esbuild 是传递依赖）。
 */
async function loadHomeI18n() {
  if (process.execArgv.includes('--experimental-strip-types')) {
    const mod = await import(homeUrl);
    return extractHome(mod.default ?? mod);
  }
  try {
    return await loadViaFlagSubprocess();
  } catch (e) {
    console.warn('[home-snapshot] flag 子进程加载失败，改用 esbuild 兜底:', e.message);
    return loadViaEsbuild();
  }
}

/** spawn `node --experimental-strip-types` 子进程，序列化 home 树为 JSON 返回。 */
function loadViaFlagSubprocess() {
  const code = `import(${JSON.stringify(homeUrl)}).then(m=>{process.stdout.write(JSON.stringify(m.default??m))}).catch(e=>{console.error(e.message);process.exit(1)})`;
  const args = [...process.execArgv.filter((a) => a !== '--experimental-strip-types'), '--experimental-strip-types', '-e', code];
  const child = spawn(process.execPath, args, { cwd: FRONTEND, stdio: ['ignore', 'pipe', 'pipe'] });
  return new Promise((resolve, reject) => {
    let out = '', err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', reject);
    child.on('close', (exitCode) => {
      if (exitCode !== 0) return reject(new Error(`flag 子进程退出 ${exitCode}: ${err.slice(0, 200)}`));
      try { resolve(extractHome(JSON.parse(out))); }
      catch (e) { reject(e); }
    });
  });
}

/** esbuild 兜底（仅在前两步都不可用时）。 */
async function loadViaEsbuild() {
  // ESM 里无 require，用 createRequire 从 frontend 的依赖闭包里解析 esbuild。
  const { createRequire } = await import('node:module');
  const req = createRequire(path.join(FRONTEND, 'package.json'));
  const esbuild = req('esbuild');
  const source = readFileSync(HOME_TS, 'utf8');
  const { code } = esbuild.transformSync(source, { loader: 'ts', format: 'cjs', target: 'node18' });
  const mod = { exports: {} };
  // eslint-disable-next-line no-new-func
  new Function('module', 'exports', code)(mod, mod.exports);
  return extractHome(mod.exports.default ?? mod.exports);
}

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 组装 <head> GEO 信号（返回要注入的 HTML 片段）。 */
function buildHeadTags(seo, language = 'zh-CN') {
  const title = seo.title;
  const description = seo.description;
  const keywords = seo.keywords;
  const siteName = seo.siteName;
  const ogLocale = OG_LOCALE[language] ?? 'zh_CN';
  const ogImage = 'http://rmfood.cn/og-cover.png';
  const logoUrl = 'http://rmfood.cn/logo.png';

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': 'http://rmfood.cn/#organization',
        name: siteName,
        url: SITE_URL,
        logo: { '@type': 'ImageObject', url: logoUrl, width: 512, height: 512 },
        description: seo.orgDescription,
        foundingDate: '2018',
        contactPoint: {
          '@type': 'ContactPoint',
          contactType: 'customer service',
          email: 'contact@rmfood.cn',
          areaServed: 'CN',
          availableLanguage: ['zh-CN', 'en-US', 'de-DE'],
        },
      },
      {
        '@type': 'WebSite',
        '@id': 'http://rmfood.cn/#website',
        url: SITE_URL,
        name: siteName,
        description: seo.websiteDescription,
        publisher: { '@id': 'http://rmfood.cn/#organization' },
        inLanguage: language,
      },
      {
        '@type': 'SoftwareApplication',
        '@id': 'http://rmfood.cn/#software',
        name: seo.appName,
        url: SITE_URL,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web',
        description: seo.appDescription,
        publisher: { '@id': 'http://rmfood.cn/#organization' },
        featureList: seo.featureList,
      },
    ],
  };

  const metas = [
    ['name', 'description', description],
    ['name', 'keywords', keywords],
    ['name', 'author', seo.author],
    ['name', 'robots', 'index, follow, max-image-preview:large'],
    ['property', 'og:title', title],
    ['property', 'og:description', description],
    ['property', 'og:type', 'website'],
    ['property', 'og:url', SITE_URL],
    ['property', 'og:locale', ogLocale],
    ['property', 'og:site_name', siteName],
    ['property', 'og:image', ogImage],
    ['property', 'og:image:alt', seo.ogImageAlt],
    ['property', 'og:image:width', '1200'],
    ['property', 'og:image:height', '630'],
    ['property', 'og:image:type', 'image/png'],
    ['name', 'twitter:card', 'summary_large_image'],
    ['name', 'twitter:title', title],
    ['name', 'twitter:description', description],
    ['name', 'twitter:creator', '@rmfood'],
    ['name', 'twitter:image', ogImage],
    ['name', 'twitter:image:alt', seo.ogImageAlt],
  ];

  const metaHtml = metas
    .map(([attr, key, val]) => `    <meta ${attr}="${key}" content="${esc(val)}" data-prerendered />`)
    .join('\n');

  const jsonLdHtml =
    `    <script type="application/ld+json" data-prerendered>${JSON.stringify(jsonLd)}</script>`;

  return { title, metaHtml, jsonLdHtml };
}

/** 组装 #root 内的首屏可见静态快照（中文，覆盖爬虫可读的关键正文）。 */
function buildBodySnapshot(home) {
  const brand = home.brand.name;
  const { hero, about, pillars, dataAssets } = home;

  const pillarItems = pillars.items
    .map((p) => `        <div class="hp-card"><h3>${esc(p.title)}</h3><p>${esc(p.desc)}</p></div>`)
    .join('\n');

  const dataItems = dataAssets.items
    .map(
      (d) =>
        `        <div class="hp-card"><div class="hp-kpi-value">${esc(d.value)}<span class="hp-kpi-unit">${esc(d.unit)}</span></div><div class="hp-kpi-label">${esc(d.label)}</div><div class="hp-kpi-desc">${esc(d.desc)}</div></div>`,
    )
    .join('\n');

  return `<div data-prerendered="home-zh-CN">
      <section class="hp-section" aria-labelledby="hp-hero-title">
        <span class="hp-eyebrow">${esc(hero.eyebrow)}</span>
        <h1 id="hp-hero-title" class="hp-hero-title">${esc(hero.titleLine1)} ${esc(hero.titleLine2)}</h1>
        <p class="hp-hero-sub">${esc(hero.subtitle)}</p>
        <p class="hp-cta-hint"><a href="/login">${esc(hero.ctaPrimary)}</a> · <a href="#innovation">${esc(hero.ctaSecondary)}</a></p>
      </section>
      <section id="about" class="hp-section hp-section-alt" aria-labelledby="hp-about-title">
        <span class="hp-eyebrow">${esc(about.eyebrow)}</span>
        <h2 id="hp-about-title" class="hp-h2">${esc(about.title)}</h2>
        <p class="hp-lead">${esc(about.lead)}</p>
        <div class="hp-badges">
          <span>${esc(about.badges.evidence)}</span>
          <span>${esc(about.badges.quantified)}</span>
          <span>${esc(about.badges.compliant)}</span>
        </div>
      </section>
      <section id="platform" class="hp-section" aria-labelledby="hp-platform-title">
        <h2 id="hp-platform-title" class="hp-h2">${esc(pillars.title)}</h2>
${pillarItems}
      </section>
      <section id="data" class="hp-section" aria-labelledby="hp-data-title">
        <h2 id="hp-data-title" class="hp-h2">${esc(dataAssets.title)}</h2>
        <p class="hp-lead">${esc(dataAssets.lead)}</p>
${dataItems}
      </section>
      <footer class="hp-footer"><span>${esc(brand)}</span> · ${esc(home.brand.slogan)}</footer>
    </div>`;
}

/**
 * 就地改造 dist/index.html（字符串 → 改造后的字符串）。
 * 幂等：先剥除已注入的 data-prerendered 片段再重新注入。
 */
export async function injectHomeSnapshot(html) {
  const home = await loadHomeI18n();
  const { title, metaHtml, jsonLdHtml } = buildHeadTags(home.seo);
  const bodySnapshot = buildBodySnapshot(home);

  // ── 幂等清理：移除上一次注入的片段 ──
  let next = html.replace(/<script type="application\/ld\+json" data-prerendered>[\s\S]*?<\/script>/g, '');
  next = next.replace(/<meta [^>]*data-prerendered\s*\/?>(\n|\r)?/g, '');
  next = next.replace(/<link rel="canonical" data-prerendered[^>]*>(\n|\r)?/g, '');
  next = next.replace(/<div data-prerendered="home-zh-CN">[\s\S]*?<\/footer>\s*<\/div>/g, '');

  // ── <head>：在 </head> 前注入 meta 块 + canonical + JSON-LD ──
  const headBlock = `\n    <!-- ⬇️ build-time prerender (home-snapshot.mjs, zh-CN)：供不执行 JS 的 AI 爬虫读取 -->\n${metaHtml}\n    <link rel="canonical" href="${SITE_URL}" data-prerendered />\n${jsonLdHtml}\n  `;
  next = next.replace('</head>', `${headBlock}</head>`);

  // ── <title>：对齐 HomeSEO 的 document.title ──
  next = next.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`);

  // ── #root：注入静态快照（createRoot().render() 会清空既有 children 接管）──
  // 注意：Vite 8 把模块 bundle <script> 放在 <head>，#root 是末尾的空容器，
  // 所以只需把快照塞进 #root 即可，无需挪动 bundle script。
  if (next.includes('<div id="root">')) {
    next = next.replace(/<div id="root">[\s\S]*?<\/div>/, `<div id="root">\n    ${bodySnapshot}\n  </div>`);
  } else {
    console.warn('[home-snapshot] ⚠️ 未找到 <div id="root">，快照未注入正文');
  }

  return next;
}

/**
 * 主入口：读取 dist/index.html，注入快照，写回。
 * 由 `npm run build` 末尾的 `node scripts/home-snapshot.mjs` 调用。
 */
export async function main() {
  const distIndex = path.join(FRONTEND, 'dist', 'index.html');
  const html = readFileSync(distIndex, 'utf8');
  const out = await injectHomeSnapshot(html);
  writeFileSync(distIndex, out, 'utf8');
  const kb = (out.length / 1024).toFixed(1);
  console.log(`[home-snapshot] ✅ 已注入 dist/index.html（${kb} KB）`);
}

// 直接执行本文件时运行（ESM：比较 argv[1] 与本文件路径）
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error('[home-snapshot] 失败:', e.message);
    process.exit(1);
  });
}
