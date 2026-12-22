/**
 * 数据库检索 API
 * 直接调用后端真实数据，错误时抛出而非返回 mock 数据
 */
import api from './client'
import type { TCMHerb, SymMapHerb, BioactivePeptide, KnowledgeNode, PaginatedResponse } from '@/types'

/** 从 Content-Disposition 头解析 filename（支持 filename*=UTF-8''… 与普通 filename="…"）。 */
function filenameFromContentDisposition(cd: unknown): string | undefined {
  if (typeof cd !== 'string') return undefined
  const m = cd.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i)
  return m ? decodeURIComponent(m[1]) : undefined
}

export const databaseApi = {
  /** TCMSP 中药材检索 */
  searchHerbs: (params: {
    keyword?: string
    category?: string
    food_homology_only?: boolean
    page?: number
    page_size?: number
  }) => api.get<PaginatedResponse<TCMHerb>>('/databases/herbs', { params }).then((r) => r.data),

  /** 中药材详情 */
  getHerb: (id: number) => api.get<TCMHerb>(`/databases/herbs/${id}`).then((r) => r.data),

  /** 药材分类列表 */
  getCategories: () =>
    api.get<{ categories: { category: string; count: number; food_homology_count: number }[]; total_food_homology: number }>('/databases/herbs/categories').then((r) => r.data),

  /** 药食同源药材列表 */
  getFoodHomologyHerbs: (params: { keyword?: string; page?: number; page_size?: number }) =>
    api.get<PaginatedResponse<TCMHerb>>('/databases/herbs/food-homology', { params }).then((r) => r.data),

  /** 药食同源查询 */
  checkFoodHomology: (herbName: string) =>
    api.get('/databases/herbs/food-homology/check', { params: { herb_name: herbName } }).then((r) => r.data),

  /** ════════════════════════════════════════════
   * TCMSP 化合物 / 靶点 / 疾病 检索
   * ════════════════════════════════════════════ */

  /** 化合物检索 */
  searchCompounds: (params: {
    keyword?: string; min_ob?: number; max_ob?: number; min_dl?: number;
    page?: number; page_size?: number;
  }) => api.get<any>('/databases/compounds', { params }).then((r) => r.data),

  /** 化合物统计 */
  getCompoundStats: () => api.get<any>('/databases/compounds/stats').then((r) => r.data),

  /** 化合物详情 */
  getCompoundDetail: (id: number) => api.get<any>(`/databases/compounds/${id}`).then((r) => r.data),

  /** 靶点检索 */
  searchTargets: (params: { keyword?: string; page?: number; page_size?: number }) =>
    api.get<any>('/databases/targets', { params }).then((r) => r.data),

  /** 靶点统计 */
  getTargetStats: () => api.get<any>('/databases/targets/stats').then((r) => r.data),

  /** 疾病检索 */
  searchDiseases: (params: { keyword?: string; page?: number; page_size?: number }) =>
    api.get<any>('/databases/diseases', { params }).then((r) => r.data),

  /** 疾病统计 */
  getDiseaseStats: () => api.get<any>('/databases/diseases/stats').then((r) => r.data),

  /** SymMap 中药材检索 */
  searchSymmapHerbs: (params: {
    keyword?: string
    page?: number
    page_size?: number
  }) => api.get<PaginatedResponse<SymMapHerb>>('/databases/herbs/symmap', { params }).then((r) => r.data),

  /** DFBP 活性肽检索（支持 provenance 溯源过滤 / 按食品原料查肽） */
  searchPeptides: (params: {
    keyword?: string
    activity_type?: string
    page?: number
    page_size?: number
    /** 'literature_confirmed' 只返回真食源肽（逐条 PMID/DOI 溯源）；默认 all 向后兼容 */
    provenance?: string
    /** 按食品原料 ID 查其关联肽 */
    food_material_id?: number
    /** 按载体/来源蛋白精确过滤（品类筛选；值用 DB 真实 source_protein 全称） */
    source_protein?: string
    /**
     * 按多肽类型精确过滤（受控词表 code，真实取值如 'COL' 胶原蛋白肽 / 'SOY' 大豆肽 /
     * 'MILK-CAS' 酪蛋白肽；传 '__unclassified__' 定位未分类确证肽 → 后端 IS NULL。见 §5.6）
     */
    peptide_type?: string
    /**
     * 按肽链长度分级过滤（后端派生字段，四选一）：
     * 'DI_TRI_PEPTIDE' 二三肽 | 'SHORT_PEPTIDE' 短肽 | 'MEDIUM_PEPTIDE' 中肽 | 'LONG_PEPTIDE' 长肽。
     * 非法值后端返回 400。
     */
    chain_length_class?: string
    /**
     * 按 D7 受控功能码过滤（受控词表 dimension=activity_type，如
     * 'ACE-INH' | 'ANTIOX' | 'DPP4-INH' | 'ANTI-INFLAM'）；非法值后端返回 400。
     */
    function_type?: string
    /**
     * 按 D2 来源界过滤（受控词表 dimension=origin_kingdom）：
     * 'ANIMALIA' 动物界 | 'PLANTAE' 植物界 | 'FUNGI' 真菌界 |
     * 'BACTERIA' 细菌域（含蓝细菌）| 'VIRUS' 病毒；非法值后端返回 400。
     */
    origin_kingdom?: string
    /**
     * 按 P0 度量类型过滤（受控词表 peptide_measure_types，如
     * 'IC50' | 'EC50' | 'MIC' | 'UNSPECIFIED'）；非法值后端返回 400。
     */
    measure_type?: string
    /**
     * 按 P0 效价方向过滤：'LOWER_IS_STRONGER' | 'HIGHER_IS_STRONGER' |
     * 'UNSPECIFIED'。用于只看方向已知、活性值可横向比较的肽；非法值后端返回 400。
     */
    potency_direction?: string
    /**
     * 按机理证据等级过滤（三档受控码）：'LIT_MECHANISM' 机理已有文献记载 |
     * 'FUNCTION_ONLY' 仅确认功能类别(机理待验证) | 'UNKNOWN' 功能与机理均未记录；
     * 非法值后端返回 400。
     */
    mechanism_evidence_level?: string
    // ── 理化属性范围过滤（8 个可选范围参数，全部可选；不传=不过滤，向后兼容）──
    // 后端校验 min>max 返回 400；NULL 值行在范围过滤下自然排除。
    // 数值含义与实测范围见 PeptidesTab「理化属性」筛选区 placeholder。
    /** 分子量下限（Da，>=0；MW 实测范围 132~5025） */
    min_molecular_weight?: number
    /** 分子量上限（Da，>=0） */
    max_molecular_weight?: number
    /** 净电荷下限（可负；实测范围 -6.2~8.0） */
    min_net_charge?: number
    /** 净电荷上限（可负） */
    max_net_charge?: number
    /** 等电点 pI 下限（0~14；实测范围 2.66~13.18） */
    min_isoelectric_point?: number
    /** 等电点 pI 上限（0~14） */
    max_isoelectric_point?: number
    /** 疏水性下限（Kyte-Doolittle 标度，可负；实测范围 -4.5~4.5） */
    min_hydrophobicity?: number
    /** 疏水性上限（Kyte-Doolittle 标度，可负） */
    max_hydrophobicity?: number
    /** 残基数下限（对应 length 列，>=1；如 5）；与 max_length 组成范围；NULL 残基数行不落入 */
    min_length?: number
    /** 残基数上限（对应 length 列，>=1；如 30） */
    max_length?: number
    /**
     * 排序字段（服务端全库排序，非当前页）：sequence | activity_type | molecular_weight |
     * net_charge | isoelectric_point | hydrophobicity | activity_value。
     * 前 6 个走服务端方向排序（理化列 NULL 恒排最后）；activity_value 走效力归一化特殊排序
     * （方向由 potency_direction 决定，order 参数不作用）。
     */
    sort?: string
    /**
     * 排序方向：'asc' | 'desc'（默认 asc；非法值后端返回 400）。
     * 仅对 sequence/activity_type/molecular_weight/net_charge/isoelectric_point/hydrophobicity 生效；
     * activity_value 排序方向由 potency_direction 决定，order 不作用。
     */
    order?: string
  }) => api.get<PaginatedResponse<BioactivePeptide>>('/databases/peptides', { params }).then((r) => r.data),

  /**
   * 按当前筛选导出全库 CSV（GET /databases/peptides/export，无分页）。
   *
   * P0 收口（2026-12）：
   *   - **必须登录**：后端改用严格依赖 `require_user`，匿名请求返回 401（不再是 200）；
   *     本页虽在受保护路由内，仍要保证走本 axios 实例，否则裸 <a href> 直链会丢 Cookie → 401。
   *   - **列数 22 → 21**：已移除「水解酶」列（酶种属企业机密，任何身份都不导出）。
   *
   * 后端返回 text/csv（UTF-8 BOM + Content-Disposition attachment）。
   * 必须走本 axios 实例（withCredentials + HttpOnly Cookie 自动带 token）。
   * 故用 responseType:'blob' 拿二进制，再由调用方 URL.createObjectURL 触发下载。
   *
   * 参数与 searchPeptides 的筛选子集一致（去掉 page/page_size，加 sort/order）。
   * 理化/类型/来源/效价等全部筛选都会生效，导出的是**全库匹配行**而非当前页 20 行。
   */
  exportPeptidesCsv: (params: {
    keyword?: string
    activity_type?: string
    source_protein?: string
    peptide_type?: string
    provenance?: string
    chain_length_class?: string
    function_type?: string
    origin_kingdom?: string
    measure_type?: string
    potency_direction?: string
    /** 机理证据等级：'LIT_MECHANISM' | 'FUNCTION_ONLY' | 'UNKNOWN'；非法值后端返回 400 */
    mechanism_evidence_level?: string
    food_material_id?: number
    min_molecular_weight?: number
    max_molecular_weight?: number
    min_net_charge?: number
    max_net_charge?: number
    min_isoelectric_point?: number
    max_isoelectric_point?: number
    min_hydrophobicity?: number
    max_hydrophobicity?: number
    /** 残基数下限（对应 length 列，>=1）；与 max_length 组成范围 */
    min_length?: number
    /** 残基数上限（对应 length 列，>=1） */
    max_length?: number
    sort?: string
    order?: string
  }) =>
    api
      .get<Blob>('/databases/peptides/export', { params, responseType: 'blob' })
      .then((r) => ({
        blob: r.data,
        // 后端 Content-Disposition: attachment; filename="peptides_export_YYYY-MM-DD.csv"
        filename: filenameFromContentDisposition(r.headers?.['content-disposition']),
      })),

  /** 活性肽详情 */
  getPeptide: (id: number) => api.get<BioactivePeptide>(`/databases/peptides/${id}`).then((r) => r.data),

  /** 活性肽类型列表 */
  getActivityTypes: () =>
    api.get<{ activity_types: { type_en: string; type_cn: string; count: number }[] }>('/databases/peptides/activity-types').then((r) => r.data),

  /**
   * 多肽类型受控词表列表（类型下拉数据源，见 §5.6）。
   * 每类型带 count = 该类型下 literature_confirmed 确证肂数（如 COL=63）；
   * 列表末尾追加 code='__unclassified__' 哨兵项（未分类确证肽）；
   * 顶层 unclassified_count = 未分类确证肂数。
   */
  getPeptideTypes: () =>
    api.get<{ peptide_types: { code: string; name_cn: string; name_en?: string; sort_order: number; count: number }[]; unclassified_count: number }>('/databases/peptides/types').then((r) => r.data),

  /**
   * 多肽类型统计（全表 count_all 双口径 + 食源三态分区，类型下拉数据源）。
   *
   * 与旧 getPeptideTypes()（count = literature_confirmed 窄口径）的关键差异：
   * - count_all 统计该类型**全表**行数（含 synthetic_unverified / 未溯源），下拉判空与显示以此为准，
   *   消除「lit=0 但全表有数据 → 旧 UI 置灰『暂无数据』却仍可 ?peptide_type 过滤」的不一致；
   * - is_food_derived 三态：true=食源蛋白 / false=非食源·合成 / null=来源不可判定（诚实，不强行归边），
   *   下拉据此分区（界面驱动，绝不写死 code）。
   * unclassified 为独立字段（peptide_type_code IS NULL），不在 peptide_types 列表内，需要时单独拼。
   * 保留 getPeptideTypes() 不删（其它调用点可能仍在用）。
   */
  getPeptideTypeStats: () =>
    api.get<PeptideTypeStatsResponse>('/databases/peptides/type-stats').then((r) => r.data),

  /** 知识图谱搜索 */
  searchKnowledge: (params: { keyword: string; node_type?: string; limit?: number }) =>
    api.get<{ items: KnowledgeNode[]; total: number }>('/databases/knowledge-graph/search', { params }).then((r) => r.data),

  /** 节点关系网络 */
  getNodeRelations: (params: { node_label: string; depth?: number }) =>
    api.get<{ center_node: string; nodes: any[]; edges: any[]; stats: { nodes: number; edges: number; type_breakdown?: Record<string, number> }; mode?: string }>('/databases/knowledge-graph/relations', { params }).then((r) => r.data),

  /** 全量知识图谱 */
  getFullGraph: (depth = 1) =>
    api.get('/databases/knowledge-graph/relations', { params: { node_label: '__full__', depth } }).then((r) => r.data),

  /** 药材-化合物-靶点路径 */
  getHerbCompoundTargets: (herbName: string) =>
    api.get('/databases/knowledge-graph/herb-path', { params: { herb_name: herbName } }).then((r) => r.data),

  /** 药材配伍网络 */
  getHerbInteractions: (herbs: string[]) =>
    api.get('/databases/knowledge-graph/interactions', { params: { herbs: herbs.join(',') } }).then((r) => r.data),

  /** 知识图谱统计 */
  getGraphStats: () =>
    api.get('/databases/knowledge-graph/stats').then((r) => r.data),

  /** 路径发现（两节点间最短路径） */
  findPath: (source: string, target: string, maxDepth?: number) =>
    api.get('/databases/knowledge-graph/path', { params: { source, target, max_depth: maxDepth ?? 5 } }).then((r) => r.data),

  /** 子图提取 */
  findSubgraph: (center: string, radius?: number) =>
    api.get('/databases/knowledge-graph/subgraph', { params: { center, radius: radius ?? 2 } }).then((r) => r.data),

  // ═══════════════════════════════════════════
  // v9.0: 知识图谱高级分析 API
  // ═══════════════════════════════════════════

  /** 图谱构建 — 从TCMSP数据重建知识图谱 */
  buildKnowledgeGraph: (rebuild = false) =>
    api.post<{ status: string; nodes_created: number; edges_created: number; nodes_updated: number; duration_ms: number }>('/databases/knowledge-graph/build', { rebuild }).then((r) => r.data),

  /** 中心性分析 — PageRank / Betweenness / Closeness */
  getCentrality: (mode: 'pageRank' | 'betweenness' | 'closeness' = 'pageRank', limit = 20) =>
    api.get('/databases/knowledge-graph/analytics/centrality', { params: { mode, limit } }).then((r) => r.data),

  /** 介数中心性(异步) — 提交任务返回 task_id（B表全谱 ~161s，同步会超时） */
  submitBetweennessAsync: (limit = 20) =>
    api.post<{ success: boolean; cached: boolean; task_id: string | null; status: string; result?: any }>('/databases/knowledge-graph/analytics/betweenness/async', null, { params: { limit } }).then((r) => r.data),

  /** 轮询异步任务状态/结果（复用 /core/tasks） */
  getTaskResult: (taskId: string) =>
    api.get<{ success: boolean; data: { task_id: string; status: string; result?: any; error?: string; processing_time_ms?: number } }>(`/core/tasks/${taskId}`).then((r) => r.data),

  /** Louvain社区检测(异步) — 提交任务返回 task_id */
  submitCommunitiesAsync: (limitPerCommunity = 10) =>
    api.post<{ success: boolean; cached: boolean; task_id: string | null; status: string; result?: any }>('/databases/knowledge-graph/analytics/communities/async', null, { params: { limit_per_community: limitPerCommunity } }).then((r) => r.data),

  /** K-Core分解(异步) — 提交任务返回 task_id */
  submitKCoreAsync: () =>
    api.post<{ success: boolean; cached: boolean; task_id: string | null; status: string; result?: any }>('/databases/knowledge-graph/analytics/kcore/async').then((r) => r.data),

  /** Louvain社区检测 */
  getCommunities: () =>
    api.get('/databases/knowledge-graph/analytics/communities').then((r) => r.data),

  /** K-Core分解 */
  getKCore: (k = 2) =>
    api.get('/databases/knowledge-graph/analytics/kcore', { params: { k } }).then((r) => r.data),

  /** 相似药材推荐 */
  recommendHerbs: (herbName: string, topN = 10) =>
    api.get(`/databases/knowledge-graph/recommend/herb/${encodeURIComponent(herbName)}`, { params: { top_n: topN } }).then((r) => r.data),

  /** 通用相似节点推荐 */
  recommendSimilar: (nodeType: string, nodeLabel: string, topN = 10) =>
    api.get(`/databases/knowledge-graph/recommend/similar/${nodeType}/${encodeURIComponent(nodeLabel)}`, { params: { top_n: topN } }).then((r) => r.data),

  /** 关键桥梁节点识别 */
  getBridges: () =>
    api.get('/databases/knowledge-graph/bridges').then((r) => r.data),

  /** 跨数据源统一搜索 */
  unifiedSearch: (params: { keyword: string; sources?: string; limit?: number }) =>
    api.get('/databases/unified-search', { params }).then((r) => r.data),

  /** 同步 TCMSP 药材 */
  syncHerbs: () =>
    api.post<{ status: string; inserted: number; updated: number; total_kb: number }>('/databases/sync/herbs').then((r) => r.data),

  /** 同步 DFBP 肽 */
  syncPeptides: () =>
    api.post<{ status: string; inserted: number; updated: number; total_kb: number }>('/databases/sync/peptides').then((r) => r.data),

  /** 同步状态统计 */
  getSyncStats: () =>
    api.get('/databases/sync/stats').then((r) => r.data),

  /** 数据快照 */
  listSnapshots: () =>
    api.get<{ snapshots: { snapshot_id: string; source_db: string; total_records: number; is_active: boolean; created_at: string; metadata?: any }[] }>('/databases/snapshots').then((r) => r.data),

  // ═══════════════════════════════════════════
  // Phase 4 实时数据仪表盘
  // ═══════════════════════════════════════════

  /** 实时仪表盘概览 */
  getDashboardOverview: () =>
    api.get('/databases/dashboard/overview').then((r) => r.data as DashboardOverview),

  /** 数据趋势分析 */
  getDashboardTrends: () =>
    api.get('/databases/dashboard/trends').then((r) => r.data as DashboardTrends),

  /** 搜索自动补全建议 */
  getSearchSuggestions: (keyword: string, limit?: number) =>
    api.get('/databases/suggestions', { params: { keyword, limit } }).then((r) => r.data),

  /** 交叉检索（药材→活性肽关联） */
  crossSearch: (herbName: string) =>
    api.get('/databases/cross-search', { params: { herb_name: herbName } }).then((r) => r.data as CrossSearchResult),

  /** 数据质量报告 */
  getDataQuality: () =>
    api.get('/databases/data-quality').then((r) => r.data as DataQualityReport),

  /** 药食同源原料热度排行 */
  getFoodHomologyRanking: () =>
    api.get<FoodHomologyRankingResponse>('/databases/ranking/food-homology').then((r) => r.data),

  /** 高活性肽活性排行 */
  getActivePeptideRanking: () =>
    api.get<ActivePeptideRankingResponse>('/databases/ranking/active-peptides').then((r) => r.data),

  /** 通用 GET 请求（用于未预定义的路由） */
  get: (url: string, config?: Record<string, unknown>) =>
    api.get(url, config).then((r) => r.data),

  /** 通用 POST 请求（用于未预定义的路由） */
  post: (url: string, data?: unknown, config?: Record<string, unknown>) =>
    api.post(url, data, config).then((r) => r.data),

  // ═══════════════════════════════════════════
  // 收藏架 (Pantry) — Phase 2 增强
  // ═══════════════════════════════════════════

  /** 获取用户收藏列表 */
  getPantry: (item_type?: string) =>
    api.get<{ items: any[]; total: number }>(`/databases/pantry`, { params: { item_type } }).then((r) => r.data),

  /** 添加食品原料到收藏 */
  addToPantryFoodMaterial: (material_id: number) =>
    api.post(`/databases/pantry/food-materials/${material_id}`).then((r) => r.data),

  /** 从收藏中移除食品原料 */
  removeFromPantryFoodMaterial: (material_id: number) =>
    api.delete(`/databases/pantry/food-materials/${material_id}`).then((r) => r.data),

  /** 添加零售产品到收藏 */
  addToPantryRetailProduct: (product_id: number) =>
    api.post(`/databases/pantry/retail-products/${product_id}`).then((r) => r.data),

  /** 从收藏中移除零售产品 */
  removeFromPantryRetailProduct: (product_id: number) =>
    api.delete(`/databases/pantry/retail-products/${product_id}`).then((r) => r.data),

  /** 添加中药材到收藏 */
  addToPantryHerb: (herb_id: string) =>
    api.post(`/databases/pantry/herbs/${herb_id}`).then((r) => r.data),

  /** 从收藏中移除中药材 */
  removeFromPantryHerb: (herb_id: string) =>
    api.delete(`/databases/pantry/herbs/${herb_id}`).then((r) => r.data),

  /** 添加活性肽到收藏 */
  addToPantryPeptide: (peptide_id: number) =>
    api.post(`/databases/pantry/peptides/${peptide_id}`).then((r) => r.data),

  /** 从收藏中移除活性肽 */
  removeFromPantryPeptide: (peptide_id: number) =>
    api.delete(`/databases/pantry/peptides/${peptide_id}`).then((r) => r.data),

  // ═══════════════════════════════════════════
  // RMCHM / CFAM 数据检索中心扩展
  // ═══════════════════════════════════════════

  /** RMCHM 中药材检索 */
  searchRmchmHerbs: (params: {
    keyword?: string
    category?: string
    food_homology?: boolean
    page?: number
    page_size?: number
  }) => api.get<PaginatedResponse<RMCHMHerb>>('/databases/rmchm/herbs', { params }).then((r) => r.data),

  /** RMCHM 药材详情（含化合物/靶点/疾病） */
  getRmchmHerb: (id: number) => api.get<{ success: boolean; data: RMCHMHerbDetail }>(`/databases/rmchm/herbs/${id}`).then((r) => r.data),

  /**
   * RMCHM 药材明细（成分 / 靶点 / 疾病），来自 rmchm_herb_* 明细表。
   *
   * 为什么要单独一个接口：rmchm_herbs.compounds_count 等三列与实际明细不符
   * （阿胶写 20 实为 0；targets/diseases 封顶 50），详情页计数必须以本接口的
   * counts（SELECT COUNT(*) 实算）为准，不能读列表接口里的那三列。
   * 药材存在但无明细 → 200 + 空数组 + 全 0 计数；药材不存在才 404。
   */
  getRmchmHerbRelations: (id: number, limit = 20) =>
    api.get<{ success: boolean; data: RMCHMHerbRelations }>(`/databases/rmchm/herbs/${id}/relations`, { params: { limit } }).then((r) => r.data),

  /** RMCHM 统计 */
  getRmchmStats: () => api.get<RMCHMStats>('/databases/rmchm/stats').then((r) => r.data),

  /** CFAM 官方药食同源目录检索 */
  searchCfamHerbs: (params: {
    keyword?: string
    announcement_id?: string
    page?: number
    page_size?: number
  }) => api.get<PaginatedResponse<CFAMHerb>>('/databases/cfam/herbs', { params }).then((r) => r.data),

  /** CFAM 药材详情 */
  getCfamHerb: (id: number) => api.get<{ success: boolean; data: CFAMHerb }>(`/databases/cfam/herbs/${id}`).then((r) => r.data),

  /** CFAM 统计 */
  getCfamStats: () => api.get<CFAMStats>('/databases/cfam/stats').then((r) => r.data),

  /** 获取药材图片 URL（RMCHM/CFAM 统一） */
  getHerbImageUrl: (name: string, source?: 'rmchm' | 'cfam') =>
    api.get<{ name: string; source: string; image_url: string | null; found: boolean }>('/databases/herb-image', { params: { name, source: source ?? 'rmchm' } }).then((r) => r.data),
}

