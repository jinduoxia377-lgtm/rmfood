/**
 * 待办事项列表
 */
import type { FC } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight, ClipboardList } from 'lucide-react'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui'
import { cn } from '@/lib/utils'
import { useBreakpoint } from '@/hooks/useMobile'

interface TodoItem {
  type: string
  id: number | string
  title: string
  detail: string
  priority: 'high' | 'medium' | 'low'
}

interface Props {
  items: TodoItem[]
  loading?: boolean
}

export const TodosList: FC<Props> = ({ items, loading }) => {
  const { t } = useTranslation()
  // UX-08：移动端单列收敛到 4 行（桌面 6 行），控制卡片高度与整页滚动长度。
  const { isMobile } = useBreakpoint()
  const maxRows = isMobile ? 4 : 6
  if (loading) {
    return (
      <Card className="overflow-hidden">
        <CardHeader className="px-6 pt-6 pb-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="skeleton w-5 h-5 rounded" />
              <div className="skeleton h-4 w-20 rounded" />
            </div>
            <div className="skeleton h-5 w-8 rounded-full" />
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {Array.from({ length: maxRows }).map((_, i) => (
              <div key={i} className="px-6 py-3 flex items-center gap-3">
                <div className="skeleton w-2 h-2 rounded-full shrink-0" />
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="skeleton h-3 w-3/4 rounded" />
                  <div className="skeleton h-2.5 w-1/2 rounded" />
                </div>
                <div className="skeleton w-3 h-3 rounded shrink-0" />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className="overflow-hidden">
      <CardHeader className="px-6 pt-6 pb-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <ClipboardList size={18} className="text-warning-500" />
            <CardTitle as="h2" className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{t('pages.dashboard.cards.todos')}</CardTitle>
          </div>
          {/* C-05：统一「查看全部」入口 */}
          <Link to="/formulas?status=pending_review" className="text-xs text-primary-700 hover:text-primary-700 dark:text-primary-700 font-semibold flex items-center gap-1 transition-colors min-h-[44px] px-2 -mx-2 -my-3.5">
            {t('pages.dashboard.cards.viewAll')} <ArrowRight size={14} />
          </Link>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <div className="divide-y divide-neutral-100 dark:divide-neutral-800/40">
          {items.length === 0 ? (
            <div className="px-6 py-10 text-center text-neutral-500 dark:text-neutral-400 text-sm">{t('pages.dashboard.cards.noTodos')}</div>
          ) : (
            items.slice(0, maxRows).map((todo) => (
              <Link
                key={`${todo.type}-${todo.id}`}
                to={todo.type === 'review_formula' ? `/formulas/${todo.id}` : `/experiments/${todo.id}`}
                className="block px-6 py-3 hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition-colors duration-200 cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className={cn(
                    'w-2 h-2 rounded-full shrink-0',
                    todo.priority === 'high' ? 'bg-warning-500' :
                    todo.priority === 'medium' ? 'bg-secondary-500' : 'bg-neutral-300',
                  )} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-neutral-900 dark:text-white truncate">{todo.title}</p>
                    <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">{todo.detail}</p>
                  </div>
                  <ArrowRight size={14} className="text-neutral-600 dark:text-neutral-400 shrink-0" />
                </div>
              </Link>
            ))
          )}
        </div>
      </CardContent>
    </Card>
  )
}
