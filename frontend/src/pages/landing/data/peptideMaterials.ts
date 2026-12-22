/**
 * 食源性多肽原料供应目录 — 数据层
 *
 * 数据口径（2026-12-01 实查）：
 *   - food_materials id 161–175 共 15 类 L1 原料级载体；
 *   - 均 category=普通食品 / sub_category=加工成分 / food_homology=false；
 *   - 挂载 283 条 provenance=literature_confirmed 的 L2 序列；
 *   - 供应商/COA/价格字段当前为空，页面只承诺"登录后按项目提供"，不伪造。
 *
 * 铁律：不新增未核实的序列、活性、法规或供应商信息。待核项一律显式标注。
 */

export type Lang = 'zh' | 'en' | 'de';

export interface LocalizedText {
  zh: string;
  en: string;
  de: string;
}

export type Origin = 'plant' | 'animal' | 'algae';
// evidence 四档：'review' 为预留档，当前无原料使用（15 行均为其余三档）。
export type EvidenceTier = 'human-rct' | 'human-trial' | 'preclinical' | 'review';

export interface PeptideMaterial {
  /** 稳定锚点 id，对应 JSON-LD #material-{id} */
  id: string;
  /** food_materials.id */
  dbId: number;
  /** 对应辞条编号（人工编排的映射，不是数据库外键） */
  catalogCodes: string[];
  /** L1 原料名 */
  name: LocalizedText;
  origin: Origin;
  /** 载体级源蛋白（混合物，不是单条序列） */
  sourceProtein: LocalizedText;
  /** 供应形态：肽粉/水解物；仅描述制品形态，不承诺库存 */
  supplyForm: LocalizedText;
  /** 法规状态，逐条来自 DB；无记录写待核 */
  regulatory: LocalizedText;
  /** L2 代表序列（少量、已核） */
  peptides: string[];
  evidence: EvidenceTier;
  /** 必填：人群/产品/模型限定，防止外推 */
  evidenceNote: LocalizedText;
  /** 过敏原；空值由 UI 显示"未收录·待核" */
  allergen: LocalizedText;
  /** 典型工艺（D6） */
  processing: LocalizedText;
  foodHomology: false;
}

export const PEPTIDE_MATERIAL_STATS = {
  count: 15,
  confirmedPeptides: 283,
  asOf: '2026-12-01',
  scope:
    '283 条仅统计挂载于这 15 类原料、provenance=literature_confirmed 的记录（对应 279 条不同序列）；合成/待核记录不计入。截至 2026-12-01。',
} as const;

const L = (zh: string, en: string, de: string): LocalizedText => ({ zh, en, de });

const PENDING_REG = L('待核', 'To verify', 'Zu prüfen');

const CONVENTIONAL_REG = L(
  '常规食品原料',
  'Conventional food ingredient',
  'Konventionelle Lebensmittelzutat',
);

const HYDROLYSATE = L(
  '肽粉 / 水解物',
  'Peptide powder / hydrolysate',
  'Peptidpulver / Hydrolysat',
);

const ENZ = L('酶解', 'Enzymatic hydrolysis', 'Enzymatische Hydrolyse');

