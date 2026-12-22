/**
 * TerminologyLookup - 术语词典速查（知识库面板内嵌）
 *
 * 读取本地 `src/knowledge/terminology-dict.json`（经 @/knowledge/terminology 加载），
 * 提供药食同源 / 多肽领域术语的中英定义、缩写、单位与示例。
 * 这是该 JSON 词典在代码库中的真实使用点。
 *
 * 交互契约：**唯一**展开入口 = 标题行右侧的切换按钮（带 aria-expanded / aria-controls）；
 * 折叠态展示提示文案，不再提供第二个「展开」按钮（同一动作两个入口违反单一控制原则）。
 */

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BookOpen, ChevronDown, Search } from 'lucide-react'
import { searchTerminology, TERMINOLOGY_ENTRIES } from '@/knowledge/terminology'
import { Card } from '@/components/ui'

const POPULAR_TERMS = ['药食同源', '抗氧化', '君臣佐使', '口服生物利用度', '生物活性']

/** 展开区容器 id —— 供切换按钮的 `aria-controls` 引用 */
const BODY_ID = 'terminology-lookup-body'
/** 搜索框 id —— 供 `<label htmlFor>` 绑定可访问名称 */
const SEARCH_ID = 'terminology-lookup-search'

export function TerminologyLookup() {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState(false)

  const results = useMemo(() => searchTerminology(query, 8), [query])
  const visibleTerms = useMemo(() => {
    if (query.trim()) return results
    return TERMINOLOGY_ENTRIES.filter((e) => POPULAR_TERMS.includes(e.term)).slice(0, 5)
  }, [query, results])

  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <BookOpen className="w-4 h-4 flex-shrink-0 text-primary-500" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-[var(--text-primary)] truncate">
            {t('ai.knowledge.termLookup')}
          </h3>
          <span className="hidden sm:inline text-xs text-[var(--text-muted)] truncate">
            {t('ai.knowledge.builtinTerms', { count: TERMINOLOGY_ENTRIES.length })}
          </span>
        </div>
        {/* 唯一展开入口：aria-expanded 跟随状态，aria-controls 仅在展开时指向真实存在的容器 */}
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          aria-controls={expanded ? BODY_ID : undefined}
          className="inline-flex items-center gap-1 flex-shrink-0 px-2.5 min-h-9 rounded-lg text-xs text-[var(--text-muted)] transition-colors hover:bg-neutral-100 hover:text-[var(--text-secondary)] dark:hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
        >
          {expanded ? t('ai.knowledge.collapseDetails') : t('ai.knowledge.expand')}
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>
      </div>

      {expanded ? (
        <div id={BODY_ID} className="space-y-3">
          <div className="relative">
            {/* 视觉隐藏的 label 提供可访问名称（placeholder 只作提示，不能当标签） */}
            <label htmlFor={SEARCH_ID} className="sr-only">
              {t('ai.knowledge.searchTermPlaceholder')}
            </label>
            <Search
              className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              id={SEARCH_ID}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('ai.knowledge.searchTermPlaceholder')}
              className="w-full pl-8 pr-3 py-1.5 min-h-9 text-sm border border-[var(--border-color)] rounded-lg bg-card text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
            />
          </div>

          {/* 搜索结果随输入变化 → 必须可播报 */}
          <div className="space-y-2" aria-live="polite">
            {visibleTerms.length === 0 ? (
              <div className="text-center py-4 text-sm text-[var(--text-muted)]">
                {t('ai.knowledge.noTermMatch')}
              </div>
            ) : (
              visibleTerms.map((entry) => (
                <div
                  key={entry.term}
                  className="p-3 rounded-lg bg-neutral-50 dark:bg-neutral-800/50 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-primary-700 dark:text-primary-700">
                      {entry.term}
                    </span>
                    <span className="text-xs text-[var(--text-muted)]">{entry.categoryName}</span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">{entry.zh}</p>
                  <p className="text-xs text-[var(--text-muted)]">{entry.en}</p>
                  {(entry.abbreviation || entry.unit) && (
                    <p className="text-xs text-[var(--text-muted)]">
                      {entry.abbreviation && (
                        <>{t('ai.knowledge.abbreviation', { value: entry.abbreviation })}</>
                      )}
                      {entry.abbreviation && entry.unit && ' · '}
                      {entry.unit && <>{t('ai.knowledge.unit', { value: entry.unit })}</>}
                    </p>
                  )}
                  {entry.examples && entry.examples.length > 0 && (
                    <p className="text-xs text-[var(--text-muted)]">
                      {t('ai.knowledge.example', { value: entry.examples.join('、') })}
                    </p>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <p className="text-xs text-[var(--text-muted)]">{t('ai.knowledge.termLookupHint')}</p>
      )}
    </Card>
  )
}

export default TerminologyLookup
