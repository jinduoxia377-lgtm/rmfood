/**
 * verify-legacy-snapshot.mjs — 校验 legacy-pages-snapshot.mjs 的 15 个产物
 *
 * 断言项（每页每语言）：
 *   1. 文件存在
 *   2. <title> = `{页面名} · {站点名}`
 *   3. <link rel="canonical"> 自指且语言前缀正确
 *   4. hreflang 四条：zh-CN / en-US / de-DE / x-default，且各自指向对应语言
 *   5. 正文含该语言的特征字符串（防止 en/de 页掉回中文）
 *   6. 正文里出现该页的关键数据（产品名 / 资质名 / 机构名等）
 *   7. 只有一个 <h1>
 *
 * 用法：node scripts/verify-legacy-snapshot.mjs
 */
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(HERE, '..', 'dist');

const LANGS = [
  { code: 'zh-CN', outDir: '', prefix: '', htmlLang: 'zh-CN' },
  { code: 'en-US', outDir: 'en', prefix: '/en', htmlLang: 'en' },
  { code: 'de-DE', outDir: 'de', prefix: '/de', htmlLang: 'de' },
];

/** 每页的断言：expectedTitle、必须出现的正文片段（按语言）、以及「不应出现」的跨语言泄漏。 */
const PAGES = [
  {
    slug: 'products',
    titles: { 'zh-CN': '活性肽产品矩阵', 'en-US': 'Bioactive Peptide Product Matrix', 'de-DE': 'Matrix bioaktiver Peptide' },
    must: {
      'zh-CN': ['胶原蛋白肽', '胶原类'],
      'en-US': ['Collagen Peptide', 'Collagen'],
      'de-DE': ['Kollagen', 'Kollagen'],
    },
  },
  {
    slug: 'quality',
    titles: { 'zh-CN': '工厂与质量', 'en-US': 'Factory and Quality', 'de-DE': 'Werk und Qualität' },
    must: { 'zh-CN': ['HACCP', 'BRCGS'], 'en-US': ['HACCP', 'BRCGS'], 'de-DE': ['HACCP', 'BRCGS'] },
  },
  {
    slug: 'partners',
    titles: { 'zh-CN': '合作伙伴与科研网络', 'en-US': 'Partners and Research Network', 'de-DE': 'Partner und Forschungsnetzwerk' },
    must: {
      'zh-CN': ['Clausthal'],
      'en-US': ['Clausthal'],
      'de-DE': ['Clausthal'],
    },
  },
  {
    slug: 'contact',
    titles: { 'zh-CN': '联系我们', 'en-US': 'Contact Us', 'de-DE': 'Kontakt' },
    must: { 'zh-CN': ['contact@rmfood.cn'], 'en-US': ['contact@rmfood.cn'], 'de-DE': ['contact@rmfood.cn'] },
  },
  {
    slug: 'about',
    titles: { 'zh-CN': '公司简介', 'en-US': 'Company', 'de-DE': 'Unternehmen' },
    must: {
      'zh-CN': ['莱茵', '鱼胶原蛋白肽'],
      'en-US': ['Rhein', 'Collagen'],
      'de-DE': ['Rhein', 'Kollagen'],
    },
  },
];

const failures = [];
let checks = 0;

function check(cond, msg) {
  checks++;
  if (!cond) failures.push(msg);
}

for (const page of PAGES) {
  for (const lang of LANGS) {
    const rel = path.join(lang.outDir, page.slug, 'index.html');
    const file = path.join(DIST, rel);
    const tag = `${page.slug} ${lang.code}`;

    if (!existsSync(file)) { failures.push(`${tag}: 文件不存在 ${rel}`); continue; }
    const html = readFileSync(file, 'utf8');

    // 1) title：`{页面名} · {站点名}`
    const titleM = html.match(/<title>([\s\S]*?)<\/title>/);
    check(!!titleM, `${tag}: 缺 <title>`);
    if (titleM) {
      const title = titleM[1];
      check(
        title.includes(page.titles[lang.code]),
        `${tag}: <title> 未含页面名「${page.titles[lang.code]}」，实际「${title}」`,
      );
      check(/·\s*\S/.test(title), `${tag}: <title> 缺「 · 站点名」结构，实际「${title}」`);
    }

    // 2) canonical 自指且前缀正确
    const canonM = html.match(/<link rel="canonical" href="([^"]+)"/);
    check(!!canonM, `${tag}: 缺 canonical`);
    if (canonM) {
      const want = `https://rmfood.cn${lang.prefix}/${page.slug}`;
      check(canonM[1] === want, `${tag}: canonical 应为 ${want}，实际 ${canonM[1]}`);
      check(!/\/en\/en\/|\/de\/de\//.test(canonM[1]), `${tag}: canonical 出现重复语言前缀 ${canonM[1]}`);
    }

    // 3) hreflang 四条，各自指向对应语言
    for (const l of LANGS) {
      const want = `https://rmfood.cn${l.prefix}/${page.slug}`;
      const re = new RegExp(`<link rel="alternate" hreflang="${l.htmlLang}" href="([^"]+)"`);
      const m = html.match(re);
      check(!!m, `${tag}: 缺 hreflang ${l.htmlLang}`);
      if (m) check(m[1] === want, `${tag}: hreflang ${l.htmlLang} 应为 ${want}，实际 ${m[1]}`);
    }
    const xd = html.match(/<link rel="alternate" hreflang="x-default" href="([^"]+)"/);
    check(!!xd, `${tag}: 缺 x-default`);
    if (xd) {
      check(
        xd[1] === `https://rmfood.cn/${page.slug}`,
        `${tag}: x-default 应指向中文版 https://rmfood.cn/${page.slug}，实际 ${xd[1]}`,
      );
    }

    // 4) <html lang>
    check(
      html.includes(`<html lang="${lang.htmlLang}"`),
      `${tag}: <html lang> 应为 ${lang.htmlLang}`,
    );

    // 5) 正文含该语言特征字符串
    for (const s of page.must[lang.code]) {
      check(html.includes(s), `${tag}: 正文缺特征字符串「${s}」`);
    }

    // 6) 恰好一个 h1（排除 <noscript>：index.html 模板的 noscript 兜底里自带一个 h1，
    //    既有的 18 个预渲染页同样如此，属项目既有约定；运行时 noscript 不渲染，
    //    故真正的正文标题唯一性只看 noscript 之外）。
    const outsideNoscript = html.replace(/<noscript>[\s\S]*?<\/noscript>/gi, '');
    const h1s = outsideNoscript.match(/<h1[\s>]/g) ?? [];
    check(h1s.length === 1, `${tag}: noscript 之外 <h1> 数量应为 1，实际 ${h1s.length}`);

    // 7) 预渲染块必须存在且带正确 marker
    check(
      html.includes(`data-prerendered="legacy-${page.slug}-${lang.code}"`),
      `${tag}: 缺 data-prerendered 标记`,
    );

    // 8) 语言泄漏：en/de 页不该出现中文标题
    if (lang.code !== 'zh-CN') {
      check(
        !html.includes(page.titles['zh-CN']),
        `${tag}: 英文/德文页出现中文标题「${page.titles['zh-CN']}」`,
      );
    }
  }
}

console.log(`共 ${checks} 项断言，失败 ${failures.length} 项`);
if (failures.length) {
  for (const f of failures) console.log('  ❌ ' + f);
  process.exit(1);
}
console.log('✅ 15 个静态页全部通过');
