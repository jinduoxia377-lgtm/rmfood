/**
 * SSE 实时健康监控 Hook
 *
 * 每 10 秒通过 EventSource 获取模型健康状态
 * 替代原有的轮询方式，支持实时推送
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { logger } from '@/utils/safeLogger';
import type { ModelHealth } from '@/types/ai.api';

const HEALTH_REFRESH_INTERVAL_MS = 10_000; // 10 秒

/**
 * 健康面板状态文案的 i18n key。
 *
 * 关键约定：空数组（后端没有采样）绝不能显示"轮询正常"。
 * - pollingNormal / sseLive 只在 healthData.length > 0 时使用；
 * - pollingNoData / sseNoData 表示"链路正常但尚未采集到样本"；
 * - pollingFailed 表示 HTTP 请求失败。
 */
export type ModelHealthStatusKey =
  | 'ai.config.sseLive'
  | 'ai.config.sseNoData'
  | 'ai.config.pollingNormal'
  | 'ai.config.pollingNoData'
  | 'ai.config.pollingFailed';

// ── 模块级并发去重 ──────────────────────────────────────────────
// 配置页打开时 StricMode / 重复挂载会让 useModelHealthPolling 的 effect 并发两次，
// 实测一次打开「配置管理」出现 2 个 GET /ai/models/health。共享进行中 Promise +
// 1.5s 短缓存合并；轮询间隔（15s）远大于该 TTL，不影响后续刷新。
let healthInFlight: Promise<ModelHealth[] | null> | null = null;
let healthCached: ModelHealth[] | null = null;
let healthFetchedAt = 0;
const HEALTH_DEDUPE_TTL_MS = 1_500;

async function loadModelsHealth(): Promise<ModelHealth[] | null> {
  if (healthCached && Date.now() - healthFetchedAt < HEALTH_DEDUPE_TTL_MS) return healthCached;
  if (healthInFlight) return healthInFlight;
  healthInFlight = (async (): Promise<ModelHealth[] | null> => {
    try {
      // 后端 /ai/models/health 现已要求登录（Cookie: rmfood_access_token）。
      // 裸 fetch 默认 credentials 是 'same-origin'，经 Vite 代理同源可用，
      // 但这里显式 include，避免直连 API 域/跨源部署时从"能看"变成 401。
      const response = await fetch('/api/v1/ai/models/health', {
        credentials: 'include',
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json() as ModelHealth[];
      healthCached = data;
      healthFetchedAt = Date.now();
      return data;
    } finally {
      healthInFlight = null;
    }
  })();
  return healthInFlight;
}

export function useModelHealthSSE() {
  const [healthData, setHealthData] = useState<ModelHealth[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 先探测端点是否存在：EventSource 对 404/405 的响应体会当作"连接失败"，
  // 而 onerror 会无条件指数重试 —— 若端点根本不存在，就会每 10 秒白发一个
  // 注定失败的请求，同时轮询方案还在正常跑，等于双倍开销。
  const [sseAvailable, setSseAvailable] = useState(false);
  // 探测是否已经结束：面板用它决定要不要提示"已降级为轮询"，
  // 避免探测尚未返回时先闪一条降级提示。
  const [sseProbed, setSseProbed] = useState(false);
  const probedRef = useRef(false);
  // 用 ref 保存最新值：首次连接成功后 probedRef.current=true，
  // 但 state 闭包中的 sseAvailable 仍是初始 false。若 probeEndpoint 读取 state，
  // 断线重试时（stale closure）会返回旧值 false，导致 EventSource 永不重建。
  const sseAvailableRef = useRef(false);

  /**
   * 探测 /ai/models/health/stream 是否真的存在。
   * 只探测一次，结果缓存（同步写入 ref，供任意闭包读取最新值）。
   */
  const probeEndpoint = useCallback(async (): Promise<boolean> => {
    if (probedRef.current) return sseAvailableRef.current;
    // 第三轮修复：后端当前并未实现 /ai/models/health/stream，每次进配置页探测都会
    // 在浏览器控制台留下一条 404（"Failed to load resource"），而这条 404 是浏览器
    // 网络层打印的，JS 无法捕获/静音。默认直接判定为不可用、走轮询；
    // 若将来后端补上 SSE，把 VITE_AI_HEALTH_SSE=true 打开即可恢复探测。
    const sseEnabled = String(import.meta.env.VITE_AI_HEALTH_SSE ?? '').toLowerCase() === 'true';
    if (!sseEnabled) {
      probedRef.current = true;
      sseAvailableRef.current = false;
      setSseAvailable(false);
      setSseProbed(true);
      return false;
    }
    try {
      // Accept: text/event-stream 使探测请求与被 EventSource 使用的资源类型一致
      const res = await fetch('/api/v1/ai/models/health/stream', {
        method: 'GET',
        headers: { Accept: 'text/event-stream' },
        // 该端点若将来实现并加鉴权，同样需要携带登录 Cookie
        credentials: 'include',
      });
      const ok = res.ok && (res.headers.get('content-type') || '').includes('text/event-stream');
      if (!ok) {
        logger.info(`[SSE] /ai/models/health/stream 不可用（HTTP ${res.status}），改用轮询`);
      }
      probedRef.current = true;
      sseAvailableRef.current = ok;
      setSseAvailable(ok);
      setSseProbed(true);
      return ok;
    } catch (err) {
      logger.warn('[SSE] 探测健康流端点失败，改用轮询:', err);
      probedRef.current = true;
      sseAvailableRef.current = false;
      setSseAvailable(false);
      setSseProbed(true);
      return false;
    }
  }, []);

  /**
   * 连接 SSE 流
   */
  const everOpenedRef = useRef(false);

  const connect = useCallback(async () => {
    // 关闭旧连接
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }

    // 端点不存在就不开 EventSource，直接让 useModelHealth 走轮询分支
    if (!(await probeEndpoint())) return;

    const eventSource = new EventSource('/api/v1/ai/models/health/stream', {
      // EventSource 的 cookie 策略是独立开关；健康流同样依赖登录态
      withCredentials: true,
    });
    eventSourceRef.current = eventSource;

    eventSource.onopen = () => {
      setIsConnected(true);
      everOpenedRef.current = true;
      logger.info('[SSE] Model health connection established');
    };

    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data) as ModelHealth[];
        setHealthData(data);
        setLastUpdated(new Date());
      } catch (err) {
        logger.error('[SSE] Failed to parse health data:', err);
      }
    };

    eventSource.onerror = () => {
      setIsConnected(false);
      // 从未成功建立过连接就不重试了：端点大概率不存在或已停服，
      // 轮询方案仍在持续工作，没必要再每 10 秒发一个注定失败的请求。
      // 已连上过又断开的（网络抖动）才重试。
      if (!everOpenedRef.current) {
        eventSource.close();
        eventSourceRef.current = null;
        logger.info('[SSE] 健康流连接从未成功，停止重试，依赖轮询获取数据');
        return;
      }
      logger.warn('[SSE] Connection error, will retry in', HEALTH_REFRESH_INTERVAL_MS / 1000, 's');

      // 指数退避重试
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      retryTimerRef.current = setTimeout(() => {
        connect();
      }, HEALTH_REFRESH_INTERVAL_MS);
    };
  }, [probeEndpoint]);

  /**
   * 断开连接
   */
  const disconnect = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    setIsConnected(false);
  }, []);

  useEffect(() => {
    connect();

    return () => {
      disconnect();
    };
  }, [connect, disconnect]);

  const isEmpty = healthData.length === 0;
  // 空数组 ≠ 轮询正常：后端返回 [] 表示"进程启动以来还没有 LLM 采样"。
  const statusKey: ModelHealthStatusKey = !isConnected
    ? 'ai.config.pollingFailed'
    : isEmpty
      ? 'ai.config.sseNoData'
      : 'ai.config.sseLive';

  return {
    healthData,
    isConnected,
    lastUpdated,
    sseAvailable,
    sseProbed,
    isEmpty,
    statusKey,
    transport: 'sse' as const,
    reconnect: connect,
    disconnect,
  };
}

