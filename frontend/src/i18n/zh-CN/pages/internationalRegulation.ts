/**
 * 中文「国际监管资料」模块翻译（pages.internationalRegulation）
 *
 * 定位：FDA GRAS / EFSA / JFSA 的**只读参考资料索引**。
 * 所有面向用户的措辞都必须保持诚实：仅作研发参考，不构成境外认证或注册，
 * 不参与配方合规判定。不要把「已接入」写成「已认证 / 已合规」。
 */
export default {
  internationalRegulation: {
    title: '国际监管资料',
    subtitle: '食源活性多肽 · 药食同源 相关国际法规与评估资料的只读索引，按来源编号逐条留存采集信息',
    disclaimer: '资料仅作研发参考，不构成境外认证或注册，不参与配方合规判定',
    refresh: '刷新列表',

    // ── KPI ──
    kpiRecords: '已接入记录数',
    kpiRecordsHint: '库内已同步的参考资料条目',
    kpiSources: '数据源数',
    kpiSourcesHint: 'EU / US / Japan / Codex / EFSA / JFSA',
    kpiLastSync: '最近同步时间',
    kpiLastSyncHint: '以服务端记录时间为准',
    kpiStatus: '当前状态',
    statusHint: '{{ok}} / {{total}} 来源可用',
    neverSynced: '尚未同步',

    // ── 数据源可用性摘要（/sources）──
    statusSummary: {
      ok: '可用',
      degraded: '部分不可用',
      down: '不可用',
      unknown: '未知',
    },

    // ── 筛选与搜索 ──
    topicFilterLabel: '按适用品类筛选',
    allTopics: '全部品类',
    sourceFilterLabel: '按数据源筛选',
    allSources: '全部',
    searchPlaceholder: '搜索物质、标题或来源编号…',
    searchLabel: '搜索国际监管资料',

    // ── 同步（POST /sync，需要登录）──
    syncAction: '同步资料',
    syncing: '同步中…',
    syncRequiresLogin: '同步需要登录，请先登录后再试。',
    syncSuccess: '同步完成，本次写入 {{count}} 条。',
    syncPartial: '部分来源同步失败：{{detail}}',
    syncError: '同步失败，请稍后重试。',

    // ── 列表 ──
    tableAria: '国际监管资料列表',
    resultsCount: '共 {{count}} 条',
    thType: '文档类型',
    thSubstance: '物质',
    thStatus: '监管状态',
    thDecisionDate: '决定日期',
    thSource: '来源',
    openDetail: '查看「{{title}}」详情',
    notProvided: '—',
    loading: '加载中…',
    noMatch: '没有匹配的国际监管资料，试试其他关键词、品类或来源。',

    // ── 加载失败 ──
    loadErrorTitle: '国际监管资料加载失败',
    loadErrorDesc: '无法读取只读资料接口，请稍后重试。',
    retry: '重试',

    // ── 空态（未同步）──
    emptyTitle: '尚未同步任何国际监管资料',
    emptyDesc: '尚未同步任何国际监管资料。运行同步后可查看；当前不参与配方合规判定。',
    emptySyncCta: '同步',
    emptySyncHint: '同步需要登录',

    // ── 详情弹层（来源与采集信息）──
    detail: {
      provenanceTitle: '来源与采集信息',
      summaryTitle: '结论摘要',
      referenceOnly: '本记录仅作研发参考，不构成境外认证或注册，不参与配方合规判定。',
      externalId: '来源编号',
      recordType: '文档类型',
      topic: '适用品类',
      substance: '物质',
      synonyms: '同义词',
      casNumber: 'CAS 号',
      decisionDate: '决定日期',
      sourceUrl: '原文链接',
      openSource: '打开原文',
      retrievalMethod: '采集方式',
      retrievedAt: '采集时间',
      sourceVersion: '来源版本',
      licenseNote: '许可 / 引用备注',
      contentHash: '内容哈希（SHA-256）',
    },

    // ── 分页 ──
    paginationPrev: '上一页',
    paginationNext: '下一页',
    paginationInfo: '第 {{page}} / {{pages}} 页',

    footerNote: '以上资料均来自公开来源，仅供研发参考，不作为合规结论。',

    // ── 枚举标签（来源 / 文档类型 / 采集方式）──
    sources: {
      fda_gras: 'FDA GRAS',
      us_fda: 'US FDA',
      efsa: 'EFSA',
      jfsa: 'JFSA',
      eu: 'EU',
      codex: 'Codex',
      jp_mhlw: 'Japan MHLW',
    },
    topics: {
      peptide: '食源活性多肽',
      homology: '药食同源',
      general: '通用框架',
    },
    recordTypes: {
      gras_notice: 'GRAS 通知',
      efsa_opinion: 'EFSA 评估意见',
      jfsa_risk_assessment: 'JFSA 风险评估',
      regulation_instrument: '法规条文',
    },
    retrievalMethods: {
      live: '实时抓取',
      bundled_snapshot: '内置快照',
      curated_citation: '人工核对引文',
    },
  },
}
