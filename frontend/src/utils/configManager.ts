import { logger } from '@/utils/safeLogger';

/**
 * 统一配置管理模块
 * 用于管理API密钥和模型配置的集中存储和管理
 */

// 配置类型定义
export interface ApiKey {
  id: string;
  name: string;
  key: string;
  status: 'active' | 'expired' | 'expiring';
  created_at: string;
  expires_at: string;
  permissions: string[];
}

// 加密工具函数
const encrypt = (text: string): string => {
  try {
    return btoa(unescape(encodeURIComponent(text)));
  } catch (error) {
    logger.error('Encryption failed:', error);
    return text;
  }
};

const decrypt = (text: string): string => {
  try {
    if (!text || typeof text !== 'string') {
      return '';
    }
    try {
      return decodeURIComponent(escape(atob(text)));
    } catch {
      return text;
    }
  } catch (error) {
    logger.error('Decryption failed:', error);
    return '';
  }
};

// 检测存储值是否已是 base64 编码（仅用于 rmfood_api_keys 导入幂等；
// 模型配置的 apiKey 已不再落盘，见 migrateLegacyLocalSecrets）
const isLikelyBase64 = (value: string): boolean => {
  if (!value || value.length < 4) return false;
  return /^[A-Za-z0-9+/]+={0,2}$/.test(value);
};

export interface SyncToBackendResult {
  success: boolean
  /** 后端运行时 LLM 服务是否已激活（密钥真正生效的标志） */
  llmActive?: boolean
  /** 后端运行时是否检测到密钥 */
  llmKeyConfigured?: boolean
  /** 403 权限不足（非管理员调用全局端点） */
  forbidden?: boolean
  /** 401 未认证 / token 过期 */
  unauthorized?: boolean
}

export interface ModelConfig {
  apiKey: string;
  baseUrl: string;
  timeout: number;
  maxRetries: number;
  concurrencyLimit: number;
  model?: string;
  provider?: string;
  temperature?: number;
  maxTokens?: number;
  [key: string]: any;
}

export type ModelType = 'formula_gpt' | 'synergy_net' | 'safety_checker' | 'taste_predictor' | 'stability_model' | 'llm' | 'peptide_scorer';

export interface ConfigVersion {
  version: string;
  timestamp: string;
  changes: string;
  config: any;
}

// 配置存储键名
const STORAGE_KEYS = {
  API_KEYS: 'rmfood_api_keys',
  MODEL_CONFIGS: 'rmfood_model_configs',
  CONFIG_VERSIONS: 'rmfood_config_versions',
};

// ─────────────────────────────────────────────────────────────
// 安全修复 R-1：前端不再持久化 API Key
//   - 历史版本曾把 LLM 密钥（可逆 Base64 / RMF:2: AES 值 / 明文）写入 localStorage；
//     本模块初始化时执行一次幂等清理：删除 apiKey 字段，仅保留非机密配置。
//   - 读取路径一律返回空字符串，绝不回显旧值。
//   - 密钥只允许存在于组件 state（本次会话）或后端 user-key 通道。
// ─────────────────────────────────────────────────────────────

/** 删除记录中的指定机密字段，返回浅拷贝（不修改调用方对象） */
function stripSecretField<T extends Record<string, unknown>>(record: T, field: 'apiKey' | 'key'): T {
  const copy: Record<string, unknown> = { ...record };
  delete copy[field];
  return copy as T;
}

/** 剥离模型配置中的 apiKey（含历史 RMF:2: 加密值），仅保留非机密字段 */
function stripApiKey<T extends Record<string, unknown>>(config: T): Omit<T, 'apiKey'> {
  return stripSecretField(config, 'apiKey') as unknown as Omit<T, 'apiKey'>;
}

let _legacySecretsMigrationDone = false;

/**
 * 一次性清理 localStorage 中的历史密钥残留（幂等）。
 * - rmfood_model_configs：删除每个模型配置的 apiKey（Base64 / RMF:2: / 明文一并清除）
 * - rmfood_config_versions：删除版本快照中的 apiKey 与 apiKeys[].key
 * 重复执行不会报错；仅在确实清除了内容时写一条日志，避免日志刷屏。
 */
