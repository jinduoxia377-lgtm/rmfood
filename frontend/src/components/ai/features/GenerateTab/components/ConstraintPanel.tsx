import React, { useState, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { Shield, AlertTriangle, Users, Utensils, Baby, UserRound, PersonStanding, HeartHandshake, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button, Input, Badge } from '@/components/ui'
import {
  CONSTITUTION_EFFECT_SUGGESTIONS,
  CONSTITUTION_PRINCIPLE,
  CONSTITUTION_EMPTY_HINT_KEY,
} from '@/config/ai/constitutionEffects'

// ─── 类型定义 ───

export type AgeGroup = 'children' | 'adult' | 'elderly' | 'pregnant'
export type Gender = 'male' | 'female'
export type CookingMethod = 'decoction' | 'tea' | 'soup' | 'paste' | 'powder'

export interface PersonalConstraints {
  // 人群信息
  ageGroup: AgeGroup
  gender?: Gender
  weight?: number  // kg
  height?: number  // cm

  // 禁忌信息
  allergies: string[]
  contraindications: string[]  // 禁用药材
  dietaryRestrictions: string[]

  // 健康状况
  conditions: string[]
  currentMedications: string[]

  // 烹饪偏好
  cookingMethod: CookingMethod
  cookingTime?: number  // 分钟
  preferredFormat?: 'tablet' | 'powder' | 'tea' | 'soup' | 'paste'

  // 辨证与目标增强（选A）：中医体质辨识（单选，9 种体质之一或空=未辨识）
  constitution?: string
  // 客观指标（用户手填体检记录，如 {name:'血压',value:'135/85mmHg'}），自由键值
  objectiveIndicators?: Array<{ name: string; value: string }>

  // 舌脉录入（第50批）：结构化舌象 + 脉象，作为辨证上下文透传后端 induce()。
  // 红线：舌脉在后端只进 supporting 绝不进 required（由后端保证），前端仅采集透传。
  // 可选：用户不填则不传（constraints.ts 空值过滤），保持向后兼容。
  // tongue 合并舌质+舌苔，元素为后端 EVIDENCE_CATALOG 中 kind="sign" 的真实证据 name，
  // 确保后端 _evidence_by_name 能精确匹配；pulse 为单个脉象证据 name。
  tongue?: string[]
  pulse?: string
}

export interface ConstraintPanelProps {
  constraints?: Partial<PersonalConstraints>
  onChange: (constraints: PersonalConstraints) => void
  className?: string
  /** 选项B：点击「体质参考建议功效」chip 时回调（把该功效加入功效多选）。
   * 可选、向后兼容：未传时建议 chip 仅展示不可点，不影响既有用法。 */
  onSuggestEffect?: (label: string) => void
}

// ─── 常量定义 ───

// 人群图标统一使用 lucide-react，严禁 emoji 作为 UI 图标
const AGE_GROUP_OPTIONS: { value: string; labelKey: string; icon: LucideIcon }[] = [
  { value: 'children', labelKey: 'ageChildren', icon: Baby },
  { value: 'adult', labelKey: 'ageAdult', icon: UserRound },
  { value: 'elderly', labelKey: 'ageElderly', icon: PersonStanding },
  { value: 'pregnant', labelKey: 'agePregnant', icon: HeartHandshake },
]

const COOKING_METHOD_OPTIONS = [
  { value: 'decoction', labelKey: 'cookingDecoction', descKey: 'cookingDecoctionDesc' },
  { value: 'tea', labelKey: 'cookingTea', descKey: 'cookingTeaDesc' },
  { value: 'soup', labelKey: 'cookingSoup', descKey: 'cookingSoupDesc' },
  { value: 'paste', labelKey: 'cookingPaste', descKey: 'cookingPasteDesc' },
  { value: 'powder', labelKey: 'cookingPowder', descKey: 'cookingPowderDesc' },
]

const ALLERGY_PRESETS = [
  '花粉', '海鲜', '坚果', '牛奶', '鸡蛋', '小麦', '大豆', '花生',
]

const CONDITION_PRESETS = [
  '高血压', '糖尿病', '高血脂', '肝病', '肾病', '胃病',
  '哮喘', '过敏史', '手术史', '肿瘤史',
]

// 9 种中医体质词表（与 UserProfileSettingsPanel.CONSTITUTION_TYPES 同值，勿编造新体质）。
// 体质辨识为调理参考，非医疗诊断。
const CONSTITUTION_TYPES = [
  '平和质', '气虚质', '阳虚质', '阴虚质',
  '痰湿质', '湿热质', '血瘀质', '气郁质', '特禀质',
]

// 舌脉选项词表（第50批）：全部逐字取自后端 syndrome_induction.py 的 EVIDENCE_CATALOG
// 中 kind="sign" 的证据 name，确保前端选项能被后端 _evidence_by_name 精确命中
// （命中即复用 catalog 权重；未命中会被降权为通用 sign 证据，仍只进 supporting 不进 required）。
// 注：catalog 中舌象多为「舌质+舌苔」合并描述，此处按主诊候归属到 舌质/舌苔 两行，
// 仅作视觉分组，最终都合并进同一个 tongue[] 数组透传后端。

// 舌质（舌体颜色/形态为主）：对应后端 sign 证据
const TONGUE_BODY_OPTIONS = [
  '舌淡苔白',        // e_she_dan_achi（气虚）
  '舌淡胖嫩',        // e_she_dan_pangnen（阳虚）
  '舌紫暗或有瘀斑',  // e_she_zian_yuban（血瘀）
]

// 舌苔（舌苔性状为主）：对应后端 sign 证据
const TONGUE_COATING_OPTIONS = [
  '苔白腻',      // e_tai_bai_ni（脾虚湿盛）
  '苔厚腻',      // e_tai_hou_ni（湿/食积）
  '舌红少苔',    // e_she_hong_shao_tai（阴虚）
  '舌红苔黄腻',  // e_she_hong_tai_huang_ni（湿热）
]

// 脉象（单选）：对应后端 sign 证据。catalog 无「脉滑」独立证据，故不列，避免编造。
const PULSE_OPTIONS = [
  '脉细弱',  // e_mai_xuruo（气虚）
  '脉弦',    // e_mai_xian（肝郁）
  '脉细数',  // e_mai_xishu（阴虚）
  '脉沉迟',  // e_mai_chenchi（阳虚）
  '脉涩',    // e_mai_se（血瘀）
]

// ─── 子组件 ───

function TagInput({
  tags,
  onChange,
  placeholder,
}: {
  tags: string[]
  onChange: (tags: string[]) => void
  placeholder: string
}) {
  const { t } = useTranslation()
  const [input, setInput] = useState('')

  const addTag = useCallback(() => {
    const trimmed = input.trim()
    if (trimmed && !tags.includes(trimmed)) {
      onChange([...tags, trimmed])
    }
    setInput('')
  }, [input, tags, onChange])

  const removeTag = useCallback(
    (tag: string) => {
      onChange(tags.filter((t) => t !== tag))
    },
    [tags, onChange],
  )

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {tags.map((tag) => (
          <Badge
            key={tag}
            variant="secondary"
            className="flex items-center gap-1 min-h-[28px] px-2.5 text-xs cursor-pointer hover:bg-destructive/10 hover:text-destructive"
            onClick={() => removeTag(tag)}
          >
            {tag}
            <X className="w-3 h-3" aria-hidden="true" />
          </Badge>
        ))}
      </div>
      <div className="flex gap-2">
        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addTag())}
          placeholder={placeholder}
          className="h-7 text-xs"
        />
        <Button size="sm" className="h-7 px-2 text-xs" onClick={addTag}>
          {t('ai.formula.generateTab.add')}
        </Button>
      </div>
    </div>
  )
}

