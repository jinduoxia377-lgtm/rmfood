#!/usr/bin/env node
/* eslint-disable no-console */
/**
 * landing-guard.mjs — 莱茵分子 /landing 落地页工程化护栏（Phase 3）
 *
 * 在 CI 中运行：node scripts/landing-guard.mjs
 * 任一检查失败则以非 0 退出码结束，阻断合并。
 *
 * 检查项：
 *   1. 数据真实性护栏 —— 禁止 landing/data 出现失实/虚构数字（防回归）
 *   2. 路由/链接护栏 —— Footer/Navbar 链接必须解析到真实路由或站内锚点
 *   3. 结构化数据护栏 —— FAQ JSON-LD 必须由 faqs.ts 单一来源生成、无虚构评分
 *   4. 暗色回归护栏 —— landing 组件禁止残留硬编码 #fff 背景
 *   5. 静态发布页双源校验 —— 生产 / 返回 landing-static，原料 section 必须同源
 *   6. prerender 成品防退化校验 —— landing-static/index.html 区块/JSON-LD/URL/
 *      bundle 残留/landing.js/医疗免责 兜底（防 prerender 退化、剥除不彻底、
 *      countdown 定格成虚构数）
 *
 * 依赖：仅使用 Node 内置模块（fs/path），无外部依赖。
 */
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const LANDING = path.join(SRC, 'pages', 'landing');
const STATIC_LANDING = path.join(ROOT, 'landing-static', 'index.html');

const failures = [];
let passed = 0;

function ok(msg) { passed++; console.log(`  ✓ ${msg}`); }
function fail(msg) { failures.push(msg); console.error(`  ✗ ${msg}`); }
function read(p) { return readFileSync(p, 'utf8'); }

/** 递归收集某目录下指定扩展名的文件 */
function collect(dir, exts, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) collect(p, exts, out);
    else if (exts.some((e) => p.endsWith(e))) out.push(p);
  }
  return out;
}

// ── 检查 1：数据真实性护栏 ────────────────────────────────────────
const FORBIDDEN = [
  /29,?361/,    // TCMSP 药材数量（真实 612）
  /1,?240/,     // 配伍规则（真实 28 对）
  /128K/,       // 知识图谱节点（真实 14.7K）
  /128,?000/,   // 知识图谱节点「128,000+」文字形态（真实 14,728）
  /12,?000\+/,  // 日均 AI 请求（真实 41）
  /3,?800\+/,   // 配方方案（真实 12）
  /94\.2/,      // 预测准确率（真实 ≈77%）
  /¥2,?899/,    // 专业版年价（真实 ¥1,999）
  /¥299/,       // 专业版月价（真实 ¥199）
  /已开放 327/, // 倒计时名额（真实 13）
  /限量 500/,   // 倒计时名额（真实 13）
  /4\.9.*200/,  // 虚构评分（已删除）
];

function checkDataGuard() {
  console.log('\n[1/6] 数据真实性护栏（禁止失实/虚构数字回归）');
  const files = collect(path.join(LANDING, 'data'), ['.ts'])
    .concat(collect(path.join(LANDING, 'sections'), ['.tsx']));
  let dirty = false;
  for (const file of files) {
    const src = read(file);
    for (const re of FORBIDDEN) {
      if (re.test(src)) {
        fail(`${path.relative(ROOT, file)} 含失实数值 ${re}`);
        dirty = true;
      }
    }
  }
  if (!dirty) ok('未发现失实/虚构数值');
}

