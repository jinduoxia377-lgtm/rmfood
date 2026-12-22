/**
 * MarkdownRenderer — 专业级 Markdown 渲染引擎（零外部依赖）
 *
 * 支持：标题层级、粗体/斜体/删除线/高亮/键盘键/上下标、链接、图片、
 *       专业表格（对齐/斑马纹/sticky表头/响应式）、嵌套引用块、
 *       嵌套列表+任务列表、Callout提示块、增强代码块（行号/文件名/折叠）、
 *       数学公式（行内/块级）、脚注、自动目录、分隔线变体
 */
import React, { useState, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Copy, Check, ChevronDown, ChevronUp,
  Info, AlertTriangle, CheckCircle, XCircle, Lightbulb, MessageSquare,
  Image as ImageIcon, Link2, Hash
} from 'lucide-react'

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface MarkdownRendererProps {
  content: string
  /**
   * 是否渲染内置的 h2 目录（默认：h2 ≥ 3 时显示，保持 AI 对话既有行为）。
   * 新闻详情页自带 sticky 目录，传 `false` 关闭内置目录（02-frontend §6.6）。
   */
  showToc?: boolean
  /** 正文外层附加类名（如新闻页的 `news-article` 作用域） */
  className?: string
}

type AlignType = 'left' | 'center' | 'right'

type CalloutType = 'INFO' | 'WARNING' | 'SUCCESS' | 'ERROR' | 'TIP' | 'NOTE'

interface HeadingInfo {
  level: number
  text: string
  id: string
}

type TranslateFn = (key: string, options?: Record<string, unknown>) => string

/* ------------------------------------------------------------------ */
/*  Constants                                                          */
/* ------------------------------------------------------------------ */

/** 生成 Callout 配置（文案走 i18n，语言切换后重新求值） */
function getCalloutConfig(t: TranslateFn): Record<CalloutType, {
  icon: typeof Info
  label: string
  bgColor: string
  borderColor: string
  iconColor: string
  titleColor: string
}> {
  return {
    INFO:     { icon: Info,          label: t('ai.markdown.info'),     bgColor: 'bg-secondary-50 dark:bg-secondary-950/40', borderColor: 'border-secondary-200 dark:border-secondary-800', iconColor: 'text-secondary-500',    titleColor: 'text-secondary-700 dark:text-secondary-700' },
    WARNING:  { icon: AlertTriangle,  label: t('ai.markdown.warning'),  bgColor: 'bg-warning-50 dark:bg-warning-950/40', borderColor: 'border-warning-200 dark:border-warning-800', iconColor: 'text-warning-500',  titleColor: 'text-warning-700 dark:text-warning-700' },
    SUCCESS:  { icon: CheckCircle,    label: t('ai.markdown.success'),  bgColor: 'bg-success-50 dark:bg-success-950/40', borderColor: 'border-success-200 dark:border-success-800', iconColor: 'text-success-500',  titleColor: 'text-success-700 dark:text-success-600' },
    ERROR:    { icon: XCircle,       label: t('ai.markdown.error'),    bgColor: 'bg-error-50 dark:bg-error-950/40', borderColor: 'border-error-200 dark:border-error-800', iconColor: 'text-error-500',    titleColor: 'text-error-700 dark:text-error-600' },
    TIP:      { icon: Lightbulb,     label: t('ai.markdown.tip'),      bgColor: 'bg-accent-50 dark:bg-accent-950/40', borderColor: 'border-accent-200 dark:border-accent-800', iconColor: 'text-accent-500',  titleColor: 'text-accent-700 dark:text-accent-700' },
    NOTE:     { icon: MessageSquare,  label: t('ai.markdown.note'),   bgColor: 'bg-neutral-50 dark:bg-neutral-900/40', borderColor: 'border-neutral-200 dark:border-neutral-700', iconColor: 'text-neutral-500',   titleColor: 'text-neutral-700 dark:text-neutral-300' },
  }
}

// 语言色一律走合规主题 token（neutral-*/primary-*），不使用裸 hex 兜底。
// 语言身份由旁边的文字标签 displayLang 区分，圆点仅为装饰性点缀，
// 因此无需为每种语言保留品牌色——按语言族粗分组即可满足视觉区分。
const LANG_COLORS: Record<string, string> = {
  python: 'var(--color-primary-500)', javascript: 'var(--color-primary-600)', typescript: 'var(--color-primary-500)',
  java: 'var(--color-primary-600)', go: 'var(--color-primary-500)', rust: 'var(--color-neutral-500)', cpp: 'var(--color-neutral-500)',
  c: 'var(--color-neutral-500)', ruby: 'var(--color-primary-600)', php: 'var(--color-primary-500)', swift: 'var(--color-primary-600)',
  kotlin: 'var(--color-primary-500)', shell: 'var(--color-neutral-400)', bash: 'var(--color-neutral-400)',
  json: 'var(--color-neutral-500)', sql: 'var(--color-primary-600)', html: 'var(--color-primary-600)', css: 'var(--color-primary-500)',
  yaml: 'var(--color-primary-600)', markdown: 'var(--color-primary-500)', default: 'var(--color-neutral-400)',
}

const BULLET_STYLES = ['\u2022', '\u25CB', '\u25AA'] /* • ◦ ▪ */

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

/** 生成安全的 anchor id */
function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\w\u4e00-\u9fff]+/g, '-')
    .replace(/^-|-$/g, '')
}

/**
 * URL 协议白名单（P1-11 XSS 纵深防御）。
 * React 会对 <a href>/<img src> 做部分净化，但不依赖其版本行为——渲染前自行校验。
 * 链接仅放行 http/https/mailto；图片仅放行 http/https/data:image。
 * 不在白名单内（如 javascript: / data:text/html: / vbscript:）→ 由调用方降级为纯文本。
 */
const SAFE_LINK_PROTOCOLS = ['http:', 'https:', 'mailto:']
const SAFE_IMAGE_PROTOCOLS = ['http:', 'https:', 'data:image']

function isSafeUrl(url: string, allowed: string[]): boolean {
  const trimmed = (url || '').trim()
  if (!trimmed) return false
  const lowered = trimmed.toLowerCase()
  // data: URL 不能全权交给 URL 构造器（data:text/html 危险），按前缀精确判断
  if (lowered.startsWith('data:')) {
    return allowed.some(a => lowered.startsWith(a))
  }
  try {
    const parsed = new URL(trimmed, 'http://placeholder.invalid')
    return allowed.includes(parsed.protocol)
  } catch {
    return false
  }
}

/** 解析表格分隔行获取列对齐方式 */
function parseAlignments(separatorRow: string[]): AlignType[] {
  return separatorRow.map(cell => {
    const trimmed = cell.trim()
    if (trimmed.startsWith(':') && trimmed.endsWith(':')) return 'center'
    if (trimmed.endsWith(':')) return 'right'
    return 'left'
  })
}

/** 检测 callout 类型 */
function detectCalloutType(line: string): CalloutType | null {
  const m = line.match(/^>\s*\[!(INFO|WARNING|SUCCESS|ERROR|TIP|NOTE)\]\s*(.*)/)
  if (!m) return null
  return m[1] as CalloutType
}