export function migrateLegacyLocalSecrets(): void {
  if (_legacySecretsMigrationDone) return;
  _legacySecretsMigrationDone = true;
  let configsScrubbed = 0;
  let versionsScrubbed = 0;

  try {
    const stored = localStorage.getItem(STORAGE_KEYS.MODEL_CONFIGS);
    if (stored) {
      const parsed = JSON.parse(stored) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object') {
        const cleaned: Record<string, unknown> = {};
        Object.entries(parsed).forEach(([type, cfg]) => {
          if (cfg && typeof cfg === 'object' && Object.prototype.hasOwnProperty.call(cfg, 'apiKey')) {
            cleaned[type] = stripApiKey(cfg as Record<string, unknown>);
            configsScrubbed += 1;
          } else {
            cleaned[type] = cfg;
          }
        });
        if (configsScrubbed > 0) {
          localStorage.setItem(STORAGE_KEYS.MODEL_CONFIGS, JSON.stringify(cleaned));
        }
      }
    }
  } catch (error) {
    logger.error('[ConfigManager] 清理本地模型密钥失败:', error);
  }

  try {
    const storedVersions = localStorage.getItem(STORAGE_KEYS.CONFIG_VERSIONS);
    if (storedVersions) {
      const versions = JSON.parse(storedVersions) as Array<Record<string, any>>;
      if (Array.isArray(versions)) {
        versions.forEach((version) => {
          const cfg = version?.config;
          if (!cfg || typeof cfg !== 'object') return;
          if (Array.isArray(cfg.apiKeys)) {
            cfg.apiKeys = cfg.apiKeys.map((item: Record<string, unknown>) => {
              if (item && typeof item === 'object' && 'key' in item) {
                versionsScrubbed += 1;
                return stripSecretField(item, 'key');
              }
              return item;
            });
          }
          if (cfg.modelConfigs && typeof cfg.modelConfigs === 'object') {
            const cleanedConfigs: Record<string, unknown> = {};
            Object.entries(cfg.modelConfigs as Record<string, unknown>).forEach(([type, modelCfg]) => {
              if (modelCfg && typeof modelCfg === 'object' && Object.prototype.hasOwnProperty.call(modelCfg, 'apiKey')) {
                cleanedConfigs[type] = stripApiKey(modelCfg as Record<string, unknown>);
                versionsScrubbed += 1;
              } else {
                cleanedConfigs[type] = modelCfg;
              }
            });
            cfg.modelConfigs = cleanedConfigs;
          }
        });
        if (versionsScrubbed > 0) {
          localStorage.setItem(STORAGE_KEYS.CONFIG_VERSIONS, JSON.stringify(versions));
        }
      }
    }
  } catch (error) {
    logger.error('[ConfigManager] 清理历史配置版本中的密钥失败:', error);
  }

  if (configsScrubbed > 0 || versionsScrubbed > 0) {
    logger.info('[ConfigManager] 已从 localStorage 清除历史 API Key 残留（密钥仅保存在服务端）', {
      modelConfigs: configsScrubbed,
      configVersions: versionsScrubbed,
    });
  }
}

// 模块初始化即执行一次，避免在 React 渲染期反复触发
migrateLegacyLocalSecrets();

// ─────────────────────────────────────────────────────────────
// P1 配置广播事件（跨组件/跨标签页同步，带 token 签名防护）
// 仅接受通过 dispatchConfigSync 派发的合法事件，拒绝外来裸事件
// ─────────────────────────────────────────────────────────────
const CONFIG_SYNC_EVENT = 'rmfood-config-sync';
const CONFIG_SYNC_TOKEN_KEY = 'rmfood_config_sync_token';

