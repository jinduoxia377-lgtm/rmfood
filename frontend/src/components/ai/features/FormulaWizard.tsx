import React, { useState, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'framer-motion';

import { logger } from '@/utils/safeLogger';
import {
  Target,
  Settings,
  Sliders,
  ChevronLeft,
  ChevronRight,
  Check,
  Save,
  FolderOpen,
  Trash2,
  Droplets,
  Thermometer,
  Gauge,
  Shield,
  AlertTriangle,
  DollarSign,
  Leaf,
  Award,
  Globe,
  Ban,
  Sparkles,
  Eye,
} from 'lucide-react';

export interface EfficacyType {
  id: string;
  label: string;
  category: string;
  icon?: React.ReactNode;
}

export interface ConstraintConfig {
  phRange: [number, number];
  temperature: 'room' | 'heated' | 'refrigerated';
  viscosity: 'watery' | 'lotion' | 'cream' | 'solid';
  irritationLevel: 'none' | 'low' | 'acceptable';
  excludedAllergens: string[];
  maxCostPerKg: number | null;
}

export interface AdvancedOptions {
  sourcePreference: ('natural' | 'synthetic' | 'fermented' | 'plant_extract')[];
  certifications: ('organic' | 'gmp' | 'iso' | 'halal' | 'kosher')[];
  targetMarket: ('china' | 'eu' | 'usa' | 'japan' | 'global')[];
  specialRestrictions: ('no_preservative' | 'no_fragrance' | 'no_colorant')[];
}

export interface WizardConfig {
  efficacies: { id: string; weight: number }[];
  constraints: ConstraintConfig;
  advanced: AdvancedOptions;
}

export interface PresetData {
  id: string;
  name: string;
  description: string;
  config: WizardConfig;
  createdAt: number;
  updatedAt: number;
}

interface FormulaWizardProps {
  onComplete: (config: WizardConfig) => void;
  onCancel?: () => void;
  initialConfig?: Partial<WizardConfig>;
  className?: string;
}

const EFFICACY_TYPES: EfficacyType[] = [
  { id: 'moisturizing', label: 'ai.wizard.efficacy.moisturizing', category: 'ai.wizard.category.basic', icon: <Droplets className="w-4 h-4" /> },
  { id: 'antioxidant', label: 'ai.wizard.efficacy.antioxidant', category: 'ai.wizard.category.antiAging', icon: <Shield className="w-4 h-4" /> },
  { id: 'whitening', label: 'ai.wizard.efficacy.whitening', category: 'ai.wizard.category.whitening', icon: <Sparkles className="w-4 h-4" /> },
  { id: 'anti_inflammatory', label: 'ai.wizard.efficacy.antiInflammatory', category: 'ai.wizard.category.soothing', icon: <AlertTriangle className="w-4 h-4" /> },
  { id: 'repair', label: 'ai.wizard.efficacy.repair', category: 'ai.wizard.category.barrier', icon: <Shield className="w-4 h-4" /> },
  { id: 'anti_aging', label: 'ai.wizard.efficacy.antiAging', category: 'ai.wizard.category.antiAging', icon: <Gauge className="w-4 h-4" /> },
  { id: 'oil_control', label: 'ai.wizard.efficacy.oilControl', category: 'ai.wizard.category.pore', icon: <Droplets className="w-4 h-4" /> },
  { id: 'acne_treatment', label: 'ai.wizard.efficacy.acne', category: 'ai.wizard.category.acne', icon: <AlertTriangle className="w-4 h-4" /> },
  { id: 'sun_protection', label: 'ai.wizard.efficacy.sunProtection', category: 'ai.wizard.category.sunProtection', icon: <Shield className="w-4 h-4" /> },
  { id: 'firming', label: 'ai.wizard.efficacy.firming', category: 'ai.wizard.category.antiAging', icon: <Gauge className="w-4 h-4" /> },
  { id: 'brightening', label: 'ai.wizard.efficacy.brightening', category: 'ai.wizard.category.whitening', icon: <Sparkles className="w-4 h-4" /> },
  { id: 'soothing', label: 'ai.wizard.efficacy.soothing', category: 'ai.wizard.category.sensitive', icon: <Leaf className="w-4 h-4" /> },
];

const PRESET_CONFIGS: { id: string; name: string; description: string; config: Partial<WizardConfig> }[] = [
  {
    id: 'strong_moisture',
    name: 'ai.wizard.preset.strongMoisture.name',
    description: 'ai.wizard.preset.strongMoisture.desc',
    config: {
      efficacies: [
        { id: 'moisturizing', weight: 80 },
        { id: 'repair', weight: 60 },
        { id: 'soothing', weight: 50 },
      ],
    },
  },
  {
    id: 'balanced',
    name: 'ai.wizard.preset.balanced.name',
    description: 'ai.wizard.preset.balanced.desc',
    config: {
      efficacies: [
        { id: 'moisturizing', weight: 50 },
        { id: 'antioxidant', weight: 45 },
        { id: 'whitening', weight: 40 },
        { id: 'anti_aging', weight: 35 },
      ],
    },
  },
  {
    id: 'cost_priority',
    name: 'ai.wizard.preset.costPriority.name',
    description: 'ai.wizard.preset.costPriority.desc',
    config: {
      efficacies: [
        { id: 'moisturizing', weight: 60 },
        { id: 'soothing', weight: 40 },
      ],
      constraints: {
        maxCostPerKg: 100,
      } as ConstraintConfig,
    },
  },
];

const ALLERGEN_OPTIONS = [
  { id: 'nuts', label: 'ai.wizard.allergen.nuts' },
  { id: 'dairy', label: 'ai.wizard.allergen.dairy' },
  { id: 'gluten', label: 'ai.wizard.allergen.gluten' },
  { id: 'soy', label: 'ai.wizard.allergen.soy' },
  { id: 'seafood', label: 'ai.wizard.allergen.seafood' },
  { id: 'eggs', label: 'ai.wizard.allergen.eggs' },
];

const STORAGE_KEY = 'formula_wizard_presets';

function loadPresets(): PresetData[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? JSON.parse(stored) : [];
  } catch {
    return [];
  }
}

