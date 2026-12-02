/**
 * 模型配置管理面板 v7.0 (Enterprise Edition)
 *
 * v7.0 新增功能:
 * - 集成 AES-256-GCM 安全存储 (仅LLM模型)
 * - 双向自动同步机制
 * - 统一API Key管理入口
 * - 权限控制和操作审计
 */
import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import {
  Card,
  Input,
  Button,
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
  Slider,
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Switch,
} from '@/components/ui';
import {
  Settings,
  Save,
  RefreshCw,
  Trash2,
  Check,
  AlertTriangle,
  Lock,
  Unlock,
  Send,
  Download,
  Upload,
  Info,
  Shield,
  History,
  Clock,
} from 'lucide-react';
import { ConfigManager } from '@/utils/configManager';
import type { ModelType, ModelConfig } from '@/utils/configManager';
import { unifiedApiKeyManager } from '@/utils/unifiedApiKeyManager';
import { ModelClient } from '@/api/modelClient';
import { logger } from '@/utils/safeLogger';
import { useAuthStore } from '@/stores/auth';

interface ModelConfigPanelProps {
  className?: string;
  onConfigChange?: (modelType: ModelType, config: ModelConfig) => void;
}

export function ModelConfigPanel({ className, onConfigChange }: ModelConfigPanelProps) {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  const [activeTab, setActiveTab] = useState<ModelType>('formula_gpt');
  const [configs, setConfigs] = useState<Record<ModelType, ModelConfig>>({} as Record<ModelType, ModelConfig>);
  // LLM 专属：Provider 和 Model 选择
  const [llmProvider, setLlmProvider] = useState<string>('deepseek');
  const [llmModel, setLlmModel] = useState<string>('deepseek-chat');
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const [showPassword, setShowPassword] = useState(false);
  const [showAuditLog, setShowAuditLog] = useState(false);
  const [auditLogs, setAuditLogs] = useState<Array<{
    timestamp: string;
    action: string;
    userId: string;
    userRole: string;
    details?: Record<string, unknown>;
  }>>([]);

  // 获取认证状态和 token
  const { isAuthenticated } = useAuthStore();

  // v7.0: 安全存储模式 (仅LLM模型支持AES-256-GCM加密)
  const [useSecureStorage, setUseSecureStorage] = useState(() => {
    try {
      return localStorage.getItem('rmfood_use_secure_storage') === 'true';
    } catch {
      return false;
    }
  });

  // v7.0: 权限控制和审计日志
  const checkPermission = (): boolean => {
    try {
      // Token 通过 HttpOnly Cookie 存储，不检查 localStorage
      // 只需确认用户已通过 Zustand store 认证
      if (!isAuthenticated) {
        setError(`⚠️ ${t('ai.config.model.loginRequired')}`);
        logger.warn('未认证用户尝试访问配置管理');
        return false;
      }

      return true;
    } catch (e) {
      logger.error('权限检查失败:', e);
      return true; // 容错：允许继续操作
    }
  };

  const auditLog = (action: string, details: Record<string, unknown> = {}) => {
    try {
      const logEntry = {
        timestamp: new Date().toISOString(),
        action,
        userId: localStorage.getItem('user_id') || 'anonymous',
        userRole: localStorage.getItem('user_role') || 'unknown',
        ...details,
      };

      logger.info(`[审计日志] ${action}`, logEntry);

      const existingLogs = JSON.parse(localStorage.getItem('rmfood_config_audit_log') || '[]');
      existingLogs.push(logEntry);

      if (existingLogs.length > 100) {
        existingLogs.shift();
      }

      localStorage.setItem('rmfood_config_audit_log', JSON.stringify(existingLogs));
    } catch (e) {
      logger.warn('审计日志记录失败:', e);
    }
  };

  // 加载配置
  useEffect(() => {
    // eslint-disable-next-line react-hooks/immutability
    loadConfigs();
  }, []);

  // 从 localStorage 恢复 LLM Provider/Model 选择
  useEffect(() => {
    try {
      const stored = localStorage.getItem('rmfood_llm_provider');
      // eslint-disable-next-line react-hooks/immutability
      if (stored && llmProviderPresets[stored]) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setLlmProvider(stored);
        const preset = llmProviderPresets[stored];
        const storedModel = localStorage.getItem('rmfood_llm_model');
        if (storedModel && preset.models.includes(storedModel)) {
          setLlmModel(storedModel);
        } else {
          setLlmModel(preset.models[0]);
        }
      }
    } catch { /* 恢复 Provider 失败时静默 */ }
  }, []);

  // 保存 LLM Provider/Model 到 localStorage
  useEffect(() => {
    try {
      localStorage.setItem('rmfood_llm_provider', llmProvider);
      localStorage.setItem('rmfood_llm_model', llmModel);
    } catch { /* 持久化失败时静默 */ }
  }, [llmProvider, llmModel]);

  // LLM Provider 预设（与后端 PROVIDER_PRESETS 保持一致）
  const llmProviderPresets: Record<string, { label: string; baseUrl: string; models: string[] }> = {
    deepseek: {
      label: 'DeepSeek',
      baseUrl: 'https://api.deepseek.com/v1',
      models: ['deepseek-chat', 'deepseek-coder', 'deepseek-reasoner'],
    },
    openai: {
      label: 'OpenAI',
      baseUrl: 'https://api.openai.com/v1',
      models: ['gpt-4o', 'gpt-4o-mini', 'gpt-4-turbo', 'gpt-3.5-turbo'],
    },
    zhipu: {
      label: '智谱 AI',
      baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
      models: ['glm-4-plus', 'glm-4-air', 'glm-4-flash'],
    },
    qwen: {
      label: '通义千问',
      baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      models: ['qwen-plus', 'qwen-turbo', 'qwen-max'],
    },
    anthropic: {
      label: 'Anthropic',
      baseUrl: 'https://api.anthropic.com/v1',
      models: ['claude-opus-4-20250514', 'claude-sonnet-4-20250514', 'claude-haiku-4-20250514'],
    },
  };

  // 当 Provider 切换时，自动更新 baseUrl 和默认 Model
  const handleProviderChange = (provider: string) => {
    setLlmProvider(provider);
    const preset = llmProviderPresets[provider];
    if (preset) {
      // 更新 baseUrl 到 configs
      setConfigs(prev => ({
        ...prev,
        llm: {
          ...(prev.llm || ConfigManager.getDefaultModelConfig()),
          baseUrl: preset.baseUrl,
          apiKey: prev.llm?.apiKey || '',
        },
      }));
      // 如果当前 model 不在新 provider 的列表中，切换为第一个
      if (!preset.models.includes(llmModel)) {
        setLlmModel(preset.models[0]);
      }
    }
  };

  // 加载审计日志
  useEffect(() => {
    try {
      const logs = JSON.parse(localStorage.getItem('rmfood_config_audit_log') || '[]');
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setAuditLogs(logs);
    } catch {
      // ignore
    }
  }, [showAuditLog]);

  const clearAuditLog = useCallback(() => {
    localStorage.removeItem('rmfood_config_audit_log');
    setAuditLogs([]);
  }, []);

  // 自动隐藏成功/错误提示
  useEffect(() => {
    if (success || error) {
      const timer = setTimeout(() => {
        setSuccess(null);
        setError(null);
      }, 5000);
      return () => clearTimeout(timer);
    }
    return;
  }, [success, error]);

  const loadConfigs = () => {
    try {
      const loadedConfigs = ConfigManager.getModelConfigs();
      logger.info('[ModelConfigPanel] 加载配置:', { llmKeyLength: loadedConfigs.llm?.apiKey?.length, hasLlmKey: !!loadedConfigs.llm?.apiKey });
      setConfigs(loadedConfigs);
      setError(null);
      setValidationErrors({});
    } catch (err: any) {
      logger.error('[ModelConfigPanel] 加载配置失败:', err);
      setError(`${t('ai.config.model.loadConfigFailed')}: ${err.message}`);
    }
  };

  const validateApiKey = (apiKey: string, showErrors = true): boolean => {
    logger.info('[validateApiKey] 开始验证', { length: apiKey?.length, hasValue: !!apiKey, prefix: apiKey?.substring(0, 6) });

    if (!apiKey || apiKey.trim() === '') {
      if (showErrors) {
        setValidationErrors((prev) => ({ ...prev, apiKey: t('ai.config.model.apiKeyEmpty') }));
      }
      logger.warn('API密钥验证失败: 密钥为空');
      return false;
    }

    const trimmedKey = apiKey.trim();

    if (trimmedKey.length < 40) {
      if (showErrors) {
        setValidationErrors((prev) => ({
          ...prev,
          apiKey: t('ai.config.model.apiKeyTooShort', { length: trimmedKey.length }),
        }));
      }
      logger.warn(`API密钥验证失败: 长度不足 (${trimmedKey.length}/40)`);
      return false;
    }

    if (!trimmedKey.startsWith('sk-') && !trimmedKey.startsWith('Bearer ')) {
      logger.warn(`[validateApiKey] 密钥格式异常（不以 sk- 或 Bearer 开头）: ${trimmedKey.substring(0, 10)}...`);
    }

    if (showErrors) {
      setValidationErrors((prev) => {
        const newErrors = { ...prev };
        delete newErrors.apiKey;
        return newErrors;
      });
    }

    logger.info('API密钥验证通过', { length: trimmedKey.length, prefix: trimmedKey.substring(0, 6) + '...' });
    return true;
  };

  const handleConfigChange = (modelType: ModelType, key: string, value: any) => {
    setConfigs((prev) => ({
      ...prev,
      [modelType]: {
        ...prev[modelType],
        [key]: value,
      },
    }));

    // 实时验证 API 密钥
    if (key === 'apiKey') {
      validateApiKey(value);
    }
  };

  const handleSaveConfig = async (modelType: ModelType) => {
    try {
      // v7.0: 权限检查
      if (!checkPermission()) {
        return;
      }

      // 验证 API 密钥
      const apiKey = configs[modelType]?.apiKey || '';
      if (!validateApiKey(apiKey)) {
        return;
      }

      setIsSaving(true);
      setError(null);

      auditLog('保存配置', { modelType, hasApiKey: !!apiKey, keyLength: apiKey?.length });
      setSuccess(null);

      const config = configs[modelType];

      // 保存到 ConfigManager (传统存储)
      logger.info('[ModelConfigPanel] 保存前配置:', { modelType, apiKeyLength: config.apiKey?.length, hasKey: !!config.apiKey });
      ConfigManager.setModelConfig(modelType, config);
      // 立即验证持久化
      const verify = ConfigManager.getModelConfig(modelType);
      logger.info('[ModelConfigPanel] 保存后验证:', { modelType, verifiedKeyLength: verify.apiKey?.length, hasKey: !!verify.apiKey });

      // v7.0: 当保存 LLM 模型配置时，根据安全模式决定是否同步到安全存储
      if (modelType === 'llm' && apiKey.length >= 20) {
        if (useSecureStorage) {
          try {
            const syncResults = await unifiedApiKeyManager.syncToAll(apiKey, 'deepseek');
            const successCount = syncResults.filter((r) => r.success).length;
            logger.info(`✅ API Key 已同步到 ${successCount}/2 个存储位置（安全模式已启用）`);

            if (successCount === 2) {
              setSuccess(t('ai.config.model.savedEncrypted'));
            } else if (successCount === 1) {
              setSuccess(t('ai.config.model.savedPartialSync'));
            }
          } catch (syncError) {
            logger.warn('⚠️ 同步到安全存储失败（已回退到传统存储）:', syncError);
            setSuccess(t('ai.config.model.savedTraditional'));
          }
        } else {
          logger.info('ℹ️ 安全模式未启用，API Key 仅保存到传统存储');
          setSuccess(t('ai.config.model.savedSuggestSecure'));
        }
      } else if (modelType === 'llm') {
        setSuccess(t('ai.config.model.savedKeyTooShort'));
      } else {
        setSuccess(t('ai.config.model.savedSuccess'));
      }

      // 当保存 LLM 或 FormulaGPT 模型配置时，更新后端配置
      // D-3 收敛：LLM 改走用户级密钥通道（saveUserLlmKey，普通用户可用），
      // 避免旧全局端点 POST /models/config（ADMIN-only）与三套入口打架。
      let backendSyncError: string | null = null;
      if (modelType === 'formula_gpt' || modelType === 'llm') {
        try {
          if (modelType === 'llm') {
            // 用户级密钥通道：无需管理员，写入当前用户的个人 SystemConfig
            const r = await ConfigManager.saveUserLlmKey({
              provider: llmProvider || 'deepseek',
              apiKey: config.apiKey || '',
              baseUrl: config.baseUrl || llmProviderPresets[llmProvider]?.baseUrl || 'https://api.deepseek.com/v1',
              model: llmModel,
            });
            if (r.success) {
              logger.info('✅ 个人 LLM 密钥已保存到后端');
            } else {
              backendSyncError = r.message || t('ai.config.model.personalKeySaveFailed');
            }
          } else {
            // formula_gpt 仍走全局有参端点（ADMIN）
            const csrfToken = document.cookie.match(/(^| )csrf_token=([^;]+)/)?.[2] || '';
            const response = await fetch('/api/v1/ai/models/config/formula_gpt', {
              method: 'POST',
              credentials: 'include',
              headers: {
                'Content-Type': 'application/json',
                ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
              },
              body: JSON.stringify({
                model_type: 'formula_gpt',
                provider: 'deepseek',
                api_key: config.apiKey,
                base_url: config.baseUrl || 'https://api.deepseek.com/v1',
                model: 'deepseek-chat',
                max_tokens: 4096,
                temperature: 0.7,
              }),
            });
            if (response.ok) {
              const data = await response.json();
              logger.info('✅ 更新后端配置成功:', data);
            } else if (response.status === 401) {
              backendSyncError = t('ai.config.model.tokenExpired');
            } else {
              const errorData = await response.json().catch(() => ({}));
              backendSyncError = `${t('ai.config.model.backendUpdateFailed')} (${response.status}): ${errorData?.detail || t('ai.config.model.unknownError')}`;
            }
          }
        } catch (apiError: any) {
          backendSyncError = `${t('ai.config.model.backendUnreachable')} (${apiError?.message || t('ai.config.model.networkError')})`;
          logger.warn('[ModelConfigPanel] ℹ️ 后端配置更新不可达，前端配置已成功保存');
        }
      }

      // 主动刷新模型状态，确保配置更新后能立即获取最新状态
      try {
        await queryClient.refetchQueries({ queryKey: ['ai-model-status'] });
      } catch {
        // 忽略刷新失败
      }

      if (onConfigChange) {
        onConfigChange(modelType, config);
      }

      // 构建清晰的保存结果信息
      const parts = [t('ai.config.model.localSaved', { modelType })];
      if (backendSyncError) {
        if (backendSyncError.includes('403')) {
          parts.push(t('ai.config.model.backend403'));
        } else {
          parts.push(`${t('ai.config.model.backendSyncFailed')}: ${backendSyncError}`);
        }
      } else {
        parts.push(t('ai.config.model.backendSynced'));
      }
      setSuccess(parts.join('\n'));
    } catch (err: any) {
      setError(`${t('ai.config.model.saveConfigFailed')}: ${err.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetConfig = (modelType: ModelType) => {
    try {
      auditLog('重置配置', { modelType });
      ConfigManager.resetModelConfig(modelType);
      loadConfigs();
      setError(null);
      setSuccess(t('ai.config.model.configReset'));
    } catch (err: any) {
      setError(`${t('ai.config.model.resetConfigFailed')}: ${err.message}`);
    }
  };

  const testModelConnection = async (modelType: ModelType) => {
    try {
      auditLog('测试连接', { modelType });
      logger.info(`开始测试模型连接: ${modelType}`);

      let apiKey = configs[modelType]?.apiKey || '';

      logger.debug('当前配置中的API密钥状态', {
        hasApiKey: !!apiKey,
        keyLength: apiKey?.length,
        configExists: !!configs[modelType],
      });

      if (!apiKey || apiKey.trim() === '') {
        try {
          const savedConfigs = ConfigManager.getModelConfigs();
          apiKey = savedConfigs[modelType]?.apiKey || '';
          logger.info('从ConfigManager获取密钥结果', { hasApiKey: !!apiKey, length: apiKey?.length });
        } catch (configError) {
          logger.error('从ConfigManager获取配置失败:', configError);
        }
      }

      if (!apiKey || apiKey.trim() === '') {
        const errorMsg =
          t('ai.config.model.apiKeyNotConfigured');
        setError(errorMsg);
        throw new Error(errorMsg);
      }

      const validationResult = validateApiKey(apiKey);
      if (!validationResult) {
        const currentError = validationErrors.apiKey || t('ai.config.model.apiKeyInvalid');
        const detailedError = t('ai.config.model.apiKeyValidationFailed', { error: currentError });
        setError(detailedError);
        throw new Error(detailedError);
      }

      setIsLoading(true);
      setError(null);
      setSuccess(null);

      // 🔧 验活前用用户级密钥通道做一次真实调用（testUserLlmKey，不写库），
      // 替代旧全局端点 POST /models/config（ADMIN-only）的误用。
      let syncError: string | null = null;
      if (modelType === 'llm') {
        try {
          const currentConfig = configs[modelType] || ConfigManager.getModelConfig('llm');

          if (!currentConfig?.apiKey || currentConfig.apiKey.trim() === '') {
            syncError = t('ai.config.model.apiKeyRequiredForTest');
          } else {
            logger.info('🔄 通过用户级密钥通道验活...');
            const testResult = await ConfigManager.testUserLlmKey({
              provider: llmProvider || 'deepseek',
              apiKey: currentConfig.apiKey,
              baseUrl: currentConfig.baseUrl || llmProviderPresets[llmProvider]?.baseUrl || 'https://api.deepseek.com/v1',
              model: llmModel,
            });
            if (testResult.success) {
              logger.info('✅ 用户级密钥验活通过');
            } else {
              syncError = testResult.detail || t('ai.config.model.verificationFailedCheckKey');
              logger.warn('[ModelConfigPanel] 验活失败:', syncError);
            }
          }
        } catch (syncErr) {
          syncError = `${t('ai.config.model.verificationFailed')}: ${syncErr instanceof Error ? syncErr.message : t('ai.config.model.unknownError')}`;
          logger.warn('验活失败（将继续测试）:', syncErr);
        }
      }

      // 刷新模型状态
      try {
        await queryClient.refetchQueries({ queryKey: ['ai-model-status'] });
      } catch {
        // 忽略刷新失败
      }

      // 获取最新状态
      const status = await ModelClient.getModelStatus();
      const modelState = status[modelType];
      logger.info(`模型 ${modelType} 状态:`, modelState);

      if (syncError) {
        setError(`${t('ai.config.model.syncErrorLocalSaved')}\n\n${syncError}`);
        setIsLoading(false);
        return modelState;
      }

      if (modelState?.status === 'active') {
        setSuccess(t('ai.config.model.connectionTestSuccess'));
        logger.info('连接测试成功');
      } else if (modelState?.status === 'unconfigured') {
        setError(`${t('ai.config.model.modelNotConfigured')}\n\n${t('ai.config.model.currentState')}: ${modelState?.note || t('ai.config.model.notConfigured')}`);
        logger.warn('模型状态: unconfigured');
      } else if (modelState?.status === 'error') {
        setError(`${t('ai.config.model.backendServiceError')}\n\n${modelState?.note || ''}${modelState?.suggestion ? `\n${t('ai.config.model.suggestion')}: ${modelState.suggestion}` : ''}`);
      } else {
        setError(`${t('ai.config.model.statusAbnormal', { status: modelState?.status || 'unknown' })}\n${t('ai.config.model.details')}: ${modelState?.note || t('ai.config.model.none')}`);
      }

      return modelState;
    } catch (err: any) {
      let errorMessage = err.message || t('ai.config.model.unknownError');

      // 确保 errorMessage 是字符串类型
      if (typeof errorMessage !== 'string') {
        errorMessage = String(errorMessage);
      }

      logger.error(`测试连接失败 [${modelType}]:`, errorMessage);

      if (!errorMessage.includes(t('ai.config.model.apiKeyWord')) && !errorMessage.includes('401') && !errorMessage.includes('429')) {
        setError(
          `${t('ai.config.model.testConnectionFailed')}: ${errorMessage}\n\n${t('ai.config.model.possibleCauses')}`,
        );
      }

      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  // 导出配置
  const handleExportConfig = () => {
    try {
      const configStr = ConfigManager.exportConfig();
      const blob = new Blob([configStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `rmfood-config-${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setSuccess(t('ai.config.model.exportSuccess'));
    } catch (err: any) {
      setError(`${t('ai.config.model.exportFailed')}: ${err.message}`);
    }
  };

  // 导入配置
  const handleImportConfig = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (file) {
        const reader = new FileReader();
        reader.onload = (event) => {
          try {
            const configStr = event.target?.result as string;
            const success = ConfigManager.importConfig(configStr);
            if (success) {
              loadConfigs();
              setSuccess(t('ai.config.model.importSuccess'));
            } else {
              setError(`${t('ai.config.model.importFailed')}: ${t('ai.config.model.invalidConfigFile')}`);
            }
          } catch (err: any) {
            setError(`${t('ai.config.model.importFailed')}: ${err.message}`);
          }
        };
        reader.readAsText(file);
      }
    };
    input.click();
  };

  // 应用模型配置模板
  const applyModelTemplate = (modelType: ModelType) => {
    try {
      const template = modelTemplates[modelType as keyof typeof modelTemplates];
      if (template) {
        const currentConfig = configs[modelType] || ConfigManager.getDefaultModelConfig();
        const newConfig = {
          ...currentConfig,
          ...template.config,
        };

        setConfigs((prev) => ({
          ...prev,
          [modelType]: newConfig,
        }));

        setSuccess(t('ai.config.model.templateApplied', { name: template.name }));
      } else {
        setError(t('ai.config.model.noTemplateAvailable'));
      }
    } catch (err: any) {
      setError(`${t('ai.config.model.applyTemplateFailed')}: ${err.message}`);
    }
  };

  // 模型配置模板
  const modelTemplates = {
    formula_gpt: {
      name: 'FormulaGPT',
      description: '配方生成模型',
      config: {
        baseUrl: 'https://api.deepseek.com/v1',
        timeout: 30000,
        maxRetries: 3,
        concurrencyLimit: 3,
      },
    },
    llm: {
      name: 'LLM',
      description: '大语言模型',
      config: {
        baseUrl: 'https://api.deepseek.com/v1',
        timeout: 60000,
        maxRetries: 3,
        concurrencyLimit: 3,
      },
    },
    synergy_net: {
      name: 'SynergyNet',
      description: '协同分析模型',
      config: {
        baseUrl: 'https://api.deepseek.com/v1',
        timeout: 45000,
        maxRetries: 3,
        concurrencyLimit: 2,
      },
    },
    safety_checker: {
      name: 'SafetyChecker',
      description: '安全检查模型',
      config: {
        baseUrl: 'https://api.deepseek.com/v1',
        timeout: 20000,
        maxRetries: 2,
        concurrencyLimit: 5,
      },
    },
    taste_predictor: {
      name: 'TastePredictor',
      description: '口感预测模型',
      config: {
        baseUrl: 'https://api.deepseek.com/v1',
        timeout: 30000,
        maxRetries: 3,
        concurrencyLimit: 3,
      },
    },
    stability_model: {
      name: 'StabilityModel',
      description: '稳定性预测模型',
      config: {
        baseUrl: 'https://api.deepseek.com/v1',
        timeout: 60000,
        maxRetries: 3,
        concurrencyLimit: 2,
      },
    },
  };

  const modelTabs = [
    { value: 'formula_gpt', label: 'FormulaGPT', description: 'ai.config.model.tabDesc.formulaGpt' },
    { value: 'llm', label: 'LLM', description: 'ai.config.model.tabDesc.llm' },
    { value: 'synergy_net', label: 'SynergyNet', description: 'ai.config.model.tabDesc.synergyNet' },
    { value: 'safety_checker', label: 'SafetyChecker', description: 'ai.config.model.tabDesc.safetyChecker' },
    { value: 'taste_predictor', label: 'TastePredictor', description: 'ai.config.model.tabDesc.tastePredictor' },
    { value: 'stability_model', label: 'StabilityModel', description: 'ai.config.model.tabDesc.stabilityModel' },
  ] as const;

  return (
    <Card className={`p-6 ${className}`}>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <Settings className="w-5 h-5 text-primary-500" />
            {t('ai.config.model.title')}
          </h2>
          <p className="text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mt-1">{t('ai.config.model.subtitle')}</p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={handleExportConfig}
            icon={<Download className="w-4 h-4" />}
            title={t('ai.config.model.exportTitle')}
          >
            {t('ai.config.model.export')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleImportConfig}
            icon={<Upload className="w-4 h-4" />}
            title={t('ai.config.model.importTitle')}
          >
            {t('ai.config.model.import')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={loadConfigs}
            icon={<RefreshCw className="w-4 h-4" />}
            title={t('ai.config.model.refreshTitle')}
          >
            {t('ai.config.model.refresh')}
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="destructive" className="mb-6">
          <AlertTriangle className="w-4 h-4" />
          <AlertTitle>{t('ai.config.model.error')}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {success && (
        <Alert
          variant="default"
          className="mb-6 bg-success-50 border-success-200 text-success-700 dark:bg-success-500/10 dark:border-success-500/20 dark:text-success-600"
        >
          <Check className="w-4 h-4 text-success-500" />
          <AlertTitle>{t('ai.config.model.success')}</AlertTitle>
          <AlertDescription>{success}</AlertDescription>
        </Alert>
      )}

      {/* localStorage 状态指示器 */}
      {configs[activeTab]?.apiKey && (
        <div className="mb-4 p-3 rounded-lg bg-success-50 dark:bg-success-300/20 border border-success-200 dark:border-success-800/40">
          <p className="text-xs text-success-700 dark:text-success-700 flex items-center gap-2">
            <Check className="w-3 h-3" />
            {t('ai.config.model.localKeySaved', { length: configs[activeTab].apiKey.length })}
          </p>
        </div>
      )}
      {!configs[activeTab]?.apiKey && activeTab === 'llm' && (
        <div className="mb-4 p-3 rounded-lg bg-warning-50 dark:bg-warning-300/20 border border-warning-200 dark:border-warning-800/40">
          <p className="text-xs text-warning-700 dark:text-warning-700">
            ⚠️ {t('ai.config.model.noKeyInLlm')}
          </p>
        </div>
      )}

      {/* 交叉引导文案 */}
      <div className="mb-6 p-4 rounded-lg bg-warning-50 dark:bg-warning-300/15 border border-warning-200 dark:border-warning-800/40">
        <p className="text-sm font-medium text-warning-700 dark:text-warning-700 mb-2 flex items-center gap-1">
          <Info className="w-4 h-4" />
          {t('ai.config.model.advancedPrefix')}<strong>{t('ai.config.model.advancedConfigName')}</strong>{t('ai.config.model.advancedSuffix')}
        </p>
        <ul className="text-xs text-warning-600 dark:text-warning-700 space-y-1 list-disc list-inside mb-2">
          <li>✅ {t('ai.config.model.advMultiModel')}</li>
          <li>✅ {t('ai.config.model.advParams')}</li>
          <li>✅ {t('ai.config.model.advFineControl')}</li>
        </ul>
        <div className="flex items-center justify-between mt-3 pt-3 border-t border-warning-200 dark:border-warning-800/40">
          <p className="text-xs text-warning-500 dark:text-warning-700">
            📌 {t('ai.config.model.quickStartPrefix')}<strong>{t('ai.config.model.quickStartPage')}</strong>{t('ai.config.model.quickStartSuffix')}
          </p>
          <Button
            size="sm"
            variant="outline"
            onClick={async () => {
              const result = await unifiedApiKeyManager.migrateToSecureStorage();
              if (result.migrated) {
                setSuccess(result.message);
                loadConfigs(); // 刷新显示
              } else {
                setError(result.message);
              }
            }}
            icon={<Shield className="w-3 h-3" />}
          >
            {t('ai.config.model.upgradeSecureStorage')}
          </Button>
        </div>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(value) => {
          setActiveTab(value as ModelType);
          setValidationErrors({});
        }}
      >
        <TabsList className="mb-6">
          {modelTabs.map((tab) => (
            <TabsTrigger
              key={tab.value}
              value={tab.value}
              className="data-[state=active]:bg-primary-container data-[state=active]:text-primary-main"
            >
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>

        {modelTabs.map((tab) => (
          <TabsContent key={tab.value} value={tab.value}>
            <div className="space-y-6">
              <div className="p-4 rounded-lg bg-primary-50 dark:bg-primary-300/15 border border-primary-200 dark:border-primary-800/40">
                <h3 className="font-medium text-primary-700 dark:text-primary-700 mb-2">{tab.label}</h3>
                <p className="text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t(tab.description)}</p>
              </div>

              <div className="space-y-4">
                {tab.value === 'llm' && (
                  <div className="p-3 rounded-lg bg-gradient-to-r from-secondary-50 to-accent-50 dark:from-secondary-900/20 dark:to-accent-900/20 border border-secondary-200 dark:border-secondary-800/40">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <Shield className="w-5 h-5 text-secondary-600 dark:text-secondary-700" />
                        <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300 cursor-pointer">
                          {t('ai.config.model.enableSecureStorage')}
                        </label>
                      </div>
                      <Switch
                        checked={useSecureStorage}
                        onCheckedChange={(checked) => {
                          setUseSecureStorage(checked);
                          try {
                            localStorage.setItem('rmfood_use_secure_storage', String(checked));
                            logger.info(`安全存储模式: ${checked ? '已启用' : '已禁用'}`);
                          } catch (e) {
                            logger.error('保存安全存储设置失败:', e);
                          }
                        }}
                      />
                    </div>
                    {useSecureStorage && (
                      <p className="text-xs text-secondary-600 dark:text-secondary-700 mt-2 ml-7">
                        ✨ {t('ai.config.model.secureStorageHint')}
                      </p>
                    )}
                  </div>
                )}

                {tab.value === 'llm' && (
                  <>
                    <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-4">
                      {/* Provider 选择 */}
                      <div className="space-y-2">
                        <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Provider</label>
                        <select
                          value={llmProvider}
                          onChange={(e) => handleProviderChange(e.target.value)}
                          className="w-full h-10 px-3 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-sm text-neutral-700 dark:text-neutral-300 outline-none focus:ring-2 focus:ring-primary-500"
                        >
                          {Object.entries(llmProviderPresets).map(([key, preset]) => (
                            <option key={key} value={key}>{preset.label}</option>
                          ))}
                        </select>
                      </div>
                      {/* Model 选择 */}
                      <div className="space-y-2">
                        <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Model</label>
                        <select
                          value={llmModel}
                          onChange={(e) => setLlmModel(e.target.value)}
                          className="w-full h-10 px-3 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-sm text-neutral-700 dark:text-neutral-300 outline-none focus:ring-2 focus:ring-primary-500"
                        >
                          {llmProviderPresets[llmProvider]?.models.map((m) => (
                            <option key={m} value={m}>{m}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    {/* API 密钥 */}
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ai.config.model.apiKeyLabel')}</label>
                      <div className="relative">
                        <Input
                          type={showPassword ? 'text' : 'password'}
                          value={configs[tab.value]?.apiKey || ''}
                          onChange={(e) => handleConfigChange(tab.value, 'apiKey', e.target.value)}
                          placeholder={`${t('ai.config.model.apiKeyPlaceholderPrefix')} ${llmProviderPresets[llmProvider]?.label || 'LLM'} ${t('ai.config.model.apiKeyPlaceholderSuffix')}`}
                          className={`w-full ${validationErrors.apiKey ? 'border-danger-300 dark:border-danger-500' : ''}`}
                        />
                        <button
                          type="button"
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300"
                          onClick={() => setShowPassword(!showPassword)}
                        >
                          {showPassword ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                        </button>
                      </div>
                      {validationErrors.apiKey && (
                        <p className="text-xs text-danger-600 dark:text-danger-600">{validationErrors.apiKey}</p>
                      )}
                      <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                        {llmProvider === 'deepseek' && t('ai.config.model.getKey.deepseek')}
                        {llmProvider === 'openai' && t('ai.config.model.getKey.openai')}
                        {llmProvider === 'zhipu' && t('ai.config.model.getKey.zhipu')}
                        {llmProvider === 'qwen' && t('ai.config.model.getKey.qwen')}
                        {llmProvider === 'anthropic' && t('ai.config.model.getKey.anthropic')}
                      </p>
                    </div>
                    {/* Base URL */}
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ai.config.model.baseUrlLabel')}</label>
                      <Input
                        value={configs[tab.value]?.baseUrl || llmProviderPresets[llmProvider]?.baseUrl || ''}
                        onChange={(e) => handleConfigChange(tab.value, 'baseUrl', e.target.value)}
                        placeholder={t('ai.config.model.baseUrlPlaceholder')}
                        className="w-full"
                      />
                      <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                        {t('ai.config.model.currentDefault')}: {llmProviderPresets[llmProvider]?.baseUrl || 'https://api.deepseek.com/v1'}
                      </p>
                    </div>
                  </>
                )}
                {tab.value !== 'llm' && (
                  <>
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ai.config.model.apiKeyLabel')}</label>
                      <div className="relative">
                        <Input
                          type={showPassword ? 'text' : 'password'}
                          value={configs[tab.value]?.apiKey || ''}
                          onChange={(e) => handleConfigChange(tab.value, 'apiKey', e.target.value)}
                          placeholder={t('ai.config.model.apiKeyPlaceholder')}
                          className={`w-full ${validationErrors.apiKey ? 'border-danger-300 dark:border-danger-500' : ''}`}
                        />
                        <button
                          type="button"
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300"
                          onClick={() => setShowPassword(!showPassword)}
                        >
                          {showPassword ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                        </button>
                      </div>
                      {validationErrors.apiKey && (
                        <p className="text-xs text-danger-600 dark:text-danger-600">{validationErrors.apiKey}</p>
                      )}
                      <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('ai.config.model.apiKeyOptional')}</p>
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ai.config.model.baseUrlLabel')}</label>
                      <Input
                        value={configs[tab.value]?.baseUrl || ''}
                        onChange={(e) => handleConfigChange(tab.value, 'baseUrl', e.target.value)}
                        placeholder={t('ai.config.model.baseUrlPlaceholder')}
                        className="w-full"
                      />
                      <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('ai.config.model.baseUrlBlankDefault')}</p>
                    </div>
                  </>
                )}

                <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ai.config.model.timeoutLabel')}</label>
                    <Input
                      type="number"
                      value={configs[tab.value]?.timeout || 30000}
                      onChange={(e) => handleConfigChange(tab.value, 'timeout', parseInt(e.target.value) || 30000)}
                      min="5000"
                      max="60000"
                      className="w-full"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ai.config.model.maxRetriesLabel')}</label>
                    <Input
                      type="number"
                      value={configs[tab.value]?.maxRetries || 3}
                      onChange={(e) => handleConfigChange(tab.value, 'maxRetries', parseInt(e.target.value) || 3)}
                      min="0"
                      max="10"
                      className="w-full"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('ai.config.model.concurrencyLabel')}</label>
                  <Slider
                    value={configs[tab.value]?.concurrencyLimit ?? 3}
                    min={1}
                    max={10}
                    step={1}
                    onChange={(value) => handleConfigChange(tab.value, 'concurrencyLimit', value)}
                    className="w-full"
                  />
                  <div className="flex justify-between text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
                    <span>1</span>
                    <span>{configs[tab.value]?.concurrencyLimit ?? 3}</span>
                    <span>10</span>
                  </div>
                </div>
              </div>

              <div className="flex gap-3">
                <Button
                  onClick={() => handleSaveConfig(tab.value)}
                  loading={isSaving}
                  icon={<Save className="w-4 h-4" />}
                  className="flex-1"
                >
                  {t('ai.config.model.saveConfig')}
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => applyModelTemplate(tab.value)}
                  icon={<RefreshCw className="w-4 h-4" />}
                >
                  {t('ai.config.model.applyTemplate')}
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => handleResetConfig(tab.value)}
                  icon={<Trash2 className="w-4 h-4" />}
                >
                  {t('ai.config.model.reset')}
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => testModelConnection(tab.value)}
                  loading={isLoading}
                  icon={<Send className="w-4 h-4" />}
                >
                  {t('ai.config.model.testConnection')}
                </Button>
              </div>
            </div>
          </TabsContent>
        ))}
      </Tabs>

      {/* 审计日志面板 */}
      <div className="mt-4">
        <button
          onClick={() => setShowAuditLog((v) => !v)}
          className="flex items-center gap-2 text-sm font-medium text-neutral-600 dark:text-neutral-400 hover:text-primary-700 dark:hover:text-primary-600 transition-colors"
        >
          <History className="w-4 h-4" />
          {t('ai.config.model.auditLogTitle')}
          {auditLogs.length > 0 && (
            <Badge variant="neutral" className="text-xs">{auditLogs.length}</Badge>
          )}
        </button>
        {showAuditLog && (
          <div className="mt-3 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900/30 max-h-80 overflow-y-auto">
            {auditLogs.length === 0 ? (
              <p className="text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] text-center py-4">{t('ai.config.model.noAuditRecords')}</p>
            ) : (
              <>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{t('ai.config.model.recentRecords', { count: auditLogs.length })}</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-xs h-7 px-2"
                    onClick={clearAuditLog}
                  >
                    <Trash2 className="w-3 h-3 mr-1" />
                    {t('ai.config.model.clearLog')}
                  </Button>
                </div>
                <div className="space-y-2">
                  {auditLogs.slice(0, 20).map((log, i) => (
                    <div
                      key={i}
                      className="flex items-start gap-3 p-2.5 rounded-lg bg-white dark:bg-neutral-800 border border-neutral-100 dark:border-neutral-700 text-xs"
                    >
                      <Clock className="w-3.5 h-3.5 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] flex-shrink-0 mt-0.5" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-neutral-700 dark:text-neutral-300">{log.action}</span>
                          <span className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">·</span>
                          <span className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{log.userId}</span>
                          <span className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">·</span>
                          <Badge variant="neutral" className="text-xs">{log.userRole}</Badge>
                        </div>
                        <div className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mt-0.5">
                          {new Date(log.timestamp).toLocaleString('zh-CN')}
                        </div>
                        {log.details && Object.keys(log.details).length > 0 && (
                          <div className="mt-1 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] font-mono break-all">
                            {JSON.stringify(log.details)}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

export default ModelConfigPanel;
