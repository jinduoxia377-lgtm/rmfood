/**
 * 🔒 P3-4: 前端性能监控 - Web Vitals 采集
 *
 * 采集核心 Web 指标 (Core Web Vitals):
 * 1. LCP (Largest Contentful Paint) - 最大内容绘制 (<2.5s 良好)
 * 2. FID (First Input Delay) - 首次输入延迟 (<100ms 良好)
 * 3. CLS (Cumulative Layout Shift) - 累积布局偏移 (<0.1 良好)
 * 4. TTFB (Time to First Byte) - 首字节时间 (<800ms 良好)
 * 5. INP (Interaction to Next Paint) - 交互到下一绘制 (<200ms 良好)
 * 6. FCP (First Contentful Paint) - 首次内容绘制 (<1.8s 良好)
 *
 * 使用方式:
 *   // 在 main.tsx 中调用
 *   import { initPerformanceMonitoring } from '@/utils/performance'
 *   initPerformanceMonitoring({
 *     enabled: true,
 *     endpoint: '/api/v1/metrics/client-perf',
 *     sampleRate: 0.5, // 50% 采样率
 *   })
 */

import { logger } from '@/utils/safeLogger';
// Web Vitals 指标类型
export type VitalMetric = {
  name: string; // 指标名称
  value: number; // 指标值（毫秒或小数）
  id: string; // 指标唯一 ID
  delta: number; // 与上次的差值
  rating: 'good' | 'needs-improvement' | 'poor'; // 评级
  navigationType?: string; // 导航类型
  attribution?: Record<string, any>; // 归属信息
};

// 性能配置
export interface PerformanceConfig {
  enabled: boolean;
  endpoint?: string; // 上报端点
  sampleRate?: number; // 采样率 (0.0 ~ 1.0)
  batchSize?: number; // 批量上报大小
  batchInterval?: number; // 批量上报间隔 (ms)
  debug?: boolean; // 是否开启调试日志
  reportOnUnload?: boolean; // 页面卸载时是否上报
  userIdentifier?: string; // 用户标识（匿名 ID）
}

// 默认配置
const DEFAULT_CONFIG: PerformanceConfig = {
  enabled: true,
  sampleRate: 0.5,
  batchSize: 10,
  batchInterval: 5000,
  debug: false,
  reportOnUnload: true,
};

let config: PerformanceConfig = DEFAULT_CONFIG;
let metrics: VitalMetric[] = [];
const customMetrics: Record<string, number> = {};
const pageLoadStart: number = Date.now();
let isInitialized = false;
let reportTimer: number | null = null;
let pendingReports: any[] = [];
// 采样按“页面”一次性决定（首次求值后固定），避免逐条随机导致同一页面指标集残缺
let sampledForPage: boolean | null = null;

// 简单的匿名 ID（用于关联同一用户的多次会话）
function getOrCreateSessionId(): string {
  try {
    const key = 'rmfood_perf_session_id';
    let id = localStorage.getItem(key);
    if (!id) {
      id = 'sess_' + Math.random().toString(36).substring(2, 15) + Date.now().toString(36);
      localStorage.setItem(key, id);
    }
    return id;
  } catch {
    return 'sess_' + Math.random().toString(36).substring(2, 10);
  }
}

/**
 * 数值归一化：指标值可能来自字符串/undefined/NaN（例如 LazyLoad 预加载曾传入
 * 'preloaded'），统一收敛为有限数字，避免下游 `metric.value.toFixed` 抛 TypeError。
 */
export function toPerfNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback
  if (typeof value === 'string') {
    const num = Number(value)
    return Number.isFinite(num) ? num : fallback
  }
  return fallback
}

/**
 * 🔒 P3-4: 根据阈值进行评级
 */
