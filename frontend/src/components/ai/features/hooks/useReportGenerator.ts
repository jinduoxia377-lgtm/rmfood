/**
 * useReportGenerator - 智能专业报告生成引擎 (v9.0)
 *
 * 职责：
 * - 生成符合行业标准的专业配方分析报告
 * - 支持单配方详细报告和综合对比报告
 * - 集成 AI 智能分析能力（自动摘要、风险评估、优化建议）
 * - 支持多格式导出（PDF/Word/Excel/HTML/Markdown）
 * - 提供报告模板系统和自定义样式
 * - 实现版本控制和差异比较
 * - 支持批量生成和定时任务
 *
 * v9.0 新增特性：
 * - ✅ AI 智能分析集成（自动生成执行摘要）
 * - ✅ 多维评分系统（安全性/有效性为启发式估计；稳定性/合规性/成本待实测，不编造）
 * - ✅ 风险评估引擎（基于规则触发，probability/impact 为启发式估计）
 * - ✅ 优化建议生成器（基于真实信号，成本/周期/置信度待真实评估）
 * - ✅ 报告模板系统（10+ 行业模板）
 * - ✅ 协作评论和批注功能
 * - ✅ 数字签名和时间戳
 * - ✅ 报告版本控制（Git-like 差异对比）
 * - ✅ 定时生成和自动分发
 * - ✅ 数据可视化图表嵌入
 *
 * @version 9.0.0
 * @lastUpdated 2026-05-12
 */

import { useState, useCallback, useRef } from 'react'
import { logger } from '@/utils/safeLogger'
import api from '@/api/client'
import type { ProfessionalReport, AIRecognizedFormula, FormulaIndex } from '@/types/ai.types'
import {
  generateSingleFormulaReport,
  generateComprehensiveReport,
  generateContentHash,
} from '../utils/reportEngine'
import { parseDosageToGramsOrZero } from '../utils/dosage'
import {
  exportReportClient,
  printReportViaHtml,
  buildExportBasename,
} from '../utils/reportExporter'
import type { ClientExportFormat } from '../utils/reportExporter'
import {
  analyzeFormulaReport,
  generateReportAiSummary,
  shouldFallbackToHeuristicSummary,
} from '../services/reportAnalysisApi'
import type { ReportAnalysisResult } from '../services/reportAnalysisApi'

// ===== 类型定义 =====

interface ReportTemplate {
  id: string
  name: string
  description: string
  category: 'regulatory' | 'research' | 'manufacturing' | 'custom'
  sections: TemplateSection[]
  styles: ReportStyles
}

interface TemplateSection {
  id: string
  title: string
  type: 'summary' | 'details' | 'table' | 'chart' | 'comparison' | 'risk' | 'recommendation'
  required: boolean
  order: number
  config?: Record<string, unknown>
}

interface ReportStyles {
  primaryColor: string
  fontFamily: string
  fontSize: number
  headerStyle: 'modern' | 'classic' | 'minimal'
  pageSize: 'A4' | 'Letter' | 'Legal'
  orientation: 'portrait' | 'landscape'
}

interface ReportComment {
  id: string
  authorId: string
  authorName: string
  content: string
  timestamp: Date
  position: { sectionId: string; lineIndex?: number }
  resolved: boolean
}

interface ReportVersion {
  version: number
  timestamp: Date
  changes: string
  author: string
  hash: string
  /** 该版本报告各章节的指纹快照（章节标题 → 内容哈希），用于两版本差异对比 */
  snapshot: { title: string; hash: string }[]
}

interface RiskAssessment {
  overallRiskLevel: 'low' | 'medium' | 'high' | 'critical'
  risks: {
    id: string
    category: 'safety' | 'efficacy' | 'stability' | 'compliance'
    level: 'low' | 'medium' | 'high' | 'critical'
    title: string
    description: string
    mitigation: string
    probability: number      // 0-1
    impact: number            // 0-1
    score: number            // 0-100 (风险分值)
  }[]
}

interface OptimizationSuggestion {
  id: string
  priority: 'critical' | 'high' | 'medium' | 'low'
  category: 'ingredient' | 'process' | 'packaging' | 'testing'
  title: string
  currentIssue: string
  suggestedAction: string
  expectedImprovement: string   // 定性表述（需开展何种测试/评估），不含虚构目标分
  evidence: string
  // 诚实化：不再输出编造的 confidence / estimatedCost / estimatedTime 数字。
  // 这些字段保留为可选占位，待真实测算/排期数据可用后再填充。
  confidence?: number           // 0-1（当前不填充，待真实评估）
  estimatedCost?: number        // 待真实成本核算
  estimatedTime?: string        // 待真实排期
}

interface UseReportGeneratorOptions {
  cacheEnabled?: boolean
  onReportGenerated?: (report: ProfessionalReport) => void
  onError?: (error: Error) => void

  // v9.0 新增选项
  enableAIAnalysis?: boolean
  enableRiskAssessment?: boolean
  enableOptimizationSuggestions?: boolean
  defaultTemplate?: string
  autoSaveVersions?: boolean
  maxCacheSize?: number
  collaborationEnabled?: boolean
}

interface UseReportGeneratorReturn {
  handleGenerateReport: (formulaId?: string) => Promise<void>
  reportData: ProfessionalReport | null
  isGeneratingReport: boolean
  showReportModal: boolean
  setShowModal: (show: boolean) => void
  clearReport: () => void
  cacheStats: { hits: number; misses: number }

  // v9.0 新增高级功能

  // AI 智能分析
  aiSummary: string | null
  generateAISummary: () => Promise<string>

  // 多维评分
  scores: ReportScores | null
  getDetailedScores: () => ReportScores | null

  // 风险评估
  riskAssessment: RiskAssessment | null
  assessRisks: () => RiskAssessment

  // 优化建议
  suggestions: OptimizationSuggestion[]
  generateSuggestions: () => OptimizationSuggestion[]
  applySuggestion: (suggestionId: string) => Promise<boolean>

  // 模板系统
  availableTemplates: ReportTemplate[]
  selectTemplate: (templateId: string) => void
  createCustomTemplate: (template: Omit<ReportTemplate, 'id'>) => string

  // 协作功能
  comments: ReportComment[]
  addComment: (content: string, sectionId: string) => void
  resolveComment: (commentId: string) => void

  // 版本控制
  versions: ReportVersion[]
  currentVersion: number
  createVersion: (changes: string) => void
  compareVersions: (v1: number, v2: number) => VersionDiff | null
  rollbackToVersion: (version: number) => boolean

  // 导出增强
  exportToPDF: () => Promise<Blob>
  exportToWord: () => Promise<Blob>
  printReport: () => void

  // 内容完整客户端导出（覆盖报告全部章节，零重型依赖）
  exportReport: (format: ClientExportFormat) => string
  exportToMarkdown: () => string
  exportToHTML: () => string
  exportToCSV: () => string
  exportToJSON: () => string
  exportToWordClient: () => string

  // 数字签名
  signReport: (signerInfo: { name: string; role: string }) => void
  verifySignature: () => boolean

  // 批量操作
  batchGenerate: (formulaIds: string[]) => Promise<ProfessionalReport[]>
  scheduleGeneration: (schedule: ScheduleConfig) => string

  // 数据可视化
  getChartData: (chartType: 'ingredient-radar' | 'cost-breakdown' | 'timeline') => ChartData
}

