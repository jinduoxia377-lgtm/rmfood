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
    dataProvenance: {
      eyebrow: '数据来源',
      title: '权威数据库直连，时点可追溯',
      lead: '核心数据持续从公开权威来源同步，并保留可追溯的同步快照。',
      sources: {
        tcmsp: {
          name: 'TCMSP 中药材数据库',
          desc: '中药材及其成分、靶点的基础数据来源。',
          countLabel: '条记录',
        },
        dfbp: {
          name: 'DFBP 生物活性肽数据库',
          desc: '生物活性肽序列与活性 annotation 的数据来源。',
          countLabel: '条记录',
        },
      },
      labels: {
        lastSync: '最近同步',
        ongoing: '持续更新中',
        snapshot: '可追溯快照',
      },
      scopeNote: '数据持续从权威来源同步，所列时点为最近一次更新，仅供研发参考。',
    },
    graphDepth: {
      eyebrow: '关系深度',
      title: '不止于节点总数，呈现关系类型的构成',
      lead: '在图谱规模之外，进一步拆解协同、拮抗与通路等关系类型的分布。',
      relations: {
        synergy: '协同配伍关系',
        antagonism: '拮抗配伍关系',
        compoundTargetPaths: '化合物-靶点-疾病通路',
        herbInteractions: '药材配伍关系',
        diseases: '覆盖疾病',
        foods: '覆盖食材',
      },
      noData: '关系构成数据暂不可用',
      scopeNote: '此处呈现关系类型构成，区别于节点/边总数；覆盖疾病与通路为数据覆盖范围的中性描述，不含疗效暗示。',
    },
    evidence: {
      eyebrow: '证据分级',
      title: '以证据等级标注每一条记录',
      lead: '对不同确证程度的记录分级呈现，证据不足处如实标注。',
      levels: {
        litConfirmed: {
          label: '文献逐条确证',
          desc: '经逐条文献 DOI 核验的记录。',
        },
        pubmedAudited: {
          label: 'PubMed 审计',
          desc: '经 PubMed 文献库交叉审计的记录。',
        },
        syntheticUnverified: {
          label: '合成未验证',
          desc: '计算预测或合成来源，尚未经实验确证。',
        },
      },
      food: {
        foodDerived: '食源活性肽',
        nonFood: '非食源',
        unresolved: '待归类',
        scopeNote: '食源与非食源按来源属性划分，待归类项如实保留。',
      },
      noData: '暂无数据',
      unitEntries: '条',
      scopeNote: '证据不足处标注为潜力，不向消费者做医疗承诺。',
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
