/**
 * build-static-peptide-section.ts
 *
 * 从 React 数据源 `data/peptideMaterials.ts` 生成生产静态页的三语原料供应目录，
 * 替换 `landing-static/index.html` 中现有的 `<section id="peptide-materials">`。
 *
 * 目的：静态页（生产 `/` 的发布面）没有 i18n 运行时，因此预生成 zh/en/de 三块，
 * 由页面内轻量脚本切换；默认中文，AI 抓取器无需执行 JS 即可读取中文全文。
 *
 * 用法：cd frontend && npx tsx scripts/build-static-peptide-section.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  peptideMaterials,
  PEPTIDE_MATERIAL_STATS,
  type EvidenceTier,
  type Lang,
  type LocalizedText,
  type Origin,
} from '../src/pages/landing/data/peptideMaterials';
import { buildPeptideItemList } from '../src/pages/landing/data/peptideItemList';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const STATIC = path.join(ROOT, 'landing-static', 'index.html');

interface Copy {
  tag: string;
  title: string;
  subtitle: string;
  stats: string;
  filter: string;
  tableTitle: string;
  tableCaption: string;
  colMaterial: string;
  colOrigin: string;
  colSupply: string;
  colRegulatory: string;
  colSequence: string;
  colEvidence: string;
  colAllergen: string;
  origin: Record<Origin, string>;
  evidence: Record<EvidenceTier, string>;
  regNote: string;
  l1l2: string;
  processTitle: string;
  processSteps: { title: string; desc: string }[];
  supplyTitle: string;
  supplyBody: string;
  cta: string;
  notesTitle: string;
  notesBody: string;
  scope: string;
  langLabel: string;
  branchPlant: string;
  branchAnimal: string;
  branchAlgae: string;
}

const COPY: Record<Lang, Copy> = {
  zh: {
    tag: '原料供应',
    title: '食源性多肽原料供应目录',
    subtitle:
      '15 类食源蛋白原料，覆盖肽粉与水解物形态；代表序列、证据等级与过敏原一并列明。',
    stats: `<strong>15</strong> 类原料 · <strong>283</strong> 条文献确证序列（截至 2026-12-01）· <strong>3</strong> 大来源`,
    filter: '按来源分组',
    tableTitle: '15 类原料供应目录',
    tableCaption:
      '15 类食源性多肽原料供应目录，含来源蛋白、供应形态、法规状态、代表序列、证据档和过敏原。',
    colMaterial: '原料（L1）',
    colOrigin: '来源 / 源蛋白',
    colSupply: '供应形态',
    colRegulatory: '合规状态',
    colSequence: '代表序列（L2）',
    colEvidence: '证据档 / 限定',
    colAllergen: '过敏原',
    origin: { plant: '植物源', animal: '动物源', algae: '藻类' },
    evidence: {
      'human-rct': '人体RCT/Meta',
      'human-trial': '单项人体',
      preclinical: '临床前',
      review: '综述/预测',
    },
    regNote:
      '合规状态为数据库摘要：“待核”=未核到肽专属法规状态；“常规食品原料”=来源食物有食用史，非肽专属认定；“按来源推断”=由来源食物推断。过敏原“未收录·待核”=未录入，需按原料标签复核。',
    l1l2: 'L1 是原料级制品（混合物），L2 是其下一条确证序列；二者不等同。',
    processTitle: '从原料到可配方，平台做四件事',
    processSteps: [
      { title: '原料评估', desc: '来源、源蛋白、过敏原与法规状态' },
      { title: '酶解/发酵', desc: '工艺路径与载体形态' },
      { title: '肽段预测', desc: 'L2 序列、活性与致敏性' },
      { title: '配方优化', desc: '安全、合规、成本与适口性' },
    ],
    supplyTitle: '原料需求与样品',
    supplyBody: '可提交原料需求；供应商、规格书、批次 COA 与报价按项目对接。',
    cta: '登录提交原料需求',
    notesTitle: '口径与声明',
    notesBody:
      '本页为原料供应与文献证据目录，不构成产品功效宣称或医疗建议；体外/动物结果不等同人体有效。所列原料均为现代加工食品成分（food_homology=false），非药食同源目录物质。过敏原提示仅供研发筛查，终产品标签须按法规复核。供应商、价格、批次 COA 以登录后项目资料为准。',
    scope:
      '283 条仅统计挂载于这 15 类原料、provenance=literature_confirmed 的序列；截至 2026-12-01。合成/待核记录不计入。',
    langLabel: '目录语言',
    branchPlant: '植物源',
    branchAnimal: '动物源',
    branchAlgae: '藻类',
  },
  en: {
    tag: 'Raw Materials',
    title: 'Food-Derived Peptide Raw Material Catalog',
    subtitle:
      '15 food-protein raw materials in peptide powder or hydrolysate form, with representative sequences, evidence tiers and allergens.',
    stats: `<strong>15</strong> raw materials · <strong>283</strong> literature-confirmed sequences (as of 2026-12-01) · <strong>3</strong> origin groups`,
    filter: 'Grouped by origin',
    tableTitle: '15 raw materials',
    tableCaption:
      'Catalog of 15 food-derived peptide raw materials with source protein, supply form, regulatory status, representative sequences, evidence tier and allergens.',
    colMaterial: 'Material (L1)',
    colOrigin: 'Origin / source protein',
    colSupply: 'Supply form',
    colRegulatory: 'Regulatory status',
    colSequence: 'Representative sequence (L2)',
    colEvidence: 'Evidence / qualifier',
    colAllergen: 'Allergen',
    origin: { plant: 'Plant', animal: 'Animal', algae: 'Algae' },
    evidence: {
      'human-rct': 'Human RCT/Meta',
      'human-trial': 'Single human trial',
      preclinical: 'Preclinical',
      review: 'Review/in silico',
    },
    regNote:
      'Regulatory status is a database summary: "To verify" = no peptide-specific status found; "Conventional food ingredient" = source food has a history of use, not a peptide-specific authorisation; "Source-inferred" = inferred from the source food. Allergen "Not recorded — to verify" means no record was found; check the raw-material label.',
    l1l2:
      'L1 is an ingredient-grade mixture; L2 is one confirmed sequence within it. They are not equivalent.',
    processTitle: 'From raw material to formula — four platform steps',
    processSteps: [
      { title: 'Material assessment', desc: 'Origin, protein, allergens and regulatory status' },
      { title: 'Hydrolysis/fermentation', desc: 'Process route and carrier form' },
      { title: 'Peptide prediction', desc: 'L2 sequences, activity and sensitisation' },
      { title: 'Formula optimisation', desc: 'Safety, compliance, cost and palatability' },
    ],
    supplyTitle: 'Raw-material requests and samples',
    supplyBody:
      'Submit a raw-material request; supplier, specification, batch COA and pricing are handled per project.',
    cta: 'Sign in to submit a request',
    notesTitle: 'Scope and disclaimer',
    notesBody:
      'This page is a raw-material supply and literature-evidence catalog. It is not a product efficacy claim or medical advice; in vitro/animal findings are not evidence of human efficacy. All listed materials are modern processed food ingredients (food_homology=false), not substances in the traditional medicine-food homology catalog. Allergen notes are for R&D screening only; final labels must be reviewed against applicable regulations. Supplier, pricing and batch COA details are subject to the project documents provided after sign-in.',
    scope:
      'The 283 figure covers only sequences linked to these 15 materials with provenance=literature_confirmed, as of 2026-12-01; synthetic/unverified records are excluded.',
    langLabel: 'Catalog language',
    branchPlant: 'Plant',
    branchAnimal: 'Animal',
    branchAlgae: 'Algae',
  },
  de: {
    tag: 'Rohstoffe',
    title: 'Katalog für lebensmittelbasierte Peptidrohstoffe',
    subtitle:
      '15 proteinreiche Lebensmittelrohstoffe als Peptidpulver oder Hydrolysat – mit repräsentativen Sequenzen, Evidenzstufen und Allergenen.',
    stats: `<strong>15</strong> Rohstoffe · <strong>283</strong> literaturbestätigte Sequenzen (Stand 2026-12-01) · <strong>3</strong> Herkunftsgruppen`,
    filter: 'Nach Herkunft gruppiert',
    tableTitle: '15 Rohstoffe',
    tableCaption:
      'Katalog von 15 lebensmittelbasierten Peptidrohstoffen mit Ausgangsprotein, Lieferform, Regelungsstatus, repräsentativen Sequenzen, Evidenzstufe und Allergenen.',
    colMaterial: 'Rohstoff (L1)',
    colOrigin: 'Herkunft / Ausgangsprotein',
    colSupply: 'Lieferform',
    colRegulatory: 'Regelungsstatus',
    colSequence: 'Repräsentative Sequenz (L2)',
    colEvidence: 'Evidenz / Einschränkung',
    colAllergen: 'Allergen',
    origin: { plant: 'Pflanzlich', animal: 'Tierisch', algae: 'Algen' },
    evidence: {
      'human-rct': 'Human-RCT/Meta',
      'human-trial': 'Einzelne Humanstudie',
      preclinical: 'Präklinisch',
      review: 'Übersicht/in silico',
    },
    regNote:
      'Der Regelungsstatus ist eine Datenbank-Zusammenfassung: „Zu prüfen“ = kein peptidspezifischer Status gefunden; „Konventionelle Lebensmittelzutat“ = Verwendungsgeschichte des Ausgangslebensmittels, keine peptidspezifische Zulassung; „Vom Ausgangsstoff abgeleitet“ = vom Ausgangslebensmittel abgeleitet. Allergen „Nicht erfasst – zu prüfen“ bedeutet: kein Eintrag vorhanden; Rohstoffetikett prüfen.',
    l1l2:
      'L1 ist ein zutatenbasierter Mischstoff; L2 ist eine bestätigte Sequenz darin. Beide sind nicht gleichzusetzen.',
    processTitle: 'Vom Rohstoff zur Rezeptur – vier Plattformschritte',
    processSteps: [
      { title: 'Rohstoffbewertung', desc: 'Herkunft, Protein, Allergene und Regelungsstatus' },
      { title: 'Hydrolyse/Fermentation', desc: 'Prozessroute und Trägerform' },
      { title: 'Peptidvorhersage', desc: 'L2-Sequenzen, Aktivität und Sensibilisierung' },
      { title: 'Rezepturoptimierung', desc: 'Sicherheit, Compliance, Kosten und Geschmack' },
    ],
    supplyTitle: 'Rohstoffanfragen und Muster',
    supplyBody:
      'Rohstoffanfrage stellen; Lieferant, Spezifikation, Chargen-COA und Preis werden projektbezogen geklärt.',
    cta: 'Anmelden und Anfrage stellen',
    notesTitle: 'Geltungsbereich und Hinweis',
    notesBody:
      'Diese Seite ist ein Rohstoff- und Literaturverzeichnis. Sie ist keine Produktwirkungsaussage und keine medizinische Beratung; In-vitro-/Tierversuche belegen keine Wirkung beim Menschen. Alle aufgeführten Rohstoffe sind moderne verarbeitete Lebensmittelzutaten (food_homology=false), keine Stoffe des traditionellen Medicine-Food-Homology-Katalogs. Allergenhinweise dienen nur dem F&E-Screening; Endetiketten sind nach geltendem Recht zu prüfen. Lieferant, Preis und Chargen-COA richten sich nach den projektbezogenen Unterlagen nach dem Login.',
    scope:
      'Die Zahl 283 umfasst nur Sequenzen, die diesen 15 Rohstoffen mit provenance=literature_confirmed zugeordnet sind (Stand 2026-12-01); synthetische/nicht verifizierte Datensätze sind ausgeschlossen.',
    langLabel: 'Katalogsprache',
    branchPlant: 'Pflanzlich',
    branchAnimal: 'Tierisch',
    branchAlgae: 'Algen',
  },
};

const ORIGINS: Origin[] = ['plant', 'animal', 'algae'];

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function pick(value: LocalizedText, lang: Lang): string {
  return value[lang];
}

function secondaryName(lang: Lang, material: (typeof peptideMaterials)[number]): string {
  if (lang === 'en') return '';
  return `<span class="pep-en">${escapeHtml(material.name.en)}</span>`;
}

function evidenceBadge(lang: Lang, copy: Copy, tier: EvidenceTier): string {
  return `<span class="pep-badge ${tier}">${escapeHtml(copy.evidence[tier])}</span>`;
}

function allergenClass(text: string): string {
  return /^(未收录|Not recorded|Nicht erfasst)/.test(text) ? ' pending' : '';
}

function renderRows(lang: Lang, copy: Copy, withIds: boolean): string {
  return ORIGINS.map((origin) => {
    const items = peptideMaterials.filter((m) => m.origin === origin);
    const groupLabel = copy.origin[origin];
    const rows = items
      .map((material) => {
        const idAttr = withIds ? ` id="material-${material.id}"` : '';
        const name = pick(material.name, lang);
        const source = pick(material.sourceProtein, lang);
        const supply = pick(material.supplyForm, lang);
        const regulatory = pick(material.regulatory, lang);
        const evidenceNote = pick(material.evidenceNote, lang);
        const allergen = pick(material.allergen, lang);
        const sequences = material.peptides
          .map((sequence) => `<code class="pep-seq">${escapeHtml(sequence)}</code>`)
          .join('');
        return `
            <tr${idAttr} data-material="${material.id}">
              <th scope="row">${escapeHtml(name)}${secondaryName(lang, material)}</th>
              <td>${escapeHtml(copy.origin[origin])}<span class="pep-source">${escapeHtml(source)}</span></td>
              <td>${escapeHtml(supply)}</td>
              <td>${escapeHtml(regulatory)}</td>
              <td>${sequences}</td>
              <td>${evidenceBadge(lang, copy, material.evidence)}<span class="pep-note">${escapeHtml(evidenceNote)}</span></td>
              <td><span class="pep-allergen${allergenClass(allergen)}">${escapeHtml(allergen)}</span></td>
            </tr>`;
      })
      .join('');

    return `
          <tbody>
            <tr class="pep-group"><th colspan="7">${escapeHtml(groupLabel)} · ${items.length}</th></tr>${rows}
          </tbody>`;
  }).join('');
}

function renderBlock(lang: Lang, copy: Copy, withIds: boolean): string {
  const hidden = lang === 'zh' ? '' : ' hidden';
  return `
      <div class="pep-lang-block" data-pep-lang="${lang}" lang="${lang === 'zh' ? 'zh-CN' : lang === 'en' ? 'en-US' : 'de-DE'}"${hidden}>
        <span class="muted">${escapeHtml(copy.tag)}</span>
        <h2>${escapeHtml(copy.title)}</h2>
        <p class="muted">${escapeHtml(copy.subtitle)}</p>
        <p>${copy.stats}</p>

        <h3>${escapeHtml(copy.tableTitle)}</h3>
        <div class="pep-table-wrap">
          <table class="pep-table">
            <caption class="muted">${escapeHtml(copy.tableCaption)}</caption>
            <thead>
              <tr>
                <th scope="col">${escapeHtml(copy.colMaterial)}</th>
                <th scope="col">${escapeHtml(copy.colOrigin)}</th>
                <th scope="col">${escapeHtml(copy.colSupply)}</th>
                <th scope="col">${escapeHtml(copy.colRegulatory)}</th>
                <th scope="col">${escapeHtml(copy.colSequence)}</th>
                <th scope="col">${escapeHtml(copy.colEvidence)}</th>
                <th scope="col">${escapeHtml(copy.colAllergen)}</th>
              </tr>
            </thead>${renderRows(lang, copy, withIds)}
          </table>
        </div>
        <p class="muted">${escapeHtml(copy.regNote)}</p>
        <p class="muted">${escapeHtml(copy.l1l2)}</p>

        <h3>${escapeHtml(copy.processTitle)}</h3>
        <ol class="pep-rail">
          ${copy.processSteps
            .map(
              (step, index) =>
                `<li><strong>${String(index + 1).padStart(2, '0')} ${escapeHtml(step.title)}</strong><span>${escapeHtml(step.desc)}</span></li>`,
            )
            .join('\n          ')}
        </ol>

        <div class="pep-supply">
          <div>
            <h3>${escapeHtml(copy.supplyTitle)}</h3>
            <p>${escapeHtml(copy.supplyBody)}</p>
          </div>
          <p><a class="cta" href="/login?redirect=/landing">${escapeHtml(copy.cta)}</a></p>
        </div>

        <div${withIds ? ' id="peptide-materials-notes"' : ''}>
          <h3>${escapeHtml(copy.notesTitle)}</h3>
          <p class="muted">${escapeHtml(copy.notesBody)}</p>
          <p class="muted">${escapeHtml(copy.scope)}</p>
        </div>
      </div>`;
}

function renderSection(): string {
  const blocks = (['zh', 'en', 'de'] as Lang[])
    .map((lang) => renderBlock(lang, COPY[lang], lang === 'zh'))
    .join('\n');

  return `<section id="peptide-materials" aria-label="食源性多肽原料供应目录 / Food-Derived Peptide Raw Material Catalog" lang="zh-CN">
      <div class="pep-lang-switch" role="group" aria-label="目录语言 / Catalog language / Katalogsprache">
        <button type="button" class="pep-lang-btn" data-pep-set-lang="zh" aria-pressed="true">中文</button>
        <button type="button" class="pep-lang-btn" data-pep-set-lang="en" aria-pressed="false">EN</button>
        <button type="button" class="pep-lang-btn" data-pep-set-lang="de" aria-pressed="false">DE</button>
      </div>${blocks}
      <script>
        (function () {
          var section = document.getElementById('peptide-materials');
          if (!section) return;
          var blocks = section.querySelectorAll('[data-pep-lang]');
          var buttons = section.querySelectorAll('[data-pep-set-lang]');
          function setLang(lang) {
            for (var i = 0; i < blocks.length; i++) {
              var block = blocks[i];
              var active = block.getAttribute('data-pep-lang') === lang;
              if (active) block.removeAttribute('hidden');
              else block.setAttribute('hidden', '');
            }
            for (var j = 0; j < buttons.length; j++) {
              buttons[j].setAttribute(
                'aria-pressed',
                String(buttons[j].getAttribute('data-pep-set-lang') === lang)
              );
            }
            section.setAttribute(
              'lang',
              lang === 'zh' ? 'zh-CN' : lang === 'de' ? 'de-DE' : 'en-US'
            );
            try { localStorage.setItem('rmfood-pep-lang', lang); } catch (e) {}
          }
          for (var k = 0; k < buttons.length; k++) {
            buttons[k].addEventListener('click', function () {
              setLang(this.getAttribute('data-pep-set-lang'));
            });
          }
          var saved = null;
          try { saved = localStorage.getItem('rmfood-pep-lang'); } catch (e) {}
          if (saved === 'zh' || saved === 'en' || saved === 'de') setLang(saved);
        })();
      </script>
    </section>`;
}

/**
 * 现算 JSON-LD @graph 里的 ItemList（食源性多肽原料供应目录）。
 * 单一来源：直接复用 data/peptideItemList.ts 的纯函数，与 SEO.tsx 共用同一份生成逻辑，
 * 根治"改数据后 ItemList 与 SEO.tsx/可见区块脱节"的技术债（不再各自复刻）。
 */
