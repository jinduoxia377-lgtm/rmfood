/**
 * 原料目录数据契约（三级：分类 → 原料条目 → 详情字段）
 *
 * 用途：`食源活性多肽`（/peptide-dictionary）与 `中药材库`（/herb-dictionary）
 * 两个公开查询页共用的数据形状。页面与组件只依赖本文件，不接触具体数据源字段
 * （多肽来自 src/knowledge/peptide-catalog.json，中药材来自 /databases/rmchm/*）。
 *
 * 命名约定：原料相关字段统一以 `catalog` 为前缀，避免与既有 ingredient / peptide /
 * herb / terminology 模块重名。层级固定为
 *   catalogCategories[].catalogCategoryItems[].catalogItemDetailFields[]
 * 新增条目或新字段时按此三级扩展，无需改动类型结构。
 */

/** 目录种类：决定文案与数据源，不参与渲染分支以外的地方 */
export type CatalogKind = 'peptide' | 'herb';

/** 标签色调，映射到设计系统 Badge 的语义色 */
export type CatalogTagTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

/**
 * 详情字段渲染形态：
 * - text    普通段落
 * - sequence 序列/缩写，等宽字体 + 可复制
 * - spec    多行「项目：限值」，渲染为两列规格表
 * - chips   顿号/分号分隔的多值，渲染为标签流
 * - table   结构化多列数据（表头 + 行矩阵），用于成分、靶点、疾病这类天然是表格的数据；
 *           数据放在 catalogFieldTable，catalogFieldValue 允许为空串
 */
export type CatalogFieldKind = 'text' | 'sequence' | 'spec' | 'chips' | 'table' | 'list';

/**
 * 详情字段分组，决定详情页的版面位置：
 * - fact          关键事实（进右侧栏）
 * - process       工艺
 * - quality       质量与放行
 * - evidence      证据与合规
 * - conclusion    结论与依据
 * - research      成分与靶点（RMCHM 明细：成分 / 靶点 / 疾病）
 * - official      药食同源公告（CFAM 官方目录：公告依据 / 使用限制 / 特殊提示）
 * - compliance    合规判定（多肽：中国可作食品原料 / 置信度 / 目标标准 / 可写与禁写）
 * - layer         分层判定（多肽：法规可行性 / 工艺匹配 / 经济性 / 本汇编判定 / 分层定义）
 *
 * 后两个值是多肽专用数据的补充：源表 S5 是合规三件套，S2 是分层判定矩阵，
 * 与既有 evidence（docx 证据与法规卡拼接串）语义不同，故单列分组，不塞进 evidence。
 */
export type CatalogFieldGroup =
  | 'fact'
  | 'process'
  | 'quality'
  | 'evidence'
  | 'conclusion'
  | 'research'
  | 'official'
  | 'compliance'
  | 'layer';

/** 条目上的短标签（分层 / 证据档 / 优先级等） */
export interface CatalogTag {
  catalogTagLabel: string;
  catalogTagTone: CatalogTagTone;
}

/**
 * table 形态字段的数据体：表头 + 行矩阵。
 *
 * 表头里的中文只是兜底文案（数据源本身没有列名），真实渲染文案由页面按 i18n 注入，
 * 否则英文/德文页面会混进中文表头。
 */
export interface CatalogFieldTable {
  catalogFieldTableHead: string[];
  catalogFieldTableRows: string[][];
}

/** 第三级：详情字段 */
export interface CatalogField {
  /** 稳定字段标识，同时作为 i18n 键后缀：pages.<page>.fields.<key> */
  catalogFieldKey: string;
  /** 数据自带的中文标签，i18n 缺翻译时兜底 */
  catalogFieldLabel?: string;
  /** 展示值；空串表示该字段无数据，UI 整行不渲染（table 形态可留空，数据在 catalogFieldTable） */
  catalogFieldValue: string;
  /** 预留：英文原文，补译文时不需要改 schema */
  catalogFieldValueEn?: string;
  catalogFieldKind?: CatalogFieldKind;
  catalogFieldGroup: CatalogFieldGroup;
  /** 仅 kind === 'table' 时使用 */
  catalogFieldTable?: CatalogFieldTable;
}

