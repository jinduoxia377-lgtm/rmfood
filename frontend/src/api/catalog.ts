/**
 * 原料目录统一数据请求层
 *
 * 两个公开查询页（食源活性多肽 / 中药材库）共用本模块，页面不直接接触数据源字段：
 *   - 多肽：本地知识库 `src/knowledge/peptide-catalog.json`（见 knowledge/peptideCatalog.ts）
 *   - 中药材：后端 RMCHM 药材库 `GET /api/v1/databases/rmchm/*`（复用 api/database.ts 已有方法）
 *
 * 两者都适配成 `types/catalog.ts` 的「分类 → 条目 → 详情字段」三级契约，页面与组件只认契约。
 */
import { databaseApi } from '@/api/database';
import type { CFAMHerb, RMCHMHerb, RMCHMHerbRelations, RMCHMStats } from '@/api/database';
import { loadPeptideCatalog } from '@/knowledge/peptideCatalog';
import type {
  CatalogCategory,
  CatalogDataset,
  CatalogField,
  CatalogItem,
  CatalogPageResult,
  CatalogTag,
} from '@/types/catalog';

/**
 * 后端把 category_cn 为空的药材归到这一档，目录里固定排末位。
 * 导出给页面用：数据层只给中文兜底值，界面层按 i18n 翻译后上屏。
 */
export const UNCLASSIFIED = '未分类';

/**
 * 数据层固定标签的兜底中文。
 *
 * 这些标签由适配层按后端布尔字段生成（不是数据源原文），页面必须按 i18n
 * 覆盖，否则 en/de 界面会露出中文；导出常量避免页面里再抄一遍中文字面量。
 */
export const HERB_TAG_FOOD_HOMOLOGY = '药食同源';
export const HERB_TAG_TOXIC = '有毒';

/** 药材图片兜底：后端已给相对路径，前端走同源代理 */
function resolveImageUrl(herb: RMCHMHerb): string | undefined {
  const url = herb.image_url || herb.image_path;
  return url || undefined;
}

/** 截断摘要，避免卡片被超长功效描述撑破 */
function truncate(text: string | undefined, limit: number): string {
  const value = (text ?? '').trim();
  if (!value) return '';
  return value.length <= limit ? value : `${value.slice(0, limit - 1).trimEnd()}…`;
}

/**
 * 药材「功效」字段的可信度守卫。
 *
 * 实测数据缺口：RMCHM 里大量条目的 function_cn 与 nature_cn 完全一致（如白花蛇舌草
 * 两者都是「苦,甘,寒」），说明功效列被性味回填过。这种值没有信息量，直接当缺失处理，
 * 让 UI 隐藏该行并在详情页提示「功效待补」，而不是把性味当功效展示给访客。
 */
function pickHerbFunction(herb: RMCHMHerb): string {
  const fn = (herb.function_cn ?? '').trim();
  const nature = (herb.nature_cn ?? '').trim();
  if (!fn) return '';
  if (nature && fn.replace(/\s/g, '') === nature.replace(/\s/g, '')) return '';
  return fn;
}

/** OB / DL 是数值型指标，缺失时整行不渲染 */
function pickHerbObDl(herb: RMCHMHerb): string {
  const parts: string[] = [];
  if (typeof herb.ob_percent === 'number') parts.push(`OB ${herb.ob_percent}%`);
  if (typeof herb.dl_value === 'number') parts.push(`DL ${herb.dl_value}`);
  return parts.join(' / ');
}

/**
 * OB 是否大于 100%。
 *
 * 解析的是 pickHerbObDl 产出的展示串（「OB 109.99% / DL 0.92」），
 * 不读原始字段是因为详情页拿到的只有适配后的 CatalogItem。
 * 只用于加口径脚注，不截断、不改数据值（Q2：126/527 条 >100，最大 151.52）。
 */
export function isHerbObOver100(obDlText: string): boolean {
  const match = /OB\s+([0-9]+(?:\.[0-9]+)?)%/.exec(obDlText);
  const value = match ? Number(match[1]) : Number.NaN;
  return Number.isFinite(value) && value > 100;
}

