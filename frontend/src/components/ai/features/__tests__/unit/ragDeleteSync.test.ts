/**
 * R-6 回归单测：删除后的列表状态同步
 *
 * 覆盖两处修复：
 * 1. `removeDocumentFromListResponse` —— 乐观移除（行立即消失 + summary 立即下调）
 * 2. `deleteDocument` —— 删除请求必须带放宽后的超时，避免 30s 全局超时把
 *    「后端慢」误判成「删除失败」并触发 mutation 重试（导致行滞留 60s）
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { RAGDocument, RAGDocumentsResponse } from '@/api/rag'

const mockDelete = vi.fn()

vi.mock('@/api/client', () => ({
  default: { delete: mockDelete },
}))

const { removeDocumentFromListResponse, deleteDocument } = await import('@/api/rag')

const PROBE: RAGDocument = {
  filename: '0-r6-probe.txt',
  latest_version: 1,
  total_versions: 1,
  chunks: 7,
  created_at: '2026-12-21T00:00:00+00:00',
  display_name: '0 R6 Probe',
  category: 'upload',
  dynasty: null,
  author: null,
  is_protected: false,
  updated_at: '2026-12-21T00:00:00+00:00',
  size_bytes: 100,
}

const SEED: RAGDocument = {
  filename: 'food_homology_catalog.md',
  latest_version: 2,
  total_versions: 3,
  chunks: 512,
  created_at: null,
  display_name: '药食同源目录（2024版·106种）',
  category: 'seed',
  dynasty: null,
  author: null,
  is_protected: true,
  updated_at: null,
  size_bytes: null,
}

function makeResponse(): RAGDocumentsResponse {
  return {
    documents: [PROBE, SEED],
    summary: { seed: 1, ancient_book: 0, upload: 1, total_chunks: 519 },
  }
}

describe('removeDocumentFromListResponse（R-6 乐观移除）', () => {
  it('移除目标文档，行立即从列表中消失', () => {
    const next = removeDocumentFromListResponse(makeResponse(), PROBE.filename)
    expect(next?.documents.map((d) => d.filename)).toEqual([SEED.filename])
  })

  it('同时下调对应分类计数与总块数（统计条不再短暂多算一篇）', () => {
    const next = removeDocumentFromListResponse(makeResponse(), PROBE.filename)
    expect(next?.summary).toEqual({ seed: 1, ancient_book: 0, upload: 0, total_chunks: 512 })
  })

  it('不改动原响应对象（react-query 依赖不可变更新）', () => {
    const original = makeResponse()
    const snapshot = JSON.parse(JSON.stringify(original))
    removeDocumentFromListResponse(original, PROBE.filename)
    expect(original).toEqual(snapshot)
  })

  it('文档不在列表里时原样返回同一引用（避免无谓重渲染）', () => {
    const original = makeResponse()
    expect(removeDocumentFromListResponse(original, 'not-there.md')).toBe(original)
  })

  it('response 为空时安全返回', () => {
    expect(removeDocumentFromListResponse(undefined, PROBE.filename)).toBeUndefined()
  })

  it('缺少 summary 时仍能移除文档', () => {
    const next = removeDocumentFromListResponse({ documents: [PROBE, SEED] }, PROBE.filename)
    expect(next?.documents).toHaveLength(1)
    expect(next?.summary).toBeUndefined()
  })

  it('计数不会被减成负数', () => {
    const next = removeDocumentFromListResponse(
      { documents: [PROBE], summary: { seed: 0, ancient_book: 0, upload: 0, total_chunks: 0 } },
      PROBE.filename,
    )
    expect(next?.summary).toEqual({ seed: 0, ancient_book: 0, upload: 0, total_chunks: 0 })
  })
})

describe('deleteDocument（R-6 超时放宽）', () => {
  beforeEach(() => {
    mockDelete.mockReset()
    mockDelete.mockResolvedValue({ data: { status: 'deleted' } })
  })

  it('删除请求使用 ≥120s 的超时，避免 30s 全局超时误判为失败并触发重试', async () => {
    await deleteDocument('uploads/我的笔记.md')
    expect(mockDelete).toHaveBeenCalledTimes(1)
    const [url, config] = mockDelete.mock.calls[0] as [string, { timeout?: number }]
    expect(url).toBe('/rag/documents/uploads%2F%E6%88%91%E7%9A%84%E7%AC%94%E8%AE%B0.md')
    expect(config?.timeout).toBeGreaterThanOrEqual(120_000)
  })
})
