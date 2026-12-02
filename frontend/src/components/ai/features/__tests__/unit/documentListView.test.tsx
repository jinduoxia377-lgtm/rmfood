import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import type { TOptions } from 'i18next'
import i18n from '../../../../../i18n'
import { DocumentListView } from '../../../rag/DocumentListView'
import { listDocumentVersions, type RAGDocument, type RAGDocumentsSummary } from '@/api/rag'
import { getSourceDisplayName } from '../../../rag/sourceDisplay'

// 只 mock 版本历史接口，避免 axios / 认证拦截器进入 jsdom
vi.mock('@/api/rag', () => ({
  listDocumentVersions: vi.fn(),
}))

const mockListVersions = vi.mocked(listDocumentVersions)

/** 与组件一致的 i18n 取值（含插值） */
const t = (key: string, options?: TOptions): string => i18n.t(key, options) as string

const DOCS: RAGDocument[] = [
  {
    filename: 'ancient/本草纲目-明-李时珍.md',
    latest_version: 1,
    total_versions: 1,
    chunks: 1772,
    created_at: '2026-03-01T08:00:00+08:00',
    display_name: '《本草纲目》（明·李时珍）',
    category: 'ancient_book',
    dynasty: '明',
    author: '李时珍',
    is_protected: true,
    updated_at: '2026-03-02T08:00:00+08:00',
    size_bytes: 12345,
  },
  {
    filename: 'food_homology_catalog.md',
    latest_version: 2,
    total_versions: 3,
    chunks: 512,
    created_at: '2026-02-01T08:00:00+08:00',
    display_name: '药食同源目录（2024版·106种）',
    category: 'seed',
    dynasty: null,
    author: null,
    is_protected: true,
    updated_at: null,
    size_bytes: null,
  },
  {
    filename: 'uploads/my-notes.md',
    latest_version: 1,
    total_versions: 1,
    chunks: 42,
    created_at: '2026-01-01T08:00:00+08:00',
    display_name: '我的笔记',
    category: 'upload',
    dynasty: null,
    author: null,
    is_protected: false,
    updated_at: '2026-01-02T08:00:00+08:00',
    size_bytes: 1024,
  },
]

const SUMMARY: RAGDocumentsSummary = {
  seed: 1,
  ancient_book: 1,
  upload: 1,
  total_chunks: 2326,
}

type ViewProps = ComponentProps<typeof DocumentListView>

function renderView(overrides: Partial<ViewProps> = {}) {
  return render(<DocumentListView documents={DOCS} summary={SUMMARY} {...overrides} />)
}

/** 分类筛选 chips 的可见名称 = 文案 + 计数（用正则前缀匹配，避开右侧徽标的同名文本） */
function categoryChip(name: string) {
  return screen.getByRole('button', { name: new RegExp(`^${name}`) })
}

