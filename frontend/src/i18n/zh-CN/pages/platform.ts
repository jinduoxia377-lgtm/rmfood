/**
 * /platform（平台能力）页文案
 *
 * 四幕与 PlatformPage.tsx 的 PLATFORM_ACTS 一一对应；幕标走单字（支/管/擎/界），
 * 与首页幕标（据/术/合）、关于页幕标（起/承/转/展/合）同一套章回语汇。
 * 语气纪律与关于页一致：循证克制，不向消费者做医疗承诺，不编造客户/案例数字。
 */
export default {
  platform: {
    // 首屏：功能页入口，短、明确、不占满视口（区别于关于页的品牌宣言）
    hero: {
      eyebrow: '能力总览',
      title: '四个能力支柱，一条可核链路',
      lead: '从数据基座、研发管线到算法引擎与产品界面——每一层都能在公开预览里操作，数字可追溯、方法可复核。',
    },
    // 章回轨与四幕。marker 是轨上字形，label 是 aria-label 与读屏语义。
    acts: {
      railLabel: '章回导航',
      pillars: { marker: '支', label: '能力支柱' },
      pipeline: { marker: '管', label: '研发管线' },
      engines: { marker: '擎', label: '算法引擎' },
      interface: { marker: '界', label: '产品界面' },
    },
  },
}
