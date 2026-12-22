/**
 * RegulationsPage 的「国际监管资料」Tab 路由测试
 *
 * 覆盖（对应 ADR-049「后续」最后一项）：
 * 1. `/regulations?tab=intl` 深链直达国际资料 Tab
 * 2. 从国际资料 Tab 切走后，`tab` 参数被清理
 * 3. 点击国际资料 Tab 时写入 `tab=intl`
 *
 * 说明：setup.ts 对 react-router-dom 的全局 mock 保留了真实的
 * `useSearchParams` / `MemoryRouter`，因此这里用 `useSearchParams`
 * 做探针，而不是被 mock 成固定值的 `useLocation`。
 */
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, useSearchParams } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/api/compliance', () => ({
  complianceApi: {
    getLimits: vi.fn().mockResolvedValue({ data: { limits: {} } }),
    getProhibited: vi.fn().mockResolvedValue({ data: { combinations: [] } }),
    getGB2760: vi.fn().mockResolvedValue({ data: { additives: [] } }),
    getGB14880: vi.fn().mockResolvedValue({ data: { enrichers: [] } }),
    getGBProhibited: vi.fn().mockResolvedValue({ data: { items: [] } }),
    getStandards: vi.fn().mockResolvedValue({ data: { standards: [], count: 0 } }),
    getFoodHomology: vi.fn().mockResolvedValue({ data: { materials: [], count: 0 } }),
    bulkCheck: vi.fn(),
  },
}))

// 路由测试只关心 Tab 切换，不重复触发面板自身的查询
vi.mock('@/pages/international-regulation/InternationalRegulationPanel', () => ({
  InternationalRegulationPanel: () => <div data-testid="intl-panel">国际监管资料面板</div>,
}))

import RegulationsPage from '../RegulationsPage'

function SearchProbe() {
  const [params] = useSearchParams()
  return <span data-testid="search">{params.toString()}</span>
}

function renderAt(entry: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, retryDelay: 0, gcTime: 0 } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[entry]}>
        <RegulationsPage />
        <SearchProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('RegulationsPage 国际资料 Tab 路由', () => {
  it('?tab=intl 深链直达国际资料 Tab', () => {
    renderAt('/regulations?tab=intl')

    expect(screen.getByTestId('intl-panel')).toBeInTheDocument()
    expect(screen.getByTestId('search')).toHaveTextContent('tab=intl')
  })

  it('切走后清理 tab 参数并回到国家标准目录', () => {
    renderAt('/regulations?tab=intl')

    fireEvent.click(screen.getByRole('button', { name: '国家标准目录' }))

    expect(screen.queryByTestId('intl-panel')).not.toBeInTheDocument()
    expect(screen.getByTestId('search').textContent).toBe('')
  })

  it('点击国际资料 Tab 写入 tab=intl', () => {
    renderAt('/regulations')

    fireEvent.click(screen.getByRole('button', { name: '国际监管资料' }))

    expect(screen.getByTestId('search')).toHaveTextContent('tab=intl')
    expect(screen.getByTestId('intl-panel')).toBeInTheDocument()
  })
})
