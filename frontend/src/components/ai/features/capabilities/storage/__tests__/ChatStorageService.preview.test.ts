/**
 * ChatStorageService — 末条消息预览剥 Markdown 回归测试（P2 修复 #2）
 *
 * 锁定：listSessions 派生 lastMessage 时先剥 Markdown 语法 + 折叠换行再截断，
 * 而非裸 `content.slice(0, 50)`。此前长公式/表格预览会出现 `###`/`|`/半截 `**`/未闭合反引号。
 *
 * buildMessagePreview 为模块私有函数，此处通过 listSessions（消费 buildMessagePreview 的持久层入口）间接锁定。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

// 注意：vi.mock 路径相对**测试文件**解析。本文件在 capabilities/storage/__tests__/，
// 到 features/services 需三级上行；且必须与 ChatStorageService.ts 内的 import 解析到同一模块实例。
vi.mock('../../../services/chatHistoryStorage', () => ({
  chatHistoryStorage: { getAllSessions: vi.fn() },
}))
// storageService 在模块顶层被导入（localStorage 缓存层）；listSessions 不走它，但需 mock 避免副作用
vi.mock('../../../services/storageService', () => ({
  storageService: { get: vi.fn(() => null), set: vi.fn() },
}))

import { chatStorageService } from '../ChatStorageService'
import { chatHistoryStorage } from '../../../services/chatHistoryStorage'

const mockedGetAll = vi.mocked(chatHistoryStorage.getAllSessions)

const baseMeta = {
  topic: 'knowledge' as never,
  tags: [] as string[],
  pinned: false,
  createdAt: 0,
  updatedAt: 0,
  messageCount: 1,
}

describe('ChatStorageService.listSessions — lastMessage 剥 Markdown', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('剥离标题 #、表格 |、强调 **、行内反引号、链接语法', async () => {
    const mdContent =
      '### 方解\n| 成分 | 克重 |\n**茯苓** `三萜` 详见 [文献](http://example.com/x)'
    mockedGetAll.mockResolvedValue([
      {
        id: 's1',
        title: '方解会话',
        messages: [{ id: 'm1', role: 'assistant', content: mdContent, timestamp: 1 }],
        metadata: { ...baseMeta, messageCount: 1 },
      },
    ] as never)

    const [summary] = await chatStorageService.listSessions()

    expect(summary.lastMessage).toBeTruthy()
    // 不残留 markdown 标记字符
    expect(summary.lastMessage).not.toMatch(/[#|*`]/)
    expect(summary.lastMessage).not.toContain('http')
    expect(summary.lastMessage).not.toContain('](')
    // 关键正文词仍在（剥语法不删内容）
    expect(summary.lastMessage).toContain('方解')
    expect(summary.lastMessage).toContain('茯苓')
    expect(summary.lastMessage).toContain('三萜')
  })

  it('折叠换行为空格且截断 ≤50 字', async () => {
    const long = '这是一条很长的纯文本消息，'.repeat(10) // 远超 50 字
    mockedGetAll.mockResolvedValue([
      {
        id: 's2',
        title: '长会话',
        messages: [{ id: 'm1', role: 'user', content: long, timestamp: 1 }],
        metadata: { ...baseMeta, messageCount: 1 },
      },
    ] as never)

    const [summary] = await chatStorageService.listSessions()

    expect(summary.lastMessage.length).toBeLessThanOrEqual(50)
    expect(summary.lastMessage).not.toContain('\n')
  })

  it('围栏代码块 ``` 不残留半截反引号', async () => {
    mockedGetAll.mockResolvedValue([
      {
        id: 's3',
        title: '代码会话',
        messages: [
          {
            id: 'm1',
            role: 'assistant',
            content: '结论如下\n```python\nprint("hi")\n```',
            timestamp: 1,
          },
        ],
        metadata: { ...baseMeta, messageCount: 1 },
      },
    ] as never)

    const [summary] = await chatStorageService.listSessions()

    expect(summary.lastMessage).not.toContain('```')
    expect(summary.lastMessage).not.toMatch(/`/)
  })

  it('空会话（无消息）lastMessage 为空串', async () => {
    mockedGetAll.mockResolvedValue([
      {
        id: 's4',
        title: '空会话',
        messages: [],
        metadata: { ...baseMeta, messageCount: 0 },
      },
    ] as never)

    const [summary] = await chatStorageService.listSessions()
    expect(summary.lastMessage).toBe('')
  })
})
