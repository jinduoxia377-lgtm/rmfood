/**
 * 多肽详情页区块的取键与标签工具（纯函数，不含组件）
 *
 * 与 PeptideDictionarySections.tsx 分开是为了 react-refresh：
 * 组件文件只导出组件，热更新才不会整页重挂。
 *
 * 区块归属由规范 §4 的白名单固定（pickFields / pickDictEntries 按传入键序返回），
 * 不依赖数据层的字段顺序——否则生成器调整顺序就会把字段挪进别的区块。
 */
import type { TFunction } from 'i18next';
import { resolveCatalogFieldLabel } from '@/components/catalog/catalogFieldLabel';
import type {
  CatalogDictionaryEntry,
  CatalogField,
  CatalogFieldGroup as FieldGroup,
  CatalogItemDictionary,
} from '@/types/catalog';

const NS = 'pages.peptideCatalog';

/** data-key 命名空间：字段键与词典键同名（如 marker）时靠前缀区分 */
export const FIELD_PREFIX = 'field:';
export const DICT_PREFIX = 'dict:';
export const DICT_PROC_PREFIX = 'dictp:';

/** 词典键值对 → CatalogField，交给 CatalogFieldGroup 统一渲染 */
export function dictToFields(
  entries: CatalogDictionaryEntry[],
  group: FieldGroup,
  prefix: string = DICT_PREFIX,
): CatalogField[] {
  return entries.map((entry) => ({
    catalogFieldKey: `${prefix}${entry.key}`,
    catalogFieldLabel: entry.key,
    catalogFieldValue: entry.value,
    catalogFieldKind: 'text',
    catalogFieldGroup: group,
  }));
}

/** 从词典 compliance / processNotes 里按白名单取键，顺序即展示顺序 */
export function pickDictEntries(
  dictionary: CatalogItemDictionary,
  source: 'compliance' | 'processNotes',
  keys: string[],
): CatalogDictionaryEntry[] {
  const list = (source === 'compliance' ? dictionary.compliance : dictionary.processNotes) ?? [];
  const map = new Map(list.map((entry) => [entry.key, entry]));
  return keys.flatMap((key) => {
    const entry = map.get(key);
    return entry ? [entry] : [];
  });
}

/** 字段按白名单取键，顺序即展示顺序（区块归属由规范固定，不靠数据顺序） */
export function pickFields(fields: CatalogField[], keys: string[]): CatalogField[] {
  const map = new Map(fields.map((field) => [field.catalogFieldKey, field]));
  return keys.flatMap((key) => {
    const field = map.get(key);
    return field ? [field] : [];
  });
}

/** 词典 compliance 键的本地化标签 */
export function dictComplianceLabel(t: TFunction, field: CatalogField): string {
  return t(`${NS}.dictCompliance.${field.catalogFieldKey.slice(DICT_PREFIX.length)}`);
}

/** 词典 processNotes 键的本地化标签 */
export function dictProcessLabel(t: TFunction, field: CatalogField): string {
  return t(`${NS}.dictProcess.${field.catalogFieldKey.slice(DICT_PROC_PREFIX.length)}`);
}

/** 字段键的本地化标签（i18n 缺失时回落数据层中文标签） */
export function fieldLabel(t: TFunction, field: CatalogField): string {
  return resolveCatalogFieldLabel(t, NS, field);
}

/** 混合区块的标签解析：按 data-key 前缀分派到字段 / 词典 compliance / 词典 processNotes */
export function mixedLabel(t: TFunction, field: CatalogField): string {
  const key = field.catalogFieldKey;
  if (key.startsWith(DICT_PROC_PREFIX)) return dictProcessLabel(t, field);
  if (key.startsWith(DICT_PREFIX)) return dictComplianceLabel(t, field);
  return fieldLabel(t, field);
}

/** 词典 processNotes 键值对 → CatalogField（前缀与 compliance 区分，避免同名键冲突） */
export function dictProcessFields(
  dictionary: CatalogItemDictionary,
  keys: string[],
): CatalogField[] {
  return dictToFields(pickDictEntries(dictionary, 'processNotes', keys), 'process', DICT_PROC_PREFIX);
}

/**
 * 把「①…；②…；③…」这种一行到底的清单拆成条目。
 *
 * 数据层把每条可写/禁写写成"①…；②…；③…"的一整串，直接塞进 <li> 会变成
 * 一个几百字、无法扫读的巨块。这里只按圈码切分并去掉末尾的「；」分隔符，
 * 不增删任何一个字——单测断言"切分后按「；」拼回等于原文"。
 */
export function splitClaims(list: string[]): string[] {
  return list
    .flatMap((text) => text.split(/(?=[①②③④⑤⑥⑦⑧⑨⑩])/))
    .map((text) => text.trim().replace(/[；;]$/, ''))
    .filter(Boolean);
}
/**
 * 对外不可见文本的触发词（内部口吻 / 商业条款 / 内部文件引用）。
 *
 * 这些词一旦出现在公开辞条里就说明"内部资料被原样搬上屏"：
 * 本司（自产还是外购）、莱茵文件（内部文件与质控口径）、
 * 莱茵无（自曝资质缺失）、若莱茵/莱茵坚持（写给内部看的建议）、
 * 万元（成本量级）、侧线（产能比例）、产线/排产（产能与排产判断）、
 * 报告 R1.0 / 内部技术代号 / 《基线》/ 基线 §（内部报告与内部基线编号）、
 * 封存 / 选题（内部处置指令）。
 *
 * 只用于断言，不用于改写数据：命中即说明某一页的 ITEM_HIDDEN_KEYS 漏配。
 *
 * 两处例外必须排除，否则会把合法标注判成泄露：
 *   - 「莱茵文件」：_meta.catalogAnnotationLegend 已登记【莱茵文件】
 *     （「引自莱茵既有研发文件的设计值/目标值」），带方括号是合规标注，
 *     不带方括号才是内部文件指针。
 *   - 《攻关方案》：内部文档名，docs 下无此文档，出现在公开页即为泄露。
 *     此前漏收，LP-13 的 compliance.allergen/additives 因此上线。
 */
export const INTERNAL_MARKER_RE =
  /本司|(?<!【)莱茵文件(?!】)|莱茵无|若莱茵|莱茵坚持|攻关方案|报告 R1\.0|内部技术代号|万元|侧线|封存|选题|产线|排产|M-0\d|R\d 卷|（已有）|(?<!源)辞条\s?\d{2}/;