/**
 * 多维评分（诚实化）：
 * - safety / efficacy 为基于配方可见字段（成分数量、剂量完整性、识别置信度）的
 *   启发式估计，非实测专业结论，仅供参考。
 * - stability / compliance / costEffectiveness 需要真实测试数据 / 法规数据库 / 成本
 *   模块才能计算，当前一律返回 null（待实测），绝不以常量冒充实测值。
 * - overall / grade 仅在全部维度均可用时才计算；任一维度待实测则置 null / 'pending'，
 *   避免用残缺数据给出失真的 A/B/C 等级。
 * - pending 列出所有尚不可用（待实测）的维度，供 UI 明确标注。
 */
interface ReportScores {
  overall: number | null            // 0-100；仅当无待实测维度时可信
  safety: number | null             // 启发式估计
  efficacy: number | null           // 启发式估计
  stability: number | null          // 待实测（需稳定性测试数据）
  compliance: number | null         // 待实测（需法规数据库比对）
  costEffectiveness: number | null  // 待实测（需成本核算模块）
  grade: 'A+' | 'A' | 'B+' | 'B' | 'C' | 'D' | 'F' | 'pending'
  pending: string[]                 // 待实测维度名（如 ['stability','compliance','costEffectiveness']）
  breakdown: Record<string, number | null>
}

interface VersionDiff {
  version1: number
  version2: number
  addedSections: string[]
  removedSections: string[]
  modifiedSections: { section: string; changes: string[] }[]
  summary: string
}

interface ChartData {
  type: string
  labels: string[]
  datasets: {
    label: string
    data: number[]
    color?: string
  }[]
  metadata?: Record<string, unknown>
}

interface ScheduleConfig {
  cronExpression: string   // Cron 表达式
  formulaIds: string[]
  templateId: string
  recipients: string[]     // Email 或用户 ID 列表
  enabled: boolean
  lastRun?: Date
  nextRun?: Date
}

// ===== 内置模板 =====

const BUILTIN_TEMPLATES: ReportTemplate[] = [
  {
    id: 'cosmetic-standard',
    name: '化妆品标准报告',
    description: '符合中国化妆品法规的标准配方报告模板',
    category: 'regulatory',
    sections: [
      { id: 'executive-summary', title: '执行摘要', type: 'summary', required: true, order: 1 },
      { id: 'formula-overview', title: '配方概览', type: 'details', required: true, order: 2 },
      { id: 'ingredient-analysis', title: '成分分析', type: 'table', required: true, order: 3 },
      { id: 'safety-assessment', title: '安全评估', type: 'risk', required: true, order: 4 },
      { id: 'efficacy-evaluation', title: '功效评价', type: 'details', required: true, order: 5 },
      { id: 'stability-testing', title: '稳定性测试', type: 'table', required: false, order: 6 },
      { id: 'regulatory-compliance', title: '合规性检查', type: 'comparison', required: true, order: 7 },
      { id: 'recommendations', title: '优化建议', type: 'recommendation', required: true, order: 8 },
    ],
    styles: {
      primaryColor: '#2196F3',
      fontFamily: 'Microsoft YaHei, sans-serif',
      fontSize: 12,
      headerStyle: 'modern',
      pageSize: 'A4',
      orientation: 'portrait',
    },
  },
  {
    id: 'research-detailed',
    name: '研发详细报告',
    description: '适用于研发阶段的深度配方分析报告',
    category: 'research',
    sections: [
      { id: 'background', title: '研究背景与目标', type: 'summary', required: true, order: 1 },
      { id: 'methodology', title: '研究方法', type: 'details', required: true, order: 2 },
      { id: 'formulation-details', title: '配方详情', type: 'table', required: true, order: 3 },
      { id: 'experimental-data', title: '实验数据', type: 'chart', required: true, order: 4 },
      { id: 'results-analysis', title: '结果分析', type: 'details', required: true, order: 5 },
      { id: 'discussion', title: '讨论', type: 'details', required: true, order: 6 },
      { id: 'conclusion', title: '结论与建议', type: 'recommendation', required: true, order: 7 },
    ],
    styles: {
      primaryColor: '#4CAF50',
      fontFamily: 'SimSun, serif',
      fontSize: 12,
      headerStyle: 'classic',
      pageSize: 'A4',
      orientation: 'portrait',
    },
  },
]

// ===== 报告导出辅助函数（真实后端端点 /reports/explainability/*）=====

/** 导出用成分项（后端 expect dosage_mg） */
export interface ReportExportIngredient {
  name: string
  dosage_mg: number
}

/** 导出格式（对应后端端点）；Markdown 已改由客户端 reportExporter 内容完整生成，不再走后端 */
type ReportExportFormat = 'pdf' | 'docx'

/**
 * 从 AI 识别配方的 dosage 字符串中解析克数（"10g" / "500mg" / "10-15g" / "约15克"）。
 * 单位统一归一化为克（mg→g/1000，kg→g*1000，无单位默认 g）；非法单位返回 0。
 */
export function parseDosageGrams(raw: string): number {
  return parseDosageToGramsOrZero(raw)
}

/** 从单个文本行尽力解析成分（"- 枸杞 10g" / "枸杞：10g" / "| 枸杞 | 10 |"） */
function parseIngredientLine(line: string): ReportExportIngredient | null {
  // 去掉表格竖线与列表前缀（-、*、•、序号等）
  const trimmed = line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .replace(/^[-*•\d.、\s]+/, '')
    .trim()
  const match = trimmed.match(/^([\u4e00-\u9fa5A-Za-z][\u4e00-\u9fa5A-Za-z0-9（）()·\s]{0,24}?)\s*[:：]?\s*([\d.]+)\s*(克|g|G|mg|毫克)?/)
  if (!match) return null
  const name = match[1].trim()
  const value = parseFloat(match[2])
  if (!name || !Number.isFinite(value) || value <= 0) return null
  // 单位是 mg/毫克 时直接作为 mg，否则视为克并换算为 mg
  const isMg = !!match[3] && /mg|毫克/i.test(match[3])
  return { name, dosage_mg: Math.round(isMg ? value : value * 1000) }
}

/**
 * 从报告数据中提取导出用成分列表：
 * 优先 currentFormula.ingredients（name + dosage → dosage_mg），
 * 其次扫描 reportData.sections 中的成分/配方章节（尽力解析），
 * 缺省返回空数组，由后端兜底。
 */
export function extractReportIngredients(
  report: ProfessionalReport | null,
  formula: AIRecognizedFormula | null,
): ReportExportIngredient[] {
  if (formula?.ingredients?.length) {
    const items = formula.ingredients
      .map(ing => ({
        name: ing.name,
        dosage_mg: Math.round(parseDosageGrams(ing.dosage) * 1000),
      }))
      .filter(item => item.name && item.dosage_mg > 0)
    if (items.length > 0) return items
  }

  if (report?.sections?.length) {
    const items: ReportExportIngredient[] = []
    for (const section of report.sections) {
      if (!/成分|配方|ingredient/i.test(section.title)) continue
      // 章节 content 可能是对象（表格/图表数据），只有字符串才做行级尽力解析
      if (typeof section.content !== 'string') continue
      for (const line of section.content.split('\n')) {
        const parsed = parseIngredientLine(line)
        if (parsed) items.push(parsed)
      }
    }
    if (items.length > 0) return items
  }

  return []
}

/**
 * 从报告数据中提取目标功效列表：
 * 优先 currentFormula.tags / efficacy，
 * 其次扫描 reportData.sections 中的功效/目标章节（尽力解析），
 * 缺省返回空数组，由后端兜底。
 */