/* ------------------------------------------------------------------ */
/*  Markdown parsing (pure function, memoized via useMemo)              */
/* ------------------------------------------------------------------ */

interface ParseResult {
  elements: React.ReactNode[]
  headings: HeadingInfo[]
}

function parseMarkdown(content: string, t: TranslateFn): ParseResult {
  if (!content) return { elements: [], headings: [] }

  const lines = content.split('\n')
  const elements: React.ReactNode[] = []
  const headings: HeadingInfo[] = []

  // --- 状态机变量 ---
  let inCodeBlock = false
  let codeContent = ''
  let codeLang = ''
  let codeFilename = ''

  let inTable = false
  let tableRows: string[][] = []

  let inBlockquote = false
  let bqLines: string[] = []
  let bqNestLevel = 0

  let inCallout = false
  let calloutType: CalloutType | null = null
  let calloutTitle = ''
  let calloutLines: string[] = []

  let inMathBlock = false
  let mathContent = ''

  // --- 脚注收集 ---
  const footnotes: Map<string, string> = new Map()

  /* ---- flush helpers ---- */

  const flushTable = () => {
    if (tableRows.length < 2) { tableRows = []; return }
    elements.push(
      <TableRenderer key={`table-${elements.length}`} rows={tableRows} />
    )
    tableRows = []
  }

  const flushBlockquote = () => {
    if (bqLines.length > 0) {
      elements.push(
        <BlockquoteRenderer key={`bq-${elements.length}`} lines={bqLines} nestLevel={bqNestLevel} />
      )
      bqLines = []
      bqNestLevel = 0
    }
  }

  const flushCallout = () => {
    if (calloutLines.length > 0 && calloutType) {
      elements.push(
        <CalloutBlock key={`callout-${elements.length}`}
          type={calloutType} title={calloutTitle} lines={calloutLines}
        />
      )
      calloutLines = []
      calloutType = null
      calloutTitle = ''
    }
    inCallout = false
  }

  /* ---- 主循环 ---- */

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const trimmedLine = line.trim()

    // ====== 代码块 ======
    if (trimmedLine.startsWith('```')) {
      if (inTable) { flushTable(); inTable = false }
      if (inBlockquote) { flushBlockquote(); inBlockquote = false }
      if (inCallout) flushCallout()

      if (inCodeBlock) {
        elements.push(
          <CodeBlockEnhanced key={`code-${elements.length}`}
            code={codeContent} lang={codeLang} filename={codeFilename}
          />
        )
        codeContent = ''
        codeLang = ''
        codeFilename = ''
        inCodeBlock = false
      } else {
        inCodeBlock = true
        const langStr = trimmedLine.slice(3).trim()
        const colonIdx = langStr.indexOf(':')
        if (colonIdx > 0) {
          codeLang = langStr.slice(0, colonIdx).trim()
          codeFilename = langStr.slice(colonIdx + 1).trim()
        } else {
          codeLang = langStr
          codeFilename = ''
        }
      }
      continue
    }

    if (inCodeBlock) {
      codeContent += (codeContent ? '\n' : '') + line
      continue
    }

    // ====== 块级数学公式 $$...$$ ======
    if (trimmedLine.startsWith('$$')) {
      if (inTable) { flushTable(); inTable = false }
      if (inBlockquote) { flushBlockquote(); inBlockquote = false }
      if (inCallout) flushCallout()

      if (inMathBlock) {
        elements.push(
          <div key={`math-${elements.length}`} className="chat-md-math-block">
            <span className="chat-md-math-label">{t('ai.markdown.formula')}</span>
            <pre className="chat-md-math-content">{mathContent}</pre>
          </div>
        )
        mathContent = ''
        inMathBlock = false
      } else {
        inMathBlock = true
      }
      continue
    }

    if (inMathBlock) {
      mathContent += (mathContent ? '\n' : '') + line
      continue
    }

    // ====== 表格 ======
    if (trimmedLine.startsWith('|') && trimmedLine.endsWith('|')) {
      if (inBlockquote) { flushBlockquote(); inBlockquote = false }
      if (inCallout) flushCallout()

      const cells = line.split('|').filter(c => c !== '')
      if (!inTable) { inTable = true; tableRows = [] }
      tableRows.push(cells)
      continue
    } else if (inTable) {
      if (trimmedLine === '' && i + 1 < lines.length && lines[i + 1].trim().startsWith('|')) {
        continue
      }
      flushTable()
      inTable = false
    }

    // ====== 引用块 / Callout ======
    if (trimmedLine.startsWith('>')) {
      const ct = detectCalloutType(trimmedLine)
      if (ct && !inCallout && !inBlockquote) {
        if (inBlockquote) flushBlockquote()
        inCallout = true
        calloutType = ct
        const titleMatch = trimmedLine.match(/^>\s*\[!\w+\]\s*(.*)/)
        calloutTitle = titleMatch?.[1] || ''
        calloutLines = []
        continue
      }

      if (inCallout) {
        const contentLine = trimmedLine.replace(/^>\s*/, '')
        calloutLines.push(contentLine)
        continue
      }

      if (!inBlockquote) {
        inBlockquote = true
        bqLines = []
        bqNestLevel = 0
      }

      let lvl = 0
      let rest = trimmedLine
      while (rest.startsWith('>')) { lvl++; rest = rest.slice(1).trimStart() }
      if (lvl > bqNestLevel) bqNestLevel = lvl
      bqLines.push(rest)
      continue
    } else {
      if (inBlockquote) { flushBlockquote(); inBlockquote = false }
      if (inCallout) flushCallout()
    }

    // ====== 脚注定义 ======
    const fnDefMatch = trimmedLine.match(/^\[\^(\d+)\]:\s*(.*)/)
    if (fnDefMatch) {
      footnotes.set(fnDefMatch[1], fnDefMatch[2])
      continue
    }

    // ====== 空行 ======
    if (trimmedLine === '') {
      elements.push(<div key={`sp-${i}`} className="h-2" />)
      continue
    }

    // ====== 标题 H1-H4 ======
    const h4Match = trimmedLine.match(/^####\s+(.+)/)
    if (h4Match) {
      const text = h4Match[1]
      const id = slugify(text)
      headings.push({ level: 4, text, id })
      elements.push(
        <h4 key={i} id={id} className="chat-md-h4">
          {renderInline(text)}
        </h4>
      )
      continue
    }
    const h3Match = trimmedLine.match(/^###\s+(.+)/)
    if (h3Match) {
      const text = h3Match[1]
      const id = slugify(text)
      headings.push({ level: 3, text, id })
      elements.push(
        <h3 key={i} id={id} className="chat-md-h3">
          {renderInline(text)}
        </h3>
      )
      continue
    }
    const h2Match = trimmedLine.match(/^##\s+(.+)/)
    if (h2Match) {
      const text = h2Match[1]
      const id = slugify(text)
      headings.push({ level: 2, text, id })
      elements.push(
        <h2 key={i} id={id} className="chat-md-h2">
          {renderInline(text)}
        </h2>
      )
      continue
    }
    const h1Match = trimmedLine.match(/^#\s+(.+)/)
    if (h1Match) {
      const text = h1Match[1]
      const id = slugify(text)
      headings.push({ level: 1, text, id })
      elements.push(
        <h1 key={i} id={id} className="chat-md-h1">
          {renderInline(text)}
        </h1>
      )
      continue
    }

    // ====== 分隔线变体 ======
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmedLine)) {
      elements.push(<hr key={i} className="chat-md-hr" />)
      continue
    }

    // ====== 任务列表 ======
    const taskMatch = trimmedLine.match(/^(\s*)[-*+]\s+\[([ xX])\]\s+(.*)/)
    if (taskMatch) {
      const indent = taskMatch[1].length
      const checked = taskMatch[2].toLowerCase() === 'x'
      const text = taskMatch[3]
      elements.push(
        <div key={i} className={`chat-md-task-item ${indent >= 2 ? 'chat-md-nested-1' : indent >= 4 ? 'chat-md-nested-2' : ''}`}>
          <span className={`chat-md-checkbox ${checked ? 'chat-md-checked' : ''}`}>
            {checked ? '\u2713' : ''}
          </span>
          <span className={`${checked ? 'line-through opacity-60' : ''}`}>{renderInline(text)}</span>
        </div>
      )
      continue
    }

    // ====== 无序列表（含嵌套） ======
    const ulMatch = trimmedLine.match(/^(\s*)[-*+]\s+(.*)/)
    if (ulMatch) {
      const indent = ulMatch[1].length
      const text = ulMatch[2]
      const depth = Math.min(Math.floor(indent / 2), 2)
      elements.push(
        <div key={i} className={`chat-md-ul-item ${depth > 0 ? `chat-md-nested-${depth}` : ''}`}>
          <span className="chat-md-bullet">{BULLET_STYLES[depth]}</span>
          <span>{renderInline(text)}</span>
        </div>
      )
      continue
    }

    // ====== 有序列表 ======
    const olMatch = trimmedLine.match(/^(\s*)(\d+)[.)]\s+(.*)/)
    if (olMatch) {
      const num = olMatch[2]
      const text = olMatch[3]
      const indent = olMatch[1].length
      const depth = Math.min(Math.floor(indent / 2), 2)
      elements.push(
        <div key={i} className={`chat-md-ol-item ${depth > 0 ? `chat-md-nested-${depth}` : ''}`}>
          <span className="chat-md-ol-num">{num}.</span>
          <span>{renderInline(text)}</span>
        </div>
      )
      continue
    }

    // ====== 图片 ======
    const imgMatch = trimmedLine.match(/^!\[([^\]]*)\]\(([^)]+)\)$/)
    if (imgMatch) {
      const src = imgMatch[2]
      const alt = imgMatch[1]
      elements.push(
        <figure key={i} className="chat-md-figure">
          {isSafeUrl(src, SAFE_IMAGE_PROTOCOLS) ? (
            <img src={src} alt={alt} className="chat-md-img" loading="lazy" />
          ) : (
            // 不安全协议（javascript:/data:非图片等）→ 不渲染 <img>，降级为纯文本说明
            <span className="chat-md-img-blocked">{alt}</span>
          )}
          {alt && <figcaption className="chat-md-figcaption">{alt}</figcaption>}
        </figure>
      )
      continue
    }

    // ====== 普通段落（含内联公式和脚注） ======
    elements.push(
      <p key={i} className="chat-md-p">
        {renderInline(trimmedLine, footnotes)}
      </p>
    )
  }

  // ---- 收尾未闭合的状态 ----
  if (inCodeBlock && codeContent) {
    elements.push(
      <CodeBlockEnhanced key={`code-end`} code={codeContent} lang={codeLang} filename={codeFilename} />
    )
  }
  if (inTable) flushTable()
  if (inBlockquote) flushBlockquote()
  if (inCallout) flushCallout()
  if (inMathBlock && mathContent) {
    elements.push(
      <div key={`math-end`} className="chat-md-math-block">
        <span className="chat-md-math-label">{t('ai.markdown.formula')}</span>
        <pre className="chat-md-math-content">{mathContent}</pre>
      </div>
    )
  }

  // ---- 脚注渲染 ----
  if (footnotes.size > 0) {
    elements.push(
      <footer key="footnotes" className="chat-md-footnotes">
        <div className="chat-md-footnotes-divider" />
        {Array.from(footnotes.entries()).map(([key, value]) => (
          <div key={key} className="chat-md-footnote-item">
            <sup className="chat-md-footnote-ref"><a href={`#fn-${key}`} id={`fnref-${key}`}>{key}</a></sup>
            <span>{renderInline(value)}</span>
          </div>
        ))}
      </footer>
    )
  }

  return { elements, headings }
}

