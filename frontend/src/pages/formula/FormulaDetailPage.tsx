/**
 * 配方详情页 - Phase 5 深度增强版（Tab 重构）
 * 配方信息、AI分析、评论区、导出、版本历史、审核、活动时间线、成分可视化
 * 新增: 5个Tab布局、内联编辑、版本对比/回滚、相关推荐、增强删除确认
 */
import React, { useMemo, useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Edit3,
  Send,
  CheckCircle2,
  XCircle,
  History,
  Shield,
  Activity,
  Leaf,
  MessageSquare,
  Download,
  Trash2,
  Copy,
  Star,
  Zap,
  GitCompare,
  Clock,
  BarChart3,
  Share2,
  Save,
  X,
  RefreshCw,
  Package,
  ListOrdered,
  GitBranch,
  Sparkles,
  FlaskConical,
  Thermometer,
  Wrench,
  AlertOctagon,
  TestTubes,
  Plus,
  FileText,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useFormula, useFormulaVersions, useSubmitFormula, useReviewFormula } from '@/hooks/useQueries';
import { useAuthStore } from '@/stores/auth';
import { StatusBadge, Skeleton, EmptyState } from '@/components/ui/Common';
import {
  Button,
  Badge,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
  Textarea,
  useToast,
  Modal,
  Input,
  Checkbox,
  Alert,
} from '@/components/ui';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/Tabs';
import { commentApi, type Comment } from '@/api/comment';
import { aiApi } from '@/api/ai';
// 批次C 类型收紧：从 api/formula.ts 引入各分析/优化结果 interface，替换低级联 useState<any>。
// 这些类型与后端响应真实对齐（NutritionLabelResult/MILPSolution 等），仅补充静态类型，不改变运行时行为。
import { calculateNutritionLabel, type NutritionLabelResult, type MILPSolution } from '@/api/formula';
import type {
  FormulaSynergyResult,
  FormulaStabilityResult,
  FormulaTasteResult,
  FormulaCompatibilityResult,
  FormulaSafetyResult,
} from '@/api/formula';
import type { FormulaCreatePayload, EffectPredictionResponse } from '@/types/formula';
import { experimentApi } from '@/api/experiment';
import { ingredientApi, type FoodHomologyItem } from '@/api/ingredient';
import { databaseApi } from '@/api/database';
import type { BioactivePeptide } from '@/types';
import { validateFormulaName } from '@/utils/formulaValidator';
import { cn } from '@/lib/utils';
import { logger } from '@/utils/safeLogger';
// P49 类型收紧：catch(error:unknown) 统一用 getErrorMessage 提取信息
import { getErrorMessage } from '@/core/errorUtils';
import { ActivityTimeline, generateMockTimeline } from './components/ActivityTimeline';
import { CommentItem } from './components/CommentItem';
import { CompositionChart } from './components/CompositionChart';
import { NutritionLabel, NutritionNRVChart, NutritionClaimBadges } from '@/components/nutrition';
import { FormulaCompare } from './components/FormulaCompare';
import { VersionDiffViewer } from './components/VersionDiffViewer';
import { ShareFormula } from './components/ShareFormula';
import { usePermission, FormulaPermission } from '@/utils/permissions';
import { FormulaDetailSkeleton } from './components/FormulaDetailSkeleton';
import { ReportExportPanel } from '@/components/report/ReportExportPanel';
import { renderSynergyResult, renderStabilityResult, renderTasteResult, renderEffectResult, renderCompatResult, renderSafetyResult, ComplianceCheckSection, ExplainabilityReportSection, AnalysisCard } from './FormulaDetailSubComponents'

// 批次D 类型收紧：内联编辑态 interface（#2 editedData / #3 editedSteps）。
// 字段严格对齐 FormulaCreatePayload（types/formula.ts）与 EDITABLE_FIELDS 实际使用的键，
// 不凭空编造后端字段。
// 注意：EDITABLE_FIELDS 编辑态用驼峰 targetEffects 承载（见 startEditing），payload 为
// snake_case target_effects；二者通过 getChangedFields 的索引签名桥接，故此处保留 targetEffects 键。
interface FormulaEditData {
  name?: string;
  description?: string;
  targetEffects?: string[];
  category?: string;
  tags?: string[];
  notes?: string;
  dosage?: string;
  processing_method?: string;
  storage_conditions?: string;
  /** 编辑态用 string 承载 number input，保存时经 normalizeShelfLife 归一化为 number|null */
  shelf_life?: string | number;
  /** 允许 getChangedFields/isFieldChanged 的动态键访问（值统一 unknown，去掉 any） */
  [key: string]: unknown;
}

// 制作步骤编辑态（#3 editedSteps）：对齐 FormulaCreatePayload.process_steps 结构（snake_case），
// 并保留只读解析路径 processSteps 可能产生的可选字段 notes 与宽松 temperature/duration，
// 使 displaySteps = editedSteps ?? processSteps 双分支结构兼容、且 addStep 仅需 { step_number, description }。
interface EditableProcessStep {
  step_number: number;
  description: string;
  temperature?: { min?: number; max?: number; unit?: string };
  duration?: { value?: number; unit?: string };
  equipment?: string;
  notes?: string;
}

// ─── D2 来源界中文标签（与肽库 PeptidesTab 保持一致）───
const KINGDOM_LABEL: Record<string, string> = {
  ANIMALIA: '动物界',
  PLANTAE: '植物界',
  FUNGI: '真菌界',
  BACTERIA: '细菌域',
  VIRUS: '病毒',
};

// 机理证据等级三档中文标签（诚实标注，不把 FUNCTION_ONLY 说成「机理已解析」）。
const MECH_EVIDENCE_LABEL: Record<string, string> = {
  LIT_MECHANISM: '机理已记载',
  FUNCTION_ONLY: '仅确认功能',
  UNKNOWN: '未记录',
};

/** composition.peptides 单项结构（GenerateTab 保存路径：{name, sequence}[]） */
interface CompositionPeptide {
  name: string;
  sequence: string;
}