// ═══════════════════════════════════════════
// 多肽类型统计（type-stats 全表 count_all 双口径 + 食源三态）类型定义
// ═══════════════════════════════════════════

/** 单个多肽类型统计行（GET /databases/peptides/type-stats） */
export interface PeptideTypeStat {
  /** 受控词表 code，如 'COL' | 'SOY' | 'MILK-CAS' | 'SYNTHETIC' | 'UNRESOLVED' */
  code: string
  name_cn: string
  name_en?: string
  /** 上级分类 code（如 MEAT → ANIMAL），无则 null */
  parent_code?: string | null
  definition?: string | null
  sort_order: number
  is_active: boolean
  /**
   * 食源三态（诚实，不强行归边）：
   * true=食源蛋白 / false=非食源·合成 / null=来源不可判定。
   * 下拉分区唯一依据此字段，禁止写死具体 code 做分支。
   */
  is_food_derived: boolean | null
  /** 全表口径：该类型全部行数（下拉判空与显示以此为准） */
  count_all: number
  count_lit_confirmed: number
  count_pubmed_audited: number
  count_synthetic_unverified: number
  /** P1-2 子档：lit_confirmed 内「逐条 DOI 确证」行数 */
  count_lit_doi: number
  /** P1-2 子档：lit_confirmed 内「数据库级 APD 背书」行数；守恒 doi+apd==lit_confirmed */
  count_lit_apd: number
}