function rateMetric(name: string, value: number): VitalMetric['rating'] {
  const numericValue = toPerfNumber(value)
  const thresholds: Record<string, [number, number]> = {
    // [good_max, needs-improvement_max]
    LCP: [2500, 4000],
    FID: [100, 300],
    CLS: [0.1, 0.25],
    TTFB: [800, 1800],
    INP: [200, 500],
    FCP: [1800, 3000],
    PAGE_LOAD: [3000, 6000],
    'TTFB-request': [500, 1500],
  };

  const [good, need] = thresholds[name] || [1000, 2000];
  if (numericValue <= good) return 'good';
  if (numericValue <= need) return 'needs-improvement';
  return 'poor';
}

/**
 * 🔒 P3-4: 采集 LCP (Largest Contentful Paint)
 *
 * 口径修正（2026-11-29）：
 * 原实现每收到一个候选就立即上报，且 observer 永不 disconnect。SPA 在首次导航后
 * 数分钟仍会因路由切换/异步渲染产生新的「更大内容」，实测出现 `LCP: 464620ms`
 * 这种把 7.7 分钟后的重绘当成首屏 LCP 的假值，并造成逐候选日志刷屏。
 *
 * 现按 web-vitals 语义：只记录最佳候选，在「首次用户输入 / 页面隐藏 / load 后宽限期」
 * 三者最先发生时冻结 observer，并只回调一次。冻结后的候选（如后续路由切换）不再计入。
 */
const LCP_GRACE_AFTER_LOAD_MS = 15000

function observeLCP(callback: (metric: VitalMetric) => void) {
  try {
    if (typeof PerformanceObserver === 'undefined') return;

    let bestValue = 0
    let bestEntry: PerformanceEntry | null = null
    let frozen = false
    let graceTimer: number | null = null

    const observer = new PerformanceObserver((entryList) => {
      if (frozen) return
      const entries = entryList.getEntries()
      const lastEntry = entries[entries.length - 1]
      if (!lastEntry) return
      if (lastEntry.startTime >= bestValue) {
        bestValue = lastEntry.startTime
        bestEntry = lastEntry
      }
    })
    observer.observe({ type: 'largest-contentful-paint', buffered: true })

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') freeze()
    }

    function freeze() {
      if (frozen) return
      frozen = true
      if (graceTimer !== null) {
        clearTimeout(graceTimer)
        graceTimer = null
      }
      window.removeEventListener('pointerdown', freeze, true)
      window.removeEventListener('keydown', freeze, true)
      window.removeEventListener('touchstart', freeze, true)
      document.removeEventListener('visibilitychange', onVisibility)
      try {
        observer.disconnect()
      } catch { /* 忽略：部分环境不支持 disconnect */ }

      if (!bestEntry || bestValue <= 0) return
      const entry = bestEntry as PerformanceEntry & { element?: Element }
      callback({
        name: 'LCP',
        value: bestValue,
        id: 'v3-' + bestValue,
        delta: bestValue,
        rating: rateMetric('LCP', bestValue),
        attribution: {
          element: entry?.element?.tagName || 'unknown',
          url: (entry as PerformanceNavigationTiming)?.name || 'n/a',
          renderTime: 0,
          loadTime: 0,
        },
      })
    }

    const scheduleGraceTimer = () => {
      if (frozen || graceTimer !== null) return
      graceTimer = window.setTimeout(freeze, LCP_GRACE_AFTER_LOAD_MS)
    }

    if (document.readyState === 'complete') {
      scheduleGraceTimer()
    } else {
      window.addEventListener('load', scheduleGraceTimer, { once: true })
    }

    // 首次用户输入即冻结（capture+passive，不干扰页面行为）
    window.addEventListener('pointerdown', freeze, { capture: true, passive: true })
    window.addEventListener('keydown', freeze, { capture: true })
    window.addEventListener('touchstart', freeze, { capture: true, passive: true })
    document.addEventListener('visibilitychange', onVisibility)
  } catch {
    if (config.debug) logger.warn('[Perf] LCP observer not supported');
  }
}

/**
 * 🔒 P3-4: 采集 CLS (Cumulative Layout Shift)
 */
