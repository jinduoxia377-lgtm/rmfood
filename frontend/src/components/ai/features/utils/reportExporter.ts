/**
 * reportExporter.ts - 专业报告「内容完整」客户端导出器
 *
 * 与 useReportGenerator 内的 requestReportExport（后端端点，仅含成分+功效）互补：
 * 后端 /reports/explainability/* 只接收 ingredients + target_effects，导出的 PDF/DOCX/MD
 * 并不包含报告的全部章节（封面/执行摘要/配方详情/成分分析/协同/建议/附录）。
 * 本模块直接遍历 ProfessionalReport.sections，把「弹窗里看到的所有章节」完整落到文件，
 * 供 Markdown / HTML(打印→PDF) / Word(.doc 兼容 HTML) / CSV / JSON 使用。
 *
 * 诚实化：协同雷达六维、稳定性/合规性/成本等「待实测」维度，导出时按原值呈现
 * （0 或 null 一律标注「待实测/待评估」），绝不编造看似专业的实测分数。
 *
 * 零重型依赖：Markdown/HTML/CSV/JSON 用原生字符串；Word 走 .doc 兼容 HTML
 * （Word/WPS 可直接打开），无需 docx/exceljs 等大包。
 */

import type { ProfessionalReport, ReportSection } from '@/types/ai.types'
import { logger } from '@/utils/safeLogger'

// ===== 文件名 =====

/** 清洗导出文件名（去路径非法字符），复用与 hook 一致的规则 */
export function sanitizeReportFilename(name: string): string {
  return name.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 80) || '配方报告'
}

/** 生成「名称_报告_YYYYMMDD」形式的导出基名 */
export function buildExportBasename(report: ProfessionalReport | null): string {
  const name = report?.title || '配方报告'
  const d = new Date()
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
  return `${sanitizeReportFilename(name)}_报告_${stamp}`
}

/** 触发浏览器下载 Blob（UTF-8） */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

// ===== 章节内容扁平化 =====

/** 一个扁平化的内容块，供 Markdown / HTML / CSV 统一渲染 */
export type ExportBlock =
  | { kind: 'para'; text: string }
  | { kind: 'kv'; entries: [string, string][] }
  | { kind: 'list'; items: string[]; ordered?: boolean }
  | { kind: 'table'; headers: string[]; rows: string[][]; caption?: string }

