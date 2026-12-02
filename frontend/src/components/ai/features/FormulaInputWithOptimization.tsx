import React, { useState, useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge, type BadgeVariant } from '@/components/ui/Badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/Tabs';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import {
  GitBranch,
  FileText,
  Settings2,
  RotateCcw,
  Info,
  Dna,
  BarChart3,
  Target,
  TrendingUp,
  ChevronDown,
  ChevronUp,
  Save,
  Square,
} from 'lucide-react';
import { FormulaIngredientInput } from './FormulaIngredientInput';
import type { FormulaIngredient, FormulaTemplate } from './FormulaIngredientInput/types';
import { PRESET_TEMPLATES } from './FormulaIngredientInput/types';
import { formatForNSGAII, calculateDosages } from './FormulaIngredientInput/utils';
import { NSGAIIOptimizer, type NSGAIIParams, type NSGAIIResult, type NSGAIIProgress, type Individual, type Ingredient } from './FormulaIngredientInput/nsga2';
import './FormulaInputWithOptimization.css';

interface FormulaInputWithOptimizationProps {
  className?: string;
}

export const FormulaInputWithOptimization: React.FC<FormulaInputWithOptimizationProps> = ({
  className,
}) => {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('input');
  const [ingredients, setIngredients] = useState<FormulaIngredient[]>([]);
  const [totalWeight, setTotalWeight] = useState(100);
  const [selectedTemplate, setSelectedTemplate] = useState<FormulaTemplate | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [result, setResult] = useState<NSGAIIResult | null>(null);
  const [populationSize, setPopulationSize] = useState(60);
  const [generations, setGenerations] = useState(50);
  const [mutationRate, setMutationRate] = useState(15);
  const [crossoverRate, setCrossoverRate] = useState(85);
  const [eliteRate, setEliteRate] = useState(10);
  const [candidateCount, setCandidateCount] = useState(10);
  const [currentGeneration, setCurrentGeneration] = useState(0);
  const [progress, setProgress] = useState<number>(0);
  const [expandedCandidate, setExpandedCandidate] = useState<number | null>(null);

  const logsContainerRef = useRef<HTMLDivElement>(null);
  const optimizerRef = useRef<NSGAIIOptimizer | null>(null);

  useEffect(() => {
    if (logsContainerRef.current) {
      logsContainerRef.current.scrollTop = logsContainerRef.current.scrollHeight;
    }
  }, [logs]);

  const addLog = useCallback((message: string) => {
    const time = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    setLogs((prev) => [...prev, `[${time}] ${message}`]);
  }, []);

  const handleSubmit = useCallback(async (data: ReturnType<typeof formatForNSGAII>) => {
    setLogs([]);
    setResult(null);
    setIsLoading(true);
    setCurrentGeneration(0);
    setProgress(0);

    try {
      addLog(t('ai.generate.inputOpt.log.init'));
      addLog(t('ai.generate.inputOpt.log.params', { populationSize, generations, eliteRate }));
      addLog(t('ai.generate.inputOpt.log.rates', { mutationRate, crossoverRate }));

      const nsga2Ingredients = data.ingredients.map((ing) => {
        const params: Record<string, number> = {};
        const ingParams = ing.parameters as Record<string, number | null>;
        for (const key in ingParams) {
          params[key] = ingParams[key] ?? 0;
        }
        return {
          id: ing.id,
          name: ing.name,
          dosage: ing.dosage,
          parameters: params,
        };
      });

      const params: NSGAIIParams = {
        populationSize,
        generations,
        mutationRate,
        crossoverRate,
        eliteRatio: eliteRate,
        count: candidateCount,
      };

      const optimizer = new NSGAIIOptimizer(params, nsga2Ingredients, data.total_weight);
      optimizerRef.current = optimizer;

      addLog(t('ai.generate.inputOpt.log.start'));

      const optimizationResult = await optimizer.optimize((prog: NSGAIIProgress) => {
        setCurrentGeneration(prog.generation);
        setProgress(Math.round((prog.generation / generations) * 100));
        if (prog.generation % 5 === 0 || prog.generation === generations) {
          addLog(t('ai.generate.inputOpt.log.generation', {
            gen: prog.generation,
            best: prog.best_fitness.toFixed(4),
            avg: prog.avg_fitness.toFixed(4),
            diversity: prog.diversity.toFixed(4),
          }));
        }
      });

      addLog(t('ai.generate.inputOpt.log.done'));
      addLog(t('ai.generate.inputOpt.log.candidates', { count: optimizationResult.candidates.length }));
      addLog(t('ai.generate.inputOpt.log.execTime', { ms: optimizationResult.execution_time_ms }));
      addLog(t('ai.generate.inputOpt.log.pareto', { count: optimizationResult.pareto_front.length }));

      const formattedResult = {
        ...optimizationResult,
        candidates: optimizationResult.candidates.map((cand: Individual) => ({
          ...cand,
          ingredients: cand.ingredients.map((ing: Ingredient) => ({
            ...ing,
            name_cn: ing.name,
          })),
        })),
        pareto_front: optimizationResult.pareto_front.map((cand: Individual) => ({
          ...cand,
          ingredients: cand.ingredients.map((ing: Ingredient) => ({
            ...ing,
            name_cn: ing.name,
          })),
        })),
      };

      setResult(formattedResult as unknown as NSGAIIResult);
      setActiveTab('results');
    } catch (error) {
      addLog(t('ai.generate.inputOpt.log.failed', { message: (error as Error).message }));
    } finally {
      optimizerRef.current = null;
      setIsLoading(false);
    }
  }, [addLog, t, populationSize, generations, mutationRate, crossoverRate, eliteRate, candidateCount]);

  const handleLoadTemplate = useCallback((template: FormulaTemplate) => {
    setSelectedTemplate(template);
    const calculated = calculateDosages(template.ingredients, template.totalWeight);
    setIngredients(calculated);
    setTotalWeight(template.totalWeight);
    addLog(t('ai.generate.inputOpt.log.templateLoaded', { name: template.name }));
  }, [addLog, t]);

  const handleClearAll = useCallback(() => {
    setIngredients([]);
    setTotalWeight(100);
    setSelectedTemplate(null);
    setResult(null);
    setLogs([]);
    setCurrentGeneration(0);
    setProgress(0);
    addLog(t('ai.generate.inputOpt.log.cleared'));
  }, [addLog, t]);

  const handleStopOptimization = useCallback(() => {
    optimizerRef.current?.stop();
    setIsLoading(false);
    addLog(t('ai.generate.inputOpt.log.stopped'));
  }, [addLog, t]);

  const handleResetParams = useCallback(() => {
    setPopulationSize(60);
    setGenerations(50);
    setMutationRate(15);
    setCrossoverRate(85);
    setEliteRate(10);
    setCandidateCount(10);
    addLog(t('ai.generate.inputOpt.log.paramsReset'));
  }, [addLog, t]);

  const handleSaveResult = useCallback(() => {
    if (!result) return;
    const dataStr = JSON.stringify(result, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nsga2-result-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    addLog(t('ai.generate.inputOpt.log.saved'));
  }, [result, addLog, t]);

  const getCategoryBadgeVariant = (category: string): BadgeVariant => {
    const variants: Record<string, BadgeVariant> = {
      '补益类': 'success',
      '清热类': 'info',
      '活血类': 'danger',
      '安神类': 'warning',
      '利水类': 'info',
    };
    return variants[category] || 'neutral';
  };

  const getRankBadgeVariant = (rank: number): BadgeVariant => {    if (rank === 1) return 'warning';
    if (rank === 2) return 'neutral';
    if (rank === 3) return 'danger';
    return 'neutral';
  };

  const getScoreColor = (key: string): string => {
    const colors: Record<string, string> = {
      efficacy: 'text-primary-700',
      safety: 'text-secondary-600',
      taste: 'text-warning-600',
      cost: 'text-accent-600',
      synergy: 'text-info-600',
      stability: 'text-danger-600',
      overall_fitness: 'text-primary-700',
    };
    return colors[key] || 'text-neutral-600';
  };

  const handlePopulationChange = (value: string) => {
    setPopulationSize(Math.min(300, Math.max(10, parseInt(value) || 60)));
  };

  const handleGenerationsChange = (value: string) => {
    setGenerations(Math.min(200, Math.max(5, parseInt(value) || 50)));
  };

  const handleCandidateCountChange = (value: string) => {
    setCandidateCount(Math.min(30, Math.max(1, parseInt(value) || 10)));
  };

  // 分类显示映射：category 原值供 getCategoryBadgeVariant 内部查找，仅显示文本走 i18n
  const categoryLabel = (value: string) =>
    t(`ai.generate.inputOpt.category.${value}`, { defaultValue: value });

  return (
    <div className={`formula-optimization-container ${className || ''}`}>
      <div className="main-header">
        <div className="header-content">
          <div className="logo-wrapper">
            <div className="logo-icon">
              <GitBranch className="icon" />
            </div>
          </div>
          <div className="header-text">
            <h1 className="title">{t('ai.generate.inputOpt.title')}</h1>
            <p className="subtitle">{t('ai.generate.inputOpt.subtitle')}</p>
          </div>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="tabs-wrapper">
        <TabsList className="tabs-header">
          <TabsTrigger value="input">{t('ai.generate.inputOpt.tabInput')}</TabsTrigger>
          <TabsTrigger value="params">{t('ai.generate.inputOpt.tabParams')}</TabsTrigger>
          <TabsTrigger value="results">{t('ai.generate.inputOpt.tabResults')}</TabsTrigger>
        </TabsList>

        <TabsContent value="input">
          <div className="input-section">
            <Card className="template-section">
              <CardContent>
                <h3 className="section-title">
                  <FileText className="section-icon" />
                  {t('ai.generate.inputOpt.presetTitle')}
                </h3>
                <div className="template-grid">
                  {PRESET_TEMPLATES.map((template) => (
                    <div
                      key={template.id}
                      className={`template-card ${selectedTemplate?.id === template.id ? 'selected' : ''}`}
                       role="button" tabIndex={0} onClick={() => handleLoadTemplate(template)}
                    >
                      <div className="template-header">
                        <Badge variant={getCategoryBadgeVariant(template.category)}>
                          {categoryLabel(template.category)}
                        </Badge>
                      </div>
                      <h4 className="template-name">{template.name}</h4>
                      <p className="template-desc">{template.description}</p>
                      <div className="template-meta">
                        <span>{t('ai.generate.inputOpt.ingredientsCount', { count: template.ingredients.length })}</span>
                        <span className="divider">|</span>
                        <span>{t('ai.generate.inputOpt.totalWeight', { weight: template.totalWeight })}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card className="input-card">
              <CardContent>
                <FormulaIngredientInput
                  ingredients={ingredients}
                  setIngredients={setIngredients}
                  totalWeight={totalWeight}
                  setTotalWeight={setTotalWeight}
                  onSubmit={handleSubmit}
                  disabled={isLoading}
                />
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="params">
          <Card className="params-card">
            <CardContent>
              <h3 className="section-title">
                <Settings2 className="section-icon" />
                {t('ai.generate.inputOpt.paramsTitle')}
              </h3>
              
              <div className="params-grid">
                <div className="param-item">
                  <label>{t('ai.generate.inputOpt.paramPopulation')}</label>
                  <input
                    type="number"
                    value={populationSize}
                    onChange={(e) => handlePopulationChange(e.target.value)}
                    min="10"
                    max="300"
        aria-label={t('ai.generate.inputOpt.paramPopulation')}
      />
                  <span className="param-desc">{t('ai.generate.inputOpt.paramPopulationDesc')}</span>
                </div>
                <div className="param-item">
                  <label>{t('ai.generate.inputOpt.paramGenerations')}</label>
                  <input
                    type="number"
                    value={generations}
                    onChange={(e) => handleGenerationsChange(e.target.value)}
                    min="5"
                    max="200"
        aria-label={t('ai.generate.inputOpt.paramGenerations')}
      />
                  <span className="param-desc">{t('ai.generate.inputOpt.paramGenerationsDesc')}</span>
                </div>
                <div className="param-item">
                  <label>{t('ai.generate.inputOpt.paramMutation')}</label>
                  <input
                    type="range"
                    value={mutationRate}
                    onChange={(e) => setMutationRate(parseInt(e.target.value))}
                    min={1}
                    max={50}
                    aria-label={t('ai.generate.inputOpt.paramMutation')}
                  />
                  <span className="param-value">{mutationRate}%</span>
                  <span className="param-desc">{t('ai.generate.inputOpt.paramMutationDesc')}</span>
                </div>
                <div className="param-item">
                  <label>{t('ai.generate.inputOpt.paramCrossover')}</label>
                  <input
                    type="range"
                    value={crossoverRate}
                    onChange={(e) => setCrossoverRate(parseInt(e.target.value))}
                    min={10}
                    max={100}
                    aria-label={t('ai.generate.inputOpt.paramCrossover')}
                  />
                  <span className="param-value">{crossoverRate}%</span>
                  <span className="param-desc">{t('ai.generate.inputOpt.paramCrossoverDesc')}</span>
                </div>
                <div className="param-item">
                  <label>{t('ai.generate.inputOpt.paramElite')}</label>
                  <input
                    type="range"
                    value={eliteRate}
                    onChange={(e) => setEliteRate(parseInt(e.target.value))}
                    min={5}
                    max={40}
                    aria-label={t('ai.generate.inputOpt.paramElite')}
                  />
                  <span className="param-value">{eliteRate}%</span>
                  <span className="param-desc">{t('ai.generate.inputOpt.paramEliteDesc')}</span>
                </div>
                <div className="param-item">
                  <label>{t('ai.generate.inputOpt.paramCandidates')}</label>
                  <input
                    type="number"
                    value={candidateCount}
                    onChange={(e) => handleCandidateCountChange(e.target.value)}
                    min="1"
                    max="30"
        aria-label={t('ai.generate.inputOpt.paramCandidates')}
      />
                  <span className="param-desc">{t('ai.generate.inputOpt.paramCandidatesDesc')}</span>
                </div>
              </div>

              <div className="params-actions">
                <Button variant="secondary" onClick={handleResetParams}>
                  <RotateCcw className="w-4 h-4 mr-2" />
                  {t('ai.generate.inputOpt.resetParams')}
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="params-card mt-4">
            <CardContent>
              <h3 className="section-title">
                <Info className="section-icon" />
                {t('ai.generate.inputOpt.nsgaTitle')}
              </h3>
              <div className="algorithm-info">
                <div className="info-item">
                  <div className="info-icon">
                    <Dna className="w-5 h-5 text-primary-700" />
                  </div>
                  <div className="info-content">
                    <h4>{t('ai.generate.inputOpt.nsgaNondominated')}</h4>
                    <p>{t('ai.generate.inputOpt.nsgaNondominatedDesc')}</p>
                  </div>
                </div>
                <div className="info-item">
                  <div className="info-icon">
                    <BarChart3 className="w-5 h-5 text-info-600" />
                  </div>
                  <div className="info-content">
                    <h4>{t('ai.generate.inputOpt.nsgaCrowding')}</h4>
                    <p>{t('ai.generate.inputOpt.nsgaCrowdingDesc')}</p>
                  </div>
                </div>
                <div className="info-item">
                  <div className="info-icon">
                    <Target className="w-5 h-5 text-primary-700" />
                  </div>
                  <div className="info-content">
                    <h4>{t('ai.generate.inputOpt.nsgaElite')}</h4>
                    <p>{t('ai.generate.inputOpt.nsgaEliteDesc')}</p>
                  </div>
                </div>
                <div className="info-item">
                  <div className="info-icon">
                    <TrendingUp className="w-5 h-5 text-warning-600" />
                  </div>
                  <div className="info-content">
                    <h4>{t('ai.generate.inputOpt.nsgaMulti')}</h4>
                    <p>{t('ai.generate.inputOpt.nsgaMultiDesc')}</p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="results">
          <div className="results-section">
            {result ? (
              <div className="result-content">
                <div className="result-actions">
                  <Button onClick={handleSaveResult}>
                    <Save className="w-4 h-4 mr-2" />
                    {t('ai.generate.inputOpt.saveResult')}
                  </Button>
                  <Button variant="secondary" onClick={handleClearAll}>
                    <RotateCcw className="w-4 h-4 mr-2" />
                    {t('ai.generate.inputOpt.reoptimize')}
                  </Button>
                </div>

                <Card className="result-summary">
                  <CardContent>
                    <h3 className="section-title">{t('ai.generate.inputOpt.summaryTitle')}</h3>
                    <div className="summary-stats">
                      <div className="stat-item">
                        <span className="stat-value">{result.candidates.length}</span>
                        <span className="stat-label">{t('ai.generate.inputOpt.statCandidates')}</span>
                      </div>
                      <div className="stat-item">
                        <span className="stat-value">{result.total_generations}</span>
                        <span className="stat-label">{t('ai.generate.inputOpt.statGenerations')}</span>
                      </div>
                      <div className="stat-item">
                        <span className="stat-value">{result.execution_time_ms}ms</span>
                        <span className="stat-label">{t('ai.generate.inputOpt.statExecTime')}</span>
                      </div>
                      <div className="stat-item">
                        <span className="stat-value">{result.pareto_front.length}</span>
                        <span className="stat-label">{t('ai.generate.inputOpt.statPareto')}</span>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card className="result-details">
                  <CardContent>
                    <h3 className="section-title">{t('ai.generate.inputOpt.candidateListTitle')}</h3>
                    <div className="candidates-list">
                      {result.candidates.map((candidate: any, index: number) => (
                        <div key={index} className="candidate-item">
                          <div className="candidate-header"  role="button" tabIndex={0} onClick={() => setExpandedCandidate(expandedCandidate === index ? null : index)}>
                            <div className="candidate-info">
                              <span className="candidate-rank">{t('ai.generate.inputOpt.planN', { n: index + 1 })}</span>
                              <Badge variant={getRankBadgeVariant(candidate.rank)}>
                                {t('ai.generate.inputOpt.paretoRank', { rank: candidate.rank })}
                              </Badge>
                            </div>
                            <button className="expand-btn">
                              {expandedCandidate === index ? (
                                <ChevronUp className="w-5 h-5" />
                              ) : (
                                <ChevronDown className="w-5 h-5" />
                              )}
                            </button>
                          </div>
                          
                          <div className="candidate-ingredients">
                            {candidate.ingredients?.map((ing: any, i: number) => (
                              <span key={i} className="ingredient-tag">
                                {ing.name_cn || ing.name}: {ing.dosage.toFixed(2)}g
                              </span>
                            ))}
                          </div>
                          
                          <div className="candidate-scores">
                            {Object.entries(candidate.objective_scores || {}).map(
                              ([key, value]: [string, unknown]) => (
                                <div key={key} className="score-item">
                                  <span className="score-label">{t(getScoreLabelKey(key))}</span>
                                  <span className={`score-value ${getScoreColor(key)}`}>
                                    {typeof value === 'number' ? value.toFixed(4) : String(value)}
                                  </span>
                                </div>
                              )
                            )}
                          </div>
                          
                          {expandedCandidate === index && (
                            <div className="candidate-details">
                              <div className="detail-row">
                                <span className="detail-label">{t('ai.generate.inputOpt.detailCrowding')}</span>
                                <span className="detail-value">{candidate.crowding_distance?.toFixed(4) || 'N/A'}</span>
                              </div>
                              <div className="detail-row">
                                <span className="detail-label">{t('ai.generate.inputOpt.detailIngredients')}</span>
                                <span className="detail-value">{t('ai.generate.inputOpt.countUnit', { count: candidate.ingredients?.length || 0 })}</span>
                              </div>
                              <div className="detail-row">
                                <span className="detail-label">{t('ai.generate.inputOpt.detailDosage')}</span>
                                <span className="detail-value">
                                  {candidate.ingredients?.reduce((sum: number, ing: any) => sum + (ing.dosage || 0), 0).toFixed(2)}g
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                {result.convergence_history && result.convergence_history.length > 0 && (
                  <Card className="convergence-card">
                    <CardContent>
                      <h3 className="section-title">
                        <TrendingUp className="section-icon" />
                        {t('ai.generate.inputOpt.convergenceTitle')}
                      </h3>
                      <div className="convergence-chart">
                        <div className="chart-container">
                          <div className="chart-y-axis">
                            <span>1.0</span>
                            <span>0.75</span>
                            <span>0.5</span>
                            <span>0.25</span>
                            <span>0</span>
                          </div>
                          <div className="chart-area">
                            <svg viewBox={`0 0 ${result.convergence_history.length * 40} 100`} preserveAspectRatio="none" className="chart-svg">
                              <defs>
                                <linearGradient id="fitnessGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                                  <stop offset="0%" stopColor="var(--color-primary-500)" stopOpacity="0.3" />
                                  <stop offset="100%" stopColor="var(--color-primary-500)" stopOpacity="0" />
                                </linearGradient>
                              </defs>
                              <path
                                d={`M ${result.convergence_history.map((h: NSGAIIProgress, i: number) => `${i * 40},${100 - h.best_fitness * 100}`).join(' L ')}`}
                                fill="none"
                                stroke="var(--color-primary-600)"
                                strokeWidth="2"
                                className="chart-line"
                              />
                              <path
                                d={`M 0,100 L ${result.convergence_history.map((h: NSGAIIProgress, i: number) => `${i * 40},${100 - h.best_fitness * 100}`).join(' L ')} L ${(result.convergence_history.length - 1) * 40},100 Z`}
                                fill="url(#fitnessGradient)"
                              />
                              {result.convergence_history.filter((_: NSGAIIProgress, i: number) => i % 5 === 0).map((h: NSGAIIProgress, i: number) => (
                                <circle
                                  key={i}
                                  cx={result.convergence_history.findIndex((x: NSGAIIProgress) => x.generation === h.generation) * 40}
                                  cy={100 - h.best_fitness * 100}
                                  r="4"
                                  fill="var(--color-primary-600)"
                                />
                              ))}
                            </svg>
                            <div className="chart-x-axis">
                              {result.convergence_history.filter((_: NSGAIIProgress, i: number) => i % Math.max(1, Math.floor(result.convergence_history.length / 10)) === 0).map((h: NSGAIIProgress) => (
                                <span key={h.generation}>{h.generation}</span>
                              ))}
                            </div>
                          </div>
                        </div>
                        <div className="convergence-legend">
                          <div className="legend-item">
                            <div className="legend-color" style={{ backgroundColor: 'var(--color-primary-600)' }} />
                            <span>{t('ai.generate.inputOpt.bestFitness')}</span>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )}
              </div>
            ) : logs.length > 0 ? (
              <Card className="logs-card">
                <CardContent>
                  <h3 className="section-title">{t('ai.generate.inputOpt.logTitle')}</h3>
                  {isLoading && (
                    <div className="progress-bar-container">
                      <div className="progress-bar">
                        <div className="progress-fill" style={{ width: `${progress}%` }} />
                      </div>
                      <span className="progress-text">
                        {t('ai.generate.inputOpt.genProgress', { current: currentGeneration, total: generations, progress })}
                      </span>
                      <button
                        onClick={handleStopOptimization}
                        className="ml-auto px-3 py-1 rounded-lg text-xs font-medium bg-error-500/10 text-error-600 dark:text-error-600 border border-error-200 dark:border-error-800 hover:bg-error-500/20 transition-colors flex items-center gap-1"
                      >
                        <Square className="w-3 h-3" />
                        {t('ai.generate.inputOpt.stop')}
                      </button>
                    </div>
                  )}
                  <div ref={logsContainerRef} className="logs-container">
                    {logs.map((log, index) => (
                      <div key={index} className="log-item">
                        {log}
                      </div>
                    ))}
                    {isLoading && (
                      <div className="loading-indicator">
                        <LoadingSpinner size="sm" />
                        <span>{t('ai.generate.inputOpt.optimizing')}</span>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            ) : (
              <Card className="empty-results">
                <CardContent>
                  <div className="empty-content">
                    <GitBranch className="empty-icon" />
                    <h3>{t('ai.generate.inputOpt.emptyTitle')}</h3>
                    <p>{t('ai.generate.inputOpt.emptyHint')}</p>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
};

function getScoreLabelKey(key: string): string {
  const labelKeys: Record<string, string> = {
    efficacy: 'ai.generate.inputOpt.objEfficacy',
    safety: 'ai.generate.inputOpt.objSafety',
    taste: 'ai.generate.inputOpt.objTaste',
    cost: 'ai.generate.inputOpt.objCost',
    synergy: 'ai.generate.inputOpt.objSynergy',
    stability: 'ai.generate.inputOpt.objStability',
    overall_fitness: 'ai.generate.inputOpt.objOverall',
  };
  return labelKeys[key] || key;
}
