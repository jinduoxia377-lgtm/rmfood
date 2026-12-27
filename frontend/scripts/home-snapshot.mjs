#!/usr/bin/env node
/* eslint-disable no-console */
/**
 * home-snapshot.mjs — 首页 `/` + 5 个 section 子页 的预渲染快照生成器
 * （方案 B：无浏览器、构建期内联）
 *
 * 背景（GEO P0）：所有 GEO 信号原本锁在 HomeSEO.tsx 的 useEffect +
 *   head.ts 的 document.createElement 注入里，初始 HTML 是空 <div id="root">，
 *   不执行 JS 的 AI 爬虫（GPTBot / ClaudeBot / PerplexityBot / Google-Extended）
 *   抓 https://rmfood.cn/ 只能拿到空白壳，零结构化信号。
 *
 * 本模块职责（Vite build 之后，由 `npm run build` 末尾的 post-build 步骤调用 main()）：
 *   1. 加载 src/i18n/{dir}/pages/home.ts 的真实文案对象
 *      （单一事实来源，不复制字符串，杜绝与源翻译漂移）。
 *   2. 组装 <head> GEO 信号：title / description / keywords / canonical /
 *      og:* 全系列 / twitter:* / hreflang / JSON-LD（Organization + WebSite + SoftwareApplication）。
 *      与 HomeSEO.tsx 逐字段对齐；所有 URL 一律 http://（生产 https 不可达）。
 *   3. 组装 #root 内的首屏可见快照（每页取对应 section 的正文）。
 *
 * 产出（3 首页 + 5 子页 × 3 语言 = 18 静态页）：
 *   首页    —— dist/index.html、dist/en/index.html、dist/de/index.html（保持既有产出不变）
 *   section —— dist/{platform|innovation|data|stories|about-platform}/index.html
 *              dist/en/{...}/index.html、dist/de/{...}/index.html
 *              canonical 自指 https://rmfood.cn[/{en|de}]/{page}，hreflang 每页一组互指。
 *
 * hydration 纪律：React 的 createRoot().render() 会**清空 #root 既有 children 再挂载**，
 *   因此静态快照在 JS 加载后被正常接管、不会触发 hydration mismatch 报错。
 *   快照根节点带 data-prerendered 标记，便于调试识别。
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.resolve(__dirname, '..');

// 多语言配置：每语言各自的可索引 URL（GEO hreflang 前提 = 每语言独立 URL）。
//   canonical —— 首页该语言的自指规范地址（seoPath='' 时使用）
//   base      —— 该语言的前缀基址（section 页 canonical = base + seoPath）
//   htmlLang  —— <html lang> 取值（en/de 用主语言标签，与 Google hreflang 区域格式一致）
//   outDir    —— 相对 dist 的输出子目录（zh 为 '' → dist/index.html）
const LANGS = [
  { code: 'zh-CN', dir: 'zh-CN', outDir: '',   canonical: 'https://rmfood.cn/',   base: 'https://rmfood.cn',     htmlLang: 'zh-CN' },
  { code: 'en-US', dir: 'en-US', outDir: 'en', canonical: 'https://rmfood.cn/en', base: 'https://rmfood.cn/en',  htmlLang: 'en' },
  { code: 'de-DE', dir: 'de-DE', outDir: 'de', canonical: 'https://rmfood.cn/de', base: 'https://rmfood.cn/de',  htmlLang: 'de' },
];
// x-default 指向中文（站点默认语言）
const X_DEFAULT_CANONICAL = LANGS[0].canonical;

const SITE_URL = 'https://rmfood.cn/';

/**
 * 5 个 section 子页配置（与 App.tsx 路由 + config/routeTitles.ts 对齐）。
 *   slug          —— dist 输出子目录名（= 路由段）
 *   seoPath       —— 该页 canonical 路径（自指，无尾斜杠，对齐 nginx 301 目标）
 *   titleRouteKey —— 页面名在 titles.routes.* 里的键（与运行时 TitleManager 同源）
 *   descKeys      —— description 候选链：取第一个非空翻译（pillars/stories 无 lead，
 *                    回落到 eyebrow/title，与 HomeSEO SECTION_SEO 逐字段一致）。
 *   body          —— 该页静态正文快照构造器（从 home 文案树取对应 section 文案）。
 *
 * 标题格式与运行时一致：`{页面名} · {站点名}`（2026-12 标题改造前这里是
 * `pillars.title` 之类的长营销句，静态 HTML 与 SPA 运行时两套标题）。
 */