/** 把 section.content（形状随章节类型而异）尽力扁平化为 ExportBlock[] */
export function flattenSection(section: ReportSection): ExportBlock[] {
  const c = section.content
  if (c == null) return [{ kind: 'para', text: '' }]
  // 纯字符串章节：按行输出
  if (typeof c === 'string') {
    const lines = c.split('\n').map(l => l.trim()).filter(Boolean)
    return lines.length ? [{ kind: 'list', items: lines }] : [{ kind: 'para', text: '' }]
  }
  if (typeof c !== 'object') return [{ kind: 'para', text: String(c) }]

  const blocks: ExportBlock[] = []

  // 封面
  if (section.type === 'cover') {
    const entries: [string, string][] = []
    if (c.subtitle) entries.push(['副标题', String(c.subtitle)])
    if (c.generatedAt) entries.push(['生成时间', String(c.generatedAt)])
    if (c.version) entries.push(['报告版本', String(c.version)])
    if (typeof c.confidence === 'number') entries.push(['识别置信度', `${(c.confidence * 100).toFixed(1)}%`])
    if (typeof c.ingredientCount === 'number') entries.push(['成分数量', `${c.ingredientCount} 种`])
    if (entries.length) blocks.push({ kind: 'kv', entries })
    return blocks
  }

  // 执行摘要
  if (section.type === 'executive-summary') {
    if (c.formulaName) blocks.push({ kind: 'para', text: `配方名称：${c.formulaName}` })
    if (typeof c.summary === 'string' && c.summary) blocks.push({ kind: 'para', text: c.summary })
    if (Array.isArray(c.keyFindings) && c.keyFindings.length) {
      blocks.push({ kind: 'list', items: c.keyFindings.map(String) })
    }
    const kv: [string, string][] = []
    if (typeof c.recommendationScore === 'number') kv.push(['推荐指数', `${c.recommendationScore}%（基于识别置信度的启发式估计，非实测）`])
    if (typeof c.ingredientCount === 'number') kv.push(['成分数量', `${c.ingredientCount} 种`])
    if (Array.isArray(c.sources) && c.sources.length) kv.push(['来源类型', c.sources.join('、')])
    if (typeof c.totalDosage === 'number' && c.totalDosage > 0) kv.push(['总用量', `${c.totalDosage.toFixed(1)} g`])
    if (kv.length) blocks.push({ kind: 'kv', entries: kv })
    return blocks
  }

  // 配方详情：formulaData.ingredients 表格 + statistics
  if (section.type === 'formula-details') {
    const fd = c.formulaData
    if (fd?.description) blocks.push({ kind: 'para', text: String(fd.description) })
    if (Array.isArray(fd?.ingredients) && fd.ingredients.length) {
      const headers = ['成分', '用量', '单位', '来源/类别', '功效']
      const rows = fd.ingredients.map((ing: Record<string, unknown>) => [
        String(ing.name ?? ''),
        ing.amount != null ? String(ing.amount) : '',
        String(ing.unit ?? ''),
        String(ing.source ?? ''),
        String(ing.role ?? ing.efficacy ?? ''),
      ])
      blocks.push({ kind: 'table', headers, rows, caption: '配方成分表' })
    }
    if (c.statistics && typeof c.statistics === 'object') {
      const entries = Object.entries(c.statistics as Record<string, unknown>).map(
        ([k, v]) => [k, String(v)] as [string, string],
      )
      if (entries.length) blocks.push({ kind: 'kv', entries })
    }
    if (!fd && !c.statistics) blocks.push({ kind: 'para', text: '（暂无配方数据）' })
    return blocks
  }

  // 成分分析：ingredients 明细
  if (section.type === 'ingredient-analysis') {
    const ings = Array.isArray(c.ingredients) ? c.ingredients : []
    if (!ings.length) return [{ kind: 'para', text: '（暂无成分分析数据）' }]
    const headers = ['成分', '用量', '药理作用', '作用机制']
    const rows = ings.map((ing: Record<string, unknown>) => [
      String(ing.name ?? ''),
      ing.amount != null ? `${ing.amount}${ing.unit ?? ''}` : '',
      String(ing.description ?? ''),
      String(ing.mechanism ?? ''),
    ])
    blocks.push({ kind: 'table', headers, rows, caption: '成分分析' })
    // 逐条参考文献（表格放不下）
    const refs: string[] = []
    ings.forEach((ing: Record<string, unknown>) => {
      if (Array.isArray(ing.references) && ing.references.length) {
        refs.push(`${ing.name}：${ing.references.map(String).join('；')}`)
      }
    })
    if (refs.length) blocks.push({ kind: 'list', items: refs })
    return blocks
  }

  // 协同效应评估：诚实呈现「待评估」雷达 + 说明 + 警告
  if (section.type === 'synergy-assessment') {
    if (typeof c.mechanismDescription === 'string' && c.mechanismDescription) {
      blocks.push({ kind: 'para', text: c.mechanismDescription })
    }
    if (Array.isArray(c.radarData) && c.radarData.length) {
      const headers = ['评估维度', '评分']
      const rows: string[][] = []
      c.radarData.forEach((r: { scores?: { dimension: string; value: number }[] }) => {
        ;(r.scores ?? []).forEach(s => {
          rows.push([s.dimension, s.value === 0 ? '待评估（0，非实测）' : String(s.value)])
        })
      })
      if (rows.length) blocks.push({ kind: 'table', headers, rows, caption: '协同六维（待实测/待评估）' })
    }
    if (Array.isArray(c.warnings) && c.warnings.length) {
      blocks.push({ kind: 'list', items: c.warnings.map(String) })
    }
    return blocks
  }

  // 建议与结论
  if (section.type === 'recommendations') {
    if (Array.isArray(c.targetAudience) && c.targetAudience.length) {
      blocks.push({ kind: 'para', text: `目标人群：${c.targetAudience.join('、')}` })
    }
    if (Array.isArray(c.usageInstructions) && c.usageInstructions.length) {
      blocks.push({ kind: 'list', items: c.usageInstructions.map(String), ordered: true })
    }
    if (c.storageConditions) blocks.push({ kind: 'para', text: String(c.storageConditions) })
    if (Array.isArray(c.precautions) && c.precautions.length) {
      blocks.push({ kind: 'list', items: c.precautions.map(String) })
    }
    return blocks
  }

  // 附录
  if (section.type === 'appendix') {
    if (Array.isArray(c.references) && c.references.length) {
      blocks.push({ kind: 'list', items: c.references.map(String), ordered: true })
    }
    if (Array.isArray(c.glossary) && c.glossary.length) {
      blocks.push({
        kind: 'table',
        headers: ['术语', '释义'],
        rows: c.glossary.map((g: { term: string; definition: string }) => [String(g.term), String(g.definition)]),
        caption: '术语表',
      })
    }
    if (c.dataSource) blocks.push({ kind: 'para', text: `数据来源：${c.dataSource}` })
    return blocks
  }

  // 兜底：遍历未知对象的标量字段
  const entries: [string, string][] = []
  for (const [k, v] of Object.entries(c as Record<string, unknown>)) {
    if (v == null) continue
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') entries.push([k, String(v)])
    else if (Array.isArray(v) && v.every(x => typeof x === 'string' || typeof x === 'number')) {
      blocks.push({ kind: 'list', items: v.map(String) })
    }
  }
  if (entries.length) blocks.push({ kind: 'kv', entries })
  return blocks.length ? blocks : [{ kind: 'para', text: '' }]
}

