/**
 * Bot 对话服务（DS Bot 移植）
 *
 * 复用后端成熟对话链路：POST /ai/chat 与 /ai/chat/stream（SSE），
 * 请求体携带 bot_id，后端以 Bot 的人设+记忆+模型覆盖应答（评审 M2/R7）。
 */
import api from '@/api/client';
import { envConfig } from '@/config/env';
import { getCsrfToken } from '@/utils/csrf';

export interface BotChatResponse {
  content: string;
  role?: string;
  model?: string | null;
  formulas?: unknown[];
  thinking_steps?: Array<{ step: string; content: string; status: string; detail?: string }>;
  success?: boolean;
}

export interface BotChatHistoryItem {
  role: string;
  content: string;
}

export interface BotChatStreamHandlers {
  onMeta?: (model: string) => void;
  onContent: (chunk: string) => void;
  onDone: () => void;
  onError: (error: Error) => void;
}

/** 流式读取空闲超时：60s 无新数据则中断（防半开连接）。不设总时长上限，避免误杀长生成 */
const STREAM_IDLE_TIMEOUT_MS = 60_000;

/** 解析错误响应体中的 detail/message（与后端 FastAPI 错误结构对齐） */
function extractErrorDetail(text: string): string {
  try {
    const parsed = JSON.parse(text) as { detail?: string; message?: string };
    if (typeof parsed.detail === 'string') return parsed.detail;
    if (typeof parsed.message === 'string') return parsed.message;
  } catch {
    /* 非 JSON，返回原文 */
  }
  return text;
}

/**
 * 确保 CSRF cookie 已由后端设置（CsrfProtectMiddleware 仅在 GET 请求种入 cookie）。
 * POST /ai/chat/stream 前若缺失，先发一个 GET 让中间件种入，再回读并注入 X-CSRF-Token。
 */
async function ensureCsrfHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  let token = getCsrfToken();
  if (!token) {
    try {
      await fetch(`${envConfig.api.baseUrl}/ai/models/status`, {
        method: 'GET',
        credentials: 'include',
      });
      token = getCsrfToken();
    } catch {
      /* 忽略：若无 CSRF，后端会以 403 拒绝，由下方统一处理 */
    }
  }
  if (token) headers['X-CSRF-Token'] = token;
  return headers;
}

/**
 * 401 时复用全局 axios 客户端触发刷新链（client.ts），不引入第二套刷新逻辑。
 * 任一认证端点 401 都会触发 client.ts 的 refreshToken() + 请求重放，成功后 Cookie 续期。
 */
async function warmAuthOn401(): Promise<void> {
  try {
    await api.get('/auth/me');
  } catch {
    /* client.ts 已处理刷新失败（清认证态/重定向登录），此处无需重复处理 */
  }
}

/** 403 配额事件派发（与 client.ts 响应拦截器一致） */
function dispatchQuotaExceeded(detail: string, url: string): void {
  try {
    if (typeof window !== 'undefined' && (detail.includes('升级计划') || detail.includes('上限'))) {
      const orgMatch = detail.match(/\[org_id=(\d+)\]/);
      window.dispatchEvent(
        new CustomEvent('ai-quota-exceeded', {
          detail: {
            message: detail,
            url,
            org_id: orgMatch ? Number(orgMatch[1]) : undefined,
          },
        }),
      );
    }
  } catch {
    /* ignore */
  }
}

/** 非流式 Bot 对话 */
export async function botChat(
  botId: number,
  question: string,
  history: BotChatHistoryItem[] = [],
): Promise<BotChatResponse> {
  const res = await api.post<BotChatResponse>('/ai/chat', {
    question,
    history,
    stream: false,
    bot_id: botId,
  });
  return res.data;
}

