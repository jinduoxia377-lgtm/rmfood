/**
 * ConfigManagementPanel v8.1 — 主题系统规范化（DESIGN.md §1.3 零硬编码原则）
 *
 * 字体层级（Apple HIG 400/600/700 阶梯，禁用 500）：
 *   L1 Panel 标题:  text-base (16px) / font-semibold (600) — 与 /ai 主页 StatCard 数值基线一致
 *   L2 区块标题:   text-sm / font-semibold (600)
 *   L3 卡片标题:   text-sm / font-semibold (600)
 *   L4 数据标签:   text-xs / font-semibold (600)
 *   L5 数值展示:   text-base / font-semibold (600)
 *   L6 辅助说明:   text-xs / font-normal (400)
 *
 * 色彩令牌（base.css 100% 覆盖，零硬编码 hex）：
 *   边框: var(--border-color)            替代 border-neutral-200
 *   文字: var(--text-primary/secondary/muted/disabled)
 *   容器: var(--card-bg-solid)          替代 bg-white / bg-neutral-900
 *   语义: var(--color-success/warning/error/info)-*  对应 10 级色阶
 *
 * 间距: gap-3 (12px) / p-4 (16px) / 卡片 p-5  — 紧凑 SaaS 仪表盘
 */
import { useState, useEffect, useCallback } from 'react';
import clsx from 'clsx';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Settings, Activity, ShieldAlert, RefreshCw,
  AlertCircle, CheckCircle2, Server, Clock, TrendingUp,
  Lock, Database, Zap, FileText, Wifi, WifiOff, ChevronDown, ChevronUp,
  Cpu, CircleAlert, Eye, EyeOff, Save, Trash2, Key, ChevronRight,
} from 'lucide-react';
import { Input } from '@/components/ui';
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from '@/components/ui/shadcn/accordion';
import { Slider } from '@/components/ui/Slider';
import { ModelSelector } from '@/components/ai/ModelSelector';
import { ModelClient } from '@/api/modelClient';
import type { ModelType } from '@/api/modelClient';
import { logger } from '@/utils/safeLogger';
import type { ModelStatus } from '@/api/modelClient';
import { ConfigManager, dispatchConfigSync, validateConfigSync } from '@/utils/configManager';
import type { ModelConfig } from '@/utils/configManager';
import { useModelHealth } from './features/hooks/useModelHealthSSE';
import { compactionMonitor, getDashboardData } from './features/utils/compactionMonitor';
import { chatEventLog } from './features/capabilities/storage/ChatEventLog';
import { ErrorBoundary } from './features/components/ErrorBoundary';
import { fetchWithCsrf } from '@/utils/csrf';
import { loadRemoteDefaultModel } from './features/hooks/useDefaultBusinessModel';

// ════════════════════════════════════════════════════════════
// 类型定义
// ════════════════════════════════════════════════════════════
interface BackendModelStatus {
  status: 'active' | 'inactive' | 'error' | 'unconfigured' | 'unknown';
  provider: string;
  model: string;
  base_url?: string;
  note?: string;
  api_key_configured?: boolean;
  api_key_length?: number;
  suggestion?: string;
  mode?: string;
}

interface LlmPreset {
  label: string; baseUrl: string; models: string[]; keyHint: string;
}

