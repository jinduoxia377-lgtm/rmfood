import { useState, useCallback, useRef, useMemo, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  Cell,
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
} from 'recharts';
import { aiApi, normalizeMultiObjectiveResponse } from '@/api/ai';
import type { MultiObjectiveResponse, MOObjective, GAHistoryRecord } from '@/api/ai';
import { useGenerationStore } from '@/stores/generationStore';
import { EFFECT_OPTIONS } from '@/config/ai/effects';
import { cn } from '@/lib/utils';
import { getAuthToken } from '@/hooks/useSSEAuth';
import {
  getParetoColor,
  ParallelCoordinatesChart,
  MOParamSlider,
  MOStatCard as StatCard,
  MOCandidateCard,
} from './MOPanelSubComponents';

// 获取 CSRF Token
function getCsrfToken(): string | null {
  const match = document.cookie.match(new RegExp('(^| )csrf_token=([^;]+)'))
  return match ? match[2] : null
}

// CSRF 兜底：POST/PUT 在 cookie 缺失时被中间件 403；先 GET /agent/csrf-token 播种并取回 token。
async function ensureCsrfToken(): Promise<string | null> {
  const existing = getCsrfToken()
  if (existing) return existing
  try {
    const token = getAuthToken()
    const res = await fetch('/api/v1/agent/csrf-token', {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    })
    if (!res.ok) return null
    const data = await res.json()
    return (data && typeof data.token === 'string' && data.token) || getCsrfToken()
  } catch {
    return null
  }
}
import {
  Card,
  Button,
  Slider,
  Badge,
  Input,
  Alert,
  AlertTitle,
  AlertDescription,
  Switch,
  Select,
  Skeleton,
} from '@/components/ui';
import {
  Target,
  GitBranch,
  BarChart3,
  Download,
  Settings2,
  Plus,
  Trash2,
  ArrowUpDown,
  Play,
  Square,
  RotateCcw,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Info,
  Zap,
  FlaskConical,
  Shield,
  Dna,
  TrendingUp,
  Wifi,
  WifiOff,
  Sparkles,
  Table as TableIcon,
  LayoutGrid,
  SlidersHorizontal,
  History,
  Crosshair,
  Grid3X3,
} from 'lucide-react';

// ─── 类型定义 ───

interface GenerationRecord {
  generation: number;
  best_fitness: number;
  avg_fitness: number;
  min_fitness: number;
  diversity: number;
}

interface MOAlgorithmParams {
  populationSize: number;
  generations: number;
  mutationRate: number;
  crossoverRate: number;
  eliteRatio: number;
  count: number;
}

interface MultiObjectivePanelProps {
  className?: string;
}

// ─── 预设目标选项 ───

const OBJECTIVE_OPTIONS: Array<{
  key: string;
  name: string;
  description: string;
  defaultDirection: 'maximize' | 'minimize';
}> = [
  { key: 'efficacy', name: '功效', description: '药效评分', defaultDirection: 'maximize' },
  { key: 'safety', name: '安全', description: '安全性评分', defaultDirection: 'maximize' },
  { key: 'taste', name: '口感', description: '感官品质', defaultDirection: 'maximize' },
  { key: 'cost', name: '成本', description: '原料成本（元）', defaultDirection: 'minimize' },
  { key: 'synergy', name: '协同', description: '协同作用指数', defaultDirection: 'maximize' },
  { key: 'stability', name: '稳定', description: '配方稳定性', defaultDirection: 'maximize' },
  // 注：营养类目标（nutrition_*）当前 NSGA-II 评估器（evaluator.py objective_map）尚未实现，
  // 选中后得分恒 0（误导性死目标），故从自定义目标选项中移除，待后端评估器支持后再开放。
];

const PRESET_KEYS = [
  'balanced',
  'cost_first',
  'efficacy_first',
  'safety_first',
  'synergy_focused',
  'comprehensive',
] as const;
type PresetKey = (typeof PRESET_KEYS)[number];

const PRESET_LABELS: Record<PresetKey, string> = {
  balanced: '均衡模式',
  cost_first: '成本优先',
  efficacy_first: '功效优先',
  safety_first: '安全优先',
  synergy_focused: '协同导向',
  comprehensive: '综合全面',
};

const MODE_OPTIONS = [
  { value: 'pareto', label: 'Pareto 最优 (NSGA-II)' },
  { value: 'weighted', label: '加权求和' },
  { value: 'epsilon', label: 'ε-支配' },
] as const;

// ─── 参数默认值 ───

const DEFAULT_MO_PARAMS: MOAlgorithmParams = {
  populationSize: 60,
  generations: 50,
  mutationRate: 0.15,
  crossoverRate: 0.85,
  eliteRatio: 0.1,
  count: 10,
};

// Pareto 颜色函数已迁移至 MOPanelSubComponents.tsx

// ─── 主组件 ───