function observeCLS(callback: (metric: VitalMetric) => void) {
  try {
    if (typeof PerformanceObserver === 'undefined') return;

    let clsValue = 0;
    let clsEntries: PerformanceEntry[] = [];
    let sessionValue = 0;
    let sessionEntries: PerformanceEntry[] = [];
    let sessionStartTime = 0;
    let lastShiftTime = 0;

    const observer = new PerformanceObserver((entryList) => {
      for (const entry of entryList.getEntries()) {
        // 只记录非用户输入的布局偏移
        if ((entry as PerformanceEntry & { hadRecentInput?: boolean })?.hadRecentInput) continue;

        const shiftValue = ((entry as PerformanceEntry & { value?: number })?.value ?? 0);

        // CLS 会话窗口（web-vitals 口径）：相邻偏移间隔 >1s 或窗口累计时长 >5s 即开新窗口。
        // 原实现用 Date.now() 与 entry.startTime（相对 time origin）比较，差值恒 >1000，
        // 导致每个 entry 1s 后无条件清零，会话被腰斩；且缺少 5s 上限、Math.max(单值) 为空操作。
        if (
          sessionEntries.length === 0 ||
          entry.startTime - lastShiftTime > 1000 ||
          entry.startTime - sessionStartTime > 5000
        ) {
          sessionValue = 0;
          sessionEntries = [];
          sessionStartTime = entry.startTime;
        }

        lastShiftTime = entry.startTime;
        sessionValue += shiftValue;
        sessionEntries.push(entry);

        if (sessionValue > clsValue) {
          clsValue = sessionValue;
          clsEntries = [...sessionEntries];

          callback({
            name: 'CLS',
            value: clsValue,
            id: 'v3-' + clsValue.toFixed(4),
            delta: shiftValue,
            rating: rateMetric('CLS', clsValue),
            attribution: {
              shiftCount: clsEntries.length,
              lastShiftTime: entry.startTime,
            },
          });
        }
      }
    });

    observer.observe({ type: 'layout-shift', buffered: true });
  } catch {
    if (config.debug) logger.warn('[Perf] CLS observer not supported');
  }
}

/**
 * 🔒 P3-4: 采集 FID (First Input Delay) / INP (Interaction to Next Paint)
 */
function observeFID(callback: (metric: VitalMetric) => void) {
  try {
    if (typeof PerformanceObserver === 'undefined') return;

    const observer = new PerformanceObserver((entryList) => {
      for (const entry of entryList.getEntries()) {
        // FID = processingStart - startTime。`??` 已兜住 undefined，但兜不住 processingStart === 0
        // （?? 只对 null/undefined 回退），此时会算出负值并以 good 上报；用 Math.max(0, …) 兜底。
        const processingStart =
          (entry as PerformanceEntry & { processingStart?: number })?.processingStart ?? entry.startTime;
        const delay = Math.max(0, processingStart - entry.startTime);
        callback({
          name: 'FID',
          value: delay,
          id: 'v3-' + delay,
          delta: delay,
          rating: rateMetric('FID', delay),
          attribution: {
            eventType: entry.name,
            eventTime: entry.startTime,
          },
        });
      }
    });

    observer.observe({ type: 'first-input', buffered: true });
  } catch {
    if (config.debug) logger.warn('[Perf] FID observer not supported');
  }
}

/**
 * 🔒 P3-4: 采集 FCP (First Contentful Paint)
 */
function observeFCP(callback: (metric: VitalMetric) => void) {
  try {
    if (typeof PerformanceObserver === 'undefined') return;

    const observer = new PerformanceObserver((entryList) => {
      for (const entry of entryList.getEntries()) {
        // type:'paint' 会同时返回 first-paint 与 first-contentful-paint 两条 entry，
        // 不过滤会把 first-paint 也当成 FCP 上报（控制台出现两条 FCP、且首条数值偏小/含义错误）。
        if (entry.name !== 'first-contentful-paint') continue;
        const value = entry.startTime;
        callback({
          name: 'FCP',
          value: value,
          id: 'v3-' + value,
          delta: value,
          rating: rateMetric('FCP', value),
        });
      }
    });

    observer.observe({ type: 'paint', buffered: true });
  } catch {
    if (config.debug) logger.warn('[Perf] FCP observer not supported');
  }
}