function sectionBlocks(report: ProfessionalReport): { section: ReportSection; blocks: ExportBlock[] }[] {
  const sections = [...(report.sections ?? [])].sort((a, b) => a.order - b.order)
  return sections.map(section => ({ section, blocks: flattenSection(section) }))
}

// ===== Markdown =====

/** 生成内容完整的 Markdown 文档 */
export function generateReportMarkdown(report: ProfessionalReport): string {
  const out: string[] = []
  out.push(`# ${report.title}`, '')
  out.push(`> 生成时间：${new Date(report.generatedAt).toLocaleString('zh-CN')}\u3000报告版本：${report.version ?? '1.0.0'}`, '')
  out.push('> 说明：本报告由 RMFOOD 配方平台 AI 分析引擎自动生成，仅供参考，不能替代医师诊断与治疗。', '')

  for (const { section, blocks } of sectionBlocks(report)) {
    out.push(`## ${section.title}`, '')
    for (const b of blocks) {
      switch (b.kind) {
        case 'para':
          out.push(b.text, '')
          break
        case 'kv':
          for (const [k, v] of b.entries) out.push(`- **${k}**：${v}`)
          out.push('')
          break
        case 'list':
          b.items.forEach((it, i) => out.push(b.ordered ? `${i + 1}. ${it}` : `- ${it}`))
          out.push('')
          break
        case 'table':
          if (b.caption) out.push(`**${b.caption}**`, '')
          out.push(`| ${b.headers.join(' | ')} |`)
          out.push(`| ${b.headers.map(() => '---').join(' | ')} |`)
          for (const row of b.rows) out.push(`| ${row.map(cell => cell.replace(/\|/g, '\\|')).join(' | ')} |`)
          out.push('')
          break
      }
    }
  }
  return out.join('\n')
}

