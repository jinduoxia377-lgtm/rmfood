/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * 肽链结构分析器 - 增强版
 * 功能：完整分析、结构转换、数据库查询、对比分析、历史记录、可视化图表
 */
import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { peptideStructureService } from '@/services/professional/peptideStructureService';
import { Button, Input, Card, Badge, Pagination } from '@/components/ui';
import { MoleculeViewer3D } from '@/components/molecule';
import {
  Beaker, ArrowRightLeft, Dna, ShieldCheck, Activity, FlaskConical,
  AlertCircle, CheckCircle, Database, GitCompare as Compare, History, BarChart3,
  Search, TrendingUp, Download, Trash2, Plus, X, Copy,
  Layers, Zap, Target, Bot, ZoomIn, Expand, Leaf, Utensils, ChevronDown, MinusCircle,
} from 'lucide-react';

// 使用全局echarts对象（按需注入，见下方 loadEcharts）
declare global {
  interface Window {
    echarts?: any;
  }
}

/**
 * ⚡ P3 性能优化：按需加载 ECharts（2026-10-27）。
 * 此前 echarts.min.js（~1MB）在 index.html 的 <head> 全局加载，导致 *每个* 页面
 * （含 AI 助手页）都要下载它，与关键路径 JS bundle 争抢带宽，直接拉高 FCP/LCP/页面加载。
 * 它是本文件「肽结构视图」的唯一消费者，故改为组件挂载且确实要渲染图表时才注入同源脚本，
 * 单例 Promise 避免重复注入，加载失败时优雅降级（不影响其他功能）。
 */
let echartsLoadPromise: Promise<any> | null = null;
function loadEcharts(): Promise<any> {
  if (window.echarts) return Promise.resolve(window.echarts);
  if (echartsLoadPromise) return echartsLoadPromise;
  echartsLoadPromise = new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = '/echarts/echarts.min.js';
    s.async = true;
    s.onload = () => resolve(window.echarts);
    s.onerror = () => {
      echartsLoadPromise = null; // 允许后续重试
      resolve(undefined);
    };
    document.head.appendChild(s);
  });
  return echartsLoadPromise;
}

// ECharts 渲染到 canvas/svg，无法解析 `var(--x, fallback)` 这类 CSS 变量
// （会退化为黑色，暗色模式下坐标轴/标题文字不可见）。此处读取计算后的实际色值。
function cssColor(varName: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
    return v || fallback;
  } catch {
    return fallback;
  }
}

// ariaLabel：图表替代文本（供屏幕阅读器）；role 默认 img。缺省 ariaLabel 时退化为 role=presentation
// （装饰性/已有相邻文案说明），避免空的 role="img" 反而干扰辅助技术。
const ReactECharts = ({ option, style, ariaLabel, role = 'img' }: { option: any; style?: any; ariaLabel?: string; role?: string }) => {
  const { t } = useTranslation();
  // 有效 role：仅当提供了 ariaLabel 时才应用（默认 img）；否则不设 role，
  // 避免产生「有 img 角色却无替代文本」的空 img，反而干扰辅助技术。
  const effectiveRole = ariaLabel ? role : undefined;
  const chartRef = useRef<HTMLDivElement>(null);
  const chartInstance = useRef<any>(null);
  const echartsModuleRef = useRef<any>(null);
  // null = 加载中，false = 加载失败，true = 就绪
  const [echartsReady, setEchartsReady] = useState<boolean | null>(null);

  // ① 仅负责注入 echarts 脚本并标记就绪（不碰 DOM ref）
  useEffect(() => {
    let disposed = false;
    loadEcharts().then((echarts) => {
      if (disposed) return;
      echartsModuleRef.current = echarts ?? null;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setEchartsReady(!!echarts);
    });
    return () => {
      disposed = true;
    };
  }, []);

  // ② echarts 就绪且 option 变化时，在已挂载的 chartRef 上 init / setOption。
  //    依赖 [echartsReady, option]：解决原实现「empty deps + ref 未挂载即 return」
  //    导致图表永远空白的缺陷，并让后续重新分析时图表跟随新数据更新。
  useEffect(() => {
    if (echartsReady !== true) return;
    const echarts = echartsModuleRef.current;
    if (!echarts || !chartRef.current) return;

    if (!chartInstance.current) {
      chartInstance.current = echarts.init(chartRef.current, null, { renderer: 'svg' });
    }
    chartInstance.current.setOption(option, true);
  }, [echartsReady, option]);

  // ③ 容器尺寸变化时重排（侧栏折叠 / 窗口缩放 / Tab 切换后重新可见）
  //     ECharts 只在 init 时测量一次尺寸，不监听容器变化，缺此逻辑会导致图表被裁切或留白。
  useEffect(() => {
    if (echartsReady !== true) return;
    const el = chartRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      // 容器被隐藏时宽高为 0，此时 resize 会报错，跳过
      if (el.clientWidth > 0 && el.clientHeight > 0) {
        chartInstance.current?.resize();
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [echartsReady]);

  // ④ 卸载时释放实例
  useEffect(() => {
    return () => {
      if (chartInstance.current) {
        chartInstance.current.dispose();
        chartInstance.current = null;
      }
    };
  }, []);

  if (echartsReady === false) {
    return (
      <div style={{ ...style, width: '100%' }} className="w-full h-full flex items-center justify-center bg-[var(--bg-tertiary)] rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)]" role={effectiveRole} aria-label={ariaLabel}>
        <span className="text-xs text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}chart.loadFailed`)}</span>
      </div>
    );
  }
  if (echartsReady === null) {
    // 加载占位：与最终图表保持相同尺寸（width:100%），避免加载完成瞬间发生布局偏移（CLS）
    return (
      <div style={{ ...style, width: '100%' }} className="w-full h-full flex items-center justify-center bg-[var(--bg-tertiary)] rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)]" role={effectiveRole} aria-label={ariaLabel}>
        <span className="text-xs text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}chart.loading`)}</span>
      </div>
    );
  }

  // 就绪分支：容器承载 role + aria-label，让 ECharts 渲染的 SVG/Canvas 对屏幕阅读器有可读的替代文本
  return <div ref={chartRef} style={{ ...style, width: '100%' }} className="w-full h-full" role={effectiveRole} aria-label={ariaLabel} />;
};

// ─── 类型定义 ───
interface PeptideAnalysisResult {
  sequence: string;
  smiles?: string;
  selfies?: string;
  molecular_weight: number;
  isoelectric_point: number;
  hydrophobicity: number;
  ace_inhibition: ActivityScore;
  antioxidant: ActivityScore;
  antimicrobial: ActivityScore;
  dpp4_inhibition?: ActivityScore;
  ml_model?: MLModelInfo;
  safety: SafetyInfo;
  taste: TasteInfo;
  source: SourceInfo;
  analysis_time: string;
}

interface MLModelInfo {
  name: string;
  ace_score: number | null;
  method: 'ml' | 'fallback_rule' | 'unavailable';
  library_size: number;
  training_samples: number;
  validation_samples: number;
  library_real_count: number;
  library_synth_count: number;
  library_pubmed_count?: number;
  include_pubmed?: boolean;
  train_real_count: number;
  train_synth_count: number;
  validation_accuracy: number | null;
  validation_f1: number | null;
  validation_balanced_accuracy: number | null;
  validation_majority_baseline: number | null;
  validation_precision: number | null;
  validation_recall: number | null;
  metrics_note?: string;
  is_trustworthy?: boolean;
  trust_note?: string;
  balanced_accuracy?: number | null;
  trained_on_real_only?: boolean;
  decision_threshold?: number;
  is_predicted_active?: boolean | null;
  // Step C-2 泛化测试：序列级 5 折防泄漏数字 + 长肽 LOO 警示
  gen_five_fold_f1?: number | null;
  gen_five_fold_balanced?: number | null;
  gen_loo_long_recall?: number | null;
  short_peptide_bias?: string;
  honest_note?: string;
}

interface ActivityScore {
  score: number;
  /** 后端等级：none/low/medium/high/very_high…；未知字符串原样展示，前端不自己定档 */
  level: string;
  /** 置信度 0..1（可能缺省/NaN，展示前统一夹紧） */
  confidence?: number | null;
  is_active?: boolean | null;
  /** 活性基序（后端可选返回） */
  motifs?: string[] | null;
  /**
   * 基序靶点语义（后端可选返回，并行开发中）：key=基序模式串（如 'PP'），value=中文靶点说明（如 'Pro-Pro二肽'）。
   * 前端只做忠实搬运 + 展示，绝不自行编造释义；字段缺失/非法时按 {} 处理，退化为只显示模式串。
   */
  motif_notes?: Record<string, string> | null;
  /**
   * 评分构成（后端可选返回，并行开发中）：key=构成项名（如 'motif_contribution'/'feature_contribution'），
   * value=该分量对总分的**加权贡献值**（如 score=0.6×基序+0.4×理化 时，motif_contribution≈0.6×基序分）。
   * 前端只做忠实搬运 + 归一化为百分比展示，绝不自行编造分量；字段缺失/非法/空时按 {} 处理，退化为不显示拆解。
   */
  score_breakdown?: Record<string, number> | null;
}

interface SafetyInfo {
  food_score: number;
  is_allergen: boolean;
  is_toxic: boolean;
  digestibility: string;
  allergen_source?: string | null;
  allergen_evidence?: string | null;
  toxic_source?: string | null;
  toxic_evidence?: string | null;
  digestibility_reason?: string | null;
  peptic_resistance?: boolean;
  proteolytic_resistance?: boolean;
  overall_risk?: string;
  warnings?: string[];
}

interface TasteInfo {
  bitterness: number;
  umami: number;
}

interface SourceInfo {
  food?: string;
  database?: string;
  references: string[];
}

// 3D分子坐标类型
interface Atom3D {
  element: string;
  x: number;
  y: number;
  z: number;
  atomic_num: number;
}

interface Bond3D {
  start: number;
  end: number;
  type: string;
}

interface Molecule3DData {
  success: boolean;
  smiles: string;
  atom_count: number;
  bond_count: number;
  molecular_weight: number;
  atoms: Atom3D[];
  bonds: Bond3D[];
}

interface HistoryRecord {
  id: number;
  sequence: string;
  molecular_weight: number;
  food_safety_score: number;
  ace_inhibition_score: number;
  antioxidant_score: number;
  antimicrobial_score: number;
  is_allergen: boolean;
  is_toxic: boolean;
  digestibility: string;
  created_at: string;
}

interface DatabasePeptide {
  sequence: string;
  source_protein?: string;
  activity_type?: string;
  activity_value?: number;
  activity_unit?: string;
  molecular_weight?: number;
  food_source?: string;
  source_database: string;
  is_synthetic?: boolean;
  provenance?: string;
}

type TabType = 'analyze' | 'convert' | 'database' | 'compare' | 'history' | 'batch' | 'deep' | 'optimize' | 'synergy' | 'advanced';

// ─── 工具函数 ───
// ⚠ 这里刻意不再提供「score >= 0.8 → 绿 / >= 0.5 → 黄 / else 红」这类前端自造阈值：
// 项目红线是「不编造数值/级别」，等级只能来自后端 level 字段（见 levelColor）。

// ─── 活性维度（雷达图 / 柱状图 / 数值条 / 热力图 / 进度条共用同一份定义）──────────
// 只放「活性」维度：食品安全 51/100 是安全性评分，不是活性——把它混进活性雷达/柱状图
// 会让语义失真；而 DPP-IV 抑制是真实活性维度，之前却被漏掉（与下方「活性预测」列表不一致）。
// 维度顺序在此唯一定义，雷达/柱状/进度条/热力图都从 ACTIVITY_DIM_SPECS 派生，避免各处口径漂移。
// 活性等级文案走 i18n：模块级无法调用 t()，这里只存 key，运行时由 levelZh(t, level) 解析
const ACTIVITY_LEVEL_KEY: Record<string, string> = {
  none: 'pp.level.none', pass: 'pp.level.none', low: 'pp.level.low', medium: 'pp.level.medium',
  moderate: 'pp.level.medium', high: 'pp.level.high', very_high: 'pp.level.veryHigh',
};

type ActivityDimKey = 'ace' | 'antioxidant' | 'antimicrobial' | 'dpp4';

// 活性维度文案同样走 i18n：key 后缀见 PEPTIDE_I18N_PREFIX + dimKey
const PEPTIDE_I18N_PREFIX = 'pages.database.peptide.';
const ACT_DIM_LABEL_KEY: Record<ActivityDimKey, string> = {
  ace: 'pp.dim.ace', antioxidant: 'pp.dim.antioxidant', antimicrobial: 'pp.dim.antimicrobial', dpp4: 'pp.dim.dpp4',
};
const ACT_DIM_SHORT_KEY: Record<ActivityDimKey, string> = {
  ace: 'pp.dimShort.ace', antioxidant: 'pp.dimShort.antioxidant', antimicrobial: 'pp.dimShort.antimicrobial', dpp4: 'pp.dimShort.dpp4',
};
const ACT_DIM_PROGRESS_KEY: Record<ActivityDimKey, string> = {
  ace: 'pp.dimProgress.ace', antioxidant: 'pp.dimProgress.antioxidant', antimicrobial: 'pp.dimProgress.antimicrobial', dpp4: 'pp.dimProgress.dpp4',
};

interface ActivityDimSpec {
  key: ActivityDimKey;
}

const ACTIVITY_DIM_SPECS: ActivityDimSpec[] = [
  { key: 'ace' },
  { key: 'antioxidant' },
  { key: 'antimicrobial' },
  // 可选维度：后端返回了才出现（缺失 ≠ 0 分）
  { key: 'dpp4' },
];

interface ActivityDim {
  key: ActivityDimKey;
  label: string;          // i18n key（tooltip / 图下数值条），渲染时经 t() 解析
  short: string;          // i18n key（雷达轴名 / 柱状图 x 轴 / 热力图 x 轴短名）
  progressLabel: string;  // i18n key（进度条标签）
  score: number;          // 归一化到 0..1（仅用于画图）
  raw: number;            // 接口原始分值（已保证为有限数）
  level: string;          // low / medium / high…（未知字符串原样保留）
  confidence: number | null; // 0..1，缺省/非法时为 null（不显示，而不是显示 0%）
  motifs: string[];       // 活性基序（可能为空）
  motifNotes: Record<string, string>; // 基序模式串→靶点说明（后端 motif_notes，缺失/非法为 {}）
  isActive: boolean | null; // 后端二元判定「是否为活性」：true/false 忠实反映，缺省/非布尔为 null（省略，不伪装）
  scoreBreakdown: Record<string, number>; // 评分构成：构成项→加权贡献值（后端 score_breakdown，缺失/非法/空为 {}）
}

function levelZh(t: TFunction, level?: string): string {
  if (!level) return '—';
  const key = ACTIVITY_LEVEL_KEY[level.toLowerCase()];
  return key ? t(`${PEPTIDE_I18N_PREFIX}${key}`) : level; // 未知等级原样展示
}

/** 等级配色：高=绿、中=黄、低=红、无/未知=灰（颜色有语义，不自己定档） */
function levelColor(level?: string): string {
  const l = (level || '').toLowerCase();
  if (l === 'high' || l === 'very_high') return '#10b981';
  if (l === 'medium' || l === 'moderate') return '#eab308';
  if (l === 'low') return '#ef4444';
  if (l === 'none' || l === 'pass') return '#9ca3af';
  // 没有 level / 未知 level → 中性灰：不猜档，也不把「没测」染成红/绿
  return '#9ca3af';
}

/**
 * 消化性档位（后端 digestibility：high/medium/low/unknown）→ i18n key。
 * 前端不臆断档位，未知字符串原样展示（digestLabel 兜底）。
 */
const DIGEST_KEY: Record<string, string> = {
  high: 'safety.digest.high', medium: 'safety.digest.medium',
  low: 'safety.digest.low', unknown: 'safety.digest.unknown',
};

/** 综合风险档位（后端 overall_risk：high/medium/low）→ i18n key。 */
const RISK_KEY: Record<string, string> = {
  high: 'safety.risk.high', medium: 'safety.risk.medium', low: 'safety.risk.low',
};

/** 消化性档位本地化：命中映射走 i18n，未命中原样展示（不编造档位）。 */
function digestLabel(t: TFunction, v?: string | null): string {
  if (!v) return '—';
  const k = DIGEST_KEY[v.toLowerCase()];
  return k ? t(`${PEPTIDE_I18N_PREFIX}${k}`) : v;
}

/** 综合风险档位本地化：命中映射走 i18n，未命中原样展示。 */
function riskLabel(t: TFunction, v?: string | null): string {
  if (!v) return '—';
  const k = RISK_KEY[v.toLowerCase()];
  return k ? t(`${PEPTIDE_I18N_PREFIX}${k}`) : v;
}

/** 溶解度分类档位（后端 _classify_solubility：highly_soluble/soluble/slightly_soluble/poorly_soluble）→ i18n key。 */
const SOLUBILITY_CLASS_KEY: Record<string, string> = {
  highly_soluble: 'solubility.classHighlySoluble',
  soluble: 'solubility.classSoluble',
  slightly_soluble: 'solubility.classSlightlySoluble',
  poorly_soluble: 'solubility.classPoorlySoluble',
};

/** 溶解度分类本地化：命中映射走 i18n，未命中原样展示（不编造档位）。 */
function solubilityClassLabel(t: TFunction, v?: string | null): string {
  if (!v) return '—';
  const k = SOLUBILITY_CLASS_KEY[v.toLowerCase()];
  return k ? t(`${PEPTIDE_I18N_PREFIX}${k}`) : v;
}

/** 变体突变类型（后端 variant_type/mutation_type：point/truncation/extension/scramble）→ i18n key。 */
const MUTATION_TYPE_KEY: Record<string, string> = {
  point: 'variants.mutPoint',
  truncation: 'variants.mutTruncation',
  extension: 'variants.mutExtension',
  scramble: 'variants.mutScramble',
};

/** 突变类型本地化：命中映射走 i18n，未命中原样展示。 */
function mutationTypeLabel(t: TFunction, v?: string | null): string {
  if (!v) return '—';
  const k = MUTATION_TYPE_KEY[v.toLowerCase()];
  return k ? t(`${PEPTIDE_I18N_PREFIX}${k}`) : v;
}

/** ML 方法枚举（ml/fallback_rule/unavailable）→ 已有的 ml.method* 完整文案；未命中原样展示。 */
function mlMethodLabel(t: TFunction, v?: string | null): string {
  if (!v) return '—';
  const map: Record<string, string> = {
    ml: 'ml.methodMl',
    fallback_rule: 'ml.methodFallback',
    unavailable: 'ml.methodUnavailable',
  };
  const k = map[v.toLowerCase()];
  return k ? t(`${PEPTIDE_I18N_PREFIX}${k}`) : v;
}

/**
 * 后端活性维度标识符 → 本地化维度名。深度分析 bioactivity_predictions 与 Pareto 目标列
 * 用 ACE_inhibitory/antioxidant/DPP_IV_inhibitory 等英文标识符作键，直接 replace+capitalize
 * 会把英文原样展示。命中的映射到 dim.* 本地化名；无对应活性维度 key 的（permeability/stability/
 * solubility 等理化属性）诚实回退到清洗后的原始串，不臆造维度名。
 */
const DIM_IDENTIFIER_KEY: Record<string, string> = {
  ace_inhibitory: 'dim.ace',
  antioxidant: 'dim.antioxidant',
  antimicrobial: 'dim.antimicrobial',
  dpp4_inhibitory: 'dim.dpp4',
  dpp_iv_inhibitory: 'dim.dpp4',
};

function dimIdentifierLabel(t: TFunction, id?: string | null): string {
  if (!id) return '—';
  const k = DIM_IDENTIFIER_KEY[id.toLowerCase()];
  // 未命中：下划线转空格原样展示（如 permeability→permeability），不编造本地化维度名
  return k ? t(`${PEPTIDE_I18N_PREFIX}${k}`) : id.replace(/_/g, ' ');
}

/**
 * 综合风险等级配色：与 levelColor 语义**相反**——这是「风险」不是「活性强度」，
 * 高风险=红、中=黄、低=绿、未知/缺省=中性灰。仅映射后端已返回的档位，不自行造档。
 */
function riskColor(risk?: string | null): string {
  const r = (risk || '').toLowerCase();
  if (r === 'high' || r === 'very_high') return '#ef4444';
  if (r === 'medium' || r === 'moderate') return '#eab308';
  if (r === 'low') return '#10b981';
  return '#9ca3af';
}

/**
 * 忠实格式化安全性数值（胃蛋白酶/蛋白水解抗性等）：后端可能是 0~1 分值或百分比标度，
 * 前端不臆断量纲、不乘 100、不补 0，仅去掉多余的尾随零（0.8500→0.85，2→2）。
 * 非有限数 / null / undefined → null，调用方据此省略整格，绝不显示编造值。
 */
/**
 * 抗性布尔字段（胃蛋白酶/蛋白水解抗性）→ 可读中文。
 * 后端返回 true/false 表示「是否具该抗性」；缺省/非布尔返回 null（调用方省略整格）。
 * 忠实搬运后端布尔，绝不前端反推。
 */
function safetyResistText(t: TFunction, v?: boolean | null): string | null {
  if (typeof v !== 'boolean') return null;
  return v ? t(`${PEPTIDE_I18N_PREFIX}common.yes`) : t(`${PEPTIDE_I18N_PREFIX}common.no`);
}

/** 归一化并夹紧：后端若返回 NaN / >1 / <0，ECharts 会画出 NaN 或越界图形 */
function normScore(v?: number | null): number {
  return Number.isFinite(v as number) ? Math.min(1, Math.max(0, v as number)) : 0;
}

/** 置信度 → 百分比文本；缺省 / 非法 / 0 时返回 null（调用方据此省略整行，绝不显示 0%） */
function confPct(v?: number | null): string | null {
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) return null;
  return `${(normScore(v) * 100).toFixed(0)}%`;
}

/** 基序摘要：最多列 3 个，超出显示「等 n 个」 */
function motifText(t: TFunction, motifs?: string[] | null): string {
  const list = (motifs || []).filter((m): m is string => typeof m === 'string' && m.trim().length > 0);
  if (list.length === 0) return '';
  if (list.length <= 3) return list.join('、');
  return t(`${PEPTIDE_I18N_PREFIX}common.motifMore`, { count: list.length, shown: list.slice(0, 3).join('、') });
}

/**
 * motifs 为空时的诚实文案：后端确实对该维度跑过基序匹配、只是未命中任何已知活性模式。
 * 显式说明「查过但无命中」，与同页「缺此维度」「无活性预测」的诚实口径对齐，
 * 避免用户把「整行省略」误读成「没这数据」。（G1，不依赖 motif_notes，独立生效）
 */
const MOTIF_EMPTY_KEY = 'pp.motifEmpty';

/**
 * 协同分析药材快捷按钮：value 是传后端/写入 input 的中文药材名（后端按中文名查 TCMSP），
 * key 是显示标签的 i18n 后缀（synergy.herb.*）。显示与查询值分离——按钮文案本地化，
 * 但实际查询参数恒为中文，保证后端检索正确。
 */
const SYNERGY_HERB_OPTIONS: { value: string; key: string }[] = [
  { value: '黄芪', key: 'huangqi' },
  { value: '人参', key: 'renshen' },
  { value: '枸杞子', key: 'gouqizi' },
  { value: '山楂', key: 'shanzha' },
  { value: '菊花', key: 'juhua' },
  { value: '葛根', key: 'gegen' },
  { value: '酸枣仁', key: 'suanzaoren' },
  { value: '灵芝', key: 'lingzhi' },
];

/**
 * 切换药材快捷按钮：把 herbInput 按逗号切分为 token，已含 herb 则剔除、否则追加，再拼回字符串。
 * 用 split/filter/join 而非正则删逗号，避免中/后段药材名被粘连成一个无效 token
 * （原实现 prev.replace(/,,?/, '') 非全局，删「人参」会把「黄芪,人参,枸杞子」变成「黄芪枸杞子」，
 *  提交时被当成单个无效药材传后端）。查询值恒为中文药材名，保证后端 TCMSP 检索正确。
 */
function toggleHerbToken(input: string, herb: string): string {
  const tokens = input.split(',').map(s => s.trim()).filter(Boolean);
  const next = tokens.includes(herb)
    ? tokens.filter(t => t !== herb)
    : [...tokens, herb];
  return next.join(',');
}

/**
 * 基序摘要（带靶点语义）：每个模式串旁附 motifNotes 的说明，如 PP（Pro-Pro二肽）。
 * motifNotes 里没有该模式串时只显示模式串本身——绝不前端编造释义。
 * 最多列 3 个，超出显示「等 n 个」；空 motifs 返回 ''（由调用方决定是否显示诚实文案）。
 */
function motifTextWithNotes(t: TFunction, motifs?: string[] | null, notes?: Record<string, string>): string {
  const list = (motifs || []).filter((m): m is string => typeof m === 'string' && m.trim().length > 0);
  if (list.length === 0) return '';
  const safeNotes = notes && typeof notes === 'object' ? notes : {};
  const render = (m: string): string => {
    const note = safeNotes[m];
    // 只在说明是非空字符串时附加，避免出现「PP（undefined）」这类脏文本
    return typeof note === 'string' && note.trim().length > 0 ? `${m}（${note}）` : m;
  };
  if (list.length <= 3) return list.map(render).join('、');
  return t(`${PEPTIDE_I18N_PREFIX}common.motifMore`, { count: list.length, shown: list.slice(0, 3).map(render).join('、') });
}

/** 图表无障碍兜底：把活性谱拼成一句话，供 ECharts 容器 role="img" 的 aria-label 使用 */
function activityAriaText(t: TFunction, data: PeptideAnalysisResult): string {
  const dims = buildActivityDims(t, data);
  if (dims.length === 0) return t(`${PEPTIDE_I18N_PREFIX}chart.noActivityPrediction`);
  return dims.map((d) => `${t(`${PEPTIDE_I18N_PREFIX}${d.label}`)} ${Math.round(d.score * 100)}%`).join('、');
}

/** 给十六进制颜色加透明度（热力图用：同一等级色按分值深浅表达强弱） */
function withAlpha(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = Number.parseInt(full, 16);
  if (!Number.isFinite(n) || full.length !== 6) return hex;
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Math.min(1, Math.max(0, alpha))})`;
}

/**
 * 评分构成项 key→i18n key：motif_contribution→「基序匹配」、feature_contribution→「理化特征」，
 * 其它未知 key 用通用兜底（原样 key）。仅在后端返回构成项时用于展示，绝不前端编造分量。
 */
const BREAKDOWN_LABEL_KEY: Record<string, string> = {
  motif_contribution: 'pp.breakdown.motif',
  feature_contribution: 'pp.breakdown.feature',
  charge_contribution: 'pp.breakdown.charge',
};

/** 构成项配色：基序=蓝、理化=绿、电荷=琥珀、其它未知项=中性紫（只区分「来自哪」，不含好坏语义） */
const BREAKDOWN_COLORS: Record<string, string> = {
  motif_contribution: '#3b82f6',
  feature_contribution: '#10b981',
  charge_contribution: '#f59e0b',
};

function breakdownLabelZh(t: TFunction, key: string): string {
  const k = BREAKDOWN_LABEL_KEY[key];
  return k ? t(`${PEPTIDE_I18N_PREFIX}${k}`) : key;
}

function breakdownColor(key: string): string {
  return BREAKDOWN_COLORS[key] || '#8b5cf6';
}

/**
 * 清洗后端 score_breakdown：仅保留值为有限数字的构成项，缺失/非法/空一律为 {}（诚实退化，不显示拆解）。
 * 这里不做任何数值加工（不补 0、不归一化），归一化到百分比由展示层基于真实贡献值计算。
 */
function sanitizeBreakdown(bd?: Record<string, number> | null): Record<string, number> {
  if (!bd || typeof bd !== 'object') return {};
  const out: Record<string, number> = {};
  for (const k of Object.keys(bd)) {
    const v = bd[k];
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
  }
  return out;
}

/** 评分构成拆解段：把各构成项加权贡献值除以总分得整数百分比（总分≈各贡献之和） */
interface BreakdownSeg { key: string; label: string; color: string; pct: number }

function computeBreakdownSegments(t: TFunction, breakdown: Record<string, number>): BreakdownSeg[] {
  const keys = Object.keys(breakdown);
  if (keys.length === 0) return [];
  const total = keys.reduce((s, k) => s + breakdown[k], 0);
  // 总贡献非正时无法归一化（如全 0 / 负分），诚实退化不显示，避免除零或负百分比误导
  if (!(total > 0)) return [];
  return keys.map((k) => ({
    key: k,
    label: breakdownLabelZh(t, k),
    color: breakdownColor(k),
    pct: Math.round((breakdown[k] / total) * 100),
  }));
}

/** 面板/tooltip 共用的评分构成一行文本：如「评分构成：基序匹配 60% / 理化特征 40%」；无有效拆解返回 '' */
function breakdownText(t: TFunction, breakdown: Record<string, number>): string {
  const segs = computeBreakdownSegments(t, breakdown);
  if (segs.length === 0) return '';
  return segs.map((s) => `${s.label} ${s.pct}%`).join(' / ');
}

function getActivityScore(data: PeptideAnalysisResult, key: ActivityDimKey): ActivityScore | undefined {
  switch (key) {
    case 'ace': return data.ace_inhibition;
    case 'antioxidant': return data.antioxidant;
    case 'antimicrobial': return data.antimicrobial;
    case 'dpp4': return data.dpp4_inhibition;
    default: return undefined;
  }
}

function buildActivityDims(t: TFunction, data: PeptideAnalysisResult): ActivityDim[] {
  const dims: ActivityDim[] = [];
  for (const spec of ACTIVITY_DIM_SPECS) {
    const scoreObj = getActivityScore(data, spec.key);
    // 可选维度（DPP-IV）缺失时直接跳过：缺数据 ≠ 0 分，不伪造 0 分
    if (!scoreObj) continue;
    const raw = scoreObj.score;
    dims.push({
      key: spec.key,
      label: ACT_DIM_LABEL_KEY[spec.key],
      short: ACT_DIM_SHORT_KEY[spec.key],
      progressLabel: ACT_DIM_PROGRESS_KEY[spec.key],
      score: normScore(raw),
      raw: Number.isFinite(raw) ? raw : 0,
      level: typeof scoreObj.level === 'string' ? scoreObj.level : '',
      confidence: typeof scoreObj.confidence === 'number' && Number.isFinite(scoreObj.confidence) ? scoreObj.confidence : null,
      motifs: Array.isArray(scoreObj.motifs) ? scoreObj.motifs.filter((m): m is string => typeof m === 'string') : [],
      // 基序靶点语义：仅当后端返回合法对象时搬运，否则为 {}（退化到只显示模式串，绝不前端编造释义）
      motifNotes: scoreObj.motif_notes && typeof scoreObj.motif_notes === 'object' ? scoreObj.motif_notes : {},
      // 后端二元判定，忠实搬运：仅布尔值原样保留，缺省/非布尔一律为 null（绝不前端阈值反推、绝不把 null 伪装成 false）
      isActive: typeof scoreObj.is_active === 'boolean' ? scoreObj.is_active : null,
      // 评分构成：仅当后端返回合法对象时搬运，否则为 {}（退化到不显示拆解，绝不前端编造分量）
      scoreBreakdown: sanitizeBreakdown(scoreObj.score_breakdown),
    });
  }
  return dims;
}

/** 图下数值条：雷达图本身不显示刻度数值，这里把每个维度的百分比与等级写成可读文字 */
function ActivityValueRow({ dims, allZero = false }: { dims: ActivityDim[]; allZero?: boolean }) {
  const { t } = useTranslation();
  // 结构转换会产出临时结果（活性全 0）：明确说明「无活性预测」，不把它当真实 0 分展示
  if (allZero) {
    return (
      <div className="mt-1 text-[11px] leading-4 text-[var(--text-muted,#9A9A9F)]">
        {t(`${PEPTIDE_I18N_PREFIX}chart.noActivityConversion`)}
      </div>
    );
  }
  return (
    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] leading-4">
      {dims.map((d) => (
        <span key={d.key} className="inline-flex items-center gap-1 text-[var(--text-muted,#9A9A9F)]">
          <span className="inline-block w-1.5 h-1.5 rounded-full" style={{ backgroundColor: levelColor(d.level) }} />
          <span>{t(`${PEPTIDE_I18N_PREFIX}${d.label}`)}</span>
          <span className="font-mono font-medium text-[var(--text-secondary,#374151)] dark:text-[var(--text-secondary-dark,#E5E7EB)]">
            {(d.score * 100).toFixed(0)}%
          </span>
          <span>{levelZh(t, d.level)}</span>
        </span>
      ))}
    </div>
  );
}

/** 等级图例：高/中/低/无 四个语义色块（全页共用；不在雷达图、柱状图各重复一遍） */
const ACTIVITY_LEVEL_LEGEND: Array<{ level: string; key: string }> = [
  { level: 'low', key: 'pp.level.low' },
  { level: 'medium', key: 'pp.level.medium' },
  { level: 'high', key: 'pp.level.high' },
  { level: 'none', key: 'pp.level.none' },
];

function ActivityLevelLegend({ className = '' }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] leading-4 text-[var(--text-muted,#9A9A9F)] ${className}`}>
      <span>{t(`${PEPTIDE_I18N_PREFIX}chart.levelLegend`)}</span>
      {ACTIVITY_LEVEL_LEGEND.map((it) => (
        <span key={it.level} className="inline-flex items-center gap-1">
          <span className="inline-block w-2.5 h-2.5 rounded-[2px]" style={{ backgroundColor: levelColor(it.level) }} />
          {t(`${PEPTIDE_I18N_PREFIX}${it.key}`)}
        </span>
      ))}
      <span className="inline-flex items-center gap-1">
        <span className="inline-block w-2.5 h-2.5 rounded-[2px] border border-dashed border-[var(--border-color)]" />
        {t(`${PEPTIDE_I18N_PREFIX}chart.noData`)}
      </span>
    </div>
  );
}