function herbField(
  key: string,
  label: string,
  value: string,
  group: CatalogField['catalogFieldGroup'] = 'fact',
  kind: CatalogField['catalogFieldKind'] = 'text',
): CatalogField {
  return {
    catalogFieldKey: key,
    catalogFieldLabel: label,
    catalogFieldValue: value ?? '',
    catalogFieldKind: kind,
    catalogFieldGroup: group,
  };
}

/**
 * RMCHM 药材 → 目录条目。
 *
 * 只映射后端真实存在的字段，不做推断、不补写；空值留空串由 UI 隐藏整行。
 */
export function mapHerbToCatalogItem(herb: RMCHMHerb): CatalogItem {
  const functionText = pickHerbFunction(herb);
  // 分类缺失的 15 味在源数据里是空串，统一落到「未分类」，由界面层翻译后上屏；
  // 不再让详情页/目录出现空分类行（Q15）。
  const category = (herb.category_cn ?? '').trim() || UNCLASSIFIED;
  const alias = (herb.alias || herb.name_pinyin || '').trim();
  const tags: CatalogTag[] = [
    { catalogTagLabel: category, catalogTagTone: 'neutral' },
  ];
  if (herb.is_food_homology) {
    tags.push({ catalogTagLabel: HERB_TAG_FOOD_HOMOLOGY, catalogTagTone: 'success' });
  }
  if (herb.is_toxic) tags.push({ catalogTagLabel: HERB_TAG_TOXIC, catalogTagTone: 'danger' });

  return {
    catalogItemId: String(herb.id),
    catalogItemCode: herb.rmchm_code || String(herb.id),
    catalogItemName: herb.name_cn,
    catalogItemNameEn: herb.name_eng ?? undefined,
    catalogItemAlias: alias || undefined,
    catalogItemSummary: truncate(functionText || herb.nature_cn, 60),
    catalogItemSource: (herb.name_latin ?? '').trim(),
    catalogItemImageUrl: resolveImageUrl(herb),
    catalogItemTags: tags,
    catalogItemDetailFields: [
      // fact → 详情页右侧「基本信息」栏
      herbField('latinName', '拉丁学名', (herb.name_latin ?? '').trim()),
      // 别名：真别名仅 36 味（5%），其余回落到拼音，与列表卡口径一致（Q14）
      herbField('alias', '别名', alias),
      // 英文名：全库仅 2 味非空，空值由 UI 隐藏整行
      herbField('nameEn', '英文名', (herb.name_eng ?? '').trim()),
      herbField('pinyin', '拼音', (herb.name_pinyin ?? '').trim()),
      herbField('category', '分类', category),
      herbField('imageSource', '图片来源', (herb.image_source ?? '').trim()),
      // quality → 主栏「性状与功效」（中医属性）
      herbField('nature', '性味', (herb.nature_cn ?? '').trim(), 'quality'),
      herbField('meridians', '归经', (herb.meridians_cn ?? '').trim(), 'quality'),
      herbField('function', '功效', functionText, 'quality'),
      herbField('usePart', '药用部位', (herb.use_part ?? '').trim(), 'quality'),
      // evidence → 主栏「研究数据」（可计算指标）
      // 注意：不映射 compounds_count / targets_count / diseases_count——
      // 这三列来自 rmchm_herbs 冗余列，已知与实际明细不符（阿胶写 20 实为 0、
      // targets/diseases 封顶 50），同页再展示实算计数会自相矛盾。实算计数由
      // fetchHerbRelations 的 counts 提供。
      herbField('obDl', 'OB / DL', pickHerbObDl(herb), 'evidence'),
    ],
  };
}

/** 目录页概览：分类 + 统计口径（一次请求取齐，避免同一接口请求两遍） */
export interface HerbCatalogOverview {
  catalogCategories: CatalogCategory[];
  /** /rmchm/stats.total_herbs（726），不再用分类计数求和冒充 */
  catalogTotalHerbs: number;
  /** /rmchm/stats.food_homology_count（107） */
  catalogFoodHomologyCount: number;
  /** /rmchm/stats.source（rmchm_v324），页面版本号只认这个字段 */
  catalogSource: string;
}

