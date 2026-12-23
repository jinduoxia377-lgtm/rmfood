/**
 * 中文通用 UI 文案
 * 键名与 features/i18n 扁平包保持一致，并扩展页面通用操作
 */
export default {
  common: {
    loading: '加载中...',
    graphLoading: '图谱加载中…',
    forceLayoutComputing: '正在计算力导向布局',
    loadingTcmData: '正在加载中药数据…',
    loadingTemplate: '正在加载模板：{{name}}...',
    remainingTime: '预计还需 {{time}}',
    generatingFormula: '正在生成配方...',
    generatingHint: '请稍候，这可能需要几秒钟',
    exportingFile: '正在导出 {{format}} 文件...',
    pleaseWait: '请稍候',
    error: '出错了',
    retry: '重试',
    cancel: '取消',
    confirm: '确认',
    save: '保存',
    delete: '删除',
    edit: '编辑',
    close: '关闭',
    search: '搜索',
    searching: '检索中...',
    loadingMore: '加载更多数据...',
    noData: '暂无数据',
    refresh: '刷新',
    more: '更多',
    back: '返回',
    next: '下一步',
    previous: '上一步',
    submit: '提交',
    success: '操作成功',
    failed: '操作失败',
    warning: '警告',
    info: '提示',

    // 扩展通用操作
    create: '创建',
    export: '导出',
    import: '导入',
    download: '下载',
    upload: '上传',
    reset: '重置',
    actions: '操作',
    view: '查看',
    detail: '详情',
    name: '名称',
    type: '类型',
    status: '状态',
    createdAt: '创建时间',
    updatedAt: '更新时间',
    description: '描述',
    confirmAction: '确认执行',
    cancelAction: '取消',

    // 状态
    statusSuccess: '成功',
    statusError: '错误',
    statusWarning: '警告',
    statusInfo: '信息',
    statusPending: '待处理',
    statusProcessing: '处理中',
    statusCompleted: '已完成',
    statusFailed: '失败',
    statusEnabled: '已启用',
    statusDisabled: '已禁用',
    statusActive: '活跃',
    statusInactive: '未激活',

    // 消息
    msgSaved: '已保存',
    msgDeleted: '已删除',
    msgCreated: '已创建',
    msgUpdated: '已更新',
    msgConfirmDelete: '确定要删除吗？此操作无法撤销。',
    msgNoResults: '未找到结果',
    msgRequiredField: '此字段为必填',
    msgOperationSuccess: '操作成功',
    msgOperationFailed: '操作失败，请重试',

    // 分页
    paginationShowing: '显示 {{from}}-{{to}}，共 {{total}} 条',
    paginationPage: '第 {{current}} 页',
    paginationPerPage: '每页 {{size}} 条',
    paginationFirst: '首页',
    paginationLast: '末页',
    paginationPrev: '上一页',
    paginationNext: '下一页',
    paginationLabel: '分页',
    paginationTotal: '共 {{count}} 条',

    // 业务状态标签（全站通用，对应 STATUS_CONFIG.labels）
    statusLabels: {
      draft: '草稿',
      pending_review: '待审核',
      approved: '已通过',
      rejected: '已驳回',
      archived: '已归档',
      planned: '计划中',
      in_progress: '进行中',
      completed: '已完成',
      failed: '已失败',
      cancelled: '已取消',
      closed: '已关闭',
    },

    // 全局命令面板（Ctrl+K / ⌘K）
    commandPalette: {
      searchPlaceholder: '搜索配方、实验、药材、活性肽...',
      clear: '清除',
      emptyTitle: '输入关键词开始搜索',
      emptySubtitle: '支持搜索配方、实验、中药材、活性肽',
      quickNewFormula: '新建配方',
      quickNewExperiment: '新建实验',
      quickAiAssistant: 'AI 助手',
      quickDatabase: '数据库',
      typeHerb: '药材',
      typeFormula: '配方',
      typeExperiment: '实验',
      typePeptide: '肽',
      searching: '搜索中...',
      noResults: '未找到相关结果',
      noResultsHint: '尝试不同的关键词',
      resultCount: '共 {{count}} 个结果',
      footerSearchHint: '输入关键词搜索',
      navigate: '跳转',
      footerNavigate: '导航',
      footerSelect: '选择',
      footerClose: '关闭',
      statusFoodHomology: '药食同源',
      statusTcm: '中药材',
    },

    // 全站统一页脚（SiteFooter）— 品牌名/全称/邮箱/官网来自 app.config，不做 i18n
    footer: {
      ariaLabel: '页脚 — 品牌信息与导航',
      // 2026-12 a11y 审计：bare 变体（/dashboard 等应用壳）只有品牌/版本/备案/版权四段文本，
      // 没有任何导航列或链接 —— 共用 ariaLabel 的「导航」承诺失实，读屏用户进入
      // contentinfo 地标会预期落空。且原值以「页脚」开头，与地标自身播报
      // （contentinfo/页脚）重复成「页脚，页脚 — …」。故按 variant 拆键：
      // bare 用本键（无前缀、无「导航」），marketing/info 仍用 ariaLabel。
      ariaLabelBare: '品牌与版权信息',
      nav: {
        // 列名「平台」→「产品」：原列名与首项「平台能力」互相复述。
        productTitle: '产品',
        resourcesTitle: '资源',
        companyTitle: '公司',
        // platform/innovation/data 三键已删除 —— 产品列改用顶栏同键
        // pages.home.nav.links.*（平台能力/研发创新/数据资源），避免同路由两名。
        docs: '使用文档',
        api: 'API 参考',
        faqs: '常见问题',
        // /about 是公司简介（含发展里程碑），与 /about-platform 平台介绍区分。
        // 原名「关于我们」在德语下与 /about-platform 的「Über uns」完全同名。
        about: '公司简介',
        careers: '加入我们',
        privacy: '隐私政策',
        terms: '服务条款',
      },
      contact: {
        // 2026-12：contact.title / emailLabel / siteLabel 三个死键已删除 ——
        // 联系列已改为组件内常量 CONTACT_ITEMS（邮箱/官网走锚点，地址走 address 键），
        // 全仓 grep 确认零引用。仅保留 address。
        address: '福建省厦门市湖里区',
      },
      social: {
        // 2026-12：wechat 死键已删除（SOCIAL_LINKS 已只保留 GitHub，
        // 微信入口待公众号/二维码方案确定后再加回）。
        github: 'GitHub',
      },
      certifications: {
        // 2026-12：title 死键已删除（认证带只渲染 4 个 item 的 name/desc + disclaimer）。
        class3: { name: '等保三级设计', desc: '已按网络安全等级保护三级要求开展架构设计与数据治理；未取得第三方认证' },
        iso27001: { name: 'ISO 27001 设计', desc: '已按 ISO 27001 要求开展信息安全管理体系设计；未取得第三方认证' },
        soc2: { name: 'SOC 2 设计', desc: '已按 SOC 2 Type II 要求开展安全与合规治理设计；未取得第三方认证' },
        pipl: { name: 'PIPL 要求遵循', desc: '按《个人信息保护法》要求开展数据治理与合规设计；未取得官方合规认证' },
        disclaimer: '以下为平台按相关标准/法规要求开展的架构设计与数据治理工作，不代表已取得对应第三方认证证书；如取得认证将另行公示。',
      },
      disclaimer: '免责声明：本网站旨在介绍公司的目标和愿景，并为阅览者提供基本的公司信息和研究进展信息，该等信息应仅作参考，不存在任何产品推广意图，也不构成对任何药物或诊疗方式的推广或推荐。本公司将根据实际业务情况，不时地更新本网站，请以最新版本为准。',
      audienceNotice: '本网站的内容仅供全球地区的医疗卫生专业人士参考。',
      copyright: {
        /* 2026-12 i18n 修复：公司法定全称原为 app.config.ts 的中文字面量
           （RHINE_BRAND_CONFIG.fullName），页脚直接渲染，导致 EN/DE 下整行回退中文。
           现收敛到本命名空间，页脚统一走 t()。 */
        companyFullName: '莱茵（厦门）分子生物科技有限公司',
        /* 整行模板。占位符与改造前的中文渲染逐字一致（只有公司名/年份），
           避免修复 i18n 的同时改动视觉文案。 */
        line: '© {{year}} {{company}}',
        /* 带「保留所有权利」的整行：登录 / 找回 / 重置密码页左栏品牌面板使用。
           与 line 分开是为了让页脚保持原文案（页脚历史上不显示该短语），
           同时让 allRightsReserved 这个三语键真正被引用（此前是零引用死键）。 */
        lineWithRights: '© {{year}} {{company}} {{reserved}}',
        allRightsReserved: '保留所有权利',
        businessLicense: '公安备案信息以官网公示为准',
        icpLabel: '公安联网备案',
      },
    },
  },
}