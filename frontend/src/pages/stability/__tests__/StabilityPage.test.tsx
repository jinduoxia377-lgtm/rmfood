/**
 * StabilityPage 前端专项测试
 *
 * 覆盖：
 * 1. 页面关键元素渲染
 * 2. 已知成分从后端稳定性数据库加载（替代静态硬编码列表）
 * 3. 运行稳定性预测并展示结果（真实 API 契约的 mock）
 * 4. Q10 温度系数面板（切换 + 计算 + 结果展示）
 * 5. 多条件对比（加入两次对比后展示对比卡片与清除按钮）
 * 6. 历史记录面板（预测后出现历史按钮，点击展示最近预测）
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import StabilityPage from '../StabilityPage'

// ── Mock i18n ──
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>): string => {
      const map: Record<string, string> = {
        'pages.stability.title': '稳定性分析',
        'pages.stability.formulaIngredients': '配方成分',
        'pages.stability.addIngredient': '添加成分',
        'pages.stability.selectIngredient': '选择成分...',
        'pages.stability.runStabilityPrediction': '运行稳定性预测',
        'pages.stability.knownHerbsFromBackend': '后端数据库',
        'pages.stability.knownHerbsFallback': '离线列表',
        'pages.stability.stabilityScore': '稳定性评分',
        'pages.stability.estimatedShelfLife': '预估货架期',
        'pages.stability.toastPredictionDone': '预测完成',
        'pages.stability.running': '计算中...',
        // Q10 面板
        'pages.stability.q10Coefficient': 'Q10 温度系数',
        'pages.stability.q10Title': 'Q10 温度系数计算',
        'pages.stability.calculateQ10': '计算 Q10',
        'pages.stability.q10Value': 'Q10 值',
        'pages.stability.t1': 'T1（参考温度 °C）',
        'pages.stability.t2': 'T2（测试温度 °C）',
        'pages.stability.temperatureRange': '温度区间',
        'pages.stability.storageSuggestion': '储存建议',
        // 多条件对比
        'pages.stability.addToCompare': '加入对比',
        'pages.stability.multiConditionCompare': '多条件对比',
        'pages.stability.clearCompare': '清除对比',
        'pages.stability.compareLabel': '{{temp}}°C/{{humidity}}%RH',
        // 历史记录
        'pages.stability.history': '历史记录 ({{count}})',
        'pages.stability.recentPredictions': '最近预测',
        'pages.stability.shelfLifeShort': '· 货架期 {{months}} 月',
        // 页面增强
        'pages.stability.tier.excellent': '优秀',
        'pages.stability.tier.good': '良好',
        'pages.stability.tier.pass': '合格',
        'pages.stability.tier.fail': '不合格',
        'pages.stability.ingredientContribution': '成分贡献分析',
        'pages.stability.contribution': '贡献 {{pct}}%',
        'pages.stability.exportCsv': '导出CSV',
      }
      const val = map[key] ?? key
      if (!opts) return val
      return val.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(opts[k] ?? ''))
    },
  }),
}))

// ── Mock stability API：使用与后端 /stability/ingredients 一致的响应契约 ──
const listIngredientsMock = vi.fn(() =>
  Promise.resolve({
    data: {
      status: 'ok',
      count: 2,
      ingredients: [
        { name: '后端成分A', k_25_per_month: 0.01, activation_energy_J: 50000, light_factor: 1.2, ph_window: [4, 7], base_shelf_life_months: 24 },
        { name: '后端成分B', k_25_per_month: 0.02, activation_energy_J: 48000, light_factor: 1.5, ph_window: [5, 8], base_shelf_life_months: 18 },
      ],
    },
  }),
)
const baseResult = {
  stability_score: 0.85,
  estimated_shelf_life_months: 18.5,
  risk_factors: [],
  monthly_curve: [{ month: 1, remaining_pct: 0.98 }],
  storage_advice: ['避光保存'],
  shelf_life_details: { months_to_90: 12, months_to_80: 24, predicted_months: 18, confidence: 0.9 },
}
const predictMock = vi.fn(() => Promise.resolve({ data: { data: { ...baseResult } } }))
const q10Mock = vi.fn(() => Promise.resolve({ data: {} }))
vi.mock('@/api/stability', () => ({
  stabilityApi: {
    listIngredients: () => listIngredientsMock(),
    predict: (data: unknown) => predictMock(data),
    q10: () => q10Mock(),
  },
}))

// ── Mock Toast ──
vi.mock('@/components/ui/Toast', () => ({
  useToast: () => ({ addToast: vi.fn() }),
}))

// ── Mock recharts（jsdom 无真实尺寸，渲染为轻量容器）──
vi.mock('recharts', () => ({
  LineChart: ({ children }: { children?: React.ReactNode }) => <div data-testid="chart">{children}</div>,
  Line: () => null,
  XAxis: () => null,
  YAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
  ResponsiveContainer: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  Legend: () => null,
  ReferenceLine: () => null,
  Area: () => null,
}))

describe('StabilityPage', () => {
  // 本环境（jsdom + 大型模块图收集/执行较慢）下默认 5s 测试超时过紧，偶发误杀
  // （如“点击运行预测后展示稳定性结果”在慢机上超时）。与 vitest.ci.config.ts 的
  // 15s 保持一致，仅作用于本文件，不影响其他测试套件。
  vi.setConfig({ testTimeout: 15000, hookTimeout: 20000 })

  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  it('渲染页面标题与核心表单', () => {
    render(<StabilityPage />)
    expect(screen.getByText('稳定性分析')).toBeInTheDocument()
    expect(screen.getByText('配方成分')).toBeInTheDocument()
    expect(screen.getByText('运行稳定性预测')).toBeInTheDocument()
  })

  it('从后端加载已知成分并渲染为下拉选项（真实数据契约）', async () => {
    render(<StabilityPage />)
    // 初始为空，等待后端返回后渲染后端成分（默认成分行亦由后端成分初始化）
    await waitFor(() => {
      expect(screen.getAllByRole('option', { name: '后端成分A' }).length).toBeGreaterThan(0)
    })
    expect(screen.getAllByRole('option', { name: '后端成分B' }).length).toBeGreaterThan(0)
    expect(screen.getByText('后端数据库')).toBeInTheDocument()
    expect(listIngredientsMock).toHaveBeenCalledTimes(1)
  })

  it('默认成分行由后端成分初始化（不再硬编码黄芪多糖/维生素C/胶原蛋白肽）', async () => {
    render(<StabilityPage />)
    // 后端返回 [后端成分A, 后端成分B] → 前 2 行应默认选中这两项
    await waitFor(() => {
      const selects = screen.getAllByRole('combobox') as HTMLSelectElement[]
      expect(selects.filter(s => s.value === '后端成分A').length).toBe(1)
      expect(selects.filter(s => s.value === '后端成分B').length).toBe(1)
    })
    const selects = screen.getAllByRole('combobox') as HTMLSelectElement[]
    // 旧硬编码值不再作为默认行出现
    expect(selects.some(s => s.value === '黄芪多糖')).toBe(false)
    expect(selects.some(s => s.value === '维生素C')).toBe(false)
    expect(selects.some(s => s.value === '胶原蛋白肽')).toBe(false)
  })

  it('后端不可达时降级为离线列表并仍提供下拉选项', async () => {
    listIngredientsMock.mockRejectedValueOnce(new Error('network down'))
    render(<StabilityPage />)
    // 徽标切换为“离线列表”
    await waitFor(() => {
      expect(screen.getByText('离线列表')).toBeInTheDocument()
    })
    // 降级列表仍提供选项（默认成分行已由降级列表初始化：黄芪多糖/枸杞多糖/茯苓多糖）
    const selects = screen.getAllByRole('combobox') as HTMLSelectElement[]
    expect(selects.some(s => s.value === '黄芪多糖')).toBe(true)
    expect(selects.some(s => s.value === '枸杞多糖')).toBe(true)
    expect(selects.some(s => s.value === '茯苓多糖')).toBe(true)
    expect(listIngredientsMock).toHaveBeenCalledTimes(1)
  })

  it('点击运行预测后展示稳定性结果', async () => {
    render(<StabilityPage />)
    fireEvent.click(screen.getByText('运行稳定性预测'))
    await waitFor(() => {
      expect(predictMock).toHaveBeenCalledTimes(1)
    })
    // 预测成功后展示稳定性评分（0.85 → 85%）
    await waitFor(() => {
      expect(screen.getByText('稳定性评分')).toBeInTheDocument()
    })
  })

  it('Q10 面板：切换显示并计算 Q10 系数', async () => {
    q10Mock.mockResolvedValueOnce({
      data: { data: { q10: 2.5, t1_celsius: 25, t2_celsius: 40, interpretation: '高度温度敏感' } },
    })
    render(<StabilityPage />)
    // 打开 Q10 面板
    fireEvent.click(screen.getByText('Q10 温度系数'))
    expect(screen.getByText('Q10 温度系数计算')).toBeInTheDocument()
    // 点击计算
    fireEvent.click(screen.getByText('计算 Q10'))
    await waitFor(() => {
      expect(q10Mock).toHaveBeenCalledTimes(1)
    })
    // 断言 Q10 值（2.50）展示
    await waitFor(() => {
      expect(screen.getByText('2.50')).toBeInTheDocument()
    })
  })

  it('多条件对比：加入两次对比后展示对比卡片与清除按钮', async () => {
    predictMock.mockResolvedValueOnce({ data: { data: { ...baseResult, stability_score: 0.7, monthly_curve: [{ month: 1, remaining_pct: 0.95 }] } } })
    predictMock.mockResolvedValueOnce({ data: { data: { ...baseResult, stability_score: 0.6, monthly_curve: [{ month: 1, remaining_pct: 0.85 }] } } })
    render(<StabilityPage />)
    // 第一次加入对比
    fireEvent.click(screen.getByText('加入对比'))
    await waitFor(() => expect(predictMock).toHaveBeenCalledTimes(1))
    // 等待加载完成（按钮恢复可用）后再点击第二次
    await waitFor(() => expect(screen.getByText('加入对比').closest('button')).not.toBeDisabled())
    fireEvent.click(screen.getByText('加入对比'))
    await waitFor(() => expect(predictMock).toHaveBeenCalledTimes(2))
    // 对比卡片出现（含清除按钮）
    await waitFor(() => expect(screen.getByText('多条件对比')).toBeInTheDocument())
    expect(screen.getByText('清除对比')).toBeInTheDocument()
  })

  it('历史记录：预测后出现历史按钮，点击展示最近预测面板', async () => {
    render(<StabilityPage />)
    // 运行一次预测 → 写入历史
    fireEvent.click(screen.getByText('运行稳定性预测'))
    await waitFor(() => expect(predictMock).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.getByText('稳定性评分')).toBeInTheDocument())
    // 历史按钮出现（count=1）
    await waitFor(() => expect(screen.getByText('历史记录 (1)')).toBeInTheDocument())
    // 点击历史按钮 → 最近预测面板
    fireEvent.click(screen.getByText('历史记录 (1)'))
    expect(screen.getByText('最近预测')).toBeInTheDocument()
  })
})