function generateConfigSyncToken(): string {
  try {
    const cryptoObj = (globalThis.crypto || (self as unknown as { crypto: Crypto }).crypto);
    const b = cryptoObj.getRandomValues ? cryptoObj.getRandomValues(new Uint8Array(16)) : null;
    if (b) return Array.from(b).map(x => x.toString(16).padStart(2, '0')).join('');
  } catch { /* crypto 不可用时忽略 */ }
  return `t_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

/** 派发配置同步事件（每次生成一次性 token 存入 sessionStorage 供监听方校验） */
export function dispatchConfigSync(): void {
  try {
    const token = generateConfigSyncToken();
    sessionStorage.setItem(CONFIG_SYNC_TOKEN_KEY, token);
    window.dispatchEvent(new CustomEvent(CONFIG_SYNC_EVENT, { detail: { token } }));
  } catch { /* 派发失败时忽略 */ }
}

/** 校验广播事件是否为合法派发（token 匹配），拒绝外来脚本派发的裸事件 */
export function validateConfigSync(event: Event): boolean {
  try {
    if (!event || event.type !== CONFIG_SYNC_EVENT) return false;
    const detail = (event as CustomEvent).detail as { token?: string } | undefined;
    if (!detail || typeof detail.token !== 'string') return false;
    return detail.token === sessionStorage.getItem(CONFIG_SYNC_TOKEN_KEY);
  } catch {
    return false;
  }
}

// 配置管理类

interface ModelConfigRaw {
  api_key?: string
  base_url?: string
  timeout_ms?: number
  max_retries?: number
  concurrency_limit?: number
  model?: string
  provider?: string
}

export class ConfigManager {
  // 获取所有API密钥
  static getApiKeys(): ApiKey[] {
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.API_KEYS);
      if (!stored) return [];
      const encryptedKeys = JSON.parse(stored);
      return encryptedKeys.map((key: any) => ({
        ...key,
        key: decrypt(key.key),
      }));
    } catch (error) {
      logger.error('Failed to get API keys:', error);
      return [];
    }
  }

  // 保存API密钥
  static setApiKeys(keys: ApiKey[]): void {
    try {
      const encryptedKeys = keys.map(key => ({
        ...key,
        key: encrypt(key.key),
      }));
      localStorage.setItem(STORAGE_KEYS.API_KEYS, JSON.stringify(encryptedKeys));
      this.createConfigVersion('Updated API keys');
    } catch (error) {
      logger.error('Failed to save API keys:', error);
    }
  }

  // 添加API密钥
  static addApiKey(key: Omit<ApiKey, 'id' | 'created_at'>): ApiKey {
    const newKey: ApiKey = {
      ...key,
      id: `key_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`,
      created_at: new Date().toISOString(),
    };
    const keys = this.getApiKeys();
    keys.push(newKey);
    this.setApiKeys(keys);
    return newKey;
  }

  // 删除API密钥
  static deleteApiKey(id: string): void {
    const keys = this.getApiKeys().filter(key => key.id !== id);
    this.setApiKeys(keys);
  }

  // 获取模型配置
  // 安全修复 R-1：apiKey 一律返回空字符串，绝不回显 localStorage 中的历史值
  // （Base64 / RMF:2: / 明文均不再读取）。密钥只能来自本次会话 state 或后端。
  static getModelConfig(modelType: ModelType): ModelConfig {
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.MODEL_CONFIGS);
      if (!stored) return this.getDefaultModelConfig();
      const configs = JSON.parse(stored) as Record<string, Record<string, unknown> | undefined>;
      const config = configs?.[modelType];
      if (!config || typeof config !== 'object') return this.getDefaultModelConfig();
      return {
        ...(stripApiKey(config) as unknown as ModelConfig),
        apiKey: '',
      };
    } catch (error) {
      logger.error(`Failed to get model config for ${modelType}:`, error);
      return this.getDefaultModelConfig();
    }
  }

  // 获取所有模型配置
  // 安全修复 R-1：apiKey 一律为空字符串；仅返回非机密字段。
  static getModelConfigs(): Record<ModelType, ModelConfig> {
    const configs = this.getDefaultConfigs();
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.MODEL_CONFIGS);
      if (!stored) return configs;
      const parsed = JSON.parse(stored) as Record<string, unknown>;
      Object.entries(parsed).forEach(([key, config]) => {
        if (!(key in configs) || !config || typeof config !== 'object') return;
        const clean = stripApiKey(config as Record<string, unknown>);
        configs[key as ModelType] = {
          ...(clean as unknown as ModelConfig),
          apiKey: '',
          baseUrl: (clean.baseUrl as string) || '',
          timeout: (clean.timeout as number) || 30000,
          maxRetries: (clean.maxRetries as number) || 3,
          concurrencyLimit: (clean.concurrencyLimit as number) || 5,
        };
      });
      return configs;
    } catch (error) {
      logger.error('Failed to get model configs:', error);
      return this.getDefaultConfigs();
    }
  }

  /** 序列化前统一剥离所有模型配置的 apiKey（含历史 RMF:2: 值），确保不落盘 */
  private static sanitizeModelConfigs(configs: Record<ModelType, ModelConfig>): Record<string, unknown> {
    const sanitized: Record<string, unknown> = {};
    Object.entries(configs).forEach(([type, config]) => {
      sanitized[type] = stripApiKey(config as unknown as Record<string, unknown>);
    });
    return sanitized;
  }

  // 保存模型配置
  // 安全修复 R-1：apiKey 不写 localStorage，只保留 provider / model / baseUrl /
  // timeout / maxRetries / concurrencyLimit 等非机密字段。
  static setModelConfig(modelType: ModelType, config: ModelConfig): void {
    try {
      const configs = this.getModelConfigs();
      configs[modelType] = {
        ...(stripApiKey(config as unknown as Record<string, unknown>) as unknown as ModelConfig),
        apiKey: '',
      };
      const serialized = JSON.stringify(this.sanitizeModelConfigs(configs));
      localStorage.setItem(STORAGE_KEYS.MODEL_CONFIGS, serialized);
      this.createConfigVersion(`Updated ${modelType} config`);
    } catch (error) {
      logger.error(`Failed to save model config for ${modelType}:`, error);
    }
  }

  // 重置模型配置
  static resetModelConfig(modelType: ModelType): void {
    try {
      const configs = this.getModelConfigs();
      configs[modelType] = this.getDefaultModelConfig();
      localStorage.setItem(STORAGE_KEYS.MODEL_CONFIGS, JSON.stringify(this.sanitizeModelConfigs(configs)));
      this.createConfigVersion(`Reset ${modelType} config`);
    } catch (error) {
      logger.error(`Failed to reset model config for ${modelType}:`, error);
    }
  }

  // 获取默认模型配置
  static getDefaultModelConfig(): ModelConfig {
    return {
      apiKey: '',
      baseUrl: 'https://api.deepseek.com/v1',
      timeout: 30000,
      maxRetries: 3,
      concurrencyLimit: 3,
    };
  }

  // 创建配置版本
  static createConfigVersion(changes: string): void {
    try {
      const versions = this.getConfigVersions();
      const newVersion: ConfigVersion = {
        version: `v${versions.length + 1}`,
        timestamp: new Date().toISOString(),
        changes,
        config: {
          // 安全修复 R-1：版本快照同样不落密钥，仅保留非机密元数据
          apiKeys: this.getApiKeys().map((item) =>
            stripSecretField(item as unknown as Record<string, unknown>, 'key')),
          modelConfigs: this.sanitizeModelConfigs(this.getModelConfigs()),
        },
      };
      versions.push(newVersion);
      const trimmedVersions = versions.slice(-10);
      localStorage.setItem(STORAGE_KEYS.CONFIG_VERSIONS, JSON.stringify(trimmedVersions));
    } catch (error) {
      logger.error('Failed to create config version:', error);
    }
  }

  // 获取配置版本历史
  static getConfigVersions(): ConfigVersion[] {
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.CONFIG_VERSIONS);
      return stored ? JSON.parse(stored) : [];
    } catch (error) {
      logger.error('Failed to get config versions:', error);
      return [];
    }
  }

  // 恢复配置版本
  static restoreConfigVersion(version: string): void {
    try {
      const versions = this.getConfigVersions();
      const targetVersion = versions.find(v => v.version === version);
      if (targetVersion) {
        if (targetVersion.config.apiKeys) {
          const restoredKeys = targetVersion.config.apiKeys.map((key: any) => ({
            ...key,
            // 旧版本可能已不含密钥（迁移已清除），避免 encrypt(undefined) 产生脏值
            key: typeof key?.key === 'string' && key.key ? encrypt(key.key) : '',
          }));
          localStorage.setItem(STORAGE_KEYS.API_KEYS, JSON.stringify(restoredKeys));
        }
        if (targetVersion.config.modelConfigs) {
          // 安全修复 R-1：恢复模型配置时剥离 apiKey，不把历史密钥写回浏览器
          const sanitizedConfigs: Record<string, unknown> = {};
          Object.entries(targetVersion.config.modelConfigs as Record<string, unknown>).forEach(([key, modelConfig]) => {
            if (modelConfig && typeof modelConfig === 'object') {
              sanitizedConfigs[key] = stripApiKey(modelConfig as Record<string, unknown>);
            }
          });
          localStorage.setItem(STORAGE_KEYS.MODEL_CONFIGS, JSON.stringify(sanitizedConfigs));
        }
        this.createConfigVersion(`Restored to version ${version}`);
      }
    } catch (error) {
      logger.error(`Failed to restore config version ${version}:`, error);
    }
  }

  // 导出配置
  static exportConfig(): string {
    try {
      const config = {
        version: '1.0',
        timestamp: new Date().toISOString(),
        apiKeys: this.getApiKeys(),
        modelConfigs: this.getModelConfigs(),
        versions: this.getConfigVersions(),
      };
      return JSON.stringify(config, null, 2);
    } catch (error) {
      logger.error('Failed to export config:', error);
      return '{}';
    }
  }

  // 导入配置
  // 安全修复 R-1：模型配置只导入非机密字段，apiKey 一律丢弃（不写回 localStorage）。
  // rmfood_api_keys 仍按原逻辑加密导入（该通道不在本次修复范围）。
  static importConfig(configStr: string): boolean {
    try {
      const config = JSON.parse(configStr);
      const safeEncrypt = (raw: unknown): string => {
        const s = typeof raw === 'string' ? raw : '';
        return s && isLikelyBase64(s) ? s : encrypt(s);
      };
      if (config.apiKeys) {
        const encryptedKeys = config.apiKeys.map((key: any) => ({
          ...key,
          key: safeEncrypt(key.key),
        }));
        localStorage.setItem(STORAGE_KEYS.API_KEYS, JSON.stringify(encryptedKeys));
      }
      if (config.modelConfigs) {
        const sanitizedConfigs: Record<string, unknown> = {};
        Object.entries(config.modelConfigs as Record<string, unknown>).forEach(([key, modelConfig]) => {
          if (modelConfig && typeof modelConfig === 'object') {
            sanitizedConfigs[key] = stripApiKey(modelConfig as Record<string, unknown>);
          }
        });
        localStorage.setItem(STORAGE_KEYS.MODEL_CONFIGS, JSON.stringify(sanitizedConfigs));
      }
      if (config.versions) {
        localStorage.setItem(STORAGE_KEYS.CONFIG_VERSIONS, JSON.stringify(config.versions));
      }
      this.createConfigVersion('Imported config');
      return true;
    } catch (error) {
      logger.error('Failed to import config:', error);
      return false;
    }
  }

  // 验证API密钥
  static validateApiKey(apiKey: string): boolean {
    return typeof apiKey === 'string' && apiKey.trim().length >= 40;
  }

  // 检查API密钥是否过期
  static isApiKeyExpired(key: ApiKey): boolean {
    return new Date(key.expires_at) < new Date();
  }

  // 检查API密钥是否即将过期（7天内）
  static isApiKeyExpiring(key: ApiKey): boolean {
    const expiresAt = new Date(key.expires_at);
    const now = new Date();
    const daysUntilExpiry = (expiresAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
    return daysUntilExpiry > 0 && daysUntilExpiry <= 7;
  }

  // 将配置同步到后端数据库。
  // 返回 { success, llmActive?, llmKeyConfigured? }；旧调用方如需布尔值可取 .success。
  // llmActive/llmKeyConfigured 来自后端回显的运行时 LLM 状态（密钥是否真正生效）。
  static async syncToBackend(modelType: ModelType, config: ModelConfig): Promise<SyncToBackendResult> {
    try {
      const response = await fetch('/api/v1/ai/models/config/' + modelType, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          model_type: modelType,
          provider: config.provider || 'deepseek',
          api_key: config.apiKey,
          base_url: config.baseUrl,
          model: config.model || '',
          max_tokens: config.maxTokens || 4096,
          temperature: config.temperature || 0.7,
        }),
      });
      if (response.status === 403) {
        return { success: false, forbidden: true };
      }
      if (response.status === 401) {
        return { success: false, unauthorized: true };
      }
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const result = await response.json();
      const runtime = result.llm_runtime;
      return {
        success: result.success === true,
        llmActive: runtime ? runtime.active === true : undefined,
        llmKeyConfigured: runtime ? runtime.api_key_configured === true : undefined,
      };
    } catch (error) {
      logger.error('[ConfigManager] 后端同步失败:', error);
      return { success: false };
    }
  }

  // 从后端数据库加载配置
  // 注意：后端 GET /models/config/{model_type} 返回的 api_key 字段是脱敏串（如 "sk-ab..." 或 "***"），
  // 不是明文密钥。若被写回 localStorage 会导致密钥损坏（P2-3 安全保护）。
  // 返回结果中的 apiKey 永远为空字符串，调用方必须用本地已加密存储的密钥回填，
  // 或用用户重新输入的明文密钥通过 syncToBackend 写回后端。
  static async loadFromBackend(modelType: ModelType): Promise<ModelConfig | null> {
    try {
      const response = await fetch('/api/v1/ai/models/config/' + modelType, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
      });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const result = await response.json();
      if (result.success && result.config) {
        const config = result.config;
        return {
          // 脱敏串绝不写回本地存储，固定返回空串
          apiKey: '',
          baseUrl: config.base_url || '',
          timeout: config.timeout_ms || 30000,
          maxRetries: config.max_retries || 3,
          concurrencyLimit: config.concurrency_limit || 3,
          model: config.model || '',
          provider: config.provider || '',
        };
      }
      return null;
    } catch (error) {
      logger.error('[ConfigManager] 后端加载失败:', error);
      return null;
    }
  }

  // 批量从后端加载所有配置
  // 批量从后端加载所有配置
  // 同 loadFromBackend：api_key 是后端脱敏串，绝不写回本地
  static async loadAllFromBackend(): Promise<Record<ModelType, ModelConfig>> {
    try {
      const response = await fetch('/api/v1/ai/models/configs', {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
      });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const result = await response.json();
      if (result.success && result.configs) {
        const configs: Record<ModelType, ModelConfig> = {
          formula_gpt: this.getDefaultModelConfig(),
          synergy_net: this.getDefaultModelConfig(),
          safety_checker: this.getDefaultModelConfig(),
          taste_predictor: this.getDefaultModelConfig(),
          stability_model: this.getDefaultModelConfig(),
          llm: this.getDefaultModelConfig(),
          peptide_scorer: this.getDefaultModelConfig(),
        };
        Object.entries(result.configs).forEach(([type, config]) => {
          const mt = type as ModelType;
          if (config && typeof config === 'object') {
            configs[mt] = {
              // 脱敏串绝不写回本地存储，固定返回空串
              apiKey: '',
              baseUrl: (config as ModelConfigRaw).base_url || '',
              timeout: (config as ModelConfigRaw).timeout_ms || 30000,
              maxRetries: (config as ModelConfigRaw).max_retries || 3,
              concurrencyLimit: (config as ModelConfigRaw).concurrency_limit || 3,
              model: (config as ModelConfigRaw).model || '',
              provider: (config as ModelConfigRaw).provider || '',
            };
          }
        });
        return configs;
      }
      return this.getDefaultConfigs();
    } catch (error) {
      logger.error('[ConfigManager] 批量后端加载失败:', error);
      return this.getDefaultConfigs();
    }
  }

  // 获取默认配置
  private static getDefaultConfigs(): Record<ModelType, ModelConfig> {
    const defaultConfig = this.getDefaultModelConfig();
    return {
      formula_gpt: defaultConfig,
      synergy_net: defaultConfig,
      safety_checker: defaultConfig,
      taste_predictor: defaultConfig,
      stability_model: defaultConfig,
      llm: defaultConfig,
      peptide_scorer: defaultConfig,
    };
  }

  // ─────────────────────────────────────────────────────────────
  // 用户级 LLM 密钥通道（普通用户保存入口，P0 功能 #1）
  // 后端端点：/api/v1/ai/models/user-key（POST/GET/DELETE）与
  // /api/v1/ai/models/user-key/test（验活）。与全局管理员配置完全隔离。
  // ─────────────────────────────────────────────────────────────

  /** 保存当前用户的个人 LLM 密钥（走 user-key 通道，无需管理员权限） */
  static async saveUserLlmKey(params: {
    provider: string;
    apiKey: string;
    baseUrl?: string;
    model?: string;
  }): Promise<{ success: boolean; message?: string; keyMasked?: string }> {
    try {
      const response = await fetch('/api/v1/ai/models/user-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          provider: params.provider,
          api_key: params.apiKey,
          base_url: params.baseUrl || '',
          model: params.model || '',
        }),
      });
      if (!response.ok) {
        return { success: false, message: `保存失败（HTTP ${response.status}）` };
      }
      const result = await response.json();
      return {
        success: result.success === true,
        message: result.message,
        keyMasked: result.key_masked,
      };
    } catch (error) {
      logger.error('[ConfigManager] 用户级密钥保存失败:', error);
      return { success: false, message: '保存失败：后端服务不可达' };
    }
  }

  /** 查询当前用户的个人 LLM 密钥状态（只返回脱敏信息，不含明文） */
  static async getUserLlmKeyStatus(): Promise<{
    success: boolean;
    configured: boolean;
    provider?: string;
    model?: string;
    base_url?: string;
    api_key_masked?: string;
    note?: string;
  }> {
    try {
      const response = await fetch('/api/v1/ai/models/user-key', {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
      });
      if (!response.ok) {
        return { success: false, configured: false };
      }
      const result = await response.json();
      return result as {
        success: boolean;
        configured: boolean;
        provider?: string;
        model?: string;
        base_url?: string;
        api_key_masked?: string;
        note?: string;
      };
    } catch (error) {
      logger.error('[ConfigManager] 查询用户级密钥状态失败:', error);
      return { success: false, configured: false };
    }
  }

  /** 删除当前用户的个人密钥，回退到服务器全局密钥 */
  static async deleteUserLlmKey(): Promise<{ success: boolean; message?: string }> {
    try {
      const response = await fetch('/api/v1/ai/models/user-key', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
      });
      if (!response.ok) {
        return { success: false, message: `HTTP ${response.status}` };
      }
      const result = await response.json();
      return { success: result.success === true, message: result.message };
    } catch (error) {
      logger.error('[ConfigManager] 删除用户级密钥失败:', error);
      return { success: false, message: '删除失败：后端服务不可达' };
    }
  }

  /** 验活当前填写的用户级 LLM 密钥（不写库，后端直连 LLM 做最小调用） */
  static async testUserLlmKey(params: {
    provider: string;
    apiKey: string;
    baseUrl?: string;
    model?: string;
  }): Promise<{ success: boolean; detail: string }> {
    try {
      const response = await fetch('/api/v1/ai/models/user-key/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          provider: params.provider,
          api_key: params.apiKey,
          base_url: params.baseUrl || '',
          model: params.model || '',
        }),
      });
      if (!response.ok) {
        return { success: false, detail: `验活请求失败（HTTP ${response.status}）` };
      }
      const result = await response.json();
      return { success: result.success === true, detail: result.detail || (result.success ? '密钥可用' : '验证失败') };
    } catch (error) {
      logger.error('[ConfigManager] 用户级密钥验活失败:', error);
      return { success: false, detail: '验活请求失败：后端服务不可达' };
    }
  }

}