/* ------------------------------------------------------------------ */
/*  Main Component                                                     */
/* ------------------------------------------------------------------ */

export default function MarkdownRenderer({ content, showToc, className }: MarkdownRendererProps) {
  const { t } = useTranslation()
  const { elements, headings } = useMemo(
    () => parseMarkdown(content, t),
    [content, t],
  )

  const h2Headings = headings.filter(h => h.level === 2)
  // 默认值不变（AI 对话零回归）：仅在调用方显式传 showToc 时才改变行为
  const showTOC = showToc ?? (h2Headings.length >= 3)

  return (
    <div className={['chat-md-root', className].filter(Boolean).join(' ')}>
      {showTOC && (
        <nav className="chat-md-toc">
          <details open>
            <summary className="chat-md-toc-summary">
              <Hash className="w-3.5 h-3.5" />
              <span>{t('ai.markdown.toc')}</span>
              <ChevronDown className="w-3 h-3 chat-md-toc-chevron" />
            </summary>
            <ol className="chat-md-toc-list">
              {h2Headings.map(h => (
                <li key={h.id}>
                  <a href={`#${h.id}`} className="chat-md-toc-link">{h.text}</a>
                </li>
              ))}
            </ol>
          </details>
        </nav>
      )}
      {elements}
    </div>
  )
}

/*  内联渲染引擎                                                        */
/* ================================================================== */

/** 中文排版优化：在中英文/数字之间自动插入空格（如"人参ginseng" → "人参 ginseng"） */
function improveZhTypography(text: string): string {
  return text
    // 中文后接英文/数字：加空格
    .replace(/([\u4e00-\u9fff])([A-Za-z0-9])/g, '$1 $2')
    // 英文/数字后接中文：加空格
    .replace(/([A-Za-z0-9])([\u4e00-\u9fff])/g, '$1 $2')
    // 中文与半角标点之间的多余空格规整（避免重复空格）
    .replace(/\s+/g, ' ')
}

/**
 * 渲染内联格式：粗体、斜体、删除线、高亮、键盘键、上标、下标、
 *             行内代码、链接、图片、行内数学公式、脚注引用
 */