export default function FormulaDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const user = useAuthStore((s) => s.user);
  const { has } = usePermission();
  const formulaId = Number(id);

  // ── 所有 Hooks 必须放在这里（在 early return 之前）──

  // 收藏功能 (localStorage) - 必须在 hooks 区域
  const [isFavorite, setIsFavorite] = useState(false);
  const FAV_KEY = 'rmfood_formula_favorites';

  // 复制配方相关
  const [copyLoading, setCopyLoading] = useState(false);

  // AI 分析相关
  const [aiAnalyzing, setAiAnalyzing] = useState(false);

  // 评论相关
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState<number | null>(null);
  const [expandedReplies, setExpandedReplies] = useState<Set<number>>(new Set());

  // 审核相关
  const [reviewNotes, setReviewNotes] = useState('');
  const [reviewAction, setReviewAction] = useState<'approve' | 'reject' | null>(null);

  // 详情页标签
  const [showCompare, setShowCompare] = useState(false);
  const [compareId, setCompareId] = useState<number | null>(null);
  const [showShare, setShowShare] = useState(false);

  // 版本对比
  const [showVersionDiff, setShowVersionDiff] = useState(false);

  // 营养标签数据
  const [nutritionLabelData, setNutritionLabelData] = useState<NutritionLabelResult | null>(null);
  const [nutritionLoading, setNutritionLoading] = useState(false);
  const [diffLeftVersion, setDiffLeftVersion] = useState<{
    id: number;
    version: string;
    snapshot: Record<string, unknown>;
    created_at: string;
    change_summary?: string;
  } | null>(null);
  const [diffRightVersion, setDiffRightVersion] = useState<{
    id: number;
    version: string;
    snapshot: Record<string, unknown>;
    created_at: string;
    change_summary?: string;
  } | null>(null);
  const [selectingDiffSide, setSelectingDiffSide] = useState<'left' | 'right' | null>(null);

  // 内联编辑状态（Tab 1: 基本信息）
  const [isEditing, setIsEditing] = useState(false);
  const [editedData, setEditedData] = useState<FormulaEditData>({});
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  // 制作步骤编辑态（#3）：null = 未进入编辑/不改动；数组 = 编辑中的完整步骤列表。
  const [editedSteps, setEditedSteps] = useState<EditableProcessStep[] | null>(null);

  // 删除确认状态
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);
  const [deleteInputValue, setDeleteInputValue] = useState('');

  // 推荐数据（Tab 5）
  const [recommendations, setRecommendations] = useState<
    {
      id: string;
      name: string;
      score: number;
      ingredients: { name: string; dosage: string }[];
      effects: string[];
    }[]
  >([]);
  const [loadingRecommendations, setLoadingRecommendations] = useState(false);

  // ── 深度分析状态 ──
  const [analysisSynergy, setAnalysisSynergy] = useState<FormulaSynergyResult | null>(null);
  const [analysisStability, setAnalysisStability] = useState<FormulaStabilityResult | null>(null);
  const [analysisTaste, setAnalysisTaste] = useState<FormulaTasteResult | null>(null);
  const [analysisEffect, setAnalysisEffect] = useState<EffectPredictionResponse | null>(null);
  const [analysisCompat, setAnalysisCompat] = useState<FormulaCompatibilityResult | null>(null);
  const [analysisSafety, setAnalysisSafety] = useState<FormulaSafetyResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [optimizationResult, setOptimizationResult] = useState<MILPSolution | null>(null);
  // LP 配比优化的用户约束：总剂量(g，默认100) + 可选成本上限(元，空=不限制)。
  // 后端 /optimize/lp 端点本就支持这两参数(formulas.py:814-815)，前端此前硬编码 100、不传 max_cost，
  // 导致用户无法按自身剂量/预算约束重优化。改为受控输入，把真实约束传给后端。
  const [lpDosage, setLpDosage] = useState('100');
  const [lpMaxCost, setLpMaxCost] = useState('');
  const [isExporting, setIsExporting] = useState(false);

  // Tab 懒加载控制
  const [activeTab, setActiveTab] = useState('basic');
  const renderedTabs = useRef(new Set(['basic', 'nutrition']));

  // 成分展开/折叠状态（Tab 2）
  const [expandedIngredients, setExpandedIngredients] = useState<Set<string>>(new Set());

  // QueryClient
  const qc = useQueryClient();

  // Toast hook
  const { addToast } = useToast();

  // 数据获取
  const { data: formula, isLoading } = useFormula(formulaId);
  // 加载营养标签数据
  useEffect(() => {
    const fetchNutrition = async () => {
      if (!formulaId || isNaN(formulaId)) return;
      setNutritionLoading(true);
      try {
        const result = await calculateNutritionLabel(formulaId, { serving_size_g: 100 });
        setNutritionLabelData(result);
      } catch (e) {
        logger.error('Failed to load nutrition label', e);
      } finally {
        setNutritionLoading(false);
      }
    };
    fetchNutrition();
  }, [formulaId]);
  const { data: versions } = useFormulaVersions(formulaId);
  // 关联实验列表
  const { data: experimentsData } = useQuery({
    queryKey: ['experiments', 'formula', formulaId],
    queryFn: () => experimentApi.list({ formula_id: formulaId, page_size: 10 }),
    enabled: !!formulaId,
    staleTime: 5 * 60_000,
  });
  const experiments = experimentsData?.items ?? [];
  const { data: commentsData, isLoading: commentsLoading } = useQuery({
    queryKey: ['comments', 'formula', formulaId],
    queryFn: () => commentApi.list({ formula_id: formulaId, page: 1, page_size: 50 }),
    enabled: !!formulaId,
  });

  // Mutations
  const submitMut = useSubmitFormula();
  const reviewMut = useReviewFormula();
  const createCommentMut = useMutation({
    mutationFn: (data: { content: string; parent_id?: number }) =>
      commentApi.create({ formula_id: formulaId, ...data }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['comments', 'formula', formulaId] });
      setCommentText('');
      setReplyTo(null);
    },
  });
  const deleteCommentMut = useMutation({
    mutationFn: (id: number) => commentApi.delete(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['comments', 'formula', formulaId] }),
  });

  // ── 解析安全检查结果（#4 修复）──
  // 真实结构（GenerateTab 保存路径）= { warnings: string[], contraindications: string[], summary: string }。
  // 旧实现读 sc.items/sc.checks，与真实结构不符导致 warnings/contraindications 恒空（bug 根因）。
  // 现按真实结构读，并兼容旧版 passed/is_passed 标志；items 由 warnings+contraindications 组装。
  const safetyParsed = useMemo((): {
    passed: unknown;
    summary: string;
    warnings: string[];
    contraindications: string[];
    items: { name: string; status: string; detail: string }[];
  } | null => {
    if (!formula?.safety_check || typeof formula.safety_check !== 'object') return null;
    const sc = formula.safety_check as Record<string, unknown>;
    const toStringList = (v: unknown): string[] =>
      Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0) : [];
    const warnings = toStringList(sc.warnings);
    const contraindications = toStringList(sc.contraindications);
    // 兼容可能的旧结构 items/checks（若后端某版本曾返回），否则从 warnings+contraindications 组装
    const legacyItems = Array.isArray(sc.items) || Array.isArray(sc.checks)
      ? ((sc.items ?? sc.checks) as Record<string, unknown>[]).map((item: Record<string, unknown>) => ({
          name: (item.name ?? item.check ?? '') as string,
          status: (item.status ?? item.result ?? '') as string,
          detail: (item.detail ?? item.message ?? '') as string,
        }))
      : [];
    const items = legacyItems.length > 0
      ? legacyItems
      : [
          ...contraindications.map((c) => ({ name: c, status: '禁忌', detail: '禁忌事项' })),
          ...warnings.map((w) => ({ name: w, status: '警示', detail: '警示事项' })),
        ];
    return {
      passed: sc.passed ?? sc.is_passed ?? null,
      summary: (sc.summary ?? '') as string,
      warnings,
      contraindications,
      items,
    };
  }, [formula?.safety_check]);

  // ── 解析方解与机理（#4）：来自保存时落库的 ai_recommendations.mechanism（后端 L4 现成机理，真实非现编）──
  // 老配方保存时未存 mechanism → 返回 null，方解区块诚实降级（只显示成分性味/功效 + synergy score）。
  // eslint-disable-next-line react-hooks/preserve-manual-memoization
  const mechanismParsed = useMemo(() => {
    if (!formula?.ai_recommendations || typeof formula.ai_recommendations !== 'object') return null;
    const ar = formula.ai_recommendations as Record<string, unknown>;
    const mech = (ar.mechanism && typeof ar.mechanism === 'object' ? ar.mechanism : null) as Record<string, unknown> | null;
    const expl = (ar.explanation && typeof ar.explanation === 'object' ? ar.explanation : null) as Record<string, unknown> | null;
    if (!mech && !expl) return null;
    const mechanisms = mech && Array.isArray(mech.mechanisms) ? mech.mechanisms : [];
    const str = (v: unknown): string => (typeof v === 'string' && v.trim() ? v : '');
    return {
      // ① 后端 L4 现成机理（主叙述 + 配伍协同 + 逐药材网络药理）
      explanation: mech ? str(mech.explanation) : '',
      constitution: mech ? str(mech.constitution) : '',
      synergy: mech ? str(mech.synergy) : '',
      mechanisms: mechanisms as Array<{
        herb?: string; effects?: string; compounds?: string[];
        targets?: string[]; diseases?: string[]; note?: string;
      }>,
      mechDegraded: mech ? mech.degraded === true : false,
      disclaimer: mech ? str(mech.disclaimer) : '',
      // ② 后端结构化方解（explanation 字段）
      hasExplanation: !!expl,
      structureAnalysis: expl ? str(expl.structure_analysis) : '',
      mechanismExplanation: expl ? str(expl.mechanism_explanation) : '',
      synergisticAnalysis: expl ? str(expl.synergistic_analysis) : '',
      suitablePopulation: expl ? str(expl.suitable_population) : '',
      explContraindications: expl ? str(expl.contraindications) : '',
      usageInstructions: expl ? str(expl.usage_instructions) : '',
      monitoringSuggestions: expl ? str(expl.monitoring_suggestions) : '',
    };
  }, [formula?.ai_recommendations]);

  // ── 解析协同分析结果 ──
  // eslint-disable-next-line react-hooks/preserve-manual-memoization
  const synergyParsed = useMemo(() => {
    if (!formula?.synergy_analysis || typeof formula.synergy_analysis !== 'object') return null;
    const sa = formula.synergy_analysis as Record<string, unknown>;
    return {
      score: (sa.score ?? sa.overall_score ?? null) as number | null,
      summary: (sa.summary ?? '') as string,
      synergyPairs: Array.isArray(sa.synergy_pairs) ? sa.synergy_pairs : [],
      antagonismWarnings: Array.isArray(sa.antagonism_warnings) ? sa.antagonism_warnings : [],
      sharedPathways: Array.isArray(sa.shared_pathways) ? sa.shared_pathways : [],
    };
  }, [formula?.synergy_analysis]);

  // ── 解析 AI 生成时的循证溯源快照（#2：保存时落库的 GA 多目标评分 + RAG 引用）──
  // 这是"当初为何这样配"的真实快照（非详情页重算）。仅在有数据时展示，缺字段诚实留空。
  // eslint-disable-next-line react-hooks/preserve-manual-memoization
  const aiRecParsed = useMemo(() => {
    if (!formula?.ai_recommendations || typeof formula.ai_recommendations !== 'object') return null;
    const ar = formula.ai_recommendations as Record<string, unknown>;
    const scores = (ar.scores && typeof ar.scores === 'object' ? ar.scores : {}) as Record<string, unknown>;
    const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    const hasScores = ['efficacy', 'cost', 'taste', 'stability', 'overall', 'synergy'].some((k) => num(scores[k]) !== null);
    const rag = (ar.rag_evidence && typeof ar.rag_evidence === 'object' ? ar.rag_evidence : null) as Record<string, unknown> | null;
    if (!hasScores && !rag && !ar.generated_by) return null;
    return {
      hasScores,
      scores: {
        efficacy: num(scores.efficacy),
        cost: num(scores.cost),
        taste: num(scores.taste),
        stability: num(scores.stability),
        overall: num(scores.overall),
        synergy: num(scores.synergy),
      },
      rag,
      generatedBy: (ar.generated_by ?? null) as string | null,
      generatedAt: (ar.generated_at ?? null) as string | null,
    };
  }, [formula?.ai_recommendations]);

  // ── 解析"辨证与目标"（选A）：保存时落库的 ai_recommendations.constitution / objective_indicators ──
  // 老配方未存这些字段 → 返回 null，辨证区块诚实降级（只显示 target_effects，体质/指标"未记录"不伪造）。
  // eslint-disable-next-line react-hooks/preserve-manual-memoization
  const syndromeParsed = useMemo(() => {
    if (!formula?.ai_recommendations || typeof formula.ai_recommendations !== 'object') return null;
    const ar = formula.ai_recommendations as Record<string, unknown>;
    const str = (v: unknown): string => (typeof v === 'string' && v.trim() ? v : '');
    const constitution = str(ar.constitution);
    const rawIndicators = Array.isArray(ar.objective_indicators) ? ar.objective_indicators : [];
    const indicators = rawIndicators
      .map((it) => {
        const obj = (it && typeof it === 'object' ? it : {}) as Record<string, unknown>;
        return { name: str(obj.name), value: str(obj.value) };
      })
      .filter((it) => it.name || it.value);
    if (!constitution && indicators.length === 0) return null;
    return { constitution, indicators };
  }, [formula?.ai_recommendations]);

  // ── 解析「辨证推理链」（C1 辨证推理透明化）：保存时落库的 ai_recommendations.syndrome_reasoning ──
  // 后端 SyndromeInductionEngine 由体质/症状/指标归纳的「体质→证型→治法→经典方骨架」推理链。
  // 诚实红线：只透传后端已算出的真值；老配方/降级路径未存此字段 → 返回 null，区块诚实降级不渲染，
  // 绝不编造证型/治法/骨架/出处/偏置药材。
  // eslint-disable-next-line react-hooks/preserve-manual-memoization
  const syndromeReasoningParsed = useMemo(() => {
    if (!formula?.ai_recommendations || typeof formula.ai_recommendations !== 'object') return null;
    const ar = formula.ai_recommendations as Record<string, unknown>;
    const sr = ar.syndrome_reasoning;
    if (!sr || typeof sr !== 'object' || Array.isArray(sr)) return null;
    const rec = sr as Record<string, unknown>;
    const str = (v: unknown): string => (typeof v === 'string' && v.trim() ? v : '');
    const strArr = (v: unknown): string[] =>
      Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : [];
    const primarySyndrome = str(rec.primary_syndrome);
    const treatmentMethods = strArr(rec.treatment_methods);
    const skeletonName = str(rec.skeleton_name);
    const skeletonSource = str(rec.skeleton_source);
    const biasHerbs = strArr(rec.bias_herbs);
    const hasAny =
      primarySyndrome ||
      treatmentMethods.length > 0 ||
      skeletonName ||
      skeletonSource ||
      biasHerbs.length > 0;
    if (!hasAny) return null;
    return { primarySyndrome, treatmentMethods, skeletonName, skeletonSource, biasHerbs };
  }, [formula?.ai_recommendations]);

  // ── 解析成分列表（从 formula.ingredients API 响应）──
  // eslint-disable-next-line react-hooks/preserve-manual-memoization
  const ingredientList = useMemo(() => {
    if (!formula?.ingredients || !Array.isArray(formula.ingredients)) return [];
    return formula.ingredients.map((ing) => {
      // task-36：详情响应已展开关联表剂量/百分比/角色（amount/unit/percentage/role）
      const hasDosage = ing.amount != null;
      const dosage = hasDosage ? `${ing.amount}${ing.unit || 'g'}` : (ing.properties?.dosage || '-');
      return {
        name: ing.name || '-',
        category: ing.category || '-',
        is_food_homology: ing.is_food_homology === true,
        source: ing.source || '-',
        dosage,
        percentage: typeof ing.percentage === 'number' ? ing.percentage : undefined,
        role: ing.role || undefined,
      };
    });
  }, [formula?.ingredients]);

  // ── 成分机理数据（食药同源 + 药材库联动）──
  // #1 配方成分→机理联动：展开行四格接真实库数据，无匹配/无字段诚实显示"未记录"。
  // 机理数据来源仅两个已确认端点：
  //   - /ingredients/food-homology → FoodHomologyItem(name/property/category/effect)
  //   - /ingredients?search=名 → HerbListItem(nameCn/description(=effects))
  // 后端 TCMHerb 无独立 chemistry/pharmacology/precaution 列，故"化学成分/注意事项"无真实来源→恒"未记录"（不编造）。
  interface IngredientMechanism {
    property?: string;   // 性味（food-homology.property）
    pharmacology?: string; // 药理作用/功效（food-homology.effect 或 herbs.description）
    chemistry?: string;  // 化学成分（后端无此字段，恒 undefined→"未记录"）
    precaution?: string; // 注意事项（后端无此字段，恒 undefined→"未记录"）
  }
  const [mechanismMap, setMechanismMap] = useState<Map<string, IngredientMechanism>>(new Map());
  const [mechanismLoading, setMechanismLoading] = useState(false);

  // 加载机理数据：食药同源全表一次 + 按成分名按需补查药材库，结果缓存到 map。
  const loadMechanisms = useCallback(async (names: string[]) => {
    if (names.length === 0) return;
    setMechanismLoading(true);
    const next = new Map<string, IngredientMechanism>();
    try {
      // 1) 食药同源全表（中文名键）
      const fhRes = await ingredientApi.getFoodHomology();
      const fhList: FoodHomologyItem[] = Array.isArray(fhRes?.data) ? fhRes.data : [];
      const fhByName = new Map<string, FoodHomologyItem>();
      for (const it of fhList) {
        if (it && typeof it.name === 'string') fhByName.set(it.name, it);
      }
      const findFh = (n: string): FoodHomologyItem | undefined =>
        fhByName.get(n) ?? fhList.find((it) => typeof it.name === 'string' && (it.name.includes(n) || n.includes(it.name)));
      const needHerb: string[] = [];
      for (const n of names) {
        const fh = findFh(n);
        if (fh) {
          next.set(n, { property: fh.property, pharmacology: fh.effect });
        } else {
          needHerb.push(n);
        }
      }
      // 2) 未命中食药同源的成分，按需查药材库（description=effects 作药理作用兜底）
      await Promise.all(needHerb.map(async (n) => {
        try {
          const res = await ingredientApi.getIngredients({ search: n, page_size: 5 });
          // 仅读取 nameCn/description 两个字段（/ingredients?search= 返回的药材项）
          const payload = res.data as { success: boolean; data: { items: { nameCn?: string; description?: string }[]; total: number } } | undefined;
          const items = payload?.data?.items;
          if (!Array.isArray(items) || items.length === 0) return;
          const hit = items.find((it) =>
            it?.nameCn === n || it?.nameCn?.includes(n) || n.includes(it?.nameCn ?? '')
          ) ?? items[0];
          if (hit?.description) {
            next.set(n, { pharmacology: String(hit.description) });
          }
        } catch (e) {
          logger.error(`Failed to load herb mechanism for ${n}`, e);
        }
      }));
      setMechanismMap(next);
    } catch (e) {
      logger.error('Failed to load food-homology mechanisms', e);
    } finally {
      setMechanismLoading(false);
    }
  }, []);

  // ingredientList 变化时拉一次机理数据（组件加载/配方加载后）
  useEffect(() => {
    if (ingredientList.length === 0) return;
    const names = ingredientList.map((i) => i.name).filter((n) => n && n !== '-');
    loadMechanisms(names);
  }, [ingredientList, loadMechanisms]);

  const getMechanism = (name: string): IngredientMechanism | undefined => mechanismMap.get(name);

  // ── #4 导出降级：组装研发报告 Markdown 并复制到剪贴板（零后端依赖、零 LLM 现编）──
  // 仅汇总已持久化的真值：成分表 / 方解机理(mechanism+explanation) / 适配禁忌(safety_check) / synergy。
  const copyResearchReport = useCallback(async () => {
    if (!formula) return;
    const name = formula.name || `配方 #${formulaId}`;
    const lines: string[] = [];
    lines.push(`# ${name} — 研发报告`);
    if (formula.description) lines.push('', formula.description);

    lines.push('', '## 一、配方组成');
    if (ingredientList.length === 0) {
      lines.push('（无成分数据）');
    } else {
      lines.push('| # | 成分 | 用量 | 占比(%) | 角色 | 性味 | 功效 |');
      lines.push('|---|------|------|---------|------|------|------|');
      ingredientList.forEach((ing, i) => {
        const mech = getMechanism(ing.name);
        lines.push(
          `| ${i + 1} | ${ing.name} | ${ing.dosage || '-'} | ${ing.percentage != null ? ing.percentage : '-'} | ${ing.role || '-'} | ${mech?.property || '未记录'} | ${mech?.pharmacology || '未记录'} |`,
        );
      });
    }

    lines.push('', '## 二、方解与机理');
    if (mechanismParsed) {
      if (mechanismParsed.explanation) lines.push('', '### 方解主叙述', mechanismParsed.explanation);
      if (mechanismParsed.constitution) lines.push('', `- 体质辨识：${mechanismParsed.constitution}`);
      if (mechanismParsed.synergy) lines.push(`- 配伍协同：${mechanismParsed.synergy}`);
      if (mechanismParsed.hasExplanation) {
        lines.push('', '### 结构化方解');
        if (mechanismParsed.structureAnalysis) lines.push(`- 结构分析：${mechanismParsed.structureAnalysis}`);
        if (mechanismParsed.mechanismExplanation) lines.push(`- 机理阐释：${mechanismParsed.mechanismExplanation}`);
        if (mechanismParsed.synergisticAnalysis) lines.push(`- 配伍协同：${mechanismParsed.synergisticAnalysis}`);
        if (mechanismParsed.usageInstructions) lines.push(`- 用法：${mechanismParsed.usageInstructions}`);
        if (mechanismParsed.monitoringSuggestions) lines.push(`- 监测建议：${mechanismParsed.monitoringSuggestions}`);
      }
      if (mechanismParsed.mechanisms.length > 0) {
        lines.push('', '### 逐药材成分→靶点（网络药理）');
        lines.push('| 药材 | 功效 | 化学成分 | 靶点 | 相关疾病 |');
        lines.push('|------|------|----------|------|----------|');
        mechanismParsed.mechanisms.forEach((m) => {
          lines.push(
            `| ${m.herb || '未记录'} | ${m.effects || '未记录'} | ${m.compounds?.length ? m.compounds.join('、') : '未记录'} | ${m.targets?.length ? m.targets.join('、') : '未记录'} | ${m.diseases?.length ? m.diseases.join('、') : '未记录'} |`,
          );
        });
      }
    } else {
      lines.push('（该配方保存时未包含机理阐释数据）');
    }
    if (synergyParsed?.score != null) lines.push('', `协同评分：${synergyParsed.score}`);

    lines.push('', '## 三、适配与禁忌');
    const contras = safetyParsed?.contraindications ?? [];
    const warns = safetyParsed?.warnings ?? [];
    lines.push('', '### 禁忌');
    lines.push(...(contras.length ? contras.map((c) => `- ${c}`) : ['- 未记录']));
    lines.push('', '### 警示');
    lines.push(...(warns.length ? warns.map((w) => `- ${w}`) : ['- 未记录']));
    if (mechanismParsed?.suitablePopulation) lines.push('', `适配人群：${mechanismParsed.suitablePopulation}`);
    if (safetyParsed?.summary) lines.push(`安全检查摘要：${safetyParsed.summary}`);

    lines.push('', '---', '本报告仅汇总平台已存真实数据，不替代医师诊断与治疗。');

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      addToast({ type: 'success', message: '研发报告已复制到剪贴板（Markdown）' });
    } catch (e) {
      logger.error('Failed to copy research report', e);
      addToast({ type: 'error', message: '复制失败，请检查剪贴板权限' });
    }
  }, [formula, formulaId, ingredientList, mechanismParsed, safetyParsed, synergyParsed, getMechanism, addToast]);

  // ── 活动时间线 ──
  const timeline = useMemo(() => {
    if (!formula) return [];
    return generateMockTimeline({
      created_at: formula.created_at || formula.createdAt,
      updated_at: formula.updated_at || formula.updatedAt,
      status: formula.status,
      reviewer_id: formula.reviewer_id ?? undefined,
      reviewed_at: formula.reviewed_at ?? undefined,
      review_notes: formula.review_notes ?? undefined,
    });
  }, [formula]);

  // 收藏功能 Effect
  useEffect(() => {
    const favs: number[] = JSON.parse(localStorage.getItem(FAV_KEY) || '[]');
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsFavorite(favs.includes(formulaId));
  }, [formulaId]);

  // ── 内联编辑功能（Tab 1）──
  // 研发要素字段（#3）：dosage/processing_method/storage_conditions 为 str，
  // shelf_life 为 int（单位：天）。name/description 等原有字段保持不变。
  // process_steps 不在此列——它不直接对应 formula 顶层属性，而是 composition 内嵌，
  // 由保存逻辑特殊合并（见 getChangedFields）。
  const EDITABLE_FIELDS = useMemo(
    () => [
      'name',
      'description',
      'targetEffects',
      'category',
      'tags',
      'notes',
      'dosage',
      'processing_method',
      'storage_conditions',
      'shelf_life',
    ] as const,
    [],
  );

  // shelf_life 是 int，编辑态用字符串承载（number input 仍回传 string）。
  // 统一归一化：空串/null/undefined → null（后端 Optional[int]，清除）；否则取整。
  // 这样"未改动"不会因 number vs string 的 JSON 差异被误判为已修改。
  const normalizeShelfLife = useCallback((v: unknown): number | null => {
    if (v === '' || v === null || v === undefined) return null;
    const n = Number(v);
    return Number.isFinite(n) ? Math.trunc(n) : null;
  }, []);

  // 批次C：返回类型从 Record<string, any> 收紧为 Partial<FormulaCreatePayload> & Record<string, unknown>。
  // 既要满足 formulaApi.patch(id, Partial<FormulaCreatePayload>) 的入参，又要允许 targetEffects/tags/notes
  // 等不在 payload interface 内的动态键；值统一 unknown（去掉 any）。
  const getChangedFields = useCallback((): Partial<FormulaCreatePayload> & Record<string, unknown> => {
    const changed: Partial<FormulaCreatePayload> & Record<string, unknown> = {};
    if (!formula) return changed;
    EDITABLE_FIELDS.forEach((key) => {
      if (!(key in editedData)) return;
      const editedVal = editedData[key];
      const originalVal = (formula as unknown as Record<string, unknown>)[key];
      if (key === 'shelf_life') {
        const editedN = normalizeShelfLife(editedVal);
        const originalN = normalizeShelfLife(originalVal);
        // normalizeShelfLife 返回 number|null，payload 的 shelf_life 为 number|undefined，null 归一为 undefined。
        if (editedN !== originalN) changed[key] = editedN ?? undefined;
        return;
      }
      if (JSON.stringify(editedVal) !== JSON.stringify(originalVal ?? '')) {
        // editedVal 现为 unknown（去掉 any）；动态键经索引签名侧写入，避免联合键交叉写类型冲突。
        (changed as Record<string, unknown>)[key] = editedVal;
      }
    });
    // 制作步骤（process_steps）内嵌在 composition 中，不能只发 process_steps
    // 覆盖整个 composition——必须合并进现有 composition 对象整体 patch。
    if (editedSteps !== null && stepsChanged()) {
      const comp =
        formula.composition && typeof formula.composition === 'object'
          ? (formula.composition as Record<string, unknown>)
          : {};
      changed.composition = { ...comp, process_steps: editedSteps };
    }
    return changed;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editedData, editedSteps, formula, EDITABLE_FIELDS, normalizeShelfLife]);

  const isFieldChanged = useCallback(
    (field: string): boolean => {
      if (!formula || !(field in editedData)) return false;
      const editedVal = editedData[field];
      const originalVal = (formula as unknown as Record<string, unknown>)[field];
      if (field === 'shelf_life') {
        return normalizeShelfLife(editedVal) !== normalizeShelfLife(originalVal);
      }
      return JSON.stringify(editedVal) !== JSON.stringify(originalVal ?? '');
    },
    [editedData, formula, normalizeShelfLife],
  );

  const startEditing = useCallback(() => {
    if (!formula) return;
    setEditedData({
      name: formula.name,
      description: formula.description || '',
      targetEffects: (formula.target_effects || formula.targetEffects) as string[] || [],
      category: formula.category || '',
      tags: formula.tags || [],
      notes: formula.notes || '',
      // 研发要素字段（#3）初值；shelf_life 空值统一为 ''（number input 友好）。
      dosage: formula.dosage || '',
      processing_method: formula.processing_method || '',
      storage_conditions: formula.storage_conditions || '',
      shelf_life: formula.shelf_life ?? '',
    });
    setEditErrors({});
    // 制作步骤：保持 editedSteps=null，由步骤编辑器按需从 processSteps 懒初始化
    // （避免此处引用在下方才声明的 processSteps）。
    setIsEditing(true);
  }, [formula]);

  const cancelEditing = useCallback(() => {
    setIsEditing(false);
    setEditedData({});
    setEditErrors({});
    setEditedSteps(null);
    setIsSaving(false);
  }, []);

  const saveEditedData = useCallback(async () => {
    if (!formula) return;
    const nameErrors = validateFormulaName(editedData.name || '');
    if (nameErrors.length > 0) {
      setEditErrors({ name: nameErrors[0].message });
      return;
    }
    // shelf_life 校验（#3）：若填写必须是正整数；留空表示清除（允许）。
    const rawShelf = editedData.shelf_life;
    if (rawShelf !== '' && rawShelf !== null && rawShelf !== undefined) {
      const n = Number(rawShelf);
      if (!Number.isInteger(n) || n <= 0) {
        setEditErrors({ shelf_life: '保质期需为正整数天数' });
        return;
      }
    }

    const changedFields = getChangedFields();
    if (Object.keys(changedFields).length === 0) {
      addToast({ type: 'info', message: '没有修改' });
      cancelEditing();
      return;
    }

    setIsSaving(true);
    try {
      await import('@/api/formula').then((m) => m.formulaApi.patch(formula.id, changedFields));
      qc.invalidateQueries({ queryKey: ['formula', formulaId] });
      addToast({ type: 'success', message: '配方信息已更新' });
      setIsEditing(false);
      setEditErrors({});
    } catch (error: unknown) {
      const msg = getErrorMessage(error) === '发生未知错误' ? '保存失败，请稍后重试' : getErrorMessage(error);
      // 守卫提取后端 errors 信封 detail（unknown 安全，保留原有解析能力）
      const hasDetail = typeof error === 'object' && error !== null && 'detail' in error;
      if (hasDetail) {
        try {
          const rawDetail = (error as { detail: unknown }).detail;
          const detail = typeof rawDetail === 'string' ? JSON.parse(rawDetail) : rawDetail;
          if (typeof detail === 'object' && detail !== null && !Array.isArray(detail)) {
            setEditErrors(
              Object.fromEntries(Object.entries(detail).map(([k, v]) => [k, Array.isArray(v) ? v[0] : String(v)])),
            );
            addToast({ type: 'error', message: '部分字段校验失败，请检查' });
          } else {
            addToast({ type: 'error', message: msg });
          }
        } catch {
          addToast({ type: 'error', message: msg });
        }
      } else {
        addToast({ type: 'error', message: msg });
      }
    } finally {
      setIsSaving(false);
    }
  }, [formula, formulaId, qc, addToast, cancelEditing, getChangedFields, editedData]);

  // 批次C：值参数从 any 收紧为 string——5 个调用点全部传 e.target.value（受控输入字符串）。
  const updateEditedField = useCallback(
    (field: string, value: string) => {
      setEditedData((prev) => ({ ...prev, [field]: value }));
      // 清除该字段的错误
      if (editErrors[field]) {
        setEditErrors((prev) => {
          const next = { ...prev };
          delete next[field];
          return next;
        });
      }
    },
    [editErrors],
  );

  // ── 删除功能（增强确认）──
  const handleDelete = async () => {
    if (!formula || !deleteConfirmed || deleteInputValue !== formula.name) {
      return;
    }

    try {
      await import('@/api/formula').then((m) => m.formulaApi.delete(formula.id));
      addToast({
        type: 'success',
        message: `配方 "${formula.name}" 已删除`,
        duration: 5000,
      });

      logger.info('删除配方成功', { formula_id: formula.id, formula_name: formula.name });

      navigate('/formulas');
    } catch (error: unknown) {
      const message = getErrorMessage(error) === '发生未知错误' ? '删除失败，请稍后重试' : getErrorMessage(error);
      addToast({ type: 'error', message });
      logger.error('删除配方失败', { formula_id: formula.id, error: message });
    }
  };

  // ── 推荐功能（Tab 5）──
  const loadRecommendations = useCallback(async () => {
    const effects = (formula?.target_effects || formula?.targetEffects) as string[];
    if (!effects || effects.length === 0) {
      addToast({ type: 'info', message: '暂无目标功效，无法生成推荐' });
      return;
    }

    setLoadingRecommendations(true);
    try {
      const data = await import('@/api/formula').then((m) => m.formulaApi.recommendations(effects));
      setRecommendations(data);
    } catch (error: unknown) {
      addToast({ type: 'error', message: getErrorMessage(error) === '发生未知错误' ? '加载推荐失败' : getErrorMessage(error) });
    } finally {
      setLoadingRecommendations(false);
    }
  }, [formula, addToast]);

  // ── 成分展开/折叠（Tab 2）──
  const toggleIngredientExpand = useCallback((name: string) => {
    setExpandedIngredients((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }, []);

  // ── 复制成分列表到剪贴板（Tab 2）──
  const copyIngredientListToClipboard = useCallback(async () => {
    if (ingredientList.length === 0) return;

    const text = ingredientList
      .map((ing, idx) => `${idx + 1}. ${ing.name} | 用量: ${ing.dosage} | 分类: ${ing.category} | 来源: ${ing.source}`)
      .join('\n');

    try {
      await navigator.clipboard.writeText(text);
      addToast({ type: 'success', message: '成分列表已复制到剪贴板' });
    } catch {
      addToast({ type: 'error', message: '复制失败，请手动选择复制' });
    }
  }, [ingredientList, addToast]);

  const handleCopyFormula = async () => {
    if (!formula) return;
    setCopyLoading(true);
    try {
      const { ...data } = formula;
      // 将null值转换为undefined以符合FormulaCreatePayload类型
      const sanitizedData = Object.entries(data).reduce((acc, [key, value]) => {
        acc[key] = value === null ? undefined : value;
        return acc;
      }, {} as Record<string, unknown>);
      const copied = await import('@/api/formula').then((m) =>
        m.formulaApi.create({
          ...sanitizedData,
          name: `${formula.name} (副本)`,
        }),
      );
      addToast({ type: 'success', message: `配方已复制: ${copied.name}` });
      navigate(`/formulas/${copied.id}`);
    } catch {
      addToast({ type: 'error', message: '复制失败，请稍后重试' });
    } finally {
      setCopyLoading(false);
    }
  };

  const handleRunAIAnalysis = async () => {
    if (!formula || !ingredientList.length) return;
    setAiAnalyzing(true);
    try {
      const names = ingredientList.map((i) => i.name);
      const [safetyRes, synergyRes] = await Promise.all([aiApi.safetyCheck(names), aiApi.synergyAnalysis(names)]);
      await import('@/api/formula').then((m) =>
        m.formulaApi.update(formula.id, {
          safety_check: safetyRes,
          synergy_analysis: synergyRes,
        }),
      );
      qc.invalidateQueries({ queryKey: ['formula', formulaId] });
      addToast({ type: 'success', message: 'AI 分析完成，安全检查和协同分析已更新' });
    } catch {
      addToast({ type: 'error', message: 'AI 分析失败，请稍后重试' });
    } finally {
      setAiAnalyzing(false);
    }
  };

  // ── 深度分析处理函数 ──
  const runAllAnalyses = useCallback(async () => {
    if (!formula || !ingredientList.length) return;
    setIsAnalyzing(true);
    try {
      const {
        analyzeFormulaSynergy,
        predictFormulaStability,
        predictFormulaTaste,
        predictFormulaEffect,
        checkFormulaCompatibility,
        checkFormulaSafety,
      } = await import('@/api/formula');

      const { temperature_c, humidity_pct, light_exposure } = { temperature_c: 25, humidity_pct: 60, light_exposure: 'normal' };

      const [synergy, stability, taste, effect, compat, safety] = await Promise.all([
        analyzeFormulaSynergy(formulaId),
        predictFormulaStability(formulaId, { temperature_c, humidity_pct, light_exposure }),
        predictFormulaTaste(formulaId),
        predictFormulaEffect(formulaId, { body_weight_kg: 70, simulation_hours: 24 }),
        checkFormulaCompatibility(formulaId),
        checkFormulaSafety(formulaId, { daily_dosage_g: 10, target_group: 'adult' }),
      ]);

      setAnalysisSynergy(synergy);
      setAnalysisStability(stability);
      setAnalysisTaste(taste);
      setAnalysisEffect(effect);
      setAnalysisCompat(compat);
      setAnalysisSafety(safety);
      addToast({ type: 'success', message: '所有深度分析完成' });
    } catch (err) {
      console.error('深度分析失败:', err);
      addToast({ type: 'error', message: '深度分析失败，请稍后重试' });
    } finally {
      setIsAnalyzing(false);
    }
  }, [formulaId, formula, ingredientList, qc, addToast]);

  const runOptimizeLP = useCallback(async () => {
    if (!formula) return;
    setIsOptimizing(true);
    setOptimizationResult(null);
    try {
      const { optimizeLP } = await import('@/api/formula');
      // 把用户输入的总剂量/成本上限真实传给后端（端点本就支持这两参数）。
      // 总剂量空/非法时回退 100（与端点默认一致）；成本上限空=不传(undefined，不限制)。
      const dosageNum = Number(lpDosage.trim());
      const totalDosage = Number.isFinite(dosageNum) && dosageNum > 0 ? dosageNum : 100;
      const costTrim = lpMaxCost.trim();
      const costNum = costTrim === '' ? undefined : Number(costTrim);
      const maxCost = costNum !== undefined && Number.isFinite(costNum) && costNum > 0 ? costNum : undefined;
      const result = await optimizeLP(formulaId, { total_dosage_g: totalDosage, max_cost: maxCost });
      setOptimizationResult(result);
      addToast({ type: 'success', message: '配比优化完成' });
    } catch (err) {
      console.error('配比优化失败:', err);
      addToast({ type: 'error', message: '配比优化失败' });
    } finally {
      setIsOptimizing(false);
    }
  }, [formulaId, lpDosage, lpMaxCost, addToast]);

  const runExportFormula = useCallback(async (format: 'pdf' | 'excel') => {
    setIsExporting(true);
    try {
      const { exportFormulaPDF, exportFormulaExcel } = await import('@/api/formula');
      let blob: Blob;
      if (format === 'pdf') {
        const data = await exportFormulaPDF(formulaId);
        // Create a simple text representation for PDF
        const content = JSON.stringify(data, null, 2);
        blob = new Blob([content], { type: 'application/json' });
      } else {
        blob = await exportFormulaExcel(formulaId);
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `formula_${formulaId}.${format === 'pdf' ? 'json' : 'xlsx'}`;
      a.click();
      URL.revokeObjectURL(url);
      addToast({ type: 'success', message: `已导出为 ${format.toUpperCase()}` });
    } catch (err) {
      console.error('导出失败:', err);
      addToast({ type: 'error', message: '导出失败' });
    } finally {
      setIsExporting(false);
    }
  }, [formulaId, addToast]);

  const runApplyOptimization = useCallback(async () => {
    if (!optimizationResult?.ratios?.length) return;
    setIsOptimizing(true);
    try {
      const { applyOptimization } = await import('@/api/formula');
      const result = await applyOptimization(formulaId, { ratios: optimizationResult.ratios });
      addToast({ type: 'success', message: result.message || '优化结果已应用到配方' });
      setOptimizationResult(null);
    } catch (err) {
      console.error('应用优化失败:', err);
      addToast({ type: 'error', message: '应用优化失败' });
    } finally {
      setIsOptimizing(false);
    }
  }, [formulaId, optimizationResult, addToast]);

  // 批次C：result 从 any 收紧为 unknown（唯一调用点传 MILPSolution，saveAnalysisResult 入参本就是 any）。
  const runSaveAnalysis = useCallback(async (type: string, result: unknown) => {
    try {
      const { saveAnalysisResult } = await import('@/api/formula');
      await saveAnalysisResult(formulaId, type, result);
      addToast({ type: 'success', message: '分析结果已保存' });
    } catch (err) {
      console.error('保存分析失败:', err);
    }
  }, [formulaId, addToast]);

  const runAnalysis = useCallback(async (type: 'synergy' | 'stability' | 'taste' | 'effect' | 'compat' | 'safety') => {
    try {
      const {
        analyzeFormulaSynergy,
        predictFormulaStability,
        predictFormulaTaste,
        predictFormulaEffect,
        checkFormulaCompatibility,
        checkFormulaSafety,
      } = await import('@/api/formula');
      switch (type) {
        case 'synergy': {
          const r = await analyzeFormulaSynergy(formulaId);
          setAnalysisSynergy(r);
          break;
        }
        case 'stability': {
          const r = await predictFormulaStability(formulaId);
          setAnalysisStability(r);
          break;
        }
        case 'taste': {
          const r = await predictFormulaTaste(formulaId);
          setAnalysisTaste(r);
          break;
        }
        case 'effect': {
          const r = await predictFormulaEffect(formulaId);
          setAnalysisEffect(r);
          break;
        }
        case 'compat': {
          const r = await checkFormulaCompatibility(formulaId);
          setAnalysisCompat(r);
          break;
        }
        case 'safety': {
          const r = await checkFormulaSafety(formulaId, { daily_dosage_g: 10, target_group: 'adult' });
          setAnalysisSafety(r);
          break;
        }
      }
      addToast({ type: 'success', message: `${type} 分析完成` });
    } catch (err) {
      console.error(`分析失败 [${type}]:`, err);
      addToast({ type: 'error', message: `${type} 分析失败，请稍后重试` });
    }
  }, [formulaId, addToast]);

  const toggleReplies = (commentId: number) => {
    setExpandedReplies((prev) => {
      const next = new Set(prev);
      if (next.has(commentId)) next.delete(commentId);
      else next.add(commentId);
      return next;
    });
  };

  const handleReview = (approved: boolean) => {
    if (!formula) return;
    if (!reviewNotes.trim()) {
      setReviewAction(approved ? 'approve' : 'reject');
      return;
    }
    reviewMut.mutate({
      id: formula.id,
      approved,
      notes: reviewNotes,
    });
    setReviewNotes('');
    setReviewAction(null);
  };

  const handleExport = () => {
    if (!formula) return;
    const exportData = {
      name: formula.name,
      code: formula.code,
      description: formula.description,
      status: formula.status,
      version: formula.version,
      targetEffects: (formula.target_effects || formula.targetEffects) as string[],
      composition: formula.composition,
      processing_method: formula.processing_method,
      dosage: formula.dosage,
      storage_conditions: formula.storage_conditions,
      shelf_life: formula.shelf_life,
      safety_check: formula.safety_check,
      synergy_analysis: formula.synergy_analysis,
    };
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${formula.code}_${formula.name}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // ── Tab 懒加载处理 ──
  const handleTabChange = useCallback(
    (tab: string) => {
      setActiveTab(tab);
      renderedTabs.current.add(tab);

      if (tab === 'recommendations' && recommendations.length === 0 && !loadingRecommendations) {
        setLoadingRecommendations(true);
        // getRecommendations not available on aiApi; skip for now
        setLoadingRecommendations(false);
      }
    },
    [formulaId, recommendations.length, loadingRecommendations],
  );

  // ── 派生状态（依赖 formula，必须在 early return 之前计算）──
  // 注意：hasChanges 依赖 getChangedFields → processSteps/stepsChanged（下方声明），
  // 因此延后到 stepsChanged 之后计算，避免 TDZ。

  const canEdit = formula ? formula.status === 'draft' || (formula.status as string) === 'rejected' : false;
  const canSubmit = formula ? formula.status === 'draft' : false;
  const canReview = formula
    ? (formula.status as string) === 'pending_review' && has(FormulaPermission.AUDIT)
    : false;
  const hasAnalysisData = !!(safetyParsed || synergyParsed || ingredientList.length > 0);

  // 成分总用量统计
  const totalDosage = useMemo(() => {
    if (!ingredientList.length) return null;
    return ingredientList.reduce((sum, ing) => {
      const dosage = parseFloat(String(ing.dosage).replace(/[^\d.]/g, '')) || 0;
      return sum + dosage;
    }, 0);
  }, [ingredientList]);

  // 制作步骤数据（从 composition 中解析）
  // eslint-disable-next-line react-hooks/preserve-manual-memoization
  const processSteps = useMemo(() => {
    if (!formula?.composition || typeof formula.composition !== 'object') return [];
    const comp = formula.composition as Record<string, unknown>;
    const steps = comp.process_steps ?? comp.steps;
    if (!Array.isArray(steps)) return [];
    return steps.map((step: Record<string, unknown>, idx: number) => ({
      step_number: (step.step_number ?? idx + 1) as number,
      description: (step.description ?? '') as string,
      temperature: step.temperature as { min?: number; max?: number; unit?: string } | undefined,
      duration: step.duration as { value?: number; unit?: string } | undefined,
      equipment: (step.equipment ?? '') as string,
      notes: (step.notes ?? '') as string,
    }));
  }, [formula?.composition]);

  // ── 制作步骤编辑辅助（#3）──
  // 编辑态展示 editedSteps（若已进入编辑），否则展示解析出的只读步骤。
  const displaySteps = editedSteps ?? processSteps;

  // 判断步骤是否相对原 composition.process_steps 有改动（简版：description + 数量）。
  const stepsChanged = useCallback((): boolean => {
    if (editedSteps === null) return false;
    const orig = processSteps;
    if (editedSteps.length !== orig.length) return true;
    return editedSteps.some((s, i) => (s.description ?? '') !== (orig[i]?.description ?? ''));
  }, [editedSteps, processSteps]);

  // 是否有改动（含四格研发要素 + composition.process_steps 步骤改动）。
  const hasChanges = Object.keys(getChangedFields()).length > 0;

  // 更新某一步的 description（prev 为 null 时从 processSteps 懒初始化）。
  const updateStepField = useCallback((idx: number, value: string) => {
    setEditedSteps((prev) => {
      const base = prev ?? processSteps.map((s) => ({ ...s }));
      return base.map((s, i) => (i === idx ? { ...s, description: value } : s));
    });
  }, [processSteps]);

  // 新增一个空步骤（description 留空，诚实不编造）。
  const addStep = useCallback(() => {
    setEditedSteps((prev) => {
      const base = prev ?? processSteps.map((s) => ({ ...s }));
      return [...base, { step_number: base.length + 1, description: '' }];
    });
  }, [processSteps]);

  // 删除某一步，并重排 step_number（prev 为 null 时从 processSteps 懒初始化）。
  const removeStep = useCallback((idx: number) => {
    setEditedSteps((prev) => {
      const base = prev ?? processSteps.map((s) => ({ ...s }));
      return base.filter((_, i) => i !== idx).map((s, i) => ({ ...s, step_number: i + 1 }));
    });
  }, [processSteps]);

  // ── 食源肽候选（从 composition.peptides 解析，范式同 processSteps）──
  // eslint-disable-next-line react-hooks/preserve-manual-memoization
  const peptideList = useMemo(() => {
    if (!formula?.composition || typeof formula.composition !== 'object') return [];
    const comp = formula.composition as Record<string, unknown>;
    const peptides = comp.peptides;
    if (!Array.isArray(peptides)) return [];
    return peptides
      .map((p: Record<string, unknown>) => ({
        name: (p.name ?? '') as string,
        sequence: (p.sequence ?? '') as string,
      }))
      .filter((p) => p.sequence.trim() !== '');
  }, [formula?.composition]);

  // ── 肽库反查富化：按 sequence 调肽库检索，命中则关联真实活性/功能/机理 ──
  // 缓存 Map<sequence, BioactivePeptide | null>，null = 肽库无匹配（诚实降级，不编造）。
  const [peptideLookup, setPeptideLookup] = useState<Record<string, BioactivePeptide | null>>({});
  const [peptideLookupLoading, setPeptideLookupLoading] = useState(false);

  useEffect(() => {
    if (peptideList.length === 0) {
      setPeptideLookup({});
      return;
    }
    // 仅反查尚未缓存/未在途的 sequence，避免重复请求
    const pending = peptideList.filter(
      (p) => !(p.sequence in peptideLookup),
    );
    if (pending.length === 0) return;

    let cancelled = false;
    setPeptideLookupLoading(true);
    (async () => {
      const results: Record<string, BioactivePeptide | null> = {};
      await Promise.all(
        pending.map(async (p) => {
          const seq = p.sequence;
          try {
            const resp = await databaseApi.searchPeptides({ keyword: seq, page_size: 5 });
            const items: BioactivePeptide[] = resp?.items ?? [];
            if (items.length === 0) {
              results[seq] = null;
              return;
            }
            // 命中多条取最相关：sequence 精确匹配优先，否则取第一条
            const exact = items.find((it) => it.sequence?.toUpperCase() === seq.toUpperCase());
            results[seq] = exact ?? items[0];
          } catch (err) {
            logger.warn('[FormulaDetail] 肽库反查失败', seq, String(err));
            results[seq] = null;
          }
        }),
      );
      if (!cancelled) {
        setPeptideLookup((prev) => ({ ...prev, ...results }));
        setPeptideLookupLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peptideList]);

  // ── 事件处理函数（非 Hooks，依赖 formula，在 early return 之后）──

  const toggleFavorite = () => {
    const favs: number[] = JSON.parse(localStorage.getItem(FAV_KEY) || '[]');
    if (isFavorite) {
      const idx = favs.indexOf(formulaId);
      if (idx > -1) favs.splice(idx, 1);
    } else {
      favs.push(formulaId);
    }
    localStorage.setItem(FAV_KEY, JSON.stringify(favs));
    setIsFavorite(!isFavorite);
  };

  // ── Early Returns（必须在所有 hooks 之后）──

  if (isLoading) {
    return <FormulaDetailSkeleton activeTab={activeTab} />;
  }

  if (!formula) {
    return (
      <div className="max-w-4xl mx-auto">
        <EmptyState
          icon={<FlaskConical size={48} strokeWidth={1.5} aria-hidden="true" />}
          title="配方不存在"
          description="该配方可能已被删除或您没有访问权限"
          action={
            <Link to="/formulas">
              <Button variant="outline" size="sm">
                返回列表
              </Button>
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="max-w-[1600px] mx-auto space-y-4 md:space-y-[var(--space-apple-lg)] px-[var(--space-apple-md)] md:px-0">
      {/* 返回 + 操作栏（移动端优化） */}
      <div className="flex flex-wrap items-center justify-between gap-2 md:gap-[var(--space-apple-sm)]">
        <button
          onClick={() => navigate('/formulas')}
          className="flex items-center gap-2 text-sm text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors min-h-[44px] px-2"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          <span className="hidden sm:inline">返回列表</span>
          <span className="sm:hidden">返回</span>
        </button>
        <div className="flex items-center gap-1.5 md:gap-2 flex-wrap">
          {/* 收藏 */}
          <Button
            variant="ghost"
            size="sm"
            icon={<Star size={14} className={isFavorite ? 'fill-[var(--color-warning-text)] text-[var(--color-warning-text)]' : ''} aria-hidden="true" />}
            onClick={toggleFavorite}
          />
          {/* 编辑（切换内联编辑模式）*/}
          {canEdit && has(FormulaPermission.EDIT) && !isEditing && (
            <Button variant="secondary" size="sm" icon={<Edit3 size={14} aria-hidden="true" />} onClick={startEditing}>
              编辑
            </Button>
          )}
          {isEditing && (
            <>
              <Button variant="ghost" size="sm" icon={<X size={14} aria-hidden="true" />} onClick={cancelEditing} disabled={isSaving}>
                取消
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={<Save size={14} aria-hidden="true" />}
                onClick={saveEditedData}
                loading={isSaving}
                disabled={!hasChanges || isSaving}
              >
                保存
              </Button>
            </>
          )}
          {/* 复制配方 */}
          {has(FormulaPermission.CREATE) && (
            <Button
              variant="ghost"
              size="sm"
              icon={<Copy size={14} aria-hidden="true" />}
              onClick={handleCopyFormula}
              loading={copyLoading}
            >
              复制
            </Button>
          )}
          {/* 从此配方创建实验 */}
          {has(FormulaPermission.CREATE) && (
            <Link to={`/experiments/new?formula_id=${formula.id}`}>
              <Button
                variant="secondary"
                size="sm"
                icon={<TestTubes size={14} aria-hidden="true" />}
              >
                创建实验
              </Button>
            </Link>
          )}
          {/* AI 分析 */}
          {canEdit && has(FormulaPermission.EDIT) && (
            <Button
              variant="secondary"
              size="sm"
              icon={<Zap size={14} aria-hidden="true" />}
              loading={aiAnalyzing}
              onClick={handleRunAIAnalysis}
              disabled={ingredientList.length === 0}
            >
              AI 分析
            </Button>
          )}
          {canSubmit && has(FormulaPermission.AUDIT) && (
            <Button
              size="sm"
              icon={<Send size={14} aria-hidden="true" />}
              onClick={() => submitMut.mutate(formula.id)}
              loading={submitMut.isPending}
              className="bg-[var(--color-warning-container)] shadow-[color:var(--color-warning-container)]/25"
            >
              提交审核
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            icon={<GitCompare size={14} aria-hidden="true" />}
            onClick={() => {
              setCompareId(formula.id);
              setShowCompare(true);
            }}
          >
            对比
          </Button>
          <Button variant="ghost" size="sm" icon={<Share2 size={14} aria-hidden="true" />} onClick={() => setShowShare(true)}>
            分享
          </Button>
          {has(FormulaPermission.EXPORT) && (
            <Button variant="ghost" size="sm" icon={<Download size={14} aria-hidden="true" />} onClick={handleExport}>
              导出
            </Button>
          )}
          {/* 删除按钮 */}
          {has(FormulaPermission.DELETE) && (
            <Button
              variant="danger"
              size="sm"
              icon={<Trash2 size={14} aria-hidden="true" />}
              onClick={() => {
                setShowDeleteConfirm(true);
                setDeleteConfirmed(false);
                setDeleteInputValue('');
              }}
            >
              删除
            </Button>
          )}
        </div>
      </div>

      {/* 配方头部 */}
      <Card>
        <CardContent>
          <div className="flex items-start justify-between mb-4">
            <div>
              <div className="flex items-center gap-[var(--space-apple-sm)] mb-1">
                <h1 className="h1 text-[var(--text-primary)]">{formula.name}</h1>
                <StatusBadge status={formula.status} />
                {isEditing && (
                  <Badge variant="neutral" size="sm">
                    编辑中
                  </Badge>
                )}
              </div>
              <p className="text-xs md:text-sm text-[var(--text-muted)] leading-relaxed">
                {formula.code} · 版本 v{formula.version} · 创建于{' '}
                {new Date(formula.created_at || formula.createdAt).toLocaleDateString('zh-CN')}
              </p>
            </div>
          </div>

          {/* Tabs 布局（响应式） */}
          <Tabs value={activeTab} onValueChange={handleTabChange} className="mt-[var(--space-apple-md)] md:mt-[var(--space-apple-lg)]">
            <div className="overflow-x-auto -mx-4 md:mx-0 px-[var(--space-apple-md)] md:px-0 pb-2">
              <TabsList className="border-b border-[var(--border-color)] bg-transparent p-0 h-auto gap-0 min-w-max md:min-w-0">
                <TabsTrigger value="basic" icon={<Package size={14} aria-hidden="true" />}>
                  基本信息
                </TabsTrigger>
                <TabsTrigger value="ingredients" icon={<BarChart3 size={14} aria-hidden="true" />}>
                  成分列表
                </TabsTrigger>
                <TabsTrigger value="steps" icon={<ListOrdered size={14} aria-hidden="true" />}>
                  制作步骤
                </TabsTrigger>
                <TabsTrigger value="versions" icon={<GitBranch size={14} aria-hidden="true" />}>
                  版本历史
                </TabsTrigger>
                <TabsTrigger value="recommendations" icon={<Sparkles size={14} aria-hidden="true" />}>
                  相关推荐
                </TabsTrigger>
                <TabsTrigger value="explainability" icon={<FileText size={14} aria-hidden="true" />}>
                  可解释性
                </TabsTrigger>
                <TabsTrigger value="analysis" icon={<FlaskConical size={14} aria-hidden="true" />}>
                  深度分析
                </TabsTrigger>
                <TabsTrigger value="nutrition" icon={<Leaf size={14} aria-hidden="true" />}>
                  营养成分
                </TabsTrigger>
              </TabsList>

              {/* ═══════════════ Tab 1: 基本信息 ═══════════════ */}
              <TabsContent value="basic">
                <div className="space-y-4 pt-[var(--space-apple-md)]">
                  {/* 配方名称 */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                    <label className="text-sm font-medium text-[var(--text-primary)] pt-[var(--space-apple-sm)]">配方名称</label>
                    <div
                      className={cn(
                        'md:col-span-2',
                        isEditing && isFieldChanged('name') && 'border-l-3 border-[var(--color-primary-border)] pl-3 -ml-3',
                      )}
                    >
                      {isEditing ? (
                        <div className="space-y-1">
                          <Input
                            value={editedData.name || ''}
                            onChange={(e) => updateEditedField('name', e.target.value)}
                            error={editErrors.name}
                            placeholder="请输入配方名称"
                          />
                          {editErrors.name && <p className="text-xs text-[var(--color-error-text)]">{editErrors.name}</p>}
                        </div>
                      ) : (
                        <p className="text-[var(--text-primary)] font-medium">{formula.name}</p>
                      )}
                    </div>
                  </div>

                  {/* 描述 */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                    <label className="text-sm font-medium text-[var(--text-primary)] pt-[var(--space-apple-sm)]">描述</label>
                    <div
                      className={cn(
                        'md:col-span-2',
                        isEditing && isFieldChanged('description') && 'border-l-3 border-[var(--color-primary-border)] pl-3 -ml-3',
                      )}
                    >
                      {isEditing ? (
                        <Textarea
                          value={editedData.description || ''}
                          onChange={(e) => updateEditedField('description', e.target.value)}
                          placeholder="请输入配方描述"
                          rows={3}
                        />
                      ) : (
                        <p className="text-[var(--text-secondary)] leading-relaxed">
                          {formula.description || '-'}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* 目标功效 */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                    <label className="text-sm font-medium text-[var(--text-primary)] pt-[var(--space-apple-sm)]">目标功效</label>
                    <div
                      className={cn(
                        'md:col-span-2',
                        isEditing && isFieldChanged('targetEffects') && 'border-l-3 border-[var(--color-primary-border)] pl-3 -ml-3',
                      )}
                    >
                      {isEditing ? (
                        <div className="flex flex-wrap gap-2">
                          {(editedData.targetEffects || []).map((effect: string) => (
                            <Badge key={effect} variant="primary">
                              {effect}
                            </Badge>
                          ))}
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {((formula.target_effects || formula.targetEffects) as string[]).length > 0 ? (
                            ((formula.target_effects || formula.targetEffects) as string[]).map((effect: string) => (
                              <Badge key={effect} variant="primary">
                                {effect}
                              </Badge>
                            ))
                          ) : (
                            <span className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">-</span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 分类 & 标签 */}
                  <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-4">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-start">
                      <label className="text-sm font-medium text-[var(--text-primary)] pt-[var(--space-apple-sm)]">分类</label>
                      <div
                        className={cn(
                          'col-span-2',
                          isEditing && isFieldChanged('category') && 'border-l-3 border-[var(--color-primary-border)] pl-3 -ml-3',
                        )}
                      >
                        {isEditing ? (
                          <Input
                            value={editedData.category || ''}
                            onChange={(e) => updateEditedField('category', e.target.value)}
                            placeholder="请输入分类"
                          />
                        ) : (
                          <p className="text-[var(--text-secondary)]">{formula.category || '-'}</p>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-start">
                      <label className="text-sm font-medium text-[var(--text-primary)] pt-[var(--space-apple-sm)]">标签</label>
                      <div
                        className={cn(
                          'col-span-2',
                          isEditing && isFieldChanged('tags') && 'border-l-3 border-[var(--color-primary-border)] pl-3 -ml-3',
                        )}
                      >
                        {isEditing ? (
                          <div className="flex flex-wrap gap-1">
                            {(editedData.tags || []).map((tag: string) => (
                              <Badge key={tag} variant="neutral" size="sm">
                                {tag}
                              </Badge>
                            ))}
                          </div>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {formula.tags && formula.tags.length > 0 ? (
                              formula.tags.map((tag) => (
                                <Badge key={tag} variant="neutral" size="sm">
                                  {tag}
                                </Badge>
                              ))
                            ) : (
                              <span className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">-</span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* 备注 */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                    <label className="text-sm font-medium text-[var(--text-primary)] pt-[var(--space-apple-sm)]">备注</label>
                    <div
                      className={cn(
                        'md:col-span-2',
                        isEditing && isFieldChanged('notes') && 'border-l-3 border-[var(--color-primary-border)] pl-3 -ml-3',
                      )}
                    >
                      {isEditing ? (
                        <Textarea
                          value={editedData.notes || ''}
                          onChange={(e) => updateEditedField('notes', e.target.value)}
                          placeholder="请输入备注"
                          rows={2}
                        />
                      ) : (
                        <p className="text-[var(--text-secondary)]">{formula.notes || '-'}</p>
                      )}
                    </div>
                  </div>

                  {/* 配方参数 */}
                  <div className="mt-[var(--space-apple-lg)] grid grid-cols-1 min-[480px]:grid-cols-2 sm:grid-cols-4 gap-[var(--space-apple-sm)] sm:gap-4 pt-[var(--space-apple-md)] border-t border-[var(--border-color)]">
                    {[
                      { key: 'dosage', label: '服用剂量', value: formula.dosage, type: 'text' as const, placeholder: '如：每日 2 次，每次 10g' },
                      { key: 'processing_method', label: '加工工艺', value: formula.processing_method, type: 'text' as const, placeholder: '如：水煎 / 研末 / 蒸制' },
                      { key: 'storage_conditions', label: '储藏条件', value: formula.storage_conditions, type: 'text' as const, placeholder: '如：阴凉干燥密封保存' },
                      { key: 'shelf_life', label: '保质期（天）', value: formula.shelf_life ? `${formula.shelf_life} 天` : null, type: 'number' as const, placeholder: '正整数天数' },
                    ].map(({ key, label, value, type, placeholder }) => (
                      <div
                        key={key}
                        className={cn(
                          isEditing && isFieldChanged(key) && 'border-l-3 border-[var(--color-primary-border)] pl-3 -ml-3',
                        )}
                      >
                        <p className="text-xs text-[var(--text-muted)] mb-0.5">{label}</p>
                        {isEditing ? (
                          <Input
                            type={type}
                            size="sm"
                            value={(editedData[key] ?? '') as string}
                            onChange={(e) => updateEditedField(key, e.target.value)}
                            placeholder={placeholder}
                            min={type === 'number' ? 1 : undefined}
                            step={type === 'number' ? 1 : undefined}
                            error={editErrors[key]}
                          />
                        ) : (
                          <p className="text-sm font-medium text-[var(--text-primary)]">{value ?? '-'}</p>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* 元信息 */}
                  <div className="grid grid-cols-1 min-[480px]:grid-cols-2 sm:grid-cols-3 gap-[var(--space-apple-sm)] sm:gap-4 pt-[var(--space-apple-md)] border-t border-[var(--border-color)] text-xs text-[var(--text-muted)]">
                    <div>
                      <p className="mb-0.5">创建者</p>
                      <p className="font-medium text-[var(--text-primary)]">{formula.creator_name || '-'}</p>
                    </div>
                    <div>
                      <p className="mb-0.5">创建时间</p>
                      <p className="font-medium text-[var(--text-primary)]">
                        {new Date(formula.created_at || formula.createdAt).toLocaleString('zh-CN')}
                      </p>
                    </div>
                    <div>
                      <p className="mb-0.5">更新时间</p>
                      <p className="font-medium text-[var(--text-primary)]">
                        {new Date(formula.updated_at || formula.updatedAt).toLocaleString('zh-CN')}
                      </p>
                    </div>
                  </div>

                  {/* 编辑操作按钮 */}
                  {isEditing && (
                    <div className="flex justify-end gap-[var(--space-apple-sm)] pt-[var(--space-apple-md)] border-t border-[var(--border-color)]">
                      {!hasChanges && <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] self-center mr-auto">没有修改</p>}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={cancelEditing}
                        icon={<X size={14} aria-hidden="true" />}
                        disabled={isSaving}
                      >
                        取消
                      </Button>
                      <Button
                        size="sm"
                        onClick={saveEditedData}
                        icon={<Save size={14} aria-hidden="true" />}
                        loading={isSaving}
                        disabled={!hasChanges || isSaving}
                      >
                        保存更改
                      </Button>
                    </div>
                  )}

                  {/* AI 分析摘要区域（保留现有功能）*/}
                  {hasAnalysisData && !isEditing && (
                    <div className="pt-[var(--space-apple-md)] border-t border-[var(--border-color)]">
                      <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-[var(--space-apple-sm)] flex items-center gap-2">
                        <Activity size={20} className="text-[var(--color-primary-text)]" aria-hidden="true" />
                        AI 分析摘要
                      </h2>
                      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-4">
                        {/* 安全检查摘要 */}
                        {safetyParsed && (
                          <div
                            className={`rounded-[var(--radius-Apple-md)] p-[var(--space-apple-md)] border ${
                              safetyParsed.passed
                                ? 'border-[var(--color-success-border)] bg-[var(--color-success-container)]'
                                : 'border-[var(--color-error-border)] bg-[var(--color-error-container)]'
                            }`}
                          >
                            <div className="flex items-center gap-2 mb-[var(--space-apple-sm)]">
                              <Shield size={16} className={safetyParsed.passed ? 'text-[var(--color-success-text)]' : 'text-[var(--color-error-text)]'} aria-hidden="true" />
                              <span className="font-semibold text-sm">安全检查</span>
                              <Badge variant={safetyParsed.passed ? 'success' : 'danger'} size="sm">
                                {safetyParsed.passed ? '通过' : '未通过'}
                              </Badge>
                            </div>
                            {safetyParsed.summary && (
                              <p className="text-sm text-[var(--text-secondary)]">{safetyParsed.summary}</p>
                            )}
                          </div>
                        )}

                        {/* 协同分析摘要 */}
                        {synergyParsed && (
                          <div className="rounded-[var(--radius-Apple-md)] p-[var(--space-apple-md)] border border-[var(--color-primary-border)] bg-[var(--color-primary-container)]">
                            <div className="flex items-center gap-2 mb-[var(--space-apple-sm)]">
                              <Leaf size={16} className="text-[var(--color-primary-text)]" aria-hidden="true" />
                              <span className="font-semibold text-sm">协同分析</span>
                              {synergyParsed.score !== null && (
                                <Badge variant="primary" size="sm">
                                  评分: {synergyParsed.score}
                                </Badge>
                              )}
                            </div>
                            {synergyParsed.summary && (
                              <p className="text-sm text-[var(--text-secondary)]">{synergyParsed.summary}</p>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* ═══ 选A 辨证与目标（纯组装保存时的真实输入，绝不编造体质→功效/药材映射）═══ */}
                  {/* syndromeParsed = ai_recommendations.constitution / objective_indicators；老配方无这些字段
                      → 诚实降级：体质/指标显示"未记录"，仅 target_effects 正常显示。 */}
                  {(syndromeParsed || ((formula.target_effects || formula.targetEffects) as string[] | undefined)?.length) && !isEditing && (
                    <div className="pt-[var(--space-apple-md)] border-t border-[var(--border-color)]">
                      <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-[var(--space-apple-sm)] flex items-center gap-2">
                        <Activity size={20} className="text-[var(--color-primary-text)]" aria-hidden="true" />
                        {t('ai.formula.generateTab.syndromeTargetTitle')}
                      </h2>

                      <div className="space-y-[var(--space-apple-md)]">
                        {/* 体质倾向 */}
                        <div>
                          <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-1">{t('ai.formula.generateTab.constitutionTendency')}</h3>
                          {syndromeParsed?.constitution ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge variant="primary">{syndromeParsed.constitution}</Badge>
                              <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                                {t('ai.formula.generateTab.constitutionHintShort')}
                              </span>
                            </div>
                          ) : (
                            <p className="text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('ai.formula.generateTab.notRecorded')}</p>
                          )}
                        </div>

                        {/* ═══ C1 辨证推理透明化：体质→证型→治法→经典方骨架推理链 ═══ */}
                        {/* syndromeReasoningParsed = ai_recommendations.syndrome_reasoning（后端
                            SyndromeInductionEngine 已算真值）；老配方/降级路径未存 → 整段不渲染，
                            绝不编造证型/治法/骨架。字段级缺失也不渲染对应行（诚实降级）。 */}
                        {syndromeReasoningParsed && (
                          <div>
                            <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-1">{t('ai.formula.generateTab.syndromeReasoningTitle')}</h3>
                            <div className="space-y-2 rounded-[var(--radius-Apple-md)] border border-[var(--border-color)] p-[var(--space-apple-md)] bg-[var(--bg-secondary)]">
                              {/* 主证型（Badge 风格复用体质倾向） */}
                              {syndromeReasoningParsed.primarySyndrome && (
                                <div className="flex flex-wrap items-center gap-2">
                                  <Badge variant="primary">{syndromeReasoningParsed.primarySyndrome}</Badge>
                                  <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('ai.formula.generateTab.primarySyndrome')}</span>
                                </div>
                              )}

                              {/* 治法 */}
                              {syndromeReasoningParsed.treatmentMethods.length > 0 && (
                                <div>
                                  <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('ai.formula.generateTab.treatmentMethods')}：</span>
                                  <div className="flex flex-wrap gap-2 mt-1">
                                    {syndromeReasoningParsed.treatmentMethods.map((m, i) => (
                                      <Badge key={i} variant="secondary">{m}</Badge>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {/* 经典方骨架（名 + 古籍出处） */}
                              {(syndromeReasoningParsed.skeletonName || syndromeReasoningParsed.skeletonSource) && (
                                <div className="text-sm text-[var(--text-primary)]">
                                  <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('ai.formula.generateTab.classicSkeleton')}：</span>
                                  {syndromeReasoningParsed.skeletonName && (
                                    <span className="font-medium">{syndromeReasoningParsed.skeletonName}</span>
                                  )}
                                  {syndromeReasoningParsed.skeletonSource && (
                                    <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                                      {' '}（{t('ai.formula.generateTab.skeletonSource')}：{syndromeReasoningParsed.skeletonSource}）
                                    </span>
                                  )}
                                </div>
                              )}

                              {/* 骨架偏置药材（经 L0 准入的目录药材） */}
                              {syndromeReasoningParsed.biasHerbs.length > 0 && (
                                <div className="text-sm text-[var(--text-primary)]">
                                  <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('ai.formula.generateTab.biasHerbs')}：</span>
                                  <span>{syndromeReasoningParsed.biasHerbs.join('、')}</span>
                                </div>
                              )}

                              {/* 免责声明：归纳参考非诊断 */}
                              <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                                {t('ai.formula.generateTab.syndromeReasoningDisclaimer')}
                              </p>
                            </div>
                          </div>
                        )}

                        {/* 客观指标（用户体检记录） */}
                        <div>
                          <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-1">{t('ai.formula.generateTab.objectiveIndicators')}</h3>
                          {(syndromeParsed?.indicators.length ?? 0) > 0 ? (
                            <div className="overflow-x-auto rounded-[var(--radius-Apple-md)] border border-[var(--border-color)]">
                              <table className="w-full text-sm">
                                <thead className="bg-[var(--bg-tertiary)] border-b border-[var(--border-color)]">
                                  <tr>
                                    <th className="text-left p-2 font-medium">{t('ai.formula.generateTab.indicatorHeader')}</th>
                                    <th className="text-left p-2 font-medium">{t('ai.formula.generateTab.valueHeader')}</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                                  {syndromeParsed?.indicators.map((ind, i) => (
                                    <tr key={i}>
                                      <td className="p-2 align-top font-medium">{ind.name || t('ai.formula.generateTab.notRecorded')}</td>
                                      <td className="p-2 align-top">{ind.value || t('ai.formula.generateTab.notRecorded')}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          ) : (
                            <p className="text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('ai.formula.generateTab.notRecorded')}</p>
                          )}
                          <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mt-1">
                            {t('ai.formula.generateTab.objectiveIndicatorsDisclaimer')}
                          </p>
                        </div>

                        {/* 调理目标（target_effects 真实 badge） */}
                        <div>
                          <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-1">{t('ai.formula.generateTab.targetGoalsTitle')}</h3>
                          <div className="flex flex-wrap gap-2">
                            {(((formula.target_effects || formula.targetEffects) as string[] | undefined)?.length ?? 0) > 0 ? (
                              ((formula.target_effects || formula.targetEffects) as string[]).map((effect: string) => (
                                <Badge key={effect} variant="primary">{effect}</Badge>
                              ))
                            ) : (
                              <span className="text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('ai.formula.generateTab.notRecorded')}</span>
                            )}
                          </div>
                        </div>

                        {/* 辨证与目标 narrative（纯组装真实输入，不编造体质→功效映射） */}
                        {(syndromeParsed?.constitution || (syndromeParsed?.indicators.length ?? 0) > 0) && (
                          <p className="text-sm text-[var(--text-secondary)] rounded-[var(--radius-Apple-md)] p-[var(--space-apple-md)] border border-[var(--color-primary-border)] bg-[var(--color-primary-container)]/40">
                            <span className="font-medium">{t('ai.formula.generateTab.syndromeTargetSummary')}</span>
                            {syndromeParsed?.constitution
                              ? t('ai.formula.generateTab.constitutionTendency') + ' ' + syndromeParsed.constitution
                              : t('ai.formula.generateTab.constitutionTendency') + ' ' + t('ai.formula.generateTab.notRecorded')}
                            {(syndromeParsed?.indicators.length ?? 0) > 0 &&
                              '；' + t('ai.formula.generateTab.objectiveIndicators') + ' ' + (syndromeParsed?.indicators.map((ind) => `${ind.name || t('ai.formula.generateTab.notRecorded')}${ind.value || t('ai.formula.generateTab.notRecorded')}`).join('、') ?? '')}
                            {(((formula.target_effects || formula.targetEffects) as string[] | undefined)?.length ?? 0) > 0 &&
                              '；' + t('ai.formula.generateTab.targetGoalsTitle') + ' ' + ((formula.target_effects || formula.targetEffects) as string[]).join('、')}
                            。
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* ═══ #4 方解与机理（纯组装已持久化真值，绝不调用 LLM 现编）═══ */}
                  {/* mechanismParsed = 保存时落库的后端 L4 mechanism / 结构化 explanation；
                      二者皆无（老配方）→ 诚实降级，仅显示成分性味/功效 + synergy score。 */}
                  {(mechanismParsed || ingredientList.length > 0) && !isEditing && (
                    <div className="pt-[var(--space-apple-md)] border-t border-[var(--border-color)]">
                      <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-[var(--space-apple-sm)] flex items-center gap-2">
                        <FlaskConical size={20} className="text-[var(--color-primary-text)]" aria-hidden="true" />
                        方解与机理
                      </h2>

                      {!mechanismParsed && (
                        <p className="text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mb-[var(--space-apple-sm)]">
                          该配方保存时未包含机理阐释数据（老配方），以下仅显示成分性味/功效与协同评分。
                        </p>
                      )}

                      {mechanismParsed && (
                        <div className="space-y-[var(--space-apple-md)]">
                          {mechanismParsed.mechDegraded && (
                            <Alert variant="warning" className="text-sm">
                              机理生成当时为降级状态，以下机理内容可能不完整。
                            </Alert>
                          )}

                          {/* ① 方解主叙述（后端 L4 现成机理） */}
                          {mechanismParsed.explanation && (
                            <div>
                              <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-1">方解主叙述</h3>
                              <p className="text-sm text-[var(--text-secondary)] whitespace-pre-wrap">{mechanismParsed.explanation}</p>
                            </div>
                          )}
                          {mechanismParsed.constitution && (
                            <p className="text-sm text-[var(--text-secondary)]"><span className="font-medium">体质辨识：</span>{mechanismParsed.constitution}</p>
                          )}

                          {/* ② 结构化方解（后端 explanation 字段） */}
                          {mechanismParsed.hasExplanation && (
                            <div className="rounded-[var(--radius-Apple-md)] p-[var(--space-apple-md)] border border-[var(--color-primary-border)] bg-[var(--color-primary-container)]/40 space-y-1">
                              {mechanismParsed.structureAnalysis && <p className="text-sm"><span className="font-medium">结构分析：</span>{mechanismParsed.structureAnalysis}</p>}
                              {mechanismParsed.mechanismExplanation && <p className="text-sm"><span className="font-medium">机理阐释：</span>{mechanismParsed.mechanismExplanation}</p>}
                              {mechanismParsed.synergisticAnalysis && <p className="text-sm"><span className="font-medium">配伍协同：</span>{mechanismParsed.synergisticAnalysis}</p>}
                              {mechanismParsed.usageInstructions && <p className="text-sm"><span className="font-medium">用法：</span>{mechanismParsed.usageInstructions}</p>}
                              {mechanismParsed.monitoringSuggestions && <p className="text-sm"><span className="font-medium">监测建议：</span>{mechanismParsed.monitoringSuggestions}</p>}
                            </div>
                          )}

                          {/* ③ 配伍协同（mechanism.synergy） */}
                          {mechanismParsed.synergy && (
                            <p className="text-sm text-[var(--text-secondary)]"><span className="font-medium">配伍协同：</span>{mechanismParsed.synergy}</p>
                          )}

                          {/* ④ 逐药材网络药理（mechanism.mechanisms[]） */}
                          {mechanismParsed.mechanisms.length > 0 && (
                            <div>
                              <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-1">逐药材成分→靶点（网络药理）</h3>
                              <div className="overflow-x-auto rounded-[var(--radius-Apple-md)] border border-[var(--border-color)]">
                                <table className="w-full text-sm">
                                  <thead className="bg-[var(--bg-tertiary)] border-b border-[var(--border-color)]">
                                    <tr>
                                      <th className="text-left p-2 font-medium">药材</th>
                                      <th className="text-left p-2 font-medium">功效</th>
                                      <th className="text-left p-2 font-medium">化学成分</th>
                                      <th className="text-left p-2 font-medium">靶点</th>
                                      <th className="text-left p-2 font-medium">相关疾病</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                                    {mechanismParsed.mechanisms.map((m, i) => (
                                      <tr key={i}>
                                        <td className="p-2 align-top font-medium">{m.herb || '未记录'}</td>
                                        <td className="p-2 align-top">{m.effects || '未记录'}</td>
                                        <td className="p-2 align-top">{(m.compounds?.length ? m.compounds.join('、') : '未记录')}</td>
                                        <td className="p-2 align-top">{(m.targets?.length ? m.targets.join('、') : '未记录')}</td>
                                        <td className="p-2 align-top">{(m.diseases?.length ? m.diseases.join('、') : '未记录')}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          )}

                          {mechanismParsed.disclaimer && (
                            <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{mechanismParsed.disclaimer}</p>
                          )}
                        </div>
                      )}

                      {/* ⑤ 成分性味/功效（#1 库内真值）+ synergy score */}
                      <div className="mt-[var(--space-apple-md)] space-y-[var(--space-apple-sm)]">
                        <h3 className="text-sm font-semibold text-[var(--text-primary)]">成分性味与功效（库内真值）</h3>
                        <ul className="space-y-1">
                          {ingredientList.map((ing) => {
                            const mech = getMechanism(ing.name);
                            return (
                              <li key={ing.name} className="text-sm text-[var(--text-secondary)]">
                                <span className="font-medium text-[var(--text-primary)]">{ing.name}</span>
                                {ing.dosage && ing.dosage !== '-' ? `（${ing.dosage}）` : ''}
                                ：性味 {mech?.property || '未记录'}；功效 {mech?.pharmacology || '未记录'}
                              </li>
                            );
                          })}
                        </ul>
                        {synergyParsed?.score !== null && synergyParsed?.score !== undefined && (
                          <p className="text-sm text-[var(--text-secondary)]"><span className="font-medium">协同评分：</span>{synergyParsed.score}</p>
                        )}
                      </div>

                      {/* #4 导出降级：组装研发报告 Markdown 复制到剪贴板（零后端依赖） */}
                      <div className="mt-[var(--space-apple-md)]">
                        <Button
                          variant="outline"
                          size="sm"
                          icon={<Copy size={14} aria-hidden="true" />}
                          onClick={copyResearchReport}
                          disabled={ingredientList.length === 0}
                        >
                          复制研发报告(Markdown)
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* ═══ #4 适配与禁忌（safety_check 真实结构 + 结构化方解禁忌，空列表诚实"未记录"）═══ */}
                  {(safetyParsed || mechanismParsed?.suitablePopulation || mechanismParsed?.explContraindications) && !isEditing && (
                    <div className="pt-[var(--space-apple-md)] border-t border-[var(--border-color)]">
                      <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-[var(--space-apple-sm)] flex items-center gap-2">
                        <Shield size={20} className="text-[var(--color-primary-text)]" aria-hidden="true" />
                        适配与禁忌
                      </h2>
                      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-4">
                        {/* 禁忌（contraindications） */}
                        <div className="rounded-[var(--radius-Apple-md)] p-[var(--space-apple-md)] border border-[var(--color-error-border)] bg-[var(--color-error-container)]/40">
                          <h3 className="text-sm font-semibold text-[var(--color-error-text)] mb-1 flex items-center gap-1">
                            <AlertOctagon size={14} aria-hidden="true" /> 禁忌（不适用人群/情况）
                          </h3>
                          {(safetyParsed?.contraindications.length ?? 0) > 0 ? (
                            <ul className="list-disc list-inside text-sm text-[var(--text-secondary)] space-y-0.5">
                              {safetyParsed?.contraindications.map((c, i) => <li key={i}>{c}</li>)}
                            </ul>
                          ) : mechanismParsed?.explContraindications ? (
                            <p className="text-sm text-[var(--text-secondary)]">{mechanismParsed.explContraindications}</p>
                          ) : (
                            <p className="text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">未记录</p>
                          )}
                        </div>
                        {/* 警示（warnings） */}
                        <div className="rounded-[var(--radius-Apple-md)] p-[var(--space-apple-md)] border border-[color:var(--color-warning-border,#e5c07b)] bg-[color:var(--color-warning-container,#fdf6e3)]/40">
                          <h3 className="text-sm font-semibold mb-1 flex items-center gap-1">
                            <Zap size={14} aria-hidden="true" /> 警示（注意事项）
                          </h3>
                          {(safetyParsed?.warnings.length ?? 0) > 0 ? (
                            <ul className="list-disc list-inside text-sm text-[var(--text-secondary)] space-y-0.5">
                              {safetyParsed?.warnings.map((w, i) => <li key={i}>{w}</li>)}
                            </ul>
                          ) : (
                            <p className="text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">未记录</p>
                          )}
                        </div>
                      </div>
                      {/* 适配人群（结构化方解） */}
                      {mechanismParsed?.suitablePopulation && (
                        <p className="text-sm text-[var(--text-secondary)] mt-[var(--space-apple-sm)]">
                          <span className="font-medium">适配人群：</span>{mechanismParsed.suitablePopulation}
                        </p>
                      )}
                      {/* 安全检查综合摘要 */}
                      {safetyParsed?.summary && (
                        <p className="text-sm text-[var(--text-secondary)] mt-[var(--space-apple-sm)]">
                          <span className="font-medium">安全检查摘要：</span>{safetyParsed.summary}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </TabsContent>
              {/* eslint-disable-next-line react-hooks/refs */}
              {renderedTabs.current.has('ingredients') && (
                <TabsContent value="ingredients">
                  <div className="space-y-4 pt-[var(--space-apple-md)]">
                    {/* 操作栏 */}
                    <div className="flex items-center justify-between">
                      <h2 className="text-lg font-semibold text-[var(--text-primary)] flex items-center gap-2">
                        <BarChart3 size={20} aria-hidden="true" />
                        成分列表
                        <Badge variant="neutral" size="sm">
                          {ingredientList.length} 种成分
                        </Badge>
                      </h2>
                      <div className="flex items-center gap-2">
                        {totalDosage !== null && (
                          <span className="text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                            总用量:{' '}
                            <strong className="text-[var(--text-primary)]">{totalDosage.toFixed(2)}g</strong>
                          </span>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={<Copy size={14} aria-hidden="true" />}
                          onClick={copyIngredientListToClipboard}
                          disabled={ingredientList.length === 0}
                        >
                          复制列表
                        </Button>
                      </div>
                    </div>

                    {ingredientList.length > 0 ? (
                      <>
                        {/* 成分表格 */}
                        <div className="overflow-x-auto rounded-[var(--radius-Apple-md)] border border-[var(--border-color)]">
                          <table className="w-full text-sm">
                            <thead className="bg-[var(--bg-tertiary)] border-b border-[var(--border-color)]">
                              <tr>
                                <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium w-12">#</th>
                                <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium">成分名称</th>
                                <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium">用量(g)</th>
                                <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium">占比(%)</th>
                                <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium">角色</th>
                                <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium">分类</th>
                                <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium">来源</th>
                                <th className="text-center p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium w-24">药食同源</th>
                                <th className="text-center p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium w-20">操作</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                              {ingredientList.map((ing, i) => (
                                <>
                                  <tr
                                    key={ing.name}
                                    className="hover:bg-[var(--bg-tertiary)]/50 transition-colors"
                                  >
                                    <td className="p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{i + 1}</td>
                                    <td className="p-[var(--space-apple-sm)] text-[var(--text-primary)] font-medium">{ing.name}</td>
                                    <td className="p-[var(--space-apple-sm)] text-[var(--text-secondary)]">{ing.dosage}</td>
                                    <td className="p-[var(--space-apple-sm)] text-[var(--text-secondary)]">{ing.percentage != null ? `${ing.percentage}%` : '-'}</td>
                                    <td className="p-[var(--space-apple-sm)] text-[var(--text-secondary)]">{ing.role || '-'}</td>
                                    <td className="p-[var(--space-apple-sm)] text-[var(--text-secondary)]">{ing.category}</td>
                                    <td className="p-[var(--space-apple-sm)] text-[var(--text-secondary)]">{ing.source}</td>
                                    <td className="p-[var(--space-apple-sm)] text-center">
                                      {ing.is_food_homology ? (
                                        <Badge variant="success" size="sm">
                                          是
                                        </Badge>
                                      ) : (
                                        <Badge variant="neutral" size="sm">
                                          否
                                        </Badge>
                                      )}
                                    </td>
                                    <td className="p-[var(--space-apple-sm)] text-center">
                                      <button
                                        onClick={() => toggleIngredientExpand(ing.name)}
                                        className="text-xs text-[var(--color-primary-text)] hover:text-[var(--color-primary-text)] transition-colors"
                                      >
                                        {expandedIngredients.has(ing.name) ? '收起' : '详情'}
                                      </button>
                                    </td>
                                  </tr>
                                  {/* 展开详情行 */}
                                  {expandedIngredients.has(ing.name) && (
                                    <tr key={`${ing.name}-detail`}>
                                      <td colSpan={9} className="p-[var(--space-apple-md)] bg-[var(--bg-tertiary)]">
                                        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 md:grid-cols-4 gap-4 text-xs">
                                          {(() => {
                                            const mech = getMechanism(ing.name);
                                            const cells: Array<{ label: string; value?: string }> = [
                                              { label: '性味归经', value: mech?.property },
                                              { label: '化学成分', value: mech?.chemistry },
                                              { label: '药理作用', value: mech?.pharmacology },
                                              { label: '注意事项', value: mech?.precaution },
                                            ];
                                            return cells.map((c) => (
                                              <div key={c.label}>
                                                <p className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mb-1">{c.label}</p>
                                                <p className={mech ? 'text-[var(--text-primary)]' : 'text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] italic'}>
                                                  {mechanismLoading && !mech ? '加载中…' : (c.value?.trim() ? c.value : '未记录')}
                                                </p>
                                              </div>
                                            ));
                                          })()}
                                        </div>
                                      </td>
                                    </tr>
                                  )}
                                </>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        {/* 成分可视化图表 */}
                        <div className="pt-[var(--space-apple-md)]">
                          <CompositionChart ingredients={ingredientList} />
                        </div>

                        {peptideList.length > 0 && (
                          <div className="pt-[var(--space-apple-md)]">
                            <h3 className="text-md font-semibold text-[var(--text-primary)] flex items-center gap-2 mb-[var(--space-apple-sm)]">
                              <Sparkles size={18} aria-hidden="true" />
                              食源肽候选
                              <Badge variant="neutral" size="sm">{peptideList.length}</Badge>
                            </h3>
                            <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mb-[var(--space-apple-sm)]">
                              以下肽由 AI 候选肽链路生成并保存进配方；活性/功能/机理按序列反查肽库（DFBP）真实数据关联，未收录项诚实标注。
                            </p>
                            <div className="overflow-x-auto rounded-[var(--radius-Apple-md)] border border-[var(--border-color)]">
                              <table className="w-full text-sm">
                                <thead className="bg-[var(--bg-tertiary)] border-b border-[var(--border-color)]">
                                  <tr>
                                    <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium w-12">#</th>
                                    <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium">肽名称</th>
                                    <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium">序列</th>
                                    <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium">活性类型</th>
                                    <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium">活性值</th>
                                    <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium">功能码</th>
                                    <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium">来源界</th>
                                    <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium">机理证据</th>
                                    <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium">来源蛋白</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                                  {peptideList.map((pep, idx) => {
                                    const hit = peptideLookup[pep.sequence];
                                    const known = Object.prototype.hasOwnProperty.call(peptideLookup, pep.sequence);
                                    const loading = peptideLookupLoading && !known;
                                    const kingdom = hit?.origin_kingdom ? (KINGDOM_LABEL[hit.origin_kingdom] || hit.origin_kingdom) : '未记录';
                                    const evidence = hit?.mechanism_evidence_level
                                      ? (MECH_EVIDENCE_LABEL[hit.mechanism_evidence_level] || hit.mechanism_evidence_level)
                                      : '未记录';
                                    const activityTypesText = Array.isArray(hit?.activityTypes)
                                      ? hit.activityTypes.join('、')
                                      : (typeof hit?.activityTypes === 'string' ? hit.activityTypes : '');
                                    const cells: string[] = hit
                                      ? [
                                          activityTypesText.trim() ? activityTypesText : '未记录',
                                          hit.activity_display?.trim() ? hit.activity_display : '未记录',
                                          hit.function_type?.trim() ? hit.function_type : '未记录',
                                          kingdom,
                                          evidence,
                                          hit.source?.trim() ? hit.source : '未记录',
                                        ]
                                      : [];
                                    return (
                                      <tr key={`${pep.name}-${pep.sequence}-${idx}`} className="hover:bg-[var(--bg-tertiary)]/50 transition-colors">
                                        <td className="p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{idx + 1}</td>
                                        <td className="p-[var(--space-apple-sm)] text-[var(--text-primary)] font-medium">{pep.name || '-'}</td>
                                        <td className="p-[var(--space-apple-sm)] text-[var(--text-secondary)] font-mono">{pep.sequence}</td>
                                        {loading ? (
                                          <td colSpan={6} className="p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] italic">肽库反查中…</td>
                                        ) : !hit ? (
                                          <td colSpan={6} className="p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] italic">肽库未收录</td>
                                        ) : (
                                          cells.map((v, ci) => (
                                            <td key={ci} className="p-[var(--space-apple-sm)] text-[var(--text-secondary)]">{v}</td>
                                          ))
                                        )}
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="py-[var(--space-apple-xl)] text-center text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                        <BarChart3 size={48} className="mx-auto mb-[var(--space-apple-sm)] opacity-50" aria-hidden="true" />
                        <p>暂无成分数据</p>
                      </div>
                    )}
                  </div>
                </TabsContent>
              )}

              {/* ═══════════════ Tab: 营养成分 ═══════════════ */}
              {/* eslint-disable-next-line react-hooks/refs */}
              {renderedTabs.current.has("nutrition") && (
                <TabsContent value="nutrition">
                  <div className="space-y-[var(--space-apple-lg)] pt-[var(--space-apple-md)]">
                    <h2 className="text-lg font-semibold text-[var(--text-primary)] flex items-center gap-2">
                      <Leaf size={20} aria-hidden="true" />
                      营养成分表
                      <Badge variant="neutral" size="sm">GB 28050-2025</Badge>
                    </h2>
                    
                    {/* 营养标签 */}
                    {nutritionLoading ? (
                      <div className="flex items-center justify-center py-[var(--space-apple-xl)]">
                        <span className="text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">加载营养数据中...</span>
                      </div>
                    ) : nutritionLabelData ? (
                      <>
                        <NutritionLabel data={nutritionLabelData} showServing />
                        
                        {/* NRV环形图 */}
                        {nutritionLabelData.label_items && nutritionLabelData.label_items.length > 0 && (
                          <NutritionNRVChart
                            items={nutritionLabelData.label_items
                              .filter((item: {nutrient: string; nrv_percent: number | null; unit: string}) => (item.nrv_percent ?? 0) > 0)
                              .map((item: {nutrient: string; nrv_percent: number | null; unit: string}) => ({
                                nutrient: item.nutrient,
                                nrv_percent: item.nrv_percent,
                                unit: item.unit,
                              }))}
                            size={100}
                            className="mt-[var(--space-apple-lg)]"
                          />
                        )}
                        
                        {/* 营养声称 */}
                        {nutritionLabelData.claims && nutritionLabelData.claims.length > 0 && (
                          <NutritionClaimBadges claims={nutritionLabelData.claims} className="mt-[var(--space-apple-md)]" />
                        )}
                        
                        {/* 合规提示 */}
                        {nutritionLabelData.warnings && nutritionLabelData.warnings.length > 0 && (
                          <div className="mt-[var(--space-apple-md)] p-[var(--space-apple-sm)] bg-[var(--color-warning-container)] rounded-[var(--radius-Apple-sm)]">
                            {nutritionLabelData.warnings.map((w: string, i: number) => (
                              <p key={i} className="text-sm text-[var(--color-warning-text)]">
                                ⚠ {w}
                              </p>
                            ))}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="py-[var(--space-apple-xl)] text-center text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                        <Leaf size={48} className="mx-auto mb-[var(--space-apple-sm)] opacity-50" aria-hidden="true" />
                        <p>暂无营养数据</p>
                        <p className="text-xs mt-1">请确保配方包含已知药材</p>
                      </div>
                    )}
                  </div>
                </TabsContent>
              )}

              {/* ═══════════════ Tab 3: 制作步骤 ═══════════════ */}
              {/* eslint-disable-next-line react-hooks/refs */}
              {renderedTabs.current.has('steps') && (
                <TabsContent value="steps">
                  <div className="space-y-4 pt-[var(--space-apple-md)]">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-lg font-semibold text-[var(--text-primary)] flex items-center gap-2">
                        <ListOrdered size={20} aria-hidden="true" />
                        制作步骤
                        <Badge variant="neutral" size="sm">
                          {displaySteps.length} 步
                        </Badge>
                      </h2>
                      {isEditing && (
                        <Button variant="secondary" size="sm" onClick={addStep} icon={<Plus size={14} aria-hidden="true" />}>
                          添加步骤
                        </Button>
                      )}
                    </div>

                    {displaySteps.length > 0 ? (
                      <div className="relative">
                        {/* 时间线连接线 */}
                        <div className="absolute left-6 top-8 bottom-8 w-0.5 bg-[var(--border-color)]" />

                        <div className="space-y-[var(--space-apple-lg)]">
                          {displaySteps.map((step, index) => (
                            <div key={index} className="relative flex gap-4 pl-[var(--space-apple-md)]">
                              {/* 时间线节点 */}
                              <div className="relative z-10 flex-shrink-0 w-12 h-12 rounded-[var(--radius-pill)] bg-[var(--color-primary-container)] border-4 border-[var(--border-color)] flex items-center justify-center">
                                <span className="text-sm font-bold text-[var(--color-primary-text)]">
                                  {step.step_number}
                                </span>
                              </div>

                              {/* 步骤内容卡片 */}
                              <div className="flex-1 rounded-[var(--radius-Apple-md)] border border-[var(--border-color)] bg-[var(--bg-secondary)] p-[var(--space-apple-md)] hover:shadow-md transition-shadow">
                                <div className="flex items-start justify-between mb-[var(--space-apple-sm)]">
                                  <h4 className="font-semibold text-[var(--text-primary)]">
                                    步骤 {step.step_number}
                                  </h4>
                                  <div className="flex items-center gap-2 text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                                    {step.temperature && (
                                      <span className="px-2 py-1 rounded-[var(--radius-pill)] bg-[var(--color-warning-container)] text-[var(--color-warning-text)]">
                                        <Thermometer className="w-3 h-3 inline mr-0.5" aria-hidden="true" />{step.temperature.min}-{step.temperature.max}
                                        {step.temperature.unit}
                                      </span>
                                    )}
                                    {step.duration && (
                                      <span className="px-2 py-1 rounded-[var(--radius-pill)] bg-[var(--color-secondary-container)] text-[var(--color-secondary-text)]">
                                        ⏱️ {step.duration.value}
                                        {step.duration.unit}
                                      </span>
                                    )}
                                    {isEditing && (
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => removeStep(index)}
                                        icon={<Trash2 size={14} aria-hidden="true" />}
                                        aria-label={`删除步骤 ${step.step_number}`}
                                      >
                                        删除
                                      </Button>
                                    )}
                                  </div>
                                </div>

                                {isEditing ? (
                                  <Textarea
                                    value={step.description ?? ''}
                                    onChange={(e) => updateStepField(index, e.target.value)}
                                    placeholder="填写该步骤的操作描述（如：小火煎煮 30 分钟）"
                                    rows={2}
                                  />
                                ) : (
                                  <p className="text-sm text-[var(--text-secondary)] leading-relaxed mb-[var(--space-apple-sm)]">
                                    {step.description}
                                  </p>
                                )}

                                <div className="flex items-center gap-4 text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                                  {step.equipment && <span><Wrench className="w-3 h-3 inline mr-0.5" aria-hidden="true" />设备: {step.equipment}</span>}
                                  {step.notes && <span><AlertOctagon className="w-3 h-3 inline mr-0.5" aria-hidden="true" />{step.notes}</span>}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="py-[var(--space-apple-xl)] text-center text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                        <ListOrdered size={48} className="mx-auto mb-[var(--space-apple-sm)] opacity-50" aria-hidden="true" />
                        <p>暂无制作步骤</p>
                        {isEditing && (
                          <Button variant="secondary" size="sm" onClick={addStep} icon={<Plus size={14} aria-hidden="true" />} className="mt-2">
                            添加步骤
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </TabsContent>
              )}

              {/* ═══════════════ Tab 4: 版本历史 ═══════════════ */}
              {/* eslint-disable-next-line react-hooks/refs */}
              {renderedTabs.current.has('versions') && (
                <TabsContent value="versions">
                  <div className="space-y-4 pt-[var(--space-apple-md)]">
                    <h2 className="text-lg font-semibold text-[var(--text-primary)] flex items-center gap-2">
                      <GitBranch size={20} aria-hidden="true" />
                      版本历史
                      <Badge variant="neutral" size="sm">
                        {versions?.length || 0} 个版本
                      </Badge>
                    </h2>

                    {versions && versions.length > 0 ? (
                      <div className="relative">
                        {/* 时间线 */}
                        <div className="absolute left-6 top-[var(--space-apple-lg)] bottom-6 w-0.5 bg-[var(--border-color)]" />

                        <div className="space-y-4">
                          {versions.map((v) => (
                            <div key={v.id} className="relative flex gap-4 pl-[var(--space-apple-md)]">
                              {/* 版本节点 */}
                              <div
                                className={cn(
                                  'relative z-10 flex-shrink-0 w-12 h-12 rounded-[var(--radius-pill)] border-4 border-[var(--border-color)] flex items-center justify-center',
                                  v.is_current
                                    ? 'bg-primary-container text-[var(--color-primary)]'
                                    : 'bg-[var(--bg-tertiary)] text-[var(--text-muted)]',
                                )}
                              >
                                <GitBranch size={16} aria-hidden="true" />
                              </div>

                              {/* 版本内容 */}
                              <div
                                className={cn(
                                  'flex-1 rounded-[var(--radius-Apple-md)] border p-[var(--space-apple-md)]',
                                  v.is_current
                                    ? 'border-[var(--color-primary-border)] bg-[var(--color-primary-container)]'
                                    : 'border-[var(--border-color)] bg-[var(--bg-secondary)]',
                                )}
                              >
                                <div className="flex items-start justify-between mb-[var(--space-apple-sm)]">
                                  <div className="flex items-center gap-[var(--space-apple-sm)]">
                                    <span className="font-bold text-[var(--text-primary)]">
                                      v{v.version_number || v.version_label}
                                    </span>
                                    {v.is_current && (
                                      <Badge variant="success" size="sm">
                                        当前版本
                                      </Badge>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                                      {new Date(v.created_at).toLocaleString('zh-CN')}
                                    </span>
                                    <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                                      by {v.changed_by_name || v.changed_by || '-'}
                                    </span>
                                  </div>
                                </div>

                                {v.change_summary && (
                                  <p className="text-sm text-[var(--text-secondary)] mb-[var(--space-apple-sm)]">{v.change_summary}</p>
                                )}

                                <div className="flex items-center gap-2">
                                  {/* 对比按钮 */}
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    icon={<GitCompare size={12} aria-hidden="true" />}
                                    onClick={() => {
                                      setSelectingDiffSide('left');
                                      setDiffLeftVersion({
                                        id: Number(v.id),
                                        version: String(v.version_number || v.version_label),
                                        snapshot: v.snapshot,
                                        created_at: v.created_at,
                                        change_summary: v.change_summary || undefined,
                                      });
                                      setShowVersionDiff(true);
                                    }}
                                  >
                                    对比
                                  </Button>

                                  {/* 回滚按钮（非当前版本才显示）*/}
                                  {!v.is_current && canEdit && has(FormulaPermission.MANAGE) && (
                                    <Button
                                      variant="danger"
                                      size="sm"
                                      icon={<History size={12} aria-hidden="true" />}
                                      onClick={async () => {
                                        if (
                                          !confirm(
                                            `确定要回滚到版本 v${v.version_number || v.version_label} 吗？此操作不可撤销。`,
                                          )
                                        ) {
                                          return;
                                        }
                                        try {
                                          await import('@/api/formula').then((m) =>
                                            m.formulaApi.rollbackToVersion(formulaId, String(v.id)),
                                          );
                                          qc.invalidateQueries({ queryKey: ['formula', formulaId] });
                                          qc.invalidateQueries({ queryKey: ['formula-versions', formulaId] });
                                          addToast({
                                            type: 'success',
                                            message: `已回滚到版本 v${v.version_number || v.version_label}`,
                                          });

                                          logger.info('版本回滚成功', { formula_id: formulaId, version: v.version_number });
                                        } catch (error: unknown) {
                                          const message = getErrorMessage(error) === '发生未知错误' ? '回滚失败' : getErrorMessage(error);
                                          addToast({ type: 'error', message });
                                          logger.error('版本回滚失败', { formula_id: formulaId, error: message });
                                        }
                                      }}
                                    >
                                      回滚到此版本
                                    </Button>
                                  )}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="py-[var(--space-apple-xl)] text-center text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                        <GitBranch size={48} className="mx-auto mb-[var(--space-apple-sm)] opacity-50" aria-hidden="true" />
                        <p>暂无版本记录</p>
                      </div>
                    )}
                  </div>
                </TabsContent>
              )}

              {/* ═══════════════ Tab 5: 相关推荐 ═══════════════ */}
              {/* eslint-disable-next-line react-hooks/refs */}
              {renderedTabs.current.has('recommendations') && (
                <TabsContent value="recommendations">
                  <div className="space-y-4 pt-[var(--space-apple-md)]">
                    <div className="flex items-center justify-between">
                      <h2 className="text-lg font-semibold text-[var(--text-primary)] flex items-center gap-2">
                        <Sparkles size={20} aria-hidden="true" />
                        相关推荐
                        {recommendations.length > 0 && (
                          <Badge variant="neutral" size="sm">
                            {recommendations.length} 个推荐
                          </Badge>
                        )}
                      </h2>
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={<RefreshCw size={14} aria-hidden="true" />}
                        onClick={loadRecommendations}
                        loading={loadingRecommendations}
                      >
                        换一批
                      </Button>
                    </div>

                    {recommendations.length > 0 ? (
                      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-3 gap-4">
                        {recommendations.map((rec) => (
                          <Link
                            key={rec.id}
                            to={`/formulas/${rec.id}`}
                            className="block rounded-[var(--radius-Apple-md)] border border-[var(--border-color)] bg-[var(--bg-secondary)] p-[var(--space-apple-md)] hover:shadow-lg hover:border-[var(--color-primary-border)] transition-all"
                          >
                            {/* 推荐头部 */}
                            <div className="flex items-start justify-between mb-[var(--space-apple-sm)]">
                              <h4 className="font-semibold text-[var(--text-primary)] line-clamp-2">{rec.name}</h4>
                              <div className="flex-shrink-0 ml-2 px-2 py-1 rounded-[var(--radius-pill)] bg-[var(--color-primary-container)] text-[var(--color-primary-text)] text-xs font-bold">
                                {Math.round(rec.score * 100)}%
                              </div>
                            </div>

                            {/* 匹配点标签 */}
                            <div className="flex flex-wrap gap-1 mb-[var(--space-apple-sm)]">
                              {rec.effects.slice(0, 3).map((effect) => (
                                <Badge key={effect} variant="info" size="sm">
                                  {effect}
                                </Badge>
                              ))}
                              {rec.effects.length > 3 && (
                                <Badge variant="neutral" size="sm">
                                  +{rec.effects.length - 3}
                                </Badge>
                              )}
                            </div>

                            {/* 关键成分预览 */}
                            <div className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] space-y-1">
                              <p className="font-medium text-[var(--text-secondary)]">关键成分:</p>
                              <div className="flex flex-wrap gap-1">
                                {rec.ingredients.slice(0, 4).map((ing) => (
                                  <span key={ing.name} className="px-1.5 py-0.5 rounded-[var(--radius-Apple-sm)] bg-[var(--bg-tertiary)]">
                                    {ing.name}
                                  </span>
                                ))}
                              </div>
                            </div>
                          </Link>
                        ))}
                      </div>
                    ) : (
                      <div className="py-[var(--space-apple-xl)] text-center text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                        <Sparkles size={48} className="mx-auto mb-[var(--space-apple-sm)] opacity-50" aria-hidden="true" />
                        <p className="mb-[var(--space-apple-sm)]">暂无推荐数据</p>
                        <p className="text-xs">点击"换一批"按钮加载相关推荐</p>
                      </div>
                    )}
                  </div>
                </TabsContent>
              )}

              {/* ═══════════════ Tab: 可解释性 ═══════════════ */}
              <TabsContent value="explainability">
                <div className="space-y-4 pt-[var(--space-apple-md)]">
                  <div className="flex items-center gap-2">
                    <FileText size={20} className="text-[var(--color-accent-text)]" aria-hidden="true" />
                    <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                      配方可解释性报告
                    </h2>
                  </div>

                  {!((formula.target_effects || formula.targetEffects) as string[])?.length ? (
                    <div className="p-[var(--space-apple-lg)] rounded-[var(--radius-Apple-md)] bg-[var(--bg-tertiary)] text-center text-[var(--text-muted)]">
                      请先设置目标功效以生成解释报告
                    </div>
                  ) : (
                    <>
                      {/* 实时合规状态 */}
                      <ComplianceCheckSection
                        ingredients={ingredientList.map((i) => ({
                          name: i.name,
                          dosage_mg: i.dosage || 0,
                        }))}
                        targetEffects={(formula.target_effects || formula.targetEffects) as string[]}
                      />

                      {/* 可解释性报告 */}
                      <ExplainabilityReportSection
                        formulaName={formula.name || '未命名配方'}
                        ingredients={ingredientList.map((i) => ({
                          name: i.name,
                          dosage_mg: i.dosage || 0,
                        }))}
                        targetEffects={(formula.target_effects || formula.targetEffects) as string[]}
                      />

                      {/* 导出报告 */}
                      <ReportExportPanel
                        report={undefined}
                        formulaName={formula.name || '未命名配方'}
                        ingredients={ingredientList.map((i) => ({
                          name: i.name,
                          dosage_mg: i.dosage || 0,
                        }))}
                        targetEffects={(formula.target_effects || formula.targetEffects) as string[]}
                      />
                    </>
                  )}
                </div>
              </TabsContent>
              {/* ═══════════════ Tab: 深度分析 ═══════════════ */}
              <TabsContent value="analysis">
                <div className="space-y-4 pt-[var(--space-apple-md)]">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <FlaskConical size={20} className="text-[var(--color-accent-text)]" aria-hidden="true" />
                      <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                        配方深度分析
                      </h2>
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      icon={<RefreshCw size={14} aria-hidden="true" />}
                      disabled={isAnalyzing || !ingredientList.length}
                      onClick={runAllAnalyses}
                    >
                      {isAnalyzing ? '分析中...' : '运行所有分析'}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<Zap size={14} aria-hidden="true" />}
                      disabled={isOptimizing || !ingredientList.length}
                      onClick={runOptimizeLP}
                    >
                      {isOptimizing ? '优化中...' : '配比优化'}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      icon={<Download size={14} aria-hidden="true" />}
                      disabled={isExporting}
                      onClick={() => runExportFormula('pdf')}
                    >
                      导出 PDF
                    </Button>
                  </div>

                  {/* LP 配比优化约束输入：让"配比优化"按用户自身总剂量/成本预算重优化
                      （后端 /optimize/lp 端点本就支持这两参数，此前前端硬编码 100、不传成本上限）。 */}
                  <div className="mt-[var(--space-apple-sm)] flex flex-wrap items-center gap-[var(--space-apple-sm)]">
                    <label className="flex items-center gap-1 text-xs text-[var(--color-text-secondary)]">
                      总剂量(g)
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={lpDosage}
                        onChange={(e) => setLpDosage(e.target.value)}
                        className="w-20 px-2 py-1 text-xs rounded-[var(--radius-Apple-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-primary)]"
                        aria-label="LP 优化总剂量(克)"
                        placeholder="100"
                      />
                    </label>
                    <label className="flex items-center gap-1 text-xs text-[var(--color-text-secondary)]">
                      成本上限(元，可选)
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        value={lpMaxCost}
                        onChange={(e) => setLpMaxCost(e.target.value)}
                        className="w-24 px-2 py-1 text-xs rounded-[var(--radius-Apple-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-primary)]"
                        aria-label="LP 优化成本上限(元)，留空不限制"
                        placeholder="不限制"
                      />
                    </label>
                  </div>

                  {!ingredientList.length && (
                    <div className="p-[var(--space-apple-md)] rounded-[var(--radius-Apple-md)] bg-[var(--color-warning-container)] border border-[var(--color-warning-border)]">
                      <p className="text-sm text-[var(--color-warning-text)]">
                        请先添加成分后运行深度分析
                      </p>
                    </div>
                  )}

                  {/* 协同效应 */}
                  <AnalysisCard
                    title="协同效应分析"
                    icon={<TestTubes size={16} aria-hidden="true" />}
                    result={analysisSynergy}
                    loading={isAnalyzing}
                    onRun={() => {
                      runAnalysis('synergy');
                    }}
                  >
                    {analysisSynergy && renderSynergyResult(analysisSynergy)}
                  </AnalysisCard>

                  {/* 稳定性预测 */}
                  <AnalysisCard
                    title="稳定性预测"
                    icon={<Thermometer size={16} aria-hidden="true" />}
                    result={analysisStability}
                    loading={isAnalyzing}
                    onRun={() => runAnalysis('stability')}
                  >
                    {analysisStability && renderStabilityResult(analysisStability)}
                  </AnalysisCard>

                  {/* 风味预测 */}
                  <AnalysisCard
                    title="风味预测"
                    icon={<Zap size={16} aria-hidden="true" />}
                    result={analysisTaste}
                    loading={isAnalyzing}
                    onRun={() => runAnalysis('taste')}
                  >
                    {analysisTaste && renderTasteResult(analysisTaste)}
                  </AnalysisCard>

                  {/* 效果预测 */}
                  <AnalysisCard
                    title="效果预测 (PK/PD)"
                    icon={<Activity size={16} aria-hidden="true" />}
                    result={analysisEffect}
                    loading={isAnalyzing}
                    onRun={() => runAnalysis('effect')}
                  >
                    {analysisEffect && renderEffectResult(analysisEffect)}
                  </AnalysisCard>

                  {/* 兼容性检测 */}
                  <AnalysisCard
                    title="兼容性检测"
                    icon={<CheckCircle2 size={16} aria-hidden="true" />}
                    result={analysisCompat}
                    loading={isAnalyzing}
                    onRun={() => runAnalysis('compat')}
                  >
                    {analysisCompat && renderCompatResult(analysisCompat)}
                  </AnalysisCard>

                  {/* 安全检查 */}
                  <AnalysisCard
                    title="安全检查"
                    icon={<Shield size={16} aria-hidden="true" />}
                    result={analysisSafety}
                    loading={isAnalyzing}
                    onRun={() => runAnalysis('safety')}
                  >
                    {analysisSafety && renderSafetyResult(analysisSafety)}
                  </AnalysisCard>

                  {/* AI 生成时循证溯源快照（#2：保存时落库的 GA 多目标评分 + RAG 引用）
                      真循证——展示当初生成时真实计算的评分与知识库引用，非详情页重算。
                      仅在配方确有此快照时展示（旧配方/手动配方无此数据则不渲染，诚实缺省）。 */}
                  {aiRecParsed && (
                    <div className="mt-[var(--space-apple-md)] p-[var(--space-apple-md)] rounded-[var(--radius-Apple-md)] bg-[var(--color-surface)] border border-[var(--color-border)]">
                      <h3 className="text-sm font-medium text-[var(--text-primary)] mb-[var(--space-apple-sm)] flex items-center gap-1">
                        <Sparkles size={14} aria-hidden="true" />
                        AI 生成循证快照
                        {aiRecParsed.generatedBy && (
                          <span className="text-xs font-normal text-[var(--text-secondary)]">
                            （引擎：{aiRecParsed.generatedBy}）
                          </span>
                        )}
                      </h3>
                      {aiRecParsed.hasScores && (
                        <div className="grid grid-cols-2 min-[480px]:grid-cols-3 gap-[var(--space-apple-sm)] text-sm">
                          {([
                            ['功效', aiRecParsed.scores.efficacy],
                            ['成本', aiRecParsed.scores.cost],
                            ['口感', aiRecParsed.scores.taste],
                            ['稳定性', aiRecParsed.scores.stability],
                            ['综合', aiRecParsed.scores.overall],
                            ['协同', aiRecParsed.scores.synergy],
                          ] as Array<[string, number | null]>).map(([label, val]) => (
                            <div key={label}>
                              <span className="text-[var(--text-secondary)]">{label}:</span>
                              <span className="font-bold ml-1">
                                {val !== null ? val.toFixed(2) : '—'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                      {aiRecParsed.rag && (
                        <div className="mt-[var(--space-apple-sm)] text-xs text-[var(--text-secondary)]">
                          <p className="font-medium text-[var(--text-primary)] mb-1">知识库引用（RAG）</p>
                          <pre className="whitespace-pre-wrap break-words max-h-40 overflow-y-auto p-[var(--space-apple-sm)] rounded-[var(--radius-Apple-sm)] bg-[var(--color-surface-secondary,transparent)] border border-[var(--color-border)]">
                            {JSON.stringify(aiRecParsed.rag, null, 2)}
                          </pre>
                        </div>
                      )}
                      {aiRecParsed.generatedAt && (
                        <p className="mt-[var(--space-apple-sm)] text-xs text-[var(--text-secondary)]">
                          生成时间：{aiRecParsed.generatedAt}
                        </p>
                      )}
                    </div>
                  )}

                  {/* 配比优化结果 */}
                  {optimizationResult && (
                    <div className="mt-[var(--space-apple-md)] p-[var(--space-apple-md)] rounded-[var(--radius-Apple-md)] bg-[var(--color-accent-container)] border border-[var(--color-accent-border)]">
                      <h3 className="text-sm font-medium text-[var(--color-accent-text)] mb-[var(--space-apple-sm)]">
                        配比优化结果
                      </h3>
                      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 md:grid-cols-4 gap-[var(--space-apple-sm)] text-sm">
                        <div>
                          <span className="text-[var(--color-accent-text)]">总成本:</span>
                          <span className="font-bold ml-1">{optimizationResult.min_cost?.toFixed(2)} 元</span>
                        </div>
                        <div>
                          <span className="text-[var(--color-accent-text)]">求解时间:</span>
                          <span className="font-bold ml-1">{optimizationResult.solve_time_ms?.toFixed(0)} ms</span>
                        </div>
                        <div>
                          <span className="text-[var(--color-accent-text)]">可行解:</span>
                          <span className={`font-bold ml-1 ${optimizationResult.feasible ? 'text-[var(--color-success-text)]' : 'text-[var(--color-error-text)]'}`}>
                            {optimizationResult.feasible ? '是' : '否'}
                          </span>
                        </div>
                        <div>
                          <span className="text-[var(--color-accent-text)]">成分数:</span>
                          <span className="font-bold ml-1">{optimizationResult.ratios?.length ?? 0}</span>
                        </div>
                      </div>
                      {optimizationResult.ratios?.length > 0 && (
                        <div className="mt-[var(--space-apple-sm)] space-y-1">
                          <p className="text-xs text-[var(--color-accent-text)]">最优配比:</p>
                          {optimizationResult.ratios.slice(0, 5).map((r, i) => (
                            <div key={i} className="flex items-center gap-2 text-xs">
                              <span className="w-24 truncate">{r.ingredient}</span>
                              <span className="text-[var(--color-accent-text)]">{r.dosage_g?.toFixed(1)}g</span>
                              <span className="text-[var(--color-accent-text)]">({r.percentage?.toFixed(1)}%)</span>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="mt-[var(--space-apple-sm)] flex gap-2">
                        <Button
                          variant="primary"
                          size="sm"
                          icon={<CheckCircle2 size={14} aria-hidden="true" />}
                          disabled={isOptimizing}
                          onClick={runApplyOptimization}
                        >
                          {isOptimizing ? '应用中...' : '应用到配方'}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          icon={<Save size={14} aria-hidden="true" />}
                          onClick={() => runSaveAnalysis('optimization', optimizationResult)}
                        >
                          保存结果
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              </TabsContent>
            </div>
          </Tabs>
        </CardContent>
      </Card>

      {/* 审核区域（保留原有功能，放在 Tabs 外面）*/}
      {canReview && (
        <Card className="!border-[var(--color-warning-border)]">
          <CardHeader>
            <div className="flex items-center gap-[var(--space-apple-sm)]">
              <div className="w-10 h-10 rounded-[var(--radius-Apple-md)] bg-[var(--color-warning-container)] flex items-center justify-center">
                <MessageSquare size={20} className="text-[var(--color-warning-text)]" aria-hidden="true" />
              </div>
              <div>
                <CardTitle as="h2">配方审核</CardTitle>
                <CardDescription>请仔细审阅配方后给出审核意见</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <Textarea
              value={reviewNotes}
              onChange={(e) => setReviewNotes(e.target.value)}
              placeholder="请输入审核备注（必填）..."
              rows={3}
              error={
                reviewAction === 'approve' && !reviewNotes.trim()
                  ? '请填写审核备注'
                  : reviewAction === 'reject' && !reviewNotes.trim()
                    ? '请填写驳回原因'
                    : undefined
              }
            />
          </CardContent>
          <CardFooter className="justify-end gap-[var(--space-apple-sm)]">
            <Button
              variant="danger"
              icon={<XCircle size={16} aria-hidden="true" />}
              onClick={() => handleReview(false)}
              loading={reviewMut.isPending}
            >
              驳回
            </Button>
            <Button icon={<CheckCircle2 size={16} aria-hidden="true" />} onClick={() => handleReview(true)} loading={reviewMut.isPending}>
              通过
            </Button>
          </CardFooter>
        </Card>
      )}

      {/* 评论区（保留原有功能）*/}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-[var(--space-apple-sm)]">
            <div className="w-8 h-8 rounded-[var(--radius-Apple-sm)] bg-[var(--bg-tertiary)] flex items-center justify-center">
              <MessageSquare size={16} className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]" aria-hidden="true" />
            </div>
            <CardTitle as="h2">评论</CardTitle>
            <Badge variant="neutral" size="sm">
              {commentsData?.total ?? 0}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="pt-0 space-y-4">
          {/* 发表评论 */}
          <div className="flex gap-[var(--space-apple-sm)]">
            <div className="w-8 h-8 rounded-[var(--radius-pill)] bg-[var(--color-primary-container)] flex items-center justify-center text-[var(--color-primary-text)] text-xs font-bold shrink-0 mt-0.5">
              {user?.fullName?.[0] ?? user?.username?.[0]?.toUpperCase() ?? 'U'}
            </div>
            <div className="flex-1">
              <Textarea
                value={replyTo ? `@... ` : commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder={replyTo ? '回复评论...' : '发表评论...'}
                rows={2}
                className="!text-sm"
              />
              <div className="flex items-center justify-between mt-[var(--space-apple-sm)]">
                {replyTo && (
                  <button
                    onClick={() => setReplyTo(null)}
                    className="text-xs text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
                  >
                    取消回复
                  </button>
                )}
                <div className="ml-auto">
                  <Button
                    size="sm"
                    onClick={() => createCommentMut.mutate({ content: commentText, parent_id: replyTo || undefined })}
                    loading={createCommentMut.isPending}
                    disabled={!commentText.trim()}
                  >
                    发表
                  </Button>
                </div>
              </div>
            </div>
          </div>

          {/* 评论列表 */}
          {commentsLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : commentsData?.items && commentsData.items.length > 0 ? (
            <div className="space-y-[var(--space-apple-sm)]">
              {commentsData.items.map((comment: Comment) => (
                <CommentItem
                  key={comment.id}
                  comment={comment}
                  currentUserId={user?.id}
                  onDelete={(id) => deleteCommentMut.mutate(id)}
                  onReply={(id) => {
                    setReplyTo(id);
                    setCommentText('');
                  }}
                  expanded={expandedReplies.has(comment.id)}
                  onToggle={() => toggleReplies(comment.id)}
                />
              ))}
            </div>
          ) : (
            <div className="py-[var(--space-apple-lg)] text-center text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">暂无评论，成为第一个评论者</div>
          )}
        </CardContent>
      </Card>

      {/* 活动时间线（保留原有功能）*/}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-[var(--space-apple-sm)]">
            <div className="w-8 h-8 rounded-[var(--radius-Apple-sm)] bg-[var(--bg-tertiary)] flex items-center justify-center">
              <Clock size={16} className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]" aria-hidden="true" />
            </div>
            <CardTitle as="h2">活动时间线</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          <ActivityTimeline activities={timeline} />
        </CardContent>
      </Card>

      {/* 关联实验 */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-[var(--space-apple-sm)]">
              <div className="w-8 h-8 rounded-[var(--radius-Apple-sm)] bg-[var(--color-accent-container)] flex items-center justify-center">
                <TestTubes size={16} className="text-[var(--color-accent-text)]" aria-hidden="true" />
              </div>
              <CardTitle as="h2">关联实验</CardTitle>
              {experiments.length > 0 && (
                <Badge variant="neutral" size="sm">{experiments.length}</Badge>
              )}
            </div>
            <Link to={`/experiments/new?formula_id=${formulaId}`}>
              <Button variant="ghost" size="sm" icon={<Plus size={14} aria-hidden="true" />}>
                新建实验
              </Button>
            </Link>
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          {experiments.length === 0 ? (
            <div className="text-center py-[var(--space-apple-xl)]">
              <TestTubes size={32} className="mx-auto text-[var(--text-muted)] mb-[var(--space-apple-sm)]" aria-hidden="true" />
              <p className="text-sm text-[var(--text-muted)]">暂无关联实验</p>
              <p className="text-xs text-[var(--text-muted)] mt-1">创建实验来验证此配方的效果</p>
              <Link to={`/experiments/new?formula_id=${formulaId}`} className="mt-[var(--space-apple-sm)] inline-block">
                <Button size="sm" variant="secondary" icon={<Plus size={12} aria-hidden="true" />}>
                  从此配方创建实验
                </Button>
              </Link>
            </div>
          ) : (
            <div className="space-y-[var(--space-apple-sm)]">
              {experiments.map((exp) => (
                <Link
                  key={exp.id}
                  to={`/experiments/${exp.id}`}
                  className="flex items-center gap-[var(--space-apple-sm)] p-[var(--space-apple-sm)] rounded-[var(--radius-Apple-md)] border border-[var(--border-color)] hover:border-[var(--color-accent-text)] hover:bg-[var(--color-accent-container)] transition-all group"
                >
                  <div className="w-8 h-8 rounded-[var(--radius-Apple-sm)] bg-[var(--color-accent-container)] flex items-center justify-center shrink-0">
                    <TestTubes size={14} className="text-[var(--color-accent-text)]" aria-hidden="true" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-[var(--text-primary)] group-hover:text-[var(--color-accent-text)] transition-colors truncate">
                      {exp.title}
                    </p>
                    <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{exp.code}</p>
                  </div>
                  <StatusBadge status={exp.status} />
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 增强删除确认对话框 */}
      <Modal
        open={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        title="确认删除配方"
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <Alert variant="destructive">此操作不可撤销！删除后所有相关数据将被永久移除。</Alert>

          <div className="rounded-[var(--radius-Apple-sm)] bg-[var(--color-error-container)] border border-[var(--color-error-border)] p-[var(--space-apple-md)]">
            <p className="font-semibold text-[var(--color-error-text)] mb-[var(--space-apple-sm)]">将要删除的配方：</p>
            <p className="text-[var(--color-error-text)] font-mono text-sm bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-sm)] px-2 py-1">
              {formula.name}
            </p>
          </div>

          {/* 关联影响提示 */}
          <div className="text-sm text-[var(--text-secondary)] space-y-1">
            <p className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-[var(--radius-pill)] bg-[var(--color-warning-container)]" />
              同时删除关联的 {commentsData?.total ?? 0} 条评论
            </p>
            <p className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-[var(--radius-pill)] bg-[var(--color-warning-container)]" />
              清除所有分析记录和版本历史
            </p>
          </div>

          {/* 确认方式：输入配方名称或勾选确认框 */}
          <div className="space-y-[var(--space-apple-sm)] pt-[var(--space-apple-sm)] border-t border-[var(--border-color)]">
            <label className="flex items-center gap-2 cursor-pointer min-h-[44px]">
              <Checkbox checked={deleteConfirmed} onCheckedChange={(checked) => setDeleteConfirmed(checked === true)} aria-label="我已了解此操作的后果，确认删除" />
              <span className="text-sm text-[var(--text-primary)]">我已了解此操作的后果，确认删除</span>
            </label>

            <div className="space-y-1">
              <label className="text-sm font-medium text-[var(--text-primary)]">请输入配方名称以确认：</label>
              <Input
                value={deleteInputValue}
                onChange={(e) => setDeleteInputValue(e.target.value)}
                placeholder={`输入 "${formula.name}" 确认`}
                error={deleteInputValue && deleteInputValue !== formula.name ? '输入的名称不匹配' : undefined}
              />
            </div>
          </div>

          <div className="flex justify-end gap-[var(--space-apple-sm)] pt-[var(--space-apple-md)]">
            <Button variant="ghost" onClick={() => setShowDeleteConfirm(false)}>
              取消
            </Button>
            <Button
              variant="danger"
              icon={<Trash2 size={16} aria-hidden="true" />}
              onClick={handleDelete}
              disabled={!deleteConfirmed || deleteInputValue !== formula.name}
            >
              确认删除
            </Button>
          </div>
        </div>
      </Modal>

      {/* 配方对比 Modal */}
      <Modal
        open={showCompare}
        onClose={() => {
          setShowCompare(false);
          setCompareId(null);
        }}
        title="配方对比"
        maxWidth="max-w-4xl"
      >
        <FormulaCompare leftId={compareId} rightId={null} />
      </Modal>

      {/* 配方分享 Modal */}
      <ShareFormula
        formulaId={formulaId}
        formulaName={formula?.name || ''}
        open={showShare}
        onClose={() => setShowShare(false)}
      />

      {/* 版本对比 Modal */}
      <Modal
        open={showVersionDiff}
        onClose={() => {
          setShowVersionDiff(false);
          setSelectingDiffSide(null);
        }}
        title="版本对比"
        maxWidth="max-w-4xl"
      >
        {selectingDiffSide ? (
          <div className="space-y-4">
            <p className="text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
              选择要对比的版本（当前选择：
              {selectingDiffSide === 'left'
                ? diffLeftVersion
                  ? `v${diffLeftVersion.version}`
                  : ''
                : diffRightVersion
                  ? `v${diffRightVersion.version}`
                  : ''}
              ）
            </p>
            <div className="space-y-[var(--space-apple-sm)] max-h-64 overflow-y-auto">
              {versions
                ?.filter(
                  (v) =>
                    String(v.id) !== String(selectingDiffSide === 'left' ? diffLeftVersion?.id : diffRightVersion?.id),
                )
                .map((v) => (
                  <button
                    key={v.id}
                    onClick={() => {
                      if (selectingDiffSide === 'left') {
                        setDiffRightVersion({
                          id: Number(v.id),
                          version: String(v.version_number || v.version_label),
                          snapshot: v.snapshot,
                          created_at: v.created_at,
                          change_summary: v.change_summary || undefined,
                        });
                      } else {
                        setDiffLeftVersion({
                          id: Number(v.id),
                          version: String(v.version_number || v.version_label),
                          snapshot: v.snapshot,
                          created_at: v.created_at,
                          change_summary: v.change_summary || undefined,
                        });
                      }
                      setSelectingDiffSide(null);
                    }}
                    className="w-full text-left px-3 py-2 rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)] hover:bg-[var(--bg-tertiary)] transition-colors"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-[var(--text-primary)]">
                        v{v.version_number || v.version_label}
                      </span>
                      <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                        {new Date(v.created_at).toLocaleDateString('zh-CN')}
                      </span>
                    </div>
                    {v.change_summary && <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mt-0.5">{v.change_summary}</p>}
                  </button>
                ))}
            </div>
            <div className="flex justify-end">
              <Button variant="ghost" size="sm" onClick={() => setSelectingDiffSide(null)}>
                取消
              </Button>
            </div>
          </div>
        ) : (
          <VersionDiffViewer leftVersion={diffLeftVersion} rightVersion={diffRightVersion} />
        )}
      </Modal>
    </div>
  );
}

// ── 子组件：合规检查区块 ──────────────────────────────────