/** RMCHM 统计 → 目录分类（不含条目）。`未分类` 固定排末位，其余按条目数降序 */
function mapStatsToCategories(stats: RMCHMStats): CatalogCategory[] {
  return stats.category_distribution
    .map((row) => ({
      catalogCategoryId: row.category || UNCLASSIFIED,
      catalogCategoryName: row.category || UNCLASSIFIED,
      catalogCategoryCount: row.count,
      catalogCategoryItems: [],
    }))
    .sort((a, b) => {
      if (a.catalogCategoryId === UNCLASSIFIED) return 1;
      if (b.catalogCategoryId === UNCLASSIFIED) return -1;
      return b.catalogCategoryCount - a.catalogCategoryCount;
    });
}

/**
 * RMCHM 分类列表 → 目录分类（不含条目）。
 *
 * 分类口径取 /rmchm/stats 的 category_distribution；`未分类` 固定排末位，
 * 其余按条目数降序，避免目录首屏被小分类占据。
 */
export async function fetchHerbCatalogCategories(): Promise<CatalogCategory[]> {
  return (await fetchHerbCatalogOverview()).catalogCategories;
}

/**
 * 目录页概览（分类 + 统计）。
 *
 * 数据版本号（source）、药材总数（total_herbs）、药食同源数（food_homology_count）
 * 全部来自 /rmchm/stats，页面不再硬编码 rmchm_v324。
 */
export async function fetchHerbCatalogOverview(): Promise<HerbCatalogOverview> {
  const stats: RMCHMStats = await databaseApi.getRmchmStats();
  return {
    catalogCategories: mapStatsToCategories(stats),
    catalogTotalHerbs: countOf(stats.total_herbs),
    catalogFoodHomologyCount: countOf(stats.food_homology_count),
    catalogSource: textOf(stats.source),
  };
}

/** 兼容后端两种分页外壳：{items,total,page,page_size} 与 {data,pagination} */
function readPage<T>(payload: unknown): { items: T[]; total: number } {
  const res = payload as {
    items?: T[];
    data?: T[];
    total?: number;
    pagination?: { total?: number };
  };
  const items = res?.items ?? res?.data ?? [];
  const total = res?.total ?? res?.pagination?.total ?? items.length;
  return { items, total };
}

/**
 * 分页取药材条目。
 *
 * - 传 category：返回该类条目网格
 * - 传 keyword：跨分类检索结果（分类 id 固定为 `search`，页面据此显示「搜索结果」标题）
 * - 都不传：默认首屏
 */
export async function fetchHerbCatalogItems(params: {
  category?: string | null;
  keyword?: string;
  foodHomology?: boolean;
  page?: number;
  pageSize?: number;
}): Promise<CatalogPageResult> {
  const { category, keyword, foodHomology, page = 1, pageSize = 24 } = params;
  const raw = await databaseApi.searchRmchmHerbs({
    keyword: keyword?.trim() || undefined,
    category: category || undefined,
    /*
     * 只在「确实要只看药食同源」时才发这个参数。
     *
     * 实测（/rmchm/herbs，category=补虚药）：
     *   不传 food_homology   → 22 条（全部）
     *   food_homology=false  → 19 条  ← 后端理解为「只要**非**药食同源」
     *   food_homology=true   →  3 条
     * 也就是 false 是一个**反向筛选**，不是「不过滤」。axios 只省略 undefined，
     * 传 false 会被真的发出去，于是默认分类视图把 3 味药食同源药材静默隐藏，
     * 同时让分类轨的 chip 计数（stats 口径，22）和结果条数（19）对不上。
     * 关闭开关时本意是不过滤，因此必须省略该参数。
     */
    food_homology: foodHomology ? true : undefined,
    page,
    page_size: pageSize,
  });
  const { items, total } = readPage<RMCHMHerb>(raw);
  const categoryId = keyword?.trim() ? 'search' : category || 'all';
  const categoryName = keyword?.trim() ? keyword.trim() : category || UNCLASSIFIED;

  return {
    catalogCategories: [
      {
        catalogCategoryId: categoryId,
        catalogCategoryName: categoryName,
        catalogCategoryCount: total,
        catalogCategoryItems: items.map(mapHerbToCatalogItem),
      },
    ],
    catalogTotal: total,
    catalogPage: page,
    catalogPageSize: pageSize,
  };
}

