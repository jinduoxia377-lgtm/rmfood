/**
 * 国际监管资料（只读参考）API 客户端
 *
 * 后端：`/api/v1/international-regulations`（baseURL 已含 `/api/v1`，故此处路径省略前缀）
 * - GET  /sources                     各来源可用性 + 库内记录数
 * - GET  /                            分页列表（source / q / limit / offset）
 * - GET  /stats                       记录总数、按来源分布、最近同步时间
 * - GET  /{source}/{external_id}      单条记录详情
 * - POST /sync                        触发同步（需要登录，幂等 upsert）
 *
 * ⚠️ 定位：本模块只提供**参考资料**的浏览与同步触发。
 * 资料仅作研发参考，不构成境外认证或注册，不参与配方合规判定。
 * 前端不得把这里的任何字段接入 compliance / formula 判定逻辑。
 */
import api from './client'

/** 支持的来源标识（与后端 SourceId 枚举一致） */
export type InternationalSource =
  | 'fda_gras'
  | 'us_fda'
  | 'efsa'
  | 'jfsa'
  | 'eu'
  | 'codex'
  | 'jp_mhlw'

/** 适用品类（与后端 Topic 枚举一致） */
export type InternationalTopic = 'peptide' | 'homology' | 'general'

/** 文档类型（与后端 RecordType 枚举一致） */
export type InternationalRecordType =
  | 'gras_notice'
  | 'efsa_opinion'
  | 'jfsa_risk_assessment'
  | 'regulation_instrument'

/** 采集方式（与后端 RetrievalMethod 枚举一致） */
export type InternationalRetrievalMethod =
  | 'live'
  | 'bundled_snapshot'
  | 'curated_citation'

/** 单条国际监管参考资料（provenance 字段已由后端拍平到顶层） */
export interface InternationalRecord {
  source: InternationalSource
  /** 来源侧编号（与 source 共同构成唯一键） */
  external_id: string
  record_type: InternationalRecordType
  /** 适用品类：食源活性多肽 / 药食同源 / 通用框架 */
  topic: InternationalTopic
  title: string
  /** 主要物质名；可能为空 */
  substance: string | null
  substance_synonyms: string[]
  /** CAS 登记号；可能为空 */
  cas_number: string | null
  /** 监管状态（来源侧原文，不做前端翻译） */
  status: string
  /** 决定 / 发布日期（YYYY-MM-DD）；可能为空 */
  decision_date: string | null
  summary: string
  /** 来源侧原始结构化细节 */
  details: Record<string, unknown>
  /** 原文链接 */
  source_url: string
  /** 采集方式 */
  retrieval_method: InternationalRetrievalMethod
  /** 采集时间（ISO 8601，UTC） */
  retrieved_at: string
  /** 来源版本号；可能为空 */
  source_version: string | null
  /** 许可 / 引用备注；可能为空 */
  license_note: string | null
  /** 实质内容 SHA-256（跨同步稳定，可用于核对内容是否变化） */
  content_hash: string
}

/** 单个来源的实时可用性 */
export interface SourceStatus {
  source: InternationalSource
  ok: boolean
  latency_ms: number | null
  /** 探测时间（ISO 8601，UTC） */
  checked_at: string
  error: string | null
  /** 来源说明；bundled_snapshot_only 表示只提供内置快照 */
  note?: string | null
  /** 库内该来源记录数 */
  record_count: number
}

/** 聚合统计 */
export interface Stats {
  total: number
  by_source: Record<string, number>
  /** 按适用品类统计 */
  by_topic: Record<string, number>
  /** 最近一次同步时间（ISO 8601，UTC）；从未同步为 null */
  last_sync: string | null
}

/** 分页列表返回体 */
export interface ListRecordsResult {
  items: InternationalRecord[]
  total: number
  limit: number
  offset: number
}

/** 一次同步的结果报告 */
export interface SyncReport {
  started_at: string
  finished_at: string
  duration_seconds: number
  per_source: Record<string, number>
  errors: Record<string, string>
  total_written: number
}

/** 列表查询参数 */
export interface ListRecordsParams {
  source?: InternationalSource
  topic?: InternationalTopic
  q?: string
  limit?: number
  offset?: number
}

/** 后端统一成功信封 */
interface Envelope<T> {
  success: boolean
  data: T
}

/**
 * 查询一页参考资料（按决定日期倒序，空值在后）。
 * 空字符串 / 纯空白的 `q` 不会作为查询条件下发。
 */
export async function listRecords(
  params: ListRecordsParams = {},
): Promise<ListRecordsResult> {
  const { source, topic, q, limit = 20, offset = 0 } = params
  const keyword = q?.trim()
  const response = await api.get<Envelope<ListRecordsResult>>(
    '/international-regulations/',
    {
      params: {
        ...(source ? { source } : {}),
        ...(topic ? { topic } : {}),
        ...(keyword ? { q: keyword } : {}),
        limit,
        offset,
      },
    },
  )
  return response.data.data
}

/** 按来源 + 来源编号查询单条记录；不存在时后端返回 404 */
export async function getRecord(
  source: InternationalSource,
  externalId: string,
): Promise<InternationalRecord> {
  const response = await api.get<Envelope<InternationalRecord>>(
    `/international-regulations/${encodeURIComponent(source)}/${encodeURIComponent(externalId)}`,
  )
  return response.data.data
}

/** 查询各来源可用性与库内记录数 */
export async function getSources(): Promise<SourceStatus[]> {
  const response = await api.get<Envelope<SourceStatus[]>>(
    '/international-regulations/sources',
  )
  return response.data.data ?? []
}

/** 查询记录总数、按来源分布与最近同步时间 */
export async function getStats(): Promise<Stats> {
  const response = await api.get<Envelope<Stats>>(
    '/international-regulations/stats',
  )
  return response.data.data
}

/**
 * 触发同步（需要登录；幂等 upsert，不删除历史记录）。
 * 不传 `sources` 表示同步全部来源；单个来源失败只记录在 `errors` 中。
 */
export async function sync(
  sources?: InternationalSource[],
): Promise<SyncReport> {
  const response = await api.post<Envelope<SyncReport>>(
    '/international-regulations/sync',
    sources && sources.length > 0 ? { sources } : {},
  )
  return response.data.data
}

/** 便捷聚合导出（便于按 `internationalRegulationApi.xxx()` 调用） */
export const internationalRegulationApi = {
  listRecords,
  getRecord,
  getSources,
  getStats,
  sync,
}
