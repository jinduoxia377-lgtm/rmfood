/**
 * 中文「关于平台」页（/about-platform）模块翻译
 *
 * 仅承载 /about-platform 专属键：useCases（适用对象）与 seo（独立 SEO）。
 * 其余 section 复用 pages.home.*（about / pillars / innovation / dataAssets /
 * stories / collaborate），不在此重复定义。
 *
 * 语气纪律：循证克制，辅助研发定位；不向消费者做医疗承诺，不编造客户/案例数字。
 */
export default {
  about: {
    useCases: {
      eyebrow: '为谁服务',
      title: '面向三类研发主体的辅助研发能力',
      items: [
        {
          title: '配方研发机构',
          desc: '从原料筛选到配方优化的全链路设计，提供可量化、可迭代的研发支撑。',
        },
        {
          title: '功能性食品企业',
          desc: '功能性食品产品开发，并辅助整理合规出具所需的技术资料。',
        },
        {
          title: '科研团队',
          desc: '药食同源机理研究，提供数据底座与可解释的配伍分析支撑。',
        },
      ],
    },
    seo: {
      title: '药食同源 配方研发平台 关于 — 莱茵分子 RMFOOD',
      description:
        'RMFOOD 药食同源配方研发平台面向研发机构、功能性食品企业与科研团队，整合中药材、活性肽、' +
        '知识图谱与食品安全国家标准等多源数据，结合多目标优化算法，将传统配伍经验转化为可计算、' +
        '可验证的数字化研发流程，为从配方设计到合规出具的全链路提供数据与算法支撑。',
      keywords:
        '药食同源,配方研发平台,药食同源配方,功能性食品,配方优化,多目标优化,TCMSP,活性肽,知识图谱,合规出具,科研合作,莱茵分子,RMFOOD',
    },
  },
}
