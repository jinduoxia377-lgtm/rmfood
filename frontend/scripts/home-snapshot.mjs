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
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.resolve(__dirname, '..');

// 多语言首页配置：每语言各自的可索引 URL（GEO hreflang 前提 = 每语言独立 URL）。
//   canonical  —— 该语言页的自指规范地址（hreflang 语义：此 URL 即此语言）
//   htmlLang   —— <html lang> 取值（en/de 用主语言标签，与 Google hreflang 区域格式一致）
//   outDir     —— 相对 dist 的输出子目录（zh 为 '' → dist/index.html）
const LANGS = [
  { code: 'zh-CN', dir: 'zh-CN', outDir: '',   canonical: 'http://rmfood.cn/',   htmlLang: 'zh-CN' },
  { code: 'en-US', dir: 'en-US', outDir: 'en', canonical: 'http://rmfood.cn/en', htmlLang: 'en' },
  { code: 'de-DE', dir: 'de-DE', outDir: 'de', canonical: 'http://rmfood.cn/de', htmlLang: 'de' },
];
// x-default 指向中文（站点默认语言）
const X_DEFAULT_CANONICAL = LANGS[0].canonical;

const SITE_URL = 'http://rmfood.cn/';

function homeTsPath(dir) {
  return path.join(FRONTEND, 'src', 'i18n', dir, 'pages', 'home.ts');
}

/** og:locale 下划线格式（与 i18n.language 的连字符格式不同）。 */
const OG_LOCALE = { 'zh-CN': 'zh_CN', 'en-US': 'en_US', 'de-DE': 'de_DE' };

function extractHome(tree) {
  const home = tree?.home;
  if (!home) throw new Error('[home-snapshot] 无法从 home.ts 解析出 home 文案树');
  return home;
}

/**
 * 一次性加载三语首页文案树（单一事实来源 = src/i18n/{dir}/pages/home.ts）。
 *
 * home.ts 是纯对象字面量（零 import、零类型注解），因此最稳的加载方式是
 * Node 22 原生 `--experimental-strip-types`，完全不依赖 esbuild / rolldown。
 * 优先级：
 *   1. 当前进程已带 `--experimental-strip-types` → 直接 dynamic import 三份。
 *   2. 否则 spawn 一个带该 flag 的子进程一次性加载三份（省开销）。
 *   3. 兜底 esbuild（Vite ≤7 环境里 esbuild 是传递依赖）。
 * 返回 { 'zh-CN': home, 'en-US': home, 'de-DE': home }。
 */
async function loadAllHomeI18n() {
  const urls = LANGS.map((l) => pathToFileURL(homeTsPath(l.dir)).href);
  if (process.execArgv.includes('--experimental-strip-types')) {
    const mods = await Promise.all(urls.map((u) => import(u)));
    return zipHomes(mods.map((m) => m.default ?? m));
  }
  try {
    return await loadAllViaFlagSubprocess(urls);
  } catch (e) {
    console.warn('[home-snapshot] flag 子进程加载失败，改用 esbuild 兜底:', e.message);
    return await loadAllViaEsbuild(urls);
  }
}

/** 把加载到的三份 home 树按 LANGS 顺序映射成 { code: home }。 */
function zipHomes(trees) {
  const out = {};
  LANGS.forEach((l, i) => { out[l.code] = extractHome(trees[i]); });
  return out;
}

/** spawn `node --experimental-strip-types` 子进程，一次加载三份 home 树。 */
function loadAllViaFlagSubprocess(urls) {
  const code =
    `Promise.all([${urls.map((u) => `import(${JSON.stringify(u)})`).join(',')}])` +
    `.then(ms=>process.stdout.write(JSON.stringify(ms.map(m=>m.default??m))))` +
    `.catch(e=>{console.error(e.message);process.exit(1)})`;
  const args = [...process.execArgv.filter((a) => a !== '--experimental-strip-types'), '--experimental-strip-types', '-e', code];
  const child = spawn(process.execPath, args, { cwd: FRONTEND, stdio: ['ignore', 'pipe', 'pipe'] });
  return new Promise((resolve, reject) => {
    let out = '', err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', reject);
    child.on('close', (exitCode) => {
      if (exitCode !== 0) return reject(new Error(`flag 子进程退出 ${exitCode}: ${err.slice(0, 200)}`));
      try { resolve(zipHomes(JSON.parse(out))); }
      catch (e) { reject(e); }
    });
  });
}

/** esbuild 兜底（仅在前两步都不可用时）：循环加载三份。 */
async function loadAllViaEsbuild(urls) {
  const { createRequire } = await import('node:module');
  const req = createRequire(path.join(FRONTEND, 'package.json'));
  const esbuild = req('esbuild');
  const trees = urls.map((u, i) => {
    const source = readFileSync(homeTsPath(LANGS[i].dir), 'utf8');
    const { code } = esbuild.transformSync(source, { loader: 'ts', format: 'cjs', target: 'node18' });
    const mod = { exports: {} };
    // eslint-disable-next-line no-new-func
    new Function('module', 'exports', code)(mod, mod.exports);
    return mod.exports.default ?? mod.exports;
  });
  return zipHomes(trees);
}

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 组装 hreflang 四标签（三语互指 + x-default→zh）。三页此块完全相同，形成闭环。 */
function buildHreflang() {
  const tags = LANGS.map(
    (l) => `    <link rel="alternate" hreflang="${l.htmlLang}" href="${l.canonical}" data-prerendered />`,
  );
  tags.push(`    <link rel="alternate" hreflang="x-default" href="${X_DEFAULT_CANONICAL}" data-prerendered />`);
  return tags.join('\n');
}