/**
 * 🔒 P3-4: 采集 TTFB (Time to First Byte) — 从 Navigation Timing 获取
 */
function collectTTFB(callback: (metric: VitalMetric) => void) {
  try {
    // 使用 Navigation Timing API
    const navEntry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
    if (navEntry) {
      const ttfb = navEntry.responseStart - navEntry.requestStart;
      callback({
        name: 'TTFB',
        value: ttfb,
        id: 'v3-ttfb-' + ttfb,
        delta: ttfb,
        rating: rateMetric('TTFB', ttfb),
        attribution: {
          navigationType: navEntry.type,
          domInteractive: navEntry.domInteractive,
          domContentLoaded: navEntry.domContentLoadedEventEnd,
          loadEvent: navEntry.loadEventEnd,
        },
      });
    }
  } catch {
    if (config.debug) logger.warn('[Perf] TTFB collection failed');
  }
}

/**
 * 🔒 P3-4: 采集页面加载完整指标
 */
function collectPageLoad(callback: (metric: VitalMetric) => void) {
  if (document.readyState === 'complete') {
    const loadTime = performance.now();
    callback({
      name: 'PAGE_LOAD',
      value: loadTime,
      id: 'v3-page-' + loadTime,
      delta: loadTime,
      rating: rateMetric('PAGE_LOAD', loadTime),
    });
  } else {
    window.addEventListener('load', () => {
      setTimeout(() => {
        const loadTime = performance.now();
        callback({
          name: 'PAGE_LOAD',
          value: loadTime,
          id: 'v3-page-' + loadTime,
          delta: loadTime,
          rating: rateMetric('PAGE_LOAD', loadTime),
        });
      }, 0);
    });
  }
}

/**
 * 🔒 P3-4: 自定义指标（用于业务特定的性能测量）
 */
export function startPerfTimer(name: string): () => number {
  const start = performance.now();
  return () => {
    const elapsed = toPerfNumber(performance.now() - start);
    customMetrics[name] = elapsed;

    if (config.debug) {
      logger.info(`[Perf] ${name}: ${elapsed.toFixed(2)}ms`);
    }

    // 自动上报自定义指标：与 observer 指标走同一入口，采样/上报一致
    const metric: VitalMetric = {
      name: name.toUpperCase(),
      value: elapsed,
      id: 'custom-' + name + '-' + Date.now(),
      delta: elapsed,
      rating: rateMetric(name, elapsed),
    };
    handleMetric(metric);

    return elapsed;
  };
}

/**
 * 🔒 P3-4: 标记关键时间点
 */
export function markPerfTiming(name: string): void {
  try {
    performance.mark(name);
    customMetrics[name] = performance.now();

    if (config.debug) {
      logger.info(`[Perf] Marked: ${name} at ${performance.now().toFixed(2)}ms`);
    }
  } catch {
    // performance.mark 可能在某些环境失败
  }
}

/**
 * 🔒 P3-4: 精确到“页面”的采样决策（幂等）
 *
 * 原实现每条指标独立 Math.random()，prod 0.3 时同一页面可能只上报部分指标，
 * 出现 LCP 有、CLS 无的残缺报告。这里首次调用时一次性掷骰并固定，整页同进同出。
 */
function isSampled(): boolean {
  if (sampledForPage === null) {
    sampledForPage = !config.sampleRate || Math.random() <= config.sampleRate;
  }
  return sampledForPage;
}

/**
 * 🔒 P3-4: 处理并存储指标（所有指标的唯一入口：采样、debug 日志、批量调度都在此收口）
 */
