/**
 * 中文「关于平台」页（/about-platform）模块翻译
 *
 * 仅承载 /about-platform 专属键：useCases（适用对象）、platform（交互功能：原料检索 /
 * 链路探索 / 活性排行）与 seo（独立 SEO）。
 * 其余 section 复用 pages.home.*（about / pillars / innovation / dataAssets /
 * stories / collaborate），不在此重复定义。
 *
 * 语气纪律：循证克制，辅助研发定位；不向消费者做医疗承诺，不编造客户/案例数字。
 */
export default {
  about: {
    // 五幕叙事幕引（承转展合；「起」= Hero 自身，不另设幕引）。
    // 与 AboutPlatformPage.tsx 的 Act 分组一一对应；文案走 i18n，三语言同步。
    acts: {
      // 「起」= Hero 自身，页内不设幕引（ActIntro 只渲染承/转/展/合）。
      // 但章回轨需要它：轨是 5 项还是 4 项，决定读者能不能看出「这是第 1/5 幕」。
      origin: {
        marker: '起',
        label: '我们从哪来',
      },
      railLabel: '章回导航',
      trust: {
        marker: '承',
        label: '凭什么可信',
        intro: '先讲我们如何诚实对待证据——分级、溯源、关系构成，逐条可查。',
      },
      method: {
        marker: '转',
        label: '我们怎么做',
        intro: '用网络药理方法，把一味药材的活性成分译成药材—化合物—肽的可计算分子链路。',
      },
      capability: {
        marker: '展',
        label: '看得见的能力',
        intro: '这些能力已在公开预览中可操作——检索、排行、下钻，都是真实数据的代表性切片。',
      },
      audience: {
        marker: '合',
        label: '与谁同行',
        intro: '这套方法服务于三类研发主体——从原料筛选到合规出具，同行者不同，起点各异。',
      },
    },
    // Hero（起幕）首屏行动引导：价值副标 + 主 CTA（滚到检索区）+ 次链接（滚到转幕）+
    // 滚动提示 + 「翻译之线」语义显性化图注。循证克制语气，不向消费者做医疗承诺。
    hero: {
      // 首屏证据条（AboutEvidenceStrip）：三项与「承」幕三处出处一一对应，
      // 点过去即落到讲它的那一节。数字一律由接口给，这里只承载标签与单位。
      evidence: {
        litLabel: '文献逐条确证',
        tcmspLabel: '同步药材',
        dfbpLabel: '肽记录',
        unitEntries: '条',
        unitHerbs: '味',
      },
      valueSubtitle: '输入一味药食同源原料，实时获取其活性化合物、相关肽与证据等级',
      ctaPrimary: '开始检索原料',
      ctaSecondary: '了解方法',
      scrollHint: '向下了解方法',
      figureCaption: '茯苓 · 从《中华本草》字形到可计算的分子图谱',
    },
    // 「展·可计算的能力」章的工具收拢壳：检索常显，排行/肽浏览器默认折叠。
    // 只承载折叠壳的 label 与摘要，工具内部交互文案仍走各自原有键。
    // expand 为差异化价值文案（排行→高活性肽&热度排行；肽浏览器→肽型分面下钻），
    // 收起统一走 collapse；不再共用含糊的「展开查看完整数据」。
    capability: {
      disclosure: {
        expand: '展开查看完整数据',
        collapse: '收起',
        ranking: {
          label: '活性排行',
          summary: '把高活性肽与药食同源原料热度排成可比较的图谱，公开预览 Top 25。',
          expand: '展开 · 高活性肽 & 原料热度排行',
        },
        explorer: {
          label: '活性肽图谱',
          summary: '沿肽型、链长、溯源与活性逐层下钻全库活性肽，默认呈现文献确证条目。',
          expand: '展开 · 肽型分面下钻',
        },
      },
    },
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
      title: '关于平台 · 莱茵分子',
      description:
        'RMFOOD 药食同源配方研发平台面向研发机构、功能性食品企业与科研团队，整合中药材、活性肽、' +
        '知识图谱与食品安全国家标准等多源数据，结合多目标优化算法，将传统配伍经验转化为可计算、' +
        '可验证的数字化研发流程，为从配方设计到合规出具的全链路提供数据与算法支撑。',
      keywords:
        '药食同源,配方研发平台,药食同源配方,功能性食品,配方优化,多目标优化,TCMSP,活性肽,知识图谱,合规出具,科研合作,莱茵分子,RMFOOD',
    },
    platform: {
      search: {
        eyebrow: '典籍与标准',
        title: '检索药食同源原料——从典籍与国家标准出发',
        subtitle: '输入原料名即时检索，快速获取分类、安全等级与关联活性成分等基础信息。',
        placeholder: '搜索药食同源原料，如 枸杞、山药…',
        searchHint: '输入即时检索，回车可精确定位',
        resultsEmpty: '未找到匹配原料',
        viewDetail: '查看详情',
        categoryLabel: '分类',
        foodHomologyBadge: '药食同源',
        safetyLabel: '安全等级',
        relatedPeptides: '关联活性肽',
        peptideTraceability: '文献溯源（DOI）',
        effectsNote: '传统功效描述，辅助研发参考，非医疗承诺。',
        loginForFull: '登录解锁高级筛选、导出与配方集成',
        latinName: '拉丁名',
        englishName: '英文名',
        aliasesLabel: '别名',
        activeIngredientsLabel: '活性成分',
        indicationsLabel: '适应症',
        gbCodeLabel: 'GB 标准',
        effectsLabel: '功效',
      },
      explore: {
        eyebrow: '网络药理 × 分子链路',
        title: '把药材的活性成分，译成可计算的分子链路',
        subtitle: '输入药材查看其化学成分，按常用阈值提示潜在活性成分，辅助确定研究优先级。',
        placeholder: '输入药材名，如 菊花、生姜',
        popularLabel: '热门药材',
        herbNode: '药材',
        compoundNode: '化合物',
        obLabel: '口服生物利用度 OB',
        dlLabel: '类药性 DL',
        mwLabel: '分子量',
        potentialActive: '潜在活性化合物',
        potentialHint: '基于网络药理学常用阈值（OB≥30%、DL≥0.18），仅提示研究优先级，不代表疗效。',
        emptyHint: '未找到该药材，试试热门药材',
        defaultHerbHint: '示例展示 · 茯苓 · 输入其它原料即刻检索',
        compoundsCount: '含 {{count}} 个化合物',
        loginForGraph: '登录查看全谱图谱、中心性与社区分析',
        compoundTotal: '共 {{count}} 个化合物',
        relatedPeptidesTitle: '相关肽',
        matchedPeptides: '匹配相关肽 {{count}} 条',
        peptideActivityLabel: '活性',
        peptideSource: '来源',
        peptideRelevance: '相关性',
        filterLabel: '筛选',
        filterAll: '全部',
        filterPotential: '仅潜在活性',
        sortLabel: '排序',
        sortObDesc: 'OB 降序',
        sortMwDesc: 'MW 降序',
        expandAll: '展开全部',
        collapse: '折叠',
        molIdLabel: '分子 ID',
        caco2Label: 'Caco-2 渗透',
        alogpLabel: 'ALogP',
        bbbLabel: '血脑屏障 BBB',
        haccLabel: '氢键受体',
        hdonLabel: '氢键供体',
      },
      ranking: {
        eyebrow: '可计算的活性强度',
        title: '把活性强度，排成一张可比较的图谱',
        subtitle: '在公开轻量预览中浏览高活性肽与药食同源原料热度，完整排行登录后开放。',
        tabPeptides: '高活性肽',
        tabHerbs: '药食同源热度',
        sequence: '肽序列',
        activityLabel: '活性',
        sourceProtein: '来源蛋白',
        molWeight: '分子量',
        heatScore: '热度',
        rankLabel: '排名',
        inVitroNote: '体外/预测活性，非人体疗效。',
        loginForRanking: '登录查看完整排行与下钻',
        previewTop: '公开预览 Top {{count}}',
        sortLabel: '排序',
        sortRank: '排名',
        sortActivity: '活性值',
        sortMw: '分子量',
        sortHeat: '热度',
        sortOb: 'OB',
        detailHydrolysis: '水解酶',
        detailSeqLength: '序列长度',
        detailMeasureType: '测量类型',
        detailCompoundCount: '化合物数',
        detailTargetCount: '靶点数',
        detailCategory: '分类',
        bringToExplore: '链路探索',
        bringToSearch: '原料检索',
        activityTieNote: '排行按活性值排序，同值并列。',
        obRawNote: 'OB 为数据库原始预测值，可能超理论上限，仅供研究参考。',
      },
    },
    peptideExplorer: {
      eyebrow: '逐层下钻',
      title: '沿肽型、链长与溯源，逐层下钻活性肽图谱',
      subtitle: '按 27 类肽型、链长、溯源与活性逐层下钻全库活性肽，公开轻量预览。',
      typeTree: '肽类型（按家族分层）',
      typeTreeDegraded: '类型统计暂不可用，可用活性类型筛选。',
      activityDegraded: '活性类型列表暂不可用，可继续按其它维度筛选。',
      filter: {
        allTypes: '全部类型',
        all: '全部',
        chainLength: '链长',
        provenance: '溯源',
        kingdom: '来源界',
        activityType: '活性类型',
        activityPlaceholder: '搜索活性类型…',
        clearActivity: '清除活性类型',
        noActivityMatch: '无匹配活性类型',
      },
      provenance: {
        literatureConfirmed: '文献确证',
        syntheticUnverified: '合成未验证',
        all: '全部溯源',
      },
      chain: {
        DI_TRI_PEPTIDE: '二/三肽',
        SHORT_PEPTIDE: '短肽',
        MEDIUM_PEPTIDE: '中肽',
        LONG_PEPTIDE: '长肽',
      },
      sort: {
        label: '排序',
        sequence: '序列',
        molecular_weight: '分子量',
        activity_value: '活性值',
        net_charge: '净电荷',
        hydrophobicity: '疏水性',
        toggleOrder: '切换升/降序',
      },
      col: {
        sequence: '序列',
        source: '来源蛋白',
        activity: '活性',
        mw: '分子量',
        chainLength: '链长',
        traceability: '溯源',
      },
      badge: {
        doi: 'DOI',
        database: '数据库',
        none: '无溯源',
      },
      synthetic: {
        suppressed: '合成未验证·无实测活性值',
      },
      detail: {
        activity: '活性',
        activityTypes: '活性类型',
        mechanism: '作用机理（文献原述）',
        assay: '实验剂量',
        evidence: '证据说明',
        unavailable: '详情暂不可用',
      },
      resultCount: '共 {{count}} 条',
      loading: '加载中',
      empty: '当前筛选无匹配活性肽',
      unavailable: '数据暂不可用，请稍后再试',
      pagination: '分页',
      prevPage: '上一页',
      nextPage: '下一页',
      pageOf: '第 {{page}} / {{total}} 页',
      inVitroNote: '体外/预测活性，非人体疗效；机理与证据为文献原述，辅助研发参考。',
      export: {
        loginHint: '登录后可导出全库活性肽 CSV',
      },
    },
  },
}