/** GET /databases/peptides/type-stats 响应 */
export interface PeptideTypeStatsResponse {
  peptide_types: PeptideTypeStat[]
  /** 未分类（peptide_type_code IS NULL）独立字段，不在 peptide_types 列表内 */
  unclassified: {
    count_all: number
    count_lit_confirmed: number
    count_pubmed_audited: number
    count_synthetic_unverified: number
    count_lit_doi: number
    count_lit_apd: number
  }
  /** 全表按食源分区的行数汇总 */
  food_partition: {
    food_derived: number
    non_food: number
    unresolved: number
  }
  totals: {
    all: number
    lit_confirmed: number
    pubmed_audited: number
    synthetic_unverified: number
    /** P1-2 子档：lit_confirmed 内逐条 DOI / 数据库级 APD 合计（守恒 doi+apd==lit_confirmed） */
    lit_doi: number
    lit_apd: number
  }
}

// ═══════════════════════════════════════════
// RMCHM / CFAM 类型定义
// ═══════════════════════════════════════════

export interface RMCHMHerb {
  id: number
  rmchm_id: string
  rmchm_code?: string
  name_cn: string
  name_pinyin?: string
  name_latin?: string
  name_eng?: string
  nature_cn?: string
  nature_eng?: string
  meridians_cn?: string
  meridians_eng?: string
  category_cn?: string
  category_eng?: string
  use_part?: string
  alias?: string
  function_cn?: string
  ob_percent?: number
  dl_value?: number
  is_food_homology: boolean
  is_toxic: boolean
  tcmsp_id?: string
  symmap_id?: string
  compounds_count: number
  targets_count: number
  diseases_count: number
  image_path?: string
  image_source?: string
  image_url?: string | null
  data_quality_score?: number
  created_at?: string
}