// ===== HTML（打印 → PDF，也用于 .doc 兼容导出）=====

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** 渲染单个 block 为 HTML 片段 */
function blockToHtml(b: ExportBlock): string {
  switch (b.kind) {
    case 'para':
      return `<p>${escapeHtml(b.text)}</p>`
    case 'kv':
      return `<dl class="kv">${b.entries.map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`).join('')}</dl>`
    case 'list': {
      const tag = b.ordered ? 'ol' : 'ul'
      return `<${tag}>${b.items.map(it => `<li>${escapeHtml(it)}</li>`).join('')}</${tag}>`
    }
    case 'table': {
      const caption = b.caption ? `<caption>${escapeHtml(b.caption)}</caption>` : ''
      const thead = `<thead><tr>${b.headers.map(h => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>`
      const tbody = `<tbody>${b.rows.map(r => `<tr>${r.map(cell => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')}</tbody>`
      return `<table>${caption}${thead}${tbody}</table>`
    }
  }
}

/**
 * 生成内容完整、带打印样式的独立 HTML 文档（UTF-8，中文不乱码）。
 * usedForPrint=true 时内嵌「打印」按钮并做打印分页优化，供浏览器「打印→另存为 PDF」。
 */
export function generateReportHTML(report: ProfessionalReport, opts?: { forPrint?: boolean }): string {
  const forPrint = opts?.forPrint ?? true
  const body = sectionBlocks(report)
    .map(({ section, blocks }) => {
      const inner = blocks.map(blockToHtml).join('\n')
      return `<section class="rpt-section"><h2>${escapeHtml(section.title)}</h2>${inner}</section>`
    })
    .join('\n')

  const printBtn = forPrint
    ? `<div class="no-print toolbar"><button onclick="window.print()">🖨️ 打印 / 另存为 PDF</button></div>`
    : ''

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(report.title)}</title>
<style>
  body { font-family: "Microsoft YaHei", "PingFang SC", sans-serif; font-size: 14px; color: #222; margin: 40px auto; max-width: 860px; line-height: 1.7; }
  h1 { border-bottom: 2px solid #2c6e49; padding-bottom: 10px; color: #2c6e49; }
  h2 { color: #2c6e49; margin-top: 32px; }
  .rpt-section { margin-bottom: 28px; page-break-inside: avoid; }
  .meta { color: #666; font-size: 13px; }
  .disclaimer { background: #f6f8f6; border-left: 4px solid #2c6e49; padding: 10px 14px; color: #555; font-size: 13px; }
  table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 13px; }
  th, td { border: 1px solid #ddd; padding: 7px 9px; text-align: left; }
  th { background: #2c6e49; color: #fff; }
  caption { caption-side: top; text-align: left; font-weight: bold; padding: 4px 0; }
  dl.kv { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 8px; }
  dl.kv > div { background: #fafafa; border: 1px solid #eee; border-radius: 6px; padding: 8px 10px; }
  dl.kv dt { font-weight: bold; color: #2c6e49; font-size: 12px; }
  dl.kv dd { margin: 2px 0 0; }
  ul, ol { padding-left: 22px; }
  .toolbar { text-align: right; margin-bottom: 16px; }
  .toolbar button { padding: 8px 16px; background: #2c6e49; color: #fff; border: none; border-radius: 6px; cursor: pointer; font-size: 14px; }
  @media print {
    body { margin: 0; max-width: none; }
    .no-print { display: none !important; }
    .rpt-section { page-break-inside: avoid; }
  }
</style>
</head>
<body>
${printBtn}
<h1>${escapeHtml(report.title)}</h1>
<p class="meta">生成时间：${escapeHtml(new Date(report.generatedAt).toLocaleString('zh-CN'))}\u3000|\u3000报告版本：${escapeHtml(report.version ?? '1.0.0')}</p>
<p class="disclaimer">说明：本报告由 RMFOOD 配方平台 AI 分析引擎自动生成，仅供参考，不能替代医师诊断与治疗；标注「待实测/待评估」的维度尚无实测数据，未予编造。</p>
${body}
</body>
</html>`
}

// ===== Word（.doc 兼容 HTML）=====

/**
 * 生成 Word 可打开的 .doc（实为带 Word 命名空间的 HTML）。
 * 零依赖方案：Word/WPS 能直接打开并在另存时保留标题/表格结构。中文靠 UTF-8 charset 保证不乱码。
 */
export function generateReportWordHtml(report: ProfessionalReport): string {
  const inner = sectionBlocks(report)
    .map(({ section, blocks }) => {
      const innerBlocks = blocks
        .map(b => (b.kind === 'para' ? `<p>${escapeHtml(b.text)}</p>` : blockToHtml(b)))
        .join('\n')
      return `<h2>${escapeHtml(section.title)}</h2>${innerBlocks}`
    })
    .join('\n')

  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="UTF-8"><title>${escapeHtml(report.title)}</title>
<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View></w:WordDocument></xml><![endif]-->
<style>body{font-family:"Microsoft YaHei",sans-serif;font-size:14px;}h1{color:#2c6e49;}h2{color:#2c6e49;}table{border-collapse:collapse;width:100%;}th,td{border:1px solid #999;padding:6px;}th{background:#2c6e49;color:#fff;}</style>
</head><body>
<h1>${escapeHtml(report.title)}</h1>
<p>生成时间：${escapeHtml(new Date(report.generatedAt).toLocaleString('zh-CN'))}</p>
<p>说明：本报告由 RMFOOD 配方平台 AI 分析引擎自动生成，仅供参考，不能替代医师诊断与治疗；「待实测/待评估」维度未编造数值。</p>
${inner}
</body></html>`
}

// ===== CSV / Excel =====

function csvCell(v: string): string {
  const needsQuote = /[",\n]/.test(v)
  const escaped = v.replace(/"/g, '""')
  return needsQuote ? `"${escaped}"` : escaped
}

/**
 * 生成 CSV（章节/成分二维表）。加 UTF-8 BOM，确保 Excel 直接打开中文不乱码。
 * 空数据时仍输出表头，不抛错。
 */
export function generateReportCSV(report: ProfessionalReport): string {
  const lines: string[] = []
  // 报告头（标题/生成时间/版本），确保 CSV 单独打开也能识别归属
  lines.push([csvCell('报告标题'), csvCell(report.title)].join(','))
  lines.push([csvCell('生成时间'), csvCell(new Date(report.generatedAt).toLocaleString('zh-CN'))].join(','))
  lines.push([csvCell('报告版本'), csvCell(report.version ?? '1.0.0')].join(','))
  lines.push('')
  // 概览区
  lines.push([csvCell('章节'), csvCell('字段'), csvCell('内容')].join(','))
  for (const { section, blocks } of sectionBlocks(report)) {
    for (const b of blocks) {
      if (b.kind === 'para') {
        lines.push([csvCell(section.title), csvCell(''), csvCell(b.text)].join(','))
      } else if (b.kind === 'kv') {
        for (const [k, v] of b.entries) lines.push([csvCell(section.title), csvCell(k), csvCell(v)].join(','))
      } else if (b.kind === 'list') {
        b.items.forEach(it => lines.push([csvCell(section.title), csvCell(''), csvCell(it)].join(',')))
      } else if (b.kind === 'table') {
        const header = [csvCell(section.title), ...b.headers.map(csvCell)].join(',')
        lines.push(header)
        for (const row of b.rows) lines.push([csvCell(''), ...row.map(csvCell)].join(','))
      }
    }
  }
  // BOM + 换行
  return '\ufeff' + lines.join('\r\n')
}

// ===== JSON =====

/** 生成 JSON（完整报告结构），UTF-8，中文不转义（ensure_ascii=false 语义） */
export function generateReportJSON(report: ProfessionalReport): string {
  return JSON.stringify(report, null, 2)
}

// ===== 统一入口 =====

export type ClientExportFormat = 'markdown' | 'html' | 'word' | 'csv' | 'json'

/** 生成对应格式的 Blob（全部显式带 charset=utf-8，中文不乱码） */
export function buildReportBlob(report: ProfessionalReport, format: ClientExportFormat): Blob {
  switch (format) {
    case 'markdown':
      return new Blob([generateReportMarkdown(report)], { type: 'text/markdown;charset=utf-8' })
    case 'html':
      return new Blob([generateReportHTML(report, { forPrint: false })], { type: 'text/html;charset=utf-8' })
    case 'word':
      return new Blob([generateReportWordHtml(report)], { type: 'application/msword;charset=utf-8' })
    case 'csv':
      return new Blob([generateReportCSV(report)], { type: 'text/csv;charset=utf-8' })
    case 'json':
      return new Blob([generateReportJSON(report)], { type: 'application/json;charset=utf-8' })
  }
}

/** 生成并下载对应格式文件，返回文件名 */
export function exportReportClient(report: ProfessionalReport, format: ClientExportFormat): string {
  const base = buildExportBasename(report)
  const extMap: Record<ClientExportFormat, string> = {
    markdown: '.md',
    html: '.html',
    word: '.doc',
    csv: '.csv',
    json: '.json',
  }
  const filename = base + extMap[format]
  const blob = buildReportBlob(report, format)
  downloadBlob(blob, filename)
  logger.info('[reportExporter] 导出完成: ' + filename + ' (' + blob.size + ' bytes, ' + format + ')')
  return filename
}

/** 在新窗口打开打印视图（浏览器「打印→另存为 PDF」），返回是否成功打开 */
export function printReportViaHtml(report: ProfessionalReport): boolean {
  const html = generateReportHTML(report, { forPrint: true })
  const win = window.open('', '_blank')
  if (!win) {
    logger.warn('[reportExporter] 打印窗口被拦截，请允许弹窗后重试')
    return false
  }
  win.document.write(html)
  win.document.close()
  // 等待样式/字体加载后再触发打印
  win.focus()
  setTimeout(() => win.print(), 300)
  return true
}
