/**
 * 实验状态柱状图
 */
import type { FC } from 'react'
import { useTranslation } from 'react-i18next'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell,
} from 'recharts'
import { Card, CardHeader, CardTitle, CardContent, ChartSkeleton } from '@/components/ui'
import { EmptyState } from '@/components/ui/Common'
import { BarChart3, Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useBreakpoint } from '@/hooks/useMobile'

interface BarData {
  name: string
  count: number
  key: string
}

interface Props {
  data: BarData[]
  loading?: boolean
}

const COLORS: Record<string, string> = {
  in_progress: 'var(--color-info, #3B82F6)',
  completed: 'var(--color-success, #10B981)',
  pending: 'var(--color-warning, #F59E0B)',
  cancelled: 'var(--color-error, #EF4444)',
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

export const ExperimentBarChart: FC<Props> = ({ data, loading }) => {
  const { t } = useTranslation()
  const title = t('pages.dashboard.cards.experimentStatusStats')
  // R-04/UX-09：柱状图高度流式——移动端 160px，桌面 200px。固定 200px 在窄卡里
  //   会把 4 个中文分类标签挤在 200px 高度内，且不随宽度回收纵向空间。
  const { isMobile } = useBreakpoint()
  const chartHeight = isMobile ? 160 : 200

  if (loading) {
    return (
      <Card>
        <CardHeader className="px-6 pt-6 pb-4">
          <CardTitle as="h2" className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-3">
            <BarChart3 size={18} className="text-neutral-600 dark:text-neutral-400" />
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
            <BarChart3 size={18} className="text-neutral-600 dark:text-neutral-400" />
            {title}
          </CardTitle>
        </CardHeader>
        <CardContent className="px-6 pb-6 pt-0">
          <div className="h-[160px] sm:h-[200px] flex items-center justify-center">
            <EmptyState
              icon={<BarChart3 size={28} className="text-neutral-600 dark:text-neutral-400" />}
              title={t('pages.dashboard.cards.noExperimentStats')}
              description={t('pages.dashboard.cards.experimentEmptyDesc')}
              action={
                <Link to="/experiments" className="mt-4 inline-flex items-center gap-1.5 text-sm text-primary-700 dark:text-primary-700 hover:text-primary-700 dark:hover:text-primary-700 font-medium">
                  <Plus size={14} />
                  {t('pages.dashboard.cards.viewExperiments')}
                </Link>
              }
              titleClassName="text-sm"
              descriptionClassName="text-xs"
            />
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader className="px-6 pt-6 pb-4">
        <CardTitle as="h2" className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-3">
          <BarChart3 size={18} className="text-neutral-600 dark:text-neutral-400" />
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="px-6 pb-6 pt-0">
        <ResponsiveContainer width="100%" height={chartHeight} minWidth={280}>
          <BarChart data={data} layout="vertical" margin={{ top: 10, right: 10, left: 10, bottom: 10 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" horizontal={false} opacity={0.3} />
            <XAxis type="number" tick={{ fontSize: 12, fill: 'var(--text-secondary)' }} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="name" tick={{ fontSize: 12, fill: 'var(--text-secondary)' }} axisLine={false} tickLine={false} width={64} />
            <Tooltip {...tooltipStyle} />
            <Bar dataKey="count" radius={[4, 4, 4, 4]} barSize={28}>
              {data.map((entry) => (
                <Cell key={entry.key} fill={COLORS[entry.key] ?? 'var(--color-neutral-500)'} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  )
}
