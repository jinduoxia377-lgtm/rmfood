/**
 * 辞条 ↔ 蛋白家族 关联（人工编排）
 *
 * 两个数据集之间没有外键：辞条（LP-01…LP-24，数据集 V1.0）没有 family 码，
 * 公开序列库（/public/peptide-catalog，27 个蛋白家族）没有 LP 编号。
 * 因此本文件里的每一条边都是**人工编排的编辑索引**，不是数据自带关系。
 *
 * 编排判据（缺一不可）：
 *   1. 依据必须是辞条里已经写明的原料来源（fact.source 原文），
 *      物种级描述不足以指向蛋白家族时，允许引用 catalogItemSummary 中的
 *      「肌肉 / 蛋白」表述，并在 evidence 里注明出处。
 *   2. 依据必须指向家族定义里的来源蛋白（例如 MILK-CAS = 酪蛋白）。
 *   3. 混合物、统称、合成肽、序列未确定、完整糖蛋白一律不挂家族。
 *
 * 禁止的推断方式：按功效、按名称相似、按代表序列出现（会把统称条目的
 * 示例序列误配给该条目）。
 */
export interface PeptideFamilyLink {
  /** 家族码，与 /public/peptide-catalog/categories 的 code 一致 */
  family: string;
  /** 字面依据（取自辞条原文，供人工复核） */
  evidence: string;
}

export const PEPTIDE_FAMILY_LINKS: Record<string, PeptideFamilyLink[]> = {
  'LP-39': [{ family: 'LENTIL', evidence: '扁豆蛋白（Lentil protein；Lens culinaris）' }],
  'LP-40': [{ family: 'MEAT', evidence: '鱼肉蛋白（Fish muscle protein；鲑、狭鳕、金枪鱼、沙丁鱼等 10 个物种）' }],
  'LP-41': [{ family: 'MEAT', evidence: '畜禽肉蛋白（Livestock muscle protein；Sus scrofa、Bos taurus、Meleagris gallopavo、Gallus gallus）' }],
  'LP-42': [{ family: 'EGG-Y', evidence: '蛋黄蛋白（Egg yolk protein；Gallus gallus）' }],
  'LP-43': [{ family: 'FISH-ROE', evidence: '鱼卵蛋白（Fish roe protein；Chum salmon）' }],
  'LP-44': [{ family: 'MOLLUSK', evidence: '贻贝蛋白（Mussel protein；Mytilus edulis）' }],
  'LP-45': [{ family: 'ALB', evidence: '血清白蛋白（Serum albumin；Sus scrofa、Bos taurus）' }],
  'LP-46': [{ family: 'SOY', evidence: '大豆球蛋白（Glycinin，11S；Glycine max）' }],
  'LP-47': [{ family: 'SOY', evidence: 'β-伴大豆球蛋白（β-Conglycinin，7S；Glycine max）' }],
  'LP-35': [{ family: 'ALB', evidence: '血红蛋白（Hemoglobin；Sus scrofa 154 条、Bos taurus 1 条）' }],
  'LP-36': [{ family: 'COL', evidence: '鱼胶原（Fish collagen；Theragra chalcogramma、Oncorhynchus keta、Salmo salar 等 9 个物种）' }],
  'LP-37': [{ family: 'COL', evidence: '海参胶原（Sea cucumber collagen；Stichopus japonicus）' }],
  'LP-38': [{ family: 'COL', evidence: '牛源胶原与明胶（Bovine collagen / gelatin；Bos taurus）' }],
  'LP-01': [{ family: 'MILK-CAS', evidence: '牛乳（β-、κ-酪蛋白）' }],
  'LP-02': [{ family: 'MILK-CAS', evidence: '牛乳 β-酪蛋白（A1/A2 差异位第67位）' }],
  'LP-03': [{ family: 'MILK-WHEY', evidence: '乳清蛋白（β-乳球蛋白、α-乳白蛋白）' }],
  'LP-04': [{ family: 'MILK-CAS', evidence: '牛乳酪蛋白（β-CN f1-25）' }],
  'LP-05': [{ family: 'MILK-WHEY', evidence: '牛乳乳清' }],
  'LP-06': [{ family: 'SOY', evidence: '大豆分离蛋白' }],
  'LP-07': [{ family: 'SES', evidence: '芝麻蛋白' }],
  'LP-08': [{ family: 'RICE', evidence: '大米／米糠蛋白' }],
  'LP-09': [{ family: 'WHT', evidence: '小麦蛋白（水解小麦蛋白）' }],
  'LP-10': [{ family: 'SOY', evidence: '大豆 2S 清蛋白' }],
  'LP-11': [{ family: 'ZEIN', evidence: '玉米醇溶蛋白' }],
  'LP-12': [{ family: 'ALG', evidence: '海苔（紫菜）蛋白' }],
  'LP-13': [{ family: 'COL', evidence: '牛骨（股骨/脊骨）' }],
  'LP-14': [{ family: 'MEAT', evidence: '鸡胸肉、洄游鱼类' }],
  'LP-15': [{ family: 'EGG-W', evidence: '蛋清蛋白（卵白蛋白）' }],
  'LP-20': [{ family: 'MEAT', evidence: '沙丁鱼肌肉（摘要）' }],
  'LP-21': [{ family: 'MEAT', evidence: '木鱼花蛋白分解物（摘要）' }],
  'LP-22': [{ family: 'MOLLUSK', evidence: '牡蛎肉' }],
  // LP-25 起为文献级条目：来源字段本身就是数据库 sourceProtein 原文的转写，依据即该字段
  'LP-25': [{ family: 'PEA', evidence: '豌豆蛋白（Pea protein；Pisum sativum）' }],
  'LP-26': [{ family: 'MUNG', evidence: '绿豆蛋白（Mung bean protein；Vigna radiata）' }],
  'LP-27': [{ family: 'CORN', evidence: '玉米蛋白（Corn protein；Zea mays），非醇溶' }],
  'LP-28': [{ family: 'OAT', evidence: '燕麦蛋白（Oat / Oat kernel protein；Avena sativa）' }],
  'LP-29': [{ family: 'ALG', evidence: '螺旋藻蛋白（Arthrospira platensis protein）' }],
  'LP-30': [{ family: 'COL', evidence: '牛骨胶原（Bovine bone collagen；Bos taurus）' }],
  'LP-31': [{ family: 'COL', evidence: '胶原二/三肽（Collagen；多物种）' }],
};