export interface RMCHMHerbDetail extends RMCHMHerb {
  compounds?: unknown[]
  targets?: unknown[]
  diseases?: unknown[]
}

/** 药材明细里的单条成分（数值缺失为 null，不是 0，前端不得用 0 兜底） */
export interface RMCHMHerbRelationCompound {
  name: string
  mol_id?: string
  ob?: number | null
  dl?: number | null
  mw?: number | null
}

/** 药材明细里的单条靶点 */
export interface RMCHMHerbRelationTarget {
  name: string
  /** 后端实测恒为空串，不渲染 */
  tar_id?: string
  /** 后端实测恒为空串，不渲染 */
  kegg?: string
}

/** 药材明细里的单条相关疾病 */
export interface RMCHMHerbRelationDisease {
  name: string
  /** 后端实测恒为空串，不渲染 */
  icd10?: string
}

/** GET /databases/rmchm/herbs/{id}/relations 的 data 体 */
export interface RMCHMHerbRelations {
  /** RMCHM 展示编号，如 B2684A0E */
  rmchm_id: string
  compounds: RMCHMHerbRelationCompound[]
  targets: RMCHMHerbRelationTarget[]
  diseases: RMCHMHerbRelationDisease[]
  /**
   * SELECT COUNT(*) 实算，可信。
   * 与 rmchm_herbs.compounds_count / targets_count / diseases_count 是两套口径，
   * 后者已知失真（阿胶写 20 实为 0、targets/diseases 封顶 50），不得混用。
   */
  counts: {
    compounds: number
    targets: number
    diseases: number
  }
}

