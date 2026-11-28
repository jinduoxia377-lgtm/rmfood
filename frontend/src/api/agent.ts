/**
 * Agent API 客户端
 *
 * 封装 Agent 相关后端接口：
 * - 执行 Agent 任务
 * - 查询执行结果
 * - 流式执行（SSE）
 */

import api, { getCsrfToken } from '@/api/client';

export interface AgentTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface AgentExecuteRequest {
  query: string;
  mode: 'fast' | 'smart';
  tool_chain?: [string, Record<string, unknown>][];
  max_steps?: number;
}

export interface AgentStep {
  step_id: string;
  tool: string;
  status: 'pending' | 'running' | 'success' | 'failed' | 'skipped';
  latency_ms: number;
  error?: string;
}

export interface AgentExecution {
  execution_id: string;
  user_query: string;
  status: string;
  total_latency_ms: number;
  steps: AgentStep[];
  final_response_preview: string;
}

export interface AgentExecuteResponse {
  success: boolean;
  data: AgentExecution;
}

const BASE_URL = '/api/v1/agent';

// ── CSRF Token 管理 ──
// 与 security_middleware.py 的 CsrfProtectMiddleware 保持一致：
// 1. 先发 GET 请求触发中间件设置 csrf_token cookie
// 2. 从 document.cookie 读取（中间件生成的 token），不要用 /csrf-token 端点的返回值（会不一致）
//
// ⚠️ 后端登录成功会轮换 csrf_token、登出会清除，所以这里**不缓存 token**：
// 每次调用都先现读 cookie，仅当 cookie 缺失时才 GET 播种，播种完再读一次。
// 并发调用共享同一个 in-flight Promise，避免重复 GET。
let _seedingPromise: Promise<string | null> | null = null;

async function ensureCsrfToken(): Promise<string | null> {
  const existing = getCsrfToken();
  if (existing) return existing;
  if (_seedingPromise) return _seedingPromise;
  _seedingPromise = (async () => {
    try {
      // 发一个 GET 请求触发 CsrfProtectMiddleware 设置 csrf_token cookie
      await fetch(`${BASE_URL}/tools`, {
        method: 'GET',
        credentials: 'include',
      });
    } catch {
      // 忽略：拿不到 token 时 SSE 会 403，由调用方 onError 处理
    }
    return getCsrfToken();
  })();
  try {
    return await _seedingPromise;
  } finally {
    _seedingPromise = null;
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  // P2 修复：非流式请求迁移到共享 axios 实例（api，baseURL 已含 /api/v1），
  // 从而获得全局拦截器的 401 自动刷新、403 配额/权限统一处理，避免 token 过期时
  // Agent 原生执行「静默失败」。path 相对 baseURL，去掉重复的 /api/v1 前缀。
  // CSRF 头、withCredentials 均由 api 拦截器自动处理，无需在此重复。
  const method = (options?.method || 'GET').toUpperCase();
  // 兼容旧调用约定：options.body 为 JSON 字符串 → 转为 axios data 对象
  let data: unknown = undefined;
  if (typeof options?.body === 'string') {
    try { data = JSON.parse(options.body); } catch { data = options.body; }
  }
  const res = await api.request<T>({
    url: `/agent${path}`,
    method,
    data,
  });
  return res.data;
}

export const agentApi = {
  /** 列出可用工具 */
  listTools: () => request<{ success: boolean; tools: AgentTool[]; count: number }>('/tools'),

  /** 执行 Agent 任务（非流式） */
  execute: (body: AgentExecuteRequest) =>
    request<AgentExecuteResponse>('/execute', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  /** 查询执行结果 */
  getExecution: (id: string) =>
    request<{ success: boolean; data: AgentExecution }>(`/executions/${id}`),

  /** 列出最近执行记录 */
  listExecutions: (limit = 10) =>
    request<{ success: boolean; data: AgentExecution[]; total: number }>(
      `/executions?limit=${limit}`
    ),

  /** 删除执行记录 */
  deleteExecution: (id: string) =>
    request<{ success: boolean }>(`/executions/${id}`, { method: 'DELETE' }),

  /** 流式执行（SSE） */
  executeStream(
    body: AgentExecuteRequest,
    onEvent: (event: string, data: unknown) => void,
    onComplete: (data: AgentExecution) => void,
    onError: (error: Error) => void,
  ): () => void {
    const controller = new AbortController();

    ensureCsrfToken().then((csrfToken) => {
      fetch(`${BASE_URL}/execute/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
        },
        body: JSON.stringify(body),
        signal: controller.signal,
        credentials: 'include',
      })
        .then(async (res) => {
          if (!res.ok) throw new Error(`SSE ${res.status}`);
          const reader = res.body?.getReader();
          if (!reader) throw new Error('No response body');

          const decoder = new TextDecoder();
          let buffer = '';

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() ?? '';

            for (const line of lines) {
              if (!line.startsWith('data: ')) continue;
              const jsonStr = line.slice(6).trim();
              if (!jsonStr) continue;

              try {
                const parsed = JSON.parse(jsonStr);
                onEvent(parsed.event, parsed.data);

                if (parsed.event === 'complete' && parsed.data) {
                  onComplete(parsed.data as AgentExecution);
                }
              } catch {
                // skip malformed SSE lines
              }
            }
          }
        })
        .catch(onError);
    });

    return () => controller.abort();
  },
};
