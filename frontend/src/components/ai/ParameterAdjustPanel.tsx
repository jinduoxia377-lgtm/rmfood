/**
 * 多维度参数调整组件
 * 支持精细化的剂量、口感、安全性等参数配置
 */
import { useState, useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Card } from '@/components/ui'
import { Sliders, Save, RotateCcw, ChevronDown, ChevronUp } from 'lucide-react'
import { useUserPreferenceStore } from '@/stores/userPreferenceStore'

interface TasteProfile {
  sweetness: number
  bitterness: number
  astringency: number
  umami: number
}

interface SafetyConfig {
  level: number
  excludeRestricted: boolean
  minSafetyScore: number
}

interface CostConfig {
  minCost: number
  maxCost: number
  optimizeCost: boolean
}

interface ParameterAdjustPanelProps {
  onParameterChange?: (params: {
    tasteProfile: TasteProfile
    safety: SafetyConfig
    cost: CostConfig
  }) => void
  expanded?: boolean
  onToggle?: () => void
}

const DEFAULT_TASTE: TasteProfile = {
  sweetness: 0.5,
  bitterness: 0.3,
  astringency: 0.2,
  umami: 0.4,
}

const DEFAULT_SAFETY: SafetyConfig = {
  level: 0.8,
  excludeRestricted: true,
  minSafetyScore: 0.7,
}

const DEFAULT_COST: CostConfig = {
  minCost: 0,
  maxCost: 1000,
  optimizeCost: false,
}

