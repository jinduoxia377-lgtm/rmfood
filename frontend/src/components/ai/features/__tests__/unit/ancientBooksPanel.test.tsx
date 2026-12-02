import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import i18n from '../../../../../i18n'
import { AncientBooksPanel } from '../../../rag/AncientBooksPanel'
import {
  getKnowledgeSourceStats,
  listKnowledgeSources,
  type KnowledgeSource,
  type KnowledgeSourceListResponse,
  type KnowledgeSourceStats,
} from '@/api/rag'

// 只 mock 面板用到的 2 个只读接口，避免 axios / 认证拦截器进入 jsdom
vi.mock('@/api/rag', () => ({
  listKnowledgeSources: vi.fn(),
  getKnowledgeSourceStats: vi.fn(),
}))

const mockStats = vi.mocked(getKnowledgeSourceStats)
const mockList = vi.mocked(listKnowledgeSources)

const t = (key: string) => i18n.t(key)

const BOOKS: KnowledgeSource[] = [
  {
    id: 1,
    source: 'ancient/本草纲目-明-李时珍.md',
    title: '本草纲目',
    dynasty: '明',
    author: '李时珍',
    category: 'ancient_book',
    display_name: '《本草纲目》（明·李时珍）',
    chunk_count: 3200,
    char_count: 520000,
    checksum: 'a1b2c3d4e5f6a7b8c9d0',
    user_id: 'system',
    metadata: { original_file: '本草纲目.txt', md_file: '本草纲目.md', lines: 1234, estimated_chunks: 1600 },
    imported_at: '2026-03-01T08:00:00+08:00',
    created_at: '2026-03-01T08:00:00+08:00',
    updated_at: '2026-03-01T08:00:00+08:00',
  },
  {
    id: 2,
    source: 'ancient/神农本草经-汉-佚名.md',
    title: '神农本草经',
    dynasty: '汉',
    author: '佚名',
    category: 'ancient_book',
    display_name: '《神农本草经》（汉·佚名）',
    chunk_count: 800,
    char_count: 96000,
    checksum: null,
    user_id: 'system',
    metadata: null,
    imported_at: '2026-03-02T08:00:00+08:00',
    created_at: '2026-03-02T08:00:00+08:00',
    updated_at: '2026-03-02T08:00:00+08:00',
  },
]

const STATS: KnowledgeSourceStats = {
  total_books: 42,
  total_chunks: 15658,
  total_chars: 12345678,
  by_dynasty: [
    { dynasty: '明', count: 21, chunks: 8000 },
    { dynasty: '汉', count: 21, chunks: 7658 },
  ],
  by_category: [{ category: 'ancient_book', count: 42, chunks: 15658 }],
}

function pageOf(items: KnowledgeSource[], total = 42): KnowledgeSourceListResponse {
  return { items, total, page: 1, page_size: 20 }
}

function renderPanel() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <AncientBooksPanel />
    </QueryClientProvider>,
  )
}

describe('AncientBooksPanel 渲染冒烟（mock api）', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('zh-CN')
  })

  beforeEach(() => {
    vi.clearAllMocks()
    mockStats.mockResolvedValue(STATS)
    mockList.mockResolvedValue(pageOf(BOOKS))
  })

  it('渲染统计卡、朝代 chips 与书目行', async () => {
    renderPanel()

    // 统计卡标签 + 总书数（42 只作为统计值出现，pager 显示的是页码）
    expect(await screen.findByText(t('ai.knowledge.booksTotal'))).toBeInTheDocument()
    expect(screen.getByText(t('ai.knowledge.booksChunks'))).toBeInTheDocument()
    expect(screen.getByText(t('ai.knowledge.booksChars'))).toBeInTheDocument()

    // 书目行：display_name 优先展示
    expect(await screen.findByText('《本草纲目》（明·李时珍）')).toBeInTheDocument()
    expect(screen.getByText('《神农本草经》（汉·佚名）')).toBeInTheDocument()

    // 朝代 chips 由 stats.by_dynasty 动态生成（含「全部」）
    expect(screen.getByRole('button', { name: new RegExp(`^${t('ai.knowledge.allDynasties')}`) })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^明/ })).toBeInTheDocument()

    // 搜索框 placeholder 走 i18n
    expect(screen.getByPlaceholderText(t('ai.knowledge.searchBooksPlaceholder'))).toBeInTheDocument()
    // 排序下拉默认朝代
    expect(screen.getByLabelText(t('ai.knowledge.sortBy'))).toHaveValue('dynasty_asc')
  })

  it('首次请求带默认分页与排序参数', async () => {
    renderPanel()
    await screen.findByText('《本草纲目》（明·李时珍）')

    expect(mockList).toHaveBeenCalledWith(
      expect.objectContaining({
        page: 1,
        page_size: 20,
        sort: 'dynasty_asc',
        q: undefined,
        dynasty: undefined,
      }),
    )
  })

  it('点击书目行展开详情（metadata + checksum 前 12 位）', async () => {
    const user = userEvent.setup()
    renderPanel()

    const row = await screen.findByRole('button', { name: /《本草纲目》/ })
    expect(row).toHaveAttribute('aria-expanded', 'false')

    await user.click(row)

    expect(await screen.findByText(t('ai.knowledge.bookDetail'))).toBeInTheDocument()
    expect(row).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText(t('ai.knowledge.linesLabel'))).toBeInTheDocument()
    expect(screen.getByText('1234')).toBeInTheDocument()
    expect(screen.getByText('本草纲目.txt')).toBeInTheDocument()
    // checksum 截取前 12 位
    expect(screen.getByText('a1b2c3d4e5f6')).toBeInTheDocument()
  })

  it('空态展示 noBooks 文案', async () => {
    mockList.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 20 })
    renderPanel()

    expect(await screen.findByText(t('ai.knowledge.noBooks'))).toBeInTheDocument()
  })

  it('错误态展示提示并可重试恢复', async () => {
    mockList.mockRejectedValueOnce(new Error('network down'))
    const user = userEvent.setup()
    renderPanel()

    expect(await screen.findByText(t('ai.knowledge.booksLoadError'))).toBeInTheDocument()

    // 重试成功后回到列表
    mockList.mockResolvedValue(pageOf(BOOKS))
    await user.click(screen.getByRole('button', { name: t('ai.knowledge.retry') }))

    expect(await screen.findByText('《本草纲目》（明·李时珍）')).toBeInTheDocument()
  })
})