/** 单条药材详情（供 /herb-dictionary/:id 直达刷新使用） */
export async function fetchHerbCatalogItem(id: string): Promise<CatalogItem | null> {
  const numericId = Number(id);
  if (!Number.isFinite(numericId)) return null;
  const res = await databaseApi.getRmchmHerb(numericId);
  const herb = (res as { data?: RMCHMHerb }).data ?? (res as unknown as RMCHMHerb);
  if (!herb || typeof herb.id !== 'number') return null;
  return mapHerbToCatalogItem(herb);
}

/**
 * 详情页图片兜底。
 *
 * 详情接口只返回 image_path（27 味为空），列表接口才补 image_url；
 * 因此详情页缺图时按中文名调 /databases/herb-image（后端会做按名兜底）。
 * 图片是可选要素：查询失败不抛错，页面按「无图」处理，不出现破图。
 */
export async function fetchHerbImageUrl(name: string): Promise<string | null> {
  const keyword = name.trim();
  if (!keyword) return null;
  try {
    const res = await databaseApi.getHerbImageUrl(keyword);
    return res?.image_url || null;
  } catch {
    return null;
  }
}

/** 多肽目录（本地静态数据，异步签名与药材保持一致，便于页面复用同一套查询代码） */
export async function fetchPeptideCatalog(): Promise<CatalogDataset> {
  return loadPeptideCatalog();
}

// ═══════════════════════════════════════════════════════════════════════
// 药材明细（成分 / 靶点 / 疾病）与药食同源公告（详情页 research / official 分组）
// ═══════════════════════════════════════════════════════════════════════

/**
 * 成分表一次取多少行。
 * 与后端默认值一致；后端上限 50，前端只取前 20 条以控制首屏体量，
 * 页面提示文案（researchLimitNote）引用同一个常量，避免两处数字走偏。
 */
export const HERB_RELATIONS_LIMIT = 20;

/** 规范化后的成分行（数值缺失留空串，不填 0 冒充） */
export interface CatalogRelationCompound {
  catalogCompoundName: string;
  catalogCompoundOb: string;
  catalogCompoundDl: string;
  catalogCompoundMw: string;
  catalogCompoundMolId: string;
}

/** 药材明细的规范化结果 */
export interface HerbRelations {
  catalogRelationCompounds: CatalogRelationCompound[];
  /** 靶点名（tar_id / kegg 实测恒为空串，不取） */
  catalogRelationTargets: string[];
  /** 疾病名（icd10 实测恒为空串，不取） */
  catalogRelationDiseases: string[];
  /**
   * 实算全量计数（SELECT COUNT(*)）。表格只展示前 limit 条，
   * 所以这里可能大于行数——提示文案要写清「共 N 条，展示前 M 条」。
   */
  catalogRelationCounts: {
    catalogRelationCompoundCount: number;
    catalogRelationTargetCount: number;
    catalogRelationDiseaseCount: number;
  };
}

/**
 * 药食同源公告（CFAM 官方目录）的规范化结果；未命中时整条为 null。
 *
 * 溯源要素（公告文号 / 原文页码）是批次常量：announcement_id 全库只有 5 种，
 * pdf_page 恒为 8（后端硬编码）。字段标签必须写明「批次通用」，
 * 不能让访客把它当成逐味数据（Q11）。
 */
export interface HerbOfficialInfo {
  catalogOfficialAnnouncement: string;
  catalogOfficialAnnouncementId: string;
  catalogOfficialPdfPage: string;
  catalogOfficialUsageRestriction: string;
  catalogOfficialSpecialNotice: string;
}

/**
 * 数值 → 字符串；null / undefined / 非有限数一律返回空串。
 *
 * 空串在表格里渲染成「—」的语义是「数据源没给」，与「数据源给了 0」严格区分：
 * 用 0 兜底会让访客误读成「该成分 OB 为 0」，属于伪造数据。
 */
function numToText(value: unknown): string {
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  if (typeof value === 'string') return value.trim();
  return '';
}

