/**
 * PeptideMaterials — 食源性多肽原料供应目录
 *
 * 定位：原料供应目录 + 证据索引。15 行 L1 原料，列明来源蛋白、供应形态、
 * 法规状态、L2 代表序列、证据档与过敏原；供应商/规格书/批次 COA/报价
 * 按项目提供，登录后提交需求。
 *
 * 合规：不写功效承诺；L1/L2 分列；过敏原空值显示"未收录·待核"；
 * 数字只引 PEPTIDE_MATERIAL_STATS，避免与全库口径混用。
 */
import * as React from 'react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowRight,
  Beef,
  PackageCheck,
  Sprout,
  Waves,
} from 'lucide-react';
import {
  peptideMaterials,
  PEPTIDE_MATERIAL_STATS,
  type EvidenceTier,
  type Lang,
  type LocalizedText,
  type Origin,
  type PeptideMaterial,
} from '../data/peptideMaterials';
import { Reveal } from '../shared/Reveal';

type Filter = 'all' | Origin;
// 证据档正交筛选：'human' 聚合 human-rct + human-trial，'preclinical' 仅临床前。
type EvidenceFilter = 'all' | 'human' | 'preclinical';

const ORIGIN_ORDER: Origin[] = ['plant', 'animal', 'algae'];

function hasHumanEvidence(evidence: EvidenceTier): boolean {
  return evidence === 'human-rct' || evidence === 'human-trial';
}

const ORIGIN_ICON = {
  plant: Sprout,
  animal: Beef,
  algae: Waves,
} as const;

interface Copy {
  tag: string;
  title: string;
  subtitle: string;
  statMaterials: string;
  statPeptides: string;
  statSources: string;
  filterAll: string;
  filterPlant: string;
  filterAnimal: string;
  filterAlgae: string;
  filterGroupLabel: string;
  filterEvidenceGroupLabel: string;
  filterEvidenceHuman: string;
  filterEvidencePreclinical: string;
  resultCount: (n: number, total: number) => string;
  emptyState: string;
  seqNote: string;
  formulaCta: string;
  caption: string;
  colMaterial: string;
  colOrigin: string;
  colSupply: string;
  colRegulatory: string;
  colSequence: string;
  colEvidence: string;
  colAllergen: string;
  regNote: string;
  originPlant: string;
  originAnimal: string;
  originAlgae: string;
  evidence: Record<EvidenceTier, string>;
  supplyTitle: string;
  supplyBody: string;
  cta: string;
  secondary: string;
  notesTitle: string;
  notesBody: string;
  scope: string;
  processTitle: string;
  processSteps: { title: string; desc: string }[];
  l1l2: string;
}

