/**
 * InternationalRegulationPanel 前端测试
 *
 * 覆盖：
 * 1. 未同步时显示诚实的空态（不伪造示例数据）
 * 2. 列表渲染物质 / 标题 / 来源，并可打开 provenance 详情
 * 3. 接口失败时显示可重试的错误态
 * 4. 未登录时同步按钮禁用并提示登录
 *
 * 注意：本模块定位是「只读参考」，断言里不得出现「已认证 / 合规通过」。
 */
import { render, screen, fireEvent } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { InternationalRegulationPanel } from '../InternationalRegulationPanel'
import type { InternationalRecord } from '@/api/internationalRegulation'

const auth = vi.hoisted(() => ({ isAuthenticated: true }))

vi.mock('@/stores/auth', () => ({
  useAuthStore: (selector: (state: typeof auth) => unknown) => selector(auth),
}))

vi.mock('@/api/internationalRegulation', () => ({
  getStats: vi.fn(),
  getSources: vi.fn(),
  listRecords: vi.fn(),
  sync: vi.fn(),
}))

vi.mock('@/api/peptideRegulation', () => ({
  getPeptideStats: vi.fn(),
  listPeptideSubstances: vi.fn(),
  getPeptideSubstance: vi.fn(),
  syncPeptideSubstances: vi.fn(),
}))

import { getSources, getStats, listRecords } from '@/api/internationalRegulation'
import { getPeptideStats, listPeptideSubstances } from '@/api/peptideRegulation'

const mockGetStats = vi.mocked(getStats)
const mockGetSources = vi.mocked(getSources)
const mockListRecords = vi.mocked(listRecords)

const RECORD: InternationalRecord = {
  source: 'jfsa',
  external_id: 'JFS-001',
  record_type: 'jfsa_risk_assessment',
  topic: 'general',
  title: 'テスト添加物',
  substance: '测试物质',
  substance_synonyms: ['别名A'],
  cas_number: '50-00-0',
  status: 'published',
  decision_date: '2024-05-01',
  summary: '结论摘要正文',
  details: {},
  source_url: 'https://www.fsc.go.jp/english/example.html',
  retrieval_method: 'bundled_snapshot',
  retrieved_at: '2026-12-22T13:45:55+08:00',
  source_version: 'rev-1',
  license_note: 'Public domain',
  content_hash: 'a'.repeat(64),
}