const SECTIONS = [
  { slug: 'platform',       seoPath: '/platform',       titleRouteKey: 'platform',   descKeys: ['pillars.eyebrow', 'pillars.title'],    body: bodyPlatform },
  { slug: 'innovation',     seoPath: '/innovation',     titleRouteKey: 'innovation', descKeys: ['innovation.lead'],                     body: bodyInnovation },
  { slug: 'data',           seoPath: '/data',           titleRouteKey: 'data',       descKeys: ['dataAssets.lead'],                     body: bodyData },
  { slug: 'stories',        seoPath: '/stories',        titleRouteKey: 'stories',    descKeys: ['stories.eyebrow', 'stories.title'],    body: bodyStories },
  { slug: 'about-platform', seoPath: '/about-platform', titleRouteKey: 'aboutPlatform', descKeys: ['seo.description'],                  body: bodyAbout, seoSource: 'about' },
];

function homeTsPath(dir) {
  return path.join(FRONTEND, 'src', 'i18n', dir, 'pages', 'home.ts');
}

/** about.ts 路径（/about-platform 的独立 SEO 源 pages.about.seo.*，与运行时 HomeSEO 一致）。 */
function aboutTsPath(dir) {
  return path.join(FRONTEND, 'src', 'i18n', dir, 'pages', 'about.ts');
}

/** titles.ts 路径（页面名唯一来源，与 config/routeTitles.ts + TitleManager 同源）。 */
function titlesTsPath(dir) {
  return path.join(FRONTEND, 'src', 'i18n', dir, 'titles.ts');
}

/** og:locale 下划线格式（与 i18n.language 的连字符格式不同）。 */
const OG_LOCALE = { 'zh-CN': 'zh_CN', 'en-US': 'en_US', 'de-DE': 'de_DE' };

/** 某语言在某 seoPath 上的自指 canonical：seoPath 为空 → 首页 canonical；否则 base+seoPath。 */
function canonForLang(seoPath, lang) {
  return seoPath ? `${lang.base}${seoPath}` : lang.canonical;
}

/** 取 home 文案树上的 dotted key 值（如 'pillars.title'）。 */
function pick(tree, dotted) {
  return String(dotted).split('.').reduce((o, k) => (o == null ? undefined : o[k]), tree);
}

function extractHome(tree) {
  const home = tree?.home;
  if (!home) throw new Error('[home-snapshot] 无法从 home.ts 解析出 home 文案树');
  return home;
}

/**
 * 一次性加载三语文案树（单一事实来源 = src/i18n/{dir}/pages/home.ts）。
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

/** 加载三语 about.ts（about-platform 独立 SEO 源）。返回 { code: aboutTree }，aboutTree = about.ts 的 about 对象（含 seo/useCases）。 */
async function loadAllAboutTrees() {
  const urls = LANGS.map((l) => pathToFileURL(aboutTsPath(l.dir)).href);
  if (process.execArgv.includes('--experimental-strip-types')) {
    const mods = await Promise.all(urls.map((u) => import(u)));
    return zipAboutTrees(mods.map((m) => m.default ?? m));
  }
  return await loadAllViaFlagSubprocess(urls, zipAboutTrees);
}

/** 把三份 about 树映射成 { code: aboutTree }（about.ts 顶层即 about 对象，无需 extractHome）。 */
function zipAboutTrees(trees) {
  const out = {};
  LANGS.forEach((l, i) => { out[l.code] = trees[i]?.about ?? trees[i]; });
  return out;
}

/**
 * 加载三语 titles.ts（页面标题文案）。titles.ts 同样是纯对象字面量，
 * 导出形如 { titles: { routes: {...}, detail: {...} } }，这里取内层 titles 对象。
 */
async function loadAllTitleTrees() {
  const urls = LANGS.map((l) => pathToFileURL(titlesTsPath(l.dir)).href);
  if (process.execArgv.includes('--experimental-strip-types')) {
    const mods = await Promise.all(urls.map((u) => import(u)));
    return zipTitleTrees(mods.map((m) => m.default ?? m));
  }
  return await loadAllViaFlagSubprocess(urls, zipTitleTrees);
}

function zipTitleTrees(trees) {
  const out = {};
  LANGS.forEach((l, i) => { out[l.code] = trees[i]?.titles ?? trees[i]; });
  return out;
}

