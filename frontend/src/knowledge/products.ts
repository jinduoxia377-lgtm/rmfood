/**
 * products.ts — 商品口径的产品主数据访问层（24 项活性肽）
 *
 * 数据来源：旧官网 marketplace / service 内嵌 Slides 转录，
 * 详见 docs/legacy-site/rhein-molekul/products-review.md。
 *
 * 纪律（与 /about 页一致）：旧站未发布的字段一律保持 null / 空数组，
 * 页面渲染为「资料待补」，不得在这里补写推测值。
 *
 * 海报图（POSTER_BY_SLUG）是旧站成品海报：图中已烧入中文标题、二维码与
 * 合作方标志，因此**只在中文页使用**；en/de 页改用排版卡，避免中英混排。
 */
import raw from './products.json';

export type ProductCategory = 'collagen' | 'marine' | 'plant' | 'animal';

export interface ProductClaim {
  /** 旧站原文（多为英文），未经合规复核 */
  text: string;
  /** 合规状态，当前全部为 pending-compliance-review */
  claimStatus: string;
}

export interface Product {
  slug: string;
  nameZh: string;
  nameEn: string;
  legacyName: string;
  legacyPage: string;
  source: string | null;
  process: string | null;
  keyComponents: string[];
  claims: ProductClaim[];
  dosage: string | null;
  moq: string | null;
  applications: string[];
  specs: Record<string, string | undefined>;
  certifications: string[];
  imageRef: string | null;
  dataGaps: string[];
}

/**
 * JSON 各条记录的字段集不齐（旧站本就只发布了一部分），
 * 因此这里做一次 unknown 中转：类型只保证「可能为 null / 可能为空数组」，
 * 取值一律在页面里做存在性判断，禁止直接当非空使用。
 */
export const PRODUCTS: Product[] = raw as unknown as Product[];

/** 原料族归类（按 slug 显式登记，不用关键词猜测）。导出供一致性测试校验覆盖度。 */
export const CATEGORY_OF: Record<string, ProductCategory> = {
  'collagen-peptide': 'collagen',
  'bovine-collagen-peptide': 'collagen',
  'collagen-tripeptide': 'collagen',
  'marine-collagen-peptide': 'collagen',
  'fish-collagen-peptide': 'collagen',
  'uc2-uc-ii': 'collagen',
  'sea-cucumber-peptide': 'marine',
  'oyster-peptide': 'marine',
  'antarctic-krill-peptide': 'marine',
  'flower-gum-protein-peptide': 'marine',
  'soy-peptide': 'plant',
  'wheat-oligopeptide': 'plant',
  'pea-peptide': 'plant',
  'walnut-peptide': 'plant',
  'jackfruit-peptide': 'plant',
  'red-jujube-peptide': 'plant',
  'ginseng-peptide': 'plant',
  'peanut-peptide': 'plant',
  'elastin-peptide': 'animal',
  'chicken-sternal-cartilage-hydrolysate': 'animal',
  'birds-nest-peptide': 'animal',
  'albumin-peptide': 'animal',
  'donkey-hide-gelatin-peptide': 'animal',
  'blood-protein-peptide': 'animal',
};

export const CATEGORIES: ProductCategory[] = ['collagen', 'marine', 'plant', 'animal'];

/**
 * 旧站成品海报（中文页专用）。
 *
 * ⚠️ 2026-12-27 逐张目视核对后修正：自动打标把「区块标题」当成了「本图内容」，
 * 实际整体错位一格（原 home-07 名为 collagen-peptide，画面却是 COLLAGEN TRIPEPTIDES）。
 * 文件名已按画面内容重命名，本表以画面为准。
 */
const POSTER_BY_SLUG: Record<string, string> = {
  'collagen-tripeptide': '/legacy/rhein-molekul/products/home-07-collagen-tripeptide.jpg',
  'oyster-peptide': '/legacy/rhein-molekul/products/home-08-oyster-peptide.jpg',
  'soy-peptide': '/legacy/rhein-molekul/products/home-09-soy-peptide.jpg',
  'wheat-oligopeptide': '/legacy/rhein-molekul/products/home-10-wheat-oligopeptide.jpg',
  'pea-peptide': '/legacy/rhein-molekul/products/home-11-pea-peptide.jpg',
};

export function categoryOf(slug: string): ProductCategory {
  return CATEGORY_OF[slug] ?? 'plant';
}

export function posterFor(slug: string): string | null {
  return POSTER_BY_SLUG[slug] ?? null;
}

export function getProduct(slug: string): Product | undefined {
  return PRODUCTS.find((p) => p.slug === slug);
}

export function productsOf(category: ProductCategory | 'all'): Product[] {
  if (category === 'all') return PRODUCTS;
  return PRODUCTS.filter((p) => categoryOf(p.slug) === category);
}

/** 有实质正文的产品数（原料或工艺至少一项已发布），用于列表页顶部事实条 */
export function productsWithDetail(): number {
  return PRODUCTS.filter((p) => p.process !== null || p.source !== null).length;
}

export function countByCategory(): Record<ProductCategory, number> {
  return CATEGORIES.reduce(
    (acc, c) => ({ ...acc, [c]: PRODUCTS.filter((p) => categoryOf(p.slug) === c).length }),
    {} as Record<ProductCategory, number>,
  );
}
