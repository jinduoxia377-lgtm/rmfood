/**
 * DocumentUploader - RAG 知识库文档上传组件
 *
 * 支持拖拽/点击上传 PDF、TXT、CSV、MD、HTML、DOCX、XLSX、PPTX 文件
 * （P2-2：与后端 rag_router.ALLOWED_CONTENT_TYPES 对齐，大小限制 50MB）
 * 实时显示上传进度和解析结果
 */

import React, { useState, useCallback, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Upload, X, CheckCircle, AlertCircle, Loader2 } from 'lucide-react'
import { uploadDocument, type DocumentInfo } from '@/api/rag'
import { clsx } from 'clsx'

interface DocumentUploaderProps {
  onUploadSuccess?: (doc: DocumentInfo) => void
  maxSizeMB?: number
}

// P2-2: 与后端 rag_router.ALLOWED_CONTENT_TYPES 一致（8 种文档类型）
const ACCEPTED_TYPES = '.pdf,.txt,.csv,.md,.html,.docx,.xlsx,.pptx'
const ACCEPTED_TYPES_LABEL = 'PDF, TXT, CSV, MD, HTML, DOCX, XLSX, PPTX'
/** 与后端 MAX_FILE_SIZE（50MB）对齐 */
const DEFAULT_MAX_SIZE_MB = 50

export function DocumentUploader({ onUploadSuccess, maxSizeMB = DEFAULT_MAX_SIZE_MB }: DocumentUploaderProps) {
  const { t } = useTranslation()
  const [isDragging, setIsDragging] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [uploadResult, setUploadResult] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const handleFile = useCallback(async (file: File) => {
    // 验证类型
    const ext = '.' + file.name.split('.').pop()?.toLowerCase()
    if (!ACCEPTED_TYPES.includes(ext)) {
      setUploadResult({ type: 'error', message: t('ai.knowledge.unsupportedType', { ext, types: ACCEPTED_TYPES_LABEL }) })
      return
    }

    // 验证大小
    if (file.size > maxSizeMB * 1024 * 1024) {
      setUploadResult({ type: 'error', message: t('ai.knowledge.fileTooLarge', { maxSize: maxSizeMB }) })
      return
    }

    setIsUploading(true)
    setProgress(0)
    setUploadResult(null)

    try {
      const doc = await uploadDocument(file, (p) => setProgress(p))
      setUploadResult({ type: 'success', message: t('ai.knowledge.uploadSuccess', { filename: doc.filename, count: doc.chunk_count }) })
      onUploadSuccess?.(doc)
    } catch (err: any) {
      // P2-3: 后端 detail 为中文原文，en/de 界面直接展示会泄露原始文案；
      // 按 HTTP 状态码映射为本地化文案，不再透传后端中文 detail。
      const status = err?.response?.status as number | undefined
      let message: string
      if (status === 413) {
        message = t('ai.knowledge.fileTooLarge', { maxSize: maxSizeMB })
      } else if (status === 400) {
        message = t('ai.knowledge.uploadParseFailed')
      } else if (status === 401) {
        message = t('ai.knowledge.uploadAuthFailed')
      } else if (status === 403) {
        message = t('ai.knowledge.uploadForbidden')
      } else if (status && status >= 500) {
        message = t('ai.knowledge.uploadServerError')
      } else if (
        !status ||
        err?.code === 'ECONNABORTED' ||
        err?.code === 'ETIMEDOUT' ||
        err?.code === 'ECONNRESET' ||
        err?.code === 'ERR_NETWORK'
      ) {
        message = t('ai.knowledge.uploadNetworkError')
      } else {
        message = t('ai.knowledge.uploadFailed')
      }
      setUploadResult({ type: 'error', message })
    } finally {
      setIsUploading(false)
    }
  }, [maxSizeMB, onUploadSuccess, t])

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
    const file = e.dataTransfer.files[0]
    if (file) handleFile(file)
  }, [handleFile])

  const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) handleFile(file)
    if (inputRef.current) inputRef.current.value = ''
  }, [handleFile])

  return (
    <div className="space-y-3">
      {/* Drop zone —— 用真实 <button> 承载，保证键盘可达（Tab 聚焦 + Enter/Space 触发） */}
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setIsDragging(true) }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        disabled={isUploading}
        aria-label={t('ai.knowledge.selectFileLabel')}
        aria-describedby="document-uploader-hint"
        className={clsx(
          'relative w-full min-h-[44px] cursor-pointer rounded-xl border-2 border-dashed p-6 text-center transition-colors duration-200',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2',
          isDragging
            ? 'border-primary-500 bg-[var(--color-primary-container)]'
            : 'border-[var(--border-color)] bg-card hover:border-primary-400 hover:bg-neutral-50 dark:hover:bg-neutral-800/50',
          isUploading && 'pointer-events-none opacity-60',
        )}
      >
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_TYPES}
          onChange={handleChange}
          className="sr-only"
          tabIndex={-1}
          aria-label={t('ai.knowledge.selectFileLabel')}
        />

        {isUploading ? (
          <div className="space-y-2">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-primary-500" aria-hidden="true" />
            <p className="text-sm text-[var(--text-secondary)]">{t('ai.knowledge.uploading')}</p>
            <div
              role="progressbar"
              aria-valuenow={progress}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={t('ai.knowledge.uploading')}
              className="mx-auto h-1.5 w-full max-w-xs rounded-full bg-neutral-200 dark:bg-neutral-700"
            >
              <div
                className="h-1.5 rounded-full bg-primary-500 transition-[width] duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="text-xs tabular-nums text-[var(--text-muted)]">{progress}%</p>
          </div>
        ) : (
          <div className="space-y-2">
            <Upload className="mx-auto h-8 w-8 text-[var(--text-muted)]" aria-hidden="true" />
            <p className="text-sm text-[var(--text-secondary)]">
              {t('ai.knowledge.dropHint')} <span className="font-semibold text-primary-700 dark:text-primary-600">{t('ai.knowledge.clickSelect')}</span>
            </p>
            <p id="document-uploader-hint" className="text-xs text-[var(--text-muted)]">
              {t('ai.knowledge.formatHint', { types: ACCEPTED_TYPES_LABEL, maxSize: maxSizeMB })}
            </p>
          </div>
        )}
      </button>

      {/* Result message */}
      {uploadResult && (
        <div
          role={uploadResult.type === 'success' ? 'status' : 'alert'}
          aria-live={uploadResult.type === 'success' ? 'polite' : 'assertive'}
          className={clsx(
            'flex items-start gap-2 rounded-lg p-3 text-sm',
            uploadResult.type === 'success'
              ? 'bg-[var(--color-success-bg)] text-[var(--text-primary)]'
              : 'bg-[var(--color-error-bg)] text-[var(--text-primary)]',
          )}
        >
          {uploadResult.type === 'success'
            ? <CheckCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-success)]" aria-hidden="true" />
            : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-error)]" aria-hidden="true" />
          }
          <p className="flex-1">{uploadResult.message}</p>
          <button
            type="button"
            onClick={() => setUploadResult(null)}
            aria-label={t('ai.knowledge.close')}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  )
}
