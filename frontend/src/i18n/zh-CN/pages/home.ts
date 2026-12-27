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
        /* 2026-12 导航改版：原「平台能力」「研发创新」两项被两个数据资产入口替代。
           /platform 与 /innovation 两页仍在（页脚「平台」列照旧指向它们）。 */
        peptides: '活性多肽',
        herbs: '药食同源',
        data: '数据资源',
        stories: '精选',
        /* 莱茵新闻：顶栏第 6 项 + 页脚复用同一 key（02-frontend §2.2） */
        news: '莱茵新闻',
        /* 2026-12 顶栏改版把「平台能力」「研发创新」换成了两个数据资产入口，
           这两个 key 顶栏已不用，但 constants/footerNav.ts 的页脚「产品」列
           仍指向 /platform 与 /innovation —— 删掉会让页脚渲染出原始 key。
           它们还被 src/i18n/__tests__/{home,footer}KeyRegistration 断言存在。 */
        platform: '平台能力',
        innovation: '研发创新',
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
      evidence: { mark: '据', label: '凭据' },
      craft: { mark: '术', label: '方法' },
      together: { mark: '合', label: '同行' },
      /* 章节轨的无障碍名。轨是固定侧栏，读屏需要知道「这一串链接是什么」。 */
      railLabel: '章回导航',
      /* 「术」层子锚（章回轨内展开）。轨只有 3 项，而「术」跨 4 节 3019px，
         读者进去后没有任何细分信号 —— 这 4 条补上这一层。
         标签与各节正文标题同源，不另造叫法。 */
      subs: {
        pillars: '四大能力',
        pipeline: '研发链路',
        engines: '算法引擎',
        workbench: '工作台',
      },
    },
    hero: {
      eyebrow: '莱茵分子 · RMFOOD 配方设计平台',
      titleLine1: '以分子之精准',
      titleLine2: '承本草之智慧',
      subtitle:
        '融合传统本草智慧与现代分子科学，以 AI 驱动可量化、可循证的药食同源配方研发——' +
        '服务配方研发机构、功能性食品企业与科研团队。',
      ctaPrimary: '申请准入',
      ctaSecondary: '了解研发体系',
      /* 阶段 2-2：主 CTA 改「申请准入」，直达 /whitelist-apply（GuestGuard 公开路由）。
         改前要 2 跳（首页 → 登录页 → 白名单申请），且首页正文 0 个链接指向申请入口 ——
         最高意图的点击被登录墙挡在中间。
         ⚠️ 不写「约 X 个工作日」：产品未给 SLA，编一个数字比不写更糟。 */
      ctaNote: '平台需白名单准入，提交后由团队审核。',
      /* Hero 右栏图版说明。必须写明「非实际数据」：该 SVG 是抽象示意，
         节点/连线均为固定坐标，与图谱真实规模无关。 */
      motifCaption: '黄芪结构示意 · 实线=组成，虚线=关联；药材—成分—靶点（非实际数据）',
      /* 阶段 2-1：hero 地脚证据条。
         首屏右栏图版下方原有 204px 完全空白（@1440 实测：图版底边 696，hero 底边 900），
         而「承诺—证据—行动」在首屏内走不完 —— 读者只看到宣言，拿不到凭据。
         这里复用数据底座的三项真实口径，不新造数字。
         ⚠️ 数值必须与 dataAssets.items.0/1/2 保持一致，改一处必须改两处。
         ⚠️ note 必须写明「非实时」，否则等于把静态收录数当实时指标宣传。 */
      evidence: {
        label: '数据底座 · 当前快照',
        link: '查看数据底座',
        items: [
          { name: 'TCMSP 中药材', value: '612', unit: '味' },
          { name: 'DFBP 肽记录', value: '11,730', unit: '条' },
          { name: 'Neo4j 知识图谱', value: '1,215', unit: '节点' },
        ],
        note: '以上为数据库收录条目数，非实时指标；KPI 采用接口快照/缓存，DFBP 为肽记录总量（含合成未验证）；口径见「数据底座」一节。',
      },
    /* Hero 图版的栏名与节点编号（HTML 文字，非 SVG 内文字——SVG 里的字不会
       随语言切换，故全部走 HTML 层）。三栏：药材 / 成分 / 靶点。 */
    motifColumns: ['药材', '成分', '靶点'],
    motifNodes: [
      '黄芪',
      '黄芪甲苷', '毛蕊异黄酮', '黄芪多糖', '芒柄花素',
      'NF-κB', 'PI3K/AKT', 'AMPK/mTOR', 'TGF-β/Smad',
    ],
    motifLegend: ['组成', '关联'],
    /* Orbit 14 hero — 已核验案例：黄芪 → 4 化合物（组成）。
       化合物—食源活性多肽关系层等待真实关系数据，不在此放候选边/候选肽键。 */
    case: {
      caption: '黄芪案例 · 4 化合物 + 黄芪多糖 × 牛骨胶原肽；联用协同（文献）· 研究网络示意',
      herbName: '黄芪',
      herbSub: '药材 · 4 化合物',
      compound1: '黄芪甲苷 IV',
      compound2: '毛蕊异黄酮',
      compound3: '芒柄花素',
      compound4: '黄芪甲苷 I',
      apsLabel: '黄芪多糖 (APS)',
      peptideName: '牛骨胶原肽',
      peptideSub: 'BBCP · 食源活性多肽',
      legendComposition: '组成（黄芪 → 化合物 / 多糖）',
      legendSynergy: '联用协同（文献研究）',
      synergyTag: '联用协同 · 文献',
      evidanceLabel: '文献：',
      /* 首屏案例的证据抽屉（Sprint 0）：原来 4 个证据字段只写在 title 属性里，
         只有鼠标悬停能看到，键盘与读屏都拿不到。这里给出可聚焦、可展开的最小版本。 */
      evidenceToggleOpen: '查看证据',
      evidenceToggleClose: '收起证据',
      evidenceTitle: '这条关系凭什么',
      evidenceRelationLabel: '关系类型',
      evidenceRelationValue: '联用协同（combination_synergy）',
      evidenceLevelLabel: '证据等级',
      evidenceLevelValue: '同行评审研究论文 · 摘要级',
      evidenceSourceLabel: '来源',
      evidenceCompoundsLabel: '案例化合物（TCMSP 交叉检索 · OB / DL）',
      evidenceNote:
        '该关系来自文献报道的联用协同，不代表直接结合、功效或治疗结论；' +
        '首页当前仅展示这 1 条已核验关系。',
    },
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
          en: 'Multi-source Knowledge Fusion',
          sub: '多源异构，统一治理',
          desc: '整合中药材、活性肽、知识图谱与国标法规等多源数据资产，夯实研发基础。',
        },
        {
          title: '精准成分核算',
          en: 'Precise Composition Accounting',
          sub: '氮折算，精确计量',
          desc: '营养成分与活性成分理论计算，氮折算系数精确计量，输出可量化配比。',
        },
        {
          title: '多目标优化算法',
          en: 'Multi-objective Optimization',
          sub: '解集取舍，可解释',
          desc: '在配方指标、安全、成本与适口性之间求多目标解集，输出可解释、可迭代的方案。',
        },
        {
          title: '循证研发报告',
          en: 'Evidence-based Reports',
          sub: '方解机理，适配禁忌',
          desc: '君臣佐使方解 + 现代机理阐释 + 适配禁忌，产出可解释的研发报告。',
        },
      ],
    },
    innovation: {
      eyebrow: '研发创新',
      title: '类药物研发路径，驱动配方创新',
      /* 阶段 2-7 / 2-10：导语归位。
         改前 innovation.lead 挂在「算法引擎」节下，内容讲的却是 7 种引擎 + 统一调度器，
         于是 rp（研发链路五环节）一节根本没有导语，ae 一节用着本该属于 rp 的口径；
         而「统一调度器」「君臣佐使」「7 种 / 5 种」在同一屏里各出现三次。
         现在 lead 归 rp（只说链路），enginesLead 归 ae（只说引擎），各自只说自己的事。 */
      lead:
        '从配方设计到学术报告，五个环节共用同一套数据与同一条可追溯链路 —— ' +
        '每一步的产出都是下一步的输入，没有手工转录的断点。',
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
        '基于多源数据与优化算法输出成分构成与配比方案，并给出方解与现代机理阐释。',
        '对照法定配伍禁忌与 1,724 项食品安全国家标准逐条校验，标注风险项。',
        '输出可执行的验证方案与检测指标，衔接实验室实测，结果回填研发记录。',
        '汇总检测数据，生成成分分析证书（COA）所需的量化指标与批次记录。',
        '整理论证链与引用来源，形成可供科研评审与专利撰写的结构化报告。',
      ],
      pipelineStepperAria: '研发链路五环节',
      artifactsEyebrow: '本步产物',
      artifactsInput: '输入',
      artifactsOutput: '产出',
      artifactsForm: '产物形态',
      artifacts: [
        { input: '多源数据资产与优化目标', output: '成分构成与配比候选方案，附方解与现代机理阐释', form: '配方候选方案' },
        { input: '配方候选方案', output: '配伍禁忌与 1,724 项食品安全国标校验的风险清单、调整建议', form: '合规核对记录' },
        { input: '调整后的配方与检测指标', output: '可执行的验证方案；实验室结果回填研发记录', form: '实验验证记录' },
        { input: '检测数据与批次记录', output: '成分分析证书（COA）所需的量化指标', form: 'COA 指标表' },
        { input: '全链路数据、证据链与引用来源', output: '可供科研评审与专利撰写的结构化报告', form: '结构化研发报告' },
      ],
      /* 口径统一（Sprint 0）：第 07 项是调度层，不是第七个引擎。
         原文案「七种优化引擎」与列表末项「统一调度器」自相矛盾；
         导语里的「可复算的调用记录」也没有任何可兑现的公开入口，一并删除。 */
      enginesTitle: '六种优化引擎，由统一调度器自动匹配',
      enginesLead:
        '六种引擎按目标函数竞争择优；第七项是统一调度层，不参与竞争。结果附机理阐释与引用来源。',
      /* 算法引擎节眉标：不与「研发创新」（rp 用）重名，否则两节同名。 */
      enginesEyebrow: '优化引擎',
      /* 调度拓扑图注：与 hero.motifCaption 同一句式 —— 先写「是什么示意」、再写编码、
         最后括号里写明「示意，非实际调用数据」。1→6 而非 1→7：第 07 项就是调度层本身。 */
      enginesFigcaption: '分发结构示意 · 实心=调度层，空心=下游引擎（示意，非实际调用数据）',
      algorithmsHeading: '6 种优化引擎 + 统一调度器',
      algorithms: [
        '遗传算法 GA',
        'NSGA-III 高维多目标',
        '贝叶斯优化',
        'MOEAD+CMA-ES',
        '神经网络架构搜索',
        '混合 MILP',
        '统一调度器 + Bandit',
      ],
      /* Sprint 2：6+1 解释器。展开后只说「这个方法在什么取舍上占优、代价是什么」，
         不写本平台命中率/耗时等无法公开核验的数字，也不暗示哪一个是「默认引擎」。 */
      tradeoffLabel: '取舍：',
      tradeoffs: [
        '解空间不连续、局部最优很多时，全局探索能力强；代价是收敛慢、对参数敏感。',
        '目标有 3 个及以上时给的是前沿解集而不是单一最优解；代价是要人工在解集里取舍。',
        '单次评估很贵（要跑一次模型）时样本效率最高；代价是维度升高后明显退化。',
        '连续变量上收敛稳、解分布均匀；代价是离散决策要先编码成连续量。',
        '用代理模型替代大量试算，能在架构空间里快速筛选；代价是依赖训练预算与数据量。',
        '配比上下限、整数份数这类硬约束能直接写进模型并给出可证最优；代价是规模变大时变慢。',
      ],
      /* 产品图版题注：与 hero.motifCaption 同一套「诚实标注」口径。
         截图里的数值是拍摄时的示例，不是业务指标，必须写明；
         全句只描述「这是什么」，无任何功效/疗效暗示。 */
      plateCaption:
        '产品工作台 · 配方、实验与研发趋势总览（界面截图；数值为示例，非实际业务数据）',
      plateAlt: '工作台界面截图：产品工作台总览界面',
    },
    dataAssets: {
      eyebrow: '数据资产',
      title: '可量化的权威数据底座',
      lead: '多源异构数据统一治理，为配方设计、机理阐释与合规审查提供可追溯的数据支撑。',
      /* 口径分组的三个筛选项（2026-12 增补）。
         条目数不写进文案，由 countOf() 按 STATUTORY_ROWS 现算 ——
         改分组只改那一处，文案不会和实际行数对不上。 */
      groupLabel: '按口径筛选',
      groupAll: '全部',
      groupStatutory: '法定目录与标准',
      groupOwn: '平台自有数据',
      /* 阶段 2-5 / 2-6：可验证性 + 证据分级。
         不在这里硬编码 3,595 / 505 / 7,560 —— 那三个数是 /about-platform 从接口
         实时取的，抄到首页会立刻变成会过期的手抄件。这里只讲**分级原则**
         （原则不漂移），实时数字留给关于页。
         「合成项不参与训练」有代码依据：i18n/pages/peptideCatalog.ts:745。 */
      gradingNote:
        '每条记录按确证程度分级：文献逐条确证 / PubMed 审计 / 合成未验证（合成项不参与训练）。',
      gradingLink: '查看证据分级与口径',
      detailOpen: '口径与快照',
      detailClose: '收起',
      scopeLabel: '口径',
      snapLabel: '快照 / 缓存',
      limitLabel: '边界',
      staticRowSnap: '静态快照：该项未接实时接口',
      officialPlatformCount: '平台已标记 {{count}} 种',
      /* Sprint 1：账本「表格查看」。与卡片视图是同一份数据、同一套口径，
         只是排版不同 —— 表格用于逐行比对，不新增任何数字。 */
      tableToggleOn: '表格查看',
      tableToggleOff: '卡片查看',
      tableCaption: '数据底座账本（表格）',
      tableColItem: '数据项',
      tableColValue: '数值',
      tableColScope: '口径',
      scopes: [
        'TCMSP 中药材记录数（tcm_herbs），按数据库条目口径统计。',
        'DFBP 肽记录总量（bioactive_peptides）；含文献确证、PubMed 审计与合成未验证三类。',
        'Neo4j 图谱渲染口径：节点 {{nodes}}、边 {{edges}}（depth=2）；节点覆盖药材、成分、靶点等。',
        '官方目录口径 106 项（卫健委药食同源目录）；平台已标记 {{count}} 种（TCMHerb.is_food_homology）。',
        '食品安全国家标准条目计数（静态口径）：GB 2760 / 14880 / 28050 等。',
        '只读参考资料索引：食源活性多肽、药食同源、FDA GRAS、EFSA、日本 JFSA 公开资料。',
      ],
      boundaries: [
        '收录量不等于已核验品种或可售原料；数值随 KPI 快照更新，非实时监测。',
        '总量不是“已核验活性肽”；记录构成以证据分级为准，合成未验证不参与训练。',
        '不是全量数据项计数（total_nodes 另计）；关系示意不等于功效或治疗结论。',
        '官方目录数与平台已标记数不是同一口径；平台标记不等于法定状态认定。',
        '标准清单只供合规核对参考，不替代法务或监管认定；版本以标准原文为准。',
        '不参与配方合规判定；资料名称与性质以原始发布机构为准；不表示已对接或认证。',
      ],
      items: [
        {
          label: 'TCMSP 中药材',
          value: '612',
          unit: '味',
          desc: 'TCMSP 数据库收录，性味归经与成分靶点可溯源',
        },
        {
          label: 'DFBP 肽记录',
          value: '11,730',
          unit: '条',
          desc: '食源性肽记录，集成 PepINVENT；含文献确证 / PubMed 审计 / 合成未验证（构成见证据分级）',
        },
        {
          label: 'Neo4j 知识图谱',
          value: '1,215',
          unit: '节点',
          desc: '药材—成分—靶点实体与关联边，配伍机理可探索、可追溯',
        },
        {
          label: '药食同源法定条目（官方目录）',
          value: '106',
          unit: '项',
          desc: '卫健委药食同源目录（官方口径 106 项）',
        },
        {
          label: '食品安全国家标准',
          value: '1,724',
          unit: '项',
          desc: 'GB 2760 / 14880 / 28050 等',
        },
        {
          /* 阶段 2-4（合规审）：原文「国际法规（对接中）/ 3 源 / FDA GRAS · EFSA · JFSA」
             把一个未完成项写成了量化资产，且三处措辞都不成立：
             GRAS 是美国的「安全性备案路径」不是法规，EFSA 是风险评估机构不是法规集，
             JFSA 的性质未经核实。「对接中」+「3 源」并列，读者会读成「已有 3 个法规源」。
             改为「只读参考」+ 不写死条数，并明确「不参与配方合规判定」。
             条数随同步变化，写死 0 会在同步后变成错误信息。 */
          label: '国际监管资料（只读参考）',
          value: '—',
          unit: '',
          desc: '只读参考资料索引：食源活性多肽 · 药食同源 · FDA GRAS · EFSA · 日本 JFSA 公开资料，可在「法规标准 → 国际监管资料」查看；不参与配方合规判定',
        },
      ],
      /* 数据底座图版（结构示意，不编码数量）。
         6 个数单位不一致（味/条/节点/种/项/条），求和得 15,317 不描述任何现实对象，
         故图上唯一的量纲是「项」：1 记号 = 1 项，长度/面积/半径一律不编码数值。
         ⚠️ 这三条字符串是 LANES / PENDING_INDEX 的自然语言镜像：
         改 LANES 必须同步改这里（刻意不用插值，避免与复数后缀纠缠）。 */
      figure: {
        caption: '六项数据分属四个层级。图上一个记号只代表一项，不表示数量大小。',
        aria:
          '结构示意：六项数据分属四个层级，其中一项为只读参考（虚线记号）。' +
          '记号只计项数，不表示数量大小；各数值见下方数据表。',
        lanes: ['数据库收录', '知识图谱', '法定目录与标准', '国际监管资料'],
      },
    },
    /* 系统界面 · 图版组（3 格界面实拍）。
       选题按「判断 → 数据 → 证据」：智能助手 / 配方管理 / 案例库，三者共用同一套外壳，
       所以这一行证明的是「同一套界面」，而不是三张功能拼贴。
       文案只描述界面的构成与用途，不含任何功效暗示；示例数据声明由本节 lead 与 alt 承担。 */
    interface: {
      eyebrow: '系统界面',
      title: '同一套界面，数据与判断都在同一处可查',
      lead: '以下为系统界面实拍。每张图只说明界面的形态与构成，图中数值为示例，非实际业务指标。',
      /* 放大查看（Sprint 1 lightbox）：抽屉里用 HTML 列表讲「这块区域是什么」，
         不做图像热点、不把截图里的示例数字读成业务指标。 */
      zoom: '放大查看',
      dialogClose: '关闭',
      notesLabel: '界面构成',
      notesNav: '左侧导航：同一套功能分区（系统概况 / 配方管理 / 案例库 / 开发工具等），三张图一致。',
      notesBar: '顶部工具条：全局搜索、通知、主题与语言切换、账号菜单。',
      items: [
        {
          name: '智能助手 · 配方对话',
          alt: '智能助手界面截图：左侧系统导航，右侧配方研发对话与输入框；图中数值为示例。',
          desc: '在对话里追问原料、配比与工艺，答复留在同一会话里。',
          body: '主体区：配方研发对话流与输入框；右侧是配方生成计数与开发动态。',
        },
        {
          name: '配方管理 · 成分与版本',
          alt: '配方管理界面截图：左侧系统导航，右侧配方列表与成分数量、版本、状态；图中数值为示例。',
          desc: '按名称与状态检索配方，逐条查看成分、版本与审批进度。',
          body: '主体区：配方列表与筛选条件；每条含成分数量、版本与审批状态。',
        },
        {
          name: '案例库 · 配方参照',
          alt: '案例库界面截图：左侧系统导航，右侧分类筛选、统计卡片与案例卡片网格；图中数值为示例。',
          desc: '浏览既往配方案例，按分类筛选并打开阅读。',
          body: '主体区：分类筛选、统计卡片与案例卡片网格。',
        },
      ],
    },
    news: {
      eyebrow: '动态',
      title: '最新动态',
      lead: '公司进展、产品发布、法规解读与科研合作，每一条都来自编辑部已发布的稿件。',
      viewAll: '查看全部新闻',
      empty: '编辑部正在准备内容，稍后回来看。',
      /* 与 empty 区分：empty = 接口通了但没有稿件；loadError = 接口没通。
         此前两者共用一句「稍后回来看」，把故障说成了「没内容」。 */
      loadError: '动态暂时加载不出来（接口未响应），这不代表没有稿件。',
      retry: '重试',
      readingMinutes: '{{count}} 分钟阅读',
    },
    stories: {
      eyebrow: '精选',
      title: '探索平台核心能力',
      items: [
        {
          tag: '原料研究',
          title: '食源性活性肽原料目录',
          desc: '基于 11,730 条 DFBP 记录，系统梳理活性肽序列与生物活性，为功能原料筛选提供数据支撑。',
        },
        {
          tag: '合规检测',
          title: '配伍禁忌合规检测',
          desc: '依据法定配伍禁忌自动检测，结合过敏原标注与合规预判，前置规避配方风险。',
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
      enterPlatformHint: '已有平台准入？直接进入平台',
      form: {
        note:
          '本平台为配方辅助研发工具。此表单用于科研与产业合作对接，不构成医疗建议渠道，' +
          '也不提供诊断或治疗服务。',
        nameLabel: '姓名',
        namePlaceholder: '您的姓名',
        emailLabel: '电子邮箱',
        emailPlaceholder: 'name@example.com',
        optionalSummary: '补充信息（选填）',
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
        /* 阶段 2-8：去掉「尽快」——含糊的时间承诺比不承诺更糟，
           因为它无法兑现也无法追责。改为陈述机制：走哪个渠道联系。 */
        success: '已收到您的合作意向。我们会通过你留下的邮箱与你联系。',
        errorRateLimited: '提交过于频繁，请稍后再试。',
        errorRateLimitedRetry: '约 {{seconds}} 秒后可重试。',
        errorDuplicate: '您近期已提交过，无需重复提交。',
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
      address: '厦门市湖里区',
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
    kpiSnapshot: {
      server: 'KPI 快照：{{time}} 生成 · 接口缓存约 {{minutes}} 分钟',
      fetched: 'KPI 快照：{{time}} 取数 · 接口缓存约 {{minutes}} 分钟',
      static: '接口暂不可用：当前显示静态快照（非实时）',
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
        '药食同源AI配方研发平台，整合TCMSP、DFBP、知识图谱等权威数据源，内置6种优化引擎与1个统一调度器、5种协同机制。',
      featureList: ['多源知识融合', 'AI智能配方设计', '安全合规检测', '全链路研发支撑', '权威数据资产'],
    },
  },
}
