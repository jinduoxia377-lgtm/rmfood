#!/usr/bin/env node
/**
 * legacy-pages-snapshot.mjs — 把旧站迁入的 5 个页面写进静态 HTML
 *
 * 背景
 * ────
 * `home-snapshot.mjs` 负责首页 3 个 + 5 个 section 页 × 3 语言 = 18 个静态页。
 * 2026-12 从旧官网（Google Sites）迁入的 5 个页面及其 /en、/de 镜像当时**没有**
 * 进预渲染流水线，导致不执行 JS 的爬虫在这些页面上只能读到空壳 <div id="root">。
 *
 * 本脚本补齐这 5 页 × 3 语言 = 15 个静态页，复用 home-snapshot 的注入逻辑
 * （`injectSnapshot` / `stripAllPrerender`），保证 head 块、hreflang、JSON-LD
 * 与其余 18 页完全同构。
 *
 * 为什么单独成文件而不是往 home-snapshot 里塞
 * ──────────────────────────────────────────
 * home-snapshot 已经 820 行，且它的数据加载只服务 home / titles / about 三棵树。
 * 这 5 页要额外加载 4 个 i18n 命名空间 + 2 个 knowledge 模块 + aboutCompany 文案树，
 * 塞进去会把那个文件推到 1200 行以上、把两类加载逻辑缠在一起。独立文件可以单独
 * 调试、单独失败，且 npm run build 里串联即可。
 *
 * 正文来源（唯一事实来源，不在本脚本里手抄文案）
 * ────────────────────────────────────────────
 *   /products  ← src/i18n/<lang>/pages/products.ts + src/knowledge/products.json
 *   /quality   ← src/i18n/<lang>/pages/quality.ts  + src/knowledge/quality.ts
 *   /partners  ← src/i18n/<lang>/pages/partners.ts + src/knowledge/partners.ts
 *   /contact   ← src/i18n/<lang>/pages/contact.ts
 *   /about     ← src/content/aboutCompany/<lang>.ts
 * 标题/描述走与运行时 documentTitle.ts 相同的规则：静态页 = `{页面名} · {站点名}`。
 *
 * 幂等性
 * ──────
 * 每轮都以「剥除全部预渲染块后的 dist/index.html」为模板，再按 marker 注入。
 * 因此 f(f(x)) == f(x)，可安全重复执行（与 home-snapshot 同一套约定）。
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { injectSnapshot, stripAllPrerender } from './home-snapshot.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.resolve(HERE, '..');
const DIST = path.join(FRONTEND, 'dist');
const SITE = 'https://rmfood.cn';

/** 与 home-snapshot.mjs 的 LANGS 保持一致的 base / outDir 约定（canonForLang = base + seoPath）。 */
const LANGS = [
  { code: 'zh-CN', dir: 'zh-CN', about: 'zh-CN', outDir: '', prefix: '', base: 'https://rmfood.cn', htmlLang: 'zh-CN' },
  { code: 'en-US', dir: 'en-US', about: 'en-US', outDir: 'en', prefix: '/en', base: 'https://rmfood.cn/en', htmlLang: 'en' },
  { code: 'de-DE', dir: 'de-DE', about: 'de-DE', outDir: 'de', prefix: '/de', base: 'https://rmfood.cn/de', htmlLang: 'de' },
];

/** 5 个页面的定义。ns = i18n 命名空间（/about 例外，走 aboutCompany 文案树）。 */
const PAGES = [
  { slug: 'products', ns: 'products', body: 'products' },
  { slug: 'quality', ns: 'quality', body: 'quality' },
  { slug: 'partners', ns: 'partners', body: 'partners' },
  { slug: 'contact', ns: 'contact', body: 'contact' },
  { slug: 'about', ns: null, body: 'about' },
];

// ───────────────────────────── 工具 ─────────────────────────────

