/**
 * API Key 诊断工具 v7.1
 *
 * 用于快速定位和解决 401 Unauthorized 认证失败问题
 * 功能：
 * - 自动检测当前存储的 API Key
 * - 识别隐藏字符和格式问题
 * - 一键清洗和修复
 * - 实时验证 Key 有效性
 * - 详细的诊断报告生成
 */
import { useState, useEffect } from 'react'
import { RhineLoader } from '@/components/ui/RhineLoader';
import { useTranslation } from 'react-i18next'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Button,
  Badge,
  Alert,
  AlertDescription,
} from '@/components/ui'
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RefreshCw,
  Eye,
  EyeOff,
  ClipboardCopy,
  ExternalLink,
  Shield,
  Bug,
  Terminal,
  Zap,
} from 'lucide-react'
import { unifiedApiKeyManager } from '@/utils/unifiedApiKeyManager'
import { logger } from '@/utils/safeLogger'

interface DiagnosticResult {
  timestamp: string
  source: string | null
  rawKey: string
  cleanedKey: string
  keyLength: number
  cleanedLength: number
  hiddenCharsRemoved: number
  isValidFormat: boolean
  issues: string[]
  suggestions: string[]
}

export default function ApiKeyDiagnosticTool() {
  const { t } = useTranslation()
  const [diagnostic, setDiagnostic] = useState<DiagnosticResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [showRawKey, setShowRawKey] = useState(false)
  const [testResult, setTestResult] = useState<{
    success: boolean
    message: string
    details?: unknown
  } | null>(null)

  useEffect(() => {
    // eslint-disable-next-line react-hooks/immutability
    runDiagnostic()
  }, [t])

  /**
   * 运行完整的 API Key 诊断
   */
  const runDiagnostic = async () => {
    setLoading(true)
    setTestResult(null)

    try {
      // Step 1: 从统一管理器获取 Key
      const keyResult = await unifiedApiKeyManager.getApiKey()
      const rawKey = keyResult.apiKey

      // Step 2: 清洗 Key（移除隐藏字符）
      const cleanedKey = sanitizeKey(rawKey)

      // Step 3: 分析问题
      const issues: string[] = []
      const suggestions: string[] = []

      if (!rawKey) {
        issues.push(`❌ ${t('ai.config.diag.noKeyFound')}`)
        suggestions.push(t('ai.config.diag.suggestEnterKey'))
      } else {
        const trimmedKey = rawKey.trim()

        // 检查是否是有效的 DeepSeek API Key 格式
        const isValidDeepSeekKey = /^sk-[a-zA-Z0-9]{20,}$/.test(trimmedKey)

        // 检查长度
        if (trimmedKey.length < 20) {
          issues.push(`⚠️ ${t('ai.config.diag.keyTooShort', { length: trimmedKey.length })}`)
          suggestions.push(t('ai.config.diag.suggestCopyFull'))
        } else if (trimmedKey.length > 100) {
          issues.push(`⚠️ ${t('ai.config.diag.keyTooLong', { length: trimmedKey.length })}`)
          suggestions.push(t('ai.config.diag.suggestCheckExtra'))
        }

        // 检查格式
        if (!trimmedKey.startsWith('sk-') && !trimmedKey.startsWith('Bearer ')) {
          issues.push(`⚠️ ${t('ai.config.diag.keyBadFormat')}`)
          suggestions.push(t('ai.config.diag.suggestSkPrefix'))
        }

        // 如果是 sk- 开头，进行更详细的格式验证
        if (trimmedKey.startsWith('sk-')) {
          if (!isValidDeepSeekKey && trimmedKey.length >= 20) {
            issues.push(`⚠️ ${t('ai.config.diag.deepseekFormatIssue')}`)
            suggestions.push(t('ai.config.diag.suggestValidFormat'))
          }
        }

        // 检查隐藏字符
        const hiddenCount = rawKey.length - cleanedKey.length
        if (hiddenCount > 0) {
          issues.push(`⚠️ ${t('ai.config.diag.hiddenCharsFound', { count: hiddenCount })}`)
          suggestions.push(t('ai.config.diag.suggestClean'))
        }

        // 检查常见占位符（仅检测完整的占位符文本，不误判真实API Key）
        const fullPlaceholders = [
          'your-api-key',
          'your-api-key-here',
          'YOUR_API_KEY',
          '<your-api-key>',
          'your_api_key_here',
          'REPLACE_WITH_YOUR_KEY',
          'test',
          'demo',
          'example',
        ]

        const isExactPlaceholder = fullPlaceholders.some(
          p => trimmedKey.toLowerCase() === p.toLowerCase(),
        )

        // 只有当key很短且不是sk-开头时，才判定为可能的占位符
        const isLikelyPlaceholder = trimmedKey.length <= 15 &&
                                   !trimmedKey.startsWith('sk-') &&
                                   !trimmedKey.startsWith('Bearer ')

        if (isExactPlaceholder || isLikelyPlaceholder) {
          issues.push(`❌ ${t('ai.config.diag.placeholderDetected')}`)
          suggestions.push(t('ai.config.diag.suggestReplaceReal'))
          suggestions.push(t('ai.config.diag.suggestRealFormat'))
        }

        // 如果没有问题
        if (issues.length === 0) {
          if (isValidDeepSeekKey) {
            suggestions.push(`✅ ${t('ai.config.diag.formatMatchesSpec')}`)
          } else {
            suggestions.push(`✅ ${t('ai.config.diag.formatLooksNormal')}`)
          }
          suggestions.push(t('ai.config.diag.suggest401'))
          suggestions.push(t('ai.config.diag.suggestCheckStatus'))
        }
      }

      const result: DiagnosticResult = {
        timestamp: new Date().toISOString(),
        source: keyResult.source,
        rawKey,
        cleanedKey,
        keyLength: rawKey.length,
        cleanedLength: cleanedKey.length,
        hiddenCharsRemoved: rawKey.length - cleanedKey.length,
        isValidFormat: issues.filter(i => i.includes('❌')).length === 0,
        issues,
        suggestions,
      }

      setDiagnostic(result)
      logger.info('API Key 诊断完成', result)
    } catch (error) {
      logger.error('API Key 诊断失败:', error)
      setDiagnostic({
        timestamp: new Date().toISOString(),
        source: null,
        rawKey: '',
        cleanedKey: '',
        keyLength: 0,
        cleanedLength: 0,
        hiddenCharsRemoved: 0,
        isValidFormat: false,
        issues: [`❌ ${t('ai.config.diag.diagError')}`],
        suggestions: [t('ai.config.diag.suggestRefresh'), t('ai.config.diag.suggestConsole')],
      })
    } finally {
      setLoading(false)
    }
  }

  /**
   * 清洗 API Key（移除隐藏字符）
   */
  const sanitizeKey = (key: string): string => {
    if (!key) return ''

    let cleaned = key.trim()
    cleaned = cleaned.replace(/[\s\r\n\t\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]/g, '')
    cleaned = cleaned.replace(/[\u200B-\u200D\uFEFF\u2060]/g, '')
    // eslint-disable-next-line no-control-regex
    cleaned = cleaned.replace(/[\x00-\x1F\x7F]/g, '')

    return cleaned
  }

  /**
   * 一键清洗并更新存储
   */
  const handleCleanAndFix = async () => {
    if (!diagnostic?.rawKey) return

    try {
      const cleanedKey = diagnostic.cleanedKey

      if (cleanedKey.length >= 20) {
        // 同步到安全存储
        await unifiedApiKeyManager.syncToAll(cleanedKey, 'deepseek')

        setTestResult({
          success: true,
          message: `✅ ${t('ai.config.diag.cleanDone', { count: diagnostic.hiddenCharsRemoved })}`,
        })

        setTimeout(() => runDiagnostic(), 1000)
      } else {
        setTestResult({
          success: false,
          message: `❌ ${t('ai.config.diag.cleanTooShort')}`,
        })
      }
    } catch (error) {
      setTestResult({
        success: false,
        message: `❌ ${t('ai.config.diag.updateFailed')}: ${error instanceof Error ? error.message : t('ai.config.diag.unknownError')}`,
      })
    }
  }

  /**
   * 复制到剪贴板
   */
  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setTestResult({ success: true, message: `✅ ${t('ai.config.diag.copied')}` })
      setTimeout(() => setTestResult(null), 2000)
    })
  }

  /**
   * 测试 API 连接
   */
  const testConnection = async () => {
    if (!diagnostic?.cleanedKey) return

    setTestResult({ success: false, message: `🔄 ${t('ai.config.diag.testingConnection')}` })

    try {
      const response = await fetch('/api/v1/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: 'test',
          api_key: diagnostic.cleanedKey,
        }),
      })

      if (response.ok) {
        setTestResult({
          success: true,
          message: `✅ ${t('ai.config.diag.connectionSuccess')}`,
        })
      } else {
        const errorData = await response.json()
        setTestResult({
          success: false,
          message: `❌ ${t('ai.config.diag.connectionFailed')}: ${errorData.answer || response.statusText}`,
          details: errorData,
        })
      }
    } catch (error) {
      setTestResult({
        success: false,
        message: `❌ ${t('ai.config.diag.networkError')}: ${error instanceof Error ? error.message : t('ai.config.diag.unknownError')}`,
      })
    }
  }

  if (!diagnostic) {
    return (
      <Card className="w-full">
        <CardContent className="flex items-center justify-center py-12">
          <RhineLoader size="lg" decorative />
          <span className="ml-3 text-neutral-600">{t('ai.config.analyzingKey')}</span>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-4">
      {/* 标题栏 */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-lg flex items-center gap-2">
              <Bug className="w-5 h-5 text-secondary-600" />
              {t('ai.config.diag.title')}
            </CardTitle>
            <Button variant="outline" size="sm" onClick={runDiagnostic} disabled={loading}>
              <RefreshCw className={`w-4 h-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
              {t('ai.config.diag.rerun')}
            </Button>
          </div>
        </CardHeader>
      </Card>

      {/* 状态概览 */}
      <Card>
        <CardContent className="pt-6">
          <div className="grid grid-cols-1 min-[480px]:grid-cols-2 md:grid-cols-4 gap-4">
            <div className="p-3 bg-neutral-50 dark:bg-neutral-800 rounded-lg">
              <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mb-1">{t('ai.config.storageSource')}</p>
              <Badge variant={diagnostic.source === 'none' ? 'danger' : 'neutral'}>
                {diagnostic.source || t('ai.config.diag.notConfigured')}
              </Badge>
            </div>

            <div className="p-3 bg-neutral-50 dark:bg-neutral-800 rounded-lg">
              <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mb-1">{t('ai.config.originalLength')}</p>
              <p className="text-lg font-bold">{diagnostic.keyLength} {t('ai.config.diag.chars')}</p>
            </div>

            <div className="p-3 bg-neutral-50 dark:bg-neutral-800 rounded-lg">
              <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mb-1">{t('ai.config.hiddenChars')}</p>
              <p className={`text-lg font-bold ${diagnostic.hiddenCharsRemoved > 0 ? 'text-error-600' : 'text-success-600'}`}>
                {diagnostic.hiddenCharsRemoved} {t('ai.config.diag.countUnit')}
              </p>
            </div>

            <div className="p-3 bg-neutral-50 dark:bg-neutral-800 rounded-lg">
              <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mb-1">{t('ai.config.formatValidity')}</p>
              {diagnostic.isValidFormat ? (
                <CheckCircle2 className="w-6 h-6 text-success-600" />
              ) : (
                <XCircle className="w-6 h-6 text-error-600" />
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* API Key 详情 */}
      {diagnostic.rawKey && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Terminal className="w-4 h-4" />
              {t('ai.config.diag.keyDetails')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {/* 原始 Key */}
              <div>
                <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300 flex items-center gap-2">
                  {t('ai.config.diag.rawValue')}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowRawKey(!showRawKey)}
                    className="!h-6 !px-2"
                  >
                    {showRawKey ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  </Button>
                </label>
                <div className="mt-1 p-3 bg-neutral-900 text-success-400 rounded-md font-mono text-sm break-all relative group">
                  {showRawKey ? diagnostic.rawKey : maskKey(diagnostic.rawKey, t)}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => copyToClipboard(diagnostic.rawKey)}
                    className="absolute top-2 right-2 !h-7 !px-2 opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <ClipboardCopy className="w-3 h-3" />
                  </Button>
                </div>
              </div>

              {/* 清洗后 Key */}
              {diagnostic.hiddenCharsRemoved > 0 && (
                <div>
                  <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
                    {t('ai.config.diag.cleanedValue')}
                  </label>
                  <div className="mt-1 p-3 bg-success-900 text-success-300 rounded-md font-mono text-sm break-all">
                    {maskKey(diagnostic.cleanedKey, t)}
                  </div>
                </div>
              )}

              {/* 操作按钮 */}
              <div className="flex gap-2 pt-2">
                {diagnostic.hiddenCharsRemoved > 0 && (
                  <Button onClick={handleCleanAndFix} size="sm">
                    <Zap className="w-4 h-4 mr-2" />
                    {t('ai.config.diag.cleanAndFix')}
                  </Button>
                )}
                <Button
                  variant="outline"
                  onClick={testConnection}
                  size="sm"
                  disabled={!diagnostic.cleanedKey}
                >
                  <Shield className="w-4 h-4 mr-2" />
                  {t('ai.config.diag.testConnection')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    window.open('https://platform.deepseek.com/', '_blank')
                  }
                >
                  <ExternalLink className="w-4 h-4 mr-2" />
                  {t('ai.config.diag.getNewKey')}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 问题列表 */}
      {diagnostic.issues.length > 0 && (
        <Alert variant={diagnostic.issues.some(i => i.includes('❌')) ? 'destructive' : 'warning'}>
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>
            <div className="space-y-1 mt-2">
              <p className="font-semibold">{t('ai.config.foundIssues')}</p>
              {diagnostic.issues.map((issue, idx) => (
                <p key={idx}>{issue}</p>
              ))}
            </div>
          </AlertDescription>
        </Alert>
      )}

      {/* 建议 */}
      <Card>
        <CardContent className="pt-6">
          <h4 className="font-semibold mb-3 flex items-center gap-2">
            💡 {t('ai.config.diag.suggestionsTitle')}
          </h4>
          <ul className="space-y-2">
            {diagnostic.suggestions.map((suggestion, idx) => (
              <li key={idx} className="text-sm text-neutral-700 dark:text-neutral-300 flex items-start gap-2">
                <span className="text-secondary-500 mt-1">•</span>
                <span>{suggestion}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      {/* 测试结果 */}
      {testResult && (
        <Alert variant={testResult.success ? 'default' : 'destructive'}>
          {testResult.success ? (
            <CheckCircle2 className="h-4 w-4" />
          ) : (
            <XCircle className="h-4 w-4" />
          )}
          <AlertDescription>{testResult.message}</AlertDescription>
        </Alert>
      )}

      {/* 诊断时间戳 */}
      <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] text-right">
        {t('ai.config.diag.lastDiagTime')}: {new Date(diagnostic.timestamp).toLocaleString()}
      </p>
    </div>
  )
}

/**
 * 脱敏显示 API Key
 */
function maskKey(key: string, t: (k: string) => string): string {
  if (!key || key.length <= 12) return key || t('ai.config.diag.empty')
  return `${key.substring(0, 8)}...${key.substring(key.length - 4)}`
}
