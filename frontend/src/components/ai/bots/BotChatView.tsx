/**
 * BotChatView — 与单个具名 Bot 持续会话（DS Bot 移植）
 *
 * 消息区使用 BotChatMessageList（参照研发助手对话框设计：专家/用户专用头像、
 * Markdown 清洗、规范字体气泡），输入区复用 Pro ChatInput，
 * 通过 botChatService 走 /ai/chat/stream（携带 bot_id，后端注入人设+记忆+模型覆盖）。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Sparkles, Maximize2, Minimize2 } from 'lucide-react';
import { Button, Badge } from '@/components/ui';
import { BotAvatar } from './BotAvatar';
import { BotChatMessageList } from './BotChatMessageList';
import ChatInput from '@/components/ai/features/components/pro/ChatInput';
import { botChatStream } from './botChatService';
import { botApi } from './api';
import type { Bot as BotType, BotChatMessage } from './types';

interface BotChatViewProps {
  bot: BotType;
  onOpenDetail: () => void;
}

export function BotChatView({ bot, onOpenDetail }: BotChatViewProps) {
  const { t } = useTranslation();
  const [messages, setMessages] = useState<BotChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [model, setModel] = useState<string | undefined>(bot.model_id || undefined);
  // 放大/全屏状态：内容较多时铺满视口，减少上下翻动
  const [expanded, setExpanded] = useState(false);
  const abortRef = useRef<(() => void) | null>(null);
  // 复制反馈（P2-19）：成功/失败可见，2s 后自动消失
  const [copyState, setCopyState] = useState<'idle' | 'ok' | 'err'>('idle');
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // P1-9：历史加载失败可见（含重试）
  const [historyError, setHistoryError] = useState(false);

  // 切换 Bot 时清空会话（React 推荐：render 期间调整状态，避免 effect 同步 setState）
  const [prevBotId, setPrevBotId] = useState<number | null>(null);
  if (bot.id !== prevBotId) {
    setPrevBotId(bot.id);
    setMessages([]);
    setModel(bot.model_id || undefined);
  }

  // 加载该 Bot 的持续会话历史（待完善项 4）
  const loadHistory = useCallback(async () => {
    // 不在入口同步 setState（避免 effect 调用触发 react-hooks/set-state-in-effect）
    try {
      const items = await botApi.getHistory(bot.id);
      // P1-F1 修复：后端 ChatMessage.to_dict() 返回 role/timestamp（ISO 字符串），
      // 此前误用 sender_type/created_at（恒 undefined）→ 历史全渲染为 AI 侧、时间戳回退。
      const history: BotChatMessage[] = items.map((m) => ({
        id: `h-${m.id}`,
        role: m.role,
        content: m.content,
        timestamp: new Date(m.timestamp).getTime(),
        model: undefined,
      }));
      setMessages(history);
      setHistoryError(false);
    } catch {
      // P1-9：历史加载失败不伪装成空历史，显示可重试错误提示
      setHistoryError(true);
    }
  }, [bot.id]);

  useEffect(() => {
    // P1-9：初始历史加载用内联 async .then（避免 set-state-in-effect；重试走 loadHistory）
    let cancelled = false;
    botApi.getHistory(bot.id)
      .then((items) => {
        if (cancelled) return;
        const history: BotChatMessage[] = items.map((m) => ({
          id: `h-${m.id}`,
          role: m.role,
          content: m.content,
          timestamp: new Date(m.timestamp).getTime(),
          model: undefined,
        }));
        setMessages(history);
        setHistoryError(false);
      })
      .catch(() => {
        if (cancelled) return;
        setHistoryError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [bot.id]);

  useEffect(() => {
    return () => {
      abortRef.current?.();
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  // 复制消息（P2-19）：成功/失败反馈可见
  const handleCopy = useCallback((content: string) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(content).then(
        () => setCopyState('ok'),
        () => setCopyState('err'),
      );
    } else {
      setCopyState('err');
    }
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopyState('idle'), 2000);
  }, []);

  const buildHistory = useCallback((): Array<{ role: string; content: string }> => {
    return messages
      .filter((m) => m.role !== 'system' && !m.isLoading && !m.error)
      .map((m) => ({ role: m.role, content: m.content }));
  }, [messages]);

  const handleSend = useCallback(async () => {
    const question = input.trim();
    if (!question || isStreaming) return;

    const userMsg: BotChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: question,
      timestamp: Date.now(),
    };
    const assistantMsg: BotChatMessage = {
      id: `a-${Date.now()}`,
      role: 'assistant',
      content: '',
      timestamp: Date.now(),
      isLoading: true,
    };
    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setInput('');
    setIsStreaming(true);

    const history = buildHistory();
    abortRef.current = botChatStream(
      bot.id,
      question,
      history,
      {
        onMeta: (m) => setModel(m),
        onContent: (chunk) => {
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === assistantMsg.id
                ? { ...msg, content: msg.content + chunk, isLoading: false }
                : msg,
            ),
          );
        },
        onDone: () => {
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === assistantMsg.id ? { ...msg, isLoading: false } : msg,
            ),
          );
          setIsStreaming(false);
        },
        onError: (err) => {
          setIsStreaming(false);
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === assistantMsg.id
                ? { ...msg, content: msg.content || t('pages.agent.botChatGenFailed'), isLoading: false, error: err.message }
                : msg,
            ),
          );
        },
      },
    );
  }, [input, isStreaming, bot.id, buildHistory, t]);

  // 会话主体（头部 + 消息区 + 输入区），普通态与全屏态共用
  const chatBody = (
    <>
      {/* 会话头部 */}
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <BotAvatar bot={bot} size="sm" />
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              {bot.name}
              {bot.is_chief && (
                <Badge className="gap-1 bg-primary-600 text-xs">
                  <Sparkles className="h-3 w-3" /> {t('pages.agent.botChief')}
                </Badge>
              )}
            </div>
            <div className="text-xs text-muted-foreground">
              {model || t('pages.agent.botDetailFollowGlobal')}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {/* 复制反馈（P2-19）：aria-live 区域 */}
          {copyState !== 'idle' && (
            <span
              className="mr-1 text-xs text-muted-foreground"
              role="status"
              aria-live="polite"
              data-testid="copy-feedback"
            >
              {copyState === 'ok' ? t('pages.agent.botChatCopySuccess') : t('pages.agent.botChatCopyFailed')}
            </span>
          )}
          <Button variant="ghost" size="sm" onClick={onOpenDetail}>
            {t('pages.agent.botChatDetailMem')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setExpanded((v) => !v)}
            data-testid="bot-chat-expand"
            aria-label={expanded ? t('pages.agent.groupExitFullscreen') : t('pages.agent.groupExpandTitle')}
            title={expanded ? t('pages.agent.groupExitFullscreen') : t('pages.agent.groupExpandTitle')}
          >
            {expanded ? (
              <Minimize2 className="mr-1 h-4 w-4" aria-hidden="true" />
            ) : (
              <Maximize2 className="mr-1 h-4 w-4" aria-hidden="true" />
            )}
            {expanded ? t('pages.agent.groupExitFullscreen') : t('pages.agent.groupExpand')}
          </Button>
        </div>
      </div>

      {/* 消息区 */}
      <div className="flex min-h-[120px] flex-1 flex-col">
        {historyError && (
          <div className="flex items-center justify-between gap-2 border-b border-border bg-destructive/10 px-4 py-2 text-xs text-destructive" role="alert">
            <span>{t('pages.agent.botChatHistoryLoadFailed')}</span>
            <Button variant="ghost" size="sm" onClick={() => void loadHistory()} aria-label={t('pages.agent.botChatHistoryRetry')}>
              {t('pages.agent.botChatHistoryRetry')}
            </Button>
          </div>
        )}
        <div className="min-h-0 flex-1">
          <BotChatMessageList
            bot={bot}
            messages={messages}
            isStreaming={isStreaming}
            onCopyMessage={handleCopy}
          />
        </div>
      </div>

      {/* 输入区 */}
      <div className="border-t border-border p-3">
        <ChatInput
          value={input}
          onChange={setInput}
          onSend={() => void handleSend()}
          onStop={() => abortRef.current?.()}
          isStreaming={isStreaming}
          placeholder={t('pages.agent.botChatAskPlaceholder', { name: bot.name })}
          maxLength={2000}
        />
      </div>
    </>
  );

  // 放大/全屏：通过 Portal 渲染到 body，逃出 main 的堆叠上下文，覆盖整个视口
  if (expanded) {
    return createPortal(
      <div
        className="fixed inset-0 z-[2000] flex flex-col bg-[var(--bg-canvas)]"
        data-testid="bot-chat-expanded"
      >
        {chatBody}
      </div>,
      document.body,
    );
  }

  return (
    <div className="flex h-full flex-col" data-testid="bot-chat">
      {chatBody}
    </div>
  );
}