/**
 * ComposerStatusBar — DSH StatsLine 风格会话状态条 (v2.0)
 *
 * 设计原则（对标 DSH StatsLine）：
 * - 紧凑单行，极低视觉权重
 * - 关键指标：轮次、TTFT（首 token 延迟）、吞吐量、模型
 * - 仅在对话有内容时显示
 *
 * @version 2.0.0
 */
import React from 'react'
import { useTranslation } from 'react-i18next'
import { Cpu, Clock, Zap, Activity } from 'lucide-react'

interface ComposerStatusBarProps {
  messageCount: number
  assistantCount: number
  elapsedSeconds?: number
  modelName?: string
  ragStatus?: string | null
  /** TTFT（毫秒），对应 DSH 的 ttftMs */
  ttftMs?: number
  /** 生成速度（tokens/秒），对应 DSH 的 tokensPerSecond */
  tokensPerSecond?: number
  /** 上下文使用量（tokens） */
  contextTokens?: number
  /** 上下文上限（tokens） */
  contextLimit?: number
}

/**
 * 对话时长格式化：秒 → 可读短文本。
 *
 * 旧实现只换到分钟（`${floor(s/60)}m${s%60}s`），跨天会话会输出 `5816m2s`（4 天 = 348962s）
 * 这种不可读数字；现按 d/h/m/s 分级（天/小时级不再展开秒）。
 */
function formatElapsed(seconds: number): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return '0s'
  const total = Math.floor(seconds)
  if (total < 60) return `${total}s`
  const days = Math.floor(total / 86400)
  const hours = Math.floor((total % 86400) / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const secs = total % 60
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${minutes}m`
  return secs > 0 ? `${minutes}m${secs}s` : `${minutes}m`
}

function formatTokens(n: number): string {
  if (n < 1000) return `${n}`
  if (n < 1000000) return `${(n / 1000).toFixed(1)}K`
  return `${(n / 1000000).toFixed(1)}M`
}

export default function ComposerStatusBar({
  messageCount,
  assistantCount,
  elapsedSeconds,
  modelName,
  ragStatus,
  ttftMs,
  tokensPerSecond,
  contextTokens,
  contextLimit,
}: ComposerStatusBarProps) {
  const { t } = useTranslation()
  // 仅在有实质性内容时显示
  if (messageCount === 0 && !elapsedSeconds && !ttftMs) return null

  const contextPercent = contextTokens && contextLimit
    ? Math.round((contextTokens / contextLimit) * 100)
    : null

  return (
    <div className="flex items-center gap-2 px-4 py-1.5 text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] select-none flex-wrap">
      {/* 对话轮次 */}
      {assistantCount > 0 && (
        <span className="flex items-center gap-1">
          <Cpu className="w-3 h-3" />
          <span>{t('ai.chat.composer.rounds', { count: assistantCount })}</span>
        </span>
      )}

      {/* TTFT */}
      {ttftMs !== undefined && ttftMs > 0 && (
        <span className="flex items-center gap-1">
          <Activity className="w-3 h-3" />
          <span>TTFT {ttftMs < 1000 ? `${ttftMs}ms` : `${(ttftMs / 1000).toFixed(1)}s`}</span>
        </span>
      )}

      {/* 吞吐量 */}
      {tokensPerSecond !== undefined && tokensPerSecond > 0 && (
        <span className="flex items-center gap-1">
          <Zap className="w-3 h-3" />
          <span>{tokensPerSecond.toFixed(1)} tok/s</span>
        </span>
      )}

      {/* 对话时长 */}
      {elapsedSeconds !== undefined && elapsedSeconds > 0 && (
        <span className="flex items-center gap-1">
          <Clock className="w-3 h-3" />
          <span>{formatElapsed(elapsedSeconds)}</span>
        </span>
      )}

      {/* 消息总数 */}
      {messageCount > 0 && (
        <span className="flex items-center gap-1">
          <span>·</span>
          <span>{t('ai.chat.composer.messages', { count: messageCount })}</span>
        </span>
      )}

      {/* 上下文占用 */}
      {contextPercent !== null && (
        <>
          <span className="flex items-center gap-1">
            <span>·</span>
            <span className={contextPercent > 80 ? 'text-warning-500' : contextPercent > 60 ? 'text-warning-600 dark:text-warning-700' : ''}>
              {formatTokens(contextTokens!)} / {formatTokens(contextLimit!)}
            </span>
          </span>
        </>
      )}

      {/* 模型标签 */}
      {modelName && (
        <>
          <span className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">·</span>
          <span className="hidden sm:inline text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{modelName}</span>
        </>
      )}

      {/* RAG 状态 */}
      {ragStatus && (
        <>
          <span className="text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">·</span>
          <span className={ragStatus === t('ai.chat.composer.ragReady') ? 'text-success-500/70' : 'text-warning-500/70'}>
            {ragStatus}
          </span>
        </>
      )}
    </div>
  )
}