export function ParameterAdjustPanel({
  onParameterChange,
  expanded = false,
  onToggle,
}: ParameterAdjustPanelProps) {
  const { t } = useTranslation()
  const { preferences, updatePreferences } = useUserPreferenceStore()

  const [tasteProfile, setTasteProfile] = useState<TasteProfile>({
    sweetness: preferences.tasteProfile?.sweetness ?? DEFAULT_TASTE.sweetness,
    bitterness: preferences.tasteProfile?.bitterness ?? DEFAULT_TASTE.bitterness,
    astringency: preferences.tasteProfile?.astringency ?? DEFAULT_TASTE.astringency,
    umami: preferences.tasteProfile?.umami ?? DEFAULT_TASTE.umami,
  })

  const [safety, setSafety] = useState<SafetyConfig>({
    level: preferences.safetyLevel ?? DEFAULT_SAFETY.level,
    excludeRestricted: true,
    minSafetyScore: 0.7,
  })

  const [cost, setCost] = useState<CostConfig>(DEFAULT_COST)

  const [savedTemplates, setSavedTemplates] = useState<{ name: string; taste: TasteProfile; safety: SafetyConfig }[]>([])

  const handleTasteChange = useCallback((key: keyof TasteProfile, value: number) => {
    const updated = { ...tasteProfile, [key]: value }
    setTasteProfile(updated)
    updatePreferences({ tasteProfile: updated })
    onParameterChange?.({ tasteProfile: updated, safety, cost })
  }, [tasteProfile, safety, cost, onParameterChange, updatePreferences])

  const handleSafetyChange = useCallback((updates: Partial<SafetyConfig>) => {
    const updated = { ...safety, ...updates }
    setSafety(updated)
    updatePreferences({ safetyLevel: updated.level })
    onParameterChange?.({ tasteProfile, safety: updated, cost })
  }, [tasteProfile, safety, cost, onParameterChange, updatePreferences])

  const handleCostChange = useCallback((updates: Partial<CostConfig>) => {
    const updated = { ...cost, ...updates }
    setCost(updated)
    onParameterChange?.({ tasteProfile, safety, cost: updated })
  }, [tasteProfile, safety, cost, onParameterChange])

  const handleReset = useCallback(() => {
    setTasteProfile(DEFAULT_TASTE)
    setSafety(DEFAULT_SAFETY)
    setCost(DEFAULT_COST)
    updatePreferences({
      tasteProfile: DEFAULT_TASTE,
      safetyLevel: DEFAULT_SAFETY.level,
    })
    onParameterChange?.({ tasteProfile: DEFAULT_TASTE, safety: DEFAULT_SAFETY, cost: DEFAULT_COST })
  }, [onParameterChange, updatePreferences])

  const handleSaveTemplate = useCallback(() => {
    const name = t('ai.paramAdjust.templateName', { index: savedTemplates.length + 1 })
    setSavedTemplates((prev) => [...prev, { name, taste: tasteProfile, safety }])
  }, [tasteProfile, safety, savedTemplates.length, t])

  const handleLoadTemplate = useCallback((template: { name: string; taste: TasteProfile; safety: SafetyConfig }) => {
    setTasteProfile(template.taste)
    setSafety(template.safety)
    updatePreferences({ tasteProfile: template.taste, safetyLevel: template.safety.level })
    onParameterChange?.({ tasteProfile: template.taste, safety: template.safety, cost })
  }, [cost, onParameterChange, updatePreferences])

  const tasteScore = useMemo(() => {
    const total = tasteProfile.sweetness + tasteProfile.bitterness + tasteProfile.astringency + tasteProfile.umami
    return total > 0 ? (tasteProfile.sweetness - tasteProfile.bitterness + 0.5) / 1.5 : 0.5
  }, [tasteProfile])

  return (
    <Card className="overflow-hidden">
      <button
        onClick={onToggle}
        className="w-full px-4 py-3 flex items-center justify-between bg-gradient-to-r from-accent-50 to-danger-50 dark:from-accent-900/20 dark:to-danger-900/20 hover:from-accent-100 dark:hover:from-accent-900/30 hover:to-danger-100 dark:hover:to-danger-900/30 transition-colors"
      >
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-accent-600 dark:text-accent-700" />
          <span className="font-medium text-accent-700 dark:text-accent-700">{t('ai.paramAdjust.title')}</span>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]" />
        ) : (
          <ChevronDown className="w-4 h-4 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]" />
        )}
      </button>

      {expanded && (
        <div className="p-4 space-y-6 animate-fade-in">
          {/* 口感偏好 */}
          <div>
            <h4 className="text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-3">{t('ai.paramAdjust.taste')}</h4>
            <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-4">
              <TasteSlider
                label={t('ai.paramAdjust.dim.sweetness')}
                value={tasteProfile.sweetness}
                onChange={(v) => handleTasteChange('sweetness', v)}
                color="emerald"
              />
              <TasteSlider
                label={t('ai.paramAdjust.dim.bitterness')}
                value={tasteProfile.bitterness}
                onChange={(v) => handleTasteChange('bitterness', v)}
                color="amber"
              />
              <TasteSlider
                label={t('ai.paramAdjust.dim.astringency')}
                value={tasteProfile.astringency}
                onChange={(v) => handleTasteChange('astringency', v)}
                color="orange"
              />
              <TasteSlider
                label={t('ai.paramAdjust.dim.umami')}
                value={tasteProfile.umami}
                onChange={(v) => handleTasteChange('umami', v)}
                color="blue"
              />
            </div>
            <div className="mt-3 p-2 bg-neutral-50 dark:bg-neutral-800 rounded-lg">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('ai.paramAdjust.tasteScore')}</span>
                <span className="font-medium text-accent-600 dark:text-accent-700">
                  {tasteScore.toFixed(2)}
                </span>
              </div>
              <div className="w-full h-1.5 bg-neutral-200 dark:bg-neutral-700 rounded-full mt-1">
                <div
                  className="h-full bg-accent-500 rounded-full transition-all duration-300"
                  style={{ width: `${tasteScore * 100}%` }}
                />
              </div>
            </div>
          </div>

          {/* 安全性偏好 */}
          <div>
            <h4 className="text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-3">{t('ai.paramAdjust.safety')}</h4>
            <div className="space-y-3">
              <SafetySlider
                label={t('ai.paramAdjust.safetyLevel')}
                value={safety.level}
                onChange={(v) => handleSafetyChange({ level: v })}
              />
              <label className="flex items-center gap-2 text-sm text-neutral-600 dark:text-neutral-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={safety.excludeRestricted}
                  onChange={(e) => handleSafetyChange({ excludeRestricted: e.target.checked })}
                  className="rounded border-neutral-300 dark:border-neutral-700 text-error-500 focus:ring-error-500"
                />
                <span>{t('ai.paramAdjust.excludeRestricted')}</span>
              </label>
              <div className="flex items-center gap-2 text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                <span>{t('ai.paramAdjust.minSafetyScore')}</span>
                <span className="font-medium">{safety.minSafetyScore.toFixed(1)}</span>
              </div>
            </div>
          </div>

          {/* 成本控制 */}
          <div>
            <h4 className="text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-3">{t('ai.paramAdjust.cost')}</h4>
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  value={cost.minCost}
                  onChange={(e) => handleCostChange({ minCost: parseFloat(e.target.value) || 0 })}
                  placeholder={t('ai.paramAdjust.min')}
                  className="w-24 px-2 py-1.5 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 focus:ring-2 focus:ring-accent-500 focus:border-transparent"
                />
                <span className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">-</span>
                <input
                  type="number"
                  value={cost.maxCost}
                  onChange={(e) => handleCostChange({ maxCost: parseFloat(e.target.value) || 1000 })}
                  placeholder={t('ai.paramAdjust.max')}
                  className="w-24 px-2 py-1.5 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 focus:ring-2 focus:ring-accent-500 focus:border-transparent"
                />
                <span className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] text-sm">元/kg</span>
              </div>
              <label className="flex items-center gap-2 text-sm text-neutral-600 dark:text-neutral-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cost.optimizeCost}
                  onChange={(e) => handleCostChange({ optimizeCost: e.target.checked })}
                  className="rounded border-neutral-300 dark:border-neutral-700 text-accent-500 focus:ring-accent-500"
                />
                <span>{t('ai.paramAdjust.optimizeCost')}</span>
              </label>
            </div>
          </div>

          {/* 操作按钮 */}
          <div className="flex items-center gap-2 pt-2 border-t border-neutral-100 dark:border-neutral-800">
            <button
              onClick={handleReset}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {t('ai.paramAdjust.reset')}
            </button>
            <button
              onClick={handleSaveTemplate}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-accent-600 dark:text-accent-700 hover:bg-accent-50 dark:hover:bg-accent-900/20 rounded-lg transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              {t('ai.paramAdjust.saveTemplate')}
            </button>
            {savedTemplates.length > 0 && (
              <select
                onChange={(e) => {
                  const template = savedTemplates[parseInt(e.target.value)]
                  if (template) handleLoadTemplate(template)
                }}
                className="ml-auto px-2 py-1.5 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800"
              >
                <option value="">{t('ai.paramAdjust.loadTemplate')}</option>
                {savedTemplates.map((tmpl, i) => (
                  <option key={i} value={i}>
                    {tmpl.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
      )}
    </Card>
  )
}

interface TasteSliderProps {
  label: string
  value: number
  onChange: (value: number) => void
  color: 'emerald' | 'amber' | 'orange' | 'blue'
}

function TasteSlider({ label, value, onChange, color }: TasteSliderProps) {
  const { t } = useTranslation()
  const colorClasses = {
    emerald: 'bg-primary-500',
    amber: 'bg-warning-500',
    orange: 'bg-warning-500',
    blue: 'bg-secondary-500',
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs text-neutral-600 dark:text-neutral-400">{label}</span>
        <span className="text-xs font-medium text-neutral-700 dark:text-neutral-300">{value.toFixed(1)}</span>
      </div>
      <input
        type="range"
        min="0"
        max="1"
        step="0.1"
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full h-1.5 bg-neutral-200 dark:bg-neutral-700 rounded-full appearance-none cursor-pointer accent-accent-500"
        style={{
          background: `linear-gradient(to right, ${colorClasses[color]} 0%, ${colorClasses[color]} ${value * 100}%, #d1d5db ${value * 100}%, #d1d5db 100%)`,
        }} aria-label={t('ai.paramAdjust.slider')} />
    </div>
  )
}

interface SafetySliderProps {
  label: string
  value: number
  onChange: (value: number) => void
}

function SafetySlider({ label, value, onChange }: SafetySliderProps) {
  const { t } = useTranslation()
  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs text-neutral-600 dark:text-neutral-400">{label}</span>
        <span className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
          {value < 0.4 ? t('ai.paramAdjust.level.low') : value < 0.7 ? t('ai.paramAdjust.level.medium') : t('ai.paramAdjust.level.high')}
        </span>
      </div>
      <input
        type="range"
        min="0"
        max="1"
        step="0.1"
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full h-1.5 bg-neutral-200 dark:bg-neutral-700 rounded-full appearance-none cursor-pointer accent-error-500"
        style={{
          background: `linear-gradient(to right, #FF3B30 0%, #D97706 50%, var(--color-primary-400) ${value * 100}%, #d1d5db ${value * 100}%, #d1d5db 100%)`,
        }}
        aria-label={label}
      />
    </div>
  )
}
