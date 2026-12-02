/**
 * DeepSeek API 密钥配置面板 v2.0 (Enterprise Edition)
 *
 * 功能特性：
 * - 企业级安全存储（AES-256-GCM 加密）
 * - 实时表单验证与强度检测
 * - 可视化配置状态指示
 * - 一键测试连接功能
 * - 完整的错误处理和用户引导
 */

import { useState, useEffect, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Card,
  Input,
  Button,
  Alert,
  Badge,
} from '@/components/ui'
import {
  Shield,
  Eye,
  EyeOff,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Loader2,
  RefreshCw,
  Copy,
  Trash2,
  Lock,
  Key,
  Zap,
  Info,
} from 'lucide-react'
import { secureApiKeyManager, type ApiKeyMetadata } from '@/utils/secureKeyManager'
import { unifiedApiKeyManager } from '@/utils/unifiedApiKeyManager'
import { ConfigManager } from '@/utils/configManager'
import { logger } from '@/utils/safeLogger'

// ══════════════════════════════════════
// 类型定义
// ══════════════════════════════════════

interface ApiKeyConfigPanelProps {
  className?: string
  onConfigSuccess?: (metadata: ApiKeyMetadata) => void
  onConfigError?: (error: string) => void
  showTestButton?: boolean
}

type ConfigStatus = 'idle' | 'validating' | 'saving' | 'testing' | 'success' | 'error'

// ══════════════════════════════════════
// 主组件
// ══════════════════════════════════════

