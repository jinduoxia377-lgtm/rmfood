/**
 * SessionCapability.exportSession 回归测试（深度开发 #2 单会话导出）
 *
 * 锁定：从 IndexedDB 读消息 → exportService 格式化 → 触发浏览器下载（正确文件名/MIME）。
 * jsdom 无真实下载，mock URL.createObjectURL + a.click 捕获下载参数。
 * mock 路径用 SessionCapability.ts 里的**原始 import specifier**（../storage/... ../../services/...），
 * 确保 Vitest 解析到同一模块实例。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../../storage/ChatStorageService', () => ({
  chatStorageService: {
    loadMessages: vi.fn(),
    loadSessionMeta: vi.fn(),
    saveSessionMeta: vi.fn(),
  },
}))
vi.mock('@/api/chat', () => ({ chatApi: { updateSession: vi.fn(async () => {}) } }))
vi.mock('../../../services/exportService', () => ({
  exportService: { exportByFormat: vi.fn() },
}))

import { sessionCapability } from '../SessionCapability'
import { chatStorageService } from '../../storage/ChatStorageService'
import { exportService } from '../../../services/exportService'

const mockedStorage = vi.mocked(chatStorageService)
const mockedExport = vi.mocked(exportService)

describe('SessionCapability.exportSession', () => {
  let createdLinks: HTMLAnchorElement[]
  let revokeSpy: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.clearAllMocks()
    createdLinks = []
    revokeSpy = vi.fn()
    const origCreate = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const el = origCreate(tag)
      if (tag === 'a') {
        createdLinks.push(el as HTMLAnchorElement)
        ;(el as HTMLAnchorElement).click = vi.fn()
      }
      return el
    })
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(revokeSpy as never)
  })

  it('导出 Markdown：读消息 + 格式化 + 用正确文件名/MIME 触发下载', async () => {
    const messages = [
      { id: 'm1', role: 'user', content: '你好', timestamp: 1700000000000 },
      { id: 'm2', role: 'assistant', content: '回复', timestamp: 1700000001000 },
    ]
    mockedStorage.loadMessages.mockResolvedValue(messages as never)
    mockedStorage.loadSessionMeta.mockResolvedValue({ title: '茯苓助眠方', tags: [], pinned: false } as never)
    mockedExport.exportByFormat.mockReturnValue('# 导出内容')

    const filename = await sessionCapability.exportSession('sess-abc123', 'markdown')

    expect(mockedStorage.loadMessages).toHaveBeenCalledWith('sess-abc123')
    expect(mockedExport.exportByFormat).toHaveBeenCalledWith(messages, 'markdown')
    expect(filename).toBe('RMFOOD-茯苓助眠方.md')
    const link = createdLinks[0]
    expect(link.href).toBe('blob:mock')
    expect(link.download).toBe('RMFOOD-茯苓助眠方.md')
    expect(link.click).toHaveBeenCalled()
    expect(revokeSpy).toHaveBeenCalled()
  })

  it('空会话返回 null 且不触发下载', async () => {
    mockedStorage.loadMessages.mockResolvedValue([] as never)
    const filename = await sessionCapability.exportSession('sess-empty', 'markdown')
    expect(filename).toBeNull()
    expect(mockedExport.exportByFormat).not.toHaveBeenCalled()
    expect(createdLinks.length).toBe(0)
  })

  it('JSON 格式用 .json 扩展名 + 非法文件名字符被替换', async () => {
    mockedStorage.loadMessages.mockResolvedValue([{ id: 'm1', role: 'user', content: 'x', timestamp: 1 }] as never)
    mockedStorage.loadSessionMeta.mockResolvedValue({ title: 'a/b:c', tags: [], pinned: false } as never)
    mockedExport.exportByFormat.mockReturnValue('{}')

    const filename = await sessionCapability.exportSession('sess-1', 'json')
    expect(filename).toBe('RMFOOD-a_b_c.json')
    expect(mockedExport.exportByFormat).toHaveBeenCalledWith(expect.any(Array), 'json')
  })

  it('exportService 抛错时返回 null 不崩溃', async () => {
    mockedStorage.loadMessages.mockResolvedValue([{ id: 'm1', role: 'user', content: 'x', timestamp: 1 }] as never)
    mockedStorage.loadSessionMeta.mockResolvedValue({ title: 't', tags: [], pinned: false } as never)
    mockedExport.exportByFormat.mockImplementation(() => { throw new Error('boom') })

    const filename = await sessionCapability.exportSession('sess-1', 'markdown')
    expect(filename).toBeNull()
    expect(createdLinks.length).toBe(0)
  })
})