/** spawn `node --experimental-strip-types` 子进程，一次加载三份树。zipFn 决定如何映射（home 用 zipHomes，about 用 zipAboutTrees）。 */
function loadAllViaFlagSubprocess(urls, zipFn = zipHomes) {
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
      try { resolve(zipFn(JSON.parse(out))); }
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

/**
 * 组装 hreflang 四标签（三语互指 + x-default→zh）。同一 seoPath 的各语言页此块
 * 完全相同，形成闭环；不同 seoPath 的组互不相同（每页独立一组）。
 */
function buildHreflang(seoPath = '') {
  const tags = LANGS.map(
    (l) => `    <link rel="alternate" hreflang="${l.htmlLang}" href="${canonForLang(seoPath, l)}" data-prerendered />`,
  );
  tags.push(`    <link rel="alternate" hreflang="x-default" href="${canonForLang(seoPath, LANGS[0])}" data-prerendered />`);
  return tags.join('\n');
}

/**
 * 组装 <head> GEO 信号（返回要注入的 HTML 片段）。canonical/og:url 随语言+页自指。
 * appUrl：SoftwareApplication 节点的 url。首页保持持根域（SITE_URL，与既有产出一致），
 *         section 页持该页 canonical（对齐 HomeSEO：app url = 当前页 canonical）。
 */
function buildHeadTags(seo, language = 'zh-CN', canonical = SITE_URL, appUrl = SITE_URL, seoPath = '') {
  const title = seo.title;
  const description = seo.description;
  const keywords = seo.keywords;
  const siteName = seo.siteName;
  const ogLocale = OG_LOCALE[language] ?? 'zh_CN';
  const ogImage = 'https://rmfood.cn/og-cover.png';
  const logoUrl = 'https://rmfood.cn/logo.png';

  const graph = [
    {
      '@type': 'Organization',
      '@id': 'https://rmfood.cn/#organization',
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
      '@id': 'https://rmfood.cn/#website',
      url: SITE_URL,
      name: siteName,
      description: seo.websiteDescription,
      publisher: { '@id': 'https://rmfood.cn/#organization' },
      inLanguage: language,
    },
    {
      '@type': 'SoftwareApplication',
      '@id': 'https://rmfood.cn/#software',
      name: seo.appName,
      url: appUrl,
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      description: seo.appDescription,
      publisher: { '@id': 'https://rmfood.cn/#organization' },
      featureList: seo.featureList,
    },
  ];

  // about 页专属 AboutPage 节点：与运行时 HomeSEO.tsx 对 /about-platform 的注入逐字段一致
  // （name/description 走 pages.about.seo.*，url 持本页 canonical，mainEntity 指向 #software）。
  // 预渲染 head 与运行时 head 必须一致，否则爬虫先读到的 JSON-LD 与 JS 接管后不同（M1）。
  if (seoPath === '/about-platform') {
    graph.push({
      '@type': 'AboutPage',
      '@id': `${canonical}#aboutpage`,
      name: seo.title,
      description: seo.description,
      url: canonical,
      inLanguage: language,
      publisher: { '@id': 'https://rmfood.cn/#organization' },
      mainEntity: { '@id': 'https://rmfood.cn/#software' },
    });
  }

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': graph,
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

// ─────────────────────────────────────────────────────────────────────────────
// 正文快照构造器（每个 section 一份）。风格对齐既有 buildBodySnapshot（hp-* class）。
// 仅静态内容：stories/data 若走异步 API，这里只放静态兜底（i18n items 是构建期已知的
// 静态文案），绝不把「空状态/加载中」当最终内容交给爬虫索引。
// ─────────────────────────────────────────────────────────────────────────────

/** 通用页脚（各 section 复用，与首页一致）。入参为 home.brand 对象。 */
function footerHtml(brand) {
  return `      <footer class="hp-footer"><span>${esc(brand.name)}</span> · ${esc(brand.slogan)}</footer>`;
}

/** /platform —— 平台能力 = pillars（eyebrow + title + 4 张能力卡）。 */
function bodyPlatform(home, code) {
  const { pillars, brand } = home;
  const items = pillars.items
    .map((p) => `        <div class="hp-card"><h3>${esc(p.title)}</h3><p>${esc(p.desc)}</p></div>`)
    .join('\n');
  return `<div data-prerendered="section-platform-${code}">
      <section class="hp-section" aria-labelledby="hp-platform-title">
        <span class="hp-eyebrow">${esc(pillars.eyebrow)}</span>
        <h1 id="hp-platform-title" class="hp-h2">${esc(pillars.title)}</h1>
      </section>
      <section class="hp-section hp-section-alt">
${items}
      </section>
${footerHtml(brand)}
    </div>`;
}

/** /innovation —— 研发创新 = innovation（eyebrow + title + lead + 流程 chips + 7 算法）。 */
function bodyInnovation(home, code) {
  const { innovation, brand } = home;
  const pipelineSteps = Object.values(innovation.pipeline || {})
    .map((s) => `<span>${esc(s)}</span>`)
    .join('');
  const algorithms = (innovation.algorithms || [])
    .map((a) => `        <li>${esc(a)}</li>`)
    .join('\n');
  return `<div data-prerendered="section-innovation-${code}">
      <section class="hp-section" aria-labelledby="hp-innovation-title">
        <span class="hp-eyebrow">${esc(innovation.eyebrow)}</span>
        <h1 id="hp-innovation-title" class="hp-h2">${esc(innovation.title)}</h1>
        <p class="hp-lead">${esc(innovation.lead)}</p>
        <div class="hp-badges">${pipelineSteps}</div>
      </section>
      <section class="hp-section hp-section-alt" aria-labelledby="hp-algorithms-title">
        <h2 id="hp-algorithms-title" class="hp-h2">${esc(innovation.algorithmsHeading)}</h2>
        <ul>
${algorithms}
        </ul>
      </section>
${footerHtml(brand)}
    </div>`;
}

/** /data —— 数据资产 = dataAssets（title + lead + 6 个 KPI 卡）。 */
function bodyData(home, code) {
  const { dataAssets, brand } = home;
  const items = (dataAssets.items || [])
    .map(
      (d) =>
        `        <div class="hp-card"><div class="hp-kpi-value">${esc(d.value)}<span class="hp-kpi-unit">${esc(d.unit)}</span></div><div class="hp-kpi-label">${esc(d.label)}</div><div class="hp-kpi-desc">${esc(d.desc)}</div></div>`,
    )
    .join('\n');
  return `<div data-prerendered="section-data-${code}">
      <section class="hp-section" aria-labelledby="hp-data-title">
        <span class="hp-eyebrow">${esc(dataAssets.eyebrow)}</span>
        <h1 id="hp-data-title" class="hp-h2">${esc(dataAssets.title)}</h1>
        <p class="hp-lead">${esc(dataAssets.lead)}</p>
      </section>
      <section class="hp-section hp-section-alt">
${items}
      </section>
${footerHtml(brand)}
    </div>`;
}

/**
 * /stories —— 精选案例 = stories（title + 3 张静态案例卡）。
 * 静态兜底纪律：stories.items 是构建期已知的静态文案，直接渲染；只有当 items 为空
 * （极端异常）时才回落到 stories.empty，绝不把空状态当最终内容交给爬虫索引。
 */
function bodyStories(home, code) {
  const { stories, brand } = home;
  const list = stories.items && stories.items.length
    ? stories.items
        .map(
          (s) =>
            `        <div class="hp-card"><span class="hp-eyebrow">${esc(s.tag)}</span><h3>${esc(s.title)}</h3><p>${esc(s.desc)}</p></div>`,
        )
        .join('\n')
    : `        <div class="hp-card"><p>${esc(stories.empty)}</p></div>`;
  return `<div data-prerendered="section-stories-${code}">
      <section class="hp-section" aria-labelledby="hp-stories-title">
        <span class="hp-eyebrow">${esc(stories.eyebrow)}</span>
        <h1 id="hp-stories-title" class="hp-h2">${esc(stories.title)}</h1>
      </section>
      <section class="hp-section hp-section-alt">
${list}
      </section>
${footerHtml(brand)}
    </div>`;
}

/**
 * /about-platform —— 关于平台 = 10 个模块的静态可见文案全量内联（修 GEO 缺陷 S1）。
 *
 * 不执行 JS 的 AI 爬虫原本只能抓到 AboutSection 一句定位；这里按页面实际顺序内联全部
 * 10 个模块的静态 i18n 文案（取自 pages.home.about / pages.about.* 真实文案树，单一事实
 * 来源，esc 转义）。交互结果（检索结果/化合物/肽表/分级统计）是异步拉的、快照无法内联，
 * 但模块 eyebrow/title/subtitle 等静态能力文案必须内联，让爬虫知道本页具备这些能力。
 *
 * 顺序严格对齐 AboutPlatformPage.tsx 的 SectionLayout 子节点顺序。
 * aboutTree 为本语言 pages.about 树（含 platform/peptideExplorer/evidence/dataProvenance/
 * graphDepth/useCases）；AboutSection 与 CTA 复用 pages.home.about / pages.home.collaborate。
 */
function bodyAbout(home, code, aboutTree) {
  const { about, brand, collaborate, hero } = home;
  const a = aboutTree || {};
  const search = a.platform?.search ?? {};
  const explore = a.platform?.explore ?? {};
  const ranking = a.platform?.ranking ?? {};
  const peptide = a.peptideExplorer ?? {};
  const evidence = a.evidence ?? {};
  const provenance = a.dataProvenance ?? {};
  const graph = a.graphDepth ?? {};
  const useCases = a.useCases ?? {};

  // GraphDepth 关系类型标签：协同/拮抗/通路/疾病/食材等关键能力词
  const graphRelations = graph.relations
    ? Object.values(graph.relations).map((r) => `<span>${esc(r)}</span>`).join('')
    : '';
  // UseCases 三类主体 items（"为谁服务"重要内容）
  const useCaseItems = (useCases.items || [])
    .map((u) => `        <div class="hp-card"><h3>${esc(u.title)}</h3><p>${esc(u.desc)}</p></div>`)
    .join('\n');

  return `<div data-prerendered="section-about-platform-${code}">
      <section class="hp-section" aria-labelledby="hp-about-title">
        <span class="hp-eyebrow">${esc(about.eyebrow)}</span>
        <h1 id="hp-about-title" class="hp-h2">${esc(about.title)}</h1>
        <p class="hp-lead">${esc(about.lead)}</p>
        <div class="hp-badges">
          <span>${esc(about.badges.evidence)}</span>
          <span>${esc(about.badges.quantified)}</span>
          <span>${esc(about.badges.compliant)}</span>
        </div>
      </section>
      <section class="hp-section hp-section-alt" aria-labelledby="hp-about-search-title">
        <span class="hp-eyebrow">${esc(search.eyebrow)}</span>
        <h2 id="hp-about-search-title" class="hp-h2">${esc(search.title)}</h2>
        <p class="hp-lead">${esc(search.subtitle)}</p>
      </section>
      <section class="hp-section" aria-labelledby="hp-about-explore-title">
        <span class="hp-eyebrow">${esc(explore.eyebrow)}</span>
        <h2 id="hp-about-explore-title" class="hp-h2">${esc(explore.title)}</h2>
        <p class="hp-lead">${esc(explore.subtitle)}</p>
      </section>
      <section class="hp-section hp-section-alt" aria-labelledby="hp-about-ranking-title">
        <span class="hp-eyebrow">${esc(ranking.eyebrow)}</span>
        <h2 id="hp-about-ranking-title" class="hp-h2">${esc(ranking.title)}</h2>
        <p class="hp-lead">${esc(ranking.subtitle)}</p>
      </section>
      <section class="hp-section" aria-labelledby="hp-about-peptide-title">
        <span class="hp-eyebrow">${esc(peptide.eyebrow)}</span>
        <h2 id="hp-about-peptide-title" class="hp-h2">${esc(peptide.title)}</h2>
        <p class="hp-lead">${esc(peptide.subtitle)}</p>
      </section>
      <section class="hp-section hp-section-alt" aria-labelledby="hp-about-evidence-title">
        <span class="hp-eyebrow">${esc(evidence.eyebrow)}</span>
        <h2 id="hp-about-evidence-title" class="hp-h2">${esc(evidence.title)}</h2>
        <p class="hp-lead">${esc(evidence.lead)}</p>
      </section>
      <section class="hp-section" aria-labelledby="hp-about-provenance-title">
        <span class="hp-eyebrow">${esc(provenance.eyebrow)}</span>
        <h2 id="hp-about-provenance-title" class="hp-h2">${esc(provenance.title)}</h2>
        <p class="hp-lead">${esc(provenance.lead)}</p>
      </section>
      <section class="hp-section hp-section-alt" aria-labelledby="hp-about-graph-title">
        <span class="hp-eyebrow">${esc(graph.eyebrow)}</span>
        <h2 id="hp-about-graph-title" class="hp-h2">${esc(graph.title)}</h2>
        <p class="hp-lead">${esc(graph.lead)}</p>
        <div class="hp-badges">${graphRelations}</div>
      </section>
      <section class="hp-section" aria-labelledby="hp-about-usecases-title">
        <span class="hp-eyebrow">${esc(useCases.eyebrow)}</span>
        <h2 id="hp-about-usecases-title" class="hp-h2">${esc(useCases.title)}</h2>
      </section>
      <section class="hp-section hp-section-alt">
${useCaseItems}
      </section>
      <section class="hp-section" aria-labelledby="hp-about-cta-title">
        <h2 id="hp-about-cta-title" class="hp-h2">${esc(collaborate.title)}</h2>
        <p class="hp-lead">${esc(collaborate.paragraph)}</p>
        <p class="hp-cta-hint"><a href="/login">${esc(collaborate.enterPlatform)}</a> · <a href="/innovation">${esc(hero.ctaSecondary)}</a></p>
      </section>
${footerHtml(brand)}
    </div>`;
}

/** 组装 #root 内的首屏可见静态快照（覆盖爬虫可读的关键正文）。根节点标记随语言。 */
function buildBodySnapshot(home, code = 'zh-CN') {
  const brand = home.brand.name;
  const { hero, about, pillars, dataAssets, news } = home;
  // v1.1：首页「最新动态」在静态快照里只写真实存在的标题/导语/「查看全部」链接。
  // 卡片是运行时由 useLatestNews 拉取的，快照**不写任何卡片**（绝不编造新闻）。
  const newsHref = `${code === 'zh-CN' ? '' : `/${code.slice(0, 2)}`}/news`;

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
      <section id="news" class="hp-section" aria-labelledby="hp-news-title">
        <span class="hp-eyebrow">${esc(news.eyebrow)}</span>
        <h2 id="hp-news-title" class="hp-h2">${esc(news.title)}</h2>
        <p class="hp-lead">${esc(news.lead)}</p>
        <p class="hp-news-more"><a href="${newsHref}">${esc(news.viewAll)}</a></p>
      </section>
      <footer class="hp-footer"><span>${esc(brand)}</span> · ${esc(home.brand.slogan)}</footer>
    </div>`;
}

/**
 * section 页的 SEO：复用该语言 home.seo 的公共字段（keywords/author/siteName/JSON-LD 文案），
 * 仅按 config/routeTitles.ts 覆盖 title / description（description 走 descKeys 候选链）。
 *
 * 标题必须与运行时 TitleManager 完全一致（`{页面名} · {站点名}`），否则不执行 JS 的
 * 爬虫读到的静态 <title> 与用户看到的标签页标题就是两句话。
 */
function sectionSeo(home, section, aboutTree, titleTree) {
  // about-platform 用独立 SEO 源 about.seo.*（与运行时 HomeSEO 一致），不走 home 树。
  // 该 key 的值本身已是完整标题（「关于平台 · 莱茵分子」），不再追加站点名。
  if (section.seoSource === 'about' && aboutTree?.seo) {
    return { ...home.seo, ...aboutTree.seo };
  }
  const pageName = pick(titleTree, `routes.${section.titleRouteKey}`) ?? home.seo.title;
  const title = `${pageName} · ${home.seo.siteName}`;
  let description = home.seo.description;
  for (const k of section.descKeys) {
    const v = pick(home, k);
    if (v && v !== k) { description = v; break; }
  }
  return { ...home.seo, title, description };
}

/**
 * 就地改造一份 dist/index.html（字符串 → 改造后的字符串）。首页与 section 页共用。
 * 纯函数：每轮都以 vite 产出的原始 index.html 为输入，避免多语言循环互相污染。
 * 幂等：先剥除已注入的 data-prerendered 片段（按 marker 精确匹配本页标记）再重新注入。
 *
 * ctx = { code, htmlLang, canonical, seoPath }
 * marker = 快照根节点 data-prerendered 值（home-* 或 section-*），供幂等清理定位。
 */
/**
 * 剥除一份 HTML 里「所有」data-prerendered 注入块（不分 marker / 语言 / 页），使其回到
 * vite 产出的干净模板态。
 *
 * 必要性：baseHtml 取自 dist/index.html，而本脚本自身会把注入后的首页写回 dist/index.html。
 * 若下一轮直接以被注入的首页为模板，platform/data 等非首页会继承首页正文（跨页污染）。
 * 生产流程「vite build → 单次 snapshot」不受影响（vite emptyOutDir 给出干净模板），但要让
 * 脚本满足 f(f(x)) == f(x) 的幂等定义、可安全重复执行，必须先把任意残留注入块全部剥除。
 */
export function stripAllPrerender(html, keepSiteJsonLd = false) {
  let next = html;
  // 站点级 Schema.org 底座（index.html 内 data-site-jsonld）：预渲染页会用本脚本生成的
  // 完整 @graph（含 Organization / WebSite / SoftwareApplication / AboutPage）替换它，
  // 必须先整块剥除，否则同一 @id 实体会出现两份重复定义。
  // keepSiteJsonLd=true 用于生成 SPA 回退外壳 dist/spa.html：外壳没有页面级 @graph，
  // 必须保留站点级底座，否则回退页对爬虫没有任何结构化身份。
  if (!keepSiteJsonLd) {
    next = next.replace(
      /\n[ \t]*<!--\s*站点级 Schema\.org 结构化数据[\s\S]*?<script type="application\/ld\+json" data-site-jsonld>[\s\S]*?<\/script>\n?[ \t]*/g,
      '',
    );
  }
  // head 注入块：build-time prerender 注释 → 块末 JSON-LD </script>，整块移除（含包裹空白）。
  next = next.replace(
    /\n[ \t]*<!-- ⬇️ build-time prerender[\s\S]*?<script type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>\n?[ \t]*/g,
    '',
  );
  // #root 正文块：任意 marker，连同包裹缩进/换行一并移除，使 #root 回到空壳。
  next = next.replace(
    /\n[ \t]*<div data-prerendered="[^"]*">[\s\S]*?<\/footer>[\s\S]*?<\/div>\n?[ \t]*/g,
    '',
  );
  return next;
}

export function injectSnapshot(html, ctx, seo, bodySnapshot, marker) {
  const { code, htmlLang, canonical, seoPath = '' } = ctx;
  // SoftwareApplication.url：首页持根域（保持既有产出），section 页持本页 canonical。
  const appUrl = seoPath ? canonical : SITE_URL;
  const { title, metaHtml, jsonLdHtml } = buildHeadTags(seo, code, canonical, appUrl, seoPath);
  const hreflangHtml = buildHreflang(seoPath);

  // ── 幂等清理：整块剥除上一次注入的片段（连注入时包裹的缩进/换行一并移除）──
  // 必须整块剥除且吃掉前后包裹的空白，否则重复执行会在 </head> 前 / #root 内残留孤立空行，
  // 逐轮累积导致体积膨胀（内容不变、f(f(x)) != f(x)，破坏幂等）。
  const markerRe = marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let next = html;
  // 站点级 Schema.org 底座：由本脚本的完整 @graph 取代（见 stripAllPrerender 同款说明）。
  next = next.replace(
    /\n[ \t]*<!--\s*站点级 Schema\.org 结构化数据[\s\S]*?<script type="application\/ld\+json" data-site-jsonld>[\s\S]*?<\/script>\n?[ \t]*/g,
    '',
  );
  // head 注入块：从 build-time prerender 注释起，到块末 JSON-LD 的 </script> 止，整块移除。
  // 块内含 meta / hreflang / canonical / ld+json；块内除 JSON-LD 外无其它 <script>，非贪婪即止于 ld+json。
  next = next.replace(
    /\n[ \t]*<!-- ⬇️ build-time prerender[\s\S]*?<script type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>\n?[ \t]*/g,
    '',
  );
  // #root 正文块：连同包裹的缩进/换行一并移除，使 #root 回到空壳 <div id="root"></div>。
  next = next.replace(
    new RegExp(
      `\\n[ \\t]*<div data-prerendered="${markerRe}">[\\s\\S]*?<\\/footer>[\\s\\S]*?<\\/div>\\n?[ \\t]*`,
      'g',
    ),
    '',
  );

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
  const headBlock = `\n    <!-- ⬇️ build-time prerender (home-snapshot.mjs, ${code}${seoPath})：供不执行 JS 的 AI 爬虫读取 -->\n${metaHtml}\n${hreflangHtml}\n    <link rel="canonical" href="${canonical}" data-prerendered />\n${jsonLdHtml}\n  `;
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

/** 兼容保留：首页快照注入（等价 injectSnapshot + home marker）。 */
export function injectHomeSnapshot(html, langEntry, home) {
  return injectSnapshot(
    html,
    { ...langEntry, seoPath: '' },
    home.seo,
    buildBodySnapshot(home, langEntry.code),
    `home-${langEntry.code}`,
  );
}

/**
 * 主入口：以 vite 产出的原始 dist/index.html 为模板，注入 3 首页 + 15 section 页。
 *   首页    —— zh → dist/index.html；en → dist/en/index.html；de → dist/de/index.html。
 *   section —— dist[/{en|de}]/{slug}/index.html，各页 canonical 自指、hreflang 独立成组。
 * 由 `npm run build` 末尾的 `node scripts/home-snapshot.mjs` 调用。
 * 幂等：每页均以未污染的 baseHtml 为输入，重跑覆盖同名产物。
 */
export async function main() {
  const homes = await loadAllHomeI18n();
  const aboutTrees = await loadAllAboutTrees();
  const titleTrees = await loadAllTitleTrees();
  const distIndex = path.join(FRONTEND, 'dist', 'index.html');
  // dist/index.html 既是模板、也是本脚本首页循环的写回目标。先用 stripAllPrerender 把
  // 可能残留的注入块全部剥除，得到等价于 vite 干净产出的 baseHtml，再统一注入各页 ——
  // 这样无论 dist/index.html 是干净模板还是上一轮的注入产物，结果都一致（幂等）。
  const templateHtml = readFileSync(distIndex, 'utf8');
  const baseHtml = stripAllPrerender(templateHtml);

  // ── 0) SPA 回退外壳 dist/spa.html（GEO 2026-12-23）──
  // 背景：dist/index.html 是「首页预渲染」，带首页 canonical 与首页 JSON-LD。nginx 的
  //   location / 若把未预渲染路由（/docs、/news、/peptide-dictionary…）回退到 index.html，
  //   不执行 JS 的爬虫会把这些页面当成首页副本（canonical 指向 /），产生重复内容信号。
  // 因此额外产出一个「路由无关」的外壳：站点级 JSON-LD（Organization/WebSite/SoftwareApplication）
  //   + rel="llms" 发现链接 + noscript 公开入口；不带任何页面级 canonical，回退到它不会污染收录。
  // nginx 侧对应 try_files ... /spa.html。
  // 注意：必须从「注入前的模板」生成并保留站点级 JSON-LD（keepSiteJsonLd=true）；
  // 幂等重跑时 dist/index.html 已是首页预渲染（底座已被剥除），此时保留上一轮 spa.html。
  const spaPath = path.join(FRONTEND, 'dist', 'spa.html');
  const spaHtml = stripAllPrerender(templateHtml, true);
  if (spaHtml.includes('data-site-jsonld')) {
    writeFileSync(spaPath, spaHtml, 'utf8');
    console.log('[home-snapshot] ✅ SPA 回退外壳 → dist/spa.html');
  } else if (existsSync(spaPath)) {
    console.log('[home-snapshot] ℹ️ dist/spa.html 已存在（幂等重跑），保留上一轮产物');
  } else {
    console.warn('[home-snapshot] ⚠️ 模板缺少 data-site-jsonld 且无既有 dist/spa.html，SPA 回退外壳未生成');
  }

  // ── 1) 首页三语（保持既有产出不变）──
  for (const langEntry of LANGS) {
    const outPath = langEntry.outDir
      ? path.join(FRONTEND, 'dist', langEntry.outDir, 'index.html')
      : distIndex;
    if (langEntry.outDir) mkdirSync(path.dirname(outPath), { recursive: true });
    const out = injectHomeSnapshot(baseHtml, langEntry, homes[langEntry.code]);
    writeFileSync(outPath, out, 'utf8');
    const kb = (out.length / 1024).toFixed(1);
    console.log(`[home-snapshot] ✅ home ${langEntry.code} → ${path.relative(FRONTEND, outPath)}（${kb} KB）`);
  }

  // ── 2) 5 section 子页 × 3 语言 = 15 静态页 ──
  for (const section of SECTIONS) {
    for (const langEntry of LANGS) {
      const home = homes[langEntry.code];
      const aboutTree = aboutTrees[langEntry.code];
      const outPath = path.join(FRONTEND, 'dist', langEntry.outDir, section.slug, 'index.html');
      mkdirSync(path.dirname(outPath), { recursive: true });
      const ctx = {
        code: langEntry.code,
        htmlLang: langEntry.htmlLang,
        canonical: canonForLang(section.seoPath, langEntry),
        seoPath: section.seoPath,
      };
      const out = injectSnapshot(
        baseHtml,
        ctx,
        sectionSeo(home, section, aboutTree, titleTrees[langEntry.code]),
        section.body(home, langEntry.code, aboutTree),
        `section-${section.slug}-${langEntry.code}`,
      );
      writeFileSync(outPath, out, 'utf8');
      const kb = (out.length / 1024).toFixed(1);
      console.log(`[home-snapshot] ✅ ${section.seoPath} ${langEntry.code} → ${path.relative(FRONTEND, outPath)}（${kb} KB）`);
    }
  }

  // 注：这里的「15」原为写死常量，与 SECTIONS.length×LANGS.length 重复且会漂移，改为现算。
  const sectionCount = SECTIONS.length * LANGS.length;
  console.log(`[home-snapshot] 🎉 完成：3 首页 + ${SECTIONS.length}×${LANGS.length}=${sectionCount} 子页 = ${3 + sectionCount} 静态页`);
  console.log('[home-snapshot] 旧站迁入页（/products /quality /partners /contact /about × 3 语言）由 legacy-pages-snapshot.mjs 另行产出 15 个');
}

// 直接执行本文件时运行（ESM：比较 argv[1] 与本文件路径）
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error('[home-snapshot] 失败:', e.message);
    process.exit(1);
  });
}