export interface RMCHMStats {
  total_herbs: number
  food_homology_count: number
  toxic_count: number
  category_distribution: { category: string; count: number }[]
  source: string
}

export interface CFAMHerb {
  id: number
  name_cn: string
  name_latin?: string
  name_en?: string
  nature?: string
  flavor?: string
  category?: string
  announcement_id?: string
  announcement_source?: string
  usage_restriction?: string
  special_notice?: string
  image_path?: string
  image_url?: string | null
  is_food_homology: boolean
  pdf_page?: number
  created_at?: string
}

export interface CFAMStats {
  total_herbs: number
  announcement_distribution: { announcement_id: string; count: number }[]
  source: string
}

// ═══════════════════════════════════════════
// Phase 4 新增类型定义
// ═══════════════════════════════════════════

export interface DashboardOverview {
  timestamp: string
  summary: {
    total_herbs: number
    total_peptides: number
    food_homology_count: number
    total_graph_nodes: number
    high_quality_herbs: number
    high_activity_peptides: number
    category_count: number
    activity_type_count: number
  }
  ob_distribution: Record<string, number>
  dl_distribution: Record<string, number>
  seq_length_distribution: Record<string, number>
  categories: { category: string; count: number }[]
  activity_types: { type: string; count: number }[]
  enzymes: { enzyme: string; count: number }[]
  source_organisms: { organism: string; count: number }[]
  top_herbs_by_ob: { name_cn: string; ob_percent: number; dl_value: number; compound_count: number; category: string; is_food_homology: boolean }[]
  top_active_peptides: { sequence: string; activity_value: string | number; activity_unit: string; source_protein: string; molecular_weight: number; hydrolysis_enzyme: string;
    /** P0 活性度量重构：后端新落库字段（诚实前缀/单位用） */
    measure_type?: string | null; value_numeric?: number | null; value_unit?: string | null; potency_direction?: string | null; activity_display?: string | null; needs_review?: boolean | null; }[]
  graph_stats: Record<string, any>
}

