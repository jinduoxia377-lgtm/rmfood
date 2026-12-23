/**
 * 食源活性多肽国际法规参考 API 客户端
 *
 * 后端：`/api/v1/peptide-regulations`（baseURL 已含 `/api/v1`）
 * - GET  /             物质列表（category / jurisdiction / q / limit / offset）
 * - GET  /stats        物质数与按辖区/路径分布
 * - GET  /{code}       单个物质详情
 * - POST /sync         从内置引文同步（需要登录，幂等 upsert）
 *
 * ⚠️ 定位：只读参考。资料仅作研发参考，不构成境外认证或注册，
 * 不参与配方合规判定。
 */
import api from './client'

/** 物质类别（与后端 Category 枚举一致） */
export type PeptideCategory =
  | 'collagen'
  | 'plant'
  | 'dairy'
  | 'aquatic'
  | 'egg'
  | 'medicinal_homology'
  | 'other'

/** 辖区（与后端 Jurisdiction 枚举一致） */
export type PeptideJurisdiction = 'eu' | 'us' | 'jp' | 'codex'

/** 监管路径（与后端 Route 枚举一致） */
export type PeptideRoute =
  | 'novel_food'
  | 'health_claim'
  | 'gras'
  | 'ndi'
  | 'functional_claims'
  | 'food_medicinal'

/** 状态（与后端 Status 枚举一致） */
export type PeptideStatus =
  | 'authorised'
  | 'not_authorised'
  | 'listed'
  | 'notified'
  | 'required'
  | 'framework_only'

export interface PeptideEntry {
  substance_code: string
  jurisdiction: PeptideJurisdiction
  route: PeptideRoute
  status: PeptideStatus
  legal_basis: string
  official_url: string
  evidence_quote: string
  evidence_summary: string
  details: Record<string, unknown>
  retrieval_method: string
  retrieved_at: string
  source_version: string
  license_note: string
  content_hash: string
}

export interface PeptideSubstance {
  code: string
  name_zh: string
  name_en: string
  category: PeptideCategory
  synonyms: string[]
  source_protein: string | null
  typical_mw: string | null
  notes: string | null
  entries: PeptideEntry[]
}

export interface PeptideListResult {
  items: PeptideSubstance[]
  total: number
  limit: number
  offset: number
}

export interface PeptideStats {
  total: number
  by_category: Record<string, number>
  by_jurisdiction: Record<string, number>
  by_route: Record<string, number>
  last_sync: string | null
}

export interface PeptideSyncReport {
  substances: number
  entries: number
  source_version: string
  finished_at: string
}

interface Envelope<T> {
  success: boolean
  data: T
}

export interface ListPeptideParams {
  category?: PeptideCategory
  jurisdiction?: PeptideJurisdiction
  q?: string
  limit?: number
  offset?: number
}

export async function listPeptideSubstances(
  params: ListPeptideParams = {},
): Promise<PeptideListResult> {
  const { category, jurisdiction, q, limit = 50, offset = 0 } = params
  const keyword = q?.trim()
  const response = await api.get<Envelope<PeptideListResult>>(
    '/peptide-regulations/',
    {
      params: {
        ...(category ? { category } : {}),
        ...(jurisdiction ? { jurisdiction } : {}),
        ...(keyword ? { q: keyword } : {}),
        limit,
        offset,
      },
    },
  )
  return response.data.data
}

export async function getPeptideSubstance(code: string): Promise<PeptideSubstance> {
  const response = await api.get<Envelope<PeptideSubstance>>(
    `/peptide-regulations/${encodeURIComponent(code)}`,
  )
  return response.data.data
}

export async function getPeptideStats(): Promise<PeptideStats> {
  const response = await api.get<Envelope<PeptideStats>>(
    '/peptide-regulations/stats',
  )
  return response.data.data
}

export async function syncPeptideSubstances(): Promise<PeptideSyncReport> {
  const response = await api.post<Envelope<PeptideSyncReport>>(
    '/peptide-regulations/sync',
  )
  return response.data.data
}
