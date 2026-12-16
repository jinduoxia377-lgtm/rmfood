/**
 * 中文「企业门户首页」模块翻译
 *
 * zh-CN 值 = HomePage.tsx 当前硬编码字符串的逐字保留（保证中文渲染零变化）。
 * key 结构镜像页面分区：nav / hero / about / pillars / innovation /
 * dataAssets / stories / collaborate / footer / brand / seo。
 */
export default {
  home: {
    nav: {
      ariaNav: '主导航',
      ariaBrand: '莱茵分子 — 返回首页',
      links: {
        about: '关于平台',
        platform: '平台能力',
        innovation: '研发创新',
        data: '数据资源',
        stories: '精选',
      },
      promotion: '宣传页',
      enterPlatform: '进入平台',
      menuOpen: '打开菜单',
      menuClose: '关闭菜单',
      language: '切换语言',
    },
    /* 首页 5 张入口卡所在分组的可访问名 + 卡片 CTA。
       分组名必须与顶部导航的「主导航」区分开（曾因两者同名，实测 landmarks 出现
       两个同名地标、读屏无法分辨）；卡片标题本身复用 nav.links.*，故 CTA 不能再
       重复同一个词，改用通用「了解更多」。 */
    overview: {
      title: '平台入口',
      more: '了解更多',
    },
    /* 三层章回（幕标）：据 / 术 / 合。
       选字理由 —— 据=凭据（数据是每条主张的根据）、术=方法（能做什么/怎么做/靠什么引擎）、
       合=同行（刻意与 /about-platform 的收束字同字，同站互文）。
       Hero 与「平台入口」不设幕标：前者之上没有章可开，后者是索引不是章节。 */
    acts: {
      evidence: { mark: '据' },
      craft: { mark: '术' },
      together: { mark: '合' },
    },
    hero: {
      eyebrow: '莱茵分子 · RMFOOD 配方设计平台',
      titleLine1: '以分子之精准',
      titleLine2: '承本草之智慧',
      subtitle:
        '融合传统本草智慧与现代分子科学，以 AI 驱动可量化、可循证的药食同源配方研发——' +
        '服务配方研发机构、功能性食品企业与科研团队。',
      ctaPrimary: '进入平台',
      ctaSecondary: '了解研发体系',
      /* Hero 右栏图版说明。必须写明「非实际数据」：该 SVG 是抽象示意，
         节点/连线均为固定坐标，与图谱真实规模无关。 */
      motifCaption: '黄芪结构示意 · 实线=组成，虚线=关联；药材—成分—靶点（非实际数据）',
    /* Hero 图版的栏名与节点编号（HTML 文字，非 SVG 内文字——SVG 里的字不会
       随语言切换，故全部走 HTML 层）。三栏：药材 / 成分 / 靶点。 */
    motifColumns: ['药材', '成分', '靶点'],
    motifNodes: [
      '黄芪',
      '黄芪甲苷', '毛蕊异黄酮', '黄芪多糖', '芒柄花素',
      'NF-κB', 'PI3K/AKT', 'AMPK/mTOR', 'TGF-β/Smad',
    ],
    motifLegend: ['组成', '关联'],
    },
    about: {
      eyebrow: '关于莱茵分子',
      title: '药食同源功能性食品配方研发平台',
      /* Hero 签名宣言（两行，中间强制换行；第二行落紫色语义） */
      manifestoLine1: '把典籍里的配伍智慧，',
      manifestoLine2: '交给可验证的现代科学',
      lead:
        'RMFOOD 面向配方研发机构、功能性食品企业与科研团队，将传统食疗配伍经验转化为可计算、' +
        '可验证的数字化研发流程。平台整合中药材、活性肽、知识图谱与食品安全国家标准等多源数据资产，' +
        '结合多目标优化算法，为从配方设计到合规出具的全链路研发提供数据与算法支撑，' +
        '助力研发决策更科学、更高效。',
      badges: {
        evidence: '循证研发',
        quantified: '可量化配比',
        compliant: '合规可溯',
      },
    },
    pillars: {
      eyebrow: '平台能力',
      title: '四大能力支柱，支撑全链路研发',
      items: [
        {
          title: '多源知识融合',
          desc: '整合中药材、活性肽、知识图谱与国标法规等多源数据资产，夯实研发基础。',
        },
        {
          title: '精准成分核算',
          desc: '营养成分与活性成分理论计算，氮折算系数精确计量，输出可量化配比。',
        },
        {
          title: '多目标优化算法',
          desc: '7 种算法引擎 + 5 种协同机制，平衡配方指标、安全、成本与适口性。',
        },
        {
          title: '循证研发报告',
          desc: '君臣佐使方解 + 现代机理阐释 + 适配禁忌，产出可解释的研发报告。',
        },
      ],
    },
    innovation: {
      eyebrow: '研发创新',
      title: '类药物研发路径，驱动配方创新',
      lead:
        'RMFOOD 集成 7 种优化算法引擎与 5 种协同作用机制，通过统一调度器智能匹配最优求解策略，' +
        '将传统「君臣佐使」配伍思想与现代网络药理学预测相结合，输出可解释、可迭代的配方方案。',
      pipeline: {
        design: '配方设计',
        safety: '安全合规',
        validation: '实验验证',
        coa: 'COA 出具',
        report: '学术报告',
      },
      /* 研发链路五环节的一句话说明（pipeline 只存环节名，此前没有描述）。
         合规口径：只描述流程与产出物，不含任何功效/疗效宣称。 */
      pipelineDesc: [
        '基于多源数据与优化算法输出成分构成与配比方案，附君臣佐使方解与现代机理阐释。',
        '对照 106 条法定配伍禁忌与 1,724 项食品安全国家标准逐条校验，标注风险项。',
        '输出可执行的验证方案与检测指标，衔接实验室实测，结果回填研发记录。',
        '汇总检测数据，生成成分分析证书（COA）所需的量化指标与批次记录。',
        '整理论证链与引用来源，形成可供科研评审与专利撰写的结构化报告。',
      ],
      enginesTitle: '七种优化引擎，由统一调度器自动匹配',
      /* 算法引擎节眉标：不与「研发创新」（rp 用）重名，否则两节同名。 */
      enginesEyebrow: '优化引擎',
      /* 调度拓扑图注：与 hero.motifCaption 同一句式 —— 先写「是什么示意」、再写编码、
         最后括号里写明「示意，非实际调用数据」。1→6 而非 1→7：第 07 项就是调度层本身。 */
      enginesFigcaption: '分发结构示意 · 实心=调度层，空心=下游引擎（示意，非实际调用数据）',
      algorithmsHeading: '7 种优化算法引擎',
      algorithms: [
        '遗传算法 GA',
        'NSGA-III 高维多目标',
        '贝叶斯优化',
        'MOEAD+CMA-ES',
        '神经网络架构搜索',
        '混合 MILP',
        '统一调度器 + Bandit',
      ],
      /* 产品图版题注：与 hero.motifCaption 同一套「诚实标注」口径。
         截图里的数值是拍摄时的示例，不是业务指标，必须写明；
         全句只描述「这是什么」，无任何功效/疗效暗示。 */
      plateCaption:
        '产品工作台 · 配方、实验与研发趋势三栏总览（界面截图；数值为示例，非实际业务数据）',
      plateAlt: '工作台界面截图：左侧配方总数，中间研发趋势折线，右侧进行中实验',
    },
    dataAssets: {
      eyebrow: '数据资产',
      title: '可量化的权威数据底座',
      lead: '多源异构数据统一治理，为配方设计、机理阐释与合规审查提供可追溯的数据支撑。',
      items: [
        {
          label: 'TCMSP 中药材',
          value: '612',
          unit: '味',
          desc: 'TCMSP 数据库收录，性味归经与成分靶点可溯源',
        },
        {
          label: 'DFBP 活性肽记录',
          value: '11,660',
          unit: '条',
          desc: '食源性活性肽，集成 PepINVENT',
        },
        {
          label: 'Neo4j 知识图谱',
          value: '1,215',
          unit: '节点',
          desc: '药材—成分—靶点实体与关联边，配伍机理可探索、可追溯',
        },
        {
          label: '药食同源法定条目',
          value: '106',
          unit: '种',
          desc: '卫健委药食同源目录',
        },
        {
          label: '食品安全国家标准',
          value: '1,724',
          unit: '项',
          desc: 'GB 2760 / 14880 / 28050 等',
        },
        {
          label: '国际法规（对接中）',
          value: '3',
          unit: '源',
          desc: 'FDA GRAS · EFSA · JFSA',
        },
      ],
      /* 数据底座图版（结构示意，不编码数量）。
         6 个数单位互异（味/条/节点/种/项/源），求和得 15,320 不描述任何现实对象，
         故图上唯一的量纲是「项」：1 记号 = 1 项，长度/面积/半径一律不编码数值。
         ⚠️ 这三条字符串是 LANES / PENDING_INDEX 的自然语言镜像：
         改 LANES 必须同步改这里（刻意不用插值，避免与复数后缀纠缠）。 */
      figure: {
        caption: '六项数据分属四个层级。图上一个记号只代表一项，不表示数量大小。',
        aria:
          '结构示意：六项数据分属四个层级，其中一项为对接中（虚线记号）。' +
          '记号只计项数，不表示数量大小；各数值见下方数据表。',
        lanes: ['数据库收录', '知识图谱', '法定目录与标准', '国际法规'],
      },
    },
    /* 系统界面 · 图版组（3 格界面实拍）。
       文案只描述界面的构成与用途，不含任何功效暗示；截图数值一律标注为示例。 */
    interface: {
      eyebrow: '系统界面',
      title: '同一套界面，数据与判断都在同一处可查',
      lead: '以下为系统界面实拍。每张图只说明界面的形态与构成，图中数值为示例，非实际业务指标。',
      items: [
        {
          name: '登录 · 统一身份入口',
          alt: '登录界面截图',
          desc: '身份、组织与个人设置在同一处进入。',
        },
        {
          name: '设置 · 界面与可访问性',
          alt: '设置界面截图：界面与可访问性选项',
          desc: '字号、对比与阅读模式集中在同一屏可调。',
        },
        {
          name: '设置 · 主题与显示',
          alt: '设置界面截图：主题与显示选项',
          desc: '主题、字号与对比集中在此调整，切换即时生效。',
        },
      ],
    },
    stories: {
      eyebrow: '精选',
      title: '探索平台核心能力',
      items: [
        {
          tag: '原料研究',
          title: '食源性活性肽原料目录',
          desc: '基于 11,660 条 DFBP 记录，系统梳理活性肽序列与生物活性，为功能原料筛选提供数据支撑。',
        },
        {
          tag: '合规检测',
          title: '配伍禁忌合规检测',
          desc: '依据 106 条法定配伍禁忌自动检测，结合过敏原标注与合规预判，前置规避配方风险。',
        },
        {
          tag: '知识图谱',
          title: '药材–成分–靶点知识图谱',
          desc: '以 Neo4j 图谱可视化呈现药材—成分—靶点实体与关联边，让配伍机理可探索、可追溯。',
        },
      ],
      empty: '精选案例内容筹备中',
    },
    collaborate: {
      // CTA 专属 eyebrow：合作号召向，不复用 About 区的 about.eyebrow（「关于莱茵分子」）。
      ctaEyebrow: '携手合作 · 合作研发',
      title: '携手推进药食同源配方研发',
      paragraph:
        '我们诚邀配方研发机构、功能性食品企业与科研团队，基于 RMFOOD 平台的数据资产与算法能力' +
        '开展联合研发与科研合作，共同推动功能性食品的科学化与标准化。',
      enterPlatform: '进入平台',
      form: {
        note:
          '本平台为配方辅助研发工具。此表单用于科研与产业合作对接，不构成医疗建议渠道，' +
          '也不提供诊断或治疗服务。',
        nameLabel: '姓名',
        namePlaceholder: '您的姓名',
        emailLabel: '电子邮箱',
        emailPlaceholder: 'name@example.com',
        orgLabel: '机构 / 企业（选填）',
        orgPlaceholder: '所在机构或企业名称',
        phoneLabel: '联系电话（选填）',
        phonePlaceholder: '+86 …',
        inquiryTypeLabel: '合作类型',
        inquiryTypeOptions: {
          research: '科研合作',
          partnership: '产业合作',
          data: '数据合作',
          other: '其他',
        },
        messageLabel: '合作意向说明',
        messagePlaceholder: '请简要说明您的合作意向、研究方向或需求…',
        consent: '我同意贵方就本次合作意向与我联系。',
        submit: '提交合作意向',
        submitting: '提交中…',
        success: '已收到您的合作意向，我们将尽快与您联系。',
        errorRateLimited: '提交过于频繁，请稍后再试。',
        errorRateLimitedRetry: '约 {{seconds}} 秒后可重试。',
        errorDuplicate: '您近期已提交过，我们会尽快处理。',
        errorGeneric: '提交失败，请稍后重试，或通过下方邮箱与我们联系。',
        secondaryEmail: '也可直接邮件联系：',
        validation: {
          nameRequired: '请填写姓名。',
          emailRequired: '请填写电子邮箱。',
          emailInvalid: '请填写有效的电子邮箱地址。',
          messageRequired: '请填写合作意向说明。',
          consentRequired: '请勾选同意以继续。',
        },
      },
    },
    footer: {
      ariaFooter: '页脚',
      contactTitle: '联系',
      address: '厦门市思明区',
      disclaimer:
        '本平台为配方辅助研发工具，相关内容仅供科研与研发参考，不替代专业医疗建议。',
      columns: {
        platform: {
          title: '平台',
          links: {
            platform: '平台能力',
            innovation: '研发创新',
            data: '数据资源',
            landing: '宣传页',
          },
        },
        resources: {
          title: '资源',
          links: {
            docs: '使用文档',
            api: 'API 参考',
            faqs: '常见问题',
          },
        },
        company: {
          title: '公司',
          links: {
            about: '关于莱茵分子',
            careers: '加入我们',
            privacy: '隐私政策',
            terms: '服务条款',
          },
        },
      },
    },
    brand: {
      name: '莱茵分子',
      slogan: '药食同源功能性食品，专业配方研发平台',
      copyrightYear: '{{year}} 莱茵（厦门）分子生物科技有限公司 所有权利保留',
    },
    skipLink: '跳到主要内容',
    seo: {
      title: '莱茵分子 — 药食同源 AI 配方研发平台',
      description:
        '莱茵分子 RMFOOD 配方设计平台，融合传统中医药食同源智慧与现代分子生物学数据库及优化算法，' +
        '辅助科研机构与企业实现科学、精准、可量化、个性化的功能性食品配方研发。',
      keywords:
        '莱茵分子,RMFOOD,药食同源,AI配方研发,功能性食品,TCMSP,活性肽,知识图谱,配方优化,合规检测,科研合作',
      author: '莱茵分子研发团队',
      siteName: '莱茵分子',
      ogImageAlt: '莱茵分子 药食同源 AI 配方研发平台',
      orgDescription:
        '莱茵分子是一家专注于药食同源AI配方研发平台的技术公司，整合传统中医智慧与现代分子生物学数据库。',
      websiteDescription: '药食同源 AI 配方研发平台',
      appName: '莱茵分子 AI 配方研发平台',
      appDescription:
        '药食同源AI配方研发平台，整合TCMSP、DFBP、知识图谱等权威数据源，内置7种优化算法和5种协同机制，统一调度器。',
      featureList: ['多源知识融合', 'AI智能配方设计', '安全合规检测', '全链路研发支撑', '权威数据资产'],
    },
  },
}