export function ApiKeyConfigPanel({
  className,
  onConfigSuccess,
  onConfigError,
  showTestButton = true,
}: ApiKeyConfigPanelProps) {
  // 状态管理
  const { t } = useTranslation()
  const [apiKey, setApiKey] = useState('')
  const [showApiKey, setShowApiKey] = useState(false)
  const [status, setStatus] = useState<ConfigStatus>('idle')
  const [message, setMessage] = useState('')
  const [validationResult, setValidationResult] = useState<{
    isValid: boolean
    error?: string
    warning?: string
    strength: 'weak' | 'medium' | 'strong'
  } | null>(null)

  // 配置状态
  const [isConfigured, setIsConfigured] = useState(false)
  const [configInfo, setConfigInfo] = useState<{
    maskedKey: string
    provider: string
    configuredAt: string
  } | null>(null)

  // 初始化：检查现有配置
  useEffect(() => {
    // eslint-disable-next-line react-hooks/immutability
    checkExistingConfig()
  }, [])

  /**
   * 检查是否已有配置
   */
  // eslint-disable-next-line react-hooks/preserve-manual-memoization
  const checkExistingConfig = useCallback(() => {
    try {
      const summary = secureApiKeyManager.getStatusSummary()
      setIsConfigured(summary.configured)

      if (summary.configured) {
        setConfigInfo({
          maskedKey: summary.maskedKey,
          provider: summary.provider,
          configuredAt: summary.configuredAt,
        })
        logger.info('检测到已有的 API Key 配置')
      }
    } catch (error) {
      logger.error('检查配置失败:', error)
    }
  }, [])

  /**
   * 实时验证输入
   */
  const handleInputChange = useCallback((value: string) => {
    setApiKey(value)

    if (!value || value.trim() === '') {
      setValidationResult(null)
      return
    }

    // 实时验证
    const result = secureApiKeyManager.validateApiKey(value)
    setValidationResult(result)

    // 如果之前有错误状态，清除它
    if (status === 'error') {
      setStatus('idle')
      setMessage('')
    }
  }, [status])

  /**
   * 处理提交
   */
  const handleSubmit = useCallback(async () => {
    // 前端验证
    const validation = secureApiKeyManager.validateApiKey(apiKey)

    if (!validation.isValid) {
      setStatus('error')
      setMessage(validation.error || t('ai.config.apikey.invalidFormat'))
      onConfigError?.(validation.error || t('ai.config.apikey.validationFailed'))
      return
    }

    // 开始保存
    setStatus('saving')
    setMessage(t('ai.config.apikey.securing'))

    try {
      // 使用统一管理器同步到两个存储位置 (安全存储 + 传统存储)
      const syncResults = await unifiedApiKeyManager.syncToAll(apiKey, 'deepseek')

      // 检查是否至少有一个成功
      const hasSuccess = syncResults.some(r => r.success)

      if (hasSuccess) {
        setStatus('success')
        const successMessages = syncResults
          .filter(r => r.success)
          .map(r => r.message)
          .join('; ')

        setMessage(`✅ ${successMessages}`)

        // 更新状态显示
        checkExistingConfig()

        // 回调通知
        const metadata = secureApiKeyManager.getMetadata()
        onConfigSuccess?.(metadata!)

        logger.info('API Key 配置并同步成功', syncResults)

        // 3秒后切换到已配置视图
        setTimeout(() => {
          setStatus('idle')
          setMessage('')
        }, 3000)
      } else {
        throw new Error(syncResults.map(r => r.message).join('; '))
      }

    } catch (error) {
      setStatus('error')
      const errorMsg = error instanceof Error ? error.message : t('ai.config.apikey.unknownError')
      setMessage(`❌ ${t('ai.config.apikey.configFailed')}: ${errorMsg}`)
      onConfigError?.(errorMsg)
      logger.error('API Key 配置失败:', error)
    }
  }, [apiKey, checkExistingConfig, onConfigSuccess, onConfigError, t])

  /**
   * 测试 API 连接
   */
  const handleTestConnection = useCallback(async () => {
    if (!isConfigured) {
      setStatus('error')
      setMessage(t('ai.config.apikey.configureFirst'))
      return
    }

    setStatus('testing')
    setMessage(t('ai.config.apikey.testing'))

    try {
      // 从安全存储获取密钥
      const storedKey = await secureApiKeyManager.getApiKey()

      if (!storedKey) {
        throw new Error(t('ai.config.apikey.cannotReadKey'))
      }

      // 调用后端测试接口（D-3 收敛：改用不写库的验活端点，避免误写全局配置）
      const testResult = await ConfigManager.testUserLlmKey({
        provider: 'deepseek',
        apiKey: storedKey,
        baseUrl: 'https://api.deepseek.com/v1',
        model: 'deepseek-chat',
      })

      if (testResult.success) {
        setStatus('success')
        setMessage(`🎉 ${t('ai.config.apikey.testSuccess', { model: 'deepseek-chat' })}`)

        setTimeout(() => {
          setStatus('idle')
          setMessage('')
        }, 3000)
      } else {
        throw new Error(testResult.detail || t('ai.config.apikey.verificationFailed'))
      }

    } catch (error) {
      setStatus('error')
      const errorMsg = error instanceof Error ? error.message : t('ai.config.apikey.testFailed')
      setMessage(`❌ ${t('ai.config.apikey.connectionFailed')}: ${errorMsg}`)
      logger.error('API 连接测试失败:', error)
    }
  }, [isConfigured, t])

  /**
   * 重置/删除配置
   */
  const handleReset = useCallback(() => {
    if (!window.confirm(t('ai.config.apikey.confirmDelete'))) {
      return
    }

    const success = secureApiKeyManager.removeApiKey()

    if (success) {
      setApiKey('')
      setIsConfigured(false)
      setConfigInfo(null)
      setValidationResult(null)
      setStatus('idle')
      setMessage(`⚠️ ${t('ai.config.apikey.deleted')}`)

      setTimeout(() => {
        setStatus('idle')
        setMessage('')
      }, 2000)
    } else {
      setStatus('error')
      setMessage(`❌ ${t('ai.config.apikey.deleteFailed')}`)
    }
  }, [t])

  /**
   * 复制提示信息
   */
  const copyToClipboard = useCallback((text: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setMessage(`✅ ${t('ai.config.apikey.copied')}`)
      setTimeout(() => setMessage(''), 2000)
    })
  }, [t])

  // ══════════════════════════════════════
  // 渲染部分
  // ══════════════════════════════════════

  return (
    <Card className={`p-6 ${className || ''}`}>
      {/* 标题区域 */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <Shield className="w-5 h-5 text-primary-500" />
            {t('ai.config.apikey.title')}
          </h2>
          <p className="text-sm text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mt-1">
            {t('ai.config.apikey.subtitle')}
          </p>
        </div>

        {isConfigured && (
          <Badge variant="success" className="flex items-center gap-1">
            <CheckCircle className="w-3 h-3" />
            {t('ai.config.apikey.configuredBadge')}
          </Badge>
        )}
      </div>

      {/* 状态消息 */}
      {message && (
        <Alert
          variant={
            status === 'success' ? 'success' :
            status === 'error' ? 'destructive' :
            'default'
          }
          className="mb-4"
        >
          {status === 'success' && <CheckCircle className="w-4 h-4" />}
          {status === 'error' && <XCircle className="w-4 h-4" />}
          {(status === 'saving' || status === 'testing') && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>{message}</span>
        </Alert>
      )}

      {/* 已配置状态视图 */}
      {isConfigured && !apiKey ? (
        <div className="space-y-4">
          {/* 配置信息卡片 */}
          <div className="p-4 rounded-lg bg-success-50 dark:bg-success-300/15 border border-success-200 dark:border-success-800/40">
            <div className="flex items-start justify-between">
              <div className="space-y-2 flex-1">
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-success-600" />
                  <span className="font-medium text-success-700 dark:text-success-600">
                    {t('ai.config.apikey.securelyStored')}
                  </span>
                </div>

                <div className="text-sm space-y-1">
                  <p className="text-neutral-600 dark:text-neutral-400">
                    <span className="font-medium">{t('ai.config.apikey.maskedLabel')}</span>
                    <code className="ml-2 px-2 py-1 bg-white dark:bg-neutral-800 rounded text-xs">
                      {configInfo?.maskedKey}
                    </code>
                    <button
                      onClick={() => copyToClipboard(configInfo?.maskedKey || '')}
                      className="ml-2 text-primary-500 hover:text-primary-700"
                    >
                      <Copy className="w-3 h-3 inline" />
                    </button>
                  </p>

                  <p className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] text-xs">
                    <span>{t('ai.config.apikey.providerLabel')}</span>{configInfo?.provider || 'deepseek'}
                    {' • '}
                    <span>{t('ai.config.apikey.configuredAtLabel')}</span>
                    {configInfo?.configuredAt ? new Date(configInfo.configuredAt).toLocaleString('zh-CN') : t('ai.config.apikey.unknown')}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-2 ml-4">
                {showTestButton && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleTestConnection}
                    loading={status === 'testing'}
                    icon={<Zap className="w-4 h-4" />}
                  >
                    {t('ai.config.apikey.testConnection')}
                  </Button>
                )}

                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setIsConfigured(false)
                    setApiKey('')
                  }}
                  icon={<RefreshCw className="w-4 h-4" />}
                >
                  {t('ai.config.apikey.update')}
                </Button>

                <Button
                  size="sm"
                  variant="ghost"
                  onClick={handleReset}
                  icon={<Trash2 className="w-4 h-4 text-danger-500" />}
                >
                  {t('ai.config.apikey.delete')}
                </Button>
              </div>
            </div>
          </div>

          {/* 安全说明 */}
          <div className="flex items-start gap-2 p-3 rounded-lg bg-secondary-50 dark:bg-secondary-300/15 border border-secondary-200 dark:border-secondary-800/40">
            <Info className="w-4 h-4 text-secondary-500 mt-0.5 flex-shrink-0" />
            <div className="text-sm text-secondary-700 dark:text-secondary-700">
              <p className="font-medium">{t('ai.config.apikey.securityTitle')}</p>
              <ul className="mt-1 space-y-1 text-xs list-disc list-inside">
                <li>{t('ai.config.apikey.securityEncrypted')}</li>
                <li>{t('ai.config.apikey.securityNoPlaintext')}</li>
                <li>{t('ai.config.apikey.securityDynamic')}</li>
              </ul>
            </div>
          </div>
        </div>
      ) : (
        /* 输入表单 */
        <div className="space-y-4">
          {/* API Key 输入框 */}
          <div className="space-y-2">
            <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300 flex items-center gap-1">
              <Key className="w-4 h-4" />
              {t('ai.config.apikey.apiKeyLabel')}
              <span className="text-danger-500">*</span>
            </label>

            <div className="relative">
              <Input
                type={showApiKey ? "text" : "password"}
                value={apiKey}
                onChange={(e) => handleInputChange(e.target.value)}
                placeholder={t('ai.config.apikey.placeholder')}
                className={`pr-20 ${
                  validationResult?.isValid === false ? 'border-danger-300 focus:border-danger-500' :
                  validationResult?.isValid === true ? 'border-success-300 focus:border-success-500' :
                  ''
                }`}
                disabled={status === 'saving' || status === 'testing'}
                autoFocus
              />

              {/* 显示/隐藏按钮 */}
              <button
                type="button"
                className="absolute right-12 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300"
                onClick={() => setShowApiKey(!showApiKey)}
                tabIndex={-1}
              >
                {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>

              {/* 强度指示器 */}
              {validationResult?.isValid && (
                <div className="absolute right-2 top-1/2 -translate-y-1/2">
                  <Badge
                    variant={
                      validationResult.strength === 'strong' ? 'success' :
                      validationResult.strength === 'medium' ? 'warning' :
                      'danger'
                    }
                    className="text-xs"
                  >
                    {validationResult.strength === 'strong' ? t('ai.config.apikey.strengthStrong') :
                     validationResult.strength === 'medium' ? t('ai.config.apikey.strengthMedium') : t('ai.config.apikey.strengthWeak')}
                  </Badge>
                </div>
              )}
            </div>

            {/* 验证反馈 */}
            {validationResult && (
              <div className={`text-xs flex items-center gap-1 ${
                validationResult.isValid === false ? 'text-danger-600' :
                validationResult.warning ? 'text-warning-600' :
                'text-success-600'
              }`}>
                {validationResult.isValid === false && <XCircle className="w-3 h-3" />}
                {validationResult.isValid === true && !validationResult.warning && <CheckCircle className="w-3 h-3" />}
                {validationResult.warning && <AlertTriangle className="w-3 h-3" />}
                <span>
                  {validationResult.error ||
                   validationResult.warning ||
                   (validationResult.isValid ? t('ai.config.apikey.validFormat') : '')}
                </span>
              </div>
            )}
          </div>

          {/* 提交按钮组 */}
          <div className="flex gap-3 pt-2">
            <Button
              onClick={handleSubmit}
              disabled={!apiKey.trim() || !validationResult?.isValid || status === 'saving' || status === 'testing'}
              loading={status === 'saving'}
              icon={<Shield className="w-4 h-4" />}
              className="flex-1"
            >
              {status === 'saving' ? t('ai.config.apikey.encryptingSaving') : t('ai.config.apikey.safeSave')}
            </Button>

            {isConfigured && (
              <Button
                variant="ghost"
                onClick={() => {
                  setApiKey('')
                  setIsConfigured(true)
                }}
              >
                {t('ai.config.apikey.cancel')}
              </Button>
            )}
          </div>

          {/* 帮助信息 */}
          <div className="pt-2 border-t border-neutral-200 dark:border-neutral-700">
            {/* 交叉引导文案 */}
            <div className="mb-3 p-3 rounded-lg bg-secondary-50 dark:bg-secondary-300/15 border border-secondary-200 dark:border-secondary-800/40">
              <p className="text-xs text-secondary-700 dark:text-secondary-700 font-medium mb-1">
                💡 {t('ai.config.apikey.quickConfigPrefix')}<strong>{t('ai.config.apikey.quickConfigName')}</strong>{t('ai.config.apikey.quickConfigSuffix')}
              </p>
              <ul className="text-xs text-secondary-600 dark:text-secondary-700 space-y-1 list-disc list-inside">
                <li>✅ {t('ai.config.apikey.quickSuitable')}</li>
                <li>✅ {t('ai.config.apikey.quickEncrypted')}</li>
                <li>✅ {t('ai.config.apikey.quickSync')}</li>
              </ul>
              <p className="text-xs text-secondary-500 dark:text-secondary-700 mt-2">
                📌 {t('ai.config.apikey.advancedPrefix')}<strong>{t('ai.config.apikey.advancedTabName')}</strong>{t('ai.config.apikey.advancedSuffix')}
              </p>
            </div>

            <details className="group">
              <summary className="text-xs text-neutral-500 cursor-pointer hover:text-neutral-700 dark:hover:text-neutral-300">
                {t('ai.config.apikey.howToGetKey')}
              </summary>

              <div className="mt-2 p-3 rounded-lg bg-neutral-50 dark:bg-neutral-800/50 text-xs space-y-2">
                <ol className="list-decimal list-inside space-y-1 text-neutral-600 dark:text-neutral-400">
                  <li>{t('ai.config.apikey.visit')} <a href="https://platform.deepseek.com/" target="_blank" rel="noopener noreferrer" className="text-primary-500 hover:underline">{t('ai.config.apikey.deepseekPlatform')}</a></li>
                  <li>{t('ai.config.apikey.registerLogin')}</li>
                  <li>{t('ai.config.apikey.enterMenu')} <strong>"API Keys"</strong></li>
                  <li>{t('ai.config.apikey.clickCreate')} <strong>"Create API Key"</strong></li>
                  <li>{t('ai.config.apikey.copyFullKey')}</li>
                  <li>{t('ai.config.apikey.pasteAndSave')}</li>
                </ol>

                <p className="text-warning-600 dark:text-warning-700 mt-2">
                  ⚠️ {t('ai.config.apikey.balanceWarning')}
                </p>
              </div>
            </details>
          </div>
        </div>
      )}
    </Card>
  )
}

export default ApiKeyConfigPanel
