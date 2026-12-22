/**
 * 数据底座 — 数据层
 */
export interface DataSource {
  id: string;
  name: string;
  subtitle: string;
  desc: string;
  stat: string;
  statLabel: string;
  color: string;
  /** P0 对比度修复：文本专用深色（白底 ≥4.5:1） */
  colorText?: string;
  colorLight: string;
  colorBorder: string;
  status: 'online' | 'syncing' | 'update' | 'reference';
  features: string[];
  icon: string;
  links?: { label: string; url: string }[];
}

export const dataSources: DataSource[] = [
  {
    id: 'tcmsp',
    name: 'TCMSP',
    subtitle: '中药材数据库',
    desc: '收录 612 味中药材、13,728 个化学成分、3,339 个靶点，覆盖化学成分、靶点及药理作用，81 个数据库迁移版本持续增强',
    stat: '612',
    statLabel: '中药材',
    color: 'var(--color-primary-600, #059669)',
    colorText: 'var(--color-primary-700, #047857)',
    colorLight: 'var(--color-success-50, #ecfdf5)',
    colorBorder: 'var(--color-success-200, #a7f3d0)',
    status: 'online',
    features: ['化学成分检索', '靶点匹配', '药理作用分析'],
    icon: 'flask-conical',
  },
  {
    id: 'dfbp',
    name: 'DFBP',
    subtitle: '活性肽数据库',
    desc: '系统性收录食源性活性肽序列、理化性质及生物活性数据，PepINVENT 引擎集成',
    // 合规口径：11,660 条 bioactive_peptides 记录（全库口径，与目录区块 283 子集为两个口径），截至 2026-12-01；旧基线 7,660+/8,451 已废弃。
    stat: '11,660',
    statLabel: '条记录',
    color: 'var(--color-secondary-600, #2563eb)',
    colorText: 'var(--color-secondary-700, #1d4ed8)',
    colorLight: 'var(--color-secondary-50, #eff6ff)',
    colorBorder: 'var(--color-secondary-200, #bfdbfe)',
    status: 'online',
    features: ['肽序列预测', 'ADMET 评估', '毒性致敏性分析'],
    icon: 'dna',
  },
  {
    id: 'neo4j',
    name: 'Neo4j 知识图谱',
    subtitle: '药食同源关系网络',
    // 口径：后端 GET /api/v1/databases/sync/stats 的 knowledge_graph.graph_node_count
    // = 1,215 个节点、graph_edge_count = 2,477 条边（图谱实际渲染量）。
    // 不可改用 total_nodes（9,248，含肽/蛋白/食物全量计数）——两个口径不可混用。
    // 旧文案「约 14.7K 实体节点、24 万关联边」与任何现有口径都对不上，已废弃。
    desc: '基于 Cypher 查询的药材–成分–靶点–疾病多维关联图谱，1,215 个实体节点、2,477 条关联边',
    stat: '1,215',
    statLabel: '实体节点',
    color: 'var(--color-accent-600, #7c3aed)',
    colorText: 'var(--color-accent-700, #6d28d9)',
    colorLight: 'var(--color-accent-50, #f5f3ff)',
    colorBorder: 'var(--color-accent-200, #ddd6fe)',
    status: 'online',
    features: ['多维关联查询', 'D3 可视化', '图谱推理'],
    icon: 'network',
  },
  {
    id: 'nfc',
    name: '卫健委目录',
    subtitle: '药食同源法规库',
    desc: '对接卫健委药食同源名单，106 种法定条目，动态同步法规更新',
    stat: '106',
    statLabel: '法定条目',
    color: 'var(--color-secondary-600, #2563eb)',
    colorText: 'var(--color-secondary-700, #1d4ed8)',
    colorLight: 'var(--color-secondary-50, #eff6ff)',
    colorBorder: 'var(--color-secondary-200, #bfdbfe)',
    status: 'syncing',
    features: ['配伍禁忌检测', '过敏原标注', '合规预判'],
    icon: 'shield-check',
    links: [
      { label: '药食同源目录', url: 'https://www.nhc.gov.cn/' },
    ],
  },
  {
    id: 'gb',
    name: '食品安全国标',
    subtitle: 'GB 全量法规',
    desc: '覆盖 GB 2760 / GB 14880 / GB 28050 等核心标准全文检索，1,724 项食品安全国家标准（逐条）',
    stat: '1,724',
    statLabel: '国标条款',
    color: 'var(--color-warning-600, #d97706)',
    colorText: 'var(--color-warning-700, #b45309)',
    colorLight: 'var(--color-warning-50, #fffbeb)',
    colorBorder: 'var(--color-warning-200, #fde68a)',
    status: 'update',
    features: ['全文检索', '条款对照', '版本追溯'],
    icon: 'scale',
    links: [
      { label: 'GB 2760-2024 食品添加剂使用标准', url: 'https://www.neastates.com.cn/upload/2024/06/20/20240620101458_3681.pdf' },
      { label: 'GB 14880-2012 食品营养强化剂使用标准', url: 'https://www.samr.gov.cn/fldy/zt/zlzd/fgzc/202301/P020230112382973826266.pdf' },
      { label: 'GB 28050-2025 预包装食品营养标签通则', url: 'https://www.samr.gov.cn/fldy/zt/zlzd/fgzc/' },
      { label: '卫健委药食同源目录（2024版）', url: 'https://www.nhc.gov.cn/' },
    ],
  },
  {
    id: 'intl',
    name: '国际监管资料',
    subtitle: 'FDA / EFSA / JFSA',
    // 合规口径：只读参考资料索引，当前库内 0 条（未同步），不参与配方合规判定。
    // 不得写成「已认证 / 已注册」或把未接入写成量化资产。
    desc: 'FDA GRAS / EFSA / JFSA 只读资料索引；当前未同步，不参与配方合规判定',
    stat: '0',
    statLabel: '条已接入',
    color: 'var(--color-info-600, var(--color-info-600))',
    colorText: 'var(--color-info-700, #0e7490)',
    colorLight: '#ecfeff',
    colorBorder: '#a5f3fc',
    status: 'reference',
    features: ['FDA GRAS 索引', 'EFSA 意见索引', 'JFSA 评估索引', '研发参考'],
    icon: 'globe',
    links: [
      { label: 'FDA GRAS 列表 (21 CFR)', url: 'https://www.accessdata.fda.gov/scripts/fdcc/index.cfm?set=GrasNotices' },
      { label: 'EFSA 食品成分数据库', url: 'https://www.efsa.europa.eu/en/data' },
      { label: '日本食品安全委员会', url: 'https://www.fsc.go.jp/chinese/index.html' },
      { label: 'Codex 食品添加剂标准', url: 'https://www.fao.org/food-safety/scientific-advice/codex-food-standard/en/' },
    ],
  },
];
