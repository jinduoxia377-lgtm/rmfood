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
  ChevronDown,
  ChevronUp,
  Table2,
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
import OperationLogPanel from './components/OperationLogPanel';
import { ReportExportPanel } from '@/components/report/ReportExportPanel';
import { usePageTitle } from '@/hooks/usePageTitle';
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

/** composition.peptides 单项结构（GenerateTab 保存路径：{name, sequence}[]） */
interface _CompositionPeptide {
  name: string;
  sequence: string;
}

export default function FormulaDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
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

  // 推荐数据（Tab 5）—— 后端返回成分类推荐，卡片带 kind 标记路由语义
  const [recommendations, setRecommendations] = useState<
    {
      id: string;
      kind: 'ingredient';
      name: string;
      /** 归一化到 0~1 的展示分 */
      score: number;
      ingredients: { name: string; dosage: string }[];
      /** 标签（由后端 match_reasons 映射） */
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
  // 操作日志面板（复用列表页 OperationLogPanel，传 targetId 做配方级过滤）
  const [showLogPanel, setShowLogPanel] = useState(false);
  // 分析历史读回一次性守卫（避免 StrictMode/依赖变化重复请求 history）
  const analysisHistoryLoaded = useRef(false);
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
  // 安全检查逐味溯源表折叠状态（动态 safety_check.per_ingredient 展示）
  const [showSafetyTrace, setShowSafetyTrace] = useState(false);

  // QueryClient
  const qc = useQueryClient();

  // Toast hook
  const { addToast } = useToast();

  // 数据获取
  const { data: formula, isLoading } = useFormula(formulaId);
  // 标签页标题：配方名 · 配方详情 · 莱茵分子
  usePageTitle(formula?.name);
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
    summaryText: string;
    warnings: string[];
    localizedWarnings: { name: string; label: string }[];
    contraindications: string[];
    items: { name: string; status: string; detail: string }[];
    perIngredient: {
      name: string;
      amount: number | null;
      unit: string | null;
      unitLabel: string;
      matchedName: string | null;
      foodHomology: unknown;
      safeMax: number | null;
      doseCheck: string;
    }[];
    dataSufficient: boolean | null;
    generatedBy: string | null;
  } | null => {
    if (!formula?.safety_check || typeof formula.safety_check !== 'object') return null;
    const sc = formula.safety_check as Record<string, unknown>;
    const toStringList = (v: unknown): string[] =>
      Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0) : [];
    const warnings = toStringList(sc.warnings);
    // 禁忌免责声明由前端 t() 生成（i18n）：后端不再注入中文禁忌。
    const disclaimer = t('pages.formula.safety.disclaimer');
    const contraindications = [disclaimer, ...toStringList(sc.contraindications)];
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
          ...contraindications.map((c) => ({ name: c, status: t('pages.formula.safety.contraindication'), detail: t('pages.formula.safety.contraindicationDetail') })),
          ...warnings.map((w) => ({ name: w, status: t('pages.formula.safety.warning'), detail: t('pages.formula.safety.warningDetail') })),
        ];
    // 动态 safety_check 的 per_ingredient：每味的真实溯源 + 剂量判定，供前端逐味溯源表展示。
    const toNum = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    const perIngredient = (Array.isArray(sc.per_ingredient) ? sc.per_ingredient : [])
      .filter((it): it is Record<string, unknown> => typeof it === 'object' && it !== null)
      .map((it) => {
        const range = (it.safe_dose_range && typeof it.safe_dose_range === 'object' ? it.safe_dose_range : null) as Record<string, unknown> | null;
        // i18n：unit 由后端原始值（'weight parts'/'g'）经前端 t() 本地化；未知单位原样回退、不臆造。
        const rawUnit = (typeof it.unit === 'string' ? it.unit : null);
        const unitLabel = rawUnit === 'weight parts'
          ? t('pages.formula.safety.unitWeightParts')
          : rawUnit === 'g'
            ? t('pages.formula.safety.unitGram')
            : (rawUnit ?? '');
        return {
          name: (typeof it.name === 'string' ? it.name : ''),
          amount: toNum(it.amount),
          unit: rawUnit,
          unitLabel,
          matchedName: (typeof it.matched_name === 'string' && it.matched_name ? it.matched_name : null),
          foodHomology: it.food_homology ?? null,
          safeMax: range ? toNum(range.max) : null,
          doseCheck: (typeof it.dose_check === 'string' ? it.dose_check : 'not_in_platform'),
        };
      });
    const dataSufficient = (typeof sc.data_sufficient === 'boolean' ? sc.data_sufficient : null);
    // i18n：warnings 按 code 本地化（动态 safety_check 是 {code,message,severity} 对象数组；
    // 老配方是纯字符串数组，原样显示）。后端只出 code，文案由前端 t() 组装。
    const DOSE_LABEL: Record<string, string> = {
      not_in_platform: t('pages.formula.safety.doseNotInPlatform'),
      compliance_review: t('pages.formula.safety.doseComplianceReview'),
      above_safe_dose_max: t('pages.formula.safety.doseAboveMax'),
      at_safe_dose_max: t('pages.formula.safety.doseAtMax'),
      ratio_not_daily_dose: t('pages.formula.safety.ratioNotDailyDose'),
      ok: t('pages.formula.safety.doseOk'),
    };
    const localizedWarnings = (Array.isArray(sc.warnings) ? sc.warnings : [])
      .filter((w): w is Record<string, unknown> => typeof w === 'object' && w !== null && typeof w.code === 'string')
      .map((w) => {
        const code = w.code as string;
        const label = DOSE_LABEL[code] ?? (typeof w.message === 'string' ? w.message : code);
        const name = typeof w.name === 'string' ? w.name : '';
        return { name, label };
      });
    // i18n：summary 从结构化 per_ingredient 计数组装（后端只出数据，文案前端 t() 拼装）；
    // 老配方无 per_ingredient → fallback 到后端 summary 字符串（诚实降级，不臆造计数）。
    let summaryText = (sc.summary ?? '') as string;
    if (perIngredient.length > 0) {
      const total = perIngredient.length;
      const matched = perIngredient.filter((p) => p.matchedName !== null).length;
      const review = perIngredient.filter((p) => p.foodHomology === false || p.doseCheck === 'compliance_review').length;
      const unmatched = total - matched;
      const totalAmount = perIngredient.reduce((sum, p) => sum + (p.amount ?? 0), 0);
      const overMax = perIngredient.filter((p) => p.safeMax !== null && p.amount !== null && p.amount > p.safeMax);
      const seg: string[] = [];
      seg.push(t('pages.formula.safety.complianceHeader', { total, matched }));
      if (review > 0) seg.push(' ' + t('pages.formula.safety.complianceReview', { count: review }));
      if (unmatched > 0) seg.push(' ' + t('pages.formula.safety.complianceUnmatched', { count: unmatched }));
      seg.push(' ' + t('pages.formula.safety.complianceWeightParts', { total: +totalAmount.toFixed(1) }));
      if (overMax.length > 0) {
        const overDesc = overMax.map((p) => `${p.name}(${p.amount}>${p.safeMax})`).join('、');
        seg.push(' ' + t('pages.formula.safety.complianceOverMax', { list: overDesc }));
      } else {
        seg.push(' ' + t('pages.formula.safety.complianceWithinRange'));
      }
      seg.push(' ' + t('pages.formula.safety.weightPartsCaveat'));
      summaryText = seg.join('');
    }
    return {
      passed: sc.passed ?? sc.is_passed ?? null,
      summary: (sc.summary ?? '') as string,
      summaryText,
      warnings,
      localizedWarnings,
      contraindications,
      items,
      perIngredient,
      dataSufficient,
      generatedBy: (typeof sc.generated_by === 'string' ? sc.generated_by : null),
    };
  }, [formula?.safety_check, t]);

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
    // 药名本地化（i18n）：非中文 locale 且后端补了真英文名(name_en 且不同于中文名)时用英文名，
    // 否则回退中文名。name_en 来自详情接口经映射视图(food_materials.name_en)，未命中为 null→回退。
    const isZh = (i18n.language || 'zh-CN').startsWith('zh');
    return formula.ingredients.map((ing) => {
      // task-36：详情响应已展开关联表剂量/百分比/角色（amount/unit/percentage/role）
      const hasDosage = ing.amount != null;
      // i18n：unit 由后端原始值（'weight parts'/'g'）经 t() 本地化，数字与单位间加空格（修 "15weight parts"）
      const rawU = ing.unit || 'g';
      const unitLabel = rawU === 'weight parts'
        ? t('pages.formula.safety.unitWeightParts')
        : rawU === 'g'
          ? t('pages.formula.safety.unitGram')
          : rawU;
      const dosage = hasDosage ? `${ing.amount}${unitLabel ? ' ' + unitLabel : ''}` : (ing.properties?.dosage || '-');
      const cnName = ing.name || '-';
      const enName = (ing.name_en || '').trim();
      const displayName = !isZh && enName && enName !== cnName ? enName : cnName;
      return {
        name: cnName,
        displayName,
        name_latin: ing.name_latin || undefined,
        category: ing.category || '-',
        is_food_homology: ing.is_food_homology === true,
        source: ing.source || '-',
        dosage,
        percentage: typeof ing.percentage === 'number' ? ing.percentage : undefined,
        role: ing.role || undefined,
      };
    });
  }, [formula?.ingredients, i18n.language]);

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
    const name = formula.name || t('pages.formula.detail.toasts.unnamedFormula', { id: formulaId });
    const lines: string[] = [];
    lines.push(t('pages.formula.detail.report.subtitle', { name }));
    if (formula.description) lines.push('', formula.description);

    lines.push('', `## ${t('pages.formula.detail.report.composition')}`);
    if (ingredientList.length === 0) {
      lines.push(t('pages.formula.detail.report.noData'));
    } else {
      lines.push(`| ${t('pages.formula.detail.report.colIndex')} | ${t('pages.formula.detail.report.colIngredient')} | ${t('pages.formula.detail.report.colDosage')} | ${t('pages.formula.detail.report.colPercentage')} | ${t('pages.formula.detail.report.colRole')} | ${t('pages.formula.detail.report.colProperty')} | ${t('pages.formula.detail.report.colEffect')} |`);
      lines.push('|---|------|------|---------|------|------|------|');
      ingredientList.forEach((ing, i) => {
        const mech = getMechanism(ing.name);
        lines.push(
          `| ${i + 1} | ${ing.name} | ${ing.dosage || '-'} | ${ing.percentage != null ? ing.percentage : '-'} | ${ing.role || '-'} | ${mech?.property || t('pages.formula.detail.report.notRecorded')} | ${mech?.pharmacology || t('pages.formula.detail.report.notRecorded')} |`,
        );
      });
    }

    lines.push('', `## ${t('pages.formula.detail.report.mechanism')}`);
    if (mechanismParsed) {
      if (mechanismParsed.explanation) lines.push('', `### ${t('pages.formula.detail.report.mechNarrative')}`, mechanismParsed.explanation);
      if (mechanismParsed.constitution) lines.push('', `- ${t('pages.formula.detail.report.mechConstitution')}${mechanismParsed.constitution}`);
      if (mechanismParsed.synergy) lines.push(`- ${t('pages.formula.detail.report.mechSynergy')}${mechanismParsed.synergy}`);
      if (mechanismParsed.hasExplanation) {
        lines.push('', `### ${t('pages.formula.detail.report.mechStructured')}`);
        if (mechanismParsed.structureAnalysis) lines.push(`- ${t('pages.formula.detail.report.mechStructure')}${mechanismParsed.structureAnalysis}`);
        if (mechanismParsed.mechanismExplanation) lines.push(`- ${t('pages.formula.detail.report.mechExplain')}${mechanismParsed.mechanismExplanation}`);
        if (mechanismParsed.synergisticAnalysis) lines.push(`- ${t('pages.formula.detail.report.mechSynergy')}${mechanismParsed.synergisticAnalysis}`);
        if (mechanismParsed.usageInstructions) lines.push(`- ${t('pages.formula.detail.report.mechUsage')}${mechanismParsed.usageInstructions}`);
        if (mechanismParsed.monitoringSuggestions) lines.push(`- ${t('pages.formula.detail.report.mechMonitoring')}${mechanismParsed.monitoringSuggestions}`);
      }
      if (mechanismParsed.mechanisms.length > 0) {
        lines.push('', `### ${t('pages.formula.detail.report.mechHerbTarget')}`);
        lines.push(`| ${t('pages.formula.detail.report.colHerb')} | ${t('pages.formula.detail.report.colEffect')} | ${t('pages.formula.detail.report.colCompounds')} | ${t('pages.formula.detail.report.colTargets')} | ${t('pages.formula.detail.report.colDiseases')} |`);
        lines.push('|------|------|----------|------|----------|');
        mechanismParsed.mechanisms.forEach((m) => {
          lines.push(
            `| ${m.herb || t('pages.formula.detail.report.notRecorded')} | ${m.effects || t('pages.formula.detail.report.notRecorded')} | ${m.compounds?.length ? m.compounds.join('、') : t('pages.formula.detail.report.notRecorded')} | ${m.targets?.length ? m.targets.join('、') : t('pages.formula.detail.report.notRecorded')} | ${m.diseases?.length ? m.diseases.join('、') : t('pages.formula.detail.report.notRecorded')} |`,
          );
        });
      }
    } else {
      lines.push(t('pages.formula.detail.report.noMechanism'));
    }
    if (synergyParsed?.score != null) lines.push('', `${t('pages.formula.detail.report.synergyScore')}${synergyParsed.score}`);

    lines.push('', `## ${t('pages.formula.detail.report.suitability')}`);
    const contras = safetyParsed?.contraindications ?? [];
    const warns = safetyParsed?.warnings ?? [];
    lines.push('', `### ${t('pages.formula.detail.report.contraindicationHeading')}`);
    lines.push(...(contras.length ? contras.map((c) => `- ${c}`) : [`- ${t('pages.formula.detail.report.notRecorded')}`]));
    lines.push('', `### ${t('pages.formula.detail.report.warningHeading')}`);
    lines.push(...(warns.length ? warns.map((w) => `- ${w}`) : [`- ${t('pages.formula.detail.report.notRecorded')}`]));
    if (mechanismParsed?.suitablePopulation) lines.push('', `${t('pages.formula.detail.report.suitablePopulation')}${mechanismParsed.suitablePopulation}`);
    if (safetyParsed?.summaryText) lines.push(`${t('pages.formula.detail.report.summaryTitle')}${safetyParsed.summaryText}`);

    lines.push('', '---', t('pages.formula.detail.report.disclaimer'));

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      addToast({ type: 'success', message: t('pages.formula.detail.toasts.reportCopied') });
    } catch (e) {
      logger.error('Failed to copy research report', e);
      addToast({ type: 'error', message: t('pages.formula.detail.toasts.copyFailedClipboard') });
    }
  }, [formula, formulaId, ingredientList, mechanismParsed, safetyParsed, synergyParsed, getMechanism, addToast, t]);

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
        setEditErrors({ shelf_life: t('pages.formula.detail.toasts.shelfLifePositive') });
        return;
      }
    }

    const changedFields = getChangedFields();
    if (Object.keys(changedFields).length === 0) {
      addToast({ type: 'info', message: t('pages.formula.detail.toasts.noChanges') });
      cancelEditing();
      return;
    }

    setIsSaving(true);
    try {
      await import('@/api/formula').then((m) => m.formulaApi.patch(formula.id, changedFields));
      qc.invalidateQueries({ queryKey: ['formula', formulaId] });
      addToast({ type: 'success', message: t('pages.formula.detail.toasts.formulaUpdated') });
      setIsEditing(false);
      setEditErrors({});
    } catch (error: unknown) {
      const msg = getErrorMessage(error) === t('pages.formula.detail.toasts.unknownError') ? t('pages.formula.detail.toasts.saveFailed') : getErrorMessage(error);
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
            addToast({ type: 'error', message: t('pages.formula.detail.toasts.partialValidationFailed') });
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
  }, [formula, formulaId, qc, addToast, cancelEditing, getChangedFields, editedData, t]);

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
        message: t('pages.formula.detail.toasts.formulaDeleted', { name: formula.name }),
        duration: 5000,
      });

      logger.info('删除配方成功', { formula_id: formula.id, formula_name: formula.name });

      navigate('/formulas');
    } catch (error: unknown) {
      const message = getErrorMessage(error) === t('pages.formula.detail.toasts.unknownError') ? t('pages.formula.detail.toasts.deleteFailed') : getErrorMessage(error);
      addToast({ type: 'error', message });
      logger.error('删除配方失败', { formula_id: formula.id, error: message });
    }
  };

  // ── 推荐功能（Tab 5）──
  const loadRecommendations = useCallback(async () => {
    const effects = (formula?.target_effects || formula?.targetEffects) as string[];
    if (!effects || effects.length === 0) {
      addToast({ type: 'info', message: t('pages.formula.detail.toasts.noTargetEffects') });
      return;
    }

    setLoadingRecommendations(true);
    try {
      const raw = await import('@/api/formula').then((m) => m.formulaApi.recommendations(effects));
      // 后端返回成分类推荐（AIIngredientRecommendation）。映射成卡片形状：
      // name_cn 优先展示；score 归一化到 0~1（后端为 0~70+ 加权值）；match_reasons → effects 标签。
      // 成分类推荐无子成分列表，ingredients 置空；渲染层据此不显示"关键成分"区块、不伪造配方跳转。
      const SCORE_CEIL = 70;
      setRecommendations(
        raw.map((r) => ({
          id: String(r.ingredient_id),
          kind: 'ingredient' as const,
          name: r.name_cn || r.name,
          score: Math.min(r.score / SCORE_CEIL, 1),
          ingredients: [],
          effects: r.match_reasons ?? [],
        })),
      );
    } catch (error: unknown) {
      addToast({ type: 'error', message: getErrorMessage(error) === t('pages.formula.detail.toasts.unknownError') ? t('pages.formula.detail.toasts.loadRecommendFailed') : getErrorMessage(error) });
    } finally {
      setLoadingRecommendations(false);
    }
  }, [formula, addToast, t]);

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
      .map((ing, idx) => `${idx + 1}. ${ing.name} | ${t('pages.formula.detail.ingredientTable.amount')}: ${ing.dosage} | ${t('pages.formula.detail.ingredientTable.category')}: ${ing.category} | ${t('pages.formula.detail.ingredientTable.source')}: ${ing.source}`)
      .join('\n');

    try {
      await navigator.clipboard.writeText(text);
      addToast({ type: 'success', message: t('pages.formula.detail.toasts.ingredientsCopied') });
    } catch {
      addToast({ type: 'error', message: t('pages.formula.detail.toasts.copyFailedManual') });
    }
  }, [ingredientList, addToast, t]);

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
          name: `${formula.name} ${t('pages.formula.detail.toasts.copySuffix')}`,
        }),
      );
      addToast({ type: 'success', message: t('pages.formula.detail.toasts.formulaCopied', { name: copied.name }) });
      navigate(`/formulas/${copied.id}`);
    } catch {
      addToast({ type: 'error', message: t('pages.formula.detail.toasts.copyFailedRetry') });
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
      addToast({ type: 'success', message: t('pages.formula.detail.toasts.aiAnalysisDone') });
    } catch {
      addToast({ type: 'error', message: t('pages.formula.detail.toasts.aiAnalysisFailed') });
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
      addToast({ type: 'success', message: t('pages.formula.detail.toasts.deepAnalysisDone') });
    } catch (err) {
      console.error('深度分析失败:', err);
      addToast({ type: 'error', message: t('pages.formula.detail.toasts.deepAnalysisFailed') });
    } finally {
      setIsAnalyzing(false);
    }
  }, [formulaId, formula, ingredientList, qc, addToast, t]);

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
      addToast({ type: 'success', message: t('pages.formula.detail.toasts.ratioOptDone') });
    } catch (err) {
      console.error('配比优化失败:', err);
      addToast({ type: 'error', message: t('pages.formula.detail.toasts.ratioOptFailed') });
    } finally {
      setIsOptimizing(false);
    }
  }, [formulaId, lpDosage, lpMaxCost, addToast, t]);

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
      addToast({ type: 'success', message: t('pages.formula.detail.toasts.exportedAs', { format: format.toUpperCase() }) });
    } catch (err) {
      console.error('导出失败:', err);
      addToast({ type: 'error', message: t('pages.formula.detail.toasts.exportFailed') });
    } finally {
      setIsExporting(false);
    }
  }, [formulaId, addToast, t]);

  const runApplyOptimization = useCallback(async () => {
    if (!optimizationResult?.ratios?.length) return;
    setIsOptimizing(true);
    try {
      const { applyOptimization } = await import('@/api/formula');
      const result = await applyOptimization(formulaId, { ratios: optimizationResult.ratios });
      addToast({ type: 'success', message: result.message || t('pages.formula.detail.toasts.optApplied') });
      setOptimizationResult(null);
    } catch (err) {
      console.error('应用优化失败:', err);
      addToast({ type: 'error', message: t('pages.formula.detail.toasts.applyOptFailed') });
    } finally {
      setIsOptimizing(false);
    }
  }, [formulaId, optimizationResult, addToast, t]);

  // 批次C：result 从 any 收紧为 unknown（唯一调用点传 MILPSolution，saveAnalysisResult 入参本就是 any）。
  const runSaveAnalysis = useCallback(async (type: string, result: unknown) => {
    try {
      const { saveAnalysisResult } = await import('@/api/formula');
      await saveAnalysisResult(formulaId, type, result);
      addToast({ type: 'success', message: t('pages.formula.detail.toasts.analysisSaved') });
    } catch (err) {
      console.error('保存分析失败:', err);
    }
  }, [formulaId, addToast, t]);

  // ── 深度分析：结果应用 + 持久化 ──
  // applyAnalysisResult 把某类分析结果写入对应 state（runAnalysis 算完 & history 回显共用）。
  const applyAnalysisResult = useCallback(
    (type: 'synergy' | 'stability' | 'taste' | 'effect' | 'compat' | 'safety', r: unknown) => {
      switch (type) {
        case 'synergy': setAnalysisSynergy(r as FormulaSynergyResult); break;
        case 'stability': setAnalysisStability(r as FormulaStabilityResult); break;
        case 'taste': setAnalysisTaste(r as FormulaTasteResult); break;
        case 'effect': setAnalysisEffect(r as EffectPredictionResponse); break;
        case 'compat': setAnalysisCompat(r as FormulaCompatibilityResult); break;
        case 'safety': setAnalysisSafety(r as FormulaSafetyResult); break;
      }
    },
    [],
  );

  // 前端分析 key → 后端 analysis/save|history 的 type 字符串。
  // 注意 compat→compatibility（后端 column_map 用全称），其余同名。
  const ANALYSIS_BACKEND_TYPE: Record<string, string> = {
    synergy: 'synergy',
    stability: 'stability',
    taste: 'taste',
    effect: 'effect',
    compat: 'compatibility',
    safety: 'safety',
  };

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
      let result: unknown = null;
      switch (type) {
        case 'synergy':
          result = await analyzeFormulaSynergy(formulaId);
          break;
        case 'stability':
          result = await predictFormulaStability(formulaId);
          break;
        case 'taste':
          result = await predictFormulaTaste(formulaId);
          break;
        case 'effect':
          result = await predictFormulaEffect(formulaId);
          break;
        case 'compat':
          result = await checkFormulaCompatibility(formulaId);
          break;
        case 'safety':
          result = await checkFormulaSafety(formulaId, { daily_dosage_g: 10, target_group: 'adult' });
          break;
      }
      // 算完立即应用 + 持久化：此前只 setState，刷新即丢、history 恒空。
      // 现在算完落库，刷新后由 loadAnalysisHistory 读回回显。
      applyAnalysisResult(type, result);
      void runSaveAnalysis(ANALYSIS_BACKEND_TYPE[type], result);
      addToast({ type: 'success', message: t('pages.formula.detail.toasts.analysisDone', { type }) });
    } catch (err) {
      console.error(`分析失败 [${type}]:`, err);
      addToast({ type: 'error', message: t('pages.formula.detail.toasts.typeAnalysisFailed', { type }) });
    }
  }, [formulaId, addToast, t, applyAnalysisResult, runSaveAnalysis]);

  // 挂载读回已持久化的分析结果：打开页面即回显上次保存的 6 类分析（无则保持空态）。
  // 诚实红线：读回的是**平台算法预测值**（非实验实测），渲染层标签已注明「预测」。
  const loadAnalysisHistory = useCallback(async () => {
    try {
      const { getAnalysisHistory } = await import('@/api/formula');
      const data = await getAnalysisHistory(formulaId);
      const hist = (data?.history ?? {}) as Record<string, unknown>;
      for (const key of Object.keys(ANALYSIS_BACKEND_TYPE)) {
        const backendType = ANALYSIS_BACKEND_TYPE[key];
        const saved = hist[backendType];
        // 只回显非空结果；NULL 列保持空态，不臆造数据
        if (saved !== null && saved !== undefined) {
          applyAnalysisResult(key as 'synergy' | 'stability' | 'taste' | 'effect' | 'compat' | 'safety', saved);
        }
      }
    } catch (err) {
      // history 读回失败不阻断页面（保持空态），仅记录
      console.error('读回分析历史失败:', err);
    }
  }, [formulaId, applyAnalysisResult]);

  // 一次性读回：配方就绪后拉取已持久化的 6 类分析并回显（ref 守卫防重复请求）
  useEffect(() => {
    if (analysisHistoryLoaded.current) return;
    analysisHistoryLoaded.current = true;
    void loadAnalysisHistory();
  }, [loadAnalysisHistory]);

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

  // unit 感知显示：重量份配方显示「份」，克配方显示「g」，混合/未知不标单位。
  // 修复 1746 重量份配比被硬标为「克」的剂量误导——列头/总用量/LP 文案跟随主流 unit。
  const dosageUnitLabel = useMemo(() => {
    const units = (formula?.ingredients ?? [])
      .map((ing) => ing?.unit?.trim())
      .filter((u): u is string => typeof u === 'string' && u.length > 0);
    if (units.length === 0) return 'g'; // 无 unit 兜底 g（与 dosage 兜底一致）
    const first = units[0];
    if (!units.every((u) => u === first)) return ''; // 混合单位 → 只显示「用量」不加后缀
    if (first === 'g') return 'g';
    if (first === 'weight parts') return 'weight parts'; // 语义值，显示标签由 dosageUnitDisplay 走 t() 本地化
    return first; // 其他单位原样显示
  }, [formula?.ingredients]);
  const isWeightParts = dosageUnitLabel === 'weight parts';
  // i18n：总用量后缀显示走 t()（dosageUnitLabel 存语义值供 isWeightParts 判断，标签本地化避免硬编码「份/克」）
  const dosageUnitDisplay = useMemo(() => {
    if (dosageUnitLabel === 'weight parts') return t('pages.formula.detail.deepAnalysis.dosageWeightParts');
    if (dosageUnitLabel === 'g') return t('pages.formula.detail.deepAnalysis.dosageGrams');
    return dosageUnitLabel;
  }, [dosageUnitLabel, t]);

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
          title={t('pages.formula.detail.actions.notFound')}
          description={t('pages.formula.detail.actions.notFoundDesc')}
          action={
            <Link to="/formulas">
              <Button variant="outline" size="sm">
                {t('pages.formula.detail.actions.backToList')}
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
          <span className="hidden sm:inline">{t('pages.formula.detail.actions.backToList')}</span>
          <span className="sm:hidden">{t('pages.formula.detail.actions.back')}</span>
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
              {t('pages.formula.detail.actions.edit')}
            </Button>
          )}
          {isEditing && (
            <>
              <Button variant="ghost" size="sm" icon={<X size={14} aria-hidden="true" />} onClick={cancelEditing} disabled={isSaving}>
                {t('pages.formula.detail.actions.cancel')}
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={<Save size={14} aria-hidden="true" />}
                onClick={saveEditedData}
                loading={isSaving}
                disabled={!hasChanges || isSaving}
              >
                {t('pages.formula.detail.actions.save')}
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
              {t('pages.formula.detail.actions.copy')}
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
                {t('pages.formula.detail.actions.createExperiment')}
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
              {t('pages.formula.detail.actions.aiAnalysis')}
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
              {t('pages.formula.detail.actions.submitReview')}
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
            {t('pages.formula.detail.actions.compare')}
          </Button>
          <Button variant="ghost" size="sm" icon={<Share2 size={14} aria-hidden="true" />} onClick={() => setShowShare(true)}>
            {t('pages.formula.detail.actions.share')}
          </Button>
          {has(FormulaPermission.EXPORT) && (
            <Button variant="ghost" size="sm" icon={<Download size={14} aria-hidden="true" />} onClick={handleExport}>
              {t('pages.formula.detail.actions.export')}
            </Button>
          )}
          {/* 操作日志：复用 OperationLogPanel，传 targetId 做配方级过滤（后端 /formulas/logs?target_id=）。
              让研发人员在详情页直接追溯单个配方的审计轨迹（谁在何时编辑/审核/导出），无需去列表页翻全局日志。 */}
          <Button
            variant="ghost"
            size="sm"
            icon={<History size={14} aria-hidden="true" />}
            onClick={() => setShowLogPanel(true)}
          >
            {t('pages.formula.detail.actions.operationLog')}
          </Button>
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
              {t('pages.formula.detail.actions.delete')}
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
                    {t('pages.formula.detail.actions.editing')}
                  </Badge>
                )}
              </div>
              <p className="text-xs md:text-sm text-[var(--text-muted)] leading-relaxed">
                {formula.code} · {t('pages.formula.detail.actions.versionPrefix', { version: formula.version })} · {t('pages.formula.detail.actions.createdAt')}{' '}
                {new Date(formula.created_at || formula.createdAt).toLocaleDateString(i18n.language)}
              </p>
            </div>
          </div>

          {/* Tabs 布局（响应式） */}
          <Tabs value={activeTab} onValueChange={handleTabChange} className="mt-[var(--space-apple-md)] md:mt-[var(--space-apple-lg)]">
            <div className="overflow-x-auto -mx-4 md:mx-0 px-[var(--space-apple-md)] md:px-0 pb-2">
              <TabsList className="border-b border-[var(--border-color)] bg-transparent p-0 h-auto gap-0 min-w-max md:min-w-0">
                <TabsTrigger value="basic" icon={<Package size={14} aria-hidden="true" />}>
                  {t('pages.formula.detail.tabs.basic')}
                </TabsTrigger>
                <TabsTrigger value="ingredients" icon={<BarChart3 size={14} aria-hidden="true" />}>
                  {t('pages.formula.detail.tabs.ingredients')}
                </TabsTrigger>
                <TabsTrigger value="steps" icon={<ListOrdered size={14} aria-hidden="true" />}>
                  {t('pages.formula.detail.tabs.steps')}
                </TabsTrigger>
                <TabsTrigger value="versions" icon={<GitBranch size={14} aria-hidden="true" />}>
                  {t('pages.formula.detail.tabs.versions')}
                </TabsTrigger>
                <TabsTrigger value="recommendations" icon={<Sparkles size={14} aria-hidden="true" />}>
                  {t('pages.formula.detail.tabs.recommendations')}
                </TabsTrigger>
                <TabsTrigger value="explainability" icon={<FileText size={14} aria-hidden="true" />}>
                  {t('pages.formula.detail.tabs.explainability')}
                </TabsTrigger>
                <TabsTrigger value="analysis" icon={<FlaskConical size={14} aria-hidden="true" />}>
                  {t('pages.formula.detail.tabs.analysis')}
                </TabsTrigger>
                <TabsTrigger value="nutrition" icon={<Leaf size={14} aria-hidden="true" />}>
                  {t('pages.formula.detail.tabs.nutrition')}
                </TabsTrigger>
              </TabsList>

              {/* ═══════════════ Tab 1: 基本信息 ═══════════════ */}
              <TabsContent value="basic">
                <div className="space-y-4 pt-[var(--space-apple-md)]">
                  {/* 配方名称 */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                    <label className="text-sm font-medium text-[var(--text-primary)] pt-[var(--space-apple-sm)]">{t('pages.formula.detail.editForm.nameLabel')}</label>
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
                            placeholder={t('pages.formula.detail.editForm.namePlaceholder')}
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
                    <label className="text-sm font-medium text-[var(--text-primary)] pt-[var(--space-apple-sm)]">{t('pages.formula.detail.editForm.descLabel')}</label>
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
                          placeholder={t('pages.formula.detail.editForm.descPlaceholder')}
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
                    <label className="text-sm font-medium text-[var(--text-primary)] pt-[var(--space-apple-sm)]">{t('pages.formula.detail.editForm.targetEffectsLabel')}</label>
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
                      <label className="text-sm font-medium text-[var(--text-primary)] pt-[var(--space-apple-sm)]">{t('pages.formula.detail.editForm.categoryLabel')}</label>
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
                            placeholder={t('pages.formula.detail.editForm.categoryPlaceholder')}
                          />
                        ) : (
                          <p className="text-[var(--text-secondary)]">{formula.category || '-'}</p>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-start">
                      <label className="text-sm font-medium text-[var(--text-primary)] pt-[var(--space-apple-sm)]">{t('pages.formula.detail.editForm.tagsLabel')}</label>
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
                    <label className="text-sm font-medium text-[var(--text-primary)] pt-[var(--space-apple-sm)]">{t('pages.formula.detail.editForm.notesLabel')}</label>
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
                          placeholder={t('pages.formula.detail.editForm.notesPlaceholder')}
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
                      { key: 'dosage', label: t('pages.formula.detail.editForm.dosageLabel'), value: formula.dosage, type: 'text' as const, placeholder: t('pages.formula.detail.editForm.dosagePlaceholder') },
                      { key: 'processing_method', label: t('pages.formula.detail.editForm.processingLabel'), value: formula.processing_method, type: 'text' as const, placeholder: t('pages.formula.detail.editForm.processingPlaceholder') },
                      { key: 'storage_conditions', label: t('pages.formula.detail.editForm.storageLabel'), value: formula.storage_conditions, type: 'text' as const, placeholder: t('pages.formula.detail.editForm.storagePlaceholder') },
                      { key: 'shelf_life', label: t('pages.formula.detail.editForm.shelfLifeLabel'), value: formula.shelf_life ? `${formula.shelf_life} ${t('pages.formula.detail.editForm.dayUnit')}` : null, type: 'number' as const, placeholder: t('pages.formula.detail.editForm.shelfLifePlaceholder') },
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
                      <p className="mb-0.5">{t('pages.formula.detail.editForm.creatorLabel')}</p>
                      <p className="font-medium text-[var(--text-primary)]">{formula.creator_name || '-'}</p>
                    </div>
                    <div>
                      <p className="mb-0.5">{t('pages.formula.detail.editForm.createdAtLabel')}</p>
                      <p className="font-medium text-[var(--text-primary)]">
                        {new Date(formula.created_at || formula.createdAt).toLocaleString(i18n.language)}
                      </p>
                    </div>
                    <div>
                      <p className="mb-0.5">{t('pages.formula.detail.editForm.updatedAtLabel')}</p>
                      <p className="font-medium text-[var(--text-primary)]">
                        {new Date(formula.updated_at || formula.updatedAt).toLocaleString(i18n.language)}
                      </p>
                    </div>
                  </div>

                  {/* 编辑操作按钮 */}
                  {isEditing && (
                    <div className="flex justify-end gap-[var(--space-apple-sm)] pt-[var(--space-apple-md)] border-t border-[var(--border-color)]">
                      {!hasChanges && <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] self-center mr-auto">{t('pages.formula.detail.editForm.noChanges')}</p>}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={cancelEditing}
                        icon={<X size={14} aria-hidden="true" />}
                        disabled={isSaving}
                      >
                        {t('pages.formula.detail.actions.cancel')}
                      </Button>
                      <Button
                        size="sm"
                        onClick={saveEditedData}
                        icon={<Save size={14} aria-hidden="true" />}
                        loading={isSaving}
                        disabled={!hasChanges || isSaving}
                      >
                        {t('pages.formula.detail.actions.saveChanges')}
                      </Button>
                    </div>
                  )}

                  {/* AI 分析摘要区域（保留现有功能）*/}
                  {hasAnalysisData && !isEditing && (
                    <div className="pt-[var(--space-apple-md)] border-t border-[var(--border-color)]">
                      <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-[var(--space-apple-sm)] flex items-center gap-2">
                        <Activity size={20} className="text-[var(--color-primary-text)]" aria-hidden="true" />
                        {t('pages.formula.detail.editForm.aiAnalysisSummary')}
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
                              <span className="font-semibold text-sm">{t('pages.formula.safety.check')}</span>
                              <Badge variant={safetyParsed.passed ? 'success' : 'danger'} size="sm">
                                {safetyParsed.passed ? t('pages.formula.safety.passed') : t('pages.formula.safety.notPassed')}
                              </Badge>
                            </div>
                            {safetyParsed.summaryText && (
                              <p className="text-sm text-[var(--text-secondary)]">{safetyParsed.summaryText}</p>
                            )}

                            {/* 逐味溯源可折叠表：仅动态 safety_check 有 per_ingredient 时渲染（诚实降级：老配方无此字段则不显示） */}
                            {safetyParsed.perIngredient.length > 0 && (
                              <div className="mt-[var(--space-apple-sm)]">
                                <button
                                  type="button"
                                  onClick={() => setShowSafetyTrace((v) => !v)}
                                  className="flex items-center gap-1.5 text-xs font-medium text-[var(--color-primary-text)] hover:underline"
                                  aria-expanded={showSafetyTrace}
                                >
                                  {showSafetyTrace ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
                                  <Table2 size={14} aria-hidden="true" />
                                  {t('pages.formula.safety.traceabilityTitle')}
                                  <span className="text-[color:var(--text-muted)]">({safetyParsed.perIngredient.length})</span>
                                </button>
                                {safetyParsed.dataSufficient === false && (
                                  <p className="mt-1 text-xs text-[var(--color-warning-text)]">⚠ {t('pages.formula.safety.dataInsufficientHint')}</p>
                                )}
                                {showSafetyTrace && (
                                  <div className="mt-2 overflow-x-auto">
                                    <table className="w-full text-xs border-collapse">
                                      <thead>
                                        <tr className="text-left text-[color:var(--text-muted)] border-b border-[var(--border-color)]">
                                          <th className="py-1 pr-2 font-medium">{t('pages.formula.safety.traceColIngredient')}</th>
                                          <th className="py-1 pr-2 font-medium">{t('pages.formula.safety.traceColAmount')}</th>
                                          <th className="py-1 pr-2 font-medium">{t('pages.formula.safety.traceColMatched')}</th>
                                          <th className="py-1 pr-2 font-medium">{t('pages.formula.safety.traceColHomology')}</th>
                                          <th className="py-1 font-medium">{t('pages.formula.safety.traceColDose')}</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {safetyParsed.perIngredient.map((ing, idx) => {
                                          const doseLabel = {
                                            not_in_platform: t('pages.formula.safety.doseNotInPlatform'),
                                            compliance_review: t('pages.formula.safety.doseComplianceReview'),
                                            above_safe_dose_max: t('pages.formula.safety.doseAboveMax'),
                                            at_safe_dose_max: t('pages.formula.safety.doseAtMax'),
                                            ratio_not_daily_dose: t('pages.formula.safety.ratioNotDailyDose'),
                                            ok: t('pages.formula.safety.doseOk'),
                                          }[ing.doseCheck] ?? ing.doseCheck;
                                          const homologyLabel = ing.foodHomology === true
                                            ? t('pages.formula.safety.yes')
                                            : ing.foodHomology === false
                                              ? t('pages.formula.safety.no')
                                              : t('pages.formula.safety.notMatched');
                                          return (
                                            <tr key={`${ing.name}-${idx}`} className="border-b border-[var(--border-color)] last:border-0">
                                              <td className="py-1 pr-2 text-[var(--text-primary)]">{ing.name}</td>
                                              <td className="py-1 pr-2 text-[var(--text-secondary)]">{ing.amount !== null ? `${ing.amount}${ing.unitLabel ? ' ' + ing.unitLabel : ''}` : '—'}</td>
                                              <td className="py-1 pr-2 text-[var(--text-secondary)]">{ing.matchedName ?? t('pages.formula.safety.notMatched')}</td>
                                              <td className="py-1 pr-2 text-[var(--text-secondary)]">{homologyLabel}</td>
                                              <td className="py-1 text-[var(--text-secondary)]">{doseLabel}</td>
                                            </tr>
                                          );
                                        })}
                                      </tbody>
                                    </table>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {/* 协同分析摘要 */}
                        {synergyParsed && (
                          <div className="rounded-[var(--radius-Apple-md)] p-[var(--space-apple-md)] border border-[var(--color-primary-border)] bg-[var(--color-primary-container)]">
                            <div className="flex items-center gap-2 mb-[var(--space-apple-sm)]">
                              <Leaf size={16} className="text-[var(--color-primary-text)]" aria-hidden="true" />
                              <span className="font-semibold text-sm">{t('pages.formula.detail.editForm.synergyAnalysis')}</span>
                              {synergyParsed.score !== null && (
                                <Badge variant="primary" size="sm">
                                  {t('pages.formula.detail.editForm.synergyScore')} {synergyParsed.score}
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
                        {t('pages.formula.detail.mechanismBlock.heading')}
                      </h2>

                      {!mechanismParsed && (
                        <p className="text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mb-[var(--space-apple-sm)]">
                          {t('pages.formula.detail.mechanismBlock.noMechanism')}
                        </p>
                      )}

                      {mechanismParsed && (
                        <div className="space-y-[var(--space-apple-md)]">
                          {mechanismParsed.mechDegraded && (
                            <Alert variant="warning" className="text-sm">
                              {t('pages.formula.detail.mechanismBlock.degraded')}
                            </Alert>
                          )}

                          {/* ① 方解主叙述（后端 L4 现成机理） */}
                          {mechanismParsed.explanation && (
                            <div>
                              <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-1">{t('pages.formula.detail.mechanismBlock.narrativeHeading')}</h3>
                              <p className="text-sm text-[var(--text-secondary)] whitespace-pre-wrap">{mechanismParsed.explanation}</p>
                            </div>
                          )}
                          {mechanismParsed.constitution && (
                            <p className="text-sm text-[var(--text-secondary)]"><span className="font-medium">{t('pages.formula.detail.mechanismBlock.constitutionLabel')}</span>{mechanismParsed.constitution}</p>
                          )}

                          {/* ② 结构化方解（后端 explanation 字段） */}
                          {mechanismParsed.hasExplanation && (
                            <div className="rounded-[var(--radius-Apple-md)] p-[var(--space-apple-md)] border border-[var(--color-primary-border)] bg-[var(--color-primary-container)]/40 space-y-1">
                              {mechanismParsed.structureAnalysis && <p className="text-sm"><span className="font-medium">{t('pages.formula.detail.mechanismBlock.structureLabel')}</span>{mechanismParsed.structureAnalysis}</p>}
                              {mechanismParsed.mechanismExplanation && <p className="text-sm"><span className="font-medium">{t('pages.formula.detail.mechanismBlock.explainLabel')}</span>{mechanismParsed.mechanismExplanation}</p>}
                              {mechanismParsed.synergisticAnalysis && <p className="text-sm"><span className="font-medium">{t('pages.formula.detail.mechanismBlock.synergyLabel')}</span>{mechanismParsed.synergisticAnalysis}</p>}
                              {mechanismParsed.usageInstructions && <p className="text-sm"><span className="font-medium">{t('pages.formula.detail.mechanismBlock.usageLabel')}</span>{mechanismParsed.usageInstructions}</p>}
                              {mechanismParsed.monitoringSuggestions && <p className="text-sm"><span className="font-medium">{t('pages.formula.detail.mechanismBlock.monitoringLabel')}</span>{mechanismParsed.monitoringSuggestions}</p>}
                            </div>
                          )}

                          {/* ③ 配伍协同（mechanism.synergy） */}
                          {mechanismParsed.synergy && (
                            <p className="text-sm text-[var(--text-secondary)]"><span className="font-medium">{t('pages.formula.detail.mechanismBlock.synergyLabel')}</span>{mechanismParsed.synergy}</p>
                          )}

                          {/* ④ 逐药材网络药理（mechanism.mechanisms[]） */}
                          {mechanismParsed.mechanisms.length > 0 && (
                            <div>
                              <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-1">{t('pages.formula.detail.mechanismBlock.herbTargetHeading')}</h3>
                              <div className="overflow-x-auto rounded-[var(--radius-Apple-md)] border border-[var(--border-color)]">
                                <table className="w-full text-sm">
                                  <thead className="bg-[var(--bg-tertiary)] border-b border-[var(--border-color)]">
                                    <tr>
                                      <th className="text-left p-2 font-medium">{t('pages.formula.detail.mechanismBlock.colHerb')}</th>
                                      <th className="text-left p-2 font-medium">{t('pages.formula.detail.mechanismBlock.colEffect')}</th>
                                      <th className="text-left p-2 font-medium">{t('pages.formula.detail.mechanismBlock.colCompound')}</th>
                                      <th className="text-left p-2 font-medium">{t('pages.formula.detail.mechanismBlock.colTarget')}</th>
                                      <th className="text-left p-2 font-medium">{t('pages.formula.detail.mechanismBlock.colDisease')}</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                                    {mechanismParsed.mechanisms.map((m, i) => (
                                      <tr key={i}>
                                        <td className="p-2 align-top font-medium">{m.herb || t('pages.formula.detail.mechanismBlock.notRecorded')}</td>
                                        <td className="p-2 align-top">{m.effects || t('pages.formula.detail.mechanismBlock.notRecorded')}</td>
                                        <td className="p-2 align-top">{(m.compounds?.length ? m.compounds.join('、') : t('pages.formula.detail.mechanismBlock.notRecorded'))}</td>
                                        <td className="p-2 align-top">{(m.targets?.length ? m.targets.join('、') : t('pages.formula.detail.mechanismBlock.notRecorded'))}</td>
                                        <td className="p-2 align-top">{(m.diseases?.length ? m.diseases.join('、') : t('pages.formula.detail.mechanismBlock.notRecorded'))}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          )}

                          {/* 配方级免责声明由前端 t() 生成（i18n），不再渲染后端注入的中文 disclaimer */}
                          <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('pages.formula.detail.mechanismBlock.disclaimer')}</p>
                        </div>
                      )}

                      {/* ⑤ 成分性味/功效（#1 库内真值）+ synergy score */}
                      <div className="mt-[var(--space-apple-md)] space-y-[var(--space-apple-sm)]">
                        <h3 className="text-sm font-semibold text-[var(--text-primary)]">{t('pages.formula.detail.expandDetail.componentNature')}</h3>
                        <ul className="space-y-1">
                          {ingredientList.map((ing) => {
                            const mech = getMechanism(ing.name);
                            return (
                              <li key={ing.name} className="text-sm text-[var(--text-secondary)]">
                                <span className="font-medium text-[var(--text-primary)]">{ing.displayName || ing.name}</span>
                                {ing.dosage && ing.dosage !== '-' ? `（${ing.dosage}）` : ''}
                                ：{t('pages.formula.detail.expandDetail.propertyLabel')} {mech?.property || t('pages.formula.detail.expandDetail.notRecorded')}；{t('pages.formula.detail.expandDetail.effectLabel')} {mech?.pharmacology || t('pages.formula.detail.expandDetail.notRecorded')}
                              </li>
                            );
                          })}
                        </ul>
                        {synergyParsed?.score !== null && synergyParsed?.score !== undefined && (
                          <p className="text-sm text-[var(--text-secondary)]"><span className="font-medium">{t('pages.formula.detail.mechanismBlock.synergyScoreLabel')}</span>{synergyParsed.score}</p>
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
                          {t('pages.formula.detail.editForm.copyReport')}
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* ═══ #4 适配与禁忌（safety_check 真实结构 + 结构化方解禁忌，空列表诚实"未记录"）═══ */}
                  {(safetyParsed || mechanismParsed?.suitablePopulation || mechanismParsed?.explContraindications) && !isEditing && (
                    <div className="pt-[var(--space-apple-md)] border-t border-[var(--border-color)]">
                      <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-[var(--space-apple-sm)] flex items-center gap-2">
                        <Shield size={20} className="text-[var(--color-primary-text)]" aria-hidden="true" />
                        {t('pages.formula.safety.title')}
                      </h2>
                      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-4">
                        {/* 禁忌（contraindications） */}
                        <div className="rounded-[var(--radius-Apple-md)] p-[var(--space-apple-md)] border border-[var(--color-error-border)] bg-[var(--color-error-container)]/40">
                          <h3 className="text-sm font-semibold text-[var(--color-error-text)] mb-1 flex items-center gap-1">
                            <AlertOctagon size={14} aria-hidden="true" /> {t('pages.formula.safety.contraindicationHeading')}
                          </h3>
                          {(safetyParsed?.contraindications.length ?? 0) > 0 ? (
                            <ul className="list-disc list-inside text-sm text-[var(--text-secondary)] space-y-0.5">
                              {safetyParsed?.contraindications.map((c, i) => <li key={i}>{c}</li>)}
                            </ul>
                          ) : mechanismParsed?.explContraindications ? (
                            <p className="text-sm text-[var(--text-secondary)]">{mechanismParsed.explContraindications}</p>
                          ) : (
                            <p className="text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('pages.formula.safety.notRecorded')}</p>
                          )}
                        </div>
                        {/* 警示（warnings） */}
                        <div className="rounded-[var(--radius-Apple-md)] p-[var(--space-apple-md)] border border-[color:var(--color-warning-border,#e5c07b)] bg-[color:var(--color-warning-container,#fdf6e3)]/40">
                          <h3 className="text-sm font-semibold mb-1 flex items-center gap-1">
                            <Zap size={14} aria-hidden="true" /> {t('pages.formula.safety.warningHeading')}
                          </h3>
                          {(safetyParsed?.warnings.length ?? 0) > 0 ? (
                            <ul className="list-disc list-inside text-sm text-[var(--text-secondary)] space-y-0.5">
                              {safetyParsed?.warnings.map((w, i) => <li key={i}>{w}</li>)}
                            </ul>
                          ) : (
                            <p className="text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('pages.formula.safety.notRecorded')}</p>
                          )}
                        </div>
                      </div>
                      {/* 适配人群（结构化方解） */}
                      {mechanismParsed?.suitablePopulation && (
                        <p className="text-sm text-[var(--text-secondary)] mt-[var(--space-apple-sm)]">
                          <span className="font-medium">{t('pages.formula.safety.suitablePopulation')}</span>{mechanismParsed.suitablePopulation}
                        </p>
                      )}
                      {/* 安全检查综合摘要 */}
                      {safetyParsed?.summary && (
                        <p className="text-sm text-[var(--text-secondary)] mt-[var(--space-apple-sm)]">
                          <span className="font-medium">{t('pages.formula.safety.summaryTitle')}</span>{safetyParsed.summaryText}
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
                        {t('pages.formula.detail.ingredientTable.title')}
                        <Badge variant="neutral" size="sm">
                          {t('pages.formula.detail.ingredientTable.count', { count: ingredientList.length })}
                        </Badge>
                      </h2>
                      <div className="flex items-center gap-2">
                        {totalDosage !== null && (
                          <span className="text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                            {t('pages.formula.detail.ingredientTable.totalDosage')}{' '}
                            <strong className="text-[var(--text-primary)]">{totalDosage.toFixed(2)}{dosageUnitDisplay}</strong>
                          </span>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={<Copy size={14} aria-hidden="true" />}
                          onClick={copyIngredientListToClipboard}
                          disabled={ingredientList.length === 0}
                        >
                          {t('pages.formula.detail.ingredientTable.copyList')}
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
                                <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium">{t('pages.formula.detail.ingredientTable.name')}</th>
                                <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium">{t('pages.formula.detail.ingredientTable.amount')}</th>
                                <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium">{t('pages.formula.detail.ingredientTable.percentage')}</th>
                                <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium">{t('pages.formula.detail.ingredientTable.role')}</th>
                                <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium">{t('pages.formula.detail.ingredientTable.category')}</th>
                                <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium">{t('pages.formula.detail.ingredientTable.source')}</th>
                                <th className="text-center p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium w-24">{t('pages.formula.detail.ingredientTable.foodHomology')}</th>
                                <th className="text-center p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium w-20">{t('pages.formula.detail.ingredientTable.actions')}</th>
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
                                    <td className="p-[var(--space-apple-sm)] text-[var(--text-primary)] font-medium">{ing.displayName || ing.name}</td>
                                    <td className="p-[var(--space-apple-sm)] text-[var(--text-secondary)]">{ing.dosage}</td>
                                    <td className="p-[var(--space-apple-sm)] text-[var(--text-secondary)]">{ing.percentage != null ? `${ing.percentage}%` : '-'}</td>
                                    <td className="p-[var(--space-apple-sm)] text-[var(--text-secondary)]">{ing.role || '-'}</td>
                                    <td className="p-[var(--space-apple-sm)] text-[var(--text-secondary)]">{ing.category}</td>
                                    <td className="p-[var(--space-apple-sm)] text-[var(--text-secondary)]">{ing.source}</td>
                                    <td className="p-[var(--space-apple-sm)] text-center">
                                      {ing.is_food_homology ? (
                                        <Badge variant="success" size="sm">
                                          {t('pages.formula.detail.expandDetail.yes')}
                                        </Badge>
                                      ) : (
                                        <Badge variant="neutral" size="sm">
                                          {t('pages.formula.detail.expandDetail.no')}
                                        </Badge>
                                      )}
                                    </td>
                                    <td className="p-[var(--space-apple-sm)] text-center">
                                      <button
                                        onClick={() => toggleIngredientExpand(ing.name)}
                                        className="text-xs text-[var(--color-primary-text)] hover:text-[var(--color-primary-text)] transition-colors"
                                      >
                                        {expandedIngredients.has(ing.name) ? t('pages.formula.detail.expandDetail.collapse') : t('pages.formula.detail.expandDetail.expand')}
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
                                              { label: t('pages.formula.detail.expandDetail.natureTaste'), value: mech?.property },
                                              { label: t('pages.formula.detail.expandDetail.chemistry'), value: mech?.chemistry },
                                              { label: t('pages.formula.detail.expandDetail.pharmacology'), value: mech?.pharmacology },
                                              { label: t('pages.formula.detail.expandDetail.precaution'), value: mech?.precaution },
                                            ];
                                            return cells.map((c) => (
                                              <div key={c.label}>
                                                <p className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mb-1">{c.label}</p>
                                                <p className={mech ? 'text-[var(--text-primary)]' : 'text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] italic'}>
                                                  {mechanismLoading && !mech ? t('pages.formula.detail.expandDetail.loading') : (c.value?.trim() ? c.value : t('pages.formula.detail.expandDetail.notRecorded'))}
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
                              {t('pages.formula.detail.peptideTable.heading')}
                              <Badge variant="neutral" size="sm">{peptideList.length}</Badge>
                            </h3>
                            <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mb-[var(--space-apple-sm)]">
                              {t('pages.formula.detail.peptideTable.description')}
                            </p>
                            <div className="overflow-x-auto rounded-[var(--radius-Apple-md)] border border-[var(--border-color)]">
                              <table className="w-full text-sm">
                                <thead className="bg-[var(--bg-tertiary)] border-b border-[var(--border-color)]">
                                  <tr>
                                    <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium w-12">#</th>
                                    <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium">{t('pages.formula.detail.peptideTable.colName')}</th>
                                    <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium">{t('pages.formula.detail.peptideTable.colSequence')}</th>
                                    <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium">{t('pages.formula.detail.peptideTable.colActivityType')}</th>
                                    <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium">{t('pages.formula.detail.peptideTable.colActivityValue')}</th>
                                    <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium">{t('pages.formula.detail.peptideTable.colFunctionCode')}</th>
                                    <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium">{t('pages.formula.detail.peptideTable.colOriginKingdom')}</th>
                                    <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium">{t('pages.formula.detail.peptideTable.colMechanismEvidence')}</th>
                                    <th className="text-left p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-medium">{t('pages.formula.detail.peptideTable.colSourceProtein')}</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                                  {peptideList.map((pep, idx) => {
                                    const hit = peptideLookup[pep.sequence];
                                    const known = Object.prototype.hasOwnProperty.call(peptideLookup, pep.sequence);
                                    const loading = peptideLookupLoading && !known;
                                    // 枚举值→i18n key 映射：已知枚举走 i18n（随语言切换），未知枚举原样回退（不臆造）
                                    const KINGDOM_KEY: Record<string, string> = {
                                      ANIMALIA: 'formula.detail.peptideTable.kingdom_ANIMALIA',
                                      PLANTAE: 'formula.detail.peptideTable.kingdom_PLANTAE',
                                      FUNGI: 'formula.detail.peptideTable.kingdom_FUNGI',
                                      BACTERIA: 'formula.detail.peptideTable.kingdom_BACTERIA',
                                      VIRUS: 'formula.detail.peptideTable.kingdom_VIRUS',
                                    };
                                    const EVIDENCE_KEY: Record<string, string> = {
                                      LIT_MECHANISM: 'formula.detail.peptideTable.evidence_LIT_MECHANISM',
                                      FUNCTION_ONLY: 'formula.detail.peptideTable.evidence_FUNCTION_ONLY',
                                      UNKNOWN: 'formula.detail.peptideTable.evidence_UNKNOWN',
                                    };
                                    const kingdom = hit?.origin_kingdom
                                      ? (KINGDOM_KEY[hit.origin_kingdom] ? t(KINGDOM_KEY[hit.origin_kingdom]) : hit.origin_kingdom)
                                      : t('pages.formula.detail.peptideTable.notRecorded');
                                    const evidence = hit?.mechanism_evidence_level
                                      ? (EVIDENCE_KEY[hit.mechanism_evidence_level] ? t(EVIDENCE_KEY[hit.mechanism_evidence_level]) : hit.mechanism_evidence_level)
                                      : t('pages.formula.detail.peptideTable.notRecorded');
                                    const activityTypesText = Array.isArray(hit?.activityTypes)
                                      ? hit.activityTypes.join('、')
                                      : (typeof hit?.activityTypes === 'string' ? hit.activityTypes : '');
                                    const cells: string[] = hit
                                      ? [
                                          activityTypesText.trim() ? activityTypesText : t('pages.formula.detail.peptideTable.notRecorded'),
                                          hit.activity_display?.trim() ? hit.activity_display : t('pages.formula.detail.peptideTable.notRecorded'),
                                          hit.function_type?.trim() ? hit.function_type : t('pages.formula.detail.peptideTable.notRecorded'),
                                          kingdom,
                                          evidence,
                                          hit.source?.trim() ? hit.source : t('pages.formula.detail.peptideTable.notRecorded'),
                                        ]
                                      : [];
                                    return (
                                      <tr key={`${pep.name}-${pep.sequence}-${idx}`} className="hover:bg-[var(--bg-tertiary)]/50 transition-colors">
                                        <td className="p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{idx + 1}</td>
                                        <td className="p-[var(--space-apple-sm)] text-[var(--text-primary)] font-medium">{pep.name || '-'}</td>
                                        <td className="p-[var(--space-apple-sm)] text-[var(--text-secondary)] font-mono">{pep.sequence}</td>
                                        {loading ? (
                                          <td colSpan={6} className="p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] italic">{t('pages.formula.detail.peptideTable.lookingUp')}</td>
                                        ) : !hit ? (
                                          <td colSpan={6} className="p-[var(--space-apple-sm)] text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] italic">{t('pages.formula.detail.peptideTable.notInDb')}</td>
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
                        <p>{t('pages.formula.detail.nutritionTable.noIngredients')}</p>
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
                      {t('pages.formula.detail.nutritionTable.heading')}
                      <Badge variant="neutral" size="sm">GB 28050-2025</Badge>
                    </h2>

                    {/* 营养标签 */}
                    {nutritionLoading ? (
                      <div className="flex items-center justify-center py-[var(--space-apple-xl)]">
                        <span className="text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('pages.formula.detail.nutritionTable.loading')}</span>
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
                        <p>{t('pages.formula.detail.nutritionTable.empty')}</p>
                        <p className="text-xs mt-1">{t('pages.formula.detail.nutritionTable.emptyHint')}</p>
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
                        {t('pages.formula.detail.stepsBlock.heading')}
                        <Badge variant="neutral" size="sm">
                          {t('pages.formula.detail.stepsBlock.count', { count: displaySteps.length })}
                        </Badge>
                      </h2>
                      {isEditing && (
                        <Button variant="secondary" size="sm" onClick={addStep} icon={<Plus size={14} aria-hidden="true" />}>
                          {t('pages.formula.detail.stepsBlock.addStep')}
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
                                    {t('pages.formula.detail.stepsBlock.step', { n: step.step_number })}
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
                                        aria-label={t('pages.formula.detail.stepsBlock.deleteStep', { n: step.step_number })}
                                      >
                                        {t('pages.formula.detail.stepsBlock.delete')}
                                      </Button>
                                    )}
                                  </div>
                                </div>

                                {isEditing ? (
                                  <Textarea
                                    value={step.description ?? ''}
                                    onChange={(e) => updateStepField(index, e.target.value)}
                                    placeholder={t('pages.formula.detail.stepsBlock.descriptionPlaceholder')}
                                    rows={2}
                                  />
                                ) : (
                                  <p className="text-sm text-[var(--text-secondary)] leading-relaxed mb-[var(--space-apple-sm)]">
                                    {step.description}
                                  </p>
                                )}

                                <div className="flex items-center gap-4 text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                                  {step.equipment && <span><Wrench className="w-3 h-3 inline mr-0.5" aria-hidden="true" />{t('pages.formula.detail.stepsBlock.equipment')}{step.equipment}</span>}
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
                        <p>{t('pages.formula.detail.stepsBlock.empty')}</p>
                        {isEditing && (
                          <Button variant="secondary" size="sm" onClick={addStep} icon={<Plus size={14} aria-hidden="true" />} className="mt-2">
                            {t('pages.formula.detail.stepsBlock.addStep')}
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
                      {t('pages.formula.detail.versionsBlock.heading')}
                      <Badge variant="neutral" size="sm">
                        {t('pages.formula.detail.versionsBlock.count', { count: versions?.length || 0 })}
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
                                        {t('pages.formula.detail.versionsBlock.current')}
                                      </Badge>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                                      {new Date(v.created_at).toLocaleString(i18n.language)}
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
                                    {t('pages.formula.detail.versionsBlock.compare')}
                                  </Button>

                                  {/* 回滚按钮（非当前版本才显示）*/}
                                  {!v.is_current && canEdit && has(FormulaPermission.MANAGE) && (
                                    <Button
                                      variant="danger"
                                      size="sm"
                                      icon={<History size={12} aria-hidden="true" />}
                                      onClick={async () => {
                                        const vLabel = v.version_number || v.version_label;
                                        if (
                                          !confirm(
                                            t('pages.formula.detail.versionsBlock.rollbackConfirm', { version: vLabel }),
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
                                            message: t('pages.formula.detail.versionsBlock.rolledBack', { version: vLabel }),
                                          });

                                          logger.info('版本回滚成功', { formula_id: formulaId, version: v.version_number });
                                        } catch (error: unknown) {
                                          const raw = getErrorMessage(error);
                                          const message = raw ? raw : t('pages.formula.detail.versionsBlock.rollbackFailed');
                                          addToast({ type: 'error', message });
                                          logger.error('版本回滚失败', { formula_id: formulaId, error: message });
                                        }
                                      }}
                                    >
                                      {t('pages.formula.detail.versionsBlock.rollbackTo')}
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
                        <p>{t('pages.formula.detail.versionsBlock.empty')}</p>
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
                        {t('pages.formula.detail.recommend.heading')}
                        {recommendations.length > 0 && (
                          <Badge variant="neutral" size="sm">
                            {t('pages.formula.detail.recommend.count', { count: recommendations.length })}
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
                        {t('pages.formula.detail.recommend.refresh')}
                      </Button>
                    </div>

                    {recommendations.length > 0 ? (
                      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-3 gap-4">
                        {recommendations.map((rec) => (
                          // 后端 /formulas/recommendations 返回的是"成分类"推荐（kind==='ingredient'），
                          // rec.id 是 ingredient_id，不是配方 id。若仍用 Link to /formulas/{id} 会指向
                          // 错误配方。故成分类渲染为不可点击卡片（展示成分名+匹配度+匹配理由），
                          // 不伪造配方跳转。
                          <div
                            key={rec.id}
                            className="block rounded-[var(--radius-Apple-md)] border border-[var(--border-color)] bg-[var(--bg-secondary)] p-[var(--space-apple-md)] transition-all"
                          >
                            {/* 推荐头部 */}
                            <div className="flex items-start justify-between mb-[var(--space-apple-sm)]">
                              <h4 className="font-semibold text-[var(--text-primary)] line-clamp-2">{rec.name}</h4>
                              <div className="flex-shrink-0 ml-2 px-2 py-1 rounded-[var(--radius-pill)] bg-[var(--color-primary-container)] text-[var(--color-primary-text)] text-xs font-bold">
                                {Math.round(rec.score * 100)}%
                              </div>
                            </div>

                            {/* 匹配点标签（成分类=match_reasons：药食同源/分类等） */}
                            {rec.effects.length > 0 && (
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
                            )}

                            {/* 关键成分预览：仅当推荐项自带子成分列表时渲染（成分类推荐为空，跳过） */}
                            {rec.ingredients.length > 0 && (
                              <div className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] space-y-1">
                                <p className="font-medium text-[var(--text-secondary)]">{t('pages.formula.detail.recommend.keyIngredients')}</p>
                                <div className="flex flex-wrap gap-1">
                                  {rec.ingredients.slice(0, 4).map((ing) => (
                                    <span key={ing.name} className="px-1.5 py-0.5 rounded-[var(--radius-Apple-sm)] bg-[var(--bg-tertiary)]">
                                      {ing.name}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="py-[var(--space-apple-xl)] text-center text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                        <Sparkles size={48} className="mx-auto mb-[var(--space-apple-sm)] opacity-50" aria-hidden="true" />
                        <p className="mb-[var(--space-apple-sm)]">{t('pages.formula.detail.recommend.empty')}</p>
                        <p className="text-xs">{t('pages.formula.detail.recommend.emptyHint')}</p>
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
                      {t('pages.formula.detail.explain.heading')}
                    </h2>
                  </div>

                  {!((formula.target_effects || formula.targetEffects) as string[])?.length ? (
                    <div className="p-[var(--space-apple-lg)] rounded-[var(--radius-Apple-md)] bg-[var(--bg-tertiary)] text-center text-[var(--text-muted)]">
                      {t('pages.formula.detail.explain.needTargetEffects')}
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
                        formulaName={formula.name || t('pages.formula.detail.explain.unnamedFormula')}
                        ingredients={ingredientList.map((i) => ({
                          name: i.name,
                          dosage_mg: i.dosage || 0,
                        }))}
                        targetEffects={(formula.target_effects || formula.targetEffects) as string[]}
                      />

                      {/* 导出报告 */}
                      <ReportExportPanel
                        report={undefined}
                        formulaName={formula.name || t('pages.formula.detail.explain.unnamedFormula')}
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
                        {t('pages.formula.detail.deepAnalysis.heading')}
                      </h2>
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      icon={<RefreshCw size={14} aria-hidden="true" />}
                      disabled={isAnalyzing || !ingredientList.length}
                      onClick={runAllAnalyses}
                    >
                      {isAnalyzing ? t('pages.formula.detail.deepAnalysis.analyzing') : t('pages.formula.detail.deepAnalysis.runAll')}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<Zap size={14} aria-hidden="true" />}
                      disabled={isOptimizing || !ingredientList.length}
                      onClick={runOptimizeLP}
                    >
                      {isOptimizing ? t('pages.formula.detail.deepAnalysis.optimizing') : t('pages.formula.detail.deepAnalysis.optimize')}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      icon={<Download size={14} aria-hidden="true" />}
                      disabled={isExporting}
                      onClick={() => runExportFormula('pdf')}
                    >
                      {t('pages.formula.detail.deepAnalysis.exportPdf')}
                    </Button>
                  </div>

                  {/* LP 配比优化约束输入：让"配比优化"按用户自身总剂量/成本预算重优化
                      （后端 /optimize/lp 端点本就支持这两参数，此前前端硬编码 100、不传成本上限）。
                      提交字段名 total_dosage_g 为后端 API 契约保持不变；label/aria-label 做 unit 感知，
                      重量份配方不误标「克」，并加提示「重量份配比，非每日克重」。 */}
                  <div className="mt-[var(--space-apple-sm)] flex flex-wrap items-center gap-[var(--space-apple-sm)]">
                    <label className="flex items-center gap-1 text-xs text-[var(--text-secondary)]">
                      {t('pages.formula.detail.deepAnalysis.totalDosage')}{isWeightParts ? t('pages.formula.detail.deepAnalysis.dosageWeightParts') : t('pages.formula.detail.deepAnalysis.dosageGrams')}
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={lpDosage}
                        onChange={(e) => setLpDosage(e.target.value)}
                        className="w-20 px-2 py-1 text-xs rounded-[var(--radius-Apple-sm)] border border-[var(--hairline)] bg-[var(--surface-card)] text-[var(--text-primary)]"
                        aria-label={t('pages.formula.detail.deepAnalysis.totalDosage') + (isWeightParts ? t('pages.formula.detail.deepAnalysis.dosageWeightParts') : t('pages.formula.detail.deepAnalysis.dosageGrams'))}
                        placeholder="100"
                      />
                    </label>
                    <label className="flex items-center gap-1 text-xs text-[var(--text-secondary)]">
                      {t('pages.formula.detail.deepAnalysis.maxCost')}
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        value={lpMaxCost}
                        onChange={(e) => setLpMaxCost(e.target.value)}
                        className="w-24 px-2 py-1 text-xs rounded-[var(--radius-Apple-sm)] border border-[var(--hairline)] bg-[var(--surface-card)] text-[var(--text-primary)]"
                        aria-label={t('pages.formula.detail.deepAnalysis.maxCost')}
                        placeholder={t('pages.formula.detail.deepAnalysis.unlimited')}
                      />
                    </label>
                  </div>
                  {/* unit 感知提示：重量份配比不是每日克重，避免把 263.5 份误当克送入优化器 */}
                  {isWeightParts && (
                    <p className="mt-[var(--space-apple-sm)] text-xs text-[var(--text-muted)]">
                      {t('pages.formula.detail.deepAnalysis.weightPartsHint')}
                    </p>
                  )}

                  {!ingredientList.length && (
                    <div className="p-[var(--space-apple-md)] rounded-[var(--radius-Apple-md)] bg-[var(--color-warning-container)] border border-[var(--color-warning-border)]">
                      <p className="text-sm text-[var(--color-warning-text)]">
                        {t('pages.formula.detail.deepAnalysis.addIngredientsFirst')}
                      </p>
                    </div>
                  )}

                  {/* 协同效应 */}
                  <AnalysisCard
                    title={t('pages.formula.detail.analysisCard.synergy')}
                    icon={<TestTubes size={16} aria-hidden="true" />}
                    result={analysisSynergy}
                    loading={isAnalyzing}
                    onRun={() => {
                      runAnalysis('synergy');
                    }}
                  >
                    {analysisSynergy && renderSynergyResult(analysisSynergy, t)}
                  </AnalysisCard>

                  {/* 稳定性预测 */}
                  <AnalysisCard
                    title={t('pages.formula.detail.analysisCard.stability')}
                    icon={<Thermometer size={16} aria-hidden="true" />}
                    result={analysisStability}
                    loading={isAnalyzing}
                    onRun={() => runAnalysis('stability')}
                  >
                    {analysisStability && renderStabilityResult(analysisStability, t)}
                  </AnalysisCard>

                  {/* 风味预测 */}
                  <AnalysisCard
                    title={t('pages.formula.detail.analysisCard.flavor')}
                    icon={<Zap size={16} aria-hidden="true" />}
                    result={analysisTaste}
                    loading={isAnalyzing}
                    onRun={() => runAnalysis('taste')}
                  >
                    {analysisTaste && renderTasteResult(analysisTaste, t)}
                  </AnalysisCard>

                  {/* 效果预测 */}
                  <AnalysisCard
                    title={t('pages.formula.detail.analysisCard.pkpd')}
                    icon={<Activity size={16} aria-hidden="true" />}
                    result={analysisEffect}
                    loading={isAnalyzing}
                    onRun={() => runAnalysis('effect')}
                  >
                    {analysisEffect && renderEffectResult(analysisEffect, t)}
                  </AnalysisCard>

                  {/* 兼容性检测 */}
                  <AnalysisCard
                    title={t('pages.formula.detail.analysisCard.compatibility')}
                    icon={<CheckCircle2 size={16} aria-hidden="true" />}
                    result={analysisCompat}
                    loading={isAnalyzing}
                    onRun={() => runAnalysis('compat')}
                  >
                    {analysisCompat && renderCompatResult(analysisCompat, t)}
                  </AnalysisCard>

                  {/* 安全检查 */}
                  <AnalysisCard
                    title={t('pages.formula.detail.analysisCard.safety')}
                    icon={<Shield size={16} aria-hidden="true" />}
                    result={analysisSafety}
                    loading={isAnalyzing}
                    onRun={() => runAnalysis('safety')}
                  >
                    {analysisSafety && renderSafetyResult(analysisSafety, t)}
                  </AnalysisCard>

                  {/* AI 生成时循证溯源快照（#2：保存时落库的 GA 多目标评分 + RAG 引用）
                      真循证——展示当初生成时真实计算的评分与知识库引用，非详情页重算。
                      仅在配方确有此快照时展示（旧配方/手动配方无此数据则不渲染，诚实缺省）。 */}
                  {aiRecParsed && (
                    <div className="mt-[var(--space-apple-md)] p-[var(--space-apple-md)] rounded-[var(--radius-Apple-md)] bg-[var(--surface-card)] border border-[var(--hairline)]">
                      <h3 className="text-sm font-medium text-[var(--text-primary)] mb-[var(--space-apple-sm)] flex items-center gap-1">
                        <Sparkles size={14} aria-hidden="true" />
                        {t('pages.formula.detail.evidenceSnapshot.heading')}
                        {aiRecParsed.generatedBy && (
                          <span className="text-xs font-normal text-[var(--text-secondary)]">
                            {t('pages.formula.detail.evidenceSnapshot.engineLabel', { engine: aiRecParsed.generatedBy })}
                          </span>
                        )}
                      </h3>
                      {aiRecParsed.hasScores && (
                        <div className="grid grid-cols-2 min-[480px]:grid-cols-3 gap-[var(--space-apple-sm)] text-sm">
                          {([
                            [t('pages.formula.detail.evidenceSnapshot.efficacy'), aiRecParsed.scores.efficacy],
                            [t('pages.formula.detail.evidenceSnapshot.cost'), aiRecParsed.scores.cost],
                            [t('pages.formula.detail.evidenceSnapshot.taste'), aiRecParsed.scores.taste],
                            [t('pages.formula.detail.evidenceSnapshot.stability'), aiRecParsed.scores.stability],
                            [t('pages.formula.detail.evidenceSnapshot.overall'), aiRecParsed.scores.overall],
                            [t('pages.formula.detail.evidenceSnapshot.synergy'), aiRecParsed.scores.synergy],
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
                          <p className="font-medium text-[var(--text-primary)] mb-1">{t('pages.formula.detail.evidenceSnapshot.ragRef')}</p>
                          <pre className="whitespace-pre-wrap break-words max-h-40 overflow-y-auto p-[var(--space-apple-sm)] rounded-[var(--radius-Apple-sm)] bg-[var(--surface-band)] border border-[var(--hairline)]">
                            {JSON.stringify(aiRecParsed.rag, null, 2)}
                          </pre>
                        </div>
                      )}
                      {aiRecParsed.generatedAt && (
                        <p className="mt-[var(--space-apple-sm)] text-xs text-[var(--text-secondary)]">
                          {t('pages.formula.detail.evidenceSnapshot.generatedAt')}{aiRecParsed.generatedAt}
                        </p>
                      )}
                    </div>
                  )}

                  {/* 配比优化结果 */}
                  {optimizationResult && (
                    <div className="mt-[var(--space-apple-md)] p-[var(--space-apple-md)] rounded-[var(--radius-Apple-md)] bg-[var(--color-accent-container)] border border-[var(--color-accent-border)]">
                      <h3 className="text-sm font-medium text-[var(--color-accent-text)] mb-[var(--space-apple-sm)]">
                        {t('pages.formula.detail.optimizationResult.heading')}
                      </h3>
                      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 md:grid-cols-4 gap-[var(--space-apple-sm)] text-sm">
                        <div>
                          <span className="text-[var(--color-accent-text)]">{t('pages.formula.detail.optimizationResult.totalCost')}</span>
                          <span className="font-bold ml-1">{optimizationResult.min_cost?.toFixed(2)} {t('pages.formula.detail.optimizationResult.yuan')}</span>
                        </div>
                        <div>
                          <span className="text-[var(--color-accent-text)]">{t('pages.formula.detail.optimizationResult.solveTime')}</span>
                          <span className="font-bold ml-1">{optimizationResult.solve_time_ms?.toFixed(0)} ms</span>
                        </div>
                        <div>
                          <span className="text-[var(--color-accent-text)]">{t('pages.formula.detail.optimizationResult.feasible')}</span>
                          <span className={`font-bold ml-1 ${optimizationResult.feasible ? 'text-[var(--color-success-text)]' : 'text-[var(--color-error-text)]'}`}>
                            {optimizationResult.feasible ? t('pages.formula.detail.optimizationResult.yes') : t('pages.formula.detail.optimizationResult.no')}
                          </span>
                        </div>
                        <div>
                          <span className="text-[var(--color-accent-text)]">{t('pages.formula.detail.optimizationResult.ingredientCount')}</span>
                          <span className="font-bold ml-1">{optimizationResult.ratios?.length ?? 0}</span>
                        </div>
                      </div>
                      {optimizationResult.ratios?.length > 0 && (
                        <div className="mt-[var(--space-apple-sm)] space-y-1">
                          <p className="text-xs text-[var(--color-accent-text)]">{t('pages.formula.detail.optimizationResult.optimalRatio')}</p>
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
                          {isOptimizing ? t('pages.formula.detail.optimizationResult.applying') : t('pages.formula.detail.optimizationResult.apply')}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          icon={<Save size={14} aria-hidden="true" />}
                          onClick={() => runSaveAnalysis('optimization', optimizationResult)}
                        >
                          {t('pages.formula.detail.optimizationResult.saveResult')}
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
                <CardTitle as="h2">{t('pages.formula.detail.audit.heading')}</CardTitle>
                <CardDescription>{t('pages.formula.detail.audit.description')}</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <Textarea
              value={reviewNotes}
              onChange={(e) => setReviewNotes(e.target.value)}
              placeholder={t('pages.formula.detail.audit.notesPlaceholder')}
              rows={3}
              error={
                reviewAction === 'approve' && !reviewNotes.trim()
                  ? t('pages.formula.detail.audit.needNotes')
                  : reviewAction === 'reject' && !reviewNotes.trim()
                    ? t('pages.formula.detail.audit.needRejectReason')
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
              {t('pages.formula.detail.audit.reject')}
            </Button>
            <Button icon={<CheckCircle2 size={16} aria-hidden="true" />} onClick={() => handleReview(true)} loading={reviewMut.isPending}>
              {t('pages.formula.detail.audit.approve')}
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
            <CardTitle as="h2">{t('pages.formula.detail.comments.heading')}</CardTitle>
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
                placeholder={replyTo ? t('pages.formula.detail.comments.replyPlaceholder') : t('pages.formula.detail.comments.commentPlaceholder')}
                rows={2}
                className="!text-sm"
              />
              <div className="flex items-center justify-between mt-[var(--space-apple-sm)]">
                {replyTo && (
                  <button
                    onClick={() => setReplyTo(null)}
                    className="text-xs text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
                  >
                    {t('pages.formula.detail.comments.cancelReply')}
                  </button>
                )}
                <div className="ml-auto">
                  <Button
                    size="sm"
                    onClick={() => createCommentMut.mutate({ content: commentText, parent_id: replyTo || undefined })}
                    loading={createCommentMut.isPending}
                    disabled={!commentText.trim()}
                  >
                    {t('pages.formula.detail.comments.submit')}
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
            <div className="py-[var(--space-apple-lg)] text-center text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('pages.formula.detail.comments.empty')}</div>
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
            <CardTitle as="h2">{t('pages.formula.detail.timeline.heading')}</CardTitle>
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
              <CardTitle as="h2">{t('pages.formula.detail.experiments.heading')}</CardTitle>
              {experiments.length > 0 && (
                <Badge variant="neutral" size="sm">{experiments.length}</Badge>
              )}
            </div>
            <Link to={`/experiments/new?formula_id=${formulaId}`}>
              <Button variant="ghost" size="sm" icon={<Plus size={14} aria-hidden="true" />}>
                {t('pages.formula.detail.experiments.newExperiment')}
              </Button>
            </Link>
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          {experiments.length === 0 ? (
            <div className="text-center py-[var(--space-apple-xl)]">
              <TestTubes size={32} className="mx-auto text-[var(--text-muted)] mb-[var(--space-apple-sm)]" aria-hidden="true" />
              <p className="text-sm text-[var(--text-muted)]">{t('pages.formula.detail.experiments.empty')}</p>
              <p className="text-xs text-[var(--text-muted)] mt-1">{t('pages.formula.detail.experiments.emptyHint')}</p>
              <Link to={`/experiments/new?formula_id=${formulaId}`} className="mt-[var(--space-apple-sm)] inline-block">
                <Button size="sm" variant="secondary" icon={<Plus size={12} aria-hidden="true" />}>
                  {t('pages.formula.detail.experiments.createFromFormula')}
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
        title={t('pages.formula.detail.deleteConfirm.title')}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <Alert variant="destructive">{t('pages.formula.detail.deleteConfirm.irreversibleWarning')}</Alert>

          <div className="rounded-[var(--radius-Apple-sm)] bg-[var(--color-error-container)] border border-[var(--color-error-border)] p-[var(--space-apple-md)]">
            <p className="font-semibold text-[var(--color-error-text)] mb-[var(--space-apple-sm)]">{t('pages.formula.detail.deleteConfirm.formulaToDelete')}</p>
            <p className="text-[var(--color-error-text)] font-mono text-sm bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-sm)] px-2 py-1">
              {formula.name}
            </p>
          </div>

          {/* 关联影响提示 */}
          <div className="text-sm text-[var(--text-secondary)] space-y-1">
            <p className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-[var(--radius-pill)] bg-[var(--color-warning-container)]" />
              {t('pages.formula.detail.deleteConfirm.relatedComments', { count: commentsData?.total ?? 0 })}
            </p>
            <p className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-[var(--radius-pill)] bg-[var(--color-warning-container)]" />
              {t('pages.formula.detail.deleteConfirm.clearHistory')}
            </p>
          </div>

          {/* 确认方式：输入配方名称或勾选确认框 */}
          <div className="space-y-[var(--space-apple-sm)] pt-[var(--space-apple-sm)] border-t border-[var(--border-color)]">
            <label className="flex items-center gap-2 cursor-pointer min-h-[44px]">
              <Checkbox checked={deleteConfirmed} onCheckedChange={(checked) => setDeleteConfirmed(checked === true)} aria-label={t('pages.formula.detail.deleteConfirm.understandCheckbox')} />
              <span className="text-sm text-[var(--text-primary)]">{t('pages.formula.detail.deleteConfirm.understandCheckbox')}</span>
            </label>

            <div className="space-y-1">
              <label className="text-sm font-medium text-[var(--text-primary)]">{t('pages.formula.detail.deleteConfirm.inputNameLabel')}</label>
              <Input
                value={deleteInputValue}
                onChange={(e) => setDeleteInputValue(e.target.value)}
                placeholder={t('pages.formula.detail.deleteConfirm.inputNamePlaceholder', { name: formula.name })}
                error={deleteInputValue && deleteInputValue !== formula.name ? t('pages.formula.detail.deleteConfirm.nameMismatch') : undefined}
              />
            </div>
          </div>

          <div className="flex justify-end gap-[var(--space-apple-sm)] pt-[var(--space-apple-md)]">
            <Button variant="ghost" onClick={() => setShowDeleteConfirm(false)}>
              {t('pages.formula.detail.actions.cancel')}
            </Button>
            <Button
              variant="danger"
              icon={<Trash2 size={16} aria-hidden="true" />}
              onClick={handleDelete}
              disabled={!deleteConfirmed || deleteInputValue !== formula.name}
            >
              {t('pages.formula.detail.deleteConfirm.confirmDelete')}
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
        title={t('pages.formula.detail.compareModal.formulaCompare')}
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

      {/* 操作日志面板：配方级审计轨迹（targetId 过滤到当前配方） */}
      <OperationLogPanel
        open={showLogPanel}
        onClose={() => setShowLogPanel(false)}
        targetId={String(formulaId)}
        targetType="formula"
      />

      {/* 版本对比 Modal */}
      <Modal
        open={showVersionDiff}
        onClose={() => {
          setShowVersionDiff(false);
          setSelectingDiffSide(null);
        }}
        title={t('pages.formula.detail.compareModal.versionCompare')}
        maxWidth="max-w-4xl"
      >
        {selectingDiffSide ? (
          <div className="space-y-4">
            <p className="text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
              {t('pages.formula.detail.compareModal.selectPrompt', {
                current:
                  selectingDiffSide === 'left'
                    ? diffLeftVersion
                      ? `v${diffLeftVersion.version}`
                      : ''
                    : diffRightVersion
                      ? `v${diffRightVersion.version}`
                      : '',
              })}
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
                        {new Date(v.created_at).toLocaleDateString(i18n.language)}
                      </span>
                    </div>
                    {v.change_summary && <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mt-0.5">{v.change_summary}</p>}
                  </button>
                ))}
            </div>
            <div className="flex justify-end">
              <Button variant="ghost" size="sm" onClick={() => setSelectingDiffSide(null)}>
                {t('pages.formula.detail.actions.cancel')}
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