function handleMetric(metric: VitalMetric) {
  if (!config.enabled) return;

  // 数值归一化（根因修复）：调用方可能传入字符串/undefined/NaN（旧 LazyLoad 传 'preloaded'），
  // 统一收敛为有限数字并重算评级，杜绝 `metric.value.toFixed is not a function` 崩溃。
  const safeValue = toPerfNumber(metric.value);
  const normalizedMetric: VitalMetric = {
    ...metric,
    value: safeValue,
    delta: toPerfNumber(metric.delta, safeValue),
    rating: rateMetric(metric.name, safeValue),
  };

  // 采样率检查：按页面一次性决定（首次求值后固定），不再逐条 random
  if (!isSampled()) return;

  metrics.push(normalizedMetric);

  if (config.debug) {
    logger.info(`[Perf] ${normalizedMetric.name}: ${normalizedMetric.value.toFixed(2)}ms (${normalizedMetric.rating})`);
  }

  // 关键指标达到阈值时立即上报
  if (
    (normalizedMetric.name === 'LCP' && normalizedMetric.rating === 'poor') ||
    (normalizedMetric.name === 'CLS' && normalizedMetric.rating === 'poor') ||
    (normalizedMetric.name === 'INP' && normalizedMetric.rating === 'poor')
  ) {
    scheduleReport(true);
  } else {
    scheduleReport();
  }
}

/**
 * 🔒 P3-4: 外部指标入口
 *
 * 供其它采集器（目前是 webVitals.ts 转发 web-vitals 库的 INP）复用同一条
 * 采样 → debug 日志 → 批量上报管线，避免两套上报逻辑分叉。
 */
export function recordExternalMetric(metric: VitalMetric): void {
  handleMetric(metric);
}

/**
 * 🔒 P3-4: 构建上报数据
 *
 * batch 默认在调用时快照「待上报 + 尚未归档」的指标：
 * scheduleReport 会先把 metrics 搬进 pendingReports 并清空 metrics，随后才构造 payload，
 * 因此默认参数恰好取到本批；unloadHandler 没有“搬运”动作，默认参数同时涵盖 pendingReports 与 metrics。
 * 注意：默认参数在**函数调用时**求值，调用方必须在清空 pendingReports/metrics 之前构造 payload。
 */
function buildReportPayload(batch: VitalMetric[] = [...pendingReports, ...metrics]): any {
  const deviceInfo = {
    userAgent: navigator.userAgent,
    language: navigator.language,
    platform: navigator.platform,
    screenWidth: window.screen.width,
    screenHeight: window.screen.height,
    colorDepth: window.screen.colorDepth,
    devicePixelRatio: window.devicePixelRatio,
    connection: (navigator.connection
      ? {
          effectiveType: (navigator.connection.effectiveType || null),
          downlink: (navigator.connection.downlink || null),
          rtt: (navigator.connection.rtt || null),
        }
      : null),
    memory: (navigator.deviceMemory || null),
    hardwareConcurrency: navigator.hardwareConcurrency || null,
  };

  return {
    sessionId: getOrCreateSessionId(),
    userIdentifier: config.userIdentifier || null,
    timestamp: new Date().toISOString(),
    pageUrl: window.location.href,
    pagePath: window.location.pathname,
    pageLoadTime: Date.now() - pageLoadStart,
    metrics: (Array.isArray(batch) ? batch : []).map((m) => ({
      ...m,
      value: toPerfNumber(m?.value),
      delta: toPerfNumber(m?.delta, toPerfNumber(m?.value)),
    })),
    customMetrics: (() => {
      const safeCustom: Record<string, number> = {};
      Object.entries(customMetrics).forEach(([key, value]) => {
        safeCustom[key] = toPerfNumber(value);
      });
      return safeCustom;
    })(),
    device: deviceInfo,
    performance: {
      navigationTiming: getNavigationTimingSummary(),
      memory: getMemoryUsage(),
    },
    env: {
      isDebug: config.debug,
      sampleRate: config.sampleRate,
    },
  };
}

/**
 * 🔒 P3-4: 获取导航时间摘要
 */