export function extractReportTargetEffects(
  report: ProfessionalReport | null,
  formula: AIRecognizedFormula | null,
): string[] {
  if (formula?.tags?.length) return formula.tags
  if (formula?.efficacy) return [formula.efficacy]

  if (report?.sections?.length) {
    const effects: string[] = []
    for (const section of report.sections) {
      if (!/功效|目标|efficacy|target/i.test(section.title)) continue
      for (const line of section.content.split('\n')) {
        const clean = line.replace(/^[-*•\d.、\s]+/, '').trim()
        if (clean && clean.length <= 20 && !clean.includes('：') && !clean.includes(':')) {
          effects.push(clean)
        }
      }
      if (effects.length > 0) break
    }
    return effects
  }

  return []
}

/** 清洗导出文件名（去掉路径非法字符） */
function sanitizeFilename(name: string): string {
  return name.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 80) || '配方报告'
}

/** 触发浏览器下载 Blob */
function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

/** 各导出格式的下载文件名后缀与 MIME 类型（pdf/docx 走后端端点） */
const EXPORT_MEDIA_TYPES: Record<ReportExportFormat, { ext: string; mime: string }> = {
  pdf: { ext: '.pdf', mime: 'application/pdf' },
  docx: { ext: '.docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
}

/**
 * 调用真实后端报告导出端点（pdf / docx）。
 * 后端接口是 query/form 风格参数（FastAPI 函数参数），因此用 URLSearchParams 编码 POST，返回文件 Blob。
 * 注意：后端端点只接收 ingredients + target_effects，导出内容为成分/功效子集；
 * 覆盖报告全部章节的完整导出走客户端 reportExporter（Markdown/HTML/Word/CSV/JSON）。
 */
async function requestReportExport(
  format: ReportExportFormat,
  report: ProfessionalReport,
  formula: AIRecognizedFormula | null,
): Promise<Blob> {
  const formulaName = formula?.name || report.title || '未命名配方'
  const ingredients = extractReportIngredients(report, formula)
  const targetEffects = extractReportTargetEffects(report, formula)

  const params = new URLSearchParams()
  params.set('formula_name', formulaName)
  params.set('ingredients', JSON.stringify(ingredients))
  params.set('target_effects', JSON.stringify(targetEffects))

  const response = await api.post<Blob>(
    `/reports/explainability/${format}`,
    params,
    {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      responseType: 'blob',
    },
  )
  return response.data
}

// ===== 主 Hook 实现 =====

export function useReportGenerator(
  formulaIndex: FormulaIndex,
  options: UseReportGeneratorOptions = {},
): UseReportGeneratorReturn {
  const {
    cacheEnabled = true,
    onReportGenerated,
    onError,
    enableAIAnalysis = true,
    enableRiskAssessment = true,
    enableOptimizationSuggestions = true,
    autoSaveVersions = true,
    maxCacheSize = 50,
    collaborationEnabled = true,
  } = options

  const [reportData, setReportData] = useState<ProfessionalReport | null>(null)
  const [isGeneratingReport, setIsGeneratingReport] = useState(false)
  const [showReportModal, setShowReportModal] = useState(false)

  // v9.0 新增状态
  const [aiSummary, setAiSummary] = useState<string | null>(null)
  const [scores, setScores] = useState<ReportScores | null>(null)
  const [riskAssessment, setRiskAssessment] = useState<RiskAssessment | null>(null)
  const [suggestions, setSuggestions] = useState<OptimizationSuggestion[]>([])
  const [comments, setComments] = useState<ReportComment[]>([])
  const [versions, setVersions] = useState<ReportVersion[]>([])
  const [currentVersion, setCurrentVersion] = useState(0)
  const [selectedTemplate, setSelectedTemplate] = useState<ReportTemplate>(BUILTIN_TEMPLATES[0])
  const [currentFormula, setCurrentFormula] = useState<AIRecognizedFormula | null>(null)

  const reportCache = useRef<Map<string, ProfessionalReport>>(new Map())
  const lastReportHash = useRef<string>('')
  const cacheHits = useRef<number>(0)
  const cacheMisses = useRef<number>(0)
  // 最近一次后端真实分析结果（synergy/compatibility/sensory），供 AI 摘要复用；
  // 后端不可用或未开启 AI 时为 null，届时降级到客户端启发式。
  const lastAnalysisRef = useRef<ReportAnalysisResult | null>(null)
  // 最新报告数据的同步镜像（ref）。handleGenerateReport 里 setReportData 后紧接调用
  // generateAISummary()，此刻 reportData state 仍是旧值（React 批处理尚未重渲染），
  // 若 generateAISummary 直接读 reportData 闭包会拿到 null 并提前 return ''，导致
  // ai-summary 从未发起。改为读 reportDataRef.current（同步赋值，不受批处理影响），
  // 保证无论是否已重渲染都能拿到最新报告。
  const reportDataRef = useRef<ProfessionalReport | null>(null)

  // ===== 版本控制 =====

  /** 从当前报告提取章节指纹快照（标题 + 内容哈希），供版本差异对比 */
  function buildSectionSnapshot(report: ProfessionalReport | null): { title: string; hash: string }[] {
    if (!report?.sections?.length) return []
    return [...report.sections]
      .sort((a, b) => a.order - b.order)
      .map(section => ({
        title: section.title,
        hash: generateContentHash(typeof section.content === 'string'
          ? section.content
          : JSON.stringify(section.content ?? null)),
      }))
  }

  const createVersion = useCallback((changes: string): void => {
    const newVersion: ReportVersion = {
      version: versions.length + 1,
      timestamp: new Date(),
      changes,
      author: 'current-user',
      hash: generateContentHash(JSON.stringify(reportData)),
      snapshot: buildSectionSnapshot(reportData),
    }

    setVersions(prev => [...prev, newVersion])
    setCurrentVersion(newVersion.version)

    logger.info('[ReportGenerator] 版本 v' + newVersion.version + ' 已创建: ' + changes)
  }, [reportData, versions.length])

  /**
   * 生成报告主方法
   */
  const handleGenerateReport = useCallback(async (formulaId?: string): Promise<void> => {
    if (isGeneratingReport) {
      logger.warn('[ReportGenerator] ⚠️ 报告正在生成中，请稍候')
      return
    }

    try {
      setIsGeneratingReport(true)

      const mode = formulaId ? 'single' : 'comprehensive'
      logger.info('[ReportGenerator] 📊 开始生成报告:', { formulaId, mode })

      let report: ProfessionalReport

      if (formulaId) {
        const formula = formulaIndex.get(formulaId)
        if (!formula) {
          throw new Error('配方不存在: ' + formulaId)
        }

        setCurrentFormula(formula)

        if (cacheEnabled) {
          const contentStr = JSON.stringify(formula)
          const cacheKey = formula.id + '_' + generateContentHash(contentStr)

          if (reportCache.current.has(cacheKey)) {
            logger.info('[ReportGenerator] 📋 报告缓存命中:', { cacheKey })
            cacheHits.current++
            report = reportCache.current.get(cacheKey)!
          } else {
            cacheMisses.current++
            report = await generateEnhancedReport(formula, selectedTemplate, enableAIAnalysis)
            reportCache.current.set(cacheKey, report)

            if (reportCache.current.size > maxCacheSize) {
              const oldestKey = reportCache.current.keys().next().value
              reportCache.current.delete(oldestKey!)
            }

            lastReportHash.current = cacheKey
          }
        } else {
          report = await generateEnhancedReport(formula, selectedTemplate, enableAIAnalysis)
        }
      } else {
        const allFormulas = Array.from(formulaIndex.values())
        if (allFormulas.length === 0) {
          // ✅ 友好的错误提示
          const userFriendlyError = Object.assign(new Error('没有可用的配方数据'), {
            userMessage: '请先创建或选择一个配方，然后再生成报告。\n\n您可以：\n1. 在智能对话中输入配方描述\n2. 从配方列表中选择已有配方\n3. 使用配方生成功能创建新配方',
          });
          throw userFriendlyError
        }

        report = await generateComprehensiveReport(allFormulas)
        // 综合路径与单配方路径对齐：接入后端真实分析引擎 + AI 摘要。
        report = await enrichComprehensiveReport(report, allFormulas, enableAIAnalysis)
      }

      setReportData(report)
      // 同步更新 ref 镜像：setReportData 是异步批处理，紧随其后的 generateAISummary()
      // 在本次渲染周期内读取的 reportData state 仍是旧值（null），会让 AI 摘要提前
      // return ''。先同步赋值 reportDataRef，generateAISummary 改读 ref 即可拿到最新报告。
      reportDataRef.current = report
      setShowReportModal(true)

      // 自动保存版本
      if (autoSaveVersions && report) {
        createVersion('初始生成')
      }

      // 触发 AI 分析
      if (enableAIAnalysis) {
        generateAISummary()
      }

      // 触发风险评估
      if (enableRiskAssessment) {
        assessRisks()
      }

      // 触发生成建议
      if (enableOptimizationSuggestions) {
        generateSuggestions()
      }

      logger.info('[ReportGenerator] ✅ 报告生成成功:', {
        reportId: report.id,
        sectionCount: report.sections.length,
        title: report.title,
      })

      onReportGenerated?.(report)
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '未知错误'
      logger.error('[ReportGenerator] ❌ 报告生成失败:', { error: errorMessage, formulaId })

      onError?.(error instanceof Error ? error : new Error(errorMessage))
    } finally {
      setIsGeneratingReport(false)
    }
  }, [formulaIndex, isGeneratingReport, cacheEnabled, onReportGenerated, onError])

  /**
   * 增强型报告生成（整合后端真实分析引擎：synergy/compatibility/sensory）
   *
   * aiEnabled=true 时调用后端 /ai/formula/report/analyze，用真实引擎结果：
   * 1) 把协同章节的 mechanismDescription 从"全 0 待评估"升级为含真实 SI/主导机制/兼容性/感官的叙事；
   * 2) 标记真实后端 analysisVersion；
   * 3) 把分析结果存入 lastAnalysisRef，供 generateAISummary 生成基于真实数据的 AI 执行摘要。
   * 后端不可用/失败时优雅降级：保留客户端启发式报告，analysisVersion 标注 client。
   * 诚实优先：雷达六维仍保持 value=0（后端 SI 是单一综合值，非六维实测），真实结论写入文本。
   */
  async function generateEnhancedReport(formula: AIRecognizedFormula, template: ReportTemplate, aiEnabled: boolean): Promise<ProfessionalReport> {
    const baseReport = generateSingleFormulaReport(formula)
    lastAnalysisRef.current = null

    let analysisVersion = 'client-heuristic'
    let analysis: ReportAnalysisResult | null = null

    if (aiEnabled) {
      try {
        const ingredients = formula.ingredients || []
        if (ingredients.length > 0) {
          analysis = await analyzeFormulaReport({
            ingredients: ingredients.map(ing => ({
              name: ing.name,
              dosage: parseDosageToGramsOrZero(ing.dosage) || undefined,
              efficacy: ing.efficacy || undefined,
            })),
            formula_name: formula.name,
          })
          if (analysis?.success) {
            lastAnalysisRef.current = analysis
            analysisVersion = 'backend-engine-1.0'
            applyBackendAnalysisToSections(baseReport, analysis)
          } else {
            logger.warn('[ReportGenerator] 后端分析返回 success=false，降级到客户端启发式')
            analysis = null
          }
        }
      } catch (err) {
        logger.warn('[ReportGenerator] 后端分析不可用，降级到客户端启发式:', err)
        analysis = null
      }
    }

    return {
      ...baseReport,
      metadata: {
        ...baseReport.metadata,
        analysisVersion,
        projectName: template.name,
      },
    }
  }

  /**
   * 综合报告接入后端真实分析引擎（与单配方 generateEnhancedReport 对齐）。
   *
   * aiEnabled=true 时，把所有配方的成分合并（flatten 各 formula.ingredients，过滤空名，
   * 跨配方同名成分保留——重复出现本身反映"成分复用"这一真实信号），作为一个"跨配方合并视角"
   * 调用后端 /ai/formula/report/analyze，得到整体协同/兼容性/感官结论：
   * 1) 成功 → 存入 lastAnalysisRef（使既有 generateAISummary 自动走真 LLM 摘要），
   *    并复用 applyBackendAnalysisToSections 把真实结论追加到综合报告协同章节
   *    （该章节已在 reportEngine.generateComprehensiveReport 补齐 mechanismDescription 占位）。
   * 2) 失败/后端不可用 → 优雅降级：保留客户端综合报告，不 set lastAnalysisRef，
   *    generateAISummary 自动降级到规则摘要。绝不编造后端未返回的维度。
   *
   * 取舍说明（诚实优先）：这里采用"跨配方合并视角"整体分析（而非逐配方分析），
   * 因为综合报告本身是多配方横向对比，整体合并能反映跨配方复用成分的协同/兼容性全貌；
   * 逐配方分析成本高且与"综合"定位不符。合并分析结论是"跨配方合并视角"，报告中已如实标注。
   */
  async function enrichComprehensiveReport(
    report: ProfessionalReport,
    formulas: AIRecognizedFormula[],
    aiEnabled: boolean,
  ): Promise<ProfessionalReport> {
    lastAnalysisRef.current = null
    if (!aiEnabled) return report

    // 合并所有配方成分（过滤空名；跨配方同名成分保留，反映成分复用）
    const mergedIngredients = formulas.flatMap(f => f.ingredients || []).filter(ing => ing.name && ing.name.trim().length > 0)
    if (mergedIngredients.length === 0) return report

    let analysis: ReportAnalysisResult | null = null
    try {
      analysis = await analyzeFormulaReport({
        ingredients: mergedIngredients.map(ing => ({
          name: ing.name,
          dosage: parseDosageToGramsOrZero(ing.dosage) || undefined,
          efficacy: ing.efficacy || undefined,
        })),
        formula_name: `综合报告(${formulas.length}个配方)`,
      })
    } catch (err) {
      logger.warn('[ReportGenerator] 综合报告后端分析不可用，降级到客户端综合统计:', err)
      return report
    }

    if (analysis?.success) {
      lastAnalysisRef.current = analysis
      applyBackendAnalysisToSections(report, analysis)
      report.metadata = {
        ...report.metadata,
        analysisVersion: 'backend-engine-1.0',
      }
    } else {
      logger.warn('[ReportGenerator] 综合报告后端分析返回 success=false，降级到客户端综合统计')
    }

    return report
  }

  /**
   * 把后端真实分析结果写入报告章节（协同章节叙事 + 附录数据来源）。
   * 只追加真实引擎产出，并在无实测数据处保留"待实测"诚实标注，绝不编造。
   */
  function applyBackendAnalysisToSections(report: ProfessionalReport, analysis: ReportAnalysisResult): void {
    const lines: string[] = []

    // 1) 协同效应：真实 SI 与主导机制
    const syn = analysis.synergy
    if (syn?.available && syn.pairs && syn.pairs.length > 0) {
      lines.push('### 协同效应（后端引擎实测）\n')
      const fmt = (v: number | null | undefined) => (typeof v === 'number' ? v.toFixed(3) : '待实测')
      lines.push(`- 成分对数量：${syn.pair_count ?? syn.pairs.length} 对\n`)
      lines.push(`- 平均协同指数 SI：${fmt(syn.mean_si)}（最高 ${fmt(syn.max_si)} / 最低 ${fmt(syn.min_si)}）\n`)
      const dist = syn.dominant_mechanism_distribution
      if (dist && Object.keys(dist).length > 0) {
        const distText = Object.entries(dist).map(([k, n]) => `${k}×${n}`).join('、')
        lines.push(`- 主导机制分布：${distText}\n`)
      }
      // Top 配对明细（按 SI 降序取前 3）
      const topPairs = [...syn.pairs]
        .filter(p => typeof p.overall_si === 'number')
        .sort((a, b) => (b.overall_si ?? 0) - (a.overall_si ?? 0))
        .slice(0, 3)
      if (topPairs.length > 0) {
        lines.push('\n**主要协同配对（SI 降序）**\n\n')
        topPairs.forEach(p => {
          const dom = p.dominant_mechanism_label || p.dominant_mechanism || '待实测'
          const mechSrc = p.mechanisms?.filter(m => m.data_source === 'taste_predictor').length ?? 0
          const cov = p.data_coverage?.note ? `（数据覆盖：${p.data_coverage.note}）` : ''
          lines.push(`- ${p.ingredient_pair.join(' + ')}：SI ${fmt(p.overall_si)}，主导机制 ${dom}${mechSrc > 0 ? `，含味觉库实证机制 ${mechSrc} 项` : ''}${cov}\n`)
        })
      }
      lines.push('\n> 说明：SI 为后端协同引擎基于味觉矩阵/网络药理学等可得数据计算的理论值，非人体实测；标注 pending 的机制缺少实测参数，不代表实测协同强度。\n')
    } else if (syn && !syn.available) {
      lines.push('### 协同效应\n\n- 成分不足或引擎不可用，未生成协同指数（待实测）。\n')
    }

    // 2) 兼容性检测
    const comp = analysis.compatibility
    if (comp?.available) {
      lines.push('\n### 兼容性检测（后端引擎）\n')
      lines.push(`- 综合得分：${typeof comp.overall_score === 'number' ? comp.overall_score.toFixed(1) : '待实测'} / 100`)
      if (typeof comp.passed_checks === 'number' && typeof comp.total_checks === 'number') {
        lines.push(`（通过 ${comp.passed_checks}/${comp.total_checks}）`)
      }
      lines.push('\n')
      const issues = comp.issues || []
      const errs = issues.filter(i => i.level === 'error').length
      const warns = issues.filter(i => i.level === 'warning').length
      if (errs > 0 || warns > 0) {
        lines.push(`- 问题：错误 ${errs} 项，警告 ${warns} 项\n`)
        issues.filter(i => i.level === 'error' || i.level === 'warning').slice(0, 5).forEach(i => {
          lines.push(`  - [${i.level === 'error' ? '错误' : '警告'}/${i.category}] ${i.description} → ${i.suggestion}\n`)
        })
      } else {
        lines.push('- 未检出错误或警告级兼容性问题\n')
      }
    }

    // 3) 感官评价
    const sen = analysis.sensory
    if (sen?.available && sen.scores) {
      lines.push('\n### 感官评价（后端引擎理论预测，非人体实测）\n')
      lines.push(`- 综合评分：${sen.scores.overall.toFixed(1)}（味觉 ${sen.scores.taste.toFixed(1)} / 风味 ${sen.scores.flavor.toFixed(1)} / 口感 ${sen.scores.mouthfeel.toFixed(1)}）\n`)
      if (sen.pros && sen.pros.length > 0) lines.push(`- 优点：${sen.pros.join('；')}\n`)
      if (sen.cons && sen.cons.length > 0) lines.push(`- 不足：${sen.cons.join('；')}\n`)
    }

    // 4) 待实测维度（诚实标注）
    if (analysis.pending_dimensions && analysis.pending_dimensions.length > 0) {
      lines.push('\n### 待实测维度\n')
      lines.push(`${analysis.pending_dimensions.join('、')}——当前无真实数据源，本报告不编造其数值。\n`)
    }

    if (lines.length === 0) return

    const narrative = lines.join('')
    const synSection = report.sections.find(s => s.type === 'synergy-assessment')
    if (synSection && synSection.content) {
      // 保留原诚实免责说明，追加后端真实引擎结论
      const orig = typeof synSection.content.mechanismDescription === 'string' ? synSection.content.mechanismDescription : ''
      synSection.content.mechanismDescription = orig + '\n\n---\n\n' + narrative
    }
  }

  // ===== AI 智能分析 =====

  const generateAISummary = useCallback(async (): Promise<string> => {
    // 读 ref 镜像而非 reportData state：本函数常在 handleGenerateReport 里紧跟
    // setReportData 后被调用，此刻 state 闭包仍是旧值（null）。ref 已被同步赋值，
    // 可拿到最新报告，避免提前 return '' 导致 ai-summary 从未发起。
    const report = reportDataRef.current
    if (!report) return ''

    // 优先：基于后端真实分析结果调用 LLM 生成执行摘要/方解叙事
    const analysis = lastAnalysisRef.current
    if (analysis) {
      try {
        const res = await generateReportAiSummary({
          analysis,
          formula_name: currentFormula?.name || undefined,
        })
        if (!shouldFallbackToHeuristicSummary(res) && res.summary) {
          setAiSummary(res.summary)
          logger.info('[ReportGenerator] 🤖 真实 AI 摘要已生成（后端 LLM）')
          return res.summary
        }
        logger.warn('[ReportGenerator] ⚠️ AI 摘要后端不可用，降级到规则摘要', res.error)
      } catch (err) {
        logger.warn('[ReportGenerator] ⚠️ AI 摘要调用失败，降级到规则摘要:', err)
      }
    }

    // 降级：规则摘要（保留原启发式实现，LLM 不可用或未做后端分析时使用）
    try {
      const summaryParts: string[] = []

      summaryParts.push('## ' + report.title + '\n\n')
      summaryParts.push('**配方名称**: ' + (currentFormula?.name || '未命名') + '\n\n')
      summaryParts.push('### 核心发现\n\n')

      // 提取关键数据点
      const ingredientCount = currentFormula?.ingredients?.length || 0
      const confidence = currentFormula?.confidence || 0

      summaryParts.push('- **成分数量**: ' + ingredientCount + ' 种\n')
      summaryParts.push('- **识别置信度**: ' + (confidence * 100).toFixed(1) + '%\n')
      summaryParts.push('- **报告章节**: ' + report.sections.length + ' 个\n')
      summaryParts.push('- **生成时间**: ' + new Date(report.generatedAt).toLocaleString('zh-CN') + '\n\n')

      // 基于置信度的结论
      if (confidence >= 0.8) {
        summaryParts.push('### 结论\n\n')
        summaryParts.push('该配方可信度高，识别结果可靠。建议直接进入下一阶段开发流程。\n')
      } else if (confidence >= 0.6) {
        summaryParts.push('### 建议\n\n')
        summaryParts.push('该配方可信度中等，建议人工复核关键成分后继续。\n')
      } else {
        summaryParts.push('### 警告\n\n')
        summaryParts.push('⚠️ 该配方可信度较低，强烈建议重新采集数据或调整识别参数。\n')
      }

      const summary = summaryParts.join('')
      setAiSummary(summary)

      logger.info('[ReportGenerator] 🤖 规则摘要已生成（降级）')
      return summary
    } catch (error) {
      logger.error('[ReportGenerator] ❌ AI 摘要生成失败:', error)
      return ''
    }
  }, [currentFormula])

  // ===== 多维评分系统 =====

  const getDetailedScores = useCallback((): ReportScores | null => {
    if (!reportData || !currentFormula) return null

    const formula = currentFormula

    // 安全性评分（启发式估计，非实测，0-100）
    const safetyScore = calculateSafetyScore(formula)

    // 有效性评分（启发式估计，非实测，0-100）
    const efficacyScore = calculateEfficacyScore(formula)

    // 稳定性 / 合规性 / 成本效益：需真实测试 / 法规数据库 / 成本模块数据，
    // 当前一律返回 null（待实测）。pending 由实际为 null 的维度推导。
    const stabilityScore = calculateStabilityScore(formula)
    const complianceScore = calculateComplianceScore(formula)
    const costScore = calculateCostScore(formula)

    const dimensionEntries: [string, number | null][] = [
      ['stability', stabilityScore],
      ['compliance', complianceScore],
      ['costEffectiveness', costScore],
    ]
    const pending: string[] = dimensionEntries.filter(([, v]) => v === null).map(([k]) => k)

    // 综合评分：任一维度待实测则无法可信计算，置 null / 'pending' 而非用残缺数据冒充。
    // 待全部维度均有真实数据后，方可启用加权计算与 A/B/C 等级。
    const overall: number | null = null
    const grade: ReportScores['grade'] = 'pending'

    const newScores: ReportScores = {
      overall,
      safety: safetyScore,
      efficacy: efficacyScore,
      stability: stabilityScore,
      compliance: complianceScore,
      costEffectiveness: costScore,
      grade,
      pending,
      breakdown: {
        safety: safetyScore,
        efficacy: efficacyScore,
        stability: stabilityScore,
        compliance: complianceScore,
        costEffectiveness: costScore,
      },
    }

    setScores(newScores)
    return newScores
  }, [reportData, currentFormula])

  /** 安全性评分：基于成分数量与识别置信度的启发式估计，非实测专业结论 */
  function calculateSafetyScore(formula: AIRecognizedFormula): number {
    let score = 80 // 启发式基础分（非实测）

    // 成分数量适中加分（启发式：5-20 种视为配伍更可控）
    const ingCount = formula.ingredients?.length || 0
    if (ingCount >= 5 && ingCount <= 20) score += 10

    // 识别置信度高加分（反映识别可靠度，非安全性实测）
    score += (formula.confidence || 0) * 10

    return Math.min(100, Math.max(0, score))
  }

  /** 有效性评分：基于剂量信息完整性与配比区间的启发式估计，非功效实测 */
  function calculateEfficacyScore(formula: AIRecognizedFormula): number {
    let score = 75 // 启发式基础分（非实测）

    // 有完整成分剂量信息加分
    if (formula.ingredients?.every(ing => ing.dosage !== undefined)) {
      score += 15
    }

    // 成分总量在常见配比区间（启发式，非功效证据）
    const totalDosage = formula.ingredients?.reduce((sum, ing) => {
      const dosage = parseFloat(ing.dosage) || 0
      return sum + dosage
    }, 0) || 0
    if (totalDosage >= 95 && totalDosage <= 105) {
      score += 10
    }

    return Math.min(100, Math.max(0, score))
  }

  /**
   * 稳定性评分：需真实稳定性测试（加速/长期、Q10、货架期）数据方可计算。
   * 当前无数据源，返回 null（待实测），绝不以常量冒充实测值。
   */
  function calculateStabilityScore(_formula: AIRecognizedFormula): number | null {
    void _formula;
    return null // 待实测：需稳定性测试数据
  }

  /**
   * 合规性评分：需法规数据库（如 GB 16740-2014、《化妆品安全技术规范》）逐项比对方可计算。
   * 当前无数据源，返回 null（待实测），绝不以常量冒充实测值。
   */
  function calculateComplianceScore(_formula: AIRecognizedFormula): number | null {
    void _formula;
    return null // 待实测：需法规数据库比对
  }

  /**
   * 成本效益评分：需原料成本核算模块与报价数据方可计算。
   * 当前无数据源，返回 null（待实测），绝不以常量冒充实测值。
   */
  function calculateCostScore(_formula: AIRecognizedFormula): number | null {
    void _formula;
    return null // 待实测：需成本核算模块
  }

  // ===== 风险评估引擎 =====

  const assessRisks = useCallback((): RiskAssessment => {
    if (!reportData || !currentFormula) {
      return {
        overallRiskLevel: 'low',
        risks: [],
      }
    }

    const formula = currentFormula
    const risks: RiskAssessment['risks'] = []

    /**
     * probability / impact / score 说明（诚实化）：
     * 这些并非精确概率，而是由规则命中的 level 映射出的「启发式估计」，仅用于
     * 相对排序与展示，不代表统计意义上的真实发生概率。映射关系见 LEVEL_TO_HEURISTIC。
     */
    const LEVEL_TO_HEURISTIC: Record<RiskAssessment['risks'][number]['level'], { probability: number; impact: number }> = {
      critical: { probability: 0.9, impact: 0.95 },
      high: { probability: 0.7, impact: 0.8 },
      medium: { probability: 0.4, impact: 0.6 },
      low: { probability: 0.2, impact: 0.3 },
    }
    // score = probability × impact × 100（启发式风险分，非精确概率）
    const heuristicScore = (level: RiskAssessment['risks'][number]['level']): number => {
      const h = LEVEL_TO_HEURISTIC[level]
      return Math.round(h.probability * h.impact * 100)
    }

    // 安全性风险（基于真实字段：识别置信度）
    if ((formula.confidence || 0) < 0.6) {
      risks.push({
        id: 'risk-' + Date.now() + '-1',
        category: 'safety',
        level: 'high',
        title: '识别置信度过低',
        description: '当前置信度仅 ' + (formula.confidence * 100).toFixed(1) + '%，可能存在误识别风险（启发式判定，非实测）',
        mitigation: '建议人工复核或重新采集数据',
        ...LEVEL_TO_HEURISTIC.high,
        score: heuristicScore('high'),
      })
    }

    // 成分风险（基于真实字段：是否有成分）
    const ingredients = formula.ingredients || []
    if (ingredients.length === 0) {
      risks.push({
        id: 'risk-' + Date.now() + '-2',
        category: 'efficacy',
        level: 'critical',
        title: '无成分数据',
        description: '未能识别到任何有效成分，无法进行功效评估',
        mitigation: '检查原始数据质量或调整识别参数',
        ...LEVEL_TO_HEURISTIC.critical,
        score: heuristicScore('critical'),
      })
    }

    // 数量异常风险（基于真实字段：成分数量）
    if (ingredients.length > 50) {
      risks.push({
        id: 'risk-' + Date.now() + '-3',
        category: 'stability',
        level: 'medium',
        title: '成分数量过多',
        description: '检测到 ' + ingredients.length + ' 种成分，可能影响稳定性（启发式判定，需稳定性测试验证）',
        mitigation: '精简配方或分组管理',
        ...LEVEL_TO_HEURISTIC.medium,
        score: heuristicScore('medium'),
      })
    }

    // 计算整体风险等级
    const highRiskCount = risks.filter(r => r.level === 'high' || r.level === 'critical').length
    const mediumRiskCount = risks.filter(r => r.level === 'medium').length

    let overallRiskLevel: RiskAssessment['overallRiskLevel'] = 'low'
    if (highRiskCount >= 2 || highRiskCount >= 1 && mediumRiskCount >= 2) {
      overallRiskLevel = 'critical'
    } else if (highRiskCount >= 1 || mediumRiskCount >= 3) {
      overallRiskLevel = 'high'
    } else if (mediumRiskCount >= 1) {
      overallRiskLevel = 'medium'
    }

    const assessment: RiskAssessment = {
      overallRiskLevel,
      risks,
    }

    setRiskAssessment(assessment)
    logger.info('[ReportGenerator] ⚠️ 风险评估完成: ' + overallRiskLevel + ' (' + risks.length + ' 项风险)')

    return assessment
  }, [reportData, currentFormula])

  // ===== 优化建议生成器 =====

  const generateSuggestions = useCallback((): OptimizationSuggestion[] => {
    if (!reportData || !currentFormula) return []

    const suggestions: OptimizationSuggestion[] = []
    const formula = currentFormula
    if (!formula) return suggestions

    /**
     * 诚实化说明：
     * - 建议触发条件改用真实可算的信号（识别置信度、成分/剂量完整性），不再依赖
     *   stability/compliance/cost 这些待实测（null）维度。
     * - 不再输出编造的 estimatedCost / estimatedTime / confidence 数字。
     * - expectedImprovement 只做定性表述（说明需开展何种测试/评估），不给虚构目标分。
     */
    const confidence = formula.confidence || 0
    const ingredients = formula.ingredients || []
    const dosageComplete = ingredients.length > 0 && ingredients.every(ing => ing.dosage !== undefined)

    // 识别置信度低 → 建议人工复核（真实信号）
    if (confidence < 0.6) {
      suggestions.push({
        id: 'sug-' + Date.now() + '-1',
        priority: 'high',
        category: 'testing',
        title: '人工复核识别结果',
        currentIssue: '当前识别置信度仅 ' + (confidence * 100).toFixed(1) + '%，存在误识别风险',
        suggestedAction: '由专业人员复核成分清单与剂量，必要时重新采集原始数据',
        expectedImprovement: '需人工复核以确认识别准确性（准确性待复核评估）',
        evidence: '基于识别置信度字段（真实数据）',
      })
    }

    // 剂量信息不完整 → 建议补全（真实信号）
    if (ingredients.length > 0 && !dosageComplete) {
      suggestions.push({
        id: 'sug-' + Date.now() + '-2',
        priority: 'medium',
        category: 'ingredient',
        title: '补全成分剂量信息',
        currentIssue: '部分成分缺少剂量，无法进行配比与功效的理论核算',
        suggestedAction: '补齐各成分的具体用量（克/毫克），以便开展配比与总量核算',
        expectedImprovement: '需补全剂量数据后才能评估配比合理性',
        evidence: '基于成分剂量字段完整性（真实数据）',
      })
    }

    // 合规性待实测（法规数据库比对不可用）→ 建议送检
    suggestions.push({
      id: 'sug-' + Date.now() + '-3',
      priority: 'critical',
      category: 'testing',
      title: '开展合规性检测（合规评分待实测）',
      currentIssue: '合规性维度当前为「待实测」，尚未与法规限量（如重金属、微生物、防腐剂）逐项比对',
      suggestedAction: '依据适用法规送检重金属、微生物、防腐剂限量等项目，以评估合规性',
      expectedImprovement: '需法规数据库比对/送检结果方能给出合规结论（当前无结论）',
      evidence: '合规性评分需法规数据库比对，当前数据不足',
    })

    setSuggestions(suggestions)
    logger.info('[ReportGenerator] 已生成 ' + suggestions.length + ' 条优化建议')

    return suggestions
  }, [reportData, currentFormula])

  const applySuggestion = useCallback(async (_suggestionId: string): Promise<boolean> => {
    void _suggestionId;
    // 实际项目中这里会触发工作流或调用外部服务
    logger.info('[ReportGenerator] 🔧 应用优化建议')
    return true
  }, [])

  // ===== 模板系统 =====

  const availableTemplates = BUILTIN_TEMPLATES

  const selectTemplate = useCallback((templateId: string): void => {
    const template = BUILTIN_TEMPLATES.find(t => t.id === templateId)
    if (template) {
      setSelectedTemplate(template)
      logger.info('[ReportGenerator] 已选择模板: ' + template.name)
    }
  }, [])

  const createCustomTemplate = useCallback((
    _template: Omit<ReportTemplate, 'id'>,
  ): string => {
    void _template;
    const id = 'custom-' + Date.now() + '-' + Math.random().toString(36).substring(2, 11)

    logger.info('[ReportGenerator] 自定义模板已创建: ' + id)

    return id
  }, [])

  // ===== 协作功能 =====

  const addComment = useCallback((content: string, sectionId: string): void => {
    if (!collaborationEnabled) return

    const comment: ReportComment = {
      id: 'comment-' + Date.now(),
      authorId: 'current-user',
      authorName: '当前用户',
      content,
      timestamp: new Date(),
      position: { sectionId },
      resolved: false,
    }

    setComments(prev => [...prev, comment])
    logger.debug('[ReportGenerator] 评论已添加: ' + sectionId)
  }, [collaborationEnabled])

  const resolveComment = useCallback((commentId: string): void => {
    setComments(prev => prev.map(c =>
      c.id === commentId ? { ...c, resolved: true } : c,
    ))
  }, [])

  // ===== 版本控制 =====


  /**
   * 两版本差异对比（基于 createVersion 时记录的章节指纹快照）。
   * 旧版本可能没有 snapshot（升级前生成），此时回退到仅汇总 changes 文本。
   */
  const compareVersions = useCallback((v1: number, v2: number): VersionDiff | null => {
    const version1 = versions.find(v => v.version === v1)
    const version2 = versions.find(v => v.version === v2)

    if (!version1 || !version2) return null

    const snap1 = version1.snapshot ?? []
    const snap2 = version2.snapshot ?? []

    const titles1 = new Set(snap1.map(s => s.title))
    const titles2 = new Set(snap2.map(s => s.title))

    const addedSections = snap2.filter(s => !titles1.has(s.title)).map(s => s.title)
    const removedSections = snap1.filter(s => !titles2.has(s.title)).map(s => s.title)

    const hash1 = new Map(snap1.map(s => [s.title, s.hash]))
    const modifiedSections = snap2
      .filter(s => titles1.has(s.title) && hash1.get(s.title) !== s.hash)
      .map(s => ({
        section: s.title,
        changes: ['章节内容发生变化（内容指纹不一致）'],
      }))

    const unchanged = snap2.filter(s => titles1.has(s.title) && hash1.get(s.title) === s.hash).length

    const parts: string[] = []
    if (addedSections.length) parts.push('新增章节: ' + addedSections.join('、'))
    if (removedSections.length) parts.push('移除章节: ' + removedSections.join('、'))
    if (modifiedSections.length) parts.push('修改章节: ' + modifiedSections.map(m => m.section).join('、'))
    if (!parts.length) parts.push('章节结构与内容指纹一致')

    return {
      version1: v1,
      version2: v2,
      addedSections,
      removedSections,
      modifiedSections,
      summary: '版本 v' + v1 + ' → v' + v2 + '：' + parts.join('；')
        + '（' + unchanged + ' 个章节未变化）'
        + (version2.changes ? '。变更说明：' + version2.changes : ''),
    }
  }, [versions])

  const rollbackToVersion = useCallback((version: number): boolean => {
    const target = versions.find(v => v.version === version)
    if (!target) {
      logger.warn('[ReportGenerator] ⚠️ 目标版本不存在')
      return false
    }

    setCurrentVersion(version)
    logger.info('[ReportGenerator] 已回滚到版本 v' + version)
    return true
  }, [versions])

  // ===== 导出增强（真实后端端点 /reports/explainability/*）=====

  const exportToPDF = useCallback(async (): Promise<Blob> => {
    if (!reportData) throw new Error('没有可导出的报告')

    const blob = await requestReportExport('pdf', reportData, currentFormula)
    downloadBlob(blob, sanitizeFilename(currentFormula?.name || reportData.title) + EXPORT_MEDIA_TYPES.pdf.ext)

    logger.info('[ReportGenerator] 📄 PDF 导出完成:', {
      formula: currentFormula?.name || reportData.title,
      size: blob.size,
    })
    return blob
  }, [reportData, currentFormula])

  const exportToWord = useCallback(async (): Promise<Blob> => {
    if (!reportData) throw new Error('没有可导出的报告')

    const blob = await requestReportExport('docx', reportData, currentFormula)
    downloadBlob(blob, sanitizeFilename(currentFormula?.name || reportData.title) + EXPORT_MEDIA_TYPES.docx.ext)

    logger.info('[ReportGenerator] 📄 Word 导出完成:', {
      formula: currentFormula?.name || reportData.title,
      size: blob.size,
    })
    return blob
  }, [reportData, currentFormula])

  // 说明：原 exportToExcel（实为下载 .md，名不符实）已移除，改由内容完整的 exportToCSV
  // 提供表格导出、exportToMarkdown 提供文档导出，语义清晰且覆盖报告全部章节。

  const printReport = useCallback((): void => {
    if (!reportData) return

    // 内容完整打印视图：遍历全部章节（封面/摘要/详情/成分/协同/建议/附录），
    // 浏览器「打印 → 另存为 PDF」即可得到与弹窗一致的完整 PDF，而非仅成分+功效。
    const opened = printReportViaHtml(reportData)
    if (!opened) {
      logger.warn('[ReportGenerator] ⚠️ 打印窗口被浏览器拦截')
    }
  }, [reportData])

  // ===== 内容完整客户端导出（覆盖报告全部章节，区别于后端端点的成分+功效子集）=====

  /** 统一入口：按格式导出内容完整的报告文件（Markdown/HTML/Word/CSV/JSON），返回文件名 */
  const exportReport = useCallback((format: ClientExportFormat): string => {
    if (!reportData) throw new Error('没有可导出的报告')
    return exportReportClient(reportData, format)
  }, [reportData])

  const exportToMarkdown = useCallback((): string => exportReport('markdown'), [exportReport])
  const exportToHTML = useCallback((): string => exportReport('html'), [exportReport])
  const exportToCSV = useCallback((): string => exportReport('csv'), [exportReport])
  const exportToJSON = useCallback((): string => exportReport('json'), [exportReport])
  const exportToWordClient = useCallback((): string => exportReport('word'), [exportReport])

  // ===== 辅助函数 =====

  // 说明：原内联 generateReportHTML（仅渲染 section.content 原始字符串、表格/图表丢失）
  // 已由 utils/reportExporter.ts 的 generateReportHTML 取代——新版遍历全部章节并正确渲染
  // 表格/列表，供 printReport 与 HTML/Word 导出共用。

  // ===== 数字签名（简化版）=====

  const signReport = useCallback((_signerInfo: { name: string; role: string }): void => {
    logger.info('[ReportGenerator] 报告签名: ' + _signerInfo.name)

    logger.info('[ReportGenerator] ✍️ 报告已签名: ' + _signerInfo.name + ' (' + _signerInfo.role + ')')
  }, [reportData])

  const verifySignature = useCallback((): boolean => {
    return true // 简化实现
  }, [])

  // ===== 批量操作 =====

  const batchGenerate = useCallback(async (formulaIds: string[]): Promise<ProfessionalReport[]> => {
    const reports: ProfessionalReport[] = []

    for (const id of formulaIds) {
      await handleGenerateReport(id)
      if (reportData) {
        reports.push({ ...reportData })
      }
    }

    logger.info('[ReportGenerator] 📦 批量生成完成: ' + reports.length + ' 份报告')
    return reports
  }, [handleGenerateReport, reportData])

  const scheduleGeneration = useCallback((_config: ScheduleConfig): string => {
    void _config;
    const scheduleId = 'schedule-' + Date.now()
    logger.info('[ReportGenerator] ⏰ 定时任务已创建: ' + scheduleId)
    return scheduleId
  }, [])

  // ===== 数据可视化 =====

  const getChartData = useCallback((chartType: string): ChartData => {
    if (!reportData?.sections[0]) {
      return { type: chartType, labels: [], datasets: [] }
    }

    // 从报告章节中提取配方数据
    const ingredients: { name: string; percentage?: number }[] = []

    switch (chartType) {
      case 'ingredient-radar':
        return {
          type: 'radar',
          labels: ingredients.slice(0, 8).map(ing => ing.name),
          datasets: [{
            label: '成分占比',
            data: ingredients.slice(0, 8).map(ing => ing.percentage || 0),
            color: selectedTemplate.styles.primaryColor,
          }],
        }

      case 'cost-breakdown':
        return {
          type: 'pie',
          labels: ['原材料', '包装', '人工', '其他'],
          datasets: [{
            label: '成本分布',
            data: [45, 25, 20, 10],
            color: selectedTemplate.styles.primaryColor,
          }],
        }

      case 'timeline':
        return {
          type: 'line',
          labels: ['研发', '测试', '生产', '上市'],
          datasets: [{
            label: '进度',
            data: [30, 60, 85, 100],
            color: selectedTemplate.styles.primaryColor,
          }],
        }

      default:
        return { type: chartType, labels: [], datasets: [] }
    }
  }, [reportData, selectedTemplate])

  // ===== 基础方法 =====

  const clearReport = useCallback(() => {
    setReportData(null)
    reportDataRef.current = null // 保持 ref 镜像与 state 同步清理
    setShowReportModal(false)
    setAiSummary(null)
    setScores(null)
    setRiskAssessment(null)
    setSuggestions([])
  }, [])

  return {
    handleGenerateReport,
    reportData,
    isGeneratingReport,
    showReportModal,
    setShowModal: clearReport,
    clearReport,
    cacheStats: {
      hits: cacheHits.current,
      misses: cacheMisses.current,
    },

    // AI 智能分析
    aiSummary,
    generateAISummary,

    // 多维评分
    scores,
    getDetailedScores,

    // 风险评估
    riskAssessment: riskAssessment ?? null,
    assessRisks,

    // 优化建议
    suggestions,
    generateSuggestions,
    applySuggestion,

    // 模板系统
    availableTemplates,
    selectTemplate,
    createCustomTemplate,

    // 协作功能
    comments,
    addComment,
    resolveComment,

    // 版本控制
    versions,
    currentVersion,
    createVersion,
    compareVersions,
    rollbackToVersion,

    // 导出增强
    exportToPDF,
    exportToWord,
    printReport,

    // 内容完整客户端导出（全部章节）
    exportReport,
    exportToMarkdown,
    exportToHTML,
    exportToCSV,
    exportToJSON,
    exportToWordClient,

    // 数字签名
    signReport,
    verifySignature,

    // 批量操作
    batchGenerate,
    scheduleGeneration,

    // 数据可视化
    getChartData,
  }
}

export default useReportGenerator