/**
 * 备用轮询方案（当 SSE 不可用时）
 */
export function useModelHealthPolling(intervalMs: number = HEALTH_REFRESH_INTERVAL_MS) {
  const [healthData, setHealthData] = useState<ModelHealth[]>([]);
  const [isConnected, setIsConnected] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchHealth = useCallback(async () => {
    try {
      const data = await loadModelsHealth();
      if (data === null) throw new Error('健康状态加载失败');
      setHealthData(data);
      setLastUpdated(new Date());
      setIsConnected(true);
    } catch (err) {
      setIsConnected(false);
      logger.warn('[Polling] Health check failed:', err);

      // 延迟重试
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      retryTimerRef.current = setTimeout(fetchHealth, intervalMs);
    }
  }, [intervalMs]);

  useEffect(() => {
    fetchHealth();
    const timer = setInterval(fetchHealth, intervalMs);
    return () => {
      clearInterval(timer);
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    };
  }, [fetchHealth, intervalMs]);

  const isEmpty = healthData.length === 0;
  // 轮询成功但返回 [] 时，只能说明接口可达，不能说明"模型健康"。
  const statusKey: ModelHealthStatusKey = !isConnected
    ? 'ai.config.pollingFailed'
    : isEmpty
      ? 'ai.config.pollingNoData'
      : 'ai.config.pollingNormal';

  return {
    healthData,
    isConnected,
    lastUpdated,
    isEmpty,
    statusKey,
    transport: 'polling' as const,
  };
}

/**
 * 自动选择最佳方案（优先 SSE，降级轮询）
 */
export function useModelHealth(intervalMs: number = HEALTH_REFRESH_INTERVAL_MS) {
  const sse = useModelHealthSSE();
  const polling = useModelHealthPolling(intervalMs);

  // SSE 连接成功则使用 SSE 数据，否则使用轮询
  if (sse.isConnected) {
    return { ...sse };
  }
  // 轮询分支同样暴露探测结果：/ai/models/health/stream 不存在时由面板显示降级提示
  return {
    ...polling,
    reconnect: sse.reconnect,
    sseAvailable: sse.sseAvailable,
    sseProbed: sse.sseProbed,
  };
}
