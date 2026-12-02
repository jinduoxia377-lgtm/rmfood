/**
 * reportExporter 单元测试：验证内容完整导出（Markdown/HTML/Word/CSV/JSON）
 * 覆盖全部章节、中文 UTF-8 不乱码、空数据优雅处理、协同六维「待评估」诚实呈现。
 */
import { describe, it, expect } from 'vitest'
import type { ProfessionalReport } from '@/types/ai.types'
import {
  generateReportMarkdown,
  generateReportHTML,
  generateReportWordHtml,
  generateReportCSV,
  generateReportJSON,
  buildExportBasename,
  sanitizeReportFilename,
  flattenSection,
} from '../../utils/reportExporter'

const report: ProfessionalReport = {
  id: 'r1',
  title: '补气方报告',
  generatedAt: new Date('2026-01-01T08:00:00'),
  version: '1.0.0',
  sections: [
    { id: 'cover', type: 'cover', title: '封面', order: 0, content: { subtitle: '专业配方分析报告', version: '1.0.0', confidence: 0.9, ingredientCount: 2 } },
    {
      id: 'executive-summary', type: 'executive-summary', title: '执行摘要', order: 1,
      content: { formulaName: '补气方', summary: '复杂配方', keyFindings: ['成分总数: 2种'], recommendationScore: 90, ingredientCount: 2, sources: ['食材'], totalDosage: 25 },
    },
    {
      id: 'formula-details', type: 'formula-details', title: '配方详情', order: 2,
      content: {
        formulaData: { title: '补气方', ingredients: [{ name: '黄芪', amount: 15, unit: 'g', source: '食材' }, { name: '当归', amount: 10, unit: 'g', source: '药食同源' }], totalAmount: 25 },
        statistics: { '成分总数': '2 种' },
      },
    },
    {
      id: 'ingredient-analysis', type: 'ingredient-analysis', title: '成分分析', order: 3,
      content: { ingredients: [{ name: '黄芪', amount: 15, unit: 'g', description: '补气', mechanism: '待验证', references: ['来源消息: m1'] }] },
    },
    {
      id: 'synergy-assessment', type: 'synergy-assessment', title: '协同效应评估', order: 4,
      content: {
        radarData: [{ id: 's1', name: '补气方', scores: [{ dimension: 'synergyStrength', value: 0 }] }],
        mechanismDescription: '当前协同六维评分均为待评估占位',
        warnings: ['当归：经期慎用'],
      },
    },
    {
      id: 'recommendations', type: 'recommendations', title: '建议与结论', order: 5,
      content: { targetAudience: ['气虚人群'], usageInstructions: ['遵医嘱'], precautions: ['不能替代医师诊断'] },
    },
    {
      id: 'appendix', type: 'appendix', title: '附录', order: 6,
      content: { references: ['分析方法: RMFOOD v5.0'], glossary: [{ term: '药食同源', definition: '既可食品又可药用' }], dataSource: 'AI 分析引擎' },
    },
  ],
  metadata: { projectName: 'RMFOOD 配方平台' },
}

describe('reportExporter 内容完整导出', () => {
  it('Markdown 覆盖全部 7 个章节标题', () => {
    const md = generateReportMarkdown(report)
    for (const s of report.sections) {
      expect(md).toContain(`## ${s.title}`)
    }
    // 中文不乱码
    expect(md).toContain('补气方报告')
    expect(md).toContain('黄芪')
  })

  it('Markdown 呈现配方成分表格与协同「待评估」诚实标注', () => {
    const md = generateReportMarkdown(report)
    expect(md).toContain('| 成分 | 用量 |')
    expect(md).toContain('待评估（0，非实测）')
    expect(md).toContain('当归：经期慎用')
  })

  it('HTML 含 UTF-8 charset 与全部章节，且转义 < >', () => {
    const html = generateReportHTML(report, { forPrint: true })
    expect(html).toContain('charset="UTF-8"')
    expect(html).toContain('补气方报告')
    expect(html).toContain('window.print()')
    for (const s of report.sections) {
      expect(html).toContain(s.title)
    }
  })

  it('HTML 对章节文本中的特殊字符做转义', () => {
    const withAngle: ProfessionalReport = {
      ...report,
      sections: [{ id: 'cover', type: 'cover', title: '封面', order: 0, content: { subtitle: '<script>alert(1)</script>' } }],
    }
    const html = generateReportHTML(withAngle)
    expect(html).toContain('&lt;script&gt;')
    expect(html).not.toContain('<script>alert(1)</script>')
  })

  it('Word(.doc 兼容 HTML) 含 Word 命名空间与全部章节', () => {
    const doc = generateReportWordHtml(report)
    expect(doc).toContain('urn:schemas-microsoft-com:office:word')
    expect(doc).toContain('charset="UTF-8"')
    expect(doc).toContain('协同效应评估')
  })

  it('CSV 带 UTF-8 BOM 且成分行完整', () => {
    const csv = generateReportCSV(report)
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    expect(csv).toContain('补气方报告')
    expect(csv).toContain('黄芪')
    expect(csv).toContain('协同效应评估')
  })

  it('JSON 完整序列化报告（中文不转义）', () => {
    const json = generateReportJSON(report)
    const parsed = JSON.parse(json)
    expect(parsed.title).toBe('补气方报告')
    expect(parsed.sections).toHaveLength(7)
    expect(json).toContain('补气方') // ensure_ascii=false 语义
  })

  it('空数据优雅处理：空 sections / 空 content 不抛错', () => {
    const empty: ProfessionalReport = {
      id: 'r0', title: '空报告', generatedAt: new Date(), version: '1.0.0',
      sections: [{ id: 'cover', type: 'cover', title: '封面', order: 0, content: {} }],
      metadata: {},
    }
    expect(() => generateReportMarkdown(empty)).not.toThrow()
    expect(() => generateReportHTML(empty)).not.toThrow()
    expect(() => generateReportCSV(empty)).not.toThrow()
    expect(() => generateReportWordHtml(empty)).not.toThrow()
    expect(generateReportMarkdown(empty)).toContain('空报告')
    // 完全空 sections
    const noSections = { ...empty, sections: [] }
    expect(() => generateReportMarkdown(noSections)).not.toThrow()
  })

  it('flattenSection 对协同六维 value=0 标注「待评估」不编造', () => {
    const blocks = flattenSection(report.sections[4])
    const table = blocks.find(b => b.kind === 'table')
    expect(table).toBeDefined()
    if (table && table.kind === 'table') {
      const flat = table.rows.flat().join('|')
      expect(flat).toContain('待评估')
    }
  })

  it('文件名清洗非法字符并保留中文', () => {
    expect(sanitizeReportFilename('补气/方:报告')).toBe('补气_方_报告')
    expect(buildExportBasename(report)).toContain('补气方报告_报告_')
  })
})