// ── 检查 2：路由/链接护栏 ─────────────────────────────────────────
function checkRouteGuard() {
  console.log('\n[2/6] 路由/链接护栏（Footer/Navbar 链接必须可解析）');
  const appSrc = read(path.join(SRC, 'App.tsx'));
  // 提取所有 path 字面量；嵌套相对路径（如 'dashboard'）统一补前导 '/'
  const routes = [...appSrc.matchAll(/path:\s*['"]([^'"]+)['"]/g)].map((m) => {
    let r = m[1];
    if (!r.startsWith('/')) r = '/' + r;
    return r;
  });
  const allowed = (href) => {
    // 外部链接 / 站内锚点 / 邮件协议直接放行
    if (href.startsWith('http') || href.startsWith('#') || href.startsWith('mailto:')) return true;
    const clean = href.split(/[?#]/)[0]; // 去掉 query/hash，如 /login?redirect=… → /login
    return routes.some((r) => r === clean || (r !== '/' && clean.startsWith(r + '/')));
  };

  const sections = collect(path.join(LANDING, 'sections'), ['.tsx']);
  let bad = 0;
  for (const file of sections) {
    const src = read(file);
    const links = [...src.matchAll(/(?:to|href)=\{?['"]([^'"]+)['"]/g)].map((m) => m[1]);
    for (const href of links) {
      if (!allowed(href)) {
        fail(`${path.relative(ROOT, file)} 死链 ${href}`);
        bad++;
      }
    }
  }
  if (bad === 0) ok('所有站内链接均可解析');
}

// ── 检查 3：结构化数据护栏 ────────────────────────────────────────
function checkStructuredDataGuard() {
  console.log('\n[3/6] 结构化数据护栏（FAQ JSON-LD 单一来源、无虚构评分）');
  const seo = read(path.join(LANDING, 'SEO.tsx'));
  const faqs = read(path.join(LANDING, 'data', 'faqs.ts'));

  if (!/import\s*\{\s*faqs\s*\}\s*from\s*['"].*data\/faqs['"]/.test(seo)) {
    fail('SEO.tsx 未从 data/faqs.ts 导入 faqs（FAQ JSON-LD 需单一来源）');
  } else if (/faqs\.map\s*\(/.test(seo)) {
    ok('FAQ JSON-LD 由 faqs.ts 单一来源生成');
  } else {
    fail('SEO.tsx 未用 faqs.map 生成 FAQPage');
  }

  if (/aggregateRating/.test(seo)) {
    fail('SEO.tsx 仍含虚构 aggregateRating');
  } else {
    ok('已移除虚构 aggregateRating');
  }

  const faqCount = parseInt((faqs.match(/length:\s*(\d+)/) || [])[1] || '0', 10) || 0;
  if (faqCount >= 8) ok(`faqs.ts 含 ${faqCount} 条 FAQ（≥8）`);
  else fail(`faqs.ts 仅 ${faqCount} 条 FAQ（需 ≥8）`);
}

// ── 检查 4：暗色回归护栏 ──────────────────────────────────────────
function checkDarkGuard() {
  console.log('\n[4/6] 暗色回归护栏（禁止硬编码 #fff 背景残留）');
  const files = collect(path.join(LANDING, 'sections'), ['.tsx']);
  let bad = 0;
  for (const file of files) {
    const src = read(file);
    const matches = src.match(/background\s*:\s*['"]#f{3,6}['"]/g);
    if (matches) {
      fail(`${path.relative(ROOT, file)} 残留硬编码白底 ${matches.join(', ')}`);
      bad++;
    }
  }
  if (bad === 0) ok('未残留硬编码白底背景');
}

// ── 检查 5：静态发布页双源校验 ───────────────────────────────────
function checkStaticParity() {
  console.log('\n[5/6] 静态发布页双源校验（生产 / 返回 landing-static）');
  if (!existsSync(STATIC_LANDING)) {
    fail('landing-static/index.html 不存在');
    return;
  }
  const html = read(STATIC_LANDING);
  const start = html.indexOf('<section id="peptide-materials"');
  const end = start >= 0 ? html.indexOf('</section>', start) : -1;
  if (start < 0 || end < 0) {
    fail('静态页缺少 #peptide-materials section');
    return;
  }
  const section = html.slice(start, end);

  const materialRows = (section.match(/data-material="/g) || []).length;
  if (materialRows === 45) ok(`静态页三语原料行 ${materialRows}/45（15×3）`);
  else fail(`静态页三语原料行 ${materialRows}/45（应为 45）`);

  const langBlocks = (section.match(/data-pep-lang="/g) || []).length;
  if (langBlocks === 3) ok(`静态页语言块 ${langBlocks}/3（zh/en/de）`);
  else fail(`静态页语言块 ${langBlocks}/3（应为 3）`);

  if (/data-pep-lang="zh" lang="zh-CN">/.test(section)) {
    ok('静态页默认中文块可见');
  } else {
    fail('静态页默认中文块缺失或不可见');
  }

  const anchors = (section.match(/id="material-/g) || []).length;
  if (anchors === 15) ok(`静态页原料锚点 ${anchors}/15`);
  else fail(`静态页原料锚点 ${anchors}/15（应为 15）`);

  const dataSrc = read(path.join(LANDING, 'data', 'peptideMaterials.ts'));
  const names = [...dataSrc.matchAll(/name:\s*L\(\s*'([^']+)'/g)].map((m) => m[1]);
  const missingNames = names.filter((name) => !section.includes(name));
  if (names.length === 15 && missingNames.length === 0) {
    ok('静态页 15 个原料名与数据源一致');
  } else {
    fail(
      `静态页原料名与数据源不一致（数据源 ${names.length} 个，缺失：${missingNames.join('、') || '无'}）`,
    );
  }

  for (const token of ['283', '2026-12-01', '食源性多肽原料供应目录']) {
    if (section.includes(token)) ok(`静态页含口径 token「${token}」`);
    else fail(`静态页缺少口径 token「${token}」`);
  }

  if (/食源性多肽/.test(html.slice(0, html.indexOf('</head>')))) {
    ok('静态页 meta 含「食源性多肽」');
  } else {
    fail('静态页 meta 缺少「食源性多肽」');
  }

  if (/"numberOfItems":\s*15/.test(html)) {
    ok('静态页 JSON-LD ItemList numberOfItems=15');
  } else {
    fail('静态页 JSON-LD 缺少 numberOfItems=15');
  }

  const FORBIDDEN_STATIC = /药食同源肽|疗效确切|临床验证|已认证|有效率|降血压|抗癌|治愈|治疗/;
  if (FORBIDDEN_STATIC.test(section)) {
    const hit = section.match(FORBIDDEN_STATIC)?.[0] ?? '';
    fail(`静态页原料 section 含禁用词「${hit}」`);
  } else {
    ok('静态页原料 section 无禁用词');
  }

  if (section.includes('/register')) {
    fail('静态页原料 section 含 /register 死链');
  } else {
    ok('静态页原料 section 无 /register 死链');
  }

  if (html.includes('href="/register"')) {
    fail('静态页仍有 /register 死链');
  } else {
    ok('静态页无 /register 死链');
  }
}

// ── 检查 6：prerender 成品防退化校验 ──────────────────────────────
// 针对 scripts/prerender-landing.mjs dump 出的 landing-static/index.html：
// 防 prerender 退化（区块丢失/空壳）、SEO 剥除不彻底（React bundle 残留）、
// countdown 定格成虚构数（名额口径回归）等。以下均为「当前成品应恒成立」的兜底。

/** 解析 landing-static/index.html 中的 ld+json <script>（兼容压缩无空格） */
function parseStaticLdJson(html) {
  const m = html.match(/<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/);
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch {
    return null;
  }
}

const PRERENDER_SECTIONS = [
  'hero',
  'pain-points',
  'features',
  'pipeline',
  'algorithms',
  'social-proof',
  'use-cases',
  'peptide-materials',
  'data-sources',
  'pricing',
  'faq',
  'cta',
  'compliance-notice',
];
// preview / countdown 为 prerender 新增区块，属增益，不强制校验。

// 落地页 @graph 必需实体。注意：**WebSite 不在此列** —— 站点级身份实体
// （Organization / WebSite）已移交首页 HomeSEO 持有，落地页 @graph 正确地
// 不含 WebSite（避免与首页争抢站点级实体）。若此处误加回 WebSite，落地页
// 一旦从新版 SEO.tsx 重新生成（其 @graph = SoftwareApplication/FAQPage/
// HowTo/Dataset×6/ItemList）就会被本护栏错误拦截。
const REQUIRED_LD_TYPES = ['Organization', 'SoftwareApplication', 'FAQPage', 'HowTo', 'ItemList'];
const DATASET_EXPECTED = 6;
const ITEMLIST_EXPECTED = 15;
// 医疗免责关键词：现有 compliance-notice 文案含「不能替代医师诊断与治疗」等，
// 任一命中即视为免责声明存在。
const COMPLIANCE_KEYWORDS = ['不能替代', '不构成医疗建议', '医疗建议', '免责'];

function checkPrerenderAntiRegression() {
  console.log('\n[6/6] prerender 成品防退化校验（区块/JSON-LD/URL/bundle/landing.js/免责）');
  if (!existsSync(STATIC_LANDING)) {
    fail('landing-static/index.html 不存在，无法做 prerender 防退化校验');
    return;
  }
  const html = read(STATIC_LANDING);

  // 6.1 区块完整性 —— 原 13 个 <section id=...> 必须都在
  const missingSections = PRERENDER_SECTIONS.filter((id) => !html.includes(`<section id="${id}"`));
  if (missingSections.length === 0) {
    ok(`区块完整性：原有 ${PRERENDER_SECTIONS.length} 个 section 全部在位`);
  } else {
    fail(`区块完整性：缺少 ${missingSections.length} 个 section：${missingSections.join('、')}`);
  }

  // 6.2 JSON-LD 唯一性 —— application/ld+json <script> 只能有一个
  const ldScripts = html.match(/<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>/g) || [];
  if (ldScripts.length === 1) {
    ok('JSON-LD 唯一：application/ld+json <script> 数量 = 1');
  } else {
    fail(`JSON-LD 不唯一：application/ld+json <script> 数量 = ${ldScripts.length}（应为 1）`);
  }

  // 6.3 JSON-LD @graph 实体齐备 + Dataset 计数
  const ld = parseStaticLdJson(html);
  const graph = ld && Array.isArray(ld['@graph']) ? ld['@graph'] : null;
  if (!graph) {
    fail('JSON-LD @graph 无法解析（prerender dump 缺失或格式损坏）');
  } else {
    const types = graph.map((n) => n && n['@type']).filter(Boolean);
    const missingTypes = REQUIRED_LD_TYPES.filter((t) => !types.includes(t));
    if (missingTypes.length === 0) {
      ok(`JSON-LD @graph 实体齐备（${REQUIRED_LD_TYPES.join('/')}）`);
    } else {
      fail(`JSON-LD @graph 缺实体：${missingTypes.join('、')}`);
    }

    const datasetCount = types.filter((t) => t === 'Dataset').length;
    if (datasetCount === DATASET_EXPECTED) {
      ok(`JSON-LD Dataset 计数 ${datasetCount}/${DATASET_EXPECTED}（与 SEO.tsx 一致）`);
    } else {
      fail(`JSON-LD Dataset 计数 ${datasetCount}/${DATASET_EXPECTED}（应为 ${DATASET_EXPECTED}）`);
    }

    // 6.4 ItemList=15 —— numberOfItems 与 itemListElement.length 同时校验
    const itemList = graph.find((n) => n && n['@type'] === 'ItemList');
    const nItems = itemList ? itemList.numberOfItems : undefined;
    const listLen = itemList && Array.isArray(itemList.itemListElement) ? itemList.itemListElement.length : 0;
    if (nItems === ITEMLIST_EXPECTED && listLen === ITEMLIST_EXPECTED) {
      ok(`JSON-LD ItemList = ${ITEMLIST_EXPECTED}（numberOfItems=${nItems}, itemListElement=${listLen}）`);
    } else {
      fail(
        `JSON-LD ItemList 应为 ${ITEMLIST_EXPECTED}（实际 numberOfItems=${nItems}, itemListElement=${listLen}）`,
      );
    }
  }

  // 6.5 URL 全 apex + https —— 禁明文 http://rmfood.cn 与 www.rmfood.cn
  const badUrls = [];
  const httpHits = html.match(/http:\/\/rmfood\.cn/g);
  if (httpHits) badUrls.push(`http://rmfood.cn ×${httpHits.length}`);
  const wwwHits = html.match(/www\.rmfood\.cn/g);
  if (wwwHits) badUrls.push(`www.rmfood.cn ×${wwwHits.length}`);
  if (badUrls.length === 0) {
    ok('URL 规范：全站仅 https://rmfood.cn（apex + https），无 http/www 变体');
  } else {
    fail(`URL 违规（只允许 https://rmfood.cn）：${badUrls.join('，')}`);
  }

  // 6.6 无 React bundle 残留 —— 禁 src/href 指向 /assets/（防死链/二次接管）
  // 同时匹配相对路径 `/assets/...` 与带 host 的绝对 URL
  // `http(s)://<host>/assets/...`（如 prerender 残留的
  // `<link rel="modulepreload" href="http://localhost:4174/assets/*.js">`）。
  // `[^"']*assets\/` 通配任意 host/前缀，覆盖相对 + 绝对两种形态。
  const assetHits = html.match(/(?:src|href)\s*=\s*["'][^"']*assets\//g) || [];
  if (assetHits.length === 0) {
    ok('无 React bundle 残留（无 /assets/ 引用，含绝对 URL 形式）');
  } else {
    fail(`残留 React bundle 引用 ${assetHits.length} 处（assets/，含绝对 URL）：剥除不彻底`);
  }

  // 6.7 landing.js 保留 —— 交互/语言切换依赖
  if (html.includes('<script src="/landing-static/landing.js"')) {
    ok('landing.js 保留（<script src="/landing-static/landing.js"）');
  } else {
    fail('缺少 <script src="/landing-static/landing.js"（交互/语言切换将失效）');
  }

  // 6.8 compliance-notice 医疗免责区块存在
  const cs = html.indexOf('id="compliance-notice"');
  const ce = cs >= 0 ? html.indexOf('</section>', cs) : -1;
  if (cs < 0 || ce < 0) {
    fail('缺少 id="compliance-notice" 医疗免责区块');
  } else {
    const block = html.slice(cs, ce);
    const hitKeywords = COMPLIANCE_KEYWORDS.filter((k) => block.includes(k));
    if (hitKeywords.length > 0) {
      ok(`医疗免责区块存在（命中关键词：${hitKeywords.join('、')}）`);
    } else {
      fail(`医疗免责区块缺免责关键词（需含其一：${COMPLIANCE_KEYWORDS.join('、')}）`);
    }
  }

  // 6.9 禁 localhost 残留 —— 对外静态成品不得出现任何形式的 localhost 引用。
  // 与 6.5「只允许 https://rmfood.cn」apex-only 契约一致：dev/preview 源
  // （如 http://localhost:4174/assets/*.js 的 modulepreload）属构建期产物，
  // 泄漏进成品即为剥除不彻底（SEO cloaking + 死链风险）。
  const localhostHits = html.match(/localhost/gi) || [];
  if (localhostHits.length === 0) {
    ok('无 localhost 残留（成品不含任何 localhost 引用）');
  } else {
    fail(`残留 localhost 引用 ${localhostHits.length} 处：dev/preview 源泄漏进成品`);
  }
}

// ── 主入口 ───────────────────────────────────────────────────────
console.log('莱茵分子 /landing 落地页工程化护栏');
console.log('='.repeat(52));

checkDataGuard();
checkRouteGuard();
checkStructuredDataGuard();
checkDarkGuard();
checkStaticParity();
checkPrerenderAntiRegression();

console.log('\n' + '='.repeat(52));
console.log(`通过 ${passed} 项 · 失败 ${failures.length} 项`);
if (failures.length > 0) {
  console.error('\n护栏检查未通过，阻断合并。');
  process.exit(1);
} else {
  console.log('✅ 全部护栏检查通过。');
  process.exit(0);
}