const COPY: Record<Lang, Copy> = {
  zh: {
    tag: '原料供应',
    title: '食源性多肽原料供应目录',
    subtitle:
      '15 类食源蛋白原料，覆盖肽粉与水解物形态；代表序列、证据等级与过敏原一并列明。',
    statMaterials: '15 类原料',
    statPeptides: '283 条文献确证序列',
    statSources: '3 大来源',
    filterAll: '全部',
    filterPlant: '植物源',
    filterAnimal: '动物源',
    filterAlgae: '藻类',
    filterGroupLabel: '按来源筛选原料',
    filterEvidenceGroupLabel: '按证据档筛选原料',
    filterEvidenceHuman: '有人体证据',
    filterEvidencePreclinical: '仅临床前',
    resultCount: (n, total) => `显示 ${n} 类（共 ${total}）`,
    emptyState: '该来源与证据档组合下暂无原料。',
    seqNote:
      '表中每行仅列 L2 代表序列（1–3 条）；全部 283 条确证序列见下方数据口径说明，或登录后数据库。',
    formulaCta: '用这些原料开始配方设计',
    caption:
      '15 类食源性多肽原料供应目录，含来源蛋白、供应形态、法规状态、代表序列、证据档和过敏原。',
    colMaterial: '原料（L1）',
    colOrigin: '来源 / 源蛋白',
    colSupply: '供应形态',
    colRegulatory: '合规状态',
    colSequence: '代表序列（L2）',
    colEvidence: '证据档 / 限定',
    colAllergen: '过敏原',
    regNote:
      '合规状态为数据库摘要：“待核”=未核到肽专属法规状态；“常规食品原料”=来源食物有食用史，非肽专属认定；“按来源推断”=由来源食物推断。过敏原“未收录·待核”=未录入，需按原料标签复核。',
    originPlant: '植物源',
    originAnimal: '动物源',
    originAlgae: '藻类',
    evidence: {
      'human-rct': '人体RCT/Meta',
      'human-trial': '单项人体',
      preclinical: '临床前',
      review: '综述/预测',
    },
    supplyTitle: '原料需求与样品',
    supplyBody:
      '可提交原料需求；供应商、规格书、批次 COA 与报价按项目对接。',
    cta: '登录提交原料需求',
    secondary: '查看数据口径',
    notesTitle: '口径与声明',
    notesBody:
      '本页为原料供应与文献证据目录，不构成产品功效宣称或医疗建议；体外/动物结果不等同人体有效。所列原料均为现代加工食品成分（food_homology=false），非药食同源目录物质。过敏原提示仅供研发筛查，终产品标签须按法规复核。供应商、价格、批次 COA 以登录后项目资料为准。',
    scope:
      '283 条仅统计挂载于这 15 类原料、provenance=literature_confirmed 的序列；截至 2026-12-01。合成/待核记录不计入。',
    processTitle: '从原料到可配方，平台做四件事',
    processSteps: [
      { title: '原料评估', desc: '来源、源蛋白、过敏原与法规状态' },
      { title: '酶解/发酵', desc: '工艺路径与载体形态' },
      { title: '肽段预测', desc: 'L2 序列、活性与致敏性' },
      { title: '配方优化', desc: '安全、合规、成本与适口性' },
    ],
    l1l2: 'L1 是原料级制品（混合物），L2 是其下一条确证序列；二者不等同。',
  },
  en: {
    tag: 'Raw Materials',
    title: 'Food-Derived Peptide Raw Material Catalog',
    subtitle:
      '15 food-protein raw materials in peptide powder or hydrolysate form, with representative sequences, evidence tiers and allergens.',
    statMaterials: '15 raw materials',
    statPeptides: '283 literature-confirmed sequences',
    statSources: '3 origin groups',
    filterAll: 'All',
    filterPlant: 'Plant',
    filterAnimal: 'Animal',
    filterAlgae: 'Algae',
    filterGroupLabel: 'Filter raw materials by origin',
    filterEvidenceGroupLabel: 'Filter raw materials by evidence tier',
    filterEvidenceHuman: 'Human evidence',
    filterEvidencePreclinical: 'Preclinical only',
    resultCount: (n, total) => `Showing ${n} of ${total}`,
    emptyState: 'No materials match this origin and evidence combination.',
    seqNote:
      'Each row lists only representative L2 sequences (1–3); the full 283 confirmed sequences are described in the data notes below, or in the database after sign-in.',
    formulaCta: 'Start a formula with these materials',
    caption:
      'Catalog of 15 food-derived peptide raw materials with source protein, supply form, regulatory status, representative sequences, evidence tier and allergens.',
    colMaterial: 'Material (L1)',
    colOrigin: 'Origin / source protein',
    colSupply: 'Supply form',
    colRegulatory: 'Regulatory status',
    colSequence: 'Representative sequence (L2)',
    colEvidence: 'Evidence / qualifier',
    colAllergen: 'Allergen',
    regNote:
      'Regulatory status is a database summary: "To verify" = no peptide-specific status found; "Conventional food ingredient" = source food has a history of use, not a peptide-specific authorisation; "Source-inferred" = inferred from the source food. Allergen "Not recorded — to verify" means no record was found; check the raw-material label.',
    originPlant: 'Plant',
    originAnimal: 'Animal',
    originAlgae: 'Algae',
    evidence: {
      'human-rct': 'Human RCT/Meta',
      'human-trial': 'Single human trial',
      preclinical: 'Preclinical',
      review: 'Review/in silico',
    },
    supplyTitle: 'Raw-material requests and samples',
    supplyBody:
      'Submit a raw-material request; supplier, specification, batch COA and pricing are handled per project.',
    cta: 'Sign in to submit a request',
    secondary: 'View data notes',
    notesTitle: 'Scope and disclaimer',
    notesBody:
      'This page is a raw-material supply and literature-evidence catalog. It is not a product efficacy claim or medical advice; in vitro/animal findings are not evidence of human efficacy. All listed materials are modern processed food ingredients (food_homology=false), not substances in the traditional medicine-food homology catalog. Allergen notes are for R&D screening only; final labels must be reviewed against applicable regulations. Supplier, pricing and batch COA details are subject to the project documents provided after sign-in.',
    scope:
      'The 283 figure covers only sequences linked to these 15 materials with provenance=literature_confirmed, as of 2026-12-01; synthetic/unverified records are excluded.',
    processTitle: 'From raw material to formula — four platform steps',
    processSteps: [
      { title: 'Material assessment', desc: 'Origin, protein, allergens and regulatory status' },
      { title: 'Hydrolysis/fermentation', desc: 'Process route and carrier form' },
      { title: 'Peptide prediction', desc: 'L2 sequences, activity and sensitisation' },
      { title: 'Formula optimisation', desc: 'Safety, compliance, cost and palatability' },
    ],
    l1l2:
      'L1 is an ingredient-grade mixture; L2 is one confirmed sequence within it. They are not equivalent.',
  },
  de: {
    tag: 'Rohstoffe',
    title: 'Katalog für lebensmittelbasierte Peptidrohstoffe',
    subtitle:
      '15 proteinreiche Lebensmittelrohstoffe als Peptidpulver oder Hydrolysat – mit repräsentativen Sequenzen, Evidenzstufen und Allergenen.',
    statMaterials: '15 Rohstoffe',
    statPeptides: '283 literaturbestätigte Sequenzen',
    statSources: '3 Herkunftsgruppen',
    filterAll: 'Alle',
    filterPlant: 'Pflanzlich',
    filterAnimal: 'Tierisch',
    filterAlgae: 'Algen',
    filterGroupLabel: 'Rohstoffe nach Herkunft filtern',
    filterEvidenceGroupLabel: 'Rohstoffe nach Evidenzstufe filtern',
    filterEvidenceHuman: 'Mit Human-Evidenz',
    filterEvidencePreclinical: 'Nur präklinisch',
    resultCount: (n, total) => `${n} von ${total} angezeigt`,
    emptyState: 'Keine Rohstoffe für diese Kombination aus Herkunft und Evidenzstufe.',
    seqNote:
      'Jede Zeile listet nur repräsentative L2-Sequenzen (1–3); alle 283 bestätigten Sequenzen sind in den Datengrundlagen unten oder nach dem Login in der Datenbank beschrieben.',
    formulaCta: 'Mit diesen Rohstoffen eine Rezeptur starten',
    caption:
      'Katalog von 15 lebensmittelbasierten Peptidrohstoffen mit Ausgangsprotein, Lieferform, Regelungsstatus, repräsentativen Sequenzen, Evidenzstufe und Allergenen.',
    colMaterial: 'Rohstoff (L1)',
    colOrigin: 'Herkunft / Ausgangsprotein',
    colSupply: 'Lieferform',
    colRegulatory: 'Regelungsstatus',
    colSequence: 'Repräsentative Sequenz (L2)',
    colEvidence: 'Evidenz / Einschränkung',
    colAllergen: 'Allergen',
    regNote:
      'Der Regelungsstatus ist eine Datenbank-Zusammenfassung: „Zu prüfen“ = kein peptidspezifischer Status gefunden; „Konventionelle Lebensmittelzutat“ = Verwendungsgeschichte des Ausgangslebensmittels, keine peptidspezifische Zulassung; „Vom Ausgangsstoff abgeleitet“ = vom Ausgangslebensmittel abgeleitet. Allergen „Nicht erfasst – zu prüfen“ bedeutet: kein Eintrag vorhanden; Rohstoffetikett prüfen.',
    originPlant: 'Pflanzlich',
    originAnimal: 'Tierisch',
    originAlgae: 'Algen',
    evidence: {
      'human-rct': 'Human-RCT/Meta',
      'human-trial': 'Einzelne Humanstudie',
      preclinical: 'Präklinisch',
      review: 'Übersicht/in silico',
    },
    supplyTitle: 'Rohstoffanfragen und Muster',
    supplyBody:
      'Rohstoffanfrage stellen; Lieferant, Spezifikation, Chargen-COA und Preis werden projektbezogen geklärt.',
    cta: 'Anmelden und Anfrage stellen',
    secondary: 'Datengrundlage ansehen',
    notesTitle: 'Geltungsbereich und Hinweis',
    notesBody:
      'Diese Seite ist ein Rohstoff- und Literaturverzeichnis. Sie ist keine Produktwirkungsaussage und keine medizinische Beratung; In-vitro-/Tierversuche belegen keine Wirkung beim Menschen. Alle aufgeführten Rohstoffe sind moderne verarbeitete Lebensmittelzutaten (food_homology=false), keine Stoffe des traditionellen Medicine-Food-Homology-Katalogs. Allergenhinweise dienen nur dem F&E-Screening; Endetiketten sind nach geltendem Recht zu prüfen. Lieferant, Preis und Chargen-COA richten sich nach den projektbezogenen Unterlagen nach dem Login.',
    scope:
      'Die Zahl 283 umfasst nur Sequenzen, die diesen 15 Rohstoffen mit provenance=literature_confirmed zugeordnet sind (Stand 2026-12-01); synthetische/nicht verifizierte Datensätze sind ausgeschlossen.',
    processTitle: 'Vom Rohstoff zur Rezeptur – vier Plattformschritte',
    processSteps: [
      { title: 'Rohstoffbewertung', desc: 'Herkunft, Protein, Allergene und Regelungsstatus' },
      { title: 'Hydrolyse/Fermentation', desc: 'Prozessroute und Trägerform' },
      { title: 'Peptidvorhersage', desc: 'L2-Sequenzen, Aktivität und Sensibilisierung' },
      { title: 'Rezepturoptimierung', desc: 'Sicherheit, Compliance, Kosten und Geschmack' },
    ],
    l1l2:
      'L1 ist ein zutatenbasierter Mischstoff; L2 ist eine bestätigte Sequenz darin. Beide sind nicht gleichzusetzen.',
  },
};

