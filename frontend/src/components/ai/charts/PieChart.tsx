
import {
  PieChart as RechartsPieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer,
} from 'recharts'
import { useMemo } from 'react'
import { useBreakpoint } from '@/hooks/useMobile'

interface IngredientItem {
  name: string
  value: number
  role: string
}

interface PieChartProps {
  data: IngredientItem[]
}

/** 聚合后每片最多 6 个扇区（Top 5 + 其他），保证标签与配色不冲突 */
const TOP_N = 5
const OTHER_LABEL = '其他'

export function PieChart({ data }: PieChartProps) {
  const COLORS = ['var(--color-secondary, #0A84FF)', 'var(--color-tertiary, var(--color-accent-500))', 'var(--color-primary, var(--color-primary-400))', 'var(--color-warning, #FF9F0A)', 'var(--color-error, #FF3B30)', 'var(--color-danger-500, #D946EF)']
  const { isMobile } = useBreakpoint()

  const total = data.reduce((sum, item) => sum + item.value, 0)

  /* 可读性 P0：原实现把 10–20 味原料全部画成扇区并给每片加外部标签 ——
     细如发丝的扇区 + 互相覆盖的文字，手机上完全不可读。
     现聚合为 Top 5 + 「其他」，其余仅剩 6 片，标签不再拥挤；
     移动端进一步关闭外部标签，改由下方 HTML 图例承载名称与占比。 */
  const chartData = useMemo(() => {
    const sorted = [...(data || [])].sort((a, b) => b.value - a.value)
    if (sorted.length <= TOP_N + 1) return sorted
    const top = sorted.slice(0, TOP_N)
    const restValue = sorted.slice(TOP_N).reduce((sum, item) => sum + item.value, 0)
    return restValue > 0 ? [...top, { name: OTHER_LABEL, value: restValue, role: OTHER_LABEL }] : top
  }, [data])

  return (
    <div className="w-full">
      <div className="w-full h-72">
        <ResponsiveContainer width="100%" height="100%">
          <RechartsPieChart>
            <Pie rootTabIndex={-1}
              data={chartData}
              cx="50%"
              cy="50%"
              labelLine={isMobile ? false : { stroke: 'var(--text-muted, #9A9A9F)', strokeWidth: 1 }}
              label={isMobile ? false : ({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
              outerRadius={isMobile ? 70 : 80}
              innerRadius={isMobile ? 35 : 40}
              dataKey="value"
            >
              {chartData.map((_, index) => (
                <Cell
                  key={`cell-${index}`}
                  fill={COLORS[index % COLORS.length]}
                />
              ))}
            </Pie>
            <Tooltip
              formatter={(value: number) => [`${((value / total) * 100).toFixed(1)}%`, '比例']}
              contentStyle={{
                backgroundColor: 'var(--card-bg-solid, #FFFFFF)',
                border: '1px solid var(--border-subtle, rgba(0,0,0,0.06))',
                borderRadius: '8px',
                padding: '12px',
              }}
            />
          </RechartsPieChart>
        </ResponsiveContainer>
      </div>
      {/* 图例：原为 <Legend />（与外部标签重复且在小屏换行溢出）。改为 HTML 图例，
          始终渲染（桌面与外部标签并存不冲突，但移动端是唯一信息来源）。 */}
      <ul className="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1.5" aria-label="成分占比图例">
        {chartData.map((entry, index) => {
          const pct = total > 0 ? ((entry.value / total) * 100).toFixed(0) : '0'
          return (
            <li key={`${entry.name}-${index}`} className="flex items-center gap-1.5 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-[var(--radius-pill)] shrink-0"
                style={{ backgroundColor: COLORS[index % COLORS.length] }}
                aria-hidden="true"
              />
              <span className="text-xs text-[var(--text-secondary)] truncate">{entry.name}</span>
              <span className="text-xs text-[var(--text-muted)] ml-auto shrink-0 tabular-nums">{pct}%</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
