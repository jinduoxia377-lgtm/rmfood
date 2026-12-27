/**
 * StabilityPredictTab - 稳定性评估模块 (增强版)
 *
 * 从 35% 提升至 70% 的深度开发版本
 * 集成时间序列图、保质期预测算法、因素分析等核心功能
 *
 * 架构设计：
 * - 左侧：输入与参数配置（40%）
 * - 右侧：可视化结果展示（60%）
 */

import { useState, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation } from '@tanstack/react-query';
import { aiApi } from '@/api/ai';
import { logger } from '@/utils/safeLogger';
import { Button, Card, Select, Badge, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui';
import {
  BarChart3,
  Thermometer,
  Droplets,
  Sun,
  Package,
  Clock,
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  TrendingDown,
  Info,
  Database,
} from 'lucide-react';

import { StabilityDegradationChart } from './components/StabilityDegradationChart';
import {
  buildIngredientParamsView,
  formatConfidence,
  hasCatalogOnly,
  hasUnsupported,
  paramsSourceI18nKey,
  paramsSourceVariant,
  summarizeCoverage,
  type StabilityCoverageView,
  type StabilityIngredientParamsView,
} from './stabilityParamsSource';

import { stabilityPredictor } from '@/services/stabilityPredictor';
import type { StabilityAssessment, StorageCondition } from '@/types/stability.types';

interface AiParamsSummary {
  coverage: StabilityCoverageView;
  items: StabilityIngredientParamsView[];
}

export function StabilityPredictTab() {
  const { t } = useTranslation();
  const [stabilityInput, setStabilityInput] = useState('');
  const [stabilityResult, setStabilityResult] = useState<StabilityAssessment | null>(null);
  const [stabilityError, setStabilityError] = useState<string | null>(null);

  const [temperature, setTemperature] = useState<number>(25);
  const [humidity, setHumidity] = useState<number>(60);
  const [lightExposure, setLightExposure] = useState<'dark' | 'ambient' | 'bright'>('ambient');
  const [packaging, setPackaging] = useState<'sealed' | 'semi-permeable' | 'open'>('sealed');

  /** 当前结果来源：本地计算 / AI 分析（用于同屏对照口径提示） */
  const [resultSource, setResultSource] = useState<'local' | 'ai' | null>(null);
  /**
   * 本地计算是否使用了「简化参数」（后端 /stability/params 不可用时的兜底）。
   * true 时 UI 明确标注「本地估算（简化参数，仅供参考）」，不冒充精确值。
   */
  const [localSimplified, setLocalSimplified] = useState(false);

  /**
   * AI 结果的参数来源 / 置信度（第六轮新增）。
   * null 表示当前结果来自本地计算或后端未返回 coverage（旧缓存）。
   */
  const [aiParams, setAiParams] = useState<AiParamsSummary | null>(null);

  /** 后端 risk_factors.type → 可读降解机理名 */
  const DEGRADATION_TYPE_LABELS: Record<string, string> = {
    oxidation: t('ai.stability.tab.degradation.oxidation'),
    hydrolysis: t('ai.stability.tab.degradation.hydrolysis'),
    light_sensitivity: t('ai.stability.tab.degradation.light_sensitivity'),
    ph_sensitivity: t('ai.stability.tab.degradation.ph_sensitivity'),
    high_humidity: t('ai.stability.tab.degradation.high_humidity'),
    unknown_ingredient: t('ai.stability.tab.degradation.unknown_ingredient'),
    catalog_only_input: t('ai.stability.tab.degradation.catalog_only_input', {
      defaultValue: '目录收录但无稳定性参数',
    }),
    thermal: t('ai.stability.tab.degradation.thermal'),
    microbial: t('ai.stability.tab.degradation.microbial'),
  };

  const mutation = useMutation({
    mutationFn: async (names: string[]) => {
      // 先取后端同源参数（带缓存）：既让本地补全因素贡献与 AI 同口径，
      // 也避免本地/AI 两套 Arrhenius 参数导致同条件结果相差数倍。
      await stabilityPredictor.loadRemoteParams();
      // 把全部储存条件透传给 AI 稳定性引擎（原先只传 temperature，
      // humidity/lightExposure/packaging 对 AI 路径完全无作用）。
      return await aiApi.stabilityPredict(
        names.map((name) => ({ name })),
        temperature,
        humidity,
        lightExposure,
        packaging,
      );
    },
    onSuccess: (data, variables) => {
      const risks = data.risk_factors ?? [];
      const inputNames = variables || stabilityInput.split(/[,，、;；\n]/).map((s) => s.trim()).filter(Boolean);

      // 用本地预测器补全：因素贡献 / 降解途径 / 关键因素 / 建议
      // （与 AI 分析共用 /stability/params 同一参数源）
      const condition: StorageCondition = { temperature, humidity, lightExposure, packaging };
      const localResult = stabilityPredictor.predict({
        initialPotency: 100,
        targetPotency: 90,
        storageCondition: condition,
        ingredients: inputNames,
      });

      // 降解途径：按机理去重（与"关键影响因素"刻意区分）
      const pathways = Array.from(new Set(risks.map((r) => DEGRADATION_TYPE_LABELS[r.type] ?? r.type)));

      // 关键影响因素：按严重度降序取前 5 条完整描述
      const critical = [...risks]
        .sort((a, b) => (b.severity ?? 0) - (a.severity ?? 0))
        .slice(0, 5)
        .map((r) => r.description ?? `${DEGRADATION_TYPE_LABELS[r.type] ?? r.type}（严重度 ${(r.severity ?? 0).toFixed(2)}）`);

      const mapped: StabilityAssessment = {
        // 后端 stability_score 为 0-1；展示层/阈值/进度条全按 0-100 刻度，需 ×100 对齐
        score: data.stability_score * 100,
        shelfLifeDays: data.estimated_shelf_life_months * 30,
        // 后端不返回/为空时回退到本地机理预测，避免 AI 结果页出现空区块
        degradationPathway: pathways.length > 0 ? pathways : localResult.degradationPathway,
        criticalFactors: critical.length > 0 ? critical : localResult.criticalFactors,
        storageRecommendations: (data.storage_advice && data.storage_advice.length > 0)
          ? data.storage_advice
          : localResult.storageRecommendations,
        timeSeriesData: (data.monthly_curve ?? []).map((c) => {
          // 后端 remaining_pct 是 0-1；图表期望 0-100 刻度
          const potency = Math.max(0, Math.min(100, (c.remaining_pct ?? 0) * 100));
          return {
            time: c.month,
            timeUnit: 'month' as const,
            potency,
            // 杂质含量与效力保留互补，不再乘无依据的 ×80 系数
            impurities: Math.max(0, 100 - potency),
          };
        }),
        factorContributions: localResult.factorContributions,
      };
      setStabilityResult(mapped);
      setStabilityError(null);
      setResultSource('ai');
      // 参数来源 / 置信度：只增不改，旧后端（无 coverage）时降级为 null
      const items = buildIngredientParamsView(data.ingredient_contribution);
      setAiParams(
        items.length > 0
          ? {
              coverage: summarizeCoverage(data.coverage, inputNames.length),
              items,
            }
          : null,
      );
      // AI 路径以自身评分为准；本地补全是否走简化参数不影响 AI 结果
      setLocalSimplified(false);
    },
    onError: (err) => {
      // 原先无 onError 分支，后端 500/404 静默吞掉，用户只看到"没有反应"
      const msg = err instanceof Error ? err.message : '稳定性预测请求失败';
      setStabilityError(msg);
      logger.error('[StabilityPredictTab] predict failed:', err);
    },
  });

  const handlePredict = useCallback(() => {
    setStabilityError(null);
    const names = stabilityInput
      .split(/[,，、;；\n]/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (names.length === 0) return;

    mutation.mutate(names);
  }, [stabilityInput, temperature, humidity, lightExposure, packaging, mutation]);

  const handleLocalPredict = useCallback(async () => {
    setStabilityError(null);
    const names = stabilityInput
      .split(/[,，、;；\n]/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (names.length === 0) return;

    // 先加载后端同源参数：本地计算与 AI 分析必须用同一参数源。
    // 加载失败时 loadRemoteParams 静默返回 null，predict 回退简化模型，
    // 下方 UI 会标注「本地估算（简化参数，仅供参考）」。
    await stabilityPredictor.loadRemoteParams();

    const condition: StorageCondition = {
      temperature,
      humidity,
      lightExposure,
      packaging,
    };

    const result = stabilityPredictor.predict({
      initialPotency: 100,
      targetPotency: 90,
      storageCondition: condition,
      ingredients: names,
    });

    setStabilityResult(result);
    setResultSource('local');
    setAiParams(null);
    setLocalSimplified(result.parameterSource !== 'remote');
  }, [stabilityInput, temperature, humidity, lightExposure, packaging]);

  const handleClear = useCallback(() => {
    setStabilityInput('');
    setStabilityResult(null);
    setStabilityError(null);
    setResultSource(null);
    setAiParams(null);
    setLocalSimplified(false);
  }, []);

  const parsedIngredients = useMemo(() => {
    return stabilityInput
      .split(/[,，、;；\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }, [stabilityInput]);

  const formatShelfLife = (days: number): string => {
    if (days >= 365) {
      return t('ai.stability.tab.shelfLife.years', { count: (days / 365).toFixed(1) });
    } else if (days >= 30) {
      return t('ai.stability.tab.shelfLife.months', { count: (days / 30).toFixed(1) });
    } else {
      return t('ai.stability.tab.shelfLife.days', { count: Math.round(days) });
    }
  };

  return (
    <div className="grid grid-cols-12 gap-6 h-full">
      {/* 左侧：输入控制面板 — 玻璃态设计 */}
      <div className="col-span-12 lg:col-span-4 space-y-4">
        <div className="relative group">
          <div className="absolute -inset-0.5 bg-gradient-to-r from-secondary-500 to-info-500 rounded-2xl opacity-0 group-hover:opacity-10 transition-opacity duration-300 blur" />
          <Card className="relative p-6 space-y-5 bg-white/80 dark:bg-neutral-900/80 backdrop-blur-sm rounded-2xl">
            {/* 标题区 */}
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-secondary-500 to-info-600 flex items-center justify-center shadow-md flex-shrink-0">
                <BarChart3 className="w-5 h-5 text-white" />
              </div>
              <div className="flex-1">
                <h2 className="text-base font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                  {t('ai.stability.tab.title')}
                </h2>
                <p className="text-xs text-neutral-600 dark:text-neutral-300 mt-0.5 leading-relaxed">
                  {t('ai.stability.tab.subtitle')}
                </p>
              </div>
            </div>

            {/* 输入框 */}
            <div>
              <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-300 uppercase tracking-wider mb-2 block">
                {t('ai.stability.tab.formulaLabel')}
              </label>
              <textarea
                value={stabilityInput}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setStabilityInput(e.target.value)}
                placeholder={t('ai.stability.tab.placeholder')}
                rows={4}
                className="w-full px-4 py-3 border border-neutral-200 dark:border-neutral-700
                           rounded-xl text-sm bg-neutral-50 dark:bg-neutral-800/50
                           focus:ring-2 focus:ring-secondary-200 dark:focus:ring-secondary-800 focus:border-secondary-400
                           resize-none transition-all duration-200"
              />
            </div>

            {/* 储存条件配置 — 卡片式分组 */}
            <div className="rounded-xl bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-100 dark:border-neutral-700/50 p-4 space-y-4">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-lg bg-secondary-100 dark:bg-secondary-300/25 flex items-center justify-center">
                  <Thermometer className="w-3.5 h-3.5 text-secondary-600 dark:text-secondary-700" />
                </div>
                <h3 className="text-xs font-bold text-neutral-700 dark:text-neutral-300 uppercase tracking-wider">
                  {t('ai.stability.tab.configTitle')}
                </h3>
              </div>

              <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1.5 block uppercase tracking-wider">
                    {t('ai.stability.tab.temperature')}
                  </label>
                  <Select value={String(temperature)} onChange={(v) => setTemperature(Number(v))} className="rounded-lg">
                    {[4, 15, 25, 30, 37].map((t) => (
                      <option key={t} value={String(t)}>{t}°C</option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1.5 block uppercase tracking-wider">
                    {t('ai.stability.tab.humidity')}
                  </label>
                  <Select value={String(humidity)} onChange={(v) => setHumidity(Number(v))} className="rounded-lg">
                    {[30, 45, 60, 75, 90].map((h) => (
                      <option key={h} value={String(h)}>{h}%</option>
                    ))}
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1.5 block uppercase tracking-wider">
                    {t('ai.stability.tab.light')}
                  </label>
                  <Select value={lightExposure} onChange={(v) => setLightExposure(v as 'dark' | 'ambient' | 'bright')} className="rounded-lg">
                    <option value="dark">☀️ {t('ai.stability.tab.lightDark')}</option>
                    <option value="ambient">💡 {t('ai.stability.tab.lightAmbient')}</option>
                    <option value="bright">🔆 {t('ai.stability.tab.lightBright')}</option>
                  </Select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1.5 block uppercase tracking-wider">
                    {t('ai.stability.tab.packaging')}
                  </label>
                  <Select value={packaging} onChange={(v) => setPackaging(v as 'sealed' | 'semi-permeable' | 'open')} className="rounded-lg">
                    <option value="sealed">📦 {t('ai.stability.tab.packagingSealed')}</option>
                    <option value="semi-permeable">🧪 {t('ai.stability.tab.packagingSemi')}</option>
                    <option value="open">🌬️ {t('ai.stability.tab.packagingOpen')}</option>
                  </Select>
                </div>
              </div>
            </div>

            {/* 操作按钮 */}
            <div className="flex gap-2 pt-1">
              <Button
                onClick={handleLocalPredict}
                disabled={!stabilityInput.trim()}
                icon={<BarChart3 className="w-4 h-4" />}
                variant="outline"
                className="flex-1 rounded-xl font-medium border-neutral-200 dark:border-neutral-700"
              >
                {t('ai.stability.tab.localCompute')}
              </Button>
              <Button
                onClick={handlePredict}
                disabled={!stabilityInput.trim() || mutation.isPending}
                loading={mutation.isPending}
                icon={<TrendingDown className="w-4 h-4" />}
                className="flex-1 rounded-md font-medium transition-colors duration-150"
              >
                {t('ai.stability.tab.aiAnalyze')}
              </Button>
            </div>

            <Button
              onClick={handleClear}
              variant="ghost"
              size="sm"
              icon={<RotateCcw className="w-4 h-4" />}
              className="w-full text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300"
            >
              {t('ai.stability.tab.clearReset')}
            </Button>
          </Card>
        </div>

        {/* 条件摘要卡片 */}
        {(parsedIngredients.length > 0 || stabilityResult) && (
          <Card className="p-4 rounded-lg">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-300 mb-3">{t('ai.stability.tab.currentConditions')}</h3>
            <div className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-neutral-600 dark:text-neutral-300">
                  <Thermometer className="w-4 h-4" /> {t('ai.stability.tab.tempShort')}
                </span>
                <Badge variant={temperature > 30 ? 'danger' : temperature > 25 ? 'warning' : 'success'}>
                  {temperature}°C
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-neutral-600 dark:text-neutral-300">
                  <Droplets className="w-4 h-4" /> {t('ai.stability.tab.humidityShort')}
                </span>
                <Badge variant={humidity > 70 ? 'danger' : humidity > 60 ? 'warning' : 'success'}>{humidity}%</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-neutral-600 dark:text-neutral-300">
                  <Sun className="w-4 h-4" /> {t('ai.stability.tab.lightShort')}
                </span>
                <Badge variant={lightExposure === 'bright' ? 'warning' : 'success'}>
                  {lightExposure === 'dark' ? t('ai.stability.tab.lightDark') : lightExposure === 'ambient' ? t('ai.stability.tab.lightAmbient') : t('ai.stability.tab.lightBright')}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-neutral-600 dark:text-neutral-300">
                  <Package className="w-4 h-4" /> {t('ai.stability.tab.packagingShort')}
                </span>
                <Badge
                  variant={packaging === 'open' ? 'danger' : packaging === 'semi-permeable' ? 'warning' : 'success'}
                >
                  {packaging === 'sealed' ? t('ai.stability.tab.packagingSealed') : packaging === 'semi-permeable' ? t('ai.stability.tab.packagingSemi') : t('ai.stability.tab.packagingOpen')}
                </Badge>
              </div>
            </div>
          </Card>
        )}
      </div>

      {/* 右侧：可视化结果展示 */}
      <div className="col-span-8">
        {stabilityError && (
          <Card className="mb-4 border-destructive/40 bg-destructive/5 dark:bg-destructive/10">
            <div className="flex items-start gap-3 p-4">
              <AlertTriangle className="w-5 h-5 text-destructive flex-shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-destructive">{t('ai.stability.tab.errorTitle')}</p>
                <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mt-1 break-all">
                  {stabilityError}
                </p>
                <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mt-1">
                  {t('ai.stability.tab.errorHint')}
                </p>
              </div>
            </div>
          </Card>
        )}
        {!stabilityResult ? (
          <Card
            className="h-full flex items-center justify-center bg-gradient-to-br
                           from-secondary-50 to-info-50 dark:from-neutral-800 dark:to-neutral-900"
          >
            <div className="text-center space-y-3 p-8">
              <BarChart3 className="w-16 h-16 mx-auto text-secondary-300 dark:text-secondary-400" />
              <h3 className="text-xl font-semibold text-neutral-700 dark:text-neutral-300">{t('ai.stability.tab.emptyTitle')}</h3>
              <p className="text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] max-w-md">
                {t('ai.stability.tab.emptyDesc')}
              </p>
            </div>
          </Card>
        ) : (
          <Tabs defaultValue="overview" className="h-full">
            <TabsList className="mb-4">
              <TabsTrigger value="overview" icon={<Info className="w-4 h-4" />}>
                {t('ai.stability.tab.tabs.overview')}
              </TabsTrigger>
              <TabsTrigger value="timeseries" icon={<TrendingDown className="w-4 h-4" />}>
                {t('ai.stability.tab.tabs.timeseries')}
              </TabsTrigger>
              <TabsTrigger value="factors" icon={<AlertTriangle className="w-4 h-4" />}>
                {t('ai.stability.tab.tabs.factors')}
              </TabsTrigger>
              <TabsTrigger value="recommendations" icon={<CheckCircle2 className="w-4 h-4" />}>
                {t('ai.stability.tab.tabs.recommendations')}
              </TabsTrigger>
            </TabsList>

            {/* 总览视图 */}
            <TabsContent value="overview" className="mt-0">
              <Card className="p-6">
                <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-6">
                  {/* 稳定性评分 */}
                  <div className="space-y-3">
                    <h3 className="font-semibold text-lg flex items-center gap-2 flex-wrap">
                      {t('ai.stability.tab.overview.score')}
                      {resultSource === 'local' && (
                        <Badge size="sm" variant={localSimplified ? 'warning' : 'success'}>
                          {localSimplified
                            ? t('ai.stability.tab.localFallbackTag', {
                                defaultValue: '简化参数 · 仅供参考',
                              })
                            : t('ai.stability.tab.localSharedParamsTag', {
                                defaultValue: '同源参数',
                              })}
                        </Badge>
                      )}
                      {resultSource === 'ai' && (
                        <Badge size="sm" variant="neutral">
                          {t('ai.stability.tab.aiAnalyze')}
                        </Badge>
                      )}
                    </h3>
                    <div className="flex items-baseline gap-2">
                      <span className="text-5xl font-bold text-secondary-600">{stabilityResult.score.toFixed(0)}</span>
                      <span className="text-xl text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">/100</span>
                    </div>
                    <div className="w-full bg-neutral-200 dark:bg-neutral-700 rounded-full h-3 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-500 ${
                          stabilityResult.score >= 80
                            ? 'bg-success-500'
                            : stabilityResult.score >= 60
                              ? 'bg-warning-500'
                              : 'bg-error-500'
                        }`}
                        style={{ width: `${stabilityResult.score}%` }}
                      />
                    </div>
                    <p className="text-sm text-neutral-600">
                      {stabilityResult.score >= 80
                        ? t('ai.stability.tab.overview.good')
                        : stabilityResult.score >= 60
                          ? t('ai.stability.tab.overview.medium')
                          : t('ai.stability.tab.overview.poor')}
                    </p>
                  </div>

                  {/* 保质期预测 */}
                  <div className="space-y-3">
                    <h3 className="font-semibold text-lg flex items-center gap-2">
                      <Clock className="w-5 h-5" />
                      {t('ai.stability.tab.overview.shelfLife')}
                    </h3>
                    <div className="text-4xl font-bold text-primary-600">
                      {formatShelfLife(stabilityResult.shelfLifeDays)}
                    </div>
                    {typeof stabilityResult.shelfLifeMonths === 'number' && (
                      <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                        ≈ {stabilityResult.shelfLifeMonths.toFixed(1)}{' '}
                        {t('ai.stability.tab.overview.monthsUnit', { defaultValue: '个月' })}
                      </p>
                    )}
                    <p className="text-sm text-neutral-600">{t('ai.stability.tab.overview.shelfLifeHint')}</p>
                  </div>
                </div>

                {/* 口径说明：本地计算与 AI 分析共用同一参数源；回退时明确标注 */}
                <div
                  className={`mt-5 rounded-xl border p-3 flex items-start gap-2 text-xs ${
                    localSimplified
                      ? 'border-warning-300 bg-warning-50/60 dark:bg-warning-300/15 text-warning-800 dark:text-warning-200'
                      : 'border-neutral-200 bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-800/50 text-neutral-600 dark:text-neutral-300'
                  }`}
                >
                  <Info className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    {localSimplified
                      ? t('ai.stability.tab.localFallbackNotice', {
                          defaultValue:
                            '本地估算（简化参数，仅供参考）：后端参数端点不可用，未按成分逐味计算，请以「AI 分析」结果为准。',
                        })
                      : resultSource === 'local'
                        ? t('ai.stability.tab.localSharedParamsNotice', {
                            defaultValue:
                              '本地计算与 AI 分析共用后端 Arrhenius 参数表（GET /stability/params），同条件下评分与保质期口径一致。',
                          })
                        : t('ai.stability.tab.aiSourceNotice', {
                            defaultValue:
                              'AI 分析结果由后端 Arrhenius 引擎计算；因素贡献与本地计算共用同一参数源。',
                          })}
                  </p>
                </div>

                {/* 参数来源 / 置信度（第六轮新增）：药典精选 / 属性推导 / 参数缺失 / 非药材 */}
                {resultSource === 'ai' && aiParams && (
                  <div className="mt-5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/50 p-3">
                    <div className="flex items-center gap-2 mb-2">
                      <Database className="w-4 h-4 text-neutral-500" />
                      <h4 className="font-semibold text-sm">{t('ai.stability.params.title')}</h4>
                    </div>
                    <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mb-2">
                      {t('ai.stability.params.coverageSummary', {
                        requested: aiParams.coverage.requested,
                        curated: aiParams.coverage.curated,
                        dbDerived: aiParams.coverage.dbDerived,
                        unknown: aiParams.coverage.unknown,
                        unsupported: aiParams.coverage.unsupported,
                        catalogOnly: aiParams.coverage.catalogOnly,
                      })}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {aiParams.items.map((item) => (
                        <span
                          key={`${item.name}-${item.paramsSource}`}
                          className="inline-flex items-center gap-1"
                          title={item.derivedFrom ?? item.unsupportedReason ?? undefined}
                        >
                          <Badge size="sm" variant={paramsSourceVariant(item.paramsSource)}>
                            {item.name} · {t(paramsSourceI18nKey(item.paramsSource))}
                          </Badge>
                          {item.confidence !== null && formatConfidence(item.confidence) && (
                            <span className="text-[11px] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                              {t('ai.stability.params.confidence', {
                                value: formatConfidence(item.confidence),
                              })}
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                    {hasUnsupported(aiParams.items) && (
                      <p className="mt-3 text-xs text-destructive">
                        {t('ai.stability.params.unsupportedNotice', {
                          names: aiParams.items
                            .filter((item) => item.paramsSource === 'unsupported')
                            .map((item) => item.name)
                            .join('、'),
                        })}
                      </p>
                    )}
                    {hasCatalogOnly(aiParams.items) && (
                      <p className="mt-3 text-xs text-warning-700 dark:text-warning-300">
                        {t('ai.stability.params.catalogOnlyNotice', {
                          count: aiParams.coverage.catalogOnly,
                          names: aiParams.items
                            .filter((item) => item.paramsSource === 'catalog_only')
                            .map((item) => item.name)
                            .join('、'),
                        })}
                      </p>
                    )}
                  </div>
                )}

                {/* 关键影响因素 */}
                <div className="mt-6 pt-6 border-t border-neutral-200 dark:border-neutral-700">
                  <h4 className="font-semibold mb-3">{t('ai.stability.tab.overview.criticalFactors')}</h4>
                  <div className="flex flex-wrap gap-2">
                    {stabilityResult.criticalFactors.map((factor, idx) => (
                      <Badge
                        key={idx}
                        variant={factor.includes('加速') || factor.includes('促进') ? 'warning' : 'neutral'}
                        size="sm"
                      >
                        {factor}
                      </Badge>
                    ))}
                  </div>
                </div>
              </Card>
            </TabsContent>

            {/* 时间序列视图 */}
            <TabsContent value="timeseries" className="mt-0">
              <StabilityDegradationChart result={stabilityResult} />
            </TabsContent>

            {/* 因素分析视图 */}
            <TabsContent value="factors" className="mt-0">
              <Card className="p-6">
                <h3 className="font-semibold mb-4">{t('ai.stability.tab.factors.title')}</h3>
                <div className="space-y-4">
                  {stabilityResult.factorContributions.map((contrib, idx) => (
                    <div key={idx} className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-medium">{contrib.factor}</span>
                        <Badge variant={contrib.impact > 2 ? 'danger' : contrib.impact > 1.2 ? 'warning' : 'success'}>
                          {t('ai.stability.tab.factors.impact', { value: contrib.impact.toFixed(2) })}
                        </Badge>
                      </div>
                      <div className="w-full bg-neutral-200 dark:bg-neutral-700 rounded-full h-2 overflow-hidden">
                        <div
                          className={`h-full transition-all duration-500 ${
                            contrib.impact > 2 ? 'bg-error-500' : contrib.impact > 1.2 ? 'bg-warning-500' : 'bg-success-500'
                          }`}
                          style={{
                            width: `${Math.min((contrib.impact / 4) * 100, 100)}%`,
                          }}
                        />
                      </div>
                      <p className="text-sm text-neutral-600">{contrib.description}</p>
                    </div>
                  ))}
                </div>
              </Card>
            </TabsContent>

            {/* 建议视图 */}
            <TabsContent value="recommendations" className="mt-0">
              <Card className="p-6 space-y-4">
                <h3 className="font-semibold flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-success-500" />
                  {t('ai.stability.tab.recommendations.title')}
                </h3>

                <div className="space-y-3">
                  {stabilityResult.storageRecommendations.map((rec, index) => (
                    <div
                      key={index}
                      className="flex gap-3 p-3 rounded-lg bg-success-50 dark:bg-success-300/20
                                 border border-success-200 dark:border-success-800"
                    >
                      <span
                        className="flex-shrink-0 w-6 h-6 rounded-full bg-success-200
                                      dark:bg-success-800 text-success-800 dark:text-success-200
                                      flex items-center justify-center text-sm font-bold"
                      >
                        {index + 1}
                      </span>
                      <p className="text-sm text-neutral-700 dark:text-neutral-300">{rec}</p>
                    </div>
                  ))}
                </div>

                <div className="pt-4 border-t border-neutral-200 dark:border-neutral-700">
                  <h4 className="font-semibold text-sm mb-2">{t('ai.stability.tab.recommendations.degradationPathway')}</h4>
                  <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-2">
                    {stabilityResult.degradationPathway.map((pathway, idx) => (
                      <div key={idx} className="text-xs px-2 py-1 bg-neutral-100 dark:bg-neutral-800 rounded">
                        • {pathway}
                      </div>
                    ))}
                  </div>
                </div>
              </Card>
            </TabsContent>
          </Tabs>
        )}
      </div>
    </div>
  );
}

export default StabilityPredictTab;
