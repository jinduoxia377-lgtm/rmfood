/**
 * PeptideSubstanceView 前端测试
 *
 * 覆盖：
 * 1. 矩阵渲染物质名称与各辖区状态徽章
 * 2. 类别筛选会把 category 传给接口
 * 3. 关键词搜索会去抖后带 q 请求
 * 4. 点击行打开详情，展示法规依据与官方链接
 * 5. 未登录时同步按钮禁用
 *
 * 注意：本模块是只读参考，断言里不得出现「已认证 / 合规通过」。
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PeptideSubstanceView } from '../PeptideSubstanceView'
import type { PeptideSubstance } from '@/api/peptideRegulation'

const auth = vi.hoisted(() => ({ isAuthenticated: true }))

vi.mock('@/stores/auth', () => ({
  useAuthStore: (selector: (state: typeof auth) => unknown) => selector(auth),
}))

vi.mock('@/api/peptideRegulation', () => ({
  getPeptideStats: vi.fn(),
  listPeptideSubstances: vi.fn(),
  getPeptideSubstance: vi.fn(),
  syncPeptideSubstances: vi.fn(),
}))

import {
  getPeptideStats,
  listPeptideSubstances,
  syncPeptideSubstances,
} from '@/api/peptideRegulation'

const mockStats = vi.mocked(getPeptideStats)
const mockList = vi.mocked(listPeptideSubstances)
const mockSync = vi.mocked(syncPeptideSubstances)

const COLLAGEN: PeptideSubstance = {
  code: 'collagen-peptide',
  name_zh: '胶原蛋白肽',
  name_en: 'Collagen peptide',
  category: 'collagen',
  synonyms: ['胶原蛋白水解物'],
  source_protein: '牛/猪皮骨胶原',
  typical_mw: '约 1–10 kDa',
  notes: null,
  entries: [
    {
      substance_code: 'collagen-peptide',
      jurisdiction: 'eu',
      route: 'novel_food',
      status: 'listed',
      legal_basis: 'Regulation (EU) 2015/2283',
      official_url: 'https://ec.europa.eu/food/food-feed-portal/backend/api/policy-items/POL-NF-00266',
      evidence_quote: 'NOT_NOVEL_IN_FOOD',
      evidence_summary: '在食品中非新型',
      details: {},
      retrieval_method: 'curated_citation',
      retrieved_at: '2026-12-23T12:05:00+08:00',
      source_version: '2026-12-23',
      license_note: '公开数据',
      content_hash: 'a'.repeat(64),
    },
    {
      substance_code: 'collagen-peptide',
      jurisdiction: 'us',
      route: 'gras',
      status: 'notified',
      legal_basis: 'FDA GRAS Notice GRN 1171',
      official_url: 'https://www.cfsanappsexternal.fda.gov/scripts/fdcc/?set=GRASNotices&id=1171',
      evidence_quote: 'Collagen polypeptide',
      evidence_summary: 'FDA has no questions',
      details: {},
      retrieval_method: 'curated_citation',
      retrieved_at: '2026-12-23T11:00:00+08:00',
      source_version: '2026-12-23',
      license_note: 'Public domain',
      content_hash: 'b'.repeat(64),
    },
  ],
}

const SOY: PeptideSubstance = {
  ...COLLAGEN,
  code: 'soy-peptide',
  name_zh: '大豆肽',
  name_en: 'Soy peptide',
  category: 'plant',
  entries: [],
}

function renderView() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, retryDelay: 0, gcTime: 0 },
      mutations: { retry: false },
    },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <PeptideSubstanceView />
    </QueryClientProvider>,
  )
}

describe('PeptideSubstanceView', () => {
  beforeEach(() => {
    auth.isAuthenticated = true
    mockStats.mockReset()
    mockList.mockReset()
    mockSync.mockReset()
    mockStats.mockResolvedValue({
      total: 2,
      by_category: { collagen: 1, plant: 1 },
      by_jurisdiction: { eu: 1, us: 1 },
      by_route: { novel_food: 1, gras: 1 },
      last_sync: '2026-12-23T12:05:00+08:00',
    })
    mockList.mockResolvedValue({
      items: [COLLAGEN, SOY],
      total: 2,
      limit: 50,
      offset: 0,
    })
  })

  it('renders substances and jurisdiction status badges', async () => {
    renderView()

    expect(await screen.findByText('胶原蛋白肽')).toBeInTheDocument()
    expect(screen.getByText('大豆肽')).toBeInTheDocument()
    expect(screen.getByText('已列入清单')).toBeInTheDocument()
    expect(screen.getByText('已备案')).toBeInTheDocument()
  })

  it('passes the selected category to the api', async () => {
    renderView()
    await screen.findByText('胶原蛋白肽')

    fireEvent.click(screen.getByRole('button', { name: /植物蛋白类/ }))

    await waitFor(() => {
      expect(mockList).toHaveBeenLastCalledWith(
        expect.objectContaining({ category: 'plant' }),
      )
    })
  })

  it('debounces the keyword search', async () => {
    renderView()
    await screen.findByText('胶原蛋白肽')

    fireEvent.change(
      screen.getByPlaceholderText('搜索物质名称 / 同义词 / 蛋白来源'),
      { target: { value: 'soy' } },
    )

    await waitFor(
      () => {
        expect(mockList).toHaveBeenLastCalledWith(
          expect.objectContaining({ q: 'soy' }),
        )
      },
      { timeout: 2000 },
    )
  })

  it('opens the detail modal with legal basis and official link', async () => {
    renderView()

    fireEvent.click(await screen.findByText('胶原蛋白肽'))

    expect(await screen.findByText('Regulation (EU) 2015/2283')).toBeInTheDocument()
    expect(screen.getByText('FDA GRAS Notice GRN 1171')).toBeInTheDocument()
    const links = screen.getAllByRole('link', { name: /打开官方原文/ })
    expect(links).toHaveLength(2)
    expect(links[0]).toHaveAttribute(
      'href',
      'https://ec.europa.eu/food/food-feed-portal/backend/api/policy-items/POL-NF-00266',
    )
  })

  it('disables sync when signed out', async () => {
    auth.isAuthenticated = false
    renderView()
    await screen.findByText('胶原蛋白肽')

    const button = screen.getByRole('button', { name: /同步需要登录/ })
    expect(button).toBeDisabled()
  })
})