/** 组装 <head> GEO 信号（返回要注入的 HTML 片段）。canonical/og:url 随语言自指。 */
function buildHeadTags(seo, language = 'zh-CN', canonical = SITE_URL) {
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
    ['name', 'application-name', siteName],
    ['name', 'author', seo.author],
    ['name', 'robots', 'index, follow, max-image-preview:large'],
    ['property', 'og:title', title],
    ['property', 'og:description', description],
    ['property', 'og:type', 'website'],
    ['property', 'og:url', canonical],
    ['property', 'og:locale', ogLocale],
    // og:locale:alternate：列出除自身外的另两种语言，供社交/生成式平台发现语言变体
    ...LANGS.filter((l) => l.code !== language).map((l) => ['property', 'og:locale:alternate', OG_LOCALE[l.code]]),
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

/** 组装 #root 内的首屏可见静态快照（覆盖爬虫可读的关键正文）。根节点标记随语言。 */
function buildBodySnapshot(home, code = 'zh-CN') {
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

  return `<div data-prerendered="home-${code}">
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
 * 就地改造一份 dist/index.html（字符串 → 改造后的字符串）。
 * 纯函数：每轮都以 vite 产出的原始 index.html 为输入，避免多语言循环互相污染。
 * 幂等：先剥除已注入的 data-prerendered 片段再重新注入。
 */
export function injectHomeSnapshot(html, langEntry, home) {
  const { code, canonical, htmlLang } = langEntry;
  const { title, metaHtml, jsonLdHtml } = buildHeadTags(home.seo, code, canonical);
  const hreflangHtml = buildHreflang();
  const bodySnapshot = buildBodySnapshot(home, code);

  // ── 幂等清理：移除上一次注入的片段 ──
  let next = html.replace(/<script type="application\/ld\+json" data-prerendered>[\s\S]*?<\/script>/g, '');
  next = next.replace(/<meta [^>]*data-prerendered\s*\/?>(\n|\r)?/g, '');
  next = next.replace(/<link rel="canonical"[^>]*data-prerendered[^>]*>(\n|\r)?/g, '');
  next = next.replace(/<link rel="alternate" hreflang="[^"]*" data-prerendered[^>]*>(\n|\r)?/g, '');
  next = next.replace(/<div data-prerendered="home-[^"]*">[\s\S]*?<\/footer>\s*<\/div>/g, '');

  // ── 剥除 base 模板硬编码的原生 meta（避免与下方注入的本地化版本重复）──
  // index.html:12 硬编码了中文 description/keywords/application-name，注入器只增不删会导致：
  //   ① 每页 2 条 description；② en/de 页残留中文描述（爬虫先读到中文摘要）；③ 旧措辞合规风险。
  // 注入块 metaHtml 已含本地化的 description/keywords/application-name，故此处安全剥除原生版本。
  next = next.replace(/<meta[^>]*name="description"[^>]*>(\n|\r)?/gi, '');
  next = next.replace(/<meta[^>]*name="keywords"[^>]*>(\n|\r)?/gi, '');
  next = next.replace(/<meta[^>]*name="application-name"[^>]*>(\n|\r)?/gi, '');

  // ── <html lang>：en/de 覆盖为对应主语言（供 JS 接管前爬虫与无障碍读取）──
  next = next.replace(/<html lang="[^"]*">/, `<html lang="${htmlLang}">`);

  // ── <head>：在 </head> 前注入 meta 块 + hreflang + canonical + JSON-LD ──
  const headBlock = `\n    <!-- ⬇️ build-time prerender (home-snapshot.mjs, ${code})：供不执行 JS 的 AI 爬虫读取 -->\n${metaHtml}\n${hreflangHtml}\n    <link rel="canonical" href="${canonical}" data-prerendered />\n${jsonLdHtml}\n  `;
  next = next.replace('</head>', `${headBlock}</head>`);

  // ── <title>：对齐 HomeSEO 的 document.title ──
  next = next.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`);

  // ── #root：注入静态快照（createRoot().render() 会清空既有 children 接管）──
  if (next.includes('<div id="root">')) {
    next = next.replace(/<div id="root">[\s\S]*?<\/div>/, `<div id="root">\n    ${bodySnapshot}\n  </div>`);
  } else {
    console.warn('[home-snapshot] ⚠️ 未找到 <div id="root">，快照未注入正文');
  }

  return next;
}

/**
 * 主入口：以 vite 产出的原始 dist/index.html 为模板，循环注入三语快照。
 * zh → dist/index.html；en → dist/en/index.html；de → dist/de/index.html。
 * 由 `npm run build` 末尾的 `node scripts/home-snapshot.mjs` 调用。
 */
export async function main() {
  const homes = await loadAllHomeI18n();
  const distIndex = path.join(FRONTEND, 'dist', 'index.html');
  const baseHtml = readFileSync(distIndex, 'utf8'); // 始终以未污染的原始产物为模板

  for (const langEntry of LANGS) {
    const outPath = langEntry.outDir
      ? path.join(FRONTEND, 'dist', langEntry.outDir, 'index.html')
      : distIndex;
    if (langEntry.outDir) mkdirSync(path.dirname(outPath), { recursive: true });
    const out = injectHomeSnapshot(baseHtml, langEntry, homes[langEntry.code]);
    writeFileSync(outPath, out, 'utf8');
    const kb = (out.length / 1024).toFixed(1);
    console.log(`[home-snapshot] ✅ ${langEntry.code} → ${path.relative(FRONTEND, outPath)}（${kb} KB）`);
  }
}

// 直接执行本文件时运行（ESM：比较 argv[1] 与本文件路径）
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error('[home-snapshot] 失败:', e.message);
    process.exit(1);
  });
}
