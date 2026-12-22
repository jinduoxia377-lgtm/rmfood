/**
 * 模型选择与参数调节组件
 * 与 AI 主页面设计风格同步（AIAssistantPage 规范）
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import clsx from 'clsx'
import { Card, Slider } from '@/components/ui'
import { Brain, ChevronDown, ChevronUp } from 'lucide-react'
import type { ModelType } from '@/api/modelClient'

interface ModelSelectorProps {
  modelType: ModelType
  onModelChange: (modelType: ModelType) => void
  onParamsChange: (params: Record<string, any>) => void
  className?: string
}

interface ModelOption {
  value: ModelType
  label: string
  description: string
  icon: React.ReactNode
}

const PARAMS_STORAGE_KEY = 'rmfood_llm_params'

const DEFAULT_PARAMS = {
  temperature: 0.7,
  maxTokens: 1000,
  topP: 0.9,
  frequencyPenalty: 0,
  presencePenalty: 0,
}

type ParamState = typeof DEFAULT_PARAMS

/** 读取已保存的推理参数（含范围校验，防止脏数据把滑块顶到非法区间） */
function loadParams(): ParamState {
  try {
    const raw = localStorage.getItem(PARAMS_STORAGE_KEY)
    if (!raw) return DEFAULT_PARAMS
    const parsed = JSON.parse(raw) as Partial<ParamState>
    return {
      temperature: clampNumber(parsed.temperature, 0, 1, DEFAULT_PARAMS.temperature),
      maxTokens: clampNumber(parsed.maxTokens, 100, 4000, DEFAULT_PARAMS.maxTokens),
      topP: clampNumber(parsed.topP, 0.1, 1, DEFAULT_PARAMS.topP),
      frequencyPenalty: clampNumber(parsed.frequencyPenalty, -2, 2, DEFAULT_PARAMS.frequencyPenalty),
      presencePenalty: clampNumber(parsed.presencePenalty, -2, 2, DEFAULT_PARAMS.presencePenalty),
    }
  } catch {
    return DEFAULT_PARAMS
  }
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(Math.max(value, min), max)
    : fallback
}

