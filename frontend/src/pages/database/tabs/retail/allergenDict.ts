/**
 * 过敏原/痕迹标签翻译字典 + localizeTag 纯函数（无 React / 无 i18n 依赖，便于单测）
 *
 * 设计原则（对齐 cardHelpers「OFF 数据诚实」）：
 * - 封闭词汇字典：OFF 过敏原/痕迹标签经后端映射后以英文规范小写为主，
 *   且 OFF 不返回可靠多语言变体，故「后端按 locale 选值」不可行，
 *   唯一稳健做法是前端封闭词汇字典 + 诚实回退。
 * - key = 剥语言前缀并 toLowerCase 后的规范英文术语；value = 三语言译文（zh-CN / de-DE / en-US）。
 * - 诚实降级：字典未收录的离群值（法语 Lait / 芬兰语 fi:Kuoritut soijapavut 等）
 *   返回剥前缀原样，绝不臆造译文。
 *
 * 译名依据：中国 GB 7718 八大类致敏物质习惯用词 + 欧盟食品信息条例(EU FIC)清单 + 德语规范名。
 */

export interface AllergenDictEntry {
  'zh-CN': string;
  'de-DE': string;
  'en-US': string;
}

export const ALLERGEN_DICT: Record<string, AllergenDictEntry> = {
  // ── GB 7718 八大类致敏物质 + 常见 OFF 值 ──
  'milk': { 'zh-CN': '牛奶', 'de-DE': 'Milch', 'en-US': 'Milk' },
  'gluten': { 'zh-CN': '麸质', 'de-DE': 'Gluten', 'en-US': 'Gluten' },
  'wheat': { 'zh-CN': '小麦', 'de-DE': 'Weizen', 'en-US': 'Wheat' },
  'eggs': { 'zh-CN': '蛋', 'de-DE': 'Eier', 'en-US': 'Eggs' },
  'egg': { 'zh-CN': '蛋', 'de-DE': 'Eier', 'en-US': 'Egg' },
  'nuts': { 'zh-CN': '坚果及其果仁类', 'de-DE': 'Schalenfrüchte', 'en-US': 'Tree nuts' },
  'tree-nuts': { 'zh-CN': '坚果及其果仁类', 'de-DE': 'Schalenfrüchte', 'en-US': 'Tree nuts' },
  'tree nuts': { 'zh-CN': '坚果及其果仁类', 'de-DE': 'Schalenfrüchte', 'en-US': 'Tree nuts' },
  'peanuts': { 'zh-CN': '花生', 'de-DE': 'Erdnüsse', 'en-US': 'Peanuts' },
  'peanut': { 'zh-CN': '花生', 'de-DE': 'Erdnüsse', 'en-US': 'Peanut' },
  'soybeans': { 'zh-CN': '大豆', 'de-DE': 'Sojabohnen', 'en-US': 'Soybeans' },
  'soy': { 'zh-CN': '大豆', 'de-DE': 'Sojabohnen', 'en-US': 'Soy' },
  'soya': { 'zh-CN': '大豆', 'de-DE': 'Sojabohnen', 'en-US': 'Soya' },
  'fish': { 'zh-CN': '鱼', 'de-DE': 'Fisch', 'en-US': 'Fish' },
  'crustaceans': { 'zh-CN': '甲壳类（虾蟹）', 'de-DE': 'Krebstiere', 'en-US': 'Crustaceans' },
  'crustacean': { 'zh-CN': '甲壳类（虾蟹）', 'de-DE': 'Krebstiere', 'en-US': 'Crustacean' },
  'molluscs': { 'zh-CN': '软体动物', 'de-DE': 'Weichtiere', 'en-US': 'Molluscs' },
  'mollusks': { 'zh-CN': '软体动物', 'de-DE': 'Weichtiere', 'en-US': 'Mollusks' },
  'mollusc': { 'zh-CN': '软体动物', 'de-DE': 'Weichtiere', 'en-US': 'Mollusc' },
  'celery': { 'zh-CN': '芹菜', 'de-DE': 'Sellerie', 'en-US': 'Celery' },
  'sesame-seeds': { 'zh-CN': '芝麻', 'de-DE': 'Sesamsamen', 'en-US': 'Sesame seeds' },
  'sesame': { 'zh-CN': '芝麻', 'de-DE': 'Sesamsamen', 'en-US': 'Sesame' },
  'mustard': { 'zh-CN': '芥末', 'de-DE': 'Senf', 'en-US': 'Mustard' },
  'lupin': { 'zh-CN': '羽扇豆', 'de-DE': 'Lupinen', 'en-US': 'Lupin' },
  'sulphur-dioxide-and-sulphites': {
    'zh-CN': '二氧化硫及亚硫酸盐',
    'de-DE': 'Schwefeldioxid und Sulfite',
    'en-US': 'Sulphur dioxide and sulphites',
  },
  'sulphites': {
    'zh-CN': '二氧化硫及亚硫酸盐',
    'de-DE': 'Schwefeldioxid und Sulfite',
    'en-US': 'Sulphites',
  },
  'sulphur dioxide': {
    'zh-CN': '二氧化硫及亚硫酸盐',
    'de-DE': 'Schwefeldioxid und Sulfite',
    'en-US': 'Sulphur dioxide',
  },

  // ── 坚果变体（痕迹里常见；法语离群值对应物纳入规范英文 key）──
  'almond': { 'zh-CN': '杏仁', 'de-DE': 'Mandeln', 'en-US': 'Almond' },
  'almonds': { 'zh-CN': '杏仁', 'de-DE': 'Mandeln', 'en-US': 'Almonds' },
  'hazelnuts': { 'zh-CN': '榛子', 'de-DE': 'Haselnüsse', 'en-US': 'Hazelnuts' },
  'hazelnut': { 'zh-CN': '榛子', 'de-DE': 'Haselnüsse', 'en-US': 'Hazelnut' },
  'walnuts': { 'zh-CN': '核桃', 'de-DE': 'Walnüsse', 'en-US': 'Walnuts' },
  'walnut': { 'zh-CN': '核桃', 'de-DE': 'Walnüsse', 'en-US': 'Walnut' },
  'cashew-nuts': { 'zh-CN': '腰果', 'de-DE': 'Cashewkerne', 'en-US': 'Cashew nuts' },
  'cashews': { 'zh-CN': '腰果', 'de-DE': 'Cashewkerne', 'en-US': 'Cashews' },
  'cashew': { 'zh-CN': '腰果', 'de-DE': 'Cashewkerne', 'en-US': 'Cashew' },
  'pecan-nuts': { 'zh-CN': '山核桃', 'de-DE': 'Pekannüsse', 'en-US': 'Pecan nuts' },
  'pecan': { 'zh-CN': '山核桃', 'de-DE': 'Pekannüsse', 'en-US': 'Pecan' },
  'brazil-nuts': { 'zh-CN': '巴西坚果', 'de-DE': 'Paranüsse', 'en-US': 'Brazil nuts' },
  'brazil nut': { 'zh-CN': '巴西坚果', 'de-DE': 'Paranüsse', 'en-US': 'Brazil nut' },
  'macadamia': { 'zh-CN': '澳洲坚果', 'de-DE': 'Macadamianüsse', 'en-US': 'Macadamia' },
  'macadamia-nuts': { 'zh-CN': '澳洲坚果', 'de-DE': 'Macadamianüsse', 'en-US': 'Macadamia nuts' },
  'pistachio': { 'zh-CN': '开心果', 'de-DE': 'Pistazien', 'en-US': 'Pistachio' },
  'pistachios': { 'zh-CN': '开心果', 'de-DE': 'Pistazien', 'en-US': 'Pistachios' },
  'oats': { 'zh-CN': '燕麦', 'de-DE': 'Hafer', 'en-US': 'Oats' },
  'oat': { 'zh-CN': '燕麦', 'de-DE': 'Hafer', 'en-US': 'Oat' },
};