function renderItemListJsonLd(): object {
  return buildPeptideItemList();
}

/**
 * 从 openBraceIndex 处的 `{` 起，做花括号深度配对，返回配对 `}` 的下标。
 * 稳健处理：扫描时跳过双引号字符串字面量（含 \" 转义），
 * 避免描述文本里出现 { } 被误计深度。
 */
function findMatchingBrace(text: string, openBraceIndex: number): number {
  let depth = 0;
  let inString = false;
  for (let i = openBraceIndex; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === '\\') {
        i++; // 跳过转义字符
        continue;
      }
      if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** 提取并 JSON.parse 静态页 JSON-LD 的 @graph 数组；解析失败即 throw。
 *  script 定位用正则，兼容两种源：
 *    - 手写静态页：`<script type="application/ld+json">`（无其它属性）
 *    - React dump：`<script data-seo-script="true" type="application/ld+json">` 等（带属性）
 */
function parseJsonLdGraph(html: string): Record<string, unknown>[] {
  const openMatch = /<script[^>]*type="application\/ld\+json"[^>]*>/.exec(html);
  if (!openMatch) throw new Error('未找到 JSON-LD <script type="application/ld+json">');
  const innerStart = openMatch.index + openMatch[0].length;
  const scriptEnd = html.indexOf('</script>', innerStart);
  if (scriptEnd < 0) throw new Error('未找到 JSON-LD 的 </script>');
  const inner = html.slice(innerStart, scriptEnd);
  let parsed: { '@graph'?: unknown };
  try {
    parsed = JSON.parse(inner) as { '@graph'?: unknown };
  } catch (e) {
    throw new Error(`JSON-LD 解析失败：${(e as Error).message}`);
  }
  if (!Array.isArray(parsed['@graph'])) throw new Error('JSON-LD 缺少 @graph 数组');
  return parsed['@graph'] as Record<string, unknown>[];
}

/**
 * 定位 JSON-LD 里的 ItemList token 下标（**只定位、不替换**）。
 * 兼容两种格式：
 *   - 手写静态页：`"@type": "ItemList"`（冒号后带空格）
 *   - React dump：`"@type":"ItemList"`（JSON.stringify 压缩无空格）
 * dump 的 @graph 已由 buildPeptideItemList()（与 SEO.tsx 共用 data/peptideItemList.ts）
 * 正确生成，故 ItemList 只做存在性校验，不再做字符串手术。
 */
function locateItemListIndex(html: string): number {
  const withSpace = html.indexOf('"@type": "ItemList"');
  if (withSpace >= 0) return withSpace;
  const compact = html.indexOf('"@type":"ItemList"');
  if (compact >= 0) return compact;
  return -1;
}

/**
 * peptide section 边界深度配对：从 openTagIndex（`<section`）起，对
 * `<section` / `</section>` 计数，返回配对的 `</section>` 起始下标。
 * 防 React dump 里嵌套 <section> 导致首个 </section> 提前截断。
 */
function findMatchingSectionClose(html: string, openTagIndex: number): number {
  const openRe = /<section\b/gi;
  const closeRe = /<\/section\s*>/gi;
  // 从 openTagIndex 起收集所有 section 开/闭标记的位置序列
  const marks: { index: number; open: boolean }[] = [];
  openRe.lastIndex = openTagIndex;
  for (let m = openRe.exec(html); m; m = openRe.exec(html)) {
    marks.push({ index: m.index, open: true });
  }
  closeRe.lastIndex = openTagIndex;
  for (let m = closeRe.exec(html); m; m = closeRe.exec(html)) {
    marks.push({ index: m.index, open: false });
  }
  marks.sort((a, b) => a.index - b.index);

  let depth = 0;
  for (const mark of marks) {
    if (mark.open) {
      depth++;
    } else {
      depth--;
      if (depth === 0) return mark.index;
    }
  }
  return -1;
}

function main() {
  const html = readFileSync(STATIC, 'utf8');
  const start = html.indexOf('<section id="peptide-materials"');
  if (start < 0) throw new Error('未找到 <section id="peptide-materials">');
  // 深度配对找配对 </section>（防 React dump 嵌套 section 提前截断）
  const end = findMatchingSectionClose(html, start);
  if (end < 0) throw new Error('未找到 peptide-materials 的配对 </section>');
  const section = renderSection();
  let next = html.slice(0, start) + section + html.slice(end + '</section>'.length);
  // 顺手修复静态页 /register 死链（React 路由无 /register）——幂等
  next = next.replace(/href="\/register"/g, 'href="/login?redirect=/landing"');

  // 职责收窄：dump 的 @graph 已含正确的 ItemList（与静态构建共用 data/peptideItemList.ts），
  // 故 **只校验、不再替换**——避免对压缩 JSON 做字符串手术。仅重新生成可见三语区块。
  const graphCountBefore = parseJsonLdGraph(next).length;
  if (locateItemListIndex(next) < 0) {
    throw new Error('未在 JSON-LD 中定位到 ItemList（带空格/压缩两种格式均未命中）');
  }

  // 写文件前校验 JSON-LD 仍合法，且 ItemList 与数据源一致、其余实体未被破坏
  const graph = parseJsonLdGraph(next);
  const itemList = graph.find((e) => e['@type'] === 'ItemList') as
    | { numberOfItems?: number; itemListElement?: unknown[] }
    | undefined;
  if (!itemList) throw new Error('JSON-LD 中缺少 ItemList');
  if (itemList.numberOfItems !== peptideMaterials.length) {
    throw new Error(
      `ItemList.numberOfItems=${itemList.numberOfItems} 与数据源 ${peptideMaterials.length} 不符`,
    );
  }
  if (itemList.itemListElement?.length !== peptideMaterials.length) {
    throw new Error(
      `ItemList.itemListElement=${itemList.itemListElement?.length} 条与数据源 ${peptideMaterials.length} 不符`,
    );
  }
  if (graph.length !== graphCountBefore) {
    throw new Error(
      `JSON-LD @graph 条目数变化：${graphCountBefore} → ${graph.length}（其余实体被破坏）`,
    );
  }

  // 深度对账：dump 的 ItemList 应与现算版本（buildPeptideItemList）语义一致。
  // 不一致说明数据源已改而 dump 落后，需重跑 prerender 而非静默通过。
  if (JSON.stringify(itemList) !== JSON.stringify(renderItemListJsonLd())) {
    throw new Error(
      'dump 的 ItemList 与 data/peptideItemList.ts 现算版本不一致：数据源已更新，请先重跑 `npm run prerender:landing` 再注入 peptide 区块',
    );
  }

  writeFileSync(STATIC, next, 'utf8');
  console.log(
    `[pep-section] 已生成 3 语区块：${section.length} bytes；静态页 ${next.length} bytes；` +
      `原料 ${PEPTIDE_MATERIAL_STATS.count} 类 / ${PEPTIDE_MATERIAL_STATS.confirmedPeptides} 条。`,
  );
  console.log(
    `[pep-section] JSON-LD ItemList 已校验（dump 源，未替换）：numberOfItems=${itemList.numberOfItems}，` +
      `itemListElement=${itemList.itemListElement?.length} 条，` +
      `@graph 共 ${graph.length} 个实体（条目数不变），JSON 校验通过。`,
  );
}

main();