/** 词典式区块：作用表中的一行（作用｜已知内容｜证据阶段） */
export interface CatalogDictionaryAction {
  action: string;
  detail: string;
  stage: string;
}

/** 词典式区块：键值对（法规卡 6 项 / 工艺卡 3 项，键用于 i18n 取标签） */
export interface CatalogDictionaryEntry {
  key: string;
  value: string;
}

/**
 * 词典式区块（多肽详情页，版式参考 GL Biochem 肽合成辞典）。
 *
 * 内容全部来自《莱茵专用数据汇编》的证据卡 / 法规卷 / 工艺卡，经 SAN-V1.1 脱敏：
 * 作用表、人体证据评述、可标边界、注册路径、法规定位、工艺检测要点。
 * 中药材数据没有该区块，故为可选字段。
 */
export interface CatalogItemDictionary {
  /** 一句话结论（本篇要点） */
  definition?: string;
  /** 作用表：每条作用的证据阶段逐行标注 */
  actions?: CatalogDictionaryAction[];
  /** 人体证据质量评述 */
  evidenceQuality?: string;
  /** 边界说明（不可标条目的说明段） */
  claimNote?: string;
  claimWritable?: string[];
  claimForbidden?: string[];
  /** 注册路径建议 */
  registration?: string;
  /** 法规定位：legality / naming / allergen / additives / claimRedline / trade */
  compliance?: CatalogDictionaryEntry[];
  /** 工艺与检测要点：marker / mwDistribution / stability */
  processNotes?: CatalogDictionaryEntry[];
}

/** 第二级：原料条目 */
export interface CatalogItem {
  /** 路由参数值：多肽为莱茵编号（LP-13），中药材为 RMCHM 主键字符串（"1929"） */
  catalogItemId: string;
  /** 展示编号：LP-13 / RMCHM-5E137BF0 */
  catalogItemCode: string;
  catalogItemName: string;
  catalogItemNameEn?: string;
  /** 别名/代表序列，卡片副标题用 */
  catalogItemAlias?: string;
  /** 卡片摘要（1–2 行，已截断） */
  catalogItemSummary: string;
  catalogItemSummaryEn?: string;
  /** 来源/基原：多肽为原料来源，中药材为拉丁学名 */
  catalogItemSource: string;
  /** 中药材缩略图；多肽无图 */
  catalogItemImageUrl?: string;
  /**
   * 辞条页 hero 图位（4:3）。与 catalogItemImageUrl 分开是因为两处画幅不同：
   * 列表卡是 56×56 的 cover 裁切，hero 是 320×240 的整幅展示，同一张图不能两处通用。
   */
  catalogItemHeroImageUrl?: string;
  catalogItemTags: CatalogTag[];
  catalogItemDetailFields: CatalogField[];
  /** 词典式区块（仅多肽公开版有） */
  catalogItemDictionary?: CatalogItemDictionary;
}

/** 第一级：分类 */
export interface CatalogCategory {
  catalogCategoryId: string;
  catalogCategoryName: string;
  catalogCategoryNameEn?: string;
  catalogCategoryDesc?: string;
  catalogCategoryCount: number;
  catalogCategoryItems: CatalogItem[];
}

/** 页面数据源：多肽来自本地知识库 JSON，中药材由 api/catalog.ts 适配后返回 */
export interface CatalogDataset {
  catalogKind: CatalogKind;
  catalogDatasetVersion: string;
  catalogDatasetSource: string;
  catalogCategories: CatalogCategory[];
}

/** 药材列表分页响应（分类目录视图与条目网格共用） */
export interface CatalogPageResult {
  catalogCategories: CatalogCategory[];
  /** 服务端命中的总条数（用于分页） */
  catalogTotal: number;
  catalogPage: number;
  catalogPageSize: number;
}
