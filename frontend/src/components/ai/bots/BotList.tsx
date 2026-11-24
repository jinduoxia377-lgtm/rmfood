/**
 * BotList — Bot 列表视图（含新建入口）
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bot as BotIcon, Plus, RefreshCw, AlertTriangle } from 'lucide-react';
import { Button, EmptyState } from '@/components/ui';
import { BotCard } from './BotCard';
import { BotCreateDialog } from './BotCreateDialog';
import { botApi } from './api';
import type { Bot } from './types';

interface BotListProps {
  bots: Bot[];
  loading: boolean;
  /** P1-3：加载失败错误信息；非空时渲染错误态（含重试），不伪装为空态 */
  error?: string | null;
  onSelect: (bot: Bot) => void;
  onRefresh: () => void;
  onCreated: (bot: Bot) => void;
  /** 症状②修复：删除成功后乐观移除卡片。此前仅 onRefresh()（只 setLoading，不从
   *  bots[] 移除），fetch 返回前已删除卡片仍滞留网格且可再点删除（触发 404）。 */
  onDeleted?: (bot: Bot) => void;
}

export function BotList({ bots, loading, error, onSelect, onRefresh, onCreated, onDeleted }: BotListProps) {
  const { t } = useTranslation();
  const [createOpen, setCreateOpen] = useState(false);

  // P3：接通 BotCard 真实删除（之前 onDelete 未传递导致删除按钮永不渲染）
  const handleDelete = async (bot: Bot) => {
    if (!window.confirm(t('pages.agent.botDeleteConfirm', { name: bot.name }))) return;
    try {
      await botApi.remove(bot.id);
      // 症状②修复：先乐观移除卡片（避免 fetch 返回前旧卡片滞留、可再点删除触发 404），
      // 再 onRefresh() 后台兜底刷新列表。
      onDeleted?.(bot);
      onRefresh();
    } catch (e) {
      window.alert(e instanceof Error ? e.message : t('pages.agent.botDeleteFailed'));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-foreground">{t('pages.agent.botsTitle')}</h2>
          <p className="text-xs text-muted-foreground">
            {t('pages.agent.botsSubtitle')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={onRefresh}
            disabled={loading}
            aria-label={t('pages.agent.refreshAria')}
            title={t('pages.agent.refresh')}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          </Button>
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="mr-1 h-4 w-4" aria-hidden="true" /> {t('pages.agent.newBot')}
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-32 animate-pulse rounded-[var(--radius-Apple-md)] bg-muted/50" />
          ))}
        </div>
      ) : error ? (
        /* P1-3：加载失败 → 显式错误态（含重试），而非「还没有智能体」空态 */
        <div
          className="flex flex-col items-center justify-center gap-3 rounded-[var(--radius-Apple-md)] border border-dashed border-destructive/40 bg-destructive/5 px-6 py-12 text-center"
          role="alert"
          data-testid="bots-load-error"
        >
          <AlertTriangle className="h-8 w-8 text-destructive" aria-hidden="true" />
          <div>
            <div className="text-sm font-medium text-foreground">{t('pages.agent.botsLoadFailed')}</div>
            <div className="mt-1 text-xs text-muted-foreground">{error}</div>
          </div>
          <Button variant="outline" size="sm" onClick={onRefresh} aria-label={t('pages.agent.retry')}>
            <RefreshCw className="mr-1 h-4 w-4" aria-hidden="true" /> {t('pages.agent.retry')}
          </Button>
        </div>
      ) : bots.length === 0 ? (
        <EmptyState
          icon={<BotIcon className="h-8 w-8" />}
          title={t('pages.agent.botsEmptyTitle')}
          description={t('pages.agent.botsEmptyDesc')}
          action={<Button onClick={() => setCreateOpen(true)}>{t('pages.agent.newBot')}</Button>}
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {bots.map((bot) => (
            <BotCard key={bot.id} bot={bot} onOpen={onSelect} onDelete={handleDelete} />
          ))}
        </div>
      )}

      <BotCreateDialog open={createOpen} onOpenChange={setCreateOpen} onCreate={onCreated} />
    </div>
  );
}