describe('DocumentListView 文档管理视图', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('zh-CN')
  })

  beforeEach(() => {
    vi.clearAllMocks()
    mockListVersions.mockResolvedValue([])
  })

  it('渲染专有名称、原始文件名与统计条', () => {
    renderView()

    // 专有名称优先（display_name），加粗展示
    expect(screen.getByText('《本草纲目》（明·李时珍）')).toBeInTheDocument()
    expect(screen.getByText('药食同源目录（2024版·106种）')).toBeInTheDocument()
    expect(screen.getByText('我的笔记')).toBeInTheDocument()

    // 原始 filename 作为次级信息仍可见（truncate）
    expect(screen.getByText('ancient/本草纲目-明-李时珍.md')).toBeInTheDocument()
    expect(screen.getByText('uploads/my-notes.md')).toBeInTheDocument()

    // 统计条：总来源 + 总块数（summary 全库口径）
    expect(screen.getByText(t('ai.knowledge.docTotalSources', { count: 3 }))).toBeInTheDocument()
    expect(screen.getByText(/2,326/)).toBeInTheDocument()

    // 分类 chips（含计数）
    expect(categoryChip(t('ai.knowledge.docCatAll'))).toBeInTheDocument()
    expect(categoryChip(t('ai.knowledge.docCatSeed'))).toBeInTheDocument()
    expect(categoryChip(t('ai.knowledge.docCatAncient'))).toBeInTheDocument()
    expect(categoryChip(t('ai.knowledge.docCatUpload'))).toBeInTheDocument()
  })

  it('按分类 chips 客户端过滤列表', async () => {
    const user = userEvent.setup()
    renderView()

    await user.click(categoryChip(t('ai.knowledge.docCatAncient')))

    expect(screen.getByText('《本草纲目》（明·李时珍）')).toBeInTheDocument()
    expect(screen.queryByText('药食同源目录（2024版·106种）')).not.toBeInTheDocument()
    expect(screen.queryByText('我的笔记')).not.toBeInTheDocument()

    // 切换到「我的上传」只剩上传文档
    await user.click(categoryChip(t('ai.knowledge.docCatUpload')))
    expect(screen.getByText('我的笔记')).toBeInTheDocument()
    expect(screen.queryByText('《本草纲目》（明·李时珍）')).not.toBeInTheDocument()

    // 「全部」恢复完整列表
    await user.click(categoryChip(t('ai.knowledge.docCatAll')))
    expect(screen.getByText('《本草纲目》（明·李时珍）')).toBeInTheDocument()
    expect(screen.getByText('药食同源目录（2024版·106种）')).toBeInTheDocument()
  })

  it('搜索按专有名称过滤（300ms 防抖后生效）', async () => {
    const user = userEvent.setup()
    renderView()

    const input = screen.getByPlaceholderText(t('ai.knowledge.docSearchPlaceholder'))
    await user.type(input, '本草纲目')

    await waitFor(
      () => {
        expect(screen.queryByText('药食同源目录（2024版·106种）')).not.toBeInTheDocument()
        expect(screen.queryByText('我的笔记')).not.toBeInTheDocument()
      },
      { timeout: 3000 },
    )
    expect(screen.getByText('《本草纲目》（明·李时珍）')).toBeInTheDocument()

    // 无匹配时展示 docNoMatch（而非「暂无文档」）
    await user.clear(input)
    await user.type(input, '不存在的文档')
    await waitFor(
      () => expect(screen.getByText(t('ai.knowledge.docNoMatch'))).toBeInTheDocument(),
      { timeout: 3000 },
    )
  })

  it('删除需内联二次确认，确认后调用 onDelete', async () => {
    const user = userEvent.setup()
    const onDelete = vi.fn().mockResolvedValue(undefined)
    renderView({ onDelete })

    const fileName = 'uploads/my-notes.md'
    await user.click(screen.getByRole('button', { name: t('ai.knowledge.deleteDoc', { filename: fileName }) }))

    // 内联确认层（非浏览器 confirm）
    expect(screen.getByText(t('ai.knowledge.docDeleteConfirmTitle'))).toBeInTheDocument()
    expect(
      screen.getByText(t('ai.knowledge.docDeleteConfirmDesc', { name: '我的笔记' })),
    ).toBeInTheDocument()

    // 取消不触发删除
    await user.click(screen.getByRole('button', { name: t('ai.knowledge.docDeleteCancel') }))
    expect(screen.queryByText(t('ai.knowledge.docDeleteConfirmTitle'))).not.toBeInTheDocument()
    expect(onDelete).not.toHaveBeenCalled()

    // 再次点击删除 → 确认
    await user.click(screen.getByRole('button', { name: t('ai.knowledge.deleteDoc', { filename: fileName }) }))
    await user.click(screen.getByRole('button', { name: t('ai.knowledge.docDeleteConfirm') }))

    await waitFor(() => expect(onDelete).toHaveBeenCalledWith(fileName))
  })

  it('受保护文档（种子/古籍）禁用删除按钮', () => {
    const onDelete = vi.fn().mockResolvedValue(undefined)
    renderView({ onDelete })

    const seedDelete = screen.getByRole('button', {
      name: t('ai.knowledge.deleteDoc', { filename: 'food_homology_catalog.md' }),
    })
    expect(seedDelete).toBeDisabled()
    expect(seedDelete).toHaveAttribute('data-protected', 'true')

    // 强制点击也不会弹出确认层
    fireEvent.click(seedDelete)
    expect(screen.queryByText(t('ai.knowledge.docDeleteConfirmTitle'))).not.toBeInTheDocument()
    expect(onDelete).not.toHaveBeenCalled()

    // 用户上传项可删除
    expect(
      screen.getByRole('button', {
        name: t('ai.knowledge.deleteDoc', { filename: 'uploads/my-notes.md' }),
      }),
    ).not.toBeDisabled()
  })

  it('展开版本历史时按需请求并渲染版本行', async () => {
    const user = userEvent.setup()
    mockListVersions.mockResolvedValue([
      { version: 1, chunks: 100, file_size: 1024, created_at: '2026-01-01T08:00:00+08:00', metadata: null },
      { version: 2, chunks: 150, file_size: 2048, created_at: '2026-02-01T08:00:00+08:00', metadata: null },
    ])
    renderView()

    // 行按名称排序：取第一行（与组件相同的展示名排序规则）对应文档
    const expectedFirst = [...DOCS].sort(
      (a, b) =>
        getSourceDisplayName(a.filename, a.display_name).localeCompare(
          getSourceDisplayName(b.filename, b.display_name),
          i18n.language,
        ) || a.filename.localeCompare(b.filename),
    )[0]

    const expandButtons = screen.getAllByRole('button', { name: t('ai.knowledge.docExpand') })
    await user.click(expandButtons[0])

    expect(mockListVersions).toHaveBeenCalledWith(expectedFirst.filename)
    expect(await screen.findByText('v1')).toBeInTheDocument()
    expect(screen.getByText('v2')).toBeInTheDocument()
    expect(screen.getByText(t('ai.knowledge.docVersionHistory'))).toBeInTheDocument()

    // 再次点击收起（箭头旋转 + aria-expanded 同步）
    const collapseButton = screen.getByRole('button', { name: t('ai.knowledge.docCollapse') })
    expect(collapseButton).toHaveAttribute('aria-expanded', 'true')
    await user.click(collapseButton)
    expect(screen.queryByText('v1')).not.toBeInTheDocument()
  })
})
