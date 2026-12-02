import { memo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { EfficacyTag, TagCategory } from '@/types/ai.types'
import type { EfficacyTagMeta } from '@/types/efficacyTag.types'
import { efficacyTagService } from '@/services/efficacyTagService'
import { efficacyTagI18nKey, efficacyCategoryI18nKey } from './efficacyTagI18n'

type ChipSize = 'small' | 'medium' | 'large'

interface EfficacyTagChipProps {
  tag: EfficacyTag
  meta?: EfficacyTagMeta
  size?: ChipSize
  onClick?: (tag: EfficacyTag) => void
  showTooltip?: boolean
}

const SIZE_CONFIG: Record<ChipSize, { padding: string; fontSize: string; maxWidth: string }> = {
  small: { padding: 'px-2 py-0.5', fontSize: 'text-xs', maxWidth: 'max-w-[100px]' },
  medium: { padding: 'px-2.5 py-1', fontSize: 'text-xs', maxWidth: 'max-w-[120px]' },
  large: { padding: 'px-3 py-1.5', fontSize: 'text-sm', maxWidth: 'max-w-[140px]' },
}

const CATEGORY_ICONS: Record<TagCategory, string> = {
  immune: '🛡️',
  antioxidant: '✨',
  cardiovascular: '❤️',
  metabolic: '🔥',
  digestive: '🌿',
  nervous: '🧠',
  beauty: '💎',
  anti_aging: '⏳',
  bone_joint: '🦴',
  liver_kidney: '🍃',
  respiratory: '💨',
  energy: '⚡',
  sleep: '🌙',
  other: '📋',
}

const EVIDENCE_STARS: Record<EfficacyTagMeta['evidenceLevel'], string> = {
  strong: '★★★★★',
  moderate: '★★★☆☆',
  weak: '★★☆☆☆',
  theoretical: '★☆☆☆☆',
}

function EfficacyTagChip({
  tag,
  meta: propMeta,
  size = 'medium',
  onClick,
  showTooltip = true,
}: EfficacyTagChipProps) {
  const { t } = useTranslation()
  const meta = propMeta || efficacyTagService.getTagMeta(tag)
  const category = meta?.category || ('other')
  const color = efficacyTagService.getCategoryColor(category)
  const icon = CATEGORY_ICONS[category] || '🏷️'

  const sizeConfig = SIZE_CONFIG[size]

  // 触屏可达性：tooltip 原为 `invisible group-hover:visible`——它是功效描述的唯
  // 一呈现位置，而手机没有 hover，等于描述永远看不到。现补充「点击/触摸切换」
  // 与「聚焦显示」，两者都在回调/焦点触发之前置位，避免第一次点击被吞掉；桌面
  // 仍保留 hover 显示（并额外支持点击钉住）。
  const [tooltipPinned, setTooltipPinned] = useState(false)
  const pointerDownRef = useRef(false)

  const chipContent = (
    <span
      className={`
        inline-flex items-center gap-1 rounded-xl font-medium text-white
        transition-all duration-200 cursor-default select-none
        ${sizeConfig.padding} ${sizeConfig.fontSize} ${sizeConfig.maxWidth}
        ${onClick ? 'hover:opacity-90 hover:scale-105 cursor-pointer' : ''}
      `}
      style={{ backgroundColor: color }}
       role="button" tabIndex={0}
       aria-expanded={showTooltip && !!meta ? tooltipPinned : undefined}
      onPointerDown={() => { pointerDownRef.current = true }}
      onPointerCancel={() => { pointerDownRef.current = false }}
      onTouchStart={() => setTooltipPinned(true)}
      onMouseEnter={() => {
        // 具备 hover 的设备（鼠标/触控笔）：沿用手感——悬停即展开，便于快速浏览；
        // 纯触屏不匹配 (hover: hover)，由上面的触摸/点击路径负责。
        if (typeof window !== 'undefined' && window.matchMedia?.('(hover: hover)').matches) {
          setTooltipPinned(true)
        }
      }}
      onClick={(e) => {
        e.stopPropagation()
        if (pointerDownRef.current) {
          pointerDownRef.current = false
          setTooltipPinned(true)
        } else {
          setTooltipPinned((prev) => !prev)
        }
        onClick?.(tag)
      }}
      onFocus={() => setTooltipPinned(true)}
      onBlur={() => setTooltipPinned(false)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setTooltipPinned(false)
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          setTooltipPinned((prev) => !prev)
        }
      }}
      title={showTooltip ? undefined : `${t(efficacyTagI18nKey(tag, 'name'), tag)} - ${meta?.description || ''}`}
    >
      <span className="flex-shrink-0">{icon}</span>
      <span className="truncate">{t(efficacyTagI18nKey(tag, 'name'), tag)}</span>
    </span>
  )

  if (!showTooltip || !meta) {
    return chipContent
  }

  return (
    <div className="relative group inline-block">
      {chipContent}
      <div className={`
        absolute z-50 bottom-full left-1/2 -translate-x-1/2 mb-2
        px-3 py-2 rounded-lg shadow-lg
        bg-neutral-900/95 dark:bg-neutral-800/95 backdrop-blur-sm
        text-white text-xs whitespace-normal
        transition-all duration-200 pointer-events-none
        w-64 max-w-[calc(100vw-2rem)]
        ${tooltipPinned
          ? 'visible opacity-100'
          : 'invisible opacity-0 group-hover:visible group-hover:opacity-100'}
      `}>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between border-b border-neutral-600 pb-1.5">
            <span className="font-bold text-sm">{t(efficacyTagI18nKey(tag, 'name'), tag)}</span>
            <span
              className="inline-block w-2 h-2 rounded-full"
              style={{ backgroundColor: color }}
              title={category}
            />
          </div>

          <div className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] leading-relaxed">
            {t(efficacyTagI18nKey(tag, 'description'), meta.description)}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1 pt-1.5 border-t border-neutral-600/50">
            <div>
              <span className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('ai.efficacyTag.chip.categoryLabel')}</span>
              <span className="text-neutral-200">
                {t(efficacyCategoryI18nKey(category))}
              </span>
            </div>
            <div>
              <span className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('ai.efficacyTag.chip.confidenceLabel')}</span>
              <span className="text-warning-400 ml-1">
                {EVIDENCE_STARS[meta.evidenceLevel]}
              </span>
              <span className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] ml-1 text-xs">
                ({t(`ai.efficacyTag.evidence.${meta.evidenceLevel}`)})
              </span>
            </div>
          </div>

          {meta.relatedIngredients.length > 0 && (
            <div className="pt-1 border-t border-neutral-600/50">
              <span className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('ai.efficacyTag.chip.relatedIngredientsLabel')}</span>
              <div className="flex flex-wrap gap-1 mt-1">
                {meta.relatedIngredients.slice(0, 4).map((ing, idx) => (
                  <span key={idx} className="bg-neutral-700 px-1.5 py-0.5 rounded text-xs">
                    {ing}
                  </span>
                ))}
                {meta.relatedIngredients.length > 4 && (
                  <span className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] text-xs">+{meta.relatedIngredients.length - 4}</span>
                )}
              </div>
            </div>
          )}

          {meta.contraindications && meta.contraindications.length > 0 && (
            <div className="pt-1 border-t border-error-900/50">
              <span className="text-error-400 text-xs font-medium">{t('ai.efficacyTag.chip.cautionLabel')}</span>
              <span className="text-error-300/80 text-xs ml-1">
                {(t(efficacyTagI18nKey(tag, 'cautions'), { returnObjects: true }) as string[]).join('；')}
              </span>
            </div>
          )}
        </div>

        <div className="absolute top-full left-1/2 -translate-x-1/2 -mt-px">
          <div className="border-4 border-transparent border-t-slate-900/95" />
        </div>
      </div>
    </div>
  )
}

export default memo(EfficacyTagChip)

export { EfficacyTagChip }
export type { EfficacyTagChipProps, ChipSize }