/** 字典收录的术语数（= ALLERGEN_DICT 的 key 数），供测试/披露引用。 */
export const ALLERGEN_DICT_SIZE = Object.keys(ALLERGEN_DICT).length;

// ── lang 前缀匹配：i18n.language 可能带 region（zh-CN/zh-TW/en-US/de-DE），
//    优先精确键（zh-CN/de-DE/en-US），否则取 BCP-47 主语言子标签做回退，
//    保证 localizeTag('milk','zh') 也命中「牛奶」。──
const DICT_LANGS: readonly (keyof AllergenDictEntry)[] = ['zh-CN', 'de-DE', 'en-US'];

function resolveDictLang(lang: string): keyof AllergenDictEntry | null {
  const l = (lang ?? '').trim();
  if (!l) return null;
  // 精确命中三键之一（大小写不敏感，如 'ZH-cn'）
  const exact = DICT_LANGS.find((k) => k.toLowerCase() === l.toLowerCase());
  if (exact) return exact;
  // 主语言子标签前缀回退
  const lower = l.toLowerCase();
  if (lower.startsWith('zh')) return 'zh-CN';
  if (lower.startsWith('de')) return 'de-DE';
  if (lower.startsWith('en')) return 'en-US';
  return null;
}

/**
 * 过敏原/痕迹标签本地化纯函数。
 * - 复用 cardHelpers.humanizeTag 的剥语言前缀逻辑（en:milk → milk / fi:Kuoritut soijapavut → Kuoritut soijapavut）。
 * - 查封闭字典（key 为剥前缀并 toLowerCase 的规范英文术语）。
 * - lang 优先精确键，其次按 BCP-47 主语言前缀回退（zh→zh-CN / de→de-DE / en→en-US）。
 * - 命中返回该语言译文；未命中诚实回退「剥前缀原样」，绝不臆造。
 */
export function localizeTag(tag: string, lang: string): string {
  const stripped = tag.replace(/^[a-z]{2}:/i, '').trim();
  const entry = ALLERGEN_DICT[stripped.toLowerCase()];
  if (!entry) return stripped;
  const resolved = resolveDictLang(lang);
  return (resolved && entry[resolved]) || stripped;
}