export const peptideMaterials: PeptideMaterial[] = [
  {
    id: 'soy',
    dbId: 161,
    catalogCodes: ['LP-06','LP-46','LP-47'],
    name: L('大豆肽粉', 'Soy peptide powder', 'Sojapeptidpulver'),
    origin: 'plant',
    sourceProtein: L(
      '大豆 7S/11S 球蛋白、2S 白蛋白',
      'Soy 7S/11S globulin, 2S albumin',
      'Soja-7S/11S-Globulin, 2S-Albumin',
    ),
    supplyForm: HYDROLYSATE,
    regulatory: L(
      '来源大豆蛋白属 GRAS（GRN 134 系 FDA 无异议答复，非肽/制品批准）',
      'Source soy protein is GRAS (GRN 134 is an FDA no-objection response, not a peptide/product approval)',
      'Quellprotein Soja ist GRAS (GRN 134 ist eine FDA-Antwort ohne Einwand, keine Zulassung für Peptid/Produkt)',
    ),
    peptides: ['Lunasin'],
    evidence: 'human-rct',
    evidenceNote: L(
      '人体RCT限高血压前期/1期成人',
      'Human RCT limited to stage 1 hypertension',
      'Human-RCT begrenzt auf Hypertonie Stadium 1',
    ),
    allergen: L('大豆', 'Soy', 'Soja'),
    processing: L(
      '酶解/发酵',
      'Enzymatic hydrolysis/fermentation',
      'Enzymatische Hydrolyse/Fermentation',
    ),
    foodHomology: false,
  },
  {
    id: 'collagen',
    dbId: 162,
    catalogCodes: ['LP-13','LP-31','LP-36','LP-38'],
    name: L('胶原蛋白肽', 'Collagen peptide', 'Kollagenpeptid'),
    origin: 'animal',
    sourceProtein: L(
      '牛/鱼胶原（I 型为主）',
      'Bovine/fish collagen (mainly type I)',
      'Rinder-/Fischkollagen (überwiegend Typ I)',
    ),
    supplyForm: L(
      '胶原肽粉（牛/鱼源）',
      'Collagen peptide powder (bovine/fish)',
      'Kollagenpeptidpulver (Rind/Fisch)',
    ),
    regulatory: PENDING_REG,
    peptides: ['Gly-Pro-Hyp', 'Hyp-Gly'],
    evidence: 'human-trial',
    evidenceNote: L(
      '皮肤弹性/保湿有多项RCT，但规模小、异质性高，需更高质量RCT；鱼源需标鱼类',
      'Multiple RCTs on skin elasticity/hydration, but small samples and high heterogeneity; higher-quality RCTs needed; fish source must be labelled',
      'Mehrere RCTs zu Hautelastizität/Feuchtigkeit, jedoch kleine Stichproben und hohe Heterogenität; RCTs höherer Qualität nötig; Fischquelle kennzeichnen',
    ),
    allergen: L(
      '牛源蛋白；鱼源须标鱼(fish)',
      'Bovine protein; fish source must be labelled fish',
      'Rinderprotein; Fischquelle muss als „Fisch“ gekennzeichnet werden',
    ),
    processing: L(
      '胶原/明胶酶解',
      'Collagen/gelatin hydrolysis',
      'Kollagen-/Gelatinehydrolyse',
    ),
    foodHomology: false,
  },
  {
    id: 'pea',
    dbId: 163,
    catalogCodes: ['LP-25'],
    name: L('豌豆肽', 'Pea peptide', 'Erbsenpeptid'),
    origin: 'plant',
    sourceProtein: L(
      '豌豆球蛋白 legumin/vicilin、白蛋白',
      'Pea legumin/vicilin, albumin',
      'Erbsen-Legumin/Vicilin, Albumin',
    ),
    supplyForm: HYDROLYSATE,
    regulatory: CONVENTIONAL_REG,
    peptides: ['YLVN'],
    evidence: 'human-trial',
    evidenceNote: L(
      '单项人体试验；代谢结论非豌豆肽特异',
      'Single human trial; metabolic findings not pea-peptide specific',
      'Einzelne Humanstudie; Stoffwechselbefunde nicht erbsenpeptidspezifisch',
    ),
    allergen: L(
      '豆科；含豆科交叉过敏原，按花生/大豆风险筛查',
      'Legumes; contains legume cross-reactive allergens, screen for peanut/soy risk',
      'Hülsenfrüchte; enthält Hülsenfrucht-Kreuzallergene, auf Erdnuss-/Sojarisiko screenen',
    ),
    processing: ENZ,
    foodHomology: false,
  },
  {
    id: 'whey',
    dbId: 164,
    catalogCodes: ['LP-03','LP-05'],
    name: L('乳清肽', 'Whey peptide', 'Molkenpeptid'),
    origin: 'animal',
    sourceProtein: L(
      'β-乳球蛋白、α-乳白蛋白',
      'β-lactoglobulin, α-lactalbumin',
      'β-Lactoglobulin, α-Lactalbumin',
    ),
    supplyForm: HYDROLYSATE,
    regulatory: PENDING_REG,
    peptides: ['YLLFGV'],
    evidence: 'preclinical',
    evidenceNote: L(
      '体外/动物，无人体确证',
      'In vitro/animal; no confirmed human efficacy',
      'In vitro/Tier; keine bestätigte Humanwirkung',
    ),
    allergen: L('乳', 'Milk', 'Milch'),
    processing: ENZ,
    foodHomology: false,
  },
  {
    id: 'egg-white',
    dbId: 165,
    catalogCodes: ['LP-15'],
    name: L('蛋清肽', 'Egg white peptide', 'Eiklarpeptid'),
    origin: 'animal',
    sourceProtein: L(
      '卵白蛋白、溶菌酶、卵转铁蛋白',
      'Ovalbumin, lysozyme, ovotransferrin',
      'Ovalbumin, Lysozym, Ovotransferrin',
    ),
    supplyForm: HYDROLYSATE,
    regulatory: PENDING_REG,
    peptides: ['RVPSL'],
    evidence: 'preclinical',
    evidenceNote: L(
      '体外/SHR大鼠，无人体确证',
      'In vitro/SHR rats; no confirmed human efficacy',
      'In vitro/SHR-Ratten; keine bestätigte Humanwirkung',
    ),
    allergen: L('蛋', 'Egg', 'Ei'),
    processing: ENZ,
    foodHomology: false,
  },
  {
    id: 'casein',
    dbId: 166,
    catalogCodes: ['LP-01','LP-02','LP-04'],
    name: L('酪蛋白肽', 'Casein peptide', 'Caseinpeptid'),
    origin: 'animal',
    sourceProtein: L('牛乳酪蛋白', 'Bovine casein', 'Rindercasein'),
    supplyForm: HYDROLYSATE,
    regulatory: PENDING_REG,
    peptides: ['VPSERYL'],
    evidence: 'human-rct',
    evidenceNote: L(
      '日本人群Meta报告收缩压小幅下降；非产品功效，需重复',
      'Japanese-population meta-analysis reports a small decrease in systolic blood pressure; not a product claim, replication needed',
      'Metaanalyse japanischer Population berichtet einen leichten Abfall des systolischen Blutdrucks; keine Produktaussage, Replikation nötig',
    ),
    allergen: L('乳', 'Milk', 'Milch'),
    processing: ENZ,
    foodHomology: false,
  },
  {
    id: 'rice',
    dbId: 167,
    catalogCodes: ['LP-08'],
    name: L('大米肽', 'Rice peptide', 'Reispeptid'),
    origin: 'plant',
    sourceProtein: L('大米谷蛋白', 'Rice glutelin', 'Reis-Glutelin'),
    supplyForm: HYDROLYSATE,
    regulatory: CONVENTIONAL_REG,
    peptides: ['LRA', 'YSK'],
    evidence: 'preclinical',
    evidenceNote: L(
      '体外/大鼠，无人体确证',
      'In vitro/rat; no confirmed human efficacy',
      'In vitro/Ratte; keine bestätigte Humanwirkung',
    ),
    allergen: L(
      '未收录·待核',
      'Not recorded — to verify',
      'Nicht erfasst – zu prüfen',
    ),
    processing: ENZ,
    foodHomology: false,
  },
  {
    id: 'wheat',
    dbId: 168,
    catalogCodes: ['LP-09'],
    name: L('小麦肽', 'Wheat peptide', 'Weizenpeptid'),
    origin: 'plant',
    sourceProtein: L(
      '麦谷蛋白、麦醇溶蛋白',
      'Wheat glutenin, gliadin',
      'Weizen-Glutenin, Gliadin',
    ),
    supplyForm: HYDROLYSATE,
    regulatory: CONVENTIONAL_REG,
    peptides: ['QVSQ', 'TFN'],
    evidence: 'preclinical',
    evidenceNote: L(
      '体外；麸质/乳糜泻禁用',
      'In vitro; contraindicated in gluten/celiac',
      'In vitro; bei Gluten/Zöliakie kontraindiziert',
    ),
    allergen: L('小麦/麸质', 'Wheat/gluten', 'Weizen/Gluten'),
    processing: L(
      '酶解/模拟消化',
      'Enzymatic hydrolysis/simulated digestion',
      'Enzymatische Hydrolyse/simulierte Verdauung',
    ),
    foodHomology: false,
  },
  {
    id: 'corn',
    dbId: 169,
    catalogCodes: ['LP-11','LP-27'],
    name: L('玉米肽', 'Corn peptide', 'Maispeptid'),
    origin: 'plant',
    sourceProtein: L('玉米醇溶蛋白（zein）', 'Zein', 'Zein'),
    supplyForm: HYDROLYSATE,
    regulatory: L(
      '按来源推断',
      'Source-inferred',
      'Vom Ausgangsstoff abgeleitet',
    ),
    peptides: ['VLP', 'IAT'],
    evidence: 'preclinical',
    evidenceNote: L(
      '体外/SHR；法规为来源推断',
      'In vitro/SHR; regulatory status inferred from source',
      'In vitro/SHR; Regelungsstatus vom Ausgangsstoff abgeleitet',
    ),
    allergen: L('玉米', 'Corn', 'Mais'),
    processing: L(
      '酶解/发酵',
      'Enzymatic hydrolysis/fermentation',
      'Enzymatische Hydrolyse/Fermentation',
    ),
    foodHomology: false,
  },
  {
    id: 'oat',
    dbId: 170,
    catalogCodes: ['LP-28'],
    name: L('燕麦肽', 'Oat peptide', 'Haferpeptid'),
    origin: 'plant',
    sourceProtein: L(
      '燕麦球蛋白/醇溶蛋白',
      'Oat globulin/prolamin',
      'Hafer-Globulin/Prolamin',
    ),
    supplyForm: HYDROLYSATE,
    regulatory: CONVENTIONAL_REG,
    peptides: ['FFG', 'IFFFL'],
    evidence: 'preclinical',
    evidenceNote: L(
      '体外，无人体确证',
      'In vitro; no confirmed human efficacy',
      'In vitro; keine bestätigte Humanwirkung',
    ),
    allergen: L(
      '燕麦；avenin 在部分乳糜泻患者有反应',
      'Oat; avenin may react in some celiac patients',
      'Hafer; Avenin kann bei manchen Zöliakie-Patienten reagieren',
    ),
    processing: ENZ,
    foodHomology: false,
  },
  {
    id: 'sesame',
    dbId: 171,
    catalogCodes: ['LP-07'],
    name: L('芝麻肽', 'Sesame peptide', 'Sesampeptid'),
    origin: 'plant',
    sourceProtein: L('芝麻球蛋白', 'Sesame globulin', 'Sesam-Globulin'),
    supplyForm: HYDROLYSATE,
    regulatory: PENDING_REG,
    peptides: ['APQLGR', 'APWLR'],
    evidence: 'preclinical',
    evidenceNote: L(
      '体外/分子对接，无人体确证',
      'In vitro/molecular docking; no confirmed human efficacy',
      'In vitro/Molekulares Docking; keine bestätigte Humanwirkung',
    ),
    allergen: L('芝麻', 'Sesame', 'Sesam'),
    processing: ENZ,
    foodHomology: false,
  },
  {
    id: 'lentil',
    dbId: 172,
    catalogCodes: ['LP-39'],
    name: L('扁豆肽', 'Lentil peptide', 'Linsenpeptid'),
    origin: 'plant',
    sourceProtein: L('扁豆球蛋白', 'Lentil globulin', 'Linsen-Globulin'),
    supplyForm: HYDROLYSATE,
    regulatory: CONVENTIONAL_REG,
    peptides: ['LVR', 'LVL', 'KVI'],
    evidence: 'preclinical',
    evidenceNote: L(
      '体外，无人体确证',
      'In vitro; no confirmed human efficacy',
      'In vitro; keine bestätigte Humanwirkung',
    ),
    allergen: L(
      '豆科；含豆科交叉过敏原，按花生/大豆风险筛查',
      'Legumes; contains legume cross-reactive allergens, screen for peanut/soy risk',
      'Hülsenfrüchte; enthält Hülsenfrucht-Kreuzallergene, auf Erdnuss-/Sojarisiko screenen',
    ),
    processing: L(
      '发酵/酶解',
      'Fermentation/enzymatic hydrolysis',
      'Fermentation/enzymatische Hydrolyse',
    ),
    foodHomology: false,
  },
  {
    id: 'bovine-bone-collagen',
    dbId: 173,
    catalogCodes: ['LP-30','LP-38'],
    name: L(
      '牛骨胶原蛋白肽',
      'Bovine bone collagen peptide',
      'Rinderknochen-Kollagenpeptid',
    ),
    origin: 'animal',
    sourceProtein: L(
      '牛骨 I 型胶原',
      'Bovine bone type I collagen',
      'Rinderknochen-Kollagen Typ I',
    ),
    supplyForm: L(
      '胶原肽粉（牛骨源）',
      'Collagen peptide powder (bovine bone)',
      'Kollagenpeptidpulver (Rinderknochen)',
    ),
    regulatory: PENDING_REG,
    peptides: ['GPAGA', 'ARGEPGPAGLPGPPGER'],
    evidence: 'human-trial',
    evidenceNote: L(
      '单项五臂RCT·特定牛源产品·需重复',
      'Single five-arm RCT; specific bovine product; replication needed',
      'Einzelne Fünfarm-RCT; spezifisches Rinderprodukt; Replikation nötig',
    ),
    allergen: L('牛源蛋白', 'Bovine protein', 'Rinderprotein'),
    processing: ENZ,
    foodHomology: false,
  },
  {
    id: 'spirulina',
    dbId: 174,
    catalogCodes: ['LP-29'],
    name: L('螺旋藻肽', 'Spirulina peptide', 'Spirulinapeptid'),
    origin: 'algae',
    sourceProtein: L(
      '藻胆蛋白、螺旋藻蛋白',
      'Phycobiliprotein, spirulina protein',
      'Phycobiliprotein, Spirulinaprotein',
    ),
    supplyForm: HYDROLYSATE,
    regulatory: PENDING_REG,
    peptides: ['FSESSAPEQHY', 'TVLYEH'],
    evidence: 'preclinical',
    evidenceNote: L(
      '体外/细胞/线虫，无人体确证',
      'In vitro/cell/C. elegans; no confirmed human efficacy',
      'In vitro/Zellen/C. elegans; keine bestätigte Humanwirkung',
    ),
    allergen: L(
      '未收录·待核',
      'Not recorded — to verify',
      'Nicht erfasst – zu prüfen',
    ),
    processing: ENZ,
    foodHomology: false,
  },
  {
    id: 'mung-bean',
    dbId: 175,
    catalogCodes: ['LP-26'],
    name: L('绿豆肽', 'Mung bean peptide', 'Mungbohnenpeptid'),
    origin: 'plant',
    sourceProtein: L('绿豆球蛋白', 'Mung bean globulin', 'Mungbohnen-Globulin'),
    supplyForm: HYDROLYSATE,
    regulatory: CONVENTIONAL_REG,
    peptides: ['CTN', 'CGN', 'KLPAGTLF'],
    evidence: 'preclinical',
    evidenceNote: L(
      '体外/RAW264.7/果蝇，无人体确证',
      'In vitro/RAW264.7/Drosophila; no confirmed human efficacy',
      'In vitro/RAW264.7/Drosophila; keine bestätigte Humanwirkung',
    ),
    allergen: L('绿豆/豆科', 'Mung bean/legumes', 'Mungbohne/Hülsenfrüchte'),
    processing: ENZ,
    foodHomology: false,
  },
];