function PresetSelector({
  options,
  selected,
  onChange,
}: {
  options: Array<{ value: string; labelKey: string; icon?: LucideIcon }>
  selected: string
  onChange: (v: string) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-2">
      {options.map((opt) => {
        const OptionIcon = opt.icon
        return (
          <button
            key={opt.value}
            onClick={() => onChange(opt.value)}
            className={cn(
              'flex items-center min-h-[44px] px-3 rounded-lg text-left transition-all border',
              selected === opt.value
                ? 'bg-primary/10 border-primary'
                : 'bg-muted border-transparent hover:border-muted-foreground/30',
            )}
          >
            <div className="flex items-center gap-1.5">
              {OptionIcon && <OptionIcon className="w-4 h-4 shrink-0" aria-hidden="true" />}
              <span
                className={cn(
                  'text-xs font-medium',
                  selected === opt.value ? 'text-primary' : 'text-foreground',
                )}
              >
                {t(`ai.formula.generateTab.${opt.labelKey}`)}
              </span>
            </div>
          </button>
        )
      })}
    </div>
  )
}

/** 客观指标自由键值编辑器：每行 name+value，用户手填体检记录（如 血压 135/85mmHg）。
 * 仅作为辨证上下文参与配方生成参考，非医疗诊断。空行在保存时过滤。 */