/** HTML 转义：& < > " '。所有插进快照的文案都必须过一遍。 */
function esc(v) {
  if (v == null) return '';
  return String(v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 取 dotted key（如 'seo.siteName'）。 */
function pick(tree, dotted) {
  return String(dotted).split('.').reduce((o, k) => (o == null ? undefined : o[k]), tree);
}

/** 通用页脚：与 home-snapshot 的 footerHtml 同构。
 *  必须存在 `</footer>`——injectSnapshot 的幂等清理正则靠它定位块尾。 */
function footer(brand) {
  return `      <footer class="hp-footer"><span>${esc(brand?.name)}</span> · ${esc(brand?.slogan)}</footer>`;
}

// ───────────────────────────── 数据加载 ─────────────────────────────

/**
 * 一次性加载所有需要的 TS/JSON 模块。
 *
 * TS 模块是纯对象字面量（零运行时 import，仅 aboutCompany 有一个 type-only import，
 * strip-types 会擦掉），因此沿用 home-snapshot 的做法：Node 22 的
 * `--experimental-strip-types`，不引入 esbuild / rolldown 等新依赖。
 * 所有模块合并成**一个**子进程加载，避免开 20 个进程。
 */
async function loadAll() {
  /** @type {{key:string, lang:string|null, rel:string}[]} */
  const mods = [];
  for (const l of LANGS) {
    for (const [key, rel] of [
      ['home', `src/i18n/${l.dir}/pages/home.ts`],
      ['titles', `src/i18n/${l.dir}/titles.ts`],
      ['products', `src/i18n/${l.dir}/pages/products.ts`],
      ['quality', `src/i18n/${l.dir}/pages/quality.ts`],
      ['partners', `src/i18n/${l.dir}/pages/partners.ts`],
      ['contact', `src/i18n/${l.dir}/pages/contact.ts`],
      ['about', `src/content/aboutCompany/${l.about}.ts`],
    ]) {
      mods.push({ key, lang: l.code, rel });
    }
  }
  // 与语言无关的知识模块只加载一次
  mods.push({ key: 'knowledgeQuality', lang: null, rel: 'src/knowledge/quality.ts' });
  mods.push({ key: 'knowledgePartners', lang: null, rel: 'src/knowledge/partners.ts' });

  const urls = mods.map((m) => pathToFileURL(path.join(FRONTEND, m.rel)).href);
  const loaded = await importModules(urls);

  /** @type {Record<string, any>} */
  const byLang = {};
  for (const l of LANGS) byLang[l.code] = {};
  const knowledge = {};

  mods.forEach((m, i) => {
    const raw = loaded[i] ?? {};
    const val = raw.default ?? raw;
    if (m.lang == null) {
      knowledge[m.key] = val;
      return;
    }
    const slot = byLang[m.lang];
    switch (m.key) {
      case 'home': slot.home = val.home; break;
      case 'titles': slot.titles = val.titles; break;
      case 'about': slot.about = pickAbout(val); break;
      default: slot[m.key] = val[m.key] ?? val;
    }
  });

  // products.json 直接用 fs 读，不必走模块加载器（也避开 import attributes 的兼容坑）
  const products = JSON.parse(
    readFileSync(path.join(FRONTEND, 'src/knowledge/products.json'), 'utf8'),
  );

  return { byLang, knowledge, products };
}

/** aboutCompany 模块导出的键名随语言不同（aboutCompanyZhCN / aboutCompanyEnUS / …），
 *  取「带 seo 字段的那个对象」。 */
function pickAbout(val) {
  if (val?.seo) return val;
  const hit = Object.values(val ?? {}).find((v) => v && typeof v === 'object' && v.seo);
  if (!hit) throw new Error('[legacy-pages-snapshot] aboutCompany 模块里找不到带 seo 的对象');
  return hit;
}

/** 带 strip-types 的批量 dynamic import：本进程已有该 flag 就直接 import，否则 spawn 一个子进程。 */
async function importModules(urls) {
  if (process.execArgv.includes('--experimental-strip-types')) {
    const mods = await Promise.all(urls.map((u) => import(u)));
    return mods.map((m) => JSON.parse(JSON.stringify(m.default ?? m)));
  }
  const code =
    `Promise.all([${urls.map((u) => `import(${JSON.stringify(u)})`).join(',')}])` +
    `.then(ms=>process.stdout.write(JSON.stringify(ms.map(m=>m.default??m))))` +
    `.catch(e=>{console.error(e.message);process.exit(1)})`;
  const args = [
    ...process.execArgv.filter((a) => a !== '--experimental-strip-types'),
    '--experimental-strip-types',
    '-e',
    code,
  ];
  const child = spawn(process.execPath, args, { cwd: FRONTEND, stdio: ['ignore', 'pipe', 'pipe'] });
  return new Promise((resolve, reject) => {
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', reject);
    child.on('close', (exitCode) => {
      if (exitCode !== 0) {
        return reject(new Error(`strip-types 子进程退出 ${exitCode}: ${err.slice(0, 300)}`));
      }
      try { resolve(JSON.parse(out)); } catch (e) { reject(e); }
    });
  });
}

// ───────────────────────────── 正文构建 ─────────────────────────────

/** /products —— h1 + 导语 + 覆盖方向 + 24 个产品名。 */
function bodyProducts(D, code, list) {
  const p = D.products;
  const isZh = code === 'zh-CN';
  const nameOf = (pr) => (isZh ? pr.nameZh : pr.nameEn);

  const directions = ['filterAll', 'filterCollagen', 'filterMarine', 'filterPlant', 'filterAnimal']
    .map((k) => `<li>${esc(p[k])}</li>`)
    .join('\n');

  const items = list
    .map((pr) => `          <li>${esc(nameOf(pr))}</li>`)
    .join('\n');

  const withProcess = list.filter((pr) => pr.process).length;

  return `<div data-prerendered="legacy-products-${code}">
      <section class="hp-section" aria-labelledby="legacy-products-title">
        <span class="hp-eyebrow">${esc(p.eyebrow)}</span>
        <h1 id="legacy-products-title" class="hp-h2">${esc(p.title)}</h1>
        <p>${esc(p.lead)}</p>
      </section>
      <section class="hp-section hp-section-alt" aria-labelledby="legacy-products-dirs">
        <h2 id="legacy-products-dirs">${esc(p.statCategories)}</h2>
        <ul>
${directions}
        </ul>
      </section>
      <section class="hp-section" aria-labelledby="legacy-products-list">
        <h2 id="legacy-products-list">${esc(p.title)}（${esc(p.countLabel.replace('{{count}}', String(list.length)))}）</h2>
        <ul>
${items}
        </ul>
        <p>${esc(p.statDetail)}：${withProcess} / ${list.length}</p>
      </section>
${footer(D.home.brand)}
    </div>`;
}

/** /quality —— h1 + 导语 + 10 条资质表（标准 / 旧站表述 / 现行版本 / 状态）+ 3 份文档。 */
function bodyQuality(D, code) {
  const q = D.quality;
  const K = D.K;
  const statusLabel = {
    renewal: q.statusRenewal,
    verify: q.statusVerify,
    'not-certification': q.statusNotCert,
  };

  const rows = K.STANDARDS.map((s) => {
    const noteKey = `note${s.id.charAt(0).toUpperCase()}${s.id.slice(1)}`;
    const note = q[noteKey] ?? '';
    return `          <tr>
            <th scope="row">${esc(s.name)}</th>
            <td>${esc(s.legacy || '—')}</td>
            <td>${esc(s.current || '—')}</td>
            <td>${esc(statusLabel[s.status] ?? s.status)}</td>
          </tr>
${note ? `          <tr><td colspan="4">${esc(note)}</td></tr>` : ''}`;
  }).join('\n');

  const docs = [
    ['docCoaTitle', 'docCoaDesc'],
    ['docTdsTitle', 'docTdsDesc'],
    ['docThirdPartyTitle', 'docThirdPartyDesc'],
  ]
    .map(([t, d]) => `        <li><strong>${esc(q[t])}</strong> ${esc(q[d])}</li>`)
    .join('\n');

  return `<div data-prerendered="legacy-quality-${code}">
      <section class="hp-section" aria-labelledby="legacy-quality-title">
        <span class="hp-eyebrow">${esc(q.eyebrow)}</span>
        <h1 id="legacy-quality-title" class="hp-h2">${esc(q.title)}</h1>
        <p>${esc(q.lead)}</p>
      </section>
      <section class="hp-section hp-section-alt" aria-labelledby="legacy-quality-standards">
        <h2 id="legacy-quality-standards">${esc(q.secStandards)}</h2>
        <p>${esc(q.secStandardsLead)}</p>
        <table>
          <thead>
            <tr>
              <th scope="col">${esc(q.colStandard)}</th>
              <th scope="col">${esc(q.colLegacy)}</th>
              <th scope="col">${esc(q.colCurrent)}</th>
              <th scope="col">${esc(q.colStatus)}</th>
            </tr>
          </thead>
          <tbody>
${rows}
          </tbody>
        </table>
        <p>${esc(q.standardsNote)}</p>
      </section>
      <section class="hp-section" aria-labelledby="legacy-quality-docs">
        <h2 id="legacy-quality-docs">${esc(q.secDocs)}</h2>
        <p>${esc(q.secDocsLead)}</p>
        <ul>
${docs}
        </ul>
      </section>
${footer(D.home.brand)}
    </div>`;
}

/** /partners —— h1 + 导语 + 说明 + 3 个分组（9 家机构）。 */
function bodyPartners(D, code) {
  const p = D.partners;
  const K = D.K;
  const isZh = code === 'zh-CN';
  const groupTitle = { academic: p.groupAcademic, park: p.groupPark, industry: p.groupIndustry };
  const groupDesc = {
    academic: p.groupAcademicDesc,
    park: null,
    industry: p.groupIndustryDesc,
  };
  const countryLabel = { DE: p.countryDe, JP: p.countryJp, CN: p.countryCn };

  const groups = K.PARTNER_GROUPS.map((g) => {
    const members = K.PARTNERS.filter((x) => x.group === g);
    const items = members
      .map((m) => {
        const name = isZh ? `${m.nameZh}（${m.name}）` : m.name;
        const country = countryLabel[m.country] ? ` · ${countryLabel[m.country]}` : '';
        return `          <li>${esc(name)}${esc(country)}</li>`;
      })
      .join('\n');
    const desc = groupDesc[g] ? `<p>${esc(groupDesc[g])}</p>` : '';
    return `      <section class="hp-section" aria-labelledby="legacy-partners-${g}">
        <h2 id="legacy-partners-${g}">${esc(groupTitle[g])}</h2>
        ${desc}
        <ul>
${items}
        </ul>
      </section>`;
  }).join('\n');

  return `<div data-prerendered="legacy-partners-${code}">
      <section class="hp-section" aria-labelledby="legacy-partners-title">
        <span class="hp-eyebrow">${esc(p.eyebrow)}</span>
        <h1 id="legacy-partners-title" class="hp-h2">${esc(p.title)}</h1>
        <p>${esc(p.lead)}</p>
      </section>
${groups}
      <section class="hp-section hp-section-alt">
        <h2>${esc(p.noteTitle)}</h2>
        <p>${esc(p.note)}</p>
      </section>
${footer(D.home.brand)}
    </div>`;
}

/** /contact —— h1 + 导语 + 邮箱/地址/网站 + 3 类常见咨询。 */
function bodyContact(D, code) {
  const c = D.contact;
  return `<div data-prerendered="legacy-contact-${code}">
      <section class="hp-section" aria-labelledby="legacy-contact-title">
        <span class="hp-eyebrow">${esc(c.eyebrow)}</span>
        <h1 id="legacy-contact-title" class="hp-h2">${esc(c.title)}</h1>
        <p>${esc(c.lead)}</p>
      </section>
      <section class="hp-section hp-section-alt" aria-labelledby="legacy-contact-info">
        <h2 id="legacy-contact-info">${esc(c.infoTitle)}</h2>
        <dl>
          <dt>${esc(c.emailLabel)}</dt><dd>contact@rmfood.cn</dd>
          <dt>${esc(c.addressLabel)}</dt><dd>${esc(c.address)}</dd>
          <dt>${esc(c.siteLabel)}</dt><dd>${esc(c.siteValue)}</dd>
        </dl>
        <p>${esc(c.legalNote)}</p>
      </section>
      <section class="hp-section" aria-labelledby="legacy-contact-scenarios">
        <h2 id="legacy-contact-scenarios">${esc(c.scenariosTitle)}</h2>
        <ul>
          <li><strong>${esc(c.scenario1Title)}</strong> ${esc(c.scenario1Desc)}</li>
          <li><strong>${esc(c.scenario2Title)}</strong> ${esc(c.scenario2Desc)}</li>
          <li><strong>${esc(c.scenario3Title)}</strong> ${esc(c.scenario3Desc)}</li>
        </ul>
      </section>
${footer(D.home.brand)}
    </div>`;
}

/** /about —— h1 + 导语 + 事实 + 8 个代表产品 + 6 类应用方向 + 科研机构。 */
function bodyAbout(D, code) {
  const a = D.about;
  const title = `${a.hero.titleLine1}${a.hero.titleLine2}`;
  const lead = [a.hero.leadLine1, a.hero.leadLine2, a.hero.leadLine3, a.hero.sub]
    .filter(Boolean)
    .join('');

  const facts = (a.facts ?? [])
    .map((f) => `          <li>${esc(f.name)} ${esc(f.value)}${esc(f.unit)}</li>`)
    .join('\n');

  const products = (a.products ?? [])
    .map((n) => `          <li>${esc(n)}</li>`)
    .join('\n');

  const applications = (a.applications ?? [])
    .map((x) => `          <li><strong>${esc(x.title)}</strong> ${esc(x.desc)}</li>`)
    .join('\n');

  const institutes = (a.researchInstitutes ?? [])
    .map((n) => `          <li>${esc(n)}</li>`)
    .join('\n');

  return `<div data-prerendered="legacy-about-${code}">
      <section class="hp-section" aria-labelledby="legacy-about-title">
        <span class="hp-eyebrow">${esc(a.hero.eyebrow)}</span>
        <h1 id="legacy-about-title" class="hp-h2">${esc(title)}</h1>
        <p>${esc(lead)}</p>
      </section>
      <section class="hp-section hp-section-alt" aria-labelledby="legacy-about-facts">
        <h2 id="legacy-about-facts">${esc(a.hero.eyebrow)}</h2>
        <ul>
${facts}
        </ul>
      </section>
      <section class="hp-section" aria-labelledby="legacy-about-products">
        <h2 id="legacy-about-products">${esc(a.productsSection.titleLine1)}${esc(a.productsSection.titleLine2)}</h2>
        <p>${esc(a.productsSection.stripLead)}</p>
        <ul>
${products}
        </ul>
      </section>
      <section class="hp-section hp-section-alt" aria-labelledby="legacy-about-apps">
        <h2 id="legacy-about-apps">${esc(a.productsSection.eyebrow)}</h2>
        <ul>
${applications}
        </ul>
      </section>
      <section class="hp-section" aria-labelledby="legacy-about-institutes">
        <h2 id="legacy-about-institutes">${esc(a.qualitySection.researchTitleLine1)}${esc(a.qualitySection.researchTitleLine2)}</h2>
        <p>${esc(a.qualitySection.researchEyebrow)}</p>
        <ul>
${institutes}
        </ul>
      </section>
${footer(D.home.brand)}
    </div>`;
}

const BODY_BUILDERS = {
  products: bodyProducts,
  quality: bodyQuality,
  partners: bodyPartners,
  contact: bodyContact,
  about: bodyAbout,
};

// ───────────────────────────── SEO ─────────────────────────────

/** 与运行时 documentTitle.ts 的静态页规则一致：`{页面名} · {站点名}`。 */
function pageSeo(D, page) {
  const home = D.home;
  const siteName = pick(home, 'seo.siteName');
  const pageName = page.ns
    ? D[page.ns].title
    : pick(D.titles, 'routes.about');
  const description = page.ns ? D[page.ns].seoDescription : D.about.seo.description;
  return { ...home.seo, title: `${pageName} · ${siteName}`, description };
}

// ───────────────────────────── 主流程 ─────────────────────────────

export async function main() {
  const baseRaw = readFileSync(path.join(DIST, 'index.html'), 'utf8');
  // 以「剥除全部预渲染块后的干净模板」为输入，保证多页多语言互不污染、且幂等。
  const baseHtml = stripAllPrerender(baseRaw);

  const { byLang, knowledge, products } = await loadAll();

  let count = 0;
  for (const page of PAGES) {
    for (const lang of LANGS) {
      const D = {
        ...byLang[lang.code],
        K: { ...knowledge.knowledgeQuality, ...knowledge.knowledgePartners },
      };
      // seoPath 必须是「语言无关」的路径：home-snapshot 的 canonForLang 会自己拼
      // lang.base（zh 无前缀、en/de 带前缀），这里再带一次就会变成 /en/en/products。
      const seoPath = `/${page.slug}`;
      const canonical = `${lang.base}/${page.slug}`;
      const ctx = {
        code: lang.code,
        htmlLang: lang.htmlLang,
        canonical,
        seoPath,
      };
      const seo = pageSeo(D, page);
      const body = BODY_BUILDERS[page.body](D, lang.code, products);

      const out = injectSnapshot(baseHtml, ctx, seo, body, `legacy-${page.slug}-${lang.code}`);
      const outPath = path.join(DIST, lang.outDir, page.slug, 'index.html');
      mkdirSync(path.dirname(outPath), { recursive: true });
      writeFileSync(outPath, out, 'utf8');
      count++;
      console.log(
        `[legacy-pages-snapshot] ✅ ${seoPath} ${lang.code} → ${path.relative(FRONTEND, outPath)}（${(out.length / 1024).toFixed(1)} KB）`,
      );
    }
  }

  console.log(
    `[legacy-pages-snapshot] 🎉 完成：${PAGES.length} 页 × ${LANGS.length} 语言 = ${count} 静态页`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error('[legacy-pages-snapshot] 失败:', e.message);
    process.exit(1);
  });
}