function savePresets(presets: PresetData[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(presets));
  } catch (e) {
    logger.warn('Failed to save presets:', e);
  }
}

export function FormulaWizard({ onComplete, onCancel, initialConfig, className = '' }: FormulaWizardProps) {
  const { t } = useTranslation();
  const [currentStep, setCurrentStep] = useState(0);
  const [efficacies, setEfficacies] = useState<{ id: string; weight: number }[]>(initialConfig?.efficacies || []);
  const [constraints, setConstraints] = useState<ConstraintConfig>(
    initialConfig?.constraints || {
      phRange: [5.5, 7.0],
      temperature: 'room',
      viscosity: 'lotion',
      irritationLevel: 'low',
      excludedAllergens: [],
      maxCostPerKg: null,
    },
  );
  const [advanced, setAdvanced] = useState<AdvancedOptions>(
    initialConfig?.advanced || {
      sourcePreference: [],
      certifications: [],
      targetMarket: [],
      specialRestrictions: [],
    },
  );
  const [presets, setPresets] = useState<PresetData[]>(loadPresets);
  const [showPresetManager, setShowPresetManager] = useState(false);
  const [showPreview, setShowPreview] = useState(true);

  const steps = [
    { title: t('ai.wizard.step.efficacy.title'), icon: <Target className="w-5 h-5" />, description: t('ai.wizard.step.efficacy.desc') },
    { title: t('ai.wizard.step.constraints.title'), icon: <Settings className="w-5 h-5" />, description: t('ai.wizard.step.constraints.desc') },
    { title: t('ai.wizard.step.advanced.title'), icon: <Sliders className="w-5 h-5" />, description: t('ai.wizard.step.advanced.desc') },
  ];

  const toggleEfficacy = useCallback((efficacyId: string) => {
    setEfficacies((prev) => {
      const exists = prev.find((e) => e.id === efficacyId);
      if (exists) {
        return prev.filter((e) => e.id !== efficacyId);
      }
      return [...prev, { id: efficacyId, weight: 50 }];
    });
  }, []);

  const updateEfficacyWeight = useCallback((efficacyId: string, weight: number) => {
    setEfficacies((prev) =>
      prev.map((e) => (e.id === efficacyId ? { ...e, weight: Math.max(0, Math.min(100, weight)) } : e)),
    );
  }, []);

  const applyPreset = useCallback(
    (presetId: string) => {
      const preset = [...PRESET_CONFIGS, ...presets].find((p) => p.id === presetId);
      if (!preset?.config) return;

      if (preset.config.efficacies) {
        setEfficacies(preset.config.efficacies);
      }
      if (preset.config.constraints) {
        setConstraints((prev) => ({ ...prev, ...preset.config.constraints }));
      }
      if (preset.config.advanced) {
        setAdvanced((prev) => ({ ...prev, ...preset.config.advanced }));
      }
    },
    [presets],
  );

  const saveCurrentAsPreset = useCallback(
    (name: string) => {
      const newPreset: PresetData = {
        id: `custom_${Date.now()}`,
        name,
        description: t('ai.wizard.preset.customDesc', { date: new Date().toLocaleDateString('zh-CN') }),
        config: { efficacies, constraints, advanced },
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };

      setPresets((prev) => {
        const updated = [...prev, newPreset];
        savePresets(updated);
        return updated;
      });
    },
    [efficacies, constraints, advanced, t],
  );

  const deletePreset = useCallback((presetId: string) => {
    setPresets((prev) => {
      const updated = prev.filter((p) => p.id !== presetId);
      savePresets(updated);
      return updated;
    });
  }, []);

  const handleNext = useCallback(() => {
    if (currentStep < steps.length - 1) {
      setCurrentStep((prev) => prev + 1);
    } else {
      onComplete({ efficacies, constraints, advanced });
    }
  }, [currentStep, steps.length, onComplete, efficacies, constraints, advanced]);

  const handlePrev = useCallback(() => {
    if (currentStep > 0) {
      setCurrentStep((prev) => prev - 1);
    }
  }, [currentStep]);

  const handleSkip = useCallback(() => {
    if (currentStep < steps.length - 1) {
      setCurrentStep((prev) => prev + 1);
    } else {
      onComplete({ efficacies, constraints, advanced });
    }
  }, [currentStep, steps.length, onComplete, efficacies, constraints, advanced]);

  const canProceed = useMemo(() => {
    switch (currentStep) {
      case 0:
        return efficacies.length > 0;
      case 1:
      case 2:
        return true;
      default:
        return false;
    }
  }, [currentStep, efficacies.length]);

  const totalWeight = useMemo(() => efficacies.reduce((sum, e) => sum + e.weight, 0), [efficacies]);

  const previewData = useMemo(
    () => ({
      selectedEfficacies: efficacies.map((e) => {
        const type = EFFICACY_TYPES.find((t) => t.id === e.id);
        return { ...type, weight: e.weight };
      }),
      constraints,
      advanced,
      totalWeight,
    }),
    [efficacies, constraints, advanced, totalWeight],
  );

  return (
    <div
      className={`bg-white dark:bg-neutral-900 rounded-2xl shadow-xl border border-neutral-200 dark:border-neutral-800 overflow-hidden ${className}`}
    >
      {/* 步骤指示器 */}
      <div className="px-8 pt-6 pb-4 bg-gradient-to-r from-neutral-50 to-white dark:from-neutral-800 dark:to-neutral-900 border-b border-neutral-100 dark:border-neutral-800">
        <div className="flex items-center justify-between max-w-2xl mx-auto">
          {steps.map((step, index) => (
            <React.Fragment key={step.title}>
              <div className="flex flex-col items-center gap-2">
                <motion.div
                  animate={{
                    backgroundColor: index <= currentStep ? 'rgb(16, 185, 129)' : 'rgb(229, 231, 235)',
                    scale: index === currentStep ? 1.1 : 1,
                  }}
                  transition={{ duration: 0.3 }}
                  className={`w-10 h-10 rounded-full flex items-center justify-center text-white font-semibold text-sm shadow-md ${
                    index <= currentStep ? 'bg-primary-500' : 'bg-neutral-200 dark:bg-neutral-700'
                  }`}
                >
                  {index < currentStep ? <Check className="w-5 h-5" /> : index + 1}
                </motion.div>
                <span
                  className={`text-xs font-medium ${
                    index === currentStep ? 'text-primary-700 dark:text-primary-700' : 'text-neutral-500'
                  }`}
                >
                  {step.title}
                </span>
              </div>
              {index < steps.length - 1 && (
                <motion.div
                  animate={{ backgroundColor: index < currentStep ? 'rgb(16, 185, 129)' : 'rgb(229, 231, 235)' }}
                  className="flex-1 h-0.5 mx-3 rounded"
                />
              )}
            </React.Fragment>
          ))}
        </div>
      </div>

      {/* 主内容区 */}
      <div className="flex min-h-[520px]">
        {/* 左侧：表单区域 */}
        <div className="flex-1 p-6 overflow-y-auto">
          <AnimatePresence mode="wait">
            <motion.div
              key={currentStep}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.25 }}
            >
              {/* Step 1: 目标功效选择 */}
              {currentStep === 0 && (
                <div className="space-y-6">
                  <div>
                    <h3 className="text-lg font-semibold text-neutral-900 dark:text-white mb-2">{t('ai.wizard.selectEfficacyTitle')}</h3>
                    <p className="text-sm text-neutral-500 dark:text-neutral-400">
                      {t('ai.wizard.selectEfficacyHint')}
                    </p>
                  </div>

                  {/* 快捷预设 */}
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ai.wizard.quickPresets')}</label>
                    <div className="flex flex-wrap gap-2">
                      {[...PRESET_CONFIGS, ...presets].map((preset) => (
                        <button
                          key={preset.id}
                          onClick={() => applyPreset(preset.id)}
                          className="px-3 py-1.5 text-xs rounded-lg bg-neutral-100 dark:bg-neutral-800 hover:bg-primary-50 dark:hover:bg-primary-900/20 hover:text-primary-700 dark:hover:text-primary-600 transition-colors border border-transparent hover:border-success-200 dark:hover:border-success-800"
                        >
                          {t(preset.name)}
                        </button>
                      ))}
                      <button
                        onClick={() => setShowPresetManager(!showPresetManager)}
                        className="px-3 py-1.5 text-xs rounded-lg bg-secondary-50 dark:bg-secondary-300/20 text-secondary-600 dark:text-secondary-700 hover:bg-secondary-100 dark:hover:bg-secondary-900/30 transition-colors"
                      >
                        <FolderOpen className="w-3 h-3 inline mr-1" />
                        {t('ai.wizard.managePresets')}
                      </button>
                    </div>
                  </div>

                  {/* 预设管理面板 */}
                  <AnimatePresence>
                    {showPresetManager && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        className="overflow-hidden"
                      >
                        <PresetManager
                          presets={presets}
                          onSave={saveCurrentAsPreset}
                          onDelete={deletePreset}
                          onClose={() => setShowPresetManager(false)}
                        />
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* 功效选择网格 */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                    {EFFICACY_TYPES.map((type) => {
                      const selected = efficacies.find((e) => e.id === type.id);
                      return (
                        <motion.button
                          key={type.id}
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.98 }}
                          onClick={() => toggleEfficacy(type.id)}
                          className={`p-3 rounded-xl border-2 transition-all text-left ${
                            selected
                              ? 'border-success-500 bg-primary-50 dark:bg-primary-300/20 shadow-md'
                              : 'border-neutral-200 dark:border-neutral-700 hover:border-neutral-300 dark:hover:border-neutral-600'
                          }`}
                        >
                          <div className="flex items-center gap-2 mb-2">
                            <span className={selected ? 'text-primary-700' : 'text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]'}>{type.icon}</span>
                            <span
                              className={`text-sm font-medium ${selected ? 'text-primary-700 dark:text-primary-700' : 'text-neutral-700 dark:text-neutral-300'}`}
                            >
                              {t(type.label)}
                            </span>
                          </div>
                          {selected && (
                            <div className="space-y-1">
                              <input
                                type="range"
                                min="0"
                                max="100"
                                value={selected.weight}
                                onChange={(e) => updateEfficacyWeight(type.id, Number(e.target.value))}
                                onClick={(e) => e.stopPropagation()}
                                className="w-full h-1.5 bg-neutral-200 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                                aria-label={t('ai.wizard.efficacyWeightAria')}
                              />
                              <span className="text-xs text-primary-700 font-medium">{selected.weight}%</span>
                            </div>
                          )}
                        </motion.button>
                      );
                    })}
                  </div>

                  {/* 权重汇总 */}
                  {efficacies.length > 0 && (
                    <div className="p-3 bg-neutral-50 dark:bg-neutral-800 rounded-lg">
                      <span className="text-sm text-neutral-600 dark:text-neutral-400">
                        {t('ai.wizard.weightSummary', { count: efficacies.length })}
                        <span className="font-semibold text-primary-700">{totalWeight}%</span>
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Step 2: 约束条件配置 */}
              {currentStep === 1 && (
                <div className="space-y-6">
                  <div>
                    <h3 className="text-lg font-semibold text-neutral-900 dark:text-white mb-2">{t('ai.wizard.step2Title')}</h3>
                    <p className="text-sm text-neutral-500 dark:text-neutral-400">{t('ai.wizard.step2Desc')}</p>
                  </div>

                  {/* pH 范围 */}
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300 flex items-center gap-2">
                      <Droplets className="w-4 h-4" />
                      {t('ai.wizard.phRange')}: {constraints.phRange[0].toFixed(1)} - {constraints.phRange[1].toFixed(1)}
                    </label>
                    <div className="flex items-center gap-4">
                      <input
                        type="range"
                        min="3.5"
                        max="9.0"
                        step="0.1"
                        value={constraints.phRange[0]}
                        onChange={(e) =>
                          setConstraints((prev) => ({
                            ...prev,
                            phRange: [Math.min(Number(e.target.value), prev.phRange[1]), prev.phRange[1]],
                          }))
                        }
                        className="flex-1 accent-error-500"
                        aria-label={t('ai.wizard.phMin')}
                      />
                      <input
                        type="range"
                        min="3.5"
                        max="9.0"
                        step="0.1"
                        value={constraints.phRange[1]}
                        onChange={(e) =>
                          setConstraints((prev) => ({
                            ...prev,
                            phRange: [prev.phRange[0], Math.max(Number(e.target.value), prev.phRange[0])],
                          }))
                        }
                        className="flex-1 accent-success-500"
                        aria-label={t('ai.wizard.phMax')}
                      />
                    </div>
                  </div>

                  {/* 温度范围 */}
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300 flex items-center gap-2">
                      <Thermometer className="w-4 h-4" />
                      {t('ai.wizard.temperature')}
                    </label>
                    <div className="flex gap-2">
                      {(['room', 'heated', 'refrigerated'] as const).map((temp) => (
                        <button
                          key={temp}
                          onClick={() => setConstraints((prev) => ({ ...prev, temperature: temp }))}
                          className={`flex-1 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                            constraints.temperature === temp
                              ? 'bg-primary-container text-primary-main shadow-md'
                              : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700'
                          }`}
                        >
                          {t(`ai.wizard.temp.${temp}`)}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 粘度类型 */}
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300 flex items-center gap-2">
                      <Gauge className="w-4 h-4" />
                      {t('ai.wizard.viscosity')}
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {(['watery', 'lotion', 'cream', 'solid'] as const).map((visc) => (
                        <button
                          key={visc}
                          onClick={() => setConstraints((prev) => ({ ...prev, viscosity: visc }))}
                          className={`px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                            constraints.viscosity === visc
                              ? 'bg-primary-container text-primary-main shadow-md'
                              : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700'
                          }`}
                        >
                          {t(`ai.wizard.visc.${visc}`)}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 刺激性限制 */}
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300 flex items-center gap-2">
                      <Shield className="w-4 h-4" />
                      {t('ai.wizard.irritationLabel')}
                    </label>
                    <div className="flex gap-2">
                      {(
                        [
                          { value: 'none', label: t('ai.wizard.irritation.none') },
                          { value: 'low', label: t('ai.wizard.irritation.low') },
                          { value: 'acceptable', label: t('ai.wizard.irritation.acceptable') },
                        ] as const
                      ).map((level) => (
                        <button
                          key={level.value}
                          onClick={() => setConstraints((prev) => ({ ...prev, irritationLevel: level.value }))}
                          className={`flex-1 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                            constraints.irritationLevel === level.value
                              ? 'bg-primary-container text-primary-main shadow-md'
                              : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700'
                          }`}
                        >
                          {level.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 过敏原排除 */}
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4" />
                      {t('ai.wizard.excludeAllergens')}
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {ALLERGEN_OPTIONS.map((allergen) => (
                        <button
                          key={allergen.id}
                          onClick={() =>
                            setConstraints((prev) => ({
                              ...prev,
                              excludedAllergens: prev.excludedAllergens.includes(allergen.id)
                                ? prev.excludedAllergens.filter((a) => a !== allergen.id)
                                : [...prev.excludedAllergens, allergen.id],
                            }))
                          }
                          className={`px-3 py-1.5 rounded-lg text-sm transition-all ${
                            constraints.excludedAllergens.includes(allergen.id)
                              ? 'bg-error-100 dark:bg-error-300/25 text-error-700 dark:text-error-600 border border-error-300 dark:border-error-700'
                              : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 border border-transparent hover:border-neutral-300'
                          }`}
                        >
                          {constraints.excludedAllergens.includes(allergen.id) && (
                            <Ban className="w-3 h-3 inline mr-1" />
                          )}
                          {t(allergen.label)}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 成本上限 */}
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300 flex items-center gap-2">
                      <DollarSign className="w-4 h-4" />
                      {t('ai.wizard.costCap')}{constraints.maxCostPerKg ? `: ¥${constraints.maxCostPerKg}/kg` : `: ${t('ai.wizard.noLimit')}`}
                    </label>
                    <div className="flex items-center gap-4">
                      <input
                        type="range"
                        min="0"
                        max="1000"
                        step="10"
                        value={constraints.maxCostPerKg || 0}
                        onChange={(e) =>
                          setConstraints((prev) => ({
                            ...prev,
                            maxCostPerKg: Number(e.target.value) || null,
                          }))
                        }
                        className="flex-1 accent-warning-500"
                        aria-label={t('ai.wizard.costCap')}
                      />
                      <button
                        onClick={() => setConstraints((prev) => ({ ...prev, maxCostPerKg: null }))}
                        className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] hover:text-neutral-700 underline"
                      >
                        {t('ai.wizard.clear')}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Step 3: 高级选项 */}
              {currentStep === 2 && (
                <div className="space-y-6">
                  <div>
                    <h3 className="text-lg font-semibold text-neutral-900 dark:text-white mb-2">{t('ai.wizard.step3Title')}</h3>
                    <p className="text-sm text-neutral-500 dark:text-neutral-400">{t('ai.wizard.step3Desc')}</p>
                  </div>

                  {/* 原料来源 */}
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300 flex items-center gap-2">
                      <Leaf className="w-4 h-4" />
                      {t('ai.wizard.sourcePreference')}
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {([
                        { value: 'natural' as const, label: t('ai.wizard.source.natural') },
                        { value: 'synthetic' as const, label: t('ai.wizard.source.synthetic') },
                        { value: 'fermented' as const, label: t('ai.wizard.source.fermented') },
                        { value: 'plant_extract' as const, label: t('ai.wizard.source.plantExtract') },
                      ] as const).map((source) => (
                        <button
                          key={source.value}
                          onClick={() =>
                            setAdvanced((prev) => ({
                              ...prev,
                              sourcePreference: prev.sourcePreference.includes(source.value)
                                ? prev.sourcePreference.filter((s) => s !== source.value)
                                : [...prev.sourcePreference, source.value],
                            }))
                          }
                          className={`px-3 py-1.5 rounded-lg text-sm transition-all ${
                            advanced.sourcePreference.includes(source.value)
                              ? 'bg-success-100 dark:bg-success-300/25 text-success-700 dark:text-success-600 border border-success-300 dark:border-success-700'
                              : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 border border-transparent hover:border-neutral-300'
                          }`}
                        >
                          {advanced.sourcePreference.includes(source.value) && (
                            <Check className="w-3 h-3 inline mr-1" />
                          )}
                          {source.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 认证要求 */}
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300 flex items-center gap-2">
                      <Award className="w-4 h-4" />
                      {t('ai.wizard.certifications')}
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {([
                        { value: 'organic' as const, label: t('ai.wizard.cert.organic') },
                        { value: 'gmp' as const, label: 'GMP' },
                        { value: 'iso' as const, label: 'ISO' },
                        { value: 'halal' as const, label: 'Halal' },
                        { value: 'kosher' as const, label: 'Kosher' },
                      ] as const).map((cert) => (
                        <button
                          key={cert.value}
                          onClick={() =>
                            setAdvanced((prev) => ({
                              ...prev,
                              certifications: prev.certifications.includes(cert.value)
                                ? prev.certifications.filter((c) => c !== cert.value)
                                : [...prev.certifications, cert.value],
                            }))
                          }
                          className={`px-3 py-1.5 rounded-lg text-sm transition-all ${
                            advanced.certifications.includes(cert.value)
                              ? 'bg-accent-100 dark:bg-accent-300/25 text-accent-700 dark:text-accent-700 border border-accent-300 dark:border-accent-700'
                              : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 border border-transparent hover:border-neutral-300'
                          }`}
                        >
                          {advanced.certifications.includes(cert.value) && (
                            <Check className="w-3 h-3 inline mr-1" />
                          )}
                          {cert.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 目标市场 */}
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300 flex items-center gap-2">
                      <Globe className="w-4 h-4" />
                      {t('ai.wizard.targetMarket')}
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {([
                        { value: 'china' as const, label: t('ai.wizard.market.china') },
                        { value: 'eu' as const, label: t('ai.wizard.market.eu') },
                        { value: 'usa' as const, label: t('ai.wizard.market.usa') },
                        { value: 'japan' as const, label: t('ai.wizard.market.japan') },
                        { value: 'global' as const, label: t('ai.wizard.market.global') },
                      ] as const).map((market) => (
                        <button
                          key={market.value}
                          onClick={() =>
                            setAdvanced((prev) => ({
                              ...prev,
                              targetMarket: prev.targetMarket.includes(market.value)
                                ? prev.targetMarket.filter((m) => m !== market.value)
                                : [...prev.targetMarket, market.value],
                            }))
                          }
                          className={`px-3 py-1.5 rounded-lg text-sm transition-all ${
                            advanced.targetMarket.includes(market.value)
                              ? 'bg-secondary-100 dark:bg-secondary-300/25 text-secondary-700 dark:text-secondary-700 border border-secondary-300 dark:border-secondary-700'
                              : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 border border-transparent hover:border-neutral-300'
                          }`}
                        >
                          {advanced.targetMarket.includes(market.value) && (
                            <Check className="w-3 h-3 inline mr-1" />
                          )}
                          {market.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 特殊工艺限制 */}
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300 flex items-center gap-2">
                      <Ban className="w-4 h-4" />
                      {t('ai.wizard.specialRestrictions')}
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {([
                        { value: 'no_preservative' as const, label: t('ai.wizard.restriction.noPreservative') },
                        { value: 'no_fragrance' as const, label: t('ai.wizard.restriction.noFragrance') },
                        { value: 'no_colorant' as const, label: t('ai.wizard.restriction.noColorant') },
                      ] as const).map((restriction) => (
                        <button
                          key={restriction.value}
                          onClick={() =>
                            setAdvanced((prev) => ({
                              ...prev,
                              specialRestrictions: prev.specialRestrictions.includes(restriction.value)
                                ? prev.specialRestrictions.filter((r) => r !== restriction.value)
                                : [...prev.specialRestrictions, restriction.value],
                            }))
                          }
                          className={`px-3 py-1.5 rounded-lg text-sm transition-all ${
                            advanced.specialRestrictions.includes(restriction.value)
                              ? 'bg-warning-100 dark:bg-warning-300/25 text-warning-700 dark:text-warning-700 border border-warning-300 dark:border-warning-700'
                              : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 border border-transparent hover:border-neutral-300'
                          }`}
                        >
                          {advanced.specialRestrictions.includes(restriction.value) && (
                            <Check className="w-3 h-3 inline mr-1" />
                          )}
                          {restriction.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* 右侧：预览面板 */}
        <AnimatePresence>
          {showPreview && (
            <motion.div
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 280, opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              className="border-l border-neutral-200 dark:border-neutral-700 bg-gradient-to-b from-neutral-50 to-white dark:from-neutral-800 dark:to-neutral-900 p-4 overflow-hidden"
            >
              <div className="flex items-center justify-between mb-4">
                <h4 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 flex items-center gap-2">
                  <Eye className="w-4 h-4" />
                  {t('ai.wizard.previewTitle')}
                </h4>
                <button onClick={() => setShowPreview(false)} className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] hover:text-neutral-600">
                  ✕
                </button>
              </div>

              <ConfigPreview data={previewData} currentStep={currentStep} />
            </motion.div>
          )}
        </AnimatePresence>

        {!showPreview && (
          <button
            onClick={() => setShowPreview(true)}
            className="absolute right-4 top-1/2 -translate-y-1/2 p-2 bg-white dark:bg-neutral-800 shadow-lg rounded-l-lg border border-r-0 border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50"
          >
            <Eye className="w-4 h-4 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]" />
          </button>
        )}
      </div>

      {/* 底部操作栏 */}
      <div className="px-8 py-4 bg-neutral-50 dark:bg-neutral-800/50 border-t border-neutral-200 dark:border-neutral-700 flex items-center justify-between">
        <div className="flex items-center gap-3">
          {currentStep > 0 && (
            <button
              onClick={handlePrev}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
              {t('ai.wizard.prev')}
            </button>
          )}

          {currentStep < steps.length - 1 && (
            <button
              onClick={handleSkip}
              className="text-sm text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300 underline"
            >
              {t('ai.wizard.skip')}
            </button>
          )}
        </div>

        <div className="flex items-center gap-3">
          {onCancel && (
            <button
              onClick={onCancel}
              className="px-4 py-2 text-sm font-medium text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg transition-colors"
            >
              {t('ai.wizard.cancel')}
            </button>
          )}

          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={handleNext}
            disabled={!canProceed && currentStep < steps.length - 1}
            className={`flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-semibold text-white shadow-lg transition-all ${
              canProceed || currentStep === steps.length - 1
                ? 'bg-gradient-to-r from-success-500 to-success-500 hover:from-success-600 hover:to-success-600'
                : 'bg-neutral-300 dark:bg-neutral-600 cursor-not-allowed'
            }`}
          >
            {currentStep === steps.length - 1 ? (
              <>
                <Check className="w-4 h-4" />
                {t('ai.wizard.finish')}
              </>
            ) : (
              <>
                {t('ai.wizard.next')}
                <ChevronRight className="w-4 h-4" />
              </>
            )}
          </motion.button>
        </div>
      </div>
    </div>
  );
}

function ConfigPreview({ data, currentStep }: { data: any; currentStep: number }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-4 text-sm">
      {currentStep >= 0 && data.selectedEfficacies?.length > 0 && (
        <div>
          <h5 className="text-xs font-semibold text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] uppercase tracking-wider mb-2">{t('ai.wizard.previewEfficacy')}</h5>
          <div className="space-y-1.5">
            {data.selectedEfficacies.slice(0, 5).map((e: any) => (
              <div key={e.id} className="flex items-center justify-between">
                <span className="text-neutral-700 dark:text-neutral-300">{e.label}</span>
                <span className="text-primary-700 font-medium">{e.weight}%</span>
              </div>
            ))}
            {data.selectedEfficacies.length > 5 && (
              <div className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('ai.wizard.more', { count: data.selectedEfficacies.length - 5 })}</div>
            )}
          </div>
        </div>
      )}

      {currentStep >= 1 && (
        <div>
          <h5 className="text-xs font-semibold text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] uppercase tracking-wider mb-2">{t('ai.wizard.previewConstraints')}</h5>
          <div className="space-y-1 text-neutral-600 dark:text-neutral-400">
            <div>
              pH: {data.constraints?.phRange?.[0]}-{data.constraints?.phRange?.[1]}
            </div>
            <div>
              {t('ai.wizard.temperature')}:{' '}
              {t(`ai.wizard.temp.${data.constraints?.temperature as string}`, { defaultValue: '-' })}
            </div>
            <div>
              {t('ai.wizard.viscosity')}:{' '}
              {t(`ai.wizard.visc.${data.constraints?.viscosity as string}`, { defaultValue: '-' })}
            </div>
            {data.constraints?.maxCostPerKg && <div>{t('ai.wizard.costCap')}: ¥{data.constraints.maxCostPerKg}/kg</div>}
          </div>
        </div>
      )}

      {currentStep >= 2 && (
        <div>
          <h5 className="text-xs font-semibold text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] uppercase tracking-wider mb-2">{t('ai.wizard.step.advanced.title')}</h5>
          <div className="space-y-1 text-neutral-600 dark:text-neutral-400">
            {data.advanced?.sourcePreference?.length > 0 && (
              <div>{t('ai.wizard.previewSource')}: {data.advanced.sourcePreference.join(', ')}</div>
            )}
            {data.advanced?.certifications?.length > 0 && <div>{t('ai.wizard.previewCert')}: {data.advanced.certifications.join(', ')}</div>}
            {data.advanced?.targetMarket?.length > 0 && <div>{t('ai.wizard.previewMarket')}: {data.advanced.targetMarket.join(', ')}</div>}
          </div>
        </div>
      )}
    </div>
  );
}

function PresetManager({
  presets,
  onSave,
  onDelete,
  onClose,
}: {
  presets: PresetData[];
  onSave: (name: string) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}) {
  const [newPresetName, setNewPresetName] = useState('');
  const { t } = useTranslation();

  return (
    <div className="p-4 bg-neutral-50 dark:bg-neutral-800 rounded-xl space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">{t('ai.wizard.manageCustomPresets')}</h4>
        <button onClick={onClose} className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] hover:text-neutral-600 text-sm">
          ✕
        </button>
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          value={newPresetName}
          onChange={(e) => setNewPresetName(e.target.value)}
          placeholder={t('ai.wizard.presetNamePlaceholder')}
          className="flex-1 px-3 py-1.5 text-sm border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-700 focus:outline-none focus:ring-2 focus:ring-success-500"
        />
        <button
          onClick={() => {
            if (newPresetName.trim()) {
              onSave(newPresetName.trim());
              setNewPresetName('');
            }
          }}
          disabled={!newPresetName.trim()}
          aria-label={t('ai.wizard.savePreset')}
          className="px-3 py-1.5 bg-primary-container text-primary-main text-sm rounded-lg hover:bg-primary-container disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
        </button>
      </div>

      {presets.length === 0 ? (
        <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] text-center py-2">{t('ai.wizard.noCustomPresets')}</p>
      ) : (
        <div className="space-y-2 max-h-40 overflow-y-auto">
          {presets.map((preset) => (
            <div key={preset.id} className="flex items-center justify-between p-2 bg-white dark:bg-neutral-700 rounded-lg">
              <div>
                <div className="text-sm font-medium text-neutral-700 dark:text-neutral-300">{t(preset.name)}</div>
                <div className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t(preset.description)}</div>
              </div>
              <button
                onClick={() => onDelete(preset.id)}
                aria-label={t('ai.wizard.deletePreset')}
                className="p-1 text-error-500 hover:bg-error-50 dark:hover:bg-error-900/20 rounded"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default FormulaWizard;