function renderPanel() {
  const queryClient = new QueryClient({
    defaultOptions: {
      // 面板自身给 query 设了 retry: 1，这里把重试间隔压到 0，避免测试等待 1s。
      queries: { retry: false, retryDelay: 0, gcTime: 0 },
      mutations: { retry: false },
    },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <InternationalRegulationPanel />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  auth.isAuthenticated = true
  vi.clearAllMocks()
})

describe('InternationalRegulationPanel', () => {
  it('未同步时显示诚实的空态与免责声明', async () => {
    mockGetStats.mockResolvedValue({ total: 0, by_source: {}, by_topic: {}, last_sync: null })
    mockGetSources.mockResolvedValue([])
    mockListRecords.mockResolvedValue({ items: [], total: 0, limit: 20, offset: 0 })

    renderPanel()

    expect(await screen.findByText('尚未同步任何国际监管资料')).toBeInTheDocument()
    expect(
      screen.getByText('资料仅作研发参考，不构成境外认证或注册，不参与配方合规判定'),
    ).toBeInTheDocument()
    expect(await screen.findByText('尚未同步')).toBeInTheDocument()
  })

  it('列表渲染物质 / 标题 / 来源，并可打开 provenance 详情', async () => {
    mockGetStats.mockResolvedValue({
      total: 1,
      by_source: { jfsa: 1 },
      by_topic: { general: 1 },
      last_sync: '2026-12-22T13:45:55Z',
    })
    mockGetSources.mockResolvedValue([
      {
        source: 'jfsa',
        ok: true,
        latency_ms: 120,
        checked_at: '2026-12-22T13:45:55Z',
        error: null,
        record_count: 1,
      },
    ])
    mockListRecords.mockResolvedValue({ items: [RECORD], total: 1, limit: 20, offset: 0 })

    renderPanel()

    expect(await screen.findByText('测试物质')).toBeInTheDocument()
    expect(screen.getByText('テスト添加物')).toBeInTheDocument()
    expect(screen.getAllByText('JFSA').length).toBeGreaterThan(0)

    fireEvent.click(screen.getByLabelText('查看「テスト添加物」详情'))

    expect(await screen.findByText('来源与采集信息')).toBeInTheDocument()
    expect(screen.getByText('JFS-001')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '打开原文' })).toHaveAttribute(
      'href',
      'https://www.fsc.go.jp/english/example.html',
    )
  })

  it('列表接口失败时显示可重试的错误态', async () => {
    mockGetStats.mockResolvedValue({ total: 0, by_source: {}, by_topic: {}, last_sync: null })
    mockGetSources.mockResolvedValue([])
    mockListRecords.mockRejectedValue(new Error('boom'))

    renderPanel()

    expect(await screen.findByText('国际监管资料加载失败', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '重试' })).toBeInTheDocument()
  })

  it('未登录时同步按钮禁用并提示登录', async () => {
    auth.isAuthenticated = false
    mockGetStats.mockResolvedValue({ total: 0, by_source: {}, by_topic: {}, last_sync: null })
    mockGetSources.mockResolvedValue([])
    mockListRecords.mockResolvedValue({ items: [], total: 0, limit: 20, offset: 0 })

    renderPanel()

    expect(await screen.findByText('同步需要登录')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '同步' })).toBeDisabled()
  })

  it('按适用品类筛选时把 topic 下发给列表接口', async () => {
    mockGetStats.mockResolvedValue({
      total: 1,
      by_source: { eu: 1 },
      by_topic: { peptide: 1, homology: 0, general: 0 },
      last_sync: null,
    })
    mockGetSources.mockResolvedValue([])
    mockListRecords.mockResolvedValue({ items: [RECORD], total: 1, limit: 20, offset: 0 })

    renderPanel()

    const chip = await screen.findByRole('button', { name: /食源活性多肽/ })
    fireEvent.click(chip)

    await vi.waitFor(() => {
      expect(mockListRecords).toHaveBeenCalledWith(
        expect.objectContaining({ topic: 'peptide' }),
      )
    })
  })

  it('可切换到多肽物质视图并渲染物质矩阵', async () => {
    mockGetStats.mockResolvedValue({ total: 0, by_source: {}, by_topic: {}, last_sync: null })
    mockGetSources.mockResolvedValue([])
    mockListRecords.mockResolvedValue({ items: [], total: 0, limit: 20, offset: 0 })
    vi.mocked(getPeptideStats).mockResolvedValue({
      total: 1,
      by_category: { collagen: 1 },
      by_jurisdiction: { us: 1 },
      by_route: { gras: 1 },
      last_sync: null,
    })
    vi.mocked(listPeptideSubstances).mockResolvedValue({
      items: [
        {
          code: 'collagen-peptide',
          name_zh: '胶原蛋白肽',
          name_en: 'Collagen peptide',
          category: 'collagen',
          synonyms: [],
          source_protein: null,
          typical_mw: null,
          notes: null,
          entries: [
            {
              substance_code: 'collagen-peptide',
              jurisdiction: 'us',
              route: 'gras',
              status: 'notified',
              legal_basis: 'FDA GRAS Notice GRN 1171',
              official_url: 'https://example.test/gras/1171',
              evidence_quote: 'Collagen polypeptide',
              evidence_summary: 'FDA has no questions',
              details: {},
              retrieval_method: 'curated_citation',
              retrieved_at: '2026-12-23T11:00:00+08:00',
              source_version: '2026-12-23',
              license_note: 'Public domain',
              content_hash: 'a'.repeat(64),
            },
          ],
        },
      ],
      total: 1,
      limit: 50,
      offset: 0,
    })

    renderPanel()

    fireEvent.click(await screen.findByRole('button', { name: '多肽物质' }))

    expect(await screen.findByText('胶原蛋白肽')).toBeInTheDocument()
    expect(screen.getByText('已备案')).toBeInTheDocument()
  })
})