export function ModelSelector({ modelType, onModelChange, onParamsChange, className }: ModelSelectorProps) {
  const { t } = useTranslation()
  const [showParams, setShowParams] = useState(false)
  // 参数此前只存在于组件内 state，onParamsChange 被调用方传成空函数 —— 松手即丢。
  // 现在落到 localStorage，刷新后仍在，并在下次挂载时回传给调用方。
  const [params, setParams] = useState<ParamState>(loadParams)

  const modelOptions: ModelOption[] = [
    { value: 'formula_gpt',   label: 'FormulaGPT',  description: t('ai.config.modelFormulaDesc'), icon: <Brain className="w-4 h-4" /> },
    { value: 'synergy_net',   label: 'SynergyNet',  description: t('ai.config.modelSynergyDesc'), icon: <Brain className="w-4 h-4" /> },
    { value: 'safety_checker',label: 'SafetyChecker',description: t('ai.config.modelSafetyDesc'), icon: <Brain className="w-4 h-4" /> },
    { value: 'taste_predictor',label: 'TastePredictor',description: t('ai.config.modelTasteDesc'), icon: <Brain className="w-4 h-4" /> },
    { value: 'stability_model',label: 'StabilityModel',description: t('ai.config.modelStabilityDesc'), icon: <Brain className="w-4 h-4" /> },
  ]

  const handleParamChange = (key: string, value: any) => {
    const newParams = { ...params, [key]: value }
    setParams(newParams)
    try {
      localStorage.setItem(PARAMS_STORAGE_KEY, JSON.stringify(newParams))
    } catch {
      // localStorage 不可用（隐私模式/配额满）时仅保留内存态
    }
    onParamsChange(newParams)
  }

  return (
    // Card default: p-5 (20px), rounded-xl, shadow-sm — matches parent page
    <Card className={`border border-[var(--border-color)] bg-card shadow-sm ${className ?? ''}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          {/* icon: rounded-xl w-10 h-10 — matches SectionHeader icon pattern */}
          <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-[var(--color-primary-container)]">
            <Brain className="h-5 w-5 text-[var(--color-primary)]" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-semibold leading-tight text-[var(--text-primary)]">{t('ai.config.modelSelect')}</h3>
            <p className="mt-0.5 text-xs leading-tight text-[var(--text-muted)]">{t('ai.config.modelSelectDesc')}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowParams(!showParams)}
          aria-expanded={showParams}
          aria-controls="model-selector-params"
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-card px-3 text-xs font-normal text-[var(--text-secondary)] transition-colors duration-150 hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:hover:bg-neutral-800"
        >
          {showParams ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
          {showParams ? t('ai.config.collapseParams') : t('ai.config.adjustParams')}
        </button>
      </div>

        <div className="mt-4 space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="model-selector-type" className="block text-sm font-semibold text-[var(--text-secondary)]">
            {t('ai.config.modelType')}
          </label>
          {/*
            原生 <select>：此前用的是 Radix Select 的 Root，却直接塞了 <option> 子节点。
            Radix Root 不渲染子节点（必须由 Trigger/Value/Content 组合），
            导致「模型类型」下拉点开后什么都不出现 —— 配置页最核心的控件是坏的。
            这里改用原生 select：语义正确、键盘可达、与面板内其他下拉一致。
          */}
          <select
            id="model-selector-type"
            value={modelType}
            onChange={(event) => onModelChange(event.target.value as ModelType)}
            className={clsx(
              'h-11 w-full rounded-lg border border-[var(--border-color)] bg-card px-3 text-sm',
              'text-[var(--text-primary)] outline-none',
              'focus-visible:ring-2 focus-visible:ring-primary-500',
            )}
          >
            {modelOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label} — {option.description}
              </option>
            ))}
          </select>
        </div>

        {showParams && (
          <div id="model-selector-params" className="space-y-4 border-t border-[var(--border-color)] pt-4">
            {[
              { key: 'temperature',       label: t('ai.config.mgmt.paramTemperature'),      min: 0,   max: 1,    step: 0.01, fixed: 2, low: t('ai.config.mgmt.paramDeterministic'), high: t('ai.config.mgmt.paramRandom') },
              { key: 'maxTokens',         label: t('ai.config.mgmt.paramMaxTokens'),        min: 100, max: 4000, step: 100,  fixed: 0, low: '100', high: '4000' },
              { key: 'topP',              label: t('ai.config.mgmt.paramTopP'),             min: 0.1, max: 1,    step: 0.01, fixed: 2, low: '0.1', high: '1.0' },
            ].map(({ key, label, min, max, step, fixed, low, high }) => {
              const raw = params[key as keyof typeof params] as number
              return (
                <div key={key} className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor={`model-param-${key}`} className="text-sm font-semibold text-[var(--text-secondary)]">{label}</label>
                    <span className="tabular-nums text-xs text-[var(--text-muted)]">{raw.toFixed(fixed)}</span>
                  </div>
                  <Slider
                    value={raw}
                    min={min} max={max} step={step}
                    onChange={(value) => handleParamChange(key, value)}
                    className="w-full"
                  />
                  <div className="flex justify-between text-xs text-[var(--text-muted)]">
                    <span>{low}</span><span>{high}</span>
                  </div>
                </div>
              )
            })}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {[
                { key: 'frequencyPenalty', label: t('ai.config.mgmt.paramFrequencyPenalty') },
                { key: 'presencePenalty', label: t('ai.config.mgmt.paramPresencePenalty') },
              ].map(({ key, label }) => (
                <div key={key} className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor={`model-param-${key}`} className="text-sm font-semibold text-[var(--text-secondary)]">{label}</label>
                    <span className="tabular-nums text-xs text-[var(--text-muted)]">
                      {(params[key as keyof typeof params] as number).toFixed(2)}
                    </span>
                  </div>
                  <Slider
                    value={params[key as keyof typeof params] as number}
                    min={-2} max={2} step={0.1}
                    onChange={(value) => handleParamChange(key, value)}
                    className="w-full"
                  />
                  <div className="flex justify-between text-xs text-[var(--text-muted)]">
                    <span>-2.0</span><span>2.0</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Card>
  )
}

export default ModelSelector
