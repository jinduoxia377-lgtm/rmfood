/**
 * GroupChatPanel — 群聊协作面板（列表 + 新建 + 聊天）
 */
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Users, RefreshCw, ArrowLeft } from 'lucide-react';
import { Button, Badge, Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui';
import { groupApi } from './api';
import { GroupChatView } from './GroupChatView';
import type { Bot as BotType, GroupSession } from './types';

interface GroupChatPanelProps {
  bots: BotType[];
}

export function GroupChatPanel({ bots }: GroupChatPanelProps) {
  const { t } = useTranslation();
  const [groups, setGroups] = useState<GroupSession[]>([]);
  const [selected, setSelected] = useState<GroupSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [chiefId, setChiefId] = useState<number | undefined>();
  const [memberIds, setMemberIds] = useState<number[]>([]);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // P1-8：列表改用 listGroups({ include_archived: true })，归档群聊仍在列表可见，可进入后恢复
  const loadGroups = useCallback(async () => {
    setLoading(true);
    try {
      const data = await groupApi.listGroups({ limit: 200, include_archived: true });
      setGroups(data.items);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('pages.agent.groupLoadFailed'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    let cancelled = false;
    groupApi.listGroups({ limit: 200, include_archived: true })
      .then((data) => {
        if (!cancelled) setGroups(data.items);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : t('pages.agent.groupLoadFailed'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [t]);

  const toggleMember = (botId: number) => {
    setMemberIds((prev) =>
      prev.includes(botId) ? prev.filter((id) => id !== botId) : [...prev, botId],
    );
  };

  const handleCreate = async () => {
    if (!name.trim() || !chiefId) {
      setError(t('pages.agent.groupNameRequired'));
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const group = await groupApi.create({
        name: name.trim(),
        chief_bot_id: chiefId,
        member_bot_ids: memberIds.filter((id) => id !== chiefId),
      });
      setGroups((prev) => [group, ...prev]);
      setSelected(group);
      setCreateOpen(false);
      setName('');
      setMemberIds([]);
      setChiefId(undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('pages.agent.groupCreateFailed'));
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-foreground">{t('pages.agent.groupTitle')}</h2>
          <p className="text-xs text-muted-foreground">{t('pages.agent.groupSubtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void loadGroups()}
            disabled={loading}
            aria-label={t('pages.agent.refreshAria')}
            title={t('pages.agent.refresh')}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          </Button>
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="mr-1 h-4 w-4" aria-hidden="true" /> {t('pages.agent.newGroup')}
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</div>
      )}

      {selected ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* 返回列表（参考智能体：聊天面板上方一行） */}
          <div className="mb-2 flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => setSelected(null)} data-testid="group-chat-back">
              <ArrowLeft className="mr-1 h-4 w-4" aria-hidden="true" />
              {t('pages.agent.groupBackToList')}
            </Button>
          </div>
          <div className="flex min-h-0 flex-1 flex-col rounded-[var(--radius-Apple-md)] border border-border bg-card">
            <div className="min-h-0 flex-1">
              <GroupChatView
                group={selected}
                bots={bots}
                onDeleted={() => {
                  // P1-8：归档/恢复后回到列表并刷新（含已归档）
                  setSelected(null);
                  void loadGroups();
                }}
                onGroupUpdated={(latest) => {
                  // S-1：成员增删后 View 上抛最新快照，就地更新列表卡片对应项，
                  // 使返回列表后 members 数/归档态不 stale（无需手动刷新或重进页面）。
                  setGroups((prev) => prev.map((g) => (g.id === latest.id ? latest : g)));
                  setSelected(latest);
                }}
              />
            </div>
          </div>
        </div>
      ) : loading ? (
        /* P1-8：初始加载显示骨架屏，避免加载中误报「还没有群聊」空态 */
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-32 animate-pulse rounded-[var(--radius-Apple-md)] bg-muted/50" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {groups.map((g) => (
            <button
              key={g.id}
              onClick={() => setSelected(g)}
              className="rounded-[var(--radius-Apple-md)] border border-border bg-card p-4 text-left transition-colors hover:border-primary-300"
              data-testid="group-card"
            >
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-secondary-600" />
                <span className="text-sm font-semibold text-foreground">{g.name}</span>
                {g.archived_at && (
                  <Badge variant="outline" className="text-xs text-muted-foreground">
                    {t('pages.agent.groupArchivedBadge')}
                  </Badge>
                )}
              </div>
              <div className="mt-2 text-xs text-muted-foreground">
                {t('pages.agent.groupMembersInfo', { count: g.members.length, id: g.chief_bot_id })}
              </div>
            </button>
          ))}
          {/* 空态仅在「无错误且确实无群聊」时显示。加载失败（error 非空）时不伪装成
              「还没有群聊」——失败上方已有错误横幅，再叠空态会误导用户以为无数据。 */}
          {groups.length === 0 && !error && (
            <div className="col-span-full rounded-[var(--radius-Apple-md)] border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
              {t('pages.agent.groupEmpty')}
            </div>
          )}
        </div>
      )}

      {/* 新建群聊对话框 */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('pages.agent.groupDialogTitle')}</DialogTitle>
            <DialogDescription>{t('pages.agent.groupDialogDesc')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 px-6 py-2">
            <div className="space-y-1.5">
              <label htmlFor="group-name" className="text-sm font-medium text-foreground">{t('pages.agent.groupNameLabel')}</label>
              <Input id="group-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('pages.agent.groupNamePlaceholder')} maxLength={100} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="group-chief" className="text-sm font-medium text-foreground">{t('pages.agent.groupChiefLabel')}</label>
              <Select value={chiefId ? String(chiefId) : undefined} onValueChange={(v) => setChiefId(Number(v))}>
                <SelectTrigger id="group-chief" className="w-full">
                  <SelectValue placeholder={t('pages.agent.groupChiefPlaceholder')} />
                </SelectTrigger>
                <SelectContent>
                  {bots.map((b) => (
                    <SelectItem key={b.id} value={String(b.id)}>
                      {b.name}{b.is_chief ? t('pages.agent.groupChiefSuffix') : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <span className="text-sm font-medium text-foreground">{t('pages.agent.groupMembersLabel')}</span>
              <div className="flex flex-wrap gap-2" role="group" aria-label={t('pages.agent.groupMembersLabel')}>
                {bots.filter((b) => b.id !== chiefId).map((b) => {
                  const active = memberIds.includes(b.id);
                  return (
                    <button
                      key={b.id}
                      onClick={() => toggleMember(b.id)}
                      aria-pressed={active}
                      className={`rounded-full border px-2 py-1 text-xs transition-colors ${
                        active
                          ? 'border-primary-500 bg-primary-50 text-primary-700 dark:bg-primary-950'
                          : 'border-border text-muted-foreground hover:border-primary-300'
                      }`}
                    >
                      {b.name}
                    </button>
                  );
                })}
                {bots.length === 0 && (
                  <span className="text-xs text-muted-foreground">{t('pages.agent.groupMembersEmpty')}</span>
                )}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>{t('pages.agent.groupCancel')}</Button>
            <Button onClick={() => void handleCreate()} disabled={creating || !name.trim() || !chiefId}>
              {creating ? t('pages.agent.groupCreating') : t('pages.agent.groupCreateBtn')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}