function ObjectiveIndicatorsEditor({
  indicators,
  onChange,
}: {
  indicators: Array<{ name: string; value: string }>
  onChange: (next: Array<{ name: string; value: string }>) => void
}) {
  const { t } = useTranslation()
  const updateRow = useCallback((idx: number, field: 'name' | 'value', val: string) => {
    onChange(indicators.map((row, i) => (i === idx ? { ...row, [field]: val } : row)))
  }, [indicators, onChange])
  const addRow = useCallback(() => {
    onChange([...indicators, { name: '', value: '' }])
  }, [indicators, onChange])
  const removeRow = useCallback((idx: number) => {
    onChange(indicators.filter((_, i) => i !== idx))
  }, [indicators, onChange])

  return (
    <div className="space-y-2">
      {indicators.length === 0 && (
        <p className="text-xs text-muted-foreground">{t('ai.formula.generateTab.objectiveIndicatorsEmpty')}</p>
      )}
      {indicators.map((row, idx) => (
        <div key={idx} className="flex items-center gap-2">
          <Input
            value={row.name}
            onChange={(e) => updateRow(idx, 'name', e.target.value)}
            placeholder={t('ai.formula.generateTab.objectiveIndicatorName')}
            className="h-7 text-xs flex-1"
          />
          <Input
            value={row.value}
            onChange={(e) => updateRow(idx, 'value', e.target.value)}
            placeholder={t('ai.formula.generateTab.objectiveIndicatorValue')}
            className="h-7 text-xs flex-1"
          />
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs text-destructive hover:bg-destructive/10"
            onClick={() => removeRow(idx)}
            aria-label={t('ai.formula.generateTab.removeObjectiveIndicator')}
          >
            <X className="w-3 h-3" aria-hidden="true" />
          </Button>
        </div>
      ))}
      <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={addRow}>
        {t('ai.formula.generateTab.addObjectiveIndicator')}
      </Button>
    </div>
  )
}

// ─── 主组件 ───

/** 选项B：体质→功效参考建议 chips 区。
 * 诚实红线：
 * - 建议功效 label 全部来自 CONSTITUTION_EFFECT_SUGGESTIONS，其 value 只取自 EFFECT_OPTIONS 已有 label，零编造。
 * - 映射为空（阳虚质/平和质）→ 展示诚实文案（CONSTITUTION_EMPTY_HINT_KEY），不硬凑。
 * - 全程标注「参考建议非医疗诊断」免责文案。
 * - 未传 onSuggestEffect 时 chip 仅展示不可点（向后兼容）。 */
function ConstitutionEffectSuggestions({
  constitution,
  onSuggestEffect,
}: {
  constitution: string
  onSuggestEffect?: (label: string) => void
}) {
  const { t } = useTranslation()
  const suggestions = CONSTITUTION_EFFECT_SUGGESTIONS[constitution] ?? []
  const principle = CONSTITUTION_PRINCIPLE[constitution]
  const emptyHintKey = CONSTITUTION_EMPTY_HINT_KEY[constitution]

  return (
    <div className="space-y-1.5 pt-1">
      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="text-xs font-medium text-muted-foreground">
          {t('ai.formula.generateTab.constitutionEffectSuggestionTitle')}
        </span>
        {principle && (
          <span className="text-xs text-muted-foreground">
            （{t('ai.formula.generateTab.constitutionPrinciple')}：{principle}）
          </span>
        )}
      </div>

      {suggestions.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {suggestions.map((label) => {
            const interactive = typeof onSuggestEffect === 'function'
            return (
              <button
                key={label}
                type="button"
                disabled={!interactive}
                onClick={() => interactive && onSuggestEffect?.(label)}
                title={interactive ? t('ai.formula.generateTab.constitutionEffectAddHint') : undefined}
                className={cn(
                  'flex items-center min-h-[28px] px-2.5 rounded-full text-xs border transition-all',
                  interactive
                    ? 'bg-primary/10 border-primary/30 text-primary hover:bg-primary/20 cursor-pointer'
                    : 'bg-muted border-transparent text-muted-foreground cursor-default',
                )}
              >
                {label}
              </button>
            )
          })}
        </div>
      ) : (
        emptyHintKey && (
          <p className="text-xs text-muted-foreground">
            {t(`ai.formula.generateTab.${emptyHintKey}`)}
          </p>
        )
      )}

      <p className="text-xs text-muted-foreground/80">
        {t('ai.formula.generateTab.constitutionEffectDisclaimer')}
      </p>
    </div>
  )
}

