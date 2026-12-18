/**
 * 配方状态分布饼图
 */
import type { FC } from 'react'
import { useTranslation } from 'react-i18next'
import {
  PieChart, Pie, Cell, Tooltip, ResponsiveContainer,
} from 'recharts'
import { Card, CardHeader, CardTitle, CardContent, ChartSkeleton } from '@/components/ui'
import { PieChartIcon } from 'lucide-react'
import { useBreakpoint } from '@/hooks/useMobile'

interface PieData {
  name: string
  value: number
  key: string
}

interface Props {
  data: PieData[]
  loading?: boolean
}

const COLORS: Record<string, string> = {
  draft: 'var(--color-neutral-400, #9CA3AF)',
  in_progress: 'var(--color-info, #3B82F6)',
  pending_review: 'var(--color-warning, #F59E0B)',
  approved: 'var(--color-primary, #10B981)',
  rejected: 'var(--color-error, #EF4444)',
}

const tooltipStyle = {
  contentStyle: {
    backgroundColor: 'var(--card-bg-solid, #ffffff)',
    borderRadius: '8px',
    border: '1px solid var(--border-color, #e2e8f0)',
    boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
    padding: '10px 14px',
  },
}

export const FormulaPieChart: FC<Props> = ({ data, loading }) => {
  const { t } = useTranslation()
  const title = t('pages.dashboard.cards.formulaStatusDistribution')
  // R-04/UX-09：高度流式——移动端 160px，桌面 200px。
  // UX-12：移动端改用「图例在下」的环形图。原实现 outerRadius=80 + 外部 name+%
  //   标签 + 引线，在 ~288px 卡片内宽里被 .card{overflow:hidden} 硬裁掉（中文
  //   状态名更甚），状态分布这一核心信息在手机上不可读。移动端改为 label={false}
  //   + 缩小半径 + 下方紧凑 HTML 图例（色点+名称+数量），任何宽度都不会裁切。
  const { isMobile } = useBreakpoint()
  const chartHeight = isMobile ? 160 : 200

  if (loading) {
    return (
      <Card>
        <CardHeader className="px-6 pt-6 pb-4">
          <CardTitle as="h2" className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-3">
            <PieChartIcon size={18} className="text-neutral-600 dark:text-neutral-400" />
            {title}
          </CardTitle>
        </CardHeader>
        <CardContent className="px-6 pb-6 pt-0">
          <ChartSkeleton hasLegend={false} />
        </CardContent>
      </Card>
    )
  }

  if (!data || data.length === 0) {
    return (
      <Card>
        <CardHeader className="px-6 pt-6 pb-4">
          <CardTitle as="h2" className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-3">
            <PieChartIcon size={18} className="text-neutral-600 dark:text-neutral-400" />
            {title}
          </CardTitle>
        </CardHeader>
        <CardContent className="px-6 pb-6 pt-0">
          <div className="h-[160px] sm:h-[200px] flex items-center justify-center text-neutral-500 dark:text-neutral-400 text-sm">{t('pages.dashboard.cards.noFormulaDataShort')}</div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader className="px-6 pt-6 pb-4">
        <CardTitle as="h2" className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-3">
          <PieChartIcon size={18} className="text-neutral-600 dark:text-neutral-400" />
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="px-6 pb-6 pt-0">
        <ResponsiveContainer width="100%" height={chartHeight} minWidth={280}>
          <PieChart>
            {/* UX-12：移动端 label={false} 关闭外部标签（原外部 name+% 标签+引线在窄卡
                内被 .card overflow:hidden 裁切），改由下方 HTML 图例承载名称+占比；
                桌面保留外部标签。半径同步缩小以适配窄容器。 */}
            {/* UX-12：外部 name+% 标签 + 引线在窄卡内会被 .card 的 overflow:hidden 硬裁，
                实测 4 列栅格下「待审核 38%」被截成「核 38%」——图注本身成了视觉噪点。
                故所有断点统一关闭外部标签，名称与占比一律交给下方 HTML 图例承载：
                图例不裁切、可换行、可被读屏逐项朗读，且与移动端是同一套实现。 */}
            <Pie rootTabIndex={-1} data={data} cx="50%" cy="50%" innerRadius={isMobile ? 38 : 50} outerRadius={isMobile ? 62 : 80} paddingAngle={3} dataKey="value"
              label={false}
              labelLine={false}>
              {data.map((entry) => (
                <Cell key={entry.key} fill={COLORS[entry.key] ?? 'var(--color-neutral-500)'} />
              ))}
            </Pie>
            <Tooltip {...tooltipStyle} />
          </PieChart>
        </ResponsiveContainer>
        {/* 图例：色点+名称+占比，两列网格，任何宽度都不裁切 */}
        <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5" aria-label={title}>
          {data.map((entry) => {
            const total = data.reduce((s, d) => s + d.value, 0) || 1
            const pct = ((entry.value / total) * 100).toFixed(0)
            return (
              <li key={entry.key} className="flex items-center gap-1.5 min-w-0">
                <span className="w-2.5 h-2.5 rounded-[var(--radius-pill)] shrink-0" style={{ backgroundColor: COLORS[entry.key] ?? 'var(--color-neutral-500)' }} aria-hidden="true" />
                <span className="text-xs text-[var(--text-secondary)] truncate">{entry.name}</span>
                <span className="text-xs text-[var(--text-muted)] ml-auto shrink-0 tabular-nums">{pct}%</span>
              </li>
            )
          })}
        </ul>
      </CardContent>
    </Card>
  )
}