/** 流式 Bot 对话（SSE），返回 abort 函数 */
export function botChatStream(
  botId: number,
  question: string,
  history: BotChatHistoryItem[] = [],
  handlers: BotChatStreamHandlers,
): () => void {
  const controller = new AbortController();
  let retried = false;

  const request = async () => {
    try {
      const headers = await ensureCsrfHeaders();
      const res = await fetch(`${envConfig.api.baseUrl}/ai/chat/stream`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          question,
          history,
          stream: true,
          bot_id: botId,
        }),
        credentials: 'include',
        signal: controller.signal,
      });

      // 401：Token 过期 → 复用全局客户端刷新后重试一次（与 client.ts 行为一致）
      if (res.status === 401 && !retried) {
        retried = true;
        await warmAuthOn401();
        if (controller.signal.aborted) return;
        return request();
      }

      // 403：权限/配额不足 → 派发与 client.ts 一致的全局配额事件后报错
      if (res.status === 403) {
        const text = await res.text().catch(() => '');
        const detail = extractErrorDetail(text);
        dispatchQuotaExceeded(detail, `${envConfig.api.baseUrl}/ai/chat/stream`);
        throw new Error(`权限不足 (403): ${detail.slice(0, 200)}`);
      }

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`Bot 对话失败 (${res.status}): ${extractErrorDetail(text).slice(0, 200)}`);
      }
      const reader = res.body?.getReader();
      if (!reader) throw new Error('无响应流');

      const decoder = new TextDecoder();
      let buffer = '';
      // 当前 SSE event 名（`event: xxx`），仅在本次 data 行内有效，避免跨 chunk 残留
      let currentEvent = '';

      // 空闲超时：流式读取期间 60s 无新数据则中断（防半开连接）
      let idleTimer: ReturnType<typeof setTimeout> | null = null;
      const armIdle = () => {
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = setTimeout(() => controller.abort(), STREAM_IDLE_TIMEOUT_MS);
      };
      const disarmIdle = () => {
        if (idleTimer) {
          clearTimeout(idleTimer);
          idleTimer = null;
        }
      };

      while (true) {
        armIdle();
        const { done, value } = await reader.read();
        disarmIdle();

        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          // SSE event 名与 data 分离：`event: meta` + `data: {...}`
          if (line.startsWith('event: ')) {
            currentEvent = line.slice(7).trim();
            continue;
          }
          if (!line.startsWith('data: ')) continue;
          const dataStr = line.slice(6).trim();
          if (!dataStr || dataStr === '[DONE]') continue;
          try {
            const parsed = JSON.parse(dataStr);
            if (currentEvent === 'meta' && parsed.model) {
              handlers.onMeta?.(parsed.model);
            } else if (currentEvent === 'content' && typeof parsed.content === 'string') {
              handlers.onContent(parsed.content);
            } else if (currentEvent === 'error') {
              // 后端流式失败会以 `event: error` + `data: {"message"|"error": ...}` 推送
              // （STREAM_ERROR / EMPTY_RESPONSE / 首字超时 / 空闲超时 / 无效模型等）。
              // 此前解析器只认 meta/content，error 事件被静默丢弃 → AI 气泡恒空、无任何提示，
              // 表现为「流式无响应」。这里把它转成 onError，让用户看到真实失败原因。
              const reason = (typeof parsed.message === 'string' && parsed.message)
                || (typeof parsed.error === 'string' && parsed.error)
                || 'stream error';
              handlers.onError(new Error(reason));
            }
            // 该 data 行消费完成，清空 event 名，避免下一条裸 data 行误用上一事件的类型
            currentEvent = '';
          } catch {
            // 忽略无法解析的行
          }
        }
      }
      handlers.onDone();
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        // 中止（用户点 Stop，或 60s 空闲超时 abort）也必须收尾，否则 isStreaming 恒为 true，
        // handleSend 被 `if (!question || isStreaming) return` 拦死 → 之后所有消息都发不出去。
        // 调 onDone 让视图复位 isLoading/isStreaming。
        handlers.onDone();
        return;
      }
      handlers.onError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  void request();
  return () => controller.abort();
}