/**
 * 第42批 P0 诚信降级（文献伪引用）回归测试
 *
 * 背景：学术研发报告的内置 LITERATURE_DATABASE（academicReportService.ts:18，24 条带 DOI
 * 文献）经 CrossRef API 逐条核验，发现**全部 24 条为编造伪引用**：
 *   - 0/24 作者名匹配真实 DOI（作者名是模板化假名：14 个最常见姓+单字母首字母轮转）
 *   - 真实存在的 DOI 也指向**完全无关论文**（如"黄芪综述"挂的 DOI 真身是"Sauropus
 *     androgynus 植化毒理综述"；"黄芪多糖免疫调节"挂的 DOI 真身是"蚯蚓血红蛋白稳定性"）
 *   - 10/24 DOI 本身不存在（NOT_FOUND）
 * 把伪引用渲染成完整学术格式（作者.标题[J].期刊...DOI）进导出报告"参考文献"=学术不端。
 *
 * 修复：文献综述段 + 参考文献段剥离伪引用渲染，整段诚实降级为"文献待核验"，仅保留可
 * 核验的权威来源（药典/目录）。绝不编造替换（用另一个编造替换现有编造=换汤不换药）。
 *
 * 本测试锁定降级后：导出 Markdown 不再出现伪引用格式（编造作者.标题[J]...DOI），
 * 且出现诚实降级标注（文献待核验）。
 */
import { describe, it, expect } from 'vitest'
import AcademicReportV2 from '@/services/academicReportServiceV2'
import type { AICandidate } from '@/api/ai'

/** 真实后端候选的最小可用形状（含多味药材，触发文献综述/参考文献渲染） */
const makeCandidate = (): AICandidate => ({
  id: 'ga_lit_test',
  name: '配方方案1',
  formula_name: '优化配方-1（增强免疫）',
  herb_combination: [
    { name: '黄芪', dosage: '12g', role: '君' },
    { name: '党参', dosage: '10g', role: '臣' },
    { name: '茯苓', dosage: '9g', role: '佐' },
  ],
  peptide_candidates: [],
  overall_score: 0.66,
  synergy_score: 0.5,
  taste_score: 0.6,
  stability_score: 0.8,
  safety_score: 0.9,
  safety_passed: true,
  effects: ['增强免疫'],
  generated_by: 'ga_optimizer',
} as unknown as AICandidate)

describe('P0 诚信降级：文献伪引用不再渲染', () => {
  it('导出 Markdown 不含编造伪引用格式（作者.标题[J].期刊...DOI）', async () => {
    const report = new AcademicReportV2(makeCandidate(), ['增强免疫'])
    await report.generateReport()
    const md = report.exportMarkdown()

    // 伪引用典型格式：`作者. 标题[J]. 期刊, 年, 卷(页). DOI: ...`（LITERATURE_DATABASE 渲染）
    // 降级后不得出现任何 `[J].` 期刊论文引用 + `DOI:` 组合（药典[M]/目录[S] 是合法权威来源，保留）
    expect(md).not.toMatch(/\[J\]\..*DOI:/)
    // 编造作者模板名（如 "Zhang Y, Li X, Wang H"）不得出现在参考文献
    expect(md).not.toMatch(/Zhang Y, Li X, Wang H|Liu J, Chen S, Yang M|Wang Q, Zhang L, Liu Y/)
  })

  it('导出 Markdown 含诚实降级标注（文献待核验）', async () => {
    const report = new AcademicReportV2(makeCandidate(), ['增强免疫'])
    await report.generateReport()
    const md = report.exportMarkdown()

    // 诚实降级标注：说明内置文献库经核验存在不实引用风险、已降级、需人工补充经核验真实文献
    expect(md).toMatch(/文献证据待核验|文献条目待核验|未经核验/)
  })

  it('参考文献仅保留可核验权威来源（药典/目录），不含伪期刊论文条目', async () => {
    const report = new AcademicReportV2(makeCandidate(), ['增强免疫'])
    await report.generateReport()
    const md = report.exportMarkdown()

    // 权威来源（药典[M]/目录[S]）应保留
    expect(md).toMatch(/中华人民共和国药典/)
    expect(md).toMatch(/药食同源物品目录/)
  })
})