function renderInline(text: string, footnotes?: Map<string, string>): React.ReactNode {
  const parts: React.ReactNode[] = []
  let remaining = text
  let idx = 0

  while (remaining.length > 0) {
    // 按优先级匹配各种内联格式
    const patterns: Array<{
      regex: RegExp
      type: string
      groupIndex?: number
    }> = [
      // 粗体 **text** （放在前面避免被其他 * 规则捕获）
      { regex: /\*\*(.+?)\*\*/s, type: 'bold', groupIndex: 1 },
      // 斜体 *text* 或 _text_（排除已匹配的 **）
      { regex: /(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/s, type: 'italic', groupIndex: 1 },
      // 删除线 ~~text~~
      { regex: /~~(.+?)~~/s, type: 'strikethrough', groupIndex: 1 },
      // 高亮 ==text==
      { regex: /==(.+?)==/s, type: 'highlight', groupIndex: 1 },
      // 键盘按键 [[text]] 或 <kbd>text</kbd>
      { regex: /\[\[(.+?)\]\]/s, type: 'kbd', groupIndex: 1 },
      { regex: /<kbd>(.+?)<\/kbd>/is, type: 'kbd', groupIndex: 1 },
      // 上标 ^text^
      { regex: /\^(.+?)\^/s, type: 'sup', groupIndex: 1 },
      // 下标 ~text~（非删除线上下文时）
      { regex: /(?<!~~)~(.+?)~(?!~~)/s, type: 'sub', groupIndex: 1 },
      // 行内代码 `code`
      { regex: /`([^`\n]+)`/, type: 'code', groupIndex: 1 },
      // 行内数学公式 $...$
      { regex: /\$(.+?)\$/, type: 'math-inline', groupIndex: 1 },
      // 图片 ![alt](url)
      { regex: /!\[([^\]]*)\]\(([^)]+)\)/, type: 'image' },
      // 链接 [text](url)
      { regex: /\[([^\]]+)\]\(([^)]+)\)/, type: 'link' },
      // 脚注引用 [^1]
      { regex: /\[\^(\d+)\]/, type: 'footnote-ref', groupIndex: 1 },
    ]

    let earliestIndex = remaining.length + 1
    let earliestMatch: RegExpMatchArray | null = null
    let matchType = ''

    for (const p of patterns) {
      const match = remaining.match(p.regex)
      if (match && match.index! < earliestIndex) {
        earliestIndex = match.index!
        earliestMatch = match
        matchType = p.type
      }
    }

    if (!earliestMatch || earliestIndex >= remaining.length) {
      parts.push(improveZhTypography(remaining))
      break
    }

    // 前缀文本
    if (earliestIndex > 0) {
      parts.push(improveZhTypography(remaining.slice(0, earliestIndex)))
    }

    // 根据类型渲染
    switch (matchType) {
      case 'bold':
        parts.push(<strong key={idx++} className="chat-md-bold">{earliestMatch[1]}</strong>)
        break
      case 'italic':
        parts.push(<em key={idx++} className="chat-md-italic">{earliestMatch[1]}</em>)
        break
      case 'strikethrough':
        parts.push(<del key={idx++} className="chat-md-del">{earliestMatch[1]}</del>)
        break
      case 'highlight':
        parts.push(<mark key={idx++} className="chat-md-mark">{earliestMatch[1]}</mark>)
        break
      case 'kbd':
        parts.push(<kbd key={idx++} className="chat-md-kbd">{earliestMatch[1]}</kbd>)
        break
      case 'sup':
        parts.push(<sup key={idx++} className="chat-md-sup">{earliestMatch[1]}</sup>)
        break
      case 'sub':
        parts.push(<sub key={idx++} className="chat-md-sub">{earliestMatch[1]}</sub>)
        break
      case 'code':
        parts.push(<code key={idx++} className="chat-md-inline-code">{earliestMatch[1]}</code>)
        break
      case 'math-inline':
        parts.push(
          <code key={idx++} className="chat-md-math-inline">{earliestMatch[1]}</code>
        )
        break
      case 'image': {
        const src = earliestMatch[2]
        const alt = earliestMatch[1] || ''
        if (isSafeUrl(src, SAFE_IMAGE_PROTOCOLS)) {
          parts.push(
            <img key={idx++} src={src} alt={alt} className="chat-md-inline-img" />
          )
        } else {
          // 不安全协议 → 降级为纯文本 alt，不渲染 <img>
          parts.push(
            <span key={idx++} className="chat-md-img-blocked">{alt}</span>
          )
        }
        break
      }
      case 'link': {
        const href = earliestMatch[2]
        const text = earliestMatch[1]
        if (isSafeUrl(href, SAFE_LINK_PROTOCOLS)) {
          parts.push(
            <a key={idx++} href={href} target="_blank" rel="noopener noreferrer" className="chat-md-link">
              {text}
              <Link2 className="inline w-3 h-3 ml-0.5 opacity-50" />
            </a>
          )
        } else {
          // 不安全协议（javascript:/data:等）→ 降级为纯文本，不渲染可点击 <a>
          parts.push(
            <span key={idx++} className="chat-md-link-blocked">{text}</span>
          )
        }
        break
      }
      case 'footnote-ref': {
        const refKey = earliestMatch[1]
        const hasDef = footnotes?.has(refKey)
        parts.push(
          <sup key={idx++}>
            <a href={`#fnref-${refKey}`} id={`fn-${refKey}`}
              className={`chat-md-fn-ref ${hasDef ? '' : 'chat-md-fn-missing'}`}>
              [{refKey}]
            </a>
          </sup>
        )
        break
      }
      default:
        parts.push(earliestMatch[0])
    }

    remaining = remaining.slice(earliestIndex + earliestMatch[0].length)
  }

  return parts.length > 0 ? parts : text
}

/* ================================================================== */
/*  子组件：专业表格                                                    */
/* ================================================================== */

interface TableProps {
  rows: string[][]
}