function getNavigationTimingSummary(): any {
  try {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
    if (!nav) return null;

    return {
      redirectCount: nav.redirectCount,
      type: nav.type,
      dnsLookup: nav.domainLookupEnd - nav.domainLookupStart,
      tcpConnect: nav.connectEnd - nav.connectStart,
      sslNegotiation: nav.secureConnectionStart ? nav.connectEnd - nav.secureConnectionStart : 0,
      ttfb: nav.responseStart - nav.requestStart,
      contentDownload: nav.responseEnd - nav.responseStart,
      domInteractive: nav.domInteractive,
      domContentLoaded: nav.domContentLoadedEventEnd,
      domComplete: nav.domComplete,
      loadEvent: nav.loadEventEnd,
    };
  } catch {
    return null;
  }
}

/**
 * 🔒 P3-4: 获取内存使用
 */
function getMemoryUsage(): any {
  try {
    const perf = performance as Performance & { memory?: PerformanceMemory };
    if (perf.memory) {
      return {
        usedMB: Math.round(perf.memory.usedJSHeapSize / 1024 / 1024),
        totalMB: Math.round(perf.memory.totalJSHeapSize / 1024 / 1024),
        limitMB: Math.round(perf.memory.jsHeapSizeLimit / 1024 / 1024),
        percent: ((perf.memory.usedJSHeapSize / perf.memory.jsHeapSizeLimit) * 100).toFixed(2),
      };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * 🔒 P3-4: 上报到服务器（使用 sendBeacon 或 fetch）
 */
function sendReport(payload: any) {
  if (!config.endpoint) {
    if (config.debug) logger.info('[Perf] Report (no endpoint):', payload);
    return;
  }

  // 空批次不上报：避免卸载/定时器产生只有设备信息的空 POST（指标风暴）
  const metricCount = Array.isArray(payload?.metrics) ? payload.metrics.length : 0;
  const customCount = payload?.customMetrics ? Object.keys(payload.customMetrics).length : 0;
  if (metricCount === 0 && customCount === 0) return;

  try {
    const body = JSON.stringify(payload);

    // 使用 sendBeacon（页面卸载时更可靠）
    if (navigator.sendBeacon) {
      const result = navigator.sendBeacon(config.endpoint, new Blob([body], { type: 'application/json' }));
      if (result) return;
      // sendBeacon 返回 false 表示请求被拒绝，静默忽略
    }

    // 回退到 fetch（keepalive）— 仅在页面活跃时使用
    if (!document.hidden) {
      fetch(config.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body,
        keepalive: true,
      }).catch(() => {
        // 静默忽略上报失败，避免页面卸载时产生 ERR_ABORTED
      });
    }
  } catch {
    // 静默忽略上报序列化失败
  }
}

/**
 * 🔒 P3-4: 调度批量上报
 */
function scheduleReport(immediate: boolean = false) {
  if (!config.endpoint) return;

  pendingReports.push(...metrics);
  metrics = [];

  const shouldReportNow =
    immediate || pendingReports.length >= (config.batchSize || 10) || pendingReports.some((m) => m.rating === 'poor');

  if (shouldReportNow) {
    // 即时上报后取消已排队的延迟批次，避免定时器稍后发出一个空的“心跳”请求
    if (reportTimer) {
      clearTimeout(reportTimer)
      reportTimer = null
    }
    // 先构造 payload（默认参数快照 pendingReports + metrics），再清空，保证本批只出站一次
    const payload = buildReportPayload();
    pendingReports = [];
    metrics = [];
    sendReport(payload);
    return;
  }

  // 延迟批量上报
  if (reportTimer) clearTimeout(reportTimer);
  reportTimer = window.setTimeout(() => {
    reportTimer = null
    // 同即时分支：先快照后清空，避免同一批指标被下一次上报重复携带
    const payload = buildReportPayload();
    pendingReports = [];
    metrics = [];
    sendReport(payload);
  }, config.batchInterval || 5000);
}

/**
 * 🔒 P3-4: 获取当前性能摘要
 */
export interface PerformanceSummary {
  metrics: VitalMetric[];
  custom: Record<string, number>;
  memory?: any;
  navigation?: any;
}

export function getPerformanceSummary(): PerformanceSummary {
  return {
    metrics: metrics,
    custom: customMetrics,
    memory: getMemoryUsage(),
    navigation: getNavigationTimingSummary(),
  };
}

/**
 * 🔒 P3-4: 主初始化函数
 */
export function initPerformanceMonitoring(userConfig: Partial<PerformanceConfig> = {}) {
  if (isInitialized) return;
  isInitialized = true;

  config = { ...DEFAULT_CONFIG, ...userConfig };
  // 配置落地后重新决定采样（若此前有指标提前触达，按最终 sampleRate 重新掷骰）
  sampledForPage = null;

  if (!config.enabled) {
    if (config.debug) logger.info('[Perf] Monitoring disabled');
    return;
  }

  if (config.debug) {
    logger.info('[Perf] Initializing performance monitoring', config);
  }

  // 初始化观察者
  observeLCP(handleMetric);
  observeCLS(handleMetric);
  observeFID(handleMetric);
  observeFCP(handleMetric);

  // 收集 TTFB
  collectTTFB(handleMetric);

  // 页面加载完成后收集总时间
  collectPageLoad(handleMetric);

  // 🔒 P3-4: 页面卸载前强制上报
  if (config.reportOnUnload) {
    const unloadHandler = () => {
      if (pendingReports.length > 0 || metrics.length > 0) {
        // 先快照后清空：visibilitychange/pagehide/beforeunload 可能连续触发，
        // 清空后后续事件不再重复发送同一批（beacon 重复上报）
        const payload = buildReportPayload();
        pendingReports = [];
        metrics = [];
        sendReport(payload);
      }
    };

    window.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        unloadHandler();
      }
    });

    window.addEventListener('pagehide', unloadHandler);
    window.addEventListener('beforeunload', unloadHandler);
  }

  // 🔒 P3-4: 定期上报（即使没有变化也采样）
  if (config.batchInterval) {
    setInterval(
      () => {
        // 定期兜底：pendingReports 或未归档的 metrics（如 __RMFOOD_PERF__.record）任一非空即上报
        if (pendingReports.length > 0 || metrics.length > 0) {
          // 先快照后清空，防止同一批指标被后续上报重复携带
          const payload = buildReportPayload();
          pendingReports = [];
          metrics = [];
          sendReport(payload);
        }
      },
      Math.max(config.batchInterval, 30000),
    ); // 至少 30 秒
  }
}

