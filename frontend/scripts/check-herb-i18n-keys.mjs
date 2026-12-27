// 三语 herbCatalog key 对齐自检（i18n-key-guard 只守 ai/common/nav/titles，不覆盖 pages.*）
import path from 'node:path';
import { createServer } from 'vite';
const ROOT = 'D:/RMFOODFP/frontend';
const LOCALES = ['zh-CN', 'en-US', 'de-DE'];
const flat = (o, p = '', out = new Set()) => {
  if (!o || typeof o !== 'object') return out;
  for (const k of Object.keys(o)) {
    const full = p ? `${p}.${k}` : k;
    out.add(full);
    if (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k])) flat(o[k], full, out);
  }
  return out;
};
const sets = {};
for (const locale of LOCALES) {
  const server = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const mod = await server.ssrLoadModule(path.join(ROOT, 'src', 'i18n', locale, 'pages', 'herbCatalog.ts'));
    sets[locale] = flat(mod.default ?? mod);
  } finally {
    await server.close();
  }
}
let bad = 0;
const ref = sets['zh-CN'];
for (const locale of LOCALES.slice(1)) {
  for (const k of ref) if (!sets[locale].has(k)) { console.log(`MISSING ${locale} ${k}`); bad++; }
  for (const k of sets[locale]) if (!ref.has(k)) { console.log(`EXTRA ${locale} ${k}`); bad++; }
}
console.log(`keys zh=${ref.size} en=${sets['en-US'].size} de=${sets['de-DE'].size} diffs=${bad}`);
process.exit(bad === 0 ? 0 : 1);
