/**
 * 配方案例库前端集成测试
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { FormulaCasesPage } from '../FormulaCasesPage'
import * as formulaApi from '@/api/formula'

// Mock API
vi.mock('@/api/formula', () => ({
  getFormulaCases: vi.fn(),
  getCaseStats: vi.fn(),
  getCaseCategories: vi.fn(),
  getFormulaCase: vi.fn(),
  getTrendingCases: vi.fn(),
  toggleCaseLike: vi.fn(),
  getCaseComments: vi.fn(),
  createCaseComment: vi.fn(),
  deleteFormulaCase: vi.fn(),
  createFormulaCase: vi.fn(),
  updateFormulaCase: vi.fn(),
  listFormulas: vi.fn(),
}))

// 登录态：页面用 useAuthStore 判定「是否本人案例」来决定是否显示编辑按钮。
// 直接 mock store，避免测试去搭真实 auth 初始化链。
vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({ user: { id: 1 } }),
}))

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false } },
})

const Wrapper = ({ entries = ['/formulas/cases'] }: { entries?: string[] }) => (
  <QueryClientProvider client={queryClient}>
    <MemoryRouter initialEntries={entries}>
      <Routes>
        <Route path="/formulas/cases" element={<FormulaCasesPage />} />
      </Routes>
    </MemoryRouter>
  </QueryClientProvider>
)

function mockCaseData() {
  vi.mocked(formulaApi.getFormulaCases).mockResolvedValue({ cases: [], total: 0, featured: 0 })
  vi.mocked(formulaApi.getCaseStats).mockResolvedValue({} as never)
  vi.mocked(formulaApi.getCaseCategories).mockResolvedValue([])
  vi.mocked(formulaApi.getTrendingCases).mockResolvedValue([])
  // 创建弹窗会拉配方下拉；未显式 mock 时返回 undefined，React Query 会告警。
  vi.mocked(formulaApi.listFormulas).mockResolvedValue({
    items: [], total: 0, page: 1, page_size: 20,
  } as never)
}

describe('FormulaCasesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    queryClient.clear() // 清空跨测试共享的查询缓存，避免旧数据遮蔽新 mock
    mockCaseData()
  })

  it('应该显示案例列表标题', async () => {
    render(<Wrapper />)

    await waitFor(() => {
      expect(screen.getByText('配方案例库')).toBeInTheDocument()
    })
  })

  it('应该显示搜索框', async () => {
    render(<Wrapper />)

    await waitFor(() => {
      expect(screen.getByPlaceholderText('搜索案例标题、简介...')).toBeInTheDocument()
    })
  })

  it('应该显示网格/列表切换按钮', async () => {
    render(<Wrapper />)

    await waitFor(() => {
      expect(screen.getByText('网格')).toBeInTheDocument()
      expect(screen.getByText('列表')).toBeInTheDocument()
    })
  })

  it('加载案例时应显示骨架屏', async () => {
    // 不 resolve，模拟加载中
    const loadingPromise = new Promise(() => {})
    vi.mocked(formulaApi.getFormulaCases).mockReturnValue(loadingPromise as never)
    vi.mocked(formulaApi.getCaseStats).mockReturnValue(loadingPromise as never)
    vi.mocked(formulaApi.getCaseCategories).mockReturnValue(loadingPromise as never)
    vi.mocked(formulaApi.getTrendingCases).mockReturnValue(loadingPromise as never)

    render(<Wrapper />)

    // 应该显示骨架屏卡片
    const cards = document.querySelectorAll('[class*="animate-pulse"]')
    expect(cards.length).toBeGreaterThan(0)
  })

  it('案例为空时应显示空状态', async () => {
    render(<Wrapper />)

    await waitFor(() => {
      expect(screen.getByText('暂无案例')).toBeInTheDocument()
    })
  })

  it('应正确渲染案例卡片', async () => {
    const mockCases = {
      cases: [
        {
          id: 1,
          title: '补气养血配方案例',
          formula_id: 10,
          category: '补气养血',
          tags: ['黄芪', '人参'],
          summary: '经典补气养血配方，适用于气血两虚人群',
          content: '# 详细内容\n\n此处为案例详情...',
          cover_image: null,
          views: 120,
          likes: 15,
          is_featured: true,
          created_by: 1,
          creator_name: '张医生',
          formula_name: '补气养血方',
          created_at: '2026-08-15T10:00:00Z',
          updated_at: '2026-08-15T10:00:00Z',
          generated_by_ai: false,
        },
      ],
      total: 1,
      featured: 1,
    }

    vi.mocked(formulaApi.getFormulaCases).mockResolvedValue(mockCases)

    render(<Wrapper />)

    await waitFor(() => {
      expect(screen.getByText('补气养血配方案例')).toBeInTheDocument()
      expect(screen.getByText('经典补气养血配方，适用于气血两虚人群')).toBeInTheDocument()
    })
  })

  it('分类返回 {category,count} 对象数组时应正确渲染分类标签且不崩溃', async () => {
    // 回归测试：后端 /formulas/cases/categories 返回 [{category,count}]，
    // 若前端误当 string[] 渲染会触发 "Objects are not valid as a React child" 崩溃
    vi.mocked(formulaApi.getCaseCategories).mockResolvedValue([
      { category: '补气养血', count: 12 },
      { category: '滋阴润燥', count: 8 },
    ] as never)

    render(<Wrapper />)

    // 分类名应正常渲染（而非 [object Object] 或抛错）
    await waitFor(() => {
      expect(screen.getAllByText('补气养血').length).toBeGreaterThan(0)
      expect(screen.getByText('12')).toBeInTheDocument()
    })
    // 命中错误边界即为失败
    expect(screen.queryByText(/页面出现问题/)).not.toBeInTheDocument()
  })

  it('列表接口失败时应显示错误态与重试按钮，而不是伪装成"暂无案例"', async () => {
    // 回归测试：主查询曾只解构 isLoading、不取 isError，
    // 导致后端 500/401/网络断开一律落进空态，用户以为案例库是空的。
    vi.mocked(formulaApi.getFormulaCases).mockRejectedValue(new Error('boom'))

    render(<Wrapper />)

    await waitFor(() => {
      expect(screen.getByText('案例列表加载失败')).toBeInTheDocument()
    })
    expect(screen.getByRole('button', { name: '重新加载' })).toBeInTheDocument()
    // 错误态与空态必须是两个互斥分支：失败时不能同时提示"暂无案例"
    expect(screen.queryByText('暂无案例')).not.toBeInTheDocument()
  })

  it('作者自己的案例应出现编辑入口，他人案例不应出现', async () => {
    const makeCase = (over: Record<string, unknown>) => ({
      id: 0,
      title: '',
      summary: '这是一段足够长的案例简介内容',
      content: '# 正文',
      category: '补气养血',
      tags: [],
      cover_image: null,
      is_featured: false,
      generated_by_ai: false,
      views: 1,
      likes: 0,
      bookmarks: 0,
      created_by: 0,
      created_at: '2026-08-15T10:00:00Z',
      updated_at: '2026-08-15T10:00:00Z',
      ...over,
    })

    vi.mocked(formulaApi.getFormulaCases).mockResolvedValue({
      cases: [
        makeCase({ id: 1, title: '我的案例', created_by: 1 }),
        makeCase({ id: 2, title: '别人的案例', created_by: 999 }),
      ],
      total: 2,
      featured: 0,
    } as never)

    render(<Wrapper />)

    await waitFor(() => {
      expect(screen.getByText('我的案例')).toBeInTheDocument()
      expect(screen.getByText('别人的案例')).toBeInTheDocument()
    })

    // 编辑按钮只对作者自己的案例渲染：两条案例中应恰好只有一个编辑入口
    await waitFor(() => {
      expect(screen.getAllByTitle('编辑案例').length).toBe(1)
    })
  })

  it('带筛选条件且结果为空时，应提示「当前筛选下没有案例」并提供清除筛选', async () => {
    // 回归：旧实现无论有没有筛选都显示「暂无案例 / 创建第一个案例」，
    // 用户筛出一个不存在的分类会以为案例库是空的。
    mockCaseData()
    render(<Wrapper entries={['/formulas/cases?category=不存在的分类']} />)

    await waitFor(() => {
      expect(screen.getByText('当前筛选下没有案例')).toBeInTheDocument()
    })
    expect(screen.getByRole('button', { name: '清除筛选' })).toBeInTheDocument()
    // 有筛选时不能同时出现「库是空的」那个空态
    expect(screen.queryByText('暂无案例')).not.toBeInTheDocument()
  })

  it('创建弹窗应具备 dialog 语义，且按 Esc 可关闭', async () => {
    // 回归：弹窗原先没有 role="dialog"/aria-modal，也没有 Esc 处理，
    // 键盘用户只能靠点遮罩或关闭按钮（遮罩还是个 role=button 的 div）。
    render(<Wrapper />)

    const openBtn = await screen.findByRole('button', { name: /^创建案例$/ })
    fireEvent.click(openBtn)

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument()
    })

    fireEvent.keyDown(document, { key: 'Escape' })

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })
})