/** 取字符串字段并去空白，缺失返回空串 */
function textOf(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** 计数容错：非有限数按 0（计数缺失说明接口异常，页面仍要能渲染） */
function countOf(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/**
 * 从明细行里取 name。
 *
 * 只接受对象行：接口契约是对象数组（targets 为 {name,tar_id,kegg}、diseases 为
 * {name,icd10}）。若哪天后端改成字符串数组或别的形状，这里会直接不产出该项，
 * 让上层「暂未收录」提示暴露出来，而不是把 [object Object] 之类的脏值渲染上线。
 */
function namesOf(rows: unknown): string[] {
  if (!Array.isArray(rows)) return [];
  return rows
    .map((row) =>
      typeof row === 'object' && row !== null ? textOf((row as { name?: unknown }).name) : '',
    )
    .filter(Boolean);
}

/**
 * 取药材的成分 / 靶点 / 疾病明细。
 *
 * 数据源：GET /api/v1/databases/rmchm/herbs/{id}/relations?limit=N
 * （databaseApi.getRmchmHerbRelations），匿名可访问。
 * 数据源是 RMCHM 落库的明细表（由 merge_to_rmchm.py 从 TCMSP / SymMap 合并导入），
 * 与知识图谱 herb-path 接口无关。counts 用 COUNT(*) 实算，因为 rmchm_herbs.*_count
 * 列已知失真。
 *
 * 口径要点：
 * - counts 是后端 SELECT COUNT(*) 实算，可信；rmchm_herbs.*_count 那三列不可信，不读；
 * - 药材存在但无明细 → 200 + 空数组 + 全 0 计数，这里原样返回空数组，
 *   由页面提示「RMCHM 暂未收录…明细」，不得改写成「无成分」；
 * - targets.tar_id / kegg 与 diseases.icd10 实测 100% 为空串，不取也不渲染；
 * - herbId 就是 catalogItemId（数字字符串），不是中文名。
 */
export async function fetchHerbRelations(
  herbId: string,
  limit = HERB_RELATIONS_LIMIT,
): Promise<HerbRelations> {
  const empty: HerbRelations = {
    catalogRelationCompounds: [],
    catalogRelationTargets: [],
    catalogRelationDiseases: [],
    catalogRelationCounts: {
      catalogRelationCompoundCount: 0,
      catalogRelationTargetCount: 0,
      catalogRelationDiseaseCount: 0,
    },
  };

  const numericId = Number(herbId);
  // 非法 id 直接给空结构：查询必然 404，没必要打一次网络再报错
  if (!Number.isFinite(numericId)) return empty;

  const res = await databaseApi.getRmchmHerbRelations(numericId, limit);
  const relations: RMCHMHerbRelations | undefined = res?.data;
  if (!relations) return empty;

  const compounds = (Array.isArray(relations.compounds) ? relations.compounds : [])
    .map((row) => ({
      catalogCompoundName: textOf(row?.name),
      catalogCompoundOb: numToText(row?.ob),
      catalogCompoundDl: numToText(row?.dl),
      catalogCompoundMw: numToText(row?.mw),
      catalogCompoundMolId: textOf(row?.mol_id),
    }))
    .filter((row) => row.catalogCompoundName !== '');

  return {
    catalogRelationCompounds: compounds,
    catalogRelationTargets: namesOf(relations.targets),
    catalogRelationDiseases: namesOf(relations.diseases),
    catalogRelationCounts: {
      catalogRelationCompoundCount: countOf(relations.counts?.compounds),
      catalogRelationTargetCount: countOf(relations.counts?.targets),
      catalogRelationDiseaseCount: countOf(relations.counts?.diseases),
    },
  };
}

/**
 * 药材明细 → 三个 table 形态的详情字段（全部归 research 组）。
 *
 * 表头是中文兜底文案，页面会按 i18n 覆盖；行顺序严格跟随接口原顺序，
 * 前端不做排序/筛选，避免「看起来是数据源给的排序」其实是前端臆造。
 * 对应数组为空时不产出字段（返回 []），让页面显示「暂未收录」提示而不是空表格。
 */
export function mapHerbRelationsFields(relations: HerbRelations): CatalogField[] {
  const fields: CatalogField[] = [];
  const { catalogRelationCompounds, catalogRelationTargets, catalogRelationDiseases } = relations;

  if (catalogRelationCompounds.length > 0) {
    fields.push({
      catalogFieldKey: 'compounds',
      catalogFieldLabel: '成分',
      // table 形态的数据在 catalogFieldTable，catalogFieldValue 保持空串
      catalogFieldValue: '',
      catalogFieldKind: 'table',
      catalogFieldGroup: 'research',
      catalogFieldTable: {
        catalogFieldTableHead: ['成分', 'OB(%)', 'DL', '分子量', 'Mol ID'],
        catalogFieldTableRows: catalogRelationCompounds.map((compound) => [
          compound.catalogCompoundName,
          compound.catalogCompoundOb,
          compound.catalogCompoundDl,
          compound.catalogCompoundMw,
          compound.catalogCompoundMolId,
        ]),
      },
    });
  }

  if (catalogRelationTargets.length > 0) {
    fields.push({
      catalogFieldKey: 'targets',
      catalogFieldLabel: '靶点',
      catalogFieldValue: '',
      catalogFieldKind: 'table',
      catalogFieldGroup: 'research',
      catalogFieldTable: {
        catalogFieldTableHead: ['靶点'],
        catalogFieldTableRows: catalogRelationTargets.map((name) => [name]),
      },
    });
  }

  if (catalogRelationDiseases.length > 0) {
    fields.push({
      catalogFieldKey: 'diseases',
      catalogFieldLabel: '相关疾病',
      catalogFieldValue: '',
      catalogFieldKind: 'table',
      catalogFieldGroup: 'research',
      catalogFieldTable: {
        catalogFieldTableHead: ['相关疾病'],
        catalogFieldTableRows: catalogRelationDiseases.map((name) => [name]),
      },
    });
  }

  return fields;
}

/**
 * 取药材的「药食同源公告」（CFAM 官方目录）。
 *
 * 数据源：GET /api/v1/databases/cfam/herbs?keyword=<中文名>&page_size=5
 * （databaseApi.searchCfamHerbs），匿名可访问。
 *
 * 必须按 name_cn 精确匹配：关键词检索是模糊匹配（"姜" 会命中姜、生姜、干姜…），
 * 取第一条会把别味药材的公告挂到当前药材上，属于张冠李戴。未命中返回 null。
 */
export async function fetchHerbOfficialInfo(herbName: string): Promise<HerbOfficialInfo | null> {
  const keyword = herbName.trim();
  if (!keyword) return null;

  const raw = await databaseApi.searchCfamHerbs({ keyword, page_size: 5 });
  const { items } = readPage<CFAMHerb>(raw);
  const hit = items.find((entry) => textOf(entry?.name_cn) === keyword);
  if (!hit) return null;

  return {
    catalogOfficialAnnouncement: textOf(hit.announcement_source),
    catalogOfficialAnnouncementId: textOf(hit.announcement_id),
    // pdf_page 是数值（恒 8），用 numToText 转字符串；null 不填 0 冒充页码
    catalogOfficialPdfPage: numToText(hit.pdf_page),
    catalogOfficialUsageRestriction: textOf(hit.usage_restriction),
    catalogOfficialSpecialNotice: textOf(hit.special_notice),
  };
}

/**
 * 药食同源公告 → text 形态详情字段（group official）。
 *
 * 三个字段都可能为空（CFAM 里大量条目只填了名称），空值不产出，
 * 整个分组无字段时页面不渲染该组，不显示「无公告」这类臆断文案。
 */
export function mapHerbOfficialFields(info: HerbOfficialInfo | null): CatalogField[] {
  if (!info) return [];

  const fields: CatalogField[] = [];
  const push = (key: string, label: string, value: string) => {
    if (!value) return;
    fields.push({
      catalogFieldKey: key,
      catalogFieldLabel: label,
      catalogFieldValue: value,
      catalogFieldKind: 'text',
      catalogFieldGroup: 'official',
    });
  };

  push('announcement', '公告依据', info.catalogOfficialAnnouncement);
  // 两个溯源字段是批次常量（见 HerbOfficialInfo 注释），标签在 i18n 里写明「批次通用」
  push('announcementId', '公告文号（批次通用）', info.catalogOfficialAnnouncementId);
  push('pdfPage', '原文页码（批次通用）', info.catalogOfficialPdfPage);
  push('usageRestriction', '使用限制', info.catalogOfficialUsageRestriction);
  push('specialNotice', '特殊提示', info.catalogOfficialSpecialNotice);
  return fields;
}
