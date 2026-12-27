/**
 * NewsMarkdownEditor — 新闻正文的专业级 Markdown 编辑器
 *
 * 设计取舍：
 *  - 仍然是**受控 textarea**（不是 contenteditable）：正文长度常在 1 万字以上，
 *    contenteditable 在长文场景会拖慢输入、破坏撤销栈，而且粘贴 HTML 会污染内容。
 *  - 工具栏按钮用 `onMouseDown` + `preventDefault()`，保证点击工具条时 textarea
 *    不失焦、选区不丢——这是"点了加粗却只加粗了最后两个字"的根因。
 *  - 插入/包裹逻辑全部在 `markdownTools.ts` 里（纯函数，可单测）。
 *  - 预览复用站内 `MarkdownRenderer`，与公开详情页渲染保持一致（所见即所得）。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import {
  Bold,
  Code,
  Code2,
  Eye,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Keyboard,
  Link2,
  List,
  ListOrdered,
  Maximize2,
  Minus,
  Minimize2,
  Quote,
  Redo2,
  Table,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import MarkdownRenderer from '@/components/ai/features/components/pro/MarkdownRenderer';
import '@/styles/components/news-markdown-editor.css';
import {
  extractOutline,
  getMarkdownStats,
  indentLines,
  insertBlock,
  offsetOfLine,
  prefixLines,
  wrapSelection,
  type EditResult,
  type Selection,
} from './markdownTools';

export interface NewsMarkdownEditorProps {
  id: string;
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  minRows?: number;
  onSave?: () => void;
  onUploadImage?: (file: File) => Promise<string>;
  className?: string;
}

type Mode = 'edit' | 'preview' | 'split';

const TABLE_SNIPPET = ['| 列 1 | 列 2 |', '| --- | --- |', '| 内容 | 内容 |'].join('\n');

export default function NewsMarkdownEditor({
  id,
  value,
  onChange,
  placeholder,
  ariaLabel,
  disabled = false,
  minRows = 18,
  onSave,
  onUploadImage,
  className,
}: NewsMarkdownEditorProps): ReactElement {
  const { t } = useTranslation();
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [mode, setMode] = useState<Mode>('edit');
  const [fullscreen, setFullscreen] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showLinkPanel, setShowLinkPanel] = useState(false);
  const [showImagePanel, setShowImagePanel] = useState(false);
  const [showToc, setShowToc] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(false);
  const [linkText, setLinkText] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [imageAlt, setImageAlt] = useState('');
  const [dragging, setDragging] = useState(false);

  const stats = useMemo(() => getMarkdownStats(value), [value]);
  const outline = useMemo(() => extractOutline(value), [value]);

  const _focusTextarea = useCallback(() => {
    const node = textareaRef.current;
    if (!node) return;
    node.focus();
  }, []);

  /** 把纯函数的编辑结果写回：先 onChange，再恢复选区（必须在下一帧，受控值才生效） */
  const applyEdit = useCallback(
    (result: EditResult) => {
      onChange(result.value);
      requestAnimationFrame(() => {
        const node = textareaRef.current;
        if (!node) return;
        node.focus();
        node.setSelectionRange(result.selection.start, result.selection.end);
      });
    },
    [onChange],
  );

  const currentSelection = useCallback((): Selection => {
    const node = textareaRef.current;
    if (!node) return { start: value.length, end: value.length };
    return { start: node.selectionStart ?? 0, end: node.selectionEnd ?? 0 };
  }, [value.length]);

  const run = useCallback(
    (fn: (current: string, selection: Selection) => EditResult) => {
      if (disabled) return;
      applyEdit(fn(value, currentSelection()));
    },
    [applyEdit, currentSelection, disabled, value],
  );

  /* ── 工具栏动作 ───────────────────────────────────────────── */

  const insertLink = () => {
    const label = linkText.trim() || t('pages.newsAdmin.editor.markdown.linkText');
    const href = linkUrl.trim() || 'https://';
    run((current, selection) =>
      wrapSelection(current, selection, '[', `](${href})`, label),
    );
    setShowLinkPanel(false);
    setLinkText('');
    setLinkUrl('');
  };

  const insertImage = () => {
    const href = imageUrl.trim();
    if (!href) return;
    const alt = imageAlt.trim();
    run((current, selection) => insertBlock(current, selection, `![${alt}](${href})`));
    setShowImagePanel(false);
    setImageUrl('');
    setImageAlt('');
  };

  const uploadFile = useCallback(
    async (file: File) => {
      if (!onUploadImage || disabled) return;
      setUploading(true);
      setUploadError(false);
      try {
        const url = await onUploadImage(file);
        const alt = file.name.replace(/\.[^.]+$/, '');
        run((current, selection) => insertBlock(current, selection, `![${alt}](${url})`));
        setShowImagePanel(false);
      } catch {
        setUploadError(true);
      } finally {
        setUploading(false);
      }
    },
    [disabled, onUploadImage, run],
  );

  const jumpToHeading = (line: number) => {
    const offset = offsetOfLine(value, line);
    const node = textareaRef.current;
    if (!node) return;
    node.focus();
    node.setSelectionRange(offset, offset);
    // 让光标所在行滚到可视区中间
    const lineHeight = Number.parseFloat(getComputedStyle(node).lineHeight || '24') || 24;
    node.scrollTop = Math.max(0, line * lineHeight - node.clientHeight / 2);
  };

  /* ── 键盘快捷键 ───────────────────────────────────────────── */

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const mod = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();

    if (mod && key === 's') {
      event.preventDefault();
      onSave?.();
      return;
    }
    if (disabled) return;

    if (mod && !event.shiftKey && key === 'b') {
      event.preventDefault();
      run((current, selection) => wrapSelection(current, selection, '**', '**', '加粗文本'));
      return;
    }
    if (mod && !event.shiftKey && key === 'i') {
      event.preventDefault();
      run((current, selection) => wrapSelection(current, selection, '*', '*', '斜体文本'));
      return;
    }
    if (mod && !event.shiftKey && key === 'k') {
      event.preventDefault();
      setShowLinkPanel(true);
      return;
    }
    if (mod && event.shiftKey && (key === '.' || key === '>')) {
      event.preventDefault();
      run((current, selection) => prefixLines(current, selection, '> ', '引用'));
      return;
    }
    if (key === 'tab') {
      event.preventDefault();
      run((current, selection) => indentLines(current, selection, event.shiftKey));
      return;
    }
    if (key === 'escape') {
      if (showLinkPanel) setShowLinkPanel(false);
      else if (showImagePanel) setShowImagePanel(false);
      else if (showShortcuts) setShowShortcuts(false);
      else if (showToc) setShowToc(false);
      else if (fullscreen) setFullscreen(false);
    }
  };

  /* 全屏时锁页面滚动，退出时把焦点还给 textarea */
  useEffect(() => {
    if (!fullscreen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
      textareaRef.current?.focus();
    };
  }, [fullscreen]);

  useEffect(() => {
    if (!showShortcuts && !showLinkPanel && !showImagePanel) return;
    const onEsc = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setShowShortcuts(false);
      setShowLinkPanel(false);
      setShowImagePanel(false);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [showImagePanel, showLinkPanel, showShortcuts]);

  /* ── 渲染 ─────────────────────────────────────────────────── */

  const toolbarButtons: Array<{
    key: string;
    label: string;
    icon: ReactElement;
    action: () => void;
    shortcut?: string;
  }> = [
    {
      key: 'bold',
      label: t('pages.newsAdmin.editor.markdown.bold'),
      icon: <Bold size={16} />,
      action: () => run((c, s) => wrapSelection(c, s, '**', '**', '加粗文本')),
    },
    {
      key: 'italic',
      label: t('pages.newsAdmin.editor.markdown.italic'),
      icon: <Italic size={16} />,
      action: () => run((c, s) => wrapSelection(c, s, '*', '*', '斜体文本')),
    },
    {
      key: 'h2',
      label: t('pages.newsAdmin.editor.markdown.heading2'),
      icon: <Heading2 size={16} />,
      action: () => run((c, s) => prefixLines(c, s, '## ', '小标题')),
    },
    {
      key: 'h3',
      label: t('pages.newsAdmin.editor.markdown.heading3'),
      icon: <Heading3 size={16} />,
      action: () => run((c, s) => prefixLines(c, s, '### ', '小标题')),
    },
    {
      key: 'link',
      label: t('pages.newsAdmin.editor.markdown.link'),
      icon: <Link2 size={16} />,
      action: () => setShowLinkPanel(true),
    },
    {
      key: 'image',
      label: t('pages.newsAdmin.editor.markdown.image'),
      icon: <ImageIcon size={16} />,
      action: () => setShowImagePanel(true),
    },
    {
      key: 'quote',
      label: t('pages.newsAdmin.editor.markdown.quote'),
      icon: <Quote size={16} />,
      action: () => run((c, s) => prefixLines(c, s, '> ', '引用')),
    },
    {
      key: 'code',
      label: t('pages.newsAdmin.editor.markdown.code'),
      icon: <Code2 size={16} />,
      action: () => run((c, s) => insertBlock(c, s, '```\n代码\n```')),
    },
    {
      key: 'inline-code',
      label: t('pages.newsAdmin.editor.markdown.inlineCode'),
      icon: <Code size={16} />,
      action: () => run((c, s) => wrapSelection(c, s, '`', '`', '代码')),
    },
    {
      key: 'bullet',
      label: t('pages.newsAdmin.editor.markdown.bulletList'),
      icon: <List size={16} />,
      action: () => run((c, s) => prefixLines(c, s, '- ', '列表项')),
    },
    {
      key: 'ordered',
      label: t('pages.newsAdmin.editor.markdown.orderedList'),
      icon: <ListOrdered size={16} />,
      action: () => run((c, s) => prefixLines(c, s, '1. ', '列表项')),
    },
    {
      key: 'table',
      label: t('pages.newsAdmin.editor.markdown.table'),
      icon: <Table size={16} />,
      action: () => run((c, s) => insertBlock(c, s, TABLE_SNIPPET)),
    },
    {
      key: 'divider',
      label: t('pages.newsAdmin.editor.markdown.divider'),
      icon: <Minus size={16} />,
      action: () => run((c, s) => insertBlock(c, s, '---')),
    },
  ];

  const modeButtons: Array<{ key: Mode; label: string; icon: ReactElement }> = [
    { key: 'edit', label: t('pages.newsAdmin.editor.markdown.edit'), icon: <Bold size={14} /> },
    {
      key: 'split',
      label: t('pages.newsAdmin.editor.markdown.split'),
      icon: <Code size={14} />,
    },
    {
      key: 'preview',
      label: t('pages.newsAdmin.editor.markdown.preview'),
      icon: <Eye size={14} />,
    },
  ];

  const showEditor = mode === 'edit' || mode === 'split';
  const showPreview = mode === 'preview' || mode === 'split';

  const rootClass = [
    'nme',
    `nme--${mode}`,
    fullscreen ? 'nme--fullscreen' : '',
    dragging ? 'nme--dragging' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={rootClass}
      onDragOver={(event) => {
        if (!onUploadImage) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        if (!onUploadImage) return;
        const file = event.dataTransfer?.files?.[0];
        event.preventDefault();
        setDragging(false);
        if (file && file.type.startsWith('image/')) void uploadFile(file);
      }}
    >
      <div className="nme-toolbar" role="toolbar" aria-label={t('pages.newsAdmin.editor.markdown.toolbar')}>
        <div className="nme-toolbar__group">
          {toolbarButtons.map((button) => (
            <button
              key={button.key}
              type="button"
              className="nme-btn"
              aria-label={button.label}
              title={button.label}
              disabled={disabled}
              onMouseDown={(event) => event.preventDefault()}
              onClick={button.action}
            >
              {button.icon}
            </button>
          ))}
        </div>
        <div className="nme-toolbar__group">
          <button
            type="button"
            className="nme-btn"
            aria-label={t('pages.newsAdmin.editor.markdown.undo')}
            title={t('pages.newsAdmin.editor.markdown.undo')}
            disabled={disabled}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              textareaRef.current?.focus();
              document.execCommand?.('undo');
            }}
          >
            <Undo2 size={16} />
          </button>
          <button
            type="button"
            className="nme-btn"
            aria-label={t('pages.newsAdmin.editor.markdown.redo')}
            title={t('pages.newsAdmin.editor.markdown.redo')}
            disabled={disabled}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              textareaRef.current?.focus();
              document.execCommand?.('redo');
            }}
          >
            <Redo2 size={16} />
          </button>
        </div>
        <div className="nme-toolbar__group nme-toolbar__group--right">
          <button
            type="button"
            className="nme-btn"
            aria-label={t('pages.newsAdmin.editor.markdown.toc')}
            title={t('pages.newsAdmin.editor.markdown.toc')}
            aria-expanded={showToc}
            onClick={() => setShowToc((prev) => !prev)}
          >
            <List size={16} />
          </button>
          {modeButtons.map((button) => (
            <button
              key={button.key}
              type="button"
              className={`nme-btn${mode === button.key ? ' nme-btn--active' : ''}`}
              aria-label={button.label}
              aria-pressed={mode === button.key}
              title={button.label}
              onClick={() => setMode(button.key)}
            >
              {button.icon}
            </button>
          ))}
          <button
            type="button"
            className="nme-btn"
            aria-label={
              fullscreen
                ? t('pages.newsAdmin.editor.markdown.exitFullscreen')
                : t('pages.newsAdmin.editor.markdown.fullscreen')
            }
            title={
              fullscreen
                ? t('pages.newsAdmin.editor.markdown.exitFullscreen')
                : t('pages.newsAdmin.editor.markdown.fullscreen')
            }
            aria-pressed={fullscreen}
            onClick={() => setFullscreen((prev) => !prev)}
          >
            {fullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
          <button
            type="button"
            className="nme-btn"
            aria-label={t('pages.newsAdmin.editor.markdown.cheatsheet')}
            title={t('pages.newsAdmin.editor.markdown.cheatsheet')}
            onClick={() => setShowShortcuts(true)}
          >
            <Keyboard size={16} />
          </button>
        </div>
      </div>

      {showLinkPanel && (
        <div className="nme-pop" role="dialog" aria-label={t('pages.newsAdmin.editor.markdown.link')}>
          <label className="nme-pop__field">
            <span>{t('pages.newsAdmin.editor.markdown.linkText')}</span>
            <input
              type="text"
              value={linkText}
              onChange={(event) => setLinkText(event.target.value)}
              placeholder={t('pages.newsAdmin.editor.markdown.linkText')}
            />
          </label>
          <label className="nme-pop__field">
            <span>{t('pages.newsAdmin.editor.markdown.linkTitle')}</span>
            <input
              type="url"
              value={linkUrl}
              onChange={(event) => setLinkUrl(event.target.value)}
              placeholder="https://"
            />
          </label>
          <div className="nme-pop__actions">
            <button type="button" className="nme-btn nme-btn--text" onClick={() => setShowLinkPanel(false)}>
              {t('pages.newsAdmin.editor.markdown.cancel')}
            </button>
            <button type="button" className="nme-btn nme-btn--primary" onClick={insertLink}>
              {t('pages.newsAdmin.editor.markdown.insert')}
            </button>
          </div>
        </div>
      )}

      {showImagePanel && (
        <div className="nme-pop" role="dialog" aria-label={t('pages.newsAdmin.editor.markdown.image')}>
          {onUploadImage && (
            <div className="nme-pop__upload">
              <button
                type="button"
                className="nme-btn nme-btn--text"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={14} />
                {uploading
                  ? t('pages.newsAdmin.editor.markdown.uploadingImage')
                  : t('pages.newsAdmin.editor.markdown.image')}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                hidden
                aria-label={t('pages.newsAdmin.editor.markdown.image')}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void uploadFile(file);
                  event.target.value = '';
                }}
              />
              <p className="nme-pop__hint">{t('pages.newsAdmin.editor.markdown.dropHint')}</p>
              {uploadError && (
                <p className="nme-pop__error" role="alert">
                  {t('pages.newsAdmin.editor.markdown.uploadFailed')}
                </p>
              )}
            </div>
          )}
          <label className="nme-pop__field">
            <span>{t('pages.newsAdmin.editor.markdown.imageUrl')}</span>
            <input
              type="url"
              value={imageUrl}
              onChange={(event) => setImageUrl(event.target.value)}
              placeholder="https://"
            />
          </label>
          <label className="nme-pop__field">
            <span>{t('pages.newsAdmin.editor.markdown.linkText')}</span>
            <input
              type="text"
              aria-label={t('pages.newsAdmin.editor.markdown.linkText')}
              value={imageAlt}
              onChange={(event) => setImageAlt(event.target.value)}
            />
          </label>
          <div className="nme-pop__actions">
            <button type="button" className="nme-btn nme-btn--text" onClick={() => setShowImagePanel(false)}>
              {t('pages.newsAdmin.editor.markdown.cancel')}
            </button>
            <button
              type="button"
              className="nme-btn nme-btn--primary"
              disabled={!imageUrl.trim()}
              onClick={insertImage}
            >
              {t('pages.newsAdmin.editor.markdown.insert')}
            </button>
          </div>
        </div>
      )}

      {showShortcuts && (
        <div
          className="nme-pop nme-pop--wide"
          role="dialog"
          aria-label={t('pages.newsAdmin.editor.markdown.shortcutsTitle')}
        >
          <div className="nme-pop__header">
            <strong>{t('pages.newsAdmin.editor.markdown.shortcutsTitle')}</strong>
            <button
              type="button"
              className="nme-btn"
              aria-label={t('pages.newsAdmin.editor.markdown.close')}
              onClick={() => setShowShortcuts(false)}
            >
              <X size={16} />
            </button>
          </div>
          <dl className="nme-shortcuts">
            <div>
              <dt>Ctrl/⌘ + S</dt>
              <dd>{t('pages.newsAdmin.editor.markdown.shortcutSave')}</dd>
            </div>
            <div>
              <dt>Ctrl/⌘ + B</dt>
              <dd>{t('pages.newsAdmin.editor.markdown.shortcutBold')}</dd>
            </div>
            <div>
              <dt>Ctrl/⌘ + I</dt>
              <dd>{t('pages.newsAdmin.editor.markdown.shortcutItalic')}</dd>
            </div>
            <div>
              <dt>Ctrl/⌘ + K</dt>
              <dd>{t('pages.newsAdmin.editor.markdown.shortcutLink')}</dd>
            </div>
            <div>
              <dt>Tab / Shift + Tab</dt>
              <dd>{t('pages.newsAdmin.editor.markdown.shortcutIndent')}</dd>
            </div>
            <div>
              <dt>Ctrl/⌘ + Shift + .</dt>
              <dd>{t('pages.newsAdmin.editor.markdown.shortcutQuote')}</dd>
            </div>
          </dl>
        </div>
      )}

      {showToc && (
        <div className="nme-toc" role="navigation" aria-label={t('pages.newsAdmin.editor.markdown.toc')}>
          <strong className="nme-toc__title">{t('pages.newsAdmin.editor.markdown.toc')}</strong>
          {outline.length === 0 ? (
            <p className="nme-toc__empty">{t('pages.newsAdmin.editor.markdown.noHeadings')}</p>
          ) : (
            <ol className="nme-toc__list">
              {outline.map((item) => (
                <li key={`${item.line}-${item.text}`} className={`nme-toc__item nme-toc__item--h${item.level}`}>
                  <button
                    type="button"
                    className="nme-toc__link"
                    onClick={() => jumpToHeading(item.line)}
                  >
                    {item.text}
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      <div className="nme-body">
        {showEditor && (
          <div className="nme-pane nme-pane--edit">
            <textarea
              id={id}
              ref={textareaRef}
              className="nme-textarea"
              value={value}
              rows={minRows}
              placeholder={placeholder}
              disabled={disabled}
              aria-label={ariaLabel ?? t('pages.newsAdmin.editor.markdown.editingLabel')}
              aria-multiline="true"
              onChange={(event) => onChange(event.target.value)}
              onKeyDown={onKeyDown}
              onPaste={(event) => {
                if (!onUploadImage) return;
                const file = Array.from(event.clipboardData?.files ?? []).find((item) =>
                  item.type.startsWith('image/'),
                );
                if (!file) return;
                event.preventDefault();
                void uploadFile(file);
              }}
            />
          </div>
        )}
        {showPreview && (
          <div
            className="nme-pane nme-pane--preview"
            aria-label={t('pages.newsAdmin.editor.markdown.previewAria')}
            role="region"
          >
            {value.trim() ? (
              <MarkdownRenderer content={value} showToc={false} />
            ) : (
              <p className="nme-preview-empty">{t('pages.newsAdmin.editor.markdown.noHeadings')}</p>
            )}
          </div>
        )}
      </div>

      <div className="nme-stats" aria-live="off">
        <span>
          {t('pages.newsAdmin.editor.markdown.stats', {
            chars: stats.chars,
            words: stats.words,
            minutes: stats.minutes,
          })}
        </span>
        {uploading && (
          <span className="nme-stats__uploading">
            {t('pages.newsAdmin.editor.markdown.uploadingImage')}
          </span>
        )}
      </div>
    </div>
  );
}