/**
 * 没有可指向的来源蛋白，按判据第 3 条不挂家族。
 * 列出原因是为了让页面能解释「未归入家族」而不是留空。
 */
export const PEPTIDE_UNMAPPED_REASON: Record<string, string> = {
  'LP-16': '蚕丝蛋白不在 27 个蛋白家族内',
  'LP-17': '弹性蛋白不在 27 个蛋白家族内',
  'LP-18': '胎盘提取物，来源蛋白未确定',
  'LP-19': '蜂王浆，来源蛋白未确定',
  'LP-23': '合成二肽，无来源蛋白',
  'LP-24': '统称类条目，不限定来源蛋白',
  'LP-32': '跨家族统称（抗氧化方向），不限定来源蛋白',
  'LP-33': '跨家族统称（DPP-IV 抑制方向），不限定来源蛋白',
  'LP-34': '跨家族统称（抗微生物方向），不限定来源蛋白',
};

/** 取某家族下人工编排的辞条编号 */
export function entryCodesForFamily(family: string): string[] {
  return Object.keys(PEPTIDE_FAMILY_LINKS).filter((code) =>
    PEPTIDE_FAMILY_LINKS[code].some((link) => link.family === family),
  );
}

/** 取某辞条人工编排到的家族码 */
export function familiesForEntry(code: string): string[] {
  return (PEPTIDE_FAMILY_LINKS[code] ?? []).map((link) => link.family);
}
