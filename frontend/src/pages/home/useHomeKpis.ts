/**
 * useHomeKpis — 首页「数据资产」KPI 快照拉取
 *
 * 设计纪律（与 HomePage 一致：克制、可降级、绝不挂起）：
 *   - 挂载时拉取一次 GET /api/v1/homepage/kpis（公开、无鉴权、服务端缓存约 10min）。
 *   - AbortController + 3000ms 超时：超时/网络错误/非 200/success:false 一律降级为静态。
 *   - 返回 { kpis, isLive, meta }；isLive 仅在拿到合法数字时为 true，否则 kpis=null。
 *   - meta 记录接口返回的缓存快照时刻与 TTL；若旧后端未返回 meta，则退回页面取数时刻，
 *     basis 标为 'fetched'，UI 文案明确写“取数”而不是“服务端生成”。
 *   - 永不 throw、永不 hang：任何失败路径都静默回落，首页始终有静态数字可渲染。
 *
 * i18n：后端只返回数字；label/unit/desc 一律由 HomePage 用 t() 组装（项目铁律）。
 */
import { useEffect, useState } from 'react';
import { formatNumber } from '@/i18n/number';

/** 后端 /homepage/kpis 的 data 载荷（仅数字） */
export interface HomeKpis {
  tcmHerbs: number;
  tcmCompounds: number;
  tcmTargets: number;
  peptides: number;
  graphNodes: number;
  graphEdges: number;
  foodHomology: number;
}

export interface HomeKpisMeta {
  /** 快照时间 ISO；server 为服务端缓存生成时刻，fetched 为页面取数时刻 */
  cachedAt: string;
  cacheTtlSeconds: number;
  fromCache: boolean;
  basis: 'server' | 'fetched';
}

export interface HomeKpisState {
  kpis: HomeKpis | null;
  isLive: boolean;
  meta: HomeKpisMeta | null;
}

interface KpiMetaPayload {
  cachedAt?: string | null;
  cacheTtlSeconds?: number;
  fromCache?: boolean;
}

interface KpiEnvelope {
  success: boolean;
  message: string;
  data: HomeKpis;
  meta?: KpiMetaPayload;
}

const KPI_ENDPOINT = '/api/v1/homepage/kpis';
const KPI_TIMEOUT_MS = 10000;
/** 后端 __CACHE_TTL_SECONDS = 600 的兜底；旧后端无 meta 时仅用于展示“缓存约”。 */
const KPI_CACHE_TTL_FALLBACK = 600;

/** 只要有我们真正要渲染的字段（4 张 live 卡）为有限数字，即认为响应可用。 */
function isUsableKpis(d: unknown): d is HomeKpis {
  if (!d || typeof d !== 'object') return false;
  const obj = d as Record<string, unknown>;
  const required: (keyof HomeKpis)[] = ['tcmHerbs', 'peptides', 'graphNodes', 'foodHomology'];
  return required.every((k) => typeof obj[k] === 'number' && Number.isFinite(obj[k] as number));
}

export function useHomeKpis(): HomeKpisState {
  const [kpis, setKpis] = useState<HomeKpis | null>(null);
  const [isLive, setIsLive] = useState(false);
  const [meta, setMeta] = useState<HomeKpisMeta | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), KPI_TIMEOUT_MS);
    let isAborted = false;

    (async () => {
      try {
        const res = await fetch(KPI_ENDPOINT, {
          method: 'GET',
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) return; // 非 200（含 404 未上线）→ 静态回落
        const json = (await res.json()) as KpiEnvelope;
        if (isAborted) return;
        if (!json || json.success !== true) return; // success:false → 静态回落
        if (!isUsableKpis(json.data)) return; // 字段缺失/非数字 → 静态回落
        const raw = json.meta ?? {};
        const hasServerTime = typeof raw.cachedAt === 'string' && raw.cachedAt.length > 0;
        const ttl =
          typeof raw.cacheTtlSeconds === 'number' && Number.isFinite(raw.cacheTtlSeconds)
            ? raw.cacheTtlSeconds
            : KPI_CACHE_TTL_FALLBACK;
        setKpis(json.data);
        setIsLive(true);
        setMeta({
          cachedAt: hasServerTime ? raw.cachedAt as string : new Date().toISOString(),
          cacheTtlSeconds: ttl,
          fromCache: raw.fromCache === true,
          basis: hasServerTime ? 'server' : 'fetched',
        });
      } catch {
        // AbortError(超时)/网络错误/JSON 解析错误 → 保持静态回落，不抛出
      }
    })();

    return () => {
      isAborted = true;
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, []);

  return { kpis, isLive, meta };
}

/** 实时数字统一格式化：按当前语言取千分位/小数点。 */
export function formatKpiValue(n: number): string {
  return formatNumber(n);
}

/** KPI 快照时间按当前语言显示；解析失败返回原始串，避免展示空白。 */
export function formatKpiSnapshotTime(iso: string, language: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(language, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 16) + ' UTC';
  }
}