export interface DashboardTrends {
  ob_dl_scatter: { x: number; y: number; name: string; category: string; is_food_homology: boolean }[]
  compound_target_correlation: { x: number; y: number; name: string }[]
  mw_activity_scatter: { x: number; y: number; seq_len: number; source: string }[]
  category_effect_heatmap: { category: string; effect: string; value: number }[]
  analysis_notes: Record<string, string>
}

export interface CrossSearchResult {
  herb: { name_cn: string; name_latin: string; effects: string; category: string; ob_percent: number; compound_count: number }
  compounds: any[]
  /** 关联肽行：relevance_score + 旧字段(activity_value/unit/type) + P0 新度量字段(可选)。
   *  染色/排序经 services/activityMetrics.resolveActivity 读取新字段并回退旧字段。
   *  保持 any 交集以兼容组件本地 CrossSearchResponse 严格类型。 */
  related_peptides: (any & { relevance_score: number })[]
  match_summary: { total_compounds: number; matched_peptides: number; high_relevance_peptides: number }
}

export interface DataQualityReport {
  generated_at: string
  herb_data: { total_records: number; quality_score: number; grade: string; field_completeness: Record<string, any>; health_indicators: Record<string, any> }
  peptide_data: { total_records: number; quality_score: number; grade: string; field_completeness: Record<string, any>; health_indicators: Record<string, any> }
  overall_score: number
  recommendations: string[]
}