export function MultiObjectivePanel({ className }: MultiObjectivePanelProps) {
  const { t } = useTranslation();
  // 枚举显示映射：key/value 提交后端保留，仅显示 name/label/description 走 t
  // （state/后端仍存原始 name，渲染处经此映射，子组件收到的 objectives_config.name 保持后端原值）
  const objectiveName = (key: string) => t(`ai.generate.mo.obj.${key}`, { defaultValue: key })
  const objectiveDesc = (key: string) => t(`ai.generate.mo.obj.${key}Desc`, { defaultValue: '' })
  const _presetLabel = (key: PresetKey) => t(`ai.generate.mo.preset.${key}`, { defaultValue: PRESET_LABELS[key] })
  const modeLabel = (value: 'pareto' | 'weighted' | 'epsilon') => t(`ai.generate.mo.mode.${value}`, { defaultValue: MODE_OPTIONS.find((m) => m.value === value)?.label ?? value })
  // ── 模式与预设 ──
  const [selectedPreset, setSelectedPreset] = useState<PresetKey | 'custom'>('balanced');
  const [mode, setMode] = useState<'pareto' | 'weighted' | 'epsilon'>('pareto');

  // ── 功效选择 ──
  const [selectedEffects, setSelectedEffects] = useState<string[]>([]);

  // ── 自定义目标列表 ──
  const [customObjectives, setCustomObjectives] = useState<Array<MOObjective & { id: string }>>([
    { id: '1', name: '功效', key: 'efficacy', direction: 'maximize', weight: 1.0 },
    { id: '2', name: '安全', key: 'safety', direction: 'maximize', weight: 1.0 },
    { id: '3', name: '成本', key: 'cost', direction: 'minimize', weight: 0.5 },
  ]);

  // ── 算法参数 ──
  const [params, setParams] = useState<MOAlgorithmParams>({ ...DEFAULT_MO_PARAMS });

  // ── 约束条件 ──
  const [excludeHerbs, setExcludeHerbs] = useState<string[]>([]);
  const [excludedInput, setExcludedInput] = useState('');
  const [maxCost, setMaxCost] = useState<number | null>(null);
  const [includeHerbs, setIncludeHerbs] = useState<string[]>([]);
  const [includedInput, setIncludedInput] = useState('');

  // ── 流式模式 ──
  const [isStreamingMode, setIsStreamingMode] = useState(true);
  // 生成结果/进化曲线/运行状态提升到全局 store，切换 tab 后保留
  const liveHistory = useGenerationStore((s) => s.moLiveHistory);
  const appendLiveHistory = useGenerationStore((s) => s.appendMoLiveHistory);
  const isStreaming = useGenerationStore((s) => s.moIsRunning);
  const setIsStreaming = useGenerationStore((s) => s.setMoIsRunning);

  // ── 运行状态 ──
  const [logs, setLogs] = useState<Array<{ time: string; message: string; level: 'info' | 'warn' | 'error' }>>([]);
  const result = useGenerationStore((s) => s.moResult);
  const setResult = useGenerationStore((s) => s.setMoResult);
  const resetMoResult = useGenerationStore((s) => s.resetMoResult);
  const setMoError = useGenerationStore((s) => s.setMoError);
  const moError = useGenerationStore((s) => s.moError);
  const abortRef = useRef<AbortController | null>(null);
  const logContainerRef = useRef<HTMLDivElement>(null);

  // ── 结果视图切换 ──
  const [candidateView, setCandidateView] = useState<'cards' | 'table'>('cards');
  const [sortKey, setSortKey] = useState<string>('overall_fitness');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // ── Pareto 图轴选择 ──
  const [axisX, setAxisX] = useState<string>('');
  const [axisY, setAxisY] = useState<string>('');

  // ── 高级可视化状态 ──
  const [selectedCandidateIdx, setSelectedCandidateIdx] = useState<number | null>(null);
  const [parallelHoveredIdx, setParallelHoveredIdx] = useState<number | null>(null);
  const [adjustedWeights, setAdjustedWeights] = useState<Record<string, number>>({});

  // ── 历史记录状态 ──
  const [historyRecords, setHistoryRecords] = useState<GAHistoryRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // ── 预设数据加载 ──
  const { data: presetsData } = useQuery({
    queryKey: ['mo-presets'],
    queryFn: () => aiApi.getMOPresets(),
    staleTime: 10 * 60 * 1000,
  });

  const presets = presetsData?.presets ?? {};

  // ── 可用轴维度 ──
  const availableAxes = useMemo(() => {
    if (!result?.candidates?.length) return [];
    const firstCandidate = result.candidates[0];
    return Object.keys(firstCandidate.objective_scores || {});
  }, [result]);

  useEffect(() => {
    if (availableAxes.length >= 2 && !axisX) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setAxisX(availableAxes[0]);
       
      setAxisY(availableAxes[1]);
    }
  }, [availableAxes]);

  // ── 散点图数据：仅绘制 Pareto 前沿点（rank=1）──
  const scatterData = useMemo(() => {
    if (!result?.candidates?.length || !axisX || !axisY) return [];
    return result.candidates
      .filter((cand) => cand.pareto_rank === 1)
      .map((cand) => ({
        ...cand.objective_scores,
        pareto_rank: cand.pareto_rank,
        crowding_distance: cand.crowding_distance,
        overall_fitness: cand.overall_fitness,
        objective_values: cand.objective_scores,
      }));
  }, [result, axisX, axisY]);

  // ── 排序后的候选方案 ──
  const sortedCandidates = useMemo(() => {
    if (!result?.candidates) return [];
    const sorted = [...result.candidates].sort((a, b) => {
      let aVal: number, bVal: number;
      if (sortKey === 'overall_fitness') {
        aVal = a.overall_fitness;
        bVal = b.overall_fitness;
      } else if (sortKey === 'pareto_rank') {
        aVal = a.pareto_rank;
        bVal = b.pareto_rank;
      } else {
        aVal = a.objective_scores[sortKey] ?? 0;
        bVal = b.objective_scores[sortKey] ?? 0;
      }
      return sortDir === 'asc' ? aVal - bVal : bVal - aVal;
    });
    return sorted;
  }, [result, sortKey, sortDir]);

  const handleSort = useCallback(
    (key: string) => {
      if (sortKey === key) {
        setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
      } else {
        setSortKey(key);
        setSortDir('desc');
      }
    },
    [sortKey],
  );

  // ── 选中的候选方案（用于雷达图） ──
  const selectedCandidate = useMemo(() => {
    if (selectedCandidateIdx === null || !result?.candidates) return null;
    return result.candidates[selectedCandidateIdx] ?? null;
  }, [selectedCandidateIdx, result]);

  // ── 雷达图数据 ──
  const radarData = useMemo(() => {
    if (!selectedCandidate || !result?.objectives_config) return [];
    return Object.entries(selectedCandidate.objective_scores).map(([key, value]) => ({
      subject: result.objectives_config?.find((o) => o.key === key)?.name || key,
      score: value,
      maxScore: 1.0,
    }));
  }, [selectedCandidate, result]);

  // ── 当前预设的目标展示 ──
  const currentPresetObjectives = useMemo(() => {
    if (selectedPreset === 'custom') return customObjectives;
    const preset = presets[selectedPreset];
    return preset?.objectives ?? [];
  }, [selectedPreset, customObjectives, presets]);

  // ── 当前目标配置（用于权重调节器） ──
  const currentObjectives = useMemo(() => {
    return result?.objectives_config ?? currentPresetObjectives;
  }, [result, currentPresetObjectives]);

  // ── 平行坐标图数据准备 ──
  const parallelConfig = useMemo(() => {
    if (!result?.candidates?.length || !result.objectives_config)
      return { objectives: [], axisX: [], displayCandidates: [], minMax: {} };
    const objectives = result.objectives_config;
    const axisX = objectives.map((_, i) => `${(i / Math.max(objectives.length - 1, 1)) * 100}%`);
    const minMax: Record<string, { min: number; max: number }> = {};
    objectives.forEach((obj) => {
      const vals = result.candidates.map((c) => c.objective_scores[obj.key] ?? 0);
      minMax[obj.key] = { min: Math.min(...vals), max: Math.max(...vals) };
    });
    return { objectives, axisX, displayCandidates: result.candidates, minMax };
  }, [result]);

  // ── 热力图数据（10×10 网格） ──
  const heatmapGrid = useMemo(() => {
    if (!result?.candidates?.length || !axisX || !axisY) return [];
    const gridSize = 10;
    const xVals = result.candidates.map((c) => c.objective_scores[axisX] ?? 0);
    const yVals = result.candidates.map((c) => c.objective_scores[axisY] ?? 0);
    const xMin = Math.min(...xVals),
      xMax = Math.max(...xVals);
    const yMin = Math.min(...yVals),
      yMax = Math.max(...yVals);
    const grid: number[][] = Array.from({ length: gridSize }, () => Array(gridSize).fill(0));
    result.candidates.forEach((cand) => {
      const xv = cand.objective_scores[axisX] ?? 0;
      const yv = cand.objective_scores[axisY] ?? 0;
      const gx = Math.min(Math.floor(((xv - xMin) / (xMax - xMin || 1)) * gridSize), gridSize - 1);
      const gy = Math.min(Math.floor(((yv - yMin) / (yMax - yMin || 1)) * gridSize), gridSize - 1);
      grid[gy][gx]++;
    });
    const maxCount = Math.max(...grid.flat(), 1);
    return grid.map((row, ri) => row.map((val) => ({ x: ri, y: val, count: val, intensity: val / maxCount })));
  }, [result, axisX, axisY]);

  // ── 权重微调处理 ──
  const handleWeightChange = useCallback((key: string, value: number) => {
    setAdjustedWeights((prev) => ({ ...prev, [key]: value }));
  }, []);

  const normalizeWeights = useCallback(() => {
    const total = Object.values(adjustedWeights).reduce((a, b) => a + b, 0);
    if (total <= 0) return;
    const normalized: Record<string, number> = {};
    Object.entries(adjustedWeights).forEach(([k, v]) => {
      normalized[k] = v / total;
    });
    setAdjustedWeights(normalized);
  }, [adjustedWeights]);

  // ── 历史记录加载 ──
  useEffect(() => {
    let cancelled = false;
    const loadHistory = async () => {
      setHistoryLoading(true);
      try {
        const data = await aiApi.getGAHistory({ limit: 10 });
        if (!cancelled) setHistoryRecords(data.records);
      } catch {
        /* ignore */
      } finally {
        if (!cancelled) setHistoryLoading(false);
      }
    };
    loadHistory();
    return () => {
      cancelled = true;
    };
  }, []);

  // ── 日志辅助 ──
  const addLog = useCallback((message: string, level: 'info' | 'warn' | 'error' = 'info') => {
    const now = new Date();
    const time = now.toLocaleTimeString('zh-CN', { hour12: false });
    setLogs((prev) => [...prev.slice(-99), { time, message, level }]);
    setTimeout(() => {
      if (logContainerRef.current) {
        logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
      }
    }, 0);
  }, []);

  // ── 加载历史运行详情 ──
  const loadRunDetail = useCallback(
    async (runId: string) => {
      try {
        const detail = await aiApi.getGADetail(runId);
        // 将详情转换为 MultiObjectiveResponse 格式复用展示
        const converted: MultiObjectiveResponse = {
          candidates: detail.candidates.map((c) => ({
            ingredients: c.ingredients,
            objective_scores: c.objective_scores ?? {},
            overall_fitness: c.overall_fitness,
            pareto_rank: c.pareto_rank,
            crowding_distance: c.crowding_distance,
            explanation: c.explanation,
          })),
          pareto_front: detail.run.pareto_front,
          best_by_objective: detail.run.best_by_objective,
          history: detail.run.history,
          algorithm: detail.run.algorithm_type,
          mode: detail.run.mode,
          objectives_config: detail.run.objectives_config,
          total_generations: detail.run.total_generations,
          total_evaluations:
            detail.run.total_generations * ((detail.run.algorithm_params.population_size as number) ?? 60),
          execution_time_ms: detail.run.execution_time_ms,
          convergence_generation: (() => {
            // Math.min(...[]) 返回 Infinity —— 种群从未收敛到多样性 < 0.3 时
            // 此前会显示 "Infinity" 作为收敛代数。
            const converged = detail.run.history.filter((h) => h.diversity < 0.3);
            return converged.length > 0
              ? Math.min(...converged.map((h) => h.generation))
              : detail.run.total_generations;
          })(),
          stop_reason: detail.run.stop_reason,
        };
        setResult(converted);
        setSelectedCandidateIdx(null);
        addLog(t('ai.generate.mo.log.historyLoaded', { preset: detail.run.preset_name || t('ai.generate.mo.preset.custom'), algorithm: detail.run.algorithm_type }), 'info');
      } catch (err) {
        addLog(t('ai.generate.mo.log.loadHistoryFailed', { message: (err as Error).message }), 'error');
      }
    },
    [addLog, t],
  );

  // ── Mutation（非流式模式） ──
  const mutation = useMutation({
    mutationKey: ['multi-objective-optimization', selectedPreset, mode, selectedEffects],
    mutationFn: async () => {
      // 🔒 确保之前的请求被取消
      if (abortRef.current) {
        try {
          abortRef.current.abort();
        } catch { /* 忽略中止异常 */ }
      }

      const controller = new AbortController();
      abortRef.current = controller;

      addLog('🧬 初始化 NSGA-II 多目标优化引擎...', 'info');

      const constraints: Record<string, unknown> = {};
      if (excludeHerbs.length > 0) constraints.exclude_herbs = excludeHerbs;
      if (includeHerbs.length > 0) constraints.include_herbs = includeHerbs;
      if (maxCost !== null && maxCost > 0) constraints.max_cost = maxCost;

      addLog(t('ai.generate.mo.log.params', { populationSize: params.populationSize, generations: params.generations, mode }), 'info');

      try {
        const result = await aiApi.multiObjectiveOptimize(
          {
            targetEffects: selectedEffects.length > 0 ? selectedEffects : undefined,
            objectives:
              selectedPreset === 'custom'
                ? customObjectives.map((o) => ({ key: o.key, name: o.name, direction: o.direction, weight: o.weight }))
                : undefined,
            preset: selectedPreset === 'custom' ? undefined : selectedPreset,
            mode,
            ...params,
            constraints: Object.keys(constraints).length > 0 ? constraints : undefined,
          },
          controller.signal,
        );
        return result;
      } finally {
        abortRef.current = null;
      }
    },
    onSuccess: (data) => {
      addLog(
        `✅ 多目标优化完成！共 ${data.total_generations} 代，${data.candidates.length} 个候选方案，Pareto 前沿 ${(data.pareto_front ?? []).length} 个解`,
        'info',
      );
      setResult(data);
    },
    onError: (error) => {
      if ((error as Error).name === 'AbortError') {
        addLog(t('ai.generate.mo.log.aborted'), 'warn');
      } else {
        const msg = (error as Error)?.message || t('ai.generate.mo.unknownError');
        setMoError(msg);
        addLog(t('ai.generate.mo.log.failed', { message: msg }), 'error');
      }
    },
    retry: 0,
  });

  // ── 构建请求体 ──
  const buildRequestBody = useCallback(() => {
    const constraints: Record<string, unknown> = {};
    if (excludeHerbs.length > 0) constraints.exclude_herbs = excludeHerbs;
    if (includeHerbs.length > 0) constraints.include_herbs = includeHerbs;
    if (maxCost !== null && maxCost > 0) constraints.max_cost = maxCost;
    return {
      target_effects: selectedEffects.length > 0 ? selectedEffects : ['免疫调节'],
      objectives: (() => {
        // "权重微调"滑块有改动时，用它覆盖 objectives 的 weight，让重新运行时
        // 权重真正生效 —— 此前 adjustedWeights 只改 UI 显示、从不进请求体，
        // 用户以为改了权重，后端仍按预设权重算。
        if (Object.keys(adjustedWeights).length > 0 && currentObjectives.length > 0) {
          return currentObjectives.map((o) => ({
            key: o.key,
            name: o.name,
            direction: o.direction,
            weight: adjustedWeights[o.key] ?? o.weight,
          }));
        }
        return selectedPreset === 'custom'
          ? customObjectives.map((o) => ({ key: o.key, name: o.name, direction: o.direction, weight: o.weight }))
          : null;
      })(),
      preset: selectedPreset === 'custom' ? null : selectedPreset,
      mode,
      population_size: params.populationSize,
      generations: params.generations,
      mutation_rate: params.mutationRate,
      crossover_rate: params.crossoverRate,
      elite_ratio: params.eliteRatio,
      constraints: Object.keys(constraints).length > 0 ? constraints : null,
      count: params.count,
    };
  }, [selectedEffects, customObjectives, selectedPreset, mode, params, excludeHerbs, includeHerbs, maxCost, adjustedWeights, currentObjectives]);

  // ── SSE 流式执行 ──
  const executeStreaming = useCallback(async () => {
    // 🔒 确保之前的请求被正确清理
    if (abortRef.current) {
      try {
        abortRef.current.abort();
      } catch { /* 忽略中止异常 */ }
      abortRef.current = null;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    resetMoResult();
    setIsStreaming(true);
    setLogs([]);

    addLog('🧬 初始化 NSGA-II 多目标优化引擎（流式模式）...', 'info');
    addLog(t('ai.generate.mo.log.params', { populationSize: params.populationSize, generations: params.generations, mode }), 'info');

    try {
      // 🔒 检查控制器是否已被中止（防止竞态条件）
      if (controller.signal.aborted) {
        addLog('⏹️ 请求已被取消', 'warn');
        return;
      }

      const token = getAuthToken();
      const csrf = await ensureCsrfToken();
      const requestBody = buildRequestBody();

      addLog(t('ai.generate.mo.log.requestSent', { bytes: JSON.stringify(requestBody).length }), 'info');

      const response = await fetch('/api/v1/ai/generate/multi-objective/stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
        credentials: 'include',
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let currentEventType = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed.startsWith('event:')) {
            currentEventType = trimmed.replace('event:', '').trim();
          } else if (trimmed.startsWith('data:')) {
            try {
              const data = JSON.parse(trimmed.replace('data:', '').trim());
              // eslint-disable-next-line react-hooks/immutability
              handleSSEEvent(currentEventType, data);
            } catch {
              // ignore parse errors
            }
            currentEventType = '';
          }
        }
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        addLog('⏹️ 用户终止了优化过程', 'warn');
      } else {
        const msg = (err as Error)?.message || '未知错误';
        setMoError(msg);
        addLog(t('ai.generate.mo.log.streamFailed', { message: msg }), 'error');
      }
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
    }
  }, [buildRequestBody, params, mode, addLog, resetMoResult, setIsStreaming, setMoError, t]);

  // ── SSE 事件处理 ──
  const handleSSEEvent = useCallback(
    (eventType: string, data: unknown) => {
      switch (eventType) {
        case 'start':
          addLog(t('ai.generate.mo.log.start', { config: JSON.stringify((data as Record<string, unknown>).config ?? data) }), 'info');
          break;
        case 'progress': {
          const record = data as GenerationRecord;
          appendLiveHistory(record);
          if (record.generation % Math.max(1, Math.floor(params.generations / 10)) === 0 || record.generation <= 3) {
            addLog(t('ai.generate.mo.log.generation', { gen: record.generation, best: record.best_fitness.toFixed(4) }), 'info');
          }
          break;
        }
        case 'complete': {
          // P0 契约适配：SSE complete 事件为后端原始结构（herb_combination + scores + fitness），
          // 归一化后再交给前端类型与渲染。
          const finalData = normalizeMultiObjectiveResponse(data);
          addLog(
            `✅ 多目标优化完成！共 ${finalData.total_generations} 代，${finalData.candidates.length} 个候选方案`,
            'info',
          );
          setResult(finalData);
          break;
        }
        case 'error': {
          const rawMsg = (data as Record<string, unknown>)?.message;
          const errMsg = typeof rawMsg === 'string' ? rawMsg : String(data);
          setMoError(errMsg);
          addLog(t('ai.generate.mo.log.serverError', { message: errMsg }), 'error');
          break;
        }
        case 'done':
          addLog(t('ai.generate.mo.log.connectionClosed'), 'info');
          break;
        default:
          break;
      }
    },
    [addLog, params.generations, appendLiveHistory, setResult, setMoError, t],
  );

  // ── 效果切换 ──
  const toggleEffect = useCallback((effectId: string) => {
    setSelectedEffects((prev) => (prev.includes(effectId) ? prev.filter((e) => e !== effectId) : [...prev, effectId]));
  }, []);

  // ── 参数更新 ──
  const updateParam = <K extends keyof MOAlgorithmParams>(key: K, value: MOAlgorithmParams[K]) => {
    setParams((prev) => ({ ...prev, [key]: value }));
  };

  // ── 自定义目标管理 ──
  const addObjective = useCallback(() => {
    const newId = String(Date.now());
    setCustomObjectives((prev) => [...prev, { id: newId, name: '', key: '', direction: 'maximize', weight: 1.0 }]);
  }, []);

  const updateObjective = useCallback(
    (id: string, field: keyof (MOObjective & { id: string }), value: string | number) => {
      setCustomObjectives((prev) => prev.map((obj) => (obj.id === id ? { ...obj, [field]: value } : obj)));
    },
    [],
  );

  const removeObjective = useCallback((id: string) => {
    setCustomObjectives((prev) => prev.filter((obj) => obj.id !== id));
  }, []);

  const applyPresetTemplate = useCallback((key: string) => {
    const option = OBJECTIVE_OPTIONS.find((o) => o.key === key);
    if (!option) return;
    const newId = String(Date.now());
    setCustomObjectives((prev) => [
      ...prev,
      { id: newId, name: option.name, key: option.key, direction: option.defaultDirection, weight: 1.0 },
    ]);
  }, []);

  // ── 排除药材管理 ──
  const addExcludedIngredient = useCallback(() => {
    const items = excludedInput
      .split(/[,，]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (items.length > 0) {
      setExcludeHerbs((prev) => [...new Set([...prev, ...items])]);
      setExcludedInput('');
    }
  }, [excludedInput]);

  const removeExcludedIngredient = useCallback((item: string) => {
    setExcludeHerbs((prev) => prev.filter((i) => i !== item));
  }, []);

  // ── 基础配方管理（用户指定强制包含的药材） ──
  const addIncludedIngredient = useCallback(() => {
    const items = includedInput
      .split(/[,，]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (items.length > 0) {
      setIncludeHerbs((prev) => [...new Set([...prev, ...items])]);
      setIncludedInput('');
    }
  }, [includedInput]);

  const removeIncludedIngredient = useCallback((item: string) => {
    setIncludeHerbs((prev) => prev.filter((i) => i !== item));
  }, []);

  // ── 参数合理性校验 ──
  const validateParams = useCallback(() => {
    const totalEvaluations = params.populationSize * params.generations;
    if (totalEvaluations > 50000) {
      addLog(t('ai.generate.mo.log.calcTooLarge', { evaluations: totalEvaluations.toLocaleString() }), 'error');
      return false;
    }
    if (totalEvaluations > 20000) {
      addLog(t('ai.generate.mo.log.calcLarge', { evaluations: totalEvaluations.toLocaleString() }), 'warn');
    }
    if (selectedPreset === 'custom' && customObjectives.length < 2) {
      addLog('❌ 自定义模式下至少需要 2 个优化目标', 'error');
      return false;
    }
    return true;
  }, [params.populationSize, params.generations, selectedPreset, customObjectives.length, addLog, t]);

  // ── 导出 JSON ──
  const exportJSON = useCallback(() => {
    if (!result) return;
    const data = {
      exported_at: new Date().toISOString(),
      parameters: {
        selectedEffects,
        selectedPreset,
        mode,
        customObjectives: selectedPreset === 'custom' ? customObjectives : undefined,
        ...params,
        excludeHerbs,
        maxCost,
      },
      result,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mo-optimization-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [result, selectedEffects, selectedPreset, mode, customObjectives, params, excludeHerbs, maxCost]);

  // ── 导出 CSV ──
  const exportCSV = useCallback(() => {
    if (!result) return;
    const objKeys = result.objectives_config?.map((o) => o.key) ?? [];
    const headers = [
      '#',
      t('ai.generate.mo.csv.rank'),
      t('ai.generate.mo.csv.fitness'),
      ...objKeys.map((k) => objectiveName(k)),
      t('ai.generate.mo.csv.herbs'),
    ];
    const rows = result.candidates.map((c, i) => [
      i + 1,
      c.pareto_rank,
      (Number.isFinite(c.overall_fitness) ? c.overall_fitness : 0).toFixed(6),
      ...objKeys.map((k) => c.objective_scores[k]?.toFixed(4) ?? ''),
      c.ingredients.length > 0
        ? c.ingredients.map((ing) => `${ing.name_cn}(${ing.dosage}g)`).join('; ')
        : t('ai.generate.mo.csv.noIngredients'),
    ]);
    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const bom = '\uFEFF';
    const blob = new Blob([bom + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mo-candidates-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [result, t]);

  // ── 开始 / 停止 / 重置 ──
  const handleStart = () => {
    if (!validateParams()) return;
    resetMoResult();
    setLogs([]);
    if (isStreamingMode) {
      executeStreaming();
    } else {
      mutation.mutate();
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
    mutation.reset();
    setIsStreaming(false);
  };

  const handleReset = () => {
    handleStop();
    resetMoResult();
    setSelectedEffects([]);
    setSelectedPreset('balanced');
    setMode('pareto');
    setCustomObjectives([
      { id: '1', name: '功效', key: 'efficacy', direction: 'maximize', weight: 1.0 },
      { id: '2', name: '安全', key: 'safety', direction: 'maximize', weight: 1.0 },
      { id: '3', name: '成本', key: 'cost', direction: 'minimize', weight: 0.5 },
    ]);
    setParams({ ...DEFAULT_MO_PARAMS });
    setExcludeHerbs([]);
    setExcludedInput('');
    setMaxCost(null);
    setLogs([]);
    setIsStreaming(false);
    setAxisX('');
    setAxisY('');
    setCandidateView('cards');
    setSortKey('overall_fitness');
    setSortDir('desc');
  };

  // ── 计算属性 ──
  const canRun = !mutation.isPending && !isStreaming;
  const isRunning = mutation.isPending || isStreaming;
  const chartData = isStreamingMode && liveHistory.length > 0 ? liveHistory : (result?.history ?? []);

  return (
    <div className={cn('space-y-6', className)} role="region" aria-label={t('ai.generate.mo.panelAria')}>
      {/* 无障碍公告 */}
      <div aria-live="polite" className="sr-only">
        {isRunning
          ? '多目标优化正在运行'
          : result
            ? `优化完成，生成 ${result.candidates.length} 个候选方案`
            : '等待开始'}
      </div>

      {/* ══════════════════════════════
          1. 顶部工具栏
         ══════════════════════════════ */}
      <Card className="p-6">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-accent-500 to-accent-600 flex items-center justify-center shadow-lg shadow-accent-500/25">
            <GitBranch className="w-5 h-5 text-white" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">{t('ai.genetic.moTitle')}</h2>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">{t('ai.genetic.moSubtitle')}</p>
          </div>
        </div>

        {/* --- 模式选择 + 预设选择 --- */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 mb-6">
          {/* 预设选择器 */}
          <div className="flex-shrink-0">
            <label className="text-xs font-medium text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-2 block">
              预设场景
            </label>
            <Select
              value={selectedPreset}
              onChange={(v) => setSelectedPreset(v as PresetKey | 'custom')}
              className="w-44"
            >
              {PRESET_KEYS.map((k) => (
                <option key={k} value={k}>
                  {PRESET_LABELS[k]}
                </option>
              ))}
              <option value="custom">{t('ai.genetic.customObjective')}</option>
            </Select>
          </div>

          {/* 优化模式 */}
          <div className="flex-shrink-0">
            <label className="text-xs font-medium text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-2 block">
              {t('ai.generate.mo.modeLabel')}
            </label>
            <Select
              value={mode}
              onChange={(v) => setMode(v as 'pareto' | 'weighted' | 'epsilon')}
              className="w-48"
            >
              {MODE_OPTIONS.map((m) => (
                <option key={m.value} value={m.value}>
                  {modeLabel(m.value)}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {/* ═══ 目标配置区 ═══ */}
        <section aria-labelledby="mo-objectives-heading" className="mb-6">
          <h3
            id="mo-objectives-heading"
            className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 flex items-center gap-2 mb-4"
          >
            <Target className="w-4 h-4 text-accent-500" />
            {t('ai.generate.mo.objectiveConfig')}
            <Badge variant="neutral" size="sm">
              {t('ai.generate.mo.objectiveCount', { count: currentPresetObjectives.length })}
            </Badge>
          </h3>

          {selectedPreset === 'custom' ? (
            /* 自定义模式：可编辑 */
            <div className="space-y-3">
              {customObjectives.map((obj, idx) => (
                <div
                  key={obj.id}
                  className="flex flex-wrap items-end gap-3 p-3 rounded-lg bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-200 dark:border-neutral-700"
                >
                  <div className="flex-1 min-w-[140px]">
                    <label className="text-xs text-neutral-500 dark:text-neutral-400 block mb-1">{t('ai.genetic.objectiveName')}</label>
                    <Select
                      value={obj.key}
                      onChange={(v) => {
                        const opt = OBJECTIVE_OPTIONS.find((o) => o.key === v);
                        updateObjective(obj.id, 'key', v);
                        updateObjective(obj.id, 'name', opt?.name ?? v);
                        if (opt) updateObjective(obj.id, 'direction', opt.defaultDirection);
                      }}
                      className="w-full"
                    >
                      <option value="">{t('ai.genetic.selectObjective')}</option>
                      {OBJECTIVE_OPTIONS.map((o) => (
                        <option key={o.key} value={o.key}>
                          {objectiveName(o.key)} ({objectiveDesc(o.key)})
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="w-28">
                    <label className="text-xs text-neutral-500 dark:text-neutral-400 block mb-1">{t('ai.genetic.direction')}</label>
                    <Select
                      value={obj.direction}
                      onChange={(v) => updateObjective(obj.id, 'direction', v)}
                      className="w-full"
                    >
                      <option value="maximize">{t('ai.genetic.maximize')}</option>
                      <option value="minimize">{t('ai.genetic.minimize')}</option>
                    </Select>
                  </div>
                  <div className="flex-1 min-w-[160px]">
                    <label className="text-xs text-neutral-500 dark:text-neutral-400 block mb-1">
                      {t('ai.generate.mo.weight')}: {obj.weight.toFixed(2)}
                    </label>
                    <Slider
                      value={obj.weight}
                      min={0.01}
                      max={1.0}
                      step={0.01}
                      onChange={(v) => updateObjective(obj.id, 'weight', v)}
                      aria-label={t('ai.generate.mo.weightAria', { n: idx + 1 })}
                    />
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<Trash2 className="w-4 h-4" />}
                    onClick={() => removeObjective(obj.id)}
                    disabled={customObjectives.length <= 2}
                    aria-label={t('ai.generate.mo.deleteObjective', { name: obj.name || idx + 1 })}
                    className="text-error-500 hover:text-error-700 hover:bg-error-50 dark:hover:bg-error-900/20"
                  >
                    {t('ai.generate.mo.delete')}
                  </Button>
                </div>
              ))}

              {/* 快速添加按钮组 */}
              <div className="flex flex-wrap items-center gap-2 mt-3">
                <Button variant="outline" size="sm" icon={<Plus className="w-4 h-4" />} onClick={addObjective}>
                  {t('ai.generate.mo.addObjective')}
                </Button>
                <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('ai.genetic.quickAdd')}</span>
                {OBJECTIVE_OPTIONS.filter((opt) => !customObjectives.some((o) => o.key === opt.key)).map((opt) => (
                  <button
                    key={opt.key}
                    onClick={() => applyPresetTemplate(opt.key)}
                    className="px-2 py-1 text-xs rounded-md bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors"
                  >
                    {objectiveName(opt.key)}
                  </button>
                ))}
              </div>

              {customObjectives.length >= 2 && (
                <p className="text-xs text-warning-600 dark:text-warning-700 mt-2 flex items-center gap-1">
                  <Info className="w-3 h-3" />
                  {t('ai.generate.mo.normalizeHint')}
                </p>
              )}
            </div>
          ) : (
            /* 预设模式：只读展示 */
            <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-3 gap-3">
              {currentPresetObjectives.map((obj, idx) => (
                <div
                  key={`${selectedPreset}-${idx}`}
                  className="flex items-center gap-3 p-3 rounded-lg bg-gradient-to-r from-accent-50/50 to-accent-50/50 dark:from-accent-900/10 dark:to-accent-900/10 border border-accent-100 dark:border-accent-900/20"
                >
                  <div
                    className={cn(
                      'w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold',
                      obj.direction === 'maximize' ? 'bg-primary-500' : 'bg-warning-500',
                    )}
                  >
                    {obj.direction === 'maximize' ? '↑' : '↓'}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200 truncate">{objectiveName(obj.key)}</p>
                    <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{obj.key}</p>
                  </div>
                  <div className="text-right">
                    <span className="text-sm font-bold tabular-nums text-accent-600 dark:text-accent-700">
                      {obj.weight.toFixed(2)}
                    </span>
                    <div className="w-12 h-1.5 bg-neutral-200 dark:bg-neutral-700 rounded-full mt-1 overflow-hidden">
                      <div
                        className="h-full bg-accent-500 rounded-full transition-all"
                        style={{ width: `${Math.min(obj.weight * 100, 100)}%` }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* --- 目标功效选择 --- */}
        <section aria-labelledby="mo-effects-heading" className="mb-6">
          <h3
            id="mo-effects-heading"
            className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 flex items-center gap-2 mb-3"
          >
            <Target className="w-4 h-4 text-accent-500" />
            {t('ai.formula.effects.objectiveEfficacy')}
            <Badge variant="neutral" size="sm">
              {t('ai.formula.effects.selectedCount', { count: selectedEffects.length })}
            </Badge>
            <span className="text-xs font-normal text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('ai.formula.effects.optional')}</span>
          </h3>
          <div className="flex flex-wrap gap-2" role="group" aria-label={t('ai.formula.effects.objectiveEfficacyMulti')}>
            {EFFECT_OPTIONS.map((effect) => (
              <button
                key={effect.id}
                onClick={() => toggleEffect(effect.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    toggleEffect(effect.id);
                  }
                }}
                role="checkbox"
                aria-checked={selectedEffects.includes(effect.id)}
                aria-label={t(`ai.formula.effects.labels.${effect.labelKey}`, { defaultValue: effect.label })}
                tabIndex={0}
                className={cn(
                  'px-3 py-1.5 rounded-lg text-sm font-medium transition-all focus:outline-none focus:ring-2 focus:ring-accent-500 focus:ring-offset-2 dark:focus:ring-offset-neutral-800',
                  selectedEffects.includes(effect.id)
                    ? 'surface-accent shadow-sm shadow-accent-500/25'
                    : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700',
                )}
              >
                {t(`ai.formula.effects.labels.${effect.labelKey}`, { defaultValue: effect.label })}
              </button>
            ))}
          </div>
        </section>

        {/* ═══ 算法参数区 ═══ */}
        <section aria-labelledby="mo-params-heading" className="mb-6">
          <h3
            id="mo-params-heading"
            className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 flex items-center gap-2 mb-4"
          >
            <Settings2 className="w-4 h-4 text-accent-500" />
            {t('ai.formula.generateTab.algorithmParams')}
          </h3>
          <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-5">
            <MOParamSlider
              label={t('ai.generate.mo.param.populationSize')}
              value={params.populationSize}
              min={10}
              max={300}
              step={1}
              onChange={(v) => updateParam('populationSize', v)}
              description={t('ai.generate.mo.param.populationSizeDesc')}
            />
            <MOParamSlider
              label={t('ai.generate.mo.param.generations')}
              value={params.generations}
              min={5}
              max={200}
              step={1}
              onChange={(v) => updateParam('generations', v)}
              description={t('ai.generate.mo.param.generationsDesc')}
            />
            <MOParamSlider
              label={t('ai.generate.mo.param.mutationRate')}
              value={params.mutationRate}
              min={0.01}
              max={0.5}
              step={0.01}
              onChange={(v) => updateParam('mutationRate', v)}
              displayFormat={(v) => `${(v * 100).toFixed(0)}%`}
              description={t('ai.generate.mo.param.mutationRateDesc')}
            />
            <MOParamSlider
              label={t('ai.generate.mo.param.crossoverRate')}
              value={params.crossoverRate}
              min={0.1}
              max={1.0}
              step={0.01}
              onChange={(v) => updateParam('crossoverRate', v)}
              displayFormat={(v) => `${(v * 100).toFixed(0)}%`}
              description={t('ai.generate.mo.param.crossoverRateDesc')}
            />
            <MOParamSlider
              label={t('ai.generate.mo.param.eliteRatio')}
              value={params.eliteRatio}
              min={0.05}
              max={0.4}
              step={0.01}
              onChange={(v) => updateParam('eliteRatio', v)}
              displayFormat={(v) => `${(v * 100).toFixed(0)}%`}
              description={t('ai.generate.mo.param.eliteRatioDesc')}
            />
            <MOParamSlider
              label={t('ai.generate.mo.param.count')}
              value={params.count}
              min={1}
              max={30}
              step={1}
              onChange={(v) => updateParam('count', v)}
              description={t('ai.generate.mo.param.countDesc')}
            />
          </div>
        </section>

        {/* ═══ 约束条件区 ═══ */}
        <section aria-labelledby="mo-constraints-heading">
          <h3
            id="mo-constraints-heading"
            className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 flex items-center gap-2 mb-4"
          >
            <Shield className="w-4 h-4 text-accent-500" />
            {t('ai.generate.mo.constraints')}
            <span className="text-xs font-normal text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('ai.generate.mo.optional')}</span>
          </h3>
          <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-4">
            <div>
              <label className="text-sm text-neutral-600 dark:text-neutral-400 block mb-2">{t('ai.genetic.excludedHerbs')}</label>
              <div className="flex gap-2">
                <Input
                  value={excludedInput}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setExcludedInput(e.target.value)}
                  placeholder={t('ai.generate.mo.excludedPlaceholder')}
                  className="flex-1"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addExcludedIngredient();
                    }
                  }}
                  aria-label={t('ai.generate.mo.excludedInputAria')}
                />
                <Button variant="outline" size="sm" onClick={addExcludedIngredient}>
                  {t('ai.generate.mo.add')}
                </Button>
              </div>
              {excludeHerbs.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2" role="list" aria-label={t('ai.generate.mo.excludedListAria')}>
                  {excludeHerbs.map((item) => (
                    <Badge
                      key={item}
                      variant="danger"
                      size="sm"
                      className="flex items-center gap-1 cursor-pointer"
                      role="listitem"
                    >
                      {item}
                      <button
                        onClick={() => removeExcludedIngredient(item)}
                        aria-label={t('ai.generate.mo.removeExcluded', { item })}
                        className="hover:text-error-700 focus:outline-none focus:ring-1 focus:ring-error-400 rounded"
                      >
                        ×
                      </button>
                    </Badge>
                  ))}
                </div>
              )}
            </div>
            <div>
              <label htmlFor="mo-max-cost" className="text-sm text-neutral-600 dark:text-neutral-400 block mb-2">
                {t('ai.generate.mo.maxCost')}
              </label>
              <Input
                id="mo-max-cost"
                type="number"
                value={maxCost ?? ''}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                  setMaxCost(e.target.value === '' ? null : Number(e.target.value));
                }}
                placeholder={t('ai.generate.mo.maxCostPlaceholder')}
                min={0}
                aria-label={t('ai.generate.mo.maxCostAria')}
              />
            </div>
          </div>
        </section>

        {/* ═══ 基础配方（可选：用户指定的药材）═══ */}
        <section aria-labelledby="mo-included-heading">
          <h3
            id="mo-included-heading"
            className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 flex items-center gap-2 mb-4"
          >
            <FlaskConical className="w-4 h-4 text-success-500" />
            {t('ai.generate.mo.includedTitle')}
            <span className="text-xs font-normal text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('ai.generate.mo.includedOptional')}</span>
          </h3>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-3">
            {t('ai.generate.mo.includedDesc')}
          </p>
          <div className="flex gap-2 mb-3">
            <Input
              value={includedInput}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setIncludedInput(e.target.value)}
              placeholder={t('ai.generate.mo.includedPlaceholder')}
              className="flex-1"
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addIncludedIngredient();
                }
              }}
              aria-label={t('ai.generate.mo.includedInputAria')}
            />
            <Button variant="outline" size="sm" onClick={addIncludedIngredient}>
              {t('ai.generate.mo.add')}
            </Button>
          </div>
          {includeHerbs.length > 0 && (
            <div className="flex flex-wrap gap-1.5" role="list" aria-label={t('ai.generate.mo.includedListAria')}>
              {includeHerbs.map((item) => (
                <Badge
                  key={item}
                  variant="success"
                  size="sm"
                  className="flex items-center gap-1 cursor-pointer"
                  role="listitem"
                >
                  <FlaskConical className="w-3 h-3" />
                  {item}
                  <button
                    onClick={() => removeIncludedIngredient(item)}
                    aria-label={`移除配方项: ${item}`}
                    className="hover:text-error-700 focus:outline-none focus:ring-1 focus:ring-error-400 rounded"
                  >
                    ×
                  </button>
                </Badge>
              ))}
            </div>
          )}
        </section>
      </Card>

      {/* ══════════════════════════════
          2. 运行控制区
         ══════════════════════════════ */}
      <Card className="p-6">
        {/* 流式模式开关 */}
        <div className="flex items-center justify-between mb-5 pb-4 border-b border-neutral-100 dark:border-neutral-800">
          <div className="flex items-center gap-2">
            {isStreamingMode ? (
              <Wifi className="w-4 h-4 text-accent-500" aria-hidden="true" />
            ) : (
              <WifiOff className="w-4 h-4 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]" aria-hidden="true" />
            )}
            <span className="text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ai.genetic.realtimeStreaming')}</span>
          </div>
          <Switch
            checked={isStreamingMode}
            onCheckedChange={setIsStreamingMode}
            label={isStreamingMode ? t('ai.generate.mo.streamingOn') : t('ai.generate.mo.streamingOff')}
            disabled={isRunning}
          />
        </div>

        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-4">
          <div className="flex items-center gap-3">
            {!isRunning ? (
              <Button
                icon={<Play className="w-4 h-4" />}
                disabled={!canRun}
                onClick={handleStart}
                aria-label={canRun ? t('ai.generate.mo.startAria') : t('ai.generate.mo.confirmParamsFirst')}
              >
                {t('ai.generate.mo.start')}
              </Button>
            ) : (
              <Button
                variant="danger"
                icon={<Square className="w-4 h-4" />}
                onClick={handleStop}
                aria-label={t('ai.generate.mo.stopAria')}
              >
                {t('ai.generate.mo.stop')}
              </Button>
            )}
            <Button
              variant="outline"
              icon={<RotateCcw className="w-4 h-4" />}
              onClick={handleReset}
              aria-label={t('ai.generate.mo.resetAria')}
            >
              {t('ai.generate.mo.reset')}
            </Button>
          </div>

          <div className="flex items-center gap-3">
            {isRunning && (
              <>
                <Loader2 className="w-4 h-4 text-accent-500 animate-spin" aria-hidden="true" />
                <span className="text-sm font-medium text-accent-600 dark:text-accent-700" role="status">
                  {t('ai.generate.mo.optimizing')}
                </span>
              </>
            )}
            {mutation.isSuccess && result && (
              <Badge variant="success" className="flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                {t('ai.generate.mo.doneBadge', { count: result.candidates.length })}
              </Badge>
            )}
            {(mutation.isError || moError) && (
              <Badge variant="danger" className="flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                {t('ai.generate.mo.runFailedBadge')}
              </Badge>
            )}
          </div>
        </div>

        {/* 错误提示 */}
        {(mutation.isError || moError) && !isRunning && (
          <Alert variant="destructive" className="mb-4">
            <AlertTriangle className="w-4 h-4" aria-hidden="true" />
            <AlertTitle>{t('ai.genetic.runFailed')}</AlertTitle>
            <AlertDescription>
              {(mutation.error as Error)?.message || moError || t('ai.generate.mo.runErrorFallback')}
            </AlertDescription>
          </Alert>
        )}

        {/* 实时日志区域 */}
        <div
          ref={logContainerRef}
          className="bg-neutral-50 dark:bg-neutral-900/50 rounded-lg border border-neutral-200 dark:border-neutral-700 p-3 h-40 overflow-y-auto font-mono text-xs space-y-1"
          role="log"
          aria-label={t('ai.generate.mo.logAria')}
          aria-live="polite"
        >
          {logs.length === 0 ? (
            <div className="text-neutral-400 dark:text-neutral-400 flex items-center gap-2 h-full justify-center">
              <Info className="w-4 h-4" aria-hidden="true" />
              <span>{t('ai.genetic.logsPlaceholder')}</span>
            </div>
          ) : (
            logs.map((log, i) => (
              <div
                key={i}
                className={cn(
                  log.level === 'error'
                    ? 'text-error-500 dark:text-error-600'
                    : log.level === 'warn'
                      ? 'text-warning-500 dark:text-warning-700'
                      : 'text-neutral-600 dark:text-neutral-400',
                )}
              >
                <span className="text-neutral-400 dark:text-neutral-400 mr-2" aria-hidden="true">
                  {log.time}
                </span>
                {log.message}
              </div>
            ))
          )}
        </div>
      </Card>

      {/* ══════════════════════════════
          3. 结果展示区
         ══════════════════════════════ */}
      {(result || (isStreamingMode && liveHistory.length > 0)) && (
        <section aria-labelledby="mo-results-heading" className="space-y-6">
          {/* 统计摘要栏 + 导出 */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 flex-1">
              <StatCard
                icon={<Dna className="w-5 h-5" />}
                label={t('ai.generate.mo.stat.generations')}
                value={`${result?.total_generations ?? liveHistory.length}`}
                color="indigo"
              />
              <StatCard
                icon={<FlaskConical className="w-5 h-5" />}
                label={t('ai.generate.mo.stat.evaluations')}
                value={`${result?.total_evaluations?.toLocaleString() ?? '--'}`}
                color="blue"
              />
              <StatCard
                icon={<TrendingUp className="w-5 h-5" />}
                label={t('ai.generate.mo.stat.duration')}
                value={`${result?.execution_time_ms ?? '--'}`}
                color="green"
              />
              <StatCard
                icon={<GitBranch className="w-5 h-5" />}
                label={t('ai.generate.mo.stat.paretoCount')}
                value={`${result?.pareto_front?.length ?? '--'}`}
                color="purple"
              />
              <StatCard
                icon={<Zap className="w-5 h-5" />}
                label={t('ai.generate.mo.stat.convergence')}
                value={`${result?.convergence_generation ?? '--'}`}
                color="amber"
              />
              <StatCard
                icon={<BarChart3 className="w-5 h-5" />}
                label={t('ai.generate.mo.stat.diversity')}
                value={
                  result
                    ? (isStreamingMode && liveHistory.length > 0
                        ? liveHistory[liveHistory.length - 1].diversity.toFixed(4)
                        : result.history && result.history.length > 0
                          ? result.history[result.history.length - 1].diversity.toFixed(4)
                          : '--')
                    : '--'
                }
                color="teal"
              />
            </div>

            {result && (
              <div className="flex items-center gap-2 flex-shrink-0">
                <Button variant="outline" size="sm" icon={<Download className="w-4 h-4" />} onClick={exportJSON}>
                  {t('ai.generate.mo.exportJson')}
                </Button>
                <Button variant="outline" size="sm" icon={<Download className="w-4 h-4" />} onClick={exportCSV}>
                  {t('ai.generate.mo.exportCsv')}
                </Button>
              </div>
            )}
          </div>

          {/* --- 进化曲线图 --- */}
          <Card className="p-6">
            <h3
              id="mo-results-heading"
              className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 flex items-center gap-2 mb-4"
            >
              <BarChart3 className="w-4 h-4 text-accent-500" />
              进化曲线
            </h3>
            {chartData.length > 0 ? (
              <div className="w-full" style={{ aspectRatio: '16/9' }} role="img" aria-label={t('ai.generate.mo.chart.evolutionAria')}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-slate-200, #E5E7EB)" />
                    <XAxis
                      dataKey="generation"
                      label={{ value: '代数', position: 'insideBottomRight', offset: -5, fontSize: 12 }}
                      tick={{ fontSize: 12 }}
                      stroke="var(--color-slate-400, #9CA3AF)"
                    />
                    <YAxis
                      label={{ value: '适应度', angle: -90, position: 'insideLeft', fontSize: 12 }}
                      tick={{ fontSize: 12 }}
                      stroke="var(--color-slate-400, #9CA3AF)"
                      domain={['dataMin - 0.02', 'dataMax + 0.02']}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--card-bg, #fff)',
                        border: '1px solid var(--border-color, #e5e7eb)',
                        borderRadius: '8px',
                        fontSize: '12px',
                        boxShadow: '0 4px 6px rgba(0,0,0,0.1)',
                      }}
                      formatter={(value: number) => [value.toFixed(4), undefined]}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Line
                      type="monotone"
                      dataKey="best_fitness"
                      name="最佳适应度"
                      stroke="var(--color-green-500, var(--color-primary-400))"
                      strokeWidth={2}
                      dot={false}
                      activeDot={{ r: 4, fill: 'var(--color-green-500, var(--color-primary-400))' }}
                    />
                    <Line
                      type="monotone"
                      dataKey="avg_fitness"
                      name="平均适应度"
                      stroke="var(--color-secondary, #0A84FF)"
                      strokeWidth={1.5}
                      dot={false}
                      strokeDasharray="5 5"
                    />
                    <Line
                      type="monotone"
                      dataKey="min_fitness"
                      name="最低适应度"
                      stroke="var(--color-error, #FF3B30)"
                      strokeWidth={1.5}
                      dot={false}
                      strokeDasharray="3 3"
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="flex items-center justify-center py-12 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]" role="status">
                暂无进化曲线数据
              </div>
            )}

            {/* 多样性曲线 */}
            {chartData.length > 0 && (
              <div className="mt-6 pt-6 border-t border-neutral-100 dark:border-neutral-800">
                <h4 className="text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-3 flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5" />
                  种群多样性变化
                </h4>
                <div style={{ aspectRatio: '16/5' }} role="img" aria-label={t('ai.generate.mo.chart.diversityAria')}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--color-slate-100, #F3F4F6)" />
                      <XAxis dataKey="generation" tick={{ fontSize: 12 }} stroke="var(--color-slate-300, #D1D5DB)" />
                      <YAxis tick={{ fontSize: 12 }} stroke="var(--color-slate-300, #D1D5DB)" domain={[0, 1]} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--card-bg, #fff)',
                          border: '1px solid var(--border-color, #e5e7eb)',
                          borderRadius: '6px',
                          fontSize: '12px',
                        }}
                        formatter={(value: number) => [value.toFixed(4), '多样性']}
                      />
                      <Line
                        type="monotone"
                        dataKey="diversity"
                        name="多样性"
                        stroke="var(--color-primary-500, #10b981)"
                        strokeWidth={1.5}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </Card>

          {/* ★ Pareto 前沿散点图 ★ */}
          {scatterData.length > 0 && (
            <Card className="p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 flex items-center gap-2">
                  <GitBranch className="w-4 h-4 text-accent-500" />
                  Pareto 前沿散点图
                  <Badge variant="primary" size="sm">
                    {scatterData.length} 点
                  </Badge>
                </h3>
                {/* 轴切换按钮 */}
                <div className="flex items-center gap-2">
                  <label className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">X:</label>
                  <Select value={axisX} onChange={(v) => setAxisX(v)} className="w-32" size="sm">
                    {availableAxes.map((a) => (
                      <option key={`x-${a}`} value={a}>
                        {a}
                      </option>
                    ))}
                  </Select>
                  <label className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] ml-2">Y:</label>
                  <Select value={axisY} onChange={(v) => setAxisY(v)} className="w-32" size="sm">
                    {availableAxes.map((a) => (
                      <option key={`y-${a}`} value={a}>
                        {a}
                      </option>
                    ))}
                  </Select>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<ArrowUpDown className="w-3.5 h-3.5" />}
                    onClick={() => {
                      const tmp = axisX;
                      setAxisX(axisY);
                      setAxisY(tmp);
                    }}
                    aria-label={t('ai.generate.mo.chart.swapAxes')}
                  >
                    交换
                  </Button>
                </div>
              </div>

              <div className="w-full" style={{ aspectRatio: '16/9' }} role="img" aria-label={t('ai.generate.mo.chart.paretoScatterAria')}>
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart margin={{ top: 20, right: 30, bottom: 20, left: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis
                      type="number"
                      dataKey={axisX}
                      name={axisX}
                      domain={['auto', 'auto']}
                      label={{ value: axisX, position: 'insideBottomRight', offset: -5 }}
                      tick={{ fontSize: 12 }}
                    />
                    <YAxis
                      type="number"
                      dataKey={axisY}
                      name={axisY}
                      domain={['auto', 'auto']}
                      label={{ value: axisY, angle: -90, position: 'insideLeft' }}
                      tick={{ fontSize: 12 }}
                    />
                    <Tooltip
                      formatter={(value: number, _name: string) => [
                        typeof value === 'number' ? value.toFixed(4) : value,
                        _name,
                      ]}
                      content={({ payload }) => {
                        if (!payload?.length) return null;
                        const d = payload[0].payload;
                        return (
                          <div className="bg-background border rounded-lg shadow-lg p-3 text-sm">
                            <p className="font-semibold mb-1">Pareto Rank-{d.pareto_rank}</p>
                            {Object.entries(d.objective_values || {}).map(([k, v]) => (
                              <p key={k}>
                                <span className="text-muted-foreground">{k}:</span> {Number(v).toFixed(4)}
                              </p>
                            ))}
                            <p className="mt-1 pt-1 border-t text-xs text-muted-foreground">
                              拥挤度: {d.crowding_distance?.toFixed(4)}
                            </p>
                          </div>
                        );
                      }}
                    />
                    <Legend />
                    <Scatter
                      name="Pareto 前沿"
                      data={scatterData}
                      fill="var(--color-primary-500, #10b981)"
                      fillOpacity={0.7}
                      stroke="var(--color-primary-500, #10b981)"
                      strokeWidth={2}
                    >
                      {scatterData.map((entry, index) => (
                        <Cell
                          key={`cell-${index}`}
                          fill={getParetoColor(entry.pareto_rank)}
                          r={3 + entry.crowding_distance * 5}
                          opacity={0.8}
                        />
                      ))}
                    </Scatter>
                  </ScatterChart>
                </ResponsiveContainer>
              </div>

              {/* Pareto 排名图例 */}
              <div className="flex flex-wrap items-center gap-3 mt-3 pt-3 border-t border-neutral-100 dark:border-neutral-800">
                {[1, 2, 3, 4, 5].map((rank) => (
                  <div key={rank} className="flex items-center gap-1.5 text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                    <span className="w-3 h-3 rounded-full" style={{ backgroundColor: getParetoColor(rank) }} />
                    排名 {rank}
                  </div>
                ))}
                <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] ml-2">{t('ai.generate.mo.sizeCrowdingHint')}</span>
              </div>

              {/* ═══ 目标空间热力图 ═══ */}
              {heatmapGrid.length > 0 && (
                <div className="mt-4 pt-4 border-t border-neutral-100 dark:border-neutral-800">
                  <h4 className="text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-2 flex items-center gap-1.5">
                    <Grid3X3 className="w-3.5 h-3.5" />
                    目标空间密度分布 ({axisX} vs {axisY})
                  </h4>
                  <svg
                    viewBox={`0 0 200 120`}
                    className="w-full max-w-xs"
                    role="img"
                    aria-label={`${axisX}-${axisY} 密度热力图`}
                  >
                    {heatmapGrid.flatMap((row) =>
                      row.map((cell, ci) => {
                        const intensity = cell.intensity;
                        let fill = 'var(--color-white, #FFFFFF)';
                        if (intensity > 0) {
                          const r = Math.round(intensity * 239);
                          const g = Math.round(intensity * (1 - intensity) * 68);
                          const b = Math.round((1 - intensity) * 178);
                          fill = `rgb(${r},${g},${b})`;
                        }
                        return (
                          <rect
                            key={`${cell.x}-${ci}`}
                            x={ci * 20}
                            y={cell.x * 12}
                            width={19}
                            height={11}
                            fill={fill}
                            stroke="var(--color-slate-200, #E5E7EB)"
                            strokeWidth={0.5}
                            rx={1}
                          >
                            {cell.count > 0 && <title>{`网格 [${cell.x},${ci}]: ${cell.count} 个方案`}</title>}
                          </rect>
                        );
                      }),
                    )}
                  </svg>
                  <div className="flex items-center justify-between mt-1 text-xs text-muted-foreground">
                    <span>{t('ai.genetic.lowDensity')}</span>
                    <div className="flex items-center gap-0.5">
                      <span className="w-3 h-2 rounded-sm bg-secondary-100" />
                      <span className="w-3 h-2 rounded-sm bg-accent-200" />
                      <span className="w-3 h-2 rounded-sm bg-error-300" />
                    </div>
                    <span>{t('ai.genetic.highDensity')}</span>
                  </div>
                </div>
              )}
            </Card>
          )}

          {/* ═══ 高级可视化区：平行坐标图 + 雷达图 ═══ */}
          {result?.candidates &&
            result.candidates.length > 0 &&
            result.objectives_config &&
            result.objectives_config.length >= 2 && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* 1.1 平行坐标图 */}
                <Card className="p-6">
                  <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 flex items-center gap-2 mb-4">
                    <Crosshair className="w-4 h-4 text-accent-500" aria-hidden="true" />
                    平行坐标图
                    <Badge variant="primary" size="sm">
                      {parallelConfig.displayCandidates.length} 条线
                    </Badge>
                  </h3>
                  {parallelConfig.objectives.length >= 2 ? (
                    <ParallelCoordinatesChart
                      objectives={parallelConfig.objectives}
                      candidates={parallelConfig.displayCandidates}
                      minMax={parallelConfig.minMax}
                      hoveredIdx={parallelHoveredIdx}
                      onHover={setParallelHoveredIdx}
                      onSelectIdx={setSelectedCandidateIdx}
                      selectedIdx={selectedCandidateIdx}
                    />
                  ) : (
                    <div className="flex items-center justify-center py-12 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('ai.genetic.insufficientDims')}</div>
                  )}
                </Card>

                {/* 1.2 雷达图 */}
                <Card className="p-6">
                  <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 flex items-center gap-2 mb-4">
                    <Target className="w-4 h-4 text-accent-500" aria-hidden="true" />
                    候选方案雷达图
                    {selectedCandidate !== null ? (
                      <Badge variant="success" size="sm">
                        方案 #{(selectedCandidateIdx ?? 0) + 1}
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground font-normal">{t('ai.generate.mo.clickCandidateHint')}</span>
                    )}
                  </h3>
                  {radarData.length > 0 ? (
                    <div style={{ aspectRatio: '1/1', maxHeight: '340px' }} role="img" aria-label={t('ai.generate.mo.chart.candidateRadarAria')}>
                      <ResponsiveContainer width="100%" height="100%">
                        <RadarChart data={radarData}>
                          <PolarGrid stroke="var(--color-slate-200, #E5E7EB)" />
                          <PolarAngleAxis dataKey="subject" tick={{ fontSize: 12 }} />
                          <PolarRadiusAxis axisLine={false} tickCount={4} tick={{ fontSize: 10 }} />
                          <Radar
                            name="当前方案"
                            dataKey="score"
                            stroke="var(--color-primary-500, #10b981)"
                            fill="var(--color-primary-500, #10b981)"
                            fillOpacity={0.25}
                            strokeWidth={2}
                          />
                          <Radar
                            name="最优参考"
                            dataKey="maxScore"
                            stroke="var(--color-slate-400, #9CA3AF)"
                            fill="var(--color-slate-400, #9CA3AF)"
                            fillOpacity={0.05}
                            strokeDasharray="4 4"
                            strokeWidth={1}
                          />
                          <Legend wrapperStyle={{ fontSize: '12px' }} />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: 'var(--card-bg, #fff)',
                              border: '1px solid var(--border-color, #e5e7eb)',
                              borderRadius: '8px',
                              fontSize: '12px',
                            }}
                            formatter={(value: number) => [value.toFixed(4), undefined]}
                          />
                        </RadarChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div className="flex items-center justify-center py-16 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] text-sm">
                      请点击左侧候选方案或平行坐标图中的折线
                    </div>
                  )}
                </Card>
              </div>
            )}

          {/* 1.3 权重微调器 */}
          {result?.objectives_config && result.objectives_config.length > 0 && mode !== 'pareto' && (
            <details className="group rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 overflow-hidden">
              <summary className="flex items-center gap-2 cursor-pointer px-5 py-4 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors select-none list-none [&::-webkit-details-marker]:hidden">
                <SlidersHorizontal className="w-4 h-4 text-accent-500 flex-shrink-0" aria-hidden="true" />
                <span className="text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ai.genetic.weightTuning')}</span>
                <span className="ml-auto text-xs text-muted-foreground group-open:rotate-180 transition-transform duration-200">
                  ▼
                </span>
              </summary>
              <div className="px-5 pb-5 space-y-3 border-t border-neutral-100 dark:border-neutral-800 pt-4">
                {currentObjectives.map((obj) => {
                  const currentWeight = adjustedWeights[obj.key] ?? obj.weight;
                  return (
                    <div key={obj.key} className="flex items-center gap-3">
                      <span className="w-24 text-sm truncate text-neutral-600 dark:text-neutral-400">{objectiveName(obj.key)}</span>
                      <Slider
                        value={currentWeight}
                        min={0.01}
                        max={1.0}
                        step={0.01}
                        onChange={(v) => handleWeightChange(obj.key, v)}
                        className="flex-1"
                      />
                      <span className="w-14 text-right text-sm font-mono tabular-nums text-neutral-700 dark:text-neutral-300">
                        {currentWeight.toFixed(2)}
                      </span>
                    </div>
                  );
                })}
                <div className="flex justify-between items-center pt-2 border-t border-neutral-100 dark:border-neutral-800">
                  <span className="text-xs text-muted-foreground">
                    权重总和:{' '}
                    {Object.values(adjustedWeights).length > 0
                      ? Object.values(adjustedWeights)
                          .reduce((a, b) => a + b, 0)
                          .toFixed(2)
                      : currentObjectives.reduce((a, o) => a + o.weight, 0).toFixed(2)}
                  </span>
                  <Button variant="ghost" size="sm" onClick={normalizeWeights}>
                    自动归一化
                  </Button>
                </div>
              </div>
            </details>
          )}

          {/* --- 各目标最优解 --- */}
          {result?.best_by_objective && result.best_by_objective.length > 0 && (
            <div>
              <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2 mb-4">
                <Sparkles className="w-5 h-5 text-accent-500" aria-hidden="true" />
                各目标最优解
              </h3>
              <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-3 gap-4">
                {result.best_by_objective.map((best, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-4 shadow-sm hover:shadow-md transition-all"
                  >
                    <div className="flex items-center justify-between mb-3">
                      <h4 className="font-semibold text-neutral-800 dark:text-neutral-200">{best.objective_name}</h4>
                      <Badge variant="success" className="font-mono">
                        {best.score.toFixed(4)}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {best.ingredients.length > 0 ? (
                        best.ingredients.map((ing) => (
                          <Badge key={ing.id} variant="neutral" className="text-xs">
                            {ing.name_cn}({ing.dosage}g)
                          </Badge>
                        ))
                      ) : (
                        <span className="text-xs text-neutral-400 dark:text-neutral-500">{t('ai.generate.mo.csv.noIngredients')}</span>
                      )}
                    </div>
                    {best.explanation && <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mt-2 line-clamp-2">{best.explanation}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* --- Pareto 候选方案详情 --- */}
          {result && result.candidates.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-accent-500" aria-hidden="true" />
                  Pareto 候选方案
                  <Badge variant="primary" size="sm">
                    {result.candidates.length} 个
                  </Badge>
                </h3>
                <div className="flex items-center gap-1 bg-neutral-100 dark:bg-neutral-800 rounded-lg p-0.5">
                  <button
                    onClick={() => setCandidateView('cards')}
                    className={cn(
                      'px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1',
                      candidateView === 'cards'
                        ? 'bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 shadow-sm'
                        : 'text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] hover:text-neutral-700',
                    )}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" /> 卡片
                  </button>
                  <button
                    onClick={() => setCandidateView('table')}
                    className={cn(
                      'px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1',
                      candidateView === 'table'
                        ? 'bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 shadow-sm'
                        : 'text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] hover:text-neutral-700',
                    )}
                  >
                    <TableIcon className="w-3.5 h-3.5" /> 表格
                  </button>
                </div>
              </div>

              {candidateView === 'cards' ? (
                /* 视图1：卡片列表 */
                <ul className="space-y-4" role="list" aria-label={t('ai.generate.mo.paretoListAria')}>
                  {sortedCandidates.map((cand, idx) => (
                    <li key={idx}>
                      <MOCandidateCard
                        candidate={cand}
                        rank={idx + 1}
                        objectivesConfig={result.objectives_config ?? []}
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                /* 视图2：对比表格 */
                <div className="overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-700">
                  <table className="w-full text-sm" role="table">
                    <thead>
                      <tr className="bg-neutral-50 dark:bg-neutral-800/80">
                        <th className="px-3 py-3 text-left text-xs font-semibold text-neutral-500 dark:text-neutral-400 w-12">
                          #
                        </th>
                        <th className="px-3 py-3 text-left text-xs font-semibold text-neutral-500 dark:text-neutral-400 w-16">
                          排名
                        </th>
                        {(result.objectives_config ?? []).map((obj) => (
                          <th
                            key={obj.key}
                            className="px-3 py-3 text-left text-xs font-semibold text-neutral-500 dark:text-neutral-400 cursor-pointer hover:text-accent-600 select-none"
                            onClick={() => handleSort(obj.key)}
                          >
                            <span className="inline-flex items-center gap-1">
                              {objectiveName(obj.key)}
                              {sortKey === obj.key && (sortDir === 'asc' ? '↑' : '↓')}
                            </span>
                          </th>
                        ))}
                        <th
                          className="px-3 py-3 text-left text-xs font-semibold text-neutral-500 dark:text-neutral-400 cursor-pointer hover:text-accent-600 select-none"
                          onClick={() => handleSort('overall_fitness')}
                        >
                          <span className="inline-flex items-center gap-1">
                            适应度
                            {sortKey === 'overall_fitness' && (sortDir === 'asc' ? '↑' : '↓')}
                          </span>
                        </th>
                        <th className="px-3 py-3 text-left text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                          药材组成
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                      {sortedCandidates.map((cand, idx) => (
                        <tr key={idx} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/30 transition-colors">
                          <td className="px-3 py-3 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{idx + 1}</td>
                          <td className="px-3 py-3">
                            <Badge
                              variant={
                                cand.pareto_rank === 1 ? 'success' : cand.pareto_rank === 2 ? 'warning' : 'neutral'
                              }
                              size="sm"
                            >
                              R{cand.pareto_rank}
                            </Badge>
                          </td>
                          {(result.objectives_config ?? []).map((obj) => {
                            const val = cand.objective_scores[obj.key];
                            const isBest =
                              Math.max(...result.candidates.map((c) => c.objective_scores[obj.key] || 0)) === val;
                            return (
                              <td
                                key={obj.key}
                                className={cn('px-3 py-3 font-mono text-xs', isBest && 'font-bold text-primary')}
                              >
                                {val?.toFixed(4)}
                              </td>
                            );
                          })}
                          <td className="px-3 py-3 font-mono text-xs">
                            {(Number.isFinite(cand.overall_fitness) ? cand.overall_fitness : 0).toFixed(6)}
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex flex-wrap gap-1">
                              {cand.ingredients.length > 0 ? (
                                cand.ingredients.map((ing) => (
                                  <Badge key={ing.id} variant="neutral" className="text-xs">
                                    {ing.name_cn}({ing.dosage}g)
                                  </Badge>
                                ))
                              ) : (
                                <span className="text-xs text-neutral-400 dark:text-neutral-500">{t('ai.generate.mo.csv.noIngredients')}</span>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

        </section>
      )}
      {/* ═══ 任务3: 历史记录折叠面板 ═══ */}
      <details className="group mt-6 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 overflow-hidden">
        <summary className="flex items-center justify-between cursor-pointer px-5 py-4 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors select-none list-none [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-2">
            <History className="w-4 h-4 text-accent-500" aria-hidden="true" />
            <span className="text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ai.genetic.runHistory')}</span>
          </span>
          <div className="flex items-center gap-2">
            <Badge variant="neutral" size="sm">
              {historyRecords.length}
            </Badge>
            <span className="text-xs text-muted-foreground group-open:rotate-180 transition-transform duration-200">
              ▼
            </span>
          </div>
        </summary>
        <div className="px-5 pb-5 border-t border-neutral-100 dark:border-neutral-800 pt-3">
          {historyLoading ? (
            <Skeleton className="h-40 w-full mt-1" />
          ) : historyRecords.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground text-sm">{t('ai.genetic.noRunRecords')}</div>
          ) : (
            <div className="space-y-2">
              {historyRecords.map((record) => (
                <Card
                  key={record.run_id}
                  className="p-3 cursor-pointer hover:border-primary transition-colors"
                  onClick={() => loadRunDetail(record.run_id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      loadRunDetail(record.run_id);
                    }
                  }}
                  aria-label={t('ai.generate.mo.loadHistoryRun', { preset: record.preset_name || record.mode || t('ai.generate.mo.preset_custom') })}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <Badge variant={record.algorithm_type === 'nsga2' ? 'primary' : 'neutral'} size="sm">
                        {record.algorithm_type === 'nsga2' ? 'NSGA-II' : 'GA'}
                      </Badge>
                      <span className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
                        {record.preset_name || record.mode || '自定义'}
                      </span>
                      <span className="text-xs text-muted-foreground truncate max-w-[160px]">
                        {record.target_effects?.join(', ') || '-'}
                      </span>
                    </div>
                    <div className="flex items-center gap-4 text-xs text-muted-foreground flex-shrink-0">
                      <span>适应度: {(Number.isFinite(record.best_fitness) ? record.best_fitness : 0).toFixed(4)}</span>
                      <span>{(Number.isFinite(record.execution_time_ms) ? record.execution_time_ms : 0).toFixed(0)}ms</span>
                      <span>{new Date(record.created_at).toLocaleDateString('zh-CN')}</span>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      </details>
    </div>
  );
}

export default MultiObjectivePanel;
