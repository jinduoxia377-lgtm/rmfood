/**
 * NotificationBell 组件
 * 顶栏通知入口：未读数徽标 + 通知弹层
 */
'use client';

import { useState, useRef, useEffect, useCallback } from'react';
import { createPortal } from'react-dom';
import { useNavigate } from'react-router-dom';
import { useQuery, useMutation, useQueryClient } from'@tanstack/react-query';
import { Bell, CheckCheck, ExternalLink } from'lucide-react';
import { notificationApi, type Notification } from'@/api/notifications';
import { cn } from'@/lib/utils';
import { format } from'date-fns';
import { zhCN } from'date-fns/locale';

const TYPE_COLORS: Record<string, string> = {
 system:'bg-neutral-100 dark:bg-neutral-800 text-text-secondary',
 formula_review:'bg-warning-100 text-warning-700 dark:bg-warning-300/25 dark:text-warning-700',
 experiment_complete:'bg-secondary-100 text-secondary-700 dark:bg-secondary-300/25 dark:text-secondary-700',
 ai_task_done:'bg-primary-100 text-primary-700 dark:bg-primary-300/25 dark:text-primary-700',
 data_sync:'bg-accent-100 text-accent-700 dark:bg-accent-300/25 dark:text-accent-700',
};

const TYPE_LABELS: Record<string, string> = {
 system:'系统',
 formula_review:'配方评审',
 experiment_complete:'实验完成',
 ai_task_done:'AI完成',
 data_sync:'数据同步',
};