// 热门排行 - 药食同源原料
export interface FoodHomologyRankItem {
  rank: number
  name_cn: string
  name_latin: string
  ob_percent: number
  dl_value: number
  compound_count: number
  target_count: number
  category: string
  effects: string
  is_food_homology: boolean
  heat_score: number
}

export interface FoodHomologyRankingResponse {
  items: FoodHomologyRankItem[]
  total: number
  generated_at: string
}

// 热门排行 - 高活性肽
export interface ActivePeptideRankItem {
  rank: number
  sequence: string
  activity_value: number | string
  activity_unit: string
  source_protein: string
  molecular_weight: number
  hydrolysis_enzyme: string
  activity_type: string
  seq_length: number
  activity_score: number
}

export interface ActivePeptideRankingResponse {
  items: ActivePeptideRankItem[]
  total: number
  generated_at: string
}

// ═══════════════════════════════════════════
// 知识图谱探索面板（KnowledgeGraphPanel）专用接口
// ═══════════════════════════════════════════

/**
 * 知识图谱节点联想搜索。
 * 后端 `/databases/knowledge-graph/nodes/search` 返回 `{ query, total, nodes }`，
 * 每个节点为 `{ id, type, label, description? }`（id 为 KGNode 主键）。
 *
 * @param q        搜索关键词（至少 1 个字符）
 * @param nodeType 可选的节点类型过滤：herb / compound / target / disease
 */
