/**
 * useHomeKpis — 首页「数据资产」KPI 实时计数拉取
 *
 * 设计纪律（与 HomePage 一致：克制、可降级、绝不挂起）：
 *   - 挂载时拉取一次 GET /api/v1/homepage/kpis（公开、无鉴权、服务端缓存 ~10min）。
 *   - AbortController + 3000ms 超时：超时/网络错误/非 200/success:false 一律降级为静态。
 *   - 返回 { kpis, isLive }；isLive 仅在拿到合法数字时为 true，否则 kpis=null。
 *   - 永不 throw、永不 hang：任何失败路径都静默回落，首页始终有静态数字可渲染。
 *
 * HTTP 选型：用原生 fetch + 相对路径 /api/...，而非常规 api/client.ts（axios）。
 *   原因：client.ts 会自动附加 CSRF/鉴权头，并在 401/5xx 触发 token 刷新与重定向拦截器；
 *   首页是未登录访客的公开入口，必须避免任何鉴权副作用。相对路径经 vite dev proxy
 *   (/api → http://localhost:8000) 转发，无需关心绝对 baseURL。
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

interface KpiEnvelope {
  success: boolean;
  message: string;
  data: HomeKpis;
}

const KPI_ENDPOINT = '/api/v1/homepage/kpis';
const KPI_TIMEOUT_MS = 3000;

/** 只要有我们真正要渲染的字段（4 张 live 卡）为有限数字，即认为响应可用。 */
function isUsableKpis(d: unknown): d is HomeKpis {
  if (!d || typeof d !== 'object') return false;
  const obj = d as Record<string, unknown>;
  const required: (keyof HomeKpis)[] = ['tcmHerbs', 'peptides', 'graphNodes', 'foodHomology'];
  return required.every((k) => typeof obj[k] === 'number' && Number.isFinite(obj[k] as number));
}

export function useHomeKpis(): { kpis: HomeKpis | null; isLive: boolean } {
  const [kpis, setKpis] = useState<HomeKpis | null>(null);
  const [isLive, setIsLive] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), KPI_TIMEOUT_MS);
    let cancelled = false;

    (async () => {
      try {
        const res = await fetch(KPI_ENDPOINT, {
          method: 'GET',
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) return; // 非 200（含 404 未上线）→ 静态回落
        const json = (await res.json()) as KpiEnvelope;
        if (cancelled) return;
        if (!json || json.success !== true) return; // success:false → 静态回落
        if (!isUsableKpis(json.data)) return; // 字段缺失/非数字 → 静态回落
        setKpis(json.data);
        setIsLive(true);
      } catch {
        // AbortError(超时)/网络错误/JSON 解析错误 → 保持静态回落，不抛出
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, []);

  return { kpis, isLive };
}

/** 实时数字统一格式化：按当前语言取千分位/小数点。
 *  原为硬编码 'en-US'，德语页会出现「实时值 11,660 / 静态兜底 11.660」两套口径。 */
export function formatKpiValue(n: number): string {
  return formatNumber(n);
}