function normalizeLang(language: string | undefined): Lang {
  if (language?.startsWith('en')) return 'en';
  if (language?.startsWith('de')) return 'de';
  return 'zh';
}

function isPendingRegulatory(text: string): boolean {
  return /待核|To verify|Zu prüfen/.test(text);
}

function OriginMark({ origin }: { origin: Origin }) {
  const Icon = ORIGIN_ICON[origin];
  return (
    <span className={`lp-pep-origin-mark lp-pep-origin-${origin}`} aria-hidden="true">
      <Icon size={12} strokeWidth={1.8} />
    </span>
  );
}

function MaterialRow({
  material,
  lang,
  copy,
}: {
  material: PeptideMaterial;
  lang: Lang;
  copy: Copy;
}) {
  const pick = (value: LocalizedText) => value[lang];
  const pending = isPendingRegulatory(pick(material.regulatory));
  const originLabel =
    material.origin === 'plant'
      ? copy.originPlant
      : material.origin === 'animal'
        ? copy.originAnimal
        : copy.originAlgae;

  return (
    <tr id={`material-${material.id}`} data-material={material.id}>
      <th scope="row" data-col="material">
        <span className="lp-pep-name">{pick(material.name)}</span>
        {lang !== 'en' && <span className="lp-pep-name-en">{material.name.en}</span>}
      </th>
      <td data-col="origin">
        <div className="lp-pep-origin">
          <OriginMark origin={material.origin} />
          <span>{originLabel}</span>
        </div>
        <span className="lp-pep-source">{pick(material.sourceProtein)}</span>
      </td>
      <td data-col="supply">{pick(material.supplyForm)}</td>
      <td data-col="regulatory">
        <span className={pending ? 'lp-pep-reg lp-pep-reg-pending' : 'lp-pep-reg'}>
          {pick(material.regulatory)}
        </span>
      </td>
      <td data-col="sequence">
        <span className="lp-pep-seqs">
          {material.peptides.map((sequence) => (
            <code key={sequence}>{sequence}</code>
          ))}
        </span>
      </td>
      <td data-col="evidence">
        <span className={`lp-pep-badge lp-pep-badge-${material.evidence}`}>
          {copy.evidence[material.evidence]}
        </span>
        <span className="lp-pep-evidence-note">{pick(material.evidenceNote)}</span>
      </td>
      <td data-col="allergen">
        <span
          className={
            pick(material.allergen).startsWith('未收录') ||
            pick(material.allergen).startsWith('Not recorded') ||
            pick(material.allergen).startsWith('Nicht erfasst')
              ? 'lp-pep-allergen lp-pep-allergen-pending'
              : 'lp-pep-allergen'
          }
        >
          <AlertTriangle size={12} aria-hidden="true" />
          <span>{pick(material.allergen)}</span>
        </span>
      </td>
    </tr>
  );
}

