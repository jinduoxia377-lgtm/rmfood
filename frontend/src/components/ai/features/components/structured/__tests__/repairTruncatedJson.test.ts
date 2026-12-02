/**
 * repairTruncatedJson 针对真实截断数据的回归测试
 *
 * 数据来源：frontend/src/components/ai/features/components/structured/__tests__/truncated-fixtures.json
 * （从 chat_messages 表提取的 role='assistant' 且 content LIKE '```json%' 的截断/残缺配方卡，
 *  共 7 条：id = 875, 893, 897, 899, 923, 935, 963）
 *
 * 背景：旧 repairTruncatedJson 先补 `}`/`]` 再补 `"`，导致「字符串中间截断」的 JSON
 * 永远修复失败，前端只能显示「不完整的 JSON 数据」警告。本测试保证新逻辑能修复
 * 这些真实残缺内容为可解析且含 blocks 的 JSON。
 */
import { describe, it, expect } from 'vitest'
import { repairTruncatedJson, recoverBlocksFromBrokenJson } from '../utils'
import fixtures from './truncated-fixtures.json'

interface Fixture {
  id: number
  content: string
}

const truncated = fixtures as unknown as Fixture[]

describe('repairTruncatedJson (真实截断 fixtures)', () => {
  it('fixtures 应至少包含 7 条真实截断数据', () => {
    expect(truncated.length).toBeGreaterThanOrEqual(7)
    expect(truncated.every(f => f.content.startsWith('```json'))).toBe(true)
  })

  it.each(truncated.filter(f => f.id !== 875))('id=$id 应被修复为可解析且含非空 blocks 的 JSON', ({ id, content }) => {
    const repaired = repairTruncatedJson(content)
    // 修复必须成功（非 null）
    expect(repaired, `id=${id} 修复失败，返回 null`).not.toBeNull()
    const parsed = JSON.parse(repaired as string) as { blocks?: unknown[] }
    // 必须含非空 blocks（否则前端无法渲染为配方卡）
    expect(parsed.blocks, `id=${id} 修复后 blocks 缺失或为空`).toBeDefined()
    expect((parsed.blocks as unknown[]).length).toBeGreaterThan(0)
  })

  it('id=875（深层漏闭括号的畸形输出）应由块级恢复渲染为配方卡，而非降级为文本', () => {
    const fx = truncated.find(f => f.id === 875)
    expect(fx).toBeDefined()
    // 整体修复失败 → repairTruncatedJson 返回 null
    expect(repairTruncatedJson(fx!.content)).toBeNull()
    // 但块级恢复应成功提取出完整 blocks 并渲染为配方卡
    const recovered = recoverBlocksFromBrokenJson(fx!.content)
    expect(recovered).not.toBeNull()
    expect((recovered!.blocks as unknown[]).length).toBeGreaterThan(0)
    // 标题也应恢复
    expect(recovered!.title).toBeTruthy()
  })

  it.each(truncated)('块级恢复 id=$id 应能提取出非空 blocks（全部 7 条真实数据）', ({ content }) => {
    const recovered = recoverBlocksFromBrokenJson(content)
    expect(recovered).not.toBeNull()
    expect((recovered!.blocks as unknown[]).length).toBeGreaterThan(0)
  })

  it('已完整的 JSON 不应被误改（保持原样可解析）', () => {
    const complete = '{"responseType":"recommendation","title":"测试","blocks":[{"type":"header","data":{"title":"t"}}]}'
    expect(repairTruncatedJson(complete)).toBe(complete)
  })

  it('纯文本（无 JSON）应返回 null', () => {
    expect(repairTruncatedJson('这是一段普通的中文回答文本，不含任何 JSON。')).toBeNull()
    expect(recoverBlocksFromBrokenJson('这是一段普通的中文回答文本，不含任何 JSON。')).toBeNull()
  })
})