/**
 * 🔒 P3-4: 便捷的 React Hook 包装
 */
export function usePerformance(enabled: boolean = true) {
  void enabled;
  return {
    startTimer: startPerfTimer,
    mark: markPerfTiming,
    getSummary: getPerformanceSummary,
    init: initPerformanceMonitoring,
  };
}

// 暴露为全局对象（便于调试）
if (typeof window !== 'undefined') {
  window.__RMFOOD_PERF__ = {
    init: initPerformanceMonitoring,
    getSummary: getPerformanceSummary,
    startTimer: startPerfTimer,
    mark: markPerfTiming,
    record: (name: string, value: number | string) => {
      // 数值归一化：上游（如 LazyLoad）可能传入事件名/字符串或 undefined；
      // 先收敛为有限数字再进 customMetrics/handleMetric，杜绝 .toFixed TypeError。
      const safeName = typeof name === 'string' && name ? name : 'unknown';
      const numericValue = toPerfNumber(value);
      customMetrics[safeName] = numericValue;
      // 手工指标也走统一入口，避免绕过采样、debug 日志与批量调度
      handleMetric({
        name: safeName.toUpperCase(),
        value: numericValue,
        id: 'manual-' + safeName + '-' + Date.now(),
        delta: numericValue,
        rating: rateMetric(safeName, numericValue),
      });
    },
  };
}