export const searchGraphNodes = (q: string, nodeType?: string) =>
  api.get<{
    query: string
    node_type_filter?: string | null
    total: number
    nodes: Array<{ id: number | string; type: string; label: string; description?: string | null }>
  }>('/databases/knowledge-graph/nodes/search', {
    params: { q, node_type: nodeType || undefined, limit: 8 },
  }).then((r) => r.data)

/**
 * 指定节点的子图（多跳邻居 + 连接边）。
 *
 * 注意：后端 `/databases/knowledge-graph/nodes/{node_id}/subgraph` 的 `nodes`
 * **不包含根节点本身**（`total_nodes = nodes.length + 1`），前端需要按
 * `root_node_id` 补齐根节点后再渲染。
 */
export const getNodeSubgraph = (nodeId: number | string, depth = 2) =>
  api.get<{
    root_node_id: number | string
    depth: number
    total_nodes: number
    total_edges: number
    nodes: Array<{ id: number | string; type: string; label: string; description?: string | null }>
    edges: Array<{
      id: number | string
      source_id: number | string
      target_id: number | string
      type: string
      strength?: number | null
    }>
  }>(`/databases/knowledge-graph/nodes/${encodeURIComponent(String(nodeId))}/subgraph`, {
    params: { depth },
  }).then((r) => r.data)