export default function NotificationBell() {
 const [open, setOpen] = useState(false);
 const rootRef = useRef<HTMLDivElement>(null);
 const panelRef = useRef<HTMLDivElement>(null);
 const triggerRef = useRef<HTMLButtonElement>(null);
 const [coords, setCoords] = useState<{ top: number; right: number; maxHeight: string } | null>(null);
 const qc = useQueryClient();
 const navigate = useNavigate();

 const { data: notifData } = useQuery({
 queryKey: ['notifications', 1, 10],
 queryFn: () => notificationApi.list({ page: 1, page_size: 10 }),
 refetchInterval: 30_000,
 });

 const notifications = notifData?.items ?? [];
 const unreadCount = notifData?.unread_count ?? 0;

 const markReadMutation = useMutation({
 mutationFn: (id: number) => notificationApi.markRead(id),
 onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
 });

 const markAllReadMutation = useMutation({
 mutationFn: () => notificationApi.markAllRead(),
 onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
 });

 const close = useCallback(() => setOpen(false), []);

 /* 锚定到铃铛按钮：portal 后脱离顶栏 backdrop-filter 的包含块，坐标用按钮视口矩形算
    （右侧留 8px）；尺寸变化 / 任一祖先滚动时重算。 */
 useEffect(() => {
  if (!open) return;
  const place = () => {
  const el = triggerRef.current;
  if (!el) return;
  const rect = el.getBoundingClientRect();
  const TOP_GAP = 8;
  const BOTTOM_NAV = 64;
  const SAFE_BOTTOM = 'env(safe-area-inset-bottom)';
  setCoords({
  top: rect.bottom + TOP_GAP,
  right: Math.max(8, window.innerWidth - rect.right),
  /* 可用高度 = 视口底(含安全区) − 面板顶 − 底栏 − 8px 余量。
     min(70dvh, 480px) 仍可能压过底栏，故再与可用高度取 min，
     保证「查看全部通知」和最后一条都在 64px 底栏之上可点。 */
  maxHeight: `min(70dvh, 480px, calc(100dvh - ${Math.round(rect.bottom + TOP_GAP)}px - ${BOTTOM_NAV}px - ${SAFE_BOTTOM} - 8px))`,
  });
  };
  place();
  window.addEventListener('resize', place);
  window.addEventListener('scroll', place, true);
  return () => {
  window.removeEventListener('resize', place);
  window.removeEventListener('scroll', place, true);
  };
 }, [open]);

 /* 关闭路径（三条并存，任一触发即关）：
    ① 遮罩 onClick —— 移动端最可靠的「点任意处关闭」。
    ② 捕获阶段 pointerdown / touchstart 落在面板与铃铛之外 —— 兜住遮罩被遮挡的情况，
       比 mousedown 可靠（触屏合成 mousedown 延迟/丢失）。只监听 pointerdown+touchstart
       这一对（外加不注册 mousedown），避免合成事件二次触发。
    ③ Escape —— 键盘可达性。 */
 useEffect(() => {
  if (!open) return;
  const onPointerDown = (e: PointerEvent | TouchEvent) => {
  const target = e.target as Node | null;
  if (!target) return;
  if (panelRef.current?.contains(target)) return;
  if (rootRef.current?.contains(target)) return;
  setOpen(false);
  };
  const onKeyDown = (e: KeyboardEvent) => {
  if (e.key === 'Escape') {
  setOpen(false);
  }
  };
  document.addEventListener('pointerdown', onPointerDown as EventListener, true);
  document.addEventListener('touchstart', onPointerDown as EventListener, true);
  document.addEventListener('keydown', onKeyDown);
  return () => {
  document.removeEventListener('pointerdown', onPointerDown as EventListener, true);
  document.removeEventListener('touchstart', onPointerDown as EventListener, true);
  document.removeEventListener('keydown', onKeyDown);
  };
 }, [open]);

 const handleNotificationClick = (notif: Notification) => {
 if (!notif.isRead) {
 markReadMutation.mutate(notif.id);
 }
 if (notif.actionUrl) {
 window.location.assign(notif.actionUrl);
 }
 setOpen(false);
 };

 /* 面板内容（结构/内容与改前一致，仅外层定位与尺寸约束变化）。
    原 `absolute right-0 top-full w-[calc(100vw-32px)] max-h-[480px]`：
      · 无 max-w + 右对齐 → 窄屏时向左漂移压住顶栏标题；
      · 480px 高度超过 56px 顶栏与固定 64px 底栏之间的可用区，末尾条目不可达；
      · 只靠 document mousedown 关闭，移动端不可靠。
    现改为 portal + 固定定位（坐标由铃铛矩形算出），并用
    min(70dvh, 480px, 可用高度 - 底栏 - 安全区) 兜住最后一条与「查看全部」。 */
 const panel = (
 <div
 ref={panelRef}
 role="dialog"
 aria-label="通知"
 style={{
  top: coords?.top ?? 0,
  right: coords?.right ?? 8,
  maxHeight: coords?.maxHeight ?? 'min(70dvh, 480px)',
  maxWidth: 'calc(100vw - 1rem)',
  paddingBottom: 'env(safe-area-inset-bottom)',
  visibility: coords ? 'visible' : 'hidden',
 }}
 className="fixed z-[200] w-[min(24rem,calc(100vw-2rem))] sm:w-96 flex flex-col surface-card rounded-2xl shadow-2xl border border-neutral-200 dark:border-neutral-700 overflow-hidden"
 >
 <div className="flex items-center justify-between px-4 py-3 border-b border-neutral-100">
 <div className="flex items-center gap-2">
 <Bell size={16} className="text-text-disabled" />
 <span className="font-semibold text-sm text-text-primary dark:text-white">通知</span>
 {unreadCount > 0 && (
 <span className="px-1.5 py-0.5 rounded-full bg-error-100 text-error-600 text-xs font-medium">
 {unreadCount} 条未读
 </span>
 )}
 </div>
 {unreadCount > 0 && (
 <button
 onClick={() => markAllReadMutation.mutate()}
 disabled={markAllReadMutation.isPending}
 className="flex items-center gap-1 text-xs text-secondary-600 hover:text-secondary-700 dark:text-secondary-700 disabled:opacity-50 transition-colors"
 >
 <CheckCheck size={14} />
 全部已读
 </button>
 )}
 </div>

 <div className="flex-1 overflow-y-auto overscroll-contain">
 {notifications.length === 0 ? (
 <div className="p-8 text-center text-text-disabled text-sm">暂无通知</div>
 ) : (
 notifications.map((notif) => {
 const isActive = !notif.isRead;
 return (
 <button
 key={notif.id}
 onClick={() => handleNotificationClick(notif)}
 className={cn(
'w-full text-left px-4 py-3 border-b border-neutral-50/50',
'hover:bg-neutral-default/50 transition-colors',
 isActive ?'bg-secondary-50/50 dark:bg-secondary-300/15' :'',
 )}
 >
 <div className="flex items-start gap-3">
 <span
 className={cn(
'shrink-0 mt-0.5 px-1.5 py-0.5 rounded text-xs font-medium',
 TYPE_COLORS[notif.type] || TYPE_COLORS.system,
 )}
 >
 {TYPE_LABELS[notif.type] ||'通知'}
 </span>
 <div className="flex-1 min-w-0">
 <div className="flex items-center gap-2">
 <p
 className={cn(
'text-sm truncate',
 isActive
 ?'font-semibold text-text-primary dark:text-white'
 :'text-text-secondary',
 )}
 >
 {notif.title}
 </p>
 {notif.actionUrl && <ExternalLink size={12} className="shrink-0 text-text-disabled" />}
 </div>
 {notif.message && (
 <p className="text-xs text-text-muted mt-0.5 line-clamp-2">
 {notif.message}
 </p>
 )}
 <p className="text-xs text-text-disabled mt-1">
 {notif.createdAt && format(new Date(notif.createdAt),'MM-dd HH:mm', { locale: zhCN })}
 </p>
 </div>
 {isActive && (
 <span className="shrink-0 mt-2 w-2 h-2 rounded-full bg-secondary-500" />
 )}
 </div>
 </button>
 );
 })
 )}
 </div>

 <div className="px-4 py-2 border-t border-neutral-100 text-center">
 <button
 onClick={() => {
 setOpen(false);
 navigate('/notifications');
 }}
 className="text-xs text-text-disabled hover:text-text-secondary dark:hover:text-text-disabled"
 >
 查看全部通知
 </button>
 </div>
 </div>
 );

 return (
 <div className="relative" ref={rootRef}>
 <button
 ref={triggerRef}
 onClick={() => setOpen(!open)}
 aria-expanded={open}
 aria-haspopup="dialog"
 className="relative p-2 rounded-lg text-text-muted hover:bg-bg-tertiary transition-colors"
 title="通知"
 >
 <Bell size={18} />
 {unreadCount > 0 && (
 <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] flex items-center justify-center px-1 rounded-full bg-error-500 text-white text-overline font-semibold leading-none">
 {unreadCount > 99 ?'99+' : unreadCount}
 </span>
 )}
 </button>

 {open && typeof document !== 'undefined' && createPortal(
 <>
 {/* 点击遮罩：层级低于面板，高于顶栏(z-100)/底栏(z-150)，点任意处即关闭 */}
 <div
 className="fixed inset-0 z-[190] bg-black/20 sm:bg-transparent"
 aria-hidden="true"
 onClick={close}
 />
 {panel}
 </>,
 document.body
 )}
 </div>
 );
}