// ─── 活性预测进度条（颜色只来自后端 level，宽度来自 score）───
// isActive 为后端二元判定（true/false 忠实展示，null=后端缺省 → 不渲染标记，绝不前端阈值反推）。
function ScoreProgress({ label, score, level, confidence, isActive }: {
  label: string;
  score: number;
  level?: string;
  confidence?: number | null;
  isActive?: boolean | null;
}) {
  const pct = normScore(score);
  const { t } = useTranslation();
  // 没有 level → 中性灰；绝不再用前端自造的 0.8/0.5 阈值染色
  const color = level ? levelColor(level) : '#9ca3af';
  const conf = confPct(confidence);
  return (
    <div className="space-y-1">
      {/* 层级强化（P1-6）：score% 升为主视觉（大号半粗等宽数字），label 降为次级小字，
          等级保留彩色小字，置信度进一步弱化到 11px muted——让「分值+等级」一眼突出，细节退后。 */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
        <span className="inline-flex items-baseline gap-1.5 text-xs">
          <span className="text-[var(--text-secondary,#6B7280)] dark:text-[var(--text-secondary-dark,#9CA3AF)]">{label}</span>
          {/* is_active 内联降级标记：不再独占一行，只在后端确实给出判定时显示 */}
          {isActive !== null && isActive !== undefined && (
            <span
              className={`text-[11px] ${isActive ? 'text-[var(--color-primary-text,#1D6F42)]' : 'text-[var(--text-muted,#9A9A9F)]'}`}
              title={isActive ? t(`${PEPTIDE_I18N_PREFIX}active.yesTitle`) : t(`${PEPTIDE_I18N_PREFIX}active.noTitle`)}
            >
              · {isActive ? t(`${PEPTIDE_I18N_PREFIX}active.yes`) : t(`${PEPTIDE_I18N_PREFIX}active.no`)}
            </span>
          )}
        </span>
        <span className="inline-flex items-baseline gap-1.5">
          <span className="text-xs font-medium" style={{ color }}>{level ? levelZh(t, level) : t(`${PEPTIDE_I18N_PREFIX}chart.noLevel`)}</span>
          {conf && <span className="text-[11px] text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}chart.confidence`, { conf })}</span>}
          <span
            className="font-mono text-base font-semibold tabular-nums text-[var(--text-primary,#111827)] dark:text-[var(--text-primary-dark,#F3F4F6)]"
            style={{ color }}
          >
            {(pct * 100).toFixed(1)}%
          </span>
        </span>
      </div>
      <div className="w-full bg-[var(--border-color)] dark:bg-[var(--bg-secondary)] rounded-[var(--radius-pill)] h-2">
        <div
          className="h-2 rounded-[var(--radius-pill)] transition-all duration-500"
          style={{ width: `${pct * 100}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
}

/**
 * 评分构成迷你堆叠条：把各构成项贡献按比例画成一段彩色条 + 整数百分比标注，
 * 直观表达「这个分主要来自基序匹配还是理化特征」。仅在有有效 breakdown 时由调用方渲染，
 * 组件内部对空数据也做诚实退化（不显示假值）。百分比基于真实加权贡献值归一化，标注「构成近似」避免误导精确到小数。
 */
function ScoreBreakdown({ breakdown }: { breakdown: Record<string, number> }) {
  const { t } = useTranslation();
  const segs = computeBreakdownSegments(t, breakdown);
  if (segs.length === 0) return null; // 缺失/非法/全 0 → 省略拆解，绝不编造分量
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-x-2 text-[11px] text-[var(--text-muted,#9A9A9F)]">
        <span>{t(`${PEPTIDE_I18N_PREFIX}breakdown.title`)}</span>
        <span>{t(`${PEPTIDE_I18N_PREFIX}breakdown.approx`)}</span>
      </div>
      <div className="flex w-full h-1.5 rounded-[var(--radius-pill)] overflow-hidden bg-[var(--border-color)] dark:bg-[var(--bg-secondary)]">
        {segs.map((s) => (
          <div
            key={s.key}
            className="h-full transition-all duration-500"
            style={{ width: `${s.pct}%`, backgroundColor: s.color }}
            // s.label 已由 computeBreakdownSegments→breakdownLabelZh 经 t() 解析成目标语言文案，
            // 这里不能再包 t(PEPTIDE_I18N_PREFIX + s.label)，否则中文被当 key 再查、整串回显成
            // pages.database.peptide.基序贡献 这类双重前缀。
            title={`${s.label} ${s.pct}%`}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px]">
        {segs.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1 text-[var(--text-muted,#9A9A9F)]">
            <span className="inline-block w-1.5 h-1.5 rounded-full" style={{ backgroundColor: s.color }} />
            {/* s.label 已是 t() 解析后的文案，直接渲染，不再二次包 t() 造成双重前缀 */}
            <span>{s.label}</span>
            <span className="font-mono font-medium text-[var(--text-secondary,#374151)] dark:text-[var(--text-secondary-dark,#E5E7EB)]">
              {s.pct}%
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * 「活性预测」卡片内容：进度条 + 等级图例，全部由 buildActivityDims 驱动。
 *  信息层级（P0 重构 + P1-5/P1-6 精修）：
 *  - 维度间用 border-t 建立分组边界、维度内紧凑 space-y-1；
 *  - is_active 降级为进度条头部内联标记（不再独占一行）；
 *  - 评分构成默认折叠，面板级开关统一控制全部维度（避免 4 个独立开关）；
 *  - 等级只在进度条头部彩色呈现一次（原底部冗余等级徽章行已删除）；
 *  - score% 升为主视觉、label/置信度弱化（P1-6 分值主导）；
 *  - 活性基序行从每维抽出，聚合到面板底部「活性基序详情」折叠区（P1-5），
 *    复用同一面板级受控开关范式（useState + aria-expanded + ChevronDown）。
 *  诚实空态红线：折叠区内每维仍逐维列出基序——有命中显「模式（靶点说明）」，
 *  无命中显式写 MOTIF_EMPTY_TEXT，绝不因折叠而静默省略。
 */
function ActivityPredictionPanel({ data }: { data: PeptideAnalysisResult }) {
  const { t } = useTranslation();
  const dims = useMemo(() => buildActivityDims(t, data), [t, data]);
  const allZero = dims.every((d) => d.score === 0);
  // 面板级受控折叠：评分构成 / 活性基序详情各一个开关，分别控制 4 维对应区块
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [showMotifs, setShowMotifs] = useState(false);
  return (
    <div className="space-y-[var(--space-apple-sm)]">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <ActivityLevelLegend />
        {/* 评分构成折叠开关，风格与 P0-4 一致；活性基序详情开关在其折叠区标题行（见下） */}
        <button
          type="button"
          onClick={() => setShowBreakdown((v) => !v)}
          aria-expanded={showBreakdown}
          className="inline-flex items-center gap-1 text-[11px] text-primary select-none cursor-pointer"
        >
          {showBreakdown ? t(`${PEPTIDE_I18N_PREFIX}breakdown.collapse`) : t(`${PEPTIDE_I18N_PREFIX}breakdown.expand`)}
          <ChevronDown
            className={`w-3 h-3 transition-transform ${showBreakdown ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>
      </div>
      {dims.map((d, i) => (
        <div
          key={d.key}
          className={`space-y-1 ${i > 0 ? 'border-t border-[var(--border-color)] pt-[var(--space-apple-sm)]' : ''}`}
        >
          <ScoreProgress
            // d.progressLabel 是 i18n key 后缀（如 'pp.dimProgress.ace'），ScoreProgress 的 label
            // 语义是「渲染即用文案」，必须在调用方经 t() 解析，否则进度条标签会显示原始 key 字面量。
            label={t(`${PEPTIDE_I18N_PREFIX}${d.progressLabel}`)}
            score={d.score}
            level={d.level || undefined}
            confidence={d.confidence}
            isActive={d.isActive}
          />
          {/* 评分构成：默认折叠，展开时才渲染（后端 score_breakdown 缺失/空时 ScoreBreakdown 自身退化不显示） */}
          {showBreakdown && <ScoreBreakdown breakdown={d.scoreBreakdown} />}
        </div>
      ))}
      {allZero && (
        <p className="text-[11px] leading-4 text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}chart.noActivityConversion`)}</p>
      )}
      {/* 活性基序详情折叠区（P1-5）：聚合 4 维基序，默认折叠；展开后逐维列出，
          有命中显基序+靶点语义，无命中显式 MOTIF_EMPTY_TEXT（诚实空态，不静默省略）。 */}
      <div className="border-t border-[var(--border-color)] pt-[var(--space-apple-sm)] space-y-1">
        <button
          type="button"
          onClick={() => setShowMotifs((v) => !v)}
          aria-expanded={showMotifs}
          className="flex w-full items-center justify-between gap-2 text-[11px] text-primary select-none cursor-pointer"
        >
          <span>{t(`${PEPTIDE_I18N_PREFIX}chart.motifDetailTitle`)}</span>
          <ChevronDown
            className={`w-3 h-3 transition-transform ${showMotifs ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>
        {showMotifs && (
          <div className="space-y-1">
            {dims.map((d) => (
              <p key={d.key} className="text-[11px] text-[var(--text-muted,#9A9A9F)]">
                <span className="text-[var(--text-secondary,#6B7280)] dark:text-[var(--text-secondary-dark,#9CA3AF)]">
                  {t(`${PEPTIDE_I18N_PREFIX}${d.progressLabel}`)}：
                </span>
                {d.motifs.length > 0 ? motifTextWithNotes(t, d.motifs, d.motifNotes) : t(`${PEPTIDE_I18N_PREFIX}${MOTIF_EMPTY_KEY}`)}
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// 对比雷达多条序列的配色（ECharts 不解析 CSS 变量，这里用固定色值）
const COMPARE_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4'];
const COMPARE_AREAS = [
  'rgba(59,130,246,0.10)', 'rgba(16,185,129,0.10)', 'rgba(245,158,11,0.10)',
  'rgba(239,68,68,0.10)', 'rgba(139,92,246,0.10)', 'rgba(6,182,212,0.10)',
];

// ─── 雷达图配置 ───
function RadarChart({ data }: { data: PeptideAnalysisResult }) {
  const { t } = useTranslation();
  const axisColor = cssColor('--text-secondary', '#6B7280');
  const mutedColor = cssColor('--text-muted', '#9A9A9F');
  const dims = useMemo(() => buildActivityDims(t, data), [t, data]);
  const allZero = dims.every((d) => d.score === 0);
  // 用 useMemo 稳定 option 引用：否则父组件每次输入框按键都会生成新对象，
  // 触发 ReactECharts 的 setOption 全量重绘（雷达图 + 柱状图各一次）。
  const option = useMemo(() => ({
    // 标题由卡片 h3 承载，图内不再重复一遍（原来两张图各有一个重复标题）
    radar: {
      center: ['50%', '54%'],
      // 4 轴雷达在窄卡片（canvas ~540px）下留出四周轴名空间，避免轴名压边被裁
      radius: '58%',
      // 轴名用短名（DPP-IV 而不是 DPP-IV抑制）：窄栏不压线；完整名由图下数值条给出。
      // d.short 存的是 i18n key 后缀（如 'pp.dimShort.ace'），必须经 t() 解析成目标语言短名，
      // 否则轴名会把原始 key 字面量（pp.dimShort.ace）直接画到雷达图上。
      // overflow: 'break' 让极窄容器下超长轴名折行而不是溢出裁切。
      indicator: dims.map((d) => ({ name: t(`${PEPTIDE_I18N_PREFIX}${d.short}`), max: 1 })),
      shape: 'polygon',
      splitNumber: 4,
      axisName: { color: axisColor, fontSize: 11, overflow: 'break', width: 62 },
      // 隐藏各轴 0%/25%/50%/75% 刻度数值：splitNumber:4 时它们全部挤在雷达中心严重重叠成乱码，
      // 且图下 ActivityValueRow 已给出每个维度的精确百分比，刻度数值冗余。保留 splitLine 同心网格提供比例参照。
      axisLabel: { show: false },
      splitLine: { lineStyle: { color: 'rgba(128,128,128,0.22)' } },
      splitArea: { areaStyle: { color: ['rgba(148,163,184,0.03)', 'rgba(148,163,184,0.07)'] } },
      axisLine: { lineStyle: { color: 'rgba(128,128,128,0.28)' } },
    },
    series: [{
      type: 'radar',
      symbolSize: 5,
      data: [{
        value: dims.map((d) => d.score),
        name: t(`${PEPTIDE_I18N_PREFIX}chart.activitySpectrum`),
        areaStyle: { color: 'rgba(59,130,246,0.22)' },
        lineStyle: { color: '#3b82f6', width: 2 },
        itemStyle: { color: '#3b82f6' },
      }],
    }],
    tooltip: {
      trigger: 'item',
      // 边界约束：tooltip 内容已增至 4-5 行（label/分值/等级/置信度/基序/评分构成），在 572×236 容器内易溢出卡片。
      // confine:true 让 ECharts 把 tooltip 限制在图表容器内（含边缘翻转），是权威约束；
      // 不用自定义 position——自定义函数在 contentH 超过容器高时会算出负 y 被夹到 0、tooltip 顶到容器顶再向下冲出视口，反而失控。
      // extraCssText 限宽 + 允许换行，避免基序靶点语义过长时横向撑宽。仅做边界约束，formatter 信息一条不删。
      confine: true,
      extraCssText: 'max-width:280px;white-space:normal;word-break:break-word;',
      // 分值 + 后端等级 + confidence（无 confidence 时不显示该行，不显示 0%）+ 基序（带靶点说明；无命中时显式说明而非省略），与柱状图 tooltip 口径对称。
      // trigger:'item' 下 params.dataIndex 即当前 hover 的维度轴，只渲染该维度——
      // 不可遍历全部 dims（会把 4 维×5 行=19 行全堆进 tooltip 撑到 586px 冲出视口）。
      formatter: (params: any) => {
        const d = dims[params?.dataIndex ?? 0];
        if (!d) return '';
        const conf = confPct(d.confidence);
        // 有基序显示「模式（靶点说明）」；无命中显式诚实说明，区分「查过无命中」与「没这数据」
        const motifs = d.motifs.length > 0 ? motifTextWithNotes(t, d.motifs, d.motifNotes) : t(`${PEPTIDE_I18N_PREFIX}${MOTIF_EMPTY_KEY}`);
        // 评分构成：仅有有效 breakdown 时加一行，说明分值主要来自基序匹配还是理化特征（缺失时省略，不编造）
        const bd = breakdownText(t, d.scoreBreakdown);
        // P2-8 行内层级：分值加粗放大、等级着色为主，置信度/基序/评分构成用 muted 小字弱化——
        // 信息一条不删（保 tooltip 契约），只做视觉主次。
        const detail = `<span style="color:${mutedColor};font-size:11px">`;
        return [
          t(`${PEPTIDE_I18N_PREFIX}${d.label}`),
          `<span style="font-size:13px"><b>${(d.score * 100).toFixed(1)}%</b> <span style="color:${levelColor(d.level)}">（${levelZh(t, d.level)}）</span></span>`,
          conf ? `${detail}${t(`${PEPTIDE_I18N_PREFIX}chart.confidenceColon`, { conf })}</span>` : null,
          `${detail}${t(`${PEPTIDE_I18N_PREFIX}chart.motifsColon`, { motifs })}</span>`,
          bd ? `${detail}${t(`${PEPTIDE_I18N_PREFIX}chart.breakdownColon`, { bd })}</span>` : null,
        ].filter((s): s is string => !!s).join('<br/>');
      },
    },
    legend: { show: false },
  }), [dims, axisColor, mutedColor, t]);
  if (dims.length < 3) {
    // 防御：雷达至少需要 3 个轴（正常数据契约不会走到这里）
    return <p className="text-xs text-[var(--text-muted,#9A9A9F)] py-8 text-center">{t(`${PEPTIDE_I18N_PREFIX}chart.insufficientDims`)}</p>;
  }
  return (
    <div>
      <ReactECharts option={option} style={{ height: 236 }} />
      <ActivityValueRow dims={dims} allZero={allZero} />
    </div>
  );
}

// ─── 柱状图配置 ───
function BarChart({ data }: { data: PeptideAnalysisResult }) {
  const { t } = useTranslation();
  const axisColor = cssColor('--text-secondary', '#6B7280');
  const mutedColor = cssColor('--text-muted', '#9A9A9F');
  const dims = useMemo(() => buildActivityDims(t, data), [t, data]);
  const allZero = dims.every((d) => d.score === 0);
  const option = useMemo(() => ({
    // top:30 给 80% 高柱的柱顶数值标签（fontSize:10）留够呼吸位，不被上边缘裁切；
    // bottom:8 配合 containLabel 让折行 x 轴名（width:54 + break 可能两行）完整可见不贴底
    grid: { left: 6, right: 10, bottom: 8, top: 30, containLabel: true },
    graphic: allZero
      ? [{
          // 空态：结构转换结果全 0 时，柱体高度为 0，图内明确提示避免用户看到一排空柱困惑。
          // 诚实说明「无活性预测」，不伪造数据；真实有值时不渲染（见 series 仍用真实 dims）。
          type: 'text',
          left: 'center',
          top: 'middle',
          style: {
            text: t(`${PEPTIDE_I18N_PREFIX}chart.noActivityConversion`),
            fontSize: 12,
            fill: mutedColor,
          },
        }]
      : [],
    xAxis: {
      type: 'category',
      // d.short 是 i18n key 后缀，必须经 t() 解析，否则 x 轴会把原始 key 字面量画出来。
      data: dims.map((d) => t(`${PEPTIDE_I18N_PREFIX}${d.short}`)),
      axisTick: { show: false },
      axisLabel: { color: axisColor, fontSize: 11, interval: 0, overflow: 'break', width: 54 },
      axisLine: { lineStyle: { color: 'rgba(128,128,128,0.3)' } },
    },
    yAxis: {
      type: 'value',
      min: 0,
      max: 1,
      axisLabel: {
        // 0–100%（后端分值为 0..1，轴上直接显示百分比）
        formatter: (value: number) => `${Math.round(value * 100)}%`,
        color: axisColor,
        fontSize: 11,
      },
      splitLine: { lineStyle: { color: 'rgba(128,128,128,0.12)', type: 'dashed' } },
      axisLine: { show: false },
    },
    series: [{
      type: 'bar',
      barMaxWidth: 46,
      // 只用 buildActivityDims 里真实存在的维度：缺 DPP-IV 时不画空柱/不补 0
      data: dims.map((d) => ({
        value: d.score,
        itemStyle: { color: levelColor(d.level), borderRadius: [4, 4, 0, 0], opacity: 0.92 },
      })),
      label: {
        show: true,
        position: 'top',
        // 0 分不标顶层数值（避免结构转换临时结果的 0 被读成真实测量 0）；tooltip 仍可查看
        formatter: (params: any) => (Number(params.value) > 0 ? `${(Number(params.value) * 100).toFixed(0)}%` : ''),
        fontSize: 10,
        color: axisColor,
      },
    }],
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      // 边界约束：与雷达图 tooltip 同口径——confine:true 让 ECharts 把 tooltip 限制在图表容器内（含边缘翻转），是权威约束。
      // 不用自定义 position：contentH 超容器高时会算出负 y 被夹到 0、tooltip 冲出视口，反而失控。
      // extraCssText 限宽换行，避免基序靶点/评分构成过长时横向撑宽。仅做边界约束，formatter 信息一条不删。
      confine: true,
      extraCssText: 'max-width:280px;white-space:normal;word-break:break-word;',
      formatter: (params: any) => {
        const d = dims[params?.[0]?.dataIndex ?? 0];
        if (!d) return '';
        const conf = confPct(d.confidence);
        // 评分构成：仅有有效 breakdown 时加一行，缺失时省略（不编造）
        const bd = breakdownText(t, d.scoreBreakdown);
        // P2-8 行内层级：分值加粗放大、等级着色为主；置信度/基序/评分构成 muted 小字弱化——信息一条不删。
        const detail = `<span style="color:${mutedColor};font-size:11px">`;
        return [
          t(`${PEPTIDE_I18N_PREFIX}${d.label}`),
          `<span style="font-size:13px">${t(`${PEPTIDE_I18N_PREFIX}chart.activityScoreColon`, { score: (d.score * 100).toFixed(1) })} <span style="color:${levelColor(d.level)}">· ${levelZh(t, d.level)}</span></span>`,
          conf ? `${detail}${t(`${PEPTIDE_I18N_PREFIX}chart.confidenceColon`, { conf })}</span>` : null,
          `${detail}${t(`${PEPTIDE_I18N_PREFIX}chart.motifsColon`, { motifs: d.motifs.length > 0 ? motifTextWithNotes(t, d.motifs, d.motifNotes) : t(`${PEPTIDE_I18N_PREFIX}${MOTIF_EMPTY_KEY}`) })}</span>`,
          bd ? `${detail}${t(`${PEPTIDE_I18N_PREFIX}chart.breakdownColon`, { bd })}</span>` : null,
        ].filter((s): s is string => !!s).join('<br/>');
      },
    },
  }), [dims, axisColor, mutedColor, allZero, t]);
  return (
    <div>
      <ReactECharts option={option} style={{ height: 236 }} />
      <ActivityValueRow dims={dims} allZero={allZero} />
    </div>
  );
}

// ─── 活性热力图（多肽 × 活性维度矩阵；与雷达/柱状/进度条共用 ACTIVITY_DIM_SPECS）───
function ActivityHeatmap({ results }: { results: PeptideAnalysisResult[] }) {
  const { t } = useTranslation();
  const axisColor = cssColor('--text-secondary', '#6B7280');
  const cellLabelColor = cssColor('--text-primary', '#111827');
  // 单元格分隔线跟随主题背景色（暗色模式下不再是一条刺眼的白线）
  const cellBorder = cssColor('--bg-primary', '#fff');
  // 维度取并集：任一结果含 DPP-IV 就出现该列；单行缺该维度时该单元格留「—」。
  // 维度顺序与雷达/柱状/进度条完全一致（ACTIVITY_DIM_SPECS）。
  const dims = useMemo(() => {
    const present = new Set<ActivityDimKey>();
    results.forEach((r) => buildActivityDims(t, r).forEach((d) => present.add(d.key)));
    return ACTIVITY_DIM_SPECS.filter((s) => present.has(s.key));
  }, [results, t]);

  const { points, missingCount } = useMemo(() => {
    const presentPoints: any[] = [];
    const missingPoints: any[] = [];
    results.forEach((r, row) => {
      const byKey = new Map<ActivityDimKey, ActivityDim>(buildActivityDims(t, r).map((d) => [d.key, d]));
      dims.forEach((spec, col) => {
        const d = byKey.get(spec.key);
        if (!d) {
          // 缺数据：透明虚线格 + 「—」。明确区分「缺数据」与「测过且为 0 分」
          missingPoints.push({
            value: [col, row, 0],
            missing: true,
            sequence: r.sequence,
            dimLabel: t(`${PEPTIDE_I18N_PREFIX}${ACT_DIM_LABEL_KEY[spec.key]}`),
            itemStyle: {
              color: 'transparent',
              borderColor: 'rgba(128,128,128,0.35)',
              borderWidth: 1,
              borderType: 'dashed',
            },
            label: { formatter: '—', color: axisColor },
          });
          return;
        }
        presentPoints.push({
          value: [col, row, d.score],
          level: d.level,
          sequence: r.sequence,
          dimLabel: t(`${PEPTIDE_I18N_PREFIX}${ACT_DIM_LABEL_KEY[spec.key]}`),
          confidence: d.confidence,
          motifs: d.motifs,
          // 语义色（等级） + 透明度（强度）：不再用无含义的蓝色彩虹色阶
          itemStyle: {
            color: withAlpha(levelColor(d.level), 0.30 + 0.55 * d.score),
            borderColor: cellBorder,
            borderWidth: 1,
          },
          label: { formatter: `${(d.score * 100).toFixed(0)}%` },
        });
      });
    });
    return { points: [...presentPoints, ...missingPoints], missingCount: missingPoints.length };
  }, [results, dims, axisColor, cellBorder, t]);

  const option = useMemo(() => ({
    title: {
      text: t(`${PEPTIDE_I18N_PREFIX}chart.heatmapTitle`),
      left: 'center',
      top: 5,
      textStyle: { fontSize: 12, fontWeight: 'normal', color: axisColor },
    },
    tooltip: {
      position: 'top',
      // 预防：热力图 tooltip 含 sequence/维度/分值/等级/置信度/基序多行，基序较长时可能溢出，加 confine 限制在容器内
      confine: true,
      formatter: (p: any) => {
        const data = p.data || {};
        if (data.missing) return `${data.sequence}<br/>${data.dimLabel}：${t(`${PEPTIDE_I18N_PREFIX}chart.noDimData`)}`;
        const conf = confPct(data.confidence);
        const motifs = motifText(t, data.motifs);
        return [
          data.sequence,
          `${data.dimLabel}：<b>${(Number(data.value?.[2] ?? 0) * 100).toFixed(1)}%</b>（${levelZh(t, data.level)}）`,
          conf ? t(`${PEPTIDE_I18N_PREFIX}chart.confidenceColon`, { conf }) : null,
          motifs ? t(`${PEPTIDE_I18N_PREFIX}chart.motifsColon`, { motifs }) : null,
        ].filter((s): s is string => !!s).join('<br/>');
      },
    },
    grid: { left: '8%', right: '8%', top: '20%', bottom: '14%', containLabel: true },
    xAxis: {
      type: 'category',
      data: dims.map((d) => t(`${PEPTIDE_I18N_PREFIX}${ACT_DIM_SHORT_KEY[d.key]}`)),
      splitArea: { show: true },
      axisLabel: { color: axisColor, fontSize: 11, interval: 0, overflow: 'break', width: 54 },
      axisLine: { lineStyle: { color: 'rgba(128,128,128,0.3)' } },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'category',
      data: results.map((r) => r.sequence),
      splitArea: { show: true },
      axisLabel: { color: axisColor, fontSize: 11, fontFamily: 'monospace' },
      axisLine: { lineStyle: { color: 'rgba(128,128,128,0.3)' } },
      axisTick: { show: false },
    },
    // 不配 visualMap：颜色直接取自后端 level（语义色），避免「蓝色深浅=高低」与等级脱节
    series: [{
      type: 'heatmap',
      data: points,
      label: { show: true, fontSize: 10, color: cellLabelColor },
      itemStyle: { borderColor: cellBorder, borderWidth: 1 },
      emphasis: { itemStyle: { shadowBlur: 8, shadowColor: 'rgba(0,0,0,0.3)' } },
    }],
  }), [dims, points, axisColor, cellLabelColor, cellBorder, results, t]);

  return (
    <div>
      <ActivityLevelLegend className="mb-1" />
      <ReactECharts option={option} style={{ height: Math.max(240, results.length * 36 + 96) }} ariaLabel={t(`${PEPTIDE_I18N_PREFIX}chart.heatmapTitle`)} />
      {missingCount > 0 && (
        <p className="mt-1 text-[11px] leading-4 text-[var(--text-muted,#9A9A9F)]">
          {t(`${PEPTIDE_I18N_PREFIX}chart.heatmapMissingNote`)}
        </p>
      )}
    </div>
  );
}

// ─── Pareto 前沿二维散点图 ──
function ParetoScatter({ points }: {
  points: Array<{ sequence: string; objectives: Record<string, number>; rank: number }>;
}) {
  const { t } = useTranslation();
  // 取前两个目标作为 X/Y 轴
  const data = points.map(p => {
    const keys = Object.keys(p.objectives);
    return [
      p.objectives[keys[0]] ?? 0,
      p.objectives[keys[1]] ?? 0,
      p.sequence,
      p.rank,
    ];
  });
  const k0 = Object.keys(points[0]?.objectives ?? {});
  const option = {
    title: {
      text: t(`${PEPTIDE_I18N_PREFIX}pareto.chartTitle`),
      left: 'center',
      top: 5,
      textStyle: { fontSize: 12, fontWeight: 'normal', color: 'var(--text-secondary,#6B7280)' },
    },
    tooltip: {
      // 预防：Pareto 散点 tooltip 含序列+双目标+rank 四行，靠边缘时可能溢出，加 confine 限制在容器内
      confine: true,
      // k0[0]/k0[1] 是后端目标标识符（如 ACE_inhibitory），须经 dimIdentifierLabel 本地化后再展示
      formatter: (p: any) => `${p.data[2]}<br/>${dimIdentifierLabel(t, k0[0])}: ${(p.data[0] * 100).toFixed(1)}%<br/>${k0[1] ? dimIdentifierLabel(t, k0[1]) : t(`${PEPTIDE_I18N_PREFIX}pareto.objective2`)}: ${(p.data[1] * 100).toFixed(1)}%<br/>rank: ${p.data[3]}`,
    },
    grid: { left: '6%', right: '6%', bottom: '18%', top: '20%', containLabel: true },
    xAxis: {
      name: k0[0] ? dimIdentifierLabel(t, k0[0]) : t(`${PEPTIDE_I18N_PREFIX}pareto.objective1`),
      type: 'value',
      min: 0,
      max: 1,
      nameTextStyle: { color: 'var(--text-secondary,#6B7280)', fontSize: 11 },
      axisLabel: { formatter: (v: number) => `${(v * 100).toFixed(0)}%`, color: 'var(--text-secondary,#6B7280)', fontSize: 10 },
      splitLine: { lineStyle: { color: 'rgba(128,128,128,0.1)', type: 'dashed' } },
    },
    yAxis: {
      name: k0[1] ? dimIdentifierLabel(t, k0[1]) : t(`${PEPTIDE_I18N_PREFIX}pareto.objective2`),
      type: 'value',
      min: 0,
      max: 1,
      nameTextStyle: { color: 'var(--text-secondary,#6B7280)', fontSize: 11 },
      axisLabel: { formatter: (v: number) => `${(v * 100).toFixed(0)}%`, color: 'var(--text-secondary,#6B7280)', fontSize: 10 },
      splitLine: { lineStyle: { color: 'rgba(128,128,128,0.1)', type: 'dashed' } },
    },
    series: [{
      type: 'scatter',
      data,
      symbolSize: (val: any) => (val[3] === 0 ? 18 : 12),
      itemStyle: {
        color: (p: any) => (p.data[3] === 0 ? '#16a34a' : '#3b82f6'),
        opacity: 0.85,
      },
      label: {
        show: true,
        formatter: (p: any) => p.data[2],
        position: 'top',
        fontSize: 9,
        color: 'var(--text-secondary,#6B7280)',
      },
    }],
  };
  return <ReactECharts option={option} style={{ height: 280 }} ariaLabel={t(`${PEPTIDE_I18N_PREFIX}pareto.chartTitle`)} />;
}

// ─── 对比分析组件 ───
function ComparisonView({ sequences }: { sequences: string[] }) {
  const { t } = useTranslation();
  const [results, setResults] = useState<PeptideAnalysisResult[]>([]);
  const [loading, setLoading] = useState(false);

  const handleCompare = useCallback(async () => {
    if (sequences.length < 2) return;
    setLoading(true);
    try {
      const comparisons = await Promise.all(
        sequences.map(seq => peptideStructureService.analyzePeptide(seq))
      );
      setResults(comparisons);
    } catch (e) {
      console.error('对比分析失败:', e);
    } finally {
      setLoading(false);
    }
  }, [sequences]);

  const axisColor = cssColor('--text-secondary', '#6B7280');
  // 对比雷达只画「所有序列都有」的维度（交集）：某条结果缺 DPP-IV 时不用 0 分填充伪造，
  // 而是把该维度整体省略并在图下说明（数据结构里缺维度 ≠ 测得 0 分）。
  const compareDims = useMemo(
    () => ACTIVITY_DIM_SPECS.filter((spec) => (
      results.length === 0 ? spec.key !== 'dpp4' : results.every((r) => !!getActivityScore(r, spec.key))
    )),
    [results],
  );
  const omittedDims = ACTIVITY_DIM_SPECS.filter((spec) => !compareDims.some((d) => d.key === spec.key));

  if (sequences.length < 2) {
    return (
      <div className="text-center py-8 text-[var(--text-muted,#9A9A9F)]">
        <Compare className="w-10 h-10 mx-auto mb-2 opacity-30" />
        <p className="text-sm">{t(`${PEPTIDE_I18N_PREFIX}compare.needTwo`)}</p>
      </div>
    );
  }

  return (
    <div className="space-y-[var(--space-apple-md)]">
      <div className="flex gap-2">
        <Button onClick={handleCompare} disabled={loading} className="flex-1">
          {loading ? t(`${PEPTIDE_I18N_PREFIX}common.analyzing`) : t(`${PEPTIDE_I18N_PREFIX}compare.start`)}
        </Button>
      </div>

      {results.length > 0 && (
        <div className="space-y-[var(--space-apple-md)]">
          {/* 活性热力图 */}
          <Card className="p-[var(--space-apple-md)]">
            <h3 className="text-sm font-medium mb-2 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-primary" />
              {t(`${PEPTIDE_I18N_PREFIX}compare.heatmapTitle`)}
            </h3>
            <ActivityHeatmap results={results} />
          </Card>
          {/* 对比表格 */}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border-color)]">
                  <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-left text-xs font-medium text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.sequence`)}</th>
                  <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-right text-xs font-medium text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.molWeight`)}</th>
                  <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-right text-xs font-medium text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.foodScore`)}</th>
                  <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-right text-xs font-medium text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.ace`)}</th>
                  <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-right text-xs font-medium text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.antioxidant`)}</th>
                  <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-right text-xs font-medium text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.antimicrobial`)}</th>
                  <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-center text-xs font-medium text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.allergen`)}</th>
                  <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-center text-xs font-medium text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.toxicity`)}</th>
                </tr>
              </thead>
              <tbody>
                {results.map((r, i) => (
                  <tr key={i} className="border-b border-[var(--border-color)]">
                    <td className="px-[var(--space-apple-sm)] py-2 whitespace-nowrap">
                      {/* 序列列：mono 长串无上限会撑破对比表；inline-block + max-w + truncate 才能在
                          auto 表格布局下真正截断（max-w 直接写在 td 上无效）；title 悬停看全文。 */}
                      <span
                        className="inline-block max-w-[140px] truncate align-bottom font-mono font-medium"
                        title={r.sequence}
                      >
                        {r.sequence}
                      </span>
                    </td>
                    <td className="px-[var(--space-apple-sm)] py-2 text-right">{r.molecular_weight.toFixed(1)}</td>
                    <td className="px-[var(--space-apple-sm)] py-2 text-right">
                      <span className="font-bold">{r.safety.food_score.toFixed(0)}</span>
                    </td>
                    <td className="px-[var(--space-apple-sm)] py-2 text-right">{(r.ace_inhibition.score * 100).toFixed(1)}%</td>
                    <td className="px-[var(--space-apple-sm)] py-2 text-right">{(r.antioxidant.score * 100).toFixed(1)}%</td>
                    <td className="px-[var(--space-apple-sm)] py-2 text-right">{(r.antimicrobial.score * 100).toFixed(1)}%</td>
                    <td className="px-[var(--space-apple-sm)] py-2 text-center">
                      {r.safety.is_allergen ? (
                        <span className="text-[var(--color-error-text)]">{t(`${PEPTIDE_I18N_PREFIX}common.yes`)}</span>
                      ) : (
                        <span className="text-[var(--color-success-text)]">{t(`${PEPTIDE_I18N_PREFIX}common.no`)}</span>
                      )}
                    </td>
                    <td className="px-[var(--space-apple-sm)] py-2 text-center">
                      {r.safety.is_toxic ? (
                        <span className="text-[var(--color-error-text)]">{t(`${PEPTIDE_I18N_PREFIX}common.yes`)}</span>
                      ) : (
                        <span className="text-[var(--color-success-text)]">{t(`${PEPTIDE_I18N_PREFIX}common.no`)}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* 综合评分对比图（与雷达/柱状/进度条/热力图同一份活性维度，食品安全不再混入） */}
          <div className="pt-[var(--space-apple-md)]">
            <h4 className="text-sm font-medium mb-[var(--space-apple-sm)]">{t(`${PEPTIDE_I18N_PREFIX}compare.activityTitle`)}</h4>
            <ReactECharts
              ariaLabel={t(`${PEPTIDE_I18N_PREFIX}compare.activityTitle`)}
              option={{
                radar: {
                  indicator: compareDims.map((d) => ({ name: t(`${PEPTIDE_I18N_PREFIX}${ACT_DIM_SHORT_KEY[d.key]}`), max: 1 })),
                  shape: 'polygon',
                  splitNumber: 4,
                  splitArea: { areaStyle: { color: ['rgba(148,163,184,0.03)', 'rgba(148,163,184,0.07)'] } },
                  splitLine: { lineStyle: { color: 'rgba(128,128,128,0.22)' } },
                  axisName: { color: axisColor, fontSize: 11, overflow: 'break', width: 62 },
                },
                tooltip: {
                  trigger: 'item',
                  // 预防：多肽对比雷达 tooltip 每维度一行（分值/等级/置信度），维度多时内容高，加 confine 限制在容器内
                  confine: true,
                  formatter: (params: any) => {
                    const name = params?.name ?? params?.data?.name;
                    const r = results.find((x) => x.sequence === name) ?? results[params?.dataIndex ?? 0];
                    if (!r) return '';
                    return [`<b>${r.sequence}</b>`].concat(compareDims.map((d) => {
                      const s = getActivityScore(r, d.key);
                      const conf = confPct(s?.confidence);
                      return `${t(`${PEPTIDE_I18N_PREFIX}${ACT_DIM_LABEL_KEY[d.key]}`)}：<b>${(normScore(s?.score) * 100).toFixed(1)}%</b>（${levelZh(t, s?.level)}）${conf ? ` ${t(`${PEPTIDE_I18N_PREFIX}chart.confidence`, { conf })}` : ''}`;
                    })).join('<br/>');
                  },
                },
                series: [{
                  type: 'radar',
                  symbolSize: 4,
                  data: results.map((r, i) => ({
                    value: compareDims.map((d) => normScore(getActivityScore(r, d.key)?.score)),
                    name: r.sequence,
                    lineStyle: { color: COMPARE_COLORS[i % COMPARE_COLORS.length], width: 2 },
                    itemStyle: { color: COMPARE_COLORS[i % COMPARE_COLORS.length] },
                    areaStyle: { color: COMPARE_AREAS[i % COMPARE_AREAS.length] },
                  })),
                }],
                legend: { bottom: 0, textStyle: { fontSize: 10, color: axisColor } },
              }}
              style={{ height: 280 }}
            />
            {omittedDims.length > 0 && (
              <p className="mt-1 text-[11px] leading-4 text-[var(--text-muted,#9A9A9F)]">
                {t(`${PEPTIDE_I18N_PREFIX}compare.omittedDims`, { dims: omittedDims.map((d) => t(`${PEPTIDE_I18N_PREFIX}${ACT_DIM_LABEL_KEY[d.key]}`)).join('、') })}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── 数据库查询组件 ───
function DatabaseView({ onAnalyzeSequence, initialQuery }: { onAnalyzeSequence?: (seq: string) => void; initialQuery?: string }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState(initialQuery || '');
  const [results, setResults] = useState<DatabasePeptide[]>([]);
  const [loading, setLoading] = useState(false);
  const [stats, setStats] = useState<any>(null);
  const [, setShowAll] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState<number>(0); // 保存搜索结果总数
  // 外部数据源检索状态
  const [useOnline, setUseOnline] = useState(false);
  const [extLoading, setExtLoading] = useState(false);
  const [extResults, setExtResults] = useState<DatabasePeptide[]>([]);
  const [extMeta, setExtMeta] = useState<{ seq: string; dbs: string[] } | null>(null);
  const PAGE_SIZE = 20;

  const doSearch = useCallback(async (q: string, p: number = 1) => {
setLoading(true);
    try {
      const res = await peptideStructureService.searchDatabase({ sequence: q || undefined, page: p, page_size: PAGE_SIZE });

      setResults(res.peptides);
      setTotal(res.total || 0);
      setShowAll(q === '');
    } catch (e) {
      console.error('数据库搜索失败:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  // 外部数据源检索（DFBP 本地 7540 条 + BioPeptideDB 在线可选）
  const doExternalSearch = useCallback(async (seq: string) => {
    if (!seq.trim()) return;
    setExtLoading(true); setExtResults([]); setExtMeta(null);
    try {
      const res = await peptideStructureService.externalSourceLookup(seq.trim().toUpperCase(), useOnline);
      const mapped: DatabasePeptide[] = (res.records || []).map(r => ({
        sequence: r.sequence,
        source_protein: r.source_protein ?? undefined,
        activity_type: r.activity_type ?? undefined,
        activity_value: r.activity_value ?? undefined,
        activity_unit: r.activity_unit ?? undefined,
        molecular_weight: r.molecular_weight ?? undefined,
        food_source: r.food_source ?? undefined,
        source_database: r.source_database,
      }));
      setExtResults(mapped);
      setExtMeta({ seq: seq.trim().toUpperCase(), dbs: res.databases_queried || [] });
    } catch (e: any) {
      console.error('外部检索失败:', e);
      setExtResults([]);
      setExtMeta({ seq: seq.trim().toUpperCase(), dbs: [] });
    } finally {
      setExtLoading(false);
    }
  }, [useOnline]);

  const handleLoadStats = useCallback(async () => {
    try {
      const res = await peptideStructureService.getDatabaseStatistics();
      // service 已返回 statistics 对象，直接使用
      setStats(res);
    } catch (e) {
      console.error('获取统计失败:', e);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    handleLoadStats();
    // 有预填序列（来自分析 Tab 反向跳转）则按序列搜索，否则显示前20条
    doSearch(initialQuery || '', 1);
  }, [initialQuery]);

  const handleSearch = useCallback(() => {

    setPage(1);
    doSearch(query, 1);
  }, [query, doSearch]);

  return (
    <div className="space-y-[var(--space-apple-md)]">
      {/* 搜索框 */}
      <div className="flex gap-2">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value.toUpperCase())}
          placeholder={t(`${PEPTIDE_I18N_PREFIX}db.searchPlaceholder`)}
          className="flex-1 font-mono"
          onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
        />
        <Button onClick={() => {  handleSearch(); }} disabled={loading || !query}>
          <Search className="w-4 h-4 mr-1" />
          {t(`${PEPTIDE_I18N_PREFIX}db.search`)}
        </Button>

        <Button variant="outline" onClick={() => doSearch('', 1)} disabled={loading}>
          {t(`${PEPTIDE_I18N_PREFIX}db.showAll`)}
        </Button>

        <Button
          variant="ghost"
          className="border border-[var(--color-primary-border)] dark:border-[var(--color-primary)] text-[var(--color-primary-text)] dark:text-[var(--color-primary-text)]"
          onClick={() => doExternalSearch(query)}
          disabled={extLoading || !query}
        >
          {extLoading ? <><span className="animate-spin w-3 h-3 border-2 border-current border-t-transparent rounded-[var(--radius-pill)] inline-block mr-1"/>{t(`${PEPTIDE_I18N_PREFIX}db.searching`)}</> : <><Database className="w-4 h-4 mr-1" />{t(`${PEPTIDE_I18N_PREFIX}db.externalSearch`)}</>}
        </Button>
        <label className="flex items-center gap-1.5 text-xs text-[var(--text-muted,#9A9A9F)] cursor-pointer select-none">
          <input type="checkbox" checked={useOnline} onChange={e => setUseOnline(e.target.checked)} className="accent-[var(--color-primary)]" />
          {t(`${PEPTIDE_I18N_PREFIX}db.biopeptideOnline`)}
        </label>
      </div>

      {/* 外部检索结果（并入表格，标注来源库） */}
      {extMeta && (
        <div className="space-y-2">
          <div className="flex items-center justify-between p-2.5 bg-[var(--color-primary-container)] dark:bg-[var(--color-primary-container)]/20 border border-[var(--color-primary-border)] dark:border-[var(--color-primary)] rounded-[var(--radius-Apple-sm)] text-xs">
            <span className="text-[var(--color-primary-text)] dark:text-[var(--color-primary-text)] flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5" />
              {t(`${PEPTIDE_I18N_PREFIX}db.externalSource`, { dbs: extMeta.dbs.length > 0 ? extMeta.dbs.join(' + ') : t(`${PEPTIDE_I18N_PREFIX}db.noOnlineSource`), count: extResults.length })}
            </span>
            <button onClick={() => { setExtResults([]); setExtMeta(null); }} className="text-[var(--text-muted,#9A9A9F)] hover:text-[var(--text-primary)]">{t(`${PEPTIDE_I18N_PREFIX}common.clear`)}</button>
          </div>
          {extResults.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-color)]">
                    {[t(`${PEPTIDE_I18N_PREFIX}col.sequence`), t(`${PEPTIDE_I18N_PREFIX}col.sourceDb`), t(`${PEPTIDE_I18N_PREFIX}col.sourceProtein`), t(`${PEPTIDE_I18N_PREFIX}col.activityType`), t(`${PEPTIDE_I18N_PREFIX}col.activityValue`), t(`${PEPTIDE_I18N_PREFIX}col.foodSource`), t(`${PEPTIDE_I18N_PREFIX}col.action`)].map((h, i) => (
                      <th key={i} scope="col" className={i < 6 ? 'px-[var(--space-apple-sm)] py-2 text-left text-xs font-medium text-[var(--text-muted,#9A9A9F)]' : 'px-[var(--space-apple-sm)] py-2 text-center text-xs font-medium text-[var(--text-muted,#9A9A9F)]'}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {extResults.map((p, i) => (
                    <tr key={i} className="border-b border-[var(--border-color)]">
                      <td className="px-[var(--space-apple-sm)] py-2 whitespace-nowrap">
                        <span className="inline-block max-w-[140px] truncate align-bottom font-mono font-medium" title={p.sequence}>{p.sequence}</span>
                      </td>
                      <td className="px-[var(--space-apple-sm)] py-2"><Badge variant="outline" size="sm">{p.source_database}</Badge></td>
                      <td className="px-[var(--space-apple-sm)] py-2 text-xs whitespace-nowrap">
                        <span className="inline-block max-w-[150px] truncate align-bottom" title={p.source_protein || '-'}>{p.source_protein || '-'}</span>
                      </td>
                      <td className="px-[var(--space-apple-sm)] py-2 text-xs whitespace-nowrap">
                        <span className="inline-block max-w-[120px] truncate align-bottom" title={p.activity_type || '-'}>{p.activity_type || '-'}</span>
                      </td>
                      <td className="px-[var(--space-apple-sm)] py-2 text-xs">{p.activity_value != null ? `${p.activity_value} ${p.activity_unit || ''}` : '-'}</td>
                      <td className="px-[var(--space-apple-sm)] py-2 text-xs whitespace-nowrap">
                        <span className="inline-block max-w-[130px] truncate align-bottom" title={p.food_source || '-'}>{p.food_source || '-'}</span>
                      </td>
                      <td className="px-[var(--space-apple-sm)] py-2 text-center">
                        {onAnalyzeSequence && (
                          <Button size="sm" variant="ghost" className="h-7 text-xs text-[var(--color-primary)]" onClick={() => onAnalyzeSequence(p.sequence)}>
                            <Beaker className="w-3.5 h-3.5 mr-1" />{t(`${PEPTIDE_I18N_PREFIX}db.analyze`)}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            !extLoading && (
              <div className="text-center py-4 text-xs text-[var(--text-muted,#9A9A9F)]">
                {t(`${PEPTIDE_I18N_PREFIX}db.noExternalHit`)}
              </div>
            )
          )}
        </div>
      )}

      {/* 统计信息 */}
      {stats && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-[var(--space-apple-sm)]">
          <div className="p-[var(--space-apple-sm)] bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)] text-center">
            <div className="text-2xl font-bold text-[var(--text-primary)]">{stats.total_peptides}</div>
            <div className="text-xs text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}db.totalPeptides`)}</div>
          </div>
          <div className="p-[var(--space-apple-sm)] bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)] text-center">
            <div className="text-2xl font-bold text-[var(--text-primary)]">{Object.keys(stats.activities).length}</div>
            <div className="text-xs text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}db.activityTypes`)}</div>
          </div>
          <div className="p-[var(--space-apple-sm)] bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)] text-center">
            <div className="text-2xl font-bold text-[var(--text-primary)]">{Object.keys(stats.food_sources).length}</div>
            <div className="text-xs text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.foodSource`)}</div>
          </div>
        </div>
      )}

      {/* 搜索结果 */}
      {loading && <div className="text-center py-8 text-[var(--text-muted)]">{t(`${PEPTIDE_I18N_PREFIX}common.loading`)}</div>}
      {!loading && results.length > 0 && (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border-color)]">
                  <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-left text-xs font-medium text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.sequence`)}</th>
                  <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-left text-xs font-medium text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.sourceProtein`)}</th>
                  <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-left text-xs font-medium text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.activityType`)}</th>
                  <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-right text-xs font-medium text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.activityValue`)}</th>
                  <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-left text-xs font-medium text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.foodSource`)}</th>
                  <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-left text-xs font-medium text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}db.dataSource`)}</th>
                  <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-center text-xs font-medium text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.action`)}</th>
                </tr>
              </thead>
              <tbody>
                {results.map((p, i) => (
                  <tr key={i} className="border-b border-[var(--border-color)]">
                    <td className="px-[var(--space-apple-sm)] py-2 whitespace-nowrap">
                      <span className="inline-block max-w-[140px] truncate align-bottom font-mono font-medium" title={p.sequence}>{p.sequence}</span>
                    </td>
                    <td className="px-[var(--space-apple-sm)] py-2 text-xs whitespace-nowrap">
                      <span className="inline-block max-w-[150px] truncate align-bottom" title={p.source_protein || '-'}>{p.source_protein || '-'}</span>
                    </td>
                    <td className="px-[var(--space-apple-sm)] py-2 text-xs whitespace-nowrap">
                      <span className="inline-block max-w-[120px] truncate align-bottom" title={p.activity_type || '-'}>{p.activity_type || '-'}</span>
                    </td>
                    <td className="px-[var(--space-apple-sm)] py-2 text-right text-xs">
                      {p.activity_value ? `${p.activity_value} ${p.activity_unit}` : '-'}
                    </td>
                    <td className="px-[var(--space-apple-sm)] py-2 text-xs whitespace-nowrap">
                      <span className="inline-block max-w-[130px] truncate align-bottom" title={p.food_source || '-'}>{p.food_source || '-'}</span>
                    </td>
                    <td className="px-[var(--space-apple-sm)] py-2">
                      {p.is_synthetic ? (
                        <Badge variant="warning" size="sm" title={t(`${PEPTIDE_I18N_PREFIX}db.syntheticTitle`)}>{t(`${PEPTIDE_I18N_PREFIX}db.synthetic`)}</Badge>
                      ) : (
                        <Badge variant="success" size="sm" title={p.provenance === 'hand_expanded' ? t(`${PEPTIDE_I18N_PREFIX}db.handExpandedTitle`) : t(`${PEPTIDE_I18N_PREFIX}db.coreRealTitle`)}>
                          {p.provenance === 'hand_expanded' ? t(`${PEPTIDE_I18N_PREFIX}db.handExpanded`) : t(`${PEPTIDE_I18N_PREFIX}db.real`)}
                        </Badge>
                      )}
                    </td>
                    <td className="px-[var(--space-apple-sm)] py-2 text-center">
                      {onAnalyzeSequence && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-xs text-[var(--color-primary)] hover:bg-[var(--color-primary-container)] dark:hover:bg-[var(--color-primary-container)]/20"
                          onClick={() => onAnalyzeSequence(p.sequence)}
                        >
                          <Beaker className="w-3.5 h-3.5 mr-1" />{t(`${PEPTIDE_I18N_PREFIX}db.analyze`)}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            currentPage={page}
            totalPages={Math.ceil(total / PAGE_SIZE)}
            onPageChange={(p) => { setPage(p); doSearch(query, p); }}
            total={total || stats?.total_peptides || 0}
          />
        </>
      )}

      {!loading && results.length === 0 && query && (
        <div className="text-center py-8 text-[var(--text-muted,#9A9A9F)]">
          <Database className="w-10 h-10 mx-auto mb-2 opacity-30" />
          <p className="text-sm">{t(`${PEPTIDE_I18N_PREFIX}db.noMatch`)}</p>
        </div>
      )}
    </div>
  );
}

// ─── 历史记录组件 ───
function HistoryView() {
  const { t } = useTranslation();
  const [records, setRecords] = useState<HistoryRecord[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [page] = useState(1);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const [histRes, statsRes] = await Promise.all([
        peptideStructureService.getHistory({ page, page_size: 20 }),
        peptideStructureService.getHistoryStatistics(),
      ]);
      setRecords(histRes.items);
      setStats(statsRes);
    } catch (e) {
      console.error('加载历史失败:', e);
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadHistory();
  }, [loadHistory]);

  const handleDelete = useCallback(async (id: number) => {
    try {
      await peptideStructureService.deleteHistory(id);
      setRecords(prev => prev.filter(r => r.id !== id));
    } catch (e) {
      console.error('删除失败:', e);
    }
  }, []);

  return (
    <div className="space-y-[var(--space-apple-md)]">
      {/* 统计概览 */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-[var(--space-apple-sm)]">
          <div className="p-[var(--space-apple-sm)] bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)] text-center">
            <div className="text-xl font-bold text-[var(--text-primary)]">{stats.total_analyses}</div>
            <div className="text-xs text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}history.totalAnalyses`)}</div>
          </div>
          <div className="p-[var(--space-apple-sm)] bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)] text-center">
            <div className="text-xl font-bold text-[var(--text-primary)]">{stats.avg_food_score.toFixed(1)}</div>
            <div className="text-xs text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}history.avgScore`)}</div>
          </div>
          <div className="p-[var(--space-apple-sm)] bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)] text-center">
            <div className={`text-xl font-bold ${stats.allergen_count > 0 ? 'text-[var(--color-error-text)]' : 'text-[var(--color-success-text)]'}`}>
              {stats.allergen_count}
            </div>
            <div className="text-xs text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.allergen`)}</div>
          </div>
          <div className="p-[var(--space-apple-sm)] bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)] text-center">
            <div className={`text-xl font-bold ${stats.toxic_count > 0 ? 'text-[var(--color-error-text)]' : 'text-[var(--color-success-text)]'}`}>
              {stats.toxic_count}
            </div>
            <div className="text-xs text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.toxicity`)}</div>
          </div>
        </div>
      )}

      {/* 评分分布图 */}
      {stats?.score_distribution && stats.score_distribution.length > 0 && (
        <div>
          <h4 className="text-sm font-medium mb-2">{t(`${PEPTIDE_I18N_PREFIX}history.scoreDistribution`)}</h4>
          <ReactECharts
            ariaLabel={t(`${PEPTIDE_I18N_PREFIX}history.scoreDistribution`)}
            option={{
              xAxis: {
                type: 'category',
                data: stats.score_distribution.map((d: any) => `${(d.bin * 10)}-${((d.bin + 1) * 10)}%`),
                axisLabel: { color: 'var(--text-secondary,#6B7280)', fontSize: 10 },
              },
              yAxis: {
                type: 'value',
                axisLabel: { color: 'var(--text-secondary,#6B7280)' },
                splitLine: { lineStyle: { color: 'rgba(128,128,128,0.1)' } },
              },
              series: [{
                data: stats.score_distribution.map((d: any) => d.count),
                type: 'bar',
                barWidth: '60%',
                itemStyle: { color: '#3b82f6', borderRadius: [4, 4, 0, 0] },
              }],
              // 预防：评分分布直方图默认 axis tooltip，加 confine 限制在容器内不溢出
              tooltip: { trigger: 'axis', confine: true },
            }}
            style={{ height: 180 }}
          />
        </div>
      )}

      {/* 历史记录列表 */}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[var(--border-color)]">
              <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-left text-xs font-medium text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.sequence`)}</th>
              <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-right text-xs font-medium text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.molWeight`)}</th>
              <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-right text-xs font-medium text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.foodScore`)}</th>
              <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-right text-xs font-medium text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.ace`)}</th>
              <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-right text-xs font-medium text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.antioxidant`)}</th>
              <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-right text-xs font-medium text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.antimicrobial`)}</th>
              <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-center text-xs font-medium text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.allergen`)}</th>
              <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-center text-xs font-medium text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.toxicity`)}</th>
              <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-center text-xs font-medium text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.digestibility`)}</th>
              <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-center text-xs font-medium text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.time`)}</th>
              <th scope="col" className="px-[var(--space-apple-sm)] py-2 text-center text-xs font-medium text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.action`)}</th>
            </tr>
          </thead>
          <tbody>
            {records.map((r) => (
              <tr key={r.id} className="border-b border-[var(--border-color)]">
                <td className="px-[var(--space-apple-sm)] py-2 whitespace-nowrap">
                  {/* 11 列宽表：序列列无上限会把表格撑到很宽；inline-block+max-w+truncate 截断，title 悬停看全文。 */}
                  <span className="inline-block max-w-[120px] truncate align-bottom font-mono font-medium" title={r.sequence}>{r.sequence}</span>
                </td>
                <td className="px-[var(--space-apple-sm)] py-2 text-right">{r.molecular_weight.toFixed(1)}</td>
                <td className="px-[var(--space-apple-sm)] py-2 text-right">
                  <span className="font-bold">{r.food_safety_score.toFixed(0)}</span>
                </td>
                <td className="px-[var(--space-apple-sm)] py-2 text-right">{(r.ace_inhibition_score * 100).toFixed(1)}%</td>
                <td className="px-[var(--space-apple-sm)] py-2 text-right">{(r.antioxidant_score * 100).toFixed(1)}%</td>
                <td className="px-[var(--space-apple-sm)] py-2 text-right">{((r.antimicrobial_score ?? 0) * 100).toFixed(1)}%</td>
                <td className="px-[var(--space-apple-sm)] py-2 text-center">
                  {r.is_allergen ? (
                    <span className="text-[var(--color-error-text)]">{t(`${PEPTIDE_I18N_PREFIX}common.yes`)}</span>
                  ) : (
                    <span className="text-[var(--color-success-text)]">{t(`${PEPTIDE_I18N_PREFIX}common.no`)}</span>
                  )}
                </td>
                <td className="px-[var(--space-apple-sm)] py-2 text-center">
                  {r.is_toxic ? (
                    <span className="text-[var(--color-error-text)]">{t(`${PEPTIDE_I18N_PREFIX}common.yes`)}</span>
                  ) : (
                    <span className="text-[var(--color-success-text)]">{t(`${PEPTIDE_I18N_PREFIX}common.no`)}</span>
                  )}
                </td>
                <td className="px-[var(--space-apple-sm)] py-2 text-center">{digestLabel(t, r.digestibility)}</td>
                <td className="px-[var(--space-apple-sm)] py-2 text-xs text-[var(--text-muted,#9A9A9F)]">
                  {new Date(r.created_at).toLocaleDateString()}
                </td>
                <td className="px-[var(--space-apple-sm)] py-2 text-center">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 w-6 p-0 text-[var(--color-error-text)] hover:text-[var(--color-error-text)]"
                    onClick={() => handleDelete(r.id)}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {loading && (
        <div className="text-center py-4 text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}common.loading`)}</div>
      )}
    </div>
  );
}

// ─── 批量分析组件 ──────────────────────────────────────────
function BatchAnalysisView() {
  const { t } = useTranslation();
  const [input, setInput] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 异步任务状态
  const [task, setTask] = useState<{ taskId: string; status: string; total: number; completed: number; progress: number } | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // 轮询任务状态（完成即停）
  const startPolling = useCallback((taskId: string) => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const st = await peptideStructureService.getBatchTaskStatus(taskId);
        setTask({
          taskId,
          status: st.status,
          total: st.total,
          completed: st.completed,
          progress: st.total > 0 ? Math.round((st.completed / st.total) * 100) : 0,
        });
        if (st.status === 'completed') {
          // 用任务结果填充表格
          const rows = (st.results || []).map(r => ({
            ...r,
            success: !!r && !!r.sequence,
            result: r,
          }));
          setResults(rows);
          setLoading(false);
          // eslint-disable-next-line react-hooks/immutability
          stopPolling();
        } else if (st.status === 'failed') {
          setError(st.error || t(`${PEPTIDE_I18N_PREFIX}batch.taskFailed`));
          setLoading(false);
           
          stopPolling();
        }
      } catch {
        // 轮询瞬时失败不中断
      }
    }, 2000);
  }, []);

  // eslint-disable-next-line react-hooks/preserve-manual-memoization
  const stopPolling = useCallback(() => {
    if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
  }, []);

  useEffect(() => () => stopPolling(), [stopPolling]);

  const handleBatch = useCallback(async () => {
    const seqs = input.split('\n').map(s => s.trim().toUpperCase()).filter(Boolean);
    if (seqs.length === 0) { setError(t(`${PEPTIDE_I18N_PREFIX}batch.needOne`)); return; }
    if (seqs.length > 50) { setError(t(`${PEPTIDE_I18N_PREFIX}batch.maxFifty`)); return; }
    setError(null); setResults([]);

    // 少量序列走同步批量（快），超过 10 条走异步任务化
    if (seqs.length <= 10) {
      setLoading(true);
      try {
        const res = await peptideStructureService.batchAnalyze(seqs);
        setResults((res.results || []).map(r => {
          const ok = !!r && !!r.sequence && (r.molecular_weight ?? 0) > 0;
          return { ...r, success: ok, result: ok ? r : null, error: ok ? undefined : t(`${PEPTIDE_I18N_PREFIX}batch.rowFailed`) };
        }));
      } catch (e: any) {
        setError(e.message || t(`${PEPTIDE_I18N_PREFIX}batch.failed`));
      } finally {
        setLoading(false);
      }
      return;
    }

    // 大量序列走异步：提交任务 → 轮询 /tasks/{id}
    setLoading(true);
    try {
      const submitted = await peptideStructureService.batchDeepAnalyze(seqs, 5);
      setTask({ taskId: submitted.task_id, status: 'processing', total: seqs.length, completed: 0, progress: 0 });
      startPolling(submitted.task_id);
    } catch (e: any) {
      setError(e.message || t(`${PEPTIDE_I18N_PREFIX}batch.submitFailed`));
      setLoading(false);
    }
  }, [input, startPolling, t]);

  return (
    <div className="space-y-[var(--space-apple-md)]">
      <Card className="p-[var(--space-apple-md)] space-y-[var(--space-apple-sm)]">
        <label className="text-xs text-[var(--text-secondary)] block">{t(`${PEPTIDE_I18N_PREFIX}batch.inputLabel`)}</label>
        <textarea
          value={input}
          onChange={e => setInput(e.target.value)}
          placeholder={"ACDEFG\nVLGYT\nLLPGTFVDNQKF"}
          className="w-full h-32 font-mono text-xs p-[var(--space-apple-sm)] bg-[var(--bg-tertiary)] dark:bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)] resize-none"
        />
        <div className="flex gap-2">
          <Button onClick={handleBatch} disabled={loading || !input.trim()} className="flex-1">
            {loading ? <><span className="animate-spin w-3 h-3 border-2 border-current border-t-transparent rounded-[var(--radius-pill)] inline-block mr-1"/>{t(`${PEPTIDE_I18N_PREFIX}common.analyzing`)}</> : <><FlaskConical className="w-4 h-4 mr-1"/>{t(`${PEPTIDE_I18N_PREFIX}batch.button`)}</>}
          </Button>
        </div>
      </Card>
      {error && <div className="p-[var(--space-apple-sm)] bg-[var(--color-error-container)] border border-[var(--color-error-border)] dark:border-[var(--color-error)] rounded-[var(--radius-Apple-sm)] text-sm text-[var(--color-error-text)] dark:text-[var(--color-error-text)] flex items-center gap-2"><AlertCircle className="w-4 h-4 flex-shrink-0"/>{error}</div>}
      {/* 异步批量任务进度（>10 条序列走 /analyze/batch → 轮询 /tasks/{id}） */}
      {task && task.status === 'processing' && (
        <Card className="p-[var(--space-apple-md)] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">{t(`${PEPTIDE_I18N_PREFIX}batch.taskRunning`)}</span>
            <span className="text-xs text-[var(--text-muted,#9A9A9F)] font-mono">{task.completed}/{task.total} · {task.progress}%</span>
          </div>
          <div className="w-full bg-[var(--border-color)] dark:bg-[var(--bg-secondary)] rounded-[var(--radius-pill)] h-2">
            <div className="bg-[var(--color-primary-container)] h-2 rounded-[var(--radius-pill)] transition-all duration-500" style={{ width: `${task.progress}%` }} />
          </div>
          <p className="text-xs text-[var(--text-muted,#9A9A9F)]">
            {t(`${PEPTIDE_I18N_PREFIX}batch.taskNote`, { id: task.taskId.slice(0, 8) })}
          </p>
        </Card>
      )}
      {results.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-[var(--border-color)]">
              {[t(`${PEPTIDE_I18N_PREFIX}col.sequence`), t(`${PEPTIDE_I18N_PREFIX}batch.colSuccess`), t(`${PEPTIDE_I18N_PREFIX}col.molWeight`), t(`${PEPTIDE_I18N_PREFIX}col.foodScore`), t(`${PEPTIDE_I18N_PREFIX}col.ace`), t(`${PEPTIDE_I18N_PREFIX}col.antioxidant`), t(`${PEPTIDE_I18N_PREFIX}col.antimicrobial`), t(`${PEPTIDE_I18N_PREFIX}col.allergen`), t(`${PEPTIDE_I18N_PREFIX}col.toxicity`)].map(h => (
                <th key={h} scope="col" className="px-[var(--space-apple-sm)] py-2 text-left text-xs font-medium text-[var(--text-muted)]">{h}</th>
              ))}
            </tr></thead>
            <tbody>
              {results.map((r, i) => (
                <tr key={i} className="border-b border-[var(--border-color)]">
                  <td className="px-[var(--space-apple-sm)] py-2 whitespace-nowrap">
                    <span className="inline-block max-w-[120px] truncate align-bottom font-mono text-xs" title={r.sequence}>{r.sequence}</span>
                  </td>
                  <td className="px-[var(--space-apple-sm)] py-2"><span className={`px-1.5 py-0.5 rounded text-xs ${r.success ? 'bg-[var(--color-success-container)] text-[var(--color-success-text)] dark:bg-[var(--color-success-container)]/25 dark:text-[var(--color-success-text)]' : 'bg-[var(--color-error-container)] text-[var(--color-error-text)] dark:bg-[var(--color-error-container)]/25 dark:text-[var(--color-error-text)]'}`}>{r.success ? t(`${PEPTIDE_I18N_PREFIX}batch.success`) : t(`${PEPTIDE_I18N_PREFIX}batch.failure`)}</span></td>
                  {r.success && r.result ? (
                    <>
                      <td className="px-[var(--space-apple-sm)] py-2 font-mono text-xs">{r.result.molecular_weight?.toFixed(1) ?? '-'}</td>
                      <td className="px-[var(--space-apple-sm)] py-2"><span className="font-bold">{(r.result.safety?.food_score ?? 0).toFixed(0)}</span></td>
                      <td className="px-[var(--space-apple-sm)] py-2 text-xs">{((r.result.ace_inhibition?.score ?? 0) * 100).toFixed(1)}%</td>
                      <td className="px-[var(--space-apple-sm)] py-2 text-xs">{((r.result.antioxidant?.score ?? 0) * 100).toFixed(1)}%</td>
                      <td className="px-[var(--space-apple-sm)] py-2 text-xs">{((r.result.antimicrobial?.score ?? 0) * 100).toFixed(1)}%</td>
                      <td className="px-[var(--space-apple-sm)] py-2 text-center text-xs">{r.result.safety?.is_allergen ? t(`${PEPTIDE_I18N_PREFIX}common.yes`) : t(`${PEPTIDE_I18N_PREFIX}common.no`)}</td>
                      <td className="px-[var(--space-apple-sm)] py-2 text-center text-xs">{r.result.safety?.is_toxic ? t(`${PEPTIDE_I18N_PREFIX}common.yes`) : t(`${PEPTIDE_I18N_PREFIX}common.no`)}</td>
                    </>
                  ) : (
                    <td colSpan={7} className="px-[var(--space-apple-sm)] py-2 text-xs text-[var(--color-error-text)]">{r.error ?? '-'}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─── 高级深度分析组件 ───────────────────────────────────────
function DeepAnalysisView() {
  const { t } = useTranslation();
  const [sequence, setSequence] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);

  const handleDeepAnalyze = useCallback(async () => {
    if (!sequence || sequence.length < 2) { setError(t(`${PEPTIDE_I18N_PREFIX}validation.needTwoResidues`)); return; }
    setLoading(true); setError(null); setResult(null);
    try {
      const res = await peptideStructureService.deepAnalyze(sequence.toUpperCase());
      setResult(res.data);
    } catch (e: any) {
      setError(e.message || t(`${PEPTIDE_I18N_PREFIX}deep.failed`));
    } finally {
      setLoading(false);
    }
  }, [sequence, t]);

  if (!result) return (
    <div className="space-y-[var(--space-apple-md)]">
      <Card className="p-[var(--space-apple-md)] space-y-[var(--space-apple-sm)]">
        <label className="text-xs text-[var(--text-secondary)] block">{t(`${PEPTIDE_I18N_PREFIX}label.sequence`)}</label>
        <Input value={sequence} onChange={e => setSequence(e.target.value.toUpperCase())} placeholder={t(`${PEPTIDE_I18N_PREFIX}placeholder.exampleVLGYT`)} className="font-mono" maxLength={50} />
        <Button onClick={handleDeepAnalyze} disabled={loading || !sequence} className="w-full">
          {loading ? <><span className="animate-spin w-3 h-3 border-2 border-current border-t-transparent rounded-[var(--radius-pill)] inline-block mr-1"/>{t(`${PEPTIDE_I18N_PREFIX}common.analyzing`)}</> : <><Bot className="w-4 h-4 mr-1"/>{t(`${PEPTIDE_I18N_PREFIX}deep.button`)}</>}
        </Button>
      </Card>
      {error && <div className="p-[var(--space-apple-sm)] bg-[var(--color-error-container)] border border-[var(--color-error-border)] dark:border-[var(--color-error)] rounded-[var(--radius-Apple-sm)] text-sm text-[var(--color-error-text)] dark:text-[var(--color-error-text)] flex items-center gap-2"><AlertCircle className="w-4 h-4 flex-shrink-0"/>{error}</div>}
    </div>
  );

  const ss = result.secondary_structure?.percentages || {};
  // 后端 deep 接口把理化性质拆在 basic_properties / physicochemical_profile 两处
  const bpProps = result.basic_properties || {};
  const pp = result.physicochemical_profile || {};
  const sa = result.safety_assessment || {};
  const bp = result.bioactivity_predictions || {};
  const os = result.overall_scores || {};

  return (
    <div className="space-y-[var(--space-apple-md)]">
      <Card className="p-[var(--space-apple-md)]">
        <h3 className="text-sm font-medium mb-[var(--space-apple-sm)] flex items-center gap-2"><Dna className="w-4 h-4 text-primary"/>{t(`${PEPTIDE_I18N_PREFIX}deep.basicProps`)}</h3>
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 md:grid-cols-4 gap-[var(--space-apple-sm)] text-xs">
          {[
            [t(`${PEPTIDE_I18N_PREFIX}prop.molWeightDa`), bpProps.molecular_weight?.toFixed(2)],
            ['LogP', bpProps.logp?.toFixed(3)],
            ['GRAVY', bpProps.gravy?.toFixed(3)],
            [t(`${PEPTIDE_I18N_PREFIX}prop.instabilityIndex`), bpProps.instability_index?.toFixed(1)],
            [t(`${PEPTIDE_I18N_PREFIX}prop.aliphaticIndex`), bpProps.aliphatic_index?.toFixed(1)],
            [t(`${PEPTIDE_I18N_PREFIX}prop.extinctionCoeff`), pp.extinction_coefficient?.toFixed(0)],
            [t(`${PEPTIDE_I18N_PREFIX}prop.isoelectricPoint`), pp.isoelectric_point?.toFixed(2)],
            [t(`${PEPTIDE_I18N_PREFIX}prop.netChargePH7`), pp.net_charge_at_ph7?.toFixed(1)],
          ].map(([label, val]) => (
            <div key={label} className="p-2 bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)]">
              <div className="text-[var(--text-muted)]">{label}</div>
              <div className="font-mono font-medium mt-0.5">{val ?? '-'}</div>
            </div>
          ))}
        </div>
      </Card>

      <Card className="p-[var(--space-apple-md)]">
        <h3 className="text-sm font-medium mb-[var(--space-apple-sm)] flex items-center gap-2"><Layers className="w-4 h-4 text-primary"/>{t(`${PEPTIDE_I18N_PREFIX}deep.secondaryStructure`)}</h3>
        <div className="flex items-center justify-between mb-[var(--space-apple-sm)] text-xs">
          <span className="text-[var(--text-muted)]">{t(`${PEPTIDE_I18N_PREFIX}deep.dominantStructure`)} <span className="font-medium text-[var(--text-primary)]">{(() => {
            const a = ss?.alpha_helix ?? 0, b = ss?.beta_sheet ?? 0, c = ss?.random_coil ?? 0;
            if (a >= b && a >= c) return t(`${PEPTIDE_I18N_PREFIX}ss.alphaHelix`);
            if (b >= a && b >= c) return t(`${PEPTIDE_I18N_PREFIX}ss.betaSheet`);
            return t(`${PEPTIDE_I18N_PREFIX}ss.randomCoil`);
          })()}</span></span>
          <span className="text-[var(--text-muted)]">{t(`${PEPTIDE_I18N_PREFIX}deep.aggregation`)} <span className="font-medium">{ss?.aggregation_potential ?? 'N/A'}</span></span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-[var(--space-apple-sm)]">
          {[
            [t(`${PEPTIDE_I18N_PREFIX}ss.alphaHelixPct`), ss?.alpha_helix ?? 0, '#3b82f6'],
            [t(`${PEPTIDE_I18N_PREFIX}ss.betaSheetPct`), ss?.beta_sheet ?? 0, 'var(--color-primary-500)'],
            [t(`${PEPTIDE_I18N_PREFIX}ss.randomCoilPct`), ss?.random_coil ?? 0, '#f59e0b'],
          ].map(([label, val, color]: any) => (
            <div key={label} className="text-center p-[var(--space-apple-sm)] bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)]">
              <div className="text-2xl font-bold" style={{ color }}>{(val).toFixed(1)}%</div>
              <div className="text-xs text-[var(--text-muted)] mt-1">{label}</div>
              <div className="w-full bg-[var(--border-color)] dark:bg-[var(--bg-secondary)] rounded-[var(--radius-pill)] h-1.5 mt-2">
                <div className="h-1.5 rounded-[var(--radius-pill)] transition-all" style={{ width: `${Math.min(val, 100)}%`, backgroundColor: color }}/>
              </div>
            </div>
          ))}
        </div>
        {ss?.predicted_sequence && (
          <div className="mt-[var(--space-apple-sm)] p-2 bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)]">
            <div className="text-xs text-[var(--text-muted)] mb-1">{t(`${PEPTIDE_I18N_PREFIX}deep.structSequence`)}</div>
            <div className="font-mono text-xs break-all">{ss.predicted_sequence}</div>
          </div>
        )}
        {ss?.residue_probabilities && ss.residue_probabilities.length > 0 && (
          <div className="mt-[var(--space-apple-sm)]">
            <div className="text-xs text-[var(--text-muted)] mb-1">{t(`${PEPTIDE_I18N_PREFIX}deep.residueProb`)}</div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead><tr className="border-b border-[var(--border-color)]">
                  <th scope="col" className="px-2 py-1 text-left">{t(`${PEPTIDE_I18N_PREFIX}col.position`)}</th>
                  <th scope="col" className="px-2 py-1 text-left">{t(`${PEPTIDE_I18N_PREFIX}col.aminoAcid`)}</th>
                  <th scope="col" className="px-2 py-1 text-right">{t(`${PEPTIDE_I18N_PREFIX}ss.helix`)}</th>
                  <th scope="col" className="px-2 py-1 text-right">{t(`${PEPTIDE_I18N_PREFIX}ss.sheet`)}</th>
                  <th scope="col" className="px-2 py-1 text-right">{t(`${PEPTIDE_I18N_PREFIX}ss.coil`)}</th>
                </tr></thead>
                <tbody>
                  {ss.residue_probabilities.map((rp: any) => (
                    <tr key={rp.position} className="border-b border-[var(--border-color)]">
                      <td className="px-2 py-1 font-mono">{rp.position}</td>
                      <td className="px-2 py-1 font-mono font-medium">{rp.amino_acid}</td>
                      <td className="px-2 py-1 text-right font-mono">{(rp.helix * 100).toFixed(0)}%</td>
                      <td className="px-2 py-1 text-right font-mono">{(rp.sheet * 100).toFixed(0)}%</td>
                      <td className="px-2 py-1 text-right font-mono">{(rp.coil * 100).toFixed(0)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-4">
        <Card className="p-[var(--space-apple-md)]">
          <h3 className="text-sm font-medium mb-[var(--space-apple-sm)] flex items-center gap-2"><Activity className="w-4 h-4 text-primary"/>{t(`${PEPTIDE_I18N_PREFIX}deep.bioactivity`)}</h3>
          <div className="space-y-2">
            {Object.entries(bp).map(([key, val]: any) => (
              <div key={key} className="flex justify-between items-center text-xs">
                <span className="text-[var(--text-secondary)]">{dimIdentifierLabel(t, key)}</span>
                <span className="font-mono font-medium">
                  {typeof val === 'object' ? (
                    <span className="flex items-center gap-1">
                      {`${(val.score * 100).toFixed(1)}%`}
                      {key === 'ACE_inhibitory' && val.ml_score != null && (
                        <Badge variant={val.ml_method === 'ml' ? 'success' : 'neutral'} size="sm">
                          ML {val.ml_score != null ? `${(val.ml_score * 100).toFixed(1)}%` : '-'}（{mlMethodLabel(t, val.ml_method)}）
                        </Badge>
                      )}
                    </span>
                  ) : `${val}`}
                </span>
              </div>
            ))}
          </div>
          {bp.ACE_inhibitory?.ml_provenance && (
            <div className="mt-2 text-xs text-[var(--text-muted)]">
              {t(`${PEPTIDE_I18N_PREFIX}deep.aceProvenance`)}：{bp.ACE_inhibitory.ml_provenance}
            </div>
          )}
          <div className="mt-2 text-xs text-[var(--text-muted)]">
            {t(`${PEPTIDE_I18N_PREFIX}deep.bioactivityNote`)}
          </div>
        </Card>
        <Card className="p-[var(--space-apple-md)]">
          <h3 className="text-sm font-medium mb-[var(--space-apple-sm)] flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-primary"/>{t(`${PEPTIDE_I18N_PREFIX}deep.safetyAssessment`)}</h3>
          <div className="space-y-2 text-xs">
            {[
              [t(`${PEPTIDE_I18N_PREFIX}prop.compositeScore`), (os.composite ?? 0).toFixed(2)],
              [t(`${PEPTIDE_I18N_PREFIX}prop.stabilityScore`), (os.stability ?? 0).toFixed(2)],
              [t(`${PEPTIDE_I18N_PREFIX}prop.safetyScore`), (os.safety ?? 0).toFixed(2)],
              [t(`${PEPTIDE_I18N_PREFIX}prop.druglikenessScore`), (os.druglikeness ?? 0).toFixed(2)],
              [t(`${PEPTIDE_I18N_PREFIX}prop.riskLevel`), sa?.risk_level ? riskLabel(t, sa.risk_level) : '—'],
              [t(`${PEPTIDE_I18N_PREFIX}prop.allergenicityRisk`), `${((sa?.allergenicity_risk ?? 0) * 100).toFixed(0)}%`],
              [t(`${PEPTIDE_I18N_PREFIX}prop.immunogenicityRisk`), `${((sa?.immunogenicity_risk ?? 0) * 100).toFixed(0)}%`],
            ].map(([label, val]: any) => (
              <div key={label} className="flex justify-between">
                <span className="text-[var(--text-muted)]">{label}</span>
                <span className="font-mono font-medium">{String(val)}</span>
              </div>
            ))}
            {sa?.protease_cleavage_sites?.length > 0 && (
              <div className="mt-[var(--space-apple-sm)] p-2 bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)]">
                <div className="text-xs text-[var(--text-muted)] mb-1">{t(`${PEPTIDE_I18N_PREFIX}deep.cleavageSites`)}</div>
                <div className="flex flex-wrap gap-1">
                  {sa.protease_cleavage_sites.map((site: any, i: number) => (
                    <Badge key={i} variant="outline" size="sm">
                      {site.protease}: pos.{site.position} ({site.site})
                    </Badge>
                  ))}
                </div>
              </div>
            )}
            {sa?.recommended_storage_conditions && (
              <div className="mt-2 p-2 bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)] text-xs">
                <span className="text-[var(--text-muted)]">{t(`${PEPTIDE_I18N_PREFIX}deep.recommendedStorage`)} </span>
                <span className="font-medium">{Array.isArray(sa.recommended_storage_conditions) ? sa.recommended_storage_conditions.join(', ') : String(sa.recommended_storage_conditions)}</span>
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

// ─── Pareto 优化组件 ────────────────────────────────────────
function OptimizeView() {
  const { t } = useTranslation();
  const [sequences, setSequences] = useState('');
  const [objectives, setObjectives] = useState('ACE_inhibitory,antioxidant');
  const [weightsStr, setWeightsStr] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);

  const handleOptimize = useCallback(async () => {
    const seqs = sequences.split('\n').map(s => s.trim().toUpperCase()).filter(Boolean);
    if (seqs.length < 2) { setError(t(`${PEPTIDE_I18N_PREFIX}validation.needTwoCandidates`)); return; }
    const objs = objectives.split(',').map(s => s.trim()).filter(Boolean);
    setLoading(true); setError(null); setResult(null);
    try {
      const weights: Record<string, number> = {};
      if (weightsStr.trim()) {
        weightsStr.split(',').forEach(pair => {
          const [k, v] = pair.split(':');
          if (k && v) weights[k.trim()] = parseFloat(v.trim());
        });
      }
      const res = await peptideStructureService.paretoOptimize(seqs, objs, weights);
      setResult(res.data);
    } catch (e: any) {
      setError(e.message || t(`${PEPTIDE_I18N_PREFIX}optimize.failed`));
    } finally {
      setLoading(false);
    }
  }, [sequences, objectives, weightsStr, t]);

  return (
    <div className="space-y-[var(--space-apple-md)]">
      <Card className="p-[var(--space-apple-md)] space-y-[var(--space-apple-sm)]">
        <div>
          <label className="text-xs text-[var(--text-secondary)] block mb-1">{t(`${PEPTIDE_I18N_PREFIX}optimize.candidates`)}</label>
          <textarea value={sequences} onChange={e => setSequences(e.target.value)} placeholder={"VLGYT\nRPYPIP\nLLPGTFVDNQKF"} className="w-full h-20 font-mono text-xs p-2 bg-[var(--bg-tertiary)] dark:bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)] resize-none" />
        </div>
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-[var(--space-apple-sm)]">
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">{t(`${PEPTIDE_I18N_PREFIX}optimize.objectives`)}</label>
            <Input value={objectives} onChange={e => setObjectives(e.target.value)} placeholder="ACE_inhibitory,antioxidant" className="text-xs" />
          </div>
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">{t(`${PEPTIDE_I18N_PREFIX}optimize.weights`)}</label>
            <Input value={weightsStr} onChange={e => setWeightsStr(e.target.value)} placeholder="ACE_inhibitory:0.7,antioxidant:0.3" className="text-xs" />
          </div>
        </div>
        <Button onClick={handleOptimize} disabled={loading} className="w-full">
          {loading ? <><span className="animate-spin w-3 h-3 border-2 border-current border-t-transparent rounded-[var(--radius-pill)] inline-block mr-1"/>{t(`${PEPTIDE_I18N_PREFIX}common.calculating`)}</> : <><Target className="w-4 h-4 mr-1"/>{t(`${PEPTIDE_I18N_PREFIX}optimize.button`)}</>}
        </Button>
      </Card>
      {error && <div className="p-[var(--space-apple-sm)] bg-[var(--color-error-container)] border border-[var(--color-error-border)] dark:border-[var(--color-error)] rounded-[var(--radius-Apple-sm)] text-sm text-[var(--color-error-text)] dark:text-[var(--color-error-text)] flex items-center gap-2"><AlertCircle className="w-4 h-4 flex-shrink-0"/>{error}</div>}
      {result && (
        <Card className="p-[var(--space-apple-md)] space-y-[var(--space-apple-sm)]">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium flex items-center gap-2"><TrendingUp className="w-4 h-4 text-primary"/>{t(`${PEPTIDE_I18N_PREFIX}optimize.resultTitle`)}</h3>
            <span className="text-xs text-[var(--text-muted)]">{t(`${PEPTIDE_I18N_PREFIX}optimize.frontierStats`, { points: result.pareto_frontier_size, processed: result.total_processed })}</span>
          </div>
          {(result.pareto_points || []).length > 0 && (
            <ParetoScatter points={result.pareto_points} />
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead><tr className="border-b border-[var(--border-color)]">
                <th scope="col" className="px-2 py-1.5 text-left">{t(`${PEPTIDE_I18N_PREFIX}col.sequence`)}</th>
                <th scope="col" className="px-2 py-1.5 text-right">{t(`${PEPTIDE_I18N_PREFIX}col.level`)}</th>
                {objectives.split(',').map(o => <th key={o} scope="col" className="px-2 py-1.5 text-right">{dimIdentifierLabel(t, o.trim())}</th>)}
              </tr></thead>
              <tbody>
                {(result.pareto_points || []).slice(0, 10).map((p: any, i: number) => (
                  <tr key={i} className="border-b border-[var(--border-color)]">
                    <td className="px-2 py-1.5 font-mono font-medium">{p.sequence}</td>
                    <td className="px-2 py-1.5 text-center"><Badge variant={i < 3 ? 'success' : 'neutral'} size="sm">{p.rank}</Badge></td>
                    {objectives.split(',').map((o: string) => (
                      <td key={o} className="px-2 py-1.5 text-right font-mono">{(p.objectives?.[o] ?? 0).toFixed(3)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {result.diversity_metrics && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              {Object.entries(result.diversity_metrics).map(([k, v]: any) => (
                <div key={k} className="p-2 bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)]">
                  <div className="text-[var(--text-muted)]">{k}</div>
                  <div className="font-mono font-medium">{typeof v === 'number' ? v.toFixed(4) : v}</div>
                </div>
              ))}
            </div>
          )}
          {/* 真实 ML 模型溯源（多目标寻优中 ACE 抑制目标分来源） */}
          {result.ml_model_provenance && (
            <div className="mt-2 p-2 bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)] text-xs">
              <div className="flex items-center gap-2 mb-1">
                <Zap className="w-3 h-3 text-primary" />
                <span className="font-medium">{t(`${PEPTIDE_I18N_PREFIX}optimize.aceProvenance`)}</span>
                <Badge variant={result.ml_model_provenance.available ? 'success' : 'neutral'} size="sm">
                  {result.ml_model_provenance.model}
                </Badge>
              </div>
              <div className="text-[var(--text-muted)]">
                {t(`${PEPTIDE_I18N_PREFIX}optimize.trainingSource`, { source: result.ml_model_provenance.training_source, note: result.ml_model_provenance.honest_note })}
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

// ─── 协同分析组件 ───────────────────────────────────────────
function SynergyView() {
  const { t } = useTranslation();
  const [peptideSeq, setPeptideSeq] = useState('');
  const [herbInput, setHerbInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);

  const handleSynergy = useCallback(async () => {
    if (!peptideSeq.trim()) { setError(t(`${PEPTIDE_I18N_PREFIX}validation.needPeptide`)); return; }
    const herbNames = herbInput ? herbInput.split(',').map(s => s.trim()).filter(Boolean) : ['黄芪', '人参', '枸杞子', '山楂'];
    setLoading(true); setError(null); setResult(null);
    try {
      const res = await peptideStructureService.synergyAnalysis([peptideSeq.trim().toUpperCase()], herbNames);
      setResult(res.data);
    } catch (e: any) {
      setError(e.message || t(`${PEPTIDE_I18N_PREFIX}synergy.failed`));
    } finally {
      setLoading(false);
    }
  }, [peptideSeq, herbInput, t]);

  return (
    <div className="space-y-[var(--space-apple-md)]">
      <Card className="p-[var(--space-apple-md)] space-y-[var(--space-apple-sm)]">
        <div>
          <label className="text-xs text-[var(--text-secondary)] block mb-1">{t(`${PEPTIDE_I18N_PREFIX}label.peptide`)}</label>
          <Input value={peptideSeq} onChange={e => setPeptideSeq(e.target.value.toUpperCase())} placeholder={t(`${PEPTIDE_I18N_PREFIX}placeholder.exampleVLGYT`)} className="font-mono" />
        </div>
        <div>
          <label className="text-xs text-[var(--text-secondary)] block mb-1">{t(`${PEPTIDE_I18N_PREFIX}synergy.herbLabel`)}</label>
          <Input value={herbInput} onChange={e => setHerbInput(e.target.value)} placeholder={t(`${PEPTIDE_I18N_PREFIX}synergy.herbPlaceholder`)} />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {/* 药材快捷按钮：显示标签走 i18n（synergy.herb.*），但写入 input / 传后端的查询值恒为中文药材名。
              增删用 toggleHerbToken（split/filter/join 重建），规避非全局正则删逗号把药材名粘连成无效 token。 */}
          {SYNERGY_HERB_OPTIONS.map(h => (
            <button key={h.value} onClick={() => setHerbInput(prev => toggleHerbToken(prev, h.value))}
              className="px-2 py-1 min-h-[32px] inline-flex items-center text-xs bg-[var(--bg-tertiary)] rounded hover:bg-[var(--border-color)] dark:hover:bg-[var(--bg-secondary)] transition-colors">
              {t(`${PEPTIDE_I18N_PREFIX}synergy.herb.${h.key}`)}
            </button>
          ))}
        </div>
        <Button onClick={handleSynergy} disabled={loading || !peptideSeq.trim()} className="w-full">
          {loading ? <><span className="animate-spin w-3 h-3 border-2 border-current border-t-transparent rounded-[var(--radius-pill)] inline-block mr-1"/>{t(`${PEPTIDE_I18N_PREFIX}common.analyzing`)}</> : <><Zap className="w-4 h-4 mr-1"/>{t(`${PEPTIDE_I18N_PREFIX}synergy.button`)}</>}
        </Button>
      </Card>
      {error && <div className="p-[var(--space-apple-sm)] bg-[var(--color-error-container)] border border-[var(--color-error-border)] dark:border-[var(--color-error)] rounded-[var(--radius-Apple-sm)] text-sm text-[var(--color-error-text)] dark:text-[var(--color-error-text)] flex items-center gap-2"><AlertCircle className="w-4 h-4 flex-shrink-0"/>{error}</div>}
      {result && (
        <Card className="p-[var(--space-apple-md)] space-y-[var(--space-apple-sm)]">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium flex items-center gap-2"><Zap className="w-4 h-4 text-primary" />{t(`${PEPTIDE_I18N_PREFIX}synergy.resultTitle`)}</h3>
            <span className="text-xs text-[var(--text-muted)]">{t(`${PEPTIDE_I18N_PREFIX}synergy.stats`, { peptides: result.peptides_analyzed ?? 0, herbs: result.herbs_analyzed ?? 0, score: (result.overall_synergy_score ?? 0).toFixed(3) })}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead><tr className="border-b border-[var(--border-color)]">
                <th scope="col" className="px-2 py-1.5 text-left">{t(`${PEPTIDE_I18N_PREFIX}col.peptide`)}</th>
                <th scope="col" className="px-2 py-1.5 text-left">{t(`${PEPTIDE_I18N_PREFIX}col.herb`)}</th>
                <th scope="col" className="px-2 py-1.5 text-right">{t(`${PEPTIDE_I18N_PREFIX}synergy.score`)}</th>
                <th scope="col" className="px-2 py-1.5 text-left">{t(`${PEPTIDE_I18N_PREFIX}synergy.mechanism`)}</th>
                <th scope="col" className="px-2 py-1.5 text-left">{t(`${PEPTIDE_I18N_PREFIX}synergy.recommendation`)}</th>
              </tr></thead>
              <tbody>
                {(result.synergy_matrix || []).flat().map((s: any, i: number) => (
                  <tr key={i} className="border-b border-[var(--border-color)]">
                    <td className="px-2 py-1.5 font-mono">{s.peptide}</td>
                    <td className="px-2 py-1.5">{s.herb}</td>
                    <td className="px-2 py-1.5 text-right font-bold">{(s.synergy_score ?? 0).toFixed(3)}</td>
                    <td className="px-2 py-1.5 text-[var(--text-muted)]">{s.mechanism || '-'}</td>
                    <td className="px-2 py-1.5 text-[var(--text-muted)]">{s.recommendation || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {result.top_combinations && result.top_combinations.length > 0 && (
            <div>
              <h4 className="text-xs font-medium text-[var(--text-muted)] mb-2">{t(`${PEPTIDE_I18N_PREFIX}synergy.topCombos`)}</h4>
              <div className="space-y-1.5">
                {result.top_combinations.slice(0, 5).map((c: any, i: number) => (
                  <div key={i} className="flex items-center justify-between text-xs p-2 bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)]">
                    <span className="font-mono font-medium">{c.peptide} + {c.herb}</span>
                    <span className="font-mono text-[var(--text-primary)]">{(c.synergy_score ?? 0).toFixed(3)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {/* 真实 ML 模型溯源（协同功效匹配中 ACE 抑制分来源） */}
          {result.ml_model_provenance && (
            <div className="mt-2 p-2 bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)] text-xs">
              <div className="flex items-center gap-2 mb-1">
                <Zap className="w-3 h-3 text-primary" />
                <span className="font-medium">{t(`${PEPTIDE_I18N_PREFIX}synergy.aceProvenance`)}</span>
                <Badge variant={result.ml_model_provenance.available ? 'success' : 'neutral'} size="sm">
                  {result.ml_model_provenance.model}
                </Badge>
              </div>
              <div className="text-[var(--text-muted)]">
                {t(`${PEPTIDE_I18N_PREFIX}optimize.trainingSource`, { source: result.ml_model_provenance.training_source, note: result.ml_model_provenance.honest_note })}
              </div>
            </div>
          )}
          {/* 药材知识库来源（TCMSP 真实 319 种 / 回退 8 味 / 未收录） */}
          {result.herb_knowledge_source && (
            <div className="mt-2 p-2 bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)] text-xs">
              <div className="flex items-center gap-2 mb-1">
                <Leaf className="w-3 h-3 text-primary" />
                <span className="font-medium">{t(`${PEPTIDE_I18N_PREFIX}synergy.herbKnowledgeSource`)}</span>
                <Badge variant="success" size="sm">TCMSP {result.herb_knowledge_source.tcmsp_matched}</Badge>
                {result.herb_knowledge_source.fallback_8herb > 0 && <Badge variant="neutral" size="sm">{t(`${PEPTIDE_I18N_PREFIX}synergy.fallback`, { count: result.herb_knowledge_source.fallback_8herb })}</Badge>}
                {result.herb_knowledge_source.unknown > 0 && <Badge variant="warning" size="sm">{t(`${PEPTIDE_I18N_PREFIX}synergy.notInKb`, { count: result.herb_knowledge_source.unknown })}</Badge>}
              </div>
              <div className="text-[var(--text-muted)]">
                {result.herb_knowledge_source.note}
              </div>
              {(result.synergy_matrix || []).flat().slice(0, 12).map((s: any, i: number) => (
                <div key={i} className="flex justify-between mt-1">
                  <span className="font-mono">{s.herb}</span>
                  <span className="text-[var(--text-muted)]">
                    {s.herb_source?.startsWith('TCMSP') ? t(`${PEPTIDE_I18N_PREFIX}synergy.tcmspReal`) : t(`${PEPTIDE_I18N_PREFIX}synergy.notInKbShort`)}
                  </span>
                </div>
              ))}
            </div>
          )}
          {/* 药-药配伍关系（HERB_INTERACTIONS 真实配伍库，150+ 条） */}
          {result.herb_interactions && result.herb_interactions.available && (
            <div className="mt-2 p-2 bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)] text-xs">
              <div className="flex items-center gap-2 mb-1">
                <FlaskConical className="w-3 h-3 text-primary" />
                <span className="font-medium">{t(`${PEPTIDE_I18N_PREFIX}synergy.herbInteractions`)}</span>
                <Badge variant="success" size="sm">{t(`${PEPTIDE_I18N_PREFIX}synergy.dbCount`, { count: result.herb_interactions.total_interactions_in_db })}</Badge>
                {result.herb_interactions.synergy_hits > 0 && <Badge variant="success" size="sm">{t(`${PEPTIDE_I18N_PREFIX}synergy.synergyHits`, { count: result.herb_interactions.synergy_hits })}</Badge>}
                {result.herb_interactions.antagonism_hits > 0 && <Badge variant="warning" size="sm">{t(`${PEPTIDE_I18N_PREFIX}synergy.antagonismHits`, { count: result.herb_interactions.antagonism_hits })}</Badge>}
              </div>
              <div className="text-[var(--text-muted)]">{result.herb_interactions.note}</div>
              {(result.herb_interactions.matched_pairs || []).map((m: any, i: number) => (
                <div key={i} className="flex justify-between mt-1">
                  <span className="font-mono">{m.a} + {m.b}</span>
                  <span className="text-[var(--text-muted)]">
                    {m.type === 'synergy' ? t(`${PEPTIDE_I18N_PREFIX}synergy.synergy`) : t(`${PEPTIDE_I18N_PREFIX}synergy.antagonism`)} {m.strength} · {t(`${PEPTIDE_I18N_PREFIX}synergy.adjustment`, { value: `${m.adjustment >= 0 ? '+' : ''}${m.adjustment}` })}
                  </span>
                </div>
              ))}
              {result.herb_interactions.net_adjustment !== 0 && (
                <div className="mt-1 text-[var(--text-muted)]">
                  {t(`${PEPTIDE_I18N_PREFIX}synergy.adjustedTotal`, { base: result.herb_interactions.base_overall, adjusted: result.herb_interactions.adjusted_overall })}
                </div>
              )}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

// ─── 高级工具组件（水解模拟 / 序列比对 / 定量预测 / 溶解度预测 / 变体生成 / 自定义优化）──────────────
interface AdvancedToolsViewProps {
  /** 当前已分析肽序列，用于联动「真实数据源」面板的实时检索输入 */
  initialSequence?: string;
}

function AdvancedToolsView({ initialSequence = '' }: AdvancedToolsViewProps) {
  const { t } = useTranslation();
  const [tool, setTool] = useState<'hydrolysis' | 'align' | 'quantitative' | 'solubility' | 'variants' | 'customOpt' | 'external' | 'realSource'>('hydrolysis');

  const tools = [
    { key: 'hydrolysis' as const, label: t(`${PEPTIDE_I18N_PREFIX}tool.hydrolysis`) },
    { key: 'align' as const, label: t(`${PEPTIDE_I18N_PREFIX}tool.align`) },
    { key: 'quantitative' as const, label: t(`${PEPTIDE_I18N_PREFIX}tool.quantitative`) },
    { key: 'solubility' as const, label: t(`${PEPTIDE_I18N_PREFIX}tool.solubility`) },
    { key: 'variants' as const, label: t(`${PEPTIDE_I18N_PREFIX}tool.variants`) },
    { key: 'customOpt' as const, label: t(`${PEPTIDE_I18N_PREFIX}tool.customOpt`) },
    { key: 'external' as const, label: t(`${PEPTIDE_I18N_PREFIX}tool.external`) },
    { key: 'realSource' as const, label: t(`${PEPTIDE_I18N_PREFIX}tool.realSource`) },
  ];

  return (
    <div className="space-y-[var(--space-apple-md)]">
      <div className="flex flex-wrap gap-1 bg-[var(--bg-tertiary)] p-1 rounded-[var(--radius-Apple-sm)]">
        {/* 回调参数用 opt 而非 t（避免遮蔽翻译函数 t）也非 tool（避免遮蔽外层选中态 state tool） */}
        {tools.map(opt => (
          <button
            key={opt.key}
            onClick={() => setTool(opt.key)}
            className={`px-[var(--space-apple-sm)] py-1.5 text-xs font-medium rounded-[var(--radius-Apple-sm)] transition-colors ${
              tool === opt.key ? 'bg-[var(--bg-secondary)] shadow-sm text-[var(--text-primary)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
      {tool === 'hydrolysis' && <HydrolysisSimulator />}
      {tool === 'align' && <SequenceAligner />}
      {tool === 'quantitative' && <QuantitativePredictorView />}
      {tool === 'solubility' && <SolubilityPredictorView />}
      {tool === 'variants' && <VariantGeneratorView />}
      {tool === 'customOpt' && <CustomOptimizerView />}
      {tool === 'external' && <ExternalSourceView />}
      {tool === 'realSource' && <RealSourceStatusPanel key={initialSequence} initialSequence={initialSequence} />}
    </div>
  );
}

// ── 水解模拟 ──
function HydrolysisSimulator() {
  const { t } = useTranslation();
  const [sequence, setSequence] = useState('');
  const [enzymes, setEnzymes] = useState('Pepsin,Trypsin');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Array<{ sequence: string; position: number; enzyme: string; bond_type: string; cleavage_site: string }> | null>(null);

  const handleSimulate = useCallback(async () => {
    if (!sequence.trim()) { setError(t(`${PEPTIDE_I18N_PREFIX}validation.needPeptide`)); return; }
    setLoading(true); setError(null); setResult(null);
    try {
      const res = await peptideStructureService.simulateHydrolysis(sequence.trim().toUpperCase(), enzymes);
      setResult(res);
    } catch (e: any) {
      setError(e.message || t(`${PEPTIDE_I18N_PREFIX}hydrolysis.failed`));
    } finally {
      setLoading(false);
    }
  }, [sequence, enzymes, t]);

  return (
    <div className="space-y-[var(--space-apple-sm)]">
      <Card className="p-[var(--space-apple-md)] space-y-[var(--space-apple-sm)]">
        <div>
          <label className="text-xs text-[var(--text-secondary)] block mb-1">{t(`${PEPTIDE_I18N_PREFIX}label.peptide`)}</label>
          <Input value={sequence} onChange={e => setSequence(e.target.value.toUpperCase())} placeholder={t(`${PEPTIDE_I18N_PREFIX}placeholder.exampleVLGYT`)} className="font-mono" maxLength={100} />
        </div>
        <div>
          <label className="text-xs text-[var(--text-secondary)] block mb-1">{t(`${PEPTIDE_I18N_PREFIX}hydrolysis.enzymeLabel`)}</label>
          <Input value={enzymes} onChange={e => setEnzymes(e.target.value)} placeholder="Pepsin,Trypsin" />
        </div>
        <Button onClick={handleSimulate} disabled={loading || !sequence.trim()} className="w-full">
          {loading ? <><span className="animate-spin w-3 h-3 border-2 border-current border-t-transparent rounded-[var(--radius-pill)] inline-block mr-1"/>{t(`${PEPTIDE_I18N_PREFIX}common.simulating`)}</> : t(`${PEPTIDE_I18N_PREFIX}hydrolysis.button`)}
        </Button>
      </Card>
      {error && <div className="p-[var(--space-apple-sm)] bg-[var(--color-error-container)] border border-[var(--color-error-border)] dark:border-[var(--color-error)] rounded-[var(--radius-Apple-sm)] text-sm text-[var(--color-error-text)] dark:text-[var(--color-error-text)] flex items-center gap-2"><AlertCircle className="w-4 h-4 flex-shrink-0" />{error}</div>}
      {result && (
        <Card className="p-[var(--space-apple-md)]">
          <h3 className="text-sm font-medium mb-2">{t(`${PEPTIDE_I18N_PREFIX}hydrolysis.sitesTitle`)}</h3>
          {result.length === 0 ? <p className="text-xs text-[var(--text-muted)]">{t(`${PEPTIDE_I18N_PREFIX}hydrolysis.noSites`)}</p> : (
            <table className="w-full text-xs">
              <thead><tr className="border-b border-[var(--border-color)]">
                <th scope="col" className="px-2 py-1.5 text-left">{t(`${PEPTIDE_I18N_PREFIX}col.position`)}</th>
                <th scope="col" className="px-2 py-1.5 text-left">{t(`${PEPTIDE_I18N_PREFIX}col.enzyme`)}</th>
                <th scope="col" className="px-2 py-1.5 text-left">{t(`${PEPTIDE_I18N_PREFIX}col.bondType`)}</th>
                <th scope="col" className="px-2 py-1.5 text-left">{t(`${PEPTIDE_I18N_PREFIX}hydrolysis.cleavageSite`)}</th>
              </tr></thead>
              <tbody>
                {result.map((r, i) => (
                  <tr key={i} className="border-b border-[var(--border-color)]">
                    <td className="px-2 py-1.5 font-mono">{r.position}</td>
                    <td className="px-2 py-1.5">{r.enzyme}</td>
                    <td className="px-2 py-1.5 font-mono">{r.bond_type}</td>
                    <td className="px-2 py-1.5 font-mono">{r.cleavage_site}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}
    </div>
  );
}

// ── 序列比对 ──
function SequenceAligner() {
  const { t } = useTranslation();
  const [seq1, setSeq1] = useState('');
  const [seq2, setSeq2] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);

  const handleAlign = useCallback(async () => {
    if (!seq1.trim() || !seq2.trim()) { setError(t(`${PEPTIDE_I18N_PREFIX}validation.needTwoSequences`)); return; }
    setLoading(true); setError(null); setResult(null);
    try {
      const res = await peptideStructureService.alignSequences(seq1.trim().toUpperCase(), seq2.trim().toUpperCase());
      setResult(res);
    } catch (e: any) {
      setError(e.message || t(`${PEPTIDE_I18N_PREFIX}align.failed`));
    } finally {
      setLoading(false);
    }
  }, [seq1, seq2, t]);

  return (
    <div className="space-y-[var(--space-apple-sm)]">
      <Card className="p-[var(--space-apple-md)] space-y-[var(--space-apple-sm)]">
        <div>
          <label className="text-xs text-[var(--text-secondary)] block mb-1">{t(`${PEPTIDE_I18N_PREFIX}align.seqA`)}</label>
          <Input value={seq1} onChange={e => setSeq1(e.target.value.toUpperCase())} placeholder={t(`${PEPTIDE_I18N_PREFIX}placeholder.exampleVLGYT`)} className="font-mono" maxLength={100} />
        </div>
        <div>
          <label className="text-xs text-[var(--text-secondary)] block mb-1">{t(`${PEPTIDE_I18N_PREFIX}align.seqB`)}</label>
          <Input value={seq2} onChange={e => setSeq2(e.target.value.toUpperCase())} placeholder={t(`${PEPTIDE_I18N_PREFIX}placeholder.exampleRPYPIP`)} className="font-mono" maxLength={100} />
        </div>
        <Button onClick={handleAlign} disabled={loading || !seq1.trim() || !seq2.trim()} className="w-full">
          {loading ? <><span className="animate-spin w-3 h-3 border-2 border-current border-t-transparent rounded-[var(--radius-pill)] inline-block mr-1"/>{t(`${PEPTIDE_I18N_PREFIX}common.aligning`)}</> : t(`${PEPTIDE_I18N_PREFIX}align.button`)}
        </Button>
      </Card>
      {error && <div className="p-[var(--space-apple-sm)] bg-[var(--color-error-container)] border border-[var(--color-error-border)] dark:border-[var(--color-error)] rounded-[var(--radius-Apple-sm)] text-sm text-[var(--color-error-text)] dark:text-[var(--color-error-text)] flex items-center gap-2"><AlertCircle className="w-4 h-4 flex-shrink-0" />{error}</div>}
      {result && (
        <Card className="p-[var(--space-apple-md)] space-y-[var(--space-apple-sm)]">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="p-2 bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)]">
              <div className="text-[var(--text-muted)]">{t(`${PEPTIDE_I18N_PREFIX}align.identity`)}</div>
              <div className="font-mono font-medium">{(result.identity * 100).toFixed(1)}%</div>
            </div>
            <div className="p-2 bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)]">
              <div className="text-[var(--text-muted)]">{t(`${PEPTIDE_I18N_PREFIX}align.score`)}</div>
              <div className="font-mono font-medium">{result.score}</div>
            </div>
            <div className="p-2 bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)]">
              <div className="text-[var(--text-muted)]">{t(`${PEPTIDE_I18N_PREFIX}align.gaps`)}</div>
              <div className="font-mono font-medium">{result.gaps}</div>
            </div>
            <div className="p-2 bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)]">
              <div className="text-[var(--text-muted)]">{t(`${PEPTIDE_I18N_PREFIX}align.similarity`)}</div>
              <div className="font-mono font-medium">{(result.similarity * 100).toFixed(1)}%</div>
            </div>
          </div>
          <div className="p-2 bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)]">
            <div className="text-xs text-[var(--text-muted)] mb-1">{t(`${PEPTIDE_I18N_PREFIX}align.resultNote`)}</div>
            <div className="font-mono text-xs space-y-0.5">
              <div>{result.query_sequence}</div>
              <div className="text-[var(--color-success-text)]">{result.match_line}</div>
              <div>{result.subject_sequence}</div>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

// ── 溶解度预测 ──
function SolubilityPredictorView() {
  const { t } = useTranslation();
  const [sequence, setSequence] = useState('');
  const [phMin, setPhMin] = useState(2);
  const [phMax, setPhMax] = useState(10);
  const [temp, setTemp] = useState(25);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);

  const handlePredict = useCallback(async () => {
    if (!sequence.trim()) { setError(t(`${PEPTIDE_I18N_PREFIX}validation.needPeptide`)); return; }
    setLoading(true); setError(null); setResult(null);
    try {
      const res = await peptideStructureService.predictSolubility([sequence.trim().toUpperCase()], phMin, phMax, temp);
      setResult(res.data.predictions?.[0] ?? null);
    } catch (e: any) {
      setError(e.message || t(`${PEPTIDE_I18N_PREFIX}solubility.failed`));
    } finally {
      setLoading(false);
    }
  }, [sequence, phMin, phMax, temp, t]);

  return (
    <div className="space-y-[var(--space-apple-sm)]">
      <Card className="p-[var(--space-apple-md)] space-y-[var(--space-apple-sm)]">
        <div>
          <label className="text-xs text-[var(--text-secondary)] block mb-1">{t(`${PEPTIDE_I18N_PREFIX}label.peptide`)}</label>
          <Input value={sequence} onChange={e => setSequence(e.target.value.toUpperCase())} placeholder={t(`${PEPTIDE_I18N_PREFIX}placeholder.exampleVLGYT`)} className="font-mono" maxLength={100} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">{t(`${PEPTIDE_I18N_PREFIX}solubility.phMin`)}</label>
            <Input type="number" value={phMin} onChange={e => setPhMin(Number(e.target.value))} className="text-xs" min={0} max={14} />
          </div>
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">{t(`${PEPTIDE_I18N_PREFIX}solubility.phMax`)}</label>
            <Input type="number" value={phMax} onChange={e => setPhMax(Number(e.target.value))} className="text-xs" min={0} max={14} />
          </div>
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">{t(`${PEPTIDE_I18N_PREFIX}solubility.temp`)}</label>
            <Input type="number" value={temp} onChange={e => setTemp(Number(e.target.value))} className="text-xs" min={0} max={100} />
          </div>
        </div>
        <Button onClick={handlePredict} disabled={loading || !sequence.trim()} className="w-full">
          {loading ? <><span className="animate-spin w-3 h-3 border-2 border-current border-t-transparent rounded-[var(--radius-pill)] inline-block mr-1"/>{t(`${PEPTIDE_I18N_PREFIX}common.predicting`)}</> : t(`${PEPTIDE_I18N_PREFIX}solubility.button`)}
        </Button>
      </Card>
      {error && <div className="p-[var(--space-apple-sm)] bg-[var(--color-error-container)] border border-[var(--color-error-border)] dark:border-[var(--color-error)] rounded-[var(--radius-Apple-sm)] text-sm text-[var(--color-error-text)] dark:text-[var(--color-error-text)] flex items-center gap-2"><AlertCircle className="w-4 h-4 flex-shrink-0" />{error}</div>}
      {result && (
        <div className="space-y-[var(--space-apple-sm)]">
          <Card className="p-[var(--space-apple-md)]">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <div className="p-2 bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)]">
                <div className="text-[var(--text-muted)]">{t(`${PEPTIDE_I18N_PREFIX}solubility.base`)}</div>
                <div className="font-mono font-medium">{result.base_solubility?.toFixed(3)}</div>
              </div>
              <div className="p-2 bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)]">
                <div className="text-[var(--text-muted)]">{t(`${PEPTIDE_I18N_PREFIX}solubility.optimalPh`)}</div>
                <div className="font-mono font-medium">{result.optimal_ph?.ph ?? '-'} (max {result.optimal_ph?.max_solubility?.toFixed(3)})</div>
              </div>
              <div className="p-2 bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)]">
                <div className="text-[var(--text-muted)]">{t(`${PEPTIDE_I18N_PREFIX}prop.isoelectricPoint`)}</div>
                <div className="font-mono font-medium">{result.isoelectric_point ?? '-'}</div>
              </div>
            </div>
          </Card>
          {result.ph_profiles && result.ph_profiles.length > 0 && (
            <Card className="p-[var(--space-apple-md)]">
              <h3 className="text-sm font-medium mb-2">{t(`${PEPTIDE_I18N_PREFIX}solubility.curveTitle`)}</h3>
              <table className="w-full text-xs">
                <thead><tr className="border-b border-[var(--border-color)]">
                  <th scope="col" className="px-2 py-1.5 text-left">pH</th>
                  <th scope="col" className="px-2 py-1.5 text-right">mg/mL</th>
                  <th scope="col" className="px-2 py-1.5 text-left">{t(`${PEPTIDE_I18N_PREFIX}solubility.chargeState`)}</th>
                  <th scope="col" className="px-2 py-1.5 text-left">{t(`${PEPTIDE_I18N_PREFIX}solubility.class`)}</th>
                </tr></thead>
                <tbody>
                  {result.ph_profiles.map((p: any, i: number) => (
                    <tr key={i} className="border-b border-[var(--border-color)]">
                      <td className="px-2 py-1.5 font-mono">{p.ph?.toFixed(1)}</td>
                      <td className="px-2 py-1.5 text-right font-mono">{p.solubility_mg_ml?.toFixed(3)}</td>
                      <td className="px-2 py-1.5">{p.charge_state || '-'}</td>
                      <td className="px-2 py-1.5 text-[var(--text-muted)]">{p.solubility_class ? solubilityClassLabel(t, p.solubility_class) : '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

// ── 变体生成 ──
function VariantGeneratorView() {
  const { t } = useTranslation();
  const [template, setTemplate] = useState('');
  const [variantType, setVariantType] = useState('point');
  const [numVariants, setNumVariants] = useState(10);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);

  const handleGenerate = useCallback(async () => {
    if (!template.trim()) { setError(t(`${PEPTIDE_I18N_PREFIX}validation.needPeptide`)); return; }
    if (numVariants < 5) { setError(t(`${PEPTIDE_I18N_PREFIX}validation.variantCount`)); return; }
    setLoading(true); setError(null); setResult(null);
    try {
      const res = await peptideStructureService.generateVariants(template.trim().toUpperCase(), variantType, numVariants);
      setResult(res.data);
    } catch (e: any) {
      setError(e.message || t(`${PEPTIDE_I18N_PREFIX}variants.failed`));
    } finally {
      setLoading(false);
    }
  }, [template, variantType, numVariants, t]);

  return (
    <div className="space-y-[var(--space-apple-sm)]">
      <Card className="p-[var(--space-apple-md)] space-y-[var(--space-apple-sm)]">
        <div>
          <label className="text-xs text-[var(--text-secondary)] block mb-1">{t(`${PEPTIDE_I18N_PREFIX}variants.template`)}</label>
          <Input value={template} onChange={e => setTemplate(e.target.value.toUpperCase())} placeholder={t(`${PEPTIDE_I18N_PREFIX}placeholder.exampleVLGYT`)} className="font-mono" maxLength={100} />
        </div>
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-2">
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">{t(`${PEPTIDE_I18N_PREFIX}variants.type`)}</label>
            <select value={variantType} onChange={e => setVariantType(e.target.value)}
              className="w-full text-xs p-2 bg-[var(--bg-tertiary)] dark:bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)]">
              <option value="point">{t(`${PEPTIDE_I18N_PREFIX}variants.point`)}</option>
              <option value="insertion">{t(`${PEPTIDE_I18N_PREFIX}variants.insertion`)}</option>
              <option value="deletion">{t(`${PEPTIDE_I18N_PREFIX}variants.deletion`)}</option>
            </select>
          </div>
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">{t(`${PEPTIDE_I18N_PREFIX}variants.count`)}</label>
            <Input type="number" value={numVariants} onChange={e => setNumVariants(Number(e.target.value))} className="text-xs" min={5} max={50} />
          </div>
        </div>
        <Button onClick={handleGenerate} disabled={loading || !template.trim()} className="w-full">
          {loading ? <><span className="animate-spin w-3 h-3 border-2 border-current border-t-transparent rounded-[var(--radius-pill)] inline-block mr-1"/>{t(`${PEPTIDE_I18N_PREFIX}common.generating`)}</> : t(`${PEPTIDE_I18N_PREFIX}variants.button`)}
        </Button>
      </Card>
      {error && <div className="p-[var(--space-apple-sm)] bg-[var(--color-error-container)] border border-[var(--color-error-border)] dark:border-[var(--color-error)] rounded-[var(--radius-Apple-sm)] text-sm text-[var(--color-error-text)] dark:text-[var(--color-error-text)] flex items-center gap-2"><AlertCircle className="w-4 h-4 flex-shrink-0" />{error}</div>}
      {result && (
        <Card className="p-[var(--space-apple-md)]">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-medium">{t(`${PEPTIDE_I18N_PREFIX}variants.resultTitle`)}</h3>
            <span className="text-xs text-[var(--text-muted)]">{t(`${PEPTIDE_I18N_PREFIX}variants.totalGenerated`, { count: result.total_generated })}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead><tr className="border-b border-[var(--border-color)]">
                <th scope="col" className="px-2 py-1.5 text-left">{t(`${PEPTIDE_I18N_PREFIX}col.sequence`)}</th>
                <th scope="col" className="px-2 py-1.5 text-left">{t(`${PEPTIDE_I18N_PREFIX}variants.mutationType`)}</th>
                <th scope="col" className="px-2 py-1.5 text-right">{t(`${PEPTIDE_I18N_PREFIX}variants.editDistance`)}</th>
                <th scope="col" className="px-2 py-1.5 text-right">{t(`${PEPTIDE_I18N_PREFIX}variants.similarity`)}</th>
                <th scope="col" className="px-2 py-1.5 text-right">{t(`${PEPTIDE_I18N_PREFIX}col.molWeight`)}</th>
              </tr></thead>
              <tbody>
                {(result.variants || []).slice(0, 20).map((v: any, i: number) => (
                  <tr key={i} className="border-b border-[var(--border-color)]">
                    <td className="px-2 py-1.5 font-mono font-medium">{v.sequence}</td>
                    <td className="px-2 py-1.5">{mutationTypeLabel(t, v.mutation_type || result.variant_type)}</td>
                    <td className="px-2 py-1.5 text-right font-mono">{v.edit_distance}</td>
                    <td className="px-2 py-1.5 text-right font-mono">{(v.similarity * 100).toFixed(1)}%</td>
                    <td className="px-2 py-1.5 text-right font-mono">{v.molecular_weight?.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

// ── 自定义优化（遗传算法）──
function CustomOptimizerView() {
  const { t } = useTranslation();
  const [seed, setSeed] = useState('');
  const [aceWeight, setAceWeight] = useState(0.5);
  const [aoxWeight, setAoxWeight] = useState(0.5);
  const [iterations, setIterations] = useState(20);
  const [population, setPopulation] = useState(10);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);

  const handleOptimize = useCallback(async () => {
    if (!seed.trim()) { setError(t(`${PEPTIDE_I18N_PREFIX}validation.needSeed`)); return; }
    setLoading(true); setError(null); setResult(null);
    try {
      const weights: Record<string, number> = {};
      if (aceWeight > 0) weights['ACE_inhibitory'] = aceWeight;
      if (aoxWeight > 0) weights['antioxidant'] = aoxWeight;
      const res = await peptideStructureService.customOptimize(seed.trim().toUpperCase(), weights, iterations, population);
      setResult(res.data);
    } catch (e: any) {
      setError(e.message || t(`${PEPTIDE_I18N_PREFIX}customOpt.failed`));
    } finally {
      setLoading(false);
    }
  }, [seed, aceWeight, aoxWeight, iterations, population, t]);

  return (
    <div className="space-y-[var(--space-apple-sm)]">
      <Card className="p-[var(--space-apple-md)] space-y-[var(--space-apple-sm)]">
        <div>
          <label className="text-xs text-[var(--text-secondary)] block mb-1">{t(`${PEPTIDE_I18N_PREFIX}customOpt.seed`)}</label>
          <Input value={seed} onChange={e => setSeed(e.target.value.toUpperCase())} placeholder={t(`${PEPTIDE_I18N_PREFIX}placeholder.exampleVLGYT`)} className="font-mono" maxLength={50} />
        </div>
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-2">
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">{t(`${PEPTIDE_I18N_PREFIX}customOpt.aceWeight`, { weight: aceWeight })}</label>
            <input type="range" min={0} max={1} step={0.1} value={aceWeight}
              onChange={e => setAceWeight(Number(e.target.value))} className="w-full" aria-label={t(`${PEPTIDE_I18N_PREFIX}customOpt.seed`)} />
          </div>
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">{t(`${PEPTIDE_I18N_PREFIX}customOpt.aoxWeight`, { weight: aoxWeight })}</label>
            <input type="range" min={0} max={1} step={0.1} value={aoxWeight}
              onChange={e => setAoxWeight(Number(e.target.value))} className="w-full" aria-label={t(`${PEPTIDE_I18N_PREFIX}customOpt.aoxWeight`, { weight: aoxWeight })} />
          </div>
        </div>
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-2">
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">{t(`${PEPTIDE_I18N_PREFIX}customOpt.iterations`)}</label>
            <Input type="number" value={iterations} onChange={e => setIterations(Number(e.target.value))} className="text-xs" min={1} max={100} />
          </div>
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">{t(`${PEPTIDE_I18N_PREFIX}customOpt.population`)}</label>
            <Input type="number" value={population} onChange={e => setPopulation(Number(e.target.value))} className="text-xs" min={3} max={30} />
          </div>
        </div>
        <Button onClick={handleOptimize} disabled={loading || !seed.trim()} className="w-full">
          {loading ? <><span className="animate-spin w-3 h-3 border-2 border-current border-t-transparent rounded-[var(--radius-pill)] inline-block mr-1"/>{t(`${PEPTIDE_I18N_PREFIX}common.optimizing`)}</> : t(`${PEPTIDE_I18N_PREFIX}customOpt.button`)}
        </Button>
      </Card>
      {error && <div className="p-[var(--space-apple-sm)] bg-[var(--color-error-container)] border border-[var(--color-error-border)] dark:border-[var(--color-error)] rounded-[var(--radius-Apple-sm)] text-sm text-[var(--color-error-text)] dark:text-[var(--color-error-text)] flex items-center gap-2"><AlertCircle className="w-4 h-4 flex-shrink-0" />{error}</div>}
      {result && (
        <div className="space-y-[var(--space-apple-sm)]">
          <Card className="p-[var(--space-apple-md)]">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <div className="p-2 bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)]">
                <div className="text-[var(--text-muted)]">{t(`${PEPTIDE_I18N_PREFIX}customOpt.optimized`)}</div>
                <div className="font-mono font-medium text-[var(--text-primary)]">{result.optimized_sequence}</div>
              </div>
              <div className="p-2 bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)]">
                <div className="text-[var(--text-muted)]">{t(`${PEPTIDE_I18N_PREFIX}customOpt.bestScore`)}</div>
                <div className="font-mono font-medium">{result.best_score?.toFixed(3)}</div>
              </div>
              <div className="p-2 bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)]">
                <div className="text-[var(--text-muted)]">{t(`${PEPTIDE_I18N_PREFIX}customOpt.improvement`)}</div>
                <div className="font-mono font-medium text-[var(--color-success-text)]">+{(result.improvement * 100).toFixed(1)}%</div>
              </div>
            </div>
          </Card>
          {result.optimization_history && result.optimization_history.length > 0 && (
            <Card className="p-[var(--space-apple-md)]">
              <h3 className="text-sm font-medium mb-2">{t(`${PEPTIDE_I18N_PREFIX}customOpt.history`)}</h3>
              <div className="max-h-48 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead><tr className="border-b border-[var(--border-color)]">
                    <th scope="col" className="px-2 py-1.5 text-left">{t(`${PEPTIDE_I18N_PREFIX}col.iteration`)}</th>
                    <th scope="col" className="px-2 py-1.5 text-left">{t(`${PEPTIDE_I18N_PREFIX}col.sequence`)}</th>
                    <th scope="col" className="px-2 py-1.5 text-right">{t(`${PEPTIDE_I18N_PREFIX}col.score`)}</th>
                  </tr></thead>
                  <tbody>
                    {result.optimization_history.map((h: any, i: number) => (
                      <tr key={i} className="border-b border-[var(--border-color)]">
                        <td className="px-2 py-1.5">{h.iteration}</td>
                        <td className="px-2 py-1.5 font-mono">{h.sequence}</td>
                        <td className="px-2 py-1.5 text-right font-mono">{h.score?.toFixed(4)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

// ── 定量预测 ──
function QuantitativePredictorView() {
  const { t } = useTranslation();
  const [sequence, setSequence] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);

  const handlePredict = useCallback(async () => {
    if (!sequence.trim()) { setError(t(`${PEPTIDE_I18N_PREFIX}validation.needPeptide`)); return; }
    setLoading(true); setError(null); setResult(null);
    try {
      const res = await peptideStructureService.predictQuantitative(sequence.trim().toUpperCase());
      setResult(res);
    } catch (e: any) {
      setError(e.message || t(`${PEPTIDE_I18N_PREFIX}quant.failed`));
    } finally {
      setLoading(false);
    }
  }, [sequence, t]);

  return (
    <div className="space-y-[var(--space-apple-sm)]">
      <Card className="p-[var(--space-apple-md)] space-y-[var(--space-apple-sm)]">
        <div>
          <label className="text-xs text-[var(--text-secondary)] block mb-1">{t(`${PEPTIDE_I18N_PREFIX}label.peptide`)}</label>
          <Input value={sequence} onChange={e => setSequence(e.target.value.toUpperCase())} placeholder={t(`${PEPTIDE_I18N_PREFIX}placeholder.exampleVLGYT`)} className="font-mono" maxLength={100} />
        </div>
        <Button onClick={handlePredict} disabled={loading || !sequence.trim()} className="w-full">
          {loading ? <><span className="animate-spin w-3 h-3 border-2 border-current border-t-transparent rounded-[var(--radius-pill)] inline-block mr-1"/>{t(`${PEPTIDE_I18N_PREFIX}common.predicting`)}</> : t(`${PEPTIDE_I18N_PREFIX}quant.button`)}
        </Button>
      </Card>
      {error && <div className="p-[var(--space-apple-sm)] bg-[var(--color-error-container)] border border-[var(--color-error-border)] dark:border-[var(--color-error)] rounded-[var(--radius-Apple-sm)] text-sm text-[var(--color-error-text)] dark:text-[var(--color-error-text)] flex items-center gap-2"><AlertCircle className="w-4 h-4 flex-shrink-0" />{error}</div>}
      {result && (
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-[var(--space-apple-sm)]">
          <Card className="p-[var(--space-apple-md)]">
            <h3 className="text-sm font-medium mb-2">{t(`${PEPTIDE_I18N_PREFIX}quant.aceIc50`)}</h3>
            <div className="text-2xl font-bold font-mono">
              {result.ace_inhibition.predicted_ic50.toFixed(4)} <span className="text-sm text-[var(--text-muted)]">{result.ace_inhibition.ic50_unit}</span>
            </div>
            <div className="text-xs text-[var(--text-muted)] mt-1">
              {t(`${PEPTIDE_I18N_PREFIX}quant.ci`)}: [{(result.ace_inhibition.confidence_interval?.lower ?? 0).toFixed(3)}, {(result.ace_inhibition.confidence_interval?.upper ?? 0).toFixed(3)}]
            </div>
            {/* Step D 真实回归标识：方法 + R² + 诚实说明 */}
            {result.ace_inhibition.method && result.ace_inhibition.method !== 'QSAR-rule-fallback' ? (
              <div className="mt-2 text-xs text-[var(--text-secondary)] bg-[var(--bg-tertiary)]/50 rounded p-1.5 space-y-0.5">
                <div className="font-medium">{t(`${PEPTIDE_I18N_PREFIX}quant.realRegression`, { method: result.ace_inhibition.method })}</div>
                <div>
                  {t(`${PEPTIDE_I18N_PREFIX}quant.aceFit`, { n: result.ace_inhibition.n_train ?? '-', r2: (result.ace_inhibition.r2_train ?? 0).toFixed(2) })}
                </div>
                {result.ace_inhibition.honest_note && (
                  <div className="opacity-70">{result.ace_inhibition.honest_note}</div>
                )}
              </div>
            ) : (
              <div className="mt-2 text-xs text-[var(--text-secondary)] bg-[var(--bg-tertiary)]/50 rounded p-1.5">
                {t(`${PEPTIDE_I18N_PREFIX}quant.qsarFallback`)}
                {result.ace_inhibition.honest_note ? ` — ${result.ace_inhibition.honest_note}` : ''}
              </div>
            )}
          </Card>
          <Card className="p-[var(--space-apple-md)]">
            <h3 className="text-sm font-medium mb-2">{t(`${PEPTIDE_I18N_PREFIX}quant.antioxidant`)}</h3>
            <div className="text-2xl font-bold font-mono">
              {result.antioxidant.predicted_activity.toFixed(4)} <span className="text-sm text-[var(--text-muted)]">{result.antioxidant.activity_unit}</span>
            </div>
            <div className="text-xs text-[var(--text-muted)] mt-1">
              {result.antioxidant.confidence_interval
                ? `${t(`${PEPTIDE_I18N_PREFIX}quant.ci`)}: [${(result.antioxidant.confidence_interval.lower ?? 0).toFixed(3)}, ${(result.antioxidant.confidence_interval.upper ?? 0).toFixed(3)}]`
                : t(`${PEPTIDE_I18N_PREFIX}quant.noCi`)}
            </div>
            <div className="mt-2 text-xs text-[var(--text-secondary)] bg-[var(--bg-tertiary)]/50 rounded p-1.5 opacity-80">
              {t(`${PEPTIDE_I18N_PREFIX}quant.aoxNote`)}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

// ── 外部数据源检索 ──
// ── 真实在线数据源状态面板（可达性实测 + 诚实降级标注）──
interface RealSourceStatusPanelProps {
  /** 初始肽序列（来自父级已分析结果，可被用户修改） */
  initialSequence?: string;
}

function RealSourceStatusPanel({ initialSequence = '' }: RealSourceStatusPanelProps) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [refs, setRefs] = useState<any>(null);
  const [refLoading, setRefLoading] = useState(false);
  const [sequence, setSequence] = useState(initialSequence || '');

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const s = await peptideStructureService.getOnlineSourceStatus();
      setStatus(s);
    } catch (e) {
      console.error('在线源状态获取失败:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadLiterature = useCallback(async () => {
    setRefLoading(true); setRefs(null);
    const seq = sequence.trim() || undefined;
    try {
      const r = await peptideStructureService.getOnlineLiterature('ACE inhibitory peptide', 5, seq);
      setRefs(r);
    } catch (e: any) {
      console.error('文献检索失败:', e);
      setRefs({ reachable: false, references: [], note: e?.message || t(`${PEPTIDE_I18N_PREFIX}realSource.searchFailed`) });
    } finally {
      setRefLoading(false);
    }
  }, [sequence]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadStatus();
  }, [loadStatus]);

  return (
    <div className="space-y-[var(--space-apple-sm)]">
      <Card className="p-[var(--space-apple-md)] space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium flex items-center gap-2">
            <Database className="w-4 h-4 text-primary" />
            {t(`${PEPTIDE_I18N_PREFIX}realSource.statusTitle`)}
          </h3>
          <Button size="sm" variant="ghost" className="text-xs h-6" onClick={loadStatus} disabled={loading}>
            {loading ? t(`${PEPTIDE_I18N_PREFIX}realSource.refreshing`) : t(`${PEPTIDE_I18N_PREFIX}realSource.redetect`)}
          </Button>
        </div>
        {status ? (
          <div className="space-y-1">
            {status.sources.map((s: any, i: number) => (
              <div key={i} className="flex items-center gap-2 text-xs">
                <span className={`w-2 h-2 rounded-[var(--radius-pill)] ${s.reachable ? 'bg-[var(--color-success-container)]' : 'bg-[var(--color-neutral-300)] dark:bg-[var(--border-color)]'}`} />
                <span className="font-medium w-32">{s.name}</span>
                <Badge variant={s.reachable ? 'success' : 'neutral'} size="sm">{s.reachable ? t(`${PEPTIDE_I18N_PREFIX}realSource.reachable`) : t(`${PEPTIDE_I18N_PREFIX}realSource.unreachable`)}</Badge>
                <span className="text-[var(--text-muted,#9A9A9F)] flex-1 truncate">{s.note || s.url}</span>
              </div>
            ))}
            <div className="pt-2 mt-2 border-t border-[var(--border-color)] text-xs text-[var(--text-muted,#9A9A9F)]">
              {t(`${PEPTIDE_I18N_PREFIX}realSource.onlineStatus`, { online: status.online_source_count, offline: status.offline_source_count, note: status.note })}
            </div>
          </div>
        ) : (
          <div className="text-xs text-[var(--text-muted,#9A9A9F)] py-2">{loading ? t(`${PEPTIDE_I18N_PREFIX}realSource.probing`) : t(`${PEPTIDE_I18N_PREFIX}realSource.probeHint`)}</div>
        )}
      </Card>

      <Card className="p-[var(--space-apple-md)] space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium flex items-center gap-2">
            <Zap className="w-4 h-4 text-primary" />
            {t(`${PEPTIDE_I18N_PREFIX}realSource.pubmedTitle`)}
          </h3>
        </div>
        <div className="flex gap-2">
          <Input
            value={sequence}
            onChange={e => setSequence(e.target.value)}
            placeholder={t(`${PEPTIDE_I18N_PREFIX}realSource.pubmedPlaceholder`)}
            className="font-mono text-sm flex-1"
            maxLength={100}
          />
          <Button size="sm" className="flex-shrink-0" onClick={loadLiterature} disabled={refLoading}>
            {refLoading ? t(`${PEPTIDE_I18N_PREFIX}realSource.searching`) : t(`${PEPTIDE_I18N_PREFIX}realSource.searchPubmed`)}
          </Button>
        </div>
        {refs && (
          <div className="space-y-1">
            {!refs.reachable ? (
              <p className="text-xs text-[var(--text-muted,#9A9A9F)]">{refs.note}</p>
            ) : refs.references.length === 0 ? (
              <div>
                <p className="text-xs text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}realSource.reachableNoMatch`)}</p>
                {refs.note && <p className="text-xs text-[var(--text-muted,#9A9A9F)] mt-0.5">{refs.note}</p>}
              </div>
            ) : (
              <>
                <p className="text-xs text-[var(--text-secondary,#6B7280)]">
                  {t(`${PEPTIDE_I18N_PREFIX}realSource.query`)}：{sequence.trim() ? `${sequence.trim()} AND ACE inhibitory peptide` : 'ACE inhibitory peptide'}
                </p>
                {refs.references.map((r: any, i: number) => (
                  <div key={i} className="text-xs p-2 bg-[var(--bg-tertiary)]/50 rounded">
                    <div className="font-medium">{r.title || t(`${PEPTIDE_I18N_PREFIX}realSource.noTitle`)}</div>
                    <div className="text-[var(--text-muted,#9A9A9F)] mt-0.5">
                      PMID {r.pmid} · {r.journal || '-'} · {r.pubdate || ''} · {t(`${PEPTIDE_I18N_PREFIX}realSource.authors`)} {(r.authors || []).join(', ') || '-'}
                      {r.doi ? ` · DOI: ${r.doi}` : ''}
                    </div>
                  </div>
                ))}
                {refs.note && <p className="text-xs text-[var(--text-muted,#9A9A9F)] pt-1">{refs.note}</p>}
              </>
            )}
          </div>
        )}
        <div className="text-xs text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}realSource.honestDegradation`)}</div>
      </Card>
    </div>
  );
}

function ExternalSourceView() {
  const { t } = useTranslation();
  const [sequence, setSequence] = useState('');
  const [useOnline, setUseOnline] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);

  const handleLookup = useCallback(async () => {
    if (!sequence.trim()) { setError(t(`${PEPTIDE_I18N_PREFIX}validation.needPeptide`)); return; }
    setLoading(true); setError(null); setResult(null);
    try {
      const res = await peptideStructureService.externalSourceLookup(sequence.trim().toUpperCase(), useOnline);
      setResult(res);
    } catch (e: any) {
      setError(e.message || t(`${PEPTIDE_I18N_PREFIX}ext.failed`));
    } finally {
      setLoading(false);
    }
  }, [sequence, useOnline, t]);

  return (
    <div className="space-y-[var(--space-apple-sm)]">
      <Card className="p-[var(--space-apple-md)] space-y-[var(--space-apple-sm)]">
        <div>
          <label className="text-xs text-[var(--text-secondary)] block mb-1">{t(`${PEPTIDE_I18N_PREFIX}label.peptide`)}</label>
          <Input value={sequence} onChange={e => setSequence(e.target.value.toUpperCase())} placeholder={t(`${PEPTIDE_I18N_PREFIX}placeholder.exampleVLGYT`)} className="font-mono" maxLength={100} />
        </div>
        <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
          <input type="checkbox" checked={useOnline} onChange={e => setUseOnline(e.target.checked)} />
          {t(`${PEPTIDE_I18N_PREFIX}ext.useOnline`)}
        </label>
        <Button onClick={handleLookup} disabled={loading || !sequence.trim()} className="w-full">
          {loading ? <><span className="animate-spin w-3 h-3 border-2 border-current border-t-transparent rounded-[var(--radius-pill)] inline-block mr-1"/>{t(`${PEPTIDE_I18N_PREFIX}realSource.searching`)}</> : t(`${PEPTIDE_I18N_PREFIX}ext.button`)}
        </Button>
        <div className="text-xs text-[var(--text-muted)]">{t(`${PEPTIDE_I18N_PREFIX}ext.sourceNote`)}</div>
      </Card>
      {error && <div className="p-[var(--space-apple-sm)] bg-[var(--color-error-container)] border border-[var(--color-error-border)] dark:border-[var(--color-error)] rounded-[var(--radius-Apple-sm)] text-sm text-[var(--color-error-text)] dark:text-[var(--color-error-text)] flex items-center gap-2"><AlertCircle className="w-4 h-4 flex-shrink-0" />{error}</div>}
      {result && (
        <Card className="p-[var(--space-apple-md)]">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-medium">{t(`${PEPTIDE_I18N_PREFIX}ext.resultTitle`)}</h3>
            <span className="text-xs text-[var(--text-muted)]">
              {t(`${PEPTIDE_I18N_PREFIX}ext.hitCount`, { dbs: result.databases_queried?.join(' + '), count: result.match_count })}
            </span>
          </div>
          {result.match_count === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">{t(`${PEPTIDE_I18N_PREFIX}ext.noMatch`)}</p>
          ) : (
            <div className="overflow-x-auto max-h-72">
              <table className="w-full text-xs">
                <thead><tr className="border-b border-[var(--border-color)]">
                  <th scope="col" className="px-2 py-1.5 text-left">{t(`${PEPTIDE_I18N_PREFIX}col.sourceDb`)}</th>
                  <th scope="col" className="px-2 py-1.5 text-left">{t(`${PEPTIDE_I18N_PREFIX}col.foodSource`)}</th>
                  <th scope="col" className="px-2 py-1.5 text-left">{t(`${PEPTIDE_I18N_PREFIX}col.activityType`)}</th>
                  <th scope="col" className="px-2 py-1.5 text-left">{t(`${PEPTIDE_I18N_PREFIX}col.activityValue`)}</th>
                  <th scope="col" className="px-2 py-1.5 text-left">{t(`${PEPTIDE_I18N_PREFIX}col.sourceProtein`)}</th>
                  <th scope="col" className="px-2 py-1.5 text-left">{t(`${PEPTIDE_I18N_PREFIX}ext.references`)}</th>
                </tr></thead>
                <tbody>
                  {result.records.map((r: any, i: number) => (
                    <tr key={i} className="border-b border-[var(--border-color)]">
                      <td className="px-2 py-1.5"><Badge variant="outline" size="sm">{r.source_database}</Badge></td>
                      <td className="px-2 py-1.5">{r.food_source || '-'}</td>
                      <td className="px-2 py-1.5">{r.activity_type || '-'}</td>
                      <td className="px-2 py-1.5 font-mono">{r.activity_value != null ? `${r.activity_value} ${r.activity_unit || ''}` : '-'}</td>
                      <td className="px-2 py-1.5">{r.source_protein || '-'}</td>
                      <td className="px-2 py-1.5 font-mono text-xs">{r.literature_doi || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

// ─── 主组件 ───
interface PeptideStructureAnalyzerProps {
  initialTab?: TabType;
}

// 生成 Markdown 研发报告（含 pI、活性、安全、来源证据链）
// locale 由调用方传入（当前 UI 语言），避免时间戳/标点被硬编码成中文。
function buildPeptideReport(t: TFunction, r: PeptideAnalysisResult, locale?: string): string {
  const lang = locale || 'zh-CN';
  const now = new Date().toLocaleString(lang, { timeZone: 'Asia/Shanghai' });
  // 标点随语言：中文用全角冒号，其它语言用「: 」（半角+空格）。
  const colon = lang.toLowerCase().startsWith('zh') ? '：' : ': ';
  const P = `${PEPTIDE_I18N_PREFIX}report.`;
  const lines: string[] = [];
  lines.push(`# ${t(`${P}title`)}`);
  lines.push(``);
  lines.push(`> ${t(`${P}generatedAt`)}${colon}${now}`);
  lines.push(``);
  lines.push(`## 1. ${t(`${P}sec1Title`)}`);
  lines.push(``);
  lines.push(`| ${t(`${P}colItem`)} | ${t(`${P}colValue`)} |`);
  lines.push(`| --- | --- |`);
  lines.push(`| ${t(`${P}labelSequence`)} | \`${r.sequence}\` |`);
  lines.push(`| ${t(`${P}labelMw`)} | ${r.molecular_weight.toFixed(2)} Da |`);
  lines.push(`| ${t(`${P}labelPi`)} | ${r.isoelectric_point.toFixed(2)} |`);
  lines.push(`| ${t(`${P}labelHydrophobicity`)} | ${r.hydrophobicity.toFixed(4)} |`);
  if (r.smiles) lines.push(`| SMILES | \`${r.smiles}\` |`);
  lines.push(``);
  lines.push(`## 2. ${t(`${P}sec2Title`)}`);
  lines.push(``);
  lines.push(`| ${t(`${P}colActivity`)} | ${t(`${P}colScore`)} | ${t(`${P}colLevel`)} |`);
  lines.push(`| --- | --- | --- |`);
  const acts: Array<[string, ActivityScore | undefined]> = [
    [t(`${PEPTIDE_I18N_PREFIX}dim.ace`), r.ace_inhibition],
    [t(`${PEPTIDE_I18N_PREFIX}dim.antioxidant`), r.antioxidant],
    [t(`${PEPTIDE_I18N_PREFIX}dim.antimicrobial`), r.antimicrobial],
    [t(`${PEPTIDE_I18N_PREFIX}dim.dpp4`), r.dpp4_inhibition],
  ];
  for (const [label, a] of acts) {
    if (a) lines.push(`| ${label} | ${a.score.toFixed(3)} | ${levelZh(t, a.level)} |`);
  }
  lines.push(``);
  lines.push(`## 3. ${t(`${P}sec3Title`)}`);
  lines.push(``);
  lines.push(`- ${t(`${P}foodScore`)}${colon}**${r.safety.food_score.toFixed(0)}/100**`);
  lines.push(`- ${t(`${P}allergen`)}${colon}${r.safety.is_allergen ? t(`${P}isAllergen`, { source: r.safety.allergen_source || t(`${P}sourceUnknown`) }) : t(`${P}no`)}`);
  lines.push(`- ${t(`${P}toxicity`)}${colon}${r.safety.is_toxic ? t(`${P}isToxic`, { source: r.safety.toxic_source || t(`${P}sourceUnknown`) }) : t(`${P}no`)}`);
  lines.push(`- ${t(`${P}digestibility`)}${colon}${digestLabel(t, r.safety.digestibility)}`);
  lines.push(`- ${t(`${P}overallRisk`)}${colon}${riskLabel(t, r.safety.overall_risk)}`);
  if (r.safety.warnings && r.safety.warnings.length > 0) {
    lines.push(`- ${t(`${P}safetyWarnings`)}${colon}`);
    for (const w of r.safety.warnings) lines.push(`  - ${w}`);
  }
  lines.push(``);
  lines.push(`## 4. ${t(`${P}sec4Title`)}`);
  lines.push(``);
  lines.push(`- ${t(`${P}bitterness`)}${colon}${(r.taste.bitterness * 100).toFixed(1)}%`);
  lines.push(`- ${t(`${P}umami`)}${colon}${(r.taste.umami * 100).toFixed(1)}%`);
  lines.push(``);
  lines.push(`## 5. ${t(`${P}sec5Title`)}`);
  lines.push(``);
  if (r.source?.food) lines.push(`- ${t(`${P}foodSource`)}${colon}${r.source.food}`);
  if (r.source?.database) lines.push(`- ${t(`${P}database`)}${colon}${r.source.database}`);
  if (r.source?.references && r.source.references.length > 0) {
    lines.push(`- ${t(`${P}references`)}${colon}`);
    for (const ref of r.source.references) lines.push(`  - ${ref}`);
  }
  if (!r.source?.food && !r.source?.database && (!r.source?.references || r.source.references.length === 0)) {
    lines.push(`- ${t(`${P}noSourceEvidence`)}`);
  }
  lines.push(``);
  lines.push(`## 6. ${t(`${P}sec6Title`)}`);
  lines.push(``);
  lines.push(`- ${t(`${P}methodPhyschem`)}`);
  lines.push(`- ${t(`${P}methodActivity`)}`);
  lines.push(`- ${t(`${P}methodSafety`)}`);
  lines.push(``);
  lines.push(`> ${t(`${P}disclaimer`)}`);
  return lines.join('\n');
}

export default function PeptideStructureAnalyzer({ initialTab = 'analyze' }: PeptideStructureAnalyzerProps) {
  const { t, i18n } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [sequence, setSequence] = useState('');
  const [compareSequences, setCompareSequences] = useState<string[]>([]);
  const [compareInput, setCompareInput] = useState('');
  const [nTerminal, setNTerminal] = useState('');
  const [cTerminal, setCTerminal] = useState('');
  const [result, setResult] = useState<PeptideAnalysisResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Tab 键盘巡航（WAI-ARIA Tabs 模式）：tablist 容器 ref + roving tabindex 焦点管理
  const tablistRef = useRef<HTMLDivElement>(null);
  const [activeTab, setActiveTab] = useState<TabType>(() => {
    const urlTab = searchParams.get('tab') as TabType | null;
    if (urlTab && ['analyze', 'convert', 'database', 'compare', 'history', 'batch', 'deep', 'optimize', 'synergy', 'advanced'].includes(urlTab)) {
      return urlTab;
    }
    return initialTab;
  });
  const [, setInitialized] = useState(false);

  /**
   * Tab 键盘导航：←/→ 在 tab 间移动并激活，Home/End 跳到首/末。
   * 配合 roving tabindex（激活项 tabIndex=0、其余 -1），Tab 键只进入整个 tablist 一次，
   * 在其中用方向键巡航，符合 WAI-ARIA Tabs 模式，避免 10 个 tab 都进 Tab 序列。
   */
  const handleTablistKeyDown = (e: React.KeyboardEvent<HTMLDivElement>, tabKeys: TabType[]) => {
    const idx = tabKeys.indexOf(activeTab);
    let next = -1;
    if (e.key === 'ArrowRight') next = (idx + 1) % tabKeys.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + tabKeys.length) % tabKeys.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabKeys.length - 1;
    if (next === -1) return;
    e.preventDefault();
    const nextKey = tabKeys[next];
    setActiveTab(nextKey);
    // 焦点跟随激活项移动到对应 tab 按钮
    const btn = tablistRef.current?.querySelector<HTMLButtonElement>(`[data-tab-key="${nextKey}"]`);
    btn?.focus();
  };

  // 3D分子数据状态
  const [molecule3D, setMolecule3D] = useState<Molecule3DData | null>(null);
  const [renderingMode, setRenderingMode] = useState<'ball-stick' | 'space-filling' | 'tube'>('ball-stick');
  const [loading3D, setLoading3D] = useState(false);
  const [molecule3DError, setMolecule3DError] = useState<string | null>(null);
  const abort3DRef = useRef<AbortController | null>(null);
  const cancel3DRequestedRef = useRef(false);

  // 初始化
  useEffect(() => {
    peptideStructureService.init().then(() => setInitialized(true));
  }, []);

  // 同步 activeTab 到 URL search params
  useEffect(() => {
    if (searchParams.get('tab') !== activeTab) {
      const params = new URLSearchParams(searchParams);
      params.set('tab', activeTab);
      setSearchParams(params, { replace: true });
    }
  }, [activeTab]);

  // 监听 URL 变化，更新 activeTab（处理外部导航场景）
  useEffect(() => {
    const urlTab = searchParams.get('tab') as TabType | null;
    if (urlTab && ['analyze', 'convert', 'database', 'compare', 'history', 'batch', 'deep', 'optimize', 'synergy', 'advanced'].includes(urlTab)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setActiveTab(urlTab);
    }
  }, [searchParams]);

  // 获取分子3D坐标（供 handleAnalyze 使用）— 保留用户 pI 修复：仅回填分子量
  const fetchMolecule3D = useCallback(async (
    smiles: string,
    onMwUpdated?: (mw: number) => void,
  ) => {
    if (!smiles) return;
    setLoading3D(true);
    setMolecule3DError(null);
    cancel3DRequestedRef.current = false;
    // 注意：这里不再立刻清空上一次的坐标。
    // 清空会让 3D 查看器卸载→重建，每重建一次就会新建一个 WebGL 上下文；
    // 反复分析会累积上下文（实测每轮 +4，其中被 Chrome 强制丢弃后即报
    // "THREE.WebGLRenderer: Context Lost."，严重时 getContext 返回 null → 3D 不可用）。
    // 改为：加载期间保留旧结构并叠加「更新中」遮罩，仅在失败时清空（避免展示过期分子）。
    // 构象生成是 CPU 密集任务（12 肽约 3~4s，20 肽约 12~15s），设 60s 上限避免永久转圈
    const controller = new AbortController();
    abort3DRef.current = controller;
    const timer = setTimeout(() => controller.abort(), 60000);
    try {
      const response = await fetch(
        `/api/v1/peptide-structure/smiles-to-3d?smiles=${encodeURIComponent(smiles)}`,
        // 后端按 cookie/session 鉴权（与 utils/request.ts 一致），显式声明避免依赖默认值
        { credentials: 'include', signal: controller.signal },
      );
      if (!response.ok) {
        // FastAPI 的错误体是 {"detail": "..."}；直接展示原文会把 JSON 撒到页面上
        const body = await response.text().catch(() => '');
        let detail = body;
        try {
          const parsed = JSON.parse(body);
          detail = parsed?.detail || parsed?.message || body;
        } catch {
          // 非 JSON，保留原文
        }
        throw new Error(detail || `HTTP ${response.status}`);
      }
      const data = await response.json();
      if (data.success) {
        setMolecule3D(data);
        if (onMwUpdated && data.molecular_weight > 0) {
          onMwUpdated(data.molecular_weight);
        }
      } else {
        setMolecule3DError(data.detail || t(`${PEPTIDE_I18N_PREFIX}error.struct3dFailedDefault`));
        setMolecule3D(null); // 失败时清空，避免继续展示上一个分子的结构
      }
    } catch (e: any) {
      const msg = e?.name === 'AbortError'
        ? (cancel3DRequestedRef.current ? t(`${PEPTIDE_I18N_PREFIX}error.struct3dCancelled`) : t(`${PEPTIDE_I18N_PREFIX}error.struct3dTimeout`))
        : e?.message || t(`${PEPTIDE_I18N_PREFIX}error.struct3dCoordsFailed`);
      setMolecule3DError(msg);
      setMolecule3D(null); // 失败时清空，让下方错误提示可见
      console.error('3D坐标获取失败:', e);
    } finally {
      clearTimeout(timer);
      abort3DRef.current = null;
      setLoading3D(false);
    }
  }, [t]);

  // 取消进行中的 3D 结构生成（用户主动取消，与超时区分文案）
  const cancel3D = useCallback(() => {
    cancel3DRequestedRef.current = true;
    abort3DRef.current?.abort();
  }, []);

  // 完整分析
  const handleAnalyze = useCallback(async () => {
    if (!sequence || sequence.length < 2) {
      setError(t(`${PEPTIDE_I18N_PREFIX}validation.needTwoResidues`));
      return;
    }
    if (sequence.length > 100) {
      setError(t(`${PEPTIDE_I18N_PREFIX}validation.maxLength`));
      return;
    }
    const validPattern = /^[ACDEFGHIKLMNPQRSTVYW]+$/;
    if (!validPattern.test(sequence.toUpperCase())) {
      setError(t(`${PEPTIDE_I18N_PREFIX}validation.invalidChars`));
      return;
    }

    setLoading(true);
    setError(null);
    // 不再 setResult(null)：清空会让「分子结构可视化 / 3D 查看器」整块卸载——
    // 每次重建 3D 查看器都会新建一个 WebGL 上下文（实测每轮 +1 次创建）。
    // 改为保留上一次结果，按钮显示「分析中…」、3D 区域显示「正在生成新的 3D 结构…」遮罩，
    // 新结果到达后原地替换（数据不同时查看器只更新 atoms，不重建上下文）。
    try {
      const res = await peptideStructureService.analyzePeptide(sequence.toUpperCase(), {
        n_terminal: nTerminal || undefined,
        c_terminal: cTerminal || undefined,
      });
      setResult(res as PeptideAnalysisResult);
      if (res.smiles) fetchMolecule3D(res.smiles);
    } catch (e: any) {
      setError(e.message || t(`${PEPTIDE_I18N_PREFIX}error.analysisFailed`));
    } finally {
      setLoading(false);
    }
  }, [sequence, nTerminal, cTerminal, t]);

  // 数据库 Tab → 完整分析 Tab：预填序列并自动执行分析
  const handleAnalyzeFromDatabase = useCallback((seq: string) => {
    setSequence(seq.toUpperCase());
    setActiveTab('analyze');
    setTimeout(async () => {
      try {
        const res = await peptideStructureService.analyzePeptide(seq.toUpperCase());
        setResult(res as PeptideAnalysisResult);
        if (res.smiles) fetchMolecule3D(res.smiles);
      } catch (e: any) {
        setError(e.message || t(`${PEPTIDE_I18N_PREFIX}error.analysisFailed`));
      }
    }, 0);
  }, [fetchMolecule3D, t]);

  // 完整分析 Tab 来源卡片 → 数据库 Tab（预填搜索序列）
  const [dbQuerySeed, setDbQuerySeed] = useState<string>('');
  const handleGoDatabase = useCallback((seq: string) => {
    setDbQuerySeed(seq);
    setActiveTab('database');
  }, []);

  // 来源与证据卡片：实时检索该肽的 PubMed 文献
  const [liveRefs, setLiveRefs] = useState<any>(null);
  const [liveRefLoading, setLiveRefLoading] = useState(false);
  const handleLiveLiterature = useCallback(async () => {
    if (!result?.sequence) return;
    setLiveRefLoading(true);
    setLiveRefs(null);
    try {
      const r = await peptideStructureService.getOnlineLiterature('ACE inhibitory peptide', 5, result.sequence);
      setLiveRefs(r);
    } catch (e: any) {
      console.error('实时文献检索失败:', e);
      setLiveRefs({ reachable: false, references: [], note: e?.message || t(`${PEPTIDE_I18N_PREFIX}realSource.searchFailed`) });
    } finally {
      setLiveRefLoading(false);
    }
  }, [result?.sequence]);

  // 导出研发报告（Markdown）
  const handleExportReport = useCallback(() => {
    if (!result) return;
    const md = buildPeptideReport(t, result, i18n.language);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `peptide-report-${result.sequence}-${new Date().toISOString().slice(0, 10)}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [result, t, i18n]);

  // 序列转换
  const handleConvert = useCallback(async () => {
    if (!sequence || sequence.length < 2) {
      setError(t(`${PEPTIDE_I18N_PREFIX}validation.needTwoResidues`));
      return;
    }
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await peptideStructureService.sequenceToSmiles({
        sequence: sequence.toUpperCase(),
        n_terminal: nTerminal || undefined,
        c_terminal: cTerminal || undefined,
      });
      if (res.smiles) {
        // 优先使用后端返回的分子量（如有），否则后续从3D接口获取
        const mw = res.molecular_weight || 0;
        const tempResult: PeptideAnalysisResult = {
          sequence: res.sequence || sequence.toUpperCase(),
          smiles: res.smiles,
          selfies: res.selfies,
          molecular_weight: mw,
          isoelectric_point: 0,
          hydrophobicity: 0,
          ace_inhibition: { score: 0, level: 'none' },
          antioxidant: { score: 0, level: 'none' },
          antimicrobial: { score: 0, level: 'none' },
          safety: { food_score: 0, is_allergen: false, is_toxic: false, digestibility: 'N/A' },
          taste: { bitterness: 0, umami: 0 },
          source: { food: undefined, database: undefined, references: [] },
          analysis_time: new Date().toISOString(),
        };
        setResult(tempResult);
        // 获取3D坐标并计算等电点
        fetchMolecule3D(res.smiles, (mw3D: number) => {
          if (mw3D > 0) {
            setResult(prev => prev ? { ...prev, molecular_weight: mw3D } : prev);
          }
          // pI 通过完整分析接口计算
          peptideStructureService.analyzePeptide(sequence.toUpperCase(), {
            n_terminal: nTerminal || undefined,
            c_terminal: cTerminal || undefined,
          }).then(analyzeRes => {
            setResult(prev => prev ? {
              ...prev,
              isoelectric_point: analyzeRes.isoelectric_point || prev.isoelectric_point,
              molecular_weight: analyzeRes.molecular_weight || prev.molecular_weight,
              hydrophobicity: analyzeRes.hydrophobicity || prev.hydrophobicity,
            } : prev);
          }).catch(() => {});
        });
      }
    } catch (e: any) {
      setError(e.message || t(`${PEPTIDE_I18N_PREFIX}error.convertFailed`));
    } finally {
      setLoading(false);
    }
  }, [sequence, nTerminal, cTerminal, fetchMolecule3D, t]);

  // 添加对比序列
  const addCompareSequence = useCallback(() => {
    const seq = compareInput.trim().toUpperCase();
    if (seq && seq.length >= 2 && !compareSequences.includes(seq)) {
      setCompareSequences(prev => [...prev, seq]);
      setCompareInput('');
    }
  }, [compareInput, compareSequences]);

  // 清空结果
  const handleClear = useCallback(() => {
    if (!window.confirm(t(`${PEPTIDE_I18N_PREFIX}confirm.clear`))) return;
    setSequence('');
    setNTerminal('');
    setCTerminal('');
    setResult(null);
    setError(null);
    setMolecule3D(null);
    setMolecule3DError(null);
    setLoading3D(false);
  }, [t]);

  const quickSequences = ['AC', 'VLGYT', 'LLPGTFVDNQKF', 'RPYPIP'];

  const tabs: { key: TabType; label: string; icon: any }[] = [
    { key: 'analyze', label: t(`${PEPTIDE_I18N_PREFIX}tab.analyze`), icon: Beaker },
    { key: 'deep', label: t(`${PEPTIDE_I18N_PREFIX}tab.deep`), icon: Bot },
    { key: 'batch', label: t(`${PEPTIDE_I18N_PREFIX}tab.batch`), icon: Layers },
    { key: 'optimize', label: t(`${PEPTIDE_I18N_PREFIX}tab.optimize`), icon: Target },
    { key: 'synergy', label: t(`${PEPTIDE_I18N_PREFIX}tab.synergy`), icon: Zap },
    { key: 'convert', label: t(`${PEPTIDE_I18N_PREFIX}tab.convert`), icon: ArrowRightLeft },
    { key: 'database', label: t(`${PEPTIDE_I18N_PREFIX}tab.database`), icon: Database },
    { key: 'compare', label: t(`${PEPTIDE_I18N_PREFIX}tab.compare`), icon: Compare },
    { key: 'history', label: t(`${PEPTIDE_I18N_PREFIX}tab.history`), icon: History },
    { key: 'advanced', label: t(`${PEPTIDE_I18N_PREFIX}tab.advanced`), icon: FlaskConical },
  ];

  return (
    <div className="space-y-[var(--space-apple-md)]">
      {/* Tab 导航 —— WAI-ARIA Tabs：roving tabindex + ←/→/Home/End 键盘巡航 */}
      <div
        ref={tablistRef}
        role="tablist"
        aria-label={t(`${PEPTIDE_I18N_PREFIX}tabNavLabel`)}
        onKeyDown={(e) => handleTablistKeyDown(e, tabs.map(tb => tb.key))}
        className="flex gap-1 bg-[var(--bg-tertiary)] p-1 rounded-[var(--radius-Apple-sm)] overflow-x-auto max-w-full"
      >
        {tabs.map(tab => {
          const Icon = tab.icon;
          const selected = activeTab === tab.key;
          return (
            <Button
              key={tab.key}
              size="sm"
              role="tab"
              data-tab-key={tab.key}
              id={`peptide-tab-${tab.key}`}
              aria-selected={selected}
              aria-controls={`peptide-panel-${tab.key}`}
              // roving tabindex：仅激活项可经 Tab 键进入，其余 -1，用方向键在 tablist 内巡航
              tabIndex={selected ? 0 : -1}
              variant="ghost"
              onClick={() => setActiveTab(tab.key)}
              className={`flex-none justify-center whitespace-nowrap ${selected ? 'bg-[var(--bg-secondary)] text-[var(--text-primary)] shadow-sm' : ''}`}
            >
              <Icon className="w-3.5 h-3.5 mr-1" />
              {tab.label}
            </Button>
          );
        })}
      </div>

      {/* 完整分析 */}
      {activeTab === 'analyze' && (
        <div role="tabpanel" id="peptide-panel-analyze" aria-labelledby="peptide-tab-analyze" className="space-y-[var(--space-apple-md)]">
          <Card className="p-[var(--space-apple-md)] space-y-[var(--space-apple-md)]">
            <div className="space-y-2">
              <label htmlFor="peptide-seq" className="text-xs text-[var(--text-secondary,#6B7280)] dark:text-[var(--text-secondary-dark,#9CA3AF)]">
                {t(`${PEPTIDE_I18N_PREFIX}label.sequence`)}
              </label>
              <Input
                id="peptide-seq"
                value={sequence}
                onChange={(e) => setSequence(e.target.value.toUpperCase())}
                placeholder={t(`${PEPTIDE_I18N_PREFIX}placeholder.exampleACDEFG`)}
                className="font-mono text-sm"
                maxLength={100}
                onKeyDown={(e) => { if (e.key === 'Enter' && !loading && sequence) handleAnalyze(); }}
              />
              <div className="flex gap-2 flex-wrap">
                <span className="text-xs text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}label.quickTest`)}:</span>
                {quickSequences.map((seq) => (
                  <button
                    key={seq}
                    onClick={() => setSequence(seq)}
                    className="px-3 py-1.5 min-h-[32px] text-xs bg-[var(--bg-tertiary)] rounded-[var(--radius-Apple-sm)] hover:bg-[var(--border-color)] dark:hover:bg-[var(--bg-secondary)] transition-colors"
                  >
                    {seq}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label htmlFor="n-terminal" className="text-xs text-[var(--text-secondary,#6B7280)] dark:text-[var(--text-secondary-dark,#9CA3AF)]">
                  {t(`${PEPTIDE_I18N_PREFIX}label.nTerminal`)}
                </label>
                <Input
                  id="n-terminal"
                  value={nTerminal}
                  onChange={(e) => setNTerminal(e.target.value.toUpperCase())}
                  placeholder={t(`${PEPTIDE_I18N_PREFIX}placeholder.nTerminal`)}
                  className="font-mono text-sm"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="c-terminal" className="text-xs text-[var(--text-secondary,#6B7280)] dark:text-[var(--text-secondary-dark,#9CA3AF)]">
                  {t(`${PEPTIDE_I18N_PREFIX}label.cTerminal`)}
                </label>
                <Input
                  id="c-terminal"
                  value={cTerminal}
                  onChange={(e) => setCTerminal(e.target.value.toUpperCase())}
                  placeholder={t(`${PEPTIDE_I18N_PREFIX}placeholder.cTerminal`)}
                  className="font-mono text-sm"
                />
              </div>
            </div>

            <div className="flex gap-2">
              <Button
                onClick={handleAnalyze}
                disabled={loading || !sequence}
                className="flex-1"
              >
                {loading ? (
                  <span className="flex items-center gap-2">
                    <span className="animate-spin w-3 h-3 border-2 border-current border-t-transparent rounded-[var(--radius-pill)]" />
                    {t(`${PEPTIDE_I18N_PREFIX}common.analyzing`)}
                  </span>
                ) : (
                  <>
                    <FlaskConical className="w-4 h-4 mr-1" />
                    {t(`${PEPTIDE_I18N_PREFIX}btn.fullAnalysis`)}
                  </>
                )}
              </Button>
              <Button variant="outline" onClick={handleClear} disabled={loading}>
                {t(`${PEPTIDE_I18N_PREFIX}btn.clear`)}
              </Button>
            </div>
          </Card>

          {error && (
            <div className="flex items-center gap-2 p-[var(--space-apple-sm)] bg-[var(--color-error-container)] border border-[var(--color-error-border)] dark:border-[var(--color-error)] rounded-[var(--radius-Apple-sm)]">
              <AlertCircle className="w-4 h-4 text-[var(--color-error-text)] flex-shrink-0" />
              <span className="text-sm text-[var(--color-error-text)] dark:text-[var(--color-error-text)]">{error}</span>
            </div>
          )}

          {result && (
            <div className="space-y-[var(--space-apple-md)]">
              {/* 报告导出工具条 */}
              <div className="flex items-center justify-between p-[var(--space-apple-sm)] bg-[var(--color-primary-container)] dark:bg-[var(--color-primary-container)]/20 border border-[var(--color-primary-border)] dark:border-[var(--color-primary)] rounded-[var(--radius-Apple-sm)]">
                <div className="text-xs text-[var(--color-primary-text)] dark:text-[var(--color-primary-text)] flex items-center gap-1.5">
                  <CheckCircle className="w-4 h-4" />
                  {t(`${PEPTIDE_I18N_PREFIX}analyze.exportBar`)}
                </div>
                <Button size="sm" variant="outline" className="text-xs h-7" onClick={handleExportReport}>
                  <Download className="w-3.5 h-3.5 mr-1" />{t(`${PEPTIDE_I18N_PREFIX}btn.exportReport`)}
                </Button>
              </div>
              {/* 基本信息 */}
              <Card className="p-[var(--space-apple-md)]">
                <h3 className="text-sm font-medium mb-[var(--space-apple-sm)] flex items-center gap-2">
                  <Dna className="w-4 h-4 text-primary" />
                  {t(`${PEPTIDE_I18N_PREFIX}section.basicInfo`)}
                </h3>
                <div className="space-y-[var(--space-apple-sm)]">
                  <div>
                    <div className="text-xs text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}label.sequence`)}</div>
                    <div className="font-mono text-2xl font-semibold tracking-wide break-all">{result.sequence}</div>
                  </div>
                  <div className="grid grid-cols-1 min-[480px]:grid-cols-3 gap-4">
                    <div>
                      <div className="text-xs text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}prop.molWeightDa`)}</div>
                      <div className="text-sm font-medium">{result.molecular_weight.toFixed(2)} Da</div>
                    </div>
                    <div>
                      <div className="text-xs text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}prop.isoelectricPoint`)}</div>
                      <div className="text-sm font-medium">{result.isoelectric_point.toFixed(2)}</div>
                    </div>
                    <div>
                      <div className="text-xs text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}prop.hydrophobicity`)}</div>
                      <div className="text-sm font-medium">{result.hydrophobicity.toFixed(4)}</div>
                    </div>
                  </div>
                </div>
                {result.smiles && (
                  <div className="mt-[var(--space-apple-sm)] pt-3 border-t border-[var(--border-color)]">
                    <div className="flex items-center justify-between mb-[var(--space-apple-sm)]">
                      <div className="text-xs text-[var(--text-muted,#9A9A9F)] flex items-center gap-1">
                        <Dna className="w-3 h-3" />
                        {t(`${PEPTIDE_I18N_PREFIX}section.molStructure`)}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => navigator.clipboard.writeText(result.smiles!)}
                          className="flex items-center gap-1 px-2 py-1 min-h-[32px] text-xs bg-[var(--bg-tertiary)] hover:bg-[var(--border-color)] dark:hover:bg-[var(--bg-secondary)] rounded transition-colors"
                          title={t(`${PEPTIDE_I18N_PREFIX}btn.copySmiles`)}
                        >
                          <Copy className="w-3 h-3" />
                          {t(`${PEPTIDE_I18N_PREFIX}btn.copySmiles`)}
                        </button>
                      </div>
                    </div>

                    {/* 分子结构可视化区域 */}
                    {result && (
                      <>
                        {/* 2D化学结构图 */}
                        <div className="mb-[var(--space-apple-sm)]">
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-sm font-medium text-[var(--text-secondary,#374151)] dark:text-[var(--text-secondary-dark,#E5E7EB)] flex items-center gap-1.5">
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-[var(--color-secondary-text)]"><circle cx="12" cy="12" r="10"/><path d="M12 2 L12 22 M2 12 L22 12"/></svg>
                              {t(`${PEPTIDE_I18N_PREFIX}section.struct2d`)}
                            </span>
                            <span className="text-xs text-[var(--text-muted,#9A9A9F)] font-mono">{t(`${PEPTIDE_I18N_PREFIX}analyze.chars`, { n: result.smiles?.length || 0 })}</span>
                          </div>
                          <div className="p-[var(--space-apple-sm)] bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)] flex items-center justify-center min-h-[200px]">
                            <img
                              src={`/api/v1/peptide-structure/smiles-to-image?smiles=${encodeURIComponent(result.smiles)}`}
                              alt={t(`${PEPTIDE_I18N_PREFIX}section.struct2d`)}
                              className="max-w-full max-h-[220px] object-contain rounded"
                              onError={(e) => {
                                (e.target as HTMLImageElement).style.display = 'none';
                                (e.target as HTMLImageElement).nextElementSibling?.classList.remove('hidden');
                              }}
                            />
                            <div className="hidden text-center text-[var(--text-muted,#9A9A9F)]">
                              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="mx-auto mb-2 opacity-30"><circle cx="12" cy="12" r="10"/><path d="M12 2 L12 22 M2 12 L22 12"/></svg>
                              <p className="text-xs">{t(`${PEPTIDE_I18N_PREFIX}error.structImgFailed`)}</p>
                            </div>
                          </div>
                        </div>

                        {/* 3D分子查看器 */}
                        {molecule3D ? (
                          <div className="mb-[var(--space-apple-sm)]">
                            <div className="flex items-center justify-between mb-2">
                              <span className="text-sm font-medium text-[var(--text-secondary,#374151)] dark:text-[var(--text-secondary-dark,#E5E7EB)] flex items-center gap-1.5">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-[var(--color-success-text)]"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>
                                {t(`${PEPTIDE_I18N_PREFIX}section.struct3d`)}
                              </span>
                              <select
                                value={renderingMode}
                                onChange={(e) => setRenderingMode(e.target.value as 'ball-stick'|'space-filling'|'tube')}
                                aria-label={t(`${PEPTIDE_I18N_PREFIX}section.renderMode`)}
                                className="text-xs bg-[var(--bg-tertiary)] border border-[var(--border-color)] rounded px-2 py-1 text-[var(--text-secondary)]"
                              >
                                <option value="ball-stick">{t(`${PEPTIDE_I18N_PREFIX}renderMode.ballStick`)}</option>
                                <option value="space-filling">{t(`${PEPTIDE_I18N_PREFIX}renderMode.spaceFilling`)}</option>
                                <option value="tube">{t(`${PEPTIDE_I18N_PREFIX}renderMode.tube`)}</option>
                              </select>
                            </div>
                            <div className="relative">
                              <MoleculeViewer3D
                                atoms={molecule3D.atoms}
                                bonds={molecule3D.bonds}
                                renderingMode={renderingMode}
                                sequence={result?.sequence}
                              />
                              {/* 重新分析时保留查看器（避免卸载重建 WebGL 上下文），仅叠加更新遮罩 */}
                              {loading3D && (
                                <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 rounded-[var(--radius-Apple-md)] bg-black/40">
                                  <span className="flex items-center gap-2 px-3 py-1.5 rounded-[var(--radius-pill)] bg-black/70 text-xs text-white">
                                    <span className="animate-spin w-3 h-3 border-2 border-white/70 border-t-transparent rounded-[var(--radius-pill)]" />
                                    {t(`${PEPTIDE_I18N_PREFIX}loading.generating3d`)}
                                  </span>
                                  <Button variant="outline" size="sm" onClick={cancel3D} className="bg-transparent border-white/60 text-white hover:bg-white/10 hover:text-white">
                                    {t(`${PEPTIDE_I18N_PREFIX}btn.cancel`)}
                                  </Button>
                                </div>
                              )}
                            </div>
                            <div className="mt-2 flex items-center gap-[var(--space-apple-sm)] text-xs text-[var(--text-muted,#9A9A9F)]">
                              <span className="flex items-center gap-1"><Dna className="w-3 h-3" />{t(`${PEPTIDE_I18N_PREFIX}mol3d.dragRotate`)}</span>
                              <span className="flex items-center gap-1"><ZoomIn className="w-3 h-3" />{t(`${PEPTIDE_I18N_PREFIX}mol3d.scrollZoom`)}</span>
                              <span className="flex items-center gap-1"><Expand className="w-3 h-3" />{t(`${PEPTIDE_I18N_PREFIX}mol3d.rightPan`)}</span>
                              <span className="ml-auto font-mono text-[var(--color-success-text)] dark:text-[var(--color-success-text)]">{t(`${PEPTIDE_I18N_PREFIX}mol3d.stats`, { atoms: molecule3D.atom_count, bonds: molecule3D.bond_count, mw: molecule3D.molecular_weight })}</span>
                            </div>
                          </div>
                        ) : loading3D ? (
                          <div className="mb-[var(--space-apple-sm)] p-8 bg-[var(--bg-secondary)] rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)] flex flex-col items-center justify-center gap-2">
                            <div className="text-center text-[var(--text-muted,#9A9A9F)]">
                              <div className="animate-spin w-5 h-5 border-2 border-[var(--color-success)] border-t-transparent rounded-[var(--radius-pill)] mx-auto mb-2"></div>
                              <p className="text-xs">{t(`${PEPTIDE_I18N_PREFIX}loading.generating3d`)}</p>
                            </div>
                            <Button variant="outline" size="sm" onClick={cancel3D}>
                              {t(`${PEPTIDE_I18N_PREFIX}btn.cancel`)}
                            </Button>
                          </div>
                        ) : molecule3DError ? (
                          <div className="mb-[var(--space-apple-sm)] p-[var(--space-apple-sm)] bg-[var(--color-error-container)] border border-[var(--color-error-border)] dark:border-[var(--color-error)] rounded-[var(--radius-Apple-sm)] text-xs text-[var(--color-error-text)] dark:text-[var(--color-error-text)] flex items-center gap-2">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{t(`${PEPTIDE_I18N_PREFIX}error.struct3dFailed`, { error: molecule3DError })}</span>
                          </div>
                        ) : null}
                      </>
                    )}

                    {/* SMILES文本 */}
                    <div className="p-[var(--space-apple-sm)] bg-gradient-to-r from-neutral-50 to-neutral-100 dark:from-neutral-900 dark:to-neutral-800 rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)]">
                      <div className="text-xs text-[var(--text-muted,#9A9A9F)] mb-1">{t(`${PEPTIDE_I18N_PREFIX}section.smiles`)}</div>
                      <div className="font-mono text-xs break-all text-[var(--text-secondary,#6B7280)] dark:text-[var(--text-secondary-dark,#9CA3AF)] leading-relaxed">
                        {result.smiles}
                      </div>
                    </div>

                    <div className="mt-2 flex items-center gap-2 text-xs text-[var(--text-muted,#9A9A9F)]">
                      <ShieldCheck className="w-3 h-3" />
                      <span>{t(`${PEPTIDE_I18N_PREFIX}mol3d.rdkitNote`)}</span>
                    </div>
                  </div>
                )}
              </Card>

              {/* 可视化图表 */}
              <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-4">
                <Card className="p-[var(--space-apple-md)]" role="img" aria-label={`${t(`${PEPTIDE_I18N_PREFIX}section.radarChart`)}：${activityAriaText(t, result)}`}>
                  <h3 className="text-sm font-medium mb-[var(--space-apple-sm)] flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-primary" />
                    {t(`${PEPTIDE_I18N_PREFIX}section.radarChart`)}
                  </h3>
                  <RadarChart data={result} />
                </Card>
                <Card className="p-[var(--space-apple-md)]" role="img" aria-label={`${t(`${PEPTIDE_I18N_PREFIX}section.barChart`)}：${activityAriaText(t, result)}`}>
                  <h3 className="text-sm font-medium mb-[var(--space-apple-sm)] flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-primary" />
                    {t(`${PEPTIDE_I18N_PREFIX}section.barChart`)}
                  </h3>
                  <BarChart data={result} />
                </Card>
              </div>

              {/* 活性预测：与雷达/柱状/热力图共用 buildActivityDims，等级图例只在此展示一次 */}
              <Card className="p-[var(--space-apple-md)]">
                <h3 className="text-sm font-medium mb-[var(--space-apple-sm)] flex items-center gap-2">
                  <Activity className="w-4 h-4 text-primary" />
                  {t(`${PEPTIDE_I18N_PREFIX}section.activityPrediction`)}
                </h3>
                <ActivityPredictionPanel data={result} />
              </Card>

              {/* 真实 ML 模型（与 QSAR 规则分并列） */}
              <Card className="p-[var(--space-apple-md)]">
                <h3 className="text-sm font-medium mb-[var(--space-apple-sm)] flex items-center gap-2">
                  <Zap className="w-4 h-4 text-primary" />
                  {t(`${PEPTIDE_I18N_PREFIX}ml.title`)}
                  <span className="text-xs font-normal text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}ml.subtitle`)}</span>
                </h3>
                {result.ml_model ? (
                  <div className="space-y-2">
                    {/* 可信度门禁：模型无判别力时必须显式降级提示，避免误导 */}
                    {result.ml_model.is_trustworthy === false && (
                      <div className="flex items-start gap-2 p-2 rounded bg-[var(--color-error-container)] dark:bg-[var(--color-error-container)]/30 text-[var(--color-error-text)] dark:text-[var(--color-error-text)] text-xs">
                        <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                        <div>
                          <strong>{t(`${PEPTIDE_I18N_PREFIX}ml.untrustworthyTitle`)}</strong>：{result.ml_model.trust_note || t(`${PEPTIDE_I18N_PREFIX}ml.untrustworthyDefault`)}
                          <div className="mt-0.5 opacity-80">
                            {t(`${PEPTIDE_I18N_PREFIX}ml.trustFallback`, { qsar: result.ace_inhibition ? (result.ace_inhibition.score * 100).toFixed(1) + '%' : '-' })}
                          </div>
                        </div>
                      </div>
                    )}
                    {/* Step C-2 泛化测试：序列级 5 折防泄漏数字（主显示）+ 长肽 LOO 警示 */}
                    {result.ml_model.is_trustworthy === true && (result.ml_model.gen_five_fold_balanced != null || result.ml_model.gen_loo_long_recall != null) && (
                      <div className="p-2 rounded bg-info-50 dark:bg-info-950/30 text-info-700 dark:text-info-600 text-xs space-y-1">
                        <div className="flex items-start gap-2">
                          <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                          <div>
                            <strong>{t(`${PEPTIDE_I18N_PREFIX}ml.generalizationTitle`)}</strong>
                            {result.ml_model.gen_five_fold_balanced != null && (
                              <>
                                {' · '}{t(`${PEPTIDE_I18N_PREFIX}ml.fiveFoldF1`)}
                                <span className="font-mono font-semibold">
                                  {result.ml_model.gen_five_fold_f1 != null ? (result.ml_model.gen_five_fold_f1 * 100).toFixed(1) + '%' : '-'}
                                </span>
                                {' / '}{t(`${PEPTIDE_I18N_PREFIX}ml.balancedAcc`)}{' '}
                                <span className="font-mono font-semibold">{(result.ml_model.gen_five_fold_balanced * 100).toFixed(1)}%</span>
                              </>
                            )}
                          </div>
                        </div>
                        {result.ml_model.gen_loo_long_recall != null && (
                          <div className="pl-5">
                            {t(`${PEPTIDE_I18N_PREFIX}ml.longPepRecall`, { recall: (result.ml_model.gen_loo_long_recall * 100).toFixed(0) })}
                            {result.ml_model.short_peptide_bias ? ` — ${result.ml_model.short_peptide_bias}` : ''}
                          </div>
                        )}
                      </div>
                    )}
                    {/* 本条序列 ML 分：升级为 hero，与模型级恒定指标分层 */}
                    <div className="flex flex-wrap items-baseline gap-x-6 gap-y-3">
                      <div className="flex items-baseline gap-3 p-[var(--space-apple-sm)] bg-primary/5 rounded-[var(--radius-Apple-sm)]">
                        <span className="text-3xl font-bold text-[var(--text-primary)] tabular-nums">{result.ml_model.ace_score != null ? (result.ml_model.ace_score * 100).toFixed(1) + '%' : '-'}</span>
                        <span className="text-sm text-[var(--text-secondary,#6B7280)] dark:text-[var(--text-secondary-dark,#9CA3AF)]">{t(`${PEPTIDE_I18N_PREFIX}ml.sequenceScore`)}</span>
                      </div>
                      <div className="flex items-baseline gap-2">
                        <span className="text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                          {result.ace_inhibition ? (result.ace_inhibition.score * 100).toFixed(1) + '%' : '-'}
                        </span>
                        <span className="text-xs text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}ml.qsarCompare`)}</span>
                      </div>
                      {/* 模型对当前序列的判定：忠实展示后端原值，缺省/null 省略，绝不前端阈值反推 */}
                      {result.ml_model.is_predicted_active != null && (
                        <span className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-[var(--radius-pill)] text-xs font-medium ${
                          result.ml_model.is_predicted_active
                            ? 'bg-[var(--color-success-container)] dark:bg-[var(--color-success-container)]/30 text-[var(--color-success-text)] dark:text-[var(--color-success-text)]'
                            : 'bg-[var(--bg-tertiary)]/60 text-[var(--text-secondary,#6B7280)] dark:text-[var(--text-secondary-dark,#9CA3AF)]'
                        }`}>
                          {result.ml_model.is_predicted_active ? <CheckCircle className="w-3.5 h-3.5" /> : <MinusCircle className="w-3.5 h-3.5" />}
                          {result.ml_model.is_predicted_active ? t(`${PEPTIDE_I18N_PREFIX}ml.predictedActive`) : t(`${PEPTIDE_I18N_PREFIX}ml.predictedInactive`)}
                        </span>
                      )}
                      {result.ml_model.decision_threshold != null && (
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-sm font-semibold text-[var(--text-primary)] tabular-nums">{result.ml_model.decision_threshold}</span>
                          <span className="text-xs text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}ml.decisionThreshold`)}</span>
                        </div>
                      )}
                    </div>
                    {/* 模型级恒定指标 + 方法透明度：整体折叠，避免与逐条序列分争抢视觉权重 */}
                    <details className="rounded-[var(--radius-Apple-sm)] border border-[var(--border-color)] bg-[var(--bg-tertiary)]/40">
                      <summary className="cursor-pointer text-xs text-primary px-2 py-1.5 select-none">
                        {t(`${PEPTIDE_I18N_PREFIX}ml.metricsToggle`)}
                      </summary>
                      <div className="space-y-2 p-2 pt-0">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-[var(--space-apple-sm)]">
                          <div className="p-2 bg-[var(--bg-tertiary)]/50 rounded">
                            <div className="text-lg font-bold text-[var(--text-primary)]">
                              {result.ml_model.validation_f1 != null ? (result.ml_model.validation_f1 * 100).toFixed(1) + '%' : '-'}
                            </div>
                            <div className="text-xs text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}ml.valF1`)}</div>
                          </div>
                          <div className="p-2 bg-[var(--bg-tertiary)]/50 rounded">
                            <div className="text-lg font-bold">
                              {result.ml_model.validation_balanced_accuracy != null ? (result.ml_model.validation_balanced_accuracy * 100).toFixed(1) + '%' : '-'}
                            </div>
                            <div className="text-xs text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}ml.valBalancedAcc`)}</div>
                          </div>
                          <div className="p-2 bg-[var(--bg-tertiary)]/50 rounded">
                            <div className="text-lg font-bold text-[var(--text-muted,#9A9A9F)]">
                              {result.ml_model.validation_accuracy != null ? (result.ml_model.validation_accuracy * 100).toFixed(1) + '%' : '-'}
                            </div>
                            <div className="text-xs text-[var(--text-muted,#9A9A9F)]">
                              {t(`${PEPTIDE_I18N_PREFIX}ml.valAcc`)} <span className="text-[var(--text-muted,#9A9A9F)] opacity-70">{t(`${PEPTIDE_I18N_PREFIX}ml.baseline`, { baseline: result.ml_model.validation_majority_baseline != null ? (result.ml_model.validation_majority_baseline * 100).toFixed(0) + '%' : '-' })}</span>
                            </div>
                          </div>
                          <div className="p-2 bg-[var(--bg-tertiary)]/50 rounded">
                            <div className="text-lg font-bold">
                              {result.ml_model.validation_precision != null ? (result.ml_model.validation_precision * 100).toFixed(1) + '%' : '-'}
                            </div>
                            <div className="text-xs text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}ml.valPrecision`)}</div>
                          </div>
                        </div>
                        <div className="text-xs text-[var(--text-muted,#9A9A9F)] bg-[var(--bg-tertiary)]/50 rounded p-1.5 leading-relaxed">
                          {t(`${PEPTIDE_I18N_PREFIX}ml.metricsNote`)}
                        </div>
                        <div className="text-xs text-[var(--text-muted,#9A9A9F)]">
                          {t(`${PEPTIDE_I18N_PREFIX}ml.composition`, {
                            name: result.ml_model.name, libSize: result.ml_model.library_size,
                            real: Math.max(result.ml_model.library_real_count - (result.ml_model.library_pubmed_count || 0), 0),
                            pubmed: result.ml_model.library_pubmed_count || 0, synth: result.ml_model.library_synth_count,
                            train: result.ml_model.training_samples, trainReal: result.ml_model.train_real_count, trainSynth: result.ml_model.train_synth_count,
                            val: result.ml_model.validation_samples != null ? ` · ${t(`${PEPTIDE_I18N_PREFIX}ml.validationN`, { n: result.ml_model.validation_samples })}` : '',
                            training: result.ml_model.trained_on_real_only != null ? ` · ${result.ml_model.trained_on_real_only ? t(`${PEPTIDE_I18N_PREFIX}ml.realOnly`) : t(`${PEPTIDE_I18N_PREFIX}ml.mixedTraining`)}` : '',
                          })}
                        </div>
                        {/* 数据来源构成条（诚实标注三路：真实文献 / PubMed 审计 / 程序合成） */}
                        {result.ml_model.library_size > 0 && (() => {
                          const pubmed = result.ml_model.library_pubmed_count || 0;
                          const synth = result.ml_model.library_synth_count || 0;
                          const realLit = Math.max(result.ml_model.library_real_count - pubmed, 0);
                          const total = Math.max(result.ml_model.library_size, 1);
                          return (
                            <div className="space-y-1">
                              <div className="flex items-center gap-2 text-xs">
                                <span className="text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}ml.compositionBarTitle`)}</span>
                                <span className="font-mono">
                                  {t(`${PEPTIDE_I18N_PREFIX}ml.compositionBar`, {
                                    real: realLit, realPct: Math.round(realLit / total * 100),
                                    pubmed, pubmedPct: Math.round(pubmed / total * 100),
                                    synth, synthPct: Math.round(synth / total * 100),
                                  })}
                                </span>
                              </div>
                              <div className="h-1.5 w-full bg-[var(--border-color)] dark:bg-[var(--bg-secondary)] rounded overflow-hidden flex">
                                <div className="h-full bg-primary" style={{ width: `${Math.round(realLit / total * 100)}%` }} />
                                <div className="h-full bg-[var(--color-success-container)]" style={{ width: `${Math.round(pubmed / total * 100)}%` }} />
                                <div className="h-full bg-[var(--color-warning)]" style={{ width: `${Math.round(synth / total * 100)}%` }} />
                              </div>
                              <div className="text-xs text-[var(--text-muted,#9A9A9F)]">
                                <span className="text-primary">■</span> {t(`${PEPTIDE_I18N_PREFIX}ml.legendRealLit`)}{' '}
                                <span className="text-[var(--color-success-text)]">■</span> {t(`${PEPTIDE_I18N_PREFIX}ml.legendPubmed`)}{' '}
                                <span className="text-[var(--color-warning-text)]">■</span> {t(`${PEPTIDE_I18N_PREFIX}ml.legendSynth`)}
                              </div>
                            </div>
                          );
                        })()}
                        {/* 诚实指标说明：不平衡数据集下 accuracy 具欺骗性 */}
                        {result.ml_model.validation_f1 != null && (
                          <div className="text-xs text-[var(--text-muted,#9A9A9F)] leading-relaxed">
                            {t(`${PEPTIDE_I18N_PREFIX}ml.metricsInterpretation`, {
                              acc: result.ml_model.validation_accuracy != null ? (result.ml_model.validation_accuracy * 100).toFixed(1) + '%' : '-',
                              baseline: result.ml_model.validation_majority_baseline != null ? (result.ml_model.validation_majority_baseline * 100).toFixed(1) + '%' : '-',
                              recall: result.ml_model.validation_recall != null ? (result.ml_model.validation_recall * 100).toFixed(1) + '%' : '-',
                              f1: result.ml_model.validation_f1 != null ? (result.ml_model.validation_f1 * 100).toFixed(1) + '%' : '-',
                              balanced: result.ml_model.validation_balanced_accuracy != null ? (result.ml_model.validation_balanced_accuracy * 100).toFixed(1) + '%' : '-',
                            })}
                            {result.ml_model.metrics_note ? <div className="mt-1 text-xs opacity-80">{result.ml_model.metrics_note}</div> : null}
                          </div>
                        )}
                        {/* 动态运行状态：按当前 method 显示，避免静态枚举说明误导 */}
                        <div className={`flex items-center gap-2 text-xs px-2 py-1.5 rounded ${
                          result.ml_model.method === 'ml'
                            ? 'bg-[var(--color-success-container)] dark:bg-[var(--color-success-container)]/30 text-[var(--color-success-text)] dark:text-[var(--color-success-text)]'
                            : 'bg-[var(--color-warning-container)] dark:bg-[var(--color-warning-container)]/30 text-[var(--color-warning-text)] dark:text-[var(--color-warning-text)]'
                        }`}>
                          <span className={`w-2 h-2 rounded-[var(--radius-pill)] ${result.ml_model.method === 'ml' ? 'bg-[var(--color-success-container)]' : 'bg-[var(--color-warning-container)]'}`} />
                          {result.ml_model.method === 'ml'
                            ? t(`${PEPTIDE_I18N_PREFIX}ml.methodMl`)
                            : result.ml_model.method === 'fallback_rule'
                            ? t(`${PEPTIDE_I18N_PREFIX}ml.methodFallback`)
                            : t(`${PEPTIDE_I18N_PREFIX}ml.methodUnavailable`)}
                        </div>
                      </div>
                    </details>
                  </div>
                ) : (
                  <p className="text-xs text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}ml.unavailable`)}</p>
                )}
              </Card>

              {/* 安全性评估 */}
              <Card className="p-[var(--space-apple-md)]">
                <h3 className="text-sm font-medium mb-[var(--space-apple-sm)] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-primary" />
                  {t(`${PEPTIDE_I18N_PREFIX}section.safetyAssessment`)}
                </h3>
                <div className="grid grid-cols-1 min-[480px]:grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="text-center p-[var(--space-apple-sm)] bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)]">
                    <div className="text-2xl font-bold text-[var(--text-primary)]">{result.safety.food_score.toFixed(0)}</div>
                    <div className="text-xs text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}safety.foodScore`)}</div>
                  </div>
                  <div className="text-center p-[var(--space-apple-sm)] bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)]">
                    <div className={`inline-flex items-center px-2 py-0.5 rounded-[var(--radius-pill)] text-sm font-semibold ${result.safety.is_allergen ? 'text-[var(--color-error-text)]' : 'text-[var(--color-success-text)]'}`}>
                      {result.safety.is_allergen ? t(`${PEPTIDE_I18N_PREFIX}common.yes`) : t(`${PEPTIDE_I18N_PREFIX}common.no`)}
                    </div>
                    <div className="text-xs text-[var(--text-muted,#9A9A9F)] mt-1">{t(`${PEPTIDE_I18N_PREFIX}col.allergen`)}</div>
                    {/* 过敏来源 / 证据：后端返回才显示，缺省不编造 */}
                    {result.safety.allergen_source ? (
                      <div className="text-xs text-[var(--text-muted,#9A9A9F)] mt-0.5">{t(`${PEPTIDE_I18N_PREFIX}label.source`)}：{result.safety.allergen_source}</div>
                    ) : null}
                    {result.safety.allergen_evidence ? (
                      <div className="text-xs text-[var(--text-muted,#9A9A9F)] mt-0.5 opacity-80 leading-relaxed">{t(`${PEPTIDE_I18N_PREFIX}label.evidence`)}：{result.safety.allergen_evidence}</div>
                    ) : null}
                  </div>
                  <div className="text-center p-[var(--space-apple-sm)] bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)]">
                    <div className={`inline-flex items-center px-2 py-0.5 rounded-[var(--radius-pill)] text-sm font-semibold ${result.safety.is_toxic ? 'text-[var(--color-error-text)]' : 'text-[var(--color-success-text)]'}`}>
                      {result.safety.is_toxic ? t(`${PEPTIDE_I18N_PREFIX}common.yes`) : t(`${PEPTIDE_I18N_PREFIX}common.no`)}
                    </div>
                    <div className="text-xs text-[var(--text-muted,#9A9A9F)] mt-1">{t(`${PEPTIDE_I18N_PREFIX}col.toxicity`)}</div>
                    {/* 毒性来源 / 证据：后端返回才显示，缺省不编造 */}
                    {result.safety.toxic_source ? (
                      <div className="text-xs text-[var(--text-muted,#9A9A9F)] mt-0.5">{t(`${PEPTIDE_I18N_PREFIX}label.source`)}：{result.safety.toxic_source}</div>
                    ) : null}
                    {result.safety.toxic_evidence ? (
                      <div className="text-xs text-[var(--text-muted,#9A9A9F)] mt-0.5 opacity-80 leading-relaxed">{t(`${PEPTIDE_I18N_PREFIX}label.evidence`)}：{result.safety.toxic_evidence}</div>
                    ) : null}
                  </div>
                  <div className="text-center p-[var(--space-apple-sm)] bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)]">
                    <div className="text-2xl font-bold text-[var(--text-primary)]">{digestLabel(t, result.safety.digestibility)}</div>
                    <div className="text-xs text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.digestibility`)}</div>
                    {/* 消化性理由：后端返回才显示，缺省不编造 */}
                    {result.safety.digestibility_reason ? (
                      <div className="text-xs text-[var(--text-muted,#9A9A9F)] mt-0.5 opacity-80 leading-relaxed">{result.safety.digestibility_reason}</div>
                    ) : null}
                  </div>
                  {/* 综合风险等级（新增）：风险语义配色——高=红/中=黄/低=绿，未知=灰；忠实展示后端档位，不自造 */}
                  {result.safety.overall_risk ? (
                    <div className="text-center p-[var(--space-apple-sm)] bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)]">
                      <div className="text-2xl font-bold" style={{ color: riskColor(result.safety.overall_risk) }}>
                        {riskLabel(t, result.safety.overall_risk)}
                      </div>
                      <div className="text-xs text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}safety.overallRisk`)}</div>
                    </div>
                  ) : null}
                  {/* 胃蛋白酶抗性（新增）：后端布尔，有=有抗性/无=无抗性，缺省省略整格 */}
                  {safetyResistText(t, result.safety.peptic_resistance) != null ? (
                    <div className="text-center p-[var(--space-apple-sm)] bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)]">
                      <div className="text-2xl font-bold text-[var(--text-primary)]">{safetyResistText(t, result.safety.peptic_resistance)}</div>
                      <div className="text-xs text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}safety.pepticResist`)}</div>
                    </div>
                  ) : null}
                  {/* 蛋白水解抗性（新增）：后端布尔，有=有抗性/无=无抗性，缺省省略整格 */}
                  {safetyResistText(t, result.safety.proteolytic_resistance) != null ? (
                    <div className="text-center p-[var(--space-apple-sm)] bg-[var(--bg-tertiary)]/50 rounded-[var(--radius-Apple-sm)]">
                      <div className="text-2xl font-bold text-[var(--text-primary)]">{safetyResistText(t, result.safety.proteolytic_resistance)}</div>
                      <div className="text-xs text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}safety.proteolyticResist`)}</div>
                    </div>
                  ) : null}
                </div>
              </Card>

              {/* 风味预测 */}
              <Card className="p-[var(--space-apple-md)]">
                <h3 className="text-sm font-medium mb-[var(--space-apple-sm)] flex items-center gap-2">
                  <Utensils className="w-4 h-4 text-primary" />
                  {t(`${PEPTIDE_I18N_PREFIX}section.flavorPrediction`)}
                </h3>
                <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <div className="flex justify-between text-xs">
                      <span className="text-[var(--text-secondary,#6B7280)] dark:text-[var(--text-secondary-dark,#9CA3AF)]">{t(`${PEPTIDE_I18N_PREFIX}flavor.bitter`)}</span>
                      <span className="font-medium">{(result.taste.bitterness * 100).toFixed(1)}%</span>
                    </div>
                    <div className="w-full bg-[var(--border-color)] dark:bg-[var(--bg-secondary)] rounded-[var(--radius-pill)] h-2">
                      <div
                        className="h-2 rounded-[var(--radius-pill)] transition-all duration-500"
                        style={{ width: `${result.taste.bitterness * 100}%`, backgroundColor: 'var(--color-warning-500)' }}
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="flex justify-between text-xs">
                      <span className="text-[var(--text-secondary,#6B7280)] dark:text-[var(--text-secondary-dark,#9CA3AF)]">{t(`${PEPTIDE_I18N_PREFIX}flavor.umami`)}</span>
                      <span className="font-medium">{(result.taste.umami * 100).toFixed(1)}%</span>
                    </div>
                    <div className="w-full bg-[var(--border-color)] dark:bg-[var(--bg-secondary)] rounded-[var(--radius-pill)] h-2">
                      <div
                        className="h-2 rounded-[var(--radius-pill)] transition-all duration-500"
                        style={{ width: `${result.taste.umami * 100}%`, backgroundColor: 'var(--color-success-500)' }}
                      />
                    </div>
                  </div>
                </div>
                <p className="text-[11px] text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}flavor.barNote`)}</p>
              </Card>

              {/* 来源与证据 */}
              {(result.source?.food || result.source?.database || (result.source?.references?.length ?? 0) > 0 || (result.safety?.warnings?.length ?? 0) > 0) && (
                <Card className="p-[var(--space-apple-md)]">
                  <h3 className="text-sm font-medium mb-[var(--space-apple-sm)] flex items-center gap-2">
                    <Database className="w-4 h-4 text-primary" />
                    {t(`${PEPTIDE_I18N_PREFIX}section.sourceEvidence`)}
                  </h3>
                  <div className="space-y-2 text-xs">
                    {result.source?.food && (
                      <div className="flex justify-between">
                        <span className="text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}col.foodSource`)}</span>
                        <span className="font-medium">{result.source.food}</span>
                      </div>
                    )}
                    {result.source?.database && (
                      <div className="flex justify-between">
                        <span className="text-[var(--text-muted,#9A9A9F)]">{t(`${PEPTIDE_I18N_PREFIX}report.database`)}</span>
                        <span className="font-medium">{result.source.database}</span>
                      </div>
                    )}
                    {result.source?.references && result.source.references.length > 0 && (
                      <div>
                        <div className="text-[var(--text-muted,#9A9A9F)] mb-1">{t(`${PEPTIDE_I18N_PREFIX}report.references`)}</div>
                        <ul className="list-disc list-inside space-y-0.5">
                          {result.source.references.map((ref: string, i: number) => {
                            const isOnline = ref.includes('PubMed') || ref.includes('PMID');
                            const pmidMatch = ref.match(/PMID:(\d+)/);
                            return (
                              <li key={i} className={`text-xs ${isOnline ? 'text-[var(--color-success-text)] dark:text-[var(--color-success-text)]' : 'text-[var(--text-secondary,#6B7280)]'}`}>
                                {isOnline && pmidMatch ? (
                                  <a href={`https://www.ncbi.nlm.nih.gov/pubmed/${pmidMatch[1]}/`} target="_blank" rel="noopener noreferrer" className="underline decoration-dotted">
                                    {ref}
                                  </a>
                                ) : (
                                  ref
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}
                    {result.safety?.warnings && result.safety.warnings.length > 0 && (
                      <div>
                        <div className="text-[var(--color-warning-text)] dark:text-[var(--color-warning-text)] mb-1 flex items-center gap-1">
                          <AlertCircle className="w-3 h-3" />{t(`${PEPTIDE_I18N_PREFIX}safety.warnings`)}
                        </div>
                        <ul className="list-disc list-inside space-y-0.5">
                          {result.safety.warnings.map((w: string, i: number) => (
                            <li key={i} className="text-[var(--text-secondary,#6B7280)]">{w}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                  <div className="mt-[var(--space-apple-sm)] pt-3 border-t border-[var(--border-color)] flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs text-[var(--text-muted,#9A9A9F)]">
                      {t(`${PEPTIDE_I18N_PREFIX}source.dataSource`, { db: result.source?.database || 'DFBP', seq: result.sequence })}
                    </span>
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="ghost" className="text-xs text-[var(--color-primary)]" onClick={handleLiveLiterature} disabled={liveRefLoading}>
                        <Zap className="w-3 h-3 mr-1" />{liveRefLoading ? t(`${PEPTIDE_I18N_PREFIX}realSource.searching`) : t(`${PEPTIDE_I18N_PREFIX}source.liveSearch`)}
                      </Button>
                      <Button size="sm" variant="ghost" className="text-xs text-[var(--color-primary)]" onClick={() => handleGoDatabase(result.sequence)}>
                        <Database className="w-3 h-3 mr-1" />{t(`${PEPTIDE_I18N_PREFIX}source.viewInDb`)}
                      </Button>
                    </div>
                  </div>
                  {liveRefs && (
                    <div className="mt-2 pt-2 border-t border-[var(--border-color)] space-y-1">
                      <div className="text-xs text-[var(--text-muted,#9A9A9F)] mb-1 flex items-center gap-1">
                        <Zap className="w-3 h-3" />{t(`${PEPTIDE_I18N_PREFIX}realSource.query`)}：{result.sequence} AND ACE inhibitory peptide
                      </div>
                      {!liveRefs.reachable ? (
                        <p className="text-xs text-[var(--text-muted,#9A9A9F)]">{liveRefs.note}</p>
                      ) : liveRefs.references.length === 0 ? (
                        <p className="text-xs text-[var(--text-muted,#9A9A9F)]">
                          {t(`${PEPTIDE_I18N_PREFIX}realSource.reachableNoMatch`)}{liveRefs.note ? ` ${liveRefs.note}` : ''}
                        </p>
                      ) : (
                        <>
                          <ul className="list-disc list-inside space-y-0.5">
                            {liveRefs.references.map((r: any, i: number) => (
                              <li key={i} className="text-xs text-[var(--color-success-text)] dark:text-[var(--color-success-text)]">
                                <a
                                  href={`https://www.ncbi.nlm.nih.gov/pubmed/${r.pmid}/`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="underline decoration-dotted"
                                >
                                  {r.title || t(`${PEPTIDE_I18N_PREFIX}source.noTitle`)} — PMID {r.pmid}
                                </a>
                                <span className="text-[var(--text-muted,#9A9A9F)]"> · {r.journal || '-'} · {r.pubdate || ''}{r.doi ? ` · DOI: ${r.doi}` : ''}</span>
                              </li>
                            ))}
                          </ul>
                          {liveRefs.note && <p className="text-xs text-[var(--text-muted,#9A9A9F)] pt-1">{liveRefs.note}</p>}
                        </>
                      )}
                    </div>
                  )}
                </Card>
              )}

              <div className="text-xs text-[var(--text-muted,#9A9A9F)] text-right">
                {t(`${PEPTIDE_I18N_PREFIX}source.analysisTime`)}: {new Date(result.analysis_time).toLocaleString()}
              </div>
            </div>
          )}

          {!result && !error && (
            <div className="text-center py-12 text-[var(--text-muted,#9A9A9F)]">
              <Dna className="w-12 h-12 mx-auto mb-[var(--space-apple-sm)] opacity-30" />
              <p className="text-sm">{t(`${PEPTIDE_I18N_PREFIX}analyze.emptyTitle`)}</p>
              <p className="text-xs mt-1">{t(`${PEPTIDE_I18N_PREFIX}analyze.emptySupport`)}</p>
            </div>
          )}
        </div>
      )}

      {/* 高级深度分析 */}
      {activeTab === 'deep' && (
        <div role="tabpanel" id="peptide-panel-deep" aria-labelledby="peptide-tab-deep"><DeepAnalysisView /></div>
      )}

      {/* 批量分析 */}
      {activeTab === 'batch' && (
        <div role="tabpanel" id="peptide-panel-batch" aria-labelledby="peptide-tab-batch"><BatchAnalysisView /></div>
      )}

      {/* Pareto 优化 */}
      {activeTab === 'optimize' && (
        <div role="tabpanel" id="peptide-panel-optimize" aria-labelledby="peptide-tab-optimize"><OptimizeView /></div>
      )}

      {/* 协同分析 */}
      {activeTab === 'synergy' && (
        <div role="tabpanel" id="peptide-panel-synergy" aria-labelledby="peptide-tab-synergy"><SynergyView /></div>
      )}

      {/* 结构转换 */}
      {activeTab === 'convert' && (
        <div role="tabpanel" id="peptide-panel-convert" aria-labelledby="peptide-tab-convert" className="space-y-[var(--space-apple-md)]">
          <Card className="p-[var(--space-apple-md)] space-y-[var(--space-apple-md)]">
            <div className="space-y-2">
              <label className="text-xs text-[var(--text-secondary,#6B7280)] dark:text-[var(--text-secondary-dark,#9CA3AF)]">
                {t(`${PEPTIDE_I18N_PREFIX}label.sequence`)}
              </label>
              <Input
                value={sequence}
                onChange={(e) => setSequence(e.target.value.toUpperCase())}
                placeholder={t(`${PEPTIDE_I18N_PREFIX}placeholder.exampleACDEFG`)}
                className="font-mono text-sm"
                maxLength={100}
              />
            </div>
            <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs text-[var(--text-secondary,#6B7280)] dark:text-[var(--text-secondary-dark,#9CA3AF)]">
                  {t(`${PEPTIDE_I18N_PREFIX}label.nTerminal`)}
                </label>
                <Input
                  value={nTerminal}
                  onChange={(e) => setNTerminal(e.target.value.toUpperCase())}
                  placeholder={t(`${PEPTIDE_I18N_PREFIX}placeholder.nTerminalShort`)}
                  className="font-mono text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[var(--text-secondary,#6B7280)] dark:text-[var(--text-secondary-dark,#9CA3AF)]">
                  {t(`${PEPTIDE_I18N_PREFIX}label.cTerminal`)}
                </label>
                <Input
                  value={cTerminal}
                  onChange={(e) => setCTerminal(e.target.value.toUpperCase())}
                  placeholder={t(`${PEPTIDE_I18N_PREFIX}placeholder.cTerminalShort`)}
                  className="font-mono text-sm"
                />
              </div>
            </div>
            <div className="flex gap-2">
              <Button onClick={handleConvert} disabled={loading || !sequence} className="flex-1">
                {loading ? t(`${PEPTIDE_I18N_PREFIX}common.processing`) : t(`${PEPTIDE_I18N_PREFIX}btn.seqToSmiles`)}
              </Button>
              <Button variant="outline" onClick={handleClear} disabled={loading}>{t(`${PEPTIDE_I18N_PREFIX}btn.clear`)}</Button>
            </div>
          </Card>
          {error && (
            <div className="flex items-center gap-2 p-[var(--space-apple-sm)] bg-[var(--color-error-container)] border border-[var(--color-error-border)] dark:border-[var(--color-error)] rounded-[var(--radius-Apple-sm)]">
              <AlertCircle className="w-4 h-4 text-[var(--color-error-text)]" />
              <span className="text-sm text-[var(--color-error-text)] dark:text-[var(--color-error-text)]">{error}</span>
            </div>
          )}
          {result?.smiles && (
            <Card className="p-[var(--space-apple-md)]">
              <h3 className="text-sm font-medium mb-[var(--space-apple-sm)]">{t(`${PEPTIDE_I18N_PREFIX}convert.resultTitle`)}</h3>
              <div className="space-y-2">
                <div>
                  <div className="text-xs text-[var(--text-muted,#9A9A9F)] mb-1">SMILES</div>
                  <div className="font-mono text-xs break-all bg-[var(--bg-tertiary)] p-2 rounded">{result.smiles}</div>
                </div>
                {result.selfies && (
                  <div>
                    <div className="text-xs text-[var(--text-muted,#9A9A9F)] mb-1">SELFIES</div>
                    <div className="font-mono text-xs break-all bg-[var(--bg-tertiary)] p-2 rounded">{result.selfies}</div>
                  </div>
                )}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* 数据库 */}
      {activeTab === 'database' && (
        <div role="tabpanel" id="peptide-panel-database" aria-labelledby="peptide-tab-database">
          <DatabaseView onAnalyzeSequence={handleAnalyzeFromDatabase} initialQuery={dbQuerySeed} />
        </div>
      )}

      {/* 对比分析 */}
      {activeTab === 'compare' && (
        <div role="tabpanel" id="peptide-panel-compare" aria-labelledby="peptide-tab-compare" className="space-y-[var(--space-apple-md)]">
          <Card className="p-[var(--space-apple-md)]">
            <label htmlFor="compare-seq" className="block text-sm font-medium mb-[var(--space-apple-sm)]">{t(`${PEPTIDE_I18N_PREFIX}compare.addSeq`)}</label>
            <div className="flex gap-2 mb-[var(--space-apple-sm)]">
              <Input
                id="compare-seq"
                value={compareInput}
                onChange={(e) => setCompareInput(e.target.value.toUpperCase())}
                placeholder={t(`${PEPTIDE_I18N_PREFIX}compare.inputSeq`)}
                className="flex-1 font-mono"
                onKeyDown={(e) => e.key === 'Enter' && addCompareSequence()}
              />
              <Button onClick={addCompareSequence} disabled={!compareInput.trim()} aria-label={t(`${PEPTIDE_I18N_PREFIX}compare.addSeq`)}>
                <Plus className="w-4 h-4" />
              </Button>
            </div>
            {compareSequences.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-[var(--space-apple-sm)]">
                {compareSequences.map((seq, i) => (
                  <span key={i} className="inline-flex items-center gap-1 px-2 py-1 bg-[var(--bg-tertiary)] rounded text-sm font-mono">
                    {seq}
                    <button
                      onClick={() => setCompareSequences(prev => prev.filter((_, j) => j !== i))}
                      aria-label={t(`${PEPTIDE_I18N_PREFIX}compare.removeSeq`, { seq })}
                      className="h-8 w-8 flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--color-error-text)]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </Card>
          <ComparisonView sequences={compareSequences} />
        </div>
      )}

      {/* 历史记录 */}
      {activeTab === 'history' && (
        <div role="tabpanel" id="peptide-panel-history" aria-labelledby="peptide-tab-history"><HistoryView /></div>
      )}

      {/* 高级工具 */}
      {activeTab === 'advanced' && (
        <div role="tabpanel" id="peptide-panel-advanced" aria-labelledby="peptide-tab-advanced"><AdvancedToolsView initialSequence={result?.sequence || ''} /></div>
      )}
    </div>
  );
}