export function ConstraintPanel({
  constraints = {} as Partial<PersonalConstraints>,
  onChange,
  className,
  onSuggestEffect,
}: ConstraintPanelProps) {
  const { t } = useTranslation()
  const [isExpanded, setIsExpanded] = useState(false)

  const updateConstraint = useCallback(
    <K extends keyof PersonalConstraints>(key: K, value: PersonalConstraints[K]) => {
      onChange({ ...constraints, [key]: value } as PersonalConstraints)
    },
    [constraints, onChange],
  )

  // 舌脉录入（第50批）toggle：命中即从数组移除、未命中即加入，空数组归一为 undefined
  // （不传空数组，保持向后兼容——constraints.ts 也只在非空时透传）。
  const toggleTongue = useCallback(
    (term: string) => {
      const cur = constraints.tongue ?? []
      const next = cur.includes(term) ? cur.filter((x) => x !== term) : [...cur, term]
      updateConstraint('tongue', next.length > 0 ? next : undefined)
    },
    [constraints.tongue, updateConstraint],
  )

  // 脉象单选 toggle：再次点击已选项即清空（归一为 undefined 不传）。
  const togglePulse = useCallback(
    (term: string) => {
      updateConstraint('pulse', constraints.pulse === term ? undefined : term)
    },
    [constraints.pulse, updateConstraint],
  )

  const hasActiveConstraints = Object.values(constraints).some(
    (v) => Array.isArray(v) ? v.length > 0 : v !== undefined && v !== null,
  )

  return (
    <div className={cn('space-y-4', className)}>
      {/* 标题栏 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-warning-500 to-error-500 flex items-center justify-center">
            <Shield className="w-4 h-4 text-white" />
          </div>
          <div>
            <h3 className="text-sm font-semibold">{t('ai.formula.generateTab.personalizedConstraints')}</h3>
            <p className="text-xs text-muted-foreground">
              {hasActiveConstraints ? t('ai.formula.generateTab.constraintsSet') : t('ai.formula.generateTab.setConstraintsHint')}
            </p>
          </div>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={() => setIsExpanded(!isExpanded)}
        >
          <Users className="w-3.5 h-3.5 mr-1" />
          {isExpanded ? t('ai.formula.generateTab.collapse') : t('ai.formula.generateTab.settings')}
        </Button>
      </div>

      {/* 人群选择 */}
      <div className="space-y-2">
        <label className="text-xs font-medium text-muted-foreground flex items-center gap-1">
          <Users className="w-3.5 h-3.5" />
          {t('ai.formula.generateTab.targetPopulation')}
        </label>
        <PresetSelector
          options={AGE_GROUP_OPTIONS}
          selected={constraints.ageGroup || 'adult'}
          onChange={(v) => updateConstraint('ageGroup', v as AgeGroup)}
        />
      </div>

      {isExpanded && (
        <div className="space-y-4 pt-4 border-t">
          {/* 过敏原 */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-muted-foreground flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5 text-warning" />
              {t('ai.formula.generateTab.allergies')}
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {ALLERGY_PRESETS.map((allergy) => (
                <button
                  key={allergy}
                  onClick={() => {
                    const current = constraints.allergies || []
                    if (current.includes(allergy)) {
                      updateConstraint(
                        'allergies',
                        current.filter((a) => a !== allergy),
                      )
                    } else {
                      updateConstraint('allergies', [...current, allergy])
                    }
                  }}
                  className={cn(
                    'flex items-center justify-center min-h-[44px] px-3 rounded-md text-xs border transition-all',
                    (constraints.allergies || []).includes(allergy)
                      ? 'bg-error/10 border-error text-error'
                      : 'bg-muted border-transparent hover:border-muted-foreground/30',
                  )}
                >
                  {allergy}
                </button>
              ))}
            </div>
            <TagInput
              tags={constraints.allergies || []}
              onChange={(v) => updateConstraint('allergies', v)}
              placeholder={t('ai.formula.generateTab.addOtherAllergies')}
            />
          </div>

          {/* 健康状况 */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-muted-foreground">
              {t('ai.formula.generateTab.healthConditions')}
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {CONDITION_PRESETS.map((condition) => (
                <button
                  key={condition}
                  onClick={() => {
                    const current = constraints.conditions || []
                    if (current.includes(condition)) {
                      updateConstraint(
                        'conditions',
                        current.filter((c) => c !== condition),
                      )
                    } else {
                      updateConstraint('conditions', [...current, condition])
                    }
                  }}
                  className={cn(
                    'flex items-center justify-center min-h-[44px] px-3 rounded-md text-xs border transition-all',
                    (constraints.conditions || []).includes(condition)
                      ? 'bg-warning/10 border-warning text-warning'
                      : 'bg-muted border-transparent hover:border-muted-foreground/30',
                  )}
                >
                  {condition}
                </button>
              ))}
            </div>
            <TagInput
              tags={constraints.conditions || []}
              onChange={(v) => updateConstraint('conditions', v)}
              placeholder={t('ai.formula.generateTab.addOtherConditions')}
            />
          </div>

          {/* 中医体质（选A：辨证上下文，单选，可空=未辨识） */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-muted-foreground flex items-center gap-1">
              <HeartHandshake className="w-3.5 h-3.5" />
              {t('ai.formula.generateTab.constitution')}
            </label>
            <div className="flex flex-wrap gap-1.5">
              {CONSTITUTION_TYPES.map((ct) => (
                <button
                  key={ct}
                  onClick={() =>
                    updateConstraint('constitution', constraints.constitution === ct ? undefined : ct)
                  }
                  className={cn(
                    'flex items-center justify-center min-h-[44px] px-3 rounded-md text-xs border transition-all',
                    constraints.constitution === ct
                      ? 'bg-primary/10 border-primary text-primary'
                      : 'bg-muted border-transparent hover:border-muted-foreground/30',
                  )}
                >
                  {ct}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              {t('ai.formula.generateTab.constitutionHint')}
            </p>

            {/* 选项B：体质→功效参考建议（仅展示平台已有 target_effects 标签，参考非诊断）。
                仅在已选体质时出现；映射为空（阳虚质/平和质）时诚实留空 + 文案，不硬凑。 */}
            {constraints.constitution && (
              <ConstitutionEffectSuggestions
                constitution={constraints.constitution}
                onSuggestEffect={onSuggestEffect}
              />
            )}
          </div>

          {/* 客观指标（选A：用户手填体检记录，自由键值） */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-muted-foreground flex items-center gap-1">
              <Shield className="w-3.5 h-3.5" />
              {t('ai.formula.generateTab.objectiveIndicators')}
            </label>
            <ObjectiveIndicatorsEditor
              indicators={constraints.objectiveIndicators || []}
              onChange={(v) => updateConstraint('objectiveIndicators', v)}
            />
            <p className="text-xs text-muted-foreground">
              {t('ai.formula.generateTab.objectiveIndicatorsHint')}
            </p>
          </div>

          {/* 舌象/脉象（第50批·舌脉录入）：结构化采集，作为辨证上下文透传后端 induce()。
              红线：舌脉在后端只进 supporting 绝不进 required（后端已保证），前端仅采集透传。
              可选：用户不填则 tongue/pulse 为 undefined，constraints.ts 不发送，向后兼容。
              选项全部取自后端 EVIDENCE_CATALOG 真实 sign 证据名，确保 _evidence_by_name 命中。 */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-muted-foreground flex items-center gap-1">
              <PersonStanding className="w-3.5 h-3.5" />
              {t('ai.formula.generateTab.tonguePulse')}
            </label>

            {/* 舌质（可多选标签，复用体质标签按钮惯例） */}
            <div>
              <p className="text-xs text-muted-foreground mb-1">{t('ai.formula.generateTab.tongueBody')}</p>
              <div className="flex flex-wrap gap-1.5">
                {TONGUE_BODY_OPTIONS.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => toggleTongue(term)}
                    className={cn(
                      'flex items-center justify-center min-h-[44px] px-3 rounded-md text-xs border transition-all',
                      (constraints.tongue || []).includes(term)
                        ? 'bg-primary/10 border-primary text-primary'
                        : 'bg-muted border-transparent hover:border-muted-foreground/30',
                    )}
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>

            {/* 舌苔（可多选标签） */}
            <div>
              <p className="text-xs text-muted-foreground mb-1">{t('ai.formula.generateTab.tongueCoating')}</p>
              <div className="flex flex-wrap gap-1.5">
                {TONGUE_COATING_OPTIONS.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => toggleTongue(term)}
                    className={cn(
                      'flex items-center justify-center min-h-[44px] px-3 rounded-md text-xs border transition-all',
                      (constraints.tongue || []).includes(term)
                        ? 'bg-primary/10 border-primary text-primary'
                        : 'bg-muted border-transparent hover:border-muted-foreground/30',
                    )}
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>

            {/* 脉象（单选标签，再次点击取消） */}
            <div>
              <p className="text-xs text-muted-foreground mb-1">{t('ai.formula.generateTab.pulse')}</p>
              <div className="flex flex-wrap gap-1.5">
                {PULSE_OPTIONS.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => togglePulse(term)}
                    className={cn(
                      'flex items-center justify-center min-h-[44px] px-3 rounded-md text-xs border transition-all',
                      constraints.pulse === term
                        ? 'bg-primary/10 border-primary text-primary'
                        : 'bg-muted border-transparent hover:border-muted-foreground/30',
                    )}
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>

            <p className="text-xs text-muted-foreground">
              {t('ai.formula.generateTab.tonguePulseHint')}
            </p>
          </div>

          {/* 烹饪方式 */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-muted-foreground flex items-center gap-1">
              <Utensils className="w-3.5 h-3.5" />
              {t('ai.formula.generateTab.cookingMethod')}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {COOKING_METHOD_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => updateConstraint('cookingMethod', opt.value as CookingMethod)}
                  className={cn(
                    'min-h-[44px] px-3 py-2 rounded-lg text-left transition-all border',
                    constraints.cookingMethod === opt.value
                      ? 'bg-primary/10 border-primary'
                      : 'bg-muted border-transparent hover:border-muted-foreground/30',
                  )}
                >
                  <div
                    className={cn(
                      'text-xs font-medium',
                      constraints.cookingMethod === opt.value
                        ? 'text-primary'
                        : 'text-foreground',
                    )}
                  >
                    {t(`ai.formula.generateTab.${opt.labelKey}`)}
                  </div>
                  <div className="text-xs text-muted-foreground">{t(`ai.formula.generateTab.${opt.descKey}`)}</div>
                </button>
              ))}
            </div>
          </div>

          {/* 禁用药材 */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-muted-foreground">
              {t('ai.formula.generateTab.contraindicatedHerbs')}
            </label>
            <TagInput
              tags={constraints.contraindications || []}
              onChange={(v) => updateConstraint('contraindications', v)}
              placeholder={t('ai.formula.generateTab.contraindicatedHerbsPlaceholder')}
            />
          </div>

          {/* 快捷操作 */}
          <div className="flex gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              className="flex-1 text-xs"
              onClick={() =>
                onChange({
                  ageGroup: 'adult',
                  allergies: [],
                  contraindications: [],
                  dietaryRestrictions: [],
                  conditions: [],
                  currentMedications: [],
                  cookingMethod: 'decoction',
                })
              }
            >
              {t('ai.formula.generateTab.resetConstraints')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="flex-1 text-xs"
              onClick={() =>
                onChange({
                  ageGroup: 'children',
                  allergies: [],
                  contraindications: [],
                  dietaryRestrictions: [],
                  conditions: [],
                  currentMedications: [],
                  cookingMethod: 'soup',
                })
              }
            >
              {t('ai.formula.generateTab.childrenMode')}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

// Re-export types for convenience (already exported at top of file)
