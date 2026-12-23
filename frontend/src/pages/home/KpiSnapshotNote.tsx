/**
 * KpiSnapshotNote — 首屏/证据账本共用的 KPI 快照说明。
 *
 * 仅展示快照/缓存时间口径，不宣称“实时监测”。
 * 后端 meta.cachedAt 存在时展示服务端快照生成时刻；旧后端无 meta 时显示页面取数时刻。
 */
import { useTranslation } from 'react-i18next';
import { formatKpiSnapshotTime, type HomeKpisState } from './useHomeKpis';

export function useKpiSnapshotText(state: HomeKpisState): string {
  const { t, i18n } = useTranslation();
  if (state.isLive && state.meta) {
    const time = formatKpiSnapshotTime(state.meta.cachedAt, i18n.language);
    const minutes = Math.max(1, Math.ceil(state.meta.cacheTtlSeconds / 60));
    if (state.meta.basis === 'server') {
      return t('pages.home.kpiSnapshot.server', { time, minutes });
    }
    return t('pages.home.kpiSnapshot.fetched', { time, minutes });
  }
  return t('pages.home.kpiSnapshot.static');
}

export function KpiSnapshotNote({
  state,
  className,
}: {
  state: HomeKpisState;
  className: string;
}) {
  const text = useKpiSnapshotText(state);
  return <p className={className}>{text}</p>;
}