// ════════════════════════════════════════════════════════════
// LLM Provider 预设
// ════════════════════════════════════════════════════════════
const LLM_PRESETS: Record<string, LlmPreset> = {
  deepseek: { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', models: ['deepseek-chat', 'deepseek-coder', 'deepseek-reasoner'], keyHint: 'https://platform.deepseek.com' },
  openai:   { label: 'OpenAI',   baseUrl: 'https://api.openai.com/v1',        models: ['gpt-4o', 'gpt-4o-mini', 'gpt-4-turbo'],            keyHint: 'https://platform.openai.com/api-keys' },
  zhipu:    { label: '智谱 AI',  baseUrl: 'https://open.bigmodel.cn/api/paas/v4', models: ['glm-4-plus', 'glm-4-air', 'glm-4-flash'],     keyHint: 'https://open.bigmodel.cn' },
  qwen:     { label: '通义千问', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', models: ['qwen-plus', 'qwen-turbo', 'qwen-max'], keyHint: 'https://help.aliyun.com/zh/dashscope' },
  anthropic:{ label: 'Anthropic',baseUrl: 'https://api.anthropic.com/v1',      models: ['claude-opus-4-20250514', 'claude-sonnet-4-20250514'], keyHint: 'https://console.anthropic.com' },
  agnes:    { label: 'Agnes AI', baseUrl: 'https://apihub.agnes-ai.com/v1',    models: [],                                       keyHint: 'https://agnes-ai.com' },
};

// ════════════════════════════════════════════════════════════
// 模型数据定义
// ════════════════════════════════════════════════════════════
const BUSINESS_MODELS: { value: ModelType; label: string; descKey: string; icon: React.ReactNode }[] = [
  { value: 'formula_gpt',   label: 'FormulaGPT',  descKey: 'descFormulaRule', icon: <Zap className="w-[18px] h-[18px]" /> },
  { value: 'synergy_net',   label: 'SynergyNet',  descKey: 'descSynergy',       icon: <Activity className="w-[18px] h-[18px]" /> },
  { value: 'safety_checker',label: 'SafetyChecker',descKey: 'descSafetyAuto',        icon: <ShieldAlert className="w-[18px] h-[18px]" /> },
  { value: 'taste_predictor',label: 'TastePredictor',descKey: 'descTaste',         icon: <TrendingUp className="w-[18px] h-[18px]" /> },
];

const ADVANCED_MODELS: { key: ModelType; label: string; descKey: string; icon: React.ReactNode }[] = [
  { key: 'llm',           label: 'LLM',            descKey: 'descLlmApi',           icon: <Zap className="w-[18px] h-[18px]" /> },
  { key: 'formula_gpt',   label: 'FormulaGPT',     descKey: 'descFormulaEngine',             icon: <Cpu className="w-[18px] h-[18px]" /> },
  { key: 'synergy_net',   label: 'SynergyNet',     descKey: 'descSynergyModel',             icon: <Database className="w-[18px] h-[18px]" /> },
  { key: 'safety_checker',label: 'SafetyChecker',  descKey: 'descSafetyRule',             icon: <ShieldAlert className="w-[18px] h-[18px]" /> },
  { key: 'taste_predictor',label: 'TastePredictor',descKey: 'descTastePredictor',               icon: <TrendingUp className="w-[18px] h-[18px]" /> },
  { key: 'stability_model',label: 'StabilityModel',descKey: 'descStabilitySim',               icon: <Lock className="w-[18px] h-[18px]" /> },
  { key: 'peptide_scorer', label: 'PeptideScorer', descKey: 'descPeptideScore',               icon: <FileText className="w-[18px] h-[18px]" /> },
];

const SUB_MODELS = [
  { key: 'formula_gpt',   label: 'FormulaGPT',  descKey: 'subFormula' },
  { key: 'synergy_net',   label: 'SynergyNet',  descKey: 'subSynergy' },
  { key: 'safety_checker',label: 'SafetyChecker',descKey: 'subSafety' },
  { key: 'taste_predictor',label: 'TastePredictor',descKey: 'subTaste' },
  { key: 'stability_model',label: 'StabilityModel',descKey: 'subStability' },
  { key: 'peptide_scorer', label: 'PeptideScorer',descKey: 'subPeptide' },
];

// ════════════════════════════════════════════════════════════
// 协议字段规范化（禁止把「展示文案」当作配置值使用）
// ════════════════════════════════════════════════════════════

/**
 * 把后端返回的 base_url 规范成可用的 http(s) 地址。
 *
 * 历史缺陷：后端在 base_url 为空时返回硬编码中文哨兵「(使用提供商默认)」，
 * 前端却用 `status.base_url !== t('ai.config.mgmt.providerDefault')` 比较 ——
 * zh-CN 下恰好相等所以「碰巧正常」，en-US / de-DE 下不相等，
 * 于是把中文哨兵写进了 base_url 输入框，保存后拼成
 * `(使用提供商默认)/chat/completions`，LLM 调用直接失败。
 *
 * 正确做法：协议字段一律按 URL 合法性判断，绝不与用户可见文案做等值比较。
 */
function normalizeBaseUrl(value: string | null | undefined): string {
  const raw = (value ?? '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return raw;
  } catch {
    return '';
  }
}

/** Provider 的默认 baseUrl（无则空串，绝不回退到某个具体厂商，避免静默改配置） */
function defaultBaseUrlFor(provider: string): string {
  return LLM_PRESETS[provider]?.baseUrl ?? '';
}


// ════════════════════════════════════════════════════════════
// 页面标题区（与 AIAssistantPage banner h2 风格一致: text-base font-semibold）
// ════════════════════════════════════════════════════════════
function PageHeader() {
  const { t } = useTranslation();
  return (
    <div className="mb-4 flex items-center gap-3 border-b pb-3" style={{ borderColor: 'var(--border-color)' }}>
      <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-[var(--color-primary-container)]">
        <Settings className="h-5 w-5 text-[var(--color-primary)]" aria-hidden="true" />
      </div>
      <div>
        {/* 页面级 h1 由 AIAssistantPage 提供，此处降为 h2，避免同页两个 h1 且层级倒挂 */}
        <h2 className="text-base font-semibold leading-tight tracking-tight" style={{ color: 'var(--text-primary)' }}>
          {t('ai.config.title')}
        </h2>
        <p className="mt-0.5 text-xs font-normal" style={{ color: 'var(--text-muted)' }}>
          {t('ai.config.subtitle')}
        </p>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════
// 区块标题（层级低于 PageHeader: text-sm / 600）
// ════════════════════════════════════════════════════════════
function SectionHeader({
  icon, iconBg, iconColor, title, subtitle, action,
}: {
  icon: React.ReactNode;
  iconBg: string;
  iconColor: string;
  title: string;
  subtitle: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 mb-3.5">
      <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${iconBg}`}>
        <span className={iconColor}>{icon}</span>
      </div>
      <div className="flex-1 min-w-0">
        <h2 className="text-sm font-semibold leading-tight" style={{ color: 'var(--text-primary)' }}>{title}</h2>
        <p className="text-xs font-normal mt-0.5 leading-tight" style={{ color: 'var(--text-muted)' }}>{subtitle}</p>
      </div>
      {action && <div className="flex items-center gap-2 flex-shrink-0">{action}</div>}
    </div>
  );
}

// ════════════════════════════════════════════════════════════
// 第 1 层：模型健康监控
// ════════════════════════════════════════════════════════════
function HealthDashboard() {
  const { t } = useTranslation();
  // 健康数据：优先 SSE，/ai/models/health/stream 不存在时自动降级为 15s 轮询。
  // isEmpty 用于强制空态 —— 空数组绝不能渲染成"轮询正常/延迟 —"。
  const {
    healthData,
    isConnected,
    lastUpdated,
    isEmpty,
    statusKey,
    transport,
    sseProbed,
    sseAvailable,
  } = useModelHealth(15_000);
  const queryClient = useQueryClient();
  const { data: statusesRaw } = useQuery<Record<string, ModelStatus | undefined>>({
    queryKey: ['ai-model-status'],
    queryFn: () => ModelClient.getModelStatus(),
    staleTime: 30_000,
    retry: 1,
  });
  const statuses: Record<string, BackendModelStatus | undefined> = statusesRaw as Record<string, BackendModelStatus | undefined>;
  const llmStatus = statuses?.llm;
  const isLlmActive = llmStatus?.status === 'active';

  const [showLlmQuick, setShowLlmQuick] = useState(false);
  const [llmKey, setLlmKey] = useState('');
  const [llmProvider, setLlmProvider] = useState('deepseek');
  const [llmModel, setLlmModel] = useState('');
  const [llmBaseUrl, setLlmBaseUrl] = useState('');
  const [llmSaving, setLlmSaving] = useState(false);
  const [llmMsg, setLlmMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [llmModels, setLlmModels] = useState<string[]>([]);
  const [llmModelError, setLlmModelError] = useState<string | null>(null);
  const [llmFetching, setLlmFetching] = useState(false);
  const [llmBackendLoading, setLlmBackendLoading] = useState(false);

  /** D-7 修复：从后端加载改为读当前用户的 user-key 状态（与 saveUserLlmKey 保存目标一致，闭环打通）。
   *  不再读全局 admin 配置，避免「加载全局、保存个人」的读写目标断裂。
   *  apiKey 为脱敏值，绝不写回本地，需用户重新填写后保存。 */
  const handleLlmLoadFromBackend = useCallback(async () => {
    setLlmBackendLoading(true);
    setLlmMsg(null);
    try {
      const status = await ConfigManager.getUserLlmKeyStatus();
      if (!status.success) {
        setLlmMsg({ type: 'error', text: t('ai.config.mgmt.keyStatusQueryFailed') });
        return;
      }
      if (!status.configured) {
        setLlmMsg({ type: 'success', text: t('ai.config.mgmt.noPersonalKey') });
        return;
      }
      // 只接受能解析为 http(s) 的地址；后端空值哨兵/任意文案一律忽略，回落到 Provider 预设
      const loadedBaseUrl = normalizeBaseUrl(status.base_url);
      setLlmBaseUrl(loadedBaseUrl || defaultBaseUrlFor(status.provider || llmProvider));
      if (status.provider) setLlmProvider(status.provider);
      if (status.model) setLlmModel(status.model);
      setLlmMsg({
        type: 'success',
        text: t('ai.config.mgmt.personalKeyLoaded', { provider: status.provider || '—', model: status.model || '—', masked: status.api_key_masked || '***' }),
      });
    } finally {
      setLlmBackendLoading(false);
    }
  }, [t]);

  // 模型列表只走后端网关代理端点 /models/list：
  // - 浏览器直连第三方会 CORS 失败，更严重的是会把 API Key 发往任意 baseUrl；
  // - 代理失败时**不再降级直连**，而是显示明确错误 + 保留预设模型，绝不静默外发密钥。
  const fetchLlmModelsViaProxy = useCallback(async (provider: string, apiKey: string, baseUrl: string) => {
    const preset = LLM_PRESETS[provider];
    setLlmModelError(null);
    // 预设自带模型清单时无需请求网关
    if (preset?.models?.length) {
      setLlmModels(preset.models);
      return;
    }
    const targetUrl = normalizeBaseUrl(baseUrl) || defaultBaseUrlFor(provider);
    if (!targetUrl) {
      setLlmModels([]);
      setLlmModelError(t('ai.config.mgmt.baseUrlRequired'));
      return;
    }
    setLlmFetching(true);
    setLlmModels([]);
    try {
      const data = await fetchWithCsrf<{ models?: string[] }>('/api/v1/ai/models/list', {
        method: 'POST',
        body: JSON.stringify({ provider, api_key: apiKey, base_url: targetUrl, timeout_ms: 8000 }),
      });
      const models = data.models ?? [];
      setLlmModels(models);
      if (models.length === 0) setLlmModelError(t('ai.config.mgmt.modelListUnavailable'));
    } catch {
      setLlmModels([]);
      setLlmModelError(t('ai.config.mgmt.modelListUnavailable'));
    } finally {
      setLlmFetching(false);
    }
  }, [t]);

  // 组件挂载时初始化配置
  useEffect(() => {
    try {
      const cfg = ConfigManager.getModelConfig('llm');
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLlmKey(cfg.apiKey || '');
      const storedProvider = localStorage.getItem('rmfood_llm_provider') || 'deepseek';
      setLlmProvider(storedProvider);
      const preset = LLM_PRESETS[storedProvider];
      setLlmBaseUrl(preset?.baseUrl || '');
      const storedModel = localStorage.getItem('rmfood_llm_model') || '';
      if (storedModel) setLlmModel(storedModel);
    } catch { /* 初始化失败时静默 */ }
  }, []);

  // 面板打开时：初始化 baseUrl / apiKey；模型列表由下方唯一 effect 拉取
  // （此前这里与下方 effect 同时调用 fetchLlmModelsViaProxy，打开面板即并发两次请求）
  useEffect(() => {
    if (showLlmQuick) {
      try {
        const cfg = ConfigManager.getModelConfig('llm');
        setLlmKey(cfg.apiKey || '');
        const preset = LLM_PRESETS[llmProvider];
        setLlmBaseUrl(preset?.baseUrl || '');
      } catch { /* 初始化失败时静默 */ }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showLlmQuick]);

  useEffect(() => {
    if (showLlmQuick) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      fetchLlmModelsViaProxy(llmProvider, llmKey, llmBaseUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [llmProvider, llmBaseUrl, showLlmQuick]);

  // 保存前验活（P0 功能 #3）：用填写的密钥做一次最小 LLM 调用，不写库
  const [llmTesting, setLlmTesting] = useState(false);
  const handleLlmTest = useCallback(async () => {
    if (!llmKey.trim()) {
      setLlmMsg({ type: 'error', text: t('ai.config.mgmt.enterKeyFirst') });
      return;
    }
    setLlmTesting(true);
    setLlmMsg(null);
    const effectiveBaseUrl = llmBaseUrl.trim() || LLM_PRESETS[llmProvider]?.baseUrl || 'https://api.deepseek.com/v1';
    const result = await ConfigManager.testUserLlmKey({
      provider: llmProvider,
      apiKey: llmKey.trim(),
      baseUrl: effectiveBaseUrl,
      model: llmModel,
    });
    setLlmTesting(false);
    if (result.success) {
      setLlmMsg({ type: 'success', text: `${t('ai.config.mgmt.verificationPassed')}：${result.detail}` });
    } else {
      setLlmMsg({ type: 'error', text: `${t('ai.config.mgmt.verificationFailed')}：${result.detail}` });
    }
  }, [llmKey, llmModel, llmBaseUrl, llmProvider, t]);

  const handleLlmSave = async () => {
    if (!llmKey.trim() || llmKey.trim().length < 20) {
      setLlmMsg({ type: 'error', text: t('ai.config.mgmt.keyTooShort') }); return;
    }
    setLlmSaving(true); setLlmMsg(null);
    try {
      const effectiveBaseUrl = llmBaseUrl.trim() || LLM_PRESETS[llmProvider]?.baseUrl || 'https://api.deepseek.com/v1';

      // P0 功能 #1：普通用户保存走 user-key 通道（无需管理员），
      // 与全局管理员配置完全隔离，影响范围仅限当前用户。
      const userResult = await ConfigManager.saveUserLlmKey({
        provider: llmProvider,
        apiKey: llmKey.trim(),
        baseUrl: effectiveBaseUrl,
        model: llmModel,
      });

      // 本地缓存仍然更新（保留历史路径）
      ConfigManager.setModelConfig('llm', {
        apiKey: llmKey.trim(),
        baseUrl: effectiveBaseUrl,
        timeout: 60000,
        maxRetries: 3,
        concurrencyLimit: 3,
        model: llmModel,
        provider: llmProvider,
      });
      localStorage.setItem('rmfood_llm_provider', llmProvider);
      localStorage.setItem('rmfood_llm_model', llmModel);

      if (userResult.success) {
        // 保存成功后必须让健康看板重新拉取状态，否则徽标一直停留在旧值（P1-3）
        void queryClient.invalidateQueries({ queryKey: ['ai-model-status'] });
        setLlmMsg({ type: 'success', text: userResult.keyMasked ? t('ai.config.mgmt.personalKeySavedWithMask', { masked: userResult.keyMasked }) : t('ai.config.mgmt.personalKeySaved') });
      } else {
        setLlmMsg({ type: 'error', text: userResult.message || t('ai.config.mgmt.personalKeySaveFailed') });
      }

      dispatchConfigSync();
    } catch {
      setLlmMsg({ type: 'error', text: t('ai.config.mgmt.saveFailedNetwork') });
    } finally {
      setLlmSaving(false);
    }
  };


  return (
    <section aria-label={t('ai.config.modelHealth')} className="mb-4">
      <SectionHeader
        icon={<Activity className="w-5 h-5" />}
        iconBg="bg-success-100 dark:bg-success-300/25"
        iconColor="text-success-700 dark:text-success-600"
        title={t('ai.config.modelHealth')}
        subtitle={`${t('ai.config.realtimeStatus')} · ${
          transport === 'sse'
            ? t(statusKey)
            : `${t('ai.config.refreshEvery15s')} · ${t(statusKey)}`
        }`}
        action={
          <>
            {lastUpdated && (
              <span className="text-xs hidden sm:block" style={{ color: 'var(--text-muted)' }}>
                {t('ai.config.updatedAt')} {lastUpdated.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
            <button
              onClick={() => queryClient.refetchQueries({ queryKey: ['ai-model-status'] })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm border border-[var(--border-color)] bg-card text-[var(--text-secondary)] hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors duration-150"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {t('ai.config.refresh')}
            </button>
          </>
        }
      />

      {/* LLM 主卡 + 子模型列表 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">

        {/* ── LLM 主卡（与 AIAssistantPage 统计卡风格一致: rounded-xl / shadow-sm / var(--border-color)）── */}
        <div className="lg:col-span-2 rounded-xl border bg-card shadow-sm overflow-hidden transition-all duration-200 hover:shadow-md"
          style={{ borderColor: 'var(--border-color)' }}>
          {/* 状态色带 — 与页面 Tab 分组顶部强调色条一致: h-[2px] + left-4 right-4 + rounded-full */}
          <div className={`h-[2px] mx-4 rounded-full transition-colors duration-200 ${isLlmActive ? 'bg-success-500' : 'bg-warning-500'}`} />
          <div className="px-5 pt-4 pb-5">
            {/* 头部 */}
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-4">
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
          isLlmActive ? 'bg-success-100 dark:bg-success-300/25' : 'bg-warning-100 dark:bg-warning-300/25'
        }`}>
                  {isLlmActive
                    ? <CheckCircle2 className="w-5 h-5 text-success-700 dark:text-success-600" />
                    : <CircleAlert className="w-5 h-5 text-warning-600 dark:text-warning-700" />
                  }
                </div>
                <div>
                  <div className="text-sm font-semibold leading-tight" style={{ color: 'var(--text-primary)' }}>{t('ai.config.llm')}</div>
                  <div className="text-sm font-normal mt-0.5 leading-tight" style={{ color: 'var(--text-muted)' }}>
                    {llmStatus?.provider || t('ai.config.notConfigured')} · {llmStatus?.model || '—'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${
                  isLlmActive
                    ? 'bg-success-100 dark:bg-success-300/25 text-success-700 dark:text-success-700'
                    : 'bg-warning-100 dark:bg-warning-300/25 text-warning-700 dark:text-warning-700'
                }`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${isLlmActive ? 'bg-success-500 animate-pulse' : 'bg-warning-500'}`} />
                  {isLlmActive ? t('ai.config.modelStatusRunning') : t('ai.config.notConfigured')}
                </span>
                <button
                  onClick={() => setShowLlmQuick(!showLlmQuick)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm border border-[var(--border-color)] bg-card text-[var(--text-secondary)] hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors duration-150"
                >
                  {showLlmQuick ? <ChevronDown className="w-3.5 h-3.5" /> : <Settings className="w-3.5 h-3.5" />}
                  {showLlmQuick ? t('ai.config.mgmt.collapse') : t('ai.config.mgmt.configure')}
                </button>
              </div>
            </div>

            {/* 快捷配置面板 */}
            {showLlmQuick && (
              <div className="mb-4 p-4 rounded-xl border border-primary-200 dark:border-primary-800 bg-primary-50/50 dark:bg-primary-300/15 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-primary-700 dark:text-primary-700">
                    <Key className="w-3.5 h-3.5" />{t('ai.config.mgmt.llmApiConfig')}
                  </div>
                  <button
                    type="button"
                    onClick={handleLlmLoadFromBackend}
                    disabled={llmBackendLoading}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium border border-[var(--border-color)] bg-card text-[var(--text-secondary)] hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors duration-150 disabled:opacity-50"
                  >
                    {llmBackendLoading ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Database className="w-3 h-3" />}
                    {t('ai.config.mgmt.loadPersonalKey')}
                  </button>
                </div>
                <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-sm font-semibold text-[var(--text-secondary)] block">Provider</label>
                    <select
                      value={llmProvider}
                      onChange={(e) => setLlmProvider(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg border border-[var(--border-color)] bg-card text-sm text-[var(--text-primary)] dark:text-white outline-none focus:ring-2 focus:ring-primary-500"
                    >
                      {Object.entries(LLM_PRESETS).map(([k, v]) => (
                        <option key={k} value={k}>{v.label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="llm-quick-model" className="block text-sm font-semibold text-[var(--text-secondary)]">Model</label>
                    <select
                      id="llm-quick-model"
                      value={llmModels.includes(llmModel) ? llmModel : ''}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (v === '__custom__') {
                          // 切到"自定义输入"：清空当前值让用户填写
                          setLlmModel('');
                        } else {
                          setLlmModel(v);
                        }
                      }}
                      disabled={llmFetching}
                      aria-describedby={llmModelError ? 'llm-quick-model-error' : undefined}
                      className="h-10 w-full rounded-lg border border-[var(--border-color)] bg-card px-3 text-sm text-[var(--text-primary)] outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:opacity-50"
                    >
                      <option value="" disabled>{llmFetching ? t('ai.config.mgmt.loading') : t('ai.config.mgmt.selectModel')}</option>
                      {llmModels.map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                      <option value="__custom__">{t('ai.config.customInput')}</option>
                    </select>
                    {llmModelError && (
                      <p id="llm-quick-model-error" role="alert" className="text-xs text-[var(--color-error)]">
                        {llmModelError}
                      </p>
                    )}
                    {(!llmModels.includes(llmModel) || llmModel === '') && !llmFetching && (
                      <Input
                        type="text"
                        value={llmModel}
                        onChange={(e) => setLlmModel(e.target.value)}
                        aria-label={t('ai.config.mgmt.manualModelPlaceholder')}
                        placeholder={t('ai.config.mgmt.manualModelPlaceholder')}
                        className="h-9 font-mono text-xs"
                      />
                    )}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="llm-quick-base-url" className="block text-sm font-semibold text-[var(--text-secondary)]">{t('ai.config.requestUrl')}</label>
                  <Input
                    id="llm-quick-base-url"
                    type="text"
                    value={llmBaseUrl}
                    onChange={(e) => setLlmBaseUrl(e.target.value)}
                    placeholder="https://api.xxx.com/v1"
                    aria-describedby="llm-quick-base-url-hint"
                    className="h-10 font-mono text-xs"
                  />
                  <p id="llm-quick-base-url-hint" className="text-xs text-[var(--text-muted)]">
                    {t('ai.config.mgmt.baseUrlBlankProviderDefault')}
                  </p>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="llm-quick-key" className="block text-sm font-semibold text-[var(--text-secondary)]">{t('ai.config.apiKey')}</label>
                  <Input
                    id="llm-quick-key"
                    type="password"
                    value={llmKey}
                    onChange={(e) => setLlmKey(e.target.value)}
                    placeholder="sk-..."
                    aria-describedby="llm-quick-key-hint"
                    className="h-10"
                  />
                  <p id="llm-quick-key-hint" className="text-xs text-[var(--text-muted)]">
                    {t('ai.config.mgmt.keyHintLabel', { hint: LLM_PRESETS[llmProvider]?.keyHint ?? '' })}
                  </p>
                </div>
                {llmMsg && (
                  <p
                    role={llmMsg.type === 'success' ? 'status' : 'alert'}
                    className={`text-sm ${llmMsg.type === 'success' ? 'text-[var(--color-success)]' : 'text-[var(--color-error)]'}`}
                  >
                    {llmMsg.text}
                  </p>
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => { setShowLlmQuick(false); setLlmMsg(null); }}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-card px-4 text-sm font-normal text-[var(--text-secondary)] transition-colors duration-150 hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:hover:bg-neutral-800"
                  >
                    {t('ai.config.mgmt.cancel')}
                  </button>
                  <button
                    type="button"
                    onClick={handleLlmTest}
                    disabled={llmTesting || llmSaving}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-normal border border-[var(--border-color)] bg-card text-[var(--text-secondary)] hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors duration-150 disabled:opacity-50"
                  >
                    {llmTesting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
                    {t('ai.config.mgmt.verify')}
                  </button>
                  <button
                    onClick={handleLlmSave}
                    disabled={llmSaving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold bg-primary-container text-primary-main hover:bg-primary-container transition-colors duration-150 disabled:opacity-50"
                  >
                    {llmSaving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    {t('ai.config.mgmt.saveConfig')}
                  </button>
                </div>
              </div>
            )}

            {/* 指标网格 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { icon: <Server className="w-3.5 h-3.5" />, label: 'Provider', value: llmStatus?.provider || '—' },
                { icon: <Cpu className="w-3.5 h-3.5" />, label: 'Model', value: llmStatus?.model || '—' },
                { icon: <Clock className="w-3.5 h-3.5" />, label: t('ai.config.mgmt.latency'), value: (() => { const h = healthData?.[0]; return h ? `${h.latency_ms}ms` : t('ai.config.healthNotCollected'); })() },
                { icon: <TrendingUp className="w-3.5 h-3.5" />, label: t('ai.config.mgmt.successRate'), value: (() => {
                  const h = healthData?.[0];
                  if (!h) return t('ai.config.healthNotCollected');
                  // 第三轮修复：后端 success_rate 为 null 表示「没有可验证的失败采样」，
                  // 直接模板拼接会渲染成 "null%"，必须显式回落为"未采集"。
                  const sr = (h as unknown as { success_rate?: number | null }).success_rate;
                  return typeof sr === 'number' && Number.isFinite(sr) ? `${sr}%` : t('ai.config.healthNotCollected');
                })() },
              ].map(({ icon, label, value }) => (
                <div key={label} className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-[var(--border-color)]">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)] mb-1.5">
                    {icon}{label}
                  </div>
                  <div className="text-base font-semibold leading-none" style={{ color: 'var(--text-primary)' }}>{value}</div>
                </div>
              ))}
            </div>

            {/* 备注 */}
            {llmStatus?.note && (
              <div className="mt-3 flex items-start gap-2.5 text-sm rounded-xl px-3 py-2.5 bg-neutral-50 dark:bg-neutral-800 border border-[var(--border-color)]" style={{ color: 'var(--text-secondary)' }}>
                <FileText className="w-4 h-4 flex-shrink-0 mt-0.5 text-[var(--text-muted)]" />
                {llmStatus.note}
              </div>
            )}
            {!isLlmActive && llmStatus?.suggestion && (
              <div
                className="mt-3 flex items-start gap-2.5 text-sm rounded-xl px-3 py-2.5 bg-warning-50 dark:bg-warning-300/15 border border-warning-200 dark:border-warning-800/40 text-warning-800 dark:text-warning-700"
              >
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                {llmStatus.suggestion}
              </div>
            )}
          </div>
        </div>

        {/* ── 子模型状态列表 ── */}
        <div className="space-y-2">
          {SUB_MODELS.map(({ key, label, descKey }) => {
            const s = statuses?.[key] as BackendModelStatus | undefined;
            const isActive = s?.status === 'active';
            return (
              <div key={key} className="flex items-center gap-3 px-4 py-3 rounded-xl border border-[var(--border-color)] bg-card hover:border-[var(--border-color)] hover:shadow-sm transition-all duration-150">
                <div className={`w-2 h-2 rounded-full flex-shrink-0 ${isActive ? 'bg-success-500' : 'bg-neutral-300 dark:bg-neutral-600'}`} />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold leading-none" style={{ color: 'var(--text-primary)' }}>{label}</div>
                  <div className="text-xs mt-0.5 leading-tight" style={{ color: 'var(--text-muted)' }}>{t(`ai.config.${descKey}`)}</div>
                </div>
                <span className="text-xs font-semibold flex-shrink-0" style={{ color: isActive ? 'var(--color-success)' : 'var(--text-muted)' }}>
                  {isActive ? t('ai.config.online') : t('ai.config.ruleMode')}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* 健康进度条 / 诚实空态 */}
      {isEmpty ? (
        <div className="p-5 rounded-xl border border-[var(--border-color)] bg-card shadow-sm">
          <div className="flex items-start gap-3">
            <Activity className="w-5 h-5 flex-shrink-0 mt-0.5" style={{ color: 'var(--text-muted)' }} />
            <div className="min-w-0">
              <div className="text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>
                {isConnected ? t('ai.config.healthEmptyTitle') : t('ai.config.connectionFailed')}
              </div>
              <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                {isConnected ? t('ai.config.healthEmptyDesc') : t('ai.config.healthEmptyDisconnected')}
              </p>
              {sseProbed && !sseAvailable && (
                <p className="text-xs mt-2 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  {t('ai.config.healthSseFallback')}
                </p>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="p-5 rounded-xl border border-[var(--border-color)] bg-card shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <span className="text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>{t('ai.config.modelQuality')}</span>
            <div className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--text-muted)' }}>
              {isConnected
                ? <><Wifi className="w-3.5 h-3.5 text-success-500" /><span>{transport === 'sse' ? t('ai.config.sseLive') : t('ai.config.polling')}</span></>
                : <><WifiOff className="w-3.5 h-3.5" /><span>{t('ai.config.connectionFailed')}</span></>
              }
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {healthData.map((m) => {
              const sampleCount = Number((m as unknown as { requests?: number }).requests ?? 0);
              // success_rate 为 null 表示后端没有可验证的失败采样，
              // 不能把 100% 当成健康度。
              const successRate = (m as unknown as { success_rate?: number | null }).success_rate;
              const hasSuccessRate = typeof successRate === 'number' && Number.isFinite(successRate);
              return (
                <div key={m.model}>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{m.model}</span>
                    <span className={`text-sm font-semibold tabular-nums ${
                      hasSuccessRate && successRate >= 98 ? 'text-success-700 dark:text-success-600'
                      : hasSuccessRate && successRate >= 95 ? 'text-warning-600 dark:text-warning-700'
                      : hasSuccessRate ? 'text-error-600 dark:text-error-700' : ''
                    }`}>{hasSuccessRate ? `${successRate}%` : t('ai.config.healthNotCollected')}</span>
                  </div>
                  {hasSuccessRate ? (
                    <div className="h-1.5 rounded-full overflow-hidden bg-[var(--border-color)]">
                      <div
                        className={`h-full rounded-full transition-all duration-700 ${
                          successRate >= 98 ? 'bg-success-500'
                          : successRate >= 95 ? 'bg-warning-500'
                          : 'bg-error-500'
                        }`}
                        style={{ width: `${successRate}%` }}
                      />
                    </div>
                  ) : (
                    <div className="h-1.5 rounded-full bg-[var(--border-color)]" />
                  )}
                  <div className="flex items-center justify-between text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                    <span>{m.latency_ms}ms</span>
                    <span>{t('ai.config.errors', { count: m.error_count })}</span>
                    <span>{sampleCount > 0 ? t('ai.config.healthSampleCount', { count: sampleCount }) : t('ai.config.healthNotCollected')}</span>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-xs mt-3 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            {t('ai.config.healthSourceNote')}
          </p>
        </div>
      )}
    </section>
  );
}

// ════════════════════════════════════════════════════════════
// 第 2 层：默认模型选择
// ════════════════════════════════════════════════════════════
function DefaultModelSection() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [selectedModel, setSelectedModel] = useState<ModelType>(() => {
    try { return (localStorage.getItem('rmfood_default_model') as ModelType) || 'formula_gpt'; } catch { return 'formula_gpt'; }
  });
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [backendSync, setBackendSync] = useState<'idle' | 'ok' | 'fail'>('idle');

  // 从后端回填默认模型：此前只有 PUT 没有 GET，跨设备/清缓存后设置形同虚设
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        // 复用 useDefaultBusinessModel 的共享加载器（并发去重 + 2s 缓存），
        // 避免与页面入口 hook 各发一次 GET /ai/models/default。
        const data = await loadRemoteDefaultModel();
        const remote = data?.model_type;
        const valid = BUSINESS_MODELS.some((option) => option.value === remote);
        if (!cancelled && data?.configured && valid) {
          setSelectedModel(remote as ModelType);
          localStorage.setItem('rmfood_default_model', remote as string);
        }
      } catch {
        // 读取失败时保留本地值，不打扰用户
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const handleModelSelect = async (modelType: ModelType) => {
    setSelectedModel(modelType);
    setSaving(true); setSaveMsg(null);
    setBackendSync('idle');
    try {
      localStorage.setItem('rmfood_default_model', modelType);
      // 先把本地结果落定，再尝试同步后端；成功文案在同步结果确定后才展示，
      // 避免「后端失败但界面报成功」（此前 fetch 未带 CSRF 头，PUT 必然 403）。
      try {
        await fetchWithCsrf('/api/v1/ai/models/default', {
          method: 'PUT',
          body: JSON.stringify({ model_type: modelType }),
        });
        setBackendSync('ok');
      } catch {
        setBackendSync('fail');
      }
      setSaveMsg(t('ai.config.mgmt.setDefaultModel', { label: BUSINESS_MODELS.find((o: typeof BUSINESS_MODELS[0]) => o.value === modelType)?.label }));
      await queryClient.refetchQueries({ queryKey: ['ai-model-status'] });
    } catch { setSaveMsg(t('ai.config.mgmt.saveFailedRetry')); }
    finally { setSaving(false); setTimeout(() => setSaveMsg(null), 3000); }
  };

  return (
    <section aria-label={t('ai.config.defaultModel')} className="mb-4">
      <SectionHeader
        icon={<Settings className="w-5 h-5" />}
        iconBg="bg-secondary-100 dark:bg-secondary-300/25"
        iconColor="text-secondary-700 dark:text-secondary-700"
        title={t('ai.config.defaultModel')}
        subtitle={t('ai.config.mgmt.defaultModelSubtitle')}
      />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <ModelSelector modelType={selectedModel} onModelChange={handleModelSelect} onParamsChange={() => {}} />
          {saveMsg && (
            <div
              role="status"
              className={clsx(
                'mt-3 flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold',
                backendSync === 'fail'
                  ? 'border-[var(--border-color)] bg-[var(--color-warning-bg)] text-[var(--text-primary)]'
                  : 'border-[var(--border-color)] bg-[var(--color-success-bg)] text-[var(--text-primary)]',
              )}
            >
              <CheckCircle2 className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
              {saveMsg}
              {backendSync === 'fail' && (
                <span className="ml-auto text-xs font-normal text-[var(--text-muted)]">{t('ai.config.notSyncedBackend')}</span>
              )}
            </div>
          )}
        </div>
        <div className="space-y-2">
          {BUSINESS_MODELS.map(({ value, label, descKey, icon }: typeof BUSINESS_MODELS[0]) => {
            const isSelected = selectedModel === value;
            return (
              <button key={value} onClick={() => handleModelSelect(value)} disabled={saving}
                className={`w-full text-left p-4 rounded-xl border transition-all duration-150 ${
                  isSelected
                    ? 'border-primary-300 dark:border-primary-700 bg-primary-50 dark:bg-primary-300/20 shadow-sm ring-1 ring-primary-500/20'
                    : 'border-[var(--border-color)] bg-card hover:border-[var(--border-color)] hover:shadow-sm'
                }`}>
                <div className="flex items-center gap-3">
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${
                    isSelected ? 'bg-primary-100 dark:bg-primary-300/30' : 'bg-neutral-100 dark:bg-neutral-800'
                  }`}>
                    {icon}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className={`text-sm font-semibold leading-none ${isSelected ? 'text-primary-700 dark:text-primary-700' : ''}`} style={{ color: isSelected ? 'var(--color-primary-700)' : 'var(--text-primary)' }}>{label}</div>
                    <div className="text-xs mt-0.5 leading-tight" style={{ color: 'var(--text-muted)' }}>{t(`ai.config.${descKey}`)}</div>
                  </div>
                  {isSelected && <CheckCircle2 className="w-4 h-4 text-primary-500 flex-shrink-0" />}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

// ════════════════════════════════════════════════════════════
// 单模型配置行
// ════════════════════════════════════════════════════════════
function ModelConfigRow({ modelKey, status }: { modelKey: ModelType; status?: BackendModelStatus }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [configs, setConfigs] = useState<Record<ModelType, ModelConfig>>({} as Record<ModelType, ModelConfig>);
  const [llmProvider, setLlmProvider] = useState('deepseek');
  const [llmModel, setLlmModel] = useState('deepseek-chat');
  const [showPassword, setShowPassword] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [llmModels, setLlmModels] = useState<string[]>([]);
  const [llmFetching, setLlmFetching] = useState(false);
  const [_llmModelError, setLlmModelError] = useState<string | null>(null);

  /**
   * 获取 Provider 可用模型列表。
   *
   * 只走服务端代理 `/api/v1/ai/models/list`：浏览器直连第三方 API 有两个硬问题 ——
   * ① CORS 基本必然失败；② 会把用户 API Key 以 Authorization 头发往
   *   `base_url` 里任意填写的地址（SSRF/密钥外泄）。代理由后端按白名单出站，
   *   密钥不出服务端。代理失败时显示错误，不回退直连。
   */
  const fetchLlmModels = useCallback(async (provider: string, apiKey: string, baseUrl?: string) => {
    const preset = LLM_PRESETS[provider];
    if (!preset) return;
    setLlmModelError(null);
    if (preset.models.length > 0) {
      setLlmModels(preset.models);
      return;
    }
    const targetUrl = normalizeBaseUrl(baseUrl) || defaultBaseUrlFor(provider);
    if (!targetUrl) {
      setLlmModels([]);
      setLlmModelError(t('ai.config.mgmt.baseUrlRequired'));
      return;
    }
    setLlmFetching(true);
    setLlmModels([]);
    try {
      const data = await fetchWithCsrf<{ models?: string[] }>('/api/v1/ai/models/list', {
        method: 'POST',
        body: JSON.stringify({ provider, api_key: apiKey, base_url: targetUrl, timeout_ms: 8000 }),
      });
      const models = data.models ?? [];
      setLlmModels(models);
      if (models.length === 0) setLlmModelError(t('ai.config.mgmt.modelListUnavailable'));
    } catch {
      setLlmModels([]);
      setLlmModelError(t('ai.config.mgmt.modelListUnavailable'));
    } finally {
      setLlmFetching(false);
    }
  }, [t]);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setConfigs(ConfigManager.getModelConfigs());
      // 安全修复 R-1：密钥不再从 localStorage 回填，仅恢复非机密的 provider / model 选择
      const sp = localStorage.getItem('rmfood_llm_provider');
      if (sp && LLM_PRESETS[sp]) setLlmProvider(sp);
      const sm = localStorage.getItem('rmfood_llm_model');
      if (sm) setLlmModel(sm);
    } catch { /* 初始化失败时静默 */ }
  }, []);

  const [llmLegacyKey, setLlmLegacyKey] = useState(false);

  // 安全修复 R-1：历史版本曾把 LLM 密钥（可逆 Base64 / RMF:2: AES 值 / 明文）写入
  // localStorage。挂载时检测到残留值就地清除，并要求用户重新输入；密钥只保留在
  // 本次会话的组件 state 中，绝不写回浏览器存储。
  const purgeLegacyStoredLlmKey = useCallback(() => {
    try {
      const stored = localStorage.getItem('rmfood_model_configs');
      if (!stored) return;
      const raw = JSON.parse(stored) as Record<string, any>;
      const legacyKey = (raw?.llm?.apiKey as string) || '';
      if (!legacyKey) return;
      const { llm: legacyLlm, ...rest } = raw;
      const cleanedLlm: Record<string, unknown> = { ...(legacyLlm || {}) };
      delete cleanedLlm.apiKey;
      localStorage.setItem('rmfood_model_configs', JSON.stringify({ ...rest, llm: cleanedLlm }));
      setConfigs(prev => ({ ...prev, llm: { ...(prev.llm || ConfigManager.getDefaultModelConfig()), apiKey: '' } }));
      setLlmLegacyKey(true);
    } catch { /* 清理失败时静默 */ }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    purgeLegacyStoredLlmKey();
  }, [purgeLegacyStoredLlmKey]);
  const syncFromStorage = useCallback(() => {
    try {
      const latest = ConfigManager.getModelConfigs();
      setConfigs(latest);
      const sp = localStorage.getItem('rmfood_llm_provider');
      if (sp && LLM_PRESETS[sp]) setLlmProvider(sp);
      const sm = localStorage.getItem('rmfood_llm_model');
      if (sm) setLlmModel(sm);
    } catch { /* 同步失败时静默 */ }
  }, []);

  useEffect(() => {
    // P1 广播事件防护：仅接受带 token 签名的合法事件，拒绝外来脚本派发的裸事件
    const onSync = (e: Event) => {
      if (validateConfigSync(e)) syncFromStorage();
    };
    window.addEventListener('storage', syncFromStorage);
    window.addEventListener('rmfood-config-sync', onSync);
    return () => {
      window.removeEventListener('storage', syncFromStorage);
      window.removeEventListener('rmfood-config-sync', onSync);
    };
  }, [syncFromStorage]);

  const handleProviderChange = async (provider: string) => {
    setLlmProvider(provider);
    const preset = LLM_PRESETS[provider];
    if (preset) {
      setConfigs(prev => ({ ...prev, llm: { ...(prev.llm || ConfigManager.getDefaultModelConfig()), baseUrl: preset.baseUrl } }));
      if (!preset.models.includes(llmModel)) setLlmModel(preset.models[0] || '');
      await fetchLlmModels(provider, configs.llm?.apiKey || '', configs.llm?.baseUrl);
    }
    // P1 一致性 #12：provider 变更也派发同步事件，避免快捷面板读到旧 provider
    dispatchConfigSync();
  };

  const handleSave = async (key: ModelType) => {
    setIsSaving(true); setMsg(null);
    try {
      const config = configs[key] || ConfigManager.getDefaultModelConfig();
      
      // Step 1: 本地持久化
      ConfigManager.setModelConfig(key, config);
      if (key === 'llm') { 
        localStorage.setItem('rmfood_llm_provider', llmProvider); 
        localStorage.setItem('rmfood_llm_model', llmModel); 
      }
      
      // Step 2: 同步到后端数据库（仅 LLM 类型需要）
      let backendSuccess = true;
      let backendForbidden = false;
      if (key === 'llm') {
        const effectiveBaseUrl = (config.baseUrl || '').trim() || LLM_PRESETS[llmProvider]?.baseUrl || '';
        const r = await ConfigManager.syncToBackend('llm', {
          apiKey: config.apiKey || '',
          baseUrl: effectiveBaseUrl,
          timeout: config.timeout || 60000,
          maxRetries: config.maxRetries || 3,
          concurrencyLimit: config.concurrencyLimit || 3,
          model: llmModel,
          provider: llmProvider,
        });
        backendSuccess = r.success;
        backendForbidden = r.forbidden === true;
      }
      
      await queryClient.refetchQueries({ queryKey: ['ai-model-status'] });
      syncFromStorage();
      dispatchConfigSync();
      
      if (backendSuccess) {
        setMsg({ type: 'success', text: t('ai.config.mgmt.savedServerAndLocal') });
      } else if (backendForbidden) {
        // P0 功能 #1：非管理员调用全局配置端点会被 403 拒绝，引导走个人密钥通道
        setMsg({ type: 'error', text: t('ai.config.noPermissionGlobal') });
      } else {
        setMsg({ type: 'error', text: t('ai.config.mgmt.savedLocalServerFailed') });
      }
    } catch (error) {
      setMsg({ type: 'error', text: t('ai.config.mgmt.saveFailedNetwork') });
      logger.error('[ConfigManagementPanel] handleSave error:', error);
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = (key: ModelType) => {
    try {
      ConfigManager.resetModelConfig(key);
      setConfigs(ConfigManager.getModelConfigs());
      setMsg({ type: 'success', text: t('ai.config.mgmt.localCacheReset') });
    } catch { /* 重置失败时静默 */ }
  };

  const isActive = status?.status === 'active';
  const isUnconfigured = status?.status === 'unconfigured';
  const hasKey = !!configs[modelKey]?.apiKey;
  const modelInfo = ADVANCED_MODELS.find(m => m.key === modelKey)!;

  return (
    <AccordionItem value={modelKey} className="border-b border-[var(--border-color)] last:border-0">
      <AccordionTrigger
        icon={<ChevronRight className="w-3.5 h-3.5 transition-transform duration-200" />}
        className="py-3 hover:no-underline"
      >
        <div className="flex items-center gap-4 w-full">
          <div className={`w-2 h-2 rounded-full flex-shrink-0 ${isActive ? 'bg-success-500' : isUnconfigured ? 'bg-warning-500' : 'bg-neutral-300 dark:bg-neutral-600'}`} />
          <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${
            isActive ? 'bg-success-100 dark:bg-success-300/25'
              : isUnconfigured ? 'bg-warning-100 dark:bg-warning-300/25'
              : 'bg-neutral-100 dark:bg-neutral-800'
          }`}>
            <span className={isActive ? 'text-success-700 dark:text-success-600' : isUnconfigured ? 'text-warning-600 dark:text-warning-700' : 'text-[var(--text-disabled)]'}>
              {modelInfo.icon}
            </span>
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-semibold leading-none" style={{ color: 'var(--text-primary)' }}>{modelInfo.label}</div>
            <div className="text-xs mt-0.5 leading-tight" style={{ color: 'var(--text-muted)' }}>{t(`ai.config.${modelInfo.descKey}`)}</div>
          </div>
          <div className="hidden md:flex items-center gap-3 flex-shrink-0">
            {modelKey === 'llm' && (
              <span className="text-xs flex items-center gap-1" style={{ color: hasKey ? 'var(--color-success)' : 'var(--text-muted)' }}>
                <Key className="w-3 h-3" />{hasKey ? t('ai.config.configured') : t('ai.config.notConfigured')}
              </span>
            )}
            <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
              isActive ? 'bg-success-100 dark:bg-success-300/25 text-success-700 dark:text-success-700'
                : isUnconfigured ? 'bg-warning-100 dark:bg-warning-300/25 text-warning-700 dark:text-warning-700'
                : 'bg-neutral-100 dark:bg-neutral-800 text-[var(--text-secondary)] dark:text-[var(--text-muted)]'
            }`}>
              {isActive ? t('ai.config.active') : isUnconfigured ? t('ai.config.notConfigured') : t('ai.config.ruleMode')}
            </span>
            {configs[modelKey]?.baseUrl && (
              <span className="text-xs font-mono hidden lg:inline" style={{ color: 'var(--text-muted)' }}>
                {configs[modelKey]!.baseUrl!.split('/')[2]}
              </span>
            )}
          </div>
        </div>
      </AccordionTrigger>

      <AccordionContent>
        <div className="space-y-4 pt-1">
          {modelKey === 'llm' && (
            <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-[var(--text-secondary)] block">Provider</label>
                <select value={llmProvider} onChange={e => handleProviderChange(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-[var(--border-color)] bg-card text-sm text-[var(--text-primary)] dark:text-white outline-none focus:ring-2 focus:ring-primary-500">
                  {Object.entries(LLM_PRESETS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-[var(--text-secondary)] block">Model</label>
                <select
                  value={llmModels.includes(llmModel) ? llmModel : ''}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === '__custom__') setLlmModel('');
                    else setLlmModel(v);
                  }}
                  disabled={llmFetching}
                  className="w-full h-10 px-3 rounded-lg border border-[var(--border-color)] bg-card text-sm text-[var(--text-primary)] dark:text-white outline-none focus:ring-2 focus:ring-primary-500 disabled:opacity-50"
                >
                  <option value="" disabled>{llmFetching ? t('ai.config.mgmt.loading') : t('ai.config.mgmt.selectModel')}</option>
                  {llmModels.map((m) => <option key={m} value={m}>{m}</option>)}
                  <option value="__custom__">{t('ai.config.customInput')}</option>
                </select>
                {(!llmModels.includes(llmModel) || llmModel === '') && !llmFetching && (
                  <Input
                    type="text"
                    value={llmModel}
                    onChange={(e) => setLlmModel(e.target.value)}
                    placeholder={t('ai.config.mgmt.manualModelPlaceholder')}
                    className="h-9 font-mono text-xs"
                  />
                )}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-sm font-semibold text-[var(--text-secondary)]">
                {t('ai.config.apiKey')} {modelKey === 'llm' ? '' : `(${t('ai.config.mgmt.optional')})`}
              </label>
              {configs[modelKey]?.apiKey && (
                <span className="text-xs text-success-700 dark:text-success-600">
                  ✓ {t('ai.config.mgmt.charsSaved', { length: configs[modelKey]!.apiKey!.length })}
                </span>
              )}
            </div>
            <div className="relative">
              <Input
                type={showPassword ? 'text' : 'password'}
                value={configs[modelKey]?.apiKey || ''}
                onChange={(e) => setConfigs(prev => ({ ...prev, [modelKey]: { ...(prev[modelKey] || ConfigManager.getDefaultModelConfig()), apiKey: e.target.value } }))}
                placeholder={modelKey === 'llm' ? `${t('ai.config.mgmt.enterKeyPrefix')} ${LLM_PRESETS[llmProvider]?.label || ''} ${t('ai.config.mgmt.enterKeySuffix')}` : t('ai.config.mgmt.enterApiKey')}
                className="h-10 pr-10"
              />
              <button type="button" onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-secondary)] dark:hover:text-[var(--text-secondary)] transition-colors">
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {modelKey === 'llm' && llmLegacyKey && (
              <p className="text-xs text-warning-600 dark:text-warning-700 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                {t('ai.config.mgmt.legacyPlaintextKey')}
              </p>
            )}
            {modelKey === 'llm' && (
              <p className="text-xs text-[var(--text-muted)]">
                {t('ai.config.mgmt.getKey')}: {LLM_PRESETS[llmProvider]?.keyHint}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-semibold text-[var(--text-secondary)] block">{t('ai.config.mgmt.baseUrlLabel')}</label>
            <Input
              value={configs[modelKey]?.baseUrl || (modelKey === 'llm' ? LLM_PRESETS[llmProvider]?.baseUrl || '' : '')}
              onChange={(e) => setConfigs(prev => ({ ...prev, [modelKey]: { ...(prev[modelKey] || ConfigManager.getDefaultModelConfig()), baseUrl: e.target.value } }))}
              placeholder="https://api.example.com/v1"
              className="h-10 font-mono text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-[var(--text-secondary)] block">{t('ai.config.timeout')}</label>
              <Input type="number" value={configs[modelKey]?.timeout || 30000}
                onChange={(e) => setConfigs(prev => ({ ...prev, [modelKey]: { ...(prev[modelKey] || ConfigManager.getDefaultModelConfig()), timeout: parseInt(e.target.value) || 30000 } }))}
                min={5000} max={60000} step={1000}
                className="h-10 font-mono text-xs" />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-[var(--text-secondary)] block">{t('ai.config.maxRetries')}</label>
              <Input type="number" value={configs[modelKey]?.maxRetries ?? 3}
                onChange={(e) => setConfigs(prev => ({ ...prev, [modelKey]: { ...(prev[modelKey] || ConfigManager.getDefaultModelConfig()), maxRetries: parseInt(e.target.value) || 3 } }))}
                min={0} max={10}
                className="h-10 font-mono text-xs" />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-[var(--text-secondary)] block">
                {t('ai.config.mgmt.concurrencyLabel')}: {configs[modelKey]?.concurrencyLimit ?? 3}
              </label>
              <Slider value={configs[modelKey]?.concurrencyLimit ?? 3} min={1} max={10} step={1}
                onChange={(v) => setConfigs(prev => ({ ...prev, [modelKey]: { ...(prev[modelKey] || ConfigManager.getDefaultModelConfig()), concurrencyLimit: v } }))} />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button onClick={() => handleSave(modelKey)} disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold bg-primary-container text-primary-main hover:bg-primary-container transition-colors duration-150 disabled:opacity-50">
              {isSaving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              {t('ai.config.mgmt.saveConfig')}
            </button>
            <button onClick={() => handleReset(modelKey)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-normal border border-[var(--border-color)] bg-card text-[var(--text-secondary)] hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors duration-150">
              <Trash2 className="w-3.5 h-3.5" />{t('ai.config.reset')}
            </button>
            {msg && (
              <span className={`text-sm ${msg.type === 'success' ? 'text-success-700 dark:text-success-600' : 'text-error-600 dark:text-error-700'}`}>
                {msg.text}
              </span>
            )}
          </div>
        </div>
      </AccordionContent>
    </AccordionItem>
  );
}

// ════════════════════════════════════════════════════════════
// 第 3 层：高级配置
// ════════════════════════════════════════════════════════════
function AdvancedConfigSection() {
  const { t } = useTranslation()
  const { data: statusesRaw } = useQuery<Record<string, ModelStatus | undefined>>({
    queryKey: ['ai-model-status'],
    queryFn: () => ModelClient.getModelStatus(),
    staleTime: 30_000,
    retry: 1,
  });
  const statuses: Record<string, BackendModelStatus | undefined> = statusesRaw as Record<string, BackendModelStatus | undefined>;

  return (
    <section aria-label={t('ai.config.advancedConfig')} className="mb-4">
      <SectionHeader
        icon={<ShieldAlert className="w-5 h-5" />}
        iconBg="bg-warning-100 dark:bg-warning-300/25"
        iconColor="text-warning-600 dark:text-warning-700"
        title={t('ai.config.advancedConfig')}
        subtitle={t('ai.config.advancedConfigDesc')}
      />

      {/* Accordion 容器 — 与 StatCard 风格一致 */}
      <div className="rounded-xl border border-[var(--border-color)] bg-card shadow-sm overflow-hidden">
        <Accordion type="single" collapsible className="w-full">
          {ADVANCED_MODELS.map(({ key }) => (
            <ModelConfigRow key={key} modelKey={key} status={statuses?.[key] as BackendModelStatus | undefined} />
          ))}
        </Accordion>
      </div>

      <CompactionAndEventSourcing />
    </section>
  );
}

// 从本地事件日志单例采集真实统计（无后端端点可用）
function collectLocalEventStats() {
  const events = chatEventLog.length;
  return {
    session_count: 1,          // 当前前端只有一个活动会话日志
    total_events: events,
    db_size_kb: 0,             // 事件日志不持久化，无存储体积
    persisted: false,
  };
}

// ─── Compaction 与事件溯源 ────────────────────────────────
function CompactionAndEventSourcing() {
  const { t } = useTranslation();
  const [show, setShow] = useState(false);
  const [metrics, setMetrics] = useState<{ metrics: { totalCompactions: number; avgCompactionTime: number; avgLockWaitTime: number; lockTimeoutCount: number }; recentAlerts: { message: string; timestamp: number }[]; health: { status: string } }>(() => {
    try { return getDashboardData(); } catch { return { metrics: { totalCompactions: 0, avgCompactionTime: 0, avgLockWaitTime: 0, lockTimeoutCount: 0 }, recentAlerts: [], health: { status: 'healthy' } }; }
  });
  useEffect(() => {
    const unsub = compactionMonitor.onMetricsUpdate(() => { try { setMetrics(getDashboardData()); } catch { /* 指标更新失败时静默 */ } });
    return unsub;
  }, []);

  const [esData, setEsData] = useState(() => collectLocalEventStats());
  // 后端没有 /agent/session/stats 端点。此前 fetch 该地址必然 404，catch 后静默
  // 填 0，面板会显示"会话数 0 / 事件总数 0 / 存储 0.0 KB"并标注"IndexedDB 持久化"
  // —— 三个数字全假。改为从本地事件日志单例采集真实值。
  useEffect(() => chatEventLog.onChange(() => setEsData(collectLocalEventStats())), []);

  return (
    <div className="mt-4 rounded-xl border border-[var(--border-color)] bg-card shadow-sm overflow-hidden">
      <button onClick={() => setShow(!show)}
        className="w-full flex items-center justify-between px-5 py-3 text-sm font-semibold text-[var(--text-secondary)] hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors duration-150"
      >
        <div className="flex items-center gap-2.5">
          <Lock className="w-4 h-4 text-accent-500" />
          <span>{t('ai.config.compactionTitle')}</span>
          <span className="px-2 py-0.5 rounded-full text-xs font-normal bg-neutral-100 dark:bg-neutral-800 text-[var(--text-muted)]">{t('ai.config.advanced')}</span>
        </div>
        {show ? <ChevronUp className="w-4 h-4 text-[var(--text-muted)]" /> : <ChevronDown className="w-4 h-4 text-[var(--text-muted)]" />}
      </button>
      {show && (
        <div className="px-5 pb-5 pt-3 border-t border-[var(--border-color)] space-y-4">
          <p className="text-xs leading-relaxed text-[var(--text-muted)]">
            {t('ai.config.mgmt.compactionDesc')}
          </p>
          <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-4">
            {/* Compaction 指标 */}
            <div className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-[var(--border-color)]">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Lock className="w-3.5 h-3.5 text-accent-500" />
                  <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{t('ai.config.compactionMetrics')}</span>
                </div>
                <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                  metrics.health.status === 'healthy'
                    ? 'bg-success-100 dark:bg-success-300/25 text-success-700 dark:text-success-700'
                    : 'bg-warning-100 dark:bg-warning-300/25 text-warning-700 dark:text-warning-700'
                }`}>
                  {metrics.health.status === 'healthy' ? t('ai.config.mgmt.statusNormal') : t('ai.config.mgmt.statusAlert')}
                </span>
              </div>
              <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
                {[
                  { label: t('ai.config.totalCompactions'), value: metrics.metrics.totalCompactions, color: 'text-primary-700 dark:text-primary-700' },
                  { label: t('ai.config.avgCompactionTime'), value: `${Math.round(metrics.metrics.avgCompactionTime)}ms`, color: 'text-success-700 dark:text-success-600' },
                  { label: t('ai.config.mgmt.lockWait'), value: `${Math.round(metrics.metrics.avgLockWaitTime)}ms`, color: metrics.metrics.avgLockWaitTime > 500 ? 'text-error-600 dark:text-error-700' : 'text-warning-600 dark:text-warning-700' },
                  { label: t('ai.config.mgmt.timeoutCount'), value: metrics.metrics.lockTimeoutCount, color: metrics.metrics.lockTimeoutCount > 0 ? 'text-error-600 dark:text-error-700' : 'text-success-700 dark:text-success-600' },
                ].map(({ label, value, color }) => (
                  <div key={label} className="text-center p-3 rounded-xl bg-card border border-[var(--border-color)]">
                    <div className={`text-base font-semibold tabular-nums leading-none ${color}`}>{value}</div>
                  </div>
                ))}
              </div>
              {metrics.recentAlerts.length > 0 && (
                <div className="mt-4 space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] dark:text-[var(--text-muted)]">{t('ai.config.recentAlerts')}</div>
                  {metrics.recentAlerts.slice(0, 3).map((alert, idx) => (
                    <div key={idx} className="flex items-center gap-2.5 text-sm px-3 py-2 rounded-lg bg-warning-50 dark:bg-warning-300/15 border border-warning-200 dark:border-warning-800/40 text-warning-700 dark:text-warning-700">
                      <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                      <span className="flex-1 truncate">{alert.message}</span>
                      <span className="text-xs flex-shrink-0 text-[var(--text-muted)] dark:text-[var(--text-muted)]">
                        {new Date(alert.timestamp).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 事件溯源 */}
            <div className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-[var(--border-color)]">
              <div className="flex items-center gap-2 mb-4">
                <Database className="w-3.5 h-3.5 text-secondary-500" />
                <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{t('ai.config.eventSourceStats')}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  { label: t('ai.config.mgmt.sessionCount'), value: esData?.session_count ?? 0, color: 'text-primary-700 dark:text-primary-700' },
                  { label: t('ai.config.mgmt.totalEvents'), value: esData?.total_events ?? 0, color: 'text-success-700 dark:text-success-600' },
                  { label: t('ai.config.mgmt.storageSize'), value: `${(esData?.db_size_kb ?? 0).toFixed(1)} KB`, color: 'text-accent-600 dark:text-accent-700' },
                ].map(({ label, value, color }) => (
                  <div key={label} className="text-center p-3 rounded-xl bg-card border border-[var(--border-color)]">
                    <div className={`text-base font-semibold tabular-nums leading-none ${color}`}>{value}</div>
                    <div className="text-xs mt-1.5 leading-tight text-[var(--text-muted)]">{label}</div>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                <Zap className="w-3 h-3" />
                <span>
                  {t('ai.config.mgmt.inMemoryStats')}
                  {esData?.persisted === false && (
                    <span className="ml-1 text-warning-600 dark:text-warning-700">{t('ai.config.mgmt.notPersisted')}</span>
                  )}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════
// 主组件
// ════════════════════════════════════════════════════════════
export function ConfigManagementPanel() {
  const { t } = useTranslation();
  return (
    <div>
      <PageHeader />
      <ErrorBoundary moduleName={t('ai.config.modelHealth')}>
        <HealthDashboard />
      </ErrorBoundary>
      <ErrorBoundary moduleName={t('ai.config.defaultModel')}>
        <DefaultModelSection />
      </ErrorBoundary>
      <ErrorBoundary moduleName={t('ai.config.advancedConfig')}>
        <AdvancedConfigSection />
      </ErrorBoundary>
    </div>
  );
}