function TableRenderer({ rows }: TableProps) {
  const { t } = useTranslation()
  if (rows.length < 2) return null

  const headerRow = rows[0]
  const separatorRow = rows[1]
  const dataRows = rows.slice(2).filter(r =>
    !r.every(c => /^[-:\s]+$/.test(c))
  )

  if (headerRow.length === 0) return null

  const alignments = parseAlignments(separatorRow)
  const isLongTable = dataRows.length > 5

  const alignClass = (align: AlignType) => {
    switch (align) {
      case 'center': return 'text-center'
      case 'right':  return 'text-right'
      default:       return 'text-left'
    }
  }

  return (
    <div className="chat-md-table-wrap">
      <table className="chat-md-table">
        <thead className={isLongTable ? 'chat-md-thead-sticky' : ''}>
          <tr>
            {headerRow.map((cell, i) => (
              <th key={i} className={`chat-md-th ${alignClass(alignments[i] || 'left')}`}>
                {renderInline(cell.trim())}
              </th>
            ))}
          </tr>
        </thead>
        {dataRows.length > 0 ? (
          <tbody>
            {dataRows.map((row, ri) => (
              <tr key={ri} className={ri % 2 === 1 ? 'chat-md-row-alt' : ''}>
                {row.map((cell, ci) => (
                  <td key={ci} className={`chat-md-td ${alignClass(alignments[ci] || 'left')}`}>
                    {renderInline(cell.trim())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        ) : (
          <tbody>
            <tr>
              <td colSpan={headerRow.length} className="chat-md-empty-cell">
                <ImageIcon className="w-4 h-4 opacity-30 mb-1" />
                <span>{t('ai.markdown.emptyData')}</span>
              </td>
            </tr>
          </tbody>
        )}
      </table>
    </div>
  )
}

/* ================================================================== */
/*  子组件：引用块                                                      */
/* ================================================================== */

interface BlockquoteProps {
  lines: string[]
  nestLevel: number
}

function BlockquoteRenderer({ lines, nestLevel }: BlockquoteProps) {
  // 嵌套颜色递进：每层使用更淡的色调
  const borderColors = [
    'border-l-blue-400 bg-secondary-50/40 dark:bg-secondary-950/20',
    'border-l-accent-400 bg-accent-50/40 dark:bg-accent-950/20',
    'border-l-emerald-400 bg-primary-50/40 dark:bg-success-950/20',
  ]
  const styleIdx = Math.min(nestLevel - 1, borderColors.length - 1)

  return (
    <blockquote className={`chat-md-blockquote ${borderColors[styleIdx]}`}>
      {lines.map((l, i) => (
        <p key={i} className="chat-md-bq-line">{renderInline(l)}</p>
      ))}
    </blockquote>
  )
}

/* ================================================================== */
/*  子组件：Callout 提示块                                              */
/* ================================================================== */

interface CalloutProps {
  type: CalloutType
  title: string
  lines: string[]
}

function CalloutBlock({ type, title, lines }: CalloutProps) {
  const { t } = useTranslation()
  const config = getCalloutConfig(t)[type]
  const Icon = config.icon

  return (
    <div className={`chat-md-callout ${config.bgColor} ${config.borderColor}`}>
      <div className="chat-md-callout-header">
        <Icon className={`w-4 h-4 ${config.iconColor} flex-shrink-0`} />
        <span className={`chat-md-callout-title ${config.titleColor}`}>
          {title || config.label}
        </span>
      </div>
      <div className="chat-md-callout-body">
        {lines.map((l, i) => (
          <p key={i} className="chat-md-callout-line">{renderInline(l)}</p>
        ))}
      </div>
    </div>
  )
}

/* ================================================================== */
/*  子组件：增强代码块                                                   */
/* ================================================================== */

interface CodeBlockProps {
  code: string
  lang?: string
  filename?: string
}

function CodeBlockEnhanced({ code, lang, filename }: CodeBlockProps) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  const [expanded, setExpanded] = useState(true)

  const codeLines = code.split('\n')
  const isShort = codeLines.length <= 20
  const isLong = codeLines.length > 15
  // 短代码自动显示行号，长代码默认折叠
  const showLineNumbers = isShort
  const shouldCollapse = isLong

  const displayLang = lang || 'text'
  const langColor = LANG_COLORS[displayLang.toLowerCase()] || LANG_COLORS.default

  const handleCopy = () => {
    navigator.clipboard.writeText(code).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }).catch(() => {})
  }

  const visibleCode = expanded ? code : codeLines.slice(0, 15).join('\n')

  return (
    <div className="chat-md-code-block">
      {/* 头部栏 */}
      <div className="chat-md-code-header">
        <div className="chat-md-code-meta">
          {/* 语言标识圆点 */}
          <span
            className="chat-md-lang-dot"
            style={{ backgroundColor: langColor }}
          />
          <span className="chat-md-lang-label">{displayLang}</span>
          {filename && (
            <>
              <span className="chat-md-code-sep">:</span>
              <span className="chat-md-filename">{filename}</span>
            </>
          )}
        </div>
        <div className="chat-md-code-actions">
          {shouldCollapse && (
            <button onClick={() => setExpanded(!expanded)}
              className="chat-md-code-btn"
              title={expanded ? t('ai.markdown.collapse') : t('ai.markdown.expand')}
            >
              {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              <span className="text-xs ml-0.5">{expanded ? t('ai.markdown.collapse') : t('ai.markdown.lines', { count: codeLines.length })}</span>
            </button>
          )}
          <button onClick={handleCopy} className="chat-md-code-btn" title={t('ai.markdown.copyCode')}>
            {copied
              ? <Check className="w-3.5 h-3.5 text-success-400" />
              : <Copy className="w-3.5 h-3.5" />
            }
          </button>
        </div>
      </div>

      {/* 代码区 */}
      <div className="chat-md-code-body">
        {showLineNumbers ? (
          <div className="flex">
            {/* 行号 */}
            <div className="chat-md-line-numbers select-none">
              {visibleCode.split('\n').map((_, li) => (
                <div key={li} className="chat-md-ln">{li + 1}</div>
              ))}
            </div>
            {/* 代码 */}
            <pre className="chat-md-pre">
              <code>{visibleCode}</code>
            </pre>
          </div>
        ) : (
          <pre className="chat-md-pre">
            <code>{visibleCode}</code>
          </pre>
        )}
      </div>

      {/* 折叠提示 */}
      {!expanded && shouldCollapse && (
        <button onClick={() => setExpanded(true)} className="chat-md-expand-hint">
          {t('ai.markdown.expandAll')} ({codeLines.length} {t('ai.markdown.lines', { count: codeLines.length })})
          <ChevronDown className="w-3 h-3 ml-1" />
        </button>
      )}
    </div>
  )
}

/* ================================================================== */
/*  CSS-in-JS 样式（通过 <style> 注入）                                  */
/* ================================================================== */

/**
 * 所有样式使用 chat-md- 前缀，采用 CSS 自定义属性支持暗色模式。
 * 组件挂载时注入一次即可。
 */

const MDStyles = `
/* ===== Markdown CSS Variables (mapped to design tokens) ===== */
/* 主题合规：一律引用 base.css/dark.css 已定义的语义 token（--color-neutral-* /
   --color-primary-* / --color-success-* / --color-danger-* 等），不使用裸 hex 或
   rgba 字面色兜底。token 本身在 .dark 下自动切换，故 light/dark 各自覆盖同一批
   --md-* 变量即可，圆点/文字标签负责进一步区分（与 LANG_COLORS 同一改法）。 */
.chat-md-root {
  --md-text-primary: var(--text-primary);
  --md-text-secondary: var(--text-secondary);
  --md-text-muted: var(--text-muted);
  --md-surface: var(--card-bg-solid);
  --md-surface-alt: var(--bg-tertiary);
  --md-border: var(--border-color);
  --md-border-strong: var(--color-neutral-300);
  --md-accent: var(--color-primary);
  --md-accent-soft: var(--color-primary-container);
  --md-accent2: var(--color-success-500);
  --md-accent2-soft: var(--color-success-container);
  --md-link: var(--color-secondary-500);
  --md-code-bg: var(--bg-tertiary);
  --md-code-text: var(--text-primary);
  /* 语义色（映射项目主题变量，暗色模式在 .dark 下覆盖） */
  --md-indigo: var(--color-primary-500);
  --md-heading-3: var(--text-secondary);
  --md-heading-4: var(--text-secondary);
  --md-body: var(--text-secondary);
  --md-bold: var(--text-primary);
  --md-muted: var(--text-muted);
  /* 高亮 <mark>：warning 族的浅底深字（暗色在 .dark 反转为深底浅字） */
  --md-mark-bg: var(--color-warning-200);
  --md-mark-text: var(--color-warning-900);
  /* 键帽 / 行内代码 / 表格：中性色阶 */
  --md-kbd-bg1: var(--color-neutral-50);
  --md-kbd-bg2: var(--color-neutral-200);
  --md-kbd-border: var(--color-neutral-300);
  --md-kbd-text: var(--text-secondary);
  --md-inline-code-bg: var(--color-neutral-100);
  --md-inline-code-text: var(--color-accent-700);
  --md-table-border: var(--color-neutral-200);
  --md-table-header-bg: var(--color-neutral-50);
  --md-table-header-text: var(--text-secondary);
  --md-table-cell-border: var(--color-neutral-100);
  --md-table-cell-text: var(--text-secondary);
  --md-table-alt-bg: var(--color-neutral-50);
  --md-toc-bg: var(--color-neutral-50);
  --md-img-border: var(--color-neutral-200);
  --md-footnote-text: var(--color-neutral-500);
  /* 代码块（GitHub 风格的浅色块；暗色在 .dark 覆盖） */
  --md-code-block-bg: var(--color-neutral-50);
  --md-code-block-border: var(--color-neutral-200);
  --md-code-header-bg: var(--color-neutral-100);
  --md-code-header-border: var(--color-neutral-200);
  --md-code-text: var(--text-primary);
  --md-code-muted: var(--color-neutral-600);
  --md-code-dim: var(--color-neutral-500);
  --md-code-filename: var(--color-secondary-600);
  --md-code-line-bg: var(--color-neutral-50);
}

.dark .chat-md-root {
  --md-text-primary: var(--text-primary);
  --md-text-secondary: var(--text-secondary);
  --md-text-muted: var(--text-muted);
  --md-surface: var(--bg-surface-container);
  --md-surface-alt: var(--bg-surface-raised);
  --md-border: var(--border-color);
  --md-border-strong: var(--color-neutral-600);
  --md-accent: var(--color-primary);
  --md-accent-soft: var(--color-primary-container);
  --md-code-bg: var(--bg-tertiary);
  --md-code-text: var(--bg-canvas);
  /* 暗色语义色 */
  --md-indigo: var(--color-primary-400);
  --md-heading-3: var(--text-primary);
  --md-heading-4: var(--text-secondary);
  --md-body: var(--text-secondary);
  --md-bold: var(--text-primary);
  --md-muted: var(--text-muted);
  /* 高亮 <mark>：暗色反转为深底浅字 */
  --md-mark-bg: var(--color-warning-800);
  --md-mark-text: var(--color-warning-200);
  --md-kbd-bg1: var(--color-neutral-700);
  --md-kbd-bg2: var(--color-neutral-800);
  --md-kbd-border: var(--color-neutral-600);
  --md-kbd-text: var(--text-primary);
  --md-inline-code-bg: var(--color-neutral-800);
  --md-inline-code-text: var(--color-accent-300);
  --md-table-border: var(--color-neutral-700);
  --md-table-header-bg: var(--color-neutral-800);
  --md-table-header-text: var(--text-primary);
  --md-table-cell-border: var(--color-neutral-700);
  --md-table-cell-text: var(--text-secondary);
  --md-table-alt-bg: var(--bg-surface-container-low);
  --md-toc-bg: var(--color-neutral-800);
  --md-img-border: var(--color-neutral-700);
  --md-footnote-text: var(--text-muted);
  /* 暗色代码块 */
  --md-code-block-bg: var(--color-neutral-900);
  --md-code-block-border: var(--color-neutral-700);
  --md-code-header-bg: var(--color-neutral-800);
  --md-code-header-border: var(--color-neutral-700);
  --md-code-text: var(--color-neutral-100);
  --md-code-muted: var(--color-neutral-400);
  --md-code-dim: var(--color-neutral-400);
  --md-code-filename: var(--color-secondary-400);
  --md-code-line-bg: var(--color-neutral-900);
}

/* ===== Root Container ===== */
.chat-md-root {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

/* ===== Headings ===== */
.chat-md-h1 {
  font-size: 1.35em;
  font-weight: 700;
  line-height: 1.35;
  margin-top: 1.25em;
  margin-bottom: 0.65em;
  padding-bottom: 0.35em;
  color: var(--md-text-primary);
  border-bottom: 2px solid var(--md-border);
  scroll-margin-top: 1em;
}
.dark .chat-md-h1 {
  color: var(--md-text-primary);
  border-bottom-color: var(--md-border);
}

.chat-md-h2 {
  font-size: 1.18em;
  font-weight: 650;
  line-height: 1.4;
  margin-top: 1.15em;
  margin-bottom: 0.55em;
  padding-left: 0.65em;
  color: var(--md-text-primary);
  border-left: 3.5px solid var(--md-indigo);
  scroll-margin-top: 1em;
}
.dark .chat-md-h2 {
  color: var(--md-text-primary);
  border-left-color: var(--md-indigo);
}

.chat-md-h3 {
  font-size: 1.06em;
  font-weight: 600;
  line-height: 1.42;
  margin-top: 1em;
  margin-bottom: 0.45em;
  color: var(--md-heading-3);
  scroll-margin-top: 1em;
}
.dark .chat-md-h3 {
  color: var(--md-heading-3);
}

.chat-md-h4 {
  font-size: 1em;
  font-weight: 600;
  line-height: 1.45;
  margin-top: 0.85em;
  margin-bottom: 0.35em;
  color: var(--md-heading-4);
  scroll-margin-top: 1em;
}
.dark .chat-md-h4 {
  color: var(--md-heading-4);
}

/* ===== Paragraph ===== */
.chat-md-p {
  font-size: 0.875rem;
  line-height: 1.7;
  color: var(--md-body);
  padding: 0.15em 0;
}
.dark .chat-md-p {
  color: var(--md-body);
}

/* ===== Horizontal Rule ===== */
.chat-md-hr {
  border: none;
  border-top: 1.5px solid var(--md-border);
  margin: 1em 0;
  opacity: 0.7;
}
.dark .chat-md-hr {
  border-top-color: var(--md-border);
}

/* ===== Inline Styles ===== */
.chat-md-bold {
  font-weight: 700;
  color: var(--md-bold);
}
.dark .chat-md-bold {
  color: var(--md-bold);
}

.chat-md-italic {
  font-style: italic;
}

.chat-md-del {
  text-decoration: line-through;
  opacity: 0.6;
  color: var(--md-muted);
}

.chat-md-mark {
  background-color: var(--md-mark-bg);
  color: var(--md-mark-text);
  padding: 0.1em 0.25em;
  border-radius: 0.2em;
  font-weight: 500;
}
.dark .chat-md-mark {
  background-color: var(--md-mark-bg);
  color: var(--md-mark-text);
}

.chat-md-kbd {
  display: inline-flex;
  align-items: center;
  padding: 0.12em 0.45em;
  font-size: 0.78em;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  background: linear-gradient(180deg, var(--md-kbd-bg1) 0%, var(--md-kbd-bg2) 100%);
  border: 1px solid var(--md-kbd-border);
  border-bottom-width: 2px;
  border-radius: 0.3em;
  box-shadow: 0 1px 1px var(--color-neutral-300);
  color: var(--md-kbd-text);
  line-height: 1.4;
}
.dark .chat-md-kbd {
  background: linear-gradient(180deg, var(--md-kbd-bg1) 0%, var(--md-kbd-bg2) 100%);
  border-color: var(--md-kbd-border);
  color: var(--md-kbd-text);
}

.chat-md-sup {
  font-size: 0.72em;
  vertical-align: super;
  line-height: 0;
}

.chat-md-sub {
  font-size: 0.72em;
  vertical-align: sub;
  line-height: 0;
}

.chat-md-inline-code {
  padding: 0.1em 0.4em;
  font-size: 0.82em;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  background-color: var(--md-inline-code-bg);
  border-radius: 0.25em;
  color: var(--md-inline-code-text);
  white-space: nowrap;
}
.dark .chat-md-inline-code {
  background-color: var(--md-inline-code-bg);
  color: var(--md-inline-code-text);
}

.chat-md-math-inline {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  background-color: var(--md-inline-code-bg);
  border-radius: 0.25em;
  padding: 0.1em 0.4em;
  font-size: 0.82em;
  color: var(--md-inline-code-text);
}

.chat-md-math-block {
  margin: 0.75em 0;
  padding: 0.65em 0.9em;
  border-radius: 0.5em;
  border: 1px solid var(--md-table-border);
  background-color: var(--md-toc-bg);
}

.chat-md-math-label {
  display: block;
  font-size: 0.7rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--md-muted);
  margin-bottom: 0.35em;
}

.chat-md-math-content {
  margin: 0;
  font-size: 0.85rem;
  line-height: 1.6;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  color: var(--md-body);
  white-space: pre-wrap;
  word-break: break-word;
  overflow-x: auto;
}

.chat-md-inline-img {
  max-width: 100%;
  max-height: 1.5em;
  vertical-align: middle;
  border-radius: 0.25em;
}

.chat-md-link {
  color: var(--color-primary-600);
  text-decoration: none;
  display: inline-flex;
  align-items: center;
  transition: color 0.15s;
}
.chat-md-link:hover {
  color: var(--color-primary-700);
  text-decoration: underline;
}
.dark .chat-md-link {
  color: var(--color-primary-400);
}
.dark .chat-md-link:hover {
  color: var(--color-primary-300);
}

.chat-md-fn-ref {
  font-size: 0.7em;
  color: var(--color-primary-500);
  cursor: pointer;
  text-decoration: none;
  line-height: 0;
  vertical-align: super;
}
.chat-md-fn-ref:hover {
  text-decoration: underline;
}
.chat-md-fn-missing {
  color: var(--md-muted);
  opacity: 0.5;
}

/* ===== Table System ===== */
.chat-md-table-wrap {
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  margin: 0.75em 0;
  max-width: 100%;
  min-width: 100%;
  border-radius: 0.5em;
  border: 1px solid var(--md-table-border);
}
.dark .chat-md-table-wrap {
  border-color: var(--md-table-border);
}

.chat-md-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.82rem;
  table-layout: auto;
}

.chat-md-th {
  padding: 0.6em 0.85em;
  font-weight: 600;
  font-size: 0.84em;
  color: var(--md-table-header-text);
  background-color: var(--md-table-header-bg);
  border-bottom: 2px solid var(--md-table-border);
  border-right: 1px solid var(--md-table-cell-border);
  white-space: nowrap;
  position: relative;
}
.chat-md-th:last-child {
  border-right: none;
}
.dark .chat-md-th {
  color: var(--md-table-header-text);
  background-color: var(--md-table-header-bg);
  border-bottom-color: var(--md-table-border);
  border-right-color: var(--md-table-cell-border);
}

.chat-md-thead-sticky .chat-md-th {
  position: sticky;
  top: 0;
  z-index: 10;
}

.chat-md-td {
  padding: 0.5em 0.85em;
  color: var(--md-table-cell-text);
  border-bottom: 1px solid var(--md-table-cell-border);
  border-right: 1px solid var(--md-table-cell-border);
  vertical-align: top;
}
.chat-md-td:last-child {
  border-right: none;
}
.dark .chat-md-td {
  color: var(--md-table-cell-text);
  border-bottom-color: var(--md-table-cell-border);
  border-right-color: var(--md-table-cell-border);
}

.chat-md-row-alt {
  background-color: var(--md-table-alt-bg);
}
.dark .chat-md-row-alt {
  background-color: var(--md-table-alt-bg);
}

.chat-md-table tbody tr:hover {
  background-color: var(--md-border);
}
.dark .chat-md-table tbody tr:hover {
  background-color: var(--md-border);
}

.chat-md-empty-cell {
  padding: 2em 1em;
  text-align: center;
  color: var(--md-muted);
  font-size: 0.82rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.35em;
}

/* ===== Blockquote ===== */
.chat-md-blockquote {
  border-left: 4px solid;
  padding: 0.75em 1em;
  margin: 0.75em 0;
  border-radius: 0 0.4em 0.4em 0;
}

.chat-md-bq-line {
  font-size: 0.87rem;
  line-height: 1.65;
  color: var(--md-body);
  margin: 0.25em 0;
}
.dark .chat-md-bq-line {
  color: var(--md-body);
}

/* ===== Lists ===== */
.chat-md-ul-item,
.chat-md-ol-item,
.chat-md-task-item {
  display: flex;
  align-items: flex-start;
  gap: 0.5em;
  font-size: 0.87rem;
  line-height: 1.6;
  color: var(--md-body);
  padding: 0.15em 0;
}
.dark .chat-md-ul-item,
.dark .chat-md-ol-item,
.dark .chat-md-task-item {
  color: var(--md-body);
}

.chat-md-bullet {
  color: var(--md-muted);
  flex-shrink: 0;
  margin-top: 0.22em;
  font-size: 0.75em;
}

.chat-md-ol-num {
  color: var(--md-muted);
  flex-shrink-0;
  min-width: 1.4em;
  text-align: right;
  font-size: 0.82em;
  font-feature-settings: 'tnum';
}

.chat-md-nested-1 {
  padding-left: 1.5em;
}
.chat-md-nested-2 {
  padding-left: 3em;
}

/* Task List Checkbox */
.chat-md-checkbox {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.05em;
  height: 1.05em;
  border: 1.5px solid var(--md-kbd-border);
  border-radius: 0.22em;
  flex-shrink: 0;
  margin-top: 0.18em;
  font-size: 0.72em;
  color: transparent;
  transition: all 0.15s;
}
.dark .chat-md-checkbox {
  border-color: var(--md-kbd-border);
}

.chat-md-checked {
  background-color: var(--md-accent2);
  border-color: var(--md-accent2);
  color: white;
  font-weight: 700;
}

/* ===== Callout ===== */
.chat-md-callout {
  border-left-width: 4px;
  border-left-style: solid;
  border-radius: 0 0.6em 0.6em 0;
  margin: 0.85em 0;
  overflow: hidden;
}

.chat-md-callout-header {
  display: flex;
  align-items: center;
  gap: 0.5em;
  padding: 0.65em 0.9em;
  font-weight: 600;
  font-size: 0.85rem;
}

.chat-md-callout-title {
  font-weight: 650;
  font-size: 0.88rem;
}

.chat-md-callout-body {
  padding: 0 0.9em 0.7em;
}

.chat-md-callout-line {
  font-size: 0.86rem;
  line-height: 1.65;
  color: var(--md-body);
  margin: 0.2em 0;
}
.dark .chat-md-callout-line {
  color: var(--md-body);
}

/* ===== Enhanced Code Block ===== */
.chat-md-code-block {
  margin: 0.75em 0;
  border-radius: 0.6em;
  overflow: hidden;
  background-color: var(--md-code-block-bg);
  border: 1px solid var(--md-code-block-border);
}
.dark .chat-md-code-block {
  background-color: var(--md-code-block-bg);
  border-color: var(--md-code-block-border);
}

.chat-md-code-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.5em 0.75em;
  background-color: var(--md-code-header-bg);
  border-bottom: 1px solid var(--md-code-header-border);
}

.chat-md-code-meta {
  display: flex;
  align-items: center;
  gap: 0.4em;
}

.chat-md-lang-dot {
  width: 0.7em;
  height: 0.7em;
  border-radius: 50%;
  flex-shrink: 0;
}

.chat-md-lang-label {
  font-size: 0.72rem;
  color: var(--md-code-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-weight: 500;
}

.chat-md-code-sep {
  color: var(--md-code-dim);
  font-size: 0.72rem;
}

.chat-md-filename {
  font-size: 0.72rem;
  color: var(--md-code-filename);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

.chat-md-code-actions {
  display: flex;
  align-items: center;
  gap: 0.25em;
}

.chat-md-code-btn {
  display: inline-flex;
  align-items: center;
  padding: 0.25em 0.45em;
  border-radius: 0.3em;
  color: var(--md-code-muted);
  transition: all 0.15s;
  font-size: 0.72rem;
  background: transparent;
  border: none;
  cursor: pointer;
}
.chat-md-code-btn:hover {
  background-color: var(--md-code-header-border);
  color: var(--md-code-text);
}

.chat-md-code-body {
  overflow-x: auto;
}

.chat-md-pre {
  padding: 0.75em 1em;
  margin: 0;
  font-size: 0.78rem;
  line-height: 1.6;
  color: var(--md-code-text);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  overflow-x: auto;
  white-space: pre-wrap;
  word-break: break-word;
}

.chat-md-line-numbers {
  padding: 0.75em 0;
  padding-right: 0.75em;
  padding-left: 0.75em;
  text-align: right;
  user-select: none;
  border-right: 1px solid var(--md-code-block-border);
  color: var(--md-code-dim);
  font-size: 0.72rem;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  line-height: 1.6;
  min-width: 2.2em;
  flex-shrink: 0;
  background-color: var(--md-code-line-bg);
}

.chat-md-ln {
  padding: 0 0.35em;
}

.chat-md-expand-hint {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.3em;
  padding: 0.4em;
  font-size: 0.72rem;
  color: var(--md-code-muted);
  background-color: var(--md-code-header-bg);
  border-top: 1px solid var(--md-code-header-border);
  cursor: pointer;
  transition: background-color 0.15s;
  width: 100%;
  border: none;
}
.chat-md-expand-hint:hover {
  background-color: var(--md-code-header-border);
}

/* ===== Figure / Image ===== */
.chat-md-figure {
  margin: 0.85em 0;
}

.chat-md-img {
  max-width: 100%;
  height: auto;
  border-radius: 0.5em;
  border: 1px solid var(--md-img-border);
}
.dark .chat-md-img {
  border-color: var(--md-img-border);
}

.chat-md-figcaption {
  text-align: center;
  font-size: 0.78rem;
  color: var(--md-muted);
  margin-top: 0.5em;
  font-style: italic;
}

/* ===== Table of Contents ===== */
.chat-md-toc {
  margin: 0.75em 0 1em;
  border: 1px solid var(--md-table-border);
  border-radius: 0.5em;
  background-color: var(--md-toc-bg);
  overflow: hidden;
}
.dark .chat-md-toc {
  border-color: var(--md-table-border);
  background-color: var(--md-toc-bg);
}

.chat-md-toc-summary {
  display: flex;
  align-items: center;
  gap: 0.4em;
  padding: 0.55em 0.85em;
  font-size: 0.83rem;
  font-weight: 600;
  color: var(--md-body);
  cursor: pointer;
  list-style: none;
  user-select: none;
  transition: background-color 0.15s;
}
.chat-md-toc-summary::-webkit-details-marker {
  display: none;
}
.chat-md-toc-summary:hover {
  background-color: var(--md-border);
}
.dark .chat-md-toc-summary {
  color: var(--md-body);
}
.dark .chat-md-toc-summary:hover {
  background-color: var(--md-border);
}

.chat-md-toc-chevron {
  margin-left: auto;
  transition: transform 0.2s;
}
details[open] .chat-md-toc-chevron {
  transform: rotate(180deg);
}

.chat-md-toc-list {
  list-style: none;
  padding: 0 0.5em 0.65em;
  margin: 0;
}
.chat-md-toc-list li {
  padding: 0.2em 0;
}

.chat-md-toc-link {
  display: block;
  padding: 0.3em 0.65em;
  font-size: 0.82rem;
  color: var(--md-link);
  text-decoration: none;
  border-radius: 0.3em;
  transition: all 0.15s;
}
.chat-md-toc-link:hover {
  background-color: var(--md-accent-soft);
  color: var(--md-accent);
}
.dark .chat-md-toc-link {
  color: var(--md-link);
}
.dark .chat-md-toc-link:hover {
  background-color: var(--md-accent-soft);
  color: var(--md-accent);
}

/* ===== Footnotes ===== */
.chat-md-footnotes {
  margin-top: 1.5em;
  padding-top: 0.75em;
}

.chat-md-footnotes-divider {
  border-top: 1px solid var(--md-border);
  margin-bottom: 0.6em;
}
.dark .chat-md-footnotes-divider {
  border-top-color: var(--md-border);
}

.chat-md-footnote-item {
  display: flex;
  gap: 0.35em;
  font-size: 0.78rem;
  line-height: 1.6;
  color: var(--md-footnote-text);
  padding: 0.15em 0;
}
.dark .chat-md-footnote-item {
  color: var(--md-footnote-text);
}

.chat-md-footnote-ref a {
  color: var(--md-accent2);
  text-decoration: none;
  font-weight: 500;
}
.chat-md-footnote-ref a:hover {
  text-decoration: underline;
}
`

// 注入全局样式（仅一次，HMR 时先清理旧样式再重新注入）
let stylesInjected = false
function injectMDStyles() {
  if (typeof document === 'undefined') return
  // HMR 场景：模块重载时旧 style 元素仍存在，需先移除防止累积
  const existing = document.getElementById('chat-md-styles')
  if (existing) existing.remove()
  if (stylesInjected && !existing) return // 非HMR场景：已注入且DOM中存在，跳过
  const styleEl = document.createElement('style')
  styleEl.id = 'chat-md-styles'
  styleEl.textContent = MDStyles
  document.head.appendChild(styleEl)
  stylesInjected = true
}

// 在模块加载时注入样式
injectMDStyles()