export default function PeptideMaterials() {
  const { i18n } = useTranslation();
  const lang = normalizeLang(i18n.language);
  const copy = COPY[lang];
  const [filter, setFilter] = useState<Filter>('all');
  const [evidenceFilter, setEvidenceFilter] = useState<EvidenceFilter>('all');

  const counts = useMemo(
    () =>
      ORIGIN_ORDER.reduce<Record<Origin, number>>(
        (acc, origin) => {
          acc[origin] = peptideMaterials.filter((m) => m.origin === origin).length;
          return acc;
        },
        { plant: 0, animal: 0, algae: 0 },
      ),
    [],
  );

  const evidenceCounts = useMemo(
    () => ({
      human: peptideMaterials.filter((m) => hasHumanEvidence(m.evidence)).length,
      preclinical: peptideMaterials.filter((m) => m.evidence === 'preclinical').length,
    }),
    [],
  );

  // 两维正交：来源 ∩ 证据档。分组 tbody 仍按来源渲染，正交后为空的来源组不显示。
  const filtered = useMemo(
    () =>
      peptideMaterials.filter((m) => {
        const originOk = filter === 'all' || m.origin === filter;
        const evidenceOk =
          evidenceFilter === 'all' ||
          (evidenceFilter === 'human' && hasHumanEvidence(m.evidence)) ||
          (evidenceFilter === 'preclinical' && m.evidence === 'preclinical');
        return originOk && evidenceOk;
      }),
    [filter, evidenceFilter],
  );

  const groups = useMemo(
    () =>
      ORIGIN_ORDER.map((origin) => ({
        origin,
        items: filtered.filter((m) => m.origin === origin),
      })).filter((group) => group.items.length > 0),
    [filtered],
  );

  // “回到目录”链接：平滑滚动后把焦点移到区块，保证键盘/读屏用户读游标跟随。
  // 尊重 prefers-reduced-motion：需减少动效时改用瞬时滚动。
  const handleBackToCatalog = (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    const section = document.getElementById('peptide-materials');
    if (!section) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    section.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
    section.focus();
  };

  const filters: { key: Filter; label: string; count: number }[] = [
    { key: 'all', label: copy.filterAll, count: peptideMaterials.length },
    { key: 'plant', label: copy.filterPlant, count: counts.plant },
    { key: 'animal', label: copy.filterAnimal, count: counts.animal },
    { key: 'algae', label: copy.filterAlgae, count: counts.algae },
  ];

  const evidenceFilters: { key: EvidenceFilter; label: string; count: number }[] = [
    { key: 'all', label: copy.filterAll, count: peptideMaterials.length },
    { key: 'human', label: copy.filterEvidenceHuman, count: evidenceCounts.human },
    {
      key: 'preclinical',
      label: copy.filterEvidencePreclinical,
      count: evidenceCounts.preclinical,
    },
  ];

  return (
    <section
      id="peptide-materials"
      aria-labelledby="peptide-materials-title"
      className="lp-pep-section"
      tabIndex={-1}
    >
      <div className="max-w-6xl mx-auto px-[var(--space-apple-md)] sm:px-6 lg:px-8">
        <header className="lp-pep-header">
          <span className="lp-section-tag">{copy.tag}</span>
          <h2 id="peptide-materials-title" className="lp-h2">
            {copy.title}
          </h2>
          <p className="lp-body-sm lp-pep-subtitle">{copy.subtitle}</p>
          <div className="lp-pep-stats" role="group" aria-label={copy.statMaterials}>
            <span className="lp-pep-stat">
              <strong>{PEPTIDE_MATERIAL_STATS.count}</strong>
              <span>{copy.statMaterials.replace(/^\d+\s*/, '')}</span>
            </span>
            <span className="lp-pep-stat">
              <strong>{PEPTIDE_MATERIAL_STATS.confirmedPeptides}</strong>
              <span>{copy.statPeptides.replace(/^\d+\s*/, '')}</span>
            </span>
            <span className="lp-pep-stat">
              <strong>3</strong>
              <span>{copy.statSources.replace(/^\d+\s*/, '')}</span>
            </span>
          </div>
          <a href="#peptide-materials-notes" className="lp-pep-secondary">
            {copy.secondary}
          </a>
        </header>

        <Reveal>
          <div className="lp-pep-toolbar">
            <div className="lp-pep-filtergroups">
              <div
                className="lp-pep-filters"
                role="group"
                aria-label={copy.filterGroupLabel}
              >
                {filters.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className="lp-pep-filter"
                    aria-pressed={filter === item.key}
                    onClick={() => setFilter(item.key)}
                  >
                    {item.label}
                    <span aria-hidden="true">{item.count}</span>
                  </button>
                ))}
              </div>
              <span className="lp-pep-filter-divider" aria-hidden="true" />
              <div
                className="lp-pep-filters"
                role="group"
                aria-label={copy.filterEvidenceGroupLabel}
              >
                {evidenceFilters.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className="lp-pep-filter"
                    aria-pressed={evidenceFilter === item.key}
                    onClick={() => setEvidenceFilter(item.key)}
                  >
                    {item.label}
                    <span aria-hidden="true">{item.count}</span>
                  </button>
                ))}
              </div>
            </div>
            <span className="lp-pep-count" aria-live="polite">
              {copy.resultCount(filtered.length, peptideMaterials.length)}
            </span>
          </div>

          <div className="lp-pep-table-wrap">
            <table className="lp-pep-table">
              <caption className="sr-only">{copy.caption}</caption>
              <thead>
                <tr>
                  <th scope="col">{copy.colMaterial}</th>
                  <th scope="col">{copy.colOrigin}</th>
                  <th scope="col">{copy.colSupply}</th>
                  <th scope="col">{copy.colRegulatory}</th>
                  <th scope="col">{copy.colSequence}</th>
                  <th scope="col">{copy.colEvidence}</th>
                  <th scope="col">{copy.colAllergen}</th>
                </tr>
              </thead>
              {groups.map((group) => {
                const OriginIcon = ORIGIN_ICON[group.origin];
                return (
                  <tbody key={group.origin}>
                    <tr className="lp-pep-group">
                      <th colSpan={7} scope="colgroup">
                        <span className={`lp-pep-group-dot lp-pep-dot-${group.origin}`} aria-hidden="true" />
                        <OriginIcon size={13} strokeWidth={1.8} aria-hidden="true" />
                        <span>
                          {group.origin === 'plant'
                            ? copy.originPlant
                            : group.origin === 'animal'
                              ? copy.originAnimal
                              : copy.originAlgae}
                        </span>
                        <span className="lp-pep-group-count">{group.items.length}</span>
                      </th>
                    </tr>
                    {group.items.map((material) => (
                      <MaterialRow
                        key={material.id}
                        material={material}
                        lang={lang}
                        copy={copy}
                      />
                    ))}
                  </tbody>
                );
              })}
            </table>
          </div>
          {filtered.length === 0 && (
            <p className="lp-pep-empty" role="status">
              {copy.emptyState}
            </p>
          )}
          <p className="lp-pep-regnote">{copy.regNote}</p>
          <p className="lp-pep-l1l2">{copy.l1l2}</p>
          <p className="lp-pep-seqnote">{copy.seqNote}</p>
        </Reveal>

        <Reveal>
          <h3 className="lp-pep-process-title">{copy.processTitle}</h3>
          <ol className="lp-pep-rail">
            {copy.processSteps.map((step, index) => (
              <li key={step.title}>
                <span className="lp-pep-rail-num">{String(index + 1).padStart(2, '0')}</span>
                <span className="lp-pep-rail-title">{step.title}</span>
                <span className="lp-pep-rail-desc">{step.desc}</span>
              </li>
            ))}
          </ol>
          <div className="lp-pep-formula-bridge">
            <Link to="/formulas/new" className="lp-pep-formula-cta">
              {copy.formulaCta}
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </Reveal>

        <Reveal>
          <div className="lp-pep-supply">
            <div className="lp-pep-supply-icon" aria-hidden="true">
              <PackageCheck size={18} strokeWidth={1.8} />
            </div>
            <div className="lp-pep-supply-copy">
              <h3>{copy.supplyTitle}</h3>
              <p>{copy.supplyBody}</p>
            </div>
            <Link to="/login?redirect=/landing" className="lp-cta-primary lp-pep-cta">
              {copy.cta}
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </Reveal>

        <Reveal>
          <div id="peptide-materials-notes" className="lp-pep-notes">
            <div>
              <h3>{copy.notesTitle}</h3>
              <p>{copy.notesBody}</p>
            </div>
            <p className="lp-pep-scope">{copy.scope}</p>
            <a
              href="#peptide-materials"
              className="lp-pep-back"
              onClick={handleBackToCatalog}
            >
              {lang === 'zh' ? '回到目录' : lang === 'de' ? 'Zurück zum Katalog' : 'Back to catalog'}
            </a>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
